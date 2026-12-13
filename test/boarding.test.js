import { approach } from './inputs.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hmh, outside, launch, kahalewai, shore } from '../src/bay.js'
import { start, update, boardPose, rideWeight, pivot, remount } from '../src/surf.js'
import { stancePose } from '../src/stance.js'
import { launchPose, recoveryPose } from '../src/boarding.js'

const dt = 1 / 90

test('the rider can turn back while lowering the board in the shallows', () => {
  const p = start()
  const carry = launchPose(p, 0)
  p.z = shore(p.x) - 0.4
  const crouch = launchPose(p, 0.12)
  assert.ok(crouch.roll < carry.roll && crouch.hip.y < carry.hip.y)
  for (let i = 0; i < 150; i++) update(p, { back: true }, dt)
  assert.equal(p.mode, 'walk')
  assert.equal(launchPose(p, 0).roll, carry.roll)
})

test('both beaches launch left foot first with the blade clear until standing', () => {
  for (const beach of [launch, kahalewai]) {
    const p = start(true, beach)
    let front = false,
      back = false
    for (let i = 0; i < 450 && p.wet < 1; i++) {
      update(p, { up: true }, dt)
      if (p.mode === 'walk' || p.wet === 1) continue
      const pose = launchPose(p, 0.13 * (1 - p.wet))
      const [left, right] = pose.feet
      if (left.lift > 0.03) {
        front = true
        assert.equal(right.step, 0)
      }
      if (right.lift > 0.03) {
        back = true
        assert.equal(left.step, 1)
      }
      assert.equal(p.paddle.phase, 0)
      assert.equal(p.power, 0)
    }
    assert.ok(front && back)
    assert.equal(p.wet, 1)
    assert.equal(p.paddle.phase, 0)
    assert.equal(p.trim, 0)
  }
})

function wipeout(spot) {
  const p = start(true, spot)
  pivot(p)
  for (let i = 0; i < 2400 && !p.recovery; i++) {
    update(p, p.mode === 'ride' ? { up: spot === hmh } : approach(p), dt)
  }
  assert.equal(p.mode, 'fall')
  return p
}
function poseAt(p, age) {
  while (p.t - p.down < age) update(p, {}, dt)
  const stance = stancePose(p, boardPose(p).rotation, rideWeight(p))
  return recoveryPose(p, stance)
}

test('pearling throws the rider forward and a closing lip knocks him sideways', () => {
  const nose = wipeout(hmh),
    lip = wipeout(outside)
  assert.equal(nose.pearl, true)
  assert.equal(lip.pearl, false)
  const dive = poseAt(nose, 0.47),
    spill = poseAt(lip, 0.47)
  assert.ok(dive.pitch < -1.4 && dive.hip.z < -0.8)
  assert.ok(spill.roll < -1.4 && spill.hip.x > 0.7)
  for (const p of [nose, lip]) {
    const swimming = poseAt(p, 1.07)
    assert.ok(swimming.hip.y < 0 && swimming.brace > 0.99)
    assert.ok(Math.abs(p.yaw) > 0 && Math.abs(p.yaw) < Math.abs(p.recovery.yaw))
    const kneel = poseAt(p, remount.kneeling)
    assert.equal(p.yaw, 0)
    assert.ok(kneel.hip.y > 0.4 && kneel.hip.y < 0.52)
    assert.ok(kneel.feet.every((f) => f.ankle.z > 0.4))
    const step = poseAt(p, 2.29)
    assert.equal(step.feet[0].step, 1)
    assert.ok(step.feet[1].step < 1)
    assert.ok(poseAt(p, 2.85).hip.y > 0.74)
  }
})

test('a forward stroke held while standing up waits until recovery finishes', () => {
  const p = wipeout(outside)
  poseAt(p, 2.2)
  update(p, { frontLeft: true }, dt)
  assert.equal(p.paddle.queued, 'frontLeft')
  for (let i = 0; i < 120 && !p.paddle.phase; i++) {
    update(p, { frontLeft: true }, dt)
    if (p.recovery) assert.equal(p.paddle.phase, 0)
  }
  assert.equal(p.recovery, null)
  assert.ok(p.paddle.front && p.paddle.phase > 0)
})
