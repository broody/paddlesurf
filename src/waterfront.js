import * as T from 'three'
import { launch, shore, school, memorial } from './bay.js'
import { sin, cos, PI } from './surf.js'

export function waterfront(
  scene,
  { V, color, tri, flush, rand, pick, lump, branch, terrain, shade, basalt, bark },
) {
  // Haleʻiwa Beach Park, on the south side of the Kahalewai access.
  // Batch its curved parapet and open colonnade with the waterfront.
  function block(x, y, z, w, h, d, c, yaw = 0) {
    const corners = []
    for (let i = 0; i < 8; i++) {
      const u = (i & 1 ? 0.5 : -0.5) * w,
        v = (i & 2 ? 0.5 : -0.5) * d
      corners.push(
        V(x + u * cos(yaw) - v * sin(yaw), y + (i & 4 ? h : 0), z + u * sin(yaw) + v * cos(yaw)),
      )
    }
    for (const [a, b, c1, d1] of [
      [0, 1, 5, 4],
      [1, 3, 7, 5],
      [2, 3, 7, 6],
      [0, 2, 6, 4],
      [4, 5, 7, 6],
      [0, 1, 3, 2],
    ]) {
      tri(corners[a], corners[b], corners[c1], color(c))
      tri(corners[a], corners[c1], corners[d1], color(c))
    }
  }
  const cream = 0xf3dbab
  for (let x = -99; x < -42; x++) {
    const a = V(x, 0, shore(x) + 2.4)
    const b = V(x + 1, 0, shore(x + 1) + 2.4)
    const mid = a.clone().lerp(b, 0.5)
    const yaw = Math.atan2(b.z - a.z, 1)
    block(mid.x, -0.16, mid.z, a.distanceTo(b) + 0.06, 1.42, 0.54, 0xc6ab88, yaw)
    block(mid.x, 1.26, mid.z, a.distanceTo(b) + 0.07, 0.15, 0.69, cream, yaw)
    block(mid.x, 0, mid.z + 3.1, 1.01, 1.04, 6, 0xcdbb97)
  }
  for (const side of [-1, 1]) {
    const x = -70 + 14 * side
    block(x, 0, 32, 18, 1.4, 8, 0xc8ac87)
    for (let i = 0; i < 6; i++) {
      const X = x + (i - 2.5) * 3.3
      block(X, 1.4, 29.7, 0.52, 3.55, 0.52, cream)
      block(X, 4.68, 29.7, 0.82, 0.35, 0.84, cream)
      block(X, 1.4, 34, 0.52, 3.55, 0.52, cream)
    }
    block(x, 4.96, 31.8, 18, 0.5, 6.7, cream)
    block(x, 5.46, 31.8, 18.3, 0.12, 6.9, 0xffe6bc)
  }
  block(-70, 0, 32, 11, 5.85, 9, 0xe3c496)
  block(-70, 5.85, 32, 11.8, 0.25, 9.7, cream)
  for (let i = -1; i <= 1; i++) {
    const x = -70 + 3 * i
    block(x, 1.3, 27.4, 1.95, 3.4, 0.31, cream)
    block(x, 1.3, 27.2, 1.64, 3.2, 0.2, 0x434d48)
    for (let j = 0; j < 7; j++) block(x, 3.24 + j * 0.18, 27.08, 1.66, 0.06, 0.18, 0x8c9576)
  }
  block(-70, 5.17, 27.2, 11.38, 0.24, 0.74, cream)
  for (let i = 0; i < 6; i++)
    block(-39.5 - i * 0.54, 0, shore(-39.5 - i * 0.54) + 4, 0.55, 0.43 + i * 0.13, 5.1, cream)

  flush(true)

  // Stone breakwater and the white masts beyond the southern play limit.
  for (let i = 0; i < 160; i++) {
    const t = i / 159
    const x = -423 - 24 * t + 6 * sin(t * PI)
    const z = -238 + 260 * t
    for (let j = 0; j < 3; j++)
      lump(x + j * 2.7, -0.36, z, 2.1, 1.36 + 1.1 * rand(), 2.3, pick(basalt))
  }
  for (let i = 0; i < 32; i++) {
    const x = -451 + rand() * 12,
      z = -209 + rand() * 138
    const h = 11 + rand() * 11
    block(x, 0, z, 2.7, 1.1, 7.8, 0xeaeae0)
    block(x, 1.1, z, 2.3, 1.2, 4.1, pick([0x4583a0, cream, 0xe6e1d6]))
    branch(V(x, 2, z), V(x, h, z), 0.25, 0.23, 0xfffcf4)
    block(x, h * 0.68, z, 2.5, 0.13, 0.13, 0xebe6d9)
  }
  for (const x of [-421, -480]) {
    const z = x === -421 ? -242 : -270
    const c = x === -421 ? 0xb44333 : 0x288057
    branch(V(x, 0, z), V(x, 6, z), 0.39, 0.28, cream)
    block(x, 5.4, z, 1.42, 1.7, 1.42, c)
  }
  flush()

  // A few longboards in the shade and low timber racks at the beach access.
  function rack(x, z, yaw) {
    shade(x, z, 2.52, 0.7)
    const y = terrain(x, z)
    for (const s of [-1, 1]) {
      const o = V(x + s * 0.96 * cos(yaw), y - 0.35, z + s * 0.96 * sin(yaw))
      branch(o, o.clone().add(V(0, 1.86, 0)), 0.075, 0.063, bark)
      for (let j = 0; j < 4; j++)
        block(o.x, y + j * 0.31 + 0.3, o.z, 0.095, 0.08, 1.32, 0xa47444, yaw)
    }
    for (let j = 0; j < 4; j++) {
      const c = color([0x1da9aa, 0xf4cb54, 0xf28357, 0xffefd7][j])
      const center = V(x, y + 0.44 + j * 0.31, z)
      for (let k = 0; k < 18; k++) {
        const point = (n, h) => {
          const a = (2 * PI * n) / 18
          const u = 1.52 * cos(a),
            v = 0.36 * sin(a) - 0.34
          return center
            .clone()
            .add(
              V(u * cos(yaw) - v * sin(yaw), h + 0.11 * cos(a) ** 4, u * sin(yaw) + v * cos(yaw)),
            )
        }
        tri(point(k, 0.05), point(k + 1, 0.05), center, color(0xffedc4))
        tri(point(k, -0.04), point(k, 0.05), point(k + 1, 0.05), c)
        tri(point(k + 1, -0.04), point(k, -0.04), point(k + 1, 0.05), c)
      }
    }
  }
  rack(launch.x + 5.4, launch.z + 10, -0.2)
  rack(school.x, school.z, -0.5)
  rack(school.x - 3.3, school.z + 1.6, -0.5)
  // Small stone and bronze marker at the mapped memorial pin.
  const base = terrain(memorial.x, memorial.z)
  lump(memorial.x, base + 0.47, memorial.z, 1.3, 1.12, 1.11, 0x57534c, 1)
  block(memorial.x, base + 0.43, memorial.z - 0.98, 1.06, 0.75, 0.11, 0x795e38)
  shade(memorial.x, memorial.z, 2.1, 0.78)
  rack(6, 12, -0.78)
  flush(true)
  // Wind farm on the inland plain beyond the point. Keep the rotors in
  // one draw call and run them on the surf clock so that pause freezes them.
  const hubs = []
  for (let i = 0; i < 13; i++) {
    const x = 706 + i * 25
    const z = 310 - i * 22 + sin(i * 0.66) * 32
    const h = 68 - i * 2.7 + 3 * sin(i)
    const hub = V(x, h, z)
    branch(V(x, 0, z), hub, 1.8, 1, 0xf5f2e7)
    block(x, h - 1, z, 3.8, 2.4, 2.5, 0xf5f2e7)
    hubs.push(hub)
  }
  flush()
  const blade = new T.CylinderGeometry(0.13, 0.87, 14, 4).translate(0, 7, 0)
  const blades = new T.InstancedMesh(
    blade,
    new T.MeshBasicMaterial({ color: 0xfffdf0 }),
    hubs.length * 3,
  )
  scene.add(blades)
  const transform = new T.Object3D()
  blades.instanceMatrix.setUsage(T.DynamicDrawUsage)
  return (time) => {
    for (let i = 0; i < hubs.length; i++) {
      transform.position.copy(hubs[i])
      transform.position.x -= 1.4
      for (let j = 0; j < 3; j++) {
        transform.rotation.set(0, 0.86, i * 1.72 + (j * 2 * PI) / 3 + time * 0.67, 'YXZ')
        transform.updateMatrix()
        blades.setMatrixAt(i * 3 + j, transform.matrix)
      }
    }
    blades.instanceMatrix.needsUpdate = true
  }
}
