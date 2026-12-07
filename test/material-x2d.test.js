import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, copyFileSync, writeFileSync, symlinkSync, unlinkSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './helpers.js';
import { generate } from '../src/index.js';
import { findProfilesDir, loadProfile } from '../cli.js';

const MIRROR = mkdtempSync(join(tmpdir(), 'sliceup-material-'));
for (const f of readdirSync(join(ROOT, 'web'))) if (f.endsWith('.js')) copyFileSync(join(ROOT, 'web', f), join(MIRROR, f));
writeFileSync(join(MIRROR, 'package.json'), '{"type":"module"}\n');
symlinkSync(join(ROOT, 'src'), join(MIRROR, 'src'), 'dir');
after(() => { unlinkSync(join(MIRROR, 'src')); rmSync(MIRROR, { recursive: true, force: true }); });
const { blankDesign, designToJob, materialAllowed, materialNeedsWave } = await import(pathToFileURL(join(MIRROR, 'design.js')).href);

function x2d(material) {
  const p = loadProfile(findProfilesDir(), 'BAMBU_X2D');
  if (material === 'ASA' && !(p.gcode['0.8'] || {}).ASA) {
    const v = JSON.parse(readFileSync(join(ROOT, 'vorlagen', 'x2d_asa', 'x2d_0.8_asa.json'), 'utf8'));
    if (!p.materialien.includes('ASA')) p.materialien = [...p.materialien, 'ASA'];
    p.gcode['0.8'].ASA = { quelle: v.quelle, start: v.start, end: v.end };
    p.config_block.bloecke['0.8 ASA'] = v.config;
  }
  return p;
}
const wave = () => ({ ...blankDesign(), mode: 'lace' });
const run = (material, nozzle, printer = 'BAMBU_X2D') => {
  const job = designToJob(wave(), { nozzle, material, printer });
  const r = generate({ printerProfile: x2d(material), nozzle, material, plate: 'textured', model: job.model, params: job.params, options: { testMode: false, auxFan: null, ...(job.options || {}) } });
  return { job, r };
};
const wallSpeeds = r => r.segments.filter(q => q.type === 'extrude' && q.speed > 0 && q.section && q.section.model === 'circle' && q.z > 12).map(q => q.speed);

test('Material: ASA nur X2D mit Duese 0.8 und nur Wave', () => {
  assert.equal(materialAllowed('ASA', 'BAMBU_X2D', 0.8), true);
  assert.equal(materialAllowed('ASA', 'BAMBU_X2D', 0.4), false);
  assert.equal(materialAllowed('ASA', 'A1', 0.8), false);
  assert.equal(materialAllowed('PLA', 'A1', 0.4), true);
  assert.equal(materialNeedsWave('ASA'), true);
  assert.equal(materialNeedsWave('PETG'), false);
});

test('Wave ASA X2D 0.8: 260 Grad, Bett 100, Kammer 50, ohne Perlen, Tempo nach Feldbreite', () => {
  const { job, r } = run('ASA', 0.8);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(job.options, { chamberTemp: 50 });
  assert.equal(job.params.footPearl, 0);
  assert.equal(r.stats.nozzleTemp, 260);
  assert.equal(r.stats.bedTemp, 100);
  assert.equal(r.stats.chamberTemp, 50);
  assert.match(r.gcode, /^M191 S50\b/m);
  assert.doesNotMatch(r.gcode, /^\s*M1(41|91) S60\b/m);
  assert.match(r.gcode, /^; chamber_temperatures = 50$/m);
  const v = wallSpeeds(r);
  const max = Math.max(...v);
  assert.ok(max <= 4.6 && max >= 4.2, `Feld ca 9.9 mm durch 2.2 s ergibt ca 4.5 mm/s, ist ${max}`);
});

test('Wave ASA: fieldTime bremst nie unter die Haelfte und ist ohne Angabe aus', () => {
  const job = designToJob(wave(), { nozzle: 0.8, material: 'ASA', printer: 'BAMBU_X2D' });
  const slow = generate({ printerProfile: x2d('ASA'), nozzle: 0.8, material: 'ASA', model: job.model, params: { ...job.params, fieldTime: 20 }, options: { testMode: false } });
  assert.ok(Math.abs(Math.max(...wallSpeeds(slow)) - 3) < 0.1);
  const off = generate({ printerProfile: x2d('ASA'), nozzle: 0.8, material: 'ASA', model: job.model, params: { ...job.params, fieldTime: 0 }, options: { testMode: false } });
  assert.ok(Math.abs(Math.max(...wallSpeeds(off)) - 6) < 0.1);
});

test('Kammertemperatur: ausserhalb 40 bis 65 ist ein Fehler, ohne Kammermaterial ohne Wirkung', () => {
  const job = designToJob(wave(), { nozzle: 0.8, material: 'ASA', printer: 'BAMBU_X2D' });
  const bad = generate({ printerProfile: x2d('ASA'), nozzle: 0.8, material: 'ASA', model: job.model, params: job.params, options: { testMode: false, chamberTemp: 80 } });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some(e => e.code === 'chamber-temp'));
  const pla = designToJob(wave(), { nozzle: 0.8, material: 'PLA' });
  const a = generate({ printerProfile: x2d('PLA'), nozzle: 0.8, material: 'PLA', model: pla.model, params: pla.params, options: { testMode: false } });
  const b = generate({ printerProfile: x2d('PLA'), nozzle: 0.8, material: 'PLA', model: pla.model, params: pla.params, options: { testMode: false, chamberTemp: 50 } });
  assert.equal(a.gcode, b.gcode);
});

test('Wave PLA X2D 0.8: Seitenluft voll ab Schicht 13, Kammerbereich 20 bis 25, Bett 60, erste Linie breit', () => {
  const { job, r } = run('PLA', 0.8);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(job.options, { auxStart: { fan: 0, layers: 3, full: 13 }, chamberRange: [20, 25] });
  assert.equal(job.params.auxFan, 100);
  assert.equal(job.params.baseTailMin, 0.8);
  assert.equal(r.stats.bedTemp, 60);
  assert.match(r.gcode, /M142 P1 R20 S25 U1 V1\.0 O45/);
  assert.doesNotMatch(r.gcode, /M142 P1 [^\n]*U0 /);
  assert.match(r.gcode, /M106 P2 S255/);
});

test('Wave ohne Druckerangabe und andere Drucker bleiben wie bisher', () => {
  const a = designToJob(wave(), { nozzle: 0.8, material: 'PLA' });
  const b = designToJob(wave(), { nozzle: 0.8, material: 'PLA', printer: 'A1' });
  assert.deepEqual(a, b);
  assert.equal(a.options, undefined);
  assert.equal(a.params.baseTailMin, undefined);
  const c = designToJob(wave(), { nozzle: 0.4, material: 'PLA', printer: 'BAMBU_X2D' });
  assert.equal(c.options, undefined);
  assert.equal(c.params.auxFan, undefined);
});
