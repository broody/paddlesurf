import * as T from 'three'
import { distance, seaDistance } from './bay.js'
import { mix, sand, smooth, surface } from './surf.js'
import { crowds } from './lineup.js'
import { surferArm, surferPose } from './surfer-pose.js'

const { sin, cos, PI, abs } = Math
const v = (x, y, z) => new T.Vector3(x, y, z)
const up = v(0, 1, 0)
const colors = [0xff633c, 0x27dbbf, 0xffc635, 0xe7fbff, 0x3695dc, 0x193752, 0xef517c, 0x9b69e6]
const skin = [0x9a5035, 0xf3b080, 0xd17c49, 0x83452c, 0xed9969]
const hair = [0x2d1f24, 0x482b1b, 0x191827, 0xcb8141, 0x382323]

// Shapes run from the proximal joint at y=0 to the distal joint at y=1.
// The profiles stay shared by the whole lineup, even with different outfits.
function profile(rows, sides = 12) {
  const pos = [],
    indices = []
  for (const [i, [y, w, d = w]] of rows.entries()) {
    for (let j = 0; j < sides; j++) {
      const a = (j * 2 * PI) / sides
      pos.push(w * sin(a), y, d * cos(a))
      if (i) {
        const k = i * sides + j,
          l = i * sides + ((j + 1) % sides)
        indices.push(k - sides, l - sides, k, l - sides, l, k)
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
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
  const round = batch(new T.IcosahedronGeometry(1, 1), 50)
  const face = batch(
    profile(
      [
        [-0.133, 0, 0],
        [-0.115, 0.055, 0.079],
        [-0.075, 0.083, 0.105],
        [-0.022, 0.099, 0.116],
        [0.051, 0.101, 0.114],
        [0.101, 0.085, 0.095],
        [0.14, 0],
      ],
      16,
    ),
    1,
  )
  const torso = batch(
    profile(
      [
        [-0.08, 0.12, 0.095],
        [0, 0.151, 0.112],
        [0.2, 0.141, 0.102],
        [0.43, 0.158, 0.112],
        [0.71, 0.192, 0.133],
        [0.88, 0.212, 0.14],
        [1, 0.211, 0.12],
        [1.08, 0.14, 0.082],
        [1.115, 0.055, 0.054],
        [1.12, 0],
      ],
      18,
    ),
    1,
  )
  const sleeve = batch(
    profile([
      [-0.17, 0],
      [-0.1, 0.062],
      [0.025, 0.077],
      [0.23, 0.072],
      [0.5, 0.064],
      [0.55, 0.066],
      [0.57, 0.051],
    ]),
    2,
  )
  const bicep = batch(
    profile([
      [0.51, 0.057],
      [0.61, 0.06],
      [0.82, 0.05],
      [1, 0.045],
    ]),
    2,
  )
  const forearm = batch(
    profile([
      [0, 0.044],
      [0.22, 0.052],
      [0.43, 0.048],
      [0.76, 0.033],
      [1, 0.028],
    ]),
    2,
  )
  const trunks = batch(
    profile([
      [-0.12, 0.073],
      [0, 0.09],
      [0.23, 0.098],
      [0.62, 0.087],
      [0.8, 0.087],
      [0.82, 0.062],
    ]),
    2,
  )
  const calf = batch(
    profile([
      [0, 0.061],
      [0.19, 0.066],
      [0.33, 0.065],
      [0.68, 0.04],
      [0.94, 0.033],
      [1, 0.036],
    ]),
    2,
  )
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

  function limb(mesh, col, start, end, frame) {
    const axis = end.clone().sub(start)
    const length = axis.length()
    put(
      mesh,
      col,
      start,
      v(1, length, 1),
      frame || new T.Quaternion().setFromUnitVectors(up, axis.normalize()),
    )
  }

  function hand(col, elbow, wrist, s, paddle, phase, near) {
    const along = wrist.clone().sub(elbow).normalize()
    const recovery = Math.max(0, s * sin(phase))
    // Loose fingers skim the surface on recovery and point down in the pull.
    along.y -= paddle * (0.18 + 0.53 * recovery)
    along.z -= paddle * 0.23
    along.normalize()
    const normal = new T.Vector3().crossVectors(v(1, 0, 0), along).normalize()
    const across = along.clone().cross(normal)
    const q = new T.Quaternion().setFromRotationMatrix(
      new T.Matrix4().makeBasis(across, along, normal),
    )
    put(round, col, wrist.clone().addScaledVector(along, 0.064), v(0.047, 0.093, 0.023), q)
    if (!near) return
    const base = wrist.clone().addScaledVector(along, 0.072)
    put(round, col, base.clone().addScaledVector(across, -s * 0.042), v(0.017, 0.042, 0.016), q)
    for (let i = 0; i < 4; i++) {
      const tip = base
        .clone()
        .addScaledVector(along, 0.049)
        .addScaledVector(across, s * (i - 1.5) * 0.019)
      put(round, col, tip, v(0.011, 0.057 - 0.007 * Math.abs(i - 1), 0.012), q)
    }
  }

  function body(a, t, near, fall) {
    const n = a.look
    const suit = n % 6 === 0
    const flesh = skin[n % skin.length],
      top = suit ? 0x183048 : colors[(n >> 3) % 8]
    const shorts = suit ? top : n % 2 ? 0x183048 : 0x304364
    const pose = surferPose(a, fall)
    const { side, sit, walk, rise, paddle, travel, pump, hips, chest, head, right, spine, back } =
      pose
    const frame = new T.Quaternion().setFromRotationMatrix(
      new T.Matrix4().makeBasis(right, spine, back),
    )
    limb(torso, top, hips, chest, frame)
    if (near) {
      put(round, shorts, hips.clone().addScaledVector(spine, 0.045), v(0.154, 0.032, 0.114), frame)
      put(
        round,
        0xe6e5c9,
        chest.clone().addScaledVector(back, 0.139).addScaledVector(spine, -0.078),
        v(0.044, 0.044, 0.004),
        frame,
      )
      put(
        round,
        top,
        chest.clone().addScaledVector(back, 0.143).addScaledVector(spine, -0.078),
        v(0.028, 0.028, 0.004),
        frame,
      )
    }
    put(round, shorts, hips, v(0.167, 0.109, 0.128), frame)
    span(flesh, chest, head, 0.072)
    put(round, top, chest.clone().lerp(head, 0.21), v(0.095, 0.036, 0.086), frame)
    put(face, flesh, head, v(1, 1, 1))
    const locks = hair[(n >> 2) % 5]
    ball(locks, head.clone().add(v(0, 0.079, 0.021)), 0.116, 0.096, 0.13)
    if (near) {
      ball(flesh, head.clone().add(v(0, -0.01, -0.114)), 0.017, 0.024, 0.017)
      ball(0x672e25, head.clone().add(v(0, -0.055, -0.108)), 0.022, 0.003, 0.005)
      ball(locks, head.clone().add(v(0, 0.025, 0.068)), 0.1, 0.093, 0.072)
      if (n % 3 === 1) ball(locks, head.clone().add(v(0, 0.12, 0.13)), 0.073)
      if (n % 3 === 2) {
        for (let i = 0; i < 5; i++) {
          ball(
            locks,
            head.clone().add(v((i - 2) * 0.036, 0.1 + 0.018 * cos(i * 2), -0.058)),
            0.052,
            0.051,
            0.067,
          )
        }
      }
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
        0.125 - sit * 0.13 + rise * 0.31 + pump * 0.45 + walk * 0.29,
        0.62 * paddle - 0.013 * sit + (footZ - rise * 0.19) * 0.78 + (0.2 * stride - 0.11) * walk,
      )
      const crossing = rise * (a.long ? 0.064 : 0) * Math.max(0, s * cos(a.age * 1.6))
      const ankle = v(
        s * (0.11 + 0.23 * sit) * (1 - 0.6 * rise),
        0.102 -
          0.047 * walk +
          0.027 * paddle * (1 + stride) -
          0.43 * sit +
          crossing +
          0.104 * walk * Math.max(0, s * cos(a.phase)),
        1.02 * paddle + 0.12 * sit + footZ + walk * 0.34 * stride,
      )
      const limbColor = suit ? top : flesh
      limb(trunks, shorts, hip, knee)
      span(limbColor, hip.clone().lerp(knee, 0.76), knee, 0.067)
      limb(calf, limbColor, knee, ankle)
      const toe = v(-side * rise * 0.1, -0.013, 0.078 * paddle - 0.045 * rise - 0.073 * walk)
      ball(flesh, ankle, 0.04, 0.047, 0.053)
      ball(flesh, ankle.clone().add(toe), 0.053 + 0.052 * rise, 0.038, 0.105 - 0.04 * rise)
      if (near) {
        ball(flesh, head.clone().add(v(s * 0.098, -0.001, 0.005)), 0.018, 0.033, 0.021)
        ball(locks, head.clone().add(v(s * 0.038, 0.036, -0.103)), 0.022, 0.005, 0.008)
        ball(0x282129, head.clone().add(v(s * 0.037, 0.014, -0.107)), 0.008)
        ball(suit ? top : flesh, knee, 0.071)
      }
      const { shoulder, elbow, wrist } = surferArm(a, pose, s, wave, age)
      ball(top, shoulder, 0.079, 0.077, 0.081)
      limb(sleeve, top, shoulder, elbow)
      limb(bicep, limbColor, shoulder, elbow)
      ball(limbColor, elbow, 0.047)
      limb(forearm, limbColor, elbow, wrist)
      ball(limbColor, wrist, 0.029)
      hand(flesh, elbow, wrist, s, paddle, a.phase, near)
      // Short-lived drops at the hand entering or leaving the water.
      if (near && paddle > 0.9 && !fall && a.dive < 0.2 && (a.mode === 'in' || a.mode === 'out')) {
        const splash = 1 - smooth(0.01, 0.125, Math.abs(wrist.y + 0.015))
        for (let i = 0; splash && i < 6; i++) {
          const life = (a.phase * 1.65 + i * 0.618) % 1
          const radius = 0.016 * splash * (1 - 0.55 * life)
          const drop = v(
            wrist.x + s * (0.03 + life * 0.09),
            -0.035 + 0.12 * splash * sin(PI * life),
            wrist.z + 0.1 * life * cos(i * 4),
          )
          put(foam, 0xe2ffff, drop, v(radius, radius * 1.6, radius))
        }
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
      const depth = -seaDistance(a.x, a.z)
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
      const count = fall ? 30 : a.mode === 'ride' ? 21 : 14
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
          !fall && a.mode !== 'ride' ? v(0.017, 0.009, 0.019) : v(0.028, 0.02, 0.031),
        )
      }
    }
    for (const mesh of batches) {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }
}
