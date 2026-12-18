(()=>{'use strict';const {catalog,selectRows}=window.StructuralTables;const $=id=>document.getElementById(id);let current=catalog[0],visible=[],selected=70;
const fmt=(v,n=2)=>Number(v).toLocaleString('en-US',{maximumFractionDigits:n,minimumFractionDigits:0});
function option(value,label){const o=document.createElement('option');o.value=value;o.textContent=label;return o;}
catalog.forEach(t=>$('catalog').append(option(t.id,t.title)));
const requestedTable=new URLSearchParams(window.location.search).get('table');if(catalog.some(t=>t.id===requestedTable))$('catalog').value=requestedTable;
function setTable(){current=catalog.find(t=>t.id===$('catalog').value)||catalog[0];$('diameter').replaceChildren(option('','全部规格'));current.rows.forEach(r=>$('diameter').append(option(r.diameter,r.diameter+' mm')));$('minimum').value='';selected=current.rows.some(r=>r.diameter===70)?70:current.rows[0].diameter;
const src=current.source,std=current.standard;$('source').textContent=`${src.publisher}，${src.edition}。${src.file}，印刷第 ${src.printedPage} 页${src.pdfPage?`（PDF 第 ${src.pdfPage} 页）`:''}。`;
$('publisher').href=src.url;$('standard').href=std.url;$('standard').textContent=`${std.title} 第 ${std.clause} 条（${std.type}），γR = ${std.factor.toFixed(1)}`;
$('assumptions').textContent=current.assumptions;$('scope').textContent=current.scope+(current.productStandards.length?' 产品依据：'+current.productStandards.join('、')+'。':' 所附厂家页面未列产品执行标准。');
$('provenance').textContent=`数据版本 ${current.version}，核对日期 ${current.updated}。`+(src.sha256?`原文件 SHA-256：${src.sha256}。原版手册由使用方归档，厂家入口可能提供其他版本。`:src.evidence);
$('basis-formula').textContent=current.forceSymbol==='Fuk'?'标准值 = Fuk；设计张拉力 Fd = Fuk / 2':'参考换算 = 最小破断拉力 / 2；标准值映射尚未确认';
$('basis-note').textContent=current.forceSymbol==='Fuk'?'本表不使用厂家手册中的 FRd 列。设计张拉力为抗拉力设计值，不是施工预张拉力或最低预拉力。实际承载力仍需结合设计轴力、结构重要性系数及连接条件验算。':'原表未给出单重及 EA，本表不填造这些数据。最小破断拉力保留厂家原名称；除以 2 的参考结果不是施工预张拉力。';
$('table-hint').textContent=`始终展示全部 ${current.rows.length} 个规格，高亮选中行。点击索径查看换算。原始参数按厂家表录入，换算值显示时取小数。`;
$('minimum-label').textContent=current.designLabel+'下限 [kN]';
$('columns').replaceChildren();for(const [,label] of current.columns){const th=document.createElement('th');th.scope='col';th.textContent=label;$('columns').append(th);}
render();document.querySelector('.table-scroll').scrollTo(0,0);}
function showSelection(){const r=visible.find(v=>v.diameter===selected);$('metrics').replaceChildren();if(!r){$('selection-title').textContent='无匹配规格';$('socket').textContent='';$('formula').textContent='';return;}$('selection-title').textContent=`选中规格：公称索径 ${r.diameter} mm`;$('socket').textContent=r.socket?`索头：${r.socket}`:`参考结构：${r.structure}`;for(const [label,val,unit] of [[current.forceLabel,r.fuk,'kN'],[current.designLabel,r.design,'kN'],['公称金属断面积',r.area,'mm²'],['面积等效圆直径',r.equivalentDiameter,'mm']]){const box=document.createElement('div');box.className='metric';const l=document.createElement('span'),v=document.createElement('strong'),u=document.createElement('em');l.textContent=label;v.textContent=fmt(val);u.textContent=unit;box.append(l,v,u);$('metrics').append(box);}$('formula').textContent=`${current.designLabel} = ${fmt(r.fuk)} / 2 = ${fmt(r.design,3)} kN；deq = √(4 × ${fmt(r.area)} / π) = ${r.equivalentDiameter.toFixed(3)} mm。`;
}
function render(){try{visible=selectRows(current,$('diameter').value,$('minimum').value);$('error').hidden=true;}catch(e){visible=[];$('error').textContent=e.message;$('error').hidden=false;}
if(!visible.some(r=>r.diameter===selected))selected=visible[0]?.diameter;$('rows').replaceChildren();for(const r of current.rows){const tr=document.createElement('tr');if(r.diameter===selected)tr.className='selected-row';const first=document.createElement('td'),btn=document.createElement('button');btn.type='button';btn.textContent=r.diameter;btn.setAttribute('aria-label',`查看 ${r.diameter} mm 索径换算`);btn.setAttribute('aria-pressed',String(r.diameter===selected));btn.addEventListener('click',()=>{selected=r.diameter;$('diameter').value=String(r.diameter);$('minimum').value='';render();});first.append(btn);tr.append(first);for(const [key] of current.columns.slice(1)){const td=document.createElement('td');td.textContent=cell(r,key);tr.append(td);}$('rows').append(tr);}$('count').textContent=`全部 ${current.rows.length} 个规格，查询匹配 ${visible.length} 个`;$('empty').hidden=visible.length>0;$('export').disabled=visible.length===0;showSelection();}
function cell(r,key){const v=r[key];return key==='equivalentDiameter'?v.toFixed(3):typeof v==='number'?fmt(v,key==='design'?3:2):v??'—';}
function csv(){const q=x=>'"'+String(x??'').replaceAll('"','""')+'"';const src=current.source,std=current.standard;const lines=[['表格',current.title],['来源文件',src.file],['版本与页码',`${src.edition} 印刷${src.printedPage}页${src.pdfPage?' PDF第'+src.pdfPage+'页':''}`],['规范依据',`${std.title} ${std.clause}条，拉索γR=${std.factor}`],['数据版本',`${current.version} · ${current.updated}`],['适用条件',current.scope],['产品依据',current.productStandards.join('；')],['计算约定',current.assumptions],['公式',`${current.designLabel}=${current.forceSymbol}/2; deq=sqrt(4*A/pi)`],['文件核验',src.sha256||src.evidence],current.columns.map(c=>c[1]),...visible.map(r=>current.columns.map(([key])=>key==='equivalentDiameter'?r[key].toFixed(6):r[key]))];return '\uFEFF'+lines.map(row=>row.map(q).join(',')).join('\r\n');}
$('catalog').addEventListener('change',setTable);$('diameter').addEventListener('change',render);$('minimum').addEventListener('input',render);$('reset').addEventListener('click',()=>{$('diameter').value='';$('minimum').value='';selected=70;render();});$('export').addEventListener('click',()=>{const url=URL.createObjectURL(new Blob([csv()],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='幕墙结构表格查询_'+current.id+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
window.calcProjectAdapter=P=>({
  read:()=>({fields:P.read(['catalog','diameter','minimum']),selected:selected??null}),
  write(d){
    P.put(d.fields,['catalog']);setTable();P.put(d.fields,['diameter','minimum']);
    P.check(d.selected===null || Number.isFinite(d.selected));selected=d.selected;render();
  }
});

setTable();})();
