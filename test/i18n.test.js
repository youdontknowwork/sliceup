import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, loadProfile } from './helpers.js';
import { generate } from '../src/index.js';
import { checkPath, checkOps, checkLayerTimes } from '../src/safety.js';
import { tr, tk, tMsg, getLang, setLang, onLang, EN_TEXT, MSG_PATTERNS } from '../web/i18n.js';

const WEB = join(ROOT, 'web');
const GERMAN = /\b(ist|der|die|das|und|oder|nicht|fuer|ueber|unter|ausserhalb|Duese|Schicht|Schichten|Bauraums|hoechstens|Grad|Reihe|Wand|Loch|Boden|Fuss|Strang|Fahrt|Vorlage|kuerzer|Luefter)\b/;

function keysInCode() {
  const out = [];
  for (const f of readdirSync(WEB).filter(n => n.endsWith('.js') && n !== 'i18n.js')) {
    const code = readFileSync(join(WEB, f), 'utf8');
    for (const m of code.matchAll(/\b(?:tr|tk)\(\s*'((?:[^'\\]|\\.)*)'/g)) out.push([f, m[1]]);
  }
  return out;
}

function keysInHtml() {
  const html = readFileSync(join(WEB, 'index.html'), 'utf8');
  return [...html.matchAll(/data-i18n(?:-title|-aria)?="([^"]*)"/g)].map(m => ['index.html', m[1]]);
}

function withEnglish(fn) {
  const was = getLang();
  setLang('en', { save: false });
  try { return fn(); } finally { setLang(was, { save: false }); }
}

test('jeder Text im Code hat einen englischen Eintrag', () => {
  const keys = keysInCode();
  assert.ok(keys.length > 250, `nur ${keys.length} Texte gefunden`);
  for (const [f, k] of keys) assert.ok(Object.hasOwn(EN_TEXT, k), `${f}: kein Englisch fuer "${k}"`);
});

test('jedes data-i18n in index.html hat einen englischen Eintrag', () => {
  const keys = keysInHtml();
  assert.ok(keys.length > 30, `nur ${keys.length} Stellen gefunden`);
  for (const [f, k] of keys) assert.ok(Object.hasOwn(EN_TEXT, k), `${f}: kein Englisch fuer "${k}"`);
});

test('Platzhalter stimmen in beiden Sprachen ueberein', () => {
  const names = s => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(',');
  for (const [de, en] of Object.entries(EN_TEXT)) {
    assert.equal(names(en), names(de), `Platzhalter in "${de}"`);
    assert.ok(en.trim().length > 0, `leer: "${de}"`);
    assert.equal(/^\s/.test(en), /^\s/.test(de), `Leerzeichen vorn: "${de}"`);
  }
});

test('tr gibt Deutsch als Quelle und Englisch aus dem Woerterbuch', () => {
  const was = getLang();
  setLang('de', { save: false });
  assert.equal(tr('Speichern'), 'Speichern');
  assert.equal(tr('Bahn|hud'), 'Bahn');
  assert.equal(tr('{a} von {b}', { a: 3, b: 9 }), '3 von 9');
  assert.equal(tr('gibt es nicht'), 'gibt es nicht');
  assert.equal(tk('Form'), 'Form');
  let seen = null;
  const off = onLang(v => { seen = v; });
  setLang('en', { save: false });
  assert.equal(seen, 'en');
  assert.equal(tr('Speichern'), 'Save');
  assert.equal(tr('Bahn|hud'), 'Path');
  assert.equal(tr('Bahn'), 'Toolpath');
  assert.equal(tr('{a} von {b}', { a: 3, b: 9 }), '3 of 9');
  assert.equal(tr('gibt es nicht'), 'gibt es nicht');
  off();
  setLang(was, { save: false });
  assert.equal(tMsg('Die Bahn enthaelt keine Extrusion'), was === 'en' ? 'The toolpath contains no extrusion' : 'Die Bahn enthaelt keine Extrusion');
});

function coreMessages() {
  const list = [];
  const bv = { x: 256, y: 256, z: 256 };
  const seg = (o = {}) => ({ index: 7, type: 'extrude', x: 10, y: 10, z: 0.2, e: 0.1, feed: 600, time: 1, layer: 1, speed: 10, flowRate: 2, from: { x: 0, y: 10, z: 0.2 }, section: {}, ...o });
  const ctx = { buildVolume: bv, maxFlow: 8, layerHeightRef: 0.2, nozzle: 0.4, testMode: false, materialRange: [190, 240], totalSec: 4000 };
  list.push(...checkPath([
    seg({ x: NaN }), seg({ layer: 0 }), seg({ x: 300 }), seg({ z: 0.01, from: { x: 0, y: 10, z: 0.01 } }), seg({ flowRate: 20 }),
    seg({ speed: 0.01 }), seg({ e: 0 }), seg({ temp: 400 }), seg({ temp: 250 }), seg({ fan: 140 }),
    seg({ type: 'stationary', volume: 9 }), seg({ section: { model: 'layer', h: 0.2, w: 3 } })
  ], ctx).map(m => m.message));
  list.push(...checkPath([], ctx).map(m => m.message));
  list.push(...checkOps([{ op: 'move', kind: 'travel', axes: { X: 400 } }, { op: 'move', kind: 'hop', axes: { Z: 300 } }], { buildVolume: bv }).map(m => m.message));
  list.push(...checkLayerTimes([{ op: 'layer', n: 1, h: 0.2 }, { op: 'move', time: 1 }], { count: 1 }).map(m => m.message));
  const profile = loadProfile('A1MINI');
  const run = (model, params) => {
    try {
      const r = generate({ printerProfile: profile, nozzle: 0.4, material: 'PLA', plate: 'textured', model, params, options: { testMode: false, lazyGcode: true } });
      list.push(...r.errors.map(m => m.message), ...r.warnings.map(m => m.message));
    } catch (e) { list.push(e.message); }
  };
  run('spiral-vase', { diameter: 40, height: 30, floor: 'lamp', holeDiameter: 80 });
  run('spiral-vase', { diameter: 60, height: 30, profile: [[0.3, 0], [1, 1]], shapeLimit: 89 });
  run('spiral-vase', { diameter: 60, height: 30, mode: 'vortex', vortexRadius: 3, vortexPitch: 4 });
  run('lace-vase', { diameter: 60, height: 30, rowHeight: 3 });
  run('lace-vase', { diameter: 60, height: 30, strand: 0.9 });
  run('lace-vase', { diameter: 6, height: 30 });
  run('spiral-vase', { diameter: 60, height: 30, material: 'XYZ', nonsense: 1 });
  try { generate({ printerProfile: profile, nozzle: 1.2, material: 'PLA', model: 'spiral-vase', params: {} }); } catch (e) { list.push(e.message); }
  try { generate({ printerProfile: profile, nozzle: 0.4, material: 'NYLON', model: 'spiral-vase', params: {} }); } catch (e) { list.push(e.message); }
  return [...new Set(list)];
}

test('tMsg uebersetzt die Kernmeldungen', () => {
  const list = coreMessages();
  assert.ok(list.length >= 20, `nur ${list.length} Meldungen erzeugt`);
  assert.ok(MSG_PATTERNS >= 60);
  withEnglish(() => {
    for (const de of list) {
      const en = tMsg(de);
      assert.notEqual(en, de, `nicht uebersetzt: ${de}`);
      assert.ok(!GERMAN.test(en), `noch deutsch: ${en}  (aus: ${de})`);
    }
  });
  for (const de of list) assert.equal(tMsg(de), getLang() === 'en' ? tMsg(de) : de);
});

test('unbekannte Meldung bleibt wie sie ist', () => {
  withEnglish(() => {
    assert.equal(tMsg('Ganz neue Meldung ohne Muster 12'), 'Ganz neue Meldung ohne Muster 12');
  });
});

test('deutsche Kernmeldungen werden mit Umlauten angezeigt', () => {
  const was = getLang();
  setLang('de', { save: false });
  try {
    assert.equal(tMsg('Duesentemperatur 400 ausserhalb 150 bis 300'), 'Düsentemperatur 400 ausserhalb 150 bis 300');
    assert.equal(tMsg('Luefter 120 ausserhalb 0 bis 100'), 'Lüfter 120 ausserhalb 0 bis 100');
  } finally { setLang(was, { save: false }); }
});
