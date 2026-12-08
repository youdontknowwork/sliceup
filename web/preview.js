import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const LATTICE = { none: 0, columns: 1, mesh: 2, lace: 3 };

function bodyMaterial() {
  const mat = new THREE.MeshStandardMaterial({ color: 0x4f8cf0, roughness: 0.42, metalness: 0.0, side: THREE.DoubleSide });
  const u = {
    uLimit: { value: 50 }, uBad: { value: new THREE.Color(0xe0453b) }, uBump: { value: 0.55 }, uShowOver: { value: 1 },
    uLattice: { value: 0 }, uCells: { value: 24 }, uRowH: { value: 2 }, uZTop: { value: 0 }, uStrand: { value: 0.5 }, uCirc: { value: 200 },
    uHi: { value: new THREE.Vector4(0, 0, 0, 0) }, uHiColor: { value: new THREE.Color(0xffffff) }
  };
  mat.userData.uniforms = u;
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aPhase; attribute float aOver; attribute vec2 aUv;
varying float vPhase; varying float vOver; varying vec2 vUv2; varying vec3 vWorld;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vPhase = aPhase; vOver = aOver; vUv2 = aUv; vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uLimit; uniform vec3 uBad; uniform float uBump; uniform float uShowOver;
uniform int uLattice; uniform float uCells; uniform float uRowH; uniform float uZTop; uniform float uStrand; uniform float uCirc;
uniform vec4 uHi; uniform vec3 uHiColor;
varying float vPhase; varying float vOver; varying vec2 vUv2; varying vec3 vWorld;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  if (uLattice > 0) {
    float zz = vWorld.z - uZTop;
    if (zz > 0.0) {
      float row = floor(zz / uRowH);
      float y = fract(zz / uRowH);
      float cx = fract(vUv2.x) * uCells + (uLattice == 3 ? 0.5 * row : 0.0);
      float x = fract(cx);
      float wx = uStrand * uCells / max(uCirc, 1.0);
      float wy = uStrand / uRowH;
      float keep = 0.0;
      if (uLattice == 1) keep = max(step(abs(x - 0.5), wx * 0.9), step(1.0 - wy * 0.5, y));
      else if (uLattice == 2) keep = max(max(step(x, wx * 0.5), step(1.0 - wx * 0.5, x)), step(1.0 - wy, y));
      else {
        float wave = 0.5 - 0.5 * cos(6.2831853 * x);
        float slope = abs(3.14159 * sin(6.2831853 * x)) * uRowH / max(uCirc / uCells, 0.1);
        keep = step(abs(y - wave), wy * 0.6 * sqrt(1.0 + slope * slope));
      }
      if (keep < 0.5) discard;
    }
  }
  float f = fract(vPhase);
  float aa = 1.0 - smoothstep(0.15, 0.45, fwidth(vPhase));
  float s = f * 2.0 - 1.0;
  diffuseColor.rgb *= mix(1.0, 0.8 + 0.2 * sqrt(max(0.0, 1.0 - s * s)), aa);
  float over = smoothstep(uLimit + 1.5, uLimit + 9.0, vOver) * uShowOver;
  diffuseColor.rgb = mix(diffuseColor.rgb, uBad, over * 0.85);
  if (uHi.w > 0.0) {
    float du = abs(fract(vUv2.x) - uHi.x); du = min(du, 1.0 - du);
    float d = length(vec2(du * uCirc, vWorld.z - uHi.y));
    float ring = smoothstep(uHi.z * 0.18, 0.0, abs(d - uHi.z));
    diffuseColor.rgb = mix(diffuseColor.rgb, uHiColor, ring * 0.9);
  }
  if (!gl_FrontFacing) diffuseColor.rgb *= 0.7;
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  float f2 = fract(vPhase);
  float aa2 = 1.0 - smoothstep(0.15, 0.45, fwidth(vPhase));
  vec3 upV = normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
  vec3 T = upV - normal * dot(normal, upV);
  float tl = length(T);
  if (tl > 1e-3 && aa2 > 0.0) {
    T /= tl;
    float s2 = f2 * 2.0 - 1.0;
    float slope = s2 / sqrt(max(0.1, 1.0 - s2 * s2));
    normal = normalize(normal + T * slope * uBump * aa2);
  }
}`);
  };
  return mat;
}

function surfaceGeometry(sf, geo) {
  const W = sf.cols + 1, nv = (sf.rows + 1) * W;
  const reuse = geo && geo.userData.nv === nv && geo.userData.cols === sf.cols;
  const g = reuse ? geo : new THREE.BufferGeometry();
  if (!reuse) {
    const idx = new (nv > 65535 ? Uint32Array : Uint16Array)(sf.rows * sf.cols * 6);
    let k = 0;
    for (let j = 0; j < sf.rows; j++) for (let i = 0; i < sf.cols; i++) {
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
      idx[k++] = a; idx[k++] = b; idx[k++] = d; idx[k++] = a; idx[k++] = d; idx[k++] = c;
    }
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    const uvA = new THREE.BufferAttribute(new Float32Array(nv * 2), 2);
    g.setAttribute('uv', uvA);
    g.setAttribute('aUv', uvA);
    g.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(nv), 1));
    g.setAttribute('aOver', new THREE.BufferAttribute(new Float32Array(nv), 1));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    g.userData = { nv, cols: sf.cols };
  }
  g.attributes.position.array.set(sf.pos);
  g.attributes.uv.array.set(sf.uv);
  g.attributes.aPhase.array.set(sf.phase);
  g.attributes.aOver.array.set(sf.over);
  for (const k of ['position', 'uv', 'aPhase', 'aOver']) g.attributes[k].needsUpdate = true;
  g.computeVertexNormals();
  const N = g.attributes.normal.array;
  for (let j = 0; j <= sf.rows; j++) {
    const a = j * W * 3, b = (j * W + sf.cols) * 3;
    for (let c = 0; c < 3; c++) { const m = (N[a + c] + N[b + c]) / 2; N[a + c] = m; N[b + c] = m; }
  }
  g.attributes.normal.needsUpdate = true;
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

function floorGeometry(sf) {
  const W = sf.cols + 1, cx = sf.center.x, cy = sf.center.y, z = Math.max(0.01, sf.zTop);
  const pos = [], idx = [];
  const hole = sf.holeR || 0;
  for (let i = 0; i <= sf.cols; i++) {
    const vi = i * 3;
    let j = 0;
    while (j < sf.rows && sf.pos[(j * W + i) * 3 + 2] < sf.zTop) j++;
    const x = sf.pos[(j * W + i) * 3], y = sf.pos[(j * W + i) * 3 + 1];
    pos.push(x, y, z);
    const a = Math.atan2(y - cy, x - cx);
    pos.push(cx + hole * Math.cos(a), cy + hole * Math.sin(a), z);
    void vi;
  }
  for (let i = 0; i < sf.cols; i++) {
    const o = i * 2, p = o + 2;
    idx.push(o, p, o + 1, p, p + 1, o + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const n = pos.length / 3;
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(n).fill(0).flatMap(() => [0, 0, 1]), 3));
  const uvs = new Float32Array(n * 2);
  g.setAttribute('aUv', new THREE.BufferAttribute(uvs, 2));
  g.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(n).fill(0.5), 1));
  g.setAttribute('aOver', new THREE.BufferAttribute(new Float32Array(n), 1));
  return g;
}

function shadowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(12,28,60,0.5)'); gr.addColorStop(0.5, 'rgba(12,28,60,0.45)'); gr.addColorStop(0.6, 'rgba(12,28,60,0.22)'); gr.addColorStop(0.78, 'rgba(12,28,60,0.06)'); gr.addColorStop(1, 'rgba(12,28,60,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class BodyView {
  constructor(viewer) {
    this.v = viewer;
    this.group = new THREE.Group();
    viewer.scene.add(this.group);
    this.mat = bodyMaterial();
    const pm = new THREE.PMREMGenerator(viewer.renderer);
    this.mat.envMap = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.mat.envMapIntensity = 0.6;
    this.mat.roughness = 0.32;
    pm.dispose();
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.mesh.frustumCulled = false;
    this.floor = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.6 }));
    this.shadow.renderOrder = -1;
    this.group.add(this.shadow, this.mesh, this.floor);
    this.sf = null;
    this.raycaster = new THREE.Raycaster();
  }

  setSurface(sf, look = {}) {
    this.sf = sf;
    const old = this.mesh.geometry, g = surfaceGeometry(sf, old.userData.nv ? old : null);
    if (g !== old) old.dispose();
    this.mesh.geometry = g;
    this.floor.geometry.dispose();
    this.floor.geometry = sf.floor === 'none' ? new THREE.BufferGeometry() : floorGeometry(sf);
    g.computeBoundingBox();
    const bb = g.boundingBox, sx = bb.max.x - bb.min.x, sy = bb.max.y - bb.min.y;
    if (isFinite(sx) && sx > 0) {
      this.shadow.visible = true;
      this.shadow.position.set((bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, 0.15);
      this.shadow.scale.set(sx * 1.9, sy * 1.9, 1);
    } else this.shadow.visible = false;
    const u = this.mat.userData.uniforms;
    u.uLimit.value = sf.limit ?? 50;
    u.uZTop.value = sf.zTop;
    const lat = look.lattice || (sf.columns ? 'columns' : null);
    u.uLattice.value = LATTICE[lat] || 0;
    const W = sf.cols + 1, j = Math.round(sf.rows / 2);
    let circ = 0;
    for (let i = 0; i < sf.cols; i++) {
      const a = (j * W + i) * 3, b = a + 3;
      circ += Math.hypot(sf.pos[b] - sf.pos[a], sf.pos[b + 1] - sf.pos[a + 1]);
    }
    u.uCirc.value = circ;
    if (lat === 'columns' && sf.columns) { u.uCells.value = Math.max(3, Math.round(circ / sf.columns.spacing)); u.uRowH.value = sf.columns.rowHeight; u.uStrand.value = (look.strand || 0.64); }
    else if (lat) { u.uCells.value = look.cells || 24; u.uRowH.value = look.rowH || 1.2; u.uStrand.value = look.strand || 0.45; }
    this.v.request();
  }

  setFilament(hex) { this.mat.color.set(hex); this.v.request(); }
  setOverhang(on) { this.mat.userData.uniforms.uShowOver.value = on ? 1 : 0; this.v.request(); }
  setVisible(on) { this.group.visible = on; this.v.request(); }
  setGhost(on) {
    this.mat.transparent = on; this.mat.opacity = on ? 0.35 : 1; this.mat.depthWrite = !on;
    this.mat.needsUpdate = true; this.v.request();
  }
  setBrush(u, z, r, color) {
    const h = this.mat.userData.uniforms.uHi;
    if (r <= 0 && h.value.w === 0) return;
    h.value.set(u, z, r, r > 0 ? 1 : 0);
    if (color) this.mat.userData.uniforms.uHiColor.value.set(color);
    this.v.request();
  }

  pick(clientX, clientY) {
    if (!this.sf || !this.group.visible) return null;
    const r = this.v.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.v.camera);
    const hit = this.raycaster.intersectObject(this.mesh, false)[0];
    if (!hit || !hit.uv) return null;
    return { point: hit.point, u: ((hit.uv.x % 1) + 1) % 1, zRel: hit.uv.y, z: hit.point.z };
  }
}

export class Handles {
  constructor(viewer, { color = 0x2563d9, ring = 0xffffff, size = 1, line = true } = {}) {
    this.v = viewer;
    this.group = new THREE.Group();
    this.group.renderOrder = 10;
    viewer.scene.add(this.group);
    this.color = new THREE.Color(color);
    this.sphere = new THREE.SphereGeometry(1, 20, 14);
    this.matFill = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true });
    this.matRing = new THREE.MeshBasicMaterial({ color: ring, depthTest: false, transparent: true });
    this.matHot = new THREE.MeshBasicMaterial({ color: 0x9cc2ff, depthTest: false, transparent: true });
    this.lineMat = new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.85 });
    this.size = size;
    this.withLine = line;
    this.points = [];
    this.meshes = [];
    this.hot = -1;
    viewer.onFrame(() => this.scale());
  }

  set(points, { closed = false, lines = null } = {}) {
    this.points = points;
    while (this.meshes.length > points.length) { const m = this.meshes.pop(); this.group.remove(m); }
    while (this.meshes.length < points.length) {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(this.sphere, this.matRing); ring.renderOrder = 11;
      const fill = new THREE.Mesh(this.sphere, this.matFill); fill.renderOrder = 12; fill.scale.setScalar(0.72);
      g.add(ring, fill);
      this.meshes.push(g);
      this.group.add(g);
    }
    points.forEach((p, i) => this.meshes[i].position.set(p.x, p.y, p.z));
    if (this.line) { this.group.remove(this.line); this.line.geometry.dispose(); this.line = null; }
    const segs = lines || (this.withLine && points.length > 1 ? [closed ? [...points, points[0]] : points] : []);
    if (segs.length) {
      const arr = [];
      for (const s of segs) for (let i = 0; i + 1 < s.length; i++) arr.push(s[i].x, s[i].y, s[i].z, s[i + 1].x, s[i + 1].y, s[i + 1].z);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      this.line = new THREE.LineSegments(g, this.lineMat);
      this.line.renderOrder = 10;
      this.group.add(this.line);
    }
    this.setHot(this.hot);
    this.v.request();
  }

  setHot(i) {
    this.hot = i;
    this.meshes.forEach((g, k) => { g.children[1].material = k === i ? this.matHot : this.matFill; });
    this.v.request();
  }

  scale() {
    if (!this.group.visible || !this.meshes.length) return;
    const cam = this.v.camera, h = this.v.renderer.domElement.clientHeight || 600;
    const k = 2 * Math.tan((cam.fov * Math.PI / 180) / 2) / h * 7 * this.size;
    for (const g of this.meshes) g.scale.setScalar(Math.max(0.05, g.position.distanceTo(cam.position) * k));
  }

  clear() { this.set([]); }
  setVisible(on) { if (this.group.visible === on) return; this.group.visible = on; this.v.request(); }

  hit(clientX, clientY, radius = 18) {
    if (!this.group.visible) return -1;
    const r = this.v.renderer.domElement.getBoundingClientRect();
    let best = -1, bd = radius;
    const v = new THREE.Vector3();
    this.points.forEach((p, i) => {
      v.set(p.x, p.y, p.z).project(this.v.camera);
      if (v.z > 1) return;
      const x = (v.x + 1) / 2 * r.width + r.left, y = (1 - v.y) / 2 * r.height + r.top;
      const d = Math.hypot(x - clientX, y - clientY);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }
}

export function pointerRay(viewer, clientX, clientY) {
  const r = viewer.renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  const rc = new THREE.Raycaster();
  rc.setFromCamera(ndc, viewer.camera);
  return rc.ray;
}

export function rayPlane(viewer, clientX, clientY, point, normal) {
  const ray = pointerRay(viewer, clientX, clientY);
  const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(normal.x, normal.y, normal.z).normalize(), new THREE.Vector3(point.x, point.y, point.z));
  const out = new THREE.Vector3();
  return ray.intersectPlane(pl, out) ? out : null;
}

export function silhouetteU(viewer, center) {
  const cam = viewer.camera;
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
  const view = new THREE.Vector3(center.x, center.y, cam.position.z).sub(cam.position);
  view.z = 0;
  let dx = right.x, dy = right.y;
  if (view.lengthSq() > 1e-6) { view.normalize(); dx = view.y; dy = -view.x; if (dx * right.x + dy * right.y < 0) { dx = -dx; dy = -dy; } }
  return ((Math.atan2(dy, dx) / (Math.PI * 2)) % 1 + 1) % 1;
}

export function renderThumb(viewer, sf, { size = 160, color = 0x4f8cf0, background = null, look = {} } = {}) {
  const renderer = viewer.renderer;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445066, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(0.6, -0.8, 1.2); scene.add(sun);
  const rim = new THREE.DirectionalLight(0xbcd4ff, 0.6); rim.position.set(-0.8, 0.9, 0.4); scene.add(rim);
  const mat = bodyMaterial();
  mat.color.set(color);
  mat.userData.uniforms.uShowOver.value = 0;
  mat.userData.uniforms.uBump.value = 0.35;
  const geo = surfaceGeometry(sf, null);
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);
  const u = mat.userData.uniforms;
  const lat = look.lattice || (sf.columns ? 'columns' : null);
  u.uLattice.value = LATTICE[lat] || 0; u.uZTop.value = sf.zTop;
  if (lat) { u.uCells.value = look.cells || 24; u.uRowH.value = look.rowH || 1.5; u.uStrand.value = look.strand || 0.6; u.uCirc.value = Math.PI * (sf.width || 70); }
  const box = geo.boundingBox, c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const cam = new THREE.PerspectiveCamera(30, 1, 1, 5000);
  cam.up.set(0, 0, 1);
  const r = Math.max(s.x, s.y, s.z);
  cam.position.set(c.x + r * 0.9, c.y - r * 1.9, c.z + r * 0.75);
  cam.lookAt(c);
  cam.near = r / 50; cam.far = r * 20; cam.updateProjectionMatrix();
  const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const prevTarget = renderer.getRenderTarget(), prevColor = new THREE.Color(), prevAlpha = renderer.getClearAlpha();
  renderer.getClearColor(prevColor);
  renderer.setRenderTarget(rt);
  renderer.setClearColor(background ?? 0x000000, background == null ? 0 : 1);
  renderer.clear();
  renderer.render(scene, cam);
  const px = new Uint8Array(size * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);
  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevColor, prevAlpha);
  rt.dispose(); geo.dispose(); mat.dispose();
  const cv = document.createElement('canvas');
  cv.width = size; cv.height = size;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) img.data.set(px.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
  ctx.putImageData(img, 0, 0);
  viewer.request();
  return cv.toDataURL('image/png');
}
