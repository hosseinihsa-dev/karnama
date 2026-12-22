const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');

function createHarness({ fetchImpl, locationObj, storageOverride } = {}) {
  const storage = {};
  let renderCount = 0;
  let lastToast = null;
  const localStorage = storageOverride || {
    getItem: key => (Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : null),
    setItem: (key, value) => { storage[key] = String(value); },
    removeItem: key => { delete storage[key]; },
  };
  const context = vm.createContext({
    console,
    Date,
    Intl,
    URL,
    Promise,
    Uint8Array,
    crypto: require('node:crypto').webcrypto,
    localStorage,
    location: locationObj || { protocol: 'https:' },
    fetch: fetchImpl || (async () => { throw new Error('Network disabled'); }),
    render: () => { renderCount++; },
    toast: msg => { lastToast = msg; },
    atob: s => Buffer.from(s, 'base64').toString('binary'),
  });
  vm.runInContext(fs.readFileSync('core.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('team.js', 'utf8'), context);
  return {
    context,
    storage,
    getRenderCount: () => renderCount,
    getLastToast: () => lastToast,
    eval: code => vm.runInContext(code, context),
  };
}

test('delegatedInboxTasks converts TEAM.inbox items into valid Karnama work tasks', () => {
  const h = createHarness();
  const today = h.eval('TODAY()');
  h.eval(`
    TEAM.inbox = [
      {
        id: '123',
        teamId: 't1',
        teamName: 'فنی',
        fromUserId: 'u1',
        fromName: 'عباسی',
        toUserId: 'u2',
        toName: 'سارا',
        title: 'ارسال گزارش سه‌ماهه',
        note: 'با جزئیات فروش',
        date: '${today}',
        time: '19:30',
        slot: null,
        priority: 1,
        status: 'pending'
      },
      {
        id: '124',
        teamId: 't1',
        teamName: 'فنی',
        fromUserId: 'u1',
        fromName: 'عباسی',
        toUserId: 'u2',
        toName: 'سارا',
        title: 'مرور کد',
        note: '',
        date: '${today}',
        time: null,
        slot: 0,
        priority: 2,
        status: 'done'
      },
      {
        id: '125',
        teamId: 't1',
        teamName: 'فنی',
        fromUserId: 'u1',
        fromName: 'عباسی',
        toUserId: 'u2',
        toName: 'سارا',
        title: 'آرشیو مستندات',
        note: '',
        date: '${today}',
        time: null,
        slot: 2,
        priority: 3,
        status: 'pending'
      }
    ];
  `);

  const tasks = JSON.parse(h.eval('JSON.stringify(delegatedInboxTasks())'));
  assert.equal(tasks.length, 3);
  assert.deepEqual(tasks[0], {
    id: 'del-123',
    title: 'ارسال گزارش سه‌ماهه',
    note: 'با جزئیات فروش',
    c: 4,
    p: 0,
    s: 2,
    date: today,
    time: '19:30',
    done: false,
    rep: null,
    meta: {
      domain: 'work',
      delegated: tasks[0].meta.delegated,
    },
  });
  assert.equal(tasks[0].meta.delegated.fromName, 'عباسی');
  assert.equal(tasks[1].id, 'del-124');
  assert.equal(tasks[1].s, 0);
  assert.equal(tasks[1].p, 1);
  assert.equal(tasks[1].done, true);
  assert.equal(tasks[1].meta.domain, 'work');
  assert.equal(tasks[2].id, 'del-125');
  assert.equal(tasks[2].p, 2);
});

test('tasksInSpace merges delegated inbox tasks in work space and excludes them in home space', () => {
  const h = createHarness();
  const today = h.eval('TODAY()');
  h.eval(`
    S.tasks = [
      { id: 10, title: 'کار شخصی کاری', c: 4, p: 1, s: 1, date: '${today}', done: false },
      { id: 11, title: 'خرید خانه', c: 3, p: 1, s: 1, date: '${today}', done: false, meta: { domain: 'home' } }
    ];
    TEAM.inbox = [
      {
        id: '55',
        teamId: 't1',
        teamName: 'AI',
        fromUserId: 'u1',
        fromName: 'عباسی',
        toUserId: 'u2',
        toName: 'رضا',
        title: 'تست مدل',
        note: '',
        date: '${today}',
        time: null,
        slot: 1,
        priority: 1,
        status: 'pending'
      }
    ];
  `);

  h.eval("S.space = 'work'");
  const workIds = JSON.parse(h.eval('JSON.stringify(tasksInSpace().map(t => t.id))'));
  assert.deepEqual(workIds, [10, 'del-55']);

  h.eval("S.space = 'home'");
  const homeIds = JSON.parse(h.eval('JSON.stringify(tasksInSpace().map(t => t.id))'));
  assert.deepEqual(homeIds, [11]);

  assert.equal(h.eval("byId('del-55')?.title"), 'تست مدل');
});

test('catChip and taskChips render team badge and sender attribution for delegated tasks', () => {
  const h = createHarness();
  const today = h.eval('TODAY()');
  h.eval(`
    TEAM.inbox = [{
      id: '77',
      teamId: 't1',
      teamName: 'AI',
      fromUserId: 'u1',
      fromName: 'عباسی',
      toUserId: 'u2',
      toName: 'رضا',
      title: 'گزارش',
      note: '',
      date: '${today}',
      time: '10:00',
      slot: 0,
      priority: 1,
      status: 'pending'
    }];
  `);

  const chips = h.eval("taskChips(byId('del-77'))");
  assert.match(chips, /AI/);
  assert.doesNotMatch(chips, /بدون پروژه/);
  assert.match(chips, /از طرف عباسی/);
});

test('toggle routes del-* ids to toggleDelegatedDone without mutating S.tasks', async () => {
  const requests = [];
  const h = createHarness({
    fetchImpl: async (url, opts) => {
      requests.push({ url, opts });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          delegation: {
            id: '123',
            teamId: 't1',
            teamName: 'فنی',
            fromUserId: 'u1',
            fromName: 'عباسی',
            toUserId: 'u2',
            toName: 'رضا',
            title: 'گزارش',
            note: '',
            date: '2026-12-12',
            time: null,
            slot: 1,
            priority: 1,
            status: 'done',
            completedAt: '2026-12-12T10:00:00Z',
          },
        }),
      };
    },
  });

  h.eval(`
    S.tasks = [{ id: 1, title: 'کار محلی', c: 4, p: 1, s: 1, date: TODAY(), done: false }];
    TEAM.token = 'tok-1';
    TEAM.inbox = [{
      id: '123', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'عباسی',
      toUserId: 'u2', toName: 'رضا', title: 'گزارش', note: '', date: TODAY(),
      time: null, slot: 1, priority: 1, status: 'pending'
    }];
  `);

  let routedId = null;
  h.context.toggleDelegatedDone = async id => {
    routedId = id;
  };
  h.eval("toggle('del-123', TODAY())");
  assert.equal(routedId, '123');
  assert.equal(h.eval('S.tasks.length'), 1);
  assert.equal(h.eval('S.tasks[0].done'), false);

  // Also test the real toggleDelegatedDone implementation
  const h2 = createHarness({
    fetchImpl: async (url, opts) => {
      requests.push({ url, opts });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          delegation: {
            id: '123',
            teamId: 't1',
            teamName: 'فنی',
            fromUserId: 'u1',
            fromName: 'عباسی',
            toUserId: 'u2',
            toName: 'رضا',
            title: 'گزارش',
            note: '',
            date: '2026-12-12',
            time: null,
            slot: 1,
            priority: 1,
            status: 'done',
            completedAt: '2026-12-12T10:00:00Z',
          },
        }),
      };
    },
  });
  h2.eval(`
    TEAM.token = 'tok-1';
    TEAM.inbox = [{
      id: '123', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'عباسی',
      toUserId: 'u2', toName: 'رضا', title: 'گزارش', note: '', date: TODAY(),
      time: null, slot: 1, priority: 1, status: 'pending'
    }];
  `);
  const res = await h2.context.toggleDelegatedDone('123');
  assert.equal(res.status, 'done');
  assert.equal(h2.eval("TEAM.inbox[0].status"), 'done');
  assert.match(requests.at(-1).url, /\/team\/delegations\/123$/);
  assert.equal(requests.at(-1).opts.method, 'PATCH');
  assert.deepEqual(JSON.parse(requests.at(-1).opts.body), { status: 'done' });
});

test('createDelegation rejects when offline without adding a fake local personal task', async () => {
  const h = createHarness({
    fetchImpl: async () => { throw new TypeError('Failed to fetch'); },
  });
  h.eval(`
    S.tasks = [];
    TEAM.token = 'tok-1';
  `);

  await assert.rejects(
    () => h.context.createDelegation({
      teamId: 't1',
      toUserId: 'u2',
      title: 'ارسال فایل',
      note: '',
      date: h.eval('TODAY()'),
      time: '14:00',
      slot: 1,
      priority: 1,
    }),
    /Failed to fetch/
  );
  assert.equal(h.eval('S.tasks.length'), 0);
  assert.equal(h.eval('TEAM.outbox.length'), 0);
});

test('teamAuth, teamCreate, teamJoin, syncTeamData, reschedule, update, delete, and file:// + storage guards work', async () => {
  const calls = [];
  const h = createHarness({
    fetchImpl: async (url, opts) => {
      calls.push({ url, method: opts?.method || 'GET', body: opts?.body ? JSON.parse(opts.body) : null });
      if (url.endsWith('/team/auth')) {
        return {
          ok: true, status: 201,
          json: async () => ({
            user: { id: 'u1', displayName: 'علی' },
            token: 'tok-abc',
            recoveryCode: 'KRN-1234-ABCD',
          }),
        };
      }
      if (url.endsWith('/team/teams')) {
        return {
          ok: true, status: 201,
          json: async () => ({ team: { id: 't1', name: 'محصول', inviteCode: 'INV12345', createdBy: 'u1' } }),
        };
      }
      if (url.endsWith('/team/join')) {
        return {
          ok: true, status: 200,
          json: async () => ({ team: { id: 't2', name: 'فنی', inviteCode: 'JOIN9999', createdBy: 'u9' } }),
        };
      }
      if (url.endsWith('/team/me')) {
        return {
          ok: true, status: 200,
          json: async () => ({
            user: { id: 'u1', displayName: 'علی' },
            teams: [{ id: 't1', name: 'محصول', inviteCode: 'INV12345', members: [] }],
            teammates: [{ userId: 'u2', displayName: 'مریم', teamId: 't1', teamName: 'محصول' }],
          }),
        };
      }
      if (url.endsWith('/team/delegations') && (opts?.method || 'GET') === 'GET') {
        return {
          ok: true, status: 200,
          json: async () => ({
            inbox: [{ id: 'd1', teamId: 't1', teamName: 'محصول', fromUserId: 'u2', fromName: 'مریم', toUserId: 'u1', toName: 'علی', title: 'بررسی', date: '2026-12-12', status: 'pending' }],
            outbox: [{ id: 'd2', teamId: 't1', teamName: 'محصول', fromUserId: 'u1', fromName: 'علی', toUserId: 'u2', toName: 'مریم', title: 'طراحی', date: '2026-12-13', status: 'pending' }],
          }),
        };
      }
      if (url.endsWith('/team/delegations/d1') && opts?.method === 'PATCH') {
        return {
          ok: true, status: 200,
          json: async () => ({
            delegation: {
              id: 'd1', teamId: 't1', teamName: 'محصول', fromUserId: 'u2', fromName: 'مریم',
              toUserId: 'u1', toName: 'علی', title: 'بررسی', date: '2026-12-12', status: 'pending',
              rescheduleDate: opts ? JSON.parse(opts.body).rescheduleDate : null,
              rescheduleTime: opts ? JSON.parse(opts.body).rescheduleTime : null,
              rescheduleNote: opts ? JSON.parse(opts.body).rescheduleNote : null,
            },
          }),
        };
      }
      if (url.endsWith('/team/delegations/d2') && opts?.method === 'PATCH') {
        return {
          ok: true, status: 200,
          json: async () => ({
            delegation: {
              id: 'd2', teamId: 't1', teamName: 'محصول', fromUserId: 'u1', fromName: 'علی',
              toUserId: 'u2', toName: 'مریم', title: 'طراحی نهایی', date: '2026-12-14', status: 'pending',
            },
          }),
        };
      }
      if (url.endsWith('/team/delegations/d2') && opts?.method === 'DELETE') {
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      throw new Error('Unexpected fetch: ' + url);
    },
  });

  await h.context.teamAuth('علی');
  assert.equal(h.eval('TEAM.token'), 'tok-abc');
  assert.equal(h.eval('TEAM.recoveryCode'), 'KRN-1234-ABCD');

  await h.context.teamCreate('محصول');
  await h.context.teamJoin('JOIN9999');
  assert.equal(h.eval('TEAM.teams.length'), 2);

  await h.context.syncTeamData();
  assert.equal(h.eval('TEAM.teammates[0].displayName'), 'مریم');
  assert.equal(h.eval('TEAM.inbox[0].id'), 'd1');
  assert.equal(h.eval('TEAM.outbox[0].id'), 'd2');

  await h.context.proposeDelegatedReschedule('d1', { date: '2026-12-15', time: '11:00', note: 'فردا بهتره' });
  assert.equal(h.eval('TEAM.inbox[0].rescheduleDate'), '2026-12-15');

  await h.context.updateDelegation('d2', { title: 'طراحی نهایی', date: '2026-12-14' });
  assert.equal(h.eval('TEAM.outbox[0].title'), 'طراحی نهایی');

  await h.context.deleteDelegation('d2');
  assert.equal(h.eval('TEAM.outbox.length'), 0);

  // Verify file:// protocol never initiates fetch and storage errors do not throw
  let fileFetched = false;
  const hFile = createHarness({
    locationObj: { protocol: 'file:' },
    fetchImpl: async () => { fileFetched = true; return { ok: true, json: async () => ({}) }; },
    storageOverride: {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('QuotaExceededError'); },
    },
  });
  hFile.eval("TEAM.token = 'tok-file'");
  await hFile.context.syncTeamData();
  assert.equal(fileFetched, false);
});

test('sw.js handles delegation push payloads and calls showNotification', async () => {
  const handlers = {};
  const notifications = [];
  const context = vm.createContext({
    URL,
    Intl,
    Date,
    Response,
    caches: {
      open: async () => ({
        match: async () => null,
        put: async () => {},
      }),
    },
    self: {
      addEventListener: (name, fn) => { handlers[name] = fn; },
      registration: {
        scope: 'https://example.com/karnama/',
        showNotification: async (...args) => { notifications.push(args); },
      },
    },
  });
  vm.runInContext(fs.readFileSync('sw.js', 'utf8'), context);

  let completion;
  handlers.push({
    data: {
      json: () => ({
        type: 'delegation',
        id: 'd-99',
        fromName: 'عباسی',
        title: 'گزارش',
        teamName: 'AI',
      }),
    },
    waitUntil: work => { completion = work; },
  });
  await completion;

  assert.equal(notifications.length, 1);
  assert.equal(notifications[0][0], 'کار جدید از طرف عباسی');
  assert.equal(notifications[0][1].body, 'گزارش · تیم AI');
  assert.equal(notifications[0][1].tag, 'karnama-delegation-d-99');
  assert.equal(notifications[0][1].data.page, 'https://example.com/karnama/index.html');
  assert.equal(notifications[0][1].data.type, 'delegation');
  assert.equal(notifications[0][1].data.id, 'd-99');

  await context.showReminder({
    data: {
      json: () => ({
        type: 'delegation-reschedule',
        id: 'd-99',
        toName: 'سارا',
        title: 'گزارش',
        teamName: 'AI',
      }),
    },
  });
  assert.equal(notifications.length, 2);
  assert.match(notifications[1][0], /سارا/);
  assert.equal(notifications[1][1].body, 'گزارش · تیم AI');

  await context.showReminder({
    data: {
      json: () => ({
        type: 'delegation-done',
        id: 'd-99',
        toName: 'سارا',
        title: 'گزارش',
      }),
    },
  });
  assert.equal(notifications.length, 3);
  assert.match(notifications[2][0], /سارا/);
  assert.equal(notifications[2][1].body, 'گزارش');
});

test('toggleDelegatedDone reverts optimistic status if server PATCH fails', async () => {
  const h = createHarness({
    fetchImpl: async () => { throw new Error('offline'); },
  });
  h.eval(`
    TEAM.token = 'tok-1';
    TEAM.inbox = [{
      id: '123', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'عباسی',
      toUserId: 'u2', toName: 'رضا', title: 'گزارش', note: '', date: TODAY(),
      time: null, slot: 1, priority: 1, status: 'pending'
    }];
  `);

  await assert.rejects(() => h.context.toggleDelegatedDone('123'), /offline/);
  assert.equal(h.eval('TEAM.inbox[0].status'), 'pending');
});

test('syncTeamPush subscribes via /key and registers subscription on /team/push', async () => {
  const calls = [];
  const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } };
  const context = vm.createContext({
    console,
    Date,
    Intl,
    URL,
    Promise,
    Uint8Array,
    crypto: require('node:crypto').webcrypto,
    localStorage: { getItem: () => null, setItem: () => {} },
    location: { protocol: 'https:' },
    Notification: { permission: 'granted' },
    PushManager: function () {},
    navigator: {
      userAgent: 'Android',
      serviceWorker: {
        ready: Promise.resolve({
          pushManager: {
            getSubscription: async () => null,
            subscribe: async () => ({ toJSON: () => sub }),
          },
        }),
      },
    },
    atob: s => Buffer.from(s, 'base64').toString('binary'),
    fetch: async (url, opts) => {
      calls.push({ url, method: opts?.method || 'GET', body: opts?.body ? JSON.parse(opts.body) : null });
      if (url.endsWith('/key')) return { ok: true, status: 200, json: async () => ({ publicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8' }) };
      if (url.endsWith('/team/push')) return { ok: true, status: 200, json: async () => ({ ok: true }) };
      throw new Error('Unexpected URL: ' + url);
    },
  });
  vm.runInContext(fs.readFileSync('core.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('team.js', 'utf8'), context);
  vm.runInContext("TEAM.token = 'tok-push'", context);

  const result = await context.syncTeamPush();
  assert.equal(result.ok, true);
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /\/key$/);
  assert.match(calls[1].url, /\/team\/push$/);
  assert.deepEqual(calls[1].body, { subscription: sub });
});

test('sw.js notificationclick posts team-sync message to open window client', async () => {
  const handlers = {};
  const posted = [];
  let focused = false;
  let closed = false;
  let completion;
  const context = vm.createContext({
    URL,
    Intl,
    Date,
    Response,
    caches: { open: async () => ({ match: async () => null, put: async () => {} }) },
    self: {
      addEventListener: (name, fn) => { handlers[name] = fn; },
      registration: { scope: 'https://example.com/karnama/' },
      clients: {
        matchAll: async () => [{
          url: 'https://example.com/karnama/index.html',
          postMessage: msg => posted.push(msg),
          focus: async () => { focused = true; },
        }],
        openWindow: async () => {},
      },
    },
  });
  vm.runInContext(fs.readFileSync('sw.js', 'utf8'), context);

  handlers.notificationclick({
    notification: {
      data: { page: 'https://example.com/karnama/index.html', type: 'delegation', id: 'd-5' },
      close: () => { closed = true; },
    },
    waitUntil: p => { completion = p; },
  });
  await completion;

  assert.equal(closed, true);
  assert.equal(focused, true);
  assert.deepEqual(JSON.parse(JSON.stringify(posted)), [{ type: 'team-sync', delegationType: 'delegation', id: 'd-5' }]);
});

test('createDelegation and updateDelegation map Karnama priority (0..2) to server priority (1..3)', async () => {
  const sent = [];
  const h = createHarness({
    fetchImpl: async (url, opts) => {
      sent.push({ url, method: opts?.method, body: JSON.parse(opts.body) });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          delegation: {
            id: 'd-map',
            teamId: 't1',
            teamName: 'فنی',
            fromUserId: 'u1',
            fromName: 'علی',
            toUserId: 'u2',
            toName: 'سارا',
            title: 'گزارش',
            note: '',
            date: '2026-12-12',
            time: null,
            slot: 1,
            priority: JSON.parse(opts.body).priority ?? 2,
            status: 'pending',
          },
        }),
      };
    },
  });
  h.eval("TEAM.token = 'tok-1';");

  await h.context.createDelegation({ teamId: 't1', toUserId: 'u2', title: 'فوری', priority: 0 });
  assert.equal(sent[0].body.priority, 1);

  await h.context.createDelegation({ teamId: 't1', toUserId: 'u2', title: 'عادی', priority: 1 });
  assert.equal(sent[1].body.priority, 2);

  await h.context.createDelegation({ teamId: 't1', toUserId: 'u2', title: 'آزاد', priority: 2 });
  assert.equal(sent[2].body.priority, 3);

  await h.context.updateDelegation('d-map', { priority: 0 });
  assert.equal(sent[3].body.priority, 1);

  await h.context.updateDelegation('d-map', { title: 'بدون تغییر اولویت' });
  assert.equal('priority' in sent[4].body, false);
});

test('patch ignores del-* ids without mutating TEAM.inbox, S.tasks, storage, or triggering render', () => {
  let setCalls = 0;
  const h = createHarness({
    storageOverride: {
      getItem: () => null,
      setItem: () => { setCalls++; },
      removeItem: () => {},
    },
  });
  const today = h.eval('TODAY()');
  h.eval(`
    S.tasks = [{ id: 1, title: 'کار محلی', c: 4, p: 1, s: 1, date: '${today}', done: false }];
    TEAM.inbox = [{
      id: '123', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'عباسی',
      toUserId: 'u2', toName: 'رضا', title: 'گزارش', note: '', date: '${today}',
      time: null, slot: 1, priority: 1, status: 'pending'
    }];
  `);
  const rendersBefore = h.getRenderCount();
  const setsBefore = setCalls;

  h.eval("patch('del-123', { title: 'تغییر غیرمجاز', done: true })");

  assert.equal(h.eval("TEAM.inbox[0].title"), 'گزارش');
  assert.equal(h.eval("TEAM.inbox[0].status"), 'pending');
  assert.equal(h.eval("byId('del-123').title"), 'گزارش');
  assert.equal(h.eval('S.tasks.length'), 1);
  assert.equal(setCalls, setsBefore);
  assert.equal(h.getRenderCount(), rendersBefore);
});

test('teamAuth clears stale team data on account switch, syncTeamData coalesces concurrent calls, and delegatedInboxTasks guards malformed items', async () => {
  let meCalls = 0;
  let delCalls = 0;
  let releaseSync;
  const syncGate = new Promise(resolve => { releaseSync = resolve; });

  const h = createHarness({
    fetchImpl: async (url, opts) => {
      const body = opts?.body ? JSON.parse(opts.body) : null;
      if (url.endsWith('/team/auth')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            user: { id: 'u2', displayName: body.recoveryCode ? 'حساب دوم' : body.displayName },
            token: 'tok-u2',
          }),
        };
      }
      if (url.endsWith('/team/me')) {
        meCalls++;
        await syncGate;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            user: { id: 'u2', displayName: 'حساب دوم' },
            teams: [{ id: 't2', name: 'پشتیبانی', inviteCode: 'SUP1', members: [] }],
            teammates: [],
          }),
        };
      }
      if (url.endsWith('/team/delegations')) {
        delCalls++;
        await syncGate;
        return {
          ok: true,
          status: 200,
          json: async () => ({ inbox: [], outbox: [] }),
        };
      }
      throw new Error('Unexpected fetch: ' + url);
    },
  });

  // 1. Account switch clears stale teams/teammates/inbox/outbox/lastSync/recoveryCode
  h.eval(`
    TEAM.user = { id: 'u1', displayName: 'حساب اول' };
    TEAM.token = 'tok-u1';
    TEAM.recoveryCode = 'KRN-OLD1-OLD2';
    TEAM.teams = [{ id: 't1', name: 'قدیمی' }];
    TEAM.teammates = [{ userId: 'u9', displayName: 'قدیمی', teamId: 't1', teamName: 'قدیمی' }];
    TEAM.inbox = [{ id: 'old-in', title: 'قدیمی', date: TODAY() }];
    TEAM.outbox = [{ id: 'old-out', title: 'قدیمی', date: TODAY() }];
    TEAM.lastSync = '2026-12-01T00:00:00Z';
  `);
  await h.context.teamAuth('', 'KRN-NEW1-NEW2');
  assert.equal(h.eval('TEAM.user.id'), 'u2');
  assert.deepEqual(JSON.parse(h.eval('JSON.stringify(TEAM.teams)')), []);
  assert.deepEqual(JSON.parse(h.eval('JSON.stringify(TEAM.teammates)')), []);
  assert.deepEqual(JSON.parse(h.eval('JSON.stringify(TEAM.inbox)')), []);
  assert.deepEqual(JSON.parse(h.eval('JSON.stringify(TEAM.outbox)')), []);
  assert.equal(h.eval('TEAM.lastSync'), null);
  const persisted = JSON.parse(h.storage['karnama.team.v1']);
  assert.deepEqual(persisted.inbox, []);
  assert.deepEqual(persisted.teams, []);

  // 2. Concurrent syncTeamData() calls coalesce to one in-flight request pair
  const p1 = h.context.syncTeamData();
  const p2 = h.context.syncTeamData();
  assert.equal(p1, p2);
  releaseSync();
  await Promise.all([p1, p2]);
  assert.equal(meCalls, 1);
  assert.equal(delCalls, 1);

  // Subsequent sync after completion triggers a fresh pair
  await h.context.syncTeamData();
  assert.equal(meCalls, 2);
  assert.equal(delCalls, 2);

  // 3. delegatedInboxTasks filters malformed entries and clamps slot 0..2
  const today = h.eval('TODAY()');
  h.eval(`
    TEAM.inbox = [
      null,
      { id: null, title: 'بدون شناسه', date: '${today}' },
      { id: 'empty-id', title: '   ', date: '${today}' },
      { id: 'bad-date', title: 'تاریخ نامعتبر', date: 'not-a-date' },
      { id: 'bad-cal', title: 'تاریخ غیرواقعی', date: '2026-02-30' },
      { id: 'clamp-hi', title: 'اسلات بالا', date: '${today}', slot: 9, status: 'pending' },
      { id: 'clamp-lo', title: 'اسلات پایین', date: '${today}', slot: -4, status: 'pending' }
    ];
  `);
  const validTasks = JSON.parse(h.eval('JSON.stringify(delegatedInboxTasks())'));
  assert.equal(validTasks.length, 2);
  assert.equal(validTasks[0].id, 'del-clamp-hi');
  assert.equal(validTasks[0].s, 2);
  assert.equal(validTasks[1].id, 'del-clamp-lo');
  assert.equal(validTasks[1].s, 0);
});

test('decision.js tie-breaker handles string del-* IDs deterministically without NaN', () => {
  const context = vm.createContext({
    console,
    Date,
    Intl,
    localStorage: { getItem: () => null, setItem: () => {} },
  });
  for (const file of ['core.js', 'memory.js', 'behavior.js', 'graph.js', 'decision.js']) {
    vm.runInContext(fs.readFileSync(file, 'utf8'), context);
  }
  const today = vm.runInContext('TODAY()', context);
  const picked = vm.runInContext(`
    const a = { id: 'del-2', title: 'کار دوم', c: 4, p: 1, s: 1, date: '${today}', done: false };
    const b = { id: 'del-1', title: 'کار اول', c: 4, p: 1, s: 1, date: '${today}', done: false };
    chooseNextTask([a, b], '${today}', 600)?.task?.id;
  `, context);
  assert.equal(picked, 'del-1');
});

test('fetchInvitePreview normalizes code, skips Authorization, handles 404 and file:// guard', async () => {
  const calls = [];
  const h = createHarness({
    fetchImpl: async (url, opts) => {
      calls.push({ url, headers: opts?.headers || {} });
      if (url.endsWith('/team/invite/INV-123')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ inviteCode: 'INV-123', teamName: 'هوش مصنوعی', memberCount: 3 }),
        };
      }
      if (url.endsWith('/team/invite/BAD999')) {
        return {
          ok: false,
          status: 404,
          json: async () => ({ error: 'invalid_invite_code' }),
        };
      }
      throw new Error('Unexpected URL: ' + url);
    },
  });
  h.eval("TEAM.token = 'tok-existing';");

  const info = await h.context.fetchInvitePreview(' inv-123 ');
  assert.deepEqual(JSON.parse(JSON.stringify(info)), {
    inviteCode: 'INV-123',
    teamName: 'هوش مصنوعی',
    memberCount: 3,
  });
  assert.match(calls[0].url, /\/team\/invite\/INV-123$/);
  assert.equal('Authorization' in calls[0].headers, false);

  await assert.rejects(() => h.context.fetchInvitePreview('bad999'), err => err.code === 'invalid_invite_code');

  let fileFetched = false;
  const hFile = createHarness({
    locationObj: { protocol: 'file:' },
    fetchImpl: async () => { fileFetched = true; return { ok: true, json: async () => ({}) }; },
  });
  const fileRes = await hFile.context.fetchInvitePreview('INV-123');
  assert.equal(fileRes, null);
  assert.equal(fileFetched, false);
});

test('ensureTeamSync skips fetch when lastSync is within maxAgeMs and syncs when stale or missing', async () => {
  let fetchCount = 0;
  const h = createHarness({
    fetchImpl: async url => {
      fetchCount++;
      if (url.endsWith('/team/me')) {
        return { ok: true, status: 200, json: async () => ({ user: { id: 'u1', displayName: 'سارا' }, teams: [], teammates: [] }) };
      }
      if (url.endsWith('/team/delegations')) {
        return { ok: true, status: 200, json: async () => ({ inbox: [], outbox: [] }) };
      }
      throw new Error('Unexpected URL: ' + url);
    },
  });

  // Logged out -> returns null without fetch
  assert.equal(await h.context.ensureTeamSync(5000), null);
  assert.equal(fetchCount, 0);

  // Fresh lastSync (1s old) -> skips fetch
  h.eval(`TEAM.token = 'tok-1'; TEAM.lastSync = '${new Date(Date.now() - 1000).toISOString()}';`);
  const cached = await h.context.ensureTeamSync(5000);
  assert.equal(cached.token, 'tok-1');
  assert.equal(fetchCount, 0);

  // Stale lastSync (6s old) -> syncs
  h.eval(`TEAM.lastSync = '${new Date(Date.now() - 6000).toISOString()}';`);
  await h.context.ensureTeamSync(5000);
  assert.equal(fetchCount, 2);

  // Missing lastSync -> syncs
  h.eval('TEAM.lastSync = null;');
  await h.context.ensureTeamSync(5000);
  assert.equal(fetchCount, 4);
});

test('sw.js uses karnama-v144 cache and handles team-joined + delegation-in-progress + team-removed push payloads', async () => {
  const handlers = {};
  const notifications = [];
  const posted = [];
  const context = vm.createContext({
    URL,
    Intl,
    Date,
    Response,
    caches: {
      open: async () => ({
        match: async () => null,
        put: async () => {},
      }),
    },
    self: {
      addEventListener: (name, fn) => { handlers[name] = fn; },
      registration: {
        scope: 'https://example.com/karnama/',
        showNotification: async (...args) => { notifications.push(args); },
      },
      clients: {
        matchAll: async () => [{
          url: 'https://example.com/karnama/index.html',
          postMessage: msg => posted.push(msg),
        }],
      },
    },
  });
  vm.runInContext(fs.readFileSync('sw.js', 'utf8'), context);

  assert.equal(vm.runInContext('C', context), 'karnama-v144');
  const files = JSON.parse(vm.runInContext('JSON.stringify(FILES)', context));
  assert.ok(files.some(f => f === './team.js?v=144'));
  assert.equal(files.some(f => f.includes('v=143')), false);

  let completion;
  handlers.push({
    data: {
      json: () => ({
        type: 'team-joined',
        teamId: 't-ai',
        teamName: 'AI',
        memberName: 'عباسی',
      }),
    },
    waitUntil: work => { completion = work; },
  });
  await completion;

  assert.equal(notifications.length, 1);
  assert.equal(notifications[0][0], 'عضو جدید در تیم');
  assert.equal(notifications[0][1].body, 'عباسی به تیم AI پیوست');
  assert.equal(notifications[0][1].data.type, 'team-joined');
  assert.deepEqual(JSON.parse(JSON.stringify(posted)), [
    { type: 'team-sync', delegationType: 'team-joined', id: 't-ai' },
  ]);

  let progressCompletion;
  handlers.push({
    data: {
      json: () => ({
        type: 'delegation-in-progress',
        id: 'del-9',
        toName: 'فاضلی',
        teamName: 'AI',
        title: 'بررسی مدل',
      }),
    },
    waitUntil: work => { progressCompletion = work; },
  });
  await progressCompletion;

  assert.equal(notifications.length, 2);
  assert.equal(notifications[1][0], 'شروع کار توسط فاضلی');
  assert.equal(notifications[1][1].body, 'بررسی مدل · تیم AI');
  assert.equal(notifications[1][1].data.type, 'delegation-in-progress');
  assert.equal(posted.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(posted[1])), {
    type: 'team-sync',
    delegationType: 'delegation-in-progress',
    id: 'del-9',
  });
});

test('teamSetLead, teamCreateProject, teamDeleteProject, and syncTeamData pruning work cleanly', async () => {
  const calls = [];
  let serverProjects = [{ id: 'tp-keep', teamId: 't1', teamName: 'AI', name: 'مدل پایه', color: '#b8d5fa' }];
  const h = createHarness({
    fetchImpl: async (url, opts = {}) => {
      const body = opts.body ? JSON.parse(opts.body) : null;
      calls.push({ url, method: opts.method || 'GET', body });
      if (url.endsWith('/team/teams/t1/members/u2') && opts.method === 'PATCH') {
        return { ok: true, status: 200, json: async () => ({ member: { teamId: 't1', userId: 'u2', isLead: body.isLead } }) };
      }
      if (url.endsWith('/team/teams/t1/projects') && opts.method === 'POST') {
        const proj = { id: 'tp-new', teamId: 't1', teamName: 'AI', name: body.name, color: body.color || '#b8d5fa', createdBy: 'u2', createdAt: '2026-12-13T10:00:00Z' };
        serverProjects.push(proj);
        return { ok: true, status: 201, json: async () => ({ project: proj }) };
      }
      if (url.endsWith('/team/teams/t1/projects/tp-new') && opts.method === 'DELETE') {
        serverProjects = serverProjects.filter(p => p.id !== 'tp-new');
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      if (url.endsWith('/team/me')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            user: { id: 'u1', displayName: 'مدیر' },
            teams: [{
              id: 't1',
              name: 'AI',
              createdBy: 'u1',
              inviteCode: 'AI123',
              members: [
                { userId: 'u1', displayName: 'مدیر', isLead: true },
                { userId: 'u2', displayName: 'عباسی', isLead: false },
              ],
            }],
            teammates: [{ userId: 'u2', displayName: 'عباسی', teamId: 't1', teamName: 'AI' }],
            teamProjects: serverProjects,
          }),
        };
      }
      if (url.endsWith('/team/delegations')) {
        return { ok: true, status: 200, json: async () => ({ inbox: [], outbox: [] }) };
      }
      throw new Error('Unexpected fetch: ' + url);
    },
  });

  const today = h.eval('TODAY()');
  h.eval(`
    TEAM.user = { id: 'u1', displayName: 'مدیر' };
    TEAM.token = 'tok-1';
    TEAM.teams = [{
      id: 't1', name: 'AI', createdBy: 'u1', inviteCode: 'AI123',
      members: [{ userId: 'u1', displayName: 'مدیر', isLead: true }, { userId: 'u2', displayName: 'عباسی', isLead: false }]
    }];
    TEAM.teamProjects = [{ id: 'tp-keep', teamId: 't1', teamName: 'AI', name: 'مدل پایه', color: '#b8d5fa' }];
    TEAM.inbox = [{ id: 'in-1', teamId: 't1', teamName: 'AI', projectId: 'tp-new', projectName: 'نسخه ۲', projectColor: '#ffb3ba', title: 'تست', date: '${today}', status: 'pending' }];
    TEAM.outbox = [{ id: 'out-1', teamId: 't1', teamName: 'AI', projectId: 'tp-new', projectName: 'نسخه ۲', projectColor: '#ffb3ba', title: 'تست', date: '${today}', status: 'pending' }];
    S.tasks = [
      { id: 1, title: 'کار ماندگار', c: 4, p: 1, s: 1, date: '${today}', done: false, meta: { domain: 'work', teamProject: { id: 'tp-keep', teamId: 't1', teamName: 'AI', name: 'مدل پایه', color: '#b8d5fa' } } },
      { id: 2, title: 'کار حذف‌شونده', c: 4, p: 1, s: 1, date: '${today}', done: false, meta: { domain: 'work', teamProject: { id: 'tp-new', teamId: 't1', teamName: 'AI', name: 'نسخه ۲', color: '#ffb3ba' } } },
      { id: 3, title: 'کار منسوخ', c: 4, p: 1, s: 1, date: '${today}', done: false, meta: { domain: 'work', teamProject: { id: 'tp-deleted', teamId: 't1', teamName: 'AI', name: 'قدیمی', color: '#c5e3ad' } } }
    ];
  `);

  const memberRes = await h.context.teamSetLead('t1', 'u2', true);
  assert.equal(memberRes.isLead, true);
  assert.equal(h.eval("TEAM.teams[0].members.find(m => m.userId === 'u2').isLead"), true);

  const created = await h.context.teamCreateProject('t1', 'نسخه ۲', '#ffb3ba');
  assert.equal(created.id, 'tp-new');
  assert.equal(h.eval("TEAM.teamProjects.some(p => p.id === 'tp-new')"), true);

  await h.context.teamDeleteProject('t1', 'tp-new');
  assert.equal(h.eval("TEAM.teamProjects.some(p => p.id === 'tp-new')"), false);
  assert.equal(h.eval('TEAM.inbox[0].projectId'), null);
  assert.equal(h.eval('TEAM.outbox[0].projectId'), null);
  assert.equal(h.eval('S.tasks[1].meta.teamProject'), undefined);
  assert.equal(h.eval('S.tasks[0].meta.teamProject.id'), 'tp-keep');

  // syncTeamData stores TEAM.teamProjects and prunes stale meta.teamProject from S.tasks + saves
  await h.context.syncTeamData();
  assert.equal(h.eval('TEAM.teamProjects.length'), 1);
  assert.equal(h.eval('S.tasks[2].meta.teamProject'), undefined);
  assert.equal(h.eval('S.tasks[0].meta.teamProject.id'), 'tp-keep');
  const savedLocal = JSON.parse(h.storage['karnama.v1']);
  assert.equal(savedLocal.tasks[2].meta.teamProject, undefined);
});

test('createTeamDelegation (includeSelf true/false & solo team), updateDelegationBatch, and deleteDelegationBatch', async () => {
  const sent = [];
  const h = createHarness({
    fetchImpl: async (url, opts = {}) => {
      const body = opts.body ? JSON.parse(opts.body) : null;
      sent.push({ url, method: opts.method || 'GET', body });
      if (url.endsWith('/team/delegations') && opts.method === 'POST') {
        const list = [
          { id: 'd1', batchId: 'b-1', teamId: body.teamId, teamName: 'AI', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u2', toName: 'عباسی', projectId: body.projectId || null, projectName: 'مدل', projectColor: '#b8d5fa', title: body.title, note: body.note, date: body.date, time: body.time, slot: body.slot, priority: body.priority, status: 'pending' },
          { id: 'd2', batchId: 'b-1', teamId: body.teamId, teamName: 'AI', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u3', toName: 'کریمی', projectId: body.projectId || null, projectName: 'مدل', projectColor: '#b8d5fa', title: body.title, note: body.note, date: body.date, time: body.time, slot: body.slot, priority: body.priority, status: 'pending' },
        ];
        return { ok: true, status: 201, json: async () => ({ batchId: 'b-1', delegations: list, delegation: list[0] }) };
      }
      if (url.endsWith('/team/delegations/batch/b-1') && opts.method === 'PATCH') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            batchId: 'b-1',
            delegations: [
              { id: 'd1', batchId: 'b-1', teamId: 't1', teamName: 'AI', toUserId: 'u2', toName: 'عباسی', title: body.title || 'جلسه', date: body.date, time: body.time, slot: body.slot ?? 1, priority: body.priority ?? 2, status: 'pending' },
              { id: 'd2', batchId: 'b-1', teamId: 't1', teamName: 'AI', toUserId: 'u3', toName: 'کریمی', title: body.title || 'جلسه', date: body.date, time: body.time, slot: body.slot ?? 1, priority: body.priority ?? 2, status: 'pending' },
            ],
          }),
        };
      }
      if (url.endsWith('/team/delegations/batch/b-1') && opts.method === 'DELETE') {
        return { ok: true, status: 200, json: async () => ({ ok: true, deleted: 2 }) };
      }
      throw new Error('Unexpected fetch: ' + url);
    },
  });

  const today = h.eval('TODAY()');
  h.eval(`
    S.tasks = [];
    TEAM.user = { id: 'u1', displayName: 'مدیر' };
    TEAM.token = 'tok-1';
    TEAM.teams = [
      { id: 't1', name: 'AI', members: [{ userId: 'u1', displayName: 'مدیر' }, { userId: 'u2', displayName: 'عباسی' }, { userId: 'u3', displayName: 'کریمی' }] },
      { id: 't-solo', name: 'تنها', members: [{ userId: 'u1', displayName: 'مدیر' }] }
    ];
    TEAM.teamProjects = [{ id: 'tp1', teamId: 't1', teamName: 'AI', name: 'مدل', color: '#b8d5fa' }];
  `);

  // 1. includeSelf: false -> delegates without adding local task
  const res1 = await h.context.createTeamDelegation({
    teamId: 't1',
    projectId: 'tp1',
    includeSelf: false,
    title: 'مرور مدل',
    note: 'مرور مدل برای تیم AI',
    date: today,
    time: '10:00',
    slot: 0,
    priority: 1,
  });
  assert.equal(res1.batchId, 'b-1');
  assert.equal(sent[0].body.toTeam, true);
  assert.equal(sent[0].body.projectId, 'tp1');
  assert.equal(h.eval('S.tasks.length'), 0);
  assert.equal(h.eval('TEAM.outbox.length'), 2);

  // 2. includeSelf: true -> delegates AND adds local personal task with meta.teamProject (not meta.project)
  const res2 = await h.context.createTeamDelegation({
    teamId: 't1',
    projectId: 'tp1',
    includeSelf: true,
    title: 'جلسه اسکرام',
    note: 'جلسه با تیم AI',
    date: today,
    time: '11:00',
    slot: 0,
    priority: 0,
  });
  assert.equal(res2.batchId, 'b-1');
  assert.equal(h.eval('S.tasks.length'), 1);
  assert.equal(h.eval('S.tasks[0].title'), 'جلسه اسکرام');
  assert.equal(h.eval('S.tasks[0].meta.domain'), 'work');
  assert.equal(h.eval('S.tasks[0].meta.project'), undefined);
  assert.equal(h.eval('S.tasks[0].meta.teamProject.id'), 'tp1');

  // 3. Solo team: includeSelf: false rejects; includeSelf: true creates local task without server error
  await assert.rejects(
    () => h.context.createTeamDelegation({ teamId: 't-solo', includeSelf: false, title: 'تنها', date: today }),
    /no_other_members/
  );
  const callsBeforeSoloSelf = sent.length;
  const resSolo = await h.context.createTeamDelegation({ teamId: 't-solo', includeSelf: true, title: 'کار شخصی در تیم', date: today });
  assert.equal(sent.length, callsBeforeSoloSelf);
  assert.ok(resSolo.localTask);
  assert.equal(h.eval('S.tasks.length'), 2);

  // 4. updateDelegationBatch updates matching outbox entries
  await h.context.updateDelegationBatch('b-1', { title: 'مرور مدل نهایی', date: today, time: '14:00', priority: 0 });
  const patchReq = sent.find(s => s.url.endsWith('/team/delegations/batch/b-1') && s.method === 'PATCH');
  assert.equal(patchReq.body.priority, 1);
  assert.equal(h.eval("TEAM.outbox.filter(d => d.batchId === 'b-1').every(d => d.title === 'مرور مدل نهایی')"), true);

  // 5. deleteDelegationBatch removes all batch entries from outbox
  await h.context.deleteDelegationBatch('b-1');
  assert.equal(h.eval("TEAM.outbox.filter(d => d.batchId === 'b-1').length"), 0);
});

test('catChip and taskTeamProject render team project dot/name and handle deleted team projects', () => {
  const h = createHarness();
  const today = h.eval('TODAY()');
  h.eval(`
    TEAM.token = 'tok-1';
    TEAM.teamProjects = [{ id: 'tp1', teamId: 't1', teamName: 'AI', name: 'مدل پایه', color: '#ffb3ba' }];
    TEAM.inbox = [{
      id: '90', teamId: 't1', teamName: 'AI', projectId: 'tp1', projectName: 'مدل پایه', projectColor: '#ffb3ba',
      fromUserId: 'u1', fromName: 'عباسی', toUserId: 'u2', toName: 'رضا',
      title: 'آموزش مدل', date: '${today}', slot: 1, priority: 1, status: 'pending'
    }];
    S.tasks = [
      { id: 10, title: 'کار با پروژه تیمی', c: 4, p: 1, s: 1, date: '${today}', done: false, meta: { domain: 'work', teamProject: { id: 'tp1', teamId: 't1', teamName: 'AI', name: 'مدل پایه', color: '#ffb3ba' } } },
      { id: 11, title: 'کار با پروژه حذف‌شده', c: 4, p: 1, s: 1, date: '${today}', done: false, meta: { domain: 'work', teamProject: { id: 'tp-gone', teamId: 't1', teamName: 'AI', name: 'منسوخ', color: '#c5e3ad' } } }
    ];
  `);

  const delChip = h.eval("catChip(byId('del-90'))");
  assert.match(delChip, /مدل پایه/);
  assert.match(delChip, /#ffb3ba/);
  assert.match(delChip, /AI/);

  const personalTeamChip = h.eval('catChip(S.tasks[0])');
  assert.match(personalTeamChip, /مدل پایه/);
  assert.match(personalTeamChip, /#ffb3ba/);

  const deletedTeamChip = h.eval('catChip(S.tasks[1])');
  assert.match(deletedTeamChip, /بدون پروژه/);
  assert.doesNotMatch(deletedTeamChip, /منسوخ/);
});

test('sw.js handles delegation-updated and delegation-deleted push payloads', async () => {
  const handlers = {};
  const notifications = [];
  const posted = [];
  const context = vm.createContext({
    URL,
    Intl,
    Date,
    Response,
    caches: { open: async () => ({ match: async () => null, put: async () => {} }) },
    self: {
      addEventListener: (name, fn) => { handlers[name] = fn; },
      registration: {
        scope: 'https://example.com/karnama/',
        showNotification: async (...args) => { notifications.push(args); },
      },
      clients: {
        matchAll: async () => [{
          url: 'https://example.com/karnama/index.html',
          postMessage: msg => posted.push(msg),
        }],
      },
    },
  });
  vm.runInContext(fs.readFileSync('sw.js', 'utf8'), context);

  await context.showReminder({
    data: {
      json: () => ({
        type: 'delegation-updated',
        id: 'd-upd',
        batchId: 'b-1',
        title: 'گزارش جدید',
        teamName: 'AI',
      }),
    },
  });
  await context.showReminder({
    data: {
      json: () => ({
        type: 'delegation-deleted',
        id: 'd-del',
        batchId: 'b-1',
        title: 'گزارش لغوشده',
        teamName: 'AI',
      }),
    },
  });

  assert.equal(notifications.length, 2);
  assert.equal(notifications[0][0], 'به‌روزرسانی کار تیمی');
  assert.equal(notifications[0][1].body, 'گزارش جدید · تیم AI');
  assert.equal(notifications[1][0], 'لغو کار تیمی');
  assert.equal(notifications[1][1].body, 'گزارش لغوشده · تیم AI');
  assert.equal(posted.length, 2);
  assert.equal(posted[0].delegationType, 'delegation-updated');
  assert.equal(posted[1].delegationType, 'delegation-deleted');

  // team-joined without teamName avoids double space and includes memberId in tag when available
  await context.showReminder({
    data: {
      json: () => ({
        type: 'team-joined',
        teamId: 't1',
        teamName: '',
        memberId: 'u99',
        memberName: 'کریمی',
      }),
    },
  });
  assert.equal(notifications.length, 3);
  assert.equal(notifications[2][1].body, 'کریمی به تیم پیوست');
  assert.equal(notifications[2][1].tag, 'karnama-team-joined-t1-u99');
});

test('team.js collects active/repeating/dirty personal tasks, preserves liveIds, and handles Google Calendar connect/sync/disconnect', async () => {
  const calls = [];
  const assigned = [];
  const h = createHarness({
    locationObj: { protocol: 'https:', href: 'https://hosseinihsa-dev.github.io/karnama/', assign: u => assigned.push(u) },
    fetchImpl: async (url, opts = {}) => {
      const body = opts.body ? JSON.parse(opts.body) : null;
      calls.push({ url, method: opts.method || 'GET', body, auth: opts.headers?.Authorization });
      if (url.endsWith('/team/auth')) {
        return Response.json({ user: { id: 'u10', displayName: 'کاربر chika' }, token: 'tok-cal', recoveryCode: 'KRN-1111-2222' }, { status: 201 });
      }
      if (url.endsWith('/calendar/google/start')) {
        return Response.json({ authUrl: 'https://accounts.google.com/o/oauth2/v2/auth?state=abc' });
      }
      if (url.endsWith('/calendar/status')) {
        return Response.json({ configured: true, connected: true, email: 'me@gmail.com', calendarId: 'cal-9', lastSyncAt: '2026-12-14T12:00:00Z' });
      }
      if (url.endsWith('/calendar/sync')) {
        return Response.json({ ok: true, synced: body?.tasks?.length || 0, deleted: 0, lastSyncAt: '2026-12-14T12:05:00Z' });
      }
      if (url.endsWith('/calendar/connection')) {
        return Response.json({ ok: true });
      }
      return Response.json({});
    },
  });
  const ctx = h.context;
  const today = h.eval('TODAY()');
  const pastDay = h.eval(`addDays('${today}', -3)`);
  h.eval(`
    S.tasks = [
      { id: 1, title: 'گذشته تیک‌نخورده', date: '${pastDay}', time: null, done: false },
      { id: 2, title: 'امروز ساعتی', date: '${today}', time: '14:00', done: false, meta: { durationMin: 45 } },
      { id: 3, title: 'روزانه', date: '${h.eval(`addDays('${today}', -10)`)}', time: null, rep: 'هر روز', doneOn: {} },
      { id: 4, title: 'گذشته تیک‌شده الان', date: '${h.eval(`addDays('${today}', -2)`)}', time: null, done: true },
    ];
    TEAM.inbox = [
      { id: '9', teamId: 't1', teamName: 'AI', fromUserId: 'u1', fromName: 'م', toUserId: 'u10', toName: 'س', title: 'تیمی', date: '${today}', time: null, slot: 1, priority: 2, status: 'pending' },
    ];
  `);

  // Connect without prior team account auto-provisions lightweight user via /team/auth and redirects to OAuth URL
  await ctx.connectGoogleCalendar();
  assert.equal(h.eval('TEAM.token'), 'tok-cal');
  assert.equal(assigned[0], 'https://accounts.google.com/o/oauth2/v2/auth?state=abc');

  // Refresh status
  const st = await ctx.fetchCalendarStatus();
  assert.equal(st.connected, true);
  assert.equal(st.email, 'me@gmail.com');

  // Dirty past task #4 is included alongside future/today #2 and repeating #3; delegated items excluded; all 4 personal IDs in liveIds
  h.eval('dirtyCalendarTaskIds.add("4");');
  const syncData = await ctx.syncPersonalCalendarNow();
  assert.equal(syncData.synced, 3);
  const syncReq = calls.find(c => c.url.endsWith('/calendar/sync'));
  assert.deepEqual(syncReq.body.liveIds, ['1', '2', '3', '4']);
  assert.deepEqual(syncReq.body.tasks.map(t => t.id), ['2', '3', '4']);
  assert.equal(syncReq.body.tasks[0].durationMin, 45);
  assert.equal(syncReq.body.tasks[1].durationMin, 30);

  // Disconnect clears connected flag
  await ctx.disconnectGoogleCalendar();
  assert.equal(h.eval('TEAM.calendar.connected'), false);
});

test('fresh storage has no demo seed tasks and untouched legacy demo tasks are cleaned with calendar resync flag', () => {
  const emptyHarness = createHarness();
  assert.deepEqual(JSON.parse(emptyHarness.eval('JSON.stringify(S.tasks)')), []);
  assert.equal(emptyHarness.eval('TEAM.calendar.dirty'), false);

  const storage = new Map([
    ['karnama.v1', JSON.stringify({
      tasks: [
        { id: 1, title: 'یک کار بنویس تا کارنما خودش دسته‌بندی‌اش کند', c: 11, p: 1, s: 0, date: '2026-12-10', done: false },
        { id: 2, title: 'نیم ساعت پیاده‌روی', c: 6, p: 1, s: 2, date: '2026-12-10', done: false, rep: 'هر روز' },
        { id: 3, title: 'قبض برق را پرداخت کنم', c: 7, p: 0, s: 1, date: '2026-12-08', done: false },
        { id: 99, title: 'جلسه واقعی تیم', c: 4, p: 1, s: 1, date: '2026-12-14', done: false, meta: { domain: 'work' } },
      ],
      projects: [],
    })],
    ['karnama.team.v1', JSON.stringify({
      token: 'tok-1',
      calendar: { configured: true, connected: true, email: 'm@gmail.com', dirty: false },
    })],
  ]);
  const legacyHarness = createHarness({
    storageOverride: {
      getItem: key => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, value) => { storage.set(key, String(value)); },
      removeItem: key => { storage.delete(key); },
    },
  });
  const remaining = JSON.parse(legacyHarness.eval('JSON.stringify(S.tasks)'));
  assert.deepEqual(remaining.map(t => t.id), [99]);
  assert.equal(legacyHarness.eval('TEAM.calendar.dirty'), true);
  const persisted = JSON.parse(storage.get('karnama.v1'));
  assert.deepEqual(persisted.tasks.map(t => t.id), [99]);
});

test('createTeamDelegation supports selective userIds subset with optional includeSelf', async () => {
  const requests = [];
  const h = createHarness({
    fetchImpl: async (url, init = {}) => {
      const body = init.body ? JSON.parse(init.body) : null;
      requests.push({ url, body });
      return {
        ok: true,
        status: 201,
        async json() {
          return {
            batchId: 'b-sub',
            delegations: (body.toUserIds || []).map((uid, idx) => ({
              id: `d-${idx}`,
              batchId: 'b-sub',
              teamId: body.teamId,
              teamName: 'هوش مصنوعی',
              fromUserId: 'u1',
              fromName: 'مدیر',
              toUserId: uid,
              toName: uid === 'u2' ? 'عباسی' : 'فاضلی',
              title: body.title,
              status: 'pending',
            })),
          };
        },
      };
    },
  });
  h.eval(`
    TEAM.user = { id: 'u1', displayName: 'مدیر' };
    TEAM.token = 'tok';
    TEAM.teams = [{ id: 't1', name: 'هوش مصنوعی', members: [] }];
  `);
  const res = await h.context.createTeamDelegation({
    teamId: 't1',
    userIds: ['u2', 'u3'],
    includeSelf: false,
    title: 'جلسه دونفره',
    date: '2026-12-16',
    time: '10:00',
  });
  assert.equal(requests[0].body.toTeam, undefined);
  assert.deepEqual(requests[0].body.toUserIds, ['u2', 'u3']);
  assert.equal(res.batchId, 'b-sub');
  assert.equal(h.eval('S.tasks.length'), 0);
  assert.equal(h.eval('TEAM.outbox.length'), 2);

  await h.context.createTeamDelegation({
    teamId: 't1',
    userIds: ['u2', 'u3'],
    includeSelf: true,
    title: 'جلسه سه‌نفره',
    date: '2026-12-16',
  });
  assert.equal(h.eval('S.tasks.length'), 1);
  assert.equal(h.eval('S.tasks[0].title'), 'جلسه سه‌نفره');
});

test('parseTaskWithAi parses worker AI response and returns null cleanly when offline or server errors', async () => {
  const okHarness = createHarness({
    fetchImpl: async url => {
      assert.ok(url.endsWith('/ai/parse-task'));
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            ok: true,
            title: 'جلسه بررسی گزارش',
            note: 'فایل بودجه آذر آورده شود',
            date: '2026-12-16',
            time: '14:30',
            includeSelf: false,
          };
        },
      };
    },
  });
  const parsed = await okHarness.context.parseTaskWithAi('فردا ساعت ۱۴:۳۰ جلسه بررسی گزارش و فایل بودجه آذر رو هم بیاره');
  assert.equal(parsed.title, 'جلسه بررسی گزارش');
  assert.equal(parsed.note, 'فایل بودجه آذر آورده شود');
  assert.equal(parsed.time, '14:30');

  const offlineHarness = createHarness();
  assert.equal(await offlineHarness.context.parseTaskWithAi('متن تستی'), null);

  const audioHarness = createHarness({
    fetchImpl: async (url, opts = {}) => {
      assert.ok(url.endsWith('/ai/transcribe-task'));
      const sent = JSON.parse(opts.body);
      assert.equal(sent.mimeType, 'audio/mp4');
      assert.equal(sent.mode, 'task');
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            ok: true,
            transcript: 'فردا ساعت ۱۰ جلسه با فاضلی',
            title: 'جلسه با فاضلی',
            note: '',
            date: '2026-12-16',
            time: '10:00',
            includeSelf: false,
          };
        },
      };
    },
  });
  const audioParsed = await audioHarness.context.transcribeAudioWithAi('AAAA', 'audio/mp4;codecs=mp4a.40.2');
  assert.equal(audioParsed.ok, true);
  assert.equal(audioParsed.transcript, 'فردا ساعت ۱۰ جلسه با فاضلی');
  assert.equal(audioParsed.title, 'جلسه با فاضلی');
  assert.equal(audioParsed.time, '10:00');
  const offlineAudio = await offlineHarness.context.transcribeAudioWithAi('AAAA', 'audio/mp4');
  assert.equal(offlineAudio.ok, false);
  assert.equal(offlineAudio.error, 'ai_unavailable');
});

test('teamDelete and teamLeave call backend DELETE endpoints and prune local team state cleanly', async () => {
  const calls = [];
  const h = createHarness({
    fetchImpl: async (url, opts = {}) => {
      calls.push({ url, method: opts.method });
      return { ok: true, status: 200, async json() { return { ok: true }; } };
    },
  });
  h.eval(`Object.assign(TEAM, ${JSON.stringify({
    user: { id: 'u1', displayName: 'مدیر' },
    token: 'tok-1',
    teams: [
      { id: 't1', name: 'هوش مصنوعی', createdBy: 'u1', members: [] },
      { id: 't2', name: 'گرافیک', createdBy: 'u2', members: [] },
    ],
    teammates: [
      { userId: 'u2', displayName: 'احمدی', teamId: 't1', teamName: 'هوش مصنوعی' },
      { userId: 'u3', displayName: 'موسوی', teamId: 't2', teamName: 'گرافیک' },
    ],
    teamProjects: [
      { id: 'p1', teamId: 't1', name: 'پروژه ۱' },
      { id: 'p2', teamId: 't2', name: 'پروژه ۲' },
    ],
    inbox: [
      { id: 'in1', teamId: 't1', title: 'کار ۱' },
      { id: 'in2', teamId: 't2', title: 'کار ۲' },
    ],
    outbox: [
      { id: 'out1', teamId: 't1', title: 'ارجاع ۱' },
      { id: 'out2', teamId: 't2', title: 'ارجاع ۲' },
    ],
  })});`);

  await h.context.teamLeave('t2');
  assert.ok(calls.some(c => c.url.endsWith('/team/teams/t2/members/me') && c.method === 'DELETE'));
  assert.equal(h.eval(`TEAM.teams.map(t => t.id).join(',')`), 't1');
  assert.equal(h.eval(`TEAM.inbox.map(d => d.id).join(',')`), 'in1');
  assert.equal(h.eval(`TEAM.teammates.map(m => m.userId).join(',')`), 'u2');

  await h.context.teamDelete('t1');
  assert.ok(calls.some(c => c.url.endsWith('/team/teams/t1') && c.method === 'DELETE'));
  assert.equal(h.eval('TEAM.teams.length'), 0);
  assert.equal(h.eval('TEAM.teamProjects.length'), 0);
  assert.equal(h.eval('TEAM.inbox.length'), 0);
  assert.equal(h.eval(`TEAM.outbox.some(d => d.teamId === 't1')`), false);
});

test('setDelegatedStatus optimistically updates in_progress + startedAt and rolls back on failure', async () => {
  let failNext = false;
  const calls = [];
  const h = createHarness({
    fetchImpl: async (url, opts = {}) => {
      const body = opts.body ? JSON.parse(opts.body) : null;
      calls.push({ url, method: opts.method, body });
      if (failNext) throw new Error('network_down');
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            delegation: {
              id: 'd-10',
              teamId: 't1',
              title: 'گزارش',
              status: body.status,
              startedAt: body.status === 'pending' ? null : '2026-12-17T10:15:00.000Z',
              completedAt: body.status === 'done' ? '2026-12-17T10:30:00.000Z' : null,
            },
          };
        },
      };
    },
  });
  h.eval(`Object.assign(TEAM, ${JSON.stringify({
    user: { id: 'u2', displayName: 'فاضلی' },
    token: 'tok-2',
    inbox: [{ id: 'd-10', teamId: 't1', title: 'گزارش', status: 'pending', startedAt: null, completedAt: null }],
    outbox: [],
  })});`);

  await h.context.setDelegatedStatus('del-d-10', 'in_progress');
  assert.equal(calls.at(-1).body.status, 'in_progress');
  assert.equal(h.eval(`TEAM.inbox[0].status`), 'in_progress');
  assert.equal(h.eval(`TEAM.inbox[0].startedAt`), '2026-12-17T10:15:00.000Z');

  failNext = true;
  await assert.rejects(() => h.context.setDelegatedStatus('del-d-10', 'pending'));
  assert.equal(h.eval(`TEAM.inbox[0].status`), 'in_progress');
  assert.equal(h.eval(`TEAM.inbox[0].startedAt`), '2026-12-17T10:15:00.000Z');
});

test('teamDeleteAccount sends DELETE /team/account, resets TEAM state, and keeps personal S.tasks intact', async () => {
  const calls = [];
  const h = createHarness({
    fetchImpl: async (url, opts = {}) => {
      calls.push({ url, method: opts.method, body: opts.body ? JSON.parse(opts.body) : null });
      return { ok: true, status: 200, async json() { return { ok: true, deletedUserId: 'u1' }; } };
    },
  });
  h.eval(`S.tasks = ${JSON.stringify([
    { id: 101, title: 'کار شخصی با پروژه تیمی', c: 4, p: 1, s: 1, date: '2026-12-17', done: false, meta: { teamProject: { id: 'p1', teamId: 't1', name: 'آلفا' } } },
  ])}; Object.assign(TEAM, ${JSON.stringify({
    user: { id: 'u1', displayName: 'ابوالفضل عباسی' },
    token: 'tok-1',
    recoveryCode: 'KRN-AAAA-1111',
    teams: [{ id: 't1', name: 'AI' }],
    inbox: [{ id: 'd1', teamId: 't1', title: 'کار تیمی' }],
    outbox: [{ id: 'o1', teamId: 't1', title: 'ارجاع' }],
    teamProjects: [{ id: 'p1', teamId: 't1', name: 'آلفا' }],
  })});`);

  await assert.rejects(() => h.context.teamDeleteAccount('   '));
  await h.context.teamDeleteAccount('ابوالفضل عباسی');

  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.endsWith('/team/account'));
  assert.equal(calls[0].method, 'DELETE');
  assert.deepEqual(calls[0].body, { confirmText: 'ابوالفضل عباسی' });
  assert.equal(h.eval('TEAM.token'), null);
  assert.equal(h.eval('TEAM.user'), null);
  assert.equal(h.eval('TEAM.teams.length'), 0);
  assert.equal(h.eval('S.tasks.length'), 1);
  assert.equal(h.eval('S.tasks[0].title'), 'کار شخصی با پروژه تیمی');
  assert.equal(h.eval('Boolean(S.tasks[0].meta.teamProject)'), false);
});

test('teamLogout, teamRemoveMember, teamRegenerateInvite, teamRevokeDevice, and 401 session auto-clear work cleanly', async () => {
  const calls = [];
  let return401 = false;
  const h = createHarness({
    fetchImpl: async (url, opts = {}) => {
      const body = opts.body ? JSON.parse(opts.body) : null;
      calls.push({ url, method: opts.method || 'GET', body });
      if (return401) {
        return { ok: false, status: 401, async json() { return { error: 'unauthorized' }; } };
      }
      if (url.endsWith('/team/teams/t1/invite-code')) {
        return { ok: true, status: 200, async json() { return { inviteCode: 'NEWCODE9' }; } };
      }
      if (url.endsWith('/team/devices/bbbbbbbbbbbbbbbb')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return { ok: true, devices: [{ id: 'aaaaaaaaaaaaaaaa', label: 'iPhone', current: true }] };
          },
        };
      }
      return { ok: true, status: 200, async json() { return { ok: true }; } };
    },
  });

  h.eval(`S.tasks = [{ id: 77, title: 'یادداشت شخصی', c: 1, p: 1, s: 1, date: '2026-12-17', done: false, meta: {} }];
    Object.assign(TEAM, ${JSON.stringify({
      user: { id: 'u1', displayName: 'مدیر' },
      token: 'tok-1',
      teams: [{ id: 't1', name: 'AI', inviteCode: 'OLDCODE1', members: [{ userId: 'u1', displayName: 'مدیر' }, { userId: 'u2', displayName: 'عباسی' }] }],
      teammates: [{ userId: 'u2', displayName: 'عباسی', teamId: 't1', teamName: 'AI' }],
      outbox: [{ id: 'o1', teamId: 't1', toUserId: 'u2', title: 'تسک ۱' }],
      devices: [
        { id: 'aaaaaaaaaaaaaaaa', label: 'iPhone', current: true },
        { id: 'bbbbbbbbbbbbbbbb', label: 'Windows', current: false },
      ],
    })});`);

  const newCode = await h.context.teamRegenerateInvite('t1');
  assert.equal(newCode, 'NEWCODE9');
  assert.equal(h.eval('TEAM.teams[0].inviteCode'), 'NEWCODE9');

  await h.context.teamRemoveMember('t1', 'u2');
  assert.equal(h.eval('TEAM.teams[0].members.length'), 1);
  assert.equal(h.eval('TEAM.teammates.length'), 0);
  assert.equal(h.eval('TEAM.outbox.length'), 0);

  await h.context.teamRevokeDevice('bbbbbbbbbbbbbbbb');
  assert.equal(h.eval('TEAM.devices.length'), 1);

  await h.context.teamLogout();
  assert.ok(calls.some(c => c.url.endsWith('/team/logout') && c.method === 'POST'));
  assert.equal(h.eval('TEAM.token'), null);
  assert.equal(h.eval('S.tasks.length'), 1);

  // Remotely revoked session (401 on syncTeamData) clears TEAM without deleting personal S.tasks
  h.eval(`TEAM.token = 'revoked-tok'; TEAM.user = { id: 'u1', displayName: 'مدیر' };`);
  return401 = true;
  await assert.rejects(() => h.context.syncTeamData());
  assert.equal(h.eval('TEAM.token'), null);
  assert.equal(h.eval('S.tasks.length'), 1);
});

test('personal cloud sync uploads local tasks, pulls onto new device, merges edits with LWW, syncs deletions, and retries on 409 conflict', async () => {
  const serverState = { version: 0, data: null, forceConflictOnce: false };
  const makeFetch = () => async (url, options = {}) => {
    if (url.endsWith('/team/sync') && (!options.method || options.method === 'GET')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return { ok: true, version: serverState.version, updatedAt: '2026-12-21T12:00:00.000Z', data: serverState.data ? JSON.parse(JSON.stringify(serverState.data)) : null };
        },
      };
    }
    if (url.endsWith('/team/sync') && options.method === 'PUT') {
      const body = JSON.parse(options.body);
      if (serverState.forceConflictOnce) {
        serverState.forceConflictOnce = false;
        serverState.version += 1;
        serverState.data.tasks.push({ id: 99, title: 'کار همزمان روی دستگاه دیگر', c: 4, p: 1, s: 1, date: '2026-12-21', done: false, meta: {} });
        serverState.data.meta.taskTimes['99'] = '2026-12-21T12:05:00.000Z';
        return {
          ok: false,
          status: 409,
          async json() {
            return { error: 'version_conflict', version: serverState.version, data: JSON.parse(JSON.stringify(serverState.data)) };
          },
        };
      }
      if (body.baseVersion !== serverState.version) {
        return { ok: false, status: 409, async json() { return { error: 'version_conflict', version: serverState.version, data: serverState.data }; } };
      }
      serverState.version += 1;
      serverState.data = JSON.parse(JSON.stringify(body.data));
      return { ok: true, status: 200, async json() { return { ok: true, version: serverState.version, updatedAt: '2026-12-21T12:10:00.000Z' }; } };
    }
    return { ok: true, status: 200, async json() { return { ok: true }; } };
  };

  // Phone has 2 personal tasks, 1 project, and 1 daily report
  const phone = createHarness({ fetchImpl: makeFetch() });
  phone.eval(`
    TEAM.token = 'tok-1';
    S.projects = [{ id: 'p1', name: 'کار', color: '#ffb3ba', parentId: null }];
    S.tasks = [
      { id: 1, title: 'گزارش مالی', c: 4, p: 0, s: 0, date: '2026-12-21', done: false, meta: { project: 'p1' } },
      { id: 2, title: 'خرید قهوه', c: 3, p: 2, s: 1, date: '2026-12-21', done: false, meta: {} }
    ];
    localStorage.setItem('karnama.daily-reports.v1', JSON.stringify({
      '2026-12-21': { date: '2026-12-21', transcript: 'یک ساعت جلسه', items: [{ id: 'r1', title: 'جلسه', category: 'meetings', units: 4 }], updatedAt: '2026-12-21T10:00:00.000Z' }
    }));
    lastPersonalTaskSigs = null;
    lastPersonalProjectSigs = null;
    lastPersonalReportSigs = null;
    primePersonalSyncSnapshots();
  `);
  const up1 = await phone.context.syncPersonalDataNow();
  assert.equal(up1.ok, true);
  assert.equal(up1.uploaded, true);
  assert.equal(serverState.version, 1);
  assert.equal(serverState.data.tasks.length, 2);

  // Brand-new Desktop logs in with 0 local tasks -> pulls all 2 tasks, 1 project, and daily report
  const desktop = createHarness({ fetchImpl: makeFetch() });
  desktop.eval(`
    TEAM.token = 'tok-2';
    S.tasks = [];
    S.projects = [];
    lastPersonalTaskSigs = null;
    lastPersonalProjectSigs = null;
    lastPersonalReportSigs = null;
    primePersonalSyncSnapshots();
  `);
  const pull1 = await desktop.context.syncPersonalDataNow();
  assert.equal(pull1.ok, true);
  assert.equal(pull1.changedLocal, true);
  assert.equal(desktop.eval('S.tasks.length'), 2);
  assert.equal(desktop.eval('S.projects.length'), 1);
  assert.equal(desktop.eval("JSON.parse(localStorage.getItem('karnama.daily-reports.v1'))['2026-12-21'].items[0].title"), 'جلسه');

  // Phone deletes task #2 locally -> syncs tombstone -> Desktop deletes task #2 too
  phone.eval(`S.tasks = S.tasks.filter(t => t.id !== 2); save();`);
  await phone.context.syncPersonalDataNow();
  await desktop.context.syncPersonalDataNow();
  assert.equal(desktop.eval('S.tasks.length'), 1);
  assert.equal(desktop.eval('S.tasks[0].id'), 1);

  // Simulate 409 conflict during Desktop upload -> merges task #99 and succeeds
  desktop.eval(`
    S.tasks.push({ id: 50, title: 'کار دسکتاپ', c: 4, p: 1, s: 1, date: '2026-12-21', done: false, meta: {} });
    save();
  `);
  serverState.forceConflictOnce = true;
  const retryRes = await desktop.context.syncPersonalDataNow();
  assert.equal(retryRes.ok, true);
  assert.deepEqual(
    JSON.parse(desktop.eval('JSON.stringify(S.tasks.map(t => t.id).sort((a,b)=>a-b))')),
    [1, 50, 99]
  );
});
