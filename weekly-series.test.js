const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync('core.js', 'utf8');
const TUE = '2026-12-08', THU = '2026-12-10';
const common = {title:'پیگیری', note:'پیگیری', c:4, p:1, s:1, time:'16:30',
  rep:'هر هفته', date:TUE, done:false, meta:{domain:'work', project:'team'}};
const project = {id:'team', name:'تیم', parentId:null, color:'#ffb3ba'};

function start(tasks) {
  const original = JSON.stringify({tasks, projects:[project]});
  let stored = original, writes = 0;
  const context = vm.createContext({localStorage:{
    getItem: key => key === 'karnama.v1' ? stored : null,
    setItem: (key, value) => { assert.equal(key, 'karnama.v1'); stored = value; writes++; },
  }});
  const run = code => vm.runInContext(code, context);
  run(source);
  return {run, tasks:() => JSON.parse(run('JSON.stringify(S.tasks)')),
    snapshot:() => ({stored, original, writes})};
}

test('opening storage keeps independent series IDs, start dates, intervals and histories', () => {
  const tasks = [
    {...common, id:100, doneOn:{[TUE]:1}},
    {...common, id:200, date:THU, skippedOn:{'2026-12-17':1}},
    {...common, id:300, date:'2026-12-15'},
    {...common, id:400, rep:'هر چند ساعت', every:3, doneOn:{[TUE+'@16:30']:1}},
    {...common, id:500, rep:'هر چند ساعت', every:6, skippedOn:{[TUE+'@22:30']:1}},
  ];
  const app = start(tasks);
  assert.deepEqual(app.tasks(), tasks);
  const {stored, original, writes} = app.snapshot();
  assert.equal(writes, 0);
  assert.equal(stored, original);
  assert.equal(app.run("instOn('2026-12-15').filter(t=>t.rep==='هر هفته').map(t=>t.id).join(',')"), '100,300');
  assert.equal(app.run("instOn('2026-12-17').find(t=>t.id===200).done"), true);
  assert.equal(app.run("duplicateOf({...S.tasks[0],id:600}).id"), 100);
});

test('older per-task completion is normalized without inferring links between records', () => {
  const old = {...common, id:10, done:true, time:'9:00',
    doneOn:{'2026-12-01':1}, skippedOn:{'2026-12-22':1}};
  const other = {...common, id:11, date:'2026-12-15', time:'09:00', doneOn:{}};
  const oneOff = {...common, id:12, rep:null, done:true};
  const app = start([old,other,oneOff]);
  assert.deepEqual(app.tasks(), [
    {...old,time:'09:00',done:false,doneOn:{'2026-12-01':1,[TUE]:1}},
    other,
    oneOff,
  ]);
  assert.equal(app.snapshot().writes, 0);
});
