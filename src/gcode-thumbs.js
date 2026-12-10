import { THUMB_MARK } from './writer-klipper.js';

function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function withThumbnails(gcode, makePng) {
  const at = gcode.indexOf(THUMB_MARK);
  if (at < 0) return gcode;
  const end = gcode.indexOf('\n', at);
  const sizes = gcode.slice(at + THUMB_MARK.length, end < 0 ? undefined : end).split(',').map(Number).filter(n => n >= 16 && n <= 600);
  const blocks = [];
  for (const size of sizes) {
    const data = b64(await makePng(size));
    const rows = data.match(/.{1,78}/g) || [];
    blocks.push(['; THUMBNAIL_BLOCK_START', '', ';', `; thumbnail begin ${size}x${size} ${data.length}`, ...rows.map(r => '; ' + r), '; thumbnail end', '; THUMBNAIL_BLOCK_END'].join('\n'));
  }
  return gcode.slice(0, at) + blocks.join('\n\n') + (end < 0 ? '' : gcode.slice(end));
}
