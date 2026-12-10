import { MATERIALS, PLATES } from './constants.js';
import { writeZip, toBytes } from './zip.js';
import { md5Hex } from './md5.js';

const ORDER = [
  '[Content_Types].xml', 'Metadata/plate_1.png', 'Metadata/plate_1_small.png', 'Metadata/plate_no_light_1.png',
  'Metadata/top_1.png', 'Metadata/pick_1.png', 'Metadata/plate_1.json', '3D/3dmodel.model',
  'Metadata/project_settings.config', 'Metadata/plate_1.gcode.md5', 'Metadata/plate_1.gcode',
  'Metadata/_rels/model_settings.config.rels', 'Metadata/model_settings.config', 'Metadata/cut_information.xml',
  'Metadata/slice_info.config', 'Metadata/filament_sequence.json', '_rels/.rels'
];
const PNG = new Set(['Metadata/plate_1.png', 'Metadata/plate_1_small.png', 'Metadata/plate_no_light_1.png', 'Metadata/top_1.png', 'Metadata/pick_1.png']);

const FILAMENT = {
  PLA: { column: 1, idx: 'GFL99', type: 'PLA' },
  PETG: { column: 2, idx: 'GFG99', type: 'PETG' },
  TPU: { column: 1, idx: 'GFU99', type: 'TPU', settings: 'Generic TPU', vendor: 'Generic' },
  ABS: { column: 1, idx: 'GFB99', type: 'ABS', settings: 'Generic ABS', vendor: 'Generic' },
  ASA: { column: 1, idx: 'GFB98', type: 'ASA', settings: 'Generic ASA', vendor: 'Generic' }
};
const NOZZLES = ['0.4', '0.6', '0.8'];
const PRINT_SETTINGS = { '0.6': '0.30mm Standard @BBL X2D 0.6 nozzle', '0.8': '0.40mm Standard @BBL X2D 0.8 nozzle' };

export const X2D_3MF_TEMPLATE_FILES = ORDER.filter(n => !PNG.has(n) || n === 'Metadata/pick_1.png')
  .filter(n => !['Metadata/plate_1.gcode', 'Metadata/plate_1.gcode.md5', 'Metadata/filament_sequence.json'].includes(n));

export function canBuildX2D3mf(stats) {
  if (stats.printer !== 'BAMBU_X2D') return 'nur fuer die linke Duese des X2D (BAMBU_X2D) erprobt';
  if (!NOZZLES.includes(Number(stats.nozzle).toFixed(1))) return `keine Vorlage fuer Duese ${stats.nozzle}`;
  if (!FILAMENT[stats.material]) return `kein Filament Eintrag fuer ${stats.material}`;
  return null;
}

export function x2d3mfUntested(stats, otherNozzle = null) {
  const out = [];
  const n = Number(stats.nozzle).toFixed(1);
  if (n !== '0.4') out.push(`Duese ${n}: Huelle aus dem 0.4 Export umgestellt, am Drucker noch nicht erprobt`);
  if (otherNozzle != null && Number(otherNozzle).toFixed(1) !== n) out.push(`rechte Duese ${Number(otherNozzle).toFixed(1)} eingetragen, am Drucker noch nicht erprobt`);
  if (stats.material === 'TPU') out.push('TPU: Filament Eintrag aus der PLA Spalte umgestellt, am Drucker noch nicht erprobt');
  return out;
}

const dec = new TextDecoder();
const text = d => (typeof d === 'string' ? d : dec.decode(d));

const HEX = /^#[0-9A-F]{6}$/;
export function filamentColor(c) {
  const v = String(c || '').trim().toUpperCase();
  return HEX.test(v) ? v : '#FFFFFF';
}

export function plateBedType(plate) {
  const k = PLATES[plate];
  return k ? `${k}_plate` : null;
}

function studioVersion(gtext) {
  const m = gtext.match(/^; BambuStudio (\d+\.\d+\.\d+\.\d+)/m);
  return m ? m[1] : null;
}

function syncMeta({ files, gcode, stats, color, date }) {
  const head = typeof gcode === 'string' ? gcode.slice(0, 4000) : dec.decode(toBytes(gcode).subarray(0, 4000));
  const ver = studioVersion(head);
  date = date instanceof Date ? date : new Date();
  const day = date.toISOString().slice(0, 10);
  const si = files['Metadata/slice_info.config'];
  if (ver && typeof si === 'string') files['Metadata/slice_info.config'] = si.replace(/(key="X-BBL-Client-Version" value=")[^"]*/, `$1${ver}`);
  const mdl = files['3D/3dmodel.model'];
  if (mdl != null) {
    let m = text(mdl);
    if (ver) m = m.replace(/(name="Application">BambuStudio-)[^<]*/, `$1${ver}`);
    m = m.replace(/(name="(?:CreationDate|ModificationDate)">)[^<]*/g, `$1${day}`);
    files['3D/3dmodel.model'] = m;
  }
  const ps = JSON.parse(files['Metadata/project_settings.config']);
  if (stats.plate && PLATES[stats.plate]) ps.curr_bed_type = stats.plate;
  if (Array.isArray(ps.filament_colour) && ps.filament_colour.length) ps.filament_colour[0] = color;
  files['Metadata/project_settings.config'] = JSON.stringify(ps, null, 4);
  const pj = JSON.parse(files['Metadata/plate_1.json']);
  const bt = plateBedType(stats.plate);
  if (bt) pj.bed_type = bt;
  pj.filament_colors = [color];
  pj.nozzle_diameter = Number(Number(stats.nozzle).toFixed(1));
  pj.first_layer_time = 60;
  const bb = stats.bbox;
  if (bb) {
    const box = [bb.minX, bb.minY, bb.maxX, bb.maxY];
    pj.bbox_all = box;
    pj.bbox_objects = [{ ...pj.bbox_objects[0], bbox: box, area: (box[2] - box[0]) * (box[3] - box[1]), name: stats.model || 'sliceup' }];
  }
  files['Metadata/plate_1.json'] = JSON.stringify(pj);
  return files;
}

function mustReplace(s, re, rep, what) {
  if (!re.test(s)) throw new Error(`3MF Vorlage: ${what} nicht gefunden`);
  return s.replace(re, rep);
}

export function x2d3mfEntries({ gcode, stats, template, images, otherNozzle = null, color: rawColor = null, date }) {
  const color = filamentColor(rawColor);
  const why = canBuildX2D3mf(stats);
  if (why) throw new Error(`.gcode.3mf: ${why}`);
  for (const n of X2D_3MF_TEMPLATE_FILES) if (template[n] == null) throw new Error(`3MF Vorlage: ${n} fehlt`);
  for (const k of ['plate', 'small', 'top']) if (!images || !images[k]) throw new Error(`3MF: Bild ${k} fehlt`);

  const f = FILAMENT[stats.material];
  const g = toBytes(gcode);
  const pred = Math.round(stats.totalSec);
  const weight = stats.filamentWeight.toFixed(2);
  const usedM = (stats.filamentLength / 1000).toFixed(2);
  const lastLayer = Math.max(0, stats.layers - 1);

  const nz = Number(stats.nozzle).toFixed(1);
  const nz2 = otherNozzle != null ? Number(otherNozzle).toFixed(1) : nz;
  if (!NOZZLES.includes(nz2)) throw new Error(`.gcode.3mf: rechte Duese ${otherNozzle} unbekannt`);

  let si = text(template['Metadata/slice_info.config']);
  si = mustReplace(si, /<filament id="1"[^\n]*\/>\s*\n\s*<filament id="3"[^\n]*\/>/,
    `<filament id="1" tray_info_idx="${f.idx}" type="${f.type}" color="${color}" used_m="${usedM}" used_g="${weight}" group_id="0" nozzle_diameter="${Number(nz).toFixed(2)}" volume_type="Standard" used_for_object="true" used_for_support="false" total_load_time="29.00" total_unload_time="0.00"/>`,
    'Filament Zeilen');
  si = mustReplace(si, /(key="nozzle_diameters" value=")[^"]*/, `$1${nz},${nz2}`, 'nozzle_diameters');
  si = mustReplace(si, /(<nozzle id="0"[^>]*nozzle_diameter=")[^"]*/, `$1${nz}`, 'nozzle 0');
  si = mustReplace(si, /(<nozzle id="1"[^>]*nozzle_diameter=")[^"]*/, `$1${nz2}`, 'nozzle 1');
  si = mustReplace(si, /(key="prediction" value=")\d+/, `$1${pred}`, 'prediction');
  si = mustReplace(si, /(key="weight" value=")[\d.]+/, `$1${weight}`, 'weight');
  si = mustReplace(si, /(key="first_layer_time" value=")[\d.]+/, '$160', 'first_layer_time');
  si = mustReplace(si, /<layer_filament_list [^\n]*\/>\s*\n\s*<layer_filament_list [^\n]*\/>/,
    `<layer_filament_list filament_list="0" layer_ranges="0 ${lastLayer}" />`, 'layer_filament_list');

  const ps = JSON.parse(text(template['Metadata/project_settings.config']));
  for (const k of ['filament_type', 'filament_ids', 'filament_settings_id', 'filament_vendor']) {
    if (Array.isArray(ps[k]) && ps[k].length === 5) ps[k][0] = ps[k][f.column];
  }
  if (f.settings) {
    ps.filament_type[0] = f.type;
    ps.filament_ids[0] = f.idx;
    ps.filament_settings_id[0] = ps.filament_settings_id[0].replace(/^Generic \w+/, f.settings);
    ps.filament_vendor[0] = f.vendor;
    const m = MATERIALS[stats.material] || {};
    const first = (k, v) => {
      if (!Array.isArray(ps[k]) || v == null) return;
      const per = Math.max(1, Math.floor(ps[k].length / 5));
      for (let i = 0; i < per; i++) ps[k][i] = String(v);
    };
    for (const k of ['nozzle_temperature', 'nozzle_temperature_initial_layer']) first(k, stats.nozzleTemp);
    for (const k of ['textured_plate_temp', 'textured_plate_temp_initial_layer', 'hot_plate_temp', 'hot_plate_temp_initial_layer', 'eng_plate_temp', 'eng_plate_temp_initial_layer']) first(k, stats.bedTemp);
    first('chamber_temperatures', stats.chamberTemp ?? m.chamberTemp ?? 0);
    first('filament_density', m.density);
    first('filament_colour', color);
  }
  if (nz !== '0.4' || nz2 !== '0.4') {
    const re = /\b0\.4 nozzle\b/g, to = `${nz} nozzle`;
    ps.nozzle_diameter = [nz, nz2];
    for (const k of ['printer_settings_id', 'filament_settings_id', 'default_filament_profile', 'print_compatible_printers', 'upward_compatible_machine']) {
      if (typeof ps[k] === 'string') ps[k] = ps[k].replace(re, to);
      else if (Array.isArray(ps[k])) ps[k] = ps[k].map(v => String(v).replace(re, to));
    }
    if (PRINT_SETTINGS[nz]) ps.print_settings_id = PRINT_SETTINGS[nz];
  }

  const pj = JSON.parse(text(template['Metadata/plate_1.json']));
  pj.filament_ids = [0];
  pj.bbox_objects = pj.bbox_objects.slice(0, 1);

  const files = {
    ...template,
    'Metadata/plate_1.png': images.plate,
    'Metadata/plate_no_light_1.png': images.plate,
    'Metadata/plate_1_small.png': images.small,
    'Metadata/top_1.png': images.top,
    'Metadata/plate_1.gcode': g,
    'Metadata/plate_1.gcode.md5': md5Hex(g),
    'Metadata/slice_info.config': si,
    'Metadata/project_settings.config': JSON.stringify(ps, null, 4),
    'Metadata/plate_1.json': JSON.stringify(pj),
    'Metadata/filament_sequence.json': JSON.stringify({ plate_1: { nozzle_sequence: [0], optimal_assignment: [0, 0, 1, 0, 0], sequence: [1] } })
  };
  syncMeta({ files, gcode, stats, color, date });
  return ORDER.map(name => ({ name, data: files[name], store: PNG.has(name) }));
}

export function buildX2D3mf({ deflate = null, date, ...a }) { return writeZip(x2d3mfEntries({ ...a, date }), { deflate, date }); }

export const A1MINI_3MF_TEMPLATE_FILES = X2D_3MF_TEMPLATE_FILES;
const A1MINI_MATERIALS = ['PLA', 'PETG', 'TPU'];

export function canBuildA1mini3mf(stats) {
  if (!['A1MINI', 'A1', 'BAMBU_A2L'].includes(stats.printer)) return 'nur fuer A1, A1 mini und A2L';
  if (!A1MINI_MATERIALS.includes(stats.material)) return `kein Filament Eintrag fuer ${stats.material}`;
  return null;
}

export function a1mini3mfUntested(stats) {
  const out = [];
  const n = Number(stats.nozzle).toFixed(1);
  if (n !== '0.4') out.push(`Duese ${n}: Huelle aus dem 0.4 Export umgestellt`);
  const own = stats.printer === 'A1' ? 'PETG' : 'PLA';
  if (stats.printer === 'BAMBU_A2L') out.push('A2L: Huelle aus dem ersten A2L Export, am Drucker noch nicht erprobt');
  if (stats.material !== own) out.push(`${stats.material}: Filament Eintrag aus der ${own} Vorlage umgestellt`);
  return out;
}

function configOf(gcode, key) {
  const m = gcode.match(new RegExp(`^; ${key} = (.*)$`, 'm'));
  return m ? m[1].trim().replace(/^"(.*)"$/, '$1') : null;
}

export function a1mini3mfEntries({ gcode, stats, template, images, color: rawColor = null, date }) {
  const why = canBuildA1mini3mf(stats);
  if (why) throw new Error(`.gcode.3mf: ${why}`);
  for (const n of A1MINI_3MF_TEMPLATE_FILES) if (template[n] == null) throw new Error(`3MF Vorlage: ${n} fehlt`);
  for (const k of ['plate', 'small', 'top']) if (!images || !images[k]) throw new Error(`3MF: Bild ${k} fehlt`);

  const gtext = typeof gcode === 'string' ? gcode : dec.decode(gcode);
  const cfg = key => {
    const v = configOf(gtext, key);
    if (v == null || v === '') throw new Error(`.gcode.3mf: ${key} fehlt im CONFIG_BLOCK`);
    return v;
  };
  const g = toBytes(gcode);
  const nz = Number(stats.nozzle).toFixed(1);
  const pred = Math.round(stats.totalSec);
  const weight = stats.filamentWeight.toFixed(2);
  const usedM = (stats.filamentLength / 1000).toFixed(2);
  const lastLayer = Math.max(0, stats.layers - 1);
  const idx = cfg('filament_ids'), type = cfg('filament_type');
  const color = filamentColor(rawColor);

  let si = text(template['Metadata/slice_info.config']);
  si = mustReplace(si, /^[ \t]*<object identify_id[^\n]*\/>\n/gm, '', 'Objekte');
  si = mustReplace(si, /<filament id="1"[^\n]*\/>/,
    `<filament id="1" tray_info_idx="${idx}" type="${type}" color="${color}" used_m="${usedM}" used_g="${weight}" group_id="0" nozzle_diameter="${Number(nz).toFixed(2)}" volume_type="Standard" used_for_object="true" used_for_support="false" total_load_time="28.00" total_unload_time="0.00"/>`,
    'Filament Zeile');
  si = mustReplace(si, /(key="nozzle_diameters" value=")[^"]*/, `$1${nz}`, 'nozzle_diameters');
  si = mustReplace(si, /(<nozzle id="0"[^>]*nozzle_diameter=")[^"]*/, `$1${nz}`, 'nozzle 0');
  si = mustReplace(si, /(key="prediction" value=")\d+/, `$1${pred}`, 'prediction');
  si = mustReplace(si, /(key="weight" value=")[\d.]+/, `$1${weight}`, 'weight');
  si = mustReplace(si, /(key="first_layer_time" value=")[\d.]+/, '$160', 'first_layer_time');
  si = mustReplace(si, /(<layer_filament_list filament_list="0" layer_ranges=")[^"]*/, `$10 ${lastLayer}`, 'layer_filament_list');

  const ps = JSON.parse(text(template['Metadata/project_settings.config']));
  const setFirst = (k, v) => { if (Array.isArray(ps[k])) ps[k][0] = v; else ps[k] = [v]; };
  setFirst('filament_type', type);
  setFirst('filament_ids', idx);
  setFirst('filament_settings_id', cfg('filament_settings_id'));
  setFirst('filament_colour', color);
  setFirst('nozzle_diameter', nz);
  ps.printer_settings_id = cfg('printer_settings_id');
  ps.print_settings_id = cfg('print_settings_id');
  if (nz !== '0.4') {
    const re = /\b0\.4 nozzle\b/g, to = `${nz} nozzle`;
    for (const k of ['print_compatible_printers', 'upward_compatible_machine', 'default_filament_profile']) {
      if (Array.isArray(ps[k])) ps[k] = ps[k].map(v => String(v).replace(re, to));
    }
  }

  const pj = JSON.parse(text(template['Metadata/plate_1.json']));
  pj.filament_ids = [0];

  const files = {
    ...template,
    'Metadata/plate_1.png': images.plate,
    'Metadata/plate_no_light_1.png': images.plate,
    'Metadata/plate_1_small.png': images.small,
    'Metadata/top_1.png': images.top,
    'Metadata/plate_1.gcode': g,
    'Metadata/plate_1.gcode.md5': md5Hex(g),
    'Metadata/slice_info.config': si,
    'Metadata/project_settings.config': JSON.stringify(ps, null, 4),
    'Metadata/plate_1.json': JSON.stringify(pj),
    'Metadata/filament_sequence.json': JSON.stringify({ plate_1: { nozzle_sequence: [0], optimal_assignment: [0], sequence: [1] } })
  };
  syncMeta({ files, gcode, stats, color, date });
  return ORDER.map(name => ({ name, data: files[name], store: PNG.has(name) }));
}

export function buildA1mini3mf({ deflate = null, date, ...a }) { return writeZip(a1mini3mfEntries({ ...a, date }), { deflate, date }); }

const SHELL_KINDS = { P1S: 'p1s', BAMBU_X1C: 'x1c', BAMBU_P2S: 'p2s', H2S: 'h2s', BAMBU_H2D: 'h2d', BAMBU_H2C: 'h2c', BAMBU_X2DR: 'x2dr' };
export const SHELL_3MF_KINDS = Object.values(SHELL_KINDS);
const shellKey = stats => `${Number(stats.nozzle).toFixed(1)} ${stats.material}`;

export function canBuildShell3mf(stats, template = null) {
  if (!SHELL_KINDS[stats.printer]) return 'keine Huelle fuer diesen Drucker';
  if (template && !(template.varianten || {})[shellKey(stats)]) return `keine Huelle fuer Duese ${Number(stats.nozzle).toFixed(1)} und ${stats.material}`;
  return null;
}

export function shell3mfEntries({ gcode, stats, template, images, color: rawColor = null, date }) {
  const color = filamentColor(rawColor);
  const why = canBuildShell3mf(stats, template);
  if (why) throw new Error(`.gcode.3mf: ${why}`);
  for (const n of [...X2D_3MF_TEMPLATE_FILES, 'Metadata/filament_sequence.json']) if (template[n] == null) throw new Error(`3MF Vorlage: ${n} fehlt`);
  for (const k of ['plate', 'small', 'top']) if (!images || !images[k]) throw new Error(`3MF: Bild ${k} fehlt`);
  const v = template.varianten[shellKey(stats)];
  const gtext = typeof gcode === 'string' ? gcode : dec.decode(gcode);
  const g = toBytes(gcode);
  const pred = Math.round(stats.totalSec);
  const weight = stats.filamentWeight.toFixed(2);
  const usedM = (stats.filamentLength / 1000).toFixed(2);
  const lastLayer = Math.max(0, stats.layers - 1);

  const ps = JSON.parse(text(template['Metadata/project_settings.config']));
  for (const k of v.settings.del) delete ps[k];
  Object.assign(ps, v.settings.set);
  for (const k of ['printer_settings_id', 'print_settings_id']) {
    const c = configOf(gtext, k);
    if (c == null || c !== String(ps[k])) throw new Error(`.gcode.3mf: ${k} im G-Code passt nicht zur Huelle`);
  }
  const fs = configOf(gtext, 'filament_settings_id');
  if (fs == null || fs !== String([].concat(ps.filament_settings_id)[0])) throw new Error('.gcode.3mf: filament_settings_id im G-Code passt nicht zur Huelle');

  let si = v.slice_info;
  si = mustReplace(si, /^[ \t]*<object identify_id[^\n]*\/>\n/gm, '', 'Objekte');
  si = mustReplace(si, /(<filament id="1"[^\n]* used_m=")[^"]*/, `$1${usedM}`, 'used_m');
  si = mustReplace(si, /(<filament id="1"[^\n]* used_g=")[^"]*/, `$1${weight}`, 'used_g');
  si = mustReplace(si, /(<filament id="1"[^\n]* color=")[^"]*/, `$1${color}`, 'color');
  si = mustReplace(si, /(key="prediction" value=")\d+/, `$1${pred}`, 'prediction');
  si = mustReplace(si, /(key="weight" value=")[\d.]+/, `$1${weight}`, 'weight');
  si = mustReplace(si, /(key="first_layer_time" value=")[\d.]+/, '$160', 'first_layer_time');
  si = mustReplace(si, /(<layer_filament_list filament_list="0" layer_ranges=")[^"]*/, `$10 ${lastLayer}`, 'layer_filament_list');

  const pj = JSON.parse(v.plate);

  const { varianten, ...rest } = template;
  const files = {
    ...rest,
    'Metadata/plate_1.png': images.plate,
    'Metadata/plate_no_light_1.png': images.plate,
    'Metadata/plate_1_small.png': images.small,
    'Metadata/top_1.png': images.top,
    'Metadata/plate_1.gcode': g,
    'Metadata/plate_1.gcode.md5': md5Hex(g),
    'Metadata/slice_info.config': si,
    'Metadata/project_settings.config': JSON.stringify(ps, null, 4),
    'Metadata/plate_1.json': JSON.stringify(pj)
  };
  syncMeta({ files, gcode, stats, color, date });
  return ORDER.map(name => ({ name, data: files[name], store: PNG.has(name) }));
}

export function buildShell3mf({ deflate = null, date, ...a }) { return writeZip(shell3mfEntries({ ...a, date }), { deflate, date }); }

export function threeMfKind(stats) {
  if (stats.printer === 'BAMBU_X2D') return 'x2d';
  if (stats.printer === 'A1MINI') return 'a1mini';
  if (stats.printer === 'A1') return 'a1';
  if (stats.printer === 'BAMBU_A2L') return 'a2l';
  return SHELL_KINDS[stats.printer] || null;
}
