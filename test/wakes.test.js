import { test } from 'node:test'
import assert from 'node:assert/strict'
import { paddleHand } from '../src/surfers.js'
import { wakeMap, wakeWidth } from '../src/wakes.js'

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

function density(wakes, x, z) {
  const { data, width } = wakes.texture.image
  const i = Math.floor(((x - wakes.origin.x) * width) / wakeWidth)
  const j = Math.floor(((z - wakes.origin.y) * width) / wakeWidth)
  return data[i + width * j]
}
const ride = { t: 0, mode: 'ride', yaw: 0, x: 0, z: 0, lean: 0, v: 6 }

test('player and both NPC board types leave foam behind their own tails', () => {
  const wakes = wakeMap()
  wakes.record(ride, [
    { ...ride, x: 6, long: true, yaw: Math.PI / 2 },
    { ...ride, x: -6, long: false, yaw: Math.PI },
    { ...ride, x: 12, mode: 'out' },
  ])
  wakes.draw(ride)
  for (const [x, z] of [
    [0, 0.68],
    [5.29, 0],
    [-6, -0.48],
  ]) {
    assert.ok(density(wakes, x, z) > 80)
  }
  for (const [x, z] of [
    [0, -0.68],
    [6.71, 0],
    [-6, 0.48],
    [12, 0.48],
  ]) {
    assert.equal(density(wakes, x, z), 0)
  }
})

test('old foam stays on the turn, fades after a wipeout and clears on restart', () => {
  const wakes = wakeMap()
  const p = { ...ride }
  const draw = (changes) => {
    Object.assign(p, changes)
    wakes.record(p, [])
    wakes.draw(p)
  }
  draw({})
  const fresh = density(wakes, 0, 0.68)
  draw({ t: 1, x: 4, z: -4, yaw: Math.PI / 2 })
  const older = density(wakes, 0, 0.68)
  assert.ok(older > 0 && older < fresh)
  assert.ok(density(wakes, 3.32, -4) > 80)
  draw({ t: 1.4, mode: 'fall' })
  assert.ok(density(wakes, 3.32, -4) > 0)
  draw({ t: 3.3 })
  assert.ok(!wakes.texture.image.data.some(Boolean))
  draw({ t: 4, mode: 'ride' })
  draw({ t: 0, mode: 'paddle' })
  assert.ok(!wakes.texture.image.data.some(Boolean))
})
