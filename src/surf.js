import {
  bounds,
  launch,
  nearestBeach,
  rock,
  hmh,
  outside,
  shore,
  seaDistance,
  clearShore,
} from './bay.js'
import { Euler, Quaternion, Vector3 } from 'three'
import { boardLength, deckSamples } from './board.js'
import { newPaddle, advancePaddle, bladeContact, recordPull, rhythmBonus } from './paddle.js'
import { newStance, advanceStance } from './stance.js'
export const { sin, cos, abs, exp, PI, hypot, min, max } = Math
export const clamp = (x, l = 0, h = 1) => max(l, min(h, x))
export const mix = (a, b, f) => a + (b - a) * f
export function smooth(l, h, x) {
  const f = clamp((x - l) / (h - l))
  return f * f * (3 - 2 * f)
}
export const angle = (x) => Math.atan2(sin(x), cos(x))
export const sand = (x, z) =>
  -seaDistance(x, z) * 0.074 + 0.025 * sin(x * 1.6 + z) * smooth(0, 5, z)
export const bend = (x) => 0.103 * x + 1.35 * sin(0.095 * x)
export const period = 10,
  speed = 5.8,
  spacing = period * speed
// Keep the first big set (crest 11) just outside the outer reef at launch.
export const waveOrigin = 11 * spacing - 602
export const launchDuration = 0.74
export const remount = { impact: 0.38, reach: 1.02, kneeling: 1.88, ready: 2.88 }
export const leashLength = 3.05
export const crest = (x, t, i) => speed * t - spacing * i + bend(x) + waveOrigin
export const nextWave = (x, z, t) => Math.ceil((speed * t + bend(x) + waveOrigin - z) / spacing)
export const eta = (p, i = nextWave(p.x, p.z, p.t)) => (p.z - crest(p.x, p.t, i)) / speed
// Trough-to-crest targets in metres, shared with the water shader.
export const bigFaces = { inside: 10 * 0.3048, outside: 15 * 0.3048 }
export const pointEnergy = (x, z) => 1 - smooth(28, 114, hypot(x - hmh.x, (z - hmh.z + 21) * 0.77))
export const hugeSet = (i, bigDay) => !!bigDay && (i - 11) % 6 === 0
export const outerEnergy = (x, z) =>
  (1 - smooth(49, 102, abs(x - outside.x))) *
  smooth(11, 60, outside.z + 118 - z) *
  (1 - smooth(0, 65, outside.z - 14 - z))
export function faceHeight(x, z, i, bigDay = true) {
  const size = sin(i * 2.35)
  const point = pointEnergy(x, z)
  const outer = outerEnergy(x, z)
  const bay = 0.53 + 0.075 * size + 0.045 * cos(0.072 * x + i)
  const inside = bigDay ? bigFaces.inside + 0.075 * size : 1.72 + 0.12 * size
  const reef = bigDay
    ? bigFaces.outside + (hugeSet(i, bigDay) ? 0.1 : 0.08 * size - 0.02)
    : 1.94 + 0.2 * size
  return mix(mix(bay, inside, point), reef, outer)
}

// Each section pitches first near the point, then peels toward negative X.
export function breaker(x, t, i, bigDay = true) {
  const z = crest(x, t, i)
  const dx = x - outside.x
  const age = z - outside.z - 28 + 18 * Math.tanh(dx / 19) + 3 * sin(i * 2.35)
  const reef = smooth(-26, -13, dx) * (1 - smooth(40, 56, dx))
  const curl = reef * smooth(0, 10, age) * (1 - smooth(16, 25, age))
  const drop = smooth(7, 14, age)
  const crash = reef * smooth(11, 14, age) * (1 - smooth(17, 24, age))
  const scale = bigDay ? (hugeSet(i, bigDay) ? 1.04 : 1) : 0.75
  const reach = 5.9 * curl * scale
  return { z, age, curl, drop, crash, reach, scale }
}

export function breakingWaveAt(x, z, t, bigDay = true) {
  if (z > outside.z + 80 || z < outside.z - 10) return null
  const i = Math.round((speed * t + bend(x) + waveOrigin - z) / spacing)
  const section = breaker(x, t, i, bigDay)
  const d = z - section.z
  if (d < -1 || d > 8 || section.curl < 0.05) return null
  const { reach, drop, curl, crash, scale } = section
  const lip = drop > 0.73 && curl > 0.75 && abs(d - reach) < 0.88
  const whitewater = crash > 0.65 && d >= reach - 4.9 * scale * crash && d <= reach + 1.25 * crash
  return { ...section, d, impact: lip || whitewater }
}

export function surface(x, z, t, bigDay = true) {
  const i = Math.round((speed * t + bend(x) + waveOrigin - z) / spacing)
  const d = z - crest(x, t, i)
  const dist = seaDistance(x, z)
  const outer = outerEnergy(x, z - d)
  const w = mix(4.2, 3.65 + 1.5 * (1 - smooth(-5, 0, d)), outer)
  const peak = exp(-((d / w) ** 2))
  // Normalize for the trough and chop included in the measured face.
  const gain = bigDay ? mix(mix(0.855, 0.832, pointEnergy(x, z - d)), 0.824, outer) : 0.855
  const height = faceHeight(x, z - d, i, bigDay) * gain * smooth(0, 30, dist)
  const chop =
    0.07 * sin(z * 1.4 - t * 2 + 0.36 * x) * sin(0.7 * x + t) +
    0.055 * sin(z * 0.56 - t * 1.6 + x * 0.43) +
    0.055 * sin(z * 0.88 - t * 1.8 - x * 0.24)
  return (
    height * (peak - 0.2 * cos(0.2 * d - 1.6) * (1 - smooth(8, 24, abs(d)))) +
    chop * (0.49 + 0.51 * outer)
  )
}
const paddlePitch = (p) => 0.155 * p.trim + 0.07 * p.balance
// Water height at a single point misses the steep face under the rails.
// Fit the pitch along the hull, then raise the deck just enough to clear
// the highest water under its rotated footprint.
export function boardPose(p) {
  const sx = sin(p.yaw),
    cz = cos(p.yaw)
  const water = (x, z) => surface(p.x + x, p.z + z, p.t, p.bigDay)
  const delta = (x, z) => water(x, z) - water(-x, -z)
  const center = water(0, 0)
  const arm = boardLength * 0.416
  const slope = delta(sx * arm, -cz * arm) / (2 * arm)
  const cross = delta(cz * 0.38, sx * 0.38) / 0.76
  const climbing = p.mode === 'paddle' ? smooth(0.04, 0.44, slope) : 0
  // Fade the paddling pitch out as the rider plants the back foot.
  let trimPitch = 0
  if (p.mode === 'paddle') trimPitch = paddlePitch(p)
  if (p.mode === 'ride') trimPitch = p.takeoffPitch * (1 - smooth(0, 3.8, p.ride))
  if (p.recovery) trimPitch = p.recovery.pitch * (1 - smooth(0, 0.32, p.t - p.down))
  const pitch = clamp(Math.atan(slope) + 0.052 * climbing - trimPitch, -0.89, 0.92)
  const roll = clamp(Math.atan(cross * cos(pitch)), -0.6, 0.6) - p.lean * 0.18
  const rotation = new Euler(p.wet * pitch, -p.yaw, p.wet * roll, 'YXZ')
  let height = center + 0.102
  if (p.wet === 1) {
    const q = new Quaternion().setFromEuler(rotation)
    const v = new Vector3()
    for (const local of deckSamples) {
      v.copy(local).applyQuaternion(q)
      const clearance = 0.052 + 0.048 * climbing * clamp(-local.z)
      height = max(height, water(v.x, v.z) + clearance - v.y)
    }
  }
  // Apply the load after flotation so the nose can actually go under.
  rotation.x -= 0.38 * p.dive + 0.15 * p.noseLoad
  height -= 0.17 * p.dive + 0.07 * p.noseLoad
  if (p.mode === 'ride' || p.recovery) {
    const weight = rideWeight(p)
    rotation.x -= 0.081 * weight + 0.21 * smooth(0.72, 1, weight)
    rotation.x += 0.1 * smooth(0.68, 1, -p.trim)
    height -= 0.065 * smooth(0.77, 1, abs(weight))
  }
  return { rotation, height }
}
export function startOutside(bigDay = true) {
  return start(bigDay, outside)
}
export function start(bigDay = true, spot = launch) {
  return {
    bigDay,
    x: spot.x - (spot.beach ? 6 * sin(spot.yaw || 0) : 0),
    z: spot.z + (spot.beach ? 6 * cos(spot.yaw || 0) : 0),
    beach: spot.beach ? spot : launch,
    t: 0,
    yaw: spot.yaw || 0,
    v: 0,
    turn: 0,
    mode: spot.beach ? 'walk' : 'paddle',
    step: 0,
    paddle: newPaddle(),
    stance: newStance(),
    power: 0,
    lean: 0,
    ride: 0,
    trim: 0,
    balance: 0,
    tipping: 0,
    dive: 0,
    noseLoad: 0,
    trimLocked: false,
    caughtAt: 0,
    takeoffPitch: 0,
    pearl: false,
    recovery: null,
    best: 0,
    count: 0,
    notice: '',
    until: 0,
    spin: 0,
    wave: 0,
    stalled: 0,
    wet: spot.beach ? 0 : 1,
  }
}
// Positive trim is toward the nose. A carving rider loads the tail
// automatically, with room to shift farther using the back foot.
export function rideWeight(p) {
  if (p.recovery) return p.recovery.weight * (1 - smooth(0, 0.42, p.t - p.down))
  if (p.mode !== 'ride') return 0
  const stance = smooth(0, 3.8, p.ride)
  const takeoff = 0.19 * (1 - smooth(0.4, 1.15, p.t - p.caughtAt)) * (1 - tailLoad(p))
  return stance * clamp(p.trim + takeoff - 0.34 * abs(p.lean), -1, 1)
}
function endRide(p, fall = false, reason = '') {
  p.best = max(p.best, p.ride)
  if (fall) {
    const i = nextWave(p.x, p.z, p.t - period / 2)
    const wave = faceHeight(p.x, p.z, i, p.bigDay)
    const push = clamp(wave / bigFaces.outside) * (1 - smooth(6, 13, abs(eta(p, i) * speed)))
    const side = cos(p.yaw) >= 0 ? 1 : -1
    p.recovery = {
      clock: 0,
      phase: 'impact',
      x: p.x,
      z: p.z,
      swimmer: { x: p.x + 0.94 * side, z: p.z },
      looseYaw: side > 0 ? -0.5 - 1.27 * push : PI - 0.34,
      dx: -side * (0.68 + push * 0.5) + sin(p.yaw) * min(0.42, p.v * 0.08),
      dz: 0.62 + 3.76 * push,
      gap: 0,
      swim: 0,
      pull: 0,
      stroke: 0,
      yaw: p.yaw,
      lean: p.lean,
      weight: rideWeight(p),
      pitch: p.mode === 'paddle' ? paddlePitch(p) : 0,
      forward:
        reason === 'Too steep' ||
        reason === 'Pearled' ||
        reason === 'Nose buried' ||
        (p.balance > 0 && reason === 'Lost balance'),
      backward: p.balance < 0 && reason === 'Lost balance',
    }
  }
  const paddleFall = fall && p.mode === 'paddle'
  if (paddleFall) p.ride = 0
  p.tipping = 0
  p.noseLoad = 0
  p.trimLocked = true
  p.balance = 0
  p.trim = 0
  p.pearl = reason === 'Pearled'
  p.notice = paddleFall
    ? 'Wipeout  ·  ' + (reason || 'Hit by the lip')
    : (reason || (fall ? 'Wipeout' : 'Ride complete')) + '  ·  ' + Math.round(p.ride) + ' m'
  p.until = p.t + 3
  p.mode = fall ? 'fall' : 'paddle'
  p.v = fall ? 0 : 1.6
  p.down = p.t
  p.pivot = false
  p.power = 0
  const side = p.paddle.side
  p.paddle = newPaddle()
  p.paddle.side = side
}
export function surferContact(p, hard) {
  if (hard) return endRide(p, true, 'Board collision')
  p.v *= 0.72
  p.tipping = min(0.85, p.tipping + 0.43)
  p.notice = 'Board bump'
  p.until = p.t + 0.85
}
export function pivot(p) {
  if (p.mode !== 'paddle' || p.recovery || p.wet < 1 || p.pivot) return
  p.spin = cos(p.yaw) > 0 ? PI : 0
  p.pivot = true
  p.pivotStarted = false
  p.spinDirection = Math.sign(angle(p.spin - p.yaw))
}

// Predict the meeting point using both the paddler's speed and the swell's.
// The front of the board encounters the steep face ahead of the rider.
export function incomingSwell(p) {
  const heading = cos(p.yaw)
  if (p.mode !== 'paddle' || p.recovery || p.pivot || heading < 0.5) return null
  if (p.v < 0.6 && !(p.paddle.held && p.paddle.phase < 0.64)) return null
  const i = nextWave(p.x, p.z, p.t - 0.9)
  const d = p.z - crest(p.x, p.t, i)
  const closing = speed + p.v * heading
  if (d > 5.4 + 1.5 * closing) return null
  const travel = (p.v * d) / closing
  const size = faceHeight(p.x + sin(p.yaw) * travel, p.z - heading * travel, i, p.bigDay)
  if (size < 1.35) return null
  const tail = 0.17 + 0.13 * smooth(1.35, 4.5, size)
  return { d, tail, clear: d < 1.5, braced: p.trim <= -tail }
}

export function update(p, k, dt) {
  moveBoard(p, k, dt)
  const swell = incomingSwell(p)
  // A loaded nose plows into the rising face. Allow a brief correction
  // while it sinks, then let the loose board float up during the fall.
  const load = swell && swell.d < 5.4 && !swell.clear ? smooth(0, 0.12, p.trim + swell.tail) : 0
  p.dive = clamp(p.dive + dt * (load ? 3.8 * load : -4.5))
  if (p.dive >= 1) endRide(p, true, 'Nose buried')
  advanceStance(p, dt, !!swell)
}

// Signed position of the rider's projected mass along the pad. Pitch pushes
// it downhill. A moving hull tolerates more trim before the rail goes under.
export function gravity(p) {
  if (p.mode !== 'ride') return p.balance
  return mix(p.balance, rideWeight(p), smooth(0, 0.38, p.t - p.caughtAt))
}
export function balanceLimit(p) {
  if (p.mode === 'ride') return 0.9
  const limit = 0.57 + 0.63 * smooth(0.35, 3.55, p.v)
  // The staggered stance supports a short step back even on the first pull.
  return incomingSwell(p) ? max(limit, 0.57 + 0.39 * tailLoad(p)) : limit
}

function balanceBoard(p, pitch, dt) {
  const reach = p.paddle.front ? 0.12 : 0.065
  const load = 0.87 * p.trim - 0.79 * sin(pitch) + reach * p.power
  p.balance = mix(p.balance, load, 1 - exp(-11 * dt))
  const excess = abs(p.balance) - balanceLimit(p)
  p.tipping = clamp(p.tipping + dt * (excess > 0 ? 1.45 + excess * 3.1 : -3.2))
  if (p.tipping >= 1) endRide(p, true, 'Lost balance')
}

// A short step back lifts the nose. More tail pressure still brakes the ride.
const tailLoad = (p) => smooth(0, 0.36, -p.trim)

// The Kahalewai spit passes within 17 m of the practice line. Leave room
// for that run and end the ride before the board can touch shore.
export const takeoffClearance = 14

// Use the same projected load as the deck marker. During the approach,
// reach forward for glide. As the wave lifts the tail the target moves
// aft, earlier and farther on big faces. Distances are relative to the
// moving crest, so a faster board has more time to make that transition.
function approachTrim(p) {
  const i = nextWave(p.x, p.z, p.t - 0.18)
  const d = eta(p, i) * speed
  const size = faceHeight(p.x, p.z, i, p.bigDay)
  const slope = bend(p.x + 0.5) - bend(p.x - 0.5)
  const error = angle(p.yaw - PI - Math.atan(slope))
  const wall = smooth(1.3, 1.65, size)
  const steep = smooth(1.1, 3.4, size)
  const lift = 1 - smooth(3.2 + 2.8 * steep, 7.5 + 3.8 * steep, d)
  const target = mix(0.29, 0.23 - 0.27 * wall - 0.1 * steep, lift)
  const width = 0.23 - 0.055 * wall - 0.055 * lift * steep
  const offset = p.balance - target
  const fit = 1 - smooth(0.06, width + 0.17, abs(offset))
  // Allow another stroke to build speed before a steep takeoff.
  const lead = 3.2 + wall
  const approachDistance = speed * lead + 3
  const approaching =
    p.mode === 'paddle' &&
    !p.pivot &&
    !p.recovery &&
    p.wet === 1 &&
    (!p.count || i !== p.wave) &&
    abs(error) < 0.93 &&
    p.z > outside.z - 25 &&
    seaDistance(p.x, p.z) > takeoffClearance &&
    d > -0.65 &&
    d < approachDistance
  // Only a submerged stroke supplies thrust. A buried rail or dragging
  // tail wastes some of it. There is no passive push from moving the feet.
  const efficiency = approaching
    ? 1 +
      smooth(0, 3, approachDistance - d) *
        (0.13 * fit - 0.03 - 0.19 * smooth(width, 0.7, abs(offset)))
    : 1
  return {
    i,
    d,
    size,
    error,
    steep,
    wall,
    lift,
    target,
    width,
    offset,
    fit,
    approaching,
    lead,
    efficiency,
  }
}

export function takeoff(p, approach = approachTrim(p)) {
  const { i, d, size, error, steep, wall, lift, fit, offset, width } = approach
  const active = p.t - p.paddle.lastPull < 0.92
  const deep = active && p.t - p.paddle.lastFull < 1.12
  const breaking = breakingWaveAt(p.x, p.z, p.t, p.bigDay)?.curl > 0.26
  const drive = deep ? wall * smooth(2.5, 4.2, p.v + 4 * rhythmBonus(p.paddle)) : 0
  const base = 0.32 + 0.08 * steep
  const aligned = abs(error) < base + 0.39 * drive
  const support = wall * tailLoad(p)

  // A clean trim buys a slower entry. Momentum down the face can pay
  // for some trim error, but cannot rescue a submerged nose.
  const downFace = p.v * min(1, cos(error) / cos(base))
  const drag = smooth(width, 0.68, abs(offset))
  const minSpeed = mix(
    3.24 - 0.67 * steep - 0.61 * fit + 1.45 * drag,
    2.05 - 0.18 * steep - 0.25 * fit + 1.35 * smooth(0.42, 0.85, -p.trim),
    support,
  )
  const nose = lift * wall * smooth(0.11, 0.37, p.trim) * smooth(0.26, 0.56, p.balance)
  const diving = approach.approaching && nose >= 0.45
  const ready = deep && downFace > minSpeed && !diving && abs(p.balance) < balanceLimit(p)
  const cutoff = mix(mix(1.7 + 1.5 * steep, 0.55, drive), -0.15, support)
  const window = !breaking && d > cutoff && d < 4.2 + 2.25 * steep
  const late = breaking || (size > 1.3 && d > -0.65 && d < 0.75 * cutoff && p.trim > -0.32)
  const steepFace = !breaking && wall > 0.5 && d > 0.35 && d < 6.6 && !(window && ready)
  const canPowerThrough = !breaking && wall > 0 && abs(error) < base + 0.39 * wall
  return {
    ...approach,
    active,
    aligned,
    ready,
    late,
    window,
    steepFace,
    canPowerThrough,
    nose,
    diving,
    minSpeed,
  }
}

// The green band is best trim. Orange ends mark actual fall risk.
// Both the HUD and the ring on the board use this one reading.
export function balanceGuide(p, wave = takeoff(p), swell = incomingSwell(p)) {
  const weight = gravity(p)
  const limit = balanceLimit(p)
  let target = 0,
    width = min(0.35, limit * 0.55),
    phase = 'Balance'
  if (p.mode === 'ride') {
    const drop = 1 - smooth(0.3, 1.6, p.t - p.caughtAt)
    const carve = smooth(0.12, 0.75, abs(p.lean))
    target = mix(mix(0.21, -0.31, carve), p.reefRide ? -0.12 : 0.08, drop)
    width = 0.29 - 0.1 * drop
    phase = drop > 0.5 ? 'Drop' : carve > 0.45 ? 'Carve' : 'Glide'
  } else if (swell && !swell.clear) {
    phase = 'Brace'
    // The swell check uses foot position. Include the current pitch and reach
    // in the marker target so a correctly braced stance stays green.
    target = clamp(weight - p.trim - swell.tail - 0.13, -limit + 0.13, limit - 0.13)
    width = 0.13
  } else if (wave.approaching) {
    phase = wave.lift > 0.45 && wave.wall > 0.5 ? 'Lift' : 'Drive'
    target = wave.target
    width = wave.width
  }
  const danger = abs(weight) > limit * 0.86 || wave.diving
  return { weight, limit, target, width, phase, danger, onTarget: abs(weight - target) <= width }
}

// Reserve some cord for the submerged leg and the vertical drop.
function towSwimmer(p) {
  const swimmer = p.recovery.swimmer
  const dx = p.x - sin(p.yaw) * boardLength * 0.485 - swimmer.x
  const dz = p.z + cos(p.yaw) * boardLength * 0.485 - swimmer.z
  const tow = max(0, 1 - (leashLength - 0.55) / hypot(dx, dz))
  swimmer.x += dx * tow
  swimmer.z += dz * tow
}

// Keep p.x and p.z on the hull. Only the rider leaves it.
// Pause the climb animation at the surface until the rail is within reach.
function recover(p, k, dt) {
  const r = p.recovery
  const age = p.t - p.down
  const swimmer = r.swimmer
  p.lean = r.lean * (1 - smooth(0, 0.48, age))
  p.turn = 0
  if (r.phase === 'impact') {
    r.clock = min(age, remount.reach)
    const drift = smooth(0.42, 1.65, age)
    p.yaw = r.yaw + angle(r.looseYaw - r.yaw) * smooth(0.54, 1.63, age)
    p.x = r.x + r.dx * drift
    p.z = r.z + r.dz * drift
    keepAfloat(p)
    towSwimmer(p)
    if (age < 1.65) return
    r.phase = 'retrieve'
  }
  const active = r.phase === 'retrieve' && !p.trimLocked
  const swim = active && k.up
  const pull = active && !swim && k.back
  r.swim = mix(r.swim, swim ? 1 : 0, 1 - exp(-10 * dt))
  r.pull = mix(r.pull, pull ? 1 : 0, 1 - exp(-10 * dt))
  r.stroke += dt * (swim || pull ? 6.4 : 1.85)
  if (r.phase === 'retrieve') {
    // Another crest can pick up the loose board if the rider waits.
    const surge = smooth(0.65, 3.3, surface(p.x, p.z, p.t, p.bigDay)) * smooth(3, 5, age)
    if (surge) {
      p.z += dt * surge * 1.65
      keepAfloat(p)
      towSwimmer(p)
    }
    // Aim for the side of the pad, not the plug at the end of the board.
    const dx = p.x + 0.85 * cos(p.yaw) - swimmer.x
    const dz = p.z + 0.85 * sin(p.yaw) - swimmer.z
    r.gap = hypot(dx, dz)
    if (!swim && !pull) return
    const effort = swim ? 1.2 : 1.53 * (1 - 0.48 * cos(2 * r.stroke))
    const f = min(1, (dt * effort) / max(0.001, r.gap))
    if (pull) {
      const x = p.x,
        z = p.z
      p.x -= dx * f
      p.z -= dz * f
      keepAfloat(p)
      // If the hull hits the shore or rock, pull the rider in instead.
      swimmer.x += p.x - x + dx * f
      swimmer.z += p.z - z + dz * f
    } else {
      swimmer.x += dx * f
      swimmer.z += dz * f
    }
    if (r.gap > 0.09) return
    r.phase = 'climb'
  }
  r.clock += dt
  p.yaw = r.looseYaw * (1 - smooth(1.43, remount.ready, r.clock))
  p.trimLocked = !!(k.up || k.back)
  if (r.clock >= remount.kneeling) {
    p.mode = 'paddle'
    p.pearl = false
    advancePaddle(p, k, dt)
  }
  if (r.clock >= remount.ready) {
    p.yaw = 0
    p.recovery = null
    p.until = 0
  }
}

function moveBoard(p, k, dt) {
  p.t += dt
  const steer = Number(!!k.right) - Number(!!k.left)
  const walking = p.mode === 'walk',
    riding = p.mode === 'ride'
  if (!k.up && !k.back) p.trimLocked = false
  if (p.recovery) return recover(p, k, dt)
  if (!walking && breakingWaveAt(p.x, p.z, p.t, p.bigDay)?.impact) {
    endRide(p, true)
    return
  }
  if (k.left || k.right || k.frontLeft || k.frontRight) p.pivot = false
  if (!walking && p.wet === 1 && !p.trimLocked) {
    const shift = Number(!!k.up) - Number(!!k.back)
    p.trim = clamp(p.trim + shift * dt * (riding ? 0.64 : 0.87), -1, 1)
  }
  if (p.mode === 'paddle') {
    const a = p.paddle
    p.wet = min(1, p.wet + dt / launchDuration)
    advancePaddle(p, k, dt)
    const { rotation, height } = boardPose(p)
    const force = bladeContact(p, rotation, height, surface)
    p.power = p.pivot ? 0 : force * (a.front ? 1 : 0.68)
    recordPull(p, force, dt)
    if (p.wet === 1) balanceBoard(p, rotation.x, dt)
    if (p.recovery) return
    if (p.pivot) {
      const rem = angle(p.spin - p.yaw)
      if (force > 0.035 && -a.side === p.spinDirection) {
        p.pivotStarted = true
      }
      if (!p.pivotStarted && a.phase >= 0.64) {
        // A steep face can leave the pivot blade in air. Reach again.
        a.exit = dt
        a.queued = a.key
      }
      if (p.pivotStarted) {
        p.yaw += clamp(rem, -dt * 4.05, dt * 4.05)
        if (abs(rem) < 0.05) {
          p.yaw = p.spin
          p.pivot = false
        }
      }
      p.turn = 0
    } else {
      const torque = -a.side * force * (a.front ? 0.046 : 0.59)
      p.turn = mix(p.turn, torque, 1 - exp(-dt * (torque ? 15 : 8)))
      p.yaw = angle(p.yaw + p.turn * dt * 3.86)
    }
  } else {
    p.power = 0
    p.turn = mix(p.turn, steer, 1 - exp(-dt * (riding ? 5 : 10)))
    const turnRate = walking ? 1.95 : 1.55 - 0.54 * rideWeight(p)
    p.yaw = angle(p.yaw + p.turn * dt * turnRate)
  }
  p.lean = mix(p.lean, p.turn, 1 - exp(-dt * 5))
  const forward = -cos(p.yaw)
  const dist = seaDistance(p.x, p.z)
  const oldX = p.x,
    oldZ = p.z
  if (walking) {
    p.v = mix(p.v, k.up ? 2.45 : k.back ? -1.35 : 0, 1 - exp(-9 * dt))
    p.step += abs(p.v) * dt * 4.4
    if (dist > 1.3) {
      p.mode = 'paddle'
      p.trimLocked = !!(k.up || k.back)
      p.v = 1.8
      p.turn = 0
      p.paddle = newPaddle()
    }
  } else {
    if (!riding) {
      const approach = approachTrim(p)
      const bonus = rhythmBonus(p.paddle)
      // Build glide from actual speed. Pauses coast down the same curve,
      // and the blade keeps its steering leverage even at a standstill.
      const glide = mix(0.39, 1, smooth(0, 3.9, p.v))
      const thrust = p.power * 8.8 * glide * (1 + bonus) * approach.efficiency
      p.v += dt * (thrust - 0.25 * p.v - 0.087 * p.v * abs(p.v))
      p.v = clamp(p.v, 0, 4.35 + bonus * 3)
      const wave = takeoff(p, approach)
      const trying = wave.approaching && wave.active
      // Give a loaded nose a fraction of a second to recover. A player
      // who reacts to the lift can still plant the last stroke.
      const burying = trying && wave.aligned && wave.diving
      p.noseLoad = clamp(p.noseLoad + dt * (burying ? 3.5 * wave.nose : -5))
      if (p.noseLoad >= 1) {
        endRide(p, true, 'Pearled')
        return
      }
      if (trying && wave.late && abs(wave.error) < 0.7 && p.power > 0.025) {
        endRide(p, true, 'Too steep')
        return
      }
      if (trying && wave.aligned && wave.window && !wave.late && wave.ready) {
        p.mode = 'ride'
        p.caughtAt = p.t
        p.takeoffPitch = paddlePitch(p)
        p.noseLoad = 0
        p.pearl = false
        p.tipping = 0
        p.paddle.queued = null
        p.paddle.contact = 0
        p.wave = wave.i
        p.reefRide = wave.size > 1
        p.ride = 0
        p.count++
        p.stalled = 0
        p.pivot = false
        p.until = 0
      }
    } else {
      const d = p.z - crest(p.x, p.t, p.wave)
      // Accelerate down a steep face. Drag and a soft shoulder slow the board.
      const slope =
        (surface(p.x, p.z - 0.2, p.t, p.bigDay) - surface(p.x, p.z + 0.2, p.t, p.bigDay)) * 2.5
      const drive =
        1 + 6.6 * clamp((slope * 3.8) / min(1, faceHeight(p.x, p.z, p.wave, p.bigDay) * 0.7), -1, 1)
      const weight = rideWeight(p)
      const brake = 4.2 * max(0, -weight) + 8 * smooth(0.56, 1, -p.trim)
      const acceleration =
        drive + 4.8 * max(0, weight) - brake - 0.122 * p.v * p.v - 0.75 * abs(p.turn)
      // Keep paddle speed at release and let the face accelerate the
      // board as the surfer plants the back foot.
      const pickup =
        (1 - smooth(0.1, 0.46, p.t - p.caughtAt)) * (8 + 3 * slope) * max(0, speed + 0.55 - p.v)
      p.v = clamp(p.v + dt * (acceleration + pickup), 1, 10)
      // Nose pressure builds faster when dropping down a steep face.
      if (weight >= 0.985 - 0.075 * clamp(slope)) {
        endRide(p, true, 'Pearled')
        return
      }
      if (p.trim <= -0.96) {
        endRide(p, false, 'Slipped off the back')
        return
      }
      p.stalled = max(0, p.stalled + dt * (forward < 0.08 || p.v < 2.8 ? 1 : -1.6))
      if (d < -2.7 || p.stalled > 0.92) endRide(p, true)
      else if (dist < 8 || d > 11 || (p.reefRide && faceHeight(p.x, p.z, p.wave, p.bigDay) < 0.8))
        endRide(p)
    }
  }
  p.x += sin(p.yaw) * p.v * dt
  p.z += forward * p.v * dt
  if (riding && p.mode === 'ride') {
    const d = p.z - crest(p.x, p.t, p.wave)
    // The lip carries the tail while the rail redirects speed along the face.
    p.z +=
      dt *
      clamp((3.75 + 1.38 * p.trim - d) * 1.6, -2 - 2 * outerEnergy(p.x, p.z), 3.8) *
      smooth(-0.4, 0.48, forward) *
      (1 - smooth(0.55, 1, -p.trim))
    p.ride += hypot(p.x - oldX, p.z - oldZ)
  }
  if (!walking && !riding) {
    const h = surface(p.x, p.z, p.t, p.bigDay)
    // Do not let crest drift push a powered board ahead of the swell.
    p.z += dt * min(0.12 + h * 0.58, max(0.12, speed - 1 - forward * p.v))
  }

  const beach = nearestBeach(p.x)
  const south = beach.x - (beach === launch ? 13 : 39)
  const north = beach.x + (beach === launch ? 7 : 4)
  if (walking) {
    p.x = clamp(p.x, south, north)
    p.z = min(p.z, max(beach.z + 8, shore(p.x) + 6))
    return
  }
  const touching = keepAfloat(p)
  const landing = p.x >= south && p.x <= north && abs(p.z - shore(p.x)) < 4
  if (touching && landing && forward > 0.4 && !p.recovery) {
    p.mode = 'walk'
    p.beach = beach
    p.pivot = false
    p.wet = 0
    p.z = shore(p.x) - 1.24
    p.v = 1.5
  }
}

function keepAfloat(p) {
  const dx = p.x - rock.x,
    dz = p.z - rock.z
  const r = hypot(dx / 3.25, dz / 2.35)
  if (r < 1) {
    if (p.mode === 'ride') endRide(p, true)
    p.x = rock.x + (r ? dx / r : 0)
    p.z = rock.z + (r ? dz / r : 2.35)
    p.v = 0
  }
  p.x = clamp(p.x, bounds.south, bounds.north)
  const touching = clearShore(p, boardLength / 2)
  if (touching && p.mode === 'ride') endRide(p)
  p.z = max(p.z, bounds.west)
  return touching
}
