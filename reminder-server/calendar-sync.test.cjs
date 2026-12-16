const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const {DatabaseSync} = require('node:sqlite');

function createD1Mock(withMigrationV3Only = false) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  if (withMigrationV3Only) {
    sqlite.exec(fs.readFileSync(path.join(__dirname, 'migration-v3.sql'), 'utf8'));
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

function loadCalendarHarness({configured = true, failTokenRefresh = false, simulate401Once = false} = {}) {
  const googleCalls = [];
  const eventsByCal = new Map();
  let nextCalSeq = 1;
  let nextEvtSeq = 1;
  let currentAccessToken = 'access-initial';
  let did401 = false;

  const mockFetch = async (url, options = {}) => {
    const u = String(url);
    const method = (options.method || 'GET').toUpperCase();
    const headers = options.headers || {};
    const body = options.body ? (typeof options.body === 'string' ? options.body : '') : '';
    googleCalls.push({url: u, method, headers, body});

    if (u.startsWith('https://oauth2.googleapis.com/token')) {
      const params = new URLSearchParams(body);
      if (params.get('grant_type') === 'authorization_code') {
        const payloadB64 = Buffer.from(JSON.stringify({email: 'user@gmail.com'})).toString('base64url');
        return Response.json({
          access_token: currentAccessToken,
          refresh_token: 'refresh-tok-1',
          expires_in: 3600,
          id_token: `hdr.${payloadB64}.sig`,
        });
      }
      if (params.get('grant_type') === 'refresh_token') {
        if (failTokenRefresh) {
          return Response.json({error: 'invalid_grant'}, {status: 400});
        }
        currentAccessToken = 'access-refreshed';
        return Response.json({access_token: currentAccessToken, expires_in: 3600});
      }
    }

    if (u.startsWith('https://oauth2.googleapis.com/revoke')) {
      return Response.json({ok: true});
    }

    if (u.startsWith('https://www.googleapis.com/calendar/v3')) {
      if (simulate401Once && !did401 && headers.Authorization === 'Bearer access-initial') {
        did401 = true;
        return Response.json({error: {code: 401}}, {status: 401});
      }

      if (u.endsWith('/users/me/calendarList') && method === 'GET') {
        return Response.json({items: [...eventsByCal.keys()].map(id => ({id, summary: 'chika'}))});
      }
      if (u.endsWith('/calendars') && method === 'POST') {
        const calId = `cal-${nextCalSeq++}`;
        eventsByCal.set(calId, new Map());
        return Response.json({id: calId, ...JSON.parse(body)});
      }
      const calMetaMatch = /\/calendars\/([^/?]+)$/.exec(u);
      if (calMetaMatch && method === 'GET') {
        const calId = decodeURIComponent(calMetaMatch[1]);
        if (!eventsByCal.has(calId)) return Response.json({}, {status: 404});
        return Response.json({id: calId, summary: 'chika'});
      }
      if (u.includes('/users/me/calendarList/') && method === 'PATCH') {
        return Response.json({ok: true, ...JSON.parse(body)});
      }
      const evListMatch = /\/calendars\/([^/]+)\/events$/.exec(u);
      if (evListMatch && method === 'POST') {
        const calId = decodeURIComponent(evListMatch[1]);
        const evId = `evt-${nextEvtSeq++}`;
        const parsed = JSON.parse(body);
        eventsByCal.get(calId).set(evId, parsed);
        return Response.json({id: evId, ...parsed});
      }
      const evItemMatch = /\/calendars\/([^/]+)\/events\/([^/?]+)$/.exec(u);
      if (evItemMatch) {
        const calId = decodeURIComponent(evItemMatch[1]);
        const evId = decodeURIComponent(evItemMatch[2]);
        const calMap = eventsByCal.get(calId);
        if (!calMap || !calMap.has(evId)) return Response.json({}, {status: 404});
        if (method === 'PATCH') {
          const parsed = JSON.parse(body);
          calMap.set(evId, parsed);
          return Response.json({id: evId, ...parsed});
        }
        if (method === 'DELETE') {
          calMap.delete(evId);
          return new Response(null, {status: 204});
        }
      }
    }

    return new Response(null, {status: 404});
  };

  const source = fs.readFileSync(path.join(__dirname, 'worker.js'), 'utf8')
    .replace(/^import .*;$/gm, '')
    .replace('export default', 'globalThis.router =')
    .replace('export class ReminderDevice', 'globalThis.ReminderDevice = class');

  const context = vm.createContext({
    URL,
    URLSearchParams,
    Request,
    Response,
    Headers,
    AbortSignal,
    TextDecoder,
    TextEncoder,
    btoa,
    atob,
    crypto: globalThis.crypto,
    console,
    Date,
    DurableObject: class {},
    webPush: {generateRequestDetails: () => ({endpoint: 'https://fcm.googleapis.com/wp/t', method: 'POST', headers: {}})},
    fetch: mockFetch,
  });
  vm.runInContext(source, context);

  const db = createD1Mock(true);
  const env = {
    APP_ORIGIN: 'https://hosseinihsa-dev.github.io',
    GOOGLE_CLIENT_ID: configured ? 'g-client-id' : '',
    GOOGLE_CLIENT_SECRET: configured ? 'g-client-secret' : '',
    GOOGLE_STATE_SECRET: 'state-secret-key',
    DB: db,
  };

  async function api(route, {method = 'GET', token, body, origin = env.APP_ORIGIN} = {}) {
    const headers = {};
    if (origin !== null) headers.Origin = origin;
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const req = new Request(`https://worker.test${route}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const res = await context.router.fetch(req, env);
    let data = null;
    if (res.status !== 302 && res.status !== 204) {
      try { data = await res.json(); } catch {}
    }
    return {status: res.status, headers: res.headers, data};
  }

  return {api, db, env, context, googleCalls, eventsByCal};
}

test('calendar OAuth start/callback verifies signed state, stores encrypted tokens, creates chika calendar, and syncs open delegations', async () => {
  const h = loadCalendarHarness();
  const boss = (await h.api('/team/auth', {method: 'POST', body: {displayName: 'مدیر'}})).data;
  const ali = (await h.api('/team/auth', {method: 'POST', body: {displayName: 'علی'}})).data;
  const team = (await h.api('/team/teams', {method: 'POST', token: boss.token, body: {name: 'فنی'}})).data.team;
  await h.api('/team/join', {method: 'POST', token: ali.token, body: {inviteCode: team.inviteCode}});

  // Create an open delegation BEFORE Ali connects Google Calendar
  const futureDate = h.context.todayInTimeZone('Asia/Tehran');
  await h.api('/team/delegations', {
    method: 'POST',
    token: boss.token,
    body: {
      teamId: team.id,
      toUserId: ali.user.id,
      title: 'جلسه مهم',
      note: 'هماهنگی اسپرینت',
      date: futureDate,
      time: '15:30',
      priority: 1,
    },
  });

  // Start OAuth
  const start = await h.api('/calendar/google/start', {
    method: 'POST',
    token: ali.token,
    body: {returnUrl: 'https://hosseinihsa-dev.github.io/karnama/', timeZone: 'Asia/Tehran'},
  });
  assert.equal(start.status, 200);
  const authUrl = new URL(start.data.authUrl);
  assert.equal(authUrl.searchParams.get('scope'), 'openid email https://www.googleapis.com/auth/calendar.app.created');
  const state = authUrl.searchParams.get('state');
  assert.ok(state);

  // Tampered state redirects with error
  const badCb = await h.api(`/calendar/google/callback?code=c1&state=${encodeURIComponent(state + 'x')}`, {origin: null});
  assert.equal(badCb.status, 302);
  assert.match(badCb.headers.get('Location'), /\?gcal=error/);

  // Valid callback without Origin header (from accounts.google.com) succeeds, creates chika calendar, encrypts token, syncs delegation
  const cb = await h.api(`/calendar/google/callback?code=auth-code-1&state=${encodeURIComponent(state)}`, {origin: null});
  assert.equal(cb.status, 302);
  assert.equal(cb.headers.get('Location'), 'https://hosseinihsa-dev.github.io/karnama/?gcal=connected');

  const connRow = h.db.sqlite.prepare('SELECT * FROM calendar_connections WHERE user_id = ?').get(ali.user.id);
  assert.equal(connRow.email, 'user@gmail.com');
  assert.equal(connRow.calendar_id, 'cal-1');
  assert.ok(connRow.refresh_token.startsWith('v1:'), 'refresh token must be AES-GCM encrypted');
  assert.notEqual(connRow.refresh_token, 'refresh-tok-1');

  const calEvents = [...h.eventsByCal.get('cal-1').values()];
  assert.equal(calEvents.length, 1);
  assert.equal(calEvents[0].summary, 'جلسه مهم');
  assert.match(calEvents[0].start.dateTime, new RegExp(`^${futureDate}T15:30:00\\+03:30$`));
  assert.match(calEvents[0].end.dateTime, new RegExp(`^${futureDate}T16:00:00\\+03:30$`));
  assert.match(calEvents[0].description, /از طرف: مدیر/);
  assert.match(calEvents[0].description, /تیم: فنی/);

  const status = await h.api('/calendar/status', {token: ali.token});
  assert.equal(status.status, 200);
  assert.equal(status.data.connected, true);
  assert.equal(status.data.email, 'user@gmail.com');
  assert.equal(status.data.mappedCount, 1);
});

test('personal tasks sync timed/all-day/recurring/done, preserve history when today passes, and delete on tombstone', async () => {
  const h = loadCalendarHarness();
  const me = (await h.api('/team/auth', {method: 'POST', body: {displayName: 'سارا'}})).data;
  const start = await h.api('/calendar/google/start', {
    method: 'POST',
    token: me.token,
    body: {returnUrl: 'https://hosseinihsa-dev.github.io/karnama/'},
  });
  const state = new URL(start.data.authUrl).searchParams.get('state');
  await h.api(`/calendar/google/callback?code=c&state=${encodeURIComponent(state)}`, {origin: null});

  // Sync 3 tasks: timed + explicit duration, untimed all-day, repeating weekly
  const sync1 = await h.api('/calendar/sync', {
    method: 'POST',
    token: me.token,
    body: {
      timeZone: 'Asia/Tehran',
      tasks: [
        {id: '101', title: 'تماس با سید مساعد', date: '2026-12-20', time: '23:45', durationMin: 30, done: false},
        {id: '102', title: 'خرید کتاب', date: '2026-12-21', time: null, done: false},
        {id: '103', title: 'پیاده‌روی', date: '2026-12-20', time: '07:00', rep: 'هر هفته', until: '2027-01-20', done: false},
      ],
      liveIds: ['101', '102', '103'],
    },
  });
  assert.equal(sync1.status, 200);
  assert.equal(sync1.data.synced, 3);
  const events = h.eventsByCal.get('cal-1');
  assert.equal(events.size, 3);

  const e1 = [...events.values()].find(e => e.summary === 'تماس با سید مساعد');
  assert.equal(e1.start.dateTime, '2026-12-20T23:45:00+03:30');
  assert.equal(e1.end.dateTime, '2026-12-21T00:15:00+03:30'); // crosses midnight cleanly!

  const e2 = [...events.values()].find(e => e.summary === 'خرید کتاب');
  assert.deepEqual(e2.start, {date: '2026-12-21'});
  assert.deepEqual(e2.end, {date: '2026-12-22'});

  const e3 = [...events.values()].find(e => e.summary === 'پیاده‌روی');
  assert.deepEqual(e3.recurrence, ['RRULE:FREQ=WEEKLY;UNTIL=20270120T235959Z']);

  // Mark 101 done, keep 102 only in liveIds (simulating past day no longer in tasks slice), remove 103 cleanly
  const callsBeforeUnchanged = h.googleCalls.length;
  const sync2 = await h.api('/calendar/sync', {
    method: 'POST',
    token: me.token,
    body: {
      tasks: [{id: '101', title: 'تماس با سید مساعد', date: '2026-12-20', time: '23:45', durationMin: 30, done: true}],
      liveIds: ['101', '102'],
    },
  });
  assert.equal(sync2.status, 200);
  assert.equal(sync2.data.synced, 1);
  assert.equal(sync2.data.deleted, 1);
  const updated101 = [...events.values()].find(e => e.extendedProperties.private.chikaSourceId === '101');
  assert.equal(updated101.summary, '✓ تماس با سید مساعد');
  assert.equal(updated101.colorId, '8');
  assert.ok([...events.values()].some(e => e.extendedProperties.private.chikaSourceId === '102'), '102 preserved via liveIds');
  assert.equal([...events.values()].some(e => e.extendedProperties.private.chikaSourceId === '103'), false, '103 deleted when removed from liveIds');

  // Re-sending identical state skips Google API writes
  const callsBeforeHashSkip = h.googleCalls.length;
  const sync3 = await h.api('/calendar/sync', {
    method: 'POST',
    token: me.token,
    body: {
      tasks: [{id: '101', title: 'تماس با سید مساعد', date: '2026-12-20', time: '23:45', durationMin: 30, done: true}],
      liveIds: ['101', '102'],
    },
  });
  assert.equal(sync3.data.synced, 0);
  assert.equal(sync3.data.deleted, 0);
  assert.equal(h.googleCalls.length, callsBeforeHashSkip);
});

test('delegation mutations (create, recipient done, sender edit, batch update/delete) sync real-time + handles 401 refresh and disconnect', async () => {
  const h = loadCalendarHarness({simulate401Once: true});
  const boss = (await h.api('/team/auth', {method: 'POST', body: {displayName: 'مدیر'}})).data;
  const reza = (await h.api('/team/auth', {method: 'POST', body: {displayName: 'رضا'}})).data;
  const team = (await h.api('/team/teams', {method: 'POST', token: boss.token, body: {name: 'طراحی'}})).data.team;
  await h.api('/team/join', {method: 'POST', token: reza.token, body: {inviteCode: team.inviteCode}});

  const s = await h.api('/calendar/google/start', {method: 'POST', token: reza.token, body: {}});
  await h.api(`/calendar/google/callback?code=c&state=${encodeURIComponent(new URL(s.data.authUrl).searchParams.get('state'))}`, {origin: null});

  // Create delegation -> triggers 401 refresh transparently and writes event
  const delRes = await h.api('/team/delegations', {
    method: 'POST',
    token: boss.token,
    body: {teamId: team.id, toUserId: reza.user.id, title: 'طراحی بنر', date: '2026-12-22', time: null},
  });
  const delId = delRes.data.delegation.id;
  assert.equal(h.eventsByCal.get('cal-1').size, 1);

  // Recipient marks done -> event updated with ✓ prefix
  await h.api(`/team/delegations/${delId}`, {method: 'PATCH', token: reza.token, body: {status: 'done'}});
  let ev = [...h.eventsByCal.get('cal-1').values()][0];
  assert.equal(ev.summary, '✓ طراحی بنر');

  // Sender deletes delegation -> event removed from Google Calendar
  await h.api(`/team/delegations/${delId}`, {method: 'DELETE', token: boss.token});
  assert.equal(h.eventsByCal.get('cal-1').size, 0);

  // Batch create + batch update + batch delete
  const batchRes = await h.api('/team/delegations', {
    method: 'POST',
    token: boss.token,
    body: {teamId: team.id, toTeam: true, title: 'اسکرام تیم', date: '2026-12-23', time: '10:00'},
  });
  const batchId = batchRes.data.batchId;
  assert.equal(h.eventsByCal.get('cal-1').size, 1);
  await h.api(`/team/delegations/batch/${batchId}`, {method: 'PATCH', token: boss.token, body: {time: '11:30'}});
  ev = [...h.eventsByCal.get('cal-1').values()][0];
  assert.equal(ev.start.dateTime, '2026-12-23T11:30:00+03:30');
  assert.deepEqual(ev.reminders, {
    useDefault: false,
    overrides: [{method: 'popup', minutes: 15}, {method: 'popup', minutes: 0}],
  });
  const listPatch = h.googleCalls.find(c => c.url.includes('/users/me/calendarList/') && c.method === 'PATCH');
  assert.ok(listPatch);
  assert.deepEqual(JSON.parse(listPatch.body).defaultReminders, [{method: 'popup', minutes: 15}]);
  await h.api(`/team/delegations/batch/${batchId}`, {method: 'DELETE', token: boss.token});
  assert.equal(h.eventsByCal.get('cal-1').size, 0);

  // Disconnect cleans tokens & mapping
  const disc = await h.api('/calendar/connection', {method: 'DELETE', token: reza.token});
  assert.equal(disc.status, 200);
  const stAfter = await h.api('/calendar/status', {token: reza.token});
  assert.equal(stAfter.data.connected, false);
});

test('invalid_grant refresh failure surfaces google_revoked without throwing and unconfigured env returns 503', async () => {
  const unconf = loadCalendarHarness({configured: false});
  const u = (await unconf.api('/team/auth', {method: 'POST', body: {displayName: 'ک'}})).data;
  const st = await unconf.api('/calendar/status', {token: u.token});
  assert.equal(st.data.configured, false);
  const start503 = await unconf.api('/calendar/google/start', {method: 'POST', token: u.token, body: {}});
  assert.equal(start503.status, 503);

  const h = loadCalendarHarness({failTokenRefresh: true});
  const me = (await h.api('/team/auth', {method: 'POST', body: {displayName: 'علی'}})).data;
  const start = await h.api('/calendar/google/start', {method: 'POST', token: me.token, body: {}});
  await h.api(`/calendar/google/callback?code=c&state=${encodeURIComponent(new URL(start.data.authUrl).searchParams.get('state'))}`, {origin: null});
  // Expire stored access_token manually
  h.db.sqlite.prepare('UPDATE calendar_connections SET access_expires_at = ? WHERE user_id = ?')
    .run('2000-01-01T00:00:00.000Z', me.user.id);
  const syncRes = await h.api('/calendar/sync', {
    method: 'POST',
    token: me.token,
    body: {tasks: [{id: '1', title: 'تست', date: '2026-12-20'}], liveIds: ['1']},
  });
  assert.equal(syncRes.status, 401);
  assert.equal(syncRes.data.lastError, 'google_revoked');
  const stAfter = await h.api('/calendar/status', {token: me.token});
  assert.equal(stAfter.data.connected, false);
  assert.equal(stAfter.data.lastError, 'google_revoked');
});
