const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const ctx = vm.createContext({
  Date,
  Intl,
  crypto: require('node:crypto').webcrypto,
  localStorage: { getItem: () => null, setItem: () => {} },
});
vm.runInContext(fs.readFileSync('core.js', 'utf8'), ctx);

const karimi = { userId: 'u1', displayName: 'کریمی', teamId: 't1', teamName: 'فنی' };
const rezaei = { userId: 'u2', displayName: 'رضایی', teamId: 't1', teamName: 'فنی' };
const ahmadi = { userId: 'u3', displayName: 'احمدی', teamId: 't2', teamName: 'پشتیبانی' };
const ali = { userId: 'u4', displayName: 'علی', teamId: 't1', teamName: 'فنی' };
const aliRezaei = { userId: 'u5', displayName: 'علی رضایی', teamId: 't1', teamName: 'فنی' };
const hediye = { userId: 'u6', displayName: 'هدیه', teamId: 't1', teamName: 'فنی' };
const elahe = { userId: 'u7', displayName: 'الهه', teamId: 't1', teamName: 'فنی' };
const drKarimi = { userId: 'u8', displayName: 'دکتر کریمی', teamId: 't2', teamName: 'پشتیبانی' };

const mousaviGrafik = { userId: 'u10', displayName: 'موسوی', teamId: 'tg', teamName: 'گرافیک' };
const mousaviFani = { userId: 'u11', displayName: 'موسوی', teamId: 'tf', teamName: 'فنی' };

const teammates = [karimi, rezaei, ahmadi, ali, aliRezaei, hediye, elahe];
const teammatesWithDuplicate = [karimi, mousaviGrafik, mousaviFani];

const plain=v=>JSON.parse(JSON.stringify(v));

test('assigneeMention returns none when teammates empty or missing or no match', () => {
  assert.deepEqual(plain(ctx.assigneeMention('گزارش برای کریمی', [])), {
    status: 'none',
    match: null,
    candidates: [],
    matchedText: '',
  });
  assert.deepEqual(plain(ctx.assigneeMention('گزارش برای کریمی')), {
    status: 'none',
    match: null,
    candidates: [],
    matchedText: '',
  });
  assert.deepEqual(plain(ctx.assigneeMention('خرید نان فردا', teammates)), {
    status: 'none',
    match: null,
    candidates: [],
    matchedText: '',
  });
});

test('assigneeMention matches prepositions, honorifics, and returns matchedText', () => {
  const res = ctx.assigneeMention('گزارش هفتگی رو برای آقای کریمی فردا ساعت ۱۰ ثبت کن', teammates);
  assert.equal(res.status, 'matched');
  assert.equal(res.match.userId, karimi.userId);
  assert.equal(res.candidates.length, 1);
  assert.equal(res.matchedText, 'برای آقای کریمی');

  const resBe = ctx.assigneeMention('ارسال فاکتور به خانم رضایی', teammates);
  assert.equal(resBe.status, 'matched');
  assert.equal(resBe.match.userId, rezaei.userId);
  assert.equal(resBe.matchedText, 'به خانم رضایی');

  const resVase = ctx.assigneeMention('طراحی پوستر واسه دکتر احمدی', teammates);
  assert.equal(resVase.status, 'matched');
  assert.equal(resVase.match.userId, ahmadi.userId);
  assert.equal(resVase.matchedText, 'واسه دکتر احمدی');

  const resBare = ctx.assigneeMention('پیگیری قرارداد برای کریمی', teammates);
  assert.equal(resBare.status, 'matched');
  assert.equal(resBare.match.userId, karimi.userId);
  assert.equal(resBare.matchedText, 'برای کریمی');
});

test('assigneeMention normalizes Arabic/Persian variants, ZWNJ, and diacritics while preserving matchedText span', () => {
  const res = ctx.assigneeMention('گزارش برای\u200cآقای كریمیِ فردا', teammates);
  assert.equal(res.status, 'matched');
  assert.equal(res.match.userId, karimi.userId);
  assert.equal(res.matchedText, 'برای\u200cآقای كریمیِ');

  const resYe = ctx.assigneeMention('ارسال فایل به هديه', teammates);
  assert.equal(resYe.status, 'matched');
  assert.equal(resYe.match.userId, hediye.userId);
  assert.equal(resYe.matchedText, 'به هديه');

  const resHeh = ctx.assigneeMention('ارسال فایل به الهۀ', teammates);
  assert.equal(resHeh.status, 'matched');
  assert.equal(resHeh.match.userId, elahe.userId);
  assert.equal(resHeh.matchedText, 'به الهۀ');
});

test('assigneeMention prefers longest displayName match and enforces word boundaries', () => {
  const resLong = ctx.assigneeMention('گزارش برای علی رضایی فردا', teammates);
  assert.equal(resLong.status, 'matched');
  assert.equal(resLong.match.userId, aliRezaei.userId);
  assert.equal(resLong.matchedText, 'برای علی رضایی');

  const resDr = ctx.assigneeMention('ارسال فایل برای دکتر کریمی', [...teammates, drKarimi]);
  assert.equal(resDr.status, 'matched');
  assert.equal(resDr.match.userId, drKarimi.userId);
  assert.equal(resDr.matchedText, 'برای دکتر کریمی');

  const resBoundary = ctx.assigneeMention('گزارش برای کریمیان فردا', teammates);
  assert.equal(resBoundary.status, 'none');
  assert.equal(resBoundary.matchedText, '');
});

test('assigneeMention reports ambiguous when duplicate displayName matches across teams', () => {
  const res = ctx.assigneeMention('طراحی بنر برای موسوی', teammatesWithDuplicate);
  assert.equal(res.status, 'ambiguous');
  assert.equal(res.match, null);
  assert.equal(res.candidates.length, 2);
  assert.deepEqual(plain(res.candidates.map(c => c.teamId)), ['tg', 'tf']);
  assert.equal(res.matchedText, 'برای موسوی');
});

test('assigneeMention disambiguates duplicate displayName with team qualifier', () => {
  const res1 = ctx.assigneeMention('گزارش برای موسوی در تیم گرافیک', teammatesWithDuplicate);
  assert.equal(res1.status, 'matched');
  assert.equal(res1.match.userId, mousaviGrafik.userId);
  assert.equal(res1.match.teamId, 'tg');
  assert.equal(res1.matchedText, 'برای موسوی در تیم گرافیک');

  const res2 = ctx.assigneeMention('گزارش برای موسوی توی تیم فنی', teammatesWithDuplicate);
  assert.equal(res2.status, 'matched');
  assert.equal(res2.match.userId, mousaviFani.userId);
  assert.equal(res2.match.teamId, 'tf');
  assert.equal(res2.matchedText, 'برای موسوی توی تیم فنی');

  const res3 = ctx.assigneeMention('گزارش برای موسوی تیم گرافیک', teammatesWithDuplicate);
  assert.equal(res3.status, 'matched');
  assert.equal(res3.match.userId, mousaviGrafik.userId);
  assert.equal(res3.matchedText, 'برای موسوی تیم گرافیک');
});

test('assigneeMention ignores non-teammate prepositions and marks multiple distinct matches ambiguous', () => {
  const resIgnore = ctx.assigneeMention('لوازم برای جلسه رو به کریمی بده', teammates);
  assert.equal(resIgnore.status, 'matched');
  assert.equal(resIgnore.match.userId, karimi.userId);
  assert.equal(resIgnore.matchedText, 'به کریمی');

  const resMulti = ctx.assigneeMention('هماهنگی برای کریمی و به رضایی', teammates);
  assert.equal(resMulti.status, 'ambiguous');
  assert.equal(resMulti.match, null);
  assert.equal(resMulti.candidates.length, 2);
  assert.equal(resMulti.matchedText, '');
});

test('titleFrom strips matched assignee phrase and keeps backward compatibility', () => {
  assert.equal(
    ctx.titleFrom('گزارش هفتگی رو برای آقای کریمی فردا ساعت ۱۰ ثبت کن', teammates),
    'گزارش هفتگی'
  );
  assert.equal(
    ctx.titleFrom('طراحی بنر برای موسوی', teammatesWithDuplicate),
    'طراحی بنر'
  );
  assert.equal(
    ctx.titleFrom('گزارش مالی برای موسوی در تیم گرافیک', teammatesWithDuplicate),
    'گزارش مالی'
  );
  assert.equal(
    ctx.titleFrom('گزارش هفتگی رو برای\u200cآقای كریمیِ فردا ساعت ۱۰ ثبت کن', teammates),
    'گزارش هفتگی'
  );
  // Backward compatible when teammates is omitted or empty
  assert.equal(
    ctx.titleFrom('فردا حتماً با آقای رضایی تماس بگیرم و درباره مبلغ نهایی قرارداد سایت صحبت کنم'),
    'تماس با آقای رضایی درباره قرارداد سایت'
  );
  assert.equal(ctx.titleFrom('خرید نان'), 'خرید نان');
  assert.equal(ctx.titleFrom('خرید نان', []), 'خرید نان');

  // Exact span replacement preserves compound surname 'کریمی‌زاده'
  const mentionCompound = ctx.assigneeMention('فایل برای کریمی‌زاده رو برای کریمی بفرست', teammates);
  assert.equal(mentionCompound.status, 'matched');
  assert.equal(mentionCompound.match.userId, karimi.userId);
  assert.equal(mentionCompound.matchedText, 'برای کریمی');
  assert.equal(
    ctx.titleFrom('فایل برای کریمی‌زاده رو برای کریمی بفرستم', teammates),
    'ارسال فایل برای کریمی‌زاده'
  );
  assert.equal(
    ctx.titleFrom('فایل برای کریمی‌زاده رو برای کریمی بفرست', teammates),
    'فایل برای کریمی‌زاده رو بفرست'
  );
});

const abolfazlAbbasi = { userId: 'u12', displayName: 'ابولفضل عباسی', teamId: 't1', teamName: 'فنی' };
const abolfazlRezaei = { userId: 'u13', displayName: 'ابوالفضل رضایی', teamId: 't2', teamName: 'پشتیبانی' };
const abdolrezaMohammadi = { userId: 'u14', displayName: 'عبدلرضا محمدی', teamId: 't1', teamName: 'فنی' };

test('assigneeMention supports برا preposition, Persian spelling normalization, and partial token matching', () => {
  const resBra = ctx.assigneeMention('گزارش برا کریمی فردا 10', teammates);
  assert.equal(resBra.status, 'matched');
  assert.equal(resBra.match.userId, karimi.userId);
  assert.equal(resBra.matchedText, 'برا کریمی');

  const resSpelling = ctx.assigneeMention('فایل برای ابوالفضل فردا', [...teammates, abolfazlAbbasi]);
  assert.equal(resSpelling.status, 'matched');
  assert.equal(resSpelling.match.userId, abolfazlAbbasi.userId);
  assert.equal(resSpelling.matchedText, 'برای ابوالفضل');
  assert.equal(ctx.titleFrom('فایل برای ابوالفضل فردا', [...teammates, abolfazlAbbasi]), 'فایل');

  const resAbdol = ctx.assigneeMention('فایل برای عبدالرضا فردا', [...teammates, abdolrezaMohammadi]);
  assert.equal(resAbdol.status, 'matched');
  assert.equal(resAbdol.match.userId, abdolrezaMohammadi.userId);
  assert.equal(resAbdol.matchedText, 'برای عبدالرضا');
});

test('assigneeMention matches bare teammate names without prepositions and detects partial ambiguity', () => {
  const resBare = ctx.assigneeMention('ابوالفضل گزارش را ارسال کند', [...teammates, abolfazlAbbasi]);
  assert.equal(resBare.status, 'matched');
  assert.equal(resBare.match.userId, abolfazlAbbasi.userId);
  assert.equal(resBare.matchedText, 'ابوالفضل');
  assert.equal(
    ctx.titleFrom('ابوالفضل گزارش را ارسال کند', [...teammates, abolfazlAbbasi]),
    'گزارش را ارسال کند'
  );

  const resAmbPrep = ctx.assigneeMention('فایل برای ابوالفضل فردا', [abolfazlAbbasi, abolfazlRezaei]);
  assert.equal(resAmbPrep.status, 'ambiguous');
  assert.equal(resAmbPrep.match, null);
  assert.deepEqual(plain(resAmbPrep.candidates.map(c => c.userId)), ['u12', 'u13']);
  assert.equal(resAmbPrep.matchedText, 'برای ابوالفضل');

  const resAmbBare = ctx.assigneeMention('ابوالفضل گزارش را ارسال کند', [abolfazlAbbasi, abolfazlRezaei]);
  assert.equal(resAmbBare.status, 'ambiguous');
  assert.equal(resAmbBare.match, null);
  assert.deepEqual(plain(resAmbBare.candidates.map(c => c.userId)), ['u12', 'u13']);
  assert.equal(resAmbBare.matchedText, 'ابوالفضل');
});

test('assigneeMention avoids false matches on common words and ZWNJ compounds', () => {
  for (const text of ['گزارش برای پروژه', 'خرید نان', 'تماس با دکتر', 'میر\u200cعلی گزارش را ارسال کند']) {
    const res = ctx.assigneeMention(text, [...teammates, drKarimi, abolfazlAbbasi]);
    assert.equal(res.status, 'none', text);
    assert.equal(res.matchedText, '', text);
  }
});

const teamsList = [
  { id: 't-ai', name: 'هوش مصنوعی' },
  { id: 't-en', name: 'AI' },
  { id: 't-gfx', name: 'گرافیک' },
  { id: 't-mgmt', name: 'مدیریت' },
];

test('teamMention detects team phrases, self-inclusion hints, ambiguity, and none cases', () => {
  assert.deepEqual(plain(ctx.teamMention('جلسه اسکرام برای تیم هوش مصنوعی فردا 10', teamsList)), {
    status: 'matched',
    match: { id: 't-ai', name: 'هوش مصنوعی' },
    candidates: [{ id: 't-ai', name: 'هوش مصنوعی' }],
    matchedText: 'برای تیم هوش مصنوعی',
    includeSelfHint: false,
  });

  const resBra = ctx.teamMention('بررسی مدل برا تیم AI فردا', teamsList);
  assert.equal(resBra.status, 'matched');
  assert.equal(resBra.match.id, 't-en');
  assert.equal(resBra.matchedText, 'برا تیم AI');
  assert.equal(resBra.includeSelfHint, false);

  const resBe = ctx.teamMention('ارسال فایل به تیم گرافیک', teamsList);
  assert.equal(resBe.status, 'matched');
  assert.equal(resBe.match.id, 't-gfx');
  assert.equal(resBe.matchedText, 'به تیم گرافیک');
  assert.equal(resBe.includeSelfHint, false);

  const resWithSelf = ctx.teamMention('جلسه هفتگی با تیم مدیریت فردا', teamsList);
  assert.equal(resWithSelf.status, 'matched');
  assert.equal(resWithSelf.match.id, 't-mgmt');
  assert.equal(resWithSelf.matchedText, 'با تیم مدیریت');
  assert.equal(resWithSelf.includeSelfHint, true);

  const resMeAndTeam = ctx.teamMention('بررسی اسپرینت من و تیم هوش مصنوعی', teamsList);
  assert.equal(resMeAndTeam.status, 'matched');
  assert.equal(resMeAndTeam.match.id, 't-ai');
  assert.equal(resMeAndTeam.includeSelfHint, true);

  const resAll = ctx.teamMention('کل تیم گرافیک گزارش بفرستد', teamsList);
  assert.equal(resAll.status, 'matched');
  assert.equal(resAll.match.id, 't-gfx');
  assert.equal(resAll.matchedText, 'کل تیم گرافیک');

  const resBareTeam = ctx.teamMention('جلسه اسکرام تیم هوش مصنوعی', teamsList);
  assert.equal(resBareTeam.status, 'matched');
  assert.equal(resBareTeam.match.id, 't-ai');
  assert.equal(resBareTeam.matchedText, 'تیم هوش مصنوعی');

  const resDup = ctx.teamMention('گزارش برای تیم فنی', [
    { id: 'f1', name: 'فنی' },
    { id: 'f2', name: 'فنی' },
  ]);
  assert.equal(resDup.status, 'ambiguous');
  assert.equal(resDup.match, null);
  assert.equal(resDup.candidates.length, 2);

  assert.deepEqual(plain(ctx.teamMention('خرید نان فردا', teamsList)), {
    status: 'none',
    match: null,
    candidates: [],
    matchedText: '',
    includeSelfHint: false,
  });
});

test('titleFrom strips teamMention when assigneeMention did not match and matches combined projects', () => {
  assert.equal(
    ctx.titleFrom('جلسه اسکرام برای تیم هوش مصنوعی فردا ساعت 10', [], teamsList),
    'جلسه اسکرام'
  );
  assert.equal(
    ctx.titleFrom('جلسه هفتگی با تیم مدیریت فردا', teammates, teamsList),
    'جلسه هفتگی'
  );
  // Teammate qualifier still takes precedence
  assert.equal(
    ctx.titleFrom('گزارش مالی برای موسوی در تیم گرافیک', teammatesWithDuplicate, teamsList),
    'گزارش مالی'
  );
  // projectMention works across personal + team projects
  const combinedProjects = [
    { id: 'p1', name: 'داشبورد' },
    { id: 'tp1', name: 'نسخه دوم', teamId: 't-ai' },
  ];
  assert.equal(ctx.projectMention('طراحی در پروژه نسخه دوم فردا', combinedProjects), 'tp1');
});

test('explicit teamMention preempts bare teammate match, while prep teammate match keeps top priority and bare honorifics strip cleanly', () => {
  const faniTeam = { id: 't1', name: 'فنی' };
  const aiTeam = { id: 't-ai', name: 'هوش مصنوعی' };
  const allTeams = [faniTeam, aiTeam];

  // 'بررسی گزارش علی برای تیم فنی' -> explicit team 'فنی' wins over bare 'علی', preserving 'علی' in title
  assert.equal(
    ctx.assigneeMention('بررسی گزارش علی برای تیم فنی', teammates, { allowBare: false }).status,
    'none'
  );
  assert.equal(
    ctx.teamMention('بررسی گزارش علی برای تیم فنی', allTeams).match.id,
    't1'
  );
  assert.equal(
    ctx.titleFrom('بررسی گزارش علی برای تیم فنی', teammates, allTeams),
    'بررسی گزارش علی'
  );

  // 'جلسه با تیم هوش مصنوعی با علی' -> explicit team 'هوش مصنوعی' (with includeSelfHint) wins over bare 'علی'
  const aiMatch = ctx.teamMention('جلسه با تیم هوش مصنوعی با علی', allTeams);
  assert.equal(aiMatch.status, 'matched');
  assert.equal(aiMatch.match.id, 't-ai');
  assert.equal(aiMatch.includeSelfHint, true);
  assert.equal(
    ctx.titleFrom('جلسه با تیم هوش مصنوعی با علی', teammates, allTeams),
    'جلسه با علی'
  );

  // Bare honorific preceding matched bare teammate is stripped cleanly without leaving dangling 'آقای'
  const bareHonorific = ctx.assigneeMention('آقای ابوالفضل گزارش را ارسال کند', [...teammates, abolfazlAbbasi]);
  assert.equal(bareHonorific.status, 'matched');
  assert.equal(bareHonorific.match.userId, abolfazlAbbasi.userId);
  assert.equal(bareHonorific.matchedText, 'آقای ابوالفضل');
  assert.equal(
    ctx.titleFrom('آقای ابوالفضل گزارش را ارسال کند', [...teammates, abolfazlAbbasi], allTeams),
    'گزارش را ارسال کند'
  );
});

test('titleFrom strips bare clocks and self-inclusion phrases while keeping non-clock numbers', () => {
  const abolfazlAbbasi = { userId: 'u4', displayName: 'ابوالفضل عباسی', teamId: 't-ai', teamName: 'تیم AI' };
  const allTeams = [{ id: 't-ai', name: 'تیم AI' }];

  assert.equal(ctx.titleFrom('جلسه هوش مصنوعی 18'), 'جلسه هوش مصنوعی');
  assert.equal(ctx.titleFrom('خرید 2 عدد نان صفحه 12'), 'خرید 2 عدد نان صفحه 12');
  assert.equal(ctx.titleFrom('ارسال گزارش برای ابولفضل ۱۴:۳۰', [abolfazlAbbasi], allTeams), 'ارسال گزارش');
  assert.equal(ctx.titleFrom('تماس با ابولفضل 16', [abolfazlAbbasi], allTeams), 'تماس');

  for (const phrase of [
    'جلسه اسکرام برای تیم ai خودم هم هستم 18',
    'جلسه اسکرام برای تیم ai من هم هستم',
    'جلسه اسکرام برای تیم ai با حضور خودم 18',
  ]) {
    const m = ctx.teamMention(phrase, allTeams);
    assert.equal(m.status, 'matched', phrase);
    assert.equal(m.includeSelfHint, true, phrase);
    assert.equal(ctx.titleFrom(phrase, [abolfazlAbbasi], allTeams), 'جلسه اسکرام');
  }
});

test('teamMention handles generic team phrases (برای همه تیم، برای کل تیم، برای تیم) for 1 team and multiple teams', () => {
  const singleTeam = [{ id: 't1', name: 'تیم AI' }];
  const multiTeams = [{ id: 't1', name: 'تیم AI' }, { id: 't2', name: 'گرافیک' }];

  for (const phrase of [
    'جلسه اسکرام برای همه تیم فردا',
    'گزارش کار برای کل تیم ساعت ۱۰',
    'هماهنگی برای تیم',
    'کار مهم کل تیم',
  ]) {
    const m1 = ctx.teamMention(phrase, singleTeam);
    assert.equal(m1.status, 'matched', phrase);
    assert.equal(m1.match.id, 't1', phrase);

    const m2 = ctx.teamMention(phrase, multiTeams);
    assert.equal(m2.status, 'ambiguous', phrase);
    assert.equal(m2.candidates.length, 2, phrase);
  }

  // Generic با تیم sets includeSelfHint
  const withSelf = ctx.teamMention('جلسه هماهنگی با تیم فردا', singleTeam);
  assert.equal(withSelf.status, 'matched');
  assert.equal(withSelf.includeSelfHint, true);

  // Bare 'تیم' without preposition or quantifier must NOT match
  assert.equal(ctx.teamMention('پیگیری هفتگی تیم', singleTeam).status, 'none');

  // Empty teams still returns none
  assert.equal(ctx.teamMention('گزارش برای همه تیم', []).status, 'none');

  // Title strips generic team phrase cleanly
  assert.equal(ctx.titleFrom('جلسه اسکرام برای همه تیم فردا 18', [], singleTeam), 'جلسه اسکرام');
});

test('titleFrom keeps primary contact target when purpose or topic mentions another honorific person', () => {
  assert.equal(
    ctx.titleFrom('فردا تماس با سید مساعد برای هماهنگی با آقای گلکار'),
    'تماس با سید مساعد برای هماهنگی با آقای گلکار'
  );
  assert.equal(
    ctx.titleFrom('فردا تماس با سید مساعد به جهت هماهنگی با آقای گلکار'),
    'تماس با سید مساعد به جهت هماهنگی با آقای گلکار'
  );
  assert.equal(
    ctx.titleFrom('فردا تماس با سید مساعد درباره آقای گلکار'),
    'تماس با سید مساعد درباره آقای گلکار'
  );
  assert.equal(
    ctx.titleFrom('فردا تماس با آقای حسینی برای هماهنگی با آقای گلکار ساعت ۱۴'),
    'تماس با آقای حسینی برای هماهنگی با آقای گلکار'
  );
  assert.equal(
    ctx.titleFrom('فردا با آقای حسینی تماس بگیرم برای هماهنگی با آقای گلکار'),
    'تماس با آقای حسینی برای هماهنگی با آقای گلکار'
  );
  const callWithReason = ctx.splitTaskText('با مدیر تماس بگیرم چون آقای گلکار منتظره');
  assert.equal(callWithReason.title, 'با مدیر تماس بگیرم');
  assert.equal(callWithReason.note, 'چون آقای گلکار منتظره');
});

test('analyzeAssigneeMention detects coordinated multi-teammates and titleFrom strips all matched names', () => {
  const abbasi = { userId: 'u-ab', displayName: 'عباسی', teamId: 't-ai', teamName: 'AI' };
  const fazeli = { userId: 'u-fa', displayName: 'فاضلی', teamId: 't-ai', teamName: 'AI' };
  const karimi = { userId: 'u-ka', displayName: 'کریمی', teamId: 't-ai', teamName: 'AI' };
  const teamPool = [abbasi, fazeli, karimi];

  const two = ctx.analyzeAssigneeMention('جلسه برای عباسی و فاضلی فردا ساعت ۱۰', teamPool, { allowBare: false });
  assert.equal(two.status, 'ambiguous');
  assert.deepEqual(plain(two.candidates.map(c => c.userId)), ['u-ab', 'u-fa']);
  assert.equal(two.includeSelfHint, false);
  assert.equal(
    ctx.titleFrom('جلسه برای عباسی و فاضلی فردا ساعت ۱۰', teamPool, [{ id: 't-ai', name: 'AI' }]),
    'جلسه'
  );

  const threeWithSelf = ctx.analyzeAssigneeMention('هماهنگی برای عباسی، فاضلی و کریمی خودم هم هستم ساعت 14', teamPool, { allowBare: false });
  assert.deepEqual(plain(threeWithSelf.candidates.map(c => c.userId)), ['u-ab', 'u-fa', 'u-ka']);
  assert.equal(threeWithSelf.includeSelfHint, true);
  assert.equal(
    ctx.titleFrom('هماهنگی برای عباسی، فاضلی و کریمی خودم هم هستم ساعت 14', teamPool, [{ id: 't-ai', name: 'AI' }]),
    'هماهنگی'
  );
});

test('splitTaskText separates explicit note cues, newlines, and long details cleanly without keeping schedule/assignee noise', () => {
  const abbasi = { userId: 'u-ab', displayName: 'عباسی', teamId: 't-ai', teamName: 'AI' };
  const cueRes = ctx.splitTaskText('فردا ساعت ۱۴:۳۰ جلسه با عباسی نکته فایل بودجه آذر هم آورده شود', [abbasi]);
  assert.equal(cueRes.explicit, true);
  assert.match(cueRes.title, /^جلسه/);
  assert.equal(cueRes.note, 'فایل بودجه آذر هم آورده شود');

  const shortRes = ctx.splitTaskText('گزارش هفتگی فردا ساعت ۱۰');
  assert.equal(shortRes.title, 'گزارش هفتگی');
  assert.equal(shortRes.note, '');
  assert.equal(shortRes.explicit, false);

  const nlRes = ctx.splitTaskText('تماس با مدیر\nدرباره تمدید قرارداد فصل جدید');
  assert.equal(nlRes.explicit, true);
  assert.equal(nlRes.title, 'تماس با مدیر');
  assert.equal(nlRes.note, 'درباره تمدید قرارداد فصل جدید');
});
