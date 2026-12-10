import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ROLE_IDS } from './pathbuf.js';

const ROLE_COLORS = {
  'Outer wall': 0x2f6fe0,
  'Inner wall': 0x7fb0f0,
  'Bottom surface': 0x8a6cf0,
  'Top surface': 0xe0565b,
  'Support': 0x3fb6a8,
  'Bridge': 0xf09a3e,
  'Overhang wall': 0xe2705a,
  'Brim': 0x9aa3ad,
  'Skirt': 0x9aa3ad,
  'Internal solid infill': 0x8a6cf0
};
const OTHER = 0xc8ccd2;
const ROLE_RGB = [OTHER, ...ROLE_IDS.map(r => ROLE_COLORS[r] ?? OTHER)].map(h => new THREE.Color(h));

export const COLOR_MODES = ['Filament', 'Rolle', 'Volumenstrom', 'Tempo', 'Luefter', 'Kalibrierfeld'];

const ZONE_HUES = [0.08, 0.58, 0.33, 0.85, 0.15, 0.5, 0.95, 0.7];

function ramp(t) {
  const stops = [[0.16, 0.36, 0.85], [0.18, 0.72, 0.68], [0.95, 0.78, 0.25], [0.88, 0.27, 0.25]];
  const x = Math.min(1, Math.max(0, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x)), f = x - i;
  return stops[i].map((a, k) => a + (stops[i + 1][k] - a) * f);
}

const MERGE_FROM = 200000;
const MERGE_TOL = 0.03;
const MERGE_LEN = 3;
const MERGE_MAX = 16;

function offChord(E, i, j, ax, ay, az, bx, by, bz) {
  const cx = bx - ax, cy = by - ay, cz = bz - az, cc = cx * cx + cy * cy + cz * cz;
  if (cc < 1e-12) return true;
  for (let k = i; k < j; k++) {
    const o = k * 8 + 3, px = E[o] - ax, py = E[o + 1] - ay, pz = E[o + 2] - az;
    const t = (px * cx + py * cy + pz * cz) / cc;
    if (t <= 0 || t >= 1) return true;
    if (Math.hypot(px - t * cx, py - t * cy, pz - t * cz) > MERGE_TOL) return true;
  }
  return false;
}

function displayRuns(pk) {
  const ne = pk.ne, E = pk.ext, L = pk.layer, R = pk.role;
  const first = new Uint32Array(ne), last = new Uint32Array(ne);
  if (ne <= MERGE_FROM) {
    for (let i = 0; i < ne; i++) { first[i] = i; last[i] = i; }
    return { n: ne, first, last };
  }
  let n = 0;
  for (let i = 0; i < ne;) {
    const o = i * 8, ax = E[o], ay = E[o + 1], az = E[o + 2], w = E[o + 6], h = E[o + 7];
    let j = i;
    while (j + 1 < ne && j + 1 - i < MERGE_MAX) {
      const q = (j + 1) * 8, p = j * 8;
      if (L[j + 1] !== L[i] || R[j + 1] !== R[i] || E[q + 6] !== w || E[q + 7] !== h) break;
      if (Math.abs(E[q] - E[p + 3]) > 1e-3 || Math.abs(E[q + 1] - E[p + 4]) > 1e-3 || Math.abs(E[q + 2] - E[p + 5]) > 1e-3) break;
      const bx = E[q + 3], by = E[q + 4], bz = E[q + 5];
      if (Math.hypot(bx - ax, by - ay, bz - az) > MERGE_LEN) break;
      if (offChord(E, i, j + 1, ax, ay, az, bx, by, bz)) break;
      j++;
    }
    first[n] = i; last[n] = j; n++;
    i = j + 1;
  }
  return { n, first: first.subarray(0, n), last: last.subarray(0, n) };
}

export class PathViewer {
  constructor(host) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    host.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 5000);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x445066, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 1.7);
    sun.position.set(0.6, -0.8, 1.2);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0xbcd4ff, 0.6);
    rim.position.set(-0.8, 0.9, 0.4);
    this.scene.add(rim);
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.bedGroup = new THREE.Group();
    this.scene.add(this.bedGroup);
    this.colorMode = 'Filament';
    this.filament = new THREE.Color(0x4f8cf0);
    this.showTravel = false;
    this.view = 'bahn';
    this.listeners = new Set();
    this.raf = 0;
    this.request = () => { if (!this.raf) this.raf = requestAnimationFrame(() => this.tick()); };
    this.controls.addEventListener('change', this.request);
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
  }

  tick() {
    this.raf = 0;
    const moved = this.controls.update();
    for (const f of this.listeners) f();
    this.renderer.render(this.scene, this.camera);
    if (moved) this.request();
  }

  crossfade(ms = 320) {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const src = this.renderer.domElement;
    if (!src.width || !src.height) return;
    this.controls.update();
    for (const f of this.listeners) f();
    this.renderer.render(this.scene, this.camera);
    let o = this.fadeCanvas;
    if (!o) {
      o = this.fadeCanvas = document.createElement('canvas');
      o.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
      this.host.appendChild(o);
    }
    if (o.width !== src.width || o.height !== src.height) { o.width = src.width; o.height = src.height; }
    const ctx = o.getContext('2d');
    ctx.clearRect(0, 0, o.width, o.height);
    ctx.drawImage(src, 0, 0);
    if (this.fadeAnim) this.fadeAnim.cancel();
    o.style.display = 'block';
    const a = this.fadeAnim = o.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' });
    a.pause();
    a.onfinish = () => { o.style.display = 'none'; };
    requestAnimationFrame(() => requestAnimationFrame(() => { if (a.playState === 'paused') a.play(); }));
  }

  onFrame(f) { this.listeners.add(f); return () => this.listeners.delete(f); }

  resize() {
    const w = this.host.clientWidth || 300, h = this.host.clientHeight || 300;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.request();
  }

  setBed(size, gridColor, plateColor = 0x2a2f37) {
    for (const o of this.bedGroup.children) { o.geometry.dispose(); o.material.dispose(); }
    this.bedGroup.clear();
    const { x, y } = size;
    const x0 = Math.min(0, size.minX || 0), y0 = Math.min(0, size.minY || 0);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(x - x0, y - y0), new THREE.MeshBasicMaterial({ color: plateColor }));
    plate.position.set((x0 + x) / 2, (y0 + y) / 2, -0.02);
    this.bedGroup.add(plate);
    const pts = [];
    for (let i = Math.ceil(x0 / 10) * 10; i <= x; i += 10) pts.push(i, y0, 0, i, y, 0);
    for (let j = Math.ceil(y0 / 10) * 10; j <= y; j += 10) pts.push(x0, j, 0, x, j, 0);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.bedGroup.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: gridColor, transparent: true, opacity: 0.28 })));
    const eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.Float32BufferAttribute([x0, y0, 0.01, x, y0, 0.01, x, y, 0.01, x0, y, 0.01], 3));
    this.bedGroup.add(new THREE.LineLoop(eg, new THREE.LineBasicMaterial({ color: gridColor, transparent: true, opacity: 0.85 })));
    this.bedSize = size;
    this.request();
  }

  setPacked(pk, { keepView = false } = {}) {
    if (this.pk && this.view === 'bahn' && this.group.visible !== false) this.crossfade(380);
    this.pk = pk;
    this.group.clear();
    if (this.mesh) { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose(); }
    if (this.travel) { this.travel.geometry.dispose(); this.travel.material.dispose(); }
    const runs = this.runs = displayRuns(pk);
    const n = runs.n, F = runs.first, LA = runs.last;
    const radial = n > 400000 ? 4 : n > 150000 ? 6 : n > 60000 ? 8 : 10;
    const geo = new THREE.CylinderGeometry(0.5, 0.5, 1, radial, 1, false);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.0 });
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
    const M = mesh.instanceMatrix.array;
    const E = pk.ext;
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      const o = F[i] * 8, o2 = LA[i] * 8;
      const ax = E[o], ay = E[o + 1], az = E[o + 2], bx = E[o2 + 3], by = E[o2 + 4], bz = E[o2 + 5], w = E[o + 6], h = E[o + 7];
      let dx = bx - ax, dy = by - ay, dz = bz - az;
      let len = Math.hypot(dx, dy, dz);
      if (len < 1e-6) { dx = 0; dy = 0; dz = 1; len = 0.05; } else { dx /= len; dy /= len; dz /= len; }
      let sx = dy, sy = -dx, sl = Math.hypot(sx, sy);
      if (sl < 1e-4) { sx = 1; sy = 0; sl = 1; }
      sx /= sl; sy /= sl;
      const nx = sy * dz, ny = -sx * dz, nz = sx * dy - sy * dx;
      const hh = Math.abs(dz) > 0.9 ? w : h;
      const L = len + Math.min(w, hh) * 0.5;
      const m = i * 16;
      M[m] = sx * w; M[m + 1] = sy * w; M[m + 2] = 0; M[m + 3] = 0;
      M[m + 4] = dx * L; M[m + 5] = dy * L; M[m + 6] = dz * L; M[m + 7] = 0;
      M[m + 8] = nx * hh; M[m + 9] = ny * hh; M[m + 10] = nz * hh; M[m + 11] = 0;
      M[m + 12] = (ax + bx) / 2; M[m + 13] = (ay + by) / 2; M[m + 14] = (az + bz) / 2 - hh / 2; M[m + 15] = 1;
      if (ax < minX) minX = ax; if (bx < minX) minX = bx; if (ax > maxX) maxX = ax; if (bx > maxX) maxX = bx;
      if (ay < minY) minY = ay; if (by < minY) minY = by; if (ay > maxY) maxY = ay; if (by > maxY) maxY = by;
      if (az < minZ) minZ = az; if (bz < minZ) minZ = bz; if (az > maxZ) maxZ = az; if (bz > maxZ) maxZ = bz;
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 3), 3);
    mesh.frustumCulled = false;
    this.mesh = mesh;
    this.group.add(mesh);

    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(pk.trav, 3));
    this.travel = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ color: 0x8a93a0, transparent: true, opacity: 0.6 }));
    this.travel.visible = this.showTravel;
    this.group.add(this.travel);

    const L = pk.layer;
    this.layerStart = new Map();
    this.layerEnd = new Map();
    for (let i = 0; i < n; i++) {
      const k = L[F[i]];
      if (!this.layerStart.has(k)) this.layerStart.set(k, i);
      this.layerEnd.set(k, i + 1);
    }
    this.layers = [...this.layerStart.keys()].sort((p, q) => p - q);
    this.applyColors();
    const box = new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ));
    this.box = n ? box : null;
    if (!keepView && this.box) this.frame(this.box);
    this.request();
  }

  applyColors() {
    const pk = this.pk;
    if (!this.mesh || !pk) return;
    const n = this.runs.n, F = this.runs.first, C = this.mesh.instanceColor.array, mode = this.colorMode;
    this.range = null;
    const c = new THREE.Color();
    if (mode === 'Filament') {
      for (let i = 0; i < n; i++) { C[i * 3] = this.filament.r; C[i * 3 + 1] = this.filament.g; C[i * 3 + 2] = this.filament.b; }
    } else if (mode === 'Rolle') {
      for (let i = 0; i < n; i++) { const r = ROLE_RGB[pk.role[F[i]]] || ROLE_RGB[0]; C[i * 3] = r.r; C[i * 3 + 1] = r.g; C[i * 3 + 2] = r.b; }
    } else if (mode === 'Kalibrierfeld') {
      let nb = 1;
      for (let i = 0; i < n; i++) if (pk.band[F[i]] > nb) nb = pk.band[F[i]];
      for (let i = 0; i < n; i++) {
        const z = pk.zone[F[i]];
        if (z) c.setHSL(ZONE_HUES[(z - 1) % ZONE_HUES.length], 0.7, 0.32 + 0.4 * ((pk.band[F[i]] || 1) - 1) / Math.max(1, nb - 1));
        else c.setHex(0x6b7380);
        C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b;
      }
    } else {
      const k = mode === 'Volumenstrom' ? 0 : mode === 'Tempo' ? 1 : 2;
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < pk.ne; i++) { const v = pk.val[i * 3 + k]; if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } }
      this.range = Number.isFinite(lo) ? { lo, hi } : null;
      for (let i = 0; i < n; i++) {
        const v = pk.val[F[i] * 3 + k];
        const t = Number.isFinite(v) && hi > lo ? (v - lo) / (hi - lo) : 0.5;
        const [r, g, b] = ramp(t);
        C[i * 3] = r; C[i * 3 + 1] = g; C[i * 3 + 2] = b;
      }
    }
    this.mesh.instanceColor.needsUpdate = true;
    this.request();
  }

  setVisible(layer, frac = 1) {
    if (!this.mesh) return;
    const start = this.layerStart.get(layer) ?? 0, end = this.layerEnd.get(layer) ?? this.runs.n;
    this.mesh.count = Math.max(0, Math.round(start + (end - start) * frac));
    if (this.travel) {
      const TL = this.pk.travLayer;
      let n = 0;
      while (n < TL.length && TL[n] <= layer) n++;
      this.travel.geometry.setDrawRange(0, n * 2);
    }
    this.request();
  }

  setTravel(on) { this.showTravel = on; if (this.travel) this.travel.visible = on && this.view === 'bahn'; this.request(); }
  setColorMode(mode) { this.colorMode = mode; this.applyColors(); }
  setFilament(hex) { this.filament.set(hex); if (this.colorMode === 'Filament') this.applyColors(); }
  setView(view) {
    this.view = view;
    this.group.visible = view === 'bahn';
    if (this.travel) this.travel.visible = this.showTravel && view === 'bahn';
    this.request();
  }

  frame(box = this.box, k = 1) {
    if (!box || box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const r = Math.max(size.x, size.y, size.z, 10) * k * Math.max(1, 1.3 / (this.camera.aspect || 1));
    this.controls.target.copy(c);
    this.camera.position.set(c.x + r * 1.1, c.y - r * 1.5, c.z + r * 0.75);
    this.camera.near = r / 100; this.camera.far = r * 100;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.request();
  }
}
