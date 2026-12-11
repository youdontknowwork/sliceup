import { tr, onLang } from './i18n.js';

const SECTIONS = [
  ['Über sliceup', ['sliceup ist ein freies Werkzeug für non planaren 3D Druck. Der Quelltext steht unter der AGPL 3.0 auf GitHub.']],
  ['Von luchs.lux', ['sliceup kommt von luchs.lux in Zürich, wo auch die Lampe Filo entsteht.']],
  ['Impressum und Kontakt', ['Betreiber und verantwortlich für diese Seite:', 'Yvo Kaufmann, Zürich, Schweiz', 'E-Mail: prints@sliceup.xyz']],
  ['Was auf deinem Gerät bleibt', ['Formen, G-Code und Vorschau werden in deinem Browser gerechnet. Nichts davon wird hochgeladen. Im lokalen Speicher des Browsers (localStorage) merkt sich die Seite Thema, Sprache, Drucker, Düse, Material und deine Formen. Du kannst das jederzeit in den Browsereinstellungen löschen. Es gibt kein Konto und keine Cookies.']],
  ['Wenn du einen Druck meldest', ['Mit «Senden» gehen deine Beschreibung, bis zu drei Fotos, die Form mit ihren Einstellungen und, falls angegeben, deine E-Mail Adresse per E-Mail an den Betreiber. Fotos werden vorher im Browser verkleinert, Standortdaten fallen dabei weg. Die Mail wird über Cloudflare Email Service zugestellt und bleibt im Postfach, bis die Meldung erledigt ist, höchstens 12 Monate. Deine Adresse wird nur für eine Antwort verwendet und nie weitergegeben. Um Missbrauch zu bremsen, zählt Cloudflare kurz die Anfragen pro IP Adresse.']],
  ['Hosting und Statistik', ['Die Seite läuft bei Cloudflare. Cloudflare verarbeitet dabei technisch nötige Daten wie IP Adresse und Browserkennung. Cloudflare Web Analytics zählt Besuche ohne Cookies und ohne Personenprofil.']],
  ['Links zu anderen Diensten', ['Ko-fi (Spenden) und GitHub (Quelltext) öffnen sich erst, wenn du darauf klickst. Dort gelten deren Datenschutzregeln.']],
  ['Deine Rechte', ['Du kannst Auskunft über deine Daten verlangen und eine Meldung löschen lassen. Schreib dafür an prints@sliceup.xyz.']],
  ['Offline Version', ['Die ganze Seite als einzelne Datei, die ohne Internet läuft:']]
];

const LINKS = [['https://luchslux.ch/', 'luchslux.ch'], ['https://youdontknow.work/', 'youdontknow.work']];

function el(tag, props = {}, kids = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'text') n.textContent = v;
    else if (k === 'class') n.className = v;
    else n.setAttribute(k, v);
  }
  for (const c of kids) n.append(c);
  return n;
}

export function createAbout({ button }) {
  let dlg = null, body = null, title = null, close = null;

  function fill() {
    title.textContent = tr('Über, Datenschutz und Kontakt');
    close.title = tr('Schliessen');
    close.setAttribute('aria-label', tr('Schliessen'));
    body.textContent = '';
    for (const [h, paras] of SECTIONS) {
      body.append(el('h3', { class: 'ab-h', text: tr(h) }));
      for (const p of paras) body.append(el('p', { class: 'hint ab-p', text: /^(Yvo|E-Mail)/.test(p) ? p : tr(p) }));
      if (h === 'Über sliceup') body.append(el('a', { class: 'ab-link', href: '/non-planar-3d-printing/', text: 'Non planar 3D printing guide' }));
      if (h === 'Von luchs.lux') for (const [href, text] of LINKS) body.append(el('a', { class: 'ab-link ab-ext', href, rel: 'me noopener', target: '_blank', text }));
      if (h === 'Offline Version') body.append(el('a', { class: 'ab-link', href: 'sliceup_offline.html', download: 'sliceup_offline.html', text: 'sliceup_offline.html' }));
    }
  }

  function build() {
    close = el('button', { type: 'button', class: 'hbtn icon rp-x' });
    close.innerHTML = '<svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
    title = el('h2');
    body = el('div', { class: 'ab-body' });
    dlg = el('dialog', { class: 'rp glass' }, [el('div', { class: 'rp-head' }, [title, close]), body]);
    close.addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    document.body.append(dlg);
    onLang(() => { if (dlg) fill(); });
  }

  function open() {
    if (!dlg) build();
    fill();
    if (!dlg.open) dlg.showModal();
  }

  button.addEventListener('click', open);
  return { open };
}
