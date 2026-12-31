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
  یک: 1, یه: 1, ی: 1, دو: 2, سه: 3, چهار: 4, پنج: 5, شش: 6, شیش: 6, هفت: 7, هشت: 8, نه: 9,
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
  const pair = s.match(/^(بیست|سی|چهل|پنجاه)\s+و\s+(یک|یه|ی|دو|سه|چهار|پنج|شش|شیش|هفت|هشت|نه)$/);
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
  if (/جلسه|جلسات|میتینگ|اسکرام|مصاحبه|هماهنگی با|نشست|وبینار|گفت\s*و\s*گو|صحبت با|بحث با|مذاکره|ارائه به|دمو|پرزنت|بریف/.test(t)) return 'meetings';
  if (/تماس|زنگ|پیگیری|تلفن|پیام|ایمیل|واتساپ|تلگرام|ایتا|بله|پاسخ به|جواب دادن|چت با|ارجاع/.test(t)) return 'followup';
  if (/سیگار|ناهار|شام|صبحانه|عصرانه|چای|قهوه|استراحت|پیاده\s*روی|نماز|شخصی|خرید|ورزش|دوش|خواب|میوه|بریک|تایم آزاد/.test(t)) return 'break';
  if (/اصلاح|باگ|دیباگ|توسعه|آپدیت|به\s*روز\s*رسانی|پیاده\s*سازی|نوشتن|تنظیم|بررسی|طراحی|کد|ساخت|تست|گزارش|فایل|پروپوزال|اکسل|قرارداد|مالی|حسابداری|حساب|تراز|سند|فاکتور|بیمه|چک|مدیریت|برنامه\s*ریزی|ویرایش|آپلود|دیپلوی|سرور|دامنه|سایت|اپلیکیشن|سامانه|سیستم|پنل|داشبورد|ارائه|تحلیل|آماده\s*سازی|محتوا|تدوین|ادیت|تایپ|ثبت|مستند|تحقیق|مطالعه|پایش|پاسخ|پروژه|فروش|بازاریابی|تولید|آموزش|چیدمان|آماده|انجام|تکمیل|جمع\s*بندی|مرور|ارسال|تایید|کارهای|وظیفه|تسک|هماهنگی/.test(t)) return 'execution';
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
    if (typeof recordDailyReportSyncChange === 'function') recordDailyReportSyncChange(map);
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
  const hadEntry = Object.prototype.hasOwnProperty.call(map, date) && Boolean(map[date]);
  if (!record.transcript && !record.items.length) {
    if (!hadEntry) return record;
    delete map[date];
  } else {
    map[date] = record;
  }
  const saved = saveDailyReports(map);
  if (!saved && typeof toast === 'function') {
    toast('ذخیره گزارش روی دستگاه انجام نشد؛ حافظه مرورگر را بررسی کن.', 4200);
  }
  return record;
}

function deleteDailyReport(date) {
  const map = loadDailyReports();
  delete map[date];
  saveDailyReports(map);
}

const REPORT_NUM_PAT = '(?:بیست|سی|چهل|پنجاه)\\s+و\\s+(?:یک|یه|ی|دو|سه|چهار|پنج|شش|شیش|هفت|هشت|نه)|یک|یه|ی|دو|سه|چهار|پنج|شش|شیش|هفت|هشت|نه|ده|یازده|دوازده|سیزده|چهارده|پانزده|پونزده|شانزده|شونزده|هفده|هجده|نوزده|بیست|سی|چهل|پنجاه|شصت|نود|\\d+(?:[.,٫]\\d+)?';

function parseClockMinutes(hRaw, mRaw) {
  const h = parseReportNumber(hRaw);
  const m = mRaw ? (mRaw === 'نیم' ? 30 : mRaw === 'ربع' ? 15 : parseReportNumber(mRaw)) : 0;
  if (!Number.isFinite(h) || h < 0 || h > 23) return NaN;
  if (!Number.isFinite(m) || m < 0 || m > 59) return NaN;
  return h * 60 + m;
}

function scanAllDurationSpans(rawText) {
  const norm = reportDigits(rawText).replace(/[‌]/g, ' ');
  const combined = new RegExp([
    // 1. Clock range: «از ساعت ۹ تا ۱۱» or «از 9:30 تا 11»
    `(?<range>از\\s+(?:ساعت\\s+)?(?<r1h>\\d{1,2}|${REPORT_NUM_PAT})(?:\\s*(?::|و)\\s*(?<r1m>\\d{1,2}|نیم|ربع))?\\s+تا\\s+(?:ساعت\\s+)?(?<r2h>\\d{1,2}|${REPORT_NUM_PAT})(?:\\s*(?::|و)\\s*(?<r2m>\\d{1,2}|نیم|ربع))?)`,
    // 2. Explicit units: «دو واحد» / «2 واحد»
    `(?<unit>(?<uVal>${REPORT_NUM_PAT})\\s*واحد(?:\\s*(?:ربع\\s*ساعته|15\\s*دقیقه(?:\\s*ای)?))?)`,
    // 3. Compound hours + fraction/minutes: «یک ساعت و نیم», «2 ساعت و 20 دقیقه»
    `(?<hourPlus>(?<hpVal>${REPORT_NUM_PAT})\\s*ساعت\\s+و\\s+(?<hpTail>نیم|سه\\s*ربع|(?:یک|یه|ی)?\\s*ربع|(?<hpMin>${REPORT_NUM_PAT})\\s*(?:دقیقه|دقه)))`,
    // 4. «یک و نیم ساعت», «دو و نیم ساعت», «یک و ربع ساعت»
    `(?<numFracHour>(?<nfhVal>${REPORT_NUM_PAT})\\s+و\\s+(?<nfhTail>نیم|سه\\s*ربع|ربع)\\s*ساعت)`,
    // 5. Plain hours: «2 ساعت», «دو ساعت», «1.5 ساعت», «یه ساعت»
    `(?<hour>(?<hVal>${REPORT_NUM_PAT})\\s*ساعت)`,
    // 6. Minutes: «45 دقیقه», «چهل و پنج دقیقه», «20 دقه»
    `(?<min>(?<mVal>${REPORT_NUM_PAT})\\s*(?:دقیقه|دقه))`,
    // 7. Standalone fractions: «سه ربع», «نیم ساعت», «یک ربع», «ربع ساعت»
    `(?<frac>سه\\s*ربع(?:\\s*ساعت)?|نیم\\s*ساعت|(?:یک|یه|ی)\\s*ربع(?:\\s*ساعت)?|ربع\\s*ساعت)`,
  ].join('|'), 'g');

  const spans = [];
  let m;
  while ((m = combined.exec(norm)) !== null) {
    const prevCh = m.index > 0 ? norm[m.index - 1] : '';
    if (prevCh && /[آ-یa-zA-Z0-9]/.test(prevCh)) continue;
    const g = m.groups || {};
    let units = 0;
    if (g.range) {
      let s1 = parseClockMinutes(g.r1h, g.r1m);
      let s2 = parseClockMinutes(g.r2h, g.r2m);
      if (Number.isFinite(s1) && Number.isFinite(s2)) {
        if (s2 <= s1 && s2 < 12 * 60) s2 += 12 * 60;
        const diff = s2 - s1;
        if (diff > 0 && diff <= 16 * 60) units = minutesToQuarterUnits(diff);
      }
    } else if (g.unit) {
      const val = parseReportNumber(g.uVal);
      if (Number.isFinite(val) && val > 0) units = Math.max(1, Math.round(val));
    } else if (g.hourPlus) {
      const hrs = parseReportNumber(g.hpVal);
      let extra = 0;
      if (/نیم/.test(g.hpTail)) extra = 30;
      else if (/سه\s*ربع/.test(g.hpTail)) extra = 45;
      else if (/ربع/.test(g.hpTail)) extra = 15;
      else extra = parseReportNumber(g.hpMin) || 0;
      if (Number.isFinite(hrs) && hrs > 0) units = minutesToQuarterUnits(hrs * 60 + extra);
    } else if (g.numFracHour) {
      const hrs = parseReportNumber(g.nfhVal);
      const extra = /نیم/.test(g.nfhTail) ? 30 : (/سه/.test(g.nfhTail) ? 45 : 15);
      if (Number.isFinite(hrs) && hrs > 0) units = minutesToQuarterUnits(hrs * 60 + extra);
    } else if (g.hour) {
      const hrs = parseReportNumber(g.hVal);
      // Avoid mis-matching a clock time like «ساعت 2» or «2 ساعت قبل»
      const after = norm.slice(m.index + m[0].length);
      if (!/^\s*(?:قبل|پیش|بعد|دیگه)/.test(after) && Number.isFinite(hrs) && hrs > 0 && hrs <= 24) {
        units = minutesToQuarterUnits(hrs * 60);
      }
    } else if (g.min) {
      const mins = parseReportNumber(g.mVal);
      if (Number.isFinite(mins) && mins > 0) units = minutesToQuarterUnits(mins);
    } else if (g.frac) {
      const mins = /سه/.test(g.frac) ? 45 : (/نیم/.test(g.frac) ? 30 : 15);
      units = minutesToQuarterUnits(mins);
    }
    if (units > 0) {
      spans.push({ start: m.index, end: m.index + m[0].length, units, text: m[0] });
    }
  }
  return spans;
}

function parseDurationFromClause(rawClause) {
  const spans = scanAllDurationSpans(rawClause);
  return spans.length ? { units: spans[0].units, match: spans[0].text } : null;
}

function cleanReportItemTitle(clause, durationMatch) {
  let t = String(clause || '').replace(/[‌]/g, ' ').replace(/\s+/g, ' ').trim();
  if (durationMatch) {
    const normClause = reportDigits(t);
    const idx = normClause.indexOf(durationMatch);
    if (idx >= 0) {
      t = (t.slice(0, idx) + ' ' + t.slice(idx + durationMatch.length)).trim();
    }
  }
  const leadRe = /^(?:و|من|ما|امروز|دیروز|صبح|ظهر|عصر|شب|بعدازظهر|بعد\s*از\s*ظهر|بعدش|بعد\s*از\s*اون|بعد\s*از\s*آن|بعدا|بعداً|بعد|سپس|همینطور|همین\s*طور|همچنین|دیگه|تقریبا|تقریباً|حدودا|حدوداً|حدود|نزدیک|بیشتر\s*از|کمتر\s*از|روی|رو|در\s*مورد|راجع\s*به|بابت|کلا|کلاً|جمعا|جمعاً|در\s*مجموع|مجموعا|مجموعاً|اصلا|اصلاً|واقعا|واقعاً|یکم|یه\s*کم|یه\s*مقدار)(?:\s+|$)/;
  const trailRe = /(?:^|\s+)(?:انجام\s*دادم|انجام\s*دادیم|انجام\s*شد|رو\s*انجام|را\s*انجام|انجام|طول\s*کشید|طول\s*کشیده|ادامه\s*داشت|وقت\s*گذاشتم|زمان\s*برد|و\s*اینها|و\s*اینا|اینها|اینا|همینها|همینا|و\s*غیره|بود|بودم|بودیم|کردم|کردیم|داشتم|داشتیم|دادم|دادیم|کشیدم|خوردم|رفتم|زدم|گرفتم|نشستم|شدم|گذروندم|گذراندم|در\s*مجموع|مجموعا|مجموعاً|کلا|کلاً|جمعا|جمعاً|تقریبا|تقریباً|حدودا|حدوداً|دیگه|و|هم|بعدش|بعد|سپس|برای|را|رو|به|از|در|تا)$/;
  t = t.replace(/^[،,؛;.:\-–\s]+|[،,؛;.:\-–\s]+$/g, '');
  let prev = '';
  for (let i = 0; i < 8 && t !== prev; i++) {
    prev = t;
    t = t.replace(leadRe, '').replace(trailRe, '').replace(/^[،,؛;.:\-–\s]+|[،,؛;.:\-–\s]+$/g, '').trim();
  }
  return t.replace(/\s+/g, ' ').trim();
}

const REPORT_LEADING_VERB_RE = /^(?:[،,؛;.\s]|و|هم)*(?:طول\s*کشید|طول\s*کشیده|زمان\s*برد|ادامه\s*داشت|وقت\s*گذاشتم|بود|بودم|کردم|داشتم|دادم|کشیدم|خوردم|رفتم|زدم|گرفتم|نشستم|شدم|انجام\s*دادم|انجام\s*شد)(?:\s|$|[،,؛;.])/;

function splitBetweenDurations(seg) {
  const s = String(seg || '').trim();
  if (!s) return { before: '', after: '' };
  const punct = s.match(/[،,؛;.\r\n]+/);
  if (punct) {
    return {
      before: s.slice(0, punct.index).trim(),
      after: s.slice(punct.index + punct[0].length).trim(),
    };
  }
  const conn = s.match(/\s+(?:بعدش|بعد\s+از\s+اون|بعد\s+از\s+آن|سپس|و\s+بعد|بعد)\s+/);
  if (conn) {
    return {
      before: s.slice(0, conn.index).trim(),
      after: s.slice(conn.index + conn[0].length).trim(),
    };
  }
  // If verb ends first activity and next starts after «و»: e.g. «جلسه مدیران داشتم و» or «بحث تراز رو انجام دادم»
  const verbAnd = s.match(/^(.+?\s+(?:بود|بودم|بودیم|کردم|کردیم|داشتم|داشتیم|دادم|دادیم|کشیدم|خوردم|رفتم|زدم|گرفتم|نشستم|گذروندم|گذراندم|طول\s*کشید|زمان\s*برد|انجام\s*دادم|انجام\s*دادیم|انجام\s*شد))(?:\s+و\s+(?:اینها|اینا))?\s+(?:و\s+)?(.*)$/);
  if (verbAnd) {
    return { before: verbAnd[1].trim(), after: verbAnd[2].trim() };
  }
  // Split before clause-starting adverbs when there are no commas (e.g. «ناهار حدودا بحث تراز رو انجام دادم»)
  const adv = s.match(/^(.+?)\s+((?:حدودا|حدوداً|تقریبا|تقریباً|همینطور|همین\s*طور|همچنین|بعدا|بعداً|کلا|کلاً|مجموعا|مجموعاً|دیگه)\s+.+)$/);
  if (adv) {
    return { before: adv[1].trim(), after: adv[2].trim() };
  }
  // Fallback: split on «و» if there are words on both sides (avoid splitting «سیگار و استراحت» too eagerly in short phrases)
  const wAnd = s.match(/^(.+?)\s+و\s+(.+)$/);
  if (wAnd && s.split(/\s+/).length >= 5) {
    return { before: wAnd[1].trim(), after: wAnd[2].trim() };
  }
  return { before: s, after: '' };
}

function parseDailyReportLocal(rawText) {
  const input = String(rawText || '').trim();
  if (!input) return [];

  // First try punctuation/newline clauses when clearly structured (each clause has at most 1 duration)
  const clauses = input
    .split(/(?:[\r\n]+|[،,؛;.]|\s+(?:بعدش|بعد\s+از\s+اون|بعد\s+از\s+آن|سپس|و\s+بعد)\s+)/)
    .map(c => c.trim())
    .filter(c => c.length >= 2);
  const clauseCounts = clauses.map(c => scanAllDurationSpans(c).length);
  const items = [];
  let seq = 0;

  if (clauses.length >= 1 && clauseCounts.every(n => n <= 1) && clauseCounts.some(n => n === 1)) {
    for (const clause of clauses) {
      const spans = scanAllDurationSpans(clause);
      if (!spans.length) continue;
      const title = cleanReportItemTitle(clause, spans[0].text) || clause.slice(0, 60);
      items.push({
        id: `ri-${Date.now()}-${seq++}`,
        title: title.slice(0, 120),
        category: inferReportCategory(title + ' ' + clause),
        units: spans[0].units,
      });
    }
    return items;
  }

  // Continuous prose mode (multiple durations in a single sentence with few/no commas!)
  const norm = reportDigits(input).replace(/[‌]/g, ' ');
  const spans = scanAllDurationSpans(norm);
  if (!spans.length) {
    return [{
      id: `ri-${Date.now()}-0`,
      title: input.slice(0, 90),
      category: inferReportCategory(input),
      units: 1,
    }];
  }

  const headClean = cleanReportItemTitle(norm.slice(0, spans[0].start), '');
  const tailClean = cleanReportItemTitle(norm.slice(spans[spans.length - 1].end), '');
  const firstGapHasWords = headClean.length >= 2;
  const lastGapHasWords = tailClean.length >= 2;
  // Determine whether speaker generally says «۲ ساعت جلسه» (durationFirst) or «جلسه ۲ ساعت» (activityFirst)
  const durationFirst = !firstGapHasWords && lastGapHasWords ? true : (firstGapHasWords && !lastGapHasWords ? false : (!firstGapHasWords));

  for (let i = 0; i < spans.length; i++) {
    const sp = spans[i];
    const prevEnd = i === 0 ? 0 : spans[i - 1].end;
    const nextStart = i === spans.length - 1 ? norm.length : spans[i + 1].start;
    const beforeRaw = norm.slice(prevEnd, sp.start);
    const afterRaw = norm.slice(sp.end, nextStart);
    const afterStartsVerb = REPORT_LEADING_VERB_RE.test(afterRaw);
    const useLeft = !durationFirst || afterStartsVerb;
    let rawTitle = '';
    if (!useLeft) {
      const right = i === spans.length - 1 ? { before: afterRaw } : splitBetweenDurations(afterRaw);
      rawTitle = cleanReportItemTitle(right.before, '');
      if (!rawTitle) {
        const left = i === 0 ? { after: beforeRaw } : splitBetweenDurations(beforeRaw);
        rawTitle = cleanReportItemTitle(left.after || beforeRaw, '');
      }
      if (!rawTitle && i === 0) rawTitle = headClean;
    } else {
      const left = i === 0 ? { after: beforeRaw } : splitBetweenDurations(beforeRaw);
      rawTitle = cleanReportItemTitle(left.after, '');
      if (!rawTitle) {
        // Fallback: if this gap had no split (e.g. «بحث تراز» directly between two durations)
        rawTitle = cleanReportItemTitle(beforeRaw, '');
      }
      if (!rawTitle && !afterStartsVerb) {
        const right = i === spans.length - 1 ? { before: afterRaw } : splitBetweenDurations(afterRaw);
        rawTitle = cleanReportItemTitle(right.before, '');
      }
    }
    const title = rawTitle || sp.text;
    items.push({
      id: `ri-${Date.now()}-${seq++}`,
      title: title.slice(0, 120),
      category: inferReportCategory(title),
      units: sp.units,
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
let REPORT_USER_PICKED_DATE = false;
let REPORT_LAST_TODAY = '';
let REPORT_PENDING_AUDIO = null;
let REPORT_RECORDING = false;
let REPORT_STATUS = '';
let reportMediaRec = null;
let reportMediaStream = null;
let reportMediaChunks = [];
let reportSpeechRec = null;
let reportTimerId = null;
let reportSeconds = 0;

function resetDailyReportToToday() {
  const today = TODAY();
  REPORT_ACTIVE_DATE = today;
  REPORT_USER_PICKED_DATE = false;
  REPORT_LAST_TODAY = today;
}

async function processPendingReportAudio(targetDate, base64, mimeType) {
  REPORT_STATUS = '✨ در حال تبدیل صوت به گزارش ساختاریافته...';
  const res = await parseDailyReportWithAi({ audioBase64: base64, mimeType });
  REPORT_STATUS = '';
  const cur = getDailyReport(targetDate);
  const addedTr = String(res.transcript || '').trim();
  const prevTr = String(cur.transcript || '').trim();
  const hadExisting = Boolean(prevTr || cur.items.length);
  if (res.items.length || addedTr) {
    REPORT_PENDING_AUDIO = null;
    const nextTranscript = addedTr
      ? (prevTr ? `${prevTr}\n${addedTr}` : addedTr)
      : prevTr;
    const existingIds = new Set(cur.items.map(it => it.id));
    let seq = cur.items.length;
    const appendedItems = res.items.map(it => {
      let id = it.id;
      while (!id || existingIds.has(id)) id = `ri-${Date.now()}-${seq++}`;
      existingIds.add(id);
      return { ...it, id };
    });
    upsertDailyReport(targetDate, {
      transcript: nextTranscript,
      items: [...cur.items, ...appendedItems],
    });
    render();
    toast(
      res.items.length
        ? (hadExisting ? 'بخش جدید صوت به گزارش اضافه شد.' : 'گزارش روز از صوت ساخته و دسته‌بندی شد.')
        : 'متن صوت جدید به گزارش اضافه شد.',
      3500
    );
    return true;
  }
  REPORT_PENDING_AUDIO = { base64, mimeType, date: targetDate };
  render();
  toast('تبدیل صوت انجام نشد؛ ویس نگه داشته شد تا دوباره تلاش کنی.', 4200);
  return false;
}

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

function renderReportSyncPill() {
  const hasTeam = typeof TEAM !== 'undefined' && Boolean(TEAM?.token);
  if (!hasTeam) {
    return '<div class="report-sync-pill local"><span>ذخیره روی این دستگاه</span></div>';
  }
  const ps = typeof PERSONAL_SYNC !== 'undefined' ? PERSONAL_SYNC : null;
  if (ps?.lastError) {
    return '<div class="report-sync-pill error"><span>ذخیره محلی (خطا در ارسال به سرور)</span><button type="button" data-report-sync="1">تلاش مجدد</button></div>';
  }
  if (ps?.dirty) {
    return '<div class="report-sync-pill pending"><span>در صف ذخیره روی سرور…</span><button type="button" data-report-sync="1">ارسال الان</button></div>';
  }
  return '<div class="report-sync-pill ok"><span>ذخیره‌شده روی سرور</span></div>';
}

function dailyReportView() {
  const today = TODAY();
  if (REPORT_LAST_TODAY && REPORT_LAST_TODAY !== today) {
    REPORT_ACTIVE_DATE = today;
    REPORT_USER_PICKED_DATE = false;
  }
  REPORT_LAST_TODAY = today;
  if (!REPORT_ACTIVE_DATE || !/^\d{4}-\d{2}-\d{2}$/.test(REPORT_ACTIVE_DATE) || !REPORT_USER_PICKED_DATE) {
    REPORT_ACTIVE_DATE = today;
  }
  const activeDate = REPORT_ACTIVE_DATE;
  const isNotToday = activeDate !== today;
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
    ${isNotToday ? `<div class="report-date-warn"><span>در حال ثبت برای <b>${dateLabel(activeDate)}</b> (امروز نیست)</span><button type="button" data-report-today="1">برگشت به امروز</button></div>` : ''}

    <section class="team-card report-capture-card">
      <div class="report-capture-head">
        <b>توضیح روز به صوت یا متن</b>
        <span id="report-timer" class="report-timer" ${REPORT_RECORDING ? '' : 'hidden'}>${fa(`${mm}:${ss}`)}</span>
      </div>
      <p class="team-note">مثلاً ۲ تا ۳ دقیقه توضیح بده: «یک ساعت و ربع جلسه مدیران، نیم ساعت سیگار و استراحت، ۲۰ دقیقه پیگیری با علی، ۲ واحد بررسی فایل‌ها».</p>
      <div class="report-record-row">
        <button type="button" id="report-voice-btn" class="report-voice-btn ${REPORT_RECORDING ? 'listening' : ''}">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 15a4 4 0 0 0 4-4V7a4 4 0 0 0-8 0v4a4 4 0 0 0 4 4m7-4a7 7 0 0 1-14 0m7 7v4m-4 0h8"/></svg>
          <span>${REPORT_RECORDING ? 'پایان ضبط و تبدیل' : ((report.transcript || report.items.length) ? 'افزودن صوت جدید به گزارش' : 'ضبط صوت گزارش روز')}</span>
        </button>
      </div>
      <div id="report-status" class="ai-split-status" ${REPORT_STATUS ? '' : 'hidden'}>${esc(REPORT_STATUS)}</div>
      ${REPORT_PENDING_AUDIO ? `<div class="report-retry-box"><span>ارسال ویس ناموفق بود — صوت حفظ شده است.</span><div><button type="button" data-report-retry-audio="1">تلاش مجدد</button><button type="button" data-report-discard-audio="1">انصراف</button></div></div>` : ''}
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
      ${renderReportSyncPill()}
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

  const syncBtn = root.querySelector('[data-report-sync]');
  if (syncBtn && typeof syncPersonalDataNow === 'function') {
    syncBtn.onclick = () => {
      syncBtn.disabled = true;
      Promise.resolve(syncPersonalDataNow()).then(() => {
        render();
        toast('گزارش‌ها با سرور همگام‌سازی شدند.', 2600);
      }).catch(() => {
        render();
        toast('ارسال به سرور انجام نشد؛ اتصال اینترنت را بررسی کن.', 3500);
      });
    };
  }

  root.querySelectorAll('[data-report-date]').forEach(btn => {
    btn.onclick = () => {
      cancelDailyReportVoice();
      const picked = btn.dataset.reportDate;
      REPORT_ACTIVE_DATE = picked;
      REPORT_USER_PICKED_DATE = picked !== TODAY();
      REPORT_STATUS = '';
      render();
    };
  });

  const todayBtn = root.querySelector('[data-report-today]');
  if (todayBtn) {
    todayBtn.onclick = () => {
      cancelDailyReportVoice();
      resetDailyReportToToday();
      REPORT_STATUS = '';
      render();
    };
  }

  const retryAudioBtn = root.querySelector('[data-report-retry-audio]');
  if (retryAudioBtn) {
    retryAudioBtn.onclick = async () => {
      if (!REPORT_PENDING_AUDIO) return;
      const pending = REPORT_PENDING_AUDIO;
      retryAudioBtn.disabled = true;
      const stEl = root.querySelector('#report-status');
      if (stEl) { stEl.textContent = '✨ در حال ارسال دوبارهٔ صوت...'; stEl.hidden = false; }
      await processPendingReportAudio(pending.date || activeDate, pending.base64, pending.mimeType);
    };
  }

  const discardAudioBtn = root.querySelector('[data-report-discard-audio]');
  if (discardAudioBtn) {
    discardAudioBtn.onclick = () => {
      REPORT_PENDING_AUDIO = null;
      REPORT_STATUS = '';
      render();
    };
  }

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
        const cur = getDailyReport(activeDate);
        const existingIds = new Set(cur.items.map(it => it.id));
        let seq = cur.items.length;
        const appendedItems = res.items.map(it => {
          let id = it.id;
          while (!id || existingIds.has(id)) id = `ri-${Date.now()}-${seq++}`;
          existingIds.add(id);
          return { ...it, id };
        });
        const nextItems = [...cur.items, ...appendedItems];
        upsertDailyReport(activeDate, { transcript: res.transcript || text, items: nextItems });
        render();
        toast(
          cur.items.length
            ? 'موارد جدید به انتهای گزارش اضافه شدند.'
            : (res.source === 'ai' ? 'گزارش با هوش مصنوعی دسته‌بندی شد.' : 'گزارش به واحدهای ۱۵ دقیقه‌ای تفکیک شد.'),
          3200
        );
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
            reader.onerror = () => {
              REPORT_STATUS = '';
              render();
              toast('خواندن فایل صوتی انجام نشد؛ دوباره تلاش کن.', 3800);
            };
            reader.onload = async () => {
              const dataUrl = String(reader.result || '');
              const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
              if (!base64) {
                REPORT_STATUS = '';
                render();
                toast('فایل صوتی خالی بود؛ دوباره تلاش کن.', 3500);
                return;
              }
              await processPendingReportAudio(activeDate, base64, usedMime);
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
      if (typeof confirm === 'function' && !confirm('گزارش این روز کامل پاک شود؟')) return;
      deleteDailyReport(activeDate);
      REPORT_STATUS = '';
      render();
      toast('گزارش این روز پاک شد.', 2500);
    };
  }
}
