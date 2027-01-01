import * as T from 'three'

// Reuse each vertex buffer, only submit index ranges inside an expanded view.
// A 30 m / 9 degree margin allows reusing the range between camera updates.
// The full unfiltered mesh is always available to the aerial/photo passes.
type Slice = { box: T.Box3; indices: Uint32Array; active: boolean }
type Grid = { mesh: T.Mesh; parts: Slice[]; index: T.BufferAttribute; limit: number }
export class ViewRanges {
  private grids: Grid[] = []
  private position = new T.Vector3(1e6, 0, 0)
  private ahead = new T.Vector3()
  private heading = new T.Vector3()
  private frustum = new T.Frustum()
  private projection = new T.Matrix4()
  private wide = false
  private aspect = 0

  register(mesh: T.Mesh, group: string) {
    const g = mesh.geometry
    if (!g.index || g.index.count < 2600) return
    const district = group === 'District',
      outer = group === 'Backdrop'
    if (!['Lawn', 'Avenue', 'Backdrop', 'Streetlights', 'District'].includes(group)) return
    const cell = outer || district ? 295 : group === 'Lawn' ? 89 : 62
    const limit = outer || district ? 1450 : group === 'Lawn' ? 1310 : group === 'Avenue' ? 440 : 166
    const positions = g.attributes.position
    const map = new Map<number, { box: T.Box3; indices: number[] }>()
    const p = new T.Vector3()
    for (let i = 0; i < g.index.count; i += 3) {
      const a = g.index.getX(i),
        b = g.index.getX(i + 1),
        c = g.index.getX(i + 2)
      p.fromBufferAttribute(positions, a).applyMatrix4(mesh.matrixWorld)
      const key = Math.floor(p.x / cell) * 1024 + Math.floor(p.z / cell)
      let tile = map.get(key)
      if (!tile) {
        tile = { box: new T.Box3(), indices: [] }
        map.set(key, tile)
      }
      tile.indices.push(a, b, c)
      tile.box.expandByPoint(p)
      tile.box.expandByPoint(p.fromBufferAttribute(positions, b).applyMatrix4(mesh.matrixWorld))
      tile.box.expandByPoint(p.fromBufferAttribute(positions, c).applyMatrix4(mesh.matrixWorld))
    }
    const parts = Array.from(map.values(), (t) => ({
      box: t.box.expandByScalar(24),
      indices: Uint32Array.from(t.indices),
      active: true,
    }))
    // Never rewrite Draco's original index (may be a shared attribute).
    const index = new T.BufferAttribute(new Uint32Array(g.index.count), 1).setUsage(T.DynamicDrawUsage)
    index.array.set(g.index.array)
    g.setIndex(index)
    this.grids.push({ mesh, parts, index, limit })
  }

  update(camera: T.PerspectiveCamera, wide: boolean, force: boolean) {
    camera.getWorldDirection(this.heading)
    if (
      !force &&
      wide === this.wide &&
      camera.aspect === this.aspect &&
      (wide ||
        (this.position.distanceToSquared(camera.position) < 225 && this.ahead.dot(this.heading) > 0.996))
    )
      return
    this.position.copy(camera.position)
    this.ahead.copy(this.heading)
    this.wide = wide
    this.aspect = camera.aspect
    this.projection.copy(camera.projectionMatrix)
    this.projection.elements[0] *= 0.77
    this.projection.elements[5] *= 0.73
    this.frustum.setFromProjectionMatrix(this.projection.multiply(camera.matrixWorldInverse))
    for (const { mesh, index, parts, limit } of this.grids) {
      let changed = false
      for (const tile of parts) {
        const distance = tile.box.distanceToPoint(camera.position)
        const show = wide || distance < 75 || (distance < limit && this.frustum.intersectsBox(tile.box))
        if (show !== tile.active) changed = true
        tile.active = show
      }
      if (!changed) continue
      let count = 0
      for (const tile of parts)
        if (tile.active) {
          index.array.set(tile.indices, count)
          count += tile.indices.length
        }
      mesh.geometry.setDrawRange(0, count)
      if (count) {
        index.clearUpdateRanges()
        index.addUpdateRange(0, count)
        index.needsUpdate = true
      }
    }
  }
}
