import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { Navigator, tick, type Place, type Atlas, type Clip } from './physics'
import { garden, cloudBank } from './garden'
import {
  MaterialLibrary,
  loadSurfaces,
  groundPreview,
  makeCityDistrictMaterial,
  cityNightUniform,
  type SurfaceMaps,
  type NightRole,
} from './materials'
import { ViewRanges } from './ranges'
import { Pose, farBuilding, updateDetail, type Detail, type Quality } from './performance'
import { aimShow, Festival, ports } from './festival'
import { Flight } from './flight'

export const clips: Clip[] = ['Idle', 'Walk', 'Run', 'Jump', 'Fly_Idle', 'Fly_Move']
export const day = [
  {
    label: '日景',
    sky: '#3e8ee8',
    horizon: '#d8eaf8',
    fog: '#cfe3f2',
    fill: '#e9f4ff',
    ground: '#c7b8a3',
    sun: '#fff1d8',
    i: 0.82,
    j: 3.18,
    exposure: 0.98,
    env: 0.4,
    turbidity: 2.0,
    rayleigh: 1.45,
    mie: 0.0038,
    mieG: 0.82,
    bloom: 0.055,
    bloomThreshold: 1.14,
    vec: [52, 42, 18],
  },
  {
    label: '黄昏',
    sky: '#5d5fa8',
    horizon: '#f7b277',
    fog: '#eab58c',
    fill: '#d8c8ff',
    ground: '#b9836a',
    sun: '#ff9d47',
    i: 0.68,
    j: 2.85,
    exposure: 1.02,
    env: 0.82,
    turbidity: 7.2,
    rayleigh: 2.65,
    mie: 0.012,
    mieG: 0.86,
    bloom: 0.28,
    bloomThreshold: 0.78,
    vec: [-62, 12, -14],
  },
  {
    label: '夜景',
    sky: '#071228',
    horizon: '#1f3258',
    fog: '#14223e',
    fill: '#7ea2e8',
    ground: '#3a4a66',
    sun: '#a8cbff',
    i: 0.42,
    j: 0.58,
    exposure: 0.98,
    env: 0.45,
    turbidity: 1.8,
    rayleigh: 0.45,
    mie: 0.002,
    mieG: 0.75,
    bloom: 0.48,
    bloomThreshold: 0.62,
    vec: [22, 38, 28],
  },
]

const boundsOf = (p: Place) => {
  const b = new T.Box2()
  if (p.unlocated) return b
  if (p.parts)
    p.parts.forEach((wing) => wing.outline.forEach(([x, y]) => b.expandByPoint(new T.Vector2(x, y))))
  else if (p.outline) p.outline.forEach(([x, y]) => b.expandByPoint(new T.Vector2(x, y)))
  else
    b.setFromCenterAndSize(
      new T.Vector2(p.anchor[0], p.anchor[1]),
      new T.Vector2(
        ...(p.id === 'G01' ? [31, 5] : p.id === 'L01' ? [17, 17] : p.id === 'L03' ? [75, 51] : [22, 22]),
      ),
    )
  return b
}

export type Panel = 'guide' | 'studio' | 'map' | 'place' | 'directory' | 'tour' | 'stamps' | 'show' | ''
export type Screen = {
  x: number
  n: number
  h: number
  angle: number
  anim: Clip
  fly: boolean
  near: string
  hover: string
  km: number
  nearShuttle?: boolean
  ridingShuttle?: boolean
}

export class Game {
  festival = new Festival()
  tour = new Flight()
  photoResult = (_ok: boolean) => {}
  nav: Navigator
  panel: Panel = ''
  time = 0
  studioAngle = 0
  studioDist = 2.96
  demo: Clip = 'Idle'
  active = ''
  focus = 'G01'
  overhead = false
  overheadMode: 'full' | 'south' = 'full'
  overheadYaw = 0.46
  overheadPitch = 0.72
  overheadDist = 860
  scene = new T.Group()
  mixer: T.AnimationMixer
  actions: Record<string, T.AnimationAction> = {}
  bounds: T.Box2[]
  named = new Map<string, T.Mesh[]>()
  private pickGroups: { box: T.Box3; meshes: T.Mesh[] }[] = []
  private candidates: T.Mesh[] = []
  private hits: T.Intersection[] = []
  private ranges = new ViewRanges()
  private pose = new Pose()
  private entries = new Map<string, { id: string; arrival: [number, number, number] }>()
  pickRay = new T.Raycaster()
  selected = ''
  pointer = new T.Vector2(3, 3)
  viewDirty = true
  since = 0
  leftover = 0
  public nearest = ''
  public nearShuttle = false
  public ridingShuttle = false
  public onToggleShuttle: () => void = () => {}
  onHUD: (next: Screen) => void = () => {}
  setPanel: (panel: Panel, id?: string) => void = () => {}
  windows: (T.MeshStandardMaterial | T.MeshLambertMaterial)[] = []
  roles = new Map<T.MeshStandardMaterial | T.MeshLambertMaterial, NightRole>()
  details: Detail[] = []
  private switchable: { mesh: T.Mesh; full: T.Material; low: T.Material }[] = []
  private preset: Quality = 'auto'
  get quality() {
    return this.preset
  }
  set quality(value: Quality) {
    this.preset = value
    for (const { mesh, full, low } of this.switchable) mesh.material = value === 'photo' ? full : low
  }
  private garden: ReturnType<typeof garden>
  private lastPick = new T.Matrix4()
  private lastProjection = new T.Matrix4()
  private lastPointer = new T.Vector2(3, 3)
  private readonly destinations = new Map<string, Place>()
  private previousHUD = ''
  temp = new T.Vector2()
  clouds = cloudBank()
  avatarMaterials = new Set<T.MeshStandardMaterial>()
  materials: MaterialLibrary

  constructor(
    public data: Atlas,
    campus: T.Group,
    collision: T.Group,
    public player: T.Group,
    animations: T.AnimationClip[],
    surfaces: SurfaceMaps,
  ) {
    this.nav = new Navigator(collision,ports)
    this.materials = new MaterialLibrary(data, surfaces)
    this.bounds = data.places.map(boundsOf)
    this.garden = garden(data, surfaces, (x, z) => this.nav.floor(x, z))
    this.scene.add(campus, this.garden)
    for (const p of data.places) {
      this.destinations.set(p.id, p)
      const stops = p.parts ?? p.access ?? []
      for (const stop of stops) this.entries.set(stop.id, { id: p.id, arrival: stop.arrival })
      if (p.parts) this.entries.set(p.id, { id: p.id, arrival: p.parts[0].arrival })
      if (p.arrival && !p.unlocated && !p.parentAssetId)
        this.entries.set(p.id, { id: p.id, arrival: p.arrival })
    }
    this.mixer = new T.AnimationMixer(player)
    animations.forEach((clip) => (this.actions[clip.name] = this.mixer.clipAction(clip)))
    if (clips.some((name) => !this.actions[name])) throw Error('工小书的动作不完整')

    player.traverse((o) => {
      const m = o as T.Mesh
      if (!m.isMesh) return
      m.castShadow = true
      // Disable harsh self-shadow map acne on chibi face/eyes so Gong Xiaoshu always looks clean & handsome!
      m.receiveShadow = false
      m.frustumCulled = false
      const mat = m.material as T.MeshStandardMaterial
      mat.side = T.DoubleSide
      const isSpark = mat.name.endsWith('_emissive')
      mat.roughness = isSpark ? 0.15 : 0.48
      mat.metalness = 0.03
      mat.envMapIntensity = 0.92
      mat.emissive.copy(mat.color)
      mat.emissiveIntensity = isSpark ? 0.92 : 0.18
      if (!isSpark) {
        // Soft anime rim-light & subtle warm wrap boost so character silhouette pops cleanly day & night
        mat.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <dithering_fragment>',
            `float rim = 1.0 - max(0.0, dot(normalize(normal), normalize(vViewPosition)));
             gl_FragColor.rgb += diffuseColor.rgb * pow(rim, 2.6) * 0.22;
             #include <dithering_fragment>`,
          )
        }
        mat.customProgramCacheKey = () => 'gongxiaoshu-anime-v2'
      }
      this.avatarMaterials.add(mat)
    })

    campus.updateMatrixWorld(true)
    for (const root of campus.children) {
      const id = root.userData.placeId
      root.traverse((o) => {
        const m = o as T.Mesh
        if (!m.isMesh) return
        const mat = (m.material as T.MeshStandardMaterial).clone()
        m.material = mat
        this.ranges.register(m, root.name)
        if (root.name === 'District') {
          m.material = makeCityDistrictMaterial(mat.color)
          return
        }
        // Outer mapped OSM city buildings inside Backdrop also get procedural day/night city windows!
        if (root.name === 'Backdrop' && mat.name.endsWith('_stucco')) {
          m.material = makeCityDistrictMaterial(mat.color)
          return
        }
        const { role } = this.materials.enhance(mat, root.name)
        if (role) {
          this.roles.set(mat, role)
          this.windows.push(mat)
        }
        this.ambient(mat)
        // Paved and lawn triangles are consistently wound upward. Backface
        // rejection here saves fragments looking up the stronger slope.
        mat.side = root.name === 'Lawn' ? T.FrontSide : T.DoubleSide
        m.receiveShadow = root.name !== 'Backdrop'
        m.castShadow = !['Lawn', 'Avenue', 'Backdrop', 'L03'].includes(root.name)
        if (root.name === 'Avenue' || root.name === 'L03') {
          mat.polygonOffset = true
          mat.polygonOffsetFactor = -1.4
          mat.polygonOffsetUnits = -1
        }
        // Shade walls and roads first. Early-Z then rejects the grass covered
        // by opaque pavement, followed by the distant hills and finally sky.
        if (root.name === 'Avenue') m.renderOrder = 1
        if (root.name === 'Lawn') m.renderOrder = 2
        if (root.name === 'Backdrop') m.renderOrder = 3
        if (root.name === 'Lawn' || root.name === 'Backdrop' || root.name === 'Avenue') {
          const low = groundPreview(mat)
          this.switchable.push({ mesh: m, full: mat, low })
          m.material = low
        }
        if (id) {
          if (!this.named.has(id)) this.named.set(id, [])
          m.userData.place = id
          this.named.get(id)!.push(m)
        }
      })
      const site = this.place(id)
      const near = this.named.get(id)
      if (near?.length)
        this.pickGroups.push({ box: new T.Box3().setFromObject(root).expandByScalar(0.02), meshes: near })
      if (
        site &&
        near?.length &&
        ((site.outline && site.outlineKind !== 'osm_land') || /^(G0[123]|R03|S0[12])$/.test(site.id))
      ) {
        const far = farBuilding(near, this.materials.windowNightEmissive)
        if (!far.length) continue
        const sphere = new T.Box3().setFromObject(root).getBoundingSphere(new T.Sphere())
        this.details.push({
          near: near.slice(),
          far,
          center: sphere.center,
          radius: sphere.radius,
          distant: false,
        })
        for (const m of far) {
          m.userData.place = id
          m.name = 'Far_' + id
          if (m.material.emissiveMap) {
            this.windows.push(m.material)
            this.roles.set(m.material, 'window')
          }
          this.scene.add(m)
          near.push(m)
        }
      }
    }
    this.scene.traverse((o) => {
      o.updateMatrix()
      o.matrixAutoUpdate = false
    })
    this.scene.updateMatrixWorld(true)
    if (!this.go('G01')) throw Error('南校门落点不可用')
  }

  setOverhead(mode: 'full' | 'south') {
    this.overhead = true
    this.overheadMode = mode
    if (mode === 'south') {
      this.overheadYaw = 0.39
      this.overheadPitch = 0.76
      this.overheadDist = 510
    } else {
      this.overheadYaw = 0.32
      this.overheadPitch = 0.83
      this.overheadDist = 1200
    }
    this.viewDirty = true
    this.updateHUD()
  }

  public syncPose() {
    this.leftover = 0
    this.pose.save(this.nav.position, this.nav.face)
  }

  go(id: string): boolean {
    this.ridingShuttle = false
    const entry = this.entries.get(id)
    if (entry) {
      const [x, n, yaw] = entry.arrival
      if (!this.nav.teleport({ id, spawn: [x, n], yaw })) return false
      this.syncPose()
      this.overhead = false
      this.focus = entry.id
      this.viewDirty = true
      this.updateHUD()
      return true
    }
    const direct = this.data.route.find((t) => t.id === id)
    if (direct && this.nav.teleport(direct)) {
      this.overhead = false
      this.focus = id
      this.viewDirty = true
      this.syncPose()
      this.updateHUD()
      return true
    }

    let site = this.place(id)
    if (!site) return false
    if (site.unlocated) {
      if (site.compareWith) return this.go(site.compareWith)
      return false
    }
    if (site.parentAssetId) {
      if (site.arrival) {
        const [x, n, yaw] = site.arrival
        if (this.nav.teleport({ id, spawn: [x, n], yaw })) {
          this.overhead = false
          this.viewDirty = true
          this.syncPose()
          this.updateHUD()
          return true
        }
      }
      const parentRoute = this.data.route.find((t) => t.id === site!.parentAssetId)
      if (parentRoute && this.nav.teleport(parentRoute)) {
        this.overhead = false
        this.focus = id
        this.viewDirty = true
        this.syncPose()
        this.updateHUD()
        return true
      }
      site = this.place(site.parentAssetId) || site
    } else if (site.outlineKind === 'overlap_candidate' && site.compareWith) {
      const hostRoute = this.data.route.find((t) => t.id === site!.compareWith)
      if (hostRoute && this.nav.teleport(hostRoute)) {
        this.overhead = false
        this.focus = id
        this.viewDirty = true
        this.syncPose()
        this.updateHUD()
        return true
      }
      site = this.place(site.compareWith) || site
    }

    // Smart radial walkable landing search around building/ground outline facing the target!
    const idx = this.data.places.findIndex((p) => p.id === site!.id)
    const box = idx >= 0 ? this.bounds[idx] : null
    const cx = box && !box.isEmpty() ? (box.min.x + box.max.x) * 0.5 : site.anchor[0]
    const cy = box && !box.isEmpty() ? (box.min.y + box.max.y) * 0.5 : site.anchor[1]
    const hw = box && !box.isEmpty() ? (box.max.x - box.min.x) * 0.5 : 8
    const hh = box && !box.isEmpty() ? (box.max.y - box.min.y) * 0.5 : 8
    const isLand = site.outlineKind === 'osm_land'

    // Prefer south-front, east, west, north approaches in concentric clearance rings
    const angles = [
      -Math.PI * 0.5,
      -Math.PI * 0.35,
      -Math.PI * 0.65,
      0,
      Math.PI,
      Math.PI * 0.5,
      -Math.PI * 0.2,
      -Math.PI * 0.8,
      Math.PI * 0.25,
      Math.PI * 0.75,
    ]
    const margins = isLand ? [4, -12, 12, 22] : [7, 12, 18, 26, 34]

    for (const margin of margins) {
      for (const ang of angles) {
        const rx = Math.max(4, hw + margin)
        const ry = Math.max(4, hh + margin)
        const sx = cx + Math.cos(ang) * rx
        const sy = cy + Math.sin(ang) * ry
        const yaw = Math.atan2(cx - sx, cy - sy)
        if (this.nav.teleport({ id, spawn: [sx, sy], yaw })) {
          this.overhead = false
          this.focus = id
          this.viewDirty = true
          this.syncPose()
          this.updateHUD()
          return true
        }
      }
    }
    return false
  }

  updateHUD() {
    const n = this.nav,
      { x, y, z } = n.position
    this.temp.set(x, -z)
    let best = 28
    this.nearest = ''
    this.bounds.forEach((b, i) => {
      const p = this.data.places[i]
      if (p.unlocated || p.outlineKind === 'overlap_candidate' || p.outlineKind === 'indoor' || b.isEmpty())
        return
      const dist = b.distanceToPoint(this.temp)
      if (dist < best && y < p.anchor[2] + 14) {
        best = dist
        this.nearest = p.id
      }
    })
    // The gallery projects beyond the F01 footprint, almost to the dorm facade.
    if (x >= 137.25 && x <= 148.9 && -z >= 788.7 && -z <= 830.5) this.nearest = 'F01'
    if (x >= 15 && x <= 33 && -z >= 466 && -z <= 473) this.nearest = 'H01'
    if (x >= -29 && x <= -7 && -z >= 466 && -z <= 473) this.nearest = 'H02'
    if (x >= 35.5 && x <= 56.5 && -z >= 466.8 && -z <= 492.5) this.nearest = 'B04'
    const pool = this.place('H16')
    if (pool?.arrival && Math.hypot(x - pool.anchor[0], z + pool.anchor[1]) < 15 && y < pool.anchor[2] + 2)
      this.nearest = 'H16'
    let closest = Infinity
    for (const route of this.data.route) {
      const p = this.place(route.id)!
      const d = (x - p.anchor[0]) ** 2 + (z + p.anchor[1]) ** 2
      if (d < closest) {
        closest = d
        this.focus = p.id
      }
    }
    const stamp = [
      x.toFixed(2),
      y.toFixed(2),
      z.toFixed(2),
      n.yaw.toFixed(3),
      n.anim,
      n.flying,
      this.nearest,
      this.selected,
      this.overhead,
      this.overheadMode,
      this.nearShuttle,
      this.ridingShuttle,
    ].join('/')
    if (stamp !== this.previousHUD) {
      this.previousHUD = stamp
      this.onHUD({
        x,
        n: -z,
        h: y,
        angle: n.yaw,
        anim: n.anim,
        fly: n.flying,
        near: this.nearest,
        hover: this.selected,
        km: Math.sqrt(closest),
        nearShuttle: this.nearShuttle,
        ridingShuttle: this.ridingShuttle,
      })
    }
  }

  pick(camera: T.Camera) {
    if (this.panel || this.pointer.x > 1) {
      this.highlight('')
      return
    }
    this.pickRay.setFromCamera(this.pointer, camera)
    this.candidates.length = this.hits.length = 0
    for (const group of this.pickGroups) {
      if (!this.pickRay.ray.intersectsBox(group.box)) continue
      for (const mesh of group.meshes) if (mesh.visible) this.candidates.push(mesh)
    }
    const hit = this.pickRay.intersectObjects(this.candidates, false, this.hits)[0]
    let id = hit?.object.userData.place || ''
    // The pool sign and doors belong to the host GLB mesh. Only interpret
    // hits on the actual 1F entrance area, not the whole west facade.
    const pool = this.place('H16')
    if (
      id === 'B04' &&
      hit &&
      pool?.arrival &&
      Math.abs(hit.point.x - pool.anchor[0]) < 4 &&
      Math.abs(-hit.point.z - pool.anchor[1]) < 2.8 &&
      Math.abs(hit.point.y - pool.anchor[2]) < 4.2
    )
      id = 'H16'
    this.highlight(id)
  }

  highlight(id: string) {
    if (this.selected === id) return
    for (const key of [this.selected, id]) {
      this.named.get(key)?.forEach((m) => {
        const mat = m.material as T.MeshStandardMaterial
        if (key === id) {
          mat.emissive.set('#236dba')
          mat.emissiveIntensity = 0.42
        } else this.ambient(mat)
      })
    }
    this.selected = id
  }

  ambient(mat: T.MeshStandardMaterial | T.MeshLambertMaterial) {
    const role = this.roles.get(mat) || ''
    if (role === 'window') {
      if (this.time === 0) {
        mat.emissive.set('#000000')
        mat.emissiveIntensity = 0
      } else if (this.time === 1) {
        mat.emissive.set('#ffd28a')
        mat.emissiveIntensity = 0.78
      } else {
        mat.emissive.set('#ffe4a6')
        mat.emissiveIntensity = 1.95
      }
    } else if (role === 'lamp') {
      mat.emissive.set(this.time === 0 ? '#fff6d8' : '#ffda78')
      mat.emissiveIntensity = this.time === 0 ? 0.16 : this.time === 1 ? 1.65 : 3.25
    } else if (role === 'emissive') {
      mat.emissive.copy(mat.color)
      mat.emissiveIntensity = this.time === 0 ? 0.45 : this.time === 1 ? 1.18 : 2.25
    } else {
      mat.emissive.set('#000000')
      mat.emissiveIntensity = 0
    }
  }

  place(id: string) {
    return this.destinations.get(id)
  }

  animate(name: Clip, dt: number) {
    const a = this.actions[name]
    if (this.active !== name) {
      const last = this.actions[this.active]
      if (last) last.fadeOut(0.16)
      const once = name === 'Jump' && this.panel !== 'studio'
      a.reset().setLoop(once ? T.LoopOnce : T.LoopRepeat, once ? 1 : Infinity)
      a.clampWhenFinished = once
      const playback =
        this.panel === 'studio' ? 1 : once ? 1.48 : name === 'Walk' ? 1.68 : name === 'Run' ? 2.05 : 1
      a.setEffectiveTimeScale(playback).fadeIn(0.16).play()
      this.active = name
    }
    this.mixer.update(dt)
  }

  step(camera: T.PerspectiveCamera, delta: number) {
    const dt = Math.min(delta, 0.102)
    const nav = this.nav,
      studio = this.panel === 'studio'
    if (!this.panel && !this.overhead && !this.ridingShuttle) {
      this.leftover += dt
      while (this.leftover >= tick) {
        this.pose.save(nav.position, nav.face)
        nav.step()
        this.leftover -= tick
      }
    }
    if (this.panel === 'show') {
      aimShow(camera,this.festival.time,this.festival.still)
    } else if (this.panel === 'tour') {
      this.tour.update(camera, delta)
    } else if (studio) {
      camera.position.set(0, 0.89, this.studioDist)
      camera.lookAt(0, 0.75, 0)
      this.player.position.set(0, 0.012, 0)
      this.player.rotation.y = Math.PI + this.studioAngle
      this.animate(this.demo, dt)
    } else {
      this.player.rotation.y = this.pose.sample(
        nav.position,
        nav.face,
        this.leftover / tick,
        this.player.position,
      )
      this.animate(nav.anim, dt)
      if (this.overhead) {
        const cx = this.overheadMode === 'south' ? -16 : 6
        const cy = this.overheadMode === 'south' ? 21 : 37
        const cz = this.overheadMode === 'south' ? -185 : -408
        const dist =
          this.overheadDist *
          (this.overheadMode === 'full' ? Math.min(1.48, Math.max(1, 0.76 / camera.aspect)) : 1)
        const hDist = Math.cos(this.overheadPitch) * dist
        camera.position.set(
          cx + Math.sin(this.overheadYaw) * hDist,
          cy + Math.sin(this.overheadPitch) * dist,
          cz + Math.cos(this.overheadYaw) * hDist,
        )
        camera.lookAt(cx, cy, cz)
      } else {
        const target = nav.camera(camera.position, dt, this.player.position)
        camera.lookAt(target)
        camera.rotateX(0.077)
      }
    }
    const opacity = studio || this.overhead ? 1 : T.MathUtils.smoothstep(nav.arm, 0.46, 1.11)
    this.avatarMaterials.forEach((m) => {
      if (m.transparent !== opacity < 1) {
        m.transparent = opacity < 1
        m.needsUpdate = true
      }
      m.opacity = opacity
    })
    this.player.visible = this.panel !== 'show' && opacity > 0.02 && this.panel !== 'tour'
    this.clouds.position.set(camera.position.x, 0, camera.position.z)
    this.since += dt
    if (this.since >= 0.12 || this.viewDirty) {
      this.since = 0
      const dirty = this.viewDirty
      this.viewDirty = false
      camera.updateMatrixWorld()
      const moved =
        dirty ||
        !this.lastPick.equals(camera.matrixWorld) ||
        !this.lastProjection.equals(camera.projectionMatrix)
      if (moved && !studio) {
        this.ranges.update(
          camera,
          this.overhead || this.panel === 'show' || this.panel === 'tour' || this.quality === 'photo' || camera.position.y > 93,
          dirty,
        )
        for (const detail of this.details)
          updateDetail(detail, camera, this.quality, this.overhead || this.panel === 'tour')
        this.garden.userData.detail(camera.position, this.quality)
      }
      if (moved || !this.lastPointer.equals(this.pointer)) {
        this.pick(camera)
        this.lastPick.copy(camera.matrixWorld)
        this.lastProjection.copy(camera.projectionMatrix)
        this.lastPointer.copy(this.pointer)
      }
      this.updateHUD()
    }
  }

  bind(canvas: HTMLCanvasElement, camera: T.Camera) {
    const nav = this.nav
    const fingers = new Map<number, { x: number; y: number }>()
    let dragged = false
    const pinch = () => {
      const [a, b] = fingers.values()
      return Math.hypot(a.x - b.x, a.y - b.y)
    }
    const zoom = (delta: number) => {
      if (this.panel === 'studio')
        this.studioDist = T.MathUtils.clamp(this.studioDist + delta * 0.0018, 1.4, 4.6)
      else if (this.overhead) {
        this.overheadDist = T.MathUtils.clamp(this.overheadDist + delta * 0.45, 220, 1500)
        this.viewDirty = true
      } else nav.distance = T.MathUtils.clamp(nav.distance + delta * 0.006, 1.7, 15)
    }
    const pointer = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect()
      this.pointer.set(
        (2 * (e.clientX - box.left)) / box.width - 1,
        1 - (2 * (e.clientY - box.top)) / box.height,
      )
    }
    const start = (e: PointerEvent) => {
      if (e.button !== 0 || fingers.size >= 2) return
      canvas.setPointerCapture(e.pointerId)
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      dragged = fingers.size > 1
      if (!dragged) pointer(e)
    }
    const move = (e: PointerEvent) => {
      const pos = fingers.get(e.pointerId)
      if (!pos) {
        if (!fingers.size && e.pointerType === 'mouse') pointer(e)
        return
      }
      const dx = e.clientX - pos.x, dy = e.clientY - pos.y
      if (!dragged && Math.abs(dx) + Math.abs(dy) < (e.pointerType === 'touch' ? 7 : 3)) return
      dragged = true
      this.pointer.x = 3
      const prior = fingers.size === 2 ? pinch() : 0
      pos.x = e.clientX
      pos.y = e.clientY
      if (fingers.size === 2) {
        zoom((prior - pinch()) * 4)
        return
      }
      if (this.panel === 'studio') this.studioAngle += dx * 0.012
      else if (this.overhead && !this.panel) {
        this.overheadYaw -= dx * 0.0045
        this.overheadPitch = T.MathUtils.clamp(this.overheadPitch + dy * 0.0038, 0.28, 1.38)
        this.viewDirty = true
      } else if (!this.panel && !this.overhead) {
        nav.yaw += dx * 0.005
        nav.pitch = T.MathUtils.clamp(nav.pitch + dy * 0.004, -0.39, 1.26)
      }
    }
    const end = (e: PointerEvent) => {
      if (fingers.delete(e.pointerId) && !dragged && !this.panel) {
        pointer(e)
        this.pick(camera)
        if (this.selected) this.setPanel('place', this.selected)
      }
    }
    const cancel = (e: PointerEvent) => {
      if (!fingers.delete(e.pointerId)) return
      dragged = true
      this.pointer.x = 3
    }
    const leave = () => {
      this.pointer.x = 3
      this.highlight('')
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      zoom(e.deltaY)
    }
    const key = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing || e.target instanceof HTMLInputElement)
        return
      if (e.code === 'Escape') {
        if (this.panel) this.setPanel('')
        else if (this.overhead) {
          this.overhead = false
          this.viewDirty = true
        }
        return
      }
      if (this.panel === 'show' || this.panel === 'tour') return
      if (!this.panel && e.code === 'KeyT' && !e.repeat) {
        this.setPanel('tour')
        return
      }
      if (e.code === 'KeyL' && !e.repeat) {
        this.setPanel(this.panel === 'directory' ? '' : 'directory')
        return
      }
      if (e.code === 'KeyC' && !e.repeat) {
        this.setPanel(this.panel === 'stamps' ? '' : 'stamps')
        return
      }
      if (this.panel || this.overhead || e.repeat) return
      if (e.code === 'KeyR') {
        this.onToggleShuttle()
        return
      }
      if (e.code === 'KeyE' && this.nearest) {
        this.setPanel('place', this.nearest)
        return
      }
      if (e.code === 'KeyM') {
        this.setPanel('map')
        return
      }
      if (e.code === 'KeyH') {
        this.setPanel('guide')
        return
      }
      if (
        ['KeyA', 'KeyW', 'KeyS', 'KeyD', 'Space', 'KeyF', 'KeyQ', 'ShiftLeft', 'ShiftRight'].includes(
          e.code,
        )
      ) {
        e.preventDefault()
        if (this.ridingShuttle && ['KeyA', 'KeyW', 'KeyS', 'KeyD', 'Space', 'KeyF'].includes(e.code)) {
          this.onToggleShuttle()
        }
        nav.press(e.code)
      }
    }
    const up = (e: KeyboardEvent) => nav.release(e.code)
    const reset = () => {
      nav.clear()
      this.syncPose()
      fingers.clear()
      leave()
    }
    const events: [EventTarget, string, EventListener][] = [
      [canvas, 'pointerdown', start as EventListener],
      [canvas, 'pointermove', move as EventListener],
      [canvas, 'pointerup', end as EventListener],
      [canvas, 'pointerleave', leave],
      [canvas, 'pointercancel', cancel as EventListener],
      [canvas, 'lostpointercapture', cancel as EventListener],
      [canvas, 'wheel', wheel as EventListener],
      [window, 'keydown', key as EventListener],
      [window, 'keyup', up as EventListener],
      [window, 'blur', reset],
      [document, 'visibilitychange', reset],
    ]
    events.forEach(([el, n, cb]) => el.addEventListener(n, cb, { passive: false }))
    return () => events.forEach(([el, n, cb]) => el.removeEventListener(n, cb))
  }
}

const resources = (globalThis as typeof globalThis & { CAMPUS_ASSETS?: Record<string, string> })
  .CAMPUS_ASSETS
export const asset = (url: string) => resources?.[url] ?? url

export async function loadGame() {
  const manager = new T.LoadingManager().setURLModifier(asset)
  const draco = new DRACOLoader(manager).setDecoderPath('/draco/').setWorkerLimit(navigator.hardwareConcurrency <= 4 ? 1 : 2)
  const loader = new GLTFLoader(manager).setDRACOLoader(draco)
  try {
    const [campus, solids, player, atlas, surfaces] = await Promise.all([
      loader.loadAsync('/explore/models/campus.glb'),
      loader.loadAsync('/explore/models/campus_collision.glb'),
      loader.loadAsync('/explore/characters/ip_character.glb'),
      fetch(asset('/explore/data/route.json')).then((resp) => resp.json() as Promise<Atlas>),
      loadSurfaces(manager),
    ])
    return new Game(atlas, campus.scene, solids.scene, player.scene, player.animations, surfaces)
  } finally {
    draco.dispose()
  }
}
