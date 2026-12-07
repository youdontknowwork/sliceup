import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, copyFileSync, writeFileSync, symlinkSync, unlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './helpers.js';

const MIRROR = mkdtempSync(join(tmpdir(), 'sliceup-gen-'));
for (const f of readdirSync(join(ROOT, 'web'))) if (f.endsWith('.js')) copyFileSync(join(ROOT, 'web', f), join(MIRROR, f));
writeFileSync(join(MIRROR, 'package.json'), '{"type":"module"}\n');
symlinkSync(join(ROOT, 'src'), join(MIRROR, 'src'), 'dir');

const workers = [];
class FakeWorker {
  constructor() { this.posted = []; this.dead = false; workers.push(this); }
  postMessage(m) { this.posted.push(m); }
  terminate() { this.dead = true; }
  ready() { this.onmessage({ data: { type: 'ready' } }); }
  answer(id) { this.onmessage({ data: { type: 'gen', id, res: { ok: true, id }, pk: null } }); }
}
const realWorker = globalThis.Worker, realNow = performance.now;
let clock = 0;
globalThis.Worker = FakeWorker;
performance.now = () => clock;
after(() => {
  globalThis.Worker = realWorker;
  performance.now = realNow;
  unlinkSync(join(MIRROR, 'src'));
  rmSync(MIRROR, { recursive: true, force: true });
});

const { Generator } = await import(pathToFileURL(join(MIRROR, 'gen.js')).href);
const settle = () => new Promise(r => setImmediate(r));
const PROFILE = { schluessel: 'A1' };
const J = n => ({ printerProfile: PROFILE, nozzle: 0.4, material: 'PLA', plate: 'textured', model: 'lace-vase', params: { n }, options: {} });
function fresh() {
  workers.length = 0;
  clock = 0;
  const g = new Generator();
  clearTimeout(g.readyTimer);
  workers[0].ready();
  return g;
}

test('Erste Rechnung ohne Erfahrungswert: nach 500 ms wird die laufende abgebrochen', async () => {
  const g = fresh();
  const a = g.run(J(1));
  clock = 600;
  const b = g.run(J(2));
  await assert.rejects(a, e => e.cancelled === true);
  assert.equal(workers.length, 2);
  assert.equal(workers[0].dead, true);
  clearTimeout(g.readyTimer);
  workers[1].ready();
  assert.deepEqual(workers[1].posted.map(m => m.job.params.n), [2]);
  workers[1].answer(workers[1].posted[0].id);
  assert.equal((await b).res.ok, true);
});

test('Kurze Rechnungen: der Arbeiter bleibt warm, die neue wartet in der Schlange', async () => {
  const g = fresh();
  const a = g.run(J(1));
  clock = 400;
  workers[0].answer(workers[0].posted[0].id);
  await a;
  assert.equal(Math.round(g.lastMs), 400);
  clock = 1000;
  const b = g.run(J(2));
  clock = 1700;
  const c = g.run(J(3));
  assert.equal(workers.length, 1);
  assert.equal(workers[0].dead, false);
  assert.deepEqual(workers[0].posted.map(m => m.job.params.n), [1, 2]);
  clock = 1800;
  workers[0].answer(workers[0].posted[1].id);
  await b;
  await settle();
  assert.deepEqual(workers[0].posted.map(m => m.job.params.n), [1, 2, 3]);
  workers[0].answer(workers[0].posted[2].id);
  assert.equal((await c).res.ok, true);
});

test('Laeuft eine Rechnung viel laenger als die letzte, wird sie doch abgebrochen', async () => {
  const g = fresh();
  const a = g.run(J(1));
  clock = 300;
  workers[0].answer(workers[0].posted[0].id);
  await a;
  assert.equal(Math.round(g.lastMs), 300);
  clock = 1000;
  const b = g.run(J(2));
  clock = 1000 + 2 * 300 + 200;
  const b2 = g.run(J(22));
  assert.equal(workers.length, 1);
  b2.catch(() => null);
  clock = 1000 + 2 * 300 + 301;
  const c = g.run(J(3));
  await assert.rejects(b, e => e.cancelled === true);
  assert.equal(workers[0].dead, true);
  assert.equal(workers.length, 2);
  clearTimeout(g.readyTimer);
  workers[1].ready();
  workers[1].answer(workers[1].posted[0].id);
  assert.equal((await c).res.ok, true);
});

test('Lange Rechnungen (ab 1 s) werden wie bisher nach 500 ms abgeloest', async () => {
  const g = fresh();
  const a = g.run(J(1));
  clock = 1500;
  workers[0].answer(workers[0].posted[0].id);
  await a;
  clock = 2000;
  const b = g.run(J(2));
  clock = 2600;
  const c = g.run(J(3));
  await assert.rejects(b, e => e.cancelled === true);
  assert.equal(workers.length, 2);
  clearTimeout(g.readyTimer);
  workers[1].ready();
  workers[1].answer(workers[1].posted[0].id);
  assert.equal((await c).res.ok, true);
});

test('Wer in der Schlange ueberholt wird, bekommt cancelled', async () => {
  const g = fresh();
  const a = g.run(J(1));
  clock = 100;
  const b = g.run(J(2));
  clock = 200;
  const c = g.run(J(3));
  await assert.rejects(b, e => e.cancelled === true);
  workers[0].answer(workers[0].posted[0].id);
  await a;
  await settle();
  assert.deepEqual(workers[0].posted.map(m => m.job.params.n), [1, 3]);
  workers[0].answer(workers[0].posted[1].id);
  assert.equal((await c).res.ok, true);
});

test('Gleiche Aufgabe nochmals: Ergebnis kommt sofort, ohne neue Rechnung', async () => {
  const g = fresh();
  const profile = { schluessel: 'A1' };
  const job = n => ({ printerProfile: profile, nozzle: 0.4, material: 'PLA', plate: 'textured', model: 'lace-vase', params: { height: n }, options: { detection: true } });
  const a = g.run(job(50));
  clock = 300;
  workers[0].answer(workers[0].posted[0].id);
  const first = await a;
  clock = 5000;
  const again = await g.run(job(50));
  assert.equal(again, first);
  assert.equal(workers[0].posted.length, 1);
  const other = g.run(job(51));
  assert.equal(workers[0].posted.length, 2);
  workers[0].answer(workers[0].posted[1].id);
  assert.notEqual(await other, first);
  const back = g.run(job(50));
  assert.equal(workers[0].posted.length, 3);
  workers[0].answer(workers[0].posted[2].id);
  await back;
  const otherProfile = g.run({ ...job(50), printerProfile: { schluessel: 'A1' } });
  assert.equal(workers[0].posted.length, 4);
  workers[0].answer(workers[0].posted[3].id);
  await otherProfile;
});

test('Waehrend eine Rechnung laeuft, gibt es kein altes Ergebnis', async () => {
  const g = fresh();
  const profile = { schluessel: 'A1' };
  const job = n => ({ printerProfile: profile, nozzle: 0.4, material: 'PLA', plate: 'textured', model: 'lace-vase', params: { height: n }, options: {} });
  const a = g.run(job(1));
  workers[0].answer(workers[0].posted[0].id);
  await a;
  const b = g.run(job(2));
  clock = 100;
  const c = g.run(job(1));
  b.catch(() => null);
  assert.equal(g.same(job(1)), null);
  workers[0].answer(workers[0].posted[1].id);
  await b;
  await settle();
  assert.deepEqual(workers[0].posted.map(m => m.job.params.height), [1, 2, 1]);
  workers[0].answer(workers[0].posted[2].id);
  await c;
  assert.notEqual(g.same(job(1)), null);
});
