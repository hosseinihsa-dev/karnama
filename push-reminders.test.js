const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');

test('Android schedule contains future task times without task text', () => {
  const now = new Date(2026, 10, 23, 15, 45);
  const tasks = [{title:'Private',time:'16:00'}];
  const context = vm.createContext({
    navigator:{userAgent:'Android', serviceWorker:{}},
    window:{PushManager:{}, Notification:{}, addEventListener() {}},
    document:{getElementById:()=>({}), addEventListener() {}},
    localStorage:{getItem:()=>null},
    TODAY:()=> '2026-11-23', addDays:(_, offset)=>offset,
    fromIso:()=>new Date(now),
    spaceInstancesOn:offset=>offset ? [] : [
      ...tasks, {time:'4:00'}, {time:'16:00',done:true},
      {time:'17:00',blocked:true},
    ],
    graphReadiness:task=>({blocked:task.blocked}),
  });
  const source = fs.readFileSync('views.js','utf8').split('/* Android background reminders */')[1];
  vm.runInContext(source.replace(/\nrender\(\);\s*$/, ''), context);
  const dueTimes = () => Array.from(context.reminderTasks(+now).keys());
  assert.deepEqual(dueTimes(), [+now + 15 * 60_000]);
  tasks[0].time='16:30';
  assert.deepEqual(dueTimes(), [+now + 45 * 60_000]);
  tasks[0].done=true;
  assert.deepEqual(dueTimes(), []);
  tasks.length=0;
  assert.deepEqual(dueTimes(), []);
});

test('the service worker can display the reminder without an open page', async () => {
  const handlers = {};
  let notification, completion, receipt;
  const due = Date.now()+899_000;
  const titles = {[due]:['جلسه انبارداری']};
  const context = vm.createContext({
    URL, Intl, Date, Response,
    caches:{open:async()=>({
      match:async()=>Response.json(titles),
      put:async (_, response)=>{ receipt = await response.json(); },
    })},
    self:{
      addEventListener:(name,fn)=>{ handlers[name]=fn; },
      registration:{
        scope:'https://example.com/karnama/',
        showNotification:async (...args)=>{ notification=args; },
      },
    },
  });
  vm.runInContext(fs.readFileSync('sw.js','utf8'), context);
  handlers.push({data:{json:()=>({due,minutes:15})},waitUntil:work=>{ completion=work; }});
  await completion;
  assert.equal(notification[0], 'جلسه انبارداری');
  assert.match(notification[1].body, /۱۵ دقیقه/);
  assert.equal(notification[1].data.page, 'https://example.com/karnama/index.html');
  assert.equal(receipt.displayed, true);
  delete titles[due];
  notification=undefined;
  await context.showReminder({data:{json:()=>({due,minutes:5})}});
  assert.equal(notification, undefined);
  const testDue=due+60_000;
  titles[testDue]=['آزمون یادآور chika'];
  await context.showReminder({data:{json:()=>({due:testDue,minutes:15})}});
  assert.equal(notification[0],titles[testDue][0]);
});

test('sw.js activate keeps PUSH_CACHE (karnama-push-meta) intact across version upgrades', async () => {
  const handlers = {};
  const deleted = [];
  const context = vm.createContext({
    URL, Intl, Date, Response,
    caches: {
      keys: async () => ['karnama-v143', 'karnama-push-meta', 'karnama-v144'],
      delete: async key => { deleted.push(key); },
    },
    self: {
      addEventListener: (name, fn) => { handlers[name] = fn; },
      clients: { claim: async () => {} },
    },
  });
  vm.runInContext(fs.readFileSync('sw.js', 'utf8'), context);
  let waitPromise;
  handlers.activate({ waitUntil: p => { waitPromise = p; } });
  await waitPromise;
  assert.deepEqual(deleted, ['karnama-v143']);
});
