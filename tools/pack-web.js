import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { X2D_3MF_TEMPLATE_FILES, A1MINI_3MF_TEMPLATE_FILES } from '../src/threemf.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
for (const [name, files] of [['x2d_3mf', X2D_3MF_TEMPLATE_FILES], ['a1mini_3mf', A1MINI_3MF_TEMPLATE_FILES]]) {
  const out = {};
  for (const n of files) {
    const buf = readFileSync(join(ROOT, 'vorlagen', name, n));
    out[n] = n.endsWith('.png') ? { b64: buf.toString('base64') } : buf.toString('utf8');
  }
  writeFileSync(join(ROOT, 'web', `${name}.json`), JSON.stringify(out));
  console.log(`web/${name}.json: ${Object.keys(out).length} Dateien`);
}
