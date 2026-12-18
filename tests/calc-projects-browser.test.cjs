// Run with node tests/calc-projects-browser.test.cjs and Playwright.
// Intercepts all HTTP traffic. No credentials or project data leave this test.
const {chromium}=require('playwright'), fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const base='https://xiaodi-k.github.io/calc-templates/', dir=path.resolve(__dirname,'..');
const modules=['wind-load','glass-panel','glass-panel?us','mullion','mullion.html#glass-rib','glass-rib','transom','glass-ig-gg-gg','glass-impact-demo','steel-beam-column-demo','column-base/index','structural-tables','us-concrete-embed/index'];
const url=m=>base+m.split('?')[0]+(m.includes('#')?'':'.html');
(async()=>{
 // Exercise the real function with in-memory Auth and RPC stand-ins (Node 22.13+).
 const source=fs.readFileSync(path.join(dir,'supabase/functions/calc-projects/index.ts'),'utf8');
 const code=require('node:module').stripTypeScriptTypes(source);
 let handler,sqlCalls=0;
 const data=[];
 const config={ADMIN_EMAIL:'admin@example.invalid',SUPABASE_SERVICE_ROLE_KEY:'mock',SUPABASE_URL:'https://mock.invalid'};
 const Deno={serve:f=>{handler=f;},env:{get:k=>config[k]}};
 async function fakeService(url,opts){
  if(url===config.SUPABASE_URL+'/auth/v1/user'){
   const token=opts.headers.Authorization;
   if(token==='Bearer expired')return Response.json({},{status:401});
   return Response.json({id:'fixture',email:token==='Bearer member'?'member@example.invalid':config.ADMIN_EMAIL,
     email_confirmed_at:token==='Bearer unverified'?null:'2026-01-01'});
  }
  sqlCalls++;
  assert.equal(url,config.SUPABASE_URL+'/rest/v1/rpc/calc_project_request');
  const {p_module:module,p_action:action,p_name:name,p_payload:payload,p_id:id,p_template:template}=JSON.parse(opts.body);
  const matches=data.filter(x=>x.module===module&&(!name||x.name.includes(name)));
  if(action==='save'){
   const item={module,name,payload,template,id:crypto.randomUUID(),created_at:new Date().toISOString(),revision:matches.length+1};
   data.unshift(item);const {payload:_,...info}=item;
   return Response.json(info);
  }
  if(action==='load')return Response.json(matches.find(x=>x.id===id)||{error:'missing'});
  return Response.json({items:action==='history'?matches:matches.slice(0,1)});
 }
 require('node:vm').runInNewContext(code,{Deno,Response,TextEncoder,TextDecoder,AbortSignal,crypto,fetch:fakeService});
 const request=(authorization,body)=>handler(new Request('https://mock.invalid/',{method:'POST',body:JSON.stringify(body),
   headers:{origin:new URL(base).origin,authorization,'content-type':'application/json'}}));
 for(const action of ['status','list','history','load','save']){
  for(const auth of ['','Bearer member','Bearer unverified','Bearer expired']){
   const r=await request(auth,{module:'wind',action});
   assert([401,403].includes(r.status));
  }
 }
 assert.equal(sqlCalls,0);
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined)});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];
  let status=true;
  page.on('pageerror',e=>errors.push(e.stack));
  page.on('dialog',d=>d.accept());
  page.setDefaultTimeout(3200);
  await page.route('**/*',async r=>{
   const u=new URL(r.request().url());
   if(u.origin+u.pathname===base+'calc-projects.js'){
     const source=fs.readFileSync(path.join(dir,'calc-projects.js'),'utf8');
     return r.fulfill({contentType:'application/javascript',body:source.replace('const host=input(', 'window.capture=()=>structuredClone(adapters[active()].read());const host=input(')});
   }
   if(u.href.startsWith(base)){
    const file=path.resolve(dir,decodeURIComponent(u.pathname.slice('/calc-templates/'.length)));
    if(file.startsWith(dir+path.sep)&&fs.existsSync(file))return r.fulfill({path:file});
   }
   if(u.hostname.endsWith('.supabase.co')){
    const req=r.request(), auth=req.headers().authorization;
    if(u.pathname==='/auth/v1/token')return r.fulfill({json:{access_token:'test',expires_in:3600}});
    if(u.pathname.endsWith('feedback-submit-attachments'))return r.fulfill({json:{is_admin:auth==='Bearer test'}});
    if(!u.pathname.endsWith('/calc-projects'))return r.fulfill({json:[]});
    const response=await request(status?auth:'Bearer member',req.postDataJSON());
    return r.fulfill({status:response.status,json:await response.json()});
   }
   return r.abort();
  });
  await page.goto(base+'wind-load.html');
  assert(!await page.locator('#project-save').count());
  await page.goto(base+'index.html');
  await page.locator('#admin-link').click();
  await page.fill('#feedback-admin-email','admin@example.invalid');
  await page.fill('#feedback-admin-password','mock');
  await page.click('#feedback-admin-form button[type=submit]');
  await page.waitForSelector('#feedback-logout');
  for(const m of modules){
   try{
    await page.goto(url(m));
    await page.waitForSelector('#project-save');
    const snap=()=>page.evaluate(()=>window.capture());
    const edit=async(id,v)=>page.evaluate(([id,v])=>{const e=document.getElementById(id);if(typeof v==='boolean')e.checked=v;else e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));},[id,v]);
    if(m==='glass-panel?us'){await page.click('#modeSw');await edit('standard','ASTM');await page.selectOption('[data-fg=inter]','SGP');}
    if(m==='glass-panel'){await page.click('#modeSw');await edit('roofAngle',35);await edit('snowOn',true);await edit('roofSnow','0.75');await page.fill('[data-fg=t0]','12');await page.keyboard.press('Tab');await page.selectOption('[data-fg=k0]','FT');}
    if(m==='mullion'){await page.click('#modeSw');await page.locator('input[name=section-type][value=tube]').evaluate(e=>e.click());await edit('B',2.34);}
    if(m.includes('glass-rib'))await page.evaluate(()=>{RibPreview.state.mode='seated';RibPreview.state.t=15;RibPreview.render();});
    if(m==='wind-load'){await page.click('#modeSw');await page.click('#pickBtn');await page.selectOption('#pvSel','广东');await page.click('#dlgOk');await edit('z',52);}
    if(m==='glass-impact-demo'){await edit('auto',false);await edit('width',1930);await page.click('#tabS');}
    if(m==='steel-beam-column-demo'){await edit('family','stainless');await edit('Mx',36);}
    if(m==='structural-tables')await edit('minimum',60);
    if(m==='transom')await edit('tg',18);
    if(m==='glass-ig-gg-gg')await edit('wk',3.1);
    if(m==='column-base/index')await page.evaluate(()=>{const p=ColumnBaseApp.getState();p.loads.push({...p.loads[0],name:'case B',N:-210});ColumnBaseApp.load(p);});
    const before=await snap();
    const save=async()=>{await page.click('#project-save');await page.locator('#project-tools #name').fill('测试工程');await page.locator('#saving button[type=submit]').click();await page.waitForSelector('#modal',{state:'hidden'});};
    await save();
    assert.deepEqual(data[0].payload,before);
    if(m==='glass-panel')assert.equal(before.plies[0].t,12);
    if(m==='wind-load')assert.equal(before.pick.prov,'广东');
    if(m==='wind-load'){await edit('z',74);await save();}
    const measure=()=>page.evaluate(()=>{const e=document.getElementById('project-tools'),r=e.getBoundingClientRect();return [Math.round(r.x),Math.round(r.y),Math.round(r.right),document.documentElement.scrollWidth];});
    const desktop=await measure();
    await page.setViewportSize({width:390,height:844});
    const mobile=await measure();
    await page.setViewportSize({width:1440,height:900});
    await page.reload();
    await page.click('#project-load');
    await page.locator('#project-tools #search').fill('测试工');
    if(m==='wind-load')await page.locator('.row button').filter({hasText:'历史'}).first().click();
    await page.locator('#rows .row button').filter({hasText:'加载'}).last().click();
    await page.waitForSelector('#modal',{state:'hidden'});
    assert.deepEqual(await snap(),before);
    assert.equal(await page.evaluate(()=>localStorage.length),0);
    assert(desktop[0]>720 && desktop[2]<=1440 && mobile[0]>=0 && mobile[2]<=390);
    console.log('OK',m);
   } catch(e){
    console.log('FAIL',m,e.message.slice(0,460),await page.locator('#project-tools #msg').textContent({timeout:150}).catch(()=>''),errors.splice(0).join(' ').slice(0,270));process.exitCode=1;
   }
  }
  await page.goto(base+'index.html');
  await page.waitForFunction(()=>!document.getElementById('feedback-logout').hidden);
  await page.click('#admin-link');await page.click('#feedback-logout');
  assert.equal(await page.evaluate(()=>window.CalcAdmin.token()),'');
  await page.goto(url('glass-panel'));assert(!await page.locator('#project-save').count());
  await page.evaluate(()=>window.CalcAdmin.begin({access_token:'test',expires_in:3600}));
  status=false;
  await page.goto(base+'glass-panel.html');await page.waitForFunction(()=>!window.CalcAdmin.token());
  assert(!await page.locator('#project-save').count());
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
