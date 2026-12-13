import * as T from 'three'
import { clamp, smooth } from './surf.js'

const resolution = 512
export const wakeWidth = 80
const scale = resolution / wakeWidth
const lifetime = 2.15

// Paint foam density in world XZ. The ocean shader carries it over the
// moving surface, including sections of a carve left behind the board.
export function wakeMap() {
  const pixels = new Uint8Array(resolution * resolution)
  const texture = new T.DataTexture(pixels, resolution, resolution, T.RedFormat)
  texture.magFilter = texture.minFilter = T.LinearFilter
  texture.needsUpdate = true
  const origin = new T.Vector2()
  const marks = []
  let previous,
    last = -Infinity,
    dirty = false

  function emit(a, time, tail, width) {
    if (a.mode !== 'ride' || a.v < 1) return
    const sx = Math.sin(a.yaw),
      cz = Math.cos(a.yaw)
    marks.push({
      x: a.x - sx * tail,
      z: a.z + cz * tail,
      sx,
      cz,
      width,
      lean: a.lean,
      strength: clamp(a.v / 6.4, 0.3, 1.18),
      time,
    })
  }
  function record(p, surfers) {
    if (previous !== p || p.t < last) {
      marks.length = 0
      last = -Infinity
      previous = p
    }
    if (p.t - last < 1 / 30 - 1e-6) return
    last = p.t
    emit(p, p.t, 0.68, 0.32)
    for (const a of surfers) emit(a, p.t, a.long ? 0.71 : 0.48, a.long ? 0.26 : 0.21)
    let expired = 0
    while (expired < marks.length && p.t - marks[expired].time >= lifetime) expired++
    if (expired) marks.splice(0, expired)
  }

  function dab(x, z, radius, strength) {
    const cx = (x - origin.x) * scale - 0.5
    const cy = (z - origin.y) * scale - 0.5
    const r = radius * scale,
      inv = 1 / (r * r)
    const x0 = Math.max(0, Math.ceil(cx - r)),
      x1 = Math.min(resolution - 1, cx + r)
    const y0 = Math.max(0, Math.ceil(cy - r)),
      y1 = Math.min(resolution - 1, cy + r)
    for (let j = y0; j <= y1; j++) {
      const row = j * resolution
      const lift = 1 - (j - cy) ** 2 * inv
      for (let i = x0; i <= x1; i++) {
        const d = lift - (i - cx) ** 2 * inv
        if (d > 0) pixels[row + i] = Math.max(pixels[row + i], Math.min(255, strength * d * d))
      }
    }
  }

  function draw(p) {
    if (!dirty && !marks.length) return
    pixels.fill(0)
    dirty = marks.length > 0
    // Snap to texels so the foam stays put as the camera moves.
    origin.set(
      (Math.floor(p.x * scale) - resolution / 2) / scale,
      (Math.floor(p.z * scale) - resolution / 2) / scale,
    )
    for (const m of marks) {
      const range = Math.max(Math.abs(m.x - p.x), Math.abs(m.z - p.z))
      if (range > 37) continue
      const age = p.t - m.time
      const amount = (1 - smooth(0.17, lifetime, age)) * m.strength * (1 - smooth(28, 37, range))
      const spread = m.width + age * (0.61 + 0.24 * m.strength)
      dab(m.x, m.z, 0.45 + spread * 0.85, 132 * amount)
      for (const side of [-1, 1]) {
        const load = 1 - side * m.lean * 0.55
        const reach = side * spread * load
        dab(m.x + reach * m.cz, m.z + reach * m.sx, 0.36 + age * 0.48, 320 * amount * load)
      }
    }
    texture.needsUpdate = true
  }
  return { texture, origin, record, draw }
}
