import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hmh, inside, outside } from '../src/bay.js'
import { balanceGuide, crest, eta, speed, start, takeoff, update } from '../src/surf.js'
import { paddle } from './inputs.js'

const dt = 1 / 90
function approach(spot, distance) {
  const p = start(true, spot)
  p.yaw = Math.PI
  p.t = (p.z - distance - crest(p.x, 0, 11)) / speed
  return p
}

test('the target moves aft and narrows on the big face while staying forward on small waves', () => {
  const drive = balanceGuide(approach(outside, 14))
  const lift = balanceGuide(approach(outside, 5))
  const small = balanceGuide(approach(inside, 3))
  assert.equal(drive.phase, 'Drive')
  assert.equal(lift.phase, 'Lift')
  assert.ok(drive.target > 0 && lift.target < 0 && small.target > 0)
  assert.ok(lift.width < drive.width && lift.width < small.width)
  assert.equal(balanceGuide(start(true, hmh)).phase, 'Balance')
})

test('position can offset less speed on a small wave and strong pulls cover imperfect trim', () => {
  const p = approach(inside, 3)
  p.v = 2.8
  p.paddle.lastPull = p.paddle.lastFull = p.t
  const neutral = takeoff(p)
  assert.ok(neutral.window && !neutral.ready)
  p.trim = p.balance = balanceGuide(p).target
  assert.ok(takeoff(p).ready)
  p.trim = p.balance = 0
  p.v = 3.8
  assert.ok(takeoff(p).ready)
  p.paddle.lastFull = -Infinity
  assert.ok(!takeoff(p).ready)
})

test('the same paddle sequence can pearl or catch depending on the step back', () => {
  for (const spot of [hmh, outside]) {
    for (const stepBack of [false, true]) {
      const p = approach(spot, 2.65 * speed)
      for (let frame = 0; frame < 450 && p.mode === 'paddle'; frame++) {
        const previous = p.v
        update(
          p,
          { ...paddle(p), up: frame < 32, back: stepBack && frame >= 92 && frame < 159 },
          dt,
        )
        if (p.mode === 'ride') {
          assert.ok(Math.abs(p.v - previous) < 0.15)
          assert.equal(balanceGuide(p).phase, 'Drop')
        }
      }
      if (!stepBack) {
        assert.equal(p.mode, 'fall')
        assert.ok(p.pearl && p.recovery.forward)
        assert.equal(p.count, 0)
      } else {
        assert.equal(p.mode, 'ride')
        const entrySpeed = p.v
        for (let i = 0; i < 36; i++) update(p, {}, dt)
        assert.ok(p.v > entrySpeed + 1)
      }
    }
  }
})

test('following the moving band catches the practice wave beside the Kahalewai spit', () => {
  const p = approach(inside, 3.2 * speed)
  for (let frame = 0; frame < 900 && eta(p, 11) > 0 && p.mode === 'paddle'; frame++) {
    const { target, weight } = balanceGuide(p)
    update(p, { ...paddle(p), up: weight < target - 0.08, back: weight > target + 0.08 }, dt)
    assert.ok(takeoff(p).approaching || p.mode === 'ride')
  }
  assert.equal(p.mode, 'ride')
  assert.equal(p.wave, 11)
})

test('a completed crest cannot be scored twice', () => {
  const p = approach(hmh, 5)
  p.wave = 11
  p.count = 1
  p.v = 4
  p.paddle.lastPull = p.paddle.lastFull = p.t
  update(p, {}, dt)
  assert.equal(p.mode, 'paddle')
  assert.equal(p.count, 1)
})
