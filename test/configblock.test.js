import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadProfile, PROFILE_DIR } from './helpers.js';
import { buildConfigEntries, renderConfigBlock } from '../src/configblock.js';
import { retractSpec } from '../src/profile.js';

const skip = !PROFILE_DIR && 'Druckerprofile nicht gefunden';
const info = (o = {}) => ({
  layerHeight: 0.2, firstLayerHeight: 0.2, lineWidth: 0.4, firstLineWidth: 0.4, speed: 8.3333, firstLayerSpeed: 8.3333,
  nozzleTemp: 210, firstNozzleTemp: 210, maxNozzleTemp: 210, minNozzleTemp: 210, maxHeight: 0.2, minHeight: 0.2,
  maxFlowRate: 7.98, bedTemp: 50, ...o
});
const toMap = entries => Object.fromEntries(entries);

test('A1: Block aus dem eigenen Studio Export mit Generic IDs', { skip }, () => {
  const profile = loadProfile('A1');
  for (const [material, id] of [['PLA', 'GFL99'], ['PETG', 'GFG99']]) {
    const { entries, source } = buildConfigEntries({ profile, nozzle: 0.4, material, plate: 'Textured PEI Plate', info: info(), retract: retractSpec(profile, 0.4), travelSpeed: 200 });
    const m = toMap(entries);
    assert.equal(source, 'profil');
    assert.equal(m.filament_ids, id);
    assert.equal(m.filament_settings_id, `"Generic ${material} @BBL A1"`);
    assert.equal(m.filament_type, material);
    assert.equal(m.spiral_mode, '1');
    assert.equal(m.curr_bed_type, 'Textured PEI Plate');
    assert.equal(m.textured_plate_temp, '50');
    assert.equal(m.nozzle_temperature, '210');
    assert.equal(m.printable_height, '256');
    assert.equal(m.printer_settings_id, 'Bambu Lab A1 0.4 nozzle');
    const keys = entries.map(e => e[0]);
    assert.equal(new Set(keys).size, keys.length, 'Schluessel eindeutig');
  }
});

test('A1 mini: Block aus dem Profil, Code A1M', { skip }, () => {
  const profile = loadProfile('A1MINI');
  const { entries, source } = buildConfigEntries({ profile, nozzle: 0.4, material: 'PLA', plate: 'Textured PEI Plate', info: info(), retract: retractSpec(profile, 0.4), travelSpeed: 200 });
  const m = toMap(entries);
  assert.equal(source, 'profil');
  assert.equal(m.filament_ids, 'GFL99');
  assert.equal(m.filament_settings_id, '"Generic PLA @BBL A1M"');
  assert.equal(m.spiral_mode, '1');
  assert.equal(m.printable_height, '180');
});

test('Grenzen werden nur geweitet, nie verengt', { skip }, () => {
  const profile = loadProfile('A1');
  const narrow = toMap(buildConfigEntries({ profile, nozzle: 0.4, material: 'PLA', plate: 'Textured PEI Plate', info: info({ maxHeight: 0.1, minHeight: 0.1 }), retract: null, travelSpeed: 200 }).entries);
  assert.equal(narrow.max_layer_height, '0.28');
  assert.equal(narrow.min_layer_height, '0.08');
  const wide = toMap(buildConfigEntries({ profile, nozzle: 0.4, material: 'PLA', plate: 'Textured PEI Plate', info: info({ maxHeight: 0.5, minHeight: 0.05, maxNozzleTemp: 250, minNozzleTemp: 180, maxFlowRate: 15 }), retract: null, travelSpeed: 200 }).entries);
  assert.equal(wide.max_layer_height, '0.5');
  assert.equal(wide.min_layer_height, '0.05');
  assert.equal(wide.nozzle_temperature_range_high, '250');
  assert.equal(wide.nozzle_temperature_range_low, '180');
  assert.equal(wide.filament_max_volumetric_speed, '15');
});

test('Plattentemperatur: aktive Platte immer, gesperrte Platten bleiben 0', { skip }, () => {
  const profile = loadProfile('A1');
  const m = toMap(buildConfigEntries({ profile, nozzle: 0.4, material: 'PLA', plate: 'Engineering Plate', info: info({ bedTemp: 55 }), retract: null, travelSpeed: 200 }).entries);
  assert.equal(m.eng_plate_temp, '55', 'aktive Platte');
  assert.equal(m.curr_bed_type, 'Engineering Plate');
  const p = toMap(buildConfigEntries({ profile, nozzle: 0.4, material: 'PLA', plate: 'Textured PEI Plate', info: info({ bedTemp: 55 }), retract: null, travelSpeed: 200 }).entries);
  assert.equal(p.eng_plate_temp, '0', 'fuer PLA gesperrt');
});

test('Block Text', () => {
  const t = renderConfigBlock([['a', '1'], ['b', 'x y']]);
  assert.equal(t, '; CONFIG_BLOCK_START\n; a = 1\n; b = x y\n; CONFIG_BLOCK_END');
});

test('A1 Block: Maschinengrenzen, Luefter, Rueckzug und Volumenstromgrenze (SIM-02, SIM-04)', { skip }, () => {
  const profile = loadProfile('A1');
  const retract = { len: 0.8, speedF: 2400, deSpeedF: 1500, hop: 0.4 };
  for (const material of ['PLA', 'PETG']) {
    const { entries } = buildConfigEntries({ profile, nozzle: 0.4, material, plate: 'Textured PEI Plate',
      info: info({ maxHeight: 1.2, maxFlowRate: 7.98, flowLimit: 8 }), retract, travelSpeed: 200 });
    const m = toMap(entries);
    const keys = entries.map(e => e[0]);
    assert.ok(keys.length >= 130, `${material}: ${keys.length} Schluessel`);
    assert.deepEqual(keys, [...keys].sort(), 'alphabetisch wie Bambu Studio');
    assert.equal(keys.filter(k => k.startsWith('machine_max_')).length, 17);
    assert.equal(m.machine_max_acceleration_x, '12000,12000');
    assert.equal(m.machine_max_jerk_z, '3,3');
    assert.equal(m.machine_max_speed_z, '30,30');
    assert.equal(m.fan_max_speed, material === 'PLA' ? '80' : '90');
    assert.equal(m.slow_down_layer_time, material === 'PLA' ? '8' : '12');
    assert.equal(m.retraction_speed, '40');
    assert.equal(m.deretraction_speed, '25');
    assert.equal(m.max_layer_height, '1.2', 'Pin 1.2 mm');
    assert.equal(m.filament_max_volumetric_speed, '8', 'Grenze, nicht die Referenz 12');
  }
});
