import { approach, paddleOut } from './inputs.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startOutside, pivot, update, boardPose, rideWeight, incomingSwell } from '../src/surf.js'
import { advanceStance, solveKnee, stancePose } from '../src/stance.js'
import { deckHeight } from '../src/board.js'

const dt = 1 / 90
function advance(p, seconds, keys = {}) {
  for (let i = 0; i < Math.round(seconds / dt); i++)
    update(p, typeof keys === 'function' ? keys(p) : keys, dt)
}
function takeoff() {
  const p = startOutside()
  pivot(p)
  for (let i = 0; i < 1200 && p.mode !== 'ride'; i++) update(p, approach(p), dt)
  assert.equal(p.mode, 'ride')
  return p
}

test('the rider staggers over a swell and squares up again after it passes', () => {
  const p = startOutside()
  const [front, back] = p.stance.feet
  // Sample the stagger as the swell reaches the nose, independent of set timing.
  for (let i = 0; i < 900 && !(incomingSwell(p)?.d < 5.4); i++) update(p, paddleOut(p), dt)
  assert.ok(incomingSwell(p)?.braced)
  assert.ok(back.z > 0.24 && back.z - front.z > 0.24)
  advance(p, 1.8, paddleOut)
  assert.equal(p.mode, 'paddle')
  assert.ok(Math.abs(back.z - front.z) < 0.06)
  assert.equal(p.stance.step, null)
})

test('takeoff plants the tail foot first, then turns the front foot across the pad', () => {
  const p = takeoff()
  const [front, back] = p.stance.feet
  advance(p, 0.14)
  assert.ok(back.lift > 0.05 && front.lift === 0)
  advance(p, 0.24)
  assert.ok(back.lift === 0 && front.lift > 0.035)
  advance(p, 0.4)
  assert.ok(front.z < -0.25 && back.z > 0.35)
  assert.ok(back.yaw < -1.3 && front.yaw < -0.5)
  const { rotation } = boardPose(p)
  const stance = stancePose(p, rotation, rideWeight(p))
  assert.ok(stance.yaw < -0.9)
  assert.ok(stance.hip.y - stancePose(p, rotation, rideWeight(p), 1).hip.y > 0.09)
})

test('the rider steps forward for speed, loads the tail for a carve and recovers after braking', () => {
  const p = takeoff()
  advance(p, 0.85)
  const [front, back] = p.stance.feet
  const nose = front.z,
    tail = back.z
  advance(p, 1.1, { up: true })
  assert.ok(front.z < nose - 0.15 && back.z < tail - 0.15)
  advance(p, 1.1, { back: true })
  advance(p, 0.5)
  assert.equal(front.z, nose)
  assert.equal(back.z, tail)
  advance(p, 0.7, { right: true })
  assert.equal(front.z, nose)
  assert.ok(back.z > tail + 0.13)
  advance(p, 1.65, { back: true })
  assert.equal(p.mode, 'paddle')
  advance(p, 1)
  assert.equal(p.stance.target, 'paddle')
  assert.ok(back.z - front.z < 0.06)
})

test('rapid trim reversals keep one foot planted and both legs within reach', () => {
  const p = takeoff()
  for (let i = 0; i < 500; i++) {
    p.ride += 7 * dt
    p.trim = Math.sin(i * 0.05)
    p.lean = Math.cos(i * 0.083)
    const previous = p.stance.feet.map((f) => ({ ...f }))
    advanceStance(p, dt)
    assert.ok(
      p.stance.feet.some(
        (f, j) =>
          !f.lift && f.z === previous[j].z && f.x === previous[j].x && f.yaw === previous[j].yaw,
      ),
    )
    const { hip, legs } = stancePose(
      p,
      { x: Math.sin(i * 0.023) * 0.76, z: p.lean * 0.32 },
      rideWeight(p),
    )
    for (const [j, { ankle, joint }] of legs.entries()) {
      const foot = p.stance.feet[j]
      const socket = joint.add(hip)
      const knee = solveKnee(socket, ankle, foot.yaw, j ? 1 : -1, p.lean)
      assert.ok(Math.abs(knee.distanceTo(socket) - 0.418) < 1e-6)
      assert.ok(Math.abs(knee.distanceTo(ankle) - 0.41) < 1e-6)
      assert.ok(Math.abs(ankle.y - 0.072 - deckHeight(foot.x, foot.z) - foot.lift) < 1e-6)
    }
  }
})
