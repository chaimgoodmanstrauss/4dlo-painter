import { edgeImage, fullGroup, closure, dartOrbits, STARPERM } from '../js/cell24.js';
import CAT from '../js/catalog.js';
const FULL = fullGroup(), key = p => p.join(',');
// rotations = closure of non-star elements: index-2 subgroup not containing STARPERM
const IDX = new Map(FULL.map((p, i) => [key(p), i]));
// sign via parity of 4x4 det: use vertex map on basis 0,2,4,6 (±e1..e4) and compute det of signed permutation + general case
const V = [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]];
import { VERTS } from '../js/cell24.js';
const det = M => { const m = M.map(r => r.slice()); let d = 1; for (let i = 0; i < 4; i++) { let p = i; for (let r = i; r < 4; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r; if (Math.abs(m[p][i]) < 1e-9) return 0; if (p !== i) { [m[p], m[i]] = [m[i], m[p]]; d = -d; } d *= m[i][i]; for (let r = i + 1; r < 4; r++) { const f = m[r][i] / m[i][i]; for (let c = i; c < 4; c++) m[r][c] -= f * m[i][c]; } } return d; };
const sgn = p => Math.sign(det([0, 2, 4, 6].map(i => VERTS[p[i]])));
function stab(lab) { return FULL.filter(p => { for (let d = 0; d < 192; d++) { const [e2, r] = edgeImage(p, d >> 1); if (lab[2 * e2 + ((d & 1) ^ (r ? 1 : 0))] !== lab[d]) return false; } return true; }); }
for (const g of CAT) {
  const els = closure(g.gens.length ? g.gens : [FULL[0].map((_, i) => i)]); const S = stab(dartOrbits(els));
  if (S.length === els.length) continue;
  const inH = new Set(els.map(key)), extra = S.filter(p => !inH.has(key(p)));
  const hRef = els.some(p => sgn(p) < 0), xRef = extra.every(p => sgn(p) < 0), xRot = extra.every(p => sgn(p) > 0);
  // does the extra symmetry reverse any edge onto itself?
  console.log(`${g.name} (${els.length}${hRef ? ', has mirrors' : ', rotations only'}) -> ${S.length}; extra elements are ${xRef ? 'all reflections' : xRot ? 'all rotations' : 'mixed'}`);
}
// conjugacy test against every group on both lists
import OLD from '../js/oldgroups.js';
const DROP = new Set(['gray codes (single edges)', 'octahedron', 'octahedron ^o', 'rot4', 'rightW', 'cycles', 'twentyfourcell ^o']);
const LIST = [...OLD.filter(g => !DROP.has(g.name)), ...CAT].map(g => ({ name: g.name, set: new Set(closure(g.gens.length ? g.gens : [FULL[0].map((_, i) => i)]).map(key)) }));
const inv = p => { const q = []; p.forEach((x, i) => q[x] = i); return q; };
const comp = (a, b) => b.map(x => a[x]);
function onList(els) {
  const out = [];
  for (const L of LIST) if (L.set.size === els.length)
    for (const g of FULL) { const gi = inv(g); if (els.every(h => L.set.has(key(comp(comp(g, h), gi))))) { out.push(L.name); break; } }
  return out;
}
console.log('---');
for (const g of CAT) {
  const els = closure(g.gens.length ? g.gens : [FULL[0].map((_, i) => i)]); const S = stab(dartOrbits(els));
  if (S.length === els.length) continue;
  const R = S.filter(p => sgn(p) > 0), Hr = els.filter(p => sgn(p) > 0);
  console.log(`${g.name}: larger group ${S.length} on list: [${onList(S)}]; its rotations ${R.length} (group's own rotations ${Hr.length}) on list: [${onList(R)}]`);
}
