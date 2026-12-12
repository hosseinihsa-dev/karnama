const C = 'karnama-v97';
const FILES = ['./', './index.html', './core.js?v=97', './memory.js?v=97', './behavior.js?v=97', './study.js?v=97', './graph.js?v=97', './decision.js?v=97', './clarify.js?v=97', './team.js?v=97', './views.js?v=97', './style.css?v=97', './manifest.json?v=97', './icon-192.png?v=97', './icon-512.png?v=97', './icon-maskable.png?v=97', './logo-karnama.png?v=97'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(C).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim()));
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
  if (data.type === 'delegation') {
    title = `کار جدید از طرف ${data.fromName || 'هم‌تیمی'}`;
  } else if (data.type === 'delegation-reschedule') {
    title = `پیشنهاد تغییر زمان از طرف ${data.toName || 'هم‌تیمی'}`;
  } else if (data.type === 'delegation-done') {
    title = `انجام کار توسط ${data.toName || 'هم‌تیمی'}`;
  } else {
    return;
  }
  const body = data.teamName
    ? `${data.title || ''} · تیم ${data.teamName}`
    : (data.title || '');
  await self.registration.showNotification(title, {
    body,
    icon: new URL('./icon-192.png', self.registration.scope).href,
    tag: `karnama-${data.type}-${data.id || 'item'}`,
    data: {
      page: new URL('./index.html', self.registration.scope).href,
      type: data.type,
      id: data.id,
    },
  });
  if (self.clients?.matchAll) {
    try {
      const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
      for (const client of windows) {
        if (client.url.startsWith(self.registration.scope)) {
          client.postMessage({type:'team-sync', delegationType:data.type, id:data.id});
        }
      }
    } catch {}
  }
}

async function showReminder(event) {
  let data;
  try { data = event.data?.json() || {}; } catch { return; }
  if (data.type === 'delegation' || data.type === 'delegation-reschedule' || data.type === 'delegation-done') {
    return showDelegationNotification(data);
  }
  const {due, minutes:stage} = data;
  if (!Number.isSafeInteger(due) || due <= Date.now()) return;
  const minutes = stage === 5 || stage === 15 ? stage : Math.ceil((due - Date.now()) / 60_000);
  const label = new Intl.NumberFormat('fa-IR').format(minutes);
  const receipt = {due, minutes:stage, at:Date.now(), displayed:false};
  const cache = await caches.open(C);
  let titles;
  try {
    const cached = await cache.match(new URL('./__push-titles', self.registration.scope));
    titles = cached && (await cached.json())[due];
  } catch {}
  // A rescheduled, completed or deleted task can still have a push in flight.
  if (!Array.isArray(titles) || !titles.length) return;
  try {
    await Promise.all(titles.map((title, index) => self.registration.showNotification(title, {
      body: `${label} دقیقه تا زمان انجام کار`,
      icon: new URL('./icon-192.png', self.registration.scope).href,
      tag: `karnama-upcoming-${due}-${stage || 'legacy'}-${index}`,
      data: {page: new URL('./index.html', self.registration.scope).href},
    })));
    receipt.displayed = true;
  } catch (error) {
    receipt.error = error.name;
  }
  await cache.put(new URL('./__push-receipt', self.registration.scope), Response.json(receipt));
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
      if (typeof data.type === 'string' && data.type.startsWith('delegation')) {
        try { existing.postMessage({type:'team-sync', delegationType:data.type, id:data.id}); } catch {}
      }
      await existing.focus();
    } else {
      await self.clients.openWindow(page);
    }
  })());
});
