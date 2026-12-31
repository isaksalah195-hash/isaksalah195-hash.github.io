// Offline edition: no service, package installs or external decoder requests at run time.
import { build } from 'vite'
import { fileURLToPath } from 'node:url'
import fs from 'node:fs/promises'
import path from 'node:path'
const root = fileURLToPath(new URL('../../', import.meta.url))
process.chdir(root)
const dest = path.resolve(process.argv[2] || 'dist/explore-offline.html')
const resultBundle = await build({
  root,
  configFile: false,
  publicDir: false,
  esbuild: { jsx: 'automatic' },
  build: {
    target: 'es2020',
    modulePreload: false,
    write: false,
    rollupOptions: { input: path.resolve('src/explore/main.tsx'), output: { inlineDynamicImports: true } },
  },
})
const bundle = Array.isArray(resultBundle) ? resultBundle[0] : resultBundle
const files = {
  '/explore/characters/ip_character.glb': 'model/gltf-binary',
  '/explore/models/campus.glb': 'model/gltf-binary',
  '/explore/models/campus_collision.glb': 'model/gltf-binary',
  '/explore/data/route.json': 'application/json',
  '/explore/audio/guide.mp3': 'audio/mpeg',
  '/explore/halo.svg': 'image/svg+xml',
  '/draco/draco_decoder.js': 'application/javascript',
  '/draco/draco_wasm_wrapper.js': 'application/javascript',
  '/draco/draco_decoder.wasm': 'application/wasm',
}
for (const f of await fs.readdir('public/explore/surfaces')) {
  if (f.endsWith('_1k.jpg')) files['/explore/surfaces/' + f] = 'image/jpeg'
}
const data = {}
for (const [url, type] of Object.entries(files))
  data[url] = [type, (await fs.readFile('public' + url)).toString('base64')]
// Fail early on a truncated or header-only export of the 56-second guide.
if (data['/explore/audio/guide.mp3'][1].length < 100000) throw Error('Incomplete voice guide')
const css = bundle.output.find((a) => a.fileName.endsWith('.css')).source
const js = bundle.output.find((a) => a.type === 'chunk').code.replaceAll(/<\/script/gi, '<\\/script')
const bootstrap = `<style>${css}</style><script>
globalThis.CAMPUS_ASSETS={};
for(const [url,[type,b64]] of Object.entries(${JSON.stringify(data)})){
  const raw=atob(b64),buf=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)buf[i]=raw.charCodeAt(i);
  CAMPUS_ASSETS[url]=URL.createObjectURL(new Blob([buf],{type}));
}
</script><script type="module">${js}</script>`
const template = await fs.readFile('explore.html', 'utf8')
const result = template.replace(/<script type="module" src=".*?"><\/script>/, () => bootstrap)
if (result.length < 3500000 || result.includes('src="/src/explore')) throw Error('offline packaging failed')
await fs.mkdir(path.dirname(dest), { recursive: true })
await fs.writeFile(dest, result)
console.log(dest, result.length)
