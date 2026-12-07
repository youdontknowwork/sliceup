const SENDER = { email: 'prints@sliceup.xyz', name: 'sliceup' };
const MAX_PHOTOS = 3;
const MAX_PHOTO = 4 * 1024 * 1024;
const MAX_TEXT = 20000;
const HOSTS = ['sliceup.xyz', 'sliceup.yvokaufmann.workers.dev'];
const MAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

async function report(request, env) {
  if (request.method !== 'POST') return json(405, { error: 'method' });
  const origin = request.headers.get('origin');
  if (origin && !HOSTS.includes(new URL(origin).hostname)) return json(403, { error: 'origin' });
  if (Number(request.headers.get('content-length') || 0) > MAX_PHOTOS * MAX_PHOTO + 100000) return json(413, { error: 'size' });
  if (env.RL) {
    const { success } = await env.RL.limit({ key: request.headers.get('cf-connecting-ip') || 'x' });
    if (!success) return json(429, { error: 'rate' });
  }
  if (!env.REPORT_TO) return json(503, { error: 'config' });
  let form;
  try { form = await request.formData(); } catch { return json(400, { error: 'form' }); }
  const body = String(form.get('body') || '').slice(0, MAX_TEXT);
  const subject = String(form.get('subject') || 'sliceup').replace(/[\r\n]+/g, ' ').slice(0, 180);
  const reply = String(form.get('reply') || '').trim();
  const photos = form.getAll('photo').filter(f => typeof f === 'object' && f.size > 0 && f.size <= MAX_PHOTO && /^image\//.test(f.type)).slice(0, MAX_PHOTOS);
  if (!body.trim() && !photos.length) return json(400, { error: 'empty' });
  const attachments = await Promise.all(photos.map(async (f, i) => ({
    content: await f.arrayBuffer(),
    filename: `foto_${i + 1}.${f.type === 'image/png' ? 'png' : 'jpg'}`,
    type: f.type,
    disposition: 'attachment'
  })));
  const msg = {
    to: env.REPORT_TO,
    from: SENDER,
    subject: `[sliceup Meldung] ${subject}`,
    text: `${body}\n\n${reply && MAIL_RE.test(reply) ? `Antwort an: ${reply}` : 'Keine Antwortadresse angegeben.'}\n${photos.length} Foto(s) angehaengt.`,
    attachments
  };
  if (reply && MAIL_RE.test(reply) && reply.length < 200) msg.replyTo = reply;
  try {
    await env.EMAIL.send(msg);
  } catch (e) {
    console.log('send failed', e && e.code, e && e.message);
    return json(502, { error: (e && e.code) || 'send' });
  }
  return json(200, { ok: true });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === 'www.sliceup.xyz') {
      url.hostname = 'sliceup.xyz';
      return Response.redirect(url.toString(), 301);
    }
    if (url.pathname === '/api/report') return report(request, env);
    return env.ASSETS.fetch(request);
  }
};
