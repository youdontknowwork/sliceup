import { shapeSampler, stlBytes } from './stl.js';

const TAU = 2 * Math.PI;
const M = 720, CLEAR = 1.2, DIFF_WALL = 1.2, DIFF_FLOOR = 2, FOOT_PLATE = 5, FOOT_WALL = 3.2, NOTCH_W = 11, NOTCH_H = 8;
export const FOOT_RANGE = [20, 250];

export function lampFit(params, ctx = {}, { strand = false } = {}) {
  const { p, radiusAt, floorT } = shapeSampler(params, ctx);
  if (p.floor !== 'lamp') return null;
  const half = p.lineWidth / 2, extra = strand ? p.lineWidth : params.mode === 'vortex' ? p.vortexRadius : params.mode === 'swell' ? p.swellAmp : 0, ins = half + extra, H = p.height, holeR = p.holeDiameter / 2;
  const contour = Array.from({ length: M }, (_, i) => radiusAt(i / M, 0) + half);
  const cAt = u => {
    const x = ((u % 1) + 1) % 1 * M, i = Math.floor(x) % M, t = x - Math.floor(x);
    return contour[i] * (1 - t) + contour[(i + 1) % M] * t;
  };
  const NU = 360, zs = [];
  for (let z = floorT; z < H; z += 1.5) zs.push(z);
  zs.push(H);
  const narrow = new Array(NU).fill(Infinity);
  let k = Infinity;
  for (let i = 0; i < NU; i++) {
    const u = i / NU, c = cAt(u);
    for (const z of zs) {
      const r = radiusAt(u, z) - ins;
      if (r < narrow[i]) narrow[i] = r;
      const q = (r - CLEAR - 0.2) / c;
      if (q < k) k = q;
    }
  }
  let cMin = Infinity, iMin = 0;
  contour.forEach((r, i) => { if (r < cMin) { cMin = r; iMin = i; } });
  const footWall = Math.min(FOOT_WALL, cMin - holeR - 1.5);
  const diffMax = Math.max(0, Math.floor(H - floorT));
  const diffOk = k > 0 && k * cMin - DIFF_WALL >= holeR + 1.5 && diffMax >= 10;
  return {
    H, floorT, holeR, k, cMin, cAt, narrow, notchU: iMin / M, footWall,
    side: zs.map(z => [z, radiusAt(0, z) + half, radiusAt(0.5, z) + half]),
    foot: footWall >= 1.2,
    diffusor: diffOk,
    diffMax,
    diffDefault: Math.max(10, Math.min(diffMax, Math.round(0.45 * (H - floorT))))
  };
}

function cup(us, ro, ri, holeR, plate, topO, topI) {
  const P = (u, r, z) => [r * Math.cos(u * TAU), r * Math.sin(u * TAU), z];
  const O0 = [], O1 = [], I0 = [], I1 = [], H0 = [], H1 = [];
  for (const u of us) {
    const a = ro(u), b = ri(u);
    O0.push(P(u, a, 0)); O1.push(P(u, a, topO(u, a))); I0.push(P(u, b, plate)); I1.push(P(u, b, topI(u, b)));
    H0.push(P(u, holeR, 0)); H1.push(P(u, holeR, plate));
  }
  const tris = [], tri = (a, b, c) => tris.push(a, b, c), n = us.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri(O0[i], O0[j], O1[j]); tri(O0[i], O1[j], O1[i]);
    tri(I0[i], I1[j], I0[j]); tri(I0[i], I1[i], I1[j]);
    tri(I1[i], O1[i], O1[j]); tri(I1[i], O1[j], I1[j]);
    tri(H0[i], O0[j], O0[i]); tri(H0[i], H0[j], O0[j]);
    tri(H1[i], I0[i], I0[j]); tri(H1[i], I0[j], H1[j]);
    tri(H0[i], H1[i], H1[j]); tri(H0[i], H1[j], H0[j]);
  }
  return stlBytes(tris);
}

const uniform = n => Array.from({ length: n }, (_, i) => i / n);

export function footSTL(fit, height) {
  const h = Math.max(FOOT_RANGE[0], Math.min(FOOT_RANGE[1], height)), R = NOTCH_W / 2, aN = fit.notchU * TAU;
  const span = Math.asin(Math.min(1, (R + 1) / fit.cMin)) / TAU, du = 0.04 / (TAU * fit.cMin);
  const dense = [];
  for (let u = -span; u <= span; u += du) dense.push(((fit.notchU + u) % 1 + 1) % 1);
  const us = [...uniform(M).filter(u => Math.abs(((u - fit.notchU + 1.5) % 1) - 0.5) > span), ...dense].sort((a, b) => a - b);
  const top = (u, r) => {
    const d = u * TAU - aN;
    if (Math.cos(d) <= 0) return h;
    const s = r * Math.sin(d);
    return Math.abs(s) < R ? h - NOTCH_H + R - Math.sqrt(R * R - s * s) : h;
  };
  const ro = u => fit.cAt(u), ri = u => fit.cAt(u) - fit.footWall;
  return { ...cup(us, ro, ri, fit.holeR, FOOT_PLATE, top, top), height: h };
}

export function diffusorSTL(fit, height) {
  const h = Math.max(10, Math.min(fit.diffMax, height));
  const ro = u => fit.k * fit.cAt(u), ri = u => fit.k * fit.cAt(u) - DIFF_WALL;
  return { ...cup(uniform(M), ro, ri, fit.holeR, DIFF_FLOOR, () => h, () => h), height: h };
}
