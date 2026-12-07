import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPearlStems, pearlDiameter, pearlRiseSpeed } from '../src/models/pearl-stems.js';

test('Perlen: Profil und Regeln q, v, mix', () => {
  const v = { shape: 'kugel', neck: 3, pearl: 4.5, pitch: 4, mode: 'q', vNeck: 0.136 };
  assert.equal(pearlDiameter(v, 0), 3);
  assert.ok(Math.abs(pearlDiameter(v, 0.5) - 4.5) < 1e-9);
  const q = d => Math.PI * d * d / 4 * pearlRiseSpeed(v, d);
  assert.ok(Math.abs(q(4.5) - q(3)) < 1e-9, 'Q fest');
  assert.equal(pearlRiseSpeed({ ...v, mode: 'v' }, 4.5), 0.136);
  const mix = pearlRiseSpeed({ ...v, mode: 'mix' }, 4.5);
  assert.ok(mix < 0.136 && mix > pearlRiseSpeed(v, 4.5));
});

test('Perlen: Volumen je Stiel stimmt, unter 0.1 mm/s kreist die Duese', () => {
  const variants = [{ name: 'k', shape: 'kugel', neck: 3, pearl: 5, pitch: 5, mode: 'q', vNeck: 0.136 }];
  const m = buildPearlStems({ variants, length: 10 }, { center: { x: 100, y: 100 } });
  const s = m.segments;
  const i = s.findIndex(x => x.comment && x.comment.startsWith('Stiel 1'));
  const stem = s.slice(i + 2).filter(x => x.type === 'extrude');
  let vol = 0, prev = s[i + 1];
  const zb = s[i].z;
  for (const x of s.slice(i + 2)) {
    if (x.type !== 'extrude') break;
    const len = Math.hypot(x.x - prev.x, x.y - prev.y, x.z - prev.z);
    vol += Math.PI * x.section.d * x.section.d / 4 * len * (x.flow ?? 1);
    prev = x;
  }
  let soll = 0;
  for (let k = 0; k < 10000; k++) { const d = pearlDiameter(variants[0], ((k + 0.5) / 10000 * 10 % 5) / 5); soll += Math.PI * d * d / 4 * 10 / 10000; }
  assert.ok(Math.abs(vol - soll) / soll < 0.02, `${vol} vs ${soll}`);
  assert.ok(stem.some(x => Math.hypot(x.x - 100, x.y - 100) > 0.2), 'kreist in der Perle');
  assert.ok(Math.abs(Math.max(...stem.map(x => x.z)) - zb - 10) < 1e-6);
});
