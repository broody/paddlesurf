import { test } from 'node:test'
import assert from 'node:assert/strict'
import { start, update, remount } from '../src/surf.js'
import { inside } from '../src/bay.js'
import { waterEvents } from '../src/water-audio.js'

function recording() {
  const p = start(true, inside),
    listen = waterEvents(),
    sounds = []
  const step = (keys, frames) => {
    for (let i = 0; i < frames; i++) {
      update(p, keys, 1 / 90)
      listen(p, (kind, side, amount) => sounds.push({ kind, side, amount, time: p.t }))
    }
  }
  return { p, step, sounds }
}

test('a canceled reach is silent, each planted stroke sounds on its own side', () => {
  const { step, sounds } = recording()
  step({ frontRight: true }, 6)
  step({}, 40)
  assert.equal(sounds.length, 0)
  step({ frontRight: true }, 75)
  step({ left: true }, 120)
  step({}, 40)
  assert.deepEqual(
    sounds.map(({ kind, side }) => [kind, side]),
    [
      ['plant', 1],
      ['lift', 1],
      ['plant', -1],
      ['lift', -1],
    ],
  )
})
test('chop cannot retrigger entry, and the lift reflects maximum immersion', () => {
  const p = start(true, inside),
    listen = waterEvents(),
    events = []
  p.paddle.phase = 0.25
  for (const depth of [0.05, 0, 0.12, 0.16, 0, 0.04]) {
    p.paddle.depth = depth
    p.paddle.contact = depth * 4
    listen(p, (...args) => events.push(args))
  }
  p.paddle.exit = 0.1
  listen(p, (...args) => events.push(args))
  assert.deepEqual(events, [
    ['plant', 1, 1],
    ['lift', 1, 0.5],
  ])
})
test('a wipeout splash coincides with the rider hitting the water', () => {
  const { p, step, sounds } = recording()
  step({ back: true }, 155)
  step({}, 300)
  assert.equal(sounds.length, 1)
  assert.equal(sounds[0].kind, 'fall')
  assert.ok(Math.abs(sounds[0].time - p.down - remount.impact) < 1 / 90)
})

test('swimming adds hand splashes only when the player starts retrieving', () => {
  const { step, sounds } = recording()
  step({ back: true }, 180)
  step({}, 270)
  assert.equal(sounds.length, 1)
  step({ up: true }, 64)
  assert.ok(sounds.some(({ kind }) => kind === 'plant'))
  assert.equal(sounds.filter(({ kind }) => kind === 'fall').length, 1)
})
