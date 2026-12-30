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
  if (Array.isArray(schedule?.custom)) {
    const sentSet = new Set(schedule.sentCustom || []);
    for (const entry of schedule.custom) {
      if (!entry || (entry.due <= now && !(entry.leadMinutes === 0 && now - entry.due <= 120_000))) continue;
      const key = `${entry.due}:${entry.leadMinutes}`;
      if (sentSet.has(key)) continue;
      const at = entry.due - entry.leadMinutes * 60_000;
      if (!next || at < next.at) next = {due: entry.due, minutes: entry.leadMinutes, at, custom: true, key};
    }
    return next;
  }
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
  const pendingCount = Array.isArray(schedule?.custom) ? schedule.custom.length : (schedule?.pending.length ?? 0);
  return {next:next?.due ?? null, nextAt:next?.at ?? null, pending:pendingCount, diagnostic};
}

function validPushSubscription(subscription) {
  if (typeof subscription?.endpoint !== 'string' || subscription.endpoint.length > 2048) return false;
  const endpoint = URL.parse(subscription.endpoint);
  return endpoint?.protocol === 'https:'
    && !endpoint.username && !endpoint.password && Boolean(endpoint.hostname)
    && typeof subscription.keys?.p256dh === 'string'
    && /^[A-Za-z0-9+/_-]{80,100}={0,2}$/.test(subscription.keys.p256dh)
    && typeof subscription.keys?.auth === 'string'
    && /^[A-Za-z0-9+/_-]{20,32}={0,2}$/.test(subscription.keys.auth);
}
const validSubscription = validPushSubscription;
const validTeamSubscription = validPushSubscription;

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

function normalizeDisplayName(name) {
  return String(name || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\u200f\s]+/g, ' ')
    .trim()
    .toLowerCase();
}

const MAX_SUBTASKS = 40;

function parseSubtasksJson(raw) {
  if (!raw) return [];
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const title = typeof item.title === 'string' ? item.title.trim().slice(0, 160) : '';
      if (!title) continue;
      const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 64) : `st-${out.length + 1}`;
      const done = Boolean(item.done);
      out.push({
        id,
        title,
        done,
        doneAt: done && typeof item.doneAt === 'string' && item.doneAt ? item.doneAt : null,
        doneBy: done && typeof item.doneBy === 'string' && item.doneBy ? item.doneBy.slice(0, 100) : null,
      });
      if (out.length >= MAX_SUBTASKS) break;
    }
    return out;
  } catch {
    return [];
  }
}

function sanitizeSubtasks(input, existingRaw, actorName, now) {
  if (input === null || input === undefined) {
    return {ok: true, list: [], json: null};
  }
  if (!Array.isArray(input)) {
    return {ok: false, error: 'invalid_subtasks'};
  }
  if (input.length > MAX_SUBTASKS) {
    return {ok: false, error: 'too_many_subtasks'};
  }
  const prevById = new Map();
  for (const prev of parseSubtasksJson(existingRaw)) {
    prevById.set(prev.id, prev);
  }
  const seenIds = new Set();
  const list = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    if (!title) continue;
    if (title.length > 160) return {ok: false, error: 'subtask_title_too_long'};
    let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 64) : crypto.randomUUID();
    while (seenIds.has(id)) id = crypto.randomUUID();
    seenIds.add(id);
    const done = Boolean(item.done);
    const prev = prevById.get(id);
    let doneAt = null;
    let doneBy = null;
    if (done) {
      if (prev && prev.done) {
        doneAt = prev.doneAt || now;
        doneBy = prev.doneBy || (actorName || null);
      } else {
        doneAt = now;
        doneBy = actorName || null;
      }
    }
    list.push({id, title, done, doneAt, doneBy});
  }
  return {ok: true, list, json: list.length ? JSON.stringify(list) : null};
}

const delegatedSubtasksColCheckedDbs = new WeakSet();
const meetingSchemaCheckedDbs = new WeakSet();

async function ensureDelegationsSubtasksCol(db) {
  if (!db || typeof db !== 'object' || delegatedSubtasksColCheckedDbs.has(db)) return;
  try {
    const {results} = await db.prepare('PRAGMA table_info(delegated_tasks)').all();
    const hasCol = (results || []).some(col => col?.name === 'subtasks_json');
    if (!hasCol) {
      await db.prepare('ALTER TABLE delegated_tasks ADD COLUMN subtasks_json TEXT').run();
    }
    delegatedSubtasksColCheckedDbs.add(db);
  } catch {}
}

async function ensureMeetingSchema(db) {
  if (!db || typeof db !== 'object' || meetingSchemaCheckedDbs.has(db)) return;
  try {
    await ensureDelegationsSubtasksCol(db);
    await db.prepare(`CREATE TABLE IF NOT EXISTS meeting_sessions (
      id TEXT PRIMARY KEY,
      team_id TEXT NOT NULL,
      title TEXT NOT NULL,
      meeting_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      closed_at TEXT
    )`).run();
    await db.prepare('CREATE INDEX IF NOT EXISTS idx_meeting_sessions_team ON meeting_sessions(team_id, meeting_date DESC)').run();
    const {results} = await db.prepare('PRAGMA table_info(delegated_tasks)').all();
    const cols = new Set((results || []).map(col => col?.name));
    if (!cols.has('meeting_session_id')) {
      await db.prepare('ALTER TABLE delegated_tasks ADD COLUMN meeting_session_id TEXT').run();
    }
    if (!cols.has('carry_over_count')) {
      await db.prepare('ALTER TABLE delegated_tasks ADD COLUMN carry_over_count INTEGER NOT NULL DEFAULT 0').run();
    }
    if (!cols.has('is_published')) {
      await db.prepare('ALTER TABLE delegated_tasks ADD COLUMN is_published INTEGER NOT NULL DEFAULT 1').run();
    }
    meetingSchemaCheckedDbs.add(db);
  } catch {}
}

async function isTeamManager(db, teamId, userId) {
  const team = await db.prepare('SELECT id, name, created_by FROM teams WHERE id = ?').bind(teamId).first();
  if (!team) return {exists: false, isMember: false, canManage: false, team: null};
  const member = await db.prepare('SELECT is_lead FROM team_members WHERE team_id = ? AND user_id = ?')
    .bind(teamId, userId).first();
  if (!member) return {exists: true, isMember: false, canManage: false, team};
  const canManage = team.created_by === userId || Number(member.is_lead) === 1;
  return {exists: true, isMember: true, canManage, team};
}

function formatMeetingSession(row) {
  return {
    id: row.id,
    teamId: row.team_id,
    title: row.title,
    meetingDate: row.meeting_date,
    status: row.status || 'open',
    createdBy: row.created_by,
    createdAt: row.created_at,
    closedAt: row.closed_at || null,
  };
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
    startedAt: row.started_at || null,
    completedAt: row.completed_at || null,
    lastNudgedAt: row.last_nudged_at || null,
    subtasks: parseSubtasksJson(row.subtasks_json),
    meetingSessionId: row.meeting_session_id || null,
    carryOverCount: Number.isFinite(Number(row.carry_over_count)) ? Number(row.carry_over_count) : 0,
    isPublished: row.is_published === undefined || row.is_published === null ? true : Boolean(Number(row.is_published)),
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

async function extractBearerTokenHash(request) {
  const match = /^Bearer\s+([A-Za-z0-9._-]+)$/.exec(request.headers.get('Authorization') || '');
  if (!match) return null;
  return sha256Hex(match[1]);
}

async function authenticateTeamSession(request, db) {
  const tokenHash = await extractBearerTokenHash(request);
  if (!tokenHash) return null;
  const row = await db.prepare(
    'SELECT u.id, u.display_name, u.created_at FROM user_tokens ut JOIN users u ON u.id = ut.user_id WHERE ut.token_hash = ?'
  ).bind(tokenHash).first();
  if (!row) return null;
  return {
    user: {id: row.id, displayName: row.display_name, createdAt: row.created_at},
    tokenHash,
  };
}

async function authenticateTeamUser(request, db) {
  const session = await authenticateTeamSession(request, db);
  return session ? session.user : null;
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
    const user = await db.prepare('SELECT id, display_name, normalized_name, created_at FROM users WHERE recovery_hash = ?')
      .bind(recoveryHash).first();
    if (!user) return json({error: 'invalid_recovery_code'}, 401);
    if (!user.normalized_name) {
      const normalized = normalizeDisplayName(user.display_name);
      if (normalized) {
        await db.prepare('UPDATE users SET normalized_name = ? WHERE id = ? AND normalized_name IS NULL')
          .bind(normalized, user.id).run();
      }
    }
    const token = randomHex(32);
    const tokenHash = await sha256Hex(token);
    await db.prepare('INSERT INTO user_tokens (token_hash, user_id, label, created_at) VALUES (?, ?, ?, ?)')
      .bind(tokenHash, user.id, label, now).run();
    return json({user: {id: user.id, displayName: user.display_name, createdAt: user.created_at}, token});
  }

  const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
  const normalizedName = normalizeDisplayName(displayName);
  if (!displayName || !normalizedName || displayName.length > 60) return json({error: 'invalid_display_name'}, 400);

  const existingIndexed = await db.prepare('SELECT id FROM users WHERE normalized_name = ? LIMIT 1')
    .bind(normalizedName).first();
  if (existingIndexed) return json({error: 'display_name_taken'}, 409);

  const {results: legacyUsers} = await db.prepare('SELECT id, display_name FROM users WHERE normalized_name IS NULL')
    .all();
  for (const legacy of legacyUsers || []) {
    if (normalizeDisplayName(legacy.display_name) === normalizedName) {
      await db.prepare('UPDATE users SET normalized_name = ? WHERE id = ? AND normalized_name IS NULL')
        .bind(normalizedName, legacy.id).run();
      return json({error: 'display_name_taken'}, 409);
    }
  }

  const userId = crypto.randomUUID();
  const rawCode = randomCode(8);
  const recoveryCode = `KRN-${rawCode.slice(0, 4)}-${rawCode.slice(4)}`;
  const recoveryHash = await sha256Hex(recoveryCode);
  const token = randomHex(32);
  const tokenHash = await sha256Hex(token);

  await db.prepare('INSERT INTO users (id, display_name, normalized_name, recovery_hash, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(userId, displayName, normalizedName, recoveryHash, now).run();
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

async function listUserDevices(db, userId, currentTokenHash) {
  const {results} = await db.prepare(
    'SELECT token_hash, label, created_at FROM user_tokens WHERE user_id = ? ORDER BY created_at DESC'
  ).bind(userId).all();
  const devices = (results || []).map(r => ({
    id: String(r.token_hash).slice(0, 16),
    label: r.label || null,
    createdAt: r.created_at,
    current: Boolean(currentTokenHash && r.token_hash === currentTokenHash),
  }));
  devices.sort((a, b) => Number(b.current) - Number(a.current) || String(b.createdAt).localeCompare(String(a.createdAt)));
  return devices;
}

async function handleTeamMe(request, db, user, tokenHash) {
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

  const devices = await listUserDevices(db, user.id, tokenHash);
  return json({user, teams: Array.from(teamsMap.values()), teammates, teamProjects, devices});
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

async function handleTeamDelete(request, db, env, user, teamId) {
  if (request.method !== 'DELETE') return json({}, 405);
  const team = await db.prepare('SELECT id, name, created_by FROM teams WHERE id = ?').bind(teamId).first();
  if (!team) return json({error: 'team_not_found'}, 404);
  if (team.created_by !== user.id) return json({error: 'forbidden'}, 403);

  const delegationsRes = await db.prepare('SELECT id, to_user_id FROM delegated_tasks WHERE team_id = ?')
    .bind(teamId).all();
  const delegations = delegationsRes.results || [];
  const membersRes = await db.prepare('SELECT user_id FROM team_members WHERE team_id = ? AND user_id != ?')
    .bind(teamId, user.id).all();
  const otherMemberIds = (membersRes.results || []).map(r => r.user_id).filter(Boolean);

  await db.prepare('DELETE FROM delegated_tasks WHERE team_id = ?').bind(teamId).run();
  await db.prepare('DELETE FROM team_projects WHERE team_id = ?').bind(teamId).run();
  await db.prepare('DELETE FROM team_members WHERE team_id = ?').bind(teamId).run();
  await db.prepare('DELETE FROM teams WHERE id = ?').bind(teamId).run();

  await Promise.allSettled(delegations.map(r => deleteDelegationCalendarEvent(db, env, r.to_user_id, r.id)));
  if (otherMemberIds.length) {
    await pushToUserDevices(db, env, otherMemberIds, {
      type: 'team-deleted',
      teamId,
      teamName: team.name,
    }).catch(() => {});
  }
  return json({ok: true, deletedTeamId: teamId});
}

async function handleTeamLeave(request, db, env, user, teamId) {
  if (request.method !== 'DELETE') return json({}, 405);
  const team = await db.prepare('SELECT id, created_by FROM teams WHERE id = ?').bind(teamId).first();
  if (!team) return json({error: 'team_not_found'}, 404);
  if (team.created_by === user.id) return json({error: 'creator_cannot_leave'}, 400);

  const member = await db.prepare('SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ?')
    .bind(teamId, user.id).first();
  if (!member) return json({error: 'member_not_found'}, 404);

  const delegationsRes = await db.prepare('SELECT id FROM delegated_tasks WHERE team_id = ? AND to_user_id = ?')
    .bind(teamId, user.id).all();
  const received = delegationsRes.results || [];

  await db.prepare('DELETE FROM delegated_tasks WHERE team_id = ? AND to_user_id = ?')
    .bind(teamId, user.id).run();
  await db.prepare('DELETE FROM team_members WHERE team_id = ? AND user_id = ?')
    .bind(teamId, user.id).run();
  await Promise.allSettled(received.map(r => deleteDelegationCalendarEvent(db, env, user.id, r.id)));

  return json({ok: true, leftTeamId: teamId});
}

async function handleTeamAccount(request, db, env, user) {
  if (request.method !== 'DELETE') return json({}, 405);
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return json({}, parsed.status);
  const confirmRaw = typeof parsed.data?.confirmText === 'string' ? parsed.data.confirmText.trim() : '';
  if (!confirmRaw) return json({error: 'confirmation_required'}, 400);

  const userRow = await db.prepare('SELECT id, display_name, recovery_hash FROM users WHERE id = ?')
    .bind(user.id).first();
  if (!userRow) return json({error: 'not_found'}, 404);

  const matchesName = normalizeDisplayName(confirmRaw) === normalizeDisplayName(userRow.display_name);
  const matchesRecovery = (await sha256Hex(confirmRaw.toUpperCase())) === userRow.recovery_hash;
  if (!matchesName && !matchesRecovery) return json({error: 'confirmation_mismatch'}, 403);

  const calendarCleanups = [];
  const {results: ownedTeams} = await db.prepare('SELECT id FROM teams WHERE created_by = ?')
    .bind(user.id).all();
  for (const team of ownedTeams || []) {
    const {results: otherMembers} = await db.prepare(
      'SELECT user_id, is_lead FROM team_members WHERE team_id = ? AND user_id != ? ORDER BY is_lead DESC, joined_at ASC'
    ).bind(team.id, user.id).all();
    if (otherMembers && otherMembers.length > 0) {
      const successor = otherMembers[0];
      await db.prepare('UPDATE teams SET created_by = ? WHERE id = ?').bind(successor.user_id, team.id).run();
      if (!otherMembers.some(m => Number(m.is_lead) === 1)) {
        await db.prepare('UPDATE team_members SET is_lead = 1 WHERE team_id = ? AND user_id = ?')
          .bind(team.id, successor.user_id).run();
      }
    } else {
      const {results: teamDelegations} = await db.prepare('SELECT id, to_user_id FROM delegated_tasks WHERE team_id = ?')
        .bind(team.id).all();
      for (const td of teamDelegations || []) {
        if (td.to_user_id && td.to_user_id !== user.id) {
          calendarCleanups.push({userId: td.to_user_id, id: td.id});
        }
      }
      await db.prepare('DELETE FROM delegated_tasks WHERE team_id = ?').bind(team.id).run();
      await db.prepare('DELETE FROM team_projects WHERE team_id = ?').bind(team.id).run();
      await db.prepare('DELETE FROM team_members WHERE team_id = ?').bind(team.id).run();
      await db.prepare('DELETE FROM teams WHERE id = ?').bind(team.id).run();
    }
  }

  const {results: userDelegations} = await db.prepare(
    'SELECT id, to_user_id FROM delegated_tasks WHERE to_user_id = ? OR from_user_id = ?'
  ).bind(user.id, user.id).all();
  for (const d of userDelegations || []) {
    if (d.to_user_id && d.to_user_id !== user.id) {
      calendarCleanups.push({userId: d.to_user_id, id: d.id});
    }
  }
  await db.prepare('DELETE FROM delegated_tasks WHERE to_user_id = ? OR from_user_id = ?')
    .bind(user.id, user.id).run();
  await db.prepare('DELETE FROM team_members WHERE user_id = ?').bind(user.id).run();

  const conn = await getCalendarConnection(db, user.id);
  if (conn?.refresh_token) {
    try {
      const rt = await decryptCalendarSecret(conn.refresh_token, env);
      await fetch(`${GOOGLE_REVOKE_URL}?token=${encodeURIComponent(rt)}`, {method: 'POST'}).catch(() => {});
    } catch {}
  }
  await db.prepare('DELETE FROM calendar_event_map WHERE user_id = ?').bind(user.id).run();
  await db.prepare('DELETE FROM calendar_connections WHERE user_id = ?').bind(user.id).run();
  await db.prepare('DELETE FROM user_sync_state WHERE user_id = ?').bind(user.id).run().catch(() => {});
  await db.prepare('DELETE FROM push_devices WHERE user_id = ?').bind(user.id).run();
  await db.prepare('DELETE FROM user_tokens WHERE user_id = ?').bind(user.id).run();
  await db.prepare('DELETE FROM users WHERE id = ?').bind(user.id).run();

  await Promise.allSettled(calendarCleanups.map(c => deleteDelegationCalendarEvent(db, env, c.userId, c.id)));
  return json({ok: true, deletedUserId: user.id});
}

let pushDevicesSchemaChecked = false;

async function ensurePushDevicesTokenHash(db) {
  if (!db || pushDevicesSchemaChecked) return;
  try {
    const {results} = await db.prepare('PRAGMA table_info(push_devices)').all();
    const hasCol = (results || []).some(col => col?.name === 'token_hash');
    if (!hasCol) {
      await db.prepare('ALTER TABLE push_devices ADD COLUMN token_hash TEXT').run();
    }
    pushDevicesSchemaChecked = true;
  } catch (err) {
    if (/duplicate column name/i.test(String(err?.message || ''))) {
      pushDevicesSchemaChecked = true;
    }
  }
}

async function handleTeamLogout(request, db, user, tokenHash) {
  if (request.method !== 'POST') return json({}, 405);
  await ensurePushDevicesTokenHash(db);
  let endpoint = '';
  if (request.body) {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return json({}, parsed.status);
    endpoint = parsed.data?.endpoint || parsed.data?.subscription?.endpoint || '';
  }
  if (typeof endpoint === 'string' && endpoint) {
    const pushId = await sha256Hex(`${user.id}:${endpoint}`);
    await db.prepare('DELETE FROM push_devices WHERE id = ? AND user_id = ?').bind(pushId, user.id).run();
  }
  if (tokenHash) {
    await db.prepare('DELETE FROM push_devices WHERE user_id = ? AND token_hash = ?').bind(user.id, tokenHash).run();
    await db.prepare('DELETE FROM user_tokens WHERE token_hash = ? AND user_id = ?').bind(tokenHash, user.id).run();
  }
  return json({ok: true});
}

async function handleTeamDevices(request, db, user, tokenHash) {
  if (request.method !== 'GET') return json({}, 405);
  return json({devices: await listUserDevices(db, user.id, tokenHash)});
}

async function handleTeamDeviceItem(request, db, user, tokenHash, deviceId) {
  if (request.method !== 'DELETE') return json({}, 405);
  if (!/^[0-9a-f]{16}$/i.test(deviceId)) return json({error: 'invalid_device_id'}, 400);
  const normalizedId = deviceId.toLowerCase();
  if (tokenHash && tokenHash.slice(0, 16) === normalizedId) {
    return json({error: 'cannot_revoke_current_device'}, 400);
  }
  const {results} = await db.prepare('SELECT token_hash FROM user_tokens WHERE user_id = ?')
    .bind(user.id).all();
  const target = (results || []).find(r => String(r.token_hash).slice(0, 16) === normalizedId);
  if (!target) return json({error: 'not_found'}, 404);

  await ensurePushDevicesTokenHash(db);
  await db.prepare('DELETE FROM push_devices WHERE user_id = ? AND token_hash = ?')
    .bind(user.id, target.token_hash).run();
  await db.prepare('DELETE FROM user_tokens WHERE user_id = ? AND token_hash = ?')
    .bind(user.id, target.token_hash).run();
  return json({
    ok: true,
    revokedDeviceId: normalizedId,
    devices: await listUserDevices(db, user.id, tokenHash),
  });
}

async function handleTeamInviteRegenerate(request, db, user, teamId) {
  if (request.method !== 'POST') return json({}, 405);
  const team = await db.prepare('SELECT id, name, created_by, invite_code, created_at FROM teams WHERE id = ?')
    .bind(teamId).first();
  if (!team) return json({error: 'team_not_found'}, 404);
  if (team.created_by !== user.id) return json({error: 'forbidden'}, 403);

  let inviteCode = '';
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = randomCode(8);
    if (candidate === team.invite_code) continue;
    const clash = await db.prepare('SELECT 1 FROM teams WHERE invite_code = ?').bind(candidate).first();
    if (!clash) {
      inviteCode = candidate;
      break;
    }
  }
  if (!inviteCode) return json({error: 'invite_generation_failed'}, 500);

  await db.prepare('UPDATE teams SET invite_code = ? WHERE id = ?').bind(inviteCode, teamId).run();
  return json({
    inviteCode,
    team: {
      id: team.id,
      name: team.name,
      createdBy: team.created_by,
      inviteCode,
      createdAt: team.created_at,
    },
  });
}

async function handleTeamMemberUpdate(request, db, env, user, teamId, targetUserId) {
  if (!['PATCH', 'DELETE'].includes(request.method)) return json({}, 405);
  const team = await db.prepare('SELECT id, name, created_by FROM teams WHERE id = ?').bind(teamId).first();
  if (!team) return json({error: 'team_not_found'}, 404);
  if (team.created_by !== user.id) return json({error: 'forbidden'}, 403);

  const member = await db.prepare('SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ?')
    .bind(teamId, targetUserId).first();
  if (!member) return json({error: 'member_not_found'}, 404);

  if (request.method === 'DELETE') {
    if (targetUserId === user.id) return json({error: 'cannot_remove_creator'}, 400);
    const delegationsRes = await db.prepare('SELECT id FROM delegated_tasks WHERE team_id = ? AND to_user_id = ?')
      .bind(teamId, targetUserId).all();
    const received = delegationsRes.results || [];

    await db.prepare('DELETE FROM delegated_tasks WHERE team_id = ? AND to_user_id = ?')
      .bind(teamId, targetUserId).run();
    await db.prepare('DELETE FROM team_members WHERE team_id = ? AND user_id = ?')
      .bind(teamId, targetUserId).run();
    await Promise.allSettled(received.map(r => deleteDelegationCalendarEvent(db, env, targetUserId, r.id)));
    await pushToUserDevices(db, env, [targetUserId], {
      type: 'team-removed',
      teamId,
      teamName: team.name,
    }).catch(() => {});

    return json({ok: true, removedUserId: targetUserId, teamId});
  }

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

async function handleTeamPush(request, db, user, tokenHash) {
  if (request.method === 'POST') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return json({}, parsed.status);
    const subscription = parsed.data?.subscription;
    if (!validTeamSubscription(subscription)) return json({error: 'invalid_subscription'}, 400);

    await ensurePushDevicesTokenHash(db);
    const id = await sha256Hex(`${user.id}:${subscription.endpoint}`);
    const now = new Date().toISOString();
    await db.prepare(
      `INSERT INTO push_devices (id, user_id, token_hash, subscription_json, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET subscription_json = excluded.subscription_json, token_hash = excluded.token_hash, updated_at = excluded.updated_at`
    ).bind(id, user.id, tokenHash || null, JSON.stringify(subscription), now).run();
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
  await ensureMeetingSchema(db);
  if (request.method === 'GET') {
    const {results: inboxRows} = await db.prepare(`${DELEGATION_SELECT} WHERE dt.to_user_id = ? AND COALESCE(dt.is_published, 1) = 1 ORDER BY dt.created_at DESC`)
      .bind(user.id).all();
    const {results: outboxRows} = await db.prepare(`${DELEGATION_SELECT} WHERE dt.from_user_id = ? AND COALESCE(dt.is_published, 1) = 1 ORDER BY dt.created_at DESC`)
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
    const rawUserIds = Array.isArray(body.toUserIds)
      ? [...new Set(body.toUserIds.map(id => (typeof id === 'string' ? id.trim() : '')).filter(Boolean))]
      : [];
    const toUserId = typeof body.toUserId === 'string' ? body.toUserId.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!teamId || !title || title.length > 500 || (!toTeam && !rawUserIds.length && !toUserId)) {
      return json({error: 'invalid_delegation'}, 400);
    }
    if ((toTeam && (toUserId || rawUserIds.length)) || (toUserId && rawUserIds.length) || rawUserIds.includes(user.id)) {
      return json({error: 'invalid_delegation'}, 400);
    }

    const senderMember = await db.prepare('SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ?')
      .bind(teamId, user.id).first();
    if (!senderMember) return json({error: 'not_team_member'}, 403);

    let targetUserIds = [];
    if (toTeam) {
      const {results: otherMembers} = await db.prepare(
        'SELECT user_id FROM team_members WHERE team_id = ? AND user_id != ? ORDER BY joined_at ASC'
      ).bind(teamId, user.id).all();
      if (!otherMembers?.length) return json({error: 'no_other_members'}, 400);
      targetUserIds = otherMembers.map(m => m.user_id);
    } else if (rawUserIds.length) {
      const {results: teamRows} = await db.prepare(
        'SELECT user_id FROM team_members WHERE team_id = ?'
      ).bind(teamId).all();
      const memberSet = new Set((teamRows || []).map(r => r.user_id));
      if (rawUserIds.some(uid => !memberSet.has(uid))) {
        return json({error: 'not_team_member'}, 403);
      }
      targetUserIds = rawUserIds;
    } else {
      const recipientMember = await db.prepare('SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ?')
        .bind(teamId, toUserId).first();
      if (!recipientMember) return json({error: 'not_team_member'}, 403);
      targetUserIds = [toUserId];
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
    const actorName = user.display_name || user.displayName || null;
    const subtasksRes = body.subtasks !== undefined
      ? sanitizeSubtasks(body.subtasks, null, actorName, now)
      : {ok: true, list: [], json: null};
    if (!subtasksRes.ok) return json({error: subtasksRes.error}, 400);

    const isBatch = toTeam || targetUserIds.length > 1;
    const batchId = isBatch ? crypto.randomUUID() : null;
    let firstId = null;
    for (const recipientId of targetUserIds) {
      const id = crypto.randomUUID();
      if (!firstId) firstId = id;
      await db.prepare(
        `INSERT INTO delegated_tasks
         (id, team_id, batch_id, from_user_id, to_user_id, project_id, project_name, project_color, title, note, date, time, slot, priority, status, subtasks_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
      ).bind(
        id, teamId, batchId, user.id, recipientId, projectId, projectName, projectColor,
        title, note, date, time, slot, priority, subtasksRes.json, now, now
      ).run();
    }

    if (isBatch) {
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
      await syncDelegationsToGoogleCalendar(db, env, delegations);
      return json({batchId, delegations, delegation: delegations[0]}, 201);
    }

    const row = await getDelegationById(db, firstId);
    const delegation = formatDelegation(row);
    await pushToUserDevices(db, env, [targetUserIds[0]], {
      type: 'delegation',
      id: delegation.id,
      fromName: delegation.fromName,
      toName: delegation.toName,
      title: delegation.title,
      teamName: delegation.teamName,
    });
    await syncDelegationsToGoogleCalendar(db, env, [delegation]);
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
  await ensureDelegationsSubtasksCol(db);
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
    await Promise.allSettled(rows.map(r => deleteDelegationCalendarEvent(db, env, r.to_user_id, r.id)));
    return json({ok: true, deleted: rows.length});
  }

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return json({}, parsed.status);
  const body = parsed.data || {};
  const now = new Date().toISOString();

  const patch = await validateSenderPatchFields(db, body, rows[0].team_id);
  if (!patch.ok) return json({error: patch.error}, 400);

  if (body.status !== undefined) {
    if (!['done', 'pending', 'in_progress'].includes(body.status)) return json({error: 'invalid_status'}, 400);
    if (body.status === 'done') {
      patch.sets.push('status = ?', 'completed_at = COALESCE(completed_at, ?)');
      patch.binds.push('done', now);
    } else if (body.status === 'in_progress') {
      patch.sets.push('status = ?', 'started_at = COALESCE(started_at, ?)', 'completed_at = NULL');
      patch.binds.push('in_progress', now);
    } else {
      patch.sets.push('status = ?', 'started_at = NULL', 'completed_at = NULL');
      patch.binds.push('pending');
    }
  }

  // Optional scheduleTargetIds: apply date/time/slot changes ONLY to matching members
  const hasScheduleScope = Array.isArray(body.scheduleTargetIds);
  if (!hasScheduleScope) {
    if (!patch.sets.length) {
      return json({batchId, delegations: rows.map(formatDelegation), noop: true});
    }
    patch.sets.push('updated_at = ?');
    patch.binds.push(now, batchId);
    await db.prepare(`UPDATE delegated_tasks SET ${patch.sets.join(', ')} WHERE batch_id = ?`)
      .bind(...patch.binds).run();
  } else {
    const allowedIds = new Set(rows.map(r => String(r.id)));
    const targetIds = [...new Set(body.scheduleTargetIds.map(String).filter(id => allowedIds.has(id)))];
    const commonSets = [];
    const commonBinds = [];
    const schedSets = [];
    const schedBinds = [];
    for (let i = 0; i < patch.sets.length; i++) {
      const s = patch.sets[i];
      if (/^(?:date|time|slot)\s*=/.test(s)) {
        schedSets.push(s);
        schedBinds.push(patch.binds[i]);
      } else {
        commonSets.push(s);
        commonBinds.push(patch.binds[i]);
      }
    }
    if (!commonSets.length && (!schedSets.length || !targetIds.length)) {
      return json({batchId, delegations: rows.map(formatDelegation), noop: true});
    }
    if (commonSets.length) {
      commonSets.push('updated_at = ?');
      commonBinds.push(now, batchId);
      await db.prepare(`UPDATE delegated_tasks SET ${commonSets.join(', ')} WHERE batch_id = ?`)
        .bind(...commonBinds).run();
    }
    if (schedSets.length && targetIds.length) {
      const placeholders = targetIds.map(() => '?').join(', ');
      schedSets.push('updated_at = ?');
      await db.prepare(`UPDATE delegated_tasks SET ${schedSets.join(', ')} WHERE batch_id = ? AND id IN (${placeholders})`)
        .bind(...schedBinds, now, batchId, ...targetIds).run();
    }
  }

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
  await syncDelegationsToGoogleCalendar(db, env, delegations);
  return json({batchId, delegations});
}

async function handleDelegationAddMembers(request, db, env, user) {
  await ensureDelegationsSubtasksCol(db);
  if (request.method !== 'POST') return json({}, 405);
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return json({}, parsed.status);
  const body = parsed.data || {};
  const rawBatchId = typeof body.batchId === 'string' && body.batchId.trim() ? body.batchId.trim() : null;
  const rawDelId = typeof body.delegationId === 'string' && body.delegationId.trim() ? body.delegationId.trim() : null;
  if (!rawBatchId && !rawDelId) return json({error: 'missing_target'}, 400);

  let rows = rawBatchId ? await getDelegationsByBatchId(db, rawBatchId) : [];
  if (!rows.length && rawDelId) {
    const single = await getDelegationById(db, rawDelId);
    if (single) {
      rows = single.batch_id ? await getDelegationsByBatchId(db, single.batch_id) : [single];
    }
  }
  if (!rows.length) return json({error: 'not_found'}, 404);
  if (!rows.every(r => r.from_user_id === user.id)) return json({error: 'forbidden'}, 403);

  const lead = rows[0];
  const teamId = lead.team_id;
  const memberCheck = await db.prepare('SELECT user_id FROM team_members WHERE team_id = ?').bind(teamId).all();
  const teamMemberIds = new Set((memberCheck.results || []).map(r => String(r.user_id)));
  if (!teamMemberIds.has(String(user.id))) return json({error: 'forbidden'}, 403);

  const existingRecipientIds = new Set(rows.map(r => String(r.to_user_id)));
  const requestedIds = Array.isArray(body.userIds)
    ? [...new Set(body.userIds.map(id => String(id || '').trim()).filter(Boolean))]
    : [];
  if (!requestedIds.length) return json({error: 'invalid_recipients'}, 400);

  const toAdd = [];
  for (const uid of requestedIds) {
    if (uid === String(user.id)) continue;
    if (!teamMemberIds.has(uid)) return json({error: 'recipient_not_in_team'}, 400);
    if (!existingRecipientIds.has(uid)) toAdd.push(uid);
  }
  if (!toAdd.length) {
    return json({
      batchId: lead.batch_id || null,
      added: [],
      delegations: rows.map(formatDelegation),
    });
  }

  const now = new Date().toISOString();
  const batchId = lead.batch_id || crypto.randomUUID();
  if (!lead.batch_id) {
    // Upgrade single delegation into batch without altering its status/history/schedule
    await db.prepare('UPDATE delegated_tasks SET batch_id = ?, updated_at = ? WHERE id = ?')
      .bind(batchId, now, lead.id).run();
  }

  const schedDate = body.date !== undefined ? (parseValidDate(body.date).value ?? null) : lead.date;
  const schedTime = body.time !== undefined ? (parseValidTime(body.time).value ?? null) : lead.time;
  const schedSlot = Number.isInteger(body.slot) ? body.slot : lead.slot;
  const addedIds = [];
  for (const recipientId of toAdd) {
    const id = crypto.randomUUID();
    addedIds.push(id);
    await db.prepare(
      `INSERT INTO delegated_tasks
       (id, team_id, batch_id, from_user_id, to_user_id, project_id, project_name, project_color, title, note, date, time, slot, priority, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    ).bind(
      id, teamId, batchId, user.id, recipientId,
      lead.project_id, lead.project_name, lead.project_color,
      lead.title, lead.note, schedDate, schedTime, schedSlot, lead.priority, now, now
    ).run();
  }

  const allDelegations = (await getDelegationsByBatchId(db, batchId)).map(formatDelegation);
  const addedSet = new Set(addedIds);
  const addedDelegations = allDelegations.filter(d => addedSet.has(String(d.id)));
  await Promise.allSettled(addedDelegations.map(d => pushToUserDevices(db, env, [d.toUserId], {
    type: 'delegation',
    id: d.id,
    batchId,
    fromName: d.fromName,
    toName: d.toName,
    title: d.title,
    teamName: d.teamName,
  })));
  await syncDelegationsToGoogleCalendar(db, env, addedDelegations);
  return json({batchId, added: addedDelegations, delegations: allDelegations}, 201);
}

async function handleDelegationItem(request, db, env, user, delegationId) {
  await ensureMeetingSchema(db);
  const existing = await getDelegationById(db, delegationId);
  if (!existing) return json({error: 'not_found'}, 404);

  const isSender = existing.from_user_id === user.id;
  const isRecipient = existing.to_user_id === user.id;
  let isMeetingLead = false;
  if (!isSender && existing.meeting_session_id) {
    const perm = await isTeamManager(db, existing.team_id, user.id);
    isMeetingLead = Boolean(perm.canManage);
  }
  if (!isSender && !isRecipient && !isMeetingLead) return json({error: 'forbidden'}, 403);

  if (request.method === 'DELETE') {
    if (!isSender && !isMeetingLead) return json({error: 'forbidden'}, 403);
    await db.prepare('DELETE FROM delegated_tasks WHERE id = ?').bind(delegationId).run();
    const wasPublished = existing.is_published === undefined || existing.is_published === null || Boolean(Number(existing.is_published));
    if (wasPublished) {
      await pushToUserDevices(db, env, [existing.to_user_id], {
        type: 'delegation-deleted',
        id: existing.id,
        batchId: existing.batch_id || null,
        fromName: existing.from_name,
        toName: existing.to_name,
        title: existing.title,
        teamName: existing.team_name,
      }).catch(() => {});
      await deleteDelegationCalendarEvent(db, env, existing.to_user_id, delegationId);
    }
    return json({ok: true, id: delegationId});
  }

  if (request.method !== 'PATCH') return json({}, 405);
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return json({}, parsed.status);
  const body = parsed.data || {};
  const now = new Date().toISOString();

  if (!isSender && !isMeetingLead) {
    for (const field of RECIPIENT_FORBIDDEN_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(body, field) && body[field] !== undefined) {
        return json({error: 'recipient_read_only'}, 403);
      }
    }

    const hasStatus = body.status !== undefined;
    const hasSubtasks = Object.prototype.hasOwnProperty.call(body, 'subtasks') && body.subtasks !== undefined;
    const hasReschedule = body.rescheduleDate !== undefined
      || body.rescheduleTime !== undefined
      || body.rescheduleNote !== undefined;
    if (!hasStatus && !hasSubtasks && !hasReschedule) return json({error: 'empty_patch'}, 400);

    let nextSubtasksJson = existing.subtasks_json || null;
    let nextSubtasksList = parseSubtasksJson(existing.subtasks_json);
    let subtaskDoneCount = nextSubtasksList.filter(s => s.done).length;
    if (hasSubtasks) {
      const actorName = user.display_name || user.displayName || existing.to_name || null;
      const sRes = sanitizeSubtasks(body.subtasks, existing.subtasks_json, actorName, now);
      if (!sRes.ok) return json({error: sRes.error}, 400);
      nextSubtasksList = sRes.list;
      nextSubtasksJson = sRes.json;
      subtaskDoneCount = nextSubtasksList.filter(s => s.done).length;
    }

    let nextStatus = existing.status;
    let nextStartedAt = existing.started_at || null;
    let nextCompletedAt = existing.completed_at;
    let statusChanged = false;
    if (hasStatus) {
      if (!['done', 'pending', 'in_progress'].includes(body.status)) return json({error: 'invalid_status'}, 400);
      nextStatus = body.status;
      statusChanged = nextStatus !== existing.status;
      if (nextStatus === 'in_progress') {
        nextStartedAt = existing.started_at || now;
        nextCompletedAt = null;
      } else if (nextStatus === 'done') {
        nextCompletedAt = now;
      } else {
        nextStartedAt = null;
        nextCompletedAt = null;
      }
    } else if (hasSubtasks && existing.status === 'pending' && subtaskDoneCount > 0) {
      nextStatus = 'in_progress';
      nextStartedAt = existing.started_at || now;
      nextCompletedAt = null;
      statusChanged = true;
    }

    let nextReschedDate = existing.reschedule_date;
    let nextReschedTime = existing.reschedule_time;
    let nextReschedNote = existing.reschedule_note;
    let nextReschedAt = existing.reschedule_at;
    let rescheduleSubmitted = false;
    if (hasReschedule) {
      let candDate = null;
      if (body.rescheduleDate !== undefined && body.rescheduleDate !== null && String(body.rescheduleDate).trim() !== '') {
        const pd = parseValidDate(body.rescheduleDate);
        if (!pd.ok) return json({error: 'invalid_date'}, 400);
        candDate = pd.value;
      }
      let candTime = null;
      if (body.rescheduleTime !== undefined && body.rescheduleTime !== null && String(body.rescheduleTime).trim() !== '') {
        const pt = parseValidTime(body.rescheduleTime);
        if (!pt.ok) return json({error: 'invalid_time'}, 400);
        candTime = pt.value;
      }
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
       SET status = ?, started_at = ?, completed_at = ?, reschedule_date = ?, reschedule_time = ?, reschedule_note = ?, reschedule_at = ?, subtasks_json = ?, updated_at = ?
       WHERE id = ?`
    ).bind(
      nextStatus, nextStartedAt, nextCompletedAt, nextReschedDate, nextReschedTime, nextReschedNote, nextReschedAt, nextSubtasksJson, now, delegationId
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
    if (statusChanged && nextStatus === 'in_progress' && existing.status !== 'in_progress') {
      await pushToUserDevices(db, env, [existing.from_user_id], {
        type: 'delegation-in-progress',
        id: updated.id,
        fromName: updated.fromName,
        toName: updated.toName,
        title: updated.title,
        teamName: updated.teamName,
        ...(hasSubtasks ? {subtaskDone: subtaskDoneCount, subtaskTotal: nextSubtasksList.length} : {}),
      });
    } else if (hasSubtasks && !statusChanged) {
      await pushToUserDevices(db, env, [existing.from_user_id], {
        type: 'delegation-updated',
        id: updated.id,
        batchId: updated.batchId || null,
        fromName: updated.fromName,
        toName: updated.toName,
        title: updated.title,
        teamName: updated.teamName,
        subtaskDone: subtaskDoneCount,
        subtaskTotal: nextSubtasksList.length,
      }).catch(() => {});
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
    if (statusChanged) await syncDelegationsToGoogleCalendar(db, env, [updated]);
    return json({delegation: updated});
  }

  // Sender update
  const patch = await validateSenderPatchFields(db, body, existing.team_id);
  if (!patch.ok) return json({error: patch.error}, 400);

  const senderHasSubtasks = Object.prototype.hasOwnProperty.call(body, 'subtasks') && body.subtasks !== undefined;
  let senderSubtaskDone = 0;
  let senderSubtaskTotal = 0;
  if (senderHasSubtasks) {
    const actorName = user.display_name || user.displayName || existing.from_name || null;
    const sRes = sanitizeSubtasks(body.subtasks, existing.subtasks_json, actorName, now);
    if (!sRes.ok) return json({error: sRes.error}, 400);
    patch.sets.push('subtasks_json = ?');
    patch.binds.push(sRes.json);
    senderSubtaskTotal = sRes.list.length;
    senderSubtaskDone = sRes.list.filter(s => s.done).length;
  }

  if (existing.meeting_session_id && typeof body.toUserId === 'string' && body.toUserId.trim() && body.toUserId.trim() !== existing.to_user_id) {
    const nextUid = body.toUserId.trim();
    const memberOk = await db.prepare('SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ?')
      .bind(existing.team_id, nextUid).first();
    if (!memberOk) return json({error: 'not_team_member'}, 403);
    patch.sets.push('to_user_id = ?');
    patch.binds.push(nextUid);
  }

  if (body.status !== undefined) {
    if (!['done', 'pending', 'in_progress'].includes(body.status)) return json({error: 'invalid_status'}, 400);
    if (body.status === 'done') {
      patch.sets.push('status = ?', 'completed_at = COALESCE(completed_at, ?)');
      patch.binds.push('done', now);
    } else if (body.status === 'in_progress') {
      patch.sets.push('status = ?', 'started_at = COALESCE(started_at, ?)', 'completed_at = NULL');
      patch.binds.push('in_progress', now);
    } else {
      patch.sets.push('status = ?', 'started_at = NULL', 'completed_at = NULL');
      patch.binds.push('pending');
    }
  } else if (senderHasSubtasks && existing.status === 'pending' && senderSubtaskDone > 0) {
    patch.sets.push('status = ?', 'started_at = COALESCE(started_at, ?)', 'completed_at = NULL');
    patch.binds.push('in_progress', now);
  }

  if (!patch.sets.length) {
    return json({delegation: formatDelegation(existing), noop: true});
  }

  patch.sets.push('updated_at = ?');
  patch.binds.push(now, delegationId);

  await db.prepare(`UPDATE delegated_tasks SET ${patch.sets.join(', ')} WHERE id = ?`)
    .bind(...patch.binds).run();

  const updated = formatDelegation(await getDelegationById(db, delegationId));
  const decision = ['accepted', 'rejected', 'seen'].includes(body.rescheduleDecision) ? body.rescheduleDecision : null;
  if (updated.isPublished !== false) {
    await pushToUserDevices(db, env, [updated.toUserId], {
      type: 'delegation-updated',
      id: updated.id,
      batchId: updated.batchId || null,
      fromName: updated.fromName,
      toName: updated.toName,
      title: updated.title,
      teamName: updated.teamName,
      ...(decision ? {rescheduleDecision: decision} : {}),
      ...(senderHasSubtasks ? {subtaskDone: senderSubtaskDone, subtaskTotal: senderSubtaskTotal} : {}),
    }).catch(() => {});
    await syncDelegationsToGoogleCalendar(db, env, [updated]);
  }
  return json({delegation: updated});
}

const MAX_PERSONAL_SYNC_BYTES = 524288;
let userSyncSchemaChecked = false;

async function ensureUserSyncTable(db) {
  if (!db || userSyncSchemaChecked) return;
  try {
    await db.prepare(`CREATE TABLE IF NOT EXISTS user_sync_state (
      user_id TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    )`).run();
    userSyncSchemaChecked = true;
  } catch {}
}

function sanitizePersonalSyncData(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const tasks = Array.isArray(raw.tasks) ? raw.tasks.filter(t => t && typeof t === 'object' && t.id != null) : [];
  const projects = Array.isArray(raw.projects) ? raw.projects.filter(p => p && typeof p === 'object' && typeof p.id === 'string' && p.id) : [];
  const dailyReports = raw.dailyReports && typeof raw.dailyReports === 'object' && !Array.isArray(raw.dailyReports) ? raw.dailyReports : {};
  const metaRaw = raw.meta && typeof raw.meta === 'object' && !Array.isArray(raw.meta) ? raw.meta : {};
  const cleanMap = obj => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === 'string' && v.length <= 40) out[String(k).slice(0, 80)] = v;
    }
    return out;
  };
  return {
    tasks,
    projects,
    dailyReports,
    meta: {
      taskTimes: cleanMap(metaRaw.taskTimes),
      projectTimes: cleanMap(metaRaw.projectTimes),
      reportTimes: cleanMap(metaRaw.reportTimes),
      deletedTasks: cleanMap(metaRaw.deletedTasks),
      deletedProjects: cleanMap(metaRaw.deletedProjects),
      deletedReports: cleanMap(metaRaw.deletedReports),
    },
  };
}

async function handleTeamSync(request, db, user) {
  await ensureUserSyncTable(db);
  if (request.method === 'GET') {
    const row = await db.prepare('SELECT payload_json, version, updated_at FROM user_sync_state WHERE user_id = ?')
      .bind(user.id).first();
    if (!row) return json({ok: true, version: 0, updatedAt: null, data: null});
    let data = null;
    try { data = JSON.parse(row.payload_json); } catch { data = null; }
    return json({ok: true, version: Number(row.version) || 1, updatedAt: row.updated_at || null, data});
  }
  if (request.method !== 'PUT') return json({}, 405);
  const parsed = await readJsonBody(request, MAX_PERSONAL_SYNC_BYTES);
  if (!parsed.ok) return json({error: parsed.status === 413 ? 'sync_payload_too_large' : 'invalid_json'}, parsed.status);
  const body = parsed.data || {};
  const cleanData = sanitizePersonalSyncData(body.data);
  if (!cleanData) return json({error: 'invalid_sync_data'}, 400);
  const baseVersion = body.baseVersion === undefined || body.baseVersion === null
    ? null
    : Number(body.baseVersion);
  if (baseVersion !== null && (!Number.isInteger(baseVersion) || baseVersion < 0)) {
    return json({error: 'invalid_base_version'}, 400);
  }
  const existing = await db.prepare('SELECT payload_json, version, updated_at FROM user_sync_state WHERE user_id = ?')
    .bind(user.id).first();
  const currentVersion = existing ? (Number(existing.version) || 1) : 0;
  if (baseVersion !== null && currentVersion !== baseVersion) {
    let existingData = null;
    if (existing?.payload_json) {
      try { existingData = JSON.parse(existing.payload_json); } catch {}
    }
    return json({
      error: 'version_conflict',
      version: currentVersion,
      updatedAt: existing?.updated_at || null,
      data: existingData,
    }, 409);
  }
  const nextVersion = currentVersion + 1;
  const now = new Date().toISOString();
  const serialized = JSON.stringify(cleanData);
  if (serialized.length > MAX_PERSONAL_SYNC_BYTES) {
    return json({error: 'sync_payload_too_large'}, 413);
  }
  if (existing) {
    await db.prepare('UPDATE user_sync_state SET payload_json = ?, version = ?, updated_at = ? WHERE user_id = ?')
      .bind(serialized, nextVersion, now, user.id).run();
  } else {
    await db.prepare('INSERT INTO user_sync_state (user_id, payload_json, version, updated_at) VALUES (?, ?, ?, ?)')
      .bind(user.id, serialized, nextVersion, now).run();
  }
  return json({ok: true, version: nextVersion, updatedAt: now});
}

const NUDGE_COOLDOWN_MS = 20 * 3600_000;
let delegatedNudgeColChecked = false;

async function ensureDelegationsNudgedCol(db) {
  if (!db || delegatedNudgeColChecked) return;
  try {
    const {results} = await db.prepare('PRAGMA table_info(delegated_tasks)').all();
    const hasCol = (results || []).some(col => col?.name === 'last_nudged_at');
    if (!hasCol) {
      await db.prepare('ALTER TABLE delegated_tasks ADD COLUMN last_nudged_at TEXT').run();
    }
    delegatedNudgeColChecked = true;
  } catch {}
}

async function handleDelegationNudge(request, db, env, user) {
  if (request.method !== 'POST') return json({}, 405);
  await ensureDelegationsNudgedCol(db);
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return json({}, parsed.status);
  const body = parsed.data || {};
  const rawBatchId = typeof body.batchId === 'string' && body.batchId.trim() ? body.batchId.trim() : null;
  const rawDelId = typeof body.delegationId === 'string' && body.delegationId.trim() ? body.delegationId.trim() : null;
  if (!rawBatchId && !rawDelId) return json({error: 'missing_target'}, 400);

  let rows = rawBatchId ? await getDelegationsByBatchId(db, rawBatchId) : [];
  if (!rows.length && rawDelId) {
    const single = await getDelegationById(db, rawDelId);
    if (single) rows = [single];
  }
  if (!rows.length) return json({error: 'not_found'}, 404);
  if (!rows.every(r => r.from_user_id === user.id)) return json({error: 'forbidden'}, 403);

  const openRows = rows.filter(r => r.status !== 'done');
  if (!openRows.length) return json({error: 'already_done'}, 400);

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const eligible = openRows.filter(r => {
    const lastMs = Date.parse(r.last_nudged_at || '');
    return !Number.isFinite(lastMs) || nowMs - lastMs >= NUDGE_COOLDOWN_MS;
  });
  if (!eligible.length) {
    const lastNudgedAt = openRows.map(r => r.last_nudged_at).filter(Boolean).sort().pop() || null;
    const nextAllowedAt = lastNudgedAt ? new Date(Date.parse(lastNudgedAt) + NUDGE_COOLDOWN_MS).toISOString() : null;
    return json({error: 'nudge_rate_limited', lastNudgedAt, nextAllowedAt}, 429);
  }

  for (const r of eligible) {
    await db.prepare('UPDATE delegated_tasks SET last_nudged_at = ?, updated_at = ? WHERE id = ?')
      .bind(nowIso, nowIso, r.id).run();
  }

  const updatedRows = rawBatchId
    ? await getDelegationsByBatchId(db, rawBatchId)
    : [await getDelegationById(db, rawDelId)];
  const delegations = updatedRows.filter(Boolean).map(formatDelegation);
  const eligibleIds = new Set(eligible.map(r => String(r.id)));
  const nudged = delegations.filter(d => eligibleIds.has(String(d.id)));
  await Promise.allSettled(nudged.map(d => pushToUserDevices(db, env, [d.toUserId], {
    type: 'delegation-nudge',
    id: d.id,
    batchId: d.batchId || null,
    fromName: d.fromName,
    toName: d.toName,
    title: d.title,
    teamName: d.teamName,
  })));
  return json({
    ok: true,
    nudged,
    skippedCount: openRows.length - eligible.length,
    delegations,
  });
}

async function handleMeetingsCollection(request, db, env, user, url) {
  await ensureMeetingSchema(db);
  if (request.method === 'GET') {
    const teamId = String(url.searchParams.get('teamId') || '').trim();
    if (!teamId) return json({error: 'missing_team_id'}, 400);
    const perm = await isTeamManager(db, teamId, user.id);
    if (!perm.exists) return json({error: 'team_not_found'}, 404);
    if (!perm.isMember) return json({error: 'forbidden'}, 403);

    const {results: sessionRows} = await db.prepare(
      'SELECT * FROM meeting_sessions WHERE team_id = ? ORDER BY meeting_date DESC, created_at DESC'
    ).bind(teamId).all();
    const sessions = (sessionRows || []).map(formatMeetingSession);
    const openSession = sessions.find(s => s.status === 'open') || sessions[0] || null;

    const {results: itemRows} = await db.prepare(
      `${DELEGATION_SELECT} WHERE dt.team_id = ? AND dt.meeting_session_id IS NOT NULL ORDER BY dt.created_at DESC`
    ).bind(teamId).all();
    const items = (itemRows || []).map(formatDelegation);

    const {results: memberRows} = await db.prepare(
      `SELECT u.id AS user_id, u.display_name, tm.is_lead
       FROM team_members tm
       JOIN users u ON u.id = tm.user_id
       WHERE tm.team_id = ?
       ORDER BY tm.is_lead DESC, tm.joined_at ASC`
    ).bind(teamId).all();
    const members = (memberRows || []).map(m => ({
      userId: m.user_id,
      displayName: m.display_name,
      isLead: Boolean(m.is_lead),
      isCreator: m.user_id === perm.team.created_by,
    }));

    const {results: projectRows} = await db.prepare(
      'SELECT id, name, color FROM team_projects WHERE team_id = ? ORDER BY created_at ASC'
    ).bind(teamId).all();
    const projects = (projectRows || []).map(p => ({id: p.id, name: p.name, color: p.color || '#B5DA32'}));

    return json({
      teamId,
      teamName: perm.team.name,
      canManage: perm.canManage,
      sessions,
      activeSessionId: openSession ? openSession.id : null,
      items,
      members,
      projects,
    });
  }

  if (request.method === 'POST') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return json({}, parsed.status);
    const body = parsed.data || {};
    const teamId = typeof body.teamId === 'string' ? body.teamId.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
    const parsedDate = parseValidDate(body.meetingDate || new Date().toISOString().slice(0, 10));
    if (!teamId || !title || !parsedDate.ok || !parsedDate.value) {
      return json({error: 'invalid_meeting_session'}, 400);
    }
    const perm = await isTeamManager(db, teamId, user.id);
    if (!perm.exists) return json({error: 'team_not_found'}, 404);
    if (!perm.canManage) return json({error: 'forbidden'}, 403);

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    await db.prepare(
      `UPDATE meeting_sessions SET status = 'closed', closed_at = COALESCE(closed_at, ?) WHERE team_id = ? AND status = 'open'`
    ).bind(now, teamId).run();
    await db.prepare(
      `INSERT INTO meeting_sessions (id, team_id, title, meeting_date, status, created_by, created_at, closed_at)
       VALUES (?, ?, ?, ?, 'open', ?, ?, NULL)`
    ).bind(id, teamId, title, parsedDate.value, user.id, now).run();

    let carriedOverCount = 0;
    if (body.carryOver !== false) {
      const carryRes = await db.prepare(
        `UPDATE delegated_tasks
         SET meeting_session_id = ?, carry_over_count = COALESCE(carry_over_count, 0) + 1, updated_at = ?
         WHERE team_id = ? AND meeting_session_id IS NOT NULL AND meeting_session_id != ? AND status != 'done'`
      ).bind(id, now, teamId, id).run();
      carriedOverCount = Number(carryRes?.meta?.changes || 0);
    }

    const row = await db.prepare('SELECT * FROM meeting_sessions WHERE id = ?').bind(id).first();
    return json({session: formatMeetingSession(row), carriedOverCount}, 201);
  }

  return json({}, 405);
}

async function handleMeetingSessionItem(request, db, env, user, sessionId) {
  await ensureMeetingSchema(db);
  const sess = await db.prepare('SELECT * FROM meeting_sessions WHERE id = ?').bind(sessionId).first();
  if (!sess) return json({error: 'not_found'}, 404);
  const perm = await isTeamManager(db, sess.team_id, user.id);
  if (!perm.isMember) return json({error: 'forbidden'}, 403);
  if (!perm.canManage) return json({error: 'forbidden'}, 403);

  if (request.method !== 'PATCH') return json({}, 405);
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return json({}, parsed.status);
  const body = parsed.data || {};
  const sets = [];
  const binds = [];
  const now = new Date().toISOString();

  if (body.title !== undefined) {
    const t = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
    if (!t) return json({error: 'invalid_title'}, 400);
    sets.push('title = ?');
    binds.push(t);
  }
  if (body.meetingDate !== undefined) {
    const pd = parseValidDate(body.meetingDate);
    if (!pd.ok || !pd.value) return json({error: 'invalid_date'}, 400);
    sets.push('meeting_date = ?');
    binds.push(pd.value);
  }
  if (body.status !== undefined) {
    if (!['open', 'closed'].includes(body.status)) return json({error: 'invalid_status'}, 400);
    sets.push('status = ?', body.status === 'closed' ? 'closed_at = COALESCE(closed_at, ?)' : 'closed_at = NULL');
    binds.push(body.status);
    if (body.status === 'closed') binds.push(now);
  }
  if (!sets.length) return json({session: formatMeetingSession(sess), noop: true});
  binds.push(sessionId);
  await db.prepare(`UPDATE meeting_sessions SET ${sets.join(', ')} WHERE id = ?`).bind(...binds).run();
  const updated = await db.prepare('SELECT * FROM meeting_sessions WHERE id = ?').bind(sessionId).first();
  return json({session: formatMeetingSession(updated)});
}

async function handleMeetingCreateActionItem(request, db, env, user, sessionId) {
  await ensureMeetingSchema(db);
  if (request.method !== 'POST') return json({}, 405);
  const sess = await db.prepare('SELECT * FROM meeting_sessions WHERE id = ?').bind(sessionId).first();
  if (!sess) return json({error: 'not_found'}, 404);
  const perm = await isTeamManager(db, sess.team_id, user.id);
  if (!perm.canManage) return json({error: 'forbidden'}, 403);

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return json({}, parsed.status);
  const body = parsed.data || {};
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const rawIds = Array.isArray(body.toUserIds)
    ? [...new Set(body.toUserIds.map(id => (typeof id === 'string' ? id.trim() : '')).filter(Boolean))]
    : [];
  const singleId = typeof body.toUserId === 'string' ? body.toUserId.trim() : '';
  const targetUserIds = rawIds.length ? rawIds : (singleId ? [singleId] : []);
  if (!title || title.length > 500 || !targetUserIds.length) return json({error: 'invalid_delegation'}, 400);

  const {results: teamMemberRows} = await db.prepare('SELECT user_id FROM team_members WHERE team_id = ?')
    .bind(sess.team_id).all();
  const memberSet = new Set((teamMemberRows || []).map(r => String(r.user_id)));
  if (targetUserIds.some(uid => !memberSet.has(uid))) return json({error: 'not_team_member'}, 403);

  const note = typeof body.note === 'string' ? body.note.slice(0, 2000) : '';
  const parsedDate = parseValidDate(body.date);
  if (!parsedDate.ok) return json({error: 'invalid_date'}, 400);
  const parsedTime = parseValidTime(body.time);
  if (!parsedTime.ok) return json({error: 'invalid_time'}, 400);
  const priority = body.priority === undefined ? 2 : Number(body.priority);
  if (!Number.isSafeInteger(priority) || priority < 1 || priority > 3) return json({error: 'invalid_priority'}, 400);

  const projectRes = await resolveTeamProject(db, sess.team_id, body.projectId);
  if (!projectRes.ok) return json({error: 'invalid_project'}, 400);

  const now = new Date().toISOString();
  const actorName = user.display_name || user.displayName || null;
  const subtasksRes = body.subtasks !== undefined
    ? sanitizeSubtasks(body.subtasks, null, actorName, now)
    : {ok: true, list: [], json: null};
  if (!subtasksRes.ok) return json({error: subtasksRes.error}, 400);

  const publishNow = body.publishNow === true;
  const batchId = targetUserIds.length > 1 ? crypto.randomUUID() : null;
  const createdItems = [];
  for (const recipientId of targetUserIds) {
    const id = crypto.randomUUID();
    await db.prepare(
      `INSERT INTO delegated_tasks
       (id, team_id, batch_id, from_user_id, to_user_id, project_id, project_name, project_color, title, note, date, time, slot, priority, status, subtasks_json, meeting_session_id, carry_over_count, is_published, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'pending', ?, ?, 0, ?, ?, ?)`
    ).bind(
      id, sess.team_id, batchId, user.id, recipientId,
      projectRes.project?.id || null, projectRes.project?.name || null, projectRes.project?.color || null,
      title, note, parsedDate.value, parsedTime.value, priority, subtasksRes.json, sessionId, publishNow ? 1 : 0, now, now
    ).run();
    createdItems.push(formatDelegation(await getDelegationById(db, id)));
  }

  if (publishNow) {
    await Promise.allSettled(
      createdItems.filter(d => d.toUserId !== user.id).map(d => pushToUserDevices(db, env, [d.toUserId], {
        type: 'delegation',
        id: d.id,
        batchId: d.batchId || null,
        fromName: d.fromName,
        toName: d.toName,
        title: d.title,
        teamName: d.teamName,
      }))
    );
    await syncDelegationsToGoogleCalendar(db, env, createdItems);
  }
  return json({item: createdItems[0], items: createdItems, batchId}, 201);
}

async function handleMeetingPublishSession(request, db, env, user, sessionId) {
  await ensureMeetingSchema(db);
  if (request.method !== 'POST') return json({}, 405);
  const sess = await db.prepare('SELECT * FROM meeting_sessions WHERE id = ?').bind(sessionId).first();
  if (!sess) return json({error: 'not_found'}, 404);
  const perm = await isTeamManager(db, sess.team_id, user.id);
  if (!perm.canManage) return json({error: 'forbidden'}, 403);

  const {results: draftRows} = await db.prepare(
    `${DELEGATION_SELECT} WHERE dt.meeting_session_id = ? AND COALESCE(dt.is_published, 1) = 0`
  ).bind(sessionId).all();
  if (!draftRows?.length) {
    return json({publishedCount: 0, items: []});
  }

  const now = new Date().toISOString();
  await db.prepare(
    `UPDATE delegated_tasks SET is_published = 1, updated_at = ? WHERE meeting_session_id = ? AND COALESCE(is_published, 1) = 0`
  ).bind(now, sessionId).run();

  const ids = draftRows.map(r => r.id);
  const placeholders = ids.map(() => '?').join(', ');
  const {results: publishedRows} = await db.prepare(
    `${DELEGATION_SELECT} WHERE dt.id IN (${placeholders})`
  ).bind(...ids).all();
  const items = (publishedRows || []).map(formatDelegation);

  await Promise.allSettled(
    items.filter(d => d.toUserId !== user.id).map(d => pushToUserDevices(db, env, [d.toUserId], {
      type: 'delegation',
      id: d.id,
      fromName: d.fromName,
      toName: d.toName,
      title: d.title,
      teamName: d.teamName,
    }))
  );
  await syncDelegationsToGoogleCalendar(db, env, items);
  return json({publishedCount: items.length, items});
}

async function handleMeetingDeferItem(request, db, env, user, itemId) {
  await ensureMeetingSchema(db);
  if (request.method !== 'POST') return json({}, 405);
  const existing = await getDelegationById(db, itemId);
  if (!existing || !existing.meeting_session_id) return json({error: 'not_found'}, 404);
  const perm = await isTeamManager(db, existing.team_id, user.id);
  if (!perm.canManage) return json({error: 'forbidden'}, 403);

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return json({}, parsed.status);
  const body = parsed.data || {};
  const now = new Date().toISOString();

  let nextDate = existing.date;
  if (body.nextDate !== undefined && body.nextDate !== null && String(body.nextDate).trim() !== '') {
    const pd = parseValidDate(body.nextDate);
    if (!pd.ok) return json({error: 'invalid_date'}, 400);
    nextDate = pd.value;
  } else if (existing.date) {
    const dt = new Date(existing.date + 'T12:00:00Z');
    dt.setUTCDate(dt.getUTCDate() + 7);
    nextDate = dt.toISOString().slice(0, 10);
  }

  let nextSessionId = existing.meeting_session_id;
  if (typeof body.targetSessionId === 'string' && body.targetSessionId.trim()) {
    const target = await db.prepare('SELECT id, team_id FROM meeting_sessions WHERE id = ?').bind(body.targetSessionId.trim()).first();
    if (!target || target.team_id !== existing.team_id) return json({error: 'invalid_session'}, 400);
    nextSessionId = target.id;
  }

  await db.prepare(
    `UPDATE delegated_tasks
     SET date = ?, meeting_session_id = ?, carry_over_count = COALESCE(carry_over_count, 0) + 1, updated_at = ?
     WHERE id = ?`
  ).bind(nextDate, nextSessionId, now, itemId).run();

  const updated = formatDelegation(await getDelegationById(db, itemId));
  await syncDelegationsToGoogleCalendar(db, env, [updated]);
  return json({item: updated});
}

async function handleTeamRequest(request, env, path) {
  const db = env.DB;
  if (!db) return json({error: 'db_unavailable'}, 503);
  if (path === '/team/auth') return handleTeamAuth(request, db);

  const inviteMatch = /^\/team\/invite\/([^/]+)$/.exec(path);
  if (inviteMatch) return handleTeamInvitePreview(request, db, inviteMatch[1]);

  const session = await authenticateTeamSession(request, db);
  if (!session) return json({error: 'unauthorized'}, 401);
  const {user, tokenHash} = session;

  if (path === '/team/me') return handleTeamMe(request, db, user, tokenHash);
  if (path === '/team/sync') return handleTeamSync(request, db, user);
  if (path === '/team/logout') return handleTeamLogout(request, db, user, tokenHash);
  if (path === '/team/devices') return handleTeamDevices(request, db, user, tokenHash);
  const deviceItemMatch = /^\/team\/devices\/([^/]+)$/.exec(path);
  if (deviceItemMatch) {
    const devIdRes = decodeRouteParam(deviceItemMatch[1]);
    if (!devIdRes.ok) return json({error: 'invalid_id'}, 400);
    return handleTeamDeviceItem(request, db, user, tokenHash, devIdRes.value);
  }
  if (path === '/team/account') return handleTeamAccount(request, db, env, user);
  if (path === '/team/teams') return handleTeamCreate(request, db, user);

  const teamInviteRegenMatch = /^\/team\/teams\/([^/]+)\/invite-code$/.exec(path);
  if (teamInviteRegenMatch) {
    const teamIdRes = decodeRouteParam(teamInviteRegenMatch[1]);
    if (!teamIdRes.ok) return json({error: 'invalid_id'}, 400);
    return handleTeamInviteRegenerate(request, db, user, teamIdRes.value);
  }

  const teamLeaveMatch = /^\/team\/teams\/([^/]+)\/members\/me$/.exec(path);
  if (teamLeaveMatch) {
    const teamIdRes = decodeRouteParam(teamLeaveMatch[1]);
    if (!teamIdRes.ok) return json({error: 'invalid_id'}, 400);
    return handleTeamLeave(request, db, env, user, teamIdRes.value);
  }

  const teamItemMatch = /^\/team\/teams\/([^/]+)$/.exec(path);
  if (teamItemMatch) {
    const teamIdRes = decodeRouteParam(teamItemMatch[1]);
    if (!teamIdRes.ok) return json({error: 'invalid_id'}, 400);
    return handleTeamDelete(request, db, env, user, teamIdRes.value);
  }

  const teamMemberMatch = /^\/team\/teams\/([^/]+)\/members\/([^/]+)$/.exec(path);
  if (teamMemberMatch) {
    const teamIdRes = decodeRouteParam(teamMemberMatch[1]);
    const userIdRes = decodeRouteParam(teamMemberMatch[2]);
    if (!teamIdRes.ok || !userIdRes.ok) return json({error: 'invalid_id'}, 400);
    return handleTeamMemberUpdate(request, db, env, user, teamIdRes.value, userIdRes.value);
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
  if (path === '/team/push') return handleTeamPush(request, db, user, tokenHash);
  if (path === '/team/delegations') return handleDelegationsCollection(request, db, env, user);
  if (path === '/team/meetings') return handleMeetingsCollection(request, db, env, user, new URL(request.url));
  const meetingDeferMatch = /^\/team\/meetings\/items\/([^/]+)\/defer$/.exec(path);
  if (meetingDeferMatch) {
    const idRes = decodeRouteParam(meetingDeferMatch[1]);
    if (!idRes.ok) return json({error: 'invalid_id'}, 400);
    return handleMeetingDeferItem(request, db, env, user, idRes.value);
  }
  const meetingPublishMatch = /^\/team\/meetings\/([^/]+)\/publish$/.exec(path);
  if (meetingPublishMatch) {
    const idRes = decodeRouteParam(meetingPublishMatch[1]);
    if (!idRes.ok) return json({error: 'invalid_id'}, 400);
    return handleMeetingPublishSession(request, db, env, user, idRes.value);
  }
  const meetingItemsMatch = /^\/team\/meetings\/([^/]+)\/items$/.exec(path);
  if (meetingItemsMatch) {
    const idRes = decodeRouteParam(meetingItemsMatch[1]);
    if (!idRes.ok) return json({error: 'invalid_id'}, 400);
    return handleMeetingCreateActionItem(request, db, env, user, idRes.value);
  }
  const meetingSessionMatch = /^\/team\/meetings\/([^/]+)$/.exec(path);
  if (meetingSessionMatch) {
    const idRes = decodeRouteParam(meetingSessionMatch[1]);
    if (!idRes.ok) return json({error: 'invalid_id'}, 400);
    return handleMeetingSessionItem(request, db, env, user, idRes.value);
  }
  if (path === '/team/delegations/add-members') return handleDelegationAddMembers(request, db, env, user);
  if (path === '/team/delegations/nudge') return handleDelegationNudge(request, db, env, user);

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

const CALENDAR_SCOPE = 'openid email https://www.googleapis.com/auth/calendar.app.created';
const CALENDAR_DEFAULT_NAME = 'chika';
const CALENDAR_DEFAULT_TZ = 'Asia/Tehran';
const CALENDAR_DONE_COLOR_ID = '8';
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';
const GOOGLE_CALENDAR_API = 'https://www.googleapis.com/calendar/v3';

function toBase64Url(bytes) {
  let bin = '';
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < view.length; i++) bin += String.fromCharCode(view[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const padded = String(str || '').replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(String(str || '').length / 4) * 4, '=');
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function calendarSecretSource(env) {
  return String(env.CALENDAR_ENCRYPTION_KEY || env.GOOGLE_STATE_SECRET || env.GOOGLE_CLIENT_SECRET || 'chika-dev-calendar-secret');
}

async function importCalendarAesKey(env) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(calendarSecretSource(env)));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function importCalendarHmacKey(env) {
  const secret = String(env.GOOGLE_STATE_SECRET || env.GOOGLE_CLIENT_SECRET || calendarSecretSource(env));
  const raw = new TextEncoder().encode(secret);
  return crypto.subtle.importKey('raw', raw, {name: 'HMAC', hash: 'SHA-256'}, false, ['sign', 'verify']);
}

async function encryptCalendarSecret(plain, env) {
  const key = await importCalendarAesKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, new TextEncoder().encode(String(plain || '')));
  return `v1:${toBase64Url(iv)}:${toBase64Url(encrypted)}`;
}

async function decryptCalendarSecret(cipher, env) {
  const parts = String(cipher || '').split(':');
  if (parts.length !== 3 || parts[0] !== 'v1') throw new Error('invalid_cipher');
  const key = await importCalendarAesKey(env);
  const iv = fromBase64Url(parts[1]);
  const data = fromBase64Url(parts[2]);
  const decrypted = await crypto.subtle.decrypt({name: 'AES-GCM', iv}, key, data);
  return new TextDecoder().decode(decrypted);
}

async function signOAuthState(payload, env) {
  const encoded = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await importCalendarHmacKey(env);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encoded));
  return `${encoded}.${toBase64Url(sig)}`;
}

async function verifyOAuthState(token, env) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const key = await importCalendarHmacKey(env);
  const ok = await crypto.subtle.verify('HMAC', key, fromBase64Url(parts[1]), new TextEncoder().encode(parts[0]));
  if (!ok) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[0])));
    if (!parsed || typeof parsed.userId !== 'string' || !Number.isFinite(parsed.exp) || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function safeCalendarReturnUrl(rawUrl, appOrigin) {
  const base = String(appOrigin || '').replace(/\/+$/g, '');
  if (!base) return '/';
  const fallback = `${base}/karnama/`;
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return fallback;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.origin !== base) return fallback;
    parsed.searchParams.delete('gcal');
    parsed.searchParams.delete('reason');
    return parsed.href;
  } catch {
    return fallback;
  }
}

function redirectCalendarResult(returnUrl, status, reason = '') {
  const target = new URL(returnUrl);
  target.searchParams.set('gcal', status);
  if (reason) target.searchParams.set('reason', reason);
  return new Response(null, {status: 302, headers: {Location: target.href, 'Cache-Control': 'no-store'}});
}

function safeTimeZone(tz) {
  if (typeof tz !== 'string' || !tz.trim()) return CALENDAR_DEFAULT_TZ;
  try {
    new Intl.DateTimeFormat('en-US', {timeZone: tz.trim()});
    return tz.trim();
  } catch {
    return CALENDAR_DEFAULT_TZ;
  }
}

function todayInTimeZone(timeZone = CALENDAR_DEFAULT_TZ) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: safeTimeZone(timeZone),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
    return `${map.year}-${map.month}-${map.day}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function calendarTimeOffset(timeZone, dateStr) {
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    const probe = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    const parts = new Intl.DateTimeFormat('en-US', {timeZone: safeTimeZone(timeZone), timeZoneName: 'longOffset'}).formatToParts(probe);
    const raw = parts.find(p => p.type === 'timeZoneName')?.value || '';
    if (raw === 'GMT' || raw === 'UTC') return '+00:00';
    const match = /^GMT([+-]\d{2}:\d{2})$/.exec(raw);
    if (match) return match[1];
  } catch {}
  return '+03:30';
}

function addDaysToIso(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const pad = n => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

function addMinutesToLocalIso(dateStr, timeStr, minutes, offset) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, hh, mm + minutes, 0));
  const pad = n => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}T${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}:00${offset}`;
}

function calendarRecurrenceRule(rep, until) {
  const freq = rep === 'هر روز' || rep === 'هر چند ساعت' ? 'DAILY'
    : rep === 'هر هفته' ? 'WEEKLY'
    : rep === 'هر ماه' ? 'MONTHLY'
    : '';
  if (!freq) return undefined;
  let rule = `RRULE:FREQ=${freq}`;
  if (typeof until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(until)) {
    rule += `;UNTIL=${until.replace(/-/g, '')}T235959Z`;
  }
  return [rule];
}

function buildGoogleEventResource(item, timeZone = CALENDAR_DEFAULT_TZ) {
  const tz = safeTimeZone(timeZone);
  const date = parseValidDate(item.date);
  if (!date.ok || !date.value) return null;
  const parsedTime = parseValidTime(item.time);
  const timeVal = parsedTime.ok ? parsedTime.value : null;
  const done = Boolean(item.done || item.status === 'done');
  const title = String(item.title || '').trim();
  if (!title) return null;

  const summary = `${done ? '✓ ' : ''}${title}`.slice(0, 500);
  const descLines = [];
  if (item.sourceKind === 'delegated') {
    if (item.fromName) descLines.push(`از طرف: ${item.fromName}`);
    if (item.teamName) descLines.push(`تیم: ${item.teamName}`);
  }
  if (item.projectName) descLines.push(`پروژه: ${item.projectName}`);
  const cleanNote = String(item.note || '').trim();
  if (cleanNote && cleanNote !== title) descLines.push(cleanNote);
  if (descLines.length) descLines.push('');
  descLines.push('ثبت‌شده در chika');

  let start;
  let end;
  if (timeVal) {
    const durationMin = Number.isSafeInteger(item.durationMin) && item.durationMin >= 5 && item.durationMin <= 720
      ? item.durationMin : 30;
    const offset = calendarTimeOffset(tz, date.value);
    start = {dateTime: `${date.value}T${timeVal}:00${offset}`, timeZone: tz};
    end = {dateTime: addMinutesToLocalIso(date.value, timeVal, durationMin, offset), timeZone: tz};
  } else {
    start = {date: date.value};
    end = {date: addDaysToIso(date.value, 1)};
  }

  const event = {
    summary,
    description: descLines.join('\n').slice(0, 3000),
    start,
    end,
    reminders: (timeVal && !done)
      ? {useDefault: false, overrides: [{method: 'popup', minutes: 15}, {method: 'popup', minutes: 0}]}
      : {useDefault: false, overrides: []},
    extendedProperties: {
      private: {
        chikaSourceKind: String(item.sourceKind || 'personal'),
        chikaSourceId: String(item.sourceId),
      },
    },
  };
  if (done) event.colorId = CALENDAR_DONE_COLOR_ID;
  const recurrence = calendarRecurrenceRule(item.rep, item.until);
  if (recurrence) event.recurrence = recurrence;
  return event;
}

function decodeEmailFromIdToken(idToken) {
  try {
    const parts = String(idToken || '').split('.');
    if (parts.length < 2) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[1])));
    return typeof payload?.email === 'string' && payload.email ? payload.email : null;
  } catch {
    return null;
  }
}

async function exchangeGoogleToken(params) {
  const body = new URLSearchParams(params);
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: body.toString(),
  });
  const data = await res.json().catch(() => ({}));
  return {ok: res.ok, status: res.status, data};
}

async function refreshConnectionAccessToken(db, env, conn) {
  const refreshToken = await decryptCalendarSecret(conn.refresh_token, env);
  const res = await exchangeGoogleToken({
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });
  const now = new Date().toISOString();
  if (!res.ok || !res.data?.access_token) {
    const errCode = res.data?.error === 'invalid_grant' ? 'google_revoked' : `token_refresh_${res.status || 'failed'}`;
    conn.last_error = errCode;
    await db.prepare('UPDATE calendar_connections SET last_error = ?, updated_at = ? WHERE user_id = ?')
      .bind(errCode, now, conn.user_id).run();
    return null;
  }
  const expiresAt = new Date(Date.now() + Math.max(60, Number(res.data.expires_in) || 3600) * 1000).toISOString();
  const encAccess = await encryptCalendarSecret(res.data.access_token, env);
  await db.prepare(
    'UPDATE calendar_connections SET access_token = ?, access_expires_at = ?, last_error = NULL, updated_at = ? WHERE user_id = ?'
  ).bind(encAccess, expiresAt, now, conn.user_id).run();
  conn.access_token = encAccess;
  conn.access_expires_at = expiresAt;
  conn.last_error = null;
  return res.data.access_token;
}

async function getValidAccessToken(db, env, conn, forceRefresh = false) {
  if (!forceRefresh && conn.access_token && conn.access_expires_at) {
    const expiresMs = Date.parse(conn.access_expires_at);
    if (Number.isFinite(expiresMs) && expiresMs - Date.now() > 60_000) {
      try {
        return await decryptCalendarSecret(conn.access_token, env);
      } catch {}
    }
  }
  return refreshConnectionAccessToken(db, env, conn);
}

async function googleCalendarFetch(db, env, conn, url, options = {}) {
  let token = await getValidAccessToken(db, env, conn, false);
  if (!token) return {ok: false, status: 401, data: {error: 'token_unavailable'}};
  const run = accessToken => fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.body ? {'Content-Type': 'application/json'} : {}),
      ...(options.headers || {}),
    },
  });
  let res = await run(token);
  if (res.status === 401) {
    token = await getValidAccessToken(db, env, conn, true);
    if (!token) return {ok: false, status: 401, data: {error: 'token_unavailable'}};
    res = await run(token);
  }
  const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
  return {ok: res.ok, status: res.status, data};
}

async function ensureSecondaryChikaCalendar(db, env, conn) {
  if (conn._verifiedCalendarId && conn._verifiedCalendarId === conn.calendar_id) {
    return conn._verifiedCalendarId;
  }
  if (conn.calendar_id) {
    const check = await googleCalendarFetch(
      db, env, conn,
      `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(conn.calendar_id)}`
    );
    if (check.ok && check.data?.id) {
      await googleCalendarFetch(
        db, env, conn,
        `${GOOGLE_CALENDAR_API}/users/me/calendarList/${encodeURIComponent(check.data.id)}?colorRgbFormat=true`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            backgroundColor: '#b5da32',
            foregroundColor: '#101408',
            selected: true,
            defaultReminders: [{method: 'popup', minutes: 15}],
          }),
        }
      ).catch(() => {});
      conn._verifiedCalendarId = check.data.id;
      return check.data.id;
    }
    if (check.status !== 404 && check.status !== 410 && !check.ok) return null;
  }

  const list = await googleCalendarFetch(db, env, conn, `${GOOGLE_CALENDAR_API}/users/me/calendarList`);
  const existing = list.ok && Array.isArray(list.data?.items)
    ? list.data.items.find(c => !c.primary && c.summary === CALENDAR_DEFAULT_NAME) : null;
  let calId = existing?.id || null;
  if (!calId) {
    const created = await googleCalendarFetch(db, env, conn, `${GOOGLE_CALENDAR_API}/calendars`, {
      method: 'POST',
      body: JSON.stringify({
        summary: CALENDAR_DEFAULT_NAME,
        timeZone: safeTimeZone(conn.sync_timezone),
      }),
    });
    if (!created.ok || !created.data?.id) return null;
    calId = created.data.id;
  }

  await googleCalendarFetch(
    db, env, conn,
    `${GOOGLE_CALENDAR_API}/users/me/calendarList/${encodeURIComponent(calId)}?colorRgbFormat=true`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        backgroundColor: '#b5da32',
        foregroundColor: '#101408',
        selected: true,
        defaultReminders: [{method: 'popup', minutes: 15}],
      }),
    }
  );
  conn.calendar_id = calId;
  conn._verifiedCalendarId = calId;
  await db.prepare('UPDATE calendar_connections SET calendar_id = ?, updated_at = ? WHERE user_id = ?')
    .bind(calId, new Date().toISOString(), conn.user_id).run();
  return calId;
}

async function upsertMappedCalendarEvent(db, env, conn, item) {
  const resource = buildGoogleEventResource(item, conn.sync_timezone);
  if (!resource) return {action: 'skipped'};

  const payloadJson = JSON.stringify(resource);
  const payloadHash = await sha256Hex(payloadJson);
  const mapping = await db.prepare(
    'SELECT id, google_calendar_id, google_event_id, payload_hash FROM calendar_event_map WHERE user_id = ? AND source_kind = ? AND source_id = ?'
  ).bind(conn.user_id, item.sourceKind, String(item.sourceId)).first();

  if (mapping && mapping.payload_hash === payloadHash && conn.calendar_id && mapping.google_calendar_id === conn.calendar_id) {
    return {action: 'unchanged'};
  }

  const calId = await ensureSecondaryChikaCalendar(db, env, conn);
  if (!calId) return {action: 'error'};

  const now = new Date().toISOString();
  if (mapping && mapping.google_event_id) {
    const patchRes = await googleCalendarFetch(
      db, env, conn,
      `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(mapping.google_event_id)}`,
      {method: 'PATCH', body: payloadJson}
    );
    if (patchRes.ok) {
      await db.prepare('UPDATE calendar_event_map SET payload_hash = ?, google_calendar_id = ?, updated_at = ? WHERE id = ?')
        .bind(payloadHash, calId, now, mapping.id).run();
      return {action: 'updated'};
    }
    if (patchRes.status !== 404 && patchRes.status !== 410) {
      await db.prepare('UPDATE calendar_connections SET last_error = ?, updated_at = ? WHERE user_id = ?')
        .bind(`event_patch_${patchRes.status}`, now, conn.user_id).run();
      return {action: 'error'};
    }
  }

  const createRes = await googleCalendarFetch(
    db, env, conn,
    `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(calId)}/events`,
    {method: 'POST', body: payloadJson}
  );
  if (!createRes.ok || !createRes.data?.id) {
    await db.prepare('UPDATE calendar_connections SET last_error = ?, updated_at = ? WHERE user_id = ?')
      .bind(`event_create_${createRes.status || 'failed'}`, now, conn.user_id).run();
    return {action: 'error'};
  }

  if (mapping) {
    await db.prepare(
      'UPDATE calendar_event_map SET google_calendar_id = ?, google_event_id = ?, payload_hash = ?, updated_at = ? WHERE id = ?'
    ).bind(calId, createRes.data.id, payloadHash, now, mapping.id).run();
  } else {
    await db.prepare(
      `INSERT INTO calendar_event_map (id, user_id, source_kind, source_id, google_calendar_id, google_event_id, payload_hash, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(crypto.randomUUID(), conn.user_id, item.sourceKind, String(item.sourceId), calId, createRes.data.id, payloadHash, now).run();
  }
  return {action: 'created'};
}

async function deleteMappedCalendarEvent(db, env, conn, sourceKind, sourceId) {
  const mapping = await db.prepare(
    'SELECT id, google_calendar_id, google_event_id FROM calendar_event_map WHERE user_id = ? AND source_kind = ? AND source_id = ?'
  ).bind(conn.user_id, sourceKind, String(sourceId)).first();
  if (!mapping) return false;
  if (mapping.google_calendar_id && mapping.google_event_id) {
    const res = await googleCalendarFetch(
      db, env, conn,
      `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(mapping.google_calendar_id)}/events/${encodeURIComponent(mapping.google_event_id)}`,
      {method: 'DELETE'}
    );
    if (!res.ok && res.status !== 404 && res.status !== 410 && res.status !== 401) {
      return false;
    }
  }
  await db.prepare('DELETE FROM calendar_event_map WHERE id = ?').bind(mapping.id).run();
  return true;
}

function calendarConfigured(env) {
  return Boolean(env?.GOOGLE_CLIENT_ID && env?.GOOGLE_CLIENT_SECRET);
}

async function getCalendarConnection(db, userId) {
  return db.prepare('SELECT * FROM calendar_connections WHERE user_id = ?').bind(userId).first();
}

function delegationToCalendarItem(d) {
  return {
    sourceKind: 'delegated',
    sourceId: d.id,
    title: d.title,
    note: d.note || '',
    date: d.date,
    time: d.time || null,
    done: d.status === 'done',
    fromName: d.fromName || '',
    teamName: d.teamName || '',
    projectName: d.projectName || '',
  };
}

async function syncDelegationsToGoogleCalendar(db, env, delegations) {
  if (!db || !calendarConfigured(env) || !Array.isArray(delegations) || !delegations.length) return;
  const userIds = [...new Set(delegations.map(d => d?.toUserId).filter(Boolean))];
  if (!userIds.length) return;
  const placeholders = userIds.map(() => '?').join(', ');
  const {results: conns} = await db.prepare(`SELECT * FROM calendar_connections WHERE user_id IN (${placeholders})`)
    .bind(...userIds).all();
  if (!conns?.length) return;
  const connByUser = new Map(conns.map(c => [c.user_id, c]));
  const tasks = [];
  for (const d of delegations) {
    const conn = connByUser.get(d?.toUserId);
    if (!conn || !d.date) continue;
    tasks.push(upsertMappedCalendarEvent(db, env, conn, delegationToCalendarItem(d)).then(async r => {
      if (r.action === 'created' || r.action === 'updated') {
        await db.prepare('UPDATE calendar_connections SET last_sync_at = ?, last_error = NULL, updated_at = ? WHERE user_id = ?')
          .bind(new Date().toISOString(), new Date().toISOString(), conn.user_id).run();
      }
    }));
  }
  await Promise.allSettled(tasks);
}

async function deleteDelegationCalendarEvent(db, env, userId, delegationId) {
  if (!db || !calendarConfigured(env) || !userId || !delegationId) return;
  const conn = await getCalendarConnection(db, userId);
  if (!conn) return;
  await deleteMappedCalendarEvent(db, env, conn, 'delegated', delegationId).catch(() => {});
}

async function syncOpenDelegationsForUser(db, env, conn) {
  if (!db || !calendarConfigured(env) || !conn) return 0;
  const today = todayInTimeZone(conn.sync_timezone);
  const {results: rows} = await db.prepare(
    `${DELEGATION_SELECT} WHERE dt.to_user_id = ? AND dt.date IS NOT NULL AND (dt.status IN ('pending', 'in_progress') AND dt.date >= ? OR dt.status = 'done' AND dt.date >= ?)`
  ).bind(conn.user_id, today, today).all();
  let synced = 0;
  for (const row of rows || []) {
    const r = await upsertMappedCalendarEvent(db, env, conn, delegationToCalendarItem(formatDelegation(row)));
    if (r.action === 'created' || r.action === 'updated') synced++;
  }
  return synced;
}

async function handleCalendarGoogleCallback(request, env) {
  const db = env.DB;
  const url = new URL(request.url);
  const stateParam = url.searchParams.get('state');
  const code = url.searchParams.get('code');
  const errParam = url.searchParams.get('error');
  const state = stateParam ? await verifyOAuthState(stateParam, env) : null;
  const returnUrl = safeCalendarReturnUrl(state?.returnUrl, env.APP_ORIGIN);

  if (errParam === 'access_denied') return redirectCalendarResult(returnUrl, 'cancelled');
  if (!db || !calendarConfigured(env) || !state || !code) {
    return redirectCalendarResult(returnUrl, 'error', 'invalid_oauth_callback');
  }

  const redirectUri = `${url.origin}/calendar/google/callback`;
  const tokenRes = await exchangeGoogleToken({
    code,
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });
  if (!tokenRes.ok || !tokenRes.data?.access_token) {
    return redirectCalendarResult(returnUrl, 'error', 'token_exchange_failed');
  }

  const existingConn = await getCalendarConnection(db, state.userId);
  const refreshTokenRaw = tokenRes.data.refresh_token
    || (existingConn?.refresh_token ? await decryptCalendarSecret(existingConn.refresh_token, env).catch(() => null) : null);
  if (!refreshTokenRaw) {
    return redirectCalendarResult(returnUrl, 'error', 'missing_refresh_token');
  }

  let email = decodeEmailFromIdToken(tokenRes.data.id_token) || existingConn?.email || null;
  if (!email) {
    const infoRes = await fetch(GOOGLE_USERINFO_URL, {headers: {Authorization: `Bearer ${tokenRes.data.access_token}`}})
      .then(r => r.ok ? r.json() : null).catch(() => null);
    if (infoRes?.email) email = infoRes.email;
  }

  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + Math.max(60, Number(tokenRes.data.expires_in) || 3600) * 1000).toISOString();
  const encRefresh = await encryptCalendarSecret(refreshTokenRaw, env);
  const encAccess = await encryptCalendarSecret(tokenRes.data.access_token, env);
  const tz = safeTimeZone(state.timeZone || existingConn?.sync_timezone);

  const conn = {
    user_id: state.userId,
    provider: 'google',
    email,
    calendar_id: existingConn?.calendar_id || null,
    refresh_token: encRefresh,
    access_token: encAccess,
    access_expires_at: expiresAt,
    sync_timezone: tz,
  };

  if (existingConn) {
    await db.prepare(
      `UPDATE calendar_connections
       SET email = ?, refresh_token = ?, access_token = ?, access_expires_at = ?, sync_timezone = ?, last_error = NULL, updated_at = ?
       WHERE user_id = ?`
    ).bind(email, encRefresh, encAccess, expiresAt, tz, now, state.userId).run();
  } else {
    await db.prepare(
      `INSERT INTO calendar_connections (user_id, provider, email, calendar_id, refresh_token, access_token, access_expires_at, sync_timezone, last_sync_at, last_error, created_at, updated_at)
       VALUES (?, 'google', ?, NULL, ?, ?, ?, ?, NULL, NULL, ?, ?)`
    ).bind(state.userId, email, encRefresh, encAccess, expiresAt, tz, now, now).run();
  }

  const calId = await ensureSecondaryChikaCalendar(db, env, conn);
  if (!calId) {
    await db.prepare('UPDATE calendar_connections SET last_error = ?, updated_at = ? WHERE user_id = ?')
      .bind('calendar_create_failed', new Date().toISOString(), state.userId).run();
    return redirectCalendarResult(returnUrl, 'error', 'calendar_create_failed');
  }

  await syncOpenDelegationsForUser(db, env, conn).catch(() => {});
  await db.prepare('UPDATE calendar_connections SET last_sync_at = ?, last_error = NULL, updated_at = ? WHERE user_id = ?')
    .bind(new Date().toISOString(), new Date().toISOString(), state.userId).run();

  return redirectCalendarResult(returnUrl, 'connected');
}

async function handleCalendarRequest(request, env, path) {
  const db = env.DB;
  if (!db) return json({error: 'db_unavailable'}, 503);
  const user = await authenticateTeamUser(request, db);
  if (!user) return json({error: 'unauthorized'}, 401);

  if (path === '/calendar/status') {
    if (request.method !== 'GET') return json({}, 405);
    const conn = await getCalendarConnection(db, user.id);
    const countRow = conn
      ? await db.prepare('SELECT COUNT(*) AS cnt FROM calendar_event_map WHERE user_id = ?').bind(user.id).first()
      : null;
    return json({
      configured: calendarConfigured(env),
      connected: Boolean(conn && conn.last_error !== 'google_revoked'),
      email: conn?.email || null,
      calendarId: conn?.calendar_id || null,
      lastSyncAt: conn?.last_sync_at || null,
      lastError: conn?.last_error || null,
      mappedCount: Number(countRow?.cnt) || 0,
    });
  }

  if (path === '/calendar/google/start') {
    if (request.method !== 'POST') return json({}, 405);
    if (!calendarConfigured(env)) return json({error: 'calendar_not_configured'}, 503);
    const parsed = request.body ? await readJsonBody(request) : {ok: true, data: {}};
    if (!parsed.ok) return json({}, parsed.status);
    const body = parsed.data || {};
    const returnUrl = safeCalendarReturnUrl(body.returnUrl, env.APP_ORIGIN);
    const timeZone = safeTimeZone(body.timeZone);
    const state = await signOAuthState({
      userId: user.id,
      returnUrl,
      timeZone,
      exp: Date.now() + 15 * 60_000,
      nonce: randomHex(8),
    }, env);
    const redirectUri = `${new URL(request.url).origin}/calendar/google/callback`;
    const authUrl = new URL(GOOGLE_AUTH_URL);
    authUrl.searchParams.set('client_id', env.GOOGLE_CLIENT_ID);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', CALENDAR_SCOPE);
    authUrl.searchParams.set('access_type', 'offline');
    authUrl.searchParams.set('prompt', 'consent');
    authUrl.searchParams.set('include_granted_scopes', 'true');
    authUrl.searchParams.set('state', state);
    return json({authUrl: authUrl.href});
  }

  if (path === '/calendar/sync') {
    if (request.method !== 'POST') return json({}, 405);
    if (!calendarConfigured(env)) return json({error: 'calendar_not_configured'}, 503);
    const conn = await getCalendarConnection(db, user.id);
    if (!conn) return json({error: 'calendar_not_connected'}, 404);
    const parsed = await readJsonBody(request, 131072);
    if (!parsed.ok) return json({}, parsed.status);
    const body = parsed.data || {};
    if (typeof body.timeZone === 'string' && body.timeZone.trim()) {
      const tz = safeTimeZone(body.timeZone);
      if (tz !== conn.sync_timezone) {
        conn.sync_timezone = tz;
        await db.prepare('UPDATE calendar_connections SET sync_timezone = ?, updated_at = ? WHERE user_id = ?')
          .bind(tz, new Date().toISOString(), user.id).run();
      }
    }

    const incomingTasks = Array.isArray(body.tasks) ? body.tasks.slice(0, 400) : [];
    const liveIds = Array.isArray(body.liveIds) ? new Set(body.liveIds.map(id => String(id))) : null;

    let synced = 0;
    let deleted = 0;
    for (const rawTask of incomingTasks) {
      if (!rawTask || rawTask.id == null || !rawTask.date) continue;
      const item = {
        sourceKind: 'personal',
        sourceId: String(rawTask.id),
        title: rawTask.title,
        note: rawTask.note || '',
        date: rawTask.date,
        time: rawTask.time || null,
        done: Boolean(rawTask.done),
        rep: rawTask.rep || null,
        until: rawTask.until || null,
        projectName: rawTask.projectName || '',
        durationMin: rawTask.durationMin,
      };
      const res = await upsertMappedCalendarEvent(db, env, conn, item);
      if (res.action === 'created' || res.action === 'updated') synced++;
      if (conn.last_error === 'google_revoked') break;
    }

    if (liveIds && conn.last_error !== 'google_revoked') {
      const {results: mappedRows} = await db.prepare(
        "SELECT source_id FROM calendar_event_map WHERE user_id = ? AND source_kind = 'personal'"
      ).bind(user.id).all();
      for (const row of mappedRows || []) {
        if (!liveIds.has(String(row.source_id))) {
          if (await deleteMappedCalendarEvent(db, env, conn, 'personal', row.source_id)) deleted++;
        }
      }
    }

    if (body.resyncDelegated === true && conn.last_error !== 'google_revoked') {
      synced += await syncOpenDelegationsForUser(db, env, conn);
    }

    const now = new Date().toISOString();
    if (conn.last_error !== 'google_revoked') {
      await db.prepare('UPDATE calendar_connections SET last_sync_at = ?, last_error = NULL, updated_at = ? WHERE user_id = ?')
        .bind(now, now, user.id).run();
    }
    const fresh = await getCalendarConnection(db, user.id);
    return json({
      ok: fresh?.last_error !== 'google_revoked',
      synced,
      deleted,
      lastSyncAt: fresh?.last_sync_at || null,
      lastError: fresh?.last_error || null,
    }, fresh?.last_error === 'google_revoked' ? 401 : 200);
  }

  if (path === '/calendar/connection') {
    if (request.method !== 'DELETE') return json({}, 405);
    const conn = await getCalendarConnection(db, user.id);
    if (conn?.refresh_token) {
      try {
        const rt = await decryptCalendarSecret(conn.refresh_token, env);
        await fetch(`${GOOGLE_REVOKE_URL}?token=${encodeURIComponent(rt)}`, {method: 'POST'}).catch(() => {});
      } catch {}
    }
    await db.prepare('DELETE FROM calendar_event_map WHERE user_id = ?').bind(user.id).run();
    await db.prepare('DELETE FROM calendar_connections WHERE user_id = ?').bind(user.id).run();
    return json({ok: true});
  }

  return json({}, 404);
}

const AI_AUDIO_MAX_JSON_BYTES = 2_600_000;
const AI_AUDIO_MAX_B64_CHARS = 2_400_000;
const AI_REPORT_MAX_JSON_BYTES = 5_600_000;
const AI_REPORT_MAX_B64_CHARS = 5_200_000;
const AI_REPORT_CATEGORIES = new Set(['meetings', 'execution', 'followup', 'break', 'other']);
const AI_SUPPORTED_AUDIO_MIMES = new Set([
  'audio/mp4', 'audio/m4a', 'audio/aac', 'audio/webm',
  'audio/ogg', 'audio/mpeg', 'audio/mp3', 'audio/wav',
]);

function normalizeTaskAiContext(body) {
  const today = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.today || ''))
    ? String(body.today)
    : new Date().toISOString().slice(0, 10);
  const teammates = Array.isArray(body?.teammates)
    ? body.teammates.slice(0, 40).map(m => String(m?.displayName || '').trim()).filter(Boolean)
    : [];
  const teams = Array.isArray(body?.teams)
    ? body.teams.slice(0, 20).map(t => String(t?.name || '').trim()).filter(Boolean)
    : [];
  return {today, teammates, teams};
}

function buildTaskAiPrompt({text = '', today, teammates, teams, fromAudio = false}) {
  return [
    fromAudio
      ? 'فایل صوتی زیر یک فرمان یا یادآوری فارسی است. آن را دقیقاً به فارسی پیاده‌سازی کن و فقط به JSON معتبر با کلیدهای زیر تبدیل کن:'
      : 'متن زیر یک کار یا یادآوری فارسی است (ممکن است از تبدیل گفتار به متن باشد). آن را فقط به JSON معتبر با کلیدهای زیر تبدیل کن:',
    fromAudio ? '- "transcript": متن دقیق فارسی گفتار شنیده‌شده. اگر صدای گفتاری واضحی نیست رشتهٔ خالی "" بگذار.' : '',
    '- "title": عنوان بسیار کوتاه، دقیق و کاربردی به فارسی (۲ تا ۶ کلمه؛ بدون تاریخ، ساعت، نام گیرنده/تیم و بدون کلمات اضافه مثل «باید» یا «یادم بنداز»).' + (fromAudio ? ' اگر گفتاری نبود "" بگذار.' : ''),
    '- "note": فقط جزئیات، توضیحات یا نکات تکمیلی که در عنوان جا نشده و بدون تکرار تاریخ، ساعت، نام گیرنده یا خود عنوان. اگر نکتهٔ اضافه‌ای نیست رشتهٔ خالی "" بگذار.',
    '- "date": اگر تاریخ مشخص یا نسبی گفت (امروز، فردا، پس‌فردا، ... نسبت به امروز ' + today + ') فرمت YYYY-MM-DD، وگرنه null.',
    '- "time": اگر ساعت مشخص گفت فرمت HH:MM بیست‌وچهارساعته، وگرنه null (مثلاً «۱۴ و ربع» یا «۱۴ و ۱۵ دقیقه» -> "14:15"، «۱۴ و نیم» یا «۱۴ و ۳۰ دقیقه» -> "14:30"، «۱۴ و ۴۵ دقیقه» -> "14:45"، «یک ربع به سه عصر» -> "14:45").',
    '- "includeSelf": اگر صراحتاً گفت خودم هم هستم/باشم true وگرنه false.',
    'مثال: ورودی «فردا ساعت ۱۴:۳۰ جلسه با عباسی، فایل بودجه آذر و قرارداد هم آورده بشه» -> {"title":"جلسه بررسی بودجه آذر","note":"فایل بودجه آذر و قرارداد آورده شود","date":"...","time":"14:30","includeSelf":false}',
    teammates.length ? `هم‌تیمی‌ها: ${teammates.join('، ')}` : '',
    teams.length ? `تیم‌ها: ${teams.join('، ')}` : '',
    text ? `متن ورودی: ${text}` : '',
  ].filter(Boolean).join('\n');
}

function sanitizeAudioMimeType(raw) {
  const base = String(raw || '').split(';')[0].trim().toLowerCase();
  if (base === 'audio/x-m4a' || base === 'audio/mp4a-latm') return 'audio/mp4';
  if (base === 'audio/x-wav') return 'audio/wav';
  return AI_SUPPORTED_AUDIO_MIMES.has(base) ? base : '';
}

async function callGeminiJson(apiKey, parts, {timeoutMs = 4500, maxOutputTokens = 256} = {}) {
  let geminiRes;
  try {
    geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          contents: [{role: 'user', parts}],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
            maxOutputTokens,
          },
        }),
      }
    );
  } catch {
    return {ok: false, status: 502, error: 'ai_unavailable'};
  }
  if (!geminiRes.ok) return {ok: false, status: 502, error: 'ai_upstream_error'};
  const payload = await geminiRes.json().catch(() => null);
  const rawOut = (payload?.candidates?.[0]?.content?.parts || []).find(p => !p?.thought && typeof p?.text === 'string')?.text || '';
  try {
    return {ok: true, data: JSON.parse(rawOut)};
  } catch {
    return {ok: false, status: 502, error: 'ai_invalid_output'};
  }
}

function normalizeTaskAiFields(out) {
  const cleanTitle = typeof out?.title === 'string' ? out.title.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
  const cleanNote = typeof out?.note === 'string' ? out.note.replace(/\s+/g, ' ').trim().slice(0, 1000) : '';
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(String(out?.date || '')) ? String(out.date) : null;
  const cleanTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(out?.time || '')) ? String(out.time) : null;
  return {
    title: cleanTitle,
    note: cleanNote === cleanTitle ? '' : cleanNote,
    date: cleanDate,
    time: cleanTime,
    includeSelf: Boolean(out?.includeSelf),
  };
}

async function handleAiParseTask(request, env) {
  if (request.method !== 'POST') return json({}, 405);
  const apiKey = typeof env.GEMINI_API_KEY === 'string' ? env.GEMINI_API_KEY.trim() : '';
  if (!apiKey) return json({ok: false, error: 'ai_not_configured'}, 503);

  const parsed = await readJsonBody(request, 8192);
  if (!parsed.ok) return json({}, parsed.status);
  const body = parsed.data || {};
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > 800) return json({ok: false, error: 'invalid_text'}, 400);

  const ctx = normalizeTaskAiContext(body);
  const prompt = buildTaskAiPrompt({text, ...ctx, fromAudio: false});
  const aiRes = await callGeminiJson(apiKey, [{text: prompt}], {timeoutMs: 4500, maxOutputTokens: 256});
  if (!aiRes.ok) return json({ok: false, error: aiRes.error}, aiRes.status);

  const fields = normalizeTaskAiFields(aiRes.data);
  if (!fields.title) return json({ok: false, error: 'ai_invalid_output'}, 502);
  return json({ok: true, ...fields});
}

async function handleAiTranscribeTask(request, env) {
  if (request.method !== 'POST') return json({}, 405);
  const apiKey = typeof env.GEMINI_API_KEY === 'string' ? env.GEMINI_API_KEY.trim() : '';
  if (!apiKey) return json({ok: false, error: 'ai_not_configured'}, 503);

  const parsed = await readJsonBody(request, AI_AUDIO_MAX_JSON_BYTES);
  if (!parsed.ok) return json({}, parsed.status);
  const body = parsed.data || {};
  const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.replace(/\s+/g, '') : '';
  const mimeType = sanitizeAudioMimeType(body.mimeType);
  if (!audioBase64 || audioBase64.length > AI_AUDIO_MAX_B64_CHARS || !/^[A-Za-z0-9+/]+={0,2}$/.test(audioBase64)) {
    return json({ok: false, error: 'invalid_audio'}, 400);
  }
  if (!mimeType) return json({ok: false, error: 'unsupported_audio_type'}, 400);

  const mode = body.mode === 'transcript' ? 'transcript' : 'task';
  const parts = [{inlineData: {mimeType, data: audioBase64}}];
  if (mode === 'transcript') {
    parts.push({
      text: 'گفتار فارسی این فایل صوتی را دقیقاً به فارسی بنویس و فقط JSON معتبر با کلید "transcript" برگردان. اگر گفتار واضحی نیست {"transcript":""} برگردان.',
    });
    const aiRes = await callGeminiJson(apiKey, parts, {timeoutMs: 12000, maxOutputTokens: 256});
    if (!aiRes.ok) return json({ok: false, error: aiRes.error}, aiRes.status);
    const transcript = typeof aiRes.data?.transcript === 'string' ? aiRes.data.transcript.replace(/\s+/g, ' ').trim().slice(0, 800) : '';
    if (!transcript) return json({ok: false, error: 'no_speech'}, 422);
    return json({ok: true, transcript});
  }

  const ctx = normalizeTaskAiContext(body);
  parts.push({text: buildTaskAiPrompt({...ctx, fromAudio: true})});
  const aiRes = await callGeminiJson(apiKey, parts, {timeoutMs: 12000, maxOutputTokens: 512});
  if (!aiRes.ok) return json({ok: false, error: aiRes.error}, aiRes.status);

  const transcript = typeof aiRes.data?.transcript === 'string' ? aiRes.data.transcript.replace(/\s+/g, ' ').trim().slice(0, 800) : '';
  const fields = normalizeTaskAiFields(aiRes.data);
  if (!transcript && !fields.title) return json({ok: false, error: 'no_speech'}, 422);
  return json({
    ok: true,
    transcript: transcript || fields.title,
    title: fields.title || transcript.slice(0, 120),
    note: fields.note,
    date: fields.date,
    time: fields.time,
    includeSelf: fields.includeSelf,
  });
}

async function handleAiDailyReport(request, env) {
  if (request.method !== 'POST') return json({}, 405);
  const apiKey = typeof env.GEMINI_API_KEY === 'string' ? env.GEMINI_API_KEY.trim() : '';
  if (!apiKey) return json({ok: false, error: 'ai_not_configured'}, 503);

  const parsed = await readJsonBody(request, AI_REPORT_MAX_JSON_BYTES);
  if (!parsed.ok) return json({}, parsed.status);
  const body = parsed.data || {};
  const rawText = typeof body.text === 'string' ? body.text.replace(/\s+/g, ' ').trim().slice(0, 4000) : '';
  const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.replace(/\s+/g, '') : '';
  const mimeType = audioBase64 ? sanitizeAudioMimeType(body.mimeType) : '';

  if (!rawText && !audioBase64) return json({ok: false, error: 'missing_input'}, 400);
  if (audioBase64 && (audioBase64.length > AI_REPORT_MAX_B64_CHARS || !/^[A-Za-z0-9+/]+={0,2}$/.test(audioBase64))) {
    return json({ok: false, error: 'invalid_audio'}, 400);
  }
  if (audioBase64 && !mimeType) return json({ok: false, error: 'unsupported_audio_type'}, 400);

  const prompt = [
    audioBase64
      ? 'فایل صوتی زیر گزارش روزانه یک مدیر به زبان فارسی است. آن را دقیقاً پیاده‌سازی کن، به فعالیت‌های مجزا بشکن و هر فعالیت را بر مبنای واحد ربع‌ساعتی (هر واحد = ۱۵ دقیقه) محاسبه کن.'
      : 'متن زیر گزارش روزانه یک مدیر به زبان فارسی است. آن را به فعالیت‌های مجزا بشکن و هر فعالیت را بر مبنای واحد ربع‌ساعتی (هر واحد = ۱۵ دقیقه) محاسبه کن.',
    'فقط JSON معتبر با کلیدهای زیر برگردان:',
    '- "transcript": متن دقیق فارسی گفتار یا متن ورودی (نام اپلیکیشن «چیکا» را اشتباه ننویس).',
    '- "items": آرایه‌ای از آبجکت‌ها با کلیدهای:',
    '  - "title": عنوان کوتاه، تمیز و طبیعی فعالیت به فارسی (بدون ذکر مدت زمان، و بدون کلمات اضافه و محاوره‌ای مثل «حدوداً»، «و یه»، «و اینها»، «طول کشید»، «انجام دادم»، «داشتم»، «بود»). اگر کاربر گفت «برای انبارداری اصلاحات و تست انجام دادم» عنوان را بنویس «اصلاحات و تست انبارداری».',
    '  - "category": فقط یکی از مقادیر "meetings" (جلسات و نشست‌ها)، "execution" (کارهای اجرایی مثل اصلاحات، تست، توسعه، ترازو/انبارداری، حسابداری، گزارش، بررسی، طراحی)، "followup" (پیگیری و تماس)، "break" (استراحت و شخصی مثل سیگار، ناهار، چای، نماز)، "other" (فقط اگر واقعاً در هیچ‌یک از ۴ دسته بالا جا نمی‌گیرد).',
    '  - "units": عدد صحیح مثبت تعداد واحد ۱۵ دقیقه‌ای (گرد شده به نزدیک‌ترین ۱۵ دقیقه؛ حداقل ۱. مثلاً ۱۵ دقیقه=1، ۲۰ دقیقه=1، ۲۵ یا ۳۰ دقیقه=2، ۴۵ دقیقه=3، ۱ ساعت=4، ۱ ساعت و ربع=5، ۱ ساعت و نیم=6، ۲ ساعت=8، ۳ ساعت=12، نیم ساعت=2). اگر کاربر مستقیم گفت «دو واحد» یعنی 2.',
    'هر فعالیت باید عنوان مشخص داشته باشد و هیچ موردی را بدون عنوان نگذار. ترتیب بیان زمان و فعالیت در یک جمله ممکن است ترکیبی باشد (هم «۲ ساعت جلسه» و هم «ترازوی انبارداری ۴۵ دقیقه طول کشید»).',
    rawText ? `متن گزارش: ${rawText}` : '',
  ].filter(Boolean).join('\n');

  const parts = audioBase64
    ? [{inlineData: {mimeType, data: audioBase64}}, {text: prompt}]
    : [{text: prompt}];

  const aiRes = await callGeminiJson(apiKey, parts, {timeoutMs: 25000, maxOutputTokens: 2048});
  if (!aiRes.ok) return json({ok: false, error: aiRes.error}, aiRes.status);

  const transcript = typeof aiRes.data?.transcript === 'string'
    ? aiRes.data.transcript.replace(/\s+/g, ' ').trim().slice(0, 4000)
    : rawText;
  const rawItems = Array.isArray(aiRes.data?.items) ? aiRes.data.items.slice(0, 60) : [];
  const items = rawItems
    .map(it => {
      if (!it || typeof it !== 'object') return null;
      const title = typeof it.title === 'string' ? it.title.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
      if (!title) return null;
      const cat = typeof it.category === 'string' ? it.category.trim().toLowerCase() : 'other';
      const category = AI_REPORT_CATEGORIES.has(cat) ? cat : 'other';
      const unitsNum = Number(it.units);
      const units = Number.isFinite(unitsNum) && unitsNum > 0 ? Math.max(1, Math.min(96, Math.round(unitsNum))) : 1;
      return {title, category, units};
    })
    .filter(Boolean);

  if (!transcript && !items.length) return json({ok: false, error: 'no_speech'}, 422);
  return json({ok: true, transcript, items});
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === '/calendar/google/callback' && request.method === 'GET') {
      return handleCalendarGoogleCallback(request, env);
    }
    if (request.headers.get('Origin') !== env.APP_ORIGIN) return json({}, 403);
    const headers = {
      'Access-Control-Allow-Origin': env.APP_ORIGIN,
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Cache-Control': 'no-store',
      Vary: 'Origin',
    };
    let result;
    if (request.method === 'OPTIONS') result = new Response(null, {status:204});
    else if (path === '/key' && request.method === 'GET') {
      result = env.VAPID_PUBLIC_KEY ? json({publicKey:env.VAPID_PUBLIC_KEY}) : json({}, 503);
    } else if (path === '/ai/parse-task') {
      result = await handleAiParseTask(request, env);
    } else if (path === '/ai/transcribe-task') {
      result = await handleAiTranscribeTask(request, env);
    } else if (path === '/ai/daily-report') {
      result = await handleAiDailyReport(request, env);
    } else if (path === '/team' || path.startsWith('/team/')) {
      result = await handleTeamRequest(request, env, path);
    } else if (path === '/calendar' || path.startsWith('/calendar/')) {
      result = await handleCalendarRequest(request, env, path);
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
    const {subscription, times, reminders} = parsed.data || {};
    if (!validSubscription(subscription)) return json({}, 400);
    const now = Date.now();
    const previous = await storage.get('schedule');
    if (Array.isArray(reminders)) {
      if (reminders.length > 256 || !reminders.every(r =>
        r && Number.isSafeInteger(r.due) && Number.isInteger(r.leadMinutes) && r.leadMinutes >= 0 && r.leadMinutes <= 10080
      )) return json({}, 400);
      const sentCustom = (previous?.sentCustom || []).filter(k => {
        const due = Number(String(k).split(':')[0]);
        return Number.isSafeInteger(due) && due > now;
      });
      const sentSet = new Set(sentCustom);
      const seen = new Set();
      const custom = [];
      for (const r of reminders) {
        if (r.due <= now || r.due >= now + 31 * dayMs) continue;
        const key = `${r.due}:${r.leadMinutes}`;
        if (seen.has(key) || sentSet.has(key)) continue;
        seen.add(key);
        custom.push({due: r.due, leadMinutes: r.leadMinutes});
      }
      custom.sort((a, b) => (a.due - a.leadMinutes * 60_000) - (b.due - b.leadMinutes * 60_000));
      const schedule = {subscription, pending: [], sent: [], sentFive: [], custom, sentCustom};
      await this.store(schedule);
      return json(scheduleStatus(schedule, await storage.get('diagnostic')));
    }
    if (!Array.isArray(times) || times.length > 256
      || !times.every(Number.isSafeInteger)) return json({}, 400);
    const sent = previous?.sent?.filter(due => due > now) || [];
    const sentFive = previous?.sentFive?.filter(due => due > now) || [];
    const pending = [...new Set(times)].filter(due => due > now && due < now + 31 * dayMs && !sentFive.includes(due))
      .sort((a,b) => a-b);
    const schedule = {subscription, pending, sent, sentFive};
    await this.store(schedule);
    return json(scheduleStatus(schedule, await storage.get('diagnostic')));
  }

  async store(schedule, retryAt = 0) {
    const storage = this.ctx.storage;
    const isCustom = Array.isArray(schedule.custom);
    const expiry = isCustom
      ? (schedule.sentCustom || []).map(k => Number(String(k).split(':')[0])).filter(Number.isFinite)
      : [...(schedule.sent || []), ...(schedule.sentFive || [])];
    const hasPending = isCustom ? schedule.custom.length > 0 : schedule.pending.length > 0;
    if (!hasPending && !expiry.length) {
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
    if (Array.isArray(schedule.custom)) {
      schedule.custom = schedule.custom.filter(e => e && (e.due > now || (e.leadMinutes === 0 && now - e.due <= 120_000)));
      schedule.sentCustom = (schedule.sentCustom || []).filter(k => Number(String(k).split(':')[0]) > now);
    } else {
      schedule.pending = schedule.pending.filter(due => due > now);
      schedule.sent = schedule.sent.filter(due => due > now);
      schedule.sentFive = (schedule.sentFive || []).filter(due => due > now);
    }
    const next = nextReminder(schedule, now);
    if (!next || next.at > now) return this.store(schedule);
    const {due, minutes, custom, key} = next;
    let response;
    try {
      const ttl = custom
        ? Math.max(60, Math.ceil((due - now) / 1000))
        : Math.ceil((due - now - (minutes === 15 ? shortLeadMs : 0)) / 1000);
      response = await sendPushNotification(schedule.subscription, {due, minutes}, this.env, {
        TTL: ttl,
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
      if (custom && Array.isArray(latest.custom)) {
        latest.custom = latest.custom.filter(e => `${e.due}:${e.leadMinutes}` !== key);
        latest.sentCustom = [...(latest.sentCustom || []), key];
      } else if (minutes === 15) latest.sent.push(due);
      else {
        latest.pending = latest.pending.filter(time => time !== due);
        latest.sentFive = [...(latest.sentFive || []), due];
      }
      return this.store(latest);
    }
    return this.store(latest, Date.now() + 60_000);
  }
}
