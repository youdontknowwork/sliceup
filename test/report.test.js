import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './helpers.js';
import { packReport } from '../web/report.js';
import { unpackReport, reportToForm } from '../tools/meldung.mjs';

test('Formcode aus der Meldung ergibt wieder dieselbe Form', async () => {
  const design = JSON.parse(readFileSync(join(ROOT, 'test', 'fixtures', 'geschenk_test.form.json'), 'utf8')).formen[0].design;
  const rep = { v: 1, app: '0.5', printer: 'A1', nozzle: 0.8, material: 'PLA', plate: 'textured', detection: true, design };
  const code = await packReport(rep);
  assert.match(code, /^SUz\.[A-Za-z0-9_-]+\.$/);
  assert.ok(code.length < JSON.stringify(rep).length / 2);
  const mail = `Was ist passiert:\nGlanz.Dann.\n\nFormcode (nicht ändern):\n${code.slice(0, 70)}\n${code.slice(70)}\nGesendet von meinem iPhone\n`;
  assert.deepEqual(unpackReport(mail), rep);
  assert.deepEqual(reportToForm(rep, 'x').formen[0].design, design);
});

test('Wissensdatei ist ein gueltiger Skill', () => {
  const md = readFileSync(join(ROOT, 'wissen', 'SKILL.md'), 'utf8');
  const head = /^---\nname: ([a-z0-9-]+)\ndescription: (.+)\n---\n/.exec(md);
  assert.ok(head, 'Kopf mit name und description fehlt');
  assert.ok(head[2].length < 1024);
  assert.match(md, /How to look at a print photo/);
});
