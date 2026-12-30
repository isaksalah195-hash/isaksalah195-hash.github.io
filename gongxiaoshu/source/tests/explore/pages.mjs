// Optional GitHub Pages layout: keep a long-lived, versioned ES module beside the app shell.
// All paths are relative, allowing the same deployment beneath /gongxiaoshu/ or at /.
import fs from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('../../', import.meta.url)))
const dir = 'dist/github/'
await fs.cp('dist/pages/',dir,{recursive:true})
const raw = await fs.readFile(dir+'index.html','utf8')
const match = raw.match(/<script type="module">([\s\S]+?)<\/script>/)
if (!match) throw Error('Missing scene module')
const id = createHash('sha256').update(match[1]).digest('hex').slice(0,16)
const file = 'scene-' + id + '.js'
const tag = '<script type="module" src="./' + file + '"></script>'
const html = raw.replace(match[0], () => tag)
await fs.writeFile(dir+file,match[1])
await fs.writeFile(dir+'index.html',html)
const source=await fs.readFile(dir+'sw.js','utf8')
const sw = source.replace("self.addEventListener('install', () => self.skipWaiting())",
  `const scene = new URL('${file}', base).href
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
})`)
if(sw === source) throw Error('Missing worker install event')
await fs.writeFile(dir+'sw.js',sw)
console.log('GitHub Pages:',file,Buffer.byteLength(html))
