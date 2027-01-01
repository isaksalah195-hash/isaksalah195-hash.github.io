import * as T from 'three'
import type { Game } from './game'

function makeRadialGlowTexture(inner: string, mid: string, outer: string): T.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 62)
  grad.addColorStop(0, inner)
  grad.addColorStop(0.38, mid)
  grad.addColorStop(1, outer)
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

function makePetalTexture(): T.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  g.clearRect(0, 0, 64, 64)
  g.fillStyle = '#ffd9e6'
  g.beginPath()
  g.ellipse(32, 32, 18, 11, -0.35, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#fff5f8'
  g.beginPath()
  g.ellipse(28, 29, 9, 5, -0.35, 0, Math.PI * 2)
  g.fill()
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

export interface CampusAtmosphereHandle {
  group: T.Group
  shuttlePos: T.Vector3
  shuttleYaw: () => number
  update: (timeSec: number, delta: number, dayIndex: number, studio: boolean) => void
  dispose: () => void
}

/**
 * GPU-accelerated urban + campus night lighting & living campus atmosphere:
 * - Zero per-frame CPU buffer uploads for petals & fireflies (100% GPU vertex shaders!)
 * - Instanced warm ground light pools under every campus streetlamp
 * - Outer Yangquan city arterial glow points & pulsing red rooftop aviation beacons
 * - S01 Stadium floodlight halos at night
 * - Gliding campus bird flock & rideable cruising campus shuttle bus
 */
export function buildCampusAtmosphere(game: Game): CampusAtmosphereHandle {
  const group = new T.Group()
  group.name = 'CampusAtmosphere'
  const disposables: { dispose: () => void }[] = []

  const warmGlowTex = makeRadialGlowTexture('rgba(255,224,148,0.82)', 'rgba(255,186,88,0.28)', 'rgba(255,160,60,0)')
  const cityGlowTex = makeRadialGlowTexture('rgba(255,212,126,0.95)', 'rgba(255,168,72,0.42)', 'rgba(255,140,40,0)')
  const redBeaconTex = makeRadialGlowTexture('rgba(255,82,66,1)', 'rgba(255,36,24,0.45)', 'rgba(255,16,12,0)')
  const floodTex = makeRadialGlowTexture('rgba(255,252,238,1)', 'rgba(218,236,255,0.52)', 'rgba(180,215,255,0)')
  const petalTex = makePetalTexture()
  disposables.push(warmGlowTex, cityGlowTex, redBeaconTex, floodTex, petalTex)

  // -------------------------------------------------------------------------
  // 1) Campus Streetlamp Warm Ground Light Pools (Instanced Plane Decals)
  // -------------------------------------------------------------------------
  const lampCount = game.data.lights.length
  const poolGeo = new T.PlaneGeometry(13.5, 13.5)
  poolGeo.rotateX(-Math.PI / 2)
  const poolMat = new T.MeshBasicMaterial({
    map: warmGlowTex,
    transparent: true,
    opacity: 0.52,
    blending: T.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  })
  const lampPools = new T.InstancedMesh(poolGeo, poolMat, Math.max(1, lampCount))
  const dummy = new T.Object3D()
  game.data.lights.forEach(([x, n, h], i) => {
    dummy.position.set(x, h + 0.14, -n)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.setScalar(1)
    dummy.updateMatrix()
    lampPools.setMatrixAt(i, dummy.matrix)
  })
  lampPools.count = lampCount
  lampPools.frustumCulled = false
  lampPools.renderOrder = 5
  group.add(lampPools)
  disposables.push(poolGeo, poolMat)

  // -------------------------------------------------------------------------
  // 2) S01 East Stadium 4 Floodlight Halos
  // -------------------------------------------------------------------------
  const floodPos: number[] = []
  const s01Cx = 152.5,
    s01Cy = 613.0,
    s01Az = -0.089
  const ca1 = Math.cos(s01Az),
    sa1 = Math.sin(s01Az)
  for (const fx of [-52, 52]) {
    for (const fy of [-64, 64]) {
      const wx = s01Cx + fx * ca1 - fy * sa1
      const wy = s01Cy + fx * sa1 + fy * ca1
      floodPos.push(wx, game.nav.floor(s01Cx, -s01Cy) + 21.8, -wy)
    }
  }
  const floodGeo = new T.BufferGeometry()
  floodGeo.setAttribute('position', new T.Float32BufferAttribute(floodPos, 3))
  const floodMat = new T.PointsMaterial({
    map: floodTex,
    size: 28,
    transparent: true,
    opacity: 0.92,
    blending: T.AdditiveBlending,
    depthWrite: false,
  })
  const stadiumHalos = new T.Points(floodGeo, floodMat)
  group.add(stadiumHalos)
  disposables.push(floodGeo, floodMat)

  // -------------------------------------------------------------------------
  // 3) Outer Yangquan City Night Arterial Lights & Tall-Tower Red Aviation Beacons
  // -------------------------------------------------------------------------
  const cityStreetPts: number[] = []
  const beaconPts: number[] = []
  const lots = (game.data.backdrop?.context?.lots ?? []) as number[][]
  for (let i = 0; i < lots.length; i++) {
    const lot = lots[i]
    const lx = lot[0]
    const ly = lot[1]
    const h = lot[5] ?? 12
    const topY = lot[6] ?? 20 + h
    const groundY = topY - h
    if (i % 2 === 0) cityStreetPts.push(lx, groundY + 4.5, -ly)
    if (h >= 38 && i % 3 === 0) beaconPts.push(lx, topY + 5.2, -ly)
  }
  const cityLightsGeo = new T.BufferGeometry()
  cityLightsGeo.setAttribute('position', new T.Float32BufferAttribute(cityStreetPts, 3))
  const cityLightsMat = new T.PointsMaterial({
    map: cityGlowTex,
    size: 32,
    transparent: true,
    opacity: 0.72,
    blending: T.AdditiveBlending,
    depthWrite: false,
  })
  const cityLights = new T.Points(cityLightsGeo, cityLightsMat)
  cityLights.frustumCulled = false
  group.add(cityLights)
  disposables.push(cityLightsGeo, cityLightsMat)

  const beaconGeo = new T.BufferGeometry()
  beaconGeo.setAttribute('position', new T.Float32BufferAttribute(beaconPts, 3))
  const beaconMat = new T.PointsMaterial({
    map: redBeaconTex,
    size: 16,
    transparent: true,
    opacity: 0.95,
    blending: T.AdditiveBlending,
    depthWrite: false,
  })
  const cityBeacons = new T.Points(beaconGeo, beaconMat)
  cityBeacons.frustumCulled = false
  group.add(cityBeacons)
  disposables.push(beaconGeo, beaconMat)

  // -------------------------------------------------------------------------
  // 4) 100% GPU Vertex-Shader Floating Cherry Blossom Petals (Zero CPU upload!)
  // -------------------------------------------------------------------------
  const petalCount = 260
  const petalOrigins = new Float32Array(petalCount * 3)
  const petalSeeds = new Float32Array(petalCount * 3)
  const petalCenters: [number, number, number][] = [
    [34, 275, 48],
    [-115, 316, 42],
    [-128, 682, 72],
    [141, 956, 52], // C-shaped CD10 sakura courtyard!
    [118, 825, 54],
  ]
  for (let i = 0; i < petalCount; i++) {
    const [cx, cy, rad] = petalCenters[i % petalCenters.length]
    const ang = (i * 2.39996) % (Math.PI * 2)
    const dist = Math.sqrt(((i * 37) % 100) / 100) * rad
    petalOrigins[i * 3] = cx + Math.cos(ang) * dist
    petalOrigins[i * 3 + 1] = game.nav.floor(petalOrigins[i * 3], -(cy + Math.sin(ang) * dist)) + 4.8
    petalOrigins[i * 3 + 2] = -(cy + Math.sin(ang) * dist)
    petalSeeds[i * 3] = (i * 0.73) % 6.28
    petalSeeds[i * 3 + 1] = 0.55 + ((i * 13) % 10) * 0.08
    petalSeeds[i * 3 + 2] = 0.8 + ((i * 29) % 10) * 0.14
  }
  const petalGeo = new T.BufferGeometry()
  petalGeo.setAttribute('position', new T.BufferAttribute(petalOrigins, 3))
  petalGeo.setAttribute('aSeed', new T.BufferAttribute(petalSeeds, 3))
  const petalUniforms = { uTime: { value: 0 }, uMap: { value: petalTex } }
  const petalMat = new T.ShaderMaterial({
    uniforms: petalUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime;
      void main() {
        float ph = aSeed.x;
        float spd = aSeed.y;
        float drift = aSeed.z;
        float cycle = mod(uTime * spd + ph * 3.0, 14.0);
        vec3 pos = position;
        pos.x += sin(uTime * 0.65 + ph) * 3.2 * drift + cycle * 0.35;
        pos.y += (9.0 - cycle);
        pos.z += cos(uTime * 0.52 + ph * 1.4) * 2.6 * drift;
        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = clamp(215.0 / max(1.0, -mvPosition.z), 2.0, 16.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      void main() {
        vec4 c = texture2D(uMap, gl_PointCoord);
        if (c.a < 0.08) discard;
        gl_FragColor = vec4(c.rgb, c.a * 0.88);
      }
    `,
  })
  const petals = new T.Points(petalGeo, petalMat)
  petals.frustumCulled = false
  group.add(petals)
  disposables.push(petalGeo, petalMat)

  // -------------------------------------------------------------------------
  // 5) 100% GPU Vertex-Shader Night Fireflies (Zero CPU upload!)
  // -------------------------------------------------------------------------
  const fireflyCount = 140
  const fireflyOrig = new Float32Array(fireflyCount * 3)
  const fireflyPhase = new Float32Array(fireflyCount)
  for (let i = 0; i < fireflyCount; i++) {
    const inPark = i < 90
    const cx = inPark ? -125 : 34
    const cy = inPark ? 678 : 276
    const rad = inPark ? 62 : 28
    const ang = i * 2.39996
    const r = Math.sqrt(((i * 53) % 100) / 100) * rad
    const wx = cx + Math.cos(ang) * r
    const wy = cy + Math.sin(ang) * r
    const gz = game.nav.floor(wx, -wy)
    fireflyOrig[i * 3] = wx
    fireflyOrig[i * 3 + 1] = gz + 1.2 + ((i * 17) % 10) * 0.32
    fireflyOrig[i * 3 + 2] = -wy
    fireflyPhase[i] = i * 1.73
  }
  const fireflyGeo = new T.BufferGeometry()
  fireflyGeo.setAttribute('position', new T.BufferAttribute(fireflyOrig, 3))
  fireflyGeo.setAttribute('aPhase', new T.BufferAttribute(fireflyPhase, 1))
  const fireflyUniforms = { uTime: { value: 0 }, uMap: { value: warmGlowTex } }
  const fireflyMat = new T.ShaderMaterial({
    uniforms: fireflyUniforms,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aPhase;
      uniform float uTime;
      varying float vPulse;
      void main() {
        vec3 pos = position;
        pos.x += sin(uTime * 0.75 + aPhase) * 1.85;
        pos.y += sin(uTime * 1.15 + aPhase * 1.3) * 0.75;
        pos.z += cos(uTime * 0.68 + aPhase * 0.9) * 1.85;
        vPulse = 0.42 + 0.58 * (0.5 + 0.5 * sin(uTime * 2.4 + aPhase));
        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = clamp(340.0 / max(1.0, -mvPosition.z), 2.5, 22.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying float vPulse;
      void main() {
        vec4 c = texture2D(uMap, gl_PointCoord);
        gl_FragColor = vec4(vec3(0.84, 1.0, 0.46) * c.rgb, c.a * vPulse);
      }
    `,
  })
  const fireflies = new T.Points(fireflyGeo, fireflyMat)
  fireflies.frustumCulled = false
  group.add(fireflies)
  disposables.push(fireflyGeo, fireflyMat)

  // -------------------------------------------------------------------------
  // 6) Soaring Campus Bird Flock (Day & Dusk)
  // -------------------------------------------------------------------------
  const birdCount = 16
  const birdGeo = new T.BufferGeometry()
  birdGeo.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [0, 0, 0.45, -0.85, 0.16, -0.25, 0, 0, -0.35, 0, 0, 0.45, 0, 0, -0.35, 0.85, 0.16, -0.25],
      3,
    ),
  )
  birdGeo.computeVertexNormals()
  const birdMat = new T.MeshBasicMaterial({ color: '#2b3a4a', side: T.DoubleSide })
  const birds = new T.InstancedMesh(birdGeo, birdMat, birdCount)
  birds.frustumCulled = false
  group.add(birds)
  disposables.push(birdGeo, birdMat)

  // -------------------------------------------------------------------------
  // 7) Rideable Cruising Campus Shuttle Bus along South-Central Avenue
  // -------------------------------------------------------------------------
  const shuttle = new T.Group()
  const bodyMat = new T.MeshStandardMaterial({ color: '#f5f8fc', roughness: 0.28, metalness: 0.15 })
  const stripeMat = new T.MeshStandardMaterial({ color: '#1b64c8', roughness: 0.25, metalness: 0.2 })
  const glassMat = new T.MeshStandardMaterial({ color: '#1b2b3a', roughness: 0.12, metalness: 0.6 })
  const wheelMat = new T.MeshStandardMaterial({ color: '#22262c', roughness: 0.85 })
  const headMat = new T.MeshBasicMaterial({ color: '#fff4c8' })
  const tailMat = new T.MeshBasicMaterial({ color: '#ff3428' })
  const bodyG = new T.BoxGeometry(1.9, 0.92, 5.2)
  const stripeG = new T.BoxGeometry(1.94, 0.24, 5.16)
  const roofG = new T.BoxGeometry(1.86, 0.14, 5.1)
  const windG = new T.BoxGeometry(1.74, 0.95, 0.12)
  const postG = new T.BoxGeometry(0.08, 0.95, 0.08)
  const wheelG = new T.CylinderGeometry(0.34, 0.34, 0.24, 12)
  wheelG.rotateZ(Math.PI / 2)
  const lampG = new T.BoxGeometry(0.26, 0.18, 0.08)
  const beamGeo = new T.ConeGeometry(1.6, 8.5, 12, 1, true)
  beamGeo.rotateX(-Math.PI / 2)
  const beamMat = new T.MeshBasicMaterial({
    color: '#ffe7a8',
    transparent: true,
    opacity: 0.16,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
  })
  disposables.push(
    bodyMat, stripeMat, glassMat, wheelMat, headMat, tailMat, beamMat,
    bodyG, stripeG, roofG, windG, postG, wheelG, lampG, beamGeo,
  )

  const bMesh = new T.Mesh(bodyG, bodyMat)
  bMesh.position.y = 0.72
  shuttle.add(bMesh)
  const sMesh = new T.Mesh(stripeG, stripeMat)
  sMesh.position.y = 0.62
  shuttle.add(sMesh)
  const rMesh = new T.Mesh(roofG, bodyMat)
  rMesh.position.y = 2.16
  shuttle.add(rMesh)
  for (const wz of [-2.48, 2.48]) {
    const wMesh = new T.Mesh(windG, glassMat)
    wMesh.position.set(0, 1.62, wz)
    shuttle.add(wMesh)
  }
  for (const px of [-0.88, 0.88]) {
    for (const pz of [-2.4, -0.8, 0.8, 2.4]) {
      const pMesh = new T.Mesh(postG, bodyMat)
      pMesh.position.set(px, 1.62, pz)
      shuttle.add(pMesh)
    }
    for (const wz of [-1.65, 1.65]) {
      const wh = new T.Mesh(wheelG, wheelMat)
      wh.position.set(px, 0.34, wz)
      shuttle.add(wh)
    }
  }
  const headlightBeams: T.Mesh[] = []
  for (const hx of [-0.66, 0.66]) {
    const hl = new T.Mesh(lampG, headMat)
    hl.position.set(hx, 0.68, -2.62)
    shuttle.add(hl)
    const tl = new T.Mesh(lampG, tailMat)
    tl.position.set(hx, 0.68, 2.62)
    shuttle.add(tl)
    const beam = new T.Mesh(beamGeo, beamMat)
    beam.position.set(hx, 0.62, -6.9)
    shuttle.add(beam)
    headlightBeams.push(beam)
  }
  group.add(shuttle)

  let shuttlePhase = 0.15
  let currentShuttleYaw = -0.039
  const shuttlePos = new T.Vector3(0, 0, -75)

  const update = (timeSec: number, delta: number, dayIndex: number, studio: boolean) => {
    group.visible = !studio
    if (studio) return

    const isDusk = dayIndex === 1
    const isNight = dayIndex === 2
    const nightAmt = isNight ? 1 : isDusk ? 0.45 : 0

    lampPools.visible = nightAmt > 0.01
    poolMat.opacity = isNight ? 0.56 : 0.28
    stadiumHalos.visible = nightAmt > 0.01
    floodMat.opacity = isNight ? 0.94 : 0.48

    cityLights.visible = nightAmt > 0.01
    cityLightsMat.opacity = isNight ? 0.78 : 0.36
    cityBeacons.visible = nightAmt > 0.01
    const blink = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(timeSec * 2.4), 2)
    beaconMat.opacity = (isNight ? 0.98 : 0.55) * blink

    petals.visible = !isNight
    if (petals.visible) petalUniforms.uTime.value = timeSec

    fireflies.visible = isNight
    if (fireflies.visible) fireflyUniforms.uTime.value = timeSec

    birds.visible = !isNight
    if (birds.visible) {
      const flockAng = timeSec * 0.085
      const flockCx = Math.cos(flockAng) * 190
      const flockCz = -340 + Math.sin(flockAng) * 230
      for (let i = 0; i < birdCount; i++) {
        const offA = flockAng - i * 0.032
        const r = 18 + (i % 5) * 6.5
        const bx = flockCx + Math.cos(offA * 2.1 + i) * r
        const bz = flockCz + Math.sin(offA * 1.7 + i) * r
        const by = 68 + (i % 4) * 5.5 + Math.sin(timeSec * 1.8 + i) * 1.4
        dummy.position.set(bx, by, bz)
        dummy.rotation.set(0, -flockAng + Math.sin(timeSec + i) * 0.15, Math.sin(timeSec * 5.5 + i) * 0.25)
        dummy.scale.setScalar(1.35)
        dummy.updateMatrix()
        birds.setMatrixAt(i, dummy.matrix)
      }
      birds.instanceMatrix.needsUpdate = true
    }

    shuttlePhase = (shuttlePhase + delta * 0.020) % 1.0
    const goingNorth = shuttlePhase < 0.5
    const segT = goingNorth ? shuttlePhase * 2.0 : (shuttlePhase - 0.5) * 2.0
    const yNorth = goingNorth ? 36 + segT * 198 : 234 - segT * 198
    const centerX = yNorth * 0.039 - 3.3
    const laneX = centerX + (goingNorth ? 2.85 : -2.85)
    const groundY = game.nav.floor(laneX, -yNorth)
    currentShuttleYaw = goingNorth ? -0.039 : Math.PI - 0.039
    shuttlePos.set(laneX, groundY + 0.03, -yNorth)
    shuttle.position.copy(shuttlePos)
    shuttle.rotation.set(0, currentShuttleYaw, 0)
    for (const beam of headlightBeams) beam.visible = nightAmt > 0.01
  }

  const dispose = () => {
    for (const d of disposables) d.dispose()
  }

  return { group, shuttlePos, shuttleYaw: () => currentShuttleYaw, update, dispose }
}
