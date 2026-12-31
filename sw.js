const C = 'karnama-v163';
const PUSH_CACHE = 'karnama-push-meta';
const FILES = ['./', './index.html', './core.js?v=163', './memory.js?v=163', './behavior.js?v=163', './study.js?v=163', './graph.js?v=163', './decision.js?v=163', './clarify.js?v=163', './team.js?v=163', './report.js?v=163', './views.js?v=163', './style.css?v=163', './manifest.json?v=163', './icon-192.png?v=163', './icon-512.png?v=163', './icon-maskable.png?v=163', './logo-karnama.png?v=163'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(C).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C && x !== PUSH_CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const same = new URL(e.request.url).origin === location.origin;
  if (!same) return;
  const req = same ? new Request(e.request.url, {cache: 'reload', mode: 'same-origin'}) : e.request;
  e.respondWith(
    fetch(req).then(r => {
      if (r && r.ok && same) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); }
      return r;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});
self.addEventListener('push', event => event.waitUntil(showReminder(event)));

async function showDelegationNotification(data) {
  let title;
  let body;
  if (data.type === 'delegation') {
    title = `کار جدید از طرف ${data.fromName || 'هم‌تیمی'}`;
  } else if (data.type === 'delegation-reschedule') {
    title = `پیشنهاد تغییر زمان از طرف ${data.toName || 'هم‌تیمی'}`;
  } else if (data.type === 'delegation-in-progress') {
    title = `شروع کار توسط ${data.toName || 'هم‌تیمی'}`;
  } else if (data.type === 'delegation-done') {
    title = `انجام کار توسط ${data.toName || 'هم‌تیمی'}`;
  } else if (data.type === 'delegation-updated') {
    if (data.rescheduleDecision === 'accepted') title = 'زمان پیشنهادی پذیرفته شد';
    else if (data.rescheduleDecision === 'rejected') title = 'زمان پیشنهادی رد شد';
    else if (data.rescheduleDecision === 'seen') title = 'پیام شما دیده شد';
    else if (Number.isInteger(data.subtaskTotal) && data.subtaskTotal > 0) {
      const done = Number.isInteger(data.subtaskDone) ? data.subtaskDone : 0;
      title = `پیشرفت زیرتسک‌ها (${done}/${data.subtaskTotal})`;
    } else title = 'به‌روزرسانی کار تیمی';
  } else if (data.type === 'delegation-deleted') {
    title = 'لغو کار تیمی';
  } else if (data.type === 'delegation-nudge') {
    title = `یادآوری از طرف ${data.fromName || 'هم‌تیمی'}`;
  } else if (data.type === 'team-joined') {
    title = 'عضو جدید در تیم';
    const member = data.memberName || 'هم‌تیمی';
    body = data.teamName
      ? `${member} به تیم ${data.teamName} پیوست`
      : `${member} به تیم پیوست`;
  } else if (data.type === 'team-deleted') {
    title = 'حذف تیم';
    body = data.teamName
      ? `تیم ${data.teamName} حذف شد`
      : 'یک تیم حذف شد';
  } else if (data.type === 'team-removed') {
    title = 'پایان عضویت در تیم';
    body = data.teamName
      ? `عضویت شما در تیم ${data.teamName} پایان یافت`
      : 'عضویت شما در یک تیم پایان یافت';
  } else {
    return;
  }
  if (body === undefined) {
    body = data.teamName
      ? `${data.title || ''} · تیم ${data.teamName}`
      : (data.title || '');
  }
  await self.registration.showNotification(title, {
    body,
    icon: new URL('./icon-192.png', self.registration.scope).href,
    tag: (data.type === 'team-joined' || data.type === 'team-deleted' || data.type === 'team-removed')
      ? `karnama-${data.type}-${data.teamId || 'team'}-${data.memberId || data.memberName || 'item'}`
      : `karnama-${data.type}-${data.id || 'item'}`,
    data: {
      page: new URL('./index.html', self.registration.scope).href,
      type: data.type,
      id: data.id || data.teamId,
    },
  });
  if (self.clients?.matchAll) {
    try {
      const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
      for (const client of windows) {
        if (client.url.startsWith(self.registration.scope)) {
          client.postMessage({type:'team-sync', delegationType:data.type, id:data.id || data.teamId});
        }
      }
    } catch {}
  }
}

async function showReminder(event) {
  let data;
  try { data = event.data?.json() || {}; } catch { return; }
  if (data.type === 'delegation' || data.type === 'delegation-reschedule' || data.type === 'delegation-in-progress' || data.type === 'delegation-done' || data.type === 'delegation-updated' || data.type === 'delegation-deleted' || data.type === 'team-joined' || data.type === 'team-deleted' || data.type === 'team-removed') {
    return showDelegationNotification(data);
  }
  const {due, minutes:stage} = data;
  if (!Number.isSafeInteger(due) || due <= Date.now()) return;
  const minutes = Number.isInteger(stage) && stage >= 0 ? stage : Math.ceil((due - Date.now()) / 60_000);
  const faFmt = new Intl.NumberFormat('fa-IR');
  const bodyText = minutes <= 0
    ? 'وقت انجام کار رسیده است'
    : (minutes >= 1440 && minutes % 1440 === 0
      ? `${faFmt.format(minutes / 1440)} روز تا زمان انجام کار`
      : (minutes >= 60 && minutes % 60 === 0
        ? `${faFmt.format(minutes / 60)} ساعت تا زمان انجام کار`
        : `${faFmt.format(minutes)} دقیقه تا زمان انجام کار`));
  const receipt = {due, minutes:stage, at:Date.now(), displayed:false};
  const pushCache = await caches.open(PUSH_CACHE);
  let titles;
  try {
    const titleUrl = new URL('./__push-titles', self.registration.scope);
    let cached = await pushCache.match(titleUrl);
    if (!cached) {
      const legacyCache = await caches.open(C);
      cached = await legacyCache.match(titleUrl);
    }
    const rawEntry = cached && (await cached.json())[due];
    titles = Array.isArray(rawEntry) ? rawEntry : (Array.isArray(rawEntry?.titles) ? rawEntry.titles : null);
  } catch {}
  // A rescheduled, completed or deleted task can still have a push in flight.
  if (!Array.isArray(titles) || !titles.length) return;
  try {
    await Promise.all(titles.map((title, index) => self.registration.showNotification(title, {
      body: bodyText,
      icon: new URL('./icon-192.png', self.registration.scope).href,
      tag: `karnama-upcoming-${due}-${stage ?? 'legacy'}-${index}`,
      data: {page: new URL('./index.html', self.registration.scope).href},
    })));
    receipt.displayed = true;
  } catch (error) {
    receipt.error = error.name;
  }
  await pushCache.put(new URL('./__push-receipt', self.registration.scope), Response.json(receipt));
}
self.addEventListener('notificationclick', event => {
  const data = event.notification.data || {};
  const page = data.page;
  if (!page) return;
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    const existing = windows.find(client => client.url.startsWith(self.registration.scope));
    if (existing) {
      if (typeof data.type === 'string' && (data.type.startsWith('delegation') || data.type === 'team-joined' || data.type === 'team-deleted' || data.type === 'team-removed')) {
        try { existing.postMessage({type:'team-sync', delegationType:data.type, id:data.id}); } catch {}
      }
      await existing.focus();
    } else {
      await self.clients.openWindow(page);
    }
  })());
});
