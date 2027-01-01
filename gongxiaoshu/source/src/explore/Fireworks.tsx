import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as T from 'three'
import { EAST, NORTH, ports, portraitTier, numberStars, score, finale } from './festival'
import { makeSkyWriting } from './SkyWriting'
import type { Game } from './game'

const vertex = /* glsl */ `
attribute vec3 origin, impulse, pigment;
attribute vec4 arc, trail;
uniform float uTime, uHeight;
varying vec2 xy;
varying vec3 tint;
varying float power, kind, ratio, seed;
vec3 at(float a) {
  if (trail.w > 2.5) {
    float settle = pow(1. - clamp(a/.57,0.,1.), 3.);
    return origin + impulse*settle + vec3(0.,-.86*a*a,.14*a*a);
  }
  float travel = arc.z > .01 ? (1.0-exp(-a*arc.z))/arc.z : a;
  return origin + impulse * travel + vec3(0.,-.5*arc.w*a*a,0.);
}
void main(){
  kind=trail.w;
  float age=uTime-arc.x-trail.x;
  float life=age/arc.y;
  if(life<0. || life>=1.){
    gl_Position=vec4(-3.,0.,0.,1.);return;
  }
  seed=fract(impulse.y*13.774 + origin.z*.1728 + impulse.z*.4563);
  vec3 a=at(age);
  vec3 b=at(max(0.,age-trail.y));
  vec4 start=modelViewMatrix*vec4(a,1.), end=modelViewMatrix*vec4(b,1.);
  vec2 line=start.xy-end.xy;
  float len=length(line);
  vec2 dir=len>.0001 ? line/len : vec2(1.,0.);
  float minMeter=2.*-start.z/(uHeight*projectionMatrix[1][1]);
  float rad=max(trail.z, minMeter*1.29);
  float norm=clamp(trail.z/rad,.25,1.);
  if(kind>1.5 && kind<2.5) rad*=.43+life*1.2;
  ratio=len*.5/rad;
  xy=position.xy*vec2(1.+ratio,1.);
  vec2 offset=mat2(dir,vec2(-dir.y,dir.x))*xy*rad;
  vec4 mv=.5*(start+end);mv.xy+=offset;
  gl_Position=projectionMatrix*mv;
  tint=pigment;
  float twinkle=.78+.22*sin(seed*72.+uTime*(17.+seed*28.));
  power=norm*twinkle*(1.-smoothstep(.48,1.,life));
  if(kind<.5){
    power*=exp(-2.3*trail.x)*(.42+.58*smoothstep(.0,.08,life));
  }else if(kind<1.5){
    power=norm*exp(-4.*life);
  }else if(kind<2.5){
    power=sin(3.14159*life);
  }else{
    power=norm*twinkle*smoothstep(.0,.15,age)*(1.-smoothstep(9.8,10.,uTime));
  }
}`
const fragment = /* glsl */ `
varying vec2 xy;
varying vec3 tint;
varying float power, kind, ratio, seed;
uniform float uTime;
float rand(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p) {
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(rand(i),rand(i+vec2(1.,0.)),f.x),mix(rand(i+vec2(0.,1.)),rand(i+1.),f.x),f.y);
}
void main(){
  vec2 d=vec2(max(abs(xy.x)-ratio,0.),xy.y);
  float r=dot(d,d);
  if(r>1.)discard;
  vec3 c;
  if(kind>1.5 && kind<2.5){
    vec2 p=xy*4.5+seed*92.+vec2(.15,-.22)*uTime;
    float haze=noise(p)+.6*noise(2.1*p)+.35*noise(p*4.4);
    c=tint*pow(max(0.,haze-.36),1.65)*pow(1.-r,3.);
  } else {
    float g=1.-smoothstep(.0,1.,r);
    float core=exp(-r*29.);
    float flare=.18*exp(-r*4.2);
    c=(tint*(core+flare)+vec3(.51,.39,.27)*core*core*min(1.,max(tint.r,max(tint.g,tint.b))))*g;
    if(kind>2.5) c*=1.56;
  }
  gl_FragColor=vec4(c*power,1.);
}`

type V = [number, number, number]
const gold: V = [1, 0.52, 0.122],
  amber: V = [1, 0.29, 0.044],
  coral: V = [1, 0.054, 0.135],
  sky: V = [0.085, 0.56, 1],
  aqua: V = [0.026, 1, 0.76],
  orchid: V = [0.64, 0.155, 1],
  pearl: V = [1, 0.88, 0.58]
const palette = [gold, coral, aqua, sky, orchid, amber, pearl]
const tau = Math.PI * 2
function sparks(levels: number[], small: boolean, tall: boolean) {
  let s = 2027
  const rand = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
  const jitter = () => rand() - 0.5
  // Only draw the one-second birth cohorts whose particle lifetimes intersect this frame.
  const cohorts = Array.from({ length: 14 }, () => ({ start: Infinity, end: 0, data: [] as number[] }))
  function ray(
    o: V,
    v: V,
    t: number,
    life: number,
    drag: number,
    gravity: number,
    rgb: V,
    gain: number,
    r: number,
    kind = 0,
    delay = 0,
    segment = 0,
  ) {
    const b = cohorts[Math.max(0, Math.min(cohorts.length - 1, Math.floor(t + delay)))]
    b.start = Math.min(b.start, t + delay)
    b.end = Math.max(b.end, t + delay + life)
    b.data.push(
      ...o,
      ...v,
      rgb[0] * gain,
      rgb[1] * gain,
      rgb[2] * gain,
      t,
      life,
      drag,
      gravity,
      delay,
      segment,
      r,
      kind,
    )
  }
  function lift(index: number, end: V, t: number, duration: number, color: V) {
    const [x, z] = ports[index]
    const loc: V = [x, levels[index] + 2.7, z]
    const v: V = [
      (end[0] - x) / duration,
      (end[1] - loc[1]) / duration + 26 * duration,
      (end[2] - z) / duration,
    ]
    const start = t - duration
    for (let i = 0; i < 7; i++)
      ray(
        loc,
        v,
        start,
        duration + 0.018,
        0,
        52,
        i < 1 ? pearl : color,
        2.3 / (1 + i * 0.52),
        i < 1 ? 2.2 : 1.11,
        0,
        i * 0.039,
        0.041,
      )
    ray(loc, [0, 0, 0], start, 0.42, 0, 0, gold, 1.6, 14, 1)
    for (let i = 0; i < (small ? 11 : 22); i++) {
      const at = rand() * 0.83 * duration
      const pos: V = [x + v[0] * at, loc[1] + v[1] * at - 26 * at * at, z + v[2] * at]
      ray(
        pos,
        [jitter() * 6, rand() * 9, jitter() * 6],
        start + at,
        0.26 + rand() * 0.42,
        1.7,
        32,
        gold,
        1.12,
        0.84,
        0,
        0,
        0.044,
      )
    }
  }
  for (const [t, offset, h, radius, c, style, depth] of tall ? [...score, ...portraitTier] : score) {
    const peripheral = tall && Math.abs(offset) > 112
    const x = peripheral ? offset * 0.912 : offset
    const r = radius * (peripheral ? 0.86 : tall && h > 260 ? 1.03 : t < 7.4 ? 1.23 : 1.08)
    const color = palette[c]
    const pos: V = [EAST + depth, h, -NORTH + x]
    lift(T.MathUtils.clamp(Math.round(x / 18) + 6, 0, 12), pos, t, 0.67 + r / 480, gold)
    ray(pos, [0, 0, 0], t, 0.36, 0, 0, pearl, 3.8, r * 0.45, 1)
    ray(pos, [0, 0, 0], t, 0.69, 0, 0, color, 0.95, r * 1.58, 1)
    for (let m = 0; m < 3; m++) {
      ray(
        [pos[0] + 10, h + jitter() * r * 0.62, pos[2] + jitter() * r],
        [rand(), 2.5 + rand() * 2, 3 + jitter() * 2],
        t + 0.015,
        2.58,
        0,
        0,
        color,
        0.192,
        r * (0.6 + rand() * 0.55),
        2,
      )
    }
    const willow = style === 2,
      ring = style === 1,
      palm = style === 4
    const n = Math.round((palm ? 32 : ring ? 144 : willow ? 196 : 214) * (small ? 0.65 : 1))
    for (let i = 0; i < n; i++) {
      const angle = i * 2.399963 + rand() * 0.045
      let depthDir = (2 * i + 1) / n - 1
      if (ring) depthDir = 0.22 * Math.cos(angle) + jitter() * 0.09
      const ortho = Math.sqrt(1 - depthDir * depthDir)
      let dy = Math.sin(angle) * ortho,
        dz = Math.cos(angle) * ortho
      if (willow) dy = dy * 0.73 + 0.19
      const inner = ring ? i % 3 === 0 : !willow && !palm && i % 5 === 0
      const speed = r * (1.71 + rand() * (ring ? 0.07 : 0.32)) * (inner ? 0.54 : 1)
      const v: V = [depthDir * speed, dy * speed + 8, dz * speed]
      const life = (willow ? 2.34 : palm ? 1.48 : 1.19) * (0.75 + rand() * 0.44)
      // Jewel-coloured inner petals inside a larger, contrasting corona.
      const accent = [coral, gold, sky, orchid, aqua, coral, sky][c]
      const hue = inner
        ? i % 2 === 0
          ? accent
          : pearl
        : rand() < 0.12
          ? pearl
          : style === 3 && i % 4 === 1
            ? accent
            : color
      const start = t + rand() * 0.032,
        drag = willow ? 1.78 : 1.47,
        g = willow ? 32 : 21
      const tail = ring ? 2 : palm ? 8 : willow ? 7 : 4
      const step = willow ? 0.097 : palm ? 0.067 : 0.059
      const gain = 0.87 + rand() * 0.76
      for (let j = 0; j < tail; j++) {
        const k = j / tail
        ray(
          pos,
          v,
          start,
          life,
          drag,
          g,
          hue,
          gain * (j === 0 ? 1.67 : 1.1 * (1 - k)),
          (j === 0 ? 1.59 : 1.09) * (palm ? 1.64 : 1) * (1 - 0.56 * k),
          0,
          j * step,
          step * 1.02,
        )
      }
      // Delayed falling embers and small crackling clusters on the willow tips.
      if (rand() < (willow ? 0.87 : palm ? 1 : 0.24)) {
        const at = life * (0.36 + rand() * 0.39)
        const k = (1 - Math.exp(-drag * at)) / drag
        const p: V = [pos[0] + k * v[0], pos[1] + k * v[1] - 0.5 * g * at * at, pos[2] + k * v[2]]
        for (let j = 0; j < (palm ? 10 : 3); j++) {
          const a = palm ? 28 : 16
          ray(
            p,
            [jitter() * a, jitter() * a - 6, jitter() * a],
            start + at + rand() * 0.085,
            0.37 + rand() * 0.58,
            1.56,
            26,
            j % 2 === 0 ? gold : pearl,
            1.44,
            rand() * 1.05 + 0.53,
            0,
            0,
            0.063,
          )
        }
      }
    }
  }
  // Sweep a fan of comet fountains across the line in counterpoint with the aerial shells.
  for (const [t, gain] of [
    [0, 1],
    [1.72, 0.96],
    [3.28, 0.94],
    [4.91, 1.06],
    [6.53, 1.08],
    [8.39, 0.92],
    [9.59, 1],
    [10.78, 0.94],
    [12.25, 1.21],
  ]) {
    for (let i = 0; i < 13; i++) {
      const loc: V = [EAST, levels[i] + 2.7, ports[i][1]]
      const start = t + (t === 3.28 ? i : Math.abs(i - 6)) * 0.047
      const n = small ? 25 : 43
      for (let j = 0; j < n; j++) {
        const v: V = [jitter() * 9, (51 + rand() * 61) * gain, ((i - 6) * 4.2 + jitter() * 23) * gain]
        const life = 0.62 + rand() * 0.63
        ray(
          loc,
          v,
          start + rand() * 0.2,
          life,
          0.86,
          64,
          j % 6 === 0 ? pearl : j % 4 === 1 ? (i % 2 ? amber : coral) : gold,
          1.47,
          1.07,
          0,
          0,
          0.126,
        )
      }
      ray(loc, [0, 6, 0], start, 0.9, 0, 0, amber, 1.35, 19, 1)
    }
  }
  for (const [i, points] of numberStars().entries()) {
    const h = (i - 1.5) * 47,
      t = finale + Math.abs(i - 1.5) * 0.1
    lift(3 + 2 * i, [EAST - 14, 166, -NORTH + h], t, 0.77, pearl)
    ray([EAST - 14, 166, -NORTH + h], [0, 0, 0], t, 0.65, 0, 0, gold, 1.5, 37, 1)
    for (const [x, y] of points) {
      for (let j = 0; j < (small ? 4 : 6); j++) {
        const u = x + jitter() * (j ? 3.45 : 0),
          v = y + jitter() * (j ? 3.45 : 0)
        const pos: V = [EAST - 14 + jitter() * 2, v, -NORTH + u]
        const kick: V = [jitter() * 5, 166 - v, h - u]
        ray(
          pos,
          kick,
          t + rand() * 0.082,
          3.02,
          0,
          0,
          j ? gold : pearl,
          j ? 0.84 : 1.75,
          j ? 0.84 + rand() * 0.83 : 2.04,
          3,
        )
      }
      ray([EAST - 14, y, -NORTH + x], [0, 166 - y, h - x], t + 0.039, 2.98, 0, 0, amber, 0.24, 7.5, 3)
      if (rand() < 0.64)
        ray(
          [EAST - 14, y, -NORTH + x],
          [1, -2 - rand() * 2, jitter() * 4],
          t + 0.65 + rand() * 0.76,
          0.86,
          0,
          18,
          gold,
          1.2,
          0.82,
          0,
          0,
          0.062,
        )
    }
  }
  const mat = new T.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: T.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uHeight: { value: 900 } },
  })
  // Fine, short-lived cinders drifting away from the inscription.
  for (let i = 0; i < (small ? 240 : 480); i++) {
    const isWish = i % 3 === 0
    const width = isWish ? 89 : 77
    const t = isWish ? 8.08 + rand() * 1.32 : 10.18 + rand() * 2.72
    const side = jitter() * 2
    const from: V = [EAST - 13, (isWish ? 105 : 125) + jitter() * 8, -NORTH + side * width]
    ray(
      from,
      [jitter() * 3, -rand() * 5, side * 4 + jitter() * 4],
      t,
      0.44 + rand() * 0.72,
      1,
      19,
      i % 5 === 0 ? pearl : gold,
      0.32 + rand() * 0.65,
      0.42 + rand() * 0.55,
      0,
      0,
      0.033,
    )
  }
  const group = new T.Group()
  const batches: Array<{ field: T.Mesh; start: number; end: number }> = []
  for (const { start, end, data } of cohorts) {
    if (!data.length) continue
    const geo = new T.InstancedBufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    geo.setIndex([0, 1, 2, 0, 2, 3])
    const buf = new T.InstancedInterleavedBuffer(new Float32Array(data), 17, 1)
    geo.instanceCount = buf.count
    for (const [n, offset, count] of [
      ['origin', 0, 3],
      ['impulse', 3, 3],
      ['pigment', 6, 3],
      ['arc', 9, 4],
      ['trail', 13, 4],
    ] as const)
      geo.setAttribute(n, new T.InterleavedBufferAttribute(buf, count, offset))
    const field = new T.Mesh(geo, mat)
    field.frustumCulled = false
    field.renderOrder = 12
    group.add(field)
    batches.push({ field, start, end })
  }
  return {
    group,
    update(time: number, height: number) {
      mat.uniforms.uTime.value = time
      mat.uniforms.uHeight.value = height
      for (const b of batches) b.field.visible = time >= b.start && time < b.end
    },
    dispose() {
      for (const b of batches) b.field.geometry.dispose()
      mat.dispose()
    },
  }
}

function makeRow(game: Game) {
  const group = new T.Group()
  const levels = ports.map(([x, z]) => game.nav.floor(x, z))
  const marker = new T.Object3D()
  const fixture = (geo: T.BufferGeometry, mat: T.Material, y: number) => {
    const m = new T.InstancedMesh(geo, mat, ports.length)
    ports.forEach(([x, z], i) => {
      marker.position.set(x, levels[i] + y, z)
      marker.updateMatrix()
      m.setMatrixAt(i, marker.matrix)
    })
    group.add(m)
  }
  fixture(
    new T.BoxGeometry(3.1, 1.8, 3.1),
    new T.MeshStandardMaterial({ color: '#263346', roughness: 0.68 }),
    -0.59,
  )
  fixture(
    new T.CylinderGeometry(0.61, 0.7, 2.43, 14),
    new T.MeshStandardMaterial({ color: '#952d2b', metalness: 0.38, roughness: 0.4 }),
    1.52,
  )
  fixture(
    new T.CylinderGeometry(0.65, 0.65, 0.25, 14),
    new T.MeshStandardMaterial({ color: '#cc9551', emissive: '#693304' }),
    2.58,
  )
  fixture(new T.CylinderGeometry(0.54, 0.54, 0.04, 14), new T.MeshBasicMaterial({ color: '#140c0d' }), 2.74)
  for (const h of [0.52, 1.9])
    fixture(
      new T.CylinderGeometry(0.732, 0.732, 0.105, 14),
      new T.MeshStandardMaterial({ color: '#cb974d', metalness: 0.35 }),
      h,
    )
  group.name = 'East festival row'
  return group
}

export function FestivalRow({ game }: { game: Game }) {
  const group = useMemo(() => makeRow(game), [game])
  useEffect(
    () => () =>
      group.traverse((o) => {
        if (o instanceof T.Mesh) {
          o.geometry.dispose()
          o.material.dispose()
        }
        if (o instanceof T.InstancedMesh) o.dispose()
      }),
    [group],
  )
  return <primitive object={group} visible={game.panel !== 'studio'} />
}
export function Fireworks({ game }: { game: Game }) {
  const tall = useThree((s) => s.size.width / s.size.height < 0.76)
  const writing = useMemo(() => makeSkyWriting(tall), [tall])
  useEffect(() => () => writing.dispose(), [writing])
  const shots = useMemo(
    () =>
      sparks(
        ports.map(([x, z]) => game.nav.floor(x, z)),
        window.matchMedia('(pointer:coarse)').matches || game.quality === 'fast',
        tall,
      ),
    [game, tall],
  )
  useEffect(
    () => () => {
      shots.dispose()
    },
    [shots],
  )
  useFrame(({ gl }) => {
    const show = game.festival
    if (!document.hidden) show.advance(performance.now())
    writing.update(show.time)
    shots.update(show.time, gl.domElement.height)
  }, -2)
  return (
    <>
      <primitive object={shots.group} />
      <primitive object={writing.group} />
    </>
  )
}
