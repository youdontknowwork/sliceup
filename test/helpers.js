import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, '..');

const PROFILE_DIRS = [process.env.SLICEUP_PROFILES, join(ROOT, 'druckerprofile')].filter(Boolean);
export const PROFILE_DIR = PROFILE_DIRS.find(d => existsSync(join(d, 'A1.json'))) || null;

const TESTOBJ_DIRS = [process.env.SLICEUP_TESTOBJEKTE, join(ROOT, 'testobjekte')].filter(Boolean);
export const TESTOBJ_DIR = TESTOBJ_DIRS.find(d => existsSync(join(d, 'pin_support_challenge_fullcontrol.gcode'))) || null;

const cache = new Map();
export function loadProfile(key) {
  if (!PROFILE_DIR) throw new Error('Druckerprofile nicht gefunden (SLICEUP_PROFILES setzen)');
  if (!cache.has(key)) cache.set(key, JSON.parse(readFileSync(join(PROFILE_DIR, `${key}.json`), 'utf8')));
  return cache.get(key);
}

export function parseMoves(text, { from = 0, to = Infinity } = {}) {
  const lines = text.split('\n');
  let x = null, y = null, z = null, f = null;
  let absXYZ = true, relE = false;
  const moves = [];
  for (let i = from; i < Math.min(lines.length, to); i++) {
    const code = lines[i].split(';')[0].trim();
    if (!code) continue;
    const parts = code.split(/\s+/);
    const cmd = parts[0];
    if (cmd === 'G90') { absXYZ = true; continue; }
    if (cmd === 'G91') { absXYZ = false; continue; }
    if (cmd === 'M83') { relE = true; continue; }
    if (cmd === 'M82') { relE = false; continue; }
    if (cmd !== 'G0' && cmd !== 'G1') continue;
    const w = {};
    for (const p of parts.slice(1)) w[p[0]] = parseFloat(p.slice(1));
    const nx = w.X == null ? x : (absXYZ || x == null ? w.X : x + w.X);
    const ny = w.Y == null ? y : (absXYZ || y == null ? w.Y : y + w.Y);
    const nz = w.Z == null ? z : (absXYZ || z == null ? w.Z : z + w.Z);
    if (w.F != null) f = w.F;
    const len = (x == null || nx == null || y == null || ny == null || z == null || nz == null) ? 0
      : Math.hypot(nx - x, ny - y, nz - z);
    moves.push({ line: i + 1, raw: lines[i], x0: x, y0: y, z0: z, x: nx, y: ny, z: nz, e: w.E ?? 0, f, words: w, len, relE });
    x = nx; y = ny; z = nz;
  }
  return moves;
}

export function headerValues(text) {
  const get = re => { const m = re.exec(text); return m ? m[1] : null; };
  return {
    generator: get(/^; HEADER_BLOCK_START\n; (.+)$/m),
    modelTime: get(/^; model printing time: ([^;]+);/m),
    totalTime: get(/total estimated time: (.+)$/m),
    layers: Number(get(/^; total layer number: (\d+)$/m)),
    length: Number(get(/^; total filament length \[mm\] : ([\d.]+)$/m)),
    volume: Number(get(/^; total filament volume \[cm\^3\] : ([\d.]+)$/m)),
    weight: Number(get(/^; total filament weight \[g\] : ([\d.]+)$/m)),
    maxZ: Number(get(/^; max_z_height: ([\d.]+)$/m))
  };
}

export function configValue(text, key) {
  const m = new RegExp(`^; ${key} = (.*)$`, 'm').exec(text);
  return m ? m[1] : null;
}

export function pathRange(text) {
  const lines = text.split('\n');
  return {
    lines,
    start: lines.indexOf('; sliceup toolpath start'),
    end: lines.indexOf('; sliceup toolpath end')
  };
}

export const durationToSec = s => {
  let t = 0;
  for (const [, n, u] of s.matchAll(/(\d+)([dhms])/g)) t += Number(n) * { d: 86400, h: 3600, m: 60, s: 1 }[u];
  return t;
};

export function layerSlope(base, height, { N = 1500, NZ = 150, skipTop = 0 } = {}) {
  const ring = z => { const a = []; for (let i = 0; i < N; i++) { const t = i / N * 2 * Math.PI, r = base(i / N, z); a.push([r * Math.cos(t), r * Math.sin(t)]); } return a; };
  let P = ring(0), m = 0;
  for (let j = 1; j <= NZ - skipTop; j++) {
    const C = ring(j / NZ);
    for (let i = 0; i < N; i += 2) {
      let best = Infinity;
      for (let k = -50; k <= 50; k++) {
        const a = P[(i + k + N) % N], c = P[(i + k + 1 + N) % N], dx = c[0] - a[0], dy = c[1] - a[1];
        const t = Math.max(0, Math.min(1, ((C[i][0] - a[0]) * dx + (C[i][1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        best = Math.min(best, Math.hypot(C[i][0] - a[0] - t * dx, C[i][1] - a[1] - t * dy));
      }
      m = Math.max(m, best / (height / NZ));
    }
    P = C;
  }
  return Math.atan(m) * 180 / Math.PI;
}
