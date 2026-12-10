import { x2d3mfEntries, a1mini3mfEntries, shell3mfEntries, SHELL_3MF_KINDS } from './src/threemf.js';
import { writeZip, toBytes } from './src/zip.js';
import { pngRaw, pngFromRaw, renderPathView } from './src/png.js';
import { withThumbnails } from './src/gcode-thumbs.js';

const canDeflate = () => typeof CompressionStream !== 'undefined';

async function deflateRaw(bytes) {
  const cs = new CompressionStream('deflate-raw');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(cs));
  return new Uint8Array(await out.arrayBuffer());
}

async function packZip(entries) {
  const list = entries.map(e => ({ ...e, data: toBytes(e.data) }));
  if (!canDeflate()) return writeZip(list);
  const z = new Map(await Promise.all(list.filter(e => !e.store).map(async e => [e.data, await deflateRaw(e.data)])));
  return writeZip(list, { deflate: raw => z.get(raw) || raw });
}

async function png(segments, size) {
  const raw = pngRaw(size, size, renderPathView(segments, { size }));
  if (!canDeflate()) return pngFromRaw(size, size, raw);
  const z = await deflateRaw(raw);
  return pngFromRaw(size, size, raw, () => z);
}

const templates = {};

async function loadTemplate(kind) {
  if (!templates[kind]) {
    const res = await fetch(new URL(`${kind}_3mf.json`, import.meta.url));
    if (!res.ok) throw new Error(`Vorlage ${kind} nicht geladen (${res.status})`);
    const raw = await res.json();
    const t = {};
    for (const [n, v] of Object.entries(raw)) t[n] = v && v.b64 ? Uint8Array.from(atob(v.b64), c => c.charCodeAt(0)) : v;
    templates[kind] = t;
  }
  return templates[kind];
}

export async function makeFile(r, { kind = 'gcode', rightNozzle = null, color = null } = {}) {
  if (!r || !r.ok) throw new Error('keine fertige Bahn');
  if (r.gcode == null && r.finish) {
    const f = r.finish();
    if (!f.ok) throw new Error(f.errors.map(e => e.message).join(' | '));
    r = f;
  }
  if (kind === 'gcode') return new TextEncoder().encode(await withThumbnails(r.gcode, size => png(r.segments || [], size)));
  const tpl = await loadTemplate(kind);
  const [plate, small] = await Promise.all([png(r.segments, 512), png(r.segments, 128)]);
  const images = { plate, small, top: plate };
  if (SHELL_3MF_KINDS.includes(kind)) return packZip(shell3mfEntries({ gcode: r.gcode, stats: r.stats, template: tpl, images, color }));
  if (kind === 'a1mini' || kind === 'a1' || kind === 'a2l') return packZip(a1mini3mfEntries({ gcode: r.gcode, stats: r.stats, template: tpl, images, color }));
  return packZip(x2d3mfEntries({ gcode: r.gcode, stats: r.stats, template: tpl, images, otherNozzle: rightNozzle, color }));
}

export function zipPacked(entries) { return packZip(entries); }
