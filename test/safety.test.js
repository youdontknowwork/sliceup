import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadProfile, PROFILE_DIR } from './helpers.js';
import { checkPath, checkOps, checkLayerTimes, checkGcodeText } from '../src/safety.js';
import { resolvePath } from '../src/extrusion.js';
import { layerTable, planPath } from '../src/planner.js';
import { PathBuilder, rect, circle } from '../src/geometry.js';
import { generate } from '../src/index.js';
import { buildVolume } from '../src/profile.js';

const skip = !PROFILE_DIR && 'Druckerprofile nicht gefunden';
const BV = { x: 256, y: 256, z: 256 };
const RETRACT = { len: 0.8, speedF: 1800, deSpeedF: 1800, hop: 0.4 };

function check(builder, extra = {}) {
  const r = resolvePath(builder.segments(), { maxFlow: 8, travelSpeed: 200, nozzle: 0.4, layerHeightRef: 0.2, previewNudge: 0.001 });
  const layers = layerTable(r.segments);
  return checkPath(r.segments, { buildVolume: BV, maxFlow: 8, testMode: true, layerHeightRef: 0.2, nozzle: 0.4, retract: RETRACT, totalSec: 600, layers, ...extra });
}
const codes = list => list.map(p => p.code);

test('Bauraum: Punkte ausserhalb sind ein Fehler', () => {
  const b = new PathBuilder();
  b.set({ section: rect(0.4, 0.2), speed: 10 });
  b.travelTo(250, 128, 0.2);
  b.extrudeTo(260, 128, 0.2);
  assert.ok(codes(check(b)).includes('build-volume'));
  const ok = new PathBuilder();
  ok.set({ section: rect(0.4, 0.2), speed: 10 });
  ok.travelTo(100, 100, 0.2);
  ok.extrudeTo(110, 100, 0.2);
  assert.deepEqual(check(ok).filter(p => p.level === 'error'), []);
});

test('Bauraum: Sperrbereich aus dem Profil (P1S Schneidbereich)', { skip }, () => {
  const bv = buildVolume(loadProfile('P1S'));
  assert.deepEqual(bv.exclude, [{ minX: 0, maxX: 18, minY: 0, maxY: 28 }]);
  const b = new PathBuilder();
  b.set({ section: rect(0.4, 0.2), speed: 10 });
  b.travelTo(30, 30, 0.2);
  b.travelTo(2, 2, 0.2);
  b.extrudeTo(16, 26, 0.2);
  assert.ok(codes(check(b, { buildVolume: bv })).includes('build-volume'));
  const ok = new PathBuilder();
  ok.set({ section: rect(0.4, 0.2), speed: 10 });
  ok.travelTo(100, 100, 0.2);
  ok.extrudeTo(110, 100, 0.2);
  assert.deepEqual(check(ok, { buildVolume: bv }).filter(p => p.level === 'error'), []);
  assert.equal(buildVolume(loadProfile('A1')).exclude, undefined);
});

function checkPlanned(builder) {
  const r = resolvePath(builder.segments(), { maxFlow: 8, travelSpeed: 200, nozzle: 0.4, layerHeightRef: 0.2, previewNudge: 0.001 });
  const ops = planPath(r.segments, { retract: RETRACT, layers: layerTable(r.segments) });
  return checkOps(ops, { buildVolume: BV });
}

test('Bauraum: Z Hub einer Fahrt ueber der Decke (aufsteigend)', () => {
  const b = new PathBuilder();
  b.set({ section: circle(0.4), speed: 10 });
  b.travelTo(100, 100, 255.8);
  b.extrudeTo(101, 100, 255.8);
  assert.ok(codes(checkPlanned(b)).includes('build-volume'));
});

test('Bauraum: Z Hub einer abwaerts fuehrenden Fahrt nahe der Decke (Befund C2)', () => {
  const b = new PathBuilder();
  b.set({ section: circle(0.4), speed: 5 });
  b.travelTo(100, 100, 0.2);
  b.extrudeTo(100, 100, 255.8, { speed: 5 });
  b.travelTo(150, 100, 100);
  b.extrudeTo(151, 100, 100);
  const p = checkPlanned(b);
  assert.ok(codes(p).includes('build-volume'), JSON.stringify(p));
  assert.match(p.find(x => x.code === 'build-volume').message, /Z 256\.2/);
  const ok = new PathBuilder();
  ok.set({ section: circle(0.4), speed: 5 });
  ok.travelTo(100, 100, 0.2);
  ok.extrudeTo(100, 100, 200, { speed: 5 });
  ok.travelTo(150, 100, 100);
  ok.extrudeTo(151, 100, 100);
  assert.deepEqual(checkPlanned(ok), []);
});

test('generate: abwaerts fuehrende Fahrt ueber der Decke liefert keine Datei', { skip }, () => {
  const b = new PathBuilder();
  b.set({ section: circle(0.4), speed: 5, role: 'Support' });
  b.travelTo(100, 100, 0.2);
  b.extrudeTo(100, 100, 255.8);
  b.travelTo(150, 100, 100);
  b.extrudeTo(151, 100, 100);
  const r = generate({ printerProfile: loadProfile('A1'), nozzle: 0.4, material: 'PLA', model: { segments: b.segments() }, options: { testMode: false } });
  assert.equal(r.ok, false);
  assert.ok(codes(r.errors).includes('build-volume'));
});

test('Z beim Extrudieren mindestens halbe Schichthoehe', () => {
  const b = new PathBuilder();
  b.set({ section: rect(0.4, 0.2), speed: 10 });
  b.travelTo(100, 100, 0.05);
  b.extrudeTo(110, 100, 0.05);
  assert.ok(codes(check(b)).includes('z-min'));
  const ok = new PathBuilder();
  ok.set({ section: rect(0.4, 0.2), speed: 10 });
  ok.travelTo(100, 100, 0.1);
  ok.extrudeTo(110, 100, 0.1);
  assert.ok(!codes(check(ok)).includes('z-min'));
});

test('Testmodus: hoechstens 150 Schichten, Schnittstelle wird genannt, abschaltbar', () => {
  const b = new PathBuilder();
  b.set({ section: circle(0.4), speed: 5 });
  b.travelTo(100, 100, 0.2);
  for (let i = 1; i <= 160; i++) b.extrudeTo(100 + (i % 2), 100, 0.2 + i * 0.1, { layer: i });
  const p = check(b);
  const e = p.find(x => x.code === 'testmode-layers');
  assert.ok(e, 'Fehler erwartet');
  assert.match(e.message, /160 Schichten/);
  assert.match(e.message, /ab Schicht 151/);
  assert.ok(!codes(check(b, { testMode: false })).includes('testmode-layers'));
});

test('Testmodus: Segmentgrenze und Warnung ab 30 Minuten', () => {
  const b = new PathBuilder();
  b.set({ section: circle(0.4), speed: 5 });
  b.travelTo(100, 100, 0.2);
  b.extrudeTo(101, 100, 0.2);
  const p = check(b, { totalSec: 31 * 60 });
  assert.ok(p.some(x => x.code === 'long-print' && x.level === 'warning'));
  const many = Array.from({ length: 100001 }, (_, i) => ({ index: i, type: 'travel', x: 1, y: 1, z: 1, e: 0, feed: 100, time: 0, layer: 1 }));
  many.push({ index: 100001, type: 'extrude', x: 2, y: 1, z: 1, e: 0.01, feed: 100, time: 1, layer: 1, flowRate: 1, speed: 1, section: circle(0.4), from: { x: 1, y: 1, z: 1 } });
  const q = checkPath(many, { buildVolume: BV, maxFlow: 8, testMode: true, layerHeightRef: 0.2, nozzle: 0.4 });
  assert.ok(codes(q).includes('testmode-segments'));
});

test('NaN und Volumenstrom ueber der Grenze sind Fehler', () => {
  const seg = { index: 0, type: 'extrude', x: NaN, y: 1, z: 1, e: 0.1, feed: 100, time: 1, layer: 1, flowRate: 9, speed: 1, section: circle(0.4), from: { x: 1, y: 1, z: 1 } };
  const p = checkPath([seg], { buildVolume: BV, maxFlow: 8, testMode: true, layerHeightRef: 0.2, nozzle: 0.4 });
  assert.ok(codes(p).includes('nan'));
  assert.ok(codes(p).includes('flow'));
});

test('Breite Linien: Warnung ueber Spitze plus Hoehe', () => {
  const b = new PathBuilder();
  b.set({ section: rect(1.4, 0.4), speed: 2 });
  b.travelTo(100, 100, 0.4);
  b.extrudeTo(110, 100, 0.4);
  assert.ok(check(b).some(x => x.code === 'wide-line' && x.level === 'warning'));
});

test('Mindestzeit pro Schicht: Warnung, bei erprobtem Modell nur Hinweis (Befund P2)', () => {
  const b = new PathBuilder();
  b.set({ section: rect(0.4, 0.2), speed: 10 });
  b.travelTo(100, 100, 0.2);
  b.extrudeTo(110, 100, 0.2);
  b.extrudeTo(110, 100.4, 0.4, { layer: 2, speed: 0.05 });
  const r = resolvePath(b.segments(), { maxFlow: 8, travelSpeed: 200, nozzle: 0.4, layerHeightRef: 0.2 });
  const layers = layerTable(r.segments);
  const ops = planPath(r.segments, { retract: RETRACT, layers });
  const w = checkLayerTimes(ops, layers);
  assert.equal(w.length, 1);
  assert.equal(w[0].level, 'warning');
  assert.match(w[0].message, /1 von 2 Schichten/);
  const i = checkLayerTimes(ops, layers, { tested: 'erprobt' });
  assert.equal(i[0].level, 'info');
});

test('Dateipruefung: Endcode faehrt mit zu wenig Abstand ueber den Druck (Befund P1)', () => {
  const frame = body => [
    '; HEADER_BLOCK_START', '; HEADER_BLOCK_END', '; CONFIG_BLOCK_START', '; CONFIG_BLOCK_END', '; EXECUTABLE_BLOCK_START',
    '; sliceup toolpath start', 'G90', 'G1 X100 Y100 Z30', '; sliceup toolpath end', ...body, 'M104 S0', '; EXECUTABLE_BLOCK_END'
  ].join('\n');
  const bbox = { minX: 90, minY: 90, maxX: 110, maxY: 110 };
  const low = checkGcodeText(frame(['G1 E-0.8 F1800', 'G1 Z30.5 F900', 'G1 X0 Y90 F18000', 'G1 X181 F12000']), { top: 30, bbox });
  assert.ok(codes(low).includes('end-clearance'), JSON.stringify(low));
  const high = checkGcodeText(frame(['G1 E-0.8 F1800', 'G1 Z128 F900', 'G1 X0 Y90 F18000', 'G1 X181 F12000']), { top: 30, bbox });
  assert.deepEqual(high, []);
  const aside = checkGcodeText(frame(['G1 Z30.5 F900', 'G1 X100 Y150 F18000', 'G1 X0 F18000']), { top: 30, bbox: { minX: 95, minY: 95, maxX: 105, maxY: 105 } });
  assert.ok(codes(aside).includes('end-clearance'), 'der erste Weg von 100/100 weg startet ueber dem Druck');
  const away = checkGcodeText(frame(['G1 Z33 F900', 'G1 X100 Y150 F18000', 'G1 Z30.5', 'G1 X0 F18000']), { top: 30, bbox: { minX: 95, minY: 95, maxX: 105, maxY: 105 } });
  assert.deepEqual(away, []);
});

test('Dateipruefung: Zahlen in Exponentialschreibweise sind ein Fehler (Befund SIM-06)', () => {
  const t = ['; HEADER_BLOCK_START', '; HEADER_BLOCK_END', '; CONFIG_BLOCK_START', '; CONFIG_BLOCK_END', '; EXECUTABLE_BLOCK_START',
    'G29 A1 X-1e-05 Y-1e-05 I256 J256', 'M1006 A0 B20 L100 C37 D20 M40 E42 F20 N60', '; EXECUTABLE_BLOCK_END'].join('\n');
  const p = checkGcodeText(t, { top: 1 });
  assert.equal(p.filter(x => x.code === 'exponent').length, 1);
});

test('Dateipruefung: Platzhalter, Rahmen, F0, Endcode unter der Bahn', () => {
  const good = [
    '; HEADER_BLOCK_START', '; HEADER_BLOCK_END', '; CONFIG_BLOCK_START', '; CONFIG_BLOCK_END',
    '; EXECUTABLE_BLOCK_START', 'G1 X1 F100', '; sliceup toolpath end', 'G1 Z31', 'G91', 'G1 Z-1', 'G90', 'M140 S0', 'TURN_OFF_HEATERS', '; EXECUTABLE_BLOCK_END'
  ].join('\n');
  assert.deepEqual(checkGcodeText(good, { top: 30 }), []);
  assert.ok(codes(checkGcodeText(good.replace('M140 S0', 'M140 S60').replace('TURN_OFF_HEATERS', 'M84'), { top: 30 })).includes('end-heaters'));
  assert.ok(codes(checkGcodeText(good + '\nM104 S[NOZZLE_TEMP]', { top: 30 })).includes('placeholder'));
  assert.ok(codes(checkGcodeText(good.replace('G1 Z31', 'G1 Z20'), { top: 30 })).includes('end-z'));
  assert.ok(codes(checkGcodeText(good.replace('G1 X1 F100', 'G1 X1 F0'), { top: 30 })).includes('feed-zero'));
  assert.ok(codes(checkGcodeText(good + '\n; EXECUTABLE_BLOCK_END', { top: 30 })).includes('frame'));
});

test('generate: Verstoss liefert keine Datei', { skip }, () => {
  const profile = loadProfile('A1MINI');
  const b = new PathBuilder();
  b.set({ section: rect(0.4, 0.2), speed: 10 });
  b.travelTo(170, 90, 0.2);
  b.extrudeTo(200, 90, 0.2);
  const r = generate({ printerProfile: profile, nozzle: 0.4, material: 'PLA', model: { segments: b.segments() } });
  assert.equal(r.ok, false);
  assert.equal(r.gcode, null);
  assert.ok(codes(r.errors).includes('build-volume'));
});

test('generate: falsche Eingaben werfen', { skip }, () => {
  const profile = loadProfile('A1');
  assert.throws(() => generate({ printerProfile: profile, nozzle: 0.2, material: 'PLA', model: 'pin' }), /Duese 0.2/);
  assert.throws(() => generate({ printerProfile: profile, nozzle: 0.4, material: 'ABS', model: 'pin' }), /Material ABS/);
  assert.throws(() => generate({ printerProfile: profile, nozzle: 0.4, material: 'PLA', model: 'gibtsnicht' }), /Unbekanntes Modell/);
  assert.throws(() => generate({ printerProfile: profile, nozzle: 0.4, material: 'PLA', model: 'pin', params: { pinDiameter: -1 } }), /pinDiameter/);
});
