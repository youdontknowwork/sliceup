import { crc32 } from './zip.js';

function adler32(data) {
  let a = 1, b = 0;
  for (let i = 0; i < data.length; i++) { a = (a + data[i]) % 65521; b = (b + a) % 65521; }
  return ((b << 16) | a) >>> 0;
}

function zlibStored(raw) {
  const blocks = Math.max(1, Math.ceil(raw.length / 65535));
  const out = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  out[0] = 0x78; out[1] = 0x01;
  let p = 2;
  for (let i = 0; i < blocks; i++) {
    const part = raw.subarray(i * 65535, Math.min(raw.length, (i + 1) * 65535));
    out[p++] = i === blocks - 1 ? 1 : 0;
    out[p++] = part.length & 0xFF; out[p++] = part.length >> 8;
    out[p++] = ~part.length & 0xFF; out[p++] = (~part.length >> 8) & 0xFF;
    out.set(part, p); p += part.length;
  }
  new DataView(out.buffer).setUint32(p, adler32(raw));
  return out;
}

function zlibWrap(raw, deflate) {
  if (!deflate) return zlibStored(raw);
  const body = deflate(raw);
  const out = new Uint8Array(body.length + 6);
  out[0] = 0x78; out[1] = 0x9C;
  out.set(body, 2);
  new DataView(out.buffer).setUint32(body.length + 2, adler32(raw));
  return out;
}

function chunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

export function pngRaw(width, height, rgba) {
  const raw = new Uint8Array(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  return raw;
}

export function pngFromRaw(width, height, raw, deflate = null) {
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width); dv.setUint32(4, height);
  ihdr[8] = 8; ihdr[9] = 6;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', zlibWrap(raw, deflate)), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, a) => n + a.length, 0));
  let p = 0;
  for (const a of parts) { out.set(a, p); p += a.length; }
  return out;
}

export function encodePNG(width, height, rgba, { deflate = null } = {}) {
  return pngFromRaw(width, height, pngRaw(width, height, rgba), deflate);
}

export function renderPathView(segments, { size = 512, color = [40, 110, 230] } = {}) {
  const segs = segments.filter(s => s.type === 'extrude' && s.from);
  const n = segs.length;
  const ca = Math.cos(Math.PI / 4), sa = Math.sin(Math.PI / 4), se = Math.sin(Math.PI / 6), ce = Math.cos(Math.PI / 6);
  const U = new Float64Array(2 * n), V = new Float64Array(2 * n), Z = new Float64Array(n);
  let umin = Infinity, umax = -Infinity, vmin = Infinity, vmax = -Infinity, zmax = 0;
  for (let i = 0; i < n; i++) {
    const s = segs[i];
    Z[i] = s.from.z;
    for (let k = 0; k < 2; k++) {
      const p = k ? s : s.from;
      const u = p.x * ca - p.y * sa, v = (p.x * sa + p.y * ca) * se - p.z * ce;
      U[2 * i + k] = u; V[2 * i + k] = v;
      umin = Math.min(umin, u); umax = Math.max(umax, u); vmin = Math.min(vmin, v); vmax = Math.max(vmax, v);
      zmax = Math.max(zmax, p.z);
    }
  }
  const SS = 2, W = size * SS;
  const acc = new Float32Array(W * W * 4);
  if (n) {
    const span = Math.max(umax - umin, vmax - vmin, 1e-6);
    const sc = W * 0.72 / span, cu = (umax + umin) / 2, cv = (vmax + vmin) / 2;
    const r = Math.max(1.2, 1.6 * SS * size / 512), rr = r * r, half = r * 0.5;
    const zm = Math.max(zmax, 1e-6);
    const c0 = color[0], c1 = color[1], c2 = color[2];
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => Z[a] - Z[b] || a - b);
    for (const i of order) {
      const sh = 0.65 + 0.35 * Math.min(1, Z[i] / zm);
      const r0 = c0 * sh, g0 = c1 * sh, b0 = c2 * sh;
      const x0 = (U[2 * i] - cu) * sc + W / 2, y0 = (V[2 * i] - cv) * sc + W / 2;
      const x1 = (U[2 * i + 1] - cu) * sc + W / 2, y1 = (V[2 * i + 1] - cv) * sc + W / 2;
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / half));
      for (let k = 0; k <= steps; k++) {
        const x = x0 + (x1 - x0) * k / steps, y = y0 + (y1 - y0) * k / steps;
        const ya = Math.max(0, Math.floor(y - r)), yb = Math.min(W - 1, Math.ceil(y + r));
        const xa = Math.max(0, Math.floor(x - r)), xb = Math.min(W - 1, Math.ceil(x + r));
        for (let yy = ya; yy <= yb; yy++) {
          const dy2 = (yy - y) ** 2;
          for (let xx = xa; xx <= xb; xx++) {
            if ((xx - x) ** 2 + dy2 > rr) continue;
            const o = (yy * W + xx) * 4;
            acc[o] = r0; acc[o + 1] = g0; acc[o + 2] = b0; acc[o + 3] = 255;
          }
        }
      }
    }
  }
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) {
      const o = ((y * SS + dy) * W + x * SS + dx) * 4;
      const al = acc[o + 3];
      r += acc[o] * al; g += acc[o + 1] * al; b += acc[o + 2] * al; a += al;
    }
    const o = (y * size + x) * 4;
    if (a > 0) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; out[o + 3] = a / (SS * SS); }
  }
  return out;
}
