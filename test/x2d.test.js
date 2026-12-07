import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadProfile, PROFILE_DIR, parseMoves, headerValues, configValue, pathRange } from './helpers.js';
import { generate } from '../src/index.js';
import { buildVolume, bedCenter, checkPlaceholderUse, lastNozzleTemp } from '../src/profile.js';
import { retargetX2DTemps, x2dPlateTrim, x2dEndCode, x2dLayerChangeLines, x2dFanConfig } from '../src/x2d.js';
import { FILAMENT_AREA } from '../src/constants.js';

const skip = !PROFILE_DIR && 'Druckerprofile nicht gefunden';

function run(printer, nozzle, material, extra = {}) {
  const r = generate({ printerProfile: loadProfile(printer), nozzle, material, model: 'pin-support', ...extra });
  assert.equal(r.ok, true, `${printer} ${nozzle} ${material}: ${JSON.stringify(r.errors)}`);
  return r;
}

function checkX2D(r, { printer, nozzle, material, side }) {
  const label = `${printer} ${nozzle} ${material}`;
  const text = r.gcode;
  const lines = text.split('\n');
  const { start, end } = pathRange(text);
  const exStart = lines.indexOf('; EXECUTABLE_BLOCK_START');
  const exec = lines.slice(exStart);
  const code = l => l.split(';')[0];
  const nt = r.stats.nozzleTemp, bt = r.stats.bedTemp;

  assert.ok(!exec.some(l => /\[[A-Za-z_]+\]|\{|\}/.test(code(l))), `${label}: Platzhalter oder Makro`);

  const h = headerValues(text);
  assert.match(h.generator, /^BambuStudio 02\.0[789]\./);
  assert.ok(lines.includes('; filament: 1'));

  assert.equal(configValue(text, 'filament_map'), side === 'links' ? '1' : '2', `${label}: filament_map`);
  assert.equal(configValue(text, 'physical_extruder_map'), '1,0');
  assert.equal(configValue(text, 'nozzle_diameter'), `${nozzle},${nozzle}`);
  assert.equal(configValue(text, 'filament_ids'), material === 'PLA' ? 'GFL99' : 'GFG99');
  assert.equal(configValue(text, 'filament_type'), material);
  assert.match(configValue(text, 'filament_settings_id'), new RegExp(`^"Generic ${material} @BBL X2D( ${nozzle} nozzle)?"$`));
  if (nozzle === 0.4) assert.equal(configValue(text, 'filament_settings_id'), `"Generic ${material} @BBL X2D 0.4 nozzle"`);
  assert.equal(configValue(text, 'printer_settings_id'), `Bambu Lab X2D ${nozzle} nozzle`);
  assert.equal(configValue(text, 'printer_model'), 'Bambu Lab X2D');
  assert.equal(configValue(text, 'nozzle_temperature'), String(nt));
  assert.equal(configValue(text, 'retraction_length'), '0.8,2');
  const ts = configValue(text, 'travel_speed').split(',');
  assert.equal(ts.length, 2);
  assert.equal(ts[side === 'links' ? 0 : 1], '200');
  assert.equal(ts[side === 'links' ? 1 : 0], '1000');

  assert.deepEqual(exec.slice(2, 9), [`M201 X20000 Y20000 Z500 E${side === 'links' ? 30000 : 5000}`, `M203 X1000 Y1000 Z20 E${side === 'links' ? 30 : 120}`,
    'M204 P20000 R30000 T20000', 'M205 X9.00 Y9.00 Z3.00 E2.50', 'M106 S0', 'M106 P2 S0', '; FEATURE: Custom']);

  const startText = lines.slice(exStart, start).join('\n');
  assert.match(startText, new RegExp(`^  M140 S${bt} ; heat heatbed first$`, 'm'));
  assert.match(startText, new RegExp(`^  M104 S${nt} T${side === 'links' ? 1 : 0} ; rise temp in advance$`, 'm'));
  assert.match(startText, new RegExp(`^  M104 S${nt - 40} A ; rise temp in advance$`, 'm'));
  assert.match(startText, new RegExp(`^  M104 S${nt - 80} A$`, 'm'));
  assert.match(startText, new RegExp(`^  G150 T${nt}$`, 'm'));
  assert.match(startText, new RegExp(`^    G383 O1 T${nt} L0$`, 'm'));
  assert.match(startText, new RegExp(`^    G383\\.3 T${nt} L0$`, 'm'));
  assert.match(startText, /^  M109 S140 A$/m, 'feste Temperatur bleibt');
  assert.match(startText, /^  G383 O0 M1 T140$/m, 'feste Temperatur bleibt');
  const flushT = material === 'PLA' ? 240 : 270;
  for (const a of ['A0', 'A1']) {
    assert.ok(startText.includes(`M620.10 ${a} F299.339 H${nozzle} T${flushT} P${nt} S1`), `${label}: M620.10 ${a}`);
  }
  assert.equal((startText.match(new RegExp(`^    M620\\.17 T[01] S${nt} L0$`, 'gm')) || []).length, 4, `${label}: M620.17`);
  assert.match(startText, new RegExp(`^M1015\\.4 S1 K1 H${nozzle} ;enable E air printing detect$`, 'm'));
  assert.match(startText, /^  G29\.1 Z0 ; clear z-trim value first$/m);
  assert.equal((startText.match(/^\s*G29\.1 Z0\.002 ; for Textured PEI Plate$/gm) || []).length, 1, `${label}: Z Trim`);
  assert.equal((startText.match(/^\s*M620 S0A H-1 B\b/gm) || []).length, 2);
  assert.equal((startText.match(/^\s*M620\.22 I0 P1\b/gm) || []).length, 2);
  assert.equal((startText.match(/^\s*T0 H-1$/gm) || []).length, 2);
  assert.equal((startText.match(/^\s*M621 S0A B$/gm) || []).length, 2);
  assert.match(startText, /^M620\.6 I0 H-1 W1 ;enable ams air printing detect$/m);
  assert.match(startText, /^  G130 O0 X100 Y-0\.2 Z0\.6 F[\d.]+ L40 E12 D4$/m);
  const c = bedCenter(loadProfile(printer));
  for (const a of ['A1', 'A2']) {
    const m = new RegExp(`^      G29 ${a} X([\\d.]+) Y([\\d.]+) I([\\d.]+) J([\\d.]+) R$`, 'm').exec(startText);
    assert.ok(m, `${label}: G29 ${a}`);
    const [x, y, i, j] = m.slice(1).map(Number);
    assert.ok(x <= c.x - 4.5 && x + i >= c.x + 4.5 && y <= c.y - 4.5 && y + j >= c.y + 4.5, `${label}: G29 ${a} Flaeche ${m[0]}`);
    assert.ok(i < 20 && j < 20, `${label}: G29 ${a} nur ueber die erste Schicht`);
  }
  const mse = lines.indexOf('; MACHINE_START_GCODE_END');
  assert.ok(mse > exStart && mse < start);
  assert.equal(lines.filter(l => l === '; MACHINE_START_GCODE_END').length, 1);
  assert.ok(lines.slice(mse, start).includes('M981 S1 P20000 ;open spaghetti detector'));
  assert.equal(lastNozzleTemp(startText, { activeTool: side === 'links' ? 1 : 0 }), nt);

  const body = lines.slice(start, end);
  assert.equal(body.filter(l => l === ';======== X2D layer_change gcode ==========').length, h.layers);
  assert.equal(body.filter(l => /^\s*M106 P2 S102$/.test(l)).length, material === 'PLA' ? 1 : 3);
  assert.equal(body.filter(l => /^\s*M106 P10 S102$/.test(l)).length, material === 'PLA' ? 1 : 3);
  const m142 = body.filter(l => /^\s*M142 P1 /.test(l));
  assert.equal(m142.length, 1);
  assert.match(m142[0], material === 'PLA' ? /M142 P1 R30 S40 U0\.7 V1\.0 O45/ : /M142 P1 R40 S45 U0 V0\.5 O50/);
  assert.ok(body.filter(l => /^M106 /.test(l)).every(l => /^M106 S[\d.]+$/.test(l)));

  const bv = buildVolume(loadProfile(printer));
  const moves = parseMoves(text, { from: start, to: end });
  for (const m of moves) {
    if (m.x == null) continue;
    assert.ok(m.x >= (bv.minX || 0) && m.x <= bv.x && m.y >= 0 && m.y <= bv.y, `${label}: Bereich Zeile ${m.line}`);
  }
  const extr = moves.filter(m => m.e > 0 && m.len > 0);
  const maxZ = Math.max(...extr.map(m => m.z));
  const netE = moves.reduce((a, m) => a + m.e, 0);
  assert.ok(Math.abs(netE - h.length) < 0.006);
  assert.ok(Math.abs(h.volume - h.length * FILAMENT_AREA) < 0.03);

  const endLines = lines.slice(end);
  const endText = endLines.join('\n');
  assert.match(endText, /^G1 E-[\d.]+ F\d+ ; sliceup: retract vor dem Endcode$/m);
  assert.equal(lines.filter(l => l === '; MACHINE_END_GCODE_START').length, 1);
  for (const s of ['M1003 S0', 'M981 S0 P20000 ; close spaghetti detector', 'M620 S65279 B', 'T65279', 'M621 S65279 B',
    'M620 S65535 B', 'T65535', 'M621 S65535 B', 'M104 S0 T0; turn off hotend', 'M104 S0 T1; turn off hotend',
    'M17 Z0.4 ; lower z motor current to reduce impact if there is something in the bottom', 'M1015.4 S0 K0 ;disable air printing detect']) {
    assert.ok(endLines.includes(s), `${label}: Endcode ${s}`);
  }
  let z = null;
  for (const l of endLines) {
    const c = code(l).trim();
    const zm = /^G1\b.*\sZ(-?[\d.]+)/.exec(c);
    if (zm) { z = Number(zm[1]); assert.ok(z >= maxZ, `${label}: Endcode Z ${z} unter ${maxZ}`); }
    if (/^G150(\.\d)?\b/.test(c)) assert.ok(z != null && z >= maxZ + 2 - 1e-9, `${label}: ${c} bei Z ${z}, Bahn bis ${maxZ}`);
  }
  return { lines, startText, body, endText };
}

test('X2D links 0.4 PLA: druckfertig wie der Studio Export', { skip }, () => {
  const r = run('BAMBU_X2D', 0.4, 'PLA');
  assert.equal(r.stats.nozzleTemp, 210);
  assert.equal(r.stats.bedTemp, 50);
  assert.deepEqual(bedCenter(loadProfile('BAMBU_X2D')), { x: 128, y: 128 });
  assert.deepEqual(buildVolume(loadProfile('BAMBU_X2D')), { x: 256, y: 256, z: 260 });
  const { startText } = checkX2D(r, { printer: 'BAMBU_X2D', nozzle: 0.4, material: 'PLA', side: 'links' });
  const b = r.stats.bbox;
  assert.ok(Math.abs((b.minX + b.maxX) / 2 - 128) < 0.5 && Math.abs((b.minY + b.maxY) / 2 - 128) < 0.5);
  assert.match(startText, /^  M109 S210\n  G0 X100 Y0 F24000$/m);
  assert.ok(!/sliceup: linke Duese aus/.test(startText));
  assert.equal(configValue(r.gcode, 'filament_extruder_variant'), '"Direct Drive Standard"');
  assert.ok(!r.warnings.length, JSON.stringify(r.warnings));
});

for (const nozzle of [0.6, 0.8]) {
  for (const material of ['PLA', 'PETG']) {
    test(`X2D links ${nozzle} ${material}`, { skip }, () => {
      const r = run('BAMBU_X2D', nozzle, material);
      checkX2D(r, { printer: 'BAMBU_X2D', nozzle, material, side: 'links' });
    });
  }
}

test('X2D links 0.4 PETG: 255 / 70, drei Schichten Hilfsluefter, PETG Autokuehlung', { skip }, () => {
  const r = run('BAMBU_X2D', 0.4, 'PETG');
  assert.equal(r.stats.nozzleTemp, 255);
  assert.equal(r.stats.bedTemp, 70);
  const { startText } = checkX2D(r, { printer: 'BAMBU_X2D', nozzle: 0.4, material: 'PETG', side: 'links' });
  assert.match(startText, /M1002 set_filament_type:PETG/);
  assert.ok(!/set_filament_type:PLA/.test(startText));
});

test('X2D rechts (Bowden) 0.4 PLA: Bereich X 20.5 bis 256, Mitte 138.25, linke Heizung aus', { skip }, () => {
  const p = loadProfile('BAMBU_X2DR');
  assert.deepEqual(buildVolume(p), { x: 256, y: 256, z: 260, minX: 20.5 });
  assert.deepEqual(bedCenter(p), { x: 138.25, y: 128 });
  const r = run('BAMBU_X2DR', 0.4, 'PLA');
  const { lines, endText } = checkX2D(r, { printer: 'BAMBU_X2DR', nozzle: 0.4, material: 'PLA', side: 'rechts' });
  const b = r.stats.bbox;
  assert.ok(Math.abs((b.minX + b.maxX) / 2 - 138.25) < 0.5);
  assert.equal(configValue(r.gcode, 'filament_extruder_variant'), '"Bowden Standard"');
  const mse = lines.indexOf('; MACHINE_START_GCODE_END');
  assert.ok(lines.slice(mse, mse + 4).includes('M104 S0 T1 ; sliceup: linke Duese aus, gedruckt wird nur rechts'));
  assert.match(endText, /^G1 E-2 F1200 ; sliceup: retract vor dem Endcode$/m);
  assert.ok(r.gcode.includes('G1 E-2 F1200'));
});

test('X2D rechts: Punkt links von X 20.5 ist ein Fehler', { skip }, () => {
  const r = generate({ printerProfile: loadProfile('BAMBU_X2DR'), nozzle: 0.4, material: 'PLA', model: 'pin-support', params: { centerX: 15 } });
  assert.equal(r.ok, false);
  assert.ok(r.errors.some(e => e.code === 'build-volume'));
});

test('X2D: glatte Platte, heisses Bett und Ueberwachungen aus', { skip }, () => {
  const r = run('BAMBU_X2D', 0.4, 'PLA', { plate: 'smooth', options: { detection: false } });
  assert.match(r.gcode, /^\s*G29\.1 Z0\.022$/m);
  assert.ok(!/for Textured PEI Plate$/m.test(r.gcode.split('; CONFIG_BLOCK_END')[1]));
  assert.match(r.gcode, /^M1015\.4 S0 K0 H0\.4 ;enable E air printing detect$/m);
  assert.match(r.gcode, /^M981 S0 P20000 ;open spaghetti detector$/m);
  assert.equal(x2dPlateTrim('  G29.1 Z0.002 ; for Textured PEI Plate', 'Textured PEI Plate', 80).text, '  G29.1 Z-0.003 ; for Textured PEI Plate');
  assert.equal(x2dPlateTrim('  G29.1 Z0.002 ; for Textured PEI Plate', 'Cool Plate', 80).text, '  G29.1 Z0.017');
});

test('X2D Regeln einzeln: Temperaturen, M620.17, Platzhalter in M620.10 und M620.17', () => {
  const tpl = [
    '  M104 S180 A ; rise temp in advance', '  M104 S140 A', '  M109 S140 A', '  G150 T220', '  G383 O0 M1 T140',
    '    G383 O1 T220 L0', '    G383.3 T220 L0', '    M620.17 T0 S[NOZZLE_TEMP] L-1', '    M620.17 T1 S[NOZZLE_TEMP] L0'
  ].join('\n');
  const r = retargetX2DTemps(tpl, 220, 210);
  assert.equal(r.text, [
    '  M104 S170 A ; rise temp in advance', '  M104 S130 A', '  M109 S140 A', '  G150 T210', '  G383 O0 M1 T140',
    '    G383 O1 T210 L0', '    G383.3 T210 L0', '    M620.17 T0 S[NOZZLE_TEMP] L0', '    M620.17 T1 S[NOZZLE_TEMP] L0'
  ].join('\n'));
  assert.equal(r.changed, 5);
  assert.equal(r.lFixed, 1);
  checkPlaceholderUse('M620.10 A0 F299.339 H0.4 T240 P[NOZZLE_TEMP] S1\n    M620.17 T0 S[NOZZLE_TEMP] L0');
  assert.throws(() => checkPlaceholderUse('M620.10 A0 F299.339 H0.4 T[NOZZLE_TEMP] P210 S1'), /falschen Befehl/);
  assert.throws(() => checkPlaceholderUse('M620.17 T[NOZZLE_TEMP] S210 L0'), /falschen Befehl/);
  assert.throws(() => checkPlaceholderUse('M106 S[NOZZLE_TEMP]'), /falschen Befehl/);
  assert.equal(lastNozzleTemp('M104 S210 A\nM104 S0 T0 ; aux\nM109 S210 T1', { activeTool: 1 }), 210);
  assert.equal(lastNozzleTemp('M104 S210\nM104 S0 T1'), 210);
});

test('X2D Schichtwechsel und Endcode nach der Studio Vorlage', () => {
  const pla = x2dFanConfig([['close_additional_fan_first_x_layers', '1'], ['first_x_layer_fan_speed', '40'],
    ['additional_fan_full_speed_layer', '0'], ['additional_cooling_fan_speed', '70']], 'PLA');
  assert.deepEqual(x2dLayerChangeLines(1, pla).slice(2), ['    M106 P2 S102', '\tM106 P10 S102', ';not reset fan']);
  assert.match(x2dLayerChangeLines(2, pla).join('\n'), /M142 P1 R30 S40 U0\.7 V1\.0 O45; set PLA\/TPU ND0\.4 chamber autocooling/);
  assert.deepEqual(x2dLayerChangeLines(3, pla).slice(2), []);
  const e = x2dEndCode({ top: 1.6 });
  assert.match(e, /^G1 Z3\.6 F900 ; lower z a little$/m);
  assert.match(e, /^G1 Z11\.6 F900 ; lower z a little$/m);
  assert.match(e, /^G1 Z80\.8 F600\nG1 Z78\.8$/m);
  assert.match(x2dEndCode({ top: 250 }), /^G1 Z254 F600\nG1 Z252$/m);
  assert.match(x2dEndCode({ top: 253 }), /^G1 Z256 F600\nG1 Z256$/m);
  assert.ok(!/\{|\}|\[[A-Za-z_]+\]/.test(e));
});
