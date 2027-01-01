import { MathUtils, Vector3, type PerspectiveCamera } from 'three'

// Editorial camera positions in local east / north / up metres, never site coordinates.
type XYZ = [number, number, number]
type Stop = { title: string; note: string; eye: XYZ; look: XYZ; drift: XYZ }
export const stops: Stop[] = [
  {
    title: '南门与校园中轴',
    note: '沿主路向北，远处的红色雕塑是「能源之火」。',
    eye: [-13, -73, 24],
    look: [0, 33, 7],
    drift: [24, 24, 6],
  },
  {
    title: '能源之火',
    note: '从环岛向西，转入图书馆南广场。',
    eye: [34, 215, 46],
    look: [-3, 272, 16],
    drift: [-46, 9, 7],
  },
  {
    title: '图书馆南广场',
    note: '广场向北逐级升高，玻璃立面朝向来路。',
    eye: [-68, 258, 55],
    look: [-107, 359, 23],
    drift: [-41, 19, -10],
  },
  {
    title: '思贤楼',
    note: '从博学广场望向高台，白色窗檐在砖红色墙上投下横向阴影。',
    eye: [138, 371, 35],
    look: [165, 418, 36],
    drift: [35, 6, 4],
  },
  {
    title: '体育馆前服务街',
    note: '沿台阶下到医务室和快递站所在的路。门位和台地高差 [参考估算]。',
    eye: [62, 451, 46],
    look: [24, 480, 25],
    drift: [-38, 10, -8],
  },
  {
    title: '梦清苑与学汇苑',
    note: '沿两层的梦清苑向北是尚能 1 号公寓。路东的学汇苑从西门进入，小二楼在二层。楼体边界 [参考估算]。',
    eye: [-194, 429, 63],
    look: [-133, 512, 45],
    drift: [54, 16, 14],
  },
  {
    title: '尚能公寓',
    note: '白色外墙、红色细腰线与山墙钢梯。逐栋轮廓 [待核实]。',
    eye: [-114, 467, 63],
    look: [-165, 545, 32],
    drift: [-43, 16, -9],
  },
  {
    title: '地质文化园',
    note: '从下沉入口上行，牌坊、亭台、雕像广场依坡展开。高差 [参考估算]。',
    eye: [-80, 574, 91],
    look: [-132, 676, 32],
    drift: [-87, 46, -2],
  },
  {
    title: '双创中心与北操场',
    note: '大学生双创中心位于地质文化园和西操场之间，分翼归属 [待核实]。',
    eye: [-147, 682, 83],
    look: [-64, 793, 35],
    drift: [85, 10, 9],
  },
  {
    title: '北操场看台',
    note: '跑道两侧都是看台，东侧是五峰主席台。场地与东侧约 20 米的高差为 [参考估算]。',
    eye: [-94, 822, 66],
    look: [-26, 878, 40],
    drift: [13, 53, -12],
  },
  {
    title: '崇德公寓',
    note: '从北部生活区上空掠过。白灰外墙与平屋顶已确认，楼层 [参考估算]。',
    eye: [61, 747, 93],
    look: [157, 876, 33],
    drift: [122, -12, 3],
  },
  {
    title: '崇德 10A 与 10B',
    note: '从正面看，左边为 10A，右边为 10B。间距与连接形式 [待核实]。',
    eye: [112, 900, 60],
    look: [141, 974, 36],
    drift: [51, -4, -3],
  },
  {
    title: '学聚苑',
    note: '蓝色拱棚沿扶梯升起，在四楼经连廊接入主楼。朝向 [待核实]。',
    eye: [161, 776, 55],
    look: [139, 816, 32],
    drift: [-17, 18, -17],
  },
  {
    title: '东操场与体育馆',
    note: '蓝色拱顶西接馆区，游泳馆位于体育馆一层。',
    eye: [257, 500, 144],
    look: [110, 603, 23],
    drift: [-90, -57, 18],
  },
  {
    title: '球场边',
    note: '东操场南侧，沿铁丝网长边的中段通道走进篮球场。门位 [参考估算]。',
    eye: [117, 478, 40],
    look: [122, 514, 24],
    drift: [18, 10, -4],
  },
  {
    title: '阳泉校区全景',
    note: '沿南北中轴回望校区。外围保留地图轮廓，并依据建成区分布补充简模 [参考估算]。',
    eye: [-373, -390, 830],
    look: [0, 420, 14],
    drift: [318, -140, 28],
  },
]

const hold = 6.8,
  transit = 4.8
const cycle = hold + transit
const world = ([x, n, h]: XYZ) => new Vector3(x, h, -n)
// Apply the diorama's extra rise to the legacy shot coordinates only.
const keys = stops.map((s, i) => {
  const delta = i === 0 || s.title === '梦清苑与学汇苑' || s.title === '北操场看台' ? 0 : i < 3 ? 14 : 20
  const eye = world(s.eye), look = world(s.look)
  eye.y += delta
  look.y += delta
  return { eye, look, drift: world(s.drift) }
})

export class Flight {
  at = 0
  seconds = 0
  paused = false
  capture = false
  private eye = new Vector3()
  readonly aim = new Vector3()
  onStop = (_: number) => {}
  onProgress = (_: number) => {}
  seek(index: number) {
    this.at = (index + stops.length) % stops.length
    this.seconds = 0
    this.onStop(this.at)
    this.onProgress(0)
  }
  update(cam: PerspectiveCamera, dt: number) {
    if (!this.paused) this.seconds += Math.min(0.1, dt)
    if (this.seconds >= cycle) this.seek(this.at + 1)
    const a = keys[this.at],
      b = keys[(this.at + 1) % keys.length]
    const t = MathUtils.smootherstep(this.seconds, 0, hold)
    const f = MathUtils.smootherstep(this.seconds, hold, cycle)
    this.eye.copy(a.eye).addScaledVector(a.drift, t).lerp(b.eye, f)
    // Lift the camera clear of roofs and the water tower on inter-stop moves.
    this.eye.y += 4 * f * (1 - f) * Math.min(145, 32 + a.eye.distanceTo(b.eye) * 0.16)
    this.aim.copy(a.look).lerp(b.look, f)
    if (cam.aspect < 1.1) this.eye.lerp(this.aim, -Math.min(0.55, (1.1 - cam.aspect) * 0.9))
    cam.position.copy(this.eye)
    cam.lookAt(this.aim)
    this.onProgress(this.seconds / cycle)
  }
}
