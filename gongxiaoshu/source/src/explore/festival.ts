import * as T from 'three'

// Temporary celebration installation, east of S01. Positions are virtual, in the game's metre grid.
export const WISH_AT = 7.86,
  VERSE_AT = 10
export const SHOW_SECONDS = VERSE_AT + 3
export const wish = '来年顺风顺水顺财神'
export const verse = ['愿逆风如解意，', '容易莫摧残']
export function showAct(time: number) {
  return time >= VERSE_AT ? 'verse' : time >= WISH_AT ? 'wish' : 'sky'
}
export const EAST = 328,
  NORTH = 616,
  PITCH = 18
export const ports = Array.from({ length: 13 }, (_, i) => [EAST, -NORTH + (i - 6) * PITCH] as const)
export const finale = 7.52
type Shell = [number, number, number, number, number, number, number]
/** Burst time, horizontal offset, altitude, radius, colour, style, depth.
 * Styles: chrysanthemum, double ring, willow, peony, palm. */
export const score: Shell[] = [
  [0.91, 0, 157, 61, 0, 0, 6],
  [1.33, -81, 135, 42, 3, 3, 2],
  [1.41, 81, 135, 42, 1, 3, 2],
  [1.91, -43, 195, 43, 4, 1, 12],
  [2.04, 43, 195, 43, 2, 1, 12],
  [2.56, -122, 163, 45, 1, 4, 0],
  [2.65, 122, 163, 45, 3, 4, 0],
  [2.93, 0, 159, 77, 5, 2, 0],
  [3.66, -96, 127, 39, 2, 3, -18],
  [3.82, 96, 127, 39, 4, 3, -18],
  [4.14, -55, 183, 53, 0, 0, 20],
  [4.25, 55, 183, 53, 3, 0, 20],
  [4.88, 0, 202, 43, 1, 1, 15],
  [5.1, -118, 165, 48, 5, 2, 3],
  [5.19, 118, 165, 48, 5, 2, 3],
  [5.52, 0, 145, 51, 3, 4, -15],
  [5.99, -60, 162, 49, 4, 3, 1],
  [6.08, 60, 162, 49, 1, 3, 1],
  [6.5, 0, 181, 74, 0, 2, 27],
  [7.07, -123, 156, 42, 3, 0, 0],
  [7.07, 123, 156, 42, 3, 0, 0],
  [8.14, -146, 182, 42, 1, 2, 6],
  [8.14, 146, 182, 42, 1, 2, 6],
  [8.66, -132, 99, 29, 5, 4, -24],
  [8.66, 132, 99, 29, 5, 4, -24],
  [9.56, -67, 225, 24, 2, 1, 22],
  [9.56, 67, 225, 24, 2, 1, 22],
  [9.36, -133, 136, 34, 3, 3, 0],
  [9.36, 133, 136, 34, 3, 3, 0],
  // Double flanks and receding layers of colour behind the central shells.
  [1.63, -146, 172, 40, 2, 0, 21],
  [1.71, 146, 172, 40, 4, 0, 21],
  [2.33, 0, 129, 40, 0, 4, -16],
  [3.22, -108, 201, 43, 4, 1, 30],
  [3.31, 108, 201, 43, 1, 1, 30],
  [4.43, -152, 143, 40, 1, 4, 6],
  [4.49, 152, 143, 40, 2, 4, 6],
  [5.51, -57, 224, 34, 3, 1, 23],
  [5.56, 57, 224, 34, 4, 1, 23],
  [6.55, -149, 177, 46, 2, 0, 28],
  [6.6, 149, 177, 46, 1, 0, 28],
  [7.49, -82, 224, 33, 5, 4, 17],
  [7.49, 82, 224, 33, 5, 4, 17],
  [8.57, 0, 237, 42, 4, 1, 29],
  [8.8, -160, 164, 42, 2, 0, 24],
  [8.84, 160, 164, 42, 4, 0, 24],
  [9.72, 0, 231, 39, 0, 4, 22],
  // Frame the verse with gold willow branches, frost-blue petals and a last pair of peonies.
  [10.05, -151, 190, 55, 4, 3, 24],
  [10.1, 151, 190, 55, 1, 3, 24],
  [10.43, -127, 111, 34, 2, 1, 2],
  [10.47, 127, 111, 34, 3, 1, 2],
  [10.64, 0, 237, 52, 5, 2, 31],
  [10.95, -146, 154, 53, 0, 2, 7],
  [11.02, 146, 154, 53, 0, 2, 7],
  [11.28, -91, 229, 40, 1, 0, 34],
  [11.34, 91, 229, 40, 4, 0, 34],
  [11.77, -128, 128, 46, 3, 4, 2],
  [11.8, 128, 128, 46, 2, 4, 2],
  [12.02, 0, 244, 47, 0, 1, 35],
  [12.41, 0, 235, 44, 5, 2, 32],
  [12.16, -158, 165, 59, 5, 2, 16],
  [12.16, 158, 165, 59, 5, 2, 16],
  [12.37, -143, 179, 55, 1, 3, 12],
  [12.37, 143, 179, 55, 3, 3, 12],
  [12.55, -64, 228, 33, 4, 4, 16],
  [12.55, 64, 228, 33, 4, 4, 16],
]

// Taller displays have room for an extra tier above the main choreography.
export const portraitTier: Shell[] = [
  [1.63, 0, 277, 71, 1, 0, 16],
  [2.88, -56, 271, 49, 4, 1, 8],
  [3.02, 56, 271, 49, 2, 1, 8],
  [4.8, 0, 298, 84, 5, 2, 3],
  [6.55, -57, 268, 47, 1, 0, 7],
  [6.68, 57, 268, 47, 4, 0, 7],
  [7.76, 0, 313, 63, 2, 1, 10],
  [8.12, -77, 332, 51, 4, 3, 26],
  [8.15, 77, 332, 51, 1, 3, 26],
  [8.93, 0, 302, 79, 0, 2, 0],
  [10.24, -62, 291, 57, 3, 0, 12],
  [10.29, 62, 291, 57, 4, 0, 12],
  [11.38, 0, 310, 91, 0, 2, 9],
  [12.25, 0, 290, 60, 1, 1, 7],
  [12.32, -82, 336, 52, 4, 3, 18],
  [12.32, 82, 336, 52, 2, 3, 18],
]
// Hand-drawn single-stroke paths. Sample by arc length for even spacing in the sky.
export function numberStars() {
  const two = new T.Path()
  two.moveTo(-15, 13)
  two.bezierCurveTo(-13, 34, 18, 33, 15, 10)
  two.bezierCurveTo(14, 0, 3, -4, -15, -24)
  two.lineTo(16, -24)
  const zero = new T.Path()
  zero.absellipse(0, 1, 15.5, 26.5, 0, Math.PI * 2, false, 0)
  const seven = new T.Path()
  seven.moveTo(-16, 26)
  seven.lineTo(16, 26)
  seven.lineTo(-9, -25)
  return [two, zero, two, seven].map((s, i) =>
    s.getSpacedPoints(i === 3 ? 45 : 65).map((p) => [p.x + (i - 1.5) * 47, p.y + 165] as const),
  )
}

export function aimShow(camera: T.PerspectiveCamera, time: number, still = false) {
  const aspect = camera.aspect
  const t = still ? 0.6 : T.MathUtils.smoothstep(time, 0, 9.5)
  const narrow = 1 - T.MathUtils.smoothstep(aspect, 0.55, 1.56)
  const range = 319 + narrow * 40 - 21 * t
  const aim = 116 + narrow * 34 + 7 * t
  const fov = T.MathUtils.radToDeg(2 * Math.atan(Math.max(132, 160 / aspect) / range))
  if (Math.abs(camera.fov - fov) > 0.00001 || camera.near !== 0.5) {
    camera.fov = fov
    camera.near = 0.5
    camera.updateProjectionMatrix()
  }
  camera.position.set(EAST - range, 75 + 22 * narrow + 4 * t, -NORTH + 9 * (1 - t))
  camera.lookAt(EAST, aim, -NORTH)
}

// Only synthesized transient sound effects. No network, autoplay or audio assets.
class Echo {
  ctx?: AudioContext
  clip?: AudioBuffer
  open() {
    try {
      if (!this.ctx) {
        const c = (this.ctx = new AudioContext())
        const clip = (this.clip = c.createBuffer(1, Math.ceil(c.sampleRate * 1.6), c.sampleRate))
        const channel = clip.getChannelData(0)
        for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1
      }
      void this.ctx.resume().catch(() => {})
      return true
    } catch {
      return false
    }
  }
  hit(power: number, x: number) {
    const c = this.ctx
    if (!c || !this.clip || c.state !== 'running') return
    const t = c.currentTime + 0.015
    const pan = c.createStereoPanner()
    pan.pan.value = T.MathUtils.clamp(x / 162, -0.85, 0.85)
    pan.connect(c.destination)
    for (const [at, cut, gain, len] of [
      [0, 250, 1.45, 1.1],
      [0.015, 3800, 0.19, 0.27],
      [0.21, 480, 0.34, 0.93],
      [0.34, 2000, 0.062, 1.13],
    ]) {
      const src = c.createBufferSource(),
        filter = c.createBiquadFilter(),
        vol = c.createGain()
      src.buffer = this.clip
      filter.type = 'lowpass'
      filter.frequency.value = cut
      vol.gain.setValueAtTime(0, t + at)
      vol.gain.linearRampToValueAtTime(power * gain * 0.42, t + at + 0.008)
      vol.gain.exponentialRampToValueAtTime(0.0001, t + at + len)
      src.connect(filter).connect(vol).connect(pan)
      src.start(t + at, 0, len)
    }
  }
  clear() {
    if (this.ctx) void this.ctx.close().catch(() => {})
    this.ctx = undefined
    this.clip = undefined
  }
}
export class Festival {
  time = 0
  paused = false
  sound = false
  private last = 0
  private warm = 0
  private fx = new Echo()
  private cues = [...score.map(([t, x, , r]) => [t + 0.24, r / 72, x]), [7.93, 1, 0]]
  still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
  replay() {
    this.time = this.last = 0
    this.paused = false
    this.warm = 2
    if (this.sound) {
      this.fx.clear()
      this.sound = this.fx.open()
    }
  }
  mute() {
    if (this.sound) {
      this.fx.clear()
      this.sound = false
    } else this.sound = this.fx.open()
  }
  stop() {
    this.fx.clear()
    this.sound = false
    this.last = 0
  }
  hold() {
    this.last = 0
    if (this.sound) this.fx.clear()
  }
  advance(now: number) {
    if (this.warm > 0) {
      this.warm--
      this.last = 0
      return
    }
    if (this.paused || this.time >= SHOW_SECONDS) {
      this.last = 0
      return
    }
    const prev = this.time
    if (this.last) this.time = Math.min(SHOW_SECONDS, this.time + (now - this.last) / 1000)
    this.last = now
    if (this.sound)
      for (const [at, gain, x] of this.cues) if (prev < at && at <= this.time) this.fx.hit(gain, x)
  }
  light() {
    let sum = 0
    for (const [t, , , size] of score)
      if (this.time >= t && this.time < t + 0.63) sum += (Math.exp((t - this.time) * 5) * size) / 64
    return Math.min(1, sum)
  }
}
