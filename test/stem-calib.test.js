import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getModel } from '../src/models/index.js';

test('Kalibrierung Stiele: Raster 4 x 4, Scheiben zuerst, Stiele mit Tempo pro Spalte', () => {
  const m = getModel('kalib-stiel').build({}, { nozzle: 0.4, center: { x: 128, y: 128 } });
  assert.equal(m.summary.legend.length, 16);
  assert.deepEqual([...new Set(m.summary.legend.map(l => l.speed))], [0.02, 0.04, 0.07, 0.12]);
  const stems = m.segments.filter(s => s.type === 'extrude' && s.role === 'Support');
  assert.ok(stems.every(s => s.speed >= 0.115), Math.min(...stems.map(s => s.speed)));
  const lastBase = m.segments.findLastIndex(s => s.role === 'Bottom surface');
  assert.ok(lastBase < m.segments.findIndex(s => s.role === 'Support'));
});

test('Kalibrierung Stiele schraeg: Spitze um length * sin(Neigung) nach hinten versetzt', () => {
  const m = getModel('kalib-stiel-schraeg').build({}, { nozzle: 0.4, center: { x: 128, y: 128 } });
  const row4 = m.summary.legend.find(l => l.row === 4 && l.col === 1);
  assert.equal(row4.tilt, 60);
  const i = m.segments.findIndex(s => s.comment && s.comment.startsWith('Stiel Reihe 4 Spalte 1'));
  const tip = m.segments.slice(i).find((s, k) => k > 0 && s.type === 'travel');
  assert.ok(Math.abs(tip.y - (row4.y + 10 * Math.sin(Math.PI / 3))) < 1e-6);
});

test('slowRisePoints: Achse waechst mit dem Wunschtempo, Weg mit dem Mindesttempo, Volumen wie gerader Stiel', async () => {
  const { slowRisePoints } = await import('../src/slowrise.js');
  const pts = slowRisePoints({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 10 }, 0.05, { pathSpeed: 0.12, radius: 0.3 });
  let t = 0, axial = 0, prev = { x: 0, y: 0, z: 0 };
  for (const q of pts) { const s = Math.hypot(q.x - prev.x, q.y - prev.y, q.z - prev.z); t += s / q.speed; axial += s * q.flow; prev = q; }
  assert.ok(Math.abs(t - 200) < 1e-6);
  assert.ok(Math.abs(axial - 10) < 1e-9);
  assert.ok(pts.every(q => q.speed >= 0.115));
  assert.deepEqual([prev.x, prev.y, prev.z].map(v => +v.toFixed(9)), [0, 0, 10]);
});
