export function slowRisePoints(from, to, speed, { pathSpeed = 0.12, radius = 0.3, pointsPerTurn = 12 } = {}) {
  const ax = to.x - from.x, ay = to.y - from.y, az = to.z - from.z;
  const L = Math.hypot(ax, ay, az);
  if (!(L > 0)) return [];
  if (!(speed < pathSpeed) || !(radius > 0)) return [{ x: to.x, y: to.y, z: to.z, speed, flow: 1 }];
  const u = { x: ax / L, y: ay / L, z: az / L };
  const ref = Math.abs(u.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
  const norm = v => { const n = Math.hypot(v.x, v.y, v.z); return { x: v.x / n, y: v.y / n, z: v.z / n }; };
  const e1 = norm(cross(u, ref)), e2 = cross(u, e1);
  const k = speed / pathSpeed;
  const c = 2 * Math.PI * radius;
  const pitch = k * c / Math.sqrt(1 - k * k);
  const turns = Math.max(1, L / pitch);
  const n = Math.ceil(turns * pointsPerTurn);
  const pts = [];
  let prev = { ...from };
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const r = i === n ? 0 : radius;
    const a = 2 * Math.PI * turns * t;
    const p = {
      x: from.x + ax * t + r * (Math.cos(a) * e1.x + Math.sin(a) * e2.x),
      y: from.y + ay * t + r * (Math.cos(a) * e1.y + Math.sin(a) * e2.y),
      z: from.z + az * t + r * (Math.cos(a) * e1.z + Math.sin(a) * e2.z)
    };
    const seg = Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z);
    const axial = L / n;
    pts.push({ ...p, speed: seg * speed / axial, flow: axial / seg });
    prev = p;
  }
  return pts;
}
