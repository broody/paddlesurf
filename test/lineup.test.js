import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLineup, updateLineup, catchChance } from '../src/lineup.js'
import { start, crest, speed, update } from '../src/surf.js'
import { hmh, seaDistance } from '../src/bay.js'

const dt = 1 / 90
function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
function tick(group, p, frames = 1) {
  for (let j = 0; j < frames; j++) {
    p.t += dt
    updateLineup(group, p, dt)
  }
}
function encounter() {
  const group = createLineup('quiet', () => 0.1)
  group.surfers.length = 1
  const a = group.surfers[0]
  const p = start(true, hmh)
  p.t = (p.z - crest(p.x, 0, 11) - 4) / speed
  return { group, p, a }
}

test('solo leaves the player untouched and crowd levels place finite surfers', () => {
  for (const [level, count] of [
    ['solo', 0],
    ['quiet', 8],
    ['normal', 20],
    ['packed', 34],
  ]) {
    const group = createLineup(level, random(26))
    const p = start(true, hmh)
    const snapshot = structuredClone(p)
    updateLineup(group, p, dt)
    assert.deepEqual(p, snapshot)
    assert.equal(group.surfers.length, count)
    for (const a of group.surfers) {
      assert.ok(Number.isFinite(a.x + a.z + a.home.x + a.home.z))
      assert.ok(a.mode === 'walk' || seaDistance(a.x, a.z) > 0)
    }
  }
})

test('crowds vary from session to session and shortboards need more wave energy', () => {
  const long = { skill: 0.9, v: 2.3, fatigue: 0, long: true }
  const short = { ...long, long: false }
  assert.ok(catchChance(short, 0.6) < 0.1)
  assert.ok(catchChance(long, 0.6) > 0.6)
  assert.ok(catchChance(short, 2.4) > 0.8)
  assert.equal(catchChance({ ...long, v: 0 }, 2), 0)
  assert.notDeepEqual(
    createLineup('quiet', random(1)).surfers,
    createLineup('quiet', random(2)).surfers,
  )
})

test('a crowded session includes launches, returns, both kinds of dives, misses, rides and remounts', () => {
  const group = createLineup('packed', random(41))
  const p = start()
  const activity = new Set()
  for (let f = 0; f < 90 * 125; f++) {
    tick(group, p)
    if (f % 9) continue
    for (const a of group.surfers) {
      assert.ok(Number.isFinite(a.x + a.z + a.yaw + a.v))
      activity.add(a.mode)
      if (a.dive > 0.8) activity.add(a.long ? 'roll' : 'duck')
      if (a.misses) activity.add('miss')
      if (a.rides > 0 && a.mode === 'wait') activity.add('returned')
      if (a.falls > 0 && a.mode === 'out') activity.add('remount')
      if (a.stand > 0.95) activity.add(a.long ? 'long' : 'short')
    }
  }
  for (const key of [
    'walk',
    'out',
    'wait',
    'in',
    'ride',
    'fall',
    'remount',
    'duck',
    'roll',
    'long',
    'short',
    'miss',
    'returned',
  ])
    assert.ok(activity.has(key), key)
})

test('a respectful surfer pulls out, a pushy one cuts across the same ride', () => {
  for (const pushy of [false, true]) {
    const { group, a, p } = encounter()
    Object.assign(p, { mode: 'ride', yaw: Math.PI, v: 5.1, wave: 11, caughtAt: p.t - 1 })
    Object.assign(a, {
      mode: 'in',
      x: p.x + 5,
      z: p.z,
      yaw: Math.PI,
      wave: 11,
      v: 2.6,
      entry: 5,
      pushy,
      skill: 1,
    })
    tick(group, p)
    assert.equal(a.mode, pushy ? 'ride' : 'out')
    if (pushy) {
      assert.ok(a.cut)
      assert.equal(a.chat.kind, 'claim')
      for (let j = 0; j < 90 * 4 && a.x > p.x && a.mode === 'ride'; j++) {
        p.z += speed * dt
        tick(group, p)
      }
      assert.ok(a.x <= p.x || p.mode === 'fall')
    }
  }
})

test('friendly greetings have a cooldown, and a drop-in angers the rider with priority', () => {
  const { group, p, a } = encounter()
  a.age = 1
  tick(group, p)
  assert.equal(a.chat.kind, 'greet')
  const first = a.chat
  tick(group, p, 150)
  assert.equal(a.chat, first)
  p.z = crest(p.x, p.t, 11) + 4
  Object.assign(p, { mode: 'ride', wave: 11, caughtAt: p.t, v: 5.1, yaw: Math.PI })
  Object.assign(a, {
    mode: 'ride',
    age: 1.2,
    x: p.x + 4,
    z: p.z,
    wave: 11,
    v: 5.1,
    yaw: Math.PI,
    duration: 7,
  })
  tick(group, p)
  assert.equal(a.chat.kind, 'angry')
  assert.ok(a.chat.spicy)
  assert.ok(a.annoyed > 0)
})

test('a glancing bump slows the player, a fast collision throws both riders, then they recover', () => {
  for (const fast of [true, false]) {
    const { group, p, a } = encounter()
    Object.assign(a, { x: p.x, z: p.z + 0.93, mode: 'wait' })
    Object.assign(p, { mode: fast ? 'ride' : 'paddle', yaw: Math.PI, v: fast ? 6 : 1.8, wave: 11 })
    tick(group, p)
    if (!fast) {
      assert.equal(p.mode, 'paddle')
      assert.ok(p.v < 1.8 && p.tipping > 0)
      continue
    }
    assert.equal(a.mode, 'fall')
    assert.equal(p.mode, 'fall')
    assert.match(p.notice, /collision/)
    for (let i = 0; i < 900 && p.recovery; i++) {
      update(p, { back: i > 0 }, dt)
      updateLineup(group, p, dt)
    }
    assert.equal(p.mode, 'paddle')
    assert.ok(!p.recovery)
    assert.equal(a.mode, 'out')
  }
})
