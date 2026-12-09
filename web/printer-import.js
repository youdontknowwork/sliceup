import { tr, tMsg } from './i18n.js';
import { importPrinterFile, mergePrinterProfiles } from './src/import-gcode.js';
import { referencePlateSTL, REFERENCE_PLATE } from './src/reference-plate.js';

const STORE = 'sliceup.customPrinters';
export const IMPORT_KEY = '__import__';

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

export function loadCustomPrinters() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch { return {}; }
}

function saveCustomPrinters(all) {
  try { localStorage.setItem(STORE, JSON.stringify(all)); return true; } catch { return false; }
}

export function customEntry(p) {
  return { key: p.schluessel, label: p.name, short: p.schluessel.toLowerCase().replace(/^eigen_/, ''), nozzles: [...p.duesen], materials: ['PLA', 'PETG'], custom: true, flavor: p.flavor };
}

export function createPrinterImport({ saveFile, onAdded, onRemoved }) {
  let ui = null, pending = null;

  function build() {
    const title = el('h2');
    const close = el('button', { type: 'button', class: 'hbtn icon rp-x' });
    close.innerHTML = '<svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
    const intro = el('p', { class: 'hint' });
    const s1 = el('li'), s2 = el('li'), s3 = el('li');
    const steps = el('ol', { class: 'pi-steps' }, [s1, s2, s3]);
    const plate = el('button', { type: 'button', class: 'ghost' });
    const pick = el('input', { type: 'file', accept: '.gcode,.gco,.g,.3mf,.bgcode', hidden: '' });
    const upload = el('button', { type: 'button', class: 'rp-ask' });
    const out = el('div', { class: 'pi-out', 'aria-live': 'polite' });
    const nameLabel = el('label', { class: 'pi-name' });
    const nameIn = el('input', { type: 'text', class: 'rp-more', maxlength: '80' });
    nameLabel.append(el('span'), nameIn);
    const use = el('button', { type: 'button', class: 'rp-ask' });
    const result = el('div', { class: 'pi-result', hidden: '' }, [out, nameLabel, el('div', { class: 'rp-row' }, [use])]);
    const note = el('p', { class: 'hint rp-note', 'aria-live': 'polite' });
    const privacy = el('p', { class: 'hint' });
    const list = el('div', { class: 'pi-list' });
    const d = el('dialog', { class: 'rp glass pi' }, [
      el('div', { class: 'rp-head' }, [title, close]), intro, steps,
      el('div', { class: 'rp-row' }, [plate, upload, pick]), note, result, list, privacy
    ]);
    close.addEventListener('click', () => d.close());
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    plate.addEventListener('click', async () => {
      try { await saveFile(REFERENCE_PLATE.file, referencePlateSTL(), 'model/stl'); }
      catch (e) { note.textContent = tr('Speichern ging nicht: {msg}', { msg: String((e && e.message) || (e && e.code) || '') }); }
    });
    upload.addEventListener('click', () => pick.click());
    pick.addEventListener('change', async () => {
      const f = pick.files && pick.files[0];
      pick.value = '';
      if (f) await read(f);
    });
    use.addEventListener('click', adopt);
    document.body.append(d);
    return { d, title, close, intro, s1, s2, s3, plate, upload, out, nameLabel, nameIn, use, result, note, privacy, list };
  }

  async function read(file) {
    ui.result.hidden = true;
    pending = null;
    ui.note.textContent = tr('Liest den G-Code ...');
    try {
      const r = await importPrinterFile(new Uint8Array(await file.arrayBuffer()));
      pending = r;
      ui.note.textContent = '';
      showResult(r);
    } catch (e) {
      ui.note.textContent = tMsg(String((e && e.message) || e));
    }
  }

  function row(k, v) {
    return el('div', { class: 'pi-kv' }, [el('span', { text: k }), el('b', { text: v })]);
  }

  function retractText(p) {
    const v = Object.values(p.retract || {})[0];
    return v ? tr('{len} mm, {speed} mm/s, Z Hub {hop} mm', { len: v[0], speed: v[1], hop: v[3] }) : '';
  }

  function showResult(r) {
    const f = r.found;
    const rows = [
      row(tr('Slicer'), f.generator),
      row(tr('Firmware'), f.flavor === 'klipper' ? 'Klipper' : f.flavor === 'reprap' ? 'RepRapFirmware' : 'Marlin'),
      row(tr('Düse'), `${f.nozzle} mm`),
      row(tr('Bauraum'), f.bed),
      row(tr('Rückzug'), retractText(r.profile)),
      row(tr('Start und Ende'), tr('{a} und {b} Zeilen', { a: f.startLines, b: f.endLines }))
    ];
    const warn = r.warnings.map(w => el('li', { class: 'warn', text: tMsg(w) }));
    ui.out.replaceChildren(...rows, ...(warn.length ? [el('ul', { class: 'pi-warn' }, warn)] : []));
    ui.nameIn.value = r.profile.name;
    ui.result.hidden = false;
  }

  function adopt() {
    if (!pending) return;
    const p = structuredClone(pending.profile);
    const name = ui.nameIn.value.trim().replace(/[\u0000-\u001f]/g, '').slice(0, 80);
    if (name) {
      p.name = name;
      p.schluessel = 'EIGEN_' + (name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'DRUCKER');
    }
    p.temperaturen = {};
    const all = loadCustomPrinters();
    const merged = mergePrinterProfiles(all[p.schluessel], p);
    all[merged.schluessel] = merged;
    if (!saveCustomPrinters(all)) { ui.note.textContent = tr('Der Browser lässt die Seite nichts speichern. Das Profil gilt nur bis zum Neuladen.'); }
    pending = null;
    ui.result.hidden = true;
    onAdded(merged, p.duesen[0]);
    ui.d.close();
  }

  function remove(key) {
    const all = loadCustomPrinters();
    delete all[key];
    saveCustomPrinters(all);
    onRemoved(key);
    drawList();
  }

  function drawList() {
    const all = Object.values(loadCustomPrinters());
    if (!all.length) { ui.list.replaceChildren(); return; }
    ui.list.replaceChildren(el('p', { class: 'hint', text: tr('Eingelesene Drucker auf diesem Gerät:') }), ...all.map(p => {
      const x = el('button', { type: 'button', class: 'ghost', text: tr('Entfernen') });
      x.addEventListener('click', () => remove(p.schluessel));
      return el('div', { class: 'pi-kv' }, [el('span', { text: `${p.name} · ${tr('Düse {n}', { n: p.duesen.join(', ') })}` }), x]);
    }));
  }

  function texts() {
    ui.title.textContent = tr('Eigenen Drucker einlesen');
    ui.close.title = tr('Schliessen');
    ui.close.setAttribute('aria-label', tr('Schliessen'));
    ui.intro.textContent = tr('Dein Drucker fehlt in der Liste? sliceup liest Start, Ende, Düse, Bauraum und Rückzug aus einem G-Code, den dein eigener Slicer für deinen Drucker gemacht hat.');
    ui.s1.textContent = tr('Die Referenzplatte herunterladen. Sie wird nie gedruckt, sie dient nur zum Slicen.');
    ui.s2.textContent = tr('In deinem Slicer (OrcaSlicer, Creality Print, QIDI Studio, PrusaSlicer, Cura, ...) Drucker, Düse und Material wählen und die Platte mit deinen normalen Einstellungen slicen. Platte flach lassen, keine Stützen, kein Rand nötig.');
    ui.s3.textContent = tr('Den G-Code exportieren und hier hochladen. Für eine zweite Düse (zum Beispiel 0.4 und 0.8) einfach nochmals slicen und einlesen, sliceup legt beide unter demselben Drucker ab.');
    ui.plate.textContent = tr('Referenzplatte (STL)');
    ui.upload.textContent = tr('G-Code hochladen');
    ui.nameLabel.firstChild.textContent = tr('Name in der Liste');
    ui.use.textContent = tr('Drucker übernehmen');
    ui.privacy.textContent = tr('Der G-Code bleibt in deinem Browser und wird nicht hochgeladen. Das Profil ist am Drucker ungetestet: den ersten Druck klein halten und beim Start dabeibleiben.');
    drawList();
    if (pending) showResult(pending);
  }

  function open() {
    if (!ui) ui = build();
    ui.note.textContent = '';
    texts();
    if (!ui.d.open) ui.d.showModal();
  }

  return { open, retext: () => { if (ui) texts(); } };
}
