import { buildGroups, edgeImage } from '../js/cell24.js';
const key = els => { const lab = new Array(192).fill(-1); let c = 0;
  for (let d = 0; d < 192; d++) if (lab[d] < 0) { for (const p of els) { const [e2, r] = edgeImage(p, d >> 1); lab[2*e2 + ((d&1) ^ (r?1:0))] = c; } c++; }
  return lab; };
for (const conj of [false, true]) {
  const G = buildGroups(conj); const full = G.reduce((a,b)=>a.order>b.order?a:b);
  const cls = new Map();
  for (const g of G) { const lab = key(g.elements); const k = lab.join(','); (cls.get(k) || cls.set(k, {lab, gs: []}).get(k)).gs.push(g); }
  console.log(`\nconj=${conj}: ${G.length} groups -> ${cls.size} classes; full group ${full.name} (${full.order})`);
  for (const {lab, gs} of cls.values()) { gs.sort((a,b)=>b.order-a.order);
    const top = gs.filter(g => g.order === gs[0].order);
    // largest possible group with these dart orbits: elements of the full group preserving each orbit
    const stab = full.elements.filter(p => { for (let d=0; d<192; d++){ const [e2,r]=edgeImage(p,d>>1); if (lab[2*e2+((d&1)^(r?1:0))]!==lab[d]) return false;} return true; }).length;
    console.log((top.length>1?'TIE ':'    ') + (stab>gs[0].order?`[max ${stab}] `:''), gs.map(g=>`${g.name}(${g.order})`).join(' > '));
  }
}
