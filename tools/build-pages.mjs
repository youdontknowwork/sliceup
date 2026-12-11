import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { writeGuides } from './guides.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'out', 'web');
const SITE = process.env.SLICEUP_SITE || 'https://sliceup.xyz/';
const COUNTER = process.env.SLICEUP_GOATCOUNTER || '';
const DESC = 'Free non planar 3D printing slicer in your browser. Wave, sinus and vortex shapes as one continuous strand, G-code for Bambu Lab, Prusa and Klipper.';
const TITLE = 'sliceup · Non planar 3D printing slicer in your browser';
const PKG = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const REPO = 'https://github.com/youdontknowwork/sliceup';
const BRAND = 'https://luchslux.ch/';
const HOME = 'https://youdontknow.work/';
const LINKEDIN = 'https://www.linkedin.com/in/yvokaufmann/';
const IG_BRAND = 'https://www.instagram.com/luchs.lux/';
const IG_APP = 'https://www.instagram.com/sliceup.xyz/';
const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const file = join(OUT, 'index.html');
let html = readFileSync(file, 'utf8');
const ld = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebApplication',
      '@id': `${SITE}#app`,
      name: 'sliceup',
      url: SITE,
      description: DESC,
      image: `${SITE}preview.jpg`,
      applicationCategory: 'DesignApplication',
      applicationSubCategory: '3D printing slicer',
      operatingSystem: 'Any, runs in the web browser',
      browserRequirements: 'Requires JavaScript and WebGL',
      softwareVersion: PKG.version,
      inLanguage: ['en', 'de'],
      isAccessibleForFree: true,
      license: 'https://www.gnu.org/licenses/agpl-3.0.html',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'CHF' },
      keywords: 'non planar 3D printing, non planar slicer, nonplanar, G-code generator, vase mode, wave, sinus, vortex, Bambu Lab, Prusa, Klipper',
      featureList: ['Non planar wave, sinus and vortex walls', 'One continuous strand without flat layers', 'G-code and .gcode.3mf for Bambu Lab printers', 'Prusa and Klipper output', 'Runs offline in the browser, nothing is uploaded'],
      sameAs: [REPO, IG_APP],
      author: { '@id': `${HOME}#person` },
      publisher: { '@id': `${BRAND}#brand` }
    },
    {
      '@type': 'SoftwareSourceCode',
      name: 'sliceup source code',
      codeRepository: REPO,
      programmingLanguage: 'JavaScript',
      license: 'https://www.gnu.org/licenses/agpl-3.0.html',
      targetProduct: { '@id': `${SITE}#app` },
      author: { '@id': `${HOME}#person` }
    },
    {
      '@type': 'Person',
      '@id': `${HOME}#person`,
      name: 'Yvo Kaufmann',
      url: HOME,
      address: { '@type': 'PostalAddress', addressLocality: 'Zürich', addressCountry: 'CH' },
      sameAs: [HOME, LINKEDIN, BRAND, 'https://github.com/youdontknowwork']
    },
    {
      '@type': 'Organization',
      '@id': `${BRAND}#brand`,
      name: 'luchs.lux',
      url: BRAND,
      logo: `${SITE}icon-512.png`,
      founder: { '@id': `${HOME}#person` },
      sameAs: [BRAND, IG_BRAND]
    }
  ]
};
const head = [
  `<meta name="description" content="${esc(DESC)}">`,
  '<meta name="robots" content="index, follow, max-image-preview:large">',
  '<meta name="author" content="Yvo Kaufmann, luchs.lux">',
  '<meta name="application-name" content="sliceup">',
  '<meta property="og:type" content="website">',
  '<meta property="og:site_name" content="sliceup">',
  `<meta property="og:title" content="${esc(TITLE)}">`,
  `<meta property="og:description" content="${esc(DESC)}">`,
  '<meta property="og:locale" content="en_US">',
  '<meta property="og:locale:alternate" content="de_CH">',
  SITE ? `<meta property="og:url" content="${SITE}">` : '',
  SITE ? `<meta property="og:image" content="${SITE}preview.jpg">` : '',
  SITE ? '<meta property="og:image:width" content="1200">' : '',
  SITE ? '<meta property="og:image:height" content="750">' : '',
  SITE ? '<meta property="og:image:alt" content="Non planar wave toolpath of a lamp shade in sliceup">' : '',
  SITE ? `<link rel="canonical" href="${SITE}">` : '',
  '<meta name="twitter:card" content="summary_large_image">',
  `<meta name="twitter:title" content="${esc(TITLE)}">`,
  `<meta name="twitter:description" content="${esc(DESC)}">`,
  SITE ? `<meta name="twitter:image" content="${SITE}preview.jpg">` : '',
  '<link rel="icon" href="logo.png">',
  '<link rel="apple-touch-icon" href="icon-512.png">',
  `<link rel="author" href="${HOME}">`,
  `<link rel="me" href="${BRAND}">`,
  `<link rel="me" href="${HOME}">`,
  `<link rel="me" href="${REPO}">`,
  `<link rel="me" href="${LINKEDIN}">`,
  `<link rel="me" href="${IG_BRAND}">`,
  `<link rel="me" href="${IG_APP}">`,
  SITE ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''
].filter(Boolean).join('\n');
const noscript = [
  '<noscript><main class="seo">',
  '<h1>sliceup: non planar 3D printing slicer</h1>',
  `<p>${esc(DESC)}</p>`,
  '<p>sliceup needs JavaScript and WebGL. It turns shapes into one continuous non planar strand: wave, sinus and vortex walls, lamp shades, vases and lamp parts, with G-code checked before export.</p>',
  '<p><a href="/non-planar-3d-printing/">Non planar 3D printing guide</a> · <a href="/de/non-planar-3d-druck/" hreflang="de">Non planar 3D Druck</a></p>',
  `<p><a href="${REPO}">Source code on GitHub (AGPL 3.0)</a> · <a href="sliceup_offline.html">Offline version</a> · <a href="${IG_APP}">Instagram</a></p>`,
  `<p>Made in Zürich by <a href="${BRAND}">luchs.lux</a> · <a href="${HOME}">youdontknow.work</a> · <a href="${IG_BRAND}">Instagram luchs.lux</a> · <a href="${LINKEDIN}">LinkedIn</a></p>`,
  '</main></noscript>'
].join('\n');
html = html.replace(/(<meta charset="utf-8">\n?)/, `$1${head}\n`).replace(/<title>[^<]*<\/title>/, `<title>${esc(TITLE)}</title>`);
const GUIDE_EN = `${SITE}non-planar-3d-printing/`;
const GUIDE_DE = `${SITE}de/non-planar-3d-druck/`;
html = html.replace('</body>', `<nav aria-label="Guides" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap"><a href="/non-planar-3d-printing/">Non planar 3D printing guide</a> <a href="/de/non-planar-3d-druck/" hreflang="de">Non planar 3D Druck Anleitung</a></nav>\n</body>`);
html += `${noscript}\n`;
if (COUNTER) html += `<script data-goatcounter="https://${COUNTER}.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>\n`;
writeFileSync(file, html);
copyFileSync(join(ROOT, 'logo', 'sliceup_logo_128.png'), join(OUT, 'logo.png'));
copyFileSync(join(ROOT, 'logo', 'sliceup_logo_512.png'), join(OUT, 'icon-512.png'));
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
  writeFileSync(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${SITE}</loc><lastmod>${new Date().toISOString().slice(0, 10)}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url><url><loc>${GUIDE_EN}</loc><lastmod>${new Date().toISOString().slice(0, 10)}</lastmod><priority>0.9</priority></url><url><loc>${GUIDE_DE}</loc><lastmod>${new Date().toISOString().slice(0, 10)}</lastmod><priority>0.8</priority></url></urlset>\n`);
}
if (SITE) writeGuides({ OUT, SITE, TITLE, ld, GUIDE_EN, GUIDE_DE });
mkdirSync(join(OUT, '.well-known'), { recursive: true });
writeFileSync(join(OUT, '.well-known', 'security.txt'), [
  'Contact: https://github.com/youdontknowwork/sliceup/security/advisories/new',
  `Expires: ${new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10)}T00:00:00Z`,
  'Preferred-Languages: en, de',
  SITE ? `Canonical: ${SITE}.well-known/security.txt` : '',
  ''
].filter((l, i, a) => l || i === a.length - 1).join('\n'));
writeFileSync(join(OUT, '404.html'), [
  '<!doctype html>',
  '<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
  '<meta name="robots" content="noindex"><title>404 · sliceup</title>',
  '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;background:#111;color:#eee;text-align:center}a{color:#7fb2ff}p{margin:.4em 0}</style>',
  '</head><body><main><img src="/logo.png" alt="sliceup" width="64" height="64"><h1>404</h1>',
  '<p>This page does not exist.</p><p lang="de">Diese Seite gibt es nicht.</p>',
  '<p><a href="/">sliceup.xyz</a></p></main></body></html>',
  ''
].join('\n'));
console.log('Seite fertig:', OUT);
