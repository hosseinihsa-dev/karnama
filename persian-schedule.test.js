const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

process.env.TZ = 'Asia/Tehran';
class Thursday extends Date {
  constructor(...args) { super(...(args.length ? args : ['2026-10-01T23:45:00+03:30'])); }
}
const ctx = vm.createContext({Date: Thursday, Intl, localStorage: {getItem: () => null}});
const run = code => vm.runInContext(code, ctx);
for (const file of ['core.js', 'decision.js', 'clarify.js']) run(fs.readFileSync(file, 'utf8'));
const classify = text => ctx.classify(text);

for (const [text, expected] of [
  ['ساعت ۱۶', '16:00'], ['ساعت 9', '09:00'], ['جلسه 16:45', '16:45'],
  ['ساعت ۱۶:۴۵', '16:45'], ['١٦:٤٥', '16:45'], ['16 و نیم', '16:30'],
  ['۱۵ و نیم', '15:30'], ['١٦ و ٣٠', '16:30'], ['16 و 30', '16:30'],
  ['16 صفحه', null], ['ساعت ۲۴', null], ['ساعت 16:60', null],
  ['ساعت 16:4', null], ['ساعت 16:', null], ['ساعت 16 :ناقص', null], ['ساعت 16 و 70', null],
  ['جلسه هوش مصنوعی 18', '18:00'], ['جلسه 4', '16:00'], ['گزارش فردا 9', '09:00'],
  ['18 آذر', null], ['2 روز دیگه', null], ['15 دقیقه مطالعه', null], ['فصل 3', null],
  ['فصل 3 ساعت 10', '10:00'], ['18 آذر جلسه 14', '14:00'], ['هر 8 ساعت', null],
  ['شماره 5', null], ['تا 5', null], ['تا ساعت 5', '05:00'], ['2 ساعته', null], ['جلسه 10 دیگه', '10:00'],
  ['2-3 روز', null], ['10-12 دقیقه', null], ['15-20 درصد', null], ['نسخه 2-3', null], ['ساعت کاری 8', null]
]) assert.equal(classify(text).time, expected, text);

for (const [text, expected] of [
  ['فردا','02'], ...['پس فردا','پس‌فردا','پسفردا'].map(t => [t,'03']),
  ...['هفته‌ی بعد','هفته ی بعد','هفته بعد'].map(t => [t,'08']),
  ['جمعه هفته بعد','09'], ['یک روز دیگه','03'], ['۲ روز دیگر','04'],
  ['سه روز دیگه','05'], ['٣ روز دیگر','05'], ['هفت روز بعد','10']
]) {
  const parsed = classify(text);
  assert.equal(parsed.date, '2026-10-' + expected, text);
  assert.equal(parsed.rep, null, text);
}
for (const [text, day] of [['هر سه شنبه','06'],['هر سه‌شنبه','06'],['هر دو‌شنبه','05'],
                          ['هر پنجشنبه','01'],['هر جمعه','02']]) {
  assert.equal(classify(text).date, '2026-10-' + day);
  assert.equal(classify(text).rep, 'هر هفته');
}
for (const text of ['تماس با علی سه روز دیگه','گزارش هفته‌ی بعد','تماس با علی ۱۶ و نیم']) {
  assert.equal(ctx.detectImportantAmbiguity({...classify(text), note:text}), null);
}
run("S.tasks=[{id:1,title:'نمونه',date:TODAY(),time:'9:00'}]");
assert.equal(run("duplicateOf({...S.tasks[0],time:'09:00'}).id"), 1);
assert.equal(run("mergeSeries(S.tasks)[0].time"), '09:00');

// Spoken & numeric Jalali dates relative to 2026-10-01 (1405/07/09):
// Month 4 (Tir) has passed in 1405 -> resolves to 1406/04/23; Month 9 (Azar) is upcoming -> 1405/09/18.
for (const [text, expectedDate, expectedTime] of [
  ['جلسه بیست و سه ی چهار', '2027-07-14', null],
  ['جلسه بیست و سه چهار', '2027-07-14', null],
  ['کار بیست و سوم چهارم', '2027-07-14', null],
  ['جلسه ۲۳ ی ۴ ساعت ۱۶', '2027-07-14', '16:00'],
  ['ارسال گزارش ۲۳/۴', '2027-07-14', null],
  ['قرار ۱۸ آذر', '2026-12-09', null],
  ['خرید ۲ عدد نان صفحه ۱۲', '2026-10-01', null],
  ['جلسه سه چهار بار', '2026-10-01', null],
  ['گزارش دو سه روز دیگه', '2026-10-05', null],
]) {
  const res = classify(text);
  assert.equal(res.date, expectedDate, text);
  assert.equal(res.time, expectedTime, text);
  const jp = run(`jparts(${JSON.stringify(res.date)})`);
  if (expectedDate === '2027-07-14') assert.deepEqual({ y: jp.y, m: jp.m, d: jp.d }, { y: 1406, m: 4, d: 23 });
  if (expectedDate === '2026-12-09') assert.deepEqual({ y: jp.y, m: jp.m, d: jp.d }, { y: 1405, m: 9, d: 18 });
}
assert.equal(ctx.titleFrom('جلسه بیست و سه ی چهار ساعت 16'), 'جلسه');

// Spoken fractional & minute-suffixed Persian times + clean title stripping & duration guards
for (const [text, expectedTime, expectedTitle] of [
  ['جلسه 14 و ربع', '14:15', 'جلسه'],
  ['جلسه ساعت 14 و یک ربع', '14:15', 'جلسه'],
  ['جلسه 14 و 15 دقیقه', '14:15', 'جلسه'],
  ['جلسه 14 و 13', '14:13', 'جلسه'],
  ['جلسه ساعت 14 و 30', '14:30', 'جلسه'],
  ['جلسه 14 و 30 دقیقه', '14:30', 'جلسه'],
  ['جلسه 14 و 45', '14:45', 'جلسه'],
  ['جلسه 14 و 45 دقیقه', '14:45', 'جلسه'],
  ['جلسه 14 و 5 دقیقه', '14:05', 'جلسه'],
  ['جلسه ۱۴ و سی', '14:30', 'جلسه'],
  ['جلسه ساعت چهارده و سی دقیقه', '14:30', 'جلسه'],
  ['جلسه ۱۴ و چهل و پنج دقیقه', '14:45', 'جلسه'],
  ['جلسه ۲ و ربع بعدازظهر', '14:15', 'جلسه'],
  ['جلسه یک ربع به سه عصر', '14:45', 'جلسه'],
  ['تماس ۲۳ و ۲۴ آذر', null, 'تماس و آذر'],
  ['مرور فصل ۴ و ۵', null, 'مرور فصل ۴ و ۵'],
  ['جلسه ۲ و ۳ روز دیگه', null, 'جلسه ۲ و'],
]) {
  const res = classify(text);
  assert.equal(res.time, expectedTime, text);
  if (expectedTime) {
    assert.equal(ctx.titleFrom(text), expectedTitle, 'title for ' + text);
    assert.equal(res.meta?.durationMin, undefined, 'clock minute must not become duration for ' + text);
  }
}
