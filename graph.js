/* Local task graph. Task content is imported privately, never bundled in releases. */
const TASK_DOMAINS={work:{label:'محل کار',icon:'▣'},home:{label:'خانه و خانواده',icon:'⌂'},personal:{label:'شخصی',icon:'●'}};
const DELEGATED_PREREQS_KEY='karnama.prereqs.v1';
function loadDelegatedPrereqs(){
  try{
    const raw=JSON.parse(localStorage.getItem(DELEGATED_PREREQS_KEY));
    return raw&&typeof raw==='object'?raw:{};
  }catch(e){return {}}
}
function saveDelegatedPrereqs(map=S.delegatedPrereqs){
  try{
    localStorage.setItem(DELEGATED_PREREQS_KEY,JSON.stringify(map||{}));
    return true;
  }catch(e){return false}
}
if(typeof S!=='undefined'&&!S.delegatedPrereqs)S.delegatedPrereqs=loadDelegatedPrereqs();

function prerequisiteLinkKey(link){
  if(!link||typeof link!=='object')return '';
  if(link.kind==='outbox-batch')return 'outbox-batch:'+String(link.batchId||'');
  if(link.kind==='outbox')return 'outbox:'+String(link.id||'');
  return 'task:'+String(link.id??'');
}
function taskPrerequisiteLinks(t){
  if(!t)return [];
  if(String(t.id).startsWith('del-')){
    if(!S.delegatedPrereqs)S.delegatedPrereqs=loadDelegatedPrereqs();
    const entry=S.delegatedPrereqs[String(t.id)];
    return Array.isArray(entry?.links)?entry.links:(Array.isArray(entry)?entry:[]);
  }
  return Array.isArray(t.meta?.prerequisites)?t.meta.prerequisites:[];
}
function resolvePrerequisiteLink(link){
  if(!link||typeof link!=='object')return {exists:false,done:true,status:'done',title:'',subtitle:''};
  const outbox=(typeof TEAM!=='undefined'&&Array.isArray(TEAM?.outbox))?TEAM.outbox:[];
  if(link.kind==='outbox-batch'){
    const items=outbox.filter(x=>String(x?.batchId||'')===String(link.batchId||''));
    if(!items.length)return {exists:false,done:true,status:'done',title:link.title||'',subtitle:''};
    const done=items.every(m=>m.status==='done');
    const inProg=!done&&items.some(m=>m.status==='in_progress');
    const teamLabel=link.toName||items[0].teamName||'';
    return {
      exists:true,
      done,
      status:done?'done':(inProg?'in_progress':'pending'),
      title:items[0].title||link.title||'کار گروهی',
      subtitle:teamLabel?`تیم ${teamLabel}`:'ارجاع گروهی',
    };
  }
  if(link.kind==='outbox'){
    const d=outbox.find(x=>String(x?.id)===String(link.id));
    if(!d)return {exists:false,done:true,status:'done',title:link.title||'',subtitle:''};
    const done=d.status==='done';
    const who=d.toName||link.toName||'';
    return {
      exists:true,
      done,
      status:d.status||'pending',
      title:d.title||link.title||'ارجاع تیمی',
      subtitle:who?`ارجاع به ${who}`:'ارجاع تیمی',
    };
  }
  const p=typeof byId==='function'?byId(link.id):(S.tasks||[]).find(x=>String(x.id)===String(link.id));
  if(!p)return {exists:false,done:true,status:'done',title:link.title||'',subtitle:''};
  const today=typeof TODAY==='function'?TODAY():new Date().toISOString().slice(0,10);
  const done=p.rep?(typeof isDone==='function'?isDone(p,today):Boolean(p.done)):Boolean(p.done);
  const status=done?'done':(p.meta?.delegated?.status==='in_progress'?'in_progress':'pending');
  const subtitle=p.meta?.delegated?`از طرف ${p.meta.delegated.fromName||'هم‌تیمی'}`:'';
  return {exists:true,done,status,title:p.title||link.title||'پیش‌نیاز',subtitle};
}
function allTaskPrerequisiteDisplayItems(t){
  if(!t)return [];
  const items=[];
  const seen=new Set();
  for(const link of taskPrerequisiteLinks(t)){
    const key=prerequisiteLinkKey(link);
    if(!key||seen.has(key))continue;
    const res=resolvePrerequisiteLink(link);
    if(!res.exists)continue;
    seen.add(key);
    items.push({key,link,title:res.title,subtitle:res.subtitle,done:res.done,status:res.status});
  }
  const m=t.meta||{};
  const legacyIds=[...new Set([...(m.prerequisiteTaskIds||[]),...(m.prerequisiteTaskId?[m.prerequisiteTaskId]:[])])];
  for(const lid of legacyIds){
    const key='task:'+String(lid);
    if(seen.has(key))continue;
    const p=(S.tasks||[]).find(x=>String(x.id)===String(lid));
    if(!p)continue;
    seen.add(key);
    items.push({key:'legacy:'+String(lid),link:{kind:'task',id:p.id,title:p.title},title:p.title,subtitle:'',done:Boolean(p.done),status:p.done?'done':'pending'});
  }
  return items;
}
function wouldCreatePrerequisiteCycle(targetTaskId,candidateLink){
  if(!candidateLink||(candidateLink.kind&&candidateLink.kind!=='task'))return false;
  const targetStr=String(targetTaskId);
  const startStr=String(candidateLink.id);
  if(!startStr||targetStr===startStr)return true;
  const queue=[startStr];
  const visited=new Set([startStr]);
  while(queue.length){
    const curId=queue.shift();
    const cur=typeof byId==='function'?byId(curId):(S.tasks||[]).find(x=>String(x.id)===curId);
    if(!cur)continue;
    const nextIds=[];
    for(const l of taskPrerequisiteLinks(cur)){
      if(!l.kind||l.kind==='task')nextIds.push(String(l.id));
    }
    const cm=cur.meta||{};
    for(const lid of [...(cm.prerequisiteTaskIds||[]),...(cm.prerequisiteTaskId?[cm.prerequisiteTaskId]:[])]){
      nextIds.push(String(lid));
    }
    for(const nid of nextIds){
      if(!nid)continue;
      if(nid===targetStr)return true;
      if(!visited.has(nid)){visited.add(nid);queue.push(nid)}
    }
  }
  return false;
}
function addTaskPrerequisite(targetId,rawLink){
  const base=typeof byId==='function'?byId(targetId):(S.tasks||[]).find(x=>String(x.id)===String(targetId));
  if(!base||!rawLink)return {ok:false,reason:'not_found'};
  const clean={
    kind:rawLink.kind||'task',
    title:String(rawLink.title||'').trim(),
  };
  if(clean.kind==='outbox-batch')clean.batchId=String(rawLink.batchId||'');
  else clean.id=rawLink.id;
  if(rawLink.toName)clean.toName=String(rawLink.toName);
  const key=prerequisiteLinkKey(clean);
  if(!key)return {ok:false,reason:'invalid'};
  if(wouldCreatePrerequisiteCycle(base.id,clean))return {ok:false,reason:'cycle'};

  if(String(base.id).startsWith('del-')){
    S.delegatedPrereqs=S.delegatedPrereqs||loadDelegatedPrereqs();
    const delKey=String(base.id);
    const prev=taskPrerequisiteLinks(base).filter(x=>resolvePrerequisiteLink(x).exists);
    const next=prev.some(x=>prerequisiteLinkKey(x)===key)?prev:[...prev,clean];
    const waiting=next.some(x=>{const r=resolvePrerequisiteLink(x);return r.exists&&!r.done});
    S.delegatedPrereqs[delKey]={links:next,waiting};
    saveDelegatedPrereqs();
    return {ok:true};
  }
  const real=(S.tasks||[]).find(x=>String(x.id)===String(base.id));
  if(!real)return {ok:false,reason:'not_found'};
  real.meta=real.meta&&typeof real.meta==='object'?real.meta:{};
  const prev=(Array.isArray(real.meta.prerequisites)?real.meta.prerequisites:[]).filter(x=>resolvePrerequisiteLink(x).exists);
  if(!prev.some(x=>prerequisiteLinkKey(x)===key))prev.push(clean);
  real.meta.prerequisites=prev;
  const waiting=prev.some(x=>{const r=resolvePrerequisiteLink(x);return r.exists&&!r.done});
  if(waiting)real.meta.prerequisiteWaiting=true;
  else delete real.meta.prerequisiteWaiting;
  if(typeof save==='function')save();
  return {ok:true};
}
function removeTaskPrerequisite(targetId,linkKey){
  if(String(targetId).startsWith('del-')){
    S.delegatedPrereqs=S.delegatedPrereqs||loadDelegatedPrereqs();
    const delKey=String(targetId);
    const prev=taskPrerequisiteLinks({id:delKey});
    const next=prev.filter(x=>prerequisiteLinkKey(x)!==linkKey&&resolvePrerequisiteLink(x).exists);
    const waiting=next.some(x=>{const r=resolvePrerequisiteLink(x);return r.exists&&!r.done});
    if(next.length)S.delegatedPrereqs[delKey]={links:next,waiting};
    else delete S.delegatedPrereqs[delKey];
    saveDelegatedPrereqs();
    return true;
  }
  const real=(S.tasks||[]).find(x=>String(x.id)===String(targetId));
  if(!real||!real.meta)return false;
  if(String(linkKey).startsWith('legacy:')){
    const rawId=String(linkKey).slice(7);
    if(Array.isArray(real.meta.prerequisiteTaskIds)){
      real.meta.prerequisiteTaskIds=real.meta.prerequisiteTaskIds.filter(x=>String(x)!==rawId);
    }
    if(String(real.meta.prerequisiteTaskId??'')===rawId)delete real.meta.prerequisiteTaskId;
  }else if(Array.isArray(real.meta.prerequisites)){
    real.meta.prerequisites=real.meta.prerequisites.filter(x=>prerequisiteLinkKey(x)!==linkKey&&resolvePrerequisiteLink(x).exists);
  }
  const stillOpen=graphReadiness(real).kind==='prerequisite';
  if(!stillOpen)delete real.meta.prerequisiteWaiting;
  if(typeof save==='function')save();
  return true;
}
function rearmPrerequisiteWaiters(){
  let changedPersonal=false;
  for(const t of (S.tasks||[])){
    if(!t||t.done||!t.meta)continue;
    if(Array.isArray(t.meta.prerequisites)&&t.meta.prerequisites.some(x=>{const r=resolvePrerequisiteLink(x);return r.exists&&!r.done})){
      if(!t.meta.prerequisiteWaiting){t.meta.prerequisiteWaiting=true;changedPersonal=true}
    }
  }
  if(changedPersonal&&typeof save==='function')save();
  if(S.delegatedPrereqs&&typeof S.delegatedPrereqs==='object'){
    let changedDel=false;
    for(const entry of Object.values(S.delegatedPrereqs)){
      if(!entry||!Array.isArray(entry.links))continue;
      const w=entry.links.some(x=>{const r=resolvePrerequisiteLink(x);return r.exists&&!r.done});
      if(Boolean(entry.waiting)!==w){entry.waiting=w;changedDel=true}
    }
    if(changedDel)saveDelegatedPrereqs();
  }
}
function checkUnlockedPrerequisites({notify=true}={}){
  const today=typeof TODAY==='function'?TODAY():new Date().toISOString().slice(0,10);
  const now=Date.now();
  const unlocked=[];
  let savedPersonal=false;
  let savedDelegated=false;

  for(const t of (S.tasks||[])){
    if(!t||t.done||!t.meta)continue;
    const hasOpenUserLink=Array.isArray(t.meta.prerequisites)&&t.meta.prerequisites.some(x=>{const r=resolvePrerequisiteLink(x);return r.exists&&!r.done});
    if(hasOpenUserLink&&!t.meta.prerequisiteWaiting){
      t.meta.prerequisiteWaiting=true;
      savedPersonal=true;
      continue;
    }
    if(!t.meta.prerequisiteWaiting)continue;
    if(!graphReadiness(t,today).blocked){
      delete t.meta.prerequisiteWaiting;
      if(t.date&&t.date<today){
        t.date=today;
        if(t.time){
          if(typeof slotOfTime==='function')t.s=slotOfTime(t.time);
          t.time=null;
        }
      }else if(t.date===today&&t.time){
        const [hh,mm]=String(t.time).split(':').map(Number);
        const target=typeof fromIso==='function'?fromIso(today):new Date();
        if(Number.isFinite(hh)&&Number.isFinite(mm)){
          target.setHours(hh,mm,0,0);
          if(+target<=now){
            if(typeof slotOfTime==='function')t.s=slotOfTime(t.time);
            t.time=null;
          }
        }
      }
      if(typeof DECISION!=='undefined'&&Array.isArray(DECISION?.feedback)){
        const key=typeof decisionKey==='function'?decisionKey(t):String(t.id);
        const beforeLen=DECISION.feedback.length;
        DECISION.feedback=DECISION.feedback.filter(f=>f?.taskKey!==key);
        if(DECISION.feedback.length!==beforeLen&&typeof saveDecision==='function')saveDecision();
      }
      if(typeof schedulePersonalCalendarSync==='function')schedulePersonalCalendarSync(t.id);
      savedPersonal=true;
      unlocked.push(t.title);
    }
  }

  if(S.delegatedPrereqs&&typeof S.delegatedPrereqs==='object'){
    const inboxList=typeof delegatedInboxTasks==='function'?delegatedInboxTasks():[];
    for(const [delKey,entry] of Object.entries(S.delegatedPrereqs)){
      if(!entry||!Array.isArray(entry.links))continue;
      const hasOpen=entry.links.some(x=>{const r=resolvePrerequisiteLink(x);return r.exists&&!r.done});
      if(hasOpen&&!entry.waiting){
        entry.waiting=true;
        savedDelegated=true;
        continue;
      }
      if(!entry.waiting)continue;
      const inboxTask=inboxList.find(x=>String(x.id)===String(delKey));
      if(!inboxTask||inboxTask.done){
        entry.waiting=false;
        savedDelegated=true;
        continue;
      }
      if(!graphReadiness(inboxTask,today).blocked){
        entry.waiting=false;
        savedDelegated=true;
        unlocked.push(inboxTask.title);
      }
    }
  }

  if(savedPersonal&&typeof save==='function')save();
  if(savedDelegated)saveDelegatedPrereqs();
  if(notify&&unlocked.length&&typeof toast==='function'){
    const msg=unlocked.length===1
      ?`پیش‌نیاز انجام شد؛ «${unlocked[0]}» آماده انجام است.`
      :`پیش‌نیاز انجام شد؛ ${fa(unlocked.length)} کار آماده انجام شدند.`;
    toast(msg,4200);
  }
  return unlocked;
}
function graphReadiness(t,date=TODAY()){
  const m=t.meta||{},ids=[...new Set([...(m.prerequisiteTaskIds||[]),...(m.prerequisiteTaskId?[m.prerequisiteTaskId]:[])])];
  const pending=ids.filter(id=>{const p=S.tasks.find(x=>x.id===id);return !p||!p.done});
  const openLinks=taskPrerequisiteLinks(t).map(link=>({link,res:resolvePrerequisiteLink(link)})).filter(x=>x.res.exists&&!x.res.done);
  if(openLinks.length){
    const firstTitle=openLinks[0].res.title||'پیش‌نیاز';
    const shortTitle=firstTitle.length>26?firstTitle.slice(0,25)+'…':firstTitle;
    const totalCount=openLinks.length+pending.length;
    const chipLabel=totalCount===1?`منتظر: ${shortTitle}`:`منتظر ${fa(totalCount)} پیش‌نیاز`;
    const reason=totalCount===1?`اول باید «${firstTitle}» انجام شود`:`اول باید همه پیش‌نیازها (${fa(totalCount)} مورد) انجام شوند`;
    return {blocked:true,kind:'prerequisite',reason,chipLabel,pending:[...pending,...openLinks.map(x=>x.link.id||x.link.batchId)]};
  }
  if(pending.length){
    const firstTask=S.tasks.find(x=>x.id===pending[0]);
    const chipLabel=(!m.graphSource&&pending.length===1&&firstTask)?`منتظر: ${firstTask.title.length>26?firstTask.title.slice(0,25)+'…':firstTask.title}`:undefined;
    return {blocked:true,kind:'prerequisite',reason:'اول باید همه پیش‌نیازها انجام شوند',chipLabel,pending};
  }
  if(m.waiting&& !m.waiting.resolvedAt)return {blocked:true,kind:'waiting',reason:m.waiting.reason||'منتظر رفع مانع یا پاسخ دیگران',pending:[]};
  if(m.notBefore&&m.notBefore>date)return {blocked:true,kind:'date',reason:'موعد این کار هنوز نرسیده',pending:[]};
  return {blocked:false,kind:'ready',reason:'پیش‌نیازهای ثبت‌شده انجام شده‌اند',pending:[]};
}
function domainPreference(t,date=TODAY(),minutes=decisionNowMinutes()){
  if(taskDomain(t)!=='work')return 0;
  const m=t.meta||{},d=taskDomain(t);if(!TASK_DOMAINS[d])return 0;
  const schedule=m.workSchedule||{days:[0,1,2,3,4,5],start:600,end:1080};
  const atWork=schedule.days.includes(wdIndex(date))&&minutes>=schedule.start&&minutes<schedule.end;
  return (d==='work')===atWork?1:-1;
}
function taskDomain(t){return TASK_DOMAINS[t.meta?.domain]?t.meta.domain:t.c===4?'work':t.c===5?'home':'personal'}
function taskDomainLabel(t){return TASK_DOMAINS[taskDomain(t)].label}
function domainChip(t){const d=taskDomain(t),x=TASK_DOMAINS[d];return x?`<span class="chip domain-${d} task-meta-chip">${x.icon} ${x.label}</span>`:''}
function graphTaskStatus(t){if(t.done)return 'انجام‌شده';const r=graphReadiness(t);return r.blocked?r.reason:'قابل انجام'}
function validateTaskGraph(data){
  if(data?.format!=='karnama.task-graph'||!Array.isArray(data.tasks)||data.tasks.length>2000)throw new Error('فایل ورود گراف معتبر نیست');
  if(typeof data.source!=='string'||!data.source)throw new Error('منبع گراف مشخص نیست');
  if(data.workSchedule){const s=data.workSchedule;if(!Array.isArray(s.days)||s.days.some(d=>!Number.isInteger(d)||d<0||d>6)||!Number.isInteger(s.start)||!Number.isInteger(s.end)||s.start<0||s.end>1440||s.start>=s.end)throw new Error('بازه کاری فایل معتبر نیست');}
  const map=new Map();
  for(const t of data.tasks){if(typeof t.sourceId!=='string'||!t.sourceId||map.has(t.sourceId)||typeof t.title!=='string'||!t.title.trim()||!Object.hasOwn(TASK_DOMAINS,t.domain)||!/^\d{4}-\d{2}-\d{2}$/.test(t.date)||Number.isNaN(fromIso(t.date).getTime())||iso(fromIso(t.date))!==t.date||!Array.isArray(t.prerequisiteSourceIds)||!['ready','waiting','future'].includes(t.state)||t.time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(t.time)||t.waitingReason&&typeof t.waitingReason!=='string')throw new Error('یک کار یا تاریخ در فایل معتبر نیست');map.set(t.sourceId,t)}
  const visited=new Set(),visiting=new Set();
  function visit(id){if(visiting.has(id))throw new Error('گراف وابستگی حلقه دارد');if(visited.has(id))return;const t=map.get(id);if(!t)throw new Error('پیش‌نیاز مفقود است');visiting.add(id);t.prerequisiteSourceIds.forEach(visit);visiting.delete(id);visited.add(id)}
  map.forEach(t=>visit(t.sourceId));return true;
}
function importTaskGraph(data){
  validateTaskGraph(data);
  const original=S.tasks,copy=JSON.parse(JSON.stringify(original)),mapping=new Map(),added=[],updates=[];
  let next=Math.max(Date.now(),...copy.map(t=>+t.id||0));
  for(const record of data.tasks){
    const sourceIds=[record.sourceId];
    let t=copy.find(t=>t.meta?.graphSource===data.source&&(t.meta.graphNodeIds||[]).includes(record.sourceId));
    if(!t){const matches=copy.filter(t=>!t.meta?.graphSource&&!t.rep&&taskSpace(t)===(record.domain==='work'?'work':'home')&&(norm(t.title)===norm(record.title.split('\n')[0])||norm(t.note)===norm(record.title)||norm(t.title)===norm(titleFrom(record.title))));if(matches.length===1)t=matches[0]}
    if(!t){const parsed=classify(record.title);t={id:++next,title:record.title.split('\n')[0],note:record.title,c:parsed.c,p:1,s:record.domain==='work'?1:2,date:record.date,time:record.time||null,done:false,rep:null,meta:parsed.meta||{}};t.meta.context=extractTaskContext(record.title,{date:record.date});copy.push(t);added.push(t.id)}
    else updates.push(t.id);
    const m=t.meta||(t.meta={});
    // Reimport preserves completion, waiting confirmations and user scheduling edits.
    const existing=m.graphSource===data.source;
    m.domain=record.domain;m.graphSource=data.source;m.graphNodeIds=[...new Set([...(m.graphNodeIds||[]),...sourceIds])];
    m.workSchedule=data.workSchedule||{days:[0,1,2,3,4,5],start:600,end:1080};
    if(!existing){m.notBefore=record.date;m.graphState=record.state;if(record.waitingReason)m.waiting={reason:record.waitingReason,resolvedAt:null};}
    mapping.set(record.sourceId,t);
  }
  for(const record of data.tasks){const t=mapping.get(record.sourceId),ids=record.prerequisiteSourceIds.map(x=>mapping.get(x).id).filter(x=>x!==t.id);t.meta.prerequisiteTaskIds=[...new Set([...(t.meta.prerequisiteTaskIds||[]),...ids])];}
  // Commit storage before in-memory state: failed writes must not leave a partial import.
  localStorage.setItem(KEY,JSON.stringify({tasks:copy,projects:S.projects}));S.tasks=copy;
  return {added:added.length,matched:updates.length,total:data.tasks.length};
}
function resolveGraphWait(id){const t=byId(id);if(!t?.meta?.waiting)return;t.meta.waiting.resolvedAt=new Date().toISOString();save();render();toast('مانع رفع شد؛ وابستگی‌ها و موعد همچنان بررسی می‌شوند.',3000)}
function graphView(){
  const tasks=tasksInSpace().filter(t=>!t.done);
  return '<h2 class="graph-title">مسیر کارها</h2><p class="graph-note">رفع انتظار فقط پاسخ یا مانع را تأیید می‌کند؛ به معنی انجام‌شدن خود کار نیست.</p><button class="graph-import" data-act="graphImport">ورود فایل گراف (افزودن به کارهای فعلی)</button>'+Object.entries(TASK_DOMAINS).filter(([domain])=>taskSpace({meta:{domain}})===S.space).map(([d,info])=>`<section class="graph-group"><h3>${info.icon} ${info.label}</h3>${tasks.filter(t=>taskDomain(t)===d).map(t=>{const r=graphReadiness(t),wait=t.meta?.waiting;return `<article class="graph-card"><button class="graph-task-title" data-act="edit" data-id="${t.id}">${esc(t.title)}</button><div class="chips">${domainChip(t)}<span class="chip c-nu">${fa(WD[wdIndex(t.date)]+' '+jdate(t.date))}</span></div><p>${esc(graphTaskStatus(t))}</p>${r.pending.length?'<ul>'+r.pending.map(id=>'<li>'+esc(byId(id)?(taskSpace(byId(id))===S.space?byId(id).title:'پیش‌نیاز در فضای دیگر'):'پیش‌نیاز حذف‌شده؛ باید بازیابی یا اصلاح شود')+'</li>').join('')+'</ul>':''}${wait&&!wait.resolvedAt?`<p>${esc(wait.reason)}</p><button class="graph-resolve" data-act="graphResolve" data-id="${t.id}">پاسخ رسید / مانع رفع شد</button>`:''}</article>`}).join('')||'<p class="graph-note">کاری در این گروه نیست.</p>'}</section>`).join('');
}
