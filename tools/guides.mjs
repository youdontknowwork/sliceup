import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const EN = {
  lang: 'en',
  title: 'Non planar 3D printing: how it works and a free non planar slicer',
  desc: 'What non planar 3D printing is, why it makes stronger and better looking parts, and how to create non planar G-code for Bambu Lab, Prusa and Klipper printers with the free sliceup slicer.',
  h1: 'Non planar 3D printing',
  lead: 'Non planar 3D printing means the nozzle does not stay on flat layers. It moves up and down while it prints, so walls follow waves, sinus curves or vortex shapes as one continuous strand. sliceup is a free non planar slicer that runs in your browser.',
  cta: 'Open the non planar slicer',
  ctaHref: '/',
  sections: [
    ['What is non planar 3D printing?', ['A normal slicer cuts a model into flat horizontal layers. A non planar slicer lets the Z height change along the toolpath. The nozzle follows a curved surface instead of a flat plane, which removes the visible stair steps and lets lines cross each other in three dimensions.', 'The result is a surface with a woven, wavy or rippled texture that cannot be made with flat layers. Lamp shades, vases, decorative shells and textured walls are typical uses.']],
    ['Why print non planar?', ['Looks: wave, sinus and vortex walls scatter light and give lamps a soft, structured glow. Strength: a continuous strand without layer seams can be stiffer against bending in the direction of the strand. Speed: one unbroken line needs no travel moves and no seam.']],
    ['How to create non planar G-code', ['Open sliceup, choose a shape, set height, diameter, wall pattern and amplitude, then pick your printer, nozzle and material. sliceup calculates the toolpath, checks the G-code for collisions and unsafe moves, and exports a ready to print file.', 'For Bambu Lab printers sliceup writes a .gcode.3mf that opens directly in Bambu Studio or on the printer. For Prusa and Klipper printers it writes plain G-code. Everything is calculated in your browser, nothing is uploaded.']],
    ['Which printers and nozzles work?', ['Non planar printing works best with a larger nozzle of 0.6 or 0.8 mm and a tilted or low profile hotend, so the nozzle does not hit the printed part. sliceup has profiles for Bambu Lab X1C, P1S, A1, A1 mini, P2S, H2D, H2S, H2C, A2L and X2D, Prusa MK3S, MK4, Mini and Core One, Creality K1 and K2, Elegoo, Anycubic, Snapmaker and Klipper machines such as the RatRig V-Core.']],
    ['Tips for good results', ['Start with a small test shape in PLA or PETG. Keep the wave amplitude lower than the nozzle can clear, print slowly on steep slopes, and use good cooling. A wider nozzle gives smoother waves with fewer artifacts. The built in G-code check warns about slopes that are too steep for your hotend.']]
  ],
  faqTitle: 'Frequently asked questions',
  faq: [
    ['Is there a free non planar slicer?', 'Yes. sliceup is a free non planar slicer under the AGPL 3.0 licence. It runs in the browser and also as an offline file.'],
    ['Do I need a special printer for non planar printing?', 'No. A normal 3 axis printer such as a Bambu Lab, Prusa or Klipper machine works. A larger nozzle and a hotend with good clearance help.'],
    ['Does sliceup upload my models?', 'No. Shapes, preview and G-code are calculated locally in your browser.'],
    ['Can I use the G-code on a Bambu Lab printer?', 'Yes. sliceup exports a .gcode.3mf for Bambu Lab printers, and plain G-code for Prusa and Klipper.']
  ],
  other: ['/de/non-planar-3d-druck/', 'Deutsch: Non planar 3D Druck'],
  foot: 'Made in Zürich by luchs.lux'
};

const DE = {
  lang: 'de',
  title: 'Non planar 3D Druck: so funktioniert es, mit kostenlosem Slicer',
  desc: 'Was non planarer 3D Druck ist, warum er stabilere und schönere Teile ergibt und wie du mit dem kostenlosen sliceup Slicer non planaren G-Code für Bambu Lab, Prusa und Klipper erzeugst.',
  h1: 'Non planarer 3D Druck',
  lead: 'Beim non planaren 3D Druck bleibt die Düse nicht auf flachen Ebenen. Sie fährt beim Drucken auf und ab, damit Wände als durchgehender Strang Wellen, Sinuskurven oder Wirbelformen folgen. sliceup ist ein kostenloser non planar Slicer, der im Browser läuft.',
  cta: 'Non planar Slicer öffnen',
  ctaHref: '/',
  sections: [
    ['Was ist non planarer 3D Druck?', ['Ein normaler Slicer schneidet ein Modell in flache, waagrechte Schichten. Ein non planar Slicer lässt die Z Höhe entlang des Werkzeugwegs variieren. Die Düse folgt einer gekrümmten Fläche statt einer Ebene, dadurch verschwinden die sichtbaren Treppenstufen und Linien können sich im Raum kreuzen.', 'Das Ergebnis ist eine gewebte, wellige oder gerippte Oberfläche, die mit flachen Schichten nicht möglich ist. Typisch sind Lampenschirme, Vasen, dekorative Schalen und strukturierte Wände.']],
    ['Warum non planar drucken?', ['Optik: Wellen, Sinus und Wirbelwände streuen das Licht und geben Lampen ein weiches, strukturiertes Leuchten. Stabilität: Ein durchgehender Strang ohne Schichtnähte kann in Richtung des Strangs steifer sein. Tempo: Eine ununterbrochene Linie braucht keine Leerfahrten und keine Naht.']],
    ['So erzeugst du non planaren G-Code', ['Öffne sliceup, wähle eine Form, stelle Höhe, Durchmesser, Wandmuster und Amplitude ein und wähle Drucker, Düse und Material. sliceup rechnet den Werkzeugweg, prüft den G-Code auf Kollisionen und unsichere Bewegungen und exportiert eine druckfertige Datei.', 'Für Bambu Lab Drucker schreibt sliceup eine .gcode.3mf, die direkt in Bambu Studio oder auf dem Drucker öffnet. Für Prusa und Klipper entsteht normaler G-Code. Alles wird im Browser gerechnet, es wird nichts hochgeladen.']],
    ['Welche Drucker und Düsen eignen sich?', ['Non planar drucken klappt am besten mit einer grösseren Düse von 0,6 oder 0,8 mm und einem Hotend mit viel Freiraum, damit die Düse das gedruckte Teil nicht berührt. sliceup hat Profile für Bambu Lab X1C, P1S, A1, A1 mini, P2S, H2D, H2S, H2C, A2L und X2D, Prusa MK3S, MK4, Mini und Core One, Creality K1 und K2, Elegoo, Anycubic, Snapmaker und Klipper Maschinen wie den RatRig V-Core.']],
    ['Tipps für gute Ergebnisse', ['Beginne mit einer kleinen Testform in PLA oder PETG. Halte die Wellenamplitude kleiner als der Freiraum der Düse, drucke steile Flanken langsam und kühle gut. Eine breitere Düse ergibt glattere Wellen. Die eingebaute G-Code Prüfung warnt vor Neigungen, die für dein Hotend zu steil sind.']]
  ],
  faqTitle: 'Häufige Fragen',
  faq: [
    ['Gibt es einen kostenlosen non planar Slicer?', 'Ja. sliceup ist ein kostenloser non planar Slicer unter der AGPL 3.0. Er läuft im Browser und als Offline Datei.'],
    ['Brauche ich für non planar Druck einen speziellen Drucker?', 'Nein. Ein normaler 3 Achsen Drucker wie Bambu Lab, Prusa oder Klipper genügt. Eine grössere Düse und ein Hotend mit Freiraum helfen.'],
    ['Lädt sliceup meine Modelle hoch?', 'Nein. Formen, Vorschau und G-Code werden lokal in deinem Browser gerechnet.'],
    ['Läuft der G-Code auf einem Bambu Lab Drucker?', 'Ja. sliceup exportiert eine .gcode.3mf für Bambu Lab und normalen G-Code für Prusa und Klipper.']
  ],
  other: ['/non-planar-3d-printing/', 'English: Non planar 3D printing'],
  foot: 'Gemacht in Zürich von luchs.lux'
};

function page(c, url, otherUrl, site, ld) {
  const graph = [
    { '@type': 'WebPage', '@id': `${url}#page`, url, name: c.title, description: c.desc, inLanguage: c.lang, isPartOf: { '@id': `${site}#app` }, about: { '@id': `${site}#app` } },
    { '@type': 'FAQPage', mainEntity: c.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'sliceup', item: site }, { '@type': 'ListItem', position: 2, name: c.h1, item: url }] }
  ];
  const app = ld['@graph'];
  const full = { '@context': 'https://schema.org', '@graph': [...graph, ...app] };
  const en = c.lang === 'en';
  const hrefEn = en ? url : otherUrl, hrefDe = en ? otherUrl : url;
  return [
    '<!doctype html>',
    `<html lang="${c.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">`,
    `<title>${esc(c.title)}</title>`,
    `<meta name="description" content="${esc(c.desc)}">`,
    '<meta name="robots" content="index, follow, max-image-preview:large">',
    `<link rel="canonical" href="${url}">`,
    `<link rel="alternate" hreflang="en" href="${hrefEn}">`,
    `<link rel="alternate" hreflang="de" href="${hrefDe}">`,
    `<link rel="alternate" hreflang="x-default" href="${hrefEn}">`,
    `<meta property="og:type" content="article"><meta property="og:title" content="${esc(c.title)}"><meta property="og:description" content="${esc(c.desc)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${site}preview.jpg">`,
    '<meta name="twitter:card" content="summary_large_image">',
    '<link rel="icon" href="/logo.png">',
    `<script type="application/ld+json">${JSON.stringify(full).replace(/</g, '\\u003c')}</script>`,
    '<style>:root{color-scheme:dark light}body{margin:0;font:17px/1.65 system-ui,sans-serif;background:#111;color:#e8e8e8}main{max-width:46rem;margin:0 auto;padding:2.5rem 1.2rem 4rem}h1{font-size:2.2rem;line-height:1.2}h2{margin-top:2.2rem}a{color:#7fb2ff}.cta{display:inline-block;margin:.6rem 0 1rem;padding:.7rem 1.2rem;border-radius:.6rem;background:#7fb2ff;color:#111;font-weight:600;text-decoration:none}img{max-width:100%;height:auto;border-radius:.6rem}footer{margin-top:3rem;font-size:.9rem;opacity:.75}@media(prefers-color-scheme:light){body{background:#fff;color:#1a1a1a}a{color:#0b57d0}.cta{background:#0b57d0;color:#fff}}</style>',
    '</head><body><main>',
    `<nav><a href="/">sliceup</a> · <a href="${c.other[0]}" hreflang="${en ? 'de' : 'en'}">${esc(c.other[1])}</a></nav>`,
    `<h1>${esc(c.h1)}</h1>`,
    `<p>${esc(c.lead)}</p>`,
    `<p><a class="cta" href="${c.ctaHref}">${esc(c.cta)}</a></p>`,
    `<img src="/preview.jpg" width="1200" height="750" alt="${en ? 'Non planar wave toolpath of a lamp shade in sliceup' : 'Non planarer Wellen Werkzeugweg eines Lampenschirms in sliceup'}">`,
    ...c.sections.flatMap(([h, ps]) => [`<h2>${esc(h)}</h2>`, ...ps.map(p => `<p>${esc(p)}</p>`)]),
    `<h2>${esc(c.faqTitle)}</h2>`,
    ...c.faq.flatMap(([q, a]) => [`<h3>${esc(q)}</h3>`, `<p>${esc(a)}</p>`]),
    `<p><a class="cta" href="${c.ctaHref}">${esc(c.cta)}</a></p>`,
    `<footer>${esc(c.foot)} · <a href="https://luchslux.ch/">luchs.lux</a> · <a href="https://github.com/youdontknowwork/sliceup">GitHub</a></footer>`,
    '</main></body></html>',
    ''
  ].join('\n');
}

export function writeGuides({ OUT, SITE, ld, GUIDE_EN, GUIDE_DE }) {
  mkdirSync(join(OUT, 'non-planar-3d-printing'), { recursive: true });
  mkdirSync(join(OUT, 'de', 'non-planar-3d-druck'), { recursive: true });
  writeFileSync(join(OUT, 'non-planar-3d-printing', 'index.html'), page(EN, GUIDE_EN, GUIDE_DE, SITE, ld));
  writeFileSync(join(OUT, 'de', 'non-planar-3d-druck', 'index.html'), page(DE, GUIDE_DE, GUIDE_EN, SITE, ld));
}
