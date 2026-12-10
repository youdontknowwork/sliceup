import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEPS = process.env.ESBUILD_DIR ? resolve(process.env.ESBUILD_DIR) : ROOT;
const require = createRequire(join(DEPS, 'package.json'));
const esbuild = require('esbuild');
const PRINTERS = ['A1', 'A1MINI', 'BAMBU_X2D', 'BAMBU_X2DR', 'BAMBU_A2L', 'P1S', 'BAMBU_P2S', 'BAMBU_X1C', 'H2S', 'BAMBU_H2D', 'BAMBU_H2C', 'RATRIG_VC4_500', 'SNAPMAKER_U1'];
const WEB = join(ROOT, 'web'), OUT = join(ROOT, 'out', 'web');
const CLASSIC = ['boot.js', 'splash.js'];

function profileJson(key) {
  const p = JSON.parse(readFileSync(join(ROOT, 'druckerprofile', `${key}.json`), 'utf8'));
  delete p.hinweis;
  if (key === 'BAMBU_X2D') {
    for (const [mat, nozzle] of [['ASA', '0.8']]) {
      if ((p.gcode[nozzle] || {})[mat]) continue;
      const v = JSON.parse(readFileSync(join(ROOT, 'vorlagen', `x2d_${mat.toLowerCase()}`, `x2d_${nozzle}_${mat.toLowerCase()}.json`), 'utf8'));
      if (!p.materialien.includes(mat)) p.materialien = [...p.materialien, mat];
      p.gcode[nozzle][mat] = { quelle: v.quelle, start: v.start, end: v.end };
      p.config_block.bloecke[`${nozzle} ${mat}`] = v.config;
    }
  }
  return JSON.stringify(p);
}
function cleanHtml(html) {
  return '<!DOCTYPE html>\n<html lang="de">\n' + html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<style>([\s\S]*?)<\/style>/g, (m, css) => `<style>${css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s*\n+/g, '\n')}</style>`)
    .replace(/<script>([\s\S]*?)<\/script>/g, (m, js) => `<script>${esbuild.transformSync(js, { minify: true, legalComments: 'none' }).code.trim()}</script>`)
    .replace(/\n\s*\n+/g, '\n');
}
const srcPlugin = { name: 'src', setup(b) { b.onResolve({ filter: /^\.\/src\// }, a => (dirname(a.importer) === WEB ? { path: join(ROOT, a.path) } : undefined)); } };
const common = { bundle: true, minify: true, legalComments: 'none', charset: 'utf8', logLevel: 'warning', loader: { '.md': 'text' }, plugins: [srcPlugin] };

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'druckerprofile'), { recursive: true });
await esbuild.build({ ...common, entryPoints: [join(WEB, 'app.js')], outfile: join(OUT, 'app.js'), format: 'esm', nodePaths: [join(DEPS, 'node_modules')] });
for (const f of CLASSIC) writeFileSync(join(OUT, f), esbuild.transformSync(readFileSync(join(WEB, f), 'utf8'), { minify: true, legalComments: 'none' }).code);
await esbuild.build({ ...common, entryPoints: [join(WEB, 'gen-worker.js')], outfile: join(OUT, 'gen-worker.js'), format: 'esm' });
writeFileSync(join(OUT, 'index.html'), cleanHtml(readFileSync(join(WEB, 'index.html'), 'utf8')));
for (const f of readdirSync(WEB)) if (f.endsWith('.json')) writeFileSync(join(OUT, f), JSON.stringify(JSON.parse(readFileSync(join(WEB, f), 'utf8'))));
for (const k of PRINTERS) writeFileSync(join(OUT, 'druckerprofile', `${k}.json`), profileJson(k));

const tmp = join(ROOT, 'out', 'offline-tmp');
rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });
const files = {};
for (const f of readdirSync(WEB)) if (f.endsWith('.json')) files[f] = JSON.parse(readFileSync(join(WEB, f), 'utf8'));
for (const k of PRINTERS) files[`druckerprofile/${k}.json`] = JSON.parse(profileJson(k));
writeFileSync(join(tmp, 'entry.js'), `const F = ${JSON.stringify(files)};
const of = window.fetch ? window.fetch.bind(window) : null;
window.fetch = (u, o) => { const s = String(u); for (const k of Object.keys(F)) if (s.endsWith(k)) return Promise.resolve(new Response(JSON.stringify(F[k]), { headers: { 'Content-Type': 'application/json' } })); return of(u, o); };
window.Worker = undefined;
await import(${JSON.stringify(join(WEB, 'app.js'))});
`);
const res = await esbuild.build({
  ...common, entryPoints: [join(tmp, 'entry.js')], write: false, format: 'esm',
  define: { 'import.meta.url': 'document.baseURI' }, nodePaths: [join(DEPS, 'node_modules')]
});
const bundle = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
let html = cleanHtml(readFileSync(join(WEB, 'index.html'), 'utf8'));
for (const f of CLASSIC) html = html.replace(`<script src="${f}"></script>`, () => `<script>${esbuild.transformSync(readFileSync(join(WEB, f), 'utf8'), { minify: true, legalComments: 'none' }).code.trim()}</script>`);
html = html.replace('<script type="module" src="app.js"></script>', () => `<script type="module">${bundle}</script>`);
writeFileSync(join(ROOT, 'sliceup_offline.html'), html);
rmSync(tmp, { recursive: true, force: true });
console.log('gebaut: out/web und sliceup_offline.html');
