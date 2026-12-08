const SENDER = { email: 'prints@sliceup.xyz', name: 'sliceup' };
const MAX_PHOTOS = 3;
const MAX_PHOTO = 4 * 1024 * 1024;
const MAX_TEXT = 20000;
const MAX_BODY = MAX_PHOTOS * MAX_PHOTO + 100000;
const HOSTS = ['sliceup.xyz', 'www.sliceup.xyz', 'sliceup.youdontknow.work'];
const MAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
const TYPES = [
  { type: 'image/jpeg', ext: 'jpg', test: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { type: 'image/png', ext: 'png', test: b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a },
  { type: 'image/webp', ext: 'webp', test: b => String.fromCharCode(...b.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...b.subarray(8, 12)) === 'WEBP' }
];

const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export function allowedOrigin(origin) {
  if (!origin || !URL.canParse(origin)) return false;
  const u = new URL(origin);
  return u.protocol === 'https:' && HOSTS.includes(u.hostname);
}

async function readLimited(request, limit) {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); return null; }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.byteLength; }
  return out;
}

export function sniffImage(bytes) {
  if (bytes.length < 12) return null;
  return TYPES.find(t => t.test(bytes)) || null;
}

export async function report(request, env) {
  if (request.method !== 'POST') return json(405, { error: 'method' });
  if (!allowedOrigin(request.headers.get('origin'))) return json(403, { error: 'origin' });
  const length = request.headers.get('content-length');
  if (length == null || !/^\d+$/.test(length)) return json(411, { error: 'length' });
  if (Number(length) > MAX_BODY) return json(413, { error: 'size' });
  if (!env.RL || !env.EMAIL || !env.REPORT_TO) return json(503, { error: 'config' });
  const { success } = await env.RL.limit({ key: request.headers.get('cf-connecting-ip') || 'x' });
  if (!success) return json(429, { error: 'rate' });
  const raw = await readLimited(request, MAX_BODY);
  if (!raw) return json(413, { error: 'size' });
  let form;
  try {
    form = await new Response(raw, { headers: { 'content-type': request.headers.get('content-type') || '' } }).formData();
  } catch { return json(400, { error: 'form' }); }
  const body = String(form.get('body') || '').slice(0, MAX_TEXT);
  const subject = String(form.get('subject') || 'sliceup').replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 180);
  const reply = String(form.get('reply') || '').trim();
  const files = form.getAll('photo').filter(f => typeof f === 'object' && f.size > 0 && f.size <= MAX_PHOTO).slice(0, MAX_PHOTOS);
  const attachments = [];
  let rejected = 0;
  for (const f of files) {
    const content = new Uint8Array(await f.arrayBuffer());
    const kind = sniffImage(content);
    if (!kind) { rejected++; continue; }
    attachments.push({ content: content.buffer, filename: `foto_${attachments.length + 1}.${kind.ext}`, type: kind.type, disposition: 'attachment' });
  }
  if (!body.trim() && !attachments.length) return json(400, { error: 'empty' });
  const replyOk = reply && reply.length < 200 && MAIL_RE.test(reply);
  const msg = {
    to: env.REPORT_TO,
    from: SENDER,
    subject: `[sliceup Meldung] ${subject}`,
    text: `${body}\n\n${replyOk ? `Antwortadresse laut Formular, nicht bestaetigt: ${reply}` : 'Keine Antwortadresse angegeben.'}\n${attachments.length} Foto(s) angehaengt.${rejected ? ` ${rejected} Datei(en) abgelehnt, kein JPEG, PNG oder WebP.` : ''}`,
    attachments
  };
  try {
    await env.EMAIL.send(msg);
  } catch (e) {
    console.log('send failed', e && e.code, e && e.message);
    return json(502, { error: 'send' });
  }
  return json(200, { ok: true });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/report') return report(request, env);
    return env.ASSETS.fetch(request);
  }
};
