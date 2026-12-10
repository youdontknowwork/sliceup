import { VERSION, LIMITS, MATERIALS, PLATES, FILAMENT_AREA, DEFAULT_PREP_TIME_SEC, baseMaterial } from './constants.js';
import { resolvePath } from './extrusion.js';
import { layerTable, planPath } from './planner.js';
import { summarizeTime } from './time.js';
import { checkPath, checkOps, checkLayerTimes, checkGcodeText } from './safety.js';
import {
  isBambu, isKlipper, isGeneric, nozzleKey, normalizePlate, buildVolume, bedCenter, retractSpec, profileMaxFlow,
  placeholderValues, prepareTemplates, configHeader, printerCode, lastNozzleTemp, activeHeater
} from './profile.js';
import { isX2D, x2dFanConfig, x2dLayerChangeLines } from './x2d.js';
import { writeKlipperGcode } from './writer-klipper.js';
import { hasLayerHeight } from './geometry.js';
import { buildConfigEntries } from './configblock.js';
import { writeBambuGcode, DEFAULT_GENERATOR, FAN_CMDS } from './writer-bambu.js';

const FIRST_LAYER_ACCEL = 500;
import { getModel } from './models/index.js';

export { VERSION } from './constants.js';
export * as geometry from './geometry.js';
export * as extrusion from './extrusion.js';
export { getModel, modelNames, MODELS } from './models/index.js';
export { spiralSTL } from './stl.js';

export const DEFAULT_OPTIONS = Object.freeze({
  testMode: true,
  maxFlow: LIMITS.sliceupMaxFlow,
  travelSpeed: 200,
  previewNudge: 0.001,
  prepSec: DEFAULT_PREP_TIME_SEC,
  stripAms: false,
  detection: true,
  zFeed: 1200,
  fanCmd: 'M106',
  generator: null,
  auxFan: null,
  auxStart: null,
  chamberRange: null,
  chamberTemp: null,
  lazyGcode: false
});

function materialRetract(r, m) {
  if (!r || !m.retract) return r;
  const out = { ...r };
  if (m.retract.len != null) out.len = Math.min(r.len, m.retract.len);
  if (m.retract.speed != null) { out.speedF = Math.min(r.speedF, m.retract.speed * 60); out.deSpeedF = Math.min(r.deSpeedF, m.retract.speed * 60); }
  return out;
}

function checkInputs(profile, nozzle, material) {
  if (!profile || typeof profile !== 'object') throw new Error('printerProfile fehlt (JSON Objekt aus druckerprofile/)');
  if (!isBambu(profile) && !isGeneric(profile)) throw new Error(`Drucker ${profile.schluessel}: Firmware ${profile.flavor} unbekannt (Bambu, Klipper, Marlin, RepRap)`);
  const nz = Number(nozzle);
  if (!Number.isFinite(nz)) throw new Error(`Duese ungueltig: ${nozzle}`);
  const list = Array.isArray(profile.duesen) ? profile.duesen : [];
  if (list.length && !list.some(d => Math.abs(Number(d) - nz) < 1e-9)) {
    throw new Error(`Drucker ${profile.schluessel}: Duese ${nozzleKey(nz)} nicht im Profil (vorhanden: ${list.join(', ')})`);
  }
  const mat = String(material || '').toUpperCase();
  if (!MATERIALS[mat]) throw new Error(`Material ${material} unbekannt (vorhanden: ${Object.keys(MATERIALS).join(', ')})`);
  if (Array.isArray(profile.materialien) && !profile.materialien.includes(mat) && !profile.materialien.includes(baseMaterial(mat))) {
    throw new Error(`Drucker ${profile.schluessel}: Material ${mat} nicht im Profil`);
  }
  return { nz, mat };
}

function lineCount(text) {
  let n = 1;
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) n++;
  return n - (text.endsWith('\n') ? 1 : 0);
}

function buildModel(model, params, ctx) {
  if (model && Array.isArray(model.segments)) {
    return {
      name: model.name || 'segmente',
      title: model.title || 'Eigene Bahn',
      segments: model.segments,
      temps: model.temps || {},
      layerHeightRef: model.layerHeightRef ?? 0.2,
      layerTimeTested: model.layerTimeTested ?? null,
      params: null,
      summary: null
    };
  }
  const m = typeof model === 'string' ? getModel(model) : model;
  if (!m || typeof m.build !== 'function') throw new Error('model fehlt: Name, Modellobjekt mit build() oder { segments }');
  precheckParams(params || {}, ctx.buildVolume);
  return m.build(params || {}, ctx);
}

function precheckParams(params, bv) {
  const span = Math.max(bv.x - (bv.minX || 0), bv.y - (bv.minY || 0));
  const val = k => (typeof params[k] === 'number' && Number.isFinite(params[k]) ? params[k] : null);
  const h = val('height'), r = val('radius'), d = val('diameter');
  if (h != null && h > bv.z) throw new Error(`Hoehe ${h} mm ueber dem Bauraum (${bv.z} mm)`);
  if (r != null && 2 * r > span) throw new Error(`Radius ${r} mm passt nicht in den Bauraum`);
  if (d != null && d > span) throw new Error(`Durchmesser ${d} mm passt nicht in den Bauraum`);
}


export function generate({ printerProfile, nozzle, material, plate, model, params = {}, options = {} } = {}) {
  const profile = printerProfile;
  const { nz, mat } = checkInputs(profile, nozzle, material);
  const opt = { ...DEFAULT_OPTIONS, ...Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined)) };
  const plateName = normalizePlate(plate);
  const m = MATERIALS[mat];
  const bv = buildVolume(profile);
  const center = bedCenter(profile);
  const errors = [], warnings = [], infos = [];
  const add = list => {
    for (const p of list) {
      if (p.level === 'error') errors.push(p);
      else if (p.level === 'warning') warnings.push(p);
      else infos.push(p);
    }
  };

  const pMax = profileMaxFlow(profile, nz, mat);
  const maxFlow = options.flowCap > 0 ? options.flowCap : isGeneric(profile) && pMax
    ? Math.min(options.maxFlow ?? Infinity, pMax)
    : Math.min(opt.maxFlow, m.maxFlow, pMax ?? Infinity);

  let built = buildModel(model, params, { center, nozzle: nz, material: mat, buildVolume: bv, profile });
  const modelParams = built.params || null, modelTitle = built.title || built.name, modelAuxFan = built.auxFan, refH = built.layerHeightRef;
  const modelName = built.name, modelSummary = built.summary || null, modelTested = built.layerTimeTested;
  for (const w of built.warnings || []) warnings.push({ level: 'warning', code: 'model', message: w });

  const plateKey = PLATES[plateName];
  const pTemps = (profile.temperaturen || {})[mat] || {};
  const nozzleTemp = built.temps?.nozzle ?? pTemps.nozzle ?? m.nozzleTemp;
  let bedTemp = built.temps?.bed ?? pTemps.bed ?? m.plateTemps[plateKey];
  if (!(bedTemp > 0)) {
    warnings.push({ level: 'warning', code: 'plate-material', message: `Platte ${plateName} ist fuer Generic ${mat} nicht freigegeben, Betttemperatur der Textured PEI Platte (${m.plateTemps.textured} Grad) verwendet` });
    bedTemp = m.plateTemps.textured;
  }
  if (nozzleTemp > LIMITS.maxNozzleTemp || nozzleTemp < 150) {
    errors.push({ level: 'error', code: 'temp', message: `Duesentemperatur ${nozzleTemp} ausserhalb 150 bis ${LIMITS.maxNozzleTemp}` });
  } else if (nozzleTemp < m.tempRange[0] || nozzleTemp > m.tempRange[1]) {
    warnings.push({ level: 'warning', code: 'temp-range', message: `Duesentemperatur ${nozzleTemp} ausserhalb des Materialbereichs ${m.tempRange.join(' bis ')}` });
  }
  const bedMax = Number.isFinite(profile.max_bett) && profile.max_bett > 0 ? Math.min(profile.max_bett, 120) : 110;
  if (!(bedTemp >= 0 && bedTemp <= bedMax)) {
    errors.push({ level: 'error', code: 'bed-temp', message: `Betttemperatur ${bedTemp} ausserhalb 0 bis ${bedMax}` });
  }

  const res = resolvePath(built.segments, {
    maxFlow, travelSpeed: opt.travelSpeed, nozzle: nz, layerHeightRef: refH,
    previewNudge: opt.previewNudge
  });
  built = null;
  add(res.problems);
  const resolved = res.segments;
  const layers = layerTable(resolved);
  const retract = materialRetract(retractSpec(profile, nz), m);
  const planProblems = [];
  const ops = planPath(resolved, {
    retract, retractMinTravel: LIMITS.retractMinTravel, zFeed: opt.zFeed, fanCmd: opt.fanCmd,
    initialTemp: nozzleTemp, layers, problems: planProblems
  });
  add(planProblems);
  const time = summarizeTime(ops, opt.prepSec);

  add(checkPath(resolved, {
    buildVolume: bv, maxFlow, testMode: opt.testMode, layerHeightRef: refH, nozzle: nz,
    totalSec: time.totalSec, layers, materialRange: m.tempRange, slowFloor: !isKlipper(profile), startTemp: nozzleTemp
  }));
  add(checkOps(ops, { buildVolume: bv, zOffset: Number(profile.z_offset) || 0 }));
  if (!(opt.zFeed >= LIMITS.zFeedRange[0] && opt.zFeed <= LIMITS.zFeedRange[1])) errors.push({ level: 'error', code: 'z-feed', message: `zFeed ${opt.zFeed} ausserhalb ${LIMITS.zFeedRange.join(' bis ')} mm/min` });
  if (!FAN_CMDS.has(opt.fanCmd)) errors.push({ level: 'error', code: 'fan-cmd', message: `fanCmd ${JSON.stringify(opt.fanCmd)} nicht erlaubt` });
  add(checkLayerTimes(ops, layers, { tested: modelTested }));

  let filamentLength = 0, top = -Infinity, maxQ = 0, extrusionSegments = 0, travelSegments = 0;
  const bbox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const fl = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  let maxSpeed = 0, firstLayerSpeed = 0;
  let maxTemp = nozzleTemp, minTemp = nozzleTemp;
  let maxH = -Infinity, minH = Infinity;
  const firstLayerKey = layers.order.length ? layers.order[0].key : null;
  for (const s of resolved) {
    if (s.temp != null) { maxTemp = Math.max(maxTemp, s.temp); minTemp = Math.min(minTemp, s.temp); }
    if (s.type === 'travel') { travelSegments++; continue; }
    extrusionSegments++;
    filamentLength += s.e;
    maxQ = Math.max(maxQ, s.flowRate);
    const half = (s.preview.w ?? nz) / 2;
    for (let pi = 0; pi < 2; pi++) {
      const p = pi === 0 ? s : s.from;
      if (!p) continue;
      top = Math.max(top, p.z);
      bbox.minX = Math.min(bbox.minX, p.x); bbox.maxX = Math.max(bbox.maxX, p.x);
      bbox.minY = Math.min(bbox.minY, p.y); bbox.maxY = Math.max(bbox.maxY, p.y);
      if (s.layer === firstLayerKey) {
        fl.minX = Math.min(fl.minX, p.x - half); fl.maxX = Math.max(fl.maxX, p.x + half);
        fl.minY = Math.min(fl.minY, p.y - half); fl.maxY = Math.max(fl.maxY, p.y + half);
      }
    }
    if (s.preview.h != null) { maxH = Math.max(maxH, s.preview.h); minH = Math.min(minH, s.preview.h); }
    if (s.type === 'extrude') {
      maxSpeed = Math.max(maxSpeed, s.speed);
      if (s.layer === firstLayerKey) firstLayerSpeed = Math.max(firstLayerSpeed, s.speed);
    }
  }
  const filamentVolume = filamentLength * FILAMENT_AREA;
  const filamentWeight = filamentVolume * m.density / 1000;

  const maxModel = profile.max_modell && profile.max_modell.height;
  if (Number.isFinite(top) && maxModel && top > maxModel) {
    warnings.push({ level: 'warning', code: 'max-model', message: `Hoehe ${top.toFixed(2)} mm ueber der Bambu Modellgrenze ${maxModel} mm des ${profile.name || profile.schluessel}` });
  }

  const stats = {
    generator: `sliceup ${VERSION}`,
    printer: profile.schluessel,
    printerName: profile.name,
    printerCode: printerCode(profile),
    nozzle: nz,
    material: mat,
    plate: plateName,
    model: modelName,
    nozzleTemp,
    bedTemp,
    maxFlowLimit: maxFlow,
    maxFlowRate: maxQ,
    layers: layers.count,
    segments: resolved.length,
    extrusionSegments,
    travelSegments,
    filamentLength,
    filamentVolume,
    filamentWeight,
    top: Number.isFinite(top) ? top : null,
    bbox: Number.isFinite(bbox.minX) ? bbox : null,
    pathSec: time.pathSec,
    prepSec: time.prepSec,
    totalSec: time.totalSec,
    estMinutes: time.totalSec / 60,
    retract,
    clampedSegments: res.counts.clamped,
    nudgedSegments: res.counts.nudged,
    summary: modelSummary
  };

  if (errors.length) {
    return { ok: false, gcode: null, stats, warnings, infos, errors, segments: resolved, modelParams };
  }

  const firstLayer = Number.isFinite(fl.minX) ? fl : null;
  const values = placeholderValues({
    profile, nozzleTemp, bedTemp, layerCount: layers.count, top, bbox, firstLayer, fanStartLayer: 2, fanPercent: 100
  });
  const tpl = prepareTemplates({
    profile, nozzle: nz, material: mat, plate: plateName, values, stripAms: opt.stripAms, firstLayer, detection: opt.detection, top,
    endRetracted: !!ops.endRetracted
  });
  const matChamber = MATERIALS[mat]?.chamberTemp ?? 0;
  let chamberTemp = null;
  if (opt.chamberTemp != null && matChamber >= 40 && Math.round(opt.chamberTemp) !== matChamber) {
    chamberTemp = Math.round(opt.chamberTemp);
    if (!(chamberTemp >= 40 && chamberTemp <= 65)) {
      errors.push({ level: 'error', code: 'chamber-temp', message: `Kammertemperatur ${chamberTemp} ausserhalb 40 bis 65` });
      return { ok: false, gcode: null, stats, warnings, infos, errors, segments: resolved, modelParams };
    }
    const re = new RegExp(`\\bM(141|191) S${matChamber}\\b`, 'g');
    if (!re.test(tpl.start)) warnings.push({ level: 'warning', code: 'chamber-temp', message: `Kammertemperatur ${matChamber} im Startcode nicht gefunden, Kammer bleibt beim Wert der Vorlage` });
    else {
      tpl.start = tpl.start.replace(re, `M$1 S${chamberTemp}`);
      stats.chamberTemp = chamberTemp;
      infos.push({ level: 'info', code: 'chamber-temp', message: `Kammer auf ${chamberTemp} Grad statt ${matChamber}` });
    }
  }
  const auxFan = opt.auxFan ?? modelAuxFan ?? null;
  const auxStart = opt.auxStart ?? null;
  if (isX2D(profile) && auxFan != null && !((MATERIALS[mat]?.chamberTemp ?? 0) >= 40)) {
    const pwm = Math.round(Math.min(100, Math.max(0, auxStart?.fan ?? auxFan)) * 2.55);
    tpl.start = tpl.start.replace(/\s+$/, '') + `\nM106 P2 S${pwm} ; sliceup: Hilfsluefter ${auxFan} %\nM106 P10 S${pwm}`;
    infos.push({ level: 'info', code: 'aux-fan', message: `Hilfsluefter (Seite und Kammer) auf ${auxFan} % statt Bambu Automatik` });
  }
  if (mat === 'TPU') {
    warnings.push({ level: 'warning', code: 'tpu-spool', message: 'TPU nicht ueber das AMS fuehren (ausser TPU for AMS): externe Spule einlegen und in Bambu Studio zuordnen. TPU ist am Drucker noch nicht getestet.' });
  }
  for (const note of tpl.notes) {
    if (note.startsWith('Warnung: ')) warnings.push({ level: 'warning', code: 'template', message: note.slice(9) });
    else infos.push({ level: 'info', code: 'template', message: note });
  }

  const startTemp = lastNozzleTemp(tpl.start, { activeTool: activeHeater(profile) });
  const tempOp = ops.find(o => o.op === 'temp');
  if (tempOp && startTemp !== Math.round(tempOp.value)) {
    tempOp.wait = true;
    infos.push({ level: 'info', code: 'temp-wait', message: `Startcode endet mit ${startTemp ?? 'unbekannter'} Grad, Bahnstart wartet mit M109 S${Math.round(tempOp.value)}` });
  }

  const deliver = make => {
    const finish = () => {
      const text = make();
      if (errors.length) return { ok: false, gcode: null, stats, warnings, infos, errors, segments: resolved, modelParams };
      return { ok: true, gcode: text, stats, warnings, infos, errors, segments: resolved, modelParams };
    };
    if (!opt.lazyGcode) return finish();
    let done = null;
    return { ok: true, gcode: null, stats, warnings, infos, errors, segments: resolved, modelParams, finish: () => done || (done = finish()) };
  };

  const firstExtr = resolved.find(s => s.type !== 'travel');
  const info = {
    layerHeight: refH,
    firstLayerHeight: hasLayerHeight(firstExtr.section) ? firstExtr.section.h : refH,
    lineWidth: firstExtr.preview.w ?? nz,
    firstLineWidth: firstExtr.preview.w ?? nz,
    speed: maxSpeed || firstExtr.speed || 1,
    firstLayerSpeed: firstLayerSpeed || maxSpeed || 1,
    nozzleTemp,
    firstNozzleTemp: firstExtr.temp ?? nozzleTemp,
    maxNozzleTemp: maxTemp,
    minNozzleTemp: minTemp,
    maxHeight: Math.max(maxH, refH),
    minHeight: Math.min(minH, refH),
    maxFlowRate: maxQ,
    flowLimit: maxFlow,
    bedTemp
  };
  if (isGeneric(profile)) {
    const maxSec = isKlipper(profile) ? profile.max_extrude_cross_section ?? 4 * nz * nz : Infinity;
    for (const s of resolved) {
      if (s.type === 'travel' || !s.from) continue;
      const len = Math.hypot(s.x - s.from.x, s.y - s.from.y, s.z - s.from.z);
      if (len > 0.01 && s.e * FILAMENT_AREA / len > maxSec + 1e-6) {
        errors.push({ level: 'error', code: 'klipper-cross-section', message: `Querschnitt ${(s.e * FILAMENT_AREA / len).toFixed(1)} mm2 ueber Klipper max_extrude_cross_section ${maxSec.toFixed(1)} mm2 (Z ${s.z.toFixed(2)})` });
        break;
      }
    }
    if (errors.length) return { ok: false, gcode: null, stats, warnings, infos, errors, segments: resolved, modelParams };
    const write = () => writeKlipperGcode({
      header: {
        modelSec: time.pathSec, totalSec: time.totalSec, layerCount: layers.count, filamentLength, filamentVolume,
        filamentWeight, density: m.density, maxZ: top, model: modelTitle, printer: profile.name || profile.schluessel,
        slicer: profile.metadaten?.slicer || null
      },
      start: tpl.start, end: tpl.end, ops, layerCount: layers.count, zOffset: profile.z_offset || 0,
      flavor: profile.flavor, layerGcode: profile.layer_gcode ?? null, layerStats: profile.layer_stats !== false,
      footer: Array.isArray(profile.metadaten?.fuss) && profile.metadaten.fuss.length ? {
        lines: profile.metadaten.fuss, tool: profile.metadaten.werkzeug || 0, refMaterial: profile.metadaten.material || null,
        kopf: profile.metadaten.kopf || null, bilder: profile.metadaten.bilder || [],
        material: mat, nozzleTemp, firstNozzleTemp: info.firstNozzleTemp, bedTemp
      } : null
    }).text;
    return deliver(() => {
      const text = write();
      add(checkGcodeText(text, { top, bbox: stats.bbox, frame: 'klipper' }));
      stats.lines = lineCount(text);
      stats.templateSource = tpl.source;
      stats.bytes = text.length;
      return text;
    });
  }
  const cfg = buildConfigEntries({ profile, nozzle: nz, material: mat, plate: plateName, info, retract, travelSpeed: opt.travelSpeed });
  if (stats.chamberTemp != null) cfg.entries = cfg.entries.map(([k, v]) => (k === 'chamber_temperatures' ? [k, String(stats.chamberTemp)] : [k, v]));
  const generator = opt.generator || (configHeader(profile, nz, mat) || {}).generator || DEFAULT_GENERATOR;
  let layerChange = null, headerExtra = [];
  const startAccel = [...String(tpl.start).matchAll(/^\s*M204\s+S(\d+)/gm)].pop()?.[1];
  const l1 = ops.findIndex(o => o.op === 'layer' && o.n === 1), l2 = ops.findIndex(o => o.op === 'layer' && o.n === 2);
  if (startAccel && l1 >= 0 && l2 > l1) {
    ops.splice(l2 + 1, 0, { op: 'accel', value: +startAccel, time: 0 });
    ops.splice(l1 + 1, 0, { op: 'accel', value: FIRST_LAYER_ACCEL, time: 0 });
  }
  if (isX2D(profile)) {
    const fc = x2dFanConfig(cfg.entries, mat, auxFan, auxStart, opt.chamberRange);
    layerChange = n => x2dLayerChangeLines(n, fc);
    headerExtra = ['; support_material_on_wipe_tower: 0'];
  } else if (profile.schluessel === 'BAMBU_A2L') {
    const yLimit = +(String(tpl.start).match(/^\s*M201\s.*\bY(\d+)/m)?.[1] ?? 8000);
    layerChange = () => ({
      pre: [';======== A2L layer_change gcode ==========', ';===== 2026/04/29 ====', `M201 N1 Y${yLimit}`],
      post: ['M1007 L1']
    });
  }

  const write = () => writeBambuGcode({
    header: {
      generator, modelSec: time.pathSec, totalSec: time.totalSec, layerCount: layers.count,
      filamentLength, filamentVolume, filamentWeight, density: m.density, maxZ: top, model: modelTitle,
      extra: headerExtra
    },
    layerChange,
    configEntries: cfg.entries,
    start: tpl.start,
    end: tpl.end,
    ops,
    prepSec: time.prepSec,
    totalSec: time.totalSec
  }).text;

  return deliver(() => {
    const text = write();
    add(checkGcodeText(text, { top, bbox: stats.bbox }));
    stats.lines = lineCount(text);
    stats.configSource = cfg.source;
    stats.templateSource = tpl.source;
    stats.headerGenerator = generator;
    stats.bytes = text.length;
    return text;
  });
}
