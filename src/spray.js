import * as T from 'three'
import { cos, sin, clamp, surface, remount, launchDuration } from './surf.js'

export function spray(scene) {
  const count = 280
  const g = new T.BufferGeometry()
  const points = new T.BufferAttribute(new Float32Array(count * 3), 3)
  g.setAttribute('position', points)
  const mat = new T.PointsMaterial({
    color: 0xe5ffff,
    size: 0.028,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
  })
  const droplets = new T.Points(g, mat)
  droplets.frustumCulled = false
  droplets.renderOrder = 2
  scene.add(droplets)
  const rand = Array.from({ length: count }, () => [Math.random(), Math.random(), Math.random()])
  const entry = new T.BufferGeometry()
  const drops = new T.BufferAttribute(new Float32Array(58 * 3), 3)
  entry.setAttribute('position', drops)
  const spray = new T.Points(
    entry,
    new T.PointsMaterial({
      color: 0xf2ffff,
      size: 0.025,
      transparent: true,
      opacity: 0.91,
      depthWrite: false,
    }),
  )
  spray.frustumCulled = false
  spray.renderOrder = 2
  scene.add(spray)
  return (p) => {
    let { blade, contact } = p.paddle
    const r = p.recovery
    if (r?.phase === 'retrieve') {
      const { x, z } = r.swimmer
      const yaw = Math.atan2(p.x - x, z - p.z)
      const side = Math.sign(cos(r.stroke))
      const across = side * (0.34 - 0.21 * r.pull)
      blade = {
        x: x + across * cos(yaw) + 0.55 * sin(yaw),
        z: z + across * sin(yaw) - 0.55 * cos(yaw),
      }
      contact = (r.swim + 0.42 * r.pull) * cos(r.stroke) ** 4
    }
    spray.visible = contact > 0.01
    if (spray.visible) {
      const level = surface(blade.x, blade.z, p.t, p.bigDay)
      for (let i = 0; i < drops.count; i++) {
        const [u, v, w] = rand[i]
        const life = (p.t * 4 + u) % 1
        const reach = 0.09 + life * v * 0.23
        const lift = 0.12 * contact * w * 4 * life * (1 - life)
        drops.setXYZ(
          i,
          blade.x + cos(6.28 * v) * reach,
          level + lift,
          blade.z + sin(6.28 * v) * reach,
        )
      }
      drops.needsUpdate = true
    }
    const age = p.recovery ? p.t - p.down : 0
    const launch = p.mode === 'paddle' && p.wet < 1
    const impact = age >= remount.impact && age < remount.impact + 0.79
    const climb = p.recovery?.clock ?? 0
    const pull = climb >= 1.21 && climb < 1.72
    const strength = clamp(p.v / 7)
    droplets.visible = launch || impact || pull || (p.wet === 1 && strength > 0.15)
    if (!droplets.visible) return
    // Keep the splash at the point of impact while the board spins away.
    const yaw = impact ? p.recovery.yaw : p.yaw
    const sx = sin(yaw),
      cz = cos(yaw)
    for (let i = 0; i < count; i++) {
      const [u, v, w] = rand[i]
      const side = i % 2 ? 1 : -1
      const amount = strength * (1 - p.lean * side * 0.75)
      let life, across, along, peak
      if (impact || pull) {
        life = (impact ? (age - remount.impact) / 0.67 : (climb - 1.21) / 0.43) - u * 0.17
        const reach = (impact ? 1.21 : 0.47) * life
        across = (impact ? 0.89 : 0.46) + sin(w * 6.28) * reach
        along =
          (impact && (p.pearl || p.recovery.forward)
            ? -1.14
            : impact && p.recovery.backward
              ? 0.95
              : 0.04) +
          cos(w * 6.28) * reach
        peak = impact ? 1.24 : 0.33
      } else if (launch) {
        // First the hull slaps the shallows, then the back foot pushes off.
        const push = i % 3 === 0
        life = ((p.wet - (push ? 0.38 : 0)) * launchDuration) / 0.34 - u * 0.18
        across = push ? 0.14 + sin(w * 6.28) * life * 0.32 : -0.58 + side * (0.32 + life * 0.31)
        along = (push ? 0.26 + w * 0.24 : w * 1.95 - 1.13) + life * 0.48
        peak = push ? 0.24 : 0.16
      } else {
        life = (u + p.t * (1.9 + w)) % 1
        across = side * (0.35 + life * (0.36 + v) * amount)
        along = w * 1.65 - 0.96 + life * p.v * 0.38
        peak = amount * amount * 0.38
      }
      if (life <= 0 || life >= 1) {
        points.setXYZ(i, 0, -20, 0)
        continue
      }
      const x = (impact ? p.recovery.x : p.x) + across * cz - along * sx,
        z = (impact ? p.recovery.z : p.z) + across * sx + along * cz
      const height = peak * 4 * life * (1 - life) * v
      points.setXYZ(i, x, surface(x, z, p.t, p.bigDay) + height - 0.018, z)
    }
    points.needsUpdate = true
  }
}
