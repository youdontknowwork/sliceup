import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { allowedOrigin, sniffImage } from '../worker/index.js';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0]);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const EXE = new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0, 4, 0, 0, 0, 0xff, 0xff]);

function env(over = {}) {
  const sent = [];
  return {
    sent,
    REPORT_TO: 'ziel@example.org',
    RL: { limit: async () => ({ success: true }) },
    EMAIL: { send: async m => { sent.push(m); } },
    ASSETS: { fetch: async () => new Response('asset') },
    ...over
  };
}

async function post(fd, { origin = 'https://sliceup.xyz', headers = {} } = {}) {
  const r = new Request('https://sliceup.xyz/api/report', { method: 'POST', body: fd });
  const buf = new Uint8Array(await r.arrayBuffer());
  const h = { 'content-type': r.headers.get('content-type'), 'content-length': String(buf.length), ...headers };
  if (origin != null) h.origin = origin;
  for (const k of Object.keys(h)) if (h[k] == null) delete h[k];
  return new Request('https://sliceup.xyz/api/report', { method: 'POST', body: buf, headers: h });
}

function form(photos = [], text = 'Wand wird flach', reply = '') {
  const fd = new FormData();
  fd.append('subject', 'Test\r\nBcc: x@example.org');
  fd.append('body', text);
  fd.append('reply', reply);
  for (const [bytes, type, name] of photos) fd.append('photo', new Blob([bytes], { type }), name);
  return fd;
}

test('Worker: Herkunft muss erlaubt sein', () => {
  assert.equal(allowedOrigin('https://sliceup.xyz'), true);
  assert.equal(allowedOrigin('https://www.sliceup.xyz'), true);
  assert.equal(allowedOrigin('https://sliceup.youdontknow.work'), true);
  assert.equal(allowedOrigin('null'), false);
  assert.equal(allowedOrigin(null), false);
  assert.equal(allowedOrigin('http://sliceup.xyz'), false);
  assert.equal(allowedOrigin('https://sliceup.xyz.evil.example'), false);
});

test('Worker: ohne Origin, mit Origin null oder fremd abgelehnt', async () => {
  const e = env();
  assert.equal((await worker.fetch(await post(form(), { origin: null }), e)).status, 403);
  assert.equal((await worker.fetch(await post(form(), { origin: 'null' }), e)).status, 403);
  assert.equal((await worker.fetch(await post(form(), { origin: 'https://example.org' }), e)).status, 403);
  assert.equal(e.sent.length, 0);
});

test('Worker: ohne Content-Length oder zu gross abgelehnt', async () => {
  const e = env();
  assert.equal((await worker.fetch(await post(form(), { headers: { 'content-length': null } }), e)).status, 411);
  assert.equal((await worker.fetch(await post(form(), { headers: { 'content-length': String(50 * 1024 * 1024) } }), e)).status, 413);
  const big = new Uint8Array(13 * 1024 * 1024);
  const stream = new ReadableStream({ start(c) { c.enqueue(big); c.close(); } });
  const r = new Request('https://sliceup.xyz/api/report', { method: 'POST', body: stream, duplex: 'half', headers: { origin: 'https://sliceup.xyz', 'content-length': '100', 'content-type': 'multipart/form-data; boundary=x' } });
  assert.equal((await worker.fetch(r, e)).status, 413);
  assert.equal(e.sent.length, 0);
});

test('Worker: ohne Rate Limit Bindung kein Versand', async () => {
  const e = env({ RL: undefined });
  assert.equal((await worker.fetch(await post(form()), e)).status, 503);
  assert.equal(e.sent.length, 0);
});

test('Worker: nur echte Bilder, Typ aus den Bytes', async () => {
  assert.equal(sniffImage(JPEG).ext, 'jpg');
  assert.equal(sniffImage(SVG), null);
  assert.equal(sniffImage(EXE), null);
  const e = env();
  const res = await worker.fetch(await post(form([[JPEG, 'image/png', 'a.png'], [SVG, 'image/jpeg', 'b.jpg'], [EXE, 'image/png', 'c.png']])), e);
  assert.equal(res.status, 200);
  const m = e.sent[0];
  assert.equal(m.attachments.length, 1);
  assert.equal(m.attachments[0].type, 'image/jpeg');
  assert.equal(m.attachments[0].filename, 'foto_1.jpg');
  assert.match(m.text, /2 Datei\(en\) abgelehnt/);
  assert.equal(m.subject, '[sliceup Meldung] Test Bcc: x@example.org');
  assert.equal(m.to, 'ziel@example.org');
});

test('Worker: Antwortadresse nur im Text, kein Reply-To', async () => {
  const e = env();
  await worker.fetch(await post(form([], 'x', 'jemand@example.org')), e);
  assert.equal(e.sent[0].replyTo, undefined);
  assert.match(e.sent[0].text, /nicht bestaetigt: jemand@example\.org/);
});

test('Worker: Fehler beim Versand ohne Details', async () => {
  const e = env({ EMAIL: { send: async () => { const x = new Error('secret'); x.code = 'E_SENDER_NOT_VERIFIED'; throw x; } } });
  const orig = console.log;
  console.log = () => {};
  try {
    const res = await worker.fetch(await post(form()), e);
    assert.equal(res.status, 502);
    assert.deepEqual(await res.json(), { error: 'send' });
  } finally { console.log = orig; }
});

test('Worker: andere Pfade gehen an die statischen Dateien', async () => {
  const res = await worker.fetch(new Request('https://sliceup.xyz/'), env());
  assert.equal(await res.text(), 'asset');
});
