import * as T from 'three'
import { leashLength, sin, smooth, surface } from './surf.js'

// One flexible cord, attached to the moving plug and ankle cuff. Build the
// short overlapping segments in world space so the hull can roll independently.
export function leash(scene, board, shin) {
  const plug = board.getObjectByName('leashPlug')
  const count = 42
  const cord = new T.InstancedMesh(
    new T.CylinderGeometry(0.011, 0.011, 1, 7),
    new T.MeshStandardMaterial({ color: 0xff5d16, emissive: 0x7d2104 }),
    count,
  )
  cord.frustumCulled = false
  cord.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(cord)
  const points = Array.from({ length: 7 }, () => new T.Vector3())
  const path = new T.CatmullRomCurve3(points)
  const start = new T.Vector3()
  const end = new T.Vector3()
  const delta = new T.Vector3()
  const up = new T.Vector3(0, 1, 0)
  const segment = new T.Object3D()
  const grip = new T.Vector3()

  return (p, floating, hand) => {
    cord.visible = p.wet > 0
    if (!cord.visible) return
    const [tail, , , , , , cuff] = points
    plug.getWorldPosition(tail)
    shin.localToWorld(cuff.set(0.036, 0.34, 0.025))
    const slack = 1 - smooth(1.3, leashLength, tail.distanceTo(cuff))
    const pulling = floating * (p.recovery?.pull ?? 0)
    const swimmer = p.recovery?.swimmer
    const facing = floating ? Math.atan2(p.x - swimmer.x, swimmer.z - p.z) : 0
    if (pulling) hand.getWorldPosition(grip)
    for (let i = 1; i < 6; i++) {
      const t = i / 6
      const pt = points[i].lerpVectors(tail, cuff, t)
      const bow = sin(Math.PI * t)
      const side = slack * bow * (0.53 + 0.06 * sin(3 * p.t + 5 * t))
      pt.x += side * Math.cos(p.yaw)
      pt.z += side * sin(p.yaw) + slack * bow * 0.48 * Math.cos(p.yaw)
      // Route the wet end outside the right shoulder and down to the cuff.
      // Otherwise the floating portion can pass through the swimmer's back.
      if (floating && i >= 3) {
        const across = (pt.x - swimmer.x) * Math.cos(facing) + (pt.z - swimmer.z) * sin(facing)
        const offset = Math.max(0, 0.44 - across) * floating * (i === 3 ? 0.65 : 1)
        pt.x += offset * Math.cos(facing)
        pt.z += offset * sin(facing)
      }
      const water = surface(pt.x, pt.z, p.t, p.bigDay)
      pt.y = Math.max(pt.y - 0.24 * bow, water + 0.022)
      if (i === 5) pt.y -= 0.22 * floating
      if (pulling) {
        if (i <= 4) delta.lerpVectors(tail, grip, i / 4)
        else delta.lerpVectors(pt, cuff, 0.25)
        if (i < 4) delta.y = Math.max(water + 0.022, delta.y)
        pt.lerp(delta, pulling)
      }
    }
    start.copy(tail)
    for (let i = 0; i < count; i++) {
      path.getPoint((i + 1) / count, end)
      delta.subVectors(end, start)
      segment.position.lerpVectors(start, end, 0.5)
      segment.scale.y = delta.length() + 0.006
      segment.quaternion.setFromUnitVectors(up, delta.normalize())
      segment.updateMatrix()
      cord.setMatrixAt(i, segment.matrix)
      start.copy(end)
    }
    cord.instanceMatrix.needsUpdate = true
  }
}
