import { EDGES, edgeImage, fullGroup, closure, dartOrbits, congruenceKey } from '../js/cell24.js';
import OLD from '../js/oldgroups.js';
import CAT from '../js/catalog.js';
const FULL = fullGroup();
const DROP = new Set(['gray codes (single edges)', 'octahedron', 'octahedron ^o', 'rot4', 'rightW', 'cycles']);
function stab(lab) { return FULL.filter(p => { for (let d = 0; d < 192; d++) { const [e2, r] = edgeImage(p, d >> 1); if (lab[2 * e2 + ((d & 1) ^ (r ? 1 : 0))] !== lab[d]) return false; } return true; }); }
const keys = new Map();
for (const [list, gs] of [['menu', OLD.filter(g => !DROP.has(g.name))], ['general', CAT]]) {
  let max = 0; const bad = [];
  for (const g of gs) {
    const els = closure(g.gens.length ? g.gens : [FULL[0].map((_, i) => i)]), lab = dartOrbits(els), s = stab(lab);
    if (s.length === els.length) max++; else bad.push(`${g.name}: ${els.length} -> ${s.length}`);
    const k = congruenceKey(dartOrbits(s), FULL); if (!keys.has(k)) keys.set(k, []); keys.get(k).push(g.name);
  }
  console.log(`${list}: ${gs.length} groups, ${max} already largest; not largest:\n  ` + bad.join('\n  '));
}
console.log('distinct largest-group actions (up to congruence) reached by menu + general list:', keys.size);
// which patterns occur more than once across both lists
const all = [...OLD.filter(g => !DROP.has(g.name)).map(g => ['menu', g]), ...CAT.map(g => ['general', g])];
const by = new Map();
for (const [l, g] of all) { const els = closure(g.gens.length ? g.gens : [FULL[0].map((_, i) => i)]); const k = congruenceKey(dartOrbits(els), FULL); if (!by.has(k)) by.set(k, []); by.get(k).push(`${l}: ${g.name} (${els.length})`); }
for (const v of by.values()) if (v.length > 1) console.log('same pattern:', v.join(' | '));
