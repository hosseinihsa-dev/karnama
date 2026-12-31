/* ===== نماها و رابط کاربری ===== */

const projectDateKey=({date})=>typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)?date:'';
function projectTaskDate(task){
  const d=projectDateKey(task);
  if(!d)return '';
  const date=fa(`${WD[wdIndex(d)]} ${jdate(d)} ${jparts(d).y}`);
  return `<div class="project-task-date">${task.rep?'شروع تکرار: ':''}<time datetime="${d}">${date}</time></div>`;
}

function renderSubtaskProgressBar(subtasks,{compact=false,labelPrefix=''}={}){
  if(typeof subtaskProgress!=='function')return '';
  const prog=subtaskProgress(subtasks);
  if(!prog.total)return '';
  const cls=`subtask-prog${compact?' compact':''}${prog.pct===100?' is-complete':''}`;
  const txt=labelPrefix
    ? `${labelPrefix} ${fa(prog.pct)}٪`
    : `${fa(prog.pct)}٪ · ${fa(prog.done)}/${fa(prog.total)}`;
  return `<div class="${cls}" aria-label="پیشرفت زیرتسک‌ها ${fa(prog.pct)} درصد">
    <div class="subtask-prog-bar"><i style="width:${prog.pct}%"></i></div>
    <span class="subtask-prog-txt">${txt}</span>
  </div>`;
}

function renderBatchSubtaskProgressBar(items){
  if(typeof batchSubtaskProgress!=='function')return '';
  const bp=batchSubtaskProgress(items);
  if(!bp.hasAny)return '';
  const cls=`subtask-prog compact${bp.pct===100?' is-complete':''}`;
  return `<div class="${cls}" aria-label="میانگین پیشرفت زیرتسک‌ها ${fa(bp.pct)} درصد">
    <div class="subtask-prog-bar"><i style="width:${bp.pct}%"></i></div>
    <span class="subtask-prog-txt">میانگین ${fa(bp.pct)}٪</span>
  </div>`;
}

function renderSubtaskChecklistHtml({subtasks=[],readOnly=false,showCompletePrompt=false,taskDone=false,emptyText='هنوز زیرتسکی ثبت نشده است.'}={}){
  const prog=typeof subtaskProgress==='function'?subtaskProgress(subtasks):{total:0,done:0,pct:0,items:[]};
  const rows=prog.items.map((st,idx)=>{
    const checkBtn=readOnly
      ? `<span class="subtask-check${st.done?' on':''}" role="img" aria-label="${st.done?'انجام‌شده':'انجام‌نشده'}">${st.done?'✓':''}</span>`
      : `<button type="button" class="subtask-check${st.done?' on':''}" data-st-toggle="${idx}" aria-label="${st.done?'بازگرداندن':'تیک زدن'} زیرتسک ${esc(st.title)}">${st.done?'✓':''}</button>`;
    const delBtn=readOnly?'':`<button type="button" class="subtask-del" data-st-del="${idx}" aria-label="حذف زیرتسک ${esc(st.title)}">×</button>`;
    return `<div class="subtask-row${st.done?' done':''}">
      ${checkBtn}
      <span class="subtask-title"${readOnly?'':` data-st-toggle="${idx}"`}>${esc(st.title)}</span>
      ${delBtn}
    </div>`;
  }).join('');
  const badgeTxt=prog.total?`${fa(prog.pct)}٪ · ${fa(prog.done)} از ${fa(prog.total)}`:'اختیاری';
  const promptHtml=(showCompletePrompt&&!taskDone&&prog.total>0&&prog.done===prog.total)
    ? `<div class="subtask-complete-prompt"><span>همه‌ی زیرتسک‌ها انجام شد — کار اصلی بسته شود؟</span><button type="button" data-st-complete-main="1">✓ انجام شد</button></div>`
    : '';
  const addHtml=readOnly?'':`<div class="subtask-add-row">
      <input type="text" class="subtask-add-input" data-st-input="1" maxlength="160" placeholder="افزودن زیرتسک جدید..." aria-label="عنوان زیرتسک جدید">
      <button type="button" class="subtask-add-btn" data-st-add="1" aria-label="افزودن زیرتسک">+</button>
    </div>`;
  return `<div class="subtask-section" data-subtask-editor="1">
    <div class="subtask-head"><b>زیرتسک‌ها</b><span>${badgeTxt}</span></div>
    ${prog.total?renderSubtaskProgressBar(prog.items):''}
    ${rows?`<div class="subtask-list">${rows}</div>`:`<div class="subtask-empty">${emptyText}</div>`}
    ${promptHtml}
    ${addHtml}
  </div>`;
}

function bindSubtaskChecklist(container,getList,setList,{onCompleteMain}={}){
  if(!container)return;
  const maxItems=typeof MAX_SUBTASKS==='number'?MAX_SUBTASKS:40;
  const makeId=()=>`st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,7)}`;
  const copyList=()=>typeof normalizeSubtasks==='function'?normalizeSubtasks(getList()):(Array.isArray(getList())?getList().map(x=>({...x})):[]);
  container.querySelectorAll('[data-st-toggle]').forEach(el=>{
    el.onclick=()=>{
      const idx=+el.dataset.stToggle;
      const list=copyList();
      if(!list[idx])return;
      const nextDone=!list[idx].done;
      const actor=(typeof TEAM!=='undefined'&&TEAM?.user?.displayName)?TEAM.user.displayName:null;
      list[idx]={...list[idx],done:nextDone,doneAt:nextDone?new Date().toISOString():null,doneBy:nextDone?actor:null};
      setList(list);
    };
  });
  container.querySelectorAll('[data-st-del]').forEach(el=>{
    el.onclick=()=>{
      const idx=+el.dataset.stDel;
      const list=copyList();
      if(!list[idx])return;
      list.splice(idx,1);
      setList(list);
    };
  });
  const input=container.querySelector('[data-st-input]');
  const addBtn=container.querySelector('[data-st-add]');
  const doAdd=()=>{
    if(!input)return;
    const title=String(input.value||'').trim().slice(0,160);
    if(!title)return;
    const list=copyList();
    if(list.length>=maxItems){
      if(typeof toast==='function')toast(`حداکثر ${fa(maxItems)} زیرتسک مجاز است.`);
      return;
    }
    list.push({id:makeId(),title,done:false,doneAt:null,doneBy:null});
    input.value='';
    setList(list);
  };
  if(addBtn)addBtn.onclick=doAdd;
  if(input)input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();doAdd()}};
  const doneMainBtn=container.querySelector('[data-st-complete-main]');
  if(doneMainBtn&&typeof onCompleteMain==='function')doneMainBtn.onclick=onCompleteMain;
}

function updateSheetSubtasksToggleLabel(){
  const btn=document.getElementById('subtasks-toggle');
  if(!btn)return;
  const count=Array.isArray(S.sheetSubtasks)?S.sheetSubtasks.length:0;
  btn.textContent=count?`+ زیرتسک (${fa(count)})`:'+ زیرتسک';
}

function renderSheetSubtasksEditor({open}={}){
  const wrap=document.getElementById('subtasks-box-wrap');
  const host=document.getElementById('sheet-subtasks-editor');
  if(!wrap||!host)return;
  const list=Array.isArray(S.sheetSubtasks)?S.sheetSubtasks:[];
  if(open!==undefined)wrap.hidden=!open;
  else if(list.length>0)wrap.hidden=false;
  updateSheetSubtasksToggleLabel();
  if(wrap.hidden){host.innerHTML='';return}
  const fwdHint=(S.forwardingFrom&&list.length>0)
    ? '<div class="subtask-empty" style="margin-bottom:4px;color:#B8BDC7">فقط زیرتسک‌هایی که برای هم‌تیمی است را نگه دار؛ حذف از اینجا روی کار اصلی تو اثری ندارد.</div>'
    : '';
  host.innerHTML=fwdHint+renderSubtaskChecklistHtml({subtasks:list,emptyText:'زیرتسک اول را اضافه کن (اختیاری).'});
  bindSubtaskChecklist(host,()=>S.sheetSubtasks||[],next=>{
    S.sheetSubtasks=next;
    renderSheetSubtasksEditor({open:true});
    const inp=host.querySelector('[data-st-input]');
    if(inp)inp.focus();
  });
}

function taskCard(t,i,options={}){
  const review=options.projectReview===true;
  const mark=t.done?'✓':'';
  const statusClass=t.done?'box on':'box';
  const status=review
    ?`<span class="${statusClass}" role="img" aria-label="${t.done?'انجام‌شده':t.rep?'تکرارشونده':'انجام‌نشده'}">${mark}</span>`
    :`<button class="${statusClass}" data-act="toggle" data-id="${t.id}" data-date="${t.key||t.date}">${mark}</button>`;
  const edit=review?'':` data-act="edit" data-id="${t.id}"`;
  const noteText=taskNoteText(t);
  const hasExplicitRank=Number.isInteger(options.rank)&&options.rank>0;
  const dailyRank=(!review&&!t.done&&!hasExplicitRank&&typeof dailyPriorityRank==='function')?dailyPriorityRank(t):null;
  const shownRank=hasExplicitRank?options.rank:(dailyRank!==null?dailyRank:i+1);
  const isOrdered=hasExplicitRank?Boolean(options.ordered):(dailyRank!==null);
  const rankText=fa(String(shownRank).padStart(2,'0'));
  const rankClass=isOrdered?'rank rank-ordered':'rank';
  const subsHtml=(typeof taskSubtasks==='function')?renderSubtaskProgressBar(taskSubtasks(t),{compact:true}):'';
  return `<div class="task${review?' project-task':''}">
      ${status}
      <div class="tmid"><div${edit}><div class="ttl${t.done&&!review?' done':''}">${esc(t.title)}${t.doseAll>1?` <span style="color:#8A8D95;font-weight:500">(نوبت ${fa(t.doseN)} از ${fa(t.doseAll)})</span>`:''}</div>${review?projectTaskDate(t):''}${noteText?`<div class="note${review?'':' task-note-toggle'}"${review?'':' data-act="toggleNote"'}>${esc(noteText)}</div>`:''}</div><div class="chips">${taskChips(t)}</div>${subsHtml}</div>
      <span class="${rankClass}">${rankText}</span></div>`;
}
function spaceInstancesOn(date){return instOn(date,tasksInSpace())}

function advisorTaskPool(date=TODAY()){
  const studyDue=p=>p&&studyStats(p,date).target>0;
  const tasks=S.tasks.filter(t=>t.meta?.advisorStudy?studyDue(studyById(t.meta.studyId)):taskSpace(t)===S.space),now=new Date(),slot=slotOfTime(`${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`);
  if(S.space==='work'&&typeof delegatedInboxTasks==='function')tasks.push(...delegatedInboxTasks());
  (STUDY||[]).filter(studyDue).forEach(p=>tasks.push({id:-Math.abs(+p.id||1),title:`مطالعه ${p.title}`,note:`برنامه مطالعه ${p.title}`,c:1,p:1,s:slot,date,done:false,rep:null,time:null,meta:{advisorStudy:true,studyId:p.id}}));
  return tasks;
}
function chooseAdvisorTask(date=TODAY(),now=Date.now()){
  const include=task=>!advisorTimePassed(task,now,date);
  const pool=advisorTaskPool(date);
  const regular=chooseNextTask(pool.filter(t=>!t.meta?.advisorStudy),date,undefined,include);
  if(regular)return regular;
  return chooseNextTask(pool.filter(t=>t.meta?.advisorStudy),date,undefined,include);
}

/* ================= render ================= */
function render(){
  if(typeof syncAndroidReminders==='function')syncAndroidReminders().catch(()=>{});
  if(S.awaitingFollowup)return;
  const projectMenu=document.getElementById('project-menu-label');
  if(projectMenu){
    projectMenu.textContent=S.space==='work'?'پروژه‌ها':'دسته‌ها';
    document.getElementById('project-menu-description').textContent=S.space==='work'?'وضعیت کارهای هر پروژه':'دیدن کارها بر اساس موضوع';
  }
  const logoutMenu=document.getElementById('menu-logout');
  if(logoutMenu)logoutMenu.hidden=!(typeof TEAM!=='undefined'&&Boolean(TEAM?.token));
  if(typeof updateOutboxMenuBadge==='function')updateOutboxMenuBadge();
  const today=TODAY();
  captureMissedDeadlineBehaviors(S.tasks,today);
  const overdue=tasksInSpace().filter(t=>!t.rep&&!t.done&&t.date<today).sort(bySlot);
  const list=spaceInstancesOn(today);
  const doneN=list.filter(t=>t.done).length;
  document.body.classList.toggle('advisor-mode',S.tab===0);
  const greetEl=document.getElementById('greet'),subEl=document.getElementById('sub');if(greetEl)greetEl.textContent=S.tab===0?'chika':S.tab===7?'کارها':'سلام! امروز مال توست';if(subEl)subEl.textContent=S.tab===0?fa(`${WD[wdIndex(today)]} ${jdate(today)}`):fa(`${list.length} کار برای امروز · ${doneN} انجام شده`);
  document.querySelectorAll('nav button[data-tab]').forEach(b=>{
    const tab=+b.dataset.tab;
    b.classList.toggle('on',tab===2?[2,3,7].includes(S.tab):tab===S.tab);
  });
  const v=document.getElementById('view');
  const showSettings=S.tab===9;
  document.getElementById('settings-view').hidden=!showSettings;
  v.hidden=showSettings;
  if(showSettings){if(typeof renderCalendarSettings==='function')renderCalendarSettings();if(typeof renderDefaultReminderSetting==='function')renderDefaultReminderSetting();v.replaceChildren();return}
  const pages={0:advisorHome,1:tomorrowView,2:weekView,3:monthView,4:catView,5:studyView,6:plannerPage,7:tasksView,8:graphView,10:outboxView,11:teamManageView,12:(typeof dailyReportView==='function'?dailyReportView:advisorHome)};
  v.innerHTML=(pages[S.tab]||advisorHome)(overdue,list,doneN,today);
  const upcomingDetails=v.querySelector('#advisor-next-tasks');
  if(upcomingDetails)upcomingDetails.addEventListener('toggle',()=>{
    try{localStorage.setItem('karnama.advisor-next-tasks',String(upcomingDetails.open))}catch{}
  });
  v.querySelectorAll('[data-act]').forEach(el=>{
    el.onclick=()=>{
      const rawId=el.dataset.id,id=/^-?\d+$/.test(rawId)?+rawId:rawId,a=el.dataset.act;
      if(a==='toggle')toggle(id,el.dataset.date||TODAY());
      else if(a==='edit'){if(el.dataset.studyId)editStudySheet(el.dataset.studyId);else openSheet(id)}
      else if(a==='delegatedReschedule'){const t=byId(id);if(t?.meta?.delegated)delegatedReschedulePicker(t)}
      else if(a==='toggleNote'){el.classList.toggle('expanded');return}
      else if(a==='today'){const t=byId(id),from=t&&t.date;if(t&&!t.meta?.delegated){recordTaskPostponedBehavior(t,from,TODAY(),'rescheduled');patch(id,{date:TODAY()})}}
      else if(a==='tomorrow'){const t=byId(id),to=addDays(TODAY(),1);if(t&&!t.meta?.delegated){recordTaskPostponedBehavior(t,t.date,to);patch(id,{date:to,moved:(byId(id).moved||0)+1})}}
      else if(a==='done'){const t=byId(id);if(t?.meta?.delegated){toggle(id,TODAY());return}if(t){const completeNow=()=>{const prevDate=t.date;recordTaskCompletedBehavior(t,TODAY());t.date=TODAY();t.done=true;save();const unlocked=typeof checkUnlockedPrerequisites==='function'?checkUnlockedPrerequisites({notify:false}):[];askFollowupTask(t,{key:TODAY(),prevDate,unlocked});render()};const gr=typeof graphReadiness==='function'?graphReadiness(t,TODAY()):{blocked:false};if(gr.blocked&&gr.kind==='prerequisite')confirmBlockedPrerequisiteCompletion(t,gr,completeNow);else completeNow()}}
      else if(a==='drop'){const t=byId(id);if(t&&!t.meta?.delegated)removeWithUndo(id)}
      else if(a==='allToday'){overdue.filter(t=>!t.meta?.delegated&&!(typeof graphReadiness==='function'&&graphReadiness(t,TODAY()).kind==='prerequisite')).forEach(t=>{recordTaskPostponedBehavior(t,t.date,TODAY(),'rescheduled');t.date=TODAY()});save();render()}
      else if(a==='sort'){S.sort=+el.dataset.v;render()}
      else if(a==='day'){S.day=el.dataset.v;render()}
      else if(a==='mon'){S.month=el.dataset.v;render()}
      else if(a==='cat'){S.cat=el.dataset.v===''?null:el.dataset.v;render()}
      else if(a==='goTab'){const next=+el.dataset.v;if(next===7&&!S.taskMode)S.taskMode='today';if(next===2||next===3){S.day=TODAY();S.month=TODAY()}S.tab=next;render()}
      else if(a==='backup')doBackup();
      else if(a==='graphImport')document.getElementById('graph-imp').click();
      else if(a==='graphResolve')resolveGraphWait(id);
      else if(a==='restore'){const i=document.getElementById('imp');if(i)i.click()}
      else if(a==='studyAdd')openStudySheet();
      else if(a==='studyEdit')editStudySheet(id);
      else if(a==='studyDone'){const p=studyById(id),st=p&&studyStats(p);if(p&&st.target)addStudyProgress(id,st.target)}
      else if(a==='studyProgress')amountPicker(id);
      else if(a==='studyExtend'){const p=studyById(id);if(p){p.endDate=nextStudyDate(p,addDays(TODAY(),1),6);saveStudy();render();toast('مهلت مطالعه هفت جلسه تمدید شد.')}}
      else if(a==='studyDelete')removeStudyWithUndo(id);
      else if(a==='decisionStart'){
        const x=decisionCandidates(S.tab===0?advisorTaskPool():tasksInSpace(),TODAY()).find(t=>t.id===id&&decisionKey(t)===(el.dataset.key||decisionKey(t)))||byId(id);
        if(x){
          recordDecisionEvent('start',x);
          if(x.meta?.delegated&&x.meta.delegated.status==='pending'&&typeof setDelegatedStatus==='function'){
            Promise.resolve(setDelegatedStatus(x.id,'in_progress')).catch(()=>{});
          }
          toast(`«${x.title}» را شروع کردی؛ وقتی تمام شد تیک انجام را بزن.`,3500);
        }
      }
      else if(a==='decisionReject')decisionRejectPicker(id,el.dataset.key);
      else if(a==='decisionDone'){const x=decisionCandidates(S.tab===0?advisorTaskPool():tasksInSpace(),TODAY()).find(t=>t.id===id&&decisionKey(t)===(el.dataset.key||decisionKey(t)))||byId(id);if(x&&x.meta&&x.meta.advisorStudy){const p=studyById(x.meta.studyId),st=p&&studyStats(p);if(p&&st.target){S.awaitingFollowup=true;addStudyProgress(p.id,st.target);askFollowupTask(x,{key:TODAY(),studyAmount:st.target})}}else if(x)toggle(x.id,x.key||TODAY())}
      else if(a==='taskPrerequisite')openPrerequisitePicker(id);
      else if(a==='prioritizeToday')openPriorityCompareModal();
      else if(a==='addTask')openSheet();
      else if(a==='allTasks'){S.tab=7;S.taskMode='all';render()}
      else if(a==='taskMode'){S.taskMode=el.dataset.v;render()}
      else if(a==='planPreview'){S.planPreview=true;render()}
      else if(a==='planClose'){S.planPreview=false;S.tab=0;render()}
      else if(a==='planApprove'){approvePlan(list);S.planPreview=false;render();toast('برنامه امروز تأیید شد.',2800)}
      else if(a==='goTeams'){S.tab=11;if(typeof ensureTeamSync==='function')ensureTeamSync(0).catch(()=>{});render()}
      else if(a==='teamAuthMode'){S.teamAuthMode=el.dataset.v||'register';S.teamAuthError='';render()}
      else if(a==='joinPendingInvite'){
        if(typeof teamJoin==='function'&&S.pendingInvite){
          el.disabled=true;
          Promise.resolve(teamJoin(S.pendingInvite)).then(async()=>{
            S.pendingInvite='';S.invitePreview=null;
            if(typeof syncTeamData==='function')await syncTeamData().catch(()=>{});
            el.disabled=false;render();toast('به تیم پیوستی.',3000);
          }).catch(()=>{
            el.disabled=false;toast('پیوستن به تیم انجام نشد؛ کد دعوت یا اتصال را بررسی کن.',4000);
          });
        }
      }
      else if(a==='dismissPendingInvite'){S.pendingInvite='';S.invitePreview=null;render()}
      else if(a==='onboardingAddTask'){S.onboardingGuide=null;openSheet()}
      else if(a==='dismissOnboarding'){S.onboardingGuide=null;render()}
      else if(a==='teamSync'){if(typeof syncTeamData==='function'){el.disabled=true;Promise.all([syncTeamData(),typeof syncPersonalDataNow==='function'?syncPersonalDataNow():null]).then(()=>{el.disabled=false;toast('همگام‌سازی کارها و تیم انجام شد.',2500)}).catch(()=>{el.disabled=false;toast('همگام‌سازی انجام نشد؛ اتصال را بررسی کن.',3500)})}}
      else if(a==='teamPushEnable'){if(typeof syncTeamPush==='function'){el.disabled=true;Promise.resolve(syncTeamPush({requestPermission:true})).then(r=>{el.disabled=false;if(r?.ok&&typeof syncAndroidReminders==='function'&&localStorage.getItem('karnama.push-device'))syncAndroidReminders().catch(()=>{});render();toast(r?.ok?'اعلان کارهای تیمی فعال شد.':'اجازه اعلان داده نشد یا مرورگر پشتیبانی نمی‌کند.',3500)}).catch(()=>{el.disabled=false;toast('فعال‌سازی اعلان انجام نشد.',3500)})}}
      else if(a==='copyText'){copyTeamText(el.dataset.copy||'','کپی شد.')}
      else if(a==='copyInviteLink'){const code=el.dataset.copy||'';const url=(typeof location!=='undefined'&&location.origin&&location.protocol!=='file:')?`${location.origin}${location.pathname}?invite=${encodeURIComponent(code)}`:`?invite=${encodeURIComponent(code)}`;copyTeamText(url,'لینک دعوت کپی شد.')}
      else if(a==='outboxApplyReschedule'){applyOutboxReschedule(rawId,el)}
      else if(a==='outboxRejectReschedule'){resolveOutboxReschedule(rawId,'rejected',el)}
      else if(a==='outboxDismissNote'){resolveOutboxReschedule(rawId,'seen',el)}
      else if(a==='outboxDetail'){openOutboxDetailSheet(rawId)}
      else if(a==='outboxBatchDetail'){openOutboxBatchDetailSheet(rawId)}
      else if(a==='outboxInboxDetail'){openInboxDelegationSheet(rawId)}
      else if(a==='outboxTab'){setOutboxTab(el.dataset.v)}
      else if(a==='outboxToggleSearch'){S.outboxSearchOpen=!S.outboxSearchOpen;if(!S.outboxSearchOpen)S.outboxQuery='';render();if(S.outboxSearchOpen){const s=document.getElementById('outbox-search');if(s&&typeof s.focus==='function')s.focus()}}
      else if(a==='outboxOpenFilters'){openOutboxFilterSheet()}
      else if(a==='outboxClearTag'){const k=el.dataset.v;if(k==='status')S.outboxFilter='all';else if(k==='team')S.outboxTeam='';else if(k==='project')S.outboxProject='';render()}
      else if(a==='outboxMemberMenu'){openOutboxMemberMenu(rawId)}
      else if(a==='outboxNudge'){sendOutboxNudge({delegationId:rawId},el)}
      else if(a==='outboxBatchNudge'){sendOutboxNudge({batchId:rawId},el)}
      else if(a==='outboxEdit'){openOutboxEditPicker(rawId)}
      else if(a==='outboxDelete'){openOutboxDeletePicker(rawId)}
      else if(a==='outboxBatchEdit'){openOutboxBatchEditPicker(rawId)}
      else if(a==='outboxBatchDelete'){openOutboxBatchDeletePicker(rawId)}
      else if(a==='deleteTeam'){openTeamDeletePicker(el.dataset.team)}
      else if(a==='leaveTeam'){openTeamLeavePicker(el.dataset.team)}
      else if(a==='removeTeamMember'){openTeamRemoveMemberPicker(el.dataset.team,el.dataset.user,el.dataset.name)}
      else if(a==='regenInviteCode'){openTeamRegenInvitePicker(el.dataset.team)}
      else if(a==='revokeTeamDevice'){openTeamRevokeDevicePicker(el.dataset.device,el.dataset.label)}
      else if(a==='logoutAccount'){openTeamLogoutPicker()}
      else if(a==='deleteAccount'){openDeleteAccountModal()}
      else if(a==='toggleTeamLead'){
        if(typeof teamSetLead==='function'){
          const teamId=el.dataset.team,userId=el.dataset.user,nextLead=el.dataset.lead==='1';
          el.disabled=true;
          Promise.resolve(teamSetLead(teamId,userId,nextLead)).then(()=>{
            el.disabled=false;
            toast(nextLead?'سرتیم تعیین شد.':'نقش سرتیم برداشته شد.',2800);
          }).catch(()=>{
            el.disabled=false;
            toast('تغییر نقش سرتیم انجام نشد؛ اتصال را بررسی کن.',3500);
          });
        }
      }
      else if(a==='createTeamProject'){
        if(typeof teamCreateProject==='function'){
          const teamId=el.dataset.team;
          const input=v.querySelector(`[data-team-project-input="${teamId}"]`)||document.getElementById('team-project-name-'+teamId);
          const name=input?input.value.trim():'';
          if(!name){toast('نام پروژه را وارد کن.',2500);return}
          el.disabled=true;
          Promise.resolve(teamCreateProject(teamId,name)).then(()=>{
            if(input)input.value='';
            el.disabled=false;
            toast('پروژه تیمی ساخته شد.',2800);
          }).catch(()=>{
            el.disabled=false;
            toast('ساخت پروژه تیمی انجام نشد؛ دسترسی یا اتصال را بررسی کن.',3800);
          });
        }
      }
      else if(a==='deleteTeamProject'){
        if(typeof teamDeleteProject==='function'){
          const teamId=el.dataset.team,projectId=el.dataset.project;
          el.disabled=true;
          Promise.resolve(teamDeleteProject(teamId,projectId)).then(()=>{
            el.disabled=false;
            toast('پروژه تیمی حذف شد.',2800);
          }).catch(()=>{
            el.disabled=false;
            toast('حذف پروژه تیمی انجام نشد؛ دسترسی یا اتصال را بررسی کن.',3800);
          });
        }
      }
    };
  });
  bindAdvisorChat();
  bindTeamViewEvents(v);
  if(S.tab===10&&typeof bindOutboxFilterEvents==='function')bindOutboxFilterEvents(v);
  if(S.tab===12&&typeof bindDailyReportEvents==='function')bindDailyReportEvents(v);
  if(S.tab===12&&typeof ensurePersonalSync==='function')ensurePersonalSync(10000).catch(()=>{});
}

function advisorCountdownTarget(task){
  const deadline=taskContext(task)?.deadline?.value;
  const time=deadline||!task.time?null:String(task.time).trim()
    .replace(/[۰-۹٠-٩]/g,digit=>String(digit.charCodeAt(0)%16));
  const date=deadline||task.date;
  if((!deadline&&!time)||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
  const target=fromIso(date);
  if(!Number.isFinite(+target)||iso(target)!==date)return null;
  if(time){
    if(!/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(time))return null;
    const [hour,minute]=time.split(':').map(Number);
    target.setHours(hour,minute,0,0);
  }else{
    target.setHours(24,0,0,0);
  }
  return {at:+target,deadline:!!deadline};
}

function advisorCountdownText(at,deadline,now=Date.now()){
  const seconds=Math.ceil((at-now)/1000);
  if(seconds<=0)return deadline?'مهلت گذشته':'زمان انجام رسیده';
  const days=Math.floor(seconds/86400);
  const clock=[Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60]
    .map(value=>String(value).padStart(2,'0')).join(':');
  return fa(days?days+' روز · '+clock:clock);
}

function updateAdvisorCountdown(){
  const now=Date.now();
  const home=document.querySelector('[data-advisor-transition]');
  if(home&&now>=Number(home.dataset.advisorTransition)){render();return}
  const counter=document.getElementById('advisor-countdown');
  if(!counter)return;
  if(counter.dataset.upcoming==='true'&&now>=Number(counter.dataset.at)){render();return}
  counter.textContent=advisorCountdownText(+counter.dataset.at,counter.dataset.deadline==='true',now);
}

function advisorUpcomingTask(today,nowMin=decisionNowMinutes()){
  return decisionCandidates(tasksInSpace(),today,nowMin)
    .filter(task=>task.date===today&&task.time&&tmin(task)>nowMin
      &&assessNowFeasibility(task,{date:today,nowMin:tmin(task)}).status===FEASIBLE_NOW.YES)
    .sort((a,b)=>tmin(a)-tmin(b))[0]||null;
}

function advisorCountdownMarkup(target,upcoming=false){
  if(!target)return '<p>ساعت یا مهلتی ثبت نشده است.</p>';
  return `<p class="advisor-countdown"><span>${target.deadline?'تا پایان مهلت':'تا زمان انجام'}</span><bdi id="advisor-countdown" data-at="${target.at}" data-deadline="${target.deadline}" data-upcoming="${upcoming}">${advisorCountdownText(target.at,target.deadline)}</bdi></p>`;
}

function advisorMetadata(task){
  const when=task.time?`<time class="chip c-nu task-meta-chip" datetime="${esc(task.time)}">ساعت <bdi>${esc(fa(task.time))}</bdi></time>`:'';
  // A returning tab may briefly have the previous core.js in its service worker cache.
  const repeat=typeof taskRepeatChip==='function'?taskRepeatChip(task):'';
  const followup=typeof taskFollowupChip==='function'?taskFollowupChip(task):'';
  const sender=task.meta?.delegated?`<span class="chip c-inf task-meta-chip">از طرف ${esc(task.meta.delegated.fromName||'هم‌تیمی')}</span>`:'';
  const inProgress=task.meta?.delegated?.status==='in_progress'?`<span class="chip c-prog task-meta-chip">در حال انجام</span>`:'';
  const gr=typeof graphReadiness==='function'?graphReadiness(task):null;
  const blocked=gr?.blocked?`<span class="chip ${gr.chipLabel?'c-prog':'c-nu'} task-meta-chip">${esc(gr.chipLabel||gr.reason)}</span>`:'';
  return `<div class="chips advisor-meta">${catChip(task)}${when}${repeat}${followup}${sender}${inProgress}${blocked}</div>`;
}

function advisorProposalEditBtn(task){
  const label=task?.meta?.delegated?'جزئیات':'ویرایش';
  const extra=task?.meta?.advisorStudy?` data-study-id="${esc(task.meta.studyId)}"`:'';
  return `<button data-act="edit" data-id="${task.id}"${extra}>${label}</button>`;
}
function advisorProposalPrerequisiteBtn(task){
  if(!task||task.meta?.advisorStudy)return '';
  return `<button type="button" data-act="taskPrerequisite" data-id="${esc(task.id)}">پیش‌نیاز دارد</button>`;
}
function taskNoteText(t){
  const raw=typeof t?.note==='string'?t.note.trim():'';
  if(!raw||raw===String(t?.title||'').trim())return '';
  if(typeof splitTaskText==='function'){
    const parsed=splitTaskText(raw);
    if(!parsed.note&&norm(parsed.title)===norm(t.title))return '';
  }
  return raw;
}
function advisorNoteMarkup(task){
  const note=taskNoteText(task);
  return note?`<p class="advisor-proposal-note task-note-toggle" data-act="toggleNote">${esc(note)}</p>`:'';
}
function advisorWaitingCard(today,nowMin,upcoming=advisorUpcomingTask(today,nowMin)){
  const allTasks='<button class="primary" data-act="allTasks" data-id="0">دیدن کارهای ثبت‌شده</button>';
  if(upcoming){
    const target=advisorCountdownTarget({date:upcoming.date,time:upcoming.time});
    return `<div class="advisor-proposal"><span>قدم بعدی</span><h2>${esc(upcoming.title)}</h2>${advisorNoteMarkup(upcoming)}${advisorMetadata(upcoming)}${advisorCountdownMarkup(target,true)}<div>${advisorProposalEditBtn(upcoming)}${advisorProposalPrerequisiteBtn(upcoming)}<button class="primary" data-act="decisionDone" data-id="${upcoming.id}" data-key="${esc(decisionKey(upcoming))}">✓ انجام شد</button></div></div>`;
  }
  const hasTasks=tasksInSpace().some(task=>!task.done);
  const detail=hasTasks?'کارهای ثبت‌شده را در فهرست کارها ببین.':'با دکمهٔ زیر یک کار تازه اضافه کن.';
  return `<div class="advisor-proposal empty"><h2>فعلاً کاری آمادهٔ انجام نیست</h2><p>${detail}</p>${hasTasks?`<div>${allTasks}</div>`:''}</div>`;
}

function advisorScheduledAt(task){
  return advisorCountdownTarget({date:task.date,time:task.time})?.at ?? null;
}

function advisorTimePassed(task,now,today=iso(now)){
  // A task without a time is current for its entire local calendar day.
  if(task.date&&task.date<today)return true;
  const at=advisorScheduledAt(task);
  return at!==null&&at<now;
}

function advisorFollowingTasks(today, list, overdue, featured, passed=new Set()){
  const next=[...overdue,...list.filter(task=>!task.done)];
  const todayIds=new Set(next.map(task=>task.id));
  const tomorrow=addDays(today,1);
  for(const task of tasksInSpace()){
    if(!task.rep){
      if(!task.done&&task.date>today)next.push(task);
      continue;
    }
    if(todayIds.has(task.id))continue;
    let date=task.date>tomorrow?task.date:tomorrow;
    for(let offset=0;offset<62&&(!task.until||date<=task.until);offset++,date=addDays(date,1)){
      const occurrences=instOn(date,[task]).filter(item=>!item.done);
      if(occurrences.length){next.push(...occurrences);break}
    }
  }
  const featuredKey=featured&&decisionKey(featured);
  return next.filter(task=>decisionKey(task)!==featuredKey&&!passed.has(decisionKey(task)))
    .sort((a,b)=>{
      const dc=a.date.localeCompare(b.date);
      if(dc!==0)return dc;
      if(a.date===today&&typeof dailyPriorityRank==='function'){
        const ra=dailyPriorityRank(a,today),rb=dailyPriorityRank(b,today);
        if(ra!==null||rb!==null){
          if(ra!==null&&rb!==null)return ra-rb;
          return ra!==null?-1:1;
        }
      }
      return bySlot(a,b);
    });
}

function advisorFollowingList(today,list,overdue,featured,passed){
  const tasks=advisorFollowingTasks(today,list,overdue,featured,passed);
  let open=false;
  try{open=localStorage.getItem('karnama.advisor-next-tasks')==='true'}catch{}
  const featuredRanked=Boolean(featured&&!featured.time&&featured.date===today&&typeof dailyPriorityRank==='function'&&dailyPriorityRank(featured,today)!==null);
  let previousDate;
  let dayIdx=0;
  const cards=tasks.map(task=>{
    const date=task.date;
    let heading='';
    if(date!==previousDate){
      heading=`<h3>${date===today?'امروز':fa(WD[wdIndex(date)]+' '+jdate(date))}</h3>`;
      previousDate=date;
      dayIdx=(date===today&&featuredRanked)?1:0;
    }
    dayIdx++;
    const isOrdered=date===today&&typeof dailyPriorityRank==='function'&&dailyPriorityRank(task,today)!==null;
    return heading+taskCard(task,dayIdx-1,{rank:dayIdx,ordered:isOrdered});
  }).join('');
  return `<details id="advisor-next-tasks" class="advisor-next-tasks"${open?' open':''}>
    <summary>کارهای بعدی <span>${fa(tasks.length)}</span></summary>
    <div class="list">${cards||'<p class="empty">کار دیگری در این فضا ثبت نشده است.</p>'}</div>
  </details>`;
}

function advisorLateTasks(tasks,now=Date.now()){
  const today=iso(now);
  return tasks.filter(task=>advisorTimePassed(task,now,today)&&!(typeof graphReadiness==='function'&&graphReadiness(task,today).kind==='prerequisite'))
    .map(task=>{
      const at=advisorScheduledAt(task);
      const hour=at===null?null:new Date(at).getHours();
      // Respect the displayed morning/afternoon/night slot without assigning a clock time.
      const slot=hour===null?([0,1,2].includes(task.s)?task.s:3):hour<12?0:hour<18?1:2;
      return {task,at,slot};
    })
    .sort((a,b)=>a.task.date.localeCompare(b.task.date)||a.slot-b.slot
      ||(a.at??Infinity)-(b.at??Infinity)||a.task.p-b.task.p)
    .map(item=>item.task);
}

function advisorLateList(tasks){
  if(!tasks.length)return '';
  let previousDate;
  const cards=tasks.map((task,index)=>{
    const date=task.date;
    let heading='';
    if(date!==previousDate){
      const day=fromIso(date);
      const label=Number.isFinite(+day)&&iso(day)===date?fa(WD[wdIndex(date)]+' '+jdate(date)):'تاریخ نامشخص';
      heading=`<h4 class="advisor-past-day">${label}</h4>`;
      previousDate=date;
    }
    return heading+taskCard(task,index,{rank:index+1,ordered:false});
  }).join('');
  return `<section class="advisor-late-tasks"><h3>کارهای قبلی</h3><div class="list">${cards}</div></section>`;
}

function advisorHome(overdue,list,doneN,today){
  const now=Date.now();
  const x=chooseAdvisorTask(today,now);
  const active=[...overdue,...list.filter(task=>!task.done)];
  const late=advisorLateTasks(active,now);
  const passed=new Set(late.map(decisionKey));
  const lateList=advisorLateList(late);
  const midnight=fromIso(today).setHours(24,0,0,0);
  const nextTransition=Math.min(midnight,...active.map(advisorScheduledAt)
    .filter(at=>at!==null&&at>=now).map(at=>at+1));
  const transition=` data-advisor-transition="${nextTransition}"`;
  if(x)recordSuggestedBehavior(x.task,x);
  const target=x&&advisorCountdownTarget(x.task);
  const countdown=advisorCountdownMarkup(target);
  const upcoming=x?null:advisorUpcomingTask(today);
  const featuredRank=(x&&!x.task.time&&x.task.date===today&&typeof dailyPriorityRank==='function')?dailyPriorityRank(x.task,today):null;
  const proposalLabel=featuredRank!==null?`پیشنهاد الآن · ۰۱`:'پیشنهاد الآن';
  const proposal=x?`<div class="advisor-proposal"><span>${proposalLabel}</span><h2>${esc(x.task.title)}</h2>${advisorNoteMarkup(x.task)}${advisorMetadata(x.task)}${countdown}<div>${advisorProposalEditBtn(x.task)}${advisorProposalPrerequisiteBtn(x.task)}<button class="primary" data-act="decisionDone" data-id="${x.task.id}" data-key="${esc(decisionKey(x.task))}">✓ انجام شد</button></div></div>`:advisorWaitingCard(today,undefined,upcoming);
  const guide=S.onboardingGuide?`<div class="team-card team-welcome-card onboarding-guide"><div class="team-welcome-kicker">خوش آمدی${S.onboardingGuide.teamName?' به تیم «'+esc(teamTitleName(S.onboardingGuide.teamName))+'»':''}</div><p class="team-note">حسابت آماده شد و عضو تیم شدی. از همین صفحه می‌توانی اولین کارت را برای خودت یا اعضای تیم ثبت کنی.</p><div class="team-invite-confirm-actions"><button type="button" class="team-primary" data-act="onboardingAddTask" data-id="0">ثبت اولین کار</button><button type="button" class="b-nu" data-act="dismissOnboarding" data-id="0">متوجه شدم</button></div></div>`:'';
  const duelEligibleCount=priorityComparePool(today).tasks.length;
  const prioritizeBtn=duelEligibleCount>=2?`<button type="button" class="advisor-prioritize-btn" data-act="prioritizeToday" data-id="0">⇄ اولویت‌بندی کارهای امروز (${fa(duelEligibleCount)} کار بدون ساعت)</button>`:'';
  return `<section class="coach-home"${transition}><div class="coach-orb"><svg viewBox="0 0 117 117" aria-hidden="true"><circle cx="25.8" cy="22.8" r="15.8"/><path d="M54 0L82 0L81.5 14L79.5 24L76.5 33L72.5 41L63 54L76 46.5L87 42.5L97 40.5L117 40L117 69L108 68.5L106.5 68L93 70.5L84 74.5L81 76.5L78 79.5L76 80.5L70.5 87L66.5 94L63.5 103L63 117L34 117L34.5 104L35.5 98L38.5 87L40.5 82L41.5 81L45.5 73L53 63L50 64.5L46 67.5L40 70.5L29 74.5L18 76.5L0 77L0 48L19 47.5L26 45.5L32 42.5L38 38.5L42.5 34L43.5 32L45.5 30L50.5 21L52.5 14Z"/><circle cx="91.2" cy="94.2" r="15.8"/></svg></div><h2 class="coach-question">قدم بعدی امروز</h2><p class="coach-date">${fa(WD[wdIndex(today)]+' '+jdate(today))}</p>${guide}${lateList}${proposal}${prioritizeBtn}${advisorFollowingList(today,list,overdue,x?.task||upcoming,passed)}<button class="home-add-task" data-act="addTask" data-id="0"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>افزودن کار</span></button></section>`;
}

function tasksView(overdue,list,doneN,today){
  const modes=[['today','امروز'],['tomorrow','فردا'],['dates','تاریخ‌ها'],['done','انجام‌شده'],['all','همه']];
  let h=calModeBar(7)+`<div class="tasks-head"><div><span>مدیریت</span><h2>همه کارها</h2></div><button data-act="backup" data-id="0">پشتیبان</button></div><div class="task-modes">${modes.map(x=>`<button class="${S.taskMode===x[0]?'on':''}" data-act="taskMode" data-v="${x[0]}" data-id="0">${x[1]}</button>`).join('')}</div>`;
  if(S.taskMode==='tomorrow')return h+tomorrowView();
  if(S.taskMode==='dates')return h+monthView(true);
  if(S.taskMode==='all'){
    const tasks=tasksInSpace().sort((a,b)=>Number(a.done)-Number(b.done)||a.date.localeCompare(b.date)||bySlot(a,b));
    return h+`<div class="list">${tasks.length?tasks.map((task,index)=>`<div class="tasks-overdue-note">${fa(jdate(task.date))}</div>${taskCard(task,index,{rank:index+1,ordered:false})}`).join(''):'<div class="empty">هنوز کاری در این فضا ثبت نشده است.</div>'}</div>`;
  }
  if(S.taskMode==='done'){
    const done=tasksInSpace().filter(t=>!t.rep&&t.done).sort((a,b)=>b.date.localeCompare(a.date));
    return h+`<div class="list">${done.length?done.map((t,i)=>taskCard(Object.assign({},t,{done:true,key:t.date}),i,{rank:i+1,ordered:false})).join(''):'<div class="empty">هنوز کار انجام‌شده‌ای برای نمایش نیست.</div>'}</div>`;
  }
  const sortToday=(a,b)=>{
    if(typeof dailyPriorityRank==='function'){
      const ra=dailyPriorityRank(a,today),rb=dailyPriorityRank(b,today);
      if(ra!==null||rb!==null){
        if(ra!==null&&rb!==null)return ra-rb;
        return ra!==null?-1:1;
      }
    }
    return bySlot(a,b);
  };
  const sorted=[...list].sort(sortToday);if(overdue.length)h+=`<div class="tasks-overdue-note">${fa(overdue.length)} کار عقب‌افتاده هم پایین فهرست امروز دیده می‌شود.</div>`;
  const combined=[...sorted,...overdue.filter(t=>!sorted.some(x=>x.id===t.id))];
  return h+`<div class="list">${combined.length?combined.map((t,i)=>taskCard(t,i,{rank:i+1,ordered:!t.done&&typeof dailyPriorityRank==='function'&&dailyPriorityRank(t,today)!==null})).join(''):'<div class="empty">امروز کاری ثبت نشده.</div>'}</div>`;
}

function todayView(overdue,list,doneN,today){
  let h=decisionPanel(today);
  const visibleOverdue=overdue.filter(t=>!(typeof graphReadiness==='function'&&graphReadiness(t,today).kind==='prerequisite'));
  if(visibleOverdue.length){
    const hasOwnOverdue=visibleOverdue.some(t=>!t.meta?.delegated);
    h+=`<div class="overdue"><div class="ov-head"><div><div class="ov-title">${fa(visibleOverdue.length)} کار از روزهای قبل مانده</div>
      <div class="ov-note">${hasOwnOverdue?'اشکالی ندارد — تصمیم بگیر: امروز، فردا، یا بی‌خیالش.':'برای کارهای ارجاع‌شده می‌توانی انجام را ثبت کنی یا پیشنهاد تغییر زمان بدهی.'}</div></div>
      ${hasOwnOverdue?'<button class="ov-all" data-act="allToday" data-id="0">همه به امروز</button>':''}</div>`;
    visibleOverdue.forEach(t=>{
      const late=diffDays(today,t.date);
      const isDel=Boolean(t.meta?.delegated);
      h+=`<div class="ov-item"><div class="ov-row"><span class="dot" style="background:${col(CATS[t.c].h)}"></span>
        <span class="ov-name" data-act="edit" data-id="${t.id}">${esc(t.title)}</span><span class="ov-late">${fa(late)} روز عقب</span></div>`;
      if(!isDel&&((t.moved||0)>=3||late>=3))h+=`<div class="ov-nudge">سه بار جابه‌جا شده. یا به دو کار کوچک‌تر بشکنش، یا رهایش کن.</div>`;
      h+=isDel
        ? `<div class="ov-acts">
            <button class="b-gold" data-act="delegatedReschedule" data-id="${t.id}">پیشنهاد تغییر زمان</button>
            <button class="b-nu" data-act="done" data-id="${t.id}">انجام شد</button></div></div>`
        : `<div class="ov-acts">
            <button class="b-gold" data-act="today" data-id="${t.id}">امروز</button>
            <button class="b-nu" data-act="tomorrow" data-id="${t.id}">فردا</button>
            <button class="b-nu" data-act="done" data-id="${t.id}">انجام شد</button>
            <button class="b-drop" data-act="drop" data-id="${t.id}">بی‌خیال</button></div></div>`;
    });
    h+='</div>';
  }
  const pct=list.length?Math.round(doneN/list.length*100):0;
  const msg=pct===100&&list.length?'همه رو زدی. عالی بود.':pct>=50?'نصف راه رو رفتی، ادامه بده':'با یک کار کوچک شروع کن';
  h+=`<div class="prog"><div class="prog-top"><span class="prog-msg">${msg}</span><span class="prog-pct">${fa(pct)}٪</span></div>
      <div class="track"><div class="fill" style="width:${pct}%"></div></div></div>`;
  const notes=['','صبح، بعدازظهر و شب — و در هر بازه، مهم‌ترین کار بالاتر','کارهای هم‌دسته پشت سر هم، تا یک‌جا تمامشان کنی'];
  h+=`<div><div class="seg">${['به ترتیب اولویت','به ترتیب زمان','بر اساس دسته'].map((s,i)=>
      `<button class="${S.sort===i?'on':''}" data-act="sort" data-v="${i}" data-id="0">${s}</button>`).join('')}</div>
      ${notes[S.sort]?`<div class="seg-note">${notes[S.sort]}</div>`:''}</div>`;

  const cmp=[(a,b)=>(a.done-b.done)||(a.p-b.p)||(a.s-b.s),
             bySlot,
             (a,b)=>(a.done-b.done)||(a.c-b.c)||(a.s-b.s)||(a.p-b.p)][S.sort];
  const sorted=[...list].sort(cmp);
  const gk=t=>S.sort===1?SLOTS[t.s]:S.sort===2?taskDomainLabel(t):'';
  const gc={};sorted.forEach(t=>{gc[gk(t)]=(gc[gk(t)]||0)+1});
  let lh='';
  sorted.forEach((t,i)=>{
    if(S.sort!==0&&(i===0||gk(sorted[i-1])!==gk(t)))
      lh+=`<div class="ghead"><b>${gk(t)}</b><i></i><span>${fa(gc[gk(t)])} کار</span></div>`;
    lh+=taskCard(t,i);
  });
  h+=`<div class="list">${lh||'<div class="empty">امروز کاری ثبت نشده. با دکمه‌ی + شروع کن.</div>'}</div>`;
  h+=studyToday(today);
  return h;
}

function decisionPanel(today,x=chooseNextTask(tasksInSpace(),today),advisor=false){
  if(!x)return `<section class="decision-card empty-decision ${advisor?'advisor-decision':''}"><div class="decision-kicker"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a7 7 0 0 0-4 12.7V18h8v-2.3A7 7 0 0 0 12 3m-3 18h6"/></svg><span>الان چیکار کنم؟</span></div><p>فعلاً کار مشخصی ندارم که با اطمینان پیشنهاد بدهم.</p></section>`;
  const t=x.task,key=decisionKey(t),when=t.time?` · ${fa(t.time)}`:'';
  recordSuggestedBehavior(t,x);
  const noteText=taskNoteText(t);
  const noteHtml=noteText?`<p class="decision-note task-note-toggle" data-act="toggleNote">${esc(noteText)}</p>`:'';
  return `<section class="decision-card ${advisor?'advisor-decision':''}"><div class="decision-kicker"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a7 7 0 0 0-4 12.7V18h8v-2.3A7 7 0 0 0 12 3m-3 18h6"/></svg><span>${advisor?'پیشنهاد من برای الآن':'الان چیکار کنم؟'}</span></div>
    <div class="decision-label">${advisor?'به نظرم الآن بهتره روی این تمرکز کنی':'پیشنهاد chika'}</div><h2>${esc(t.title)}</h2>
    <div class="decision-meta"><span>${taskDomainLabel(t)}${when}</span>${x.duration?`<span>${fa(x.duration)} دقیقه</span>`:''}</div>
    ${noteHtml}
    <p class="decision-reason">${esc(x.reason)}</p>
    <div class="decision-actions">${advisorProposalEditBtn(t).replace('<button ','<button class="decision-later" ')}<button class="decision-start" data-act="decisionStart" data-id="${t.id}" data-key="${esc(key)}">شروع می‌کنم</button></div>
    ${advisor?`<button class="decision-done" data-act="decisionDone" data-id="${t.id}" data-key="${esc(key)}">این کار را انجام دادم</button>`:''}
    ${x.secondaryWarning?`<div class="decision-secondary"><b>برای بعد یادت باشد:</b> «${esc(x.secondaryWarning.task.title)}» مهم است، اما الآن ${esc(x.secondaryWarning.reason)}</div>`:''}
  </section>`;
}

function postponeSuggestedTask(t,date,time){
  let base=byId(t.id);if(!base&&t.meta&&t.meta.advisorStudy){base=Object.assign({},t,{id:Date.now(),date,time,done:false,meta:Object.assign({},t.meta)});S.tasks.push(base)}if(!base)return null;
  if(base.rep){base.skippedOn=base.skippedOn||{};base.skippedOn[t.key||TODAY()]=1;const copy=Object.assign({},base,{id:Date.now(),rep:null,every:null,until:null,done:false,date,time,meta:Object.assign({},base.meta||{},{postponedFrom:decisionKey(t)})});delete copy.doneOn;delete copy.skippedOn;S.tasks.push(copy);base=copy}
  else{recordTaskPostponedBehavior(base,base.date,date);base.date=date;base.time=time}
  base.date=date;base.time=time;base.s=time?slotOfTime(time):base.s;base.rem=true;base.meta=Object.assign({},base.meta||{},{reminderAt:date+(time?'T'+time: 'T09:00'),reminderShown:false});save();return base;
}
function decisionRejectPicker(id,key){
  const t=decisionCandidates(S.tab===0?advisorTaskPool():tasksInSpace(),TODAY()).find(x=>x.id===id&&decisionKey(x)===key)||byId(id);if(!t)return;
  if(t.meta?.delegated){delegatedReschedulePicker(t);return}
  pk._onDismiss=null;pk.classList.remove('cat-mode');pkbx.classList.remove('cat-mode','memory-box');
  const finish=()=>{pk.classList.remove('show');save();render()};
  let deferDate=addDays(TODAY(),1),deferTime='09:00';
  const schedule=(anchor=deferDate)=>{
    const parts=jparts(anchor),first=addDays(anchor,1-parts.d),last=endOfJMonth(anchor),selectedLabel=fa(WD[wdIndex(deferDate)]+' '+jdate(deferDate));
    let calendar='<div class="mgrid">'+WDS.map(w=>'<div class="mwd">'+w+'</div>').join('');
    for(let i=0;i<wdIndex(first);i++)calendar+='<div class="mcell blank"></div>';
    for(let day=first;day<=last;day=addDays(day,1))calendar+=`<button class="mcell ${day===deferDate?'on':''}" data-defer-day="${day}" aria-label="${fa(WD[wdIndex(day)]+' '+jdate(day))}" ${day<TODAY()?'disabled':''}>${fa(jparts(day).d)}</button>`;
    calendar+='</div>';
    pkbx.innerHTML=`<h4>چه زمانی دوباره یادآوری کنم؟</h4><div class="defer-calendar"><p class="defer-selected">${selectedLabel}</p><div class="date-quick"><button data-defer-day="${TODAY()}">امروز</button><button data-defer-day="${addDays(TODAY(),1)}">فردا</button></div><div class="mhead"><button class="mnav" data-defer-month="${addDays(first,-1)}" aria-label="ماه قبل">›</button><b>${JM[parts.m-1]}</b><button class="mnav" data-defer-month="${addDays(last,1)}" aria-label="ماه بعد">‹</button></div>${calendar}</div><div class="time-exact defer-footer"><label>ساعت دقیق<input id="defer-time" type="time" step="60" value="${deferTime}"></label><button class="b-gold" id="defer-save">ثبت زمان یادآوری</button></div>`;
    pkbx.querySelector('#defer-time').onchange=e=>{deferTime=e.target.value};
    pkbx.querySelectorAll('[data-defer-day]').forEach(b=>b.onclick=()=>{deferDate=b.dataset.deferDay;schedule(deferDate)});
    pkbx.querySelectorAll('[data-defer-month]').forEach(b=>b.onclick=()=>schedule(b.dataset.deferMonth));
    pkbx.querySelector('#defer-save').onclick=()=>{const date=deferDate,time=pkbx.querySelector('#defer-time').value;if(!date||!time||new Date(date+'T'+time)<=new Date()){toast('یک زمان آینده انتخاب کن.',3000);return}recordDecisionEvent('reject',t,{code:'no-time',date,time});postponeSuggestedTask(t,date,time);finish();toast('یادآوری برای '+selectedLabel+' ساعت '+fa(time)+' ثبت شد.',4000)};
  };
  const prerequisite=()=>{
    pkbx.innerHTML='<h4>اول چه کاری باید انجام شود؟</h4><div class="decision-custom"><label for="prerequisite-text">پیش‌نیاز را طبیعی توضیح بده</label><textarea id="prerequisite-text" placeholder="مثلاً اول باید فایل‌ها را از مرتضی بگیرم"></textarea><button id="prerequisite-save">ساخت پیش‌نیاز و تغییر پیشنهاد</button></div>';
    pkbx.querySelector('#prerequisite-save').onclick=()=>{const text=pkbx.querySelector('#prerequisite-text').value.trim();if(text.length<3){toast('پیش‌نیاز را بنویس.',2500);return}const base=byId(t.id);if(!base){toast('پیش‌نیاز برای کارهای عادی قابل ثبت است.',3000);return}const parsed=classify(text),title=titleFrom(text.replace(/^اول\s+(?:باید\s+)?/,''));const add=(project,teamProject)=>{let task=tasksInSpace().find(x=>!x.done&&x.id!==base.id&&taskProject(x)===(project||'')&&norm(x.title)===norm(title));if(!task){task={id:Date.now(),title,note:text,c:parsed.c===11?12:parsed.c,p:0,s:parsed.s,date:TODAY(),time:parsed.time,done:false,rep:null,meta:{...parsed.meta,domain:S.space}};if(task.meta.context)task.meta.context.prerequisite=null;if(project)task.meta.project=project;else if(teamProject)task.meta.teamProject=teamProject;S.tasks.push(task)}setExplicitTaskPriority(task,'پیش‌نیاز کار «'+base.title+'»');base.meta=Object.assign({},base.meta||{},{prerequisiteTaskId:task.id});recordDecisionEvent('reject',t,{code:'blocked',text,prerequisiteTaskId:task.id});finish();toast('پیش‌نیاز ساخته شد؛ کار اصلی تا انجام آن کنار گذاشته شد.',4000)};if(S.space==='work')pickWorkProject(taskProject(base),add);else add()};
  };
  pkbx.innerHTML='<h4>چرا الآن نمی‌تونی؟</h4><button class="op" id="reject-time">زمان دیگری انجام می‌دهم</button><button class="op" id="reject-prerequisite">اول یک کار دیگر لازم است</button><button class="op" id="reject-energy">انرژی ندارم؛ فردا</button>';
  pkbx.querySelector('#reject-time').onclick=()=>schedule();pkbx.querySelector('#reject-prerequisite').onclick=prerequisite;
  pkbx.querySelector('#reject-energy').onclick=()=>{recordDecisionEvent('reject',t,{code:'no-energy'});postponeSuggestedTask(t,addDays(TODAY(),1),'09:00');finish();toast('برای فردا ساعت ۹ گذاشتم.',3000)};
  pk.classList.add('show');
}
function checkTaskReminders(){
  const now=new Date();for(const task of tasksInSpace()){const meta=task.meta||{};if(!task.done&&!graphReadiness(task).blocked&&meta.reminderAt&&!meta.reminderShown&&new Date(meta.reminderAt)<=now){meta.reminderShown=true;save();toast('وقت انجام «'+task.title+'» رسیده است.',7000);if(window.Notification&&Notification.permission==='granted')navigator.serviceWorker.ready.then(r=>r.showNotification('chika',{body:task.title,tag:'task-'+task.id})).catch(()=>{});render();break}}
}
setInterval(updateAdvisorCountdown,1000);setInterval(checkTaskReminders,30000);setTimeout(checkTaskReminders,1500);
function advisorNextText(){const n=chooseAdvisorTask();return n?`پیشنهاد بعدی من «${n.task.title}» است؛ ${n.reason}.`:'فعلاً کار مشخص دیگری ندارم که با اطمینان پیشنهاد بدهم.'}
function advisorTaskReference(text,current){
  const n=norm(text),active=tasksInSpace().filter(t=>!t.done);if(/(?:این|همین|این یکی|همین یکی)s*(?:کار)?/.test(n)&&current)return current;
  const ignored=new Set(['نه','ولی','اما','به','نظرم','فکر','میکنم','می‌کنم','کار','اون','آن','این','خیلی','واقعا','واقعاً','مهم','مهمتره','مهم‌تره','اولویت','بالاتره','بالاتر','بیشتره','بیشتر','چون','رو','را']);
  const words=n.replace(/[؟?،,.؛:!]/g,' ').split(/\s+/).map(x=>x.replace(/‌/g,'')).filter(x=>x.length>1&&!ignored.has(x));
  let best=null,bestScore=0;for(const task of active){const hay=norm(`${task.title} ${task.note||''}`).replace(/‌/g,''),score=words.reduce((s,w)=>s+(hay.includes(w)?Math.max(2,w.length):0),0)+(words.length&&hay.includes(words.join(' '))?12:0);if(score>bestScore){best=task;bestScore=score}}
  return bestScore>=3?best:null;
}
const DELEGATED_PRIORITY_READONLY='این کار از طرف هم‌تیمی ثبت شده و اولویتش قابل تغییر نیست.';
function setExplicitTaskPriority(task,text,level='high'){
  if(!task||task.meta?.delegated)return false;
  task.p=level==='high'?0:2;task.meta=task.meta&&typeof task.meta==='object'?task.meta:{};task.meta.importance=level;task.meta.importanceReason=text;task.meta.explicitPriority={level,at:new Date().toISOString(),evidence:text,source:'explicit-chat'};
  const context=Object.assign({version:1},taskContext(task)||extractTaskContext(task.note||task.title,{date:task.date}));context.importance=contextFact(level==='high'?'important':'low',text,'explicit-chat',1);task.meta.context=updateContextUnknown(context);save();
  return true;
}
function advisorPriorityReply(target){
  if(target?.meta?.delegated)return DELEGATED_PRIORITY_READONLY;
  const next=chooseAdvisorTask(),state=assessNowFeasibility(target,{date:TODAY()});if(next&&next.task.id===target.id)return `«${target.title}» را با اولویت بالاتر ثبت کردم و حالا پیشنهاد اصلی من همین کار است.`;if(state.status!=='available')return `اولویت «${target.title}» را بالاتر ثبت کردم؛ اما الآن پیشنهاد اصلی‌اش نکردم، چون ${state.reason}. ${advisorNextText()}`;return `اولویت «${target.title}» را بالاتر ثبت کردم. ${advisorNextText()}`
}
function advisorTaskIntent(text){
  const t=norm(text).trim();if(!t)return false;
  if(/[؟?]$/.test(t)||/^(چرا|چطور|چجوری|چی|چه |آیا|میشه|می‌شه|میتونی|می‌تونی|به نظرت|راهنمایی)/.test(t))return false;
  if(/^(سلام|خوبی|مرسی|ممنون|باشه|اوکی|نه|بله|آره)$/.test(t))return false;
  if(/چرا این|سبک.?تر|الان نمی.?تونم|بذار.*فردا|مهم نیست|انجامش دادم|انجام شد|تموم شد|چه کار/.test(t))return false;
  const action=/(?:باید|یادم بنداز|یادآوری|قرار دارم|جلسه دارم|وقت دارم|می.?خوام).+|(?:کنم|بکنم|بدم|بدهم|بگیرم|برم|بیام|بخرم|بخونم|بخوانم|ببینم|بنویسم|بفرستم|پرداخت کنم|تماس بگیرم|زنگ بزنم|رزرو کنم|تحویل بدم|تمام کنم)(?:\s|$)/;
  const schedule=/(امروز|فردا|پس.?فردا|امشب|صبح|ظهر|عصر|شب|شنبه|یک.?شنبه|دوشنبه|سه.?شنبه|چهار.?شنبه|پنج.?شنبه|جمعه|ساعت\s*[\d۰-۹]+)/;
  return action.test(t)||(schedule.test(t)&&/(جلسه|قرار|کلاس|دکتر|خرید|تماس|تحویل|ارسال|پرداخت|قبض|کتاب|مطالعه)/.test(t));
}
const storageError='ذخیره انجام نشد. فضای ذخیره‌سازی مرورگر را بررسی کن و دوباره تلاش کن.';
function persistTask(task,editing=false){
  const tasks=editing?S.tasks.map(old=>old.id===task.id?task:old):[...S.tasks,task];
  if(!save(tasks)){toast(storageError,4500);return false}
  S.tasks=tasks;
  return true;
}
function addTaskFromAdvisor(text,project,teamProject){
  const g=Object.assign({titleManual:false},classify(text)),title=titleFrom(text)||text.trim();if(g.c===11&&!/(ایده|فکر|شاید|یادداشت)/.test(text))g.c=12;
  const task={id:Date.now(),title,note:text.trim(),c:g.c,p:g.p,s:g.s,date:g.date,done:false,rep:g.rep||null,every:g.rep===REP_H?(g.every||8):null,until:g.rep?(g.until||null):null,time:g.time||null,rem:g.p===0,meta:{...g.meta,domain:S.space}};
  if(project)task.meta.project=project;
  else if(teamProject)task.meta.teamProject=teamProject;
  if(duplicateOf(task))return {duplicate:true,task};

  const question=detectImportantAmbiguity(task),entry=question?registerClarificationQuestion(task,question):null;
  if(!persistTask(task))return null;
  return {task,question,entry};
}
function setChatPrerequisite(t,text){
  const base=byId(t.id);if(!base)return;const m=text.match(/(?:بدون|اول\s+باید)\s+(.+?)(?:\s+(?:نمی|نمیشه|نمی‌شه|انجام|باشه|بشه)|$)/),value=(m&&m[1]||text).trim();
  base.meta=base.meta&&typeof base.meta==='object'?base.meta:{};const context=Object.assign({version:1},taskContext(base)||extractTaskContext(base.note||base.title,{date:base.date}));context.prerequisite=contextFact(value,text,'explicit-chat',1);base.meta.context=updateContextUnknown(context);save();
}
function handleAdvisorMessage(raw){
  const text=raw.trim();if(!text)return;advisorSay('user',text);
  const before=chooseAdvisorTask(),current=before&&before.task&&byId(before.task.id);
  if(S.advisorPending&&S.advisorPending.kind==='priority-target'){
    const target=advisorTaskReference(text,current);S.advisorPending=null;if(target){if(target.meta?.delegated)advisorSay('assistant',DELEGATED_PRIORITY_READONLY);else{setExplicitTaskPriority(target,text);advisorSay('assistant',advisorPriorityReply(target))}}else advisorSay('assistant','هنوز نتوانستم کار موردنظرت را پیدا کنم؛ اسمش را دقیق‌تر بگو یا از بخش «کارها» انتخابش کن.');render();return
  }
  if(/(?:مهم.?تر|اولویت\s*(?:بالاتر|بیشتر)|بالاترین\s*اولویت)/.test(text)){
    const target=advisorTaskReference(text,current);if(target){if(target.meta?.delegated)advisorSay('assistant',DELEGATED_PRIORITY_READONLY);else{setExplicitTaskPriority(target,text);advisorSay('assistant',advisorPriorityReply(target))}}else{S.advisorPending={kind:'priority-target'};const names=tasksInSpace().filter(z=>!z.done&&!z.meta?.delegated).slice(0,3).map(z=>`«${z.title}»`).join('، ');advisorSay('assistant',`کدام کار را می‌گویی؟ اسمش را بگو${names?'؛ مثلاً '+names:''}.`)}render();return
  }
  if(/(?:این|همین).*(?:مهم نیست|کم.?اهمیت)|(?:مهم نیست|کم.?اهمیت).*(?:این|همین)/.test(text)&&current){if(current.meta?.delegated){advisorSay('assistant',DELEGATED_PRIORITY_READONLY);render();return}setExplicitTaskPriority(current,text,'low');advisorSay('assistant',`اهمیت «${current.title}» را پایین‌تر ثبت کردم. ${advisorNextText()}`);render();return}
  if(advisorTaskIntent(text)){
    const add=(project,teamProject)=>{
    const made=addTaskFromAdvisor(text,project,teamProject);if(!made)return;
    if(made.duplicate)advisorSay('assistant',`«${made.task.title}» از قبل در کارهایت هست.`);else{const t=made.task,when=t.date===TODAY()?'امروز':t.date===addDays(TODAY(),1)?'فردا':fa(jdate(t.date));advisorSay('assistant',`فهمیدم که این یک کار است؛ «${t.title}» را برای ${when}${t.time?' ساعت '+fa(t.time):''} در «${taskDomainLabel(t)}» ثبت کردم.`)}render();
    };
    if(S.space==='work')pickWorkProject('',add);else add();
    return
  }
  const x=chooseAdvisorTask(),t=x&&x.task,base=t&&byId(t.id);if(!t){advisorSay('assistant','فعلاً پیشنهادی ندارم؛ اگر کاری در ذهنت هست طبیعی بنویس تا ثبتش کنم.');render();return}
  S.advisorContext={taskId:t.id,taskKey:decisionKey(t),at:new Date().toISOString()};
  if(/^(سلام|سلام خوبی|خوبی|چه خبر)/.test(norm(text))){advisorSay('assistant',`سلام. حواسم به کارهایت هست؛ الآن پیشنهادم «${t.title}» است. می‌خواهی دلیلش را بگویم یا گزینه دیگری پیدا کنم؟`);render();return}
  if(/^(مرسی|ممنون|دمت گرم|باشه ممنون)/.test(norm(text))){advisorSay('assistant','خواهش می‌کنم. هر تغییری در شرایطت پیش آمد همین‌جا بگو تا پیشنهاد را دوباره تنظیم کنم.');render();return}
  if(/^(نه|نه این نه|این نه|یکی دیگه|یه چیز دیگه|پس چی)/.test(norm(text))){recordDecisionEvent('reject',t,{code:'conversation-skip',text});advisorSay('assistant',`باشه، این گزینه را فعلاً کنار گذاشتم. ${advisorNextText()}`);render();return}
  if(/کارهای امروز|کارای امروز/.test(text)){const items=spaceInstancesOn(TODAY()).filter(z=>!z.done).slice(0,5);advisorSay('assistant',items.length?`امروز ${fa(items.length)} کار اولت این‌هاست: ${items.map(z=>`«${z.title}»`).join('، ')}${spaceInstancesOn(TODAY()).filter(z=>!z.done).length>5?' و چند کار دیگر.':'.'}`:'برای امروز کار انجام‌نشده‌ای نداری.');render();return}
  if(/کارهای فردا|کارای فردا|فردا چی دارم/.test(text)){const items=spaceInstancesOn(addDays(TODAY(),1)).filter(z=>!z.done).slice(0,5);advisorSay('assistant',items.length?`برای فردا این‌ها را داری: ${items.map(z=>`«${z.title}»`).join('، ')}.`:'برای فردا هنوز کاری ثبت نکرده‌ای.');render();return}
  if(/الان چیکار|چه کار.*انجام/.test(text)){advisorSay('assistant',`پیشنهاد من «${t.title}» است؛ ${x.reason}.`);render();return}
  if(t.meta&&t.meta.advisorStudy){
    if(/چرا|دلیل/.test(text))advisorSay('assistant',`دلیل پیشنهادم اینه که ${x.reason}.`);
    else if(/انجامش دادم|انجام شد|خوندم|خواندم/.test(text)){const p=studyById(t.meta.studyId),st=p&&studyStats(p);if(p&&st.target)addStudyProgress(p.id,st.target);advisorSay('assistant',`مطالعه امروز ثبت شد. ${advisorNextText()}`)}
    else if(/سبک|حوصله|انرژی|نمی.?تونم/.test(text)){recordDecisionEvent('reject',t,{code:'no-energy',text});advisorSay('assistant',advisorNextText())}
    else advisorSay('assistant','درباره این پیشنهاد می‌توانی دلیلش را بپرسی، بگویی امروز مطالعه کردی یا یک گزینه سبک‌تر بخواهی.');
    render();return
  }
  if(!base){advisorSay('assistant','این پیشنهاد از برنامه مطالعه آمده و ویرایشش از بخش «مطالعه» انجام می‌شود.');render();return}
  if(/چرا|دلیل/.test(text)){advisorSay('assistant',`دلیل پیشنهادم اینه که ${x.reason}.`);render();return}
  if(base.meta?.delegated){
    if(/(?:انجامش دادم|انجام شد|تموم شد|تمام شد)/.test(text)){toggle(t.id,TODAY());advisorSay('assistant','انجام کار ارجاع‌شده ثبت شد.');render();return}
    advisorSay('assistant','این کار توسط هم‌تیمی ارجاع شده و فقط از طریق ثبت انجام یا پیشنهاد تغییر زمان قابل مدیریت است.');render();return;
  }
  if(/بدون\s+.+(?:نمی|نمیشه|نمی‌شه)|اول\s+باید/.test(text)){
    setChatPrerequisite(t,text);recordDecisionEvent('reject',t,{code:'blocked',text});advisorSay('assistant',`این مانع را برای همین کار ثبت کردم. ${advisorNextText()}`);render();return
  }
  if(/(?:بذار|بزار|منتقل).*(?:فردا)|فردا.*(?:انجام|بذار|بزار)/.test(text)){
    const from=base.date,to=addDays(TODAY(),1);recordTaskPostponedBehavior(base,from,to);base.date=to;base.moved=(base.moved||0)+1;save();advisorSay('assistant',`«${base.title}» را برای فردا گذاشتم. ${advisorNextText()}`);render();return
  }
  if(/سبک|آسون|آسان|کوتاه/.test(text)){
    recordDecisionEvent('reject',t,{code:'lighter',text});advisorSay('assistant',advisorNextText());render();return
  }
  if(/حوصله|انرژی|خسته/.test(text)){
    recordDecisionEvent('reject',t,{code:'no-energy',text});advisorSay('assistant',`متوجه شدم. ${advisorNextText()}`);render();return
  }
  if(/(?:انجامش دادم|انجام شد|تموم شد|تمام شد)/.test(text)){
    if(base.rep){base.doneOn=base.doneOn||{};base.doneOn[t.key||TODAY()]=1}else base.done=true;recordTaskCompletedBehavior(base,t.key||TODAY());save();advisorSay('assistant',`ثبت شد. ${advisorNextText()}`);render();return
  }
  const moreImportant=text.match(/(?:پروژه|کار)?\s*([آ-ی‌]{2,}(?:\s+[آ-ی‌]{2,}){0,2})\s+مهم.?تر/);
  if(moreImportant){const needle=norm(moreImportant[1]),target=tasksInSpace().find(z=>z.id!==base.id&&norm(z.title).includes(needle));if(target){if(target.meta?.delegated){advisorSay('assistant',DELEGATED_PRIORITY_READONLY);render();return}target.p=0;target.meta=target.meta&&typeof target.meta==='object'?target.meta:{};target.meta.importance='high';target.meta.importanceReason=text;if(/مهم نیست/.test(text))base.p=2;save();advisorSay('assistant',`اولویت «${target.title}» را بالاتر ثبت کردم. ${advisorNextText()}`);render();return}}
  if(/مهم نیست|کم.?اهمیت/.test(text)){
    base.p=2;base.meta=base.meta&&typeof base.meta==='object'?base.meta:{};base.meta.importance='low';base.meta.importanceReason=text;save();advisorSay('assistant',`اهمیت «${base.title}» را اصلاح کردم. ${advisorNextText()}`);render();return
  }
  if(/تا\s+(?:ظهر|عصر|شب)|فقط.*وقت/.test(text)){
    base.meta=base.meta&&typeof base.meta==='object'?base.meta:{};const context=Object.assign({version:1},taskContext(base)||extractTaskContext(base.note||base.title,{date:base.date}));context.timeConstraint=contextFact(text,text,'explicit-chat',1);base.meta.context=updateContextUnknown(context);save();advisorSay('assistant','این محدودیت زمانی را برای همین کار ثبت کردم و در تصمیم‌های بعدی در نظر می‌گیرم.');render();return
  }
  advisorSay('assistant',`من حرفت را به همین پیشنهاد ربط دادم، اما هنوز دقیق نفهمیدم چه تغییری می‌خواهی. می‌توانی مثلاً بگویی «چرا؟»، «این نه»، «بذارش فردا» یا اسم کار مهم‌تر را بگویی.`);render();
}
function isIosBrowser(){
  if(typeof navigator==='undefined')return false;
  const ua=String(navigator.userAgent||'');
  return /iPad|iPhone|iPod/.test(ua)||(navigator.platform==='MacIntel'&&Number(navigator.maxTouchPoints||0)>1);
}
function isIosStandaloneOrThirdParty(){
  if(!isIosBrowser())return false;
  const ua=String(navigator.userAgent||'');
  const standalone=Boolean(navigator.standalone)||Boolean(typeof window!=='undefined'&&typeof window.matchMedia==='function'&&window.matchMedia('(display-mode: standalone)').matches);
  return standalone||/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}
function supportsMediaAudioCapture(){
  return typeof navigator!=='undefined'&&Boolean(navigator.mediaDevices&&typeof navigator.mediaDevices.getUserMedia==='function')&&typeof MediaRecorder==='function'&&typeof transcribeAudioWithAi==='function';
}
function pickRecorderMimeType(){
  if(typeof MediaRecorder!=='function'||typeof MediaRecorder.isTypeSupported!=='function')return '';
  const candidates=['audio/mp4','audio/aac','audio/webm;codecs=opus','audio/webm','audio/ogg'];
  return candidates.find(type=>{try{return MediaRecorder.isTypeSupported(type)}catch{return false}})||'';
}
function blobToBase64(blob){
  return new Promise((resolve,reject)=>{
    if(typeof FileReader==='function'){
      const reader=new FileReader();
      reader.onload=()=>{const res=String(reader.result||'');resolve(res.includes(',')?res.split(',')[1]:res)};
      reader.onerror=()=>reject(reader.error||new Error('file_read_failed'));
      reader.readAsDataURL(blob);
      return;
    }
    if(typeof blob.arrayBuffer==='function'){
      blob.arrayBuffer().then(buf=>{
        const bytes=new Uint8Array(buf);let bin='';
        for(let i=0;i<bytes.length;i++)bin+=String.fromCharCode(bytes[i]);
        resolve(typeof btoa==='function'?btoa(bin):'');
      },reject);
      return;
    }
    reject(new Error('unsupported_blob_reader'));
  });
}
function mediaMicErrorMessage(err){
  const name=String(err?.name||'');
  if(name==='NotAllowedError'||name==='PermissionDeniedError'||name==='SecurityError'){
    return isIosBrowser()
      ?'اجازه میکروفون بسته است. در آیفون آیکون کنار آدرس سایت یا Settings ← Apps ← Safari ← Microphone را روی Allow بگذار؛ همچنان می‌توانی تایپ کنی.'
      :'اجازه میکروفون بسته است. روی قفل کنار آدرس سایت بزن و Microphone را روی Allow بگذار یا تایپ کن.';
  }
  if(name==='NotFoundError'||name==='DevicesNotFoundError'||name==='NotReadableError'||name==='AbortError'){
    return 'میکروفون در دسترس نیست؛ تماس یا برنامه ضبط صدای دیگر را ببند.';
  }
  return 'میکروفون شروع نشد؛ ورود متنی همچنان در دسترس است.';
}
function speechServiceErrorMessage(errorCode){
  if(errorCode==='not-allowed')return 'اجازه میکروفون داده نشد؛ همچنان می‌توانی تایپ کنی.';
  if(errorCode==='service-not-allowed'){
    return isIosBrowser()
      ?'سرویس گفتار این مرورگر روی آیفون فعال نیست (در تنظیمات آیفون Dictation را روشن کن یا از Safari باز کن)؛ همچنان می‌توانی تایپ کنی.'
      :'سرویس تشخیص گفتار در این مرورگر فعال نیست؛ همچنان می‌توانی تایپ کنی.';
  }
  if(errorCode==='audio-capture')return 'میکروفون در دسترس نیست؛ برنامه‌های ضبط صدا یا تماس را ببند.';
  if(errorCode==='network')return 'تشخیص گفتار به اینترنت وصل نشد؛ اتصال را بررسی کن یا تایپ کن.';
  if(errorCode==='language-not-supported')return 'تشخیص گفتار فارسی در این مرورگر پشتیبانی نمی‌شود؛ همچنان می‌توانی تایپ کنی.';
  return 'ورود صوتی قطع شد؛ دوباره امتحان کن یا تایپ کن.';
}
function createAudioVoiceCapture({mode='task',maxMs=45000,onListening,onProcessing,onResult,onError,onCancel}={}){
  if(!supportsMediaAudioCapture()){
    onError?.('ضبط صدا در این مرورگر پشتیبانی نمی‌شود؛ همچنان می‌توانی تایپ کنی.');
    return null;
  }
  let stream=null,recorder=null,chunks=[],cancelled=false,settled=false,limitTimer=null;
  const release=()=>{
    if(limitTimer){clearTimeout(limitTimer);limitTimer=null}
    if(stream&&typeof stream.getTracks==='function'){
      stream.getTracks().forEach(t=>{try{t.stop()}catch{}});
    }
    stream=null;
  };
  const fail=(msg)=>{if(settled)return;settled=true;release();onError?.(msg)};
  const cancel=()=>{
    if(settled)return;
    cancelled=true;
    settled=true;
    if(recorder&&recorder.state!=='inactive'){try{recorder.stop()}catch{}}
    release();
    onCancel?.();
  };
  const stop=()=>{
    if(settled)return;
    if(limitTimer){clearTimeout(limitTimer);limitTimer=null}
    if(recorder&&recorder.state!=='inactive'){try{recorder.stop()}catch{fail('توقف ضبط انجام نشد؛ دوباره امتحان کن.')}}
    else cancel();
  };
  try{
    Promise.resolve(navigator.mediaDevices.getUserMedia({
      audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},
    })).then(mediaStream=>{
      if(cancelled||settled){
        if(mediaStream&&typeof mediaStream.getTracks==='function')mediaStream.getTracks().forEach(t=>{try{t.stop()}catch{}});
        return;
      }
      stream=mediaStream;
      const mimeType=pickRecorderMimeType();
      recorder=mimeType?new MediaRecorder(stream,{mimeType}):new MediaRecorder(stream);
      chunks=[];
      recorder.ondataavailable=e=>{if(e?.data&&e.data.size>0)chunks.push(e.data)};
      recorder.onerror=()=>{fail('خطا در ضبط صدا؛ دوباره امتحان کن یا تایپ کن.')};
      recorder.onstop=async()=>{
        release();
        if(cancelled||settled)return;
        const type=String(recorder.mimeType||mimeType||'audio/mp4').split(';')[0].trim()||'audio/mp4';
        const blob=new Blob(chunks,{type});
        if(!blob.size||blob.size<256){fail('صدایی ضبط نشد؛ دوباره روی میکروفون بزن و صحبت کن.');return}
        if(blob.size>1_700_000){fail('زمان ضبط خیلی طولانی شد؛ لطفاً کوتاه‌تر صحبت کن.');return}
        onProcessing?.();
        try{
          const base64=await blobToBase64(blob);
          const res=await transcribeAudioWithAi(base64,type,{mode});
          if(cancelled||settled)return;
          settled=true;
          if(res?.ok){onResult?.(res);return}
          if(res?.error==='no_speech')onError?.('صدایی نشنیدم؛ دوباره بزن و صحبت کن.');
          else if(res?.error==='timeout'||res?.error==='ai_unavailable'||res?.error==='offline')onError?.('تبدیل صدا به اینترنت و سرور نیاز دارد؛ اتصال را بررسی کن یا تایپ کن.');
          else onError?.('تبدیل صدا انجام نشد؛ دوباره امتحان کن یا تایپ کن.');
        }catch{
          fail('خواندن صدای ضبط‌شده انجام نشد؛ دوباره امتحان کن یا تایپ کن.');
        }
      };
      try{recorder.start(250)}catch{recorder.start()}
      limitTimer=setTimeout(stop,maxMs);
      onListening?.();
    }).catch(err=>{
      if(!cancelled)fail(mediaMicErrorMessage(err));
    });
  }catch(err){
    fail(mediaMicErrorMessage(err));
  }
  return {stop,cancel};
}
function bindAdvisorChat(){
  const input=document.getElementById('advisor-input'),send=document.getElementById('advisor-send'),voice=document.getElementById('advisor-voice'),plus=document.getElementById('coach-plus'),stage=document.getElementById('voice-stage');if(!input||!send)return;
  const submit=()=>{const text=input.value.trim();if(text)handleAdvisorMessage(text)};send.onclick=submit;input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();submit()}};
  if(plus)plus.onclick=()=>openSheet();
  document.querySelectorAll('[data-advisor-text]').forEach(b=>b.onclick=()=>handleAdvisorMessage(b.dataset.advisorText));
  const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;if(!voice)return;
  let activeMedia=null;
  voice.onclick=()=>{
    const canMedia=supportsMediaAudioCapture();
    const useMedia=(isIosBrowser()&&canMedia)||(!SpeechRecognition&&canMedia);
    if(!SpeechRecognition&&!canMedia){toast('این نسخه مرورگر تشخیص گفتار را پشتیبانی نمی‌کند؛ با Safari یا Chrome به‌روز امتحان کن.',6000);return}
    if(ACTIVE_SPEECH){try{ACTIVE_SPEECH.abort()}catch(e){}ACTIVE_SPEECH=null}
    if(activeMedia){activeMedia.cancel();activeMedia=null}
    const out=document.getElementById('voice-transcript');
    const closeBtn=document.getElementById('voice-close'),stopBtn=document.getElementById('voice-stop');
    const close=()=>{ACTIVE_SPEECH=null;activeMedia=null;voice.disabled=false;voice.classList.remove('listening');document.body.classList.remove('voice-listening');if(stage){stage.classList.remove('show');stage.setAttribute('aria-hidden','true')}};
    voice.disabled=true;voice.classList.add('listening');document.body.classList.add('voice-listening');if(stage){stage.classList.add('show');stage.setAttribute('aria-hidden','false')}if(out)out.textContent='در حال فعال‌کردن میکروفون...';
    if(useMedia){
      if(closeBtn)closeBtn.onclick=()=>activeMedia?activeMedia.cancel():close();
      if(stopBtn)stopBtn.onclick=()=>activeMedia?activeMedia.stop():close();
      activeMedia=createAudioVoiceCapture({
        mode:'transcript',
        onListening:()=>{if(out)out.textContent='دارم گوش می‌دهم... بعد از صحبت «پایان» را بزن'},
        onProcessing:()=>{if(out)out.textContent='در حال تبدیل صدا به متن...'},
        onResult:res=>{const t=String(res?.transcript||'').trim();close();if(t)handleAdvisorMessage(t)},
        onError:msg=>{if(out)out.textContent=msg;toast(msg,6500);setTimeout(close,1800)},
        onCancel:close,
      });
      return;
    }
    const rec=new SpeechRecognition();let finalText='',started=false,errorShown=false;ACTIVE_SPEECH=rec;
    rec.lang='fa-IR';rec.interimResults=true;rec.continuous=false;
    rec.onstart=()=>{started=true;if(out)out.textContent='دارم گوش می‌دهم...'};
    const stop=()=>{try{rec.stop()}catch(e){close()}};if(closeBtn)closeBtn.onclick=stop;if(stopBtn)stopBtn.onclick=stop;
    rec.onresult=e=>{let interim='';for(let i=e.resultIndex;i<e.results.length;i++){const part=e.results[i][0].transcript;if(e.results[i].isFinal)finalText+=part;else interim+=part}if(out)out.textContent=finalText||interim||'دارم گوش می‌دهم...'};
    rec.onerror=e=>{errorShown=true;const msg=e.error==='not-allowed'?'اجازه میکروفون بسته است. روی قفل کنار آدرس سایت بزن و Microphone را روی Allow بگذار.':e.error==='service-not-allowed'?speechServiceErrorMessage('service-not-allowed'):e.error==='network'?'تشخیص گفتار مرورگر به اینترنت وصل نشد. اتصال را بررسی کن یا تایپ کن.':e.error==='audio-capture'?'میکروفون در دسترس نیست؛ برنامه‌های ضبط صدا یا تماس را ببند.':e.error==='language-not-supported'?'تشخیص فارسی روی این نسخه مرورگر پشتیبانی نمی‌شود.':e.error==='no-speech'?'صدایی نشنیدم؛ دوباره بزن و بعد از بازشدن صفحه صحبت کن.':`خطای وویس: ${e.error||'نامشخص'}`;if(out)out.textContent=msg;toast(msg,7000);setTimeout(close,1800)};
    rec.onend=()=>{if(finalText.trim()){close();handleAdvisorMessage(finalText.trim())}else if(!errorShown){close();toast(started?'چیزی نشنیدم؛ دوباره امتحان کن.':'میکروفون شروع نشد؛ مجوز سایت را بررسی کن.',5000)}};
    try{rec.start()}catch(e){close();toast('میکروفون در حال استفاده است؛ چند لحظه دیگر دوباره امتحان کن.',4500)}
  };
}

function plannerPage(overdue,list,doneN,today){
  let h=`<div class="mhead">
      <button class="mnav" data-act="planClose" data-id="0">›</button>
      <b>برنامه‌ی پیشنهادی امروز</b>
      <span style="width:34px;flex:none"></span></div>`;
  const body=plannerView(list,today);
  return h+(body||'<div class="empty">امروز کار فعالی نداری که برایش برنامه بچینم.</div>');
}

function plannerView(list,d){
  const plan=dailyPlan(list),now=new Date(),nowMin=now.getHours()*60+now.getMinutes(),approved=approvedPlan(list);
  if(!plan.length)return '';
  const overflow=plan.filter(x=>x.overflow).length,collision=plan.filter(x=>x.collision).length;
  let h=`<section class="planner ${approved?'approved':''}"><div class="planner-head"><div><b>${approved?'برنامه تأییدشده':'پیش‌نمایش'}</b><span>کارهای ساعت‌دار ثابت‌اند؛ بقیه در زمان‌های خالی چیده شده‌اند.</span></div><em>${fa(plan.length)} بخش</em></div>`;
  if(overflow||collision)h+=`<div class="planner-warn">${collision?fa(collision)+' کار با تداخل زمانی':''}${collision&&overflow?' · ':''}${overflow?fa(overflow)+' کار بیرون از بازه معمول':''} — برای سبک‌تر شدن روز، زمان یا روز یکی از کارها را تغییر بده.</div>`;
  h+='<div class="timeline">';
  plan.forEach(x=>{
    const live=d===TODAY()&&nowMin>=x.start&&nowMin<x.end;
    h+=`<div class="plan-row ${live?'live':''} ${x.overflow||x.collision?'risk':''}">
      <div class="plan-time"><b>${clock(x.start)}</b><span>${fa(x.duration)} دقیقه</span></div>
      <i class="plan-line"><u></u></i>
      <div class="plan-item"><button class="box" data-act="toggle" data-id="${x.t.id}" data-date="${x.t.key||d}" aria-label="انجام شد"></button>
        <div data-act="edit" data-id="${x.t.id}"><b>${esc(x.t.title)}</b><span>${taskDomainLabel(x.t)} · ${x.fixed?'ساعت ثابت':'زمان پیشنهادی'}${x.collision?' · تداخل زمانی':''}${live?' · اکنون':''}</span></div></div></div>`;
  });
  h+='</div>';
  if(!approved)h+=`<div class="planner-confirm"><button class="b-nu" data-act="planClose" data-id="0">فعلاً نه</button><button class="b-gold" data-act="planApprove" data-id="0">این برنامه خوبه</button></div>`;
  return h+'</section>';
}

function tomorrowView(){
  const d=addDays(TODAY(),1);
  const list=spaceInstancesOn(d);
  const sorted=[...list].sort(bySlot);
  let h=`<div class="dayhead">فردا — ${fa(WD[wdIndex(d)]+' '+jdate(d))} · ${fa(list.length)} کار</div>`;
  const books=STUDY.filter(p=>studyRemaining(p)>0&&studyActive(p,d));
  if(books.length)h+=`<div class="ghead"><b>مطالعه</b><i></i><span>${fa(books.length)} کتاب</span></div><div class="study-strip">${books.map(p=>studyCard(p,d)).join('')}</div>`;
  let lh='';
  sorted.forEach((t,i)=>{
    if(i===0||sorted[i-1].s!==t.s||sorted[i-1].done!==t.done)
      lh+=`<div class="ghead"><b>${SLOTS[t.s]}</b><i></i><span>${fa(sorted.filter(x=>x.s===t.s).length)} کار</span></div>`;
    lh+=taskCard(t,i);
  });
  h+=`<div class="list">${lh||'<div class="empty">فردا هنوز خالی است. با دکمه‌ی + چیزی برایش بگذار.</div>'}</div>`;
  if(sorted.length)h+=`<div class="sugg"><b>یادت باشد: </b>کارهای فردا را می‌توانی همین حالا هم انجام بدهی — روی متن هر کار بزن و روزش را به امروز عوض کن.</div>`;
  return h;
}

function dayList(d){
  const dt=spaceInstancesOn(d).sort(bySlot);
  const books=STUDY.filter(p=>studyRemaining(p)>0&&studyActive(p,d));
  let h=`<div class="dayhead">${fa(WD[wdIndex(d)]+' '+jdate(d))} — ${fa(dt.length)} کار${books.length?' · '+fa(books.length)+' مطالعه':''}</div>`;
  if(books.length)h+=`<div class="study-strip">${books.map(p=>studyCard(p,d)).join('')}</div>`;
  if(!dt.length&&!books.length)return h+'<div class="empty">این روز خالیه. یک روز آزاد هم لازمه.</div>';
  if(!dt.length)return h;
  return h+'<div class="list">'+dt.map(t=>`<div class="drow"><span class="acc" style="background:${col(CATS[t.c].h)}"></span>
    <div style="flex:1;min-width:0" data-act="edit" data-id="${t.id}"><div class="t">${esc(t.title)}</div>
    <div class="m">${taskDomainLabel(t)}${t.time?' · '+fa(t.time):''} · ${PRI[t.p]}${t.rep?' · '+repLabel(t):''}</div></div></div>`).join('')+'</div>';
}

function calModeBar(activeTab){
  const items=[[2,'هفته'],[3,'ماه'],[7,'همه کارها']];
  return `<div class="task-modes cal-mode-bar">${items.map(([tab,label])=>`<button type="button" class="${activeTab===tab?'on':''}" data-act="goTab" data-v="${tab}" data-id="0">${label}</button>`).join('')}</div>`;
}

function weekView(){
  const today=TODAY(),ws=weekStart(today);
  let h=calModeBar(2)+'<div class="days">';
  for(let i=0;i<7;i++){
    const d=addDays(ws,i),n=spaceInstancesOn(d).length;
    h+=`<button class="day ${S.day===d?'on':''} ${d===today?'today':''}" data-act="day" data-v="${d}" data-id="0">
      <span class="dn">${WDS[i]}</span><span class="dc">${fa(n)}</span>
      <span class="dd ${n?'has':''}"></span></button>`;
  }
  h+='</div>';
  h+=dayList(S.day);
  return h;
}

function monthHasTasks(anchor){
  let d=addDays(anchor,-(jparts(anchor).d-1));const m=jparts(anchor).m;
  for(let i=0;i<32&&jparts(d).m===m;i++){if(spaceInstancesOn(d).length)return true;d=addDays(d,1)}
  return false;
}

function monthView(embedded=false){
  const today=TODAY(),base=S.month||today,jb=jparts(base);
  const first=addDays(base,-(jb.d-1));
  const days=[];let d=first;
  while(days.length<32&&jparts(d).m===jb.m){days.push(d);d=addDays(d,1)}
  const last=days[days.length-1];
  const prev=addDays(first,-1),next=addDays(last,1);
  const firstTask=tasksInSpace().reduce((m,t)=>(!m||t.date<m)?t.date:m,null);
  const floor=(firstTask&&firstTask<today)?firstTask:today;
  const showPrev=prev>=addDays(floor,-(jparts(floor).d-1));
  const showNext=monthHasTasks(next);
  let h=(embedded===true?'':calModeBar(3))+`<div class="mhead">
      ${showPrev?`<button class="mnav" data-act="mon" data-v="${prev}" data-id="0">›</button>`:'<span style="width:34px;flex:none"></span>'}
      <b>${JM[jb.m-1]} ${fa(jb.y)}</b>
      ${showNext?`<button class="mnav" data-act="mon" data-v="${next}" data-id="0">‹</button>`:'<span style="width:34px;flex:none"></span>'}
    </div>`;
  h+='<div class="mgrid">'+WDS.map(w=>`<div class="mwd">${w}</div>`).join('');
  for(let i=0;i<wdIndex(first);i++)h+='<div class="mcell blank"></div>';
  days.forEach(x=>{
    const n=spaceInstancesOn(x).length;
    h+=`<button class="mcell ${S.day===x?'on':''} ${x===today?'today':''}" data-act="day" data-v="${x}" data-id="0">
      <span>${fa(jparts(x).d)}</span><span class="md ${n?'has':''}"></span></button>`;
  });
  h+='</div>';
  const sel=days.includes(S.day)?S.day:days.includes(today)?today:first;
  h+=dayList(sel);
  return h;
}

const dlabel=d=>{const t=TODAY();
  return d===t?'امروز':d===addDays(t,1)?'فردا':d===addDays(t,-1)?'دیروز':fa(WD[wdIndex(d)]+' '+jdate(d))};

function projectView(){
  const tasks=tasksInSpace();
  const taskList=items=>{
    const ordered=items.slice().sort((a,b)=>{
      const x=projectDateKey(a),y=projectDateKey(b);
      return x&&y?x.localeCompare(y):Number(!x)-Number(!y);
    });
    return `<div class="list">${ordered.map((task,i)=>taskCard(task,i,{projectReview:true})).join('')||'<div class="empty">هنوز کاری در این پروژه ثبت نشده.</div>'}</div>`;
  };
  const count=items=>{
    const done=items.filter(task=>task.done).length;
    return `${fa(items.length)} تعریف‌شده · ${fa(done)} انجام‌شده · ${fa(items.length-done)} باقی‌مانده`;
  };
  function group(project){
    const children=workProjects(project.id);
    const direct=tasks.filter(task=>taskProject(task)===project.id);
    const all=direct.concat(tasks.filter(task=>children.some(child=>child.id===taskProject(task))));
    return `<details class="project-group" style="--project-color:${projectColor(project.color)}"><summary><b>${esc(project.name)}</b><span>${count(all)}</span></summary>
      ${children.length?`<div class="project-list project-children">${children.map(group).join('')}</div><h3>کارهای ${esc(project.name)}</h3>`:''}
      ${taskList(direct)}</details>`;
  }
  const teamProjects=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teamProjects))?TEAM.teamProjects:[];
  const teamProjectIds=new Set(teamProjects.map(p=>p.id));
  const matchedTeamProjectId=task=>{
    const tp=typeof taskTeamProject==='function'?taskTeamProject(task):null;
    return tp&&teamProjectIds.has(tp.id)?tp.id:'';
  };
  const unassigned=tasks.filter(task=>!taskProject(task)&&!matchedTeamProjectId(task));
  const groups=workProjects().map(group).join('')+(unassigned.length?`<details class="project-group"><summary><b>بدون پروژه</b><span>${count(unassigned)}</span></summary>${taskList(unassigned)}</details>`:'');
  const teamGroups=teamProjects.map(tp=>{
    const items=tasks.filter(task=>matchedTeamProjectId(task)===tp.id);
    return `<details class="project-group team-project-group" style="--project-color:${projectColor(tp.color)}"><summary><b>${esc(tp.name)}</b> <span class="chip c-nu team-project-badge">${esc(tp.teamName||'تیم')}</span><span>${count(items)}</span></summary>${taskList(items)}</details>`;
  }).join('');
  const teamSection=teamProjects.length?`<div class="ghead"><b>پروژه‌های تیمی</b><i></i><span>${fa(teamProjects.length)} پروژه</span></div><div class="project-list team-project-list">${teamGroups}</div>`:'';
  return `<div class="mhead"><b>پروژه‌ها</b></div>${teamSection}<div class="project-list">${groups||(!teamProjects.length?'<div class="empty">با ثبت اولین کار محل کار، پروژه‌اش را انتخاب کن.</div>':'')}</div>`;
}
function catView(){
  if(S.space==='work')return projectView();
  if(Object.hasOwn(TASK_DOMAINS,S.cat)){
    const info=TASK_DOMAINS[S.cat],items=tasksInSpace().filter(t=>taskDomain(t)===S.cat).sort((a,b)=>Number(a.done)-Number(b.done)||a.date.localeCompare(b.date));
    return `<div class="mhead"><button class="mnav" data-act="cat" data-v="" data-id="0">›</button><b>${info.icon} ${info.label} — ${fa(items.length)} کار</b></div><div class="list">${items.map(taskCard).join('')||'<div class="empty">کاری در این دسته نیست.</div>'}</div>`;
  }
  return '<div class="grid">'+Object.entries(TASK_DOMAINS).filter(([domain])=>taskSpace({meta:{domain}})===S.space).map(([d,info])=>`<div class="cat" data-act="cat" data-v="${d}" data-id="0"><div class="tile">${info.icon}</div><div class="n">${info.label}</div><div class="c">${fa(tasksInSpace().filter(t=>taskDomain(t)===d&&!t.done).length)} کار</div></div>`).join('')+'</div>';
}

/* ================= backup / restore ================= */
function clearAllTasks(){
  const count=S.tasks.length;
  if(!count){toast('فهرست کارها از قبل خالی است.');return}
  if(!confirm(fa(`${count} کار، شامل کارهای انجام‌شده و تکرارشونده، پاک شوند؟ برنامه‌های مطالعه و تنظیمات حفظ می‌شوند. یک نسخه بازیابی محلی نگه داشته می‌شود.`)))return;
  try{
    localStorage.setItem('karnama.tasks-before-clear.v1',JSON.stringify({app:'karnama',at:new Date().toISOString(),tasks:S.tasks}));
    localStorage.setItem(KEY,JSON.stringify({tasks:[],projects:S.projects}));
  }catch(error){toast('پاک‌کردن انجام نشد؛ ذخیره‌سازی مرورگر در دسترس نیست.',4000);return}
  S.tasks=[];S.awaitingFollowup=false;S.followupParent=null;S.prerequisiteFor=null;S.delegatedPrereqs={};if(typeof saveDelegatedPrereqs==='function')saveDelegatedPrereqs({});S.pv=null;S.edit=null;S.cat=null;S.planPreview=false;S.tab=0;
  if(typeof ov!=='undefined')ov.classList.remove('show');
  if(typeof pk!=='undefined'){pk.classList.remove('show');pk._onDismiss=null}
  render();toast('همه کارها پاک شدند؛ می‌توانی از اول شروع کنی.',4000);
}
function doBackup(){
  const data={app:'karnama',v:7,at:new Date().toISOString(),projects:S.projects,tasks:S.tasks,learn:LEARN,study:STUDY,decision:DECISION,userMemory:USER_MEMORY,behavior:BEHAVIOR,advisorChat:S.advisorChat||[]};
  const blob=new Blob([JSON.stringify(data,null,1)],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  const j=jparts(TODAY());
  a.href=url;a.download=`karnama-backup-${j.y}-${String(j.m).padStart(2,'0')}-${String(j.d).padStart(2,'0')}.json`;
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),4000);
  toast('فایل پشتیبان ساخته شد.',3000);
}
function doRestore(file){
  const r=new FileReader();
  r.onload=()=>{
    try{
      const d=JSON.parse(r.result);
      if(!d||!Array.isArray(d.tasks))throw 0;
      if(!confirm(`این فایل ${d.tasks.length} کار دارد. جایگزین کارهای فعلی شود؟`))return;
      S.projects=restoreProjects(d.projects,d.tasks);
      S.tasks=mergeSeries(d.tasks);
      if(d.learn&&typeof d.learn==='object'){LEARN=d.learn;saveLearn()}
      if(Array.isArray(d.study)){STUDY=d.study;saveStudy()}
      if(d.decision&&typeof d.decision==='object')restoreDecision(d.decision);
      if(d.userMemory&&typeof d.userMemory==='object')restoreUserMemory(d.userMemory);
      if(d.behavior&&typeof d.behavior==='object')restoreBehavior(d.behavior);
      if(Array.isArray(d.advisorChat)){S.advisorChat=d.advisorChat.slice(-24);try{localStorage.setItem(ADVISOR_CHAT_KEY,JSON.stringify(S.advisorChat))}catch(e){}}
      save();S.cat=null;render();
      toast('بازیابی شد.',3000);
    }catch(e){toast('این فایل پشتیبانِ chika نیست.',3500)}
  };
  r.readAsText(file);
}
const impEl=document.getElementById('imp');
if(impEl)impEl.onchange=e=>{const f=e.target.files&&e.target.files[0];if(f)doRestore(f);e.target.value=''};
document.getElementById('graph-imp').onchange=async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;try{const data=JSON.parse(await f.text());const result=importTaskGraph(data);S.tab=8;render();toast(fa(`${result.added} کار اضافه شد.`),4500)}catch(err){toast(err.message||'ورود فایل انجام نشد؛ داده‌های قبلی حفظ شدند.',4500)}};

/* ================= capture sheet ================= */
const ov=document.getElementById('ov'),dr=document.getElementById('draft'),
      noteEl=document.getElementById('task-note'),noteWrap=document.getElementById('note-box-wrap'),
      noteToggle=document.getElementById('note-toggle'),aiSplitBtn=document.getElementById('ai-split-btn'),
      aiSplitStatus=document.getElementById('ai-split-status'),
      pv=document.getElementById('prev'),pc=document.getElementById('pvchips'),sb=document.getElementById('submit');

function setNoteBoxValue(val='',forceShow=false){
  const text=String(val||'');
  if(noteEl)noteEl.value=text;
  const hasVal=Boolean(text.trim());
  const visible=hasVal||Boolean(forceShow);
  if(noteWrap)noteWrap.hidden=!visible;
  if(noteToggle){
    noteToggle.hidden=hasVal;
    noteToggle.textContent=visible?'بستن یادداشت':'+ یادداشت';
  }
}
function setAiSplitStatus(msg=''){
  if(!aiSplitStatus)return;
  aiSplitStatus.textContent=msg;
  aiSplitStatus.hidden=!msg;
}
const DEFAULT_REMINDER_KEY='karnama.default-reminder-min';
const DELEGATED_REMINDER_KEY='karnama.delegated-reminders.v1';
const REMINDER_PRESETS=[[null,'بدون یادآور'],[0,'سر وقت'],[5,'۵ دقیقه قبل'],[10,'۱۰ دقیقه قبل'],[15,'۱۵ دقیقه قبل'],[30,'۳۰ دقیقه قبل'],[60,'۱ ساعت قبل'],[1440,'۱ روز قبل']];

function normalizeReminderMinutes(value){
  if(value===null||value==='none'||value==='off')return null;
  if(value===undefined||value==='')return undefined;
  const n=Number(value);
  if(!Number.isInteger(n)||n<0||n>10080)return undefined;
  return n;
}

function defaultReminderMinutes(){
  try{
    const raw=localStorage.getItem(DEFAULT_REMINDER_KEY);
    if(raw===null||raw==='')return 15;
    if(raw==='none'||raw==='off')return null;
    const n=normalizeReminderMinutes(raw);
    return n===undefined?15:n;
  }catch{return 15}
}

function setDefaultReminderMinutes(value){
  const normVal=normalizeReminderMinutes(value);
  try{
    if(normVal===null)localStorage.setItem(DEFAULT_REMINDER_KEY,'none');
    else localStorage.setItem(DEFAULT_REMINDER_KEY,String(normVal===undefined?15:normVal));
  }catch{}
  if(typeof scheduleBackgroundReminderSync==='function')scheduleBackgroundReminderSync();
}

function loadDelegatedReminders(){
  try{
    const parsed=JSON.parse(localStorage.getItem(DELEGATED_REMINDER_KEY)||'{}');
    return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:{};
  }catch{return {}}
}

function getDelegatedReminder(delegationId){
  const rawId=String(delegationId||'').replace(/^del-/,'');
  if(!rawId)return undefined;
  const map=loadDelegatedReminders();
  if(!Object.prototype.hasOwnProperty.call(map,rawId))return undefined;
  return normalizeReminderMinutes(map[rawId]);
}

function setDelegatedReminder(delegationId,value){
  const rawId=String(delegationId||'').replace(/^del-/,'');
  if(!rawId)return;
  const map=loadDelegatedReminders();
  const normVal=normalizeReminderMinutes(value);
  if(normVal===undefined)delete map[rawId];
  else map[rawId]=normVal;
  try{localStorage.setItem(DELEGATED_REMINDER_KEY,JSON.stringify(map))}catch{}
  if(typeof scheduleBackgroundReminderSync==='function')scheduleBackgroundReminderSync();
}

function effectiveTaskReminderMinutes(task){
  const d=task?.meta?.delegated;
  if(d&&d.id!==undefined){
    const override=getDelegatedReminder(d.id);
    if(override!==undefined)return override;
  }
  if(task?.meta&&Object.prototype.hasOwnProperty.call(task.meta,'reminderMinutes')){
    const m=normalizeReminderMinutes(task.meta.reminderMinutes);
    if(m!==undefined)return m;
  }
  return defaultReminderMinutes();
}

function formatReminderLead(val){
  const v=val===undefined?defaultReminderMinutes():normalizeReminderMinutes(val);
  if(v===null)return 'بدون یادآور';
  if(v===0)return 'سر وقت';
  if(v>=1440&&v%1440===0)return `${fa(v/1440)} روز قبل`;
  if(v>=60&&v%60===0)return `${fa(v/60)} ساعت قبل`;
  return `${fa(v)} دقیقه قبل`;
}

function openReminderMinutesPicker({title='زمان یادآور',current=undefined,onPick}){
  const effective=current===undefined?defaultReminderMinutes():normalizeReminderMinutes(current);
  pk._onDismiss=null;
  pk.classList.remove('cat-mode','outbox-sheet-mode');
  pkbx.classList.remove('cat-mode','memory-box','outbox-sheet-box');
  const presetsHtml=REMINDER_PRESETS.map(([val,lbl])=>{
    const isOn=val===effective;
    const raw=val===null?'none':String(val);
    return `<button type="button" class="op ${isOn?'on':''}" data-rem-preset="${raw}">${lbl}</button>`;
  }).join('');
  const customVal=typeof effective==='number'&&!REMINDER_PRESETS.some(([v])=>v===effective)?String(effective):'';
  pkbx.innerHTML=`<h4>${esc(title)}</h4>
    <div class="reminder-picker-grid">${presetsHtml}</div>
    <div class="reminder-picker-custom">
      <input type="number" id="rem-custom-min" min="0" max="10080" inputmode="numeric" placeholder="دقیقه دلخواه (مثلاً ۴۵)" value="${esc(customVal)}" aria-label="دقیقه دلخواه یادآور">
      <button type="button" id="rem-custom-save">تأیید</button>
    </div>`;
  pkbx.querySelectorAll('[data-rem-preset]').forEach(btn=>{
    btn.onclick=()=>{
      const next=btn.dataset.remPreset==='none'?null:Number(btn.dataset.remPreset);
      pk.classList.remove('show');
      if(typeof onPick==='function')onPick(next);
    };
  });
  const saveBtn=pkbx.querySelector('#rem-custom-save');
  if(saveBtn)saveBtn.onclick=()=>{
    const input=pkbx.querySelector('#rem-custom-min');
    const raw=String(input?.value||'').trim();
    const num=Number(raw);
    if(raw===''||!Number.isInteger(num)||num<0||num>10080){
      toast('یک عدد صحیح بین ۰ تا ۱۰۰۸۰ دقیقه وارد کن.',3200);
      return;
    }
    pk.classList.remove('show');
    if(typeof onPick==='function')onPick(num);
  };
  pk.classList.add('show');
}

function renderDefaultReminderSetting(){
  const sel=document.getElementById('default-reminder-select');
  if(!sel)return;
  const cur=defaultReminderMinutes();
  sel.value=cur===null?'off':String(cur);
  sel.onchange=()=>{
    setDefaultReminderMinutes(sel.value);
    toast(`یادآور پیش‌فرض روی «${formatReminderLead(defaultReminderMinutes())}» تنظیم شد.`,2800);
  };
}
renderDefaultReminderSetting();

function openSheet(id,options={}){
  if(typeof ensureTeamSync==='function')ensureTeamSync().catch(()=>{});
  const t=id?byId(id):null;
  if(t&&t.meta?.delegated){delegatedTaskPicker(t);return}
  const prereqTarget=(!t&&options?.prerequisiteFor)?byId(options.prerequisiteFor):null;
  S.prerequisiteFor=prereqTarget?prereqTarget.id:null;
  S.edit=t?t.id:null;
  S.editOutbox=null;
  S.sheetProject=t?taskProject(t):(prereqTarget&&!prereqTarget.meta?.delegated?taskProject(prereqTarget):'');
  const existingTp=t?.meta?.teamProject||(prereqTarget&&!prereqTarget.meta?.delegated?prereqTarget.meta?.teamProject:null)||null;
  const hasSyncedTp=typeof TEAM!=='undefined'&&TEAM?.token&&Array.isArray(TEAM.teamProjects);
  S.sheetTeamProject=(existingTp&&existingTp.id&&(!hasSyncedTp||TEAM.teamProjects.some(p=>p.id===existingTp.id)))?existingTp:null;
  S.sheetProjectManual=Boolean(t||S.sheetProject||S.sheetTeamProject);
  S.sheetReminderMinutes=(t&&t.meta&&Object.prototype.hasOwnProperty.call(t.meta,'reminderMinutes'))
    ? normalizeReminderMinutes(t.meta.reminderMinutes)
    : undefined;
  S.sheetSubtasks=t&&typeof normalizeSubtasks==='function'?normalizeSubtasks(t.meta?.subtasks):[];
  renderSheetSubtasksEditor({open:S.sheetSubtasks.length>0});
  resetSheetAssigneeState(Boolean(t));
  S.sheetRawInput='';
  S.sheetNoteManual=false;
  S.sheetTitleEdited=false;
  S.sheetVoiceSplitDone=false;
  S.sheetAiSeq=(S.sheetAiSeq||0)+1;
  setAiSplitStatus('');
  sb.disabled=false;
  const shortTarget=prereqTarget?(prereqTarget.title.length>28?prereqTarget.title.slice(0,27)+'…':prereqTarget.title):'';
  document.getElementById('sh-title').textContent=t?'ویرایش کار':(prereqTarget?`پیش‌نیاز برای «${shortTarget}»`:'افزودن کار');
  sb.textContent=t?'ذخیره‌ی تغییرات':(prereqTarget?'ثبت پیش‌نیاز':'ثبت کار');
  const shDel=document.getElementById('sh-del');
  shDel.textContent='حذف این کار';
  shDel.style.display=t?'block':'none';
  if(t){
    dr.value=t.title||'';
    const existingNote=(t.note&&t.note!==t.title)?t.note:'';
    setNoteBoxValue(existingNote,false);
    S.sheetNoteManual=Boolean(existingNote);
    S.sheetVoiceSplitDone=true;
    S.pv={c:t.c,s:t.s,p:t.p,rep:t.rep||null,every:t.every||null,until:t.until||null,date:t.date,time:t.time||null,
          title:t.title,titleManual:true,touched:true};
  }else{
    dr.value='';
    setNoteBoxValue('',false);
    S.pv=null;
  }
  updatePv();document.getElementById('task-time').value=S.pv?.time||'';ov.classList.add('show');
}
function openPrerequisiteCreateSheet(targetId){
  if(!byId(targetId))return;
  openSheet(null,{prerequisiteFor:targetId});
}
function openForwardDelegatedSheet(t){
  const d=t?.meta?.delegated;if(!t||!d)return;
  if(typeof ensureTeamSync==='function')ensureTeamSync().catch(()=>{});
  S.edit=null;
  S.editOutbox=null;
  S.prerequisiteFor=t.id;
  S.forwardingFrom=t.id;
  S.sheetProject='';
  const teamProjects=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teamProjects))?TEAM.teamProjects:[];
  const matchedTp=d.projectId
    ?(teamProjects.find(p=>p.id===d.projectId)||{id:d.projectId,teamId:d.teamId||'',teamName:d.teamName||'',name:d.projectName||'پروژه',color:d.projectColor||'#b8d5fa'})
    :null;
  S.sheetTeamProject=matchedTp;
  S.sheetProjectManual=Boolean(matchedTp);
  resetSheetAssigneeState(true);
  const remainingSubtasks=(typeof normalizeSubtasks==='function'?normalizeSubtasks(d.subtasks):[])
    .filter(st=>!st.done)
    .map((st,idx)=>({id:`fwd-${Date.now().toString(36)}-${idx}`,title:st.title,done:false,doneAt:null,doneBy:null}));
  S.sheetSubtasks=remainingSubtasks;
  renderSheetSubtasksEditor({open:remainingSubtasks.length>0});
  S.sheetRawInput='';
  const existingNote=(t.note&&t.note!==t.title)?t.note:'';
  S.sheetNoteManual=Boolean(existingNote);
  S.sheetTitleEdited=false;
  S.sheetVoiceSplitDone=true;
  S.sheetAiSeq=(S.sheetAiSeq||0)+1;
  setAiSplitStatus('');
  sb.disabled=false;
  document.getElementById('sh-title').textContent='ارجاع به هم‌تیمی دیگر';
  sb.textContent='ارجاع کار';
  const shDel=document.getElementById('sh-del');
  shDel.style.display='none';
  dr.value=t.title||'';
  setNoteBoxValue(existingNote,false);
  S.pv={
    c:4,
    s:Number.isInteger(t.s)?t.s:1,
    p:Number.isInteger(t.p)?t.p:1,
    rep:null,
    every:null,
    until:null,
    date:t.date||TODAY(),
    time:t.time||null,
    title:t.title||'',
    titleManual:true,
    touched:true,
  };
  updatePv();
  document.getElementById('task-time').value=S.pv.time||'';
  ov.classList.add('show');
  chooseSheetAssignee();
}
function closeSheet(){cancelTaskVoice();S.editOutbox=null;S.prerequisiteFor=null;S.forwardingFrom=null;S.sheetSubtasks=[];renderSheetSubtasksEditor({open:false});S.sheetAiSeq=(S.sheetAiSeq||0)+1;setAiSplitStatus('');ov.classList.remove('show');dr.blur();if(S.awaitingFollowup){S.awaitingFollowup=false;S.followupParent=null;render()}}
const fabEl=document.getElementById('fab');
const fabHoldPill=document.getElementById('fab-hold-pill');
let startTaskVoiceExternal=null;
let stopTaskVoiceExternal=null;
if(fabEl){
  let holdTimer=null,holdActive=false,skipNextFabClick=false;
  const setFabHoldUi=on=>{
    fabEl.classList.toggle('holding',Boolean(on));
    if(fabHoldPill){
      fabHoldPill.hidden=!on;
      if(on)fabHoldPill.textContent='🎙 در حال ضبط… رها کن تا باز شود';
    }
  };
  const clearHoldTimer=()=>{if(holdTimer){clearTimeout(holdTimer);holdTimer=null}};
  const startHold=()=>{
    holdTimer=null;
    if(typeof startTaskVoiceExternal!=='function')return;
    holdActive=true;
    setFabHoldUi(true);
    try{if(typeof navigator!=='undefined'&&typeof navigator.vibrate==='function')navigator.vibrate(25)}catch{}
    const started=startTaskVoiceExternal({fromHold:true});
    if(!started){
      holdActive=false;
      setFabHoldUi(false);
    }
  };
  const endHold=(cancelled=false)=>{
    clearHoldTimer();
    if(!holdActive)return;
    holdActive=false;
    skipNextFabClick=true;
    setFabHoldUi(false);
    if(cancelled){
      if(typeof cancelTaskVoice==='function')cancelTaskVoice();
      return;
    }
    openSheet();
    if(typeof stopTaskVoiceExternal==='function')stopTaskVoiceExternal();
  };
  fabEl.onclick=e=>{
    if(skipNextFabClick){skipNextFabClick=false;if(e&&typeof e.preventDefault==='function')e.preventDefault();return}
    openSheet();
  };
  if(typeof fabEl.addEventListener==='function'){
    fabEl.addEventListener('contextmenu',e=>{if(e&&typeof e.preventDefault==='function')e.preventDefault()});
    fabEl.addEventListener('pointerdown',e=>{
      if(e&&typeof e.button==='number'&&e.button!==0)return;
      if(typeof startTaskVoiceExternal!=='function')return;
      skipNextFabClick=false;
      clearHoldTimer();
      try{if(e&&e.pointerId!=null&&typeof fabEl.setPointerCapture==='function')fabEl.setPointerCapture(e.pointerId)}catch{}
      holdTimer=setTimeout(startHold,280);
    });
    fabEl.addEventListener('pointerup',()=>endHold(false));
    fabEl.addEventListener('pointercancel',()=>endHold(true));
  }
}
document.getElementById('scrim').onclick=closeSheet;

function resetSheetAssigneeState(manual=false){
  S.sheetAssignee=null;
  S.sheetAssignees=[];
  S.sheetAssigneeTeam=null;
  S.sheetAssigneeManual=manual;
  S.sheetAssigneeAmbiguous=null;
  S.sheetAssigneeTeamAmbiguous=null;
  S.sheetIncludeSelf=false;
  S.sheetIncludeSelfManual=false;
}
function singleTeamAssigneeGroup(candidates){
  if(!Array.isArray(candidates)||candidates.length<2)return [];
  const teamId=candidates[0]?.teamId;
  if(!teamId||candidates.some(c=>!c||c.teamId!==teamId))return [];
  const seen=new Set();
  const list=[];
  for(const c of candidates){
    const uid=String(c.userId||'');
    if(!uid||seen.has(uid))continue;
    seen.add(uid);
    list.push(c);
  }
  return list.length>=2?list:[];
}
function applyDetectedAssigneeMention(mention){
  if(mention.status==='matched'){
    S.sheetAssignee=mention.match;S.sheetAssignees=[mention.match];S.sheetAssigneeAmbiguous=null;
    S.sheetAssigneeTeam=null;S.sheetAssigneeTeamAmbiguous=null;
    if(!S.sheetIncludeSelfManual)S.sheetIncludeSelf=false;
    return true;
  }
  if(mention.status==='ambiguous'){
    const group=singleTeamAssigneeGroup(mention.candidates);
    if(group.length>=2){
      S.sheetAssignee=null;S.sheetAssignees=group;S.sheetAssigneeAmbiguous=null;
      S.sheetAssigneeTeam=null;S.sheetAssigneeTeamAmbiguous=null;
      if(!S.sheetIncludeSelfManual)S.sheetIncludeSelf=Boolean(mention.includeSelfHint);
      return true;
    }
    S.sheetAssignee=null;S.sheetAssignees=[];S.sheetAssigneeAmbiguous=mention.candidates;
    S.sheetAssigneeTeam=null;S.sheetAssigneeTeamAmbiguous=null;
    S.sheetIncludeSelf=false;S.sheetIncludeSelfManual=false;
    return true;
  }
  return false;
}
function selectedSheetAssignees(){
  if(Array.isArray(S.sheetAssignees)&&S.sheetAssignees.length)return S.sheetAssignees;
  return S.sheetAssignee?[S.sheetAssignee]:[];
}
function updatePv(){
  const txt=dr.value.trim();
  const isEditingOutbox=Boolean(S.editOutbox);
  const isEditingAny=Boolean(S.edit||isEditingOutbox);
  const analysisText=(!isEditingAny&&S.sheetVoiceSplitDone&&S.sheetRawInput&&!S.sheetTitleEdited)?S.sheetRawInput:txt;
  sb.classList.toggle('on',txt.length>0);

  if(!S.pv)S.pv=Object.assign({touched:false,titleManual:false},classify(analysisText));
  else if(!S.pv.touched&&!isEditingAny){
    const keep=S.pv.titleManual?S.pv.title:null;
    S.pv=Object.assign({touched:false,titleManual:!!keep,title:keep},classify(analysisText));
  }
  pv.classList.add('show');
  const g=S.pv,today=TODAY();
  const dl=g.date===today?'امروز':g.date===addDays(today,1)?'فردا':fa(`${WD[wdIndex(g.date)]} ${jdate(g.date)}`);
  document.getElementById('task-time').value=g.time||'';
  const parts=(g.time||':').split(':');document.getElementById('task-hour').value=parts[0]?fa(parts[0]):'';document.getElementById('task-minute').value=parts[1]?fa(parts[1]):'';
  document.getElementById('task-no-time').setAttribute('aria-pressed',String(!g.time));
  const scheduleIcon=path=>`<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="${path}"/></svg>`;
  const teammates=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teammates))?TEAM.teammates:[];
  const teams=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teams))?TEAM.teams:[];
  const teamProjects=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teamProjects))?TEAM.teamProjects:[];
  if(!isEditingAny&&!S.sheetAssigneeManual){
    const prepMention=typeof analyzeAssigneeMention==='function'
      ? analyzeAssigneeMention(analysisText,teammates,{allowBare:false})
      : (typeof assigneeMention==='function'?assigneeMention(analysisText,teammates,{allowBare:false}):{status:'none',match:null,candidates:[],matchedText:''});
    if(!applyDetectedAssigneeMention(prepMention)){
      const tMention=typeof teamMention==='function'?teamMention(analysisText,teams):{status:'none',match:null,candidates:[],includeSelfHint:false};
      if(tMention.status==='matched'){
        S.sheetAssignee=null;S.sheetAssignees=[];S.sheetAssigneeAmbiguous=null;
        S.sheetAssigneeTeam=tMention.match;S.sheetAssigneeTeamAmbiguous=null;
        if(!S.sheetIncludeSelfManual)S.sheetIncludeSelf=Boolean(tMention.includeSelfHint);
      }else if(tMention.status==='ambiguous'){
        S.sheetAssignee=null;S.sheetAssignees=[];S.sheetAssigneeAmbiguous=null;
        S.sheetAssigneeTeam=null;S.sheetAssigneeTeamAmbiguous=tMention.candidates;
        if(!S.sheetIncludeSelfManual)S.sheetIncludeSelf=Boolean(tMention.includeSelfHint);
      }else{
        S.sheetAssigneeTeam=null;S.sheetAssigneeTeamAmbiguous=null;
        const bareMention=typeof analyzeAssigneeMention==='function'
          ? analyzeAssigneeMention(analysisText,teammates,{allowBare:true})
          : (typeof assigneeMention==='function'?assigneeMention(analysisText,teammates,{allowBare:true}):{status:'none',match:null,candidates:[],matchedText:''});
        if(!applyDetectedAssigneeMention(bareMention)){
          S.sheetAssignee=null;S.sheetAssignees=[];S.sheetAssigneeAmbiguous=null;
          S.sheetIncludeSelf=false;S.sheetIncludeSelfManual=false;
        }
      }
    }
  }
  const selectedAssignees=selectedSheetAssignees();
  const isDelegating=Boolean(isEditingOutbox||selectedAssignees.length||S.sheetAssigneeTeam);
  const targetTeamId=isEditingOutbox?(S.editOutbox.teamId||''):(selectedAssignees.length?selectedAssignees[0].teamId:(S.sheetAssigneeTeam?S.sheetAssigneeTeam.id:''));
  const scopedTeamProjects=targetTeamId?teamProjects.filter(p=>p.teamId===targetTeamId):[];
  if(isDelegating){
    if(S.sheetProjectManual){
      if(S.sheetTeamProject&&S.sheetTeamProject.teamId!==targetTeamId)S.sheetTeamProject=null;
    }else{
      const matchedTpId=scopedTeamProjects.length?projectMention(analysisText,scopedTeamProjects):'';
      S.sheetTeamProject=matchedTpId?(scopedTeamProjects.find(p=>p.id===matchedTpId)||null):null;
      S.sheetProject='';
    }
  }else if(!S.sheetProjectManual){
    const personalId=projectMention(analysisText,S.projects||[]);
    if(personalId){
      S.sheetProject=personalId;
      S.sheetTeamProject=null;
    }else if(teamProjects.length){
      const tpId=projectMention(analysisText,teamProjects);
      S.sheetTeamProject=tpId?(teamProjects.find(p=>p.id===tpId)||null):null;
      S.sheetProject='';
    }else{
      S.sheetProject='';
      S.sheetTeamProject=null;
    }
  }
  const project=!isDelegating?(S.projects||[]).find(item=>item.id===S.sheetProject):null;
  const activeTeamProject=isDelegating
    ?(S.sheetTeamProject&&S.sheetTeamProject.teamId===targetTeamId?S.sheetTeamProject:null)
    :(!project&&S.sheetTeamProject?(teamProjects.find(p=>p.id===S.sheetTeamProject.id)||(TEAM?.token?null:S.sheetTeamProject)):null);
  const shownProject=project||activeTeamProject;
  const projectIcon=shownProject
    ? `<i class="project-color-dot" style="--project-color:${projectColor(shownProject.color)}" aria-hidden="true"></i>`
    : scheduleIcon('M3 7V5h6l2 2h10v12H3z');
  const showProjectChip=!isDelegating||scopedTeamProjects.length>0;
  let assigneeChip='';
  let includeSelfChip='';
  if(!isEditingOutbox){
    const ambNames=Array.isArray(S.sheetAssigneeAmbiguous)?[...new Set(S.sheetAssigneeAmbiguous.map(c=>c.displayName).filter(Boolean))]:[];
    const ambTeams=Array.isArray(S.sheetAssigneeTeamAmbiguous)?S.sheetAssigneeTeamAmbiguous:[];
    const distinctTeamIds=new Set(selectedAssignees.map(a=>String(a?.teamId||'')).filter(Boolean));
    const assigneeLabel=selectedAssignees.length>1
      ? distinctTeamIds.size>1
        ? `${fa(selectedAssignees.length)} نفر (${fa(distinctTeamIds.size)} تیم)`
        : `${selectedAssignees.length===2?`${esc(selectedAssignees[0].displayName)}، ${esc(selectedAssignees[1].displayName)}`:`${fa(selectedAssignees.length)} نفر`} (${esc(teamTitleName(selectedAssignees[0].teamName||'تیم'))})`
      : selectedAssignees.length===1
        ? `${esc(selectedAssignees[0].displayName)} (${esc(selectedAssignees[0].teamName||'تیم')})`
        : S.sheetAssigneeTeam
          ? `کل تیم ${esc(teamTitleName(S.sheetAssigneeTeam.name))}`
          : ambNames.length
            ? (ambNames.length===1?`انتخاب ${esc(ambNames[0])} (چند تیم)`:'انتخاب هم‌تیمی (چند مورد)')
            : ambTeams.length
              ? `انتخاب تیم (${fa(ambTeams.length)} مورد)`
              : 'برای خودم';
    const assigneeClass=(selectedAssignees.length||S.sheetAssigneeTeam)?'c-inf sheet-assignee-on':((ambNames.length||ambTeams.length)?'c-rem sheet-assignee-ambiguous':'c-nu');
    assigneeChip=`<button type="button" class="chip ${assigneeClass}" data-f="assignee">${scheduleIcon('M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8')}<span>${assigneeLabel}</span></button>`;
    if(S.sheetAssigneeTeam||selectedAssignees.length>=1){
      includeSelfChip=`<button type="button" class="chip ${S.sheetIncludeSelf?'c-inf sheet-assignee-on':'c-nu'}" data-f="includeSelf" aria-pressed="${Boolean(S.sheetIncludeSelf)}"><span>${S.sheetIncludeSelf?'✓ خودم هم هستم':'خودم هم هستم'}</span></button>`;
    }
  }else if(isEditingOutbox){
    const extraList=Array.isArray(S.editOutbox.extraRecipients)?S.editOutbox.extraRecipients:[];
    const extraCount=extraList.length;
    const targetLabel=S.editOutbox.kind==='batch'
      ? `تیم ${esc(teamTitleName(S.editOutbox.teamName||'تیم'))} · ${fa((S.editOutbox.count||0)+extraCount)} نفر`
      : extraCount>0
        ? `${esc(S.editOutbox.toName||'هم‌تیمی')} + ${fa(extraCount)} نفر`
        : `${esc(S.editOutbox.toName||'هم‌تیمی')} (${esc(teamTitleName(S.editOutbox.teamName||'تیم'))})`;
    assigneeChip=`<button type="button" class="chip c-inf sheet-assignee-on" data-f="outboxTarget">${scheduleIcon('M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8')}<span>${targetLabel}</span></button>`;
    includeSelfChip=`<button type="button" class="chip ${S.sheetIncludeSelf?'c-inf sheet-assignee-on':'c-nu'}" data-f="includeSelf" aria-pressed="${Boolean(S.sheetIncludeSelf)}"><span>${S.sheetIncludeSelf?'✓ خودم هم هستم':'خودم هم هستم'}</span></button>`;
  }
  let prerequisiteChip='';
  if(S.edit&&!isEditingOutbox&&typeof allTaskPrerequisiteDisplayItems==='function'){
    const editedTask=byId(S.edit);
    const pItems=editedTask?allTaskPrerequisiteDisplayItems(editedTask):[];
    const openCount=pItems.filter(x=>!x.done).length;
    const pLabel=!pItems.length?'بدون پیش‌نیاز':openCount?`پیش‌نیاز (${fa(openCount)} باز)`:`پیش‌نیاز (${fa(pItems.length)})`;
    const pClass=!pItems.length?'c-nu':openCount?'c-prog':'c-rem';
    prerequisiteChip=`<button type="button" class="chip ${pClass}" data-f="prerequisite">${scheduleIcon('M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71')}<span>${pLabel}</span></button>`;
  }
  const remChip=(!isDelegating&&g.time)
    ? `<button type="button" class="chip ${S.sheetReminderMinutes===null?'c-nu':'c-rem'}" data-f="reminder">${scheduleIcon('M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0')}<span>${formatReminderLead(S.sheetReminderMinutes)}</span></button>`
    : '';
  pc.innerHTML=
    `<button class="chip c-nu" data-f="date">${scheduleIcon('M5 5h14v16H5zM8 3v4m8-4v4M5 10h14')}<span>${dl}</span></button>`+
    remChip+
    (showProjectChip?`<button type="button" class="chip c-nu sheet-project" data-f="project" aria-haspopup="dialog">${projectIcon}<span>${shownProject?esc(shownProject.name):'بدون پروژه'}</span></button>`:'')+
    (isDelegating?'':`<button class="chip c-inf" data-f="rep">${scheduleIcon('M20 7H8a5 5 0 0 0-5 5m17-9v4h-4M4 17h12a5 5 0 0 0 5-5M4 21v-4h4')}<span>${g.rep?repLabel(g):'بدون تکرار'}</span></button>`)+
    assigneeChip+includeSelfChip+prerequisiteChip;
  document.getElementById('schedule-extra').innerHTML=(!isDelegating&&g.rep)?`<button class="chip c-inf" data-f="until">${g.until?'تا '+fa(jdate(g.until)):'بدون پایان'}</button>`:'';
  document.querySelectorAll('#schedule-extra [data-f]').forEach(b=>b.onclick=()=>picker(b.dataset.f));
  pc.querySelectorAll('[data-f]').forEach(b=>b.onclick=()=>picker(b.dataset.f));
  const mentionTeammates=(!isEditingAny&&(!S.sheetAssigneeManual||selectedAssignees.length||S.sheetAssigneeAmbiguous?.length))?teammates:undefined;
  const mentionTeams=(!isEditingAny&&!selectedAssignees.length&&!S.sheetAssigneeAmbiguous?.length&&(!S.sheetAssigneeManual||S.sheetAssigneeTeam||S.sheetAssigneeTeamAmbiguous?.length))?teams:undefined;
  if(aiSplitBtn){
    const words=txt.split(/\s+/).filter(Boolean).length;
    aiSplitBtn.hidden=Boolean(isEditingAny||S.sheetVoiceSplitDone||(words<6&&!/\s(?:نکته|توضیح|توضیحات|ضمناً|ضمنا|راستی|یادت\s*نره|فراموش\s*نکن|جزئیات)[:：\s]/.test(txt)));
  }
}
function applyAiParsedTaskFields(ai,classified){
  if(!ai||S.sheetTitleEdited||S.sheetNoteManual)return;
  if(ai.title)dr.value=ai.title;
  setNoteBoxValue(ai.note||'',Boolean(ai.note));
  if(!S.pv)S.pv=Object.assign({touched:true},classified||{});
  S.pv.title=dr.value;
  S.pv.titleManual=true;
  if(ai.date&&/^\d{4}-\d{2}-\d{2}$/.test(ai.date)&&!classified?.meta?.explicitDate){
    S.pv.date=ai.date;
  }
  if(ai.time&&!classified?.time){
    S.pv.time=ai.time;
    S.pv.s=slotOfTime(ai.time);
  }
  if(ai.includeSelf&&!S.sheetIncludeSelfManual&&(S.sheetAssigneeTeam||selectedSheetAssignees().length>1)){
    S.sheetIncludeSelf=true;
  }
  S.pv.touched=true;
  updatePv();
}
function applyTranscriptSplit(rawText,{useAi=false,lockMetadata=true}={}){
  const txt=String(rawText||'').trim();
  if(!txt)return null;
  const teammates=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teammates))?TEAM.teammates:[];
  const teams=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teams))?TEAM.teams:[];
  const classified=classify(txt);
  S.pv=Object.assign({},S.pv||{},{
    c:classified.c,s:classified.s,p:classified.p,rep:classified.rep||null,every:classified.every||null,until:classified.until||null,
    date:classified.date,time:classified.time||null,meta:classified.meta,touched:false,titleManual:false,
  });
  S.sheetAssigneeManual=false;
  S.sheetProjectManual=false;
  dr.value=txt;
  updatePv();
  const selectedAssignees=selectedSheetAssignees();
  const isEditingAny=Boolean(S.edit||S.editOutbox);
  const mentionTeammates=(!isEditingAny&&(!S.sheetAssigneeManual||selectedAssignees.length||S.sheetAssigneeAmbiguous?.length))?teammates:undefined;
  const mentionTeams=(!isEditingAny&&!selectedAssignees.length&&!S.sheetAssigneeAmbiguous?.length&&(!S.sheetAssigneeManual||S.sheetAssigneeTeam||S.sheetAssigneeTeamAmbiguous?.length))?teams:undefined;
  const split=typeof splitTaskText==='function'?splitTaskText(txt,mentionTeammates,mentionTeams):{title:titleFrom(txt,mentionTeammates,mentionTeams),note:''};
  dr.value=split.title||txt;
  if(!S.sheetNoteManual)setNoteBoxValue(split.note||'',Boolean(split.note));
  S.sheetRawInput=txt;
  S.sheetVoiceSplitDone=true;
  S.sheetTitleEdited=false;
  S.sheetNoteManual=false;
  S.pv.title=dr.value;
  S.pv.titleManual=true;
  if(lockMetadata){
    S.pv.touched=true;
    S.sheetAssigneeManual=Boolean(selectedAssignees.length||S.sheetAssigneeTeam||S.sheetAssigneeAmbiguous?.length||S.sheetAssigneeTeamAmbiguous?.length);
    S.sheetProjectManual=Boolean(S.sheetProject||S.sheetTeamProject);
  }
  updatePv();
  if(useAi&&typeof parseTaskWithAi==='function'){
    const seq=++S.sheetAiSeq;
    setAiSplitStatus('✨ در حال مرتب‌سازی...');
    Promise.resolve(parseTaskWithAi(txt)).then(ai=>{
      if(!ai||!ov.classList.contains('show')||seq!==S.sheetAiSeq)return;
      applyAiParsedTaskFields(ai,classified);
    }).catch(()=>{}).finally(()=>{
      if(seq===S.sheetAiSeq)setAiSplitStatus('');
    });
  }
  return classified;
}
if(noteToggle)noteToggle.onclick=()=>{
  const opening=Boolean(noteWrap&&noteWrap.hidden);
  if(opening){setNoteBoxValue(noteEl?.value||'',true);if(noteEl&&typeof noteEl.focus==='function')noteEl.focus()}
  else if(!(noteEl?.value||'').trim())setNoteBoxValue('',false);
};
const subtasksToggleBtn=document.getElementById('subtasks-toggle');
if(subtasksToggleBtn)subtasksToggleBtn.onclick=()=>{
  const wrap=document.getElementById('subtasks-box-wrap');
  const opening=Boolean(wrap&&wrap.hidden);
  renderSheetSubtasksEditor({open:opening});
  if(opening){
    const inp=document.querySelector('#sheet-subtasks-editor [data-st-input]');
    if(inp&&typeof inp.focus==='function')inp.focus();
  }
};
if(noteEl)noteEl.addEventListener('input',()=>{
  S.sheetNoteManual=true;
  const hasVal=Boolean((noteEl.value||'').trim());
  if(!hasVal&&!dr.value.trim()){
    S.sheetRawInput='';
    S.sheetVoiceSplitDone=false;
    S.sheetTitleEdited=false;
    S.sheetAiSeq=(S.sheetAiSeq||0)+1;
    setAiSplitStatus('');
  }
  if(noteToggle){noteToggle.hidden=hasVal;noteToggle.textContent=hasVal?'':'بستن یادداشت'}
});
if(aiSplitBtn)aiSplitBtn.onclick=()=>{
  const raw=[(!S.sheetTitleEdited&&dr.value.trim()&&S.sheetRawInput)||dr.value.trim(),noteEl?.value?.trim()].filter(Boolean).join(' ').trim();
  if(raw)applyTranscriptSplit(raw,{useAi:true,lockMetadata:true});
};
dr.addEventListener('input',()=>{
  const val=dr.value||'';
  const trimmed=val.trim();
  const hasNote=Boolean((noteEl?.value||'').trim());
  S.sheetRawInput='';
  if(!trimmed){
    S.sheetVoiceSplitDone=false;
    S.sheetAiSeq=(S.sheetAiSeq||0)+1;
    setAiSplitStatus('');
    if(!hasNote){
      S.sheetTitleEdited=false;
      S.sheetNoteManual=false;
      if(!S.edit&&!S.editOutbox)S.pv=null;
    }else{
      S.sheetTitleEdited=true;
    }
    updatePv();
    return;
  }
  S.sheetTitleEdited=true;
  if(S.sheetVoiceSplitDone&&S.pv&&!S.pv.touched)S.pv.touched=true;
  if(!S.edit&&!S.editOutbox&&!S.sheetVoiceSplitDone&&!S.sheetNoteManual){
    if(/\r?\n/.test(val)||/\s(?:نکته(?:\s*اینکه)?|توضیح(?:\s*اینکه)?|توضیحات|ضمناً|ضمنا|راستی|یادت\s*نره(?:\s*که)?|فراموش\s*نکن(?:\s*که)?|جزئیات)\s*[:：]\s*\S/.test(val)){
      applyTranscriptSplit(val,{useAi:false,lockMetadata:true});
      return;
    }
  }
  updatePv();
});
document.getElementById('task-time').onchange=e=>{
  if(!S.pv)S.pv=Object.assign({touched:false,titleManual:false},classify(dr.value.trim()));
  S.pv.time=e.target.value||null;if(S.pv.time)S.pv.s=slotOfTime(S.pv.time);
  S.pv.touched=true;updatePv();
};

function setTaskClock(part,value,delta=0){
  const g=S.pv||(S.pv=Object.assign({touched:false},classify(dr.value.trim())));
  const [h,m]=(g.time||'00:00').split(':').map(Number),limit=part==='hour'?24:60;
  const digits=String(value).replace(/[۰-۹]/g,c=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c));
  if(!delta&&!/^\d{1,2}$/.test(digits)){toast('ساعت یا دقیقه معتبر وارد کن.');updatePv();return}
  const v=delta?((part==='hour'?h:m)+delta+limit)%limit:Number(digits);
  if(v<0||v>=limit){toast(part==='hour'?'ساعت باید بین ۰ و ۲۳ باشد.':'دقیقه باید بین ۰ و ۵۹ باشد.');updatePv();return}
  g.time=String(part==='hour'?v:h).padStart(2,'0')+':'+String(part==='minute'?v:m).padStart(2,'0');g.s=slotOfTime(g.time);g.touched=true;updatePv();
}
document.querySelectorAll('[data-time-step]').forEach(b=>b.onclick=()=>setTaskClock(b.dataset.timePart,'',+b.dataset.timeStep));
for(const part of ['hour','minute'])document.getElementById('task-'+part).onchange=e=>setTaskClock(part,e.target.value);
document.getElementById('task-no-time').onclick=()=>{S.pv.time=null;S.pv.touched=true;updatePv()};

/* ورود صوتی فقط متن را پر می‌کند؛ تحلیل و ذخیره دقیقاً همان مسیر ورود متنی است. */
const mic=document.getElementById('voice-input');
let cancelTaskVoice=()=>{};
if(mic){
  const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  const canMedia=typeof createAudioVoiceCapture==='function'&&typeof supportsMediaAudioCapture==='function'&&supportsMediaAudioCapture();
  const isAppleMobile=typeof isIosBrowser==='function'&&isIosBrowser();
  if(!SpeechRecognition&&!canMedia){mic.disabled=true;mic.title='تشخیص گفتار در این مرورگر پشتیبانی نمی‌شود'}
  else{
    let recognition=null, retryTimer=null, mediaCapture=null, forceMedia=Boolean(isAppleMobile&&canMedia), listening=false, silentEnds=0, voiceTranscript='';
    const runAiOnVoice=()=>{
      const full=voiceTranscript.trim();
      if(full&&typeof applyTranscriptSplit==='function')applyTranscriptSplit(full,{useAi:true,lockMetadata:true});
    };
    const finish=()=>{
      listening=false;
      clearTimeout(retryTimer);
      retryTimer=null;
      recognition=null;
      mediaCapture=null;
      mic.disabled=false;
      mic.classList.remove('listening');
      mic.setAttribute('aria-label','ضبط صدا');
    };
    const startMedia=(seedRaw)=>{
      listening=true;
      mic.disabled=false;
      mic.classList.add('listening');
      mic.setAttribute('aria-label','پایان ضبط');
      if(typeof setAiSplitStatus==='function')setAiSplitStatus('🎙️ در حال دسترسی به میکروفون...');
      mediaCapture=createAudioVoiceCapture({
        mode:'task',
        onListening:()=>{if(typeof setAiSplitStatus==='function')setAiSplitStatus('🎙️ در حال ضبط... پس از صحبت دوباره بزن')},
        onProcessing:()=>{
          listening=false;
          mic.disabled=true;
          mic.classList.remove('listening');
          mic.setAttribute('aria-label','ضبط صدا');
          if(typeof setAiSplitStatus==='function')setAiSplitStatus('✨ در حال تبدیل صدا به متن...');
        },
        onResult:res=>{
          finish();
          if(typeof setAiSplitStatus==='function')setAiSplitStatus('');
          const full=[seedRaw,String(res?.transcript||'').trim()].filter(Boolean).join(' ').trim();
          if(!full)return;
          voiceTranscript=full;
          if(typeof S!=='undefined')S.sheetRawInput=full;
          if(typeof applyTranscriptSplit==='function'){
            const classified=applyTranscriptSplit(full,{useAi:false,lockMetadata:true});
            if(!seedRaw&&typeof applyAiParsedTaskFields==='function')applyAiParsedTaskFields(res,classified);
          }else{
            dr.value=full;
            updatePv();
          }
        },
        onError:msg=>{
          finish();
          if(typeof setAiSplitStatus==='function')setAiSplitStatus('');
          if(msg)toast(msg,4500);
        },
        onCancel:()=>{
          finish();
          if(typeof setAiSplitStatus==='function')setAiSplitStatus('');
        },
      });
    };
    const start=()=>{
      const session=new SpeechRecognition();
      recognition=session;
      session.lang='fa-IR';
      session.continuous=!isAppleMobile;
      session.interimResults=false;
      session.maxAlternatives=1;
      session.onresult=event=>{
        if(recognition!==session)return;
        const phrases=[];
        for(let i=event.resultIndex;i<event.results.length;i++){
          if(event.results[i].isFinal)phrases.push(event.results[i][0].transcript.trim());
        }
        const text=phrases.filter(Boolean).join(' ');
        if(!text)return;
        silentEnds=0;
        voiceTranscript=[voiceTranscript.trim(),text].filter(Boolean).join(' ');
        if(typeof S!=='undefined')S.sheetRawInput=voiceTranscript;
        if(typeof applyTranscriptSplit==='function'){
          applyTranscriptSplit(voiceTranscript,{useAi:false,lockMetadata:false});
        }else{
          dr.value=[dr.value.trim(),text].filter(Boolean).join(' ');
          updatePv();
        }
      };
      session.onerror=event=>{
        if(recognition!==session||event.error==='no-speech')return;
        finish();
        if(event.error==='aborted')return;
        if((event.error==='service-not-allowed'||event.error==='language-not-supported')&&canMedia){
          forceMedia=true;
          toast('تشخیص گفتار مرورگر فعال نبود؛ یک بار دیگر روی میکروفون بزن تا با حالت جایگزین ضبط شود.',4500);
          return;
        }
        const msg=typeof speechServiceErrorMessage==='function'
          ?speechServiceErrorMessage(event.error)
          :(event.error==='not-allowed'||event.error==='service-not-allowed'
            ?'اجازه میکروفون داده نشد؛ همچنان می‌توانی تایپ کنی.'
            :'ورود صوتی قطع شد؛ دوباره امتحان کن یا تایپ کن.');
        toast(msg,4000);
      };
      session.onend=()=>{
        if(recognition!==session)return;
        recognition=null;
        if(!isAppleMobile&&listening&&silentEnds++<3){
          retryTimer=setTimeout(start,300);
        }else{
          const timedOut=listening&&!isAppleMobile;
          finish();
          runAiOnVoice();
          if(timedOut)toast('ورود صوتی پس از مکث طولانی پایان یافت. برای ادامه دوباره روی میکروفون بزن.',3500);
        }
      };
      try{session.start()}catch{
        finish();
        if(canMedia){
          forceMedia=true;
          toast('تشخیص گفتار مرورگر شروع نشد؛ دوباره روی میکروفون بزن تا با حالت جایگزین ضبط شود.',4000);
        }else{
          toast('میکروفون شروع نشد؛ ورود متنی همچنان در دسترس است.',3500);
        }
      }
    };
    cancelTaskVoice=()=>{
      const session=recognition;
      const media=mediaCapture;
      finish();
      voiceTranscript='';
      if(typeof setAiSplitStatus==='function')setAiSplitStatus('');
      if(media)try{media.cancel()}catch{}
      if(session)try{session.abort()}catch{}
    };
    startTaskVoiceExternal=({fromHold=false}={})=>{
      if(mediaCapture||listening||recognition)return false;
      const draftVal=fromHold?'':(dr?.value?.trim()||'');
      const noteVal=fromHold?'':((typeof noteEl!=='undefined'&&noteEl?.value?.trim())||'');
      const seedRaw=(!fromHold&&typeof S!=='undefined'&&!S.sheetTitleEdited&&draftVal&&S.sheetRawInput)
        ? S.sheetRawInput
        : [draftVal,noteVal].filter(Boolean).join(' ');
      if(!seedRaw&&typeof S!=='undefined'){S.sheetRawInput='';S.sheetVoiceSplitDone=false}
      voiceTranscript=seedRaw;
      if(canMedia&&(forceMedia||!SpeechRecognition)){
        startMedia(seedRaw);
        return true;
      }
      if(!SpeechRecognition)return false;
      listening=true;
      silentEnds=0;
      mic.classList.add('listening');
      mic.setAttribute('aria-label','پایان ضبط');
      start();
      return true;
    };
    stopTaskVoiceExternal=()=>{
      if(mediaCapture){
        mediaCapture.stop();
        return;
      }
      const existing=voiceTranscript.trim();
      if(existing&&typeof applyTranscriptSplit==='function'){
        S.sheetRawInput=existing;
        applyTranscriptSplit(existing,{useAi:false,lockMetadata:false});
      }else if(existing&&dr){
        dr.value=existing;
        updatePv();
      }
      if(listening){
        listening=false;
        if(recognition){try{recognition.stop()}catch{finish();runAiOnVoice()}}
        else{finish();runAiOnVoice()}
        return;
      }
      if(existing)runAiOnVoice();
    };
    mic.onclick=()=>{
      if(mediaCapture){
        mediaCapture.stop();
        return;
      }
      if(listening){
        listening=false;
        if(recognition){try{recognition.stop()}catch{finish();runAiOnVoice()}}
        else{finish();runAiOnVoice()}
        return;
      }
      if(recognition)return;
      startTaskVoiceExternal({fromHold:false});
    };
  }
}

/* --- picker --- */
const pk=document.getElementById('pick'),pkbx=pk.querySelector('.bx');
function createFollowupRetry(task,options={}){
  if(!task)return null;
  const today=TODAY();
  const date=options.date||addDays(today,1);
  const rawTime=options.time!==undefined?options.time:(task.time||'');
  const time=String(rawTime||'').trim()||null;
  const nextRound=Math.max(1,Number(task.meta?.followupRound)||1)+1;
  const extraNote=String(options.note||'').trim();
  const nextNote=extraNote||(task.note&&task.note!==task.title?task.note:task.title);
  const baseMeta={domain:taskSpace(task)};
  const proj=taskProject(task);
  if(proj)baseMeta.project=proj;
  else if(task.meta?.teamProject?.id)baseMeta.teamProject=Object.assign({},task.meta.teamProject);
  if(task.meta?.durationMin)baseMeta.durationMin=task.meta.durationMin;
  baseMeta.followupRound=nextRound;
  baseMeta.followupRootId=task.meta?.followupRootId||task.id;
  baseMeta.followupParentId=task.id;
  const nextId=Math.max(Date.now(),...S.tasks.map(x=>Number(x.id)||0))+1;
  const nextTask={
    id:nextId,
    title:task.title,
    note:nextNote,
    c:task.c,
    p:task.p,
    s:time?slotOfTime(time):task.s,
    date,
    done:false,
    rep:null,
    every:null,
    until:null,
    time,
    rem:task.p===0||Boolean(time),
    meta:baseMeta,
  };
  if(duplicateOf(nextTask)){toast('این پیگیری قبلاً برای همین زمان ثبت شده است.',4000);return null}
  if(!persistTask(nextTask))return null;
  pk._onDismiss=null;pk.classList.remove('show');
  S.awaitingFollowup=false;S.followupParent=null;S.onboardingGuide=null;
  render();
  const whenLbl=date===today?'امروز':date===addDays(today,1)?'فردا':fa(`${WD[wdIndex(date)]} ${jdate(date)}`);
  toast(`پیگیری ${fa(nextRound)} برای ${whenLbl} ثبت شد.`,3500);
  return nextTask;
}

function followupRetryPicker(task,undoCtx={}){
  const today=TODAY();
  const tomorrow=addDays(today,1);
  const nextRound=Math.max(1,Number(task?.meta?.followupRound)||1)+1;
  let pickDate=tomorrow;
  let pickTime=task?.time||'';
  let pickNote='';
  const draw=(anchor=pickDate)=>{
    const parts=jparts(anchor),first=addDays(anchor,1-parts.d),last=endOfJMonth(anchor),selectedLabel=fa(WD[wdIndex(pickDate)]+' '+jdate(pickDate));
    let calendar='<div class="mgrid">'+WDS.map(w=>'<div class="mwd">'+w+'</div>').join('');
    for(let i=0;i<wdIndex(first);i++)calendar+='<div class="mcell blank"></div>';
    for(let day=first;day<=last;day=addDays(day,1))calendar+=`<button type="button" class="mcell ${day===pickDate?'on':''}" data-fup-cal="${day}" aria-label="${fa(WD[wdIndex(day)]+' '+jdate(day))}" ${day<today?'disabled':''}>${fa(jparts(day).d)}</button>`;
    calendar+='</div>';
    pkbx.innerHTML=`<div class="clarify-kicker">پیگیری نوبت ${fa(nextRound)}</div>
      <h4>زمان پیگیری «${esc(task.title)}»</h4>
      <div class="defer-calendar followup-calendar"><p class="defer-selected">${selectedLabel}</p>
        <div class="mhead"><button type="button" class="mnav" data-fup-month="${addDays(first,-1)}" aria-label="ماه قبل">›</button><b>${JM[parts.m-1]}</b><button type="button" class="mnav" data-fup-month="${addDays(last,1)}" aria-label="ماه بعد">‹</button></div>${calendar}
      </div>
      <div class="followup-fields">
        <div class="followup-time-row"><label for="followup-time">ساعت پیگیری (اختیاری)</label><input id="followup-time" class="team-input" type="time" step="60" value="${esc(pickTime)}"></div>
        <textarea id="followup-note" rows="1" placeholder="یادداشت کوتاه اختیاری (مثلاً جواب نداد)">${esc(pickNote)}</textarea>
        <div class="clarify-actions">
          <button type="button" id="followup-back">بازگشت</button>
          <button type="button" id="followup-save">ثبت پیگیری نوبت ${fa(nextRound)}</button>
        </div>
      </div>`;
    const timeEl=pkbx.querySelector('#followup-time');
    const noteEl=pkbx.querySelector('#followup-note');
    if(timeEl)timeEl.onchange=()=>{pickTime=timeEl.value};
    if(noteEl)noteEl.oninput=()=>{pickNote=noteEl.value};
    pkbx.querySelectorAll('[data-fup-day],[data-fup-cal]').forEach(b=>b.onclick=()=>{
      pickTime=timeEl?timeEl.value:pickTime;pickNote=noteEl?noteEl.value:pickNote;
      pickDate=b.dataset.fupDay||b.dataset.fupCal;draw(pickDate);
    });
    pkbx.querySelectorAll('[data-fup-month]').forEach(b=>b.onclick=()=>{
      pickTime=timeEl?timeEl.value:pickTime;pickNote=noteEl?noteEl.value:pickNote;
      draw(b.dataset.fupMonth);
    });
    pkbx.querySelector('#followup-back').onclick=()=>askFollowupTask(task,undoCtx);
    pkbx.querySelector('#followup-save').onclick=()=>{
      createFollowupRetry(task,{
        date:pickDate,
        time:timeEl?timeEl.value:pickTime,
        note:noteEl?noteEl.value:pickNote,
      });
    };
  };
  draw();
}

function askFollowupTask(task,undoCtx={}){
  S.awaitingFollowup=true;
  pk.classList.remove('cat-mode');pkbx.classList.remove('cat-mode','memory-box');
  const finish=()=>{pk._onDismiss=null;pk.classList.remove('show');S.awaitingFollowup=false;S.followupParent=null;render()};
  pk._onDismiss=finish;
  const canRetry=Boolean(task&&!task.meta?.delegated&&!task.meta?.advisorStudy);
  const unlockedList=Array.isArray(undoCtx?.unlocked)?undoCtx.unlocked.filter(Boolean):[];
  const unlockedHtml=unlockedList.length
    ?`<div class="followup-unlocked">${unlockedList.length===1?`پیش‌نیاز انجام شد؛ «${esc(unlockedList[0])}» آماده انجام است.`:`پیش‌نیاز انجام شد؛ ${fa(unlockedList.length)} کار آماده انجام شدند.`}</div>`
    :'';
  const head=`<button type="button" class="followup-undo" id="followup-undo" aria-label="برگرداندن تیک کار">×</button><h4 class="followup-title">کار انجام شد <span class="followup-check">✓</span></h4><div class="followup-task-name">${esc(task?.title||'')}</div>${unlockedHtml}`;
  if(canRetry){
    pkbx.innerHTML=head+'<div class="followup-row"><button class="op" id="followup-tomorrow">پیگیری فردا</button><button class="op" id="followup-pick">پیگیری روز دیگر</button></div><div class="followup-row"><button class="op" id="followup-yes">ثبت کار بعدی</button><button class="op" id="followup-no">پیشنهاد بعدی</button></div>';
    pkbx.querySelector('#followup-tomorrow').onclick=()=>createFollowupRetry(task,{date:addDays(TODAY(),1)});
    pkbx.querySelector('#followup-pick').onclick=()=>followupRetryPicker(task,undoCtx);
  }else{
    pkbx.innerHTML=head+'<div class="followup-row"><button class="op" id="followup-yes">ثبت کار بعدی</button><button class="op" id="followup-no">پیشنهاد بعدی</button></div>';
  }
  pkbx.querySelector('#followup-undo').onclick=()=>{
    if(task?.meta?.advisorStudy){
      const p=studyById(task.meta.studyId);
      const day=undoCtx.key||TODAY();
      if(p&&p.logs&&undoCtx.studyAmount){
        const next=(+p.logs[day]||0)-undoCtx.studyAmount;
        if(next>0)p.logs[day]=next;else delete p.logs[day];
        saveStudy();
      }
    }else if(task){
      const base=byId(task.id)||task;
      if(base.rep){
        if(base.doneOn&&undoCtx.key)delete base.doneOn[undoCtx.key];
      }else{
        base.done=false;
        if(undoCtx.prevDate)base.date=undoCtx.prevDate;
      }
      if(typeof rearmPrerequisiteWaiters==='function')rearmPrerequisiteWaiters();
      if(typeof schedulePersonalCalendarSync==='function')schedulePersonalCalendarSync(base.id);
      save();
    }
    finish();
    toast('تیک کار برگشت.',2500);
  };
  pkbx.querySelector('#followup-no').onclick=finish;
  pkbx.querySelector('#followup-yes').onclick=()=>{pk._onDismiss=null;pk.classList.remove('show');S.followupParent=task.id>0&&!task.rep&&!task.meta?.advisorStudy?task.id:null;openSheet()};
  pk.classList.add('show');
}
pk.querySelector('.bd').onclick=()=>{if(typeof pk._onDismiss==='function')pk._onDismiss();pk._onDismiss=null;pk.classList.remove('show','outbox-sheet-mode');pkbx.classList.remove('memory-box','outbox-sheet-box')};
function picker(f){
  if(f==='project'){chooseSheetProject();return}
  if(f==='assignee'){chooseSheetAssignee();return}
  if(f==='includeSelf'){S.sheetIncludeSelf=!S.sheetIncludeSelf;S.sheetIncludeSelfManual=true;updatePv();return}
  if(f==='outboxTarget'){openOutboxTargetPicker();return}
  if(f==='reminder'){
    openReminderMinutesPicker({
      title:'زمان یادآور این کار',
      current:S.sheetReminderMinutes,
      onPick:val=>{S.sheetReminderMinutes=val;if(S.pv)S.pv.touched=true;updatePv()},
    });
    return;
  }
  if(f==='prerequisite'){if(S.edit)openPrerequisitePicker(S.edit,{fromSheet:true});return}
  pk._onDismiss=null;
  pkbx.classList.remove('memory-box');
  const g=S.pv,today=TODAY();
  pk.classList.toggle('cat-mode',f==='c');
  pkbx.classList.toggle('cat-mode',f==='c');
  if(f==='date'||f==='until'){calAnchor=null;calPicker(f);return}
  let title,opts;
  if(f==='c'){
    pkbx.innerHTML=`<h4>دسته را انتخاب کن</h4><div class="cat-picker">${CATS.map((c,i)=>
      `<button class="cat-choice ${i===g.c?'on':''}" data-i="${i}" style="--cat-color:${col(c.h)};--cat-bg:${col(c.h,.13)}" aria-label="${c.name}">
        <span class="cat-choice-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${c.ic}"/></svg></span>
        <span>${c.name}</span>
      </button>`).join('')}</div>`;
    pkbx.querySelectorAll('.cat-choice').forEach(b=>b.onclick=()=>{
      g.c=+b.dataset.i;g.touched=true;pk.classList.remove('show');updatePv();
    });
    pk.classList.add('show');return;
  }
  else if(f==='s'){title='زمان روز';opts=SLOTS.map((s,i)=>({v:i,l:s,on:i===g.s}))}
  else if(f==='p'){title='اولویت';opts=PRI.map((s,i)=>({v:i,l:s,on:i===g.p}))}
  else if(f==='rep'){title='تکرار';opts=REPS.map((r,i)=>({v:i,l:r===REP_H?`هر چند ساعت یک‌بار (مثل دارو)`:(r||'بدون تکرار'),on:(g.rep||null)===r}))}
  else if(f==='every'){title='هر چند ساعت یک‌بار؟';
        opts=EVERY_OPTS.map(n=>({v:n,l:`هر ${fa(n)} ساعت — روزی ${fa(Math.round(24/n))} نوبت`,on:(g.every||8)===n}))}
  else if(f==='time'){
    pkbx.innerHTML=`<h4>ساعت دقیق</h4><div class="time-exact">
      <label for="exact-time">ساعت و دقیقه را انتخاب کن</label>
      <input id="exact-time" type="time" step="60" value="${g.time||''}">
      <div><button class="b-nu" data-no-time="1">بدون ساعت</button><button class="b-gold" data-save-time="1">تأیید ساعت</button></div>
    </div>`;
    const input=pkbx.querySelector('#exact-time');
    pkbx.querySelector('[data-no-time]').onclick=()=>{g.time=null;g.touched=true;pk.classList.remove('show');updatePv()};
    pkbx.querySelector('[data-save-time]').onclick=()=>{
      if(!input.value){toast('ساعت و دقیقه را انتخاب کن.',2500);return}
      g.time=input.value;const hh=+g.time.split(':')[0];g.s=hh<12?0:(hh<18?1:2);
      g.touched=true;pk.classList.remove('show');updatePv();
    };
    pk.classList.add('show');setTimeout(()=>input.focus(),40);return;
  }
  else{title='روز';opts=[];for(let i=0;i<15;i++){const d=addDays(today,i);
        opts.push({v:d,l:i===0?'امروز':i===1?'فردا':fa(`${WD[wdIndex(d)]} ${jdate(d)}`),on:d===g.date})}}
  pkbx.innerHTML=`<h4>${title}</h4>`+opts.map((o,i)=>
    `<button class="op ${o.on?'on':''}" data-i="${i}">${o.color?`<span class="d5" style="width:7px;height:7px;border-radius:99px;background:${o.color}"></span>`:''}${o.l}</button>`).join('');
  pkbx.querySelectorAll('.op').forEach((b,i)=>b.onclick=()=>{
    const val=opts[i].v;
    if(f==='rep'){
      g.rep=REPS[val];
      if(g.rep===REP_H){if(!g.every)g.every=8;g.touched=true;updatePv();return picker('every')}
    }
    else if(f==='every')g.every=val;
    else g[f]=val;
    g.touched=true;pk.classList.remove('show');updatePv();
  });
  pk.classList.add('show');
}

/* --- pick an exact day from a Jalali calendar --- */
let calAnchor=null;
function calPicker(f){
  const g=S.pv,today=TODAY();
  const cur=(f==='until'?g.until:g.date)||today;
  if(!calAnchor)calAnchor=cur;
  const jb=jparts(calAnchor);
  const first=addDays(calAnchor,-(jb.d-1));
  const days=[];let d=first;
  while(days.length<32&&jparts(d).m===jb.m){days.push(d);d=addDays(d,1)}
  const prev=addDays(first,-1),next=addDays(days[days.length-1],1);
  const endWeek=addDays(weekStart(today),6),nextWeek=addDays(endWeek,1);
  const quick=f==='date'?`<div class="date-quick">
      <button data-quick="${today}" class="${cur===today?'on':''}">امروز</button>
      <button data-quick="${addDays(today,1)}" class="${cur===addDays(today,1)?'on':''}">فردا</button>
      <button data-quick="${endWeek}" class="${cur===endWeek?'on':''}">آخر این هفته</button>
      <button data-quick="${nextWeek}" class="${cur===nextWeek?'on':''}">شنبه آینده</button>
    </div>`:`<div class="date-quick one"><button data-no-end="1" class="${!g.until?'on':''}">بدون پایان؛ همیشه تکرار شود</button></div>`;
  let h=`<h4>${f==='until'?'تکرار تا کدام روز؟':'کار برای کدام روز؟'}</h4>${quick}
    <div class="mhead" style="margin:2px 0 6px">
      <button class="mnav" data-cal="${prev}">›</button>
      <b>${JM[jb.m-1]} ${fa(jb.y)}</b>
      <button class="mnav" data-cal="${next}">‹</button>
    </div><div class="mgrid">`+WDS.map(w=>`<div class="mwd">${w}</div>`).join('');
  for(let i=0;i<wdIndex(first);i++)h+='<div class="mcell blank"></div>';
  days.forEach(x=>{
    h+=`<button class="mcell ${x===cur?'on':''} ${x===today?'today':''}" data-pick="${x}"><span>${fa(jparts(x).d)}</span></button>`;
  });
  h+='</div>';
  pkbx.innerHTML=h;
  pkbx.querySelectorAll('[data-quick]').forEach(b=>b.onclick=()=>{
    g.date=b.dataset.quick;g.touched=true;calAnchor=null;pk.classList.remove('show');updatePv();
  });
  const noEnd=pkbx.querySelector('[data-no-end]');
  if(noEnd)noEnd.onclick=()=>{g.until=null;g.touched=true;calAnchor=null;pk.classList.remove('show');updatePv()};
  pkbx.querySelectorAll('[data-cal]').forEach(b=>b.onclick=()=>{calAnchor=b.dataset.cal;calPicker(f)});
  pkbx.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>{
    const v=b.dataset.pick;
    if(f==='until')g.until=v;else g.date=v;
    g.touched=true;calAnchor=null;pk.classList.remove('show');updatePv();
  });
  pk.classList.add('show');
}

/* --- how much did you read? (in-app, instead of prompt) --- */
function amountPicker(id){
  pk._onDismiss=null;
  const p=studyById(id);if(!p)return;
  const max=studyRemaining(p);if(!max)return;
  const st=studyStats(p),unit=p.mode==='page'?'صفحه':'فصل';
  const vals=[];
  const push=n=>{n=Math.min(max,Math.round(n));if(n>0&&!vals.includes(n))vals.push(n)};
  if(st.target)push(st.target);
  [1,2,3,5,10,15,20,25,30,40,50,75,100].forEach(push);
  push(max);
  vals.sort((a,b)=>a-b);
  pkbx.innerHTML=`<h4>چقدر خواندی؟ (حداکثر ${fa(max)} ${unit})</h4>`+
    vals.map((n,i)=>`<button class="op" data-i="${i}">${fa(n)} ${unit}${n===st.target?' — سهمِ امروز':''}${n===max?' — تا آخر کتاب':''}</button>`).join('');
  pkbx.querySelectorAll('.op').forEach((b,i)=>b.onclick=()=>{
    pk.classList.remove('show');addStudyProgress(id,vals[i]);
  });
  pk.classList.add('show');
}

function clarificationPicker(t,q,entry){
  if(!t||!q||!entry)return;
  pkbx.classList.remove('memory-box');
  const dismiss=()=>{if(skipClarification(t,entry.id)){save();toast('کار ثبت شد؛ فعلاً بدون پاسخ ادامه می‌دهیم.',2600)}};
  pk.classList.remove('cat-mode');pkbx.classList.remove('cat-mode');pk._onDismiss=dismiss;
  pkbx.innerHTML=`<div class="clarify-kicker">یک سؤال کوتاه و اختیاری</div><h4>${esc(q.question)}</h4><div class="clarify-note">کار همین حالا ثبت شده؛ پاسخ فقط کمک می‌کند پیشنهادهای همین کار دقیق‌تر شوند.</div>
    <textarea id="clarify-answer" rows="3" placeholder="${esc(q.placeholder||'پاسخت را کوتاه بنویس')}"></textarea>
    <div class="clarify-actions"><button data-clarify-skip="1">فعلاً نه</button><button data-clarify-save="1">ثبت پاسخ</button></div>`;
  const input=pkbx.querySelector('#clarify-answer');
  pkbx.querySelector('[data-clarify-skip]').onclick=()=>{pk._onDismiss=null;dismiss();pk.classList.remove('show')};
  pkbx.querySelector('[data-clarify-save]').onclick=()=>{
    if(!input.value.trim()){toast('یک پاسخ کوتاه بنویس یا «فعلاً نه» را بزن.',2600);input.focus();return}
    if(answerClarification(t,entry.id,input.value)){save();pk._onDismiss=null;pk.classList.remove('show');render();toast('پاسخ به زمینه همین کار اضافه شد.',2800)}
  };
  pk.classList.add('show');setTimeout(()=>input.focus(),80);
}

function userMemoryPicker(){
  pk._onDismiss=null;pk.classList.remove('cat-mode');pkbx.classList.remove('cat-mode');pkbx.classList.add('memory-box');
  const items=activeUserMemories().sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||''));
  pkbx.innerHTML=`<div class="memory-head"><div><div class="clarify-kicker">حافظه محلی و خصوصی</div><h4>چیزهایی که chika درباره من یاد گرفته</h4></div><span>${fa(items.length)} مورد</span></div>
    <div class="memory-note">این اطلاعات فقط روی همین دستگاه است و برای بهترشدن پیشنهادها استفاده می‌شود.</div>
    <div class="memory-list">${items.length?items.map(m=>`<div class="memory-item"><div><span class="memory-source ${m.source}">${m.source==='explicit'?'خودت گفتی':'از چند رفتار مشابه'}</span><b>${esc(m.label)}</b><small>${m.source==='inferred'?`اطمینان ${fa(Math.round((m.confidence||0)*100))}٪ · ${fa(m.support||0)} شاهد`:'اطلاعات صریح با اعتبار بالا'}</small></div><button data-memory-delete="${esc(m.id)}" aria-label="حذف این حافظه">حذف</button></div>`).join(''):'<div class="memory-empty">هنوز الگوی قابل اتکایی یاد نگرفته‌ام.</div>'}</div>
    <button class="memory-close" data-memory-close="1">بستن</button>`;
  pkbx.querySelectorAll('[data-memory-delete]').forEach(b=>b.onclick=()=>{if(deleteUserMemory(b.dataset.memoryDelete)){userMemoryPicker();toast('این حافظه حذف شد؛ کارها و تاریخچه تغییری نکردند.',2800)}});
  pkbx.querySelector('[data-memory-close]').onclick=()=>{pk.classList.remove('show');pkbx.classList.remove('memory-box')};
  pk.classList.add('show');
}

function pickWorkProject(current,onConfirm){
  const dialog=document.getElementById('project-picker');
  const form=dialog.querySelector('form');
  const fieldsBox=form.querySelector('.project-picker-fields');
  const roots=form.querySelector('.project-options');
  const children=form.querySelector('#project-children');
  const path=form.querySelector('#project-path');
  const field=form.querySelector('#project-new-field');
  const input=form.querySelector('#project-name');
  const error=form.querySelector('#project-error');
  const submit=form.querySelector('[type="submit"]');
  const projects=workProjects();
  const teamProjects=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teamProjects))?TEAM.teamProjects:[];
  const isTeamCurrent=typeof current==='string'&&current.startsWith('team:');
  const currentTeamId=isTeamCurrent?current.slice(5):'';
  const previous=(!isTeamCurrent&&current)?(S.projects||[]).find(project=>project.id===current):null;
  const selectedRoot=()=>form.querySelector('[name="project-root"]:checked')?.value||'';
  const selectedChild=()=>children.querySelector(':checked')?.value||'';
  const root=()=>{const v=selectedRoot();return (v!==''&&v!=='none'&&v!=='new'&&!v.startsWith('team:'))?(projects[Number(v)]||null):null};
  const option=(group,value,name,checked=false,tint='')=>`<label class="project-option"><input type="radio" name="${group}" value="${value}" ${checked?'checked':''}>${tint?`<i class="project-color-dot" style="--project-color:${projectColor(tint)}" aria-hidden="true"></i>`:''}<span>${esc(name)}</span></label>`;
  roots.innerHTML=option('project-root','none','بدون پروژه',!current)+projects.map((project,i)=>option('project-root',i,project.name,project.id===(previous?.parentId||current),project.color)).join('')+
    option('project-root','new','ایجاد پروژهٔ اصلی');
  let teamFieldset=form.querySelector('#project-team-options');
  if(teamProjects.length){
    if(!teamFieldset){
      teamFieldset=document.createElement('fieldset');
      teamFieldset.className='project-options';
      teamFieldset.id='project-team-options';
      teamFieldset.setAttribute('aria-label','پروژه‌های تیمی');
      fieldsBox.insertBefore(teamFieldset,children);
    }
    teamFieldset.hidden=false;
    teamFieldset.innerHTML=`<legend class="project-team-legend">پروژه‌های تیمی</legend>`+
      teamProjects.map(tp=>option('project-root','team:'+tp.id,`${tp.name}${tp.teamName?' ('+tp.teamName+')':''}`,tp.id===currentTeamId,tp.color)).join('');
  }else if(teamFieldset){
    teamFieldset.remove();
    teamFieldset=null;
  }
  function showChildren(currentChild=''){
    const parent=root();
    children.hidden=!parent;
    const items=parent?workProjects(parent.id):[];
    children.innerHTML=parent?option('project-child','direct','مستقیم زیر '+parent.name,!currentChild)+
      items.map((project,i)=>option('project-child',i,project.name,project.id===currentChild,project.color)).join('')+
      option('project-child','new','ایجاد زیرپروژه'):'';
  }
  function update(){
    const rVal=selectedRoot();
    const parent=root();
    const child=selectedChild();
    field.hidden=rVal!=='new'&&child!=='new';
    field.querySelector('label').textContent=parent?'نام زیرپروژهٔ جدید':'نام پروژهٔ جدید';
    submit.disabled=!rVal;
    error.hidden=true;
    input.removeAttribute('aria-invalid');
    if(rVal.startsWith('team:')){
      const tp=teamProjects.find(p=>p.id===rVal.slice(5));
      path.textContent=tp?`${tp.teamName?tp.teamName+' ← ':''}${tp.name}`:'';
      path.hidden=!path.textContent;
      return;
    }
    const destination=parent&&child!=='direct'&&child!=='new'?workProjects(parent.id)[Number(child)]:null;
    const suffix=destination?.name||(!field.hidden?input.value.trim():'');
    path.textContent=[parent?.name,suffix].filter(Boolean).join(' ← ');
    path.hidden=!path.textContent;
  }
  input.value='';
  const handleRootChange=()=>{showChildren();update();if(!field.hidden)input.focus()};
  roots.onchange=handleRootChange;
  if(teamFieldset)teamFieldset.onchange=handleRootChange;
  children.onchange=()=>{update();if(!field.hidden)input.focus()};
  input.oninput=update;
  dialog.querySelector('#project-cancel').onclick=()=>dialog.close();
  form.onsubmit=event=>{
    event.preventDefault();
    const rVal=selectedRoot();
    if(!rVal)return;
    if(rVal==='none'){dialog.close();onConfirm('',null);return}
    if(rVal.startsWith('team:')){
      const tp=teamProjects.find(p=>p.id===rVal.slice(5))||null;
      if(!tp)return;
      dialog.close();
      onConfirm('',tp);
      return;
    }
    const parent=root();
    let destination=parent;
    if(!field.hidden){
      if(!input.value.trim()){
        error.textContent='نام پروژه را وارد کن.';
        error.hidden=false;
        input.setAttribute('aria-invalid','true');
        input.focus();
        return;
      }
      const previousProjects=S.projects;
      destination=createWorkProject(input.value.trim(),parent?.id||null);
      if(S.projects!==previousProjects&&!save()){
        S.projects=previousProjects;
        error.textContent=storageError;
        error.hidden=false;
        return;
      }
    }else if(selectedChild()!=='direct'){
      destination=workProjects(parent.id)[Number(selectedChild())];
    }
    if(!destination)return;
    dialog.close();
    onConfirm(destination.id,null);
  };
  showChildren(previous?.parentId?previous.id:'');
  update();
  dialog.showModal();
  (field.hidden?(children.querySelector(':checked')||form.querySelector('[name="project-root"]:checked')||roots.querySelector('input')):input).focus();
}

function chooseSheetProject(){
  const selected=selectedSheetAssignees();
  const isDelegating=Boolean(S.editOutbox||selected.length||S.sheetAssigneeTeam);
  if(isDelegating){
    const targetTeamId=S.editOutbox?S.editOutbox.teamId:(selected[0]?selected[0].teamId:S.sheetAssigneeTeam.id);
    const teamProjects=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teamProjects))?TEAM.teamProjects.filter(p=>p.teamId===targetTeamId):[];
    pk._onDismiss=null;pk.classList.remove('cat-mode');pkbx.classList.remove('cat-mode','memory-box');
    let h='<h4>انتخاب پروژهٔ تیمی</h4>';
    h+=`<button class="op ${!S.sheetTeamProject?'on':''}" data-team-project-id="">بدون پروژه</button>`;
    h+=teamProjects.map(tp=>`<button class="op ${S.sheetTeamProject?.id===tp.id?'on':''}" data-team-project-id="${esc(tp.id)}"><i class="project-color-dot" style="--project-color:${projectColor(tp.color)}" aria-hidden="true"></i><span>${esc(tp.name)}</span></button>`).join('');
    pkbx.innerHTML=h;
    pkbx.querySelectorAll('[data-team-project-id]').forEach(b=>b.onclick=()=>{
      const pid=b.dataset.teamProjectId;
      S.sheetTeamProject=pid?(teamProjects.find(p=>p.id===pid)||null):null;
      S.sheetProject='';
      S.sheetProjectManual=true;
      pk.classList.remove('show');
      updatePv();
      pc.querySelector('[data-f="project"]')?.focus();
    });
    pk.classList.add('show');
    return;
  }
  const current=S.sheetTeamProject?('team:'+S.sheetTeamProject.id):S.sheetProject;
  pickWorkProject(current,(id,teamProj)=>{
    S.sheetProject=id||'';
    S.sheetTeamProject=teamProj||null;
    S.sheetProjectManual=true;
    updatePv();
    pc.querySelector('[data-f="project"]')?.focus();
  });
}

function chooseSheetAssignee(candidates=null,onPicked=null){
  pk._onDismiss=null;pk.classList.remove('cat-mode');pkbx.classList.remove('cat-mode','memory-box');
  const teammates=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teammates))?TEAM.teammates:[];
  const teams=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teams))?TEAM.teams:[];
  const isAmbiguousTeams=Boolean(
    (Array.isArray(candidates)&&candidates.length&&candidates[0]&&!candidates[0].userId)
    ||(!candidates&&!S.sheetAssigneeAmbiguous?.length&&Array.isArray(S.sheetAssigneeTeamAmbiguous)&&S.sheetAssigneeTeamAmbiguous.length)
  );
  if(isAmbiguousTeams){
    const teamList=Array.isArray(candidates)&&candidates.length?candidates:S.sheetAssigneeTeamAmbiguous;
    let h='<h4>کدام تیم؟</h4>';
    h+=teamList.map((tm,i)=>{
      const active=S.sheetAssigneeTeam&&S.sheetAssigneeTeam.id===tm.id;
      return `<button class="op ${active?'on':''}" data-assignee-team-idx="${i}"><span>کل تیم ${esc(teamTitleName(tm.name))}</span></button>`;
    }).join('');
    h+=`<button class="op" id="assignee-self">برای خودم (کار شخصی)</button>`;
    pkbx.innerHTML=h;
    pkbx.querySelectorAll('[data-assignee-team-idx]').forEach(b=>b.onclick=()=>{
      const picked=teamList[+b.dataset.assigneeTeamIdx];
      if(!picked)return;
      S.sheetAssigneeTeam=picked;S.sheetAssignee=null;S.sheetAssignees=[];S.sheetAssigneeManual=true;
      S.sheetAssigneeAmbiguous=null;S.sheetAssigneeTeamAmbiguous=null;
      S.sheetProject='';
      if(S.sheetTeamProject&&S.sheetTeamProject.teamId!==picked.id)S.sheetTeamProject=null;
      if(!S.sheetTeamProject)S.sheetProjectManual=false;
      pk.classList.remove('show');updatePv();
      if(typeof onPicked==='function')onPicked(picked);
    });
    pkbx.querySelector('#assignee-self').onclick=()=>{
      resetSheetAssigneeState(true);
      S.sheetTeamProject=null;
      pk.classList.remove('show');updatePv();
      if(typeof onPicked==='function')onPicked(null);
    };
    pk.classList.add('show');
    return;
  }
  const ambList=Array.isArray(candidates)&&candidates.length
    ? candidates
    : (Array.isArray(S.sheetAssigneeAmbiguous)&&S.sheetAssigneeAmbiguous.length?S.sheetAssigneeAmbiguous:null);
  const list=ambList||teammates;
  const showFullPicker=!ambList;
  let draft=showFullPicker?[...selectedSheetAssignees()]:[];
  let draftSelf=Boolean(S.sheetIncludeSelf);
  const myName=String((typeof TEAM!=='undefined'&&TEAM?.user?.displayName)||'').trim();
  const isChecked=c=>draft.some(d=>String(d.userId)===String(c.userId));
  const draftTeamCount=()=>new Set(draft.map(d=>String(d.teamId||'')).filter(Boolean)).size;
  const confirmLabel=()=>{
    if(!draft.length)return 'تأیید (برای خودم)';
    if(draft.length===1)return draftSelf?`تأیید (${esc(draft[0].displayName)} و خودم)`:`تأیید (${esc(draft[0].displayName)})`;
    const teamSuffix=draftTeamCount()>1?` · ${fa(draftTeamCount())} تیم`:'';
    return draftSelf?`تأیید (${fa(draft.length)} نفر و خودم${teamSuffix})`:`تأیید (${fa(draft.length)} نفر${teamSuffix})`;
  };
  const title=ambList?'کدام هم‌تیمی؟':'سپردن کار به چه کسی؟';
  let h=`<h4>${title}</h4>`;
  if(showFullPicker){
    h+=`<button class="op ${!draft.length&&!S.sheetAssigneeTeam&&!S.sheetAssigneeAmbiguous?.length?'on':''}" id="assignee-self">برای خودم (کار شخصی)</button>`;
    if(teams.length){
      h+=`<div class="assignee-group-label">کل تیم‌ها</div>`;
      h+=teams.map((tm,i)=>{
        const active=S.sheetAssigneeTeam&&S.sheetAssigneeTeam.id===tm.id;
        return `<button class="op ${active?'on':''}" data-assignee-team-idx="${i}"><span>کل تیم ${esc(teamTitleName(tm.name))}</span></button>`;
      }).join('');
    }
  }
  if(!list.length&&(!showFullPicker||!teams.length)){
    h+='<p class="clarify-note">هنوز هم‌تیمی‌ای در تیم‌های شما نیست. برای ساخت تیم یا پیوستن به تیم، بخش «تیم‌ها» را باز کن.</p>';
    h+='<button class="op" id="assignee-go-teams">باز کردن بخش تیم‌ها</button>';
  }else if(list.length){
    if(showFullPicker){
      h+=`<div class="assignee-group-label">هم‌تیمی‌ها (برای چند نفر علامت بزن)</div>`;
      const selfLabel=myName?`خودم (${esc(myName)})`:'خودم';
      h+=`<button type="button" class="op ${draftSelf?'on':''}" id="assignee-self-check" aria-pressed="${draftSelf}"><span class="assignee-check" aria-hidden="true">${draftSelf?'✓':''}</span><span>${selfLabel}</span><small style="color:#858891;margin-inline-start:auto">من</small></button>`;
    }
    h+=list.map((c,i)=>{
      const active=showFullPicker?isChecked(c):(S.sheetAssignee&&S.sheetAssignee.userId===c.userId&&S.sheetAssignee.teamId===c.teamId);
      const checkMark=showFullPicker?`<span class="assignee-check" aria-hidden="true">${active?'✓':''}</span>`:'';
      return `<button type="button" class="op ${active?'on':''}" data-assignee-idx="${i}" aria-pressed="${Boolean(active)}">${checkMark}<span>${esc(c.displayName)}</span><small style="color:#858891;margin-inline-start:auto">${esc(c.teamName||'')}</small></button>`;
    }).join('');
  }
  if(showFullPicker&&list.length){
    h+=`<div class="assignee-picker-actions"><button type="button" class="op on" id="assignee-confirm">${confirmLabel()}</button></div>`;
  }else if(!showFullPicker){
    h+=`<button class="op ${!S.sheetAssignee&&!S.sheetAssigneeTeam&&!S.sheetAssigneeAmbiguous?.length?'on':''}" id="assignee-self">برای خودم (کار شخصی)</button>`;
  }
  pkbx.innerHTML=h;
  const syncFullPickerRows=()=>{
    const selfChk=pkbx.querySelector('#assignee-self-check');
    if(selfChk){
      selfChk.classList.toggle('on',draftSelf);
      selfChk.setAttribute('aria-pressed',String(draftSelf));
      const sBox=selfChk.querySelector('.assignee-check');
      if(sBox)sBox.textContent=draftSelf?'✓':'';
    }
    pkbx.querySelectorAll('[data-assignee-idx]').forEach(b=>{
      const item=list[+b.dataset.assigneeIdx];
      const on=Boolean(item&&isChecked(item));
      b.classList.toggle('on',on);
      b.setAttribute('aria-pressed',String(on));
      const box=b.querySelector('.assignee-check');
      if(box)box.textContent=on?'✓':'';
    });
    const confirmBtn=pkbx.querySelector('#assignee-confirm');
    if(confirmBtn)confirmBtn.innerHTML=confirmLabel();
  };
  const selfChkBtn=pkbx.querySelector('#assignee-self-check');
  if(selfChkBtn)selfChkBtn.onclick=()=>{
    draftSelf=!draftSelf;
    syncFullPickerRows();
  };
  pkbx.querySelectorAll('[data-assignee-team-idx]').forEach(b=>b.onclick=()=>{
    const picked=teams[+b.dataset.assigneeTeamIdx];
    if(!picked)return;
    S.sheetAssigneeTeam=picked;
    S.sheetAssignee=null;
    S.sheetAssignees=[];
    S.sheetAssigneeManual=true;
    S.sheetAssigneeAmbiguous=null;
    S.sheetAssigneeTeamAmbiguous=null;
    S.sheetProject='';
    if(S.sheetTeamProject&&S.sheetTeamProject.teamId!==picked.id)S.sheetTeamProject=null;
    if(!S.sheetTeamProject)S.sheetProjectManual=false;
    pk.classList.remove('show');
    updatePv();
    if(typeof onPicked==='function')onPicked(picked);
  });
  pkbx.querySelectorAll('[data-assignee-idx]').forEach(b=>b.onclick=()=>{
    const picked=list[+b.dataset.assigneeIdx];
    if(!picked)return;
    if(!showFullPicker){
      S.sheetAssignee=picked;
      S.sheetAssignees=[picked];
      S.sheetAssigneeTeam=null;
      S.sheetAssigneeManual=true;
      S.sheetAssigneeAmbiguous=null;
      S.sheetAssigneeTeamAmbiguous=null;
      S.sheetIncludeSelf=false;
      S.sheetIncludeSelfManual=false;
      S.sheetProject='';
      if(S.sheetTeamProject&&S.sheetTeamProject.teamId!==picked.teamId)S.sheetTeamProject=null;
      if(!S.sheetTeamProject)S.sheetProjectManual=false;
      pk.classList.remove('show');
      updatePv();
      if(typeof onPicked==='function')onPicked(picked);
      return;
    }
    const existingIdx=draft.findIndex(d=>String(d.userId)===String(picked.userId));
    if(existingIdx>=0){
      draft.splice(existingIdx,1);
    }else{
      draft.push(picked);
    }
    syncFullPickerRows();
  });
  const confirmBtn=pkbx.querySelector('#assignee-confirm');
  if(confirmBtn)confirmBtn.onclick=()=>{
    if(!draft.length){
      resetSheetAssigneeState(true);
      S.sheetTeamProject=null;
      pk.classList.remove('show');
      updatePv();
      if(typeof onPicked==='function')onPicked(null);
      return;
    }
    S.sheetAssigneeTeam=null;
    S.sheetAssigneeManual=true;
    S.sheetAssigneeAmbiguous=null;
    S.sheetAssigneeTeamAmbiguous=null;
    S.sheetProject='';
    const teamId=draft[0].teamId;
    if(S.sheetTeamProject&&S.sheetTeamProject.teamId!==teamId)S.sheetTeamProject=null;
    if(!S.sheetTeamProject)S.sheetProjectManual=false;
    if(draft.length===1){
      S.sheetAssignee=draft[0];
      S.sheetAssignees=[draft[0]];
    }else{
      S.sheetAssignee=null;
      S.sheetAssignees=[...draft];
    }
    S.sheetIncludeSelf=draftSelf;
    S.sheetIncludeSelfManual=draftSelf;
    pk.classList.remove('show');
    updatePv();
    if(typeof onPicked==='function')onPicked(draft.length===1?draft[0]:draft);
  };
  const selfBtn=pkbx.querySelector('#assignee-self');
  if(selfBtn)selfBtn.onclick=()=>{
    resetSheetAssigneeState(true);
    S.sheetTeamProject=null;
    pk.classList.remove('show');
    updatePv();
    if(typeof onPicked==='function')onPicked(null);
  };
  const teamsBtn=pkbx.querySelector('#assignee-go-teams');
  if(teamsBtn)teamsBtn.onclick=()=>{
    pk.classList.remove('show');
    closeSheet();
    S.tab=11;
    render();
  };
  pk.classList.add('show');
}

function confirmBlockedPrerequisiteCompletion(task,readiness,onForceComplete){
  pk._onDismiss=null;pk.classList.remove('cat-mode');pkbx.classList.remove('cat-mode','memory-box');
  const reasonText=readiness?.reason||'اول باید پیش‌نیاز این کار انجام شود';
  pkbx.innerHTML=`<div class="clarify-kicker">پیش‌نیاز کار هنوز باز است</div>
    <h4>پیش‌نیاز «${esc(task?.title||'این کار')}» هنوز انجام نشده</h4>
    <div class="clarify-note">${esc(reasonText)}. مطمئنی می‌خواهی بدون تکمیل پیش‌نیاز، این کار را انجام‌شده علامت بزنی؟</div>
    <div class="clarify-actions">
      <button type="button" id="prereq-force-cancel">فعلاً نه</button>
      <button type="button" id="prereq-force-confirm">بله، انجام شد</button>
    </div>`;
  pkbx.querySelector('#prereq-force-cancel').onclick=()=>pk.classList.remove('show');
  pkbx.querySelector('#prereq-force-confirm').onclick=()=>{
    pk.classList.remove('show');
    if(typeof onForceComplete==='function')onForceComplete();
  };
  pk.classList.add('show');
}

function collectPrerequisiteCandidates(targetTask){
  if(!targetTask)return [];
  const linkedKeys=new Set((typeof allTaskPrerequisiteDisplayItems==='function'?allTaskPrerequisiteDisplayItems(targetTask):[]).map(x=>x.key.replace(/^legacy:/,'task:')));
  const candidates=[];
  const today=TODAY();
  const activePersonal=tasksInSpace().filter(x=>{
    if(!x||String(x.id)===String(targetTask.id))return false;
    const done=x.rep?isDone(x,today):Boolean(x.done);
    return !done;
  });
  for(const x of activePersonal){
    const link={kind:'task',id:x.id,title:x.title};
    const key=typeof prerequisiteLinkKey==='function'?prerequisiteLinkKey(link):'task:'+x.id;
    if(linkedKeys.has(key))continue;
    if(typeof wouldCreatePrerequisiteCycle==='function'&&wouldCreatePrerequisiteCycle(targetTask.id,link))continue;
    const who=x.meta?.delegated?`از طرف ${x.meta.delegated.fromName||'هم‌تیمی'} · `:'';
    const when=`${dlabel(x.date)}${x.time?' · '+fa(x.time):''}`;
    candidates.push({link,title:x.title,subtitle:who+when});
  }
  if(S.space==='work'&&typeof TEAM!=='undefined'&&Array.isArray(TEAM?.outbox)){
    const seenBatches=new Set();
    for(const d of TEAM.outbox){
      if(!d)continue;
      if(d.batchId){
        const bid=String(d.batchId);
        if(seenBatches.has(bid))continue;
        seenBatches.add(bid);
        const members=TEAM.outbox.filter(m=>String(m?.batchId||'')===bid);
        const openMembers=members.filter(m=>m.status!=='done');
        if(!openMembers.length)continue;
        const link={kind:'outbox-batch',batchId:bid,title:d.title||'کار گروهی',toName:d.teamName||''};
        const key=typeof prerequisiteLinkKey==='function'?prerequisiteLinkKey(link):'outbox-batch:'+bid;
        if(linkedKeys.has(key))continue;
        const tLabel=d.teamName?`تیم ${teamTitleName(d.teamName)}`:'گروهی';
        candidates.push({link,title:d.title||'کار گروهی',subtitle:`ارجاع به ${tLabel} · ${fa(openMembers.length)} نفر باز`});
      }else if(d.status!=='done'){
        const link={kind:'outbox',id:d.id,title:d.title||'ارجاع تیمی',toName:d.toName||''};
        const key=typeof prerequisiteLinkKey==='function'?prerequisiteLinkKey(link):'outbox:'+d.id;
        if(linkedKeys.has(key))continue;
        const when=d.date?` · ${dlabel(d.date)}`:'';
        candidates.push({link,title:d.title||'ارجاع تیمی',subtitle:`ارجاع به ${d.toName||'هم‌تیمی'}${when}`});
      }
    }
  }
  return candidates;
}

function openPrerequisitePicker(targetId,options={}){
  const target=byId(targetId);
  if(!target)return;
  const fromSheet=Boolean(options?.fromSheet);
  pk._onDismiss=null;pk.classList.remove('cat-mode');pkbx.classList.remove('cat-mode','memory-box');
  let query='';
  const draw=()=>{
    const fresh=byId(targetId)||target;
    const linked=typeof allTaskPrerequisiteDisplayItems==='function'?allTaskPrerequisiteDisplayItems(fresh):[];
    const candidates=collectPrerequisiteCandidates(fresh);
    const showSearch=candidates.length>4;
    const qNorm=norm(query);
    const filtered=qNorm?candidates.filter(c=>norm(`${c.title} ${c.subtitle}`).includes(qNorm)):candidates;
    const statusLabel=s=>s==='done'?'✓ انجام‌شده':(s==='in_progress'?'در حال انجام':'در انتظار');
    const linkedHtml=linked.length
      ?`<div class="prereq-section"><div class="prereq-label">پیش‌نیازهای این کار (${fa(linked.length)})</div>${linked.map(item=>`<div class="prereq-linked-row"><div class="prereq-linked-info"><b>${esc(item.title)}</b><small><span>${statusLabel(item.status)}</span>${item.subtitle?`<span>· ${esc(item.subtitle)}</span>`:''}</small></div><button type="button" class="b-drop prereq-remove-btn" data-prereq-remove="${esc(item.key)}">حذف</button></div>`).join('')}</div>`
      :'';
    const candListHtml=filtered.length
      ?filtered.map((c,idx)=>`<button type="button" class="op prereq-cand-btn" data-prereq-cand="${idx}"><span><b>${esc(c.title)}</b><small>${esc(c.subtitle)}</small></span></button>`).join('')
      :(candidates.length?'<div class="clarify-note">موردی با این جستجو پیدا نشد.</div>':'');
    const candSectionHtml=candidates.length
      ?`<div class="prereq-section"><div class="prereq-label">یا انتخاب از کارهای باز موجود</div>${showSearch?`<input type="search" id="prereq-search" class="team-input" placeholder="جستجو در کارهای باز..." value="${esc(query)}">`:''}<div class="prereq-candidates">${candListHtml}</div></div>`
      :'';
    pkbx.innerHTML=`<div class="clarify-kicker">پیش‌نیاز کار</div>
      <h4>اول چه کاری باید انجام شود؟</h4>
      <div class="clarify-note">تا انجام پیش‌نیاز، «${esc(fresh.title)}» از پیشنهاد الآن و کارهای قبلی کنار گذاشته می‌شود و پس از تکمیل پیش‌نیاز خودکار برمی‌گردد.</div>
      <button type="button" class="op on prereq-new-btn" id="prereq-create-new">+ ثبت کار پیش‌نیاز جدید</button>
      ${linkedHtml}
      ${candSectionHtml}
      <button type="button" class="op" id="prereq-close">بستن</button>`;
    const searchEl=pkbx.querySelector('#prereq-search');
    if(searchEl){
      searchEl.oninput=()=>{
        query=searchEl.value;
        const pos=searchEl.selectionStart;
        draw();
        const nextSearch=pkbx.querySelector('#prereq-search');
        if(nextSearch){nextSearch.focus();try{nextSearch.setSelectionRange(pos,pos)}catch{}}
      };
    }
    pkbx.querySelector('#prereq-create-new').onclick=()=>{
      pk.classList.remove('show');
      openPrerequisiteCreateSheet(fresh.id);
    };
    pkbx.querySelectorAll('[data-prereq-remove]').forEach(btn=>btn.onclick=()=>{
      if(typeof removeTaskPrerequisite==='function')removeTaskPrerequisite(fresh.id,btn.dataset.prereqRemove);
      if(fromSheet&&ov.classList.contains('show'))updatePv();else render();
      toast('پیش‌نیاز حذف شد.',2500);
      draw();
    });
    pkbx.querySelectorAll('[data-prereq-cand]').forEach(btn=>btn.onclick=()=>{
      const picked=filtered[+btn.dataset.prereqCand];
      if(!picked||typeof addTaskPrerequisite!=='function')return;
      const res=addTaskPrerequisite(fresh.id,picked.link);
      if(!res?.ok){
        toast(res?.reason==='cycle'?'این کار خودش به کار فعلی وابسته است و حلقه می‌سازد.':'ثبت پیش‌نیاز انجام نشد.',3500);
        return;
      }
      if(picked.link.kind==='task'&&!String(picked.link.id).startsWith('del-')){
        const pTask=byId(picked.link.id);
        if(pTask&&pTask.p>0)setExplicitTaskPriority(pTask,'پیش‌نیاز کار «'+fresh.title+'»');
      }
      pk.classList.remove('show');
      if(fromSheet&&ov.classList.contains('show')){
        updatePv();
        toast('پیش‌نیاز اضافه شد.',2800);
      }else{
        render();
        toast('پیش‌نیاز ثبت شد؛ پیشنهاد الآن به‌روز شد.',3500);
      }
    });
    pkbx.querySelector('#prereq-close').onclick=()=>{
      pk.classList.remove('show');
      if(fromSheet&&ov.classList.contains('show'))updatePv();else render();
    };
  };
  draw();
  pk.classList.add('show');
}

function delegatedTaskPicker(t){
  const d=t?.meta?.delegated;if(!d)return;
  pk._onDismiss=null;
  pk.classList.remove('cat-mode');
  pkbx.classList.remove('cat-mode','memory-box');
  pk.classList.add('outbox-sheet-mode');
  pkbx.classList.add('outbox-sheet-box');
  const closeDelegatedSheet=()=>{pk.classList.remove('show','outbox-sheet-mode');pkbx.classList.remove('outbox-sheet-box')};
  const when=`${dlabel(t.date)}${t.time?' · '+fa(t.time):''}`;
  const hasReschedule=Boolean(d.rescheduleAt||d.rescheduleDate||d.rescheduleTime||d.rescheduleNote);
  const resText=hasReschedule
    ? `<div class="delegated-reschedule-info"><b>پیشنهاد تغییر زمان ارسال‌شده:</b> ${d.rescheduleDate?dlabel(d.rescheduleDate):''}${d.rescheduleTime?' · ساعت '+fa(d.rescheduleTime):''}${d.rescheduleNote?` — ${esc(d.rescheduleNote)}`:''}</div>`
    : '';
  const isInProgress=!t.done&&d.status==='in_progress';
  const progressBtnHtml=t.done
    ? ''
    : `<button class="op ${isInProgress?'progress-on':''}" id="delegated-progress">${isInProgress?'بازگرداندن به در انتظار':'شروع کردم'}</button>`;
  const prereqItems=typeof allTaskPrerequisiteDisplayItems==='function'?allTaskPrerequisiteDisplayItems(t):[];
  const openPrereqCount=prereqItems.filter(x=>!x.done).length;
  const prereqBtnHtml=t.done
    ? ''
    : `<button class="op" id="delegated-prerequisite">${openPrereqCount?`پیش‌نیاز (${fa(openPrereqCount)} باز)`:(prereqItems.length?`پیش‌نیازها (${fa(prereqItems.length)})`:'پیش‌نیاز دارد')}</button>`;
  const forwardBtnHtml=t.done
    ? ''
    : `<button class="op" id="delegated-forward">ارجاع به دیگری</button>`;
  const remBtnHtml=t.time&&!t.done
    ? `<button class="op" id="delegated-reminder">یادآور: ${esc(formatReminderLead(effectiveTaskReminderMinutes(t)))}</button>`
    : '';
  const currentSubtasks=typeof normalizeSubtasks==='function'?normalizeSubtasks(d.subtasks):[];
  const subtasksHtml=renderSubtaskChecklistHtml({
    subtasks:currentSubtasks,
    readOnly:false,
    showCompletePrompt:true,
    taskDone:Boolean(t.done),
  });
  pkbx.innerHTML=`<div class="outbox-sheet-grab" aria-hidden="true"></div>
    <div class="outbox-sheet-head outbox-sheet-head-top">
      <div class="outbox-sheet-title-wrap">
        <div class="outbox-sheet-kicker">کار ارجاع‌شده${d.teamName?' · تیم '+esc(teamTitleName(d.teamName)):''}</div>
        <h3>${esc(t.title)}</h3>
      </div>
      <button type="button" class="delegated-sheet-close" id="delegated-close" aria-label="بستن">×</button>
    </div>
    <div class="delegated-meta"><span>از طرف ${esc(d.fromName||'هم‌تیمی')}</span><span>${when}</span></div>
    ${t.note&&t.note!==t.title?`<div class="delegated-note">${esc(t.note)}</div>`:''}
    ${subtasksHtml}
    ${resText}
    <div class="delegated-actions">
      <button class="op delegated-action-full ${t.done?'':'on'}" id="delegated-toggle">${t.done?'بازگرداندن به در انتظار':'✓ انجام شد'}</button>
      ${progressBtnHtml}
      ${remBtnHtml}
      ${forwardBtnHtml}
      ${prereqBtnHtml}
      <button class="op" id="delegated-reschedule">پیشنهاد تغییر زمان</button>
    </div>`;
  bindSubtaskChecklist(pkbx,()=>d.subtasks||[],next=>{
    d.subtasks=next;
    if(typeof updateDelegationSubtasks==='function'){
      Promise.resolve(updateDelegationSubtasks(d.id,next)).then(updated=>{
        const fresh=updated?(byId('del-'+updated.id)||Object.assign({},t,{meta:{...t.meta,delegated:updated},done:updated.status==='done'})):t;
        if(pk.classList.contains('show'))delegatedTaskPicker(fresh);
      }).catch(()=>{
        if(pk.classList.contains('show'))delegatedTaskPicker(byId(t.id)||t);
      });
      delegatedTaskPicker(byId(t.id)||t);
    }
  },{
    onCompleteMain:()=>{
      closeDelegatedSheet();
      toggle(t.id,t.date||TODAY());
    },
  });
  const remBtn=pkbx.querySelector('#delegated-reminder');
  if(remBtn)remBtn.onclick=()=>{
    openReminderMinutesPicker({
      title:'یادآور من برای این کار',
      current:getDelegatedReminder(d.id),
      onPick:val=>{
        setDelegatedReminder(d.id,val);
        toast(`یادآور این کار روی «${formatReminderLead(val)}» تنظیم شد.`,2800);
        delegatedTaskPicker(t);
      },
    });
  };
  const progressBtn=pkbx.querySelector('#delegated-progress');
  if(progressBtn){
    progressBtn.onclick=()=>{
      closeDelegatedSheet();
      const nextStatus=isInProgress?'pending':'in_progress';
      if(typeof setDelegatedStatus==='function'){
        Promise.resolve(setDelegatedStatus(t.id,nextStatus)).catch(()=>{});
      }
    };
  }
  const forwardBtn=pkbx.querySelector('#delegated-forward');
  if(forwardBtn)forwardBtn.onclick=()=>{
    closeDelegatedSheet();
    openForwardDelegatedSheet(t);
  };
  const prereqBtn=pkbx.querySelector('#delegated-prerequisite');
  if(prereqBtn)prereqBtn.onclick=()=>{
    pk.classList.remove('outbox-sheet-mode');pkbx.classList.remove('outbox-sheet-box');
    openPrerequisitePicker(t.id);
  };
  pkbx.querySelector('#delegated-toggle').onclick=()=>{
    closeDelegatedSheet();
    toggle(t.id,t.date||TODAY());
  };
  pkbx.querySelector('#delegated-reschedule').onclick=()=>{
    pk.classList.remove('outbox-sheet-mode');pkbx.classList.remove('outbox-sheet-box');
    delegatedReschedulePicker(t);
  };
  pkbx.querySelector('#delegated-close').onclick=closeDelegatedSheet;
  pk.classList.add('show');
}

function delegatedReschedulePicker(t){
  const d=t?.meta?.delegated;if(!d)return;
  pk._onDismiss=null;pk.classList.remove('cat-mode');pkbx.classList.remove('cat-mode','memory-box');
  const today=TODAY();
  let resDate=d.rescheduleDate||t.date||addDays(today,1);
  let resTime=d.rescheduleTime||t.time||'';
  let resNote=d.rescheduleNote||'';
  const draw=(anchor=resDate)=>{
    const parts=jparts(anchor),first=addDays(anchor,1-parts.d),last=endOfJMonth(anchor),selectedLabel=fa(WD[wdIndex(resDate)]+' '+jdate(resDate));
    let calendar='<div class="mgrid">'+WDS.map(w=>'<div class="mwd">'+w+'</div>').join('');
    for(let i=0;i<wdIndex(first);i++)calendar+='<div class="mcell blank"></div>';
    for(let day=first;day<=last;day=addDays(day,1))calendar+=`<button class="mcell ${day===resDate?'on':''}" data-res-day="${day}" ${day<today?'disabled':''}>${fa(jparts(day).d)}</button>`;
    calendar+='</div>';
    pkbx.innerHTML=`<div class="clarify-kicker">از طرف ${esc(d.fromName||'هم‌تیمی')}</div>
      <h4>پیشنهاد تغییر زمان برای «${esc(t.title)}»</h4>
      <div class="defer-calendar"><p class="defer-selected">${selectedLabel}</p>
        <div class="date-quick"><button data-res-day="${today}" class="${resDate===today?'on':''}">امروز</button><button data-res-day="${addDays(today,1)}" class="${resDate===addDays(today,1)?'on':''}">فردا</button></div>
        <div class="mhead"><button class="mnav" data-res-month="${addDays(first,-1)}" aria-label="ماه قبل">›</button><b>${JM[parts.m-1]}</b><button class="mnav" data-res-month="${addDays(last,1)}" aria-label="ماه بعد">‹</button></div>${calendar}
      </div>
      <div class="decision-custom">
        <label for="reschedule-time">ساعت پیشنهادی (اختیاری)</label>
        <input id="reschedule-time" class="team-input" type="time" step="60" value="${esc(resTime)}">
        <label for="reschedule-note">توضیح کوتاه برای فرستنده (اختیاری)</label>
        <textarea id="reschedule-note" rows="2" placeholder="مثلاً تداخل با جلسه دارم">${esc(resNote)}</textarea>
        <div class="clarify-actions">
          <button type="button" id="reschedule-cancel">بازگشت</button>
          <button type="button" id="reschedule-submit">ارسال پیشنهاد تغییر زمان</button>
        </div>
      </div>`;
    const timeEl=pkbx.querySelector('#reschedule-time');
    const noteEl=pkbx.querySelector('#reschedule-note');
    if(timeEl)timeEl.onchange=()=>{resTime=timeEl.value};
    if(noteEl)noteEl.oninput=()=>{resNote=noteEl.value};
    pkbx.querySelectorAll('[data-res-day]').forEach(b=>b.onclick=()=>{resTime=timeEl?timeEl.value:resTime;resNote=noteEl?noteEl.value:resNote;resDate=b.dataset.resDay;draw(resDate)});
    pkbx.querySelectorAll('[data-res-month]').forEach(b=>b.onclick=()=>{resTime=timeEl?timeEl.value:resTime;resNote=noteEl?noteEl.value:resNote;draw(b.dataset.resMonth)});
    pkbx.querySelector('#reschedule-cancel').onclick=()=>delegatedTaskPicker(t);
    pkbx.querySelector('#reschedule-submit').onclick=()=>{
      const submitBtn=pkbx.querySelector('#reschedule-submit');
      const finalTime=String(timeEl?timeEl.value:resTime).trim()||null;
      const finalNote=String(noteEl?noteEl.value:resNote).trim();
      if(typeof proposeDelegatedReschedule!=='function'){toast('سرویس تیمی در دسترس نیست.',3500);return}
      submitBtn.disabled=true;
      Promise.resolve(proposeDelegatedReschedule(t.id,{date:resDate,time:finalTime,note:finalNote})).then(()=>{
        submitBtn.disabled=false;
        pk.classList.remove('show');
        render();
        toast('پیشنهاد تغییر زمان ارسال شد.',3500);
      }).catch(()=>{
        submitBtn.disabled=false;
        toast('ارسال پیشنهاد انجام نشد؛ اتصال را بررسی کن.',4000);
      });
    };
  };
  draw();
  pk.classList.add('show');
}

sb.onclick=saveTaskFromSheet;
function saveTaskFromSheet(){
  const rawTitle=dr.value.trim();if(!rawTitle)return;
  const rawNote=(noteEl?noteEl.value:'').trim();
  const txt=[rawTitle,rawNote].filter(Boolean).join(' ').trim();
  const g=S.pv||Object.assign({titleManual:false},classify(rawTitle));
  const project=S.sheetProject;
  const teamProject=S.sheetTeamProject;
  const teammates=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teammates))?TEAM.teammates:[];
  const teams=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teams))?TEAM.teams:[];
  const isEditingAny=Boolean(S.edit||S.editOutbox);
  const parentForPrereq=!isEditingAny?(S.prerequisiteFor||null):null;
  const parentTaskObj=parentForPrereq?byId(parentForPrereq):null;
  const selectedAssignees=selectedSheetAssignees();
  const mentionTeammates=(!isEditingAny&&(!S.sheetAssigneeManual||selectedAssignees.length||S.sheetAssigneeAmbiguous?.length))?teammates:undefined;
  const mentionTeams=(!isEditingAny&&!selectedAssignees.length&&!S.sheetAssigneeAmbiguous?.length&&(!S.sheetAssigneeManual||S.sheetAssigneeTeam||S.sheetAssigneeTeamAmbiguous?.length))?teams:undefined;
  let ttl=rawTitle;
  let finalNote=rawNote===ttl?'':rawNote;
  if(!isEditingAny&&!S.sheetVoiceSplitDone){
    const parsedSplit=typeof splitTaskText==='function'
      ? splitTaskText(rawTitle,mentionTeammates,mentionTeams)
      : {title:titleFrom(rawTitle,mentionTeammates,mentionTeams),note:'',explicit:false};
    ttl=parsedSplit.title||rawTitle;
    if(!finalNote&&parsedSplit.explicit&&parsedSplit.note)finalNote=parsedSplit.note;
    if(finalNote===ttl)finalNote='';
  }
  const today=TODAY();
  const dl=g.date===today?'امروز':g.date===addDays(today,1)?'فردا':fa(`${WD[wdIndex(g.date)]} ${jdate(g.date)}`);
  const analyzed=classify(txt);
  const clearSheetDraft=()=>{dr.value='';setNoteBoxValue('',false);S.sheetRawInput='';S.sheetNoteManual=false;S.sheetTitleEdited=false;S.sheetVoiceSplitDone=false;S.sheetAiSeq=(S.sheetAiSeq||0)+1;setAiSplitStatus('')};
  if(S.editOutbox){
    const edit=S.editOutbox;
    const init=edit.initialSnapshot||{};
    const teamProjects=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teamProjects))
      ? TEAM.teamProjects.filter(p=>p.teamId===edit.teamId)
      : [];
    const scopedTp=teamProject&&teamProject.teamId===edit.teamId?teamProject:null;
    const nextTime=g.time||null;
    const nextSlot=nextTime&&typeof slotOfTime==='function'?slotOfTime(nextTime):(Number.isInteger(g.s)?g.s:1);
    const nextProjectId=scopedTp?.id||null;

    // Build dirty-only patch so unchanged fields never overwrite custom per-member schedules
    const patch={};
    if(ttl!==(init.title??''))patch.title=ttl;
    if(finalNote!==(init.note??''))patch.note=finalNote;
    const scheduleChanged=g.date!==(init.date??null)||nextTime!==(init.time??null);
    if(g.date!==(init.date??null))patch.date=g.date;
    if(nextTime!==(init.time??null)){
      patch.time=nextTime;
      patch.slot=nextSlot;
    }else if(nextSlot!==(init.slot??nextSlot)&&g.date!==(init.date??null)){
      patch.slot=nextSlot;
    }
    if(g.p!==(init.priority??g.p))patch.priority=g.p;
    if((teamProjects.length||edit.hadProject||scopedTp)&&nextProjectId!==(init.projectId??null)){
      patch.projectId=nextProjectId;
    }
    const hasPatchChanges=Object.keys(patch).length>0;
    const wantSelf=Boolean(S.sheetIncludeSelf);
    const selfChanged=wantSelf!==Boolean(edit.hadSelf);
    const extraRecipients=Array.isArray(edit.extraRecipients)?edit.extraRecipients.filter(r=>r?.userId&&r?.teamId):[];

    // Guard against no-op edits (no request, no push notifications)
    if(!hasPatchChanges&&!extraRecipients.length&&!selfChanged){
      S.editOutbox=null;
      resetSheetAssigneeState(false);
      closeSheet();S.pv=null;S.sheetTeamProject=null;clearSheetDraft();render();
      toast('تغییری ثبت نشد.',2400);
      return;
    }

    // If editing a batch schedule where members diverge, ask whether to keep custom times
    if(edit.kind==='batch'&&scheduleChanged&&!edit.scheduleScope&&typeof batchHasCustomSchedules==='function'&&batchHasCustomSchedules(edit.batchItems)){
      const commonKey=edit.commonScheduleKey||'';
      const commonIds=(edit.batchItems||[]).filter(m=>m.scheduleKey===commonKey).map(m=>String(m.id));
      pk._onDismiss=null;pk.classList.remove('cat-mode');pkbx.classList.remove('cat-mode','memory-box');
      pkbx.innerHTML=`<div class="clarify-kicker">زمان‌بندی اختصاصی</div>
        <h4>زمان بعضی اعضا متفاوت است</h4>
        <div class="clarify-note">تغییر زمان روی چه کسانی اعمال شود؟</div>
        <div class="delegated-actions">
          <button type="button" class="op on" id="batch-scope-common">فقط اعضای با زمان مشترک (${fa(commonIds.length)} نفر)</button>
          <button type="button" class="op" id="batch-scope-all">همه اعضا حتی زمان اختصاصی (${fa((edit.batchItems||[]).length)} نفر)</button>
        </div>`;
      pkbx.querySelector('#batch-scope-common').onclick=()=>{
        edit.scheduleScope='common';
        edit.scheduleTargetIds=commonIds;
        pk.classList.remove('show');
        sb.click();
      };
      pkbx.querySelector('#batch-scope-all').onclick=()=>{
        edit.scheduleScope='all';
        edit.scheduleTargetIds=null;
        pk.classList.remove('show');
        sb.click();
      };
      pk.classList.add('show');
      return;
    }

    if(edit.kind==='batch'&&scheduleChanged&&Array.isArray(edit.scheduleTargetIds)){
      patch.scheduleTargetIds=edit.scheduleTargetIds;
    }

    const saveOp=hasPatchChanges
      ? (edit.kind==='batch'
          ? (typeof updateDelegationBatch==='function'?updateDelegationBatch(edit.batchId,patch):null)
          : (typeof updateDelegation==='function'?updateDelegation(edit.id,patch):null))
      : Promise.resolve(null);
    if(hasPatchChanges&&!saveOp){toast('سرویس تیمی در دسترس نیست.',4000);return}
    sb.disabled=true;
    return Promise.resolve(saveOp).then(async()=>{
      let addedCount=0;
      let addFailed=false;
      let upgradedBatchId=edit.kind==='batch'?edit.batchId:null;
      const sameTeamExtras=extraRecipients.filter(r=>String(r.teamId)===String(edit.teamId));
      const otherTeamExtras=extraRecipients.filter(r=>String(r.teamId)!==String(edit.teamId));

      if(sameTeamExtras.length){
        try{
          if(typeof addMembersToDelegation==='function'){
            const res=await addMembersToDelegation({
              delegationId:edit.id,
              batchId:edit.batchId,
              userIds:sameTeamExtras.map(r=>r.userId),
              date:g.date,
              time:nextTime,
              slot:nextSlot,
            });
            addedCount+=Array.isArray(res?.added)?res.added.length:0;
            if(res?.batchId)upgradedBatchId=res.batchId;
          }else if(typeof createTeamDelegation==='function'){
            const multiRes=await sendDelegationsAcrossTeams(sameTeamExtras,{
              includeSelf:false,teamProject:scopedTp,title:ttl,note:finalNote,date:g.date,time:nextTime,slot:nextSlot,priority:g.p,
            });
            addedCount+=multiRes.userCount;
          }
        }catch{
          addFailed=true;
        }
      }
      if(otherTeamExtras.length&&typeof createTeamDelegation==='function'){
        try{
          const multiRes=await sendDelegationsAcrossTeams(otherTeamExtras,{
            includeSelf:false,teamProject:scopedTp,title:ttl,note:finalNote,date:g.date,time:nextTime,slot:nextSlot,priority:g.p,
          });
          addedCount+=multiRes.userCount;
        }catch{
          addFailed=true;
        }
      }

      let addedSelf=false;
      let removedSelf=false;
      let keptDoneSelf=false;
      const delegationLink={
        kind:upgradedBatchId?'batch':'single',
        id:upgradedBatchId?null:String(edit.id||''),
        batchId:upgradedBatchId?String(upgradedBatchId):null,
        teamId:String(edit.teamId||''),
      };
      if(Array.isArray(S.tasks)){
        const existingSelf=edit.selfTaskId!=null?S.tasks.find(t=>String(t.id)===String(edit.selfTaskId)):null;
        if(wantSelf){
          if(existingSelf){
            existingSelf.title=ttl;
            existingSelf.note=finalNote;
            existingSelf.date=g.date;
            existingSelf.time=nextTime;
            existingSelf.s=nextSlot;
            existingSelf.p=g.p;
            existingSelf.meta=Object.assign({},existingSelf.meta||{},{domain:'work',delegationLink});
            if(scopedTp)existingSelf.meta.teamProject=scopedTp;
            else delete existingSelf.meta.teamProject;
            if(typeof schedulePersonalCalendarSync==='function')schedulePersonalCalendarSync(existingSelf.id);
            if(typeof save==='function')save();
          }else if(typeof buildLocalTeamTask==='function'){
            const teamObj=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teams)?TEAM.teams.find(tm=>tm.id===edit.teamId):null)||{id:edit.teamId,name:edit.teamName||'تیم'};
            const localTask=buildLocalTeamTask({teamId:edit.teamId,title:ttl,note:finalNote,date:g.date,time:nextTime,slot:nextSlot,priority:g.p,delegationLink},teamObj,scopedTp);
            if(!duplicateOf(localTask)){
              S.tasks=[...S.tasks,localTask];
              if(typeof save==='function')save();
              addedSelf=true;
            }
          }
        }else if(existingSelf&&edit.selfTaskLinked){
          // Safe removal ONLY when linked by stable delegationLink ID and never delete completed records
          if(existingSelf.done){
            keptDoneSelf=true;
          }else{
            S.tasks=S.tasks.filter(t=>String(t.id)!==String(existingSelf.id));
            if(typeof schedulePersonalCalendarSync==='function')schedulePersonalCalendarSync(existingSelf.id);
            if(typeof save==='function')save();
            removedSelf=true;
          }
        }
      }

      sb.disabled=false;
      S.editOutbox=null;
      resetSheetAssigneeState(false);
      closeSheet();S.pv=null;S.sheetTeamProject=null;clearSheetDraft();render();

      if(addFailed){
        const baseMsg=hasPatchChanges?'تغییرات اصلی ذخیره شد، ':'';
        toast(baseMsg+'اما افزودن هم‌تیمی جدید انجام نشد؛ اتصال را بررسی کن و دوباره تلاش کن.',5000);
      }else if(keptDoneSelf){
        toast('ارجاع به‌روزرسانی شد؛ کپی شخصی انجام‌شده شما حفظ شد.',4200);
      }else if(removedSelf){
        toast('ارجاع به‌روزرسانی شد و کپی شخصی شما حذف شد.',3600);
      }else if(addedCount&&addedSelf){
        toast(`ارجاع به‌روزرسانی شد و برای ${fa(addedCount)} نفر جدید و خودت هم ثبت شد.`,3600);
      }else if(addedCount){
        toast(hasPatchChanges?`ارجاع به‌روزرسانی شد و ${fa(addedCount)} هم‌تیمی جدید اضافه شد.`:`${fa(addedCount)} هم‌تیمی جدید به ارجاع اضافه شد.`,3600);
      }else if(addedSelf){
        toast((edit.kind==='batch'?'ارجاع گروهی به‌روزرسانی شد':'ارجاع به‌روزرسانی شد')+' و به کارهای خودت هم اضافه شد.',3400);
      }else{
        toast(edit.kind==='batch'?'ارجاع گروهی به‌روزرسانی شد.':'ارجاع به‌روزرسانی شد.',3000);
      }
    }).catch(()=>{
      sb.disabled=false;
      toast('ذخیره تغییرات انجام نشد؛ اتصال را بررسی کن.',4000);
    });
  }
  if(S.edit){
    const original=byId(S.edit);
    if(!original){toast(storageError,4500);return}
    const editId=S.edit;
    const isDelegatingEdit=Boolean(S.sheetAssigneeTeam||selectedAssignees.length);
    if(isDelegatingEdit){
      const keepSelf=Boolean(S.sheetIncludeSelf);
      const t=JSON.parse(JSON.stringify(original));
      const changes={title:ttl,note:finalNote,c:g.c,p:g.p,s:g.s,date:g.date,rep:g.rep||null,every:g.rep===REP_H?(g.every||8):null,until:g.rep?(g.until||null):null,time:g.time||null,meta:Object.assign({},t&&t.meta||{},g.meta||{},analyzed.meta||{})};
    if(S.sheetReminderMinutes!==undefined)changes.meta.reminderMinutes=S.sheetReminderMinutes;
    else delete changes.meta.reminderMinutes;
      changes.meta.domain='work';
      const targetTeam=S.sheetAssigneeTeam||(teams.find(tm=>tm.id===selectedAssignees[0].teamId)||{id:selectedAssignees[0].teamId,name:selectedAssignees[0].teamName||'تیم'});
      const scopedTp=teamProject&&teamProject.teamId===targetTeam.id?teamProject:null;
      if(scopedTp){changes.meta.teamProject=scopedTp;delete changes.meta.project}
      else delete changes.meta.teamProject;
      const teamGroups=selectedAssignees.length>1?groupAssigneesByTeam(selectedAssignees):[];
      const isCrossTeam=!S.sheetAssigneeTeam&&teamGroups.length>1;
      const pendingSubtasks=(typeof normalizeSubtasks==='function'?normalizeSubtasks(S.sheetSubtasks):[]);
      const sendOp=isCrossTeam
        ? (typeof createTeamDelegation==='function'?sendDelegationsAcrossTeams(selectedAssignees,{
            includeSelf:false,
            teamProject,
            title:ttl,
            note:finalNote,
            date:g.date,
            time:g.time||null,
            slot:g.s,
            priority:g.p,
            c:g.c,
            subtasks:pendingSubtasks,
          }):null)
        : (S.sheetAssigneeTeam||selectedAssignees.length>1)
          ? (typeof createTeamDelegation==='function'?createTeamDelegation({
              teamId:targetTeam.id,
              userIds:selectedAssignees.length>1?selectedAssignees.map(a=>a.userId):undefined,
              projectId:scopedTp?.id||null,
              teamProject:scopedTp,
              includeSelf:false,
              title:ttl,
              note:finalNote,
              date:g.date,
              time:g.time||null,
              slot:g.s,
              priority:g.p,
              c:g.c,
              subtasks:pendingSubtasks,
            }):null)
          : (typeof createDelegation==='function'?createDelegation({
              teamId:selectedAssignees[0].teamId,
              toUserId:selectedAssignees[0].userId,
              projectId:scopedTp?.id||null,
              title:ttl,
              note:finalNote,
              date:g.date,
              time:g.time||null,
              slot:g.s,
              priority:g.p,
              subtasks:pendingSubtasks,
            }):null);
      if(!sendOp){toast('سرویس تیمی در دسترس نیست.',4000);return}
      const userCount=S.sheetAssigneeTeam?0:(isCrossTeam?teamGroups.reduce((s,grp)=>s+grp.userIds.length,0):selectedAssignees.length);
      const targetLabel=S.sheetAssigneeTeam
        ? `تیم ${targetTeam.name}`
        : isCrossTeam
          ? `${fa(userCount)} نفر (${fa(teamGroups.length)} تیم)`
          : (userCount===1?selectedAssignees[0].displayName:`${fa(userCount)} نفر`);
      sb.disabled=true;
      return Promise.resolve(sendOp).then(()=>{
        sb.disabled=false;
        if(keepSelf){
          Object.assign(t,changes);
          persistTask(t,true);
        }else{
          remove(editId);
        }
        closeSheet();S.day=g.date;S.pv=null;S.edit=null;resetSheetAssigneeState(false);S.sheetTeamProject=null;clearSheetDraft();render();
        toast(keepSelf?`کار برای ${targetLabel} و خودت ثبت شد.`:`کار به ${targetLabel} سپرده شد.`,3500);
      }).catch(err=>{
        sb.disabled=false;
        const msg=(err?.code==='no_other_members'||err?.message==='no_other_members')
          ?'عضو دیگری در این تیم نیست؛ برای خودت تیک «خودم هم هستم» را بزن.'
          :(err?.message==='team_unavailable_file_protocol'
            ?'ارجاع تیمی روی فایل محلی در دسترس نیست؛ از نسخه وب استفاده کن.'
            :'ارسال کار انجام نشد؛ کار شخصی‌ات بدون تغییر باقی ماند.');
        toast(msg,4500);
      });
    }
    const t=JSON.parse(JSON.stringify(original));
    const changes={title:ttl,note:finalNote,c:g.c,p:g.p,s:g.s,date:g.date,rep:g.rep||null,every:g.rep===REP_H?(g.every||8):null,until:g.rep?(g.until||null):null,time:g.time||null,meta:Object.assign({},t&&t.meta||{},g.meta||{},analyzed.meta||{})};
    if(S.sheetReminderMinutes!==undefined)changes.meta.reminderMinutes=S.sheetReminderMinutes;
    else delete changes.meta.reminderMinutes;
    const editedSubtasks=typeof normalizeSubtasks==='function'?normalizeSubtasks(S.sheetSubtasks):[];
    if(editedSubtasks.length)changes.meta.subtasks=editedSubtasks;
    else delete changes.meta.subtasks;
    changes.meta.domain=S.space;
    if(project){changes.meta.project=project;delete changes.meta.teamProject}
    else if(teamProject){changes.meta.teamProject=teamProject;delete changes.meta.project}
    else{delete changes.meta.project;delete changes.meta.teamProject}
    if(duplicateOf(changes,S.edit)){toast('این کار قبلاً با همین روز و ساعت ثبت شده است.',4000);return}

    const oldDate=t.date;
    Object.assign(t,changes);
    if(t.meta.graphSource&&oldDate!==t.date)t.meta.notBefore=t.date;
    const question=detectImportantAmbiguity(t),entry=question?registerClarificationQuestion(t,question):null;
    if(!persistTask(t,true))return;
    if(oldDate!==t.date)recordTaskPostponedBehavior(t,oldDate,t.date,t.date>oldDate?'postponed':'rescheduled');
    if(g.c!==analyzed.c)learnCat(txt,g.c);
    closeSheet();S.day=g.date;S.pv=null;S.edit=null;S.sheetTeamProject=null;clearSheetDraft();render();
    if(entry)setTimeout(()=>clarificationPicker(t,question,entry),80);else toast('تغییرات ذخیره شد.',2600);
    return;
  }
  if(S.sheetAssigneeAmbiguous?.length&&!selectedAssignees.length){
    chooseSheetAssignee(S.sheetAssigneeAmbiguous,()=>saveTaskFromSheet());
    return;
  }
  if(S.sheetAssigneeTeamAmbiguous?.length&&!S.sheetAssigneeTeam&&!selectedAssignees.length){
    chooseSheetAssignee(S.sheetAssigneeTeamAmbiguous,()=>saveTaskFromSheet());
    return;
  }
  if(S.forwardingFrom&&!S.sheetAssigneeTeam&&!selectedAssignees.length){
    chooseSheetAssignee();
    toast('ابتدا هم‌تیمی یا تیم مقصد را انتخاب کن.',3000);
    return;
  }
  const isForwarding=Boolean(S.forwardingFrom);
  if(S.sheetAssigneeTeam||selectedAssignees.length>1){
    if(typeof createTeamDelegation!=='function'){toast('سرویس تیمی در دسترس نیست.',4000);return}
    const includeSelf=Boolean(S.sheetIncludeSelf);
    const teamGroups=selectedAssignees.length>1?groupAssigneesByTeam(selectedAssignees):[];
    const isCrossTeam=!S.sheetAssigneeTeam&&teamGroups.length>1;
    const team=S.sheetAssigneeTeam||(teams.find(t=>t.id===selectedAssignees[0].teamId)||{id:selectedAssignees[0].teamId,name:selectedAssignees[0].teamName||'تیم'});
    const scopedTp=teamProject&&teamProject.teamId===team.id?teamProject:null;
    const userIds=selectedAssignees.length>1?selectedAssignees.map(a=>a.userId):undefined;
    sb.disabled=true;
    const sheetSubtasks=typeof normalizeSubtasks==='function'?normalizeSubtasks(S.sheetSubtasks):[];
    const opPromise=isCrossTeam
      ? sendDelegationsAcrossTeams(selectedAssignees,{
          includeSelf,
          teamProject,
          title:ttl,
          note:finalNote,
          date:g.date,
          time:g.time||null,
          slot:g.s,
          priority:g.p,
          c:g.c,
          subtasks:sheetSubtasks,
        })
      : createTeamDelegation({
          teamId:team.id,
          userIds,
          projectId:scopedTp?.id||null,
          teamProject:scopedTp,
          includeSelf,
          title:ttl,
          note:finalNote,
          date:g.date,
          time:g.time||null,
          slot:g.s,
          priority:g.p,
          c:g.c,
          subtasks:sheetSubtasks,
        });
    return Promise.resolve(opPromise).then(res=>{
      sb.disabled=false;
      S.onboardingGuide=null;
      const allResList=isCrossTeam?(res?.results||[]):[res];
      if(parentForPrereq&&typeof addTaskPrerequisite==='function'){
        for(const r of allResList){
          const batchId=r?.batchId||(Array.isArray(r?.delegations)&&r.delegations.length>1?r.delegations[0]?.batchId:null);
          if(batchId)addTaskPrerequisite(parentForPrereq,{kind:'outbox-batch',batchId,title:ttl,toName:r?.delegations?.[0]?.teamName||team.name});
          else if(r?.delegation?.id)addTaskPrerequisite(parentForPrereq,{kind:'outbox',id:r.delegation.id,title:ttl,toName:r.delegation.toName||team.name});
          if(r?.localTask?.id){
            setExplicitTaskPriority(r.localTask,'پیش‌نیاز کار «'+(parentTaskObj?.title||'')+'»');
            addTaskPrerequisite(parentForPrereq,{kind:'task',id:r.localTask.id,title:ttl});
          }
        }
      }
      closeSheet();S.day=g.date;S.pv=null;resetSheetAssigneeState(false);S.sheetTeamProject=null;clearSheetDraft();render();
      if(isForwarding){
        toast('کار ارجاع داده شد؛ تا انجام آن در فهرست تو منتظر می‌ماند.',3800);
      }else if(parentForPrereq){
        toast('پیش‌نیاز تیمی ثبت شد؛ تا انجام آن کار اصلی منتظر می‌ماند.',3800);
      }else if(isCrossTeam){
        toast(includeSelf?`کار برای ${fa(res.userCount)} نفر از ${fa(res.teamCount)} تیم و خودت ثبت شد.`:`کار برای ${fa(res.userCount)} نفر از ${fa(res.teamCount)} تیم ارجاع داده شد.`,3600);
      }else if(userIds){
        toast(includeSelf?`کار برای ${fa(userIds.length)} نفر و خودت ثبت شد.`:`کار برای ${fa(userIds.length)} نفر ارجاع داده شد.`,3500);
      }else{
        toast(includeSelf?`کار به تیم ${team.name} و خودت ثبت شد.`:`کار به تیم ${team.name} ارجاع داده شد.`,3500);
      }
    }).catch(err=>{
      sb.disabled=false;
      const msg=(err?.code==='no_other_members'||err?.message==='no_other_members')
        ?'عضو دیگری در این تیم نیست؛ برای خودت تیک «خودم هم هستم» را بزن.'
        :(err?.message==='team_unavailable_file_protocol'
          ?'ارجاع تیمی روی فایل محلی در دسترس نیست؛ از نسخه وب استفاده کن.'
          :'ارسال کار به تیم انجام نشد؛ اتصال اینترنت را بررسی کن و دوباره تلاش کن.');
      toast(msg,4500);
    });
  }
  if(selectedAssignees.length===1){
    const assignee=selectedAssignees[0];
    const includeSelf=Boolean(S.sheetIncludeSelf);
    const scopedTp=teamProject&&teamProject.teamId===assignee.teamId?teamProject:null;
    if(includeSelf&&typeof createTeamDelegation==='function'){
      sb.disabled=true;
      const singleSelfSubtasks=typeof normalizeSubtasks==='function'?normalizeSubtasks(S.sheetSubtasks):[];
      return Promise.resolve(createTeamDelegation({
        teamId:assignee.teamId,
        userIds:[assignee.userId],
        projectId:scopedTp?.id||null,
        teamProject:scopedTp,
        includeSelf:true,
        title:ttl,
        note:finalNote,
        date:g.date,
        time:g.time||null,
        slot:g.s,
        priority:g.p,
        c:g.c,
        subtasks:singleSelfSubtasks,
      })).then(res=>{
        sb.disabled=false;
        S.onboardingGuide=null;
        const del=res?.delegation||null;
        if(parentForPrereq&&del?.id&&typeof addTaskPrerequisite==='function'){
          addTaskPrerequisite(parentForPrereq,{kind:'outbox',id:del.id,title:ttl,toName:del.toName||assignee.displayName});
        }
        if(parentForPrereq&&res?.localTask?.id&&typeof addTaskPrerequisite==='function'){
          setExplicitTaskPriority(res.localTask,'پیش‌نیاز کار «'+(parentTaskObj?.title||'')+'»');
          addTaskPrerequisite(parentForPrereq,{kind:'task',id:res.localTask.id,title:ttl});
        }
        closeSheet();S.day=g.date;S.pv=null;resetSheetAssigneeState(false);S.sheetTeamProject=null;clearSheetDraft();render();
        toast(`کار برای ${assignee.displayName} و خودت ثبت شد.`,3500);
      }).catch(err=>{
        sb.disabled=false;
        const msg=err?.message==='team_unavailable_file_protocol'
          ?'ارجاع تیمی روی فایل محلی در دسترس نیست؛ از نسخه وب استفاده کن.'
          :'ارسال کار به هم‌تیمی انجام نشد؛ اتصال اینترنت را بررسی کن و دوباره تلاش کن.';
        toast(msg,4500);
      });
    }
    if(typeof createDelegation!=='function'){toast('سرویس تیمی در دسترس نیست.',4000);return}
    sb.disabled=true;
    const singleSubtasks=typeof normalizeSubtasks==='function'?normalizeSubtasks(S.sheetSubtasks):[];
    return Promise.resolve(createDelegation({
      teamId:assignee.teamId,
      toUserId:assignee.userId,
      projectId:scopedTp?.id||null,
      title:ttl,
      note:finalNote,
      date:g.date,
      time:g.time||null,
      slot:g.s,
      priority:g.p,
      subtasks:singleSubtasks,
    })).then(del=>{
      sb.disabled=false;
      S.onboardingGuide=null;
      if(parentForPrereq&&del?.id&&typeof addTaskPrerequisite==='function'){
        addTaskPrerequisite(parentForPrereq,{kind:'outbox',id:del.id,title:ttl,toName:del.toName||assignee.displayName});
      }
      closeSheet();S.day=g.date;S.pv=null;resetSheetAssigneeState(false);S.sheetTeamProject=null;clearSheetDraft();render();
      if(isForwarding){
        toast(`کار به ${assignee.displayName} ارجاع داده شد؛ تا انجام آن در فهرست تو منتظر می‌ماند.`,3800);
      }else if(parentForPrereq){
        toast(`پیش‌نیاز به ${assignee.displayName} سپرده شد؛ تا انجام آن کار اصلی منتظر می‌ماند.`,3800);
      }else{
        toast(`کار به ${assignee.displayName} ارجاع داده شد.`,3500);
      }
    }).catch(err=>{
      sb.disabled=false;
      const msg=err?.message==='team_unavailable_file_protocol'
        ?'ارجاع تیمی روی فایل محلی در دسترس نیست؛ از نسخه وب استفاده کن.'
        :'ارسال کار به هم‌تیمی انجام نشد؛ اتصال اینترنت را بررسی کن و دوباره تلاش کن.';
      toast(msg,4500);
    });
  }
  const newTask={id:Date.now(),title:ttl,note:finalNote,c:g.c,p:g.p,s:g.s,date:g.date,done:false,rep:g.rep||null,every:g.rep===REP_H?(g.every||8):null,until:g.rep?(g.until||null):null,time:g.time||null,rem:g.p===0,meta:Object.assign({},g.meta||{},analyzed.meta||{})};
  if(S.sheetReminderMinutes!==undefined)newTask.meta.reminderMinutes=S.sheetReminderMinutes;
  const newSubtasks=typeof normalizeSubtasks==='function'?normalizeSubtasks(S.sheetSubtasks):[];
  if(newSubtasks.length)newTask.meta.subtasks=newSubtasks;
  newTask.meta.domain=S.space;
  if(project)newTask.meta.project=project;
  else if(teamProject)newTask.meta.teamProject=teamProject;
  if(duplicateOf(newTask)){toast('این کار قبلاً با همین روز و ساعت ثبت شده است.',4000);return}
  if(S.followupParent){const parent=byId(S.followupParent);if(parent)newTask.meta.prerequisiteTaskIds=[...new Set([...(newTask.meta.prerequisiteTaskIds||[]),parent.id])]}

  const question=detectImportantAmbiguity(newTask),entry=question?registerClarificationQuestion(newTask,question):null;
  if(!persistTask(newTask))return;
  if(parentForPrereq&&typeof addTaskPrerequisite==='function'){
    setExplicitTaskPriority(newTask,'پیش‌نیاز کار «'+(parentTaskObj?.title||'')+'»');
    addTaskPrerequisite(parentForPrereq,{kind:'task',id:newTask.id,title:newTask.title});
  }
  if(g.c!==analyzed.c)learnCat(txt,g.c);
  S.onboardingGuide=null;
  closeSheet();S.tab=0;S.day=g.date;S.pv=null;resetSheetAssigneeState(false);S.sheetTeamProject=null;clearSheetDraft();render();
  if(parentForPrereq)toast('پیش‌نیاز ثبت شد و کار اصلی تا انجام آن کنار گذاشته شد.',3800);
  else if(entry)setTimeout(()=>clarificationPicker(newTask,question,entry),80);
  else toast(`کار ثبت شد${g.rep?' · '+repLabel(g)+(g.until?' تا '+fa(jdate(g.until)):''):''} · پیشنهاد: ${dl}${g.time?' '+fa(g.time):''}`);
};

document.getElementById('sh-del').onclick=()=>{
  if(S.editOutbox){
    const edit=S.editOutbox;
    closeSheet();
    if(edit.kind==='batch')openOutboxBatchDeletePicker(edit.batchId);
    else openOutboxDeletePicker(edit.id);
    return;
  }
  if(!S.edit)return;
  const id=S.edit;S.edit=null;closeSheet();removeWithUndo(id);
};

document.querySelectorAll('nav button[data-tab]').forEach(b=>b.onclick=()=>{
  const next=+b.dataset.tab;
  if(next===12&&typeof cancelTaskVoice==='function')cancelTaskVoice();
  S.tab=next;
  if(S.tab===7&&!S.taskMode)S.taskMode='today';
  if(S.tab===2||S.tab===3){S.month=TODAY();S.day=TODAY()}
  if(S.tab===4)S.cat=null;
  if(S.tab===12&&typeof resetDailyReportToToday==='function')resetDailyReportToToday();
  else if(S.tab===12&&typeof TODAY==='function'&&typeof REPORT_ACTIVE_DATE!=='undefined')REPORT_ACTIVE_DATE=TODAY();
  if(typeof ensureTeamSync==='function')ensureTeamSync(next===10?0:undefined).catch(()=>{});
  render();
});


const sideMenu=document.getElementById('side-menu'),menuBtn=document.getElementById('menu-btn');
function openMenu(){sideMenu.classList.add('show');sideMenu.setAttribute('aria-hidden','false');menuBtn.setAttribute('aria-expanded','true');document.body.classList.add('menu-open')}
function closeMenu(){sideMenu.classList.remove('show');sideMenu.setAttribute('aria-hidden','true');menuBtn.setAttribute('aria-expanded','false');document.body.classList.remove('menu-open')}
menuBtn.onclick=openMenu;
document.getElementById('menu-close').onclick=closeMenu;
sideMenu.querySelector('.side-scrim').onclick=closeMenu;
function priorityComparePool(date=TODAY()){
  const all=tasksInSpace();
  const overdue=all.filter(t=>!t.rep&&!t.done&&t.date<date);
  const todayList=instOn(date,all).filter(t=>!t.done);
  const seen=new Set();
  const tasks=[];
  let timedCount=0,blockedCount=0;
  for(const t of [...overdue,...todayList]){
    if(!t||t.meta?.advisorStudy)continue;
    const key=decisionKey(t);
    if(seen.has(key))continue;
    seen.add(key);
    if(typeof graphReadiness==='function'&&graphReadiness(t,date).kind==='prerequisite'){
      blockedCount++;
      continue;
    }
    if(t.time){
      timedCount++;
      continue;
    }
    tasks.push(t);
  }
  return {tasks,timedCount,blockedCount};
}

function estimateBinaryInsertComparisons(n){
  let total=0;
  for(let i=1;i<n;i++)total+=Math.ceil(Math.log2(i+1));
  return total;
}

function priorityDuelCardHtml(task,side){
  const note=taskNoteText(task);
  const chips=catChip(task)
    +(task.date<TODAY()?`<span class="chip c-prog task-meta-chip">${fa(diffDays(TODAY(),task.date))} روز عقب</span>`:'')
    +(typeof taskRepeatChip==='function'?taskRepeatChip(task):'')
    +(task.meta?.delegated?`<span class="chip c-inf task-meta-chip">از طرف ${esc(task.meta.delegated.fromName||'هم‌تیمی')}</span>`:'');
  return `<button type="button" class="priority-duel-card" data-priority-pick="${side}">
    <b>${esc(task.title)}</b>
    ${note?`<small>${esc(note)}</small>`:''}
    <div class="chips">${chips}</div>
  </button>`;
}

function openPriorityCompareModal(){
  const today=TODAY();
  const {tasks,timedCount,blockedCount}=priorityComparePool(today);
  pk._onDismiss=null;pk.classList.remove('cat-mode');pkbx.classList.remove('cat-mode','memory-box');pkbx.classList.add('priority-box');
  const closeModal=()=>{pk.classList.remove('show');pkbx.classList.remove('priority-box')};
  const excludedParts=[];
  if(timedCount)excludedParts.push(`${fa(timedCount)} کار ساعت‌دار`);
  if(blockedCount)excludedParts.push(`${fa(blockedCount)} کار منتظر پیش‌نیاز`);
  const excludedNote=excludedParts.length?`${excludedParts.join(' و ')} جدا نگه داشته شدند.`:'';
  if(tasks.length<2){
    pkbx.innerHTML=`<div class="clarify-kicker">اولویت‌بندی امروز</div>
      <h4>حداقل ۲ کار بدون ساعت لازم است</h4>
      <div class="clarify-note">الان فقط ${fa(tasks.length)} کار بدون ساعت برای مقایسه داری.${excludedNote?' '+excludedNote:''}</div>
      <div class="priority-actions"><button type="button" class="op on" id="priority-close">باشه</button></div>`;
    pkbx.querySelector('#priority-close').onclick=closeModal;
    pk.classList.add('show');
    return;
  }

  const maxSteps=estimateBinaryInsertComparisons(tasks.length);
  const startState=()=>{
    const sorted=[tasks[0]];
    const idx=1;
    return {sorted,idx,lo:0,hi:sorted.length,steps:0,history:[]};
  };
  let state=startState();

  const renderResult=()=>{
    pkbx.innerHTML=`<div class="clarify-kicker">اولویت‌بندی امروز کامل شد</div>
      <h4>ترتیب پیشنهادی کارهای امروز</h4>
      ${excludedNote?`<div class="clarify-note">${excludedNote}</div>`:''}
      <div class="priority-result-list">${state.sorted.map((t,i)=>`<div class="priority-result-row">
        <span class="priority-result-rank">${fa(String(i+1).padStart(2,'0'))}</span>
        <div class="priority-result-body"><b>${esc(t.title)}</b>${t.meta?.delegated?`<small>از طرف ${esc(t.meta.delegated.fromName||'هم‌تیمی')}</small>`:''}</div>
      </div>`).join('')}</div>
      <div class="priority-actions">
        <button type="button" class="op" id="priority-restart">مقایسه دوباره</button>
        <button type="button" class="op on" id="priority-apply">تأیید و اعمال ترتیب</button>
      </div>`;
    pkbx.querySelector('#priority-restart').onclick=()=>{state=startState();drawStep()};
    pkbx.querySelector('#priority-apply').onclick=()=>{
      const order=state.sorted.map(decisionKey);
      if(typeof saveDailyPriorityOrder==='function')saveDailyPriorityOrder(order,today);
      closeModal();
      render();
      toast('ترتیب اولویت امروز ذخیره شد.',3000);
    };
  };

  const drawStep=()=>{
    if(state.idx>=tasks.length){renderResult();return}
    const mid=Math.floor((state.lo+state.hi)/2);
    const candidate=tasks[state.idx];
    const pivot=state.sorted[mid];
    const pct=Math.min(98,Math.round((state.steps/Math.max(1,maxSteps))*100));
    pkbx.innerHTML=`<div class="clarify-kicker">اولویت‌بندی امروز</div>
      <h4>کدام کار اولویت بالاتری دارد؟</h4>
      <div class="priority-progress-wrap">
        <div class="priority-progress-meta"><span>مقایسه ${fa(state.steps+1)} از حدود ${fa(maxSteps)}</span><span>${fa(pct)}٪</span></div>
        <div class="priority-progress-bar"><i style="width:${pct}%"></i></div>
      </div>
      ${excludedNote?`<div class="clarify-note">${excludedNote}</div>`:''}
      <div class="priority-duel">
        ${priorityDuelCardHtml(candidate,'candidate')}
        <div class="priority-vs">یا</div>
        ${priorityDuelCardHtml(pivot,'pivot')}
      </div>
      <div class="priority-actions">
        ${state.history.length?'<button type="button" class="op" id="priority-undo">قبلی</button>':''}
        <button type="button" class="op" id="priority-close">بستن</button>
      </div>`;
    const choose=candidateWins=>{
      state.history.push({
        sorted:[...state.sorted],
        idx:state.idx,
        lo:state.lo,
        hi:state.hi,
        steps:state.steps,
      });
      state.steps++;
      if(candidateWins)state.hi=mid;
      else state.lo=mid+1;
      if(state.lo>=state.hi){
        state.sorted.splice(state.lo,0,candidate);
        state.idx++;
        state.lo=0;
        state.hi=state.sorted.length;
      }
      drawStep();
    };
    pkbx.querySelector('[data-priority-pick="candidate"]').onclick=()=>choose(true);
    pkbx.querySelector('[data-priority-pick="pivot"]').onclick=()=>choose(false);
    const undoBtn=pkbx.querySelector('#priority-undo');
    if(undoBtn)undoBtn.onclick=()=>{
      const prev=state.history.pop();
      if(prev){state={...prev,history:state.history};drawStep()}
    };
    pkbx.querySelector('#priority-close').onclick=closeModal;
  };
  drawStep();
  pk.classList.add('show');
}

document.getElementById('menu-advisor')?.addEventListener?.('click',()=>{S.tab=0;closeMenu();if(typeof ensureTeamSync==='function')ensureTeamSync().catch(()=>{});render()});
document.getElementById('menu-prioritize')?.addEventListener?.('click',()=>{closeMenu();openPriorityCompareModal()});
document.getElementById('menu-daily-report')?.addEventListener?.('click',()=>{S.tab=12;if(typeof resetDailyReportToToday==='function')resetDailyReportToToday();closeMenu();render()});
document.getElementById('menu-tasks').onclick=()=>{S.tab=7;S.taskMode=S.taskMode||'today';closeMenu();if(typeof ensureTeamSync==='function')ensureTeamSync().catch(()=>{});render()};
document.getElementById('menu-categories').onclick=()=>{S.tab=4;S.cat=null;closeMenu();if(typeof ensureTeamSync==='function')ensureTeamSync().catch(()=>{});render()};
const menuOutbox=document.getElementById('menu-outbox');
if(menuOutbox)menuOutbox.onclick=()=>{S.tab=10;closeMenu();if(typeof ensureTeamSync==='function')ensureTeamSync(0).catch(()=>{});render()};
const menuTeams=document.getElementById('menu-teams');
if(menuTeams)menuTeams.onclick=()=>{S.tab=11;closeMenu();if(typeof ensureTeamSync==='function')ensureTeamSync(0).catch(()=>{});render()};
document.getElementById('menu-settings').onclick=()=>{
  S.tab=9;closeMenu();
  if(typeof fetchCalendarStatus==='function')fetchCalendarStatus().catch(()=>{});
  render();
  document.getElementById('settings-title').focus();
};
const menuLogout=document.getElementById('menu-logout');
if(menuLogout)menuLogout.onclick=()=>{closeMenu();openTeamLogoutPicker()};
document.getElementById('settings-backup').onclick=doBackup;
document.getElementById('settings-restore').onclick=()=>impEl?.click();
document.getElementById('settings-clear-tasks').onclick=clearAllTasks;
function renderCalendarSettings(){
  const connectBtn=document.getElementById('gcal-connect');
  const syncBtn=document.getElementById('gcal-sync');
  const discBtn=document.getElementById('gcal-disconnect');
  const statusEl=document.getElementById('gcal-status');
  if(!connectBtn||!syncBtn||!discBtn||!statusEl)return;
  const cal=typeof TEAM!=='undefined'&&TEAM?.calendar?TEAM.calendar:{};
  if(typeof isFileProtocol==='function'&&isFileProtocol()){
    connectBtn.hidden=false;connectBtn.disabled=true;
    syncBtn.hidden=true;discBtn.hidden=true;
    statusEl.textContent='اتصال Google Calendar فقط در نسخهٔ آنلاین (وب‌اپ) فعال است.';
    return;
  }
  if(cal.configured===false){
    connectBtn.hidden=false;connectBtn.disabled=true;
    syncBtn.hidden=true;discBtn.hidden=true;
    statusEl.textContent='تنظیمات اتصال Google Calendar هنوز روی سرور کامل نشده است.';
    return;
  }
  connectBtn.disabled=false;
  if(cal.connected){
    connectBtn.hidden=true;
    syncBtn.hidden=false;
    discBtn.hidden=false;
    const syncInfo=cal.lastSyncAt
      ? ' · آخرین همگام‌سازی: '+new Date(cal.lastSyncAt).toLocaleString('fa-IR',{hour:'2-digit',minute:'2-digit',month:'short',day:'numeric'})
      : '';
    statusEl.textContent=`متصل به ${cal.email||'حساب گوگل'} · تقویم «chika»${syncInfo}${cal.lastError?` (${cal.lastError})`:''}`;
  }else{
    connectBtn.hidden=false;
    connectBtn.textContent=cal.lastError==='google_revoked'?'اتصال مجدد به Google Calendar':'اتصال به Google Calendar';
    syncBtn.hidden=true;
    discBtn.hidden=true;
    statusEl.textContent=cal.lastError==='google_revoked'
      ?'دسترسی Google Calendar قطع شده است؛ دوباره متصل شو.'
      :'کارهای شخصی و تیمی به‌صورت خودکار و یک‌طرفه در تقویم اختصاصی «chika» ثبت می‌شوند.';
  }
}
const gcalConnectBtn=document.getElementById('gcal-connect');
const gcalSyncBtn=document.getElementById('gcal-sync');
const gcalDiscBtn=document.getElementById('gcal-disconnect');
if(gcalConnectBtn){
  gcalConnectBtn.onclick=async()=>{
    if(typeof connectGoogleCalendar!=='function')return;
    gcalConnectBtn.disabled=true;
    try{await connectGoogleCalendar()}
    catch(err){
      gcalConnectBtn.disabled=false;
      const msg=err?.code==='calendar_not_configured'
        ?'کلیدهای Google Calendar روی سرور تنظیم نشده‌اند.'
        :'اتصال به Google Calendar برقرار نشد.';
      const st=document.getElementById('gcal-status');
      if(st)st.textContent=msg;
      toast(msg,3200);
    }
  };
}
if(gcalSyncBtn){
  gcalSyncBtn.onclick=async()=>{
    if(typeof syncPersonalCalendarNow!=='function')return;
    gcalSyncBtn.disabled=true;
    try{
      await syncPersonalCalendarNow({force:true,resyncDelegated:true});
      toast('همگام‌سازی Google Calendar انجام شد.',2800);
    }catch{
      toast('همگام‌سازی با تقویم گوگل ناموفق بود.',3000);
    }finally{
      gcalSyncBtn.disabled=false;
      renderCalendarSettings();
    }
  };
}
if(gcalDiscBtn){
  gcalDiscBtn.onclick=()=>{
    if(typeof disconnectGoogleCalendar!=='function')return;
    openOutboxDeleteModal({
      heading:'قطع اتصال تقویم گوگل؟',
      note:'همگام‌سازی خودکار کارها با Google Calendar متوقف می‌شود.',
      confirmLabel:'قطع اتصال',
      errorMsg:'قطع اتصال انجام نشد.',
      onConfirm:()=>disconnectGoogleCalendar().then(()=>renderCalendarSettings()),
      successMsg:'اتصال Google Calendar قطع شد.',
    });
  };
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&sideMenu.classList.contains('show'))closeMenu()});

document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(typeof ensureTeamSync==='function')ensureTeamSync().catch(()=>{});render()}});

if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});

function teamTitleName(name){
  const raw=String(name||'').trim();
  return raw.replace(/^تیم[\s\u200c]+/,'').trim()||raw;
}
function copyTeamText(text,successMsg){
  const val=String(text||'');
  if(!val)return;
  if(typeof navigator!=='undefined'&&navigator.clipboard?.writeText){
    navigator.clipboard.writeText(val).then(()=>toast(successMsg,2500)).catch(()=>toast('کپی انجام نشد.',2500));
    return;
  }
  toast(successMsg,2500);
}

function batchCommonSchedule(items){
  if(!Array.isArray(items)||!items.length)return null;
  const keyOf=m=>`${m.date||''}\0${m.time||''}\0${Number.isInteger(m.slot)?m.slot:''}`;
  const groups=new Map();
  items.forEach((m,idx)=>{
    const k=keyOf(m);
    let g=groups.get(k);
    if(!g){g={key:k,count:0,firstIdx:idx,item:m};groups.set(k,g)}
    g.count++;
  });
  return [...groups.values()].sort((a,b)=>{
    if(b.count!==a.count)return b.count-a.count;
    const aUpdated=a.item.updatedAt&&a.item.createdAt&&a.item.updatedAt!==a.item.createdAt?1:0;
    const bUpdated=b.item.updatedAt&&b.item.createdAt&&b.item.updatedAt!==b.item.createdAt?1:0;
    if(aUpdated!==bUpdated)return aUpdated-bUpdated;
    const ad=a.item.date||'9999-99-99',bd=b.item.date||'9999-99-99';
    if(ad!==bd)return ad.localeCompare(bd);
    const at=a.item.time||'',bt=b.item.time||'';
    if(at!==bt)return at.localeCompare(bt);
    return a.firstIdx-b.firstIdx;
  })[0].item;
}

function delegationHasAttention(d){
  return Boolean(d&&(d.rescheduleDate||d.rescheduleTime||d.rescheduleAt||d.rescheduleNote));
}

const OUTBOX_TAB_KEY='karnama.outbox-tab';

function currentOutboxTab(){
  if(S.outboxTab==='received'||S.outboxTab==='sent')return S.outboxTab;
  try{
    const saved=localStorage.getItem(OUTBOX_TAB_KEY);
    if(saved==='received'||saved==='sent'){S.outboxTab=saved;return saved}
  }catch{}
  return 'sent';
}

function setOutboxTab(next){
  const tab=next==='received'?'received':'sent';
  if(S.outboxTab!==tab){
    S.outboxTab=tab;
    S.outboxPerson='';
    try{localStorage.setItem(OUTBOX_TAB_KEY,tab)}catch{}
  }
  render();
}

function inboxPendingCount(){
  const inbox=(typeof TEAM!=='undefined'&&Array.isArray(TEAM?.inbox))?TEAM.inbox:[];
  let count=0;
  for(const d of inbox){
    if(d&&(d.status==='pending'||!d.status))count++;
  }
  return count;
}

function outboxAttentionCount(){
  const outbox=(typeof TEAM!=='undefined'&&Array.isArray(TEAM?.outbox))?TEAM.outbox:[];
  let count=0;
  for(const d of outbox){
    if(d&&d.status!=='done'&&delegationHasAttention(d))count++;
  }
  return count;
}

function updateOutboxMenuBadge(){
  const n=outboxAttentionCount()+inboxPendingCount();
  for(const id of ['menu-outbox-badge','nav-outbox-badge']){
    const badge=document.getElementById(id);
    if(!badge)continue;
    badge.hidden=n<=0;
    badge.textContent=n>0?fa(n):'';
  }
}

function openInboxDelegationSheet(rawId){
  const id=String(rawId||'').replace(/^del-/,'');
  const pool=typeof delegatedInboxTasks==='function'?delegatedInboxTasks():[];
  const found=pool.find(t=>String(t.meta?.delegated?.id||'')===id);
  if(found&&typeof delegatedTaskPicker==='function'){
    delegatedTaskPicker(found);
    return;
  }
  const d=(TEAM?.inbox||[]).find(item=>String(item?.id||'')===id);
  if(!d)return;
  if(typeof delegatedTaskPicker==='function'){
    delegatedTaskPicker({
      id:`del-${d.id}`,
      title:d.title||'',
      note:d.note||'',
      date:d.date||TODAY(),
      time:d.time||null,
      done:d.status==='done',
      meta:{delegated:d,teamProject:d.projectId?{id:d.projectId,name:d.projectName||'',color:d.projectColor||''}:null},
    });
  }
}

function formatOutboxIsoFa(iso){
  if(!iso)return '';
  const dt=new Date(iso);
  if(!Number.isFinite(dt.getTime()))return '';
  try{return dt.toLocaleString('fa-IR',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})}
  catch{return String(iso).slice(0,16).replace('T',' ')}
}

function outboxWhenText(d){
  return `${d.date?dlabel(d.date):'بدون تاریخ'}${d.time?' · ساعت '+fa(d.time):''}`;
}

function closeOutboxSheet(){
  if(typeof pk!=='undefined')pk.classList.remove('show','outbox-sheet-mode');
  if(typeof pkbx!=='undefined')pkbx.classList.remove('outbox-sheet-box','memory-box');
  if(typeof pk!=='undefined')pk._onDismiss=null;
}

function outboxShowBottomSheet(html){
  pk._onDismiss=null;
  pk.classList.remove('cat-mode');
  pkbx.classList.remove('cat-mode','memory-box');
  pk.classList.add('outbox-sheet-mode');
  pkbx.classList.add('outbox-sheet-box');
  pkbx.innerHTML=`<div class="outbox-sheet-grab" aria-hidden="true"></div>${html}`;
  pk.classList.add('show');
}

function outboxPrimaryBadge(items,allDone){
  const today=TODAY();
  const hasAttn=items.some(m=>m&&m.status!=='done'&&delegationHasAttention(m));
  if(allDone)return {cls:'outbox-st-done',text:'انجام‌شده'};
  if(hasAttn){
    const hasTime=items.some(m=>m&&m.status!=='done'&&(m.rescheduleDate||m.rescheduleTime));
    return {cls:'outbox-st-attn',text:hasTime?'پیشنهاد زمان':'پیام جدید'};
  }
  const lateCount=items.filter(m=>m&&m.status!=='done'&&m.date&&m.date<today).length;
  if(lateCount>0)return {cls:'outbox-st-late',text:items.length>1?`${fa(lateCount)} عقب‌افتاده`:'عقب‌افتاده'};
  const progCount=items.filter(m=>m&&m.status==='in_progress').length;
  if(progCount>0)return {cls:'outbox-st-prog',text:items.length>1?`${fa(progCount)} در حال انجام`:'در حال انجام'};
  return {cls:'outbox-st-wait',text:'در انتظار'};
}

function renderOutboxProposalBar(d){
  const hasProposedTime=Boolean(d.rescheduleDate||d.rescheduleTime);
  const hasRes=Boolean(hasProposedTime||d.rescheduleAt||d.rescheduleNote);
  if(!hasRes)return '';
  const senderLabel=esc(d.toName||'گیرنده');
  if(!hasProposedTime){
    return `<div class="outbox-prop-bar outbox-prop-msg">
      <div class="outbox-prop-text"><b>${senderLabel}:</b> ${esc(d.rescheduleNote||'پیام جدید')}</div>
      <div class="outbox-prop-actions">
        <button type="button" class="outbox-prop-seen" data-act="outboxDismissNote" data-id="${esc(d.id)}">دیده شد</button>
      </div>
    </div>`;
  }
  const resWhen=[d.rescheduleDate?dlabel(d.rescheduleDate):'',d.rescheduleTime?'ساعت '+fa(d.rescheduleTime):''].filter(Boolean).join(' · ');
  return `<div class="outbox-prop-bar">
    <div class="outbox-prop-title">پیشنهاد تغییر زمان از ${senderLabel}${resWhen?': '+resWhen:''}</div>
    ${d.rescheduleNote?`<div class="outbox-prop-note">${esc(d.rescheduleNote)}</div>`:''}
    <div class="outbox-prop-actions">
      <button type="button" class="b-gold" data-act="outboxApplyReschedule" data-id="${esc(d.id)}">پذیرش</button>
      <button type="button" class="b-nu" data-act="outboxRejectReschedule" data-id="${esc(d.id)}">رد</button>
      <button type="button" class="b-nu" data-act="outboxEdit" data-id="${esc(d.id)}">زمان دیگر</button>
    </div>
  </div>`;
}

function openOutboxFilterSheet(){
  const teamState=typeof TEAM!=='undefined'?TEAM:null;
  const tab=currentOutboxTab();
  const isInbox=tab==='received';
  const source=isInbox
    ?(Array.isArray(teamState?.inbox)?teamState.inbox:[])
    :(Array.isArray(teamState?.outbox)?teamState.outbox:[]);
  const today=TODAY();
  const teamOpts=new Map(),projOpts=new Map();
  for(const d of source){
    if(d?.teamId)teamOpts.set(String(d.teamId),teamTitleName(d.teamName||'تیم'));
    if(d?.projectId&&d?.projectName)projOpts.set(String(d.projectId),d.projectName);
  }
  const entries=[];
  const batches=new Map();
  for(const d of source){
    if(!isInbox&&d&&d.batchId){
      let g=batches.get(d.batchId);
      if(!g){g={items:[]};batches.set(d.batchId,g);entries.push(g)}
      g.items.push(d);
    }else if(d){entries.push({items:[d]})}
  }
  const pendingEntries=entries.filter(e=>!e.items.every(m=>m.status==='done'));
  const statusDefs=[
    ['all','همه',pendingEntries.length],
    ...(isInbox?[]:[['attention','نیازمند بررسی',pendingEntries.filter(e=>e.items.some(m=>m.status!=='done'&&delegationHasAttention(m))).length]]),
    ['overdue','عقب‌افتاده',pendingEntries.filter(e=>e.items.some(m=>m.status!=='done'&&m.date&&m.date<today)).length],
    ['today','امروز',pendingEntries.filter(e=>e.items.some(m=>m.status!=='done'&&m.date===today)).length],
    ['in_progress','در حال انجام',pendingEntries.filter(e=>e.items.some(m=>m.status==='in_progress')).length],
  ];
  const curStatus=S.outboxFilter||'all';
  const curTeam=String(S.outboxTeam||'');
  const curProj=String(S.outboxProject||'');
  outboxShowBottomSheet(`
    <div class="outbox-sheet-head">
      <h3>فیلتر ارجاع‌ها</h3>
      <button type="button" class="outbox-sheet-clear" id="outbox-filter-reset">پاک‌کردن همه</button>
    </div>
    <div class="outbox-sheet-section">
      <div class="outbox-sheet-label">وضعیت</div>
      <div class="outbox-sheet-chips">
        ${statusDefs.map(([k,lbl,cnt])=>`<button type="button" class="outbox-filter-chip ${curStatus===k?'on':''}" data-fs-status="${k}">${lbl}${cnt?` (${fa(cnt)})`:''}</button>`).join('')}
      </div>
    </div>
    ${teamOpts.size>1?`<div class="outbox-sheet-section">
      <div class="outbox-sheet-label">تیم</div>
      <div class="outbox-sheet-chips">
        <button type="button" class="outbox-filter-chip ${!curTeam?'on':''}" data-fs-team="">همه تیم‌ها</button>
        ${[...teamOpts.entries()].map(([id,name])=>`<button type="button" class="outbox-filter-chip ${curTeam===id?'on':''}" data-fs-team="${esc(id)}">${esc(name)}</button>`).join('')}
      </div>
    </div>`:''}
    ${projOpts.size>0?`<div class="outbox-sheet-section">
      <div class="outbox-sheet-label">پروژه</div>
      <div class="outbox-sheet-chips">
        <button type="button" class="outbox-filter-chip ${!curProj?'on':''}" data-fs-proj="">همه پروژه‌ها</button>
        ${[...projOpts.entries()].map(([id,name])=>`<button type="button" class="outbox-filter-chip ${curProj===id?'on':''}" data-fs-proj="${esc(id)}">${esc(name)}</button>`).join('')}
      </div>
    </div>`:''}
    <button type="button" class="team-primary outbox-sheet-done" id="outbox-filter-apply">نمایش نتایج</button>
  `);
  pkbx.querySelectorAll('[data-fs-status]').forEach(btn=>{
    btn.onclick=()=>{S.outboxFilter=btn.dataset.fsStatus||'all';render();openOutboxFilterSheet()};
  });
  pkbx.querySelectorAll('[data-fs-team]').forEach(btn=>{
    btn.onclick=()=>{S.outboxTeam=btn.dataset.fsTeam||'';render();openOutboxFilterSheet()};
  });
  pkbx.querySelectorAll('[data-fs-proj]').forEach(btn=>{
    btn.onclick=()=>{S.outboxProject=btn.dataset.fsProj||'';render();openOutboxFilterSheet()};
  });
  const resetBtn=pkbx.querySelector('#outbox-filter-reset');
  if(resetBtn)resetBtn.onclick=()=>{S.outboxFilter='all';S.outboxTeam='';S.outboxProject='';closeOutboxSheet();render()};
  const applyBtn=pkbx.querySelector('#outbox-filter-apply');
  if(applyBtn)applyBtn.onclick=()=>{closeOutboxSheet();render()};
}

function setOutboxItemStatus(rawId,nextStatus,btn,{closeSheet=true}={}){
  const teamState=typeof TEAM!=='undefined'?TEAM:null;
  const d=(teamState?.outbox||[]).find(item=>String(item.id)===String(rawId));
  if(!d||typeof updateDelegation!=='function')return;
  const prevStatus=d.status||'pending';
  if(prevStatus===nextStatus)return;
  if(btn)btn.disabled=true;
  return Promise.resolve(updateDelegation(d.id,{status:nextStatus})).then(()=>{
    if(nextStatus==='done'&&typeof checkUnlockedPrerequisites==='function')checkUnlockedPrerequisites({notify:false});
    else if(nextStatus!=='done'&&typeof rearmPrerequisiteWaiters==='function')rearmPrerequisiteWaiters({kind:'outbox',id:String(d.id)});
    if(closeSheet)closeOutboxSheet();
    const msg=nextStatus==='done'
      ?'به‌عنوان انجام‌شده ثبت و آرشیو شد.'
      :'ارجاع به لیست در انتظار بازگردانده شد.';
    toast(msg,5000,'واگرد',()=>{
      Promise.resolve(updateDelegation(d.id,{status:prevStatus})).then(()=>{
        if(prevStatus==='done'&&typeof checkUnlockedPrerequisites==='function')checkUnlockedPrerequisites({notify:false});
        else if(typeof rearmPrerequisiteWaiters==='function')rearmPrerequisiteWaiters({kind:'outbox',id:String(d.id)});
      }).catch(()=>toast('واگرد انجام نشد؛ اتصال را بررسی کن.',3500));
    });
  }).catch(()=>{
    if(btn)btn.disabled=false;
    toast('ثبت وضعیت انجام نشد؛ اتصال را بررسی کن.',3800);
  });
}

function setOutboxBatchStatus(batchId,nextStatus,btn){
  const teamState=typeof TEAM!=='undefined'?TEAM:null;
  const items=(teamState?.outbox||[]).filter(item=>String(item.batchId||'')===String(batchId));
  if(!items.length||typeof updateDelegationBatch!=='function')return;
  const prevList=items.map(m=>({id:m.id,status:m.status||'pending'}));
  if(btn)btn.disabled=true;
  return Promise.resolve(updateDelegationBatch(batchId,{status:nextStatus})).then(()=>{
    if(nextStatus==='done'&&typeof checkUnlockedPrerequisites==='function')checkUnlockedPrerequisites({notify:false});
    else if(nextStatus!=='done'&&typeof rearmPrerequisiteWaiters==='function')rearmPrerequisiteWaiters({kind:'outbox-batch',batchId:String(batchId)});
    closeOutboxSheet();
    const msg=nextStatus==='done'
      ?'همه‌ی اعضای ارجاع گروهی انجام‌شده ثبت شدند.'
      :'ارجاع گروهی به لیست در انتظار بازگردانده شد.';
    toast(msg,5000,'واگرد',()=>{
      const uniquePrev=[...new Set(prevList.map(x=>x.status))];
      const restorePromise=(uniquePrev.length===1)
        ? updateDelegationBatch(batchId,{status:uniquePrev[0]})
        : Promise.all(prevList.map(x=>updateDelegation(x.id,{status:x.status})));
      Promise.resolve(restorePromise).then(()=>{
        if(typeof checkUnlockedPrerequisites==='function')checkUnlockedPrerequisites({notify:false});
      }).catch(()=>toast('واگرد انجام نشد؛ اتصال را بررسی کن.',3500));
    });
  }).catch(()=>{
    if(btn)btn.disabled=false;
    toast('ثبت وضعیت گروهی انجام نشد؛ اتصال را بررسی کن.',3800);
  });
}

function openOutboxDetailSheet(rawId){
  const teamState=typeof TEAM!=='undefined'?TEAM:null;
  const d=(teamState?.outbox||[]).find(item=>String(item.id)===String(rawId));
  if(!d)return;
  const isDoneRow=d.status==='done';
  const badge=outboxPrimaryBadge([d],isDoneRow);
  const onCool=typeof isNudgeOnCooldown==='function'&&isNudgeOnCooldown(d);
  const metaRows=[
    ['گیرنده',esc(d.toName||'هم‌تیمی')],
    ['زمان',outboxWhenText(d)],
    d.teamName?['تیم',esc(teamTitleName(d.teamName))]:null,
    d.projectName?['پروژه',esc(d.projectName)]:null,
    d.status==='in_progress'&&formatOutboxIsoFa(d.startedAt)?['شروع کار',esc(formatOutboxIsoFa(d.startedAt))]:null,
    isDoneRow&&formatOutboxIsoFa(d.completedAt)?['زمان انجام',esc(formatOutboxIsoFa(d.completedAt))]:null,
    !isDoneRow&&d.lastNudgedAt&&formatOutboxIsoFa(d.lastNudgedAt)?['آخرین یادآوری',esc(formatOutboxIsoFa(d.lastNudgedAt))]:null,
  ].filter(Boolean);
  outboxShowBottomSheet(`
    <div class="outbox-sheet-head outbox-sheet-head-top">
      <div class="outbox-sheet-title-wrap">
        <div class="outbox-sheet-kicker">${d.teamName?'تیم '+esc(teamTitleName(d.teamName)):'ارجاع فردی'}${d.projectName?' · '+esc(d.projectName):''}</div>
        <h3>${esc(d.title)}</h3>
      </div>
      <span class="chip outbox-st-pill ${badge.cls}">${badge.text}</span>
    </div>
    <div class="outbox-sheet-grid">
      ${metaRows.map(([k,v])=>`<div class="outbox-sheet-cell"><span>${k}</span><b>${v}</b></div>`).join('')}
    </div>
    ${d.note&&d.note!==d.title?`<div class="outbox-note">${esc(d.note)}</div>`:''}
    ${renderSubtaskChecklistHtml({subtasks:d.subtasks||[],readOnly:false,showCompletePrompt:true,taskDone:isDoneRow})}
    ${!isDoneRow?renderOutboxProposalBar(d):''}
    <button type="button" class="${isDoneRow?'outbox-reopen-btn':'outbox-done-btn'}" id="obs-toggle-done">${isDoneRow?'بازگردانی به در انتظار':'✓ انجام شد (بستن ارجاع)'}</button>
    <div class="outbox-sheet-actions">
      ${!isDoneRow?`<button type="button" class="outbox-nudge-btn" id="obs-nudge" ${onCool?'disabled':''}>${onCool?'یادآوری شد':'یادآوری'}</button>`:''}
      <button type="button" class="b-nu" id="obs-edit">${isDoneRow?'مشاهده / ویرایش':'ویرایش'}</button>
      <button type="button" class="outbox-sheet-del" id="obs-del" aria-label="حذف ارجاع">حذف</button>
    </div>
  `);
  bindSubtaskChecklist(pkbx,()=>d.subtasks||[],next=>{
    d.subtasks=next;
    if(typeof updateDelegationSubtasks==='function'){
      Promise.resolve(updateDelegationSubtasks(d.id,next)).then(()=>{
        if(pk.classList.contains('show'))openOutboxDetailSheet(d.id);
      }).catch(()=>{
        if(pk.classList.contains('show'))openOutboxDetailSheet(d.id);
      });
      openOutboxDetailSheet(d.id);
    }
  },{
    onCompleteMain:()=>{
      const b=pkbx.querySelector('#obs-toggle-done');
      setOutboxItemStatus(d.id,'done',b);
    },
  });
  const doneBtn=pkbx.querySelector('#obs-toggle-done');
  if(doneBtn)doneBtn.onclick=()=>setOutboxItemStatus(d.id,isDoneRow?'pending':'done',doneBtn);
  const nBtn=pkbx.querySelector('#obs-nudge');
  if(nBtn)nBtn.onclick=()=>{sendOutboxNudge({delegationId:d.id},nBtn).finally(()=>openOutboxDetailSheet(d.id))};
  const eBtn=pkbx.querySelector('#obs-edit');
  if(eBtn)eBtn.onclick=()=>{closeOutboxSheet();openOutboxEditPicker(d.id)};
  const delBtn=pkbx.querySelector('#obs-del');
  if(delBtn)delBtn.onclick=()=>{closeOutboxSheet();openOutboxDeletePicker(d.id)};
  pkbx.querySelectorAll('[data-act="outboxApplyReschedule"]').forEach(b=>b.onclick=()=>{applyOutboxReschedule(d.id,b).finally(()=>closeOutboxSheet())});
  pkbx.querySelectorAll('[data-act="outboxRejectReschedule"]').forEach(b=>b.onclick=()=>{resolveOutboxReschedule(d.id,'rejected',b).finally(()=>closeOutboxSheet())});
  pkbx.querySelectorAll('[data-act="outboxDismissNote"]').forEach(b=>b.onclick=()=>{resolveOutboxReschedule(d.id,'seen',b).finally(()=>closeOutboxSheet())});
  pkbx.querySelectorAll('[data-act="outboxEdit"]').forEach(b=>b.onclick=()=>{closeOutboxSheet();openOutboxEditPicker(d.id)});
}

function openOutboxBatchDetailSheet(batchId){
  const teamState=typeof TEAM!=='undefined'?TEAM:null;
  const items=(teamState?.outbox||[]).filter(item=>String(item.batchId||'')===String(batchId));
  if(!items.length)return;
  const lead=items[0];
  const common=batchCommonSchedule(items)||lead;
  const commonKey=`${common.date||''}\0${common.time||''}\0${Number.isInteger(common.slot)?common.slot:''}`;
  const today=TODAY();
  const openItems=items.filter(m=>m.status!=='done');
  const allDone=openItems.length===0;
  const badge=outboxPrimaryBadge(items,allDone);
  const canBatchNudge=openItems.some(m=>!(typeof isNudgeOnCooldown==='function'&&isNudgeOnCooldown(m)));
  const latestNudge=openItems.map(m=>m.lastNudgedAt).filter(Boolean).sort().pop()||'';
  const metaRows=[
    ['تیم',esc(teamTitleName(lead.teamName||'تیم'))],
    ['زمان مشترک',outboxWhenText(common)],
    lead.projectName?['پروژه',esc(lead.projectName)]:null,
    !allDone&&latestNudge&&formatOutboxIsoFa(latestNudge)?['آخرین یادآوری',esc(formatOutboxIsoFa(latestNudge))]:null,
  ].filter(Boolean);
  const memberRows=items.map(m=>{
    const mKey=`${m.date||''}\0${m.time||''}\0${Number.isInteger(m.slot)?m.slot:''}`;
    const isLate=m.status!=='done'&&m.date&&m.date<today;
    const mBadge=m.status==='done'?{cls:'outbox-st-done',text:'انجام‌شده'}
      :(isLate?{cls:'outbox-st-late',text:'عقب‌افتاده'}
      :(m.status==='in_progress'?{cls:'outbox-st-prog',text:'در حال انجام'}:{cls:'outbox-st-wait',text:'در انتظار'}));
    const subParts=[];
    if(m.status==='in_progress'&&formatOutboxIsoFa(m.startedAt))subParts.push(`شروع: ${esc(formatOutboxIsoFa(m.startedAt))}`);
    else if(m.status==='done'&&formatOutboxIsoFa(m.completedAt))subParts.push(`انجام: ${esc(formatOutboxIsoFa(m.completedAt))}`);
    else if(mKey!==commonKey)subParts.push(outboxWhenText(m));
    else subParts.push('همان زمان مشترک');
    const mProg=(typeof subtaskProgress==='function')?subtaskProgress(m.subtasks):{total:0,done:0,pct:0};
    const mPctChip=mProg.total?`<span class="subtask-pct-chip${mProg.pct===100?' is-complete':''}">${fa(mProg.pct)}٪</span>`:'';
    return `<button type="button" class="outbox-sheet-member" data-obs-member="${esc(m.id)}">
      <span class="outbox-sheet-member-info"><b>${esc(m.toName||'هم‌تیمی')}</b><small>${subParts.join(' · ')}</small></span>
      <span class="outbox-sheet-member-right">${mPctChip}<span class="chip outbox-st-pill ${mBadge.cls}">${mBadge.text}</span></span>
    </button>`;
  }).join('');
  outboxShowBottomSheet(`
    <div class="outbox-sheet-head outbox-sheet-head-top">
      <div class="outbox-sheet-title-wrap">
        <div class="outbox-sheet-kicker">تیم ${esc(teamTitleName(lead.teamName||'تیم'))} · ${fa(items.length)} نفر</div>
        <h3>${esc(lead.title)}</h3>
      </div>
      <span class="chip outbox-st-pill ${badge.cls}">${badge.text}</span>
    </div>
    <div class="outbox-sheet-grid">
      ${metaRows.map(([k,v])=>`<div class="outbox-sheet-cell"><span>${k}</span><b>${v}</b></div>`).join('')}
    </div>
    ${renderBatchSubtaskProgressBar(items)}
    ${lead.note&&lead.note!==lead.title?`<div class="outbox-note">${esc(lead.note)}</div>`:''}
    <div class="outbox-sheet-section">
      <div class="outbox-sheet-label">وضعیت اعضا (برای مدیریت روی هر عضو بزن)</div>
      <div class="outbox-sheet-members">${memberRows}</div>
    </div>
    <button type="button" class="${allDone?'outbox-reopen-btn':'outbox-done-btn'}" id="obs-batch-toggle-done">${allDone?'بازگردانی گروهی به در انتظار':'✓ همه انجام شد (بستن ارجاع گروهی)'}</button>
    <div class="outbox-sheet-actions">
      ${!allDone?`<button type="button" class="outbox-nudge-btn" id="obs-batch-nudge" ${canBatchNudge?'':'disabled'}>${canBatchNudge?'یادآوری گروهی':'یادآوری شد'}</button>`:''}
      <button type="button" class="b-nu" id="obs-batch-edit">${allDone?'مشاهده / ویرایش گروهی':'ویرایش گروهی'}</button>
      <button type="button" class="outbox-sheet-del" id="obs-batch-del" aria-label="حذف گروهی">حذف</button>
    </div>
  `);
  const bDoneBtn=pkbx.querySelector('#obs-batch-toggle-done');
  if(bDoneBtn)bDoneBtn.onclick=()=>setOutboxBatchStatus(batchId,allDone?'pending':'done',bDoneBtn);
  pkbx.querySelectorAll('[data-obs-member]').forEach(btn=>{
    btn.onclick=()=>{closeOutboxSheet();openOutboxMemberMenu(btn.dataset.obsMember)};
  });
  const nBtn=pkbx.querySelector('#obs-batch-nudge');
  if(nBtn)nBtn.onclick=()=>{sendOutboxNudge({batchId},nBtn).finally(()=>openOutboxBatchDetailSheet(batchId))};
  const eBtn=pkbx.querySelector('#obs-batch-edit');
  if(eBtn)eBtn.onclick=()=>{closeOutboxSheet();openOutboxBatchEditPicker(batchId)};
  const delBtn=pkbx.querySelector('#obs-batch-del');
  if(delBtn)delBtn.onclick=()=>{closeOutboxSheet();openOutboxBatchDeletePicker(batchId)};
}

function renderOutboxSwitcher(tab,sentOpen,receivedOpen){
  return `<div class="outbox-switcher" role="tablist" aria-label="بخش ارجاع‌ها">
    <button type="button" role="tab" aria-selected="${tab==='sent'}" class="${tab==='sent'?'on':''}" data-act="outboxTab" data-v="sent" data-id="0">ارسال‌شده${sentOpen?` <em>${fa(sentOpen)}</em>`:''}</button>
    <button type="button" role="tab" aria-selected="${tab==='received'}" class="${tab==='received'?'on':''}" data-act="outboxTab" data-v="received" data-id="0">دریافت‌شده${receivedOpen?` <em>${fa(receivedOpen)}</em>`:''}</button>
  </div>`;
}

function renderInboxReferralList(inbox,header,switcherHtml){
  const today=TODAY();
  const isOverdueItem=d=>Boolean(d&&d.status!=='done'&&d.date&&d.date<today);
  const isTodayItem=d=>Boolean(d&&d.status!=='done'&&d.date===today);
  const senderOpts=new Map(),teamOpts=new Map(),projOpts=new Map();
  for(const d of inbox){
    if(d?.fromUserId){
      const fid=String(d.fromUserId);
      const prev=senderOpts.get(fid)||{id:fid,name:d.fromName||'هم‌تیمی',open:0,total:0};
      prev.total++;
      if(d.status!=='done')prev.open++;
      senderOpts.set(fid,prev);
    }
    if(d?.teamId)teamOpts.set(String(d.teamId),teamTitleName(d.teamName||'تیم'));
    if(d?.projectId&&d?.projectName)projOpts.set(String(d.projectId),d.projectName);
  }
  const sortedSenders=[...senderOpts.values()].sort((a,b)=>(b.open-a.open)||a.name.localeCompare(b.name,'fa'));
  const activeFilter=(S.outboxFilter&&S.outboxFilter!=='attention')?S.outboxFilter:'all';
  const activeQuery=String(S.outboxQuery||'').trim();
  const qNorm=norm(activeQuery);
  const activePerson=String(S.outboxPerson||'');
  const activeTeam=String(S.outboxTeam||'');
  const activeProj=String(S.outboxProject||'');
  const hasSecondaryFilter=activeFilter!=='all'||Boolean(activeTeam)||Boolean(activeProj);
  const searchOpen=Boolean(S.outboxSearchOpen||activeQuery);

  const filtered=inbox.filter(d=>{
    if(!d)return false;
    if(activePerson&&String(d.fromUserId||'')!==activePerson)return false;
    if(activeTeam&&String(d.teamId||'')!==activeTeam)return false;
    if(activeProj&&String(d.projectId||'')!==activeProj)return false;
    if(qNorm){
      const hay=norm([d.title,d.note,d.fromName,d.teamName,d.projectName].filter(Boolean).join(' '));
      if(!hay.includes(qNorm))return false;
    }
    if(activeFilter==='overdue')return isOverdueItem(d);
    if(activeFilter==='today')return isTodayItem(d);
    if(activeFilter==='in_progress')return d.status==='in_progress';
    return true;
  });

  const bucket=d=>{
    if(d.status==='done')return 4;
    if(isOverdueItem(d))return 0;
    if(isTodayItem(d))return 1;
    if(d.status==='in_progress')return 2;
    return 3;
  };
  const pending=filtered.filter(d=>d.status!=='done').sort((a,b)=>{
    const ba=bucket(a),bb=bucket(b);
    if(ba!==bb)return ba-bb;
    return String(a.date||'9999-99-99').localeCompare(String(b.date||'9999-99-99'));
  });
  const done=filtered.filter(d=>d.status==='done').sort((a,b)=>Date.parse(b.completedAt||'')-Date.parse(a.completedAt||''));

  const statusLabels={overdue:'عقب‌افتاده',today:'امروز',in_progress:'در حال انجام'};
  const activeTags=[];
  if(activeFilter!=='all')activeTags.push(['status',statusLabels[activeFilter]||activeFilter]);
  if(activeTeam)activeTags.push(['team',`تیم ${teamOpts.get(activeTeam)||''}`.trim()]);
  if(activeProj)activeTags.push(['project',projOpts.get(activeProj)||'پروژه']);
  const activeTagsHtml=activeTags.length?`<div class="outbox-active-tags">${activeTags.map(([k,lbl])=>`<button type="button" class="outbox-active-tag" data-act="outboxClearTag" data-v="${k}" data-id="0"><span>${esc(lbl)}</span><span aria-hidden="true">×</span></button>`).join('')}</div>`:'';
  const senderChipsHtml=sortedSenders.length>1?`<div class="outbox-filter-chips outbox-person-chips" id="outbox-person-chips" role="group" aria-label="فیلتر بر اساس فرستنده">
    <button type="button" class="outbox-filter-chip outbox-person-chip ${!activePerson?'on':''}" data-outbox-person="">همه</button>
    ${sortedSenders.map(p=>`<button type="button" class="outbox-filter-chip outbox-person-chip ${activePerson===p.id?'on':''}" data-outbox-person="${esc(p.id)}">${esc(p.name)}${p.open?` (${fa(p.open)})`:''}</button>`).join('')}
  </div>`:'';
  const projectDot=d=>d.projectName?`<span class="outbox-proj-dot"><i style="background:${projectColor(d.projectColor)}" aria-hidden="true"></i>${esc(d.projectName)}</span>`:'';
  const renderCard=d=>{
    const isDoneRow=d.status==='done';
    if(isDoneRow){
      return `<div class="outbox-card outbox-card-compact done" data-act="outboxInboxDetail" data-id="${esc(d.id)}">
        <div class="outbox-top"><b>${esc(d.title)}</b><span class="outbox-done-meta">از طرف ${esc(d.fromName||'هم‌تیمی')}</span></div>
      </div>`;
    }
    const hasMyProposal=Boolean(d.rescheduleDate||d.rescheduleTime||d.rescheduleNote);
    const badge=isOverdueItem(d)?{cls:'outbox-st-late',text:'عقب‌افتاده'}
      :(hasMyProposal?{cls:'outbox-st-attn',text:'درخواست ارسال‌شده'}
      :(d.status==='in_progress'?{cls:'outbox-st-prog',text:'در حال انجام'}:{cls:'outbox-st-wait',text:'در انتظار'}));
    const meta=`از طرف ${esc(d.fromName||'هم‌تیمی')} · ${outboxWhenText(d)}`;
    return `<div class="outbox-card outbox-card-compact">
      <div class="outbox-card-body" data-act="outboxInboxDetail" data-id="${esc(d.id)}">
        <div class="outbox-top">
          <b>${esc(d.title)}</b>
          <span class="chip outbox-st-pill ${badge.cls}">${badge.text}</span>
        </div>
        <div class="outbox-line2"><span>${meta}</span>${projectDot(d)}</div>
        ${renderSubtaskProgressBar(d.subtasks,{compact:true})}
      </div>
    </div>`;
  };
  const doneOpen=Boolean(S.outboxDoneOpen||qNorm);
  let h=header+switcherHtml;
  if(!inbox.length){
    return h+'<div class="empty">هنوز کاری به شما ارجاع داده نشده است.</div>';
  }
  h+=`<div class="outbox-controls">
    ${searchOpen?`<input type="search" id="outbox-search" class="team-input" placeholder="جست‌وجو در عنوان، فرستنده، تیم یا پروژه..." value="${esc(activeQuery)}" aria-label="جست‌وجوی کارهای دریافتی">`:''}
    ${senderChipsHtml}
    ${activeTagsHtml}
  </div>`;
  h+=pending.length?`<div class="list outbox-list">${pending.map(renderCard).join('')}</div>`:`<div class="empty">${activeFilter!=='all'||qNorm||activePerson||activeTeam||activeProj?'موردی با این فیلتر پیدا نشد.':'همه‌ی کارهای دریافتی انجام شده‌اند.'}</div>`;
  if(done.length){
    h+=`<details class="outbox-done-archive" id="outbox-done-archive" ${doneOpen?'open':''}>
      <summary class="ghead"><b>انجام‌شده</b><i></i><span>${fa(done.length)} کار ${doneOpen?'▾':'◂'}</span></summary>
      <div class="list outbox-list">${done.map(renderCard).join('')}</div>
    </details>`;
  }
  return h;
}

function outboxView(){
  const teamState=typeof TEAM!=='undefined'?TEAM:null;
  const headerEmpty=`<div class="tasks-head"><div><span>کارهای ارجاع‌شده</span><h2>پیگیری ارجاع‌ها</h2></div>${teamState?.token?'<button data-act="teamSync" data-id="0">به‌روزرسانی</button>':''}</div>`;
  if(!teamState?.token){
    return headerEmpty+`<div class="team-card"><p class="team-note">برای ارجاع کار به هم‌تیمی‌ها و پیگیری وضعیت آن‌ها، ابتدا وارد حساب تیمی شو.</p><button class="team-primary" data-act="goTeams" data-id="0">رفتن به بخش تیم‌ها</button></div>`;
  }
  const outbox=Array.isArray(teamState.outbox)?teamState.outbox:[];
  const inbox=Array.isArray(teamState.inbox)?teamState.inbox:[];
  const tab=currentOutboxTab();
  const sentOpenEntries=(()=>{
    const seenBatch=new Set();
    let count=0;
    for(const d of outbox){
      if(!d||d.status==='done')continue;
      if(d.batchId){if(seenBatch.has(d.batchId))continue;seenBatch.add(d.batchId)}
      count++;
    }
    return count;
  })();
  const receivedOpenCount=inbox.filter(d=>d&&d.status!=='done').length;
  const activeQuery=String(S.outboxQuery||'').trim();
  const searchOpen=Boolean(S.outboxSearchOpen||activeQuery);
  const activeFilter=(tab==='received'&&S.outboxFilter==='attention')?'all':(S.outboxFilter||'all');
  const activeTeam=String(S.outboxTeam||'');
  const activeProj=String(S.outboxProject||'');
  const hasSecondaryFilter=activeFilter!=='all'||Boolean(activeTeam)||Boolean(activeProj);
  const openCountForHeader=tab==='received'?receivedOpenCount:sentOpenEntries;
  const header=`<div class="outbox-head">
    <div class="outbox-head-title"><h2>ارجاع‌ها</h2><span>${fa(openCountForHeader)} کار در جریان</span></div>
    <div class="outbox-head-actions">
      <button type="button" class="outbox-icon-btn ${searchOpen?'on':''}" data-act="outboxToggleSearch" data-id="0" aria-label="جست‌وجو"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></button>
      <button type="button" class="outbox-icon-btn ${hasSecondaryFilter?'on':''}" data-act="outboxOpenFilters" data-id="0" aria-label="فیلتر"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>${hasSecondaryFilter?'<i class="outbox-icon-dot" aria-hidden="true"></i>':''}</button>
      <button type="button" class="outbox-icon-btn" data-act="teamSync" data-id="0" aria-label="به‌روزرسانی"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.6-6.4M21 4v5h-5"/></svg></button>
    </div>
  </div>`;
  const switcherHtml=renderOutboxSwitcher(tab,sentOpenEntries,receivedOpenCount);
  if(tab==='received'){
    return renderInboxReferralList(inbox,header,switcherHtml);
  }
  if(!outbox.length){
    return header+switcherHtml+'<div class="empty">هنوز کاری به هم‌تیمی‌ها ارجاع نداده‌ای. هنگام افزودن کار می‌توانی گیرنده را انتخاب کنی.</div>';
  }
  const today=TODAY();
  const entries=[];
  const batches=new Map();
  for(const d of outbox){
    if(d&&d.batchId){
      let group=batches.get(d.batchId);
      if(!group){
        group={kind:'batch',batchId:d.batchId,items:[]};
        batches.set(d.batchId,group);
        entries.push(group);
      }
      group.items.push(d);
    }else if(d){
      entries.push({kind:'single',item:d});
    }
  }
  const itemsOf=e=>e.kind==='batch'?e.items:[e.item];
  const isOverdueItem=d=>Boolean(d&&d.status!=='done'&&d.date&&d.date<today);
  const isTodayItem=d=>Boolean(d&&d.status!=='done'&&d.date===today);
  const isEntryDone=e=>itemsOf(e).every(m=>m.status==='done');
  const entryNeedsAttention=e=>itemsOf(e).some(m=>m.status!=='done'&&delegationHasAttention(m));
  const entryHasOverdue=e=>itemsOf(e).some(isOverdueItem);
  const entryHasToday=e=>itemsOf(e).some(isTodayItem);
  const entryHasProg=e=>itemsOf(e).some(m=>m.status==='in_progress');
  const entryEarliestDate=e=>{
    const dates=itemsOf(e).filter(m=>m.status!=='done'&&m.date).map(m=>m.date).sort();
    return dates[0]||'9999-99-99';
  };
  const entryCompletedMs=e=>{
    let max=0;
    for(const m of itemsOf(e)){
      const ms=Date.parse(m?.completedAt||'');
      if(Number.isFinite(ms)&&ms>max)max=ms;
    }
    return max;
  };
  const entryBucket=e=>{
    if(isEntryDone(e))return 4;
    if(entryNeedsAttention(e))return 0;
    if(entryHasOverdue(e))return 1;
    if(entryHasToday(e))return 2;
    return 3;
  };

  const personOpts=new Map(),teamOpts=new Map(),projOpts=new Map();
  for(const d of outbox){
    if(d?.toUserId){
      const pid=String(d.toUserId);
      const prev=personOpts.get(pid)||{id:pid,name:d.toName||'هم‌تیمی',open:0,total:0};
      prev.total++;
      if(d.status!=='done')prev.open++;
      personOpts.set(pid,prev);
    }
    if(d?.teamId)teamOpts.set(String(d.teamId),teamTitleName(d.teamName||'تیم'));
    if(d?.projectId&&d?.projectName)projOpts.set(String(d.projectId),d.projectName);
  }
  const sortedPersons=[...personOpts.values()].sort((a,b)=>(b.open-a.open)||a.name.localeCompare(b.name,'fa'));
  const qNorm=norm(activeQuery);
  const activePerson=String(S.outboxPerson||'');

  const matchesFilters=e=>{
    const list=itemsOf(e);
    if(activePerson&&!list.some(m=>String(m.toUserId||'')===activePerson))return false;
    if(activeTeam&&!list.some(m=>String(m.teamId||'')===activeTeam))return false;
    if(activeProj&&!list.some(m=>String(m.projectId||'')===activeProj))return false;
    if(qNorm){
      const hay=norm(list.map(m=>[m.title,m.note,m.toName,m.teamName,m.projectName].filter(Boolean).join(' ')).join(' '));
      if(!hay.includes(qNorm))return false;
    }
    if(activeFilter==='attention')return entryNeedsAttention(e);
    if(activeFilter==='overdue')return entryHasOverdue(e);
    if(activeFilter==='today')return entryHasToday(e);
    if(activeFilter==='in_progress')return entryHasProg(e);
    return true;
  };

  const filtered=entries.filter(matchesFilters);
  const pending=filtered.filter(e=>!isEntryDone(e)).sort((a,b)=>{
    const ba=entryBucket(a),bb=entryBucket(b);
    if(ba!==bb)return ba-bb;
    return entryEarliestDate(a).localeCompare(entryEarliestDate(b));
  });
  const done=filtered.filter(isEntryDone).sort((a,b)=>entryCompletedMs(b)-entryCompletedMs(a));

  const statusLabels={attention:'نیازمند بررسی',overdue:'عقب‌افتاده',today:'امروز',in_progress:'در حال انجام'};
  const activeTags=[];
  if(activeFilter!=='all')activeTags.push(['status',statusLabels[activeFilter]||activeFilter]);
  if(activeTeam)activeTags.push(['team',`تیم ${teamOpts.get(activeTeam)||''}`.trim()]);
  if(activeProj)activeTags.push(['project',projOpts.get(activeProj)||'پروژه']);
  const activeTagsHtml=activeTags.length?`<div class="outbox-active-tags">${activeTags.map(([k,lbl])=>`<button type="button" class="outbox-active-tag" data-act="outboxClearTag" data-v="${k}" data-id="0"><span>${esc(lbl)}</span><span aria-hidden="true">×</span></button>`).join('')}</div>`:'';

  const personChipsHtml=sortedPersons.length>1?`<div class="outbox-filter-chips outbox-person-chips" id="outbox-person-chips" role="group" aria-label="فیلتر بر اساس فرد">
    <button type="button" class="outbox-filter-chip outbox-person-chip ${!activePerson?'on':''}" data-outbox-person="">همه</button>
    ${sortedPersons.map(p=>`<button type="button" class="outbox-filter-chip outbox-person-chip ${activePerson===p.id?'on':''}" data-outbox-person="${esc(p.id)}">${esc(p.name)}${p.open?` (${fa(p.open)})`:''}</button>`).join('')}
  </div>`:'';

  const projectDot=d=>d.projectName?`<span class="outbox-proj-dot"><i style="background:${projectColor(d.projectColor)}" aria-hidden="true"></i>${esc(d.projectName)}</span>`:'';

  const renderSingle=d=>{
    const isDoneRow=d.status==='done';
    const badge=outboxPrimaryBadge([d],isDoneRow);
    const meta=`${esc(d.toName||'هم‌تیمی')} · ${outboxWhenText(d)}`;
    if(isDoneRow){
      return `<div class="outbox-card outbox-card-compact done" data-act="outboxDetail" data-id="${esc(d.id)}">
        <div class="outbox-top"><b>${esc(d.title)}</b><span class="outbox-done-meta">${esc(d.toName||'هم‌تیمی')}</span></div>
      </div>`;
    }
    const propHtml=renderOutboxProposalBar(d);
    return `<div class="outbox-card outbox-card-compact">
      <div class="outbox-card-body" data-act="outboxDetail" data-id="${esc(d.id)}">
        <div class="outbox-top">
          <b>${esc(d.title)}</b>
          <span class="chip outbox-st-pill ${badge.cls}">${badge.text}</span>
        </div>
        <div class="outbox-line2"><span>${meta}</span>${projectDot(d)}</div>
        ${renderSubtaskProgressBar(d.subtasks,{compact:true})}
      </div>
      ${propHtml}
    </div>`;
  };

  const renderBatch=group=>{
    const items=group.items;
    const lead=items[0];
    const doneCount=items.filter(m=>m.status==='done').length;
    const allDone=doneCount===items.length;
    if(allDone){
      return `<div class="outbox-card outbox-batch-card outbox-card-compact done" data-act="outboxBatchDetail" data-id="${esc(group.batchId)}">
        <div class="outbox-top"><b>${esc(lead.title)}</b><span class="outbox-done-meta">${esc(teamTitleName(lead.teamName||'تیم'))} · ${fa(items.length)} نفر</span></div>
      </div>`;
    }
    const common=batchCommonSchedule(items)||lead;
    const badge=outboxPrimaryBadge(items,false);
    const meta=`تیم ${esc(teamTitleName(lead.teamName||'تیم'))} · ${outboxWhenText(common)}`;
    const miniPills=items.map(m=>{
      const isLate=isOverdueItem(m);
      const cls=m.status==='done'?'done':(isLate?'late':(m.status==='in_progress'?'in-progress':'pending'));
      const sym=m.status==='done'?'✓':(isLate?'!':(m.status==='in_progress'?'●':'·'));
      return `<span class="outbox-mini-mem ${cls}">${esc(m.toName||'هم‌تیمی')} ${sym}</span>`;
    }).join('');
    const propBars=items.filter(m=>m.status!=='done').map(renderOutboxProposalBar).filter(Boolean).join('');
    return `<div class="outbox-card outbox-batch-card outbox-card-compact">
      <div class="outbox-card-body" data-act="outboxBatchDetail" data-id="${esc(group.batchId)}">
        <div class="outbox-top">
          <b>${esc(lead.title)}</b>
          <span class="chip outbox-st-pill ${badge.cls}">${badge.text}</span>
        </div>
        <div class="outbox-line2"><span>${meta}</span>${projectDot(lead)}</div>
        ${renderBatchSubtaskProgressBar(items)}
        <div class="outbox-mini-members">${miniPills}</div>
      </div>
      ${propBars}
    </div>`;
  };

  const renderEntry=e=>e.kind==='batch'?renderBatch(e):renderSingle(e.item);
  const doneOpen=Boolean(S.outboxDoneOpen||qNorm);
  let h=header+switcherHtml;
  h+=`<div class="outbox-controls">
    ${searchOpen?`<input type="search" id="outbox-search" class="team-input" placeholder="جست‌وجو در عنوان، هم‌تیمی، تیم یا پروژه..." value="${esc(activeQuery)}" aria-label="جست‌وجوی ارجاع‌ها">`:''}
    ${personChipsHtml}
    ${activeTagsHtml}
  </div>`;
  h+=pending.length?`<div class="list outbox-list">${pending.map(renderEntry).join('')}</div>`:`<div class="empty">${activeFilter!=='all'||qNorm||activePerson||activeTeam||activeProj?'موردی با این فیلتر پیدا نشد.':'همه ارجاع‌ها انجام شده‌اند.'}</div>`;
  if(done.length){
    h+=`<details class="outbox-done-archive" id="outbox-done-archive" ${doneOpen?'open':''}>
      <summary class="ghead"><b>انجام‌شده</b><i></i><span>${fa(done.length)} کار ${doneOpen?'▾':'◂'}</span></summary>
      <div class="list outbox-list">${done.map(renderEntry).join('')}</div>
    </details>`;
  }else if(activeFilter==='all'&&!qNorm&&!activePerson&&!activeTeam&&!activeProj){
    h+=`<div class="ghead"><b>انجام‌شده</b><i></i><span>۰ کار</span></div><div class="empty">هنوز کار انجام‌شده‌ای نیست.</div>`;
  }
  return h;
}

function bindOutboxFilterEvents(root){
  if(!root||S.tab!==10)return;
  const searchEl=root.querySelector('#outbox-search');
  if(searchEl){
    searchEl.oninput=()=>{
      const pos=searchEl.selectionStart;
      S.outboxQuery=searchEl.value;
      render();
      const next=document.getElementById('outbox-search');
      if(next&&typeof next.focus==='function'){
        next.focus();
        try{if(pos!=null)next.setSelectionRange(pos,pos)}catch{}
      }
    };
  }
  root.querySelectorAll('[data-outbox-filter]').forEach(btn=>{
    btn.onclick=()=>{
      S.outboxFilter=btn.dataset.outboxFilter||'all';
      render();
    };
  });
  root.querySelectorAll('[data-outbox-person]').forEach(btn=>{
    btn.onclick=()=>{
      const next=btn.dataset.outboxPerson||'';
      S.outboxPerson=next&&S.outboxPerson===next?'':next;
      render();
    };
  });
  const personSel=root.querySelector('#outbox-person-filter');
  if(personSel){
    personSel.onchange=()=>{S.outboxPerson=personSel.value||'';render()};
  }
  const teamSel=root.querySelector('#outbox-team-filter');
  if(teamSel){
    teamSel.onchange=()=>{S.outboxTeam=teamSel.value||'';render()};
  }
  const projSel=root.querySelector('#outbox-project-filter');
  if(projSel){
    projSel.onchange=()=>{S.outboxProject=projSel.value||'';render()};
  }
  const doneDet=root.querySelector('#outbox-done-archive');
  if(doneDet&&typeof doneDet.addEventListener==='function'){
    doneDet.addEventListener('toggle',()=>{S.outboxDoneOpen=Boolean(doneDet.open)});
  }
}

function applyOutboxReschedule(rawId,btn){
  const teamState=typeof TEAM!=='undefined'?TEAM:null;
  const d=(teamState?.outbox||[]).find(item=>String(item.id)===String(rawId));
  if(!d||typeof updateDelegation!=='function')return;
  if(btn)btn.disabled=true;
  // Never invent TODAY() when recipient proposed no date
  const patch={clearReschedule:true,rescheduleDecision:'accepted'};
  if(d.rescheduleDate)patch.date=d.rescheduleDate;
  if(d.rescheduleTime){
    patch.time=d.rescheduleTime;
    if(typeof slotOfTime==='function')patch.slot=slotOfTime(d.rescheduleTime);
  }
  return Promise.resolve(updateDelegation(d.id,patch)).then(()=>{
    if(btn)btn.disabled=false;
    toast('زمان پیشنهادی پذیرفته و اعمال شد.',3000);
  }).catch(()=>{
    if(btn)btn.disabled=false;
    toast('اعمال زمان انجام نشد؛ اتصال را بررسی کن.',4000);
  });
}

function resolveOutboxReschedule(rawId,decision,btn){
  const teamState=typeof TEAM!=='undefined'?TEAM:null;
  const d=(teamState?.outbox||[]).find(item=>String(item.id)===String(rawId));
  if(!d||typeof updateDelegation!=='function')return;
  if(btn)btn.disabled=true;
  const patch={clearReschedule:true,rescheduleDecision:decision==='rejected'?'rejected':'seen'};
  return Promise.resolve(updateDelegation(d.id,patch)).then(()=>{
    if(btn)btn.disabled=false;
    toast(decision==='rejected'?'پیشنهاد تغییر زمان رد شد و زمان قبلی حفظ شد.':'پیام دیده شد.',3000);
  }).catch(()=>{
    if(btn)btn.disabled=false;
    toast('ثبت پاسخ انجام نشد؛ اتصال را بررسی کن.',4000);
  });
}

function sendOutboxNudge({delegationId=null,batchId=null},btn){
  if(typeof nudgeDelegation!=='function')return;
  if(btn)btn.disabled=true;
  return Promise.resolve(nudgeDelegation({delegationId,batchId})).then(res=>{
    const n=Array.isArray(res?.nudged)?res.nudged.length:0;
    toast(batchId?(n>0?`یادآوری برای ${fa(n)} هم‌تیمی ارسال شد.`:'امروز قبلاً یادآوری ارسال شده است.'):'یادآوری ارسال شد.',3200);
  }).catch(err=>{
    if(btn)btn.disabled=false;
    if(err?.status===429||err?.code==='nudge_rate_limited'){
      toast('در ۲۰ ساعت گذشته یادآوری ارسال شده است.',3500);
    }else if(err?.code==='already_done'){
      toast('این ارجاع قبلاً انجام شده است.',2800);
    }else{
      toast('ارسال یادآوری انجام نشد؛ اتصال را بررسی کن.',3800);
    }
  });
}

function openOutboxMemberMenu(rawId){
  const teamState=typeof TEAM!=='undefined'?TEAM:null;
  const m=(teamState?.outbox||[]).find(item=>String(item.id)===String(rawId));
  if(!m)return;
  const statusLabel=m.status==='done'?'انجام‌شده':(m.status==='in_progress'?'در حال انجام':'در انتظار');
  const isDoneRow=m.status==='done';
  const onCool=typeof isNudgeOnCooldown==='function'&&isNudgeOnCooldown(m);
  pk._onDismiss=null;pk.classList.remove('cat-mode','outbox-sheet-mode');pkbx.classList.remove('cat-mode','memory-box','outbox-sheet-box');
  pkbx.innerHTML=`<div class="clarify-kicker">عضو ارجاع گروهی · ${esc(statusLabel)}</div>
    <h4>${esc(m.toName||'هم‌تیمی')}</h4>
    <div class="clarify-note">«${esc(m.title)}» · ${m.date?dlabel(m.date):'بدون تاریخ'}${m.time?' · ساعت '+fa(m.time):''}</div>
    <div class="delegated-actions">
      <button type="button" class="op" id="outbox-member-subtasks">زیرتسک‌ها و پیشرفت</button>
      <button type="button" class="op ${isDoneRow?'':'on'}" id="outbox-member-done">${isDoneRow?'بازگردانی به در انتظار':'✓ ثبت انجام برای '+esc(m.toName||'عضو')}</button>
      ${!isDoneRow?`<button type="button" class="op" id="outbox-member-nudge" ${onCool?'disabled':''}>${onCool?'یادآوری ارسال شده':'یادآوری به '+esc(m.toName||'عضو')}</button>`:''}
      <button type="button" class="op" id="outbox-member-edit">ویرایش زمان اختصاصی</button>
      <button type="button" class="op" id="outbox-member-del">حذف ارجاع این عضو</button>
    </div>`;
  const mSubBtn=pkbx.querySelector('#outbox-member-subtasks');
  if(mSubBtn)mSubBtn.onclick=()=>{pk.classList.remove('show');openOutboxDetailSheet(m.id)};
  const mDoneBtn=pkbx.querySelector('#outbox-member-done');
  if(mDoneBtn)mDoneBtn.onclick=()=>setOutboxItemStatus(m.id,isDoneRow?'pending':'done',mDoneBtn,{closeSheet:true});
  const nBtn=pkbx.querySelector('#outbox-member-nudge');
  if(nBtn)nBtn.onclick=()=>{
    sendOutboxNudge({delegationId:m.id},nBtn).finally(()=>pk.classList.remove('show'));
  };
  pkbx.querySelector('#outbox-member-edit').onclick=()=>{
    pk.classList.remove('show');
    openOutboxEditPicker(m.id);
  };
  pkbx.querySelector('#outbox-member-del').onclick=()=>{
    const warn=m.status==='in_progress'
      ?'توجه: این هم‌تیمی کار را شروع کرده است! آیا مطمئن هستی که ارجاع فقط برای او حذف شود؟'
      :(m.status==='done'
          ?'توجه: این هم‌تیمی کار را انجام داده است. حذف آن سابقه او را پاک می‌کند.'
          :`«${esc(m.title)}» فقط از فهرست ${esc(m.toName||'این عضو')} حذف می‌شود و سایر اعضا دست‌نخورده می‌مانند.`);
    openOutboxDeleteModal({
      heading:`حذف ارجاع ${esc(m.toName||'این عضو')}؟`,
      note:warn,
      confirmLabel:'حذف برای این عضو',
      onConfirm:()=>deleteDelegation(m.id),
      successMsg:`ارجاع ${m.toName||'عضو'} حذف شد.`,
    });
  };
  pk.classList.add('show');
}

function groupAssigneesByTeam(assignees){
  const byTeam=new Map();
  const seenUsers=new Set();
  for(const a of (Array.isArray(assignees)?assignees:[])){
    const uid=String(a?.userId||'');
    const tid=String(a?.teamId||'');
    if(!uid||!tid||seenUsers.has(uid))continue;
    seenUsers.add(uid);
    if(!byTeam.has(tid))byTeam.set(tid,{teamId:tid,teamName:a.teamName||'',userIds:[]});
    byTeam.get(tid).userIds.push(uid);
  }
  return [...byTeam.values()];
}

async function sendDelegationsAcrossTeams(assignees,{includeSelf=false,teamProject=null,title,note,date,time,slot,priority,c,subtasks}){
  const groups=groupAssigneesByTeam(assignees);
  const results=[];
  for(let i=0;i<groups.length;i++){
    const grp=groups[i];
    const scopedTp=teamProject&&String(teamProject.teamId)===grp.teamId?teamProject:null;
    const res=await createTeamDelegation({
      teamId:grp.teamId,
      userIds:grp.userIds,
      projectId:scopedTp?.id||null,
      teamProject:scopedTp,
      includeSelf:i===0?Boolean(includeSelf):false,
      title,note,date,time,slot,priority,c,
      subtasks,
    });
    results.push(res);
  }
  return {groups,results,userCount:groups.reduce((s,g)=>s+g.userIds.length,0),teamCount:groups.length};
}

function openOutboxTargetPicker(){
  const edit=S.editOutbox;if(!edit)return;
  pk._onDismiss=null;pk.classList.remove('cat-mode');pkbx.classList.remove('cat-mode','memory-box');
  const existingSet=new Set((edit.existingRecipientIds||[]).map(String));
  const draftExtraMap=new Map((Array.isArray(edit.extraRecipients)?edit.extraRecipients:[]).map(r=>[String(r.userId),r]));
  let draftSelf=Boolean(S.sheetIncludeSelf);
  const myId=String((typeof TEAM!=='undefined'&&TEAM?.user?.id)||'');
  const allTeams=(typeof TEAM!=='undefined'&&Array.isArray(TEAM?.teams))?TEAM.teams:[];
  const allTeammates=(typeof TEAM!=='undefined'&&Array.isArray(TEAM?.teammates))?TEAM.teammates:[];
  const membersMap=new Map();
  // Prioritize members from the original team first
  const orderedTeams=[...allTeams].sort((a,b)=>Number(String(b.id)===String(edit.teamId))-Number(String(a.id)===String(edit.teamId)));
  for(const tm of orderedTeams){
    if(!Array.isArray(tm?.members))continue;
    for(const m of tm.members){
      const uid=String(m?.userId||'');
      if(!uid||uid===myId||membersMap.has(uid))continue;
      membersMap.set(uid,{userId:uid,displayName:m.displayName||'هم‌تیمی',teamId:String(tm.id),teamName:tm.name||''});
    }
  }
  for(const tm of allTeammates){
    const uid=String(tm?.userId||'');
    if(!uid||uid===myId||membersMap.has(uid))continue;
    membersMap.set(uid,{userId:uid,displayName:tm.displayName||'هم‌تیمی',teamId:String(tm.teamId||''),teamName:tm.teamName||''});
  }
  const members=[...membersMap.values()];
  const existingMembers=members.filter(m=>existingSet.has(m.userId));
  const addableMembers=members.filter(m=>!existingSet.has(m.userId));
  const teamLabel=teamTitleName(edit.teamName||'تیم');
  const draw=()=>{
    const selfBtnHtml=`<button type="button" class="op ${draftSelf?'on':''}" id="outbox-target-self" aria-pressed="${draftSelf}"><span class="assignee-check" aria-hidden="true">${draftSelf?'✓':''}</span><span>خودم هم هستم</span></button>`;
    const existingHtml=existingMembers.length
      ? `<div class="assignee-group-label">در این ارجاع</div>`+existingMembers.map(m=>`<div class="op on" aria-disabled="true" style="opacity:.82;cursor:default"><span class="assignee-check" aria-hidden="true">✓</span><span>${esc(m.displayName)}</span><small style="color:#858891;margin-inline-start:auto">ثبت‌شده</small></div>`).join('')
      : '';
    const addableHtml=addableMembers.length
      ? `<div class="assignee-group-label">افزودن هم‌تیمی از تیم‌ها</div>`+addableMembers.map(m=>{
          const on=draftExtraMap.has(m.userId);
          return `<button type="button" class="op ${on?'on':''}" data-outbox-add-user="${esc(m.userId)}" aria-pressed="${on}"><span class="assignee-check" aria-hidden="true">${on?'✓':''}</span><span>${esc(m.displayName)}</span><small style="color:#858891;margin-inline-start:auto">${esc(teamTitleName(m.teamName||''))}</small></button>`;
        }).join('')
      : '';
    const extraCount=draftExtraMap.size;
    const confirmLabel=extraCount>0?`تأیید (+${fa(extraCount)} نفر)`:'تأیید';
    pkbx.innerHTML=`<div class="clarify-kicker">مخاطبان ارجاع · تیم ${esc(teamLabel)}</div>
      <h4>چه کسانی در این کار باشند؟</h4>
      <div class="clarify-note">می‌توانی هم‌تیمی‌های دیگر (حتی از تیم‌های دیگر) یا خودت را به این ارجاع اضافه کنی و سپس «ذخیره‌ی تغییرات» را بزنی.</div>
      ${selfBtnHtml}
      ${existingHtml}
      ${addableHtml}
      <div class="assignee-picker-actions"><button type="button" class="op on" id="outbox-target-confirm">${confirmLabel}</button></div>`;
    pkbx.querySelector('#outbox-target-self').onclick=()=>{
      draftSelf=!draftSelf;
      draw();
    };
    pkbx.querySelectorAll('[data-outbox-add-user]').forEach(btn=>btn.onclick=()=>{
      const uid=String(btn.dataset.outboxAddUser||'');
      if(!uid)return;
      if(draftExtraMap.has(uid))draftExtraMap.delete(uid);
      else{
        const m=addableMembers.find(x=>x.userId===uid);
        if(m)draftExtraMap.set(uid,m);
      }
      draw();
    });
    pkbx.querySelector('#outbox-target-confirm').onclick=()=>{
      S.sheetIncludeSelf=draftSelf;
      S.sheetIncludeSelfManual=true;
      edit.extraRecipients=[...draftExtraMap.values()];
      pk.classList.remove('show');
      updatePv();
    };
  };
  draw();
  pk.classList.add('show');
}

function openOutboxEditSheet({kind,id=null,batchId=null,heading,sample,count=0,existingRecipientIds=null,batchItems=null}){
  if(typeof ensureTeamSync==='function')ensureTeamSync().catch(()=>{});
  S.edit=null;
  const sampleTime=sample.time||null;
  const sampleDate=sample.date||TODAY();
  const sampleSlot=Number.isInteger(sample.slot)?sample.slot:(sampleTime&&typeof slotOfTime==='function'?slotOfTime(sampleTime):1);
  const existingNote=(sample.note&&sample.note!==sample.title)?sample.note:'';
  const samplePri=toClientPriority(sample.priority);
  const allTasks=Array.isArray(S.tasks)?S.tasks:[];
  // Match personal copy strictly by stable delegationLink ID first (never auto-delete unlinked legacy tasks!)
  const linkedSelfTask=allTasks.find(t=>{
    const dl=t?.meta?.delegationLink;
    if(!dl||typeof dl!=='object')return false;
    if(kind==='batch'&&batchId)return dl.batchId&&String(dl.batchId)===String(batchId);
    if(kind==='single'&&id)return dl.id&&String(dl.id)===String(id);
    return false;
  })||null;
  const initExisting=Array.isArray(existingRecipientIds)&&existingRecipientIds.length
    ? existingRecipientIds.map(String)
    : (sample.toUserId?[String(sample.toUserId)]:[]);
  const normSchedKey=d=>`${d?.date||''}\0${normalizedStoredTime(d?.time)||''}\0${Number.isInteger(d?.slot)?d.slot:''}`;
  const mappedBatchItems=Array.isArray(batchItems)
    ? batchItems.map(m=>({id:String(m.id),date:m.date||null,time:m.time||null,slot:Number.isInteger(m.slot)?m.slot:null,scheduleKey:normSchedKey(m)}))
    : [];
  S.editOutbox={
    kind,
    id:id?String(id):null,
    batchId:batchId?String(batchId):null,
    teamId:sample.teamId||'',
    teamName:sample.teamName||'',
    toName:sample.toName||'',
    count,
    hadProject:Boolean(sample.projectId),
    hadSelf:Boolean(linkedSelfTask),
    selfTaskId:linkedSelfTask?linkedSelfTask.id:null,
    selfTaskLinked:Boolean(linkedSelfTask),
    existingRecipientIds:initExisting,
    extraRecipients:[],
    batchItems:mappedBatchItems,
    commonScheduleKey:normSchedKey({date:sampleDate,time:sampleTime,slot:sampleSlot}),
    scheduleScope:null,
    scheduleTargetIds:null,
    initialSnapshot:{
      title:sample.title||'',
      note:existingNote,
      date:sampleDate,
      time:sampleTime,
      slot:sampleSlot,
      priority:samplePri,
      projectId:sample.projectId||null,
    },
  };
  S.sheetProject='';
  const teamProjects=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teamProjects))?TEAM.teamProjects:[];
  const matchedTp=sample.projectId
    ?(teamProjects.find(p=>p.id===sample.projectId)||{id:sample.projectId,teamId:sample.teamId||'',name:sample.projectName||'پروژه',color:sample.projectColor||'#b8d5fa'})
    :null;
  S.sheetTeamProject=matchedTp;
  S.sheetProjectManual=true;
  resetSheetAssigneeState(true);
  S.sheetIncludeSelf=Boolean(linkedSelfTask);
  S.sheetIncludeSelfManual=Boolean(linkedSelfTask);
  S.sheetRawInput='';
  S.sheetNoteManual=Boolean(existingNote);
  S.sheetTitleEdited=false;
  S.sheetVoiceSplitDone=true;
  S.sheetAiSeq=(S.sheetAiSeq||0)+1;
  setAiSplitStatus('');
  sb.disabled=false;
  document.getElementById('sh-title').textContent=heading;
  sb.textContent='ذخیره‌ی تغییرات';
  const shDel=document.getElementById('sh-del');
  shDel.textContent=kind==='batch'?'حذف گروهی':'حذف ارجاع';
  shDel.style.display='block';
  dr.value=sample.title||'';
  setNoteBoxValue(existingNote,false);
  S.pv={
    c:4,
    s:sampleSlot,
    p:samplePri,
    rep:null,
    every:null,
    until:null,
    date:sampleDate,
    time:sampleTime,
    title:sample.title||'',
    titleManual:true,
    touched:true,
  };
  updatePv();
  document.getElementById('task-time').value=S.pv.time||'';
  ov.classList.add('show');
}

function openOutboxEditPicker(rawId){
  const teamState=typeof TEAM!=='undefined'?TEAM:null;
  const d=(teamState?.outbox||[]).find(item=>String(item.id)===String(rawId));
  if(!d||typeof updateDelegation!=='function')return;
  openOutboxEditSheet({
    kind:'single',
    id:d.id,
    heading:'ویرایش ارجاع',
    sample:d,
  });
}

function openOutboxBatchEditPicker(batchId){
  const teamState=typeof TEAM!=='undefined'?TEAM:null;
  const items=(teamState?.outbox||[]).filter(item=>String(item.batchId||'')===String(batchId));
  if(!items.length||typeof updateDelegationBatch!=='function')return;
  const common=batchCommonSchedule(items)||items[0];
  openOutboxEditSheet({
    kind:'batch',
    batchId,
    heading:'ویرایش ارجاع گروهی',
    sample:{...items[0],date:common.date,time:common.time,slot:common.slot},
    count:items.length,
    existingRecipientIds:items.map(i=>i.toUserId).filter(Boolean),
    batchItems:items,
  });
}

function openOutboxDeleteModal({heading,note,confirmLabel='حذف ارجاع',onConfirm,successMsg,errorMsg='حذف ارجاع انجام نشد؛ اتصال را بررسی کن.'}){
  pk._onDismiss=null;pk.classList.remove('cat-mode','outbox-sheet-mode');pkbx.classList.remove('cat-mode','memory-box','outbox-sheet-box');
  pkbx.innerHTML=`<h4>${heading}</h4>
    <p class="clarify-note">${note}</p>
    <div class="clarify-actions">
      <button type="button" id="outbox-delete-cancel">انصراف</button>
      <button type="button" id="outbox-delete-confirm">${esc(confirmLabel)}</button>
    </div>`;
  pkbx.querySelector('#outbox-delete-cancel').onclick=()=>pk.classList.remove('show');
  pkbx.querySelector('#outbox-delete-confirm').onclick=()=>{
    const btn=pkbx.querySelector('#outbox-delete-confirm');
    btn.disabled=true;
    Promise.resolve(onConfirm()).then(()=>{
      btn.disabled=false;
      pk.classList.remove('show');
      toast(successMsg,3000);
    }).catch(()=>{
      btn.disabled=false;
      toast(errorMsg,4000);
    });
  };
  pk.classList.add('show');
}

function openOutboxDeletePicker(rawId){
  const teamState=typeof TEAM!=='undefined'?TEAM:null;
  const d=(teamState?.outbox||[]).find(item=>String(item.id)===String(rawId));
  if(!d||typeof deleteDelegation!=='function')return;
  openOutboxDeleteModal({
    heading:'حذف این ارجاع؟',
    note:`«${esc(d.title)}» از فهرست ${esc(d.toName||'گیرنده')} هم حذف می‌شود.`,
    onConfirm:()=>deleteDelegation(d.id),
    successMsg:'ارجاع حذف شد.',
  });
}

function openOutboxBatchDeletePicker(batchId){
  const teamState=typeof TEAM!=='undefined'?TEAM:null;
  const items=(teamState?.outbox||[]).filter(item=>String(item.batchId||'')===String(batchId));
  if(!items.length||typeof deleteDelegationBatch!=='function')return;
  openOutboxDeleteModal({
    heading:'حذف این ارجاع گروهی؟',
    note:`«${esc(items[0].title)}» برای هر ${fa(items.length)} عضو تیم حذف می‌شود.`,
    onConfirm:()=>deleteDelegationBatch(batchId),
    successMsg:'ارجاع گروهی حذف شد.',
  });
}

function openTeamDeletePicker(teamId){
  const team=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teams))?TEAM.teams.find(t=>String(t.id)===String(teamId)):null;
  if(!team||typeof teamDelete!=='function')return;
  openOutboxDeleteModal({
    heading:`حذف تیم «${esc(teamTitleName(team.name))}»؟`,
    note:'تیم، پروژه‌های تیمی و تمام ارجاع‌های این تیم برای همه اعضا حذف می‌شوند و قابل بازگشت نیستند.',
    confirmLabel:'حذف تیم',
    onConfirm:()=>teamDelete(team.id),
    successMsg:'تیم حذف شد.',
    errorMsg:'حذف تیم انجام نشد؛ دسترسی یا اتصال را بررسی کن.',
  });
}

function openTeamLeavePicker(teamId){
  const team=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teams))?TEAM.teams.find(t=>String(t.id)===String(teamId)):null;
  if(!team||typeof teamLeave!=='function')return;
  openOutboxDeleteModal({
    heading:`خروج از تیم «${esc(teamTitleName(team.name))}»؟`,
    note:'عضویت شما در این تیم و کارهای ارجاع‌شده به شما از این تیم حذف می‌شوند.',
    confirmLabel:'خروج از تیم',
    onConfirm:()=>teamLeave(team.id),
    successMsg:'از تیم خارج شدی.',
    errorMsg:'خروج از تیم انجام نشد؛ اتصال را بررسی کن.',
  });
}

function describeTeamDevice(raw){
  const s=String(raw||'').trim();
  if(!s)return 'مرورگر وب';
  if(!/mozilla\/|applewebkit|chrome\/|safari\//i.test(s))return s;
  const os=/iphone/i.test(s)?'آیفون':/ipad/i.test(s)?'آیپد':/android/i.test(s)?'گوشی اندروید':/windows/i.test(s)?'ویندوز':/macintosh|mac os/i.test(s)?'مک':/linux/i.test(s)?'لینوکس':'دستگاه وب';
  const br=/edg\//i.test(s)?'Edge':/firefox\//i.test(s)?'Firefox':/chrome\/|crios\//i.test(s)?'Chrome':/safari\//i.test(s)?'Safari':'';
  return br?`${os} · ${br}`:os;
}

function openTeamLogoutPicker(){
  const teamState=typeof TEAM!=='undefined'?TEAM:null;
  if(!teamState?.token||typeof teamLogout!=='function')return;
  const userName=String(teamState.user?.displayName||'حساب تیمی').trim();
  openOutboxDeleteModal({
    heading:`خروج از حساب «${esc(userName)}» در این دستگاه؟`,
    note:'حساب و تیم‌های شما در سرور پاک نمی‌شوند و کارهای شخصی این دستگاه هم دست‌نخورده می‌مانند. هر زمان بخواهید می‌توانید با کد بازیابی دوباره وارد شوید.',
    confirmLabel:'خروج از حساب',
    onConfirm:()=>teamLogout(),
    successMsg:'از حساب تیمی خارج شدی.',
    errorMsg:'خروج از حساب انجام نشد؛ اتصال را بررسی کن.',
  });
}

function openTeamRemoveMemberPicker(teamId,userId,memberName){
  const team=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teams))?TEAM.teams.find(t=>String(t.id)===String(teamId)):null;
  if(!team||!userId||typeof teamRemoveMember!=='function')return;
  openOutboxDeleteModal({
    heading:`حذف «${esc(memberName||'عضو')}» از تیم «${esc(teamTitleName(team.name))}»؟`,
    note:'عضویت این فرد در این تیم پایان می‌یابد و کارهای ارجاع‌شده به او در این تیم حذف می‌شوند.',
    confirmLabel:'حذف عضو',
    onConfirm:()=>teamRemoveMember(team.id,userId),
    successMsg:'عضو از تیم حذف شد.',
    errorMsg:'حذف عضو انجام نشد؛ دسترسی یا اتصال را بررسی کن.',
  });
}

function openTeamRegenInvitePicker(teamId){
  const team=(typeof TEAM!=='undefined'&&Array.isArray(TEAM.teams))?TEAM.teams.find(t=>String(t.id)===String(teamId)):null;
  if(!team||typeof teamRegenerateInvite!=='function')return;
  openOutboxDeleteModal({
    heading:`تغییر کد دعوت تیم «${esc(teamTitleName(team.name))}»؟`,
    note:'کد و لینک دعوت قبلی باطل می‌شود و کد جدیدی ساخته می‌شود. اعضای فعلی تیم سر جایشان می‌مانند.',
    confirmLabel:'ساخت کد جدید',
    onConfirm:()=>teamRegenerateInvite(team.id),
    successMsg:'کد دعوت تیم تغییر کرد.',
    errorMsg:'تغییر کد دعوت انجام نشد؛ اتصال را بررسی کن.',
  });
}

function openTeamRevokeDevicePicker(deviceId,label){
  if(!deviceId||typeof teamRevokeDevice!=='function')return;
  openOutboxDeleteModal({
    heading:`قطع دسترسی «${esc(label||'دستگاه')}»؟`,
    note:'نشست و اعلان‌های تیمی آن دستگاه بسته می‌شود و روی این دستگاه تأثیری ندارد.',
    confirmLabel:'قطع دسترسی',
    onConfirm:()=>teamRevokeDevice(deviceId),
    successMsg:'دسترسی دستگاه قطع شد.',
    errorMsg:'قطع دسترسی انجام نشد؛ اتصال را بررسی کن.',
  });
}

function openDeleteAccountModal(){
  const teamState=typeof TEAM!=='undefined'?TEAM:null;
  const userName=String(teamState?.user?.displayName||'').trim();
  if(!teamState?.token||!userName||typeof teamDeleteAccount!=='function')return;
  pk._onDismiss=null;pk.classList.remove('cat-mode');pkbx.classList.remove('cat-mode','memory-box');
  pkbx.innerHTML=`<h4>حذف دائمی حساب «${esc(userName)}»؟</h4>
    <p class="clarify-note">با حذف حساب، عضویت شما در تیم‌ها و کارهای ارجاع‌شده پاک می‌شوند. تیم‌هایی که هم‌تیمی دیگری دارند به نفر بعدی منتقل می‌شوند و کارهای شخصی این گوشی دست‌نخورده می‌مانند.</p>
    <div class="decision-custom">
      <label for="delete-account-confirm-input">برای تأیید، نام حساب (<b>${esc(userName)}</b>) یا کد بازیابی (KRN-...) را بنویس:</label>
      <input id="delete-account-confirm-input" class="team-input" placeholder="${esc(userName)}" autocomplete="off">
    </div>
    <div class="clarify-actions">
      <button type="button" id="outbox-delete-cancel">انصراف</button>
      <button type="button" id="outbox-delete-confirm" disabled>حذف دائمی حساب</button>
    </div>`;
  const input=pkbx.querySelector('#delete-account-confirm-input');
  const confirmBtn=pkbx.querySelector('#outbox-delete-confirm');
  const syncBtn=()=>{confirmBtn.disabled=!input.value.trim()};
  input.oninput=syncBtn;
  pkbx.querySelector('#outbox-delete-cancel').onclick=()=>pk.classList.remove('show');
  confirmBtn.onclick=()=>{
    const confirmText=input.value.trim();
    if(!confirmText)return;
    confirmBtn.disabled=true;
    Promise.resolve(teamDeleteAccount(confirmText)).then(()=>{
      S.teamAuthError='';
      pk.classList.remove('show');
      toast('حساب کاربری با موفقیت حذف شد.',3500);
    }).catch(err=>{
      syncBtn();
      const msg=(err?.code==='confirmation_mismatch'||err?.code==='confirmation_required')
        ?'عبارت واردشده با نام حساب یا کد بازیابی مطابقت ندارد.'
        :'حذف حساب انجام نشد؛ اتصال را بررسی کن.';
      toast(msg,4200);
    });
  };
  pk.classList.add('show');
}

function teamManageView(){
  const teamState=typeof TEAM!=='undefined'?TEAM:null;
  const header=`<div class="tasks-head"><div><span>همکاری تیمی</span><h2>تیم‌ها</h2></div>${teamState?.token?'<button data-act="teamSync" data-id="0">همگام‌سازی</button>':''}</div>`;
  const preview=S.invitePreview&&S.invitePreview.inviteCode===S.pendingInvite?S.invitePreview:null;
  if(!teamState?.token){
    const mode=S.teamAuthMode==='recover'?'recover':'register';
    if(S.pendingInvite&&mode!=='recover'){
      if(preview?.error){
        return `${header}
          <div class="team-card team-welcome-card team-welcome-error">
            <div class="team-welcome-kicker">کد دعوت نامعتبر</div>
            <h3>کد دعوت معتبر نیست یا منقضی شده است</h3>
            <p class="team-note">کد دعوت <b dir="ltr">${esc(S.pendingInvite)}</b> پیدا نشد. می‌توانی کد دیگری را امتحان کنی یا بدون دعوت‌نامه ادامه دهی.</p>
            <div class="team-inline-form">
              <input id="team-invite-retry-code" dir="ltr" placeholder="کد دعوت دیگر">
              <button type="button" id="team-invite-retry-btn" class="team-primary">بررسی کد</button>
            </div>
            <div class="team-welcome-actions">
              <button type="button" class="team-link-btn" data-act="dismissPendingInvite" data-id="0">ادامه بدون دعوت‌نامه (ساخت حساب)</button>
              <button type="button" class="team-link-btn" data-act="teamAuthMode" data-v="recover" data-id="0">قبلاً حساب داشته‌ام (ورود با کد بازیابی)</button>
            </div>
          </div>`;
      }
      const welcomeTitle=preview?.teamName?`دعوت به تیم «${esc(teamTitleName(preview.teamName))}»`:'دعوت به تیم';
      const memberMeta=Number.isFinite(preview?.memberCount)?`<div class="team-welcome-meta">${fa(preview.memberCount)} عضو فعال در این تیم</div>`:'';
      return `${header}
        <div class="team-card team-welcome-card">
          <div class="team-welcome-kicker">دعوت‌نامه تیمی · ساخت حساب سریع</div>
          <h3>${welcomeTitle}</h3>
          ${memberMeta}
          <p class="team-note">برای پیوستن به این تیم، فقط اسمت را بنویس و دکمه را بزن:</p>
          <div class="team-form">
            <label class="field"><span>نام نمایشی شما</span><input id="team-auth-name" placeholder="مثلاً علی کریمی"></label>
            ${S.teamAuthError?`<p id="team-auth-error" class="team-auth-error">${esc(S.teamAuthError)}</p>`:''}
            <button type="button" id="team-auth-submit" class="team-primary">ورود و پیوستن به تیم</button>
            <button type="button" class="team-link-btn" data-act="teamAuthMode" data-v="recover" data-id="0">قبلاً حساب داشته‌ام (ورود با کد بازیابی)</button>
          </div>
        </div>`;
    }
    const inviteLabel=preview?.teamName?`تیم «${esc(teamTitleName(preview.teamName))}» (<b dir="ltr">${esc(S.pendingInvite)}</b>)`:`تیم با کد <b dir="ltr">${esc(S.pendingInvite)}</b>`;
    const inviteBanner=S.pendingInvite?`<div class="tasks-overdue-note">پس از ورود، به ${inviteLabel} می‌پیوندید.</div>`:'';
    return `${header}${inviteBanner}
      <div class="team-card">
        <div class="task-modes team-auth-modes">
          <button type="button" class="${mode==='register'?'on':''}" data-act="teamAuthMode" data-v="register" data-id="0">ساخت حساب جدید</button>
          <button type="button" class="${mode==='recover'?'on':''}" data-act="teamAuthMode" data-v="recover" data-id="0">ورود با کد بازیابی</button>
        </div>
        <div class="team-form">
          ${mode==='register'
            ? `<label class="field"><span>نام نمایشی شما</span><input id="team-auth-name" placeholder="مثلاً علی کریمی"></label>
               ${S.teamAuthError?`<p id="team-auth-error" class="team-auth-error">${esc(S.teamAuthError)}</p><button type="button" class="team-link-btn" data-act="teamAuthMode" data-v="recover" data-id="0">ورود با کد بازیابی</button>`:''}
               <button type="button" id="team-auth-submit" class="team-primary">ساخت حساب تیمی</button>`
            : `<label class="field"><span>کد بازیابی</span><input id="team-auth-recovery" dir="ltr" placeholder="مثلاً KRN-ABCD-1234"></label>
               ${S.teamAuthError?`<p id="team-auth-error" class="team-auth-error">${esc(S.teamAuthError)}</p>`:''}
               <button type="button" id="team-auth-submit" class="team-primary">ورود با کد بازیابی</button>`}
        </div>
      </div>`;
  }
  const teams=Array.isArray(teamState.teams)?teamState.teams:[];
  const pendingJoin=String(S.pendingInvite||'').trim().toUpperCase();
  const alreadyMemberTeam=pendingJoin?teams.find(t=>String(t.inviteCode||'').trim().toUpperCase()===pendingJoin):null;
  let pendingInviteCard='';
  if(alreadyMemberTeam){
    pendingInviteCard=`<section class="team-card team-invite-banner">
      <div class="team-item-head">
        <b>هم‌اکنون عضو تیم «${esc(alreadyMemberTeam.name)}» هستی</b>
        <button type="button" class="b-nu" data-act="dismissPendingInvite" data-id="0">بستن</button>
      </div>
    </section>`;
  }else if(pendingJoin&&preview?.error){
    pendingInviteCard=`<section class="team-card team-welcome-card team-welcome-error">
      <div class="team-item-head">
        <b>کد دعوت <span dir="ltr">${esc(pendingJoin)}</span> معتبر نیست یا منقضی شده</b>
        <button type="button" class="b-nu" data-act="dismissPendingInvite" data-id="0">بستن</button>
      </div>
    </section>`;
  }else if(pendingJoin){
    const joinTitle=preview?.teamName?`دعوت به پیوستن به تیم «${esc(teamTitleName(preview.teamName))}»`:'دعوت به پیوستن به تیم';
    const memberInfo=Number.isFinite(preview?.memberCount)?` · ${fa(preview.memberCount)} عضو`:'';
    pendingInviteCard=`<section class="team-card team-welcome-card">
      <div class="team-welcome-kicker">دعوت‌نامه تیمی</div>
      <h3>${joinTitle}</h3>
      <p class="team-note">کد دعوت: <b dir="ltr">${esc(pendingJoin)}</b>${memberInfo}</p>
      <div class="team-invite-confirm-actions">
        <button type="button" class="team-primary" data-act="joinPendingInvite" data-id="0">عضویت در تیم</button>
        <button type="button" class="b-nu" data-act="dismissPendingInvite" data-id="0">رد کردن</button>
      </div>
    </section>`;
  }
  const pushCapable=typeof Notification!=='undefined'&&typeof navigator!=='undefined'&&'serviceWorker' in navigator&&(typeof PushManager!=='undefined'||(typeof window!=='undefined'&&'PushManager' in window));
  const pushGranted=typeof Notification!=='undefined'&&Notification.permission==='granted';
  const isIosNonPwa=typeof isIosBrowser==='function'&&isIosBrowser()&&!(typeof navigator!=='undefined'&&navigator.standalone)&&!(typeof window!=='undefined'&&window.matchMedia?.('(display-mode: standalone)').matches);
  const pushBtnText=!pushCapable&&isIosNonPwa
    ? 'ابتدا به صفحه اصلی (PWA) اضافه کن'
    : (pushGranted?'به‌روزرسانی اعلان این دستگاه ✓':'فعال‌سازی اعلان کارهای تیمی');
  const devicesList=Array.isArray(teamState.devices)?teamState.devices:[];
  const devicesSection=devicesList.length
    ? `<details class="team-devices-details">
        <summary><span>دستگاه‌های متصل</span><span class="chip c-nu">${fa(devicesList.length)} دستگاه</span></summary>
        <div class="team-devices-list">
          ${devicesList.map(d=>{
            const devName=describeTeamDevice(d.label);
            return `<div class="team-member-row">
              <span class="team-member-name">${esc(devName)}</span>
              ${d.current
                ? '<span class="chip c-rem">این دستگاه</span>'
                : `<button type="button" class="b-drop team-member-remove" data-act="revokeTeamDevice" data-device="${esc(d.id)}" data-label="${esc(devName)}" data-id="0">قطع دسترسی</button>`}
            </div>`;
          }).join('')}
        </div>
      </details>`
    : '';
  const accountCard=`<section class="team-card">
    <div class="team-account-row">
      <div><b>${esc(teamState.user?.displayName||'کاربر')}</b><small>حساب تیمی فعال${pushGranted?' · اعلان دستگاه فعال':(isIosNonPwa?' · برای اعلان روی آیفون Add to Home Screen بزن':'')}</small></div>
      <button type="button" class="b-gold" data-act="teamPushEnable" data-id="0" ${!pushCapable&&isIosNonPwa?'disabled':''}>${pushBtnText}</button>
    </div>
    <div class="team-recovery-row">
      <div><span>کد بازیابی (برای اتصال دستگاه دیگر)</span><code id="team-recovery-code" dir="ltr">${esc(teamState.recoveryCode||'—')}</code></div>
      ${teamState.recoveryCode?`<button type="button" class="b-nu" data-act="copyText" data-copy="${esc(teamState.recoveryCode)}" data-id="0">کپی کد</button>`:''}
    </div>
    <div class="team-recovery-row">
      <div><span>همگام‌سازی ابری کارهای شخصی و گزارش روز</span><small>${typeof PERSONAL_SYNC!=='undefined'&&PERSONAL_SYNC?.lastSyncAt?(PERSONAL_SYNC.dirty?'در انتظار ذخیره روی سرور…':`فعال · آخرین همگام‌سازی ${fa(new Date(PERSONAL_SYNC.lastSyncAt).toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit'}))}`):(typeof PERSONAL_SYNC!=='undefined'&&PERSONAL_SYNC?.lastError?'خطا در اتصال؛ دوباره امتحان کن':'آماده همگام‌سازی بین گوشی و دسکتاپ')}</small></div>
      <button type="button" class="b-nu" data-act="teamSync" data-id="0">همگام‌سازی</button>
    </div>
    ${devicesSection}
    <div class="team-account-danger">
      <button type="button" class="b-drop team-delete-account-btn" data-act="deleteAccount" data-id="0">حذف حساب کاربری</button>
    </div>
  </section>`;
  const createCard=`<section class="team-card">
    <h3>ساخت تیم جدید</h3>
    <div class="team-inline-form">
      <input id="team-create-name" placeholder="نام تیم، مثلاً فنی">
      <button type="button" id="team-create-btn" class="team-primary">ساخت تیم</button>
    </div>
  </section>`;
  const joinCard=`<section class="team-card">
    <h3>پیوستن با کد دعوت</h3>
    <div class="team-inline-form">
      <input id="team-join-code" dir="ltr" value="${esc(pendingJoin)}" placeholder="کد دعوت">
      <button type="button" id="team-join-btn" class="team-primary">پیوستن</button>
    </div>
  </section>`;
  const teamProjects=Array.isArray(teamState.teamProjects)?teamState.teamProjects:[];
  const teamCards=teams.length
    ? teams.map(team=>{
        const membersList=(Array.isArray(team.members)?team.members:[]).filter(m=>m&&m.displayName);
        const isCreator=Boolean(team.createdBy&&teamState.user?.id&&team.createdBy===teamState.user.id);
        const myMember=membersList.find(m=>m.userId===teamState.user?.id);
        const isLead=Boolean(myMember?.isLead);
        const tProjects=teamProjects.filter(p=>p.teamId===team.id);
        const memberRows=membersList.length
          ? membersList.map(m=>`<div class="team-member-row">
              <span class="team-member-name">${esc(m.displayName)}${m.isLead?' <span class="chip c-inf team-lead-badge">سرتیم</span>':''}</span>
              ${isCreator?`<div class="team-member-actions">
                <button type="button" class="b-nu team-lead-toggle" data-act="toggleTeamLead" data-team="${esc(team.id)}" data-user="${esc(m.userId)}" data-lead="${m.isLead?'0':'1'}" data-id="0">${m.isLead?'حذف سرتیم':'تعیین سرتیم'}</button>
                ${m.userId!==teamState.user?.id?`<button type="button" class="b-drop team-member-remove" data-act="removeTeamMember" data-team="${esc(team.id)}" data-user="${esc(m.userId)}" data-name="${esc(m.displayName)}" data-id="0">حذف</button>`:''}
              </div>`:''}
            </div>`).join('')
          : '<div class="team-members">هنوز عضو دیگری نیست.</div>';
        const projectRows=tProjects.length
          ? tProjects.map(p=>`<div class="team-project-item">
              <span class="team-project-label"><i class="project-color-dot" style="--project-color:${projectColor(p.color)}" aria-hidden="true"></i><span>${esc(p.name)}</span></span>
              ${isLead?`<button type="button" class="b-drop team-project-del" data-act="deleteTeamProject" data-team="${esc(team.id)}" data-project="${esc(p.id)}" data-id="0">حذف</button>`:''}
            </div>`).join('')
          : '<div class="team-members">هنوز پروژه تیمی ثبت نشده است.</div>';
        return `<div class="team-card">
          <div class="team-item-head"><b>${esc(team.name)}</b><span>${fa(membersList.length)} عضو</span></div>
          <div class="team-invite-row">
            <span>کد دعوت: <code dir="ltr">${esc(team.inviteCode||'')}</code></span>
            <div class="team-invite-btns">
              <button type="button" class="b-nu" data-act="copyText" data-copy="${esc(team.inviteCode||'')}" data-id="0">کپی کد</button>
              <button type="button" class="b-gold" data-act="copyInviteLink" data-copy="${esc(team.inviteCode||'')}" data-id="0">کپی لینک دعوت</button>
              ${isCreator?`<button type="button" class="b-nu" data-act="regenInviteCode" data-team="${esc(team.id)}" data-id="0">کد جدید</button>`:''}
            </div>
          </div>
          <div class="team-members-list">${memberRows}</div>
          <div class="team-projects-section">
            <div class="team-projects-head"><span>پروژه‌های تیم</span></div>
            <div class="team-projects-list">${projectRows}</div>
            ${isLead?`<div class="team-inline-form team-project-form"><input id="team-project-name-${esc(team.id)}" data-team-project-input="${esc(team.id)}" placeholder="نام پروژه جدید"><button type="button" class="team-primary" data-act="createTeamProject" data-team="${esc(team.id)}" data-id="0">افزودن پروژه</button></div>`:''}
          </div>
          <div class="outbox-actions">
            ${isCreator
              ? `<button type="button" class="b-drop" data-act="deleteTeam" data-team="${esc(team.id)}" data-id="0">حذف تیم</button>`
              : `<button type="button" class="b-drop" data-act="leaveTeam" data-team="${esc(team.id)}" data-id="0">خروج از تیم</button>`}
          </div>
        </div>`;
      }).join('')
    : '<div class="empty">هنوز عضو هیچ تیمی نیستی. یک تیم بساز یا با کد دعوت عضو شو.</div>';
  return `${header}${pendingInviteCard}${accountCard}${createCard}${joinCard}<div class="ghead"><b>تیم‌های من</b><i></i><span>${fa(teams.length)} تیم</span></div><div class="list">${teamCards}</div>`;
}

function bindTeamViewEvents(v){
  const retryBtn=v.querySelector('#team-invite-retry-btn');
  if(retryBtn){
    retryBtn.onclick=()=>{
      const input=v.querySelector('#team-invite-retry-code');
      const code=input?input.value.trim().toUpperCase():'';
      if(!code){toast('کد دعوت را وارد کن.',2500);return}
      S.pendingInvite=code;
      S.invitePreview=null;
      loadInvitePreview(code);
      render();
    };
  }
  const authBtn=v.querySelector('#team-auth-submit');
  if(authBtn){
    const nameEl=v.querySelector('#team-auth-name');
    const recEl=v.querySelector('#team-auth-recovery');
    const clearErr=()=>{
      if(S.teamAuthError){
        S.teamAuthError='';
        const errEl=v.querySelector('#team-auth-error');
        if(errEl)errEl.remove();
      }
    };
    if(nameEl)nameEl.oninput=clearErr;
    if(recEl)recEl.oninput=clearErr;
    authBtn.onclick=()=>{
      if(typeof teamAuth!=='function')return;
      const nameInput=v.querySelector('#team-auth-name');
      const recInput=v.querySelector('#team-auth-recovery');
      const displayName=nameInput?nameInput.value.trim():'';
      const recoveryCode=recInput?recInput.value.trim():'';
      if(!recoveryCode&&!displayName){toast('نام نمایشی یا کد بازیابی را وارد کن.',2800);return}
      S.teamAuthError='';
      authBtn.disabled=true;
      Promise.resolve(teamAuth(displayName,recoveryCode)).then(async()=>{
        if(typeof syncTeamData==='function')await syncTeamData().catch(()=>{});
        if(typeof syncPersonalDataNow==='function')await syncPersonalDataNow().catch(()=>{});
        if(typeof syncTeamPush==='function')syncTeamPush({requestPermission:false}).catch(()=>{});
        if(S.pendingInvite&&typeof teamJoin==='function'){
          const invite=S.pendingInvite;
          try{
            const joined=await teamJoin(invite);
            S.pendingInvite='';S.invitePreview=null;
            if(typeof syncTeamData==='function')await syncTeamData().catch(()=>{});
            if(!recoveryCode){
              S.tab=0;
              S.onboardingGuide={teamName:joined?.name||''};
              toast('عضو تیم شدی! از همین صفحه اولین کارت را ثبت کن.',4500);
            }else{
              toast('حساب آماده شد و به تیم پیوستی.',3500);
            }
          }catch{
            toast('حساب آماده شد؛ برای پیوستن به تیم کد دعوت را تأیید کن.',4000);
          }
        }else{
          toast('حساب تیمی آماده است.',3000);
        }
        authBtn.disabled=false;
        render();
      }).catch(err=>{
        authBtn.disabled=false;
        const msg=err?.message==='team_unavailable_file_protocol'
          ?'بخش تیمی روی فایل محلی در دسترس نیست؛ از نسخه وب استفاده کن.'
          :(err?.code==='display_name_taken'
            ?'این نام قبلاً ثبت شده است؛ اگر حساب خودت است با «کد بازیابی» وارد شو یا نام دیگری بنویس.'
            :(err?.code==='invalid_recovery_code'?'کد بازیابی معتبر نیست.':'ورود یا ساخت حساب انجام نشد؛ اتصال را بررسی کن.'));
        if(err?.code==='display_name_taken'||err?.code==='invalid_recovery_code'){
          S.teamAuthError=msg;
          render();
        }
        toast(msg,5000);
      });
    };
  }
  const createBtn=v.querySelector('#team-create-btn');
  if(createBtn){
    createBtn.onclick=()=>{
      if(typeof teamCreate!=='function')return;
      const input=v.querySelector('#team-create-name');
      const name=input?input.value.trim():'';
      if(!name){toast('نام تیم را وارد کن.',2500);return}
      createBtn.disabled=true;
      Promise.resolve(teamCreate(name)).then(async()=>{
        if(input)input.value='';
        if(typeof syncTeamData==='function')await syncTeamData().catch(()=>{});
        createBtn.disabled=false;
        toast('تیم ساخته شد.',3000);
      }).catch(()=>{
        createBtn.disabled=false;
        toast('ساخت تیم انجام نشد؛ اتصال را بررسی کن.',4000);
      });
    };
  }
  const joinBtn=v.querySelector('#team-join-btn');
  if(joinBtn){
    joinBtn.onclick=()=>{
      if(typeof teamJoin!=='function')return;
      const input=v.querySelector('#team-join-code');
      const code=input?input.value.trim():'';
      if(!code){toast('کد دعوت را وارد کن.',2500);return}
      joinBtn.disabled=true;
      Promise.resolve(teamJoin(code)).then(async()=>{
        S.pendingInvite='';S.invitePreview=null;
        if(input)input.value='';
        if(typeof syncTeamData==='function')await syncTeamData().catch(()=>{});
        joinBtn.disabled=false;
        render();
        toast('به تیم پیوستی.',3000);
      }).catch(()=>{
        joinBtn.disabled=false;
        toast('پیوستن به تیم انجام نشد؛ کد دعوت یا اتصال را بررسی کن.',4000);
      });
    };
  }
}

function loadInvitePreview(code){
  const normalized=String(code||'').trim().toUpperCase();
  if(!normalized||typeof fetchInvitePreview!=='function')return;
  S.invitePreview={inviteCode:normalized,loading:true};
  Promise.resolve(fetchInvitePreview(normalized)).then(info=>{
    if(S.pendingInvite!==normalized)return;
    S.invitePreview=(info&&info.teamName)?{...info,loading:false}:null;
    if(S.tab===11&&typeof render==='function')render();
  }).catch(err=>{
    if(S.pendingInvite!==normalized)return;
    S.invitePreview=(err?.code==='invalid_invite_code'||err?.status===404)
      ?{inviteCode:normalized,loading:false,error:'invalid_invite_code'}
      :null;
    if(S.tab===11&&typeof render==='function')render();
  });
}

function handleInviteParam(){
  if(typeof location==='undefined'||!location.search)return;
  let code='';
  try{code=new URLSearchParams(location.search).get('invite')||'';}catch{}
  code=code.trim().toUpperCase();
  if(!code)return;
  S.pendingInvite=code;
  S.tab=11;
  loadInvitePreview(code);
  if(typeof history!=='undefined'&&typeof history.replaceState==='function'){
    try{
      const url=new URL(location.href);
      url.searchParams.delete('invite');
      history.replaceState(null,'',url.pathname+url.search+url.hash);
    }catch{}
  }
}

function handleCalendarParam(){
  if(typeof location==='undefined'||!location.search)return;
  let status='',reason='';
  try{
    const qs=new URLSearchParams(location.search);
    status=qs.get('gcal')||'';
    reason=qs.get('reason')||'';
  }catch{}
  if(!status)return;
  if(typeof history!=='undefined'&&typeof history.replaceState==='function'){
    try{
      const url=new URL(location.href);
      url.searchParams.delete('gcal');
      url.searchParams.delete('reason');
      history.replaceState(null,'',url.pathname+url.search+url.hash);
    }catch{}
  }
  S.tab=9;
  if(status==='connected'){
    toast('تقویم گوگل متصل شد؛ همگام‌سازی کارها شروع شد.',3800);
    if(typeof fetchCalendarStatus==='function'){
      fetchCalendarStatus().then(()=>{
        if(typeof syncPersonalCalendarNow==='function')return syncPersonalCalendarNow({force:true,resyncDelegated:true});
      }).catch(()=>{});
    }
  }else if(status==='cancelled'){
    toast('اتصال Google Calendar لغو شد.',3000);
  }else{
    toast(`اتصال Google Calendar ناموفق بود${reason?` (${reason})`:''}.`,3800);
  }
}

handleInviteParam();
handleCalendarParam();
if(typeof queueMicrotask==='function'&&typeof ensureTeamSync==='function'){
  queueMicrotask(()=>{if(typeof ensureTeamSync==='function')ensureTeamSync().catch(()=>{})});
}

if(typeof document!=='undefined'&&typeof setInterval==='function'){
  let teamPollTick=0;
  setInterval(()=>{
    teamPollTick=(teamPollTick+1)%2;
    if(document.hidden)return;
    const onTeamView=S.tab===10||S.tab===11;
    if(!onTeamView&&teamPollTick!==0)return;
    if(typeof syncTeamData!=='function'||(typeof TEAM!=='undefined'&&!TEAM?.token))return;
    const viewEl=document.getElementById('view');
    const active=document.activeElement;
    if(viewEl&&active&&typeof viewEl.contains==='function'&&viewEl.contains(active)&&/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName))return;
    if(!onTeamView&&(ov?.classList.contains('show')||pk?.classList.contains('show')))return;
    syncTeamData().catch(()=>{});
  },15000);
}

/* Android background reminders */
// Set to the HTTPS URL of the deployed reminder service, without a trailing slash.
const REMINDER_SERVICE_URL = 'https://karnama-reminders.hosseini-hsa.workers.dev';
const PUSH_META_CACHE = 'karnama-push-meta';

const androidReminders = typeof window !== 'undefined' && 'PushManager' in window
  && 'Notification' in window && typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
const reminderButton = document.getElementById('push-reminders');
const reminderTest = document.getElementById('push-reminder-test');
const reminderStatus = document.getElementById('push-reminder-status');
const reminderKey = 'karnama.push-device';
const reminderTestKey = 'karnama.push-test-due';
const reminderLeadMs = 15 * 60 * 1000;
const reminderWindowDays = 30;
let reminderSync = Promise.resolve();
let reminderDebounceTimer = null;

function scheduleBackgroundReminderSync() {
  if (!androidReminders || !REMINDER_SERVICE_URL || !localStorage.getItem(reminderKey)) return;
  clearTimeout(reminderDebounceTimer);
  reminderDebounceTimer = setTimeout(() => { syncAndroidReminders().catch(() => {}); }, 400);
}

function reminderEntries(now = Date.now()) {
  const byDue = new Map();
  const allTasks = typeof instOn === 'function'
    ? (date => instOn(date, [...(typeof S !== 'undefined' && Array.isArray(S?.tasks) ? S.tasks : []), ...(typeof delegatedInboxTasks === 'function' ? delegatedInboxTasks() : [])]))
    : (date => spaceInstancesOn(date));
  for (let offset = 0; offset < reminderWindowDays; offset++) {
    const date = addDays(TODAY(), offset);
    for (const task of allTasks(date)) {
      const time = String(task.time || '').match(/^(\d{1,2}):([0-5]\d)$/);
      if (!time || +time[1] > 23 || task.done || graphReadiness(task, date).blocked) continue;
      const lead = typeof effectiveTaskReminderMinutes === 'function' ? effectiveTaskReminderMinutes(task) : 15;
      if (lead === null) continue;
      const due = fromIso(date);
      due.setHours(+time[1], +time[2], 0, 0);
      if (+due <= now) continue;
      const key = `${+due}:${lead}`;
      if (!byDue.has(key)) byDue.set(key, { due: +due, leadMinutes: lead, titles: [] });
      byDue.get(key).titles.push(String(task.title || 'کار زمان‌دار'));
    }
  }
  return [...byDue.values()]
    .sort((a, b) => (a.due - a.leadMinutes * 60_000) - (b.due - b.leadMinutes * 60_000))
    .slice(0, 256);
}

function reminderTasks(now = Date.now()) {
  const dates = new Map();
  for (const e of reminderEntries(now)) {
    if (!dates.has(e.due)) dates.set(e.due, []);
    dates.get(e.due).push(...e.titles);
  }
  return new Map([...dates].sort(([a], [b]) => a - b).slice(0, 256));
}

async function reminderRequest(path, options) {
  const response = await fetch(REMINDER_SERVICE_URL + path, options);
  if (!response.ok) throw new Error('Reminder service unavailable');
  return response.json();
}

async function ensurePushSubscription(registration) {
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    const {publicKey} = await reminderRequest('/key');
    const bytes = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    subscription = await registration.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: bytes});
  }
  return subscription;
}

function syncAndroidReminders() {
  if (!androidReminders || !REMINDER_SERVICE_URL) return Promise.resolve();
  reminderSync = reminderSync.catch(() => {}).then(async () => {
    const token = localStorage.getItem(reminderKey);
    if (!token || Notification.permission !== 'granted') return;
    const registration = await navigator.serviceWorker.ready;
    const subscription = await ensurePushSubscription(registration);
    if (!subscription) throw new Error('Push subscription unavailable');
    const testDue = Number(localStorage.getItem(reminderTestKey));
    const entries = reminderEntries();
    const tasks = new Map();
    for (const e of entries) {
      if (!tasks.has(e.due)) tasks.set(e.due, []);
      tasks.get(e.due).push(...e.titles);
    }
    const reminders = entries.map(e => ({ due: e.due, leadMinutes: e.leadMinutes }));
    const times = [...tasks.keys()];
    if (testDue > Date.now()) {
      if (!times.includes(testDue)) {
        tasks.set(testDue, ['آزمون یادآور chika']);
        times.push(testDue);
        times.sort((a,b) => a-b);
        times.length = Math.min(times.length, 256);
      }
      if (!reminders.some(r => r.due === testDue && r.leadMinutes === 15)) {
        reminders.unshift({ due: testDue, leadMinutes: 15 });
        reminders.length = Math.min(reminders.length, 256);
      }
    }
    const cache = await caches.open(PUSH_META_CACHE);
    await cache.put(new URL('./__push-titles', registration.scope), Response.json(Object.fromEntries(tasks)));
    const result = await reminderRequest('/schedule', {
      method: 'PUT',
      headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token},
      body: JSON.stringify({subscription: subscription.toJSON(), times, reminders}),
    });
    if (typeof ensureTeamPushSynced === 'function') ensureTeamPushSynced().catch(() => {});
    const next = result.next && new Date(Math.max(Date.now(), result.nextAt ?? result.next - reminderLeadMs))
      .toLocaleString('fa-IR', {hour:'2-digit', minute:'2-digit', month:'short', day:'numeric'});
    const diagnostic = result.diagnostic;
    let message = next ? `نوبت ارسال بعدی ${next} است.` : 'هیچ کار ساعت‌داری برای ارسال در صف نیست.';
    if (diagnostic) {
      const status = diagnostic.status;
      const prefix = diagnostic.due === testDue ? 'آزمون' : 'آخرین ارسال';
      const outcome = status >= 200 && status < 300 ? 'سرویس اعلان پیام را پذیرفت.'
        : status === 404 || status === 410 ? 'اشتراک منقضی شده؛ یادآور را خاموش و دوباره فعال کن.'
        : status ? `پاسخ سرویس اعلان ${status} بود.` : 'ارتباط با سرویس اعلان برقرار نشد.';
      message += ` ${prefix} ـ ${outcome}`;
      if (status >= 200 && status < 300) {
        try {
          const cached = await cache.match(new URL('./__push-receipt', registration.scope))
            || await caches.match(new URL('./__push-receipt', registration.scope));
          const receipt = cached && await cached.json();
          if (receipt?.due === diagnostic.due && receipt?.minutes === diagnostic.minutes) {
            message += receipt.displayed ? ' مرورگر اعلان را به سیستم سپرد.'
              : ` مرورگر پیام را گرفت ولی نمایش اعلان خطا داد (${receipt.error}).`;
          } else {
            message += ' رسید دریافت پیام هنوز در این دستگاه ثبت نشده است.';
          }
        } catch {
          message += ' خواندن رسید دستگاه ممکن نشد.';
        }
      }
    }
    reminderStatus.textContent = message;
    reminderButton.textContent = 'خاموش کردن یادآور';
    reminderTest.hidden = false;
  }).catch(() => {
    reminderStatus.textContent = 'همگام‌سازی یادآورها انجام نشد. اتصال را بررسی کن.';
    throw new Error('Reminder sync failed');
  });
  return reminderSync;
}

if (typeof ensureTeamPushSynced === 'function') {
  setTimeout(() => { ensureTeamPushSynced().catch(() => {}); }, 500);
}
if (!androidReminders && reminderStatus && typeof isIosBrowser === 'function' && isIosBrowser()) {
  reminderStatus.textContent = 'برای دریافت اعلان در آیفون، چیکا را با دکمه Share ← Add to Home Screen به صفحه اصلی اضافه کن و از آیکون صفحه اصلی باز کن.';
}
if (androidReminders && REMINDER_SERVICE_URL) {
  reminderStatus.textContent = '';
  reminderButton.hidden = false;
  if (localStorage.getItem(reminderKey)) {
    reminderButton.textContent = 'خاموش کردن یادآور';
    syncAndroidReminders().catch(() => {});
  }
  reminderTest.onclick = async () => {
    reminderTest.disabled = true;
    try {
      localStorage.setItem(reminderTestKey, String(Date.now() + reminderLeadMs + 60_000));
      await syncAndroidReminders();
    } catch {
      localStorage.removeItem(reminderTestKey);
    } finally {
      reminderTest.disabled = false;
    }
  };
  reminderButton.onclick = async () => {
    reminderButton.disabled = true;
    try {
      const token = localStorage.getItem(reminderKey);
      if (!token && await Notification.requestPermission() !== 'granted') {
        reminderStatus.textContent = 'برای دریافت یادآور، اجازهٔ اعلان را فعال کن.';
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      if (token) {
        await reminderSync.catch(() => {});
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) await subscription.unsubscribe();
        localStorage.removeItem(reminderKey);
        localStorage.removeItem(reminderTestKey);
        reminderTest.hidden = true;
        reminderButton.textContent = 'فعال کردن اعلان یادآورها';
        reminderStatus.textContent = 'یادآورها خاموش شدند.';
        await reminderRequest('/schedule', {method:'DELETE', headers:{Authorization:'Bearer ' + token}});
      } else {
        await ensurePushSubscription(registration);
        localStorage.setItem(reminderKey, crypto.randomUUID() + crypto.randomUUID());
        if (typeof syncTeamPush === 'function') syncTeamPush({requestPermission: false}).catch(() => {});
        await syncAndroidReminders();
      }
    } catch {
      reminderStatus.textContent = 'ارتباط با سرویس یادآور برقرار نشد.';
    } finally {
      reminderButton.disabled = false;
    }
  };
  const sync = () => { syncAndroidReminders().catch(() => {}); };
  window.addEventListener('online', sync);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  window.addEventListener('storage', event => { if (event.key === KEY) sync(); });
}
render();
