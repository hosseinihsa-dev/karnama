const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');

test('a Cloudflare alarm sends once and advances to the next reminder', async () => {
  let now = 1_800_000_000_000;
  let alarmAt, delivered = 0;
  const records = new Map();
  const stages = [];
  const source = fs.readFileSync(require('node:path').join(__dirname, 'worker.js'), 'utf8')
    .replace(/^import .*;$/gm, '').replace('export default', 'globalThis.router =')
    .replace('export class ReminderDevice', 'globalThis.ReminderDevice = class');
  const context = vm.createContext({
    URL, Response, Headers, AbortSignal, TextDecoder,
    Date: {now: () => now},
    DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } },
    webPush: {generateRequestDetails: (subscription, payload) => {
      stages.push(JSON.parse(payload).minutes);
      return {endpoint:subscription.endpoint, method:'POST'};
    }},
    fetch: async (_, options) => {
      assert.equal(options.redirect, 'manual');
      delivered++;
      return new Response(null, {status:201});
    },
  });
  vm.runInContext(source, context);
  const storage = {
    get: async key => structuredClone(records.get(key)),
    put: async (key, value) => { records.set(key, structuredClone(value)); },
    delete: async key => { records.delete(key); },
    setAlarm: async at => { alarmAt = at; },
    deleteAlarm: async () => { alarmAt = undefined; },
  };
  const device = new context.ReminderDevice({storage}, {});
  const times = [now + 20 * 60_000, now + 40 * 60_000];
  const subscription = {endpoint:'https://fcm.googleapis.com/wp/test', keys:{p256dh:'a'.repeat(87), auth:'b'.repeat(22)}};
  const put = () => device.fetch(new Request('https://example.com/schedule', {
    method:'PUT', body:JSON.stringify({subscription, times}),
  }));
  assert.equal((await put()).status, 200);
  assert.equal(alarmAt, now + 5 * 60_000);
  // The test button schedules a due time 16 minutes away for a push in one minute.
  times[0]=now+16*60_000;
  await put();
  assert.equal(alarmAt,now+60_000);
  now = alarmAt;
  await device.alarm();
  assert.equal(delivered, 1);
  const status = await device.fetch(new Request('https://example.com/schedule'));
  assert.equal((await status.json()).diagnostic.status, 201);
  await put();
  assert.equal(alarmAt, now + 10 * 60_000);
  await device.alarm();
  assert.equal(delivered, 1);
  now = alarmAt;
  await device.alarm();
  assert.deepEqual(stages, [15,5]);
  await put();
  await device.alarm();
  assert.equal(delivered, 2);
  await device.fetch(new Request('https://example.com/schedule', {method:'DELETE'}));
  assert.equal(alarmAt, undefined);

  // Also accepts non-FCM Web Push endpoints such as Apple Web Push (iOS Home Screen PWA)
  const appleSub = {endpoint: 'https://web.push.apple.com/QBSomeAppleEndpointToken123', keys: {p256dh: 'A'.repeat(87) + '=', auth: 'B'.repeat(22) + '=='}};
  const appleRes = await device.fetch(new Request('https://example.com/schedule', {
    method: 'PUT', body: JSON.stringify({subscription: appleSub, times: [now + 20 * 60_000]}),
  }));
  assert.equal(appleRes.status, 200);
});

test('custom reminders schedule sends exactly one push at the configured leadMinutes', async () => {
  let now = 1_800_000_000_000;
  let alarmAt;
  const records = new Map();
  const payloads = [];
  const source = fs.readFileSync(require('node:path').join(__dirname, 'worker.js'), 'utf8')
    .replace(/^import .*;$/gm, '').replace('export default', 'globalThis.router =')
    .replace('export class ReminderDevice', 'globalThis.ReminderDevice = class');
  const context = vm.createContext({
    URL, Response, Headers, AbortSignal, TextDecoder,
    Date: {now: () => now},
    DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } },
    webPush: {generateRequestDetails: (subscription, payload) => {
      payloads.push(JSON.parse(payload));
      return {endpoint: subscription.endpoint, method: 'POST'};
    }},
    fetch: async () => new Response(null, {status: 201}),
  });
  vm.runInContext(source, context);
  const storage = {
    get: async key => structuredClone(records.get(key)),
    put: async (key, value) => { records.set(key, structuredClone(value)); },
    delete: async key => { records.delete(key); },
    setAlarm: async at => { alarmAt = at; },
    deleteAlarm: async () => { alarmAt = undefined; },
  };
  const device = new context.ReminderDevice({storage}, {});
  const subscription = {endpoint: 'https://fcm.googleapis.com/wp/custom', keys: {p256dh: 'a'.repeat(87), auth: 'b'.repeat(22)}};
  const due1 = now + 60 * 60_000; // 1 hour from now, lead 30 min -> fires in 30 min
  const due2 = now + 20 * 60_000; // 20 min from now, lead 0 min -> fires in 20 min
  const res = await device.fetch(new Request('https://example.com/schedule', {
    method: 'PUT',
    body: JSON.stringify({subscription, times: [due1, due2], reminders: [{due: due1, leadMinutes: 30}, {due: due2, leadMinutes: 0}]}),
  }));
  assert.equal(res.status, 200);
  assert.equal(alarmAt, now + 20 * 60_000, 'earliest custom reminder (due2 at 0 min lead) should fire first');
  now = alarmAt;
  await device.alarm();
  assert.equal(payloads.length, 1);
  assert.deepEqual(payloads[0], {due: due2, minutes: 0});
  assert.equal(alarmAt, due1 - 30 * 60_000, 'next alarm should advance to due1 - 30 min');
  now = alarmAt;
  await device.alarm();
  assert.equal(payloads.length, 2);
  assert.deepEqual(payloads[1], {due: due1, minutes: 30});
});

test('AI endpoints parse text and transcribe inline audio via Gemini', async () => {
  const calls = [];
  const source = fs.readFileSync(require('node:path').join(__dirname, 'worker.js'), 'utf8')
    .replace(/^import .*;$/gm, '').replace('export default', 'globalThis.router =')
    .replace('export class ReminderDevice', 'globalThis.ReminderDevice = class');
  const context = vm.createContext({
    URL, Response, Request, Headers, AbortSignal, TextDecoder,
    Date, DurableObject: class {}, webPush: {},
    fetch: async (url, options) => {
      calls.push({url, body: JSON.parse(options.body)});
      const parts = JSON.parse(options.body).contents[0].parts;
      const hasAudio = parts.some(p => p.inlineData);
      const isTranscriptOnly = hasAudio && String(parts[1]?.text || '').includes('"transcript" برگردان');
      const reply = isTranscriptOnly
        ? {transcript: 'جلسه فردا رو بنداز پس‌فردا'}
        : (hasAudio
          ? {transcript: 'فردا ساعت ۱۰ جلسه با عباسی، گزارش هم آماده باشه', title: 'جلسه با عباسی', note: 'گزارش آماده باشد', date: '2026-12-16', time: '10:00', includeSelf: false}
          : {title: 'تماس با مشتری', note: '', date: null, time: null, includeSelf: false});
      return new Response(JSON.stringify({
        candidates: [{content: {parts: [{text: JSON.stringify(reply)}]}}],
      }), {status: 200, headers: {'Content-Type': 'application/json'}});
    },
  });
  vm.runInContext(source, context);
  const env = {APP_ORIGIN: 'https://hosseinihsa-dev.github.io', GEMINI_API_KEY: 'test-key'};

  const parseRes = await context.router.fetch(new Request('https://worker.example/ai/parse-task', {
    method: 'POST',
    headers: {Origin: env.APP_ORIGIN, 'Content-Type': 'application/json'},
    body: JSON.stringify({text: 'تماس با مشتری', today: '2026-12-15'}),
  }), env);
  assert.equal(parseRes.status, 200);
  const parseData = await parseRes.json();
  assert.equal(parseData.ok, true);
  assert.equal(parseData.title, 'تماس با مشتری');

  const audioRes = await context.router.fetch(new Request('https://worker.example/ai/transcribe-task', {
    method: 'POST',
    headers: {Origin: env.APP_ORIGIN, 'Content-Type': 'application/json'},
    body: JSON.stringify({
      audioBase64: 'AAAA',
      mimeType: 'audio/mp4;codecs=mp4a.40.2',
      today: '2026-12-15',
      teammates: [{displayName: 'عباسی'}],
    }),
  }), env);
  assert.equal(audioRes.status, 200);
  const audioData = await audioRes.json();
  assert.equal(audioData.ok, true);
  assert.equal(audioData.transcript, 'فردا ساعت ۱۰ جلسه با عباسی، گزارش هم آماده باشه');
  assert.equal(audioData.title, 'جلسه با عباسی');
  assert.equal(audioData.note, 'گزارش آماده باشد');
  assert.equal(audioData.time, '10:00');
  assert.equal(calls.at(-1).body.contents[0].parts[0].inlineData.mimeType, 'audio/mp4');

  const chatAudioRes = await context.router.fetch(new Request('https://worker.example/ai/transcribe-task', {
    method: 'POST',
    headers: {Origin: env.APP_ORIGIN, 'Content-Type': 'application/json'},
    body: JSON.stringify({
      audioBase64: 'AAAA',
      mimeType: 'audio/x-m4a',
      mode: 'transcript',
    }),
  }), env);
  assert.equal(chatAudioRes.status, 200);
  assert.equal((await chatAudioRes.json()).transcript, 'جلسه فردا رو بنداز پس‌فردا');
  assert.equal(calls.at(-1).body.contents[0].parts[0].inlineData.mimeType, 'audio/mp4');

  const badMimeRes = await context.router.fetch(new Request('https://worker.example/ai/transcribe-task', {
    method: 'POST',
    headers: {Origin: env.APP_ORIGIN, 'Content-Type': 'application/json'},
    body: JSON.stringify({audioBase64: 'AAAA', mimeType: 'text/plain'}),
  }), env);
  assert.equal(badMimeRes.status, 400);
});

test('POST /ai/daily-report segments voice and text into normalized 15-minute unit items', async () => {
  const source = fs.readFileSync(require('node:path').join(__dirname, 'worker.js'), 'utf8')
    .replace(/^import .*;$/gm, '').replace('export default', 'globalThis.router =')
    .replace('export class ReminderDevice', 'globalThis.ReminderDevice = class');
  const context = vm.createContext({
    URL, Response, Request, Headers, AbortSignal, TextDecoder,
    Date, DurableObject: class {}, webPush: {},
    fetch: async () => new Response(JSON.stringify({
      candidates: [{content: {parts: [{text: JSON.stringify({
        transcript: 'یک ساعت جلسه مدیران، نیم ساعت سیگار و استراحت',
        items: [
          {title: 'جلسه مدیران', category: 'meetings', units: 4},
          {title: 'سیگار و استراحت', category: 'break', units: 2},
          {title: 'نامعتبر', category: 'unknown-cat', units: 0},
        ],
      })}]}}],
    }), {status: 200, headers: {'Content-Type': 'application/json'}}),
  });
  vm.runInContext(source, context);
  const env = {APP_ORIGIN: 'https://hosseinihsa-dev.github.io', GEMINI_API_KEY: 'test-key'};

  const res = await context.router.fetch(new Request('https://worker.example/ai/daily-report', {
    method: 'POST',
    headers: {Origin: env.APP_ORIGIN, 'Content-Type': 'application/json'},
    body: JSON.stringify({text: 'یک ساعت جلسه مدیران، نیم ساعت سیگار و استراحت'}),
  }), env);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.items.length, 3);
  assert.deepEqual(data.items[0], {title: 'جلسه مدیران', category: 'meetings', units: 4});
  assert.deepEqual(data.items[1], {title: 'سیگار و استراحت', category: 'break', units: 2});
  assert.deepEqual(data.items[2], {title: 'نامعتبر', category: 'other', units: 1});

  const audioRes = await context.router.fetch(new Request('https://worker.example/ai/daily-report', {
    method: 'POST',
    headers: {Origin: env.APP_ORIGIN, 'Content-Type': 'application/json'},
    body: JSON.stringify({audioBase64: 'AAAA', mimeType: 'audio/mp4'}),
  }), env);
  assert.equal(audioRes.status, 200);

  const emptyRes = await context.router.fetch(new Request('https://worker.example/ai/daily-report', {
    method: 'POST',
    headers: {Origin: env.APP_ORIGIN, 'Content-Type': 'application/json'},
    body: JSON.stringify({}),
  }), env);
  assert.equal(emptyRes.status, 400);
});
