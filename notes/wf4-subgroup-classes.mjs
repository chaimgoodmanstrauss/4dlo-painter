// Conjugacy classes of subgroups of W(F4) (the 1152 symmetries of the 24-cell), via cyclic extension
// (W(F4) is solvable), and which are exactly the colour-fixing symmetry group of some colouring of
// the 192 darts (LEDs) or of the 96 edges (whole tubes).
import { EDGES, VERTS, edgeImage, fullGroup, closure, act, qmul } from '../js/cell24.js';
const FULL = fullGroup(), N = FULL.length;
const key = p => p.join(','), IDX = new Map(FULL.map((p, i) => [key(p), i]));
const compose = (p, q) => q.map(x => p[x]);
const mul = new Int32Array(N * N);
for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) mul[a * N + b] = IDX.get(key(compose(FULL[a], FULL[b])));
const ID = IDX.get(key(VERTS.map((_, i) => i)));
const inv = new Int32Array(N); for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) if (mul[a * N + b] === ID) inv[a] = b;
const cj = (g, h) => mul[mul[g * N + h] * N + inv[g]];
const W = Math.ceil(N / 32);
const bits = els => { const b = new Uint32Array(W); for (const e of els) b[e >> 5] |= 1 << (e & 31); return b; };
const has = (b, e) => (b[e >> 5] >>> (e & 31)) & 1;
const bkey = b => Buffer.from(b.buffer).toString('base64');
// element darts action
const dartImg = FULL.map(p => { const d = new Int32Array(192); for (let x = 0; x < 192; x++) { const [e2, r] = edgeImage(p, x >> 1); d[x] = 2 * e2 + ((x & 1) ^ (r ? 1 : 0)); } return d; });
// outer automorphism tau: g -> h g h^-1, h: q -> q.O (24-cell <-> dual)
const QO=[0,0,Math.SQRT1_2,Math.SQRT1_2], QOi=[0,0,-Math.SQRT1_2,-Math.SQRT1_2];
const TAU = FULL.map(p => { const M=[0,2,4,6].map(i=>VERTS[p[i]]); const lin=v=>[0,1,2,3].map(r=>M.reduce((s,col,c)=>s+col[r]*v[c],0));
  const q = VERTS.map(v=>{ const w=qmul(lin(qmul(v,QOi)),QO).map(x=>Math.round(x*2)); return VERTS.findIndex(u=>u.every((y,i)=>Math.round(y*2)===w[i])); }); return IDX.get(key(q)); });
if (TAU.some(x=>x===undefined)) throw 'tau';
let OUTER = process.argv[2]==='outer';
function canon(els) { let best = null; for (const t of OUTER?[0,1]:[0]) { const E = t? els.map(h=>TAU[h]) : els; for (let g = 0; g < N; g++) { const k = bkey(bits(E.map(h => cj(g, h)))); if (best === null || k < best) best = k; } } return best; }
function extend(K, x) { // <K, x>, x normalizes K
  const out = new Set(K); let y = x;
  while (!out.has(y)) { for (const k of K) out.add(mul[k * N + y]); y = mul[y * N + x]; }
  return [...out].sort((a, b) => a - b);
}
const classes = [], seenCanon = new Set(), seenExact = new Set();
function addClass(els) { const c = canon(els); if (seenCanon.has(c)) return; seenCanon.add(c); classes.push(els); }
addClass([ID]);
for (let i = 0; i < classes.length; i++) {
  const K = classes[i], Kb = bits(K);
  const norm = []; for (let g = 0; g < N; g++) if (K.every(h => has(Kb, cj(g, h)))) norm.push(g);
  for (const x of norm) if (!has(Kb, x)) {
    const H = extend(K, x), hk = bkey(bits(H));
    if (seenExact.has(hk)) continue; seenExact.add(hk); addClass(H);
  }
}
// colour-fixing stabiliser of an orbit partition
function stab(H, darts) {
  const lab = new Int32Array(192).fill(-1); let c = 0;
  for (let d = 0; d < 192; d++) if (lab[d] < 0) { for (const h of H) lab[dartImg[h][d]] = c; c++; }
  const L = darts ? lab : lab.map((_, d) => Math.min(...[d & ~1, d | 1].map(x => lab[x]))); // undirected: merge both darts' labels
  let lab2 = L;
  if (!darts) { // union darts of the same edge: label edges by orbit of edge under H
    const el = new Int32Array(96).fill(-1); let k = 0;
    for (let e = 0; e < 96; e++) if (el[e] < 0) { for (const h of H) el[dartImg[h][2 * e] >> 1] = k; k++; }
    return FULL.map((_, g) => g).filter(g => { for (let e = 0; e < 96; e++) if (el[dartImg[g][2 * e] >> 1] !== el[e]) return false; return true; });
  }
  return FULL.map((_, g) => g).filter(g => { for (let d = 0; d < 192; d++) if (lab2[dartImg[g][d]] !== lab2[d]) return false; return true; });
}
const S = Math.SQRT1_2, A = (l, r) => ({ l, r, star: false });
const permOf = g => VERTS.map(v => { const w = act(g, v).map(x => Math.round(x * 2)); return VERTS.findIndex(u => u.every((y, i) => Math.round(y * 2) === w[i])); });
const ix = g => IDX.get(key(permOf(g)));
const one = [1,0,0,0], I = [0,1,0,0], Wq = [-.5,.5,.5,.5], O = [0,0,S,S];
const grp = gens => closure(gens.map(g => FULL[ix(g)])).map(p => IDX.get(key(p))).sort((a,b)=>a-b);
const ROT = grp([A(I,one),A(Wq,one),A(one,I),A(one,Wq),A(O,O)]);
const PMTT = grp([A(one,[-1,0,0,0]),A(I,one),A(Wq,one),A(one,I),A(one,Wq)]);
const ROT16 = ROT.filter(g => [0,1,2,3,4,5,6,7].every(v => FULL[g][v] < 8));
const named = { 'rotations of 24-cell': ROT, '± [T × T]': PMTT, 'rotations of 16-cell': ROT16 };
const namedCanon = Object.fromEntries(Object.entries(named).map(([n, e]) => [canon(e), n + ' (' + e.length + ')']));
let led = 0, tube = 0; const notLed = [];
for (const H of classes) {
  const sL = stab(H, true).length, sT = stab(H, false).length, c = canon(H);
  if (sL === H.length) led++; else notLed.push(`order ${H.length} -> ${sL}` + (namedCanon[c] ? '  = ' + namedCanon[c] : ''));
  if (sT === H.length) tube++;
  if (namedCanon[c]) console.log('named:', namedCanon[c], 'LED stabiliser', sL, 'tube stabiliser', sT);
}
console.log('classes', classes.length, 'LED-showable', led, 'tube-showable', tube);
console.log('not LED-showable:\n ' + notLed.join('\n '));
