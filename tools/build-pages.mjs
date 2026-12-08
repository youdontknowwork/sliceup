import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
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
  `<meta name="description" content="${DESC}">`,
  '<meta property="og:type" content="website">',
  '<meta property="og:title" content="sliceup">',
  `<meta property="og:description" content="${DESC}">`,
  '<meta property="og:locale" content="en_US">',
  '<meta property="og:locale:alternate" content="de_CH">',
  SITE ? `<meta property="og:url" content="${SITE}">` : '',
  SITE ? `<meta property="og:image" content="${SITE}preview.jpg">` : '',
  SITE ? `<link rel="canonical" href="${SITE}">` : '',
  '<meta name="twitter:card" content="summary_large_image">',
  '<link rel="icon" href="logo.png">'
].filter(Boolean).join('\n');
html = html.replace(/(<meta charset="utf-8">\n?)/, `$1${head}\n`);
if (COUNTER) html += `<script data-goatcounter="https://${COUNTER}.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>\n`;
writeFileSync(file, html);
copyFileSync(join(ROOT, 'logo', 'sliceup_logo_128.png'), join(OUT, 'logo.png'));
copyFileSync(join(ROOT, 'docs', 'images', 'toolpath.jpg'), join(OUT, 'preview.jpg'));
copyFileSync(join(ROOT, 'sliceup_offline.html'), join(OUT, 'sliceup_offline.html'));
copyFileSync(join(ROOT, 'node_modules', 'three', 'LICENSE'), join(OUT, 'three-license.txt'));
const CSP = [
  "default-src 'self'",
  `script-src 'self' https://static.cloudflareinsights.com${COUNTER ? ' https://gc.zgo.at' : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  `connect-src 'self' https://cloudflareinsights.com${COUNTER ? ` https://${COUNTER}.goatcounter.com` : ''}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests'
].join('; ');
const CSP_HEADER = process.env.SLICEUP_CSP_ENFORCE ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only';
writeFileSync(join(OUT, '_headers'), [
  '/*',
  `  ${CSP_HEADER}: ${CSP}`,
  '  Strict-Transport-Security: max-age=31536000',
  '  X-Content-Type-Options: nosniff',
  '  X-Frame-Options: DENY',
  '  Referrer-Policy: strict-origin-when-cross-origin',
  '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  ''
].join('\n'));
if (SITE) {
  writeFileSync(join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`);
  writeFileSync(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${SITE}</loc></url></urlset>\n`);
}
mkdirSync(join(OUT, '.well-known'), { recursive: true });
writeFileSync(join(OUT, '.well-known', 'security.txt'), [
  'Contact: https://github.com/youdontknowwork/sliceup/security/advisories/new',
  `Expires: ${new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10)}T00:00:00Z`,
  'Preferred-Languages: en, de',
  SITE ? `Canonical: ${SITE}.well-known/security.txt` : '',
  ''
].filter((l, i, a) => l || i === a.length - 1).join('\n'));
console.log('Seite fertig:', OUT);
