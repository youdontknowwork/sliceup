import { LIMITS } from './constants.js';
import { hasLayerHeight } from './geometry.js';

export const HEATERS_OFF = /^\s*(M104\s+(?:.*\s)?S0(?:\.0+)?\b|M140\s+(?:.*\s)?S0(?:\.0+)?\b|TURN_OFF_HEATERS\b|END_PRINT\b|PRINT_END\b)/i;

const msg = (level, code, message, extra = {}) => ({ level, code, message, ...extra });

export function checkPath(resolved, ctx) {
  const out = [];
  const bv = ctx.buildVolume;
  let extrusions = 0;
  let lastLayer = -Infinity;
  let excludedReported = 0;
  const eps = 1e-6;
  let curTemp = ctx.startTemp ?? null;
  let lastExtrude = -1;
  for (let i = resolved.length - 1; i >= 0; i--) if (resolved[i].type !== 'travel') { lastExtrude = i; break; }
  const limitReported = new Set();
  const once = (code, text, index) => { if (limitReported.has(code)) return; limitReported.add(code); out.push(msg('error', code, text, { index })); };

  const loX = (bv.minX || 0) - eps, loY = (bv.minY || 0) - eps, hiX = bv.x + eps, hiY = bv.y + eps, hiZ = bv.z + eps;
  const outside = p => p.x < loX || p.y < loY || p.z < -eps || p.x > hiX || p.y > hiY || p.z > hiZ;
  for (let si = 0; si < resolved.length; si++) {
    const s = resolved[si];
    if (s.temp != null) curTemp = s.temp;
    if (s.accel != null && !(s.accel > 0 && s.accel <= LIMITS.maxAccel)) once('accel', `Segment ${s.index}: Beschleunigung ${s.accel} ausserhalb 1 bis ${LIMITS.maxAccel} mm/s2`, s.index);
    if (Number.isFinite(s.feed) && s.feed > LIMITS.maxSpeed * 60 + eps) once('speed', `Segment ${s.index}: Tempo ${+(s.feed / 60).toFixed(1)} mm/s ueber ${LIMITS.maxSpeed} mm/s`, s.index);
    if (s.type === 'travel' && Number.isFinite(s.feed) && s.feed < LIMITS.minTravelSpeed * 60 - eps) once('travel-speed', `Segment ${s.index}: Fahrt mit ${+(s.feed / 60).toFixed(3)} mm/s unter ${LIMITS.minTravelSpeed} mm/s`, s.index);
    if (s.dwell > LIMITS.maxDwell) once('dwell', `Segment ${s.index}: Wartezeit ${s.dwell} s ueber ${LIMITS.maxDwell} s`, s.index);
    if (s.type !== 'travel' && si !== lastExtrude && curTemp != null && curTemp < LIMITS.minExtrudeTemp) once('cold-extrude', `Segment ${s.index}: Extrusion bei ${curTemp} Grad, mindestens ${LIMITS.minExtrudeTemp} Grad noetig`, s.index);
    if (!(Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.z) && Number.isFinite(s.e) && Number.isFinite(s.feed) && Number.isFinite(s.time))) {
      for (const k of ['x', 'y', 'z', 'e', 'feed', 'time']) {
        if (!Number.isFinite(s[k])) {
          out.push(msg('error', 'nan', `Segment ${s.index}: ${k} = ${s[k]} ist keine endliche Zahl`, { index: s.index }));
        }
      }
    }
    if (!Number.isInteger(s.layer) || s.layer < 1) {
      out.push(msg('error', 'layer', `Segment ${s.index}: Schicht ${s.layer} muss eine ganze Zahl ab 1 sein`, { index: s.index }));
    } else if (s.layer < lastLayer) {
      out.push(msg('error', 'layer-order', `Segment ${s.index}: Schicht ${s.layer} nach Schicht ${lastLayer}, Schichten muessen aufsteigen`, { index: s.index }));
    } else lastLayer = s.layer;

    const p = outside(s) ? s : s.from && outside(s.from) ? s.from : null;
    if (p) {
      const range = bv.minX || bv.minY ? ` (X ${bv.minX || 0} bis ${bv.x}, Y ${bv.minY || 0} bis ${bv.y})` : '';
      out.push(msg('error', 'build-volume', `Segment ${s.index}: Punkt (${p.x}, ${p.y}, ${p.z}) liegt ausserhalb des Bauraums ${bv.x} x ${bv.y} x ${bv.z}${range}`, { index: s.index }));
    } else if (bv.exclude && excludedReported < 5) {
      const a = s.from || s;
      const r = bv.exclude.find(r => segmentHitsRect(a, s, r));
      if (r) {
        excludedReported++;
        out.push(msg('error', 'build-volume', `Segment ${s.index}: Bahn beruehrt den Sperrbereich X ${r.minX} bis ${r.maxX}, Y ${r.minY} bis ${r.maxY}`, { index: s.index }));
      }
    }

    if (s.type === 'travel') continue;
    extrusions++;

    const sec = s.section || {};
    const layerSec = hasLayerHeight(sec);
    const hRef = layerSec ? sec.h : ctx.layerHeightRef;
    const zLow = Math.min(s.z, s.from ? s.from.z : s.z);
    if (zLow < hRef / 2 - eps) {
      out.push(msg('error', 'z-min', `Segment ${s.index}: Extrusion bei Z ${zLow} unter halber Schichthoehe (${hRef / 2} mm)`, { index: s.index }));
    }

    if (s.flowRate > ctx.maxFlow * (1 + 1e-6)) {
      out.push(msg('error', 'flow', `Segment ${s.index}: Volumenstrom ${s.flowRate.toFixed(2)} mm3/s ueber der Grenze ${ctx.maxFlow} mm3/s`, { index: s.index }));
    }

    if (s.type === 'extrude') {
      if (ctx.slowFloor !== false && s.speed < LIMITS.minExtrudeSpeed) {
        out.push(msg('warning', 'slow', `Segment ${s.index}: Tempo ${s.speed.toFixed(4)} mm/s unter ${LIMITS.minExtrudeSpeed} mm/s: Bambu Drucker fahren real nicht langsamer als etwa 0.1 mm/s (X2D gemessen), die Stelle laeuft schneller und kuerzer als geplant`, { index: s.index }));
      }
      if (layerSec && ctx.nozzle) {
        const tip = 2 * ctx.nozzle;
        if (sec.w > tip + sec.h + eps) {
          out.push(msg('warning', 'wide-line', `Segment ${s.index}: Breite ${sec.w} mm groesser als Spitze + Hoehe (${(tip + sec.h).toFixed(2)} mm), experimentell`, { index: s.index }));
        }
      }
      if (s.e <= 0) out.push(msg('warning', 'no-e', `Segment ${s.index}: Extrusion ohne Material (E = 0)`, { index: s.index }));
    }
    if (s.type === 'stationary' && s.volume > LIMITS.stationaryMaxVolume) {
      out.push(msg('error', 'blob', `Segment ${s.index}: stehende Extrusion ${s.volume} mm3 ueber ${LIMITS.stationaryMaxVolume} mm3`, { index: s.index }));
    } else if (s.type === 'stationary' && s.volume > LIMITS.stationaryWarnVolume) {
      out.push(msg('warning', 'blob', `Segment ${s.index}: stehende Extrusion ${s.volume} mm3 ueber ${LIMITS.stationaryWarnVolume} mm3, besser Z heben oder weiterfahren`, { index: s.index }));
    }
    if (s.temp != null && (s.temp > LIMITS.maxNozzleTemp || s.temp < 0)) {
      out.push(msg('error', 'temp', `Segment ${s.index}: Temperatur ${s.temp} ausserhalb 0 bis ${LIMITS.maxNozzleTemp}`, { index: s.index }));
    } else if (s.temp != null && ctx.materialRange && s.temp > ctx.materialRange[1] + LIMITS.tempOverMaterial) {
      out.push(msg('error', 'temp', `Segment ${s.index}: Temperatur ${s.temp} mehr als ${LIMITS.tempOverMaterial} Grad ueber dem Materialbereich ${ctx.materialRange.join(' bis ')}`, { index: s.index }));
    } else if (s.temp != null && ctx.materialRange && (s.temp < ctx.materialRange[0] || s.temp > ctx.materialRange[1])) {
      out.push(msg('warning', 'temp-range', `Segment ${s.index}: Temperatur ${s.temp} ausserhalb des Materialbereichs ${ctx.materialRange.join(' bis ')}`, { index: s.index }));
    }
    if (s.fan != null && !(s.fan >= 0 && s.fan <= 100)) {
      out.push(msg('error', 'fan', `Segment ${s.index}: Luefter ${s.fan} ausserhalb 0 bis 100`, { index: s.index }));
    }
  }

  if (!extrusions) out.push(msg('error', 'empty', 'Die Bahn enthaelt keine Extrusion'));

  if (ctx.testMode !== false) {
    const layers = ctx.layers;
    if (layers && layers.count > LIMITS.testModeMaxLayers) {
      const cut = layers.order[LIMITS.testModeMaxLayers];
      const z = cut.minZ ?? cut.maxZ;
      out.push(msg('error', 'testmode-layers',
        `Testmodus: ${layers.count} Schichten, erlaubt sind ${LIMITS.testModeMaxLayers}. ` +
        `Abgeschnitten wuerde ab Schicht ${LIMITS.testModeMaxLayers + 1} (beginnt bei Z ${z != null ? z.toFixed(3) : '?'} mm). ` +
        'Testmodus abschalten mit testMode: false bzw. --no-testmode.'));
    }
    if (resolved.length > LIMITS.testModeMaxSegments) {
      const cutSeg = resolved[LIMITS.testModeMaxSegments];
      out.push(msg('error', 'testmode-segments',
        `Testmodus: ${resolved.length} Segmente, erlaubt sind ${LIMITS.testModeMaxSegments}. ` +
        `Abgeschnitten wuerde ab Segment ${LIMITS.testModeMaxSegments + 1} (Schicht ${cutSeg.layer}, Z ${cutSeg.z} mm). ` +
        'Testmodus abschalten mit testMode: false bzw. --no-testmode.'));
    }
  }
  if (ctx.totalSec != null && ctx.totalSec > LIMITS.warnPrintMinutes * 60) {
    out.push(msg('warning', 'long-print', `Druckzeit ${Math.round(ctx.totalSec / 60)} min, ueber ${LIMITS.warnPrintMinutes} min`));
  }
  return out;
}

export function checkOps(ops, { buildVolume: bv, zOffset = 0 }) {
  const out = [];
  const eps = 1e-6;
  const pos = { X: null, Y: null, Z: null };
  const lim = { X: bv.x, Y: bv.y, Z: bv.z - zOffset };
  const low = { X: bv.minX || 0, Y: bv.minY || 0, Z: Math.max(0, -zOffset) };
  let reported = 0;
  const AXES = ['X', 'Y', 'Z'];
  for (const op of ops) {
    if (op.op !== 'move') continue;
    for (const ax of AXES) {
      if (op.axes[ax] == null) continue;
      pos[ax] = op.axes[ax];
      if ((pos[ax] < low[ax] - eps || pos[ax] > lim[ax] + eps) && reported < 5) {
        reported++;
        const what = op.kind === 'hop' ? 'Z Hub' : op.kind === 'travel' ? 'Fahrt' : 'Bewegung';
        out.push(msg('error', 'build-volume', `${what} auf ${ax} ${pos[ax]} ausserhalb des Bauraums (${low[ax]} bis ${lim[ax]})`));
      }
    }
  }
  return out;
}

export function checkLayerTimes(ops, layers, { tested = null } = {}) {
  const times = new Map();
  let cur = null;
  for (const op of ops) {
    if (op.op === 'layer') { cur = op.n; if (!times.has(cur)) times.set(cur, { t: 0, h: op.h }); continue; }
    if (cur != null && op.time > 0) times.get(cur).t += op.time;
  }
  const short = [];
  for (const [n, { t, h }] of times) {
    const need = Math.max(LIMITS.minLayerTime, LIMITS.minLayerTimeH2 * (h || 0) ** 2);
    if (t < need - 1e-9) short.push({ n, t, need });
  }
  if (!short.length) return [];
  const list = short.slice(0, 6).map(x => `${x.n} (${x.t.toFixed(1)} s)`).join(', ') + (short.length > 6 ? ', ...' : '');
  const text = `${short.length} von ${layers.count} Schichten kuerzer als die Mindestzeit max(${LIMITS.minLayerTime} s, ${LIMITS.minLayerTimeH2} h^2 s): ${list}`;
  if (tested) return [msg('info', 'layer-time', `${text}. Laut Modell erprobt: ${tested}`)];
  return [msg('warning', 'layer-time', `${text}. Kurze Schichten kuehlen kaum ab, langsamer drucken oder Luefter pruefen.`)];
}

function segmentHitsRect(a, b, r) {
  let t0 = 0, t1 = 1;
  const dx = b.x - a.x, dy = b.y - a.y;
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  return clip(-dx, a.x - r.minX) && clip(dx, r.maxX - a.x) && clip(-dy, a.y - r.minY) && clip(dy, r.maxY - a.y);
}

export function checkGcodeText(gcode, { top, bbox = null, frame = 'bambu' }) {
  const out = [];
  const left = gcode.match(/\[(NOZZLE_TEMP|BED_TEMP|LAYER_COUNT|Z_LIFT|Z_PARK|Z_PARK_LOW|FAN_START_LAYER|FAN_PWM|BBOX_[A-Z_]+|PRINT_BED_[A-Z]+|FL_PRINT_[A-Z]+)\]/g);
  if (left) out.push(msg('error', 'placeholder', `Platzhalter uebrig: ${[...new Set(left)].join(', ')}`));
  const lines = gcode.split('\n');
  const suspect = /NaN|Infinity|undefined/.test(gcode) || /\sF0(\.0+)?(\s|$)/m.test(gcode) || /\d[eE][-+]?\d/.test(gcode);
  for (let i = 0; suspect && i < lines.length; i++) {
    const code = lines[i].split(';')[0];
    if (/NaN|Infinity|undefined/.test(code)) out.push(msg('error', 'nan-text', `Zeile ${i + 1}: ${lines[i]}`));
    if (/^\s*G[01]\b.*\sF0(\.0+)?(\s|$)/.test(code)) out.push(msg('error', 'feed-zero', `Zeile ${i + 1}: F0`));
    if (/\d[eE][-+]?\d/.test(code)) out.push(msg('error', 'exponent', `Zeile ${i + 1}: Zahl in Exponentialschreibweise: ${lines[i].trim()}`));
  }
  const markers = frame === 'bambu'
    ? ['; HEADER_BLOCK_START', '; HEADER_BLOCK_END', '; CONFIG_BLOCK_START', '; CONFIG_BLOCK_END', '; EXECUTABLE_BLOCK_START', '; EXECUTABLE_BLOCK_END']
    : ['; HEADER_BLOCK_START', '; HEADER_BLOCK_END'];
  const count = new Map(markers.map(m => [m, 0]));
  for (const l of lines) if (l.charCodeAt(0) === 59 || l.charCodeAt(0) === 32) { const t = l.trim(); if (count.has(t)) count.set(t, count.get(t) + 1); }
  for (const marker of markers) {
    const n = count.get(marker);
    if (n !== 1) out.push(msg('error', 'frame', `${marker} steht ${n} mal in der Datei`));
  }
  const startIdx = lines.findIndex(l => l.startsWith('; sliceup toolpath start'));
  const endIdx = lines.findIndex(l => l.startsWith('; sliceup toolpath end'));
  if (endIdx >= 0 && !lines.slice(endIdx + 1).some(l => HEATERS_OFF.test(l.split(';')[0]))) {
    out.push(msg('error', 'end-heaters', 'Der Endcode schaltet die Heizungen nicht aus (M104 S0, M140 S0, TURN_OFF_HEATERS, END_PRINT oder PRINT_END fehlt)'));
  }
  if (endIdx >= 0) {
    const rect = bbox ? {
      minX: bbox.minX - LIMITS.endBboxMargin, maxX: bbox.maxX + LIMITS.endBboxMargin,
      minY: bbox.minY - LIMITS.endBboxMargin, maxY: bbox.maxY + LIMITS.endBboxMargin
    } : null;
    const need = top + LIMITS.zEndMinClearance;
    const p = { x: null, y: null, z: null };
    let relative = false;
    let clearanceReported = false;
    let from = Math.max(0, startIdx);
    let fast = endIdx >= from;
    for (let i = from; fast && i <= endIdx; i++) if (lines[i].includes('G91')) fast = false;
    if (fast) {
      for (let i = endIdx; i >= from && (p.x == null || p.y == null || p.z == null); i--) {
        const code = lines[i].split(';')[0].trim();
        if (!/^G[01]\b/.test(code)) continue;
        const w = {};
        for (const m of code.matchAll(/\b([XYZ])(-?[\d.]+)/g)) w[m[1]] = parseFloat(m[2]);
        if (p.x == null && w.X != null) p.x = w.X;
        if (p.y == null && w.Y != null) p.y = w.Y;
        if (p.z == null && w.Z != null) p.z = w.Z;
      }
      from = endIdx + 1;
    }
    for (let i = from; i < lines.length; i++) {
      const code = lines[i].split(';')[0].trim();
      if (/^G91\b/.test(code)) { relative = true; continue; }
      if (/^G90\b/.test(code)) { relative = false; continue; }
      if (!/^G[0-3]\b/.test(code)) continue;
      const w = {};
      for (const m of code.matchAll(/\b([XYZ])(-?[\d.]+)/g)) w[m[1]] = parseFloat(m[2]);
      const prev = { ...p };
      for (const [ax, k] of [['X', 'x'], ['Y', 'y'], ['Z', 'z']]) {
        if (w[ax] == null) continue;
        p[k] = relative && p[k] != null ? p[k] + w[ax] : w[ax];
      }
      if (i <= endIdx) continue;
      if (w.Z != null && !relative && w.Z < top - 1e-6) {
        out.push(msg('error', 'end-z', `Zeile ${i + 1}: Endcode faehrt auf Z ${w.Z} unter die gedruckte Hoehe ${top}`));
      }
      const xyMoves = (w.X != null || w.Y != null) && prev.x != null && prev.y != null && p.x != null && p.y != null;
      if (rect && xyMoves && !clearanceReported) {
        const zLow = Math.min(prev.z ?? p.z, p.z ?? prev.z);
        if (zLow < need - 1e-6 && segmentHitsRect({ x: prev.x, y: prev.y }, { x: p.x, y: p.y }, rect)) {
          clearanceReported = true;
          out.push(msg('error', 'end-clearance',
            `Zeile ${i + 1}: Endcode faehrt bei Z ${+zLow.toFixed(3)} ueber den Druck (hoechste Stelle Z ${+top.toFixed(3)}), ` +
            `mindestens ${LIMITS.zEndMinClearance} mm Abstand noetig: ${lines[i].trim()}`));
        }
      }
    }
  }
  return out;
}
