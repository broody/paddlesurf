import { launchPose, recoveryPose } from './boarding.js'
import { leash } from './leash.js'
import { solveKnee, stancePose } from './stance.js'
import { surfBoard, boardOffset } from './board.js'
import * as T from 'three'
import {
  PI,
  sin,
  cos,
  mix,
  clamp,
  smooth,
  sand,
  surface,
  rideWeight,
  breakingWaveAt,
} from './surf.js'

import { paddlePose, solveElbow, paddleLength, shaftGrip } from './paddle.js'

const V = (...xyz) => new T.Vector3(...xyz)
const Y = V(0, 1, 0)
const skin = 0xbf653d,
  light = 0xd67a4c,
  ink = 0x102e3d,
  red = 0xff4c27,
  cream = 0xfff6dc,
  gold = 0xffb335
function mesh(g, geo, col, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(
    geo,
    col.isMaterial ? col : new T.MeshStandardMaterial({ color: col, roughness: 0.74 }),
  )
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  g.add(m)
  return m
}
function ball(g, c, x, y, z, w, h, d, n = 0) {
  const m = mesh(g, new T.IcosahedronGeometry(1, n), c, x, y, z)
  m.scale.set(w, h, d)
  return m
}
function shaft(g, c, r, R = r, n = 9) {
  return mesh(g, new T.CylinderGeometry(R, r, 1, n), c)
}
function span(m, a, b) {
  m.position.lerpVectors(a, b, 0.5)
  m.scale.y = a.distanceTo(b)
  m.quaternion.setFromUnitVectors(Y, b.clone().sub(a).normalize())
}
function rings(g, rows, n, col) {
  const pos = [],
    idx = []
  rows.forEach(([y, w, d, z = 0], i) => {
    for (let j = 0; j < n; j++) {
      const a = (j * PI * 2) / n
      pos.push(sin(a) * w, y, cos(a) * d + z)
      const k = i * n + j,
        l = i * n + ((j + 1) % n)
      if (i) idx.push(k - n, l - n, l, l, k, k - n)
    }
  })
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  const m = mesh(g, geo, col)
  m.material.side = T.DoubleSide
  return m
}
function print(torso) {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const ctx = c.getContext('2d')
  ctx.beginPath()
  ctx.arc(128, 128, 124, 0, PI * 2)
  ctx.clip()
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = ['#ff6428', '#ff7128', '#ff862d', '#ffac30', '#ffc944', '#ffe07b'][i]
    ctx.fillRect(0, 23 * i, 256, 20)
  }
  ctx.fillStyle = '#073e50'
  ctx.fill(new Path2D('M0 166 Q58 162 106 108 Q164 42 225 120 C144 85 146 192 256 146 V256 H0Z'))
  ctx.strokeStyle = '#fff4d8'
  ctx.lineWidth = 7
  ctx.stroke(new Path2D('M-3 204 Q92 190 118 140 C110 196 199 214 259 177'))
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  const logo = mesh(
    torso,
    new T.PlaneGeometry(0.225, 0.225),
    new T.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.3 }),
    0,
    0.36,
    0.163,
  )
  logo.rotation.x = 0.066
}

function limbSegment(body, rows) {
  const bone = rings(body, rows, 16, light)
  bone.geometry.translate(0, -0.5, 0)
  return bone
}

function makeFoot(body, side) {
  const foot = new T.Group()
  body.add(foot)
  // Heel, instep, and ball of the foot. The sole is 72 mm below the ankle.
  const sole = rings(
    foot,
    [
      [-0.064, 0.002, 0.002, -0.035],
      [-0.051, 0.032, 0.032, -0.038],
      [-0.012, 0.042, 0.056, -0.016],
      [0.03, 0.042, 0.051, -0.017],
      [0.081, 0.049, 0.034, -0.033],
      [0.125, 0.057, 0.028, -0.044],
      [0.16, 0.048, 0.02, -0.048],
      [0.174, 0, 0, -0.048],
    ],
    16,
    light,
  )
  sole.rotation.x = -PI / 2
  for (let j = 0; j < 5; j++) {
    const radius = 0.0145 - j * 0.0014
    ball(
      foot,
      light,
      side * (j * 0.022 - 0.041),
      -0.069 + radius,
      -0.174 + 0.0045 * j,
      radius,
      radius,
      0.033 - 0.0021 * j,
      1,
    )
  }
  return foot
}

function makeHand(body, side) {
  const g = new T.Group()
  body.add(g)
  ball(g, light, 0, 0, 0, 0.042, 0.054, 0.04, 1)
  for (let i = 0; i < 4; i++) ball(g, light, 0, (i - 1.5) * 0.021, -0.021, 0.031, 0.013, 0.022, 1)
  const thumb = ball(g, skin, -side * 0.024, 0.022, 0.005, 0.018, 0.036, 0.023, 1)
  thumb.rotation.z = -side * 0.64
  return g
}

function makePaddle(parent) {
  const g = new T.Group()
  parent.add(g)
  const carbon = 0x172b33
  const tube = shaft(g, carbon, 0.013, 0.014, 14)
  span(tube, V(0, -1.56, 0), V(0, 0, 0))
  const grip = shaft(g, ink, 0.02, 0.02, 12)
  span(grip, V(-0.066, 0, 0), V(0.066, 0, 0))
  for (const s of [-1, 1]) ball(g, ink, s * 0.064, 0, 0, 0.019, 0.022, 0.025, 1)
  for (const d of [0.12, 0.14, shaftGrip + 0.085, 1.42]) {
    const band = shaft(g, d === 0.14 ? gold : red, 0.015)
    span(band, V(0, -d, 0), V(0, 0.011 - d, 0))
  }
  // Slim, raked blade with a raised spine and a reinforced rim.
  const blade = new T.Group()
  g.add(blade)
  blade.position.y = -1.49
  blade.rotation.x = 0.095
  const tip = 1.49 - paddleLength
  rings(
    blade,
    [
      [tip, 0, 0],
      [tip + 0.004, 0.061, 0.006],
      [-0.408, 0.087, 0.01],
      [-0.367, 0.102, 0.013],
      [-0.28, 0.106, 0.017],
      [-0.205, 0.09, 0.019],
      [-0.12, 0.061, 0.019],
      [-0.048, 0.029, 0.017],
      [0, 0.014, 0.014],
    ],
    16,
    carbon,
  )
  rings(
    blade,
    [
      [-0.399, 0.087, 0.013],
      [-0.36, 0.1, 0.015],
      [-0.28, 0.103, 0.019],
      [-0.233, 0.092, 0.02],
    ],
    16,
    red,
  )
  rings(
    blade,
    [
      [-0.217, 0.09, 0.021],
      [-0.198, 0.085, 0.021],
    ],
    16,
    gold,
  )
  ball(blade, carbon, 0, -0.118, 0.014, 0.012, 0.159, 0.009, 1)
  return g
}

export function rider(scene) {
  const root = new T.Group(),
    body = new T.Group(),
    chest = new T.Group(),
    pelvis = new T.Group(),
    neck = new T.Group(),
    head = new T.Group()
  scene.add(root)
  root.add(body)
  body.add(chest, pelvis)
  chest.add(neck)
  neck.add(head)
  neck.position.y = 0.58
  head.position.y = -0.58
  const board = surfBoard(root)
  // Project the rider's load onto the deck. A thin dark rim keeps the
  // marker legible against either the pad or a sunlit foot.
  const marker = new T.Group()
  root.add(marker)
  for (const [inner, outer, color] of [
    [0.073, 0.12, 0x042337],
    [0.084, 0.108, 0xffffff],
    [0, 0.056, 0x69ffdf],
  ]) {
    const ring = new T.Mesh(
      new T.RingGeometry(inner, outer, 40),
      new T.MeshBasicMaterial({
        color,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: T.DoubleSide,
      }),
    )
    ring.renderOrder = 10 + marker.children.length
    marker.add(ring)
  }
  rings(
    chest,
    [
      [-0.025, 0.14, 0.101],
      [0.08, 0.182, 0.13],
      [0.16, 0.172, 0.12],
      [0.27, 0.202, 0.143],
      [0.36, 0.222, 0.155],
      [0.44, 0.239, 0.15],
      [0.49, 0.238, 0.14],
      [0.544, 0.174, 0.104],
      [0.56, 0.096, 0.082],
    ],
    28,
    cream,
  )
  print(chest)
  rings(
    chest,
    [
      [0.542, 0.137, 0.107],
      [0.561, 0.103, 0.096],
      [0.564, 0.092, 0.09],
    ],
    24,
    ink,
  )
  // Rounded waist underneath the shirt keeps the hips connected when twisting.
  ball(pelvis, ink, 0, -0.045, 0, 0.2, 0.137, 0.145, 2)
  rings(
    chest,
    [
      [0.5, 0.098, 0.095],
      [0.651, 0.087, 0.088],
    ],
    10,
    skin,
  )
  rings(
    head,
    [
      [0.588, 0.053, 0.06, -0.066],
      [0.613, 0.088, 0.099, -0.05],
      [0.65, 0.112, 0.12, -0.033],
      [0.754, 0.132, 0.134, -0.024],
      [0.84, 0.113, 0.108],
    ],
    24,
    light,
  )
  ball(head, 0x2a1816, 0, 0.811, 0.003, 0.147, 0.137, 0.151, 2)
  let seed = 5
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 68; i++) {
    const a = i * 2.4,
      f = r() * 1.95
    const radius = 0.033 + r() * 0.027
    ball(
      head,
      [0x281918, 0x362119, 0x412921, 0x271917][i % 4],
      sin(a) * 0.128 * sin(f),
      0.8 + 0.13 * cos(f),
      cos(a) * 0.14 * sin(f),
      radius,
      radius * 0.92,
      radius,
      1,
    )
  }
  ball(head, 0x843d2b, 0, 0.64, -0.15, 0.033, 0.005, 0.005, 2)
  ball(head, light, 0, 0.697, -0.15, 0.021, 0.034, 0.033, 1)
  for (const s of [-1, 1]) {
    ball(head, skin, s * 0.128, 0.699, 0, 0.026, 0.048, 0.026, 1)
    ball(head, ink, s * 0.055, 0.741, -0.139, 0.058, 0.035, 0.019, 2)
    const lens = ball(head, 0x184758, s * 0.055, 0.742, -0.149, 0.049, 0.027, 0.014, 2)
    lens.rotation.y = -s * 0.18
    ball(head, 0x7cc4ce, s * 0.055 - 0.014, 0.753, -0.163, 0.015, 0.003, 0.002, 1)
    const temple = shaft(head, ink, 0.006)
    span(temple, V(s * 0.105, 0.745, -0.143), V(s * 0.135, 0.738, 0.008))
  }
  rings(
    pelvis,
    [
      [-0.144, 0.147, 0.106],
      [-0.1, 0.203, 0.142],
      [0.012, 0.188, 0.139],
      [0.055, 0.178, 0.133],
    ],
    14,
    ink,
  )
  rings(
    pelvis,
    [
      [0.016, 0.189, 0.139],
      [0.052, 0.184, 0.138],
    ],
    14,
    red,
  )
  const bridge = shaft(head, ink, 0.008)
  span(bridge, V(-0.03, 0.745, -0.155), V(0.03, 0.745, -0.155))
  const limbs = [-1, 1].map((s) => {
    const thigh = new T.Group()
    body.add(thigh)
    rings(
      thigh,
      [
        [-0.355, 0.105, 0.115],
        [-0.15, 0.121, 0.137],
        [0.02, 0.089, 0.115],
      ],
      10,
      ink,
    )
    rings(
      thigh,
      [
        [-0.313, 0.113, 0.126],
        [-0.25, 0.118, 0.135],
      ],
      10,
      red,
    )
    rings(
      thigh,
      [
        [-0.243, 0.118, 0.135],
        [-0.222, 0.12, 0.136],
      ],
      10,
      gold,
    )
    const shoulder = ball(chest, light, s * 0.216, 0.449, 0, 0.089, 0.092, 0.102, 2)
    return {
      s,
      thigh,
      shoulder,
      leg: shaft(body, light, 0.084, 0.064, 16),
      shin: limbSegment(body, [
        [0, 0.057, 0.059],
        [0.19, 0.065, 0.074],
        [0.32, 0.069, 0.077],
        [0.52, 0.055, 0.059],
        [0.76, 0.039, 0.043],
        [0.93, 0.032, 0.038],
        [1, 0.035, 0.038],
      ]),
      knee: ball(body, light, 0, 0, 0, 0.064, 0.071, 0.074, 2),
      foot: makeFoot(body, s),
      upper: limbSegment(body, [
        [0, 0.068, 0.07],
        [0.28, 0.074, 0.076],
        [0.54, 0.064, 0.071],
        [0.84, 0.048, 0.052],
        [1, 0.046, 0.048],
      ]),
      elbow: ball(body, light, 0, 0, 0, 0.048, 0.052, 0.049, 1),
      lower: limbSegment(body, [
        [0, 0.046, 0.046],
        [0.2, 0.056, 0.055],
        [0.4, 0.051, 0.05],
        [0.79, 0.031, 0.034],
        [1, 0.033, 0.031],
      ]),
      hand: makeHand(body, s),
    }
  })
  const rearShin = limbs[1].shin
  const drawLeash = leash(scene, board, rearShin)
  rings(
    rearShin,
    [
      [0.27, 0.048, 0.052],
      [0.4, 0.043, 0.046],
    ],
    18,
    ink,
  )
  rings(
    rearShin,
    [
      [0.28, 0.049, 0.053],
      [0.3, 0.049, 0.053],
    ],
    18,
    red,
  )
  const stick = makePaddle(body)
  // With the blade leading, the paddle runs along the right side, clear of the legs.
  const carry = new T.Quaternion().setFromUnitVectors(Y, V(-0.17, 0.36, 0.92).normalize())
  const upright = new T.Quaternion().setFromUnitVectors(Y, V(-0.09, 0.98, -0.19).normalize())
  const handleGrip = new T.Quaternion().setFromEuler(new T.Euler(PI / 2, -PI / 2, 0, 'YXZ'))
  const local = (object, v) => v.applyQuaternion(object.quaternion).add(object.position)
  return (p, afloat, guide, ringCamera) => {
    const w = p.wet,
      walk = 1 - w
    const pose = paddlePose(p, p.stance.brace)
    const { ride } = pose
    const weight = rideWeight(p)
    const lip =
      p.mode === 'ride' || p.mode === 'fall' ? breakingWaveAt(p.x, p.z, p.t, p.bigDay) : null
    const tuckUnder = smooth(0.18, 0.93, lip?.curl ?? 0)
    const stance = stancePose(p, afloat.rotation, weight, tuckUnder)
    const surf = stance.surf
    root.position.set(p.x, mix(sand(p.x, p.z), afloat.height, w), p.z)
    root.rotation.copy(afloat.rotation)
    marker.visible = w === 1 && !p.recovery
    if (marker.visible) {
      marker.position.set(stance.hip.x, 0.046, -0.5 * guide.weight)
      const dot = marker.children[2]
      dot.material.color.setHex(guide.danger ? 0xff6725 : guide.onTarget ? 0x69ffdf : 0xffcd56)
      // In ring-only mode a flat ring nearly disappears in the side view.
      // Keep its center on the deck but make its face readable at any angle.
      if (ringCamera) {
        marker.quaternion.copy(root.quaternion).invert().multiply(ringCamera.quaternion)
        marker.scale.setScalar(1.22)
        dot.scale.setScalar(0.82)
        dot.position.y = 0.035 * clamp((guide.weight - guide.target) / guide.width, -1, 1)
      } else {
        marker.rotation.set(-PI / 2, 0, 0)
        marker.scale.setScalar(1)
        dot.scale.setScalar(1)
        dot.position.y = 0
      }
    }
    const launch = w < 1 ? launchPose(p, afloat.height - root.position.y) : null
    const recovery = p.recovery ? recoveryPose(p, stance) : null
    const r = p.recovery
    const floating = r ? smooth(0.45, 0.96, r.clock) * (1 - smooth(1.02, 1.48, r.clock)) : 0
    const stride = launch?.stride ?? 0
    const mounted = launch?.stand ?? 1
    board.position.set(0, boardOffset, 0)
    board.rotation.set(0, 0, 0, 'YXZ')
    body.position.copy(stance.hip)
    body.rotation.set(0, 0, 0)
    if (launch) {
      board.position.copy(launch.board)
      board.rotation.set(launch.pitch, 0, launch.roll, 'YXZ')
      body.position.copy(launch.hip).lerp(stance.hip, mounted)
    }
    if (recovery) {
      board.position.x = recovery.boardX
      board.rotation.set(recovery.boardPitch, 0, recovery.boardRoll, 'YXZ')
      body.position.copy(recovery.hip)
      body.rotation.set(recovery.pitch, 0, recovery.roll)
      if (floating) {
        // Float at the swimmer's own waterline, independent of the crest
        // under the board. Face the rail while treading water or swimming.
        const { x, z } = r.swimmer
        const height = surface(x, z, p.t, p.bigDay) - 0.29 + 0.035 * sin(4 * p.t) + 0.11 * r.swim
        const inverse = root.quaternion.clone().invert()
        body.position.lerp(V(x, height, z).sub(root.position).applyQuaternion(inverse), floating)
        const facing = Math.atan2(x - p.x, z - p.z)
        body.quaternion.slerp(
          inverse.multiply(new T.Quaternion().setFromAxisAngle(Y, facing)),
          floating,
        )
      }
    }
    pelvis.rotation.y = stance.yaw * mounted * (1 - (recovery?.tuck ?? 0))
    const balance = clamp(afloat.rotation.x, -0.74, 0.74)
    const look = -0.49 * p.turn
    const chestYaw = mix(pose.twist, -0.64 + look * 0.65, surf)
    chest.rotation.set(
      mix(-0.04 - 0.008 * sin(p.t * 2), pose.pitch, w) -
        0.18 * weight -
        0.39 * balance * surf -
        0.21 * tuckUnder,
      mix(-0.09, chestYaw, w),
      -p.lean * w * (0.09 + 0.21 * surf) - 0.34 * afloat.rotation.z * surf,
      'YXZ',
    )
    if (launch) {
      chest.rotation.x -= 0.96 * launch.bend
      chest.rotation.y += 0.27 * launch.bend
      chest.rotation.z += 0.28 * launch.bend
    }
    if (recovery) {
      const blend = recovery.tuck * (1 - recovery.stand)
      chest.rotation.x = mix(chest.rotation.x, recovery.hinge, blend)
      chest.rotation.y = mix(chest.rotation.y, -recovery.reach, blend)
      chest.rotation.z = mix(chest.rotation.z, recovery.reach, blend)
      chest.rotation.x = mix(chest.rotation.x, -0.29 - 0.62 * r.swim, floating)
      chest.rotation.y = mix(chest.rotation.y, 0.21 * sin(r.stroke) * (r.swim + r.pull), floating)
      chest.rotation.z *= 1 - floating
    }
    // Look down the line ahead of the shoulders, even through the crouch.
    neck.rotation.set(
      -0.6 * chest.rotation.x - 0.25 * balance - 0.27 * (launch?.bend ?? 0),
      w * (look - 0.86 * chestYaw) * (1 - (recovery?.tuck ?? 0)) + (recovery?.reach ?? 0),
      0.1 * p.lean,
      'YXZ',
    )
    neck.rotation.y *= 1 - floating

    // Carry the entire brace with the shoulders, preserving the shaft length
    // and both grips. During a paddle stroke the blade stays in board space.
    const reference = V(p.lean * 0.065, 0.761 - 0.112 * ride, 0.015)
    const braceTurn = chest.quaternion
      .clone()
      .multiply(
        new T.Quaternion()
          .setFromEuler(new T.Euler(pose.pitch, pose.twist, -p.lean * (0.09 + 0.18 * ride)))
          .invert(),
      )
    const brace = new T.Quaternion().slerp(braceTurn, ride)
    const origin = body.position.clone().lerp(reference, ride)
    if (recovery) origin.copy(stance.hip).lerp(reference, ride)
    const relative = (point) => point.clone().sub(origin).applyQuaternion(brace)

    // Keep the paddle in the rider's frame through the mount and wipeout.
    // The top grip is its origin. Feather the blade during the return.
    const axis = pose.grip.clone().sub(pose.tip).normalize()
    const orientation = new T.Quaternion().setFromUnitVectors(Y, axis).premultiply(brace)
    // Swing the shaft upright outside the shoulder before bringing it
    // across the front of the chest. Rotate around the hand on the shaft.
    const raise = smooth(0.13, 0.69, w)
    const plant = smooth(0.55, 1, w)
    stick.quaternion.copy(carry).slerp(upright, raise).slerp(orientation, plant)
    const { side, swap } = p.paddle
    const feather = sin(p.paddle.exit * PI) ** 2
    stick.rotateY(
      -1.32 * walk + side * w * (1 - ride) * (0.35 * feather + 0.28 * sin(swap * PI) ** 2),
    )
    const paddleOrigin = V(0.398, -0.058 + stride * 0.028, -0.094 - stride * 0.073)
    const handDistance = mix(0.96, shaftGrip, w)
    paddleOrigin.lerp(V(0.425, 0.036, -0.32), raise)
    paddleOrigin.addScaledVector(Y.clone().applyQuaternion(stick.quaternion), handDistance)
    stick.position.copy(paddleOrigin).lerp(relative(pose.grip), plant)
    if (recovery) {
      // Leave the paddle across the deck until the rider can use it to brace.
      const across = new T.Quaternion().setFromUnitVectors(Y, V(-side, 0, 0))
      const inverse = body.quaternion.clone().invert()
      across.premultiply(board.quaternion).premultiply(inverse)
      const grip = local(
        board,
        V(
          -side * mix(shaftGrip / 2, paddleLength / 2, floating) +
            recovery.reach * 0.91 * (1 - floating),
          0.101,
          -0.43 + 0.33 * recovery.reach,
        ),
      )
      grip.sub(body.position).applyQuaternion(inverse)
      stick.position.lerp(grip, recovery.brace)
      stick.quaternion.slerp(across, recovery.brace)
    }
    for (const l of limbs) {
      const { s } = l
      const index = (s + 1) / 2
      const foot = p.stance.feet[index]
      const { joint, ankle: targetAnkle } = stance.legs[index]
      const hip = V(s * 0.098, 0, 0).lerp(joint, mounted * (1 - (recovery?.tuck ?? 0)))
      const ankle = targetAnkle.clone().sub(stance.hip)
      let toeAngle = foot.yaw
      let footPitch = -foot.lift * 1.4
      if (launch) {
        const move = launch.feet[index]
        const plantAt = local(board, targetAnkle.clone().sub(V(0, boardOffset, 0)))
        ankle.copy(move.ankle).lerp(plantAt, move.step).sub(body.position)
        ankle.y += move.lift
        toeAngle = mix(-s * 0.1, foot.yaw, move.step)
        footPitch = move.pitch
      }
      if (recovery) {
        const move = recovery.feet[index]
        ankle.lerp(move.ankle.clone().sub(recovery.hip), recovery.tuck)
        const kick = sin(2 * r.stroke) * s
        ankle.lerp(
          V(0.14 * s, -0.67 + 0.4 * r.swim + 0.084 * kick, 0.24 + 0.48 * r.swim + 0.11 * kick),
          floating,
        )
        toeAngle = mix(foot.yaw, 0, recovery.tuck * (1 - move.step))
        footPitch = mix(footPitch, move.pitch, recovery.tuck)
      }
      const knee = solveKnee(hip, ankle, toeAngle, s, p.lean * w)
      l.thigh.position.copy(hip)
      l.thigh.quaternion.setFromUnitVectors(V(0, -1, 0), knee.clone().sub(hip).normalize())
      l.thigh.rotateY(pelvis.rotation.y)
      span(l.leg, hip, knee)
      span(l.shin, knee, ankle)
      l.knee.position.copy(knee)
      l.foot.position.copy(ankle)
      l.foot.rotation.set(footPitch, toeAngle, 0, 'YXZ')
      const shoulder = local(chest, l.shoulder.position.clone())
      const target = pose.hands[index]
      const hand = relative(target.hand)
      const holding = s < 0 ? 1 - smooth(0, 0.35, w) : 0
      if (w < 1) {
        if (s < 0) {
          const handle = local(board, V(0.18 * launch.bend, 0.093, -0.12 * launch.bend)).sub(
            body.position,
          )
          hand.lerp(V(-0.385, 0.062, -0.36), 1 - plant).lerp(handle, holding)
        } else hand.copy(local(stick, V(0, -handDistance, 0)))
      }
      if (recovery) {
        hand.copy(local(stick, V(0, -target.lower * shaftGrip, 0)))
        if (floating) {
          const reach = s * cos(r.stroke)
          const lift = s * sin(r.stroke)
          const arm = V(s * (0.25 + 0.1 * reach), -0.35, -0.24 + 0.13 * lift)
          arm.lerp(V(0.11 * s, -0.16 + 0.24 * lift, -0.16 - 0.44 * reach), r.swim)
          arm.lerp(V(-0.15 * s, -0.08 + 0.1 * lift, -0.34 - 0.21 * reach), r.pull)
          hand.lerp(arm.add(shoulder), floating)
        }
      }
      const elbow = solveElbow(shoulder, hand, s, mix(1, target.lower, w), holding, brace)
      l.hand.quaternion.copy(stick.quaternion)
      l.hand.rotateZ((s * (1 - target.lower) * w * PI) / 2)
      if (holding) l.hand.quaternion.slerp(handleGrip, holding)
      span(l.upper, shoulder, elbow)
      span(l.lower, elbow, hand)
      l.elbow.position.copy(elbow)
      l.hand.position.copy(hand)
    }
    drawLeash(p, floating, limbs[1].hand)
  }
}
