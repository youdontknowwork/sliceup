import { deepFreeze } from '../constants.js';

export const LOCK = deepFreeze({
  lugs: 4,
  collar: 14,
  blend: 10,
  chanCenter: 7.5,
  chanHalf: 2.5,
  ramp: 2.2,
  depth: 1.5,
  armW: 9,
  sideRamp: 1,
  sweepDeg: 30,
  lugW: 7,
  lugOut: 1.2,
  lugBelow: 3.4,
  lugChamfer: 1.4,
  lugAbove: 1.5,
  ring: 1.8,
  ringH: 11,
  plate: 1.6,
  rim: 6,
  slot: 8,
  clear: 0.35
});

const clamp01 = t => (t < 0 ? 0 : t > 1 ? 1 : t);
const cosRamp = t => { const u = clamp01(t); return 0.5 - 0.5 * Math.cos(Math.PI * u); };

function band(x, a, b, r) {
  if (x < a - r || x > b + r) return 0;
  if (x < a) return cosRamp((x - (a - r)) / r);
  if (x > b) return cosRamp(((b + r) - x) / r);
  return 1;
}

export function channelDepth(u, d, Rc) {
  if (d > LOCK.chanCenter + LOCK.chanHalf + LOCK.ramp) return 0;
  const C = 2 * Math.PI * Rc;
  const sweep = LOCK.sweepDeg / 360 * C;
  const lo = LOCK.chanCenter - LOCK.chanHalf, hi = LOCK.chanCenter + LOCK.chanHalf;
  const dv = d <= hi ? 1 : cosRamp((hi + LOCK.ramp - d) / LOCK.ramp);
  const dh = band(d, lo, hi, LOCK.ramp);
  let best = 0;
  for (let k = 0; k < LOCK.lugs; k++) {
    let s = ((u - k / LOCK.lugs) % 1 + 1.5) % 1 - 0.5;
    s *= C;
    const v = band(s, -LOCK.armW / 2, LOCK.armW / 2, LOCK.sideRamp) * dv;
    const h = band(s, -LOCK.armW / 2, LOCK.armW / 2 + sweep, LOCK.sideRamp) * dh;
    best = Math.max(best, v, h);
  }
  return best * LOCK.depth;
}

export function lugOut(s, y) {
  const c = LOCK.chanCenter;
  if (Math.abs(s) > LOCK.lugW / 2) return 0;
  if (y > c + LOCK.lugAbove || y < c - LOCK.lugBelow) return 0;
  const yb = c - LOCK.lugBelow;
  if (y < yb + LOCK.lugChamfer) return LOCK.lugOut * (y - yb) / LOCK.lugChamfer;
  return LOCK.lugOut;
}
