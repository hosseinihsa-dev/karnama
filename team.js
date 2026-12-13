/* ================= team state & sync ================= */
const TEAM_KEY = 'karnama.team.v1';
const TEAM_SERVICE_URL = 'https://karnama-reminders.hosseini-hsa.workers.dev';

function defaultTeamState() {
  return {
    user: null,
    token: null,
    recoveryCode: null,
    teams: [],
    teammates: [],
    inbox: [],
    outbox: [],
    lastSync: null,
  };
}

function loadTeam() {
  try {
    const raw = JSON.parse(localStorage.getItem(TEAM_KEY));
    if (!raw || typeof raw !== 'object') return defaultTeamState();
    return {
      user: raw.user || null,
      token: typeof raw.token === 'string' && raw.token ? raw.token : null,
      recoveryCode: typeof raw.recoveryCode === 'string' && raw.recoveryCode ? raw.recoveryCode : null,
      teams: Array.isArray(raw.teams) ? raw.teams : [],
      teammates: Array.isArray(raw.teammates) ? raw.teammates : [],
      inbox: Array.isArray(raw.inbox) ? raw.inbox : [],
      outbox: Array.isArray(raw.outbox) ? raw.outbox : [],
      lastSync: typeof raw.lastSync === 'string' ? raw.lastSync : null,
    };
  } catch {
    return defaultTeamState();
  }
}

let TEAM = loadTeam();

function saveTeam(state = TEAM) {
  try {
    localStorage.setItem(TEAM_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

function isFileProtocol() {
  return typeof location !== 'undefined' && location?.protocol === 'file:';
}

function teamBaseUrl() {
  return typeof REMINDER_SERVICE_URL === 'string' && REMINDER_SERVICE_URL
    ? REMINDER_SERVICE_URL
    : TEAM_SERVICE_URL;
}

function upsertTeamEntry(list, item) {
  if (!Array.isArray(list) || !item || item.id == null) return;
  const idx = list.findIndex(entry => String(entry.id) === String(item.id));
  if (idx >= 0) list[idx] = item;
  else list.push(item);
}

function syncDelegationItem(delegation) {
  if (!delegation || delegation.id == null) return;
  const rawId = String(delegation.id);
  const inIdx = (TEAM.inbox || []).findIndex(d => String(d.id) === rawId);
  if (inIdx >= 0) TEAM.inbox[inIdx] = delegation;
  const outIdx = (TEAM.outbox || []).findIndex(d => String(d.id) === rawId);
  if (outIdx >= 0) TEAM.outbox[outIdx] = delegation;
}

function rerenderTeam() {
  if (typeof render === 'function') render();
}

async function teamRequest(path, options = {}) {
  if (isFileProtocol()) throw new Error('team_unavailable_file_protocol');
  if (typeof fetch !== 'function') throw new Error('fetch_unavailable');
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.auth !== false && TEAM.token && !headers.Authorization) {
    headers.Authorization = 'Bearer ' + TEAM.token;
  }
  const response = await fetch(teamBaseUrl() + path, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error || 'team_request_failed');
    err.status = response.status;
    err.code = data.error;
    throw err;
  }
  return data;
}

async function teamAuth(displayName, recoveryCode) {
  const code = typeof recoveryCode === 'string' ? recoveryCode.trim().toUpperCase() : '';
  const payload = {};
  if (code) {
    payload.recoveryCode = code;
  } else {
    const name = String(displayName || '').trim();
    if (!name) throw new Error('invalid_display_name');
    payload.displayName = name;
  }
  if (typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string' && navigator.userAgent) {
    payload.label = navigator.userAgent.slice(0, 60);
  }
  const prevUserId = TEAM.user?.id || null;
  const data = await teamRequest('/team/auth', {
    method: 'POST',
    auth: false,
    body: JSON.stringify(payload),
  });
  const nextUserId = data.user?.id || null;
  if (prevUserId && prevUserId !== nextUserId) {
    TEAM.teams = [];
    TEAM.teammates = [];
    TEAM.inbox = [];
    TEAM.outbox = [];
    TEAM.lastSync = null;
    TEAM.recoveryCode = null;
  }
  TEAM.user = data.user || null;
  TEAM.token = data.token || null;
  if (data.recoveryCode) TEAM.recoveryCode = data.recoveryCode;
  else if (code) TEAM.recoveryCode = code;
  saveTeam();
  rerenderTeam();
  return data;
}

async function teamCreate(name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) throw new Error('invalid_team_name');
  const data = await teamRequest('/team/teams', {
    method: 'POST',
    body: JSON.stringify({ name: trimmed }),
  });
  if (data.team) {
    const team = {
      ...data.team,
      members: Array.isArray(data.team.members)
        ? data.team.members
        : (TEAM.user ? [{ userId: TEAM.user.id, displayName: TEAM.user.displayName }] : []),
    };
    upsertTeamEntry(TEAM.teams, team);
    saveTeam();
    rerenderTeam();
  }
  return data.team;
}

async function fetchInvitePreview(inviteCode) {
  const code = String(inviteCode || '').trim().toUpperCase();
  if (!code) throw new Error('invalid_invite_code');
  if (isFileProtocol() || typeof fetch !== 'function') return null;
  return teamRequest('/team/invite/' + encodeURIComponent(code), { auth: false });
}

async function teamJoin(inviteCode) {
  const code = String(inviteCode || '').trim().toUpperCase();
  if (!code) throw new Error('invalid_invite_code');
  const data = await teamRequest('/team/join', {
    method: 'POST',
    body: JSON.stringify({ inviteCode: code }),
  });
  if (data.team) {
    upsertTeamEntry(TEAM.teams, data.team);
    saveTeam();
    rerenderTeam();
  }
  return data.team;
}

let syncPromise = null;

function ensureTeamSync(maxAgeMs = 5000) {
  if (!TEAM.token || isFileProtocol() || typeof fetch !== 'function') return Promise.resolve(null);
  const last = Date.parse(TEAM.lastSync || '');
  if (Number.isFinite(last) && Date.now() - last <= maxAgeMs) return Promise.resolve(TEAM);
  return syncTeamData();
}

function syncTeamData() {
  if (!TEAM.token || isFileProtocol() || typeof fetch !== 'function') return Promise.resolve(null);
  if (syncPromise) return syncPromise;
  syncPromise = (async () => {
    try {
      const [me, delegations] = await Promise.all([
        teamRequest('/team/me'),
        teamRequest('/team/delegations'),
      ]);
      if (me.user) TEAM.user = me.user;
      TEAM.teams = Array.isArray(me.teams) ? me.teams : [];
      TEAM.teammates = Array.isArray(me.teammates) ? me.teammates : [];
      TEAM.inbox = Array.isArray(delegations.inbox) ? delegations.inbox : [];
      TEAM.outbox = Array.isArray(delegations.outbox) ? delegations.outbox : [];
      TEAM.lastSync = new Date().toISOString();
      saveTeam();
      rerenderTeam();
      return TEAM;
    } finally {
      syncPromise = null;
    }
  })();
  return syncPromise;
}

async function syncTeamPush({ requestPermission = false } = {}) {
  if (!TEAM.token || isFileProtocol() || typeof fetch !== 'function') return null;
  const hasPush = typeof navigator !== 'undefined'
    && 'serviceWorker' in navigator
    && typeof Notification !== 'undefined'
    && (typeof PushManager !== 'undefined' || (typeof window !== 'undefined' && 'PushManager' in window));
  if (!hasPush) return null;

  if (Notification.permission !== 'granted') {
    if (!requestPermission || typeof Notification.requestPermission !== 'function') return null;
    if (await Notification.requestPermission() !== 'granted') return null;
  }

  const registration = await navigator.serviceWorker.ready;
  if (!registration?.pushManager) return null;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    const { publicKey } = await teamRequest('/key', { auth: false });
    const bytes = Uint8Array.from(
      atob(String(publicKey).replace(/-/g, '+').replace(/_/g, '/')),
      c => c.charCodeAt(0)
    );
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: bytes,
    });
  }
  const subJson = typeof subscription.toJSON === 'function' ? subscription.toJSON() : subscription;
  await teamRequest('/team/push', {
    method: 'POST',
    body: JSON.stringify({ subscription: subJson }),
  });
  return { ok: true, subscription: subJson };
}

function toClientPriority(serverPriority) {
  if (!Number.isInteger(serverPriority)) return 1;
  return Math.min(2, Math.max(0, serverPriority - 1));
}

function toServerPriority(clientPriority) {
  if (!Number.isInteger(clientPriority)) return 2;
  return Math.min(3, Math.max(1, clientPriority + 1));
}

async function createDelegation(payload) {
  const body = {
    teamId: String(payload?.teamId || '').trim(),
    toUserId: String(payload?.toUserId || '').trim(),
    title: String(payload?.title || '').trim(),
    note: typeof payload?.note === 'string' ? payload.note : '',
    date: payload?.date || null,
    time: payload?.time || null,
    slot: Number.isInteger(payload?.slot) ? payload.slot : null,
    priority: toServerPriority(payload?.priority),
  };
  const data = await teamRequest('/team/delegations', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  if (data.delegation) {
    TEAM.outbox = [
      data.delegation,
      ...(TEAM.outbox || []).filter(item => String(item.id) !== String(data.delegation.id)),
    ];
    saveTeam();
    rerenderTeam();
  }
  return data.delegation;
}

async function toggleDelegatedDone(delegationId) {
  const rawId = String(delegationId || '').replace(/^del-/, '');
  const item = (TEAM.inbox || []).find(d => String(d.id) === rawId)
    || (TEAM.outbox || []).find(d => String(d.id) === rawId);
  const prevStatus = item ? item.status : 'pending';
  const prevCompletedAt = item ? item.completedAt : null;
  const nextStatus = prevStatus === 'done' ? 'pending' : 'done';

  if (item) {
    item.status = nextStatus;
    item.completedAt = nextStatus === 'done' ? new Date().toISOString() : null;
    rerenderTeam();
  }

  try {
    const data = await teamRequest('/team/delegations/' + encodeURIComponent(rawId), {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    if (data.delegation) syncDelegationItem(data.delegation);
    saveTeam();
    rerenderTeam();
    return data.delegation;
  } catch (err) {
    if (item) {
      item.status = prevStatus;
      item.completedAt = prevCompletedAt;
      saveTeam();
      rerenderTeam();
    }
    try {
      if (typeof toast === 'function') toast('تغییر وضعیت در سرور ثبت نشد؛ اتصال را بررسی کن.');
    } catch {}
    throw err;
  }
}

async function proposeDelegatedReschedule(delegationId, { date, time, note } = {}) {
  const rawId = String(delegationId || '').replace(/^del-/, '');
  const data = await teamRequest('/team/delegations/' + encodeURIComponent(rawId), {
    method: 'PATCH',
    body: JSON.stringify({
      rescheduleDate: date ?? null,
      rescheduleTime: time ?? null,
      rescheduleNote: note ?? '',
    }),
  });
  if (data.delegation) syncDelegationItem(data.delegation);
  saveTeam();
  rerenderTeam();
  return data.delegation;
}

async function updateDelegation(delegationId, patch) {
  const rawId = String(delegationId || '').replace(/^del-/, '');
  const body = { ...(patch || {}) };
  if (body.priority !== undefined) body.priority = toServerPriority(body.priority);
  const data = await teamRequest('/team/delegations/' + encodeURIComponent(rawId), {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
  if (data.delegation) syncDelegationItem(data.delegation);
  saveTeam();
  rerenderTeam();
  return data.delegation;
}

async function deleteDelegation(delegationId) {
  const rawId = String(delegationId || '').replace(/^del-/, '');
  const data = await teamRequest('/team/delegations/' + encodeURIComponent(rawId), {
    method: 'DELETE',
  });
  TEAM.inbox = (TEAM.inbox || []).filter(d => String(d.id) !== rawId);
  TEAM.outbox = (TEAM.outbox || []).filter(d => String(d.id) !== rawId);
  saveTeam();
  rerenderTeam();
  return data;
}

function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}

function delegatedInboxTasks() {
  const fallbackDate = typeof TODAY === 'function' ? TODAY() : '';
  return (TEAM.inbox || []).reduce((out, d) => {
    if (!d || typeof d !== 'object') return out;
    const validId = (typeof d.id === 'string' && d.id.trim() !== '')
      || (typeof d.id === 'number' && Number.isFinite(d.id));
    if (!validId) return out;
    if (typeof d.title !== 'string' || !d.title.trim()) return out;
    const date = (d.date == null || d.date === '') ? fallbackDate : d.date;
    if (!isValidIsoDate(date)) return out;
    const validTime = typeof d.time === 'string' && /^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(d.time.trim())
      ? d.time.trim()
      : null;
    const rawSlot = Number.isInteger(d.slot)
      ? d.slot
      : (validTime && typeof slotOfTime === 'function' ? slotOfTime(validTime) : 1);
    const slot = Math.min(2, Math.max(0, Number.isInteger(rawSlot) ? rawSlot : 1));
    out.push({
      id: 'del-' + d.id,
      title: d.title,
      note: typeof d.note === 'string' ? d.note : '',
      c: 4,
      p: toClientPriority(d.priority),
      s: slot,
      date,
      time: validTime,
      done: d.status === 'done',
      rep: null,
      meta: {
        domain: 'work',
        delegated: d,
      },
    });
    return out;
  }, []);
}

if (!isFileProtocol()) {
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('online', () => {
      syncTeamData().catch(() => {});
      syncTeamPush().catch(() => {});
    });
  }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) syncTeamData().catch(() => {});
    });
  }
  if (typeof navigator !== 'undefined' && navigator.serviceWorker?.addEventListener) {
    navigator.serviceWorker.addEventListener('message', event => {
      if (event.data?.type === 'team-sync') syncTeamData().catch(() => {});
    });
  }
  if (TEAM.token && typeof window !== 'undefined') {
    Promise.resolve().then(() => {
      syncTeamData().catch(() => {});
      syncTeamPush().catch(() => {});
    });
  }
}
