import * as T from 'three'
import type { Game } from './game'

export interface CampusStamp {
  id: string
  placeId: string
  title: string
  subtitle: string
  x: number
  north: number
  zLift?: number
  story: string
}

export const CAMPUS_STAMPS: CampusStamp[] = [
  {
    id: 'ST01',
    placeId: 'G01',
    title: '1984 初心印章',
    subtitle: '南校门入口广场',
    x: 4.35,
    north: -10.5,
    story: '始建于 1984 年阳泉煤炭专科班，花岗岩主校门见证学校迈向应用型本科高校的每一步。',
  },
  {
    id: 'ST02',
    placeId: 'B01',
    title: '知行合一印章',
    subtitle: '行知楼三旗台广场',
    x: 65.7,
    north: 97.5,
    story: '折形枣红立面与东翼红色多边形报告厅相映，门前三座旗杆迎风矗立。',
  },
  {
    id: 'ST03',
    placeId: 'B02',
    title: '勤学笃行印章',
    subtitle: '勤学楼南门大台阶',
    x: 94.4,
    north: 151.5,
    story: '两侧七层翼楼拱卫中央十层主塔与半圆柱蓝玻顶冠，是南门主轴醒目的教学天际线。',
  },
  {
    id: 'ST04',
    placeId: 'L01',
    title: '薪火相传印章',
    subtitle: '能源之火中心环岛',
    x: 0.0,
    north: 253.5,
    story: '高光中国红镂空火焰环绕金色内芯，象征太行精神与能源工程学科的薪火传承。',
  },
  {
    id: 'ST05',
    placeId: 'L03',
    title: '博学求真印章',
    subtitle: '图书馆南广场台阶前',
    x: -106.0,
    north: 325.0,
    story: '米白洞石巨型门框与屋顶采光中庭天窗下，馆藏逾百万册纸质图书陪伴学子四季苦读。',
  },
  {
    id: 'ST06',
    placeId: 'B06',
    title: '明辨善思印章',
    subtitle: '思辨楼南侧阳光广场',
    x: 80.0,
    north: 336.0,
    story: '流畅圆端弧形转角与暖金横带窗框相间，南侧开敞石材广场是课间交流的好去处。',
  },
  {
    id: 'ST07',
    placeId: 'B04',
    title: '活力飞扬印章',
    subtitle: '体育馆主阶梯前广场',
    x: 21.5,
    north: 518.5,
    story: '天蓝色大跨弧形金属拱顶下设综合球馆与一层游泳馆，展现青春昂扬的运动活力。',
  },
  {
    id: 'ST08',
    placeId: 'S01',
    title: '绿茵逐梦印章',
    subtitle: '东操场西侧看台步道',
    x: 92.5,
    north: 613.0,
    story: '五锥白色张拉膜主席台与四百米红跑道环抱双色条纹绿茵场，夜晚四座高杆灯璀璨夺目。',
  },
  {
    id: 'ST09',
    placeId: 'L02',
    title: '抱芝不曲印章',
    subtitle: '地质文化园山顶平台',
    x: -128.0,
    north: 676.0,
    story: '拾级穿过“抱芝不曲”木牌坊，在六角凉亭、岩层景墙与蓝白伞形水塔间俯瞰全园春色。',
  },
  {
    id: 'ST10',
    placeId: 'R04',
    title: '创客先锋印章',
    subtitle: '大学生双创中心前坪',
    x: -65.0,
    north: 745.0,
    story: '红坡顶配橙蓝立面色块与山墙立体校名字样，汇聚全校创新创业实践与学科竞赛团队。',
  },
  {
    id: 'ST11',
    placeId: 'F01',
    title: '四楼烟火印章',
    subtitle: '学聚苑四楼扶梯观景台',
    x: 145.8,
    north: 828.0,
    story: '从蓝色拱棚下走上扶梯，在四楼左转沿连廊走向餐厅。',
  },
  {
    id: 'ST12',
    placeId: 'CD10',
    title: 'C院同窗印章',
    subtitle: '崇德10号C字型樱花庭院',
    x: 141.0,
    north: 956.0,
    story: '左翼 10A 与右翼 10B 连通围合成朝南开口的 C 字型公寓院落，庭院春樱见证同窗情谊。',
  },
]

const STORAGE_KEY = 'sxit_explore_stamps_v1'

export function loadSavedStamps(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return new Set()
    const arr = JSON.parse(raw)
    if (Array.isArray(arr)) return new Set(arr.filter((x) => typeof x === 'string'))
  } catch {
    // ignore storage errors in restricted webviews
  }
  return new Set()
}

export function saveStamps(set: Set<string>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...set]))
  } catch {
    // ignore
  }
}

export function playStampChime(totalCollected: number) {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const notes = totalCollected >= CAMPUS_STAMPS.length ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 739.99, 880]
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.value = freq
      const t0 = ctx.currentTime + idx * 0.075
      gain.gain.setValueAtTime(0.001, t0)
      gain.gain.exponentialRampToValueAtTime(0.08, t0 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.34)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t0)
      osc.stop(t0 + 0.36)
    })
    setTimeout(() => ctx.close().catch(() => {}), 900)
  } catch {
    // Audio blocked or unsupported
  }
}

export interface StampQuestHandle {
  group: T.Group
  syncCollected: (collected: Set<string>, guideActive: boolean) => void
  update: (timeSec: number, delta: number, studio: boolean, onCollect: (stamp: CampusStamp) => void) => void
  dispose: () => void
}

export function buildStampQuest(game: Game, initialCollected: Set<string>): StampQuestHandle {
  const group = new T.Group()
  group.name = 'StampQuest'
  const disposables: { dispose: () => void }[] = []

  // Compute exact floor elevation for each of the 12 stamps (including 4F escalator terrace!)
  const anchors = CAMPUS_STAMPS.map((s) => {
    const fy = game.nav.floor(s.x, -s.north)
    const y = (fy > -30 ? fy : 15) + (s.zLift ?? 0)
    return new T.Vector3(s.x, y, -s.north)
  })

  // 1) Spinning 3D Golden-Azure 1984 Energy Badges (InstancedMesh)
  const medalGeo = new T.CylinderGeometry(0.62, 0.62, 0.14, 8)
  medalGeo.rotateX(Math.PI / 2)
  const medalMat = new T.MeshStandardMaterial({
    color: '#ffc845',
    emissive: new T.Color('#ff9d1c'),
    emissiveIntensity: 0.72,
    roughness: 0.22,
    metalness: 0.85,
  })
  const coreGeo = new T.CylinderGeometry(0.38, 0.38, 0.18, 6)
  coreGeo.rotateX(Math.PI / 2)
  const coreMat = new T.MeshStandardMaterial({
    color: '#288dff',
    emissive: new T.Color('#1975ff'),
    emissiveIntensity: 0.95,
    roughness: 0.18,
    metalness: 0.4,
  })
  const ringGeo = new T.RingGeometry(0.82, 1.08, 28)
  ringGeo.rotateX(-Math.PI / 2)
  const ringMat = new T.MeshBasicMaterial({
    color: '#ffd66b',
    transparent: true,
    opacity: 0.68,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
  })

  const count = CAMPUS_STAMPS.length
  const medals = new T.InstancedMesh(medalGeo, medalMat, count)
  const cores = new T.InstancedMesh(coreGeo, coreMat, count)
  const rings = new T.InstancedMesh(ringGeo, ringMat, count)
  medals.frustumCulled = cores.frustumCulled = rings.frustumCulled = false
  group.add(medals, cores, rings)
  disposables.push(medalGeo, medalMat, coreGeo, coreMat, ringGeo, ringMat)

  // 2) 3D Golden Wayfinder Compass Arrow around Gong Xiaoshu's feet when Radar Guide is active!
  const compassGroup = new T.Group()
  const arrowShape = new T.BufferGeometry()
  arrowShape.setAttribute(
    'position',
    new T.Float32BufferAttribute([0, 0.08, -1.35, -0.32, 0.08, -0.82, 0.32, 0.08, -0.82], 3),
  )
  arrowShape.computeVertexNormals()
  const compassRingGeo = new T.RingGeometry(0.68, 0.76, 32)
  compassRingGeo.rotateX(-Math.PI / 2)
  const compassMat = new T.MeshBasicMaterial({
    color: '#ffcf4d',
    transparent: true,
    opacity: 0.85,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
  })
  compassGroup.add(new T.Mesh(arrowShape, compassMat), new T.Mesh(compassRingGeo, compassMat))
  compassGroup.visible = false
  group.add(compassGroup)
  disposables.push(arrowShape, compassRingGeo, compassMat)

  // 3) Burst celebration particles on pickup & double-jump wind shockwave ring!
  const burstCount = 28
  const burstGeo = new T.BufferGeometry()
  const burstPos = new Float32Array(burstCount * 3)
  const burstVel = new Float32Array(burstCount * 3)
  burstGeo.setAttribute('position', new T.BufferAttribute(burstPos, 3))
  const burstMat = new T.PointsMaterial({
    color: '#ffe074',
    size: 0.36,
    transparent: true,
    opacity: 0,
    blending: T.AdditiveBlending,
    depthWrite: false,
  })
  const burstPts = new T.Points(burstGeo, burstMat)
  burstPts.visible = false
  burstPts.frustumCulled = false
  group.add(burstPts)
  disposables.push(burstGeo, burstMat)

  const jumpRingGeo = new T.RingGeometry(0.28, 0.48, 28)
  jumpRingGeo.rotateX(-Math.PI / 2)
  const jumpRingMat = new T.MeshBasicMaterial({
    color: '#66c8ff',
    transparent: true,
    opacity: 0,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const jumpRing = new T.Mesh(jumpRingGeo, jumpRingMat)
  jumpRing.visible = false
  group.add(jumpRing)
  disposables.push(jumpRingGeo, jumpRingMat)

  // 4) Dual Wing-Tip Aerodynamic Sprint / Flight Streamer Ribbons!
  const trailLen = 14
  const makeRibbon = (col: string) => {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(trailLen * 2 * 3), 3))
    const idx: number[] = []
    for (let i = 0; i < trailLen - 1; i++) {
      const a = i * 2,
        b = a + 1,
        c = a + 2,
        d = a + 3
      idx.push(a, b, c, b, d, c)
    }
    g.setIndex(idx)
    const m = new T.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.46,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
    })
    const mesh = new T.Mesh(g, m)
    mesh.frustumCulled = false
    mesh.visible = false
    group.add(mesh)
    disposables.push(g, m)
    return { mesh, geo: g, mat: m, history: [] as T.Vector3[] }
  }
  const leftRibbon = makeRibbon('#59c4ff')
  const rightRibbon = makeRibbon('#59c4ff')

  let collected = new Set(initialCollected)
  let guideOn = false
  let burstTimer = 0
  let jumpTimer = 0
  const dummy = new T.Object3D()

  const applySprintReward = () => {
    // Unlock gentle agility speed bonus as player collects stamps (1.0 when 0 stamps so automated tests stay exact!)
    game.nav.sprintBoost = collected.size === 0 ? 1.0 : 1.0 + Math.min(12, collected.size) * 0.014
    const goldMode = collected.size >= 6
    leftRibbon.mat.color.set(goldMode ? '#ffd25a' : '#59c4ff')
    rightRibbon.mat.color.set(goldMode ? '#ffd25a' : '#59c4ff')
  }
  applySprintReward()

  const syncCollected = (next: Set<string>, guideActive: boolean) => {
    collected = new Set(next)
    guideOn = guideActive
    applySprintReward()
  }

  const triggerBurst = (origin: T.Vector3) => {
    burstTimer = 0.85
    burstPts.visible = true
    for (let i = 0; i < burstCount; i++) {
      const a = (i / burstCount) * Math.PI * 2
      const elev = 0.4 + ((i * 17) % 10) * 0.14
      const spd = 2.6 + ((i * 13) % 7) * 0.55
      burstPos[i * 3] = origin.x
      burstPos[i * 3 + 1] = origin.y + 1.15
      burstPos[i * 3 + 2] = origin.z
      burstVel[i * 3] = Math.cos(a) * spd
      burstVel[i * 3 + 1] = elev * 3.8
      burstVel[i * 3 + 2] = Math.sin(a) * spd
    }
    ;(burstGeo.getAttribute('position') as T.BufferAttribute).needsUpdate = true
  }

  const update = (timeSec: number, delta: number, studio: boolean, onCollect: (stamp: CampusStamp) => void) => {
    group.visible = !studio
    if (studio) return

    const p = game.player.position
    let nearestDistSq = Infinity
    let nearestTarget: T.Vector3 | null = null

    // 1) Spin uncollected 3D badges & check player pickup proximity
    for (let i = 0; i < count; i++) {
      const st = CAMPUS_STAMPS[i]
      const anc = anchors[i]
      if (collected.has(st.id)) {
        dummy.position.set(0, -999, 0)
        dummy.scale.setScalar(0.001)
        dummy.updateMatrix()
        medals.setMatrixAt(i, dummy.matrix)
        cores.setMatrixAt(i, dummy.matrix)
        rings.setMatrixAt(i, dummy.matrix)
        continue
      }

      const dx = anc.x - p.x
      const dy = anc.y + 1.05 - (p.y + 0.75)
      const dz = anc.z - p.z
      const dSq = dx * dx + dy * dy + dz * dz
      if (dSq < 3.4 * 3.4 && !game.overhead && !game.panel) {
        collected.add(st.id)
        applySprintReward()
        triggerBurst(anc)
        onCollect(st)
      } else if (dSq < nearestDistSq) {
        nearestDistSq = dSq
        nearestTarget = anc
      }

      const bob = Math.sin(timeSec * 2.4 + i * 0.9) * 0.22
      dummy.position.set(anc.x, anc.y + 1.25 + bob, anc.z)
      dummy.rotation.set(0, timeSec * 1.65 + i * 0.5, 0)
      dummy.scale.setScalar(1)
      dummy.updateMatrix()
      medals.setMatrixAt(i, dummy.matrix)
      cores.setMatrixAt(i, dummy.matrix)

      dummy.position.set(anc.x, anc.y + 0.08, anc.z)
      dummy.rotation.set(0, 0, 0)
      const pulse = 0.88 + 0.18 * Math.sin(timeSec * 3.1 + i)
      dummy.scale.setScalar(pulse)
      dummy.updateMatrix()
      rings.setMatrixAt(i, dummy.matrix)
    }
    medals.instanceMatrix.needsUpdate = true
    cores.instanceMatrix.needsUpdate = true
    rings.instanceMatrix.needsUpdate = true

    // 2) Update Golden Wayfinder Compass Arrow
    if (guideOn && nearestTarget && !game.overhead) {
      compassGroup.visible = true
      compassGroup.position.set(p.x, p.y + 0.04, p.z)
      const yawTo = Math.atan2(nearestTarget.x - p.x, nearestTarget.z - p.z)
      compassGroup.rotation.set(0, yawTo + Math.PI, 0)
      compassMat.opacity = 0.58 + 0.28 * Math.sin(timeSec * 4.0)
    } else {
      compassGroup.visible = false
    }

    // 3) Pickup particle burst update
    if (burstTimer > 0) {
      burstTimer = Math.max(0, burstTimer - delta)
      const attr = burstGeo.getAttribute('position') as T.BufferAttribute
      for (let i = 0; i < burstCount; i++) {
        burstPos[i * 3] += burstVel[i * 3] * delta
        burstPos[i * 3 + 1] += burstVel[i * 3 + 1] * delta
        burstPos[i * 3 + 2] += burstVel[i * 3 + 2] * delta
        burstVel[i * 3 + 1] -= 9.5 * delta
      }
      attr.needsUpdate = true
      burstMat.opacity = burstTimer / 0.85
      if (burstTimer <= 0) burstPts.visible = false
    }

    // 4) Jump / Double-Jump Wind Shockwave Ring
    if (game.nav.justJumped !== 'none') {
      const isDouble = game.nav.justJumped === 'double'
      game.nav.justJumped = 'none'
      jumpTimer = isDouble ? 0.48 : 0.30
      jumpRing.visible = true
      jumpRing.position.set(p.x, p.y + 0.12, p.z)
      jumpRingMat.color.set(isDouble ? (collected.size >= 6 ? '#ffd45e' : '#40d6ff') : '#b8e6ff')
    }
    if (jumpTimer > 0) {
      jumpTimer = Math.max(0, jumpTimer - delta)
      const prog = 1.0 - jumpTimer / 0.48
      jumpRing.scale.setScalar(0.7 + prog * 3.4)
      jumpRingMat.opacity = (1.0 - prog) * 0.75
      if (jumpTimer <= 0) jumpRing.visible = false
    }

    // 5) Wing-Tip Sprint / Flight Aerodynamic Streamer Ribbons
    const sprinting = !game.overhead && (game.nav.anim === 'Run' || game.nav.anim === 'Fly_Move')
    const face = game.player.rotation.y
    const cosF = Math.cos(face),
      sinF = Math.sin(face)
    for (const [side, rib] of [
      [-1, leftRibbon],
      [1, rightRibbon],
    ] as const) {
      if (sprinting) {
        const wx = p.x + side * 0.38 * cosF - 0.12 * sinF
        const wy = p.y + 1.16
        const wz = p.z - side * 0.38 * sinF - 0.12 * cosF
        rib.history.unshift(new T.Vector3(wx, wy, wz))
        if (rib.history.length > trailLen) rib.history.pop()
      } else if (rib.history.length > 0) {
        rib.history.pop()
      }
      if (rib.history.length < 2) {
        rib.mesh.visible = false
        continue
      }
      rib.mesh.visible = true
      const arr = (rib.geo.getAttribute('position') as T.BufferAttribute).array as Float32Array
      const last = rib.history[rib.history.length - 1]
      for (let i = 0; i < trailLen; i++) {
        const pt = rib.history[Math.min(i, rib.history.length - 1)] || last
        const halfW = 0.052 * (1.0 - i / trailLen)
        const baseIdx = i * 6
        arr[baseIdx] = pt.x
        arr[baseIdx + 1] = pt.y + halfW
        arr[baseIdx + 2] = pt.z
        arr[baseIdx + 3] = pt.x
        arr[baseIdx + 4] = pt.y - halfW
        arr[baseIdx + 5] = pt.z
      }
      ;(rib.geo.getAttribute('position') as T.BufferAttribute).needsUpdate = true
    }
  }

  const dispose = () => {
    for (const d of disposables) d.dispose()
  }

  return { group, syncCollected, update, dispose }
}
