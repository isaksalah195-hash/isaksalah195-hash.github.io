import { useEffect, useMemo, useRef } from 'react'
import { addAfterEffect, useFrame, useThree } from '@react-three/fiber'
import * as T from 'three'
import { Fireworks,FestivalRow } from './Fireworks'
import { Sky } from 'three/examples/jsm/objects/Sky.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { asset, day, Game } from './game'
import type { Quality } from './performance'
import { stops } from './flight'
import { windUniform } from './garden'
import { cityNightUniform } from './materials'
import { buildCampusAtmosphere } from './atmosphere'
import { buildStampQuest, type CampusStamp } from './gameplay'

const flashTint=new T.Color('#ffab66')
const groundShadow = `varying vec2 vUv;
void main(){float a=1.-smoothstep(.05,.48,length(vUv-.5));gl_FragColor=vec4(.015,.045,.11,a*.44);}`
const vertex = `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`

/**
 * Single-pass Depth-Reconstructed Horizon SSAO + Contact Shadow Shader (N8AO-inspired).
 * Reconstructs view-space positions and normals directly from the main render target's hardware
 * DepthTexture — zero extra geometry draw calls, preserves alpha-tested leaves/blossoms and vertex wind sway!
 */
const DepthAOShader = {
  uniforms: {
    tDiffuse: { value: null as T.Texture | null },
    tDepth: { value: null as T.DepthTexture | null },
    resolution: { value: new T.Vector2(1280, 720) },
    projMatrix: { value: new T.Matrix4() },
    invProjMatrix: { value: new T.Matrix4() },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 1380 },
    aoStrength: { value: 0.88 },
    aoRadius: { value: 1.15 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform vec2 resolution;
    uniform mat4 projMatrix;
    uniform mat4 invProjMatrix;
    uniform float cameraNear;
    uniform float cameraFar;
    uniform float aoStrength;
    uniform float aoRadius;
    varying vec2 vUv;

    vec3 getViewPos(vec2 uv, float depth) {
      vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
      vec4 view = invProjMatrix * clip;
      return view.xyz / max(1e-6, view.w);
    }

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float d = texture2D(tDepth, vUv).x;
      if (d >= 0.99985) {
        gl_FragColor = base;
        return;
      }
      vec3 P = getViewPos(vUv, d);
      float dist = -P.z;
      if (dist > 720.0) {
        gl_FragColor = base;
        return;
      }

      // 4-tap min-derivative view-space normal reconstruction (avoids depth-discontinuity halo edges!)
      vec2 texel = 1.0 / resolution;
      float dL = texture2D(tDepth, vUv - vec2(texel.x, 0.0)).x;
      float dR = texture2D(tDepth, vUv + vec2(texel.x, 0.0)).x;
      float dD = texture2D(tDepth, vUv - vec2(0.0, texel.y)).x;
      float dU = texture2D(tDepth, vUv + vec2(0.0, texel.y)).x;
      vec3 dx = (abs(dR - d) < abs(d - dL)) ? (getViewPos(vUv + vec2(texel.x, 0.0), dR) - P) : (P - getViewPos(vUv - vec2(texel.x, 0.0), dL));
      vec3 dy = (abs(dU - d) < abs(d - dD)) ? (getViewPos(vUv + vec2(0.0, texel.y), dU) - P) : (P - getViewPos(vUv - vec2(0.0, texel.y), dD));
      vec3 N = normalize(cross(dx, dy));

      // Golden-angle 12-tap screen-space horizon occlusion
      float radiusWorld = aoRadius * clamp(dist * 0.045, 0.42, 3.8);
      float screenR = clamp((radiusWorld * projMatrix[1][1] * 0.5) / max(0.3, dist), 0.003, 0.055);
      float rot = hash12(gl_FragCoord.xy) * 6.2831853;
      float occ = 0.0;
      for (int i = 0; i < 12; i++) {
        float fi = (float(i) + 0.5) / 12.0;
        float r = sqrt(fi) * screenR;
        float ang = rot + float(i) * 2.3999632;
        vec2 suv = vUv + vec2(cos(ang), sin(ang) * (resolution.x / resolution.y)) * r;
        if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
        float sd = texture2D(tDepth, suv).x;
        if (sd >= 0.99985) continue;
        vec3 S = getViewPos(suv, sd);
        vec3 V = S - P;
        float vLen = length(V);
        if (vLen > 1e-4 && vLen < radiusWorld * 1.85) {
          float ndv = max(0.0, dot(N, V / vLen) - 0.11);
          float falloff = 1.0 - smoothstep(radiusWorld * 0.25, radiusWorld * 1.75, vLen);
          occ += ndv * falloff;
        }
      }
      float distFade = 1.0 - smoothstep(380.0, 700.0, dist);
      float ao = clamp(1.0 - (occ / 12.0) * 2.25 * aoStrength * distFade, 0.34, 1.0);
      // Warm subtle multi-bounce tint in occluded crevices so shadows never look muddy grey
      vec3 aoTint = mix(vec3(0.84, 0.86, 0.91) * ao, vec3(1.0), ao);
      gl_FragColor = vec4(base.rgb * aoTint, base.a);
    }
  `,
}

function buildSkyEnvTexture(gl: T.WebGLRenderer, index: number): T.WebGLRenderTarget {
  // Bake a real-time PMREM HDRI environment from physical Preetham sky + sunlit campus ground bounce
  const pmrem = new T.PMREMGenerator(gl)
  const envScene = new T.Scene()
  const preset = day[index]
  const sunVec = new T.Vector3(...(preset.vec as [number, number, number])).normalize()

  if (index < 2) {
    const sky = new Sky()
    sky.scale.setScalar(200)
    const u = sky.material.uniforms
    u.turbidity.value = preset.turbidity
    u.rayleigh.value = preset.rayleigh
    u.mieCoefficient.value = preset.mie
    u.mieDirectionalG.value = preset.mieG
    u.sunPosition.value.copy(sunVec)
    envScene.add(sky)
  } else {
    const dome = new T.Mesh(
      new T.SphereGeometry(100, 24, 16),
      new T.MeshBasicMaterial({ color: new T.Color('#13254a'), side: T.BackSide }),
    )
    envScene.add(dome)
  }

  // Warm ground-bounce lower hemisphere so building soffits & glass reflect natural ground light
  const groundBounce = new T.Mesh(
    new T.SphereGeometry(90, 24, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
    new T.MeshBasicMaterial({
      color: new T.Color(index === 0 ? '#9c9586' : index === 1 ? '#8a6250' : '#192338'),
      side: T.BackSide,
    }),
  )
  envScene.add(groundBounce)

  const rt = pmrem.fromScene(envScene, 0.025)
  pmrem.dispose()
  envScene.traverse((o) => {
    if (o instanceof T.Mesh) {
      o.geometry.dispose()
      o.material.dispose()
    }
  })
  return rt
}

function PostFX({ index }: { index: number }) {
  const { gl, scene, camera, size, viewport } = useThree()
  const preset = day[index]

  const pipeline = useMemo(() => {
    const dpr = viewport.dpr
    const w = Math.max(1, Math.floor(size.width * dpr))
    const h = Math.max(1, Math.floor(size.height * dpr))

    const makeDepth = () => {
      const dt = new T.DepthTexture(w, h)
      dt.format = T.DepthFormat
      dt.type = T.UnsignedIntType
      return dt
    }

    const dt1 = makeDepth()
    const dt2 = makeDepth()

    const target = new T.WebGLRenderTarget(w, h, {
      type: T.HalfFloatType,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      depthBuffer: true,
      depthTexture: dt1,
    })

    const composer = new EffectComposer(gl, target)
    // EffectComposer clones target into renderTarget2 WITHOUT cloning depthTexture!
    // Attach separate DepthTextures to BOTH ping-pong targets to prevent null depth & WebGL feedback loops.
    composer.renderTarget1.depthTexture = dt1
    composer.renderTarget2.depthTexture = dt2
    composer.setPixelRatio(1)
    composer.setSize(w, h)

    const renderPass = new RenderPass(scene, camera)
    const aoPass = new ShaderPass(DepthAOShader)
    aoPass.uniforms.resolution.value.set(w, h)
    const origAoRender = aoPass.render.bind(aoPass)
    aoPass.render = (renderer, writeBuffer, readBuffer, deltaTime, maskActive) => {
      aoPass.uniforms.tDepth.value = readBuffer.depthTexture
      origAoRender(renderer, writeBuffer, readBuffer, deltaTime, maskActive)
    }

    const bloomPass = new UnrealBloomPass(new T.Vector2(size.width, size.height), 0.2, 0.55, 0.88)
    const outputPass = new OutputPass()
    const smaaPass = new SMAAPass(w, h)

    composer.addPass(renderPass)
    composer.addPass(aoPass)
    composer.addPass(bloomPass)
    composer.addPass(outputPass)
    composer.addPass(smaaPass)

    return { composer, dt1, dt2, aoPass, bloomPass, smaaPass }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera])

  useEffect(() => {
    const dpr = viewport.dpr
    const w = Math.max(1, Math.floor(size.width * dpr))
    const h = Math.max(1, Math.floor(size.height * dpr))
    pipeline.dt1.image.width = w
    pipeline.dt1.image.height = h
    pipeline.dt1.dispose()
    pipeline.dt2.image.width = w
    pipeline.dt2.image.height = h
    pipeline.dt2.dispose()
    pipeline.composer.setSize(w, h)
    pipeline.aoPass.uniforms.resolution.value.set(w, h)
    pipeline.bloomPass.setSize(Math.floor(w * 0.65), Math.floor(h * 0.65))
    pipeline.smaaPass.setSize(w, h)
  }, [gl, size, viewport.dpr, pipeline])

  useEffect(() => {
    pipeline.bloomPass.strength = preset.bloom
    pipeline.bloomPass.threshold = preset.bloomThreshold
    pipeline.bloomPass.radius = index === 2 ? 0.68 : 0.45
    pipeline.aoPass.uniforms.aoStrength.value = index === 2 ? 0.65 : 0.92
  }, [index, preset, pipeline])

  useEffect(() => {
    return () => {
      pipeline.composer.dispose()
      for (const pass of pipeline.composer.passes) pass.dispose()
      pipeline.dt1.dispose()
      pipeline.dt2.dispose()
    }
  }, [pipeline])

  useFrame((_, delta) => {
    const cam = camera as T.PerspectiveCamera
    pipeline.aoPass.uniforms.projMatrix.value.copy(cam.projectionMatrix)
    pipeline.aoPass.uniforms.invProjMatrix.value.copy(cam.projectionMatrixInverse)
    pipeline.aoPass.uniforms.cameraNear.value = cam.near
    pipeline.aoPass.uniforms.cameraFar.value = cam.far
    pipeline.composer.render(delta)
  }, 1)

  return null
}

function Atmosphere({
  game,
  index,
  mode,
  collectedStamps,
  stampGuide,
  onCollectStamp,
}: {
  game: Game
  index: number
  mode: Quality
  collectedStamps: Set<string>
  stampGuide: boolean
  onCollectStamp: (stamp: CampusStamp) => void
}) {
  const show=game.panel==='show'
  const avatarShadow = useRef<boolean | null>(null)
  const prior = useRef('')
  const lastSun = useRef(new T.Vector3())
  const { gl, scene } = useThree()
  const dir = useRef<T.DirectionalLight>(null!)
  const shadow = useRef<T.Mesh>(null!)
  const sun = useRef<T.Mesh>(null!)
  const nightDome = useRef<T.Mesh>(null!)
  const target = useMemo(() => new T.Object3D(), [])
  const preset = day[index]
  const studio = game.panel === 'studio'

  const physicalSky = useMemo(() => {
    const s = new Sky()
    s.scale.setScalar(4600)
    s.frustumCulled = false
    // Use early depth rejection so the expensive sky only shades sky pixels.
    s.renderOrder = 4
    s.material.fragmentShader = s.material.fragmentShader.replace(
      '#include <tonemapping_fragment>',
      `
       float elevation = clamp(normalize(vWorldPosition - cameraPosition).y,0.,1.);
       vec3 blue=mix(vec3(.69,.79,.93),vec3(.064,.27,.61),smoothstep(-.03,.42,pow(elevation,.74)));
       gl_FragColor.rgb = mix(gl_FragColor.rgb,blue,.68*smoothstep(.25,.46,vSunDirection.y));
       #include <tonemapping_fragment>`,
    )
    return s
  }, [])

  useEffect(() => {
    const sunDir = new T.Vector3(...(preset.vec as [number, number, number])).normalize()
    const u = physicalSky.material.uniforms
    u.turbidity.value = preset.turbidity
    u.rayleigh.value = preset.rayleigh
    u.mieCoefficient.value = preset.mie
    u.mieDirectionalG.value = preset.mieG
    u.sunPosition.value.copy(sunDir)

    // Tint soft horizon cloud bank to match Daylight vs Sunset
    const cloudMat = game.clouds.material as T.MeshBasicMaterial
    cloudMat.color.set(index === 1 ? '#ffc694' : '#ffffff')
    cloudMat.opacity = index === 1 ? 0.58 : 0.72

    const envTex = buildSkyEnvTexture(gl, index)
    const prevEnv = scene.environment
    scene.environment = envTex.texture
    return () => {
      if (scene.environment === envTex.texture) scene.environment = prevEnv
      envTex.dispose()
    }
  }, [gl, scene, game, index, preset, physicalSky])
  useEffect(() => {
    scene.environmentIntensity = studio ? 0.75 : preset.env
  }, [scene, studio, preset])

  const nightUniforms = useMemo(
    () => ({
      uFlash:{ value: 0 },
      topColor: { value: new T.Color(day[2].sky) },
      bottomColor: { value: new T.Color(day[2].horizon) },
    }),
    [],
  )

  const lights = useMemo(() => {
    const spriteMap = new T.TextureLoader().load(asset('/explore/halo.svg'))
    // Both heads of every street lamp share one point sprite draw.
    const xyz: number[] = []
    for (const [x, n, h] of game.data.lights) xyz.push(x - 0.58, h + 5.05, -n, x + 0.58, h + 5.45, -n)
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    const group = new T.Points(
      geometry,
      new T.PointsMaterial({
        map: spriteMap,
        transparent: true,
        size: 7.4,
        color: 0xffdf86,
        blending: T.AdditiveBlending,
        depthWrite: false,
        opacity: 0.94,
      }),
    )
    return group
  }, [game])

  const atmosphere = useMemo(() => buildCampusAtmosphere(game), [game])
  useEffect(() => () => atmosphere.dispose(), [atmosphere])

  const stampQuest = useMemo(() => buildStampQuest(game, collectedStamps), [game])
  useEffect(() => () => stampQuest.dispose(), [stampQuest])
  useEffect(() => {
    stampQuest.syncCollected(collectedStamps, stampGuide)
  }, [stampQuest, collectedStamps, stampGuide])

  useEffect(() => {
    game.onToggleShuttle = () => {
      if (game.ridingShuttle) {
        game.ridingShuttle = false
        const yaw = atmosphere.shuttleYaw()
        const stepX = atmosphere.shuttlePos.x + Math.cos(yaw) * 2.15
        const stepZ = atmosphere.shuttlePos.z - Math.sin(yaw) * 2.15
        game.nav.position.set(stepX, game.nav.floor(stepX, stepZ), stepZ)
        game.nav.grounded = true
        game.nav.vel.set(0, 0, 0)
        game.syncPose()
      } else if (game.nearShuttle) {
        game.ridingShuttle = true
        game.nav.flying = false
        game.nav.clear()
      }
      game.updateHUD()
    }
    return () => {
      game.onToggleShuttle = () => {}
    }
  }, [game, atmosphere])

  const flameLight = useRef<T.PointLight>(null)
  const playerNightLight = useRef<T.PointLight>(null)

  useEffect(() => {
    game.time = index
    cityNightUniform.value = index === 2 ? 1.0 : index === 1 ? 0.45 : 0.0
    game.windows.forEach((m) => game.ambient(m))
  }, [game, index])

  useFrame(({ camera, clock }, delta) => {
    const p = game.player.position
    const elapsed = clock.elapsedTime
    const dt = Math.min(delta, 0.05)
    atmosphere.update(elapsed, dt, index, studio)
    if (game.ridingShuttle && !show && !studio && !game.overhead) {
      const syaw = atmosphere.shuttleYaw()
      game.nav.position.set(atmosphere.shuttlePos.x, atmosphere.shuttlePos.y + 0.62, atmosphere.shuttlePos.z)
      game.nav.face = syaw
      game.nav.anim = 'Idle'
      game.syncPose()
      game.player.position.copy(game.nav.position)
      game.player.rotation.y = syaw
    }
    const nearBus = !studio && !game.overhead && (game.ridingShuttle || p.distanceTo(atmosphere.shuttlePos) < 8.4)
    if (nearBus !== game.nearShuttle) {
      game.nearShuttle = nearBus
      game.updateHUD()
    }
    stampQuest.update(elapsed, dt, studio || show, onCollectStamp)
    if (flameLight.current) {
      flameLight.current.intensity = index === 2 ? 58 + Math.sin(elapsed * 2.6) * 12 : index === 1 ? 24 : 0
    }
    if (playerNightLight.current) {
      playerNightLight.current.position.set(p.x, p.y + 4.8, p.z)
      playerNightLight.current.intensity = !studio && index === 2 ? 18 : !studio && index === 1 ? 7 : 0
    }
    const touring = game.panel === 'tour'
    const overhead = (game.overhead || touring || show) && !studio
    const fullAerial = overhead && (touring ? camera.position.y > 250 : game.overheadMode === 'full')
    if (show) {
      target.position.set(179,41,-616)
    } else if (touring) {
      target.position.copy(game.tour.aim)
    } else if (overhead) {
      target.position.set(fullAerial ? 10 : -18, fullAerial ? 35 : 23, fullAerial ? -490 : -210)
    } else {
      target.position.copy(p)
    }
    const arr = studio ? [3, 5, 6] : preset.vec
    const lightScale = fullAerial ? 9.5 : overhead ? 4.8 : 1.75
    dir.current.position.set(
      target.position.x + arr[0] * lightScale,
      target.position.y + arr[1] * lightScale,
      target.position.z + arr[2] * lightScale,
    )
    const flash=show?game.festival.light():0
    dir.current.intensity=studio?1.85:show?.42+1.28*flash:preset.j
    dir.current.color.set(preset.sun)
    if(show) dir.current.color.lerp(flashTint,flash*.82)
    nightUniforms.uFlash.value=flash
    if(show && flameLight.current){
      flameLight.current.position.set(217,103,-616)
      flameLight.current.distance=255
      flameLight.current.intensity=168+flash*560
    } else if(flameLight.current && flameLight.current.distance!==75) {
      flameLight.current.position.set(0,game.place('L01')!.anchor[2]-4.5,-270)
      flameLight.current.distance=75
    }
    const sc = dir.current.shadow.camera as T.OrthographicCamera
    const desiredExtent = studio ? 3.2 : fullAerial ? 520 : overhead ? 245 : 68
    const desiredFar = studio ? 40 : fullAerial ? 1650 : overhead ? 840 : 260
    if (sc.right !== desiredExtent || sc.far !== desiredFar) {
      sc.left = -desiredExtent
      sc.right = desiredExtent
      sc.top = desiredExtent
      sc.bottom = -desiredExtent
      sc.far = desiredFar
      sc.updateProjectionMatrix()
    }

    // Direction is fixed between presets. A cached map remains valid until
    // the shadow volume moves; the animated contact disk follows every frame.
    const light = dir.current.shadow
    light.autoUpdate = false
    const animateShadow = studio || (mode === 'photo' && !overhead)
    if (avatarShadow.current !== animateShadow) {
      game.player.traverse((o) => {
        if ((o as T.Mesh).isMesh) o.castShadow = animateShadow
      })
      avatarShadow.current = animateShadow
    }
    const tag = index + '/' + desiredExtent + '/' + mode
    const jump = lastSun.current.distanceToSquared(target.position)
    if (prior.current !== tag || jump > (overhead ? 1024 : 324) || animateShadow) {
      light.needsUpdate = true
      prior.current = tag
      lastSun.current.copy(target.position)
    }
    physicalSky.position.copy(camera.position)
    if (nightDome.current) nightDome.current.position.copy(camera.position)
    sun.current.position
      .set(...(preset.vec as [number, number, number]))
      .normalize()
      .multiplyScalar(1700)
      .add(camera.position)
    const y = studio || overhead ? 0 : game.nav.grounded ? p.y : game.nav.floor(p.x, p.z)
    shadow.current.position.set(p.x, y + 0.04, p.z)
    shadow.current.visible = !overhead && p.y - y < 4
  })

  return (
    <>
      <primitive object={target} />
      <color attach="background" args={[studio ? '#e7f2ff' : preset.horizon]} />
      <fogExp2
        attach="fog"
        args={[preset.fog, studio ? 0 : show ? .00104 : game.panel === 'tour' || game.overhead ? 0.00028 : 0.00097]}
      />
      <hemisphereLight args={[preset.fill, preset.ground, studio ? 1.55 : preset.i]} />
      <directionalLight
        key={mode}
        ref={dir}
        target={target}
        castShadow
        color={preset.sun}
        intensity={studio ? 1.85 : preset.j}
        shadow-mapSize-width={mode === 'photo' ? 2048 : 1024}
        shadow-mapSize-height={mode === 'photo' ? 2048 : 1024}
        shadow-bias={-0.00011}
        shadow-normalBias={0.028}
        shadow-camera-left={-68}
        shadow-camera-right={68}
        shadow-camera-top={68}
        shadow-camera-bottom={-68}
        shadow-camera-far={260}
      />
      <primitive object={physicalSky} visible={!studio && index < 2} />
      <mesh ref={nightDome} visible={!studio && index === 2} renderOrder={-10} frustumCulled={false}>
        <sphereGeometry args={[2600, 32, 22]} />
        <shaderMaterial
          side={T.BackSide}
          depthWrite={false}
          uniforms={nightUniforms}
          vertexShader={`varying vec3 vDir;void main(){vDir=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
          fragmentShader={`uniform float uFlash;uniform vec3 topColor;uniform vec3 bottomColor;varying vec3 vDir;
          float starHash(vec3 p){p=fract(p*318.31);p+=dot(p,p.yzx+19.19);return fract((p.x+p.y)*p.z);}
          void main(){
            vec3 dir=normalize(vDir);float h=dir.y;
            vec3 col=mix(bottomColor,topColor,pow(smoothstep(-.06,.52,h),.68));
            // Subtle warm amber Yangquan valley urban glow along the low horizon
            float cityGlow = pow(clamp(1.0 - abs(h - 0.015) * 6.2, 0.0, 1.0), 2.2);
            col += vec3(0.16, 0.066, 0.046) * cityGlow * 0.5;
            vec3 cell=floor(dir*178.);
            vec3 f=fract(dir*178.)-0.5;
            float st=starHash(cell);
            float d=length(f);
            if(h>0.06 && st>0.991) col += vec3(0.80,0.88,1.0)*(1.-smoothstep(0.015,0.19,d))*smoothstep(0.06,0.32,h)*1.45;
            // A dim second star field and transient haze over the eastern horizon.
            vec2 stars=dir.zy*382.;
            float flick=starHash(vec3(floor(stars),1.));
            col+=vec3(.23,.32,.45)*step(.987,flick)*(1.-smoothstep(.015,.33,length(fract(stars)-.5)))*smoothstep(.12,.6,h);
            col+=vec3(.045,.014,.011)*uFlash*max(dir.x,0.)*(1.-smoothstep(.12,.61,h));
            gl_FragColor=vec4(col,1.);
            #include <colorspace_fragment>
          }`}
        />
      </mesh>
      <mesh visible={!studio && index === 2} ref={sun}>
        <sphereGeometry args={[18, 28, 20]} />
        <meshBasicMaterial fog={false} color="#eef6ff" />
      </mesh>
      <primitive object={game.clouds} visible={!studio && !game.overhead && index < 2} />
      <primitive object={lights} visible={!studio && index > 0} />
      <primitive object={atmosphere.group} />
      <primitive object={stampQuest.group} />
      {/* Key Campus Night Landmark Illumination (zero shadow overhead, crisp night warmth) */}
      {!studio && index > 0 && (
        <>
          <pointLight ref={flameLight} position={[0, game.place('L01')!.anchor[2] - 4.5, -270]} color="#ff8f3a" distance={75} decay={1.6} intensity={58} />
          <pointLight position={[-3.4, 8.5, 2]} color="#ffd588" distance={58} decay={1.6} intensity={index === 2 ? 42 : 16} />
          <pointLight position={[-106, 36, -335]} color="#ffdf9e" distance={85} decay={1.5} intensity={index === 2 ? 48 : 18} />
          <pointLight position={[22, 56, -530]} color="#ffe2a8" distance={80} decay={1.5} intensity={index === 2 ? 44 : 16} />
          <pointLight position={[143, 54, -808]} color="#ffd585" distance={82} decay={1.5} intensity={index === 2 ? 52 : 20} />
          <pointLight ref={playerNightLight} color="#ffdfb0" distance={28} decay={1.8} intensity={18} />
        </>
      )}
      <mesh rotation-x={-Math.PI / 2} ref={shadow} renderOrder={2}>
        <planeGeometry args={[1.38, 1.04]} />
        <shaderMaterial
          depthWrite={false}
          transparent
          vertexShader={vertex}
          fragmentShader={groundShadow}
        />
      </mesh>
      {studio && (
        <>
          <mesh position-y={-0.053} receiveShadow>
            <cylinderGeometry args={[1, 1.04, 0.1, 80]} />
            <meshStandardMaterial color="#f6fbff" roughness={0.45} />
          </mesh>
          <mesh position-y={-0.13}>
            <cylinderGeometry args={[1.025, 1.005, 0.095, 80]} />
            <meshStandardMaterial color="#6da7f7" roughness={0.35} />
          </mesh>
          <mesh position-y={0.004} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[0.92, 0.934, 88]} />
            <meshBasicMaterial color="#a5c6fa" />
          </mesh>
          <directionalLight position={[-2, 3, -3]} color="#a8d7ff" intensity={1.35} />
        </>
      )}
      <directionalLight position={[2, 1.8, -4]} color="#b8dcff" intensity={studio ? 0.95 : 0.14} />
    </>
  )
}

export default function World({
  game,
  index,
  mode,
  collectedStamps,
  stampGuide,
  onCollectStamp,
  onFps,
  onReady,
}: {
  game: Game
  index: number
  mode: Quality
  collectedStamps: Set<string>
  stampGuide: boolean
  onCollectStamp: (stamp: CampusStamp) => void
  onFps: (fps: number) => void
  onReady: () => void
}) {
  const { gl, camera } = useThree()
  const clock = useRef({ last: 0, frames: 0 })
  useEffect(() => {
    game.quality = mode
    game.viewDirty = true
    clock.current = { last: 0, frames: 0 }
  }, [game, mode])
  const studio = game.panel === 'studio'
  useEffect(() => game.bind(gl.domElement, camera), [game, gl, camera])
  useEffect(
    () =>
      addAfterEffect(() => {
        if (!game.tour.capture) return
        game.tour.capture = false
        const label = stops[game.tour.at].title
        // Copy the completed drawing buffer once, without enabling preserveDrawingBuffer.
        const photo = document.createElement('canvas')
        photo.width = gl.domElement.width
        photo.height = gl.domElement.height
        const ctx = photo.getContext('2d')
        if (!ctx) {
          game.photoResult(false)
          return
        }
        ctx.drawImage(gl.domElement, 0, 0)
        const fontSize = Math.max(10, photo.width * 0.009)
        ctx.font = fontSize + 'px sans-serif'
        ctx.shadowColor = '#000'
        ctx.shadowBlur = 3
        ctx.fillStyle = '#fff'
        ctx.fillText(
          '山西工程技术学院 · 三维示意   © OpenStreetMap contributors · Terrain Tiles · ESA WorldCover 2021 (CC BY 4.0)',
          fontSize,
          photo.height - fontSize,
        )
        photo.toBlob((blob) => {
          if (!blob) {
            game.photoResult(false)
            return
          }
          const link = document.createElement('a')
          link.href = URL.createObjectURL(blob)
          link.download = '工小书_' + label + '.png'
          link.click()
          window.setTimeout(() => URL.revokeObjectURL(link.href), 3000)
          game.photoResult(true)
        }, 'image/png')
      }),
    [game, gl],
  )
  useFrame(({ camera, size }, delta) => {
    const cam = camera as T.PerspectiveCamera
    const fov = studio
      ? size.width < 520
        ? 48
        : 44
      : size.width < 670
        ? 62
        : game.panel === 'tour'
          ? 47
          : 49
    const near = game.panel === 'tour' ? 0.75 : game.overhead ? 1.7 : game.nav.arm < 1 ? 0.038 : 0.105
    if (game.panel !== 'show' && (cam.fov !== fov || cam.near !== near)) {
      cam.near = near
      cam.fov = fov
      cam.updateProjectionMatrix()
    }
    game.step(cam, delta)
    if (!studio) windUniform.value = (windUniform.value + Math.min(delta, 0.05)) % 6283.1853
    gl.toneMapping = T.ACESFilmicToneMapping
    gl.toneMappingExposure = studio ? day[0].exposure * 0.78 : day[index].exposure
    const stats = clock.current
    const now = performance.now()
    if (!stats.last || document.hidden || delta > 1) {
      stats.last = now
      stats.frames = 0
    } else if (++stats.frames && now - stats.last >= 1150) {
      onFps((1000 * stats.frames) / (now - stats.last))
      stats.frames = 0
      stats.last = now
    }
  }, -1)
  useEffect(() => {
    const handle = requestAnimationFrame(onReady)
    return () => cancelAnimationFrame(handle)
  }, [onReady])
  return (
    <>
      <primitive object={game.scene} visible={!studio} />
      <primitive object={game.player} />
      <FestivalRow game={game}/>
      {game.panel==='show' && <Fireworks game={game}/> }
      <Atmosphere
        game={game}
        index={studio ? 0 : index}
        mode={mode}
        collectedStamps={collectedStamps}
        stampGuide={stampGuide}
        onCollectStamp={onCollectStamp}
      />
      {mode === 'photo' && !studio && game.panel!=='show' && <PostFX index={index} />}
    </>
  )
}
