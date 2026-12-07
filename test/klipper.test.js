import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../src/index.js';
import { PROFILE_DIR, loadProfile } from './helpers.js';

const skip = !PROFILE_DIR && 'Druckerprofile nicht gefunden';

test('RatRig: Klipper G-Code mit START_PRINT, Z Offset, Schichtmakros und END_PRINT', { skip }, () => {
  const r = generate({ printerProfile: loadProfile('RATRIG_VC4_500'), nozzle: 2.4, material: 'PLA', model: 'pin-support', params: { preset: 'martini' } });
  assert.ok(r.ok, JSON.stringify(r.errors));
  const g = r.gcode;
  assert.match(g, /^START_PRINT EXTRUDER_TEMP=220 EXTRUDER_OTHER_LAYER_TEMP=220 BED_TEMP=60 CHAMBER_TEMP=0 TOTAL_LAYER_COUNT=45 X0=/m);
  assert.match(g, /^_ON_LAYER_CHANGE LAYER=1$/m);
  assert.match(g, /^SET_PRINT_STATS_INFO CURRENT_LAYER=40$/m);
  assert.match(g, /END_PRINT\n$/);
  assert.doesNotMatch(g, /M73|M991|M400 P|CONFIG_BLOCK|\[[A-Z_]+\]/);
  assert.match(g, /^G1 Z1\.2 F1200$/m);
  assert.equal(r.stats.maxFlowLimit, 40);
  assert.ok(r.stats.maxFlowRate > 8 && r.stats.maxFlowRate <= 40);
  const b = r.stats.bbox;
  assert.ok(Math.abs(b.maxX - b.minX - 115) < 2.5, `${b.maxX - b.minX}`);
  assert.ok(r.stats.top > 154 && r.stats.top < 159, `${r.stats.top}`);
});

test('RatRig: Pin zu dick fuer Klipper max_extrude_cross_section gibt Fehler', { skip }, () => {
  const r = generate({ printerProfile: loadProfile('RATRIG_VC4_500'), nozzle: 2.4, material: 'PLA', model: 'pin-support', params: { preset: "martini", pinDiameter: 8.5, pinTopDiameter: 8.8, pinFlowRate: 2 } });
  assert.equal(r.ok, false);
  assert.ok(r.errors.some(e => e.code === 'klipper-cross-section'));
});
