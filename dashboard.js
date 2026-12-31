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
    projects: [],
    mode: 'person', // 'person' | 'projects' | 'all'
    focusUserId: '',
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
    const projects = [
      { id: 'dp-inv', name: 'انبارداری', color: '#7FB2E8' },
      { id: 'dp-chika', name: 'چیکاکو', color: '#B5DA32' },
      { id: 'dp-sales', name: 'کمپین فروش دی‌ماه', color: '#F4B860' },
      { id: 'dp-hr', name: 'تیم و پشتیبانی', color: '#C9ADFF' },
    ];
    const items = [
      {
        id: 'di-1', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-2', toName: 'رضا اسدی',
        projectId: 'dp-inv', projectName: 'انبارداری', projectColor: '#7FB2E8',
        title: 'نهایی‌سازی داشبورد انبارداری و تست ترازو', note: 'نسخه آزمایشی باید قبل از جلسه بعدی روی سرور تست بالا باشد.',
        date: shiftIso(-2), time: '16:00', status: 'in_progress', meetingSessionId: 'demo-s2', carryOverCount: 2, isPublished: true,
        subtasks: [
          { id: 'st1', title: 'اصلاح فرمول محاسبه ترازو', done: true },
          { id: 'st2', title: 'تست اتصال بارکدخوان', done: true },
          { id: 'st3', title: 'بازبینی گزارش مغایرت', done: false },
          { id: 'st4', title: 'تایید نهایی سرپرست انبار', done: false },
        ],
      },
      {
        id: 'di-2', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-2', toName: 'رضا اسدی',
        projectId: 'dp-chika', projectName: 'چیکاکو', projectColor: '#B5DA32',
        title: 'بررسی خطای سینک گزارش روز روی آیفون', note: '',
        date: shiftIso(3), time: null, status: 'pending', meetingSessionId: 'demo-s2', carryOverCount: 0, isPublished: false,
        subtasks: [
          { id: 'st5', title: 'بازتولید خطا روی Safari', done: false },
          { id: 'st6', title: 'ارسال فیکس به main', done: false },
        ],
      },
      {
        id: 'di-3', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-3', toName: 'سارا محمدی',
        projectId: 'dp-sales', projectName: 'کمپین فروش دی‌ماه', projectColor: '#F4B860',
        title: 'ارسال گزارش کمپین فروش دی‌ماه', note: 'شامل هزینه جذب مشتری و نرخ تبدیل به تفکیک کانال.',
        date: shiftIso(-1), time: '11:00', status: 'in_progress', meetingSessionId: 'demo-s2', carryOverCount: 1, isPublished: true,
        subtasks: [
          { id: 'st7', title: 'جمع‌آوری آمار تبلیغات', done: true },
          { id: 'st8', title: 'تنظیم اسلاید مقایسه ماه قبل', done: true },
          { id: 'st9', title: 'جمع‌بندی پیشنهاد بودجه', done: false },
        ],
      },
      {
        id: 'di-4', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-3', toName: 'سارا محمدی',
        projectId: 'dp-sales', projectName: 'کمپین فروش دی‌ماه', projectColor: '#F4B860',
        title: 'تایید متن پیامک یادآوری تمدید قرارداد', note: '',
        date: shiftIso(2), time: '14:00', status: 'done', meetingSessionId: 'demo-s2', carryOverCount: 0, isPublished: true,
        subtasks: [
          { id: 'st10', title: 'نوشتن ۲ نسخه متن', done: true },
          { id: 'st11', title: 'تایید مدیر فروش', done: true },
        ],
      },
      {
        id: 'di-5', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-4', toName: 'امیر کریمی',
        projectId: 'dp-chika', projectName: 'چیکاکو', projectColor: '#B5DA32',
        title: 'انتقال API چیکاکو به سرور آلمان', note: 'راه‌اندازی Nginx و SSL روی api.chikako.ir',
        date: shiftIso(1), time: '10:00', status: 'in_progress', meetingSessionId: 'demo-s2', carryOverCount: 1, isPublished: true,
        subtasks: [
          { id: 'st12', title: 'خرید و دریافت IP سرور', done: true },
          { id: 'st13', title: 'تنظیم رکورد A دامنه', done: false },
          { id: 'st14', title: 'راه‌اندازی Reverse Proxy و SSL', done: false },
        ],
      },
      {
        id: 'di-6', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-4', toName: 'امیر کریمی',
        projectId: 'dp-inv', projectName: 'انبارداری', projectColor: '#7FB2E8',
        title: 'پشتیبان‌گیری خودکار هفتگی از دیتابیس انبار', note: '',
        date: shiftIso(4), time: null, status: 'pending', meetingSessionId: 'demo-s2', carryOverCount: 0, isPublished: false,
        subtasks: [],
      },
      {
        id: 'di-7', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-5', toName: 'نگار موسوی',
        projectId: 'dp-hr', projectName: 'تیم و پشتیبانی', projectColor: '#C9ADFF',
        title: 'مصاحبه با ۲ گزینه تیم پشتیبانی', note: 'ارسال جمع‌بندی کوتاه بعد از هر مصاحبه.',
        date: shiftIso(0), time: '15:00', status: 'done', meetingSessionId: 'demo-s2', carryOverCount: 0, isPublished: true,
        subtasks: [
          { id: 'st15', title: 'مصاحبه نفر اول', done: true },
          { id: 'st16', title: 'مصاحبه نفر دوم', done: true },
        ],
      },
      {
        id: 'di-8', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-5', toName: 'نگار موسوی',
        projectId: 'dp-hr', projectName: 'تیم و پشتیبانی', projectColor: '#C9ADFF',
        title: 'تدوین چک‌لیست آنبوردینگ همکاران جدید', note: '',
        date: shiftIso(5), time: null, status: 'pending', meetingSessionId: 'demo-s2', carryOverCount: 0, isPublished: false,
        subtasks: [
          { id: 'st17', title: 'ثبت دسترسی‌های مورد نیاز', done: false },
          { id: 'st18', title: 'افزودن لینک آموزش چیکا', done: false },
        ],
      },
      {
        id: 'di-9', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-1', toName: 'علیرضا حسینی',
        projectId: 'dp-sales', projectName: 'کمپین فروش دی‌ماه', projectColor: '#F4B860',
        title: 'تصویب سقف بودجه تبلیغات بهمن‌ماه', note: 'پس از دریافت گزارش خانم محمدی.',
        date: shiftIso(2), time: '12:00', status: 'pending', meetingSessionId: 'demo-s2', carryOverCount: 0, isPublished: true,
        subtasks: [],
      },
      {
        id: 'di-old-1', teamId: 'demo-team', fromUserId: 'dm-1', fromName: 'علیرضا حسینی', toUserId: 'dm-2', toName: 'رضا اسدی',
        projectId: 'dp-chika', projectName: 'چیکاکو', projectColor: '#B5DA32',
        title: 'راه‌اندازی گزارش ربع‌ساعتی صوتی', note: '',
        date: shiftIso(-8), time: null, status: 'done', meetingSessionId: 'demo-s1', carryOverCount: 0, isPublished: true,
        subtasks: [{ id: 'st19', title: 'دیپلوی روی کلودفلر', done: true }],
      },
    ];
    return {
      user: members[0],
      teams: [{ id: 'demo-team', name: 'مدیریت (نمایشی)' }],
      members,
      projects,
      sessions,
      items,
    };
  }

  let realSnapshot = null;

  function enterDemoMode({ fromReal = false } = {}) {
    if (fromReal && !state.demo && !realSnapshot) {
      realSnapshot = {
        token: state.token,
        user: state.user,
        teams: state.teams,
        teamId: state.teamId,
        canManage: state.canManage,
        sessions: state.sessions,
        selectedSessionId: state.selectedSessionId,
        activeSessionId: state.activeSessionId,
        items: state.items,
        members: state.members,
        projects: state.projects,
        topbarUserText: $('topbar-user').textContent,
        teamSelectHtml: $('team-select').innerHTML,
        logoutText: $('btn-logout').textContent,
      };
    }
    const demo = buildDemoData();
    state.demo = true;
    state.token = 'demo-token';
    state.user = demo.user;
    state.teams = demo.teams;
    state.teamId = 'demo-team';
    state.canManage = true;
    state.members = demo.members;
    state.projects = demo.projects;
    state.sessions = demo.sessions;
    state.activeSessionId = 'demo-s2';
    state.selectedSessionId = 'demo-s2';
    state.items = demo.items;
    state.focusUserId = '';
    $('topbar-user').textContent = 'حالت پرزنت (دیتای نمونه — روی سرور ذخیره نمی‌شود)';
    $('team-select').innerHTML = '<option value="demo-team">تیم مدیریت (پرزنت)</option>';
    $('btn-new-session').hidden = false;
    $('btn-new-item').hidden = false;
    const pdBtn = $('btn-present-demo');
    if (pdBtn) pdBtn.textContent = realSnapshot ? 'بازگشت به دیتای واقعی' : 'دیتای پرزنت';
    $('btn-logout').textContent = 'خروج از نمایش';
    showBoard();
    renderSessionSelect();
    renderBoard();
    showToast('دیتای نمونه برای پرزنت بارگذاری شد (دیتابیس واقعی دست‌نخورده است).');
  }

  function exitPresentationDemo() {
    if (!realSnapshot) return;
    const snap = realSnapshot;
    realSnapshot = null;
    state.demo = false;
    state.token = snap.token;
    state.user = snap.user;
    state.teams = snap.teams;
    state.teamId = snap.teamId;
    state.canManage = snap.canManage;
    state.sessions = snap.sessions;
    state.selectedSessionId = snap.selectedSessionId;
    state.activeSessionId = snap.activeSessionId;
    state.items = snap.items;
    state.members = snap.members;
    state.projects = snap.projects;
    state.focusUserId = '';
    $('topbar-user').textContent = snap.topbarUserText;
    $('team-select').innerHTML = snap.teamSelectHtml;
    $('team-select').value = state.teamId;
    $('btn-new-session').hidden = !state.canManage;
    $('btn-new-item').hidden = !(state.canManage && state.selectedSessionId);
    const pdBtn = $('btn-present-demo');
    if (pdBtn) pdBtn.textContent = 'دیتای پرزنت';
    $('btn-logout').textContent = snap.logoutText || 'خروج';
    renderSessionSelect();
    renderBoard();
    showToast('به دیتای واقعی جلسه برگشتی.');
  }

  const fa = s => String(s).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  const todayIso = () => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    return d.toISOString().slice(0, 10);
  };
  const WD = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
  const WDS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
  const JM = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
  const isoOf = d => {
    const z = new Date(d);
    z.setHours(12, 0, 0, 0);
    return z.toISOString().slice(0, 10);
  };
  const fromIso = s => {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d, 12);
  };
  const addDays = (s, n) => {
    const d = fromIso(s);
    d.setDate(d.getDate() + n);
    return isoOf(d);
  };
  const wdIndex = s => (fromIso(s).getDay() + 1) % 7;
  const jparts = (() => {
    try {
      const f = new Intl.DateTimeFormat('en-u-ca-persian', { year: 'numeric', month: 'numeric', day: 'numeric' });
      return s => {
        const o = {};
        f.formatToParts(fromIso(s)).forEach(x => { o[x.type] = x.value; });
        return { y: parseInt(o.year, 10), m: parseInt(o.month, 10), d: parseInt(o.day, 10) };
      };
    } catch {
      return s => {
        const d = fromIso(s);
        return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() };
      };
    }
  })();
  const endOfJMonth = s => {
    let x = s;
    const m = jparts(s).m;
    for (let i = 0; i < 32; i++) {
      const n = addDays(x, 1);
      if (jparts(n).m !== m) break;
      x = n;
    }
    return x;
  };
  const jdate = isoStr => {
    if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return 'بدون تاریخ';
    try {
      const p = jparts(isoStr);
      return `${fa(p.d)} ${JM[p.m - 1] || ''}`.trim();
    } catch {
      return fa(isoStr);
    }
  };
  const jfull = isoStr => {
    if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return 'انتخاب تاریخ شمسی';
    try {
      const p = jparts(isoStr);
      return `${WD[wdIndex(isoStr)]} ${fa(p.d)} ${JM[p.m - 1] || ''} ${fa(p.y)}`;
    } catch {
      return fa(isoStr);
    }
  };

  function mountJalaliDatePicker(container, { value, startOpen = false, onChange } = {}) {
    if (!container) return { getValue: () => value || '' };
    const today = todayIso();
    let selected = (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) ? value : today;
    let anchor = selected;
    let open = Boolean(startOpen);

    const draw = () => {
      const p = jparts(anchor);
      const first = addDays(anchor, 1 - p.d);
      const last = endOfJMonth(anchor);
      const monthLabel = `${JM[p.m - 1] || ''} ${fa(p.y)}`;
      let cells = WDS.map(w => `<div class="jcal-wd">${w}</div>`).join('');
      for (let i = 0; i < wdIndex(first); i++) cells += '<div class="jcal-cell blank"></div>';
      for (let d = first; d <= last; d = addDays(d, 1)) {
        const cls = `jcal-cell${d === today ? ' today' : ''}${d === selected ? ' on' : ''}`;
        cells += `<button type="button" class="${cls}" data-jc-day="${d}">${fa(jparts(d).d)}</button>`;
      }
      const tomorrow = addDays(today, 1);
      const nextWeek = addDays(today, 7);
      container.innerHTML = `
        <button type="button" class="jcal-trigger${open ? ' open' : ''}" data-jc-toggle="1">
          <span>${esc(jfull(selected))}</span>
          <small>${open ? 'بستن تقویم ▴' : 'تغییر تاریخ ▾'}</small>
        </button>
        ${open ? `<div class="jcal-panel">
          <div class="jcal-quick">
            <button type="button" class="${selected === today ? 'on' : ''}" data-jc-day="${today}">امروز</button>
            <button type="button" class="${selected === tomorrow ? 'on' : ''}" data-jc-day="${tomorrow}">فردا</button>
            <button type="button" class="${selected === nextWeek ? 'on' : ''}" data-jc-day="${nextWeek}">هفته بعد</button>
          </div>
          <div class="jcal-head">
            <button type="button" class="jcal-nav" data-jc-nav="${addDays(first, -1)}" aria-label="ماه قبل">›</button>
            <b>${esc(monthLabel)}</b>
            <button type="button" class="jcal-nav" data-jc-nav="${addDays(last, 1)}" aria-label="ماه بعد">‹</button>
          </div>
          <div class="jcal-grid">${cells}</div>
        </div>` : ''}`;

      const tBtn = container.querySelector('[data-jc-toggle]');
      if (tBtn) tBtn.onclick = () => { open = !open; draw(); };
      container.querySelectorAll('[data-jc-nav]').forEach(btn => {
        btn.onclick = () => { anchor = btn.dataset.jcNav; draw(); };
      });
      container.querySelectorAll('[data-jc-day]').forEach(btn => {
        btn.onclick = () => {
          selected = btn.dataset.jcDay;
          anchor = selected;
          if (!startOpen) open = false;
          draw();
          if (typeof onChange === 'function') onChange(selected);
        };
      });
    };
    draw();
    return { getValue: () => selected };
  }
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
      if (/\/team\/meetings\/[^/]+\/publish$/.test(path) && method === 'POST') {
        const drafts = state.items.filter(it => it.meetingSessionId === state.selectedSessionId && it.isPublished === false);
        drafts.forEach(it => { it.isPublished = true; });
        return { publishedCount: drafts.length, items: drafts };
      }
      if (/\/team\/meetings\/[^/]+\/items$/.test(path) && method === 'POST') {
        const ids = Array.isArray(body.toUserIds) && body.toUserIds.length
          ? [...new Set(body.toUserIds)]
          : (body.toUserId ? [body.toUserId] : [state.members[0]?.userId]);
        const proj = state.projects.find(p => p.id === body.projectId) || null;
        const batchId = ids.length > 1 ? 'demo-b-' + Date.now().toString(36) : null;
        const created = [];
        ids.forEach((uid, i) => {
          const member = state.members.find(m => m.userId === uid) || state.members[0];
          const item = {
            id: 'di-' + Date.now().toString(36) + '-' + i,
            batchId,
            teamId: state.teamId,
            fromUserId: state.user.id,
            fromName: state.user.displayName,
            toUserId: member.userId,
            toName: member.displayName,
            projectId: proj ? proj.id : null,
            projectName: proj ? proj.name : null,
            projectColor: proj ? proj.color : null,
            title: body.title,
            note: body.note || '',
            date: body.date || null,
            time: null,
            status: 'pending',
            meetingSessionId: state.selectedSessionId,
            carryOverCount: 0,
            isPublished: false,
            subtasks: Array.isArray(body.subtasks) ? body.subtasks.map(s => ({ ...s })) : [],
          };
          state.items.unshift(item);
          created.push(item);
        });
        return { item: created[0], items: created, batchId };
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
      if (patchMatch && method === 'DELETE') {
        const id = decodeURIComponent(patchMatch[1]);
        state.items = state.items.filter(x => String(x.id) !== id);
        return { ok: true, id };
      }
      if (patchMatch && method === 'PATCH') {
        const it = state.items.find(x => String(x.id) === decodeURIComponent(patchMatch[1]));
        if (it) {
          if (body.title !== undefined) it.title = String(body.title).trim();
          if (body.note !== undefined) it.note = String(body.note);
          if (body.date !== undefined) it.date = body.date || null;
          if (body.projectId !== undefined) {
            const proj = state.projects.find(p => p.id === body.projectId) || null;
            it.projectId = proj ? proj.id : null;
            it.projectName = proj ? proj.name : null;
            it.projectColor = proj ? proj.color : null;
          }
          if (body.toUserId !== undefined) {
            const mem = state.members.find(m => m.userId === body.toUserId);
            if (mem) {
              it.toUserId = mem.userId;
              it.toName = mem.displayName;
            }
          }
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
    state.projects = Array.isArray(data.projects) ? data.projects : [];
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
      if (state.statusFilter === 'draft' && item.isPublished !== false) return false;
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

  function itemProgressPct(item) {
    if (!item) return 0;
    if (item.status === 'done') return 100;
    const st = subtaskStats(item.subtasks);
    if (st.total > 0) return st.pct;
    return item.status === 'in_progress' ? 50 : 0;
  }

  function renderItemCard(item, { showAssignee = false } = {}) {
    const late = isOverdue(item);
    const done = item.status === 'done';
    const isDraft = item.isPublished === false;
    const dotCls = done ? 'done' : (late ? 'late' : (item.status === 'in_progress' ? 'prog' : 'wait'));
    const st = subtaskStats(item.subtasks);
    const carryMini = item.carryOverCount > 0
      ? `<span class="carry-mini" title="انتقال از ${fa(item.carryOverCount)} جلسه قبل">↻${fa(item.carryOverCount)}</span>`
      : '';
    const draftMini = isDraft ? '<span class="draft-mini">پیش‌نویس</span>' : '';
    const progHtml = st.total > 0
      ? `<div class="prog-row"><div class="prog-bar"><i style="width:${st.pct}%"></i></div><span class="prog-txt">${fa(st.pct)}٪</span></div>`
      : (showAssignee ? `<span class="item-assignee">${esc(item.toName || '—')}</span>` : '<span></span>');
    const projHtml = item.projectName
      ? `<span class="item-proj"><i style="background:${esc(item.projectColor || '#B5DA32')}"></i>${esc(item.projectName)}</span>`
      : '';
    const row2Right = (st.total > 0 && showAssignee)
      ? `<span class="item-assignee">${esc(item.toName || '—')}</span>`
      : projHtml;
    return `<article class="item-card${done ? ' done' : ''}${late ? ' late' : ''}${isDraft ? ' is-draft' : ''}" data-item-id="${esc(item.id)}">
      <div class="item-row1">
        <span class="st-dot ${dotCls}" aria-hidden="true"></span>
        <div class="item-title">${esc(item.title)}</div>
        ${draftMini}${carryMini}
      </div>
      <div class="item-row2">
        <div class="item-row2-left">${progHtml}</div>
        ${row2Right}
      </div>
    </article>`;
  }

  function updatePublishButton() {
    const btn = $('btn-publish-all');
    if (!btn) return;
    const drafts = sessionItems().filter(x => x.isPublished === false);
    if (state.canManage && drafts.length > 0) {
      btn.hidden = false;
      btn.textContent = `پخش کارها (${fa(drafts.length)})`;
    } else {
      btn.hidden = true;
    }
  }

  function openPublishModal() {
    const drafts = sessionItems().filter(x => x.isPublished === false);
    if (!drafts.length) return;
    const byPerson = new Map();
    for (const d of drafts) {
      const name = d.toName || 'هم‌تیمی';
      byPerson.set(name, (byPerson.get(name) || 0) + 1);
    }
    openModal(`
      <div class="modal-head">
        <h2>پخش نهایی مصوبات جلسه</h2>
        <button type="button" class="modal-close" id="m-close" aria-label="بستن">×</button>
      </div>
      <div class="muted" style="line-height:1.7">با تأیید نهایی، این <b>${fa(drafts.length)}</b> مصوبه به‌صورت رسمی از طرف شما برای همکاران ارسال می‌شود و روی گوشی‌شان ظاهر خواهد شد:</div>
      <div class="broadcast-list">
        ${[...byPerson.entries()].map(([name, cnt]) => `<div class="broadcast-row"><b>${esc(name)}</b><span>${fa(cnt)} کار</span></div>`).join('')}
      </div>
      <div class="modal-actions">
        <button type="button" class="btn-ghost" id="m-cancel">بازبینی دوباره</button>
        <button type="button" class="btn-primary" id="pub-confirm">تأیید و ارسال به گوشی‌ها</button>
      </div>
    `);
    $('m-close').onclick = closeModal;
    $('m-cancel').onclick = closeModal;
    $('pub-confirm').onclick = async () => {
      const btn = $('pub-confirm');
      btn.disabled = true;
      try {
        const res = await api(`/team/meetings/${encodeURIComponent(state.selectedSessionId)}/publish`, { method: 'POST', body: {} });
        closeModal();
        await loadMeetings();
        showToast(`${fa(res.publishedCount || drafts.length)} مصوبه برای اعضای تیم پخش شد.`);
      } catch {
        btn.disabled = false;
        showToast('ارسال مصوبات انجام نشد؛ اتصال را بررسی کن.');
      }
    };
  }

  function renderBoard() {
    updatePublishButton();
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

    if (state.focusUserId) {
      const byPerson = new Map();
      for (const m of state.members) byPerson.set(m.userId, { userId: m.userId, name: m.displayName, items: [] });
      for (const item of list) {
        if (!byPerson.has(item.toUserId)) byPerson.set(item.toUserId, { userId: item.toUserId, name: item.toName || 'هم‌تیمی', items: [] });
        byPerson.get(item.toUserId).items.push(item);
      }
      const cols = [...byPerson.values()].filter(g => g.items.length > 0);
      const idx = Math.max(0, cols.findIndex(c => c.userId === state.focusUserId));
      const cur = cols[idx];
      if (!cur) { state.focusUserId = ''; return renderBoard(); }
      const ordered = [...cur.items].sort((a, b) => {
        const score = x => x.status === 'done' ? 3 : (isOverdue(x) ? 0 : (x.status === 'in_progress' ? 1 : 2));
        return score(a) - score(b);
      });
      $('board-content').innerHTML = `<div class="focus-wrap">
        <div class="focus-head">
          <div>
            <div class="muted">مرور نفر به نفر (${fa(idx + 1)} از ${fa(cols.length)})</div>
            <h2>${esc(cur.name)}</h2>
          </div>
          <div class="focus-nav">
            ${state.canManage ? `<button type="button" class="btn-primary" id="focus-add">+ مصوبه برای ${esc(cur.name)}</button>` : ''}
            <button type="button" class="btn-ghost" id="focus-prev" ${idx <= 0 ? 'disabled' : ''}>قبلی</button>
            <button type="button" class="btn-ghost" id="focus-next" ${idx >= cols.length - 1 ? 'disabled' : ''}>بعدی</button>
            <button type="button" class="btn-ghost" id="focus-exit">بازگشت</button>
          </div>
        </div>
        <div class="person-items">${ordered.map(it => renderItemCard(it)).join('')}</div>
      </div>`;
      $('focus-exit').onclick = () => { state.focusUserId = ''; renderBoard(); };
      const pBtn = $('focus-prev'); if (pBtn) pBtn.onclick = () => { state.focusUserId = cols[idx - 1].userId; renderBoard(); };
      const nBtn = $('focus-next'); if (nBtn) nBtn.onclick = () => { state.focusUserId = cols[idx + 1].userId; renderBoard(); };
      const aBtn = $('focus-add'); if (aBtn) aBtn.onclick = () => openNewItemModal(cur.userId);
    } else if (state.mode === 'projects') {
      const pMap = new Map();
      for (const p of state.projects) pMap.set(p.id, { id: p.id, name: p.name, color: p.color || '#B5DA32', items: [] });
      for (const item of list) {
        const key = item.projectId || '__none__';
        if (!pMap.has(key)) {
          pMap.set(key, {
            id: key,
            name: item.projectName || 'بدون پروژه',
            color: item.projectColor || '#7C7F87',
            items: [],
          });
        }
        pMap.get(key).items.push(item);
      }
      const groups = [...pMap.values()].filter(g => g.items.length > 0);
      $('board-content').innerHTML = `<div class="projects-grid">${groups.map(g => {
        const avg = Math.round(g.items.reduce((s, it) => s + itemProgressPct(it), 0) / g.items.length);
        const openN = g.items.filter(x => x.status !== 'done').length;
        const lateN = g.items.filter(isOverdue).length;
        return `<section class="project-card">
          <div class="project-head">
            <div class="project-title-wrap"><span class="project-dot" style="background:${esc(g.color)}"></span><b>${esc(g.name)}</b></div>
            <span class="project-pct">${fa(avg)}٪</span>
          </div>
          <div class="project-bar"><i style="width:${avg}%;background:${esc(g.color)}"></i></div>
          <div class="project-stats"><span>${fa(g.items.length)} مصوبه</span><span>${fa(openN)} باز</span>${lateN ? `<span style="color:#EF9A9A">${fa(lateN)} عقب‌افتاده</span>` : ''}</div>
          <div class="project-items">${g.items.map(it => renderItemCard(it, { showAssignee: true })).join('')}</div>
        </section>`;
      }).join('')}</div>`;
    } else if (state.mode === 'person') {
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
          <div class="person-head person-head-click" data-focus-user="${esc(g.userId)}" title="کلیک برای مرور اختصاصی">
            <div class="person-head-name">
              <b>${esc(g.name)}</b>
              <span>${fa(g.items.length)} مصوبه${gLate ? ` · ${fa(gLate)} عقب‌افتاده` : ''}</span>
            </div>
            <span class="person-pct">${fa(gPct)}٪</span>
          </div>
          <div class="person-items">${ordered.map(it => renderItemCard(it)).join('')}</div>
        </section>`;
      }).join('')}</div>`;
      $('board-content').querySelectorAll('[data-focus-user]').forEach(hd => {
        hd.onclick = () => { state.focusUserId = hd.dataset.focusUser; renderBoard(); };
      });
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
    let meetingDate = today;
    let titleEdited = false;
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
        <div class="field">
          <span>تاریخ جلسه (شمسی)</span>
          <div id="ns-date-picker"></div>
        </div>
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
    const titleInput = $('ns-title');
    if (titleInput) titleInput.oninput = () => { titleEdited = true; };
    mountJalaliDatePicker($('ns-date-picker'), {
      value: meetingDate,
      startOpen: true,
      onChange: picked => {
        meetingDate = picked;
        if (!titleEdited && titleInput) titleInput.value = `جلسه ${jdate(picked)}`;
      },
    });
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
            meetingDate,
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

  function openNewItemModal(preselectUserId = '') {
    if (!state.selectedSessionId) return;
    const selectedUserIds = new Set();
    if (preselectUserId) selectedUserIds.add(String(preselectUserId));
    else if (state.members[0]) selectedUserIds.add(String(state.members[0].userId));
    const projOpts = ['<option value="">بدون پروژه</option>', ...state.projects.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)].join('');
    const draftSubtasks = [];
    const defaultDue = addDays(todayIso(), 7);
    let dueDate = defaultDue;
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
        <div class="field">
          <span>مسئول انجام (قابل انتخاب چند نفر)</span>
          <div class="ms-chips" id="ni-users"></div>
          <div class="ms-hint" id="ni-users-hint"></div>
        </div>
        <label class="field">
          <span>پروژه (اختیاری)</span>
          <select id="ni-project">${projOpts}</select>
        </label>
        <div class="field">
          <span>تاریخ سررسید (شمسی)</span>
          <div id="ni-date-picker"></div>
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
          <button type="submit" class="btn-primary" id="ni-submit">ثبت پیش‌نویس</button>
        </div>
      </form>
    `);
    const renderUserChips = () => {
      const host = $('ni-users');
      const hint = $('ni-users-hint');
      if (!host) return;
      const allSelected = state.members.length > 0 && state.members.every(m => selectedUserIds.has(String(m.userId)));
      const allBtn = state.members.length > 1
        ? `<button type="button" class="ms-chip ms-all${allSelected ? ' on' : ''}" data-ni-all="1">${allSelected ? '✓ همه' : 'همه اعضا'}</button>`
        : '';
      const chips = state.members.map(m => {
        const uid = String(m.userId);
        const on = selectedUserIds.has(uid);
        return `<button type="button" class="ms-chip${on ? ' on' : ''}" data-ni-uid="${esc(uid)}" aria-pressed="${on}">${on ? '✓ ' : ''}${esc(m.displayName)}</button>`;
      }).join('');
      host.innerHTML = allBtn + chips;
      if (hint) {
        hint.textContent = selectedUserIds.size
          ? `${fa(selectedUserIds.size)} نفر انتخاب شده`
          : 'حداقل یک نفر را انتخاب کن.';
      }
      host.querySelectorAll('[data-ni-all]').forEach(btn => {
        btn.onclick = () => {
          if (allSelected) {
            selectedUserIds.clear();
            if (state.members[0]) selectedUserIds.add(String(state.members[0].userId));
          } else {
            state.members.forEach(m => selectedUserIds.add(String(m.userId)));
          }
          renderUserChips();
        };
      });
      host.querySelectorAll('[data-ni-uid]').forEach(btn => {
        btn.onclick = () => {
          const uid = btn.dataset.niUid;
          if (selectedUserIds.has(uid)) {
            if (selectedUserIds.size > 1) selectedUserIds.delete(uid);
          } else {
            selectedUserIds.add(uid);
          }
          renderUserChips();
        };
      });
    };
    renderUserChips();
    $('m-close').onclick = closeModal;
    $('m-cancel').onclick = closeModal;
    mountJalaliDatePicker($('ni-date-picker'), {
      value: dueDate,
      startOpen: false,
      onChange: picked => { dueDate = picked; },
    });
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
      const targetIds = [...selectedUserIds];
      if (!targetIds.length) {
        showToast('حداقل یک مسئول را انتخاب کن.');
        return;
      }
      const btn = $('ni-submit');
      btn.disabled = true;
      try {
        await api(`/team/meetings/${encodeURIComponent(state.selectedSessionId)}/items`, {
          method: 'POST',
          body: {
            title: $('ni-title').value.trim(),
            toUserIds: targetIds,
            projectId: $('ni-project').value || null,
            date: dueDate || null,
            note: $('ni-note').value.trim(),
            subtasks: draftSubtasks,
          },
        });
        closeModal();
        await loadMeetings();
        showToast(targetIds.length > 1
          ? `مصوبه برای ${fa(targetIds.length)} نفر به‌عنوان پیش‌نویس ثبت شد.`
          : 'مصوبه به‌عنوان پیش‌نویس ثبت شد؛ پایان جلسه «پخش کارها» را بزن.');
      } catch {
        btn.disabled = false;
        showToast('ثبت مصوبه انجام نشد؛ اتصال را بررسی کن.');
      }
    };
  }

  function openEditItemModal(item) {
    if (!item) return;
    const memberOpts = state.members.map(m => `<option value="${esc(m.userId)}" ${String(m.userId) === String(item.toUserId) ? 'selected' : ''}>${esc(m.displayName)}</option>`).join('');
    const projOpts = ['<option value="">بدون پروژه</option>', ...state.projects.map(p => `<option value="${esc(p.id)}" ${String(p.id) === String(item.projectId || '') ? 'selected' : ''}>${esc(p.name)}</option>`)].join('');
    let nextDate = item.date || '';
    openModal(`
      <div class="modal-head">
        <h2>ویرایش مصوبه</h2>
        <button type="button" class="modal-close" id="m-close" aria-label="بستن">×</button>
      </div>
      <form id="edit-item-form" class="login-form">
        <label class="field">
          <span>عنوان مصوبه</span>
          <input id="ei-title" type="text" required value="${esc(item.title || '')}">
        </label>
        <div class="modal-grid-2">
          <label class="field">
            <span>مسئول انجام</span>
            <select id="ei-user" required>${memberOpts}</select>
          </label>
          <label class="field">
            <span>پروژه (اختیاری)</span>
            <select id="ei-project">${projOpts}</select>
          </label>
        </div>
        <div class="field">
          <span>تاریخ سررسید (شمسی)</span>
          <div id="ei-date-picker"></div>
        </div>
        <label class="field">
          <span>توضیحات (اختیاری)</span>
          <textarea id="ei-note" rows="2">${esc(item.note || '')}</textarea>
        </label>
        <div class="modal-actions">
          <button type="button" class="btn-ghost" id="ei-back">بازگشت</button>
          <button type="submit" class="btn-primary" id="ei-submit">ذخیره تغییرات</button>
        </div>
      </form>
    `);
    $('m-close').onclick = closeModal;
    $('ei-back').onclick = () => openItemModal(item.id);
    mountJalaliDatePicker($('ei-date-picker'), {
      value: nextDate || todayIso(),
      startOpen: false,
      onChange: picked => { nextDate = picked; },
    });
    $('edit-item-form').onsubmit = async e => {
      e.preventDefault();
      const btn = $('ei-submit');
      btn.disabled = true;
      try {
        const res = await api(`/team/delegations/${encodeURIComponent(item.id)}`, {
          method: 'PATCH',
          body: {
            title: $('ei-title').value.trim(),
            toUserId: $('ei-user').value,
            projectId: $('ei-project').value || null,
            date: nextDate || null,
            note: $('ei-note').value.trim(),
          },
        });
        if (res.delegation) {
          const idx = state.items.findIndex(x => String(x.id) === String(item.id));
          if (idx >= 0) state.items[idx] = res.delegation;
        }
        renderBoard();
        openItemModal(item.id);
        showToast('تغییرات مصوبه ذخیره شد.');
      } catch {
        btn.disabled = false;
        showToast('ذخیره تغییرات انجام نشد؛ اتصال را بررسی کن.');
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
        ${state.canManage ? `<button type="button" class="btn-danger" id="dm-del">${item.isPublished === false ? 'حذف پیش‌نویس' : 'حذف مصوبه'}</button>` : ''}
        ${state.canManage ? '<button type="button" class="btn-ghost" id="dm-edit">ویرایش</button>' : ''}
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

    const editBtn = $('dm-edit');
    if (editBtn) editBtn.onclick = () => openEditItemModal(item);

    const delBtn = $('dm-del');
    if (delBtn) {
      const performDelete = async btn => {
        if (btn) btn.disabled = true;
        try {
          await api(`/team/delegations/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
          state.items = state.items.filter(x => String(x.id) !== String(item.id));
          closeModal();
          renderBoard();
          showToast(item.isPublished === false ? 'پیش‌نویس حذف شد.' : 'مصوبه حذف شد.');
        } catch {
          if (btn) btn.disabled = false;
          showToast('حذف انجام نشد؛ اتصال را بررسی کن.');
        }
      };
      delBtn.onclick = () => {
        if (item.isPublished === false) {
          performDelete(delBtn);
          return;
        }
        openModal(`
          <div class="modal-head">
            <h2>حذف مصوبه؟</h2>
            <button type="button" class="modal-close" id="m-close" aria-label="بستن">×</button>
          </div>
          <div class="muted" style="line-height:1.7">مصوبه <b>«${esc(item.title)}»</b> هم از داشبورد جلسات و هم از گوشی <b>${esc(item.toName || 'مسئول')}</b> حذف می‌شود. این عمل قابل بازگشت نیست.</div>
          <div class="modal-actions">
            <button type="button" class="btn-ghost" id="del-cancel">انصراف</button>
            <button type="button" class="btn-danger" id="del-confirm">تأیید و حذف</button>
          </div>
        `);
        $('m-close').onclick = () => openItemModal(item.id);
        $('del-cancel').onclick = () => openItemModal(item.id);
        $('del-confirm').onclick = () => performDelete($('del-confirm'));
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
    $('btn-new-item').onclick = () => openNewItemModal();
    $('btn-publish-all').onclick = openPublishModal;
    const pdBtn = $('btn-present-demo');
    if (pdBtn) {
      pdBtn.onclick = () => {
        if (state.demo && realSnapshot) exitPresentationDemo();
        else if (!state.demo) enterDemoMode({ fromReal: true });
        else enterDemoMode({ fromReal: false });
      };
    }
    $('btn-focus-mode').onclick = () => {
      if (state.focusUserId) { state.focusUserId = ''; renderBoard(); return; }
      const first = document.querySelector('[data-focus-user]')?.dataset?.focusUser
        || state.members[0]?.userId
        || sessionItems()[0]?.toUserId
        || '';
      if (!first) return;
      state.focusUserId = first;
      renderBoard();
    };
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
        state.focusUserId = '';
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
