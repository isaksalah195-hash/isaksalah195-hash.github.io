import { describe, it, expect } from 'vitest'
import { Vector3, PerspectiveCamera, PlaneGeometry, Mesh } from 'three'
import { Pose, nextScale } from './performance'
import { ViewRanges } from './ranges'

describe('campus motion', () => {
  it('interpolates the rendered pose at high refresh without moving the physics body', () => {
    const pose = new Pose(),
      actual = new Vector3(4, 2, -6),
      draw = new Vector3()
    pose.save(actual, 3.14)
    actual.z -= 0.4
    expect(pose.sample(actual, 3.18, 0.5, draw)).toBeCloseTo(3.16)
    expect(draw.z).toBeCloseTo(-6.2)
    expect(actual.z).toBe(-6.4)
    pose.save(actual, 3.18)
    pose.sample(actual, 3.18, 0, draw)
    expect(actual.equals(draw)).toBe(true)
  })
  it('restricts distant scenery indices in motion and restores all geometry on overview', () => {
    const ranges = new ViewRanges()
    const cam = new PerspectiveCamera(50, 1, 0.1, 2900)
    const geo = new PlaneGeometry(900, 1200, 100, 150).rotateX(-Math.PI * 0.5)
    const mesh = new Mesh(geo)
    const full = geo.index!.count
    ranges.register(mesh, 'Streetlights')
    cam.position.set(0, 3, 0)
    cam.updateMatrixWorld()
    ranges.update(cam, false, true)
    expect(geo.drawRange.count).toBeLessThan(full)
    expect(geo.drawRange.count).toBeGreaterThan(0)
    ranges.update(cam, true, false)
    expect(geo.drawRange.count).toBe(full)
    expect(geo.index!.count).toBe(full)
  })
  it('protects frame time before severe slowdown', () => {
    expect(nextScale(2, 47, 0)).toBe(1)
    expect(nextScale(1, 53, 0)).toBe(1)
  })
})
