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

function loadWorker({fetchImpl} = {}) {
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

