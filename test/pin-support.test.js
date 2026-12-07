import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadProfile, PROFILE_DIR, TESTOBJ_DIR, parseMoves } from './helpers.js';
import { generate } from '../src/index.js';
import { buildPinSupport, resolvePinParams, PIN_SUPPORT_DEFAULTS } from '../src/models/pin-support.js';
import { FILAMENT_AREA } from '../src/constants.js';

const skip = (!PROFILE_DIR || !TESTOBJ_DIR) && 'Profile oder Testobjekte nicht gefunden';
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''}: ${a} != ${b} (+-${eps})`);
const sum = (list, f) => list.reduce((a, x) => a + f(x), 0);

function original() {
  const text = readFileSync(join(TESTOBJ_DIR, 'pin_support_challenge_fullcontrol.gcode'), 'utf8');
  const lines = text.split('\n');
  const from = lines.findIndex(l => l.includes('END OF PRIMER PROCEDURE'));
  const all = parseMoves(text);
  const moves = all.filter(m => m.line > from + 1);
  const pinIdx = moves.findIndex(m => m.words.Z != null && m.words.X == null && m.words.E > 1);
  return {
    disc: moves.slice(0, pinIdx - 1),
    foot: moves[pinIdx - 1],
    pin: moves[pinIdx],
    funnel: moves.slice(pinIdx + 1)
  };
}

function ours(profileKey = 'A1', params = { centerX: 50, centerY: 50 }) {
  const r = generate({ printerProfile: loadProfile(profileKey), nozzle: 0.4, material: 'PLA', model: 'pin', params });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const ex = r.segments.filter(s => s.type !== 'travel');
  return {
    r,
    disc: ex.filter(s => s.layer === 1 && s.type === 'extrude'),
    foot: ex.find(s => s.type === 'stationary'),
    pin: ex.find(s => s.layer === 2),
    funnel: ex.filter(s => s.layer >= 3)
  };
}

test('Standardparameter entsprechen dem Original', () => {
  const p = resolvePinParams({}, { nozzle: 0.4, center: { x: 50, y: 50 }, material: 'PLA' });
  assert.equal(p.discPitch, 0.36);
  assert.equal(p.funnelTurns, 39);
  assert.equal(p.pinDiameter, 1.2);
  near(p.pinSpeed * 60, 10, 1e-9, 'Pin F10');
  assert.equal(p.nozzleTemp, 210);
  assert.equal(p.bedTemp, 50);
  assert.equal(PIN_SUPPORT_DEFAULTS.funnelPointsPerTurn, 64);
  const m = buildPinSupport({}, { nozzle: 0.4, center: { x: 50, y: 50 }, material: 'PLA' });
  assert.equal(m.summary.discSegments, 213);
  assert.equal(m.summary.funnelPoints, 2495);
});

test('Grundscheibe: 214 Segmente, Punkte und Volumen wie im Original', { skip }, () => {
  const o = original(), s = ours();
  assert.equal(o.disc.length, 214);
  assert.equal(s.disc.length, 214);
  for (let i = 0; i < 214; i++) {
    near(s.disc[i].x, o.disc[i].x, 0.0006, `Scheibe ${i} X`);
    near(s.disc[i].y, o.disc[i].y, 0.0006, `Scheibe ${i} Y`);
    near(s.disc[i].e, o.disc[i].e, 0.0002, `Scheibe ${i} E`);
    assert.equal(s.disc[i].z, 0.2);
    assert.equal(s.disc[i].feed, 500);
  }
  const vo = sum(o.disc, m => m.e) * FILAMENT_AREA, vs = sum(s.disc, x => x.e) * FILAMENT_AREA;
  near(vo, 15.941, 0.002, 'Original Volumen');
  near(vs, vo, 0.01, 'Scheibe Volumen');
});

test('Fuss und Pin wie im Original (Fuss auf 8 mm3/s gedrosselt)', { skip }, () => {
  const o = original(), s = ours();
  near(o.foot.e, 0.207876, 1e-6);
  assert.equal(s.foot.e, 0.20788);
  assert.ok(s.foot.flowRate <= 8, `Fuss Q ${s.foot.flowRate}`);
  assert.equal(o.pin.e, 9.40408);
  assert.equal(o.pin.f, 10);
  assert.equal(s.pin.e, 9.40408);
  assert.equal(s.pin.feed, 10);
  assert.equal(s.pin.z, 20.2);
  near(s.pin.time, 120, 1e-6, 'Pin Zeit');
  near(s.pin.e * FILAMENT_AREA, 22.6195, 0.001, 'Pin Volumen');
});

test('Trichter: 2495 Punkte, Lage, Tempo pro Umlauf und Volumen wie im Original', { skip }, () => {
  const o = original(), s = ours();
  assert.equal(o.funnel.length, 2495);
  assert.equal(s.funnel.length, 2495);
  let maxFeedDiff = 0;
  for (let i = 0; i < 2495; i++) {
    near(s.funnel[i].x, o.funnel[i].x, 0.0006, `Trichter ${i} X`);
    near(s.funnel[i].y, o.funnel[i].y, 0.0006, `Trichter ${i} Y`);
    near(s.funnel[i].z, o.funnel[i].z, 0.0006, `Trichter ${i} Z`);
    near(s.funnel[i].e, o.funnel[i].e, 0.0001, `Trichter ${i} E`);
    maxFeedDiff = Math.max(maxFeedDiff, Math.abs(s.funnel[i].feed - o.funnel[i].f));
  }
  assert.ok(maxFeedDiff <= 1, `F weicht um ${maxFeedDiff} ab (Original schneidet ab, wir runden)`);
  const vo = sum(o.funnel, m => m.e) * FILAMENT_AREA, vs = sum(s.funnel, x => x.e) * FILAMENT_AREA;
  near(vo, 153.81, 0.01, 'Original Volumen');
  near(vs, vo, 0.05, 'Trichter Volumen');
  assert.equal(new Set(s.funnel.map(x => x.layer)).size, 39, 'ein Umlauf pro Schicht');
});

test('Gesamtzeit der Bahn etwa 394 s wie im Original', { skip }, () => {
  const s = ours();
  near(s.r.stats.pathSec, 394, 3, 'Bahnzeit');
  assert.equal(s.r.stats.layers, 41);
  near(s.r.stats.filamentVolume, 192.87, 0.1, 'Volumen gesamt');
});

test('XL Variante: Pin 3 mm, 50 mm hoch ergibt F1.60 und E146.93878', { skip }, () => {
  const xl = readFileSync(join(TESTOBJ_DIR, 'pin_support_challenge_xl_a1mini_pin3mm.gcode'), 'utf8');
  assert.match(xl, /^G1 F1\.60 Z50\.200 E146\.93878$/m);
  const r = generate({ printerProfile: loadProfile('A1MINI'), nozzle: 0.4, material: 'PLA', model: 'pin', params: { pinDiameter: 3, pinHeight: 50 } });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.match(r.gcode, /^G1 X90\.001 Z50\.2 E146\.93878 F1\.60$/m);
  assert.ok(r.warnings.some(w => w.code === 'slow'), 'Warnung fuer sehr langsames Steigen');
});

test('Pin Durchmesser aus Volumenstrom und Steigtempo', () => {
  const m = buildPinSupport({ pinRiseSpeed: 10 / 60 }, { nozzle: 0.4, center: { x: 90, y: 90 }, material: 'PLA' });
  near(m.summary.pinDiameter, 1.2, 1e-9);
  const thick = buildPinSupport({ pinDiameter: 2, pinFlowRate: 0.5 }, { nozzle: 0.4, center: { x: 90, y: 90 }, material: 'PLA' });
  near(thick.summary.pinSpeed, 4 * 0.5 / (Math.PI * 4), 1e-12);
  assert.throws(() => buildPinSupport({ funnelAngle: 95 }, { nozzle: 0.4 }), /funnelAngle/);
  assert.throws(() => buildPinSupport({ foo: 1 }, { nozzle: 0.4 }), /unbekannte Parameter/);
});

function xlReference() {
  const text = readFileSync(join(TESTOBJ_DIR, 'pin_support_challenge_xl_a1mini_pin3mm.gcode'), 'utf8');
  const lines = text.split('\n');
  const at = mark => lines.findIndex(l => l.startsWith(mark)) + 1;
  const all = parseMoves(text);
  const between = (a, b) => all.filter(m => m.line > at(a) && m.line < at(b));
  return {
    disc: between(';----- FUSSPAD', ';----- SAEULE').filter(m => m.e > 0 && m.words.X != null),
    foot: all.find(m => / purge Saeulenfuss/.test(m.raw)),
    pin: between(';----- SAEULE', ';----- KEGEL')[0],
    funnel: between(';----- KEGEL', ';----- ENDE').filter(m => m.e > 0)
  };
}

test('Voreinstellung xl entspricht dem XL Druck Punkt fuer Punkt (P6)', { skip }, () => {
  const o = xlReference();
  assert.equal(o.funnel.length, 7500);
  const r = generate({ printerProfile: loadProfile('A1MINI'), nozzle: 0.4, material: 'PLA', model: 'pin', params: { preset: 'xl' } });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const ex = r.segments.filter(s => s.type !== 'travel');
  const foot = ex.find(s => s.type === 'stationary');
  const pin = ex.find(s => s.layer === 2);
  const funnel = ex.filter(s => s.layer >= 3);
  const disc = ex.filter(s => s.layer === 1 && s.type === 'extrude');
  assert.equal(foot.e, o.foot.e, 'Fuss E1.29922');
  assert.equal(pin.e, 146.93878);
  assert.equal(pin.feed, 1.6);
  assert.equal(pin.z, 50.2);
  assert.match(r.gcode, /^G1 X90\.001 Z50\.2 E146\.93878 F1\.60$/m);
  assert.equal(funnel.length, 7500);
  for (let i = 0; i < 7500; i++) {
    near(funnel[i].x, o.funnel[i].x, 0.0006, `Trichter ${i} X`);
    near(funnel[i].y, o.funnel[i].y, 0.0006, `Trichter ${i} Y`);
    near(funnel[i].z, o.funnel[i].z, 0.0006, `Trichter ${i} Z`);
    assert.equal(funnel[i].feed, o.funnel[i].f, `Trichter ${i} F`);
    near(funnel[i].e, o.funnel[i].e, 0.0002, `Trichter ${i} E`);
  }
  assert.equal(Math.max(...funnel.map(s => s.feed)), 1418);
  near(sum(funnel, s => s.e), sum(o.funnel, m => m.e), 0.5, 'Trichter E');
  near(Math.hypot(disc[0].from.x - 90, disc[0].from.y - 90), 25, 0.001, 'Fusspad Start r 25');
  near(sum(disc, s => s.e), sum(o.disc, m => m.e), 0.2, 'Fusspad E');
  assert.ok(Math.abs(disc.length - o.disc.length) <= 25, `Fusspad Segmente ${disc.length} zu ${o.disc.length}`);
  assert.equal(r.stats.layers, 2 + 118, 'Scheibe, Pin, 117 volle Umlaeufe und ein Teilumlauf');
  const m = buildPinSupport({}, { nozzle: 0.4, center: { x: 50, y: 50 }, material: 'PLA' });
  assert.equal(m.summary.funnelPoints, 2495);
  assert.throws(() => resolvePinParams({ preset: 'riesig' }, { nozzle: 0.4 }), /unbekannte Voreinstellung riesig/);
  assert.throws(() => resolvePinParams({ funnelTurns: 1.3 }, { nozzle: 0.4 }), /ganze Zahl/);
  assert.ok(Object.isFrozen(PIN_SUPPORT_DEFAULTS.roles), 'Standardwerte tief eingefroren');
});

test('Pin Support: Zusatzlagen und Erhoehung, Pin startet oben in der Mitte', () => {
  const m = buildPinSupport({ discDiameter: 40, discExtraLayers: 2, moundHeight: 2, moundRadius: 10, moundTopRadius: 3 }, { nozzle: 0.4, center: { x: 100, y: 100 } });
  const foot = m.segments.find(s => s.type === 'stationary');
  assert.ok(Math.abs(foot.z - (0.2 + 0.6 + 2)) < 1e-6);
  assert.ok(Math.abs(foot.x - 100) < 0.01 && Math.abs(foot.y - 100) < 0.01);
  const pin = m.segments[m.segments.indexOf(foot) + 1];
  assert.ok(Math.abs(pin.z - (2.8 + 20)) < 1e-6);
  assert.throws(() => buildPinSupport({ moundHeight: 2, moundRadius: 2, moundTopRadius: 3 }), /Erhoehung/);
});

test('Pin Support: Deckel auf der Stielspitze, Kegel beginnt am Stielrand', () => {
  const m = buildPinSupport({ funnelCap: true, pinDiameter: 3, funnelStrandDiameter: 0.4 }, { nozzle: 0.4, center: { x: 100, y: 100 } });
  const s = m.segments;
  const i = s.findIndex(x => x.comment && x.comment.startsWith('Deckel'));
  const j = s.findIndex(x => x.comment && x.comment.startsWith('Trichter'));
  assert.ok(i > 0 && j > i);
  assert.ok(s.slice(i, j).every(x => x.z === s[i].z));
  assert.ok(Math.abs(Math.hypot(s[j - 1].x - 100, s[j - 1].y - 100) - 1.3) < 1e-6);
  assert.ok(Math.hypot(s[j].x - 100, s[j].y - 100) >= 1.3);
});

test('Pin Support: Boden mit Zusatzlagen und Erhoehung ist eine Bahn ohne Rueckzug und Hub', () => {
  for (const extra of [1, 2]) {
    const m = buildPinSupport({ discDiameter: 40, discExtraLayers: extra, moundHeight: 2, moundRadius: 10, moundTopRadius: 3, moundLayerHeight: 0.5 }, { nozzle: 0.4, center: { x: 100, y: 100 } });
    const s = m.segments;
    const foot = s.findIndex(x => x.type === 'stationary');
    const base = s.slice(1, foot);
    for (let i = 1; i < base.length; i++) {
      if (base[i].type !== 'travel') continue;
      assert.equal(base[i].retract, false);
      assert.ok(Math.abs(base[i].x - base[i - 1].x) < 1e-9 && Math.abs(base[i].y - base[i - 1].y) < 1e-9, `Fahrt ${i} quer`);
    }
    assert.ok(Math.abs(s[foot].x - 100) < 0.01 && Math.abs(s[foot].y - 100) < 0.01);
  }
});

test('Pin Support: Hals statt Deckel, kein Querfahren auf Hoehe der Stielspitze', () => {
  const m = buildPinSupport({ pinDiameter: 3, pinTopLength: 0, funnelStrandDiameter: 0.4, funnelNeckHeight: 3, funnelNeckAngle: 15, funnelStartDwell: 4 }, { nozzle: 0.4, center: { x: 100, y: 100 } });
  const s = m.segments;
  const i = s.findIndex(x => x.comment && x.comment.startsWith('Hals'));
  const j = s.findIndex(x => x.comment && x.comment.startsWith('Trichter'));
  const zTop = s[i - 1].z;
  assert.equal(s[i - 1].type, 'travel');
  assert.equal(s[i - 1].dwell, 4);
  assert.ok(s[i].z > zTop + 0.3, 'erster Zug auf den Rand steigt schon');
  assert.ok(Math.abs(Math.hypot(s[i].x - 100, s[i].y - 100) - 1.3) < 1e-6, 'Hals beginnt am Stielrand');
  assert.ok(s.slice(i, j).every(x => x.z > zTop), 'keine Bewegung auf Hoehe der Stielspitze');
  assert.ok(Math.abs(s[j - 1].z - zTop - 3) < 1e-6);
  assert.ok(Math.abs(Math.hypot(s[j - 1].x - 100, s[j - 1].y - 100) - (1.3 + 3 * Math.tan(15 * Math.PI / 180))) < 1e-6);
  for (let k = i + 1; k < j; k++) assert.ok(s[k].z >= s[k - 1].z);
});

test('Pin Support: Spiralrampe aus mehreren Spiralen, keine Linie hoeher als moundMaxLine', () => {
  const P = { discDiameter: 40, discExtraLayers: 2, moundHeight: 3, moundRadius: 15, moundTopRadius: 3.5, moundSpiral: true, moundMinHeight: 0.3 };
  const m = buildPinSupport(P, { nozzle: 0.4, center: { x: 100, y: 100 } });
  const s = m.segments;
  const starts = s.map((x, i) => [x, i]).filter(([x]) => x.comment && x.comment.startsWith('Rampe'));
  assert.deepEqual(starts.map(([x]) => x.comment.slice(0, 9)), ['Rampe 1/3', 'Rampe 2/3', 'Rampe 3/3']);
  const foot = s.findIndex(x => x.type === 'stationary');
  const ramp = s.slice(starts[0][1], foot).filter(x => x.type !== 'travel');
  assert.ok(ramp.every(x => x.section.h <= 1 + 1e-9 && x.section.h >= 0.3 - 1e-9), 'Linie 0.3 bis 1 mm (2.5 x Duese)');
  const z0 = 0.2 + 0.6;
  assert.ok(Math.abs(s[foot].z - (z0 + 3)) < 1e-6, 'Pin startet oben auf 3 mm');
  assert.ok(Math.abs(s[foot].x - 100) < 0.01 && Math.abs(s[foot].y - 100) < 0.01);
  for (let i = 2; i < foot; i++) {
    if (s[i].type !== 'travel') continue;
    assert.equal(s[i].retract, false);
    const side = Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y) > 1e-9;
    if (side) assert.ok(Math.abs(s[i].z - s[i - 1].z) < 1e-9, `Fahrt ${i} quer und schraeg`);
  }
  const one = buildPinSupport({ ...P, moundHeight: 1 }, { nozzle: 0.4, center: { x: 100, y: 100 } });
  assert.equal(one.segments.filter(x => x.comment && x.comment.startsWith('Rampe')).length, 1);
  assert.throws(() => buildPinSupport({ ...P, moundMaxLine: 0.5 }, { nozzle: 0.4 }), /moundMaxLine/);
});
