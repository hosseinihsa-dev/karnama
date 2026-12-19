/* ================= daily voice report (15-min units) ================= */
const DAILY_REPORTS_KEY = 'karnama.daily-reports.v1';

const REPORT_CATEGORIES = [
  { id: 'meetings', label: 'جلسات', color: '#7FB2E8' },
  { id: 'execution', label: 'کارهای اجرایی', color: '#B5DA32' },
  { id: 'followup', label: 'پیگیری و تماس', color: '#F4B860' },
  { id: 'break', label: 'استراحت و شخصی', color: '#C9ADFF' },
  { id: 'other', label: 'سایر', color: '#9A9DA5' },
];

const REPORT_CAT_MAP = Object.fromEntries(REPORT_CATEGORIES.map(c => [c.id, c]));

const REPORT_NUM_WORDS = {
  یک: 1, یه: 1, دو: 2, سه: 3, چهار: 4, پنج: 5, شش: 6, شیش: 6, هفت: 7, هشت: 8, نه: 9,
  ده: 10, یازده: 11, دوازده: 12, سیزده: 13, چهارده: 14, پانزده: 15, پونزده: 15,
  شانزده: 16, شونزده: 16, هفده: 17, هجده: 18, نوزده: 19,
  بیست: 20, سی: 30, چهل: 40, پنجاه: 50, شصت: 60, نود: 90,
};

function reportDigits(text) {
  return String(text || '').replace(/[۰-۹٠-٩]/g, d => String(d.charCodeAt(0) % 16));
}

function parseReportNumber(raw) {
  const s = reportDigits(raw).replace(/\s+/g, ' ').trim();
  if (!s) return NaN;
  if (/^\d+(?:[.,٫]\d+)?$/.test(s)) return Number(s.replace(/[.,٫]/g, '.'));
  if (Object.prototype.hasOwnProperty.call(REPORT_NUM_WORDS, s)) return REPORT_NUM_WORDS[s];
  const pair = s.match(/^(بیست|سی|چهل|پنجاه)\s+و\s+(یک|یه|دو|سه|چهار|پنج|شش|شیش|هفت|هشت|نه)$/);
  if (pair) return REPORT_NUM_WORDS[pair[1]] + REPORT_NUM_WORDS[pair[2]];
  return NaN;
}

function minutesToQuarterUnits(minutes) {
  const m = Number(minutes);
  if (!Number.isFinite(m) || m <= 0) return 1;
  return Math.max(1, Math.round(m / 15));
}

function formatUnitsDuration(units) {
  const u = Math.max(0, Math.round(Number(units) || 0));
  const totalMin = u * 15;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  const toFa = n => (typeof fa === 'function' ? fa(n) : String(n));
  if (h && m) return `${toFa(h)} ساعت و ${toFa(m)} دقیقه`;
  if (h) return `${toFa(h)} ساعت`;
  return `${toFa(m)} دقیقه`;
}

function normalizeReportCategory(raw) {
  const id = String(raw || '').trim().toLowerCase();
  if (REPORT_CAT_MAP[id]) return id;
  if (/جلس|میتینگ|meeting/.test(id)) return 'meetings';
  if (/پیگیری|تماس|follow|call/.test(id)) return 'followup';
  if (/استراحت|شخصی|break|personal/.test(id)) return 'break';
  if (/اجرا|کار|exec|work/.test(id)) return 'execution';
  return 'other';
}

function inferReportCategory(title) {
  const t = String(title || '').replace(/[‌]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/جلسه|میتینگ|اسکرام|مصاحبه|هماهنگی با|نشست|وبینار/.test(t)) return 'meetings';
  if (/تماس|زنگ|پیگیری|پیام|ایمیل|واتساپ|تلگرام|ایتا|بله|پاسخ به|جواب دادن/.test(t)) return 'followup';
  if (/سیگار|ناهار|شام|صبحانه|چای|قهوه|استراحت|پیاده\s*روی|نماز|شخصی|خرید|ورزش|دوش|خواب/.test(t)) return 'break';
  if (/نوشتن|تنظیم|بررسی|طراحی|کد|ساخت|تست|گزارش|فایل|پروپوزال|اکسل|قرارداد|مالی|حسابداری|مدیریت|برنامه\s*ریزی|ویرایش|آپلود|دیپلوی|ارائه|تحلیل|آماده\s*سازی|پاسخ/.test(t)) return 'execution';
  return 'other';
}

function loadDailyReports() {
  try {
    const raw = JSON.parse(localStorage.getItem(DAILY_REPORTS_KEY));
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function saveDailyReports(map) {
  try {
    localStorage.setItem(DAILY_REPORTS_KEY, JSON.stringify(map && typeof map === 'object' ? map : {}));
    return true;
  } catch {
    return false;
  }
}

function getDailyReport(date = TODAY()) {
  const map = loadDailyReports();
  const entry = map[date];
  if (!entry || typeof entry !== 'object') {
    return { date, transcript: '', items: [], updatedAt: null };
  }
  const items = Array.isArray(entry.items)
    ? entry.items
      .filter(it => it && typeof it === 'object' && String(it.title || '').trim())
      .map((it, idx) => ({
        id: String(it.id || `ri-${Date.now()}-${idx}`),
        title: String(it.title).trim(),
        category: normalizeReportCategory(it.category),
        units: Math.max(1, Math.round(Number(it.units) || 1)),
      }))
    : [];
  return {
    date,
    transcript: typeof entry.transcript === 'string' ? entry.transcript : '',
    items,
    updatedAt: entry.updatedAt || null,
  };
}

function upsertDailyReport(date, report) {
  const map = loadDailyReports();
  const cleanItems = (Array.isArray(report?.items) ? report.items : [])
    .filter(it => it && String(it.title || '').trim())
    .map((it, idx) => ({
      id: String(it.id || `ri-${Date.now()}-${idx}`),
      title: String(it.title).trim().slice(0, 120),
      category: normalizeReportCategory(it.category),
      units: Math.max(1, Math.min(96, Math.round(Number(it.units) || 1))),
    }));
  const record = {
    date,
    transcript: String(report?.transcript || '').trim(),
    items: cleanItems,
    updatedAt: new Date().toISOString(),
  };
  if (!record.transcript && !record.items.length) {
    delete map[date];
  } else {
    map[date] = record;
  }
  saveDailyReports(map);
  return record;
}

function deleteDailyReport(date) {
  const map = loadDailyReports();
  delete map[date];
  saveDailyReports(map);
}

function parseDurationFromClause(rawClause) {
  const clause = reportDigits(rawClause).replace(/[‌]/g, ' ').replace(/\s+/g, ' ').trim();
  const numWordPat = '(?:بیست|سی|چهل|پنجاه)\\s+و\\s+(?:یک|یه|دو|سه|چهار|پنج|شش|شیش|هفت|هشت|نه)|یک|یه|دو|سه|چهار|پنج|شش|شیش|هفت|هشت|نه|ده|یازده|دوازده|سیزده|چهارده|پانزده|پونزده|شانزده|شونزده|هفده|هجده|نوزده|بیست|سی|چهل|پنجاه|شصت|نود|\\d+(?:[.,٫]\\d+)?';

  // 1. Explicit units: «دو واحد» or «2 واحد»
  const unitMatch = clause.match(new RegExp(`(${numWordPat})\\s*واحد(?:\\s*(?:ربع\\s*ساعته|۱۵\\s*دقیقه(?:\\s*ای)?|15\\s*دقیقه(?:\\s*ای)?))?`));
  if (unitMatch) {
    const val = parseReportNumber(unitMatch[1]);
    if (Number.isFinite(val) && val > 0) {
      return { units: Math.max(1, Math.round(val)), match: unitMatch[0] };
    }
  }

  // 2. Hour + fraction/minutes: «یک ساعت و نیم», «۱ ساعت و ربع», «2 ساعت و 20 دقیقه»
  const hourPlusMatch = clause.match(new RegExp(`(${numWordPat})\\s*ساعت\\s+و\\s+(نیم|سه\\s*ربع|(?:یک|یه)?\\s*ربع|(${numWordPat})\\s*(?:دقیقه|دقه))`));
  if (hourPlusMatch) {
    const hrs = parseReportNumber(hourPlusMatch[1]);
    const tail = hourPlusMatch[2];
    let extraMin = 0;
    if (/نیم/.test(tail)) extraMin = 30;
    else if (/سه\s*ربع/.test(tail)) extraMin = 45;
    else if (/ربع/.test(tail)) extraMin = 15;
    else extraMin = parseReportNumber(hourPlusMatch[3]) || 0;
    if (Number.isFinite(hrs) && hrs > 0) {
      return { units: minutesToQuarterUnits(hrs * 60 + extraMin), match: hourPlusMatch[0] };
    }
  }

  // 3. Fractions alone: «سه ربع», «نیم ساعت», «یک ربع», «ربع ساعت»
  const fracMatch = clause.match(/(سه\s*ربع(?:\s*ساعت)?|نیم\s*ساعت|(?:یک|یه)\s*ربع(?:\s*ساعت)?|ربع\s*ساعت)/);
  if (fracMatch) {
    const f = fracMatch[1];
    const min = /سه/.test(f) ? 45 : (/نیم/.test(f) ? 30 : 15);
    return { units: minutesToQuarterUnits(min), match: fracMatch[0] };
  }

  // 4. Minutes alone: «30 دقیقه», «سی دقیقه»
  const minMatch = clause.match(new RegExp(`(${numWordPat})\\s*(?:دقیقه|دقه)`));
  if (minMatch) {
    const m = parseReportNumber(minMatch[1]);
    if (Number.isFinite(m) && m > 0) {
      return { units: minutesToQuarterUnits(m), match: minMatch[0] };
    }
  }

  // 5. Hours alone: «2 ساعت», «یک ساعت», «1.5 ساعت»
  const hourMatch = clause.match(new RegExp(`(${numWordPat})\\s*ساعت`));
  if (hourMatch) {
    const h = parseReportNumber(hourMatch[1]);
    if (Number.isFinite(h) && h > 0) {
      return { units: minutesToQuarterUnits(h * 60), match: hourMatch[0] };
    }
  }

  return null;
}

function cleanReportItemTitle(clause, durationMatch) {
  let t = String(clause || '').replace(/\s+/g, ' ').trim();
  if (durationMatch) {
    const normClause = reportDigits(t).replace(/[‌]/g, ' ');
    const idx = normClause.indexOf(durationMatch);
    if (idx >= 0) {
      t = (t.slice(0, idx) + ' ' + t.slice(idx + durationMatch.length)).trim();
    }
  }
  t = t
    .replace(/^(?:و|بعدش|بعد\s*از\s*اون|بعد\s*از\s*آن|بعد|سپس|همینطور|همین‌طور|دیگه|تقریباً|حدوداً|حدود|نزدیک|بیشتر\s*از)\s+/g, '')
    .replace(/\s+(?:بود|بودم|کردم|داشتم|دادم|کشیدم|خوردم|رفتم|زدم|گرفتم|نشستم|شدم|گذروندم|گذراندم|طول\s*کشید|وقت\s*گذاشتم|زمان\s*برد|در\s*مجموع|کلاً|جمعاً)\s*$/g, '')
    .replace(/\s+(?:برای|را|رو|به|از|در)\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return t;
}

function parseDailyReportLocal(rawText) {
  const input = String(rawText || '').trim();
  if (!input) return [];
  const clauses = input
    .split(/(?:[\r\n]+|[،,؛;.]|\s+(?:بعدش|بعد\s+از\s+اون|بعد\s+از\s+آن|سپس|و\s+بعد)\s+)/)
    .map(c => c.trim())
    .filter(c => c.length >= 2);
  const items = [];
  let seq = 0;
  for (const clause of clauses) {
    const dur = parseDurationFromClause(clause);
    if (!dur) continue;
    const title = cleanReportItemTitle(clause, dur.match) || clause.slice(0, 60);
    items.push({
      id: `ri-${Date.now()}-${seq++}`,
      title: title.slice(0, 120),
      category: inferReportCategory(title + ' ' + clause),
      units: dur.units,
    });
  }
  if (!items.length && input.length >= 3) {
    items.push({
      id: `ri-${Date.now()}-0`,
      title: input.slice(0, 90),
      category: inferReportCategory(input),
      units: 1,
    });
  }
  return items;
}

function formatDailyReportText(date, report) {
  const items = Array.isArray(report?.items) ? report.items : [];
  const toFa = n => (typeof fa === 'function' ? fa(n) : String(n));
  const dateLabel = (typeof WD !== 'undefined' && typeof wdIndex === 'function' && typeof jdate === 'function')
    ? toFa(`${WD[wdIndex(date)]} ${jdate(date)}`)
    : toFa(date);
  const lines = [`گزارش روز — ${dateLabel}`, ''];
  let totalUnits = 0;
  for (const cat of REPORT_CATEGORIES) {
    const catItems = items.filter(it => normalizeReportCategory(it.category) === cat.id);
    if (!catItems.length) continue;
    const catUnits = catItems.reduce((sum, it) => sum + (Number(it.units) || 0), 0);
    totalUnits += catUnits;
    lines.push(`▪ ${cat.label} (${toFa(catUnits)} واحد · ${formatUnitsDuration(catUnits)})`);
    for (const it of catItems) {
      lines.push(`  - ${it.title}: ${toFa(it.units)} واحد`);
    }
    lines.push('');
  }
  lines.push(`جمع کل: ${toFa(totalUnits)} واحد (${formatUnitsDuration(totalUnits)})`);
  return lines.join('\n').trim();
}

async function parseDailyReportWithAi({ text = '', audioBase64 = '', mimeType = '' } = {}) {
  const hasAudio = Boolean(audioBase64 && mimeType);
  const hasText = Boolean(String(text || '').trim());
  if (!hasAudio && !hasText) return { transcript: '', items: [], source: 'empty' };

  const base = typeof teamBaseUrl === 'function' ? teamBaseUrl() : (typeof TEAM_SERVICE_URL === 'string' ? TEAM_SERVICE_URL : '');
  const canFetch = base && typeof fetch === 'function' && !(typeof isFileProtocol === 'function' && isFileProtocol());

  if (canFetch) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller && typeof setTimeout === 'function' ? setTimeout(() => controller.abort(), 28000) : null;
    try {
      const payload = hasAudio ? { audioBase64, mimeType } : { text: String(text).trim() };
      const res = await fetch(base + '/ai/daily-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (timer) clearTimeout(timer);
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.ok && Array.isArray(data.items) && data.items.length) {
          const items = data.items
            .filter(it => it && String(it.title || '').trim())
            .map((it, idx) => ({
              id: `ri-${Date.now()}-${idx}`,
              title: String(it.title).trim().slice(0, 120),
              category: normalizeReportCategory(it.category || inferReportCategory(it.title)),
              units: Math.max(1, Math.min(96, Math.round(Number(it.units) || 1))),
            }));
          if (items.length) {
            return {
              transcript: String(data.transcript || text || '').trim(),
              items,
              source: 'ai',
            };
          }
        }
      } else if (hasAudio && res.status === 404) {
        // Graceful fallback before Worker /ai/daily-report is deployed
        const tRes = await fetch(base + '/ai/transcribe-task', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ audioBase64, mimeType, mode: 'transcript' }),
        });
        if (tRes.ok) {
          const tData = await tRes.json().catch(() => null);
          const tr = String(tData?.transcript || '').trim();
          if (tr) {
            return {
              transcript: tr,
              items: parseDailyReportLocal(tr),
              source: 'ai-transcript-local',
            };
          }
        }
      }
    } catch {
      if (timer) clearTimeout(timer);
    }
  }

  if (hasText) {
    return {
      transcript: String(text).trim(),
      items: parseDailyReportLocal(text),
      source: 'local',
    };
  }
  return { transcript: '', items: [], source: 'error' };
}

/* ---- Daily Report UI State & Renderer ---- */
let REPORT_ACTIVE_DATE = '';
let REPORT_RECORDING = false;
let REPORT_STATUS = '';
let reportMediaRec = null;
let reportMediaStream = null;
let reportMediaChunks = [];
let reportSpeechRec = null;
let reportTimerId = null;
let reportSeconds = 0;

function stopReportTimers() {
  if (reportTimerId) {
    clearInterval(reportTimerId);
    reportTimerId = null;
  }
  reportSeconds = 0;
}

function stopReportStreams() {
  if (reportMediaStream) {
    try { reportMediaStream.getTracks().forEach(tr => tr.stop()); } catch {}
    reportMediaStream = null;
  }
}

function cancelDailyReportVoice() {
  stopReportTimers();
  REPORT_RECORDING = false;
  if (reportMediaRec) {
    try { reportMediaRec.onstop = null; reportMediaRec.stop(); } catch {}
    reportMediaRec = null;
    reportMediaChunks = [];
  }
  stopReportStreams();
  if (reportSpeechRec) {
    try { reportSpeechRec.abort(); } catch {}
    reportSpeechRec = null;
  }
}

function dailyReportView() {
  const today = TODAY();
  if (!REPORT_ACTIVE_DATE || !/^\d{4}-\d{2}-\d{2}$/.test(REPORT_ACTIVE_DATE)) {
    REPORT_ACTIVE_DATE = today;
  }
  const activeDate = REPORT_ACTIVE_DATE;
  const report = getDailyReport(activeDate);
  const allReports = loadDailyReports();
  const savedDates = [...new Set([today, ...Object.keys(allReports)])]
    .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort((a, b) => b.localeCompare(a))
    .slice(0, 14);
  const dateLabel = d => d === today ? 'امروز' : fa(`${WD[wdIndex(d)]} ${jdate(d)}`);
  const totalUnits = report.items.reduce((sum, it) => sum + (Number(it.units) || 0), 0);

  const datesHtml = savedDates.map(d => {
    const cnt = (allReports[d]?.items || []).reduce((s, it) => s + (Number(it.units) || 0), 0);
    return `<button type="button" class="report-date-pill ${d === activeDate ? 'on' : ''}" data-report-date="${d}">${dateLabel(d)}${cnt ? ` · ${fa(cnt)}` : ''}</button>`;
  }).join('');

  const catBreakdownHtml = REPORT_CATEGORIES.map(cat => {
    const catItems = report.items.filter(it => normalizeReportCategory(it.category) === cat.id);
    if (!catItems.length) return '';
    const catUnits = catItems.reduce((s, it) => s + (Number(it.units) || 0), 0);
    const rowsHtml = catItems.map(it => `
      <div class="report-item" data-report-item-id="${esc(it.id)}">
        <div class="report-item-top">
          <input type="text" class="report-item-title" data-report-title="${esc(it.id)}" value="${esc(it.title)}" aria-label="عنوان فعالیت">
          <button type="button" class="report-item-del" data-report-del="${esc(it.id)}" aria-label="حذف ردیف">×</button>
        </div>
        <div class="report-item-bottom">
          <select class="report-item-cat" data-report-cat="${esc(it.id)}" aria-label="دسته">
            ${REPORT_CATEGORIES.map(c => `<option value="${c.id}" ${c.id === cat.id ? 'selected' : ''}>${c.label}</option>`).join('')}
          </select>
          <div class="report-unit-stepper">
            <button type="button" data-report-step="-1" data-report-id="${esc(it.id)}" aria-label="کم کردن واحد">−</button>
            <span><b>${fa(it.units)}</b> واحد</span>
            <button type="button" data-report-step="1" data-report-id="${esc(it.id)}" aria-label="افزودن واحد">+</button>
          </div>
        </div>
      </div>`).join('');
    return `<section class="report-cat-group" style="--report-cat-color:${cat.color}">
      <div class="report-cat-head"><b><i class="report-cat-dot"></i>${cat.label}</b><span>${fa(catUnits)} واحد · ${formatUnitsDuration(catUnits)}</span></div>
      <div class="report-cat-items">${rowsHtml}</div>
    </section>`;
  }).join('');

  const mm = String(Math.floor(reportSeconds / 60)).padStart(2, '0');
  const ss = String(reportSeconds % 60).padStart(2, '0');

  return `<div class="report-page">
    <div class="tasks-head">
      <div><span>ثبت زمان ربع‌ساعتی</span><h2>گزارش روز</h2></div>
      <span class="report-unit-badge">۱ واحد = ۱۵ دقیقه</span>
    </div>
    <div class="report-dates">${datesHtml}</div>

    <section class="team-card report-capture-card">
      <div class="report-capture-head">
        <b>توضیح روز به صوت یا متن</b>
        <span id="report-timer" class="report-timer" ${REPORT_RECORDING ? '' : 'hidden'}>${fa(`${mm}:${ss}`)}</span>
      </div>
      <p class="team-note">مثلاً ۲ تا ۳ دقیقه توضیح بده: «یک ساعت و ربع جلسه مدیران، نیم ساعت سیگار و استراحت، ۲۰ دقیقه پیگیری با علی، ۲ واحد بررسی فایل‌ها».</p>
      <div class="report-record-row">
        <button type="button" id="report-voice-btn" class="report-voice-btn ${REPORT_RECORDING ? 'listening' : ''}">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 15a4 4 0 0 0 4-4V7a4 4 0 0 0-8 0v4a4 4 0 0 0 4 4m7-4a7 7 0 0 1-14 0m7 7v4m-4 0h8"/></svg>
          <span>${REPORT_RECORDING ? 'پایان ضبط و تبدیل' : 'ضبط صوت گزارش روز'}</span>
        </button>
      </div>
      <div id="report-status" class="ai-split-status" ${REPORT_STATUS ? '' : 'hidden'}>${esc(REPORT_STATUS)}</div>
      <textarea id="report-transcript" class="team-input report-textarea" rows="3" placeholder="یا متن گزارشت را اینجا بنویس / ویرایش کن...">${esc(report.transcript)}</textarea>
      <button type="button" id="report-analyze-btn" class="team-primary report-analyze-btn">✨ تفکیک و محاسبه واحدها</button>
    </section>

    <section class="team-card report-summary-card">
      <div class="report-summary-top">
        <div>
          <span class="clarify-kicker">جمع کل ${dateLabel(activeDate)}</span>
          <div class="report-total-val">${fa(totalUnits)} واحد <span>(${formatUnitsDuration(totalUnits)})</span></div>
        </div>
      </div>
      ${report.items.length ? `<div class="report-actions-row">
        <button type="button" class="team-primary" id="report-copy-btn">کپی گزارش</button>
        <button type="button" class="b-nu report-share-btn" id="report-share-btn">اشتراک‌گذاری</button>
      </div>` : ''}
    </section>

    <div class="report-groups">${catBreakdownHtml || '<div class="empty">هنوز موردی برای این روز ثبت نشده. بالا ضبط صدا را بزن یا دستی اضافه کن.</div>'}</div>

    <section class="team-card report-add-card">
      <h3>افزودن دستی ردیف</h3>
      <div class="report-add-grid">
        <input type="text" id="report-new-title" class="team-input" placeholder="عنوان فعالیت (مثلاً جلسه فروش)">
        <div class="report-add-row2">
          <select id="report-new-cat" class="team-input">
            ${REPORT_CATEGORIES.map(c => `<option value="${c.id}">${c.label}</option>`).join('')}
          </select>
          <input type="number" id="report-new-units" class="team-input" min="1" max="96" value="1" aria-label="تعداد واحد">
          <button type="button" id="report-new-add" class="team-primary">افزودن</button>
        </div>
      </div>
    </section>

    ${(report.items.length || report.transcript) ? `<button type="button" id="report-clear-day" class="b-drop report-clear-btn">پاک کردن گزارش این روز</button>` : ''}
  </div>`;
}

function bindDailyReportEvents(root) {
  if (!root || S.tab !== 12) return;
  const activeDate = REPORT_ACTIVE_DATE || TODAY();
  const saveCurrent = patch => {
    const cur = getDailyReport(activeDate);
    upsertDailyReport(activeDate, { ...cur, ...patch });
  };

  root.querySelectorAll('[data-report-date]').forEach(btn => {
    btn.onclick = () => {
      cancelDailyReportVoice();
      REPORT_ACTIVE_DATE = btn.dataset.reportDate;
      REPORT_STATUS = '';
      render();
    };
  });

  const trEl = root.querySelector('#report-transcript');
  if (trEl) {
    trEl.oninput = () => saveCurrent({ transcript: trEl.value });
  }

  const analyzeBtn = root.querySelector('#report-analyze-btn');
  if (analyzeBtn) {
    analyzeBtn.onclick = async () => {
      const text = (trEl ? trEl.value : getDailyReport(activeDate).transcript).trim();
      if (!text) { toast('ابتدا گزارشت را با صوت ضبط کن یا بنویس.', 2800); return; }
      analyzeBtn.disabled = true;
      REPORT_STATUS = '✨ در حال تفکیک گزارش و محاسبه واحدها...';
      const stEl = root.querySelector('#report-status');
      if (stEl) { stEl.textContent = REPORT_STATUS; stEl.hidden = false; }
      const res = await parseDailyReportWithAi({ text });
      analyzeBtn.disabled = false;
      REPORT_STATUS = '';
      if (res.items.length) {
        upsertDailyReport(activeDate, { transcript: res.transcript || text, items: res.items });
        render();
        toast(res.source === 'ai' ? 'گزارش با هوش مصنوعی دسته‌بندی شد.' : 'گزارش به واحدهای ۱۵ دقیقه‌ای تفکیک شد.', 3200);
      } else {
        if (stEl) stEl.hidden = true;
        toast('موردی برای تفکیک پیدا نشد؛ مدت زمان را هم ذکر کن.', 3500);
      }
    };
  }

  const voiceBtn = root.querySelector('#report-voice-btn');
  if (voiceBtn) {
    voiceBtn.onclick = async () => {
      if (REPORT_RECORDING) {
        // Stop recording and trigger processing
        stopReportTimers();
        REPORT_RECORDING = false;
        if (reportMediaRec) {
          REPORT_STATUS = '✨ در حال تبدیل صوت به گزارش ساختاریافته...';
          voiceBtn.disabled = true;
          const stEl = root.querySelector('#report-status');
          if (stEl) { stEl.textContent = REPORT_STATUS; stEl.hidden = false; }
          try { reportMediaRec.stop(); } catch { cancelDailyReportVoice(); render(); }
        } else if (reportSpeechRec) {
          try { reportSpeechRec.stop(); } catch {}
          reportSpeechRec = null;
          render();
        }
        return;
      }

      const canMedia = typeof navigator !== 'undefined'
        && Boolean(navigator.mediaDevices?.getUserMedia)
        && typeof MediaRecorder !== 'undefined';
      if (canMedia) {
        try {
          reportMediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
          const pickedMime = mimeCandidates.find(m => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(m)) || '';
          reportMediaRec = pickedMime ? new MediaRecorder(reportMediaStream, { mimeType: pickedMime }) : new MediaRecorder(reportMediaStream);
          reportMediaChunks = [];
          reportMediaRec.ondataavailable = ev => { if (ev.data && ev.data.size > 0) reportMediaChunks.push(ev.data); };
          reportMediaRec.onstop = () => {
            const chunks = reportMediaChunks;
            const usedMime = (reportMediaRec && reportMediaRec.mimeType) || pickedMime || 'audio/webm';
            reportMediaRec = null;
            reportMediaChunks = [];
            stopReportStreams();
            const blob = new Blob(chunks, { type: usedMime });
            const reader = new FileReader();
            reader.onload = async () => {
              const dataUrl = String(reader.result || '');
              const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
              if (!base64) {
                REPORT_STATUS = '';
                render();
                toast('فایل صوتی خالی بود؛ دوباره تلاش کن.', 3500);
                return;
              }
              const res = await parseDailyReportWithAi({ audioBase64: base64, mimeType: usedMime });
              REPORT_STATUS = '';
              if (res.items.length) {
                const cur = getDailyReport(activeDate);
                upsertDailyReport(activeDate, {
                  transcript: res.transcript || cur.transcript,
                  items: res.items,
                });
                render();
                toast('گزارش روز از صوت ساخته و دسته‌بندی شد.', 3500);
              } else {
                render();
                toast('تبدیل صوت انجام نشد؛ اتصال اینترنت را بررسی کن یا متن را تایپ کن.', 4200);
              }
            };
            reader.readAsDataURL(blob);
          };
          reportMediaRec.start();
          REPORT_RECORDING = true;
          REPORT_STATUS = '🎙️ در حال ضبط... پس از پایان صحبت دوباره بزن.';
          reportSeconds = 0;
          reportTimerId = setInterval(() => {
            reportSeconds++;
            const tEl = document.getElementById('report-timer');
            if (tEl) {
              const mm = String(Math.floor(reportSeconds / 60)).padStart(2, '0');
              const ss = String(reportSeconds % 60).padStart(2, '0');
              tEl.textContent = fa(`${mm}:${ss}`);
            }
          }, 1000);
          render();
          return;
        } catch {
          stopReportStreams();
          toast('اجازه میکروفون داده نشد؛ می‌توانی متن را تایپ کنی.', 4000);
          return;
        }
      }

      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRecognition) {
        toast('ضبط صوت در این مرورگر پشتیبانی نمی‌شود.', 3500);
        return;
      }
      const rec = new SpeechRecognition();
      reportSpeechRec = rec;
      rec.lang = 'fa-IR';
      rec.continuous = true;
      rec.interimResults = false;
      rec.onresult = ev => {
        const parts = [];
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          if (ev.results[i].isFinal) parts.push(ev.results[i][0].transcript.trim());
        }
        const added = parts.filter(Boolean).join(' ');
        if (!added) return;
        const cur = getDailyReport(activeDate);
        const nextText = [cur.transcript, added].filter(Boolean).join(' ');
        upsertDailyReport(activeDate, { ...cur, transcript: nextText });
        const box = document.getElementById('report-transcript');
        if (box) box.value = nextText;
      };
      rec.onend = () => { REPORT_RECORDING = false; reportSpeechRec = null; stopReportTimers(); render(); };
      rec.start();
      REPORT_RECORDING = true;
      REPORT_STATUS = '🎙️ در حال ضبط...';
      render();
    };
  }

  root.querySelectorAll('[data-report-step]').forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.reportId;
      const delta = Number(btn.dataset.reportStep) || 0;
      const cur = getDailyReport(activeDate);
      const next = cur.items.map(it => it.id === id ? { ...it, units: Math.max(1, Math.min(96, it.units + delta)) } : it);
      upsertDailyReport(activeDate, { ...cur, items: next });
      render();
    };
  });

  root.querySelectorAll('[data-report-del]').forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.reportDel;
      const cur = getDailyReport(activeDate);
      upsertDailyReport(activeDate, { ...cur, items: cur.items.filter(it => it.id !== id) });
      render();
      toast('ردیف حذف شد.', 2000);
    };
  });

  root.querySelectorAll('[data-report-cat]').forEach(sel => {
    sel.onchange = () => {
      const id = sel.dataset.reportCat;
      const cur = getDailyReport(activeDate);
      const next = cur.items.map(it => it.id === id ? { ...it, category: normalizeReportCategory(sel.value) } : it);
      upsertDailyReport(activeDate, { ...cur, items: next });
      render();
    };
  });

  root.querySelectorAll('[data-report-title]').forEach(inp => {
    inp.onchange = () => {
      const id = inp.dataset.reportTitle;
      const title = inp.value.trim();
      if (!title) return;
      const cur = getDailyReport(activeDate);
      const next = cur.items.map(it => it.id === id ? { ...it, title } : it);
      upsertDailyReport(activeDate, { ...cur, items: next });
    };
  });

  const addBtn = root.querySelector('#report-new-add');
  if (addBtn) {
    addBtn.onclick = () => {
      const titleEl = root.querySelector('#report-new-title');
      const catEl = root.querySelector('#report-new-cat');
      const unitsEl = root.querySelector('#report-new-units');
      const title = titleEl ? titleEl.value.trim() : '';
      if (!title) { toast('عنوان فعالیت را وارد کن.', 2500); return; }
      const units = Math.max(1, Math.min(96, Math.round(Number(unitsEl?.value) || 1)));
      const cur = getDailyReport(activeDate);
      const next = [...cur.items, { id: `ri-${Date.now()}`, title, category: normalizeReportCategory(catEl?.value), units }];
      upsertDailyReport(activeDate, { ...cur, items: next });
      render();
      toast('ردیف به گزارش اضافه شد.', 2200);
    };
  }

  const copyBtn = root.querySelector('#report-copy-btn');
  if (copyBtn) {
    copyBtn.onclick = () => {
      const text = formatDailyReportText(activeDate, getDailyReport(activeDate));
      if (typeof copyTeamText === 'function') copyTeamText(text, 'گزارش روز کپی شد.');
      else if (navigator?.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(() => toast('گزارش روز کپی شد.', 2500)).catch(() => {});
      }
    };
  }

  const shareBtn = root.querySelector('#report-share-btn');
  if (shareBtn) {
    shareBtn.onclick = async () => {
      const text = formatDailyReportText(activeDate, getDailyReport(activeDate));
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({ title: 'گزارش روز', text });
          return;
        } catch {}
      }
      if (typeof copyTeamText === 'function') copyTeamText(text, 'گزارش روز برای ارسال کپی شد.');
    };
  }

  const clearBtn = root.querySelector('#report-clear-day');
  if (clearBtn) {
    clearBtn.onclick = () => {
      deleteDailyReport(activeDate);
      REPORT_STATUS = '';
      render();
      toast('گزارش این روز پاک شد.', 2500);
    };
  }
}
