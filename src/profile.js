import { PLATES, PLATE_ALIASES, DEFAULT_PLATE, LIMITS, MATERIALS, baseMaterial } from './constants.js';
import { isX2D, x2dHeaters, retargetX2DTemps, x2dPlateTrim, x2dStartTail, x2dEndCode, X2D_MACHINE_LIMITS } from './x2d.js';

export const KNOWN_PLACEHOLDERS = Object.freeze([
  'NOZZLE_TEMP', 'BED_TEMP', 'LAYER_COUNT', 'Z_LIFT', 'Z_PARK', 'Z_PARK_LOW', 'FAN_START_LAYER', 'FAN_PWM',
  'BBOX_MIN_X', 'BBOX_MIN_Y', 'BBOX_MAX_X', 'BBOX_MAX_Y', 'BBOX_MAX_Z',
  'PRINT_BED_MAX', 'PRINT_BED_SIZE', 'FL_PRINT_MIN', 'FL_PRINT_MAX', 'FL_PRINT_SIZE'
]);

const PRINTER_CODES = Object.freeze({
  A1MINI: 'A1M', CUSTOM: 'A1', BAMBU_X1C: 'X1C', BAMBU_X2D: 'X2D', BAMBU_X2DR: 'X2D', BAMBU_P2S: 'P2S',
  BAMBU_A2L: 'A2L', BAMBU_H2C: 'H2C', BAMBU_H2D: 'H2D'
});

export const nozzleKey = n => Number(n).toFixed(1);

export function isBambu(profile) {
  const k = profile.schluessel;
  return profile.flavor === 'bambu' || k === 'A1' || k === 'A1MINI' || k === 'P1S' || k === 'H2S' ||
    (typeof k === 'string' && k.startsWith('BAMBU_'));
}

export const isKlipper = profile => profile.flavor === 'klipper';
export const isGeneric = profile => ['klipper', 'marlin', 'reprap'].includes(profile.flavor);

export const isA1Family = profile => profile.schluessel === 'A1' || profile.schluessel === 'A1MINI';

export function printerCode(profile) {
  return PRINTER_CODES[profile.schluessel] || profile.schluessel;
}

export function extruderArea(profile) {
  const s = profile.druckbarer_bereich_extruder;
  if (typeof s !== 'string' || !s.includes('#')) return null;
  const polys = s.split('#');
  const idx = profile.extruder === 'rechts' ? 1 : 0;
  const pts = (polys[idx] || '').split(',').map(p => p.split('x').map(Number)).filter(p => p.length === 2 && p.every(Number.isFinite));
  if (pts.length < 3) return null;
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

export function buildVolume(profile) {
  const b = profile.bauraum;
  if (!b || !(b.x > 0 && b.y > 0 && b.z > 0)) throw new Error(`Profil ${profile.schluessel}: bauraum fehlt`);
  const a = extruderArea(profile);
  const ex = excludeAreas(profile);
  const out = a ? { x: a.maxX, y: a.maxY, z: b.z } : { x: b.x, y: b.y, z: b.z };
  if (a && a.minX !== 0) out.minX = a.minX;
  if (a && a.minY !== 0) out.minY = a.minY;
  if (ex.length) out.exclude = ex;
  return out;
}

export function excludeAreas(profile) {
  const cb = profile.config_block;
  let raw = null;
  if (cb && cb.bloecke) {
    for (const list of Object.values(cb.bloecke)) {
      const hit = Array.isArray(list) && list.find(([k]) => k === 'bed_exclude_area');
      if (hit) { raw = hit[1]; break; }
    }
  }
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const rects = [];
  for (const poly of raw.split('#')) {
    const pts = poly.split(',').map(p => p.split('x').map(Number)).filter(p => p.length === 2 && p.every(Number.isFinite));
    if (pts.length < 3) continue;
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const r = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
    if (r.maxX > r.minX && r.maxY > r.minY) rects.push(r);
  }
  return rects;
}

export function bedCenter(profile) {
  const bv = buildVolume(profile);
  const c = profile.bettmitte;
  if (c && Number.isFinite(c.x) && Number.isFinite(c.y)) return { x: c.x, y: c.y };
  return { x: ((bv.minX || 0) + bv.x) / 2, y: ((bv.minY || 0) + bv.y) / 2 };
}

export function normalizePlate(plate) {
  if (plate == null || plate === '') return DEFAULT_PLATE;
  if (PLATES[plate]) return plate;
  const a = PLATE_ALIASES[String(plate).toLowerCase()];
  if (a) return a;
  throw new Error(`Unbekannte Platte: ${plate}. Erlaubt: ${Object.keys(PLATES).join(', ')}`);
}

export function getTemplates(profile, nozzle, material) {
  const nk = nozzleKey(nozzle);
  const byNozzle = profile.gcode && profile.gcode[nk];
  if (!byNozzle) throw new Error(`Profil ${profile.schluessel}: keine Vorlage fuer Duese ${nk} (vorhanden: ${Object.keys(profile.gcode || {}).join(', ')})`);
  const own = byNozzle[material];
  const base = baseMaterial(material);
  const t = own || byNozzle[base];
  if (!t) throw new Error(`Profil ${profile.schluessel}: keine Vorlage fuer ${material} mit Duese ${nk}`);
  if (typeof t.start !== 'string' || typeof t.end !== 'string') throw new Error(`Profil ${profile.schluessel}: Vorlage ${nk} ${material} unvollstaendig`);
  if (own || base === material) return { start: t.start, end: t.end, source: t.quelle || '', refMaterial: material, derived: false };
  return {
    start: deriveTemplate(t.start, base, material),
    end: deriveTemplate(t.end, base, material),
    source: `${t.quelle || ''} (von ${base} abgeleitet)`,
    refMaterial: base,
    derived: true
  };
}

export function deriveTemplate(text, from, to) {
  const a = MATERIALS[from], b = MATERIALS[to];
  if (!a || !b) return text;
  const k = Math.min(1, b.refMaxVolumetricSpeed / refTemplateFlow(text, a));
  const sc = v => String(+(parseFloat(v) * k).toFixed(3));
  const lines = text.split('\n');
  const out = lines.map((ln, i) => {
    let l = ln.replace(new RegExp(`set_filament_type:${from}\\b`, 'g'), `set_filament_type:${to}`);
    if (b.flushTemp) l = l.replace(/^(\s*M620\.1 E F[\d.]+ T)(\d+)/, `$1${b.flushTemp}`).replace(/^(\s*M620\.10 A[01] F[\d.]+ H[\d.]+ T)(\d+)/, `$1${b.flushTemp}`);
    l = l.replace(/^(\s*M620\.1 E F)([\d.]+)/, (m, p, v) => p + sc(v));
    l = l.replace(/^(\s*M620\.10 A[01] F)([\d.]+)/, (m, p, v) => p + sc(v));
    l = l.replace(/^(\s*M98[34](?:\.\d)? .*?F)([\d.]+)/, (m, p, v) => p + sc(v));
    l = l.replace(/^(\s*G0 X[\d.]+ E[\d.]+\s+F)([\d.]+)/, (m, p, v) => p + sc(v));
    l = l.replace(/^(\s*G130 .*?F)([\d.]+)/, (m, p, v) => p + sc(v));
    if (/^\s*G1 E10 F[\d.]+\s*$/.test(l) && /^\s*M983 /.test(lines[i + 1] || '')) l = l.replace(/F([\d.]+)/, (m, v) => 'F' + sc(v));
    if (b.type === 'TPU') {
      if (/^\s*G1 E-3 F1800\s*$/.test(l) && /M83\s*$/.test(lines[i - 1] || '')) l = l.replace(/G1/, ';G1') + ' ; sliceup: TPU ohne Rueckzug';
      l = l.replace(/^(\s*)M1015\.3 S0\s*;.*$/, (m, sp) => `${sp}M1015.3 S1 H${nozzleOf(lines)};enable tpu clog detect`);
      l = l.replace(/^(\s*)M1015\.4 S1 K1 (H[\d.]+)\s*;.*$/, (m, sp, h) => `${sp}M1015.4 S0 K0 ${h} ;disable E air printing detect`);
    }
    return l;
  });
  return out.join('\n');
}

function nozzleOf(lines) {
  for (const l of lines) { const m = l.match(/^\s*M1015\.4 .*H([\d.]+)/); if (m) return m[1]; }
  return '0.4';
}

function refTemplateFlow(text, mat) {
  const m983 = text.match(/M983 F([\d.]+)/);
  if (m983) return parseFloat(m983[1]) * Math.PI * 0.875 * 0.875;
  const m62010 = text.match(/M620\.10 A0 F([\d.]+)/);
  if (m62010) return parseFloat(m62010[1]) / 60 * Math.PI * 0.875 * 0.875;
  return mat.refMaxVolumetricSpeed;
}

export function retractSpec(profile, nozzle) {
  const row = profile.retract || {};
  const cell = row[nozzleKey(nozzle)] || row['0.8'] || null;
  const num = v => (v == null || v === 'nil' || v === '' ? NaN : parseFloat(String(v).split(',')[0]));
  let len = cell ? num(cell.length > 4 && cell[4] != null ? cell[4] : cell[0]) : NaN;
  if (!Number.isFinite(len) && cell) len = num(cell[0]);
  let speed = cell ? num(cell[1]) : NaN;
  let de = cell ? num(cell[2]) : NaN;
  let hop = cell ? num(cell[3]) : NaN;
  if (!Number.isFinite(len)) len = 0.8;
  if (!Number.isFinite(speed) || speed <= 0) speed = 30;
  if (!Number.isFinite(de) || de <= 0) de = speed;
  if (!Number.isFinite(hop) || hop < 0) hop = 0.4;
  if (len <= 0) return null;
  return { len: +len.toFixed(3), speedF: Math.round(speed * 60), deSpeedF: Math.round(de * 60), hop: +hop.toFixed(3) };
}

export function configBlockEntries(profile, nozzle, material) {
  const cb = profile.config_block;
  if (!cb || !cb.bloecke) return null;
  const list = cb.bloecke[`${nozzleKey(nozzle)} ${material}`] || cb.bloecke[`${nozzleKey(nozzle)} ${baseMaterial(material)}`];
  return Array.isArray(list) ? list.map(([k, v]) => [k, v]) : null;
}

export function configHeader(profile, nozzle, material) {
  const cb = profile.config_block;
  const combo = `${nozzleKey(nozzle)} ${baseMaterial(material)}`;
  return (cb && cb.kopf_je_kombination && cb.kopf_je_kombination[combo]) || (cb && cb.kopf) || null;
}

export function profileMaxFlow(profile, nozzle, material) {
  if (Number.isFinite(profile.max_flow) && profile.max_flow > 0) return profile.max_flow;
  const e = configBlockEntries(profile, nozzle, material);
  if (!e) return null;
  const hit = e.find(([k]) => k === 'filament_max_volumetric_speed');
  const v = hit ? parseFloat(String(hit[1]).split(',')[0]) : NaN;
  return Number.isFinite(v) && v > 0 ? v : null;
}

export function placeholderValues({ profile, nozzleTemp, bedTemp, layerCount, top, bbox, firstLayer = null, fanStartLayer = 2, fanPercent = 100 }) {
  const bv = buildVolume(profile);
  const zLift = Math.min(top + LIMITS.zEndClearance, bv.z);
  const zPark = Math.min(top + LIMITS.zParkClearance, bv.z);
  const zParkLow = Math.max(zPark - LIMITS.zParkLowDelta, zLift, Math.min(top + LIMITS.zEndMinClearance, bv.z));
  const plate = profile.platte || bv;
  const f3 = v => v.toFixed(3);
  const fl = firstLayer || bbox;
  return {
    NOZZLE_TEMP: String(Math.round(nozzleTemp)),
    BED_TEMP: String(Math.round(bedTemp)),
    LAYER_COUNT: String(layerCount),
    Z_LIFT: zLift.toFixed(2),
    Z_PARK: zPark.toFixed(2),
    Z_PARK_LOW: zParkLow.toFixed(2),
    FAN_START_LAYER: String(fanStartLayer),
    FAN_PWM: String(Math.round(fanPercent * 2.55)),
    BBOX_MIN_X: bbox.minX.toFixed(5), BBOX_MIN_Y: bbox.minY.toFixed(5),
    BBOX_MAX_X: bbox.maxX.toFixed(5), BBOX_MAX_Y: bbox.maxY.toFixed(5),
    BBOX_MAX_Z: top.toFixed(2),
    PRINT_BED_MAX: `${plate.x},${plate.y}`,
    PRINT_BED_SIZE: `${plate.x},${plate.y}`,
    FL_PRINT_MIN: `${f3(fl.minX)},${f3(fl.minY)}`,
    FL_PRINT_MAX: `${f3(fl.maxX)},${f3(fl.maxY)}`,
    FL_PRINT_SIZE: `${f3(fl.maxX - fl.minX)},${f3(fl.maxY - fl.minY)}`,
    _num: {
      NT: Math.round(nozzleTemp), BT: Math.round(bedTemp), TOP: top, LAYERS: layerCount,
      FLX0: fl.minX, FLY0: fl.minY, FLX1: fl.maxX, FLY1: fl.maxY
    }
  };
}

const EXPR_FUNCS = Object.freeze({
  min: Math.min, max: Math.max, int: Math.trunc, round: Math.round, ceil: Math.ceil, floor: Math.floor, abs: Math.abs
});
export function evalExpression(src, vars = {}) {
  const tok = src.match(/\s*(\d+\.?\d*|\.\d+|[A-Za-z_][A-Za-z0-9_]*|[-+*/%(),])/gy);
  if (!tok || tok.join('').length !== src.length) throw new Error(`Ausdruck nicht lesbar: ${src}`);
  const t = tok.map(x => x.trim());
  let i = 0;
  const peek = () => t[i];
  const eat = x => { if (t[i] !== x) throw new Error(`Ausdruck ${src}: ${x} erwartet`); i++; };
  const atom = () => {
    const x = t[i++];
    if (x === undefined) throw new Error(`Ausdruck ${src}: unvollstaendig`);
    if (x === '-') return -atom();
    if (x === '+') return atom();
    if (x === '(') { const v = sum(); eat(')'); return v; }
    if (/^[\d.]/.test(x)) return Number(x);
    if (peek() === '(') {
      const f = Object.hasOwn(EXPR_FUNCS, x) ? EXPR_FUNCS[x] : null;
      if (!f) throw new Error(`Ausdruck ${src}: Funktion ${x} unbekannt`);
      i++;
      const args = [];
      if (peek() !== ')') { args.push(sum()); while (peek() === ',') { i++; args.push(sum()); } }
      eat(')');
      return f(...args);
    }
    if (!Object.prototype.hasOwnProperty.call(vars, x) || !Number.isFinite(vars[x])) throw new Error(`Ausdruck ${src}: Wert ${x} unbekannt`);
    return vars[x];
  };
  const prod = () => {
    let v = atom();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = t[i++], r = atom();
      v = op === '*' ? v * r : op === '/' ? v / r : v % r;
    }
    return v;
  };
  function sum() {
    let v = prod();
    while (peek() === '+' || peek() === '-') { const op = t[i++], r = prod(); v = op === '+' ? v + r : v - r; }
    return v;
  }
  const v = sum();
  if (i !== t.length) throw new Error(`Ausdruck ${src}: Rest ${t.slice(i).join(' ')}`);
  if (!Number.isFinite(v)) throw new Error(`Ausdruck ${src}: kein Zahlenwert`);
  return v;
}
export const formatExpressionValue = v => (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(6))));

export function findPlaceholders(text) {
  return [...new Set((text.match(/\[[A-Z][A-Z0-9_]*\]/g) || []))];
}

const PLACEHOLDER_PARAMS = Object.freeze({
  NOZZLE_TEMP: { 'M620.10': 'P', 'M620.17': 'S', G150: 'T' }
});
const PLACEHOLDER_COMMANDS = Object.freeze({
  NOZZLE_TEMP: /^(;?\s*M10[49]|START_PRINT)$/,
  BED_TEMP: /^(;?\s*M1[49]0|START_PRINT)$/,
  Z_LIFT: /^;?\s*G[01]$/,
  Z_PARK: /^;?\s*G[01]$/,
  Z_PARK_LOW: /^;?\s*G[01]$/
});
export function checkPlaceholderUse(text, label = 'Vorlage') {
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    for (const m of lines[i].matchAll(/\[([A-Z_]+)\]/g)) {
      const allowed = PLACEHOLDER_COMMANDS[m[1]];
      if (!allowed) continue;
      const cmd = lines[i].trim().split(/\s+/)[0];
      const param = (PLACEHOLDER_PARAMS[m[1]] || {})[cmd.replace(/^;\s*/, '')];
      if (param && lines[i].includes(` ${param}[${m[1]}]`)) continue;
      if (/^[A-Z_][A-Z0-9_]*$/.test(cmd) && new RegExp(`\\b[A-Za-z_][A-Za-z0-9_]*=\\[${m[1]}\\]`).test(lines[i])) continue;
      if (!allowed.test(cmd)) throw new Error(`${label} Zeile ${i + 1}: Platzhalter [${m[1]}] im falschen Befehl: ${lines[i].trim()}`);
    }
  }
}

export function fixTemplateQuirks(tpl) {
  let fixed = 0;
  const out = tpl.replace(/^(\s*M106 S)\[NOZZLE_TEMP\]/gm, (m, head) => { fixed++; return head + '255'; });
  return { text: out, fixed };
}

export function substitutePlaceholders(text, values) {
  let out = text;
  for (const name of KNOWN_PLACEHOLDERS) {
    if (values[name] == null) continue;
    out = out.split(`[${name}]`).join(String(values[name]));
  }
  if (values.NOZZLE_TEMP != null) {
    out = out.replace(/\[NOZZLE_TEMP([+-]\d+)\]/g, (m, off) => String(Number(values.NOZZLE_TEMP) + Number(off)));
  }
  if (values._num) out = out.replace(/\[=([^\]\n]+)\]/g, (m, ex) => formatExpressionValue(evalExpression(ex, values._num)));
  const left = [...findPlaceholders(out), ...(out.match(/\[NOZZLE_TEMP[^\]\n]*\]|\[=[^\]\n]*\]/g) || [])];
  if (left.length) throw new Error(`Platzhalter nicht ersetzt: ${left.join(', ')}`);
  return out;
}

export function scaleBambuCaliStrip(tpl, nozzle) {
  const k = nozzle / 0.4;
  if (!(k > 1.0001)) return tpl;
  const num = (v, d) => { let t = v.toFixed(d).replace(/0+$/, '').replace(/\.$/, ''); return t.startsWith('0.') ? t.slice(1) : t; };
  return tpl.replace(/^(\s*G0 X[\d.]+ E)\.3742(\s+F)([\d.]+)/gm,
    (m, head, mid, f) => head + num(0.3742 * k, 4) + mid + num(parseFloat(f) / k, 3));
}

export function stripBambuAmsSequence(tpl) {
  const lines = tpl.split('\n'), out = [];
  let open = null;
  for (const line of lines) {
    if (open === null) {
      const m = /^\s*M620 S(\d+)A?(?=\s|;|$)/.exec(line);
      if (m) { open = m[1]; continue; }
      if (/^\s*M620\.6(?=\s|;|$)/.test(line)) continue;
      if (/^\s*;\s*pull back filament to AMS\s*$/i.test(line)) continue;
      out.push(line);
    } else if (new RegExp('^\\s*M621 S' + open + 'A?(?=\\s|;|$)').test(line)) open = null;
  }
  return open !== null ? tpl : out.join('\n');
}

export function setNozzleH(tpl, nozzle, { a1Family = false } = {}) {
  const cmds = a1Family ? '(?:M620\\.10|M1015\\.[34]|M983|M984)' : '(?:M620\\.10|M1015\\.[34])';
  const re = new RegExp(`^(\\s*${cmds}(?=\\s)[^\\n;]*?\\sH)[\\d.]+`, 'gm');
  return tpl.replace(re, `$1${Number(nozzle)}`);
}

export const A1_TEXTURED_TRIM = 'G29.1 Z-0.02 ; for Textured PEI Plate';
export function applyPlate(tpl, plate, { a1Family = false } = {}) {
  let out = tpl;
  const textured = plate === 'Textured PEI Plate';
  const trimRe = /^(\s*)G29\.1 Z-?[\d.]+ ; for Textured PEI Plate[ \t]*$/m;
  if (!textured) out = out.replace(trimRe, '$1G29.1 Z0 ; smooth plate: no textured z-trim');
  if (a1Family) {
    const markRe = /^;curr_bed_type=.*$/m;
    const hasTrim = /^\s*G29\.1 Z/m.test(out);
    if (markRe.test(out)) {
      const repl = `;curr_bed_type=${plate}` + (textured && !hasTrim ? `\n${A1_TEXTURED_TRIM}` : '');
      out = out.replace(markRe, repl);
    } else if (textured && !hasTrim) {
      const anchor = /^(\s*)M960 S1 P0\b/m;
      if (anchor.test(out)) {
        out = out.replace(anchor, `;curr_bed_type=${plate}\n${A1_TEXTURED_TRIM}\n$&`);
      }
    }
  }
  return out;
}

export const hasTexturedTrim = tpl => /^\s*G29\.1 Z-?[\d.]+ ; for Textured PEI Plate/m.test(tpl);

export function stripProgressLines(tpl) {
  let removed = 0;
  const out = tpl.split('\n').filter(l => {
    if (/^\s*M73 P[\d.]+ R[\d.]+\s*(;.*)?$/.test(l)) { removed++; return false; }
    return true;
  }).join('\n');
  return { text: out, removed };
}

export function stripFrameMarkers(tpl) {
  return tpl.split('\n').filter(l => !/^\s*;\s*EXECUTABLE_BLOCK_(START|END)\s*$/.test(l)).join('\n');
}

export function retargetReferenceTemps(tpl, refTemp, nozzleTemp) {
  const lines = tpl.split('\n');
  let changed = 0, differs = 0;
  const nextCode = i => { for (let k = i + 1; k < lines.length; k++) if (lines[k].trim()) return lines[k].trim(); return ''; };
  let dropBlock = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let m = /^(\s*)M109 S(\d+)\s*$/.exec(l);
    const hit = () => { changed++; if (nozzleTemp !== refTemp) differs++; };
    if (m && Number(m[2]) === refTemp) { lines[i] = `${m[1]}M109 S[NOZZLE_TEMP]`; hit(); continue; }
    if (m && Number(m[2]) === refTemp - 50 && /^G28 Z P0 T300/.test(nextCode(i))) {
      lines[i] = `${m[1]}M109 S${nozzleTemp - 50}`; hit(); continue;
    }
    m = /^(\s*)M109 S(\d+)(\s*;\s*drop nozzle temp.*)$/.exec(l);
    if (m && Number(m[2]) === refTemp - 20) { lines[i] = `${m[1]}M109 S${nozzleTemp - 20}${m[3]}`; hit(); dropBlock = true; continue; }
    if (dropBlock) {
      if (/^\s*M621\b/.test(l)) { dropBlock = false; continue; }
      m = /^(\s*)(M10[49]) S(\d+)(\s*(;.*)?)$/.exec(l);
      if (m && Number(m[3]) === refTemp - 40) { lines[i] = `${m[1]}${m[2]} S${nozzleTemp - 40}${m[4]}`; hit(); }
    }
  }
  return { text: lines.join('\n'), changed, differs };
}

export function raiseEndLift(tpl) {
  const lines = tpl.split('\n');
  const i = lines.findIndex(l => /^\s*G1 Z\[Z_LIFT\]\s+F900\b/.test(l));
  if (i < 0) return { text: tpl, changed: 0 };
  for (let k = i + 1; k < lines.length; k++) {
    const l = lines[k].replace(/;.*$/, '').trim();
    if (!l) continue;
    if (/^G[01]\s+[XY]/.test(l)) {
      lines[i] = lines[i].replace('[Z_LIFT]', '[Z_PARK_LOW]');
      return { text: lines.join('\n'), changed: 1 };
    }
    return { text: tpl, changed: 0 };
  }
  return { text: tpl, changed: 0 };
}

export function alignEndTemplate(tpl, { centerY = null } = {}) {
  const notes = [];
  let out = tpl;
  const liftRe = /^(\s*G1 Z)\[(Z_LIFT|Z_PARK_LOW)\](\s+F900\b)/m;
  const lm = liftRe.exec(out);
  if (lm && lm[2] !== 'Z_PARK_LOW') {
    out = out.replace(liftRe, '$1[Z_PARK_LOW]$3');
    notes.push('Endcode: erster Hub vor der Fahrt ueber das Bett auf Z_PARK_LOW statt Z_LIFT');
  }
  const parkRe = /^(\s*G1 Z\[Z_PARK\] F600[ \t]*\n\s*G1 Z)\[Z_PARK\]/m;
  if (parkRe.test(out)) {
    out = out.replace(parkRe, '$1[Z_PARK_LOW]');
    notes.push('Endcode: zweite Parkzeile auf Z_PARK_LOW wie in der offiziellen Vorlage');
  }
  if (centerY != null && Number.isFinite(centerY)) {
    const safeRe = /^(\s*G1 X0 Y)(-?[\d.]+)( F18000)/m;
    const sm = safeRe.exec(out);
    if (sm && Number(sm[2]) !== Number(centerY.toFixed(3))) {
      out = out.replace(safeRe, `$1${+centerY.toFixed(3)}$3`);
      notes.push(`Endcode: sichere Position Y ${+centerY.toFixed(3)} (Mitte der ersten Schicht) statt Y ${sm[2]}`);
    }
  }
  return { text: out, notes };
}

export function setLevelingArea(tpl, area) {
  if (!area) return { text: tpl, changed: 0 };
  const f = v => String(+v.toFixed(4));
  let changed = 0;
  const text = tpl.replace(/^(\s*G29(?: A[12]?|\.30) )X\S+ Y\S+ I\S+ J\S+/gm, (m, head) => {
    changed++;
    return `${head}X${f(area.minX)} Y${f(area.minY)} I${f(area.maxX - area.minX)} J${f(area.maxY - area.minY)}`;
  });
  return { text, changed };
}

const LIMIT_LINE = /^M20[1345]\s/;
export function findMachineLimits(profile, nozzle, material) {
  const nk = nozzleKey(nozzle);
  const combos = [];
  for (const [n, byMat] of Object.entries(profile.gcode || {})) {
    for (const [mat, t] of Object.entries(byMat || {})) {
      if (t && typeof t.start === 'string') combos.push({ n, mat, start: t.start });
    }
  }
  combos.sort((a, b) => ((b.n === nk) * 2 + (b.mat === material)) - ((a.n === nk) * 2 + (a.mat === material)));
  for (const c of combos) {
    const lines = c.start.split('\n').map(l => l.trim());
    const i = lines.findIndex(l => /^M201\s/.test(l));
    if (i < 0) continue;
    const block = [];
    for (let k = i; k < lines.length && LIMIT_LINE.test(lines[k]); k++) block.push(lines[k]);
    if (block.length === 4) return { lines: block, source: `${c.n} ${c.mat}` };
  }
  return null;
}

export function ensureMachineLimits(start, profile, nozzle, material) {
  if (/^\s*M201\s/m.test(start)) return { text: start, note: null };
  const found = findMachineLimits(profile, nozzle, material);
  if (!found) return { text: start, note: 'Warnung: Maschinengrenzen (M201 bis M205) fehlen in der Vorlage und in allen anderen Vorlagen des Druckers' };
  const fan = /^\s*M106 S0\s*$/m.test(start.split('\n').slice(0, 12).join('\n')) ? [] : ['M106 S0'];
  return { text: [...found.lines, ...fan, start].join('\n'), note: `Maschinengrenzen M201 bis M205 aus der Vorlage ${found.source} ergaenzt` };
}

export function ensureStudioMarkers(start, end) {
  const notes = [];
  let s = start, e = end;
  const sl = s.split('\n');
  const firstMove = sl.findIndex(l => /^\s*G[0-3]\b/.test(l));
  const head = firstMove < 0 ? sl : sl.slice(0, firstMove);
  if (!head.some(l => /^; FEATURE: /.test(l))) {
    let at = 0;
    for (let k = 0; k < sl.length && k < 12; k++) {
      if (LIMIT_LINE.test(sl[k].trim()) || /^M106 S0\s*$/.test(sl[k].trim()) || /^; =====.*=====\s*$/.test(sl[k].trim())) at = k + 1;
      else if (sl[k].trim()) break;
    }
    sl.splice(at, 0, '; FEATURE: Custom');
    s = sl.join('\n');
    notes.push('Startcode: "; FEATURE: Custom" ergaenzt');
  }
  if (!/^; MACHINE_START_GCODE_END\s*$/m.test(s)) {
    const lines = s.split('\n');
    const fil = lines.findIndex(l => /^; filament start gcode/.test(l));
    if (fil >= 0) lines.splice(fil, 0, '; MACHINE_START_GCODE_END');
    else lines.push('; MACHINE_START_GCODE_END');
    s = lines.join('\n');
    notes.push('Startcode: "; MACHINE_START_GCODE_END" ergaenzt');
  }
  if (!/^; MACHINE_END_GCODE_START\s*$/m.test(e)) {
    const lines = e.split('\n');
    const at = lines.findIndex(l => l.trim() && !/^; FEATURE: /.test(l));
    lines.splice(Math.max(0, at), 0, '; MACHINE_END_GCODE_START');
    e = lines.join('\n');
    notes.push('Endcode: "; MACHINE_END_GCODE_START" ergaenzt');
  }
  return { start: s, end: e, notes };
}

export function disableDetection(tpl) {
  let n = 0;
  const rules = [/^(\s*M981 S)1\b/gm, /^(\s*M1007 S)1\b/gm, /^(\s*M412 S)1\b/gm, /^(\s*M620\.3 W)1\b/gm, /^(\s*G392 S)1\b/gm];
  let out = tpl;
  for (const re of rules) out = out.replace(re, (m, head) => { n++; return `${head}0`; });
  out = out.replace(/^(\s*M1015\.4 )S1 K1\b/gm, (m, head) => { n++; return `${head}S0 K0`; });
  return { text: out, changed: n };
}

export function lastNozzleTemp(text, { activeTool = 0 } = {}) {
  let last = null;
  for (const l of text.split('\n')) {
    const m = /^\s*M10[49] S(\d+(?:\.\d+)?)\b/.exec(l);
    const t = /\bT(\d+)/.exec(l.split(';')[0]);
    if (m && (!t || Number(t[1]) === activeTool)) last = Number(m[1]);
  }
  return last;
}

export function prepareTemplates({ profile, nozzle, material, plate, values, stripAms = false, firstLayer = null, detection = true, top = null, endRetracted = false }) {
  const t = getTemplates(profile, nozzle, material);
  const notes = [];
  let start = stripFrameMarkers(t.start);
  let end = stripFrameMarkers(t.end);
  if (isBambu(profile)) {
    const a1 = isA1Family(profile);
    const before = start;
    if (!isX2D(profile)) start = applyPlate(start, plate, { a1Family: a1 });
    if (start !== before) notes.push(`Platte ${plate} im Startcode gesetzt`);
    if (a1 && plate === 'Textured PEI Plate' && !hasTexturedTrim(start)) {
      notes.push('Warnung: Z Trim fuer Textured PEI konnte nicht in den Startcode gesetzt werden');
    }
    start = setNozzleH(start, nozzle, { a1Family: a1 });
    if (a1) start = scaleBambuCaliStrip(start, Number(nozzle));
    if (stripAms) {
      start = stripBambuAmsSequence(start);
      end = stripBambuAmsSequence(end);
      notes.push('AMS Bloecke entfernt (Option stripAms)');
    }
    const s1 = stripProgressLines(start), s2 = stripProgressLines(end);
    start = s1.text; end = s2.text;
    if (s1.removed + s2.removed) notes.push(`M73 Fortschrittszeilen der Referenzdrucke aus den Vorlagen entfernt: ${s1.removed + s2.removed}`);
    const q1 = fixTemplateQuirks(start), q2 = fixTemplateQuirks(end);
    start = q1.text; end = q2.text;
    if (q1.fixed + q2.fixed) notes.push(`Vorlage: Luefter "M106 S[NOZZLE_TEMP]" auf "M106 S255" korrigiert (${q1.fixed + q2.fixed} Zeile)`);
    if (isX2D(profile)) {
      const x = prepareX2D({ profile, nozzle, start, material: t.refMaterial, plate, values, firstLayer, top, endRetracted });
      start = x.start; end = x.end;
      notes.push(...x.notes);
    }
    if (a1) {
      const ref = MATERIALS[t.refMaterial] && MATERIALS[t.refMaterial].nozzleTemp;
      const nt = Number(values.NOZZLE_TEMP);
      if (ref && Number.isFinite(nt)) {
        const r = retargetReferenceTemps(start, ref, nt);
        start = r.text;
        if (r.differs) notes.push(`Startcode: ${r.differs} feste Temperatur(en) des Referenzdrucks (${ref} Grad) auf die Duesentemperatur ${nt} umgestellt (wie die offizielle Vorlage)`);
      }
      const lv = setLevelingArea(start, firstLayer);
      start = lv.text;
      if (lv.changed) notes.push('Startcode: Bettnivellierung G29 A1 ueber die erste Schicht');
      const al = alignEndTemplate(end, { centerY: firstLayer ? (firstLayer.minY + firstLayer.maxY) / 2 : null });
      end = al.text;
      notes.push(...al.notes);
    }
    if (!a1 && !isX2D(profile)) {
      const lv = setLevelingArea(start, firstLayer);
      start = lv.text;
      if (lv.changed) notes.push(`Startcode: Bettnivellierung ueber die erste Schicht (${lv.changed} Zeilen)`);
      const lr = raiseEndLift(end);
      end = lr.text;
      if (lr.changed) notes.push('Endcode: Hub vor der Fahrt zur Parkposition auf Z_PARK_LOW statt Z_LIFT');
    }
    const ml = isX2D(profile) && !/^\s*M201\s/m.test(start)
      ? { text: [...X2D_MACHINE_LIMITS, start].join('\n'), note: 'Maschinengrenzen M201 bis M205 wie im X2D Export von Bambu Studio ergaenzt' }
      : ensureMachineLimits(start, profile, nozzle, t.refMaterial);
    start = ml.text;
    if (ml.note) notes.push(ml.note);
    const mk = ensureStudioMarkers(start, end);
    start = mk.start; end = mk.end;
    notes.push(...mk.notes);
    if (detection === false) {
      const d1 = disableDetection(start), d2 = disableDetection(end);
      start = d1.text; end = d2.text;
      notes.push(`Ueberwachungen ausgeschaltet (Spaghetti, Masse, Filamentende, Verhedderung): ${d1.changed + d2.changed} Zeile(n)`);
    }
  }
  checkPlaceholderUse(start, 'Startcode');
  checkPlaceholderUse(end, 'Endcode');
  start = substitutePlaceholders(start, values);
  end = substitutePlaceholders(end, values);
  if (t.derived) notes.push(`Start und Endcode aus der ${t.refMaterial} Vorlage abgeleitet: Filamenttyp ${material}, Temperaturen und Spuel und Kalibriertempi auf den ${material} Volumenstrom (${MATERIALS[material].refMaxVolumetricSpeed} mm3/s) umgestellt`);
  return { start, end, source: t.source, notes };
}

function prepareX2D({ profile, nozzle, start, material, plate, values, firstLayer, top: topExact, endRetracted = false }) {
  const notes = [];
  const ref = MATERIALS[material] && MATERIALS[material].nozzleTemp;
  const nt = Number(values.NOZZLE_TEMP);
  const r = retargetX2DTemps(start, ref, nt);
  start = r.text;
  if (r.changed && nt !== ref) notes.push(`Startcode: ${r.changed} Temperatur(en) des Referenzdrucks (${ref} Grad) auf ${nt} umgestellt (M104 .. A, G150 T, G383 T wie die Studio Vorlage)`);
  if (r.lFixed) notes.push(`Startcode: M620.17 L-1 auf L0 wie die Studio Vorlage bei einem Filament (${r.lFixed} Zeilen)`);
  const lv = setLevelingArea(start, firstLayer);
  start = lv.text;
  if (lv.changed) notes.push(`Startcode: Bettnivellierung G29 A1/A2 ueber die erste Schicht (${lv.changed} Zeilen)`);
  const tr = x2dPlateTrim(start, plate, Number(values.BED_TEMP));
  start = tr.text;
  if (tr.changed) notes.push(`Startcode: Z Trim "${tr.line}" fuer ${plate} bei ${values.BED_TEMP} Grad Bett`);
  else notes.push('Warnung: Z Trim Zeile (G29.1 .. ; for Textured PEI Plate) im X2D Startcode nicht gefunden');
  start = start.replace(/\s+$/, '') + '\n' + x2dStartTail(profile);
  const top = Number.isFinite(topExact) ? topExact : parseFloat(values.BBOX_MAX_Z);
  const end = x2dEndCode({ top, zMax: buildVolume(profile).z, retract: endRetracted ? null : retractSpec(profile, nozzle) });
  notes.push('Endcode: Studio X2D Endcode (02.08.02.61) statt der gekuerzten Profilfassung, erster Hub auf hoechste Z + 2 mm');
  return { start, end, notes };
}

export function activeHeater(profile) {
  return isX2D(profile) ? x2dHeaters(profile).active : 0;
}
