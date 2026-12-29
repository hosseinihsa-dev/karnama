/* ================= data ================= */
const CATS=[
 {name:'جلسه و قرار',h:255,kw:['جلسه','قرار','ملاقات','دکتر','دندان','مصاحبه','همایش','کلاس','وقت'],ic:'M17 3h-1V1h-2v2H8V1H6v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2m0 16H5V9h12zM5 7V5h12v2z'},
 {name:'کتاب و مطالعه',h:150,kw:['کتاب','بخونم','مطالعه','فصل','رمان','مقاله','بخوانم'],ic:'M12 6.2C10.6 5.2 8.7 4.6 6.5 4.6c-1.3 0-2.6.2-3.8.6-.4.1-.7.5-.7.9v11.6c0 .7.6 1.1 1.2.9 1-.3 2.1-.5 3.3-.5 1.9 0 3.7.5 5 1.4.3.2.7.2 1 0 1.3-.9 3.1-1.4 5-1.4 1.2 0 2.3.2 3.3.5.6.2 1.2-.2 1.2-.9V6.1c0-.4-.3-.8-.7-.9-1.2-.4-2.5-.6-3.8-.6-2.2 0-4.1.6-5.5 1.6'},
 {name:'فیلم و سریال',h:320,kw:['فیلم','سریال','ببینم','قسمت','سینما','مستند'],ic:'M18 4v1h-2V4a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v1H6V4a1 1 0 0 0-2 0v16a1 1 0 0 0 2 0v-1h2v1a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-1h2v1a1 1 0 0 0 2 0V4a1 1 0 0 0-2 0M8 17H6v-2h2zm0-4H6v-2h2zm0-4H6V7h2zm10 8h-2v-2h2zm0-4h-2v-2h2zm0-4h-2V7h2z'},
 {name:'خرید',h:40,kw:['بخرم','خرید','شارژ','سفارش','فروشگاه','نان','میوه','نون'],ic:'M7 18a2 2 0 1 0 0 4 2 2 0 0 0 0-4m10 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4M7.2 14.6l.9-1.6h7.4c.7 0 1.4-.4 1.7-1l3.2-5.8a1 1 0 0 0-.9-1.5H6.2l-.7-1.5A1 1 0 0 0 4.6 2H3a1 1 0 0 0 0 2h1l3.6 7.6-1.4 2.4c-.7 1.3.2 3 1.8 3h11a1 1 0 0 0 0-2H8c-.6 0-.9-.5-.8-.9z'},
 {name:'کار و شغل',h:210,kw:['ایمیل','پروژه','گزارش','رئیس','ددلاین','ارسال','ارائه','همکار'],ic:'M20 6h-4V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2m-6 0h-4V4h4z'},
 {name:'خانه و خانواده',h:20,kw:['مامان','بابا','خانه','خونه','تعمیر','نظافت','مهمان','ظرف'],ic:'M12 3 3 10v10a1 1 0 0 0 1 1h5a1 1 0 0 0 1-1v-5h4v5a1 1 0 0 0 1 1h5a1 1 0 0 0 1-1V10z'},
 {name:'ورزش و سلامتی',h:130,kw:['ورزش','باشگاه','دویدن','پیاده‌روی','پیاده روی','آب بخورم','خواب','قرص','دارو'],ic:'M20.6 8.4 19 6.8V5a2 2 0 0 0-4 0v3H9V5a2 2 0 0 0-4 0v1.8L3.4 8.4a1 1 0 0 0 1.4 1.4l.2-.2v4.8l-.2-.2a1 1 0 0 0-1.4 1.4L5 17.2V19a2 2 0 0 0 4 0v-3h6v3a2 2 0 0 0 4 0v-1.8l1.6-1.6a1 1 0 0 0-1.4-1.4l-.2.2V9.6l.2.2a1 1 0 0 0 1.4-1.4'},
 {name:'مالی و پرداخت',h:95,kw:['قسط','پرداخت','قبض','حساب','پول','بیمه','مالیات','واریز','کارت','بانک','وام','اجاره'],ic:'M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2m0 14H4v-6h16zm0-9H4V6h16z'},
 {name:'سفر',h:190,kw:['سفر','بلیت','بلیط','هتل','چمدان','ویزا','پرواز','مسافرت'],ic:'M21 16v-2l-8-5V3.5A1.5 1.5 0 0 0 11.5 2 1.5 1.5 0 0 0 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z'},
 {name:'یادگیری',h:285,kw:['یاد بگیرم','دوره','تمرین زبان','آموزش','انگلیسی','کد','بیاموزم','درس'],ic:'M12 3 1 9l11 6 9-4.9V17a1 1 0 0 0 2 0V9zM5 13.2V17c0 1.7 3.1 3 7 3s7-1.3 7-3v-3.8l-7 3.8z'},
 {name:'معنوی و عبادت',h:170,kw:['نماز','قرآن','دعا','روزه','زیارت','ذکر','مسجد'],ic:'M12 2S8 5.5 8 8.5c0 1.6.9 2.8 2 3.5H6a3 3 0 0 0-3 3V21h4v-3a2 2 0 0 1 4 0v3h2v-3a2 2 0 0 1 4 0v3h4v-6a3 3 0 0 0-3-3h-4c1.1-.7 2-1.9 2-3.5C16 5.5 12 2 12 2'},
 {name:'ایده‌ها',h:60,kw:['ایده','فکر','طرح','شاید','یادداشت'],ic:'M9 21a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1v-1H9zm3-19a7 7 0 0 0-4 12.7V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.3A7 7 0 0 0 12 2'},
 {name:'کار شخصی',h:345,kw:['کار شخصی','شخصی','برای خودم','آرایشگاه','اصلاح','لباسشویی','خیاطی'],ic:'M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10m0 2c-5 0-9 2.5-9 5.5V22h18v-2.5C21 16.5 17 14 12 14'},
];
const SLOTS=['صبح','بعدازظهر','شب'];
const PRI=['مهم و فوری','اولویت متوسط','وقت آزاد'];
const WD=['شنبه','یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه'];
const WDS=['شنبه','یک','دو','سه','چهار','پنج','جمعه'];
const REP_H='هر چند ساعت';
const REPS=[null,'هر روز','هر هفته','هر ماه',REP_H];
const EVERY_OPTS=[1,2,3,4,6,8,12];
const repLabel=t=>t.rep===REP_H?`هر ${fa(t.every||8)} ساعت`:t.rep;
const col=(h,a)=>a?`oklch(0.76 0.13 ${h} / ${a})`:`oklch(0.76 0.13 ${h})`;
const fa=s=>String(s).replace(/[0-9]/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]);
const esc=s=>String(s).replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));

/* ---- subtasks & progress percentage ---- */
const MAX_SUBTASKS=40;
function normalizeSubtasks(list){
  if(!Array.isArray(list))return [];
  const out=[];
  const seen=new Set();
  for(const item of list){
    if(!item||typeof item!=='object')continue;
    const title=typeof item.title==='string'?item.title.trim().slice(0,160):'';
    if(!title)continue;
    let id=typeof item.id==='string'&&item.id.trim()?item.id.trim().slice(0,64):`st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,7)}`;
    while(seen.has(id))id=`st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,7)}`;
    seen.add(id);
    const done=Boolean(item.done);
    out.push({
      id,
      title,
      done,
      doneAt:done&&typeof item.doneAt==='string'&&item.doneAt?item.doneAt:null,
      doneBy:done&&typeof item.doneBy==='string'&&item.doneBy?item.doneBy.slice(0,100):null,
    });
    if(out.length>=MAX_SUBTASKS)break;
  }
  return out;
}
function subtaskProgress(list){
  const items=normalizeSubtasks(list);
  const total=items.length;
  const done=items.filter(x=>x.done).length;
  const pct=total?Math.round(done/total*100):0;
  return {total,done,pct,items};
}
function taskSubtasks(t){
  if(!t)return [];
  if(t.meta?.delegated)return normalizeSubtasks(t.meta.delegated.subtasks);
  return normalizeSubtasks(t.meta?.subtasks);
}
function batchSubtaskProgress(items){
  if(!Array.isArray(items)||!items.length)return {total:0,done:0,pct:0,hasAny:false};
  let sumPct=0,countWith=0,totalAll=0,doneAll=0;
  for(const m of items){
    const p=subtaskProgress(m?.subtasks);
    if(p.total>0){
      countWith++;
      sumPct+=p.pct;
      totalAll+=p.total;
      doneAll+=p.done;
    }
  }
  return countWith
    ? {total:totalAll,done:doneAll,pct:Math.round(sumPct/countWith),hasAny:true,countWith}
    : {total:0,done:0,pct:0,hasAny:false,countWith:0};
}

/* ---- dates: ISO strings, Persian week starts Saturday ---- */
const iso=d=>{const z=new Date(d);z.setHours(12,0,0,0);return z.toISOString().slice(0,10)};
const fromIso=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d,12)};
const addDays=(s,n)=>{const d=fromIso(s);d.setDate(d.getDate()+n);return iso(d)};
const TODAY=()=>iso(new Date());
const wdIndex=s=>(fromIso(s).getDay()+1)%7;
const weekStart=s=>addDays(s,-wdIndex(s));
const diffDays=(a,b)=>Math.round((fromIso(a)-fromIso(b))/864e5);
let jf;try{jf=new Intl.DateTimeFormat('fa-IR-u-ca-persian',{day:'numeric',month:'long'})}catch(e){jf=null}
const jdate=s=>jf?jf.format(fromIso(s)):s;
const JM=['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];
const jparts=(()=>{
  try{
    const f=new Intl.DateTimeFormat('en-u-ca-persian',{year:'numeric',month:'numeric',day:'numeric'});
    return s=>{const o={};f.formatToParts(fromIso(s)).forEach(x=>o[x.type]=x.value);
      return {y:parseInt(o.year,10),m:parseInt(o.month,10),d:parseInt(o.day,10)}};
  }catch(e){
    return s=>{const d=fromIso(s);return{y:d.getFullYear(),m:d.getMonth()+1,d:d.getDate()}};
  }
})();
const endOfJMonth=d=>{let x=d,m=jparts(d).m;for(let i=0;i<32;i++){const n=addDays(x,1);if(jparts(n).m!==m)break;x=n}return x};

/* ---- recurrence: a repeating task is one series that shows on every matching day ---- */
function occursOn(t,d){
  if(!t.rep)return t.date===d;
  if(d<t.date)return false;
  if(t.until&&d>t.until)return false;
  if(t.rep==='هر روز'||t.rep===REP_H)return true;
  if(t.rep==='هر هفته')return diffDays(d,t.date)%7===0;
  if(t.rep==='هر ماه')return jparts(d).d===jparts(t.date).d;
  return false;
}
const isDone=(t,k)=>t.rep?!!((t.doneOn&&t.doneOn[k])||(t.skippedOn&&t.skippedOn[k])):!!t.done;
/* an every-N-hours task shows several times a day, each dose on its own line */
function doseTimes(t,d){
  const every=Math.max(1,Math.min(24,+t.every||8))*60;
  const start=t.time?(+t.time.split(':')[0]*60+ +t.time.split(':')[1]):8*60;
  const dayOffset=Math.max(0,diffDays(d,t.date))*1440;
  const firstOccurrence=start+Math.max(0,Math.ceil((dayOffset-start)/every))*every;
  const out=[];
  for(let m=firstOccurrence-dayOffset;m<1440;m+=every){
    if(m>=0)out.push(String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'));
  }
  return out;
}
const slotOfTime=v=>{const hh=+v.split(':')[0];return hh<12?0:(hh<18?1:2)};
function instOn(d,tasks=S.tasks){
  const out=[];
  tasks.forEach(t=>{
    if(!occursOn(t,d))return;
    if(t.rep===REP_H){
      const times=doseTimes(t,d);
      times.forEach((v,i)=>{
        const k=d+'@'+v;
        out.push(Object.assign({},t,{date:d,time:v,s:slotOfTime(v),key:k,done:isDone(t,k),doseN:i+1,doseAll:times.length}));
      });
    }else out.push(Object.assign({},t,{date:d,key:d,done:isDone(t,d)}));
  });
  return out;
}

/* ---- ordering: morning → afternoon → night, then clock time, then priority ---- */
const tmin=t=>t.time?(+t.time.split(':')[0]*60+ +t.time.split(':')[1]):null;
const bySlot=(a,b)=>{
  if(!!a.done!==!!b.done)return a.done?1:-1;
  if(a.s!==b.s)return a.s-b.s;
  const x=tmin(a),y=tmin(b);
  if(x!==null&&y!==null&&x!==y)return x-y;
  if(x!==null&&y===null)return -1;
  if(x===null&&y!==null)return 1;
  return a.p-b.p;
};

/* ---- daily planner: fixed appointments stay put; flexible tasks fill free gaps ---- */
const SLOT_WINDOWS=[[8*60,13*60],[13*60,18*60],[18*60,22*60]];
const CAT_DURATION=[60,45,120,45,60,45,45,30,60,60,30,25,45];
const pn=s=>+String(s).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace('٫','.');
function taskDuration(t){
  const x=(t.note||t.title||'')
    .replace(/هر\s*[\d۰-۹]+\s*ساعت/g,' ')
    .replace(/(?<![\p{L}\p{N}])یک\s*ساعت/gu,'1 ساعت')
    .replace(/(?<![\p{L}\p{N}])دو\s*ساعت/gu,'2 ساعت')
    .replace(/(?<![\p{L}\p{N}])سه\s*ساعت/gu,'3 ساعت');
  if(/(?<![\p{L}\p{N}])نیم\s*ساعت/u.test(x))return 30;
  if(/(?<![\p{L}\p{N}])ربع\s*ساعت/u.test(x))return 15;
  let m=x.match(/([\d۰-۹]+)\s*(?:دقیقه|دقه)/);if(m)return Math.max(5,Math.min(480,pn(m[1])));
  m=x.match(/([\d۰-۹]+(?:[٫.]\d+)?)\s*ساعت/);if(m)return Math.max(15,Math.min(480,Math.round(pn(m[1])*60)));
  return CAT_DURATION[t.c]||45;
}
const clock=m=>fa(`${String(Math.floor(m/60)%24).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`);
function dailyPlan(list,fromMin){
  /* by default nothing is scheduled into the past: start from the current clock */
  if(fromMin===undefined){const n=new Date();fromMin=n.getHours()*60+n.getMinutes()}
  const active=list.filter(t=>!t.done&&(typeof graphReadiness!=='function'||!graphReadiness(t).blocked)),out=[],busy=[];
  active.filter(t=>t.time).forEach(t=>{
    const start=tmin(t),duration=taskDuration(t),end=start+duration;
    out.push({t,start,end,duration,fixed:true,overflow:false});busy.push([start,end]);
  });
  busy.sort((a,b)=>a[0]-b[0]);
  active.filter(t=>!t.time).sort((a,b)=>(a.s-b.s)||(a.p-b.p)).forEach(t=>{
    const duration=taskDuration(t),w=SLOT_WINDOWS[t.s]||SLOT_WINDOWS[1];let start=w[0];
    if(fromMin!==null&&fromMin>start)start=Math.ceil(fromMin/5)*5;
    for(const b of busy){
      if(b[1]<=start)continue;
      if(start+duration<=b[0])break;
      start=b[1];
    }
    const overflow=start+duration>w[1];
    out.push({t,start,end:start+duration,duration,fixed:false,overflow});busy.push([start,start+duration]);busy.sort((a,b)=>a[0]-b[0]);
  });
  out.sort((a,b)=>a.start-b.start||a.t.p-b.t.p);
  let latestEnd=null;
  for(const row of out){
    if(!row.fixed)continue;
    if(latestEnd&&row.start<latestEnd.end){
      latestEnd.collision=true;
      row.collision=true;
    }
    if(!latestEnd||row.end>latestEnd.end)latestEnd=row;
  }
  return out;
}

/* ================= state ================= */
const KEY='karnama.v1';
let S={tab:0,space:'work',sort:1,day:TODAY(),month:TODAY(),cat:null,taskMode:'today',advisorChat:[],sheet:false,pv:null,edit:null,planPreview:false,sheetAssignees:[],tasks:null};
const PROJECT_COLORS=[
  '#ffb3ba','#ffc1cc','#f7a8b8','#eab1c4','#f8c8dc',
  '#ffb7a5','#ffcab0','#ffd2b2','#f6c6aa','#eec4a0',
  '#ffe0a3','#f9e39b','#fff0b3','#eadf9c','#dedca1',
  '#d9e8a6','#c5e3ad','#b8dfa4','#a9dcb4','#bce7cb',
  '#a8e1cb','#a1ddd7','#b5e8e4','#9fdcde','#b3e0ed',
  '#a8d8f0','#b8d5fa','#aec6ed','#bfcafa','#c9ccf8',
  '#c9b9ef','#d7bdf5','#e5cef8','#dbb0e4','#e9bde5',
  '#efd0e2','#dabed0','#e6c8bf','#d0c4de','#c2d2dd',
];
const projectColor=value=>PROJECT_COLORS.includes(value)?value:(typeof value==='string'&&/^#[0-9a-fA-F]{6}$/.test(value)?value.toLowerCase():PROJECT_COLORS[0]);
function randomProjectColor(used){
  const available=PROJECT_COLORS.filter(color=>!used.has(color));
  const palette=available.length?available:PROJECT_COLORS;
  return palette[Math.floor(Math.random()*palette.length)];
}
function taskProject(task){
  return taskSpace(task)==='work'&&typeof task.meta?.project==='string'?task.meta.project.trim():'';
}
function taskTeamProject(task){
  if(taskSpace(task)!=='work')return null;
  const d=task?.meta?.delegated;
  if(d){
    if(d.projectId&&d.projectName){
      return {id:d.projectId,teamId:d.teamId||'',teamName:d.teamName||'',name:d.projectName,color:d.projectColor||''};
    }
    return null;
  }
  const tp=task?.meta?.teamProject;
  if(tp&&typeof tp.id==='string'&&tp.id&&typeof tp.name==='string'&&tp.name.trim()){
    return tp;
  }
  return null;
}
function restoreProjects(entries,tasks){
  const projects=new Map();
  const legacy=new Map();
  for(const entry of Array.isArray(entries)?entries:[]){
    if(!entry||typeof entry.id!=='string'||!entry.id||typeof entry.name!=='string'||!entry.name.trim())continue;
    projects.set(entry.id,{id:entry.id,name:entry.name.trim(),parentId:entry.parentId||null,color:typeof entry.color==='string'?entry.color.toLowerCase():null});
  }
  const roots=new Set([...projects.values()].filter(project=>!project.parentId).map(project=>project.id));
  for(const project of projects.values())if(!roots.has(project.parentId))project.parentId=null;
  function addLegacy(name){
    if(legacy.has(name))return legacy.get(name);
    let id='legacy-'+(projects.size+1);
    while(projects.has(id))id+='-';
    projects.set(id,{id,name,parentId:null,color:null});
    legacy.set(name,id);
    return id;
  }
  const storedIds=new Set(projects.keys());
  for(const entry of Array.isArray(entries)?entries:[])if(typeof entry==='string'&&entry.trim())addLegacy(entry.trim());
  for(const task of tasks){
    const value=taskProject(task);
    if(value&&!storedIds.has(value))task.meta.project=addLegacy(value);
  }
  const used=new Set([...projects.values()].map(project=>project.color).filter(color=>PROJECT_COLORS.includes(color)));
  for(const project of projects.values()){
    if(PROJECT_COLORS.includes(project.color))continue;
    project.color=randomProjectColor(used);
    used.add(project.color);
  }
  return [...projects.values()];
}
function workProjects(parentId=null){
  return (S.projects||[]).filter(project=>project.parentId===parentId).sort((a,b)=>a.name.localeCompare(b.name,'fa'));
}
function projectMention(text,projects=S.projects||[]){
  const clean=value=>norm(String(value||'').replace(/[\u0640\u064B-\u065F]/g,'').replace(/ۀ/g,'ه'));
  const source=clean(text);
  const matches=new Set();
  const mentions=source.matchAll(/(?:^|[^\p{L}\p{N}])(?:زیر پروژه|زیرپروژه|زیرمجموعه(?: ی)?|ذیل|مربوط به|توی|تو|داخل|برای|در|زیر|پروژه) +(?:پروژه(?: ی)? +)?[«"“]?/gu);
  const startsWithName=(fragment,name)=>fragment.startsWith(name)&&!/[\p{L}\p{N}]/u.test(fragment.charAt(name.length));
  for(const mention of mentions){
    const fragment=source.slice(mention.index+mention[0].length);
    const candidates=[];
    for(const project of projects){
      const name=clean(project.name);
      if(name&&startsWithName(fragment,name))candidates.push({id:project.id,length:name.length});
      const parent=project.parentId&&projects.find(item=>item.id===project.parentId);
      if(!parent)continue;
      const root=clean(parent.name);
      if(!startsWithName(fragment,root))continue;
      const tail=fragment.slice(root.length).match(/^ *[»"”]? *(?:[←→>›/]|(?:، *)?زیر ?پروژه) *[«"“]?/u);
      if(tail&&startsWithName(fragment.slice(root.length+tail[0].length),name)){
        candidates.push({id:project.id,length:root.length+tail[0].length+name.length});
      }
    }
    const longest=Math.max(0,...candidates.map(candidate=>candidate.length));
    for(const candidate of candidates)if(candidate.length===longest)matches.add(candidate.id);
  }
  return matches.size===1?[...matches][0]:'';
}
function createWorkProject(name,parentId){
  const existing=workProjects(parentId).find(project=>norm(project.name)===norm(name));
  if(existing)return existing;
  const used=new Set((S.projects||[]).map(project=>project.color));
  const project={id:crypto.randomUUID(),name,parentId,color:randomProjectColor(used)};
  S.projects=[...(S.projects||[]),project];
  return project;
}
function isLegacyDemoSeedTask(t){
  if(!t||typeof t!=='object'||t.note||t.time||t.meta?.domain||t.meta?.delegated)return false;
  if(t.id===1&&t.title==='یک کار بنویس تا کارنما خودش دسته‌بندی‌اش کند'&&t.c===11)return true;
  if(t.id===2&&t.title==='نیم ساعت پیاده‌روی'&&t.c===6&&t.rep==='هر روز')return true;
  if(t.id===3&&t.title==='قبض برق را پرداخت کنم'&&t.c===7)return true;
  return false;
}
function load(){
  try{
    const r=JSON.parse(localStorage.getItem(KEY));
    if(r&&Array.isArray(r.tasks)){
      const cleaned=r.tasks.filter(t=>!isLegacyDemoSeedTask(t));
      const stripped=cleaned.length!==r.tasks.length;
      S.projects=restoreProjects(r.projects,cleaned);
      if(stripped||JSON.stringify(r.projects||[])!==JSON.stringify(S.projects)){
        try{localStorage.setItem(KEY,JSON.stringify({...r,tasks:cleaned,projects:S.projects}))}catch(e){}
      }
      if(stripped)S.calendarResyncNeeded=true;
      return cleaned;
    }
  }catch(e){}
  return [];
}
function taskSpace(task){
  const domain=task.meta?.domain;
  return (domain==='work'||(!['home','personal'].includes(domain)&&task.c===4))?'work':'home';
}
const tasksInSpace=()=>[...S.tasks,...(typeof delegatedInboxTasks==='function'?delegatedInboxTasks():[])].filter(task=>taskSpace(task)===S.space);

const BARE_CLOCK_BEFORE=/(?:^|[^\p{L}\p{N}])(?:فصل|صفحه|شماره|کد|پلاک|اتاق|طبقه|خط|روز|ماه|سال|هر|تا|ساعت[\s\u200c]*کاری)(?:[ِ\u200c ]*(?:ی|ٔ)?)?\s*$/u;
const BARE_CLOCK_AFTER_UNITS='روزه?|هفته(?:‌ای|ای)?|ماهه?|ساله?|ثانیه|ساعته?|فصل|صفحه|درصد|تومان|تومانی|تومن|تومنی|ریال|میلیون|هزار|میلیارد|نفره?|بار|نوبت|تا|عدد|فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند';
const BARE_CLOCK_AFTER_NON_MINUTE=new RegExp(`^(?:[\\s\\u200c])*(?:%|٪|(?:${BARE_CLOCK_AFTER_UNITS})(?![\\p{L}\\p{N}]))`,'u');
const BARE_CLOCK_AFTER=new RegExp(`^(?:[\\s\\u200c])*(?:%|٪|(?:دقیقه(?:‌ای|ای)?|دقه|${BARE_CLOCK_AFTER_UNITS})(?![\\p{L}\\p{N}]))`,'u');
const CLOCK_UNITS={صفر:0,یک:1,یه:1,دو:2,سه:3,چهار:4,پنج:5,شش:6,شیش:6,هفت:7,هشت:8,نه:9};
const CLOCK_SMALL={...CLOCK_UNITS,ده:10,یازده:11,دوازده:12,سیزده:13,چهارده:14,پانزده:15,پونزده:15,شانزده:16,شونزده:16,هفده:17,هجده:18,نوزده:19};
const CLOCK_TENS={بیست:20,سی:30,چهل:40,پنجاه:50};
const CLOCK_UNIT_PATTERN='صفر|یک|یه|دو|سه|چهار|پنج|شش|شیش|هفت|هشت|نه';
const CLOCK_SMALL_PATTERN=`${CLOCK_UNIT_PATTERN}|ده|یازده|دوازده|سیزده|چهارده|پانزده|پونزده|شانزده|شونزده|هفده|هجده|نوزده`;
const CLOCK_HOUR_WORD_PATTERN=`بیست\\s+و\\s+(?:یک|یه|دو|سه)|${CLOCK_SMALL_PATTERN}|بیست`;
const CLOCK_MIN_WORD_PATTERN=`(?:یک|یه|سه)\\s+ربع|نیم|ربع|(?:بیست|سی|چهل|پنجاه)(?:\\s+و\\s+(?:${CLOCK_UNIT_PATTERN}))?|${CLOCK_SMALL_PATTERN}`;

// A conversational meeting time such as «جلسه ساعت ۴» defaults to the afternoon.
// A named part of the day or a 24-hour time keeps its explicit meaning.
function bareAfternoonMeetingHour(text){
  const digits=scheduleDigits(String(text||''));
  if(!/جلسه|میتینگ/.test(digits)||/صبح|بامداد|سحر|ظهر|عصر|شب/.test(digits))return null;
  const explicit=digits.match(/ساعت\s*([1-6])(?!\d|\s*[:.٫]\s*\d)/);
  if(explicit)return Number(explicit[1]);
  const match=scanClockMatch(digits);
  return (match&&match.bare&&/^[1-6]$/.test(match.rawHour))?match.hour:null;
}

function restoreMeetingTime(task){
  const hour=bareAfternoonMeetingHour(task.note||task.title);
  // Older text entry saved a bare hour without the leading zero. Manual times are padded.
  if(hour!==null&&task.time===hour+':00')return {...task,time:(hour+12)+':00',s:1};
  const time=normalizedStoredTime(task.time);
  return time&&time!==task.time?{...task,time}:task;
}

function normalizedStoredTime(time){
  return /^\d:\d{2}$/.test(time)?'0'+time:time||null;
}

function normalizeStoredTasks(tasks){
  // Older records have no lineage linking their copies. Never infer that two
  // saved schedules are one series from their title, time or other labels.
  return tasks.map(task=>{
    const t=restoreMeetingTime(task);
    if(!t.rep||!t.done)return t;
    return {...t,done:false,doneOn:{...t.doneOn,[t.date]:1}};
  });
}
// The restore handler (including cached copies) uses the old name.
const mergeSeries=normalizeStoredTasks;
S.tasks=normalizeStoredTasks(load());
function save(tasks=S.tasks,projects=S.projects){
  try{
    localStorage.setItem(KEY,JSON.stringify({tasks,projects}));
    if(typeof recordPersonalSyncChange==='function')recordPersonalSyncChange(tasks,projects);
    if(typeof schedulePersonalCalendarSync==='function')schedulePersonalCalendarSync();
    if(typeof scheduleBackgroundReminderSync==='function')scheduleBackgroundReminderSync();
    return true;
  }catch(e){return false}
}
const PLAN_KEY='karnama.plan.v1';
const planSignature=list=>list.map(t=>[t.id,t.title,t.date,t.time||'',t.s,t.p].join(':')).sort().join('|');
function approvedPlan(list){
  try{const x=JSON.parse(localStorage.getItem(PLAN_KEY));return !!(x&&x.date===TODAY()&&x.signature===planSignature(list))}catch(e){return false}
}
function approvePlan(list){
  try{localStorage.setItem(PLAN_KEY,JSON.stringify({date:TODAY(),signature:planSignature(list)}))}catch(e){}
}

/* ---- learning: remember the categories you correct by hand ---- */
const LKEY='karnama.learn.v1';
let LEARN=(()=>{try{return JSON.parse(localStorage.getItem(LKEY))||{}}catch(e){return {}}})();
const saveLearn=()=>{try{localStorage.setItem(LKEY,JSON.stringify(LEARN))}catch(e){}};
const STOPW=new Set(['را','رو','با','برای','از','به','در','که','یک','هر','تا','این','آن','هم','ولی','اما','باید',
  'کنم','بکنم','بزنم','بگیرم','بدهم','بشه','شود','کن','بده','خودم','یادم','باشه','ساعت','روز','هفته','ماه','امروز','فردا','صبح','شب','ظهر','عصر','بعدازظهر','فوری','مهم']);
function lwords(t){
  return (t||'').replace(/[^؀-ۿ\s]/g,' ').split(/\s+/)
    .map(w=>w.replace(/[‌]/g,'')).filter(w=>w.length>=3&&!STOPW.has(w));
}
const BUILTIN_KW=new Set(CATS.flatMap(c=>c.kw.flatMap(k=>k.split(/\s+/))).map(w=>w.replace(/[‌]/g,'')));
function learnCat(text,c){
  const ws=lwords(text).filter(w=>!BUILTIN_KW.has(w));if(!ws.length)return;
  ws.forEach(w=>{LEARN[w]=c});
  const keys=Object.keys(LEARN);
  if(keys.length>600)keys.slice(0,keys.length-600).forEach(k=>delete LEARN[k]);
  saveLearn();
}

/* ---- context: facts supported by the user's own wording, never invented ---- */
const contextFact=(value,evidence,source='explicit',confidence=1)=>({value,evidence:evidence.trim(),source,confidence});
function extractTaskContext(text,parsed={}){
  const t=String(text||'').replace(/\s+/g,' ').trim();
  const context={version:1,deadline:null,delayConsequence:null,opportunity:null,commitment:null,dependency:null,prerequisite:null,importance:null};
  let m=t.match(/تا\s+(پس\s*فردا|فردا|امروز|(?:آخر|پایان)\s+(?:این\s+)?(?:هفته|ماه)|شنبه|یک[‌ ]?شنبه|دو[‌ ]?شنبه|سه[‌ ]?شنبه|چهار[‌ ]?شنبه|پنج[‌ ]?شنبه|جمعه)/);
  if(m&&parsed.date)context.deadline=contextFact(parsed.date,m[0]);
  m=t.match(/(?:وگرنه|در\s+غیر\s+این\s+صورت)\s+([^،,.؛]+)/);
  if(m)context.delayConsequence=contextFact(m[1].trim(),m[0]);
  m=t.match(/([^،,.؛]*(?:فرصت\s+از\s+دست|از\s+دست\s+می|آخرین\s+مهلت|تخفیف[^،,.؛]*(?:تمام|منقضی))[^،,.؛]*)/);
  if(m)context.opportunity=contextFact(m[1].trim(),m[0]);
  const people='مشتری|برنامه[‌ ]?نویس|همکار|مدیر|استاد|دکتر|آقای\s+[آ-ی‌]+|خانم\s+[آ-ی‌]+';
  m=t.match(new RegExp(`((?:${people})[^،,.؛]{0,45}(?:منتظر(?:ه| است)?|معطل\s*می(?:شه|‌شود)|چشم\s*به\s*راه))`));
  if(m){
    context.commitment=contextFact(m[1],m[1]);
    const who=(m[1].match(new RegExp(`(?:${people})`))||[])[0]||'شخص دیگری';
    context.dependency=contextFact(`ادامه کار ${who} به این نتیجه وابسته است`,m[1],'inferred',.85);
  }else{
    m=t.match(/(قول\s+دادم[^،,.؛]*|متعهد\s+شدم[^،,.؛]*|باید\s+به\s+[^،,.؛]+\s+(?:تحویل|ارسال|بفرستم))/);
    if(m)context.commitment=contextFact(m[1],m[1]);
  }
  m=t.match(/((?:اول\s+باید|قبل\s+از\s+این(?:که)?|نیاز\s+دارم\s+اول|بدون\s+[^،,.؛]+\s+نمی)[^،,.؛]*)/);
  if(m)context.prerequisite=contextFact(m[1],m[1]);
  m=t.match(/(خیلی\s+مهم|مهمه|مهم\s+است|فوری|ضروری|همین\s+الان|نباید\s+دیر)/);
  if(m)context.importance=contextFact(/فوری|همین\s+الان|نباید\s+دیر/.test(m[1])?'urgent':'important',m[1]);
  context.unknown=['deadline','delayConsequence','opportunity','commitment','dependency','prerequisite','importance'].filter(k=>context[k]===null);
  return context;
}

/* ================= classify ================= */
function scheduleDigits(text){
  return text.replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)%16));
}

function parseClockHourWord(raw){
  const norm=String(raw||'').replace(/\s+/g,' ').trim();
  if(/^\d+$/.test(norm))return norm.length<=2?Number(norm):-1;
  if(norm==='بیست')return 20;
  if(Object.prototype.hasOwnProperty.call(CLOCK_SMALL,norm))return CLOCK_SMALL[norm];
  const m=norm.match(/^بیست\s+و\s+(یک|یه|دو|سه)$/);
  return m?20+CLOCK_UNITS[m[1]]:-1;
}

function parseClockMinuteExpr(raw,sep){
  const norm=String(raw||'').replace(/\s+/g,' ').trim();
  if(!norm)return sep?null:{minute:0,kind:'none'};
  if(sep!=='و'){
    if(!/^\d{2}$/.test(norm))return null;
    const val=Number(norm);
    return val<=59?{minute:val,kind:'digits2'}:null;
  }
  if(norm==='نیم')return {minute:30,kind:'fraction'};
  if(norm==='ربع'||norm==='یک ربع'||norm==='یه ربع')return {minute:15,kind:'fraction'};
  if(norm==='سه ربع')return {minute:45,kind:'fraction'};
  if(/^\d+$/.test(norm)){
    if(norm.length>2)return null;
    const val=Number(norm);
    if(val>59)return null;
    return {minute:val,kind:norm.length===2?'digits2':'digits1'};
  }
  if(Object.prototype.hasOwnProperty.call(CLOCK_TENS,norm))return {minute:CLOCK_TENS[norm],kind:'word'};
  if(Object.prototype.hasOwnProperty.call(CLOCK_SMALL,norm))return {minute:CLOCK_SMALL[norm],kind:'word'};
  const comp=norm.match(new RegExp(`^(بیست|سی|چهل|پنجاه)\\s+و\\s+(${CLOCK_UNIT_PATTERN})$`));
  if(comp)return {minute:CLOCK_TENS[comp[1]]+CLOCK_UNITS[comp[2]],kind:'word'};
  return null;
}

function scanClockMatch(text){
  const digits=scheduleDigits(String(text||''));
  const explicit=[],bare=[];
  const toHourWord=/صبح|بامداد|سحر|ظهر|عصر|بعدازظهر|بعد از ظهر|شب|امشب/.test(digits);

  // Idiomatic "before the hour" phrases such as «یک ربع به 3» or «۱۰ دقیقه به ۱۵»
  const beforeHourRe=new RegExp(`(?<![\\p{L}\\p{N}:٫/+-])(?:ساعت\\s*)?(?:((?:یک|یه)?\\s*ربع)|(\\d{1,2}|پنج|ده|بیست)\\s*(?:دقیقه|دقه))\\s*(?:کم\\s*)?به\\s*(?:ساعت\\s*)?(\\d{1,2}|${CLOCK_HOUR_WORD_PATTERN})(?![\\p{L}\\p{N}:٫/+-])`,'gu');
  for(const m of digits.matchAll(beforeHourRe)){
    const targetHour=parseClockHourWord(m[3]);
    if(targetHour<0||targetHour>23)continue;
    let offset=15;
    if(m[2]){
      const parsedMin=parseClockMinuteExpr(m[2],'و');
      if(!parsedMin||parsedMin.minute<1||parsedMin.minute>59)continue;
      offset=parsedMin.minute;
    }
    const hour=(targetHour+23)%24;
    const minute=60-offset;
    explicit.push({hour,minute,bare:false,rawHour:String(hour),start:m.index,end:m.index+m[0].length});
  }

  // Main clock tokens: numeric or Persian-word hours + optional (: / ٫ / . / و) minute + optional دقیقه/دقه
  const tokens=new RegExp(`(?<![\\p{L}\\p{N}:٫/+-])(?:(ساعت)\\s*)?(\\d+|${CLOCK_HOUR_WORD_PATTERN})(?:\\s*([:٫]|\\.(?=\\s*\\d)|و(?=\\s*(?:${CLOCK_MIN_WORD_PATTERN}|\\d)))\\s*(${CLOCK_MIN_WORD_PATTERN}|\\d*)(?:\\s*(دقیقه|دقه)(?![\\p{L}\\p{N}]))?)?(?![\\p{L}\\p{N}:٫/+-])`,'gu');
  for(const m of digits.matchAll(tokens)){
    const hasPrefix=Boolean(m[1]),rawHour=m[2],hasSep=Boolean(m[3]),sep=m[3]==='و'?'و':(m[3]||''),rawMin=m[4]||'',hasMinuteUnit=Boolean(m[5]);
    const isWordHour=!/^\d+$/.test(rawHour);
    if(isWordHour&&!hasPrefix&&!hasSep)continue;
    const hour=parseClockHourWord(rawHour);
    if(hour<0||hour>23)continue;
    const before=digits.slice(0,m.index);
    const after=digits.slice(m.index+m[0].length);
    if(hasPrefix||hasSep){
      if(!hasSep&&/^\s*(?:[:٫]|و\s*(?:نیم|ربع|\d))/.test(after))continue;
      if(hasSep){
        const minParsed=parseClockMinuteExpr(rawMin,sep);
        if(!minParsed)continue;
        if(sep==='و'&&minParsed.kind==='digits1'){
          if(!hasPrefix&&!hasMinuteUnit&&hour<13&&minParsed.minute!==0&&!toHourWord)continue;
        }
        if(!hasPrefix&&BARE_CLOCK_BEFORE.test(before))continue;
        if(!hasPrefix&&BARE_CLOCK_AFTER_NON_MINUTE.test(after))continue;
        explicit.push({hour,minute:minParsed.minute,bare:false,rawHour,start:m.index,end:m.index+m[0].length});
      }else{
        if(BARE_CLOCK_AFTER_NON_MINUTE.test(after))continue;
        explicit.push({hour,minute:0,bare:true,rawHour,start:m.index,end:m.index+m[0].length});
      }
      continue;
    }
    if(BARE_CLOCK_BEFORE.test(before)||BARE_CLOCK_AFTER.test(after))continue;
    bare.push({hour,minute:0,bare:true,rawHour,start:m.index,end:m.index+m[0].length});
  }
  return explicit.length?explicit[0]:(bare.length?bare[0]:null);
}

function readClock(text){
  const match=scanClockMatch(text);
  return match?{hour:match.hour,minute:match.minute,bare:match.bare}:null;
}

const PERSIAN_UNIT_WORDS={'اول':1,'یکم':1,'یک':1,'دوم':2,'دو':2,'سوم':3,'سه':3,'چهارم':4,'چهار':4,'پنجم':5,'پنج':5,'ششم':6,'شش':6,'شیشم':6,'شیش':6,'هفتم':7,'هفت':7,'هشتم':8,'هشت':8,'نهم':9,'نه':9};
const PERSIAN_NUM_WORDS={...PERSIAN_UNIT_WORDS,'دهم':10,'ده':10,'یازدهم':11,'یازده':11,'دوازدهم':12,'دوازده':12,'سیزدهم':13,'سیزده':13,'چهاردهم':14,'چهارده':14,'پانزدهم':15,'پانزده':15,'پونزدهم':15,'پونزده':15,'شانزدهم':16,'شانزده':16,'شونزدهم':16,'شونزده':16,'هفدهم':17,'هفده':17,'هجدهم':18,'هجده':18,'نوزدهم':19,'نوزده':19,'بیستم':20,'بیست':20,'سیام':30,'سیوم':30,'سی':30};
const JALALI_MONTH_NAMES={'فروردین':1,'اردیبهشت':2,'خرداد':3,'تیر':4,'مرداد':5,'امرداد':5,'شهریور':6,'مهر':7,'ابان':8,'آبان':8,'اذر':9,'آذر':9,'دی':10,'بهمن':11,'اسفند':12};
const DATE_BEFORE_BLOCK=/^(?:ساعت|فصل|صفحه|شماره|کد|پلاک|اتاق|طبقه|خط|نسخه|بند|ماده|تبصره|هر)$/;
const DATE_AFTER_BLOCK=/^(?:%|٪|روز|روزه|هفته|هفته‌ای|هفتگی|ماه|ماهه|سال|ساله|دقیقه|دقیقه‌ای|دقه|ثانیه|ساعت|ساعته|فصل|صفحه|درصد|تومان|تومانی|تومن|تومنی|ریال|میلیون|هزار|میلیارد|نفر|نفره|بار|نوبت|تا|عدد|گرم|کیلو|متر)$/;

function parsePersianWordOrDigit(rawTok){
  const c=cleanPersianMention(rawTok).replace(/[\s]+/g,'');
  if(!c)return null;
  if(/^\d+$/.test(c))return {value:Number(c),ordinal:false};
  const dm=c.match(/^(\d+)(?:م|وم|ام)$/);
  if(dm)return {value:Number(dm[1]),ordinal:true};
  if(Object.prototype.hasOwnProperty.call(PERSIAN_NUM_WORDS,c)){
    return {value:PERSIAN_NUM_WORDS[c],ordinal:/(?:م|ول)$/.test(c)};
  }
  const wm=c.replace(/ام$/,'');
  if(wm!==c&&Object.prototype.hasOwnProperty.call(PERSIAN_NUM_WORDS,wm)){
    return {value:PERSIAN_NUM_WORDS[wm],ordinal:true};
  }
  return null;
}

function resolveJalaliDate(month,day,today,explicitYear=null){
  if(!Number.isInteger(month)||!Number.isInteger(day)||month<1||month>12||day<1||day>31||(month>=7&&day>30))return null;
  const cur=jparts(today);
  const year=explicitYear||(month>cur.m||(month===cur.m&&day>=cur.d)?cur.y:cur.y+1);
  const doy=(m,d)=>m<=6?(m-1)*31+d:186+(m-7)*30+d;
  let cand=addDays(today,(year-cur.y)*365+doy(month,day)-doy(cur.m,cur.d));
  for(let i=0;i<4;i++){
    const p=jparts(cand);
    if(p.y===year&&p.m===month&&p.d===day)return cand;
    const step=(year-p.y)*365+doy(month,day)-doy(p.m,p.d);
    if(!step)break;
    cand=addDays(cand,step);
  }
  const check=jparts(cand);
  return (check.y===year&&check.m===month&&check.d===day)?cand:null;
}

function readJalaliDateMatch(text,today){
  const raw=String(text||'');
  if(!raw.trim())return null;
  const digits=scheduleDigits(raw);
  const toks=[];
  const tokRe=/\d{1,4}\/\d{1,2}(?:\/\d{1,2})?|\d{1,2}-\d{1,2}|[\p{L}\p{N}\u200c]+/gu;
  for(const m of digits.matchAll(tokRe)){
    const tokText=m[0];
    const normTok=cleanPersianMention(tokText);
    if(!normTok)continue;
    toks.push({text:tokText,norm:normTok,start:m.index,end:m.index+tokText.length});
  }
  const normBase=tok=>tok.norm.replace(/[\s]+/g,'');
  const beforeBlocked=idx=>{
    if(idx<=0)return false;
    const prev=normBase(toks[idx-1]);
    return DATE_BEFORE_BLOCK.test(prev);
  };
  const afterBlocked=idx=>{
    if(idx+1>=toks.length)return false;
    const next=normBase(toks[idx+1]);
    if(next==='ساعت'&&idx+2<toks.length&&/^\d+$/.test(normBase(toks[idx+2])))return false;
    return DATE_AFTER_BLOCK.test(next);
  };
  for(let i=0;i<toks.length;i++){
    const tk=toks[i];
    if(/^\d{1,4}\/\d{1,2}(?:\/\d{1,2})?$/.test(tk.text)){
      const parts=tk.text.split('/').map(Number);
      let isoDate=null;
      if(parts.length===3&&parts[0]>=1350&&parts[0]<=1500){
        isoDate=resolveJalaliDate(parts[1],parts[2],today,parts[0]);
      }else if(parts.length===2&&!beforeBlocked(i)&&!afterBlocked(i)){
        isoDate=resolveJalaliDate(parts[1],parts[0],today);
      }
      if(isoDate)return {date:isoDate,start:tk.start,end:tk.end};
      continue;
    }
    if(/^\d{1,2}-\d{1,2}$/.test(tk.text)&&!beforeBlocked(i)&&!afterBlocked(i)){
      const [d,m]=tk.text.split('-').map(Number);
      if(!(d<=12&&m===d+1)){
        const isoDate=resolveJalaliDate(m,d,today);
        if(isoDate)return {date:isoDate,start:tk.start,end:tk.end};
      }
      continue;
    }
    let day=null,dayEnd=i,hasCue=false,compound=false;
    if(i+2<toks.length&&normBase(toks[i+1])==='و'&&(normBase(toks[i])==='بیست'||normBase(toks[i])==='سی')){
      const unit=parsePersianWordOrDigit(toks[i+2].text);
      if(unit&&unit.value>=1&&unit.value<=9&&(normBase(toks[i])==='بیست'||unit.value===1)){
        day=(normBase(toks[i])==='بیست'?20:30)+unit.value;
        dayEnd=i+2;
        compound=true;
        if(unit.ordinal)hasCue=true;
      }
    }
    if(day===null){
      const single=parsePersianWordOrDigit(tk.text);
      if(!single||single.value<1||single.value>31)continue;
      day=single.value;
      if(single.ordinal)hasCue=true;
    }
    if(beforeBlocked(i))continue;
    let mIdx=dayEnd+1;
    if(mIdx>=toks.length)continue;
    const conn=normBase(toks[mIdx]);
    if(conn==='ی'||conn==='ماه'){
      hasCue=true;
      mIdx++;
    }
    if(mIdx>=toks.length)continue;
    const mTok=toks[mIdx];
    const mNorm=normBase(mTok);
    let month=null,namedMonth=false;
    if(Object.prototype.hasOwnProperty.call(JALALI_MONTH_NAMES,mNorm)){
      month=JALALI_MONTH_NAMES[mNorm];
      namedMonth=true;
    }else{
      const mParsed=parsePersianWordOrDigit(mTok.text);
      if(mParsed&&mParsed.value>=1&&mParsed.value<=12){
        month=mParsed.value;
        if(mParsed.ordinal)hasCue=true;
      }
    }
    if(!month)continue;
    if(!namedMonth&&!hasCue&&!compound)continue;
    if(afterBlocked(mIdx))continue;
    // Also reject clock forms like "ساعت ۴ و ۱۰" already prevented by 'و' not connecting arbitrary nums
    const isoDate=resolveJalaliDate(month,day,today);
    if(isoDate)return {date:isoDate,start:toks[i].start,end:mTok.end};
  }
  return null;
}

function readScheduleDateMatch(text,today){
  const t=scheduleDigits(text).replace(/[‌\s]+/g,' ');
  const nextWeek=/هفته *(?:ی *)?(?:دیگه|بعد|آینده)/.test(t);
  const weekday=t.match(/(?<![\p{L}\p{N}])(?:(هر) *)?((?:(?:یک|1|دو|سه|چهار|پنج) *)?شنبه|جمعه)(?![\p{L}\p{N}])/u);
  if(/پس *فردا/.test(t))return {date:addDays(today,2)};
  if(/فردا/.test(t))return {date:addDays(today,1)};
  if(/امروز/.test(t))return {date:today};
  const relative=t.match(/(?<![\p{L}\p{N}])(\d{1,3}|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده) روز (?:دیگه|دیگر|بعد)(?![\p{L}\p{N}])/u);
  if(relative){
    const words=['','یک','دو','سه','چهار','پنج','شش','هفت','هشت','نه','ده'];
    const count=/^\d+$/.test(relative[1])?Number(relative[1]):words.indexOf(relative[1]);
    let date=today;
    for(let remaining=count;remaining>0;){
      date=addDays(date,1);
      if(wdIndex(date)!==6)remaining--;
    }
    return {date};
  }
  const jalali=readJalaliDateMatch(text,today);
  if(jalali)return jalali;
  if(weekday){
    const name=weekday[2].replace(/ /g,'').replace('1','یک');
    const index=WD.findIndex(day=>day.replace('‌','')===name);
    const offset=(index-wdIndex(today)+7)%7;
    const weekly=Boolean(weekday[1]);
    const date=nextWeek?addDays(weekStart(today),7+index):addDays(today,weekly?offset:offset||7);
    return {date,weekly};
  }
  return nextWeek?{date:addDays(today,7)}:null;
}

function readScheduleDate(text,today){
  const res=readScheduleDateMatch(text,today);
  if(!res)return null;
  const out={date:res.date};
  if(res.weekly)out.weekly=true;
  return out;
}

function classify(text){
  const t=(text||'').trim();
  let c=11,best=0;
  CATS.forEach((cat,i)=>{const n=cat.kw.filter(k=>t.includes(k)).length;if(n>best){best=n;c=i}});
  const lv=lwords(t).map(w=>LEARN[w]).filter(v=>v!==undefined&&v!==null);
  if(lv.length){const cnt={};lv.forEach(v=>cnt[v]=(cnt[v]||0)+1);
    c=+Object.keys(cnt).sort((a,b)=>cnt[b]-cnt[a])[0];}
  let rep=null,every=null;
  const hm=t.match(/هر\s*([\d۰-۹]{1,2})\s*ساعت/);
  if(hm){const n=parseInt(String(hm[1]).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)),10);
    if(n>=1&&n<=24){rep=REP_H;every=n}}
  if(!rep&&/هر\s?روز|روزانه/.test(t))rep='هر روز';
  else if(!rep&&/هر\s?هفته|هفتگی/.test(t))rep='هر هفته';
  else if(!rep&&/هر\s?ماه|ماهانه/.test(t))rep='هر ماه';
  let s=(c===6||c===10)?0:((c===1||c===2)?2:1);
  if(/صبح/.test(t))s=0;else if(/عصر|بعدازظهر|ظهر/.test(t))s=1;else if(/شب|امشب/.test(t))s=2;
  const today=TODAY();
  const schedule=readScheduleDateMatch(t,today);
  let clockSource=t;
  if(schedule&&typeof schedule.start==='number'&&typeof schedule.end==='number'){
    let maskStart=schedule.start;
    const prefixDigits=scheduleDigits(t.slice(0,maskStart));
    const joinedDay=prefixDigits.match(/(?<![\p{L}\p{N}])\d{1,2}\s+(?:و|تا)\s*$/u);
    if(joinedDay&&!/ساعت\s*$/.test(prefixDigits.slice(0,joinedDay.index))){
      maskStart=joinedDay.index;
    }
    clockSource=t.slice(0,maskStart)+' '.repeat(schedule.end-maskStart)+t.slice(schedule.end);
  }
  let time=null;
  const clockHit=scanClockMatch(clockSource);
  const clock=clockHit?{hour:clockHit.hour,minute:clockHit.minute,bare:clockHit.bare}:null;
  if(clock){
    let hh=clock.hour;
    const mm=clock.minute;
    const isMorning=/صبح/.test(clockSource),isNoon=/ظهر/.test(clockSource),isPm=/عصر|بعدازظهر|بعد از ظهر|شب|امشب/.test(clockSource);
    if(isMorning&&hh===12)hh=0;
    else if((isPm||isNoon)&&hh>=1&&hh<12)hh+=12;
    else if(clock.bare&&hh===bareAfternoonMeetingHour(clockSource))hh+=12;
    if(hh>=0&&hh<=23&&mm>=0&&mm<=59){
      time=String(hh).padStart(2,'0')+':'+String(mm).padStart(2,'0');
      s=hh<12?0:(hh<18?1:2);
    }
  }
  let p=1;
  if(/فوری|امروز|سریع|مهم|ددلاین|قسط|قبض/.test(t)||c===0||c===7)p=0;
  if(c===2||c===11)p=2;
  const date=schedule?.date||today;
  if(schedule?.weekly&&!rep)rep='هر هفته';
  let until=null;
  if(rep){
    if(/تا\s*(آخر|پایان)\s*(این\s*)?ماه/.test(t))until=endOfJMonth(today);
    else if(/تا\s*(آخر|پایان)\s*(این\s*)?هفته/.test(t))until=addDays(weekStart(today),6);
    else{
      const um=t.match(/تا\s*([\d۰-۹]{1,3})\s*(روز|هفته|ماه)/);
      if(um){const n=parseInt(scheduleDigits(um[1]),10)||0;
        if(n>0)until=addDays(today,um[2]==='روز'?n:um[2]==='هفته'?n*7:n*30);}
    }
  }
  const clockMasked=clockHit
    ? clockSource.slice(0,clockHit.start)+' '.repeat(clockHit.end-clockHit.start)+clockSource.slice(clockHit.end)
    : clockSource;
  const durationText=clockMasked.replace(/هر\s*[\d۰-۹]+\s*ساعت/g,' ');
  const explicitDuration=/(?<![\p{L}\p{N}])(نیم|ربع|یک|دو|سه|چهار|پنج|شش|[\d۰-۹]+)\s*(ساعت|دقیقه|دقه)(?![\p{L}\p{N}])/u.test(durationText);
  const meta={};
  meta.explicitDate=Boolean(schedule);
  if(explicitDuration)meta.durationMin=taskDuration({title:durationText,note:durationText,c});
  if(/خیلی\s*مهم|مهمه|ضروری/.test(t)){meta.importance='high';meta.importanceReason='در توضیح کار مهم معرفی شده'}
  if(/فوری|همین\s*الان|سریع|ددلاین/.test(t)){meta.urgency='high';meta.urgencyReason='در توضیح کار فوریت دارد'}
  meta.context=extractTaskContext(t,{date,today});
  return {c,s,p,rep,every,date,time,until,meta};
}

/* ---- detect teammate mentions in Persian task input ---- */
function canonicalPersianChar(ch){
  if(ch==='ي'||ch==='ى'||ch==='ئ')return 'ی';
  if(ch==='ك')return 'ک';
  if(ch==='ۀ'||ch==='ة')return 'ه';
  if(ch==='آ'||ch==='أ'||ch==='إ'||ch==='ٱ')return 'ا';
  if(ch==='ؤ')return 'و';
  return ch.toLowerCase();
}
function cleanPersianMention(value){
  return [...String(value||'').replace(/[\u0640\u064B-\u065F\u0670]/g,'')]
    .map(canonicalPersianChar).join('')
    .replace(/[‌\s]+/g,' ').trim().replace(/(ابو|عبد)ال/g,'$1ل');
}
const EXCLUDED_MENTION_TOKENS=new Set(
  [...STOPW,...BUILTIN_KW,'آقا','آقای','خانم','دکتر','مهندس','استاد'].map(w=>cleanPersianMention(w)).filter(Boolean)
);

function mapNormalizedText(rawText){
  const text=String(rawText||'');
  const chars=[];
  const spans=[];
  let inSpace=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(/[\u0640\u064B-\u065F\u0670]/.test(ch)){
      if(spans.length&&chars[chars.length-1]!==' ')spans[spans.length-1].end=i+1;
      continue;
    }
    if(/[‌\s]/.test(ch)){
      if(chars.length&&!inSpace){
        chars.push(' ');
        spans.push({start:i,end:i+1});
        inSpace=true;
      }else if(inSpace){
        spans[spans.length-1].end=i+1;
      }
      continue;
    }
    inSpace=false;
    const mapped=canonicalPersianChar(ch);
    for(const c of mapped){
      chars.push(c);
      spans.push({start:i,end:i+1});
    }
  }
  if(chars[chars.length-1]===' '){
    chars.pop();
    spans.pop();
  }
  const outChars=[],outSpans=[];
  for(let i=0;i<chars.length;i++){
    if(chars[i]==='ا'&&i+1<chars.length&&chars[i+1]==='ل'){
      const prev3=i>=3?chars.slice(i-3,i).join(''):'';
      if(prev3==='ابو'||prev3==='عبد'){
        spans[i+1]={start:spans[i].start,end:spans[i+1].end};
        continue;
      }
    }
    outChars.push(chars[i]);
    outSpans.push(spans[i]);
  }
  return {source:outChars.join(''),spans:outSpans,text};
}

const SELF_INCLUSION_RE=/(?:^|[^\p{L}\p{N}])(با +حضور +(?:خودم|من)|(?:خودم|من(?:م)?) +(?:هم +)?(?:هستم|باشم)|(?:خودمم|منم) *(?:هم +)?(?:هستم|باشم))(?![\p{L}\p{N}])/gu;
function findSelfInclusionSpans(source,spans){
  const selfSpans=[];
  for(const sm of source.matchAll(SELF_INCLUSION_RE)){
    const sIdx=sm.index+sm[0].length-sm[1].length;
    const eIdx=sIdx+sm[1].length;
    selfSpans.push({start:spans[sIdx].start,end:spans[eIdx-1].end});
  }
  return selfSpans;
}

function analyzeAssigneeMention(text,teammates,options={}){
  const allowBare=options?.allowBare!==false;
  const empty={status:'none',match:null,candidates:[],matchedText:'',span:null,spans:[],includeSelfHint:false,selfSpans:[]};
  if(!Array.isArray(teammates)||!teammates.length)return empty;
  const entries=teammates.map(t=>{
    const name=cleanPersianMention(t&&t.displayName);
    const tokens=[...new Set(name.split(' ').filter(tok=>tok.length>=3&&!EXCLUDED_MENTION_TOKENS.has(tok)))];
    return {item:t,name,tokens,team:cleanPersianMention(t&&t.teamName)};
  }).filter(e=>e.name);
  if(!entries.length)return empty;
  const {source,spans,text:raw}=mapNormalizedText(text);
  if(!source)return empty;
  const matchesAt=(offset,token,checkStart)=>{
    if(!token||!source.startsWith(token,offset)||/[\p{L}\p{N}]/u.test(source.charAt(offset+token.length)))return false;
    const endSpan=spans[offset+token.length-1];
    if(endSpan&&/^[\u200c\u200d][\p{L}\p{N}]/u.test(raw.slice(endSpan.end)))return false;
    if(checkStart&&offset>0){
      if(/[\p{L}\p{N}]/u.test(source.charAt(offset-1)))return false;
      const startSpan=spans[offset];
      if(startSpan&&/[\p{L}\p{N}][\u200c\u200d]$/u.test(raw.slice(0,startSpan.start)))return false;
    }
    return true;
  };
  const filterByTeam=(list,offset)=>{
    let bestLen=0;
    let filtered=[];
    for(const entry of list){
      const teamNames=[entry.team,entry.team.replace(/^تیم +/,'')].filter(Boolean);
      for(const tn of teamNames){
        if(!matchesAt(offset,tn,false))continue;
        if(tn.length>bestLen){bestLen=tn.length;filtered=[entry];}
        else if(tn.length===bestLen&&!filtered.includes(entry)){filtered.push(entry);}
      }
    }
    return {filtered,length:bestLen};
  };
  const applyTeamQualifier=(best,matchEnd)=>{
    const tail=source.slice(matchEnd);
    const qm=tail.match(/^ *(?:(?:در|توی|تو|از) +(?:تیم +)?|تیم +)/);
    if(qm){
      const res=filterByTeam(best,matchEnd+qm[0].length);
      if(res.filtered.length){
        best=res.filtered;
        matchEnd=matchEnd+qm[0].length+res.length;
      }
    }
    if(best.length>1){
      const detachedRe=/(?:^|[^\p{L}\p{N}])(?:(?:در|توی|تو|از) +)?تیم +/gu;
      let bestDetachedLen=0;
      let bestDetached=[];
      for(const dm of source.matchAll(detachedRe)){
        const dmOffset=dm.index+dm[0].length;
        const res=filterByTeam(best,dmOffset);
        if(res.filtered.length&&res.length>bestDetachedLen){
          bestDetachedLen=res.length;
          bestDetached=res.filtered;
        }
      }
      if(bestDetached.length)best=bestDetached;
    }
    return {entries:best,end:matchEnd};
  };
  const prepRe=/(?:^|[^\p{L}\p{N}])((?:برای|برا|به|واسه) +)/gu;
  const honorificRe=/^(?:اقای|خانم|دکتر|مهندس|استاد) +/;
  const collectHonorificOffsets=startOffset=>{
    const offsets=[startOffset];
    let cur=startOffset;
    for(let h=0;h<2;h++){
      const hm=source.slice(cur).match(honorificRe);
      if(!hm)break;
      cur+=hm[0].length;
      offsets.push(cur);
    }
    return offsets;
  };
  const matchPersonAt=offsets=>{
    const pickLongest=matcher=>{
      let bestEnd=0,bestLen=0,best=[];
      for(const offset of offsets){
        for(const entry of entries){
          for(const cand of matcher(entry)){
            if(!matchesAt(offset,cand,false))continue;
            const end=offset+cand.length;
            if(end>bestEnd||(end===bestEnd&&cand.length>bestLen)){
              bestEnd=end;bestLen=cand.length;best=[entry];
            }else if(end===bestEnd&&cand.length===bestLen&&!best.includes(entry)){
              best.push(entry);
            }
          }
        }
      }
      return {best,bestEnd};
    };
    let {best,bestEnd}=pickLongest(e=>[e.name]);
    if(!best.length)({best,bestEnd}=pickLongest(e=>e.tokens));
    return {best,bestEnd};
  };
  const found=[];
  for(const m of source.matchAll(prepRe)){
    const prepStart=m.index+m[0].length-m[1].length;
    const afterPrep=m.index+m[0].length;
    const {best,bestEnd}=matchPersonAt(collectHonorificOffsets(afterPrep));
    if(!best.length)continue;
    const qualified=applyTeamQualifier(best,bestEnd);
    found.push({start:prepStart,end:qualified.end,entries:qualified.entries});
    let cursor=qualified.end;
    while(cursor<source.length){
      const cm=source.slice(cursor).match(/^( *(?:، *|و +|یا +))(?! *(?:برای|برا|به|واسه) +)/);
      if(!cm)break;
      const next=matchPersonAt(collectHonorificOffsets(cursor+cm[1].length));
      if(!next.best.length)break;
      const nextQualified=applyTeamQualifier(next.best,next.bestEnd);
      found.push({start:cursor,end:nextQualified.end,entries:nextQualified.entries});
      cursor=nextQualified.end;
    }
  }
  if(!found.length&&allowBare){
    const bareHonorificRe=/(?:^|[^\p{L}\p{N}])((?:اقای|خانم|دکتر|مهندس|استاد) +)$/u;
    const scanBare=matcher=>{
      const starts=[0];
      for(let i=0;i<source.length-1;i++){
        if(!/[\p{L}\p{N}]/u.test(source[i])&&/[\p{L}\p{N}]/u.test(source[i+1]))starts.push(i+1);
      }
      const hits=[];
      for(const offset of starts){
        let bestLen=0,best=[];
        for(const entry of entries){
          for(const cand of matcher(entry)){
            if(!matchesAt(offset,cand,true))continue;
            if(cand.length>bestLen){bestLen=cand.length;best=[entry];}
            else if(cand.length===bestLen&&!best.includes(entry)){best.push(entry);}
          }
        }
        if(best.length){
          let hitStart=offset;
          const hm=source.slice(0,offset).match(bareHonorificRe);
          if(hm){
            const candStart=offset-hm[1].length;
            const hSpan=spans[candStart];
            if(!hSpan||!/[\p{L}\p{N}][\u200c\u200d]$/u.test(raw.slice(0,hSpan.start)))hitStart=candStart;
          }
          hits.push({start:hitStart,end:offset+bestLen,entries:best});
        }
      }
      return hits.filter(h=>!hits.some(o=>o!==h&&o.start<=h.start&&h.end<=o.end&&(o.start<h.start||o.end>h.end)));
    };
    let bareHits=scanBare(e=>[e.name]);
    if(!bareHits.length)bareHits=scanBare(e=>e.tokens);
    for(const hit of bareHits){
      const qualified=applyTeamQualifier(hit.entries,hit.end);
      found.push({start:hit.start,end:qualified.end,entries:qualified.entries});
    }
  }
  if(!found.length)return empty;
  const seen=new Set();
  const candidates=[];
  for(const f of found){
    for(const e of f.entries){
      const k=`${e.item.teamId||''}\0${e.item.userId||''}\0${e.name}`;
      if(!seen.has(k)){seen.add(k);candidates.push(e.item);}
    }
  }
  const spanOf=f=>({start:spans[f.start].start,end:spans[f.end-1].end});
  const allSpans=found.map(spanOf);
  const selfSpans=findSelfInclusionSpans(source,spans);
  if(candidates.length===1){
    const span=spanOf(found[0]);
    return {status:'matched',match:candidates[0],candidates,matchedText:raw.slice(span.start,span.end),span,spans:allSpans,includeSelfHint:selfSpans.length>0,selfSpans};
  }
  const span=found.length===1?spanOf(found[0]):null;
  const matchedText=span?raw.slice(span.start,span.end):'';
  return {status:'ambiguous',match:null,candidates,matchedText,span,spans:allSpans,includeSelfHint:selfSpans.length>0,selfSpans};
}
function assigneeMention(text,teammates,options){
  const {status,match,candidates,matchedText}=analyzeAssigneeMention(text,teammates,options);
  return {status,match,candidates,matchedText};
}
function analyzeTeamMention(text,teams){
  const empty={status:'none',match:null,candidates:[],matchedText:'',includeSelfHint:false,span:null};
  if(!Array.isArray(teams)||!teams.length)return empty;
  const entries=teams.map(t=>{
    const rawName=cleanPersianMention(t&&t.name);
    const shortName=rawName.replace(/^تیم +/,'').trim();
    const names=[...new Set([rawName,shortName].filter(Boolean))];
    return {item:t,names};
  }).filter(e=>e.names.length);
  if(!entries.length)return empty;
  const {source,spans,text:raw}=mapNormalizedText(text);
  if(!source)return empty;
  const matchesAt=(offset,token)=>{
    if(!token||!source.startsWith(token,offset)||/[\p{L}\p{N}]/u.test(source.charAt(offset+token.length)))return false;
    const endSpan=spans[offset+token.length-1];
    if(endSpan&&/^[\u200c\u200d][\p{L}\p{N}]/u.test(raw.slice(endSpan.end)))return false;
    return true;
  };
  const teamPrepRe=/(?:^|[^\p{L}\p{N}])((?:(?:برای|برا|به|واسه|با) +)?(?:(?:من|خودم) +و +)?(?:(?:کل|همه(?: +ی)?|تمام(?: +ی)?) +)?تیم +)/gu;
  const found=[];
  for(const m of source.matchAll(teamPrepRe)){
    const phraseStart=m.index+m[0].length-m[1].length;
    const afterTeam=m.index+m[0].length;
    let bestLen=0,best=[];
    for(const entry of entries){
      for(const cand of entry.names){
        if(!matchesAt(afterTeam,cand))continue;
        if(cand.length>bestLen){bestLen=cand.length;best=[entry];}
        else if(cand.length===bestLen&&!best.includes(entry)){best.push(entry);}
      }
    }
    if(!best.length)continue;
    const includeSelfHint=/(?:^| )با |(?:^| )(?:من|خودم) +و /.test(m[1]);
    found.push({start:phraseStart,end:afterTeam+bestLen,entries:best,includeSelfHint});
  }
  if(!found.length){
    const genericTeamRe=/(?:^|[^\p{L}\p{N}])((?:(?:برای|برا|به|واسه|با) +)?(?:(?:من|خودم) +و +)?(?:کل|همه(?: +ی)?|تمام(?: +ی)?) +تیم|(?:برای|برا|به|واسه|با) +(?:(?:من|خودم) +و +)?تیم|(?:من|خودم) +و +تیم)(?![\p{L}\p{N}])/gu;
    for(const gm of source.matchAll(genericTeamRe)){
      const gStart=gm.index+gm[0].length-gm[1].length;
      const gEnd=gStart+gm[1].length;
      const includeSelfHint=/(?:^| )با |(?:^| )(?:من|خودم) +و /.test(gm[1]);
      found.push({start:gStart,end:gEnd,entries,includeSelfHint});
    }
  }
  if(!found.length)return empty;
  const seen=new Set();
  const candidates=[];
  for(const f of found){
    for(const e of f.entries){
      const k=String(e.item.id||e.names[0]);
      if(!seen.has(k)){seen.add(k);candidates.push(e.item);}
    }
  }
  const selfSpans=findSelfInclusionSpans(source,spans);
  const includeSelfHint=found.some(f=>f.includeSelfHint)||selfSpans.length>0;
  const spanOf=f=>({start:spans[f.start].start,end:spans[f.end-1].end});
  if(candidates.length===1){
    const span=spanOf(found[0]);
    return {status:'matched',match:candidates[0],candidates,matchedText:raw.slice(span.start,span.end),includeSelfHint,span,selfSpans};
  }
  const span=found.length===1?spanOf(found[0]):null;
  const matchedText=span?raw.slice(span.start,span.end):'';
  return {status:'ambiguous',match:null,candidates,matchedText,includeSelfHint,span,selfSpans};
}
function teamMention(text,teams){
  const {status,match,candidates,matchedText,includeSelfHint}=analyzeTeamMention(text,teams);
  return {status,match,candidates,matchedText,includeSelfHint};
}

/* ---- turn a free description into a short title ---- */
const T_KILL=[
  /^\s*(می‌?خوام|میخوام|می‌?خواهم|باید|لطفاً?|قراره|حتماً?|یادم باشه که|یادم باشه|یادم بنداز که|یادم بنداز|یادم بیار که|یادم بیار|یادآوریم کن که|یادآوریم کن|یادآوری کن که|یادآوری کن)\s+/,
];
const T_WORDS=['پس فردا','پس‌فردا','امروز','فردا','امشب','دیشب','صبح','ظهر','بعدازظهر','بعد از ظهر','عصر','شب',
  'هر روز','هرروز','هر هفته','هرهفته','هر ماه','هرماه',
  'هفته دیگه','هفته‌ی دیگه','هفته بعد','هفته‌ی بعد','هفته آینده','هفته‌ی آینده',
  'خیلی فوری','فوری','خیلی مهم','مهمه','ددلاین','سریع','حتما','حتماً',
  'شنبه','یکشنبه','یک شنبه','دوشنبه','دو شنبه','سه‌شنبه','سه شنبه','چهارشنبه','چهار شنبه','پنجشنبه','پنج‌شنبه','پنج شنبه','جمعه'];
function stripTitleScheduleTokens(raw,strippedAssignee){
  let t=String(raw||'');
  T_KILL.forEach(r=>{t=t.replace(r,'')});
  t=t.replace(/(^|\s)(یادم\s*(?:بنداز|بیار)(?:\s*که)?|یادآوریم\s*کن(?:\s*که)?|یادآوری\s*کن(?:\s*که)?)(?=\s|$)/g,' ');
  const dateHit=typeof TODAY==='function'?readJalaliDateMatch(t,TODAY()):null;
  if(dateHit&&dateHit.end>dateHit.start){
    t=t.slice(0,dateHit.start)+' '+t.slice(dateHit.end);
  }
  for(let k=0;k<2;k++){
    const clockHit=scanClockMatch(t);
    if(!clockHit||clockHit.end<=clockHit.start)break;
    t=t.slice(0,clockHit.start)+' '+t.slice(clockHit.end);
  }
  t=t.replace(/ساعت\s*[\d۰-۹٠-٩]+([:.٫][\d۰-۹٠-٩]+)?(?:\s*(?:دقیقه|دقه))?/g,' ');
  t=t.replace(/(?<![\p{L}\p{N}])[\d۰-۹٠-٩]{1,2}[:٫][\d۰-۹٠-٩]{2}(?:\s*(?:دقیقه|دقه))?(?![\p{L}\p{N}])/gu,' ');
  t=t.replace(/تا\s*(آخر|پایان)\s*(این\s*)?(ماه|هفته)/g,' ');
  t=t.replace(/تا\s*[\d۰-۹]{1,3}\s*(روز|هفته|ماه)\s*(دیگه|بعد|آینده)?/g,' ');
  T_WORDS.slice().sort((a,b)=>b.length-a.length).forEach(w=>{t=t.split(w).join(' ')});
  t=t.replace(/(?<![\p{L}\p{N}])(نیم|ربع|یک|دو|سه|چهار|پنج|شش|[\d۰-۹]+)\s*(ساعته|ساعت|دقیقه‌ای|دقیقه|دقه)(?![\p{L}\p{N}])/gu,' ');
  t=t.replace(/(^|\s)هر(\s|$)/g,' ');
  t=t.replace(/\s+/g,' ').replace(/^[\s,،.\-–—]+|[\s,،.\-–—]+$/g,'');
  t=t.replace(/^(که|را|رو|در|به|از)\s+/,'');
  t=t.replace(/\s+(از|در|به|روز|تاریخ)\s*$/,'');
  if(strippedAssignee){
    t=t.replace(/\s+ثبت\s*کن(?:ید)?\s*$/,'').replace(/\s+(?:را|رو|با)\s*$/,'').trim();
  }
  return t.trim();
}
function stripSourceSpans(source,spanList){
  const toStrip=(spanList||[]).filter(Boolean).sort((a,b)=>b.start-a.start);
  let out=source;
  let prevStart=out.length+1;
  for(const sp of toStrip){
    if(sp.end>prevStart)continue;
    let cutEnd=sp.end;
    if(prevStart<=out.length&&/^\s*(?:و|،|یا)\s*$/.test(out.slice(sp.end,prevStart))){
      cutEnd=prevStart;
    }
    out=out.slice(0,sp.start)+' '+out.slice(cutEnd);
    prevStart=sp.start;
  }
  return out;
}
function titleFrom(text,teammates,teams){
  return splitTaskText(text,teammates,teams).title;
}
function splitTaskText(text,teammates,teams){
  let source=String(text||'');
  let strippedAssignee=false;
  let assigneeMatched=false;
  let teamMatched=false;
  const hasTeammates=Array.isArray(teammates)&&teammates.length>0;
  if(hasTeammates){
    const prepMention=analyzeAssigneeMention(source,teammates,{allowBare:false});
    const prepSpans=prepMention.spans?.length?prepMention.spans:(prepMention.span?[prepMention.span]:[]);
    if((prepMention.status==='matched'||prepMention.status==='ambiguous')&&prepSpans.length){
      source=stripSourceSpans(source,[...prepSpans,...(prepMention.selfSpans||[])]);
      strippedAssignee=true;
      assigneeMatched=true;
    }else if(prepMention.status==='ambiguous'){
      assigneeMatched=true;
    }
  }
  if(!assigneeMatched&&Array.isArray(teams)&&teams.length){
    const tMention=analyzeTeamMention(source,teams);
    if((tMention.status==='matched'||tMention.status==='ambiguous')&&tMention.span){
      source=stripSourceSpans(source,[tMention.span,...(tMention.selfSpans||[])]);
      strippedAssignee=true;
      teamMatched=true;
    }else if(tMention.status==='ambiguous'){
      teamMatched=true;
    }
  }
  if(!assigneeMatched&&!teamMatched&&hasTeammates){
    const bareMention=analyzeAssigneeMention(source,teammates,{allowBare:true});
    const bareSpans=bareMention.spans?.length?bareMention.spans:(bareMention.span?[bareMention.span]:[]);
    if((bareMention.status==='matched'||bareMention.status==='ambiguous')&&bareSpans.length){
      source=stripSourceSpans(source,[...bareSpans,...(bareMention.selfSpans||[])]);
      strippedAssignee=true;
    }
  }
  const cleanNotePart=part=>stripTitleScheduleTokens(String(part||'').replace(/\s+/g,' ').trim(),strippedAssignee);
  const nlRawLines=source.split(/\r?\n+/).map(l=>l.trim()).filter(Boolean);
  if(nlRawLines.length>=2){
    const headTitle=titleFromSingle(nlRawLines[0].replace(/\s+/g,' '),strippedAssignee,text);
    const noteText=nlRawLines.slice(1).map(l=>cleanNotePart(l)).filter(Boolean).join(' — ');
    if(headTitle&&noteText)return {title:headTitle,note:noteText,explicit:true};
  }
  const raw=source.replace(/\s+/g,' ').trim();
  const sepMatch=raw.match(/(?:\s+و)?\s+(?:درباره|راجع\s*به|در\s*مورد|برای|(?:به\s+)?جهت|بابت|چون|وگرنه|در\s*غیر\s*این\s*صورت)(?=\s)/);
  const callHead=sepMatch?raw.slice(0,sepMatch.index):raw;
  const callTail=sepMatch?raw.slice(sepMatch.index).replace(/^\s+و\s+/,' ').trim():'';
  const person=callHead.match(/(?:تماس\s+با|زنگ\s+(?:به|با))\s+((?:آقای|خانم|دکتر|مهندس|استاد)\s+[آ-ی‌]+)/)
    ||callHead.match(/(?:^|\s)(?:با|به)\s+((?:آقای|خانم|دکتر|مهندس|استاد)\s+[آ-ی‌]+)(?=\s+(?:[\p{L}\p{N}]+\s+){0,2}?(?:تماس|زنگ))/u);
  if(person&&/تماس|زنگ/.test(callHead)){
    const about=callTail.match(/^(?:درباره|راجع\s*به|در\s*مورد)\s+(.+)/);
    if(about){
      let topic=about[1].replace(/\s+(?:صحبت|هماهنگ|سؤال|سوال|پرس‌وجو)\s*(?:کنم|بکنم|داشته باشم)?\s*$/,'').replace(/^(?:مبلغ\s+نهایی\s+|موضوع\s+)/,'').trim();
      const cleanedTopic=stripTitleScheduleTokens(topic,strippedAssignee);
      const topicWords=cleanedTopic.split(' ').filter(Boolean);
      const shortTopic=topicWords.slice(0,6).join(' ');
      const extraNote=topicWords.length>6?topicWords.slice(6).join(' '):'';
      return {title:`تماس با ${person[1]}${shortTopic?' درباره '+shortTopic:''}`,note:extraNote,explicit:Boolean(extraNote)};
    }
    if(/^(?:برای|(?:به\s+)?جهت|بابت)(?=\s)/.test(callTail)){
      const reason=stripTitleScheduleTokens(callTail,strippedAssignee);
      const reasonWords=reason.split(/\s+/).filter(Boolean);
      if(reasonWords.length>7){
        return {title:`تماس با ${person[1]} ${reasonWords.slice(0,5).join(' ')}`,note:reasonWords.slice(5).join(' '),explicit:false};
      }
      if(reason)return {title:`تماس با ${person[1]} ${reason}`,note:'',explicit:false};
    }
    return {title:`تماس با ${person[1]}`,note:'',explicit:false};
  }
  const cueMatch=raw.match(/^(.+?)\s+(?:نکته(?:\s*اینکه)?|توضیح(?:\s*اینکه)?|توضیحات|ضمناً|ضمنا|راستی|یادت\s*نره(?:\s*که)?|فراموش\s*نکن(?:\s*که)?|جزئیات)\s*[:：،\-–]?\s+(.+)$/);
  if(cueMatch&&cueMatch[1].trim().length>=3&&cleanNotePart(cueMatch[2])){
    return {title:titleFromSingle(cueMatch[1].trim(),strippedAssignee,text),note:cleanNotePart(cueMatch[2]),explicit:true};
  }
  const reasonParts=raw.split(/\s+(چون|وگرنه|در\s+غیر\s+این\s+صورت)\s+/);
  if(reasonParts.length>=3&&reasonParts[0].trim().split(/\s+/).length>=2){
    const noteBody=cleanNotePart(reasonParts[1]+' '+reasonParts.slice(2).join(' '));
    if(noteBody)return {title:titleFromSingle(reasonParts[0].trim(),strippedAssignee,text),note:noteBody,explicit:true};
  }
  const single=titleFromSingle(raw,strippedAssignee,text);
  const cleanedBody=cleanNotePart(raw);
  const bodyWords=cleanedBody.split(/\s+/).filter(Boolean);
  if(bodyWords.length>10){
    const commaMatch=cleanedBody.match(/^([^،,]+)[،,]\s*(.+)$/);
    if(commaMatch&&commaMatch[1].trim().split(/\s+/).length>=2&&commaMatch[1].trim().split(/\s+/).length<=9&&commaMatch[2].trim()){
      return {title:commaMatch[1].trim(),note:commaMatch[2].trim(),explicit:false};
    }
    return {title:bodyWords.slice(0,8).join(' '),note:bodyWords.slice(8).join(' '),explicit:false};
  }
  return {title:single,note:'',explicit:false};
}
function titleFromSingle(raw,strippedAssignee,originalText=''){
  let action=raw.split(/\s+(?:چون|وگرنه|در\s+غیر\s+این\s+صورت)\s+/)[0]
    .replace(/^تا\s+(?:پس\s*فردا|فردا|امروز|(?:آخر|پایان)\s+(?:این\s+)?(?:هفته|ماه)|شنبه|یک[‌ ]?شنبه|دو[‌ ]?شنبه|سه[‌ ]?شنبه|چهار[‌ ]?شنبه|پنج[‌ ]?شنبه|جمعه)\s+/,'').trim();
  let am=action.match(/^(.+?)\s+(?:را|رو)\s+(?:تموم|تمام)\s*(?:کنم|بکنم)$/);
  if(am)return `تکمیل ${am[1].trim()}`;
  am=action.match(/^(.+?)\s+(?:را|رو)\s+(?:بفرستم|ارسال\s+کنم)$/);
  if(am)return `ارسال ${am[1].trim()}`;
  am=action.match(/^(.+?)\s+(?:را|رو)\s+تحویل\s*(?:بدم|بدهم)$/);
  if(am)return `تحویل ${am[1].trim()}`;
  let t=stripTitleScheduleTokens(raw,strippedAssignee);
  const w=t.split(' ').filter(Boolean);
  if(w.length>12)t=w.slice(0,12).join(' ')+'…';
  t=t.trim();
  return t.length>=3?t:(raw||String(originalText||'').trim()).slice(0,60);
}

/* ================= helpers ================= */
function catChip(task){
  if(taskSpace(task)!=='work')return typeof domainChip==='function'?domainChip(task):'';
  if(task.meta?.delegated){
    const d=task.meta.delegated;
    const teamBadge=d.teamName?`<span class="chip c-nu task-meta-chip">${esc(d.teamName)}</span>`:'';
    if(d.projectName){
      return `${teamBadge}<span class="chip c-nu project-chip task-meta-chip"><i class="project-color-dot" style="--project-color:${projectColor(d.projectColor)}" aria-hidden="true"></i><span>${esc(d.projectName)}</span></span>`;
    }
    return teamBadge;
  }
  const project=(S.projects||[]).find(item=>item.id===taskProject(task));
  if(project){
    return `<span class="chip c-nu project-chip task-meta-chip"><i class="project-color-dot" style="--project-color:${projectColor(project.color)}" aria-hidden="true"></i><span>${esc(project.name)}</span></span>`;
  }
  const tp=task.meta?.teamProject;
  if(tp&&tp.id){
    const hasSyncedProjects=typeof TEAM!=='undefined'&&TEAM?.token&&Array.isArray(TEAM.teamProjects);
    const live=hasSyncedProjects?TEAM.teamProjects.find(p=>p.id===tp.id):null;
    if(hasSyncedProjects&&!live)return '<span class="chip c-nu task-meta-chip">بدون پروژه</span>';
    const resolved=live||tp;
    const teamBadge=resolved.teamName?`<span class="chip c-nu task-meta-chip">${esc(resolved.teamName)}</span>`:'';
    return `${teamBadge}<span class="chip c-nu project-chip task-meta-chip"><i class="project-color-dot" style="--project-color:${projectColor(resolved.color)}" aria-hidden="true"></i><span>${esc(resolved.name)}</span></span>`;
  }
  return '<span class="chip c-nu task-meta-chip">بدون پروژه</span>';
}
function taskRepeatChip(t){
  return t.rep?`<span class="chip c-inf task-meta-chip">${repLabel(t)}${t.until?' تا '+fa(jdate(t.until)):''}</span>`:'';
}
function taskFollowupChip(t){
  const r=Number(t?.meta?.followupRound);
  return r>=2?`<span class="chip c-inf task-meta-chip">پیگیری ${fa(r)}</span>`:'';
}
function taskChips(t){
  let h=catChip(t)+(t.time?`<span class="chip c-nu task-meta-chip">${fa(t.time)}</span>`:'');
  if(t.meta?.delegated)h+=`<span class="chip c-inf task-meta-chip">از طرف ${esc(t.meta.delegated.fromName||'هم‌تیمی')}</span>`;
  if(t.meta?.delegated?.status==='in_progress')h+=`<span class="chip c-prog task-meta-chip">در حال انجام</span>`;
  if(typeof graphReadiness==='function'){
    const gr=graphReadiness(t);
    if(gr.blocked)h+=`<span class="chip ${gr.chipLabel?'c-prog':'c-nu'} task-meta-chip">${esc(gr.chipLabel||gr.reason)}</span>`;
  }
  h+=taskRepeatChip(t);
  h+=taskFollowupChip(t);
  if(t.rem)h+=`<span class="chip c-rem">یادآور</span>`;
  return h;
}
function toast(msg,ms=3800,actionLabel=null,action=null){
  const e=document.getElementById('toast');e.textContent=msg;
  if(actionLabel&&action){const b=document.createElement('button');b.textContent=actionLabel;b.onclick=()=>{action();e.classList.remove('show')};e.appendChild(b)}
  e.classList.add('show');
  clearTimeout(toast._t);toast._t=setTimeout(()=>e.classList.remove('show'),ms);
}
const byId=id=>id==null?undefined:S.tasks.find(t=>String(t.id)===String(id))||(typeof delegatedInboxTasks==='function'?delegatedInboxTasks().find(t=>String(t.id)===String(id)):undefined);
function patch(id,ch){if(String(id).startsWith('del-'))return;const t=byId(id);if(t)Object.assign(t,ch);if(typeof schedulePersonalCalendarSync==='function')schedulePersonalCalendarSync(id);save();render()}
function toggle(id,k,options={}){
  const t=byId(id);
  const dateKey=k||t?.date||TODAY();
  const currentlyDone=t?(t.rep?Boolean(t.doneOn?.[dateKey]):Boolean(t.done)):false;
  if(t&&!currentlyDone&&!options?.force&&typeof graphReadiness==='function'&&typeof confirmBlockedPrerequisiteCompletion==='function'){
    const gr=graphReadiness(t,dateKey);
    if(gr.blocked&&gr.kind==='prerequisite'){
      confirmBlockedPrerequisiteCompletion(t,gr,()=>toggle(id,dateKey,{force:true}));
      return;
    }
  }
  if(String(id).startsWith('del-')){
    if(typeof toggleDelegatedDone==='function')Promise.resolve(toggleDelegatedDone(String(id).slice(4))).catch(()=>{});
    return;
  }
  if(!t)return;
  let completed=false;
  if(t.rep){t.doneOn=t.doneOn||{};if(t.doneOn[k])delete t.doneOn[k];else{t.doneOn[k]=1;completed=true}}
  else {t.done=!t.done;completed=t.done}
  if(completed&&typeof recordTaskCompletedBehavior==='function')recordTaskCompletedBehavior(t,k);
  if(!completed&&typeof rearmPrerequisiteWaiters==='function')rearmPrerequisiteWaiters();
  if(typeof schedulePersonalCalendarSync==='function')schedulePersonalCalendarSync(id);
  save();
  const unlocked=completed&&typeof checkUnlockedPrerequisites==='function'
    ? checkUnlockedPrerequisites({notify:typeof askFollowupTask!=='function'})
    : [];
  if(completed&&typeof askFollowupTask==='function')askFollowupTask(t,{key:k,prevDate:t.date,unlocked});
  render();
}
function remove(id){
  const index=S.tasks.findIndex(t=>t.id===id);if(index<0)return null;
  const removed=S.tasks.splice(index,1)[0];
  for(const other of S.tasks){
    if(!other?.meta||other.meta.graphSource)continue;
    if(other.meta.prerequisiteTaskId===id)delete other.meta.prerequisiteTaskId;
    if(Array.isArray(other.meta.prerequisiteTaskIds))other.meta.prerequisiteTaskIds=other.meta.prerequisiteTaskIds.filter(x=>x!==id);
  }
  if(typeof checkUnlockedPrerequisites==='function')checkUnlockedPrerequisites({notify:false});
  save();render();return {task:removed,index};
}
function removeWithUndo(id){
  const deleted=remove(id);if(!deleted)return;
  toast('کار حذف شد.',6000,'برگردان',()=>{
    if(S.tasks.some(t=>t.id===deleted.task.id))return;
    S.tasks.splice(Math.min(deleted.index,S.tasks.length),0,deleted.task);
    if(typeof rearmPrerequisiteWaiters==='function')rearmPrerequisiteWaiters();
    save();render();toast('کار برگشت.',2200);
  });
}
const norm=s=>String(s||'').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[‌\s]+/g,' ').trim().toLowerCase();
function duplicateOf(task,exceptId=null){
  return S.tasks.find(t=>t.id!==exceptId&&taskSpace(t)===taskSpace(task)&&taskProject(t)===taskProject(task)&&(taskTeamProject(t)?.id||'')===(taskTeamProject(task)?.id||'')&&norm(t.title)===norm(task.title)&&t.date===task.date&&
    normalizedStoredTime(t.time)===normalizedStoredTime(task.time)&&(t.rep||null)===(task.rep||null)&&(Number(t.meta?.followupRound)||1)===(Number(task.meta?.followupRound)||1));
}
