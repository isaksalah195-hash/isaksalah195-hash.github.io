// This worker only owns the explorer entry page within its own application directory.
// The client validates and saves each asset before promoting a complete offline version.
const base = new URL(self.registration.scope)
const store = 'gxs-v1:' + base.pathname
const scene = new URL('scene-901b60611fbeedeb.js', base).href
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(store)
    const res = await fetch(scene,{cache:'force-cache'})
    if (!res.ok || !/javascript/.test(res.headers.get('content-type') || '')) throw Error('Scene unavailable')
    await cache.put(scene,res)
    await self.skipWaiting()
  })())
})
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || event.request.url !== scene) return
  event.respondWith((async () => {
    const cached = await caches.open(store).then(c => c.match(scene)).catch(() => undefined)
    return cached || fetch(event.request)
  })())
})
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET' || req.mode !== 'navigate') return
  const u = new URL(req.url)
  if (base.origin !== u.origin || ![base.pathname, base.pathname + 'index.html'].includes(u.pathname)) return
  event.respondWith((async () => {
    const local = await caches.open(store).then(c => c.match(base.href)).catch(() => undefined)
    if (!local) return fetch(req)
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 4500)
    try {
      const res = await fetch(req, {signal: ctrl.signal})
      return res.ok && res.headers.get('content-type')?.includes('text/html') ? res : local
    } catch {
      return local
    } finally {
      clearTimeout(timer)
    }
  })())
})
