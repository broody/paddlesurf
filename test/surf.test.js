import { approach, paddle, retrieve } from './inputs.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { start, update, pivot, crest, surface, spacing } from '../src/surf.js'

import { kahalewai, seaDistance } from '../src/bay.js'
const dt = 1 / 90
function advance(p, seconds, input = {}) {
  for (let frame = 0; frame < Math.round(seconds / dt); frame++)
    update(p, typeof input === 'function' ? input(p) : input, dt)
}
function takeoff(offset = 0) {
  const p = start(true, kahalewai)
  p.t = offset
  advance(p, 21, paddle)
  assert.equal(p.mode, 'paddle')
  assert.ok(p.z < -59)
  pivot(p)
  for (let i = 0; i < 90 * 18; i++) {
    update(p, approach(p, 2.25), dt)
    if (p.mode === 'ride') return p
  }
  assert.fail('Failed takeoff for start offset ' + offset)
}
test('walk into water, time a takeoff and finish the ride across a whole set period', () => {
  for (let offset = 0; offset < 10; offset += 0.25) {
    const p = takeoff(offset)
    advance(p, 12)
    assert.equal(p.count, 1)
    assert.equal(p.mode, 'paddle')
    assert.ok(p.best > 30)
    assert.match(p.notice, /Ride complete/)
  }
})
test('holding a turn across the face produces lateral travel, then a wipeout and recovery', () => {
  const p = takeoff()
  const x = p.x
  advance(p, 0.9, { right: true })
  assert.equal(p.mode, 'ride')
  assert.ok(p.x < x - 1)
  for (let i = 0; i < 90 * 4 && p.mode === 'ride'; i++) update(p, { right: true }, dt)
  assert.equal(p.mode, 'fall')
  retrieve(p)
  assert.equal(p.mode, 'paddle')
  assert.equal(p.yaw, 0)
})
test('waiting without paddling lets a wave pass', () => {
  const p = start(true, kahalewai)
  advance(p, 20, paddle)
  pivot(p)
  advance(p, 15)
  assert.equal(p.count, 0)
  assert.equal(p.mode, 'paddle')
})
test('second paddle-out and landing on the beach', () => {
  const p = takeoff()
  advance(p, 12)
  pivot(p)
  advance(p, 1)
  advance(p, 7, paddle)
  assert.ok(seaDistance(p.x, p.z) > 23)
  pivot(p)
  advance(p, 14, paddle)
  assert.equal(p.mode, 'walk')
})
test('water surface stays continuous at the boundary between two swells', () => {
  for (let t = 0; t < 20; t += 0.2) {
    const z = crest(0, t, 2) + spacing / 2
    assert.ok(Math.abs(surface(0, z + 0.001, t) - surface(0, z - 0.001, t)) < 0.001)
  }
})
