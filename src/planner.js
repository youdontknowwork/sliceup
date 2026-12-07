import { LIMITS } from './constants.js';
import { moveTime } from './time.js';
import { HeightGrid, travelLift } from './collision.js';
import { normalizeRetract } from './geometry.js';

export { normalizeRetract };

export function layerTable(resolved) {
  const order = [];
  const map = new Map();
  let lastKey, lastL = null;
  for (const s of resolved) {
    let L = lastL !== null && Object.is(s.layer, lastKey) ? lastL : map.get(s.layer);
    lastKey = s.layer; lastL = L || null;
    if (!L) {
      L = { key: s.layer, n: order.length + 1, maxZ: -Infinity, minZ: Infinity, h: null, extrusions: 0 };
      map.set(s.layer, L);
      order.push(L);
      lastL = L;
    }
    if (s.type !== 'travel') {
      L.extrusions++;
      L.maxZ = Math.max(L.maxZ, s.z, s.from ? s.from.z : s.z);
      L.minZ = Math.min(L.minZ, s.z, s.from ? s.from.z : s.z);
      if (L.h == null) L.h = s.preview.h;
    }
  }
  for (const L of order) {
    if (!Number.isFinite(L.maxZ)) { L.maxZ = null; L.minZ = null; }
  }
  return { order, map, count: order.length };
}

export function planPath(resolved, ctx) {
  const ops = [];
  const zFeed = ctx.zFeed ?? 1200;
  const minTravel = ctx.retractMinTravel ?? LIMITS.retractMinTravel;
  const fanCmd = ctx.fanCmd ?? 'M106';
  const layers = ctx.layers ?? layerTable(resolved);
  const problems = ctx.problems ?? [];
  const grid = new HeightGrid();
  const lifted = { count: 0, first: null, maxZ: -Infinity };
  const heads = { count: 0, first: null, text: null };
  const st = { x: null, y: null, z: null, feed: null, fan: undefined, temp: ctx.initialTemp ?? null,
    accel: null, layer: undefined, role: null, w: null, h: null, retracted: false };

  const raw = (text, time = 0) => ops.push({ op: 'raw', text, time });
  const move = (axes, feed, time, kind, e = 0) => {
    const op = { op: 'move', axes, feed: feed !== st.feed ? feed : null, time, kind, e };
    if (feed != null) st.feed = feed;
    if (axes.X != null) st.x = axes.X;
    if (axes.Y != null) st.y = axes.Y;
    if (axes.Z != null) st.z = axes.Z;
    ops.push(op);
  };

  raw('G90');
  raw('M83 ; relative Extrusion');
  if (ctx.initialTemp) { ops.push({ op: 'temp', value: ctx.initialTemp, wait: !!ctx.initialTempWait, time: 0 }); }

  const retractOp = spec => {
    if (st.retracted || !spec || !(spec.len > 0)) return false;
    move({ E: -spec.len }, spec.speedF, moveTime(spec.len, spec.speedF), 'retract', -spec.len);
    st.retracted = spec;
    return true;
  };
  const deretractOp = () => {
    const spec = st.retracted;
    if (!spec) return;
    move({ E: spec.len }, spec.deSpeedF, moveTime(spec.len, spec.deSpeedF), 'deretract', spec.len);
    st.retracted = false;
  };

  for (const s of resolved) {
    if (s.layer !== st.layer) {
      const L = layers.map.get(s.layer);
      ops.push({ op: 'layer', n: L.n, total: layers.count, z: L.maxZ ?? s.z, h: L.h ?? s.preview.h ?? null, time: 0 });
      st.layer = s.layer;
      st.h = L.h ?? st.h;
    }
    if (s.comment) ops.push({ op: 'comment', text: s.comment, time: 0 });
    if (s.temp != null && s.temp !== st.temp) { ops.push({ op: 'temp', value: s.temp, time: 0 }); st.temp = s.temp; }
    if (s.fan != null && s.fan !== st.fan) { ops.push({ op: 'fan', value: s.fan, cmd: fanCmd, time: 0 }); st.fan = s.fan; }
    if (s.accel != null && s.accel !== st.accel) { ops.push({ op: 'accel', value: s.accel, time: 0 }); st.accel = s.accel; }

    if (s.type === 'travel') {
      const spec = s.retract === false ? null : (s.retract || ctx.retract);
      const unknown = s.from == null;
      const xyMove = unknown || s.lengthXY > 1e-9;
      if (s.wipe && spec && !st.retracted && !unknown && s.lengthXY > 1e-9 && s.z === st.z) {
        move({ X: s.x, Y: s.y, E: -spec.len }, s.feed, moveTime(s.lengthXY, s.feed), 'wipe', -spec.len);
        st.retracted = spec;
        addDwell(ops, s, ctx, retractOp, deretractOp);
        continue;
      }
      const doRetract = !!spec && (unknown || s.lengthXY > minTravel);
      if (doRetract) retractOp(spec);
      if (xyMove) {
        const hop = doRetract ? spec.hop : 0;
        let liftZ;
        if (unknown) {
          liftZ = round3(Math.max(s.z + hop, LIMITS.firstTravelMinZ));
        } else {
          const lift = travelLift(grid, s.from, s, hop);
          liftZ = round3(lift.lift);
          if (lift.reason) {
            lifted.count++;
            if (lifted.first == null) lifted.first = s.index;
            lifted.maxZ = Math.max(lifted.maxZ, liftZ);
          }
        }
        if (unknown || liftZ !== st.z) {
          const dz = unknown ? liftZ : Math.abs(liftZ - st.z);
          move({ Z: liftZ }, zFeed, moveTime(dz, zFeed), 'hop');
        }
        const xyLen = unknown ? 0 : s.lengthXY;
        const xy = {};
        if (unknown || s.x !== st.x) xy.X = s.x;
        if (unknown || s.y !== st.y) xy.Y = s.y;
        move(xy, s.feed, moveTime(xyLen, s.feed), 'travel');
        if (s.z !== liftZ) {
          const near = grid.maxNear(s, LIMITS.headRadius);
          if (near > s.z + LIMITS.headClearance) {
            heads.count++;
            if (heads.first == null) {
              heads.first = s.index;
              heads.text = `Segment ${s.index}: Ziel (${s.x}, ${s.y}, Z ${s.z}) neben Material bis Z ${round3(near)}`;
            }
          }
          move({ Z: s.z }, zFeed, moveTime(Math.abs(liftZ - s.z), zFeed), 'lower');
        }
      } else if (s.z !== st.z) {
        move({ Z: s.z }, zFeed, moveTime(Math.abs(s.z - (st.z ?? s.z)), zFeed), 'travel');
      }
      const last = s === resolved[resolved.length - 1];
      if ((doRetract || st.retracted) && !last && xyMove) deretractOp();
      addDwell(ops, s, ctx, retractOp, deretractOp);
      continue;
    }

    const w = s.preview.w, h = s.preview.h;
    const roleChanged = s.role !== st.role;
    const wChanged = w != null && (st.w == null || Math.abs(w - st.w) > 1e-6);
    const hChanged = h != null && (st.h == null || Math.abs(h - st.h) > 1e-6);
    if (roleChanged || wChanged || hChanged) {
      ops.push({ op: 'feature', role: roleChanged ? s.role : null, w: wChanged ? w : null, h: hChanged ? h : null, time: 0 });
      if (roleChanged) st.role = s.role;
      if (wChanged) st.w = w;
      if (hChanged) st.h = h;
    }
    if (st.retracted) deretractOp();

    if (s.type === 'stationary') {
      move({ E: s.e }, s.feed, s.time, 'stationary', s.e);
    } else {
      const axes = {};
      if (s.x !== st.x) axes.X = s.x;
      if (s.y !== st.y) axes.Y = s.y;
      if (s.z !== st.z) axes.Z = s.z;
      axes.E = s.e;
      move(axes, s.feed, s.time, 'extrude', s.e);
    }
    grid.addSegment(s.from, s);
    addDwell(ops, s, ctx, retractOp, deretractOp);
  }
  if (lifted.count) {
    problems.push({ level: 'info', code: 'travel-lift', index: lifted.first,
      message: `${lifted.count} Fahrt(en) ueber gedrucktes Material hoeher gehoben (Ueberfahrschutz), hoechster Hub Z ${round3(lifted.maxZ)}, erste bei Segment ${lifted.first}` });
  }
  if (heads.count) {
    problems.push({ level: 'warning', code: 'head-collision', index: heads.first,
      message: `${heads.count} Fahrt(en) senken neben gedrucktem Material ab, das mehr als ${LIMITS.headClearance} mm ueber die Duese ragt ` +
        `(Umkreis ${LIMITS.headRadius} mm, Schaetzung fuer den Heizblock). ${heads.text}. Der Kopf kann es treffen.` });
  }
  ops.endRetracted = !!st.retracted;
  return ops;
}

function addDwell(ops, s, ctx, retractOp, deretractOp) {
  if (!(s.dwell > 0)) return;
  const long = s.dwell > 2 && ctx.retract;
  const did = long ? retractOp(ctx.retract) : false;
  ops.push({ op: 'dwell', ms: Math.round(s.dwell * 1000), time: s.dwell });
  if (did) deretractOp();
}

const round3 = v => Math.round(v * 1000) / 1000;
