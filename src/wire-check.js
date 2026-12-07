import { WIRE_HEAD } from './wire-material.js';

export function wireCollisions(segments, head = WIRE_HEAD, { step = 0.5, back = null, strand = 0.4, contact = 0.8, cell = 2 } = {}) {
  const tan = Math.tan(head.coneAngle * Math.PI / 180), rTip = head.tipDiameter / 2;
  const coneR = rTip + head.freeHeight / tan;
  const skip = back ?? rTip + strand + 0.5;
  const pts = new Map(), tops = new Map();
  const key = (i, j) => `${i},${j}`;
  const add = (x, y, z, path) => {
    const i = Math.floor(x / cell), j = Math.floor(y / cell), k = key(i, j);
    let a = pts.get(k);
    if (!a) pts.set(k, a = []);
    a.push(x, y, z, path);
    if (!(tops.get(k) >= z)) tops.set(k, z);
  };
  const hits = [];
  const ring = Math.ceil(coneR / cell), body = Math.ceil(head.headRadius / cell);
  const check = (x, y, z, idx) => {
    const ci = Math.floor(x / cell), cj = Math.floor(y / cell);
    for (let i = ci - ring; i <= ci + ring; i++) {
      for (let j = cj - ring; j <= cj + ring; j++) {
        const a = pts.get(key(i, j));
        if (!a) continue;
        for (let n = 0; n < a.length; n += 4) {
          if (pathNow - a[n + 3] < skip) continue;
          const dz = a[n + 2] - z - strand / 2;
          if (dz <= 0.05) continue;
          const r = Math.hypot(a[n] - x, a[n + 1] - y);
          if (r < rTip + strand && dz + strand / 2 < contact) continue;
          if (dz < head.freeHeight && dz > (r - rTip - strand / 2) * tan) return { index: idx, x, y, z, r: +r.toFixed(2), dz: +dz.toFixed(2), kind: 'Duesenkegel' };
        }
      }
    }
    for (let i = ci - body; i <= ci + body; i++) {
      for (let j = cj - body; j <= cj + body; j++) {
        const t = tops.get(key(i, j));
        if (t != null && t - z >= head.freeHeight && Math.hypot((i + 0.5) * cell - x, (j + 0.5) * cell - y) < head.headRadius) {
          return { index: idx, x, y, z, dz: +(t - z).toFixed(2), kind: 'Kopf' };
        }
      }
    }
    return null;
  };
  let prev = null, pathNow = 0;
  segments.forEach((s, idx) => {
    if (s.type !== 'extrude') { prev = s; return; }
    if (!prev) { prev = s; return; }
    const len = Math.hypot(s.x - prev.x, s.y - prev.y, s.z - prev.z);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 1; k <= n; k++) {
      const t = k / n, x = prev.x + (s.x - prev.x) * t, y = prev.y + (s.y - prev.y) * t, z = prev.z + (s.z - prev.z) * t;
      pathNow += len / n;
      const h = check(x, y, z, idx);
      if (h) { hits.push(h); break; }
      add(x, y, z, pathNow);
    }
    prev = s;
  });
  return hits;
}
