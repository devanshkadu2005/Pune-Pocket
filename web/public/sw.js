// Shows the server's alerts (F16) and opens the outing when one is tapped.
// F32 offline: the app itself opens with no internet (the last-seen data is cached by the page: src/lib/supabase.ts).
const SHELL = 'pp-shell-v3'   // bump: drops any error page cached by v2
self.addEventListener('install', (e) => { e.waitUntil(caches.open(SHELL).then((c) => c.add('/'))); self.skipWaiting() })
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('pp-shell') && k !== SHELL).map((k) => caches.delete(k)))).then(() => clients.claim())))
self.addEventListener('fetch', (e) => {
  const r = e.request, url = new URL(r.url)
  if (r.method !== 'GET') return
  if (url.origin === location.origin && url.pathname.startsWith('/assets/')) {   // hashed build files never change
    e.respondWith(caches.match(r).then((hit) => hit || fetch(r).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(SHELL).then((c) => c.put(r, copy)) } return res })))
  } else if (r.mode === 'navigate') {
    e.respondWith(fetch(r).catch(() => caches.match('/')))
  }
})
self.addEventListener('push', (e) => {
  const m = e.data ? e.data.json() : { title: 'Pune Pocket', body: '' }
  e.waitUntil(self.registration.showNotification(m.title, {
    body: m.body, data: { url: m.url || '/' }, tag: m.url, renotify: true, requireInteraction: m.title.startsWith('SOS'),
  }))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = new URL(e.notification.data.url, self.location.origin).href
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => c.url.startsWith(self.location.origin))
    return open ? open.navigate(url).then((c) => c && c.focus()) : clients.openWindow(url)
  }))
})
