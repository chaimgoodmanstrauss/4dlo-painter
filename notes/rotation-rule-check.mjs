import { VERTS, edgeImage, fullGroup, closure, dartOrbits, congruenceKey } from '../js/cell24.js';
import CAT from '../js/catalog.js';
import OLD from '../js/oldgroups.js';
const FULL = fullGroup(), key = p => p.join(',');
const det = M => { const m = M.map(r => r.slice()); let d = 1; for (let i = 0; i < 4; i++) { let p = i; for (let r = i; r < 4; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r; if (Math.abs(m[p][i]) < 1e-9) return 0; if (p !== i) { [m[p], m[i]] = [m[i], m[p]]; d = -d; } d *= m[i][i]; for (let r = i + 1; r < 4; r++) { const f = m[r][i] / m[i][i]; for (let c = i; c < 4; c++) m[r][c] -= f * m[i][c]; } } return d; };
const sgn = p => Math.sign(det([0, 2, 4, 6].map(i => VERTS[p[i]])));
function stab(lab) { return FULL.filter(p => { for (let d = 0; d < 192; d++) { const [e2, r] = edgeImage(p, d >> 1); if (lab[2 * e2 + ((d & 1) ^ (r ? 1 : 0))] !== lab[d]) return false; } return true; }); }
const DROP = new Set(['gray codes (single edges)', 'octahedron', 'octahedron ^o', 'rot4', 'rightW', 'cycles', 'twentyfourcell ^o']);
const rows = [...OLD.filter(g => !DROP.has(g.name)).map(g => ['menu', g]), ...CAT.map(g => ['general', g])];
const keep = [], drop = [], notMax = [];
for (const [l, g] of rows) {
  const els = closure(g.gens.length ? g.gens : [FULL[0].map((_, i) => i)]);
  if (els.some(p => sgn(p) < 0)) { drop.push(`${l}: ${g.name} (${els.length})`); continue; }
  const S = stab(dartOrbits(els)), R = S.filter(p => sgn(p) > 0);
  keep.push(`${l}: ${g.name} (${els.length})`);
  if (R.length !== els.length) notMax.push(`${l}: ${g.name} ${els.length} -> rot ${R.length}`);
}
console.log('KEEP', keep.length, '\n ' + keep.join('\n '));
console.log('DROP (has mirrors)', drop.length, '\n ' + drop.join('\n '));
console.log('kept but not largest rotation group:', notMax);
import { buildGroups } from '../js/cell24.js';
const named = [...buildGroups(false).map(g => [g.name, g.elements]), ...buildGroups(true).map(g => [g.name + ' ^o', g.elements])].map(([n, e]) => ({ n, e, s: new Set(e.map(key)) }));
const inv = p => { const q = []; p.forEach((x, i) => q[x] = i); return q; }, comp = (a, b) => b.map(x => a[x]);
const nameOf = R => { for (const g of named) if (g.e.length === R.length) for (const h of FULL) { const hi = inv(h); if (R.every(p => g.s.has(key(comp(comp(h, p), hi))))) return g.n; } return '?'; };
const ALLROWS = [...OLD.map(g => ['menu', g]), ...CAT.map(g => ['general', g])];
console.log('--- mirror groups: does their rotation part paint the same pattern?');
for (const [l, g] of ALLROWS) {
  const els = closure(g.gens.length ? g.gens : [FULL[0].map((_, i) => i)]);
  if (!els.some(p => sgn(p) < 0)) continue;
  const P = dartOrbits(els), S = stab(P), R = S.filter(p => sgn(p) > 0), same = dartOrbits(R).join() === P.join();
  console.log(`${l}: ${g.name} (${els.length}) -> rotations ${R.length} ${same ? 'SAME pattern = ' + nameOf(R) : 'finer pattern'}`);
}
