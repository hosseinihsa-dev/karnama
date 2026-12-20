const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function createReportHarness(fetchImpl = null) {
  const storage = {};
  const ctx = vm.createContext({
    console,
    Date,
    Intl,
    Math,
    JSON,
    Set,
    Array,
    Object,
    String,
    Number,
    RegExp,
    AbortController,
    setTimeout: () => 0,
    clearTimeout: () => {},
    localStorage: {
      getItem: k => (Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null),
      setItem: (k, v) => { storage[k] = String(v); },
      removeItem: k => { delete storage[k]; },
    },
    TODAY: () => '2026-12-19',
    WD: ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'],
    wdIndex: () => 0,
    jdate: d => d,
    fa: s => String(s).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]),
    teamBaseUrl: () => 'https://worker.example',
    isFileProtocol: () => false,
    fetch: fetchImpl || (async () => ({ ok: false, status: 500, async json() { return {}; } })),
  });
  vm.runInContext(fs.readFileSync('report.js', 'utf8'), ctx);
  return { ctx, storage };
}

test('minutesToQuarterUnits rounds accurately to nearest 15-minute unit', () => {
  const { ctx } = createReportHarness();
  const cases = [
    [0, 1], [10, 1], [15, 1], [20, 1], [23, 2], [25, 2],
    [30, 2], [45, 3], [60, 4], [75, 5], [90, 6],
  ];
  for (const [min, expected] of cases) {
    assert.equal(vm.runInContext(`minutesToQuarterUnits(${min})`, ctx), expected, `${min} min`);
  }
});

test('parseDailyReportLocal segments Persian clauses, infers categories, and assigns quarter-hour units', () => {
  const { ctx } = createReportHarness();
  const raw = 'یک ساعت و ربع جلسه مدیران، نیم ساعت سیگار و استراحت، ۲۰ دقیقه پیگیری با علی، دو واحد بررسی فایل‌های مالی';
  const items = JSON.parse(vm.runInContext(`JSON.stringify(parseDailyReportLocal(${JSON.stringify(raw)}))`, ctx));
  assert.equal(items.length, 4);
  assert.deepEqual(items.map(i => [i.category, i.units]), [
    ['meetings', 5],
    ['break', 2],
    ['followup', 1],
    ['execution', 2],
  ]);
  assert.match(items[0].title, /جلسه مدیران/);
  assert.match(items[1].title, /سیگار/);
});

test('parseDailyReportLocal handles continuous speech without commas, 2 hours = 8 units, and clock ranges', () => {
  const { ctx } = createReportHarness();

  // Exact scenario reported by user: «۲ ساعت جلسه» followed by «نیم ساعت ...» without commas
  const s1 = 'امروز دو ساعت جلسه مدیران داشتم و نیم ساعت سیگار کشیدم و چهل و پنج دقیقه پیگیری با علی';
  const r1 = JSON.parse(vm.runInContext(`JSON.stringify(parseDailyReportLocal(${JSON.stringify(s1)}))`, ctx));
  assert.equal(r1.length, 3);
  assert.equal(r1[0].units, 8, '2 hours must be 8 units, not 2');
  assert.equal(r1[0].category, 'meetings');
  assert.equal(r1[1].units, 2, 'half hour must be 2 units');
  assert.equal(r1[1].category, 'break');
  assert.equal(r1[2].units, 3, '45 min must be 3 units');
  assert.equal(r1[2].category, 'followup');

  // Duration-first without commas
  const s2 = '۲ ساعت جلسه با تیم فروش و نیم ساعت ناهار و یک و نیم ساعت بررسی قراردادها';
  const r2 = JSON.parse(vm.runInContext(`JSON.stringify(parseDailyReportLocal(${JSON.stringify(s2)}))`, ctx));
  assert.equal(r2.length, 3);
  assert.deepEqual(r2.map(i => [i.category, i.units]), [
    ['meetings', 8],
    ['break', 2],
    ['execution', 6],
  ]);

  // Clock range «از ساعت ۹ تا ۱۱»
  const s3 = 'از ساعت ۹ تا ۱۱ جلسه هیئت مدیره، نیم ساعت استراحت';
  const r3 = JSON.parse(vm.runInContext(`JSON.stringify(parseDailyReportLocal(${JSON.stringify(s3)}))`, ctx));
  assert.equal(r3.length, 2);
  assert.equal(r3[0].units, 8);
  assert.equal(r3[0].category, 'meetings');
  assert.equal(r3[1].units, 2);
  assert.equal(r3[1].category, 'break');

  // Mixed order + colloquial Persian fillers («حدودا», «رو انجام دادم», «طول کشید و اینها») without commas
  const s4 = 'سه ساعت اصلاحات چیکاکار نیم ساعت سیگار نیم ساعت ناهار حدودا بحث تراز رو انجام دادم چهل و پنج دقیقه طول کشید و اینها';
  const r4 = JSON.parse(vm.runInContext(`JSON.stringify(parseDailyReportLocal(${JSON.stringify(s4)}))`, ctx));
  assert.equal(r4.length, 4);
  assert.deepEqual(r4.map(i => [i.title, i.category, i.units]), [
    ['اصلاحات چیکاکار', 'execution', 12],
    ['سیگار', 'break', 2],
    ['ناهار', 'break', 2],
    ['بحث تراز', 'execution', 3],
  ]);
});

test('daily report local CRUD, multi-day history, and formatted export text work cleanly', () => {
  const { ctx } = createReportHarness();
  vm.runInContext(`
    upsertDailyReport('2026-12-18', { transcript: 'دیروز', items: [{ title: 'جلسه فروش', category: 'meetings', units: 4 }] });
    upsertDailyReport('2026-12-19', { transcript: 'امروز', items: [
      { title: 'جلسه تیم', category: 'meetings', units: 3 },
      { title: 'سیگار', category: 'break', units: 2 },
    ] });
  `, ctx);
  assert.equal(vm.runInContext(`Object.keys(loadDailyReports()).length`, ctx), 2);
  const text = vm.runInContext(`formatDailyReportText('2026-12-19', getDailyReport('2026-12-19'))`, ctx);
  assert.match(text, /جلسات/);
  assert.match(text, /استراحت و شخصی/);
  assert.match(text, /جمع کل: ۵ واحد \(۱ ساعت و ۱۵ دقیقه\)/);
  vm.runInContext(`deleteDailyReport('2026-12-18')`, ctx);
  assert.equal(vm.runInContext(`Object.keys(loadDailyReports()).length`, ctx), 1);
});

test('parseDailyReportWithAi uses /ai/daily-report when available and falls back gracefully on 404 or offline', async () => {
  // 1. AI endpoint available
  const h1 = createReportHarness(async (url) => {
    assert.ok(url.endsWith('/ai/daily-report'));
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          ok: true,
          transcript: 'نیم ساعت سیگار، یک ساعت جلسه',
          items: [
            { title: 'سیگار', category: 'break', units: 2 },
            { title: 'جلسه', category: 'meetings', units: 4 },
          ],
        };
      },
    };
  });
  const r1 = JSON.parse(await vm.runInContext(`parseDailyReportWithAi({ text: 'نیم ساعت سیگار، یک ساعت جلسه' }).then(r => JSON.stringify(r))`, h1.ctx));
  assert.equal(r1.source, 'ai');
  assert.equal(r1.items.length, 2);

  // 2. Fallback when audio sent and /ai/daily-report returns 404 -> uses /ai/transcribe-task + local parser
  const h2 = createReportHarness(async (url) => {
    if (url.endsWith('/ai/daily-report')) return { ok: false, status: 404, async json() { return {}; } };
    if (url.endsWith('/ai/transcribe-task')) {
      return { ok: true, status: 200, async json() { return { ok: true, transcript: 'نیم ساعت سیگار کشیدم' }; } };
    }
    return { ok: false, status: 500, async json() { return {}; } };
  });
  const r2 = JSON.parse(await vm.runInContext(`parseDailyReportWithAi({ audioBase64: 'QUJD', mimeType: 'audio/mp4' }).then(r => JSON.stringify(r))`, h2.ctx));
  assert.equal(r2.source, 'ai-transcript-local');
  assert.equal(r2.items[0].category, 'break');
  assert.equal(r2.items[0].units, 2);

  // 3. Offline text fallback
  const h3 = createReportHarness(async () => { throw new Error('offline'); });
  const r3 = JSON.parse(await vm.runInContext(`parseDailyReportWithAi({ text: '۴۵ دقیقه طراحی صفحه' }).then(r => JSON.stringify(r))`, h3.ctx));
  assert.equal(r3.source, 'local');
  assert.equal(r3.items[0].units, 3);
  assert.equal(r3.items[0].category, 'execution');
});

test('MediaRecorder second voice note appends transcript and items instead of overwriting', async () => {
  const calls = [
    { transcript: '۲ ساعت جلسه مدیران', items: [{ title: 'جلسه مدیران', category: 'meetings', units: 8 }] },
    { transcript: 'نیم ساعت سیگار', items: [{ title: 'سیگار', category: 'break', units: 2 }] },
  ];
  let callIdx = 0;
  let lastToast = '';
  let renderCount = 0;
  const fakeBtn = { onclick: null, disabled: false };
  const fakeStatus = { textContent: '', hidden: true };
  const fakeRoot = {
    querySelectorAll: () => [],
    querySelector: sel => (sel === '#report-voice-btn' ? fakeBtn : (sel === '#report-status' ? fakeStatus : null)),
  };

  class FakeMediaRecorder {
    static isTypeSupported() { return true; }
    constructor(stream, opts) { this.mimeType = opts?.mimeType || 'audio/webm'; this.ondataavailable = null; this.onstop = null; }
    start() {}
    stop() {
      if (this.ondataavailable) this.ondataavailable({ data: { size: 10 } });
      if (this.onstop) this.onstop();
    }
  }
  class FakeFileReader {
    readAsDataURL() {
      if (this.onload) {
        this.result = 'data:audio/webm;base64,QUJD';
        this.onload();
      }
    }
  }

  const storage = {};
  const ctx = vm.createContext({
    console, Date, Intl, Math, JSON, Set, Array, Object, String, Number, RegExp, AbortController,
    Blob: class FakeBlob { constructor(parts, opts) { this.parts = parts; this.type = opts?.type; } },
    FileReader: FakeFileReader,
    MediaRecorder: FakeMediaRecorder,
    navigator: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) } },
    window: {},
    document: { getElementById: () => null },
    S: { tab: 12 },
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    localStorage: {
      getItem: k => (Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null),
      setItem: (k, v) => { storage[k] = String(v); },
      removeItem: k => { delete storage[k]; },
    },
    TODAY: () => '2026-12-20',
    WD: ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'],
    wdIndex: () => 1,
    jdate: d => d,
    fa: s => String(s).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]),
    esc: s => String(s || ''),
    teamBaseUrl: () => 'https://worker.example',
    isFileProtocol: () => false,
    render: () => { renderCount++; },
    toast: msg => { lastToast = msg; },
    fetch: async () => {
      const payload = calls[callIdx++];
      return { ok: true, status: 200, async json() { return { ok: true, ...payload }; } };
    },
  });
  vm.runInContext(fs.readFileSync('report.js', 'utf8'), ctx);
  ctx.__root = fakeRoot;

  vm.runInContext(`REPORT_ACTIVE_DATE = '2026-12-20'; bindDailyReportEvents(__root);`, ctx);
  await fakeBtn.onclick(); // start recording #1
  await fakeBtn.onclick(); // stop recording #1
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));

  let rep = JSON.parse(vm.runInContext(`JSON.stringify(getDailyReport('2026-12-20'))`, ctx));
  assert.equal(rep.transcript, '۲ ساعت جلسه مدیران');
  assert.equal(rep.items.length, 1);

  // Re-bind and record clip #2 — must APPEND, not overwrite
  vm.runInContext(`bindDailyReportEvents(__root);`, ctx);
  await fakeBtn.onclick(); // start recording #2
  await fakeBtn.onclick(); // stop recording #2
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));

  rep = JSON.parse(vm.runInContext(`JSON.stringify(getDailyReport('2026-12-20'))`, ctx));
  assert.equal(rep.transcript, '۲ ساعت جلسه مدیران\nنیم ساعت سیگار');
  assert.equal(rep.items.length, 2);
  assert.equal(rep.items[0].title, 'جلسه مدیران');
  assert.equal(rep.items[1].title, 'سیگار');
  assert.notEqual(rep.items[0].id, rep.items[1].id);
  assert.match(lastToast, /اضافه شد/);
  assert.ok(renderCount >= 4);
  const viewHtml = vm.runInContext(`dailyReportView()`, ctx);
  assert.match(viewHtml, /افزودن صوت جدید به گزارش/);
});
