/* Palazo · avisos push. Lo carga el service worker de la app con importScripts (ver vite.config.ts). */
self.addEventListener('push', (event) => {
  let d = {}
  try { d = event.data ? event.data.json() : {} } catch { d = { cuerpo: event.data ? event.data.text() : '' } }
  const titulo = d.titulo || 'Palazo'
  event.waitUntil(self.registration.showNotification(titulo, {
    body: d.cuerpo || '',
    icon: 'brand/icon-192.png',
    badge: 'brand/icon-192.png',
    tag: d.etiqueta || undefined,
    renotify: !!d.etiqueta,
    data: { url: d.url || '#/inicio' },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const destino = new URL((event.notification.data && event.notification.data.url) || '#/inicio', self.registration.scope).href
  event.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const v of ventanas) {
      if (v.url.startsWith(self.registration.scope)) {
        await v.focus()
        if ('navigate' in v) { try { await v.navigate(destino) } catch { /* se queda donde está */ } }
        return
      }
    }
    await self.clients.openWindow(destino)
  })())
})
