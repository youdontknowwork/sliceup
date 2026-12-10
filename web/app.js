import { VERSION } from './src/index.js';
import { canBuildX2D3mf, canBuildA1mini3mf, canBuildShell3mf, SHELL_3MF_KINDS, threeMfKind } from './src/threemf.js';
import { writeZip } from './src/zip.js';
import { spiralSTL, STL_WALL_MIN, STL_WALL_MAX } from './src/stl.js';
import { lampFit, footSTL, diffusorSTL } from './src/lamp-parts.js';
import { zipPacked } from './filebuild.js';
import { fmtDuration } from './src/format.js';
import { bedCenter, buildVolume } from './src/profile.js';
import { PathViewer, COLOR_MODES } from './viewer.js';
import { Generator } from './gen.js';
import { createCreator, SWATCH_COLORS, lampDiffuserHeight } from './creator.js';
import { spiralParams, STRAND_MODES, modeFor, floorParams, lampParams, materialAllowed, materialNeedsWave } from './design.js';
import { startGlass } from './glass.js';
import { startMotion } from './motion.js';
import { tr, tk, tMsg, getLang, setLang, onLang } from './i18n.js';
import { createAbout } from './about.js';
import { createReport } from './report.js';
import { createPrinterImport, loadCustomPrinters, customEntry, IMPORT_KEY } from './printer-import.js';
import WISSEN from '../wissen/SKILL.md';

const PRINTERS = [
  { key: 'A1', label: 'Bambu A1', short: 'a1', nozzles: [0.4, 0.8], endGap: 2 },
  { key: 'A1MINI', label: 'Bambu A1 mini', short: 'a1mini', nozzles: [0.4, 0.8], endGap: 2 },
  { key: 'BAMBU_X2D', label: 'Bambu X2D', short: 'x2d_links', nozzles: [0.4, 0.8], endGap: 2 },
  { key: 'BAMBU_A2L', label: 'Bambu A2L', short: 'a2l', nozzles: [0.4, 0.8] },
  { key: 'BAMBU_X2DR', label: tk('Bambu X2D rechte Düse'), short: 'x2d_rechts', nozzles: [0.4, 0.8], materials: ['PLA', 'PETG'], endGap: 2, untested: true },
  { key: 'P1S', label: 'Bambu P1S', short: 'p1s', nozzles: [0.4, 0.8], materials: ['PLA', 'PETG'], untested: true, enclosed: true },
  { key: 'BAMBU_P2S', label: 'Bambu P2S', short: 'p2s', nozzles: [0.4, 0.8], materials: ['PLA', 'PETG'], untested: true, enclosed: true },
  { key: 'BAMBU_X1C', label: 'Bambu X1C', short: 'x1c', nozzles: [0.4, 0.8], materials: ['PLA', 'PETG'], untested: true, enclosed: true },
  { key: 'H2S', label: 'Bambu H2S', short: 'h2s', nozzles: [0.4, 0.8], materials: ['PLA', 'PETG'], untested: true, enclosed: true },
  { key: 'BAMBU_H2D', label: tk('Bambu H2D rechte Düse'), short: 'h2d_rechts', nozzles: [0.4, 0.8], materials: ['PLA', 'PETG'], untested: true, enclosed: true },
  { key: 'BAMBU_H2C', label: tk('Bambu H2C rechte Düse'), short: 'h2c_rechts', nozzles: [0.4, 0.8], materials: ['PLA', 'PETG'], untested: true, enclosed: true },
  { key: 'RATRIG_VC4_500', label: 'RatRig V-Core 4', short: 'ratrig', nozzles: [2.4], materials: ['PLA'] },
  { key: 'SNAPMAKER_U1', label: 'Snapmaker U1', short: 'snapmaker_u1', nozzles: [0.4], materials: ['PLA', 'PETG'], untested: true, flavor: 'klipper', source: 'Snapmaker Orca' }
];
const BUILTIN = PRINTERS.length;
const MATERIALS = [['PLA', 'PLA'], ['PETG', 'PETG'], ['ASA', 'ASA Beta']];
const isBambuKey = key => /^(A1|A1MINI|P1S|H2S|BAMBU_)/.test(key);
const printerItems = () => [...PRINTERS.map(p => [p.key, p.custom ? tr('{name}, eigenes Profil', { name: p.label }) : p.untested ? tr('{name}, ungedruckt', { name: tr(p.label) }) : tr(p.label)]), [IMPORT_KEY, tr('Anderer Drucker: G-Code einlesen ...')]];
const PLATES = [['textured', 'Textured PEI'], ['smooth', tk('High Temp (glatt)')], ['cool', 'Cool Plate'], ['eng', 'Engineering'], ['supertack', 'Supertack']];
const COLOR_LABEL = { Filament: tk('Filament'), Rolle: tk('Rolle'), Volumenstrom: tk('Volumenstrom'), Tempo: tk('Tempo'), Luefter: tk('Lüfter'), Kalibrierfeld: tk('Kalibrierfeld') };
const BED_MARGIN = 5;
const SLENDER = 8;
const bedArea = p => { const bv = buildVolume(p); return { x: bv.x, y: bv.y, minX: bv.minX || 0, minY: bv.minY || 0 }; };

const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { } }
};
const state = {
  view: 'form', printer: store.get('sliceup.printer', 'BAMBU_X2D'), nozzle: Number(store.get('sliceup.nozzle', 0.4)) || 0.4,
  material: store.get('sliceup.material', 'PLA'), plate: 'textured', detection: true
};
const profiles = {};
function syncCustom() {
  const all = loadCustomPrinters();
  PRINTERS.splice(BUILTIN);
  for (const p of Object.values(all)) {
    if (!p || !/^EIGEN_/.test(p.schluessel) || !Array.isArray(p.duesen) || !p.duesen.length) continue;
    profiles[p.schluessel] = p;
    PRINTERS.push(customEntry(p));
  }
}
let result = null, pk = null, viewer = null, timer = null, gen = null, creator = null, runSeq = 0, busy = false, stale = false, lastError = null;
const loading = {};

async function loadProfile(key) {
  if (profiles[key]) return profiles[key];
  loading[key] ??= fetch(`druckerprofile/${key}.json`).then(r => {
    if (!r.ok) throw new Error(tr('Druckerprofil {key} nicht geladen ({status})', { key, status: r.status }));
    return r.json();
  }).then(j => { profiles[key] = j; return j; }).finally(() => { delete loading[key]; });
  return loading[key];
}

function bedLimits() {
  const p = profiles[state.printer];
  if (!p) return null;
  const bv = buildVolume(p), c = bedCenter(p);
  const half = Math.min(c.x - (bv.minX || 0), bv.x - c.x, c.y - (bv.minY || 0), bv.y - c.y);
  const mm = p.max_modell || {};
  const pr = PRINTERS.find(x => x.key === state.printer);
  const zMax = Math.min(bv.z - ((pr && pr.endGap) || 0), mm.height || bv.z);
  return { width: Math.floor(Math.min(2 * (half - BED_MARGIN), mm.diameter || Infinity)), height: Math.floor(zMax), name: pr ? pr.label : p.name || state.printer };
}

function markStale() {
  stale = true;
  $('save').disabled = true;
}

function fillSelect(sel, items, value) {
  sel.innerHTML = '';
  for (const [v, label] of items) {
    const o = document.createElement('option');
    o.value = v; o.textContent = label;
    if (String(v) === String(value)) o.selected = true;
    sel.appendChild(o);
  }
}

const cssColor = name => parseInt((getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888888').replace('#', ''), 16);

function setBusy(on) {
  busy = on;
  $('status').dataset.state = on ? 'busy' : $('status').dataset.state;
  $('busy').textContent = on ? tr('rechnet ...') : '';
  $('status').title = on ? tr('rechnet ...') : '';
  document.body.classList.toggle('busy', on);
  if (on) $('save').disabled = true;
}

async function run(opts = {}) {
  const seq = ++runSeq;
  markStale();
  let profile;
  try { profile = await loadProfile(state.printer); } catch (e) { return seq === runSeq ? showError(e.message) : undefined; }
  if (seq !== runSeq) return;
  const job = creator.job();
  if (materialNeedsWave(state.material) && job.model !== 'lace-vase') {
    result = null;
    return showError(`${state.material} ist bisher nur mit Wave gedruckt. Druckart Wave wählen oder das Material wechseln.`);
  }
  setBusy(true);
  let out;
  try {
    out = await gen.run({
      printerProfile: profile, nozzle: state.nozzle, material: state.material, plate: state.plate,
      model: job.model, params: job.params, options: { testMode: false, detection: state.detection, auxFan: null, lazyGcode: true, ...(job.options || {}) }
    });
  } catch (e) {
    if (e && e.cancelled) return;
    if (seq !== runSeq) return;
    setBusy(false);
    result = null;
    return showError(e.message);
  }
  if (seq !== runSeq) return;
  setBusy(false);
  stale = false;
  const fresh = out.pk !== pk;
  result = out.res; pk = out.pk;
  if (fresh) {
    viewer.setPacked(pk, { keepView: !!opts.keepView || creator.hasSurface() });
    setupSliders();
  }
  showStats(result);
}

async function printerChanged(opts = {}) {
  markStale();
  let profile;
  try {
    profile = await loadProfile(state.printer);
    if (state.view === 'form') viewer.setBed(bedArea(profile), cssColor('--grid'), cssColor('--bed'));
    if (creator) creator.refresh({ frame: !!opts.frame });
  } catch (e) { return showError(e.message); }
  const r = await run(opts);
  viewer.setBed(bedArea(profile), cssColor('--grid'), cssColor('--bed'));
  return r;
}

function showError(msg) {
  setBusy(false);
  lastError = msg;
  $('status').dataset.state = 'err';
  $('messages').innerHTML = '';
  addMsg('err', tMsg(msg));
  $('save').disabled = true;
}

function showList(kind, list, max = 2) {
  const seen = new Set();
  for (const m of list) {
    const k = m.message.replace(/^Segment \d+: /, '').replace(/[-\d.]+/g, '#');
    if (seen.has(k)) continue;
    seen.add(k);
    if (seen.size > max) break;
    addMsg(kind, tMsg(m.message.replace(/^Segment \d+: /, '')));
  }
}

function addMsg(kind, text) {
  const li = document.createElement('li');
  li.className = kind;
  li.textContent = text;
  $('messages').appendChild(li);
}

let statsShown = null, statsRaf = 0;
function statsHtml(sec, g, top) {
  return `<b class="t">${fmtDuration(sec).replace(/ \d+s$/, '')}</b><span class="gl">${g.toFixed(1)} g · ${top != null ? tr('{n} mm hoch', { n: Math.round(top) }) : ''}</span>`;
}
function tweenStats(s) {
  cancelAnimationFrame(statsRaf);
  const to = { sec: s.totalSec, g: s.filamentWeight, top: s.top };
  const from = statsShown;
  const quiet = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!from || quiet || from.top == null || to.top == null || !$('stats').firstChild) { statsShown = to; $('stats').innerHTML = statsHtml(to.sec, to.g, to.top); return; }
  const t0 = performance.now(), dur = 420;
  const step = () => {
    const k = Math.max(0, Math.min(1, (performance.now() - t0) / dur)), e = 1 - Math.pow(1 - k, 3);
    statsShown = { sec: from.sec + (to.sec - from.sec) * e, g: from.g + (to.g - from.g) * e, top: from.top + (to.top - from.top) * e };
    $('stats').innerHTML = statsHtml(k < 1 ? statsShown.sec : to.sec, k < 1 ? statsShown.g : to.g, k < 1 ? statsShown.top : to.top);
    if (k < 1) statsRaf = requestAnimationFrame(step); else statsShown = to;
  };
  statsRaf = requestAnimationFrame(step);
}

function printNotes(s) {
  const out = [];
  const wave = s.model === 'lace-vase';
  const pr = PRINTERS.find(p => p.key === s.printer);
  if (pr && pr.untested) out.push(pr.source ? tr('Dieses Druckerprofil ist noch nie gedruckt worden. Start und Ende stammen aus {src}, die Bahn aus sliceup. Den ersten Druck klein halten und beim Start dabeibleiben.', { src: pr.source }) : tr('Dieses Druckerprofil ist noch nie gedruckt worden. Start und Ende stammen aus Bambu Studio, die Bahn aus sliceup. Den ersten Druck klein halten und beim Start dabeibleiben.'));
  if (pr && pr.enclosed && wave && s.material === 'PLA') out.push(tr('Geschlossener Drucker: bei PLA die Tür offen lassen und den Deckel abnehmen, sonst wird die Kammer für Wave zu warm.'));
  if (s.material === 'ASA') out.push(tr('ASA: Tür und Deckel schliessen und die Kammer vorheizen lassen, sie wird etwa 50 Grad warm. Bisher nur mit Wave und Düse 0.8 gedruckt.'));
  if (wave && (s.printer === 'BAMBU_X2D' || s.printer === 'BAMBU_X2DR') && s.material === 'PLA' && s.bbox && Math.max(s.bbox.maxX - s.bbox.minX, s.bbox.maxY - s.bbox.minY) > 200) out.push(tr('Am X2D kommt die Seitenluft hinten schwächer an. Sehr breite Wave Formen zuerst klein testen.'));
  if (wave) out.push(tr('Wave am Drucker auf 100 % lassen. Schneller wird die Wand flach.'));
  if (pr && pr.custom) out.push(tr('Eigenes Druckerprofil aus deinem G-Code. sliceup hat damit noch nie gedruckt: den ersten Druck klein halten und beim Start dabeibleiben.'));
  if (pr && pr.flavor === 'klipper') out.push(tr('Klipper bricht dicke Stränge ab, wenn max_extrude_cross_section in der printer.cfg klein ist. Bei Wave im Abschnitt [extruder] einen grösseren Wert setzen.'));
  if (pr && /^RATRIG/.test(pr.key)) out.push(tr('Klipper bricht dicke Stränge ab, wenn max_extrude_cross_section in der printer.cfg klein ist. Für die 2.4 Düse im Abschnitt [extruder] max_extrude_cross_section: 50 setzen.'));
  if (pr && isBambuKey(pr.key) && state.detection === false) out.push(tr('Bambu Überwachungen sind aus: der Druck läuft ohne Spaghetti Erkennung, Filamentende und Verstopfungsschutz.'));
  return out;
}

function slenderNote(s) {
  if (!s.bbox || !(s.top > 0)) return null;
  const D = creator && !creator.special ? creator.design : null;
  const r0 = D && D.profile && D.profile.length ? D.profile[0][0] : null;
  const box = Math.min(s.bbox.maxX - s.bbox.minX, s.bbox.maxY - s.bbox.minY);
  const foot = r0 > 0 ? Math.min(box, 2 * r0 * Math.min(1, D.aspect ?? 1)) : box;
  if (!(foot > 0)) return null;
  const k = s.top / foot;
  if (k < SLENDER) return null;
  return tr('Sehr schlanke Form: {h} mm hoch auf {w} mm Fuss ({k}:1). Sie kann beim Drucken wackeln oder kippen. Fuss breiter machen oder niedriger drucken.', { h: Math.round(s.top), w: Math.round(foot), k: Math.round(k) });
}

function showStats(r) {
  const s = r.stats;
  lastError = null;
  tweenStats(s);
  $('small').textContent = tr('{n} Schichten, {a}/{b} °C, max {q} mm³/s', { n: s.layers, a: s.nozzleTemp, b: s.bedTemp, q: s.maxFlowRate.toFixed(1) });
  $('stats').title = $('small').textContent;
  $('messages').innerHTML = '';
  showList('err', r.errors);
  if (r.ok) showList('warn', r.warnings.filter(w => !/^Druckzeit .*ueber/.test(w.message)), 1);
  const slender = r.ok ? slenderNote(s) : null;
  if (slender) addMsg('warn', slender);
  if (r.ok) for (const n of printNotes(s)) addMsg('note', n);
  $('status').dataset.state = r.ok ? (slender ? 'warn' : 'ok') : 'err';
  $('status').title = r.ok ? (slender ? tr('bereit, mit Warnung') : tr('bereit')) : tr('Sicherheitsprüfung fehlgeschlagen');
  $('save').disabled = !r.ok;
  $('save').textContent = r.ok ? tr('{ext} speichern', { ext: want3mf(s) ? '.gcode.3mf' : '.gcode' }) : tr('Speichern');
  $('saveinfo').textContent = '';
  $('stl').hidden = !!creator.special;
  if (creator.special) stlBox(false);
  legend();
}

function legend() {
  const el = $('legend');
  if (!viewer.range) { el.textContent = ''; return; }
  const unit = { Volumenstrom: 'mm³/s', Tempo: 'mm/s', Luefter: '%' }[viewer.colorMode];
  el.textContent = tr('{a} bis {b} {unit}', { a: viewer.range.lo.toFixed(1), b: viewer.range.hi.toFixed(1), unit });
}

function setupSliders() {
  const L = viewer.layers;
  const sl = $('layer');
  sl.min = 0; sl.max = Math.max(0, L.length - 1); sl.value = sl.max;
  $('frac').value = 1000;
  updateVisible();
}

function updateVisible() {
  const L = viewer.layers;
  if (!L || !L.length) return;
  const idx = Number($('layer').value), frac = Number($('frac').value) / 1000;
  viewer.setVisible(L[idx], frac);
  $('layerval').textContent = tr('{a} von {b}', { a: L[idx], b: L[L.length - 1] });
}

function want3mf(s) {
  const kind = threeMfKind(s);
  if (kind === 'x2d') return !canBuildX2D3mf(s);
  if (SHELL_3MF_KINDS.includes(kind)) return !canBuildShell3mf(s);
  if (kind === 'a1mini' || kind === 'a1' || kind === 'a2l') return !canBuildA1mini3mf(s);
  return false;
}

const slug = t => String(t).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'form';

function outName(r) {
  const s = r.stats;
  const p = PRINTERS.find(x => x.key === s.printer);
  const base = `${slug(creator.name())}_${p ? p.short : s.printer.toLowerCase()}_${Number(s.nozzle).toFixed(1)}_${s.material.toLowerCase()}`;
  return { base, file: want3mf(s) ? `${base}.gcode.3mf` : `${base}.gcode` };
}

let saveFailCode = null;
async function offerFile(filename, data, type) {
  const dl = window.claude ? await window.claude.use('downloads') : null;
  if (dl) {
    try { await dl.save({ filename, data: new Blob([data], { type }) }); return 'saved'; }
    catch (e) {
      if (e && (e.code === 'declined' || e.code === 'rate_limited')) throw e;
      saveFailCode = (e && e.code) || 'unavailable';
    }
  } else if (window.claude) saveFailCode = 'unavailable';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return 'link';
}

async function save() {
  if (busy) return;
  if (stale) {
    $('saveinfo').textContent = tr('rechnet ...');
    await run({ keepView: true });
    if (!result || !result.ok || stale) return;
  }
  if (!result || !result.ok) return;
  const btn = $('save');
  btn.disabled = true;
  $('saveinfo').textContent = tr('wird gebaut ...');
  try {
    const { base, file } = outName(result);
    const kind = want3mf(result.stats) ? threeMfKind(result.stats) : 'gcode';
    const data = await gen.file({ kind, rightNozzle: null, color: creator.color() });
    saveFailCode = null;
    const how = window.claude ? await offerFile(`${base}.zip`, writeZip([{ name: file, data, store: true }]), 'application/zip') : await offerFile(file, data, file.endsWith('.3mf') ? 'model/3mf' : 'text/x-gcode');
    const bambu = isBambuKey(result.stats.printer);
    $('saveinfo').textContent = how === 'saved'
      ? (bambu ? tr('{file} liegt im Zip. Entpacken und in Bambu Studio ziehen.', { file }) : tr('{file} liegt im Zip. Entpacken und an den Drucker schicken.', { file }))
      : saveFailCode
        ? tr('Download über den Browser gestartet. Kommt keine Datei, die Seite neu laden.')
        : file.endsWith('.3mf') ? tr('Gespeichert: {file}. Die Datei direkt in Bambu Studio ziehen, nicht entpacken.', { file }) : tr('Gespeichert: {file}. Fertiger G-Code: nicht im Slicer öffnen, sondern direkt an den Drucker schicken (Weboberfläche über die IP Adresse des Druckers, USB Stick oder im Slicer unter Gerät hochladen). Kommt keine Datei, die Download Leiste des Browsers prüfen.', { file });
    lampButton();
  } catch (e) {
    $('saveinfo').textContent = saveErrorText(e);
  } finally {
    btn.disabled = !(result && result.ok) || busy || stale;
  }
}

function saveErrorText(e) {
  const code = e && e.code;
  return code === 'declined' ? tr('Speichern abgebrochen.') : code === 'rate_limited' ? tr('Der Browser fragt noch wegen der letzten Datei. Kurz warten und nochmals klicken.') : tr('Speichern ging nicht: {msg}', { msg: tMsg(String((e && e.message) || code)) });
}

function lampButton() {
  const lamp = lampFiles();
  $('lampsave').hidden = !lamp;
  if (lamp) $('lampsave').textContent = lamp.length > 1 ? tr('Fuss und Diffusor als STL speichern') : lamp[0].name.endsWith('_fuss.stl') ? tr('Fuss als STL speichern') : tr('Diffusor als STL speichern');
}

async function saveLamp() {
  const lamp = lampFiles();
  if (!lamp) return;
  saveFailCode = null;
  const names = lamp.map(f => f.name).join(tr(' und '));
  try {
    const how = await offerFile(`${slug(creator.name())}_lampe_stl.zip`, await zipPacked(lamp), 'application/zip');
    $('saveinfo').textContent = how === 'saved' ? tr('{names} liegen im Zip.', { names }) : tr('{names} als Zip gespeichert.', { names });
  } catch (e) {
    $('saveinfo').textContent = saveErrorText(e);
  }
}

function lampFiles() {
  const base = slug(creator.name());
  const D = creator && creator.design;
  if (!D || creator.special || D.floor !== 'lamp' || !(D.lampFoot || D.lampDiffuser)) return null;
  const { params, strand } = lampParams(D, state.nozzle);
  const fit = lampFit(params, { nozzle: state.nozzle }, { strand });
  if (!fit) return null;
  const out = [];
  if (D.lampFoot && fit.foot) out.push({ name: `${base}_fuss.stl`, data: footSTL(fit, D.lampFootHeight).bytes });
  if (D.lampDiffuser && fit.diffusor) out.push({ name: `${base}_diffusor.stl`, data: diffusorSTL(fit, lampDiffuserHeight(D, fit)).bytes });
  return out.length ? out : null;
}

function stlJob() {
  const D = creator && creator.design;
  if (!D || creator.special) return null;
  const params = spiralParams(D, { nozzle: state.nozzle });
  if (STRAND_MODES.has(modeFor(D.mode, state.nozzle))) Object.assign(params, floorParams(D, state.nozzle));
  return { params, still: modeFor(D.mode, state.nozzle) === 'smooth' };
}
function stlOpts() {
  const fill = store.get('sliceup.stlfill', 'shell') === 'solid' ? 'solid' : 'shell';
  const wall = Math.min(STL_WALL_MAX, Math.max(STL_WALL_MIN, Math.round(10 * (Number(store.get('sliceup.stlwall', 2)) || 2)) / 10));
  return { fill, wall };
}
function stlBox(open) {
  $('stlbox').hidden = !open;
  $('stl').setAttribute('aria-expanded', String(open));
  if (open) stlOptsUI();
}
function stlOptsUI() {
  const { fill, wall } = stlOpts();
  for (const b of document.querySelectorAll('#stlfill button')) b.setAttribute('aria-pressed', String(b.dataset.fill === fill));
  $('stlwall-f').hidden = fill === 'solid';
  if (document.activeElement !== $('stlwall')) $('stlwall').value = wall;
}
async function saveSTL() {
  const job = stlJob();
  if (!job) return;
  $('saveinfo').textContent = tr('STL wird gebaut ...');
  try {
    const { fill, wall } = stlOpts();
    const { bytes } = spiralSTL(job.params, { nozzle: state.nozzle, material: state.material }, { fill, wall });
    const name = `${slug(creator.name())}_${fill === 'solid' ? 'voll' : `hohl_${String(wall).replace('.', '_')}mm`}.stl`;
    saveFailCode = null;
    const how = window.claude ? await offerFile(name.replace(/\.stl$/, '_stl.zip'), await zipPacked([{ name, data: bytes }]), 'application/zip') : await offerFile(name, bytes, 'model/stl');
    const note = job.still ? '' : tr(' Nur die Form, ohne den Effekt der Druckart.');
    $('saveinfo').textContent = (how === 'saved' ? tr('{name} liegt im Zip.', { name }) : tr('STL gespeichert: {name}.', { name })) + note;
  } catch (e) {
    $('saveinfo').textContent = tr('STL ging nicht: {msg}', { msg: tMsg(String((e && e.message) || e)) });
  }
}

async function saveText(name, text) {
  const data = new TextEncoder().encode(text);
  if (window.claude && (await window.claude.use('downloads'))) return offerFile(name.replace(/\.json$/, '.zip'), writeZip([{ name, data, store: true }]), 'application/zip');
  return offerFile(name, data, 'application/json');
}
function openText(accept) {
  return new Promise(resolve => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = `${accept},.zip`;
    inp.addEventListener('change', async () => {
      const f = inp.files && inp.files[0];
      if (!f) return resolve(null);
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
        const dv = new DataView(bytes.buffer);
        const nameLen = dv.getUint16(26, true), extraLen = dv.getUint16(28, true), size = dv.getUint32(18, true);
        return resolve(new TextDecoder().decode(bytes.subarray(30 + nameLen + extraLen, 30 + nameLen + extraLen + size)));
      }
      resolve(new TextDecoder().decode(bytes));
    });
    inp.click();
  });
}

function bambuFields() {
  const bambu = isBambuKey(state.printer);
  $('plate-f').hidden = !bambu;
  $('detection-f').hidden = !bambu;
  $('settings').hidden = !bambu;
}

function nozzleOptions() {
  const list = (PRINTERS.find(p => p.key === state.printer) || PRINTERS[0]).nozzles;
  if (!list.some(n => Math.abs(n - state.nozzle) < 1e-9)) state.nozzle = list[0];
  fillSelect($('nozzle'), list.map(n => [n, tr('Düse {n}', { n })]), state.nozzle);
  const pr = PRINTERS.find(p => p.key === state.printer) || PRINTERS[0];
  const mats = MATERIALS.filter(([m]) => (!pr.materials || pr.materials.includes(m)) && materialAllowed(m, state.printer, state.nozzle));
  if (!mats.some(([m]) => m === state.material)) state.material = mats[0][0];
  fillSelect($('material'), mats, state.material);
}

function setView(v) {
  state.view = v;
  store.set('sliceup.view', v);
  document.body.dataset.view = v;
  viewer.setView(v);
  creator.setView(v);
  for (const b of document.querySelectorAll('#viewseg button')) b.setAttribute('aria-pressed', String(b.dataset.view === v));
  const form = v === 'form';
  $('hud').hidden = form;
  $('hint').hidden = !form;
  $('overhang-f').hidden = !form;
  for (const id of ['colormode-f', 'legend', 'travel-f']) $(id).hidden = form;
  if (form) stopPlay();
  legend();
}

function paintColors() {
  const box = $('colors');
  const cur = creator.color();
  box.innerHTML = '';
  box.classList.remove('open');
  const now = document.createElement('button');
  now.type = 'button'; now.className = 'cur'; now.style.setProperty('--c', cur); now.title = tr('Filamentfarbe'); now.setAttribute('aria-label', tr('Filamentfarbe wählen'));
  now.addEventListener('click', () => box.classList.toggle('open'));
  box.appendChild(now);
  for (const c of SWATCH_COLORS) {
    const b = document.createElement('button');
    b.type = 'button'; b.style.setProperty('--c', c); b.title = c; b.setAttribute('aria-label', tr('Farbe {c}', { c }));
    b.setAttribute('aria-pressed', String(c.toLowerCase() === String(cur).toLowerCase()));
    b.addEventListener('click', () => setColor(c));
    box.appendChild(b);
  }
  const lab = document.createElement('label');
  lab.title = tr('eigene Farbe');
  const inp = document.createElement('input');
  inp.type = 'color'; inp.value = cur; inp.setAttribute('aria-label', tr('eigene Farbe'));
  inp.addEventListener('input', () => viewer.setFilament(inp.value));
  inp.addEventListener('change', () => setColor(inp.value));
  lab.appendChild(inp);
  box.appendChild(lab);
  viewer.setFilament(cur);
}
function setColor(c) {
  creator.setColor(c);
  paintColors();
  if (viewer.colorMode !== 'Filament') { $('colormode').value = 'Filament'; viewer.setColorMode('Filament'); legend(); }
}

const PLAY_SPEEDS = [[0.25, '¼×'], [0.5, '½×'], [1, '1×'], [2, '2×'], [4, '4×'], [8, '8×']];
const PLAY_ICON = '<svg viewBox="0 0 16 16"><path d="M5 3.5v9l7.5-4.5z"/></svg>';
const PAUSE_ICON = '<svg viewBox="0 0 16 16"><path d="M4.5 3h2.5v10H4.5zM9 3h2.5v10H9z"/></svg>';
let playRaf = 0;
function stopPlay() { if (playRaf) cancelAnimationFrame(playRaf); playRaf = 0; $('play').setAttribute('aria-pressed', 'false'); $('play').innerHTML = PLAY_ICON; $('play').title = tr('Druck abspielen'); }
function togglePlay() {
  if (playRaf) return stopPlay();
  const L = viewer.layers;
  if (!L || !L.length) return;
  $('play').setAttribute('aria-pressed', 'true');
  $('play').innerHTML = PAUSE_ICON;
  $('play').title = tr('Anhalten');
  const rate = L.length / (Math.min(24, Math.max(8, L.length / 40)) * 1000);
  const atEnd = Number($('layer').value) >= L.length - 1 && Number($('frac').value) >= 1000;
  let pos = atEnd ? 0 : Number($('layer').value), last = performance.now();
  const step = now => {
    pos += (now - last) * rate * (Number($('playspeed').value) || 1);
    last = now;
    const idx = Math.min(L.length - 1, Math.floor(pos)), frac = pos >= L.length ? 1 : pos - idx;
    $('layer').value = idx; $('frac').value = Math.round(frac * 1000);
    updateVisible();
    if (pos >= L.length) { stopPlay(); return; }
    playRaf = requestAnimationFrame(step);
  };
  playRaf = requestAnimationFrame(step);
}

const SUN_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3"/><path d="M8 1.2v1.6M8 13.2v1.6M1.2 8h1.6M13.2 8h1.6M3.2 3.2l1.1 1.1M11.7 11.7l1.1 1.1M3.2 12.8l1.1-1.1M11.7 4.3l1.1-1.1"/></svg>';
const MOON_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.2 9.6A5.6 5.6 0 0 1 6.4 2.8a5.6 5.6 0 1 0 6.8 6.8z"/></svg>';
function reportSettings() {
  const pr = PRINTERS.find(p => p.key === state.printer);
  const job = creator.job();
  const st = result && result.stats;
  const plate = PLATES.find(([k]) => k === state.plate);
  return {
    version: VERSION, name: creator.name(), printer: state.printer, printerLabel: pr ? tr(pr.label) : state.printer, untested: !!(pr && pr.untested),
    nozzle: state.nozzle, material: state.material, plateKey: state.plate, plate: plate ? tr(plate[1]) : state.plate, detection: state.detection,
    mode: ({ smooth: 'Still', swell: 'Sinus', vortex: 'Vortex', lace: 'Wave', mesh: 'Wave' })[creator.design.mode] || creator.design.mode, design: creator.design, params: job.params, options: job.options || null,
    stats: st ? { layers: st.layers, nozzleTemp: st.nozzleTemp, bedTemp: st.bedTemp, weight: +st.filamentWeight.toFixed(1), minutes: Math.round(st.totalSec / 60), height: st.top != null ? Math.round(st.top) : null, maxFlow: +st.maxFlowRate.toFixed(1) } : null,
    notes: st ? printNotes(st) : []
  };
}

function themeNow() {
  const a = document.documentElement.dataset.theme;
  if (a === 'dark' || a === 'light') return a;
  return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function themeButton() {
  const dark = themeNow() === 'dark';
  const b = $('theme');
  b.innerHTML = dark ? SUN_ICON : MOON_ICON;
  b.title = dark ? tr('Hell') : tr('Dunkel');
  b.setAttribute('aria-label', dark ? tr('Helle Ansicht') : tr('Dunkle Ansicht'));
  b.setAttribute('aria-pressed', String(dark));
}
function applyTheme() {
  themeButton();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--sky').trim() || '#edf3fb');
  const profile = profiles[state.printer];
  if (viewer && profile) viewer.setBed(bedArea(profile), cssColor('--grid'), cssColor('--bed'));
  if (creator) creator.repaint();
}
function toggleTheme() {
  const next = themeNow() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  store.set('sliceup.theme', next);
  applyTheme();
}

function applyStatic() {
  for (const e of document.querySelectorAll('[data-i18n]')) e.textContent = tr(e.dataset.i18n);
  for (const e of document.querySelectorAll('[data-i18n-title]')) e.title = tr(e.dataset.i18nTitle);
  for (const e of document.querySelectorAll('[data-i18n-aria]')) e.setAttribute('aria-label', tr(e.dataset.i18nAria));
  const lb = $('lang');
  lb.textContent = getLang() === 'de' ? 'EN' : 'DE';
  lb.title = getLang() === 'de' ? 'English' : 'Deutsch';
  lb.setAttribute('aria-label', getLang() === 'de' ? 'Switch to English' : 'Auf Deutsch umschalten');
  lb.setAttribute('lang', getLang() === 'de' ? 'en' : 'de');
  themeButton();
}
function applyLang() {
  applyStatic();
  fillSelect($('printer'), printerItems(), state.printer);
  nozzleOptions();
  fillSelect($('plate'), PLATES.map(([k, v]) => [k, tr(v)]), state.plate);
  fillSelect($('colormode'), COLOR_MODES.map(m => [m, tr(COLOR_LABEL[m] || m)]), viewer.colorMode);
  $('play').title = playRaf ? tr('Anhalten') : tr('Druck abspielen');
  creator.relabel();
  paintColors();
  if (!$('lampsave').hidden) lampButton();
  if (busy) setBusy(true);
  if (lastError) { const b = busy; showError(lastError); if (b) setBusy(true); }
  else if (result && !busy) { const off = $('save').disabled; showStats(result); if (stale || off) $('save').disabled = true; }
  legend();
  updateVisible();
}

function init() {
  startGlass();
  applyStatic();
  applyTheme();
  $('version').textContent = VERSION;
  viewer = new PathViewer($('view'));
  gen = new Generator();
  syncCustom();
  if (!PRINTERS.some(p => p.key === state.printer)) state.printer = 'BAMBU_X2D';
  if (!MATERIALS.some(([m]) => m === state.material)) state.material = 'PLA';
  fillSelect($('printer'), printerItems(), state.printer);
  viewer.setTravel(false);
  nozzleOptions();
  bambuFields();
  fillSelect($('plate'), PLATES.map(([k, v]) => [k, tr(v)]), state.plate);
  fillSelect($('colormode'), COLOR_MODES.map(m => [m, tr(COLOR_LABEL[m] || m)]), viewer.colorMode);
  fillSelect($('playspeed'), PLAY_SPEEDS, store.get('sliceup.playspeed', 1));
  $('playspeed').addEventListener('change', () => store.set('sliceup.playspeed', Number($('playspeed').value)));

  creator = createCreator({
    panel: $('creator'), viewer, hintEl: $('hint'),
    onJob: () => { paintColors(); run({ keepView: true }); },
    getCtx: () => ({ nozzle: state.nozzle, material: state.material, printer: state.printer, center: profiles[state.printer] ? bedCenter(profiles[state.printer]) : null }),
    getBed: bedLimits,
    saveFile: saveText, openFile: openText,
    rasterEl: $('rasterbar'),
    onWave: () => { if (state.view !== 'bahn') setView('bahn'); }
  });

  for (const b of document.querySelectorAll('#viewseg button')) b.addEventListener('click', () => { if (b.dataset.view !== state.view) viewer.crossfade(); setView(b.dataset.view); });
  $('overhang').checked = creator.overhang;
  $('overhang').addEventListener('change', e => creator.setOverhang(e.target.checked));
  creator.setOverhang(creator.overhang);

  const printerImport = createPrinterImport({
    saveFile: (name, data, type) => offerFile(name, data, type),
    onAdded: (p, nozzle) => {
      syncCustom();
      state.printer = p.schluessel; state.nozzle = nozzle;
      fillSelect($('printer'), printerItems(), state.printer);
      store.set('sliceup.printer', state.printer); markStale(); bambuFields(); nozzleOptions(); store.set('sliceup.nozzle', state.nozzle); store.set('sliceup.material', state.material); printerChanged({ frame: true });
    },
    onRemoved: key => {
      delete profiles[key];
      syncCustom();
      const was = state.printer === key;
      if (was) state.printer = 'BAMBU_X2D';
      fillSelect($('printer'), printerItems(), state.printer);
      if (was) { store.set('sliceup.printer', state.printer); markStale(); bambuFields(); nozzleOptions(); printerChanged({ frame: true }); }
    }
  });
  onLang(printerImport.retext);
  $('printer').addEventListener('change', e => {
    if (e.target.value === IMPORT_KEY) { e.target.value = state.printer; printerImport.open(); return; }
    state.printer = e.target.value; store.set('sliceup.printer', state.printer); markStale(); bambuFields(); nozzleOptions(); store.set('sliceup.nozzle', state.nozzle); store.set('sliceup.material', state.material); printerChanged({ frame: true });
  });
  $('nozzle').addEventListener('change', e => { state.nozzle = Number(e.target.value); store.set('sliceup.nozzle', state.nozzle); nozzleOptions(); store.set('sliceup.material', state.material); printerChanged({ keepView: true }); });
  $('material').addEventListener('change', e => { state.material = e.target.value; store.set('sliceup.material', state.material); printerChanged({ keepView: true }); });
  $('plate').addEventListener('change', e => { state.plate = e.target.value; run({ keepView: true }); });
  $('detection').addEventListener('change', e => { state.detection = e.target.checked; run({ keepView: true }); });
  $('layer').addEventListener('input', () => { stopPlay(); $('frac').value = 1000; updateVisible(); });
  $('frac').addEventListener('input', () => { stopPlay(); updateVisible(); });
  $('play').addEventListener('click', togglePlay);
  $('travel').addEventListener('change', e => viewer.setTravel(e.target.checked));
  $('colormode').addEventListener('change', e => { viewer.crossfade(); viewer.setColorMode(e.target.value); legend(); });
  $('fit').addEventListener('click', () => { if (state.view === 'form') creator.frameBody(); else viewer.frame(); });
  $('save').addEventListener('click', () => {
    if (store.get('sliceup.safetyok', '') === '1') return save();
    $('safetyskip').checked = false;
    $('safetydlg').showModal();
  });
  $('safetyno').addEventListener('click', () => $('safetydlg').close());
  $('safetyok').addEventListener('click', () => {
    if ($('safetyskip').checked) store.set('sliceup.safetyok', '1');
    $('safetydlg').close();
    save();
  });
  $('stl').addEventListener('click', () => stlBox($('stlbox').hidden));
  $('stlcancel').addEventListener('click', () => stlBox(false));
  $('stlgo').addEventListener('click', async () => { store.set('sliceup.stlwall', $('stlwall').value); stlBox(false); await saveSTL(); });
  for (const b of document.querySelectorAll('#stlfill button')) b.addEventListener('click', () => { store.set('sliceup.stlfill', b.dataset.fill); stlOptsUI(); });
  $('stlwall').addEventListener('change', () => { store.set('sliceup.stlwall', $('stlwall').value); $('stlwall').value = stlOpts().wall; });
  stlOptsUI();
  $('lampsave').addEventListener('click', saveLamp);
  $('lang').addEventListener('click', () => setLang(getLang() === 'de' ? 'en' : 'de'));
  $('theme').addEventListener('click', toggleTheme);
  const report = createReport({ button: $('report'), getSettings: reportSettings, knowledge: WISSEN, saveSkill: () => offerFile('sliceup_skill.zip', writeZip([{ name: 'sliceup/SKILL.md', data: new TextEncoder().encode(WISSEN), store: true }]), 'application/zip') });
  const about = createAbout({ button: $('about') });
  window.addEventListener('sliceup-about', () => about.open());
  onLang(report.retext);
  onLang(applyLang);
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme); } catch { }

  window.__sliceup = { state, creator, viewer, gen };
  loadProfile(state.printer).catch(() => null).then(() => {
    const profile = profiles[state.printer];
    if (profile) viewer.setBed(bedArea(profile), cssColor('--grid'), cssColor('--bed'));
    creator.activate(true);
    creator.refresh({ frame: true });
    $('colormode').value = 'Filament'; viewer.setColorMode('Filament');
    paintColors();
    setView('form');
    creator.frameBody();
    return run({ keepView: true });
  }).finally(() => { window.dispatchEvent(new Event('sliceup-ready')); startMotion(); });
}

init();
