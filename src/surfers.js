import * as T from 'three'
import { distance, shore } from './bay.js'
import { mix, sand, smooth, surface } from './surf.js'
import { crowds } from './lineup.js'

const { sin, cos, PI, abs } = Math
const v = (x, y, z) => new T.Vector3(x, y, z)
const up = v(0, 1, 0)
const colors = [0xff633c, 0x27dbbf, 0xffc635, 0xe7fbff, 0x3695dc, 0x193752, 0xef517c, 0x9b69e6]
const skin = [0x9a5035, 0xf3b080, 0xd17c49, 0x83452c, 0xed9969]
const hair = [0x2d1f24, 0x482b1b, 0x191827, 0xcb8141, 0x382323]

// Board-local -Z is the nose. Pull toward +Z under water, then swing
// forward with a high elbow and the hand clear of the rail.
export function paddleHand(phase, side) {
  const stroke = phase + (side > 0 ? PI : 0)
  const pull = sin(stroke)
  const reach = cos(stroke)
  const recovery = Math.max(0, -pull)
  return v(
    side * (0.36 + 0.18 * recovery - 0.035 * pull),
    0.03 - 0.25 * pull + 0.26 * recovery,
    -0.26 - 0.51 * reach,
  )
}

// Hull cross sections have rolled rails, a raised nose and a colored rail band.
function hull(long) {
  const pos = [],
    indices = [],
    tint = []
  const rows = 32,
    sides = 16
  for (let i = 0; i <= rows; i++) {
    const t = (2 * i) / rows - 1
    const radius = Math.max(0, 1 - t * t)
    const w = long ? 0.292 * radius ** 0.35 : 0.25 * radius ** (t < 0 ? 0.88 : 0.57)
    for (let j = 0; j < sides; j++) {
      const a = (j * PI * 2) / sides
      pos.push(
        w * sin(a),
        0.046 * cos(a) * radius ** 0.28 + (t < 0 ? 0.12 : 0.05) * t ** 4,
        t * (long ? 1.43 : 0.94),
      )
      const shade = j === 0 || (i > 23 && i < 26) ? 0.33 : abs(cos(a)) < 0.45 ? 0.6 : 1
      tint.push(shade, shade, shade)
      if (!i) continue
      const k = i * sides + j,
        l = i * sides + ((j + 1) % sides)
      indices.push(k - sides, k, l, l, l - sides, k - sides)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(tint, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// Pack all the surfers into a few draw calls, including the moving limbs.
export function surferView(scene) {
  const batches = []
  function batch(geometry, count) {
    const mesh = new T.InstancedMesh(
      geometry,
      new T.MeshStandardMaterial({
        vertexColors: !!geometry.attributes.color,
        roughness: 0.62,
      }),
      crowds.packed * count,
    )
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    mesh.castShadow = true
    scene.add(mesh)
    batches.push(mesh)
    return mesh
  }
  const boards = [batch(hull(false), 1), batch(hull(true), 1)]
  const round = batch(new T.IcosahedronGeometry(1, 1), 33)
  const bone = batch(new T.CylinderGeometry(0.82, 1, 1, 9), 18)
  const foam = batch(new T.IcosahedronGeometry(1, 0), 30)
  foam.castShadow = false
  const color = new T.Color(),
    transform = new T.Matrix4(),
    root = new T.Matrix4()
  const identity = new T.Quaternion()
  function put(mesh, col, center, size, rotation = identity) {
    transform.compose(center, rotation, size).premultiply(root)
    mesh.setMatrixAt(mesh.count, transform)
    mesh.setColorAt(mesh.count++, color.setHex(col))
  }
  const ball = (col, center, x, y = x, z = x) => put(round, col, center, v(x, y, z))
  function span(col, a, b, w, depth = w) {
    const axis = b.clone().sub(a)
    const length = axis.length()
    if (length < 0.001) return
    put(
      bone,
      col,
      a.clone().lerp(b, 0.5),
      v(w, length, depth),
      new T.Quaternion().setFromUnitVectors(up, axis.normalize()),
    )
  }

  function body(a, t, near, fall) {
    const n = a.look
    const suit = n % 6 === 0
    const flesh = skin[n % skin.length],
      top = suit ? 0x183048 : colors[(n >> 3) % 8]
    const shorts = suit ? top : n % 2 ? 0x183048 : 0x304364
    const side = a.goofy ? -1 : 1
    const sit = a.sit * (1 - fall),
      walk = a.walk
    const rise = smooth(0, 1, a.stand) * (1 - fall)
    const paddle = (1 - sit) * (1 - rise) * (1 - walk)
    const carve = a.lean * rise
    const travel = a.long ? 0.17 * sin(a.age * 1.6) : 0
    const pump = rise * (a.long ? 0.04 : 0.095) * sin(a.age * (a.long ? 3 : 6))
    const roll = -sin(a.phase) * paddle
    const hips = v(
      0.04 * side * rise,
      0.16 + 0.04 * sit + 0.58 * rise + 0.69 * walk + pump,
      0.23 + 0.04 * sit + rise * (travel - 0.13) - 0.23 * walk,
    )
    const chest = hips
      .clone()
      .add(
        v(
          0.07 * roll + 0.21 * carve,
          0.18 + 0.32 * sit + 0.27 * rise + 0.34 * walk,
          -0.46 * paddle - 0.09 * sit - 0.16 * rise,
        ),
      )
    const head = chest.clone().add(v(carve * 0.08, 0.22, -0.13 * paddle - 0.04))
    span(top, chest, hips, 0.2, 0.143)
    ball(top, chest, 0.2, 0.102, 0.133)
    ball(shorts, hips, 0.17, 0.106, 0.138)
    span(flesh, chest, head, 0.068)
    ball(flesh, head, 0.107, 0.136, 0.117)
    ball(hair[(n >> 2) % 5], head.clone().add(v(0, 0.079, 0.021)), 0.119, 0.096, 0.129)
    if (near) {
      ball(flesh, head.clone().add(v(0, -0.008, -0.112)), 0.024, 0.027, 0.02)
      if (n % 3 === 1) ball(hair[(n >> 2) % 5], head.clone().add(v(0, 0.12, 0.13)), 0.073)
    }
    const greeting = a.chat && (a.chat.kind === 'greet' || a.chat.kind === 'angry')
    const age = greeting ? t - a.chat.at : 10
    const wave = smooth(0, 0.25, age) * (1 - smooth(1.38, 1.91, age)) * sit
    for (const s of [-1, 1]) {
      const stride = s * sin(a.phase)
      const footZ = rise * (0.12 + travel + side * s * 0.37)
      const hip = hips.clone().add(v(s * 0.09, 0, 0.046 * s * side * rise))
      const knee = v(
        s * (0.106 + 0.214 * sit) - side * rise * 0.11,
        0.138 - sit * 0.13 + rise * 0.31 + pump * 0.45 + walk * 0.29,
        0.62 * paddle - 0.013 * sit + (footZ - rise * 0.19) * 0.78 + (0.2 * stride - 0.11) * walk,
      )
      const crossing = rise * (a.long ? 0.064 : 0) * Math.max(0, s * cos(a.age * 1.6))
      const ankle = v(
        s * (0.11 + 0.23 * sit) * (1 - 0.6 * rise),
        0.098 - 0.045 * walk - 0.43 * sit + crossing + 0.104 * walk * Math.max(0, s * cos(a.phase)),
        1.02 * paddle + 0.12 * sit + footZ + walk * 0.34 * stride,
      )
      span(shorts, hip, knee, 0.098)
      span(suit ? top : flesh, knee, ankle, 0.075)
      ball(flesh, ankle, 0.054 + 0.052 * rise, 0.046, 0.108 - 0.04 * rise + 0.035 * walk)
      if (near) {
        ball(flesh, head.clone().add(v(s * 0.041, 0.015, -0.109)), 0.013, 0.012, 0.008)
        ball(0x282129, head.clone().add(v(s * 0.041, 0.015, -0.113)), 0.01)
        ball(suit ? top : flesh, knee, 0.071)
      }
      const shoulder = chest.clone().add(v(s * (0.2 - rise * 0.09), 0, side * s * rise * 0.15))
      const hand = paddleHand(a.phase, s)
      hand.lerp(v(s * 0.34, 0.09, -0.025), sit)
      hand.lerp(
        v(s * 0.48 + carve * 0.15, chest.y - 0.17 + s * carve * 0.22, chest.z + s * side * 0.49),
        rise,
      )
      hand.lerp(v(s * 0.25, 0.79, -0.32 * stride), walk)
      if (s > 0) hand.lerp(v(0.39 + 0.14 * sin(13 * age), 1.27, -0.13), wave)
      else hand.lerp(v(-0.33, 0.79, 0.03), walk)
      const elbow = shoulder.clone().lerp(hand, 0.52)
      elbow.x += s * (0.078 + 0.075 * paddle)
      elbow.y +=
        paddle * (0.1 + 0.13 * Math.max(0, s * sin(a.phase))) -
        0.1 * (rise + sit) +
        (s > 0 ? wave * 0.1 : 0)
      elbow.z += 0.085
      span(top, shoulder, elbow, 0.074)
      span(suit ? top : flesh, elbow, hand, 0.055)
      ball(flesh, hand, 0.049, 0.066, 0.05)
      if (near) {
        ball(top, shoulder, 0.072)
        ball(suit ? top : flesh, elbow, 0.053)
      }
    }
    return head.applyMatrix4(root)
  }

  const bubbles = new Map()
  function bubble(a, head, camera, t, profanity) {
    if (!a.chat || t - a.chat.at > 2.45) return
    head.y += 0.28
    head.project(camera)
    if (abs(head.x) > 0.96 || abs(head.y) > 0.94 || abs(head.z) > 1) return
    let label = bubbles.get(a.id)
    if (!label) {
      label = document.createElement('div')
      document.querySelector('#calls').append(label)
      bubbles.set(a.id, label)
    }
    label.hidden = false
    label.className = a.chat.kind
    label.textContent = (profanity && a.chat.spicy) || a.chat.text
    label.style.left = 'clamp(78px,' + (50 + head.x * 50) + '%,100% - 78px)'
    label.style.top = 50 - head.y * 50 + '%'
    label.style.opacity = 1 - smooth(2.02, 2.45, t - a.chat.at)
  }

  return (group, p, camera, profanity) => {
    for (const mesh of batches) mesh.count = 0
    for (const label of bubbles.values()) label.hidden = true
    camera.updateMatrixWorld()
    const { t, bigDay } = p
    for (const a of group.surfers) {
      const range = distance(a, p)
      if (range > 175) continue
      const dx = sin(a.yaw),
        dz = -cos(a.yaw)
      const water = (f, s = 0) => surface(a.x + dx * f - dz * s, a.z + dz * f + dx * s, t, bigDay)
      const depth = a.z - shore(a.x)
      const beach = smooth(-1.35, 0.3, depth)
      const pitch = Math.atan((water(1) - water(-1)) / 2) * (1 - beach)
      const roll =
        Math.atan((water(0, 0.38) - water(0, -0.38)) / 0.76) * (1 - beach) - 0.35 * a.lean
      const level = mix(water(0) + 0.045, sand(a.x, a.z), beach)
      const pos = v(a.x, level - a.dive * (a.long ? 0.11 : 0.88), a.z)
      const rotation = new T.Quaternion().setFromEuler(new T.Euler(pitch, -a.yaw, roll, 'YXZ'))
      const age = a.mode === 'fall' ? a.age : 10
      const fall = smooth(0, 0.62, age) * (1 - smooth(1.82, 3.3, age))
      const flip = a.long ? a.dive * PI : 0
      const board = rotation
        .clone()
        .multiply(
          new T.Quaternion().setFromEuler(
            new T.Euler(-0.3 * fall, 0.54 * fall, a.walk * 1.49 + flip + 0.63 * fall),
          ),
        )
      root.compose(pos, rotation, v(1, 1, 1))
      const offset = v(-0.285 * a.walk - 0.55 * fall, 0.855 * a.walk + 0.12 * fall, 0).applyMatrix4(
        root,
      )
      root.compose(offset, board, v(1, 1, 1))
      put(boards[Number(a.long)], colors[(a.look >> 6) % 8], v(0, 0, 0), v(1, 1, 1))
      if (range < 38) {
        const tail = a.long ? 1.12 : 0.7
        span(0x143341, v(0, 0, tail), v(0, -0.18, tail + 0.08), 0.02, 0.069)
        if (!a.long) ball(0x173148, v(0, 0.047, tail * 0.67), 0.16, 0.015, 0.206)
      }
      const dunk = smooth(0.25, 0.7, age) * (1 - smooth(0.76, 1.64, age))
      const tumble = rotation
        .clone()
        .multiply(new T.Quaternion().setFromEuler(new T.Euler(-1.12 * fall, 0, flip - 0.82 * fall)))
      const size = 0.92 + (a.look % 13) / 100
      root.compose(
        pos.clone().add(v(-dz * 0.72 * fall, -0.27 * fall - 0.8 * dunk, dx * 0.72 * fall)),
        tumble,
        v(size, size, size),
      )
      const head = body(a, t, range < 38, fall)
      if (range < 24) bubble(a, head, camera, t, profanity)

      if (range > 60 || a.walk || (a.v < 0.6 && !fall)) continue
      root.identity()
      const count = fall ? 30 : a.mode === 'ride' ? 21 : 8
      for (let j = 0; j < count; j++) {
        const u = (t * 2.3 + j * 0.618) % 1
        const reach = fall ? 1.42 : 0.1 * a.v * (1 - (j % 2 ? 1 : -1) * a.lean * 0.65)
        const f = fall ? sin(j * 9) * u : -1.8 * u
        const s = (j % 2 ? 1 : -1) * (0.28 + u * reach)
        const height = water(f, s) + reach * u * (1 - u) * (fall ? 2 : 1)
        put(
          foam,
          0xe2ffff,
          v(a.x + dx * f - dz * s, height, a.z + dz * f + dx * s),
          v(0.028, 0.02, 0.031),
        )
      }
    }
    for (const mesh of batches) {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }
}
