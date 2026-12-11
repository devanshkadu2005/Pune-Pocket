// Shows the server's alerts (F16) and opens the outing when one is tapped. The offline app shell comes in Phase 6.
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
