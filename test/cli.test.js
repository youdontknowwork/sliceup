import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { run, parseArgs, printerKey, defaultOutName } from '../cli.js';
import { HERE, PROFILE_DIR } from './helpers.js';

const skip = !PROFILE_DIR && 'Druckerprofile nicht gefunden';
const TMP = join(HERE, '.tmp');
mkdirSync(TMP, { recursive: true });
after(() => rmSync(TMP, { recursive: true, force: true }));

const quiet = () => { const out = []; return { out, log: (...a) => out.push(a.join(' ')) }; };

test('Argumente lesen', () => {
  const a = parseArgs(['pin', '--printer', 'a1mini', '--nozzle=0.6', '--pin-diameter', '1.5', '--param', 'funnelRadius=12', '--no-testmode']);
  assert.equal(a.model, 'pin');
  assert.equal(a.flags.printer, 'a1mini');
  assert.equal(a.flags.nozzle, '0.6');
  assert.equal(a.flags['pin-diameter'], '1.5');
  assert.deepEqual(a.params, { funnelRadius: 12 });
  assert.equal(a.flags['no-testmode'], true);
  assert.throws(() => parseArgs(['pin', '--gibtsnicht']), /Unbekannte Option/);
  assert.equal(printerKey('A1 mini'), 'A1MINI');
  assert.equal(printerKey('a1m'), 'A1MINI');
  assert.equal(printerKey('a1'), 'A1');
  assert.equal(defaultOutName('pin-support', 'A1MINI', 0.4, 'PLA'), 'pin_support_a1mini_0.4_pla.gcode');
});

test('Datei schreiben, Exit 0', { skip }, () => {
  const file = join(TMP, 'pin.gcode');
  const q = quiet();
  const code = run(['pin', '--printer', 'A1', '--nozzle', '0.4', '--material', 'PLA', '--pin-diameter', '1.2', '--out', file, '--profiles', PROFILE_DIR], q.log, q.log);
  assert.equal(code, 0, q.out.join('\n'));
  assert.ok(existsSync(file));
  const text = readFileSync(file, 'utf8');
  assert.match(text, /^; HEADER_BLOCK_START/);
  assert.ok(q.out.some(l => l.includes('Schichten: 41')));
});

test('Sicherheitsfehler: Exit 1 und keine Datei', { skip }, () => {
  const file = join(TMP, 'zu_hoch.gcode');
  const q = quiet();
  const code = run(['pin', '--printer', 'A1MINI', '--pin-height', '200', '--out', file, '--profiles', PROFILE_DIR], q.log, q.log);
  assert.equal(code, 1);
  assert.ok(!existsSync(file));
  assert.ok(q.out.some(l => l.includes('Bauraum')));
});

test('Falscher Aufruf: Exit 2', { skip }, () => {
  const q = quiet();
  assert.equal(run(['pin', '--nozzle', '0.3', '--profiles', PROFILE_DIR, '--out', join(TMP, 'x.gcode')], q.log, q.log), 2);
  assert.equal(run(['--printer', 'A1'], q.log, q.log), 2);
  assert.equal(run(['--help'], q.log, q.log), 0);
});

test('Optionen --preset, --plate supertack, --no-detection', { skip }, () => {
  const a = parseArgs(['pin', '--preset', 'xl', '--plate=supertack', '--no-detection']);
  assert.equal(a.flags.preset, 'xl');
  assert.equal(a.flags.plate, 'supertack');
  assert.equal(a.flags['no-detection'], true);
  assert.throws(() => parseArgs(['pin', '--preset']), /--preset braucht einen Wert/);

  const file = join(TMP, 'xl.gcode');
  const q = quiet();
  const code = run(['pin', '--printer', 'A1MINI', '--preset', 'xl', '--plate', 'supertack', '--no-detection', '--format', 'gcode', '--out', file, '--profiles', PROFILE_DIR], q.log, q.log);
  assert.equal(code, 0, q.out.join('\n'));
  const text = readFileSync(file, 'utf8');
  assert.match(text, /^; curr_bed_type = Supertack Plate$/m);
  assert.match(text, /^G1 X90\.001 Z50\.2 E146\.93878 F1\.60$/m);
  assert.ok(!/^\s*M981 S1\b/m.test(text), 'Spaghetti Erkennung aus');
  const bad = quiet();
  assert.equal(run(['pin', '--preset', 'riesig', '--out', join(TMP, 'y.gcode'), '--profiles', PROFILE_DIR], bad.log, bad.log), 2);
  assert.ok(bad.out.some(l => /unbekannte Voreinstellung riesig/.test(l)), bad.out.join('\n'));
});

test('X2D: der Aufruf des Nutzers schreibt eine Datei (linke Duese), Kurznamen x2d und x2dr', { skip }, () => {
  assert.equal(printerKey('x2d'), 'BAMBU_X2D');
  assert.equal(printerKey('X2DR'), 'BAMBU_X2DR');
  assert.equal(printerKey('BAMBU_X2D'), 'BAMBU_X2D');
  const file = join(TMP, 'pin_support_x2d_links_0.4_pla.gcode');
  const q = quiet();
  const code = run(['pin', '--printer', 'BAMBU_X2D', '--nozzle', '0.4', '--material', 'PLA', '--out', file, '--profiles', PROFILE_DIR, '--format', 'gcode'], q.log, q.log);
  assert.equal(code, 0, q.out.join('\n'));
  const text = readFileSync(file, 'utf8');
  assert.match(text, /^; filament_map = 1$/m);
  assert.match(text, /^M620\.10 A0 F299\.339 H0\.4 T240 P210 S1$/m);
});

test('CLI: Ausgabename bleibt im Ordner, auch bei fremdem Profilschluessel', () => {
  const n = defaultOutName('pin-support', '../../../x/evil', 0.4, 'PLA');
  assert.ok(!n.includes('/') && !n.includes('..'), n);
  assert.equal(defaultOutName('pin-support', 'A1MINI', 0.4, 'PLA'), 'pin_support_a1mini_0.4_pla.gcode');
});
