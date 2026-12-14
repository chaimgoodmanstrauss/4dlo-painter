// 4DLO Painter: pick a symmetry group of the 24-cell, then paint gradients on its
// 96 edges; painting one edge paints its whole orbit. Time is frozen: each edge
// shows a static gradient. The 24-cell sits in S^3 and is stereographically
// projected from -1 (1 -> origin, i, j, k -> unit axes), as in the old hdloviewer.

import * as THREE from 'three';
import { OrbitControls } from '../lib/OrbitControls.js?v=202612081200';
import GUI from '../lib/lil-gui.esm.min.js?v=202612071758';
import { VERTS, EDGES, closure, edgeOrbits, edgeImage, orbit, qmul, dartOrbits } from './cell24.js?v=202612081800';
import OLD_GROUPS from './oldgroups.js?v=202612081800';
import CATALOG from './catalog.js?v=202612081800';
import { createSound, EFFECTS, EFFECT_ICONS } from './sound.js?v=202612081740';

// sound to light (js/sound.js); its panel is wired up just before 'go'
const soundRGB = [0, 0, 0, 1];          // sound.color writes colour + alpha
const sound = createSound({ toast, onChange: () => {
  micBtns.forEach(b => { b.classList.toggle('on', sound.active); b.setAttribute('aria-pressed', sound.active); });
  document.getElementById('soundpanel').classList.toggle('live', sound.active);
  if (!sound.active) colorTubes(shown);
} });

const APP = '4dlo-painter';
// The group menu (user, 2026-12-07): groups of the original 4DLO code under its own names (the old display models'
// symmetry groups, and the groups the old code generated), with " ^o" for a conjugate by o that acts differently,
// cut down to one per edge action up to congruence. Generated into oldgroups.js by notes/make-oldgroups.mjs.
// Menu trimmed (user, 2026-12-07): everything from the top down to 'cycles' removed, except 'all cycles', which is
// renamed 'cycles'. The removed groups are still in oldgroups.js (and the general list has their actions).
// 'twentyfourcell ^o' dropped (user, 2026-12-08, "remove the smaller ones"): it acts on the edges like the general list's
// ±1/2 [O × O] · 2 (1152), up to congruence.
const MENU_DROP = new Set(['gray codes (single edges)', 'octahedron', 'octahedron ^o', 'rot4', 'rightW', 'cycles', 'twentyfourcell ^o']);
const MENU_RENAME = { 'all cycles': 'cycles' };
const GROUPS = OLD_GROUPS.filter(g => !MENU_DROP.has(g.name))
  .map(g => ({ name: MENU_RENAME[g.name] || g.name, order: g.order, elements: closure(g.gens), blank: new Set(g.blank || []) }));
const DEFAULT_GROUP = Math.max(0, GROUPS.findIndex(g => g.name === 'cycles'));

// ---------------- gradients ----------------
const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const DEFAULT_GRADIENTS = [   // five, seeded from the controller's paletteregistry.cpp / FastLED palettes
  // red-pink, sampled from the user's screenshot (2026-12-07: "love the red pink color scheme ... switch default to that")
  [[0, '#000000'], [.14, '#5a0000'], [.28, '#c8281e'], [.42, '#fb9300'], [.54, '#ffa900'], [.66, '#ffc090'], [.78, '#ffd0dc'], [.9, '#fffcb0'], [1, '#ffffff']],
  // green, as in the user's state of 2026-12-07 16:54
  [[0, '#002800'], [.2042, '#1e7814'], [.4, '#8c9600'], [.4942, '#71ff55'], [.6, '#142808'], [.75, '#785a1e'], [1, '#285a0a']],
  [[0, '#ff0000'], [.165, '#ff8000'], [.33, '#ffff00'], [.5, '#00ff00'], [.665, '#0080ff'], [.83, '#8000ff'], [1, '#ff0080']],
  [[0, '#191970'], [.25, '#00008b'], [.45, '#0000ff'], [.65, '#008b8b'], [.85, '#00ffff'], [1, '#40e0d0']],
  [[0, '#200040'], [.5, '#ff00ff'], [1, '#ffffff']],
];
function rgb2hsv([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, mx ? d / mx : 0, mx];
}
function hsv2rgb(h, s, v) {         // all in [0,1] -> [0,1]^3
  const f = n => { const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5), f(3), f(1)];
}
const toHex = c => '#' + c.map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
// a stop: place p, colour h s v, opacity a (the opacity strip beside brightness, user 2026-12-07; 1 = solid)
const mkStop = (p, h, a = 1) => { const [hh, s, v] = rgb2hsv(hex(h)); return { p, h: hh, s, v, a }; };
let GR = DEFAULT_GRADIENTS.map(st => ({ stops: st.map(([p, h, a]) => mkStop(p, h, a)) }));
const LUTN = 512;                     // gradient precompute steps (was 64; smoother, user 2026-12-07)
let LUT = [];                        // per gradient: LUTN+1 entries [r, g, b, a], linear-light RGB and opacity
const srgb2lin = x => x <= .04045 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4);
const stopRGBA = s => [...hsv2rgb(s.h, s.s, s.v), s.a ?? 1];
function sampleSRGB(gr, t) {        // gradient color at t in [0,1]: sRGB [0,1]^3 and opacity
  const st = [...gr.stops].sort((a, b) => a.p - b.p);
  if (t <= st[0].p) return stopRGBA(st[0]);
  for (let i = 0; i < st.length - 1; i++) if (t <= st[i + 1].p) {
    const a = stopRGBA(st[i]), b = stopRGBA(st[i + 1]);
    const u = (t - st[i].p) / Math.max(1e-9, st[i + 1].p - st[i].p);
    return a.map((x, k) => x + (b[k] - x) * u);
  }
  return stopRGBA(st[st.length - 1]);
}
function rebuildLUT(g) {
  LUT[g] = [];
  for (let i = 0; i <= LUTN; i++) { const c = sampleSRGB(GR[g], i / LUTN); LUT[g].push([srgb2lin(c[0]), srgb2lin(c[1]), srgb2lin(c[2]), c[3]]); }
}
GR.forEach((_, g) => rebuildLUT(g));
// over a checkerboard, so a stop's opacity shows
const CHECKER = 'repeating-conic-gradient(#c8c8c8 0 25%, #fff 0 50%) 0 0 / 12px 12px';
const rgbaCss = s => { const c = hsv2rgb(s.h, s.s, s.v).map(x => Math.round(x * 255)); return `rgba(${c[0]},${c[1]},${c[2]},${+(s.a ?? 1).toFixed(3)})`; };
const cssGradient = gr => 'linear-gradient(to right,' +
  [...gr.stops].sort((a, b) => a.p - b.p).map(s => `${rgbaCss(s)} ${(s.p * 100).toFixed(1)}%`).join(',') + '), ' + CHECKER;

// ---------------- state ----------------
const P = {
  group: DEFAULT_GROUP, 'show axes': false,   // axes hidden, no checkbox (user, 2026-12-07)
  roll: true, 'roll speed': .25, 'link edges': false,
  'roll 1000 to 0100 by': 0, 'roll 1000 to 1111 by': 0,   // start at 1000 -> 1000 (user, 2026-12-13)
  'multiplying on the': 'right',
};
let cur = 0;                          // selected gradient
let sel = GR[0].stops[0];             // selected stop of the selected gradient
let PAINT = new Array(96).fill(null); // per edge: null (unpainted) or {g, f, s, c}: gradient, flipped?, and the slice
                                      // of the gradient it shows, s .. s + c (as the controller's shift / scale; 0, 1 = all of it)
let phase = 0;                        // rolling: the gradient scrolls along every edge (controller's simplecolor)

// ---------------- three.js scene ----------------
const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
// Pixel ratio: at most 2, and it steps down if frames run slow (see the animation loop) — a 5K screen at full
// retina resolution with MSAA was the main cost of the lag (user, 2026-12-07: "serious lag").
let pixelRatio = Math.min(2, devicePixelRatio || 1);
renderer.setPixelRatio(pixelRatio);
stage.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x170630);
const camera = new THREE.PerspectiveCamera(15, 1, .3, 300);
camera.position.set(14, .4, 2.3);
scene.add(camera);
scene.add(new THREE.HemisphereLight(0xddeeff, 0x202020, 2.4));
const sun = new THREE.DirectionalLight(0xffffff, 1.8);
sun.position.set(1, 4, 2);
camera.add(sun);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = false;      // our own momentum instead (below): it keeps going, no decay (user, 2026-12-07)
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);

// tubes: 10 around x 50 along, vertex index = ring*50 + step (as in the old viewer)
const IN = 10, JN = 50, NV = IN * JN, R_PAINT = .03, R_BLANK = .02;
const index = [];
for (let i = 0; i < IN - 1; i++) for (let j = 0; j < JN - 1; j++) {
  const a = i * JN + j, b = a + 1, c = a + JN, d = c + 1;
  index.push(a, b, d, d, c, a);
}
// Colours live in one small texture, a row of JN texels per edge (user, 2026-12-07: lag), instead of a per-vertex
// colour buffer per tube: every frame the roll uploads 96 x 50 colours in one call, not 96 buffers of 10 identical
// rings each. Half floats, linear values (LUT is linear), sampled along the tube with linear filtering.
const colTexData = new Uint16Array(JN * 96 * 4);
const colTex = new THREE.DataTexture(colTexData, JN, 96, THREE.RGBAFormat, THREE.HalfFloatType);
colTex.magFilter = colTex.minFilter = THREE.LinearFilter; colTex.generateMipmaps = false;
const toHalf = THREE.DataUtils.toHalfFloat;
// transparent: the sound effects fade edges to the blank look (35% opaque); tubes are drawn far to near (depthSort)
const paintMat = new THREE.MeshLambertMaterial({ map: colTex, side: THREE.DoubleSide, transparent: true });
const blankMat = new THREE.MeshLambertMaterial({ color: 0xcccccc, transparent: true, opacity: .35, depthWrite: false, side: THREE.DoubleSide });
const tubes = EDGES.map((_, e) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NV * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(NV * 3), 3));
  const uv = new Float32Array(NV * 2);                 // texel centre of this edge's row, step j
  for (let i = 0; i < IN; i++) for (let j = 0; j < JN; j++) { uv[(i * JN + j) * 2] = (j + .5) / JN; uv[(i * JN + j) * 2 + 1] = (e + .5) / 96; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(index);
  const m = new THREE.Mesh(g, blankMat);
  m.frustumCulled = false;            // no bounding spheres to recompute on every relayout
  m.userData.edge = e;
  scene.add(m);
  return m;
});
const axisBalls = [0x1a1a1a, 0xff0000, 0x00c000, 0x0000ff].map(c => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(.06, 24, 16), new THREE.MeshLambertMaterial({ color: c }));
  scene.add(m);
  return m;
});

const stereo = q => { const d = Math.max(1 + q[0], 1e-4); return [q[1] / d, q[2] / d, q[3] / d]; };
const norm4 = v => { const n = Math.hypot(...v); return v.map(x => x / n); };
const dot4 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
function offsetQ() {
  const s = .5 * Math.PI * P['roll 1000 to 0100 by'], t = .5 * 2.0944 * P['roll 1000 to 1111 by'], r3 = Math.sqrt(3);
  return qmul([Math.cos(s), Math.sin(s), 0, 0], [Math.cos(t), Math.sin(t) / r3, Math.sin(t) / r3, Math.sin(t) / r3]);
}
const place = (q, off) => P['multiplying on the'] === 'left' ? qmul(off, q) : qmul(q, off);

// orthonormal frame e0..e3 of R^4 with e0 = p and e1 toward q
function frame(p, q) {
  const e1 = norm4(q.map((x, k) => x - dot4(p, q) * p[k])), B = [p, e1];
  for (let a = 0; a < 4 && B.length < 4; a++) {
    let v = [0, 0, 0, 0]; v[a] = 1;
    for (const b of B) { const d = dot4(v, b); v = v.map((x, k) => x - d * b[k]); }
    if (Math.hypot(...v) > .3) B.push(norm4(v));
  }
  return B;
}
const CENTER = EDGES.map(() => new Float32Array(JN * 3));   // each edge's centreline (for picking)
// Optimized (user, 2026-12-07: "serious lag"): no allocations in the inner loops, and normals straight from the
// geometry (stereographic projection is conformal, so each ring of a tube lands on a round circle: the normal at a
// ring point is the direction from that circle's centre) instead of computeVertexNormals on all 96 tubes.
const UC = Float64Array.from({ length: IN }, (_, i) => Math.cos(2 * Math.PI * i / (IN - 1)));
const US = Float64Array.from({ length: IN }, (_, i) => Math.sin(2 * Math.PI * i / (IN - 1)));
function layoutTubes() {
  const off = offsetQ();
  EDGES.forEach(([a, b], e) => {
    const p = place(VERTS[a], off), q = place(VERTS[b], off), [e0, e1, e2, e3] = frame(p, q);
    const L = Math.acos(Math.min(1, dot4(p, q))), w = PAINT[e] ? R_PAINT : R_BLANK, cw = Math.cos(w), sw = Math.sin(w);
    const geo = tubes[e].geometry, pos = geo.attributes.position.array, nor = geo.attributes.normal.array, C = CENTER[e];
    for (let j = 0; j < JN; j++) {
      const v = L * j / (JN - 1), cv = Math.cos(v), sv = Math.sin(v);
      const c0 = cv * e0[0] + sv * e1[0], c1 = cv * e0[1] + sv * e1[1], c2 = cv * e0[2] + sv * e1[2], c3 = cv * e0[3] + sv * e1[3];
      let d = Math.max(1 + c0, 1e-4);
      C[j * 3] = c1 / d; C[j * 3 + 1] = c2 / d; C[j * 3 + 2] = c3 / d;
      for (let i = 0; i < IN; i++) {
        const cu = UC[i] * sw, su = US[i] * sw, k = (i * JN + j) * 3;
        const x0 = cw * c0 + cu * e2[0] + su * e3[0];
        d = Math.max(1 + x0, 1e-4);
        pos[k] = (cw * c1 + cu * e2[1] + su * e3[1]) / d;
        pos[k + 1] = (cw * c2 + cu * e2[2] + su * e3[2]) / d;
        pos[k + 2] = (cw * c3 + cu * e2[3] + su * e3[3]) / d;
      }
      // centre of this ring's circle: circumcentre of ring points 0, 3, 6
      const A = j * 3, B = (3 * JN + j) * 3, D = (6 * JN + j) * 3;
      const ax = pos[B] - pos[A], ay = pos[B + 1] - pos[A + 1], az = pos[B + 2] - pos[A + 2];
      const bx = pos[D] - pos[A], by = pos[D + 1] - pos[A + 1], bz = pos[D + 2] - pos[A + 2];
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, n2 = nx * nx + ny * ny + nz * nz;
      let ox, oy, oz;
      if (n2 > 1e-24) {
        const a2 = ax * ax + ay * ay + az * az, b2 = bx * bx + by * by + bz * bz;
        // a2 (b x n) + b2 (n x a), over 2 |n|^2
        ox = pos[A] + (a2 * (by * nz - bz * ny) + b2 * (ny * az - nz * ay)) / (2 * n2);
        oy = pos[A + 1] + (a2 * (bz * nx - bx * nz) + b2 * (nz * ax - nx * az)) / (2 * n2);
        oz = pos[A + 2] + (a2 * (bx * ny - by * nx) + b2 * (nx * ay - ny * ax)) / (2 * n2);
      } else { ox = C[j * 3]; oy = C[j * 3 + 1]; oz = C[j * 3 + 2]; }
      for (let i = 0; i < IN; i++) {
        const k = (i * JN + j) * 3, x = pos[k] - ox, y = pos[k + 1] - oy, z = pos[k + 2] - oz, r = Math.hypot(x, y, z) || 1;
        nor[k] = x / r; nor[k + 1] = y / r; nor[k + 2] = z / r;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.normal.needsUpdate = true;
  });
  viewDirty = true;
  [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]].forEach((v, k) => {
    axisBalls[k].position.set(...stereo(place(v, off)));
    axisBalls[k].visible = P['show axes'];
  });
}
// Never let a tube block the view (user, 2026-12-07): stereographic projection makes tubes near the pole huge, so
// the camera can end up inside one. Any tube whose surface comes within reach of the camera is hidden (and unpickable).
let viewDirty = true;
const lastCam = new THREE.Vector3(1e9, 0, 0);
function unblockView() {
  const c = camera.position, margin = camera.near * 1.5;
  if (!viewDirty && c.equals(lastCam)) return;          // only when the camera or the layout changed
  viewDirty = false; lastCam.copy(c);
  tubes.forEach((m, e) => {
    const C = CENTER[e], pos = m.geometry.attributes.position.array;
    let inside = false;
    for (let j = 0; j < JN && !inside; j++) {
      const x = C[j * 3], y = C[j * 3 + 1], z = C[j * 3 + 2];
      const r = Math.hypot(pos[j * 3] - x, pos[j * 3 + 1] - y, pos[j * 3 + 2] - z);   // local tube radius (ring 0)
      if (Math.hypot(c.x - x, c.y - y, c.z - z) < r * 1.25 + margin) inside = true;
    }
    m.visible = !inside;
  });
}
// Transparent tubes (painted and blank) draw far to near, by the distance from the camera to each edge's midpoint:
// the meshes all sit at the origin, so three.js's own sort can't tell them apart.
function depthSort() {
  const c = camera.position, M = (JN >> 1) * 3;
  tubes.forEach((m, e) => { const C = CENTER[e]; m.renderOrder = -Math.round(1000 * Math.hypot(c.x - C[M], c.y - C[M + 1], c.z - C[M + 2])); });
}
// color every edge from a paint array (the committed one, or a hover preview)
let shownRadius = new Array(96).fill(false);
let shown = PAINT;
// Sound effects colour each edge ORBIT differently (user, 2026-12-07): the painted orbits of each gradient share it
// out, orbit i of n using the slice i/n .. (i+1)/n. Recomputed when the painting or the group changes.
let fxCache = { paint: null, group: null, F: [] };
function effectInfo(paint) {
  const grp = activeGroup();
  if (fxCache.paint === paint && fxCache.group === grp) return fxCache.F;
  const orbs = edgeOrbits(grp.elements).filter(o => o.some(e => paint[e])), F = new Array(96).fill(null), byG = new Map();
  orbs.forEach(o => { const g = paint[o.find(e => paint[e])].g; (byG.get(g) || byG.set(g, []).get(g)).push(o); });
  let k = 0;
  byG.forEach((list, g) => list.forEach((o, i) => {
    const rec = { o: k++, g, s: i / list.length, c: 1 / list.length, lut: null };
    for (const e of o) if (paint[e]) F[e] = rec;
  }));
  sound.setOrbits(Math.max(1, k));
  fxCache = { paint, group: grp, F };
  return F;
}
const lutMix = [0, 0, 0, 1];
function colorTubes(paint) {
  shown = paint;
  let relayout = false;
  const F = sound.active ? effectInfo(paint) : null;
  paint.forEach((pt, e) => {
    const m = tubes[e];
    if (!!pt !== shownRadius[e]) relayout = true;
    if (!pt) { m.material = blankMat; return; }
    m.material = paintMat;
    const lut = LUT[pt.g], fx = F && F[e];
    if (fx) fx.lut = LUT[fx.g];
    for (let j = 0; j < JN; j++) {
      let t = pt.f ? 1 - (j / (JN - 1)) : j / (JN - 1);
      if (pt.m) t = 1 - Math.abs(2 * t - 1);                 // reflected in the edge's midpoint (start -> end -> start): see swapsEnds
      let u = t * (pt.c ?? 1) + (pt.s ?? 0) - phase;
      if (u < 0 || u > 1) u -= Math.floor(u);                // wraps round, as the controller's palettes do
      // blend the two nearest LUT entries: rounding made the rolling colours step ~16 times a second at the
      // default speed, which read as lag (user, 2026-12-07: "this is laggy")
      const x = u * LUTN, i0 = Math.min(LUTN - 1, Math.floor(x)), w = x - i0, a = lut[i0], b = lut[i0 + 1];
      lutMix[0] = a[0] + (b[0] - a[0]) * w; lutMix[1] = a[1] + (b[1] - a[1]) * w; lutMix[2] = a[2] + (b[2] - a[2]) * w; lutMix[3] = a[3] + (b[3] - a[3]) * w;
      let c = lutMix;
      if (fx) c = sound.color(e, t, c, fx, phase, soundRGB);  // sound to light (js/sound.js)
      const k = (e * JN + j) * 4;
      colTexData[k] = toHalf(c[0]); colTexData[k + 1] = toHalf(c[1]); colTexData[k + 2] = toHalf(c[2]); colTexData[k + 3] = toHalf(c[3]);
    }
  });
  colTex.needsUpdate = true;
  if (relayout) { shownRadius = paint.map(x => !!x); layoutWithRadii(paint); }
}
function layoutWithRadii(paint) { const keep = PAINT; PAINT = paint; layoutTubes(); PAINT = keep; }

// ---------------- painting ----------------
// Picking in screen space, so edges behind others (and behind the huge tubes near infinity) can be picked too:
// project every edge's centreline and take the nearest segment within reach of the pointer.
const V3 = new THREE.Vector3();
function pick(ev) {
  const r = renderer.domElement.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
  const reach = ev.pointerType === 'touch' ? 26 : 14;
  let best = null, bd = reach;
  const pts = new Float32Array(JN * 3);
  CENTER.forEach((c, e) => {
    if (!tubes[e].visible) return;                           // hidden because the camera is in it
    for (let j = 0; j < JN; j++) {
      V3.set(c[j * 3], c[j * 3 + 1], c[j * 3 + 2]).project(camera);
      pts[j * 3] = (V3.x + 1) / 2 * r.width; pts[j * 3 + 1] = (1 - V3.y) / 2 * r.height; pts[j * 3 + 2] = V3.z;
    }
    for (let j = 0; j < JN - 1; j++) {
      const ax = pts[j * 3], ay = pts[j * 3 + 1], bx = pts[j * 3 + 3], by = pts[j * 3 + 4];
      if (Math.abs(pts[j * 3 + 2]) > 1 || Math.abs(pts[j * 3 + 5]) > 1) continue;   // behind the camera / clipped
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
      const t = L2 ? Math.max(0, Math.min(1, ((mx - ax) * dx + (my - ay) * dy) / L2)) : 0;
      const d = Math.hypot(ax + t * dx - mx, ay + t * dy - my);
      if (d < bd) { bd = d; best = { e, f: (j + t) / (JN - 1) > .5 }; }   // gradient starts at the nearer end
    }
  });
  return best;
}
// "general group" (user, 2026-12-07): the last menu item opens a list of the catalog's useful group actions (with ^o
// conjugates) in a panel at the bottom; picking one there makes it the active group; dismissing the panel goes back
// to the menu's last other group.
const GENERAL = -1;
let CAT = null, genPick = null, lastMenu = DEFAULT_GROUP;   // CAT built on first open
const catGroups = () => CAT ??= CATALOG.map(g => ({ name: g.name, order: g.order, orbits: g.orbits, elements: closure(g.gens) }));
const activeGroup = () => P.group === GENERAL ? (genPick !== null ? catGroups()[genPick] : GROUPS[lastMenu]) : GROUPS[P.group];
const groupEls = () => activeGroup().elements;
// Edges the active group maps to themselves end-swapped (both darts in one orbit). The painting must be preserved
// by the group, so such an edge's gradient is reflected in its middle automatically (user, 2026-12-07; this replaced
// the reflection toggle by the group menu). Stored per paint record as m, so it stays with the painting.
const SWAPS = new WeakMap();
function swapsEnds(e) {
  const g = activeGroup();
  if (!SWAPS.has(g)) { const d = dartOrbits(g.elements); SWAPS.set(g, new Set(EDGES.map((_, i) => i).filter(i => d[2 * i] === d[2 * i + 1]))); }
  return SWAPS.get(g).has(e);
}
// Clicking a new, empty edge moves on to the next gradient after the last one placed, so successive orbits
// differ without visiting the palette. Re-painting an edge, or a gradient picked by hand since, keeps the current one.
let lastPlaced = null;
// A new, empty edge never gets a gradient already showing (e.g. from a group's preset; user, 2026-12-07), unless
// every gradient is in use or one was picked by hand in the palette since the last placement.
let handPicked = false;
function gradFor(h) {
  if (PAINT[h.e] || handPicked) return cur;
  const start = lastPlaced === cur ? cur + 1 : cur, used = new Set(PAINT.filter(Boolean).map(p => p.g));
  for (let k = 0; k < GR.length; k++) { const g = (start + k) % GR.length; if (!used.has(g)) return g; }
  return start % GR.length;
}
// Linking (like the controller's graycodes model): with "link edges" on, clicking an edge that starts where the
// chain so far ends adds it to the chain, and the chain shares one gradient: link k of N shows the slice k/N .. (k+1)/N,
// running away from the shared vertex, so rolling flows from edge to edge. Any other click starts a new chain.
let chain = null;                     // {g, base: paint before the chain, links: [{e, f}], end: vertex}
const endOf = l => EDGES[l.e][l.f ? 0 : 1];
const startOf = l => EDGES[l.e][l.f ? 1 : 0];
// One copy of the gradient per cycle (user, 2026-12-07): if the clicked edge's orbit splits
// into cycles (every vertex it touches meets exactly two of its edges), return the clicked edge's cycle as links,
// starting at the clicked edge and running the way it was clicked; else null.
function orbitCycle(h) {
  const orb = [...orbit(groupEls(), h.e, h.f).keys()], at = new Map();
  for (const e of orb) for (const v of EDGES[e]) (at.get(v) || at.set(v, []).get(v)).push(e);
  if ([...at.values()].some(a => a.length !== 2)) return null;
  const links = [{ e: h.e, f: h.f }];
  for (;;) {
    const v = endOf(links[links.length - 1]), e = at.get(v).find(x => x !== links[links.length - 1].e);
    if (e === h.e) return links.length > 1 ? links : null;
    links.push({ e, f: EDGES[e][0] !== v });
  }
}
// Paint links (a path, or a cycle) and their images: link k of N shows the slice k/N .. (k+1)/N. Group elements go
// outermost, so each image of the path is painted whole by one element; the first to reach an edge wins.
function paintLinks(base, links, g) {
  const out = base.slice(), N = links.length, done = new Set();
  for (const p of groupEls()) links.forEach((l, k) => {
    const [e, rev] = edgeImage(p, l.e);
    if (done.has(e)) return;
    done.add(e); out[e] = { g, f: l.f !== rev, s: k / N, c: 1 / N, m: swapsEnds(e) };
  });
  return out;
}
function plan(h, erase) {
  if (erase) {
    const out = PAINT.slice();
    for (const [e] of orbit(groupEls(), h.e, h.f)) out[e] = null;
    return { out, g: null, chain: null };
  }
  let g, base, links;
  if (P['link edges'] && chain && EDGES[h.e].includes(chain.end) && !chain.links.some(l => l.e === h.e)) {
    g = chain.g; base = chain.base;
    links = [...chain.links, { e: h.e, f: EDGES[h.e][0] !== chain.end }];
  } else {
    g = gradFor(h); base = PAINT;
    const cyc = orbitCycle(h);
    if (cyc) return { out: paintLinks(base, cyc, g), g, chain: null };   // a whole cycle at once: nothing to extend
    links = [{ e: h.e, f: h.f }];
  }
  const N = links.length;
  return { out: paintLinks(base, links, g), g, chain: P['link edges'] ? { g, base, links, end: endOf(links[N - 1]) } : null };
}
let hover = null, hoverErase = false, lastTap = null;
// No hover preview: an edge lights up only when clicked (user, 2026-12-07). Hover still sets the cursor.
function showPreview() {
  colorTubes(PAINT);
}
const cv = renderer.domElement;
let down = null;
// Clicks paint only while the colour panel is open and its swatches are on screen (user, 2026-12-10)
function colorsVisible() {
  const cp = document.querySelector('.cpanel[data-key=color]'), sw = document.getElementById('pal'), side = document.getElementById('panel');
  if (!cp || cp.classList.contains('collapsed') || !sw.offsetParent) return false;
  const r = sw.getBoundingClientRect(), b = side.getBoundingClientRect();
  return r.height > 0 && r.bottom > Math.max(0, b.top) && r.top < Math.min(innerHeight, b.bottom);
}
cv.addEventListener('pointerdown', ev => { down = { x: ev.clientX, y: ev.clientY, t: performance.now() }; });
cv.addEventListener('pointerup', ev => {
  if (!down) return;
  const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y), dt = performance.now() - down.t;
  down = null;
  if (moved > 6 || dt > 700 || !colorsVisible()) return;
  const h = pick(ev);
  if (!h) { chain = null; lastTap = null; return; }      // clicking empty space ends a linked chain
  const now = performance.now();
  if (clearBrush) lastTap = null;                          // the clear brush only erases
  if (lastTap && lastTap.e === h.e && now - lastTap.t < 400 && lastTap.n === 2) {   // triple click / tap: back to nothing
    const out = PAINT.slice();                             // (user, 2026-12-07): the edge and its images are erased
    for (const [e2] of orbit(groupEls(), h.e, false)) out[e2] = null;
    PAINT = out; lastPlaced = lastTap.lastPlaced; chain = null;
    if (H.stack[H.i] === lastTap.key) H.i--;               // all three clicks are one undo step
    lastTap = null; record();
    hover = null; showPreview();
    return;
  }
  if (lastTap && lastTap.e === h.e && now - lastTap.t < 400) {   // double click / tap: reverse this edge and its images
    const base = lastTap.before[h.e] ? lastTap.before : PAINT;
    const out = base.slice();
    for (const [e2] of orbit(groupEls(), h.e, false))    // flip, and mirror the slice so a linked path / cycle
      if (out[e2]) out[e2] = { ...out[e2], f: !out[e2].f, s: 1 - (out[e2].s ?? 0) - (out[e2].c ?? 1) };   // still flows
    PAINT = out; lastPlaced = lastTap.lastPlaced; chain = null;
    if (lastTap.cur !== cur) selectGradient(lastTap.cur);
    if (H.stack[H.i] === lastTap.key) H.i--;               // the first click and the reversal are one undo step
    record();
    lastTap = { ...lastTap, t: now, n: 2, key: H.stack[H.i] };
    hover = null; showPreview();
    return;
  }
  lastTap = { e: h.e, t: now, n: 1, before: PAINT, lastPlaced, cur };
  const erase = ev.shiftKey || ev.altKey || clearBrush, r = plan(h, erase);
  PAINT = r.out; chain = r.chain;
  if (!erase) { lastPlaced = r.g; handPicked = false; if (r.g !== cur) selectGradient(r.g); }
  record(); lastTap.key = H.stack[H.i];
  hover = ev.pointerType === 'mouse' ? h : null;
  showPreview();
});
// paint-bucket cursor whenever a click would affect an edge (hotspot = the drip, lower right)
const BUCKET = 'url("data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">' +
  '<g stroke="#000" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round">' +
  '<path d="M3 11l7-7 8 8-7 7z" fill="#fff"/>' +
  '<path d="M3 11c3 1 9 1.5 15 1" fill="none"/>' +
  '<path d="M7.5 7.5L4.5 2.5" fill="none"/>' +
  '<path d="M18 12c1.5 2.5 3.5 5 3.5 7a1.75 1.75 0 0 1-3.5 0c0-2 .3-4 0-7z" fill="#4f46e5"/></g></svg>') + '") 20 21, crosshair';
let pendingMove = null;
cv.addEventListener('pointermove', ev => {
  if (ev.pointerType !== 'mouse' || ev.buttons) { cv.style.cursor = ''; if (hover) { hover = null; showPreview(); } return; }
  if (!pendingMove) requestAnimationFrame(() => {
    const e = pendingMove; pendingMove = null;
    const h = colorsVisible() ? pick(e) : null, er = e.shiftKey || e.altKey;
    cv.style.cursor = h ? BUCKET : '';
    if ((h && hover && h.e === hover.e && h.f === hover.f && er === hoverErase) || (!h && !hover)) return;
    hover = h; hoverErase = er;
    showPreview();
  });
  pendingMove = ev;
});
cv.addEventListener('pointerleave', () => { cv.style.cursor = ''; if (hover) { hover = null; showPreview(); } });
addEventListener('keydown', ev => { if (ev.key === 'Escape') chain = null; });
addEventListener('keydown', ev => { if ((ev.key === 'Shift' || ev.key === 'Alt') && hover && !hoverErase) { hoverErase = true; showPreview(); } });
addEventListener('keyup', ev => { if ((ev.key === 'Shift' || ev.key === 'Alt') && hover && hoverErase) { hoverErase = false; showPreview(); } });

// ---------------- palette + gradient editor ----------------
const pal = document.getElementById('pal'), bar = document.getElementById('bar');
GR.forEach((_, g) => {
  const d = document.createElement('div');
  d.addEventListener('click', () => { handPicked = true; clearBrush = false; selectGradient(g); });
  pal.appendChild(d);
});
// "clear" swatch (user, 2026-12-07: "add a clear gradient option"; chose: a palette swatch that paints edges back
// to unpainted, like an eraser brush). The editor keeps showing the last real gradient while it's picked.
let clearBrush = false;
const clearSw = document.createElement('div');
clearSw.className = 'clear'; clearSw.dataset.tip = 'Clear: paint edges back to nothing'; clearSw.setAttribute('aria-label', 'Clear (erase)');
clearSw.addEventListener('click', () => { clearBrush = true; renderPalette(); saveSoon(); });
pal.appendChild(clearSw);
function selectGradient(g) {
  cur = g; clearBrush = false;
  const st = [...GR[g].stops].sort((a, b) => a.p - b.p);
  sel = st.find(x => x.v > .3) || st[0];   // open the picker on a stop you can see
  renderPalette(); renderBar(); renderPicker();
  if (hover) showPreview();
}
function renderPalette() {
  [...pal.children].forEach((d, g) => {
    if (g >= GR.length) { d.classList.toggle('on', clearBrush); return; }
    d.style.background = cssGradient(GR[g]); d.classList.toggle('on', g === cur && !clearBrush);
  });
  document.getElementById('editor')?.classList.toggle('dim', clearBrush);
}
function renderBar() {
  bar.style.background = cssGradient(GR[cur]);
  bar.querySelectorAll('.stop').forEach(n => n.remove());
  for (const s of GR[cur].stops) {
    const n = document.createElement('div');
    n.className = 'stop' + (s === sel ? ' on' : '') + (s.gone ? ' gone' : '');
    n.style.left = (s.p * 100) + '%';
    n.style.background = toHex(hsv2rgb(s.h, s.s, s.v));
    n.addEventListener('pointerdown', ev => { ev.stopPropagation(); dragStop(s, ev); });
    bar.appendChild(n);
  }
}
let recolorQueued = false;
function gradientEdited() {
  rebuildLUT(cur);
  renderPalette(); renderBar(); saveSoon();
  if (!recolorQueued) { recolorQueued = true; requestAnimationFrame(() => { recolorQueued = false; showPreview(); }); }
}
function dragStop(s, ev) {
  sel = s; renderBar(); renderPicker();
  const r = bar.getBoundingClientRect(), y0 = ev.clientY;
  const move = e => {
    s.p = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    s.gone = GR[cur].stops.length > 2 && Math.abs(e.clientY - y0) > 40;   // drag off the bar to remove
    gradientEdited();
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up);
    if (s.gone) {
      GR[cur].stops = GR[cur].stops.filter(x => x !== s);
      sel = [...GR[cur].stops].sort((a, b) => a.p - b.p)[0];
      renderPicker();
    }
    gradientEdited();
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}
// Backspace / Delete removes the selected stop if it's an internal one (not either end of the gradient)
addEventListener('keydown', e => {
  if ((e.key !== 'Backspace' && e.key !== 'Delete') || e.target.closest?.('input,select,textarea')) return;
  const st = [...GR[cur].stops].sort((a, b) => a.p - b.p), i = st.indexOf(sel);
  if (i <= 0 || i >= st.length - 1) return;
  e.preventDefault();
  GR[cur].stops = GR[cur].stops.filter(x => x !== sel);
  sel = st[i + 1] === st[st.length - 1] ? st[i - 1] : st[i + 1];   // next internal stop if any, else the previous one
  renderPicker(); gradientEdited();
});
bar.addEventListener('pointerdown', ev => {         // click the bar: new stop there, in the color already there
  const r = bar.getBoundingClientRect(), p = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
  const c = sampleSRGB(GR[cur], p), [h, s, v] = rgb2hsv(c.map(x => x * 255));
  const st = { p, h, s, v, a: c[3] };
  GR[cur].stops.push(st);
  gradientEdited();
  dragStop(st, ev);
});

// color picker (after gradient_designer.html's HSB mode: hue across, saturation up, brightness and opacity strips):
// the kit's cgsUI.colorPicker, which was taken from this app (user, 2026-12-07: "Make this part of color picker panel
// standard ui"). It edits the selected stop in place; its flings are handed back here (onFling) so they drift as stops' drifts.
let cp = null;
function renderPicker() { if (cp) cp.set(sel); }
// ---------------- momentum (user, 2026-12-07): the 4D pad, the view and the colour pickers keep moving after a
// fling, with no decay, at a capped speed; Space freezes / unfreezes every animation ----------------
const MAX_PAD = .3, MAX_COL = .3, MAX_ORBIT = .7;     // top speeds: pad and colours in fractions / s, view in rad / s
let frozen = false;
const cap = (vx, vy, m) => { const s = Math.hypot(vx, vy); return s > m ? [vx * m / s, vy * m / s] : [vx, vy]; };
// velocity of a drag from its last ~100 ms of samples [t, x, y]
function flingVel(samples) {
  const n = samples.length; if (n < 2) return [0, 0];
  const last = samples[n - 1]; let i = n - 2;
  while (i > 0 && last[0] - samples[i][0] < 100) i--;
  const a = samples[i], dt = (last[0] - a[0]) / 1000;
  if (dt <= 0 || performance.now() - last[0] > 120) return [0, 0];   // held still before letting go: stop
  return [(last[1] - a[1]) / dt, (last[2] - a[2]) / dt];
}
const bounce = (x, v) => x < 0 ? [-x, Math.abs(v)] : x > 1 ? [2 - x, -Math.abs(v)] : [x, v];
// colour drifts: a stop keeps moving in hue / saturation (the square) or brightness (the slider)
const drifts = new Map();             // stop -> {g, vh, vs, vv, va}, oldest first (va: opacity)
const MAX_DRIFTS = 2;
// flings on the picker (cgsUI.momentum inside the kit: speed over the last 400 ms, no minimum speed, so very slow flings
// drift too; user 2026-12-07: "no friction and slow flings"). A drift keeps its speed until that control is pressed again.
const PART = { sq: ['vh', 'vs'], tone: ['vv'], alpha: ['va'] };
cp = cgsUI.colorPicker({
  el: document.getElementById('picker'), color: sel, maxSpeed: MAX_COL, momentum: true,   // flings drift (user asked, 2026-12-07)
  onInput: () => gradientEdited(),
  onGrab(part) {
    const d = drifts.get(sel); if (!d) return;
    PART[part].forEach(k => { d[k] = 0; });
    if (!d.vh && !d.vs && !d.vv && !d.va) drifts.delete(sel);
  },
  onFling(part, v) {
    const s0 = sel, dd = drifts.get(s0) || { g: cur, vh: 0, vs: 0, vv: 0, va: 0 };
    Object.assign(dd, v);
    // at most MAX_DRIFTS stops drift at once, across all gradients (user, 2026-12-07): a new fling stops the oldest
    drifts.delete(s0); drifts.set(s0, dd);
    while (drifts.size > MAX_DRIFTS) drifts.delete(drifts.keys().next().value);
    return false;                                    // the drift runs here (stepDrifts), not in the kit
  },
});
function stepDrifts(dt) {
  if (!drifts.size) return;
  const touched = new Set();
  drifts.forEach((d, s) => {
    if (!GR[d.g] || !GR[d.g].stops.includes(s)) { drifts.delete(s); return; }   // stop removed / gradients replaced
    s.h = ((s.h + d.vh * dt) % 1 + 1) % 1;                                      // hue wraps round
    [s.s, d.vs] = bounce(s.s + d.vs * dt, d.vs);
    [s.v, d.vv] = bounce(s.v + d.vv * dt, d.vv);
    if (d.va) [s.a, d.va] = bounce((s.a ?? 1) + d.va * dt, d.va);
    touched.add(d.g);
  });
  touched.forEach(g => rebuildLUT(g));
  renderPalette();
  if (touched.has(cur)) { renderBarColors(); if (drifts.has(sel)) renderPicker(); }
  saveSoon();
}
function renderBarColors() {        // cheaper than renderBar: just recolour the bar and its stop dots
  bar.style.background = cssGradient(GR[cur]);
  const dots = bar.querySelectorAll('.stop');
  GR[cur].stops.forEach((s, i) => { if (dots[i]) dots[i].style.background = toHex(hsv2rgb(s.h, s.s, s.v)); });
}

// ---------------- lil-gui ----------------
const gui = new GUI({ container: document.getElementById('gui'), title: '4DLO' });
const groupChoices = () => ({ ...Object.fromEntries(GROUPS.map((g, i) => [g.name, i])   /* no orders (user, 2026-12-07) */), 'general group…': GENERAL });
// Choosing a group sets a preset: every orbit of edges under it in a different color (user, 2026-12-07).
// Orbit k gets gradient k mod 5 and, of that gradient, slice floor(k/5) of ceil(orbits/5), so no two orbits match.
// Edges the original model left empty stay empty (user, 2026-12-07: "the original had an empty color? Enforce that"),
// and an orbit made of cycles gets one copy of its gradient around each cycle.
// Many orbits (more than the gradients): keep it simple (user, 2026-12-07; see notes/preset-colors.md). The orbits are
// organized into subgroups: the orbits of a bigger group from the menu or the catalog (one containing the active
// group, with at most as many orbits as there are gradients, as many as possible). Each subgroup gets one whole
// primary gradient; the orbits inside it are told apart by a "beat": the same gradient, shifted by i/m of its length,
// so as it rolls they light up one after another.
const SUPER = new WeakMap();
function subgroupsOf(orbs) {
  const grp = activeGroup(), NG = GR.length;
  if (SUPER.has(grp) && SUPER.get(grp).n === orbs.length) return SUPER.get(grp).lab;
  const mine = new Set(grp.elements.map(p => p.join(',')));
  let best = null;
  for (const G of [...GROUPS, ...catGroups()]) {
    if (G.elements.length <= grp.elements.length || G.elements.length % grp.elements.length) continue;
    const keys = new Set(G.elements.map(p => p.join(',')));
    if ([...mine].some(k => !keys.has(k))) continue;
    const lab = new Array(96).fill(-1);
    edgeOrbits(G.elements).forEach((o, i) => o.forEach(e => { lab[e] = i; }));
    const used = [...new Set(orbs.map(o => lab[o[0]]))];
    if (used.length > NG || used.length < 2) continue;
    if (!best || used.length > best.n || (used.length === best.n && G.elements.length < best.order))
      best = { n: used.length, order: G.elements.length, lab: orbs.map(o => used.indexOf(lab[o[0]])) };
  }
  // no such group: consecutive runs of orbits
  const lab = best ? best.lab : orbs.map((_, k) => Math.floor(k * NG / orbs.length));
  SUPER.set(grp, { n: orbs.length, lab });
  return lab;
}
function groupPreset() {
  const blank = activeGroup().blank || new Set();
  const orbs = edgeOrbits(groupEls()).filter(o => !blank.has(o[0]));
  const NG = GR.length;
  // few orbits: one gradient each; many: subgroups, one gradient each, a beat within
  const sub = orbs.length <= NG ? orbs.map((_, k) => k) : subgroupsOf(orbs);
  const size = new Map(), rank = orbs.map((_, k) => { const n = size.get(sub[k]) || 0; size.set(sub[k], n + 1); return n; });
  let out = new Array(96).fill(null);
  orbs.forEach((o, k) => {
    const g = sub[k] % NG, beat = rank[k] / size.get(sub[k]);
    const cyc = orbitCycle({ e: o[0], f: false });
    if (cyc) {
      const before = out; out = paintLinks(out, cyc, g);
      if (beat) out.forEach((p, e) => { if (p && p !== before[e]) out[e] = { ...p, s: p.s + beat }; });
      return;
    }
    for (const [e, f] of orbit(groupEls(), o[0], false)) out[e] = { g, f, s: beat, c: 1, m: swapsEnds(e) };
  });
  PAINT = out; hover = null; lastPlaced = null; lastTap = null; chain = null; handPicked = false;
  showPreview(); record();
}
const groupCtl = gui.add(P, 'group', groupChoices()).onChange(v => {
  if (v === GENERAL) { openGeneral(); return; }               // the painting stays until a group is picked in the list
  lastMenu = v; genPick = null; closeGeneral(); groupPreset();
});
groupCtl.domElement.classList.add('nolabel');   // no label, centred (user, 2026-12-07)
const genPanel = document.getElementById('genpanel'), genList = document.getElementById('genlist');
function renderGeneral() {
  genList.replaceChildren(...catGroups().map((g, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'gen' + (i === genPick ? ' on' : '');
    // order · number of edge orbits, short, at the right of the row, shown only while hovering it (user, 2026-12-07)
    b.innerHTML = `<span>${g.name}</span><span class="ord">${g.order} · ${g.orbits}</span>`;
    b.onclick = () => { genPick = i; renderGeneral(); groupPreset(); b.blur(); };
    return b;
  }));
  genList.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}
function openGeneral() {
  const gp = document.querySelector('.cpanel[data-key=group]');   // the list lives on the group panel: open it
  if (gp && gp.classList.contains('collapsed')) { setCollapsed(gp, false); arrangeIcons(); saveSoon(); }
  renderGeneral(); genPanel.hidden = false;
  requestAnimationFrame(() => genPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
}
function closeGeneral() { genPanel.hidden = true; }
document.getElementById('genclose').onclick = e => {      // dismiss: back to the menu's last other group
  e.currentTarget.blur(); closeGeneral();
  const had = genPick !== null; genPick = null; P.group = lastMenu; groupCtl.updateDisplay();
  if (had) groupPreset();
};
// rolling is always on at the default speed; its toggle and speed slider are hidden, and so is the Animate heading
// (user, 2026-12-07: "hide animate toggle and speed. set to default"). The "link edges" toggle is gone too (user,
// 2026-12-07: "remove link edges toggle -- we'll make a tool"): P['link edges'] stays false, so hand-built chains are
// off until that tool exists; one gradient per cycle no longer depends on it.
// 4D rotation, as a plain row of the panel (no folder; user, 2026-12-07): "q•[]" with the pad as [], meaning each
// vertex q is placed at q·offset; clicking the q flips it to "[]•q" (offset·q). This replaced "multiplying on the".
// One square pad for both rolls: x = roll 1000 to 0100, y (up) = roll 1000 to 1111; each corner is labelled with
// where the vertex 1000 goes there (the offset quaternion itself, scaled to whole numbers; a bar marks a minus sign)
const pad = document.createElement('div'); pad.id = 'rollpad';
pad.setAttribute('role', 'slider'); pad.setAttribute('aria-label', 'Rotate in 4D'); pad.tabIndex = 0;
pad.innerHTML = '<div class="knob"></div>' + ['bl', 'br', 'tl', 'tr'].map(c => `<span class="${c}"></span>`).join('');
const rotRow = document.createElement('div'); rotRow.id = 'rotrow';
const qBtn = document.createElement('button'); qBtn.type = 'button'; qBtn.className = 'qside';
qBtn.dataset.tip = 'Click to multiply on the other side';
function renderSide() {
  const right = P['multiplying on the'] === 'right';
  qBtn.textContent = right ? 'q•' : '•q';
  qBtn.setAttribute('aria-label', right ? 'Vertices multiplied on the right by the offset (q•offset); click for offset•q' : 'Vertices multiplied on the left by the offset (offset•q); click for q•offset');
  rotRow.classList.toggle('left', !right);
}
qBtn.onclick = () => { P['multiplying on the'] = P['multiplying on the'] === 'right' ? 'left' : 'right'; renderSide(); relayout(); qBtn.blur(); saveSoon(); };
rotRow.append(qBtn, pad); renderSide();
const qLabel = q => { const m = Math.max(...q.map(Math.abs)); return q.map(x => { const n = Math.round(x / m * 1e3) / 1e3;
  return Math.abs(n) === 1 ? (n < 0 ? '<span class="neg">1</span>' : '1') : Math.abs(n) < 1e-6 ? '0' : (Math.round(n * 100) / 100); }).join(''); };
function cornerLabels() {
  const keep = [P['roll 1000 to 0100 by'], P['roll 1000 to 1111 by']];
  for (const [c, x, y] of [['bl', 0, 0], ['br', 1, 0], ['tl', 0, 1], ['tr', 1, 1]]) {
    [P['roll 1000 to 0100 by'], P['roll 1000 to 1111 by']] = [x, y];
    pad.querySelector('.' + c).innerHTML = qLabel(offsetQ());
  }
  [P['roll 1000 to 0100 by'], P['roll 1000 to 1111 by']] = keep;
}
function renderPad() {
  const k = pad.firstChild;
  k.style.left = (P['roll 1000 to 0100 by'] * 100) + '%'; k.style.top = ((1 - P['roll 1000 to 1111 by']) * 100) + '%';
  qPlace?.();                      // keep the 1000 -> q box near the knob (set once the box exists; var: no TDZ)
}
var qPlace = null;
let layoutQueued = false;            // relayout at most once a frame, however fast pointer events come
function relayoutSoon() { if (!layoutQueued) { layoutQueued = true; requestAnimationFrame(() => { layoutQueued = false; relayout(); }); } }
let padVel = [0, 0], padSamples = [];
function setPad(e) {
  const r = pad.getBoundingClientRect(), cl = v => Math.max(0, Math.min(1, v));
  P['roll 1000 to 0100 by'] = cl((e.clientX - r.left) / r.width);
  P['roll 1000 to 1111 by'] = cl(1 - (e.clientY - r.top) / r.height);
  padSamples.push([performance.now(), P['roll 1000 to 0100 by'], P['roll 1000 to 1111 by']]); if (padSamples.length > 30) padSamples.shift();
  renderPad(); relayoutSoon(); saveSoon();
}
let padDrag = false;
pad.addEventListener('pointerdown', e => { padDrag = true; padVel = [0, 0]; padSamples = []; pad.setPointerCapture(e.pointerId); setPad(e); showQBox(); });
pad.addEventListener('pointermove', e => { if (padDrag) setPad(e); });
pad.addEventListener('pointerup', () => {
  padDrag = false;
  const v = cap(...flingVel(padSamples), MAX_PAD);
  padVel = Math.hypot(...v) < .01 ? [0, 0] : v;
  showQBox();
});
pad.addEventListener('keydown', e => {
  const d = { ArrowRight: [.02, 0], ArrowLeft: [-.02, 0], ArrowUp: [0, .02], ArrowDown: [0, -.02] }[e.key];
  if (!d) return;
  e.preventDefault();
  P['roll 1000 to 0100 by'] = Math.max(0, Math.min(1, P['roll 1000 to 0100 by'] + d[0]));
  P['roll 1000 to 1111 by'] = Math.max(0, Math.min(1, P['roll 1000 to 1111 by'] + d[1]));
  renderPad(); relayoutSoon(); saveSoon();
});
function stepPad(dt) {
  if (padDrag || (!padVel[0] && !padVel[1])) return;
  [P['roll 1000 to 0100 by'], padVel[0]] = bounce(P['roll 1000 to 0100 by'] + padVel[0] * dt, padVel[0]);
  [P['roll 1000 to 1111 by'], padVel[1]] = bounce(P['roll 1000 to 1111 by'] + padVel[1] * dt, padVel[1]);
  renderPad(); relayout(); saveSoon();
}
// While the pad is at rest (not flung, or frozen with Space), four little boxes over it say where 1000 goes now
// and take a new place (user, 2026-12-07: "populated with current coords; four little text boxes, no delimiters"):
// each entry 1, -1, -, +, 0 (or a decimal); Enter moves the knob there (or to the nearest point the pad reaches).
const qRow = document.createElement('div'); qRow.id = 'qrow';
const QTIP = 'Where 1000 goes: 1, -1, - (−½), + (½), 0 or a decimal in each box; Enter normalizes it onto the 3-sphere and moves the knob there';
qRow.innerHTML = '<span>1000 →</span>' + [0, 1, 2, 3].map(k => `<input type="text" inputmode="text" autocomplete="off" spellcheck="false" maxlength="5" aria-label="Where 1000 goes, entry ${k + 1}" data-tip="${QTIP}">`).join('');
const qBoxes = [...qRow.querySelectorAll('input')];
const qFocused = () => qBoxes.includes(document.activeElement);
// the current place of 1000, written the way the boxes take it: halves as - / +, units as 1 / -1, else decimals
function fillQ() {
  if (qFocused()) return;
  const o = offsetQ();
  qBoxes.forEach((b, k) => { b.value = qFmt(o[k]); });
}
function qFmt(x) { return Math.abs(x) < .005 ? '0' : Math.abs(Math.abs(x) - 1) < .005 ? (x < 0 ? '-1' : '1') : Math.abs(Math.abs(x) - .5) < .005 ? (x < 0 ? '-' : '+') : x.toFixed(2).replace(/^(-?)0\./, '$1.'); }
// The boxes float over the pad (user, 2026-12-07): they show while the pad is at rest (or frozen) and the pointer is
// on the pad or the boxes; they go when the pointer moves away, or after 4 s with nothing happening.
let qOver = false, qIdle = null;
const padAtRest = () => frozen || (!padDrag && !padVel[0] && !padVel[1]);
function qPoke() { clearTimeout(qIdle); qIdle = setTimeout(() => { if (qFocused()) document.activeElement.blur(); qRow.hidden = true; }, 4000); }
function showQBox() {
  const on = padAtRest() && (qOver || qFocused());
  if (on && qRow.hidden) { fillQ(); qPoke(); }
  qRow.hidden = !on;
  if (!on) clearTimeout(qIdle); else placeQ();
}
// the box sits near the knob but clear of it (user, 2026-12-08): just above it when the knob is in the pad's lower half,
// just below it otherwise, kept inside the 4D rotation panel
function placeQ() {
  if (qRow.hidden) return;
  const body = qRow.offsetParent; if (!body) return;
  const br = body.getBoundingClientRect(), kr = pad.firstChild.getBoundingClientRect(), pr = pad.getBoundingClientRect();
  const ky = (kr.top + kr.bottom) / 2 - br.top, h = qRow.offsetHeight, gap = 16;
  let top = (kr.top + kr.bottom) / 2 > (pr.top + pr.bottom) / 2 ? ky - gap - h : ky + gap;
  top = Math.max(0, Math.min(body.clientHeight - h, top));
  qRow.style.top = top + 'px'; qRow.style.bottom = 'auto';
}
qPlace = placeQ;
for (const el of [pad, qRow]) {
  el.addEventListener('pointerenter', () => { qOver = true; showQBox(); });
  el.addEventListener('pointerleave', e => {
    if (e.relatedTarget && (pad.contains(e.relatedTarget) || qRow.contains(e.relatedTarget))) return;
    qOver = false; if (qFocused()) document.activeElement.blur(); showQBox();
  });
  el.addEventListener('pointermove', () => { if (!qRow.hidden) qPoke(); });
}
// - and + are halves, as fillQ writes them; whatever is typed is then normalized onto the unit 3-sphere (user, 2026-12-07)
const qVal = t => t === '-' ? -.5 : t === '+' ? .5 : /^[-+]?(\d+\.?\d*|\.\d+)$/.test(t) ? parseFloat(t) : NaN;
function moveToQ(q) {
  const n = Math.hypot(...q), tq = q.map(x => x / n);
  const err = (x, y) => { [P['roll 1000 to 0100 by'], P['roll 1000 to 1111 by']] = [x, y]; const o = offsetQ(); return Math.min(...[1, -1].map(sg => Math.hypot(...o.map((c, k) => c - sg * tq[k])))); };
  const keep = [P['roll 1000 to 0100 by'], P['roll 1000 to 1111 by']];
  let best = [0, 0, Infinity];
  for (let i = 0; i <= 60; i++) for (let j = 0; j <= 60; j++) { const e = err(i / 60, j / 60); if (e < best[2]) best = [i / 60, j / 60, e]; }
  for (let st = 1 / 120; st > 1e-5; st /= 2) for (const [dx, dy] of [[st, 0], [-st, 0], [0, st], [0, -st]]) {
    const x = Math.max(0, Math.min(1, best[0] + dx)), y = Math.max(0, Math.min(1, best[1] + dy)), e = err(x, y);
    if (e < best[2]) best = [x, y, e];
  }
  [P['roll 1000 to 0100 by'], P['roll 1000 to 1111 by']] = keep;
  return best;
}
qBoxes.forEach(b => {
  b.addEventListener('input', qPoke);
  b.addEventListener('focus', () => b.select());
  b.addEventListener('blur', () => setTimeout(() => { showQBox(); if (!qFocused()) fillQ(); }, 0));
  b.addEventListener('keydown', e => {
    e.stopPropagation();                // typing here never triggers the app's keys (Space, Backspace...)
    if (e.key !== 'Enter') return;
    let q = qBoxes.map(x => qVal(x.value.trim()));
    if (!q.every(Number.isFinite) || !q.some(x => x)) { toast('Each box: 1, -1, -, + or 0'); return; }
    const qn = Math.hypot(...q); q = q.map(x => x / qn);          // always onto S³: the boxes show the normalized point
    qBoxes.forEach((x, k) => { x.value = qFmt(q[k]); });
    const [x, y, er] = moveToQ(q);
    P['roll 1000 to 0100 by'] = x; P['roll 1000 to 1111 by'] = y; padVel = [0, 0];
    renderPad(); relayout(); saveSoon();
    if (er > 1e-3) toast('Moved to the nearest point the pad reaches');
  });
});
document.getElementById('rotbody').append(rotRow, qRow);   // its own collapsible panel (user, 2026-12-07)
cornerLabels(); renderPad();
function clearAll() { PAINT = new Array(96).fill(null); hover = null; lastPlaced = null; chain = null; handPicked = false; showPreview(); record(); }
function relayout() { layoutWithRadii(shownRadius.map(x => x ? {} : null)); }

// ---------------- copy state (Cmd/Ctrl-Option-C) ----------------
const r4 = x => Math.round(x * 1e4) / 1e4;
// paint record <-> state array [g, f] or [g, f, s, c], plus a 5th entry 1 when reflected in the middle (m)
const encPaint = p => !p ? 0 : p.m ? [p.g, p.f ? 1 : 0, r4(p.s ?? 0), r4(p.c ?? 1), 1]
  : (p.c && p.c !== 1) || p.s ? [p.g, p.f ? 1 : 0, r4(p.s ?? 0), r4(p.c ?? 1)] : [p.g, p.f ? 1 : 0];   // s kept even for a whole gradient (beats)
const decPaint = p => p ? { g: p[0], f: !!p[1], s: p[2] ?? 0, c: p[3] ?? 1, m: !!p[4] } : null;
function collectState() {
  return {
    app: APP, saved: new Date().toISOString(), url: location.href,
    group: activeGroup().name,
    roll: [r4(P['roll 1000 to 0100 by']), r4(P['roll 1000 to 1111 by'])], side: P['multiplying on the'],
    gradient: cur, lastPlaced,
    gradients: GR.map(gr => [...gr.stops].sort((a, b) => a.p - b.p).map(s => (s.a ?? 1) < 1 ? [r4(s.p), toHex(hsv2rgb(s.h, s.s, s.v)), r4(s.a)] : [r4(s.p), toHex(hsv2rgb(s.h, s.s, s.v))])),   // 3rd entry: opacity, only when not solid
    paint: PAINT.map(encPaint),
    rolling: P.roll, rollSpeed: P['roll speed'],
    camera: { pos: camera.position.toArray().map(r4), target: controls.target.toArray().map(r4), up: camera.up.toArray().map(r4) },
  };
}
function applyState(o) {
  if (o.group === 'hypercube') o = { ...o, group: 'compound of three hypercubes' };   // renamed 2026-12-07; old saved states still load
  if (o.group === 'all cycles') o = { ...o, group: 'cycles' };                           // renamed 2026-12-07
  // groups removed 2026-12-08 (same pattern as a larger group; then the rotation rule: largest rotation group per pattern)
  const DROPPED = { 'twentyfourcell ^o': '±1/2 [O × O]', '± [T × T]': 'twentyfourcell', '±1/3 [T × T]': 'compound of three hypercubes',
    '±1/2 [O × O] · 2': '±1/2 [O × O]', '±1/6 [O × O] · 2': '±1/6 [O × O]', '±1/24 [O × O] · 2': '±1/24 [O × O]', '+1/24 [O × O] · 2': '+1/24 [O × O]',
    '±1/12 [T × T̄] · 2': '±1/24 [O × O] ^o', '±1/2 [D8̄ × D8̄] · 2': 'rotations of ±1/2 [D8̄ × D8̄] · 2', '±1/4 [D8 × D8̄] · 2': 'rotations of ±1/4 [D8 × D8̄] · 2' };
  if (o.group in DROPPED) o = { ...o, group: DROPPED[o.group] };                           // removed 2026-12-08: same edge action, larger group
  if (o.gradients) { GR = o.gradients.slice(0, DEFAULT_GRADIENTS.length).map(st => ({ stops: st.map(([p, h, a]) => mkStop(p, h, a ?? 1)) })); GR.forEach((_, g) => rebuildLUT(g)); }
  const gi = GROUPS.findIndex(g => g.name === o.group), ci = gi < 0 ? catGroups().findIndex(g => g.name === o.group) : -1;
  if (gi >= 0) { P.group = lastMenu = gi; genPick = null; closeGeneral(); }
  else if (ci >= 0) { P.group = GENERAL; genPick = ci; openGeneral(); }
  if (o.roll) [P['roll 1000 to 0100 by'], P['roll 1000 to 1111 by']] = o.roll;
  if (o.side) P['multiplying on the'] = o.side;
  if (o.paint) PAINT = o.paint.map(decPaint);
  chain = null;
  if (o.camera) { camera.up.fromArray(o.camera.up || [0, 1, 0]).normalize(); camera.position.fromArray(o.camera.pos); controls.target.fromArray(o.camera.target); controls.update(); }
  gui.controllersRecursive().forEach(c => c.updateDisplay()); renderPad(); renderSide();
  if ('lastPlaced' in o) lastPlaced = o.lastPlaced;
  hover = null;
  selectGradient(o.gradient ?? 0);
  layoutTubes(); shownRadius = PAINT.map(x => !!x); showPreview();
  if (!PAINT.some(Boolean)) groupPreset();          // never load an empty painting (user, 2026-12-07): the group's preset instead
}
const toastEl = document.getElementById('toast');
let toastT;
function toast(msg) { toastEl.textContent = msg; toastEl.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('show'), 1400); }
async function copyState() {
  const d = new Date();
  const text = `4DLO state (${d.toLocaleDateString()} ${d.toLocaleTimeString()}):\n` + JSON.stringify(collectState());
  try { await navigator.clipboard.writeText(text); toast('State copied to clipboard'); }
  catch (e) { prompt('Copy this state:', text); }
}
addEventListener('keydown', e => {
  if (e.code === 'KeyC' && e.altKey && (e.metaKey || e.ctrlKey)) { e.preventDefault(); copyState(); }
});
window.fourDLO = { collectState, applyState, copyState, GROUPS };

// ---------------- panel: saved / loaded paintings ----------------
// (The per-group icon buttons were removed: user, 2026-12-07, "remove the presets from the panel. keep the drop down
// group menu".) Each painting has an x that deletes it; they're kept in localStorage. The panel hides when empty.
const presets = document.getElementById('presets'), PANEL_KEY = APP + '-panel';
const store = (() => { try { return JSON.parse(localStorage.getItem(PANEL_KEY)) || {}; } catch { return {}; } })();
store.items ??= [];
const saveStore = () => { try { localStorage.setItem(PANEL_KEY, JSON.stringify(store)); } catch { toast('Panel too full to remember'); } };
function snapshot(paint, size = 96, far = true) {   // square crop from the middle of the canvas, as a JPEG data URL
  const keepPos = camera.position.clone(), keepT = controls.target.clone(), keepShown = shown;
  if (far) { camera.position.set(19, 6, 9); controls.target.set(0, 0, 0); camera.lookAt(0, 0, 0); }
  colorTubes(paint); renderer.render(scene, camera);
  const c = renderer.domElement, m = Math.min(c.width, c.height) * (far ? .6 : 1), k = document.createElement('canvas');
  k.width = k.height = size;
  k.getContext('2d').drawImage(c, (c.width - m) / 2, (c.height - m) / 2, m, m, 0, 0, size, size);
  if (far) { camera.position.copy(keepPos); controls.target.copy(keepT); camera.lookAt(keepT); }
  colorTubes(keepShown);
  return k.toDataURL('image/jpeg', .85);
}
function item(img, tip, onPick, onX) {
  const b = document.createElement('button'); b.className = 'ib'; b.dataset.tip = tip; b.setAttribute('aria-label', tip);
  b.innerHTML = `<img alt="" src="${img}"><span class="x" aria-label="Remove">×</span>`;
  b.onclick = e => { b.blur(); if (e.target.classList.contains('x')) { onX(); b.remove(); } else onPick(); };
  return b;
}
const showPanel = () => { presets.hidden = !presets.children.length; };
function addPainting(st, thumb, save = true, name = null) {
  const rec = { thumb, state: st }; if (name) rec.name = name;
  presets.appendChild(item(thumb, name || 'Saved painting' + (st.saved ? ', ' + new Date(st.saved).toLocaleString() : ''),
    // picking a preset leaves the panels as they are (user, 2026-12-07: "don't close the panels")
    () => { const s = rec.state; applyState(s.ui ? { ...s, ui: { ...s.ui, collapsed: undefined, openOrder: undefined } } : s); record(); },
    () => { store.items = store.items.filter(x => x !== rec); saveStore(); showPanel(); }));
  if (save) { store.items.push(rec); saveStore(); }
  showPanel();
}
// Stocked once with three presets (user, 2026-12-07: "stock it with three good ones: 24-cell, couple from the group
// menu"): each group's own preset coloring, made at startup; they can be removed like any other.
const STOCK = [['twentyfourcell', '24-cell'], ['compound of three hypercubes', 'Compound of three hypercubes'], ['cycles', 'Cycles']];   // was rightW, dropped from the menu (session F, 2026-12-07)
// Bumping STOCK_V puts back any stocked preset that's missing (once per bump), e.g. to restore deleted ones.
const STOCK_V = 3;
const STOCK_GONE = new Set(['rightW']);   // stocked presets whose group left the menu: removed on the bump
function stockPresets() {
  const keep = { paint: PAINT, group: P.group, lastMenu, genPick }, out = [], have = new Set(store.items.map(r => r.name));
  for (const [g, name] of STOCK) {
    const gi = GROUPS.findIndex(x => x.name === g); if (gi < 0 || have.has(name)) continue;
    P.group = lastMenu = gi; genPick = null; groupPreset();
    const st = collectState(); delete st.saved;
    out.push({ thumb: snapshot(PAINT), state: st, name });
  }
  PAINT = keep.paint; P.group = keep.group; lastMenu = keep.lastMenu; genPick = keep.genPick; showPreview();
  return out;
}
function buildPanel() {
  if ((store.stocked || 0) < STOCK_V) { store.items = store.items.filter(r => !STOCK_GONE.has(r.name)); store.items.unshift(...stockPresets()); store.stocked = STOCK_V; saveStore(); }
  store.items.forEach(rec => addPainting(rec.state, rec.thumb, false, rec.name));
  showPanel();
}

// ---------------- save / load (PNG with the state in a tEXt chunk "4dlo-painter-state"; ui-guidelines) ----------------
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = b => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
const PNG_KEY = APP + '-state', SAVE_KEY = APP + '-savename';
function pngWithState(buf, json) {               // insert a tEXt chunk just before IEND (the last 12 bytes)
  const data = new TextEncoder().encode(PNG_KEY + '\0' + json), body = new Uint8Array(4 + data.length);
  body.set([116, 69, 88, 116]); body.set(data, 4);
  const chunk = new Uint8Array(12 + data.length), dv = new DataView(chunk.buffer);
  dv.setUint32(0, data.length); chunk.set(body, 4); dv.setUint32(8 + data.length, crc32(body));
  const src = new Uint8Array(buf), out = new Uint8Array(src.length + chunk.length);
  out.set(src.subarray(0, src.length - 12)); out.set(chunk, src.length - 12); out.set(src.subarray(src.length - 12), src.length - 12 + chunk.length);
  return out;
}
function stateFromPng(buf) {
  const u = new Uint8Array(buf), dv = new DataView(buf);
  for (let o = 8; o + 8 <= u.length; ) {
    const len = dv.getUint32(o), type = String.fromCharCode(...u.subarray(o + 4, o + 8));
    if (type === 'tEXt') {
      const t = new TextDecoder().decode(u.subarray(o + 8, o + 8 + len)), z = t.indexOf('\0');
      if (t.slice(0, z) === PNG_KEY) return JSON.parse(t.slice(z + 1));
    }
    if (type === 'IEND') break;
    o += 12 + len;
  }
  return null;
}
const pngBlob = () => new Promise(res => {
  colorTubes(PAINT); renderer.render(scene, camera);          // committed painting, no hover preview
  renderer.domElement.toBlob(async b => res(new Blob([pngWithState(await b.arrayBuffer(), JSON.stringify(collectState()))], { type: 'image/png' })), 'image/png');
});
// "Save as tubing lengths" (user, 2026-12-07): a text file with the length of every edge's arc as shown (the
// stereographic image of a great-circle arc is a circular arc, or a straight segment), its bending radius and
// angle, and how the edges connect at the 24 vertices. Units: the projection's unit sphere (the points of S^3 with
// first coordinate 0 land at distance 1 from the centre); scale to taste.
function tubingText() {
  const off = offsetQ(), P3 = VERTS.map(v => stereo(place(v, off)));
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = a => Math.hypot(...a);
  const f = (x, n = 4) => Number.isFinite(x) ? x.toFixed(n) : 'inf';
  const vName = i => 'V' + String(i + 1).padStart(2, '0'), eName = e => 'E' + String(e + 1).padStart(2, '0');
  const qs = q => q.map(x => (x < 0 ? '-' : '+') + (Math.abs(x) === 1 ? '1' : Math.abs(x) === .5 ? '½' : '0')).join(' ');
  const lines = [], d = new Date();
  lines.push('4DLO tubing lengths', `${d.toLocaleDateString()} ${d.toLocaleTimeString()}`,
    `group: ${activeGroup().name}; 4D rotation: roll 1000→0100 ${r4(P['roll 1000 to 0100 by'])}, roll 1000→1111 ${r4(P['roll 1000 to 1111 by'])}, ${P['multiplying on the'] === 'right' ? 'q•offset' : 'offset•q'}`,
    'Units: the unit sphere of the stereographic projection. Each edge is a circular arc (or a straight piece, radius "straight").',
    '', 'EDGES', ['edge', 'from', 'to', 'length', 'radius', 'angle°', 'painted'].join('\t'));
  let total = 0;
  EDGES.forEach(([a, b], e) => {
    const p = place(VERTS[a], off), q = place(VERTS[b], off), A = P3[a], B = P3[b];
    const M = stereo(norm4(p.map((x, k) => x + q[k])));                      // image of the arc's midpoint
    let L, R, ang;
    const u = sub(A, M), v = sub(B, M), cosM = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (len(u) * len(v));
    if (![A, B, M].every(x => x.every(Number.isFinite)) || Math.max(len(A), len(B), len(M)) > 1e3) { L = R = ang = Infinity; }
    else if (cosM < -1 + 1e-9) { L = len(sub(A, B)); R = Infinity; ang = 0; }                // straight
    else {
      const th = 2 * (Math.PI - Math.acos(Math.max(-1, Math.min(1, cosM))));       // central angle (inscribed angle at M)
      R = len(sub(A, B)) / (2 * Math.sin(Math.min(th, 2 * Math.PI - th) / 2) || 1); L = R * th; ang = th * 180 / Math.PI;
    }
    if (Number.isFinite(L)) total += L;
    const pt = PAINT[e];
    lines.push([eName(e), vName(a), vName(b), f(L), Number.isFinite(R) ? f(R) : (L === Infinity ? 'inf' : 'straight'), f(ang, 2),
      pt ? `gradient ${pt.g + 1}${pt.f ? ', reversed' : ''}` : '-'].join('\t'));
  });
  lines.push('', `total length\t${f(total)}`, '', 'VERTICES (each meets 8 edges)', ['vertex', 'quaternion', 'x', 'y', 'z', 'edges'].join('\t'));
  VERTS.forEach((v, i) => {
    const es = EDGES.map((ed, e) => ed.includes(i) ? `${eName(e)}→${vName(ed[0] === i ? ed[1] : ed[0])}` : null).filter(Boolean);
    lines.push([vName(i), qs(v), ...P3[i].map(x => f(x)), es.join(' ')].join('\t'));
  });
  return lines.join('\n') + '\n';
}
const TXT_KEY = APP + '-tubingname';
async function savePicked(kind) {             // fallback (no save picker): plain download with the remembered name
  const isTxt = kind === 'txt', name = localStorage.getItem(isTxt ? TXT_KEY : SAVE_KEY) || (isTxt ? '4dlo-tubing.txt' : '4dlo-painting.png');
  const blob = isTxt ? new Blob([tubingText()], { type: 'text/plain' }) : await pngBlob();
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  if (!isTxt) addPainting(collectState(), snapshot(PAINT, 96, false));
}
const saveMenu = document.getElementById('savemenu');
saveMenu.querySelectorAll('button').forEach(b => b.onclick = () => { saveMenu.hidden = true; savePicked(b.dataset.kind); });
addEventListener('pointerdown', e => { if (!saveMenu.hidden && !e.target.closest('#savemenu,#save')) saveMenu.hidden = true; });
document.getElementById('save').onclick = async e => {
  e.currentTarget.blur();
  const last = localStorage.getItem(APP + '-savekind') || 'png';
  if (window.showSaveFilePicker) {               // open the picker first, while the click still counts as a user gesture
    const PNG = { description: 'PNG image (painting)', accept: { 'image/png': ['.png'] } };
    const TXT = { description: 'Tubing lengths (text)', accept: { 'text/plain': ['.txt'] } };
    const name = last === 'txt' ? (localStorage.getItem(TXT_KEY) || '4dlo-tubing.txt') : (localStorage.getItem(SAVE_KEY) || '4dlo-painting.png');
    let h; try { h = await showSaveFilePicker({ id: APP, suggestedName: name, types: last === 'txt' ? [TXT, PNG] : [PNG, TXT] }); }
    catch (err) { if (err.name !== 'AbortError') toast('Could not save: ' + err.message); return; }
    const isTxt = /\.txt$/i.test(h.name);
    try {
      const w = await h.createWritable(); await w.write(isTxt ? tubingText() : await pngBlob()); await w.close();
      localStorage.setItem(isTxt ? TXT_KEY : SAVE_KEY, h.name); localStorage.setItem(APP + '-savekind', isTxt ? 'txt' : 'png');
      if (!isTxt) addPainting(collectState(), snapshot(PAINT, 96, false));
    }
    catch (err) { toast('Could not save: ' + err.message); }
    return;
  }
  saveMenu.hidden = !saveMenu.hidden;            // Safari / Firefox: pick the kind, the browser picks the folder
};
const loadfile = document.getElementById('loadfile');
document.getElementById('load').onclick = e => { loadfile.click(); e.currentTarget.blur(); };
loadfile.onchange = async () => {
  const f = loadfile.files[0]; loadfile.value = ''; if (!f) return;
  let st = null; try { st = stateFromPng(await f.arrayBuffer()); } catch {}
  if (st) { applyState(st); record(); addPainting(st, snapshot(PAINT, 96, false)); toast('Painting loaded'); } else toast('No 4DLO painting in that file');
};

// ---------------- undo / redo / clear: a history of the painting (edges, current gradient) ----------------
const H = { stack: [], i: -1 }, undoB = document.getElementById('undo'), redoB = document.getElementById('redo');
const paintKey = () => JSON.stringify({ paint: PAINT.map(encPaint), gradient: cur, lastPlaced });
const updUndo = () => { undoB.disabled = H.i <= 0; redoB.disabled = H.i >= H.stack.length - 1; };
function record() {
  const k = paintKey(); if (k === H.stack[H.i]) return;
  H.stack.splice(H.i + 1); H.stack.push(k); if (H.stack.length > 300) H.stack.shift(); H.i = H.stack.length - 1; updUndo(); saveSoon();
}
function stepHistory(d) {
  const j = H.i + d; if (j < 0 || j >= H.stack.length) return;
  H.i = j; const o = JSON.parse(H.stack[j]);
  PAINT = o.paint.map(decPaint); lastPlaced = o.lastPlaced; hover = null; chain = null; lastTap = null;
  selectGradient(o.gradient); showPreview(); updUndo(); saveSoon();
}
undoB.onclick = e => { stepHistory(-1); e.currentTarget.blur(); };
redoB.onclick = e => { stepHistory(1); e.currentTarget.blur(); };
document.getElementById('clear').onclick = e => { clearAll(); e.currentTarget.blur(); };
addEventListener('keydown', e => {
  if (e.code !== 'KeyZ' || !(e.metaKey || e.ctrlKey) || e.altKey || e.target.closest?.('input,select,textarea')) return;
  e.preventDefault(); stepHistory(e.shiftKey ? 1 : -1);
});

// hover tips: the kit's (cgs-ui.js, data-tip; 2 s delay, mouse only)

// ---------------- sound to light (js/sound.js; mic permission is asked on the first click of the mic button) ----------------
// two mic buttons: the top one, and the sound panel's own (the top one hides while that panel is open: index.html CSS);
// the level meter was removed (user, 2026-12-08)
const micBtns = [document.getElementById('mic'), document.getElementById('mic2')], fxRow = document.getElementById('fx');   // sensitivity slider removed (user, 2026-12-07); sens stays .5
// effects: little icons, names in hover tips (kit cgsUI.choices, a UI standard from here, user 2026-12-08); two to a row beside the mic
const fxChoice = cgsUI.choices({ el: fxRow, cols: 2, value: sound.S.effect, onPick: name => { sound.setEffect(name); saveSoon(); },
  items: EFFECTS.map(([name, tipText]) => ({ key: name, icon: EFFECT_ICONS[name], name: name[0].toUpperCase() + name.slice(1), tip: tipText.replace(/^[^:]*:\s*/, '') })) });
micBtns.forEach(b => { b.onclick = () => { sound.toggle(); b.blur(); }; });

// ---------------- view momentum: a fling keeps the view turning, no decay, capped speed (user, 2026-12-07) ----------------
// The fling is a fixed rotation of the camera round the target (angular velocity orbitW, world rad/s), turning camera.up
// with it, so it rolls on over the poles instead of bouncing off them (user, 2026-12-08: "momentum in the orbital
// controller bounces -- should roll continuously"; it used to reflect the polar angle at .05 / π - .05). OrbitControls
// (lib, patched) orbits round the current camera.up, so drags after a roll are relative to the rolled view.
// Speed measured by cgsUI.momentum (no minimum speed), driven here so Space freezes it.
const sph = new THREE.Spherical(), offV = new THREE.Vector3(), upQ = new THREE.Quaternion(), Y_UP = new THREE.Vector3(0, 1, 0);
const orbitW = new THREE.Vector3(), orbitPrevW = new THREE.Vector3(), rightV = new THREE.Vector3(), rotQ = new THREE.Quaternion();
let orbitDragging = false, orbitMoved = 0, orbitLast = null;
const orbitM = cgsUI.momentum();
// spherical angles of the camera in camera.up's frame (as OrbitControls sees them)
const camSph = () => sph.setFromVector3(offV.copy(camera.position).sub(controls.target).applyQuaternion(upQ.setFromUnitVectors(camera.up, Y_UP)));
// [dθ/dt, dφ/dt] -> world angular velocity: θ turns round camera.up, φ round the camera's right axis (up × offset)
function velToW(vt, vp, out = orbitW) {
  offV.copy(camera.position).sub(controls.target).normalize();
  rightV.crossVectors(camera.up, offV); if (rightV.lengthSq() < 1e-12) rightV.setFromMatrixColumn(camera.matrixWorld, 0);
  return out.copy(camera.up).normalize().multiplyScalar(vt).addScaledVector(rightV.normalize(), vp);
}
controls.addEventListener('start', () => {
  orbitDragging = true; orbitPrevW.copy(orbitW); orbitW.set(0, 0, 0); orbitMoved = 0;
  camSph(); orbitLast = [sph.theta, sph.phi]; orbitM.grab(sph.theta, sph.phi);
});
controls.addEventListener('change', () => {
  saveSoon();
  if (!orbitDragging) return;
  camSph(); let th = sph.theta;
  th += Math.round((orbitLast[0] - th) / (2 * Math.PI)) * 2 * Math.PI;      // unwrap round ±π
  orbitMoved += Math.hypot(th - orbitLast[0], sph.phi - orbitLast[1]); orbitLast = [th, sph.phi];
  orbitM.track(th, sph.phi);
});
controls.addEventListener('end', () => {
  orbitDragging = false;
  const flung = orbitM.release(), { vx, vy } = orbitM.velocity; orbitM.stop();   // kit measures (rad / ms); we drive it
  if (orbitMoved < .01) { orbitW.copy(orbitPrevW); return; }                      // a click or a zoom: keep turning
  if (!flung) return;                                                             // held still before letting go: stop
  const v = cap(vx * 1000, vy * 1000, MAX_ORBIT);
  velToW(v[0], v[1]);
});
function stepOrbit(dt) {
  if (orbitDragging) return;
  const w = orbitW.length(); if (!w) return;
  rotQ.setFromAxisAngle(offV.copy(orbitW).divideScalar(w), w * dt);
  offV.copy(camera.position).sub(controls.target).applyQuaternion(rotQ);
  camera.position.copy(controls.target).add(offV);
  camera.up.applyQuaternion(rotQ).normalize();
  camera.lookAt(controls.target);
  saveSoon();
}

// ---------------- Space freezes every animation; Space again lets it go (user, 2026-12-07) ----------------
addEventListener('keydown', e => {
  if (e.code !== 'Space' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input,select,textarea')) return;
  e.preventDefault();
  document.activeElement?.blur?.();
  setFrozen(!frozen);
});
// stop / go button on the file panel: the same toggle as Space (user, 2026-12-07)
const ppBtn = document.getElementById('playpause');
function setFrozen(v) {
  frozen = v; showQBox();
  ppBtn.classList.toggle('frozen', v); ppBtn.setAttribute('aria-pressed', v);
  ppBtn.dataset.tip = v ? 'Go: start the animation again (Space)' : 'Stop the animation (Space)';
  ppBtn.setAttribute('aria-label', ppBtn.dataset.tip);
}
ppBtn.onclick = e => { setFrozen(!frozen); e.currentTarget.blur(); };

// ---------------- collapsible panels (user, 2026-12-07): all but the group menu and save / load; collapsed, each is
// just its small icon, and collapsed ones line up in a row ----------------
const cpanels = [...document.querySelectorAll('.cpanel')];
let openOrder = [];                  // keys of the open panels, most recently opened first
function setCollapsed(p, on) {
  const k = p.dataset.key;
  if (!on && (p.classList.contains('collapsed') || !openOrder.includes(k))) openOrder = [k, ...openOrder.filter(x => x !== k)];
  if (on) openOrder = openOrder.filter(x => x !== k);
  p.classList.toggle('collapsed', on);
  const b = p.querySelector('.ptog'), name = p.dataset.name;
  b.setAttribute('aria-expanded', !on);
  b.dataset.tip = on ? name[0].toUpperCase() + name.slice(1) : 'Hide ' + name; b.setAttribute('aria-label', b.dataset.tip);
}
// Layout (user, 2026-12-07): the closed panels' icons always sit above the open panels, in balanced rows (a run of
// 4 goes 2 + 2, 5 goes 3 + 2); the open panels follow, the most recently opened at the top. Flex `order` plus a
// zero-height row break.
function arrangeIcons() {
  const box = document.getElementById('cpanels');
  box.querySelectorAll('.rowbreak').forEach(x => x.remove());
  const mic = document.getElementById('mic'), soundShut = document.getElementById('soundpanel').classList.contains('collapsed');
  const shut = (soundShut ? [mic] : []).concat(cpanels.filter(p => p.classList.contains('collapsed')));   // the mic is the first icon while the sound panel is closed (user, 2026-12-08)
  const open = cpanels.filter(p => !p.classList.contains('collapsed'))
    .sort((a, b) => (openOrder.indexOf(a.dataset.key) + 99) % 99 - (openOrder.indexOf(b.dataset.key) + 99) % 99);
  let n = 0;
  shut.forEach((p, i) => {
    if (shut.length === 4 && i === 2) { const br = document.createElement('div'); br.className = 'rowbreak'; br.style.order = n++; box.appendChild(br); }
    p.style.order = n++;
  });
  open.forEach(p => { p.style.order = n++; });
}
cpanels.forEach(p => { setCollapsed(p, true);   // default: all closed (user, 2026-12-07)
  p.querySelector('.ptog').onclick = e => { setCollapsed(p, !p.classList.contains('collapsed')); arrangeIcons(); e.currentTarget.blur(); saveSoon(); }; });
arrangeIcons();

// ---------------- persistence (user, 2026-12-07): the painting, gradients, group, rotation, view, panels and sound
// settings survive a reload (localStorage); same JSON as the copied state, plus the UI bits ----------------
const STATE_KEY = APP + '-state';
const baseCollect = collectState;
collectState = () => ({ ...baseCollect(), ui: {
  collapsed: cpanels.filter(p => p.classList.contains('collapsed')).map(p => p.dataset.key),
  effect: sound.S.effect, clear: clearBrush, panelsV: 2,
  padVel: padVel.map(r4), orbitW: orbitW.toArray().map(r4),
  // each gradient stop keeps its own colour drift, across reloads too: [gradient, stop index (sorted), dHue, dSat, dBright]
  openOrder,
  drifts: [...drifts].map(([st, d]) => [d.g, [...GR[d.g].stops].sort((a, b) => a.p - b.p).indexOf(st), r4(d.vh), r4(d.vs), r4(d.vv), r4(d.va || 0)]).filter(x => x[1] >= 0),
} });
const baseApply = applyState;
applyState = o => {
  baseApply(o);
  const u = o.ui; if (!u) return;
  if (u.collapsed && u.panelsV >= 2) cpanels.forEach(p => setCollapsed(p, u.collapsed.includes(p.dataset.key)));
  if (Array.isArray(u.openOrder)) openOrder = u.openOrder.filter(k => cpanels.some(p => p.dataset.key === k && !p.classList.contains('collapsed')));
  arrangeIcons();
  if (u.effect) { sound.setEffect(u.effect); fxChoice.set(sound.S.effect); }
  if (u.clear) { clearBrush = true; renderPalette(); }
  if (u.padVel) padVel = u.padVel.slice();
  if (u.orbitW) orbitW.fromArray(u.orbitW); else if (u.orbitVel) velToW(...u.orbitVel);   // orbitVel: older [dθ, dφ] form
  if (u.drifts) { drifts.clear(); u.drifts.slice(-MAX_DRIFTS).forEach(([g, i, vh, vs, vv, va = 0]) => { const st = GR[g] && [...GR[g].stops].sort((a, b) => a.p - b.p)[i]; if (st) drifts.set(st, { g, vh, vs, vv, va }); }); }
  showQBox();
};
window.fourDLO = { collectState, applyState, copyState, GROUPS };
let saveT = null, restoring = true;
function saveSoon() {
  if (restoring || saveT) return;
  saveT = setTimeout(() => { saveT = null; try { localStorage.setItem(STATE_KEY, JSON.stringify(collectState())); } catch {} }, 800);
}
addEventListener('pagehide', () => { if (restoring) return; clearTimeout(saveT); saveT = null; try { localStorage.setItem(STATE_KEY, JSON.stringify(collectState())); } catch {} });

// ---------------- embedded in a WordPress page (?embed): no title over the view, no site badges ----------------
if (new URLSearchParams(location.search).has('embed')) document.body.classList.add('embed');

// ---------------- go ----------------
resize();
selectGradient(0);
layoutTubes();
showPreview();
buildPanel();
try { const st = JSON.parse(localStorage.getItem(STATE_KEY)); if (st && st.app === APP) applyState(st); } catch {}
if (!PAINT.some(Boolean)) groupPreset();          // never start empty (user, 2026-12-07)
restoring = false;
H.stack = []; H.i = -1;
record();                                        // the opening state is the first undo step
showQBox();
let lastT = performance.now(), slowT = 0, frames = 0, frameSum = 0;
renderer.setAnimationLoop(now => {
  const raw = (now - lastT) / 1000, dt = Math.min(.1, raw); lastT = now;
  // adaptive resolution: if frames run slow for 2 s, step the pixel ratio down (never below 1)
  frames++; frameSum += raw; slowT += raw;
  if (slowT > 2) {
    if (frameSum / frames > 1 / 40 && pixelRatio > 1) { pixelRatio = Math.max(1, pixelRatio - .25); renderer.setPixelRatio(pixelRatio); resize(); }
    slowT = frameSum = frames = 0;
  }
  if (!frozen) {
    const listening = sound.tick(dt);
    stepPad(dt); stepOrbit(dt); stepDrifts(dt);
    if ((P.roll && P['roll speed'] || listening) && shown.some(x => x)) {      // roll speed is in whole gradients per second
      if (P.roll) { phase = (phase + P['roll speed'] * dt) % 1; if (phase < 0) phase += 1; }
      colorTubes(shown);
    } else if (drifts.size) colorTubes(shown);
  }
  controls.update(); unblockView(); depthSort(); renderer.render(scene, camera);
});
