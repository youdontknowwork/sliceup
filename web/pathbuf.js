export const ROLE_IDS = ['Outer wall', 'Inner wall', 'Bottom surface', 'Top surface', 'Support', 'Bridge', 'Overhang wall', 'Brim', 'Skirt', 'Internal solid infill', 'Sparse infill', 'Gap infill'];
const roleId = new Map(ROLE_IDS.map((r, i) => [r, i + 1]));

export function packSegments(segments) {
  let ne = 0, nt = 0;
  for (const s of segments) { if (!s.from) continue; if (s.type === 'travel') nt++; else ne++; }
  const ext = new Float32Array(ne * 8), val = new Float32Array(ne * 3);
  const layer = new Int32Array(ne), role = new Uint8Array(ne), zone = new Uint8Array(ne), band = new Uint8Array(ne);
  const trav = new Float32Array(nt * 6), travLayer = new Int32Array(nt);
  let e = 0, t = 0;
  for (const s of segments) {
    if (!s.from) continue;
    if (s.type === 'travel') {
      trav.set([s.from.x, s.from.y, s.from.z, s.x, s.y, s.z], t * 6);
      travLayer[t++] = s.layer || 0;
      continue;
    }
    const w = (s.preview && s.preview.w) || 0.4, h = (s.preview && s.preview.h) || w;
    const o = e * 8;
    ext[o] = s.from.x; ext[o + 1] = s.from.y; ext[o + 2] = s.from.z;
    ext[o + 3] = s.x; ext[o + 4] = s.y; ext[o + 5] = s.z; ext[o + 6] = w; ext[o + 7] = h;
    val[e * 3] = s.flowRate ?? NaN; val[e * 3 + 1] = s.speed ?? NaN; val[e * 3 + 2] = s.fan ?? NaN;
    layer[e] = s.layer || 0;
    role[e] = roleId.get(s.role) || 0;
    zone[e] = (s.meta && s.meta.zone) || 0;
    band[e] = (s.meta && s.meta.band) || 0;
    e++;
  }
  return { ne, nt, ext, val, layer, role, zone, band, trav, travLayer };
}

export const packTransfer = p => [p.ext.buffer, p.val.buffer, p.layer.buffer, p.role.buffer, p.zone.buffer, p.band.buffer, p.trav.buffer, p.travLayer.buffer];
