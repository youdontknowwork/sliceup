import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadProfile, PROFILE_DIR, layerSlope } from './helpers.js';
import { generate } from '../src/index.js';
import { buildStrandWall, resolveStrandParams, parseValues, calibStrandModel, calibJoinModel, laceVaseModel, meshVaseModel, flareRise } from '../src/models/strand-wall.js';
import { MODELS } from '../src/models/index.js';
import { run } from '../cli.js';
import { baseShape } from '../src/surface.js';
import { inflateRawSync } from 'node:zlib';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const skip = !PROFILE_DIR && 'Druckerprofile nicht gefunden';
const ctx = { center: { x: 128, y: 128 }, material: 'PLA', nozzle: 0.4 };
const settled = m => m.params.baseLayers * m.params.baseLayerHeight + m.params.anchorGap + (m.params.startZone + 1) * m.params.rowHeight;
const ext = m => m.segments.map((s, i) => ({ ...s, from: i > 0 ? m.segments[i - 1] : null })).filter(s => s.type === 'extrude' && s.from);

test('Strangwand: Standardwerte je Duese und Material', () => {
  const p4 = resolveStrandParams({}, ctx);
  assert.equal(p4.strand, 0.45);
  assert.equal(p4.speed, 5);
  assert.equal(p4.fanSpan, 70);
  assert.equal(p4.fanJoin, 70);
  assert.equal(p4.nozzleTemp, 205);
  const p8 = resolveStrandParams({}, { ...ctx, nozzle: 0.8, material: 'PETG' });
  assert.equal(p8.strand, 0.85);
  assert.equal(p8.overlap, 0.5);
  assert.equal(p8.fanSpan, 60);
  assert.equal(p8.fanJoin, 60);
  assert.equal(p8.nozzleTemp, 235);
  const p6 = resolveStrandParams({}, { ...ctx, nozzle: 0.6, material: 'TPU' });
  assert.equal(p6.strand, 0.65);
  assert.equal(p6.nozzleTemp, 225);
  assert.equal(p4.sectorsPerTurn, p4.sectors + 0.5);
});

test('Strangwand: Eingaben werden geprueft', () => {
  assert.throws(() => resolveStrandParams({ foo: 1 }, ctx), /unbekannte Parameter foo/);
  assert.throws(() => resolveStrandParams({ pattern: 'x' }, ctx), /pattern/);
  assert.throws(() => resolveStrandParams({ zoneParam: 'rowHeight', zoneValues: '1,2' }, ctx), /geht nicht als Zone/);
  assert.throws(() => resolveStrandParams({ zoneParam: 'flow' }, ctx), /zoneValues fehlen/);
  assert.throws(() => resolveStrandParams({ diameter: 6 }, ctx), /Radius/);
  assert.deepEqual(parseValues('1, 2;3'), [1, 2, 3]);
  assert.throws(() => parseValues('1,a'), /ungueltig/);
});

test('Mesh: Beine senkrecht, Spanne waagrecht, Luefter Fuss und Spanne getrennt', () => {
  const m = buildStrandWall({ height: 10, fanSpan: 100, fanJoin: 40 }, ctx);
  const wall = ext(m).filter(s => s.layer > m.params.baseLayers);
  assert.ok(wall.length > 100);
  const span = wall.filter(s => s.role === 'Bridge');
  const legs = wall.filter(s => s.role === 'Outer wall');
  assert.ok(span.every(s => Math.abs(s.z - s.from.z) < 1e-6), 'Spanne waagrecht');
  const lateSpan = span.filter(s => s.from.z > settled(m));
  assert.ok(lateSpan.every(s => s.fan === 100 || s.fan === 40));
  assert.ok(lateSpan.some(s => s.fan === 100));
  assert.ok(legs.filter(s => s.from.z > settled(m)).every(s => s.fan === 40));
  const ups = legs.slice(1).filter(s => s.z > s.from.z + 1e-6);
  assert.ok(ups.length > 20);
  assert.ok(ups.every(s => Math.hypot(s.x - s.from.x, s.y - s.from.y) < 1e-3));
  const zs = m.params.baseLayers * m.params.baseLayerHeight;
  assert.ok(wall.every(s => s.z >= zs - 1e-9));
  assert.ok(wall.every(s => s.flow > 0 && s.flow <= 1));
  assert.ok(Math.abs(m.summary.top - (zs + 0.3 + 10)) < 1.3, `top ${m.summary.top}`);
});

test('Lace: Welle mit Scheitelbremse und Fuss Luefter', () => {
  const m = laceVaseModel.build({ height: 8, diameter: 50, topDiameter: 50, fanSpan: 100, fanJoin: 40 }, ctx);
  const wall = ext(m).filter(s => s.layer > m.params.baseLayers);
  const speeds = wall.slice(-200).map(s => s.speed);
  const lo = Math.min(...speeds), hi = Math.max(...speeds);
  assert.ok(lo < hi * 0.5, `Scheitel langsamer: ${lo} ${hi}`);
  assert.ok(wall.some(s => s.fan === 40) && wall.some(s => s.fan === 100));
  const zs = wall.slice(-24).map(s => s.z);
  assert.ok(Math.max(...zs) - Math.min(...zs) > 0.5);
});

test('Lace: Trichter verlangsamt bei Ueberhang', () => {
  const steep = laceVaseModel.build({ height: 10, diameter: 40, topDiameter: 70 }, ctx);
  const flat = laceVaseModel.build({ height: 10, diameter: 40, topDiameter: 40 }, ctx);
  const avg = m => { const v = ext(m).filter(s => s.layer > m.params.baseLayers + 1).map(s => s.speed); return v.reduce((a, b) => a + b, 0) / v.length; };
  assert.ok(avg(steep) < avg(flat) * 0.6, `${avg(steep)} ${avg(flat)}`);
});

test('Kalibrierung Strang x Tempo: 4 Zonen mit Strichen, 4 Baender', () => {
  const m = calibStrandModel.build({}, ctx);
  const { zones, bands } = m.summary.legend;
  assert.deepEqual(zones.map(z => z.value), [0.36, 0.4, 0.44, 0.48]);
  assert.deepEqual(bands.map(b => b.value), [5, 7, 9, 12]);
  assert.deepEqual(zones.map(z => z.marks), [1, 2, 3, 4]);
  const wall = ext(m).filter(s => s.layer > m.params.baseLayers);
  for (const v of [5, 7, 9, 12]) assert.ok(wall.some(s => Math.abs(s.speed - v) < 1e-6), `Tempo ${v}`);
  for (const v of [0.36, 0.4, 0.44, 0.48]) assert.ok(wall.some(s => Math.abs(s.section.d - v) < 1e-3), `Strang ${v}`);
  const marks = ext(m).filter(s => s.layer === 1 && s.comment && /^Zone \d/.test(s.comment));
  assert.equal(marks.length, 4);
  assert.ok(bands.every((b, i) => i === 0 || b.from === bands[i - 1].to));
});

test('Kalibrierung Luefter x Dip: Fussluefter je Zone, Dip je Band', () => {
  const m = calibJoinModel.build({ fanSpan: 100 }, ctx);
  const wall = ext(m).filter(s => s.layer > m.params.baseLayers);
  const late = wall.filter(s => s.from.z > settled(m));
  const joinFans = new Set(late.filter(s => s.role === 'Outer wall').map(s => s.fan));
  for (const v of [0, 25, 50, 100]) assert.ok(joinFans.has(v), `Fuss ${v}`);
  assert.ok(late.filter(s => s.role === 'Bridge').every(s => [0, 25, 50, 100].includes(s.fan)));
  assert.deepEqual(m.summary.legend.bands.map(b => b.value), [0, 0.3, 0.6, 1]);
});

test('Temperatur als Band schaltet die Duese pro Band', () => {
  const m = meshVaseModel.build({ height: 12, bandParam: 'nozzleTemp', bandValues: '200,210,220' }, ctx);
  const temps = m.segments.filter(s => s.temp != null).map(s => s.temp);
  for (const t of [200, 210, 220]) assert.ok(temps.includes(t), `Temp ${t}`);
});

test('Neue Modelle sind registriert, Kurznamen zeigen auf die Vasen', () => {
  for (const k of ['mesh-vase', 'lace-vase', 'kalib-strang', 'kalib-fuss', 'kalib-temp']) assert.ok(MODELS[k], k);
});

for (const [model, material] of [['kalib-strang', 'PLA'], ['kalib-fuss', 'PETG'], ['lace-vase', 'TPU'], ['mesh-vase', 'PLA']]) {
  test(`X2D ${model} ${material}: Datei ok, Hilfsluefter aus, Luefter nur bei Zonen wechselnd`, { skip }, () => {
    const r = generate({ printerProfile: loadProfile('BAMBU_X2D'), nozzle: 0.4, material, model, params: model === 'lace-vase' ? { height: 10 } : {} });
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    const g = r.gcode.split('\n');
    const i = g.findIndex(l => l.startsWith('M106 P2 S0 ; sliceup: Hilfsluefter'));
    assert.ok(i > 0, 'Hilfsluefter aus');
    assert.equal(g[i + 1], 'M106 P10 S0');
    const part = g.filter(l => /^M106 S\d+/.test(l));
    if (model === 'kalib-fuss') assert.ok(part.length > 50, 'Fussluefter je Zone');
    else assert.ok(part.length < 50, `Bauteilluefter konstant ${part.length}`);
    assert.ok(!r.gcode.includes('NaN'));
  });
}

test('X2D TPU: Vorlage abgeleitet, TPU Verstopfungserkennung an, kein Rueckzug vor dem Abstreifen', { skip }, () => {
  const r = generate({ printerProfile: loadProfile('BAMBU_X2D'), nozzle: 0.4, material: 'TPU', model: 'pin-support' });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.match(r.gcode, /M1015\.3 S1 H0\.4/);
  assert.match(r.gcode, /set_filament_type:TPU/);
  assert.ok(!/^G1 E-3 F1800/m.test(r.gcode));
});

function zipTexts(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const eocd = buf.length - 22, count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out = {};
  for (let i = 0; i < count; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true);
    const off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nlen));
    const body = buf.subarray(off + 30 + dv.getUint16(off + 26, true), off + 30 + dv.getUint16(off + 26, true) + csize);
    out[name] = new TextDecoder().decode(method === 8 ? inflateRawSync(body) : body);
    p += 46 + nlen;
  }
  return out;
}

test('X2D .gcode.3mf: TPU und 0.8 Duese tragen die richtigen Angaben', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'sliceup-strand-'));
  const out = join(dir, 'k.gcode');
  const code = run(['kalib-fuss', '--printer', 'x2d', '--nozzle', '0.8', '--material', 'TPU', '--out', out], () => {}, () => {});
  assert.equal(code, 0);
  const z = zipTexts(new Uint8Array(readFileSync(out + '.3mf')));
  const ps = JSON.parse(z['Metadata/project_settings.config']);
  assert.equal(ps.filament_type[0], 'TPU');
  assert.ok(String(ps.nozzle_diameter).startsWith('0.8'));
  assert.match(ps.print_settings_id, /0\.8 nozzle/);
  assert.match(z['Metadata/slice_info.config'], /type="TPU"/);
  assert.match(z['Metadata/plate_1.gcode'], /set_filament_type:TPU/);
});

test('Kalibrierung Fluss x Temperatur: Temperaturen je Material', () => {
  const m = MODELS['kalib-temp'].build({}, { ...ctx, material: 'PETG' });
  assert.deepEqual(m.summary.legend.bands.map(b => b.value), [225, 235, 245, 255]);
  assert.deepEqual(m.summary.legend.zones.map(z => z.value), [0.8, 1, 1.2, 1.4]);
  const temps = new Set(m.segments.filter(s => s.temp != null).map(s => s.temp));
  for (const t of [225, 235, 245, 255]) assert.ok(temps.has(t));
});

test('A1 mini .gcode.3mf: Standard bei auto, Filament und Drucker aus dem CONFIG_BLOCK', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'sliceup-a1m-'));
  for (const material of ['PLA', 'PETG']) {
    const out = join(dir, `k_${material}.gcode`);
    const code = run(['kalib-fuss', '--printer', 'A1MINI', '--material', material, '--out', out], () => {}, () => {});
    assert.equal(code, 0);
    const z = zipTexts(new Uint8Array(readFileSync(out + '.3mf')));
    const ps = JSON.parse(z['Metadata/project_settings.config']);
    assert.equal(ps.printer_settings_id, 'Bambu Lab A1 mini 0.4 nozzle');
    assert.equal(ps.filament_type[0], material);
    assert.equal(ps.filament_settings_id[0], `Generic ${material} @BBL A1M`);
    const si = z['Metadata/slice_info.config'];
    assert.match(si, new RegExp(`type="${material}"`));
    assert.doesNotMatch(si, /Pill|<object /);
    assert.match(si, /printer_model_id" value="N1"/);
    assert.ok(z['Metadata/plate_1.gcode'].includes('; printer_settings_id = Bambu Lab A1 mini 0.4 nozzle'));
  }
  const g = join(dir, 'plain.gcode');
  assert.equal(run(['kalib-fuss', '--printer', 'A1MINI', '--format', 'gcode', '--out', g], () => {}, () => {}), 0);
  assert.ok(readFileSync(g, 'utf8').startsWith('; HEADER_BLOCK_START'));
});

test('Anschluss an den Grundring: Duese knapp ueber dem Ring, voller Fluss, kein Luefter', () => {
  const m = meshVaseModel.build({ height: 10 }, ctx);
  const top = m.params.baseLayers * m.params.baseLayerHeight;
  const wall = ext(m).filter(s => s.layer > m.params.baseLayers);
  const first = wall.slice(0, 5 * (m.params.topSegments + 2));
  assert.ok(Math.min(...wall.map(s => s.z)) <= top + 0.1 + 1e-6, 'Fuss knapp ueber dem Ring');
  assert.ok(first.every(s => s.fan <= 5), 'erste Sektoren ohne Luefter');
  assert.ok(first.filter(s => s.role === 'Bridge').every(s => s.flow > 0.9), 'erste Querstuecke mit vollem Fluss');
  const late = wall.filter(s => s.from.z > settled(m));
  assert.ok(late.every(s => s.fan === 70));
});

test('Luefter Vorlauf: Fussluefter beginnt fanLead Sekunden vor dem Bein runter', () => {
  const m = meshVaseModel.build({ height: 10, fanLead: 0.5, fanSpan: 100, fanJoin: 40 }, ctx);
  const late = ext(m).filter(s => s.from.z > settled(m));
  const i = late.findIndex((s, k) => k > 0 && s.role === 'Bridge' && s.fan === 40 && late[k - 1].fan === 100);
  assert.ok(i > 0);
  let t = 0;
  for (let k = i; late[k].role === 'Bridge'; k++) t += Math.hypot(late[k].x - late[k].from.x, late[k].y - late[k].from.y) / late[k].speed;
  assert.ok(Math.abs(t - 0.5) < 0.02, `Vorlauf ${t}`);
  const off = meshVaseModel.build({ height: 10, fanLead: 0, fanSpan: 100, fanJoin: 40 }, ctx);
  assert.ok(ext(off).filter(s => s.from.z > settled(off) && s.role === 'Bridge').every(s => s.fan === 100));
});

test('Hoch langsam, runter schnell: Beine mit upFactor und downFactor, kalib-auf', () => {
  const m = meshVaseModel.build({ height: 10, upFactor: 0.4, downFactor: 2.5 }, ctx);
  const late = ext(m).filter(s => s.from.z > settled(m));
  const ups = late.filter(s => s.role === 'Outer wall' && s.z > s.from.z + 1e-6);
  const downs = late.filter(s => s.role === 'Outer wall' && s.z < s.from.z - 1e-6);
  assert.ok(ups.every(s => Math.abs(s.speed - 2) < 1e-6), 'hoch 0.4 x 5');
  assert.ok(downs.every(s => Math.abs(s.speed - 12.5) < 1e-6 || Math.abs(s.speed - 2.5) < 1e-6), 'runter 2.5 x 5');
  assert.ok(downs.some(s => Math.abs(s.speed - 12.5) < 1e-6) && downs.some(s => Math.abs(s.speed - 2.5) < 1e-6));
  assert.ok(late.filter(s => s.role === 'Bridge').every(s => Math.abs(s.speed - 5) < 1e-6));
  const k = MODELS['kalib-auf'].build({}, ctx);
  assert.deepEqual(k.summary.legend.zones.map(z => z.value), [0.4, 0.44, 0.48, 0.52]);
  assert.deepEqual(k.summary.legend.bands.map(b => b.value), [0.2, 0.35, 0.5, 0.75]);
});

test('Kringel Warnung ab etwa 1.2 x Duese', () => {
  assert.equal(meshVaseModel.build({ height: 5 }, ctx).warnings.length, 0);
  assert.match(meshVaseModel.build({ height: 5, strand: 0.6 }, ctx).warnings[0], /kringelt/);
  assert.equal(MODELS['kalib-auf'].build({}, ctx).warnings.length, 0);
});

test('Aufsetzen langsam ab einem Strang ueber der Reihe darunter, kalib-naht', () => {
  const m = meshVaseModel.build({ height: 10 }, ctx);
  const late = ext(m).filter(s => s.from.z > settled(m));
  const lands = late.filter(s => s.role === 'Outer wall' && s.z < s.from.z - 1e-6 && Math.abs(s.speed - 2.5) < 1e-6);
  assert.ok(lands.length > 20);
  assert.ok(lands.every(s => s.from.z - s.z <= m.params.strand + m.params.overlap * m.params.rowHeight + 1e-6));
  const fast = meshVaseModel.build({ height: 10, landFactor: 2 }, ctx);
  assert.ok(ext(fast).filter(s => s.from.z > settled(fast) && s.role === 'Outer wall' && s.z < s.from.z - 1e-6).every(s => Math.abs(s.speed - 10) < 1e-6));
  const k = MODELS['kalib-naht'].build({}, ctx);
  assert.deepEqual(k.summary.legend.zones.map(z => z.value), [2, 1, 0.5, 0.25]);
  assert.deepEqual(k.summary.legend.bands.map(b => b.value), [0.8, 1, 1.2, 1.4]);
  assert.equal(k.warnings.length, 0);
});

test('Ueberhang Dach: Radius waechst mit gleichmaessig steigender Neigung', () => {
  const m = MODELS['ueberhang'].build({}, ctx);
  const p = m.params;
  assert.equal(flareRise(p, p.flareFrom), 0);
  assert.ok(Math.abs(flareRise({ ...p, flareStartAngle: 45, flareAngle: 45 }, p.flareFrom + 3) - 3) < 1e-9);
  const d = 1e-4, slope = (flareRise(p, p.height) - flareRise(p, p.height - d)) / d;
  assert.ok(Math.abs(slope - Math.tan(70 * Math.PI / 180)) < 0.01);
  const xs = ext(m).map(s => Math.hypot(s.x - p.centerX, s.y - p.centerY));
  assert.ok(Math.abs(Math.max(...xs) - p.topDiameter / 2) < 0.5);
  assert.ok(p.topDiameter > 70 && p.topDiameter < 80);
  assert.throws(() => MODELS['ueberhang'].build({ topDiameter: 60 }, ctx), /flareAngle/);
});

test('Ueberhang: Reihen bleiben weit ausladend, Fuss landet senkrecht auf dem Querstueck darunter', () => {
  const build = extra => buildStrandWall({ pattern: 'mesh', diameter: 40, height: 24, flareFrom: 4, flareAngle: 70, ...extra }, { nozzle: 0.4, material: 'PLA', center: { x: 0, y: 0 } });
  const S = build({}).segments.filter(s => s.type === 'extrude' && s.section?.model === 'circle');
  const maxR = new Map();
  for (const s of S) if (s.role === 'Bridge') maxR.set(s.layer, Math.max(maxR.get(s.layer) || 0, Math.hypot(s.x, s.y)));
  const rs = [...maxR.values()];
  const shift = Math.max(...rs.slice(1).map((v, i) => v - rs[i]));
  assert.ok(shift > 2, `Reihe wandert ${shift} mm (gewollt weit)`);
  const ang = p => Math.atan2(p.y, p.x);
  const br = [];
  for (let i = 1; i < S.length; i++) if (S[i].role === 'Bridge') br.push([S[i - 1], S[i], i]);
  let checked = 0;
  for (let i = 1; i < S.length - 1; i++) {
    const s = S[i];
    if (!(s.role === 'Outer wall' && S[i + 1].z > s.z + 0.05 && S[i - 1].z > s.z) || s.layer < 20) continue;
    let best = null, bz = Infinity;
    for (const [a, b, j] of br) {
      if (j >= i || b.z < s.z || b.z > bz) continue;
      let d = ang(b) - ang(a), u = ang(s) - ang(a);
      d = ((d + 3 * Math.PI) % (2 * Math.PI)) - Math.PI; u = ((u + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
      const t = u / d;
      if (t >= 0 && t <= 1) { best = Math.hypot(a.x, a.y); bz = b.z; }
    }
    if (best == null) continue;
    assert.ok(Math.abs(Math.hypot(s.x, s.y) - best) < 0.15, `Fuss Schicht ${s.layer} liegt ${(Math.hypot(s.x, s.y) - best).toFixed(2)} mm neben dem Querstueck`);
    checked++;
  }
  assert.ok(checked > 10);
  const lim = build({ maxRowShift: 0.8 }).segments.filter(s => s.role === 'Bridge');
  assert.ok(new Set(lim.map(s => s.layer)).size > rs.length);
});

test('Lampenboden: Loch kreisrund auch bei Stern und Vieleck', () => {
  for (const form of [{ outline: 'star', petals: 5, petalDepth: 0.35 }, { outline: 'polygon', sides: 7 }]) {
    const params = { pattern: 'mesh', diameter: 150, height: 10, floor: 'lamp', holeDiameter: 42, form }, ctx = { nozzle: 0.4, material: 'PLA' };
    const r = buildStrandWall(params, ctx), { centerX: cx, centerY: cy } = resolveStrandParams(params, ctx);
    const lay = r.segments.filter(s => s.layer === 2 && s.type === 'extrude');
    const d = lay.map(s => Math.hypot(s.x - cx, s.y - cy)).sort((a, b) => a - b);
    assert.ok(d[0] > 21 - 0.05, `${form.outline}: Bahn im Loch (${d[0].toFixed(2)})`);
    const ring = d.filter(v => v < 21 + 0.5);
    assert.ok(ring.length > 40, `${form.outline}: kein runder Lochrand`);
  }
});

test('Strangwand: eigene Form wird auf shapeLimit Grad Neigung begrenzt (Rasterpunkt weit gezogen)', () => {
  const cols = 8, rows = 4, f = new Array(cols * rows).fill(1);
  f[2 * cols + 2] = 2.5;
  const form = { profile: [[1, 0], [1, 1]], cage: { cols, rows, f } };
  const ctx = { nozzle: 0.4, material: 'PLA', center: { x: 100, y: 100 } };
  const slope = L => layerSlope(baseShape({ ...form, limitAngle: L, limitHeight: 30 }, 25).base, 30);
  assert.ok(slope(90) > 75 && slope(60) < 63, `Neigung ${slope(90).toFixed(1)} / ${slope(60).toFixed(1)}`);
  const rMax = res => Math.max(...res.segments.filter(s => s.type === 'extrude').map(s => Math.hypot(s.x - 100, s.y - 100)));
  const free = buildStrandWall({ pattern: 'mesh', diameter: 50, height: 30, form, shapeLimit: 90 }, ctx);
  const lim = buildStrandWall({ pattern: 'mesh', diameter: 50, height: 30, form }, ctx);
  assert.ok(rMax(free) > 60 && rMax(lim) < 52, `Ausbeulung ${rMax(free).toFixed(1)} / ${rMax(lim).toFixed(1)} mm`);
  assert.ok(lim.warnings.some(w => /zu steil fuer Wave/.test(w)) && !free.warnings.some(w => /zu steil/.test(w)));
});

test('Strangwand grosse Duese: Tempo aus dem Volumenstrom, Mindesttempo (RatRig 2.4, 13. Okt)', () => {
  const p = resolveStrandParams({ pattern: 'lace' }, { ...ctx, nozzle: 2.4 });
  assert.equal(p.strand, 2.16);
  assert.ok(p.speed > 4 && p.speed < 7, `Tempo ${p.speed}`);
  assert.ok(p.minSpeed > 1.5);
  const r = buildStrandWall({ pattern: 'lace', diameter: 120, height: 12 }, { ...ctx, nozzle: 2.4 });
  const slow = r.segments.filter(s => s.type === 'extrude' && s.layer > 3 && s.speed < p.minSpeed - 0.05);
  assert.equal(slow.length, 0);
  assert.equal(resolveStrandParams({ pattern: 'lace' }, ctx).minSpeed, 0);
});

test('Lace flatTop: Scheitel abgeflacht, Hoehe bleibt', () => {
  const a = buildStrandWall({ pattern: 'lace', diameter: 60, height: 8 }, ctx);
  const b = buildStrandWall({ pattern: 'lace', diameter: 60, height: 8, flatTop: 0.6 }, ctx);
  const top = r => Math.max(...r.segments.map(s => s.z));
  assert.ok(Math.abs(top(a) - top(b)) < 0.3);
  const mid = r => r.segments.filter(s => s.type === 'extrude').map(s => s.z).sort((x, y) => x - y)[Math.floor(r.segments.length / 2)];
  assert.ok(mid(b) >= mid(a) - 1e-6);
});

test('Runden nebeneinander: zweite Runde rueckwaerts aussen, dritte wieder vorwaerts, ohne Rueckzug', () => {
  const one = laceVaseModel.build({ height: 6, diameter: 40, topDiameter: 40 }, ctx);
  const two = laceVaseModel.build({ height: 6, diameter: 40, topDiameter: 40, passes: 2 }, ctx);
  const three = laceVaseModel.build({ height: 6, diameter: 40, topDiameter: 40, passes: 3 }, ctx);
  const len = m => ext(m).filter(s => s.layer > m.params.baseLayers && s.flow >= 0.99).reduce((a, s) => a + Math.hypot(s.x - s.from.x, s.y - s.from.y, s.z - s.from.z), 0);
  assert.ok(Math.abs(len(two) / len(one) - 2) < 0.05, `doppelt ${len(two) / len(one)}`);
  assert.ok(Math.abs(len(three) / len(one) - 3) < 0.08, `dreifach ${len(three) / len(one)}`);
  const rad = s => Math.hypot(s.x - 128, s.y - 128);
  const rMax = m => Math.max(...m.segments.filter(s => s.layer > m.params.baseLayers + 1).map(rad));
  assert.ok(Math.abs(rMax(two) - rMax(one) - two.summary.passGap) < 0.02);
  assert.ok(Math.abs(rMax(three) - rMax(one) - 2 * three.summary.passGap) < 0.02);
  assert.equal(two.segments.filter(s => s.type === 'travel').length, one.segments.filter(s => s.type === 'travel').length);
  const layers = two.segments.map(s => s.layer);
  assert.ok(layers.every((l, i) => i === 0 || l >= layers[i - 1]));
  assert.throws(() => laceVaseModel.build({ passes: 4 }, ctx), /passes/);
});

test('Runden nebeneinander: Wendepunkt wandert mit turnShift', () => {
  const ang = m => {
    const S = m.segments, out = [];
    for (let i = 1; i < S.length; i++) if (S[i].layer !== S[i - 1].layer && S[i].layer > m.params.baseLayers + 1) out.push(Math.round(Math.atan2(S[i].y - 128, S[i].x - 128) * 180 / Math.PI));
    return out;
  };
  const fix = laceVaseModel.build({ height: 8, diameter: 40, topDiameter: 40, passes: 2 }, ctx);
  const wan = laceVaseModel.build({ height: 8, diameter: 40, topDiameter: 40, passes: 2, turnShift: 1 }, ctx);
  const spread = a => Math.max(...a) - Math.min(...a);
  assert.ok(spread(ang(fix)) < 30, `fest ${ang(fix)}`);
  assert.ok(spread(ang(wan)) > spread(ang(fix)) + 40, `wandernd ${ang(wan)}`);
  assert.throws(() => laceVaseModel.build({ turnShift: 4 }, ctx), /turnShift/);
});

test('Sektoren nach Bahnlaenge: gleich breite Felder bei Stern, Kreis unveraendert', () => {
  const c8 = { nozzle: 0.8, material: 'PLA' };
  const feet = m => {
    const W = ext(m).filter(s => s.section?.model === 'circle' && s.z > 6);
    const d = [];
    let run = 0;
    for (let i = 1; i < W.length - 1; i++) {
      run += Math.hypot(W[i].x - W[i - 1].x, W[i].y - W[i - 1].y);
      if (W[i].z < W[i - 1].z && W[i].z <= W[i + 1].z) { d.push(run); run = 0; }
    }
    const e = d.slice(1, -1).sort((x, y) => x - y);
    return e[Math.floor(0.9 * e.length)] / e[Math.floor(0.1 * e.length)];
  };
  const star = { outline: 'star', petals: 7, petalDepth: 0.6 };
  const base = { pattern: 'lace', diameter: 120, height: 14, form: star };
  const old = buildStrandWall({ ...base, sectorWidthMax: 0 }, c8), arc = buildStrandWall({ ...base, sectorArc: true }, c8);
  assert.ok(feet(old) > 2.5, `Winkel ${feet(old)}`);
  assert.ok(feet(arc) < 1.2, `Bahnlaenge ${feet(arc)}`);
  assert.ok(arc.params.sectors > old.params.sectors * 1.5);
  const round = { pattern: 'lace', diameter: 60, height: 8, form: { outline: 'round' } };
  const a = buildStrandWall(round, c8), b = buildStrandWall({ ...round, sectorArc: true }, c8);
  assert.equal(a.params.sectors, b.params.sectors);
  const pa = ext(a), pb = ext(b);
  assert.equal(pa.length, pb.length);
  assert.ok(pa.every((s, i) => Math.hypot(s.x - pb[i].x, s.y - pb[i].y) < 0.05));
});

test('Wave Felder hoechstens 2.5 x Abstand breit, auch wenn die Form oben weit wird', () => {
  const c8 = { nozzle: 0.8, material: 'PLA' };
  const form = { profile: [[0.08, 0], [0.1, 0.6], [1, 1]], outline: 'round' };
  const base = { pattern: 'lace', diameter: 480, height: 80, form, shapeLimit: 75 };
  const span = m => {
    const W = ext(m).filter(s => s.section?.model === 'circle');
    let mx = 0, last = null;
    for (let i = 1; i < W.length - 1; i++) if (W[i].z < W[i - 1].z && W[i].z <= W[i + 1].z) { if (last) mx = Math.max(mx, Math.hypot(W[i].x - last.x, W[i].y - last.y)); last = W[i]; }
    return mx;
  };
  const free = buildStrandWall({ ...base, sectorWidthMax: 0 }, c8), cap = buildStrandWall(base, c8);
  assert.ok(span(free) > 30, `ohne Grenze ${span(free)}`);
  assert.ok(span(cap) <= 25.5, `mit Grenze ${span(cap)}`);
  assert.ok(cap.warnings.some(w => /weitet sich/.test(w)));
  const cyl = { pattern: 'lace', diameter: 80, height: 10 };
  assert.equal(buildStrandWall(cyl, c8).params.sectors, buildStrandWall({ ...cyl, sectorWidthMax: 0 }, c8).params.sectors);
});

test('Strangwand: Felder an der schmalsten Stelle nicht enger als die Untergrenze', () => {
  const c8 = { nozzle: 0.8, material: 'PLA' };
  const form = { profile: [[0.375, 0], [1, 0.5], [0.375, 1]], outline: 'round' };
  const base = { pattern: 'lace', diameter: 160, height: 60, form };
  const free = buildStrandWall({ ...base, sectorWidthFloor: 0 }, c8).params, floor = buildStrandWall(base, c8).params;
  assert.ok(free.sectorWidthMin < floor.sectorWidthFloor, `ohne Grenze ${free.sectorWidthMin}`);
  assert.ok(floor.sectorWidthMin >= floor.sectorWidthFloor - 1e-9, `mit Grenze ${floor.sectorWidthMin}`);
  assert.ok(floor.sectors < free.sectors);
  const cyl = { pattern: 'lace', diameter: 80, height: 10 };
  assert.equal(buildStrandWall(cyl, c8).params.sectors, buildStrandWall({ ...cyl, sectorWidthFloor: 0 }, c8).params.sectors);
});

test('Lampenloch prueft nur den Boden, enger Hals oben ist kein Hindernis', () => {
  const ctx = { nozzle: 0.4, material: 'PLA' };
  const form = { outline: 'round', profile: [[1, 0], [1, 0.4], [0.3, 0.8], [0.3, 1]] };
  const r = buildStrandWall({ pattern: 'lace', diameter: 120, height: 150, form, floor: 'lamp', holeDiameter: 40.5 }, ctx);
  assert.ok(r.segments.length > 0);
});

test('Strangwand: rowSlope gibt flachen Taillen hoehere Reihen, Zylinder bleibt gleich', () => {
  const c8 = { nozzle: 0.8, material: 'PLA' };
  const form = { profile: [[1, 0], [0.5, 0.5], [1, 1]], outline: 'round' };
  const base = { pattern: 'lace', diameter: 120, height: 80, form };
  const mid = m => ext(m).filter(s => Math.abs(s.z - 40) < 4).length;
  const off = buildStrandWall(base, c8), on = buildStrandWall({ ...base, rowSlope: 1 }, c8);
  assert.ok(mid(on) < 0.85 * mid(off), `Taille ${mid(on)} statt ${mid(off)}`);
  const low = m => ext(m).filter(s => s.z < 8).length;
  assert.equal(low(on), low(off));
  const cyl = { pattern: 'lace', diameter: 80, height: 10 };
  assert.equal(ext(buildStrandWall({ ...cyl, rowSlope: 1 }, c8)).length, ext(buildStrandWall(cyl, c8)).length);
});

test('Strangwand: dipFlat kuerzt den Dip an flachen schmalen Stellen, Standard bleibt gleich', () => {
  const c8 = { nozzle: 0.8, material: 'PLA' };
  const form = { profile: [[1, 0], [0.5, 0.5], [1, 1]], outline: 'round' };
  const base = { pattern: 'lace', diameter: 120, height: 80, form, rowScale: 0.66 };
  const dips = (m, lo, hi) => {
    const z = ext(m).map(s => s.z), d = [];
    let crest = null;
    for (let i = 1; i < z.length - 1; i++) {
      if (z[i] >= z[i - 1] && z[i] > z[i + 1]) crest = z[i];
      if (z[i] <= z[i - 1] && z[i] < z[i + 1] && crest != null && z[i] > lo && z[i] < hi) d.push(crest - z[i]);
    }
    return d.reduce((a, b) => a + b, 0) / d.length;
  };
  const full = buildStrandWall(base, c8), cut = buildStrandWall({ ...base, dipFlat: 0.4 }, c8), same = buildStrandWall({ ...base, dipFlat: 1 }, c8);
  assert.deepEqual(ext(same).map(s => s.z), ext(full).map(s => s.z));
  assert.ok(dips(cut, 38, 42) < dips(full, 38, 42) - 0.05, `Taille ${dips(cut, 38, 42)} statt ${dips(full, 38, 42)}`);
});

test('Strangwand: topFade macht die Wellen oben flach', () => {
  const c8 = { nozzle: 0.8, material: 'PLA' };
  const base = { pattern: 'lace', diameter: 80, height: 30 };
  const amp = m => {
    const w = ext(m).map(s => s.z).slice(-240);
    return Math.max(...w) - Math.min(...w);
  };
  const off = buildStrandWall(base, c8), on = buildStrandWall({ ...base, topFade: 4, topMin: 0.45 }, c8);
  assert.ok(amp(on) < 0.75 * amp(off), `oben ${amp(on)} statt ${amp(off)}`);
  const low = m => ext(m).filter(s => s.z < 10).map(s => s.z);
  assert.equal(low(on).length, low(off).length);
});

test('Strangwand: rowSurface macht Reihen an Schraegen niedriger, dipMin haelt den Fuss auf dem Scheitel', () => {
  const c8 = { nozzle: 0.8, material: 'PLA' };
  const form = { profile: [[1, 0], [0.5, 0.5], [1, 1]], outline: 'round' };
  const base = { pattern: 'lace', diameter: 120, height: 80, form };
  const slope = m => ext(m).filter(s => s.z > 15 && s.z < 25).length;
  const off = buildStrandWall(base, c8), on = buildStrandWall({ ...base, rowSurface: 1 }, c8);
  assert.ok(slope(on) > 1.2 * slope(off), `Schraege ${slope(on)} statt ${slope(off)}`);
  const cyl = { pattern: 'lace', diameter: 80, height: 10 };
  assert.equal(ext(buildStrandWall({ ...cyl, rowSurface: 1 }, c8)).length, ext(buildStrandWall(cyl, c8)).length);
  const feet = m => { const z = ext(m).map(s => s.z); return z.filter((v, i) => i > 0 && i < z.length - 1 && v <= z[i - 1] && v < z[i + 1] && v > 15 && v < 25); };
  const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  const deep = buildStrandWall({ ...base, rowSurface: 1, dipMin: 0.3 }, c8);
  assert.ok(feet(deep).length > 0 && feet(on).length > 0);
  assert.ok(Math.min(...ext(deep).map(s => s.z).slice(0, 50)) <= Math.min(...ext(on).map(s => s.z).slice(0, 50)) + 1e-9);
  assert.ok(avg(feet(deep)) !== avg(feet(on)));
});

test('Lace: Linienstreifen und Linienringe liegen waagrecht und gestapelt', () => {
  const ctx = { nozzle: 0.8, material: 'PLA', center: { x: 128, y: 128 } };
  const base = { pattern: 'lace', diameter: 80, height: 20 };
  const plain = buildStrandWall(base, ctx).segments.filter(s => s.type === 'extrude' && s.section?.model === 'circle');
  const res = buildStrandWall({ ...base, lines: [[0, 10]], lineRings: [[15, 18]] }, ctx);
  const wall = res.segments.filter(s => s.type === 'extrude' && s.section?.model === 'circle');
  assert.ok(wall.length > plain.length);
  const band = wall.filter(s => s.z < 12 && s.flow > 1.2 && Math.abs(Math.atan2(s.y - 128, s.x - 128)) < 0.05);
  assert.ok(band.length > 10);
  const zs = [...new Set(band.map(s => Math.round(s.z)))].sort((a, b) => a - b);
  for (let i = 1; i < zs.length; i++) assert.ok(zs[i] - zs[i - 1] <= 2);
  const ring = wall.filter(s => s.z > 16.6 && s.z < 17.5);
  assert.ok(ring.length && ring.every(s => s.flow > 1.2));
  for (const s of band) assert.equal(s.speed, res.params.lineSpeed);
  assert.throws(() => buildStrandWall({ ...base, lines: [[0]] }, ctx), /lines/);
});

test('Lace: Linienband in mehreren flachen Schichten hin und her', () => {
  const ctx = { nozzle: 0.4, material: 'PLA', center: { x: 128, y: 128 } };
  const res = buildStrandWall({ pattern: 'lace', diameter: 60, height: 12, lines: [[0, 12]], lineRamp: 0.8, lineLayers: 3 }, ctx);
  const band = res.segments.filter(s => s.type === 'extrude' && s.section?.model === 'circle' && s.z > 6 && s.z < 8 && Math.abs(Math.atan2(s.y - 128, s.x - 128)) < 0.08);
  const lv = new Set(band.map(s => Math.round(s.z / 0.3)));
  assert.ok(lv.size >= 5);
  assert.throws(() => buildStrandWall({ pattern: 'lace', diameter: 60, height: 12, lines: [[0, 12]], lineLayers: 2 }, ctx), /lineLayers/);
});
