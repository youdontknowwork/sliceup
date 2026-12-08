import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSpiralVase, previewSurface } from '../src/models/spiral-vase.js';
import { buildStrandWall } from '../src/models/strand-wall.js';
import { PATTERN_NAMES, PATTERNS, profileFunction, outlineFunction, gridSampler, cageSampler } from '../src/surface.js';

const ctx = { nozzle: 0.4, material: 'PLA', center: { x: 100, y: 100 } };
const radii = segs => segs.filter(s => s.type === 'extrude').map(s => Math.hypot(s.x - 100, s.y - 100));

test('Spiralvase: Wand steigt ohne Naht, Hoehe und Radius stimmen', () => {
  const r = buildSpiralVase({ height: 20, diameter: 40 }, ctx);
  const wall = r.segments.filter(s => s.role === 'Outer wall' && s.z > 1.2);
  for (let i = 1; i < wall.length; i++) assert.ok(wall[i].z >= wall[i - 1].z - 1e-9, 'Z faellt nie');
  assert.ok(Math.abs(Math.max(...wall.map(s => s.z)) - 20) < 1e-6);
  for (const rr of radii(wall)) assert.ok(Math.abs(rr - 20) < 0.01);
});

test('Spiralvase: Profil und Grundform', () => {
  const f = profileFunction([[0.5, 0], [1, 1]]);
  assert.ok(Math.abs(f(0) - 0.5) < 1e-9 && Math.abs(f(1) - 1) < 1e-9 && f(0.5) > 0.6 && f(0.5) < 0.9);
  assert.throws(() => profileFunction([[1, 0.5], [1, 0.2]]), /steigen/);
  const hex = outlineFunction('polygon', 6, 0);
  assert.ok(Math.abs(hex(Math.PI / 2) - 1) < 1e-9, 'Ecke oben');
  assert.ok(Math.abs(hex(Math.PI / 2 + Math.PI / 6) - Math.cos(Math.PI / 6)) < 1e-9, 'Kantenmitte');
  const sq = outlineFunction([[1, 1], [-1, 1], [-1, -1], [1, -1]]);
  assert.ok(Math.abs(sq(Math.PI / 4) - 1) < 1e-3 && Math.abs(sq(0) - Math.SQRT1_2) < 1e-3);
});

test('Spiralvase: alle Muster liefern -1 bis 1 und veraendern den Radius', () => {
  const o = { N: 6, period: 5, wave: 0.25, seed: 1, index: 0 };
  for (const name of PATTERN_NAMES) {
    for (let i = 0; i < 200; i++) {
      o.index = i;
      const v = PATTERNS[name](i * 0.037 * 6, i * 0.051, o);
      assert.ok(Number.isFinite(v) && v >= -1 - 1e-9 && v <= 1 + 1e-9, `${name}: ${v}`);
    }
  }
  const r = radii(buildSpiralVase({ height: 10, diameter: 40, pattern: 'sine', patternDepth: 1, floor: 'none' }, ctx).segments.filter(s => s.z > 5));
  assert.ok(Math.max(...r) > 20.9 && Math.min(...r) < 19.1);
});

test('Spiralvase: Malen, Maske und Kaefig', () => {
  const g = gridSampler({ w: 2, h: 2, v: [0, 1, 0, 1] }, 0);
  assert.ok(Math.abs(g(0.25, 0.5) - 0.5) < 1e-9);
  const c = cageSampler({ cols: 4, rows: 2, f: [1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5] });
  assert.ok(Math.abs(c(0.3, 0.7) - 1.5) < 1e-9);
  const r = radii(buildSpiralVase({ height: 10, diameter: 40, cage: { cols: 4, rows: 2, f: [1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5] } }, ctx).segments.filter(s => s.z > 5));
  for (const x of r) assert.ok(Math.abs(x - 30) < 0.01);
  const m = radii(buildSpiralVase({ height: 10, diameter: 40, pattern: 'sine', mask: { w: 2, h: 2, v: [0, 0, 0, 0] } }, ctx).segments.filter(s => s.z > 5));
  for (const x of m) assert.ok(Math.abs(x - 20) < 0.01, 'Maske 0 schaltet das Muster ab');
});

test('Spiralvase: Modi laufen, Swell hebt die Lagen, Columns ist offen', () => {
  const sw = buildSpiralVase({ height: 15, diameter: 40, mode: 'swell', swellAmp: 1, floor: 'none' }, ctx).segments;
  const c = Math.floor(sw.length / 2);
  const zs = sw.slice(c - 200, c + 200).map(s => s.z);
  assert.ok(Math.max(...zs) - Math.min(...zs) > 1.5, 'Lagenlinie steigt und faellt');
  for (const mode of ['stitches', 'distortion', 'coil']) assert.ok(buildSpiralVase({ height: 8, diameter: 40, mode }, ctx).segments.length > 1000);
  const col = buildSpiralVase({ height: 10, diameter: 40, mode: 'columns' }, ctx).segments;
  assert.ok(col.some(s => s.role === 'Bridge') && col.some(s => s.section && s.section.model === 'circle'));
});

test('Spiralvase: Ueberhangschutz begrenzt die Stufe pro Umlauf', () => {
  const p = { height: 14, diameter: 30, pattern: 'ripples', patternDepth: 3, patternPeriod: 4, patternFadeIn: 0, floor: 'none', overhangLimit: 45 };
  const slope = q => {
    const pts = buildSpiralVase(q, ctx).segments.filter(s => s.type === 'extrude' && s.z > 1 && s.z < 12.5).map(s => ({ z: s.z, r: Math.hypot(s.x - 100, s.y - 100) })).sort((a, b) => a.z - b.z);
    let worst = 0, j = 0;
    for (let i = 0; i < pts.length; i++) {
      while (j < pts.length && pts[j].z - pts[i].z < 0.1) j++;
      if (j < pts.length) worst = Math.max(worst, Math.abs(pts[j].r - pts[i].r) / (pts[j].z - pts[i].z));
    }
    return worst;
  };
  const on = slope(p), off = slope({ ...p, overhangLimit: 90 });
  assert.ok(on < 1.2, `Steigung ${on.toFixed(2)} statt hoechstens tan(45)`);
  assert.ok(off > 3, `ohne Schutz steiler (${off.toFixed(2)})`);
});

test('Spiralvase: Text erhaben, Muster darunter glatt', () => {
  const white = Buffer.from(new Uint8Array(16).fill(255)).toString('base64');
  const decal = { u: 0.25, v: 0.5, width: 20, height: 8, depth: 1.2, w: 4, h: 4, data: white };
  const r = buildSpiralVase({ height: 30, diameter: 40, floor: 'none', decals: [decal] }, ctx);
  const mid = r.segments.filter(s => s.type === 'extrude' && Math.abs(s.z - 15.5) < 0.3);
  const at = u => mid.filter(s => { const v = ((Math.atan2(s.y - 100, s.x - 100) / (2 * Math.PI)) + 1) % 1; return Math.abs(v - u) < 0.01; }).map(s => Math.hypot(s.x - 100, s.y - 100));
  assert.ok(at(0.25).every(x => Math.abs(x - 21.2) < 0.05), 'Mitte des Textes 1.2 mm draussen');
  assert.ok(at(0.75).every(x => Math.abs(x - 20) < 0.05), 'gegenueber glatt');
  const both = buildSpiralVase({ height: 30, diameter: 40, floor: 'none', pattern: 'sine', patternDepth: 1, decals: [decal] }, ctx);
  const m2 = both.segments.filter(s => s.type === 'extrude' && Math.abs(s.z - 15.5) < 0.3);
  const inText = m2.filter(s => { const v = ((Math.atan2(s.y - 100, s.x - 100) / (2 * Math.PI)) + 1) % 1; return Math.abs(v - 0.25) < 0.01; });
  for (const s of inText) assert.ok(Math.abs(Math.hypot(s.x - 100, s.y - 100) - 21.2) < 0.05, 'Muster unter dem Text geglaettet');
});

test('Spiralvase: Lampenboden mit Loch und Speichen, Oval und Stern', () => {
  const lamp = buildSpiralVase({ height: 20, diameter: 80, floor: 'lamp', holeDiameter: 30 }, ctx).segments;
  const floorPts = lamp.filter(s => s.type === 'extrude' && s.z < 1);
  assert.ok(floorPts.every(s => Math.hypot(s.x - 100, s.y - 100) > 14.9), 'nichts im Loch');
  assert.ok(floorPts.some(s => Math.abs(Math.hypot(s.x - 100, s.y - 100) - 15.24) < 0.05), 'Ring am Lochrand');
  const spokes = buildSpiralVase({ height: 20, diameter: 80, floor: 'lamp', holeDiameter: 30, spokes: 4 }, ctx).segments;
  assert.ok(spokes.filter(s => s.type === 'extrude' && s.z < 1).length < floorPts.length, 'Speichen statt voll');
  assert.throws(() => buildSpiralVase({ height: 20, diameter: 30, floor: 'lamp', holeDiameter: 42 }, ctx), /Loch/);
  const oval = radii(buildSpiralVase({ height: 10, diameter: 40, aspect: 0.5, floor: 'none' }, ctx).segments.filter(s => s.z > 5));
  assert.ok(Math.abs(Math.min(...oval) - 10) < 0.2 && Math.abs(Math.max(...oval) - 20) < 0.05);
  const star = radii(buildSpiralVase({ height: 10, diameter: 40, outline: 'star', petals: 5, petalDepth: 0.5, floor: 'none' }, ctx).segments.filter(s => s.z > 5));
  assert.ok(Math.min(...star) < 10.5 && Math.max(...star) > 19.5);
});

test('Spiralvase: Vorschau der Oberflaeche passt zur Bahn', () => {
  const params = { height: 30, diameter: 40, pattern: 'sine', patternDepth: 1, patternCount: 8, profile: [[0.7, 0], [1, 0.5], [0.8, 1]], floor: 'solid' };
  const sf = previewSurface(params, ctx, { cols: 64, rows: 60 });
  assert.equal(sf.pos.length, 65 * 61 * 3);
  const segs = buildSpiralVase(params, ctx).segments.filter(s => s.type === 'extrude' && s.z > 2);
  for (const j of [20, 35, 50]) for (const i of [0, 8, 13, 40]) {
    const vi = j * 65 + i, x = sf.pos[vi * 3], y = sf.pos[vi * 3 + 1], z = sf.pos[vi * 3 + 2];
    const near = segs.filter(s => Math.abs(s.z - z) < 0.15).reduce((m, s) => { const d = Math.hypot(s.x - x, s.y - y); return d < m ? d : m; }, Infinity);
    assert.ok(near < 0.35, `Vorschau weicht ${near.toFixed(2)} mm ab bei j ${j} i ${i}`);
  }
  assert.ok(Math.max(...sf.over) < 60);
});

test('Strangwand mit eigener Form folgt dem Profil', () => {
  const form = { profile: [[0.6, 0], [1, 0.5], [0.6, 1]], outline: 'round' };
  const r = buildStrandWall({ pattern: 'mesh', diameter: 60, height: 30, form }, ctx);
  const wall = r.segments.filter(s => s.type === 'extrude' && s.layer > 3);
  const rAt = z => wall.filter(s => Math.abs(s.z - z) < 1).map(s => Math.hypot(s.x - 100, s.y - 100));
  const mid = Math.max(...rAt(17)), low = Math.min(...rAt(4));
  assert.ok(mid > 28 && low < 22, `Bauch ${mid.toFixed(1)}, unten ${low.toFixed(1)}`);
  assert.throws(() => buildStrandWall({ pattern: 'mesh', form, flareAngle: 30 }, ctx), /form und flareAngle/);
});

test('Spiralvase: Vortex laeuft auch im Wandfuss, Zusatzlinien innen hinter den Schlaufen', () => {
  const r = buildSpiralVase({ height: 30, diameter: 60, mode: 'vortex', vortexRadius: 1, wallFoot: 4, wallFootHeight: 6 }, ctx);
  const ex = r.segments.filter((s, i, a) => s.type === 'extrude' && i > 0 && a[i - 1].type === 'extrude' && a[i - 1].role === s.role);
  const zTop = r.summary.zTop;
  const span = role => { const rr = ex.filter(s => s.role === role && s.z > zTop + 2 && s.z < zTop + 5).map(s => Math.hypot(s.x - 100, s.y - 100)); return [Math.min(...rr), Math.max(...rr)]; };
  const [oMin, oMax] = span('Outer wall'), [, iMax] = span('Inner wall');
  assert.ok(oMax - oMin > 1.6, `Schlaufen im Fuss ${(oMax - oMin).toFixed(2)} mm`);
  assert.ok(iMax < oMin - 0.3, `Zusatzlinie ${iMax.toFixed(2)} hinter Schlaufe ${oMin.toFixed(2)}`);
});

test('Vortex: Fuellgrenze erhoeht den Vorschub bei grosser Duese', async () => {
  const { resolveSpiralParams, vortexFill, VORTEX_FILL_MAX } = await import('../src/models/spiral-vase.js');
  const base = { mode: 'vortex', vortexRadius: 2.5, vortexPitch: 2.5, vortexGap: 0, vortexMotion: 'circle' };
  const n4 = [], n8 = [];
  assert.equal(resolveSpiralParams(base, { nozzle: 0.4 }, n4).vortexPitch, 2.5);
  assert.equal(n4.length, 0);
  const p8 = resolveSpiralParams(base, { nozzle: 0.8 }, n8);
  assert.ok(p8.vortexPitch >= 4 && p8.vortexPitch <= 5, `Vorschub ${p8.vortexPitch}`);
  assert.ok(vortexFill(2.5, p8.vortexPitch, 0, 'circle', p8.lineWidth) <= VORTEX_FILL_MAX + 1e-9);
  assert.equal(n8.length, 1);
  assert.equal(resolveSpiralParams({ ...base, vortexMotion: 'zigzag' }, { nozzle: 0.8 }).vortexPitch, 2.5);
});

test('Formgrenze haelt bei verdrehter Form und misst den echten Abstand zur Lage darunter', async () => {
  const { resolveSpiralParams, shapeOf } = await import('../src/models/spiral-vase.js');
  const { layerSlope } = await import('./helpers.js');
  const shape = (o, lim) => { const r = resolveSpiralParams({ diameter: 156, height: 80, profile: [[0.32, 0], [0.385, 0.25], [0.96, 0.5], [1, 1]], ...o, shapeLimit: lim }, { nozzle: 0.4, material: 'PLA' }); return shapeOf(r.params || r); };
  const star = { outline: 'star', petals: 6, petalDepth: 0.2, rounding: 0.4, twist: 90 };
  const S = shape(star, 55), o = { N: 900, NZ: 160, skipTop: 3 };
  const m0 = layerSlope(shape(star, 0).base, S.wallH, o);
  assert.ok(m0 > 65, `Neigung ohne Grenze ${m0}`);
  assert.ok(S.base.cut > 1);
  const m = layerSlope(S.base, S.wallH, o);
  assert.ok(m < 58, `Neigung ${m}`);
  const groove = { profile: [[0.6, 0], [0.767, 0.346], [1, 1]], height: 130, diameter: 120, outline: 'flower', petals: 7, petalDepth: 0.4, petalRound: 0.05, twist: 75 };
  assert.equal(shape(groove, 55).base.cut, undefined);
});

test('Spiralvase: Vorschau folgt der Drehung, Kanten liegen auf Netzpunkten, Neigung bleibt senkrecht gemessen', () => {
  const params = { height: 60, diameter: 60, outline: 'star', petals: 6, petalDepth: 0.3, rounding: 0.1, twist: 90, floor: 'none' };
  const plain = previewSurface(params, ctx, { cols: 120, rows: 80 });
  const same = previewSurface({ ...params, twist: 0 }, ctx, { cols: 120, rows: 80 });
  const flat = previewSurface({ ...params, twist: 0 }, ctx, { cols: 120, rows: 80, follow: true });
  assert.deepEqual(flat.pos, same.pos);
  assert.deepEqual(flat.over, same.over);
  const sf = previewSurface(params, ctx, { cols: 120, rows: 80, follow: true, align: 6 });
  const W = 121, radius = (s, j, i) => Math.hypot(s.pos[(j * W + i) * 3] - 100, s.pos[(j * W + i) * 3 + 1] - 100);
  let low = 0;
  for (let i = 1; i < 20; i++) if (radius(sf, 0, i) < radius(sf, 0, low)) low = i;
  for (const j of [10, 40, 80]) {
    let m = 0;
    for (let i = 1; i < 20; i++) if (radius(sf, j, i) < radius(sf, j, m)) m = i;
    assert.equal(m, low, `Tal wandert in Zeile ${j}`);
    assert.ok(Math.abs(radius(sf, j, low) - Math.min(...Array.from({ length: 120 }, (_, i) => radius(sf, j, i)))) < 1e-3);
  }
  assert.ok(Math.abs(sf.uv[(80 * W) * 2] - sf.uv[0] - 0.25) < 1e-6);
  const mean = s => s.over.reduce((a, b) => a + b, 0) / s.over.length;
  assert.ok(Math.abs(mean(sf) - mean(plain)) < 1.5, `Neigung ${mean(sf).toFixed(2)} gegen ${mean(plain).toFixed(2)}`);
  const pick = previewSurface(params, ctx, { cols: 119, rows: 80, follow: true });
  assert.ok(Math.abs(mean(pick) - mean(plain)) < 1.5);
});
