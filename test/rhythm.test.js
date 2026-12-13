import { test } from 'node:test'
import assert from 'node:assert/strict'
import { start, update, crest, speed, bend, takeoff, pivot } from '../src/surf.js'
import { rhythmBonus, fullPull } from '../src/paddle.js'
import { inside, hmh, outside } from '../src/bay.js'
import { paddle } from './inputs.js'

const dt = 1 / 90
function step(p, key, frames) {
  for (let i = 0; i < frames; i++) update(p, key ? { [key]: true } : {}, dt)
}

test('alternating deep front strokes build drive once per pull and cap at 12%', () => {
  for (const first of ['frontLeft', 'frontRight']) {
    const p = start(true, inside)
    const a = p.paddle
    const peaks = []
    let strokes = 0
    for (let i = 0; i < 520; i++) {
      const wasFull = a.work >= fullPull
      update(p, paddle(p, first), dt)
      if (a.strokes) {
        const index = a.strokes - 1
        peaks[index] = Math.max(peaks[index] || 0, p.v * 3.6)
      }
      if (!wasFull && a.work >= fullPull) {
        strokes++
        assert.equal(a.rhythm, Math.min(5, strokes))
        assert.equal(rhythmBonus(a), [0, 0.03, 0.06, 0.09, 0.12][a.rhythm - 1])
      }
    }
    assert.ok(strokes >= 6)
    // Peak km/h for pulls held through to the hip on flat water.
    assert.ok(peaks[0] > 3 && peaks[0] < 4.5)
    assert.ok(peaks[1] > 6 && peaks[1] < 9)
    assert.ok(peaks[2] > 10 && peaks[2] < 13)
    assert.ok(peaks[3] > 13 && peaks[3] < 16)
    assert.ok(peaks[4] > 16.5 && peaks[4] < 17.1)
    step(p, null, 120)
    assert.equal(a.rhythm, 0)
  }
})

test('pausing loses the bonus, and coasting to a stop resets the speed buildup', () => {
  const p = start(true, inside)
  for (let i = 0; i < 420; i++) update(p, paddle(p, 'frontRight'), dt)
  assert.equal(rhythmBonus(p.paddle), 0.12)
  step(p, null, 120)
  assert.equal(rhythmBonus(p.paddle), 0)
  assert.ok(p.v > 1)
  step(p, null, 90 * 16)
  assert.ok(p.v < 0.1)
  step(p, 'frontRight', 55)
  assert.equal(p.paddle.rhythm, 1)
  assert.ok(p.v * 3.6 > 3 && p.v * 3.6 < 4.5)
})

test('short, repeated, delayed or wide strokes and pivots break the cadence', () => {
  for (const miss of ['short', 'repeat', 'pause', 'sweep', 'pivot']) {
    const p = start(true, inside)
    step(p, 'frontRight', 52)
    step(p, 'frontLeft', 91)
    assert.equal(p.paddle.rhythm, 2)
    if (miss === 'short') {
      step(p, 'frontRight', 60)
      step(p, null, 1)
    } else if (miss === 'pause') step(p, 'frontLeft', 118)
    else if (miss === 'repeat') {
      step(p, null, 2)
      step(p, 'frontLeft', 20)
    } else if (miss === 'sweep') step(p, 'right', 30)
    else {
      pivot(p)
      step(p, null, 1)
    }
    assert.equal(p.paddle.rhythm, 0, miss)
  }
})

function atFace(spot, degrees, distance) {
  const p = start(true, spot)
  p.t = (p.z - distance - crest(p.x, 0, 11)) / speed
  const normal = Math.PI + Math.atan(bend(p.x + 0.5) - bend(p.x - 0.5))
  p.yaw = normal + (degrees * Math.PI) / 180
  return p
}

test('speed can save a late angled drop, but cannot replace a deep pull or catch a closing lip', () => {
  for (const spot of [hmh, outside]) {
    const p = atFace(spot, 38, 1.3)
    p.v = 4.3
    p.paddle.lastPull = p.t
    assert.ok(!takeoff(p).ready)
    p.paddle.lastFull = p.t
    const slow = takeoff({ ...p, v: 2.6 })
    assert.ok(!slow.aligned && !slow.window)
    update(p, {}, dt)
    assert.equal(p.mode, 'ride')
  }
  const closing = atFace({ x: outside.x, z: outside.z + 43 }, 0, 4)
  closing.v = 4.6
  closing.paddle.lastPull = closing.paddle.lastFull = closing.t
  closing.paddle.rhythm = 5
  assert.ok(takeoff(closing).late && !takeoff(closing).window)
})

test('a sprint catches a steep face from either side at 40 degrees but misses at 50', () => {
  for (const spot of [hmh, outside]) {
    for (const degrees of [-50, -40, 40, 50]) {
      const p = atFace(spot, degrees, 4.2 * speed)
      for (let i = 0; i < 810 && p.mode === 'paddle'; i++) {
        update(p, paddle(p, 'frontRight'), dt)
        if (p.z < crest(p.x, p.t, 11) - 1) break
      }
      assert.equal(p.count, Math.abs(degrees) === 40 ? 1 : 0)
      if (p.count) assert.equal(p.wave, 11)
    }
  }
})

test('even at full rhythm the local crest gains on the paddler every step', () => {
  const p = atFace(hmh, 0, 7 * speed)
  let gap = p.z - crest(p.x, p.t, 11)
  let fastest = 0
  for (let i = 0; i < 900; i++) {
    update(p, paddle(p), dt)
    assert.equal(p.mode, 'paddle')
    const next = p.z - crest(p.x, p.t, 11)
    assert.ok((gap - next) / dt > 0.8)
    gap = next
    fastest = Math.max(fastest, p.v)
  }
  assert.ok(fastest > 4.6 && fastest < speed)
})
