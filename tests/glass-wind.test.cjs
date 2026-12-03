const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(__dirname,'..');
function core(file){const html=fs.readFileSync(file,'utf8');const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]);scripts.forEach(code=>new vm.Script(code));const c={module:{exports:{}},console};vm.createContext(c);vm.runInContext(scripts.find(s=>s.includes('module.exports =')),c);return c.module.exports;}
const now=core(path.join(root,'glass-panel.html'));
const p={standard:'ASTM',a:1000,b:2000,E:72000,nu:.22,gammaG:25,defDiv:60,span:1000,wk:1.5,support:'four',thicknessBasis:'minimum',interlayer:'PVB',tv:1.52,groups:now.buildGroups([[1,1]],[8,10],['HS','FT']),alpha:.16,gG:1.3,gw:1.5,gE:1.4,psE:.5,psw:.6,hole:100};
assert.equal(now.windInterlayerG('PVB'),8.06);assert.equal(now.windInterlayerG('SGP'),193);
assert.deepEqual(JSON.parse(JSON.stringify(now.INTERLAYER_MODULI.SGP.rows)),[[24,193,173,142,111,73.2,43.3],[50,11.3,4.2,2.8,2.2,2,2],[80,1.32,.83,.32,.25,.21,.18]]);
assert.deepEqual(JSON.parse(JSON.stringify(now.INTERLAYER_MODULI.PVB.rows)),[[24,8.06,1.64,.84,.508,.372,.266],[50,.971,.75,.44,.281,.069,.052],[80,.4,.29,.052,.052,.052,.052]]);
const r=now.calcGlassASTM(p),sg=now.calcGlassASTM({...p,interlayer:'SGP'});
assert(sg.groups[0].teW>r.groups[0].teW);assert(sg.groups[0].flex.windService<r.groups[0].flex.windService);
assert.deepEqual(now.calcGlassASTM({...p,longQ:99,gShort:0,gLong:NaN,duration:'invalid',edge:'polished'}),r);
assert.equal(r.groups[0].plies[0].t,8);assert.equal(r.groups[0].plies[1].t,10);
assert.equal(now.calcGlassASTM({...p,thicknessBasis:'table'}).groups[0].plies[0].t,7.42);
const direct15={...p,groups:now.buildGroups([[1]],[15],['AN'])};assert.equal(now.calcGlassASTM(direct15).groups[0].plies[0].t,15);assert.throws(()=>now.calcGlassASTM({...direct15,thicknessBasis:'table'}));
const twice=now.calcGlassASTM({...p,wk:3});assert(Math.abs(twice.flat[0].q.sigma/r.flat[0].q.sigma-2)<1e-12);assert(Math.abs(twice.groups[0].flex.windService/r.groups[0].flex.windService-2)<1e-12);
const zero=now.calcGlassASTM({...p,wk:0});assert.equal(zero.flat[0].q.ratio,0);assert.equal(zero.groups[0].flex.ratio,0);
assert.throws(()=>now.calcGlassASTM({...p,wk:-1}));assert.throws(()=>now.calcGlassASTM({...p,interlayer:'unknown'}));assert.throws(()=>now.calcGlassASTM({...p,support:'pt4'}));
assert.throws(()=>now.calcGlassASTM({...p,groups:now.buildGroups([[1,1,1]],[8,8,8],['HS','HS','HS'])}),/三片/);
// Independent simply-supported monolithic beam strip: 5qL^4/(384EI), stress 3qL^2/(4t^2).
const beam=now.calcGlassASTM({...p,support:'two',groups:now.buildGroups([[1]],[10],['HS'])});
assert(Math.abs(beam.groups[0].flex.windService-.42*5*(1.5/1000)*1000**4/(384*72000*10**3/12))<1e-10);
assert(Math.abs(beam.flat[0].q.sigma-3*(1.5/1000)*1000**2/(4*10**2))<1e-10);
assert.equal(beam.flat[0].q.shortAllow.edge,36.5);
// Optional release comparison against the preserved previous production page.
const baseline=process.env.GLASS_BASELINE;
if(baseline){const old=core(baseline);let count=0;
  for(const interlayer of ['PVB','SGP'])for(const support of ['four','two','pt4'])for(const cfg of now.CONFIGS)for(const wk of [.5,1.5]){
    const n=cfg.struct.flat().length;const q={...p,standard:'JGJ',interlayer,support,wk,groups:now.buildGroups(cfg.struct,Array(n).fill(8),Array(n).fill('HS'))};
    assert.equal(JSON.stringify(now.calcGlass(q)),JSON.stringify(old.calcGlass(q)));count++;
  }
  for(const interlayer of ['PVB','SGP'])for(const support of ['four','two'])for(const thicknessBasis of ['minimum','table']){
    const q={...p,interlayer,support,thicknessBasis},n=now.calcGlassASTM(q),o=old.calcGlassASTM({...q,edge:'seamed',duration:'3s',gShort:now.windInterlayerG(interlayer),gLong:0,longQ:0});
    for(let i=0;i<n.flat.length;i++)for(const key of ['t','tEff','sigma','sigmaEdge','surfaceRatio','edgeRatio'])assert.equal(n.flat[i].q[key],o.flat[i].q[key]);
    assert.equal(n.groups[0].flex.total,o.groups[0].flex.total);
  }
  console.log('PASS: '+count+' JGJ baseline cases unchanged; 8 ASTM cases equal previous core with matching wind parameters.');
}
console.log('PASS: source tables, fixed material G, direct thickness, wind-only isolation, load scaling, analytic beam benchmark, unsupported cases and script syntax.');
