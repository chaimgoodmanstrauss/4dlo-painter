// 4DLO Painter: pick a symmetry group of the 24-cell, then paint gradients on its
// 96 edges; painting one edge paints its whole orbit. Time is frozen: each edge
// shows a static gradient. The 24-cell sits in S^3 and is stereographically
// projected from -1 (1 -> origin, i, j, k -> unit axes), as in the old hdloviewer.

import * as THREE from 'three';
import { OrbitControls } from '../lib/OrbitControls.js?v=202612071430';
import GUI from '../lib/lil-gui.esm.min.js?v=202612071430';
import { VERTS, EDGES, closure, edgeOrbits, edgeImage, orbit, qmul } from './cell24.js?v=202612071800';
import OLD_GROUPS from './oldgroups.js?v=202612071830';
import CATALOG from './catalog.js?v=202612071930';

const APP = '4dlo-painter';
// The group menu (user, 2026-12-07): groups of the original 4DLO code under its own names (the old display models'
// symmetry groups, and the groups the old code generated), with " ^o" for a conjugate by o that acts differently,
// cut down to one per edge action up to congruence. Generated into oldgroups.js by notes/make-oldgroups.mjs.
const GROUPS = OLD_GROUPS.map(g => ({ name: g.name, order: g.order, elements: closure(g.gens), blank: new Set(g.blank || []) }));
const DEFAULT_GROUP = Math.max(0, GROUPS.findIndex(g => g.name === 'all cycles'));

// ---------------- gradients ----------------
const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const DEFAULT_GRADIENTS = [   // five, seeded from the controller's paletteregistry.cpp / FastLED palettes
  [[0, '#000000'], [.125, '#800000'], [.25, '#ff0000'], [.375, '#ff8000'], [.5, '#ffff00'], [.75, '#ffff80'], [1, '#ffffff']],
  [[0, '#002800'], [.2, '#1e7814'], [.4, '#8c9600'], [.5, '#50b43c'], [.6, '#142808'], [.75, '#785a1e'], [1, '#285a0a']],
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
const mkStop = (p, h) => { const [hh, s, v] = rgb2hsv(hex(h)); return { p, h: hh, s, v }; };
let GR = DEFAULT_GRADIENTS.map(st => ({ stops: st.map(([p, h]) => mkStop(p, h)) }));
const LUTN = 64;
let LUT = [];                        // per gradient: LUTN+1 linear-light RGB triples
const srgb2lin = x => x <= .04045 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4);
function sampleSRGB(gr, t) {        // gradient color at t in [0,1], sRGB [0,1]^3
  const st = [...gr.stops].sort((a, b) => a.p - b.p);
  if (t <= st[0].p) return hsv2rgb(st[0].h, st[0].s, st[0].v);
  for (let i = 0; i < st.length - 1; i++) if (t <= st[i + 1].p) {
    const a = hsv2rgb(st[i].h, st[i].s, st[i].v), b = hsv2rgb(st[i + 1].h, st[i + 1].s, st[i + 1].v);
    const u = (t - st[i].p) / Math.max(1e-9, st[i + 1].p - st[i].p);
    return a.map((x, k) => x + (b[k] - x) * u);
  }
  const z = st[st.length - 1];
  return hsv2rgb(z.h, z.s, z.v);
}
function rebuildLUT(g) {
  LUT[g] = [];
  for (let i = 0; i <= LUTN; i++) LUT[g].push(sampleSRGB(GR[g], i / LUTN).map(srgb2lin));
}
GR.forEach((_, g) => rebuildLUT(g));
const cssGradient = gr => 'linear-gradient(to right,' +
  [...gr.stops].sort((a, b) => a.p - b.p).map(s => `${toHex(hsv2rgb(s.h, s.s, s.v))} ${(s.p * 100).toFixed(1)}%`).join(',') + ')';

// ---------------- state ----------------
const P = {
  group: DEFAULT_GROUP, 'show axes': false,   // axes hidden, no checkbox (user, 2026-12-07)
  roll: true, 'roll speed': .25, 'link edges': false,
  'roll 1000 to 0100 by': .1, 'roll 1000 to 1111 by': .1, 'multiplying on the': 'right',
};
let cur = 0;                          // selected gradient
let sel = GR[0].stops[0];             // selected stop of the selected gradient
let PAINT = new Array(96).fill(null); // per edge: null (unpainted) or {g, f, s, c}: gradient, flipped?, and the slice
                                      // of the gradient it shows, s .. s + c (as the controller's shift / scale; 0, 1 = all of it)
let phase = 0;                        // rolling: the gradient scrolls along every edge (controller's simplecolor)

// ---------------- three.js scene ----------------
const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(devicePixelRatio);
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
controls.enableDamping = true;
controls.dampingFactor = .12;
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
const paintMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
const blankMat = new THREE.MeshLambertMaterial({ color: 0xcccccc, transparent: true, opacity: .35, depthWrite: false, side: THREE.DoubleSide });
const tubes = EDGES.map((_, e) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NV * 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(NV * 3), 3));
  g.setIndex(index);
  const m = new THREE.Mesh(g, blankMat);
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
function layoutTubes() {
  const off = offsetQ();
  EDGES.forEach(([a, b], e) => {
    const p = place(VERTS[a], off), q = place(VERTS[b], off), [e0, e1, e2, e3] = frame(p, q);
    const L = Math.acos(Math.min(1, dot4(p, q))), w = PAINT[e] ? R_PAINT : R_BLANK, cw = Math.cos(w), sw = Math.sin(w);
    const pos = tubes[e].geometry.attributes.position.array;
    for (let i = 0; i < IN; i++) {
      const u = 2 * Math.PI * i / (IN - 1), cu = Math.cos(u) * sw, su = Math.sin(u) * sw;
      for (let j = 0; j < JN; j++) {
        const v = L * j / (JN - 1), cv = Math.cos(v) * cw, sv = Math.sin(v) * cw;
        const pt = [0, 1, 2, 3].map(k => cv * e0[k] + sv * e1[k] + cu * e2[k] + su * e3[k]);
        pos.set(stereo(pt), (i * JN + j) * 3);
      }
    }
    for (let j = 0; j < JN; j++) {
      const v = L * j / (JN - 1);
      CENTER[e].set(stereo([0, 1, 2, 3].map(k => Math.cos(v) * e0[k] + Math.sin(v) * e1[k])), j * 3);
    }
    tubes[e].geometry.attributes.position.needsUpdate = true;
    tubes[e].geometry.computeVertexNormals();
    tubes[e].geometry.computeBoundingSphere();
  });
  [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]].forEach((v, k) => {
    axisBalls[k].position.set(...stereo(place(v, off)));
    axisBalls[k].visible = P['show axes'];
  });
}
// color every edge from a paint array (the committed one, or a hover preview)
let shownRadius = new Array(96).fill(false);
let shown = PAINT;
function colorTubes(paint) {
  shown = paint;
  let relayout = false;
  paint.forEach((pt, e) => {
    const m = tubes[e];
    if (!!pt !== shownRadius[e]) relayout = true;
    if (!pt) { m.material = blankMat; return; }
    m.material = paintMat;
    const col = m.geometry.attributes.color.array, lut = LUT[pt.g];
    for (let j = 0; j < JN; j++) {
      let u = (pt.f ? 1 - (j / (JN - 1)) : j / (JN - 1)) * (pt.c ?? 1) + (pt.s ?? 0) - phase;
      if (u < 0 || u > 1) u -= Math.floor(u);                // wraps round, as the controller's palettes do
      const c = lut[Math.round(u * LUTN)];
      for (let i = 0; i < IN; i++) col.set(c, (i * JN + j) * 3);
    }
    m.geometry.attributes.color.needsUpdate = true;
  });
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
const catGroups = () => CAT ??= CATALOG.map(g => ({ name: g.name, order: g.order, elements: closure(g.gens) }));
const activeGroup = () => P.group === GENERAL ? (genPick !== null ? catGroups()[genPick] : GROUPS[lastMenu]) : GROUPS[P.group];
const groupEls = () => activeGroup().elements;
// Clicking a new, empty edge moves on to the next gradient after the last one placed, so successive orbits
// differ without visiting the palette. Re-painting an edge, or a gradient picked by hand since, keeps the current one.
let lastPlaced = null;
const gradFor = h => (!PAINT[h.e] && lastPlaced === cur) ? (cur + 1) % GR.length : cur;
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
    done.add(e); out[e] = { g, f: l.f !== rev, s: k / N, c: 1 / N };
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
cv.addEventListener('pointerdown', ev => { down = { x: ev.clientX, y: ev.clientY, t: performance.now() }; });
cv.addEventListener('pointerup', ev => {
  if (!down) return;
  const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y), dt = performance.now() - down.t;
  down = null;
  if (moved > 6 || dt > 700) return;
  const h = pick(ev);
  if (!h) { chain = null; lastTap = null; return; }      // clicking empty space ends a linked chain
  const now = performance.now();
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
  const erase = ev.shiftKey || ev.altKey, r = plan(h, erase);
  PAINT = r.out; chain = r.chain;
  if (!erase) { lastPlaced = r.g; if (r.g !== cur) selectGradient(r.g); }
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
    const h = pick(e), er = e.shiftKey || e.altKey;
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
const sq = document.getElementById('sq'), sl = document.getElementById('sl');
const sqx = sq.getContext('2d'), slx = sl.getContext('2d');
GR.forEach((_, g) => {
  const d = document.createElement('div');
  d.addEventListener('click', () => selectGradient(g));
  pal.appendChild(d);
});
function selectGradient(g) {
  cur = g;
  const st = [...GR[g].stops].sort((a, b) => a.p - b.p);
  sel = st.find(x => x.v > .3) || st[0];   // open the picker on a stop you can see
  renderPalette(); renderBar(); renderPicker();
  if (hover) showPreview();
}
function renderPalette() {
  [...pal.children].forEach((d, g) => { d.style.background = cssGradient(GR[g]); d.classList.toggle('on', g === cur); });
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
  renderPalette(); renderBar();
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
  const [h, s, v] = rgb2hsv(sampleSRGB(GR[cur], p).map(x => x * 255));
  const st = { p, h, s, v };
  GR[cur].stops.push(st);
  gradientEdited();
  dragStop(st, ev);
});

// color picker (after gradient_designer.html's HSB mode: hue across, saturation up, brightness on the slider)
const sqImg = sqx.createImageData(256, 256), slImg = slx.createImageData(26, 256);
function renderPicker() {
  const { h, s, v } = sel;
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const c = hsv2rgb(x / 256, 1 - y / 255, v), i = (y * 256 + x) * 4;
    sqImg.data[i] = c[0] * 255; sqImg.data[i + 1] = c[1] * 255; sqImg.data[i + 2] = c[2] * 255; sqImg.data[i + 3] = 255;
  }
  sqx.putImageData(sqImg, 0, 0);
  for (let y = 0; y < 256; y++) {
    const c = hsv2rgb(h, s, 1 - y / 255);
    for (let x = 0; x < 26; x++) {
      const i = (y * 26 + x) * 4;
      slImg.data[i] = c[0] * 255; slImg.data[i + 1] = c[1] * 255; slImg.data[i + 2] = c[2] * 255; slImg.data[i + 3] = 255;
    }
  }
  slx.putImageData(slImg, 0, 0);
  const ring = (ctx, x, y, r) => {
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
    ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
  };
  ring(sqx, h * 256, (1 - s) * 255, 7);
  const yy = (1 - v) * 255;
  slx.fillStyle = 'rgba(0,0,0,.55)'; slx.fillRect(0, yy - 2.5, 26, 5);
  slx.fillStyle = '#fff'; slx.fillRect(0, yy - 1, 26, 2);
}
function pickerDrag(el, set) {
  el.addEventListener('pointerdown', ev => {
    const r = el.getBoundingClientRect();
    const go = e => { set(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))); renderPicker(); gradientEdited(); };
    const up = () => { removeEventListener('pointermove', go); removeEventListener('pointerup', up); };
    go(ev);
    addEventListener('pointermove', go); addEventListener('pointerup', up);
  });
}
pickerDrag(sq, (x, y) => { sel.h = Math.min(x, .999); sel.s = 1 - y; });
pickerDrag(sl, (x, y) => { sel.v = 1 - y; });

// ---------------- lil-gui ----------------
const gui = new GUI({ container: document.getElementById('gui'), title: '4DLO Painter' });
const groupChoices = () => ({ ...Object.fromEntries(GROUPS.map((g, i) => [g.name, i])   /* no orders (user, 2026-12-07) */), 'general group…': GENERAL });
// Choosing a group sets a preset: every orbit of edges under it in a different color (user, 2026-12-07).
// Orbit k gets gradient k mod 5 and, of that gradient, slice floor(k/5) of ceil(orbits/5), so no two orbits match.
// Edges the original model left empty stay empty (user, 2026-12-07: "the original had an empty color? Enforce that"),
// and an orbit made of cycles gets one copy of its gradient around each cycle.
function groupPreset() {
  const blank = activeGroup().blank || new Set();
  const orbs = edgeOrbits(groupEls()).filter(o => !blank.has(o[0]));
  const NG = GR.length, m = Math.ceil(orbs.length / NG);
  let out = new Array(96).fill(null);
  orbs.forEach((o, k) => {
    const cyc = orbitCycle({ e: o[0], f: false });
    if (cyc) { out = paintLinks(out, cyc, k % NG); return; }
    for (const [e, f] of orbit(groupEls(), o[0], false)) out[e] = { g: k % NG, f, s: Math.floor(k / NG) / m, c: 1 / m };
  });
  PAINT = out; hover = null; lastPlaced = null; lastTap = null; chain = null;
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
    b.innerHTML = `<span>${g.name}</span><span class="ord">${g.order}</span>`;   // orders shown here, not in the menu (user, 2026-12-07)
    b.onclick = () => { genPick = i; renderGeneral(); groupPreset(); b.blur(); };
    return b;
  }));
  genList.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}
function openGeneral() {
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
qBtn.onclick = () => { P['multiplying on the'] = P['multiplying on the'] === 'right' ? 'left' : 'right'; renderSide(); relayout(); qBtn.blur(); };
rotRow.append(qBtn, pad); renderSide();
gui.$children.appendChild(rotRow);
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
}
function setPad(e) {
  const r = pad.getBoundingClientRect(), cl = v => Math.max(0, Math.min(1, v));
  P['roll 1000 to 0100 by'] = cl((e.clientX - r.left) / r.width);
  P['roll 1000 to 1111 by'] = cl(1 - (e.clientY - r.top) / r.height);
  renderPad(); relayout();
}
let padDrag = false;
pad.addEventListener('pointerdown', e => { padDrag = true; pad.setPointerCapture(e.pointerId); setPad(e); });
pad.addEventListener('pointermove', e => { if (padDrag) setPad(e); });
pad.addEventListener('pointerup', () => { padDrag = false; });
pad.addEventListener('keydown', e => {
  const d = { ArrowRight: [.02, 0], ArrowLeft: [-.02, 0], ArrowUp: [0, .02], ArrowDown: [0, -.02] }[e.key];
  if (!d) return;
  e.preventDefault();
  P['roll 1000 to 0100 by'] = Math.max(0, Math.min(1, P['roll 1000 to 0100 by'] + d[0]));
  P['roll 1000 to 1111 by'] = Math.max(0, Math.min(1, P['roll 1000 to 1111 by'] + d[1]));
  renderPad(); relayout();
});
cornerLabels(); renderPad();
function clearAll() { PAINT = new Array(96).fill(null); hover = null; lastPlaced = null; chain = null; showPreview(); record(); }
function relayout() { layoutWithRadii(shownRadius.map(x => x ? {} : null)); }

// ---------------- copy state (Cmd/Ctrl-Option-C) ----------------
const r4 = x => Math.round(x * 1e4) / 1e4;
function collectState() {
  return {
    app: APP, saved: new Date().toISOString(), url: location.href,
    group: activeGroup().name,
    roll: [r4(P['roll 1000 to 0100 by']), r4(P['roll 1000 to 1111 by'])], side: P['multiplying on the'],
    gradient: cur, lastPlaced,
    gradients: GR.map(gr => [...gr.stops].sort((a, b) => a.p - b.p).map(s => [r4(s.p), toHex(hsv2rgb(s.h, s.s, s.v))])),
    paint: PAINT.map(p => p ? (p.c && p.c !== 1 ? [p.g, p.f ? 1 : 0, r4(p.s), r4(p.c)] : [p.g, p.f ? 1 : 0]) : 0),
    rolling: P.roll, rollSpeed: P['roll speed'],
    camera: { pos: camera.position.toArray().map(r4), target: controls.target.toArray().map(r4) },
  };
}
function applyState(o) {
  if (o.gradients) { GR = o.gradients.slice(0, DEFAULT_GRADIENTS.length).map(st => ({ stops: st.map(([p, h]) => mkStop(p, h)) })); GR.forEach((_, g) => rebuildLUT(g)); }
  const gi = GROUPS.findIndex(g => g.name === o.group), ci = gi < 0 ? catGroups().findIndex(g => g.name === o.group) : -1;
  if (gi >= 0) { P.group = lastMenu = gi; genPick = null; closeGeneral(); }
  else if (ci >= 0) { P.group = GENERAL; genPick = ci; openGeneral(); }
  if (o.roll) [P['roll 1000 to 0100 by'], P['roll 1000 to 1111 by']] = o.roll;
  if (o.side) P['multiplying on the'] = o.side;
  if (o.paint) PAINT = o.paint.map(p => p ? { g: p[0], f: !!p[1], s: p[2] ?? 0, c: p[3] ?? 1 } : null);
  chain = null;
  if (o.camera) { camera.position.fromArray(o.camera.pos); controls.target.fromArray(o.camera.target); controls.update(); }
  gui.controllersRecursive().forEach(c => c.updateDisplay()); renderPad(); renderSide();
  if ('lastPlaced' in o) lastPlaced = o.lastPlaced;
  hover = null;
  selectGradient(o.gradient ?? 0);
  layoutTubes(); shownRadius = PAINT.map(x => !!x); showPreview();
}
const toastEl = document.getElementById('toast');
let toastT;
function toast(msg) { toastEl.textContent = msg; toastEl.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('show'), 1400); }
async function copyState() {
  const d = new Date();
  const text = `4DLO Painter state (${d.toLocaleDateString()} ${d.toLocaleTimeString()}):\n` + JSON.stringify(collectState());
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
function addPainting(st, thumb, save = true) {
  const rec = { thumb, state: st };
  presets.appendChild(item(thumb, 'Saved painting' + (st.saved ? ', ' + new Date(st.saved).toLocaleString() : ''),
    () => { applyState(rec.state); record(); },
    () => { store.items = store.items.filter(x => x !== rec); saveStore(); showPanel(); }));
  if (save) { store.items.push(rec); saveStore(); }
  showPanel();
}
function buildPanel() {
  store.items.forEach(rec => addPainting(rec.state, rec.thumb, false));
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
document.getElementById('save').onclick = async e => {
  e.currentTarget.blur();
  const name = localStorage.getItem(SAVE_KEY) || '4dlo-painting.png';
  if (window.showSaveFilePicker) {               // open the picker first, while the click still counts as a user gesture
    let h; try { h = await showSaveFilePicker({ id: APP, suggestedName: name, types: [{ description: 'PNG image', accept: { 'image/png': ['.png'] } }] }); }
    catch (err) { if (err.name !== 'AbortError') toast('Could not save: ' + err.message); return; }
    try { const w = await h.createWritable(); await w.write(await pngBlob()); await w.close(); localStorage.setItem(SAVE_KEY, h.name); addPainting(collectState(), snapshot(PAINT, 96, false)); }
    catch (err) { toast('Could not save: ' + err.message); }
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(await pngBlob());
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  addPainting(collectState(), snapshot(PAINT, 96, false));
};
const loadfile = document.getElementById('loadfile');
document.getElementById('load').onclick = e => { loadfile.click(); e.currentTarget.blur(); };
loadfile.onchange = async () => {
  const f = loadfile.files[0]; loadfile.value = ''; if (!f) return;
  let st = null; try { st = stateFromPng(await f.arrayBuffer()); } catch {}
  if (st) { applyState(st); record(); addPainting(st, snapshot(PAINT, 96, false)); toast('Painting loaded'); } else toast('No 4DLO Painter painting in that file');
};

// ---------------- undo / redo / clear: a history of the painting (edges, current gradient) ----------------
const H = { stack: [], i: -1 }, undoB = document.getElementById('undo'), redoB = document.getElementById('redo');
const paintKey = () => JSON.stringify({ paint: PAINT.map(p => p ? (p.c && p.c !== 1 ? [p.g, p.f ? 1 : 0, r4(p.s), r4(p.c)] : [p.g, p.f ? 1 : 0]) : 0), gradient: cur, lastPlaced });
const updUndo = () => { undoB.disabled = H.i <= 0; redoB.disabled = H.i >= H.stack.length - 1; };
function record() {
  const k = paintKey(); if (k === H.stack[H.i]) return;
  H.stack.splice(H.i + 1); H.stack.push(k); if (H.stack.length > 300) H.stack.shift(); H.i = H.stack.length - 1; updUndo();
}
function stepHistory(d) {
  const j = H.i + d; if (j < 0 || j >= H.stack.length) return;
  H.i = j; const o = JSON.parse(H.stack[j]);
  PAINT = o.paint.map(p => p ? { g: p[0], f: !!p[1], s: p[2] ?? 0, c: p[3] ?? 1 } : null); lastPlaced = o.lastPlaced; hover = null; chain = null; lastTap = null;
  selectGradient(o.gradient); showPreview(); updUndo();
}
undoB.onclick = e => { stepHistory(-1); e.currentTarget.blur(); };
redoB.onclick = e => { stepHistory(1); e.currentTarget.blur(); };
document.getElementById('clear').onclick = e => { clearAll(); e.currentTarget.blur(); };
addEventListener('keydown', e => {
  if (e.code !== 'KeyZ' || !(e.metaKey || e.ctrlKey) || e.altKey || e.target.closest?.('input,select,textarea')) return;
  e.preventDefault(); stepHistory(e.shiftKey ? 1 : -1);
});

// ---------------- hover tips (ui-guidelines: one custom box, 2 s delay, near the pointer, mouse only) ----------------
const tip = document.getElementById('tip'); let tipT = null, tipText = null, tipQuiet = null, lastTouch = 0;
addEventListener('touchstart', () => { lastTouch = Date.now(); tipHide(); }, { passive: true, capture: true });
function tipHide() { clearTimeout(tipT); tipT = null; tip.classList.remove('show'); }
addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || Date.now() - lastTouch < 1500 || e.buttons) { if (e.buttons) tipHide(); return; }
  const el = e.target.closest?.('[data-tip]'), t = el ? el.dataset.tip : null;
  if (t !== tipQuiet) tipQuiet = null;
  if (t === tipText && (tipT || tip.classList.contains('show'))) return;
  tipHide(); tipText = t;
  if (!t || t === tipQuiet) return;
  tipT = setTimeout(() => {
    tip.textContent = t; tip.classList.add('show');
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.min(innerWidth - w - 6, e.clientX + 12) + 'px';
    tip.style.top = (e.clientY + 16 + h > innerHeight ? e.clientY - h - 8 : e.clientY + 16) + 'px';
  }, 2000);
});
addEventListener('pointerdown', () => { tipQuiet = tipText; tipHide(); }, true);
document.addEventListener('mouseleave', tipHide);

// ---------------- go ----------------
resize();
selectGradient(0);
layoutTubes();
showPreview();
buildPanel();
record();                                        // the opening state is the first undo step
let lastT = performance.now();
renderer.setAnimationLoop(now => {
  const dt = Math.min(.1, (now - lastT) / 1000); lastT = now;
  if (P.roll && P['roll speed'] && shown.some(x => x)) {      // roll speed is in whole gradients per second
    phase = (phase + P['roll speed'] * dt) % 1; if (phase < 0) phase += 1;
    colorTubes(shown);
  }
  controls.update(); renderer.render(scene, camera);
});
