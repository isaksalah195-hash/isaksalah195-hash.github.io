import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { SurfaceMaps } from './materials'
import type { Atlas } from './physics'

/**
 * Multi-species realistic campus botanical system matched to the spring Yangquan campus video:
 *  - Type 0: Avenue Broadleaf Trees (国槐/白蜡) with authentic whitewashed lower trunk & red paint ring!
 *  - Type 1: Weeping Willows (垂柳) with arching limbs and wind-swaying yellow-green willow curtains!
 *  - Type 2: Spring Blooming Cherry, Peach & Magnolia Trees (樱花/碧桃/玉兰) in soft pink, rose & snow-white!
 *  - Type 3: Layered Deodar Cedars, Pines & Columnar Cypresses (雪松/油松/塔柏)!
 *  - Type 4: Trimmed Boxwood Hedges & Golden Privet Spheres (修剪绿篱/金叶女贞球)!
 *  - Type 5: Burgundy Barberry & Flowering Shrubs (红叶小檗/海棠灌木)!
 *
 * Uses alpha-tested procedural botanical branchlet sprites, spherical crown normals for smooth
 * AAA foliage self-shading, subsurface sunlit leaf translucency, and GPU vertex-shader breeze sway.
 */

export const windUniform = { value: 0 }

function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function trunk(surfaces: SurfaceMaps, lime: boolean) {
  const mat = new T.MeshStandardMaterial({
    ...surfaces.bark,
    roughness: 0.9,
    normalScale: new T.Vector2(0.68, 0.68),
    envMapIntensity: 0.4,
  })
  if (lime) {
    mat.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float height=vMapUv.y+.018*(diffuseColor.r-.11);
        float coat=1.-smoothstep(.34,.354,height);
        float stripe=smoothstep(.343,.351,height)*(1.-smoothstep(.362,.371,height));
        float grain=clamp(diffuseColor.r*.72+.79,.72,1.12);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.79,.77,.72)*grain,coat*.93);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.38,.035,.022)*grain,stripe);
      `,
      )
    }
    mat.customProgramCacheKey = () => 'avenue-lime'
  }
  return mat
}

function verge(data: Atlas, result: T.Group, floor: (x: number, z: number) => number) {
  const random = seeded(1905)
  const pos: number[] = [],
    rgb: number[] = []
  for (let i = 0; i < 55; i++) {
    const a = random() * Math.PI * 2,
      r = random() * 0.46,
      x = Math.sin(a) * r,
      z = Math.cos(a) * r,
      h = 0.055 + random() * 0.109
    const k = random() * 0.47 + 0.53
    pos.push(
      x - 0.009,
      -0.025,
      z + 0.008,
      x + 0.009,
      -0.025,
      z - 0.008,
      x + 0.06 * Math.sin(a),
      h,
      z + 0.04 * Math.cos(a),
    )
    rgb.push(0.13, 0.2, 0.07, 0.13, 0.2, 0.07, k, k, 0.68 * k)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.computeVertexNormals()
  const mat = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  const buckets = new Map<string, T.Matrix4[]>()
  const v = new T.Object3D()
  const paths = data.roads.flatMap((line, i) =>
    line.slice(1).map(([x, y], j) => {
      const [a, b] = line[j],
        dx = x - a,
        dy = y - b,
        length = Math.max(0.01, dx * dx + dy * dy)
      return (u: number, n: number) => {
        const t = Math.max(0, Math.min(1, ((u - a) * dx + (n - b) * dy) / length))
        return (u - a - t * dx) ** 2 + (n - b - t * dy) ** 2 < (i === 0 ? 10 : 7) ** 2
      }
    }),
  )
  for (const [x, n, , kind] of data.plants) {
    if (kind > 3) continue
    for (let i = 0; i < 6; i++) {
      const a = random() * 6.28,
        r = 0.45 + random() * 1.05
      const u = x + Math.sin(a) * r,
        y = n + Math.cos(a) * r
      if (paths.some((test) => test(u, y))) continue
      const key = [Math.floor(u / 26), Math.floor(y / 26)].join('/')
      let bucket = buckets.get(key)
      if (!bucket) {
        bucket = []
        buckets.set(key, bucket)
      }
      v.position.set(u, floor(u, -y) - 0.073, -y)
      v.scale.setScalar(0.6 + random() * 0.58)
      v.rotation.y = a
      v.updateMatrix()
      bucket.push(v.matrix.clone())
    }
  }
  const groups: T.InstancedMesh[] = []
  const colour = new T.Color()
  for (const batch of buckets.values()) {
    const mesh = new T.InstancedMesh(geo, mat, batch.length)
    batch.forEach((m, i) => {
      mesh.setMatrixAt(i, m)
      mesh.setColorAt(i, colour.setHSL(0.197 + random() * 0.035, 0.41, 0.28 + random() * 0.15, 'srgb'))
    })
    mesh.computeBoundingSphere()
    mesh.receiveShadow = true
    mesh.visible = false
    result.add(mesh)
    groups.push(mesh)
  }
  return (eye: T.Vector3, range: number) => {
    for (const g of groups) g.visible = g.boundingSphere!.distanceToPoint(eye) < range
  }
}

function canopyProxy(width: number, h: number, y: number) {
  const parts = [0, Math.PI * 0.5].map((a) => new T.PlaneGeometry(width, h).rotateY(a).translate(0, y, 0))
  parts.push(new T.PlaneGeometry(width, width * 0.95).rotateX(-Math.PI * 0.44).translate(0, y + 0.06, 0))
  const g = mergeClean(parts)
  applySphericalNormals(g, new T.Vector3(0, y, 0), 0.92)
  return g
}

type SprayKind = 'broadleaf' | 'willow' | 'blossom' | 'conifer' | 'shrub'

function makeBotanicalSprayTexture(kind: SprayKind): T.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, 256, 256)
  const rand = seeded(
    kind === 'broadleaf'
      ? 101
      : kind === 'willow'
        ? 202
        : kind === 'blossom'
          ? 303
          : kind === 'conifer'
            ? 404
            : 505,
  )

  if (kind === 'willow') {
    // Hanging weeping-willow strands with tender narrow leaves
    for (let s = 0; s < 22; s++) {
      const sx = 24 + (s / 21) * 208 + (rand() - 0.5) * 10
      const len = 155 + rand() * 88
      const sway = (rand() - 0.5) * 26
      ctx.strokeStyle = 'rgba(115,132,62,0.78)'
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.moveTo(sx, 8)
      ctx.quadraticCurveTo(sx + sway * 0.5, len * 0.5, sx + sway, len)
      ctx.stroke()

      const steps = 16
      for (let k = 1; k < steps; k++) {
        const t = k / steps
        const px = sx + sway * t * t
        const py = 8 + (len - 8) * t
        for (const side of [-1, 1]) {
          if (rand() < 0.16) continue
          ctx.save()
          ctx.translate(px, py)
          ctx.rotate(side * (0.35 + rand() * 0.35) + sway * 0.008)
          const l = 200 + Math.round(rand() * 48)
          ctx.fillStyle = `rgb(${l - 22},${l + 12},${l - 48})`
          ctx.beginPath()
          ctx.ellipse(side * 6, 3, 7.5, 2.2, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        }
      }
    }
  } else if (kind === 'conifer') {
    // Radiating cedar/pine boughs & dense needle clusters
    ctx.strokeStyle = '#4a3628'
    ctx.lineWidth = 3.2
    for (let b = 0; b < 7; b++) {
      const ang = -Math.PI * 0.5 + (b - 3) * 0.38
      ctx.beginPath()
      ctx.moveTo(128, 224)
      ctx.lineTo(128 + Math.cos(ang) * 98, 224 + Math.sin(ang) * 165)
      ctx.stroke()
    }
    for (let i = 0; i < 340; i++) {
      const r = Math.pow(rand(), 0.58) * 106
      const a = rand() * Math.PI * 2
      const px = 128 + Math.cos(a) * r
      const py = 128 + Math.sin(a) * r * 0.92
      const lum = 155 + Math.round(rand() * 88)
      ctx.strokeStyle = `rgb(${lum - 24},${lum + 10},${lum - 20})`
      ctx.lineWidth = 1.8
      const na = a + (rand() - 0.5) * 1.2
      ctx.beginPath()
      ctx.moveTo(px - Math.cos(na) * 8, py - Math.sin(na) * 8)
      ctx.lineTo(px + Math.cos(na) * 9, py + Math.sin(na) * 9)
      ctx.stroke()
    }
  } else if (kind === 'blossom') {
    // Dark cherry/peach twigs + dense 5-petal spring blossom clusters with crimson centers!
    ctx.strokeStyle = '#3d2824'
    ctx.lineWidth = 3.0
    for (let b = 0; b < 9; b++) {
      const ang = (b / 9) * Math.PI * 2
      ctx.beginPath()
      ctx.moveTo(128, 134)
      ctx.quadraticCurveTo(
        128 + Math.cos(ang + 0.3) * 52,
        134 + Math.sin(ang + 0.3) * 52,
        128 + Math.cos(ang) * 102,
        134 + Math.sin(ang) * 102,
      )
      ctx.stroke()
    }
    for (let i = 0; i < 165; i++) {
      const r = Math.pow(rand(), 0.62) * 104
      const a = rand() * Math.PI * 2
      const px = 128 + Math.cos(a) * r
      const py = 128 + Math.sin(a) * r
      const rad = 5.5 + rand() * 5.2
      const rot = rand() * Math.PI * 2
      const pLum = 225 + Math.round(rand() * 30)
      ctx.fillStyle = `rgb(${pLum},${pLum - 6},${pLum - 3})`
      for (let p = 0; p < 5; p++) {
        const pa = rot + (p * Math.PI * 2) / 5
        ctx.beginPath()
        ctx.arc(px + Math.cos(pa) * rad * 0.55, py + Math.sin(pa) * rad * 0.55, rad * 0.48, 0, Math.PI * 2)
        ctx.fill()
      }
      // Deeper rose/crimson stamen center (seen in close-up video 00:25, 02:39!)
      ctx.fillStyle = 'rgb(188,68,92)'
      ctx.beginPath()
      ctx.arc(px, py, rad * 0.25, 0, Math.PI * 2)
      ctx.fill()
    }
  } else {
    // Broadleaf / Shrub: fine woody twigs + overlapping sunlit serrated leaves
    if (kind === 'broadleaf') {
      ctx.strokeStyle = 'rgba(78,58,42,0.85)'
      ctx.lineWidth = 2.4
      for (let b = 0; b < 8; b++) {
        const ang = (b / 8) * Math.PI * 2
        ctx.beginPath()
        ctx.moveTo(128, 132)
        ctx.lineTo(128 + Math.cos(ang) * 92, 132 + Math.sin(ang) * 92)
        ctx.stroke()
      }
    }
    // Branchlets with tapered blades and shaded inner twigs. Vary the
    // crown radius so breakup persists in the filtered alpha mask.
    for (let i = 0; i < 68; i++) {
      const a = rand() * 2 * Math.PI
      const r = (0.27 + 0.71 * Math.sqrt(rand())) * (106 + 10 * Math.cos(a * 5))
      const dx = Math.cos(a),
        dy = Math.sin(a)
      const cx = 128 + r * dx,
        cy = 133 + r * dy
      ctx.strokeStyle = 'rgba(88,73,51,.67)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(cx - 41 * dx, cy - 41 * dy)
      ctx.lineTo(cx, cy)
      ctx.stroke()
      for (let j = 0; j < 14; j++) {
        const along = j * 2.73
        const side = (j % 2) * 2 - 1
        const l = (kind === 'shrub' ? 6 : 7.9) + rand() * 5.2
        const w = l * (0.25 + rand() * 0.22)
        const lum = 129 + Math.floor(rand() * 75 + r * 0.38)
        ctx.save()
        ctx.translate(cx - dx * along, cy - dy * along)
        ctx.rotate(a + side * (0.49 + rand() * 0.85))
        ctx.fillStyle = 'rgb(' + lum + ',' + (lum + 11) + ',' + (lum - 23) + ')'
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.quadraticCurveTo(l * 0.6, -w * 1.4, l * 1.45, 0)
        ctx.quadraticCurveTo(l * 0.48, w * 1.63, 0, 0)
        ctx.fill()
        ctx.restore()
      }
    }
  }

  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 1
  return tex
}

function mergeClean(parts: T.BufferGeometry[]): T.BufferGeometry {
  const normalized = parts.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g.clone()
    ni.computeVertexNormals()
    if (!ni.attributes.uv) {
      const count = ni.attributes.position.count
      ni.setAttribute('uv', new T.BufferAttribute(new Float32Array(count * 2), 2))
    }
    for (const key of Object.keys(ni.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') ni.deleteAttribute(key)
    }
    return ni
  })
  const merged = mergeGeometries(normalized, false)
  if (!merged) throw new Error('Foliage geometry merge failed')
  return merged
}

function buildForkedTrunkGeometry(): T.BufferGeometry {
  // Normalized trunk (height 0..1, base radius ~0.046) splitting into 3 natural primary limbs
  const parts: T.BufferGeometry[] = []
  const main = new T.CylinderGeometry(0.021, 0.036, 0.56, 8, 2)
  main.translate(0, 0.28, 0)
  parts.push(main)

  const branches = [
    { az: 0.2, tilt: 0.36, len: 0.34, r0: 0.025, r1: 0.012, y0: 0.51 },
    { az: 2.35, tilt: 0.41, len: 0.32, r0: 0.023, r1: 0.011, y0: 0.49 },
    { az: 4.45, tilt: 0.34, len: 0.36, r0: 0.024, r1: 0.011, y0: 0.53 },
  ]
  for (const br of branches) {
    const g = new T.CylinderGeometry(br.r1, br.r0, br.len, 6, 1)
    g.translate(0, br.len * 0.5, 0)
    // Remap branch UVs to upper bark region (UV.y 0.55..0.98) so branches are NEVER whitewashed!
    const uv = g.attributes.uv as T.BufferAttribute
    for (let i = 0; i < uv.count; i++) uv.setY(i, 0.58 + uv.getY(i) * 0.4)
    g.rotateZ(br.tilt)
    g.rotateY(br.az)
    g.translate(0, br.y0, 0)
    parts.push(g)
  }
  // Remap main trunk UVs to 0.0..0.62 so whitewash sits cleanly on bottom ~1.15m of trunk
  const mainUv = main.attributes.uv as T.BufferAttribute
  for (let i = 0; i < mainUv.count; i++) mainUv.setY(i, mainUv.getY(i) * 0.62)

  return mergeClean(parts)
}

function applySphericalNormals(geo: T.BufferGeometry, center: T.Vector3, blend = 0.82) {
  geo.computeVertexNormals()
  const pos = geo.attributes.position as T.BufferAttribute
  const norm = geo.attributes.normal as T.BufferAttribute
  const v = new T.Vector3()
  const n = new T.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).sub(center)
    if (v.lengthSq() < 1e-5) v.set(0, 1, 0)
    else v.normalize()
    n.fromBufferAttribute(norm, i)
    n.lerp(v, blend).normalize()
    norm.setXYZ(i, n.x, n.y, n.z)
  }
  norm.needsUpdate = true
}

function buildBroadleafCrownGeometry(seedNum: number): T.BufferGeometry {
  // Organic multi-cluster leaf-card canopy (height 0.44..1.02) with spherical foliage normals
  const rand = seeded(seedNum)
  const parts: T.BufferGeometry[] = []
  const clusters = [
    [0, 0.78, 0, 0.34],
    [0.19, 0.66, 0.12, 0.27],
    [-0.18, 0.68, 0.14, 0.26],
    [0.14, 0.67, -0.18, 0.27],
    [-0.16, 0.64, -0.15, 0.26],
    [0.04, 0.91, -0.03, 0.25],
    [-0.08, 0.74, 0.21, 0.23],
    [0.21, 0.75, -0.04, 0.23],
  ]
  for (const [cx, cy, cz, rad] of clusters) {
    // Cross upright and tilted sprays to reveal smaller gaps in the crown.
    for (const k of [0, rand() < 0.52 ? 1 : 2]) {
      const card = new T.PlaneGeometry(rad * 2.05, rad * 1.95, 2, 2)
      const p = card.attributes.position as T.BufferAttribute
      for (let vi = 0; vi < p.count; vi++) {
        const px = p.getX(vi)
        const py = p.getY(vi)
        // Slight dome curvature so cards catch sky & sun light organically
        p.setZ(vi, rad * 0.26 * (1 - (px * px + py * py) / (rad * rad * 2)))
      }
      if (k === 0) {
        card.rotateY(rand() * Math.PI)
        card.rotateX((rand() - 0.5) * 0.45)
      } else if (k === 1) {
        card.rotateY(rand() * Math.PI + Math.PI * 0.5)
        card.rotateZ((rand() - 0.5) * 0.45)
      } else {
        // Near-horizontal canopy cap card for aerial / drone views!
        card.rotateX(-Math.PI * 0.42 + (rand() - 0.5) * 0.35)
        card.rotateZ(rand() * Math.PI)
      }
      card.translate(cx, cy, cz)
      parts.push(card)
    }
  }
  const merged = mergeClean(parts)
  applySphericalNormals(merged, new T.Vector3(0, 0.72, 0), 0.88)
  return merged
}

function buildWillowCrownGeometry(): T.BufferGeometry {
  // Arching upper crown + hanging curtain cards of weeping willow fronds
  const rand = seeded(777)
  const parts: T.BufferGeometry[] = []
  // Upper dome cards
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2
    const cap = new T.PlaneGeometry(0.46, 0.38, 2, 1)
    cap.rotateX(-Math.PI * 0.36)
    cap.rotateY(a)
    cap.translate(Math.sin(a) * 0.14, 0.82 + (i % 2) * 0.05, Math.cos(a) * 0.14)
    parts.push(cap)
  }
  // Cascading vertical weeping curtains arranged in two concentric rings
  for (const [ringR, count, w, h, yMid] of [
    [0.18, 7, 0.34, 0.52, 0.58],
    [0.31, 11, 0.32, 0.58, 0.54],
  ]) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rand() * 0.25
      const card = new T.PlaneGeometry(w, h, 1, 3)
      // Flip UV vertically so top of willow strand attaches at top of card
      card.rotateY(a + (i % 2 === 0 ? 0.35 : -0.35))
      card.translate(Math.sin(a) * ringR, yMid, Math.cos(a) * ringR)
      parts.push(card)
    }
  }
  const merged = mergeClean(parts)
  applySphericalNormals(merged, new T.Vector3(0, 0.68, 0), 0.85)
  return merged
}

function buildConiferGeometry(): T.BufferGeometry {
  // Multi-tiered spreading Deodar Cedar / Pine bough layers + vertical silhouette cards
  const parts: T.BufferGeometry[] = []
  const tiers = 6
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1)
    const y = 0.34 + t * 0.6
    const rad = (0.34 * (1 - t * 0.72) + 0.05) * 2.05
    for (let k = 0; k < 2; k++) {
      const bough = new T.PlaneGeometry(rad, rad, 2, 2)
      const p = bough.attributes.position as T.BufferAttribute
      for (let vi = 0; vi < p.count; vi++) {
        const d = Math.hypot(p.getX(vi), p.getY(vi))
        p.setZ(vi, -d * 0.28)
      }
      bough.rotateX(-Math.PI * 0.5)
      bough.rotateY(i * 0.85 + k * 0.78)
      bough.translate(0, y, 0)
      parts.push(bough)
    }
  }
  const card = new T.ConeGeometry(0.24, 0.68, 5, 1, true)
  card.translate(0, 0.64, 0)
  parts.push(card)
  const merged = mergeClean(parts)
  applySphericalNormals(merged, new T.Vector3(0, 0.58, 0), 0.78)
  return merged
}

// Dense interior for the upright cypresses. Small changes in radius and tint
// break up the silhouette, with a single shared instanced mesh for the row.
function cypressCore() {
  const geo = new T.LatheGeometry([
    [0, .14], [.105, .17], [.167, .25], [.158, .36], [.148, .49],
    [.129, .61], [.105, .74], [.066, .86], [.041, .95], [0, 1.04],
  ].map(([r, y]) => new T.Vector2(r, y)), 13)
  const pos = geo.attributes.position
  const color = []
  for (let i = 0; i < pos.count; i++) {
    const noise = Math.sin(4.34 * (i % 130)) * Math.cos(6.94 * (i % 130))
    const r = 1 + .085 * noise
    const tone = .58 + .33 * pos.getY(i) + .19 * noise
    pos.setXYZ(i, pos.getX(i) * r, pos.getY(i), pos.getZ(i) * r)
    color.push(tone, tone, tone)
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(color, 3))
  geo.computeVertexNormals()
  return geo
}

function buildShrubGeometry(): T.BufferGeometry {
  // Dense organic hedge / spherical shrub cushion with crossed leaf cards over inner core
  const parts: T.BufferGeometry[] = []
  const core = new T.IcosahedronGeometry(0.38, 0)
  core.scale(1.15, 0.78, 1.08)
  core.translate(0, 0.32, 0)
  parts.push(core)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    const card = new T.PlaneGeometry(0.72, 0.54)
    card.rotateX(-0.45)
    card.rotateY(a)
    card.translate(Math.sin(a) * 0.16, 0.35, Math.cos(a) * 0.16)
    parts.push(card)
  }
  const merged = mergeClean(parts)
  applySphericalNormals(merged, new T.Vector3(0, 0.28, 0), 0.85)
  return merged
}

function makeFoliageMaterial(tex: T.Texture, swayAmp: number, translucency: number): T.MeshLambertMaterial {
  const mat = new T.MeshLambertMaterial({
    map: tex,
    alphaTest: 0.295,
    side: T.DoubleSide,
  })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniform
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 instOrigin = vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          instOrigin = instanceMatrix * instOrigin;
        #endif
        float hMask = clamp((position.y - 0.28) * 1.45, 0.0, 1.0);
        float phase = uTime * 1.55 + instOrigin.x * 0.17 + instOrigin.z * 0.13;
        // Coherent branches at a distance, flutter at the tips close to the camera.
        float gust = sin(phase) * 0.73 + sin(phase * 2.13 + position.x * 3.1) * 0.36;
        float tip = hMask * smoothstep(0.08, 0.46, length(position.xz));
        float ripple = sin(phase * 4.4 + dot(position, vec3(14.,8.,-13.))) * tip;
        transformed.y += ripple * ${(swayAmp * 0.27).toFixed(4)};
        gust += ripple * 0.34;
        transformed.x += gust * hMask * ${swayAmp.toFixed(4)};
        transformed.z += cos(phase * 0.87 + position.z * 2.4) * hMask * ${(swayAmp * 0.75).toFixed(4)};`,
      )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      // Subsurface leaf/petal sunlit translucency warmth
      reflectedLight.indirectDiffuse += diffuseColor.rgb * ${(translucency * 0.39).toFixed(3)};`,
    )
  }
  mat.customProgramCacheKey = () => `campus-foliage-${swayAmp}-${translucency}`
  return mat
}

export function garden(data: Atlas, surfaces: SurfaceMaps, floor: (x: number, z: number) => number) {
  const result = new T.Group()
  const dummy = new T.Object3D()

  // Geometries
  const trunkGeo = buildForkedTrunkGeometry()
  const broadleafCrownGeo = buildBroadleafCrownGeometry(101)
  const blossomCrownGeo = buildBroadleafCrownGeometry(303)
  const willowCrownGeo = buildWillowCrownGeometry()
  const coniferCrownGeo = buildConiferGeometry()
  const cypress = cypressCore()
  const coreMat = new T.MeshLambertMaterial({ vertexColors: true, map: surfaces.grass.map })
  const shrubGeo = buildShrubGeometry()

  // Materials
  const whitewashedTrunkMat = trunk(surfaces, true)
  const naturalTrunkMat = trunk(surfaces, false)
  const grassDetail = verge(data, result, floor)
  const broadleafMat = makeFoliageMaterial(makeBotanicalSprayTexture('broadleaf'), 0.030, 0.85)
  const willowMat = makeFoliageMaterial(makeBotanicalSprayTexture('willow'), 0.052, 1.05)
  const blossomMat = makeFoliageMaterial(makeBotanicalSprayTexture('blossom'), 0.022, 1.15)
  const coniferMat = makeFoliageMaterial(makeBotanicalSprayTexture('conifer'), 0.012, 0.4)
  const shrubMat = makeFoliageMaterial(makeBotanicalSprayTexture('shrub'), 0.009, 0.65)

  type BinKey = string
  type Bin = {
    geo: T.BufferGeometry
    mat: T.Material
    trs: T.Matrix4[]
    colors: T.Color[]
  }
  const bins = new Map<BinKey, Bin>()

  const push = (
    id: string,
    geo: T.BufferGeometry,
    mat: T.Material,
    colorHex: string,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    rotY: number,
    tintMul = 1.0,
  ) => {
    const sector = id
    if (!bins.has(sector)) bins.set(sector, { geo, mat, trs: [], colors: [] })
    const b = bins.get(sector)!
    dummy.position.set(x, y, z)
    dummy.scale.set(sx, sy, sz)
    dummy.rotation.set(0, rotY, 0)
    dummy.updateMatrix()
    b.trs.push(dummy.matrix.clone())
    b.colors.push(new T.Color(colorHex).multiplyScalar(tintMul * (geo === trunkGeo ? 1 : 1.24)))
  }

  // Natural spring color palettes matched directly to the Yangquan video!
  const broadleafTones = ['#748b45', '#93a953', '#63833d', '#9dae58']
  const willowTones = ['#a8b555', '#9daa4a', '#97ac54']
  const blossomTones = ['#ffd6e2', '#ffb2c9', '#fff2f6', '#f798b8'] // pale sakura, peach pink, snow cherry, rose blossom
  const coniferTones = ['#2d6444', '#35704a', '#26563b']
  const hedgeTones = ['#4f8e39', '#5e9c3e', '#bfa834'] // boxwood emerald + golden privet spheres (video 00:20!)
  const floralShrubTones = ['#8e2d42', '#7a2639', '#d94862'] // burgundy barberry & red flowering quince (video 00:10, 04:34!)

  for (let idx = 0; idx < data.plants.length; idx++) {
    const [x, n, y, type, h, a] = data.plants[idx]
    const z = -n
    const v = 0.9 + ((idx * 37) % 32) * 0.01

    if (type === 5) {
      // Burgundy barberry / red flowering shrub cluster
      const c = floralShrubTones[idx % floralShrubTones.length]
      push('shrub', shrubGeo, shrubMat, c, x, y, z, h * 1.12, h * 0.95, h * 1.08, a, v)
    } else if (type === 4) {
      // Trimmed green boxwood hedge or golden-yellow privet sphere
      const c = idx % 7 === 0 ? hedgeTones[2] : hedgeTones[idx % 2]
      push('shrub', shrubGeo, shrubMat, c, x, y, z, h * 1.25, h * 0.92, h * 1.18, a, v)
    } else if (type === 3) {
      // Deodar Cedar / Chinese Pine / Columnar Cypress
      const sixian = x > 138 && x < 192 && n > 405 && n < 416
      const columnar = sixian || idx % 4 === 0
      if (sixian)
        push('cypress', cypress, coreMat, '#b0c2a1', x, y, z, h*.87, h, h*.87, a, v)
      const spread = columnar ? h * 0.56 : h * 0.96
      const fork = h * (sixian ? .36 : .75)
      push('ntrk', trunkGeo, naturalTrunkMat, '#ffffff', x, y, z, fork, h * .85, fork, a, 1)
      push(
        'con',
        coniferCrownGeo,
        coniferMat,
        coniferTones[idx % coniferTones.length],
        x,
        y,
        z,
        spread,
        h * (columnar ? 1.06 : 0.98),
        spread,
        a,
        v,
      )
    } else if (type === 2) {
      // Spring Blooming Cherry / Peach Blossom Tree (video 00:22, 00:52, 01:01, 01:44)
      push('ntrk', trunkGeo, naturalTrunkMat, '#e8dcd8', x, y, z, h * 0.88, h * 0.86, h * 0.88, a, 1)
      push(
        'bls',
        blossomCrownGeo,
        blossomMat,
        blossomTones[idx % blossomTones.length],
        x,
        y - h * 0.04,
        z,
        h * 0.94,
        h * 0.92,
        h * 0.94,
        a,
        1.04,
      )
    } else if (type === 1) {
      // Weeping Willow with whitewashed avenue trunk when near roads, natural bark in lawns (video 00:37, 01:26)
      const nearAvenue = Math.abs(x) < 22 || Math.abs(n - 270) < 18
      push(
        nearAvenue ? 'wtrk' : 'ntrk',
        trunkGeo,
        nearAvenue ? whitewashedTrunkMat : naturalTrunkMat,
        '#ffffff',
        x,
        y,
        z,
        h * 0.95,
        h * 0.94,
        h * 0.95,
        a,
        1,
      )
      push(
        'wil',
        willowCrownGeo,
        willowMat,
        willowTones[idx % willowTones.length],
        x,
        y,
        z,
        h * 0.98,
        h * 1.0,
        h * 0.98,
        a,
        v,
      )
    } else {
      // Avenue Broadleaf Tree with authentic whitewashed trunk & red ring (video 01:18, 01:39, 01:52)
      push('wtrk', trunkGeo, whitewashedTrunkMat, '#ffffff', x, y, z, h * 0.94, h * 0.95, h * 0.94, a, 1)
      push(
        'brd',
        broadleafCrownGeo,
        broadleafMat,
        broadleafTones[idx % broadleafTones.length],
        x,
        y,
        z,
        h * 0.92,
        h * 0.98,
        h * 0.92,
        a,
        v,
      )
    }
  }

  // Retain the same planted locations and tints at distance. Replace layered
  // leaf cards and forked trunks together, once per spatial bin.
  const distant = {
    trunk: new T.CylinderGeometry(0.015, 0.036, 0.7, 3, 1, true).translate(0, 0.35, 0),
    tree: canopyProxy(1.17, 0.92, 0.72),
    willow: canopyProxy(1.12, 1.06, 0.61),
    conifer: new T.ConeGeometry(0.34, 0.84, 7).translate(0, 0.64, 0),
    bush: canopyProxy(1.02, 0.83, 0.33),
  }
  const simpleLeaves = new T.MeshLambertMaterial({
    map: broadleafMat.map,
    alphaTest: 0.205,
    side: T.DoubleSide,
    emissive: 0x263021,
  })
  const simpleConifer = new T.MeshLambertMaterial({ color: 0xe7eee9 })
  const simpleBark = new T.MeshLambertMaterial({ color: 0x726152 })
  // Rebatch by species rather than issuing one call for each map cell.
  // A small hysteresis band keeps individual crowns stable at the boundary.
  const updates: ((eye: T.Vector3, range: number) => void)[] = []
  for (const { trs, geo, mat, colors } of bins.values()) {
    const coarse =
      geo === trunkGeo
        ? distant.trunk
        : geo === shrubGeo
          ? distant.bush
          : geo === coniferCrownGeo
            ? distant.conifer
            : geo === willowCrownGeo
              ? distant.willow
              : distant.tree
    const flat = geo === trunkGeo ? simpleBark : geo === coniferCrownGeo ? simpleConifer : simpleLeaves
    const near = new T.InstancedMesh(geo, mat, trs.length)
    const far = new T.InstancedMesh(coarse, flat, trs.length)
    const state = new Int8Array(trs.length).fill(-1)
    result.add(near, far)
    for (const m of [near, far]) {
      m.frustumCulled = false
      m.castShadow = m === near
      m.receiveShadow = m === near && (geo === trunkGeo || geo === shrubGeo)
      m.instanceMatrix.setUsage(T.DynamicDrawUsage)
      m.setColorAt(0, colors[0])
      m.instanceColor!.setUsage(T.DynamicDrawUsage)
    }
    const points = trs.map((t) => new T.Vector3().setFromMatrixPosition(t))
    updates.push((eye, range) => {
      let changed = false
      for (let i = 0; i < trs.length; i++) {
        const dist = points[i].distanceToSquared(eye)
        const r = range + (state[i] === 1 ? 6 : -4)
        // Retain distant silhouettes on flyovers. Omit tiny crowns beyond the ground fog.
        const limit = range < 40 ? 325 : 480
        const invisible = range < 100 && eye.y < 88 && dist > (limit + (state[i] === 2 ? 18 : 0)) ** 2
        const level = dist < r * r ? 1 : invisible || geo === cypress || (geo === shrubGeo && dist > range * range * 6) ? 0 : 2
        if (level !== state[i]) {
          changed = true
          state[i] = level
        }
      }
      if (!changed) return
      near.count = far.count = 0
      for (let i = 0; i < trs.length; i++) {
        if (!state[i]) continue
        const m = state[i] === 1 ? near : far
        m.setMatrixAt(m.count, trs[i])
        m.setColorAt(m.count, colors[i])
        m.count++
      }
      for (const m of [near, far]) {
        m.visible = m.count > 0
        m.instanceMatrix.needsUpdate = true
        m.instanceColor!.needsUpdate = true
      }
    })
  }
  const previous = new T.Vector3(1e5, 0, 0)
  let lastMode = ''
  result.userData.detail = (eye: T.Vector3, mode: string) => {
    if (previous.distanceToSquared(eye) < 9 && lastMode === mode) return
    const range = mode === 'photo' ? 132 : mode === 'fast' ? 30 : 47
    previous.copy(eye)
    lastMode = mode
    grassDetail(eye, mode === 'photo' ? 48 : mode === 'fast' ? 6 : 20)
    for (const update of updates) update(eye, range)
  }
  return result
}

export function cloudBank() {
  // Soft procedural sunlit cumulus/cirrus cloud puffs around the horizon
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(64, 62, 6, 64, 66, 60)
  g.addColorStop(0, 'rgba(255,255,255,0.68)')
  g.addColorStop(0.45, 'rgba(250,253,255,0.36)')
  g.addColorStop(0.78, 'rgba(236,245,255,0.10)')
  g.addColorStop(1, 'rgba(230,242,255,0.0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace

  const geo = new T.PlaneGeometry(1, 1)
  const material = new T.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    fog: false,
    opacity: 0.72,
    side: T.DoubleSide,
  })
  const count = 22 * 4
  const batch = new T.InstancedMesh(geo, material, count)
  const obj = new T.Object3D()
  let idx = 0
  for (let i = 0; i < 22; i++) {
    const a = (2 * Math.PI * i) / 22
    for (let j = 0; j < 4; j++) {
      const q = a + (j - 1.5) * 0.042
      const dist = 680 + (j % 2) * 55
      obj.position.set(Math.sin(q) * dist, 145 + 52 * Math.sin(3 * a + 0.6) + j * 8, Math.cos(q) * dist)
      obj.lookAt(0, 95, 0)
      obj.scale.set(135 + j * 28, 42 + (2 - Math.abs(j - 1.5)) * 18, 1)
      obj.updateMatrix()
      batch.setMatrixAt(idx++, obj.matrix)
    }
  }
  batch.renderOrder = -5
  return batch
}
