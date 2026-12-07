const r4 = v => Math.round(v * 10000) / 10000;

const cache = [];
export function concentricPaths(rings, pitch, opts = {}) {
  const key = pitch + '|' + rings.map(r => r.map(q => q.x + ',' + q.y).join(';')).join('|');
  let hit = cache.find(c => c.key === key);
  if (!hit) {
    hit = { key, paths: computePaths(rings, pitch) };
    cache.unshift(hit);
    if (cache.length > 4) cache.pop();
  }
  const out = hit.paths.map(pc => ({ level: pc.level, closed: pc.closed, pts: opts.reverse ? pc.pts.slice().reverse() : pc.pts }));
  out.pitch = hit.paths.pitch;
  return out;
}

function computePaths(rings, pitch) {
  const g = Math.min(0.25, pitch / 2);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of rings[0]) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
  x0 -= 2 * g; y0 -= 2 * g;
  const nx = Math.ceil((x1 + 2 * g - x0) / g) + 1, ny = Math.ceil((y1 + 2 * g - y0) / g) + 1;
  const N = nx * ny;

  const sx = [], sy = [], ex = [], ey = [];
  for (const ring of rings) {
    for (let i = 0; i + 1 < ring.length; i++) {
      const a = ring[i], c = ring[i + 1];
      if (a.x === c.x && a.y === c.y) continue;
      sx.push(a.x); sy.push(a.y); ex.push(c.x); ey.push(c.y);
    }
  }
  const segDist = (s, px, py) => {
    const dx = ex[s] - sx[s], dy = ey[s] - sy[s];
    let t = ((px - sx[s]) * dx + (py - sy[s]) * dy) / (dx * dx + dy * dy);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - sx[s] - t * dx, py - sy[s] - t * dy);
  };

  const lab = new Int32Array(N).fill(-1);
  const dist = new Float64Array(N).fill(Infinity);
  for (let s = 0; s < sx.length; s++) {
    const i0 = Math.max(0, Math.floor((Math.min(sx[s], ex[s]) - x0) / g) - 1), i1 = Math.min(nx - 1, Math.ceil((Math.max(sx[s], ex[s]) - x0) / g) + 1);
    const j0 = Math.max(0, Math.floor((Math.min(sy[s], ey[s]) - y0) / g) - 1), j1 = Math.min(ny - 1, Math.ceil((Math.max(sy[s], ey[s]) - y0) / g) + 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * nx + i, d = segDist(s, x0 + i * g, y0 + j * g);
      if (d < dist[k]) { dist[k] = d; lab[k] = s; }
    }
  }
  const tryN = (k, n, px, py) => {
    const s = lab[n];
    if (s < 0 || s === lab[k]) return;
    const d = segDist(s, px, py);
    if (d < dist[k]) { dist[k] = d; lab[k] = s; }
  };
  for (let j = 0; j < ny; j++) {
    const py = y0 + j * g;
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i, px = x0 + i * g;
      if (i > 0) tryN(k, k - 1, px, py);
      if (j > 0) { tryN(k, k - nx, px, py); if (i > 0) tryN(k, k - nx - 1, px, py); if (i < nx - 1) tryN(k, k - nx + 1, px, py); }
    }
    for (let i = nx - 2; i >= 0; i--) tryN(j * nx + i, j * nx + i + 1, x0 + i * g, py);
  }
  for (let j = ny - 1; j >= 0; j--) {
    const py = y0 + j * g;
    for (let i = nx - 1; i >= 0; i--) {
      const k = j * nx + i, px = x0 + i * g;
      if (i < nx - 1) tryN(k, k + 1, px, py);
      if (j < ny - 1) { tryN(k, k + nx, px, py); if (i > 0) tryN(k, k + nx - 1, px, py); if (i < nx - 1) tryN(k, k + nx + 1, px, py); }
    }
    for (let i = 1; i < nx; i++) tryN(j * nx + i, j * nx + i - 1, x0 + i * g, py);
  }

  let dMax = 0;
  for (let j = 0; j < ny; j++) {
    const py = y0 + j * g, xs = [];
    for (const ring of rings) {
      for (let i = 0; i + 1 < ring.length; i++) {
        const a = ring[i], c = ring[i + 1];
        if ((a.y <= py && c.y > py) || (c.y <= py && a.y > py)) xs.push(a.x + (py - a.y) * (c.x - a.x) / (c.y - a.y));
      }
    }
    xs.sort((m, n) => m - n);
    let q = 0;
    for (let i = 0; i < nx; i++) {
      const px = x0 + i * g;
      while (q < xs.length && xs[q] <= px) q++;
      const k = j * nx + i;
      if (q % 2 === 0) dist[k] = -dist[k];
      else if (dist[k] > dMax) dMax = dist[k];
    }
  }

  let p = pitch;
  const n = Math.round(dMax / pitch - 0.5);
  if (n >= 1) { const q = dMax / (n + 0.5); if (q > 0.85 * pitch && q < 1.15 * pitch) p = q; }
  const levels = Math.floor(dMax / p + 1e-9);
  if (levels < 1) return [];

  const id = new Map();
  const px = [], py = [], lev = [], n1 = [], n2 = [];
  const cross = (k1, k2, v, key, Lv) => {
    let q = id.get(key);
    if (q === undefined) {
      const a = dist[k1], c = dist[k2], t = (v - a) / (c - a);
      const i1 = k1 % nx, j1 = (k1 - i1) / nx, i2 = k2 % nx, j2 = (k2 - i2) / nx;
      q = px.length;
      px.push(x0 + (i1 + (i2 - i1) * t) * g); py.push(y0 + (j1 + (j2 - j1) * t) * g);
      lev.push(Lv - 1); n1.push(-1); n2.push(-1);
      id.set(key, q);
    }
    return q;
  };
  const link = (a, c) => {
    if (n1[a] < 0) n1[a] = c; else n2[a] = c;
    if (n1[c] < 0) n1[c] = a; else n2[c] = a;
  };
  for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
    const k00 = j * nx + i, k10 = k00 + 1, k01 = k00 + nx, k11 = k01 + 1;
    const v00 = dist[k00], v10 = dist[k10], v01 = dist[k01], v11 = dist[k11];
    const hi = Math.max(v00, v10, v01, v11);
    if (hi < p) continue;
    const lo = Math.min(v00, v10, v01, v11);
    const La = Math.max(1, Math.ceil(lo / p)), Lb = Math.min(levels, Math.floor(hi / p));
    for (let Lv = La; Lv <= Lb; Lv++) {
      const v = Lv * p;
      const c = (v00 > v ? 1 : 0) | (v10 > v ? 2 : 0) | (v11 > v ? 4 : 0) | (v01 > v ? 8 : 0);
      if (c === 0 || c === 15) continue;
      const base = Lv * N * 2;
      const B = () => cross(k00, k10, v, base + 2 * k00, Lv), T = () => cross(k01, k11, v, base + 2 * k01, Lv);
      const Lf = () => cross(k00, k01, v, base + 2 * k00 + 1, Lv), R = () => cross(k10, k11, v, base + 2 * k10 + 1, Lv);
      switch (c) {
        case 1: case 14: link(B(), Lf()); break;
        case 2: case 13: link(B(), R()); break;
        case 3: case 12: link(Lf(), R()); break;
        case 4: case 11: link(R(), T()); break;
        case 6: case 9: link(B(), T()); break;
        case 7: case 8: link(Lf(), T()); break;
        case 5: case 10: {
          const mid = (v00 + v10 + v01 + v11) / 4 > v;
          if ((c === 5) === mid) { link(B(), R()); link(T(), Lf()); }
          else { link(B(), Lf()); link(R(), T()); }
          break;
        }
      }
    }
  }

  const tol = Math.min(0.02, g / 8);
  const M = px.length, seen = new Uint8Array(M), pieces = [];
  const walk = start => {
    const pts = [{ x: px[start], y: py[start] }];
    seen[start] = 1;
    let prev = -1, cur = start;
    for (;;) {
      let nx2 = n1[cur] !== prev && n1[cur] >= 0 && !seen[n1[cur]] ? n1[cur] : n2[cur] !== prev && n2[cur] >= 0 && !seen[n2[cur]] ? n2[cur] : -1;
      if (nx2 < 0) {
        if (pts.length > 2 && (n1[cur] === start || n2[cur] === start)) pts.push(pts[0]);
        break;
      }
      prev = cur; cur = nx2; seen[cur] = 1;
      pts.push({ x: px[cur], y: py[cur] });
    }
    return { L: lev[start], pts };
  };
  for (let q = 0; q < M; q++) if (!seen[q] && (n1[q] < 0 || n2[q] < 0)) pieces.push(walk(q));
  for (let q = 0; q < M; q++) if (!seen[q]) pieces.push(walk(q));
  const out = [];
  for (const pc of pieces) {
    let pts = pc.pts;
    const closed = pts.length > 3 && pts[0] === pts[pts.length - 1];
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const q of pts) { bx0 = Math.min(bx0, q.x); by0 = Math.min(by0, q.y); bx1 = Math.max(bx1, q.x); by1 = Math.max(by1, q.y); }
    const span = Math.hypot(bx1 - bx0, by1 - by0);
    if (span < 0.3 * p) continue;
    if (closed && span < 1.5 * p) {
      let a = pts[0], c = pts[0], best = -1;
      for (const u of pts) for (const v of pts) { const d = (u.x - v.x) ** 2 + (u.y - v.y) ** 2; if (d > best) { best = d; a = u; c = v; } }
      out.push({ level: pc.L, closed: false, pts: [a, c].map(q => ({ x: r4(q.x), y: r4(q.y) })) });
      continue;
    }
    pts = closed ? simplifyClosed(pts, tol) : simplify(pts, tol);
    out.push({ level: pc.L, closed, pts: pts.map(q => ({ x: r4(q.x), y: r4(q.y) })) });
  }
  out.pitch = p;
  return out;
}

function simplify(pts, tol) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, c] = stack.pop();
    const A = pts[a], C = pts[c], dx = C.x - A.x, dy = C.y - A.y, len = Math.hypot(dx, dy);
    let best = -1, bi = -1;
    for (let i = a + 1; i < c; i++) {
      const q = pts[i];
      const d = len > 1e-12 ? Math.abs((q.x - A.x) * dy - (q.y - A.y) * dx) / len : Math.hypot(q.x - A.x, q.y - A.y);
      if (d > best) { best = d; bi = i; }
    }
    if (best > tol) { keep[bi] = 1; stack.push([a, bi], [bi, c]); }
  }
  return pts.filter((_, i) => keep[i]);
}

function simplifyClosed(pts, tol) {
  let far = 1, best = -1;
  for (let i = 1; i < pts.length - 1; i++) { const d = (pts[i].x - pts[0].x) ** 2 + (pts[i].y - pts[0].y) ** 2; if (d > best) { best = d; far = i; } }
  const a = simplify(pts.slice(0, far + 1), tol), c = simplify(pts.slice(far), tol);
  return a.concat(c.slice(1));
}

export function fillConcentric(b, rings, z, pitch, opts = {}) {
  const paths = concentricPaths(rings, pitch, opts);
  if (!paths.length) return 0;
  const p = paths.pitch;
  let pos = b.position || rings[0][0];
  const left = paths.slice();
  const probe = pc => { const s = Math.max(1, Math.floor(pc.pts.length / 60)); const o = []; for (let i = 0; i < pc.pts.length; i += s) o.push(i); return o; };
  const hole = rings[1];
  let hx = 0, hy = 0;
  if (hole) { for (const q of hole) { hx += q.x; hy += q.y; } hx /= hole.length; hy /= hole.length; }
  for (const pc of left) {
    pc.probe = probe(pc);
    if (hole) { let m = 0; for (const j of pc.probe) m += Math.hypot(pc.pts[j].x - hx, pc.pts[j].y - hy); pc.key = m / pc.probe.length; }
    else pc.key = -pc.level * p;
  }
  let count = 0;
  while (left.length) {
    let kMin = Infinity;
    for (const pc of left) kMin = Math.min(kMin, pc.key);
    let bi = 0, bj = 0, bd = Infinity;
    for (let i = 0; i < left.length; i++) {
      const pc = left[i];
      if (pc.key > kMin + 0.5 * p) continue;
      const idx = pc.closed ? pc.probe : [0, pc.pts.length - 1];
      for (const j of idx) {
        const q = pc.pts[j], d = (q.x - pos.x) ** 2 + (q.y - pos.y) ** 2;
        if (d < bd) { bd = d; bi = i; bj = j; }
      }
    }
    const pc = left.splice(bi, 1)[0];
    let pts = pc.pts;
    if (pc.closed) {
      let j = bj, d0 = Infinity;
      const s = Math.max(1, Math.floor(pts.length / 60));
      for (let t = bj - s; t <= bj + s; t++) {
        const k = ((t % (pts.length - 1)) + pts.length - 1) % (pts.length - 1), q = pts[k];
        const d = (q.x - pos.x) ** 2 + (q.y - pos.y) ** 2;
        if (d < d0) { d0 = d; j = k; }
      }
      pts = pts.slice(j, pts.length - 1).concat(pts.slice(0, j + 1));
    } else if (bj !== 0) pts = pts.slice().reverse();
    const s = pts[0];
    if (Math.hypot(s.x - pos.x, s.y - pos.y) < 2.5 * p) b.extrudeTo(s.x, s.y, z);
    else b.travelTo(s.x, s.y, z);
    for (let i = 1; i < pts.length; i++) b.extrudeTo(pts[i].x, pts[i].y, z);
    pos = pts[pts.length - 1];
    count++;
  }
  return count;
}
