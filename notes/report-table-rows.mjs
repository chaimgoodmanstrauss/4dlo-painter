import CAT from '../js/catalog.js';
import OLD from '../js/oldgroups.js';
const MENU = ['all cycles', 'edgegroup', 'compound of three hypercubes', 'twentyfourcell'];
const REN = { 'all cycles': 'cycles' };
const REPL = { 'twentyfourcell': 'twentyfourcell (576)', 'compound of three hypercubes': 'compound of three hypercubes (192)',
  '±1/2 [O × O]': '±1/2 [O × O] · 2 (1152)', '±1/6 [O × O]': '±1/6 [O × O] · 2 (384)', '±1/24 [O × O]': '±1/24 [O × O] · 2 (96)', '+1/24 [O × O]': '+1/24 [O × O] · 2 (48)',
  '±1/24 [O × O] ^o': '±1/12 [T × T̄] · 2 (48)', 'rotations of ±1/2 [D8̄ × D8̄] · 2': '±1/2 [D8̄ × D8̄] · 2 (32)', 'rotations of ±1/4 [D8 × D8̄] · 2': '±1/4 [D8 × D8̄] · 2 (16)' };
const SAME = { 'cycles': '± [T × C1]', 'edgegroup': '±1/2 [O × C8]', 'twentyfourcell': '± [T × T]', 'compound of three hypercubes': '±1/3 [T × T]' };
const tex = s => s.normalize('NFD')
  .replace(/([CDOT])(\d*)\u0304/g, (_, a, b) => `\\bar{${a}}${b ? '_{' + b + '}' : ''}`)
  .replace(/\b([CD])(\d+)\b/g, '$1_{$2}')
  .replace(/±/g, '\\pm ').replace(/1\/(\d+)/g, '\\tfrac1{$1}').replace(/×/g, '\\times').replace(/·/g, '\\cdot').replace(/\^o/g, '{}^o')
  .replace(/ \((\d+)\)$/, '$ ($1)$');
const m = s => {
  const [, pre = '', rest] = s.match(/^(rotations of )?(.*)$/);
  if (/[\[±]|^1$|^\+/.test(rest)) { const t = tex(rest); return pre + '$' + t + (t.endsWith(')$') ? '' : '$'); }
  return pre + rest;
};
const fix = s => s.replace(/\$ \((\d+)\)\$$/, '$ ($1)');
const rows = [];
for (const n of MENU) {
  const g = OLD.find(x => x.name === n), nm = REN[n] || n;
  rows.push(`menu & ${nm} = ${m(SAME[nm])} & ${g.order} & ${g.orbits} & ${REPL[n] ? fix(m(REPL[n])) : ''} \\\\`);
}
rows.push('\\midrule');
for (const g of CAT) rows.push(`general & ${m(g.name)} & ${g.order} & ${g.orbits} & ${REPL[g.name] ? fix(m(REPL[g.name])) : ''} \\\\`);
console.log(rows.join('\n'));
