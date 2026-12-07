const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

const enc = new TextEncoder();
export const toBytes = d => (typeof d === 'string' ? enc.encode(d) : d);

function dosTime(date) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, day };
}

export function writeZip(entries, { deflate = null, date = new Date() } = {}) {
  const { time, day } = dosTime(date);
  const locals = [], centrals = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const raw = toBytes(e.data);
    const crc = crc32(raw);
    let body = raw, method = 0;
    if (deflate && !e.store) {
      const z = deflate(raw);
      if (z.length < raw.length) { body = z; method = 8; }
    }
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0, true);
    lh.setUint16(8, method, true);
    lh.setUint16(10, time, true);
    lh.setUint16(12, day, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, body.length, true);
    lh.setUint32(22, raw.length, true);
    lh.setUint16(26, name.length, true);
    lh.setUint16(28, 0, true);
    locals.push(new Uint8Array(lh.buffer), name, body);

    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint16(8, 0, true);
    ch.setUint16(10, method, true);
    ch.setUint16(12, time, true);
    ch.setUint16(14, day, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, body.length, true);
    ch.setUint32(24, raw.length, true);
    ch.setUint16(28, name.length, true);
    ch.setUint32(42, offset, true);
    centrals.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + body.length;
  }
  const cdSize = centrals.reduce((n, a) => n + a.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const parts = [...locals, ...centrals, new Uint8Array(end.buffer)];
  const out = new Uint8Array(parts.reduce((n, a) => n + a.length, 0));
  let p = 0;
  for (const a of parts) { out.set(a, p); p += a.length; }
  return out;
}

export const ZIP_MAX_ENTRY = 256 * 1024 * 1024;

export function readZip(bytes, { maxEntry = ZIP_MAX_ENTRY } = {}) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Keine gueltige ZIP/3MF Datei');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const inside = (at, len) => at >= 0 && len >= 0 && at + len <= u8.length;
  const dec = new TextDecoder();
  const entries = [];
  for (let k = 0; k < count; k++) {
    if (!inside(p, 46) || dv.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP Verzeichnis beschaedigt');
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), size = dv.getUint32(p + 24, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);
    if (!inside(p + 46, nl)) throw new Error('ZIP Verzeichnis beschaedigt');
    entries.push({ name: dec.decode(u8.subarray(p + 46, p + 46 + nl)), method, csize, size, off });
    p += 46 + nl + xl + cl;
  }
  async function read(entry) {
    if (!inside(entry.off, 30)) throw new Error(`ZIP Eintrag ${entry.name} beschaedigt`);
    const lnl = dv.getUint16(entry.off + 26, true), lxl = dv.getUint16(entry.off + 28, true);
    const at = entry.off + 30 + lnl + lxl;
    if (!inside(at, entry.csize)) throw new Error(`ZIP Eintrag ${entry.name} beschaedigt`);
    const data = u8.subarray(at, at + entry.csize);
    if (entry.method === 0) return data;
    if (entry.method !== 8) throw new Error(`ZIP Kompression ${entry.method} nicht unterstuetzt`);
    if (entry.size > maxEntry) throw new Error(`ZIP Eintrag ${entry.name} ist entpackt zu gross`);
    const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const parts = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxEntry) { await reader.cancel(); throw new Error(`ZIP Eintrag ${entry.name} ist entpackt zu gross`); }
      parts.push(value);
    }
    const out = new Uint8Array(size);
    let k = 0;
    for (const part of parts) { out.set(part, k); k += part.byteLength; }
    return out;
  }
  return { entries, read };
}
