import { describe, it, expect } from 'vitest'
import { Vector3, PerspectiveCamera } from 'three'
import {
  Festival,
  aimShow,
  numberStars,
  ports,
  score,
  portraitTier,
  SHOW_SECONDS,
  EAST,
  NORTH,
} from './festival'

describe('East stadium New Year show', () => {
  it('has a straight row beyond the east stadium and ends after ten seconds of playback', () => {
    expect(ports).toHaveLength(13)
    expect(ports.every(([x, z], i) => x > 250 && x === ports[0][0] && (!i || z > ports[i - 1][1]))).toBe(true)
    expect([...score, ...portraitTier].every(([t]) => t > 0 && t < SHOW_SECONDS)).toBe(true)
    const f = new Festival()
    f.replay()
    for (const stamp of [10, 24, 50, 1000, 2050]) f.advance(stamp)
    expect(f.time).toBe(2)
    f.paused = true
    f.hold()
    f.advance(9000)
    f.paused = false
    f.advance(15000)
    f.advance(22999)
    expect(f.time).toBeCloseTo(9.999, 4)
    f.advance(23020)
    expect(f.time).toBe(10)
    f.replay()
    expect(f.time).toBe(0)
  })
  it.each([320 / 720, 390 / 844, 768 / 1024, 1, 16 / 9, 21 / 9])(
    'keeps four separated spark paths in frame at aspect %f',
    (aspect) => {
      const cam = new PerspectiveCamera(49, aspect, 0.105, 3400)
      for (const t of [8.4, 10]) {
        aimShow(cam, t)
        cam.updateMatrixWorld()
        const paths = numberStars()
        expect(paths).toHaveLength(4)
        let prev = -1
        for (const path of paths) {
          const projected = path.map(([x, y]) => new Vector3(EAST - 14, y - 4, -NORTH + x).project(cam))
          expect(Math.min(...projected.map((p) => p.x))).toBeGreaterThan(prev)
          expect(
            projected.every((p) => Math.abs(p.x) < 0.92 && Math.abs(p.y) < 0.78 && Math.abs(p.z) < 1),
          ).toBe(true)
          prev = Math.max(...projected.map((p) => p.x))
        }
      }
    },
  )
})
