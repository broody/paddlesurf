import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { barrels } from '../src/barrels.js'
import { breaker, speed, start, startOutside, surface } from '../src/surf.js'
import { outside } from '../src/bay.js'

test('the rounded lip falls from above the face into the collision zone on both swells', () => {
  const scene = new Scene()
  const render = barrels(scene, {}, '')
  for (const bigDay of [false, true]) {
    const p = startOutside(bigDay)
    const wave = 11
    const age = breaker(outside.x, 0, wave, bigDay).age
    for (const [phase, landed] of [
      [9, false],
      [14, true],
    ]) {
      p.t = (phase - age) / speed
      render(p)
      const lip = scene.children.find((obj) => obj.isMesh && obj.visible)
      assert.ok(lip)
      const { position, section } = lip.geometry.attributes
      let found = false
      for (let j = 0; j < position.count; j++) {
        const x = position.getX(j)
        if (Math.abs(x - outside.x) > 0.14 || section.getX(j) !== 1) continue
        found = true
        const part = breaker(x, p.t, wave, bigDay)
        assert.ok(Math.abs(section.getW(j) - part.drop) < 0.001)
        assert.ok(Math.abs(position.getZ(j) - part.z - part.reach) < 0.88)
        const clearance = position.getY(j) - surface(x, position.getZ(j), p.t, bigDay)
        assert.ok(landed ? clearance < 0 : clearance > 1)
      }
      assert.ok(found)
    }
  }
})

test('the outer barrel and its spray stop drawing at the beach', () => {
  const scene = new Scene()
  const render = barrels(scene, {}, '')
  render({ ...startOutside(), t: 13 })
  assert.ok(scene.children.some((obj) => obj.isPoints && obj.visible))
  render({ ...start(), t: 13 })
  assert.ok(scene.children.every((obj) => !obj.visible))
})
