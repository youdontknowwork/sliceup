import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './helpers.js';

function files(dir) {
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : (p.endsWith('.js') ? [p] : []);
  });
}

test('src/ ohne Node APIs, nur relative Imports', () => {
  const list = files(join(ROOT, 'src'));
  assert.ok(list.length >= 10);
  for (const f of list) {
    const code = readFileSync(f, 'utf8');
    for (const [, spec] of code.matchAll(/(?:import|export)[^'"]*?from\s+['"]([^'"]+)['"]/g)) {
      assert.ok(spec.startsWith('./') || spec.startsWith('../'), `${f}: Import ${spec}`);
    }
    assert.ok(!/\brequire\s*\(/.test(code), `${f}: require`);
    assert.ok(!/\bprocess\.|\bBuffer\b|__dirname|import\.meta/.test(code), `${f}: Node Objekt`);
  }
});

const FORBIDDEN = new RegExp('[' + String.fromCharCode(0xdf, 0x2013, 0x2014) + ']');

test('Texte ohne scharfes S und ohne Gedankenstriche', () => {
  const list = [...files(join(ROOT, 'src')), ...files(join(ROOT, 'test')), join(ROOT, 'cli.js'), join(ROOT, 'README.md'), join(ROOT, 'package.json')];
  for (const f of list) {
    const text = readFileSync(f, 'utf8');
    assert.ok(!FORBIDDEN.test(text), `${f}: verbotenes Zeichen`);
  }
});
