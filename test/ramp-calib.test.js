import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRampCalib } from '../src/models/ramp-calib.js';

test('Kalibrierung Rampe: vier Fuesse, Deckschicht duenn, Loch ausgegossen, Stielspitzen gleich hoch', () => {
  const m = buildRampCalib({}, { nozzle: 0.4, material: 'PETG', center: { x: 128, y: 128 } });
  assert.deepEqual(m.summary.legend.map(l => l.variant), ['A', 'B', 'C', 'D']);
  assert.ok(m.summary.capMaxLine <= 0.6, `Deckschicht hoechstens 0.6 mm (${m.summary.capMaxLine})`);
  const s = m.segments;
  const cap = s.filter(x => x.section && x.section.model === 'rect' && x.z > 0.86 && Math.abs(x.z - Math.round(x.z / 0.3) * 0.3 - 0.25) > 0.02);
  assert.ok(cap.length > 100, 'nonplanare Deckschicht vorhanden');
  const tops = m.summary.legend.map(l => Math.max(...s.filter(x => x.section && x.section.model === 'circle' && Math.abs(x.x - l.x) < 2 && Math.abs(x.y - l.y) < 2).map(x => x.z)));
  assert.ok(tops.every(t => Math.abs(t - tops[0]) < 1e-6), tops.join(','));
  assert.throws(() => buildRampCalib({ variants: 'A,X' }), /variants/);
});
