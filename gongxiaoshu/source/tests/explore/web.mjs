// Run after standalone.mjs. No build tool, server, API or secret is needed at runtime.
// FFMPEG may select the local binary used for the 512px mobile texture copies.
import fs from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('../../', import.meta.url)))
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const template = await fs.readFile('dist/explore-offline.html','utf8')
const begin = template.indexOf('for(const [url,[type,b64]] of Object.entries(')
const end = template.indexOf('</script>',begin)
if (begin < 0 || end < 0) throw Error('Expected the standalone asset table')
const data = JSON.parse(template.slice(template.indexOf('{',begin),template.indexOf(')){',begin)))
const sw = await fs.readFile('tests/explore/sw.js', 'utf8')
const compact = new Map()
for (const [file, [mime, encoded]] of Object.entries(data)) {
  const bytes = Buffer.from(encoded, 'base64')
  if (mime !== 'image/jpeg') { compact.set(file,bytes); continue }
  const result = execFileSync(process.env.FFMPEG || 'ffmpeg', [
    '-hide_banner','-loglevel','error','-i','pipe:0','-frames:v','1',
    '-vf','scale=512:512:flags=lanczos','-c:v','mjpeg','-q:v','5','-f','image2pipe','pipe:1'
  ], {input:bytes,maxBuffer:2000000})
  if (result.length < 512 || result[0] !== 255 || result[1] !== 216) throw Error('Texture packaging failed')
  compact.set(file, result)
}
for (const site of ['pages']) {
  const dest = path.resolve('dist',site)
  const files = {}
  let embedded = '', size = 0, count = 0
  const emit = async (name, body) => {
    const file = path.join(dest,name)
    await fs.mkdir(path.dirname(file),{recursive:true})
    await fs.writeFile(file,body)
    size += Buffer.byteLength(body)
    count++
  }
  for (const [file,bytes] of compact) {
    const [type,encoded] = data[file]
    if (file.endsWith('route.json') || file.endsWith('halo.svg') || type === 'audio/mpeg') {
      // These are enough for the map if no 3D files can be fetched.
      embedded += 'CAMPUS_ASSETS[' + JSON.stringify(file) + ']="data:' + type + ';base64,' + encoded + '";\n'
      continue
    }
    if (type === 'image/jpeg') {
      embedded += 'CAMPUS_ASSETS[' + JSON.stringify(file) + ']="data:image/jpeg;base64,' + bytes.toString('base64') + '";\n'
      continue
    }
    const hash = digest(bytes)
    const name = 'source/public' + file
    await emit(name,bytes)
    const part = {file:name + '?v=' + hash.slice(0,16),bytes:bytes.length,hash}
    if (file.endsWith('/ip_character.glb')) {
      const zipped = gzipSync(bytes, {level: 9})
      const gzHash = digest(zipped)
      await emit(name + '.bin', zipped)
      part.gzip = {file:name + '.bin?v=' + gzHash.slice(0,16),bytes:zipped.length,hash:gzHash}
    }
    files[file] = {type,parts:[part]}
  }
  const version = digest(template.slice(end) + template.slice(0,begin) + JSON.stringify(files) + embedded + sw).slice(0,18)
  const script = embedded + 'globalThis.CAMPUS_PACK=' + JSON.stringify({version,files}) + ';\n'
  const html = (template.slice(0, begin) + script + template.slice(end))
    .replace('<head>', '<head>\n    <meta name="campus-build" content="' + version + '"/>\n    <link rel="manifest" href="./app.webmanifest" />')
  const icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="12" fill="#1368e5"/><path d="M7 31 19 13l5 7 5-7 12 18-12-10-5 5-5-5Z" fill="white"/><path d="M7 33q10-3 17 1 7-4 17-1M12 37q6-1 12 1 6-2 12-1" stroke="white" stroke-width="2.4" fill="none"/><circle cx="24" cy="10" r="2.2" fill="#ffda76"/></svg>'
  await emit('icon.svg',icon)
  await emit('app.webmanifest',JSON.stringify({
    name:'工小书校园漫游 · 山西工程技术学院',short_name:'工小书',lang:'zh-CN',
    start_url:'./',scope:'./',display:'standalone',background_color:'#e7f3ff',
    theme_color:'#135ed5',icons:[{src:'./icon.svg',sizes:'any',type:'image/svg+xml'}]
  }))
  await emit('sw.js',sw)
  await emit('index.html',html)
  console.log({site,version,size,count})
  if (size > 20 * 1024 ** 2) throw Error('Mirror exceeds site limit')
}
