// Load the viewer's own JS (so4-repository) and regenerate every so4subgroups entry.
const fs=require('fs'),vm=require('vm');
const R=process.argv[2];
const ctx={console,Math};
for(const k of Object.getOwnPropertyNames(Math)) ctx[k]=Math[k];
vm.createContext(ctx);
let src=['Utilities.js','quaternions.js','so4subgroups.js'].map(f=>fs.readFileSync(R+'/'+f,'utf8')).join('\n;\n');
src=src.replace(/^(const|let) /gm,'var ').replace(/^class (\w+)/gm,'var $1 = class $1');
src+='\n;this.__x={so4subgroups,standardgeneratorNames,resetNamedQ,makegroup,getGroupGensFromNames,quat};';
vm.runInContext(src,ctx);
const {so4subgroups,standardgeneratorNames:G,resetNamedQ,makegroup,getGroupGensFromNames}=ctx.__x;
const ns=[1,2,3,4,6];
for(const [key,g] of Object.entries(so4subgroups)){
  const undef=g.gens.filter(x=>!(x in G));
  const usesN=/n/.test(g.print.replace(/^[^\[]*\[/,'')), usesM=/m/.test(g.print.replace(/^[^\[]*\[/,''));
  const out=[];
  for(const n of (usesN?ns:[3])) for(const m of (usesM?ns:[2])){
    resetNamedQ(n,m);
    if(undef.length){out.push('undefined gens: '+undef.join(','));break;}
    const badq=g.gens.flatMap(x=>G[x]).filter(q=>!(q in ctx.__x) && false);
    try{ const gens=getGroupGensFromNames(key);
      if(gens.some(a=>!a.l||!a.r)){out.push('generator quaternion undefined ('+g.gens.filter(x=>G[x].some(q=>vm.runInContext('namedQ',ctx)[q]===undefined)).join(',')+')');break;}
      const gp=makegroup(gens,key); out.push((usesN?'n='+n+' ':'')+(usesM?'m='+m+' ':'')+'order '+gp.groupElements.length);
    }catch(e){out.push('error: '+e.message);break;}
  }
  console.log(g.print.padEnd(24),[...new Set(out)].join('; '));
}
