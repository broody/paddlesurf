import { approach, retrieve } from './inputs.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { start, update, boardPose, rideWeight, pivot, angle } from '../src/surf.js'
import { hmh, outside, inside } from '../src/bay.js'

const dt = 1 / 90
function advance(p, seconds, keys = {}) {
  for (let i = 0; i < Math.round(seconds / dt); i++) update(p, keys, dt)
}
function catchWave(spot = hmh) {
  const p = start(true, spot)
  pivot(p)
  for (let i = 0; i < 90 * 16 && !p.count; i++) update(p, approach(p), dt)
  assert.equal(p.mode, 'ride')
  return p
}

test('the takeoff adds a temporary forward shift without changing the selected trim', () => {
  const p = catchWave()
  advance(p, 0.4)
  assert.equal(p.trim, 0)
  assert.ok(rideWeight(p) > 0)
  advance(p, 1)
  assert.ok(Math.abs(rideWeight(p)) < 0.001)
})
test('weight affects the board pitch, speed and distance covered on the face', () => {
  const forward = catchWave(),
    neutral = catchWave(),
    back = catchWave()
  for (const p of [forward, neutral, back]) advance(p, 1)
  advance(forward, 0.88, { up: true })
  advance(neutral, 0.88)
  advance(back, 0.88, { back: true })
  assert.ok(forward.v > neutral.v && neutral.v > back.v)
  assert.ok(forward.ride > neutral.ride && neutral.ride > back.ride)
  const pitch = boardPose(neutral).rotation.x
  assert.ok(boardPose({ ...neutral, trim: forward.trim }).rotation.x < pitch)
  assert.ok(boardPose({ ...neutral, trim: back.trim }).rotation.x > pitch)
})
test('a carve loads the tail and pressing back tightens the same turn', () => {
  const normal = catchWave(),
    back = catchWave()
  advance(normal, 1.3)
  advance(back, 1.3)
  const startYaw = normal.yaw
  advance(normal, 0.55, { right: true })
  advance(back, 0.55, { right: true, back: true })
  assert.ok(rideWeight(normal) < -0.2)
  assert.ok(rideWeight(back) < rideWeight(normal))
  assert.ok(angle(back.yaw - startYaw) > angle(normal.yaw - startYaw))
  assert.ok(back.v < normal.v)
})
test('both warning zones allow recovery before the rider loses the wave', () => {
  for (const keys of [{ up: true }, { back: true }]) {
    const p = catchWave()
    advance(p, 1)
    advance(p, 1.2, keys)
    assert.ok(Math.abs(p.trim) > 0.7)
    const position = p.trim
    advance(p, 0.12)
    assert.equal(p.trim, position)
    advance(p, 1.2, { back: keys.up, up: keys.back })
    assert.ok(Math.abs(p.trim) < 0.001)
    assert.equal(p.mode, 'ride')
  }
})
test('too much nose weight pearls and remounts, while tail braking exits upright', () => {
  for (const spot of [inside, hmh, outside]) {
    const nose = catchWave(spot)
    advance(nose, 2.1, { up: true })
    assert.equal(nose.mode, 'fall')
    assert.ok(nose.pearl)
    assert.match(nose.notice, /Pearled/)
    assert.equal(nose.trim, 0)
    retrieve(nose)
    assert.equal(nose.mode, 'paddle')
    assert.equal(nose.pearl, false)
    const tail = catchWave(spot)
    advance(tail, 1.6, { back: true })
    assert.equal(tail.mode, 'paddle')
    assert.equal(tail.trim, 0)
    assert.ok(tail.best > 0)
    assert.match(tail.notice, /Slipped off the back/)
  }
})
