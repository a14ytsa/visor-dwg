// Guarda la app para abrirla sin conexión una vez visitada.
// La página (HTML) siempre se revisa contra el servidor para tomar la última versión;
// los demás archivos llevan un nombre único por versión, así que pueden salir de caché.
const CACHE = 'visor-dwg-v23'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil((async () => {
  // Solo borra versiones viejas de esta misma app (en el mismo dominio puede haber otras apps).
  for (const k of await caches.keys()) if (k !== CACHE && k.startsWith('visor-dwg-')) await caches.delete(k)
  await self.clients.claim()
})()))
self.addEventListener('fetch', e => {
  const req = e.request
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return
  const isPage = req.mode === 'navigate' || req.destination === 'document'
  e.respondWith(caches.open(CACHE).then(async c => {
    try {
      const r = await fetch(req, isPage ? { cache: 'no-cache' } : undefined)
      if (r.ok) c.put(req, r.clone())
      return r
    } catch {
      return (await c.match(req)) || Response.error()
    }
  }))
})
