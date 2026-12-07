import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FILAMENT_AREA } from '../src/constants.js';
import { fmtFeed, fmtXYZ, fmtE, roundFeed, floorFeed, fmtDuration } from '../src/format.js';
import {
  sectionArea, extrusionE, eFromVolume, pinDiameter, pinRiseSpeed, pinFlowRate, resolvePath
} from '../src/extrusion.js';
import { rect, stadium, circle, volume, PathBuilder } from '../src/geometry.js';
import { ORIGINAL_PIN_FLOW_RATE } from '../src/models/pin-support.js';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} ${a} != ${b} (+-${eps})`);

test('Filamentquerschnitt 1.75 mm', () => {
  near(FILAMENT_AREA, 2.40528, 1e-5);
});

test('Querschnitte und E pro mm wie im FullControl Original', () => {
  near(sectionArea(rect(0.4, 0.2)) / FILAMENT_AREA, 0.033260, 1e-6, 'Rechteck 0.4 x 0.2');
  near(sectionArea(circle(0.4)) / FILAMENT_AREA, 0.052245, 1e-6, 'Kreis 0.4');
  near(sectionArea(circle(1.2)) / FILAMENT_AREA, 0.470204, 1e-6, 'Kreis 1.2');
  near(sectionArea(stadium(0.42, 0.2)), 0.2 * (0.42 - 0.2 * (1 - Math.PI / 4)), 1e-12);
  near(extrusionE(rect(0.4, 0.2), 10), 0.33260, 1e-5);
  near(extrusionE(rect(0.4, 0.2), 10, 1.1), 0.36586, 1e-5, 'Flussfaktor');
  near(eFromVolume(0.5), 0.207876, 1e-6, 'Fuss 0.5 mm3');
});

test('Pin Formel d = sqrt(4 Q / (pi v))', () => {
  near(pinDiameter(ORIGINAL_PIN_FLOW_RATE, 10 / 60), 1.2, 1e-12);
  near(pinRiseSpeed(ORIGINAL_PIN_FLOW_RATE, 1.2) * 60, 10, 1e-9, 'F10 im Original');
  near(pinRiseSpeed(ORIGINAL_PIN_FLOW_RATE, 3.0) * 60, 1.6, 1e-9);
  assert.equal(fmtFeed(pinRiseSpeed(ORIGINAL_PIN_FLOW_RATE, 3.0) * 60), '1.60');
  near(pinFlowRate(1.2, 10 / 60), ORIGINAL_PIN_FLOW_RATE, 1e-12);
});

test('Zahlenformat: XYZ 3, E 5, F ganzzahlig, unter 10 mit 2 Stellen', () => {
  assert.equal(fmtXYZ(128), '128');
  assert.equal(fmtXYZ(123.20004), '123.2');
  assert.equal(fmtXYZ(-0.0001), '0');
  assert.equal(fmtE(0.2078757), '0.20788');
  assert.equal(fmtE(-0.8), '-0.8');
  assert.equal(fmtFeed(500), '500');
  assert.equal(fmtFeed(45.6), '46');
  assert.equal(fmtFeed(10), '10');
  assert.equal(fmtFeed(9.999), '10');
  assert.equal(fmtFeed(1.6), '1.60');
  assert.equal(fmtFeed(0.027 * 60), '1.62');
  assert.equal(roundFeed(0.004), 0);
  assert.throws(() => fmtFeed(0.004));
  assert.equal(floorFeed(6000.9), 6000);
  assert.equal(floorFeed(1.609), 1.6);
  assert.equal(fmtDuration(393.4), '6m 33s');
  assert.equal(fmtDuration(7409), '2h 3m 29s');
  assert.equal(fmtDuration(45), '45s');
});

function ctx(extra = {}) {
  return { maxFlow: 8, travelSpeed: 200, nozzle: 0.4, layerHeightRef: 0.2, previewNudge: 0.001, ...extra };
}

test('resolvePath: Drosselung auf die Volumenstromgrenze', () => {
  const b = new PathBuilder();
  b.travelTo(10, 10, 0.2);
  b.extrudeTo(110, 10, 0.2, { section: rect(0.4, 0.2), speed: 200 });
  const r = resolvePath(b.segments(), ctx());
  const s = r.segments[1];
  assert.equal(s.clamped, true);
  assert.ok(s.flowRate <= 8 + 1e-9, `Q ${s.flowRate}`);
  assert.ok(s.flowRate > 7.9);
  assert.equal(s.feed, 6000);
  assert.ok(r.problems.some(p => p.code === 'flow-clamped'));
});

test('resolvePath: Ziel Volumenstrom ergibt das Tempo', () => {
  const b = new PathBuilder();
  b.travelTo(10, 10, 0.2);
  b.extrudeTo(20, 10, 0.2, { section: rect(0.4, 0.2), flowRate: 2 });
  const s = resolvePath(b.segments(), ctx()).segments[1];
  near(s.speed, 25, 0.01);
  near(s.flowRate, 2, 0.01);
});

test('resolvePath: senkrechte Extrusion wird fuer die Vorschau um 0.001 versetzt', () => {
  const b = new PathBuilder();
  b.travelTo(50, 50, 0.2);
  b.extrudeTo(50, 50, 20.2, { section: circle(1.2), speed: 10 / 60 });
  const r = resolvePath(b.segments(), ctx());
  const s = r.segments[1];
  assert.equal(s.x, 50.001);
  assert.equal(s.nudged, true);
  assert.equal(s.feed, 10);
  assert.equal(s.e, 9.40408);
  near(s.time, 120, 1e-6);
  const plain = resolvePath(b.segments(), ctx({ previewNudge: 0 })).segments[1];
  assert.equal(plain.x, 50);
});

test('resolvePath: Segmente ohne Laenge fallen weg, Extrusion ohne Start ist ein Fehler', () => {
  const b = new PathBuilder();
  b.travelTo(10, 10, 0.2);
  b.extrudeTo(10.0001, 10, 0.2, { section: rect(0.4, 0.2), speed: 10 });
  const r = resolvePath(b.segments(), ctx());
  assert.equal(r.segments.length, 1);
  assert.equal(r.counts.dropped, 1);

  const bad = [{ type: 'extrude', x: 1, y: 1, z: 0.2, section: rect(0.4, 0.2), speed: 10, layer: 1 }];
  const r2 = resolvePath(bad, ctx());
  assert.ok(r2.problems.some(p => p.level === 'error' && p.code === 'no-start'));
});

test('resolvePath: stehende Extrusion (Klecks)', () => {
  const b = new PathBuilder();
  b.travelTo(10, 10, 0.2);
  b.stationary(0.5, { flowRate: 10 });
  const r = resolvePath(b.segments(), ctx());
  const s = r.segments[1];
  assert.equal(s.type, 'stationary');
  assert.equal(s.e, 0.20788);
  assert.equal(s.clamped, true);
  assert.ok(s.flowRate <= 8);
  near(s.time, 0.5 / 8, 0.002);
});

test('resolvePath: stehende Extrusion an der Grenze bleibt nach dem Runden unter maxFlow (C1)', () => {
  for (const opts of [{ flowRate: 8 }, { duration: 0.2563 }, { duration: 2.05 / 8 }]) {
    const b = new PathBuilder();
    b.travelTo(10, 10, 0.2);
    b.stationary(2.05, opts);
    const r = resolvePath(b.segments(), ctx());
    const s = r.segments[1];
    assert.ok(s, JSON.stringify(r.problems));
    assert.ok(s.feed / 60 * FILAMENT_AREA <= 8 * (1 + 1e-9), `${JSON.stringify(opts)}: F${s.feed} ergibt ${s.feed / 60 * FILAMENT_AREA} mm3/s`);
    assert.ok(s.flowRate <= 8 * (1 + 1e-9), `${JSON.stringify(opts)}: Q ${s.flowRate}`);
  }
});

test('resolvePath: stehende Extrusion ohne flowRate und duration ist ein Fehler (C1)', () => {
  const raw = [
    { type: 'travel', x: 1, y: 1, z: 0.2 },
    { type: 'stationary', x: 1, y: 1, z: 0.2, section: volume(1) }
  ];
  const r = resolvePath(raw, ctx());
  assert.ok(r.problems.some(p => p.level === 'error' && p.code === 'no-speed' && p.index === 1), JSON.stringify(r.problems));
});

test('stehende Extrusion mit speed: Builder wirft, rohes Segment ist ein Fehler', () => {
  const b = new PathBuilder();
  b.travelTo(1, 1, 0.2);
  assert.throws(() => b.stationary(1, { speed: 5 }), /stationary: speed/);
  b.set({ speed: 30 });
  const s = b.stationary(1, { flowRate: 2 });
  assert.equal(s.speed, null, 'geerbtes Tempo faellt weg');
  const raw = [
    { type: 'travel', x: 1, y: 1, z: 0.2 },
    { type: 'stationary', x: 1, y: 1, z: 0.2, section: volume(1), speed: 5 }
  ];
  const r = resolvePath(raw, ctx());
  assert.ok(r.problems.some(p => p.level === 'error' && p.code === 'stationary-speed'), JSON.stringify(r.problems));
  raw[1].flowRate = 1;
  assert.equal(resolvePath(raw, ctx()).problems.filter(p => p.level === 'error').length, 0);
});

test('volume Querschnitt: E = V / A_fil unabhaengig von der Laenge (C6)', () => {
  for (const len of [1, 7, 30]) {
    const b = new PathBuilder();
    b.travelTo(10, 10, 0.2);
    b.extrudeTo(10 + len, 10, 0.2, { section: volume(0.5), speed: 10 });
    const s = resolvePath(b.segments(), ctx()).segments[1];
    assert.equal(s.e, 0.20788, `Laenge ${len}`);
    assert.equal(s.volume, 0.5);
  }
  assert.ok(Number.isNaN(sectionArea(volume(0.5))), 'volume hat keinen Querschnitt');
  assert.ok(Number.isNaN(sectionArea(null)));
  assert.throws(() => sectionArea({ model: 'hexagon', w: 1 }), /Unbekanntes Querschnittsmodell/);
});

test('resolvePath: Warnung wenn das Runden von F das Tempo um mehr als 2 % verschiebt (SIM-08)', () => {
  const b = new PathBuilder();
  b.travelTo(10, 10, 0.2);
  const v = pinRiseSpeed(ORIGINAL_PIN_FLOW_RATE, 0.8);
  near(v * 60, 22.5, 0.01);
  b.extrudeTo(10, 10, 20.2, { section: circle(0.8), speed: v });
  const r = resolvePath(b.segments(), ctx());
  const s = r.segments[1];
  assert.ok([22, 23].includes(s.feed), `F${s.feed}`);
  near(s.time, s.length / (s.feed / 60), 1e-9);
  near(s.flowRate, s.e * FILAMENT_AREA / s.time, 1e-9);
  const w = r.problems.find(p => p.code === 'feed-rounding');
  assert.ok(w && w.level === 'warning' && w.index === 1, JSON.stringify(r.problems));
  const b2 = new PathBuilder();
  b2.travelTo(10, 10, 0.2);
  b2.extrudeTo(10, 10, 20.2, { section: circle(1.2), speed: 10 / 60 });
  assert.ok(!resolvePath(b2.segments(), ctx()).problems.some(p => p.code === 'feed-rounding'));
});

test('resolvePath: Rollen gegen die Bambu Liste (C4)', () => {
  const b = new PathBuilder();
  b.set({ section: rect(0.4, 0.2), speed: 10 });
  b.travelTo(0, 0, 0.2);
  b.extrudeTo(5, 0, 0.2, { role: 'support' });
  b.extrudeTo(10, 0, 0.2, { role: 'Wand' });
  b.extrudeTo(15, 0, 0.2, { role: 'Wand' });
  b.extrudeTo(20, 0, 0.2, { role: 'Support' });
  const r = resolvePath(b.segments(), ctx());
  assert.equal(r.segments[1].role, 'Support', 'Gross und Kleinschreibung korrigiert');
  assert.ok(r.problems.some(p => p.level === 'info' && p.code === 'role-case'));
  const warn = r.problems.filter(p => p.code === 'role');
  assert.equal(warn.length, 1, 'gesammelt');
  assert.equal(warn[0].level, 'warning');
  assert.match(warn[0].message, /2 Segment\(e\) ab Segment 2/);
  assert.equal(r.segments[2].role, 'Wand', 'unbekannte Rolle bleibt stehen');
  const raw = [{ type: 'travel', x: 1, y: 1, z: 0.2 }, { type: 'extrude', x: 5, y: 1, z: 0.2, section: rect(0.4, 0.2), speed: 10, role: null }];
  const r2 = resolvePath(raw, ctx());
  assert.equal(r2.segments[1].role, 'Outer wall');
  assert.equal(r2.problems.filter(p => p.code === 'role').length, 0);
});

test('resolvePath: Rueckzug pro Fahrt wird geprueft (C5)', () => {
  const mk = retract => [
    { type: 'travel', x: 1, y: 1, z: 0.2 },
    { type: 'extrude', x: 5, y: 1, z: 0.2, section: rect(0.4, 0.2), speed: 10 },
    { type: 'travel', x: 50, y: 1, z: 0.2, retract }
  ];
  for (const bad of [{}, { len: -1 }, { len: 'viel' }, { len: 1, laenge: 2 }, { len: 1, speed: 0 }, { len: 1, hop: -0.2 }, 5]) {
    const r = resolvePath(mk(bad), ctx());
    const e = r.problems.find(p => p.code === 'retract');
    assert.ok(e && e.level === 'error' && e.index === 2, `${JSON.stringify(bad)}: ${JSON.stringify(r.problems)}`);
  }
  const ok = resolvePath(mk({ len: 1, speedF: 1800 }), ctx());
  assert.equal(ok.problems.filter(p => p.level === 'error').length, 0);
  assert.deepEqual(ok.segments[2].retract, { len: 1, speedF: 1800, deSpeedF: 1800, hop: 0 });
  assert.deepEqual(resolvePath(mk({ len: 0.8, speed: 30, deSpeed: 20, hop: 0.4 }), ctx()).segments[2].retract,
    { len: 0.8, speedF: 1800, deSpeedF: 1200, hop: 0.4 });
  assert.equal(resolvePath(mk(false), ctx()).segments[2].retract, false);
  assert.equal(resolvePath(mk({ len: 0 }), ctx()).segments[2].retract, false);
  const raw = mk(null);
  raw[1].retract = { len: 1 };
  assert.ok(resolvePath(raw, ctx()).problems.some(p => p.level === 'warning' && p.code === 'retract-ignored'));
});

test('resolvePath: Standardwerte fuer rohe Segmente, Extruder Warnung (C9)', () => {
  const raw = [
    { type: 'travel', x: 1, y: 1, z: 0.2 },
    { type: 'extrude', x: 5, y: 1, z: 0.2, section: rect(0.4, 0.2), speed: 10 },
    { type: 'extrude', x: 9, y: 1, z: 0.2, section: rect(0.4, 0.2), speed: 10, extruder: 2 }
  ];
  const r = resolvePath(raw, ctx());
  assert.equal(r.segments[1].layer, 1, 'Schicht 1 wie im PathBuilder');
  assert.equal(r.segments[1].flow, 1);
  assert.equal(r.segments[1].extruder, 0);
  assert.equal(r.segments[1].role, 'Outer wall');
  const w = r.problems.find(p => p.code === 'extruder');
  assert.ok(w && w.level === 'warning' && w.index === 2, JSON.stringify(r.problems));
});

test('resolvePath: Querschnitt wird geprueft (C6)', () => {
  const mk = section => [
    { type: 'travel', x: 1, y: 1, z: 0.2 },
    { type: 'extrude', x: 5, y: 1, z: 0.2, section, speed: 10 }
  ];
  const cases = [
    [null, 'no-section'], [{ model: 'rect', w: 0.4 }, 'section'], [{ model: 'rect', w: 0.4, h: -0.2 }, 'section'],
    [{ model: 'circle', d: NaN }, 'section'], [{ model: 'stadium', w: '0.4', h: 0.2 }, 'section'], [{ model: 'hexagon', w: 1, h: 1 }, 'section']
  ];
  for (const [sec, code] of cases) {
    const r = resolvePath(mk(sec), ctx());
    assert.ok(r.problems.some(p => p.level === 'error' && p.code === code && p.index === 1), `${JSON.stringify(sec)}: ${JSON.stringify(r.problems)}`);
  }
  const flow = mk(rect(0.4, 0.2));
  flow[1].flow = -1;
  assert.ok(resolvePath(flow, ctx()).problems.some(p => p.code === 'flow-factor'));
});
