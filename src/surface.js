const TAU = Math.PI * 2;
const frac = x => x - Math.floor(x);
const clamp01 = x => Math.max(0, Math.min(1, x));
const smooth = t => t * t * (3 - 2 * t);

export function hash2(i, j, seed = 0) {
  let h = (i * 374761393 + j * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function valueNoise(a, b, pa, seed) {
  const i0 = Math.floor(a), j0 = Math.floor(b);
  const fa = smooth(a - i0), fb = smooth(b - j0);
  const w = i => ((i % pa) + pa) % pa;
  const v = (i, j) => hash2(w(i), j, seed) * 2 - 1;
  const top = v(i0, j0) * (1 - fa) + v(i0 + 1, j0) * fa;
  const bot = v(i0, j0 + 1) * (1 - fa) + v(i0 + 1, j0 + 1) * fa;
  return top * (1 - fb) + bot * fb;
}

function hexNearest(a, b) {
  const rowH = Math.sqrt(3) / 2;
  const r = b / rowH;
  let best = Infinity, second = Infinity;
  for (let j = Math.floor(r) - 1; j <= Math.floor(r) + 2; j++) {
    const off = (j & 1) ? 0.5 : 0;
    for (let i = Math.floor(a - off) - 1; i <= Math.floor(a - off) + 2; i++) {
      const d = Math.hypot(a - (i + off), b - j * rowH);
      if (d < best) { second = best; best = d; } else if (d < second) second = d;
    }
  }
  return { best, second };
}

function cellPoints(a, b, N, seed, cb) {
  const i0 = Math.floor(a), j0 = Math.floor(b);
  for (let j = j0 - 1; j <= j0 + 1; j++) {
    for (let i = i0 - 1; i <= i0 + 1; i++) {
      const wi = ((i % N) + N) % N;
      cb(i + hash2(wi, j, seed), j + hash2(wi, j, seed + 7), hash2(wi, j, seed + 13));
    }
  }
}

export const PATTERNS = Object.freeze({
  none: () => 0,
  sine: a => Math.sin(TAU * a),
  ripples: (a, b) => Math.sin(TAU * b),
  hwaves: (a, b, c) => Math.sin(TAU * (b + c.wave * Math.sin(TAU * a))),
  vwaves: (a, b, c) => Math.sin(TAU * (a + c.wave * Math.sin(TAU * b))),
  diamonds: (a, b) => {
    const p = Math.abs(frac(a + b) - 0.5) * 2, q = Math.abs(frac(a - b) - 0.5) * 2;
    return 1 - 2 * Math.max(1 - p, 1 - q) ** 1.5;
  },
  bumps: (a, b) => ((1 - Math.cos(TAU * a)) * (1 - Math.cos(TAU * b))) / 2 - 1,
  bubbles: (a, b) => {
    const { best } = hexNearest(a, b);
    return Math.sqrt(Math.max(0, 1 - (best / 0.5) ** 2)) * 2 - 1;
  },
  hexagon: (a, b) => {
    const { best, second } = hexNearest(a, b);
    const edge = (second - best);
    return 1 - 2 * clamp01(edge / 0.18);
  },
  triangle: (a, b) => {
    const rowH = Math.sqrt(3) / 2;
    const y = b / rowH;
    const d1 = Math.abs(frac(y) - 0.5), d2 = Math.abs(frac(a + y / 2) - 0.5), d3 = Math.abs(frac(a - y / 2) - 0.5);
    const near = 0.5 - Math.max(d1, d2, d3);
    return 1 - 2 * clamp01(near / 0.12);
  },
  voronoi: (a, b, c) => {
    let f1 = Infinity, f2 = Infinity;
    cellPoints(a, b, c.N, c.seed, (x, y) => {
      const d = Math.hypot(a - x, b - y);
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    });
    return 1 - 2 * clamp01((f2 - f1) / 0.22);
  },
  rings: (a, b) => {
    const d = Math.hypot(frac(a) - 0.5, frac(b) - 0.5);
    return Math.cos(TAU * d * 3) * clamp01(1.2 - d * 1.4);
  },
  guilloche: (a, b) => 0.5 * (Math.sin(TAU * (a + b)) + Math.sin(TAU * (a - b))),
  pleats: a => 1 - 4 * Math.abs(frac(a) - 0.5),
  hammered: (a, b, c) => {
    const n = valueNoise(a * 2, b * 2, c.N * 2, c.seed) * 0.6 + valueNoise(a * 4, b * 4, c.N * 4, c.seed + 1) * 0.3 + valueNoise(a * 8, b * 8, c.N * 8, c.seed + 2) * 0.1;
    return Math.max(-1, Math.min(1, n * 1.6));
  },
  fuzzy: (a, b, c) => hash2(c.index | 0, 7, c.seed) * 2 - 1,
  sunflower: (a, b) => {
    const s = a + b * 0.381966;
    const { best } = hexNearest(s, b);
    return Math.sqrt(Math.max(0, 1 - (best / 0.48) ** 2)) * 2 - 1;
  },
  cluster: (a, b, c) => {
    let v = 0;
    cellPoints(a, b, c.N, c.seed + 3, (x, y, s) => {
      const r = 0.45 + 0.4 * s;
      const d = Math.hypot(a - x, b - y);
      if (d < r) v = Math.max(v, Math.sqrt(1 - (d / r) ** 2));
    });
    return v * 2 - 1;
  },
  grooves: (a, b, c) => {
    const g = 0.15 + 0.7 * clamp01(c.wave);
    const d = Math.abs(frac(a) - 0.5) / (g / 2);
    return d >= 1 ? 1 : 1 - 2 * (0.5 + 0.5 * Math.cos(Math.PI * d));
  },
  pyramids: (a, b) => 1 - 4 * Math.max(Math.abs(frac(a) - 0.5), Math.abs(frac(b) - 0.5)),
  puffy: (a, b) => {
    const x = Math.abs(frac(a) - 0.5) * 2, y = Math.abs(frac(b) - 0.5) * 2;
    return 2 * (1 - x ** 4) * (1 - y ** 4) - 1;
  },
  scales: (a, b) => {
    let v = -1;
    const j0 = Math.floor(b);
    for (let j = j0 - 1; j <= j0 + 1; j++) {
      const off = (j & 1) ? 0.5 : 0;
      for (let i = Math.floor(a - off) - 1; i <= Math.floor(a - off) + 1; i++) {
        const d = Math.hypot(a - (i + off + 0.5), (b - (j + 0.75)) * 1.15) / 0.62;
        if (d < 1) v = Math.sqrt(1 - d * d) * 2 - 1;
      }
    }
    return v;
  },
  knit: (a, b) => {
    let v = 0;
    const x = frac(a) - 0.5, j0 = Math.floor(b);
    for (let j = j0 - 1; j <= j0 + 1; j++) {
      const y = b - j - 0.5;
      for (const s of [-1, 1]) {
        const dx = x - s * 0.22, ca = Math.cos(0.6), sa = Math.sin(0.6) * s;
        const xr = dx * ca + y * sa, yr = -dx * sa + y * ca;
        const d = (xr / 0.2) ** 2 + (yr / 0.55) ** 2;
        if (d < 1) v = Math.max(v, Math.sqrt(1 - d));
      }
    }
    return v * 2 - 1;
  },
  weave: (a, b) => {
    const fa = frac(a), fb = frac(b), i = Math.floor(a), j = Math.floor(b);
    const bump = t => Math.sin(Math.PI * clamp01((t - 0.08) / 0.84));
    const hor = bump(fb) * 0.8 + 0.25 * Math.cos(Math.PI * (fa + (j & 1)) * 1);
    const ver = bump(fa) * 0.8 + 0.25 * Math.cos(Math.PI * (fb + (i & 1) + 1));
    return Math.max(-1, Math.min(1, Math.max(hor, ver) * 1.6 - 0.6));
  },
  bark: (a, b, c) => {
    const n = valueNoise(a * 2, b * 0.35, c.N * 2, c.seed + 5) * 0.7 + valueNoise(a * 5, b * 0.8, c.N * 5, c.seed + 6) * 0.3;
    return Math.max(-1, Math.min(1, 1 - 2.6 * Math.abs(n)));
  }
});

export const PATTERN_NAMES = Object.freeze(Object.keys(PATTERNS));

export function patternValue(name, u, z, o) {
  const f = PATTERNS[name];
  if (!f) throw new Error(`Muster ${name} unbekannt (${PATTERN_NAMES.join(', ')})`);
  return f(u * o.N, z / o.period, o);
}

export const TAN_MIN = 0.2, TAN_MAX = 2.5;

export function profileFunction(points) {
  if (points == null) return () => 1;
  if (!Array.isArray(points) || points.length < 2) throw new Error('Profil: mindestens 2 Punkte [x, y]');
  const pts = points.map(p => (Array.isArray(p) ? { x: +p[0], y: +p[1], a: p[2], k: p[3] } : { x: +p.x, y: +p.y, a: p.a, k: p.k }));
  for (const p of pts) p.a = p.a != null && Number.isFinite(+p.a) ? Math.max(-89, Math.min(89, +p.a)) : null;
  for (const p of pts) p.k = p.a !== null && p.k != null && Number.isFinite(+p.k) ? Math.max(TAN_MIN, Math.min(TAN_MAX, +p.k)) : 1;
  for (const p of pts) if (!(Number.isFinite(p.x) && Number.isFinite(p.y) && p.x > 0)) throw new Error('Profil: jeder Punkt braucht x > 0 und y');
  for (let i = 1; i < pts.length; i++) if (pts[i].y < pts[i - 1].y - 1e-9) throw new Error('Profil: Hoehe muss von unten nach oben steigen (keine Schlaufen)');
  const y0 = pts[0].y, y1 = pts[pts.length - 1].y;
  if (!(y1 > y0)) throw new Error('Profil: oberster Punkt muss hoeher als der unterste sein');
  const tab = [];
  const P = i => pts[Math.max(0, Math.min(pts.length - 1, i))];
  const steps = pts.length > 40 ? 2 : 16;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    if (p1.a !== null || p2.a !== null) {
      const tan = (p, m) => (p.a === null ? m : { x: p.k * m.y * Math.tan(p.a * Math.PI / 180), y: p.k * m.y });
      const m1 = tan(p1, { x: (p2.x - p0.x) / 2, y: (p2.y - p0.y) / 2 }), m2 = tan(p2, { x: (p3.x - p1.x) / 2, y: (p3.y - p1.y) / 2 });
      for (let s = 0; s < steps; s++) {
        const t = s / steps, t2 = t * t, t3 = t2 * t;
        const h = (a, b, ma, mb) => (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * ma + (-2 * t3 + 3 * t2) * b + (t3 - t2) * mb;
        tab.push({ x: h(p1.x, p2.x, m1.x, m2.x), y: h(p1.y, p2.y, m1.y, m2.y) });
      }
      continue;
    }
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      tab.push({ x: cr(p0.x, p1.x, p2.x, p3.x), y: cr(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  tab.push(pts[pts.length - 1]);
  for (let i = 1; i < tab.length; i++) if (tab[i].y < tab[i - 1].y) tab[i].y = tab[i - 1].y;
  for (const t of tab) { t.y = (t.y - y0) / (y1 - y0); t.x = Math.max(0.02, t.x); }
  return zRel => {
    const z = clamp01(zRel);
    let lo = 0, hi = tab.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tab[m].y <= z) lo = m; else hi = m; }
    const a = tab[lo], b = tab[hi];
    const t = b.y - a.y > 1e-12 ? (z - a.y) / (b.y - a.y) : 0;
    return a.x + (b.x - a.x) * t;
  };
}

export function outlineFunction(outline, a = {}, rounding = 0, flower = null) {
  const o = typeof a === 'object' && a !== null ? a : { sides: a, rounding, petals: flower && flower.petals, petalDepth: flower && flower.depth, petalRound: flower && flower.round };
  const aspect = o.aspect == null ? 1 : +o.aspect;
  if (!(aspect >= 0.2 && aspect <= 5)) throw new Error('Grundform: aspect 0.2 bis 5');
  const rot = (+o.rotate || 0) * Math.PI / 180;
  const f0 = baseOutline(outline, o);
  const f = rot ? th => f0(th - rot) : f0;
  if (Math.abs(aspect - 1) < 1e-6) return f;
  const M = 1440, phi = new Float64Array(M), rho = new Float64Array(M);
  for (let k = 0; k < M; k++) {
    const th = (k / M) * TAU, r = f(th);
    const x = r * Math.cos(th), y = r * Math.sin(th) * aspect;
    phi[k] = Math.atan2(y, x); rho[k] = Math.hypot(x, y);
  }
  return polarTable(phi, rho);
}

function polarTable(phi, rho) {
  const M = 1440, n = phi.length, tab = new Float64Array(M);
  const ang = Array.from(phi, x => ((x % TAU) + TAU) % TAU);
  let s = 0;
  for (let k = 1; k < n; k++) if (ang[k] < ang[s]) s = k;
  const A = new Float64Array(n + 1), R = new Float64Array(n + 1);
  for (let k = 0; k < n; k++) { A[k] = ang[(s + k) % n] + (k > 0 && ang[(s + k) % n] < ang[s] ? TAU : 0); R[k] = rho[(s + k) % n]; }
  A[n] = A[0] + TAU; R[n] = R[0];
  let j = 0, max = 0;
  for (let k = 0; k < M; k++) {
    let th = (k / M) * TAU;
    if (th < A[0]) th += TAU;
    while (j < n - 1 && A[j + 1] < th) j++;
    const t = A[j + 1] > A[j] ? (th - A[j]) / (A[j + 1] - A[j]) : 0;
    tab[k] = R[j] + (R[j + 1] - R[j]) * Math.max(0, Math.min(1, t));
    max = Math.max(max, tab[k]);
  }
  for (let k = 0; k < M; k++) tab[k] /= max;
  return th => { const x = frac(th / TAU) * M, i = Math.floor(x), t = x - i; return tab[i % M] * (1 - t) + tab[(i + 1) % M] * t; };
}

function baseOutline(outline, o) {
  if (outline == null || outline === 'round') return () => 1;
  if (outline === 'flower') {
    const k = o.petals ?? 6, depth = o.petalDepth ?? 0.25, round = o.petalRound ?? 0.5;
    if (!(Number.isInteger(k) && k >= 2 && k <= 24)) throw new Error('Grundform Blume: petals 2 bis 24');
    if (!(depth >= 0 && depth <= 0.8)) throw new Error('Grundform Blume: petalDepth 0 bis 0.8');
    const pw = Math.pow(2, 4 * clamp01(round) - 1.5);
    return th => 1 - depth * (1 - Math.pow(Math.abs(Math.cos(k * (th - Math.PI / 2) / 2)), pw));
  }
  if (outline === 'star') {
    const k = o.petals ?? 5, depth = o.petalDepth ?? 0.4;
    if (!(Number.isInteger(k) && k >= 3 && k <= 24)) throw new Error('Grundform Stern: petals 3 bis 24');
    if (!(depth >= 0 && depth <= 0.8)) throw new Error('Grundform Stern: petalDepth 0 bis 0.8');
    const pts = [];
    for (let i = 0; i < 2 * k; i++) {
      const th = Math.PI / 2 + i * Math.PI / k, r = i % 2 ? 1 - depth : 1;
      pts.push([r * Math.cos(th), r * Math.sin(th)]);
    }
    const f = rayTable(pts), rr = clamp01(o.rounding ?? 0);
    if (rr <= 0) return f;
    const g = baseOutline('flower', { petals: k, petalDepth: depth, petalRound: 0.2 });
    return th => (1 - rr) * f(th) + rr * g(th);
  }
  if (outline === 'polygon') {
    const sides = o.sides ?? 6;
    if (!(Number.isInteger(sides) && sides >= 3 && sides <= 24)) throw new Error('Grundform: sides 3 bis 24');
    const seg = TAU / sides, inner = Math.cos(Math.PI / sides);
    const rr = clamp01(o.rounding ?? 0), m = (1 + inner) / 2;
    const norm = (1 - rr) + rr * m;
    return th => {
      const t = frac((th - Math.PI / 2) / seg) * seg - seg / 2;
      const poly = inner / Math.cos(t);
      return ((1 - rr) * poly + rr * m) / norm;
    };
  }
  if (!Array.isArray(outline) || outline.length < 3) throw new Error("Grundform: 'round', 'polygon', 'flower', 'star' oder mindestens 3 Punkte [x, y]");
  return rayTable(outline.map(p => (Array.isArray(p) ? [+p[0], +p[1]] : [+p.x, +p.y])));
}

function rayTable(pts) {
  const M = 1440, tab = new Float64Array(M);
  let max = 0;
  for (let k = 0; k < M; k++) {
    const th = (k / M) * TAU, dx = Math.cos(th), dy = Math.sin(th);
    let best = 0;
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
      const ex = bx - ax, ey = by - ay;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = (ax * ey - ay * ex) / den;
      const s = (ax * dy - ay * dx) / den;
      if (t > 0 && s >= -1e-9 && s <= 1 + 1e-9) best = Math.max(best, t);
    }
    tab[k] = best;
    max = Math.max(max, best);
  }
  if (!(max > 0)) throw new Error('Grundform: Kontur umschliesst die Mitte nicht');
  for (let k = 0; k < M; k++) {
    if (!(tab[k] > 0)) throw new Error('Grundform: die Mitte muss innerhalb der Kontur liegen');
    tab[k] /= max;
  }
  return th => {
    const x = frac(th / TAU) * M, i = Math.floor(x), t = x - i;
    return tab[i % M] * (1 - t) + tab[(i + 1) % M] * t;
  };
}

export function gridSampler(grid, fallback) {
  if (grid == null) return () => fallback;
  const { w, h } = grid;
  const v = gridValues(grid);
  if (!(Number.isInteger(w) && Number.isInteger(h) && w >= 2 && h >= 2 && v.length === w * h)) {
    throw new Error('Raster: { w, h, v } oder { w, h, data, enc } mit w, h ab 2 und w * h Werten');
  }
  return (u, zRel) => {
    const x = frac(u) * w, y = clamp01(zRel) * (h - 1);
    const i0 = Math.floor(x), j0 = Math.min(h - 2, Math.floor(y));
    const fx = x - i0, fy = y - j0;
    const i1 = (i0 + 1) % w;
    const at = (i, j) => v[j * w + (i % w)];
    const a = at(i0, j0) * (1 - fx) + at(i1, j0) * fx;
    const b = at(i0, j0 + 1) * (1 - fx) + at(i1, j0 + 1) * fx;
    return a * (1 - fy) + b * fy;
  };
}

export function cageSampler(cage) {
  if (cage == null) return () => 1;
  const { cols, rows, f } = cage;
  if (!(Number.isInteger(cols) && Number.isInteger(rows) && cols >= 3 && rows >= 2 && Array.isArray(f) && f.length === cols * rows)) {
    throw new Error('Kaefig: { cols ab 3, rows ab 2, f: cols * rows Faktoren }');
  }
  for (const x of f) if (!(Number.isFinite(+x) && +x > 0.1 && +x < 5)) throw new Error('Kaefig: Faktoren zwischen 0.1 und 5');
  const cr = (a, b, c, d, t) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  const at = (i, j) => +f[Math.max(0, Math.min(rows - 1, j)) * cols + (((i % cols) + cols) % cols)];
  return (u, zRel) => {
    const x = frac(u) * cols, y = clamp01(zRel) * (rows - 1);
    const i = Math.floor(x), j = Math.min(rows - 2, Math.floor(y)), tx = x - i, ty = y - j;
    const row = jj => cr(at(i - 1, jj), at(i, jj), at(i + 1, jj), at(i + 2, jj), tx);
    return Math.max(0.05, cr(row(j - 1), row(j), row(j + 1), row(j + 2), ty));
  };
}

function b64bytes(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export function bytesB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const gridCache = new WeakMap();
export function gridValues(grid) {
  if (Array.isArray(grid.v)) return Float64Array.from(grid.v, x => +x || 0);
  if (typeof grid.data !== 'string') throw new Error('Raster: v (Zahlen) oder data (Base64) fehlt');
  if (gridCache.has(grid)) return gridCache.get(grid);
  const b = b64bytes(grid.data);
  const out = new Float64Array(b.length);
  if (grid.enc === 's8') for (let i = 0; i < b.length; i++) out[i] = (b[i] > 127 ? b[i] - 256 : b[i]) / 127;
  else if (grid.enc === 'u8' || grid.enc == null) for (let i = 0; i < b.length; i++) out[i] = b[i] / 255;
  else throw new Error(`Raster: enc ${grid.enc} unbekannt (u8, s8)`);
  gridCache.set(grid, out);
  return out;
}
export function packGrid(w, h, values, enc = 'u8') {
  const b = new Uint8Array(w * h);
  for (let i = 0; i < b.length; i++) {
    const x = values[i] || 0;
    b[i] = enc === 's8' ? (Math.round(Math.max(-1, Math.min(1, x)) * 127) + 256) % 256 : Math.round(clamp01(x) * 255);
  }
  return { w, h, enc, data: bytesB64(b) };
}

export function decalSampler(decals) {
  if (decals == null || !decals.length) return null;
  const list = decals.map((d, n) => {
    for (const k of ['u', 'v', 'width', 'height', 'depth']) if (!Number.isFinite(+d[k])) throw new Error(`Aufkleber ${n + 1}: ${k} fehlt`);
    if (!(d.width > 0 && d.height > 0)) throw new Error(`Aufkleber ${n + 1}: width und height muessen > 0 sein`);
    if (Math.abs(d.depth) > 5) throw new Error(`Aufkleber ${n + 1}: depth hoechstens 5 mm`);
    const g = { w: d.w, h: d.h, data: d.data, enc: 'u8' };
    const vals = gridValues(g);
    if (!(Number.isInteger(d.w) && Number.isInteger(d.h) && d.w >= 2 && d.h >= 2 && vals.length === d.w * d.h)) throw new Error(`Aufkleber ${n + 1}: Bild w x h passt nicht zu data`);
    return { u: +d.u, v: +d.v, width: +d.width, height: +d.height, depth: +d.depth, vals, w: d.w, h: d.h, clear: d.clear !== false, repeat: Math.max(1, Math.min(24, Math.round(d.repeat || 1))) };
  });
  return (u, z, zTop, wallH, rLocal, out) => {
    let sum = 0, cover = 0;
    for (const d of list) {
      const zc = zTop + d.v * wallH;
      const y = 0.5 - (z - zc) / d.height;
      if (y < 0 || y > 1) continue;
      for (let j = 0; j < d.repeat; j++) {
        let du = u - d.u - j / d.repeat;
        du -= Math.round(du);
        const x = du * TAU * rLocal / d.width + 0.5;
        if (x < 0 || x > 1) continue;
        const fx = x * (d.w - 1), fy = y * (d.h - 1);
        const i0 = Math.min(d.w - 2, Math.floor(fx)), j0 = Math.min(d.h - 2, Math.floor(fy));
        const tx = fx - i0, ty = fy - j0, V = d.vals, W = d.w;
        const a = V[j0 * W + i0] * (1 - tx) + V[j0 * W + i0 + 1] * tx;
        const b = V[(j0 + 1) * W + i0] * (1 - tx) + V[(j0 + 1) * W + i0 + 1] * tx;
        const g = a * (1 - ty) + b * ty;
        sum += d.depth * g;
        if (d.clear && g > cover) cover = g;
      }
    }
    if (out) out.cover = cover;
    return sum;
  };
}

export function baseShape(f, R0) {
  const prof = profileFunction(f.profile);
  const outl0 = outlineFunction(f.outline, { sides: f.sides, rounding: f.rounding, petals: f.petals, petalDepth: f.petalDepth, petalRound: f.petalRound, aspect: f.aspect, rotate: f.outlineRotate });
  const ob = f.outlineBottom ?? 1, ot = f.outlineTop ?? 1;
  const blend = !(ob === 1 && ot === 1);
  const cage = cageSampler(f.cage);
  const twist = (+f.twist || 0) * Math.PI / 180;
  const outl = (th, zRel) => (blend ? 1 + (outl0(th) - 1) * (ob + (ot - ob) * zRel) : outl0(th));
  let zLast = NaN, pLast = 0;
  const profAt = zRel => (Object.is(zRel, zLast) ? pLast : (pLast = prof(zLast = zRel)));
  const raw = (u, zRel) => R0 * profAt(zRel) * outl(u * TAU - twist * zRel, zRel) * cage(u, zRel);
  const lim = shapeLimiter(raw, f.limitAngle, f.limitHeight, twist / TAU);
  const base = lim || raw;
  return { base, prof, outl, twist };
}

function shapeLimiter(raw, angle, height, turns = 0) {
  if (!(angle > 0 && angle < 89.5 && height > 0)) return null;
  const tan = Math.tan(angle * Math.PI / 180);
  const CU = 120, CZ = Math.max(10, Math.min(200, Math.ceil(height)));
  let steep = false;
  for (let i = 0; i < CU && !steep; i++) {
    let prev = raw(i / CU, 0);
    for (let j = 1; j <= CZ; j++) { const r = raw(i / CU, j / CZ); if (Math.abs(r - prev) > 0.8 * tan * height / CZ) { steep = true; break; } prev = r; }
  }
  if (!steep) return null;
  let rMax = 0;
  for (let i = 0; i < CU; i++) for (let j = 0; j <= CZ; j++) rMax = Math.max(rMax, raw(i / CU, j / CZ));
  const NZ = Math.max(40, Math.min(1200, Math.ceil(height / 0.25)));
  const step = tan * height / NZ;
  const NU = Math.max(360, Math.min(2880, 2 * Math.ceil(TAU * rMax / (0.5 * step))));
  const W = NZ + 1, Dl = new Float32Array(NU * W), Cl = new Float32Array(NU * W);
  const shift = turns * NU / NZ;
  const WMAX = Math.min(NU >> 1, 66 + Math.ceil(Math.abs(shift)));
  const CS = new Float64Array(2 * WMAX + 1), SN = new Float64Array(2 * WMAX + 1);
  for (let d = -WMAX; d <= WMAX; d++) { CS[d + WMAX] = Math.cos(TAU * (d - shift) / NU); SN[d + WMAX] = Math.sin(TAU * (d - shift) / NU); }
  const at = (i, j) => ((((i + shift * j) / NU) % 1) + 1) % 1;
  let prev = new Float64Array(NU), cur = new Float64Array(NU), cut = 0;
  const RW = new Float64Array(NU), LO = new Float64Array(NU), HI = new Float64Array(NU), SM = new Float64Array(NU);
  for (let i = 0; i < NU; i++) { prev[i] = raw(at(i, 0), 0); Cl[i * W] = prev[i]; }
  for (let j = 1; j <= NZ; j++) {
    for (let i = 0; i < NU; i++) {
      const r = raw(at(i, j), j / NZ);
      const win = Math.min(WMAX, Math.ceil(Math.min(64, Math.asin(Math.min(1, step / Math.max(0.5 * prev[i], step))) * NU / TAU) + Math.abs(shift)) + 1);
      let lo = Infinity, hi = -Infinity;
      for (let d = -win; d <= win; d++) {
        const c = prev[(i + d + NU) % NU], along = c * CS[d + WMAX], side = c * SN[d + WMAX], h = step * step - side * side;
        if (h < 0) continue;
        const e = Math.sqrt(h);
        lo = Math.min(lo, along - e); hi = Math.max(hi, along + e);
      }
      if (!(lo <= hi)) { lo = r; hi = r; }
      RW[i] = r; LO[i] = lo; HI[i] = hi;
      cur[i] = Math.min(hi, Math.max(lo, r));
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < NU; i++) {
        const c = cur[i];
        SM[i] = c === RW[i] ? c : Math.min(HI[i], Math.max(LO[i], (cur[(i + NU - 1) % NU] + 2 * c + cur[(i + 1) % NU]) / 4));
      }
      cur.set(SM);
    }
    for (let i = 0; i < NU; i++) {
      const c = cur[i];
      Dl[i * W + j] = c - RW[i];
      Cl[i * W + j] = c;
      cut = Math.max(cut, Math.abs(c - RW[i]));
    }
    [prev, cur] = [cur, prev];
  }
  if (!(cut > 1e-4)) return null;
  const f = (u, zRel) => {
    const y = Math.min(1, Math.max(0, zRel)) * NZ, j0 = Math.min(NZ - 1, Math.floor(y)), fy = y - j0;
    const x = ((((u - turns * Math.min(1, Math.max(0, zRel))) % 1) + 1) % 1) * NU, i0 = Math.floor(x) % NU, i1 = (i0 + 1) % NU, fx = x - Math.floor(x);
    const k00 = i0 * W + j0, k10 = i1 * W + j0;
    if (Dl[k00] === 0 && Dl[k00 + 1] === 0 && Dl[k10] === 0 && Dl[k10 + 1] === 0) return raw(u, zRel);
    return (Cl[k00] * (1 - fy) + Cl[k00 + 1] * fy) * (1 - fx) + (Cl[k10] * (1 - fy) + Cl[k10 + 1] * fy) * fx;
  };
  f.cut = cut;
  return f;
}
