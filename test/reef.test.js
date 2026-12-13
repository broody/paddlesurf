import { approach, paddle, paddleOut, retrieve } from './inputs.js'
import { deckSamples } from '../src/board.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  kahalewai,
  inside,
  rock,
  launch,
  roadEnd,
  roads,
  seaDistance,
  hmh,
  outside,
  distance,
  fromMap,
  shore,
} from '../src/bay.js'
import {
  start,
  startOutside,
  update,
  pivot,
  crest,
  breaker,
  breakingWaveAt,
  faceHeight,
  incomingSwell,
  boardPose,
  surface,
  speed,
  hugeSet,
} from '../src/surf.js'

const dt = 1 / 90
const arrival = (x, z, i) => (z - crest(x, 0, i)) / speed

test('the original Kahalewai Pl beach and new point launch use the same map scale', () => {
  assert.ok(Math.abs(distance(fromMap(1430, 1580), fromMap(1642, 1580)) - 152.4) < 0.001)
  assert.equal(shore(launch.x), launch.z)
  const trail = roads.find((r) => r.trail).points
  assert.ok(distance(start(true, kahalewai), trail.at(-1)) < 7)
  assert.equal(Math.round(distance(kahalewai, roadEnd)), 50)
  assert.equal(Math.round(distance(kahalewai, rock)), 190)
  assert.equal(Math.round(distance(kahalewai, hmh)), 450)
  assert.equal(Math.round(distance(kahalewai, outside)), 613)
  assert.ok(outside.x > hmh.x && outside.z < hmh.z)
  for (const spot of [rock, hmh, outside]) assert.ok(shore(spot.x) - spot.z > 100)
})

test('default wave faces average 10 ft at HMH and 15 ft outside, with smaller good-day surf', () => {
  assert.equal(start().bigDay, true)
  for (const [spot, feet] of [
    [hmh, 10],
    [outside, 15],
  ]) {
    const { x, z } = spot
    let total = 0
    for (let i = 11; i < 71; i++) {
      const t = arrival(x, z, i)
      // Sample from just behind the peak through the trough on its shoreward side.
      const heights = Array.from({ length: 121 }, (_, j) => surface(x, z - 1 + j * 0.1, t))
      const face = (Math.max(...heights) - Math.min(...heights)) / 0.3048
      assert.ok(Math.abs(face - feet) < 1)
      total += face
      const smaller = faceHeight(x, z, i, false) / 0.3048
      assert.ok(spot === hmh ? smaller > 5 && smaller < 6.1 : smaller > 5.6 && smaller < 7.1)
    }
    assert.ok(Math.abs(total / 60 - feet) < 0.1)
  }
})

test('the larger set comes every sixth crest and the rock stays sheltered on either day', () => {
  let sets = 0
  for (let i = 11; i < 71; i++) {
    if (hugeSet(i, true)) sets++
    const t = arrival(rock.x, rock.z, i)
    assert.equal(surface(rock.x, rock.z, t, true), surface(rock.x, rock.z, t, false))
    assert.ok(surface(rock.x, rock.z, t, true) < 0.7)
  }
  assert.equal(sets, 10)
})

test('a board cannot pass through the exposed rock', () => {
  const p = start(false, { x: rock.x, z: rock.z + 7 })
  for (let i = 0; i < 90 * 6; i++) update(p, paddle(p), dt)
  assert.ok(p.z - rock.z >= 2.34 && p.z - rock.z < 2.5)
  assert.equal(p.mode, 'paddle')
})

test('paddling through the shallows at both coves keeps forward motion', () => {
  // The old slope-based buffer blocked these lines well out in the water.
  for (const [x, z, direction, seconds] of [
    [211, -258, -1, 1.5],
    [169, -268, 1, 2.4],
    [-17, -55, 1, 1],
  ]) {
    const p = start(true, { x, z })
    p.v = 3
    p.yaw = (direction * Math.PI) / 2
    for (let i = 0; i < seconds * 90; i++) update(p, paddle(p), dt)
    assert.equal(p.mode, 'paddle')
    assert.ok((p.x - x) * direction > 3 * seconds)
    assert.ok(p.v > 2)
  }
})

test('grazing the shoreline lets the board slide along it and turn back out', () => {
  const p = start(true, { x: 213, z: -255 })
  p.v = 3
  p.yaw = Math.PI / 2 + 0.24
  for (let i = 0; i < 270; i++) {
    update(p, paddle(p), dt)
    assert.ok(seaDistance(p.x, p.z) > 0)
  }
  assert.ok(p.x > 221)
  assert.equal(p.mode, 'paddle')
  const z = p.z
  pivot(p)
  for (let i = 0; i < 360; i++) update(p, paddle(p), dt)
  assert.ok(p.z < z - 7)
})

test('the falling lip knocks a paddler off and releases them after the wave passes', () => {
  const p = startOutside(true)
  p.t = arrival(p.x, p.z + 42, 11)
  const wave = breaker(p.x, p.t, 11, true)
  p.z = wave.z + wave.reach
  assert.ok(breakingWaveAt(p.x, p.z, p.t, true).impact)
  pivot(p)
  update(p, paddle(p), dt)
  assert.equal(p.mode, 'fall')
  assert.equal(p.count, 0)
  assert.equal(p.pivot, false)
  assert.equal(p.best, 0)
  retrieve(p)
  assert.equal(p.mode, 'paddle')
})

test('a step back gets the paddler over an unbroken swell and through the open channel', () => {
  for (const [dx, dz] of [
    [0, 0],
    [-34, 40],
  ]) {
    const p = startOutside(true)
    p.x += dx
    p.t = arrival(p.x, p.z + dz, 11)
    p.z = crest(p.x, p.t, 11) + 6
    for (let i = 0; i < 180; i++) update(p, { ...paddle(p), back: i < 36 }, dt)
    assert.equal(p.mode, 'paddle')
    assert.ok(p.z < crest(p.x, p.t, 11))
  }
})

function paddleToPoint(first, targetDistance) {
  const p = start()
  assert.equal(p.mode, 'walk')
  for (let i = 0; i < 90 * 60 && p.z > hmh.z && distance(p, hmh) > targetDistance; i++) {
    update(p, paddleOut(p, first), dt)
    assert.ok(!p.recovery, p.notice)
  }
  assert.equal(p.mode, 'paddle')
  return p
}
test('alternating front pulls reaches the HMH lineup from either starting side', () => {
  assert.equal(Math.round(distance(launch, hmh)), 151)
  for (const first of ['frontLeft', 'frontRight']) {
    const p = paddleToPoint(first, 0)
    assert.ok(distance(p, hmh) < 8)
    assert.ok(Math.abs(p.yaw) < 0.1)
  }
})
test('the rider can catch a wave at HMH and land back on Point beach', () => {
  const p = paddleToPoint('frontRight', 7)
  assert.ok(distance(p, hmh) <= 7)
  pivot(p)
  for (let i = 0; i < 90 * 65 && p.mode !== 'walk'; i++) {
    update(p, p.count ? paddle(p) : approach(p), dt)
  }
  assert.ok(p.count > 0)
  assert.equal(p.mode, 'walk')
  assert.equal(p.beach, launch)
  assert.ok(distance(p, launch) < 10)
})
test('paddling from Kahalewai Pl can reach HMH and continue around the point', () => {
  const p = start(true, kahalewai)
  for (const spot of [inside, hmh, outside]) {
    for (let i = 0; i < 90 * 180 && distance(p, spot) > 8; i++) {
      // Re-aim periodically to compensate for the shoreward drift.
      if (i % 450 === 0) p.yaw = Math.atan2(spot.x - p.x, p.z - spot.z)
      update(p, paddleOut(p), dt)
    }
    assert.ok(distance(p, spot) <= 12)
    assert.equal(p.mode, 'paddle')
  }
})

test('a ride at HMH breaks into smaller water before the point on both days', () => {
  for (const day of [false, true]) {
    const p = start(day, hmh)
    pivot(p)
    for (let i = 0; i < 90 * 48 && !p.until; i++) update(p, approach(p), dt)
    assert.equal(p.count, 1)
    assert.ok(p.best > 70)
    assert.equal(p.mode, 'paddle')
    assert.ok(shore(p.x) - p.z > 8)
  }
})

test('on both days an outer ride closes out down the middle but the rider can turn into the open shoulder', () => {
  for (const bigDay of [false, true]) {
    for (let offset = 0; offset < 10; offset += 0.5) {
      for (const escape of [true, false]) {
        const p = startOutside(bigDay)
        p.t = offset
        pivot(p)
        let turn = 0
        for (let i = 0; i < 90 * 65 && !p.until; i++) {
          const section = breakingWaveAt(p.x, p.z, p.t, bigDay)
          if (escape && p.mode === 'ride' && section?.curl > 0.32 && !turn) turn = p.t
          update(
            p,
            {
              ...approach(p),
              right: turn > 0 && p.t - turn < 0.63,
            },
            dt,
          )
        }
        assert.equal(p.count, 1)
        if (escape) {
          assert.equal(p.mode, 'paddle')
          assert.ok(p.best > 95)
        } else {
          assert.equal(p.mode, 'fall')
          assert.match(p.notice, /Wipeout/)
          assert.ok(p.best > 5)
        }
      }
    }
  }
})

test('a timely step back clears the crest, a late or missed step buries the nose', () => {
  for (const spot of [hmh, outside]) {
    for (const bigDay of [false, true]) {
      for (const delay of [0.5, 1.15, Infinity]) {
        const p = start(bigDay, spot)
        p.v = 3.1
        p.t = arrival(p.x, p.z - 13, 11)
        assert.ok(incomingSwell(p))
        let clearance = Infinity
        for (let i = 0; i < 270 && !p.recovery; i++) {
          const time = i * dt
          update(p, { ...paddle(p), back: time >= delay && time < delay + 0.4 }, dt)
          if (p.recovery) break
          const { height, rotation } = boardPose(p)
          const nose = deckSamples[0].clone().applyEuler(rotation)
          const water = surface(p.x + nose.x, p.z + nose.z, p.t, bigDay)
          clearance = Math.min(clearance, height + nose.y - water)
        }
        if (delay === 0.5) {
          assert.ok(clearance > 0)
          assert.equal(p.mode, 'paddle')
          assert.ok(p.z < crest(p.x, p.t, 11))
        } else {
          assert.ok(clearance < -0.1)
          assert.equal(p.mode, 'fall')
          assert.match(p.notice, /Nose buried/)
          assert.ok(p.recovery.forward)
          retrieve(p, 'up')
          assert.equal(p.dive, 0)
          assert.equal(p.mode, 'paddle')
          assert.equal(p.recovery, null)
        }
      }
    }
  }
})

test('the floating deck clears steep waves before any load from a buried nose', () => {
  for (const spot of [hmh, outside]) {
    for (const yaw of [0, 0.45, -0.45, Math.PI, Math.PI + 0.38]) {
      const p = start(true, spot)
      p.yaw = yaw
      for (let d = -10; d <= 10; d += 0.1) {
        p.t = arrival(p.x, p.z - d, 11)
        const { height, rotation } = boardPose(p)
        for (const local of deckSamples) {
          const offset = local.clone().applyEuler(rotation)
          const water = surface(p.x + offset.x, p.z + offset.z, p.t)
          assert.ok(height + offset.y - water > 0.045)
        }
      }
    }
  }
})

test('timed strokes catch both big faces even when the tail gets lifted between pulls', () => {
  for (const spot of [hmh, outside]) {
    for (const lead of [2.4, 2.6, 2.8]) {
      for (let i = 0; i < 20; i++) {
        const p = start(true, spot)
        p.t = i * 0.5
        pivot(p)
        for (let j = 0; j < 90 * 16 && !p.count; j++) {
          update(p, approach(p, lead), dt)
        }
        assert.equal(p.mode, 'ride')
      }
    }
  }
})
