import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWireprint, WIRE_SHAPES, shapeContour, resolveWireParams } from '../src/models/wireprint.js';
import { wireSettings, fitLadder, fitComb, fitAngles, fitPlate } from '../src/wire-material.js';
import { wireCollisions } from '../src/wire-check.js';

const ctx04 = { center: { x: 90, y: 90 }, material: 'PLA', nozzle: 0.4 };
const ctx08 = { center: { x: 90, y: 90 }, material: 'PETG', nozzle: 0.8 };

test('Drahtgitter Werte: Strang gestreckt, Pausen unter 2 s, Lage unter freier Duesenhoehe', () => {
  for (const [material, nozzle] of [['PLA', 0.4], ['PETG', 0.8]]) {
    const W = wireSettings({ material, nozzle });
    assert.ok(W.strand < nozzle * 1.1 && W.strand > nozzle * 0.7, `Strang ${W.strand}`);
    assert.ok(W.pauseTop <= 2 && W.pauseTop > 0);
    assert.ok(W.layerHeight <= W.head.freeHeight - W.head.margin + 1e-9);
    assert.ok(W.vUp >= 2 && W.vUp <= 10 && W.vDown >= 2 && W.vDown <= 10);
    assert.ok(W.flowMax < 8);
    assert.ok(W.stretch >= 1.2 && W.stretch <= 1.6);
    assert.ok(W.layerHeight + W.fallDown <= W.head.freeHeight - W.head.margin + 1e-9);
  }
});

test('Drahtgitter: alle Formen ein durchgehender Strang ohne Kopfberuehrung und ohne zu steile Schraege', () => {
  for (const shape of Object.keys(WIRE_SHAPES)) {
    for (const ctx of [ctx04, ctx08]) {
      const m = buildWireprint({ shape }, ctx);
      const wireStart = m.segments.findIndex(s => s.role === 'Bridge');
      const travels = m.segments.slice(wireStart, -1).filter(s => s.type === 'travel');
      assert.equal(travels.length, 0, `${shape}: Fahrten im Gitter`);
      assert.equal(m.summary.collisions, 0, `${shape}: Kopf`);
      assert.equal(m.summary.steep, 0, `${shape}: steil`);
      assert.ok(m.summary.top > 55, `${shape}: Hoehe ${m.summary.top}`);
      assert.ok(m.segments.every(s => !(s.dwell > 2)));
    }
  }
});

test('Drahtgitter: Schale bekommt Hilfsringe am Fuss Uebergang', () => {
  const m = buildWireprint({ shape: 'schale' }, ctx04);
  assert.ok(m.summary.helpers >= 2);
});

test('Drahtgitter: offene Kontur fuer das Band, geschlossene sonst', () => {
  const band = resolveWireParams({ shape: 'band' }, ctx04);
  assert.equal(shapeContour(band, 10).closed, false);
  const kegel = resolveWireParams({ shape: 'kegel' }, ctx04);
  assert.equal(shapeContour(kegel, 10).closed, true);
});

test('Drahtgitter: zu grosse Lagenhoehe und zu lange Pausen werden abgelehnt', () => {
  assert.throws(() => buildWireprint({ layerHeight: 6 }, ctx04), /Lagenhoehe/);
  assert.throws(() => buildWireprint({ pauseTop: 3 }, ctx04), /Pausen/);
});

test('Kollisionspruefung findet eine steile Abwaertslinie in einen stehenden Pfosten', () => {
  const s = (type, x, y, z) => ({ type, x, y, z });
  const ok = [s('travel', 0, 0, 0), s('extrude', 0, 0, 3), s('extrude', 6, 0, 0)];
  assert.equal(wireCollisions(ok).length, 0);
  const bad = [s('travel', 0, 0, 0), s('extrude', 0, 0, 4), s('travel', 4, 0, 4), s('extrude', 0.5, 0, 0.5)];
  assert.ok(wireCollisions(bad).length > 0);
});

test('Strangleiter: Fluss, Aufquellen und Kringelgrenze aus Messwerten', () => {
  const r = fitLadder([
    { v: 5, state: 'k' }, { v: 6.5, state: 'w' }, { v: 8, state: 'g', d: 0.79 }, { v: 10, state: 'g', d: 0.70 },
    { v: 14, state: 'g', d: 0.60 }, { v: 20, state: 'g', d: 0.50 }, { v: 30, state: 'r' }
  ], 0.8, 4.0);
  assert.ok(Math.abs(r.flow - 0.98) < 0.01, `f ${r.flow}`);
  assert.ok(Math.abs(r.coilSpeed - 7.21) < 0.05);
  assert.ok(r.swell > 1.0 && r.swell < 1.1, `S ${r.swell}`);
  assert.ok(Math.abs(r.lambdaMax - 4.16) < 0.05);
});

test('Pfostenkamm: Erstarrungszeit dort, wo der Hoehenverlust aufhoert', () => {
  const r = fitComb([3.1, 3.6, 4.1, 4.4, 4.45, 4.5, 4.48], [0, 0.25, 0.5, 0.75, 1, 1.5, 2], 4.8);
  assert.ok(r.tFirm >= 0.5 && r.tFirm <= 0.8, `t ${r.tFirm}`);
  assert.ok(Math.abs(r.drop - 0.45) < 0.01, `Vorhalt ${r.drop}`);
  assert.equal(fitAngles([{ deg: 25, ok: true }, { deg: 30, ok: true }, { deg: 35, ok: false }, { deg: 40, ok: true }]), 30);
});

test('Messplatte auswerten ergibt gemessene Drahtgitter Werte', () => {
  const soll = {
    material: 'PLA', nozzle: 0.4, temp: 205,
    ladder: { q: 1.018, speeds: [3, 4.2, 5.9, 8.2, 11.5, 16, 22, 31] },
    comb: { strand: 0.348, rows: [100].map(fan => ({ fan, pauses: [0, 0.25, 0.5, 0.75, 1, 1.5, 2], nominal: 3.77 })) },
    angles: { degrees: [25, 30, 35, 40, 45, 50, 55, 60] }
  };
  const mess = {
    ambient: 28,
    ladder: [{ state: 'k' }, { state: 'k' }, { state: 'w' }, { state: 'g', d: 0.40 }, { state: 'g', d: 0.335 }, { state: 'g', d: 0.285 }, { state: 'g', d: 0.243 }, { state: 'r' }],
    comb: { 100: [3.2, 3.45, 3.55, 3.56, 3.57, 3.56, 3.57] },
    angles: [true, true, true, true, false, false, false, false]
  };
  const fit = fitPlate(soll, mess);
  const W = wireSettings({ material: 'PLA', nozzle: 0.4, fit });
  assert.equal(W.source, 'gemessen');
  assert.equal(W.theta, 35);
  assert.ok(W.pauseTop > 0.2 && W.pauseTop < 0.7, `Pause ${W.pauseTop}`);
  assert.ok(Math.abs(W.fallDown - 0.35) < 0.01, `Vorhalt ${W.fallDown}`);
});

test('Drahtgitter: Pfostenspitze um den Nachzug gegen die folgende Schraege versetzt', () => {
  const tops = dragAlong => {
    const m = buildWireprint({ shape: 'zylinder', dragAlong }, ctx04);
    const z = m.summary.settings.pauseTop;
    return m.segments.filter(s => s.role === 'Bridge' && s.dwell === z).slice(0, 3);
  };
  const a = tops(0), b = tops(0.6);
  for (let i = 0; i < a.length; i++) {
    assert.ok(Math.abs(Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y) - 0.6) < 0.02);
  }
  assert.ok(Math.abs(wireSettings({ material: 'PLA', nozzle: 0.4 }).dragAlong - 0.75 * wireSettings({ material: 'PLA', nozzle: 0.4 }).strand) < 0.01);
});
