// Does conjugating by o change the edge action, up to congruence (the 1152 symmetries of the 24-cell),
// and up to reversing every gradient (dart d <-> d^1)? Also compares unoriented edge orbits.
import { buildGroups, simplifyGroups, dartOrbits, edgeImage, EDGES } from '../js/cell24.js';
const A = simplifyGroups(buildGroups(false)), B = simplifyGroups(buildGroups(true));
const FULL = A.reduce((a, b) => a.order > b.order ? a : b).elements;
const relabel = lab => { const m = new Map(); return lab.map(x => m.has(x) ? m.get(x) : (m.set(x, m.size), m.size - 1)).join(','); };
function canon(lab, mode) {           // mode: 'dart', 'rev' (dart up to global reversal), 'edge'
  let best = null;
  for (const p of FULL) {
    const img = new Array(lab.length);
    for (let d = 0; d < 192; d++) { const [e2, r] = edgeImage(p, d >> 1); img[2 * e2 + ((d & 1) ^ (r ? 1 : 0))] = lab[d]; }
    const cands = mode === 'rev' ? [img, img.map((_, d) => img[d ^ 1])] : [img];
    for (let c of cands) {
      if (mode === 'edge') c = EDGES.map((_, e) => Math.min(c[2 * e], c[2 * e + 1]));   // orbit of the edge, either way round
      const k = relabel(c); if (best === null || k < best) best = k;
    }
  }
  return best;
}
for (const mode of ['dart', 'rev', 'edge']) {
  const ka = A.map(g => canon(dartOrbits(g.elements), mode)), kb = B.map(g => canon(dartOrbits(g.elements), mode));
  const sa = new Set(ka), sb = new Set(kb);
  const same = A.filter((g, i) => { const j = B.findIndex(h => h.name === g.name); return j >= 0 && ka[i] !== kb[j]; });
  console.log(`\n${mode}: classes plain ${sa.size}, conj ${sb.size}, shared ${[...sa].filter(k => sb.has(k)).length}`);
  console.log('  same name, different action:', same.map(g => `${g.name}(${g.order})`).join(', ') || 'none');
  console.log('  only in conj list:', B.filter((g, j) => !sa.has(kb[j])).map(g => `${g.name}(${g.order})`).join(', ') || 'none');
  console.log('  only in plain list:', A.filter((g, i) => !sb.has(ka[i])).map(g => `${g.name}(${g.order})`).join(', ') || 'none');
}
