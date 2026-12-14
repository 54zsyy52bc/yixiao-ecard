/* 易校 e 卡通 · Service Worker
   策略：
   - 导航请求：网络优先，失败回落缓存的首页（离线可打开）
   - 静态资源：缓存优先 + 后台更新
   - /api/*：完全不缓存，保证数据实时
*/
const VERSION = 'ecard-v2.4.0'
const SHELL = ['/', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/favicon-32.png', '/apple-touch-icon.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then(cache => cache.addAll(SHELL).catch(() => {}))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(res => {
          const copy = res.clone()
          caches.open(VERSION).then(c => c.put('/', copy)).catch(() => {})
          return res
        })
        .catch(async () => (await caches.match('/')) || new Response('离线状态，且该页面尚未缓存。', {
          status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        }))
    )
    return
  }

  event.respondWith(
    caches.match(req).then(hit => {
      if (hit) return hit
      return fetch(req).then(res => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone()
          caches.open(VERSION).then(c => c.put(req, copy)).catch(() => {})
        }
        return res
      })
    })
  )
})
