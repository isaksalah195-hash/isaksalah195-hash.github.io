import * as T from 'three'

export type Quality = 'auto' | 'fast' | 'photo'
export const qualityLabels = { auto: '自适应', fast: '流畅', photo: '高清' }

// Hysteresis avoids resizing/post-processing churn during short frame spikes.
export function nextScale(level: number, fps: number, fastWindows: number) {
  if (fps < 53) return Math.max(0, level - 1)
  if (fps > 54 && fastWindows >= 4) return Math.min(3, level + 1)
  return level
}
export function renderRatio(mode: Quality, level: number, width: number, height: number, device: number) {
  if (mode === 'photo') return Math.min(device, 1.6)
  const target = mode === 'fast' ? 364000 : [390000, 680000, 1150000, 2150000][level]
  return Math.max(
    0.48,
    Math.min(device, mode === 'fast' ? 1.04 : 1.68, Math.sqrt(target / Math.max(1, width * height))),
  )
}

// One opaque batch per far building, plus glass for the night emissive pattern.
// Keep the original vertices of visible faces. Drop sub-pixel trim triangles,
// never modify the GLB or collision/landmark records.
function batch(source: T.Mesh[], glass: boolean, nightMap: T.Texture) {
  const positions: number[] = [],
    colors: number[] = [],
    normals: number[] = [],
    uvs: number[] = [],
    indices: number[] = [],
    trim: number[] = []
  let bucket = indices
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3()
  for (const mesh of source) {
    const mat = mesh.material as T.MeshStandardMaterial
    const {
      index,
      attributes: { position, normal, uv },
    } = mesh.geometry
    const transform = new T.Matrix3().getNormalMatrix(mesh.matrixWorld)
    const used = new Int32Array(position.count).fill(-1)
    const color = mat.color.clone()
    if (mat.name.endsWith('_stucco')) color.multiply(new T.Color(0.32, 0.315, 0.26))
    if (glass) color.lerp(new T.Color('#637d8a'), 0.42)
    mesh.geometry.computeBoundingBox()
    const center = mesh.geometry.boundingBox!.getCenter(new T.Vector3())
    const add = (i: number) => {
      if (used[i] < 0) {
        used[i] = positions.length / 3
        a.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)
        positions.push(a.x, a.y, a.z)
        a.fromBufferAttribute(normal, i).applyNormalMatrix(transform)
        normals.push(a.x, a.y, a.z)
        colors.push(color.r, color.g, color.b)
        if (glass) uvs.push(uv?.getX(i) || 0, uv?.getY(i) || 0)
      }
      bucket.push(used[i])
    }
    for (let k = 0; k < (index?.count ?? position.count); k += 3) {
      const i = index?.getX(k) ?? k,
        j = index?.getX(k + 1) ?? k + 1,
        l = index?.getX(k + 2) ?? k + 2
      a.fromBufferAttribute(position, i)
      b.fromBufferAttribute(position, j).sub(a)
      c.fromBufferAttribute(position, l).sub(a)
      const area = b.cross(c).lengthSq()
      if (area < (glass ? 0.095 : 0.44)) continue
      // Omit the buried rear of window boxes and the interior trim of cutouts.
      const outward = b.x * (a.x - center.x) + b.z * (a.z - center.z)
      if (glass && outward < 0) continue
      bucket = (
        glass ? area > 2.2 : area > 125 || (area > 11.5 && (mat.name.endsWith('_redwall') || b.y > 1.6))
      )
        ? indices
        : trim
      add(i)
      add(j)
      add(l)
    }
  }
  if (!indices.length && !trim.length) return
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  if (glass) geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices.concat(trim))
  geo.computeBoundingSphere()
  const mat = new T.MeshLambertMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    emissiveMap: glass ? nightMap : null,
  })
  const mesh = new T.Mesh(geo, mat)
  mesh.visible = false
  mesh.userData.silhouette = indices.length || trim.length
  mesh.receiveShadow = false
  return mesh
}

export function farBuilding(source: T.Mesh[], nightMap: T.Texture) {
  const glass = (mesh: T.Mesh) => !!(mesh.material as T.MeshStandardMaterial).emissiveMap
  return [
    batch(
      source.filter((m) => !glass(m)),
      false,
      nightMap,
    ),
    batch(source.filter(glass), true, nightMap),
  ].filter(Boolean)
}

// One-tick-delayed presentation. Neither the camera nor the character
// extrapolates past a wall. Facing in Navigator is already unwrapped.
export class Pose {
  previous = new T.Vector3()
  angle = 0
  save(position: T.Vector3, face: number) {
    this.previous.copy(position)
    this.angle = face
  }
  sample(position: T.Vector3, face: number, t: number, out: T.Vector3) {
    out.lerpVectors(this.previous, position, t)
    return this.angle + (face - this.angle) * t
  }
}

export type Detail = {
  near: T.Mesh[]
  far: T.Mesh[]
  center: T.Vector3
  radius: number
  distant: boolean
}

export function updateDetail(detail: Detail, camera: T.Camera, quality: Quality, overview: boolean) {
  const distance = detail.center.distanceTo(camera.position) - detail.radius
  const threshold = quality === 'photo' ? 420 : quality === 'fast' ? 43 : 83
  const distant = distance > threshold + (detail.distant ? -12 : 12)
  if (detail.distant !== distant) {
    detail.distant = distant
    for (const mesh of detail.near) mesh.visible = !distant
    for (const mesh of detail.far) mesh.visible = distant
  }
  if (distant) {
    const simple = distance > (quality === 'photo' ? 780 : quality === 'fast' ? 142 : 222)
    for (const mesh of detail.far)
      mesh.geometry.setDrawRange(0, simple ? mesh.userData.silhouette : Infinity)
  }
  const shadows = overview || distance < 117
  for (const mesh of distant ? detail.far : detail.near) mesh.castShadow = shadows
}
