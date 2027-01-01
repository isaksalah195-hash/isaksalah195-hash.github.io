import * as T from 'three'
import type { Atlas } from './physics'

// Local CC0 scans (see campus/材质与地表来源.md) + generated facade and contact textures.
export type SurfaceMaps = Awaited<ReturnType<typeof loadSurfaces>>
export async function loadSurfaces(manager: T.LoadingManager) {
  const loader = new T.TextureLoader(manager)
  const pair = async (name: string, repeat: number) => {
    const [map, normalMap] = await Promise.all(
      ['diff', 'nor_gl'].map((suffix) =>
        loader.loadAsync('/explore/surfaces/' + name + '_' + suffix + '_1k.jpg'),
      ),
    )
    map.colorSpace = T.SRGBColorSpace
    for (const t of [map, normalMap]) {
      t.wrapS = t.wrapT = T.RepeatWrapping
      t.repeat.setScalar(repeat)
      t.anisotropy = t === map ? 4 : 1
    }
    return { map, normalMap }
  }
  const [grass, asphalt, plaster, bark] = await Promise.all([
    pair('leafy_grass', 3.2),
    pair('asphalt_01', 1.36),
    pair('grey_plaster', 1.12),
    pair('chinese_hackberry_bark', 1),
  ])
  return { grass, asphalt, plaster, bark }
}

// Single non-blended cutout per fence panel. Analytic diamonds mip out
// before becoming a distant Moiré pattern.
function wireMesh() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const g = canvas.getContext('2d')!
  for (const s of [-1, 1]) {
    g.strokeStyle = s < 0 ? '#c6d6ca' : '#f5fcf2'
    g.lineWidth = 2.8
    g.beginPath()
    for (let i = -16; i <= 32; i++) {
      g.moveTo(i * 32, 0)
      g.lineTo(i * 32 + s * 512, 512)
    }
    g.stroke()
  }
  const t = new T.CanvasTexture(canvas)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.repeat.set(2.68, 2.21)
  return t
}

// Filtered reflection of a generic distant treeline. Rendered once to a tiny
// lookup instead of rerendering the world for each pane.
function skyline() {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 128
  const g = c.getContext('2d')!
  const sky = g.createLinearGradient(0, 0, 0, 128)
  sky.addColorStop(0, '#6699bc')
  sky.addColorStop(0.47, '#dce3db')
  sky.addColorStop(0.6, '#778078')
  sky.addColorStop(1, '#435054')
  g.fillStyle = sky
  g.fillRect(0, 0, 1024, 128)
  for (let i = 0; i < 116; i++) {
    const x = 9 * i,
      h = hash2(i, 81, 17) * 14 + 6
    g.fillStyle = i % 3 === 0 ? '#68737a' : '#87939a'
    g.fillRect(x, 68 - h, 7 + hash2(i, 20) * 18, h + 6)
  }
  for (let i = 0; i < 510; i++) {
    const x = i * 2.03
    g.fillStyle = ['#354545', '#45534e', '#485e51'][i % 3]
    g.beginPath()
    g.arc(x, 68 + 5 * Math.sin(0.065 * x) + hash2(i, 54) * 8, 5 + 9 * hash2(i, 92, 12), 0, Math.PI * 2)
    g.fill()
  }
  const tex = new T.CanvasTexture(c)
  tex.wrapS = T.RepeatWrapping
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

function glazing(mat: T.MeshStandardMaterial, sky: T.Texture) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uHorizon = { value: sky }
    s.fragmentShader =
      'uniform sampler2D uHorizon;\n' +
      s.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
      vec3 outside = inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      float u = atan(outside.z,outside.x)*0.159155 + 0.5;
      vec3 skylineColour = texture2D(uHorizon,vec2(u,clamp(.49+outside.y*.82,.01,.99))).rgb;
      float fresnel = 1.0-max(dot(normal,normalize(vViewPosition)),0.);
      diffuseColor.rgb *= mix(vec3(.31),vec3(.68,.84,.93),diffuseColor.g*1.5);
      diffuseColor.rgb += skylineColour*(.138+.25*fresnel*fresnel);
    `,
      )
  }
  mat.customProgramCacheKey = () => 'campus-glazing-7'
}

function districtAO(data: Atlas) {
  const c = document.createElement('canvas')
  c.width = c.height = 1024
  const g = c.getContext('2d')!
  g.fillStyle = 'black'
  g.fillRect(0, 0, 1024, 1024)
  g.translate(512, 592)
  g.scale(0.16, -0.16)
  for (const [x, y, w, d, a, h] of data.backdrop?.context?.lots ?? []) {
    g.save()
    g.translate(x, y)
    g.rotate(a)
    g.fillStyle = 'rgba(115,115,115,.32)'
    g.fillRect(-w / 2 - 19, -d / 2 - 21, w + 38, d + 42)
    g.fillStyle = '#d0d0d0'
    g.fillRect(-w / 2 - h * 0.37, -d / 2 + h * 0.12, w + h * 0.37, d)
    g.restore()
  }
  const texture = new T.CanvasTexture(c)
  texture.flipY = false
  return texture
}

type PBRSet = {
  map?: T.Texture
  normalMap?: T.Texture
  roughnessMap?: T.DataTexture
  normalScale?: number
  roughness: number
  metalness: number
  envMapIntensity: number
}

// Deterministic 32-bit integer hash (using Math.imul to avoid float64 mantissa overflow!)
function hash2(x: number, y: number, seed = 0, period = 256): number {
  const ix = ((x % period) + period) % period
  const iy = ((y % period) + period) % period
  let n = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}

function smoothNoise(x: number, y: number, scale: number, seed: number, size: number): number {
  const period = Math.max(1, Math.round(size / scale))
  const fx = x / scale
  const fy = y / scale
  const ix = Math.floor(fx)
  const iy = Math.floor(fy)
  const ux = fx - ix
  const uy = fy - iy
  const sx = ux * ux * (3 - 2 * ux)
  const sy = uy * uy * (3 - 2 * uy)
  const n00 = hash2(ix, iy, seed, period)
  const n10 = hash2(ix + 1, iy, seed, period)
  const n01 = hash2(ix, iy + 1, seed, period)
  const n11 = hash2(ix + 1, iy + 1, seed, period)
  return (n00 * (1 - sx) + n10 * sx) * (1 - sy) + (n01 * (1 - sx) + n11 * sx) * sy
}

function fbm(x: number, y: number, size: number, seed: number, octaves = 4): number {
  let val = 0
  let amp = 0.5
  let scale = size / 4
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    val += amp * smoothNoise(x, y, Math.max(1, scale), seed + i * 31, size)
    norm += amp
    amp *= 0.5
    scale *= 0.5
  }
  return val / norm
}

function heightToNormalRoughness(
  heights: Float32Array,
  roughVals: Float32Array,
  size: number,
  strength: number,
): { normalMap: T.DataTexture; roughnessMap: T.DataTexture } {
  const nData = new Uint8Array(size * size * 4)
  const rData = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size
    const yp = (y + 1) % size
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size
      const xp = (x + 1) % size
      const idx = y * size + x
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength
      const nx = -dx
      const ny = -dy
      const nz = 1.0
      const inv = 1.0 / Math.hypot(nx, ny, nz)
      const o = idx * 4
      nData[o] = Math.round((nx * inv * 0.5 + 0.5) * 255)
      nData[o + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255)
      nData[o + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255)
      nData[o + 3] = 255
      const rv = Math.max(0, Math.min(255, Math.round(roughVals[idx] * 255)))
      rData[o] = rv
      rData[o + 1] = rv
      rData[o + 2] = rv
      rData[o + 3] = 255
    }
  }
  const normalMap = new T.DataTexture(nData, size, size, T.RGBAFormat)
  normalMap.wrapS = normalMap.wrapT = T.RepeatWrapping
  normalMap.minFilter = T.LinearMipmapLinearFilter
  normalMap.magFilter = T.LinearFilter
  normalMap.generateMipmaps = true
  normalMap.needsUpdate = true

  const roughnessMap = new T.DataTexture(rData, size, size, T.RGBAFormat)
  roughnessMap.wrapS = roughnessMap.wrapT = T.RepeatWrapping
  roughnessMap.minFilter = T.LinearMipmapLinearFilter
  roughnessMap.magFilter = T.LinearFilter
  roughnessMap.generateMipmaps = true
  roughnessMap.needsUpdate = true

  return { normalMap, roughnessMap }
}

function makeAlbedoTexture(rgbData: Uint8Array, size: number, aniso = 8): T.DataTexture {
  const tex = new T.DataTexture(rgbData, size, size, T.RGBAFormat)
  tex.colorSpace = T.SRGBColorSpace
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.anisotropy = aniso
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

function buildStoneAshlarSet(cols: number, rows: number, speckle: number, polished: boolean): PBRSet {
  const size = 256
  const h = new Float32Array(size * size)
  const r = new Float32Array(size * size)
  const c = new Uint8Array(size * size * 4)
  const cellW = size / cols
  const cellH = size / rows
  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / cellH)
    const ly = (y % cellH) / cellH
    const shift = (row % 2) * 0.5 * cellW
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const sx = (x + shift) % size
      const col = Math.floor(sx / cellW)
      const lx = (sx % cellW) / cellW
      const blockTone = (hash2(col, row, 41, 32) - 0.5) * 18
      const jointX = Math.min(lx, 1 - lx) * cellW
      const jointY = Math.min(ly, 1 - ly) * cellH
      const joint = Math.min(jointX, jointY)
      const groove = joint < 2.2 ? (joint / 2.2) * 0.65 : 1.0
      const vein = fbm(x + row * 19, y * 0.6, size, 57, 4)
      const grain = (hash2(x, y, 71, size) - 0.5) * speckle
      h[i] = groove * 0.72 + vein * 0.18 + grain * 0.12
      const baseR = polished ? 0.42 : 0.62
      r[i] = joint < 2.0 ? 0.92 : baseR + (vein - 0.5) * 0.16
      const lum = Math.max(
        145,
        Math.min(
          255,
          Math.round(236 * (0.86 + 0.14 * groove) + blockTone + (vein - 0.5) * 18 + grain * 36),
        ),
      )
      c[i * 4] = lum
      c[i * 4 + 1] = Math.max(140, lum - 2)
      c[i * 4 + 2] = Math.max(135, lum - 5)
      c[i * 4 + 3] = 255
    }
  }
  const { normalMap, roughnessMap } = heightToNormalRoughness(h, r, size, 2.8)
  return {
    map: makeAlbedoTexture(c, size),
    normalMap,
    roughnessMap,
    normalScale: 0.58,
    roughness: polished ? 0.48 : 0.66,
    metalness: 0.02,
    envMapIntensity: polished ? 0.95 : 0.65,
  }
}

function buildRealStoneWallSet(panelGrid: boolean): PBRSet {
  // Architectural 真石漆 (real-stone mineral granule coating) & fine exterior stucco
  const size = 256
  const h = new Float32Array(size * size)
  const r = new Float32Array(size * size)
  const c = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const macro = fbm(x, y, size, 103, 4)
      const sand = hash2(x, y, 131, size)
      let seam = 1.0
      if (panelGrid) {
        const offsetX = (x + 32 * (Math.floor(y / 32) % 2)) % 64
        const gx = Math.min(offsetX, 64 - offsetX)
        const gy = Math.min(y % 32, 32 - (y % 32))
        if (Math.min(gx, gy) < 1.3) seam = 0.78
      }
      // Subtle vertical weathering streak
      const streak = smoothNoise(x * 4, y, 32, 151, size)
      h[i] = seam * 0.55 + sand * 0.32 + macro * 0.13
      r[i] = 0.62 + sand * 0.16 + streak * 0.12 + (1 - seam) * 0.28
      const lum = Math.max(
        175,
        Math.min(
          255,
          Math.round(
            235 * (0.62 + 0.38 * seam) + (macro - 0.5) * 17 + (sand - 0.5) * 18 + (streak - 0.5) * 13,
          ),
        ),
      )
      c[i * 4] = lum
      c[i * 4 + 1] = lum
      c[i * 4 + 2] = lum
      c[i * 4 + 3] = 255
    }
  }
  const { normalMap, roughnessMap } = heightToNormalRoughness(h, r, size, 2.0)
  return {
    map: makeAlbedoTexture(c, size),
    normalMap,
    roughnessMap,
    normalScale: 0.44,
    roughness: 0.74,
    metalness: 0.01,
    envMapIntensity: 0.58,
  }
}

function buildPaverSet(): PBRSet {
  const size = 256
  const h = new Float32Array(size * size)
  const r = new Float32Array(size * size)
  const c = new Uint8Array(size * size * 4)
  const cols = 12
  const rows = 24
  const cw = size / cols
  const ch = size / rows
  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / ch)
    const ly = (y % ch) / ch
    const shift = (row % 2) * 0.5 * cw
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const sx = (x + shift) % size
      const col = Math.floor(sx / cw)
      const lx = (sx % cw) / cw
      const tone = (hash2(col, row, 191, 48) - 0.5) * 28
      const j = Math.min(Math.min(lx, 1 - lx) * cw, Math.min(ly, 1 - ly) * ch)
      const bevel = j < 1.8 ? j / 1.8 : 1.0
      const grit = hash2(x, y, 199, size)
      h[i] = bevel * 0.75 + grit * 0.25
      r[i] = j < 1.5 ? 0.95 : 0.72 + grit * 0.14
      const lum = Math.max(
        135,
        Math.min(255, Math.round(230 * (0.78 + 0.22 * bevel) + tone + (grit - 0.5) * 14)),
      )
      c[i * 4] = lum
      c[i * 4 + 1] = Math.max(125, lum - 4)
      c[i * 4 + 2] = Math.max(120, lum - 8)
      c[i * 4 + 3] = 255
    }
  }
  const { normalMap, roughnessMap } = heightToNormalRoughness(h, r, size, 3.0)
  return {
    map: makeAlbedoTexture(c, size),
    normalMap,
    roughnessMap,
    normalScale: 0.65,
    roughness: 0.8,
    metalness: 0.01,
    envMapIntensity: 0.5,
  }
}

function buildWoodSet(): PBRSet {
  const size = 256
  const h = new Float32Array(size * size)
  const r = new Float32Array(size * size)
  const c = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    const plank = Math.min(y % 32, 32 - (y % 32))
    const seam = plank < 1.4 ? 0.6 : 1.0
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const fiber = fbm(x * 0.22, y * 2.4, size, 223, 4)
      const ring = Math.sin(fiber * 18 + y * 0.15) * 0.5 + 0.5
      h[i] = seam * 0.7 + ring * 0.3
      r[i] = 0.55 + (1 - ring) * 0.22
      const lum = Math.max(140, Math.min(255, Math.round(224 * seam + (ring - 0.5) * 32)))
      c[i * 4] = lum
      c[i * 4 + 1] = Math.max(130, lum - 6)
      c[i * 4 + 2] = Math.max(120, lum - 14)
      c[i * 4 + 3] = 255
    }
  }
  const { normalMap, roughnessMap } = heightToNormalRoughness(h, r, size, 2.2)
  return {
    map: makeAlbedoTexture(c, size),
    normalMap,
    roughnessMap,
    normalScale: 0.45,
    roughness: 0.64,
    metalness: 0.02,
    envMapIntensity: 0.65,
  }
}

function buildGrassTurfSet(): PBRSet {
  const size = 256
  const h = new Float32Array(size * size)
  const r = new Float32Array(size * size)
  const c = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const patch = fbm(x, y, size, 251, 4)
      const blade = hash2(x, y, 269, size)
      h[i] = blade * 0.65 + patch * 0.35
      r[i] = 0.82 + (1 - blade) * 0.15
      // Subtle early-spring green-to-warm-straw micro variation
      const base = 212 + (patch - 0.5) * 34 + (blade - 0.5) * 30
      c[i * 4] = Math.max(140, Math.min(255, Math.round(base + (1 - patch) * 14)))
      c[i * 4 + 1] = Math.max(150, Math.min(255, Math.round(base + 8)))
      c[i * 4 + 2] = Math.max(120, Math.min(255, Math.round(base - 18)))
      c[i * 4 + 3] = 255
    }
  }
  const { normalMap, roughnessMap } = heightToNormalRoughness(h, r, size, 2.5)
  return {
    map: makeAlbedoTexture(c, size),
    normalMap,
    roughnessMap,
    normalScale: 0.62,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.42,
  }
}

function buildGlassSet(): { pbr: PBRSet; nightEmissive: T.DataTexture } {
  // Architectural curtain-wall & window glass mapped at 16m x 16m per tile (repeat 0.25 on 4m metric UVs),
  // so 4x4 cells correspond to realistic ~4m x 4m reading-hall and classroom bays!
  const size = 256
  const h = new Float32Array(size * size)
  const r = new Float32Array(size * size)
  const c = new Uint8Array(size * size * 4)
  const e = new Uint8Array(size * size * 4)
  const cols = 4
  const rows = 4
  const cw = size / cols
  const ch = size / rows
  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / ch)
    const ly = (y % ch) / ch
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const col = Math.floor(x / cw)
      const lx = (x % cw) / cw
      // Subtle pane pillow distortion so sky reflections shimmer naturally across individual glass panes
      const pillow = Math.sin(lx * Math.PI) * Math.sin(ly * Math.PI)
      h[i] = pillow * 0.85
      r[i] = 0.06 + (1 - pillow) * 0.05

      const roomSeed = hash2(col, row, 313, 16)
      const blindSeed = hash2(col, row, 337, 16)
      const hasBlinds = blindSeed > 0.62 && ly > 1 - blindSeed * 0.65
      const blindSlat = hasBlinds ? 0.88 + 0.12 * Math.sin(ly * Math.PI * 16) : 1.0
      const dayDepth = (0.39 + 0.4 * ly + roomSeed * 0.41) * blindSlat
      const lum = Math.max(85, Math.min(255, Math.round(225 * dayDepth)))
      c[i * 4] = Math.max(69, lum - 6)
      c[i * 4 + 1] = lum
      c[i * 4 + 2] = Math.min(255, lum + 10)
      c[i * 4 + 3] = 255

      // Night interior rooms: ~62% of rooms lit in warm amber or soft study-white, with ceiling light strip & blinds!
      const border = lx < 0.055 || lx > 0.945 || ly < 0.065 || ly > 0.95
      const lit = !border && roomSeed > 0.38
      if (lit) {
        const warm = hash2(col, row, 359, 16) > 0.24
        const ceilingLamp = ly > 0.78 && lx > 0.22 && lx < 0.78 ? 1.22 : 0.62 + 0.38 * ly
        const slat = hasBlinds ? 0.55 + 0.35 * Math.sin(ly * Math.PI * 16) : 1.0
        const br = Math.min(1.15, (0.72 + 0.32 * hash2(col, row, 383, 16)) * ceilingLamp * slat)
        e[i * 4] = Math.min(255, Math.round((warm ? 255 : 220) * br))
        e[i * 4 + 1] = Math.min(255, Math.round((warm ? 206 : 236) * br))
        e[i * 4 + 2] = Math.min(255, Math.round((warm ? 128 : 255) * br))
      } else {
        e[i * 4] = 8
        e[i * 4 + 1] = 14
        e[i * 4 + 2] = 26
      }
      e[i * 4 + 3] = 255
    }
  }
  const { normalMap, roughnessMap } = heightToNormalRoughness(h, r, size, 0.45)
  const dayMap = makeAlbedoTexture(c, size, 4)
  const nightEmissive = makeAlbedoTexture(e, size, 4)
  for (const tex of [dayMap, normalMap, roughnessMap, nightEmissive]) {
    tex.repeat.set(0.25, 0.25)
  }
  return {
    pbr: {
      map: dayMap,
      normalMap,
      roughnessMap,
      normalScale: 0.12,
      roughness: 0.68,
      metalness: 0.18,
      envMapIntensity: 0.76,
    },
    nightEmissive,
  }
}

// Bake contact darkening in the same east/north grid as campus.py. One small
// lookup per turf fragment, including in modes without screen-space AO.
function contactMap(data: Atlas) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 1280
  const g = canvas.getContext('2d')!
  g.fillStyle = 'white'
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.translate(480, 1120)
  g.scale(1, -1)
  g.lineJoin = 'round'
  for (const p of data.places.flatMap((p) => p.parts?.map((part) => ({ ...p, ...part })) ?? [p])) {
    if (!p.outline || p.outlineKind === 'osm_land' || p.unlocated) continue
    g.beginPath()
    p.outline.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
    g.closePath()
    for (const width of [18, 12, 8, 5, 3, 2]) {
      g.strokeStyle = 'rgba(0,0,0,.085)'
      g.lineWidth = width
      g.stroke()
    }
    g.fillStyle = '#aaa'
    g.fill()
  }
  for (const [x, y, , kind, h] of data.plants) {
    const r = Math.max(0.8, h * (kind === 3 ? 0.45 : 0.58))
    const shade = g.createRadialGradient(x, y, 0, x, y, r)
    shade.addColorStop(0, 'rgba(0,0,0,.52)')
    shade.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = shade
    g.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  for (const [i, path] of data.roads.entries()) {
    g.beginPath()
    path.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y)))
    for (const edge of [4, 2, 1]) {
      g.lineWidth = (i === 0 ? 18 : 11) + edge
      g.strokeStyle = 'rgba(48,37,17,.095)'
      g.stroke()
    }
  }
  const map = new T.CanvasTexture(canvas)
  map.flipY = false
  return map
}

function injectMacroTerrainShader(
  mat: T.MeshStandardMaterial,
  isHill: boolean,
  contacts?: T.Texture,
  district?: T.Texture,
) {
  // Multi-scale world-space spring meadow & Yangquan Taihang loess/rock slope shader
  mat.onBeforeCompile = (shader) => {
    if (district) shader.uniforms.uDistrict = { value: district }
    if (contacts) shader.uniforms.uContact = { value: contacts }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        wp = modelMatrix * wp;
        vWorldPos = wp.xyz;
        vWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;
        uniform sampler2D uContact;
        uniform sampler2D uDistrict;
        float h21(vec2 p){
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p){
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
                     mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        `,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float macroN = vnoise(vWorldPos.xz * 0.027);
        float midN = vnoise(vWorldPos.xz * 0.095 + 13.7);
        // Early-spring Shanxi meadow modulation: lush emerald patches + warm spring-straw turf + soil depth
        vec3 lushTint = vec3(0.69, 0.78, 0.85);
        vec3 strawTint = vec3(1.04, 0.91, 0.98);
        vec3 turfTint = mix(lushTint, strawTint, smoothstep(0.36, 0.72, macroN));
        turfTint *= (0.88 + 0.24 * midN);
        diffuseColor.rgb *= turfTint;
        // Feather the survey grid into the DEM instead of exposing its rectangular perimeter.
        vec2 edge = vec2(464.,584.) - abs(vWorldPos.xz-vec2(24.,-488.));
        float verge=1.-smoothstep(0.,105.,min(edge.x,edge.y));
        diffuseColor.rgb *= mix(vec3(1.),vec3(.88,.73,1.09),verge);
        float patches = vnoise(vWorldPos.xz*.006+3.4);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.152,.151,.124), verge * smoothstep(.18,.78,patches)*.82);
        ${
          district
            ? `float urban=texture2D(uDistrict,(vWorldPos.xz+vec2(3200.,3700.))/6400.,.8).r;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.177,.157,.131),smoothstep(.0,.32,urban));
        diffuseColor.rgb*=1.-.53*smoothstep(.32,.8,urban);`
            : ''
        }
        ${contacts ? 'diffuseColor.rgb *= texture2D(uContact,(vWorldPos.xz+vec2(480.,1120.))/vec2(1024.,1280.)).r;' : ''}
        ${
          isHill
            ? `
        // Taihang / Yangquan terraced loess & sandstone rock strata on steeper hillside slopes
        float slope = 1.0 - clamp(abs(vWorldNorm.y), 0.0, 1.0);
        float strata = 0.85 + 0.30 * sin(vWorldPos.y * 0.85 + midN * 4.0);
        vec3 loessRock = vec3(0.23, 0.17, 0.11) * strata;
        float rockMask = smoothstep(0.16, 0.46, slope + (macroN - 0.5) * 0.22);
        diffuseColor.rgb = mix(diffuseColor.rgb, loessRock, rockMask * 0.78);
        `
            : ''
        }`,
      )
  }
  mat.customProgramCacheKey = () =>
    isHill ? 'campus-hill-v3' : contacts ? 'campus-lawn-ao-v3' : 'campus-turf-v3'
}

// Auto mode keeps photographed albedo, baked ground contacts and live shadows.
// Save the full scanned normal/roughness shading for the photography preset.
export function groundPreview(source: T.MeshStandardMaterial) {
  const mat = new T.MeshLambertMaterial({
    map: source.map,
    color: source.color,
    side: source.side,
    polygonOffset: source.polygonOffset,
    polygonOffsetFactor: source.polygonOffsetFactor,
    polygonOffsetUnits: source.polygonOffsetUnits,
  })
  mat.color.multiplyScalar(1.28)
  mat.name = source.name
  mat.onBeforeCompile = source.onBeforeCompile
  mat.customProgramCacheKey = source.customProgramCacheKey
  return mat
}

export const cityNightUniform = { value: 0 }

/**
 * World-space procedural architectural facade & night-window lighting shader for outer city blocks (District).
 * Daytime: crisp floor ledges & recessed window strips.
 * Dusk/Night: thousands of glowing warm-amber, soft-white, and cool-office city windows with zero extra draw calls!
 */
export function makeCityDistrictMaterial(baseColor: T.Color): T.MeshLambertMaterial {
  const mat = new T.MeshLambertMaterial({ color: baseColor, side: T.DoubleSide })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCityNight = cityNightUniform
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCityWorldPos;
        varying vec3 vCityWorldNorm;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 cwp = modelMatrix * vec4(transformed, 1.0);
        vCityWorldPos = cwp.xyz;
        vCityWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uCityNight;
        varying vec3 vCityWorldPos;
        varying vec3 vCityWorldNorm;
        float cityHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float isWall = 1.0 - smoothstep(0.45, 0.72, abs(vCityWorldNorm.y));
        if (isWall > 0.01) {
          // Horizontal coordinate along whichever wall axis is dominant
          float horiz = abs(vCityWorldNorm.x) > abs(vCityWorldNorm.z) ? vCityWorldPos.z : vCityWorldPos.x;
          float floorCoord = vCityWorldPos.y / 3.1;
          float bayCoord = horiz / 3.4;
          vec2 cellId = vec2(floor(bayCoord), floor(floorCoord));
          vec2 cellUv = vec2(fract(bayCoord), fract(floorCoord));
          // Architectural window aperture within each 3.4m x 3.1m facade bay
          float inWin = step(0.16, cellUv.x) * step(cellUv.x, 0.84) * step(0.24, cellUv.y) * step(cellUv.y, 0.78);
          float spandrel = smoothstep(0.06, 0.0, abs(cellUv.y - 0.06));
          // Subtle daytime architectural depth
          vec3 winDay = diffuseColor.rgb * vec3(0.46, 0.56, 0.66);
          diffuseColor.rgb = mix(diffuseColor.rgb, winDay, inWin * isWall * 0.72);
          diffuseColor.rgb *= (1.0 - spandrel * isWall * 0.14);
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float isWallE = 1.0 - smoothstep(0.45, 0.72, abs(vCityWorldNorm.y));
        if (isWallE > 0.01 && uCityNight > 0.01) {
          float horizE = abs(vCityWorldNorm.x) > abs(vCityWorldNorm.z) ? vCityWorldPos.z : vCityWorldPos.x;
          float floorCoordE = vCityWorldPos.y / 3.1;
          float bayCoordE = horizE / 3.4;
          vec2 cellIdE = vec2(floor(bayCoordE), floor(floorCoordE));
          vec2 cellUvE = vec2(fract(bayCoordE), fract(floorCoordE));
          // Building-level seed so some towers are brighter than others
          vec2 bldgSeed = floor(vCityWorldPos.xz / 24.0);
          float bldgBias = cityHash(bldgSeed + 17.3) * 0.25;
          float rnd = cityHash(cellIdE + bldgSeed * 13.7);
          float lit = step(0.80 - bldgBias, rnd);
          float inWinE = step(0.17, cellUvE.x) * step(cellUvE.x, 0.83) * step(0.25, cellUvE.y) * step(cellUvE.y, 0.77);
          // Warm residential amber, soft cream-white, and occasional cool-white office rooms
          float tone = cityHash(cellIdE * 1.9 + 5.1);
          vec3 warmCol = mix(vec3(1.0, 0.38, 0.073), vec3(1.0, 0.77, 0.46), smoothstep(0.15, 0.78, tone));
          vec3 winCol = tone > 0.86 ? vec3(0.74, 0.89, 1.0) : warmCol;
          float dist = length(vCityWorldPos - cameraPosition);
          float intensity = (0.055 + 0.69 * pow(cityHash(cellIdE + 91.2), 3.)) * uCityNight;
          intensity *= mix(1.,.28,smoothstep(195.,1100.,dist));
          totalEmissiveRadiance += winCol * inWinE * lit * isWallE * intensity * .88;
        }`,
      )
  }
  mat.customProgramCacheKey = () => 'yangquan-city-facade-v1'
  return mat
}

export type NightRole = 'window' | 'lamp' | 'emissive' | ''

export class MaterialLibrary {
  private sets: Record<string, PBRSet>
  readonly windowNightEmissive: T.DataTexture

  private contacts: T.CanvasTexture

  private horizon = skyline()
  private district: T.Texture
  private fence = wireMesh()
  constructor(data: Atlas, surfaces: SurfaceMaps) {
    this.district = districtAO(data)
    this.contacts = contactMap(data)
    const glass = buildGlassSet()
    this.windowNightEmissive = glass.nightEmissive
    this.sets = {
      asphalt: {
        ...surfaces.asphalt,
        roughness: 0.87,
        normalScale: 0.47,
        metalness: 0,
        envMapIntensity: 0.44,
      },
      granite: buildStoneAshlarSet(4, 8, 0.7, true),
      plaza: buildStoneAshlarSet(6, 6, 0.45, false),
      stone: buildStoneAshlarSet(5, 10, 0.85, false),
      redwall: buildRealStoneWallSet(true),
      coating: {
        normalMap: surfaces.plaster.normalMap,
        normalScale: 0.095, roughness: 0.86, metalness: 0, envMapIntensity: 0.51,
      },
      stucco: {
        ...surfaces.plaster,
        roughness: 0.81,
        normalScale: 0.17,
        metalness: 0,
        envMapIntensity: 0.54,
      },
      paver: buildPaverSet(),
      wood: buildWoodSet(),
      grass: { ...surfaces.grass, roughness: 0.94, normalScale: 0.55, metalness: 0, envMapIntensity: 0.35 },
      hill: buildGrassTurfSet(),
      glass: glass.pbr,
      metal: { roughness: 0.32, metalness: 0.76, envMapIntensity: 1.45 },
      gold: { roughness: 0.24, metalness: 0.88, envMapIntensity: 1.75 },
      lacquer: { roughness: 0.2, metalness: 0.08, envMapIntensity: 1.4 },
      car: { roughness: 0.16, metalness: 0.18, envMapIntensity: 1.65 },
      mark: { roughness: 0.68, metalness: 0.0, envMapIntensity: 0.4 },
      lamp: { roughness: 0.22, metalness: 0.0, envMapIntensity: 0.8 },
      emissive: { roughness: 0.28, metalness: 0.04, envMapIntensity: 0.9 },
    }
  }

  enhance(mat: T.MeshStandardMaterial, rootName: string): { role: NightRole; hex: string; tag: string } {
    const [hex, rawTag = ''] = mat.name.split('_')
    const tag =
      rawTag ||
      (['669FBB', '397697', '537E97'].includes(hex)
        ? 'glass'
        : hex === 'FFF6C3'
          ? 'lamp'
          : hex === 'E6AC54'
            ? 'gold'
            : rootName === 'Lawn'
              ? 'grass'
              : rootName === 'Backdrop'
                ? 'hill'
                : 'stucco')

    const set = this.sets[tag]
    if (set) {
      if (set.map) mat.map = set.map
      if (set.normalMap) {
        mat.normalMap = set.normalMap
        const ns = set.normalScale ?? 0.5
        mat.normalScale.set(ns, ns)
      }
      if (set.roughnessMap) mat.roughnessMap = set.roughnessMap
      mat.roughness = set.roughness
      mat.metalness = set.metalness
      mat.envMapIntensity = set.envMapIntensity
    }

    if (tag === 'grass' || rootName === 'Lawn') {
      if (rootName === 'Lawn') mat.color.setRGB(0.49, 1.015, 0.52)
      else mat.color.multiplyScalar(2.1)
      injectMacroTerrainShader(mat, false, rootName === 'Lawn' ? this.contacts : undefined, this.district)
    } else if (tag === 'hill') {
      injectMacroTerrainShader(mat, true, undefined, this.district)
    }

    if (tag === 'asphalt') mat.color.setRGB(0.77, 0.92, 1.18)
    if (tag === 'stucco') mat.color.multiply(new T.Color(2.18, 2.34, 2.97))
    if (tag === 'redwall' || tag === 'lacquer') mat.color.lerp(new T.Color('#725548'), 0.24)
    if (tag === 'fence') {
      mat.alphaTest = 0.32
      mat.map = this.fence
      mat.roughness = 0.46
      mat.metalness = 0.34
    }
    let role: NightRole = ''
    if (tag === 'glass') {
      mat.color.lerp(new T.Color('#414e54'), 0.49)
      glazing(mat, this.horizon)
      mat.emissiveMap = this.windowNightEmissive
      role = 'window'
    } else if (tag === 'lamp') {
      role = 'lamp'
    } else if (tag === 'emissive') {
      role = 'emissive'
    }

    mat.needsUpdate = true
    return { role, hex, tag }
  }
}
