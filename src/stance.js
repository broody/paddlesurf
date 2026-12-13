import { MathUtils, Vector3 } from 'three'
import { deckHeight } from './board.js'

const { lerp, smoothstep } = MathUtils

// Left and right ankle marks in deck space. The nose is -Z. In a regular
// stance the left foot points diagonally forward and the right crosses the pad.
const marks = {
  paddle: [
    [-0.177, -0.024, 0.105],
    [0.177, 0.024, -0.105],
  ],
  stagger: [
    [-0.177, -0.024, 0.105],
    [0.105, 0.29, -0.76],
  ],
  drive: [
    [-0.115, -0.505, -0.57],
    [0.019, 0.135, -1.25],
  ],
  surf: [
    [-0.1, -0.295, -0.71],
    [-0.008, 0.405, -1.46],
  ],
  carve: [
    [-0.1, -0.295, -0.71],
    [-0.036, 0.6, -1.56],
  ],
  brake: [
    [-0.087, -0.11, -0.88],
    [-0.036, 0.6, -1.56],
  ],
}

export function newStance() {
  return {
    target: 'paddle',
    brace: 0,
    feet: marks.paddle.map(([x, z, yaw]) => ({ x, z, yaw, lift: 0 })),
    step: null,
  }
}

function destination(p, crossing) {
  const previous = p.stance.target
  if (p.mode !== 'ride') return p.pivot || crossing ? 'stagger' : 'paddle'
  // Use different thresholds on the way back so a small correction won't
  // repeatedly pick a foot up. A light carve only needs a shift of the hips.
  if (p.trim < (previous === 'brake' ? -0.28 : -0.48)) return 'brake'
  if (Math.abs(p.lean) > (previous === 'carve' ? 0.24 : 0.52) || p.trim < -0.19) return 'carve'
  if (p.trim > (previous === 'drive' ? 0.12 : 0.3)) return 'drive'
  return 'surf'
}

// Run at the simulation rate. Finish planting one foot before lifting the
// other, even when a turn is reversed or the player releases trim mid-step.
export function advanceStance(p, dt, crossing = false) {
  const stance = p.stance
  // Keep the last stance through the initial tumble. Reset the feet while
  // the rider is underwater, before climbing back onto the board.
  if (p.mode === 'fall' && p.t - p.down < 0.6) return
  if (p.mode === 'walk' || p.recovery) {
    if (stance.target !== 'paddle' || stance.step) p.stance = newStance()
    return
  }
  stance.brace =
    p.mode === 'ride'
      ? smoothstep(p.ride, 0, 3.8)
      : Math.max(0, stance.brace - dt * (p.paddle.phase ? 8 : 3.4))
  stance.target = destination(p, crossing)
  if (!stance.step) {
    // Take small alternating steps, keeping the other foot planted.
    const shift = p.mode === 'paddle' ? -Math.round(p.trim * 4) * 0.095 : 0
    const target = marks[stance.target].map(([x, z, yaw]) => [x, z + shift, yaw])
    const [front, back] = stance.feet
    const frontFirst =
      stance.target === 'paddle' ||
      (target[0][1] < front.z && back.z > 0.32 && back.z - target[0][1] < 0.94) ||
      target[1][1] - front.z > 0.93
    for (const index of frontFirst ? [0, 1] : [1, 0]) {
      const foot = stance.feet[index]
      const [x, z, yaw] = target[index]
      if (foot.x === x && foot.z === z && foot.yaw === yaw) continue
      const length = Math.hypot(x - foot.x, z - foot.z)
      stance.step = {
        index,
        start: { ...foot },
        x,
        z,
        yaw,
        time: 0,
        duration: 0.15 + length * 0.31,
        height: 0.038 + length * 0.096,
      }
      break
    }
  }
  const step = stance.step
  if (!step) return
  const foot = stance.feet[step.index]
  step.time += dt
  const phase = step.time / step.duration
  const travel = smoothstep(phase, 0.08, 0.92)
  foot.x = lerp(step.start.x, step.x, travel)
  foot.z = lerp(step.start.z, step.z, travel)
  foot.yaw = lerp(step.start.yaw, step.yaw, smoothstep(phase, 0, 0.94))
  foot.lift = step.height * Math.sin(Math.PI * Math.min(1, phase)) ** 2
  if (phase >= 1) {
    Object.assign(foot, { x: step.x, z: step.z, yaw: step.yaw, lift: 0 })
    stance.step = null
  }
}

// Hip motion is independent of the planted feet. Absorb the pitch of a
// swell through the legs and transfer pressure to the supporting foot.
export function stancePose(p, rotation, weight, tuckUnder = 0) {
  const [front, back] = p.stance.feet
  const surf = smoothstep(back.z - front.z, 0.12, 0.63)
  const turn = Math.abs(p.lean)
  const transfer = (front.lift - back.lift) * 0.93
  const pull =
    p.mode === 'paddle'
      ? Math.sin(Math.PI * smoothstep(p.paddle.phase, 0, 0.68)) * (1 - p.paddle.exit)
      : 0
  const stroke = pull * p.paddle.side
  const pitch = rotation.x
  const flex = Math.min(1, Math.abs(pitch) * 1.65)
  const breathe = Math.sin(p.t * 2.45) * 0.006
  const hip = new Vector3(
    -0.066 * surf +
      p.lean * (0.055 + 0.073 * surf) +
      0.045 * stroke +
      transfer * (1 - 0.7 * surf) +
      0.078 * rotation.z,
    0.843 -
      0.113 * tuckUnder -
      0.094 * surf -
      0.092 * turn * surf -
      0.056 * flex -
      0.047 * pull -
      0.04 * Math.abs(weight) +
      breathe -
      0.36 * (front.lift + back.lift),
    (front.z + back.z) * 0.5 +
      0.034 -
      0.146 * weight -
      (p.mode === 'paddle' ? 0.09 * p.trim : 0) +
      transfer -
      0.041 * pull +
      0.076 * pitch,
  )
  const yaw = -1.1 * surf - 0.099 * stroke - 0.115 * p.lean
  const legs = p.stance.feet.map((foot, i) => {
    const ankle = new Vector3(foot.x, deckHeight(foot.x, foot.z) + 0.072 + foot.lift, foot.z)
    const joint = new Vector3((i ? 1 : -1) * 0.099, 0, 0).applyAxisAngle(new Vector3(0, 1, 0), yaw)
    // Keep even the unloaded leg within reach when moving between marks.
    const horizontal = (hip.x + joint.x - ankle.x) ** 2 + (hip.z + joint.z - ankle.z) ** 2
    hip.y = Math.min(hip.y, ankle.y + Math.sqrt(Math.max(0, 0.816 ** 2 - horizontal)))
    return { ankle, joint }
  })
  return { hip, yaw, surf, legs }
}

// Two fixed-length bones meeting in the plane of the foot and hip. Keep
// the back knee tucked toward the front of the board through a carve.
export function solveKnee(hip, ankle, yaw, side, lean) {
  const axis = ankle.clone().sub(hip)
  const length = axis.length()
  axis.normalize()
  const thigh = 0.418,
    shin = 0.41
  const along = (thigh ** 2 - shin ** 2 + length ** 2) / (2 * length)
  const bend = new Vector3(
    -Math.sin(yaw) + side * 0.16 + lean * 0.33,
    0,
    -Math.cos(yaw) - (side > 0 ? 0.53 : 0.12),
  )
  bend.addScaledVector(axis, -bend.dot(axis)).normalize()
  return hip
    .clone()
    .addScaledVector(axis, along)
    .addScaledVector(bend, Math.sqrt(Math.max(0, thigh ** 2 - along ** 2)))
}
