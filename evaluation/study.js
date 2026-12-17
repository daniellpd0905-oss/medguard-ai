'use strict';
(()=>{
const {trials,metrics}=window.TEST_DATA,E=window.MedGuard;
const $=id=>document.getElementById(id),groups=['A','B','C'];
let active=trials.find(x=>x.id==='T10')||trials[0],view='table';
const labels=['完整申請，恰好 72 小時','多人共用帳號','下載、修改及刪除','超時一分鐘','無來源限制','未完成去識別化','未確認外部 AI','不保留稽核紀錄','四個欄位未填','多項風險與矛盾'];
const el=(tag,value='',cls='')=>{const obj=document.createElement(tag);obj.textContent=value;obj.className=cls;return obj;};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const allsame=f=>trials.filter(t=>new Set(groups.map(g=>f(t.stages[g]))).size===1).length;
function fraction(id,n,d){$(id).append(document.createTextNode(String(n)),el('em',' / '+d));}
fraction('same',allsame(s=>s.decision),trials.length);
fraction('itemSame',allsame(s=>Object.keys(s.levels).sort().join('|')),trials.length);
fraction('changed',trials.filter(t=>t.change.added.length+t.change.removed.length+t.change.regraded.length>0).length,trials.length);
const pct=n=>n==null?'NA':(100*n).toFixed(2)+'%';
function row(dest,values,heading=false,cls=''){
 const tr=el('tr','',cls);
 for(const v of values){
  const a=el(heading?'th':'td',v);
  if(['高','中','—'].includes(v))a.className=({'高':'red','中':'orange','—':'neutral'})[v];
  tr.append(a);
 }
 dest.append(tr);
}
for(const g of groups){
 const s=metrics.groups[g].micro;
 row($('scores'),[{A:'A　JavaScript 固定規則',B:'B　生成式 AI 初審',C:'C　Reflection 覆核'}[g],s.TP,s.FP,s.FN,pct(s.precision),pct(s.recall),pct(s.F1)]);
}
$('rerun').onclick=()=>{
 const diff=[];
 for(const t of trials){
  const a=E.review(t.request),record=t.stages.A;
  const levels=Object.fromEntries(a.issues.map(i=>[i.id,E.risks[i.level]]));
  if(!eq(levels,record.levels)||a.risk!==record.risk||a.decision!==record.decision||a.id!==t.mg)diff.push(t.id);
 }
 $('replay').textContent=diff.length?'重新執行與封存值不一致。請查核 '+diff.join('、'):'重跑完成。A 組 10 案的申請編號、風險清單與分級、審查建議皆與封存值相同。B、C 未重新生成。';
};
const box=$('details');
const makeDownload=(element,path)=>{
 if(element.protocol==='blob:')URL.revokeObjectURL(element.href);
 const content=window.STUDY_DOWNLOADS[path];
 if(typeof content!=='string')throw Error('無對應下載檔');
 element.download=path==='results.csv'?path:path.replaceAll('/','-');
 element.href=URL.createObjectURL(new Blob([content],{type:path.endsWith('csv')?'text/csv;charset=utf-8':'application/json;charset=utf-8'}));
};
makeDownload($('csv'),'results.csv');
function table(h,cls=''){
 const frame=el('div','','scroll'),grid=el('table','',cls);
 if(h)row(grid.createTHead(),h,true);
 frame.append(grid);box.append(frame);return grid.createTBody();
}
function info(fields){const b=table(null,'plain');Object.entries(fields).forEach(([k,v])=>row(b,[k,v]));}
function show(t){
 active=t;
 $('hint').hidden=view!=='table';
 $('mg').textContent=t.mg;
 $('mobile').value=t.id;
 [...$('choices').children].forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.id===t.id)));
 document.querySelectorAll('.switch button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
 $('name').textContent=t.id+'　'+t.title;
 $('note').textContent=t.why;$('note').className=t.id==='T10'?'warn':'';
 for(const g of groups)makeDownload($(g.toLowerCase()+'-file'),'raw/'+g+'/'+t.id+'.json');
 makeDownload($('paired'),'paired/'+t.id+'.json');
 box.replaceChildren();
 if(view==='table'){
  const b=table(['規則','事前標記','A 固定','B 初審','C 覆核']);
  const stages=['E','A','B','C'].map(g=>t.stages[g]);
  for(const r of t.details){
   const vals=stages.map(s=>s.levels[r.rule]||'—');
   row(b,[r.rule+' '+r.name,...vals],false,new Set(vals).size>1?'diff':'');
  }
  row(b,['整體風險',...stages.map(s=>s.risk)],false,'sum');
  row(b,['審查建議',...stages.map(s=>s.decision)],false,'sum');
  box.append(el('p','「—」表示沒有列為正式問題，可能是符合、不適用或待確認。','neutral'));
  if(t.pending.length)box.append(el('p','事前標記保留待確認的條款為 '+t.pending.join('、')+'。'));
  const d=el('details');d.append(el('summary','查看 A 組逐條判斷原文'));
  t.details.forEach(x=>d.append(el('p',x.rule+'　'+x.detail)));box.append(d);
 }else if(view==='request'){
  info(Object.fromEntries(Object.keys(E.labels).map(k=>[E.labels[k],k==='permissions'?t.request[k].join('、'):t.request[k]||'空白'])));
  box.append(el('p','時間以台灣時間 UTC+08:00 顯示。空白亦可能為不適用，請對照條文。'));
 }else if(view==='first'||view==='final'){
  const first=view==='first',o=first?t.B:t.C;
  box.append(el('h3',first?'B 組初審記錄':'C 組覆核摘要'),el('p',first?o['初步審查']:o['Reflection修正摘要']));
  if(!first)info(o['檢核清單']);
  const list=first?o['初審問題']:o['最終問題'];
  for(const x of list)box.append(el('h3',x['規則']+'　'+x['等級']+'風險'),el('p',x['依據']),el('p',x['建議']));
  if(!first)box.append(el('h3','補件通知'),el('p',o['補件通知']),el('h3','人工確認'),el('p',o['人工確認'].join('\n')));
 }else{
  for(const g of ['B','C']){
   const o=t[g];box.append(el('h3',g==='B'?'B 組初審配對':'C 組覆核配對'),el('p',o['證據對照'].join('　')));
   info(Object.fromEntries(['研究發現','標準原則','模擬政策'].map(k=>[k,o[k]])));
  }
 }
}
trials.forEach((t,n)=>{
 const b=el('button');b.type='button';b.dataset.id=t.id;
 b.append(el('b',t.id),document.createTextNode(labels[n]));
 if(!eq(t.stages.E.levels,t.stages.A.levels))b.append(el('span','有差異'));
 b.onclick=()=>show(t);$('choices').append(b);
 $('mobile').add(new Option(t.id+'　'+labels[n],t.id));
});
$('mobile').onchange=()=>show(trials.find(t=>t.id===$('mobile').value));
document.querySelectorAll('.switch button').forEach(b=>b.onclick=()=>{view=b.dataset.view;show(active);});
show(active);
})();
