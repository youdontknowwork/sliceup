import { LIMITS } from './constants.js';
export const SEGMENT_TYPES = Object.freeze(['extrude', 'travel', 'stationary']);

const finitePos = v => Number.isFinite(v) && v > 0;
export const SECTION_MODELS = Object.freeze({
  stadium: Object.freeze({
    fields: Object.freeze(['w', 'h']), layerHeight: true,
    area: s => s.h * (s.w - s.h * (1 - Math.PI / 4)),
    preview: s => ({ w: s.w, h: s.h })
  }),
  rect: Object.freeze({
    fields: Object.freeze(['w', 'h']), layerHeight: true,
    area: s => s.w * s.h,
    preview: s => ({ w: s.w, h: s.h })
  }),
  circle: Object.freeze({
    fields: Object.freeze(['d']), layerHeight: false,
    area: s => Math.PI * s.d * s.d / 4,
    preview: s => ({ w: s.d, h: s.d })
  }),
  volume: Object.freeze({
    fields: Object.freeze(['volume']), layerHeight: false,
    area: null,
    preview: s => ({ w: s.w ?? null, h: s.h ?? null })
  })
});

export function sectionModel(section) {
  const m = section && SECTION_MODELS[section.model];
  if (!m) throw new Error(`Unbekanntes Querschnittsmodell: ${section && section.model} (erlaubt: ${Object.keys(SECTION_MODELS).join(', ')})`);
  return m;
}

export const hasLayerHeight = section => !!(section && SECTION_MODELS[section.model] && SECTION_MODELS[section.model].layerHeight);

export function validateSection(section) {
  if (!section || typeof section !== 'object') return 'kein Querschnitt';
  const m = SECTION_MODELS[section.model];
  if (!m) return `unbekanntes Querschnittsmodell ${section.model} (erlaubt: ${Object.keys(SECTION_MODELS).join(', ')})`;
  for (const f of m.fields) {
    if (!finitePos(section[f])) return `Querschnitt ${section.model}: ${f} muss eine Zahl > 0 sein (ist ${section[f]})`;
  }
  return null;
}

export const stadium = (w, h) => ({ model: 'stadium', w, h });
export const rect = (w, h) => ({ model: 'rect', w, h });
export const circle = d => ({ model: 'circle', d, w: d, h: d });
export const volume = (v, preview = {}) => ({ model: 'volume', volume: v, w: preview.w, h: preview.h });

export function dist3(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function distXY(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function polar(cx, cy, r, angleRad) {
  return { x: cx + r * Math.cos(angleRad), y: cy + r * Math.sin(angleRad) };
}

export const SEGMENT_DEFAULTS = Object.freeze({
  section: null,
  flow: 1,
  speed: null,
  flowRate: null,
  fan: null,
  temp: null,
  extruder: 0,
  role: 'Outer wall',
  layer: 1,
  accel: null
});
const DEFAULTS = SEGMENT_DEFAULTS;

export const SEGMENT_KEYS = Object.freeze(new Set([...Object.keys(DEFAULTS), 'duration', 'dwell', 'retract', 'wipe', 'comment', 'meta']));

export const POINT_INFO_KEYS = Object.freeze(new Set(['t', 'k', 'n', 'angle', 'turn', 'turnIndex', 'r']));

const RETRACT_KEYS = new Set(['len', 'speed', 'deSpeed', 'hop', 'speedF', 'deSpeedF']);

export function normalizeRetract(r) {
  if (r == null) return null;
  if (r === false) return false;
  if (typeof r !== 'object' || Array.isArray(r)) throw new Error(`retract muss null, false oder ein Objekt { len, speed, deSpeed, hop } sein (ist ${JSON.stringify(r)})`);
  for (const k of Object.keys(r)) {
    if (!RETRACT_KEYS.has(k)) throw new Error(`retract: unbekanntes Feld ${k} (erlaubt: len, speed, deSpeed, hop)`);
  }
  const num = (v, name) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`retract: ${name} muss eine endliche Zahl sein (ist ${JSON.stringify(v)})`);
    return v;
  };
  const len = num(r.len, 'len');
  if (len < 0) throw new Error(`retract: len darf nicht negativ sein (ist ${len})`);
  if (len === 0) return false;
  let speedF;
  if (r.speedF != null) speedF = num(r.speedF, 'speedF');
  else speedF = num(r.speed ?? 30, 'speed') * 60;
  let deSpeedF;
  if (r.deSpeedF != null) deSpeedF = num(r.deSpeedF, 'deSpeedF');
  else if (r.deSpeed != null) deSpeedF = num(r.deSpeed, 'deSpeed') * 60;
  else deSpeedF = speedF;
  const hop = num(r.hop ?? 0, 'hop');
  if (!(speedF > 0) || !(deSpeedF > 0)) throw new Error('retract: speed und deSpeed muessen > 0 sein');
  if (hop < 0) throw new Error(`retract: hop darf nicht negativ sein (ist ${hop})`);
  if (len > LIMITS.maxRetractLen) throw new Error(`retract: len ${len} ueber ${LIMITS.maxRetractLen} mm`);
  if (hop > LIMITS.maxHop) throw new Error(`retract: hop ${hop} ueber ${LIMITS.maxHop} mm`);
  if (speedF > LIMITS.maxRetractSpeed * 60 || deSpeedF > LIMITS.maxRetractSpeed * 60) throw new Error(`retract: Tempo ueber ${LIMITS.maxRetractSpeed} mm/s`);
  return { len, speedF: Math.round(speedF), deSpeedF: Math.round(deSpeedF), hop };
}

function applySpeedChoice(target, opts) {
  const hasSpeed = Object.prototype.hasOwnProperty.call(opts, 'speed');
  const hasRate = Object.prototype.hasOwnProperty.call(opts, 'flowRate');
  if (hasSpeed && !hasRate) target.flowRate = null;
  if (hasRate && !hasSpeed) target.speed = null;
}

export class PathBuilder {
  constructor({ start = null, defaults = {} } = {}) {
    this._pos = start ? { x: start.x, y: start.y, z: start.z } : null;
    this._d = { ...DEFAULTS };
    this.set(defaults);
    this._segs = [];
  }

  get position() { const p = this._pos; return p ? { x: p.x, y: p.y, z: p.z } : null; }
  get currentLayer() { return this._d.layer; }

  set(opts = {}) {
    applySpeedChoice(this._d, opts);
    for (const [k, v] of Object.entries(opts)) {
      if (!(k in DEFAULTS)) throw new Error(`Unbekannter Standardwert: ${k}`);
      this._d[k] = (k === 'section' && v) ? { ...v } : v;
    }
    return this;
  }

  layer(n) { this._d.layer = n; return this; }
  nextLayer() { this._d.layer += 1; return this; }

  _make(type, x, y, z, opts) {
    const d = this._d;
    let section = d.section, flow = d.flow, speed = d.speed, flowRate = d.flowRate, fan = d.fan, temp = d.temp;
    let extruder = d.extruder, role = d.role, layer = d.layer, accel = d.accel;
    let duration, dwell, retract, wipe, comment, meta;
    let hasSpeed = false, hasRate = false;
    for (const k in opts) {
      if (!Object.prototype.hasOwnProperty.call(opts, k)) continue;
      const v = opts[k];
      switch (k) {
        case 'section': section = v; break;
        case 'flow': flow = v; break;
        case 'speed': speed = v; hasSpeed = true; break;
        case 'flowRate': flowRate = v; hasRate = true; break;
        case 'fan': fan = v; break;
        case 'temp': temp = v; break;
        case 'extruder': extruder = v; break;
        case 'role': role = v; break;
        case 'layer': layer = v; break;
        case 'accel': accel = v; break;
        case 'duration': duration = v; break;
        case 'dwell': dwell = v; break;
        case 'retract': retract = v; break;
        case 'wipe': wipe = v; break;
        case 'comment': comment = v; break;
        case 'meta': meta = v; break;
        default: throw new Error(`Unbekanntes Segmentfeld: ${k}`);
      }
    }
    if (hasSpeed && !hasRate) flowRate = null;
    if (hasRate && !hasSpeed) speed = null;
    if (section) section = { ...section };
    if (type === 'travel') {
      speed = hasSpeed ? opts.speed : null;
      flowRate = null;
    }
    if (type === 'stationary') {
      if (hasSpeed && opts.speed != null) {
        throw new Error('stationary: speed (mm/s) ergibt ohne Bewegung keinen Sinn, flowRate (mm3/s) oder duration (s) angeben');
      }
      speed = null;
    }
    if (retract != null) retract = normalizeRetract(retract);
    const seg = {
      type,
      x, y, z,
      section,
      flow,
      speed,
      flowRate,
      duration: duration ?? null,
      fan,
      temp,
      extruder,
      role,
      layer,
      accel,
      dwell: dwell ?? 0,
      retract: retract ?? null,
      wipe: type === 'travel' && !!wipe,
      comment: comment ?? null,
      meta: meta ?? null
    };
    this._segs.push(seg);
    this._pos = seg;
    return seg;
  }

  extrudeFast(x, y, z, layer, section, flow, speed, fan, role, dwell, comment, meta) {
    const d = this._d;
    if (!this._pos) throw new Error('extrudeTo ohne Startpunkt: zuerst travelTo aufrufen');
    const seg = {
      type: 'extrude',
      x, y, z,
      section,
      flow,
      speed,
      flowRate: null,
      duration: null,
      fan,
      temp: d.temp,
      extruder: d.extruder,
      role,
      layer,
      accel: d.accel,
      dwell: dwell ?? 0,
      retract: null,
      wipe: false,
      comment: comment ?? null,
      meta: meta ?? null
    };
    this._segs.push(seg);
    this._pos = seg;
    return seg;
  }

  travelTo(x, y, z, opts = {}) {
    const p = this._pos;
    return this._make('travel', x ?? p.x, y ?? p.y, z ?? p.z, opts);
  }

  wipe(len, opts = {}) {
    const p = this._pos, segs = this._segs;
    if (!p || !(len > 0)) return null;
    let q = null;
    for (let i = segs.length - 2; i >= 0 && !q; i--) {
      const s = segs[i];
      if (Math.hypot(s.x - p.x, s.y - p.y) > 1e-6) q = s;
    }
    if (!q) return null;
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    return this.travelTo(p.x + (q.x - p.x) / d * len, p.y + (q.y - p.y) / d * len, p.z, { ...opts, wipe: true });
  }

  extrudeTo(x, y, z, opts = {}) {
    const p = this._pos;
    if (!p) throw new Error('extrudeTo ohne Startpunkt: zuerst travelTo aufrufen');
    return this._make('extrude', x ?? p.x, y ?? p.y, z ?? p.z, opts);
  }

  extrudePoints(points, opts = {}) {
    for (const pt of points) {
      const { x, y, z, ...rest } = pt;
      const seg = {};
      for (const [k, v] of Object.entries(rest)) if (!POINT_INFO_KEYS.has(k)) seg[k] = v;
      this.extrudeTo(x, y, z, { ...opts, ...seg });
    }
    return this;
  }

  stationary(volumeMm3, opts = {}) {
    const p = this._pos;
    if (!p) throw new Error('stationary ohne Position');
    const section = { model: 'volume', volume: volumeMm3, ...(opts.preview || {}) };
    const { preview, ...rest } = opts;
    return this._make('stationary', p.x, p.y, p.z, { ...rest, section });
  }

  segments() { return this._segs.map(s => ({ ...s, section: s.section ? { ...s.section } : null })); }

  take() { const s = this._segs; this._segs = []; return s; }
}

export function spiral({
  cx, cy, startAngle = 0, turns, segments = null, pointsPerTurn = null,
  radius, z, direction = 1, from = 0, to = null
}) {
  if (!(turns > 0)) throw new Error('spiral: turns muss > 0 sein');
  const n = segments ?? Math.round(turns * pointsPerTurn);
  if (!(n > 0)) throw new Error('spiral: segments oder pointsPerTurn fehlt');
  const last = to ?? n;
  const pts = [];
  const a0 = startAngle * Math.PI / 180;
  for (let k = from; k <= last; k++) {
    const t = k / n;
    const turn = t * turns;
    const angle = a0 + direction * 2 * Math.PI * turn;
    const info = { k, n, angle, turn, turnIndex: Math.floor(turn + 1e-9) };
    const r = typeof radius === 'function' ? radius(t, info) : radius;
    const zz = typeof z === 'function' ? z(t, { ...info, r }) : z;
    const p = polar(cx, cy, r, angle);
    pts.push({ x: p.x, y: p.y, z: zz, t, k, turnIndex: info.turnIndex, r });
  }
  return pts;
}
