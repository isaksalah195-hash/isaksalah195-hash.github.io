import { describe, expect, it } from 'vitest'
import { PerspectiveCamera } from 'three'
import { Flight, stops } from './flight'
import { nextScale, renderRatio } from './performance'

describe('campus renderer', () => {
  it('backs off under load and waits for sustained recovery', () => {
    expect(nextScale(1, 20, 0)).toBe(0)
    expect(nextScale(0, 5, 0)).toBe(0)
    expect(nextScale(1, 56, 2)).toBe(1)
    expect(nextScale(1, 58, 4)).toBe(2)
    expect(nextScale(3, 90, 8)).toBe(3)
  })
  it('respects the device and the selected quality', () => {
    expect(renderRatio('auto', 3, 800, 600, 1)).toBe(1)
    expect(renderRatio('fast', 3, 1920, 1080, 2)).toBeLessThan(renderRatio('auto', 1, 1920, 1080, 2))
    expect(renderRatio('photo', 0, 1440, 960, 2)).toBe(1.6)
  })
  it('pauses and loops the camera without a coordinate flip', () => {
    const f = new Flight(),
      c = new PerspectiveCamera(47, 16 / 9)
    f.seek(-1)
    expect(f.at).toBe(stops.length - 1)
    f.seek(stops.length)
    f.paused = true
    f.update(c, 0.1)
    expect(c.position.toArray()).toEqual([-13, 24, 73])
    const landscape = c.position.distanceTo(f.aim)
    c.aspect = 390 / 844
    f.update(c, 0.1)
    expect(c.position.distanceTo(f.aim)).toBeGreaterThan(landscape)
    c.aspect = 16 / 9
    f.update(c, 0.1)
    expect(f.seconds).toBe(0)
    f.paused = false
    const seen = new Set<number>()
    for (let i = 0; i < 116 * stops.length + 35; i++) {
      f.update(c, 0.1)
      seen.add(f.at)
      if (!Number.isFinite(c.quaternion.w) || c.position.y < 20 || c.position.distanceTo(f.aim) < 10)
        throw Error('unsafe flight path at ' + i)
    }
    expect(seen.size).toBe(stops.length)
    expect(f.at).toBe(0)
  })
})
