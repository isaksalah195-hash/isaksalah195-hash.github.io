// Run after web.mjs. Wix hosts the binary GLBs but not the stand-alone decoder WASM.
// Bundle the complete decoder locally; an online mirror cannot promise offline navigation.
import fs from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('../../',import.meta.url)))
const dir = 'dist/pages/'
const input = await fs.readFile(dir+'index.html','utf8')
let embedded = ''
const codecs = ['draco_decoder.wasm','draco_wasm_wrapper.js','draco_decoder.js']
const primary = 'https://isaksalah195-hash.github.io/gongxiaoshu/'
const version = input.match(/name="campus-build" content="([a-f0-9]+)"/)[1] + '-wix'
const match = input.match(/globalThis.CAMPUS_PACK=(.*?);\n/)
const pack = JSON.parse(match[1])
pack.onlineOnly = true
pack.version = version
for (const f of codecs) {
  const key = '/draco/' + f
  const type = pack.files[key].type
  const data = await fs.readFile(dir+'source/public'+key,'base64')
  embedded += 'CAMPUS_ASSETS['+JSON.stringify(key)+']="data:'+type+';base64,'+data+'";\n'
  delete pack.files[key]
}
const footer = `<style>
  #root {height:calc(100% - 72px);position:relative}
  #root .dialog {max-height:calc(100% - 10px)}
  #root .tools.expanded {max-height:calc(100dvh - 167px - var(--top) - var(--foot))}
  .hostBar {position:absolute;bottom:0;left:0;right:0;height:72px;
    display:flex;align-items:center;gap:16px;background:#eef5ff;padding-left:max(10px,env(safe-area-inset-left));
    font:13px system-ui;color:#395375}
  .hostBar a {padding:11px 12px;border-radius:12px;background:white;color:#1359b9;
    text-decoration:none;font-weight:700;border:1px solid #d6e6fa}
  @media(max-width:610px){.hostBar span {display:none}}
  @media(max-width:400px){.hostBar em {display:none}}
  @media(max-height:430px){#root .compact .bottom {bottom:calc(24px + var(--foot))}}
  .hostBar em {font-style:normal}
</style><footer class="hostBar"><a href="${primary}" aria-label="打开支持离线缓存的主站">主站<em> · 离线缓存</em> ↗</a><span>在线备用站 · 首次离线准备请使用主站</span></footer>`
const body = input.replace(match[0],()=>embedded+'globalThis.CAMPUS_PACK='+JSON.stringify(pack)+';\n')
  .replace(/name="campus-build" content="([a-f0-9]+)"/,'name="campus-build" content="'+version+'"')
  .replace('<link rel="manifest" href="./app.webmanifest" />','')
  .replace('</body>',footer+'</body>')
await fs.mkdir('dist/wix',{recursive:true})
await fs.cp(dir+'source/public/explore','dist/wix/source/public/explore',{recursive:true})
await fs.writeFile('dist/wix/index.html',body)
console.log('Wix mirror',version,Buffer.byteLength(body))
