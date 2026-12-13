import { Vector3, MathUtils } from 'three'

const V = (x, y, z) => new Vector3(x, y, z)
const { smoothstep, lerp } = MathUtils
export const paddleLength = 1.92
export const shaftGrip = 0.595
export const fullPull = 0.205
// A deep catch, exit and change of hands takes about one second.
const beatMin = 0.78,
  beatMax = 1.16
export const fullRhythm = 5
export const rhythmBonus = (a) => Math.max(0, a.rhythm - 1) * (0.12 / (fullRhythm - 1))

// Board-local metres. Negative Z is toward the nose. Each pose specifies the
// T-grip, blade X/Z and the torso pitch and twist. Blade depth follows from
// the rigid shaft length. The left stroke mirrors the right stroke.
const rest = [-0.314, 1.175, -0.455, 1.34, -0.08, -0.14, 0.05]
// A front catch spears in near the nose. A sweep traces a wider arc
// around the rail, sacrificing forward drive for leverage.
const frontStroke = [
  [0, rest],
  [0.09, [-0.16, 1.48, -0.52, 1.13, -0.94, -0.24, 0.26]],
  [0.16, [-0.04, 1.39, -0.565, 0.69, -1.41, -0.399, 0.44]],
  [0.25, [0.02, 1.34, -0.55, 0.56, -1.23, -0.38, 0.4]],
  [0.4, [0.035, 1.34, -0.55, 0.53, -0.7, -0.28, 0.13]],
  [0.56, [0.01, 1.31, -0.45, 0.55, -0.08, -0.21, -0.12]],
  [0.64, [-0.03, 1.31, -0.42, 0.62, 0.22, -0.17, -0.24]],
]
const sweepStroke = [
  [0, rest],
  [0.09, [-0.16, 1.41, -0.49, 1.17, -0.73, -0.22, 0.2]],
  [0.16, [-0.03, 1.39, -0.53, 0.92, -1.05, -0.25, 0.26]],
  [0.25, [0.024, 1.28, -0.53, 1.01, -0.84, -0.29, 0.25]],
  [0.4, [0.07, 1.2, -0.47, 1.13, -0.26, -0.29, 0.08]],
  [0.56, [0.03, 1.19, -0.41, 1.01, 0.26, -0.2, -0.19]],
  [0.64, [-0.02, 1.21, -0.37, 0.84, 0.49, -0.16, -0.27]],
]
// Keep the blade up and ahead of the feet between pulls. Returning to
// the low resting grip on both sides would reverse the blade twice.
const raised = [-0.165, 1.45, -0.384, 1.055, -1.344, -0.214, 0.19]
// Rotate the shaft through the front, at a constant length. Interpolating
// the two tip positions linearly would dip the blade into the water.
const angleOf = ([x, , z, bx, bz]) => Math.atan2(bx - x, z - bz)
function handoff(t, relaxed) {
  const u = smoothstep(t, 0, 1)
  const lift = Math.sin(t * Math.PI) ** 2
  const from = raised.map((value, i) => lerp(value, rest[i], relaxed))
  const x = lerp(from[0], -raised[0], u)
  const y = lerp(from[1], raised[1], u) + 0.06 * lift
  const z = lerp(from[2], raised[2], u) + (0.044 * relaxed - 0.025) * lift
  const pitch = lerp(from[5], raised[5], u) + (0.024 - 0.028 * relaxed) * lift
  const twist = lerp(from[6], -raised[6], u)
  const angle = lerp(lerp(angleOf(raised), angleOf(rest), relaxed), -angleOf(raised), u)
  const tipHeight = lerp(0.31, 0.27, relaxed * (1 - u)) - 0.07 * lift
  const radius = Math.sqrt(paddleLength ** 2 - (y - tipHeight) ** 2)
  return [x, y, z, x + radius * Math.sin(angle), z - radius * Math.cos(angle), pitch, twist]
}
const highStart = (path) => [[0, raised], ...path.slice(2)]
const highFront = highStart(frontStroke)
const highSweep = highStart(sweepStroke)

// Cubic interpolation with zero velocity at the ends for a clean stop at rest.
function sample(path, phase) {
  let i = 1
  while (i < path.length - 1 && path[i][0] < phase) i++
  const [a, A] = path[i - 1],
    [b, B] = path[i]
  const [c, C] = path[Math.max(0, i - 2)],
    [d, D] = path[Math.min(path.length - 1, i + 1)]
  const t = (phase - a) / (b - a)
  return A.map((x, j) => {
    const start = i === 1 ? 0 : ((B[j] - C[j]) * (b - a)) / (b - c)
    const end = i === path.length - 1 ? 0 : ((D[j] - x) * (b - a)) / (d - a)
    return lerp(x, B[j], t * t * (3 - 2 * t)) + t * (1 - t) * ((1 - t) * start - t * end)
  })
}

// Match the grip to the actual steps as the feet move along the pad.
function paddleShift(p) {
  const [left, right] = p.stance.feet
  return (left.z + right.z) * 0.5 - 0.09 * p.trim
}

export function paddlePose(p, recovery = 0) {
  const { phase, side, swap } = p.paddle
  const ride = p.mode === 'ride' ? smoothstep(p.ride, 0, 3.8) : recovery
  const { front, exit, idle } = p.paddle
  const path = front ? highFront : highSweep
  const relaxed = smoothstep(idle, 0.09, 0.64)
  const values = swap ? handoff(swap, relaxed) : sample(path, Math.min(0.64, phase))
  if (!swap && relaxed) {
    const low = sample(front ? frontStroke : sweepStroke, Math.min(0.64, phase))
    for (let i = 0; i < values.length; i++) values[i] = lerp(values[i], low[i], relaxed)
    if (phase < 0.09) {
      const start = handoff(0, relaxed)
      const f = 1 - smoothstep(phase, 0, 0.09)
      for (const i of [3, 4]) values[i] += f * (start[i] - lerp(raised[i], rest[i], relaxed))
    }
  }
  if (exit) {
    // Lift from the actual release point, clearing the rail on the way forward.
    const lift = smoothstep(phase, 0.07, 0.21) * Math.sin(Math.PI * exit) ** 2
    for (let i = 0; i < values.length; i++)
      values[i] = lerp(values[i], raised[i], smoothstep(exit, 0, 1))
    values[1] += 0.12 * lift
    values[3] += 0.26 * lift
  }
  const brace = [-0.27, 1.115, -0.49, 1.355, 0.02, -0.26, -0.16]
  const [x, y, z, bx, bz, pitch, twist] = values.map((v, i) => lerp(v, brace[i], ride))
  const offset = p.mode === 'paddle' ? paddleShift(p) : 0
  const grip = V(x * side + p.lean * 0.075, y, z + offset)
  const tip = V(
    bx * side,
    y - Math.sqrt(paddleLength ** 2 - (bx * side - grip.x) ** 2 - (bz - z) ** 2),
    bz + offset,
  )
  const axis = tip.clone().sub(grip).normalize()
  // The hand leaving the T takes the shaft first. The other hand slides
  // up to replace it, passing outside the shaft while both hands are close.
  const hands = [-1, 1].map((s) => {
    const lower = s === side
    const f = lower ? smoothstep(swap, 0.05, 0.79) : smoothstep(swap, 0.21, 0.95)
    // Finish regripping if the wave picks us up during a handoff.
    const along = lerp(
      lerp(lower ? shaftGrip : 0, lower ? 0 : shaftGrip, f),
      lower ? shaftGrip : 0,
      ride,
    )
    const hand = grip.clone().addScaledVector(axis, along)
    if (lower) {
      const release = Math.sin(Math.PI * f) * (1 - ride)
      hand.x += s * 0.15 * release
      hand.z += 0.04 * release
    }
    return { hand, lower: along / shaftGrip }
  })
  return { grip, tip, hands, pitch, twist: side * twist, ride }
}

export function solveElbow(shoulder, hand, side, lower, carry = 0, brace = null) {
  const axis = hand.clone().sub(shoulder)
  const distance = axis.length()
  axis.normalize()
  const upper = 0.318,
    fore = 0.343
  const along = (upper ** 2 - fore ** 2 + distance ** 2) / (2 * distance)
  const radius = Math.sqrt(Math.max(0, upper ** 2 - along ** 2))
  // Bend out and down with the top arm. Let the pulling elbow trail the wrist.
  const bend = V(side * (0.99 - 0.3 * lower), -0.69 + lower * 0.52, 0.24 + lower * 0.76)
  if (brace) bend.applyQuaternion(brace)
  if (carry) bend.lerp(V(side, 0, 0.44), carry)
  bend.addScaledVector(axis, -bend.dot(axis)).normalize()
  return shoulder.clone().addScaledVector(axis, along).addScaledVector(bend, radius)
}

export function newPaddle() {
  return {
    side: 1,
    phase: 0,
    swap: 0,
    exit: 0,
    idle: 1,
    strokes: 0,
    key: null,
    previous: null,
    held: 0,
    queued: null,
    front: false,
    contact: 0,
    depth: 0,
    blade: null,
    work: 0,
    rhythm: 0,
    beat: -Infinity,
    beatSide: 0,
    lastFull: -Infinity,
    lastPull: -Infinity,
  }
}
// Score the submerged work once, even if the player holds at the hip.
// The bonus affects propulsion only, never the work needed for a full pull.
export function recordPull(p, force, dt) {
  const a = p.paddle
  if (p.power <= 0.03) return
  a.lastPull = p.t
  const previous = a.work
  a.work += dt * force * smoothstep(a.depth, 0.04, 0.28)
  if (a.work < fullPull) return
  a.lastFull = p.t
  if (!a.front || previous >= fullPull) return
  const interval = p.t - a.beat
  const onBeat = a.side !== a.beatSide && interval >= beatMin && interval <= beatMax
  a.rhythm = onBeat ? Math.min(fullRhythm, a.rhythm + 1) : 1
  a.beat = p.t
  a.beatSide = a.side
}

export function strokeCue(p) {
  const a = p.paddle
  if (p.pivot) return 'Turning'
  if (a.swap) return 'Switching'
  if (a.exit && a.work < fullPull && !a.key.startsWith('pivot')) return 'Short'
  if (!a.phase || a.exit) return 'Alternate'
  if (a.phase >= 0.64 || a.work >= fullPull) return 'Release'
  return a.contact > 0 ? 'Pull' : 'Reach'
}

const strokes = {
  frontLeft: [-1, true],
  frontRight: [1, true],
  left: [-1, false],
  right: [1, false],
  pivotLeft: [-1, false],
  pivotRight: [1, false],
}
const paddleKeys = ['frontLeft', 'frontRight', 'left', 'right']

// One press is one stroke. A new side can be requested while the old
// blade is coming out. Releasing during the reach cancels that plant.
export function advancePaddle(p, keys, dt) {
  const a = p.paddle
  if (p.pivot || p.t - a.beat > beatMax) a.rhythm = 0
  let key = a.previous && keys[a.previous] ? a.previous : null
  let held = 0
  for (let i = 0; i < paddleKeys.length; i++) {
    if (!keys[paddleKeys[i]]) continue
    held |= 1 << i
    if (!(a.held & (1 << i))) key = paddleKeys[i]
  }
  a.held = held
  if (p.pivot) key = p.spinDirection > 0 ? 'pivotLeft' : 'pivotRight'
  if (key !== a.previous) a.queued = key
  a.previous = key
  if (p.wet < 1 || p.recovery) return
  if (a.exit || (a.phase && a.key !== key)) {
    if (a.work < fullPull) a.rhythm = 0
    a.exit += dt / 0.18
    if (a.exit < 1) return
    a.idle = 0
    a.exit = 0
    a.phase = 0
    a.key = null
  }
  const swapStep = dt / (0.23 + 0.09 * smoothstep(a.idle, 0.09, 0.64))
  if (a.swap) {
    a.swap += swapStep
    if (a.swap < 1) return
    a.idle = 0
    a.swap = 0
    a.side *= -1
  }
  if (!a.phase) {
    if (!a.queued) {
      a.idle = Math.min(1, a.idle + dt)
      return
    }
    const [side, front] = strokes[a.queued]
    if (!front || side === a.beatSide) a.rhythm = 0
    if (a.side !== side) {
      a.swap = swapStep
      return
    }
    a.key = a.queued
    a.queued = null
    a.front = front
    a.work = 0
    a.strokes++
  }
  a.phase = Math.min(0.64, a.phase + dt / (a.front ? 0.98 : 1.04))
}

// Transform the animated blade into world space using the same pitch and roll
// as the board. A crest can meet the blade slightly earlier than flat water.
export function bladeContact(p, rotation, height, water) {
  const a = p.paddle
  a.contact = 0
  a.blade = null
  a.depth = 0
  if (!a.phase || a.swap || a.exit) return 0
  const { tip, grip } = paddlePose(p)
  const origin = V(p.x, height, p.z)
  tip.applyEuler(rotation).add(origin)
  grip.applyEuler(rotation).add(origin)
  const level = water(tip.x, tip.z, p.t, p.bigDay)
  a.blade = tip.clone().lerp(grip, MathUtils.clamp((level - tip.y) / (grip.y - tip.y), 0, 0.24))
  a.depth = Math.max(0, level - tip.y)
  a.contact = smoothstep(a.depth, 0, 0.24)
  const drive = MathUtils.clamp((a.phase - 0.16) / 0.48, 0, 1)
  return drive === 1 ? 0 : Math.sin(Math.PI * drive) * a.contact
}
