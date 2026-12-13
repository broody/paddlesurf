import { test } from 'node:test'
import assert from 'node:assert/strict'
import { surferArm, surferPose } from '../src/surfer-pose.js'

function paddleHand(phase, side) {
  const rider = { phase, sit: 0, walk: 0, stand: 0, lean: 0, age: 0 }
  return surferArm(rider, surferPose(rider), side).wrist
}

test('both prone strokes pull toward the tail underwater and return forward above the rail', () => {
  for (const side of [-1, 1]) {
    let underwater = 0
    for (let i = 0; i < 180; i++) {
      const t = (i * Math.PI) / 90
      const hand = paddleHand(t, side)
      const next = paddleHand(t + 0.01, side)
      if (hand.y < -0.05) {
        assert.ok(next.z > hand.z)
        assert.ok(paddleHand(t, -side).y > 0.1)
        underwater++
      }
      if (hand.y > 0.1) assert.ok(next.z < hand.z)
    }
    assert.ok(underwater > 60)
  }
})

test('the shoulders alternate and the elbow leads the recovery on both boards', () => {
  for (const long of [true, false]) {
    const rider = { long, sit: 0, walk: 0, stand: 0, lean: 0, age: 0 }
    for (const side of [-1, 1]) {
      const armAt = (phase) => {
        rider.phase = phase
        return surferArm(rider, surferPose(rider), side)
      }
      const pull = armAt(side > 0 ? 1.5 * Math.PI : Math.PI / 2)
      const recovery = armAt(side > 0 ? Math.PI / 2 : 1.5 * Math.PI)
      assert.ok(recovery.elbow.y > recovery.wrist.y + 0.12)
      assert.ok(recovery.shoulder.y > pull.shoulder.y + 0.08)
      let last
      for (let j = 0; j <= 360; j++) {
        const { shoulder, elbow, wrist } = armAt((Math.PI * j) / 180)
        assert.ok(Math.abs(shoulder.distanceTo(elbow) - 0.31) < 1e-6)
        assert.ok(Math.abs(elbow.distanceTo(wrist) - 0.268) < 1e-6)
        if (last) assert.ok(elbow.distanceTo(last) < 0.02)
        last = elbow
        // Check the smallest rider against the widest part of either rail.
        for (let i = 0; i <= 10; i++) {
          const point = elbow
            .clone()
            .lerp(wrist, i / 10)
            .multiplyScalar(0.92)
          if (Math.abs(point.y) < 0.04) assert.ok(side * point.x > (long ? 0.292 : 0.25) + 0.04)
        }
      }
    }
  }
})

test('there are no elbow flips when lying down or popping up midway through a stroke', () => {
  for (const key of ['walk', 'sit', 'stand']) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 32; i++) {
        const rider = {
          phase: (i * Math.PI) / 16,
          walk: 0,
          sit: 0,
          stand: 0,
          lean: 0,
          age: 0,
          long: true,
        }
        let last
        for (let j = 0; j <= 90; j++) {
          rider[key] = j / 90
          const { elbow } = surferArm(rider, surferPose(rider), side)
          if (last) assert.ok(elbow.distanceTo(last) < 0.035)
          last = elbow
        }
      }
    }
  }
})
