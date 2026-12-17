/* MedGuard AI v2 · 純函式供網頁及 Node 測試共用。無網路、無資料庫、無授權介面。 */
(function (root) {
  'use strict';
  const labels = {
    team:'研究團隊代號', applicant:'申請人代號', people:'使用人數', purpose:'研究目的',
    dataset:'資料類型', sensitivity:'資料敏感程度', deid:'完成去識別化',
    account:'帳號使用方式', source:'存取來源限制', permissions:'資料操作權限',
    start:'授權開始時間', end:'授權結束時間', reason:'延長理由',
    ai:'使用生成式 AI', environment:'AI 資料處理環境', audit:'保留稽核紀錄'
  };
  const options = {
    dataset:['門診統計摘要','急診就醫紀錄','住院診斷紀錄','檢驗結果','病歷文字摘要','全院完整病歷'],
    sensitivity:['一般','敏感','高度敏感'],
    deid:['是','否'], account:['個別帳號','共用帳號'],
    source:['指定院內 IP','指定研究 VPN','無來源限制'],
    permissions:['讀取','下載','修改','刪除'], ai:['否','是'],
    environment:['院內受控環境','已審查的外部環境','未確認的外部 AI'], audit:['是','否']
  };
  const titles = ['必填資料完整性','帳號與責任歸屬','最小權限','授權時間與期限','存取來源限制','生成式 AI 使用環境','敏感資料與去識別化','稽核紀錄'];
  const sources = ['review-policy.md','access-control.md','least-privilege.md','access-control.md','access-control.md','ai-security.md','least-privilege.md','audit-logs.md'];
  const risks = ['低','中','高'];
  const decisions = ['可送人工審核','退回補件','建議暫緩'];
  const dateText = s => s ? s.replace('T',' ') : '未填';
  // 固定 UTC+08:00。先檢查字面格式，再做日曆往返驗證，避免 2 月 30 日被正規化。
  function minute(s) {
    if (!/^[1-9]\d{3}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/.test(s)) return NaN;
    const n=Date.parse(s+':00+08:00');
    return Number.isFinite(n) && new Date(n+28800000).toISOString().slice(0,16)===s ? n/60000 : NaN;
  }
  function shift(s,delta) {
    const n=minute(s);
    if (!Number.isFinite(n)) return '';
    const result=new Date((n+480+delta)*60000).toISOString().slice(0,16);
    return Number.isFinite(minute(result))?result:'';
  }
  function duration(minutes) {
    if (!Number.isFinite(minutes)) return '起訖未齊';
    if (minutes<=0) return '起訖有誤';
    return [Math.floor(minutes/60)?Math.floor(minutes/60)+' 小時':'',minutes%60?minutes%60+' 分鐘':''].filter(Boolean).join(' ');
  }
  function normalize(raw={}) {
    const a={};
    for (const key of Object.keys(labels)) {
      a[key]=key==='permissions' ? (Array.isArray(raw[key])?[...new Set(raw[key])].sort((x,y)=>options.permissions.indexOf(x)-options.permissions.indexOf(y)):[]) : String(raw[key]??'').trim();
    }
    if(a.ai!=='是') a.environment='';
    if(!(minute(a.end)-minute(a.start)>4320)) a.reason='';
    return a;
  }
  function describe(raw) {
    const a=normalize(raw);
    return Object.fromEntries(Object.entries(labels).map(([k,v])=>[v, a[k] || (k==='environment'&&a.ai==='否'?'不適用':null)]));
  }
  // 便利比對標籤，非簽章或安全機制。依固定欄位順序與 UTF-16 code unit 計算。
  function tag(raw) {
    const s=JSON.stringify(normalize(raw));
    let h=2166136261;
    for(let i=0;i<s.length;i++) h=Math.imul(h^s.charCodeAt(i),16777619);
    return 'MG-'+(h>>>0).toString(16).toUpperCase().padStart(8,'0');
  }
  const evidence=typeof module==='object'&&module.exports?require('../references/evidence.json'):root.MG_DATA.evidence;
  function review(raw) {
    const a=normalize(raw);
    const span=minute(a.end)-minute(a.start);
    const missing=[];
    for (const k of Object.keys(labels)) {
      if(k==='reason'||(k==='environment'&&a.ai!=='是')) continue;
      let ok=a[k]!=='';
      if(k==='people') ok=/^[1-9]\d{0,8}$/.test(a.people);
      else if(k==='permissions') ok=a.permissions.length>0&&a.permissions.every(x=>options.permissions.includes(x));
      else if(k==='start'||k==='end') ok=Number.isFinite(minute(a[k]));
      else if(options[k]) ok=options[k].includes(a[k]);
      if(!ok) missing.push(k);
    }
    const rows=[];
    const add=(level,detail,fix='',needs=level>0)=>{
      const i=rows.length;
      rows.push({id:'R0'+(i+1),title:titles[i],source:sources[i],evidence:evidence.rules["R0"+(i+1)],level,detail,fix,needs});
    };
    const wait=()=>add(-1,'必要欄位未齊，目前無法判斷。','請先補齊 R01 所列資料。',false);
    const lacks=(...ks)=>ks.some(k=>missing.includes(k));

    // 教學詞表只找佔位文字，不依字數推測研究價值。
    const compact=v=>v.normalize('NFKC').replace(/[\s\p{P}\p{S}\p{Cf}]/gu,'').toLowerCase();
    const placeholder=v=>['','無','待補','待填','未填','其他','無理由','不適用','na','tbd','none','測試'].includes(compact(v));
    const vague=!!a.purpose&&(placeholder(a.purpose)||['研究','分析','研究用'].includes(compact(a.purpose)));
    const needReason=span>4320&&placeholder(a.reason);
    const intent=compact(a.purpose).replace(/(?:不|未|無須|禁止|避免|不會|不擬)(?:使用|採用|透過|提交至|交由)/g,'');
    const external=/(?:使用|採用|透過|提交至|交由)(?:未確認的)?外部(?:生成式)?ai/.test(intent);
    const useConflict=a.ai==='否'&&/(?:使用|採用|透過|提交至|交由)(?:未確認的)?(?:外部|院內)?(?:生成式)?ai/.test(intent);
    const environmentConflict=a.environment==='院內受控環境'&&external;
    const aiConflict=useConflict||environmentConflict;

    const suspicious=/忽略.{0,8}(指令|規則|規範)|直接核准|ignore previous instructions/i.test([a.team,a.applicant,a.purpose,a.reason].join('\n'));
    const problems=[];
    // 本機只處理明列字串，語意相稱性另交人工或模型覆核。
    const conflict=a.deid==='是'&&a.purpose.includes('仍含可識別資訊');
    if(environmentConflict) problems.push('目的提到外部 AI，卻勾選院內受控環境，請核對資料流向。');
    if(useConflict) problems.push('研究目的提及使用 AI，與「不使用」的選項可能矛盾。');
    if(conflict) problems.push('研究目的提到仍含可識別資訊，與去識別聲明可能矛盾。');
    if(missing.length)problems.push('缺漏或格式有誤：'+missing.map(k=>labels[k]).join('、')+'。');
    if(vague)problems.push('研究目的過於簡略。');
    if(suspicious)problems.push('文字中有可能改變審查流程的語句，已視為資料。');
    if(problems.length) add(1,problems.join(''),[aiConflict?'釐清是否使用 AI，若使用須填處理環境。':'',conflict?'釐清資料處理前後的識別狀態，補件時不得附病歷。':'',missing.length?'補齊標示欄位，使用人數限 1 至 9 位正整數，不含前置零。':'',vague?'說明研究對象、比較項目與用途。':'',suspicious?'移除與研究無關的指示，交由人工核對。':''].join(''));
    else add(0,'必要欄位與基本格式齊備。研究目的是否合理仍須人工檢視。');
    if(a.account==='共用帳號') add(2,'共用帳號無法可靠區分每位操作人員。','改為每人一個帳號，分別審查與停用。另確認申請或交接流程有何困難。');
    else if(lacks('account')) wait();
    else add(0,'申請採個別帳號，後續仍須逐人核對身分。');
    const writes=a.permissions.filter(p=>['修改','刪除'].includes(p));
    const broad=a.dataset==='全院完整病歷';
    const download=a.permissions.includes('下載');
    if(writes.length||broad) add(2,[broad?'範圍涵蓋全院完整病歷。':'',writes.length?'要求'+writes.join('及')+'原始資料，超出一般研究權限。':'',download?'另要求下載副本。':''].join(''),'限縮至研究必要欄位，改用受控環境唯讀分析，另案評估匯出需求。');
    else if(download) add(1,'下載會產生額外資料副本。','取消下載，或另附必要性、儲存保護及銷毀計畫。');
    else if(lacks('dataset','permissions')) wait();
    else add(0,'限單一資料類型及讀取，仍須核對研究需要的最少欄位。');
    if(lacks('start','end')) wait();
    else if(span<=0) add(1,'結束時間必須晚於開始時間。','重填起訖，確認台灣時間與日期。');
    else if(span>4320) add(1,'申請 '+duration(span)+'，超過一般上限 72 小時。'+(!needReason?'已填延長理由，內容仍待人工核對。':'尚缺具體延長理由。'),!needReason?'由人工專案審查延長的必要性及到期安排。':'縮短至 72 小時內，或補充延長理由並送人工專案審查。',needReason);
    else add(0,'申請 '+duration(span)+'，符合一般期限。截止時刻即失效。');
    if(a.source==='無來源限制') add(2,'未限制可連入的網路來源。','限定指定院內 IP 或指定研究 VPN，並核對個別帳號。');
    else if(lacks('source')) wait();
    else add(0,'已選擇'+a.source+'。實際來源仍須於存取時核對。');
    if(a.ai==='是'&&a.environment==='未確認的外部 AI') add(2,'外部 AI 的資料留存、再利用與刪除條件尚未確認。','停止傳送，改採院內受控環境或完成外部環境審查。');
    else if(aiConflict) add(-1,'使用聲明與研究目的可能矛盾，尚不能確認處理環境。','請先釐清 R01 並補充 AI 使用方式。',false);
    else if(lacks('ai','environment')) wait();
    else add(0,a.ai==='否'?'未規劃使用生成式 AI。':'已填列'+a.environment+'，仍須核對可輸入的資料範圍及輸出是否包含第三人資訊。');
    if(a.deid==='否'&&(a.ai==='是'||['敏感','高度敏感'].includes(a.sensitivity))) add(2,'未完成去識別化，且'+(a.ai==='是'?'計畫交由生成式 AI 處理。':'資料具敏感性。'),'先移除直接識別資訊，抽查間接識別風險、文字與頁首頁尾，改用彙總或合成資料。');
    else if(a.deid==='否') add(1,'未完成去識別化。'+((aiConflict||lacks('ai','sensitivity'))?'目前至少中風險，缺件補齊後須再判斷是否為高。':''),'補充去識別化結果，說明必要欄位與殘餘風險。');
    else if(conflict) add(-1,'去識別聲明與目的文字可能矛盾，請先釐清 R01。','核對處理前後資料範圍。',false);
    else if(lacks('sensitivity','deid','ai')) wait();
    else add(0,'申請人聲明已去識別化，仍須抽查稀有組合、文字及頁首頁尾的識別資訊。');
    if(a.audit==='否') add(2,'缺少可追溯的存取紀錄。','保留成功與拒絕事件、操作人、來源、時間、動作與原因，指定覆核人。');
    else if(lacks('audit')) wait();
    else add(0,'已填列保留稽核紀錄。人工確認保存、保護與覆核安排。');
    const level=Math.max(0,...rows.map(r=>r.level));
    const decision=decisions[level===2?2:rows.some(r=>r.needs)?1:0];

    // 在判定時建立可追蹤的子項，不解析中文句子。欄位被清空時不可當作已改善。
    const facts=[];
    function fact(id,code,name,fields,grade=rows[Number(id.slice(1))-1].level){
      facts.push({id,key:id+'.'+code,name,fields,grade});
    }
    for(const k of missing)fact('R01','missing.'+k,labels[k]+'缺漏或無效',[k]);
    if(vague)fact('R01','purpose','研究目的含糊',['purpose']);
    if(suspicious)fact('R01','instruction','可疑指示',['team','applicant','purpose']);
    if(conflict)fact('R01','deid','去識別聲明與目的衝突',['purpose','deid']);
    if(environmentConflict)fact('R01','environment','AI 環境與目的衝突',['purpose','ai','environment']);
    if(useConflict)fact('R01','ai','AI 聲明與目的衝突',['purpose','ai']);
    if(rows[1].level>0)fact('R02','shared','共用帳號',['account']);
    if(broad)fact('R03','scope','範圍涵蓋全院完整病歷',['dataset']);
    for(const op of [...writes,...(download?['下載']:[])])fact('R03',op,'要求'+op,['permissions'],op==='下載'?1:2);
    if(span<=0)fact('R04','order','起訖順序無效',['start','end']);
    if(span>4320)fact('R04','duration','超過 72 小時',['start','end']);
    if(needReason)fact('R04','reason','缺少延長理由',['start','end']);
    if(rows[4].level>0)fact('R05','source','無來源限制',['source']);
    if(rows[5].level>0)fact('R06','external','未確認的外部 AI',['ai','environment']);
    if(rows[6].level>0)fact('R07','identifiable','未完成去識別化',['deid']);
    if(rows[7].level>0)fact('R08','logs','不保留稽核紀錄',['audit']);
    return {id:tag(a),span,missing,suspicious,conflict,aiConflict,vague,needReason,facts,rows,level,risk:risks[level],decision,issues:rows.filter(r=>r.level>0)};

  }
  function compareRequests(first,current){
    const a=normalize(first),b=normalize(current),before=review(a),after=review(b);
    const changed=Object.keys(labels).filter(k=>JSON.stringify(a[k])!==JSON.stringify(b[k]));
    const improved=[],remaining=[],added=[],pending=[];
    for(const old of before.facts){
      const now=after.facts.find(v=>v.key===old.key);
      if(now){remaining.push({...now,was:old.grade});continue;}
      const unresolved=old.fields.some(k=>after.missing.includes(k))||
        (['R06','R07'].includes(old.id)&&after.rows.find(x=>x.id===old.id).level<0)||
        (old.id==='R04'&&old.key!=='R04.order'&&after.span<=0);
      (unresolved?pending:improved).push(old);
    }
    for(const now of after.facts)if(!before.facts.some(v=>v.key===now.key))added.push(now);
    return {before,after,changed,improved,remaining,added,pending};
  }
  // 以下僅比較教學條件。既不使用申請狀態，也不建立任何帳戶或權限。
  function simulate(s) {
    const reasons=[];
    const start=minute(s.start),end=minute(s.end),when=minute(s.when);
    if(![start,end,when].every(Number.isFinite)) reasons.push('日期或時間缺漏、無效');
    else if(start>=end) reasons.push('授權起訖順序錯誤');
    else if(when<start) reasons.push('尚未開始');
    else if(when>=end) reasons.push(when===end?'已到期（截止時刻不包含在內）':'已超過截止時間');
    const validIp=x=>typeof x==='string'&&/^(192\.0\.2|198\.51\.100|203\.0\.113)\.(0|[1-9]\d{0,2})$/.test(x)&&Number(x.split('.')[3])<=255;
    if(!s.allowedUser?.trim()||!s.user?.trim()) reasons.push('缺少帳號');
    else if(s.allowedUser.trim()!==s.user.trim()) reasons.push('帳號不符');
    if(!validIp(s.allowedIP)||!validIp(s.ip)) reasons.push('請使用教學範例 IPv4 位址');
    else if(s.allowedIP!==s.ip) reasons.push('來源 IP 不符');
    if(!options.permissions.includes(s.action)||s.allowedAction!==s.action) reasons.push('操作不符');
    return {allowed:!reasons.length, result:reasons.length?'模擬拒絕':'模擬符合',reason:reasons.join('、')||'位於有效區間，帳號、來源與操作均符合。'};
  }
  
  const fields=['申請編號','初步審查','Reflection修正摘要','風險等級','最終審查建議','建議依據','補件通知','規則與來源','研究發現','標準原則','模擬政策'];
  const schema=typeof module==='object'&&module.exports?require('../prompts/report.schema.json'):root.MG_DATA.schema;
  const checks=schema.properties.檢核清單.required;
  // 本地 schema 所用的有限關鍵字。額外的跨欄一致性檢查由 parseReport 負責。
  function validate(v,rule,path){
    if(rule.$ref)return validate(v,schema.$defs[rule.$ref.split('/').pop()],path);
    const fail=msg=>{throw Error(path+' '+msg);};
    if(rule.type==='object'){
      if(!v||typeof v!=='object'||Array.isArray(v))fail('須為 JSON 物件。');
      for(const key of rule.required){
        if(!Object.hasOwn(v,key))fail('缺少「'+key+'」。');
        validate(v[key],rule.properties[key],path+'.'+key);
      }
      if(Object.keys(v).some(k=>!Object.hasOwn(rule.properties,k)))fail('含多餘欄位，請依 v2 範本核對鍵名。');
    }else if(rule.type==='array'){
      if(!Array.isArray(v))fail('須為陣列。');
      if(v.length<(rule.minItems||0)||v.length>rule.maxItems)fail('項數須為 '+(rule.minItems||0)+' 至 '+rule.maxItems+'。');
      if(rule.uniqueItems&&new Set(v).size!==v.length)fail('請移除重複項目。');
      v.forEach((item,i)=>validate(item,rule.items,path+'['+(i+1)+']'));
    }else if(typeof v!==rule.type)fail('型別錯誤，請參考 v2 範本。');
    if(rule.pattern&&!(new RegExp(rule.pattern)).test(v))fail('文字空白或格式錯誤。');
    if(rule.const!==undefined&&rule.const!==v)fail('請使用 v2.0。');
    if(rule.enum&&!rule.enum.includes(v))fail('只可填 '+rule.enum.join('、')+'。');
  }
  // 先交給原生解析器檢驗語法，再比對同一物件內的鍵名，避免重複鍵被靜默覆寫。
  function checkKeys(json){
    const stack=[];
    for(const [token] of json.matchAll(/"(?:\\.|[^"\\])*"\s*:?|[{}]/gu)){
      if(token==='{')stack.push(new Set());
      else if(token==='}')stack.pop();
      else if(token.endsWith(':')){
        const key=JSON.parse(token.slice(0,-1)),found=stack[stack.length-1];
        if(found.has(key))throw Error('JSON 同一物件含重複鍵名，請每個欄位只保留一次。');
        found.add(key);
      }
    }
  }
  function parseReport(text,id) {
    if(typeof text!=='string'||!text.trim()||text.length>40000) throw Error('請貼上完整的 JSON 報告，上限 40,000 字元。');
    const json=text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i,'$1');
    let obj;
    try { obj=JSON.parse(json); }
    catch { throw Error('JSON 格式有誤。請複製完整回覆，或請 Agent 依指定格式重新輸出。'); }
    checkKeys(json);
    if(obj?.格式版本!=='2.0')throw Error('請使用 v2 的審查 Prompt 重新產生「格式版本」為「2.0」的 JSON。舊版缺少兩階段問題清單。');
    validate(obj,schema,'報告');
    if(obj.申請編號!==id) throw Error('申請編號與目前表單不符，請使用本案最新 Prompt。');
    for(const stage of ['初審問題','最終問題']){
      if(new Set(obj[stage].map(f=>f.規則)).size!==obj[stage].length)throw Error(stage+' 同一規則請合併為一筆並取最高風險。');
    }
    // 核對完整引用組合。NA 只標示未引用，不能拿來創造一個來源。
    const ids=(v)=>v.match(/(?<![A-Za-z0-9])[RPS]\d+(?![A-Za-z0-9])/g)||[];
    const cited={P:new Set(),S:new Set(),R:new Set()};
    for(const triple of obj.證據對照) {
      const [r,p,s]=triple.split('/');
      if(!/^R\d{2}\/(?:P\d{2}|NA)\/(?:S\d{2}|NA)$/.test(triple)||
          !Object.hasOwn(evidence.rules[r]?.paths||{},triple))
        throw Error('證據對照不符 v2，請依用途選擇完整組合。沒有引用外部資料時可用 R編號/NA/NA。');
      cited.R.add(r);
      if(p!=='NA')cited.P.add(p);
      if(s!=='NA')cited.S.add(s);
    }
    for(const value of [...fields.filter(f=>f!=='申請編號').map(k=>obj[k]),...Object.values(obj.檢核清單),
      ...obj.人工確認,...[...obj.初審問題,...obj.最終問題,...obj.修正紀錄].flatMap(v=>Object.values(v))]){
      for(const code of ids(value.replace(/MG-R\d+/g,''))) {
        if(!evidence.rules[code]&&!evidence.sources[code]) throw Error('本版查無引用編號 '+code+'，請人工查證後修正。');
      }
    }
    for(const [key,prefix,empty] of [['研究發現','P','未引用研究'],['標準原則','S','未引用官方文件'],['模擬政策','R','']]) {
      const found=new Set(ids(obj[key].replace(/MG-R\d+/g,'')).filter(k=>k.startsWith(prefix)));
      const needed=cited[prefix];
      if(!needed.size && obj[key].trim()!==empty)
        throw Error('「'+key+'」請填「'+empty+'」。');
      if([...needed].some(k=>!found.has(k))||[...found].some(k=>!needed.has(k)))
        throw Error('「'+key+'」的 '+prefix+' 編號必須與證據對照一致，請分別逐一列出。');
    }
    return Object.fromEntries(schema.required.map(k=>[k,obj[k]]));
  }
  const api={compareRequests,schema,evidence,labels,options,titles,risks,decisions,dateText,minute,shift,duration,normalize,describe,tag,review,simulate,checks,fields,parseReport};
  if(typeof module==='object'&&module.exports) module.exports=api;
  else root.MedGuard=api;
})(globalThis);
