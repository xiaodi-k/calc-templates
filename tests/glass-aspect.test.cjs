'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),http=require('node:http');
const root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(root,'glass-panel.html'),'utf8');
const c={module:{exports:{}}};vm.createContext(c);
vm.runInContext([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(x=>x.includes('module.exports =')),c);
const api=c.module.exports;
function parameters(a,b,extra={}) {
  return {standard:'JGJ',a,b,E:72000,nu:.2,gammaG:25.6,wk:3.1,alpha:.08,support:'four',
    interlayer:'PVB',tv:1.52,defDiv:60,gG:1.3,gw:1.5,gE:1.4,psE:0,psw:.2,span:Math.min(a,b),hole:100,thicknessBasis:'minimum',
    groups:api.buildGroups([[1,1],[1,1]],[12,12,10,10],['HS','HS','HS','HS']),...extra};
}
function close(actual,expected,tol=1e-10){assert(Math.abs(actual-expected)<tol,actual+' != '+expected);}
// User calculation, page 3: a/b=2400/3950. JGJ 102 table 6.1.3 brackets 0.60 and 0.65.
const reported=api.calcGlass(parameters(3950,2400));
close(reported.ab,2400/3950);close(reported.mu,.00867+(.00796-.00867)*(2400/3950-.6)/.05);
close(reported.bm,.08582784810126581);
close(reported.groups[0].flex.def,26.24267402416578);
close(reported.groups[1].flex.def,23.678092826978933);
close(reported.flat[0].q.sigma,30.166360076962015);
close(reported.flat[2].q.sigma,22.63267586651323);
// Full result invariance when only horizontal and vertical dimensions are exchanged.
let cases=0;
for(const standard of ['JGJ','ASTM'])for(const interlayer of ['PVB','SGP'])
for(const support of ['four','two','pt4'])for(const a of [500,1000,2400,3950]){
  if(standard==='ASTM'&&support==='pt4')continue;
  const extra={standard,interlayer,support};
  const x=api.calcGlass(parameters(a,3950,extra)),y=api.calcGlass(parameters(3950,a,extra));
  assert.equal(JSON.stringify(x),JSON.stringify(y),JSON.stringify({a,standard,interlayer,support}));
  assert(x.ab>0&&x.ab<=1);cases++;
}
console.log('PASS: PDF reference deflections and stresses; '+cases+' orientation-invariant result pairs.');

(async()=>{
  const {chromium}=require('playwright');
  const server=http.createServer((req,res)=>{
    const file=req.url.split('?')[0].slice(1);
    if(['feedback-config.js','calc-admin.js','calc-projects.js'].includes(file)){
      res.setHeader('Content-Type','application/javascript');res.end(fs.readFileSync(path.join(root,file)));return;
    }
    res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
  try {
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined),headless:true});
    const page=await browser.newPage({viewport:{width:1450,height:1100}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.locator('#cfg').selectOption('G.G+G.G');
    async function fig(key,value){const input=page.locator('[data-fg="'+key+'"]').first();await input.fill(String(value));await input.press('Tab');}
    await fig('a',3.95);await fig('b',2.4);await fig('wk',3.1);
    for(let i=0;i<4;i++)await fig('t'+i,i<2?12:10);
    const basic=await page.locator('#basic').innerText();
    for(const text of ['0.60759','0.00856','0.0858','2400'])assert(basic.includes(text),text);
    const flex=await page.locator('#flexTable').textContent(),stress=await page.locator('#strTable').textContent();
    assert(flex.includes('26.24'));assert(flex.includes('23.68'));assert(stress.includes('30.17'));assert(stress.includes('22.63'));
    assert.equal(await page.locator('#fxSteps .fxstep').first().locator('.fxl').first().locator('.fx-frac').nth(1).textContent(),'24003950');
    await page.locator('#fxSteps .fxstep').first().screenshot({path:path.resolve(root,'../glass-coefficient-audit/fixed-formulas.png')});
    await fig('a',2.4);await fig('b',3.95);
    assert.equal(await page.locator('#basic').innerText(),basic);
    assert.equal(await page.locator('#flexTable').textContent(),flex);
    assert.equal(await page.locator('#strTable').textContent(),stress);
    // Point support formula uses support-point dimensions, not gross panel dimensions.
    await page.locator('#modeSw').click();await page.locator('#support').selectOption('pt4');
    const ratio=await page.locator('#fxSteps .fxstep').first().locator('.fxl').first().locator('.fx-frac').nth(1).textContent();
    assert.equal(ratio,'22003750');
    assert.deepEqual(errors,[]);
    console.log('PASS browser: landscape/portrait report, full reference case and point-support formula dimensions.');
  } finally {if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
