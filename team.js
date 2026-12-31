/* ================= team state & sync ================= */
const TEAM_KEY = 'karnama.team.v1';
const TEAM_SERVICE_URL = 'https://karnama-reminders.hosseini-hsa.workers.dev';

function defaultCalendarState() {
  return {
    configured: null,
    connected: false,
    email: null,
    calendarId: null,
    lastSyncAt: null,
    lastError: null,
    dirty: false,
  };
}

function defaultTeamState() {
  return {
    user: null,
    token: null,
    recoveryCode: null,
    teams: [],
    teammates: [],
    teamProjects: [],
    devices: [],
    inbox: [],
    outbox: [],
    lastSync: null,
    calendar: defaultCalendarState(),
  };
}

function loadTeam() {
  try {
    const raw = JSON.parse(localStorage.getItem(TEAM_KEY));
    if (!raw || typeof raw !== 'object') return defaultTeamState();
    const cal = raw.calendar && typeof raw.calendar === 'object' ? raw.calendar : {};
    return {
      user: raw.user || null,
      token: typeof raw.token === 'string' && raw.token ? raw.token : null,
      recoveryCode: typeof raw.recoveryCode === 'string' && raw.recoveryCode ? raw.recoveryCode : null,
      teams: Array.isArray(raw.teams) ? raw.teams : [],
      teammates: Array.isArray(raw.teammates) ? raw.teammates : [],
      teamProjects: Array.isArray(raw.teamProjects) ? raw.teamProjects : [],
      devices: Array.isArray(raw.devices) ? raw.devices : [],
      inbox: Array.isArray(raw.inbox) ? raw.inbox : [],
      outbox: Array.isArray(raw.outbox) ? raw.outbox : [],
      lastSync: typeof raw.lastSync === 'string' ? raw.lastSync : null,
      calendar: {
        configured: typeof cal.configured === 'boolean' ? cal.configured : null,
        connected: Boolean(cal.connected),
        email: typeof cal.email === 'string' ? cal.email : null,
        calendarId: typeof cal.calendarId === 'string' ? cal.calendarId : null,
        lastSyncAt: typeof cal.lastSyncAt === 'string' ? cal.lastSyncAt : null,
        lastError: typeof cal.lastError === 'string' ? cal.lastError : null,
        dirty: Boolean(cal.dirty),
      },
    };
  } catch {
    return defaultTeamState();
  }
}

let TEAM = loadTeam();
if (typeof S !== 'undefined' && S?.calendarResyncNeeded && TEAM.calendar) {
  TEAM.calendar.dirty = true;
  S.calendarResyncNeeded = false;
  saveTeam();
}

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
  try {
    if (typeof REMINDER_SERVICE_URL === 'string' && REMINDER_SERVICE_URL) {
      return REMINDER_SERVICE_URL;
    }
  } catch {}
  return TEAM_SERVICE_URL;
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
    TEAM.teamProjects = [];
    TEAM.devices = [];
    TEAM.inbox = [];
    TEAM.outbox = [];
    TEAM.lastSync = null;
    TEAM.recoveryCode = null;
    TEAM.calendar = defaultCalendarState();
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
    const team = {
      ...data.team,
      members: Array.isArray(data.team.members)
        ? data.team.members
        : (TEAM.user ? [{ userId: TEAM.user.id, displayName: TEAM.user.displayName }] : []),
    };
    upsertTeamEntry(TEAM.teams, team);
    if (typeof S !== 'undefined' && S && S.pendingInvite === code) {
      S.pendingInvite = '';
      S.invitePreview = null;
    }
    saveTeam();
    rerenderTeam();
  }
  return data.team;
}

async function teamSetLead(teamId, userId, isLead) {
  const tid = String(teamId || '').trim();
  const uid = String(userId || '').trim();
  if (!tid || !uid) throw new Error('invalid_member');
  const data = await teamRequest('/team/teams/' + encodeURIComponent(tid) + '/members/' + encodeURIComponent(uid), {
    method: 'PATCH',
    body: JSON.stringify({ isLead: Boolean(isLead) }),
  });
  const team = (TEAM.teams || []).find(t => t.id === tid);
  if (team && Array.isArray(team.members)) {
    const member = team.members.find(m => m.userId === uid);
    if (member) member.isLead = Boolean(data.member?.isLead ?? isLead);
  }
  saveTeam();
  rerenderTeam();
  return data.member;
}

async function teamRemoveMember(teamId, userId) {
  const tid = String(teamId || '').trim();
  const uid = String(userId || '').trim();
  if (!tid || !uid) throw new Error('invalid_member');
  const data = await teamRequest('/team/teams/' + encodeURIComponent(tid) + '/members/' + encodeURIComponent(uid), {
    method: 'DELETE',
  });
  const team = (TEAM.teams || []).find(t => String(t.id) === tid);
  if (team && Array.isArray(team.members)) {
    team.members = team.members.filter(m => String(m.userId) !== uid);
  }
  TEAM.teammates = (TEAM.teammates || []).filter(m => !(String(m.teamId) === tid && String(m.userId) === uid));
  TEAM.outbox = (TEAM.outbox || []).filter(d => !(String(d.teamId) === tid && String(d.toUserId) === uid));
  saveTeam();
  rerenderTeam();
  return data;
}

async function teamRegenerateInvite(teamId) {
  const tid = String(teamId || '').trim();
  if (!tid) throw new Error('invalid_team_id');
  const data = await teamRequest('/team/teams/' + encodeURIComponent(tid) + '/invite-code', {
    method: 'POST',
  });
  const team = (TEAM.teams || []).find(t => String(t.id) === tid);
  if (team && data.inviteCode) team.inviteCode = data.inviteCode;
  saveTeam();
  rerenderTeam();
  return data.inviteCode;
}

async function teamRevokeDevice(deviceId) {
  const did = String(deviceId || '').trim();
  if (!did) throw new Error('invalid_device_id');
  const data = await teamRequest('/team/devices/' + encodeURIComponent(did), {
    method: 'DELETE',
  });
  TEAM.devices = Array.isArray(data.devices)
    ? data.devices
    : (TEAM.devices || []).filter(d => String(d.id) !== did);
  saveTeam();
  rerenderTeam();
  return data;
}

async function teamCreateProject(teamId, name, color) {
  const tid = String(teamId || '').trim();
  const trimmed = String(name || '').trim();
  if (!tid || !trimmed) throw new Error('invalid_project_name');
  let chosenColor = typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color.trim()) ? color.trim() : '';
  if (!chosenColor && typeof randomProjectColor === 'function') {
    const used = new Set((TEAM.teamProjects || []).filter(p => p.teamId === tid).map(p => p.color));
    chosenColor = randomProjectColor(used);
  }
  const payload = { name: trimmed };
  if (chosenColor) payload.color = chosenColor;
  const data = await teamRequest('/team/teams/' + encodeURIComponent(tid) + '/projects', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (data.project) {
    TEAM.teamProjects = [
      ...(TEAM.teamProjects || []).filter(p => p.id !== data.project.id),
      data.project,
    ];
    saveTeam();
    rerenderTeam();
  }
  return data.project;
}

async function teamDeleteProject(teamId, projectId) {
  const tid = String(teamId || '').trim();
  const pid = String(projectId || '').trim();
  if (!tid || !pid) throw new Error('invalid_project_id');
  const data = await teamRequest('/team/teams/' + encodeURIComponent(tid) + '/projects/' + encodeURIComponent(pid), {
    method: 'DELETE',
  });
  TEAM.teamProjects = (TEAM.teamProjects || []).filter(p => p.id !== pid);
  for (const list of [TEAM.inbox, TEAM.outbox]) {
    if (!Array.isArray(list)) continue;
    for (const d of list) {
      if (d && d.projectId === pid) {
        d.projectId = null;
        d.projectName = null;
        d.projectColor = null;
      }
    }
  }
  if (typeof S !== 'undefined' && Array.isArray(S.tasks)) {
    let changed = false;
    for (const t of S.tasks) {
      if (t?.meta?.teamProject?.id === pid) {
        delete t.meta.teamProject;
        changed = true;
      }
    }
    if (changed && typeof save === 'function') save();
  }
  saveTeam();
  rerenderTeam();
  return data;
}

function pruneLocalTeamState(teamId, { removeOutbox = false } = {}) {
  const tid = String(teamId || '').trim();
  if (!tid) return;
  TEAM.teams = (TEAM.teams || []).filter(t => String(t.id) !== tid);
  TEAM.teammates = (TEAM.teammates || []).filter(m => String(m.teamId) !== tid);
  TEAM.teamProjects = (TEAM.teamProjects || []).filter(p => String(p.teamId) !== tid);
  TEAM.inbox = (TEAM.inbox || []).filter(d => String(d.teamId) !== tid);
  if (removeOutbox) {
    TEAM.outbox = (TEAM.outbox || []).filter(d => String(d.teamId) !== tid);
  }
  if (typeof S !== 'undefined' && Array.isArray(S.tasks)) {
    let changed = false;
    for (const t of S.tasks) {
      if (String(t?.meta?.teamProject?.teamId || '') === tid) {
        delete t.meta.teamProject;
        changed = true;
      }
    }
    if (changed && typeof save === 'function') save();
  }
  saveTeam();
  rerenderTeam();
}

async function teamDelete(teamId) {
  const tid = String(teamId || '').trim();
  if (!tid) throw new Error('invalid_team_id');
  const data = await teamRequest('/team/teams/' + encodeURIComponent(tid), {
    method: 'DELETE',
  });
  pruneLocalTeamState(tid, { removeOutbox: true });
  return data;
}

async function teamLeave(teamId) {
  const tid = String(teamId || '').trim();
  if (!tid) throw new Error('invalid_team_id');
  const data = await teamRequest('/team/teams/' + encodeURIComponent(tid) + '/members/me', {
    method: 'DELETE',
  });
  pruneLocalTeamState(tid, { removeOutbox: false });
  return data;
}

function resetLocalTeamSession({ stripTeamProjects = false } = {}) {
  TEAM = defaultTeamState();
  lastRegisteredTeamPushSig = '';
  dirtyCalendarTaskIds.clear();
  if (typeof S !== 'undefined') {
    if (stripTeamProjects && Array.isArray(S.tasks)) {
      let changed = false;
      for (const t of S.tasks) {
        if (t?.meta?.teamProject) {
          delete t.meta.teamProject;
          changed = true;
        }
      }
      if (changed && typeof save === 'function') save();
    }
    S.pendingInvite = '';
    S.invitePreview = null;
    S.onboardingGuide = null;
  }
  if (typeof resetPersonalSyncCursor === 'function') resetPersonalSyncCursor();
  saveTeam();
  rerenderTeam();
}

async function currentPushEndpoint() {
  try {
    if (typeof navigator === 'undefined' || !navigator.serviceWorker) return '';
    const regPromise = typeof navigator.serviceWorker.getRegistration === 'function'
      ? navigator.serviceWorker.getRegistration()
      : navigator.serviceWorker.ready;
    const reg = await Promise.race([
      regPromise,
      new Promise(resolve => (typeof setTimeout === 'function' ? setTimeout(() => resolve(null), 1200) : resolve(null))),
    ]);
    if (!reg?.pushManager) return '';
    const sub = await reg.pushManager.getSubscription();
    return typeof sub?.endpoint === 'string' ? sub.endpoint : '';
  } catch {
    return '';
  }
}

async function teamLogout() {
  if (!TEAM.token) {
    resetLocalTeamSession({ stripTeamProjects: false });
    return { ok: true };
  }
  const endpoint = await currentPushEndpoint();
  try {
    await teamRequest('/team/logout', {
      method: 'POST',
      body: JSON.stringify(endpoint ? { endpoint } : {}),
    });
  } catch (err) {
    if (err?.status !== 401) throw err;
  }
  resetLocalTeamSession({ stripTeamProjects: false });
  return { ok: true };
}

async function teamDeleteAccount(confirmText) {
  const confirm = String(confirmText || '').trim();
  if (!confirm) throw new Error('confirmation_required');
  const data = await teamRequest('/team/account', {
    method: 'DELETE',
    body: JSON.stringify({ confirmText: confirm }),
  });
  resetLocalTeamSession({ stripTeamProjects: true });
  return data;
}

let syncPromise = null;

function ensureTeamSync(maxAgeMs = 5000) {
  if (!TEAM.token || isFileProtocol() || typeof fetch !== 'function') return Promise.resolve(null);
  const last = Date.parse(TEAM.lastSync || '');
  if (maxAgeMs > 0 && Number.isFinite(last) && Date.now() - last < maxAgeMs) return Promise.resolve(TEAM);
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
      TEAM.teamProjects = Array.isArray(me.teamProjects) ? me.teamProjects : [];
      if (Array.isArray(me.devices)) TEAM.devices = me.devices;
      TEAM.inbox = Array.isArray(delegations.inbox) ? delegations.inbox : [];
      TEAM.outbox = Array.isArray(delegations.outbox) ? delegations.outbox : [];
      TEAM.lastSync = new Date().toISOString();
      if (typeof S !== 'undefined' && Array.isArray(S.tasks)) {
        const validIds = new Set(TEAM.teamProjects.map(p => p && p.id).filter(Boolean));
        let pruned = false;
        for (const t of S.tasks) {
          if (t?.meta?.teamProject && !validIds.has(t.meta.teamProject.id)) {
            delete t.meta.teamProject;
            pruned = true;
          }
        }
        if (pruned && typeof save === 'function') save();
      }
      saveTeam();
      if (typeof checkUnlockedPrerequisites === 'function') checkUnlockedPrerequisites({ notify: true });
      rerenderTeam();
      if (typeof ensureTeamPushSynced === 'function') ensureTeamPushSynced().catch(() => {});
      if (typeof scheduleBackgroundReminderSync === 'function') scheduleBackgroundReminderSync();
      return TEAM;
    } catch (err) {
      if (err?.status === 401 && err?.code === 'unauthorized') {
        resetLocalTeamSession({ stripTeamProjects: false });
      }
      throw err;
    } finally {
      syncPromise = null;
    }
  })();
  return syncPromise;
}

let lastRegisteredTeamPushSig = '';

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
  lastRegisteredTeamPushSig = `${TEAM.token}:${subJson?.endpoint || ''}`;
  return { ok: true, subscription: subJson };
}

async function ensureTeamPushSynced() {
  if (!TEAM.token || isFileProtocol() || typeof fetch !== 'function') return null;
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return null;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  const registration = await navigator.serviceWorker.ready;
  if (!registration?.pushManager) return null;
  const sub = await registration.pushManager.getSubscription();
  const sig = `${TEAM.token}:${sub?.endpoint || ''}`;
  if (sub && lastRegisteredTeamPushSig === sig) return { ok: true, cached: true };
  return syncTeamPush({ requestPermission: false });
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
  if (payload?.projectId) body.projectId = String(payload.projectId).trim();
  if (Array.isArray(payload?.subtasks) && payload.subtasks.length) {
    body.subtasks = typeof normalizeSubtasks === 'function' ? normalizeSubtasks(payload.subtasks) : payload.subtasks;
  }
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

function buildLocalTeamTask(payload, team, project) {
  const today = typeof TODAY === 'function' ? TODAY() : new Date().toISOString().slice(0, 10);
  const title = String(payload?.title || '').trim();
  const note = typeof payload?.note === 'string' ? payload.note : title;
  const priority = Number.isInteger(payload?.priority) ? payload.priority : 1;
  const time = payload?.time || null;
  const slot = Number.isInteger(payload?.slot)
    ? payload.slot
    : (time && typeof slotOfTime === 'function' ? slotOfTime(time) : 1);
  let id = Date.now();
  if (typeof S !== 'undefined' && Array.isArray(S.tasks)) {
    while (S.tasks.some(t => t.id === id)) id++;
  }
  const parsed = typeof classify === 'function' ? classify(note || title) : null;
  const c = Number.isInteger(payload?.c) ? payload.c : (parsed ? (parsed.c === 11 ? 4 : parsed.c) : 4);
  const meta = { ...(parsed?.meta || {}), domain: 'work' };
  if (project) {
    meta.teamProject = {
      id: project.id,
      teamId: project.teamId || team?.id || String(payload?.teamId || '').trim(),
      teamName: project.teamName || team?.name || '',
      name: project.name,
      color: project.color || '#b8d5fa',
    };
  }
  if (payload?.delegationLink && typeof payload.delegationLink === 'object') {
    const dl = payload.delegationLink;
    if (dl.batchId || dl.id) {
      meta.delegationLink = {
        kind: dl.batchId ? 'batch' : 'single',
        id: dl.batchId ? null : String(dl.id),
        batchId: dl.batchId ? String(dl.batchId) : null,
        teamId: String(dl.teamId || team?.id || payload?.teamId || ''),
      };
    }
  }
  if (Array.isArray(payload?.subtasks) && payload.subtasks.length) {
    meta.subtasks = typeof normalizeSubtasks === 'function' ? normalizeSubtasks(payload.subtasks) : payload.subtasks;
  }
  return {
    id,
    title,
    note,
    c,
    p: priority,
    s: slot,
    date: payload?.date || today,
    time,
    done: false,
    rep: null,
    rem: priority === 0,
    meta,
  };
}

async function createTeamDelegation(payload) {
  const teamId = String(payload?.teamId || '').trim();
  const title = String(payload?.title || '').trim();
  if (!teamId) throw new Error('invalid_team_id');
  if (!title) throw new Error('invalid_title');
  const includeSelf = Boolean(payload?.includeSelf);
  const hasUserIds = Array.isArray(payload?.userIds);
  const userIds = hasUserIds
    ? [...new Set(payload.userIds.map(id => String(id || '').trim()).filter(id => id && id !== TEAM.user?.id))]
    : null;
  if (hasUserIds && !userIds.length && !includeSelf) {
    throw new Error('invalid_recipient');
  }
  const projectId = payload?.projectId ? String(payload.projectId).trim() : null;
  const team = (TEAM.teams || []).find(t => t.id === teamId) || null;
  const project = projectId
    ? ((TEAM.teamProjects || []).find(p => p.id === projectId) || payload?.teamProject || null)
    : null;
  const knownSolo = !hasUserIds && Boolean(
    team
    && Array.isArray(team.members)
    && team.members.length > 0
    && team.members.every(m => m.userId === TEAM.user?.id)
  );
  if (knownSolo && !includeSelf) {
    const err = new Error('no_other_members');
    err.code = 'no_other_members';
    throw err;
  }

  let data = { batchId: null, delegations: [] };
  const skipRemote = hasUserIds ? userIds.length === 0 : knownSolo;
  if (!skipRemote) {
    const body = {
      teamId,
      title,
      note: typeof payload?.note === 'string' ? payload.note : '',
      date: payload?.date || null,
      time: payload?.time || null,
      slot: Number.isInteger(payload?.slot) ? payload.slot : null,
      priority: toServerPriority(payload?.priority),
    };
    if (hasUserIds) {
      if (userIds.length === 1) body.toUserId = userIds[0];
      else body.toUserIds = userIds;
    } else {
      body.toTeam = true;
    }
    if (projectId) body.projectId = projectId;
    if (Array.isArray(payload?.subtasks) && payload.subtasks.length) {
      body.subtasks = typeof normalizeSubtasks === 'function' ? normalizeSubtasks(payload.subtasks) : payload.subtasks;
    }
    try {
      data = await teamRequest('/team/delegations', {
        method: 'POST',
        body: JSON.stringify(body),
      });
    } catch (err) {
      if (!(err?.code === 'no_other_members' && includeSelf)) throw err;
    }
  }

  const created = Array.isArray(data.delegations)
    ? data.delegations
    : (data.delegation ? [data.delegation] : []);
  if (created.length) {
    const createdIds = new Set(created.map(d => String(d.id)));
    TEAM.outbox = [
      ...created,
      ...(TEAM.outbox || []).filter(item => !createdIds.has(String(item.id))),
    ];
    saveTeam();
  }

  let localTask = null;
  if (includeSelf && typeof S !== 'undefined' && Array.isArray(S.tasks)) {
    const delegationLink = created.length
      ? {
          kind: data.batchId ? 'batch' : 'single',
          id: data.batchId ? null : String(created[0].id),
          batchId: data.batchId ? String(data.batchId) : null,
          teamId,
        }
      : null;
    localTask = buildLocalTeamTask({ ...payload, delegationLink }, team, project);
    S.tasks = [...S.tasks, localTask];
    if (typeof save === 'function') save();
  }
  rerenderTeam();
  return {
    batchId: data.batchId || null,
    delegations: created,
    delegation: created[0] || null,
    localTask,
  };
}

async function setDelegatedStatus(delegationId, nextStatus) {
  if (!['pending', 'in_progress', 'done'].includes(nextStatus)) {
    throw new Error('invalid_status');
  }
  const rawId = String(delegationId || '').replace(/^del-/, '');
  const item = (TEAM.inbox || []).find(d => String(d.id) === rawId)
    || (TEAM.outbox || []).find(d => String(d.id) === rawId);
  const prevStatus = item ? item.status : 'pending';
  const prevStartedAt = item ? item.startedAt : null;
  const prevCompletedAt = item ? item.completedAt : null;
  const now = new Date().toISOString();

  if (item) {
    item.status = nextStatus;
    if (nextStatus === 'in_progress') {
      item.startedAt = item.startedAt || now;
      item.completedAt = null;
    } else if (nextStatus === 'done') {
      item.completedAt = now;
    } else {
      item.startedAt = null;
      item.completedAt = null;
    }
    rerenderTeam();
  }

  try {
    const data = await teamRequest('/team/delegations/' + encodeURIComponent(rawId), {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    if (data.delegation) syncDelegationItem(data.delegation);
    saveTeam();
    if (nextStatus === 'done' && typeof checkUnlockedPrerequisites === 'function') {
      checkUnlockedPrerequisites({ notify: true });
    } else if (nextStatus !== 'done' && typeof rearmPrerequisiteWaiters === 'function') {
      rearmPrerequisiteWaiters();
    }
    rerenderTeam();
    return data.delegation;
  } catch (err) {
    if (item) {
      item.status = prevStatus;
      item.startedAt = prevStartedAt;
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

async function toggleDelegatedDone(delegationId) {
  const rawId = String(delegationId || '').replace(/^del-/, '');
  const item = (TEAM.inbox || []).find(d => String(d.id) === rawId)
    || (TEAM.outbox || []).find(d => String(d.id) === rawId);
  const nextStatus = item && item.status === 'done' ? 'pending' : 'done';
  return setDelegatedStatus(delegationId, nextStatus);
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

async function updateDelegationSubtasks(delegationId, subtasks) {
  const rawId = String(delegationId || '').replace(/^del-/, '');
  const clean = typeof normalizeSubtasks === 'function' ? normalizeSubtasks(subtasks) : (Array.isArray(subtasks) ? subtasks : []);
  const item = (TEAM.inbox || []).find(d => String(d.id) === rawId)
    || (TEAM.outbox || []).find(d => String(d.id) === rawId);
  const prevSubtasks = item ? (Array.isArray(item.subtasks) ? item.subtasks.map(x => ({ ...x })) : []) : [];
  const prevStatus = item ? item.status : 'pending';
  const prevStartedAt = item ? item.startedAt : null;
  const now = new Date().toISOString();
  if (item) {
    item.subtasks = clean.map(x => ({ ...x }));
    if (item.status === 'pending' && clean.some(x => x.done)) {
      item.status = 'in_progress';
      item.startedAt = item.startedAt || now;
    }
    saveTeam();
    rerenderTeam();
  }
  try {
    const data = await teamRequest('/team/delegations/' + encodeURIComponent(rawId), {
      method: 'PATCH',
      body: JSON.stringify({ subtasks: clean }),
    });
    if (data.delegation) syncDelegationItem(data.delegation);
    saveTeam();
    rerenderTeam();
    return data.delegation;
  } catch (err) {
    if (item) {
      item.subtasks = prevSubtasks;
      item.status = prevStatus;
      item.startedAt = prevStartedAt;
      saveTeam();
      rerenderTeam();
    }
    try {
      if (typeof toast === 'function') toast('ذخیره زیرتسک در سرور انجام نشد؛ اتصال را بررسی کن.');
    } catch {}
    throw err;
  }
}

async function deleteDelegation(delegationId) {
  const rawId = String(delegationId || '').replace(/^del-/, '');
  const data = await teamRequest('/team/delegations/' + encodeURIComponent(rawId), {
    method: 'DELETE',
  });
  TEAM.inbox = (TEAM.inbox || []).filter(d => String(d.id) !== rawId);
  TEAM.outbox = (TEAM.outbox || []).filter(d => String(d.id) !== rawId);
  saveTeam();
  if (typeof checkUnlockedPrerequisites === 'function') checkUnlockedPrerequisites({ notify: false });
  rerenderTeam();
  return data;
}

async function addMembersToDelegation({ delegationId = null, batchId = null, userIds = [], date, time, slot }) {
  const cleanIds = [...new Set((Array.isArray(userIds) ? userIds : []).map(id => String(id || '').trim()).filter(Boolean))];
  if (!cleanIds.length) return { batchId: batchId || null, added: [], delegations: [] };
  const body = { userIds: cleanIds };
  if (batchId) body.batchId = String(batchId).trim();
  else if (delegationId) body.delegationId = String(delegationId).replace(/^del-/, '').trim();
  if (date !== undefined) body.date = date;
  if (time !== undefined) body.time = time;
  if (slot !== undefined) body.slot = slot;
  const data = await teamRequest('/team/delegations/add-members', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  const updated = Array.isArray(data.delegations) ? data.delegations : [];
  if (updated.length) {
    const byId = new Map(updated.map(d => [String(d.id), d]));
    TEAM.outbox = (TEAM.outbox || []).map(item => byId.get(String(item.id)) || item);
    for (const d of updated) {
      if (!TEAM.outbox.some(item => String(item.id) === String(d.id))) TEAM.outbox.unshift(d);
    }
    saveTeam();
    rerenderTeam();
  }
  return data;
}

function batchHasCustomSchedules(items) {
  if (!Array.isArray(items) || items.length < 2) return false;
  const keys = new Set(items.map(d => `${d?.date || ''}\0${normalizedStoredTime ? normalizedStoredTime(d?.time) || '' : (d?.time || '')}\0${Number.isInteger(d?.slot) ? d.slot : ''}`));
  return keys.size > 1;
}

const NUDGE_COOLDOWN_MS = 20 * 3600_000;

function isNudgeOnCooldown(delegation, nowMs = Date.now()) {
  const lastMs = Date.parse(delegation?.lastNudgedAt || '');
  return Number.isFinite(lastMs) && nowMs - lastMs < NUDGE_COOLDOWN_MS;
}

async function nudgeDelegation({ delegationId = null, batchId = null } = {}) {
  const body = {};
  if (batchId) body.batchId = String(batchId).trim();
  else if (delegationId) body.delegationId = String(delegationId).replace(/^del-/, '').trim();
  else throw new Error('missing_target');
  const data = await teamRequest('/team/delegations/nudge', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  const updated = Array.isArray(data.delegations) ? data.delegations : [];
  if (updated.length) {
    const byId = new Map(updated.map(d => [String(d.id), d]));
    TEAM.outbox = (TEAM.outbox || []).map(item => byId.get(String(item.id)) || item);
    saveTeam();
    rerenderTeam();
  }
  return data;
}

async function updateDelegationBatch(batchId, patch) {
  const bid = String(batchId || '').trim();
  if (!bid) throw new Error('invalid_batch_id');
  const body = { ...(patch || {}) };
  if (body.priority !== undefined) body.priority = toServerPriority(body.priority);
  const data = await teamRequest('/team/delegations/batch/' + encodeURIComponent(bid), {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
  const updated = Array.isArray(data.delegations) ? data.delegations : [];
  if (updated.length) {
    const byIdMap = new Map(updated.map(d => [String(d.id), d]));
    TEAM.outbox = (TEAM.outbox || []).map(d => byIdMap.get(String(d.id)) || d);
    for (const d of updated) {
      if (!TEAM.outbox.some(item => String(item.id) === String(d.id))) TEAM.outbox.unshift(d);
    }
  }
  saveTeam();
  rerenderTeam();
  return updated;
}

async function deleteDelegationBatch(batchId) {
  const bid = String(batchId || '').trim();
  if (!bid) throw new Error('invalid_batch_id');
  const data = await teamRequest('/team/delegations/batch/' + encodeURIComponent(bid), {
    method: 'DELETE',
  });
  TEAM.outbox = (TEAM.outbox || []).filter(d => String(d.batchId || '') !== bid);
  TEAM.inbox = (TEAM.inbox || []).filter(d => String(d.batchId || '') !== bid);
  saveTeam();
  if (typeof checkUnlockedPrerequisites === 'function') checkUnlockedPrerequisites({ notify: false });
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

let calendarSyncPromise = null;
let calendarSyncTimer = null;
const dirtyCalendarTaskIds = new Set();

function resolveClientTimeZone() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && typeof tz === 'string') return tz;
  } catch {}
  return 'Asia/Tehran';
}

function updateCalendarUiHook() {
  if (typeof renderCalendarSettings === 'function') renderCalendarSettings();
}

function collectCalendarPersonalTasks() {
  const today = typeof TODAY === 'function' ? TODAY() : new Date().toISOString().slice(0, 10);
  const all = typeof S !== 'undefined' && Array.isArray(S?.tasks) ? S.tasks : [];
  const liveIds = [];
  const tasks = [];
  for (const t of all) {
    if (!t || t.id == null || t.meta?.delegated) continue;
    const idStr = String(t.id);
    liveIds.push(idStr);
    if (!t.date) continue;
    const shouldInclude = t.date >= today || Boolean(t.rep) || dirtyCalendarTaskIds.has(idStr);
    if (!shouldInclude) continue;
    let projectName = '';
    if (typeof taskTeamProject === 'function' && taskTeamProject(t)?.name) {
      projectName = taskTeamProject(t).name;
    } else if (typeof taskProject === 'function' && typeof projName === 'function' && taskProject(t)) {
      projectName = projName(taskProject(t)) || '';
    }
    const durationMin = Number.isSafeInteger(t.meta?.durationMin) ? t.meta.durationMin : 30;
    tasks.push({
      id: idStr,
      title: String(t.title || ''),
      note: typeof t.note === 'string' ? t.note : '',
      date: t.date,
      time: t.time || null,
      done: t.rep
        ? (typeof isDone === 'function' ? isDone(t, today) : false)
        : Boolean(t.done),
      rep: t.rep || null,
      until: t.until || null,
      projectName,
      durationMin,
    });
  }
  return {tasks, liveIds};
}

async function fetchCalendarStatus() {
  if (!TEAM.token || isFileProtocol()) {
    TEAM.calendar = {
      ...(TEAM.calendar || defaultCalendarState()),
      connected: false,
    };
    saveTeam();
    updateCalendarUiHook();
    return TEAM.calendar;
  }
  const data = await teamRequest('/calendar/status');
  TEAM.calendar = {
    configured: Boolean(data.configured),
    connected: Boolean(data.connected),
    email: data.email || null,
    calendarId: data.calendarId || null,
    lastSyncAt: data.lastSyncAt || null,
    lastError: data.lastError || null,
    dirty: Boolean(TEAM.calendar?.dirty),
  };
  saveTeam();
  updateCalendarUiHook();
  return TEAM.calendar;
}

async function syncPersonalCalendarNow(options = {}) {
  if (isFileProtocol() || !TEAM.token) return null;
  const connected = Boolean(TEAM.calendar?.connected);
  if (!connected && !options.force) return null;
  if (calendarSyncPromise) return calendarSyncPromise;
  calendarSyncPromise = (async () => {
    try {
      const {tasks, liveIds} = collectCalendarPersonalTasks();
      const sentDirty = [...dirtyCalendarTaskIds];
      const data = await teamRequest('/calendar/sync', {
        method: 'POST',
        body: JSON.stringify({
          timeZone: resolveClientTimeZone(),
          tasks,
          liveIds,
          resyncDelegated: Boolean(options.resyncDelegated),
        }),
      });
      for (const id of sentDirty) dirtyCalendarTaskIds.delete(id);
      TEAM.calendar = {
        ...(TEAM.calendar || defaultCalendarState()),
        configured: true,
        connected: data.ok !== false,
        lastSyncAt: data.lastSyncAt || new Date().toISOString(),
        lastError: data.lastError || null,
        dirty: false,
      };
      saveTeam();
      updateCalendarUiHook();
      return data;
    } catch (err) {
      if (err?.status === 401 && err?.code === 'google_revoked') {
        TEAM.calendar = {
          ...(TEAM.calendar || defaultCalendarState()),
          connected: false,
          lastError: 'google_revoked',
          dirty: false,
        };
      } else {
        TEAM.calendar = {
          ...(TEAM.calendar || defaultCalendarState()),
          dirty: true,
        };
      }
      saveTeam();
      updateCalendarUiHook();
      throw err;
    } finally {
      calendarSyncPromise = null;
    }
  })();
  return calendarSyncPromise;
}

function schedulePersonalCalendarSync(taskId) {
  if (taskId != null) dirtyCalendarTaskIds.add(String(taskId));
  if (isFileProtocol() || !TEAM.token || !TEAM.calendar?.connected) return;
  TEAM.calendar.dirty = true;
  saveTeam();
  if (typeof setTimeout !== 'function') {
    syncPersonalCalendarNow().catch(() => {});
    return;
  }
  if (calendarSyncTimer) clearTimeout(calendarSyncTimer);
  calendarSyncTimer = setTimeout(() => {
    calendarSyncTimer = null;
    syncPersonalCalendarNow().catch(() => {});
  }, 350);
}

async function connectGoogleCalendar() {
  if (isFileProtocol()) throw new Error('team_unavailable_file_protocol');
  if (!TEAM.token) {
    await teamAuth('کاربر chika');
  }
  const returnUrl = typeof location !== 'undefined' && location?.href
    ? location.href.split('#')[0] : '';
  const data = await teamRequest('/calendar/google/start', {
    method: 'POST',
    body: JSON.stringify({
      returnUrl,
      timeZone: resolveClientTimeZone(),
    }),
  });
  if (data?.authUrl && typeof location !== 'undefined' && typeof location.assign === 'function') {
    location.assign(data.authUrl);
  }
  return data;
}

async function disconnectGoogleCalendar() {
  if (!TEAM.token || isFileProtocol()) return null;
  const data = await teamRequest('/calendar/connection', {method: 'DELETE'});
  dirtyCalendarTaskIds.clear();
  TEAM.calendar = {
    ...defaultCalendarState(),
    configured: TEAM.calendar?.configured ?? true,
  };
  saveTeam();
  updateCalendarUiHook();
  return data;
}

function taskAiContextPayload() {
  return {
    today: typeof TODAY === 'function' ? TODAY() : new Date().toISOString().slice(0, 10),
    teammates: Array.isArray(TEAM.teammates) ? TEAM.teammates.slice(0, 40).map(m => ({displayName: m.displayName})) : [],
    teams: Array.isArray(TEAM.teams) ? TEAM.teams.slice(0, 20).map(t => ({name: t.name})) : [],
  };
}

async function postTaskAi(path, payload, timeoutMs = 2800) {
  if (isFileProtocol() || typeof fetch !== 'function') throw Object.assign(new Error('offline'), {code: 'offline'});
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller && typeof setTimeout === 'function'
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null;
  try {
    return await teamRequest(path, {
      method: 'POST',
      auth: Boolean(TEAM.token),
      signal: controller ? controller.signal : undefined,
      body: JSON.stringify(payload),
    });
  } finally {
    if (timer && typeof clearTimeout === 'function') clearTimeout(timer);
  }
}

async function parseTaskWithAi(text, options = {}) {
  const raw = String(text || '').trim();
  if (!raw || raw.length > 800) return null;
  try {
    const data = await postTaskAi('/ai/parse-task', { text: raw, ...taskAiContextPayload() }, options.timeoutMs || 2800);
    if (!data?.ok || !data.title) return null;
    return {
      title: String(data.title || '').trim(),
      note: String(data.note || '').trim(),
      date: data.date || null,
      time: data.time || null,
      includeSelf: Boolean(data.includeSelf),
    };
  } catch {
    return null;
  }
}

async function transcribeAudioWithAi(audioBase64, mimeType, options = {}) {
  const cleanB64 = String(audioBase64 || '').replace(/\s+/g, '');
  const cleanMime = String(mimeType || '').split(';')[0].trim().toLowerCase() || 'audio/mp4';
  if (!cleanB64) return { ok: false, error: 'invalid_audio' };
  const mode = options.mode === 'transcript' ? 'transcript' : 'task';
  try {
    const payload = mode === 'transcript'
      ? { audioBase64: cleanB64, mimeType: cleanMime, mode }
      : { audioBase64: cleanB64, mimeType: cleanMime, mode, ...taskAiContextPayload() };
    const data = await postTaskAi('/ai/transcribe-task', payload, options.timeoutMs || 15000);
    if (!data?.ok) return { ok: false, error: data?.error || 'ai_unavailable' };
    return {
      ok: true,
      transcript: String(data.transcript || '').trim(),
      title: String(data.title || '').trim(),
      note: String(data.note || '').trim(),
      date: data.date || null,
      time: data.time || null,
      includeSelf: Boolean(data.includeSelf),
    };
  } catch (err) {
    return { ok: false, error: err?.code || (err?.name === 'AbortError' ? 'timeout' : 'ai_unavailable') };
  }
}

/* ================= personal cloud sync (tasks, projects, daily reports) ================= */
const PERSONAL_SYNC_KEY = 'karnama.personal-sync.v1';
const PERSONAL_SYNC_EPOCH = '1970-01-01T00:00:00.000Z';
const PERSONAL_SYNC_TOMBSTONE_MS = 30 * 864e5;
const PERSONAL_SYNC_REPORTS_STORAGE = 'karnama.daily-reports.v1';

let isApplyingRemotePersonalSync = false;
let personalSyncPromise = null;
let personalSyncTimer = null;
let personalSyncMutationSeq = 0;
let lastPersonalTaskSigs = null;
let lastPersonalProjectSigs = null;
let lastPersonalReportSigs = null;

function defaultPersonalSyncState() {
  return {
    version: 0,
    dirty: false,
    lastSyncAt: null,
    lastError: null,
    taskTimes: {},
    projectTimes: {},
    reportTimes: {},
    deletedTasks: {},
    deletedProjects: {},
    deletedReports: {},
  };
}

function loadPersonalSyncState() {
  try {
    const raw = JSON.parse(localStorage.getItem(PERSONAL_SYNC_KEY));
    if (!raw || typeof raw !== 'object') return defaultPersonalSyncState();
    const mapOf = v => (v && typeof v === 'object' && !Array.isArray(v) ? { ...v } : {});
    return {
      version: Number.isInteger(raw.version) && raw.version >= 0 ? raw.version : 0,
      dirty: Boolean(raw.dirty),
      lastSyncAt: typeof raw.lastSyncAt === 'string' ? raw.lastSyncAt : null,
      lastError: typeof raw.lastError === 'string' ? raw.lastError : null,
      taskTimes: mapOf(raw.taskTimes),
      projectTimes: mapOf(raw.projectTimes),
      reportTimes: mapOf(raw.reportTimes),
      deletedTasks: mapOf(raw.deletedTasks),
      deletedProjects: mapOf(raw.deletedProjects),
      deletedReports: mapOf(raw.deletedReports),
    };
  } catch {
    return defaultPersonalSyncState();
  }
}

let PERSONAL_SYNC = loadPersonalSyncState();

function savePersonalSyncState(st = PERSONAL_SYNC) {
  try {
    localStorage.setItem(PERSONAL_SYNC_KEY, JSON.stringify(st));
    return true;
  } catch {
    return false;
  }
}

function resetPersonalSyncCursor() {
  if (personalSyncTimer && typeof clearTimeout === 'function') {
    clearTimeout(personalSyncTimer);
    personalSyncTimer = null;
  }
  PERSONAL_SYNC = {
    ...PERSONAL_SYNC,
    version: 0,
    dirty: false,
    lastSyncAt: null,
    lastError: null,
  };
  savePersonalSyncState();
}

function prunePersonalTombstones(map, nowMs = Date.now()) {
  const out = {};
  for (const [k, iso] of Object.entries(map || {})) {
    const ts = Date.parse(iso || '');
    if (Number.isFinite(ts) && nowMs - ts <= PERSONAL_SYNC_TOMBSTONE_MS) out[k] = iso;
  }
  return out;
}

function personalTaskSigMap(tasks) {
  const map = new Map();
  for (const t of Array.isArray(tasks) ? tasks : []) {
    if (!t || typeof t !== 'object' || t.id == null) continue;
    try { map.set(String(t.id), JSON.stringify(t)); } catch {}
  }
  return map;
}

function personalProjectSigMap(projects) {
  const map = new Map();
  for (const p of Array.isArray(projects) ? projects : []) {
    if (!p || typeof p !== 'object' || !p.id) continue;
    try { map.set(String(p.id), JSON.stringify(p)); } catch {}
  }
  return map;
}

function personalReportSigMap(reports) {
  const map = new Map();
  if (!reports || typeof reports !== 'object') return map;
  for (const [date, rec] of Object.entries(reports)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !rec || typeof rec !== 'object') continue;
    try { map.set(date, JSON.stringify(rec)); } catch {}
  }
  return map;
}

function readLocalDailyReportsMap() {
  try {
    if (typeof loadDailyReports === 'function') return loadDailyReports() || {};
    const raw = JSON.parse(localStorage.getItem(PERSONAL_SYNC_REPORTS_STORAGE));
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

function writeLocalDailyReportsMap(map) {
  try {
    localStorage.setItem(PERSONAL_SYNC_REPORTS_STORAGE, JSON.stringify(map && typeof map === 'object' ? map : {}));
    return true;
  } catch {
    return false;
  }
}

function primePersonalSyncSnapshots() {
  if (lastPersonalTaskSigs === null && typeof S !== 'undefined' && Array.isArray(S?.tasks)) {
    lastPersonalTaskSigs = personalTaskSigMap(S.tasks);
  }
  if (lastPersonalProjectSigs === null && typeof S !== 'undefined' && Array.isArray(S?.projects)) {
    lastPersonalProjectSigs = personalProjectSigMap(S.projects);
  }
  if (lastPersonalReportSigs === null) {
    lastPersonalReportSigs = personalReportSigMap(readLocalDailyReportsMap());
  }
}

function schedulePersonalSync(delayMs = 1200) {
  if (isApplyingRemotePersonalSync || isFileProtocol() || !TEAM.token || typeof fetch !== 'function') return;
  if (typeof setTimeout !== 'function') return;
  if (personalSyncTimer) clearTimeout(personalSyncTimer);
  personalSyncTimer = setTimeout(() => {
    personalSyncTimer = null;
    syncPersonalDataNow().catch(() => {});
  }, delayMs);
}

function recordPersonalSyncChange(tasks, projects) {
  if (isApplyingRemotePersonalSync) {
    lastPersonalTaskSigs = personalTaskSigMap(tasks);
    lastPersonalProjectSigs = personalProjectSigMap(projects);
    return;
  }
  const now = new Date().toISOString();
  const nextTasks = personalTaskSigMap(tasks);
  const nextProjects = personalProjectSigMap(projects);
  let changed = false;

  if (lastPersonalTaskSigs) {
    for (const [id, sig] of nextTasks.entries()) {
      if (lastPersonalTaskSigs.get(id) !== sig) {
        PERSONAL_SYNC.taskTimes[id] = now;
        delete PERSONAL_SYNC.deletedTasks[id];
        changed = true;
      }
    }
    for (const id of lastPersonalTaskSigs.keys()) {
      if (!nextTasks.has(id)) {
        PERSONAL_SYNC.deletedTasks[id] = now;
        delete PERSONAL_SYNC.taskTimes[id];
        changed = true;
      }
    }
  } else {
    changed = true;
  }

  if (lastPersonalProjectSigs) {
    for (const [id, sig] of nextProjects.entries()) {
      if (lastPersonalProjectSigs.get(id) !== sig) {
        PERSONAL_SYNC.projectTimes[id] = now;
        delete PERSONAL_SYNC.deletedProjects[id];
        changed = true;
      }
    }
    for (const id of lastPersonalProjectSigs.keys()) {
      if (!nextProjects.has(id)) {
        PERSONAL_SYNC.deletedProjects[id] = now;
        delete PERSONAL_SYNC.projectTimes[id];
        changed = true;
      }
    }
  }

  lastPersonalTaskSigs = nextTasks;
  lastPersonalProjectSigs = nextProjects;

  if (changed) {
    personalSyncMutationSeq++;
    PERSONAL_SYNC.dirty = true;
    savePersonalSyncState();
    schedulePersonalSync();
  }
}

function recordDailyReportSyncChange(reportsMap) {
  if (isApplyingRemotePersonalSync) {
    lastPersonalReportSigs = personalReportSigMap(reportsMap);
    return;
  }
  const now = new Date().toISOString();
  const nextReports = personalReportSigMap(reportsMap);
  let changed = false;

  if (lastPersonalReportSigs) {
    for (const [date, sig] of nextReports.entries()) {
      if (lastPersonalReportSigs.get(date) !== sig) {
        const updatedAt = reportsMap[date]?.updatedAt;
        PERSONAL_SYNC.reportTimes[date] = typeof updatedAt === 'string' && updatedAt ? updatedAt : now;
        delete PERSONAL_SYNC.deletedReports[date];
        changed = true;
      }
    }
    for (const date of lastPersonalReportSigs.keys()) {
      if (!nextReports.has(date)) {
        PERSONAL_SYNC.deletedReports[date] = now;
        delete PERSONAL_SYNC.reportTimes[date];
        changed = true;
      }
    }
  } else {
    changed = true;
  }

  lastPersonalReportSigs = nextReports;

  if (changed) {
    personalSyncMutationSeq++;
    PERSONAL_SYNC.dirty = true;
    savePersonalSyncState();
    schedulePersonalSync();
  }
}

function buildLocalPersonalSyncPayload() {
  const tasks = typeof S !== 'undefined' && Array.isArray(S?.tasks)
    ? S.tasks.filter(t => t && typeof t === 'object' && t.id != null && !t.meta?.delegated)
    : [];
  const projects = typeof S !== 'undefined' && Array.isArray(S?.projects)
    ? S.projects.filter(p => p && typeof p === 'object' && typeof p.id === 'string' && p.id)
    : [];
  const dailyReports = readLocalDailyReportsMap();
  const nowMs = Date.now();
  return {
    tasks,
    projects,
    dailyReports,
    meta: {
      taskTimes: { ...PERSONAL_SYNC.taskTimes },
      projectTimes: { ...PERSONAL_SYNC.projectTimes },
      reportTimes: { ...PERSONAL_SYNC.reportTimes },
      deletedTasks: prunePersonalTombstones(PERSONAL_SYNC.deletedTasks, nowMs),
      deletedProjects: prunePersonalTombstones(PERSONAL_SYNC.deletedProjects, nowMs),
      deletedReports: prunePersonalTombstones(PERSONAL_SYNC.deletedReports, nowMs),
    },
  };
}

function isoTimeMs(iso) {
  const ms = Date.parse(iso || '');
  return Number.isFinite(ms) ? ms : 0;
}

function mergeSyncCollection(localItems, remoteItems, keyFn, localTimes, remoteTimes, localDeleted, remoteDeleted, { preferRemoteOnTie = true } = {}) {
  const localMap = new Map();
  const remoteMap = new Map();
  for (const it of localItems || []) {
    const k = keyFn(it);
    if (k) localMap.set(k, it);
  }
  for (const it of remoteItems || []) {
    const k = keyFn(it);
    if (k) remoteMap.set(k, it);
  }
  const allKeys = new Set([
    ...localMap.keys(),
    ...remoteMap.keys(),
    ...Object.keys(localDeleted || {}),
    ...Object.keys(remoteDeleted || {}),
  ]);
  const merged = [];
  const times = {};
  const deleted = {};
  let changedLocal = false;
  let needsUpload = false;

  for (const k of allKeys) {
    const lItem = localMap.get(k);
    const rItem = remoteMap.get(k);
    const lTime = lItem ? (localTimes?.[k] || lItem.updatedAt || PERSONAL_SYNC_EPOCH) : '';
    const rTime = rItem ? (remoteTimes?.[k] || rItem.updatedAt || PERSONAL_SYNC_EPOCH) : '';
    const lDel = localDeleted?.[k] || '';
    const rDel = remoteDeleted?.[k] || '';
    const maxDel = isoTimeMs(lDel) >= isoTimeMs(rDel) ? lDel : rDel;
    const maxItemTime = isoTimeMs(lTime) >= isoTimeMs(rTime) ? lTime : rTime;

    if (maxDel && (!maxItemTime || isoTimeMs(maxDel) > isoTimeMs(maxItemTime))) {
      deleted[k] = maxDel;
      if (lItem) changedLocal = true;
      if (rItem || !rDel || isoTimeMs(maxDel) > isoTimeMs(rDel)) needsUpload = true;
      continue;
    }

    if (lItem && !rItem) {
      merged.push(lItem);
      times[k] = lTime || PERSONAL_SYNC_EPOCH;
      needsUpload = true;
    } else if (!lItem && rItem) {
      merged.push(rItem);
      times[k] = rTime || PERSONAL_SYNC_EPOCH;
      changedLocal = true;
    } else if (lItem && rItem) {
      const lMs = isoTimeMs(lTime);
      const rMs = isoTimeMs(rTime);
      let lJson = '';
      let rJson = '';
      try { lJson = JSON.stringify(lItem); } catch {}
      try { rJson = JSON.stringify(rItem); } catch {}
      const pickRemote = rMs > lMs || (rMs === lMs && preferRemoteOnTie);
      if (pickRemote) {
        merged.push(rItem);
        times[k] = rTime || PERSONAL_SYNC_EPOCH;
        if (lJson !== rJson) changedLocal = true;
      } else {
        merged.push(lItem);
        times[k] = lTime || PERSONAL_SYNC_EPOCH;
        if (lJson !== rJson) needsUpload = true;
      }
    }
  }
  return { merged, times, deleted, changedLocal, needsUpload };
}

function mergePersonalSyncPayload(local, remote) {
  if (!remote || typeof remote !== 'object') {
    const hasLocal = Boolean((local.tasks || []).length || (local.projects || []).length || Object.keys(local.dailyReports || {}).length);
    return {
      data: local,
      changedLocal: false,
      needsUpload: hasLocal || Boolean(PERSONAL_SYNC.dirty),
    };
  }
  const rMeta = remote.meta && typeof remote.meta === 'object' ? remote.meta : {};
  const lMeta = local.meta && typeof local.meta === 'object' ? local.meta : {};

  const taskRes = mergeSyncCollection(
    local.tasks,
    remote.tasks,
    t => (t && t.id != null ? String(t.id) : ''),
    lMeta.taskTimes,
    rMeta.taskTimes,
    lMeta.deletedTasks,
    rMeta.deletedTasks
  );
  const projectRes = mergeSyncCollection(
    local.projects,
    remote.projects,
    p => (p && typeof p.id === 'string' ? p.id : ''),
    lMeta.projectTimes,
    rMeta.projectTimes,
    lMeta.deletedProjects,
    rMeta.deletedProjects
  );
  const lReportsArr = Object.entries(local.dailyReports || {})
    .filter(([, rec]) => rec && typeof rec === 'object')
    .map(([date, rec]) => ({ ...rec, date }));
  const rReportsArr = Object.entries(remote.dailyReports || {})
    .filter(([, rec]) => rec && typeof rec === 'object')
    .map(([date, rec]) => ({ ...rec, date }));
  const reportRes = mergeSyncCollection(
    lReportsArr,
    rReportsArr,
    r => (/^\d{4}-\d{2}-\d{2}$/.test(r?.date || '') ? r.date : ''),
    lMeta.reportTimes,
    rMeta.reportTimes,
    lMeta.deletedReports,
    rMeta.deletedReports
  );
  const mergedReports = {};
  for (const r of reportRes.merged) {
    if (r && r.date) mergedReports[r.date] = r;
  }

  return {
    data: {
      tasks: taskRes.merged,
      projects: projectRes.merged,
      dailyReports: mergedReports,
      meta: {
        taskTimes: taskRes.times,
        projectTimes: projectRes.times,
        reportTimes: reportRes.times,
        deletedTasks: taskRes.deleted,
        deletedProjects: projectRes.deleted,
        deletedReports: reportRes.deleted,
      },
    },
    changedLocal: taskRes.changedLocal || projectRes.changedLocal || reportRes.changedLocal,
    needsUpload: taskRes.needsUpload || projectRes.needsUpload || reportRes.needsUpload || Boolean(PERSONAL_SYNC.dirty),
  };
}

function applyMergedPersonalSyncLocally(mergedData, { rerender = true } = {}) {
  isApplyingRemotePersonalSync = true;
  try {
    if (typeof S !== 'undefined' && Array.isArray(S?.tasks)) {
      const normalizedTasks = typeof normalizeStoredTasks === 'function'
        ? normalizeStoredTasks(mergedData.tasks)
        : mergedData.tasks;
      S.tasks = normalizedTasks;
      S.projects = typeof restoreProjects === 'function'
        ? restoreProjects(mergedData.projects, S.tasks)
        : mergedData.projects;
      if (typeof save === 'function') save(S.tasks, S.projects);
      else localStorage.setItem(typeof KEY === 'string' ? KEY : 'karnama.v1', JSON.stringify({ tasks: S.tasks, projects: S.projects }));
    }
    writeLocalDailyReportsMap(mergedData.dailyReports);
    lastPersonalTaskSigs = personalTaskSigMap(mergedData.tasks);
    lastPersonalProjectSigs = personalProjectSigMap(mergedData.projects);
    lastPersonalReportSigs = personalReportSigMap(mergedData.dailyReports);
  } finally {
    isApplyingRemotePersonalSync = false;
  }
  if (rerender) rerenderTeam();
}

function syncPersonalDataNow() {
  if (!TEAM.token || isFileProtocol() || typeof fetch !== 'function') return Promise.resolve(null);
  if (personalSyncPromise) return personalSyncPromise;
  primePersonalSyncSnapshots();

  personalSyncPromise = (async () => {
    try {
      const remoteRes = await teamRequest('/team/sync');
      let remoteVersion = Number(remoteRes?.version) || 0;
      let remoteData = remoteRes?.data || null;

      for (let attempt = 0; attempt < 2; attempt++) {
        const snapshotSeq = personalSyncMutationSeq;
        const localData = buildLocalPersonalSyncPayload();
        const { data: mergedData, changedLocal, needsUpload } = mergePersonalSyncPayload(localData, remoteData);

        PERSONAL_SYNC.taskTimes = mergedData.meta.taskTimes;
        PERSONAL_SYNC.projectTimes = mergedData.meta.projectTimes;
        PERSONAL_SYNC.reportTimes = mergedData.meta.reportTimes;
        PERSONAL_SYNC.deletedTasks = mergedData.meta.deletedTasks;
        PERSONAL_SYNC.deletedProjects = mergedData.meta.deletedProjects;
        PERSONAL_SYNC.deletedReports = mergedData.meta.deletedReports;

        if (changedLocal) {
          applyMergedPersonalSyncLocally(mergedData, { rerender: true });
        }

        if (!needsUpload) {
          PERSONAL_SYNC.version = remoteVersion;
          PERSONAL_SYNC.dirty = personalSyncMutationSeq !== snapshotSeq;
          PERSONAL_SYNC.lastSyncAt = new Date().toISOString();
          PERSONAL_SYNC.lastError = null;
          savePersonalSyncState();
          return { ok: true, version: remoteVersion, changedLocal, uploaded: false };
        }

        try {
          const putRes = await teamRequest('/team/sync', {
            method: 'PUT',
            body: JSON.stringify({
              baseVersion: remoteVersion,
              data: mergedData,
            }),
          });
          PERSONAL_SYNC.version = Number(putRes?.version) || (remoteVersion + 1);
          PERSONAL_SYNC.dirty = personalSyncMutationSeq !== snapshotSeq;
          PERSONAL_SYNC.lastSyncAt = putRes?.updatedAt || new Date().toISOString();
          PERSONAL_SYNC.lastError = null;
          savePersonalSyncState();
          return { ok: true, version: PERSONAL_SYNC.version, changedLocal, uploaded: true };
        } catch (err) {
          if (err?.status === 409 && attempt === 0) {
            // Re-fetch latest state and merge again
            const latest = await teamRequest('/team/sync');
            remoteVersion = Number(latest?.version) || 0;
            remoteData = latest?.data || null;
            continue;
          }
          throw err;
        }
      }
      return { ok: true, version: PERSONAL_SYNC.version };
    } catch (err) {
      PERSONAL_SYNC.lastError = err?.code || err?.message || 'sync_failed';
      savePersonalSyncState();
      if (err?.status === 401 && err?.code === 'unauthorized') {
        resetLocalTeamSession({ stripTeamProjects: false });
      }
      throw err;
    } finally {
      personalSyncPromise = null;
      if (PERSONAL_SYNC.dirty && !PERSONAL_SYNC.lastError) {
        schedulePersonalSync(250);
      }
    }
  })();

  return personalSyncPromise;
}

function ensurePersonalSync(maxAgeMs = 10000) {
  if (!TEAM.token || isFileProtocol() || typeof fetch !== 'function') return Promise.resolve(null);
  const last = Date.parse(PERSONAL_SYNC.lastSyncAt || '');
  if (!PERSONAL_SYNC.dirty && maxAgeMs > 0 && Number.isFinite(last) && Date.now() - last < maxAgeMs) {
    return Promise.resolve({ ok: true, version: PERSONAL_SYNC.version, cached: true });
  }
  return syncPersonalDataNow();
}

primePersonalSyncSnapshots();

if (!isFileProtocol()) {
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('online', () => {
      syncTeamData().catch(() => {});
      syncPersonalDataNow().catch(() => {});
      syncTeamPush().catch(() => {});
      if (TEAM.calendar?.connected && TEAM.calendar?.dirty) syncPersonalCalendarNow().catch(() => {});
    });
  }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        syncTeamData().catch(() => {});
        syncPersonalDataNow().catch(() => {});
        if (TEAM.calendar?.connected && TEAM.calendar?.dirty) syncPersonalCalendarNow().catch(() => {});
      }
    });
  }
  if (typeof navigator !== 'undefined' && navigator.serviceWorker?.addEventListener) {
    navigator.serviceWorker.addEventListener('message', event => {
      if (event.data?.type === 'team-sync') {
        syncTeamData().catch(() => {});
        syncPersonalDataNow().catch(() => {});
      }
    });
  }
  if (TEAM.token && typeof window !== 'undefined') {
    Promise.resolve().then(() => {
      syncTeamData().catch(() => {});
      syncPersonalDataNow().catch(() => {});
      syncTeamPush().catch(() => {});
      fetchCalendarStatus().then(st => {
        if (st?.connected && TEAM.calendar?.dirty) return syncPersonalCalendarNow();
      }).catch(() => {});
    });
  }
}
