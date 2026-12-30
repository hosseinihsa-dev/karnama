const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');

const VOID_TAGS = new Set(['input', 'img', 'br', 'hr', 'meta', 'link', 'path', 'circle']);

function unescapeHtml(str) {
  return String(str || '')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function parseAttributes(raw) {
  const attrs = new Map();
  const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(raw))) {
    const name = m[1];
    const val = m[2] ?? m[3] ?? m[4] ?? '';
    attrs.set(name, unescapeHtml(val));
  }
  return attrs;
}

class MockClassList {
  constructor(el) {
    this.el = el;
    this.set = new Set();
  }
  syncFromAttr(cls) {
    this.set = new Set(String(cls || '').split(/\s+/).filter(Boolean));
  }
  syncToAttr() {
    const val = [...this.set].join(' ');
    if (val) this.el._attrs.set('class', val);
    else this.el._attrs.delete('class');
  }
  add(...names) { names.forEach(n => n && this.set.add(n)); this.syncToAttr(); }
  remove(...names) { names.forEach(n => this.set.delete(n)); this.syncToAttr(); }
  contains(name) { return this.set.has(name); }
  toggle(name, force) {
    const has = this.set.has(name);
    const next = force === undefined ? !has : Boolean(force);
    if (next) this.set.add(name);
    else this.set.delete(name);
    this.syncToAttr();
    return next;
  }
}

class MockNode {
  constructor(text = '') {
    this.nodeType = 3;
    this._text = text;
    this.parentNode = null;
  }
  get textContent() { return this._text; }
  set textContent(v) { this._text = String(v ?? ''); }
}

class MockElement {
  constructor(tagName = 'div', ownerDoc = null) {
    this.nodeType = 1;
    this.tagName = String(tagName).toUpperCase();
    this.ownerDocument = ownerDoc;
    this._attrs = new Map();
    this.children = [];
    this.parentNode = null;
    this.style = {};
    this.classList = new MockClassList(this);
    this._listeners = new Map();
    this._value = '';
    this.disabled = false;
    this.hidden = false;
    this.checked = false;
    this.open = false;
    this.dataset = new Proxy({}, {
      get: (_, prop) => {
        const attr = 'data-' + String(prop).replace(/[A-Z]/g, m => '-' + m.toLowerCase());
        return this._attrs.get(attr);
      },
      set: (_, prop, value) => {
        const attr = 'data-' + String(prop).replace(/[A-Z]/g, m => '-' + m.toLowerCase());
        this._attrs.set(attr, String(value));
        return true;
      },
    });
  }
  get id() { return this._attrs.get('id') || ''; }
  set id(v) { this.setAttribute('id', v); }
  get className() { return this._attrs.get('class') || ''; }
  set className(v) { this.setAttribute('class', v); }
  get value() { return this._value; }
  set value(v) { this._value = String(v ?? ''); }

  setAttribute(name, value) {
    const k = String(name);
    const v = String(value ?? '');
    this._attrs.set(k, v);
    if (k === 'class') this.classList.syncFromAttr(v);
    if (k === 'value') this._value = v;
    if (k === 'disabled') this.disabled = true;
    if (k === 'hidden') this.hidden = true;
    if (k === 'checked') this.checked = true;
    if (k === 'open') this.open = true;
  }
  getAttribute(name) {
    const k = String(name);
    if (k === 'value') return this._value;
    return this._attrs.has(k) ? this._attrs.get(k) : null;
  }
  hasAttribute(name) { return this._attrs.has(String(name)); }
  removeAttribute(name) {
    const k = String(name);
    this._attrs.delete(k);
    if (k === 'class') this.classList.syncFromAttr('');
    if (k === 'disabled') this.disabled = false;
    if (k === 'hidden') this.hidden = false;
    if (k === 'checked') this.checked = false;
    if (k === 'open') this.open = false;
  }
  appendChild(node) {
    node.parentNode = this;
    this.children.push(node);
    return node;
  }
  insertBefore(node, refNode) {
    node.parentNode = this;
    const idx = refNode ? this.children.indexOf(refNode) : -1;
    if (idx >= 0) this.children.splice(idx, 0, node);
    else this.children.push(node);
    return node;
  }
  replaceChildren(...nodes) {
    this.children = [];
    nodes.forEach(n => this.appendChild(n));
  }
  remove() {
    if (!this.parentNode) return;
    const idx = this.parentNode.children.indexOf(this);
    if (idx >= 0) this.parentNode.children.splice(idx, 1);
    this.parentNode = null;
  }
  contains(node) {
    let cur = node;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentNode;
    }
    return false;
  }
  get textContent() {
    if (this.tagName === 'TEXTAREA' && !this.children.length) return this._value;
    return this.children.map(c => c.textContent).join('');
  }
  set textContent(v) {
    const str = String(v ?? '');
    this.children = str ? [new MockNode(str)] : [];
    if (this.tagName === 'TEXTAREA') this._value = str;
  }
  get innerText() { return this.textContent; }
  set innerText(v) { this.textContent = v; }
  get innerHTML() { return this._innerHTML || ''; }
  set innerHTML(html) {
    this._innerHTML = String(html ?? '');
    this.children = [];
    const stack = [this];
    const tokenRe = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9-]+)\s*>|<([a-zA-Z0-9-]+)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>|([^<]+)/g;
    let m;
    while ((m = tokenRe.exec(this._innerHTML))) {
      const parent = stack[stack.length - 1];
      if (m[1]) {
        const closeTag = m[1].toUpperCase();
        for (let i = stack.length - 1; i > 0; i--) {
          if (stack[i].tagName === closeTag) {
            stack.length = i;
            break;
          }
        }
      } else if (m[2]) {
        const tag = m[2].toLowerCase();
        const el = new MockElement(tag, this.ownerDocument);
        const attrs = parseAttributes(m[3] || '');
        for (const [k, v] of attrs.entries()) el.setAttribute(k, v);
        parent.appendChild(el);
        const selfClose = Boolean(m[4]) || VOID_TAGS.has(tag);
        if (!selfClose) stack.push(el);
      } else if (m[5]) {
        const text = unescapeHtml(m[5]);
        if (parent.tagName === 'TEXTAREA') {
          parent._value += text;
        }
        parent.appendChild(new MockNode(text));
      }
    }
  }
  addEventListener(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, []);
    this._listeners.get(type).push(fn);
  }
  dispatchEvent(type, event = {}) {
    const ev = { target: this, currentTarget: this, preventDefault() {}, ...event };
    const propHandler = this['on' + type];
    if (typeof propHandler === 'function') propHandler.call(this, ev);
    for (const fn of this._listeners.get(type) || []) fn.call(this, ev);
  }
  click() {
    if (this.disabled) return;
    this.dispatchEvent('click');
  }
  focus() { if (this.ownerDocument) this.ownerDocument.activeElement = this; }
  blur() { if (this.ownerDocument && this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = null; }
  showModal() { this.open = true; }
  close() { this.open = false; }
  matchesSimple(sel) {
    let s = sel.trim();
    if (!s) return false;
    const attrMatches = [];
    let requireChecked = false;
    s = s.replace(/:checked\b/g, () => { requireChecked = true; return ''; });
    s = s.replace(/\[([^\]=]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/g, (_, name, v1, v2, v3) => {
      attrMatches.push({ name: name.trim(), val: v1 ?? v2 ?? v3 ?? null });
      return '';
    });
    const idMatch = s.match(/#([a-zA-Z0-9_-]+)/);
    if (idMatch) {
      if (this.id !== idMatch[1]) return false;
      s = s.replace(idMatch[0], '');
    }
    const classes = [];
    s = s.replace(/\.([a-zA-Z0-9_-]+)/g, (_, cls) => { classes.push(cls); return ''; });
    for (const cls of classes) if (!this.classList.contains(cls)) return false;
    if (s && s !== '*') {
      if (this.tagName !== s.toUpperCase()) return false;
    }
    for (const a of attrMatches) {
      if (a.val === null) {
        if (!this._attrs.has(a.name)) return false;
      } else if (this.getAttribute(a.name) !== a.val) {
        return false;
      }
    }
    if (requireChecked && !this.checked) return false;
    return true;
  }
  matchesSelectorChain(chain) {
    const parts = chain.trim().split(/\s+/);
    if (!this.matchesSimple(parts[parts.length - 1])) return false;
    let cur = this.parentNode;
    for (let i = parts.length - 2; i >= 0; i--) {
      while (cur && cur.nodeType === 1 && !cur.matchesSimple(parts[i])) {
        cur = cur.parentNode;
      }
      if (!cur || cur.nodeType !== 1) return false;
      cur = cur.parentNode;
    }
    return true;
  }
  querySelectorAll(selector) {
    const chains = String(selector).split(',').map(s => s.trim()).filter(Boolean);
    const results = [];
    const walk = node => {
      for (const child of node.children) {
        if (child.nodeType !== 1) continue;
        if (chains.some(c => child.matchesSelectorChain(c))) results.push(child);
        walk(child);
      }
    };
    walk(this);
    return results;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

function createUiHarness({ locationSearch = '', initialTeam = null, fetchImpl = null, clipboardWrites = [], extraContext = null } = {}) {
  const storage = {};
  if (initialTeam) {
    storage['karnama.team.v1'] = JSON.stringify(initialTeam);
  }
  const doc = {
    hidden: false,
    activeElement: null,
    body: new MockElement('body'),
    _listeners: new Map(),
    createElement(tag) { return new MockElement(tag, doc); },
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, []);
      this._listeners.get(type).push(fn);
    },
    getElementById(id) {
      return this.body.querySelector('#' + id);
    },
    querySelector(sel) {
      return this.body.querySelector(sel);
    },
    querySelectorAll(sel) {
      return this.body.querySelectorAll(sel);
    },
  };
  doc.body.ownerDocument = doc;
  const html = fs.readFileSync('index.html', 'utf8');
  const bodyMatch = html.match(/<body>([\s\S]*)<script /);
  doc.body.innerHTML = bodyMatch ? bodyMatch[1] : '';

  const requests = [];
  const intervals = [];
  const wrappedFetch = async (url, opts = {}) => {
    const body = opts.body ? JSON.parse(opts.body) : null;
    requests.push({ url, method: opts.method || 'GET', body });
    if (fetchImpl) {
      const res = await fetchImpl(url, opts, body);
      if (res) return res;
    }
    if (url.endsWith('/team/me') && initialTeam) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            user: initialTeam.user || null,
            teams: initialTeam.teams || [],
            teammates: initialTeam.teammates || [],
            teamProjects: initialTeam.teamProjects || [],
          };
        },
      };
    }
    if (url.endsWith('/team/delegations') && (opts.method || 'GET') === 'GET' && initialTeam) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            inbox: initialTeam.inbox || [],
            outbox: initialTeam.outbox || [],
          };
        },
      };
    }
    return { ok: true, status: 200, async json() { return {}; } };
  };

  const context = vm.createContext({
    console,
    Date,
    Intl,
    URL,
    URLSearchParams,
    Promise,
    Uint8Array,
    crypto: require('node:crypto').webcrypto,
    document: doc,
    window: {
      addEventListener() {},
    },
    navigator: {
      userAgent: 'KarnamaTest/1.0',
      clipboard: {
        writeText: async text => { clipboardWrites.push(text); },
      },
    },
    location: {
      protocol: 'https:',
      origin: 'https://karnama.example',
      pathname: '/index.html',
      href: 'https://karnama.example/index.html' + locationSearch,
      search: locationSearch,
      assign(u) { this._assigned = u; },
    },
    history: {
      replaceState() {},
    },
    localStorage: {
      getItem: key => (Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : null),
      setItem: (key, value) => { storage[key] = String(value); },
      removeItem: key => { delete storage[key]; },
    },
    fetch: wrappedFetch,
    confirm: () => { throw new Error('confirm() must not be called in team UI'); },
    prompt: () => { throw new Error('prompt() must not be called in team UI'); },
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; },
    setTimeout: () => 0,
    clearTimeout: () => {},
    atob: s => Buffer.from(s, 'base64').toString('binary'),
    ...(extraContext || {}),
  });
  if (extraContext?.navigator) {
    Object.assign(context.navigator, extraContext.navigator);
  }
  if (extraContext?.SpeechRecognition) {
    context.window.SpeechRecognition = extraContext.SpeechRecognition;
  }
  context.window.document = doc;

  const scripts = ['core.js', 'memory.js', 'behavior.js', 'study.js', 'graph.js', 'decision.js', 'clarify.js', 'team.js'];
  for (const file of scripts) {
    vm.runInContext(fs.readFileSync(file, 'utf8'), context);
  }
  const viewsHead = fs.readFileSync('views.js', 'utf8').split('/* Android background reminders */')[0];
  vm.runInContext(viewsHead + '\nif (typeof handleInviteParam === "function") handleInviteParam();\nrender();\n', context);

  return {
    context,
    doc,
    storage,
    requests,
    intervals,
    clipboardWrites,
    eval: code => vm.runInContext(code, context),
  };
}

test('views.js action dispatcher handles string delegated ID del-42 without NaN', async () => {
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u2', displayName: 'سارا' },
      token: 'tok-1',
      recoveryCode: 'REC1',
      teams: [{ id: 't1', name: 'فنی', inviteCode: 'INV1', members: [] }],
      teammates: [{ userId: 'u1', displayName: 'عباسی', teamId: 't1', teamName: 'فنی' }],
      inbox: [{
        id: '42',
        teamId: 't1',
        teamName: 'فنی',
        fromUserId: 'u1',
        fromName: 'عباسی',
        toUserId: 'u2',
        toName: 'سارا',
        title: 'گزارش تیمی',
        note: 'گزارش تیمی',
        date: new Date().toISOString().slice(0, 10),
        time: '14:00',
        slot: 1,
        priority: 2,
        status: 'pending',
      }],
      outbox: [],
    },
    fetchImpl: async (url, opts = {}) => {
      if (url.includes('/team/delegations/42') && opts.method === 'PATCH') {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              delegation: {
                id: '42',
                teamId: 't1',
                teamName: 'فنی',
                fromUserId: 'u1',
                fromName: 'عباسی',
                toUserId: 'u2',
                toName: 'سارا',
                title: 'گزارش تیمی',
                note: 'گزارش تیمی',
                date: new Date().toISOString().slice(0, 10),
                time: '14:00',
                slot: 1,
                priority: 2,
                status: 'done',
              },
            };
          },
        };
      }
      return null;
    },
  });

  h.eval("S.tab = 7; S.taskMode = 'today'; render();");
  const toggleBtn = h.doc.querySelector('[data-act="toggle"][data-id="del-42"]');
  assert.ok(toggleBtn, 'delegated task toggle button should be rendered');
  toggleBtn.click();
  await new Promise(r => setTimeout(r, 20));

  const patch = h.requests.find(c => c.url.includes('/team/delegations/') && c.method === 'PATCH');
  assert.ok(patch, 'PATCH should be called on delegated toggle');
  assert.match(patch.url, /\/team\/delegations\/42$/);
  assert.doesNotMatch(patch.url, /NaN/);
  assert.equal(patch.body.status, 'done');
});

test('clicking edit, decisionReject, and overdue actions enforce read-only and expose reschedule proposal for delegated tasks', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u2', displayName: 'سارا' },
      token: 'tok-1',
      recoveryCode: 'REC1',
      teams: [{ id: 't1', name: 'فنی', inviteCode: 'INV1', members: [] }],
      teammates: [{ userId: 'u1', displayName: 'عباسی', teamId: 't1', teamName: 'فنی' }],
      inbox: [{
        id: '42',
        teamId: 't1',
        teamName: 'فنی',
        fromUserId: 'u1',
        fromName: 'عباسی',
        toUserId: 'u2',
        toName: 'سارا',
        title: 'بررسی سرور',
        note: 'لطفاً لاگ‌ها را چک کن',
        date: yesterday,
        time: '15:00',
        slot: 1,
        priority: 1,
        status: 'pending',
      }],
      outbox: [],
    },
    fetchImpl: async (url, opts = {}, body = null) => {
      if (url.includes('/team/delegations/42') && opts.method === 'PATCH') {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              delegation: {
                id: '42',
                teamId: 't1',
                teamName: 'فنی',
                fromUserId: 'u1',
                fromName: 'عباسی',
                toUserId: 'u2',
                toName: 'سارا',
                title: 'بررسی سرور',
                note: 'لطفاً لاگ‌ها را چک کن',
                date: yesterday,
                time: '15:00',
                slot: 1,
                priority: 1,
                status: 'pending',
                rescheduleDate: body.rescheduleDate,
                rescheduleTime: body.rescheduleTime,
                rescheduleNote: body.rescheduleNote,
                rescheduleAt: '2026-12-12T12:00:00Z',
              },
            };
          },
        };
      }
      return null;
    },
  });

  // 1. Overdue section in todayView hides امروز/فردا/بی‌خیال for delegated tasks and shows پیشنهاد تغییر زمان
  h.eval('S.tasks = []; S.tab = 1;');
  const overdueHtml = h.eval(`todayView(tasksInSpace().filter(t=>!t.rep&&!t.done&&t.date<'${today}'), [], 0, '${today}')`);
  assert.match(overdueHtml, /data-act="delegatedReschedule" data-id="del-42"/);
  assert.doesNotMatch(overdueHtml, /data-act="today" data-id="del-42"/);
  assert.doesNotMatch(overdueHtml, /data-act="tomorrow" data-id="del-42"/);
  assert.doesNotMatch(overdueHtml, /data-act="drop" data-id="del-42"/);

  // 2. Clicking edit opens read-only detail + reschedule proposal modal instead of #ov
  h.eval("S.tab = 7; S.taskMode = 'today'; render();");
  const editEl = h.doc.querySelector('[data-act="edit"][data-id="del-42"]');
  assert.ok(editEl);
  editEl.click();

  const ov = h.doc.getElementById('ov');
  const pick = h.doc.getElementById('pick');
  assert.equal(ov.classList.contains('show'), false, '#ov must not open for delegated task');
  assert.equal(pick.classList.contains('show'), true, '#pick should open read-only detail');
  assert.match(pick.textContent, /بررسی سرور/);
  assert.match(pick.textContent, /عباسی/);
  assert.match(pick.textContent, /پیشنهاد تغییر زمان/);

  const resBtn = pick.querySelector('#delegated-reschedule');
  assert.ok(resBtn, 'reschedule proposal button should exist');
  resBtn.click();

  const timeInput = pick.querySelector('#reschedule-time');
  const noteInput = pick.querySelector('#reschedule-note');
  const submitBtn = pick.querySelector('#reschedule-submit');
  assert.ok(timeInput && noteInput && submitBtn);
  timeInput.value = '17:30';
  noteInput.value = 'جلسه دارم';
  submitBtn.click();
  await new Promise(r => setTimeout(r, 20));

  const patch = h.requests.find(c => c.url.includes('/team/delegations/42') && c.method === 'PATCH');
  assert.ok(patch);
  assert.equal(patch.body.rescheduleTime, '17:30');
  assert.equal(patch.body.rescheduleNote, 'جلسه دارم');

  // 3. decisionRejectPicker on delegated task opens delegatedReschedulePicker directly
  h.eval('pk.classList.remove("show"); decisionRejectPicker("del-42", decisionKey(byId("del-42")));');
  assert.equal(pick.classList.contains('show'), true);
  assert.ok(pick.querySelector('#reschedule-submit'), 'decisionRejectPicker should open reschedule proposal modal');
});

test('capture sheet detects teammate, handles disambiguation, submits delegation, and keeps personal submission synchronous', async () => {
  let shouldFail = false;
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u0', displayName: 'مدیر' },
      token: 'tok-1',
      recoveryCode: 'REC1',
      teams: [
        { id: 't1', name: 'فنی', inviteCode: 'INV1', members: [] },
        { id: 't2', name: 'گرافیک', inviteCode: 'INV2', members: [] },
      ],
      teammates: [
        { userId: 'u1', displayName: 'کریمی', teamId: 't1', teamName: 'فنی' },
        { userId: 'u2', displayName: 'موسوی', teamId: 't1', teamName: 'فنی' },
        { userId: 'u3', displayName: 'موسوی', teamId: 't2', teamName: 'گرافیک' },
      ],
      inbox: [],
      outbox: [],
    },
    fetchImpl: async (url, opts = {}, body = null) => {
      if (url.includes('/team/delegations') && opts.method === 'POST') {
        if (shouldFail) throw new Error('offline');
        return {
          ok: true,
          status: 201,
          async json() {
            return {
              delegation: {
                id: 'del-new-1',
                ...body,
                fromUserId: 'u0',
                fromName: 'مدیر',
                toName: body.toUserId === 'u1' ? 'کریمی' : 'موسوی',
                teamName: body.teamId === 't1' ? 'فنی' : 'گرافیک',
                status: 'pending',
              },
            };
          },
        };
      }
      return null;
    },
  });

  // 1. Default chip is برای خودم and [data-f="project"] is present
  await new Promise(r => setTimeout(r, 10));
  h.eval('S.tasks = []; openSheet();');
  const assigneeChip = () => h.doc.querySelector('[data-f="assignee"]');
  assert.ok(assigneeChip());
  assert.match(assigneeChip().textContent, /برای خودم/);
  assert.ok(h.doc.querySelector('[data-f="project"]'));

  // 2. Auto-detect single teammate and strip title on submit
  const draft = h.doc.getElementById('draft');
  draft.value = 'گزارش هفتگی رو برای کریمی فردا ساعت ۱۰ ثبت کن';
  draft.dispatchEvent('input');
  assert.equal(h.eval('S.sheetAssignee?.userId'), 'u1');
  assert.match(assigneeChip().textContent, /کریمی/);
  assert.match(h.eval('titleFrom(dr.value, TEAM.teammates, TEAM.teams)'), /گزارش هفتگی/);

  // 3. Offline failure preserves draft and keeps #ov open
  shouldFail = true;
  h.doc.getElementById('submit').click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(h.doc.getElementById('ov').classList.contains('show'), true);
  assert.equal(draft.value, 'گزارش هفتگی رو برای کریمی فردا ساعت ۱۰ ثبت کن');
  assert.equal(h.eval('S.tasks.length'), 0);

  // 4. Online success submits delegation and closes #ov without adding to S.tasks
  shouldFail = false;
  h.doc.getElementById('submit').click();
  await new Promise(r => setTimeout(r, 20));
  const post1 = h.requests.filter(r => r.url.includes('/team/delegations') && r.method === 'POST');
  assert.equal(post1.length, 2);
  assert.equal(post1[1].body.toUserId, 'u1');
  assert.equal(post1[1].body.title, 'گزارش هفتگی');
  assert.equal(h.doc.getElementById('ov').classList.contains('show'), false);
  assert.equal(h.eval('S.tasks.length'), 0);

  // 5. Ambiguous teammate opens disambiguation picker on submit
  h.eval('openSheet();');
  draft.value = 'طراحی بنر برای موسوی';
  draft.dispatchEvent('input');
  assert.equal(h.eval('S.sheetAssignee'), null);
  assert.equal(h.eval('S.sheetAssigneeAmbiguous?.length'), 2);
  h.doc.getElementById('submit').click();
  assert.equal(h.doc.getElementById('pick').classList.contains('show'), true);
  const grafikChoice = h.doc.querySelector('#pick [data-assignee-idx="1"]');
  assert.ok(grafikChoice);
  grafikChoice.click();
  await new Promise(r => setTimeout(r, 20));
  const post2 = h.requests.filter(r => r.url.includes('/team/delegations') && r.method === 'POST');
  assert.equal(post2.length, 3);
  assert.equal(post2[2].body.toUserId, 'u3');
  assert.equal(post2[2].body.teamId, 't2');

  // 6. Personal task submission remains synchronous
  h.eval('openSheet();');
  draft.value = 'خرید نان فردا';
  draft.dispatchEvent('input');
  assert.equal(h.eval('S.sheetAssignee'), null);
  assert.ok(h.doc.querySelector('[data-f="project"]'));
  h.doc.getElementById('submit').click();
  assert.equal(h.eval('S.tasks.length'), 1);
  assert.equal(h.doc.getElementById('ov').classList.contains('show'), false);
});

test('outboxView renders pending/completed delegations, applies reschedule, edits, and deletes via in-app confirm', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'مدیر' },
      token: 'tok-1',
      recoveryCode: 'REC1',
      teams: [{ id: 't1', name: 'فنی', inviteCode: 'INV1', members: [] }],
      teammates: [],
      inbox: [],
      outbox: [
        {
          id: 'out-1',
          teamId: 't1',
          teamName: 'فنی',
          fromUserId: 'u1',
          fromName: 'مدیر',
          toUserId: 'u2',
          toName: 'کریمی',
          title: 'تست API',
          date: today,
          time: '10:00',
          slot: 0,
          priority: 1,
          status: 'pending',
          rescheduleDate: '2026-12-20',
          rescheduleTime: '16:00',
          rescheduleNote: 'بعدازظهر بهتر است',
          rescheduleAt: '2026-12-12T10:00:00Z',
        },
        {
          id: 'out-2',
          teamId: 't1',
          teamName: 'فنی',
          fromUserId: 'u1',
          fromName: 'مدیر',
          toUserId: 'u3',
          toName: 'رضایی',
          title: 'مستندات',
          date: today,
          time: null,
          slot: 1,
          priority: 2,
          status: 'done',
        },
      ],
    },
    fetchImpl: async (url, opts = {}, body = null) => {
      if (url.includes('/team/delegations/out-1') && opts.method === 'PATCH') {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              delegation: {
                id: 'out-1',
                teamId: 't1',
                teamName: 'فنی',
                fromUserId: 'u1',
                fromName: 'مدیر',
                toUserId: 'u2',
                toName: 'کریمی',
                title: body.title || 'تست API',
                date: body.date,
                time: body.time,
                slot: body.slot ?? 1,
                priority: body.priority ?? 1,
                status: 'pending',
                rescheduleDate: null,
                rescheduleTime: null,
                rescheduleNote: '',
                rescheduleAt: null,
              },
            };
          },
        };
      }
      if (url.includes('/team/delegations/out-2') && opts.method === 'DELETE') {
        return { ok: true, status: 200, async json() { return { ok: true }; } };
      }
      return null;
    },
  });

  const navOutbox = h.doc.querySelector('nav button[data-tab="10"]');
  assert.ok(navOutbox, 'bottom nav outbox button should exist');
  navOutbox.click();

  assert.equal(h.eval('S.tab'), 10);
  const viewText = h.doc.getElementById('view').textContent;
  assert.match(viewText, /ارجاع‌ها/);
  assert.match(viewText, /انجام‌شده/);
  assert.match(viewText, /تست API/);
  assert.match(viewText, /مستندات/);
  assert.match(viewText, /بعدازظهر بهتر است/);

  // 1-click apply reschedule (remains directly on card for instant action)
  const applyBtn = h.doc.querySelector('[data-act="outboxApplyReschedule"][data-id="out-1"]');
  assert.ok(applyBtn, '1-click apply reschedule button should render');
  applyBtn.click();
  await new Promise(r => setTimeout(r, 20));

  const patch = h.requests.find(c => c.url.includes('/team/delegations/out-1') && c.method === 'PATCH');
  assert.ok(patch);
  assert.equal(patch.body.date, '2026-12-20');
  assert.equal(patch.body.time, '16:00');
  assert.equal(patch.body.clearReschedule, true);

  // Open detail bottom sheet for out-2 -> in-app delete confirmation (never confirm())
  h.doc.querySelector('[data-act="outboxDetail"][data-id="out-2"]').click();
  const pick = h.doc.getElementById('pick');
  assert.equal(pick.classList.contains('show'), true);
  assert.equal(pick.classList.contains('outbox-sheet-mode'), true);
  const delBtn = pick.querySelector('#obs-del');
  assert.ok(delBtn);
  delBtn.click();
  assert.equal(pick.classList.contains('show'), true);
  assert.equal(pick.classList.contains('outbox-sheet-mode'), false, 'confirm modal must reset bottom sheet mode');
  const confirmDel = pick.querySelector('#outbox-delete-confirm');
  assert.ok(confirmDel);
  confirmDel.click();
  await new Promise(r => setTimeout(r, 20));

  const delReq = h.requests.find(c => c.url.includes('/team/delegations/out-2') && c.method === 'DELETE');
  assert.ok(delReq);
  assert.equal(h.eval('TEAM.outbox.some(d => d.id === "out-2")'), false);
});

test('teamManageView handles registration, recovery tab, team create/join, copy link, and ?invite= flow', async () => {
  // 1. Logged out + ?invite=JOIN99 -> registers and auto-joins JOIN99
  const hOut = createUiHarness({
    locationSearch: '?invite=JOIN99',
    fetchImpl: async (url, opts = {}, body = null) => {
      if (url.endsWith('/team/auth') && opts.method === 'POST') {
        return {
          ok: true,
          status: 201,
          async json() {
            return {
              user: { id: 'u9', displayName: body.displayName || 'کاربر' },
              token: 'tok-new',
              recoveryCode: 'NEW-REC-99',
            };
          },
        };
      }
      if (url.endsWith('/team/join') && opts.method === 'POST') {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              team: { id: 't99', name: 'محصول', inviteCode: body.inviteCode, members: [{ userId: 'u9', displayName: 'مریم' }] },
            };
          },
        };
      }
      if (url.endsWith('/team/me')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return { user: { id: 'u9', displayName: 'مریم' }, teams: [], teammates: [] };
          },
        };
      }
      if (url.endsWith('/team/delegations')) {
        return { ok: true, status: 200, async json() { return { inbox: [], outbox: [] }; } };
      }
      return null;
    },
  });
  assert.equal(hOut.eval('S.tab'), 11);
  assert.equal(hOut.eval('S.pendingInvite'), 'JOIN99');
  assert.match(hOut.doc.getElementById('view').innerHTML, /ساخت حساب/);
  assert.ok(hOut.doc.getElementById('team-auth-name'));

  // Switch to recovery tab and verify recovery input exists, then switch back
  hOut.doc.querySelector('[data-act="teamAuthMode"][data-v="recover"]').click();
  assert.ok(hOut.doc.getElementById('team-auth-recovery'));
  hOut.doc.querySelector('[data-act="teamAuthMode"][data-v="register"]').click();

  hOut.doc.getElementById('team-auth-name').value = 'مریم';
  hOut.doc.getElementById('team-auth-submit').click();
  await new Promise(r => setTimeout(r, 30));

  assert.equal(hOut.eval('TEAM.token'), 'tok-new');
  assert.ok(hOut.requests.some(r => r.url.endsWith('/team/join') && r.body.inviteCode === 'JOIN99'));
  assert.equal(hOut.eval('S.tab'), 0);
  assert.ok(hOut.doc.querySelector('.onboarding-guide'));
  assert.ok(hOut.doc.querySelector('[data-act="onboardingAddTask"]'));
  hOut.doc.querySelector('[data-act="onboardingAddTask"]').click();
  assert.equal(hOut.doc.getElementById('ov').classList.contains('show'), true);
  assert.equal(hOut.eval('S.onboardingGuide'), null);

  // 2. Logged in + ?invite=JOIN99
  const clipboardWrites = [];
  const hIn = createUiHarness({
    locationSearch: '?invite=JOIN99',
    clipboardWrites,
    initialTeam: {
      user: { id: 'u1', displayName: 'سارا' },
      token: 'tok-1',
      recoveryCode: 'RECOVER-XYZ',
      teams: [{
        id: 't1',
        name: 'فنی',
        inviteCode: 'TECH42',
        members: [
          { userId: 'u1', displayName: 'سارا' },
          { userId: 'u2', displayName: 'کریمی' },
        ],
      }],
      teammates: [{ userId: 'u2', displayName: 'کریمی', teamId: 't1', teamName: 'فنی' }],
      inbox: [],
      outbox: [],
    },
  });
  assert.equal(hIn.eval('S.tab'), 11);
  const view = hIn.doc.getElementById('view');
  assert.match(view.textContent, /سارا/);
  assert.match(view.textContent, /RECOVER-XYZ/);
  assert.match(view.textContent, /فنی/);
  assert.match(view.textContent, /TECH42/);
  assert.match(view.textContent, /کریمی/);
  const joinInput = hIn.doc.getElementById('team-join-code');
  assert.ok(joinInput);
  assert.equal(joinInput.value, 'JOIN99');
  assert.ok(hIn.doc.getElementById('team-create-name'));

  // Copy invite link writes ?invite=TECH42
  hIn.doc.querySelector('[data-act="copyInviteLink"][data-copy="TECH42"]').click();
  assert.equal(clipboardWrites.at(-1), 'https://karnama.example/index.html?invite=TECH42');

  // Side menu link works too
  const menuTeams = hIn.doc.getElementById('menu-teams');
  assert.ok(menuTeams);
  hIn.eval('S.tab = 0; render();');
  menuTeams.click();
  assert.equal(hIn.eval('S.tab'), 11);
});

test('advisorHome picks delegated inbox task, answers چرا؟, guards priority commands, and shows attribution + جزئیات', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u2', displayName: 'سارا' },
      token: 'tok-1',
      recoveryCode: 'KRN-1111-2222',
      teams: [{ id: 't1', name: 'فنی', inviteCode: 'INV1', members: [] }],
      teammates: [{ userId: 'u1', displayName: 'عباسی', teamId: 't1', teamName: 'فنی' }],
      inbox: [{
        id: '77',
        teamId: 't1',
        teamName: 'فنی',
        fromUserId: 'u1',
        fromName: 'عباسی',
        toUserId: 'u2',
        toName: 'سارا',
        title: 'گزارش فوری تیمی',
        note: 'با جزئیات کامل',
        date: today,
        time: null,
        slot: 1,
        priority: 1,
        status: 'pending',
      }],
      outbox: [],
    },
  });

  const replies = [];
  h.context.advisorSay = (role, msg) => replies.push({ role, msg });
  h.eval("S.tasks = []; S.space = 'work'; S.tab = 0; render();");

  // 1. advisorHome selects delegated task and shows sender attribution and جزئیات button (no الان نمی‌تونم)
  const viewHtml = h.doc.getElementById('view').innerHTML;
  assert.match(viewHtml, /گزارش فوری تیمی/);
  assert.match(viewHtml, /از طرف عباسی/);
  assert.match(viewHtml, /<button data-act="edit" data-id="del-77">جزئیات<\/button>/);
  assert.doesNotMatch(viewHtml, /الان نمی‌تونم/);

  // 1b. Regular untimed task in پیشنهاد الآن shows ویرایش button opening #ov
  h.eval(`
    TEAM.inbox = [];
    S.tasks = [{ id: 501, title: 'تماس با مشتری', note: 'تماس با مشتری', c: 0, p: 0, s: 1, date: '${today}', time: null, done: false, rep: null, meta: { domain: 'work' } }];
    save(); render();
  `);
  const untimedHtml = h.doc.getElementById('view').innerHTML;
  assert.match(untimedHtml, /پیشنهاد الآن/);
  assert.match(untimedHtml, /<button data-act="edit" data-id="501">ویرایش<\/button>/);
  assert.doesNotMatch(untimedHtml, /الان نمی‌تونم/);
  h.doc.querySelector('.advisor-proposal [data-act="edit"][data-id="501"]').click();
  assert.equal(h.doc.getElementById('ov').classList.contains('show'), true);
  h.eval('closeSheet();');

  // 1c. Restore delegated task for remaining priority checks
  h.eval(`
    S.tasks = [];
    TEAM.inbox = [{
      id: '77', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'عباسی',
      toUserId: 'u2', toName: 'سارا', title: 'گزارش فوری تیمی', note: 'با جزئیات کامل',
      date: '${today}', time: null, slot: 1, priority: 1, status: 'pending'
    }];
    render();
  `);

  // 2. advisorWaitingCard shows از طرف ... and جزئیات button for upcoming delegated task
  const waitingHtml = h.eval(`advisorWaitingCard('${today}', 540, Object.assign({}, byId('del-77'), { time: '16:00' }))`);
  assert.match(waitingHtml, /از طرف عباسی/);
  assert.match(waitingHtml, /<button data-act="edit" data-id="del-77">جزئیات<\/button>/);

  // 3. Asking 'چرا؟' explains why the delegated task was suggested
  h.eval("handleAdvisorMessage('چرا؟');");
  assert.match(replies.at(-1).msg, /دلیل پیشنهادم/);

  // 4. Priority commands do not mutate delegated task or falsely claim priority was raised
  h.eval("handleAdvisorMessage('این کار مهم‌تره');");
  assert.equal(replies.at(-1).msg, 'این کار از طرف هم‌تیمی ثبت شده و اولویتش قابل تغییر نیست.');
  assert.equal(h.eval('TEAM.inbox[0].priority'), 1);
  assert.equal(h.eval('S.tasks.length'), 0);

  h.eval("handleAdvisorMessage('این کار مهم نیست');");
  assert.equal(replies.at(-1).msg, 'این کار از طرف هم‌تیمی ثبت شده و اولویتش قابل تغییر نیست.');
  assert.equal(h.eval('TEAM.inbox[0].priority'), 1);

  h.eval("S.advisorPending = { kind: 'priority-target' }; handleAdvisorMessage('گزارش فوری تیمی');");
  assert.equal(replies.at(-1).msg, 'این کار از طرف هم‌تیمی ثبت شده و اولویتش قابل تغییر نیست.');

  // 5. Recovery code placeholder uses KRN-ABCD-1234 format
  h.eval("TEAM.token = null; S.tab = 11; S.teamAuthMode = 'recover'; render();");
  const recoveryInput = h.doc.getElementById('team-auth-recovery');
  assert.ok(recoveryInput);
  assert.equal(recoveryInput.getAttribute('placeholder'), 'مثلاً KRN-ABCD-1234');
});

test('delegatedReschedulePicker allows clearing pre-filled time/note and todayView hides همه‌به‌امروز when all overdue are delegated', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u2', displayName: 'سارا' },
      token: 'tok-1',
      recoveryCode: 'KRN-1111-2222',
      teams: [{ id: 't1', name: 'فنی', inviteCode: 'INV1', members: [] }],
      teammates: [],
      inbox: [{
        id: '88',
        teamId: 't1',
        teamName: 'فنی',
        fromUserId: 'u1',
        fromName: 'عباسی',
        toUserId: 'u2',
        toName: 'سارا',
        title: 'مرور کد',
        note: '',
        date: yesterday,
        time: '15:00',
        slot: 1,
        priority: 2,
        status: 'pending',
        rescheduleDate: today,
        rescheduleTime: '15:00',
        rescheduleNote: 'یادداشت قبلی',
      }],
      outbox: [],
    },
    fetchImpl: async (url, opts = {}, body = null) => {
      if (url.includes('/team/delegations/88') && opts.method === 'PATCH') {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              delegation: {
                id: '88',
                teamId: 't1',
                teamName: 'فنی',
                fromUserId: 'u1',
                fromName: 'عباسی',
                toUserId: 'u2',
                toName: 'سارا',
                title: 'مرور کد',
                note: '',
                date: yesterday,
                time: '15:00',
                slot: 1,
                priority: 2,
                status: 'pending',
                rescheduleDate: body.rescheduleDate,
                rescheduleTime: body.rescheduleTime,
                rescheduleNote: body.rescheduleNote,
                rescheduleAt: '2026-12-12T12:00:00Z',
              },
            };
          },
        };
      }
      return null;
    },
  });

  // Only delegated overdue -> no .ov-all button
  h.eval('S.tasks = [];');
  const onlyDelOverdue = h.eval(`todayView(tasksInSpace().filter(t=>!t.rep&&!t.done&&t.date<'${today}'), [], 0, '${today}')`);
  assert.doesNotMatch(onlyDelOverdue, /class="ov-all"/);
  assert.doesNotMatch(onlyDelOverdue, /همه به امروز/);

  // Mixed own + delegated overdue -> .ov-all is shown
  const mixedOverdue = h.eval(`todayView([byId('del-88'), { id: 9, title: 'کار خودم', c: 4, p: 1, s: 1, date: '${yesterday}', done: false }], [], 0, '${today}')`);
  assert.match(mixedOverdue, /class="ov-all"/);

  // Clearing pre-filled time and note before day switch & submit sends null and ''
  h.eval("delegatedReschedulePicker(byId('del-88'));");
  const pick = h.doc.getElementById('pick');
  const timeInput = pick.querySelector('#reschedule-time');
  const noteInput = pick.querySelector('#reschedule-note');
  assert.equal(timeInput.value, '15:00');
  assert.equal(noteInput.value, 'یادداشت قبلی');
  timeInput.value = '';
  noteInput.value = '';
  const todayBtn = pick.querySelector(`[data-res-day="${today}"]`);
  assert.ok(todayBtn);
  todayBtn.click();

  assert.equal(pick.querySelector('#reschedule-time').value, '');
  assert.equal(pick.querySelector('#reschedule-note').value, '');
  pick.querySelector('#reschedule-submit').click();
  await new Promise(r => setTimeout(r, 20));

  const patch = h.requests.find(r => r.url.includes('/team/delegations/88') && r.method === 'PATCH');
  assert.ok(patch);
  assert.equal(patch.body.rescheduleTime, null);
  assert.equal(patch.body.rescheduleNote, '');
});

test('openOutboxEditPicker edits date/time, calls updateDelegation, and updates outbox', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const nextDate = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10);
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'مدیر' },
      token: 'tok-1',
      recoveryCode: 'KRN-1111-2222',
      teams: [{ id: 't1', name: 'فنی', inviteCode: 'INV1', members: [] }],
      teammates: [],
      inbox: [],
      outbox: [{
        id: 'out-edit-1',
        teamId: 't1',
        teamName: 'فنی',
        fromUserId: 'u1',
        fromName: 'مدیر',
        toUserId: 'u2',
        toName: 'کریمی',
        title: 'بازبینی سرور',
        date: today,
        time: '10:00',
        slot: 0,
        priority: 1,
        status: 'pending',
      }],
    },
    fetchImpl: async (url, opts = {}, body = null) => {
      if (url.includes('/team/delegations/out-edit-1') && opts.method === 'PATCH') {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              delegation: {
                id: 'out-edit-1',
                teamId: 't1',
                teamName: 'فنی',
                fromUserId: 'u1',
                fromName: 'مدیر',
                toUserId: 'u2',
                toName: 'کریمی',
                title: body.title,
                date: body.date,
                time: body.time,
                slot: body.slot,
                priority: body.priority,
                status: 'pending',
              },
            };
          },
        };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 10));
  await new Promise(r => setTimeout(r, 10));
  h.eval('S.tab = 10; render();');
  h.doc.querySelector('[data-act="outboxDetail"][data-id="out-edit-1"]').click();
  const editBtn = h.doc.getElementById('pick').querySelector('#obs-edit');
  assert.ok(editBtn);
  editBtn.click();

  const ov = h.doc.getElementById('ov');
  assert.equal(ov.classList.contains('show'), true);
  assert.equal(h.doc.getElementById('sh-title').textContent, 'ویرایش ارجاع');
  assert.equal(h.doc.getElementById('draft').value, 'بازبینی سرور');
  h.eval(`S.pv.date = ${JSON.stringify(nextDate)}; updatePv();`);
  h.doc.getElementById('task-hour').value = '18';
  h.doc.getElementById('task-hour').dispatchEvent('change');
  h.doc.getElementById('task-minute').value = '30';
  h.doc.getElementById('task-minute').dispatchEvent('change');
  h.doc.getElementById('task-note').value = 'بررسی لاگ‌ها';
  h.doc.getElementById('task-note').dispatchEvent('input');
  h.doc.getElementById('submit').click();
  await new Promise(r => setTimeout(r, 20));

  const patch = h.requests.find(r => r.url.includes('/team/delegations/out-edit-1') && r.method === 'PATCH');
  assert.ok(patch);
  assert.equal(patch.body.date, nextDate);
  assert.equal(patch.body.time, '18:30');
  assert.equal(patch.body.slot, 2);
  assert.equal(patch.body.note, 'بررسی لاگ‌ها');
  assert.equal(h.eval('TEAM.outbox[0].date'), nextDate);
  assert.equal(h.eval('TEAM.outbox[0].time'), '18:30');
  assert.equal(ov.classList.contains('show'), false);
});

test('?invite= welcome onboarding card previews team name, handles invalid invite, and supports 1-click join when logged in', async () => {
  // 1. Logged out + valid invite preview
  const hNew = createUiHarness({
    locationSearch: '?invite=INV-123',
    fetchImpl: async url => {
      if (url.endsWith('/team/invite/INV-123')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return { inviteCode: 'INV-123', teamName: 'هوش مصنوعی', memberCount: 4 };
          },
        };
      }
      return null;
    },
  });
  await new Promise(r => setTimeout(r, 20));
  const previewReq = hNew.requests.find(r => r.url.endsWith('/team/invite/INV-123'));
  assert.ok(previewReq, 'should fetch invite preview');
  const html = hNew.doc.getElementById('view').innerHTML;
  assert.match(html, /دعوت به تیم «هوش مصنوعی»/);
  assert.match(html, /۴/);
  assert.match(html, /برای پیوستن به این تیم، فقط اسمت را بنویس و دکمه را بزن/);
  assert.ok(hNew.doc.getElementById('team-auth-name'));
  assert.equal(hNew.doc.getElementById('team-auth-submit').textContent.trim(), 'ورود و پیوستن به تیم');
  const recoverBtn = hNew.doc.querySelector('[data-act="teamAuthMode"][data-v="recover"]');
  assert.ok(recoverBtn);
  assert.match(recoverBtn.textContent, /کد بازیابی/);

  // 2. Logged out + invalid invite code (404)
  const hBad = createUiHarness({
    locationSearch: '?invite=DEAD99',
    fetchImpl: async url => {
      if (url.endsWith('/team/invite/DEAD99')) {
        return { ok: false, status: 404, async json() { return { error: 'invalid_invite_code' }; } };
      }
      return null;
    },
  });
  await new Promise(r => setTimeout(r, 20));
  const badHtml = hBad.doc.getElementById('view').innerHTML;
  assert.match(badHtml, /معتبر نیست|منقضی/);
  assert.ok(hBad.doc.getElementById('team-invite-retry-code'));
  assert.ok(hBad.doc.querySelector('[data-act="dismissPendingInvite"]'));

  // 3. Logged in + not yet a member -> 1-click join card
  const hLogged = createUiHarness({
    locationSearch: '?invite=INV-123',
    initialTeam: {
      user: { id: 'u1', displayName: 'سارا' },
      token: 'tok-1',
      recoveryCode: 'KRN-1111-2222',
      teams: [{ id: 't1', name: 'فنی', inviteCode: 'TECH42', members: [] }],
      teammates: [],
      inbox: [],
      outbox: [],
    },
    fetchImpl: async (url, opts = {}, body = null) => {
      if (url.endsWith('/team/invite/INV-123')) {
        return { ok: true, status: 200, async json() { return { inviteCode: 'INV-123', teamName: 'هوش مصنوعی', memberCount: 4 }; } };
      }
      if (url.endsWith('/team/join') && opts.method === 'POST') {
        return { ok: true, status: 200, async json() { return { team: { id: 't2', name: 'هوش مصنوعی', inviteCode: body.inviteCode, members: [] } }; } };
      }
      return null;
    },
  });
  await new Promise(r => setTimeout(r, 20));
  const loggedHtml = hLogged.doc.getElementById('view').innerHTML;
  assert.match(loggedHtml, /دعوت به پیوستن به تیم «هوش مصنوعی»/);
  const joinBtn = hLogged.doc.querySelector('[data-act="joinPendingInvite"]');
  assert.ok(joinBtn);
  assert.match(joinBtn.textContent, /عضویت در تیم/);
  joinBtn.click();
  await new Promise(r => setTimeout(r, 20));
  assert.ok(hLogged.requests.some(r => r.url.endsWith('/team/join') && r.body.inviteCode === 'INV-123'));
  assert.equal(hLogged.eval('S.pendingInvite'), '');

  // 4. Logged in + already a member -> info banner, no joinPendingInvite button
  const hMember = createUiHarness({
    locationSearch: '?invite=TECH42',
    initialTeam: {
      user: { id: 'u1', displayName: 'سارا' },
      token: 'tok-1',
      recoveryCode: 'KRN-1111-2222',
      teams: [{ id: 't1', name: 'فنی', inviteCode: 'TECH42', members: [] }],
      teammates: [],
      inbox: [],
      outbox: [],
    },
    fetchImpl: async url => {
      if (url.endsWith('/team/invite/TECH42')) {
        return { ok: true, status: 200, async json() { return { inviteCode: 'TECH42', teamName: 'فنی', memberCount: 2 }; } };
      }
      return null;
    },
  });
  await new Promise(r => setTimeout(r, 20));
  assert.equal(hMember.doc.querySelector('[data-act="joinPendingInvite"]'), null);
  assert.match(hMember.doc.getElementById('view').innerHTML, /هم‌اکنون عضو تیم «فنی» هستی/);
});

test('auto-sync triggers on #menu-teams, #menu-outbox, openSheet, and 15s polling when visible on tabs 10/11', async () => {
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'سارا' },
      token: 'tok-1',
      recoveryCode: 'KRN-1111-2222',
      teams: [],
      teammates: [],
      inbox: [],
      outbox: [],
      lastSync: new Date(Date.now() - 10_000).toISOString(),
    },
  });
  const countSyncs = () => h.requests.filter(r => r.url.endsWith('/team/me')).length;

  // Ignore initial startup microtask sync by marking lastSync stale again after draining
  await new Promise(r => setTimeout(r, 20));
  const base = countSyncs();

  // Fresh lastSync -> #menu-tasks respects 5s throttle, while #menu-teams forces fresh sync immediately
  h.eval(`TEAM.lastSync = '${new Date().toISOString()}';`);
  h.doc.getElementById('menu-tasks').click();
  await new Promise(r => setTimeout(r, 10));
  assert.equal(countSyncs(), base);

  h.doc.getElementById('menu-teams').click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(countSyncs(), base + 1);
  const nextBase = base + 1;

  // bottom nav outbox forces fresh sync immediately
  h.doc.querySelector('nav button[data-tab="10"]').click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(countSyncs(), nextBase + 1);

  // Stale lastSync -> #menu-tasks & #menu-advisor & #menu-categories fetch
  h.eval(`TEAM.lastSync = '${new Date(Date.now() - 10_000).toISOString()}';`);
  h.doc.getElementById('menu-tasks').click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(countSyncs(), nextBase + 2);

  // Stale lastSync -> openSheet() triggers non-blocking sync while remaining synchronous
  h.eval(`TEAM.lastSync = '${new Date(Date.now() - 10_000).toISOString()}'; openSheet();`);
  assert.equal(h.doc.getElementById('ov').classList.contains('show'), true);
  await new Promise(r => setTimeout(r, 20));
  assert.equal(countSyncs(), nextBase + 3);

  // 15-second interval polls only when visible on tick 1 for tab 10/11 (and 30s on other tabs)
  const poll = h.intervals.find(i => i.ms === 15000);
  assert.ok(poll, 'should register 15s team polling interval');
  h.eval('S.tab = 0;');
  h.doc.hidden = false;
  poll.fn();
  await new Promise(r => setTimeout(r, 15));
  assert.equal(countSyncs(), nextBase + 3);

  h.eval('S.tab = 10;');
  h.doc.hidden = true;
  poll.fn();
  await new Promise(r => setTimeout(r, 15));
  assert.equal(countSyncs(), nextBase + 3);

  h.doc.hidden = false;
  poll.fn();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(countSyncs(), nextBase + 4);

  h.eval('S.tab = 11;');
  poll.fn();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(countSyncs(), nextBase + 5);

  // 15s polling skips syncTeamData while user is focused in an INPUT/TEXTAREA/SELECT inside #view
  h.eval('render();');
  const teamInput = h.doc.getElementById('team-create-name');
  assert.ok(teamInput, 'team-create-name input should exist inside #view on tab 11');
  teamInput.focus();
  poll.fn();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(countSyncs(), nextBase + 5);

  teamInput.blur();
  poll.fn();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(countSyncs(), nextBase + 6);
});

test('capture sheet picks کل تیم, toggles خودم هم هستم, attaches team project, and submits broadcast + personal team project', async () => {
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u0', displayName: 'مدیر' },
      token: 'tok-1',
      recoveryCode: 'REC1',
      teams: [
        {
          id: 't1', name: 'AI', inviteCode: 'AI1',
          members: [
            { userId: 'u0', displayName: 'مدیر', isLead: true },
            { userId: 'u1', displayName: 'عباسی', isLead: false },
            { userId: 'u2', displayName: 'کریمی', isLead: false },
          ],
        },
      ],
      teammates: [
        { userId: 'u1', displayName: 'عباسی', teamId: 't1', teamName: 'AI' },
        { userId: 'u2', displayName: 'کریمی', teamId: 't1', teamName: 'AI' },
      ],
      teamProjects: [
        { id: 'tp1', teamId: 't1', teamName: 'AI', name: 'مدل پایه', color: '#b8d5fa' },
      ],
      inbox: [],
      outbox: [],
    },
    fetchImpl: async (url, opts = {}, body = null) => {
      if (url.endsWith('/team/delegations') && opts.method === 'POST') {
        const delegations = [
          { id: 'd-b1', batchId: 'batch-99', teamId: body.teamId, teamName: 'AI', fromUserId: 'u0', fromName: 'مدیر', toUserId: 'u1', toName: 'عباسی', projectId: body.projectId || null, projectName: body.projectId ? 'مدل پایه' : null, projectColor: body.projectId ? '#b8d5fa' : null, title: body.title, note: body.note, date: body.date, time: body.time, slot: body.slot, priority: body.priority, status: 'pending' },
          { id: 'd-b2', batchId: 'batch-99', teamId: body.teamId, teamName: 'AI', fromUserId: 'u0', fromName: 'مدیر', toUserId: 'u2', toName: 'کریمی', projectId: body.projectId || null, projectName: body.projectId ? 'مدل پایه' : null, projectColor: body.projectId ? '#b8d5fa' : null, title: body.title, note: body.note, date: body.date, time: body.time, slot: body.slot, priority: body.priority, status: 'pending' },
        ];
        return { ok: true, status: 201, async json() { return { batchId: 'batch-99', delegations, delegation: delegations[0] }; } };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 10));
  h.eval('S.tasks = []; openSheet();');
  const draft = h.doc.getElementById('draft');
  draft.value = 'جلسه اسکرام فردا ساعت 10';
  draft.dispatchEvent('input');

  // Open assignee picker and pick کل تیم AI
  h.doc.querySelector('[data-f="assignee"]').click();
  const teamBtn = h.doc.querySelector('#pick [data-assignee-team-idx="0"]');
  assert.ok(teamBtn, 'team broadcast option should appear in assignee picker');
  assert.match(teamBtn.textContent, /کل تیم AI/);
  teamBtn.click();

  assert.equal(h.eval('S.sheetAssigneeTeam?.id'), 't1');
  assert.match(h.doc.querySelector('[data-f="assignee"]').textContent, /کل تیم AI/);

  // Toggle خودم هم هستم
  const selfToggle = h.doc.querySelector('[data-f="includeSelf"]');
  assert.ok(selfToggle, 'خودم هم هستم toggle should appear when whole team selected');
  assert.equal(h.eval('S.sheetIncludeSelf'), false);
  selfToggle.click();
  assert.equal(h.eval('S.sheetIncludeSelf'), true);

  // Attach team project
  const projBtn = h.doc.querySelector('[data-f="project"]');
  assert.ok(projBtn, 'team project chip should appear for team with projects');
  projBtn.click();
  const tpChoice = h.doc.querySelector('#pick [data-team-project-id="tp1"]');
  assert.ok(tpChoice, 'team project option should appear in picker');
  tpChoice.click();
  assert.match(h.doc.querySelector('[data-f="project"]').textContent, /مدل پایه/);

  h.doc.getElementById('submit').click();
  await new Promise(r => setTimeout(r, 20));

  const post = h.requests.find(r => r.url.endsWith('/team/delegations') && r.method === 'POST');
  assert.ok(post, 'POST /team/delegations should be called');
  assert.equal(post.body.toTeam, true);
  assert.equal(post.body.teamId, 't1');
  assert.equal(post.body.projectId, 'tp1');
  assert.equal(h.eval('S.tasks.length'), 1, 'includeSelf adds local task');
  assert.equal(h.eval('S.tasks[0].meta.teamProject.id'), 'tp1');
  assert.equal(h.eval('S.tasks[0].meta.project'), undefined);
  assert.equal(h.doc.getElementById('ov').classList.contains('show'), false);

  // Auto-detect با تیم AI sets includeSelf=true automatically
  h.eval('openSheet();');
  draft.value = 'مرور اسپرینت با تیم AI فردا';
  draft.dispatchEvent('input');
  assert.equal(h.eval('S.sheetAssigneeTeam?.id'), 't1');
  assert.equal(h.eval('S.sheetIncludeSelf'), true);

  // Personal task can select team project via #project-picker
  h.eval('openSheet();');
  draft.value = 'تحقیق شخصی فردا';
  draft.dispatchEvent('input');
  h.doc.querySelector('[data-f="assignee"]').click();
  h.doc.querySelector('#pick #assignee-self').click();
  h.doc.querySelector('[data-f="project"]').click();
  const teamFieldset = h.doc.querySelector('#project-team-options');
  assert.ok(teamFieldset, '#project-team-options should render when TEAM.teamProjects is non-empty');
  const radio = teamFieldset.querySelector('input[value="team:tp1"]');
  assert.ok(radio);
  h.doc.querySelector('#project-picker input[value="none"]').checked = false;
  radio.checked = true;
  teamFieldset.dispatchEvent('change');
  h.doc.querySelector('#project-picker form').dispatchEvent('submit');
  assert.equal(h.eval('S.sheetTeamProject?.id'), 'tp1');
  h.doc.getElementById('submit').click();
  assert.equal(h.eval('S.tasks.length'), 2);
  assert.equal(h.eval('S.tasks[1].meta.teamProject.id'), 'tp1');
  assert.equal(h.eval('S.tasks[1].meta.project'), undefined);
});

test('outboxView groups batchId into one team card with per-member status, reschedule, batch edit, and batch delete', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const nextDate = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u0', displayName: 'مدیر' },
      token: 'tok-1',
      recoveryCode: 'REC1',
      teams: [{ id: 't1', name: 'AI', inviteCode: 'AI1', members: [] }],
      teammates: [],
      teamProjects: [{ id: 'tp1', teamId: 't1', teamName: 'AI', name: 'مدل پایه', color: '#b8d5fa' }],
      inbox: [],
      outbox: [
        { id: 'b1-1', batchId: 'batch-1', teamId: 't1', teamName: 'AI', projectId: 'tp1', projectName: 'مدل پایه', projectColor: '#b8d5fa', fromUserId: 'u0', toUserId: 'u1', toName: 'عباسی', title: 'جلسه اسکرام', date: today, time: '10:00', slot: 0, priority: 1, status: 'done' },
        { id: 'b1-2', batchId: 'batch-1', teamId: 't1', teamName: 'AI', projectId: 'tp1', projectName: 'مدل پایه', projectColor: '#b8d5fa', fromUserId: 'u0', toUserId: 'u2', toName: 'کریمی', title: 'جلسه اسکرام', date: today, time: '10:00', slot: 0, priority: 1, status: 'pending', rescheduleDate: nextDate, rescheduleTime: '12:00', rescheduleNote: 'تداخل دارم', rescheduleAt: '2026-12-13T08:00:00Z' },
        { id: 'b1-3', batchId: 'batch-1', teamId: 't1', teamName: 'AI', projectId: 'tp1', projectName: 'مدل پایه', projectColor: '#b8d5fa', fromUserId: 'u0', toUserId: 'u3', toName: 'رضایی', title: 'جلسه اسکرام', date: today, time: '10:00', slot: 0, priority: 1, status: 'pending' },
      ],
    },
    fetchImpl: async (url, opts = {}, body = null) => {
      if (url.includes('/team/delegations/batch/batch-1') && opts.method === 'PATCH') {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              batchId: 'batch-1',
              delegations: [
                { id: 'b1-1', batchId: 'batch-1', teamId: 't1', teamName: 'AI', toUserId: 'u1', toName: 'عباسی', title: body.title, date: body.date, time: body.time, slot: body.slot ?? 1, priority: body.priority ?? 1, status: 'done' },
                { id: 'b1-2', batchId: 'batch-1', teamId: 't1', teamName: 'AI', toUserId: 'u2', toName: 'کریمی', title: body.title, date: body.date, time: body.time, slot: body.slot ?? 1, priority: body.priority ?? 1, status: 'pending' },
                { id: 'b1-3', batchId: 'batch-1', teamId: 't1', teamName: 'AI', toUserId: 'u3', toName: 'رضایی', title: body.title, date: body.date, time: body.time, slot: body.slot ?? 1, priority: body.priority ?? 1, status: 'pending' },
              ],
            };
          },
        };
      }
      if (url.includes('/team/delegations/batch/batch-1') && opts.method === 'DELETE') {
        return { ok: true, status: 200, async json() { return { ok: true, deleted: 3 }; } };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 10));
  h.eval('S.tab = 10; render();');
  const cards = h.doc.querySelectorAll('.outbox-batch-card');
  assert.equal(cards.length, 1, '3-member batch must render as one grouped card');
  const text = cards[0].textContent;
  assert.match(text, /تیم AI · /);
  assert.doesNotMatch(text, /انجام\s*$/);
  assert.match(text, /عباسی\s*✓/);
  assert.match(text, /کریمی\s*[·●!]/);
  assert.match(text, /رضایی\s*[·●!]/);
  assert.match(text, /تداخل دارم/);
  assert.ok(cards[0].querySelector('[data-act="outboxApplyReschedule"][data-id="b1-2"]'));

  // Open batch detail sheet -> Batch edit via capture sheet (#ov)
  cards[0].querySelector('[data-act="outboxBatchDetail"][data-id="batch-1"]').click();
  const pick = h.doc.getElementById('pick');
  assert.equal(pick.classList.contains('show'), true);
  pick.querySelector('#obs-batch-edit').click();
  const ov = h.doc.getElementById('ov');
  assert.equal(ov.classList.contains('show'), true);
  assert.equal(h.doc.getElementById('sh-title').textContent, 'ویرایش ارجاع گروهی');
  h.doc.getElementById('draft').value = 'جلسه اسکرام جدید';
  h.doc.getElementById('draft').dispatchEvent('input');
  h.doc.getElementById('submit').click();
  await new Promise(r => setTimeout(r, 20));
  assert.ok(h.requests.some(r => r.url.includes('/team/delegations/batch/batch-1') && r.method === 'PATCH' && r.body.title === 'جلسه اسکرام جدید'));
  assert.equal(h.eval('TEAM.outbox[0].title'), 'جلسه اسکرام جدید');
  assert.equal(ov.classList.contains('show'), false);

  // Open batch detail sheet -> Batch delete
  h.doc.querySelector('[data-act="outboxBatchDetail"][data-id="batch-1"]').click();
  pick.querySelector('#obs-batch-del').click();
  assert.equal(pick.classList.contains('show'), true);
  pick.querySelector('#outbox-delete-confirm').click();
  await new Promise(r => setTimeout(r, 20));
  assert.ok(h.requests.some(r => r.url.includes('/team/delegations/batch/batch-1') && r.method === 'DELETE'));
  assert.equal(h.eval('TEAM.outbox.length'), 0);
});

test('teamManageView shows سرتیم toggle for creator and project create/delete for leads only', async () => {
  // Creator who is also lead
  const hLead = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'مدیر' },
      token: 'tok-1',
      recoveryCode: 'REC1',
      teams: [{
        id: 't1',
        name: 'AI',
        createdBy: 'u1',
        inviteCode: 'AI1',
        members: [
          { userId: 'u1', displayName: 'مدیر', isLead: true },
          { userId: 'u2', displayName: 'عباسی', isLead: false },
        ],
      }],
      teammates: [{ userId: 'u2', displayName: 'عباسی', teamId: 't1', teamName: 'AI' }],
      teamProjects: [{ id: 'tp1', teamId: 't1', teamName: 'AI', name: 'مدل ۱', color: '#b8d5fa' }],
      inbox: [],
      outbox: [],
    },
    fetchImpl: async (url, opts = {}, body = null) => {
      if (url.endsWith('/team/teams/t1/members/u2') && opts.method === 'PATCH') {
        return { ok: true, status: 200, async json() { return { member: { teamId: 't1', userId: 'u2', isLead: body.isLead } }; } };
      }
      if (url.endsWith('/team/teams/t1/projects') && opts.method === 'POST') {
        return { ok: true, status: 201, async json() { return { project: { id: 'tp2', teamId: 't1', teamName: 'AI', name: body.name, color: body.color || '#ffb3ba' } }; } };
      }
      if (url.endsWith('/team/teams/t1/projects/tp1') && opts.method === 'DELETE') {
        return { ok: true, status: 200, async json() { return { ok: true }; } };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 10));
  hLead.eval('S.tab = 11; render();');
  const toggleBtn = hLead.doc.querySelector('[data-act="toggleTeamLead"][data-team="t1"][data-user="u2"]');
  assert.ok(toggleBtn, 'creator should see سرتیم toggle for members');
  toggleBtn.click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(hLead.eval("TEAM.teams[0].members.find(m => m.userId === 'u2').isLead"), true);

  const projInput = hLead.doc.getElementById('team-project-name-t1');
  const projAdd = hLead.doc.querySelector('[data-act="createTeamProject"][data-team="t1"]');
  assert.ok(projInput && projAdd, 'lead should see inline team project creation controls');
  projInput.value = 'مدل ۲';
  projAdd.click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(hLead.eval("TEAM.teamProjects.some(p => p.id === 'tp2')"), true);

  const projDel = hLead.doc.querySelector('[data-act="deleteTeamProject"][data-team="t1"][data-project="tp1"]');
  assert.ok(projDel, 'lead should see delete button on team projects');
  projDel.click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(hLead.eval("TEAM.teamProjects.some(p => p.id === 'tp1')"), false);

  // Non-creator, non-lead member sees projects read-only without toggles or add/delete
  const hMember = createUiHarness({
    initialTeam: {
      user: { id: 'u2', displayName: 'عباسی' },
      token: 'tok-2',
      recoveryCode: 'REC2',
      teams: [{
        id: 't1',
        name: 'AI',
        createdBy: 'u1',
        inviteCode: 'AI1',
        members: [
          { userId: 'u1', displayName: 'مدیر', isLead: true },
          { userId: 'u2', displayName: 'عباسی', isLead: false },
        ],
      }],
      teammates: [{ userId: 'u1', displayName: 'مدیر', teamId: 't1', teamName: 'AI' }],
      teamProjects: [{ id: 'tp1', teamId: 't1', teamName: 'AI', name: 'مدل ۱', color: '#b8d5fa' }],
      inbox: [],
      outbox: [],
    },
  });

  hMember.eval('S.tab = 11; render();');
  const memberView = hMember.doc.getElementById('view');
  assert.match(memberView.textContent, /سرتیم/);
  assert.match(memberView.textContent, /مدل ۱/);
  assert.equal(memberView.querySelector('[data-act="toggleTeamLead"]'), null);
  assert.equal(memberView.querySelector('[data-act="createTeamProject"]'), null);
  assert.equal(memberView.querySelector('[data-act="deleteTeamProject"]'), null);
});

test('projectView groups both personal and delegated tasks under shared team projects', () => {
  const today = new Date().toISOString().slice(0, 10);
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u2', displayName: 'سارا' },
      token: 'tok-1',
      recoveryCode: 'REC1',
      teams: [{ id: 't1', name: 'AI', inviteCode: 'AI1', members: [] }],
      teammates: [],
      teamProjects: [{ id: 'tp1', teamId: 't1', teamName: 'AI', name: 'مدل پایه', color: '#b8d5fa' }],
      inbox: [{
        id: 'del-proj-1',
        teamId: 't1',
        teamName: 'AI',
        projectId: 'tp1',
        projectName: 'مدل پایه',
        projectColor: '#b8d5fa',
        fromUserId: 'u1',
        fromName: 'مدیر',
        toUserId: 'u2',
        toName: 'سارا',
        title: 'ارزیابی مدل ارجاع‌شده',
        date: today,
        slot: 1,
        priority: 1,
        status: 'pending',
      }],
      outbox: [],
    },
  });

  h.eval(`
    S.space = 'work';
    S.tab = 4;
    S.projects = [{ id: 'p-own', name: 'شخصی کاری', parentId: null, color: '#ffb3ba' }];
    S.tasks = [
      { id: 1, title: 'کار شخصی پروژه تیمی', c: 4, p: 1, s: 1, date: '${today}', done: false, meta: { domain: 'work', teamProject: { id: 'tp1', teamId: 't1', teamName: 'AI', name: 'مدل پایه', color: '#b8d5fa' } } },
      { id: 2, title: 'کار پروژه شخصی', c: 4, p: 1, s: 1, date: '${today}', done: false, meta: { domain: 'work', project: 'p-own' } }
    ];
    render();
  `);

  const view = h.doc.getElementById('view');
  assert.match(view.textContent, /پروژه‌های تیمی/);
  const teamGroup = view.querySelector('.team-project-group');
  assert.ok(teamGroup, 'team project group should render');
  assert.match(teamGroup.textContent, /مدل پایه/);
  assert.match(teamGroup.textContent, /AI/);
  assert.match(teamGroup.textContent, /کار شخصی پروژه تیمی/);
  assert.match(teamGroup.textContent, /ارزیابی مدل ارجاع‌شده/);
  assert.doesNotMatch(teamGroup.textContent, /کار پروژه شخصی/);
});

test('capture sheet prioritizes explicit teamMention over bare teammate match, strips bare honorifics, and resets stale state', () => {
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u0', displayName: 'مدیر' },
      token: 'tok-1',
      recoveryCode: 'REC1',
      teams: [
        { id: 't1', name: 'فنی', inviteCode: 'FANI', members: [{ userId: 'u0', displayName: 'مدیر' }, { userId: 'u1', displayName: 'علی' }] },
        { id: 't2', name: 'هوش مصنوعی', inviteCode: 'AI1', members: [{ userId: 'u0', displayName: 'مدیر' }, { userId: 'u2', displayName: 'ابولفضل عباسی' }] },
      ],
      teammates: [
        { userId: 'u1', displayName: 'علی', teamId: 't1', teamName: 'فنی' },
        { userId: 'u2', displayName: 'ابولفضل عباسی', teamId: 't2', teamName: 'هوش مصنوعی' },
      ],
      teamProjects: [
        { id: 'tp1', teamId: 't2', teamName: 'هوش مصنوعی', name: 'مدل پایه', color: '#b8d5fa' },
      ],
      inbox: [],
      outbox: [],
    },
  });

  h.eval(`
    S.space = 'work';
    S.projects = [{ id: 'p-own', name: 'شخصی', parentId: null, color: '#ffb3ba' }];
    openSheet();
  `);
  const draft = h.doc.getElementById('draft');

  // 1. Explicit team mention wins over bare teammate name
  draft.value = 'بررسی گزارش علی برای تیم فنی';
  draft.dispatchEvent('input');
  assert.equal(h.eval('S.sheetAssignee'), null);
  assert.equal(h.eval('S.sheetAssigneeTeam?.id'), 't1');
  assert.match(h.eval('titleFrom(dr.value, TEAM.teammates, TEAM.teams)'), /بررسی گزارش علی/);

  draft.value = 'جلسه با تیم هوش مصنوعی با علی';
  draft.dispatchEvent('input');
  assert.equal(h.eval('S.sheetAssignee'), null);
  assert.equal(h.eval('S.sheetAssigneeTeam?.id'), 't2');
  assert.equal(h.eval('S.sheetIncludeSelf'), true);
  assert.match(h.eval('titleFrom(dr.value, TEAM.teammates, TEAM.teams)'), /جلسه با علی/);

  // 2. Manual includeSelf toggle resets when draft is cleared so retyping 'با تیم هوش مصنوعی' auto-applies includeSelfHint
  h.doc.querySelector('[data-f="includeSelf"]').click();
  assert.equal(h.eval('S.sheetIncludeSelf'), false);
  assert.equal(h.eval('S.sheetIncludeSelfManual'), true);
  draft.value = '';
  draft.dispatchEvent('input');
  assert.equal(h.eval('S.sheetIncludeSelfManual'), false);
  draft.value = 'مرور اسپرینت با تیم هوش مصنوعی';
  draft.dispatchEvent('input');
  assert.equal(h.eval('S.sheetIncludeSelf'), true);

  // 3. Bare honorific preceding teammate name is stripped cleanly
  draft.value = 'آقای ابوالفضل گزارش را ارسال کند';
  draft.dispatchEvent('input');
  assert.equal(h.eval('S.sheetAssignee?.userId'), 'u2');
  const resolvedBareTitle = h.eval('titleFrom(dr.value, TEAM.teammates, TEAM.teams)');
  assert.match(resolvedBareTitle, /گزارش را ارسال کند/);
  assert.doesNotMatch(resolvedBareTitle, /آقای/);

  // 4. Selecting a team or teammate clears personal S.sheetProject/S.sheetProjectManual; switching back to self clears S.sheetTeamProject
  h.eval(`openSheet(); S.sheetProject = 'p-own'; S.sheetProjectManual = true; updatePv();`);
  h.doc.querySelector('[data-f="assignee"]').click();
  h.doc.querySelector('#pick [data-assignee-team-idx="1"]').click();
  assert.equal(h.eval('S.sheetProject'), '');
  assert.equal(h.eval('S.sheetProjectManual'), false);

  // Pick a team project while delegating, then switch back to self -> clears S.sheetTeamProject
  h.doc.querySelector('[data-f="project"]').click();
  h.doc.querySelector('#pick [data-team-project-id="tp1"]').click();
  assert.equal(h.eval('S.sheetTeamProject?.id'), 'tp1');

  h.doc.querySelector('[data-f="assignee"]').click();
  h.doc.querySelector('#pick #assignee-self').click();
  assert.equal(h.eval('S.sheetTeamProject'), null);

  // Selecting a teammate also clears personal S.sheetProject/S.sheetProjectManual
  h.eval(`openSheet(); S.sheetProject = 'p-own'; S.sheetProjectManual = true; updatePv();`);
  h.doc.querySelector('[data-f="assignee"]').click();
  h.doc.querySelector('#pick [data-assignee-idx="1"]').click();
  h.doc.querySelector('#pick #assignee-confirm').click();
  assert.equal(h.eval('S.sheetProject'), '');
  assert.equal(h.eval('S.sheetProjectManual'), false);
});

test('outboxView batch card uses common schedule for header/batch edit and shows diff schedule chip per rescheduled member (items[0] and items[1])', () => {
  const baseDate = '2026-12-13';
  const movedDate = '2026-12-15';
  const makeHarness = outbox => createUiHarness({
    initialTeam: {
      user: { id: 'u0', displayName: 'مدیر' },
      token: 'tok-1',
      recoveryCode: 'REC1',
      teams: [{ id: 't1', name: 'AI', inviteCode: 'AI1', members: [] }],
      teammates: [],
      inbox: [],
      outbox,
    },
  });

  // Case A: items[1] rescheduled (majority 2 vs 1 on baseDate 10:00)
  const h1 = makeHarness([
    { id: 'm1', batchId: 'b1', teamId: 't1', teamName: 'AI', fromUserId: 'u0', toUserId: 'u1', toName: 'عباسی', title: 'اسکرام', date: baseDate, time: '10:00', slot: 0, priority: 1, status: 'pending' },
    { id: 'm2', batchId: 'b1', teamId: 't1', teamName: 'AI', fromUserId: 'u0', toUserId: 'u2', toName: 'کریمی', title: 'اسکرام', date: movedDate, time: '16:30', slot: 1, priority: 1, status: 'pending' },
    { id: 'm3', batchId: 'b1', teamId: 't1', teamName: 'AI', fromUserId: 'u0', toUserId: 'u3', toName: 'رضایی', title: 'اسکرام', date: baseDate, time: '10:00', slot: 0, priority: 1, status: 'pending' },
  ]);
  h1.eval('S.tab = 10; render();');
  h1.doc.querySelector('.outbox-batch-card [data-act="outboxBatchDetail"]').click();
  const sheet1 = h1.doc.getElementById('pick');
  assert.match(sheet1.querySelector('.outbox-sheet-grid').textContent, /۱۰:۰۰/);
  assert.doesNotMatch(sheet1.querySelector('.outbox-sheet-grid').textContent, /۱۶:۳۰/);
  const rows1 = sheet1.querySelectorAll('.outbox-sheet-member');
  assert.match(rows1[0].textContent, /همان زمان مشترک/);
  assert.match(rows1[1].textContent, /۱۶:۳۰/);
  assert.match(rows1[2].textContent, /همان زمان مشترک/);

  // Case B: items[0] rescheduled (header & batch edit must still show common baseDate 10:00, not items[0]'s movedDate 16:30)
  const h0 = makeHarness([
    { id: 'm1', batchId: 'b1', teamId: 't1', teamName: 'AI', fromUserId: 'u0', toUserId: 'u1', toName: 'عباسی', title: 'اسکرام', date: movedDate, time: '16:30', slot: 1, priority: 1, status: 'pending', createdAt: '2026-12-12T08:00:00Z', updatedAt: '2026-12-13T09:00:00Z' },
    { id: 'm2', batchId: 'b1', teamId: 't1', teamName: 'AI', fromUserId: 'u0', toUserId: 'u2', toName: 'کریمی', title: 'اسکرام', date: baseDate, time: '10:00', slot: 0, priority: 1, status: 'pending', createdAt: '2026-12-12T08:00:00Z', updatedAt: '2026-12-12T08:00:00Z' },
  ]);
  h0.eval('S.tab = 10; render();');
  h0.doc.querySelector('.outbox-batch-card [data-act="outboxBatchDetail"]').click();
  const sheet0 = h0.doc.getElementById('pick');
  assert.match(sheet0.querySelector('.outbox-sheet-grid').textContent, /۱۰:۰۰/);
  assert.doesNotMatch(sheet0.querySelector('.outbox-sheet-grid').textContent, /۱۶:۳۰/);
  const rows0 = sheet0.querySelectorAll('.outbox-sheet-member');
  assert.match(rows0[0].textContent, /۱۶:۳۰/);
  assert.match(rows0[1].textContent, /همان زمان مشترک/);

  sheet0.querySelector('#obs-batch-edit').click();
  assert.equal(h0.doc.getElementById('ov').classList.contains('show'), true);
  assert.equal(h0.eval('S.pv.date'), baseDate);
  assert.equal(h0.eval('S.pv.time'), '10:00');
});

test('teamTitleName deduplicates leading تیم prefix across capture, outbox, and invite cards', () => {
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u0', displayName: 'مدیر' },
      token: 'tok-1',
      recoveryCode: 'REC1',
      teams: [{ id: 't1', name: 'تیم AI', inviteCode: 'AI1', members: [{ userId: 'u0', displayName: 'مدیر' }, { userId: 'u1', displayName: 'علی' }] }],
      teammates: [{ userId: 'u1', displayName: 'علی', teamId: 't1', teamName: 'تیم AI' }],
      inbox: [],
      outbox: [
        { id: 'm1', batchId: 'b1', teamId: 't1', teamName: 'تیم AI', fromUserId: 'u0', toUserId: 'u1', toName: 'علی', title: 'جلسه', date: '2026-12-13', time: '18:00', slot: 2, priority: 1, status: 'pending' },
      ],
    },
  });

  h.eval(`S.space = 'work'; openSheet();`);
  const draft = h.doc.getElementById('draft');
  draft.value = 'جلسه با تیم AI خودم هم هستم 18';
  draft.dispatchEvent('input');
  assert.equal(h.doc.querySelector('[data-f="assignee"]').textContent, 'کل تیم AI');
  assert.doesNotMatch(h.doc.querySelector('[data-f="assignee"]').textContent, /تیم تیم/);
  assert.equal(h.eval('S.sheetIncludeSelf'), true);
  assert.equal(h.eval('titleFrom(dr.value, TEAM.teammates, TEAM.teams)'), 'جلسه');

  h.eval('S.tab = 10; render();');
  const meta = h.doc.querySelector('.outbox-batch-card .outbox-line2').textContent;
  assert.match(meta, /^تیم AI/);
  assert.doesNotMatch(meta, /تیم تیم/);
});

test('follow-up retry creates round 2 for tomorrow (1-click) and round 3 for custom date/time/note via calendar picker', () => {
  const today = new Date().toISOString().slice(0, 10);
  const h = createUiHarness();
  const tomorrow = h.eval('addDays(TODAY(), 1)');
  const day3 = h.eval('addDays(TODAY(), 3)');

  h.eval(`
    S.space = 'work';
    S.projects = [{ id: 'p1', name: 'فروش', parentId: null, color: '#ffb3ba' }];
    S.tasks = [{
      id: 100,
      title: 'پیگیری از فاضلی',
      note: 'پیگیری از فاضلی',
      c: 4,
      p: 0,
      s: 1,
      date: '${today}',
      time: '11:00',
      done: false,
      rep: null,
      meta: { domain: 'work', project: 'p1' },
    }];
    save();
    render();
    toggle(100, '${today}');
  `);

  const pick = h.doc.getElementById('pick');
  assert.equal(pick.classList.contains('show'), true);
  assert.equal(pick.querySelectorAll('.followup-row').length, 2);
  assert.ok(pick.querySelector('.followup-title'));
  assert.ok(pick.querySelector('.followup-check'));
  assert.equal(pick.querySelector('.followup-task-name').textContent, 'پیگیری از فاضلی');
  assert.ok(pick.querySelector('#followup-undo'));
  assert.equal(pick.querySelector('#followup-tomorrow').classList.contains('on'), false);
  assert.equal(pick.querySelector('#followup-tomorrow').textContent, 'پیگیری فردا');
  assert.equal(pick.querySelector('#followup-pick').textContent, 'پیگیری روز دیگر');
  assert.equal(pick.querySelector('#followup-yes').textContent, 'ثبت کار بعدی');
  assert.equal(pick.querySelector('#followup-no').textContent, 'پیشنهاد بعدی');
  assert.doesNotMatch(pick.textContent, /نوبت/);

  // Clicking × undoes accidental completion cleanly
  pick.querySelector('#followup-undo').click();
  assert.equal(pick.classList.contains('show'), false);
  assert.equal(h.eval('S.tasks[0].done'), false);

  // Re-mark task 100 done and proceed with 1-click tomorrow follow-up -> keeps task 100 done, adds round 2 for tomorrow
  h.eval(`toggle(100, '${today}');`);
  pick.querySelector('#followup-tomorrow').click();
  assert.equal(pick.classList.contains('show'), false);
  const afterR2 = JSON.parse(h.eval('JSON.stringify(S.tasks)'));
  assert.equal(afterR2.length, 2);
  assert.equal(afterR2[0].done, true);
  const r2 = afterR2[1];
  assert.equal(r2.title, 'پیگیری از فاضلی');
  assert.equal(r2.date, tomorrow);
  assert.equal(r2.time, '11:00');
  assert.equal(r2.done, false);
  assert.equal(r2.meta.project, 'p1');
  assert.equal(r2.meta.followupRound, 2);
  assert.equal(r2.meta.followupRootId, 100);
  assert.equal(r2.meta.followupParentId, 100);
  assert.match(h.eval(`taskChips(S.tasks[1])`), /پیگیری ۲/);

  // Mark round 2 done -> opens clean 2x2 dialog -> choose custom date via calendar + time + note (round 3)
  h.eval(`toggle(${r2.id}, '${tomorrow}');`);
  assert.doesNotMatch(pick.textContent, /اگر به نتیجه نرسید/);
  pick.querySelector('#followup-pick').click();
  assert.match(pick.textContent, /پیگیری نوبت ۳/);
  const quickBtns = pick.querySelectorAll('[data-fup-day]');
  assert.equal(quickBtns.length, 0, 'should not show فردا quick tab above calendar');
  let dayCell = pick.querySelector(`[data-fup-cal="${day3}"]`);
  if (!dayCell) {
    const nextMonthBtn = pick.querySelectorAll('[data-fup-month]')[1] || pick.querySelector('[data-fup-month]');
    if (nextMonthBtn) {
      nextMonthBtn.click();
      dayCell = pick.querySelector(`[data-fup-cal="${day3}"]`);
    }
  }
  assert.ok(dayCell, 'calendar should contain day3 cell');
  dayCell.click();
  pick.querySelector('#followup-time').value = '15:30';
  pick.querySelector('#followup-note').value = 'جواب نداد، دوباره زنگ بزنم';
  pick.querySelector('#followup-save').click();

  assert.equal(pick.classList.contains('show'), false);
  const afterR3 = JSON.parse(h.eval('JSON.stringify(S.tasks)'));
  assert.equal(afterR3.length, 3);
  const r3 = afterR3[2];
  assert.equal(r3.date, day3);
  assert.equal(r3.time, '15:30');
  assert.equal(r3.note, 'جواب نداد، دوباره زنگ بزنم');
  assert.equal(r3.meta.followupRound, 3);
  assert.equal(r3.meta.followupRootId, 100);
  assert.equal(r3.meta.followupParentId, r2.id);

  // duplicateOf permits round 2 even if scheduled on same day as done round 1
  assert.equal(h.eval(`Boolean(duplicateOf({ ...S.tasks[0], meta: { domain: 'work', project: 'p1', followupRound: 2 } }))`), false);
});

test('Settings Google Calendar card connects, syncs on ?gcal=connected, and disconnects cleanly', async () => {
  let gcalConnected = false;
  const h = createUiHarness({
    locationSearch: '?gcal=connected',
    initialTeam: {
      user: { id: 'u1', displayName: 'سارا' },
      token: 'tok-gcal',
      recoveryCode: 'KRN-1111-2222',
      teams: [],
      teammates: [],
      inbox: [],
      outbox: [],
    },
    fetchImpl: async (url, opts = {}, body = null) => {
      if (url.endsWith('/calendar/status')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              configured: true,
              connected: true,
              email: 'sara@gmail.com',
              calendarId: 'cal-sara',
              lastSyncAt: '2026-12-14T12:00:00Z',
            };
          },
        };
      }
      if (url.endsWith('/calendar/sync')) {
        gcalConnected = true;
        return {
          ok: true,
          status: 200,
          async json() {
            return { ok: true, synced: body?.tasks?.length || 0, deleted: 0, lastSyncAt: '2026-12-14T12:05:00Z' };
          },
        };
      }
      if (url.endsWith('/calendar/connection')) {
        return { ok: true, status: 200, async json() { return { ok: true }; } };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 30));
  assert.equal(h.eval('S.tab'), 9, '?gcal=connected opens Settings view');
  assert.equal(gcalConnected, true, '?gcal=connected triggers initial personal + delegated sync');
  assert.equal(h.doc.getElementById('gcal-connect').hidden, true);
  assert.equal(h.doc.getElementById('gcal-sync').hidden, false);
  assert.equal(h.doc.getElementById('gcal-disconnect').hidden, false);
  assert.match(h.doc.getElementById('gcal-status').textContent, /sara@gmail\.com/);

  // Manual disconnect via in-app confirm
  h.doc.getElementById('gcal-disconnect').click();
  const okBtn = h.doc.querySelector('#outbox-delete-confirm');
  assert.ok(okBtn);
  okBtn.click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(h.doc.getElementById('gcal-connect').hidden, false);
  assert.equal(h.doc.getElementById('gcal-disconnect').hidden, true);
});

test('multi-assignee picker marks subset of teammates without self and submits batch + NLP auto-detects same-team group', async () => {
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'مدیر' },
      token: 'tok-1',
      recoveryCode: 'REC1',
      teams: [
        {
          id: 't-ai',
          name: 'هوش مصنوعی',
          inviteCode: 'AI1',
          members: [
            { userId: 'u1', displayName: 'مدیر' },
            { userId: 'u2', displayName: 'عباسی' },
            { userId: 'u3', displayName: 'فاضلی' },
            { userId: 'u4', displayName: 'کریمی' },
          ],
        },
      ],
      teammates: [
        { userId: 'u2', displayName: 'عباسی', teamId: 't-ai', teamName: 'هوش مصنوعی' },
        { userId: 'u3', displayName: 'فاضلی', teamId: 't-ai', teamName: 'هوش مصنوعی' },
        { userId: 'u4', displayName: 'کریمی', teamId: 't-ai', teamName: 'هوش مصنوعی' },
      ],
      inbox: [],
      outbox: [],
    },
    fetchImpl: async (url, opts = {}, body = null) => {
      if (url.endsWith('/team/delegations') && opts?.method === 'POST') {
        const ids = body.toUserIds || [body.toUserId];
        return {
          ok: true,
          status: 201,
          async json() {
            return {
              batchId: ids.length > 1 ? 'b-multi' : null,
              delegations: ids.map((uid, idx) => ({
                id: `del-${idx + 1}`,
                batchId: ids.length > 1 ? 'b-multi' : null,
                teamId: body.teamId,
                teamName: 'هوش مصنوعی',
                fromUserId: 'u1',
                fromName: 'مدیر',
                toUserId: uid,
                toName: uid === 'u2' ? 'عباسی' : uid === 'u3' ? 'فاضلی' : 'کریمی',
                title: body.title,
                date: body.date,
                time: body.time,
                slot: body.slot ?? 1,
                priority: body.priority ?? 2,
                status: 'pending',
              })),
            };
          },
        };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 10));

  // 1. Open assignee picker, mark 2 out of 3 teammates, confirm -> includeSelf stays false by default
  h.eval('openSheet();');
  const draft = h.doc.getElementById('draft');
  draft.value = 'جلسه هماهنگی فردا ساعت ۱۱';
  draft.dispatchEvent('input');
  h.doc.querySelector('[data-f="assignee"]').click();
  h.doc.querySelector('#pick [data-assignee-idx="0"]').click();
  h.doc.querySelector('#pick [data-assignee-idx="1"]').click();
  assert.equal(h.doc.getElementById('pick').classList.contains('show'), true);
  assert.match(h.doc.querySelector('#pick #assignee-confirm').textContent, /۲ نفر/);
  h.doc.querySelector('#pick #assignee-confirm').click();
  assert.equal(h.doc.getElementById('pick').classList.contains('show'), false);
  assert.equal(h.eval('S.sheetAssignees.map(a=>a.userId).join(",")'), 'u2,u3');
  assert.equal(h.eval('S.sheetIncludeSelf'), false);
  assert.match(h.doc.querySelector('[data-f="assignee"]').textContent, /عباسی، فاضلی/);
  assert.ok(h.doc.querySelector('[data-f="includeSelf"]'));

  h.doc.getElementById('submit').click();
  await new Promise(r => setTimeout(r, 20));
  const posts = h.requests.filter(r => r.url.endsWith('/team/delegations') && r.method === 'POST');
  assert.equal(posts.length, 1);
  assert.deepEqual(posts[0].body.toUserIds, ['u2', 'u3']);
  assert.equal(posts[0].body.toTeam, undefined);
  assert.equal(h.eval('S.tasks.length'), 0);

  // Batch appears as a 2-person card in outbox
  h.eval('S.tab = 10; render();');
  const card = h.doc.querySelector('.outbox-batch-card');
  assert.ok(card);
  assert.match(card.textContent, /تیم هوش مصنوعی · فردا · ساعت ۱۱:۰۰/);
  assert.match(card.textContent, /عباسی/);
  assert.match(card.textContent, /فاضلی/);
  assert.doesNotMatch(card.textContent, /کریمی/);

  // 2. Typing coordinated names auto-selects same-team group cleanly
  h.eval('openSheet();');
  draft.value = 'بررسی مدل برای عباسی و کریمی فردا 15';
  draft.dispatchEvent('input');
  assert.equal(h.eval('S.sheetAssignees.map(a=>a.userId).join(",")'), 'u2,u4');
  const coordTitle = h.eval('titleFrom(dr.value, TEAM.teammates, TEAM.teams)');
  assert.match(coordTitle, /بررسی مدل/);
  assert.doesNotMatch(coordTitle, /عباسی|کریمی/);
});

test('two-box title & hidden note sheet splits explicit cues and AI responses while clamping/toggling card notes', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const h = createUiHarness({
    fetchImpl: async (url, opts = {}, body = null) => {
      if (url.endsWith('/ai/parse-task') && opts?.method === 'POST') {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              ok: true,
              title: 'جلسه بودجه آذر',
              note: 'جدول هزینه‌ها و فایل ارائه آماده شود',
              date: today,
              time: '14:30',
              includeSelf: false,
            };
          },
        };
      }
      return null;
    },
  });
  await new Promise(r => setTimeout(r, 10));

  // 1. Note box starts hidden with + یادداشت toggle; explicit cue opens & populates note
  h.eval('openSheet();');
  const noteWrap = h.doc.getElementById('note-box-wrap');
  const noteInput = h.doc.getElementById('task-note');
  const noteToggle = h.doc.getElementById('note-toggle');
  const draft = h.doc.getElementById('draft');
  assert.equal(noteWrap.hidden, true);
  assert.equal(noteToggle.textContent, '+ یادداشت');

  noteToggle.click();
  assert.equal(noteWrap.hidden, false);
  noteToggle.click();
  assert.equal(noteWrap.hidden, true);

  draft.value = 'فردا ساعت ۱۰ بررسی قرارداد نکته: بند جریمه چک شود';
  draft.dispatchEvent('input');
  assert.equal(draft.value, 'بررسی قرارداد');
  assert.equal(noteWrap.hidden, false);
  assert.equal(noteInput.value, 'بند جریمه چک شود');
  h.doc.getElementById('submit').click();
  assert.equal(h.eval('S.tasks.length'), 1);
  assert.equal(h.eval('S.tasks[0].title'), 'بررسی قرارداد');
  assert.equal(h.eval('S.tasks[0].note'), 'بند جریمه چک شود');
  assert.equal(h.eval('S.tasks[0].time'), '10:00');

  // 2. Applying voice/AI split populates short title, clean note, schedule, and respects card + advisor rendering
  h.eval('openSheet();');
  h.eval(`applyTranscriptSplit('یه جلسه بذار درباره بودجه ماه آذر که جدول هزینه ها و فایل ارائه هم آماده بشه ساعت ۱۴:۳۰', { useAi: true, lockMetadata: true });`);
  await new Promise(r => setTimeout(r, 20));
  assert.equal(draft.value, 'جلسه بودجه آذر');
  assert.equal(noteInput.value, 'جدول هزینه‌ها و فایل ارائه آماده شود');
  assert.equal(noteWrap.hidden, false);
  assert.equal(h.eval('S.pv.time'), '14:30');
  h.doc.getElementById('submit').click();

  h.eval('S.tab = 0; render();');
  const noteEl = h.doc.querySelector('.decision-note[data-act="toggleNote"], .task-note-toggle[data-act="toggleNote"]');
  assert.ok(noteEl, 'note should appear on task/advisor card');
  assert.equal(noteEl.classList.contains('expanded'), false);
  noteEl.click();
  assert.equal(noteEl.classList.contains('expanded'), true);

  // 3. Timed task waiting card shows 'قدم بعدی' heading and renders note directly below title when present; hides redundant raw legacy notes
  h.eval(`
    const now = new Date();
    const soon = new Date(now.getTime() + 90 * 60000);
    const hh = String(soon.getHours()).padStart(2, '0');
    const mm = String(soon.getMinutes()).padStart(2, '0');
    S.tasks = [
      { id: 501, title: 'تماس مهم', note: 'جزئیات پیگیری فاکتور', c: 4, p: 1, s: 1, date: TODAY(), time: hh + ':' + mm, done: false, meta: { domain: 'work' } },
      { id: 502, title: 'ارسال فایل', note: 'فردا ارسال فایل ساعت ۱۰', c: 4, p: 1, s: 0, date: addDays(TODAY(), -1), done: false, meta: { domain: 'work' } },
    ];
    S.tab = 0;
    render();
  `);
  const proposal = h.doc.querySelector('.advisor-proposal');
  assert.ok(proposal);
  assert.match(proposal.textContent, /قدم بعدی/);
  assert.doesNotMatch(proposal.textContent, /کار زمان‌دار بعدی/);
  assert.equal(proposal.querySelector('.advisor-proposal-note')?.textContent, 'جزئیات پیگیری فاکتور');
  assert.equal(h.doc.querySelector('.advisor-late-tasks .note'), null);
});

test('iPhone/iOS MediaRecorder fallback records audio, releases tracks, transcribes via Gemini, and separates permission errors', async () => {
  let trackStopped = 0;
  let deniedMode = false;
  let lastRecorder = null;
  class FakeMediaRecorder {
    static isTypeSupported(t) { return t === 'audio/mp4'; }
    constructor(stream, opts = {}) {
      this.stream = stream;
      this.mimeType = opts.mimeType || 'audio/mp4';
      this.state = 'inactive';
      lastRecorder = this;
    }
    start() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({ data: { size: 512, type: this.mimeType } });
      this.onstop?.();
    }
  }
  class FakeBlob {
    constructor(parts, opts = {}) {
      this.size = parts.reduce((sum, p) => sum + (p?.size || 0), 0);
      this.type = opts.type || '';
    }
  }
  class FakeFileReader {
    readAsDataURL() {
      this.result = 'data:audio/mp4;base64,QUJDREVGRw==';
      this.onload?.();
    }
  }
  const h = createUiHarness({
    extraContext: {
      Blob: FakeBlob,
      MediaRecorder: FakeMediaRecorder,
      FileReader: FakeFileReader,
      navigator: {
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
        mediaDevices: {
          getUserMedia: async () => {
            if (deniedMode) throw Object.assign(new Error('denied'), { name: 'NotAllowedError' });
            return { getTracks: () => [{ stop() { trackStopped++; } }] };
          },
        },
      },
    },
    fetchImpl: async (url, opts = {}, body = null) => {
      if (url.endsWith('/ai/transcribe-task') && opts.method === 'POST') {
        if (body?.mode === 'transcript') {
          return { ok: true, status: 200, async json() { return { ok: true, transcript: 'این نه' }; } };
        }
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              ok: true,
              transcript: 'فردا ساعت ۱۶ تماس با مشتری، شماره قرارداد رو هم بپرس',
              title: 'تماس با مشتری',
              note: 'شماره قرارداد پرسیده شود',
              date: '2026-12-16',
              time: '16:00',
              includeSelf: false,
            };
          },
        };
      }
      return null;
    },
  });

  // 1. iPhone capture sheet uses MediaRecorder + AI transcription, releases tracks, and fills title + note + time
  h.eval('openSheet();');
  const mic = h.doc.getElementById('voice-input');
  mic.click();
  await new Promise(r => setTimeout(r, 15));
  assert.equal(mic.classList.contains('listening'), true);
  assert.ok(lastRecorder);
  mic.click();
  await new Promise(r => setTimeout(r, 25));

  assert.equal(trackStopped, 1, 'audio track must be stopped immediately to avoid iOS lock');
  assert.equal(h.doc.getElementById('draft').value, 'تماس با مشتری');
  assert.equal(h.doc.getElementById('task-note').value, 'شماره قرارداد پرسیده شود');
  assert.equal(h.eval('S.pv.time'), '16:00');
  assert.equal(mic.classList.contains('listening'), false);

  // 2. Denied microphone shows explicit browser/iPhone permission hint
  deniedMode = true;
  mic.click();
  await new Promise(r => setTimeout(r, 15));
  assert.match(h.doc.getElementById('toast').textContent, /آیکون کنار آدرس سایت|Allow/);

  // 3. Shared capture helper also works cleanly in transcript mode and stops tracks on completion
  deniedMode = false;
  let capturedTranscript = '';
  h.context.__captureTest = transcript => { capturedTranscript = transcript; };
  h.eval(`this.__testCap = createAudioVoiceCapture({ mode: 'transcript', onResult: r => __captureTest(r.transcript) });`);
  await new Promise(r => setTimeout(r, 15));
  h.eval(`this.__testCap.stop();`);
  await new Promise(r => setTimeout(r, 25));
  assert.equal(trackStopped, 2);
  assert.equal(capturedTranscript, 'این نه');
  assert.ok(h.requests.some(r => r.url.endsWith('/ai/transcribe-task') && r.body?.mode === 'transcript'));
});

test('teamManageView shows حذف تیم for creator and خروج از تیم for member with confirmation modal', async () => {
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'مدیر' },
      token: 'tok-1',
      recoveryCode: 'REC1',
      teams: [
        { id: 't1', name: 'هوش مصنوعی', createdBy: 'u1', inviteCode: 'AI1', members: [{ userId: 'u1', displayName: 'مدیر', isLead: true }] },
        { id: 't2', name: 'طراحی', createdBy: 'u2', inviteCode: 'DS2', members: [{ userId: 'u2', displayName: 'سارا', isLead: true }, { userId: 'u1', displayName: 'مدیر', isLead: false }] },
      ],
      teammates: [{ userId: 'u2', displayName: 'سارا', teamId: 't2', teamName: 'طراحی' }],
      inbox: [],
      outbox: [],
    },
    fetchImpl: async (url, opts = {}) => {
      if (opts.method === 'DELETE') {
        return { ok: true, status: 200, async json() { return { ok: true }; } };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 15));
  h.eval('S.tab = 11; render();');

  const delBtn = h.doc.querySelector('[data-act="deleteTeam"][data-team="t1"]');
  const leaveBtn = h.doc.querySelector('[data-act="leaveTeam"][data-team="t2"]');
  assert.ok(delBtn, 'creator team should show حذف تیم');
  assert.ok(leaveBtn, 'joined team should show خروج از تیم');
  assert.equal(h.doc.querySelector('[data-act="leaveTeam"][data-team="t1"]'), null);
  assert.equal(h.doc.querySelector('[data-act="deleteTeam"][data-team="t2"]'), null);

  leaveBtn.click();
  const pick = h.doc.getElementById('pick');
  assert.equal(pick.classList.contains('show'), true);
  pick.querySelector('#outbox-delete-confirm').click();
  await new Promise(r => setTimeout(r, 20));
  assert.ok(h.requests.some(r => r.url.endsWith('/team/teams/t2/members/me') && r.method === 'DELETE'));
  assert.deepEqual(h.eval('TEAM.teams.map(t => t.id)'), ['t1']);

  h.doc.querySelector('[data-act="deleteTeam"][data-team="t1"]').click();
  assert.equal(pick.classList.contains('show'), true);
  pick.querySelector('#outbox-delete-confirm').click();
  await new Promise(r => setTimeout(r, 20));
  assert.ok(h.requests.some(r => r.url.endsWith('/team/teams/t1') && r.method === 'DELETE'));
  assert.equal(h.eval('TEAM.teams.length'), 0);
});

test('live applyTranscriptSplit without lockMetadata retains extracted Persian clock like 14 و 30 دقیقه and survives title edits', () => {
  const h = createUiHarness();
  h.eval('openSheet();');
  h.eval(`applyTranscriptSplit('فردا جلسه ۱۴ و ۳۰ دقیقه با مشتری', { useAi: false, lockMetadata: false });`);
  assert.equal(h.eval('S.pv.time'), '14:30');
  assert.equal(h.doc.getElementById('task-hour').value, '۱۴');
  assert.equal(h.doc.getElementById('task-minute').value, '۳۰');
  assert.equal(h.doc.getElementById('draft').value, 'جلسه با مشتری');

  const draft = h.doc.getElementById('draft');
  draft.value = 'جلسه مهم با مشتری';
  draft.dispatchEvent('input');
  assert.equal(h.eval('S.pv.time'), '14:30');
});

test('delegated task in_progress flow: picker button, card/advisor badges, and outbox single/batch visibility', async () => {
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'عباسی' },
      token: 'tok-1',
      teams: [{ id: 't1', name: 'AI', createdBy: 'u2', members: [{ userId: 'u1', displayName: 'عباسی' }, { userId: 'u2', displayName: 'مدیر' }] }],
      teammates: [{ userId: 'u2', displayName: 'مدیر', teamId: 't1', teamName: 'AI' }],
      inbox: [
        {
          id: 'd1',
          teamId: 't1',
          teamName: 'AI',
          fromUserId: 'u2',
          fromName: 'مدیر',
          toUserId: 'u1',
          toName: 'عباسی',
          title: 'تست ماژول چیکا',
          note: '',
          date: '2026-12-17',
          time: '14:00',
          slot: 1,
          priority: 2,
          status: 'pending',
          startedAt: null,
          completedAt: null,
        },
      ],
      outbox: [
        {
          id: 'o1',
          teamId: 't1',
          teamName: 'AI',
          fromUserId: 'u1',
          fromName: 'عباسی',
          toUserId: 'u2',
          toName: 'مدیر',
          title: 'مرور کد سرور',
          note: '',
          date: '2026-12-17',
          time: '16:00',
          slot: 1,
          priority: 2,
          status: 'in_progress',
          startedAt: '2026-12-17T09:45:00.000Z',
          completedAt: null,
        },
        {
          id: 'ob1',
          batchId: 'b-1',
          teamId: 't1',
          teamName: 'AI',
          fromUserId: 'u1',
          fromName: 'عباسی',
          toUserId: 'u2',
          toName: 'مدیر',
          title: 'جلسه بررسی',
          date: '2026-12-17',
          slot: 1,
          status: 'in_progress',
          startedAt: '2026-12-17T08:30:00.000Z',
        },
        {
          id: 'ob2',
          batchId: 'b-1',
          teamId: 't1',
          teamName: 'AI',
          fromUserId: 'u1',
          fromName: 'عباسی',
          toUserId: 'u3',
          toName: 'فاضلی',
          title: 'جلسه بررسی',
          date: '2026-12-17',
          slot: 1,
          status: 'pending',
          startedAt: null,
        },
      ],
    },
    fetchImpl: async (url, opts = {}) => {
      if (url.endsWith('/team/delegations/d1') && opts.method === 'PATCH') {
        const body = opts.body ? JSON.parse(opts.body) : {};
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              delegation: {
                id: 'd1',
                teamId: 't1',
                teamName: 'AI',
                fromUserId: 'u2',
                fromName: 'مدیر',
                toUserId: 'u1',
                toName: 'عباسی',
                title: 'تست ماژول چیکا',
                date: '2026-12-17',
                time: '14:00',
                slot: 1,
                priority: 2,
                status: body.status,
                startedAt: body.status === 'in_progress' ? '2026-12-17T10:20:00.000Z' : null,
                completedAt: null,
              },
            };
          },
        };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 15));
  h.eval(`S.tab = 0; render();`);

  // Initially pending: open delegatedTaskPicker via edit button
  h.doc.querySelector('[data-act="edit"][data-id="del-d1"]').click();
  const pick = h.doc.getElementById('pick');
  assert.equal(pick.classList.contains('show'), true);
  const progressBtn = pick.querySelector('#delegated-progress');
  assert.ok(progressBtn);
  assert.match(progressBtn.textContent, /شروع کردم/);

  progressBtn.click();
  await new Promise(r => setTimeout(r, 20));
  assert.ok(h.requests.some(r => r.url.endsWith('/team/delegations/d1') && r.body?.status === 'in_progress'));
  assert.equal(h.eval(`TEAM.inbox[0].status`), 'in_progress');

  // Card and Advisor now show 'در حال انجام' chip
  const chips = [...h.doc.querySelectorAll('.c-prog')].map(el => el.textContent);
  assert.ok(chips.some(txt => txt.includes('در حال انجام')));

  // Re-opening picker lets recipient revert back to pending
  h.doc.querySelector('[data-act="edit"][data-id="del-d1"]').click();
  assert.match(pick.querySelector('#delegated-progress').textContent, /بازگرداندن به در انتظار/);

  // Outbox view shows compact batch card, and detail sheet shows in_progress badge + started time
  h.eval(`S.tab = 10; render();`);
  const viewHtml = h.doc.getElementById('view').innerHTML;
  assert.ok(viewHtml.includes('outbox-mini-mem'));
  h.doc.querySelector('[data-act="outboxBatchDetail"][data-id="b-1"]').click();
  const sheetHtml = pick.querySelector('.bx').innerHTML;
  assert.ok(sheetHtml.includes('مدیر'));
  assert.ok(sheetHtml.includes('شروع:'));
});

test('auth prevents duplicate name with inline recovery guidance, and account deletion confirms via name/recovery while keeping personal S.tasks', async () => {
  const h = createUiHarness({
    initialTeam: {
      user: null,
      token: null,
    },
    fetchImpl: async (url, opts = {}) => {
      if (url.endsWith('/team/auth') && opts.method === 'POST') {
        const body = JSON.parse(opts.body);
        if (body.displayName === 'ابوالفضل عباسی') {
          return { ok: false, status: 409, async json() { return { error: 'display_name_taken' }; } };
        }
        return {
          ok: true,
          status: 201,
          async json() {
            return {
              user: { id: 'u-new', displayName: body.displayName },
              token: 'tok-new',
              recoveryCode: 'KRN-NEW1-2222',
            };
          },
        };
      }
      if (url.endsWith('/team/me') || url.endsWith('/team/delegations')) {
        return { ok: true, status: 200, async json() { return { teams: [], teammates: [], teamProjects: [], inbox: [], outbox: [] }; } };
      }
      if (url.endsWith('/team/account') && opts.method === 'DELETE') {
        const body = JSON.parse(opts.body);
        if (body.confirmText !== 'عباسی دوم' && body.confirmText !== 'KRN-NEW1-2222') {
          return { ok: false, status: 403, async json() { return { error: 'confirmation_mismatch' }; } };
        }
        return { ok: true, status: 200, async json() { return { ok: true, deletedUserId: 'u-new' }; } };
      }
      return null;
    },
  });

  h.eval(`S.tasks = ${JSON.stringify([
    { id: 55, title: 'کار شخصی من', c: 1, p: 1, s: 1, date: '2026-12-17', done: false, meta: {} },
  ])}; S.tab = 11; render();`);
  const nameInput = h.doc.getElementById('team-auth-name');
  nameInput.value = 'ابوالفضل عباسی';
  h.doc.getElementById('team-auth-submit').click();
  await new Promise(r => setTimeout(r, 20));
  assert.ok(h.doc.getElementById('team-auth-error'), 'duplicate name shows inline error');
  assert.match(h.doc.getElementById('team-auth-error').textContent, /کد بازیابی/);

  // Pick a distinct name -> registers successfully
  h.doc.getElementById('team-auth-name').value = 'عباسی دوم';
  h.doc.getElementById('team-auth-name').dispatchEvent('input');
  h.doc.getElementById('team-auth-submit').click();
  await new Promise(r => setTimeout(r, 25));
  assert.equal(h.eval('TEAM.token'), 'tok-new');

  // Open account deletion modal
  const delAcctBtn = h.doc.querySelector('[data-act="deleteAccount"]');
  assert.ok(delAcctBtn);
  delAcctBtn.click();
  const pick = h.doc.getElementById('pick');
  assert.equal(pick.classList.contains('show'), true);
  const confirmBtn = pick.querySelector('#outbox-delete-confirm');
  const confirmInput = pick.querySelector('#delete-account-confirm-input');
  assert.equal(confirmBtn.disabled, true);

  // Wrong confirmation keeps modal open
  confirmInput.value = 'اشتباه';
  confirmInput.dispatchEvent('input');
  assert.equal(confirmBtn.disabled, false);
  confirmBtn.click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(h.eval('TEAM.token'), 'tok-new');
  assert.equal(pick.classList.contains('show'), true);

  // Valid confirmation deletes account and preserves personal S.tasks
  confirmInput.value = 'عباسی دوم';
  confirmInput.dispatchEvent('input');
  confirmBtn.click();
  await new Promise(r => setTimeout(r, 25));
  assert.equal(h.eval('TEAM.token'), null);
  assert.equal(h.eval('S.tasks.length'), 1);
  assert.equal(h.eval('S.tasks[0].title'), 'کار شخصی من');
});

test('hamburger #menu-logout, creator member removal, invite code rotation, and connected devices UI work end-to-end', async () => {
  const initialTeam = {
    user: { id: 'u1', displayName: 'مدیر' },
    token: 'tok-1',
    recoveryCode: 'KRN-1111-2222',
    devices: [
      { id: '1111111111111111', label: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1', current: true },
      { id: '2222222222222222', label: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0', current: false },
    ],
    teams: [
      {
        id: 't1',
        name: 'هوش مصنوعی',
        createdBy: 'u1',
        inviteCode: 'AIOLD123',
        members: [
          { userId: 'u1', displayName: 'مدیر', isLead: true },
          { userId: 'u2', displayName: 'عباسی', isLead: false },
        ],
      },
    ],
    teammates: [{ userId: 'u2', displayName: 'عباسی', teamId: 't1', teamName: 'هوش مصنوعی' }],
    inbox: [],
    outbox: [],
  };

  const h = createUiHarness({
    initialTeam,
    fetchImpl: async (url, opts = {}) => {
      if (url.endsWith('/team/me')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              user: initialTeam.user,
              teams: initialTeam.teams,
              teammates: initialTeam.teammates,
              teamProjects: [],
              devices: initialTeam.devices,
            };
          },
        };
      }
      if (url.endsWith('/team/teams/t1/invite-code') && opts.method === 'POST') {
        return { ok: true, status: 200, async json() { return { inviteCode: 'AINEW999' }; } };
      }
      if (url.endsWith('/team/teams/t1/members/u2') && opts.method === 'DELETE') {
        return { ok: true, status: 200, async json() { return { ok: true }; } };
      }
      if (url.endsWith('/team/devices/2222222222222222') && opts.method === 'DELETE') {
        return {
          ok: true,
          status: 200,
          async json() {
            return { ok: true, devices: [initialTeam.devices[0]] };
          },
        };
      }
      if (url.endsWith('/team/logout') && opts.method === 'POST') {
        return { ok: true, status: 200, async json() { return { ok: true }; } };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 20));
  h.eval(`S.tasks = [{ id: 88, title: 'کار شخصی گوشی', c: 1, p: 1, s: 1, date: '2026-12-17', done: false, meta: {} }]; S.tab = 11; render();`);

  // Hamburger logout button is visible when logged in
  const logoutBtn = h.doc.getElementById('menu-logout');
  assert.ok(logoutBtn);
  assert.equal(logoutBtn.hidden, false);

  // Connected devices lists friendly Persian labels + revoke button only on non-current device
  const viewHtml = h.doc.getElementById('view').innerHTML;
  assert.ok(viewHtml.includes('آیفون · Safari'));
  assert.ok(viewHtml.includes('ویندوز · Chrome'));
  const revokeBtn = h.doc.querySelector('[data-act="revokeTeamDevice"][data-device="2222222222222222"]');
  assert.ok(revokeBtn);
  revokeBtn.click();
  const pick = h.doc.getElementById('pick');
  assert.equal(pick.classList.contains('show'), true);
  pick.querySelector('#outbox-delete-confirm').click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(h.eval('TEAM.devices.length'), 1);

  // Rotate invite code via confirmation modal
  const regenBtn = h.doc.querySelector('[data-act="regenInviteCode"][data-team="t1"]');
  assert.ok(regenBtn);
  regenBtn.click();
  pick.querySelector('#outbox-delete-confirm').click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(h.eval('TEAM.teams[0].inviteCode'), 'AINEW999');

  // Remove member u2 (creator u1 has no remove button on self)
  assert.equal(h.doc.querySelector('[data-act="removeTeamMember"][data-user="u1"]'), null);
  const removeMemberBtn = h.doc.querySelector('[data-act="removeTeamMember"][data-user="u2"]');
  assert.ok(removeMemberBtn);
  removeMemberBtn.click();
  pick.querySelector('#outbox-delete-confirm').click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(h.eval('TEAM.teams[0].members.length'), 1);

  // Click #menu-logout -> confirms logout, hides #menu-logout, and preserves personal S.tasks
  logoutBtn.click();
  assert.equal(pick.classList.contains('show'), true);
  pick.querySelector('#outbox-delete-confirm').click();
  await new Promise(r => setTimeout(r, 25));
  assert.equal(h.eval('TEAM.token'), null);
  assert.equal(logoutBtn.hidden, true);
  assert.equal(h.eval('S.tasks.length'), 1);
  assert.equal(h.eval('S.tasks[0].title'), 'کار شخصی گوشی');
});

test('task prerequisite flow: green card button, create new prerequisite, soft-lock warning, local and remote outbox auto-unlock', async () => {
  let remoteOutboxDone = false;
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'مدیر' },
      token: 'tok-1',
      teams: [{ id: 't1', name: 'AI', createdBy: 'u1', members: [{ userId: 'u1', displayName: 'مدیر' }, { userId: 'u2', displayName: 'عباسی' }] }],
      teammates: [{ userId: 'u2', displayName: 'عباسی', teamId: 't1', teamName: 'AI' }],
      inbox: [],
      outbox: [{ id: 'ob-p1', teamId: 't1', teamName: 'AI', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u2', toName: 'عباسی', title: 'ارسال دیتاست', date: '2026-12-17', slot: 1, priority: 2, status: 'pending' }],
    },
    fetchImpl: async (url) => {
      if (url.endsWith('/team/me')) {
        return { ok: true, status: 200, async json() { return { user: { id: 'u1', displayName: 'مدیر' }, teams: [{ id: 't1', name: 'AI', createdBy: 'u1', members: [{ userId: 'u1', displayName: 'مدیر' }, { userId: 'u2', displayName: 'عباسی' }] }], teammates: [{ userId: 'u2', displayName: 'عباسی', teamId: 't1', teamName: 'AI' }], teamProjects: [], devices: [] }; } };
      }
      if (url.endsWith('/team/delegations')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              inbox: [],
              outbox: [{ id: 'ob-p1', teamId: 't1', teamName: 'AI', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u2', toName: 'عباسی', title: 'ارسال دیتاست', date: '2026-12-17', slot: 1, priority: 2, status: remoteOutboxDone ? 'done' : 'pending' }],
            };
          },
        };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 15));
  h.eval(`
    S.space = 'work';
    S.tasks = [{ id: 901, title: 'ارائه پروژه هوش مصنوعی', c: 4, p: 1, s: 1, date: TODAY(), done: false, meta: { domain: 'work' } }];
    S.tab = 0;
    render();
  `);

  // 1. Green card displays پیش‌نیاز دارد button
  const prereqBtn = h.doc.querySelector('.advisor-proposal [data-act="taskPrerequisite"][data-id="901"]');
  assert.ok(prereqBtn, 'advisor proposal should render پیش‌نیاز دارد button');
  prereqBtn.click();

  const pick = h.doc.getElementById('pick');
  assert.equal(pick.classList.contains('show'), true);
  assert.ok(pick.querySelector('#prereq-create-new'));

  // 2. Create a new personal prerequisite via capture sheet
  pick.querySelector('#prereq-create-new').click();
  assert.equal(h.doc.getElementById('ov').classList.contains('show'), true);
  assert.equal(h.doc.getElementById('submit').textContent, 'ثبت پیش‌نیاز');
  const draft = h.doc.getElementById('draft');
  draft.value = 'جمع‌آوری آمار فروش';
  draft.dispatchEvent('input');
  h.doc.getElementById('submit').click();
  await new Promise(r => setTimeout(r, 15));

  const prereqId = h.eval(`S.tasks.find(t => t.title === 'جمع‌آوری آمار فروش')?.id`);
  assert.ok(prereqId, 'new prerequisite task should be saved');
  // New prerequisite takes over the green card while main task is blocked
  assert.ok(h.doc.querySelector('.advisor-proposal h2').textContent.includes('جمع‌آوری آمار فروش'));
  assert.equal(h.eval(`graphReadiness(byId(901)).chipLabel`), 'منتظر: جمع‌آوری آمار فروش');

  // 3. Soft-lock warning when trying to complete blocked main task directly
  h.eval(`toggle(901, TODAY());`);
  assert.equal(pick.classList.contains('show'), true);
  assert.ok(pick.querySelector('.bx').innerHTML.includes('هنوز انجام نشده'));
  pick.querySelector('#prereq-force-cancel').click();
  assert.equal(h.eval(`byId(901).done`), false);

  // 4. Completing prerequisite unlocks main task and shows .followup-unlocked banner
  h.eval(`toggle(${prereqId}, TODAY());`);
  assert.equal(pick.classList.contains('show'), true);
  assert.ok(pick.querySelector('.followup-unlocked'), 'unlock banner should render in followup modal');
  assert.equal(h.eval(`graphReadiness(byId(901)).blocked`), false);

  // 5. Undo reverts prerequisite AND re-arms main task waiter
  pick.querySelector('#followup-undo').click();
  assert.equal(h.eval(`byId(${prereqId}).done`), false);
  assert.equal(h.eval(`graphReadiness(byId(901)).blocked`), true);

  // 6. Link outbox delegation prerequisite, finish personal prereq, then verify syncTeamData() auto-unlocks
  h.eval(`
    addTaskPrerequisite(901, { kind: 'outbox', id: 'ob-p1', title: 'ارسال دیتاست', toName: 'عباسی' });
    toggle(${prereqId}, TODAY());
  `);
  pick.querySelector('#followup-no').click();
  assert.equal(h.eval(`graphReadiness(byId(901)).blocked`), true);
  assert.equal(h.eval(`graphReadiness(byId(901)).chipLabel`), 'منتظر: ارسال دیتاست');

  remoteOutboxDone = true;
  await h.eval(`syncTeamData()`);
  assert.equal(h.eval(`graphReadiness(byId(901)).blocked`), false);
  assert.ok(h.doc.getElementById('toast').textContent.includes('ارائه پروژه هوش مصنوعی'));
});

test('editing outbox delegation allows clicking team chip or خودم هم هستم chip to add self and syncs personal copy without duplicates', async () => {
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'مدیر' },
      token: 'tok-1',
      teams: [{ id: 't1', name: 'مدیریت', createdBy: 'u1', members: [{ userId: 'u1', displayName: 'مدیر' }, { userId: 'u2', displayName: 'محمد' }] }],
      teammates: [{ userId: 'u2', displayName: 'محمد', teamId: 't1', teamName: 'مدیریت' }],
      inbox: [],
      outbox: [{
        id: 'out-meet-1',
        teamId: 't1',
        teamName: 'مدیریت',
        fromUserId: 'u1',
        fromName: 'مدیر',
        toUserId: 'u2',
        toName: 'محمد',
        title: 'جلسه بررسی فروش',
        note: '',
        date: '2026-12-20',
        time: '15:00',
        slot: 1,
        priority: 2,
        status: 'pending',
      }],
    },
    fetchImpl: async (url, opts = {}) => {
      if (url.endsWith('/team/delegations/out-meet-1') && opts.method === 'PATCH') {
        const body = opts.body ? JSON.parse(opts.body) : {};
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              delegation: {
                id: 'out-meet-1',
                teamId: 't1',
                teamName: 'مدیریت',
                fromUserId: 'u1',
                fromName: 'مدیر',
                toUserId: 'u2',
                toName: 'محمد',
                title: body.title || 'جلسه بررسی فروش',
                note: body.note || '',
                date: body.date || '2026-12-20',
                time: body.time || '15:00',
                slot: body.slot ?? 1,
                priority: body.priority ?? 2,
                status: 'pending',
              },
            };
          },
        };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 15));
  h.eval(`S.tab = 10; render();`);
  h.doc.querySelector('[data-act="outboxDetail"][data-id="out-meet-1"]').click();
  h.doc.getElementById('pick').querySelector('#obs-edit').click();

  // Clicking the team/assignee chip opens recipient modal with خودم هم هستم toggle
  const targetChip = h.doc.querySelector('#pvchips [data-f="outboxTarget"]');
  assert.ok(targetChip, 'outbox edit should render clickable team chip');
  targetChip.click();
  const pick = h.doc.getElementById('pick');
  assert.equal(pick.classList.contains('show'), true);
  pick.querySelector('#outbox-target-self').click();
  pick.querySelector('#outbox-target-confirm').click();
  assert.equal(h.eval('S.sheetIncludeSelf'), true);
  assert.equal(h.doc.querySelector('#pvchips [data-f="includeSelf"]').getAttribute('aria-pressed'), 'true');

  // Save creates personal copy in S.tasks
  h.doc.getElementById('submit').click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(h.eval('S.tasks.length'), 1);
  assert.equal(h.eval('S.tasks[0].title'), 'جلسه بررسی فروش');
  assert.equal(h.eval('S.tasks[0].time'), '15:00');
  assert.ok(h.doc.getElementById('toast').textContent.includes('اضافه شد'));

  // Re-opening detects existing personal task (checked) and updates it without duplicating
  h.doc.querySelector('[data-act="outboxDetail"][data-id="out-meet-1"]').click();
  h.doc.getElementById('pick').querySelector('#obs-edit').click();
  assert.equal(h.eval('S.sheetIncludeSelf'), true);
  h.doc.getElementById('task-hour').value = '16';
  h.doc.getElementById('task-hour').dispatchEvent('change');
  h.doc.getElementById('submit').click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(h.eval('S.tasks.length'), 1);
  assert.equal(h.eval('S.tasks[0].time'), '16:00');
});

test('editing single delegation allows adding another teammate from the same team', async () => {
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'مدیر' },
      token: 'tok-1',
      teams: [{
        id: 't1',
        name: 'مدیریت',
        createdBy: 'u1',
        members: [
          { userId: 'u1', displayName: 'مدیر' },
          { userId: 'u2', displayName: 'رضا اسدی' },
          { userId: 'u3', displayName: 'محمد' },
        ],
      }],
      teammates: [
        { userId: 'u2', displayName: 'رضا اسدی', teamId: 't1', teamName: 'مدیریت' },
        { userId: 'u3', displayName: 'محمد', teamId: 't1', teamName: 'مدیریت' },
      ],
      inbox: [],
      outbox: [{
        id: 'out-reza-1',
        teamId: 't1',
        teamName: 'مدیریت',
        fromUserId: 'u1',
        fromName: 'مدیر',
        toUserId: 'u2',
        toName: 'رضا اسدی',
        title: 'جلسه هفتگی',
        note: '',
        date: '2026-12-20',
        time: '11:00',
        slot: 0,
        priority: 2,
        status: 'pending',
      }],
    },
    fetchImpl: async (url, opts = {}) => {
      if (url.endsWith('/team/delegations/out-reza-1') && opts.method === 'PATCH') {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              delegation: {
                id: 'out-reza-1',
                teamId: 't1',
                teamName: 'مدیریت',
                fromUserId: 'u1',
                fromName: 'مدیر',
                toUserId: 'u2',
                toName: 'رضا اسدی',
                title: 'جلسه هفتگی',
                note: '',
                date: '2026-12-20',
                time: '11:00',
                slot: 0,
                priority: 2,
                status: 'pending',
              },
            };
          },
        };
      }
      if (url.endsWith('/team/delegations/add-members') && opts.method === 'POST') {
        const body = opts.body ? JSON.parse(opts.body) : {};
        return {
          ok: true,
          status: 201,
          async json() {
            const batchId = body.batchId || 'batch-upgraded-1';
            const orig = {
              id: 'out-reza-1', batchId, teamId: 't1', teamName: 'مدیریت', fromUserId: 'u1', fromName: 'مدیر',
              toUserId: 'u2', toName: 'رضا اسدی', title: 'جلسه هفتگی', note: '', date: '2026-12-20', time: '11:00', slot: 0, priority: 2, status: 'pending',
            };
            const added = (body.userIds || []).map(uid => ({
              id: 'out-mohammad-2', batchId, teamId: 't1', teamName: 'مدیریت', fromUserId: 'u1', fromName: 'مدیر',
              toUserId: uid, toName: 'محمد', title: 'جلسه هفتگی', note: '', date: body.date, time: body.time, slot: body.slot, priority: 2, status: 'pending',
            }));
            return { batchId, added, delegations: [orig, ...added] };
          },
        };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 15));
  h.eval(`S.tab = 10; render();`);
  h.doc.querySelector('[data-act="outboxDetail"][data-id="out-reza-1"]').click();
  h.doc.getElementById('pick').querySelector('#obs-edit').click();

  h.doc.querySelector('#pvchips [data-f="outboxTarget"]').click();
  const pick = h.doc.getElementById('pick');
  assert.ok(pick.querySelector('[data-outbox-add-user="u3"]'), 'should list محمد as addable teammate');
  assert.equal(pick.querySelector('[data-outbox-add-user="u2"]'), null, 'existing recipient رضا اسدی should not be in addable list');

  pick.querySelector('[data-outbox-add-user="u3"]').click();
  pick.querySelector('#outbox-target-confirm').click();
  assert.ok(h.doc.querySelector('#pvchips [data-f="outboxTarget"]').textContent.includes('رضا اسدی + ۱ نفر'));

  h.doc.getElementById('submit').click();
  await new Promise(r => setTimeout(r, 25));

  const addReq = h.requests.find(r => r.url.endsWith('/team/delegations/add-members') && r.method === 'POST');
  assert.ok(addReq, 'should upgrade single delegation to batch via /team/delegations/add-members');
  assert.equal(addReq.body.delegationId, 'out-reza-1');
  assert.deepEqual(addReq.body.userIds, ['u3']);
  assert.equal(h.eval('TEAM.outbox.length'), 2);
  assert.equal(h.eval('TEAM.outbox[0].batchId'), 'batch-upgraded-1');
  assert.equal(h.eval('TEAM.outbox[1].batchId'), 'batch-upgraded-1');
  assert.ok(h.doc.getElementById('toast').textContent.includes('اضافه شد'));
});

test('editing personal task allows delegating to teammate (move or keep self)', async () => {
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'مدیر' },
      token: 'tok-1',
      teams: [{ id: 't1', name: 'مدیریت', createdBy: 'u1', members: [{ userId: 'u1', displayName: 'مدیر' }, { userId: 'u2', displayName: 'محمد' }] }],
      teammates: [{ userId: 'u2', displayName: 'محمد', teamId: 't1', teamName: 'مدیریت' }],
      inbox: [],
      outbox: [],
    },
    fetchImpl: async (url, opts = {}) => {
      if (url.endsWith('/team/delegations') && opts.method === 'POST') {
        const body = opts.body ? JSON.parse(opts.body) : {};
        return {
          ok: true,
          status: 201,
          async json() {
            return {
              delegation: {
                id: 'del-new-' + Date.now(),
                teamId: 't1',
                teamName: 'مدیریت',
                fromUserId: 'u1',
                fromName: 'مدیر',
                toUserId: body.toUserId,
                toName: 'محمد',
                title: body.title,
                note: body.note || '',
                date: body.date,
                time: body.time,
                slot: body.slot,
                priority: body.priority,
                status: 'pending',
              },
            };
          },
        };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 15));
  h.eval(`
    S.space = 'work';
    S.tasks = [
      { id: 701, title: 'آماده‌سازی قرارداد', c: 4, p: 1, s: 1, date: '2026-12-20', time: '10:00', done: false, meta: { domain: 'work' } },
      { id: 702, title: 'جلسه هماهنگی', c: 4, p: 1, s: 1, date: '2026-12-20', time: '12:00', done: false, meta: { domain: 'work' } },
    ];
    render();
  `);

  // 1. Move task 701 to محمد (without خودم هم هستم)
  h.eval(`openSheet(701);`);
  const assigneeChip = h.doc.querySelector('#pvchips [data-f="assignee"]');
  assert.ok(assigneeChip, 'personal task edit sheet should render برای خودم chip');
  assigneeChip.click();
  const pick = h.doc.getElementById('pick');
  pick.querySelector('[data-assignee-idx="0"]').click();
  pick.querySelector('#assignee-confirm').click();
  assert.ok(h.doc.querySelector('#pvchips [data-f="includeSelf"]'), 'should show خودم هم هستم toggle');
  h.doc.getElementById('submit').click();
  await new Promise(r => setTimeout(r, 25));
  assert.equal(h.eval('byId(701)'), undefined, 'moved task should be removed from S.tasks');
  assert.equal(h.eval('TEAM.outbox.length'), 1);
  assert.equal(h.eval('TEAM.outbox[0].title'), 'آماده‌سازی قرارداد');

  // 2. Delegate task 702 to محمد AND keep self
  h.eval(`openSheet(702);`);
  h.doc.querySelector('#pvchips [data-f="assignee"]').click();
  pick.querySelector('[data-assignee-idx="0"]').click();
  pick.querySelector('#assignee-confirm').click();
  h.doc.querySelector('#pvchips [data-f="includeSelf"]').click();
  h.doc.getElementById('submit').click();
  await new Promise(r => setTimeout(r, 25));
  assert.ok(h.eval('byId(702)'), 'task with خودم هم هستم should stay in S.tasks');
  assert.equal(h.eval('TEAM.outbox.length'), 2);
});

test('pairwise daily priority comparison excludes timed/blocked tasks, supports undo, saves order, updates rank badges and advisor proposal', () => {
  const h = createUiHarness();
  h.eval(`
    const today = TODAY();
    S.space = 'work';
    S.tasks = [
      { id: 801, title: 'کار الف', c: 4, p: 1, s: 1, date: today, done: false, meta: { domain: 'work' } },
      { id: 802, title: 'کار ب', c: 4, p: 1, s: 1, date: today, done: false, meta: { domain: 'work' } },
      { id: 803, title: 'کار ج', c: 4, p: 1, s: 1, date: today, done: false, meta: { domain: 'work' } },
      { id: 804, title: 'جلسه ساعت‌دار', c: 4, p: 1, s: 1, date: today, time: '23:00', done: false, meta: { domain: 'work' } },
      { id: 805, title: 'کار مسدود', c: 4, p: 1, s: 1, date: today, done: false, meta: { domain: 'work', prerequisites: [{ kind: 'task', id: 801, title: 'کار الف' }] } },
    ];
    S.tab = 0;
    render();
  `);

  const prioBtn = h.doc.querySelector('[data-act="prioritizeToday"]');
  assert.ok(prioBtn, 'advisor home should show prioritizeToday button');
  assert.ok(prioBtn.textContent.includes('۳'), 'should count 3 untimed unblocked tasks');
  prioBtn.click();

  const pick = h.doc.getElementById('pick');
  assert.equal(pick.classList.contains('show'), true);
  assert.ok(pick.querySelector('.bx').innerHTML.includes('۱ کار ساعت‌دار'));
  assert.ok(pick.querySelector('.bx').innerHTML.includes('۱ کار منتظر پیش‌نیاز'));

  // Always pick whichever card wants higher rank: put کار ج (#803) > کار ب (#802) > کار الف (#801)
  const wanted = ['کار ج', 'کار ب', 'کار الف'];
  const rankOf = title => wanted.indexOf(title.trim());
  for (let i = 0; i < 6; i++) {
    const applyBtn = pick.querySelector('#priority-apply');
    if (applyBtn) break;
    const cand = pick.querySelector('[data-priority-pick="candidate"]');
    const pivot = pick.querySelector('[data-priority-pick="pivot"]');
    const candTitle = cand.querySelector('b').textContent;
    const pivotTitle = pivot.querySelector('b').textContent;
    if (i === 0) {
      // Pick wrong once and test undo!
      pivot.click();
      pick.querySelector('#priority-undo').click();
    }
    if (rankOf(candTitle) < rankOf(pivotTitle)) cand.click();
    else pivot.click();
  }

  assert.ok(pick.querySelector('#priority-apply'), 'should reach result screen');
  pick.querySelector('#priority-apply').click();
  assert.equal(pick.classList.contains('show'), false);

  // Saved rank order is reflected in advisor proposal (#1 = کار ج) and rank-ordered badges on remaining cards
  assert.ok(h.doc.querySelector('.advisor-proposal h2').textContent.includes('کار ج'));
  assert.ok(h.doc.querySelector('.advisor-proposal span').textContent.includes('۰۱'));
  assert.ok(h.doc.getElementById('view').innerHTML.includes('rank-ordered'));
  assert.equal(h.eval('dailyPriorityRank(byId(803))'), 1);
  assert.equal(h.eval('dailyPriorityRank(byId(802))'), 2);
  assert.equal(h.eval('dailyPriorityRank(byId(801))'), 3);
  assert.equal(h.eval('dailyPriorityRank(byId(804))'), null);

  // Verify repeating task rank does NOT leak onto tomorrow and numbering is strictly sequential per day
  h.eval(`
    const tomorrow = addDays(TODAY(), 1);
    S.tasks.push({ id: 806, title: 'تکرار روزانه', c: 4, p: 1, s: 1, date: TODAY(), rep: 'هر روز', done: false, meta: { domain: 'work' } });
    S.tasks.push({ id: 807, title: 'کار فردا', c: 4, p: 1, s: 1, date: tomorrow, done: false, meta: { domain: 'work' } });
    saveDailyPriorityOrder(['803@' + TODAY(), '802@' + TODAY(), '806@' + TODAY(), '801@' + TODAY()], TODAY());
    render();
  `);
  assert.equal(h.eval(`dailyPriorityRank({ id: 806, key: addDays(TODAY(), 1), date: addDays(TODAY(), 1), time: null, rep: 'هر روز' })`), null, 'today rank must not leak onto tomorrow repeating occurrence');
  const nextHtml = h.eval(`advisorFollowingList(TODAY(), instOn(TODAY(), tasksInSpace()), [], byId(803), new Set())`);
  const todayPart = nextHtml.split('<h3>')[1] || '';
  const tomorrowPart = nextHtml.split('<h3>')[2] || '';
  const ranks = html => [...html.matchAll(/class="rank[^"]*">([^<]+)<\/span>/g)].map(m => m[1]);
  assert.deepEqual(ranks(todayPart), ['۰۲', '۰۳', '۰۴', '۰۵', '۰۶'], 'today should be strictly sequential with zero duplicates');
  assert.deepEqual(ranks(tomorrowPart), ['۰۱'], 'tomorrow must restart cleanly at ۰۱');
});

test('clearing draft manually after voice recording prevents old transcript from prepending to next recording', async () => {
  const sessions = [];
  class FakeSpeechRecognition {
    start() { sessions.push(this); }
    stop() { if (this.onend) this.onend(); }
    abort() {}
  }
  const h = createUiHarness({
    extraContext: {
      SpeechRecognition: FakeSpeechRecognition,
    },
  });
  h.eval('openSheet();');
  const mic = h.doc.getElementById('voice-input');
  const draft = h.doc.getElementById('draft');

  // 1. First recording populates draft and extracted time
  mic.click();
  const s1 = sessions.at(-1);
  s1.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'تماس با علی ساعت ۱۵' }], { isFinal: true })] });
  mic.click();
  assert.equal(draft.value, 'تماس با علی');
  assert.equal(h.eval('S.pv.time'), '15:00');
  assert.ok(h.eval('S.sheetRawInput').includes('تماس با علی'));

  // 2. User manually clears draft
  draft.value = '';
  draft.dispatchEvent('input');
  assert.equal(h.eval('S.sheetRawInput'), '');
  assert.equal(h.eval('S.pv.time'), null);

  // 3. Second recording must NOT prepend the old transcript
  mic.click();
  const s2 = sessions.at(-1);
  s2.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'ارسال گزارش مالی' }], { isFinal: true })] });
  mic.click();
  assert.equal(draft.value, 'ارسال گزارش مالی');
  assert.equal(h.eval('S.pv.time'), null);
});

test('delegated inbox task can be forwarded to another teammate and waits for completion via prerequisite link', async () => {
  let forwardedDone = false;
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'حسینی' },
      token: 'tok-1',
      teams: [{
        id: 't1',
        name: 'AI',
        createdBy: 'u2',
        members: [
          { userId: 'u1', displayName: 'حسینی' },
          { userId: 'u2', displayName: 'مدیر' },
          { userId: 'u3', displayName: 'عباسی' },
        ],
      }],
      teammates: [
        { userId: 'u2', displayName: 'مدیر', teamId: 't1', teamName: 'AI' },
        { userId: 'u3', displayName: 'عباسی', teamId: 't1', teamName: 'AI' },
      ],
      inbox: [{
        id: 'in-fwd-1',
        teamId: 't1',
        teamName: 'AI',
        fromUserId: 'u2',
        fromName: 'مدیر',
        toUserId: 'u1',
        toName: 'حسینی',
        title: 'تهیه داشبورد فروش',
        note: 'برای جلسه دوشنبه',
        date: '2026-12-20',
        time: '14:00',
        slot: 1,
        priority: 2,
        status: 'pending',
      }],
      outbox: [],
    },
    fetchImpl: async (url, opts = {}) => {
      if (url.endsWith('/team/delegations') && opts.method === 'POST') {
        const body = opts.body ? JSON.parse(opts.body) : {};
        return {
          ok: true,
          status: 201,
          async json() {
            return {
              delegation: {
                id: 'out-fwd-99',
                teamId: 't1',
                teamName: 'AI',
                fromUserId: 'u1',
                fromName: 'حسینی',
                toUserId: body.toUserId,
                toName: 'عباسی',
                title: body.title,
                note: body.note || '',
                date: body.date,
                time: body.time,
                slot: body.slot,
                priority: body.priority,
                status: 'pending',
              },
            };
          },
        };
      }
      if (url.endsWith('/team/delegations') && (!opts.method || opts.method === 'GET')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              inbox: [{
                id: 'in-fwd-1',
                teamId: 't1',
                teamName: 'AI',
                fromUserId: 'u2',
                fromName: 'مدیر',
                toUserId: 'u1',
                toName: 'حسینی',
                title: 'تهیه داشبورد فروش',
                note: 'برای جلسه دوشنبه',
                date: '2026-12-20',
                time: '14:00',
                slot: 1,
                priority: 2,
                status: 'pending',
              }],
              outbox: [{
                id: 'out-fwd-99',
                teamId: 't1',
                teamName: 'AI',
                fromUserId: 'u1',
                fromName: 'حسینی',
                toUserId: 'u3',
                toName: 'عباسی',
                title: 'تهیه داشبورد فروش',
                note: 'برای جلسه دوشنبه',
                date: '2026-12-20',
                time: '14:00',
                slot: 1,
                priority: 2,
                status: forwardedDone ? 'done' : 'pending',
              }],
            };
          },
        };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 15));
  h.eval(`S.space = 'work'; S.tab = 0; render();`);
  h.eval(`openSheet('del-in-fwd-1');`);
  const pick = h.doc.getElementById('pick');
  const fwdBtn = pick.querySelector('#delegated-forward');
  assert.ok(fwdBtn, 'delegated task picker should show ارجاع به هم‌تیمی دیگر button');
  fwdBtn.click();

  // Sheet pre-fills title/note/time and opens assignee picker immediately
  assert.equal(h.doc.getElementById('ov').classList.contains('show'), true);
  assert.equal(h.doc.getElementById('draft').value, 'تهیه داشبورد فروش');
  assert.equal(h.doc.getElementById('submit').textContent, 'ارجاع کار');
  assert.equal(pick.classList.contains('show'), true);

  // Pick عباسی (index 1) and submit
  pick.querySelector('[data-assignee-idx="1"]').click();
  pick.querySelector('#assignee-confirm').click();
  h.doc.getElementById('submit').click();
  await new Promise(r => setTimeout(r, 25));

  const postReq = h.requests.find(r => r.url.endsWith('/team/delegations') && r.method === 'POST');
  assert.ok(postReq, 'should POST forwarded delegation');
  assert.equal(postReq.body.toUserId, 'u3');
  assert.equal(postReq.body.title, 'تهیه داشبورد فروش');
  assert.equal(h.eval(`graphReadiness(byId('del-in-fwd-1')).blocked`), true, 'received task should wait on forwarded delegation');

  // When عباسی completes it and syncTeamData runs, received task auto-unlocks
  forwardedDone = true;
  await h.eval(`syncTeamData()`);
  assert.equal(h.eval(`graphReadiness(byId('del-in-fwd-1')).blocked`), false);
});

test('cross-team meeting delegation selects teammates across multiple teams, deduplicates userId, and creates 1 personal copy', async () => {
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'مدیر' },
      token: 'tok-1',
      teams: [
        { id: 't1', name: 'AI', createdBy: 'u1', members: [{ userId: 'u1', displayName: 'مدیر' }, { userId: 'u2', displayName: 'عباسی' }, { userId: 'u3', displayName: 'فاضلی' }] },
        { id: 't2', name: 'مدیریت', createdBy: 'u1', members: [{ userId: 'u1', displayName: 'مدیر' }, { userId: 'u4', displayName: 'حائری' }] },
      ],
      teammates: [
        { userId: 'u2', displayName: 'عباسی', teamId: 't1', teamName: 'AI' },
        { userId: 'u3', displayName: 'فاضلی', teamId: 't1', teamName: 'AI' },
        { userId: 'u4', displayName: 'حائری', teamId: 't2', teamName: 'مدیریت' },
      ],
      teamProjects: [{ id: 'tp-ai', teamId: 't1', teamName: 'AI', name: 'پروژه AI', color: '#b5da32' }],
      inbox: [],
      outbox: [],
    },
    fetchImpl: async (url, opts = {}) => {
      if (url.endsWith('/team/delegations') && opts.method === 'POST') {
        const body = opts.body ? JSON.parse(opts.body) : {};
        const targets = body.toUserIds || [body.toUserId];
        return {
          ok: true,
          status: 201,
          async json() {
            const delegations = targets.map((uid, idx) => ({
              id: `d-${body.teamId}-${uid}-${idx}`,
              batchId: targets.length > 1 ? `b-${body.teamId}` : null,
              teamId: body.teamId,
              teamName: body.teamId === 't1' ? 'AI' : 'مدیریت',
              fromUserId: 'u1',
              fromName: 'مدیر',
              toUserId: uid,
              toName: uid,
              title: body.title,
              note: body.note || '',
              date: body.date,
              time: body.time,
              slot: body.slot,
              priority: body.priority,
              projectId: body.projectId || null,
              status: 'pending',
            }));
            return {
              batchId: targets.length > 1 ? `b-${body.teamId}` : null,
              delegations,
              delegation: delegations[0],
            };
          },
        };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 15));
  h.eval(`S.space = 'work'; openSheet();`);
  const draft = h.doc.getElementById('draft');
  draft.value = 'جلسه هماهنگی بین‌تیمی';
  draft.dispatchEvent('input');

  // Open assignee picker and select 2 members from AI + 1 member from مدیریت
  h.doc.querySelector('#pvchips [data-f="assignee"]').click();
  const pick = h.doc.getElementById('pick');
  pick.querySelector('[data-assignee-idx="0"]').click(); // عباسی (AI)
  pick.querySelector('[data-assignee-idx="1"]').click(); // فاضلی (AI)
  pick.querySelector('[data-assignee-idx="2"]').click(); // حائری (مدیریت)
  assert.ok(pick.querySelector('#assignee-confirm').textContent.includes('۳ نفر'));
  assert.ok(pick.querySelector('#assignee-confirm').textContent.includes('۲ تیم'));
  pick.querySelector('#assignee-confirm').click();

  assert.ok(h.doc.querySelector('#pvchips [data-f="assignee"]').textContent.includes('۳ نفر (۲ تیم)'));
  // Attach AI team project and toggle خودم هم هستم
  h.eval(`S.sheetTeamProject = TEAM.teamProjects[0]; S.sheetProjectManual = true; S.sheetIncludeSelf = true; updatePv();`);

  h.doc.getElementById('submit').click();
  await new Promise(r => setTimeout(r, 30));

  const posts = h.requests.filter(r => r.url.endsWith('/team/delegations') && r.method === 'POST');
  assert.equal(posts.length, 2, 'should send one delegation request per team');
  const aiPost = posts.find(p => p.body.teamId === 't1');
  const mgmtPost = posts.find(p => p.body.teamId === 't2');
  assert.deepEqual(aiPost.body.toUserIds, ['u2', 'u3']);
  assert.equal(aiPost.body.projectId, 'tp-ai', 'AI projectId should only be sent to AI team');
  assert.equal(mgmtPost.body.toUserId, 'u4');
  assert.equal(mgmtPost.body.projectId, undefined, 'AI projectId must not leak to مدیریت team');
  assert.equal(h.eval('S.tasks.length'), 1, 'includeSelf should create exactly 1 personal copy');
  assert.ok(h.doc.getElementById('toast').textContent.includes('۲ تیم'));
});

test('Phase 1 outbox safety: delegationLink removes only linked undone copy, preserves done/unrelated tasks, dirty batch patch, no-op guard, and partial-failure toast', async () => {
  let failAddMembers = false;
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'مدیر' },
      token: 'tok-1',
      teams: [{ id: 't1', name: 'فنی', createdBy: 'u1', members: [{ userId: 'u1', displayName: 'مدیر' }, { userId: 'u2', displayName: 'رضا' }, { userId: 'u3', displayName: 'علی' }, { userId: 'u4', displayName: 'محمد' }] }],
      teammates: [
        { userId: 'u2', displayName: 'رضا', teamId: 't1', teamName: 'فنی' },
        { userId: 'u3', displayName: 'علی', teamId: 't1', teamName: 'فنی' },
        { userId: 'u4', displayName: 'محمد', teamId: 't1', teamName: 'فنی' },
      ],
      outbox: [
        { id: 'b-1', batchId: 'batch-1', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u2', toName: 'رضا', title: 'بررسی باگ', note: '', date: '2026-12-22', time: '10:00', slot: 0, priority: 2, status: 'pending' },
        { id: 'b-2', batchId: 'batch-1', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u3', toName: 'علی', title: 'بررسی باگ', note: '', date: '2026-12-22', time: '14:00', slot: 1, priority: 2, status: 'pending' },
      ],
    },
    fetchImpl: async (url, opts = {}) => {
      if (url.endsWith('/team/delegations/batch/batch-1') && opts.method === 'PATCH') {
        const body = JSON.parse(opts.body || '{}');
        return { ok: true, status: 200, async json() { return { batchId: 'batch-1', delegations: [
          { id: 'b-1', batchId: 'batch-1', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u2', toName: 'رضا', title: body.title || 'بررسی باگ', note: '', date: '2026-12-22', time: '10:00', slot: 0, priority: 2, status: 'pending' },
          { id: 'b-2', batchId: 'batch-1', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u3', toName: 'علی', title: body.title || 'بررسی باگ', note: '', date: '2026-12-22', time: '14:00', slot: 1, priority: 2, status: 'pending' },
        ] }; } };
      }
      if (url.endsWith('/team/delegations/add-members') && opts.method === 'POST') {
        if (failAddMembers) return { ok: false, status: 500, async json() { return { error: 'server_error' }; } };
        return { ok: true, status: 201, async json() { return { batchId: 'batch-1', added: [], delegations: [] }; } };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 15));
  // Add an UNRELATED task with the SAME title/date/time + a LINKED undone task
  h.eval(`
    S.tasks = [
      { id: 10, title: 'بررسی باگ', c: 4, p: 1, s: 0, date: '2026-12-22', time: '10:00', done: false, meta: {} },
      { id: 20, title: 'بررسی باگ', c: 4, p: 1, s: 0, date: '2026-12-22', time: '10:00', done: false, meta: { delegationLink: { kind: 'batch', id: null, batchId: 'batch-1', teamId: 't1' } } }
    ];
    S.tab = 10; render();
  `);

  // 1. No-op save sends ZERO PATCH requests
  h.doc.querySelector('[data-act="outboxBatchDetail"][data-id="batch-1"]').click();
  h.doc.getElementById('pick').querySelector('#obs-batch-edit').click();
  h.doc.getElementById('submit').click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(h.requests.filter(r => r.method === 'PATCH').length, 0, 'no-op edit must not PATCH');
  assert.ok(h.doc.getElementById('toast').textContent.includes('تغییری ثبت نشد'));

  // 2. Title-only edit sends ONLY { title } (must NOT send date/time/slot!) + unchecking self removes ONLY linked #20 and keeps unrelated #10!
  h.doc.querySelector('[data-act="outboxBatchDetail"][data-id="batch-1"]').click();
  h.doc.getElementById('pick').querySelector('#obs-batch-edit').click();
  assert.equal(h.eval('S.editOutbox.selfTaskId'), 20, 'must match linked task #20, not unrelated #10');
  h.doc.getElementById('draft').value = 'بررسی باگ اصلی';
  h.eval(`S.pv.title = 'بررسی باگ اصلی'; S.sheetIncludeSelf = false;`);
  h.doc.getElementById('submit').click();
  await new Promise(r => setTimeout(r, 25));

  const patchReq = h.requests.find(r => r.url.endsWith('/team/delegations/batch/batch-1') && r.method === 'PATCH');
  assert.deepEqual(patchReq.body, { title: 'بررسی باگ اصلی' }, 'must send dirty-only patch without date/time/slot');
  assert.deepEqual(JSON.parse(h.eval('JSON.stringify(S.tasks.map(t => t.id))')), [10], 'must keep unrelated task #10 and delete linked undone task #20');

  // 3. Partial-success failure toast must NOT be overwritten by success toast
  failAddMembers = true;
  h.doc.querySelector('[data-act="outboxBatchDetail"][data-id="batch-1"]').click();
  h.doc.getElementById('pick').querySelector('#obs-batch-edit').click();
  h.eval(`S.editOutbox.extraRecipients = [{ userId: 'u4', displayName: 'محمد', teamId: 't1', teamName: 'فنی' }];`);
  h.doc.getElementById('submit').click();
  await new Promise(r => setTimeout(r, 25));
  assert.ok(h.doc.getElementById('toast').textContent.includes('انجام نشد'), 'partial failure toast must stay visible, got: ' + h.doc.getElementById('toast').textContent + ' | reqs: ' + JSON.stringify(h.requests.map(r => [r.method, r.url])));

  // 4. Done linked self task must NEVER be auto-deleted on uncheck
  h.eval(`S.tasks.push({ id: 30, title: 'بررسی باگ اصلی', c: 4, p: 1, s: 0, date: '2026-12-22', time: '10:00', done: true, meta: { delegationLink: { kind: 'batch', id: null, batchId: 'batch-1', teamId: 't1' } } });`);
  h.doc.querySelector('[data-act="outboxBatchDetail"][data-id="batch-1"]').click();
  h.doc.getElementById('pick').querySelector('#obs-batch-edit').click();
  h.eval(`S.sheetIncludeSelf = false;`);
  h.doc.getElementById('submit').click();
  await new Promise(r => setTimeout(r, 25));
  assert.deepEqual(JSON.parse(h.eval('JSON.stringify(S.tasks.map(t => t.id))')), [10, 30], 'completed linked personal task #30 must be preserved');
  assert.ok(h.doc.getElementById('toast').textContent.includes('حفظ شد'));
});

test('Phase 2 outbox UX: separate message-only vs reschedule proposal (accept/reject/other), no TODAY() overwrite, per-member menu, and done completedAt', async () => {
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'مدیر' },
      token: 'tok-1',
      teams: [{ id: 't1', name: 'فنی', createdBy: 'u1', members: [{ userId: 'u1', displayName: 'مدیر' }, { userId: 'u2', displayName: 'رضا' }, { userId: 'u3', displayName: 'علی' }] }],
      outbox: [
        // 1. Note-only message on dateless task (must show دیده شد, NOT overwrite date with TODAY())
        { id: 'm-1', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u2', toName: 'رضا', title: 'بررسی سرور', note: '', date: null, time: null, slot: 1, priority: 2, status: 'pending', rescheduleDate: null, rescheduleTime: null, rescheduleNote: 'منتظر دسترسی هستم' },
        // 2. Real reschedule proposal
        { id: 'r-1', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u2', toName: 'رضا', title: 'جلسه بررسی', note: '', date: '2026-12-22', time: '10:00', slot: 0, priority: 2, status: 'pending', rescheduleDate: '2026-12-24', rescheduleTime: '15:00', rescheduleNote: 'فردا نیستم' },
        // 3. Batch where member is in_progress
        { id: 'bm-1', batchId: 'bg-1', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u2', toName: 'رضا', title: 'تست نهایی', note: '', date: '2026-12-22', time: '11:00', slot: 0, priority: 2, status: 'in_progress' },
        { id: 'bm-2', batchId: 'bg-1', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u3', toName: 'علی', title: 'تست نهایی', note: '', date: '2026-12-22', time: '11:00', slot: 0, priority: 2, status: 'done', completedAt: '2026-12-22T09:30:00.000Z' },
      ],
    },
    fetchImpl: async (url, opts = {}) => {
      if (opts.method === 'PATCH' && url.includes('/team/delegations/')) {
        const body = JSON.parse(opts.body || '{}');
        const id = url.split('/').pop();
        return { ok: true, status: 200, async json() { return { delegation: { id, teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u2', toName: 'رضا', title: 'ok', date: body.date ?? null, time: body.time ?? null, slot: body.slot ?? 1, priority: 2, status: 'pending' } }; } };
      }
      if (opts.method === 'DELETE' && url.endsWith('/team/delegations/bm-1')) {
        return { ok: true, status: 200, async json() { return { ok: true, id: 'bm-1' }; } };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 15));
  h.eval(`S.tab = 10; render();`);
  const viewHtml = h.doc.getElementById('view').innerHTML;
  assert.match(viewHtml, /پیام جدید/);
  assert.match(viewHtml, /<b>رضا:<\/b> منتظر دسترسی هستم/);
  assert.match(viewHtml, /دیده شد/);
  assert.match(viewHtml, /پذیرش/);
  assert.match(viewHtml, /رد/);
  assert.match(viewHtml, /زمان دیگر/);

  // Dismiss note-only message -> must NOT send date/TODAY()
  h.doc.querySelector('[data-act="outboxDismissNote"][data-id="m-1"]').click();
  await new Promise(r => setTimeout(r, 20));
  const dismissPatch = h.requests.find(r => r.url.endsWith('/team/delegations/m-1') && r.method === 'PATCH');
  assert.deepEqual(dismissPatch.body, { clearReschedule: true, rescheduleDecision: 'seen' });

  // Reject reschedule proposal -> clears reschedule with rejected decision without changing date
  h.doc.querySelector('[data-act="outboxRejectReschedule"][data-id="r-1"]').click();
  await new Promise(r => setTimeout(r, 20));
  const rejectPatch = h.requests.find(r => r.url.endsWith('/team/delegations/r-1') && r.method === 'PATCH');
  assert.deepEqual(rejectPatch.body, { clearReschedule: true, rescheduleDecision: 'rejected' });

  // Batch detail sheet shows done completedAt, and tapping in_progress member opens member menu with warning
  h.doc.querySelector('[data-act="outboxBatchDetail"][data-id="bg-1"]').click();
  const pick = h.doc.getElementById('pick');
  assert.match(pick.querySelector('.bx').innerHTML, /انجام:/);
  pick.querySelector('[data-obs-member="bm-1"]').click();
  pick.querySelector('#outbox-member-del').click();
  assert.match(pick.querySelector('.bx').innerHTML, /شروع کرده است/);
  pick.querySelector('#outbox-delete-confirm').click();
  await new Promise(r => setTimeout(r, 20));
  assert.ok(h.requests.some(r => r.method === 'DELETE' && r.url.endsWith('/team/delegations/bm-1')));
  assert.equal(h.eval("TEAM.outbox.some(d => d.id === 'bm-2')"), true, 'other batch member must remain intact');
});

test('Phase 3 outbox management: smart sort, per-member overdue badge, filters/search, collapsible done archive, and menu attention badge', async () => {
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'مدیر' },
      token: 'tok-1',
      teams: [
        { id: 't1', name: 'فنی', createdBy: 'u1', members: [{ userId: 'u1', displayName: 'مدیر' }, { userId: 'u2', displayName: 'رضا' }] },
        { id: 't2', name: 'فروش', createdBy: 'u1', members: [{ userId: 'u1', displayName: 'مدیر' }, { userId: 'u3', displayName: 'سارا' }] },
      ],
      outbox: [
        { id: 'd-future', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u2', toName: 'رضا', title: 'کار آینده', date: '2099-01-10', time: null, slot: 1, priority: 2, status: 'pending' },
        { id: 'd-done', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u2', toName: 'رضا', title: 'آرشیو قدیمی', date: '2026-12-01', time: null, slot: 1, priority: 2, status: 'done', completedAt: '2026-12-02T08:00:00.000Z' },
        { id: 'd-late', teamId: 't2', teamName: 'فروش', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u3', toName: 'سارا', title: 'پیگیری معوق', date: '2020-01-01', time: null, slot: 1, priority: 2, status: 'pending' },
        { id: 'd-att', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u2', toName: 'رضا', title: 'پیشنهاد جدید', date: '2099-01-20', time: null, slot: 1, priority: 2, status: 'pending', rescheduleDate: '2099-01-21', rescheduleNote: 'یک روز بعد' },
        { id: 'd-today', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u2', toName: 'رضا', title: 'کار امروز', date: new Date().toISOString().slice(0, 10), time: null, slot: 1, priority: 2, status: 'in_progress' },
      ],
    },
  });

  await new Promise(r => setTimeout(r, 15));
  h.eval(`S.tab = 10; render();`);

  // Smart sort order: attention -> overdue -> today -> future
  const html = h.doc.getElementById('view').innerHTML;
  const idxAtt = html.indexOf('پیشنهاد جدید');
  const idxLate = html.indexOf('پیگیری معوق');
  const idxToday = html.indexOf('کار امروز');
  const idxFuture = html.indexOf('کار آینده');
  assert.ok(idxAtt < idxLate && idxLate < idxToday && idxToday < idxFuture, 'smart sort order must be attention -> overdue -> today -> future');
  assert.match(html, /عقب‌افتاده/);
  assert.match(html, /outbox-done-archive/);
  assert.match(html, /آرشیو قدیمی/, 'done item remains accessible in collapsible archive');

  // Menu badge counts ONLY attention items (1), NOT total pending (4)
  assert.equal(h.eval('outboxAttentionCount()'), 1);

  // Filter sheet: status -> overdue shows only پیگیری معوق + removable active tag
  h.doc.querySelector('[data-act="outboxOpenFilters"]').click();
  const fPick = h.doc.getElementById('pick');
  assert.equal(fPick.classList.contains('show'), true);
  fPick.querySelector('[data-fs-status="overdue"]').click();
  fPick.querySelector('#outbox-filter-apply').click();
  const overdueHtml = h.doc.getElementById('view').innerHTML;
  assert.match(overdueHtml, /پیگیری معوق/);
  assert.match(overdueHtml, /outbox-active-tag/);
  assert.doesNotMatch(overdueHtml, /کار آینده/);

  // Team filter via filter sheet resets status and filters by فروش
  h.eval(`S.outboxFilter = 'all'; S.outboxTeam = 't2'; render();`);
  const teamHtml = h.doc.getElementById('view').innerHTML;
  assert.match(teamHtml, /پیگیری معوق/);
  assert.doesNotMatch(teamHtml, /پیشنهاد جدید/);

  // Person filter (single compact chip strip — no duplicate select dropdown!)
  h.eval(`S.outboxTeam = ''; render();`);
  assert.match(h.doc.getElementById('view').innerHTML, /outbox-person-chips/);
  assert.doesNotMatch(h.doc.getElementById('view').innerHTML, /outbox-person-filter/);
  h.doc.querySelector('[data-outbox-person="u3"]').click();
  const personHtml = h.doc.getElementById('view').innerHTML;
  assert.match(personHtml, /پیگیری معوق/);
  assert.doesNotMatch(personHtml, /پیشنهاد جدید/);
  h.eval(`S.outboxPerson = '';`);

  // Collapsible search toggle reveals #outbox-search and auto-expands done archive
  h.doc.querySelector('[data-act="outboxToggleSearch"]').click();
  assert.ok(h.doc.getElementById('outbox-search'));
  h.eval(`S.outboxTeam = ''; S.outboxQuery = 'آرشیو قدیمی'; render();`);
  const searchHtml = h.doc.getElementById('view').innerHTML;
  assert.match(searchHtml, /outbox-done-archive"[^>]*open/);
  assert.match(searchHtml, /آرشیو قدیمی/);
});

test('Phase 4 outbox UX: nudge single/batch, cooldown state, lastNudgedAt display, and overflow delete menu', async () => {
  const recentIso = new Date().toISOString();
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'مدیر' },
      token: 'tok-1',
      teams: [{ id: 't1', name: 'فنی', createdBy: 'u1', members: [{ userId: 'u1', displayName: 'مدیر' }, { userId: 'u2', displayName: 'رضا' }] }],
      outbox: [
        { id: 'n-1', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u2', toName: 'رضا', title: 'ارسال گزارش', date: '2026-12-22', priority: 2, status: 'pending', lastNudgedAt: null },
        { id: 'n-2', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u2', toName: 'رضا', title: 'بررسی سرور', date: '2026-12-22', priority: 2, status: 'pending', lastNudgedAt: recentIso },
      ],
    },
    fetchImpl: async (url, opts = {}) => {
      if (url.endsWith('/team/delegations/nudge') && opts.method === 'POST') {
        const body = JSON.parse(opts.body || '{}');
        return { ok: true, status: 200, async json() { return { ok: true, skippedCount: 0, nudged: [{ id: body.delegationId }], delegations: [{ id: body.delegationId, teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u2', toName: 'رضا', title: 'ارسال گزارش', date: '2026-12-22', priority: 2, status: 'pending', lastNudgedAt: recentIso }] }; } };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 15));
  h.eval(`S.tab = 10; render();`);
  const listHtml = h.doc.getElementById('view').innerHTML;
  assert.doesNotMatch(listHtml, /outbox-nudge-btn/, 'nudge buttons should live inside detail sheet, not cluttering list');

  // Recently nudged item shows cooldown + timestamp inside detail sheet
  h.doc.querySelector('[data-act="outboxDetail"][data-id="n-2"]').click();
  const pick = h.doc.getElementById('pick');
  const detailHtml = pick.querySelector('.bx').innerHTML;
  assert.match(detailHtml, /یادآوری شد/, 'recently nudged card should show cooldown label in detail sheet');
  assert.match(detailHtml, /آخرین یادآوری/, 'recently nudged card should display timestamp in detail sheet');
  assert.ok(pick.querySelector('#obs-del'), 'delete button should live inside detail sheet');

  // Active item can be nudged from its detail sheet
  h.doc.querySelector('[data-act="outboxDetail"][data-id="n-1"]').click();
  pick.querySelector('#obs-nudge').click();
  await new Promise(r => setTimeout(r, 20));
  const nudgeReq = h.requests.find(r => r.url.endsWith('/team/delegations/nudge') && r.method === 'POST');
  assert.deepEqual(nudgeReq.body, { delegationId: 'n-1' });
  assert.ok(h.eval("TEAM.outbox.find(d => d.id === 'n-1').lastNudgedAt"));
});

test('assignee picker includes self checkbox so user can assign a task to themselves + 1 teammate', async () => {
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'یحیی' },
      token: 'tok-1',
      teams: [{ id: 't1', name: 'مدیریت', createdBy: 'u1', members: [{ userId: 'u1', displayName: 'یحیی' }, { userId: 'u2', displayName: 'رضا' }] }],
      teammates: [{ userId: 'u2', displayName: 'رضا', teamId: 't1', teamName: 'مدیریت' }],
      outbox: [],
    },
    fetchImpl: async (url, opts = {}) => {
      if (url.endsWith('/team/delegations') && opts.method === 'POST') {
        const body = JSON.parse(opts.body || '{}');
        return { ok: true, status: 201, async json() { return { delegation: { id: 'd-self-1', teamId: 't1', teamName: 'مدیریت', fromUserId: 'u1', fromName: 'یحیی', toUserId: body.toUserId, toName: 'رضا', title: body.title, date: body.date, priority: 2, status: 'pending' } }; } };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 15));
  h.eval(`S.space = 'work'; openSheet();`);
  h.doc.getElementById('draft').value = 'جلسه برنامه ریزی';
  h.eval(`S.pv.title = 'جلسه برنامه ریزی'; S.pv.titleManual = true; updatePv();`);
  h.doc.querySelector('#pvchips [data-f="assignee"]').click();
  const pick = h.doc.getElementById('pick');
  assert.match(pick.querySelector('.bx').innerHTML, /خودم \(یحیی\)/);
  pick.querySelector('#assignee-self-check').click();
  pick.querySelector('[data-assignee-idx="0"]').click();
  assert.match(pick.querySelector('#assignee-confirm').textContent, /رضا و خودم/);
  pick.querySelector('#assignee-confirm').click();
  assert.equal(h.eval('S.sheetIncludeSelf'), true);
  assert.equal(h.eval('S.sheetAssignee.userId'), 'u2');

  h.doc.getElementById('submit').click();
  await new Promise(r => setTimeout(r, 25));
  assert.ok(h.requests.some(r => r.url.endsWith('/team/delegations') && r.method === 'POST' && r.body.toUserId === 'u2'));
  assert.equal(h.eval('S.tasks.length'), 1, 'should also create 1 personal copy linked to the delegation');
  assert.equal(h.eval('S.tasks[0].meta.delegationLink.id'), 'd-self-1');
});

test('v146 5-slot RTL bottom nav switches tabs, highlights calendar across 2/3/7, avoids duplicate mode bar, and syncs outbox badge', () => {
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'یحیی' },
      token: 'tok-1',
      teams: [{ id: 't1', name: 'مدیریت', members: [{ userId: 'u1', displayName: 'یحیی' }, { userId: 'u2', displayName: 'رضا' }] }],
      teammates: [{ userId: 'u2', displayName: 'رضا', teamId: 't1', teamName: 'مدیریت' }],
      outbox: [
        { id: 'att-1', teamId: 't1', teamName: 'مدیریت', fromUserId: 'u1', toUserId: 'u2', toName: 'رضا', title: 'بررسی', date: '2026-12-22', status: 'pending', rescheduleDate: '2026-12-23' },
      ],
    },
  });

  const navButtons = [...h.doc.querySelectorAll('nav button')];
  assert.equal(navButtons.length, 5);
  assert.deepEqual(
    navButtons.map(b => b.id || b.dataset.tab),
    ['0', '2', 'fab', '10', '12'],
  );
  assert.deepEqual(
    navButtons.map(b => b.children.filter(c => c.tagName === 'SPAN').slice(-1)[0]?.textContent),
    ['امروز', 'تقویم', 'کار تازه', 'ارجاع‌ها', 'گزارش روز'],
  );
  assert.equal(h.doc.querySelectorAll('nav svg.nav-ico').length, 4, 'all 4 non-FAB nav tabs must render Chika line SVG icons');

  const navBadge = h.doc.getElementById('nav-outbox-badge');
  assert.equal(navBadge.hidden, false);
  assert.equal(navBadge.textContent, '۱');
  assert.equal(h.doc.getElementById('menu-advisor'), null);
  assert.equal(h.doc.getElementById('menu-daily-report'), null);
  assert.equal(h.doc.getElementById('menu-outbox'), null);

  // Calendar tab highlights for week (2), month (3), and all tasks (7)
  const calBtn = h.doc.querySelector('nav button[data-tab="2"]');
  calBtn.click();
  assert.equal(h.eval('S.tab'), 2);
  assert.ok(calBtn.classList.contains('on'));
  assert.equal(h.doc.querySelectorAll('.cal-mode-bar').length, 1);

  // Switch to Month via calModeBar
  h.doc.querySelector('.cal-mode-bar [data-v="3"]').click();
  assert.equal(h.eval('S.tab'), 3);
  assert.ok(calBtn.classList.contains('on'));
  assert.equal(h.doc.querySelectorAll('.cal-mode-bar').length, 1);

  // Switch to All Tasks via calModeBar, including embedded monthView (taskMode=dates)
  h.doc.querySelector('.cal-mode-bar [data-v="7"]').click();
  assert.equal(h.eval('S.tab'), 7);
  assert.ok(calBtn.classList.contains('on'));
  assert.equal(h.doc.querySelectorAll('.cal-mode-bar').length, 1);
  h.eval(`S.taskMode = 'dates'; render();`);
  assert.equal(h.doc.querySelectorAll('.cal-mode-bar').length, 1, 'embedded monthView should not duplicate cal-mode-bar');

  // plannerPage should not render cal-mode-bar
  h.eval(`S.tab = 0; S.planPreview = true; render();`);
  assert.equal(h.doc.querySelectorAll('.cal-mode-bar').length, 0);

  // Daily report tab click
  const reportBtn = h.doc.querySelector('nav button[data-tab="12"]');
  reportBtn.click();
  assert.equal(h.eval('S.tab'), 12);
  assert.ok(reportBtn.classList.contains('on'));

  // CSS regression guard: bottom nav must stay visible and not be covered by legacy .home-add-task
  const css = fs.readFileSync('style.css', 'utf8');
  assert.doesNotMatch(css, /body\s*>\s*nav\s*\{\s*display\s*:\s*none/i, 'style.css must not hide body>nav');
  assert.match(css, /\.home-add-task\{[^}]*display:none!important/, 'legacy fixed .home-add-task must be hidden so it does not overlap nav');
  const navZ = Number(css.match(/\nnav\{[^}]*z-index:(\d+)/)?.[1]);
  const ovZ = Number(css.match(/#ov\{[^}]*z-index:(\d+)/)?.[1]);
  assert.ok(navZ > 0 && ovZ > navZ, `nav z-index (${navZ}) must stay below #ov z-index (${ovZ})`);
});

test('press-and-hold on #fab records voice and opens Add Task sheet populated on release', async () => {
  let lastSession = null;
  class FakeRecognition {
    constructor() {
      this.lang = '';
      this.continuous = false;
      this.interimResults = false;
      this.maxAlternatives = 1;
      this.onresult = null;
      this.onerror = null;
      this.onend = null;
      this.started = false;
      this.stopped = false;
      this.aborted = false;
      lastSession = this;
    }
    start() { this.started = true; }
    stop() { this.stopped = true; if (this.onend) this.onend(); }
    abort() { this.aborted = true; }
  }

  const h = createUiHarness({
    extraContext: {
      SpeechRecognition: FakeRecognition,
      setTimeout,
      clearTimeout,
    },
  });

  const fab = h.doc.getElementById('fab');
  const pill = h.doc.getElementById('fab-hold-pill');
  const ov = h.doc.getElementById('ov');

  // 1. Short tap (< 280ms) opens empty sheet normally without starting voice
  fab.dispatchEvent('pointerdown', { button: 0, pointerId: 1 });
  fab.dispatchEvent('pointerup', { pointerId: 1 });
  fab.click();
  assert.equal(ov.classList.contains('show'), true);
  assert.equal(lastSession, null, 'short tap must not start voice recording');
  h.eval('closeSheet()');
  assert.equal(ov.classList.contains('show'), false);

  // 2. Press and hold (>= 280ms) starts recording, shows pill, and on release opens sheet with transcript populated
  fab.dispatchEvent('pointerdown', { button: 0, pointerId: 2 });
  await new Promise(r => setTimeout(r, 320));
  assert.ok(lastSession && lastSession.started, 'hold should start SpeechRecognition');
  assert.equal(fab.classList.contains('holding'), true);
  assert.equal(pill.hidden, false);
  assert.equal(ov.classList.contains('show'), false, 'sheet stays closed while user holds #fab');

  // Simulate spoken Persian phrase during hold
  lastSession.onresult({
    resultIndex: 0,
    results: [{ isFinal: true, 0: { transcript: 'فردا ساعت 15 جلسه با مشتری' } }],
  });

  // Release finger
  fab.dispatchEvent('pointerup', { pointerId: 2 });
  assert.equal(fab.classList.contains('holding'), false);
  assert.equal(pill.hidden, true);
  assert.equal(lastSession.stopped, true);
  assert.equal(ov.classList.contains('show'), true, 'sheet should open on release');
  assert.match(h.doc.getElementById('draft').value, /جلسه با مشتری/);
  assert.equal(h.eval('S.pv.time'), '15:00');

  // Trailing synthetic click after hold release must not wipe the sheet
  fab.click();
  assert.match(h.doc.getElementById('draft').value, /جلسه با مشتری/);
});

test('sender can mark single, batch, and per-member outbox delegations done or pending with Undo', async () => {
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'مدیر' },
      token: 'tok-1',
      teams: [{ id: 't1', name: 'فنی', createdBy: 'u1', members: [{ userId: 'u1', displayName: 'مدیر' }, { userId: 'u2', displayName: 'رضا' }, { userId: 'u3', displayName: 'علی' }] }],
      outbox: [
        { id: 's-1', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u2', toName: 'رضا', title: 'گزارش', date: '2026-12-28', status: 'in_progress' },
        { id: 'b-1', batchId: 'bg-1', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u2', toName: 'رضا', title: 'اسکرام', date: '2026-12-28', status: 'in_progress' },
        { id: 'b-2', batchId: 'bg-1', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', fromName: 'مدیر', toUserId: 'u3', toName: 'علی', title: 'اسکرام', date: '2026-12-28', status: 'pending' },
      ],
    },
    fetchImpl: async (url, opts = {}) => {
      if (opts.method === 'PATCH' && url.includes('/team/delegations/batch/')) {
        const bid = url.split('/').pop();
        const body = JSON.parse(opts.body || '{}');
        const list = JSON.parse(h.eval(`JSON.stringify(TEAM.outbox.filter(d => d.batchId === ${JSON.stringify(bid)}))`))
          .map(d => ({ ...d, status: body.status }));
        return { ok: true, status: 200, async json() { return { delegations: list }; } };
      }
      if (opts.method === 'PATCH' && url.includes('/team/delegations/')) {
        const id = url.split('/').pop();
        const body = JSON.parse(opts.body || '{}');
        const cur = JSON.parse(h.eval(`JSON.stringify(TEAM.outbox.find(d => d.id === ${JSON.stringify(id)}))`));
        return { ok: true, status: 200, async json() { return { delegation: { ...cur, status: body.status } }; } };
      }
      return null;
    },
  });

  await new Promise(r => setTimeout(r, 15));
  h.eval(`S.tab = 10; render();`);
  const pick = h.doc.getElementById('pick');

  // 1. Single mark done from detail sheet
  h.doc.querySelector('[data-act="outboxDetail"][data-id="s-1"]').click();
  assert.match(pick.querySelector('#obs-toggle-done').textContent, /انجام شد/);
  pick.querySelector('#obs-toggle-done').click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(h.eval("TEAM.outbox.find(d => d.id === 's-1').status"), 'done');
  assert.equal(pick.classList.contains('show'), false);

  // Undo restores exact previous status (in_progress)
  const undoBtn1 = h.doc.getElementById('toast').querySelector('button');
  assert.ok(undoBtn1 && undoBtn1.textContent.includes('واگرد'));
  undoBtn1.click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(h.eval("TEAM.outbox.find(d => d.id === 's-1').status"), 'in_progress');

  // 2. Batch mark all done from batch detail sheet -> Undo restores mixed statuses (in_progress + pending)
  h.doc.querySelector('[data-act="outboxBatchDetail"][data-id="bg-1"]').click();
  pick.querySelector('#obs-batch-toggle-done').click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(h.eval("TEAM.outbox.find(d => d.id === 'b-1').status"), 'done');
  assert.equal(h.eval("TEAM.outbox.find(d => d.id === 'b-2').status"), 'done');
  h.doc.getElementById('toast').querySelector('button').click();
  await new Promise(r => setTimeout(r, 25));
  assert.equal(h.eval("TEAM.outbox.find(d => d.id === 'b-1').status"), 'in_progress');
  assert.equal(h.eval("TEAM.outbox.find(d => d.id === 'b-2').status"), 'pending');

  // 3. Per-member mark done inside member menu
  h.doc.querySelector('[data-act="outboxBatchDetail"][data-id="bg-1"]').click();
  pick.querySelector('[data-obs-member="b-2"]').click();
  pick.querySelector('#outbox-member-done').click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(h.eval("TEAM.outbox.find(d => d.id === 'b-2').status"), 'done');
  assert.equal(h.eval("TEAM.outbox.find(d => d.id === 'b-1').status"), 'in_progress');

  // 4. Reopen done member
  h.doc.querySelector('[data-act="outboxBatchDetail"][data-id="bg-1"]').click();
  pick.querySelector('[data-obs-member="b-2"]').click();
  assert.match(pick.querySelector('#outbox-member-done').textContent, /بازگردانی/);
  pick.querySelector('#outbox-member-done').click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(h.eval("TEAM.outbox.find(d => d.id === 'b-2').status"), 'pending');
});

test('outbox page switches between ارسال‌شده and دریافت‌شده tabs, remembers last tab, filters by sender, opens delegatedTaskPicker, and combines nav badge', () => {
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'یحیی' },
      token: 'tok-1',
      teams: [{ id: 't1', name: 'فنی', members: [{ userId: 'u1', displayName: 'یحیی' }, { userId: 'u2', displayName: 'رضا' }, { userId: 'u3', displayName: 'سارا' }] }],
      outbox: [
        { id: 'o-1', teamId: 't1', teamName: 'فنی', fromUserId: 'u1', toUserId: 'u2', toName: 'رضا', title: 'پیشنهاد ارسال‌شده', date: '2026-12-28', status: 'pending', rescheduleDate: '2026-12-29' },
      ],
      inbox: [
        { id: 'i-1', teamId: 't1', teamName: 'فنی', fromUserId: 'u2', fromName: 'رضا', toUserId: 'u1', toName: 'یحیی', title: 'بررسی سرور', date: '2026-12-28', status: 'pending' },
        { id: 'i-2', teamId: 't1', teamName: 'فنی', fromUserId: 'u3', fromName: 'سارا', toUserId: 'u1', toName: 'یحیی', title: 'تأیید طرح', date: '2026-12-28', status: 'in_progress' },
        { id: 'i-3', teamId: 't1', teamName: 'فنی', fromUserId: 'u2', fromName: 'رضا', toUserId: 'u1', toName: 'یحیی', title: 'گزارش قدیمی', date: '2026-12-20', status: 'done' },
      ],
    },
  });

  h.eval('S.tab = 10; render();');

  // Combined badge counts outbox attention (1) + inbox pending/not-started (1) = 2 (in_progress i-2 excluded!)
  assert.equal(h.eval('outboxAttentionCount()'), 1);
  assert.equal(h.eval('inboxPendingCount()'), 1);
  assert.equal(h.doc.getElementById('nav-outbox-badge').textContent, '۲');

  // Default tab is ارسال‌شده
  assert.match(h.doc.getElementById('view').innerHTML, /پیشنهاد ارسال‌شده/);
  assert.doesNotMatch(h.doc.getElementById('view').innerHTML, /بررسی سرور/);

  // Switch to دریافت‌شده
  h.doc.querySelector('[data-act="outboxTab"][data-v="received"]').click();
  assert.equal(h.eval("localStorage.getItem('karnama.outbox-tab')"), 'received');
  const recHtml = h.doc.getElementById('view').innerHTML;
  assert.match(recHtml, /بررسی سرور/);
  assert.match(recHtml, /تأیید طرح/);
  assert.match(recHtml, /از طرف رضا/);
  assert.match(recHtml, /outbox-done-archive/);
  assert.doesNotMatch(recHtml, /پیشنهاد ارسال‌شده/);

  // Sender chip filter shows only سارا
  h.doc.querySelector('[data-outbox-person="u3"]').click();
  const sHtml = h.doc.getElementById('view').innerHTML;
  assert.match(sHtml, /تأیید طرح/);
  assert.doesNotMatch(sHtml, /بررسی سرور/);

  // Clear sender filter and tap incoming card -> opens existing delegatedTaskPicker
  h.doc.querySelector('[data-outbox-person=""]').click();
  h.doc.querySelector('[data-act="outboxInboxDetail"][data-id="i-1"]').click();
  const pick = h.doc.getElementById('pick');
  assert.equal(pick.classList.contains('show'), true);
  assert.ok(pick.querySelector('#delegated-progress'), 'should open delegatedTaskPicker with شروع کردم action');
});

test('per-task custom reminder lead time works for personal tasks, default setting, and incoming delegated tasks', () => {
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'یحیی' },
      token: 'tok-1',
      teams: [{ id: 't1', name: 'فنی', members: [{ userId: 'u1', displayName: 'یحیی' }, { userId: 'u2', displayName: 'رضا' }] }],
      inbox: [
        { id: 'in-r1', teamId: 't1', teamName: 'فنی', fromUserId: 'u2', fromName: 'رضا', toUserId: 'u1', toName: 'یحیی', title: 'جلسه مهم', date: tomorrow, time: '16:00', status: 'pending' },
      ],
      outbox: [],
    },
  });

  // 1. Default reminder is 15 min
  assert.equal(h.eval('defaultReminderMinutes()'), 15);
  const defSel = h.doc.getElementById('default-reminder-select');
  defSel.value = '30';
  defSel.dispatchEvent('change');
  assert.equal(h.eval('defaultReminderMinutes()'), 30);

  // 2. Personal task sheet shows reminder chip when time is set and supports custom minute input
  h.eval(`S.space = 'work'; openSheet();`);
  h.doc.getElementById('draft').value = 'تماس با تأمین‌کننده';
  h.eval(`S.pv.title = 'تماس با تأمین‌کننده'; S.pv.titleManual = true; S.pv.touched = true; S.pv.date = ${JSON.stringify(tomorrow)}; S.pv.time = '14:00'; updatePv();`);
  const remChip = h.doc.querySelector('#pvchips [data-f="reminder"]');
  assert.ok(remChip, 'timed task should render reminder chip');
  remChip.click();
  const pick = h.doc.getElementById('pick');
  pick.querySelector('#rem-custom-min').value = '45';
  pick.querySelector('#rem-custom-save').click();
  assert.equal(h.eval('S.sheetReminderMinutes'), 45);
  h.doc.getElementById('submit').click();
  assert.equal(h.eval('S.tasks[0].meta.reminderMinutes'), 45);

  // 3. Incoming delegated task supports local override without mutating TEAM.inbox
  h.eval(`delegatedTaskPicker(delegatedInboxTasks()[0]);`);
  const dRemBtn = pick.querySelector('#delegated-reminder');
  assert.ok(dRemBtn);
  dRemBtn.click();
  pick.querySelector('[data-rem-preset="none"]').click();
  assert.equal(h.eval("getDelegatedReminder('in-r1')"), null);

  // 4. Effective reminder resolves personal 45-min and muted delegated null cleanly
  assert.equal(h.eval('effectiveTaskReminderMinutes(S.tasks[0])'), 45);
  assert.equal(h.eval('effectiveTaskReminderMinutes(delegatedInboxTasks()[0])'), null);
});

test('subtasks & progress percentage across personal tasks, sender outbox detail/batch, and recipient picker', async () => {
  const today = '2026-12-29';
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u1', displayName: 'مدیر' },
      token: 'tok-st',
      teams: [{ id: 't1', name: 'محصول', createdBy: 'u1', members: [{ userId: 'u1', displayName: 'مدیر' }, { userId: 'u2', displayName: 'رضا' }] }],
      teammates: [{ userId: 'u2', displayName: 'رضا', teamId: 't1', teamName: 'محصول' }],
      inbox: [
        {
          id: 'in-st1',
          teamId: 't1',
          teamName: 'محصول',
          fromUserId: 'u2',
          fromName: 'رضا',
          toUserId: 'u1',
          toName: 'مدیر',
          title: 'بررسی طراحی',
          note: '',
          date: today,
          time: null,
          slot: 1,
          priority: 2,
          status: 'pending',
          subtasks: [
            { id: 'a1', title: 'صفحه اول', done: false, doneAt: null, doneBy: null },
            { id: 'a2', title: 'صفحه دوم', done: false, doneAt: null, doneBy: null },
          ],
        },
      ],
      outbox: [
        {
          id: 'out-st1',
          teamId: 't1',
          teamName: 'محصول',
          fromUserId: 'u1',
          fromName: 'مدیر',
          toUserId: 'u2',
          toName: 'رضا',
          title: 'گزارش فروش',
          note: '',
          date: today,
          time: null,
          slot: 1,
          priority: 2,
          status: 'in_progress',
          subtasks: [
            { id: 'b1', title: 'جمع‌آوری داده', done: true, doneAt: '2026-12-29T08:00:00Z', doneBy: 'رضا' },
            { id: 'b2', title: 'تحلیل', done: false, doneAt: null, doneBy: null },
          ],
        },
        {
          id: 'ob-1',
          batchId: 'batch-st',
          teamId: 't1',
          teamName: 'محصول',
          fromUserId: 'u1',
          fromName: 'مدیر',
          toUserId: 'u2',
          toName: 'رضا',
          title: 'تست گروهی',
          note: '',
          date: today,
          time: null,
          slot: 1,
          priority: 2,
          status: 'in_progress',
          subtasks: [
            { id: 'c1', title: 'گام ۱', done: true },
            { id: 'c2', title: 'گام ۲', done: false },
          ],
        },
        {
          id: 'ob-2',
          batchId: 'batch-st',
          teamId: 't1',
          teamName: 'محصول',
          fromUserId: 'u1',
          fromName: 'مدیر',
          toUserId: 'u3',
          toName: 'سارا',
          title: 'تست گروهی',
          note: '',
          date: today,
          time: null,
          slot: 1,
          priority: 2,
          status: 'in_progress',
          subtasks: [
            { id: 'd1', title: 'گام ۱', done: true },
          ],
        },
      ],
    },
    fetchImpl: async (url, opts = {}, body = null) => {
      if (url.includes('/team/delegations/') && opts.method === 'PATCH') {
        const id = url.split('/').pop();
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              delegation: {
                id,
                teamId: 't1',
                teamName: 'محصول',
                fromUserId: 'u2',
                fromName: 'رضا',
                toUserId: 'u1',
                toName: 'مدیر',
                title: 'بررسی طراحی',
                date: today,
                status: body.subtasks?.some(s => s.done) ? 'in_progress' : 'pending',
                subtasks: body.subtasks || [],
              },
            };
          },
        };
      }
      return null;
    },
  });

  // Wait for initial boot syncTeamData() to settle before mutating inbox
  await new Promise(r => setTimeout(r, 20));

  // 1. Personal task sheet saves subtasks into meta.subtasks and renders progress % on taskCard
  h.eval(`S.space = 'work'; openSheet();`);
  h.doc.getElementById('draft').value = 'پروژه چیکا';
  h.doc.getElementById('subtasks-toggle').click();
  const stInput = h.doc.querySelector('#sheet-subtasks-editor [data-st-input]');
  stInput.value = 'مرحله یک';
  h.doc.querySelector('#sheet-subtasks-editor [data-st-add]').click();
  h.doc.querySelector('#sheet-subtasks-editor [data-st-input]').value = 'مرحله دو';
  h.doc.querySelector('#sheet-subtasks-editor [data-st-add]').click();
  h.doc.querySelector('#sheet-subtasks-editor [data-st-toggle="0"]').click();
  h.doc.getElementById('submit').click();
  assert.equal(h.eval('S.tasks[0].meta.subtasks.length'), 2);
  assert.equal(h.eval('subtaskProgress(S.tasks[0].meta.subtasks).pct'), 50);
  const cardHtml = h.eval('taskCard(S.tasks[0], 0)');
  assert.match(cardHtml, /۵۰٪ · ۱\/۲/);

  // 2. Outbox single card & batch card display progress % and batch average (50% + 100% -> 75%)
  h.eval('S.tab = 10; render();');
  const outboxHtml = h.doc.getElementById('view').innerHTML;
  assert.match(outboxHtml, /۵۰٪ · ۱\/۲/);
  assert.match(outboxHtml, /میانگین ۷۵٪/);

  // 3. Recipient checks first subtask in delegatedTaskPicker -> auto moves to in_progress & sends PATCH
  h.eval('delegatedTaskPicker(delegatedInboxTasks()[0]);');
  const pick = h.doc.getElementById('pick');
  assert.match(pick.querySelector('.bx').innerHTML, /۰٪ · ۰ از ۲/);
  pick.querySelector('[data-st-toggle="0"]').click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(h.eval('TEAM.inbox[0].status'), 'in_progress');
  assert.ok(h.requests.some(r => r.url.endsWith('/team/delegations/in-st1') && r.method === 'PATCH' && Array.isArray(r.body?.subtasks) && r.body.subtasks[0].done === true));
  assert.match(pick.querySelector('.bx').innerHTML, /۵۰٪ · ۱ از ۲/);

  // 4. Completing remaining subtask highlights prompt without auto-closing main task
  pick.querySelector('[data-st-toggle="1"]').click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(h.eval('TEAM.inbox[0].status'), 'in_progress');
  assert.match(pick.querySelector('.bx').innerHTML, /همه‌ی زیرتسک‌ها انجام شد/);
});

test('forwarding a delegated task pre-fills only unchecked subtasks and removing one leaves original task untouched', async () => {
  const today = '2026-12-29';
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u-b', displayName: 'رضا' },
      token: 'tok-fwd-st',
      teams: [{ id: 't1', name: 'محصول', createdBy: 'u-a', members: [{ userId: 'u-a', displayName: 'مدیر' }, { userId: 'u-b', displayName: 'رضا' }, { userId: 'u-c', displayName: 'سارا' }] }],
      teammates: [
        { userId: 'u-a', displayName: 'مدیر', teamId: 't1', teamName: 'محصول' },
        { userId: 'u-c', displayName: 'سارا', teamId: 't1', teamName: 'محصول' },
      ],
      inbox: [
        {
          id: 'in-fwd-4',
          teamId: 't1',
          teamName: 'محصول',
          fromUserId: 'u-a',
          fromName: 'مدیر',
          toUserId: 'u-b',
          toName: 'رضا',
          title: 'لانچ نسخه جدید',
          note: '',
          date: today,
          time: null,
          slot: 1,
          priority: 2,
          status: 'in_progress',
          subtasks: [
            { id: 's1', title: 'بک‌اند', done: true },
            { id: 's2', title: 'دیتابیس', done: true },
            { id: 's3', title: 'تست خودم', done: false },
            { id: 's4', title: 'طراحی بنر', done: false },
          ],
        },
      ],
      outbox: [],
    },
  });
  await new Promise(r => setTimeout(r, 20));
  h.eval('openForwardDelegatedSheet(delegatedInboxTasks()[0]);');

  // Pre-fills ONLY the 2 unchecked subtasks
  const prefilled = JSON.parse(h.eval('JSON.stringify(S.sheetSubtasks.map(x => x.title))'));
  assert.deepEqual(prefilled, ['تست خودم', 'طراحی بنر']);
  assert.match(h.doc.getElementById('sheet-subtasks-editor').innerHTML, /حذف از اینجا روی کار اصلی تو اثری ندارد/);

  // Remove "تست خودم" (index 0) from forward sheet draft
  h.doc.querySelector('#sheet-subtasks-editor [data-st-del="0"]').click();
  assert.deepEqual(JSON.parse(h.eval('JSON.stringify(S.sheetSubtasks.map(x => x.title))')), ['طراحی بنر']);

  // Original inbox task keeps ALL 4 subtasks untouched
  assert.equal(h.eval('TEAM.inbox[0].subtasks.length'), 4);
  assert.equal(h.eval('TEAM.inbox[0].subtasks[2].title'), 'تست خودم');
});

test('clicking خودم هم هستم chip persists after auto-detected teammate mention (با احسان)', async () => {
  const h = createUiHarness({
    initialTeam: {
      user: { id: 'u-me', displayName: 'علیرضا' },
      token: 'tok-self-chip',
      teams: [{ id: 't1', name: 'محصول', createdBy: 'u-me', members: [{ userId: 'u-me', displayName: 'علیرضا' }, { userId: 'u-ehsan', displayName: 'احسان شیرین' }] }],
      teammates: [{ userId: 'u-ehsan', displayName: 'احسان شیرین', teamId: 't1', teamName: 'محصول' }],
      inbox: [],
      outbox: [],
    },
  });
  await new Promise(r => setTimeout(r, 20));
  h.eval(`S.space = 'work'; openSheet();`);
  const draft = h.doc.getElementById('draft');
  draft.value = 'جلسه بررسی با احسان';
  draft.dispatchEvent('input');
  assert.equal(h.eval('S.sheetAssignee?.displayName'), 'احسان شیرین');
  assert.equal(h.eval('S.sheetIncludeSelf'), false);

  // Click خودم هم هستم chip -> MUST stay true across updatePv()!
  h.doc.querySelector('#pvchips [data-f="includeSelf"]').click();
  assert.equal(h.eval('S.sheetIncludeSelf'), true);
  assert.equal(h.eval('S.sheetIncludeSelfManual'), true);
  assert.equal(h.doc.querySelector('#pvchips [data-f="includeSelf"]').getAttribute('aria-pressed'), 'true');
  assert.match(h.doc.querySelector('#pvchips [data-f="includeSelf"]').textContent, /✓ خودم هم هستم/);

  // Second click toggles cleanly back to false
  h.doc.querySelector('#pvchips [data-f="includeSelf"]').click();
  assert.equal(h.eval('S.sheetIncludeSelf'), false);
});



