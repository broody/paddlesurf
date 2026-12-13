import { Vector3 } from 'three'
import { smooth } from './surf.js'

const { PI, sin, cos } = Math
const v = (x, y, z) => new Vector3(x, y, z)
const upper = 0.31,
  forearm = 0.268

// Board coordinates, with -Z toward the nose. Positions of the wrist
// and the leading elbow through catch, pull, exit and aerial recovery.
// The elbow positions guide the bend, never the length of either bone.
const stroke = [
  [0.38, 0.028, -0.795, 0.38, 0.23, -0.57],
  [0.405, -0.107, -0.595, 0.468, 0.122, -0.44],
  [0.382, -0.25, -0.245, 0.425, 0.015, -0.21],
  [0.39, -0.15, 0.06, 0.45, 0.105, 0.012],
  [0.407, 0.026, 0.229, 0.41, 0.195, 0.09],
  [0.52, 0.222, 0.112, 0.39, 0.46, 0.005],
  [0.595, 0.319, -0.257, 0.44, 0.53, -0.17],
  [0.48, 0.236, -0.655, 0.39, 0.44, -0.465],
]

function sample(phase, side) {
  const pos = (phase / (2 * PI) + (side > 0 ? 0.5 : 0)) * stroke.length
  const i = Math.floor(pos)
  const t = pos - i
  const at = (offset) => stroke[(i + offset + stroke.length) % stroke.length]
  const a = at(-1),
    b = at(0),
    c = at(1),
    d = at(2)
  const value = (j) =>
    b[j] +
    0.5 *
      t *
      (c[j] -
        a[j] +
        t * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + t * (3 * (b[j] - c[j]) + d[j] - a[j])))
  return {
    wrist: v(side * value(0), value(1), value(2)),
    guide: v(side * value(3), value(4), value(5)),
  }
}

function solve(shoulder, wrist, guide, side) {
  const axis = wrist.clone().sub(shoulder)
  const reach = Math.min(upper + forearm - 0.003, Math.max(0.19, axis.length()))
  axis.normalize()
  wrist.copy(shoulder).addScaledVector(axis, reach)
  const along = (upper ** 2 - forearm ** 2 + reach ** 2) / (2 * reach)
  const bend = guide.sub(shoulder)
  bend.addScaledVector(axis, -axis.dot(bend))
  if (bend.lengthSq() < 0.00001) {
    bend.set(side, 0, 0)
    bend.addScaledVector(axis, -axis.dot(bend))
  }
  const elbow = shoulder
    .clone()
    .addScaledVector(axis, along)
    .addScaledVector(bend.normalize(), Math.sqrt(upper ** 2 - along ** 2))
  return { shoulder, elbow, wrist }
}

export function surferPose(a, fall = 0) {
  const side = a.goofy ? -1 : 1
  const sit = a.sit * (1 - fall),
    walk = a.walk
  const rise = smooth(0, 1, a.stand) * (1 - fall)
  const paddle = (1 - sit) * (1 - rise) * (1 - walk)
  const carve = a.lean * rise
  const travel = a.long ? 0.16 * sin(a.age * 1.6) : 0
  const pump = rise * (a.long ? 0.035 : 0.075) * sin(a.age * (a.long ? 3 : 6))
  const roll = sin(a.phase) * paddle
  const hips = v(
    0.04 * side * rise,
    0.154 + 0.04 * sit + 0.58 * rise + 0.69 * walk + pump,
    0.23 + 0.04 * sit + rise * (travel - 0.13) - 0.23 * walk,
  )
  const chest = hips
    .clone()
    .add(
      v(
        -0.023 * roll + 0.18 * carve,
        0.125 + 0.36 * sit + 0.33 * rise + 0.39 * walk,
        -0.48 * paddle - 0.09 * sit - 0.16 * rise,
      ),
    )
  // Both shoulders rotate as one girdle around the spine. The pulling
  // shoulder reaches forward as the recovering shoulder comes up.
  const right = v(1 - rise * 0.46, 0.34 * roll, 0.32 * cos(a.phase) * paddle + side * rise * 0.84)
  const spine = chest.clone().sub(hips).normalize()
  const back = right.clone().cross(spine).normalize()
  right.crossVectors(spine, back)
  const head = chest
    .clone()
    .add(v(carve * 0.08 + 0.018 * roll, 0.226 - 0.026 * paddle, -0.135 * paddle - 0.04))
  return {
    hips,
    chest,
    head,
    right,
    spine,
    back,
    rise,
    sit,
    walk,
    paddle,
    carve,
    side,
    travel,
    pump,
  }
}

export function surferArm(a, pose, s, wave = 0, waveAge = 0) {
  const { chest, right, rise, sit, walk, paddle, carve, side } = pose
  const shoulder = chest.clone().addScaledVector(right, s * 0.196)
  const { wrist, guide } = sample(a.phase, s)
  if (a.long) {
    wrist.x += s * 0.018
    guide.x += s * 0.018
  }
  wrist.lerp(v(s * 0.315, 0.185, -0.045), sit)
  wrist.lerp(
    v(s * 0.45 + carve * 0.2, chest.y - 0.185 + s * carve * 0.21, chest.z + s * side * 0.51),
    rise,
  )
  wrist.lerp(s > 0 ? v(0.265, 0.87, -0.24 * sin(a.phase)) : v(-0.355, 0.81, 0.03), walk)
  // Move the guide with the shoulders as the chest rises. An absolute
  // guide can cross the wrist axis during launch and flip the elbow.
  guide.y += (chest.y - 0.279) * (1 - rise)
  guide.z += (chest.z + 0.25) * (1 - rise)
  guide.lerp(shoulder.clone().add(v(0.17 * s, -0.21, 0.19)), 1 - paddle)
  if (s > 0 && wave) {
    wrist.lerp(v(0.43 + 0.1 * sin(13 * waveAge), 1.12, -0.105), wave)
    guide.lerp(shoulder.clone().add(v(0.28, 0.09, -0.07)), wave)
  }
  return solve(shoulder, wrist, guide, s)
}
