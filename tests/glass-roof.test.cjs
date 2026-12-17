'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const page=path.resolve(__dirname,'../glass-panel.html');
const code=[...fs.readFileSync(page,'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
const ctx={module:{exports:{}}};
vm.runInNewContext(code.find(x=>x.includes('module.exports =')),ctx);
const api=ctx.module.exports;
const groups=api.buildGroups([[1,1],[1,1]],[8,8,6,6],Array(4).fill('HS'));
const solve=(extra={})=>api.calcGlass({a:1100,b:1100,E:72000,nu:.2,support:'four',gammaG:25.6,
  angle:0,live:.5,snow:0,wk:1.4,suction:3.2,groups,interlayer:'PVB',tv:1.52,
  standard:'JGJ',alpha:.08,gG:1.3,gw:1.5,gE:1.4,psE:0,psw:.2,defDiv:60,span:1100,hole:100,...extra});
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+' != '+y);
const ply=(t,type='HS')=>[{plies:[{type,t}]}];
const r=solve();
close(r.bm,.04416);close(r.mu,.00406);close(r.G,.7168);
close(r.te,.95*Math.cbrt(1456));close(r.groups[0].share,1.1*1024/(1456*.95**3));
close(r.cases.find(x=>x.name==='风吸').qd,.7168-4.8);
close(r.cases.find(x=>x.name==='风压主导 · L').qd,1.3*.7168+2.1+.525);
close(r.cases.find(x=>x.name==='活荷载主导').qk,.7168+.5+.84);
assert.equal(r.strength.k.name,'风吸');
close(r.strengths[0].control.signed,.2048-4.8*1.1*512/(1456*.95**3));
close(r.strengths[2].control.signed,.1536-4.8*216/(1456*.95**3));
assert.equal(r.strength.fg,28);close(r.deadLim,1100/120);close(r.defLim,1100/80);
const tilted=solve({angle:60,snow:2,live:1,suction:1,wk:.5});
close(tilted.G,.3584);close(tilted.live,.25);close(tilted.snow,.5);
assert.equal(tilted.cases.length,12);
assert(!tilted.cases.some(x=>x.expr.includes('L')&&x.expr.includes('S')));
close(tilted.cases.find(x=>x.name==='雪荷载主导').qd,1.3*.3584+.75+.45);
close(tilted.cases.find(x=>x.name==='雪荷载主导').qk,.3584+.5+.3);
// Equal projected W and S: accompanying snow is 0.7 vs accompanying wind 0.6.
assert.equal(tilted.strength.k.name,'风压主导 · S');
assert.equal(tilted.combined.k.name,'风压主导 · S');
const deepSnow=solve({angle:60,snow:3,live:1,suction:1,wk:.5});
assert.equal(deepSnow.strength.k.name,'雪荷载主导');
assert.equal(deepSnow.combined.k.name,'雪荷载主导');
assert.equal(solve({live:0,snow:0}).cases.length,4);
assert.equal(solve({angle:29.99}).pointLoad,1.1);assert.equal(solve({angle:30}).pointLoad,.5);
assert.equal(solve({angle:74.999}).roof,true);
assert.deepEqual(solve({angle:75}),solve({angle:90,snow:9,live:9,suction:10}));
assert.deepEqual(solve({angle:90}),solve({angle:undefined}));
assert.deepEqual(solve({angle:30,standard:'ASTM',thicknessBasis:'minimum'}),solve({angle:90,standard:'ASTM',thicknessBasis:'minimum'}));
for(const angle of [-1,91,NaN])assert.throws(()=>solve({angle}),/夹角/);
for(const bad of [{wk:.45},{suction:.95},{snow:-.01},{live:.2},{snow:NaN},{groups:ply(14)},
  {nu:.31},{support:'two',span:2200},{support:'pt4',hole:50},{support:'pt4',b:3100}])assert.throws(()=>solve(bad));
const x=solve({groups:ply(12),a:600,b:600,wk:1,suction:1,live:.5}),qd=1.3*.3072+1.5+.525,qk=.3072+1+.35;
close(x.strength.factor,1);close(x.strength.stress,6*.04416*qd/1000*600**2/12**2);
close(x.combined.d,.00406*qk/1000*600**4/(72000*12**3/(12*.96)));
close(x.gravity.d,.00406*.3072/1000*600**4/(72000*12**3/(12*.96)));
assert(x.warnings.some(w=>w.includes('下部')));
close(solve({a:1500,b:3000}).mu,.01013);
close(solve({a:3000,b:1500}).bm,.09998);
close(solve({a:1650,b:3000,nu:.25}).bm,(.0934+.0955)/2);
const beam=solve({support:'two',groups:ply(12),suction:1});
close(beam.bm,.125);close(beam.combined.d,(5/384)*(.3072+1.4+.35)/1000*1100**4/(72000*12**3/12));
assert(solve({a:900,b:2200}).strip);
const pts=solve({support:'pt4',hole:100});close(pts.bm,.1537);close(pts.mu,.02603);close(pts.L,900);
for(const [type,middle,edge] of [['AN',[9,7,6],[7,6,5]],['HS',[28,24,20],[22,19,16]],['FT',[42,36,30],[34,29,24]]]){
 [8,15,20].forEach((t,i)=>{
   const g=ply(t,type);
   close(solve({groups:g}).strength.fg,middle[i]);
   for(const support of ['two','pt4'])close(solve({groups:g,support}).strength.fg,edge[i]);
 });
}
for(const cfg of vm.runInNewContext('CONFIGS',ctx)) {
 const n=cfg.struct.flat().length,g=api.buildGroups(cfg.struct,Array(n).fill(8),Array(n).fill('FT'));
 const p=solve({a:1200,b:1950,angle:20,groups:g}),q=solve({a:1950,b:1200,angle:20,groups:g});
 assert.equal(p.strengths.length,n);close(p.strength.ratio,q.strength.ratio);close(p.combined.d,q.combined.d);
}
console.log('PASS roof actions, signed envelopes, plate and beam benchmarks, three supports, ten stacks, long-term strength, angle threshold and mode isolation.');
