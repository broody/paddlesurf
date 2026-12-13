import { Vector3 } from 'three'
import { seaDistance } from './bay.js'
import { boardOffset } from './board.js'
import { clamp, cos, mix, sin, smooth, PI, remount } from './surf.js'

const V = (...xyz) => new Vector3(...xyz)
const arc = (t) => sin(PI * t)

// The first half follows the shoreline so a player can stop or turn back.
// After push-off the board glides independently of the walking animation.
export function launchPose(p, waterline) {
  const w = p.wet
  const depth = seaDistance(p.x, p.z)
  const lower = w ? 1 : smooth(-0.88, 1.3, depth)
  const bend = lower * (1 - smooth(0.1, 0.98, w))
  const gait = clamp(Math.abs(p.v) / 1.8) * (w ? 0 : 1 - smooth(-0.3, 1.3, depth))
  const stride = sin(p.step) * gait
  const bob = 0.023 * cos(2 * p.step) * gait
  const transfer = smooth(0.07, 0.73, w)
  const press = arc(transfer)
  const settle = arc(smooth(0.57, 1, w))
  const tilt = 1 - smooth(0.09, 0.94, lower)
  const board = V(
    (-0.278 - 0.305 * smooth(0, 0.72, lower)) * (1 - transfer),
    mix(0.79 + bob, boardOffset + waterline, lower) - 0.03 * press + 0.017 * settle,
    (-0.055 + 0.018 * stride) * tilt - 0.17 * bend,
  )
  const hip = V(-0.09 * bend - 0.1 * press, 0.866 + bob - 0.35 * lower, 0.015 + 0.09 * lower)
  hip.y += waterline * lower * 0.55 + 0.08 * press - 0.055 * settle
  return {
    hip,
    stride,
    board,
    bend,
    pitch: (0.065 + 0.017 * stride) * tilt + 0.044 * press - 0.015 * settle,
    roll: 1.51 * tilt + 0.096 * press - 0.051 * settle,
    stand: smooth(0.2, 1, w),
    feet: [-1, 1].map((s) => {
      const step = s < 0 ? smooth(0, 0.39, w) : smooth(0.39, 0.805, w)
      const lift = Math.max(0, -s * cos(p.step) * Math.sign(p.v)) * gait
      const ankle = V(s * 0.119, 0.072 + 0.125 * lift, 0.015 + 0.305 * stride * s)
      ankle.z += s * lower * 0.115 + (s > 0 ? 0.26 * transfer : 0)
      ankle.y -= waterline * w
      return { step, ankle, lift: 0.19 * arc(step), pitch: -0.39 * lift - 0.52 * arc(step) }
    }),
  }
}

// A thrown rider has momentum. On the return he pulls on the rails, climbs
// to his knees, then brings the feet under him one at a time.
export function recoveryPose(p, stance) {
  const t = p.recovery.clock
  const forward = p.pearl || p.recovery.forward
  const backward = p.recovery.backward
  const flight = smooth(0, 0.57, t)
  const roll = smooth(0, 0.46, t) * (1 - smooth(0.54, 0.93, t))
  const surface = smooth(0.65, 1.12, t)
  const haul = smooth(1.02, 1.64, t)
  const kneel = smooth(1.36, 1.78, t)
  const stand = smooth(2.27, remount.ready, t)
  const brace = smooth(0.55, 1.07, t) * (1 - smooth(1.71, 2.39, t))
  const loose = smooth(0.14, 0.56, t) * (1 - smooth(1.03, 1.66, t))
  const hip = stance.hip
    .clone()
    .lerp(V(0.85, -0.65, forward ? -1.12 : backward ? 0.95 : 0.08), flight)
  hip.y += 0.14 * arc(flight)
  hip.lerp(V(0.65, -0.265, 0.15), surface).lerp(V(0.12, 0.315, 0.13), haul)
  hip.lerp(V(0, 0.49, 0.05), kneel)
  hip.x -= 0.074 * arc(smooth(1.96, 2.52, t))
  hip.y += 0.075 * smooth(1.87, 2.16, t)
  hip.lerp(stance.hip, stand)
  const tuck = smooth(0.25, 0.58, t)
  return {
    hip,
    brace,
    tuck,
    stand,
    pitch: (forward ? -1.58 : backward ? 1.49 : -0.28) * roll,
    roll: (forward || backward ? -0.47 : -1.52) * roll,
    boardX: -0.23 * loose,
    boardPitch: (forward ? -0.48 : backward ? 0.45 : 0.13) * roll,
    boardRoll: 0.47 * loose * sin(7 * t) - 0.135 * arc(haul) + 0.047 * arc(kneel),
    hinge: -0.31 - 0.82 * smooth(0.99, 1.48, t) + 0.5 * smooth(1.82, 2.19, t),
    reach: 0.65 * arc(smooth(0.67, 1.53, t)),
    feet: [-1, 1].map((s, i) => {
      const climb = s < 0 ? smooth(1.17, 1.62, t) : smooth(1.43, remount.kneeling, t)
      const step = s < 0 ? smooth(remount.kneeling, 2.18, t) : smooth(2.18, 2.49, t)
      const ankle = hip.clone().add(V(0.15 + 0.13 * s, -0.5, 0.47 + 0.06 * s))
      ankle.lerp(V(s * 0.154, 0.147, 0.492), climb)
      ankle.y += 0.22 * arc(climb)
      ankle.lerp(stance.legs[i].ankle, step)
      ankle.y += 0.125 * arc(step)
      return { ankle, pitch: -(1.15 + 1.6 * climb) * (1 - step), step }
    }),
  }
}
