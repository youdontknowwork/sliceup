import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './helpers.js';
import { generate } from '../src/index.js';
import { findProfilesDir, loadProfile, make3mf } from '../cli.js';
import { threeMfKind, canBuildShell3mf, shell3mfEntries, SHELL_3MF_KINDS } from '../src/threemf.js';
import { md5Hex } from '../src/md5.js';
import { toBytes } from '../src/zip.js';

const KEYS = { P1S: 'p1s', BAMBU_X1C: 'x1c', BAMBU_P2S: 'p2s', H2S: 'h2s', BAMBU_H2D: 'h2d', BAMBU_H2C: 'h2c', BAMBU_X2DR: 'x2dr' };
const template = kind => {
  const t = {};
  for (const [n, v] of Object.entries(JSON.parse(readFileSync(join(ROOT, 'web', `${kind}_3mf.json`), 'utf8')))) t[n] = v && v.b64 ? Buffer.from(v.b64, 'base64') : v;
  return t;
};
const run = (printer, nozzle, material) => generate({ printerProfile: loadProfile(findProfilesDir(), printer), nozzle, material, plate: 'textured', model: 'spiral-vase', params: { height: 20 }, options: { testMode: false } });
const images = { plate: new Uint8Array([1]), small: new Uint8Array([2]), top: new Uint8Array([3]) };
const str = d => (typeof d === 'string' ? d : new TextDecoder().decode(d));

test('jeder Drucker mit Huelle hat eine eigene Art und eine Vorlage fuer 0.4 und 0.8 in PLA und PETG', () => {
  assert.deepEqual(SHELL_3MF_KINDS, Object.values(KEYS));
  for (const [printer, kind] of Object.entries(KEYS)) {
    assert.equal(threeMfKind({ printer }), kind);
    const t = template(kind);
    assert.deepEqual(Object.keys(t.varianten).sort(), ['0.4 PETG', '0.4 PLA', '0.8 PETG', '0.8 PLA']);
    assert.doesNotMatch(str(t['3D/3dmodel.model']), /DesignerUserId">[^<]/);
    assert.doesNotMatch(str(t['3D/3dmodel.model']), /<object/);
    assert.doesNotMatch(str(t['Metadata/model_settings.config']), /<object|model_instance/);
  }
  assert.equal(threeMfKind({ printer: 'A1' }), 'a1');
  assert.equal(threeMfKind({ printer: 'RATRIG_VC4_500' }), null);
});

test('Huelle uebernimmt Einstellungen unveraendert und traegt nur Bahn und Mengen ein', () => {
  for (const [printer, kind] of Object.entries(KEYS)) {
    for (const [nozzle, material] of [[0.4, 'PLA'], [0.8, 'PETG']]) {
      const r = run(printer, nozzle, material);
      assert.equal(r.ok, true, `${printer} ${nozzle} ${material}`);
      const t = template(kind);
      const files = Object.fromEntries(shell3mfEntries({ gcode: r.gcode, stats: r.stats, template: t, images, color: '#4f8cf0' }).map(e => [e.name, e.data]));
      assert.equal(files.varianten, undefined);
      assert.equal(str(files['Metadata/plate_1.gcode.md5']), md5Hex(toBytes(r.gcode)));
      const ps = JSON.parse(str(files['Metadata/project_settings.config']));
      const want = JSON.parse(str(t['Metadata/project_settings.config']));
      const v = t.varianten[`${nozzle.toFixed(1)} ${material}`];
      for (const k of v.settings.del) delete want[k];
      Object.assign(want, v.settings.set);
      want.filament_colour[0] = '#4F8CF0';
      assert.deepEqual(ps, want);
      assert.equal(ps.curr_bed_type, r.stats.plate);
      assert.equal(ps.filament_type[0], material);
      assert.equal(Number(ps.nozzle_diameter[0]), nozzle);
      const si = str(files['Metadata/slice_info.config']);
      assert.doesNotMatch(si, /<object identify_id/);
      assert.match(si, new RegExp(`key="prediction" value="${Math.round(r.stats.totalSec)}"`));
      assert.match(si, new RegExp(` used_g="${r.stats.filamentWeight.toFixed(2)}"`));
      assert.match(si, new RegExp(`layer_ranges="0 ${Math.max(0, r.stats.layers - 1)}"`));
      const right = ['BAMBU_H2D', 'BAMBU_H2C', 'BAMBU_X2DR'].includes(printer);
      assert.match(si, right ? /key="filament_maps" value="2"/ : /key="filament_maps" value="1"/);
      assert.match(str(files['Metadata/model_settings.config']), right ? /key="filament_maps" value="2"/ : /key="filament_maps" value="1"/);
      const pj = JSON.parse(str(files['Metadata/plate_1.json']));
      assert.deepEqual(pj.filament_colors, ['#4F8CF0']);
      assert.match(si, /<filament id="1"[^\n]* color="#4F8CF0"/);
      assert.deepEqual(pj.bbox_all, [r.stats.bbox.minX, r.stats.bbox.minY, r.stats.bbox.maxX, r.stats.bbox.maxY]);
    }
  }
});

test('Filamentname im G-Code entspricht dem Namen der Vorlage auch ohne Druckerzusatz', () => {
  const r = run('P1S', 0.4, 'PETG');
  assert.match(r.gcode, /^; filament_settings_id = "Generic PETG"$/m);
  const a = run('BAMBU_P2S', 0.4, 'PETG');
  assert.match(a.gcode, /^; filament_settings_id = "Generic PETG @BBL P2S"$/m);
});

test('Huelle lehnt fehlende Kombination und fremden G-Code ab', () => {
  const r = run('P1S', 0.4, 'PLA');
  const t = template('p1s');
  assert.equal(canBuildShell3mf({ printer: 'A1', nozzle: 0.4, material: 'PLA' }), 'keine Huelle fuer diesen Drucker');
  assert.match(canBuildShell3mf({ printer: 'P1S', nozzle: 0.6, material: 'PLA' }, t), /keine Huelle fuer Duese 0.6 und PLA/);
  assert.equal(canBuildShell3mf({ printer: 'P1S', nozzle: 0.8, material: 'PETG' }, t), null);
  const other = run('BAMBU_X1C', 0.4, 'PLA');
  assert.throws(() => shell3mfEntries({ gcode: other.gcode, stats: r.stats, template: t, images }), /passt nicht zur Huelle/);
});

test('Kommandozeile baut die Huelle aus derselben Vorlage', () => {
  const r = run('H2S', 0.8, 'PLA');
  const zip = make3mf(r);
  assert.equal(zip[0], 0x50);
  assert.ok(zip.length > r.gcode.length / 20);
});
