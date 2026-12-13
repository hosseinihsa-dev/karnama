import { DurableObject } from 'cloudflare:workers';
import webPush from 'web-push';

const leadMs = 15 * 60_000;
const shortLeadMs = 5 * 60_000;
const dayMs = 86_400_000;
const MAX_BODY_BYTES = 16384;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const json = (data, status = 200) => Response.json(data, {status});

function nextReminder(schedule, now = Date.now()) {
  let next;
  for (const due of schedule.pending) {
    if (due <= now) continue;
    const minutes = !schedule.sent.includes(due) && due - now > shortLeadMs ? 15 : 5;
    const at = due - (minutes === 15 ? leadMs : shortLeadMs);
    if (!next || at < next.at) next = {due, minutes, at};
  }
  return next;
}

function scheduleStatus(schedule, diagnostic) {
  const next = schedule && nextReminder(schedule);
  return {next:next?.due ?? null, nextAt:next?.at ?? null, pending:schedule?.pending.length ?? 0, diagnostic};
}

function validSubscription(subscription) {
  if (typeof subscription?.endpoint !== 'string' || subscription.endpoint.length > 2048) return false;
  const endpoint = URL.parse(subscription.endpoint);
  return endpoint?.origin === 'https://fcm.googleapis.com'
    && !endpoint.username && !endpoint.password && !endpoint.search && !endpoint.hash
    && /^\/(?:fcm\/send|wp)\/[A-Za-z0-9_:-]+$/.test(endpoint.pathname)
    && /^[\w-]{87}$/.test(subscription.keys?.p256dh)
    && /^[\w-]{22}$/.test(subscription.keys?.auth);
}

function validTeamSubscription(subscription) {
  if (typeof subscription?.endpoint !== 'string' || subscription.endpoint.length > 2048) return false;
  const endpoint = URL.parse(subscription.endpoint);
  return endpoint?.protocol === 'https:'
    && !endpoint.username && !endpoint.password && Boolean(endpoint.hostname)
    && typeof subscription.keys?.p256dh === 'string'
    && /^[A-Za-z0-9+/_-]{80,100}={0,2}$/.test(subscription.keys.p256dh)
    && typeof subscription.keys?.auth === 'string'
    && /^[A-Za-z0-9+/_-]{20,32}={0,2}$/.test(subscription.keys.auth);
}

async function readJsonBody(request, maxBytes = MAX_BODY_BYTES) {
  if (Number(request.headers.get('Content-Length')) > maxBytes) return {ok: false, status: 413};
  if (!request.body) return {ok: false, status: 400};
  const reader = request.body.getReader();
  try {
    const decoder = new TextDecoder();
    let bytes = 0;
    let body = '';
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        return {ok: false, status: 413};
      }
      body += decoder.decode(value, {stream: true});
    }
    return {ok: true, data: JSON.parse(body + decoder.decode())};
  } catch {
    return {ok: false, status: 400};
  }
}

async function sendPushNotification(subscription, payload, env, {TTL = 60, urgency = 'high', timeoutMs = 5000} = {}) {
  const {VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY} = env;
  const details = webPush.generateRequestDetails(subscription, JSON.stringify(payload), {
    vapidDetails: {subject: VAPID_SUBJECT, publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY},
    TTL,
    urgency,
  });
  const headers = new Headers(details.headers);
  headers.delete('Content-Length');
  return fetch(details.endpoint, {
    method: details.method,
    headers,
    body: details.body,
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutMs),
  });
}

async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(String(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

function randomHex(byteLength = 32) {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

function randomCode(length = 8) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, b => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

function formatDelegation(row) {
  return {
    id: row.id,
    batchId: row.batch_id || null,
    teamId: row.team_id,
    teamName: row.team_name,
    fromUserId: row.from_user_id,
    fromName: row.from_name,
    toUserId: row.to_user_id,
    toName: row.to_name,
    projectId: row.project_id || null,
    projectName: row.project_name || null,
    projectColor: row.project_color || null,
    title: row.title,
    note: row.note || '',
    date: row.date || null,
    time: row.time || null,
    slot: row.slot ?? null,
    priority: row.priority ?? 2,
    status: row.status || 'pending',
    rescheduleDate: row.reschedule_date || null,
    rescheduleTime: row.reschedule_time || null,
    rescheduleNote: row.reschedule_note || null,
    rescheduleAt: row.reschedule_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at || null,
  };
}

const DELEGATION_SELECT = `
  SELECT dt.*, t.name AS team_name, fu.display_name AS from_name, tu.display_name AS to_name
  FROM delegated_tasks dt
  JOIN teams t ON t.id = dt.team_id
  JOIN users fu ON fu.id = dt.from_user_id
  JOIN users tu ON tu.id = dt.to_user_id
`;

async function getDelegationById(db, id) {
  return db.prepare(`${DELEGATION_SELECT} WHERE dt.id = ?`).bind(id).first();
}

async function getDelegationsByBatchId(db, batchId) {
  const {results} = await db.prepare(`${DELEGATION_SELECT} WHERE dt.batch_id = ? ORDER BY dt.rowid ASC`)
    .bind(batchId).all();
  return results || [];
}

function decodeRouteParam(raw) {
  try {
    const value = decodeURIComponent(raw);
    return value ? {ok: true, value} : {ok: false};
  } catch {
    return {ok: false};
  }
}

async function resolveTeamProject(db, teamId, rawProjectId) {
  if (rawProjectId === undefined) return {ok: true, provided: false};
  if (rawProjectId === null || rawProjectId === '') return {ok: true, provided: true, project: null};
  if (typeof rawProjectId !== 'string' || !rawProjectId.trim()) return {ok: false};
  const project = await db.prepare('SELECT id, name, color FROM team_projects WHERE id = ? AND team_id = ?')
    .bind(rawProjectId.trim(), teamId).first();
  if (!project) return {ok: false};
  return {ok: true, provided: true, project};
}

async function authenticateTeamUser(request, db) {
  const match = /^Bearer\s+([A-Za-z0-9._-]+)$/.exec(request.headers.get('Authorization') || '');
  if (!match) return null;
  const tokenHash = await sha256Hex(match[1]);
  const row = await db.prepare(
    'SELECT u.id, u.display_name, u.created_at FROM user_tokens ut JOIN users u ON u.id = ut.user_id WHERE ut.token_hash = ?'
  ).bind(tokenHash).first();
  if (!row) return null;
  return {id: row.id, displayName: row.display_name, createdAt: row.created_at};
}

async function pushToUserDevices(db, env, userIds, payload) {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return;
  const uniqueIds = [...new Set((Array.isArray(userIds) ? userIds : [userIds]).filter(Boolean))];
  if (!uniqueIds.length) return;
  const pushEnv = {
    ...env,
    VAPID_SUBJECT: env.VAPID_SUBJECT || 'mailto:noreply@karnama.app',
  };
  const devices = [];
  for (let i = 0; i < uniqueIds.length; i += 50) {
    const chunk = uniqueIds.slice(i, i + 50);
    const placeholders = chunk.map(() => '?').join(', ');
    const {results} = await db.prepare(
      `SELECT id, subscription_json FROM push_devices WHERE user_id IN (${placeholders})`
    ).bind(...chunk).all();
    if (results?.length) devices.push(...results);
  }
  const results = await Promise.allSettled(devices.map(async device => {
    const subscription = JSON.parse(device.subscription_json);
    const response = await sendPushNotification(subscription, payload, pushEnv, {TTL: 86400, urgency: 'high'});
    return {deviceId: device.id, status: response?.status};
  }));
  const staleIds = [];
  for (const res of results) {
    if (res.status === 'fulfilled') {
      if ([404, 410].includes(res.value.status)) staleIds.push(res.value.deviceId);
    } else {
      console.error('team push failed', res.reason?.name || 'Error');
    }
  }
  for (let i = 0; i < staleIds.length; i += 50) {
    const chunk = staleIds.slice(i, i + 50);
    const placeholders = chunk.map(() => '?').join(', ');
    await db.prepare(`DELETE FROM push_devices WHERE id IN (${placeholders})`).bind(...chunk).run();
  }
}

async function handleTeamAuth(request, db) {
  if (request.method !== 'POST') return json({}, 405);
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return json({}, parsed.status);
  const body = parsed.data || {};
  const label = typeof body.label === 'string' ? body.label.trim().slice(0, 60) : null;
  const now = new Date().toISOString();

  if (typeof body.recoveryCode === 'string' && body.recoveryCode.trim()) {
    const recoveryHash = await sha256Hex(body.recoveryCode.trim().toUpperCase());
    const user = await db.prepare('SELECT id, display_name, created_at FROM users WHERE recovery_hash = ?')
      .bind(recoveryHash).first();
    if (!user) return json({error: 'invalid_recovery_code'}, 401);
    const token = randomHex(32);
    const tokenHash = await sha256Hex(token);
    await db.prepare('INSERT INTO user_tokens (token_hash, user_id, label, created_at) VALUES (?, ?, ?, ?)')
      .bind(tokenHash, user.id, label, now).run();
    return json({user: {id: user.id, displayName: user.display_name, createdAt: user.created_at}, token});
  }

  const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
  if (!displayName || displayName.length > 60) return json({error: 'invalid_display_name'}, 400);

  const userId = crypto.randomUUID();
  const rawCode = randomCode(8);
  const recoveryCode = `KRN-${rawCode.slice(0, 4)}-${rawCode.slice(4)}`;
  const recoveryHash = await sha256Hex(recoveryCode);
  const token = randomHex(32);
  const tokenHash = await sha256Hex(token);

  await db.prepare('INSERT INTO users (id, display_name, recovery_hash, created_at) VALUES (?, ?, ?, ?)')
    .bind(userId, displayName, recoveryHash, now).run();
  await db.prepare('INSERT INTO user_tokens (token_hash, user_id, label, created_at) VALUES (?, ?, ?, ?)')
    .bind(tokenHash, userId, label, now).run();

  return json({
    user: {id: userId, displayName, createdAt: now},
    token,
    recoveryCode,
  }, 201);
}

function parseValidDate(value) {
  if (value === undefined || value === null) return {ok: true, value: null};
  if (typeof value !== 'string') return {ok: false};
  const trimmed = value.trim();
  if (!trimmed) return {ok: true, value: null};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return {ok: false};
  const [y, m, d] = trimmed.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) return {ok: false};
  return {ok: true, value: trimmed};
}

function parseValidTime(value) {
  if (value === undefined || value === null) return {ok: true, value: null};
  if (typeof value !== 'string') return {ok: false};
  const trimmed = value.trim();
  if (!trimmed) return {ok: true, value: null};
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(trimmed)) return {ok: false};
  return {ok: true, value: trimmed};
}

function parseValidSlot(value) {
  if (value === undefined || value === null) return {ok: true, value: null};
  if (!Number.isSafeInteger(value) || value < 0 || value > 2) return {ok: false};
  return {ok: true, value};
}

async function handleTeamMe(request, db, user) {
  if (request.method !== 'GET') return json({}, 405);
  const {results: rows} = await db.prepare(
    `SELECT t.id AS team_id, t.name AS team_name, t.created_by, t.invite_code, t.created_at AS team_created_at,
            u.id AS user_id, u.display_name, tm.is_lead, tm.joined_at
     FROM team_members my
     JOIN teams t ON t.id = my.team_id
     JOIN team_members tm ON tm.team_id = t.id
     JOIN users u ON u.id = tm.user_id
     WHERE my.user_id = ?
     ORDER BY t.created_at ASC, tm.joined_at ASC`
  ).bind(user.id).all();

  const {results: projectRows} = await db.prepare(
    `SELECT tp.id, tp.team_id, t.name AS team_name, tp.name, tp.color, tp.created_by, tp.created_at
     FROM team_members my
     JOIN teams t ON t.id = my.team_id
     JOIN team_projects tp ON tp.team_id = t.id
     WHERE my.user_id = ?
     ORDER BY tp.created_at ASC, tp.name ASC`
  ).bind(user.id).all();

  const teamsMap = new Map();
  const teammates = [];
  for (const r of rows || []) {
    let team = teamsMap.get(r.team_id);
    if (!team) {
      team = {
        id: r.team_id,
        name: r.team_name,
        createdBy: r.created_by,
        inviteCode: r.invite_code,
        createdAt: r.team_created_at,
        members: [],
      };
      teamsMap.set(r.team_id, team);
    }
    team.members.push({
      userId: r.user_id,
      displayName: r.display_name,
      isLead: Boolean(r.is_lead),
      joinedAt: r.joined_at,
    });
    if (r.user_id !== user.id) {
      teammates.push({
        userId: r.user_id,
        displayName: r.display_name,
        teamId: r.team_id,
        teamName: r.team_name,
      });
    }
  }

  const teamProjects = (projectRows || []).map(r => ({
    id: r.id,
    teamId: r.team_id,
    teamName: r.team_name,
    name: r.name,
    color: r.color,
    createdBy: r.created_by,
    createdAt: r.created_at,
  }));

  return json({user, teams: Array.from(teamsMap.values()), teammates, teamProjects});
}

async function handleTeamCreate(request, db, user) {
  if (request.method !== 'POST') return json({}, 405);
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return json({}, parsed.status);
  const name = typeof parsed.data?.name === 'string' ? parsed.data.name.trim() : '';
  if (!name || name.length > 80) return json({error: 'invalid_team_name'}, 400);

  const id = crypto.randomUUID();
  const inviteCode = randomCode(8);
  const now = new Date().toISOString();

  await db.prepare('INSERT INTO teams (id, name, created_by, invite_code, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(id, name, user.id, inviteCode, now).run();
  await db.prepare('INSERT INTO team_members (team_id, user_id, is_lead, joined_at) VALUES (?, ?, 0, ?)')
    .bind(id, user.id, now).run();

  return json({team: {id, name, createdBy: user.id, inviteCode, createdAt: now}}, 201);
}

async function handleTeamMemberUpdate(request, db, user, teamId, targetUserId) {
  if (request.method !== 'PATCH') return json({}, 405);
  const team = await db.prepare('SELECT id, created_by FROM teams WHERE id = ?').bind(teamId).first();
  if (!team) return json({error: 'team_not_found'}, 404);
  if (team.created_by !== user.id) return json({error: 'forbidden'}, 403);

  const member = await db.prepare('SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ?')
    .bind(teamId, targetUserId).first();
  if (!member) return json({error: 'member_not_found'}, 404);

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return json({}, parsed.status);
  if (typeof parsed.data?.isLead !== 'boolean') return json({error: 'invalid_is_lead'}, 400);

  const isLead = parsed.data.isLead;
  await db.prepare('UPDATE team_members SET is_lead = ? WHERE team_id = ? AND user_id = ?')
    .bind(isLead ? 1 : 0, teamId, targetUserId).run();

  return json({member: {teamId, userId: targetUserId, isLead}});
}

async function handleTeamProjectsCreate(request, db, user, teamId) {
  if (request.method !== 'POST') return json({}, 405);
  const team = await db.prepare('SELECT id, name FROM teams WHERE id = ?').bind(teamId).first();
  if (!team) return json({error: 'team_not_found'}, 404);

  const member = await db.prepare('SELECT is_lead FROM team_members WHERE team_id = ? AND user_id = ?')
    .bind(teamId, user.id).first();
  if (!member || Number(member.is_lead) !== 1) return json({error: 'forbidden'}, 403);

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return json({}, parsed.status);
  const name = typeof parsed.data?.name === 'string' ? parsed.data.name.trim() : '';
  if (!name || name.length > 100) return json({error: 'invalid_project_name'}, 400);

  const rawColor = typeof parsed.data?.color === 'string' ? parsed.data.color.trim() : '';
  const color = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : '#b8d5fa';
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.prepare(
    'INSERT INTO team_projects (id, team_id, name, color, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(id, teamId, name, color, user.id, now).run();

  return json({
    project: {
      id,
      teamId,
      teamName: team.name,
      name,
      color,
      createdBy: user.id,
      createdAt: now,
    },
  }, 201);
}

async function handleTeamProjectItem(request, db, user, teamId, projectId) {
  if (request.method !== 'DELETE') return json({}, 405);
  const team = await db.prepare('SELECT id FROM teams WHERE id = ?').bind(teamId).first();
  if (!team) return json({error: 'team_not_found'}, 404);

  const member = await db.prepare('SELECT is_lead FROM team_members WHERE team_id = ? AND user_id = ?')
    .bind(teamId, user.id).first();
  if (!member || Number(member.is_lead) !== 1) return json({error: 'forbidden'}, 403);

  const project = await db.prepare('SELECT id FROM team_projects WHERE id = ? AND team_id = ?')
    .bind(projectId, teamId).first();
  if (!project) return json({error: 'not_found'}, 404);

  const now = new Date().toISOString();
  await db.prepare(
    'UPDATE delegated_tasks SET project_id = NULL, project_name = NULL, project_color = NULL, updated_at = ? WHERE team_id = ? AND project_id = ?'
  ).bind(now, teamId, projectId).run();
  await db.prepare('DELETE FROM team_projects WHERE id = ? AND team_id = ?')
    .bind(projectId, teamId).run();

  return json({ok: true});
}

async function handleTeamInvitePreview(request, db, rawCode) {
  if (request.method !== 'GET') return json({}, 405);
  let inviteCode;
  try {
    inviteCode = decodeURIComponent(rawCode).trim().toUpperCase();
  } catch {
    return json({error: 'invalid_invite_code'}, 400);
  }
  if (!inviteCode) return json({error: 'invalid_invite_code'}, 400);

  const row = await db.prepare(
    `SELECT t.invite_code, t.name, COUNT(tm.user_id) AS member_count
     FROM teams t
     LEFT JOIN team_members tm ON tm.team_id = t.id
     WHERE t.invite_code = ?
     GROUP BY t.id`
  ).bind(inviteCode).first();
  if (!row) return json({error: 'invalid_invite_code'}, 404);

  return json({
    inviteCode: row.invite_code,
    teamName: row.name,
    memberCount: Number(row.member_count) || 0,
  });
}

async function handleTeamJoin(request, db, env, user) {
  if (request.method !== 'POST') return json({}, 405);
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return json({}, parsed.status);
  const inviteCode = typeof parsed.data?.inviteCode === 'string' ? parsed.data.inviteCode.trim().toUpperCase() : '';
  if (!inviteCode) return json({error: 'invalid_invite_code'}, 400);

  const team = await db.prepare('SELECT id, name, created_by, invite_code, created_at FROM teams WHERE invite_code = ?')
    .bind(inviteCode).first();
  if (!team) return json({error: 'team_not_found'}, 404);

  const existing = await db.prepare('SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ?')
    .bind(team.id, user.id).first();
  const now = new Date().toISOString();
  const insertResult = await db.prepare('INSERT OR IGNORE INTO team_members (team_id, user_id, joined_at) VALUES (?, ?, ?)')
    .bind(team.id, user.id, now).run();
  const inserted = !existing && (insertResult?.meta?.changes ?? 1) > 0;
  if (inserted) {
    const {results: otherMembers} = await db.prepare('SELECT user_id FROM team_members WHERE team_id = ? AND user_id != ?')
      .bind(team.id, user.id).all();
    await pushToUserDevices(db, env, (otherMembers || []).map(m => m.user_id), {
      type: 'team-joined',
      teamId: team.id,
      teamName: team.name,
      memberName: user.displayName,
    });
  }

  return json({
    team: {
      id: team.id,
      name: team.name,
      createdBy: team.created_by,
      inviteCode: team.invite_code,
      createdAt: team.created_at,
    },
    alreadyMember: !inserted,
  });
}

async function handleTeamPush(request, db, user) {
  if (request.method === 'POST') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return json({}, parsed.status);
    const subscription = parsed.data?.subscription;
    if (!validTeamSubscription(subscription)) return json({error: 'invalid_subscription'}, 400);

    const id = await sha256Hex(`${user.id}:${subscription.endpoint}`);
    const now = new Date().toISOString();
    await db.prepare(
      `INSERT INTO push_devices (id, user_id, subscription_json, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET subscription_json = excluded.subscription_json, updated_at = excluded.updated_at`
    ).bind(id, user.id, JSON.stringify(subscription), now).run();
    return json({ok: true, id});
  }

  if (request.method === 'DELETE') {
    let endpoint = '';
    if (request.body) {
      const parsed = await readJsonBody(request);
      if (!parsed.ok) return json({}, parsed.status);
      endpoint = parsed.data?.endpoint || parsed.data?.subscription?.endpoint || '';
    }
    if (typeof endpoint === 'string' && endpoint) {
      const id = await sha256Hex(`${user.id}:${endpoint}`);
      await db.prepare('DELETE FROM push_devices WHERE id = ? AND user_id = ?').bind(id, user.id).run();
    } else {
      await db.prepare('DELETE FROM push_devices WHERE user_id = ?').bind(user.id).run();
    }
    return json({ok: true});
  }

  return json({}, 405);
}

async function handleDelegationsCollection(request, db, env, user) {
  if (request.method === 'GET') {
    const {results: inboxRows} = await db.prepare(`${DELEGATION_SELECT} WHERE dt.to_user_id = ? ORDER BY dt.created_at DESC`)
      .bind(user.id).all();
    const {results: outboxRows} = await db.prepare(`${DELEGATION_SELECT} WHERE dt.from_user_id = ? ORDER BY dt.created_at DESC`)
      .bind(user.id).all();
    return json({
      inbox: (inboxRows || []).map(formatDelegation),
      outbox: (outboxRows || []).map(formatDelegation),
    });
  }

  if (request.method === 'POST') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return json({}, parsed.status);
    const body = parsed.data || {};
    const teamId = typeof body.teamId === 'string' ? body.teamId.trim() : '';
    const toTeam = body.toTeam === true;
    const toUserId = typeof body.toUserId === 'string' ? body.toUserId.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!teamId || !title || title.length > 500 || (!toTeam && !toUserId)) {
      return json({error: 'invalid_delegation'}, 400);
    }

    const senderMember = await db.prepare('SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ?')
      .bind(teamId, user.id).first();
    if (!senderMember) return json({error: 'not_team_member'}, 403);
    if (!toTeam) {
      const recipientMember = await db.prepare('SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ?')
        .bind(teamId, toUserId).first();
      if (!recipientMember) return json({error: 'not_team_member'}, 403);
    }

    const note = typeof body.note === 'string' ? body.note.slice(0, 2000) : '';
    const parsedDate = parseValidDate(body.date);
    if (!parsedDate.ok) return json({error: 'invalid_date'}, 400);
    const parsedTime = parseValidTime(body.time);
    if (!parsedTime.ok) return json({error: 'invalid_time'}, 400);
    const parsedSlot = parseValidSlot(body.slot);
    if (!parsedSlot.ok) return json({error: 'invalid_slot'}, 400);
    const date = parsedDate.value;
    const time = parsedTime.value;
    const slot = parsedSlot.value;
    const priority = body.priority === undefined ? 2 : body.priority;
    if (!Number.isSafeInteger(priority) || priority < 1 || priority > 3) return json({error: 'invalid_priority'}, 400);

    const projectRes = await resolveTeamProject(db, teamId, body.projectId);
    if (!projectRes.ok) return json({error: 'invalid_project'}, 400);
    const projectId = projectRes.project?.id || null;
    const projectName = projectRes.project?.name || null;
    const projectColor = projectRes.project?.color || null;
    const now = new Date().toISOString();

    if (toTeam) {
      const {results: otherMembers} = await db.prepare(
        'SELECT user_id FROM team_members WHERE team_id = ? AND user_id != ? ORDER BY joined_at ASC'
      ).bind(teamId, user.id).all();
      if (!otherMembers?.length) return json({error: 'no_other_members'}, 400);

      const batchId = crypto.randomUUID();
      for (const m of otherMembers) {
        const id = crypto.randomUUID();
        await db.prepare(
          `INSERT INTO delegated_tasks
           (id, team_id, batch_id, from_user_id, to_user_id, project_id, project_name, project_color, title, note, date, time, slot, priority, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
        ).bind(
          id, teamId, batchId, user.id, m.user_id, projectId, projectName, projectColor,
          title, note, date, time, slot, priority, now, now
        ).run();
      }

      const delegations = (await getDelegationsByBatchId(db, batchId)).map(formatDelegation);
      await Promise.allSettled(delegations.map(d => pushToUserDevices(db, env, [d.toUserId], {
        type: 'delegation',
        id: d.id,
        batchId,
        fromName: d.fromName,
        toName: d.toName,
        title: d.title,
        teamName: d.teamName,
      })));
      return json({batchId, delegations, delegation: delegations[0]}, 201);
    }

    const id = crypto.randomUUID();
    await db.prepare(
      `INSERT INTO delegated_tasks
       (id, team_id, batch_id, from_user_id, to_user_id, project_id, project_name, project_color, title, note, date, time, slot, priority, status, created_at, updated_at)
       VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    ).bind(
      id, teamId, user.id, toUserId, projectId, projectName, projectColor,
      title, note, date, time, slot, priority, now, now
    ).run();

    const row = await getDelegationById(db, id);
    const delegation = formatDelegation(row);
    await pushToUserDevices(db, env, [toUserId], {
      type: 'delegation',
      id: delegation.id,
      fromName: delegation.fromName,
      toName: delegation.toName,
      title: delegation.title,
      teamName: delegation.teamName,
    });
    return json({delegation}, 201);
  }

  return json({}, 405);
}

const RECIPIENT_FORBIDDEN_FIELDS = ['title', 'note', 'date', 'time', 'slot', 'priority', 'clearReschedule', 'teamId', 'toUserId', 'projectId'];

async function validateSenderPatchFields(db, body, teamId) {
  const sets = [];
  const binds = [];

  if (body.title !== undefined) {
    if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 500) {
      return {ok: false, error: 'invalid_title'};
    }
    sets.push('title = ?');
    binds.push(body.title.trim());
  }
  if (body.note !== undefined) {
    sets.push('note = ?');
    binds.push(typeof body.note === 'string' ? body.note.slice(0, 2000) : '');
  }
  if (body.date !== undefined) {
    const parsedDate = parseValidDate(body.date);
    if (!parsedDate.ok) return {ok: false, error: 'invalid_date'};
    sets.push('date = ?');
    binds.push(parsedDate.value);
  }
  if (body.time !== undefined) {
    const parsedTime = parseValidTime(body.time);
    if (!parsedTime.ok) return {ok: false, error: 'invalid_time'};
    sets.push('time = ?');
    binds.push(parsedTime.value);
  }
  if (body.slot !== undefined) {
    const parsedSlot = parseValidSlot(body.slot);
    if (!parsedSlot.ok) return {ok: false, error: 'invalid_slot'};
    sets.push('slot = ?');
    binds.push(parsedSlot.value);
  }
  if (body.priority !== undefined) {
    if (!Number.isSafeInteger(body.priority) || body.priority < 1 || body.priority > 3) {
      return {ok: false, error: 'invalid_priority'};
    }
    sets.push('priority = ?');
    binds.push(body.priority);
  }
  if (body.projectId !== undefined) {
    const projectRes = await resolveTeamProject(db, teamId, body.projectId);
    if (!projectRes.ok) return {ok: false, error: 'invalid_project'};
    sets.push('project_id = ?', 'project_name = ?', 'project_color = ?');
    binds.push(projectRes.project?.id || null, projectRes.project?.name || null, projectRes.project?.color || null);
  }
  if (body.clearReschedule === true) {
    sets.push('reschedule_date = NULL', 'reschedule_time = NULL', 'reschedule_note = NULL', 'reschedule_at = NULL');
  }
  return {ok: true, sets, binds};
}

async function handleDelegationBatch(request, db, env, user, batchId) {
  if (!['PATCH', 'DELETE'].includes(request.method)) return json({}, 405);
  const rows = await getDelegationsByBatchId(db, batchId);
  if (!rows.length) return json({error: 'not_found'}, 404);
  if (!rows.every(r => r.from_user_id === user.id)) return json({error: 'forbidden'}, 403);

  if (request.method === 'DELETE') {
    await db.prepare('DELETE FROM delegated_tasks WHERE batch_id = ?').bind(batchId).run();
    await Promise.allSettled(rows.map(r => pushToUserDevices(db, env, [r.to_user_id], {
      type: 'delegation-deleted',
      id: r.id,
      batchId,
      fromName: r.from_name,
      toName: r.to_name,
      title: r.title,
      teamName: r.team_name,
    })));
    return json({ok: true, deleted: rows.length});
  }

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return json({}, parsed.status);
  const body = parsed.data || {};
  const now = new Date().toISOString();

  const patch = await validateSenderPatchFields(db, body, rows[0].team_id);
  if (!patch.ok) return json({error: patch.error}, 400);

  if (body.status !== undefined) {
    if (body.status !== 'done' && body.status !== 'pending') return json({error: 'invalid_status'}, 400);
    if (body.status === 'done') {
      patch.sets.push('status = ?', 'completed_at = COALESCE(completed_at, ?)');
      patch.binds.push('done', now);
    } else {
      patch.sets.push('status = ?', 'completed_at = NULL');
      patch.binds.push('pending');
    }
  }

  patch.sets.push('updated_at = ?');
  patch.binds.push(now, batchId);

  await db.prepare(`UPDATE delegated_tasks SET ${patch.sets.join(', ')} WHERE batch_id = ?`)
    .bind(...patch.binds).run();

  const delegations = (await getDelegationsByBatchId(db, batchId)).map(formatDelegation);
  await Promise.allSettled(delegations.map(d => pushToUserDevices(db, env, [d.toUserId], {
    type: 'delegation-updated',
    id: d.id,
    batchId,
    fromName: d.fromName,
    toName: d.toName,
    title: d.title,
    teamName: d.teamName,
  })));
  return json({batchId, delegations});
}

async function handleDelegationItem(request, db, env, user, delegationId) {
  const existing = await getDelegationById(db, delegationId);
  if (!existing) return json({error: 'not_found'}, 404);

  const isSender = existing.from_user_id === user.id;
  const isRecipient = existing.to_user_id === user.id;
  if (!isSender && !isRecipient) return json({error: 'forbidden'}, 403);

  if (request.method === 'DELETE') {
    if (!isSender) return json({error: 'forbidden'}, 403);
    await db.prepare('DELETE FROM delegated_tasks WHERE id = ?').bind(delegationId).run();
    return json({ok: true, id: delegationId});
  }

  if (request.method !== 'PATCH') return json({}, 405);
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return json({}, parsed.status);
  const body = parsed.data || {};
  const now = new Date().toISOString();

  if (!isSender) {
    for (const field of RECIPIENT_FORBIDDEN_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(body, field) && body[field] !== undefined) {
        return json({error: 'recipient_read_only'}, 403);
      }
    }

    const hasStatus = body.status !== undefined;
    const hasReschedule = body.rescheduleDate !== undefined
      || body.rescheduleTime !== undefined
      || body.rescheduleNote !== undefined;
    if (!hasStatus && !hasReschedule) return json({error: 'empty_patch'}, 400);

    let nextStatus = existing.status;
    let nextCompletedAt = existing.completed_at;
    if (hasStatus) {
      if (body.status !== 'done' && body.status !== 'pending') return json({error: 'invalid_status'}, 400);
      nextStatus = body.status;
      nextCompletedAt = nextStatus === 'done' ? now : null;
    }

    let nextReschedDate = existing.reschedule_date;
    let nextReschedTime = existing.reschedule_time;
    let nextReschedNote = existing.reschedule_note;
    let nextReschedAt = existing.reschedule_at;
    let rescheduleSubmitted = false;
    if (hasReschedule) {
      const candDate = typeof body.rescheduleDate === 'string' && body.rescheduleDate.trim()
        ? body.rescheduleDate.trim().slice(0, 32) : null;
      const candTime = typeof body.rescheduleTime === 'string' && body.rescheduleTime.trim()
        ? body.rescheduleTime.trim().slice(0, 16) : null;
      const candNote = typeof body.rescheduleNote === 'string' && body.rescheduleNote.trim()
        ? body.rescheduleNote.trim().slice(0, 500) : null;
      if (!candDate && !candTime && !candNote) {
        if (!hasStatus) return json({error: 'empty_reschedule'}, 400);
      } else {
        nextReschedDate = candDate;
        nextReschedTime = candTime;
        nextReschedNote = candNote;
        nextReschedAt = now;
        rescheduleSubmitted = true;
      }
    }

    await db.prepare(
      `UPDATE delegated_tasks
       SET status = ?, completed_at = ?, reschedule_date = ?, reschedule_time = ?, reschedule_note = ?, reschedule_at = ?, updated_at = ?
       WHERE id = ?`
    ).bind(
      nextStatus, nextCompletedAt, nextReschedDate, nextReschedTime, nextReschedNote, nextReschedAt, now, delegationId
    ).run();

    const updated = formatDelegation(await getDelegationById(db, delegationId));
    if (rescheduleSubmitted) {
      await pushToUserDevices(db, env, [existing.from_user_id], {
        type: 'delegation-reschedule',
        id: updated.id,
        fromName: updated.fromName,
        toName: updated.toName,
        title: updated.title,
        teamName: updated.teamName,
      });
    }
    if (hasStatus && nextStatus === 'done') {
      await pushToUserDevices(db, env, [existing.from_user_id], {
        type: 'delegation-done',
        id: updated.id,
        fromName: updated.fromName,
        toName: updated.toName,
        title: updated.title,
        teamName: updated.teamName,
      });
    }
    return json({delegation: updated});
  }

  // Sender update
  const patch = await validateSenderPatchFields(db, body, existing.team_id);
  if (!patch.ok) return json({error: patch.error}, 400);

  if (body.status !== undefined) {
    if (body.status !== 'done' && body.status !== 'pending') return json({error: 'invalid_status'}, 400);
    const nextCompletedAt = body.status === 'done' ? (existing.completed_at || now) : null;
    patch.sets.push('status = ?', 'completed_at = ?');
    patch.binds.push(body.status, nextCompletedAt);
  }

  patch.sets.push('updated_at = ?');
  patch.binds.push(now, delegationId);

  await db.prepare(`UPDATE delegated_tasks SET ${patch.sets.join(', ')} WHERE id = ?`)
    .bind(...patch.binds).run();

  const updated = formatDelegation(await getDelegationById(db, delegationId));
  return json({delegation: updated});
}

async function handleTeamRequest(request, env, path) {
  const db = env.DB;
  if (!db) return json({error: 'db_unavailable'}, 503);
  if (path === '/team/auth') return handleTeamAuth(request, db);

  const inviteMatch = /^\/team\/invite\/([^/]+)$/.exec(path);
  if (inviteMatch) return handleTeamInvitePreview(request, db, inviteMatch[1]);

  const user = await authenticateTeamUser(request, db);
  if (!user) return json({error: 'unauthorized'}, 401);

  if (path === '/team/me') return handleTeamMe(request, db, user);
  if (path === '/team/teams') return handleTeamCreate(request, db, user);

  const teamMemberMatch = /^\/team\/teams\/([^/]+)\/members\/([^/]+)$/.exec(path);
  if (teamMemberMatch) {
    const teamIdRes = decodeRouteParam(teamMemberMatch[1]);
    const userIdRes = decodeRouteParam(teamMemberMatch[2]);
    if (!teamIdRes.ok || !userIdRes.ok) return json({error: 'invalid_id'}, 400);
    return handleTeamMemberUpdate(request, db, user, teamIdRes.value, userIdRes.value);
  }

  const teamProjectsMatch = /^\/team\/teams\/([^/]+)\/projects$/.exec(path);
  if (teamProjectsMatch) {
    const teamIdRes = decodeRouteParam(teamProjectsMatch[1]);
    if (!teamIdRes.ok) return json({error: 'invalid_id'}, 400);
    return handleTeamProjectsCreate(request, db, user, teamIdRes.value);
  }

  const teamProjectItemMatch = /^\/team\/teams\/([^/]+)\/projects\/([^/]+)$/.exec(path);
  if (teamProjectItemMatch) {
    const teamIdRes = decodeRouteParam(teamProjectItemMatch[1]);
    const projectIdRes = decodeRouteParam(teamProjectItemMatch[2]);
    if (!teamIdRes.ok || !projectIdRes.ok) return json({error: 'invalid_id'}, 400);
    return handleTeamProjectItem(request, db, user, teamIdRes.value, projectIdRes.value);
  }

  if (path === '/team/join') return handleTeamJoin(request, db, env, user);
  if (path === '/team/push') return handleTeamPush(request, db, user);
  if (path === '/team/delegations') return handleDelegationsCollection(request, db, env, user);

  const batchMatch = /^\/team\/delegations\/batch\/([^/]+)$/.exec(path);
  if (batchMatch) {
    const batchIdRes = decodeRouteParam(batchMatch[1]);
    if (!batchIdRes.ok) return json({error: 'invalid_id'}, 400);
    return handleDelegationBatch(request, db, env, user, batchIdRes.value);
  }

  const itemMatch = /^\/team\/delegations\/([^/]+)$/.exec(path);
  if (itemMatch) {
    const idRes = decodeRouteParam(itemMatch[1]);
    if (!idRes.ok || idRes.value === 'batch') return json({error: 'invalid_id'}, 400);
    return handleDelegationItem(request, db, env, user, idRes.value);
  }

  return json({}, 404);
}

export default {
  async fetch(request, env) {
    if (request.headers.get('Origin') !== env.APP_ORIGIN) return json({}, 403);
    const headers = {
      'Access-Control-Allow-Origin': env.APP_ORIGIN,
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Cache-Control': 'no-store',
      Vary: 'Origin',
    };
    const path = new URL(request.url).pathname;
    let result;
    if (request.method === 'OPTIONS') result = new Response(null, {status:204});
    else if (path === '/key' && request.method === 'GET') {
      result = env.VAPID_PUBLIC_KEY ? json({publicKey:env.VAPID_PUBLIC_KEY}) : json({}, 503);
    } else if (path === '/team' || path.startsWith('/team/')) {
      result = await handleTeamRequest(request, env, path);
    } else if (path !== '/schedule') result = json({}, 404);
    else if (!['GET','PUT','DELETE'].includes(request.method)) result = json({}, 405);
    else {
      const credential = /^Bearer ([a-f0-9-]{72})$/.exec(request.headers.get('Authorization') || '');
      if (!credential) result = json({}, 401);
      else if (Number(request.headers.get('Content-Length')) > 16384) result = json({}, 413);
      else result = await env.DEVICES.getByName(credential[1]).fetch(request);
    }
    return new Response(result.body, {status:result.status, headers:{...Object.fromEntries(result.headers), ...headers}});
  },
};

export class ReminderDevice extends DurableObject {
  async fetch(request) {
    const storage = this.ctx.storage;
    if (request.method === 'GET') {
      const schedule = await storage.get('schedule');
      const diagnostic = await storage.get('diagnostic');
      return json(scheduleStatus(schedule, diagnostic));
    }
    if (request.method === 'DELETE') {
      await storage.deleteAlarm();
      await storage.delete('schedule');
      await storage.delete('diagnostic');
      return json({});
    }
    const parsed = await readJsonBody(request, MAX_BODY_BYTES);
    if (!parsed.ok) return json({}, parsed.status);
    const {subscription, times} = parsed.data || {};
    if (!validSubscription(subscription) || !Array.isArray(times) || times.length > 256
      || !times.every(Number.isSafeInteger)) return json({}, 400);
    const now = Date.now();
    const previous = await storage.get('schedule');
    const sent = previous?.sent.filter(due => due > now) || [];
    const sentFive = previous?.sentFive?.filter(due => due > now) || [];
    const pending = [...new Set(times)].filter(due => due > now && due < now + 31 * dayMs && !sentFive.includes(due))
      .sort((a,b) => a-b);
    const schedule = {subscription, pending, sent, sentFive};
    await this.store(schedule);
    return json(scheduleStatus(schedule, await storage.get('diagnostic')));
  }

  async store(schedule, retryAt = 0) {
    const storage = this.ctx.storage;
    const expiry = [...schedule.sent, ...(schedule.sentFive || [])];
    if (!schedule.pending.length && !expiry.length) {
      await storage.deleteAlarm();
      await storage.delete('schedule');
      return;
    }
    await storage.put('schedule', schedule);
    const next = nextReminder(schedule)?.at ?? Math.max(...expiry);
    await storage.setAlarm(Math.max(Date.now() + 1000, retryAt, next));
  }

  async alarm() {
    const storage = this.ctx.storage;
    const schedule = await storage.get('schedule');
    if (!schedule) return;
    const now = Date.now();
    schedule.pending = schedule.pending.filter(due => due > now);
    schedule.sent = schedule.sent.filter(due => due > now);
    schedule.sentFive = (schedule.sentFive || []).filter(due => due > now);
    const next = nextReminder(schedule, now);
    if (!next || next.at > now) return this.store(schedule);
    const {due, minutes} = next;
    let response;
    try {
      response = await sendPushNotification(schedule.subscription, {due, minutes}, this.env, {
        TTL: Math.ceil((due - now - (minutes === 15 ? shortLeadMs : 0)) / 1000),
        urgency: 'high',
      });
      console.log('push response', response.status);
      await storage.put('diagnostic', {at:now, due, minutes, status:response.status});
    } catch (error) {
      console.error('push request failed', error.name, error.code || '',
        String(error.message || '').replace(/https?:\/\/\S+/g, '[url]'));
      await storage.put('diagnostic', {at:now, due, minutes, status:null});
    }
    const latest = await storage.get('schedule');
    if (!latest || latest.subscription.endpoint !== schedule.subscription.endpoint) return;
    if (response && [404,410].includes(response.status)) return this.store({pending:[], sent:[]});
    if (response?.ok) {
      if (minutes === 15) latest.sent.push(due);
      else {
        latest.pending = latest.pending.filter(time => time !== due);
        latest.sentFive = [...(latest.sentFive || []), due];
      }
      return this.store(latest);
    }
    return this.store(latest, Date.now() + 60_000);
  }
}
