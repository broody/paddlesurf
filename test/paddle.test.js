import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3, Euler, Line3 } from 'three'
import { inside } from '../src/bay.js'
import { start, update, pivot } from '../src/surf.js'
import { paddlePose, solveElbow, paddleLength } from '../src/paddle.js'

const dt = 1 / 90
const afloat = () => start(true, inside)
const distance = (a, b, h) =>
  new Line3(a, b).closestPointToPoint(h, true, new Vector3()).distanceTo(h)

test('both hands exchange roles without the shaft or arms entering the head', () => {
  const p = afloat()
  for (const side of [-1, 1])
    for (const lean of [-1, 0, 1]) {
      p.lean = lean
      p.paddle.side = side
      for (const part of ['stroke', 'front', 'swap', 'brace']) {
        for (let frame = 0; frame <= 100; frame++) {
          p.paddle.front = part === 'front'
          p.paddle.phase = part === 'stroke' || p.paddle.front ? frame / 100 : 0
          p.paddle.swap = part === 'swap' ? frame / 100 : 0
          p.mode = part === 'brace' ? 'ride' : 'paddle'
          p.ride = frame / 25
          const { pitch, twist, grip, tip, hands, ride } = paddlePose(p)
          const hip = new Vector3(lean * 0.065, 0.761 - 0.112 * ride, 0.015)
          const torso = new Euler(pitch, twist, -lean * (0.09 + 0.18 * ride))
          const head = new Vector3(0, 0.78, -0.02).applyEuler(torso).add(hip)
          assert.ok(distance(grip, tip, head) > 0.23)
          assert.ok(Math.abs(grip.distanceTo(tip) - paddleLength) < 1e-6)
          if (part === 'swap') assert.ok(tip.y > 0)
          for (const s of [-1, 1]) {
            const shoulder = new Vector3(s * 0.216, 0.449, 0).applyEuler(torso).add(hip)
            const { hand, lower } = hands[(s + 1) / 2]
            const elbow = solveElbow(shoulder, hand, s, lower)
            assert.ok(Math.abs(elbow.distanceTo(hand) - 0.343) < 0.00001)
            assert.ok(Math.abs(elbow.distanceTo(shoulder) - 0.318) < 0.00001)
            assert.ok(distance(shoulder, elbow, head) > 0.24)
            assert.ok(distance(elbow, hand, head) > 0.24)
          }
        }
      }
    }
})

test('a tap released before planting generates no force, a longer hold immerses the blade', () => {
  for (const key of ['frontLeft', 'frontRight', 'left', 'right']) {
    const p = afloat()
    update(p, { [key]: true }, dt)
    for (let i = 0; i < 60; i++) update(p, {}, dt)
    assert.equal(p.v, 0)
    assert.equal(p.yaw, 0)
    for (let i = 0; i < 32; i++) update(p, { [key]: true }, dt)
    assert.ok(p.paddle.depth > 0.15 && p.power > 0)
    assert.equal(Math.sign(p.paddle.blade.x - p.x), p.paddle.side)
    update(p, {}, dt)
    assert.equal(p.power, 0)
    assert.equal(p.paddle.contact, 0)
    assert.ok(p.paddle.exit > 0)
  }
})
test('holding through a pull adds speed and turning without auto-repeat', () => {
  for (const key of ['frontRight', 'right']) {
    const short = afloat(),
      long = afloat()
    for (let i = 0; i < 140; i++) {
      update(short, { [key]: i < 30 }, dt)
      update(long, { [key]: true }, dt)
    }
    assert.equal(long.paddle.strokes, 1)
    assert.equal(long.power, 0)
    assert.ok(long.v > short.v * 1.65)
    assert.ok(long.yaw < short.yaw && short.yaw < 0)
    assert.ok(long.paddle.work > short.paddle.work)
  }
})
test('forward catches reach farther toward the nose, sweeps turn away from the blade', () => {
  for (const side of [-1, 1]) {
    const f = afloat(),
      s = afloat()
    f.paddle.side = s.paddle.side = side
    for (let i = 0; i < 80; i++) {
      update(f, { [side < 0 ? 'frontLeft' : 'frontRight']: true }, dt)
      update(s, { [side < 0 ? 'left' : 'right']: true }, dt)
      if (i === 18) assert.ok(paddlePose(f).tip.z < paddlePose(s).tip.z - 0.25)
      if (i === 35) assert.ok(Math.abs(paddlePose(f).tip.x) < Math.abs(paddlePose(s).tip.x) - 0.3)
    }
    assert.ok(-side * f.yaw > 0.02 && -side * f.yaw < 0.09)
    assert.ok(-side * s.yaw > 0.5)
    assert.ok(f.v > s.v)
  }
})
test('reversing a turn swaps hands before producing opposing torque', () => {
  const p = afloat()
  for (let i = 0; i < 35; i++) update(p, { right: true }, dt)
  assert.ok(p.yaw < 0)
  let swapped = false
  for (let i = 0; i < 120; i++) {
    update(p, { left: true }, dt)
    if (p.paddle.swap) {
      swapped = true
      assert.equal(p.paddle.contact, 0)
      assert.equal(p.power, 0)
    }
    if (p.turn > 0) {
      assert.ok(swapped)
      assert.equal(p.paddle.side, -1)
      assert.ok(p.paddle.contact > 0)
      return
    }
  }
  assert.fail('new turn never engaged')
})
test('pivot waits for water contact and settles facing shore', () => {
  const p = afloat()
  pivot(p)
  for (let i = 0; i < 180; i++) {
    update(p, {}, dt)
    if (i < 30) assert.equal(p.yaw, 0)
  }
  assert.equal(p.pivot, false)
  assert.equal(Math.abs(p.yaw), Math.PI)
})

test('releasing at any point in the reach or drive keeps the shaft rigid', () => {
  const p = afloat()
  for (const front of [true, false]) {
    for (const side of [1, -1]) {
      for (let i = 1; i <= 64; i++) {
        for (let j = 1; j <= 18; j++) {
          Object.assign(p.paddle, { front, side, phase: i / 100, exit: j / 18 })
          const { grip, tip } = paddlePose(p)
          assert.ok(Math.abs(grip.distanceTo(tip) - paddleLength) < 1e-6)
        }
      }
    }
  }
})
test('overlapping key presses hand off once and never create repeated strokes', () => {
  const p = afloat()
  for (let i = 0; i < 170; i++) update(p, { frontRight: true, frontLeft: i >= 45 }, dt)
  assert.equal(p.paddle.side, -1)
  assert.equal(p.paddle.strokes, 2)
  assert.equal(p.power, 0)
})

test('repeated side changes keep the blade forward and move both grips smoothly', () => {
  for (const [first, next] of [
    ['frontRight', 'frontLeft'],
    ['left', 'right'],
    ['frontLeft', 'right'],
  ]) {
    const p = afloat()
    p.paddle.side = first === 'frontRight' ? 1 : -1
    for (let i = 0; i < 54; i++) update(p, { [first]: true }, dt)
    let previous = paddlePose(p)
    let swaps = 0
    for (let i = 0; i < 55; i++) {
      update(p, { [next]: true }, dt)
      const pose = paddlePose(p)
      if (p.paddle.swap) {
        swaps++
        assert.ok(pose.tip.y > 0 && pose.tip.z < -1.3)
        assert.ok((pose.tip.x - previous.tip.x) * p.paddle.side < 0)
        assert.ok(pose.hands[0].hand.distanceTo(pose.hands[1].hand) > 0.09)
      }
      assert.ok(pose.tip.distanceTo(previous.tip) < 0.19)
      for (let j = 0; j < 2; j++)
        assert.ok(pose.hands[j].hand.distanceTo(previous.hands[j].hand) < 0.075)
      previous = pose
    }
    assert.ok(swaps > 0 && p.paddle.contact > 0)
  }
})
