import { FILAMENT_AREA, LIMITS, BAMBU_ROLES } from './constants.js';
import { roundTo, roundFeed, floorFeed } from './format.js';
import {
  SEGMENT_TYPES, SEGMENT_DEFAULTS, sectionModel, validateSection, normalizeRetract, dist3, distXY
} from './geometry.js';

export function sectionArea(section) {
  if (!section) return NaN;
  const m = sectionModel(section);
  return m.area ? m.area(section) : NaN;
}

export function segmentVolume(section, length) {
  const m = sectionModel(section);
  return m.area ? m.area(section) * length : section.volume;
}

export const eFromVolume = (volume, flow = 1) => volume * flow / FILAMENT_AREA;
export const volumeFromE = e => e * FILAMENT_AREA;

export function extrusionE(section, length, flow = 1) {
  return eFromVolume(segmentVolume(section, length), flow);
}

export const pinDiameter = (flowRate, riseSpeed) => Math.sqrt(4 * flowRate / (Math.PI * riseSpeed));
export const pinRiseSpeed = (flowRate, diameter) => 4 * flowRate / (Math.PI * diameter * diameter);
export const pinFlowRate = (diameter, riseSpeed) => Math.PI * diameter * diameter / 4 * riseSpeed;

export function previewSize(section, ctx = {}) {
  if (!section) return { w: null, h: null };
  const p = sectionModel(section).preview(section);
  return { w: p.w ?? ctx.nozzle ?? 0.4, h: p.h ?? ctx.layerHeightRef ?? 0.2 };
}

const q3 = v => roundTo(v, 3);

function problem(list, level, code, message, index) {
  list.push({ level, code, message, index });
}

const ROLE_SET = new Set(BAMBU_ROLES);
const ROLE_BY_LOWER = new Map(BAMBU_ROLES.map(r => [r.toLowerCase(), r]));

function collector() {
  const map = new Map();
  return {
    add(key, index, data) {
      const e = map.get(key);
      if (e) e.count++;
      else map.set(key, { count: 1, first: index, data });
    },
    entries: () => [...map.entries()]
  };
}

export function resolvePath(segments, ctx) {
  const maxFlow = ctx.maxFlow;
  const travelSpeed = ctx.travelSpeed ?? 200;
  const nudge = ctx.previewNudge ?? 0;
  const problems = [];
  const out = [];
  let pos = ctx.startPosition ? { x: q3(ctx.startPosition.x), y: q3(ctx.startPosition.y), z: q3(ctx.startPosition.z) } : null;
  let clamped = 0, dropped = 0, nudged = 0;
  const roles = collector(), extruders = collector(), feedShift = collector(), retractIgnored = collector();
  let worstShift = null;
  let lastSrc = null, lastSection = null, lastPreview = null;

  const noteFeed = (index, wanted, feed) => {
    const shift = Math.abs(feed - wanted) / wanted;
    if (shift > LIMITS.feedRoundingWarn) {
      feedShift.add('shift', index);
      if (!worstShift || shift > worstShift.shift) worstShift = { index, shift, wanted, feed };
    }
  };

  segments.forEach((seg, index) => {
    if (!seg || !SEGMENT_TYPES.includes(seg.type)) {
      problem(problems, 'error', 'segment-type', `Segment ${index}: unbekannter Typ ${seg && seg.type} (erlaubt: ${SEGMENT_TYPES.join(', ')})`, index);
      return;
    }
    const target = { x: q3(seg.x), y: q3(seg.y), z: q3(seg.z) };
    if (!Number.isFinite(target.x) || !Number.isFinite(target.y) || !Number.isFinite(target.z)) {
      const k = !Number.isFinite(target.x) ? 'x' : !Number.isFinite(target.y) ? 'y' : 'z';
      problem(problems, 'error', 'nan', `Segment ${index}: ${k} ist keine endliche Zahl (${seg[k]})`, index);
      return;
    }
    let role = seg.role ?? SEGMENT_DEFAULTS.role;
    if (seg.type !== 'travel' && !ROLE_SET.has(role)) {
      const canon = ROLE_BY_LOWER.get(String(role).toLowerCase());
      roles.add(String(role), index, canon || null);
      if (canon) role = canon;
    }
    const extruder = seg.extruder ?? SEGMENT_DEFAULTS.extruder;
    if (extruder !== 0) extruders.add(String(extruder), index);
    let retract = null;
    if (seg.retract != null) {
      if (seg.type !== 'travel') retractIgnored.add('r', index);
      else {
        try {
          retract = normalizeRetract(seg.retract);
        } catch (e) {
          problem(problems, 'error', 'retract', `Segment ${index}: ${e.message}`, index);
          return;
        }
      }
    }
    if (seg.type === 'extrude') {
      if (!pos) {
        problem(problems, 'error', 'no-start', `Segment ${index}: Extrusion ohne bekannte Startposition, die Bahn muss mit einer Fahrt (travel) beginnen`, index);
        return;
      }
      const src = seg.section || null;
      let section, preview;
      if (src !== null && src === lastSrc) { section = lastSection; preview = lastPreview; }
      else {
        section = src ? { ...src } : null;
        const secError = validateSection(section);
        if (secError) {
          problem(problems, 'error', section ? 'section' : 'no-section', `Segment ${index}: ${secError}`, index);
          return;
        }
        preview = null;
      }
      const flow = seg.flow ?? SEGMENT_DEFAULTS.flow;
      if (!(Number.isFinite(flow) && flow >= 0)) {
        problem(problems, 'error', 'flow-factor', `Segment ${index}: Flussfaktor ${flow} ungueltig`, index);
        return;
      }
      if (preview === null) {
        preview = previewSize(section, ctx);
        lastSrc = src; lastSection = section; lastPreview = preview;
      }
      let wasNudged = false;
      if (nudge > 0 && target.x === pos.x && target.y === pos.y && target.z !== pos.z) {
        target.x = q3(pos.x + nudge);
        wasNudged = true;
        nudged++;
      }
      const length = dist3(pos, target);
      if (!(length > 1e-9)) {
        dropped++;
        return;
      }
      const volume = segmentVolume(section, length);
      if (!Number.isFinite(volume) || volume < 0) {
        problem(problems, 'error', 'volume', `Segment ${index}: Volumen ungueltig (${volume})`, index);
        return;
      }
      const e = roundTo(volume * flow / FILAMENT_AREA, 5);
      const fil = volumeFromE(e);
      const s1 = seg.speed != null ? seg.speed : null;
      const s2 = seg.flowRate != null && fil > 0 ? seg.flowRate * length / fil : null;
      if (s1 == null && s2 == null) {
        problem(problems, 'error', 'no-speed', `Segment ${index}: weder Tempo noch Volumenstrom gesetzt`, index);
        return;
      }
      let v = s1 != null && s2 != null ? Math.min(s1, s2) : s1 != null ? s1 : s2;
      if (!(v > 0) || !Number.isFinite(v)) {
        problem(problems, 'error', 'speed', `Segment ${index}: Tempo ungueltig (${v})`, index);
        return;
      }
      let feed = roundFeed(v * 60);
      let wasClamped = false;
      if (fil > 0 && fil / (length / (feed / 60)) > maxFlow * (1 + 1e-9)) {
        v = maxFlow * length / fil;
        feed = floorFeed(v * 60);
        wasClamped = true;
        clamped++;
      }
      if (!(feed >= LIMITS.minFeed)) {
        problem(problems, 'error', 'feed-zero', `Segment ${index}: Vorschub faellt auf 0 (Tempo ${v} mm/s)`, index);
        return;
      }
      if (!wasClamped) noteFeed(index, v * 60, feed);
      const time = length / (feed / 60);
      out.push({
        index, type: 'extrude', layer: seg.layer ?? SEGMENT_DEFAULTS.layer, role, extruder, fan: seg.fan ?? null, temp: seg.temp ?? null,
        accel: seg.accel ?? null, dwell: seg.dwell ?? 0, retract, wipe: !!seg.wipe, comment: seg.comment ?? null, meta: seg.meta ?? null,
        flow, section, from: pos, x: target.x, y: target.y, z: target.z, length,
        lengthXY: distXY(pos, target), volume, e, feed, speed: feed / 60, time,
        flowRate: fil / time, preview, clamped: wasClamped, nudged: wasNudged
      });
      pos = target;
      return;
    }

    const base = {
      index,
      type: seg.type,
      layer: seg.layer ?? SEGMENT_DEFAULTS.layer,
      role,
      extruder,
      fan: seg.fan ?? null,
      temp: seg.temp ?? null,
      accel: seg.accel ?? null,
      dwell: seg.dwell ?? 0,
      retract,
      wipe: !!seg.wipe,
      comment: seg.comment ?? null,
      meta: seg.meta ?? null,
      flow: seg.flow ?? SEGMENT_DEFAULTS.flow,
      section: seg.section ? { ...seg.section } : null
    };

    if (seg.type === 'travel') {
      const from = pos;
      const length = from ? dist3(from, target) : 0;
      const lengthXY = from ? distXY(from, target) : Infinity;
      const feed = roundFeed((seg.speed ?? travelSpeed) * 60);
      if (!(feed >= LIMITS.minFeed)) {
        problem(problems, 'error', 'feed-zero', `Segment ${index}: Fahrtempo ungueltig (${seg.speed ?? travelSpeed} mm/s)`, index);
        return;
      }
      out.push({ ...base, from, x: target.x, y: target.y, z: target.z, length, lengthXY, volume: 0, e: 0,
        feed, speed: feed / 60, time: length / (feed / 60), flowRate: 0, preview: { w: null, h: null } });
      pos = target;
      return;
    }

    if (!pos) {
      problem(problems, 'error', 'no-start', `Segment ${index}: Extrusion ohne bekannte Startposition, die Bahn muss mit einer Fahrt (travel) beginnen`, index);
      return;
    }
    const secError = validateSection(base.section);
    if (secError) {
      problem(problems, 'error', base.section ? 'section' : 'no-section', `Segment ${index}: ${secError}`, index);
      return;
    }
    if (!(Number.isFinite(base.flow) && base.flow >= 0)) {
      problem(problems, 'error', 'flow-factor', `Segment ${index}: Flussfaktor ${base.flow} ungueltig`, index);
      return;
    }
    const preview = previewSize(base.section, ctx);

    if (seg.type === 'stationary') {
      if (target.x !== pos.x || target.y !== pos.y || target.z !== pos.z) {
        problem(problems, 'error', 'stationary-moves', `Segment ${index}: stehende Extrusion darf sich nicht bewegen`, index);
        return;
      }
      if (base.section.model !== 'volume') {
        problem(problems, 'error', 'section', `Segment ${index}: stehende Extrusion braucht den Querschnitt volume (feste mm3)`, index);
        return;
      }
      const volume = base.section.volume;
      if (seg.speed != null && seg.flowRate == null && !(seg.duration > 0)) {
        problem(problems, 'error', 'stationary-speed', `Segment ${index}: stehende Extrusion mit speed ${seg.speed} mm/s, ohne Bewegung braucht sie flowRate (mm3/s) oder duration (s)`, index);
        return;
      }
      let rate;
      if (seg.duration > 0) rate = volume * base.flow / seg.duration;
      else if (seg.flowRate > 0) rate = seg.flowRate;
      else {
        problem(problems, 'error', 'no-speed', `Segment ${index}: stehende Extrusion ohne flowRate (mm3/s) oder duration (s)`, index);
        return;
      }
      let wasClamped = false;
      if (rate > maxFlow) { rate = maxFlow; wasClamped = true; clamped++; }
      const e = roundTo(volume * base.flow / FILAMENT_AREA, 5);
      let feed = roundFeed(rate / FILAMENT_AREA * 60);
      if (feed / 60 * FILAMENT_AREA > maxFlow * (1 + 1e-9)) feed = floorFeed(maxFlow / FILAMENT_AREA * 60);
      if (!(feed > 0) || feed < LIMITS.minFeed || !(e > 0)) {
        problem(problems, 'error', 'feed-zero', `Segment ${index}: Vorschub faellt auf 0`, index);
        return;
      }
      if (!wasClamped) noteFeed(index, rate / FILAMENT_AREA * 60, feed);
      const time = e / (feed / 60);
      out.push({ ...base, from: { ...pos }, x: pos.x, y: pos.y, z: pos.z, length: 0, lengthXY: 0,
        volume, e, feed, speed: 0, time, flowRate: volumeFromE(e) / time, preview, clamped: wasClamped });
      return;
    }
  });

  for (const [name, { count, first, data }] of roles.entries()) {
    if (data) {
      problem(problems, 'info', 'role-case', `Rolle "${name}" als "${data}" geschrieben (Bambu Studio unterscheidet Gross und Kleinschreibung), ${count} Segment(e) ab Segment ${first}`, first);
    } else {
      problem(problems, 'warning', 'role', `Rolle "${name}" kennt Bambu Studio nicht, die Vorschau zeigt sie ohne Farbe (${count} Segment(e) ab Segment ${first}). Erlaubt: ${BAMBU_ROLES.join(', ')}`, first);
    }
  }
  for (const [name, { count, first }] of extruders.entries()) {
    problem(problems, 'warning', 'extruder', `Extruder ${name} wird noch nicht ausgegeben (kein Werkzeugwechsel), ${count} Segment(e) ab Segment ${first} laufen mit dem aktiven Extruder`, first);
  }
  for (const [, { count, first }] of retractIgnored.entries()) {
    problem(problems, 'warning', 'retract-ignored', `retract gilt nur fuer Fahrten (travel), bei ${count} Segment(en) ab Segment ${first} ignoriert`, first);
  }
  for (const [, { count }] of feedShift.entries()) {
    const w = worstShift;
    problem(problems, 'warning', 'feed-rounding',
      `${count} Segment(e): das Runden von F verschiebt Tempo und Volumenstrom um mehr als ${LIMITS.feedRoundingWarn * 100} %, ` +
      `am staerksten Segment ${w.index} (F${roundTo(w.wanted, 4)} gewuenscht, F${w.feed} geschrieben, ${(w.shift * 100).toFixed(1)} %). Zeit und Volumenstrom rechnen mit dem geschriebenen Wert.`, w.index);
  }
  if (clamped) problem(problems, 'info', 'flow-clamped', `${clamped} Segment(e) auf die Volumenstromgrenze ${maxFlow} mm3/s gedrosselt`, null);
  if (dropped) problem(problems, 'info', 'zero-length', `${dropped} Extrusionssegment(e) ohne Laenge nach dem Runden auf 0.001 mm weggelassen`, null);
  if (nudged) problem(problems, 'info', 'preview-nudge', `${nudged} senkrechte Extrusion(en) um ${nudge} mm in X versetzt, damit Bambu Studio sie als Extrusion zeigt`, null);
  return { segments: out, problems, counts: { clamped, dropped, nudged } };
}
