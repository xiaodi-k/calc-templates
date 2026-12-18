(() => {
  'use strict';
  const admin = window.CalcAdmin;
  if (!admin?.token()) return;
  const {module:code,version,ribVersion} = document.currentScript.dataset;
  const endpoint = window.FEEDBACK_CONFIG.supabaseUrl+'/functions/v1/calc-projects';
  const labels = {wind:'风荷载',glass:'玻璃面板',mullion:'立柱',rib:'玻璃肋',transom:'横梁',
    ig:'中空玻璃',impact:'玻璃防撞有限元',steel:'压弯构件',base:'柱脚',tables:'结构表格查询',embed:'美标预埋件'};
  function check(ok) { if (!ok) throw Error('项目参数与当前模板不匹配，请检查输入或选择其他版本。'); }
  function like(v,model) {
    if (typeof model === 'number') check(Number.isFinite(v));
    else if (Array.isArray(model)) {
      check(Array.isArray(v) && v.length===model.length);
      model.forEach((sample,i)=>like(v[i],sample));
    } else if (model && typeof model==='object') {
      check(v && typeof v==='object' && !Array.isArray(v) && Object.keys(v).length===Object.keys(model).length);
      for (const k of Object.keys(model)) {
        check(Object.hasOwn(v,k));
        like(v[k],model[k]);
      }
    } else check(typeof model === typeof v);
    return v;
  }
  const input = id=>document.getElementById(id);
  function read(ids) {
    return Object.fromEntries(ids.map(id=>{
      const e=input(id);
      check(e && !e.validity?.badInput);
      return [id,e.type==='checkbox'?e.checked:e.value];
    }));
  }
  function put(values,ids) {
    for (const id of ids) {
      const e=input(id), v=values[id];
      if (e.type==='checkbox') {check(typeof v==='boolean'); e.checked=v;}
      else {
        check(typeof v==='string');
        if (e.tagName==='SELECT') check([...e.options].some(o=>o.value===v));
        else check(v==='' || (Number.isFinite(Number(v)) && /^[\d.eE+\-]+$/.test(v)));
        e.value=v;
        check(e.value===v);
      }
    }
  }
  const helpers={read,put,like,check};
  const adapters={},names={};
  if (window.calcProjectAdapter) adapters[code]=window.calcProjectAdapter(helpers);
  if (window.ribProjectAdapter) adapters.rib=window.ribProjectAdapter(helpers);
  const host=input('project-tools');
  if (!host || !adapters[code]) return;
  const root=host.attachShadow({mode:'open'});
  root.innerHTML = `<style>
:host{font:14px/1.55 system-ui,"Microsoft YaHei",sans-serif;color:#193456;text-align:left;letter-spacing:normal;white-space:normal}
*{box-sizing:border-box}[hidden]{display:none!important}
button,input{font:inherit;color:inherit}button{font-size:13px;font-weight:550;display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;background:white;border:1px solid #ccdbea;border-radius:7px;padding:0 11px;min-height:34px;white-space:nowrap;color:#224977}
button:hover{background:#eff6ff;border-color:#90b7eb}button:disabled{opacity:.6;cursor:wait}
svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
#tools,#pages,footer,header,.row{display:flex;align-items:center;gap:7px}
#project-save{background:#eef5ff;border-color:#c8dcfc;color:#155abc}#project-save:hover{background:#deebff}
#exit,#close{border:0;color:#54718d;padding:0 5px;background:transparent}#exit:hover,#close:hover{color:#b43535}
dialog{width:min(490px,94vw);padding:23px;border:1px solid #d6e4f2;border-radius:15px;color:inherit;margin:auto;max-height:85dvh;box-shadow:0 22px 64px #172f5450}
dialog::backdrop{background:#112e5359}header{justify-content:space-between;margin-bottom:19px}h2{font-size:21px;margin:0;line-height:1.4}small,#module,#msg,p{font-size:12px;color:#607690;line-height:1.65}
#module{font-weight:600;color:#2860a7}#close{font-size:24px}label{font-weight:600;font-size:13px}
input{width:100%;border:1px solid #c1d3eb;border-radius:8px;padding:10px 12px;margin-top:5px;background:#f9fbff}
:focus-visible{outline:2px solid #4289ee;outline-offset:1px}footer,#pages{justify-content:flex-end;margin-top:14px}
.primary{background:#185bbb;color:white;border-color:#185bbb}.primary:hover{background:#154895}
#rows{max-height:47dvh;overflow:auto;margin-top:10px}
.row{padding:12px 1px;border-bottom:1px solid #e5edf5}.row>div{flex:1;min-width:0;overflow-wrap:anywhere}.row small{display:block}.row button{padding:0 8px}
#toast{position:fixed;top:74px;right:16px;max-width:min(380px,90vw);background:#153960;color:white;border-radius:9px;box-shadow:0 8px 26px #193e6030;padding:12px 16px;z-index:10000;overflow-wrap:anywhere}
#msg.error{color:#ac332c}#msg:not(:empty){margin-top:12px}
@media(max-width:780px){#tools button{padding:0 7px;font-size:12px}#tools button:not(#exit) svg{display:none}#tools{gap:4px}dialog{padding:16px}}
</style>
<div id="tools">
<button id="project-save" type="button"><svg viewBox="0 0 24 24"><path d="M4 3h13l4 4v14H3V3zM8 3v6h8V3M7 21v-8h10v8"/></svg>保存项目</button>
<button id="project-load" type="button"><svg viewBox="0 0 24 24"><path d="M3 19V5h7l2 3h8v3M3 19l3-8h16l-3 8z"/></svg>加载项目</button>
<button id="exit" title="退出管理员" aria-label="退出管理员" type="button"><svg viewBox="0 0 24 24"><path d="M10 4H4v16h6M10 12h11m-5-5 5 5-5 5"/></svg></button></div>
<button id="retry" hidden>重试管理员连接</button>
<div hidden role="status" id="toast"></div>
<dialog id="modal" aria-labelledby="title">
<header><div><div id="module"></div><h2 id="title"></h2></div><button type="button" id="close" aria-label="关闭">×</button></header>
<form id="saving" autocomplete="off"><label>项目名称<input id="name" maxlength="80" required placeholder="输入项目名称"></label>
<p>仅管理员可见。保存本模块的输入参数，同名项目会新增版本，保留原记录。</p>
<footer><button id="cancel" type="button">取消</button><button type="submit" class="primary">保存到网站</button></footer></form>
<section id="loading"><input id="search" type="search" autocomplete="off" placeholder="按项目名称搜索" aria-label="按项目名称搜索" maxlength="80">
<button id="back" type="button">← 返回项目列表</button><div id="rows"></div><div id="pages"></div></section>
<div role="status" id="msg"></div></dialog>`;
  const $=id=>root.getElementById(id), dialog=$('modal');
  const active=()=>code==='mullion' && document.body.classList.contains('rib-mode') ? 'rib' : code;
  let module, template, searchTimer,toastTimer, epoch=0, offset=0, lastOffset=0, past='',busy=false,loaded=false;
  function node(tag,txt,cls) {
    const e=document.createElement(tag);
    if (txt!==undefined) e.textContent=txt;
    if (cls) e.className=cls;
    return e;
  }
  function button(txt,fn) {
    const b=node('button',txt);b.type='button';b.onclick=fn;return b;
  }
  function toast(txt) {
    clearTimeout(toastTimer);$('toast').textContent=txt;$('toast').hidden=false;
    toastTimer=setTimeout(()=>$('toast').hidden=true,4200);
  }
  async function call(action,params={}) {
    const t=admin.token();
    if (!t) {admin.clear();throw Error('请重新登录');}
    let r, data;
    try {
      r=await fetch(endpoint,{method:'POST',cache:'no-store',credentials:'omit',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+t},
        body:JSON.stringify({module:module||code,action,...params}),signal:AbortSignal.timeout(18000)});
      data=await r.json();
    } catch {throw Error(action==='save'?'未确认保存结果，请先检查项目列表。':'无法连接项目库，请稍后重试。');}
    if (t!==admin.token()) throw Error('会话已结束');
    if (r.status===401 || r.status===403) {admin.clear();throw Error('请重新登录管理员账号。');}
    if (!r.ok) throw Error(({rate:'保存过于频繁，请稍后重试。',missing:'未找到此版本。',invalid:'请检查名称、输入格式及项目大小。'})[data.error]||'项目服务暂不可用，请稍后重试。');
    return data;
  }
  function message(s,error=false) {
    $('msg').textContent=s;$('msg').classList.toggle('error',error);
  }
  function lock(yes) {
    busy=yes;
    for (const e of dialog.querySelectorAll('input,button')) e.disabled=yes;
    dialog.setAttribute('aria-busy',String(yes));
  }
  function open(save) {
    if (!admin.token()) {admin.clear();return;}
    module=active();template=module==='rib' && ribVersion ? ribVersion : version;
    epoch++;past='';offset=lastOffset=0;
    $('title').textContent=save?'保存项目':'加载项目';
    $('module').textContent=labels[module]+'  ·  v'+template;
    $('saving').hidden=!save;$('loading').hidden=save;
    $('name').value=names[module]||'';$('search').value='';
    message('');dialog.showModal();
    const field=$(save?'name':'search');
    if(!save)field.hidden=false;
    field.focus();field.select();
    if (!save) list();
  }
  function finish(data,verb) {
    names[module]=data.name;
    dialog.close();
    toast(verb+'「'+data.name+'」 · 第 '+data.revision+' 版');
  }
  $('saving').onsubmit=async e=>{
    e.preventDefault();
    const name=$('name').value.trim();
    if (!name || /[<>\x00-\x1f]/.test(name)) {message('请填写有效的项目名称。',true);return;}
    if (busy || active()!==module) return;
    lock(true);message('正在保存…');
    try {
      const payload=structuredClone(adapters[module].read());
      const json=JSON.stringify(payload,(_,v)=>{check(typeof v!=='number'||Number.isFinite(v));return v;});
      check(new Blob([json]).size<44000);
      const data=await call('save',{template,name,payload});
      check(data.module===module && Number.isInteger(data.revision));
      finish(data,'已保存');
    } catch(e) {message(e.message,true);} finally {lock(false);}
  };
  async function load(item) {
    if (busy || active()!==module) return;
    if (!window.confirm('加载「'+item.name+'」第 '+item.revision+' 版？\n当前输入将被替换，并按现行模板重新计算。')) return;
    lock(true);message('正在加载…');
    try {
      const data=await call('load',{id:item.id});
      check(data.module===module && data.id===item.id && active()===module);
      const adapter=adapters[module];
      let previous;
      try { previous=structuredClone(adapter.read()); } catch { /* A valid project can replace incomplete input. */ }
      loaded=true;
      try {
        adapter.write(data.payload);
        document.querySelectorAll('input,textarea').forEach(e=>e.autocomplete='off');
      } catch {
        if (previous) adapter.write(previous);
        check(false);
      }
      finish(data,'已加载');
    } catch(e) {message(e.message,true);} finally {lock(false);}
  }
  function row(item) {
    const r=node('div',undefined,'row'),info=node('div'),dt=new Date(item.created_at);
    info.append(node('strong',item.name),node('small','第 '+item.revision+' 版 · '+dt.toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})+' · v'+item.template));
    r.append(info);
    if (!past && item.revision>1) r.append(button('历史',()=>{past=item.name;lastOffset=offset;offset=0;list();}));
    r.append(button('加载',()=>load(item)));
    return r;
  }
  async function list(delay=0) {
    clearTimeout(searchTimer);
    const current=++epoch;
    $('search').hidden=!!past;$('back').hidden=!past;
    $('rows').replaceChildren();$('pages').replaceChildren();message('正在查询…');
    searchTimer=setTimeout(async()=>{
      try {
        const data=await call(past?'history':'list',{name:past||$('search').value.trim(),skip:offset});
        if (current!==epoch) return;
        $('rows').replaceChildren(...data.items.slice(0,10).map(row));
        message(data.items.length ? (past?'全部版本，按保存时间倒序':'同名项目显示最新版，加载后将按现行模板重算。') : '未找到项目。');
        if (offset) $('pages').append(button('上一页',()=>{offset-=10;list();}));
        if (data.items.length>10) $('pages').append(button('下一页',()=>{offset+=10;list();}));
      } catch(e) {
        if (current!==epoch) return;
        message(e.message,true);$('pages').append(button('重试',()=>list()));
      }
    },delay);
  }
  $('search').oninput=()=>{offset=0;list(240);};
  $('back').onclick=()=>{past='';offset=lastOffset;list();};
  $('project-save').onclick=()=>open(true);
  $('project-load').onclick=()=>open(false);
  $('exit').onclick=()=>{if (confirm('退出管理员并清除当前管理会话？已加载的项目将关闭，请先保存修改。')) admin.logout();};
  $('close').onclick=$('cancel').onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(busy)e.preventDefault();};
  dialog.onclose=()=>{epoch++;clearTimeout(searchTimer);$('rows').replaceChildren();$('name').value=$('search').value='';};
  window.addEventListener('calc-admin-end',()=>{
    host.hidden=true;dialog.close();host.remove();if(loaded)location.reload();
  });
  // Avoid restoring private inputs from a browser's back/forward cache.
  window.addEventListener('pagehide',()=>{if(loaded) document.body.replaceChildren();});
  call('status').then(r=>{if(r.admin===true && admin.token())host.hidden=false;})
    .catch(()=>{if(admin.token()) {host.hidden=false;$('tools').hidden=true;$('retry').hidden=false;$('retry').onclick=()=>location.reload();}});
})();
