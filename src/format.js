export function roundTo(value, decimals) {
  const f = 10 ** decimals;
  const r = Math.round(value * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

export function round4(v) {
  const s = v * 1e4, k = Math.round(s), d = s - k;
  if (d > 0.49 || d < -0.49 || !(s < 1e9 && s > -1e9) || v === 0) return +v.toFixed(4);
  return k / 1e4;
}

export function fmtNum(value, decimals) {
  if (!Number.isFinite(value)) throw new Error(`Zahl nicht endlich: ${value}`);
  let s = roundTo(value, decimals).toFixed(decimals);
  if (s.includes('.')) {
    let e = s.length;
    while (s.charCodeAt(e - 1) === 48) e--;
    if (s.charCodeAt(e - 1) === 46) e--;
    if (e < s.length) s = s.slice(0, e);
  }
  if (s === '-0') s = '0';
  return s;
}

export const fmtXYZ = v => fmtNum(v, 3);
export const fmtE = v => fmtNum(v, 5);

export function roundFeed(feed) {
  if (!Number.isFinite(feed) || feed <= 0) return NaN;
  const two = roundTo(feed, 2);
  if (two >= 10) return Math.round(feed);
  return two;
}

export function floorFeed(feed) {
  if (!Number.isFinite(feed) || feed <= 0) return NaN;
  if (feed >= 10) return Math.floor(feed + 1e-9);
  return Math.floor(feed * 100 + 1e-9) / 100;
}

export function fmtFeed(feed) {
  const r = roundFeed(feed);
  if (!Number.isFinite(r) || r <= 0) throw new Error(`Vorschub ungueltig: ${feed}`);
  return r >= 10 ? String(Math.round(r)) : r.toFixed(2);
}

export function fmtDuration(sec) {
  let s = Math.max(0, Math.round(sec));
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  if (d > 0) return `${d}d ${h}h ${m}m ${s}s`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export const safeText = v => String(v ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ');
