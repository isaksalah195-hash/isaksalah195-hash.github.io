import * as T from 'three'
import { EAST, NORTH, VERSE_AT, WISH_AT, wish, verse } from './festival'

// Paint the outlines once, on-device: no font download, per-frame uploads or DOM overlay.
// Red is the calligraphic core, green the light halo. The shader lights them separately.
function brush(lines: string[]) {
  const two = lines.length === 2
  const canvas = document.createElement('canvas')
  canvas.width = two ? 1344 : 1792
  canvas.height = two ? 512 : 256
  const ctx = canvas.getContext('2d')!
  // The mask starts fully transparent. Only the lit strokes contribute.
  ctx.font = '144px KaiTi, STKaiti, "Kaiti SC", "Songti SC", "Noto Serif CJK SC", "Microsoft YaHei", serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 2.6
  function ink() {
    for (const [row, line] of lines.entries()) {
      const chars = Array.from(line)
      const end = line.endsWith('，')
      const len = end ? chars.length - 1 : chars.length
      const y = canvas.height / 2 + (row - (lines.length - 1) / 2) * 191 + 7
      for (let i = 0; i < chars.length; i++) {
        const x = canvas.width / 2 + (i - (len - 1) / 2) * 164 - (i === len ? 38 : 0)
        ctx.strokeText(chars[i], x, y)
        ctx.fillText(chars[i], x, y)
      }
    }
  }
  ctx.strokeStyle = ctx.fillStyle = '#0f0'
  ctx.shadowColor = '#0f0'
  ctx.shadowBlur = 26
  ink()
  ctx.shadowBlur = 10
  ink()
  ctx.shadowBlur = 0
  ctx.strokeStyle = ctx.fillStyle = '#ff0'
  ink()
  const texture = new T.CanvasTexture(canvas)
  // Keep the faint outer halo at its true intensity in the downsampled mask.
  texture.premultiplyAlpha = true
  texture.minFilter = T.LinearMipmapLinearFilter
  return { texture, aspect: canvas.width / canvas.height }
}

const vertex = /*glsl*/ `
varying vec2 st;
void main(){
  st=uv;
  vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.);
  mv.xy+=position.xy;
  gl_Position=projectionMatrix*mv;
}`
const fragment = /*glsl*/ `
uniform float uTime, uStart, uEnd, aspect;
uniform sampler2D mask;
varying vec2 st;
float hash(vec2 p) {vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
void main(){
  float t=uTime-uStart;
  vec2 p=st-0.5;
  float front = abs(p.x)*.32;
  float sweep=smoothstep(0.,.24,t-front)*(1.-smoothstep(uEnd-.18,uEnd,uTime));
  // Each small cell carries an ember, with independent flicker and a white-hot centre.
  // Positive RGB + additive blending can only brighten the existing sky.
  vec2 grid=st*vec2(aspect,1.)*(aspect>3.?39.:98.);
  vec2 cell=floor(grid);
  float seed=hash(cell);
  float glitter=.5+.5*sin(seed*77.+uTime*mix(6.,19.,seed));
  vec2 spot=fract(grid)-.5+.42*(vec2(seed,hash(cell+53.))-.5);
  float spark=exp(-13.*dot(spot,spot));
  vec2 uv=st + vec2(.0005*sin(p.y*34.+uTime*3.),.0016*cos(p.x*75.+uTime*4.));
  vec2 m=texture2D(mask,uv).rg;
  float core=smoothstep(.035,.83,m.r);
  float glint=pow(max(0.,1.-abs(st.x-((t*.54)-.16+p.y*.16))*.95),13.);
  vec3 c=vec3(1.,.64,.18)*core*(.68+.26*glitter+.21*glint);
  c+=vec3(1.,.34,.028)*m.g*(.14+.13*glitter);
  c+=vec3(1.,.86,.63)*spark*m.g*(core*1.25+.76*pow(glitter,4.));
  gl_FragColor=vec4(c,sweep);

}`

export function makeSkyWriting(tall: boolean) {
  const group = new T.Group()
  const clock = { value: 0 }
  const disposers: Array<() => void> = []
  function line(lines: string[], height: number, span: number, start: number, end: number) {
    const { texture, aspect } = brush(lines)
    const geo = new T.PlaneGeometry(span, span / aspect)
    const mat = new T.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: T.AdditiveBlending,
      uniforms: {
        aspect: { value: aspect },
        uTime: clock,
        uStart: { value: start },
        uEnd: { value: end },
        mask: { value: texture },
      },
    })
    const mesh = new T.Mesh(geo, mat)
    mesh.frustumCulled = false
    mesh.renderOrder = 14
    mesh.position.set(EAST - 14, height, -NORTH)
    group.add(mesh)
    disposers.push(() => {
      geo.dispose()
      mat.dispose()
      texture.dispose()
    })
    return mesh
  }
  const first = line([wish], 109, tall ? 256 : 227, WISH_AT, VERSE_AT)
  const last = line(verse, 156, tall ? 267 : 244, VERSE_AT, 14)
  return {
    group,
    update(time: number) {
      clock.value = time
      first.visible = time >= WISH_AT && time < VERSE_AT
      last.visible = time >= VERSE_AT
    },
    dispose() {
      disposers.forEach((f) => f())
    },
  }
}
