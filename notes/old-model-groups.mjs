// Symmetry group of each old display model, by color function only (ignoring gradient slices), keeping edge
// directions or not; its edge orbits; which models' groups are congruent.
import { EDGES, vertIndex, edgeImage, dartOrbits, edgeOrbits, fullGroup, congruenceKey, oldGroups } from '../js/cell24.js';
import fs from 'fs';
const models = JSON.parse(fs.readFileSync(new URL('./old-models.json', import.meta.url)));
const FULL = fullGroup(), ekey = new Map(EDGES.map(([a, b], e) => [a * 24 + b, e]));
const old = oldGroups().map(g => [g.name, congruenceKey(dartOrbits(g.elements), FULL)]);
const keys = [];
for (const m of models) {
  const col = new Array(96).fill(null);
  for (const x of m.edges) { if (!x) continue;
    let a = vertIndex(x.s.map(v => Math.round(v * 2) / 2)), b = vertIndex(x.t.map(v => Math.round(v * 2) / 2)), fwd = x.dir !== -1;
    if (a > b) { [a, b] = [b, a]; fwd = !fwd; }
    col[ekey.get(a * 24 + b)] = { c: x.fi, fwd };
  }
  const symD = FULL.filter(p => col.every((v, e) => { const [e2, r] = edgeImage(p, e), w = col[e2]; return v === null ? w === null : w && w.c === v.c && w.fwd === (v.fwd !== r); }));
  const symU = FULL.filter(p => col.every((v, e) => { const [e2] = edgeImage(p, e), w = col[e2]; return v === null ? w === null : w && w.c === v.c; }));
  const k = congruenceKey(dartOrbits(symD), FULL);
  const same = models.filter((_, j) => keys[j] === k).map(x => x.name), oldm = old.filter(([, kk]) => kk === k).map(([n]) => n);
  keys.push(k);
  console.log(`${m.name}: ${col.filter(Boolean).length} edges, ${new Set(col.filter(Boolean).map(v => v.c)).size} colors; symmetry ${symD.length} (ignoring direction ${symU.length}), its edge orbits ${edgeOrbits(symD).length}` +
    (same.length ? `; congruent to ${same.join(', ')}` : '') + (oldm.length ? `; = ${oldm.join(', ')}` : ''));
}
