import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, copyFileSync, writeFileSync, symlinkSync, unlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './helpers.js';
import { buildSpiralVase, previewSurface, resolveSpiralParams } from '../src/models/spiral-vase.js';
import { getModel } from '../src/index.js';

const MIRROR = mkdtempSync(join(tmpdir(), 'sliceup-design-'));
for (const f of readdirSync(join(ROOT, 'web'))) if (f.endsWith('.js')) copyFileSync(join(ROOT, 'web', f), join(MIRROR, f));
writeFileSync(join(MIRROR, 'package.json'), '{"type":"module"}\n');
symlinkSync(join(ROOT, 'src'), join(MIRROR, 'src'), 'dir');
after(() => { unlinkSync(join(MIRROR, 'src')); rmSync(MIRROR, { recursive: true, force: true }); });

const {
  MODE_VALS, STRAND_MODES, TEMPLATES, freshDesign, randomDesign, designToJob, spiralParams,
  designShape, packDesign, unpackDesign, History, patternDepthMax, modeFor, holeFor, footFor, SOCKETS, scaleProfile, pointAngle, pointLength, setAngle, profileCurve, growFloorForHole, holeFits, maxRadius, wavePassesFree, waveRowLocked,
  cleanAdv, specialJob, SPECIALS
} = await import(pathToFileURL(join(MIRROR, 'design.js')).href);

const ctxOf = nozzle => ({ nozzle, material: 'PLA', center: { x: 128, y: 128 } });
const reload = d => unpackDesign(JSON.parse(JSON.stringify(packDesign(d))));
const strip = d => JSON.parse(JSON.stringify(d));
function profileOk(D, what) {
  const P = D.profile;
  assert.equal(P[0][1], 0, `${what}: unten 0`);
  for (let i = 1; i < P.length; i++) assert.ok(P[i][1] > P[i - 1][1], `${what}: Hoehe steigt streng (${JSON.stringify(P)})`);
  assert.equal(D.height, P[P.length - 1][1], `${what}: Hoehe = oberster Punkt`);
}

test('Erstellen: Rueckgaengig und Wiederholen', () => {
  const D = freshDesign();
  const h = new History(D);
  assert.equal(h.commit(D), false, 'nichts geaendert');
  D.height = 80;
  assert.equal(h.commit(D), true);
  D.pattern = 'knit';
  h.commit(D);
  const a = h.back(D);
  assert.equal(a.pattern, 'none');
  assert.equal(a.height, 80);
  const b = h.back(a);
  assert.equal(b.height, 110);
  assert.equal(h.forward().height, 80);
  assert.equal(h.forward().pattern, 'knit');
  assert.equal(h.forward(), null);
});

test('Erstellen: Vortex mit jeder Duese, Schlaufe und Vorschub wachsen mit der Duese, Wave immer rund', () => {
  const D = freshDesign();
  D.height = 40;
  D.profile = [[30, 0], [35, 40]];
  D.mode = 'vortex';
  D.modeVals = { vortexRadius: 1.5, vortexMotion: 'eight' };
  const p4 = designToJob(D, { nozzle: 0.4 }).params;
  assert.equal(p4.mode, 'vortex');
  assert.equal(p4.vortexMotion, 'eight');
  assert.equal(p4.vortexRadius, 1.5);
  for (const n of [0.8, 2.4]) {
    const j = designToJob(D, { nozzle: n });
    assert.equal(j.params.mode, 'vortex', `Vortex mit ${n}`);
    assert.equal(j.params.vortexRadius, +Math.min(2.5, 1.5 + 0.6 * (n / 0.4 - 1)).toFixed(2));
    assert.equal(j.params.vortexPitch, +(2.5 * n / 0.4).toFixed(2));
    assert.equal(spiralParams(D, { nozzle: n }).mode, 'vortex', 'Vorschau wie der Auftrag');
  }
  D.mode = 'mesh';
  assert.equal(designToJob(D, { nozzle: 0.4 }).model, 'lace-vase');
  assert.equal(designToJob(D, { nozzle: 0.8 }).model, 'lace-vase');
  assert.equal(designToJob(D, { nozzle: 0.8, material: 'PLA' }).params.passes, 1, '0.8 Wave einfach');
  assert.equal(designToJob(D, { nozzle: 0.8, material: 'PLA' }).params.fanSpan, 100, '0.8 PLA Wave Luefter 100');
  assert.equal(designToJob(D, { nozzle: 0.8, material: 'PLA' }).params.speed, 5, '0.8 PLA Wave Tempo 5');
  const pg = designToJob(D, { nozzle: 0.8, material: 'PETG' }).params;
  assert.deepEqual([pg.speed, pg.fanSpan, pg.fanJoin, pg.nozzleTemp], [6.5, 90, 90, 220], '0.8 PETG Wave Werte');
  assert.equal(designToJob(D, { nozzle: 0.4, material: 'PETG' }).params.speed, undefined, '0.4 PETG Wave Tempo aus Tabelle');
  assert.equal(designToJob(D, { nozzle: 0.4, material: 'PLA' }).params.passes, 1, '0.4 Wave einfach');
  assert.equal(modeFor('swell', 2.4), 'swell');
  assert.equal(modeFor('lace', 0.8), 'lace');
  assert.equal(D.mode, 'mesh', 'die Form selbst bleibt unveraendert');
});

test('Erstellen: Werte der Druckart nur aus den Stufen, Hub und Tempo rechnet die Seite', () => {
  const D = freshDesign();
  D.height = 50;
  D.profile = [[40, 0], [40, 50]];
  for (const [mode, vals] of Object.entries(MODE_VALS)) {
    D.mode = mode;
    for (const side of [-1, 1]) {
      D.modeVals = Object.fromEntries(vals.map(([k, , lo, hi]) => [k, side < 0 ? lo - 100 : hi + 100]));
      const p = designToJob(D, { nozzle: 0.4 }).params;
      for (const [k, , lo, hi] of vals) assert.equal(p[k], side < 0 ? lo : hi, `${mode} ${k}`);
    }
  }
  D.mode = 'swell';
  D.modeVals = { swellAmp: 5, swellDrift: 3, swellThickPeriod: 2, modeFadeIn: 10 };
  const p8 = designToJob(D, { nozzle: 0.8 }).params;
  assert.equal(p8.swellAmp, 3, 'Hub 3 mm mit 0.8 (Abschluss Kalib)');
  assert.equal(p8.swellCount, 4);
  assert.equal(p8.swellThick, 2);
  for (const k of ['swellDrift', 'swellThickPeriod', 'modeFadeIn']) assert.ok(!(k in p8), k);
  assert.ok(designToJob(D, { nozzle: 0.4 }).params.swellAmp <= 1.5);
  resolveSpiralParams(p8, ctxOf(0.8));
  D.mode = 'vortex';
  D.modeVals = { vortexOval: 2, vortexPitch: 6, vortexGap: 5 };
  const pv = designToJob(D, { nozzle: 0.4 }).params;
  for (const k of ['vortexOval', 'vortexPitch', 'vortexGap']) assert.ok(!(k in pv), k);
  assert.equal(pv.vortexMotion, 'circle');
  const old = unpackDesign({ ...packDesign(freshDesign()), fine: { speed: 99 }, floor: 'lamp', holeDiameter: 40, spokes: 4, decals: [{}], paint: { w: 1 }, wallFoot: 3, wallFootHeight: 5, foot: true, lock: true });
  for (const k of ['fine', 'decals', 'paint', 'foot', 'lock', 'spokes', 'wallFootHeight']) assert.ok(!(k in old), k);
  assert.equal(old.floor, 'lamp');
  assert.equal(old.holeDiameter, 40.5, 'nur Loecher der Fassungen');
  assert.equal(old.wallFoot, 2, 'Verstaerkung auf die naechste Stufe');
  assert.ok(!('speed' in designToJob(old, { nozzle: 0.4 }).params));
});

test('Erstellen: Boden mit Loch fuer die Fassung und Verstaerkung', () => {
  const D = freshDesign();
  D.height = 40;
  D.profile = [[40, 0], [42, 40]];
  D.floor = 'lamp';
  D.wallFoot = 2;
  for (const n of [0.4, 0.8]) {
    for (const mode of ['smooth', 'swell', 'vortex']) {
      D.mode = mode;
      const p = designToJob(D, { nozzle: n }).params;
      assert.equal(p.floor, 'lamp');
      assert.equal(p.holeDiameter, 40.5);
      assert.equal(p.spokes, 0);
      assert.equal(p.wallFoot, 2);
      const r = buildSpiralVase(p, ctxOf(n));
      const rIn = Math.min(...r.segments.filter(g => g.type === 'extrude' && g.z < 1).map(g => Math.hypot(g.x - 128, g.y - 128)));
      assert.ok(rIn > 19.75 && rIn < 22.25, `${mode} ${n}: Loch ${rIn}`);
      const foot = res => res.segments.filter(g => g.type === 'extrude' && g.z > 1 && g.z < 2.5).length;
      const plain = buildSpiralVase(designToJob({ ...D, wallFoot: 0 }, { nozzle: n }).params, ctxOf(n));
      assert.ok(foot(r) > 1.2 * foot(plain), `${mode} ${n}: Verstaerkung`);
    }
    D.mode = 'lace';
    const j = designToJob(D, { nozzle: n });
    assert.equal(j.params.floor, 'lamp');
    assert.equal(j.params.holeDiameter, 40.5);
    assert.ok(!('wallFoot' in j.params), 'Wave ohne Verstaerkung');
    getModel(j.model).build(j.params, ctxOf(n));
  }
  D.mode = 'smooth'; D.floor = 'none';
  const po = designToJob(D, { nozzle: 0.4 }).params;
  assert.equal(po.floor, 'none');
  assert.ok(!('wallFoot' in po) && !('holeDiameter' in po));
  D.floor = 'lamp'; D.holeDiameter = 40.5;
  D.profile = [[22, 0], [30, 40]];
  assert.equal(holeFor(D, 0.4), 35);
  buildSpiralVase(designToJob(D, { nozzle: 0.4 }).params, ctxOf(0.4));
  D.profile = [[16, 0], [30, 40]];
  assert.equal(holeFor(D, 0.4), 0);
  assert.equal(designToJob(D, { nozzle: 0.4 }).params.floor, 'solid');
  D.profile = [[60, 0], [60, 80]]; D.height = 80;
  assert.equal(holeFor(D, 2.4), 40.5);
  const big = designToJob(D, { nozzle: 2.4 }).params;
  buildSpiralVase(big, ctxOf(2.4));
  D.mode = 'lace';
  const jb = designToJob(D, { nozzle: 2.4 });
  getModel(jb.model).build(jb.params, ctxOf(2.4));
  assert.deepEqual(SOCKETS.map(s => s[0]), ['E27', 'E14', 'GU10']);
});

test('Erstellen: Wave Reihe als Stufe auf den Wert der Duese', () => {
  const D = freshDesign();
  D.height = 60;
  D.profile = [[35, 0], [40, 60]];
  const row = (mode, step, n) => { D.mode = mode; D.modeVals = step ? { rowStep: step } : {}; return designToJob(D, { nozzle: n }).params.rowHeight; };
  assert.equal(row('lace', 0, 0.4), undefined, 'fein: Wert des Kerns');
  assert.equal(row('lace', 1.67, 0.4), undefined, '0.4 gesperrt: fein');
  D.mode = 'lace'; D.modeVals = { rowStep: 1.67, rowUnlock: true };
  assert.equal(designToJob(D, { nozzle: 0.4 }).params.rowHeight, 1.5, '0.4 freigeschaltet');
  assert.equal(row('lace', 1.67, 0.8), 1.67, 'Lace 0.8 haelt bis 1.8');
  assert.equal(row('lace', 1.67, 2.4), undefined, 'grosse Duese: nur der Kern');
  for (const n of [0.4, 0.8, 2.4]) {
    D.mode = 'lace'; D.modeVals = { rowStep: 1.67, rowUnlock: true };
    const j = designToJob(D, { nozzle: n });
    getModel(j.model).build(j.params, ctxOf(n));
  }
});

test('Erstellen: Zufallsformen bleiben druckbar und sind immer Still', () => {
  const modes = new Set(), outlines = new Set(), patterns = new Set();
  let hMin = Infinity, hMax = 0, plain = 0, knots = 0, twisted = 0;
  const colors = new Set(), shapes = new Set();
  for (let s = 1; s <= 3000; s++) {
    const seed = s * 7919 + 3;
    const D = randomDesign(seed);
    modes.add(D.mode); outlines.add(D.outline); patterns.add(D.pattern);
    if (D.pattern === 'none') plain++;
    knots += D.profile.length;
    hMin = Math.min(hMin, D.height); hMax = Math.max(hMax, D.height);
    profileOk(D, `Wurf ${seed}`);
    assert.equal(D.floor, 'solid');
    colors.add(D.color); shapes.add(D.profile.map(p => Math.sign(p[2])).join(''));
    if (D.twist) twisted++;
    const wide = maxRadius(D);
    assert.ok(wide <= 62 && D.height >= 70 && D.height <= 200, `Wurf ${seed}: Groesse ${wide} x ${D.height}`);
    assert.ok(D.profile[0][0] >= 18 && D.profile[0][0] >= 0.45 * wide, `Wurf ${seed}: Fuss ${D.profile[0][0]} bei ${wide}`);
    assert.ok(D.patternDepth <= patternDepthMax(D.pattern, 0.4, D) + 1e-9, `Wurf ${seed}: Mustertiefe ${D.patternDepth}`);
    const curve = profileCurve(D), N = 1500;
    let before = curve(0);
    for (let k = 1; k <= N; k++) {
      const now = curve(k / N);
      assert.ok(Math.atan2(Math.abs(now - before), D.height / N) * 180 / Math.PI <= 35, `Wurf ${seed}: Kurve bei ${(k / N * D.height).toFixed(1)} mm zu steil`);
      assert.ok(now >= 11.9 && now <= 62.1, `Wurf ${seed}: Radius ${now.toFixed(2)}`);
      before = now;
    }
    for (let i = 1; i < D.profile.length; i++) {
      const dz = D.profile[i][1] - D.profile[i - 1][1], dr = Math.abs(D.profile[i][0] - D.profile[i - 1][0]);
      assert.ok(Math.atan2(dr, dz) * 180 / Math.PI <= 35, `Wurf ${seed} (${D.mode}): Profil ${JSON.stringify(D.profile)}`);
    }
    assert.ok(Math.abs(D.twist) * Math.PI / 180 * maxRadius(D) / D.height <= 0.45 + 1e-9, `Wurf ${seed}: Drehung ${D.twist}`);
    for (const n of [0.4, 0.8]) resolveSpiralParams(designToJob(D, { nozzle: n }).params, ctxOf(n));
  }
  assert.deepEqual([...modes], ['smooth']);
  assert.equal(outlines.size, 4);
  assert.ok(plain / 3000 > 0.5 && plain / 3000 < 0.8, 'oft ohne Muster, aber nicht immer');
  assert.ok(knots / 3000 >= 6, 'Profile mit mehreren Bauchungen');
  assert.ok(patterns.size > 15);
  assert.ok(shapes.size > 150, 'viele verschiedene Silhouetten');
  assert.ok(colors.size >= 20);
  assert.ok(twisted / 3000 > 0.2 && twisted / 3000 < 0.6);
  assert.ok(hMin <= 75 && hMax >= 190);
});

test('Erstellen: Laden haelt das Profil streng steigend, oben genau auf der Hoehe', () => {
  const D = freshDesign();
  D.height = 50;
  D.profile = [[30, 0], [35, 25], [30, 50.2], [40, 50.7]];
  const U = reload(D);
  profileOk(U, 'gezeichnet');
  assert.equal(U.height, 50);
  const a = designShape(D), b = designShape(U);
  for (let i = 0; i <= 40; i++) assert.ok(Math.abs(a.base(0, i / 40) - b.base(0, i / 40)) < 0.05, `zRel ${i / 40}`);
  previewSurface(spiralParams(U), ctxOf(0.4), { cols: 24, rows: 12 });
  assert.deepEqual(reload(U).profile, U.profile, 'zweites Laden aendert nichts');
  const cases = [
    { height: 60, profile: [[30, 60], [35, 0], [32, 30]] },
    { height: 40, profile: [[30, 0], [33, 20], [34, 20], [36, 40], [37, 40]] },
    { height: 30, profile: [[30, 5], [40, 5]] },
    { height: 80, profile: [[30, -3], [35, 40], [30, 70]] },
    { height: 3, profile: [[30, 0], [31, 1], [32, 2]] },
    { height: 'x', profile: [[30, 0], [31, 'a'], [32, 120]] }
  ];
  for (const c of cases) {
    const V = unpackDesign({ ...packDesign(freshDesign()), ...c });
    profileOk(V, JSON.stringify(c));
    assert.ok(V.height >= 5);
    designShape(V);
    spiralParams(V);
  }
  assert.throws(() => unpackDesign({ profile: [[30, 0]] }), /Profil/);
});

test('Erstellen: Vorlagen und Zufallsformen ueberstehen Speichern und Laden unveraendert', () => {
  for (const t of TEMPLATES) {
    const U = reload(t);
    assert.deepEqual(strip(U), strip(t), t.name);
    profileOk(U, t.name);
    for (const n of [0.4, 0.8]) assert.deepEqual(designToJob(U, { nozzle: n }), designToJob(t, { nozzle: n }), `${t.name} ${n}`);
  }
  for (let s = 1; s <= 200; s++) {
    const D = randomDesign(s * 104729);
    assert.deepEqual(strip(reload(D)), strip(D), `Wurf ${s * 104729}`);
  }
});

test('Erstellen: Winkel am Punkt formt die Wand, ohne Winkel bleibt die Kurve gleich', () => {
  const base = { ...freshDesign(), height: 100, profile: [[40, 0], [40, 33.33], [50, 66.67], [40, 100]] };
  const plain = designShape(base).prof, again = designShape(reload(base)).prof;
  for (let k = 0; k <= 20; k++) assert.equal(plain(k / 20), again(k / 20));
  const D = reload(base);
  setAngle(D.profile, 2, 0);
  assert.equal(pointAngle(D.profile, 2), 0);
  const R = reload(D);
  assert.equal(R.profile[2][2], 0, 'Winkel bleibt beim Speichern');
  const f = designShape(R).prof, mr = 50;
  const slope = (f(0.6667 + 0.004) - f(0.6667 - 0.004)) * mr / 0.8;
  assert.ok(Math.abs(slope) < 0.05, `senkrecht am Punkt (${slope})`);
  const c = profileCurve(R);
  for (const z of [0.2, 0.5, 0.8]) assert.ok(Math.abs(c(z) - f(z) * mr) < 1e-3, 'Vorschau und Druck gleich');
  setAngle(D.profile, 1, 30);
  const S = scaleProfile(D.profile, 1, 2);
  assert.ok(Math.abs(Math.tan(S[1][2] * Math.PI / 180) - Math.tan(30 * Math.PI / 180) / 2) < 0.01, 'Winkel folgt dem Strecken');
  setAngle(D.profile, 1, 200);
  assert.equal(D.profile[1][2], 75);
  setAngle(D.profile, 1, null);
  assert.equal(D.profile[1].length, 2);
});

test('Erstellen: Bogen am Winkel macht die Kurve enger oder weiter und bleibt gespeichert', () => {
  const base = { ...freshDesign(), height: 100, profile: [[40, 0], [40, 33.33], [50, 66.67], [40, 100]] };
  const D = reload(base);
  setAngle(D.profile, 2, 20);
  const one = designShape(reload(D)).prof;
  assert.equal(pointLength(D.profile, 2), 1);
  assert.equal(D.profile[2].length, 3);
  setAngle(D.profile, 2, 20, 2);
  const R = reload(D);
  assert.equal(R.profile[2][3], 2);
  assert.equal(pointLength(R.profile, 2), 2);
  const wide = designShape(R).prof;
  let diff = 0;
  for (let k = 0; k <= 40; k++) diff = Math.max(diff, Math.abs(wide(k / 40) - one(k / 40)));
  assert.ok(diff > 0.01, `Bogen wirkt (${diff})`);
  assert.equal(one(2 / 3).toFixed(4), wide(2 / 3).toFixed(4));
  assert.equal(scaleProfile(R.profile, 1, 2)[2][3], 2);
  setAngle(R.profile, 2, 20, 9);
  assert.equal(R.profile[2][3], 2.5);
  setAngle(R.profile, 2, null);
  assert.equal(R.profile[2].length, 2);
});

test('Wave Verstaerkung: Zusatzbahnen innen und 2 mm hoher Grundring', async () => {
  const { generate } = await import('../src/index.js');
  const { loadProfile, findProfilesDir } = await import('../cli.js');
  const profile = loadProfile(findProfilesDir(), 'A1');
  for (const [nozzle, layers, loops] of [[0.4, 10, 2], [0.8, 2, undefined]]) {
    const D = freshDesign(); D.mode = 'lace'; D.wallFoot = 2;
    const job = designToJob(D, { nozzle, material: 'PLA' });
    assert.equal(job.params.footLoops, loops);
    assert.equal(job.params.baseLayers, layers);
    const res = generate({ printerProfile: profile, nozzle, material: 'PLA', model: job.model, params: { ...job.params, centerX: 128, centerY: 128 }, options: { testMode: false } });
    assert.ok(res.ok, res.errors.map(e => e.message).join('; '));
    D.wallFoot = 0;
    assert.equal(designToJob(D, { nozzle, material: 'PLA' }).params.footLoops, undefined);
  }
});

test('Wave 0.8: immer einfach, Anlauf aus dem Ring, Boden als Spirale', async () => {
  const { generate } = await import('../src/index.js');
  const { loadProfile, findProfilesDir } = await import('../cli.js');
  const profile = loadProfile(findProfilesDir(), 'A1');
  const D = freshDesign(); D.mode = 'lace'; D.modeVals.passes = 3;
  assert.equal(designToJob(D, { nozzle: 0.8, material: 'PLA' }).params.passes, 1);
  assert.equal(designToJob(D, { nozzle: 0.4, material: 'PLA' }).params.passes, 1);
  assert.equal(designToJob(D, { nozzle: 0.6, material: 'PLA' }).params.passes, 3);
  for (const floor of ['solid', 'lamp']) {
    D.floor = floor;
    const job = designToJob(D, { nozzle: 0.8, material: 'PLA' });
    assert.equal(job.params.firstTurnRamp, true);
    assert.equal(job.params.baseSpiral, true);
    assert.equal(job.params.baseLayers, 2);
    const res = generate({ printerProfile: profile, nozzle: 0.8, material: 'PLA', model: job.model, params: { ...job.params, centerX: 128, centerY: 128 }, options: { testMode: false } });
    assert.ok(res.ok, res.errors.map(e => e.message).join('; '));
    const first = res.segments.findIndex(q => q.comment && q.comment.startsWith('Strangwand'));
    assert.ok(first > 0);
    const travels = res.segments.slice(0, first).filter(q => q.type === 'travel').length;
    assert.ok(travels <= 2, `${floor}: ${travels} Fahrten vor der Wand`);
  }
  assert.equal(designToJob(D, { nozzle: 0.4, material: 'PLA' }).params.baseSpiral, undefined);
});

test('Wave Sektoren passend zu den Kerben der Grundform', async () => {
  const { resolveStrandParams } = await import('../src/models/strand-wall.js');
  const D = freshDesign(); D.mode = 'lace'; D.outline = 'flower'; D.petals = 7;
  const job = designToJob(D, { nozzle: 0.8, material: 'PLA' });
  assert.equal(job.params.sectorStep, 7);
  assert.equal(job.params.startAngle, -90);
  const p = resolveStrandParams({ ...job.params, pattern: 'lace' }, { nozzle: 0.8, material: 'PLA' });
  assert.equal((2 * p.sectors + 1) % 7, 0);
  assert.equal(job.params.sectorArc, undefined);
  D.petals = 6;
  assert.equal(designToJob(D, { nozzle: 0.8 }).params.startAngle, -60);
  D.twist = 30;
  assert.equal(designToJob(D, { nozzle: 0.8 }).params.sectorStep, undefined);
  assert.equal(designToJob(D, { nozzle: 0.8 }).params.sectorArc, true);
  D.twist = 0; D.outline = 'round';
  assert.equal(designToJob(D, { nozzle: 0.8 }).params.sectorStep, undefined);
  assert.equal(designToJob(D, { nozzle: 0.8 }).params.sectorArc, undefined);
});

test('Wave Loch: nur der Boden zaehlt, enge Stellen weiter oben nicht', () => {
  const D = { ...freshDesign(), mode: 'lace', floor: 'lamp', holeDiameter: 40.5, height: 120, profile: [[45, 0], [20, 60], [45, 120]] };
  for (const n of [0.4, 0.8]) {
    assert.equal(holeFor(D, n), 40.5);
    const j = designToJob(D, { nozzle: n, material: 'PLA' });
    assert.equal(j.params.floor, 'lamp');
    getModel(j.model).build(j.params, ctxOf(n));
  }
});

test('Wave Loch: Fassung geht vor Verstaerkung', () => {
  const D = { ...freshDesign(), mode: 'lace', floor: 'lamp', holeDiameter: 40.5, wallFoot: 2, height: 40, profile: [[23.5, 0], [23.5, 40]] };
  assert.equal(holeFor(D, 0.4), 40.5);
  assert.equal(footFor(D, 0.4), 0);
  const p = designToJob(D, { nozzle: 0.4 }).params;
  assert.equal(p.holeDiameter, 40.5);
  assert.ok(!('footLoops' in p));
  D.profile = [[30, 0], [30, 40]];
  assert.equal(footFor(D, 0.4), 2);
  assert.equal(designToJob(D, { nozzle: 0.4 }).params.footLoops, 2);
});

test('Erstellen: Fuzzy Tiefe begrenzt je Duese, andere Muster nicht', () => {
  const D = { ...freshDesign(), pattern: 'fuzzy', patternDepth: 3 };
  assert.equal(spiralParams(D, { nozzle: 0.4 }).patternDepth, 0.16);
  assert.equal(spiralParams(D, { nozzle: 0.8 }).patternDepth, 0.32);
  assert.equal(patternDepthMax('fuzzy', 0.4), 0.16);
  assert.equal(spiralParams({ ...D, pattern: 'knit' }, { nozzle: 0.4 }).patternDepth, 3);
  const fine = { ...D, pattern: 'sine', patternCount: 64, profile: [[30, 0], [30, 110]] };
  const d = spiralParams(fine, { nozzle: 0.4 }).patternDepth;
  assert.ok(d >= 0.9 && d <= 1.1, `Rippen 64 auf R 30: ${d}`);
});

test('Wave Lampenloch richtet sich nach dem Boden, nicht nach der engsten Stelle', () => {
  const D = freshDesign(); D.mode = 'lace'; D.floor = 'lamp'; D.profile = [[60, 0], [20, 50], [40, 100]];
  for (const n of [0.4, 0.8]) assert.ok(holeFor(D, n) > 0, `Duese ${n}`);
});

test('Fassung waehlen vergroessert einen zu kleinen Boden, nie kleiner', () => {
  for (const mode of ['smooth', 'lace', 'vortex']) {
    const D = { ...freshDesign(), mode, floor: 'lamp', profile: [[18, 0], [40, 50], [30, 110]] };
    assert.ok(!holeFits(D, 40.5, 0.4));
    assert.ok(growFloorForHole(D, 40.5, 0.4));
    assert.ok(holeFits(D, 40.5, 0.4), mode);
    assert.equal(holeFor(D, 0.4), 40.5);
    assert.ok(D.profile[0][0] < 30, `Boden ${D.profile[0][0]}`);
    const r = D.profile[0][0];
    assert.equal(growFloorForHole(D, 29, 0.4), false);
    assert.equal(D.profile[0][0], r);
  }
});

test('vergroesserter Boden: Loch landet im G-Code', async () => {
  const { generate } = await import('../src/index.js');
  const { loadProfile, findProfilesDir } = await import('../cli.js');
  const profile = loadProfile(findProfilesDir(), 'A1');
  for (const [mode, wallFoot] of [['smooth', 0], ['lace', 4], ['vortex', 2]]) {
    const D = { ...freshDesign(), mode, wallFoot, floor: 'lamp', height: 40, profile: [[18, 0], [40, 20], [30, 40]] };
    growFloorForHole(D, 40.5, 0.4);
    const job = designToJob(D, { nozzle: 0.4, material: 'PLA' });
    assert.equal(job.params.holeDiameter, 40.5, mode);
    const res = generate({ printerProfile: profile, nozzle: 0.4, material: 'PLA', model: job.model, params: { ...job.params, centerX: 128, centerY: 128 }, options: { testMode: false } });
    assert.ok(res.ok, `${mode}: ${res.errors.map(e => e.message).join('; ')}`);
  }
});

test('unpackDesign begrenzt Muster und Raster aus fremden Formdateien', () => {
  const D = unpackDesign({ ...packDesign(freshDesign()), pattern: 'voronoi', patternCell: 0, patternCount: 1e6, patternDepth: -4 });
  assert.equal(D.patternCell, 0.25);
  assert.equal(D.patternCount, 64);
  assert.equal(D.patternDepth, 0);
  assert.equal(unpackDesign({ ...packDesign(freshDesign()), cage: { cols: 4, rows: 2, f: [null, 1, 1, 1, 1, 1, 1, 1] } }).cage.f[0], 1);
  assert.equal(unpackDesign({ ...packDesign(freshDesign()), cage: { cols: 4, rows: 2, f: [1] } }).cage, null);
  assert.equal(unpackDesign({ ...packDesign(freshDesign()), cage: null }).cage, null);
});

test('Erstellen: Zufallsformen bleiben in der Vorschau unter der Ueberhanggrenze', () => {
  for (const n of [0.4, 0.8]) {
    for (let s = 1; s <= 400; s++) {
      const seed = s * 7919 + 3;
      const D = randomDesign(seed);
      const pv = previewSurface(spiralParams(D, { nozzle: n }), ctxOf(n), { cols: 96, rows: 120 });
      let worst = 0;
      for (let i = 0; i < pv.over.length; i++) worst = Math.max(worst, pv.over[i]);
      assert.ok(worst <= pv.limit + 3, `Wurf ${seed} Duese ${n}: ${worst.toFixed(1)} Grad bei Grenze ${pv.limit}`);
    }
  }
  for (let s = 1; s <= 12; s++) {
    const D = randomDesign(s * 7919 + 3);
    const j = designToJob(D, { nozzle: 0.4, material: 'PLA' });
    assert.deepEqual(getModel(j.model).build(j.params, ctxOf(0.4)).warnings, [], `Wurf ${s * 7919 + 3}`);
  }
});
test('Wave 0.4 einfach, Reihe mittel und hoch erst nach Freischalten, gespeicherte Formen', () => {
  assert.deepEqual([0.2, 0.4, 0.6, 0.8, 2.4].map(wavePassesFree), [false, false, true, false, false]);
  for (const rowStep of [1, 1.33, 1.67]) for (const passes of [1, 2, 3]) {
    const D = unpackDesign(packDesign({ ...freshDesign(), mode: 'lace', modeVals: { rowStep, passes } }));
    assert.equal(waveRowLocked(D, 0.4), true);
    assert.equal(waveRowLocked(D, 0.8), false);
    const j4 = designToJob(D, { nozzle: 0.4, material: 'PETG' }).params;
    assert.deepEqual([j4.rowHeight, j4.passes], [undefined, 1]);
    assert.equal(designToJob(D, { nozzle: 0.6, material: 'PETG' }).params.passes, passes);
    assert.equal(designToJob(D, { nozzle: 0.8, material: 'PLA' }).params.rowHeight, rowStep > 1 ? rowStep : undefined);
    const U = unpackDesign(packDesign({ ...D, modeVals: { ...D.modeVals, rowUnlock: true } }));
    assert.equal(waveRowLocked(U, 0.4), false);
    assert.equal(designToJob(U, { nozzle: 0.4, material: 'PETG' }).params.rowHeight, rowStep > 1 ? +(0.9 * rowStep).toFixed(2) : undefined);
  }
});

test('Erweitert: adv geht nur in Still Sinus Vortex in die Parameter und wird bereinigt', () => {
  const D = unpackDesign({ ...TEMPLATES[0], floor: 'lamp', adv: { floorLayers: 99, spokes: 8, lock: true, decals: [{ u: 0, v: 0, width: 10, height: 5, depth: 9, w: 2, h: 2, data: 'AAAAAA==' }, { bad: 1 }] } });
  assert.deepEqual(Object.keys(D.adv).sort(), ['decals', 'floorLayers', 'lock', 'spokes']);
  assert.equal(D.adv.floorLayers, 10);
  assert.equal(D.adv.decals.length, 1);
  assert.equal(D.adv.decals[0].depth, 2);
  const p = designToJob(D, { nozzle: 0.4 }).params;
  assert.equal(p.floorLayers, 10);
  assert.equal(p.spokes, 8);
  assert.equal(p.lock, true);
  assert.equal(p.decals.length, 1);
  const W = designToJob({ ...D, mode: 'lace' }, { nozzle: 0.4 }).params;
  for (const k of ['floorLayers', 'spokes', 'lock', 'decals']) assert.equal(k in W, false);
  assert.equal(cleanAdv({}), null);
  assert.equal(unpackDesign({ ...TEMPLATES[0], adv: { lock: false } }).adv, undefined);
});

test('Erweitert: Formen ohne adv geben den gleichen Auftrag wie vorher', () => {
  for (const t of TEMPLATES) {
    const a = designToJob(unpackDesign(t), { nozzle: 0.4 });
    const b = designToJob(unpackDesign({ ...t, adv: null }), { nozzle: 0.4 });
    assert.deepEqual(a, b);
    assert.equal('floorLayers' in a.params || 'lock' in a.params || 'decals' in a.params, false);
  }
});

test('Spezialdrucke haben ein Modell', () => {
  for (const [k] of SPECIALS) {
    const j = specialJob(k);
    assert.ok(getModel(j.model));
  }
  assert.deepEqual(specialJob('fussplatte', { ringRadius: 40, bodyLine: 0.5 }).params, { ringRadius: 40, bodyLine: 0.5 });
  assert.equal(specialJob('gibtsnicht'), null);
});
