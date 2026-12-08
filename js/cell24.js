// 24-cell geometry and its symmetry groups, as permutations of the 24 vertices.
//
// Quaternions are arrays [r, i, j, k]. A symmetry is a map q -> conj(l) * q * r,
// or q -> conj(l) * conj(q) * r when starred (Conway–Smith's convention, as in
// the old so4 viewer's qAction.actby). The 24 vertices are the Hurwitz units;
// the 96 edges join vertices at angle pi/3 (dot product 1/2), e.g. 1 to (1+i+j+k)/2.

export const qmul = (a, b) => [
  a[0]*b[0] - a[1]*b[1] - a[2]*b[2] - a[3]*b[3],
  a[0]*b[1] + a[1]*b[0] + a[2]*b[3] - a[3]*b[2],
  a[0]*b[2] - a[1]*b[3] + a[2]*b[0] + a[3]*b[1],
  a[0]*b[3] + a[1]*b[2] - a[2]*b[1] + a[3]*b[0]];
export const qconj = a => [a[0], -a[1], -a[2], -a[3]];
export const qdot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2] + a[3]*b[3];
export const qneg = a => a.map(x => -x);
export const act = (g, q) => qmul(qmul(qconj(g.l), g.star ? qconj(q) : q), g.r);

// ---- vertices ----
export const VERTS = [];
for (let a = 0; a < 4; a++) for (const s of [1, -1]) { const v = [0, 0, 0, 0]; v[a] = s; VERTS.push(v); }
for (let m = 0; m < 16; m++) VERTS.push([0, 1, 2, 3].map(b => (m >> b & 1 ? -.5 : .5)));
const vkey = q => q.map(x => Math.round(x * 2)).join(',');
const VINDEX = new Map(VERTS.map((v, i) => [vkey(v), i]));
export const vertIndex = q => { const i = VINDEX.get(vkey(q)); return i === undefined ? -1 : i; };

// ---- edges: [a, b] with a < b; the gradient runs from a (0) to b (1) unless flipped ----
export const EDGES = [];
for (let a = 0; a < 24; a++) for (let b = a + 1; b < 24; b++)
  if (Math.abs(qdot(VERTS[a], VERTS[b]) - .5) < 1e-9) EDGES.push([a, b]);
const EINDEX = new Map(EDGES.map(([a, b], e) => [a * 24 + b, e]));
// image of edge e under vertex permutation p: [edge index, reversed?]
export function edgeImage(p, e) {
  const a = p[EDGES[e][0]], b = p[EDGES[e][1]];
  return a < b ? [EINDEX.get(a * 24 + b), false] : [EINDEX.get(b * 24 + a), true];
}

// ---- named quaternions and generators (from the old so4subgroups.js tables) ----
const S = Math.SQRT1_2;
const en = n => [Math.cos(2 * Math.PI / n), Math.sin(2 * Math.PI / n), 0, 0];
function namedQ(n, m) {
  return {
    one: [1, 0, 0, 0], mone: [-1, 0, 0, 0], I: [0, 1, 0, 0], mI: [0, -1, 0, 0], J: [0, 0, 1, 0],
    O: [0, 0, S, S], mO: [0, 0, -S, -S], W: [-.5, .5, .5, .5], oW: [-.5, -.5, -.5, -.5], mW: [.5, -.5, -.5, -.5],
    Ico: [0, .5, (Math.sqrt(5) - 1) / 4, (Math.sqrt(5) + 1) / 4],
    en: en(n), e2n: en(2 * n), e3n: en(3 * n), em: en(m), e2m: en(2 * m), mem: qneg(en(m)),
  };
}
const GENS = {   // name: [l, r]  (q -> conj(l) q r)
  pm: ['one', 'mone'], emo: ['em', 'one'], em1: ['em', 'one'], Icoo: ['Ico', 'one'], Io: ['I', 'one'],
  je2n: ['J', 'e2n'], Jo: ['J', 'one'], memo: ['mem', 'one'], moen: ['mone', 'en'], Oe2n: ['O', 'e2n'],
  oen: ['one', 'en'], oI: ['one', 'I'], II: ['I', 'I'], IoI: ['I', 'mI'], oJ: ['one', 'J'], OJ: ['O', 'J'],
  oO: ['one', 'O'], Oo: ['O', 'one'], OO: ['O', 'O'], mOO: ['mO', 'O'], oW: ['one', 'W'], We3n: ['W', 'e3n'],
  Wo: ['W', 'one'], WW: ['W', 'W'], WoW: ['W', 'oW'], mWoW: ['mW', 'oW'], e2me2n: ['e2m', 'e2n'], e2mj: ['e2m', 'J'],
  IcoIco: ['Ico', 'Ico'],
};
// [print name, generators] in the order of the SoT / On Quaternions and Octonions tables
const CATALOG = [
  ['1', []], ['± 1', ['pm']],
  ['± [O × T]', ['pm', 'Oo', 'Wo', 'oI', 'oW']],
  ['± [O × D2n]', ['pm', 'Oo', 'Wo', 'oen', 'oJ']],
  ['±1/2 [O × D2n]', ['pm', 'Io', 'Wo', 'oen', 'OJ']],
  ['±1/2 [O × D4n̄]', ['pm', 'Io', 'Wo', 'oen', 'oJ', 'Oe2n']],
  ['±1/6 [O × D6n]', ['pm', 'Io', 'Jo', 'oen', 'OJ', 'We3n']],
  ['± [O × Cn]', ['pm', 'Oo', 'Wo', 'oen']],
  ['±1/2 [O × C2n]', ['pm', 'Io', 'Wo', 'oen', 'Oe2n']],
  ['± [T × D2n]', ['pm', 'Io', 'Wo', 'oen', 'oJ']],
  ['± [T × Cn]', ['pm', 'Io', 'Wo', 'oen']],
  ['±1/3 [T × C3n]', ['pm', 'Io', 'oen', 'We3n']],
  ['±1/2 [D2m × D4n̄]', ['pm', 'emo', 'oen', 'oJ', 'je2n']],
  ['± [D2m × Cn]', ['pm', 'emo', 'Jo', 'oen']],
  ['±1/2 [D2m × C2n]', ['pm', 'emo', 'oen', 'je2n']],
  ['+1/2 [D2m × C2n]', ['memo', 'moen', 'je2n']],
  ['±1/2 [D4m̄ × C2n]', ['pm', 'emo', 'Jo', 'oen', 'e2me2n']],
  ['± [O × O]', ['pm', 'Oo', 'Wo', 'oO', 'oW']],
  ['±1/2 [O × O]', ['pm', 'Io', 'Wo', 'oI', 'oW', 'OO']],
  ['±1/6 [O × O]', ['pm', 'Io', 'Jo', 'oI', 'oJ', 'WW', 'OO']],
  ['±1/24 [O × O]', ['pm', 'WW', 'OO']],
  ['+1/24 [O × O]', ['WW', 'OO']],
  ['+1/24 [O × Ō]', ['WW', 'mOO']],
  ['± [T × T]', ['pm', 'Io', 'Wo', 'oI', 'oW']],
  ['±1/3 [T × T]', ['pm', 'Io', 'Jo', 'oI', 'oJ', 'WW']],
  ['±1/3 [T × T̄]', ['pm', 'Io', 'Jo', 'oI', 'oJ', 'WoW']],
  ['±1/12 [T × T]', ['pm', 'WW', 'II']],
  ['±1/12 [T × T̄]', ['pm', 'WoW', 'IoI']],
  ['+1/12 [T × T]', ['WW', 'II']],
  ['+1/12 [T × T̄]', ['WoW', 'IoI']],
  ['± [D2m × D2n]', ['pm', 'em1', 'Jo', 'oen', 'oJ']],
  ['±1/2 [D4m̄ × D4n̄]', ['pm', 'em1', 'Jo', 'oen', 'oJ', 'e2me2n']],
  ['±1/4 [D4m × D4n̄]', ['pm', 'em1', 'oen', 'e2mj', 'je2n']],
  ['+1/4 [D4m × D4n̄]', ['memo', 'moen', 'e2mj', 'je2n']],
];
const STAR = { l: [1, 0, 0, 0], r: [1, 0, 0, 0], star: true };   // q -> conj(q)

// vertex permutation of a symmetry, or null if it doesn't preserve the 24-cell
// With conj, the map is h g h^-1 for h: q -> q·O (O = (j+k)/√2), which swaps the 24-cell
// and its dual; so the groups kept are those of the catalog that preserve the dual 24-cell.
const QO = [0, 0, Math.SQRT1_2, Math.SQRT1_2], QOi = qconj(QO);
function permOf(g, conj = false) {
  const f = conj ? v => qmul(act(g, qmul(v, QOi)), QO) : v => act(g, v);
  const p = VERTS.map(v => vertIndex(f(v)));
  return p.includes(-1) ? null : p;
}
const compose = (p, q) => q.map(x => p[x]);          // p after q
// closure of a set of generating permutations; identity first
function closure(gens) {
  const id = VERTS.map((_, i) => i), seen = new Map([[id.join(','), id]]), queue = [id];
  while (queue.length) {
    const x = queue.shift();
    for (const g of gens) {
      const y = compose(g, x), k = y.join(',');
      if (!seen.has(k)) { seen.set(k, y); queue.push(y); }
    }
  }
  return [...seen.values()];
}
const groupKey = els => els.map(p => p.join(',')).sort().join('|');

// write D2n etc. with the actual subscripts: n=3 turns 'D2n' into 'D6'
function subst(name, n, m) {
  return name.replace(/([CD])(\d*)([nm])(̄?)/g, (_, L, c, v, bar) =>
    L + (c ? +c : 1) * (v === 'n' ? n : m) + bar);
}

// All catalog groups (n, m in 1..6; conj: conjugated by O, see permOf) that preserve the 24-cell, deduplicated. When the
// reflection q -> conj(q) normalizes a group, its achiral extension "· 2" follows it.
// Returns [{name, order, elements}], identity first in each element list.
export const STARPERM = permOf(STAR);
export function buildGroups(conj = false) {
  const STARP = permOf(STAR, conj);
  const out = [], seen = new Set();
  const add = (name, gens) => {
    const els = closure(gens), key = groupKey(els);
    if (seen.has(key)) return null;
    seen.add(key);
    const g = { name, order: els.length, elements: els, gens };
    out.push(g);
    return g;
  };
  for (const [print, gens] of CATALOG) {
    const usesN = /n/.test(print), usesM = /m/.test(print);
    for (const n of [1, 2, 3, 4, 6]) for (const m of [1, 2, 3, 4, 6]) {
      if ((!usesN && n !== 1) || (!usesM && m !== 1)) continue;
      const Q = namedQ(n, m);
      const perms = gens.map(g => permOf({ l: Q[GENS[g][0]], r: Q[GENS[g][1]], star: false }, conj));
      if (perms.includes(null)) continue;
      const g = add(subst(print, n, m), perms);
      if (g && closure([...perms, STARP]).length === 2 * g.order) add(g.name + ' · 2', [...perms, STARP]);
    }
  }
  return out;
}

// orbit of edge e (with gradient flip f) under a list of permutations:
// Map edge -> flip; the first element to reach an edge wins (identity comes first)
export function orbit(elements, e, f) {
  const res = new Map();
  for (const p of elements) {
    const [e2, rev] = edgeImage(p, e);
    if (!res.has(e2)) res.set(e2, f !== rev);
  }
  return res;
}

// Partition of the 192 darts (edge e with flip f is dart 2e+f) into orbits: label per dart.
export function dartOrbits(elements) {
  const lab = new Array(2 * EDGES.length).fill(-1);
  let c = 0;
  for (let d = 0; d < lab.length; d++) if (lab[d] < 0) {
    for (const p of elements) { const [e2, r] = edgeImage(p, d >> 1); lab[2 * e2 + ((d & 1) ^ (r ? 1 : 0))] = c; }
    c++;
  }
  return lab;
}
// Orbits of (unoriented) edges: list of edge-index lists, in order of first edge.
export function edgeOrbits(elements) {
  const lab = new Array(EDGES.length).fill(-1), out = [];
  for (let e = 0; e < EDGES.length; e++) if (lab[e] < 0) {
    const o = [];
    for (const p of elements) { const [e2] = edgeImage(p, e); if (lab[e2] < 0) { lab[e2] = out.length; o.push(e2); } }
    out.push(o);
  }
  return out;
}
// Drop every group whose action on the darts (oriented edges) is the same as that of a
// larger group in the list; keeps the largest of each class (the catalog has no ties).
export function simplifyGroups(groups) {
  const best = new Map();
  for (const g of groups) {
    const k = dartOrbits(g.elements).join(',');
    if (!best.has(k) || best.get(k).order < g.order) best.set(k, g);
  }
  const keep = new Set(best.values());
  return groups.filter(g => keep.has(g));
}

// ---- the groups used in the original 4DLO code (user, 2026-12-07: "look at the ones I used in my original 4dlo code") ----
// From hdlogeometry.js / modeldata.js / hdloviewer.js's permutation export and the controller's globalids.h, with
// actions q -> conj(l) q r as there. Groups with the same action on the oriented edges are merged. A group whose
// conjugate by o (h: q -> q·O, swapping the 24-cell and its dual) acts differently is listed again with " ^o".
// Then the menu is cut down (user, 2026-12-07, "cut down the menu as possible"): a group is dropped when its edge
// action is congruent (under the 1152 symmetries of the 24-cell) to one listed before it. That merges
// shiftcyclesright into vertgroup, all cycles into edgegroup, rot3 into rot4, and every ^o into its group.
const OQ = { one: [1, 0, 0, 0], I: [0, 1, 0, 0], W: [-.5, .5, .5, .5], Wp: [.5, .5, .5, .5], O: [0, 0, S, S], q1I: [S, S, 0, 0] };
const A = (l, r) => ({ l, r, star: false });
const Aop = (a, b) => A(qmul(a.l, b.l), qmul(a.r, b.r));          // qAction.mult, as the old code composes
const OO = qmul(OQ.O, OQ.O), OWO = qmul(qmul(OQ.O, OQ.W), OQ.O), ROT4 = A(OQ.q1I, OQ.q1I);
const SHIFTCYCLES = [A(OO, OWO), A(OO, qmul(OWO, OQ.W)), A(OO, qmul(qmul(OWO, OQ.W), OQ.W))];
const OLD_CATALOG = [   // [menu name, generators]
  ['1 (single edge)', []],
  ['vertgroup <(i,1),(w,1)>', [A(OQ.I, OQ.one), A(OQ.W, OQ.one)]],   // also octacellperms, cubecellperms, the hypercube cosets
  ['shiftcyclesright', SHIFTCYCLES],
  ['edgegroup <(1+i,1+i),(w,1)>', [ROT4, A(OQ.W, OQ.one)]],
  ['all cycles <shiftcyclesright, rot4>', [...SHIFTCYCLES, ROT4]],
  ['rot4 <(1+i,1+i)>', [ROT4]],
  ['rot3 <(w,w)·rot4>', [Aop(A(OQ.W, OQ.W), ROT4)]],
  ['rightW <(1,w+)>', [A(OQ.one, OQ.Wp)]],
];
const relabel = lab => { const m = new Map(); return lab.map(x => m.has(x) ? m.get(x) : (m.set(x, m.size), m.size - 1)).join(); };
// canonical form of a dart partition up to the full symmetry group of the 24-cell
function congruenceKey(lab, full) {
  let best = null;
  for (const p of full) {
    const img = new Array(lab.length);
    for (let d = 0; d < lab.length; d++) { const [e2, r] = edgeImage(p, d >> 1); img[2 * e2 + ((d & 1) ^ (r ? 1 : 0))] = lab[d]; }
    const k = relabel(img);
    if (best === null || k < best) best = k;
  }
  return best;
}
let FULL = null;   // all 1152 symmetries of the 24-cell
export function fullGroup() {
  FULL ??= closure([A(OQ.I, OQ.one), A(OQ.W, OQ.one), A(OQ.one, OQ.I), A(OQ.one, OQ.W), A(OQ.O, OQ.O), STAR].map(g => permOf(g)));
  if (FULL.length !== 1152) throw new Error("24-cell symmetry group has " + FULL.length + " elements");
  return FULL;
}
export { congruenceKey, closure };
export function oldGroups() {
  const full = fullGroup();
  const out = [], seen = new Set();
  const add = (name, perms) => {
    const els = closure(perms), k = congruenceKey(dartOrbits(els), full);
    if (seen.has(k)) return;
    seen.add(k); out.push({ name, order: els.length, elements: els });
  };
  for (const [name, gens] of OLD_CATALOG) {
    add(name, gens.map(g => permOf(g)));
    const pc = gens.map(g => permOf(g, true));
    if (!pc.includes(null)) add(name + ' ^o', pc);
  }
  return out;
}

// ---- rotation rule (user, 2026-12-08: "we want largest rotation group only", applied to every group offered) ----
// sign of the determinant of a symmetry, from the images of 1, i, j, k (vertices 0, 2, 4, 6)
export function isRotation(p) {
  const m = [0, 2, 4, 6].map(i => VERTS[p[i]].slice());
  let d = 1;
  for (let i = 0; i < 4; i++) {
    let q = i; for (let r = i; r < 4; r++) if (Math.abs(m[r][i]) > Math.abs(m[q][i])) q = r;
    if (q !== i) { [m[q], m[i]] = [m[i], m[q]]; d = -d; }
    d *= m[i][i];
    for (let r = i + 1; r < 4; r++) { const f = m[r][i] / m[i][i]; for (let c = i; c < 4; c++) m[r][c] -= f * m[i][c]; }
  }
  return d > 0;
}
// The group offered for the pattern (dart orbits) of a group: the largest rotation group with the same dart orbits,
// or null when no rotation group has them (its rotations split some orbit).
export function rotationRule(els) {
  const lab = dartOrbits(els);
  const keep = p => { for (let d = 0; d < 192; d++) { const [e2, r] = edgeImage(p, d >> 1); if (lab[2 * e2 + ((d & 1) ^ (r ? 1 : 0))] !== lab[d]) return false; } return true; };
  const R = fullGroup().filter(p => isRotation(p) && keep(p));
  return dartOrbits(R).join() === lab.join() ? R : null;
}
