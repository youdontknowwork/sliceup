import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadProfile, PROFILE_DIR } from './helpers.js';
import {
  retractSpec, placeholderValues, substitutePlaceholders, setNozzleH, applyPlate, stripProgressLines,
  stripFrameMarkers, scaleBambuCaliStrip, normalizePlate, prepareTemplates, bedCenter, buildVolume,
  printerCode, profileMaxFlow, A1_TEXTURED_TRIM, checkPlaceholderUse, fixTemplateQuirks, retargetReferenceTemps,
  alignEndTemplate, setLevelingArea, ensureStudioMarkers, disableDetection, lastNozzleTemp
} from '../src/profile.js';
import { PLATES, PLATE_ALIASES, MATERIALS } from '../src/constants.js';

const skip = !PROFILE_DIR && 'Druckerprofile nicht gefunden';

test('Retract aus dem Profil', { skip }, () => {
  const a1 = loadProfile('A1'), mini = loadProfile('A1MINI');
  assert.deepEqual(retractSpec(a1, 0.4), { len: 0.8, speedF: 1800, deSpeedF: 1800, hop: 0.4 });
  assert.equal(retractSpec(a1, 0.8).len, 0.8);
  assert.equal(retractSpec(mini, 0.6).len, 1.4);
  assert.equal(retractSpec(mini, 0.8).len, 3);
});

test('Bauraum, Bettmitte, Druckercode, Volumenstrom laut Profil', { skip }, () => {
  const a1 = loadProfile('A1'), mini = loadProfile('A1MINI');
  assert.deepEqual(buildVolume(a1), { x: 256, y: 256, z: 256 });
  assert.deepEqual(buildVolume(mini), { x: 180, y: 180, z: 180 });
  assert.deepEqual(bedCenter(a1), { x: 128, y: 128 });
  assert.deepEqual(bedCenter(mini), { x: 90, y: 90 });
  assert.equal(printerCode(a1), 'A1');
  assert.equal(printerCode(mini), 'A1M');
  assert.equal(profileMaxFlow(a1, 0.4, 'PLA'), 12);
  assert.equal(profileMaxFlow(mini, 0.4, 'PETG'), 8);
});

test('Platzhalter: Z_LIFT, Z_PARK, Z_PARK_LOW aus der echten Hoehe, begrenzt', { skip }, () => {
  const mini = loadProfile('A1MINI');
  const bbox = { minX: 80, minY: 80, maxX: 100, maxY: 100 };
  const v = placeholderValues({ profile: mini, nozzleTemp: 210, bedTemp: 50, layerCount: 41, top: 30.196, bbox });
  assert.equal(v.Z_LIFT, '30.70');
  assert.equal(v.Z_PARK, '130.20');
  assert.equal(v.Z_PARK_LOW, '128.20');
  assert.equal(v.NOZZLE_TEMP, '210');
  assert.equal(v.BED_TEMP, '50');
  assert.equal(v.FL_PRINT_SIZE, '20.000,20.000');
  const high = placeholderValues({ profile: mini, nozzleTemp: 210, bedTemp: 50, layerCount: 1, top: 100, bbox });
  assert.equal(high.Z_PARK, '180.00');
  assert.equal(high.Z_PARK_LOW, '178.00');
  const top = placeholderValues({ profile: mini, nozzleTemp: 210, bedTemp: 50, layerCount: 1, top: 179.8, bbox });
  assert.equal(top.Z_LIFT, '180.00');
  assert.equal(top.Z_PARK_LOW, '180.00', 'nie unter Z_LIFT');
  const near = placeholderValues({ profile: mini, nozzleTemp: 210, bedTemp: 50, layerCount: 1, top: 178, bbox });
  assert.equal(near.Z_PARK_LOW, '180.00', 'mindestens 2 mm ueber dem Druck, solange der Bauraum reicht');
});

test('Platzhalter: uebrige Platzhalter sind ein Fehler', () => {
  assert.equal(substitutePlaceholders('M104 S[NOZZLE_TEMP]', { NOZZLE_TEMP: '210' }), 'M104 S210');
  assert.throws(() => substitutePlaceholders('M104 S[NOZZLE_TEMP] [FOO]', { NOZZLE_TEMP: '210' }), /FOO/);
});

test('Duese: H nur in M620.10, M1015.4 und beim A1 in M983/M984', () => {
  const tpl = 'M983 F5 A0.3 H0.8; cali\nM984 A0.1 E1 S1 F5 H0.8\nG29 H4\nM109 S220 H300\nM620.10 A0 F10 H0.4 T220\nM1015.4 S1 K1 H0.4';
  const out = setNozzleH(tpl, 0.6, { a1Family: true });
  assert.match(out, /^M983 F5 A0.3 H0.6; cali$/m);
  assert.match(out, /^M984 A0.1 E1 S1 F5 H0.6$/m);
  assert.match(out, /^G29 H4$/m);
  assert.match(out, /^M109 S220 H300$/m);
  assert.match(out, /^M620.10 A0 F10 H0.6 T220$/m);
  assert.match(out, /^M1015.4 S1 K1 H0.6$/m);
  const other = setNozzleH(tpl, 0.6, { a1Family: false });
  assert.match(other, /^M983 F5 A0.3 H0.8; cali$/m);
});

test('Platte: Textured PEI Trim beim A1 einsetzen, sonst neutralisieren', () => {
  const tpl = ';===== for Textured PEI Plate ==\n;curr_bed_type=High Temp Plate\n\nM960 S1 P0';
  const tex = applyPlate(tpl, 'Textured PEI Plate', { a1Family: true });
  assert.match(tex, /^;curr_bed_type=Textured PEI Plate\nG29\.1 Z-0\.02 ; for Textured PEI Plate$/m);
  const smooth = applyPlate(tpl, 'High Temp Plate', { a1Family: true });
  assert.ok(!/G29\.1/.test(smooth));
  assert.match(smooth, /;curr_bed_type=High Temp Plate/);
  const base = applyPlate('M400\nM960 S1 P0\nM960 S2 P0', 'Textured PEI Plate', { a1Family: true });
  assert.equal(base, `M400\n;curr_bed_type=Textured PEI Plate\n${A1_TEXTURED_TRIM}\nM960 S1 P0\nM960 S2 P0`);
  const x = applyPlate('  G29.1 Z{-0.02} ; x\nG29.1 Z-0.04 ; for Textured PEI Plate', 'Cool Plate');
  assert.match(x, /^G29\.1 Z0 ; smooth plate/m);
  assert.equal(normalizePlate(), 'Textured PEI Plate');
  assert.equal(normalizePlate('smooth'), 'High Temp Plate');
  assert.throws(() => normalizePlate('Glas'));
});

test('M73 Zeilen der Referenzdrucke und Rahmenmarken werden entfernt', () => {
  const { text, removed } = stripProgressLines('M73 P0 R11\nM73 L1\nM73.2   R1.0 ;Reset\n  M73 P95 R0\nM73 P100 R0');
  assert.equal(removed, 3);
  assert.equal(text, 'M73 L1\nM73.2   R1.0 ;Reset');
  assert.equal(stripFrameMarkers('; EXECUTABLE_BLOCK_START\nG28\n; EXECUTABLE_BLOCK_END'), 'G28');
});

test('Kalibrierstreifen fuer groessere Duesen skalieren', () => {
  const tpl = 'G0 X133 E.3742 F1200\nG0 X138 E.3742 F4800';
  assert.equal(scaleBambuCaliStrip(tpl, 0.4), tpl);
  assert.equal(scaleBambuCaliStrip(tpl, 0.8), 'G0 X133 E.7484 F600\nG0 X138 E.7484 F2400');
});

test('Vorlagen A1 und A1 mini: AMS bleibt, keine Platzhalter, keine fremden M73', { skip }, () => {
  for (const key of ['A1', 'A1MINI']) {
    const profile = loadProfile(key);
    for (const nozzle of [0.4, 0.6, 0.8]) {
      for (const material of ['PLA', 'PETG']) {
        const values = placeholderValues({ profile, nozzleTemp: 210, bedTemp: 50, layerCount: 10, top: 20, bbox: { minX: 1, minY: 1, maxX: 2, maxY: 2 } });
        const t = prepareTemplates({ profile, nozzle, material, plate: 'Textured PEI Plate', values });
        const all = t.start + '\n' + t.end;
        const label = `${key} ${nozzle} ${material}`;
        assert.ok(!/\[[A-Z_]+\]/.test(all), `${label}: Platzhalter`);
        assert.ok(!/^\s*M73 P\d/m.test(all), `${label}: M73 P`);
        assert.ok(!/EXECUTABLE_BLOCK/.test(all), `${label}: Rahmenmarke`);
        assert.match(t.start, /M1002 judge_flag/, `${label}: judge_flag`);
        assert.match(all, /^\s*M620 S/m, `${label}: AMS M620`);
        assert.match(all, /^\s*M621 S/m, `${label}: AMS M621`);
        assert.match(t.start, /^G29\.1 Z-0\.02 ; for Textured PEI Plate$/m, `${label}: Trim`);
        const stripped = prepareTemplates({ profile, nozzle, material, plate: 'High Temp Plate', values, stripAms: true });
        assert.ok(!/^\s*M620 S\d/m.test(stripped.start + stripped.end), `${label}: AMS Option`);
      }
    }
  }
});

const STUDIO_ENUM = ['Cool Plate', 'Engineering Plate', 'High Temp Plate', 'Textured PEI Plate', 'Supertack Plate'];

test('Plattennamen sind gueltige Bambu Studio Werte (BR1)', () => {
  for (const name of Object.keys(PLATES)) assert.ok(STUDIO_ENUM.includes(name), `${name} kennt Bambu Studio nicht`);
  for (const target of Object.values(PLATE_ALIASES)) assert.ok(STUDIO_ENUM.includes(target), target);
  assert.equal(normalizePlate('supertack'), 'Supertack Plate');
  assert.equal(normalizePlate('Cool Plate (SuperTack)'), 'Supertack Plate');
  assert.equal(normalizePlate('Supertack Plate'), 'Supertack Plate');
  for (const m of Object.values(MATERIALS)) {
    for (const key of Object.values(PLATES)) assert.ok(key in m.plateTemps, `${m.type}: Temperatur fuer ${key}`);
  }
});

test('Platzhalter nur in passenden Befehlen (BR4)', () => {
  assert.throws(() => checkPlaceholderUse('M106 S[NOZZLE_TEMP] ; turn on fan', 'X'), /X Zeile 1: Platzhalter \[NOZZLE_TEMP\] im falschen Befehl/);
  assert.throws(() => checkPlaceholderUse('G1 X1\nM400 S[BED_TEMP]'), /Zeile 2/);
  assert.throws(() => checkPlaceholderUse('M104 S[Z_PARK]'), /Z_PARK/);
  checkPlaceholderUse('M104 S[NOZZLE_TEMP]\n  M109 S[NOZZLE_TEMP] H300\nM140 S[BED_TEMP]\nM190 S[BED_TEMP]\nG1 Z[Z_LIFT] F900\nG0 Z[Z_PARK_LOW]\nG29 A1 [FL_PRINT_MIN]');
  const q = fixTemplateQuirks('M104 S170\nM106 S[NOZZLE_TEMP] ; turn on fan (G28 has turn off fan)\nM109 S[NOZZLE_TEMP]');
  assert.equal(q.fixed, 1);
  assert.equal(q.text, 'M104 S170\nM106 S255 ; turn on fan (G28 has turn off fan)\nM109 S[NOZZLE_TEMP]');
});

test('A1 mini PETG mit 270 Grad: Luefter bleibt M106 S255 (BR4)', { skip }, () => {
  const profile = loadProfile('A1MINI');
  for (const nozzle of [0.4, 0.6, 0.8]) {
    const values = placeholderValues({ profile, nozzleTemp: 270, bedTemp: 70, layerCount: 10, top: 20, bbox: { minX: 80, minY: 80, maxX: 100, maxY: 100 } });
    const t = prepareTemplates({ profile, nozzle, material: 'PETG', plate: 'Textured PEI Plate', values });
    const fans = [...(t.start + '\n' + t.end).matchAll(/^\s*M106 (?:P\d+ )?S(\d+)/gm)].map(m => Number(m[1]));
    assert.ok(fans.length > 0);
    assert.ok(fans.every(s => s <= 255), `${nozzle}: ${fans}`);
    assert.match(t.start, /^M106 S255 ; turn on fan \(G28 has turn off fan\)$/m);
  }
});

test('Feste Temperaturen des Referenzdrucks folgen der Duesentemperatur (BR2)', { skip }, () => {
  const profile = loadProfile('A1');
  const values = placeholderValues({ profile, nozzleTemp: 200, bedTemp: 65, layerCount: 10, top: 20, bbox: { minX: 120, minY: 120, maxX: 130, maxY: 130 } });
  const t = prepareTemplates({ profile, nozzle: 0.4, material: 'PLA', plate: 'Textured PEI Plate', values });
  assert.ok(!/^\s*M109 S220\s*$/m.test(t.start), 'kein M109 S220 mehr');
  assert.equal((t.start.match(/^\s*M109 S200\s*$/gm) || []).length, 3, 'AMS Laden, extrude_cali_flag, extrude cali test');
  assert.match(t.start, /^M109 S150\s*\n\s*\nG28 Z P0 T300/m, 'Wischtemperatur 200 - 50');
  assert.match(t.start, /^\s*M109 S220 ;set nozzle to common flush temp$/m, 'Spueltemperatur bleibt');
  assert.match(t.start, /^\s*M104 S220$/m, 'Spueltemperatur der PLA Vorlage bleibt');
  assert.match(t.start, /^\s*M109 S220 H300$/m, 'flush_temperatures bleibt');
  assert.ok(t.notes.some(n => /\d feste Temperatur/.test(n)), t.notes.join('\n'));
  const same = prepareTemplates({ profile, nozzle: 0.4, material: 'PLA', plate: 'Textured PEI Plate',
    values: { ...values, NOZZLE_TEMP: '220' } });
  assert.ok(!same.notes.some(n => /feste Temperatur/.test(n)));
  assert.match(same.start, /^M109 S170\s*\n\s*\nG28 Z P0 T300/m);
  const r = retargetReferenceTemps('    M109 S255\n    M109 S235 ; drop nozzle temp, make filament shink a bit\n    M104 S215\n    M109 S215\nM621 S0A\nM109 S215', 255, 245);
  assert.equal(r.text, '    M109 S[NOZZLE_TEMP]\n    M109 S225 ; drop nozzle temp, make filament shink a bit\n    M104 S205\n    M109 S205\nM621 S0A\nM109 S215');
  assert.equal(r.changed, 4);
  assert.equal(r.differs, 4);
  assert.equal(lastNozzleTemp('M104 S170\nM109 S[NOZZLE_TEMP]\nM104 S210 ; x\nM104 T1 S100'), 210);
});

test('Endcode: erster Hub auf Z_PARK_LOW, zweite Parkzeile, sichere Position (BR3, BR5, P1)', () => {
  const tpl = 'G1 Z[Z_LIFT] F900 ; lower z a little\nG1 X0 Y160 F18000 ; move to safe pos\nG1 Z[Z_PARK] F600\nG1 Z[Z_PARK]\nM400';
  const a = alignEndTemplate(tpl, { centerY: 127.8857 });
  assert.equal(a.text, 'G1 Z[Z_PARK_LOW] F900 ; lower z a little\nG1 X0 Y127.886 F18000 ; move to safe pos\nG1 Z[Z_PARK] F600\nG1 Z[Z_PARK_LOW]\nM400');
  assert.equal(a.notes.length, 3);
  const again = alignEndTemplate(a.text, { centerY: 127.8857 });
  assert.equal(again.text, a.text);
  assert.equal(again.notes.length, 0, 'zweimal anwenden aendert nichts');
});

test('Endcode A1 und A1 mini: alle Hoehen nach der Bahn mindestens Z_PARK_LOW (P1)', { skip }, () => {
  for (const key of ['A1', 'A1MINI']) {
    const profile = loadProfile(key);
    for (const nozzle of [0.4, 0.6, 0.8]) {
      for (const material of ['PLA', 'PETG']) {
        const values = placeholderValues({ profile, nozzleTemp: 210, bedTemp: 60, layerCount: 10, top: 30.196, bbox: { minX: 80, minY: 80, maxX: 100, maxY: 100 } });
        const t = prepareTemplates({ profile, nozzle, material, plate: 'Textured PEI Plate', values, firstLayer: { minX: 80, minY: 80, maxX: 100, maxY: 100 } });
        let rel = false;
        for (const l of t.end.split('\n')) {
          const c = l.split(';')[0].trim();
          if (c === 'G91') rel = true;
          if (c === 'G90') rel = false;
          const z = /^G[01]\b.*\sZ(-?[\d.]+)/.exec(c);
          if (z && !rel) assert.ok(parseFloat(z[1]) >= Number(values.Z_PARK_LOW) - 1e-9, `${key} ${nozzle} ${material}: ${l}`);
        }
        const sp = /^\s*G1 X0 Y(-?[\d.]+) F18000/m.exec(t.end);
        if (sp) assert.equal(Number(sp[1]), 90, `${key} ${nozzle} ${material}: sichere Position`);
      }
    }
  }
});

test('Bettnivellierung G29 A1 ueber die erste Schicht (BR8)', () => {
  const tpl = 'M622 J1\n    G29 A1 X22.1152 Y3.50288 I230 J245\nM623\nG29 A1 X-1e-05 Y-1e-05 I256 J256';
  const r = setLevelingArea(tpl, { minX: 123.27234, minY: 123, maxX: 132.885, maxY: 132.772 });
  assert.equal(r.changed, 2);
  assert.equal(r.text, 'M622 J1\n    G29 A1 X123.2723 Y123 I9.6127 J9.772\nM623\nG29 A1 X123.2723 Y123 I9.6127 J9.772');
  assert.ok(!/\d[eE][-+]?\d/.test(r.text), 'keine Exponentschreibweise');
  assert.equal(setLevelingArea(tpl, null).text, tpl);
});

test('Maschinengrenzen, Studio Marken und Ueberwachungen in allen Vorlagen (SIM-01, BR6, P5)', { skip }, () => {
  const expect = {
    A1: ['M201 X12000 Y12000 Z1500 E5000', 'M203 X500 Y500 Z30 E30', 'M204 P12000 R5000 T12000', 'M205 X9.00 Y9.00 Z3.00 E3.00'],
    A1MINI: ['M201 X20000 Y20000 Z1500 E5000', 'M203 X500 Y500 Z30 E30', 'M204 P20000 R5000 T20000', 'M205 X9.00 Y9.00 Z5.00 E3.00']
  };
  for (const key of ['A1', 'A1MINI']) {
    const profile = loadProfile(key);
    for (const nozzle of [0.4, 0.6, 0.8]) {
      for (const material of ['PLA', 'PETG']) {
        const label = `${key} ${nozzle} ${material}`;
        const values = placeholderValues({ profile, nozzleTemp: 220, bedTemp: 60, layerCount: 10, top: 20, bbox: { minX: 80, minY: 80, maxX: 100, maxY: 100 } });
        const t = prepareTemplates({ profile, nozzle, material, plate: 'Textured PEI Plate', values });
        const sl = t.start.split('\n').map(l => l.trim());
        assert.equal(sl.filter(l => /^M201\s/.test(l)).length, 1, `${label}: M201 einmal`);
        const i = sl.findIndex(l => /^M201\s/.test(l));
        assert.deepEqual(sl.slice(i, i + 4), expect[key], `${label}: Grenzen`);
        const firstMove = sl.findIndex(l => /^G[0-3]\b/.test(l));
        const feat = sl.indexOf('; FEATURE: Custom');
        assert.ok(feat >= 0 && feat < firstMove, `${label}: FEATURE Custom vor der ersten Bewegung`);
        assert.ok(feat > i, `${label}: nach den Grenzen`);
        assert.equal(sl.filter(l => l === '; MACHINE_START_GCODE_END').length, 1, `${label}: MACHINE_START_GCODE_END`);
        assert.equal(t.end.split('\n').filter(l => l.trim() === '; MACHINE_END_GCODE_START').length, 1, `${label}: MACHINE_END_GCODE_START`);
        assert.match(t.start, /^\s*M981 S1 P20000/m, `${label}: Spaghetti Erkennung bleibt an`);
        const off = prepareTemplates({ profile, nozzle, material, plate: 'Textured PEI Plate', values, detection: false });
        const all = off.start + '\n' + off.end;
        for (const re of [/^\s*M981 S1\b/m, /^\s*M1007 S1\b/m, /^\s*M412 S1\b/m, /^\s*M620\.3 W1\b/m, /^\s*G392 S1\b/m]) {
          assert.ok(!re.test(all), `${label}: ${re} nach detection false`);
        }
        assert.ok(off.notes.some(n => /Ueberwachungen ausgeschaltet/.test(n)));
      }
    }
  }
  const d = disableDetection('M981 S1 P20000 ;open spaghetti detector\nM1007 S1\nM412 S1\n  M620.3 W1; === turn on filament tangle detection===\nG392 S1\nM1007 S0\nM981 S0 P20000');
  assert.equal(d.changed, 5);
  assert.equal(d.text, 'M981 S0 P20000 ;open spaghetti detector\nM1007 S0\nM412 S0\n  M620.3 W0; === turn on filament tangle detection===\nG392 S0\nM1007 S0\nM981 S0 P20000');
  const m = ensureStudioMarkers('M201 X1\nM203 X1\nM204 P1\nM205 X1\nM106 S0\nG90\nG28', 'G1 Z5\nM104 S0');
  assert.equal(m.start, 'M201 X1\nM203 X1\nM204 P1\nM205 X1\nM106 S0\n; FEATURE: Custom\nG90\nG28\n; MACHINE_START_GCODE_END');
  assert.equal(m.end, '; MACHINE_END_GCODE_START\nG1 Z5\nM104 S0');
  const again = ensureStudioMarkers(m.start, m.end);
  assert.equal(again.notes.length, 0);
});

test('Bauraumhoehe passt zur druckbaren Hoehe der gewaehlten Duese', { skip }, () => {
  const keys = ['A1', 'A1MINI', 'BAMBU_A2L', 'BAMBU_H2C', 'BAMBU_H2D', 'BAMBU_P2S', 'BAMBU_X1C', 'BAMBU_X2D', 'BAMBU_X2DR', 'H2S', 'P1S'];
  for (const key of keys) {
    const p = loadProfile(key);
    const entries = Object.values(p.config_block.bloecke)[0];
    const get = k => (entries.find(([n]) => n === k) || [])[1];
    const multi = get('extruder_printable_height');
    const idx = p.extruder === 'rechts' ? 1 : 0;
    const limit = multi ? Number(String(multi).split(',')[idx]) : Number(get('printable_height'));
    assert.ok(Number.isFinite(limit) && limit > 0, `${key}: druckbare Hoehe fehlt`);
    assert.ok(p.bauraum.z <= limit, `${key}: bauraum.z ${p.bauraum.z} ueber ${limit}`);
    assert.ok(!p.max_modell || p.max_modell.height <= p.bauraum.z, `${key}: max_modell.height ueber bauraum.z`);
  }
});

test('Betttemperatur ueber dem Maximum des Druckers ist ein Fehler', { skip }, async () => {
  const { generate } = await import('../src/index.js');
  assert.equal(loadProfile('A1MINI').max_bett, 80);
  const low = { ...loadProfile('A1MINI'), max_bett: 40 };
  const r = generate({ printerProfile: low, nozzle: 0.4, material: 'PLA', model: 'pin-support' });
  assert.ok(r.errors.some(e => e.code === 'bed-temp' && /0 bis 40/.test(e.message)));
  const ok = generate({ printerProfile: loadProfile('A1MINI'), nozzle: 0.4, material: 'PLA', model: 'pin-support' });
  assert.ok(!ok.errors.some(e => e.code === 'bed-temp'));
});
