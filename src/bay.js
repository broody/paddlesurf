// North-up 1670 × 1588 reference. The 500 ft bar runs from x=1430 to 1642.
// The game faces west at launch. World +X is north and +Z is east, in metres.
export const metresPerPixel = (500 * 0.3048) / 212
export function fromMap(u, v) {
  return { x: (538 - v) * metresPerPixel, z: (u - 784) * metresPerPixel }
}
export const kahalewai = { ...fromMap(784, 538), beach: true }
export const roadEnd = fromMap(817, 530)
export const rock = fromMap(520, 524)
export const inside = { x: 0, z: -62 }
export const hmh = fromMap(222, 263)
export const outside = fromMap(60, 87)
export const bounds = { south: -402, north: 435, west: -655 }
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

// Trace the waterline from the harbor toward the tip. Smooth out small
// overhangs so the beach, water mesh, map and collision use a single shore.
const coast = [
  [390, 1500],
  [345, 1365],
  [342, 1290],
  [430, 1210],
  [690, 1175],
  [791, 1162],
  [831, 1144],
  [851, 1090],
  [855, 908],
  [835, 841],
  [835, 762],
  [818, 717],
  [795, 697],
  [810, 624],
  [809, 580],
  [796, 555],
  [784, 538],
  [778, 530],
  [757, 525],
  [706, 516],
  [670, 507],
  [674, 487],
  [694, 417],
  [689, 376],
  [669, 332],
  [631, 311],
  [572, 308],
  [536, 304],
  [481, 301],
  [439, 296],
  [427, 285],
  [435, 231],
  [418, 206],
  [358, 199],
  [309, 192],
  [292, 169],
  [285, 128],
  [294, 113],
  [357, 91],
  [375, 62],
  [414, 18],
  [498, -72],
  [670, -220],
  [825, -440],
].map(([u, v]) => fromMap(u, v))

// Cache half-metre samples for the simulation and the ocean vertex shader.
export const coastOrigin = -768
export const shoreline = new Float32Array(3072)
let j = 1
for (let i = 0; i < shoreline.length; i++) {
  const x = coastOrigin + i / 2
  while (j < coast.length - 1 && x > coast[j].x) j++
  const a = coast[j - 1],
    b = coast[j]
  const f = Math.max(0, Math.min(1, (x - a.x) / (b.x - a.x)))
  shoreline[i] = a.z + f * (b.z - a.z) + 0.48 * Math.sin(x * 0.32) + 1.08 * Math.sin(x * 0.14)
}
export function shore(x) {
  const u = Math.max(0, Math.min(shoreline.length - 1, (x - coastOrigin) * 2))
  const i = Math.floor(u)
  return shoreline[i] + (shoreline[Math.ceil(u)] - shoreline[i]) * (u - i)
}

// Near a steep section of the trace, distance due east overestimates the
// actual width of the beach. Project it onto the local shoreline normal.
export const beachFactor = (x) => 1 / Math.hypot(1, (shore(x + 4) - shore(x - 4)) / 8)

// A second playable beach directly in line with the HMH peak.
export const launch = { x: hmh.x, z: shore(hmh.x), beach: true }
export const nearestBeach = (x) =>
  Math.abs(x - launch.x) < Math.abs(x - kahalewai.x) ? launch : kahalewai
