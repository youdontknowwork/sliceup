import { generate } from './src/index.js';
import { packSegments, packTransfer } from './pathbuf.js';
import { makeFile } from './filebuild.js';

let last = null;

self.onmessage = async e => {
  const m = e.data;
  try {
    if (m.type === 'gen') {
      last = null;
      const r = generate(m.job);
      last = r;
      const pk = packSegments(r.segments);
      const res = { ok: r.ok, stats: r.stats, warnings: r.warnings, infos: r.infos, errors: r.errors, modelParams: r.modelParams };
      self.postMessage({ type: 'gen', id: m.id, res, pk }, packTransfer(pk));
    } else if (m.type === 'file') {
      const data = await makeFile(last, m.opts);
      self.postMessage({ type: 'file', id: m.id, data }, [data.buffer]);
    }
  } catch (err) {
    self.postMessage({ type: m.type, id: m.id, error: (err && err.message) || String(err) });
  }
};

self.postMessage({ type: 'ready' });
