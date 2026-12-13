import {
  distance,
  hmh,
  inside,
  launch,
  outside,
  rock,
  shore,
  seaDistance,
  clearShore,
} from './bay.js'
import {
  angle,
  breakingWaveAt,
  clamp,
  crest,
  faceHeight,
  mix,
  nextWave,
  smooth,
  speed,
  surferContact,
} from './surf.js'

const { abs, sin, cos, PI, hypot } = Math
export const crowds = { solo: 0, quiet: 8, normal: 20, packed: 34 }
const styles = [
  // skill, aggression, willingness to chat
  [0.83, 0.13, 0.98],
  [0.92, 0.87, 0.43],
  [0.3, 0.32, 0.72],
  [0.69, 0.99, 0.16],
  [0.96, 0.24, 0.46],
  [0.61, 0.38, 0.79],
]
const greetings = ['Aloha!', 'Howzit!', 'Nice out here!', 'Here comes a set!']
const cheers = ['Go, go, go!', 'All yours!', 'Nice one!', 'Yeah, get it!']
const warnings = ['Hey! My wave!', 'Watch it!', 'Give me some room!', 'Seriously?']
const swears = ['What the hell?!', 'Get off my damn wave!', 'Shit! Watch it!', 'Back off, asshole!']
const pick = (xs, rng) => xs[Math.floor(rng() * xs.length)]
const heading = (a, b) => Math.atan2(b.x - a.x, a.z - b.z)
const lanes = [4, -4, 9, -9, 18, -16, 23, -25, 12, -12, 31, -32, 27, -21, 1, -3, 35]
const spots = [
  hmh,
  hmh,
  outside,
  inside,
  hmh,
  outside,
  hmh,
  launch,
  hmh,
  outside,
  inside,
  hmh,
  outside,
  rock,
  hmh,
  hmh,
  outside,
  inside,
  hmh,
  outside,
]

export function createLineup(level = 'normal', rng = Math.random) {
  const surfers = []
  const used = new Map()
  for (let id = 0; id < crowds[level]; id++) {
    const spot = spots[id % spots.length]
    const beach = spot === launch
    const base = beach ? hmh : spot
    const slot = used.get(base) ?? 0
    used.set(base, slot + 1)
    const long = slot % 2 === 0
    const [skill, aggressive, friendly] = pick(styles, rng)
    const home = {
      x: base.x + lanes[slot] + 2 * rng() - 1,
      z: base.z + (long ? -5 : 4) + (rng() - 0.5) * 9 - (spot === rock ? 16 : 0),
    }
    if (base === hmh || base === outside) {
      // A few surfers sit deeper than the practice starts, watching the horizon.
      if (slot < 4) home.z = base.z - [9, 4, 17, 12][slot] + 3 * rng() - 1.5
    }
    const returning = slot > 3 && slot % 3 === 2
    const launching = id === 8 || id === 14
    const a = {
      id,
      home,
      peak: base,
      target: home,
      long,
      skill,
      aggressive,
      friendly,
      goofy: rng() < 0.42,
      look: Math.floor(rng() * 5000),
      side: rng() < 0.5 ? -1 : 1,
      x: beach ? launch.x + (id === 7 ? -3.2 : 4) : home.x,
      z: home.z + (returning ? 13 + 19 * rng() : 0),
      yaw: (rng() - 0.5) * 0.85,
      v: 0,
      lean: 0,
      phase: rng() * 6,
      mode: beach ? 'walk' : returning || launching ? 'out' : 'wait',
      age: 0,
      fatigue: 0,
      thought: -Infinity,
      wave: null,
      rides: 0,
      falls: 0,
      misses: 0,
      nextChat: rng() * 3,
      annoyed: 0,
      chat: null,
      avoidUntil: 0,
      dive: 0,
      sit: !beach && !returning && !launching ? 1 : 0,
      stand: 0,
      walk: beach ? 1 : 0,
    }
    if (launching) {
      a.x = launch.x + (id === 8 ? -7 : 6)
      a.z = shore(a.x) - (id === 8 ? 23 : 8)
    }
    if (beach) {
      a.z = shore(a.x) + 3.2
      a.yaw = 0
    }
    surfers.push(a)
  }
  return { surfers, rng, lastCall: -Infinity, lastBump: -Infinity }
}

// Short boards need a steeper face and a later, more powerful entry.
export function catchChance(a, size) {
  const lift = a.long ? smooth(0.23, 0.76, size) : smooth(0.5, 1.94, size)
  const speed = smooth(0.8, a.long ? 2 : 1.75, a.v)
  return clamp((0.05 + 0.95 * lift) * (0.53 + 0.47 * a.skill) * speed - a.fatigue * 0.12)
}

function enter(a, mode) {
  a.avoidUntil = 0
  a.mode = mode
  a.age = 0
}
function fall(a) {
  if (a.mode === 'fall') return
  a.falls++
  a.v *= 0.23
  a.dive = 0
  enter(a, 'fall')
}
function call(group, a, p, kind) {
  const urgent = kind === 'angry' || kind === 'claim'
  if (distance(a, p) > 19 || p.t - group.lastCall < (urgent ? 1.4 : 4.5)) return
  if (!urgent && (a.nextChat > p.t || p.recovery)) return
  const lines =
    kind === 'angry'
      ? warnings
      : kind === 'claim'
        ? ['Going!', 'Mine!', 'On your inside!']
        : kind === 'greet'
          ? greetings
          : kind === 'fall'
            ? ['Whoa!', 'Oof!', 'Ow!']
            : cheers
  a.chat = {
    kind,
    at: p.t,
    text: pick(lines, group.rng),
    spicy: kind === 'angry' && group.rng() < 0.75 ? pick(swears, group.rng) : null,
  }
  a.nextChat = p.t + 15 + group.rng() * 25
  group.lastCall = p.t
}

function turn(a, yaw, rate, dt) {
  const delta = angle(yaw - a.yaw)
  a.yaw = angle(a.yaw + clamp(delta, -rate * dt, rate * dt))
  return cos(delta)
}
function move(a, dt) {
  a.x += sin(a.yaw) * a.v * dt
  a.z -= cos(a.yaw) * a.v * dt
}
function nearbyRider(group, a, i, p) {
  const riding = (b) => b !== a && b.wave === i && b.mode === 'ride' && abs(b.x - a.x) < 11
  if (riding(p)) return p
  return group.surfers.find(riding)
}

// A rider already up has priority. Otherwise favor the first surfer to
// commit near the peak. More aggressive surfers occasionally ignore it.
function commit(group, a, i, p) {
  const rng = group.rng
  const player =
    p.mode === 'paddle' &&
    cos(p.yaw) < -0.65 &&
    p.t - p.paddle.lastPull < 1 &&
    abs(p.x - a.x) < 10 &&
    nextWave(p.x, p.z, p.t) === i
  const other =
    nearbyRider(group, a, i, p) ||
    (player
      ? p
      : group.surfers.find(
          (b) =>
            b !== a &&
            b.mode === 'in' &&
            b.wave === i &&
            abs(a.x - b.x) < 9 &&
            distance(b, a.peak) < distance(a, a.peak),
        ))
  const chance = 0.37 + 0.38 * a.aggressive - 0.24 * a.fatigue
  a.pushy = rng() < 0.05 + 0.78 * a.aggressive ** 2 + 0.1 * a.annoyed
  if ((other && !a.pushy) || rng() > chance) {
    if (other === p && a.friendly > 0.5) call(group, a, p, 'cheer')
    return
  }
  a.wave = i
  a.side = rng() < (a.peak === outside ? 0.78 : 0.5) ? -1 : 1
  a.entry = (a.long ? 4.3 : 2.85) + rng() * 0.7
  a.nerve = rng()
  a.bail = false
  // Return to a new patch of water each time. Competitive riders work
  // their way closer to the peak, others give the next surfer space.
  const insideLine = a.aggressive > 0.7 && rng() < 0.5
  a.target = {
    x: mix(a.home.x, a.peak.x, insideLine ? 0.72 : 0) + (rng() - 0.5) * 7,
    z: a.home.z + (rng() - 0.5) * 8,
  }
  enter(a, 'in')
}
function takeWave(group, a, p, d, size, wall) {
  const rng = group.rng
  const other = nearbyRider(group, a, a.wave, p)
  if (other && !a.pushy) {
    if (other === p) call(group, a, p, 'cheer')
    enter(a, 'out')
    return
  }
  if (d > a.entry) return
  if (wall?.curl > 0.36 || (d < 1.4 && size > 1.4)) {
    fall(a)
  } else if (cos(a.yaw) > -0.78 || rng() > catchChance(a, size)) {
    a.misses++
    enter(a, 'out')
  } else {
    a.rides++
    a.v = speed
    a.duration = 4 + rng() * 7
    a.bail = rng() < 0.43 * (1 - a.skill)
    a.cut = !!other
    if (other) a.side = Math.sign(other.x + 1.1 * other.v * sin(other.yaw) - a.x) || a.side
    if (other === p || distance(a, p) < 7) call(group, a, p, 'claim')
    enter(a, 'ride')
  }
}

function ride(group, a, p, dt, size, wall) {
  const pump = sin(a.age * (a.long ? 1.15 : 2.6) + a.phase)
  const escaping = wall?.curl > 0.12 && a.nerve < a.skill
  const cutback = a.age > 2.5 && !a.long && a.skill > 0.65 && pump < -0.5
  const across = escaping ? -0.95 : a.side * (cutback ? -0.62 : 0.5 + (a.long ? 0.2 : 0.48) * pump)
  const direction = a.bypass && p.t < a.avoidUntil ? a.bypass : across
  const target = PI - direction * smooth(0.13, 0.95, a.age)
  a.lean = mix(a.lean, clamp(angle(target - a.yaw) * 3, -1, 1), 1 - Math.exp(-7 * dt))
  turn(a, target, a.long ? 1.1 : 2, dt)
  a.v = mix(a.v, speed + 0.5 + abs(direction) * 1.65 + 0.35 * pump, 1 - Math.exp(-3 * dt))
  move(a, dt)
  const d = a.z - crest(a.x, p.t, a.wave)
  a.z += dt * clamp((3.75 + 0.68 * pump - d) * 2.2, -3, 3.6)
  if ((a.bail && a.age > 0.58) || d < -1.5) {
    fall(a)
    call(group, a, p, 'fall')
  } else if (
    a.age > a.duration ||
    seaDistance(a.x, a.z) < 9 ||
    (!a.long && size < 0.83 && a.age > 1.6)
  ) {
    a.v = 1.5
    enter(a, 'out')
  }
}

function stepSurfer(group, a, p, dt) {
  const t = p.t
  a.age += dt
  a.annoyed = Math.max(0, a.annoyed - dt / 120)
  const i = nextWave(a.x, a.z, t)
  const wave = a.mode === 'ride' || a.mode === 'in' ? a.wave : i
  const size = faceHeight(a.x, a.z, wave, p.bigDay)
  const wall = breakingWaveAt(a.x, a.z, t, p.bigDay)
  const effort = a.mode === 'in' || a.mode === 'out'
  a.fatigue = clamp(a.fatigue + dt * (effort ? 0.014 : -0.038))
  if (wall?.impact && a.mode !== 'fall' && a.dive < 0.8) fall(a)
  if (a.mode === 'walk') {
    a.phase += dt * 7
    a.z -= dt * 1.75
    if (a.z < shore(a.x) - 1.4) enter(a, 'out')
    return
  }
  a.walk = Math.max(0, a.walk - dt * 1.65)
  if (a.mode === 'fall') {
    a.sit = Math.max(0, a.sit - 2 * dt)
    if (a.age > 0.65) a.stand = 0
    a.v *= Math.exp(-dt * 2)
    move(a, dt)
    if (a.age > 3.3) {
      a.stand = 0
      enter(a, 'out')
    }
    return
  }
  a.sit = clamp(a.sit + dt * (a.mode === 'wait' ? 1.7 : -1.9))
  a.stand = clamp(a.stand + dt * (a.mode === 'ride' ? (a.long ? 1.35 : 1.95) : -1.65))
  if (a.mode === 'ride') {
    ride(group, a, p, dt, size, wall)
    return
  }
  a.lean *= Math.exp(-5 * dt)
  a.phase += dt * (a.mode === 'in' ? 6.7 : 4.3) * (0.9 + 0.2 * a.skill)
  const d = a.z - crest(a.x, t, wave)
  if (a.mode === 'wait') {
    a.v *= Math.exp(-4 * dt)
    const nearby = distance(a, p) < 13 && !p.recovery
    turn(
      a,
      nearby && a.chat && t - a.chat.at < 2.4 ? heading(a, p) : 0.48 * sin(t * 0.57 + a.look),
      1.7,
      dt,
    )
    if (nearby && a.age > 0.7 && t > a.nextChat && t - group.lastCall > 5) {
      if (a.annoyed > 0.5) call(group, a, p, 'angry')
      else if (a.friendly > group.rng()) call(group, a, p, 'greet')
      else a.nextChat = t + 10
    }
    if (a.thought !== i && d < (a.long ? 18 : 15) && d > 9) {
      a.thought = i
      commit(group, a, i, p)
    }
    return
  }

  const outbound = a.mode === 'out'
  let target = outbound ? heading(a, a.target) : PI - a.side * 0.12
  if (outbound && t < a.avoidUntil) target += a.bypass
  const alignment = turn(a, target, outbound ? 1.94 : 3.35, dt)
  const pace = (a.long ? 2.5 : 2.15) * (0.89 + 0.19 * a.skill - 0.12 * a.fatigue)
  const stroke = 1 + 0.09 * sin(2 * a.phase)
  const drive = pace * stroke * (outbound ? 1 : 1.24) * smooth(-0.15, 0.85, alignment)
  a.v = mix(a.v, drive, 1 - Math.exp(-2.2 * dt))
  if (outbound) {
    const front = nextWave(a.x, a.z, t - 0.62)
    const gap = a.z - crest(a.x, t, front)
    if (gap < 9 && a.crossed !== front && cos(a.yaw) > 0.35 && size > 1.35) {
      a.crossed = front
      a.duck = group.rng() < 0.62 + 0.38 * a.skill
    }
    const dive =
      a.crossed === front && a.duck ? smooth(-3, 0.7, gap) * (1 - smooth(6.7, 9, gap)) : 0
    a.dive = mix(a.dive, dive, 1 - Math.exp(-13 * dt))
    if (a.crossed === front && !a.duck && gap < 3 && gap > 0 && size > 2.4) fall(a)
    else if (distance(a, a.target) < 1.1 && a.dive < 0.05 && a.stand === 0) enter(a, 'wait')
  } else {
    a.dive = 0
    takeWave(group, a, p, d, size, wall)
  }
  move(a, dt)
  clearShore(a, 1.4)
  if (distance(a, rock) < 3.6) {
    a.x = rock.x + (a.x < rock.x ? -3.7 : 3.7)
    a.v *= 0.5
  }
}

function avoid(a, dx, dz, t) {
  if (t <= a.avoidUntil || (a.mode !== 'out' && (a.mode !== 'ride' || a.pushy))) return
  const side = dx * cos(a.yaw) + dz * sin(a.yaw) > 0 ? -1 : 1
  a.bypass = (a.mode === 'ride' ? -0.93 : 0.81) * side
  a.avoidUntil = t + 0.85
}

function traffic(group, a, b, p) {
  const player = b === p
  if (
    a.mode === 'fall' ||
    b.mode === 'fall' ||
    a.mode === 'walk' ||
    b.mode === 'walk' ||
    b.recovery ||
    a.dive > 0.55 ||
    b.dive > 0.55 ||
    (player && p.wet < 1)
  )
    return
  const dx = b.x - a.x,
    dz = b.z - a.z
  const gap = hypot(dx, dz)
  if (gap > 9) return
  const riding = a.mode === 'ride' || b.mode === 'ride'
  const closing =
    (dx * (a.v * sin(a.yaw) - b.v * sin(b.yaw)) + dz * (b.v * cos(b.yaw) - a.v * cos(a.yaw))) /
    Math.max(gap, 0.01)
  if (closing > 0 && gap < 6) {
    avoid(a, dx, dz, p.t)
    if (!player) avoid(b, -dx, -dz, p.t)
  }
  if (
    player &&
    a.mode === 'ride' &&
    p.mode === 'ride' &&
    a.wave === p.wave &&
    p.caughtAt > p.t - a.age &&
    a.lastComplaint !== p.caughtAt
  ) {
    a.lastComplaint = p.caughtAt
    a.annoyed = 1
    call(group, a, p, 'angry')
  }
  if (gap > 1.18 || closing < 0.3) return
  if (player && p.t - group.lastBump < 1.8) return
  const hard = riding && closing > 2.6
  if (player) {
    group.lastBump = p.t
    a.annoyed = 1
    call(group, a, p, 'angry')
    surferContact(p, hard)
  } else if (hard) fall(b)
  else b.v *= 0.55
  if (hard) fall(a)
  else {
    a.v *= 0.3
    a.x -= dx * 0.32
    a.z -= dz * 0.32
  }
}

export function updateLineup(group, p, dt) {
  const list = group.surfers
  for (const a of list) stepSurfer(group, a, p, dt)
  for (let i = 0; i < list.length; i++) {
    const a = list[i]
    traffic(group, a, p, p)
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j]
      if (abs(a.x - b.x) < 9 && abs(a.z - b.z) < 9) traffic(group, a, b, p)
    }
  }
}
