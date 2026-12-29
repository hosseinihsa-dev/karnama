(function () {
  'use strict';

  const API_BASE = 'https://karnama-reminders.hosseini-hsa.workers.dev';
  const TEAM_STORAGE_KEY = 'karnama.team.v1';

  const state = {
    token: '',
    user: null,
    teams: [],
    teamId: '',
    canManage: false,
    sessions: [],
    selectedSessionId: '',
    activeSessionId: '',
    items: [],
    members: [],
    mode: 'person', // 'person' | 'all'
    statusFilter: 'all',
    search: '',
    demo: false,
  };

  function shiftIso(days) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function buildDemoData() {
    const members = [
      { userId: 'dm-1', displayName: 'علیرضا حسینی', isLead: true, isCreator: true },
      { userId: 'dm-2', displayName: 'رضا اسدی', isLead: true, isCreator: false },
      { userId: 'dm-3', displayName: 'سارا محمدی', isLead: false, isCreator: false },
      { userId: 'dm-4', displayName: 'امیر کریمی', isLead: false, isCreator: false },
      { userId: 'dm-5', displayName: 'نگار موسوی', isLead: false, isCreator: false },
    ];
    const sessions = [
      { id: 'demo-s2', teamId: 'demo-team', title: 'جلسه هفتگی مدیران (امروز)', meetingDate: shiftIso(0), status: 'open', createdBy: 'dm-1', createdAt: new Date().toISOString(), closedAt: null },
      { id: 'demo-s1', teamId: 'demo-team', title: 'جلسه هفته قبل', meetingDate: shiftIso(-7), status: 'closed', createdBy: 'dm-1', createdAt: new Date(Date.now() - 7 * 86400_000).toISOString(), closedAt: new Date().toISOString() },
    ];
    const items = [
      {
        id: 'di-1', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-2', toName: 'رضا اسدی',
        title: 'نهایی‌سازی داشبورد انبارداری و تست ترازو', note: 'نسخه آزمایشی باید قبل از جلسه بعدی روی سرور تست بالا باشد.',
        date: shiftIso(-2), time: '16:00', status: 'in_progress', meetingSessionId: 'demo-s2', carryOverCount: 2,
        subtasks: [
          { id: 'st1', title: 'اصلاح فرمول محاسبه ترازو', done: true },
          { id: 'st2', title: 'تست اتصال بارکدخوان', done: true },
          { id: 'st3', title: 'بازبینی گزارش مغایرت', done: false },
          { id: 'st4', title: 'تایید نهایی سرپرست انبار', done: false },
        ],
      },
      {
        id: 'di-2', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-2', toName: 'رضا اسدی',
        title: 'بررسی خطای سینک گزارش روز روی آیفون', note: '',
        date: shiftIso(3), time: null, status: 'pending', meetingSessionId: 'demo-s2', carryOverCount: 0,
        subtasks: [
          { id: 'st5', title: 'بازتولید خطا روی Safari', done: false },
          { id: 'st6', title: 'ارسال فیکس به main', done: false },
        ],
      },
      {
        id: 'di-3', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-3', toName: 'سارا محمدی',
        title: 'ارسال گزارش کمپین فروش دی‌ماه', note: 'شامل هزینه جذب مشتری و نرخ تبدیل به تفکیک کانال.',
        date: shiftIso(-1), time: '11:00', status: 'in_progress', meetingSessionId: 'demo-s2', carryOverCount: 1,
        subtasks: [
          { id: 'st7', title: 'جمع‌آوری آمار تبلیغات', done: true },
          { id: 'st8', title: 'تنظیم اسلاید مقایسه ماه قبل', done: true },
          { id: 'st9', title: 'جمع‌بندی پیشنهاد بودجه', done: false },
        ],
      },
      {
        id: 'di-4', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-3', toName: 'سارا محمدی',
        title: 'تایید متن پیامک یادآوری تمدید قرارداد', note: '',
        date: shiftIso(2), time: '14:00', status: 'done', meetingSessionId: 'demo-s2', carryOverCount: 0,
        subtasks: [
          { id: 'st10', title: 'نوشتن ۲ نسخه متن', done: true },
          { id: 'st11', title: 'تایید مدیر فروش', done: true },
        ],
      },
      {
        id: 'di-5', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-4', toName: 'امیر کریمی',
        title: 'انتقال API چیکاکو به سرور آلمان', note: 'راه‌اندازی Nginx و SSL روی api.chikako.ir',
        date: shiftIso(1), time: '10:00', status: 'in_progress', meetingSessionId: 'demo-s2', carryOverCount: 1,
        subtasks: [
          { id: 'st12', title: 'خرید و دریافت IP سرور', done: true },
          { id: 'st13', title: 'تنظیم رکورد A دامنه', done: false },
          { id: 'st14', title: 'راه‌اندازی Reverse Proxy و SSL', done: false },
        ],
      },
      {
        id: 'di-6', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-4', toName: 'امیر کریمی',
        title: 'پشتیبان‌گیری خودکار هفتگی از دیتابیس', note: '',
        date: shiftIso(4), time: null, status: 'pending', meetingSessionId: 'demo-s2', carryOverCount: 0,
        subtasks: [],
      },
      {
        id: 'di-7', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-5', toName: 'نگار موسوی',
        title: 'مصاحبه با ۲ گزینه تیم پشتیبانی', note: 'ارسال جمع‌بندی کوتاه بعد از هر مصاحبه.',
        date: shiftIso(0), time: '15:00', status: 'done', meetingSessionId: 'demo-s2', carryOverCount: 0,
        subtasks: [
          { id: 'st15', title: 'مصاحبه نفر اول', done: true },
          { id: 'st16', title: 'مصاحبه نفر دوم', done: true },
        ],
      },
      {
        id: 'di-8', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-5', toName: 'نگار موسوی',
        title: 'تدوین چک‌لیست آنبوردینگ همکاران جدید', note: '',
        date: shiftIso(5), time: null, status: 'pending', meetingSessionId: 'demo-s2', carryOverCount: 0,
        subtasks: [
          { id: 'st17', title: 'ثبت دسترسی‌های مورد نیاز', done: false },
          { id: 'st18', title: 'افزودن لینک آموزش چیکا', done: false },
        ],
      },
      {
        id: 'di-9', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-1', toName: 'علیرضا حسینی',
        title: 'تصویب سقف بودجه تبلیغات بهمن‌ماه', note: 'پس از دریافت گزارش خانم محمدی.',
        date: shiftIso(2), time: '12:00', status: 'pending', meetingSessionId: 'demo-s2', carryOverCount: 0,
        subtasks: [],
      },
      {
        id: 'di-old-1', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-2', toName: 'رضا اسدی',
        title: 'راه‌اندازی گزارش ربع‌ساعتی صوتی', note: '',
        date: shiftIso(-8), time: null, status: 'done', meetingSessionId: 'demo-s1', carryOverCount: 0,
        subtasks: [{ id: 'st19', title: 'دیپلوی روی کلودفلر', done: true }],
      },
    ];
    return {
      user: members[0],
      teams: [{ id: 'demo-team', name: 'مدیریت (نمایشی)' }],
      members,
      sessions,
      items,
    };
  }

  function enterDemoMode() {
    const demo = buildDemoData();
    state.demo = true;
    state.token = 'demo-token';
    state.user = demo.user;
    state.teams = demo.teams;
    state.teamId = 'demo-team';
    state.canManage = true;
    state.members = demo.members;
    state.sessions = demo.sessions;
    state.activeSessionId = 'demo-s2';
    state.selectedSessionId = 'demo-s2';
    state.items = demo.items;
    $('topbar-user').textContent = 'حالت نمایشی (دیتای نمونه — روی سرور ذخیره نمی‌شود)';
    $('team-select').innerHTML = '<option value="demo-team">تیم مدیریت (نمایشی)</option>';
    $('btn-new-session').hidden = false;
    $('btn-new-item').hidden = false;
    $('btn-logout').textContent = 'خروج از نمایش';
    showBoard();
    renderSessionSelect();
    renderBoard();
    showToast('دیتای نمونه بارگذاری شد؛ می‌توانید همه امکانات را تست کنید.');
  }

  const fa = s => String(s).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  const todayIso = () => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    return d.toISOString().slice(0, 10);
  };
  const jdate = isoStr => {
    if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return 'بدون تاریخ';
    try {
      const [y, m, d] = isoStr.split('-').map(Number);
      const dt = new Date(y, m - 1, d, 12);
      return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'long' }).format(dt);
    } catch {
      return fa(isoStr);
    }
  };
  const subtaskStats = list => {
    const arr = Array.isArray(list) ? list : [];
    const total = arr.length;
    const done = arr.filter(x => x && x.done).length;
    return { total, done, pct: total ? Math.round((done / total) * 100) : 0 };
  };
  const isOverdue = item => Boolean(item && item.status !== 'done' && item.date && item.date < todayIso());

  const $ = id => document.getElementById(id);

  let toastTimer = null;
  function showToast(msg, ms = 2800) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, ms);
  }

  function loadSavedSession() {
    try {
      const raw = localStorage.getItem(TEAM_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.token ? parsed : null;
    } catch {
      return null;
    }
  }

  function saveSessionToken(token, user) {
    try {
      const prev = loadSavedSession() || {};
      localStorage.setItem(TEAM_STORAGE_KEY, JSON.stringify({ ...prev, token, user: user || prev.user || null }));
    } catch {}
  }

  function clearSession() {
    try {
      const prev = loadSavedSession();
      if (prev) {
        delete prev.token;
        localStorage.setItem(TEAM_STORAGE_KEY, JSON.stringify(prev));
      }
    } catch {}
    state.token = '';
    state.user = null;
    state.teams = [];
    state.sessions = [];
    state.items = [];
    state.members = [];
    showLogin();
  }

  async function api(path, options = {}) {
    if (state.demo) {
      const method = options.method || 'GET';
      const body = options.body || {};
      if (path === '/team/meetings' && method === 'POST') {
        const id = 'demo-s-' + Date.now().toString(36);
        state.sessions.forEach(s => { if (s.status === 'open') s.status = 'closed'; });
        const sess = { id, teamId: state.teamId, title: body.title, meetingDate: body.meetingDate, status: 'open', createdBy: state.user.id, createdAt: new Date().toISOString(), closedAt: null };
        state.sessions.unshift(sess);
        let carriedOverCount = 0;
        if (body.carryOver !== false) {
          state.items.forEach(it => {
            if (it.status !== 'done' && it.meetingSessionId !== id) {
              it.meetingSessionId = id;
              it.carryOverCount = (it.carryOverCount || 0) + 1;
              carriedOverCount++;
            }
          });
        }
        state.activeSessionId = id;
        return { session: sess, carriedOverCount };
      }
      if (/\/team\/meetings\/[^/]+\/items$/.test(path) && method === 'POST') {
        const member = state.members.find(m => m.userId === body.toUserId) || state.members[0];
        const item = {
          id: 'di-' + Date.now().toString(36),
          teamId: state.teamId,
          fromUserId: state.user.id,
          fromName: state.user.displayName,
          toUserId: member.userId,
          toName: member.displayName,
          title: body.title,
          note: body.note || '',
          date: body.date || null,
          time: null,
          status: 'pending',
          meetingSessionId: state.selectedSessionId,
          carryOverCount: 0,
          subtasks: Array.isArray(body.subtasks) ? body.subtasks : [],
        };
        state.items.unshift(item);
        return { item };
      }
      const deferMatch = /^\/team\/meetings\/items\/([^/]+)\/defer$/.exec(path);
      if (deferMatch && method === 'POST') {
        const it = state.items.find(x => String(x.id) === decodeURIComponent(deferMatch[1]));
        if (it) {
          it.carryOverCount = (it.carryOverCount || 0) + 1;
          if (it.date) {
            const dt = new Date(it.date + 'T12:00:00Z');
            dt.setUTCDate(dt.getUTCDate() + 7);
            it.date = dt.toISOString().slice(0, 10);
          }
        }
        return { item: it };
      }
      const patchMatch = /^\/team\/delegations\/([^/]+)$/.exec(path);
      if (patchMatch && method === 'PATCH') {
        const it = state.items.find(x => String(x.id) === decodeURIComponent(patchMatch[1]));
        if (it) {
          if (body.subtasks !== undefined) {
            it.subtasks = body.subtasks;
            if (it.status === 'pending' && body.subtasks.some(s => s.done)) it.status = 'in_progress';
          }
          if (body.status !== undefined) it.status = body.status;
        }
        return { delegation: it };
      }
      if (path.startsWith('/team/meetings?')) {
        return { teamId: state.teamId, canManage: true, sessions: state.sessions, activeSessionId: state.activeSessionId, items: state.items, members: state.members };
      }
      return {};
    }
    const headers = { ...(options.headers || {}) };
    if (options.body !== undefined && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (state.token && !headers.Authorization) {
      headers.Authorization = 'Bearer ' + state.token;
    }
    const res = await fetch(API_BASE + path, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || 'request_failed');
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function showLogin() {
    $('login-view').hidden = false;
    $('board-view').hidden = true;
  }

  function showBoard() {
    $('login-view').hidden = true;
    $('board-view').hidden = false;
  }

  async function loadMeAndTeams() {
    const me = await api('/team/me');
    state.user = me.user || null;
    state.teams = Array.isArray(me.teams) ? me.teams : [];
    $('topbar-user').textContent = state.user ? `واردشده: ${state.user.displayName}` : '';
    const teamSel = $('team-select');
    if (!state.teams.length) {
      teamSel.innerHTML = '<option value="">بدون تیم</option>';
      state.teamId = '';
      renderEmptyNoTeam();
      return;
    }
    if (!state.teamId || !state.teams.some(t => t.id === state.teamId)) {
      const mgr = state.teams.find(t => /مدیر/.test(t.name || ''));
      state.teamId = (mgr || state.teams[0]).id;
    }
    teamSel.innerHTML = state.teams.map(t => `<option value="${esc(t.id)}" ${t.id === state.teamId ? 'selected' : ''}>تیم ${esc(t.name)}</option>`).join('');
    await loadMeetings();
  }

  async function loadMeetings() {
    if (!state.teamId) return;
    const data = await api(`/team/meetings?teamId=${encodeURIComponent(state.teamId)}`);
    state.canManage = Boolean(data.canManage);
    state.sessions = Array.isArray(data.sessions) ? data.sessions : [];
    state.activeSessionId = data.activeSessionId || '';
    state.items = Array.isArray(data.items) ? data.items : [];
    state.members = Array.isArray(data.members) ? data.members : [];
    if (!state.selectedSessionId || !state.sessions.some(s => s.id === state.selectedSessionId)) {
      state.selectedSessionId = state.activeSessionId || (state.sessions[0]?.id || '');
    }
    $('btn-new-session').hidden = !state.canManage;
    $('btn-new-item').hidden = !(state.canManage && state.selectedSessionId);
    renderSessionSelect();
    renderBoard();
  }

  function renderSessionSelect() {
    const sel = $('session-select');
    if (!state.sessions.length) {
      sel.innerHTML = '<option value="">هنوز جلسه‌ای ساخته نشده</option>';
      return;
    }
    sel.innerHTML = state.sessions.map(s => {
      const tag = s.status === 'open' ? ' (باز)' : ' (بسته)';
      return `<option value="${esc(s.id)}" ${s.id === state.selectedSessionId ? 'selected' : ''}>${esc(s.title)} · ${esc(jdate(s.meetingDate))}${tag}</option>`;
    }).join('');
  }

  function renderEmptyNoTeam() {
    $('kpi-strip').innerHTML = '';
    $('session-banner').hidden = true;
    $('board-content').innerHTML = '<div class="empty-state">هنوز عضو هیچ تیمی نیستی. ابتدا در اپ چیکا یک تیم (مثل «جلسه مدیران») بساز یا با کد دعوت عضو شو.</div>';
  }

  function sessionItems() {
    if (!state.selectedSessionId) return [];
    return state.items.filter(item => item.meetingSessionId === state.selectedSessionId);
  }

  function filteredItems(list) {
    const q = state.search.trim().toLowerCase();
    return list.filter(item => {
      if (state.statusFilter === 'open' && item.status === 'done') return false;
      if (state.statusFilter === 'overdue' && !isOverdue(item)) return false;
      if (state.statusFilter === 'carry' && !(item.carryOverCount > 0 && item.status !== 'done')) return false;
      if (state.statusFilter === 'in_progress' && item.status !== 'in_progress') return false;
      if (state.statusFilter === 'done' && item.status !== 'done') return false;
      if (q) {
        const hay = `${item.title || ''} ${item.note || ''} ${item.toName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function statusPill(item) {
    if (item.status === 'done') return '<span class="pill pill-done">انجام‌شده</span>';
    if (isOverdue(item)) return '<span class="pill pill-late">عقب‌افتاده</span>';
    if (item.status === 'in_progress') return '<span class="pill pill-prog">در حال انجام</span>';
    return '<span class="pill pill-wait">در انتظار</span>';
  }

  function renderItemCard(item, { showAssignee = false } = {}) {
    const late = isOverdue(item);
    const done = item.status === 'done';
    const st = subtaskStats(item.subtasks);
    const carryPill = item.carryOverCount > 0
      ? `<span class="pill pill-carry">انتقال از ${fa(item.carryOverCount)} جلسه قبل</span>`
      : '';
    const progHtml = st.total > 0
      ? `<div class="prog-row"><div class="prog-bar"><i style="width:${st.pct}%"></i></div><span class="prog-txt">${fa(st.pct)}٪ · ${fa(st.done)}/${fa(st.total)}</span></div>`
      : '';
    const metaParts = [];
    if (showAssignee) metaParts.push(`مسئول: ${esc(item.toName || '—')}`);
    if (item.date) metaParts.push(`سررسید: ${esc(jdate(item.date))}`);
    if (item.time) metaParts.push(`ساعت ${fa(item.time)}`);
    return `<article class="item-card${done ? ' done' : ''}${late ? ' late' : ''}" data-item-id="${esc(item.id)}">
      <div class="item-top">
        <div class="item-title">${esc(item.title)}</div>
        ${statusPill(item)}
      </div>
      <div class="item-meta">
        ${metaParts.length ? `<span>${metaParts.join(' · ')}</span>` : ''}
        ${carryPill}
      </div>
      ${progHtml}
    </article>`;
  }

  function renderBoard() {
    const allInSession = sessionItems();
    const total = allInSession.length;
    const doneCount = allInSession.filter(x => x.status === 'done').length;
    const progCount = allInSession.filter(x => x.status === 'in_progress').length;
    const lateCount = allInSession.filter(isOverdue).length;
    const pct = total ? Math.round((doneCount / total) * 100) : 0;

    $('kpi-strip').innerHTML = `
      <div class="kpi-card"><span>کل مصوبات</span><b>${fa(total)}</b></div>
      <div class="kpi-card is-lime"><span>انجام‌شده</span><b>${fa(doneCount)}</b></div>
      <div class="kpi-card is-prog"><span>در حال انجام</span><b>${fa(progCount)}</b></div>
      <div class="kpi-card is-late"><span>عقب‌افتاده</span><b>${fa(lateCount)}</b></div>
      <div class="kpi-card is-lime"><span>پیشرفت جلسه</span><b>${fa(pct)}٪</b><div class="kpi-bar"><i style="width:${pct}%"></i></div></div>
    `;

    const banner = $('session-banner');
    const currentSess = state.sessions.find(s => s.id === state.selectedSessionId);
    if (!currentSess) {
      banner.hidden = true;
      $('board-content').innerHTML = `<div class="empty-state">هنوز جلسه‌ای برای این تیم ثبت نشده است.${state.canManage ? '<br>روی دکمه <b>+ جلسه جدید</b> بزن تا اولین جلسه مدیران ساخته شود.' : ''}</div>`;
      return;
    }

    const carryCount = allInSession.filter(x => x.carryOverCount > 0 && x.status !== 'done').length;
    if (carryCount > 0) {
      banner.hidden = false;
      banner.innerHTML = `<span><b>${esc(currentSess.title)}</b> · ${fa(carryCount)} مصوبه باز از جلسه‌های قبل در این جلسه حضور دارد.</span><span>تاریخ جلسه: ${esc(jdate(currentSess.meetingDate))}</span>`;
    } else {
      banner.hidden = true;
    }

    const list = filteredItems(allInSession);
    if (!list.length) {
      $('board-content').innerHTML = '<div class="empty-state">موردی با این فیلتر در این جلسه وجود ندارد.</div>';
      return;
    }

    if (state.mode === 'person') {
      const byPerson = new Map();
      for (const m of state.members) {
        byPerson.set(m.userId, { userId: m.userId, name: m.displayName, items: [] });
      }
      for (const item of list) {
        if (!byPerson.has(item.toUserId)) {
          byPerson.set(item.toUserId, { userId: item.toUserId, name: item.toName || 'هم‌تیمی', items: [] });
        }
        byPerson.get(item.toUserId).items.push(item);
      }
      const cols = [...byPerson.values()]
        .filter(g => g.items.length > 0)
        .sort((a, b) => {
          const aOpen = a.items.filter(x => x.status !== 'done').length;
          const bOpen = b.items.filter(x => x.status !== 'done').length;
          return (bOpen - aOpen) || a.name.localeCompare(b.name, 'fa');
        });
      $('board-content').innerHTML = `<div class="person-grid">${cols.map(g => {
        const gDone = g.items.filter(x => x.status === 'done').length;
        const gLate = g.items.filter(isOverdue).length;
        const gPct = g.items.length ? Math.round((gDone / g.items.length) * 100) : 0;
        const ordered = [...g.items].sort((a, b) => {
          const score = x => x.status === 'done' ? 3 : (isOverdue(x) ? 0 : (x.status === 'in_progress' ? 1 : 2));
          return score(a) - score(b);
        });
        return `<section class="person-col">
          <div class="person-head">
            <div class="person-head-name">
              <b>${esc(g.name)}</b>
              <span>${fa(g.items.length)} مصوبه${gLate ? ` · ${fa(gLate)} عقب‌افتاده` : ''}</span>
            </div>
            <span class="person-pct">${fa(gPct)}٪ انجام</span>
          </div>
          <div class="person-items">${ordered.map(it => renderItemCard(it)).join('')}</div>
        </section>`;
      }).join('')}</div>`;
    } else {
      const carry = list.filter(x => x.status !== 'done' && x.carryOverCount > 0);
      const fresh = list.filter(x => x.status !== 'done' && !(x.carryOverCount > 0));
      const done = list.filter(x => x.status === 'done');
      const sec = (title, arr) => arr.length
        ? `<section class="section-block"><div class="section-head"><b>${title}</b><i></i><span>${fa(arr.length)} مورد</span></div><div class="items-grid">${arr.map(it => renderItemCard(it, { showAssignee: true })).join('')}</div></section>`
        : '';
      $('board-content').innerHTML = sec('باز / منتقل‌شده از جلسه‌های قبل', carry) + sec('مصوبات جدید این جلسه', fresh) + sec('انجام‌شده', done);
    }

    $('board-content').querySelectorAll('[data-item-id]').forEach(card => {
      card.onclick = () => openItemModal(card.dataset.itemId);
    });
  }

  function openModal(html) {
    $('modal-body').innerHTML = html;
    $('modal-root').hidden = false;
  }

  function closeModal() {
    $('modal-root').hidden = true;
    $('modal-body').innerHTML = '';
  }

  function openNewSessionModal() {
    const today = todayIso();
    const defaultTitle = `جلسه ${jdate(today)}`;
    openModal(`
      <div class="modal-head">
        <h2>شروع جلسه جدید</h2>
        <button type="button" class="modal-close" id="m-close" aria-label="بستن">×</button>
      </div>
      <form id="new-session-form" class="login-form">
        <label class="field">
          <span>عنوان جلسه</span>
          <input id="ns-title" type="text" required value="${esc(defaultTitle)}">
        </label>
        <label class="field">
          <span>تاریخ جلسه</span>
          <input id="ns-date" type="date" required value="${esc(today)}">
        </label>
        <label class="field" style="flex-direction:row;align-items:center;gap:8px;cursor:pointer">
          <input id="ns-carry" type="checkbox" checked style="width:18px;height:18px;min-height:18px">
          <span>انتقال خودکار همه مصوبات انجام‌نشده از جلسه قبل</span>
        </label>
        <div class="modal-actions">
          <button type="button" class="btn-ghost" id="m-cancel">انصراف</button>
          <button type="submit" class="btn-primary" id="ns-submit">ساخت جلسه</button>
        </div>
      </form>
    `);
    $('m-close').onclick = closeModal;
    $('m-cancel').onclick = closeModal;
    $('new-session-form').onsubmit = async e => {
      e.preventDefault();
      const btn = $('ns-submit');
      btn.disabled = true;
      try {
        const res = await api('/team/meetings', {
          method: 'POST',
          body: {
            teamId: state.teamId,
            title: $('ns-title').value.trim(),
            meetingDate: $('ns-date').value,
            carryOver: $('ns-carry').checked,
          },
        });
        closeModal();
        state.selectedSessionId = res.session?.id || '';
        await loadMeetings();
        showToast(res.carriedOverCount
          ? `جلسه جدید ساخته شد و ${fa(res.carriedOverCount)} مصوبه باز منتقل شد.`
          : 'جلسه جدید ساخته شد.');
      } catch {
        btn.disabled = false;
        showToast('ساخت جلسه انجام نشد؛ اتصال را بررسی کن.');
      }
    };
  }

  function openNewItemModal() {
    if (!state.selectedSessionId) return;
    const memberOpts = state.members.map(m => `<option value="${esc(m.userId)}">${esc(m.displayName)}</option>`).join('');
    const draftSubtasks = [];
    const defaultDue = (() => {
      const d = new Date();
      d.setHours(12, 0, 0, 0);
      d.setDate(d.getDate() + 7);
      return d.toISOString().slice(0, 10);
    })();
    openModal(`
      <div class="modal-head">
        <h2>ثبت مصوبه جدید</h2>
        <button type="button" class="modal-close" id="m-close" aria-label="بستن">×</button>
      </div>
      <form id="new-item-form" class="login-form">
        <label class="field">
          <span>عنوان مصوبه</span>
          <div class="title-voice-row">
            <input id="ni-title" type="text" required placeholder="مثلاً: تهیه گزارش فروش ماهانه">
            <button type="button" class="voice-btn" id="ni-voice">صوت</button>
          </div>
        </label>
        <div class="modal-grid-2">
          <label class="field">
            <span>مسئول انجام</span>
            <select id="ni-user" required>${memberOpts}</select>
          </label>
          <label class="field">
            <span>تاریخ سررسید</span>
            <input id="ni-date" type="date" value="${esc(defaultDue)}">
          </label>
        </div>
        <label class="field">
          <span>توضیحات (اختیاری)</span>
          <textarea id="ni-note" rows="2" placeholder="جزئیات یا خروجی مورد انتظار..."></textarea>
        </label>
        <div class="st-box">
          <div class="st-head"><b>زیرتسک‌های اولیه (اختیاری)</b><span id="ni-st-count">۰ مورد</span></div>
          <div id="ni-st-list" class="st-list"></div>
          <div class="st-add">
            <input type="text" id="ni-st-input" placeholder="افزودن زیرتسک...">
            <button type="button" class="btn-ghost" id="ni-st-add">+</button>
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn-ghost" id="m-cancel">انصراف</button>
          <button type="submit" class="btn-primary" id="ni-submit">ثبت و ارجاع</button>
        </div>
      </form>
    `);
    $('m-close').onclick = closeModal;
    $('m-cancel').onclick = closeModal;
    const renderDraftSt = () => {
      $('ni-st-count').textContent = `${fa(draftSubtasks.length)} مورد`;
      $('ni-st-list').innerHTML = draftSubtasks.map((st, idx) => `<div class="st-row"><span class="st-title">${esc(st.title)}</span><button type="button" class="st-del" data-dst-del="${idx}">×</button></div>`).join('');
      $('ni-st-list').querySelectorAll('[data-dst-del]').forEach(b => {
        b.onclick = () => { draftSubtasks.splice(+b.dataset.dstDel, 1); renderDraftSt(); };
      });
    };
    const addDraftSt = () => {
      const inp = $('ni-st-input');
      const v = inp.value.trim();
      if (!v) return;
      draftSubtasks.push({ id: `st-${Date.now().toString(36)}-${draftSubtasks.length}`, title: v, done: false });
      inp.value = '';
      renderDraftSt();
    };
    $('ni-st-add').onclick = addDraftSt;
    $('ni-st-input').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); addDraftSt(); } };

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const vBtn = $('ni-voice');
    if (!SpeechRec) {
      vBtn.hidden = true;
    } else {
      let rec = null;
      vBtn.onclick = () => {
        if (rec) { rec.stop(); return; }
        rec = new SpeechRec();
        rec.lang = 'fa-IR';
        rec.interimResults = false;
        vBtn.classList.add('on');
        vBtn.textContent = 'در حال گوش...';
        rec.onresult = ev => {
          const text = ev.results?.[0]?.[0]?.transcript || '';
          if (text) $('ni-title').value = ($('ni-title').value ? $('ni-title').value + ' ' : '') + text.trim();
        };
        rec.onend = () => { rec = null; vBtn.classList.remove('on'); vBtn.textContent = 'صوت'; };
        rec.onerror = () => { rec = null; vBtn.classList.remove('on'); vBtn.textContent = 'صوت'; };
        rec.start();
      };
    }

    $('new-item-form').onsubmit = async e => {
      e.preventDefault();
      const btn = $('ni-submit');
      btn.disabled = true;
      try {
        await api(`/team/meetings/${encodeURIComponent(state.selectedSessionId)}/items`, {
          method: 'POST',
          body: {
            title: $('ni-title').value.trim(),
            toUserId: $('ni-user').value,
            date: $('ni-date').value || null,
            note: $('ni-note').value.trim(),
            subtasks: draftSubtasks,
          },
        });
        closeModal();
        await loadMeetings();
        showToast('مصوبه ثبت و برای مسئولش ارسال شد.');
      } catch {
        btn.disabled = false;
        showToast('ثبت مصوبه انجام نشد؛ اتصال را بررسی کن.');
      }
    };
  }

  function openItemModal(itemId) {
    const item = state.items.find(x => String(x.id) === String(itemId));
    if (!item) return;
    const isMine = state.user && String(item.toUserId) === String(state.user.id);
    const canEdit = state.canManage || isMine;
    const isDone = item.status === 'done';
    const st = subtaskStats(item.subtasks);
    const list = Array.isArray(item.subtasks) ? item.subtasks.map(s => ({ ...s })) : [];

    openModal(`
      <div class="modal-head">
        <div>
          <h2>${esc(item.title)}</h2>
          <div class="muted" style="margin-top:4px">مسئول: ${esc(item.toName || '—')} · سررسید: ${esc(jdate(item.date))}${item.carryOverCount > 0 ? ` · انتقال از ${fa(item.carryOverCount)} جلسه قبل` : ''}</div>
        </div>
        <button type="button" class="modal-close" id="m-close" aria-label="بستن">×</button>
      </div>
      ${item.note ? `<div class="muted" style="background:#101116;padding:10px 12px;border-radius:10px;border:1px solid #262932;color:#D6D4CE">${esc(item.note)}</div>` : ''}
      <div class="st-box">
        <div class="st-head"><b>زیرتسک‌ها و درصد پیشرفت</b><span>${st.total ? `${fa(st.pct)}٪ · ${fa(st.done)} از ${fa(st.total)}` : 'بدون زیرتسک'}</span></div>
        ${st.total ? `<div class="prog-row"><div class="prog-bar"><i style="width:${st.pct}%"></i></div></div>` : ''}
        <div class="st-list" id="dm-st-list">
          ${list.map((s, idx) => `<div class="st-row${s.done ? ' done' : ''}">
            <button type="button" class="st-chk${s.done ? ' on' : ''}" data-dm-toggle="${idx}" ${canEdit ? '' : 'disabled'}>${s.done ? '✓' : ''}</button>
            <span class="st-title" data-dm-toggle="${idx}">${esc(s.title)}</span>
            ${canEdit ? `<button type="button" class="st-del" data-dm-del="${idx}">×</button>` : ''}
          </div>`).join('') || '<div class="muted">هنوز زیرتسکی ثبت نشده است.</div>'}
        </div>
        ${canEdit ? `<div class="st-add"><input type="text" id="dm-st-input" placeholder="افزودن زیرتسک جدید..."><button type="button" class="btn-ghost" id="dm-st-add">+</button></div>` : ''}
      </div>
      <div class="modal-actions">
        ${state.canManage && !isDone ? '<button type="button" class="btn-ghost" id="dm-defer">ارجاع به جلسه بعدی (+۷ روز)</button>' : ''}
        ${canEdit ? `<button type="button" class="btn-primary" id="dm-toggle-done">${isDone ? 'بازگردانی به در انتظار' : '✓ انجام شد'}</button>` : ''}
        <button type="button" class="btn-ghost" id="m-cancel">بستن</button>
      </div>
    `);

    $('m-close').onclick = closeModal;
    $('m-cancel').onclick = closeModal;

    const saveSubtasks = async nextList => {
      try {
        const res = await api(`/team/delegations/${encodeURIComponent(item.id)}`, {
          method: 'PATCH',
          body: { subtasks: nextList },
        });
        if (res.delegation) {
          const idx = state.items.findIndex(x => String(x.id) === String(item.id));
          if (idx >= 0) state.items[idx] = res.delegation;
        }
        renderBoard();
        openItemModal(item.id);
      } catch {
        showToast('ذخیره زیرتسک در سرور انجام نشد.');
      }
    };

    if (canEdit) {
      $('modal-body').querySelectorAll('[data-dm-toggle]').forEach(el => {
        el.onclick = () => {
          const idx = +el.dataset.dmToggle;
          if (!list[idx]) return;
          list[idx] = { ...list[idx], done: !list[idx].done };
          saveSubtasks(list);
        };
      });
      $('modal-body').querySelectorAll('[data-dm-del]').forEach(el => {
        el.onclick = () => {
          const idx = +el.dataset.dmDel;
          list.splice(idx, 1);
          saveSubtasks(list);
        };
      });
      const doAdd = () => {
        const inp = $('dm-st-input');
        const v = inp.value.trim();
        if (!v) return;
        list.push({ id: `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, title: v, done: false });
        saveSubtasks(list);
      };
      $('dm-st-add').onclick = doAdd;
      $('dm-st-input').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); doAdd(); } };

      $('dm-toggle-done').onclick = async () => {
        try {
          const res = await api(`/team/delegations/${encodeURIComponent(item.id)}`, {
            method: 'PATCH',
            body: { status: isDone ? 'pending' : 'done' },
          });
          if (res.delegation) {
            const idx = state.items.findIndex(x => String(x.id) === String(item.id));
            if (idx >= 0) state.items[idx] = res.delegation;
          }
          closeModal();
          renderBoard();
          showToast(isDone ? 'مصوبه به در انتظار بازگردانده شد.' : 'مصوبه انجام‌شده ثبت شد.');
        } catch {
          showToast('تغییر وضعیت انجام نشد.');
        }
      };
    }

    const deferBtn = $('dm-defer');
    if (deferBtn) {
      deferBtn.onclick = async () => {
        try {
          const res = await api(`/team/meetings/items/${encodeURIComponent(item.id)}/defer`, {
            method: 'POST',
            body: {},
          });
          if (res.item) {
            const idx = state.items.findIndex(x => String(x.id) === String(item.id));
            if (idx >= 0) state.items[idx] = res.item;
          }
          closeModal();
          renderBoard();
          showToast('مصوبه به هفته بعد منتقل شد.');
        } catch {
          showToast('انتقال مصوبه انجام نشد.');
        }
      };
    }
  }

  function buildMinutesText() {
    const sess = state.sessions.find(s => s.id === state.selectedSessionId);
    const items = sessionItems();
    const lines = [`صورت‌جلسه ${sess ? sess.title : 'جلسه مدیران'} (${sess ? jdate(sess.meetingDate) : ''})`, ''];
    const byPerson = new Map();
    for (const it of items) {
      const name = it.toName || 'هم‌تیمی';
      if (!byPerson.has(name)) byPerson.set(name, []);
      byPerson.get(name).push(it);
    }
    for (const [name, list] of byPerson.entries()) {
      lines.push(`• ${name}:`);
      for (const it of list) {
        const st = subtaskStats(it.subtasks);
        const mark = it.status === 'done' ? '✓' : (isOverdue(it) ? '!' : '○');
        const pct = st.total ? ` (${fa(st.pct)}٪)` : '';
        const carry = it.carryOverCount > 0 ? ` [انتقال ${fa(it.carryOverCount)}]` : '';
        const due = it.date ? ` — ${jdate(it.date)}` : '';
        lines.push(`  ${mark} ${it.title}${pct}${due}${carry}`);
      }
      lines.push('');
    }
    return lines.join('\n').trim();
  }

  function bindEvents() {
    $('login-form').onsubmit = async e => {
      e.preventDefault();
      const errBox = $('login-error');
      errBox.hidden = true;
      const btn = $('login-submit');
      btn.disabled = true;
      const recCode = $('login-recovery').value.trim().toUpperCase();
      if (!recCode) {
        errBox.textContent = 'کد بازیابی را وارد کن.';
        errBox.hidden = false;
        btn.disabled = false;
        return;
      }
      try {
        const res = await api('/team/auth', {
          method: 'POST',
          body: {
            recoveryCode: recCode,
            label: 'داشبورد جلسه مدیران',
          },
        });
        state.token = res.token;
        state.user = res.user;
        saveSessionToken(res.token, res.user);
        showBoard();
        await loadMeAndTeams();
      } catch (err) {
        errBox.textContent = err.status === 401
          ? 'کد بازیابی نامعتبر است (فرمت مثل KRN-XXXX-XXXX).'
          : 'ورود انجام نشد؛ اتصال اینترنت را بررسی کن.';
        errBox.hidden = false;
      } finally {
        btn.disabled = false;
      }
    };

    $('team-select').onchange = async e => {
      state.teamId = e.target.value;
      state.selectedSessionId = '';
      await loadMeetings();
    };
    $('session-select').onchange = e => {
      state.selectedSessionId = e.target.value;
      $('btn-new-item').hidden = !(state.canManage && state.selectedSessionId);
      renderBoard();
    };
    $('btn-refresh').onclick = async () => {
      try {
        await loadMeetings();
        showToast('داشبورد به‌روزرسانی شد.');
      } catch {
        showToast('خطا در به‌روزرسانی.');
      }
    };
    $('btn-copy-minutes').onclick = async () => {
      const txt = buildMinutesText();
      try {
        await navigator.clipboard.writeText(txt);
        showToast('صورت‌جلسه متنی کپی شد.');
      } catch {
        showToast('امکان کپی خودکار نبود.');
      }
    };
    $('btn-new-session').onclick = openNewSessionModal;
    $('btn-new-item').onclick = openNewItemModal;
    $('btn-demo-mode').onclick = enterDemoMode;
    $('btn-logout').onclick = () => {
      if (state.demo) {
        state.demo = false;
        $('btn-logout').textContent = 'خروج';
        clearSession();
        return;
      }
      clearSession();
    };

    document.querySelectorAll('.tab-btn[data-mode]').forEach(btn => {
      btn.onclick = () => {
        state.mode = btn.dataset.mode;
        document.querySelectorAll('.tab-btn[data-mode]').forEach(b => b.classList.toggle('on', b === btn));
        renderBoard();
      };
    });
    $('search-input').oninput = e => { state.search = e.target.value; renderBoard(); };
    $('status-filter').onchange = e => { state.statusFilter = e.target.value; renderBoard(); };
    $('modal-root').onclick = e => { if (e.target === $('modal-root')) closeModal(); };
  }

  async function init() {
    bindEvents();
    const params = new URLSearchParams(window.location.search);
    if (params.get('demo') === '1') {
      enterDemoMode();
      return;
    }
    const saved = loadSavedSession();
    if (!saved?.token) {
      showLogin();
      return;
    }
    state.token = saved.token;
    state.user = saved.user || null;
    try {
      showBoard();
      await loadMeAndTeams();
    } catch (err) {
      if (err.status === 401) clearSession();
      else showLogin();
    }
  }

  init();
})();
