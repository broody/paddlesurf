import { test } from 'node:test'
import assert from 'node:assert/strict'
import { start, update, boardPose, balanceLimit, takeoff, crest, speed } from '../src/surf.js'
import { inside, hmh, outside } from '../src/bay.js'
import { paddle, retrieve } from './inputs.js'

const dt = 1 / 90
function run(p, seconds, keys = {}) {
  for (let i = 0; i < Math.round(seconds / dt); i++)
    update(p, typeof keys === 'function' ? keys(p) : keys, dt)
}
test('W and S place both feet, preserve the setting and provide no propulsion', () => {
  for (const sign of [-1, 1]) {
    const p = start(true, inside)
    run(p, 0.42, { up: sign > 0, back: sign < 0 })
    const trim = p.trim
    run(p, 1)
    assert.equal(p.trim, trim)
    assert.equal(p.v, 0)
    assert.equal(p.paddle.strokes, 0)
    assert.ok(p.stance.feet.every((f) => sign * f.z < -0.05 && !f.lift))
    assert.ok(sign * p.balance > 0.23)
    assert.ok(
      sign * (boardPose(p).rotation.x - boardPose({ ...p, trim: 0, balance: 0 }).rotation.x) < 0,
    )
  }
})
test('overloading either end while slow leads to a directional fall and clean remount', () => {
  for (const sign of [-1, 1]) {
    const p = start(true, inside)
    run(p, 1.6, { up: sign > 0, back: sign < 0 })
    assert.equal(p.mode, 'fall')
    assert.match(p.notice, /Lost balance/)
    assert.equal(p.recovery.backward, sign < 0)
    assert.equal(p.recovery.forward, sign > 0)
    retrieve(p, 'up')
    assert.equal(p.mode, 'paddle')
    assert.equal(p.trim, 0)
    assert.equal(p.tipping, 0)
  }
})
test('speed increases stability and a correction can rescue a near fall', () => {
  const moving = start(true, inside),
    stopped = start(true, inside)
  moving.trim = stopped.trim = 0.74
  moving.v = 4.2
  run(moving, 0.88, paddle)
  run(stopped, 0.33)
  assert.ok(balanceLimit(moving) > balanceLimit(stopped))
  assert.ok(stopped.tipping > 0 && moving.tipping === 0)
  run(stopped, 0.62, { back: true })
  run(stopped, 0.6)
  assert.equal(stopped.tipping, 0)
  assert.equal(stopped.mode, 'paddle')
})
test('the same tail position is stable in the bay and tips on an incoming swell', () => {
  const flat = start(true, inside),
    reef = start(true, hmh)
  flat.trim = reef.trim = -0.34
  run(flat, 1.3)
  run(reef, 1.3)
  assert.equal(flat.mode, 'paddle')
  assert.equal(reef.mode, 'fall')
  assert.match(reef.notice, /Lost balance/)
})
function approachCrest(spot, d) {
  const p = start(true, spot)
  p.yaw = Math.PI
  p.t = (p.z - d - crest(p.x, 0, 11)) / speed
  return p
}
test('a small wave needs speed, a recent deep pull and alignment with the local crest', () => {
  for (const problem of ['angle', 'short', 'slow', 'none']) {
    const p = approachCrest(inside, 3)
    p.v = problem === 'slow' ? 1.5 : 3.6
    p.paddle.lastPull = p.t
    if (problem !== 'short') p.paddle.lastFull = p.t
    if (problem === 'angle') p.yaw -= takeoff(p).error + 0.36
    assert.ok(takeoff(p).window)
    update(p, {}, dt)
    assert.equal(p.mode, problem === 'none' ? 'ride' : 'paddle')
  }
})
test('a late pull at neutral trim throws the rider, waiting lets the face pass', () => {
  for (const spot of [hmh, outside]) {
    const p = approachCrest(spot, 3.8)
    const idle = approachCrest(spot, 3.8)
    run(p, 0.6, { frontRight: true })
    run(idle, 0.6)
    assert.equal(idle.mode, 'paddle')
    assert.equal(p.mode, 'fall')
    assert.match(p.notice, /Too steep/)
    assert.equal(p.count, 0)
  }
})

test('with some glide, stepping back saves a late takeoff on either side', () => {
  for (const spot of [hmh, outside]) {
    for (const bigDay of [false, true]) {
      for (const side of ['frontLeft', 'frontRight']) {
        const p = approachCrest(spot, 3.8)
        p.bigDay = bigDay
        p.v = 1.5
        assert.ok(takeoff(p).steepFace)
        run(p, 0.16, { [side]: true })
        run(p, 0.4, { [side]: true, back: true })
        run(p, 0.9, { [side]: true })
        assert.equal(p.mode, 'ride')
        assert.equal(p.wave, 11)
        assert.ok(p.trim < -0.3 && p.ride > 4)
        run(p, 0.5, { up: true })
        assert.ok(Math.abs(p.trim) < 0.05)
        assert.equal(p.mode, 'ride')
      }
    }
  }
})

test('a single last-second pull from rest cannot catch a steep wave', () => {
  const p = approachCrest(outside, 3.8)
  run(p, 0.16, { frontRight: true })
  run(p, 0.4, { frontRight: true, back: true })
  run(p, 0.9, { frontRight: true })
  assert.equal(p.count, 0)
  assert.equal(p.mode, 'paddle')
})

test('tail pressure alone cannot catch a steep face without a full pull', () => {
  const p = approachCrest(outside, 3.8)
  p.v = 3
  run(p, 0.35, { frontRight: true, back: true })
  run(p, 0.1, { back: true })
  run(p, 1.8)
  assert.equal(p.count, 0)
  assert.equal(p.mode, 'paddle')
})
