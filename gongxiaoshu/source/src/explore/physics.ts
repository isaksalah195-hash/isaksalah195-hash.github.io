import {
  Box3,
  BoxGeometry,
  CylinderGeometry,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Line3,
  Mesh,
  Object3D,
  Ray,
  Vector3 as V,
  MathUtils,
} from 'three'
import { MeshBVH } from 'three-mesh-bvh'

export type Clip = 'Idle' | 'Walk' | 'Run' | 'Jump' | 'Fly_Idle' | 'Fly_Move'
const UP = new V(0, 1, 0)
const DOWN = new V(0, -1, 0)
const r = 0.425,
  head = 1.105,
  slope = Math.cos((Math.PI * 44) / 180)
export const tick = 1 / 60
export type Vec2 = number[]
export type Entrance = { id: string; label: string; arrival: [number, number, number] }
export type Place = {
  parts?: (Entrance & { outline: Vec2[] })[]
  access?: Entrance[]
  id: string
  name: string
  info: string
  where: string
  note: string
  floor: string
  zone: string
  ref?: string
  anchor: number[]
  outline?: Vec2[]
  outlineKind?: string
  unlocated?: boolean
  parentAssetId?: string
  arrival?: [number, number, number]
  compareWith?: string
  visualHeightEstimate?: number
  heightStatus?: string
}
export type Route = { id: string; spawn: Vec2; yaw: number }
export type Atlas = {
  backdrop?: { context?: { lots: number[][] } }
  places: Place[]
  route: Route[]
  boundary?: Vec2[]
  plants: number[][]
  lights: number[][]
  roads: Vec2[][]
}

function accelerate(group: Object3D, props?:Object3D) {
  const verts: number[] = []
  const v = new V()
  const add=(obj:Object3D) => {
    const m = obj as Mesh
    if (!m.isMesh) return
    const {
      index,
      attributes: { position },
    } = m.geometry
    for (let i = 0; i < (index?.count ?? position.count); i++) {
      v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(m.matrixWorld)
      verts.push(v.x, v.y, v.z)
    }
  }
  group.traverse(add)
  const split=verts.length/3
  props?.traverse(add)
  if (!verts.length) throw new Error('碰撞网格缺失')
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3))
  // Separate BVH roots keep the original triangle traversal order at remote stair/terrain seams.
  if(verts.length/3>split) {
    geo.addGroup(0,split,0)
    geo.addGroup(split,verts.length/3-split,1)
  }
  return new MeshBVH(geo)
}
export class Navigator {
  ground: MeshBVH
  solid: MeshBVH
  position = new V()
  vel = new V()
  keys = new Set<string>()
  // Keep the virtual stick independent of held keyboard and vertical controls.
  private axisX = 0
  private axisY = 0
  private running = false
  steer(x: number, y: number) {
    const r = Math.hypot(x, y)
    const scale = r <= 0.14 ? 0 : 1 / r
    this.axisX = x * scale
    this.axisY = y * scale
    this.running = r > 0.68
  }
  flying = false
  grounded = true
  yaw = 0
  pitch = 0.19
  distance = 4.9
  arm = 4.9
  face = 0
  anim: Clip = 'Idle'
  sprintBoost = 1
  doubleJumped = false
  justJumped: 'none' | 'single' | 'double' = 'none'
  private ray = new Ray(new V(), DOWN)
  private sweep = new Ray()
  private segment = new Line3()
  private triPoint = new V()
  private axisPoint = new V()
  private bounds = new Box3()
  private normal = new V()
  private lastSpace = -1000
  private skipRise = false
  private desired = new V()
  private jump = false
  private cameraTarget = new V()
  private direction = new V()
  private cameraProbeOrigin = new V(Infinity, Infinity, Infinity)
  private cameraProbeDirection = new V()
  private cameraProbeDistance = 0
  private cameraProbeLimit = 0
  private wasWalkable = true
  constructor(collision: Object3D, props: readonly (readonly [number,number])[] = []) {
    collision.updateMatrixWorld(true)
    this.ground = accelerate(collision.getObjectByName('Ground')!)
    // Optional seasonal fixtures are colliders, never permanent campus records.
    const extra = new Object3D()
    if (props.length) {
      const base = new BoxGeometry(3.1, 1.8, 3.1)
      const barrel = new CylinderGeometry(.65,.7,2.45,12)
      for (const [x,z] of props) {
        const y = this.floor(x,z)
        const a = new Mesh(base), b = new Mesh(barrel,a.material)
        a.position.set(x,y-.59,z); b.position.set(x,y+1.52,z)
        extra.add(a,b)
      }
      extra.updateMatrixWorld()
    }
    this.solid = accelerate(collision.getObjectByName('Solids')!, extra)
    // These short-lived CPU meshes are copied into the BVH, never uploaded.
  }
  floor(x: number, z: number, ceiling = 340) {
    this.ray.origin.set(x, ceiling, z)
    const hit = this.ground.raycastFirst(this.ray, DoubleSide, 0, 460)
    this.wasWalkable = Math.abs(hit?.face?.normal.y ?? 0) >= slope
    return hit ? hit.point.y + 0.077 : -50
  }
  clear() {
    this.keys.clear()
    this.steer(0, 0)
    this.lastSpace = -1000
    this.skipRise = this.jump = false
    this.vel.x = this.vel.z = 0
    if (this.flying) this.vel.y = 0
  }
  teleport(route: Route) {
    const [x, y] = route.spawn
    if (!Number.isFinite(x + y + route.yaw) || x < -428 || x > 476 || y < -78 || y > 1055) return false
    const base = this.floor(x, -y)
    if (!this.wasWalkable || base < -35) return false
    const start = new V(x, base, -y)
    if (this.touch(start, false)) return false
    // Surface proximity alone cannot detect points entirely inside a closed building.
    const probe = new Ray(start.clone().addScaledVector(UP, 0.85), new V(0.00021, 1, 0.00013).normalize())
    const hits = this.solid
      .raycast(probe, DoubleSide, 0.00001, 200)
      .map((hit) => hit.distance)
      .sort((a, b) => a - b)
    if (hits.filter((d, i) => i === 0 || d - hits[i - 1] > 0.0001).length % 2) return false
    this.clear()
    this.position.copy(start)
    this.vel.set(0, 0, 0)
    this.anim = 'Idle'
    this.grounded = true
    this.flying = false
    this.yaw = route.yaw
    this.face = -this.yaw
    this.pitch = route.id === 'L03' ? -0.025 :
      route.id === 'F03' || route.id === 'F05' || route.id === 'H08' ? -0.118 :
      route.id.startsWith('S02') ? -0.047 :
      route.id === 'Q02' ? -0.153 : route.id === 'F01' ? -0.082 :
      route.id === 'H01' ? -0.123 : route.id === 'H02' ? -0.04 :
      route.id === 'F01-LIFT' ? -0.12 : 0.085
    this.distance = 5.55
    this.arm = this.distance
    return true
  }
  toggle() {
    this.flying = !this.flying
    if (this.flying && this.grounded) this.vel.y = 4.5
    else this.vel.y = 0
    this.jump = false
    this.grounded = false
    this.lastSpace = -1000
    this.skipRise = this.keys.has('Space')
  }
  press(code: string, time = performance.now()) {
    if (this.keys.has(code)) return
    this.keys.add(code)
    if (code === 'KeyF') this.toggle()
    if (code === 'Space') {
      if (time - this.lastSpace <= 280) this.toggle()
      else {
        this.lastSpace = time
        if (!this.flying && this.grounded) this.jump = true
        else if (!this.flying && !this.grounded && !this.doubleJumped) {
          this.vel.y = 6.2
          this.doubleJumped = true
          this.justJumped = 'double'
        }
      }
    }
  }
  release(code: string) {
    this.keys.delete(code)
    if (code === 'Space') this.skipRise = false
  }
  private touch(p: V, push: boolean) {
    const seg = this.segment
    seg.start.copy(p).y += r + 0.013
    seg.end.copy(p).y += head
    this.bounds
      .makeEmpty()
      .expandByPoint(seg.start)
      .expandByPoint(seg.end)
      .expandByScalar(r + 0.001)
    let hit = false
    this.solid.shapecast({
      intersectsBounds: (b) => b.intersectsBox(this.bounds),
      intersectsTriangle: (tri) => {
        const d = tri.closestPointToSegment(seg, this.triPoint, this.axisPoint)
        if (d >= r - 0.00001) return false
        hit = true
        if (!push) return true
        const n = this.normal.subVectors(this.axisPoint, this.triPoint)
        if (d < 1e-6) {
          tri.getNormal(n)
          if (n.dot(this.vel) > 0) n.negate()
        } else n.multiplyScalar(1 / d)
        const offset = r - d + 0.00001
        seg.start.addScaledVector(n, offset)
        seg.end.addScaledVector(n, offset)
        p.addScaledVector(n, offset)
        const into = this.vel.dot(n)
        if (into < 0) this.vel.addScaledVector(n, -into)
        if (n.y > slope && !this.flying && this.vel.y < 1.5) {
          this.grounded = true
          this.vel.y = 0
        }
        return false
      },
    })
    return hit
  }
  step() {
    const dt = tick,
      p = this.position,
      k = (key: string) => Number(this.keys.has(key))
    const du = k('KeyD') - k('KeyA') + this.axisX,
      dv = k('KeyW') - k('KeyS') + this.axisY
    const lift = this.flying ? (this.skipRise ? 0 : k('Space')) - k('KeyQ') : 0
    const fast = this.running || k('ShiftLeft') || k('ShiftRight')
    const speed = this.flying ? (fast ? 24 : 10) : fast ? 6.65 * this.sprintBoost : 2.65
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw)
    const motion = this.desired
      .set(du * c + dv * s, lift, du * s - dv * c)
      .normalize()
      .multiplyScalar(speed)
    const w = 1 - Math.exp(-dt * (this.flying ? 9 : 16))
    this.vel.x += w * (motion.x - this.vel.x)
    this.vel.z += w * (motion.z - this.vel.z)
    if (this.flying) this.vel.y += w * (motion.y - this.vel.y)
    else if (this.jump && this.grounded) {
      this.vel.y = 5.45
      this.grounded = false
      this.doubleJumped = false
      this.justJumped = 'single'
    } else this.vel.y = Math.max(-24, this.vel.y - 15.5 * dt)
    this.jump = false
    if (du || dv) {
      const angle = Math.atan2(-motion.x, -motion.z) - this.face
      this.face += Math.atan2(Math.sin(angle), Math.cos(angle)) * 0.23
    }
    const n = Math.max(1, Math.ceil((this.vel.length() * dt) / 0.135))
    for (let i = 0; i < n; i++) {
      const prev = this.grounded
      this.grounded = false
      const ox = p.x,
        oz = p.z
      p.addScaledVector(this.vel, dt / n)
      p.x = MathUtils.clamp(p.x, -428, 476)
      p.z = MathUtils.clamp(p.z, -1055, 78)
      p.y = Math.min(p.y, 280)
      // Walking under the enclosed gallery must not jump to its upper deck.
      // Other samplers (teleports and collectibles) still query the highest surface.
      const probeY = p.y + 0.56
      let floor = this.floor(p.x, p.z, probeY)
      if (floor === -50) floor = this.floor(p.x, p.z)
      if (!this.wasWalkable && p.y < floor && !this.flying) {
        p.x = ox
        p.z = oz
        floor = this.floor(p.x, p.z, probeY)
      }
      if (p.y <= floor + (!this.flying && prev && this.vel.y <= 0 ? 0.14 : 0)) {
        p.y = floor
        this.vel.y = Math.max(0, this.vel.y)
        this.grounded = !this.flying
        if (this.grounded) this.doubleJumped = false
      }
      for (let j = 0; j < 3; j++) if (!this.touch(p, true)) break
      if (p.y < floor) p.y = floor
    }
    const v = Math.hypot(this.vel.x, this.vel.z)
    this.anim = this.flying
      ? this.vel.length() > 0.52
        ? 'Fly_Move'
        : 'Fly_Idle'
      : !this.grounded
        ? 'Jump'
        : v > 3.6
          ? 'Run'
          : v > 0.2
            ? 'Walk'
            : 'Idle'
  }
  // Sweep a sphere along the arm. The radius leaves room for the near clip plane.
  camera(out: V, dt: number, origin = this.position) {
    const target = this.cameraTarget.copy(origin).addScaledVector(UP, 1.025)
    const dir = this.direction.set(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    )
    // The collision BVHs are static. Reuse the exact sweep result while the
    // avatar and camera direction are stationary, including spring recovery.
    if (target.equals(this.cameraProbeOrigin) && dir.equals(this.cameraProbeDirection) &&
      this.distance === this.cameraProbeDistance) {
      this.arm = Math.min(this.cameraProbeLimit, MathUtils.damp(this.arm, this.cameraProbeLimit, 6.8, dt))
      out.copy(target).addScaledVector(dir, this.arm)
      return target
    }
    const seg = this.segment,
      radius = 0.204
    seg.start.copy(target)
    seg.end.copy(target).addScaledVector(dir, this.distance)
    this.bounds.makeEmpty().expandByPoint(seg.start).expandByPoint(seg.end).expandByScalar(radius)
    let limit = this.distance
    for (const bvh of [this.solid, this.ground]) {
      bvh.shapecast({
        intersectsBounds: (b) => b.intersectsBox(this.bounds),
        intersectsTriangle: (tri) => {
          // closestPointToSegment may miss a line passing through a broad face.
          const ray = this.sweep.set(target, dir)
          const hit = ray.intersectTriangle(tri.a, tri.b, tri.c, false, this.triPoint)
          if (hit) {
            const distance = hit.distanceTo(target)
            if (distance < this.distance + radius) {
              const slope = Math.max(0.05, Math.abs(tri.getNormal(this.normal).dot(dir)))
              limit = Math.min(limit, distance - radius / slope)
            }
          }
          const gap = tri.closestPointToSegment(seg, this.triPoint, this.axisPoint)
          if (gap < radius)
            limit = Math.min(
              limit,
              this.axisPoint.distanceTo(target) - Math.sqrt(radius * radius - gap * gap),
            )
          return false
        },
      })
    }
    limit = Math.max(0.075, limit)
    this.cameraProbeOrigin.copy(target)
    this.cameraProbeDirection.copy(dir)
    this.cameraProbeDistance = this.distance
    this.cameraProbeLimit = limit
    this.arm = Math.min(limit, MathUtils.damp(this.arm, limit, 6.8, dt))
    out.copy(target).addScaledVector(dir, this.arm)
    return target
  }
}

