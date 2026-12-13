import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { hmh, inside, outside } from '../src/bay.js'
import { createFollowCamera } from '../src/camera.js'
import { angle, boardPose, breakingWaveAt, pivot, start, takeoff, update } from '../src/surf.js'
import { approach } from './inputs.js'

function ride(spot, aspect = 1.6) {
  const p = start(true, spot)
  const camera = new PerspectiveCamera(aspect < 1 ? 58 : 48, aspect, 0.08, 2400)
  const follow = createFollowCamera(p)
  function frame(keys, orbit = 0, alternate = false) {
    for (let i = 0; i < 3; i++) update(p, keys, 1 / 90)
    const deck = boardPose(p).height
    follow(camera, p, deck, takeoff(p), 1 / 30, orbit, 0, alternate)
    camera.updateMatrixWorld()
    return new Vector3(p.x, deck + 0.85, p.z).project(camera)
  }
  pivot(p)
  for (let i = 0; i < 600 && p.mode !== 'ride'; i++) frame(approach(p))
  assert.equal(p.mode, 'ride')
  return { p, camera, frame }
}

test('the camera crosses in front on cutbacks and frames the open line on both sides', () => {
  for (const aspect of [1.6, 390 / 844]) {
    for (const spot of [inside, hmh]) {
      const { p, camera, frame } = ride(spot, aspect)
      for (let i = 0; i < 160; i++) {
        const previous = camera.rotation.y
        const rider = frame({ right: i >= 27 && i < 41, left: i >= 90 && i < 118 })
        assert.equal(p.mode, 'ride')
        assert.ok(Math.abs(angle(previous - camera.rotation.y)) < 0.13)
        assert.ok(Math.abs(rider.x) < 0.4 && Math.abs(rider.y) < 0.5)
        if (i > 20) assert.ok(camera.position.z > p.z)
        if (i === 75 || i === 155) {
          const direction = Math.sign(Math.sin(p.yaw))
          assert.equal(direction, i === 75 ? -1 : 1)
          assert.ok((camera.position.x - p.x) * direction < -3)
          assert.ok(rider.x * direction < 0)
        }
      }
    }
  }
})

test('the orbit clears the peeling lip or looks into the barrel on a closeout', () => {
  for (const escape of [true, false]) {
    const { p, camera, frame } = ride(outside)
    let turn = 0
    for (let i = 0; i < 200; i++) {
      const curl = breakingWaveAt(p.x, p.z, p.t, p.bigDay)?.curl ?? 0
      if (!turn && curl > 0.32) turn = p.t
      frame({ right: escape && turn > 0 && p.t - turn < 0.63 })
      if (p.mode === 'fall') break
      if (escape && i > 175) {
        // Keep the eye on the trailing side but well in front of the lip.
        assert.ok(camera.position.x > p.x && camera.position.z > p.z + 5)
      }
      if (!escape && i > 145) assert.ok(camera.position.x < p.x - 6)
    }
    assert.equal(p.mode, escape ? 'ride' : 'fall')
  }
})

test('drag releases back to auto and the barrel view switches to a closer side angle', () => {
  const { p, camera, frame } = ride(hmh)
  for (let i = 0; i < 45; i++) frame({})
  const front = camera.rotation.y
  for (let i = 0; i < 30; i++) frame({}, 1)
  assert.ok(Math.abs(angle(camera.rotation.y - front)) > 0.9)
  for (let i = 0; i < 30; i++) frame({}, 0, true)
  assert.ok(camera.position.x < p.x - 5)
  assert.ok(Math.abs(camera.position.z - p.z) < 1)
  assert.ok(camera.position.distanceTo(new Vector3(p.x, boardPose(p).height, p.z)) < 6.5)
  for (let i = 0; i < 55; i++) frame({})
  assert.ok(Math.abs(angle(camera.rotation.y - front)) < 0.05)
})

test('the barrel view stays at the open end through a carve until switched back', () => {
  for (const aspect of [1.6, 390 / 844]) {
    const { p, camera, frame } = ride(outside, aspect)
    let turn = 0
    for (let i = 0; i < 245; i++) {
      if (!turn && breakingWaveAt(p.x, p.z, p.t, p.bigDay)?.curl > 0.32) turn = p.t
      const elapsed = turn ? p.t - turn : 0
      const rider = frame({ right: turn > 0 && elapsed < 0.63 }, 0, elapsed > 0.4 && elapsed < 3)
      assert.equal(p.mode, 'ride')
      if (elapsed > 1 && elapsed < 3) {
        assert.ok(camera.position.x < p.x - 5)
        assert.ok(Math.abs(camera.position.z - p.z) < 1)
        assert.ok(Math.abs(rider.x) < 0.35 && Math.abs(rider.y) < 0.5)
      }
    }
    assert.ok(turn > 0 && camera.position.x > p.x + 3)
  }
})

test('while paddling, looking back is momentary', () => {
  const p = start(true, inside)
  const camera = new PerspectiveCamera(48, 1.6, 0.08, 2400)
  const follow = createFollowCamera(p)
  for (const held of [true, false]) {
    for (let i = 0; i < 30; i++)
      follow(camera, p, boardPose(p).height, takeoff(p), 1 / 30, 0, 0, held)
    assert.equal(camera.position.z < p.z, held)
  }
})
