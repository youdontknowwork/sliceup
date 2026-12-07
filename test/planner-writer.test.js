import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PathBuilder, rect, circle } from '../src/geometry.js';
import { resolvePath } from '../src/extrusion.js';
import { layerTable, planPath } from '../src/planner.js';
import { renderMove, renderLayer, renderOps, renderHeader } from '../src/writer-bambu.js';
import { progress, minutesLeft } from '../src/time.js';

const RETRACT = { len: 0.8, speedF: 1800, deSpeedF: 1800, hop: 0.4 };

function plan(builder, ctx = {}) {
  const r = resolvePath(builder.segments(), { maxFlow: 8, travelSpeed: 200, nozzle: 0.4, layerHeightRef: 0.2, previewNudge: 0.001 });
  const layers = layerTable(r.segments);
  const ops = planPath(r.segments, { retract: RETRACT, layers, initialTemp: 210, ...ctx });
  const { lines } = renderOps(ops, { prepSec: 0, totalSec: 1000 });
  return { ops, lines, layers };
}

test('Fahrt ueber 1 mm: Rueckzug, Z Hub, Fahrt, Senken, Zurueckschieben', () => {
  const b = new PathBuilder();
  b.set({ section: rect(0.4, 0.2), speed: 10 });
  b.travelTo(10, 10, 0.2);
  b.extrudeTo(20, 10, 0.2);
  b.travelTo(40, 10, 0.2);
  b.extrudeTo(50, 10, 0.2);
  const { lines } = plan(b);
  const i = lines.indexOf('G1 X20 E0.3326 F600');
  assert.ok(i > 0, lines.join('\n'));
  assert.deepEqual(lines.slice(i + 1, i + 6), ['G1 E-0.8 F1800', 'G1 Z0.6 F1200', 'G1 X40 F12000', 'G1 Z0.2 F1200', 'G1 E0.8 F1800']);
  assert.equal(lines[i + 6], 'G1 X50 E0.3326 F600');
});

test('Kurze Fahrt ohne Rueckzug, retract false schaltet ab', () => {
  const b = new PathBuilder();
  b.set({ section: rect(0.4, 0.2), speed: 10 });
  b.travelTo(10, 10, 0.2);
  b.extrudeTo(20, 10, 0.2);
  b.travelTo(20.5, 10, 0.2);
  b.extrudeTo(30, 10, 0.2);
  b.travelTo(60, 10, 0.2, { retract: false });
  b.extrudeTo(70, 10, 0.2);
  const { lines } = plan(b);
  assert.equal(lines.filter(l => l.startsWith('G1 E-')).length, 1, 'nur die erste Fahrt ins Unbekannte');
  assert.ok(lines.includes('G1 X20.5 F12000'));
  assert.ok(lines.includes('G1 X60 F12000'));
});

test('Schichten, Vorschau Tags, Luefter, Temperatur, Pause', () => {
  const b = new PathBuilder();
  b.set({ section: rect(0.4, 0.2), speed: 10, fan: 0, role: 'Bottom surface' });
  b.travelTo(10, 10, 0.2);
  b.extrudeTo(20, 10, 0.2);
  b.extrudeTo(20, 10, 5.2, { layer: 2, section: circle(1.2), speed: 0.2, fan: 100, role: 'Support', temp: 205, dwell: 3 });
  const { lines, layers } = plan(b);
  assert.equal(layers.count, 2);
  assert.deepEqual(lines.filter(l => l.startsWith('M73 L')), ['M73 L1', 'M73 L2']);
  assert.ok(lines.includes('; FEATURE: Bottom surface'));
  assert.ok(lines.includes('; FEATURE: Support'));
  assert.ok(lines.includes('; LINE_WIDTH: 1.200000'));
  assert.ok(lines.includes('M106 S0'));
  assert.ok(lines.includes('M106 S255'));
  assert.ok(lines.includes('M104 S205'));
  assert.ok(lines.includes('M400 P3000'));
  const p = lines.indexOf('M400 P3000');
  assert.equal(lines[p - 1], 'G1 E-0.8 F1800');
  assert.equal(lines[p + 1], 'G1 E0.8', 'F bleibt modal 1800');
  assert.ok(lines.some(l => /^G1 X20\.001 Z5\.2 E/.test(l)));
});

test('Writer: Zeilenformat und Schichtblock', () => {
  assert.equal(renderMove({ axes: { X: 1.23456, Y: 2, Z: 0.2, E: 0.123456 }, feed: 1.6 }), 'G1 X1.235 Y2 Z0.2 E0.12346 F1.60');
  assert.equal(renderMove({ axes: { E: -0.8 }, feed: null }), 'G1 E-0.8');
  assert.deepEqual(renderLayer({ n: 3, total: 41, z: 20.452, h: 0.4 }), [
    '; CHANGE_LAYER', '; Z_HEIGHT: 20.452', '; LAYER_HEIGHT: 0.4',
    '; layer num/total_layer_count: 3/41', '; update layer progress', 'M73 L3', 'M991 S0 P2 ;notify layer change'
  ]);
  assert.deepEqual(renderLayer({ n: 2, total: 9, z: 0.8, h: 0.4 }, () => ({ pre: ['M201 N1 Y8000'], post: ['M1007 L1'] })), [
    '; CHANGE_LAYER', '; Z_HEIGHT: 0.8', '; LAYER_HEIGHT: 0.4',
    'M201 N1 Y8000', '; update layer progress', 'M73 L2', 'M991 S0 P1 ;notify layer change', 'M1007 L1'
  ]);
  const head = renderHeader({ modelSec: 393.4, totalSec: 753.4, layerCount: 41, filamentLength: 80.18763, filamentVolume: 192.8739, filamentWeight: 0.2392, density: 1.24, maxZ: 30.196 });
  assert.equal(head[0], '; HEADER_BLOCK_START');
  assert.equal(head[1], '; BambuStudio 02.06.00.51');
  assert.equal(head[2], '; model printing time: 6m 33s; total estimated time: 12m 33s');
  assert.equal(head[4], '; total filament length [mm] : 80.19');
  assert.equal(head[5], '; total filament volume [cm^3] : 192.87');
  assert.equal(head[9], '; max_z_height: 30.20');
});

test('M73 wie Bambu Studio: P abgerundet, R = int((Rest + 0.5) / 60)', () => {
  assert.deepEqual(progress(360, 753.4), { P: 47, R: 6 });
  assert.deepEqual(progress(753.4, 753.4), { P: 99, R: 0 });
  assert.equal(minutesLeft(89.4), 1);
  assert.equal(minutesLeft(89.6), 1);
  assert.equal(minutesLeft(119.6), 2);
});

function pinAndTravel(pinTop, to = { x: 40, y: 10 }) {
  const b = new PathBuilder();
  b.set({ section: rect(0.4, 0.2), speed: 10 });
  b.travelTo(0, 10, 0.2);
  b.extrudeTo(5, 10, 0.2);
  b.travelTo(10, 10, 0.2);
  b.extrudeTo(10, 10, pinTop, { section: circle(1.2), speed: 10 / 60, layer: 2 });
  b.travelTo(0, 12, 0.2, { layer: 3 });
  b.extrudeTo(5, 12, 0.2, { layer: 3 });
  b.travelTo(to.x, to.y, 0.2, { layer: 3 });
  b.extrudeTo(to.x + 5, to.y, 0.2, { layer: 3 });
  return b;
}

test('Fahrt ueber einen stehenden Pin hebt mindestens 1 mm ueber die Spitze (P3)', () => {
  const problems = [];
  const { ops } = plan(pinAndTravel(20.2), { problems });
  const hops = ops.filter(o => o.op === 'move' && o.kind === 'hop').map(o => o.axes.Z);
  assert.ok(hops.some(z => z >= 21.2 - 1e-9), `Hubhoehen ${hops}`);
  const i = ops.findIndex(o => o.op === 'move' && o.kind === 'travel' && o.axes.X === 40);
  let z = null;
  for (let k = i - 1; k >= 0; k--) if (ops[k].op === 'move' && ops[k].axes.Z != null) { z = ops[k].axes.Z; break; }
  assert.ok(z >= 21.2 - 1e-9, `Z vor der Fahrt ueber den Pin ${z}`);
  assert.ok(problems.some(p => p.code === 'travel-lift' && p.level === 'info'), JSON.stringify(problems));
});

test('Fahrt weit weg vom Pin bleibt beim normalen Z Hub', () => {
  const b = new PathBuilder();
  b.set({ section: rect(0.4, 0.2), speed: 10 });
  b.travelTo(10, 10, 0.2);
  b.extrudeTo(10, 10, 20.2, { section: circle(1.2), speed: 10 / 60 });
  b.travelTo(60, 60, 0.2, { layer: 2 });
  b.extrudeTo(70, 60, 0.2, { layer: 2 });
  b.travelTo(100, 60, 0.2, { layer: 2 });
  b.extrudeTo(110, 60, 0.2, { layer: 2 });
  const problems = [];
  const { lines } = plan(b, { problems });
  const i = lines.indexOf('G1 X100 F12000');
  assert.equal(lines[i - 1], 'G1 Z0.6 F1200', lines.join('\n'));
});

test('Senken neben hohem Material: Warnung fuer den Heizblock (P3)', () => {
  const b = new PathBuilder();
  b.set({ section: rect(0.4, 0.2), speed: 10 });
  b.travelTo(10, 10, 0.2);
  b.extrudeTo(10, 10, 20.2, { section: circle(1.2), speed: 10 / 60 });
  b.travelTo(15, 10, 0.2, { layer: 2 });
  b.extrudeTo(20, 10, 0.2, { layer: 2 });
  const problems = [];
  plan(b, { problems });
  const w = problems.find(p => p.code === 'head-collision');
  assert.ok(w && w.level === 'warning', JSON.stringify(problems));
  assert.match(w.message, /Z 20\.2/);
});

test('Erste Fahrt aus unbekannter Lage laeuft auf mindestens Z2 (P4)', () => {
  const b = new PathBuilder();
  b.set({ section: rect(0.4, 0.2), speed: 10 });
  b.travelTo(10, 10, 0.2);
  b.extrudeTo(20, 10, 0.2);
  const { lines } = plan(b);
  const i = lines.indexOf('G1 X10 Y10 F12000');
  assert.ok(i > 0, lines.join('\n'));
  assert.equal(lines[i - 1], 'G1 Z2 F1200');
  assert.equal(lines[i + 1], 'G1 Z0.2 F1200');
  const b2 = new PathBuilder();
  b2.set({ section: rect(0.4, 0.2), speed: 10 });
  b2.travelTo(10, 10, 5);
  b2.extrudeTo(20, 10, 5);
  const l2 = plan(b2).lines;
  assert.equal(l2[l2.indexOf('G1 X10 Y10 F12000') - 1], 'G1 Z5.4 F1200');
});

test('Beschleunigung, Z Fahrt ohne XY, zwei senkrechte Extrusionen hintereinander', () => {
  const b = new PathBuilder();
  b.set({ section: rect(0.4, 0.2), speed: 10 });
  b.travelTo(10, 10, 0.2);
  b.extrudeTo(20, 10, 0.2, { accel: 500 });
  b.travelTo(20, 10, 1.2);
  b.extrudeTo(20, 10, 3.2, { section: circle(1.2), speed: 10 / 60 });
  b.extrudeTo(20, 10, 5.2, { section: circle(1.2), speed: 10 / 60 });
  const { lines } = plan(b);
  assert.ok(lines.includes('M204 S500'), lines.join('\n'));
  const z = lines.indexOf('G1 Z1.2 F1200');
  assert.ok(z > 0, 'Z Fahrt');
  assert.ok(!/^G1 E-/.test(lines[z - 1]), 'kein Rueckzug fuer reine Z Fahrt');
  const verticals = lines.filter(l => /^G1 X20(\.001)? Z[35]\.2 E0\.94041/.test(l));
  assert.equal(verticals.length, 2, lines.join('\n'));
  assert.equal(lines[lines.indexOf(verticals[0]) - 4], 'G1 Z1.2 F1200');
  assert.match(verticals[0], /^G1 X20\.001 Z3\.2 /);
  assert.match(verticals[1], /^G1 X20 Z5\.2 /);
});

test('Pause genau 2 s ohne Rueckzug, 2.5 s mit Rueckzug', () => {
  for (const [dwell, withRetract] of [[2, false], [2.5, true]]) {
    const b = new PathBuilder();
    b.set({ section: rect(0.4, 0.2), speed: 10 });
    b.travelTo(10, 10, 0.2);
    b.extrudeTo(20, 10, 0.2, { dwell });
    b.extrudeTo(30, 10, 0.2);
    const { lines } = plan(b);
    const p = lines.indexOf(`M400 P${dwell * 1000}`);
    assert.ok(p > 0);
    assert.equal(lines[p - 1] === 'G1 E-0.8 F1800', withRetract, `${dwell} s: ${lines[p - 1]}`);
  }
});

test('Bahnstart wartet mit M109, wenn initialTempWait gesetzt ist (BR2)', () => {
  const b = new PathBuilder();
  b.set({ section: rect(0.4, 0.2), speed: 10 });
  b.travelTo(10, 10, 0.2);
  b.extrudeTo(20, 10, 0.2);
  assert.ok(plan(b).lines.includes('M104 S210'));
  const { lines } = plan(b, { initialTempWait: true });
  assert.ok(lines.includes('M109 S210'));
  assert.ok(!lines.includes('M104 S210'));
});

test('Rueckzug pro Fahrt: eigene Werte und Zurueckschieben mit denselben Werten (C5)', () => {
  const b = new PathBuilder();
  b.set({ section: rect(0.4, 0.2), speed: 10 });
  b.travelTo(10, 10, 0.2);
  b.extrudeTo(20, 10, 0.2);
  b.travelTo(40, 10, 0.2, { retract: { len: 1.5, speed: 40, deSpeed: 25, hop: 1 } });
  b.extrudeTo(50, 10, 0.2);
  const { lines } = plan(b);
  const i = lines.indexOf('G1 X40 F12000');
  assert.deepEqual(lines.slice(i - 2, i + 3), ['G1 E-1.5 F2400', 'G1 Z1.2 F1200', 'G1 X40 F12000', 'G1 Z0.2 F1200', 'G1 E1.5 F1500']);
  assert.throws(() => b.travelTo(1, 1, 1, { retract: { len: 1, sped: 3 } }), /unbekanntes Feld sped/);
});

test('zFeed und fanCmd als Option, Konstanten tief eingefroren (C10)', async () => {
  const b = new PathBuilder();
  b.set({ section: rect(0.4, 0.2), speed: 10, fan: 50 });
  b.travelTo(10, 10, 0.2);
  b.extrudeTo(20, 10, 0.2);
  b.travelTo(40, 10, 0.2);
  b.extrudeTo(50, 10, 0.2);
  const { lines } = plan(b, { zFeed: 600, fanCmd: 'M106 P1' });
  assert.ok(lines.includes('G1 Z0.6 F600'), lines.join('\n'));
  assert.ok(lines.includes('M106 P1 S127.5'), 'PWM wie Bambu Studio: 255 * Prozent / 100');
  const { DEFAULT_OPTIONS } = await import('../src/index.js');
  assert.equal(DEFAULT_OPTIONS.zFeed, 1200);
  assert.equal(DEFAULT_OPTIONS.fanCmd, 'M106');
  const { MATERIALS, LIMITS, NOZZLE_LAYER_LIMITS } = await import('../src/constants.js');
  for (const o of [MATERIALS.PLA.tempRange, MATERIALS.PLA.plateTemps, MATERIALS.PETG.cooling, LIMITS, NOZZLE_LAYER_LIMITS['0.4']]) {
    assert.ok(Object.isFrozen(o));
  }
  const ex = await import('../src/extrusion.js');
  assert.equal(ex.volumetricFlow, undefined, 'toter Code entfernt');
  assert.equal(ex.speedForFlowRate, undefined);
});

test('Fahrt als letztes Segment (Abstreifen): Rueckzug bleibt offen', () => {
  const b = new PathBuilder();
  b.set({ section: rect(0.4, 0.2), speed: 10 });
  b.travelTo(10, 10, 0.2);
  b.extrudeTo(20, 10, 0.2);
  b.travelTo(28, 10, 0.4);
  const { ops, lines } = plan(b);
  const i = lines.indexOf('G1 X20 E0.3326 F600');
  assert.deepEqual(lines.slice(i + 1), ['G1 E-0.8 F1800', 'G1 Z0.8 F1200', 'G1 X28 F12000', 'G1 Z0.4 F1200']);
  assert.equal(ops.endRetracted, true);
});
