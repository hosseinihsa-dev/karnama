const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('views.js', 'utf8');
const clock = source.slice(source.indexOf('function advisorCountdownTarget('), source.indexOf('function advisorHome('));
const context = vm.createContext({localStorage:{getItem:()=>null}, taskContext:task=>task.context});
vm.runInContext(fs.readFileSync('core.js','utf8')+'\n'+clock, context);
const evaluate = expression => vm.runInContext(expression, context);

assert.equal(evaluate("advisorCountdownTarget({date:'2026-11-23'})"), null);
assert.equal(evaluate("advisorCountdownTarget({date:'2026-02-30',time:'16:00'})"), null);
assert.equal(evaluate("advisorCountdownTarget({date:'2026-11-23',time:'16:00'}).at"), +new Date(2026,10,23,16));
assert.equal(evaluate("advisorCountdownTarget({date:'2026-11-23',time:'4:00'}).at"), +new Date(2026,10,23,4));
assert.equal(evaluate("advisorCountdownTarget({date:'2026-11-23',time:'۴:۰۰'}).at"), +new Date(2026,10,23,4));
assert.equal(evaluate("advisorCountdownTarget({date:'2026-11-23',time:'24:00'})"), null);
assert.equal(evaluate("advisorCountdownTarget({date:'2026-11-23',time:'16:00',context:{deadline:{value:'2026-11-24'}}}).at"), +new Date(2026,10,25));
assert.equal(evaluate('advisorCountdownText(3661000,true,0)'), '۰۱:۰۱:۰۱');
assert.equal(evaluate('advisorCountdownText(90001000,true,0)'), '۱ روز · ۰۱:۰۰:۰۱');
assert.equal(evaluate('advisorCountdownText(1000,true,1000)'), 'مهلت گذشته');
assert.equal(evaluate('advisorCountdownText(1000,false,1001)'), 'زمان انجام رسیده');
assert.equal(evaluate("classify('جلسه انبارداری ساعت ۴').time"), '16:00');
assert.equal(evaluate("classify('جلسه انبارداری ساعت ۴ صبح').time"), '04:00');
assert.equal(evaluate("classify('جلسه انبارداری ساعت 04:00').time"), '04:00');
assert.equal(evaluate("mergeSeries([{note:'جلسه انبارداری ساعت ۴',time:'04:00'}])[0].time"), '04:00');
assert.equal(evaluate(`(() => {
  const [task]=mergeSeries([{note:'جلسه انبارداری ساعت ۴',date:'2026-11-23',time:'4:00'}]);
  const target=advisorCountdownTarget(task);
  return advisorCountdownText(target.at,target.deadline,+new Date(2026,10,23,15,45));
})()`), '۰۰:۱۵:۰۰');

const decisionContext=vm.createContext({localStorage:{getItem:()=>null}});
const projectScripts=['core.js','memory.js','behavior.js','graph.js','decision.js'];
const advisor=source.slice(source.indexOf('function advisorCountdownTarget('),source.indexOf('function tasksView('));
vm.runInContext(projectScripts.map(file=>fs.readFileSync(file,'utf8')).join('\n')+'\n'+advisor,decisionContext);
vm.runInContext(`
  S.space='work';
  const today='2026-11-23';
  const meeting={id:50,title:'جلسهٔ انبارداری',c:4,p:1,s:1,date:today,time:'16:00',done:false};
  S.tasks=[meeting,{...meeting,id:51,title:'کار منزل',meta:{domain:'home'},time:'15:50'},
    {...meeting,id:52,title:'جلسهٔ بعدی',time:'17:00'}];
`,decisionContext);
const check = expression => vm.runInContext(expression,decisionContext);
assert.equal(check("chooseNextTask(tasksInSpace(),today,945)"),null);
assert.equal(check("advisorUpcomingTask(today,945).id"),50);
const upcomingCard = check("advisorWaitingCard(today,945)");
assert.match(upcomingCard,/جلسهٔ انبارداری.*data-upcoming="true"/);
assert.match(upcomingCard,/data-act="edit" data-id="50"/);
assert.match(upcomingCard,/data-act="decisionDone" data-id="50" data-key="50@2026-11-23"/);
assert.doesNotMatch(upcomingCard,/دیدن کارهای ثبت‌شده/);
assert.equal(check("advisorUpcomingTask(today,960).id"),52);
assert.equal(check("chooseNextTask(tasksInSpace(),today,960).task.id"),50);
assert.equal(check("advisorTimePassed(meeting,+new Date(2026,10,23,16,0,1))"),true);
assert.equal(check("advisorTimePassed(meeting,+new Date(2026,10,23,16,0,0))"),false);
assert.equal(check("advisorTimePassed(meeting,+new Date(2026,10,23,15,59,59))"),false);
assert.equal(check(`
  [null, '', undefined].every(time=>{
    const task={...meeting,time};
    return !advisorTimePassed(task,+new Date(2026,10,23,23,59,59,999))
      && advisorTimePassed(task,+new Date(2026,10,24));
  })
`),true);
assert.equal(check("chooseNextTask(tasksInSpace(),today,961,task=>!advisorTimePassed(task,+new Date(2026,10,23,16,1)))"),null);
assert.equal(check(`
  S.tasks.push({...meeting,id:53,date:addDays(today,2)}, {...meeting,id:54,done:true});
  advisorFollowingTasks(today,instOn(today,tasksInSpace()),[],meeting).map(task=>task.id).join(',')
`), '52,53');
assert.equal(check("advisorFollowingTasks(today,instOn(today,tasksInSpace()),[],null,new Set([decisionKey(meeting)])).map(task=>task.id).join(',')"),'52,53');

check("S.projects=[{id:'site',name:'سایت اولترافل',color:PROJECT_COLORS[0]}]; meeting.meta={domain:'work',project:'site'}");
const upcomingMarkup = check("advisorWaitingCard(today,945)");
assert.match(upcomingMarkup, /project-chip.*سایت اولترافل/);
assert.ok(upcomingMarkup.includes(check('PROJECT_COLORS[0]')));
assert.doesNotMatch(upcomingMarkup, />محل کار</);

assert.equal(check(`
  advisorLateTasks([
    {id:1,title:'کار ۲۲',c:4,p:1,s:2,date:today,time:'22:00',done:false},
    {id:2,title:'کار ۱۵',c:4,p:1,s:1,date:today,time:'15:00',done:false},
    {id:3,title:'کار ۱۹:۳۰',c:4,p:1,s:2,date:today,time:'19:30',done:false},
    {id:4,title:'کار ۱۷',c:4,p:1,s:1,date:today,time:'17:00',done:false}
  ], +new Date(2026,10,23,22,15)).map(task=>task.time).join(',')
`), '15:00,17:00,19:30,22:00');

const followingHtml = check(`
  taskCard = (t) => '<div>' + t.title + '</div>';
  advisorFollowingList(today, [], [], null, new Set());
`);
const futureDate = check("addDays(today, 2)");
const expectedHeading = check(`fa(WD[wdIndex('${futureDate}')]+' '+jdate('${futureDate}'))`);
assert.ok(followingHtml.includes('<h3>' + expectedHeading + '</h3>'));
