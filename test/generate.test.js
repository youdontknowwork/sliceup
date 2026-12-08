import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadProfile, PROFILE_DIR, parseMoves, headerValues, configValue, pathRange, durationToSec } from './helpers.js';
import { generate } from '../src/index.js';
import { FILAMENT_AREA, MATERIALS } from '../src/constants.js';

const skip = !PROFILE_DIR && 'Druckerprofile nicht gefunden';
const STUDIO_BED_ENUM = ['Cool Plate', 'Engineering Plate', 'High Temp Plate', 'Textured PEI Plate', 'Supertack Plate'];
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''}: ${a} != ${b} (+-${eps})`);
const decimals = s => (s.split('.')[1] || '').length;

function checkFile(r, { printer, nozzle, material, plate = 'Textured PEI Plate' }) {
  const label = `${printer} ${nozzle} ${material}`;
  assert.equal(r.ok, true, `${label}: ${JSON.stringify(r.errors)}`);
  const text = r.gcode;
  const st = r.stats;
  const h = headerValues(text);
  const { lines, start, end } = pathRange(text);
  assert.ok(start > 0 && end > start, `${label}: Bahnmarken`);

  assert.equal(lines[0], '; HEADER_BLOCK_START');
  for (const m of ['; HEADER_BLOCK_START', '; HEADER_BLOCK_END', '; CONFIG_BLOCK_START', '; CONFIG_BLOCK_END', '; EXECUTABLE_BLOCK_START', '; EXECUTABLE_BLOCK_END']) {
    assert.equal(lines.filter(l => l === m).length, 1, `${label}: ${m}`);
  }
  const exStart = lines.indexOf('; EXECUTABLE_BLOCK_START');
  assert.ok(lines.indexOf('; CONFIG_BLOCK_END') < exStart);
  assert.equal(lines[exStart + 1], `M73 P0 R${Math.floor((st.totalSec + 0.5) / 60)}`);
  const tail = lines.filter(l => l.trim() !== '').slice(-2);
  assert.deepEqual(tail, ['M73 P100 R0', '; EXECUTABLE_BLOCK_END']);

  assert.equal(h.generator.startsWith('BambuStudio'), true);
  assert.equal(h.layers, st.layers);
  assert.equal(lines.filter(l => l === '; CHANGE_LAYER').length, h.layers, `${label}: CHANGE_LAYER`);
  const ls = lines.filter(l => /^M73 L\d+$/.test(l)).map(l => Number(l.slice(5)));
  assert.deepEqual(ls, Array.from({ length: h.layers }, (_, i) => i + 1), `${label}: M73 L`);
  const notify = lines.filter(l => l.startsWith('M991 S0 P')).map(l => parseInt(l.slice(9), 10)).filter(n => n >= 0);
  assert.deepEqual(notify, Array.from({ length: h.layers }, (_, i) => i));

  const moves = parseMoves(text, { from: start, to: end });
  const netE = moves.reduce((a, m) => a + m.e, 0);
  near(netE, h.length, 0.006, `${label}: Filamentlaenge`);
  near(h.volume, h.length * FILAMENT_AREA, 0.03, `${label}: Volumen (Bambu: Wert in mm3)`);
  near(h.weight, h.volume * MATERIALS[material].density / 1000, 0.006, `${label}: Gewicht`);
  const extr = moves.filter(m => m.e > 0 && m.len > 0);
  const maxZ = Math.max(...extr.map(m => m.z));
  near(h.maxZ, maxZ, 0.006, `${label}: max_z_height`);
  near(durationToSec(h.totalTime), st.totalSec, 1, `${label}: Gesamtzeit`);
  near(durationToSec(h.modelTime), st.pathSec, 1, `${label}: Modellzeit`);

  let t = 0;
  for (const m of moves) {
    if (!(m.f > 0)) continue;
    t += (m.len > 0 ? m.len : Math.abs(m.e)) / (m.f / 60);
  }
  near(t, st.pathSec, 1, `${label}: Bahnzeit nachgerechnet`);

  const bv = loadProfile(printer).bauraum;
  let retracted = false;
  let maxQ = 0;
  for (const m of moves) {
    if (m.x != null) {
      assert.ok(m.x >= 0 && m.x <= bv.x && m.y >= 0 && m.y <= bv.y && m.z >= 0 && m.z <= bv.z, `${label}: Bauraum Zeile ${m.line}`);
    }
    if (m.e > 0 && m.len > 0) {
      assert.ok(m.z >= 0.1 - 1e-9, `${label}: Z ${m.z} unter halber Schichthoehe, Zeile ${m.line}`);
      const q = m.e * FILAMENT_AREA / (m.len / (m.f / 60));
      maxQ = Math.max(maxQ, q);
      assert.ok(m.x !== m.x0 || m.y !== m.y0, `${label}: senkrechte Extrusion ohne Versatz, Zeile ${m.line}`);
    } else if (m.e > 0 && m.len === 0 && !retracted) {
      maxQ = Math.max(maxQ, FILAMENT_AREA * m.f / 60);
    }
    if (m.e < 0) retracted = true;
    else if (m.e > 0) retracted = false;
    else if (m.x0 != null && Math.hypot(m.x - m.x0, m.y - m.y0) > 1) {
      assert.ok(retracted, `${label}: Fahrt ueber 1 mm ohne Rueckzug, Zeile ${m.line}`);
    }
    const w = m.raw.split(';')[0];
    for (const [, ax, v] of w.matchAll(/\b([XYZEF])(-?[\d.]+)/g)) {
      if ('XYZ'.includes(ax)) assert.ok(decimals(v) <= 3, `${label}: ${ax}${v}`);
      if (ax === 'E') assert.ok(decimals(v) <= 5, `${label}: E${v}`);
      if (ax === 'F') {
        const f = parseFloat(v);
        assert.ok(f > 0, `${label}: F0 in Zeile ${m.line}`);
        assert.ok(f >= 10 ? decimals(v) === 0 : decimals(v) === 2, `${label}: Format F${v}`);
      }
    }
  }
  assert.ok(maxQ <= st.maxFlowLimit * 1.001, `${label}: Volumenstrom ${maxQ}`);
  assert.ok(st.maxFlowLimit <= Math.min(12, MATERIALS[material].maxFlow));

  const prog = lines.filter(l => /^M73 P\d+ R\d+$/.test(l)).map(l => l.match(/P(\d+) R(\d+)/).slice(1).map(Number));
  for (let i = 1; i < prog.length; i++) {
    assert.ok(prog[i][0] >= prog[i - 1][0], `${label}: M73 P faellt`);
    assert.ok(prog[i][1] <= prog[i - 1][1], `${label}: M73 R steigt`);
  }
  assert.ok(prog.slice(0, -1).every(p => p[0] <= 99));

  const exec = lines.slice(exStart);
  assert.ok(!exec.some(l => /\[[A-Z_]+\]/.test(l.split(';')[0])), `${label}: Platzhalter`);
  const startText = lines.slice(exStart, start).join('\n');
  assert.match(startText, /M1002 judge_flag/);
  assert.match(text, /^\s*M620 S/m, `${label}: AMS Laden`);
  assert.match(text, /^\s*M621 S/m);
  if (plate === 'Textured PEI Plate') {
    assert.equal(lines.filter(l => l === 'G29.1 Z-0.02 ; for Textured PEI Plate').length, 1, `${label}: Trim`);
  } else {
    assert.ok(!lines.some(l => /^\s*G29\.1 Z-/.test(l)), `${label}: kein Trim bei glatter Platte`);
  }

  let rel = false;
  for (const l of lines.slice(end)) {
    const c = l.split(';')[0].trim();
    if (c === 'G91') rel = true;
    if (c === 'G90') rel = false;
    const z = /^G[01]\b.*\sZ(-?[\d.]+)/.exec(c);
    if (z && !rel) assert.ok(parseFloat(z[1]) >= maxZ, `${label}: Endcode Z ${z[1]} unter ${maxZ}`);
  }

  assert.equal(exec.filter(l => /^\s*M201\s/.test(l)).length, 1, `${label}: M201`);
  const firstMove = exec.findIndex(l => /^\s*G[0-3]\b/.test(l));
  const feat = exec.indexOf('; FEATURE: Custom');
  assert.ok(feat >= 0 && feat < firstMove, `${label}: FEATURE Custom vor der ersten Bewegung`);
  assert.ok(exec.slice(0, firstMove).some(l => /^\s*M201\s/.test(l)), `${label}: Grenzen vor der ersten Bewegung`);
  for (const m of ['; MACHINE_START_GCODE_END', '; MACHINE_END_GCODE_START']) {
    assert.equal(lines.filter(l => l === m).length, 1, `${label}: ${m}`);
  }
  assert.ok(lines.indexOf('; MACHINE_START_GCODE_END') < start, `${label}: Startmarke vor der Bahn`);
  assert.ok(lines.indexOf('; MACHINE_END_GCODE_START') > end, `${label}: Endmarke nach der Bahn`);
  assert.ok(!exec.some(l => /\d[eE][-+]?\d/.test(l.split(';')[0])), `${label}: Exponent`);
  assert.ok(!exec.some(l => /^\s*G29 A1 X-/.test(l)), `${label}: Nivellierung ausserhalb`);

  const all = parseMoves(text, { from: start });
  const bb = st.bbox;
  const inside = (x, y) => x > bb.minX - 2 && x < bb.maxX + 2 && y > bb.minY - 2 && y < bb.maxY + 2;
  for (const m of all) {
    if (m.line <= end + 1 || m.x0 == null || m.x == null) continue;
    const d = Math.hypot(m.x - m.x0, m.y - m.y0);
    if (d === 0 || Math.min(m.z, m.z0) >= maxZ + 2) continue;
    const n = Math.max(1, Math.ceil(d / 0.25));
    for (let k = 0; k <= n; k++) {
      const x = m.x0 + (m.x - m.x0) * k / n, y = m.y0 + (m.y - m.y0) * k / n;
      assert.ok(!inside(x, y), `${label}: Endcode Zeile ${m.line} faehrt bei Z ${Math.min(m.z, m.z0)} ueber das Teil: ${m.raw}`);
    }
  }

  const code = printer === 'A1MINI' ? 'A1M' : 'A1';
  assert.ok(STUDIO_BED_ENUM.includes(configValue(text, 'curr_bed_type')), `${label}: curr_bed_type`);
  const lh = lines.filter(l => l.startsWith('; LAYER_HEIGHT: ')).map(l => parseFloat(l.slice(16)));
  assert.ok(Number(configValue(text, 'max_layer_height')) >= Math.max(...lh) - 1e-9, `${label}: max_layer_height (SIM-04)`);
  assert.ok(Number(configValue(text, 'min_layer_height')) <= Math.min(...lh) + 1e-9, `${label}: min_layer_height`);
  assert.equal(Number(configValue(text, 'filament_max_volumetric_speed')), st.maxFlowLimit, `${label}: filament_max_volumetric_speed (SIM-04)`);
  assert.ok(st.maxFlowRate <= st.maxFlowLimit + 1e-9);
  assert.equal(lines.filter(l => /^; machine_max_(acceleration|jerk|speed)_/.test(l)).length, 15, `${label}: machine_max Schluessel (SIM-02)`);
  assert.equal(configValue(text, 'machine_max_acceleration_x'), printer === 'A1' ? '12000,12000' : '20000,20000');
  assert.equal(configValue(text, 'filament_ids'), MATERIALS[material].filamentIds);
  assert.equal(configValue(text, 'filament_settings_id'), `"Generic ${material} @BBL ${code}"`);
  assert.equal(configValue(text, 'curr_bed_type'), plate);
  assert.equal(configValue(text, 'spiral_mode'), '1');
  assert.equal(configValue(text, 'nozzle_diameter'), nozzle.toFixed(1));
  assert.equal(configValue(text, 'nozzle_temperature'), String(st.nozzleTemp));
  assert.equal(r.errors.length, 0);
}

for (const printer of ['A1', 'A1MINI']) {
  for (const nozzle of [0.4, 0.6, 0.8]) {
    for (const material of ['PLA', 'PETG']) {
      test(`Pin Support ${printer} Duese ${nozzle} ${material}`, { skip }, () => {
        const r = generate({ printerProfile: loadProfile(printer), nozzle, material, model: 'pin', params: { pinDiameter: 1.2 } });
        checkFile(r, { printer, nozzle, material });
      });
    }
  }
}

test('Glatte Platte: kein Textured Trim, Platte im Block', { skip }, () => {
  for (const printer of ['A1', 'A1MINI']) {
    const r = generate({ printerProfile: loadProfile(printer), nozzle: 0.4, material: 'PLA', plate: 'smooth', model: 'pin' });
    checkFile(r, { printer, nozzle: 0.4, material: 'PLA', plate: 'High Temp Plate' });
    assert.match(r.gcode, /^;curr_bed_type=High Temp Plate$/m);
  }
});

test('Temperaturen und Luefter: erste Schicht ohne Luefter, Pin mit 100 %', { skip }, () => {
  const r = generate({ printerProfile: loadProfile('A1'), nozzle: 0.4, material: 'PLA', model: 'pin' });
  const { lines, start, end } = pathRange(r.gcode);
  const path = lines.slice(start, end);
  assert.ok(path.includes('M104 S210'));
  const firstExtr = path.findIndex(l => /^G1 X.* E0\.\d/.test(l));
  const fanOff = path.indexOf('M106 S0');
  const fanOn = path.indexOf('M106 S255');
  const pin = path.findIndex(l => / Z20\.2 E9\.40408 F10$/.test(l));
  assert.ok(fanOff >= 0 && fanOff < firstExtr, 'Luefter aus vor der ersten Schicht');
  assert.ok(fanOn > fanOff && fanOn < pin, 'Luefter an vor dem Pin');
  assert.match(r.gcode, /^M140 S50$/m);
  const petg = generate({ printerProfile: loadProfile('A1'), nozzle: 0.4, material: 'PETG', model: 'pin' });
  assert.ok(petg.gcode.includes('\nM104 S255\n'));
  assert.match(petg.gcode, /^M140 S70$/m);
});

test('Ergebnis ist reproduzierbar', { skip }, () => {
  const a = generate({ printerProfile: loadProfile('A1MINI'), nozzle: 0.4, material: 'PLA', model: 'pin' });
  const b = generate({ printerProfile: loadProfile('A1MINI'), nozzle: 0.4, material: 'PLA', model: 'pin' });
  assert.equal(a.gcode, b.gcode);
});

test('Supertack Platte: gueltiger Studio Name im Block und im Startcode (BR1)', { skip }, () => {
  for (const printer of ['A1', 'A1MINI']) {
    for (const material of ['PLA', 'PETG']) {
      const r = generate({ printerProfile: loadProfile(printer), nozzle: 0.4, material, plate: 'supertack', model: 'pin' });
      checkFile(r, { printer, nozzle: 0.4, material, plate: 'Supertack Plate' });
      assert.match(r.gcode, /^;curr_bed_type=Supertack Plate$/m);
      assert.equal(configValue(r.gcode, 'supertack_plate_temp'), String(r.stats.bedTemp));
    }
  }
});

test('Duesentemperatur 200 auf dem A1: keine festen 220 Grad im Startcode (BR2)', { skip }, () => {
  const r = generate({ printerProfile: loadProfile('A1'), nozzle: 0.4, material: 'PLA', model: 'pin', params: { nozzleTemp: 200 } });
  checkFile(r, { printer: 'A1', nozzle: 0.4, material: 'PLA' });
  const { lines, start } = pathRange(r.gcode);
  const startCode = lines.slice(lines.indexOf('; EXECUTABLE_BLOCK_START'), start);
  assert.ok(!startCode.some(l => /^\s*M109 S220\s*$/.test(l)), 'M109 S220');
  assert.ok(startCode.some(l => /^\s*M109 S200\s*$/.test(l)));
  assert.ok(startCode.includes('M109 S150'), 'Wischtemperatur 200 - 50');
  assert.ok(lines.slice(start).includes('M104 S200'));
  assert.ok(!r.infos.some(i => i.code === 'temp-wait'));
  const d = generate({ printerProfile: loadProfile('A1'), nozzle: 0.4, material: 'PLA', model: 'pin' });
  assert.ok(!d.gcode.split('\n').some(l => /^\s*M109 S220\s*$/.test(l)));
  const p = generate({ printerProfile: loadProfile('A1MINI'), nozzle: 0.4, material: 'PETG', model: 'pin', params: { nozzleTemp: 245 } });
  checkFile(p, { printer: 'A1MINI', nozzle: 0.4, material: 'PETG' });
  assert.match(p.gcode, /^\s*M109 S225 ; drop nozzle temp/m);
  assert.ok(!/^\s*M106 S(2[6-9]\d|[3-9]\d\d)/m.test(p.gcode), 'Luefter nie ueber 255 (BR4)');
});

test('Ueberwachungen: Standard an, detection false schaltet sie aus (P5)', { skip }, () => {
  const on = generate({ printerProfile: loadProfile('A1MINI'), nozzle: 0.4, material: 'PLA', model: 'pin' });
  assert.match(on.gcode, /^\s*M981 S1 P20000/m);
  const off = generate({ printerProfile: loadProfile('A1MINI'), nozzle: 0.4, material: 'PLA', model: 'pin', options: { detection: false } });
  checkFile(off, { printer: 'A1MINI', nozzle: 0.4, material: 'PLA' });
  for (const re of [/^\s*M981 S1\b/m, /^\s*M1007 S1\b/m, /^\s*M412 S1\b/m, /^\s*M620\.3 W1\b/m, /^\s*G392 S1\b/m]) {
    assert.ok(!re.test(off.gcode), String(re));
  }
  assert.ok(off.infos.some(i => /Ueberwachungen ausgeschaltet/.test(i.message)));
});

test('Voreinstellung xl als ganze Datei (P6)', { skip }, () => {
  const r = generate({ printerProfile: loadProfile('A1MINI'), nozzle: 0.4, material: 'PLA', model: 'pin', params: { preset: 'xl' } });
  checkFile(r, { printer: 'A1MINI', nozzle: 0.4, material: 'PLA' });
  assert.match(r.gcode, /^G1 X90\.001 Z50\.2 E146\.93878 F1\.60$/m);
  const feeds = parseMoves(r.gcode).filter(m => m.e > 0 && m.len > 0 && m.z > 50.2).map(m => m.f);
  assert.equal(Math.min(...feeds), 40);
  assert.equal(Math.max(...feeds), 1418);
  assert.ok(!r.warnings.some(w => w.code === 'layer-time'), 'erprobtes Rezept: Info statt Warnung');
  assert.ok(r.infos.some(i => i.code === 'layer-time'));
});

test('Lange Bahn ueber 130000 Segmente ohne Testmodus (C3)', { skip }, () => {
  const sec = { model: 'rect', w: 0.4, h: 0.2 };
  const segs = [{ type: 'travel', x: 108, y: 108, z: 0.2 }];
  const corners = [[108, 108], [148, 108], [148, 148], [108, 148], [108, 108]];
  let layer = 1;
  while (segs.length < 135000) {
    const z = +(0.2 * layer).toFixed(3);
    for (let c = 0; c < 4; c++) {
      const [x0, y0] = corners[c], [x1, y1] = corners[c + 1];
      for (let k = 1; k <= 80; k++) segs.push({ type: 'extrude', x: x0 + (x1 - x0) * k / 80, y: y0 + (y1 - y0) * k / 80, z, section: sec, speed: 50, layer });
    }
    layer++;
    segs.push({ type: 'travel', x: 108, y: 108, z: +(0.2 * layer).toFixed(3), layer });
  }
  const r = generate({ printerProfile: loadProfile('A1'), nozzle: 0.4, material: 'PLA', model: { segments: segs }, options: { testMode: false } });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.ok(r.stats.segments > 130000);
  assert.ok(r.stats.lines > 130000);
  near(r.stats.top, 0.2 * (layer - 1), 1e-9, 'Oberkante');
  assert.deepEqual([r.stats.bbox.minX, r.stats.bbox.maxX], [108, 148]);
  assert.ok(r.warnings.some(w => w.code === 'layer-time'), 'kurze Schichten ohne Erprobung: Warnung');
  const t = generate({ printerProfile: loadProfile('A1'), nozzle: 0.4, material: 'PLA', model: { segments: segs } });
  assert.equal(t.ok, false, 'Testmodus begrenzt');
});

test('Ueberfahrschutz in der ganzen Datei (P3)', { skip }, () => {
  const sec = { model: 'circle', d: 1.2 };
  const segs = [
    { type: 'travel', x: 100, y: 100, z: 0.2 },
    { type: 'extrude', x: 100, y: 100, z: 20.2, section: sec, speed: 10 / 60, role: 'Support' },
    { type: 'travel', x: 90, y: 100, z: 0.2, layer: 2 },
    { type: 'extrude', x: 80, y: 100, z: 0.2, section: { model: 'rect', w: 0.4, h: 0.2 }, speed: 10, layer: 2 },
    { type: 'travel', x: 120, y: 100, z: 0.2, layer: 2 },
    { type: 'extrude', x: 125, y: 100, z: 0.2, section: { model: 'rect', w: 0.4, h: 0.2 }, speed: 10, layer: 2 }
  ];
  const r = generate({ printerProfile: loadProfile('A1'), nozzle: 0.4, material: 'PLA', model: { segments: segs } });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const { start, end } = pathRange(r.gcode);
  const moves = parseMoves(r.gcode, { from: start, to: end });
  const cross = moves.find(m => m.x0 === 80 && m.x === 120);
  assert.ok(cross && cross.z >= 21.2 - 1e-9, `Fahrt ueber den Pin bei Z ${cross && cross.z}`);
  assert.ok(r.infos.some(i => i.code === 'travel-lift'));
  assert.ok(r.warnings.some(w => w.code === 'head-collision'), 'Senken 10 mm neben dem 20 mm Pin');
});

test('Grenzen fuer Temperatur, Beschleunigung, Tempo, Wartezeit, Rueckzug, Menge im Stand und Optionen', { skip }, () => {
  const sec = { model: 'rect', w: 0.4, h: 0.2 };
  const base = (extra = {}, extraTravel = {}) => [
    { type: 'travel', x: 100, y: 100, z: 0.2, ...extraTravel },
    { type: 'extrude', x: 110, y: 100, z: 0.2, section: sec, speed: 10, ...extra },
    { type: 'extrude', x: 120, y: 100, z: 0.2, section: sec, speed: 10 }
  ];
  const codesOf = (segs, options = {}) => generate({ printerProfile: loadProfile('A1'), nozzle: 0.4, material: 'PLA', model: { segments: segs }, options }).errors.map(e => e.code);
  assert.deepEqual(codesOf(base()), []);
  assert.ok(codesOf(base({ temp: 20 })).includes('cold-extrude'));
  assert.ok(codesOf(base({ temp: 300 })).includes('temp'));
  assert.ok(codesOf(base({ accel: 0 })).includes('accel'));
  assert.ok(codesOf(base({ accel: 1e9 })).includes('accel'));
  assert.ok(codesOf(base({}, { speed: 1e6 })).includes('speed'));
  assert.ok(codesOf(base({}, { speed: 1e-3 })).includes('travel-speed'));
  assert.ok(codesOf(base({ dwell: 1e9 })).includes('dwell'));
  assert.ok(codesOf(base({}, { retract: { len: 1000 } })).includes('retract'));
  assert.ok(codesOf([...base(), { type: 'stationary', x: 120, y: 100, z: 0.2, section: { model: 'volume', volume: 1000 }, flowRate: 5 }]).includes('blob'));
  assert.ok(codesOf(base(), { zFeed: 1e9 }).includes('z-feed'));
  assert.ok(codesOf(base(), { fanCmd: 'M104 S300\nM106' }).includes('fan-cmd'));
  const last = base();
  last[2].temp = 0;
  assert.deepEqual(codesOf(last), []);
});
