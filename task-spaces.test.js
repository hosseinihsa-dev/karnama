const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const storage = {};
const context = vm.createContext({
  console, Date, Intl, crypto: require('node:crypto').webcrypto,
  localStorage: {
    getItem: key => storage[key] ?? null,
    setItem: (key, value) => { storage[key] = value; },
  },
});
const read = file => fs.readFileSync(file, 'utf8');
const taskViews = read('views.js').split('/* ================= render ================= */')[0];
vm.runInContext(read('core.js') + '\n' + read('graph.js') + '\n' + taskViews, context);
vm.runInContext(`
  const date = TODAY();
  const task = {title:'پیگیری', c:4, s:1, p:1, date, done:false};
  S.tasks = [
    {...task, id:10},
    {...task, id:11, meta:{domain:'home'}},
    {...task, id:12, c:12, title:'کار شخصی'},
  ];
  const STUDY = [];
  const ids = tasks => tasks.map(task => task.id).join(',');
`, context);
const evaluate = code => vm.runInContext(code, context);

assert.equal(evaluate('S.space'), 'work');
assert.equal(evaluate("S.space='home'; ids(spaceInstancesOn(date))"), '11,12');
assert.equal(evaluate('ids(advisorTaskPool(date))'), '11,12');
assert.equal(evaluate("S.space='work'; ids(spaceInstancesOn(date))"), '10');
assert.equal(evaluate('ids(advisorTaskPool(date))'), '10');
assert.equal(evaluate("duplicateOf({...task, id:20, meta:{domain:'work'}}).id"), 10);
assert.equal(evaluate("duplicateOf({...task, id:20, meta:{domain:'home'}}).id"), 11);
assert.equal(evaluate("mergeSeries(S.tasks.slice(0,2).map(task=>({...task,rep:'هر روز'}))).length"), 2);
assert.equal(evaluate('S.tasks.length'), 3);

assert.equal(evaluate(`importTaskGraph({
  format:'karnama.task-graph', source:'spaces',
  tasks:[{sourceId:'new', title:'کار شخصی', domain:'work', state:'ready', date, prerequisiteSourceIds:[]}]
}).added`), 1);
assert.equal(evaluate("S.space='home'; ids(tasksInSpace())"), '11,12');
assert.equal(evaluate("S.space='work'; tasksInSpace().length"), 2);

assert.equal(evaluate(`
  S.tasks[0].meta={domain:'work',project:'اولترافل'};
  S.projects=restoreProjects(['اولترافل','خالی'],S.tasks);
  const root=workProjects().find(item=>item.name==='اولترافل');
  const child=createWorkProject('سایت اولترافل',root.id);
  const same=createWorkProject('سایت اولترافل',root.id);
  save();
  S.tasks=load();
  [
    taskProject(S.tasks[0])===root.id,
    workProjects().length,
    workProjects(root.id)[0].color===child.color && child.color!==root.color,
    child.id===same.id,
    PROJECT_COLORS.includes(restoreProjects([{...child,color:'invalid'}],[])[0].color),
    new Set(PROJECT_COLORS).size
  ].join(',')
`), 'true,2,true,true,true,40');

const projectChip = evaluate("catChip({...S.tasks[0],meta:{domain:'work',project:child.id}})");
assert.match(projectChip, /سایت اولترافل/);
assert.ok(projectChip.includes(evaluate('child.color')));
assert.doesNotMatch(projectChip, /محل کار/);
assert.match(evaluate("catChip({...S.tasks[0],meta:{domain:'work'}})"), /بدون پروژه/);
assert.equal(evaluate("catChip({...task,meta:{domain:'home',project:child.id}})===domainChip({...task,meta:{domain:'home'}})"), true);

assert.equal(evaluate("projectMention('فردا ساعت ۴ توی پروژهٔ سایت اولترافل لی‌اوت را طراحی کن')"), evaluate('child.id'));
assert.equal(evaluate("projectMention('ذیل اولترافل طراحی کن')"), evaluate('root.id'));
assert.equal(evaluate("projectMention('برای پروژه اولترافل / سایت اولترافل اصلاحش کن')"), evaluate('child.id'));
assert.equal(evaluate("projectMention('سایت اولترافل را بررسی کن')"), '');
assert.equal(evaluate("projectMention('برای پروژه اولترافل و برای پروژه خالی هماهنگ کن')"), '');
assert.equal(evaluate("projectMention('در پروژه اولترافلستان کار کن')"), '');
assert.equal(evaluate("projectMention('توی سایت اولترافل کار کن',[...S.projects,{...child,id:'duplicate'}])"), '');
