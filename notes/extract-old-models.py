from playwright.sync_api import sync_playwright
import json
JS = r'''
(() => {
 const keys = Object.keys(ourModelRegistry).filter(k => ourModelRegistry[k]?.fordisplayQ === true);
 const pv = q => [q.r, q.i, q.j, q.k];
 const out = [];
 for (const k of keys) {
   const m = ourModelRegistry[k], fns = [], edges = [];
   for (let e = 0; e < 96; e++) {
     const em = m.edgemodels[e];
     if (!em || em.coloringfunctionname === 'blank') { edges.push(null); continue; }
     let ok = true;
     try { em.evaluateat(.5); } catch (err) { ok = false; }
     const F = em.coloringfunction;
     if (!ok || typeof F !== 'function' || F === ourColorFunctionRegistry.blank) { edges.push(null); continue; }
     let fi = fns.indexOf(F); if (fi < 0) { fi = fns.length; fns.push(F); }
     const g = edgegroup[e];
     edges.push({ fi, s: pv(g.acton(edgebase0)), t: pv(g.acton(edgebase1)), dir: em.direction, sc: em.scaleposition, sh: em.shiftposition, name: String(em.coloringfunctionname) });
   }
   const samples = fns.map(F => { const a = []; for (let i = 0; i <= 16; i++) { try { a.push(F(i / 16, 0).slice(0, 3)); } catch (e) { a.push([.5,.5,.5]); } } return a; });
   out.push({ name: k, samples, edges });
 }
 return out;
})()
'''
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    pg=b.new_page()
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:41877/hdloviewer.html'); pg.wait_for_timeout(3000)
    res=pg.evaluate(JS)
    json.dump(res, open('/private/tmp/claude-501/s/111903252870/scratchpad/oldmodels.json','w'))
    for r in res: print(r['name'], len(r['samples']), sum(1 for e in r['edges'] if e), set(e['name'] for e in r['edges'] if e))
    print(errs[:3])
    b.close()
