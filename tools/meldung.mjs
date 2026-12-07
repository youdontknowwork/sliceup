import { inflateRawSync } from 'node:zlib';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function unpackReport(code) {
  const m = [...String(code).replace(/\s+/g, '').matchAll(/SU([jz])\.([A-Za-z0-9_-]+)\./g)].pop();
  if (!m) throw new Error('kein Formcode gefunden');
  const raw = Buffer.from(m[2].replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  return JSON.parse((m[1] === 'z' ? inflateRawSync(raw) : raw).toString('utf8'));
}

export function reportToForm(rep, date = new Date().toISOString().slice(0, 10)) {
  return { sliceup: 'formen', version: 1, formen: [{ name: rep.design.name || 'Meldung', date, design: rep.design }] };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [src, out] = process.argv.slice(2);
  if (!src) { console.error('node tools/meldung.mjs <code oder datei mit mailtext> [ziel.form.json]'); process.exit(1); }
  let text = src;
  try { text = readFileSync(src, 'utf8'); } catch { }
  const rep = unpackReport(text);
  console.log(JSON.stringify({ app: rep.app, printer: rep.printer, nozzle: rep.nozzle, material: rep.material, plate: rep.plate, detection: rep.detection, mode: rep.design.mode, name: rep.design.name }));
  if (out) { writeFileSync(out, JSON.stringify(reportToForm(rep))); console.log(out); }
}
