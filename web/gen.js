import { packSegments } from './pathbuf.js';

const jobKey = job => JSON.stringify([job.nozzle, job.material, job.plate, job.model, job.params, job.options]);

export class Generator {
  constructor() {
    this.seq = 0;
    this.pending = new Map();
    this.mode = 'starting';
    this.busy = null;
    this.queued = null;
    this.lastMs = 0;
    this.done = null;
    this.start();
  }

  start() {
    try {
      const w = new Worker(new URL('./gen-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = e => this.onMessage(e.data);
      w.onerror = e => { e.preventDefault && e.preventDefault(); if (this.mode !== 'worker') this.fallback(); else this.crash(e); };
      this.worker = w;
      clearTimeout(this.readyTimer);
      this.readyTimer = setTimeout(() => { if (this.mode === 'starting') this.fallback(); }, 8000);
    } catch { this.fallback(); }
  }

  fallback() {
    if (this.mode === 'local') return;
    clearTimeout(this.readyTimer);
    try { this.worker && this.worker.terminate(); } catch { }
    this.worker = null;
    this.done = null;
    this.mode = 'local';
    this.local = Promise.all([import('./src/index.js'), import('./filebuild.js')]);
    const q = [...this.pending.values()];
    this.pending.clear();
    this.busy = null;
    for (const p of q) (p.type === 'gen' ? this.genLocal(p.job) : this.fileLocal(p.opts)).then(p.resolve, p.reject);
    if (this.queued) { const q2 = this.queued; this.queued = null; this.genLocal(q2.job).then(q2.resolve, q2.reject); }
  }

  crash(e) {
    for (const p of this.pending.values()) p.reject(new Error((e && e.message) || 'Rechnung abgebrochen'));
    this.pending.clear();
    this.busy = null;
    this.done = null;
    this.mode = 'starting';
    this.start();
    if (this.queued) { const q = this.queued; this.queued = null; this.send(q.job).then(q.resolve, q.reject); }
  }

  onMessage(m) {
    if (m.type === 'ready') {
      this.mode = 'worker';
      clearTimeout(this.readyTimer);
      if (this.busy) this.busy.posted = performance.now();
      for (const p of this.pending.values()) this.worker.postMessage(p.msg);
      return;
    }
    const p = this.pending.get(m.id);
    if (!p) return;
    this.pending.delete(m.id);
    if (p.type === 'gen') {
      if (!m.error && this.busy && this.busy.id === m.id && this.busy.posted != null) this.lastMs = performance.now() - this.busy.posted;
      this.busy = null;
    }
    if (m.error) p.reject(new Error(m.error));
    else if (p.type === 'gen') {
      const out = { res: m.res, pk: m.pk };
      this.done = { key: p.key, profile: p.job.printerProfile, out };
      p.resolve(out);
    } else p.resolve(m.data);
    if (p.type === 'gen' && this.queued) { const q = this.queued; this.queued = null; this.send(q.job).then(q.resolve, q.reject); }
  }

  send(job) {
    const id = ++this.seq;
    const msg = { type: 'gen', id, job };
    return new Promise((resolve, reject) => {
      this.done = null;
      this.pending.set(id, { type: 'gen', job, key: jobKey(job), msg, resolve, reject });
      this.busy = { id, started: performance.now(), posted: this.mode === 'worker' ? performance.now() : null };
      if (this.mode === 'worker') this.worker.postMessage(msg);
    });
  }

  same(job) {
    const d = this.done;
    return d && !this.busy && !this.queued && d.profile === job.printerProfile && d.key === jobKey(job) ? d.out : null;
  }

  run(job) {
    const hit = this.same(job);
    if (hit) return Promise.resolve(hit);
    if (this.mode === 'local') return this.genLocal(job);
    if (!this.busy) return this.send(job);
    if (this.queued) this.queued.reject(Object.assign(new Error('ueberholt'), { cancelled: true }));
    const building = [...this.pending.values()].some(p => p.type === 'file');
    const waited = performance.now() - this.busy.started;
    const soon = this.lastMs > 0 && this.lastMs < 1000 && waited < 2 * this.lastMs + 300;
    if (this.mode === 'worker' && !building && waited > 500 && !soon) {
      const old = this.pending.get(this.busy.id);
      this.pending.delete(this.busy.id);
      if (old) old.reject(Object.assign(new Error('ueberholt'), { cancelled: true }));
      this.busy = null;
      this.done = null;
      try { this.worker.terminate(); } catch { }
      this.mode = 'starting';
      this.start();
      return this.send(job);
    }
    return new Promise((resolve, reject) => { this.queued = { job, resolve, reject }; });
  }

  file(opts) {
    if (this.mode === 'local') return this.fileLocal(opts);
    const id = ++this.seq;
    const msg = { type: 'file', id, opts };
    return new Promise((resolve, reject) => {
      this.pending.set(id, { type: 'file', opts, msg, resolve, reject });
      if (this.mode === 'worker') this.worker.postMessage(msg);
    });
  }

  async genLocal(job) {
    const [core] = await this.local;
    this.done = null;
    const turn = this.localTurn = (this.localTurn || 0) + 1;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0))));
    const r = core.generate(job);
    this.lastLocal = r;
    const out = { res: { ok: r.ok, stats: r.stats, warnings: r.warnings, infos: r.infos, errors: r.errors, modelParams: r.modelParams }, pk: packSegments(r.segments) };
    this.done = turn === this.localTurn ? { key: jobKey(job), profile: job.printerProfile, out } : null;
    return out;
  }

  async fileLocal(opts) {
    const [, fb] = await this.local;
    return fb.makeFile(this.lastLocal, opts);
  }
}
