const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const {DatabaseSync} = require('node:sqlite');

function createD1Mock() {
  const sqlite = new DatabaseSync(':memory:');
  const schemaPath = path.join(__dirname, 'schema.sql');
  if (fs.existsSync(schemaPath)) {
    sqlite.exec(fs.readFileSync(schemaPath, 'utf8'));
  }

  function wrapStatement(stmt, bound = []) {
    return {
      bind(...args) {
        return wrapStatement(stmt, args);
      },
      async first(col) {
        const row = stmt.get(...bound);
        if (!row) return null;
        return col ? row[col] : row;
      },
      async all() {
        return {results: stmt.all(...bound), success: true, meta: {}};
      },
      async run() {
        const info = stmt.run(...bound);
        return {success: true, meta: {changes: info.changes, last_row_id: info.lastInsertRowid}};
      },
    };
  }

  return {
    sqlite,
    prepare(sql) {
      return wrapStatement(sqlite.prepare(sql));
    },
  };
}

function loadWorker({fetchImpl, env: extraEnv = {}} = {}) {
  const pushed = [];
  const source = fs.readFileSync(path.join(__dirname, 'worker.js'), 'utf8')
    .replace(/^import .*;$/gm, '')
    .replace('export default', 'globalThis.router =')
    .replace('export class ReminderDevice', 'globalThis.ReminderDevice = class');

  const context = vm.createContext({
    URL,
    Request,
    Response,
    Headers,
    AbortSignal,
    TextDecoder,
    TextEncoder,
    crypto: globalThis.crypto,
    console,
    Date,
    DurableObject: class {
      constructor(ctx, env) {
        this.ctx = ctx;
        this.env = env;
      }
    },
    webPush: {
      generateRequestDetails(subscription, payload, options) {
        const parsed = JSON.parse(payload);
        pushed.push({endpoint: subscription.endpoint, payload: parsed, options});
        return {
          endpoint: subscription.endpoint,
          method: 'POST',
          headers: {'Content-Type': 'application/octet-stream', 'Content-Length': '10'},
          body: new Uint8Array([1, 2, 3]),
        };
      },
    },
    fetch: fetchImpl || (async (url, options) => {
      assert.equal(options.redirect, 'manual');
      return new Response(null, {status: 201});
    }),
  });

  vm.runInContext(source, context);
  const db = createD1Mock();
  const env = {
    APP_ORIGIN: 'https://example.app',
    VAPID_SUBJECT: 'mailto:team@example.app',
    VAPID_PUBLIC_KEY: 'B' + 'A'.repeat(86),
    VAPID_PRIVATE_KEY: 'C'.repeat(43),
    DB: db,
    ...extraEnv,
  };

  async function api(route, {method = 'GET', token, body, origin = env.APP_ORIGIN} = {}) {
    const headers = {'Origin': origin};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const req = new Request(`https://worker.test${route}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const res = await context.router.fetch(req, env);
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return {status: res.status, headers: res.headers, data};
  }

  return {api, db, env, pushed};
}

test('CORS preflight includes PATCH and POST methods', async () => {
  const {api} = loadWorker();
  const res = await api('/team/delegations', {method: 'OPTIONS'});
  assert.equal(res.status, 204);
  const methods = res.headers.get('Access-Control-Allow-Methods') || '';
  for (const m of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    assert.match(methods, new RegExp(`\\b${m}\\b`));
  }
});

test('POST /team/auth registers user and recoveryCode adds a second device token without revoking the first', async () => {
  const {api, db} = loadWorker();

  const bad = await api('/team/auth', {method: 'POST', body: {displayName: '   '}});
  assert.equal(bad.status, 400);

  const reg = await api('/team/auth', {method: 'POST', body: {displayName: 'عباسی', label: 'phone'}});
  assert.ok(reg.status === 200 || reg.status === 201, `expected 200/201, got ${reg.status}`);
  assert.ok(reg.data.user?.id);
  assert.equal(reg.data.user.displayName, 'عباسی');
  assert.ok(reg.data.token);
  assert.ok(reg.data.recoveryCode);

  const storedTokens = db.sqlite.prepare('SELECT token_hash FROM user_tokens WHERE user_id = ?').all(reg.data.user.id);
  assert.equal(storedTokens.length, 1);
  assert.notEqual(storedTokens[0].token_hash, reg.data.token);

  const rec = await api('/team/auth', {
    method: 'POST',
    body: {recoveryCode: reg.data.recoveryCode.toLowerCase(), label: 'desktop'},
  });
  assert.equal(rec.status, 200);
  assert.equal(rec.data.user.id, reg.data.user.id);
  assert.ok(rec.data.token);
  assert.notEqual(rec.data.token, reg.data.token);

  const me1 = await api('/team/me', {token: reg.data.token});
  const me2 = await api('/team/me', {token: rec.data.token});
  assert.equal(me1.status, 200);
  assert.equal(me2.status, 200);
  assert.equal(me1.data.user.id, reg.data.user.id);
  assert.equal(me2.data.user.id, reg.data.user.id);

  const wrongRec = await api('/team/auth', {method: 'POST', body: {recoveryCode: 'WRONG-CODE-123'}});
  assert.equal(wrongRec.status, 401);
});

test('POST /team/teams, POST /team/join, and GET /team/me list shared teammates only within shared teams', async () => {
  const {api} = loadWorker();
  const u1 = (await api('/team/auth', {method: 'POST', body: {displayName: 'عباسی'}})).data;
  const u2 = (await api('/team/auth', {method: 'POST', body: {displayName: 'کریمی'}})).data;
  const u3 = (await api('/team/auth', {method: 'POST', body: {displayName: 'موسوی'}})).data;

  const created = await api('/team/teams', {method: 'POST', token: u1.token, body: {name: 'AI'}});
  assert.ok(created.status === 200 || created.status === 201);
  assert.equal(created.data.team.name, 'AI');
  assert.ok(created.data.team.inviteCode);

  const missing = await api('/team/join', {method: 'POST', token: u2.token, body: {inviteCode: 'NOPE9999'}});
  assert.equal(missing.status, 404);

  const joined = await api('/team/join', {
    method: 'POST',
    token: u2.token,
    body: {inviteCode: created.data.team.inviteCode.toLowerCase()},
  });
  assert.equal(joined.status, 200);
  assert.equal(joined.data.team.id, created.data.team.id);

  const me1 = await api('/team/me', {token: u1.token});
  assert.equal(me1.status, 200);
  assert.equal(me1.data.teams.length, 1);
  assert.equal(me1.data.teammates.length, 1);
  assert.equal(me1.data.teammates[0].userId, u2.user.id);
  assert.equal(me1.data.teammates[0].displayName, 'کریمی');
  assert.equal(me1.data.teammates[0].teamId, created.data.team.id);
  assert.equal(me1.data.teammates[0].teamName, 'AI');

  const me3 = await api('/team/me', {token: u3.token});
  assert.equal(me3.status, 200);
  assert.deepEqual(me3.data.teams, []);
  assert.deepEqual(me3.data.teammates, []);
});

test('POST /team/push accepts standard HTTPS endpoints (FCM and Apple Web Push) and DELETE /team/push removes them', async () => {
  const {api, db} = loadWorker();
  const u1 = (await api('/team/auth', {method: 'POST', body: {displayName: 'عباسی'}})).data;

  const fcmSub = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc-123',
    keys: {p256dh: 'a'.repeat(87), auth: 'b'.repeat(22)},
  };
  const appleSub = {
    endpoint: 'https://web.push.apple.com/QBS1234567890abcdef',
    keys: {p256dh: 'c'.repeat(87), auth: 'd'.repeat(22)},
  };
  const httpSub = {
    endpoint: 'http://insecure.example.com/push',
    keys: {p256dh: 'a'.repeat(87), auth: 'b'.repeat(22)},
  };

  assert.equal((await api('/team/push', {method: 'POST', token: u1.token, body: {subscription: fcmSub}})).status, 200);
  assert.equal((await api('/team/push', {method: 'POST', token: u1.token, body: {subscription: appleSub}})).status, 200);
  assert.equal((await api('/team/push', {method: 'POST', token: u1.token, body: {subscription: httpSub}})).status, 400);

  let rows = db.sqlite.prepare('SELECT id FROM push_devices WHERE user_id = ?').all(u1.user.id);
  assert.equal(rows.length, 2);

  const del = await api('/team/push', {
    method: 'DELETE',
    token: u1.token,
    body: {endpoint: appleSub.endpoint},
  });
  assert.equal(del.status, 200);
  rows = db.sqlite.prepare('SELECT id FROM push_devices WHERE user_id = ?').all(u1.user.id);
  assert.equal(rows.length, 1);
});

test('POST /team/delegations creates task, sends instant push to assignee, and rejects non-members with 403', async () => {
  const {api, pushed} = loadWorker();
  const sender = (await api('/team/auth', {method: 'POST', body: {displayName: 'عباسی'}})).data;
  const recipient = (await api('/team/auth', {method: 'POST', body: {displayName: 'کریمی'}})).data;
  const outsider = (await api('/team/auth', {method: 'POST', body: {displayName: 'غریبه'}})).data;

  const team = (await api('/team/teams', {method: 'POST', token: sender.token, body: {name: 'AI'}})).data.team;
  await api('/team/join', {method: 'POST', token: recipient.token, body: {inviteCode: team.inviteCode}});

  await api('/team/push', {
    method: 'POST',
    token: recipient.token,
    body: {
      subscription: {
        endpoint: 'https://web.push.apple.com/recipient-device',
        keys: {p256dh: 'e'.repeat(87), auth: 'f'.repeat(22)},
      },
    },
  });

  const nonMemberRes = await api('/team/delegations', {
    method: 'POST',
    token: sender.token,
    body: {teamId: team.id, toUserId: outsider.user.id, title: 'گزارش'},
  });
  assert.equal(nonMemberRes.status, 403);

  const outsiderSenderRes = await api('/team/delegations', {
    method: 'POST',
    token: outsider.token,
    body: {teamId: team.id, toUserId: recipient.user.id, title: 'گزارش'},
  });
  assert.equal(outsiderSenderRes.status, 403);

  const created = await api('/team/delegations', {
    method: 'POST',
    token: sender.token,
    body: {
      teamId: team.id,
      toUserId: recipient.user.id,
      title: 'گزارش هفتگی',
      note: 'با نمودار',
      date: '2026-12-13',
      time: '10:00',
      slot: 1,
      priority: 1,
    },
  });
  assert.ok(created.status === 200 || created.status === 201);
  assert.equal(created.data.delegation.title, 'گزارش هفتگی');
  assert.equal(created.data.delegation.status, 'pending');
  assert.equal(created.data.delegation.teamName, 'AI');
  assert.equal(created.data.delegation.fromName, 'عباسی');
  assert.equal(created.data.delegation.toName, 'کریمی');

  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].endpoint, 'https://web.push.apple.com/recipient-device');
  assert.deepEqual(pushed[0].payload, {
    type: 'delegation',
    id: created.data.delegation.id,
    fromName: 'عباسی',
    toName: 'کریمی',
    title: 'گزارش هفتگی',
    teamName: 'AI',
  });

  const senderList = await api('/team/delegations', {token: sender.token});
  assert.equal(senderList.status, 200);
  assert.equal(senderList.data.outbox.length, 1);
  assert.equal(senderList.data.inbox.length, 0);

  const recipientList = await api('/team/delegations', {token: recipient.token});
  assert.equal(recipientList.status, 200);
  assert.equal(recipientList.data.inbox.length, 1);
  assert.equal(recipientList.data.outbox.length, 0);
});

test('PATCH & DELETE /team/delegations/:id enforce recipient read-only vs reschedule/done and sender full control', async () => {
  const {api, pushed} = loadWorker();
  const sender = (await api('/team/auth', {method: 'POST', body: {displayName: 'عباسی'}})).data;
  const recipient = (await api('/team/auth', {method: 'POST', body: {displayName: 'کریمی'}})).data;

  const team = (await api('/team/teams', {method: 'POST', token: sender.token, body: {name: 'گرافیک'}})).data.team;
  await api('/team/join', {method: 'POST', token: recipient.token, body: {inviteCode: team.inviteCode}});

  await api('/team/push', {
    method: 'POST',
    token: sender.token,
    body: {
      subscription: {
        endpoint: 'https://fcm.googleapis.com/wp/sender-device',
        keys: {p256dh: 'g'.repeat(87), auth: 'h'.repeat(22)},
      },
    },
  });

  const task = (await api('/team/delegations', {
    method: 'POST',
    token: sender.token,
    body: {teamId: team.id, toUserId: recipient.user.id, title: 'طراحی بنر', date: '2026-12-13', time: '09:00'},
  })).data.delegation;

  // Recipient cannot edit title/date/time directly
  for (const forbiddenBody of [{title: 'هک'}, {date: '2026-12-20'}, {time: '18:00'}, {slot: 3}, {priority: 3}]) {
    const res = await api(`/team/delegations/${task.id}`, {method: 'PATCH', token: recipient.token, body: forbiddenBody});
    assert.equal(res.status, 403);
  }

  // Recipient can propose reschedule -> pushes delegation-reschedule to sender
  const resched = await api(`/team/delegations/${task.id}`, {
    method: 'PATCH',
    token: recipient.token,
    body: {rescheduleDate: '2026-12-14', rescheduleTime: '14:00', rescheduleNote: 'جلسه دارم'},
  });
  assert.equal(resched.status, 200);
  assert.equal(resched.data.delegation.rescheduleDate, '2026-12-14');
  assert.equal(resched.data.delegation.rescheduleTime, '14:00');
  assert.equal(resched.data.delegation.rescheduleNote, 'جلسه دارم');
  assert.ok(resched.data.delegation.rescheduleAt);
  assert.equal(pushed.at(-1).endpoint, 'https://fcm.googleapis.com/wp/sender-device');
  assert.deepEqual(pushed.at(-1).payload, {
    type: 'delegation-reschedule',
    id: task.id,
    fromName: 'عباسی',
    toName: 'کریمی',
    title: 'طراحی بنر',
    teamName: 'گرافیک',
  });

  // Sender can apply new date/time and clear reschedule
  const senderUpdate = await api(`/team/delegations/${task.id}`, {
    method: 'PATCH',
    token: sender.token,
    body: {title: 'طراحی بنر اصلی', date: '2026-12-14', time: '14:00', clearReschedule: true},
  });
  assert.equal(senderUpdate.status, 200);
  assert.equal(senderUpdate.data.delegation.title, 'طراحی بنر اصلی');
  assert.equal(senderUpdate.data.delegation.date, '2026-12-14');
  assert.equal(senderUpdate.data.delegation.time, '14:00');
  assert.equal(senderUpdate.data.delegation.rescheduleDate, null);
  assert.equal(senderUpdate.data.delegation.rescheduleTime, null);
  assert.equal(senderUpdate.data.delegation.rescheduleNote, null);
  assert.equal(senderUpdate.data.delegation.rescheduleAt, null);

  // Recipient can toggle status done -> pushes delegation-done to sender, then pending
  const doneRes = await api(`/team/delegations/${task.id}`, {
    method: 'PATCH',
    token: recipient.token,
    body: {status: 'done'},
  });
  assert.equal(doneRes.status, 200);
  assert.equal(doneRes.data.delegation.status, 'done');
  assert.ok(doneRes.data.delegation.completedAt);
  assert.deepEqual(pushed.at(-1).payload, {
    type: 'delegation-done',
    id: task.id,
    fromName: 'عباسی',
    toName: 'کریمی',
    title: 'طراحی بنر اصلی',
    teamName: 'گرافیک',
  });

  const pendingRes = await api(`/team/delegations/${task.id}`, {
    method: 'PATCH',
    token: recipient.token,
    body: {status: 'pending'},
  });
  assert.equal(pendingRes.status, 200);
  assert.equal(pendingRes.data.delegation.status, 'pending');
  assert.equal(pendingRes.data.delegation.completedAt, null);

  // Recipient cannot delete; sender can delete
  const recDel = await api(`/team/delegations/${task.id}`, {method: 'DELETE', token: recipient.token});
  assert.equal(recDel.status, 403);

  const senDel = await api(`/team/delegations/${task.id}`, {method: 'DELETE', token: sender.token});
  assert.equal(senDel.status, 200);

  const afterDel = await api('/team/delegations', {token: sender.token});
  assert.equal(afterDel.data.outbox.length, 0);
});

test('auth guards, origin check, /key route, third-party isolation, and stale push cleanup work', async () => {
  const {api, db} = loadWorker({
    fetchImpl: async () => new Response(null, {status: 410}),
  });

  // Wrong Origin -> 403
  const badOrigin = await api('/key', {origin: 'https://evil.example.com'});
  assert.equal(badOrigin.status, 403);

  // /key still works
  const keyRes = await api('/key');
  assert.equal(keyRes.status, 200);
  assert.ok(keyRes.data.publicKey);

  // Missing/invalid token -> 401
  assert.equal((await api('/team/me')).status, 401);
  assert.equal((await api('/team/delegations', {token: 'invalid-token'})).status, 401);

  const u1 = (await api('/team/auth', {method: 'POST', body: {displayName: 'عباسی'}})).data;
  const u2 = (await api('/team/auth', {method: 'POST', body: {displayName: 'کریمی'}})).data;
  const u3 = (await api('/team/auth', {method: 'POST', body: {displayName: 'موسوی'}})).data;

  const team = (await api('/team/teams', {method: 'POST', token: u1.token, body: {name: 'فروش'}})).data.team;
  await api('/team/join', {method: 'POST', token: u2.token, body: {inviteCode: team.inviteCode}});

  await api('/team/push', {
    method: 'POST',
    token: u2.token,
    body: {
      subscription: {
        endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/stale-sub',
        keys: {p256dh: 'm'.repeat(87), auth: 'n'.repeat(22)},
      },
    },
  });

  const task = (await api('/team/delegations', {
    method: 'POST',
    token: u1.token,
    body: {teamId: team.id, toUserId: u2.user.id, title: 'پیگیری مشتری'},
  })).data.delegation;

  // 410 Gone cleaned up stale push_devices row
  const remainingDevices = db.sqlite.prepare('SELECT id FROM push_devices WHERE user_id = ?').all(u2.user.id);
  assert.equal(remainingDevices.length, 0);

  // Third party cannot patch or delete
  assert.equal((await api(`/team/delegations/${task.id}`, {method: 'PATCH', token: u3.token, body: {status: 'done'}})).status, 403);
  assert.equal((await api(`/team/delegations/${task.id}`, {method: 'DELETE', token: u3.token})).status, 403);
});

test('worker hardening: invalid URI ID (400), empty reschedule (400), invalid date/time/slot (400), and multi-team GET /team/me', async () => {
  const {api} = loadWorker();
  const u1 = (await api('/team/auth', {method: 'POST', body: {displayName: 'عباسی'}})).data;
  const u2 = (await api('/team/auth', {method: 'POST', body: {displayName: 'کریمی'}})).data;
  const u3 = (await api('/team/auth', {method: 'POST', body: {displayName: 'موسوی'}})).data;

  const team1 = (await api('/team/teams', {method: 'POST', token: u1.token, body: {name: 'فنی'}})).data.team;
  const team2 = (await api('/team/teams', {method: 'POST', token: u1.token, body: {name: 'طراحی'}})).data.team;
  await api('/team/join', {method: 'POST', token: u2.token, body: {inviteCode: team1.inviteCode}});
  await api('/team/join', {method: 'POST', token: u2.token, body: {inviteCode: team2.inviteCode}});
  await api('/team/join', {method: 'POST', token: u3.token, body: {inviteCode: team2.inviteCode}});

  // Multi-team GET /team/me returns both teams and teammates across teams
  const me1 = await api('/team/me', {token: u1.token});
  assert.equal(me1.status, 200);
  assert.equal(me1.data.teams.length, 2);
  assert.deepEqual(me1.data.teams.map(t => t.name), ['فنی', 'طراحی']);
  assert.equal(me1.data.teams[0].members.length, 2);
  assert.equal(me1.data.teams[1].members.length, 3);
  assert.equal(me1.data.teammates.length, 3);

  // Malformed URI ID -> 400 invalid_id
  const badUri = await api('/team/delegations/%E0%A4%A', {method: 'PATCH', token: u1.token, body: {title: 'x'}});
  assert.equal(badUri.status, 400);
  assert.equal(badUri.data.error, 'invalid_id');

  // Invalid date / time / slot on POST /team/delegations -> 400
  for (const badBody of [
    {teamId: team1.id, toUserId: u2.user.id, title: 'تست', date: 'bad-date'},
    {teamId: team1.id, toUserId: u2.user.id, title: 'تست', date: '2026-02-30'},
    {teamId: team1.id, toUserId: u2.user.id, title: 'تست', time: '25:00'},
    {teamId: team1.id, toUserId: u2.user.id, title: 'تست', time: 'noon'},
    {teamId: team1.id, toUserId: u2.user.id, title: 'تست', slot: 3},
    {teamId: team1.id, toUserId: u2.user.id, title: 'تست', slot: -1},
    {teamId: team1.id, toUserId: u2.user.id, title: 'تست', slot: '1'},
  ]) {
    const res = await api('/team/delegations', {method: 'POST', token: u1.token, body: badBody});
    assert.equal(res.status, 400, `Expected 400 for ${JSON.stringify(badBody)}`);
  }

  const created = (await api('/team/delegations', {
    method: 'POST',
    token: u1.token,
    body: {teamId: team1.id, toUserId: u2.user.id, title: 'گزارش', date: '2026-12-13', time: '10:00', slot: 0},
  })).data.delegation;

  // Invalid date / time / slot on sender PATCH -> 400
  for (const badPatch of [{date: '2026-13-01'}, {time: '99:99'}, {slot: 5}]) {
    const res = await api(`/team/delegations/${created.id}`, {method: 'PATCH', token: u1.token, body: badPatch});
    assert.equal(res.status, 400);
  }

  // Empty reschedule on recipient PATCH -> 400 empty_reschedule
  const emptyResched = await api(`/team/delegations/${created.id}`, {
    method: 'PATCH',
    token: u2.token,
    body: {rescheduleDate: '', rescheduleTime: '   ', rescheduleNote: '  '},
  });
  assert.equal(emptyResched.status, 400);
  assert.equal(emptyResched.data.error, 'empty_reschedule');

  // Status update with empty reschedule fields is allowed
  const statusWithEmptyResched = await api(`/team/delegations/${created.id}`, {
    method: 'PATCH',
    token: u2.token,
    body: {status: 'done', rescheduleDate: '', rescheduleNote: ''},
  });
  assert.equal(statusWithEmptyResched.status, 200);
  assert.equal(statusWithEmptyResched.data.delegation.status, 'done');
});

test('GET /team/invite/:code returns public preview without auth, enforces origin, and hides member details', async () => {
  const {api} = loadWorker();
  const creator = (await api('/team/auth', {method: 'POST', body: {displayName: 'عباسی'}})).data;
  const joiner = (await api('/team/auth', {method: 'POST', body: {displayName: 'کریمی'}})).data;
  const team = (await api('/team/teams', {method: 'POST', token: creator.token, body: {name: 'تیم هوش مصنوعی'}})).data.team;

  // Wrong Origin -> 403 even on public invite route
  const badOrigin = await api(`/team/invite/${team.inviteCode}`, {origin: 'https://evil.example.com'});
  assert.equal(badOrigin.status, 403);

  // Non-GET -> 405
  const badMethod = await api(`/team/invite/${team.inviteCode}`, {method: 'POST'});
  assert.equal(badMethod.status, 405);

  // Malformed URI -> 400
  const malformed = await api('/team/invite/%E0%A4%A');
  assert.equal(malformed.status, 400);
  assert.equal(malformed.data.error, 'invalid_invite_code');

  // Unknown code -> 404
  const missing = await api('/team/invite/NOPE9999');
  assert.equal(missing.status, 404);
  assert.equal(missing.data.error, 'invalid_invite_code');

  // Valid lowercase / padded code works with NO Authorization header
  const preview1 = await api(`/team/invite/%20${team.inviteCode.toLowerCase()}%20`);
  assert.equal(preview1.status, 200);
  assert.deepEqual(preview1.data, {
    inviteCode: team.inviteCode,
    teamName: 'تیم هوش مصنوعی',
    memberCount: 1,
  });
  assert.deepEqual(Object.keys(preview1.data).sort(), ['inviteCode', 'memberCount', 'teamName']);

  await api('/team/join', {method: 'POST', token: joiner.token, body: {inviteCode: team.inviteCode}});

  const preview2 = await api(`/team/invite/${team.inviteCode}`);
  assert.equal(preview2.status, 200);
  assert.deepEqual(preview2.data, {
    inviteCode: team.inviteCode,
    teamName: 'تیم هوش مصنوعی',
    memberCount: 2,
  });
});

test('POST /team/join pushes team-joined to existing members, skips re-joins, and cleans stale devices', async () => {
  const {api, db, pushed} = loadWorker({
    fetchImpl: async (url) => {
      if (String(url).includes('stale-device')) {
        return new Response(null, {status: 410});
      }
      return new Response(null, {status: 201});
    },
  });

  const creator = (await api('/team/auth', {method: 'POST', body: {displayName: 'عباسی'}})).data;
  const member2 = (await api('/team/auth', {method: 'POST', body: {displayName: 'کریمی'}})).data;
  const member3 = (await api('/team/auth', {method: 'POST', body: {displayName: 'موسوی'}})).data;

  const team = (await api('/team/teams', {method: 'POST', token: creator.token, body: {name: 'محصول'}})).data.team;

  await api('/team/push', {
    method: 'POST',
    token: creator.token,
    body: {
      subscription: {
        endpoint: 'https://fcm.googleapis.com/wp/creator-device',
        keys: {p256dh: 'a'.repeat(87), auth: 'b'.repeat(22)},
      },
    },
  });
  await api('/team/push', {
    method: 'POST',
    token: member2.token,
    body: {
      subscription: {
        endpoint: 'https://fcm.googleapis.com/wp/stale-device',
        keys: {p256dh: 'c'.repeat(87), auth: 'd'.repeat(22)},
      },
    },
  });
  await api('/team/push', {
    method: 'POST',
    token: member3.token,
    body: {
      subscription: {
        endpoint: 'https://fcm.googleapis.com/wp/joiner-self-device',
        keys: {p256dh: 'e'.repeat(87), auth: 'f'.repeat(22)},
      },
    },
  });

  // First join: member2 joins -> only creator gets team-joined push
  const join2 = await api('/team/join', {
    method: 'POST',
    token: member2.token,
    body: {inviteCode: team.inviteCode},
  });
  assert.equal(join2.status, 200);
  assert.equal(join2.data.alreadyMember, false);
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].endpoint, 'https://fcm.googleapis.com/wp/creator-device');
  assert.deepEqual(pushed[0].payload, {
    type: 'team-joined',
    teamId: team.id,
    teamName: 'محصول',
    memberName: 'کریمی',
  });

  // Re-joining as already-member -> alreadyMember: true and NO push
  const rejoin2 = await api('/team/join', {
    method: 'POST',
    token: member2.token,
    body: {inviteCode: team.inviteCode},
  });
  assert.equal(rejoin2.status, 200);
  assert.equal(rejoin2.data.alreadyMember, true);
  assert.equal(pushed.length, 1);

  // Third member joins -> creator and member2 get push (not member3), and member2's 410 stale device is cleaned up
  const join3 = await api('/team/join', {
    method: 'POST',
    token: member3.token,
    body: {inviteCode: team.inviteCode},
  });
  assert.equal(join3.status, 200);
  assert.equal(join3.data.alreadyMember, false);
  assert.equal(pushed.length, 3);
  const newPushes = pushed.slice(1);
  assert.deepEqual(
    newPushes.map(p => p.endpoint).sort(),
    ['https://fcm.googleapis.com/wp/creator-device', 'https://fcm.googleapis.com/wp/stale-device']
  );
  for (const p of newPushes) {
    assert.deepEqual(p.payload, {
      type: 'team-joined',
      teamId: team.id,
      teamName: 'محصول',
      memberName: 'موسوی',
    });
  }

  const remainingMember2Devices = db.sqlite.prepare('SELECT id FROM push_devices WHERE user_id = ?').all(member2.user.id);
  assert.equal(remainingMember2Devices.length, 0);
});

const V1_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  recovery_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS user_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  label TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS push_devices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  subscription_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS teams (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_by TEXT NOT NULL,
  invite_code TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS team_members (
  team_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  joined_at TEXT NOT NULL,
  PRIMARY KEY (team_id, user_id)
);
CREATE TABLE IF NOT EXISTS delegated_tasks (
  id TEXT PRIMARY KEY,
  team_id TEXT NOT NULL,
  from_user_id TEXT NOT NULL,
  to_user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  date TEXT,
  time TEXT,
  slot INTEGER,
  priority INTEGER NOT NULL DEFAULT 2,
  status TEXT NOT NULL DEFAULT 'pending',
  reschedule_date TEXT,
  reschedule_time TEXT,
  reschedule_note TEXT,
  reschedule_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_delegated_tasks_to_user ON delegated_tasks(to_user_id);
CREATE INDEX IF NOT EXISTS idx_delegated_tasks_from_user ON delegated_tasks(from_user_id);
CREATE INDEX IF NOT EXISTS idx_push_devices_user ON push_devices(user_id);
CREATE INDEX IF NOT EXISTS idx_user_tokens_user ON user_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_team_members_user ON team_members(user_id);
`;

test('POST /team/teams adds creator with isLead false and PATCH /team/teams/:id/members/:userId manages multiple leads', async () => {
  const {api} = loadWorker();
  const creator = (await api('/team/auth', {method: 'POST', body: {displayName: 'سازنده'}})).data;
  const member2 = (await api('/team/auth', {method: 'POST', body: {displayName: 'کریمی'}})).data;
  const member3 = (await api('/team/auth', {method: 'POST', body: {displayName: 'موسوی'}})).data;
  const outsider = (await api('/team/auth', {method: 'POST', body: {displayName: 'غریبه'}})).data;

  const team = (await api('/team/teams', {method: 'POST', token: creator.token, body: {name: 'هوش مصنوعی'}})).data.team;
  await api('/team/join', {method: 'POST', token: member2.token, body: {inviteCode: team.inviteCode}});
  await api('/team/join', {method: 'POST', token: member3.token, body: {inviteCode: team.inviteCode}});

  // Creator starts with isLead: false
  const meInitial = await api('/team/me', {token: creator.token});
  assert.equal(meInitial.status, 200);
  const initialMembers = meInitial.data.teams[0].members;
  assert.equal(initialMembers.find(m => m.userId === creator.user.id).isLead, false);
  assert.equal(initialMembers.find(m => m.userId === member2.user.id).isLead, false);

  // Non-creator cannot appoint leads
  const nonCreatorPatch = await api(`/team/teams/${team.id}/members/${member2.user.id}`, {
    method: 'PATCH',
    token: member2.token,
    body: {isLead: true},
  });
  assert.equal(nonCreatorPatch.status, 403);

  const outsiderPatch = await api(`/team/teams/${team.id}/members/${member2.user.id}`, {
    method: 'PATCH',
    token: outsider.token,
    body: {isLead: true},
  });
  assert.equal(outsiderPatch.status, 403);

  // Missing team or missing target member -> 404
  assert.equal((await api(`/team/teams/no-such-team/members/${member2.user.id}`, {
    method: 'PATCH',
    token: creator.token,
    body: {isLead: true},
  })).status, 404);
  assert.equal((await api(`/team/teams/${team.id}/members/${outsider.user.id}`, {
    method: 'PATCH',
    token: creator.token,
    body: {isLead: true},
  })).status, 404);

  // Non-boolean isLead -> 400
  assert.equal((await api(`/team/teams/${team.id}/members/${member2.user.id}`, {
    method: 'PATCH',
    token: creator.token,
    body: {isLead: 'yes'},
  })).status, 400);

  // Creator can appoint multiple leads simultaneously (including self and member2)
  const lead1 = await api(`/team/teams/${team.id}/members/${member2.user.id}`, {
    method: 'PATCH',
    token: creator.token,
    body: {isLead: true},
  });
  assert.equal(lead1.status, 200);
  assert.deepEqual(lead1.data, {member: {teamId: team.id, userId: member2.user.id, isLead: true}});

  const lead2 = await api(`/team/teams/${team.id}/members/${creator.user.id}`, {
    method: 'PATCH',
    token: creator.token,
    body: {isLead: true},
  });
  assert.equal(lead2.status, 200);
  assert.deepEqual(lead2.data, {member: {teamId: team.id, userId: creator.user.id, isLead: true}});

  const meLeads = await api('/team/me', {token: member3.token});
  const membersAfter = meLeads.data.teams[0].members;
  assert.equal(membersAfter.find(m => m.userId === creator.user.id).isLead, true);
  assert.equal(membersAfter.find(m => m.userId === member2.user.id).isLead, true);
  assert.equal(membersAfter.find(m => m.userId === member3.user.id).isLead, false);

  // Demote one lead while keeping the other
  const demote = await api(`/team/teams/${team.id}/members/${creator.user.id}`, {
    method: 'PATCH',
    token: creator.token,
    body: {isLead: false},
  });
  assert.equal(demote.status, 200);
  assert.equal(demote.data.member.isLead, false);
});

test('shared team projects require isLead=1, appear in GET /team/me, and DELETE clears task references without deleting tasks', async () => {
  const {api} = loadWorker();
  const creator = (await api('/team/auth', {method: 'POST', body: {displayName: 'سازنده'}})).data;
  const leadUser = (await api('/team/auth', {method: 'POST', body: {displayName: 'سرتیم'}})).data;
  const member = (await api('/team/auth', {method: 'POST', body: {displayName: 'عضو'}})).data;
  const outsider = (await api('/team/auth', {method: 'POST', body: {displayName: 'غریبه'}})).data;

  const team = (await api('/team/teams', {method: 'POST', token: creator.token, body: {name: 'فنی'}})).data.team;
  await api('/team/join', {method: 'POST', token: leadUser.token, body: {inviteCode: team.inviteCode}});
  await api('/team/join', {method: 'POST', token: member.token, body: {inviteCode: team.inviteCode}});

  // Creator with isLead=false cannot create projects; regular member cannot create projects
  assert.equal((await api(`/team/teams/${team.id}/projects`, {
    method: 'POST',
    token: creator.token,
    body: {name: 'زیرساخت'},
  })).status, 403);
  assert.equal((await api(`/team/teams/${team.id}/projects`, {
    method: 'POST',
    token: member.token,
    body: {name: 'زیرساخت'},
  })).status, 403);

  // Appoint leadUser as lead
  await api(`/team/teams/${team.id}/members/${leadUser.user.id}`, {
    method: 'PATCH',
    token: creator.token,
    body: {isLead: true},
  });

  // Invalid names -> 400
  assert.equal((await api(`/team/teams/${team.id}/projects`, {
    method: 'POST',
    token: leadUser.token,
    body: {name: '   '},
  })).status, 400);
  assert.equal((await api(`/team/teams/${team.id}/projects`, {
    method: 'POST',
    token: leadUser.token,
    body: {name: 'ا'.repeat(101)},
  })).status, 400);

  // Lead creates project with explicit color and default color
  const p1 = await api(`/team/teams/${team.id}/projects`, {
    method: 'POST',
    token: leadUser.token,
    body: {name: 'اسپرینت ۴', color: '#f8c8dc'},
  });
  assert.equal(p1.status, 201);
  assert.equal(p1.data.project.teamId, team.id);
  assert.equal(p1.data.project.teamName, 'فنی');
  assert.equal(p1.data.project.name, 'اسپرینت ۴');
  assert.equal(p1.data.project.color, '#f8c8dc');
  assert.equal(p1.data.project.createdBy, leadUser.user.id);
  assert.ok(p1.data.project.id);
  assert.ok(p1.data.project.createdAt);

  const p2 = await api(`/team/teams/${team.id}/projects`, {
    method: 'POST',
    token: leadUser.token,
    body: {name: 'مستندات', color: 'not-a-hex'},
  });
  assert.equal(p2.status, 201);
  assert.match(p2.data.project.color, /^#[0-9a-fA-F]{6}$/);

  // GET /team/me returns teamProjects for team members only
  const memberMe = await api('/team/me', {token: member.token});
  assert.equal(memberMe.data.teamProjects.length, 2);
  assert.deepEqual(memberMe.data.teamProjects.map(p => p.name), ['اسپرینت ۴', 'مستندات']);
  const outsiderMe = await api('/team/me', {token: outsider.token});
  assert.deepEqual(outsiderMe.data.teamProjects, []);

  // Delegate a task tagged with p1
  const delRes = await api('/team/delegations', {
    method: 'POST',
    token: leadUser.token,
    body: {teamId: team.id, toUserId: member.user.id, projectId: p1.data.project.id, title: 'بستن باگ‌ها'},
  });
  assert.equal(delRes.status, 201);
  assert.equal(delRes.data.delegation.batchId, null);
  assert.equal(delRes.data.delegation.projectId, p1.data.project.id);
  assert.equal(delRes.data.delegation.projectName, 'اسپرینت ۴');
  assert.equal(delRes.data.delegation.projectColor, '#f8c8dc');

  // Non-lead (and creator while isLead=false) cannot delete project
  assert.equal((await api(`/team/teams/${team.id}/projects/${p1.data.project.id}`, {
    method: 'DELETE',
    token: creator.token,
  })).status, 403);
  assert.equal((await api(`/team/teams/${team.id}/projects/${p1.data.project.id}`, {
    method: 'DELETE',
    token: member.token,
  })).status, 403);

  // Missing project -> 404
  assert.equal((await api(`/team/teams/${team.id}/projects/nonexistent`, {
    method: 'DELETE',
    token: leadUser.token,
  })).status, 404);

  // Lead deletes p1 -> clears project fields on referencing delegation without deleting task
  const delProj = await api(`/team/teams/${team.id}/projects/${p1.data.project.id}`, {
    method: 'DELETE',
    token: leadUser.token,
  });
  assert.equal(delProj.status, 200);
  assert.deepEqual(delProj.data, {ok: true});

  const memberMeAfter = await api('/team/me', {token: member.token});
  assert.equal(memberMeAfter.data.teamProjects.length, 1);

  const memberInbox = (await api('/team/delegations', {token: member.token})).data.inbox;
  assert.equal(memberInbox.length, 1);
  assert.equal(memberInbox[0].title, 'بستن باگ‌ها');
  assert.equal(memberInbox[0].projectId, null);
  assert.equal(memberInbox[0].projectName, null);
  assert.equal(memberInbox[0].projectColor, null);
});

test('POST /team/delegations supports toTeam broadcasts, pushes per recipient, validates projectId, and rejects 1-member team', async () => {
  const {api, pushed} = loadWorker();
  const sender = (await api('/team/auth', {method: 'POST', body: {displayName: 'عباسی'}})).data;
  const m2 = (await api('/team/auth', {method: 'POST', body: {displayName: 'کریمی'}})).data;
  const m3 = (await api('/team/auth', {method: 'POST', body: {displayName: 'موسوی'}})).data;

  const soloTeam = (await api('/team/teams', {method: 'POST', token: sender.token, body: {name: 'تک‌نفره'}})).data.team;
  const team1 = (await api('/team/teams', {method: 'POST', token: sender.token, body: {name: 'هوش مصنوعی'}})).data.team;
  const team2 = (await api('/team/teams', {method: 'POST', token: sender.token, body: {name: 'طراحی'}})).data.team;

  await api('/team/join', {method: 'POST', token: m2.token, body: {inviteCode: team1.inviteCode}});
  await api('/team/join', {method: 'POST', token: m3.token, body: {inviteCode: team1.inviteCode}});

  // Appoint sender as lead on both team1 and team2 to create projects
  await api(`/team/teams/${team1.id}/members/${sender.user.id}`, {method: 'PATCH', token: sender.token, body: {isLead: true}});
  await api(`/team/teams/${team2.id}/members/${sender.user.id}`, {method: 'PATCH', token: sender.token, body: {isLead: true}});
  const proj1 = (await api(`/team/teams/${team1.id}/projects`, {method: 'POST', token: sender.token, body: {name: 'چت‌بات', color: '#c8f2dc'}})).data.project;
  const proj2 = (await api(`/team/teams/${team2.id}/projects`, {method: 'POST', token: sender.token, body: {name: 'هویت بصری', color: '#fce0b8'}})).data.project;

  for (const [u, ep] of [[m2, 'https://fcm.googleapis.com/wp/m2'], [m3, 'https://fcm.googleapis.com/wp/m3']]) {
    await api('/team/push', {
      method: 'POST',
      token: u.token,
      body: {subscription: {endpoint: ep, keys: {p256dh: 'a'.repeat(87), auth: 'b'.repeat(22)}}},
    });
  }

  // 1-member team broadcast -> 400 no_other_members
  const soloBroadcast = await api('/team/delegations', {
    method: 'POST',
    token: sender.token,
    body: {teamId: soloTeam.id, toTeam: true, title: 'جلسه'},
  });
  assert.equal(soloBroadcast.status, 400);
  assert.equal(soloBroadcast.data.error, 'no_other_members');

  // Cross-team projectId -> 400 invalid_project
  const crossTeamProj = await api('/team/delegations', {
    method: 'POST',
    token: sender.token,
    body: {teamId: team1.id, toTeam: true, projectId: proj2.id, title: 'کار اشتباه'},
  });
  assert.equal(crossTeamProj.status, 400);
  assert.equal(crossTeamProj.data.error, 'invalid_project');

  const crossSingleProj = await api('/team/delegations', {
    method: 'POST',
    token: sender.token,
    body: {teamId: team1.id, toUserId: m2.user.id, projectId: proj2.id, title: 'کار اشتباه'},
  });
  assert.equal(crossSingleProj.status, 400);
  assert.equal(crossSingleProj.data.error, 'invalid_project');

  // Non-member broadcast -> 403
  assert.equal((await api('/team/delegations', {
    method: 'POST',
    token: m2.token,
    body: {teamId: team2.id, toTeam: true, title: 'غیرمجاز'},
  })).status, 403);

  // Valid broadcast
  const pushedBefore = pushed.length;
  const broadcast = await api('/team/delegations', {
    method: 'POST',
    token: sender.token,
    body: {
      teamId: team1.id,
      toTeam: true,
      projectId: proj1.id,
      title: 'جلسه اسکرام',
      note: 'هماهنگی هفتگی',
      date: '2026-12-14',
      time: '09:30',
      slot: 0,
      priority: 1,
    },
  });
  assert.equal(broadcast.status, 201);
  assert.ok(broadcast.data.batchId);
  assert.equal(broadcast.data.delegations.length, 2);
  assert.deepEqual(broadcast.data.delegation, broadcast.data.delegations[0]);
  assert.deepEqual(broadcast.data.delegations.map(d => d.toUserId).sort(), [m2.user.id, m3.user.id].sort());
  for (const d of broadcast.data.delegations) {
    assert.equal(d.batchId, broadcast.data.batchId);
    assert.equal(d.projectId, proj1.id);
    assert.equal(d.projectName, 'چت‌بات');
    assert.equal(d.projectColor, '#c8f2dc');
    assert.equal(d.title, 'جلسه اسکرام');
  }

  const newPushes = pushed.slice(pushedBefore);
  assert.equal(newPushes.length, 2);
  assert.deepEqual(
    newPushes.map(p => p.endpoint).sort(),
    ['https://fcm.googleapis.com/wp/m2', 'https://fcm.googleapis.com/wp/m3']
  );
  for (const p of newPushes) {
    assert.equal(p.payload.type, 'delegation');
    assert.equal(p.payload.batchId, broadcast.data.batchId);
    assert.equal(p.payload.teamName, 'هوش مصنوعی');
    assert.equal(p.payload.title, 'جلسه اسکرام');
  }
});

test('PATCH & DELETE /team/delegations/batch/:batchId update and delete entire batch for sender only', async () => {
  const {api, pushed} = loadWorker();
  const sender = (await api('/team/auth', {method: 'POST', body: {displayName: 'عباسی'}})).data;
  const m2 = (await api('/team/auth', {method: 'POST', body: {displayName: 'کریمی'}})).data;
  const m3 = (await api('/team/auth', {method: 'POST', body: {displayName: 'موسوی'}})).data;

  const team = (await api('/team/teams', {method: 'POST', token: sender.token, body: {name: 'محصول'}})).data.team;
  const otherTeam = (await api('/team/teams', {method: 'POST', token: sender.token, body: {name: 'فروش'}})).data.team;
  await api('/team/join', {method: 'POST', token: m2.token, body: {inviteCode: team.inviteCode}});
  await api('/team/join', {method: 'POST', token: m3.token, body: {inviteCode: team.inviteCode}});

  await api(`/team/teams/${team.id}/members/${sender.user.id}`, {method: 'PATCH', token: sender.token, body: {isLead: true}});
  await api(`/team/teams/${otherTeam.id}/members/${sender.user.id}`, {method: 'PATCH', token: sender.token, body: {isLead: true}});
  const p1 = (await api(`/team/teams/${team.id}/projects`, {method: 'POST', token: sender.token, body: {name: 'نسخه ۲'}})).data.project;
  const pOther = (await api(`/team/teams/${otherTeam.id}/projects`, {method: 'POST', token: sender.token, body: {name: 'فروش'}})).data.project;

  for (const [u, ep] of [[m2, 'https://fcm.googleapis.com/wp/bm2'], [m3, 'https://fcm.googleapis.com/wp/bm3']]) {
    await api('/team/push', {
      method: 'POST',
      token: u.token,
      body: {subscription: {endpoint: ep, keys: {p256dh: 'c'.repeat(87), auth: 'd'.repeat(22)}}},
    });
  }

  const created = (await api('/team/delegations', {
    method: 'POST',
    token: sender.token,
    body: {teamId: team.id, toTeam: true, title: 'بازبینی', date: '2026-12-14', time: '10:00'},
  })).data;
  const batchId = created.batchId;

  // m2 proposes reschedule on their row
  const m2Row = created.delegations.find(d => d.toUserId === m2.user.id);
  await api(`/team/delegations/${m2Row.id}`, {
    method: 'PATCH',
    token: m2.token,
    body: {rescheduleDate: '2026-12-15', rescheduleTime: '11:00', rescheduleNote: 'جلسه دارم'},
  });

  // Unknown batch -> 404
  assert.equal((await api('/team/delegations/batch/missing-batch', {method: 'PATCH', token: sender.token, body: {title: 'x'}})).status, 404);
  assert.equal((await api('/team/delegations/batch/missing-batch', {method: 'DELETE', token: sender.token})).status, 404);

  // Non-sender cannot PATCH or DELETE batch -> 403
  assert.equal((await api(`/team/delegations/batch/${batchId}`, {method: 'PATCH', token: m2.token, body: {title: 'هک'}})).status, 403);
  assert.equal((await api(`/team/delegations/batch/${batchId}`, {method: 'DELETE', token: m2.token})).status, 403);

  // Invalid cross-team projectId -> 400
  assert.equal((await api(`/team/delegations/batch/${batchId}`, {
    method: 'PATCH',
    token: sender.token,
    body: {projectId: pOther.id},
  })).status, 400);

  // Sender updates batch with new title/time/projectId and clearReschedule
  const pushCountBeforePatch = pushed.length;
  const patched = await api(`/team/delegations/batch/${batchId}`, {
    method: 'PATCH',
    token: sender.token,
    body: {title: 'بازبینی نهایی', date: '2026-12-15', time: '11:00', projectId: p1.id, clearReschedule: true},
  });
  assert.equal(patched.status, 200);
  assert.equal(patched.data.batchId, batchId);
  assert.equal(patched.data.delegations.length, 2);
  for (const d of patched.data.delegations) {
    assert.equal(d.title, 'بازبینی نهایی');
    assert.equal(d.date, '2026-12-15');
    assert.equal(d.time, '11:00');
    assert.equal(d.projectId, p1.id);
    assert.equal(d.projectName, 'نسخه ۲');
    assert.equal(d.rescheduleDate, null);
    assert.equal(d.rescheduleTime, null);
  }
  assert.ok(pushed.length > pushCountBeforePatch);

  // Clearing projectId with null
  const clearedProj = await api(`/team/delegations/batch/${batchId}`, {
    method: 'PATCH',
    token: sender.token,
    body: {projectId: null},
  });
  assert.equal(clearedProj.status, 200);
  for (const d of clearedProj.data.delegations) {
    assert.equal(d.projectId, null);
    assert.equal(d.projectName, null);
    assert.equal(d.projectColor, null);
  }

  // Sender deletes batch
  const pushCountBeforeDelete = pushed.length;
  const deleted = await api(`/team/delegations/batch/${batchId}`, {
    method: 'DELETE',
    token: sender.token,
  });
  assert.equal(deleted.status, 200);
  assert.deepEqual(deleted.data, {ok: true, deleted: 2});
  assert.ok(pushed.length > pushCountBeforeDelete);

  const senderOutbox = (await api('/team/delegations', {token: sender.token})).data.outbox;
  assert.equal(senderOutbox.length, 0);
  assert.equal((await api('/team/delegations', {token: m2.token})).data.inbox.length, 0);
  assert.equal((await api('/team/delegations', {token: m3.token})).data.inbox.length, 0);
});

test('migration-v2.sql upgrades v1 schema cleanly without dropping existing data', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(V1_SCHEMA_SQL);
  const now = '2026-12-01T10:00:00.000Z';
  sqlite.prepare('INSERT INTO users (id, display_name, recovery_hash, created_at) VALUES (?, ?, ?, ?)').run('u1', 'عباسی', 'h1', now);
  sqlite.prepare('INSERT INTO users (id, display_name, recovery_hash, created_at) VALUES (?, ?, ?, ?)').run('u2', 'کریمی', 'h2', now);
  sqlite.prepare('INSERT INTO teams (id, name, created_by, invite_code, created_at) VALUES (?, ?, ?, ?, ?)').run('t1', 'AI', 'u1', 'INV12345', now);
  sqlite.prepare('INSERT INTO team_members (team_id, user_id, joined_at) VALUES (?, ?, ?)').run('t1', 'u1', now);
  sqlite.prepare('INSERT INTO team_members (team_id, user_id, joined_at) VALUES (?, ?, ?)').run('t1', 'u2', now);
  sqlite.prepare(
    'INSERT INTO delegated_tasks (id, team_id, from_user_id, to_user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run('d1', 't1', 'u1', 'u2', 'کار قدیمی', now, now);

  const migrationSql = fs.readFileSync(path.join(__dirname, 'migration-v2.sql'), 'utf8');
  sqlite.exec(migrationSql);

  const memberRow = sqlite.prepare('SELECT is_lead FROM team_members WHERE team_id = ? AND user_id = ?').get('t1', 'u1');
  assert.equal(memberRow.is_lead, 0);

  const taskRow = sqlite.prepare('SELECT id, title, batch_id, project_id, project_name, project_color FROM delegated_tasks WHERE id = ?').get('d1');
  assert.equal(taskRow.title, 'کار قدیمی');
  assert.equal(taskRow.batch_id, null);
  assert.equal(taskRow.project_id, null);

  sqlite.prepare('INSERT INTO team_projects (id, team_id, name, color, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run('p1', 't1', 'پروژه ۱', '#b8d5fa', 'u1', now);
  const projRow = sqlite.prepare('SELECT * FROM team_projects WHERE id = ?').get('p1');
  assert.equal(projRow.name, 'پروژه ۱');
});

test('worker hygiene: batch method check before DB, COALESCE(completed_at), updated_at on project delete, and concurrent push cleanup', async () => {
  const {api, db, pushed} = loadWorker({
    fetchImpl: async (url) => {
      if (String(url).includes('stale-one') || String(url).includes('stale-two')) {
        return new Response(null, {status: 410});
      }
      return new Response(null, {status: 201});
    },
  });

  const sender = (await api('/team/auth', {method: 'POST', body: {displayName: 'مدیر'}})).data;
  const m2 = (await api('/team/auth', {method: 'POST', body: {displayName: 'کریمی'}})).data;
  const m3 = (await api('/team/auth', {method: 'POST', body: {displayName: 'موسوی'}})).data;

  const team = (await api('/team/teams', {method: 'POST', token: sender.token, body: {name: 'فنی'}})).data.team;
  await api('/team/join', {method: 'POST', token: m2.token, body: {inviteCode: team.inviteCode}});
  await api('/team/join', {method: 'POST', token: m3.token, body: {inviteCode: team.inviteCode}});
  await api(`/team/teams/${team.id}/members/${sender.user.id}`, {method: 'PATCH', token: sender.token, body: {isLead: true}});
  const proj = (await api(`/team/teams/${team.id}/projects`, {method: 'POST', token: sender.token, body: {name: 'اسپرینت'}})).data.project;

  // Register valid and stale devices across recipients
  for (const [u, ep] of [
    [m2, 'https://fcm.googleapis.com/wp/stale-one'],
    [m2, 'https://fcm.googleapis.com/wp/live-one'],
    [m3, 'https://fcm.googleapis.com/wp/stale-two'],
  ]) {
    await api('/team/push', {
      method: 'POST',
      token: u.token,
      body: {subscription: {endpoint: ep, keys: {p256dh: 'a'.repeat(87), auth: 'b'.repeat(22)}}},
    });
  }

  // Unsupported method on batch returns 405 even when batchId does not exist
  const badMethod = await api('/team/delegations/batch/nonexistent', {method: 'GET', token: sender.token});
  assert.equal(badMethod.status, 405);

  // Broadcast pushes concurrently to all devices and cleans up both 410 stale devices
  const broadcast = await api('/team/delegations', {
    method: 'POST',
    token: sender.token,
    body: {teamId: team.id, toTeam: true, projectId: proj.id, title: 'گزارش'},
  });
  assert.equal(broadcast.status, 201);
  assert.equal(pushed.length, 3);
  assert.equal(db.sqlite.prepare('SELECT id FROM push_devices WHERE user_id = ?').all(m2.user.id).length, 1);
  assert.equal(db.sqlite.prepare('SELECT id FROM push_devices WHERE user_id = ?').all(m3.user.id).length, 0);

  // Deleting team project bumps updated_at on cleared delegated_tasks
  const beforeRows = db.sqlite.prepare('SELECT id, updated_at FROM delegated_tasks WHERE batch_id = ?').all(broadcast.data.batchId);
  await new Promise(r => setTimeout(r, 15));
  await api(`/team/teams/${team.id}/projects/${proj.id}`, {method: 'DELETE', token: sender.token});
  const afterRows = db.sqlite.prepare('SELECT id, updated_at FROM delegated_tasks WHERE batch_id = ?').all(broadcast.data.batchId);
  for (let i = 0; i < beforeRows.length; i++) {
    assert.notEqual(afterRows[i].updated_at, beforeRows[i].updated_at);
  }

  // Batch PATCH status='done' preserves existing completed_at via COALESCE(completed_at, ?)
  const m2Row = broadcast.data.delegations.find(d => d.toUserId === m2.user.id);
  const m3Row = broadcast.data.delegations.find(d => d.toUserId === m3.user.id);
  await api(`/team/delegations/${m2Row.id}`, {method: 'PATCH', token: m2.token, body: {status: 'done'}});
  const m2DoneFirst = db.sqlite.prepare('SELECT completed_at FROM delegated_tasks WHERE id = ?').get(m2Row.id).completed_at;
  assert.ok(m2DoneFirst);
  await new Promise(r => setTimeout(r, 15));
  await api(`/team/delegations/batch/${broadcast.data.batchId}`, {method: 'PATCH', token: sender.token, body: {status: 'done'}});
  const m2DoneAfter = db.sqlite.prepare('SELECT completed_at FROM delegated_tasks WHERE id = ?').get(m2Row.id).completed_at;
  const m3DoneAfter = db.sqlite.prepare('SELECT completed_at FROM delegated_tasks WHERE id = ?').get(m3Row.id).completed_at;
  assert.equal(m2DoneAfter, m2DoneFirst);
  assert.ok(m3DoneAfter);
  assert.notEqual(m3DoneAfter, m2DoneFirst);
});

test('POST /team/delegations supports selective toUserIds subset batch without sending to self or other members', async () => {
  const {api} = loadWorker();
  const sender = (await api('/team/auth', {method: 'POST', body: {displayName: 'مدیر'}})).data;
  const m2 = (await api('/team/auth', {method: 'POST', body: {displayName: 'عباسی'}})).data;
  const m3 = (await api('/team/auth', {method: 'POST', body: {displayName: 'فاضلی'}})).data;
  const m4 = (await api('/team/auth', {method: 'POST', body: {displayName: 'کریمی'}})).data;
  const outsider = (await api('/team/auth', {method: 'POST', body: {displayName: 'غریبه'}})).data;

  const team = (await api('/team/teams', {method: 'POST', token: sender.token, body: {name: 'هوش مصنوعی'}})).data.team;
  for (const m of [m2, m3, m4]) {
    await api('/team/join', {method: 'POST', token: m.token, body: {inviteCode: team.inviteCode}});
  }

  // Subset of 2 out of 4 members creates one batch containing ONLY those 2 recipients
  const subset = await api('/team/delegations', {
    method: 'POST',
    token: sender.token,
    body: {
      teamId: team.id,
      toUserIds: [m2.user.id, m3.user.id, m2.user.id],
      title: 'جلسه دونفره',
      date: '2026-12-16',
      time: '11:00',
    },
  });
  assert.equal(subset.status, 201);
  assert.ok(subset.data.batchId);
  assert.equal(subset.data.delegations.length, 2);
  assert.deepEqual(subset.data.delegations.map(d => d.toUserId).sort(), [m2.user.id, m3.user.id].sort());
  assert.equal(subset.data.delegations.every(d => d.batchId === subset.data.batchId), true);

  // Excluded 4th member receives nothing; included members receive it
  const m4Del = await api('/team/delegations', {token: m4.token});
  assert.equal(m4Del.data.inbox.length, 0);
  const m2Del = await api('/team/delegations', {token: m2.token});
  assert.equal(m2Del.data.inbox.length, 1);

  // Single-element toUserIds creates non-batch single delegation
  const singleArr = await api('/team/delegations', {
    method: 'POST',
    token: sender.token,
    body: {teamId: team.id, toUserIds: [m4.user.id], title: 'تکی'},
  });
  assert.equal(singleArr.status, 201);
  assert.equal(singleArr.data.batchId, undefined);
  assert.equal(singleArr.data.delegation.batchId, null);
  assert.equal(singleArr.data.delegation.toUserId, m4.user.id);

  // Guards: non-member, sender self, and conflicting fields reject cleanly
  assert.equal((await api('/team/delegations', {
    method: 'POST',
    token: sender.token,
    body: {teamId: team.id, toUserIds: [m2.user.id, outsider.user.id], title: 'خطا'},
  })).status, 403);
  assert.equal((await api('/team/delegations', {
    method: 'POST',
    token: sender.token,
    body: {teamId: team.id, toUserIds: [m2.user.id, sender.user.id], title: 'خودم'},
  })).status, 400);
  assert.equal((await api('/team/delegations', {
    method: 'POST',
    token: sender.token,
    body: {teamId: team.id, toTeam: true, toUserIds: [m2.user.id], title: 'تعارض'},
  })).status, 400);
});

test('POST /ai/parse-task validates input, returns 503 without GEMINI_API_KEY, and parses valid Gemini JSON cleanly', async () => {
  const noKey = loadWorker();
  const r503 = await noKey.api('/ai/parse-task', {method: 'POST', body: {text: 'فردا جلسه'}});
  assert.equal(r503.status, 503);

  const withKey = loadWorker({
    env: {GEMINI_API_KEY: 'gm-test-key'},
    fetchImpl: async url => {
      assert.match(String(url), /generativelanguage\.googleapis\.com/);
      return new Response(JSON.stringify({
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                title: 'جلسه با تیم فنی',
                note: 'بررسی سرور و جدول زمان‌بندی',
                date: '2026-12-16',
                time: '14:30',
                includeSelf: false,
              }),
            }],
          },
        }],
      }), {status: 200, headers: {'Content-Type': 'application/json'}});
    },
  });
  const r400 = await withKey.api('/ai/parse-task', {method: 'POST', body: {text: '   '}});
  assert.equal(r400.status, 400);

  const ok = await withKey.api('/ai/parse-task', {
    method: 'POST',
    body: {text: 'فردا ساعت ۱۴:۳۰ جلسه با تیم فنی درباره بررسی سرور و جدول زمان‌بندی'},
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.ok, true);
  assert.equal(ok.data.title, 'جلسه با تیم فنی');
  assert.equal(ok.data.note, 'بررسی سرور و جدول زمان‌بندی');
  assert.equal(ok.data.date, '2026-12-16');
  assert.equal(ok.data.time, '14:30');
});

test('DELETE /team/teams/:id allows creator to delete team + cascades, and DELETE /team/teams/:id/members/me allows member to leave', async () => {
  const {api} = loadWorker();
  const creator = (await api('/team/auth', {method: 'POST', body: {displayName: 'سازنده'}})).data;
  const member = (await api('/team/auth', {method: 'POST', body: {displayName: 'هم‌تیمی'}})).data;

  const teamA = (await api('/team/teams', {method: 'POST', token: creator.token, body: {name: 'تیم الف'}})).data.team;
  const teamB = (await api('/team/teams', {method: 'POST', token: creator.token, body: {name: 'تیم ب'}})).data.team;
  await api('/team/join', {method: 'POST', token: member.token, body: {inviteCode: teamA.inviteCode}});
  await api('/team/join', {method: 'POST', token: member.token, body: {inviteCode: teamB.inviteCode}});

  await api(`/team/teams/${teamA.id}/members/${creator.user.id}`, {
    method: 'PATCH',
    token: creator.token,
    body: {isLead: true},
  });
  const projA = (await api(`/team/teams/${teamA.id}/projects`, {
    method: 'POST',
    token: creator.token,
    body: {name: 'پروژه آ'},
  })).data.project;

  await api('/team/delegations', {
    method: 'POST',
    token: creator.token,
    body: {teamId: teamA.id, toUserId: member.user.id, projectId: projA.id, title: 'کار تیم الف'},
  });
  await api('/team/delegations', {
    method: 'POST',
    token: creator.token,
    body: {teamId: teamB.id, toUserId: member.user.id, title: 'کار تیم ب'},
  });

  // Creator cannot leave own team; non-creator cannot delete team
  assert.equal((await api(`/team/teams/${teamA.id}/members/me`, {method: 'DELETE', token: creator.token})).status, 400);
  assert.equal((await api(`/team/teams/${teamA.id}`, {method: 'DELETE', token: member.token})).status, 403);

  // Member leaves teamB -> membership & received delegations for teamB are removed, teamB stays for creator
  const leaveRes = await api(`/team/teams/${teamB.id}/members/me`, {method: 'DELETE', token: member.token});
  assert.equal(leaveRes.status, 200);
  assert.equal(leaveRes.data.leftTeamId, teamB.id);
  const memberMeAfterLeave = await api('/team/me', {token: member.token});
  assert.deepEqual(memberMeAfterLeave.data.teams.map(t => t.id), [teamA.id]);
  const creatorMeAfterLeave = await api('/team/me', {token: creator.token});
  assert.equal(creatorMeAfterLeave.data.teams.length, 2);

  // Creator deletes teamA -> teamA, projects, and delegations are deleted for everyone
  const delRes = await api(`/team/teams/${teamA.id}`, {method: 'DELETE', token: creator.token});
  assert.equal(delRes.status, 200);
  assert.equal(delRes.data.deletedTeamId, teamA.id);
  const creatorMeAfterDel = await api('/team/me', {token: creator.token});
  assert.deepEqual(creatorMeAfterDel.data.teams.map(t => t.id), [teamB.id]);
  assert.deepEqual(creatorMeAfterDel.data.teamProjects, []);
  const memberDelAfter = await api('/team/delegations', {token: member.token});
  assert.equal(memberDelAfter.data.inbox.length, 0);
});

test('PATCH delegation supports in_progress transitions, startedAt lifecycle, batch update, and delegation-in-progress push', async () => {
  const {api, pushed} = loadWorker();
  const sender = (await api('/team/auth', {method: 'POST', body: {displayName: 'علی'}})).data;
  const recipient = (await api('/team/auth', {method: 'POST', body: {displayName: 'فاضلی'}})).data;
  const second = (await api('/team/auth', {method: 'POST', body: {displayName: 'عباسی'}})).data;

  const pushReg = await api('/team/push', {
    method: 'POST',
    token: sender.token,
    body: {subscription: {endpoint: 'https://fcm.googleapis.com/wp/sender-prog', keys: {p256dh: 'a'.repeat(87), auth: 'b'.repeat(22)}}},
  });
  assert.equal(pushReg.status, 200);

  const team = (await api('/team/teams', {method: 'POST', token: sender.token, body: {name: 'AI'}})).data.team;
  await api('/team/join', {method: 'POST', token: recipient.token, body: {inviteCode: team.inviteCode}});
  await api('/team/join', {method: 'POST', token: second.token, body: {inviteCode: team.inviteCode}});

  const created = (await api('/team/delegations', {
    method: 'POST',
    token: sender.token,
    body: {teamId: team.id, toUserId: recipient.user.id, title: 'بررسی مدل'},
  })).data.delegation;
  assert.equal(created.status, 'pending');
  assert.equal(created.startedAt, null);

  // Invalid status rejected
  assert.equal((await api(`/team/delegations/${created.id}`, {
    method: 'PATCH',
    token: recipient.token,
    body: {status: 'bogus'},
  })).status, 400);

  // Recipient moves pending -> in_progress -> sets startedAt & sends delegation-in-progress push
  const startRes = await api(`/team/delegations/${created.id}`, {
    method: 'PATCH',
    token: recipient.token,
    body: {status: 'in_progress'},
  });
  assert.equal(startRes.status, 200);
  assert.equal(startRes.data.delegation.status, 'in_progress');
  const firstStartedAt = startRes.data.delegation.startedAt;
  assert.ok(firstStartedAt);
  assert.equal(startRes.data.delegation.completedAt, null);
  assert.equal(pushed.filter(p => p.payload.type === 'delegation-in-progress').length, 1);
  assert.equal(pushed.at(-1).payload.toName, 'فاضلی');
  assert.equal(pushed.at(-1).payload.title, 'بررسی مدل');

  // Idempotent in_progress does not overwrite startedAt or double-push
  const repeatRes = await api(`/team/delegations/${created.id}`, {
    method: 'PATCH',
    token: recipient.token,
    body: {status: 'in_progress'},
  });
  assert.equal(repeatRes.data.delegation.startedAt, firstStartedAt);
  assert.equal(pushed.filter(p => p.payload.type === 'delegation-in-progress').length, 1);

  // Recipient marks in_progress -> done: preserves startedAt, sets completedAt & sends delegation-done
  const doneRes = await api(`/team/delegations/${created.id}`, {
    method: 'PATCH',
    token: recipient.token,
    body: {status: 'done'},
  });
  assert.equal(doneRes.status, 200);
  assert.equal(doneRes.data.delegation.status, 'done');
  assert.equal(doneRes.data.delegation.startedAt, firstStartedAt);
  assert.ok(doneRes.data.delegation.completedAt);
  assert.equal(pushed.filter(p => p.payload.type === 'delegation-done').length, 1);

  // Reversible back to pending: clears startedAt and completedAt
  const backRes = await api(`/team/delegations/${created.id}`, {
    method: 'PATCH',
    token: recipient.token,
    body: {status: 'pending'},
  });
  assert.equal(backRes.status, 200);
  assert.equal(backRes.data.delegation.status, 'pending');
  assert.equal(backRes.data.delegation.startedAt, null);
  assert.equal(backRes.data.delegation.completedAt, null);

  // Batch sender update to in_progress sets startedAt for batch members
  const batchRes = (await api('/team/delegations', {
    method: 'POST',
    token: sender.token,
    body: {teamId: team.id, toTeam: true, title: 'آماده‌سازی گزارش'},
  })).data;
  const batchPatch = await api(`/team/delegations/batch/${batchRes.batchId}`, {
    method: 'PATCH',
    token: sender.token,
    body: {status: 'in_progress'},
  });
  assert.equal(batchPatch.status, 200);
  assert.ok(batchPatch.data.delegations.every(d => d.status === 'in_progress' && Boolean(d.startedAt)));
});

test('migration-v4.sql adds started_at without dropping existing delegations', async () => {
  const sqlite = new DatabaseSync(':memory:');
  const v3DelegatedSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8')
    .replace(/,\r?\n\s*started_at TEXT,/, ',');
  sqlite.exec(v3DelegatedSql);
  const now = '2026-12-01T10:00:00.000Z';
  sqlite.prepare('INSERT INTO users (id, display_name, recovery_hash, created_at) VALUES (?, ?, ?, ?)').run('u1', 'علی', 'h1', now);
  sqlite.prepare('INSERT INTO users (id, display_name, recovery_hash, created_at) VALUES (?, ?, ?, ?)').run('u2', 'فاضلی', 'h2', now);
  sqlite.prepare('INSERT INTO teams (id, name, created_by, invite_code, created_at) VALUES (?, ?, ?, ?, ?)').run('t1', 'AI', 'u1', 'INV12345', now);
  sqlite.prepare(
    'INSERT INTO delegated_tasks (id, team_id, from_user_id, to_user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run('d1', 't1', 'u1', 'u2', 'کار قبلی', now, now);

  sqlite.exec(fs.readFileSync(path.join(__dirname, 'migration-v4.sql'), 'utf8'));
  const row = sqlite.prepare('SELECT id, title, started_at FROM delegated_tasks WHERE id = ?').get('d1');
  assert.equal(row.title, 'کار قبلی');
  assert.equal(row.started_at, null);
});

test('POST /team/auth rejects duplicate normalized display names (409) including legacy rows and recovery backfill', async () => {
  const {api, db} = loadWorker();

  const u1 = await api('/team/auth', {method: 'POST', body: {displayName: 'ابوالفضل عباسی'}});
  assert.equal(u1.status, 201);

  // Normalized variants: Arabic ي, ZWNJ, multiple spaces -> 409 display_name_taken
  for (const variant of ['ابوالفضل  عباسی', 'ابوالفضل\u200cعباسى', '  ابوالفضل عباسی ']) {
    const dup = await api('/team/auth', {method: 'POST', body: {displayName: variant}});
    assert.equal(dup.status, 409);
    assert.equal(dup.data.error, 'display_name_taken');
  }

  // Legacy user with NULL normalized_name is still detected and backfilled
  const now = '2026-12-01T09:00:00.000Z';
  db.sqlite.prepare('INSERT INTO users (id, display_name, normalized_name, recovery_hash, created_at) VALUES (?, ?, NULL, ?, ?)')
    .run('legacy-1', 'سارا رضایی', 'hash-sara', now);
  const dupLegacy = await api('/team/auth', {method: 'POST', body: {displayName: 'سارا\u200cرضايي'}});
  assert.equal(dupLegacy.status, 409);
  assert.equal(dupLegacy.data.error, 'display_name_taken');
  assert.equal(db.sqlite.prepare('SELECT normalized_name FROM users WHERE id = ?').get('legacy-1').normalized_name, 'سارا رضایی');

  // Recovery code login works cleanly and restores same user
  const rec = await api('/team/auth', {method: 'POST', body: {recoveryCode: u1.data.recoveryCode}});
  assert.equal(rec.status, 200);
  assert.equal(rec.data.user.id, u1.data.user.id);
});

test('DELETE /team/account verifies confirmation, transfers multi-member teams, cleans solo teams/delegations/tokens, and frees displayName', async () => {
  const {api, db} = loadWorker();
  const creator = (await api('/team/auth', {method: 'POST', body: {displayName: 'ابوالفضل عباسی'}})).data;
  const teammate = (await api('/team/auth', {method: 'POST', body: {displayName: 'فاضلی'}})).data;

  // Multi-member team created by creator -> should transfer ownership to teammate
  const sharedTeam = (await api('/team/teams', {method: 'POST', token: creator.token, body: {name: 'تیم مشترک'}})).data.team;
  await api('/team/join', {method: 'POST', token: teammate.token, body: {inviteCode: sharedTeam.inviteCode}});
  // Solo team created by creator -> should be deleted completely
  const soloTeam = (await api('/team/teams', {method: 'POST', token: creator.token, body: {name: 'تیم تکی'}})).data.team;

  await api('/team/push', {
    method: 'POST',
    token: creator.token,
    body: {subscription: {endpoint: 'https://fcm.googleapis.com/wp/del-acct', keys: {p256dh: 'a'.repeat(87), auth: 'b'.repeat(22)}}},
  });
  await api('/team/delegations', {
    method: 'POST',
    token: creator.token,
    body: {teamId: sharedTeam.id, toUserId: teammate.user.id, title: 'تسک ارسالی'},
  });
  await api('/team/delegations', {
    method: 'POST',
    token: teammate.token,
    body: {teamId: sharedTeam.id, toUserId: creator.user.id, title: 'تسک دریافتی'},
  });

  // Missing or mismatched confirmText fails safely
  assert.equal((await api('/team/account', {method: 'DELETE', token: creator.token, body: {}})).status, 400);
  assert.equal((await api('/team/account', {method: 'DELETE', token: creator.token, body: {confirmText: 'نام اشتباه'}})).status, 403);

  // Confirm with normalized name (or recovery code) deletes account cleanly
  const delRes = await api('/team/account', {
    method: 'DELETE',
    token: creator.token,
    body: {confirmText: creator.recoveryCode},
  });
  assert.equal(delRes.status, 200);
  assert.equal(delRes.data.deletedUserId, creator.user.id);

  // Token invalidated, user/devices/delegations gone, soloTeam gone, sharedTeam transferred with lead granted
  assert.equal((await api('/team/me', {token: creator.token})).status, 401);
  assert.equal(db.sqlite.prepare('SELECT id FROM teams WHERE id = ?').get(soloTeam.id), undefined);
  const transferred = db.sqlite.prepare('SELECT created_by FROM teams WHERE id = ?').get(sharedTeam.id);
  assert.equal(transferred.created_by, teammate.user.id);
  const successorMember = db.sqlite.prepare('SELECT is_lead FROM team_members WHERE team_id = ? AND user_id = ?')
    .get(sharedTeam.id, teammate.user.id);
  assert.equal(successorMember.is_lead, 1);
  const remainingDelegations = await api('/team/delegations', {token: teammate.token});
  assert.equal(remainingDelegations.data.inbox.length, 0);
  assert.equal(remainingDelegations.data.outbox.length, 0);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS cnt FROM push_devices WHERE user_id = ?').get(creator.user.id).cnt, 0);

  // Freed displayName can now register cleanly again
  const rereg = await api('/team/auth', {method: 'POST', body: {displayName: 'ابوالفضل عباسی'}});
  assert.equal(rereg.status, 201);
  assert.notEqual(rereg.data.user.id, creator.user.id);
});

test('migration-v5.sql adds normalized_name index without failing on existing duplicate display_names', async () => {
  const sqlite = new DatabaseSync(':memory:');
  const v4Sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8')
    .replace(/,\r?\n\s*normalized_name TEXT,/, ',')
    .replace(/CREATE INDEX IF NOT EXISTS idx_users_normalized_name[^\n]*\r?\n?/, '');
  sqlite.exec(v4Sql);
  const now = '2026-12-01T10:00:00.000Z';
  sqlite.prepare('INSERT INTO users (id, display_name, recovery_hash, created_at) VALUES (?, ?, ?, ?)').run('u1', 'ابوالفضل عباسی', 'h1', now);
  sqlite.prepare('INSERT INTO users (id, display_name, recovery_hash, created_at) VALUES (?, ?, ?, ?)').run('u2', 'ابوالفضل عباسی', 'h2', now);

  sqlite.exec(fs.readFileSync(path.join(__dirname, 'migration-v5.sql'), 'utf8'));
  const count = sqlite.prepare('SELECT COUNT(*) AS cnt FROM users WHERE display_name = ?').get('ابوالفضل عباسی').cnt;
  assert.equal(count, 2);
});

test('POST /team/logout, GET/DELETE /team/devices, DELETE member by creator, POST invite-code rotation, and migration-v6 work cleanly', async () => {
  const {api, db, pushed} = loadWorker();

  // Register on phone (device 1) and connect laptop via recovery code (device 2)
  const phone = (await api('/team/auth', {
    method: 'POST',
    body: {displayName: 'مدیر اصلی', label: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1'},
  })).data;
  const laptop = (await api('/team/auth', {
    method: 'POST',
    body: {recoveryCode: phone.recoveryCode, label: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0'},
  })).data;
  const tablet = (await api('/team/auth', {
    method: 'POST',
    body: {recoveryCode: phone.recoveryCode, label: 'iPad Safari'},
  })).data;

  // Register push on each device
  for (const [tok, ep] of [
    [phone.token, 'https://fcm.googleapis.com/wp/phone'],
    [laptop.token, 'https://fcm.googleapis.com/wp/laptop'],
    [tablet.token, 'https://fcm.googleapis.com/wp/tablet'],
  ]) {
    const pr = await api('/team/push', {
      method: 'POST',
      token: tok,
      body: {subscription: {endpoint: ep, keys: {p256dh: 'a'.repeat(87), auth: 'b'.repeat(22)}}},
    });
    assert.equal(pr.status, 200);
  }

  // GET /team/me returns devices with current=true first
  const mePhone = await api('/team/me', {token: phone.token});
  assert.equal(mePhone.status, 200);
  assert.equal(mePhone.data.devices.length, 3);
  assert.equal(mePhone.data.devices[0].current, true);
  assert.equal('tokenHash' in mePhone.data.user, false);

  // Cannot revoke current device via DELETE /team/devices/:id
  const currentId = mePhone.data.devices[0].id;
  assert.equal((await api(`/team/devices/${currentId}`, {method: 'DELETE', token: phone.token})).status, 400);

  // Revoke laptop device remotely -> laptop token returns 401 and laptop push_devices row is deleted
  const laptopEntry = mePhone.data.devices.find(d => !d.current && /Windows/.test(d.label));
  const revRes = await api(`/team/devices/${laptopEntry.id}`, {method: 'DELETE', token: phone.token});
  assert.equal(revRes.status, 200);
  assert.equal(revRes.data.devices.length, 2);
  assert.equal((await api('/team/me', {token: laptop.token})).status, 401);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS cnt FROM push_devices WHERE user_id = ?').get(phone.user.id).cnt, 2);

  // Tablet logs out via POST /team/logout -> tablet token & push removed, phone remains logged in
  const logoutRes = await api('/team/logout', {
    method: 'POST',
    token: tablet.token,
    body: {endpoint: 'https://fcm.googleapis.com/wp/tablet'},
  });
  assert.equal(logoutRes.status, 200);
  assert.equal((await api('/team/me', {token: tablet.token})).status, 401);
  assert.equal((await api('/team/me', {token: phone.token})).status, 200);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS cnt FROM push_devices WHERE user_id = ?').get(phone.user.id).cnt, 1);

  // Team invite code rotation & creator removing a member
  const member = (await api('/team/auth', {method: 'POST', body: {displayName: 'عضو آزمایشی'}})).data;
  await api('/team/push', {
    method: 'POST',
    token: member.token,
    body: {subscription: {endpoint: 'https://fcm.googleapis.com/wp/member-rem', keys: {p256dh: 'c'.repeat(87), auth: 'd'.repeat(22)}}},
  });
  const team = (await api('/team/teams', {method: 'POST', token: phone.token, body: {name: 'فنی'}})).data.team;
  const oldCode = team.inviteCode;
  await api('/team/join', {method: 'POST', token: member.token, body: {inviteCode: oldCode}});

  // Non-creator cannot rotate invite code or remove members; creator cannot remove self
  assert.equal((await api(`/team/teams/${team.id}/invite-code`, {method: 'POST', token: member.token})).status, 403);
  assert.equal((await api(`/team/teams/${team.id}/members/${phone.user.id}`, {method: 'DELETE', token: member.token})).status, 403);
  assert.equal((await api(`/team/teams/${team.id}/members/${phone.user.id}`, {method: 'DELETE', token: phone.token})).status, 400);

  // Rotate invite code -> old code returns 404, new code returns preview 200
  const rotRes = await api(`/team/teams/${team.id}/invite-code`, {method: 'POST', token: phone.token});
  assert.equal(rotRes.status, 200);
  assert.notEqual(rotRes.data.inviteCode, oldCode);
  assert.equal((await api(`/team/invite/${oldCode}`)).status, 404);
  assert.equal((await api(`/team/invite/${rotRes.data.inviteCode}`)).status, 200);

  // Assign task to member, then remove member -> membership & assigned task removed, push team-removed sent
  await api('/team/delegations', {
    method: 'POST',
    token: phone.token,
    body: {teamId: team.id, toUserId: member.user.id, title: 'تسک موقت'},
  });
  const remRes = await api(`/team/teams/${team.id}/members/${member.user.id}`, {
    method: 'DELETE',
    token: phone.token,
  });
  assert.equal(remRes.status, 200);
  assert.ok(pushed.some(p => p.payload.type === 'team-removed' && p.payload.teamId === team.id));
  const memberMe = await api('/team/me', {token: member.token});
  assert.equal(memberMe.data.teams.length, 0);
  const memberDel = await api('/team/delegations', {token: member.token});
  assert.equal(memberDel.data.inbox.length, 0);

  // migration-v6.sql upgrades v5 push_devices table cleanly
  const sqlite = new DatabaseSync(':memory:');
  const v5Sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8')
    .replace(/,\r?\n\s*token_hash TEXT,/, ',');
  sqlite.exec(v5Sql);
  sqlite.prepare('INSERT INTO push_devices (id, user_id, subscription_json, updated_at) VALUES (?, ?, ?, ?)')
    .run('pd1', 'u1', '{}', '2026-12-01T10:00:00.000Z');
  sqlite.exec(fs.readFileSync(path.join(__dirname, 'migration-v6.sql'), 'utf8'));
  const pdRow = sqlite.prepare('SELECT id, token_hash FROM push_devices WHERE id = ?').get('pd1');
  assert.equal(pdRow.token_hash, null);

  // Worker self-heals unmigrated push_devices table automatically on first push/logout
  const unmigrated = loadWorker();
  unmigrated.db.sqlite.exec(`
    DROP TABLE push_devices;
    CREATE TABLE push_devices (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      subscription_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  const uAuto = (await unmigrated.api('/team/auth', {method: 'POST', body: {displayName: 'تست خودکار'}})).data;
  const autoPush = await unmigrated.api('/team/push', {
    method: 'POST',
    token: uAuto.token,
    body: {subscription: {endpoint: 'https://fcm.googleapis.com/wp/auto', keys: {p256dh: 'a'.repeat(87), auth: 'b'.repeat(22)}}},
  });
  assert.equal(autoPush.status, 200);
  const cols = unmigrated.db.sqlite.prepare('PRAGMA table_info(push_devices)').all().map(c => c.name);
  assert.ok(cols.includes('token_hash'));
});

test('GET/PUT /team/sync persists personal data, enforces optimistic version conflicts, isolates users, and cleans up on account delete', async () => {
  const {api, db} = loadWorker();
  const alice = (await api('/team/auth', {method: 'POST', body: {displayName: 'آلیس همگام'}})).data;
  const bob = (await api('/team/auth', {method: 'POST', body: {displayName: 'بابک همگام'}})).data;

  // Unauthenticated access denied
  assert.equal((await api('/team/sync')).status, 401);

  // Initial empty state
  const emptyRes = await api('/team/sync', {token: alice.token});
  assert.equal(emptyRes.status, 200);
  assert.equal(emptyRes.data.version, 0);
  assert.equal(emptyRes.data.data, null);

  // First PUT succeeds as version 1
  const payload1 = {
    tasks: [{id: 1, title: 'تماس با مشتری', date: '2026-12-21', done: false, meta: {}}],
    projects: [{id: 'p1', name: 'فروش', color: '#ffb3ba', parentId: null}],
    dailyReports: {'2026-12-21': {date: '2026-12-21', transcript: '۱ ساعت جلسه', items: [{id: 'ri1', title: 'جلسه', category: 'meetings', units: 4}], updatedAt: '2026-12-21T10:00:00.000Z'}},
    meta: {taskTimes: {'1': '2026-12-21T10:00:00.000Z'}, projectTimes: {p1: '2026-12-21T10:00:00.000Z'}, reportTimes: {'2026-12-21': '2026-12-21T10:00:00.000Z'}, deletedTasks: {}, deletedProjects: {}, deletedReports: {}},
  };
  const put1 = await api('/team/sync', {method: 'PUT', token: alice.token, body: {baseVersion: 0, data: payload1}});
  assert.equal(put1.status, 200);
  assert.equal(put1.data.version, 1);

  // User isolation: Bob still sees empty state
  const bobRes = await api('/team/sync', {token: bob.token});
  assert.equal(bobRes.data.version, 0);
  assert.equal(bobRes.data.data, null);

  // Stale baseVersion returns 409 version_conflict with current data
  const conflict = await api('/team/sync', {method: 'PUT', token: alice.token, body: {baseVersion: 0, data: {tasks: [], projects: [], dailyReports: {}, meta: {}}}});
  assert.equal(conflict.status, 409);
  assert.equal(conflict.data.error, 'version_conflict');
  assert.equal(conflict.data.version, 1);
  assert.equal(conflict.data.data.tasks.length, 1);

  // Account delete cleans up user_sync_state row
  const delRes = await api('/team/account', {method: 'DELETE', token: alice.token, body: {confirmText: 'آلیس همگام'}});
  assert.equal(delRes.status, 200);
  const left = db.sqlite.prepare('SELECT COUNT(*) AS cnt FROM user_sync_state WHERE user_id = ?').get(alice.user.id).cnt;
  assert.equal(left, 0);
});

test('Phase 1 worker: add-members upgrades single->batch preserving status, scoped batch PATCH keeps custom times, recipient reschedule validates date/time, and single DELETE pushes', async () => {
  const {api, pushed} = loadWorker();
  const lead = (await api('/team/auth', {method: 'POST', body: {displayName: 'مدیر فاز۱'}})).data;
  const reza = (await api('/team/auth', {method: 'POST', body: {displayName: 'رضا فاز۱'}})).data;
  const ali = (await api('/team/auth', {method: 'POST', body: {displayName: 'علی فاز۱'}})).data;
  const team = (await api('/team/teams', {method: 'POST', token: lead.token, body: {name: 'محصول'}})).data.team;
  await api('/team/join', {method: 'POST', token: reza.token, body: {inviteCode: team.inviteCode}});
  await api('/team/join', {method: 'POST', token: ali.token, body: {inviteCode: team.inviteCode}});
  await api('/team/push', {method: 'POST', token: reza.token, body: {subscription: {endpoint: 'https://fcm.googleapis.com/wp/reza-p1', keys: {p256dh: 'a'.repeat(87), auth: 'b'.repeat(22)}}}});

  // Create single delegation to Reza and mark in_progress
  const single = (await api('/team/delegations', {
    method: 'POST', token: lead.token,
    body: {teamId: team.id, toUserId: reza.user.id, title: 'تحویل طرح', date: '2026-12-22', time: '10:00', slot: 0},
  })).data.delegation;
  await api(`/team/delegations/${single.id}`, {method: 'PATCH', token: reza.token, body: {status: 'in_progress'}});

  // Recipient reschedule rejects malformed date/time
  const badDate = await api(`/team/delegations/${single.id}`, {method: 'PATCH', token: reza.token, body: {rescheduleDate: 'invalid-date'}});
  assert.equal(badDate.status, 400);
  const badTime = await api(`/team/delegations/${single.id}`, {method: 'PATCH', token: reza.token, body: {rescheduleTime: '25:99'}});
  assert.equal(badTime.status, 400);

  // Upgrade single -> batch by adding Ali (+ duplicate Reza ignored); Reza keeps in_progress!
  const addRes = await api('/team/delegations/add-members', {
    method: 'POST', token: lead.token,
    body: {delegationId: single.id, userIds: [reza.user.id, ali.user.id], date: '2026-12-22', time: '14:00', slot: 1},
  });
  assert.equal(addRes.status, 201);
  assert.ok(addRes.data.batchId);
  assert.equal(addRes.data.added.length, 1);
  assert.equal(addRes.data.delegations.length, 2);
  const rezaRow = addRes.data.delegations.find(d => d.toUserId === reza.user.id);
  const aliRow = addRes.data.delegations.find(d => d.toUserId === ali.user.id);
  assert.equal(rezaRow.status, 'in_progress', 'existing member status must be preserved');
  assert.equal(rezaRow.time, '10:00', 'existing member time must be preserved');
  assert.equal(aliRow.time, '14:00');

  // Scoped batch PATCH: update title for all, time ONLY for Ali (Reza stays 10:00)
  const scoped = await api(`/team/delegations/batch/${addRes.data.batchId}`, {
    method: 'PATCH', token: lead.token,
    body: {title: 'تحویل نهایی', date: '2026-12-23', time: '16:00', slot: 1, scheduleTargetIds: [aliRow.id]},
  });
  assert.equal(scoped.status, 200);
  assert.equal(scoped.data.delegations.find(d => d.id === rezaRow.id).title, 'تحویل نهایی');
  assert.equal(scoped.data.delegations.find(d => d.id === rezaRow.id).time, '10:00');
  assert.equal(scoped.data.delegations.find(d => d.id === aliRow.id).time, '16:00');

  // Empty batch PATCH is a noop and sends no extra update push
  const pushBefore = pushed.length;
  const noopRes = await api(`/team/delegations/batch/${addRes.data.batchId}`, {method: 'PATCH', token: lead.token, body: {}});
  assert.equal(noopRes.status, 200);
  assert.equal(noopRes.data.noop, true);
  assert.equal(pushed.length, pushBefore);

  // Single DELETE sends delegation-deleted push to recipient
  const delRes = await api(`/team/delegations/${rezaRow.id}`, {method: 'DELETE', token: lead.token});
  assert.equal(delRes.status, 200);
  assert.ok(pushed.some(p => p.payload.type === 'delegation-deleted' && p.payload.id === rezaRow.id));
});

test('Phase 4 worker: POST /team/delegations/nudge enforces sender-only, skips done items, enforces cooldown (429), and sends delegation-nudge push', async () => {
  const {api, pushed} = loadWorker();
  const lead = (await api('/team/auth', {method: 'POST', body: {displayName: 'مدیر فاز۴'}})).data;
  const reza = (await api('/team/auth', {method: 'POST', body: {displayName: 'رضا فاز۴'}})).data;
  const team = (await api('/team/teams', {method: 'POST', token: lead.token, body: {name: 'پشتیبانی'}})).data.team;
  await api('/team/join', {method: 'POST', token: reza.token, body: {inviteCode: team.inviteCode}});
  await api('/team/push', {method: 'POST', token: reza.token, body: {subscription: {endpoint: 'https://fcm.googleapis.com/wp/reza-p4', keys: {p256dh: 'c'.repeat(87), auth: 'd'.repeat(22)}}}});

  const d = (await api('/team/delegations', {
    method: 'POST', token: lead.token,
    body: {teamId: team.id, toUserId: reza.user.id, title: 'پاسخ به مشتری', date: '2026-12-22'},
  })).data.delegation;

  // Non-sender cannot nudge
  assert.equal((await api('/team/delegations/nudge', {method: 'POST', token: reza.token, body: {delegationId: d.id}})).status, 403);

  // First nudge succeeds and sends push
  const n1 = await api('/team/delegations/nudge', {method: 'POST', token: lead.token, body: {delegationId: d.id}});
  assert.equal(n1.status, 200);
  assert.equal(n1.data.nudged.length, 1);
  assert.ok(n1.data.nudged[0].lastNudgedAt);
  assert.ok(pushed.some(p => p.payload.type === 'delegation-nudge' && p.payload.id === d.id));

  // Second immediate nudge is rate-limited (429)
  const n2 = await api('/team/delegations/nudge', {method: 'POST', token: lead.token, body: {delegationId: d.id}});
  assert.equal(n2.status, 429);
  assert.equal(n2.data.error, 'nudge_rate_limited');

  // Completed delegation cannot be nudged (400)
  await api(`/team/delegations/${d.id}`, {method: 'PATCH', token: reza.token, body: {status: 'done'}});
  const n3 = await api('/team/delegations/nudge', {method: 'POST', token: lead.token, body: {delegationId: d.id}});
  assert.equal(n3.status, 400);
  assert.equal(n3.data.error, 'already_done');
});

test('subtasks: both sender and recipient can edit/check; first check moves pending -> in_progress; 100% stays open', async () => {
  const {api, pushed} = loadWorker();
  const lead = (await api('/team/auth', {method: 'POST', body: {displayName: 'مدیر زیرتسک'}})).data;
  const reza = (await api('/team/auth', {method: 'POST', body: {displayName: 'رضا اسدی'}})).data;
  const team = (await api('/team/teams', {method: 'POST', token: lead.token, body: {name: 'محصول'}})).data.team;
  await api('/team/join', {method: 'POST', token: reza.token, body: {inviteCode: team.inviteCode}});
  await api('/team/push', {method: 'POST', token: lead.token, body: {subscription: {endpoint: 'https://fcm.googleapis.com/wp/lead-st', keys: {p256dh: 'a'.repeat(87), auth: 'b'.repeat(22)}}}});
  await api('/team/push', {method: 'POST', token: reza.token, body: {subscription: {endpoint: 'https://fcm.googleapis.com/wp/reza-st', keys: {p256dh: 'c'.repeat(87), auth: 'd'.repeat(22)}}}});

  // Sender creates delegation with initial subtasks
  const created = await api('/team/delegations', {
    method: 'POST', token: lead.token,
    body: {
      teamId: team.id,
      toUserId: reza.user.id,
      title: 'آماده‌سازی گزارش',
      date: '2026-12-30',
      subtasks: [
        {id: 's1', title: 'جمع‌آوری داده', done: false},
        {id: 's2', title: 'نوشتن خلاصه', done: false},
      ],
    },
  });
  assert.equal(created.status, 201);
  const d = created.data.delegation;
  assert.equal(d.subtasks.length, 2);
  assert.equal(d.status, 'pending');

  // Recipient checks first subtask & adds a third one -> auto moves pending -> in_progress
  const p1 = await api(`/team/delegations/${d.id}`, {
    method: 'PATCH', token: reza.token,
    body: {
      subtasks: [
        {id: 's1', title: 'جمع‌آوری داده', done: true},
        {id: 's2', title: 'نوشتن خلاصه', done: false},
        {id: 's3', title: 'بازبینی نهایی', done: false},
      ],
    },
  });
  assert.equal(p1.status, 200);
  assert.equal(p1.data.delegation.status, 'in_progress');
  assert.ok(p1.data.delegation.startedAt);
  assert.equal(p1.data.delegation.subtasks[0].done, true);
  assert.equal(p1.data.delegation.subtasks[0].doneBy, 'رضا اسدی');
  assert.ok(p1.data.delegation.subtasks[0].doneAt);
  assert.ok(pushed.some(p => p.payload.type === 'delegation-in-progress' && p.payload.subtaskDone === 1 && p.payload.subtaskTotal === 3));

  // Recipient completes ALL subtasks -> status must STAY in_progress (no auto-close)
  const p2 = await api(`/team/delegations/${d.id}`, {
    method: 'PATCH', token: reza.token,
    body: {
      subtasks: [
        {id: 's1', title: 'جمع‌آوری داده', done: true},
        {id: 's2', title: 'نوشتن خلاصه', done: true},
        {id: 's3', title: 'بازبینی نهایی', done: true},
      ],
    },
  });
  assert.equal(p2.status, 200);
  assert.equal(p2.data.delegation.status, 'in_progress');
  assert.equal(p2.data.delegation.completedAt, null);
  assert.ok(pushed.some(p => p.payload.type === 'delegation-updated' && p.payload.subtaskDone === 3 && p.payload.subtaskTotal === 3));

  // Sender can also update subtasks
  const p3 = await api(`/team/delegations/${d.id}`, {
    method: 'PATCH', token: lead.token,
    body: {
      subtasks: [
        {id: 's1', title: 'جمع‌آوری داده', done: true},
        {id: 's2', title: 'نوشتن خلاصه', done: true},
        {id: 's3', title: 'بازبینی نهایی', done: true},
        {id: 's4', title: 'ارسال به مدیرعامل', done: false},
      ],
    },
  });
  assert.equal(p3.status, 200);
  assert.equal(p3.data.delegation.subtasks.length, 4);

  // Rejects non-array and >40 items
  assert.equal((await api(`/team/delegations/${d.id}`, {method: 'PATCH', token: reza.token, body: {subtasks: 'bad'}})).status, 400);
  assert.equal((await api(`/team/delegations/${d.id}`, {method: 'PATCH', token: reza.token, body: {subtasks: Array.from({length: 41}, (_, i) => ({id: `x${i}`, title: `t${i}`, done: false}))}})).status, 400);
});

test('meeting sessions: shared board, automatic carry-over, self-assign, defer, and lead permissions', async () => {
  const {api} = loadWorker();
  const ceo = (await api('/team/auth', {method: 'POST', body: {displayName: 'مدیرعامل'}})).data;
  const lead = (await api('/team/auth', {method: 'POST', body: {displayName: 'سرتیم'}})).data;
  const mgr = (await api('/team/auth', {method: 'POST', body: {displayName: 'مدیر فروش'}})).data;
  const team = (await api('/team/teams', {method: 'POST', token: ceo.token, body: {name: 'جلسه مدیران'}})).data.team;
  await api('/team/join', {method: 'POST', token: lead.token, body: {inviteCode: team.inviteCode}});
  await api('/team/join', {method: 'POST', token: mgr.token, body: {inviteCode: team.inviteCode}});
  await api(`/team/teams/${team.id}/members/${lead.user.id}`, {method: 'PATCH', token: ceo.token, body: {isLead: true}});

  // Regular member cannot create a session (403)
  assert.equal((await api('/team/meetings', {
    method: 'POST', token: mgr.token,
    body: {teamId: team.id, title: 'جلسه غیرمجاز', meetingDate: '2026-12-22'},
  })).status, 403);

  // CEO creates Session 1
  const s1Res = await api('/team/meetings', {
    method: 'POST', token: ceo.token,
    body: {teamId: team.id, title: 'جلسه ۱ دی', meetingDate: '2026-12-22'},
  });
  assert.equal(s1Res.status, 201);
  const s1 = s1Res.data.session;

  // Create action items: one for mgr, one self-assigned for ceo
  const it1 = (await api(`/team/meetings/${s1.id}/items`, {
    method: 'POST', token: ceo.token,
    body: {
      title: 'گزارش فروش هفتگی',
      toUserId: mgr.user.id,
      date: '2026-12-28',
      subtasks: [{id: 'm1', title: 'استخراج اعداد', done: false}],
    },
  })).data.item;
  const it2 = (await api(`/team/meetings/${s1.id}/items`, {
    method: 'POST', token: ceo.token,
    body: {title: 'بررسی بودجه', toUserId: ceo.user.id, date: '2026-12-28'},
  })).data.item;
  assert.equal(it1.meetingSessionId, s1.id);
  assert.equal(it2.toUserId, ceo.user.id);

  // Regular member can read shared board (canManage=false)
  const boardAsMgr = (await api(`/team/meetings?teamId=${team.id}`, {token: mgr.token})).data;
  assert.equal(boardAsMgr.canManage, false);
  assert.equal(boardAsMgr.items.length, 2);

  // Non-sender lead can update subtasks on meeting item -> auto in_progress
  const leadSub = await api(`/team/delegations/${it1.id}`, {
    method: 'PATCH', token: lead.token,
    body: {subtasks: [{id: 'm1', title: 'استخراج اعداد', done: true}]},
  });
  assert.equal(leadSub.status, 200);
  assert.equal(leadSub.data.delegation.status, 'in_progress');

  // CEO closes own item
  await api(`/team/delegations/${it2.id}`, {method: 'PATCH', token: ceo.token, body: {status: 'done'}});

  // Create Session 2 with carryOver -> only open it1 moves with carryOverCount=1, s1 closes
  const s2Res = await api('/team/meetings', {
    method: 'POST', token: ceo.token,
    body: {teamId: team.id, title: 'جلسه ۸ دی', meetingDate: '2026-12-29', carryOver: true},
  });
  assert.equal(s2Res.status, 201);
  assert.equal(s2Res.data.carriedOverCount, 1);

  const board2 = (await api(`/team/meetings?teamId=${team.id}`, {token: ceo.token})).data;
  assert.equal(board2.activeSessionId, s2Res.data.session.id);
  const oldSess = board2.sessions.find(s => s.id === s1.id);
  assert.equal(oldSess.status, 'closed');
  const carried = board2.items.find(x => x.id === it1.id);
  const closedItem = board2.items.find(x => x.id === it2.id);
  assert.equal(carried.meetingSessionId, s2Res.data.session.id);
  assert.equal(carried.carryOverCount, 1);
  assert.equal(closedItem.meetingSessionId, s1.id);

  // Defer action item by 7 days
  const deferred = await api(`/team/meetings/items/${it1.id}/defer`, {
    method: 'POST', token: ceo.token, body: {},
  });
  assert.equal(deferred.status, 200);
  assert.equal(deferred.data.item.carryOverCount, 2);
  assert.equal(deferred.data.item.date, '2027-01-04');

  // Draft meeting items stay hidden from phone inbox until published
  assert.equal(it1.isPublished, false);
  const inboxBefore = (await api('/team/delegations', {token: mgr.token})).data.inbox;
  assert.equal(inboxBefore.length, 0);

  // One-click publish broadcasts all drafts in the session
  const pubRes = await api(`/team/meetings/${s2Res.data.session.id}/publish`, {
    method: 'POST', token: ceo.token, body: {},
  });
  assert.equal(pubRes.status, 200);
  assert.equal(pubRes.data.publishedCount, 1);
  const inboxAfter = (await api('/team/delegations', {token: mgr.token})).data.inbox;
  assert.equal(inboxAfter.length, 1);
  assert.equal(inboxAfter[0].id, it1.id);
  assert.equal(inboxAfter[0].isPublished, true);

  // Multi-select toUserIds creates 1 draft per recipient sharing a batchId
  const multi = await api(`/team/meetings/${s2Res.data.session.id}/items`, {
    method: 'POST', token: ceo.token,
    body: {title: 'همکاری مشترک', toUserIds: [lead.user.id, mgr.user.id], date: '2027-01-05'},
  });
  assert.equal(multi.status, 201);
  assert.equal(multi.data.items.length, 2);
  assert.ok(multi.data.batchId);
  assert.equal(multi.data.items[0].batchId, multi.data.items[1].batchId);
  assert.equal(multi.data.items[0].isPublished, false);

  // Meeting lead can edit draft title/date/toUserId and delete a draft
  const draftId = multi.data.items[0].id;
  const edited = await api(`/team/delegations/${draftId}`, {
    method: 'PATCH', token: lead.token,
    body: {title: 'همکاری ویرایش‌شده', toUserId: ceo.user.id, date: '2027-01-06'},
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.delegation.title, 'همکاری ویرایش‌شده');
  assert.equal(edited.data.delegation.toUserId, ceo.user.id);
  assert.equal(edited.data.delegation.date, '2027-01-06');

  const delDraft = await api(`/team/delegations/${draftId}`, {method: 'DELETE', token: lead.token});
  assert.equal(delDraft.status, 200);
});



