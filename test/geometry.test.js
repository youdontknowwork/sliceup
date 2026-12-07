import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PathBuilder, spiral, rect, circle, volume, stadium, SECTION_MODELS, sectionModel, validateSection, hasLayerHeight,
  normalizeRetract, SEGMENT_DEFAULTS, POINT_INFO_KEYS
} from '../src/geometry.js';

test('PathBuilder: Werte pro Segment, unbekannte Felder werden abgelehnt', () => {
  const b = new PathBuilder();
  assert.throws(() => b.extrudeTo(1, 1, 1), /travelTo/);
  b.set({ section: rect(0.4, 0.2), speed: 10, fan: 0, layer: 1, role: 'Bottom surface' });
  b.travelTo(0, 0, 0.2);
  b.extrudeTo(10, 0, 0.2);
  b.extrudeTo(10, 10, 0.2, { flowRate: 2, temp: 215, fan: 50, layer: 2, dwell: 1, comment: 'x' });
  b.extrudeTo(0, 10, 0.2);
  const s = b.segments();
  assert.equal(s.length, 4);
  assert.equal(s[0].type, 'travel');
  assert.equal(s[0].speed, null, 'Fahrten erben kein Drucktempo');
  assert.equal(s[1].speed, 10);
  assert.equal(s[2].speed, null, 'flowRate ersetzt speed');
  assert.equal(s[2].flowRate, 2);
  assert.equal(s[2].temp, 215);
  assert.equal(s[3].speed, 10, 'Einzelwerte gelten nur fuer ein Segment');
  assert.equal(s[3].fan, 0);
  assert.equal(s[3].layer, 1);
  assert.throws(() => b.extrudeTo(1, 1, 1, { colour: 'rot' }), /Unbekanntes Segmentfeld/);
  assert.throws(() => b.set({ nozzle: 1 }), /Unbekannter Standardwert/);
});

test('PathBuilder: Querschnitte pro Segment und stehende Extrusion', () => {
  const b = new PathBuilder({ start: { x: 5, y: 5, z: 1 } });
  b.extrudeTo(5, 5, 2, { section: circle(1.0), speed: 0.2 });
  b.stationary(2, { flowRate: 1, preview: { w: 1, h: 1 } });
  b.extrudeTo(6, 5, 2, { section: volume(0.3), speed: 1 });
  const s = b.segments();
  assert.equal(s[0].section.model, 'circle');
  assert.equal(s[1].type, 'stationary');
  assert.equal(s[1].section.volume, 2);
  assert.equal(s[1].section.w, 1);
  assert.equal(s[2].section.model, 'volume');
});

test('spiral: Punkte, Radius und Z als Funktion', () => {
  const pts = spiral({ cx: 0, cy: 0, startAngle: -90, turns: 2, pointsPerTurn: 4, radius: t => 1 + t, z: t => 10 * t });
  assert.equal(pts.length, 9);
  assert.ok(Math.abs(pts[0].x) < 1e-12 && Math.abs(pts[0].y + 1) < 1e-12, 'Start bei -90 Grad');
  assert.equal(pts[8].z, 10);
  assert.equal(pts[4].turnIndex, 1);
  const part = spiral({ cx: 0, cy: 0, turns: 1, segments: 8, radius: 1, z: 0, from: 1, to: 7 });
  assert.equal(part.length, 7);
  const cw = spiral({ cx: 0, cy: 0, turns: 1, segments: 4, radius: 1, z: 0, direction: -1 });
  assert.ok(cw[1].y < 0, 'mit dem Uhrzeigersinn');
});

test('extrudePoints nimmt spiral() direkt, Zusatzwerte werden uebergangen (C8)', () => {
  const pts = spiral({ cx: 50, cy: 50, turns: 1, segments: 8, radius: 5, z: 0.2 });
  assert.ok(['t', 'k', 'turnIndex', 'r'].every(k => k in pts[0]));
  const b = new PathBuilder();
  b.set({ section: rect(0.4, 0.2), speed: 10 });
  b.travelTo(pts[0].x, pts[0].y, 0.2);
  b.extrudePoints(pts.slice(1));
  const s = b.segments();
  assert.equal(s.length, 9);
  assert.ok(s.every(x => !('t' in x) && !('turnIndex' in x) && !('r' in x)));
  b.extrudePoints([{ x: 1, y: 1, z: 0.2, fan: 50 }]);
  assert.equal(b.segments()[9].fan, 50);
  assert.throws(() => b.extrudePoints([{ x: 1, y: 1, z: 0.2, farbe: 'rot' }]), /Unbekanntes Segmentfeld: farbe/);
});

test('spiral: Z Funktion bekommt den Radius (C8, Baustein B3)', () => {
  const seen = [];
  const pts = spiral({ cx: 0, cy: 0, turns: 1, segments: 4, radius: t => 2 + t, z: (t, info) => { seen.push(info.r); return info.r / 10; } });
  assert.deepEqual(seen, [2, 2.25, 2.5, 2.75, 3]);
  assert.equal(pts[4].z, 0.3);
  assert.equal(pts[4].r, 3);
});

test('Querschnittstabelle: jedes Modell vollstaendig, Hilfen passen zur Tabelle (C6)', () => {
  assert.deepEqual(Object.keys(SECTION_MODELS).sort(), ['circle', 'rect', 'stadium', 'volume']);
  for (const [name, m] of Object.entries(SECTION_MODELS)) {
    assert.ok(Array.isArray(m.fields) && m.fields.length, name);
    assert.equal(typeof m.preview, 'function', name);
    assert.equal(typeof m.layerHeight, 'boolean', name);
    assert.ok(m.area === null || typeof m.area === 'function', name);
    assert.ok(Object.isFrozen(m), `${name} eingefroren`);
  }
  for (const s of [stadium(0.42, 0.2), rect(0.4, 0.2), circle(1.2), volume(0.5)]) {
    assert.equal(validateSection(s), null, s.model);
    assert.equal(sectionModel(s), SECTION_MODELS[s.model]);
  }
  assert.equal(hasLayerHeight(rect(0.4, 0.2)), true);
  assert.equal(hasLayerHeight(stadium(0.4, 0.2)), true);
  assert.equal(hasLayerHeight(circle(1.2)), false);
  assert.equal(hasLayerHeight(volume(1, { w: 1, h: 1 })), false);
  assert.equal(hasLayerHeight(null), false);
  assert.match(validateSection({ model: 'rect', w: 0.4, h: 0 }), /h muss eine Zahl > 0/);
  assert.match(validateSection({ model: 'dreieck' }), /unbekanntes Querschnittsmodell/);
  assert.throws(() => sectionModel({ model: 'dreieck' }), /erlaubt: stadium, rect, circle, volume/);
});

test('normalizeRetract: streng und vollstaendig (C5)', () => {
  assert.equal(normalizeRetract(null), null);
  assert.equal(normalizeRetract(undefined), null);
  assert.equal(normalizeRetract(false), false);
  assert.equal(normalizeRetract({ len: 0 }), false);
  assert.deepEqual(normalizeRetract({ len: 0.8 }), { len: 0.8, speedF: 1800, deSpeedF: 1800, hop: 0 });
  assert.deepEqual(normalizeRetract({ len: 0.8, speed: 40, hop: 0.4 }), { len: 0.8, speedF: 2400, deSpeedF: 2400, hop: 0.4 });
  assert.deepEqual(normalizeRetract({ len: 0.8, speedF: 1800, deSpeedF: 1200, hop: 0.4 }), { len: 0.8, speedF: 1800, deSpeedF: 1200, hop: 0.4 });
  for (const bad of [{}, { len: -1 }, { len: 'viel' }, { len: 1, laenge: 1 }, { len: 1, speed: 0 }, { len: 1, deSpeed: -5 }, { len: 1, hop: -1 }, { len: NaN }, true, 3, [1]]) {
    assert.throws(() => normalizeRetract(bad), /retract/, JSON.stringify(bad));
  }
  assert.ok(Object.isFrozen(SEGMENT_DEFAULTS));
  assert.equal(SEGMENT_DEFAULTS.layer, 1);
  assert.equal(SEGMENT_DEFAULTS.extruder, 0);
  assert.ok(POINT_INFO_KEYS.has('r'));
});
