import { LIMITS } from './constants.js';

const OFFSET = 1 << 15;

export class HeightGrid {
  constructor(cell = LIMITS.heightGridCell) {
    this.cell = cell;
    this.map = new Map();
    this.count = 0;
  }

  _key(i, j) { return (i + OFFSET) * 65536 + (j + OFFSET); }

  _mark(x, y, z) {
    const k = this._key(Math.floor(x / this.cell), Math.floor(y / this.cell));
    const old = this.map.get(k);
    if (old === undefined || z > old) this.map.set(k, z);
  }

  addSegment(a, b) {
    const from = a || b;
    const len = Math.hypot(b.x - from.x, b.y - from.y);
    const step = this.cell / 2;
    const n = Math.max(1, Math.ceil(len / step));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this._mark(from.x + (b.x - from.x) * t, from.y + (b.y - from.y) * t, from.z + (b.z - from.z) * t);
    }
    this.count++;
  }

  maxAlong(a, b, r) {
    if (!this.map.size) return -Infinity;
    const c = this.cell;
    const reachDist = r + c * 0.7072;
    const i0 = Math.floor((Math.min(a.x, b.x) - r) / c), i1 = Math.floor((Math.max(a.x, b.x) + r) / c);
    const j0 = Math.floor((Math.min(a.y, b.y) - r) / c), j1 = Math.floor((Math.max(a.y, b.y) + r) / c);
    let best = -Infinity;
    const rectCells = (i1 - i0 + 1) * (j1 - j0 + 1);
    if (rectCells <= this.map.size) {
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const z = this.map.get(this._key(i, j));
          if (z === undefined || z <= best) continue;
          if (distToSegment((i + 0.5) * c, (j + 0.5) * c, a, b) <= reachDist) best = z;
        }
      }
      return best;
    }
    for (const [k, z] of this.map) {
      if (z <= best) continue;
      const i = Math.floor(k / 65536) - OFFSET, j = (k % 65536) - OFFSET;
      if (i < i0 || i > i1 || j < j0 || j > j1) continue;
      if (distToSegment((i + 0.5) * c, (j + 0.5) * c, a, b) <= reachDist) best = z;
    }
    return best;
  }

  maxNear(p, r) {
    return this.maxAlong(p, p, r);
  }
}

export function distToSegment(px, py, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - a.x) * dx + (py - a.y) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a.x + dx * t), py - (a.y + dy * t));
}

export function travelLift(grid, from, to, hop) {
  const baseZ = Math.max(from.z, to.z);
  let lift = baseZ + hop;
  let reason = null;
  if (!grid) return { lift, baseZ, reason, tip: -Infinity, head: -Infinity };
  const tip = grid.maxAlong(from, to, LIMITS.travelCorridorRadius);
  const head = grid.maxAlong(from, to, LIMITS.headRadius);
  if (tip > baseZ + 1e-6 && tip + LIMITS.travelClearance > lift) {
    lift = tip + LIMITS.travelClearance;
    reason = 'tip';
  }
  if (head > baseZ + 1e-6 && head - LIMITS.headClearance > lift) {
    lift = head - LIMITS.headClearance;
    reason = 'head';
  }
  return { lift, baseZ, reason, tip, head };
}
