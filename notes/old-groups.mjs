// Groups used in the old 4DLO code (hdlogeometry.js, modeldata.js, hdloviewer.js exports, controller globalids.h),
// as vertex permutations, with their edge orbits and their match in the catalog lists.
import { VERTS, EDGES, vertIndex, qmul, qconj, act, buildGroups, simplifyGroups, dartOrbits, edgeOrbits, edgeImage, orbit } from '../js/cell24.js';
import fs from 'fs';
const s2 = Math.SQRT1_2, n = (...a) => { const r = Math.hypot(...a); return a.map(x => x / r); };
const one = [1,0,0,0], I = [0,1,0,0], W = [-.5,.5,.5,.5], Wp = [.5,.5,.5,.5], O = [0,0,s2,s2], q1I = [s2,s2,0,0], q1mI = [s2,-s2,0,0];
const A = (l, r) => ({ l, r, star: false });
const compA = (a, b) => A(qmul(a.l, b.l), qmul(a.r, b.r));    // as qAction.mult (non-star)
const QO = O, QOi = qconj(O);
const perm = (g, conj) => { const p = VERTS.map(v => vertIndex(conj ? qmul(act(g, qmul(v, QOi)), QO) : act(g, v))); return p.includes(-1) ? null : p; };
const compose = (p, q) => q.map(x => p[x]);
function closure(gens) {
  const id = VERTS.map((_, i) => i), seen = new Map([[id.join(), id]]), Q = [id];
  while (Q.length) { const x = Q.shift(); for (const g of gens) { const y = compose(g, x), k = y.join(); if (!seen.has(k)) { seen.set(k, y); Q.push(y); } } }
  return [...seen.values()];
}
const OO = qmul(O, O), OWO = qmul(qmul(O, W), O), rot4 = A(q1I, q1I), rot3 = compA(A(W, W), rot4);
const OLD = [
  ['vertgroup / octacellperms / cubecellperms: <(I,1),(W,1)>', [A(I, one), A(W, one)]],
  ['edgegroup: <(1+i,1+i),(W,1)>', [A(q1I, q1I), A(W, one)]],
  ['rots4X / rot4: <(1+i,1+i)>', [rot4]],
  ['rots3 / rot3: <(W,W)·rot4>', [rot3]],
  ['shiftcyclesright: <(O², OWO), (O², OWOW), (O², OWOWW)>', [A(OO, OWO), A(OO, qmul(OWO, W)), A(OO, qmul(qmul(OWO, W), W))]],
  ['shiftrightalongacycle / rightW: <(1,W+)>', [A(one, Wp)]],
  ['hypercube cosets (rotated hypercube, hypercubes, six paths): <(W,1),(-1-1+1+1,1)>', [A(W, one), A(n(-1,-1,1,1), one)]],
  ['cycles then all cycles: shiftcyclesright + rots4X', [A(OO, OWO), A(OO, qmul(OWO, W)), rot4]],
];
const key = els => dartOrbits(els).join();
const cat = [false, true].map(c => simplifyGroups(buildGroups(c)));
const FULL = buildGroups(false).reduce((a, b) => a.order > b.order ? a : b).elements;
const relabel = lab => { const m = new Map(); return lab.map(x => m.has(x) ? m.get(x) : (m.set(x, m.size), m.size - 1)).join(); };
const canon = lab => { let b = null; for (const p of FULL) { const img = []; for (let d = 0; d < 192; d++) { const [e2, r] = edgeImage(p, d >> 1); img[2*e2 + ((d&1) ^ (r?1:0))] = lab[d]; } const k = relabel(img); if (b === null || k < b) b = k; } return b; };
const catCanon = cat.map(L => L.map(g => [g, canon(dartOrbits(g.elements))]));
for (const [name, gens] of OLD) {
  for (const conj of [false, true]) {
    const ps = gens.map(g => perm(g, conj));
    if (ps.includes(null)) { console.log(`${conj ? '  o-conj' : name}: does not preserve the 24-cell`); continue; }
    const els = closure(ps), lab = dartOrbits(els), c = canon(lab);
    const exact = cat.flatMap((L, i) => L.filter(g => key(g.elements) === lab.join()).map(g => g.name + (i ? ' [o]' : '')));
    const cong = catCanon.flatMap((L, i) => L.filter(([, k]) => k === c).map(([g]) => g.name + (i ? ' [o]' : '')));
    console.log(`${conj ? '  o-conj' : name}: order ${els.length}, edge orbits ${edgeOrbits(els).length}, dart orbits ${Math.max(...lab) + 1}; same action: ${exact.join(', ') || '-'}; congruent: ${cong.join(', ') || 'none in catalog'}`);
  }
}
// symmetry groups of the old display models: elements of the full group preserving each edge's (color, slice) and direction
const models = JSON.parse(fs.readFileSync(new URL('./old-models.json', import.meta.url)));
const ekey = new Map(EDGES.map(([a, b], e) => [a * 24 + b, e]));
console.log('\nold models: symmetry group (rotations+reflections of the 24-cell keeping the coloring)');
for (const m of models) {
  const col = new Array(96).fill(null);
  for (const x of m.edges) { if (!x) continue;
    let a = vertIndex(x.s.map(v => Math.round(v * 2) / 2)), b = vertIndex(x.t.map(v => Math.round(v * 2) / 2));
    if (a < 0 || b < 0) continue;
    let fwd = x.dir !== -1; if (a > b) { [a, b] = [b, a]; fwd = !fwd; }
    col[ekey.get(a * 24 + b)] = { c: `${x.fi}|${x.sc}|${x.sh}`, fwd };
  }
  const sym = FULL.filter(p => col.every((v, e) => { const [e2, r] = edgeImage(p, e), w = col[e2]; return v === null ? w === null : w && w.c === v.c && (w.fwd === (v.fwd !== r)); }));
  const symU = FULL.filter(p => col.every((v, e) => { const [e2] = edgeImage(p, e), w = col[e2]; return v === null ? w === null : w && w.c === v.c; }));
  const lab = dartOrbits(sym).join();
  const exact = cat.flatMap((L, i) => L.filter(g => g.elements.length === sym.length && key(g.elements) === lab).map(g => g.name + (i ? ' [o]' : '')));
  console.log(`  ${m.name}: ${col.filter(Boolean).length} edges, symmetry order ${sym.length} (ignoring direction ${symU.length}); catalog group with that action and order: ${exact.join(', ') || '-'}`);
}
