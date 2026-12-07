import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'out', 'web');
const SITE = process.env.SLICEUP_SITE || 'https://sliceup.xyz/';
const COUNTER = process.env.SLICEUP_GOATCOUNTER || '';
const DESC = 'Non planar 3D printing in your browser. One continuous strand, no flat layers. Free and open source.';

const file = join(OUT, 'index.html');
let html = readFileSync(file, 'utf8');
const head = [
  '<!DOCTYPE html>',
  '<html lang="en">',
  `<meta name="description" content="${DESC}">`,
  '<meta property="og:title" content="sliceup">',
  `<meta property="og:description" content="${DESC}">`,
  SITE ? `<meta property="og:url" content="${SITE}">` : '',
  SITE ? `<meta property="og:image" content="${SITE}preview.jpg">` : '',
  '<meta name="twitter:card" content="summary_large_image">',
  '<link rel="icon" href="logo.png">'
].filter(Boolean).join('\n');
html = `${head}\n${html}\n`;
if (COUNTER) html += `<script data-goatcounter="https://${COUNTER}.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>\n`;
writeFileSync(file, html);
copyFileSync(join(ROOT, 'logo', 'sliceup_logo_128.png'), join(OUT, 'logo.png'));
copyFileSync(join(ROOT, 'docs', 'images', 'toolpath.jpg'), join(OUT, 'preview.jpg'));
copyFileSync(join(ROOT, 'sliceup_offline.html'), join(OUT, 'sliceup_offline.html'));
writeFileSync(join(OUT, '.nojekyll'), '');
console.log('Seite fertig:', OUT);
