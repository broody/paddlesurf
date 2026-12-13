import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {
  kahalewai,
  launch,
  fromLayout,
  seaDistance,
  shelfWidth,
  clearShore,
  school,
  memorial,
} from '../src/bay.js'
import { land } from '../src/land.js'
import { sand } from '../src/surf.js'

test('the park trace preserves the pockets of water behind both points', () => {
  const at = (u, v) => {
    const { x, z } = fromLayout(u, v)
    return seaDistance(x, z)
  }
  // Following the same east-west transect crosses sand, water, then land.
  for (const [v, spit, pocket, inland] of [
    [696, 710, 766, 818],
    [484, 500, 556, 680],
  ]) {
    assert.ok(at(spit, v) < 0)
    assert.ok(at(pocket, v) > 0)
    assert.ok(at(inland, v) < 0)
  }
  for (const pt of [memorial, school]) assert.ok(seaDistance(pt.x, pt.z) < 0)
  for (const [u, v] of [
    [335, 322],
    [458, 383],
    [510, 498],
    [640, 473],
    [712, 557],
    [693, 677],
    [847, 973],
  ]) {
    assert.ok(Math.abs(at(u, v)) < 1.5)
  }
})

test('the board slides into the pocket on the landward side of the Kahalewai spit', () => {
  const p = fromLayout(754, 696)
  const start = p.z
  assert.ok(clearShore(p, 1.4))
  assert.ok(p.z > start)
  assert.ok(seaDistance(p.x, p.z) > 1.3)
})

test('rock shelves frame the point and leave the cove and beach entries open', () => {
  for (const x of [kahalewai.x, 96, launch.x]) assert.equal(shelfWidth(x), 0)
  assert.ok(shelfWidth(280) > shelfWidth(18))
  assert.ok(shelfWidth(18) > 0)
})

test('both walk-in routes have room for the rider and board above the sand', () => {
  const scene = new T.Scene()
  const wind = land(scene)
  wind(0)
  scene.updateMatrixWorld()
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0), 0, 2.2)
  for (const beach of [launch, kahalewai]) {
    for (const offset of [-1, 0, 1]) {
      const yaw = beach.yaw || 0
      for (let d = 6; d >= -1; d--) {
        const x = beach.x - d * Math.sin(yaw) + offset * Math.cos(yaw)
        const z = beach.z + d * Math.cos(yaw) + offset * Math.sin(yaw)
        const ground = sand(x, z)
        ray.ray.origin.set(x, ground + 2.1, z)
        const [hit] = ray.intersectObjects(scene.children)
        assert.ok(
          hit && Math.abs(hit.point.y - ground) < 0.1,
          `blocked or missing sand at ${x}, ${z}`,
        )
      }
    }
  }
})
