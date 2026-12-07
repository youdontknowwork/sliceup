import { tr, getLang } from './i18n.js';

export const REPORT_MAIL = 'prints@sliceup.xyz';
const MAX_PHOTOS = 3;
const PHOTO_EDGE = 1280;
const REPORT_API = '/api/report';
const direct = () => !window.claude && /^https?:$/.test(location.protocol);

const RULES = `Regeln fuer deine Antwort: kurz und konkret, hoechstens etwa 150 Woerter, ohne Markdown Ueberschriften, ohne Gedankenstriche. Folge dem Abschnitt How to look at a print photo. Erfinde keine Einstellungen.`;

function bytesToB64url(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function packReport(obj) {
  const raw = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream === 'undefined') return 'SUj.' + bytesToB64url(raw) + '.';
  const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return 'SUz.' + bytesToB64url(new Uint8Array(await new Response(stream).arrayBuffer())) + '.';
}

async function shrinkPhoto(file) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, PHOTO_EDGE / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(res => c.toBlob(b => res(b || null), 'image/jpeg', 0.85));
  } catch { return null; }
}

function el(tag, props = {}, kids = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'text') n.textContent = v;
    else if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  for (const c of kids) n.append(c);
  return n;
}

function settingsLine(s) {
  return `${s.printerLabel} · ${s.nozzle} · ${s.material} · ${s.plate} · ${s.mode}`;
}

export function createReport({ button, getSettings, knowledge = '', saveSkill = null }) {
  let dlg = null, photos = [], turns = [], answer = '', ctrl = null, sampleFn;

  const sampler = async () => {
    if (sampleFn !== undefined) return sampleFn;
    sampleFn = null;
    try {
      const s = window.claude ? await window.claude.use('sample') : null;
      if (s) {
        let imgs = false;
        try { imgs = !!(await s.limits()).images; } catch { imgs = false; }
        sampleFn = { s, imgs };
      }
    } catch { sampleFn = null; }
    return sampleFn;
  };

  function build() {
    const info = el('p', { class: 'hint rp-info' });
    const shots = el('div', { class: 'rp-shots' });
    const pick = el('input', { type: 'file', accept: 'image/*', multiple: '', hidden: '' });
    const addBtn = el('button', { type: 'button', class: 'ghost rp-add' });
    const text = el('textarea', { class: 'rp-text', rows: '3' });
    const ask = el('button', { type: 'button', class: 'rp-ask' });
    const out = el('div', { class: 'rp-out', 'aria-live': 'polite' });
    const follow = el('div', { class: 'rp-follow', hidden: '' });
    const more = el('input', { type: 'text', class: 'rp-more' });
    const moreBtn = el('button', { type: 'button', class: 'ghost' });
    follow.append(more, moreBtn);
    const reply = el('input', { type: 'email', class: 'rp-more rp-reply', autocomplete: 'email' });
    const send = el('button', { type: 'button', class: 'rp-ask rp-go' });
    const mail = el('a', { class: 'ghost rp-mail', target: '_blank', rel: 'noopener' });
    const copy = el('button', { type: 'button', class: 'ghost' });
    const note = el('p', { class: 'hint rp-note', 'aria-live': 'polite' });
    const privacy = el('p', { class: 'hint rp-privacy' });
    const skill = el('button', { type: 'button', class: 'ghost' });
    skill.addEventListener('click', async () => {
      try { await saveSkill(); note.textContent = tr('Die Zip Datei in Claude unter Einstellungen, Fähigkeiten, Skills hochladen. Danach versteht dein Claude sliceup auch ausserhalb dieser Seite.'); }
      catch (e) { note.textContent = tr('Speichern ging nicht: {msg}', { msg: String((e && e.message) || (e && e.code) || '') }); }
    });
    const close = el('button', { type: 'button', class: 'hbtn icon rp-x' });
    close.innerHTML = '<svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
    const title = el('h2');
    const settings = el('p', { class: 'hint rp-set' });
    const d = el('dialog', { class: 'rp glass' }, [
      el('div', { class: 'rp-head' }, [title, close]), settings, info,
      el('div', { class: 'rp-photo' }, [shots, addBtn, pick]), text,
      el('div', { class: 'rp-row' }, [ask]), out, follow, reply,
      el('div', { class: 'rp-row' }, [send]), privacy,
      el('div', { class: 'rp-row rp-send' }, [mail, copy, skill]), note
    ]);
    const ui = { d, privacy, reply, send, skill, info, shots, pick, addBtn, text, ask, out, follow, more, moreBtn, mail, copy, note, close, title, settings };
    close.addEventListener('click', () => { if (ctrl) ctrl.abort(); d.close(); });
    d.addEventListener('click', e => { if (e.target === d) { if (ctrl) ctrl.abort(); d.close(); } });
    addBtn.addEventListener('click', () => pick.click());
    pick.addEventListener('change', async () => {
      let bad = 0;
      for (const f of [...pick.files].slice(0, MAX_PHOTOS - photos.length)) {
        const b = await shrinkPhoto(f);
        if (b) photos.push(b); else bad++;
      }
      if (bad) note.textContent = tr('Ein Foto konnte nicht gelesen werden. Bitte als JPEG oder PNG hinzufügen.');
      pick.value = '';
      drawShots();
    });
    ask.addEventListener('click', () => evaluate(text.value.trim()));
    moreBtn.addEventListener('click', () => { const q = more.value.trim(); if (q) { more.value = ''; evaluate(q, true); } });
    more.addEventListener('keydown', e => { if (e.key === 'Enter') moreBtn.click(); });
    copy.addEventListener('click', async () => {
      const body = await reportBody();
      try { await navigator.clipboard.writeText(body); note.textContent = tr('Text kopiert. Fotos bitte separat mitschicken.'); }
      catch { note.textContent = tr('Kopieren ging nicht.'); }
    });
    send.addEventListener('click', async () => {
      if (!photos.length && !text.value.trim()) { note.textContent = tr('Bitte ein Foto hinzufügen oder beschreiben, was passiert ist.'); return; }
      send.disabled = true;
      note.textContent = tr('Wird gesendet ...');
      try {
        const fd = new FormData();
        fd.append('subject', await mailSubject());
        fd.append('body', await reportBody());
        fd.append('reply', reply.value.trim());
        photos.forEach((b, i) => fd.append('photo', b, `foto_${i + 1}.jpg`));
        const r = await fetch(REPORT_API, { method: 'POST', body: fd });
        if (!r.ok) throw new Error(String(r.status));
        note.textContent = tr('Danke! Dein Druck ist angekommen.');
        photos = []; drawShots(); text.value = '';
      } catch {
        send.disabled = false;
        note.textContent = tr('Senden ging nicht. Bitte per Mail an {mail} melden.', { mail: REPORT_MAIL });
      }
    });
    mail.addEventListener('click', async e => {
      e.preventDefault();
      const href = await mailHref();
      mail.href = href;
      window.open(href, '_blank', 'noopener');
      note.textContent = tr('Fotos an die Mail anhängen, sie gehen nicht automatisch mit.');
    });
    document.body.append(d);
    return ui;
  }

  let ui = null;

  function drawShots() {
    ui.shots.replaceChildren(...photos.map((b, i) => {
      const img = el('img', { alt: '' });
      img.src = URL.createObjectURL(b);
      const x = el('button', { type: 'button', class: 'rp-del', title: tr('Entfernen'), 'aria-label': tr('Entfernen'), text: '×' });
      x.addEventListener('click', () => { photos.splice(i, 1); drawShots(); });
      return el('span', { class: 'rp-shot' }, [img, x]);
    }));
    ui.addBtn.hidden = photos.length >= MAX_PHOTOS;
  }

  function texts() {
    ui.title.textContent = tr('Druck auswerten');
    ui.addBtn.textContent = tr('Foto hinzufügen');
    ui.text.placeholder = tr('Was ist passiert? Zum Beispiel: ab 3 cm wird die Wand flach.');
    ui.ask.textContent = tr('Auswerten');
    ui.more.placeholder = tr('Nachfragen ...');
    ui.moreBtn.textContent = tr('Senden');
    ui.mail.textContent = tr('Per Mail melden');
    ui.send.textContent = tr('Senden');
    ui.reply.placeholder = tr('Deine Mail für eine Antwort (freiwillig)');
    ui.copy.textContent = tr('Text kopieren');
    ui.skill.textContent = tr('sliceup Wissen für Claude');
    ui.skill.hidden = direct() || !(saveSkill && knowledge);
    ui.close.title = tr('Schliessen');
    ui.close.setAttribute('aria-label', tr('Schliessen'));
    ui.text.setAttribute('aria-label', tr('Was ist passiert?'));
    ui.more.setAttribute('aria-label', tr('Nachfragen ...'));
    ui.reply.setAttribute('aria-label', tr('Deine Mail für eine Antwort (freiwillig)'));
    ui.privacy.textContent = tr('Senden schickt Beschreibung, Fotos, die Form mit ihren Einstellungen und, falls angegeben, deine Mail Adresse per E-Mail an sliceup. Die Mail bleibt im Postfach, damit wir antworten können.') + ' ';
    const more = el('button', { type: 'button', text: tr('Datenschutz') });
    more.addEventListener('click', () => { ui.d.close(); window.dispatchEvent(new Event('sliceup-about')); });
    ui.privacy.append(more);
  }

  async function reportData() {
    const s = getSettings();
    return { s, code: await packReport({ v: 1, app: s.version, printer: s.printer, nozzle: s.nozzle, material: s.material, plate: s.plateKey, detection: s.detection, design: s.design }) };
  }

  async function reportBody() {
    const { s, code } = await reportData();
    const lines = [
      tr('Druck mit sliceup {v}', { v: s.version }),
      settingsLine(s),
      s.stats ? tr('{n} Schichten, {a}/{b} °C, {g} g', { n: s.stats.layers, a: s.stats.nozzleTemp, b: s.stats.bedTemp, g: s.stats.weight }) : '',
      '',
      tr('Was ist passiert:'),
      ui.text.value.trim() || '-',
      ''
    ];
    if (answer) lines.push(tr('Auswertung auf der Seite:'), answer.slice(0, 700), '');
    lines.push(tr('Fotos bitte anhängen.'), '', tr('Formcode (nicht ändern):'), code);
    return lines.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
  }

  async function mailSubject() {
    const s = getSettings();
    return `sliceup ${s.version}: ${s.name || 'Form'} · ${settingsLine(s)}`;
  }

  async function mailHref() {
    return `mailto:${REPORT_MAIL}?subject=${encodeURIComponent(await mailSubject())}&body=${encodeURIComponent(await reportBody())}`;
  }

  async function evaluate(question, followUp = false) {
    const smp = await sampler();
    if (!smp) return;
    if (!followUp && !photos.length && !question) { ui.out.textContent = tr('Bitte ein Foto hinzufügen oder beschreiben, was passiert ist.'); return; }
    const s = getSettings();
    const ctx = JSON.stringify({ sliceup: s.version, drucker: s.printerLabel, ungedruckt: s.untested, duese: s.nozzle, material: s.material, platte: s.plate, druckart: s.mode, werte: s.stats, parameter: s.params, hinweise: s.notes });
    const lang = getLang() === 'en' ? 'Antworte auf Englisch.' : 'Antworte auf Deutsch, ss statt scharfes S.';
    if (!followUp) {
      turns = [{ role: 'user', content: `${knowledge.replace(/^---[\s\S]*?---\s*/, '')}\n\n${RULES}\n\n${lang}\n\nEinstellungen dieses Drucks: ${ctx}\n\n${photos.length ? `${photos.length} Foto(s) vom Druck sind angehaengt.` : 'Kein Foto angehaengt.'}\n\nBeschreibung der Person: ${question || '(keine)'}` }];
    } else {
      turns.push({ role: 'assistant', content: answer }, { role: 'user', content: question });
    }
    if (ctrl) ctrl.abort();
    ctrl = new AbortController();
    ui.ask.disabled = true; ui.moreBtn.disabled = true;
    ui.out.textContent = tr('Schaut sich den Druck an ...');
    try {
      const opts = { signal: ctrl.signal, cache: false, modelTier: 'default', onText: ({ text }) => { ui.out.textContent = text; } };
      if (smp.imgs && photos.length) opts.images = photos;
      const r = await smp.s(turns, opts);
      answer = r.text;
      ui.out.textContent = answer;
      ui.follow.hidden = false;
    } catch (e) {
      const code = e && e.code;
      if (code === 'cancelled') return;
      if (code === 'not_granted') { sampleFn = null; ui.ask.hidden = true; ui.out.textContent = tr('Auswertung nicht erlaubt. Du kannst den Druck per Mail melden.'); }
      else if (code === 'rate_limited') ui.out.textContent = tr('Gerade zu viele Anfragen. In einer Minute nochmals versuchen.');
      else ui.out.textContent = tr('Auswertung ging nicht: {msg}', { msg: String((e && e.message) || code || '') });
    } finally {
      ui.ask.disabled = false; ui.moreBtn.disabled = false; ctrl = null;
    }
  }

  async function open() {
    if (!ui) ui = build();
    texts();
    const s = getSettings();
    ui.settings.textContent = settingsLine(s);
    const dir = direct();
    ui.send.hidden = !dir; ui.reply.hidden = !dir; ui.privacy.hidden = !dir; ui.send.disabled = false;
    ui.mail.hidden = !REPORT_MAIL || dir;
    ui.skill.hidden = dir || !(saveSkill && knowledge);
    ui.note.textContent = '';
    const smp = await sampler();
    ui.ask.hidden = !smp;
    ui.info.textContent = smp
      ? tr('Foto vom Druck hinzufügen und kurz beschreiben. Claude schaut es sich an und sagt dir, was du ändern kannst. Die Einstellungen von dieser Seite gehen automatisch mit.')
      : dir
        ? tr('Schick uns ein Foto von deinem Druck und beschreib kurz, was passiert ist. Die Einstellungen von dieser Seite gehen automatisch mit, und wir schauen uns jeden Druck an.')
        : tr('Die Auswertung auf der Seite braucht ein Claude Konto. Du kannst den Druck trotzdem melden, die Einstellungen gehen automatisch mit.');
    if (!ui.d.open) ui.d.showModal();
  }

  button.addEventListener('click', open);
  return { open, retext: () => { if (ui) texts(); } };
}
