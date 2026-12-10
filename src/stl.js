import { resolveSpiralParams, wallGeometry, shapeOf } from './models/spiral-vase.js';

const TAU = 2 * Math.PI;

export function shapeSampler(params = {}, ctx = {}) {
  const p = resolveSpiralParams({ ...params, mode: 'smooth' }, ctx);
  const geo = wallGeometry(p);
  const S = shapeOf(p, geo);
  const radiusAt = (u, z) => {
    const zRel = Math.min(1, Math.max(0, (z - geo.zTop) / geo.wallH));
    const rb = S.base(u, zRel);
    return rb + (S.hasRelief ? S.relief(u, Math.max(z, geo.zTop), zRel, 0, rb) : 0);
  };
  return { p, geo, S, radiusAt, floorT: p.floor === 'none' ? 0 : geo.zTop };
}

export const STL_WALL_MIN = 0.4;
export const STL_WALL_MAX = 30;

export function spiralSTL(params = {}, ctx = {}, { cols = null, rowStep = 0.8, fill = 'shell', wall = null } = {}) {
  const { p, S, radiusAt, floorT: printedFloor } = shapeSampler(params, ctx);
  const H = p.height, w = p.lineWidth, half = w / 2;
  const t = wall == null ? null : Math.min(STL_WALL_MAX, Math.max(STL_WALL_MIN, Number(wall) || w));
  const floorT = fill === 'solid' || p.floor === 'none' ? (fill === 'solid' ? 0 : printedFloor) : t == null ? printedFloor : Math.min(t, H / 2);
  const nu = cols || (S.hasRelief ? Math.min(900, Math.max(360, Math.ceil(TAU * S.R0 / 0.6))) : 360);
  const zs = [];
  const nz = Math.max(2, Math.ceil(H / rowStep));
  for (let j = 0; j <= nz; j++) zs.push(H * j / nz);
  if (floorT > 0 && !zs.some(z => Math.abs(z - floorT) < 1e-6)) { zs.push(floorT); zs.sort((a, b) => a - b); }
  const P = (u, r, z) => [r * Math.cos(u * TAU), r * Math.sin(u * TAU), z];
  const tris = [];
  const tri = (a, b, c) => tris.push(a, b, c);
  const ring = (z, off) => { const out = []; for (let i = 0; i < nu; i++) { const u = i / nu; out.push(P(u, Math.max(0.3, radiusAt(u, z) + off), z)); } return out; };
  const outer = zs.map(z => ring(z, half));
  if (fill === 'solid') {
    const ot = outer[outer.length - 1], ob = outer[0], c0 = [0, 0, 0], c1 = [0, 0, H];
    for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i < nu; i++) {
      const i2 = (i + 1) % nu, a = outer[j][i], b = outer[j][i2], c = outer[j + 1][i2], d = outer[j + 1][i];
      tri(a, b, c); tri(a, c, d);
    }
    for (let i = 0; i < nu; i++) { const i2 = (i + 1) % nu; tri(c0, ob[i2], ob[i]); tri(c1, ot[i], ot[i2]); }
    return stlBytes(tris);
  }
  const holeMin = p.floor === 'lamp' ? p.holeDiameter / 2 + 0.4 : 0;
  const shellRing = z => {
    const out = [], e = 0.25, du = 0.5 / nu;
    for (let i = 0; i < nu; i++) {
      const u = i / nu, ro = Math.max(0.3, radiusAt(u, z) + half);
      const rz = (radiusAt(u, Math.min(H, z + e)) - radiusAt(u, Math.max(0, z - e))) / (Math.min(H, z + e) - Math.max(0, z - e));
      const rt = (radiusAt((u + du) % 1, z) - radiusAt((u - du + 1) % 1, z)) / (2 * du * TAU * ro);
      const d = Math.min(4 * t, t * Math.sqrt(1 + rz * rz + rt * rt));
      let ri = ro - d > 0.2 ? ro - d : Math.min(0.2, ro / 2);
      if (holeMin && Math.abs(z - floorT) < 1e-9) ri = Math.max(ri, Math.min(holeMin, ro - 0.1));
      out.push(P(u, ri, z));
    }
    return out;
  };
  const innerZ = zs.filter(z => z >= floorT - 1e-9);
  const inner = innerZ.map(z => t == null ? ring(z, -half) : shellRing(z));
  for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i < nu; i++) {
    const i2 = (i + 1) % nu, a = outer[j][i], b = outer[j][i2], c = outer[j + 1][i2], d = outer[j + 1][i];
    tri(a, b, c); tri(a, c, d);
  }
  for (let j = 0; j + 1 < innerZ.length; j++) for (let i = 0; i < nu; i++) {
    const i2 = (i + 1) % nu, a = inner[j][i], b = inner[j][i2], c = inner[j + 1][i2], d = inner[j + 1][i];
    tri(a, c, b); tri(a, d, c);
  }
  const ot = outer[outer.length - 1], it = inner[inner.length - 1];
  for (let i = 0; i < nu; i++) { const i2 = (i + 1) % nu; tri(it[i], ot[i], ot[i2]); tri(it[i], ot[i2], it[i2]); }
  const ob = outer[0], ib = inner[0];
  if (p.floor === 'none') {
    for (let i = 0; i < nu; i++) { const i2 = (i + 1) % nu; tri(ib[i], ob[i2], ob[i]); tri(ib[i], ib[i2], ob[i2]); }
  } else {
    const holeR = p.floor === 'lamp' ? p.holeDiameter / 2 : 0;
    if (!holeR) {
      const c0 = [0, 0, 0], c1 = [0, 0, floorT];
      for (let i = 0; i < nu; i++) { const i2 = (i + 1) % nu; tri(c0, ob[i2], ob[i]); tri(c1, ib[i], ib[i2]); }
    } else {
      const h0 = [], h1 = [];
      for (let i = 0; i < nu; i++) { const u = i / nu; h0.push(P(u, holeR, 0)); h1.push(P(u, holeR, floorT)); }
      for (let i = 0; i < nu; i++) {
        const i2 = (i + 1) % nu;
        tri(h0[i], ob[i2], ob[i]); tri(h0[i], h0[i2], ob[i2]);
        tri(h1[i], ib[i], ib[i2]); tri(h1[i], ib[i2], h1[i2]);
        tri(h0[i], h1[i], h1[i2]); tri(h0[i], h1[i2], h0[i2]);
      }
    }
  }
  return stlBytes(tris);
}

export function stlBytes(tris) {
  const n = tris.length / 3;
  const buf = new ArrayBuffer(84 + 50 * n), dv = new DataView(buf);
  const head = 'sliceup STL';
  for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i));
  dv.setUint32(80, n, true);
  let o = 84;
  for (let t = 0; t < n; t++) {
    const a = tris[3 * t], b = tris[3 * t + 1], c = tris[3 * t + 2];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz2 = ux * vy - uy * vx;
    const L = Math.hypot(nx, ny, nz2) || 1;
    nx /= L; ny /= L; nz2 /= L;
    for (const v of [nx, ny, nz2, ...a, ...b, ...c]) { dv.setFloat32(o, v, true); o += 4; }
    dv.setUint16(o, 0, true); o += 2;
  }
  return { bytes: new Uint8Array(buf), triangles: n };
}
