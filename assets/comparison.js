/* 同一份比較結果供畫面、下載與列印使用。只比較明示資料，不從模型散文猜測規則。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const E=node?require('./engine.js'):root.MedGuard;
const ids=list=>list.map(i=>i.id).join('、')||'無';
const label=(x)=>x?x.等級+'風險':'未列問題';
function compareAI(raw,a){
  const request=E.normalize(raw),r=E.review(request);
  const stages=[
    {name:'本機規則',risk:r.risk,decision:r.decision},
    {name:'AI 初審',risk:a.初審風險等級,decision:a.初審建議,list:a.初審問題},
    {name:'AI 覆核後',risk:a.風險等級,decision:a.最終審查建議,list:a.最終問題}
  ];
  const rows=r.rows.map(rule=>{
    const {id,title,level}=rule;
    const initial=a.初審問題.find(i=>i.規則===id),final=a.最終問題.find(i=>i.規則===id);
    const local=level>0?E.risks[level]:'';
    const grades=[local,initial?.等級,final?.等級];
    const status=new Set(grades.filter(Boolean)).size>1?'等級不同':
      grades.every(Boolean)?'三方列出':!grades.some(Boolean)?(level<0?'待核對':'均未列出'):
      !local?'AI 額外提出':!initial&&final?'覆核補列':initial&&!final?'覆核移除':'僅本機列出';
    return {id,title,local,initial,final,status,values:[local?local+'風險':level<0?'待確認':'符合',label(initial),label(final)]};
  });
  const common=rows.filter(t=>t.local&&t.initial&&t.final);
  const differences=rows.filter(t=>t.status==='等級不同');
  const missing=phase=>rows.filter(t=>t.local&&!t[phase]);
  const extra=phase=>rows.filter(t=>!t.local&&t[phase]);
  const changes=rows.filter(t=>t.initial?.等級!==t.final?.等級);
  const summary=[
    ['三方共同發現的問題',ids(common)],
    ['AI 可能遺漏','初審 '+ids(missing('initial'))+'　／　覆核後 '+ids(missing('final'))],
    ['AI 額外提出','初審 '+ids(extra('initial'))+'　／　覆核後 '+ids(extra('final'))],
    ['風險等級差異','整體 '+(new Set(stages.map(t=>t.risk)).size===1?'一致':'不同')+'　／　同項不同等級 '+ids(differences)],
    ['覆核前後變化',changes.map(t=>t.id+' '+t.values[1]+' → '+t.values[2]).join('、')||'問題編號與等級未變']
  ];
  const flags=[];
  for(const phase of ['initial','final']){
    const stage=stages[phase==='initial'?1:2];
    const {name,risk,decision,list}=stage;
    if(missing(phase).length)flags.push(name+'未列 '+ids(missing(phase))+'，請回查申請原值及本機判斷。');
    if(extra(phase).length)flags.push(name+'另列 '+ids(extra(phase))+'，請核對文字語意、缺件及院規。');
    if(risk!==r.risk||decision!==r.decision)flags.push(name+'與本機分級或建議不同。請核對最高風險與例外條件。');
    const worst=list.some(v=>v.等級==='高')?'高':list.length?'中':'低';
    const suggested=worst==='高'?'建議暫緩':worst==='低'||(list.length===1&&list[0].規則==='R04'&&r.span>4320&&!r.needReason)?'可送人工審核':'退回補件';
    if(worst!==risk||suggested!==decision)flags.push(name+'的問題清單、分級與建議可能不一致，請查決策順序。');
  }
  if(differences.length)flags.push('逐項核對 '+ids(differences)+' 的風險等級。');
  const uncovered=a.最終問題.filter(v=>!a.證據對照.some(t=>t.startsWith(v.規則+'/')));
  if(uncovered.length)flags.push('最終問題缺引用組合 '+uncovered.map(t=>t.規則).join('、')+'。');
  const revised=rows.filter(t=>t.initial?.等級!==t.final?.等級||t.initial?.建議!==t.final?.建議||t.initial?.依據!==t.final?.依據);
  const noReason=revised.filter(v=>!a.修正紀錄.some(c=>c.規則===v.id));
  if(noReason.length)flags.push('覆核改動缺修正紀錄 '+ids(noReason)+'。');
  if(!a.修正紀錄.length&&(a.初審風險等級!==a.風險等級||a.初審建議!==a.最終審查建議))flags.push('整體判斷改變，需提供修正依據。');
  if(a.證據對照.includes('R01/P08/S01')&&!r.missing.length)flags.push('未檢出欄位缺漏，請確認 P08 是否適用。');
  if(a.證據對照.includes('R01/NA/S04')&&!r.suspicious)flags.push('本機未見可疑字詞，請核實 S04 指示干擾判斷。');
  if(a.證據對照.includes('R07/P11/S01')&&!['病歷文字摘要','全院完整病歷'].includes(request.dataset))flags.push('確認有無文字，P11 僅研究合成信函。');
  if(r.rows.some(x=>x.level<0))flags.push('未定欄位仍須確認 '+ids(r.rows.filter(x=>x.level<0))+'。');
  return {stages,rows,summary,flags};
}
const columns={when:'存取時間',user:'帳號',ip:'來源 IP',action:'操作',result:'結果',reason:'原因',start:'授權開始（含）',end:'授權截止（不含）',allowedUser:'指定帳號',allowedIP:'指定 IP',allowedAction:'允許操作',preloaded:'事件來源'};
function logFiles(events){
  // 跨試算表轉換不保證無損，JSON 保留未改寫的當次快照。
  const cell=val=>{
    let s=String(val);
    if(/^[\s\u0000-\u001f\uFEFF]*[=+\-@＝＋－＠]/u.test(s))s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  };
  const table=[['序號','時區',...Object.values(columns)]];
  events.forEach((entry,i)=>table.push([events.length-i,'UTC+08:00',...Object.keys(columns).map(k=>
    k==='preloaded'?(entry.preloaded?'案例預載':'手動執行'):entry[k])]));
  return {csv:table.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n',
    json:JSON.stringify({格式版本:'2.0',類型:'教學模擬，無授權效力',時區:'UTC+08:00',有效區間:'[start,end)',順序:'新至舊',events},null,2)};
}
const api={compareAI,logFiles};
if(node)module.exports=api;else root.MGCompare=api;
})(globalThis);
