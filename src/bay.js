// North-up 1670 × 1588 reference. The 500 ft bar runs from x=1430 to 1642.
// The Point launch faces west. World +X is north and +Z is east, in metres.
export const metresPerPixel = (500 * 0.3048) / 212
export function fromMap(u, v) {
  return { x: (538 - v) * metresPerPixel, z: (u - 784) * metresPerPixel }
}
// Face southwest from the road access to clear the small southern spit.
export const kahalewai = { ...fromMap(784, 538), beach: true, yaw: -0.39 }
export const rock = fromMap(520, 524)
export const inside = { x: -27, z: -65 }
export const hmh = fromMap(222, 263)
export const outside = fromMap(60, 87)
export const bounds = { south: -402, north: 435, west: -655 }
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

// North-up 1338 × 1242 park map. The memorial, school, Maeaea and
// harbor pins are 0.945 times as far apart as in the scaled satellite
// image. Anchor both at the Kahalewai sand entry. Coordinates are metres.
export const layoutScale = metresPerPixel / 0.945
export function fromLayout(u, v) {
  return { x: (696 - v) * layoutScale, z: (u - 798) * layoutScale }
}
export const memorial = fromLayout(486, 459)
export const school = fromLayout(724, 537)
export const roadEnd = fromLayout(785, 632)
const path = (points) => points.map(([u, v]) => fromLayout(u, v))
export const stream = path([
  [1057, 1280],
  [1045, 1136],
  [1068, 1012],
  [1088, 965],
  [1150, 898],
  [1235, 837],
  [1305, 804],
  [1355, 801],
])
export const roads = [
  {
    width: 10,
    points: path([
      [929, 1320],
      [927, 1161],
      [922, 1074],
      [930, 1039],
      [1159, 628],
      [1231, 506],
      [1279, 480],
      [1313, 474],
      [1360, 442],
    ]),
  },
  {
    width: 5.3,
    points: [
      roadEnd,
      ...path([
        [840, 677],
        [1114, 627],
        [1159, 628],
      ]),
    ],
  },
  {
    width: 4.8,
    points: path([
      [854, 675],
      [860, 697],
      [882, 704],
      [894, 688],
      [893, 668],
    ]),
  },
  {
    width: 4.2,
    points: path([
      [916, 921],
      [929, 980],
      [915, 1009],
      [962, 982],
    ]),
  },
  {
    width: 3,
    trail: true,
    points: path([
      [815, 656],
      [790, 674],
      [798, 696],
    ]),
  },
]

// Walk along the waterline from south to north. Retain the returns
// behind both points. Several east-west transects hit land three times.
// The scaled satellite trace continues beyond the park map at both ends.
export const coast = [
  ...[
    [390, 1500],
    [345, 1365],
    [342, 1290],
    [430, 1210],
    [690, 1175],
    [791, 1162],
    [831, 1144],
    [851, 1111],
  ].map(([u, v]) => fromMap(u, v)),
  ...path([
    [854, 1242],
    [861, 1194],
    [864, 1163],
    [863, 1129],
    [866, 1101],
    [866, 1077],
    [868, 1050],
    [865, 1025],
    [853, 998],
    [846, 972],
    [849, 945],
    [848, 918],
    [843, 888],
    [838, 871],
    [831, 858],
    [815, 847],
    [809, 836],
    [812, 820],
    [821, 807],
    [828, 774],
    [826, 748],
    [820, 725],
    [809, 709],
    [798, 696],
    [794, 692],
    [779, 689],
    [761, 692],
    [747, 699],
    [725, 706],
    [702, 701],
    [692, 692],
    [695, 651],
    [707, 610],
    [715, 577],
    [710, 541],
    [706, 520],
    [682, 493],
    [657, 471],
    [635, 473],
    [623, 483],
    [607, 488],
    [582, 482],
    [570, 473],
    [558, 474],
    [546, 486],
    [514, 500],
    [493, 492],
    [469, 478],
    [462, 451],
    [468, 420],
    [469, 402],
    [456, 379],
    [350, 378],
    [333, 316],
    [340, 295],
    [404, 273],
    [422, 243],
    [439, 233],
    [452, 211],
    [462, 188],
    [484, 183],
    [501, 181],
    [525, 183],
    [557, 180],
    [584, 171],
    [619, 151],
    [647, 129],
    [670, 116],
    [686, 94],
    [697, 72],
    [721, 59],
    [762, 54],
    [777, 56],
    [797, 48],
    [816, 39],
    [849, 19],
    [871, 0],
  ]),
  fromMap(825, -440),
]
export const segments = coast.slice(1).map((b, i) => {
  const a = coast[i]
  const dx = b.x - a.x,
    dz = b.z - a.z
  const length = Math.hypot(dx, dz)
  return { a, b, dx, dz, length }
})

// Metre grid of signed distance to the closest edge. Positive in water.
// The same samples drive ground elevation, shading, waves and board contact.
export const coastGrid = { x: -640, z: -496, width: 1281, height: 721 }
function makeDistances() {
  const { x: minX, z: minZ, width, height } = coastGrid
  const data = new Float32Array(width * height).fill(128 ** 2)
  for (const { a, b, dx, dz, length } of segments) {
    const x0 = Math.max(minX, Math.ceil(Math.min(a.x, b.x) - 128))
    const x1 = Math.min(minX + width - 1, Math.floor(Math.max(a.x, b.x) + 128))
    const z0 = Math.max(minZ, Math.ceil(Math.min(a.z, b.z) - 128))
    const z1 = Math.min(minZ + height - 1, Math.floor(Math.max(a.z, b.z) + 128))
    for (let z = z0; z <= z1; z++) {
      let i = (z - minZ) * width + x0 - minX
      for (let x = x0; x <= x1; x++, i++) {
        const f = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (length * length)))
        const d = (x - a.x - f * dx) ** 2 + (z - a.z - f * dz) ** 2
        if (d < data[i]) data[i] = d
      }
    }
  }
  for (let x = minX; x < minX + width; x++) {
    const hits = crossings(x)
    let j = 0
    for (let z = minZ; z < minZ + height; z++) {
      while (j < hits.length && z > hits[j]) j++
      const i = (z - minZ) * width + x - minX
      data[i] = (j % 2 ? -1 : 1) * Math.sqrt(data[i])
    }
  }
  return data
}
function crossings(x) {
  const hits = []
  for (const { a, b, dx, dz } of segments) {
    if (a.x <= x !== b.x <= x) hits.push(a.z + (dz * (x - a.x)) / dx)
  }
  return hits.sort((a, b) => a - b)
}
export const coastDistances = makeDistances()
export function seaDistance(x, z) {
  const g = coastGrid
  const u = Math.max(0, Math.min(g.width - 1, x - g.x))
  const v = Math.max(0, Math.min(g.height - 1, z - g.z))
  const i = Math.floor(u),
    j = Math.floor(v)
  const k = i + j * g.width
  const row = Math.min(j + 1, g.height - 1) * g.width + i
  const col = i < g.width - 1 ? 1 : 0
  const fx = u - i,
    fz = v - j
  const d = coastDistances
  const a = (1 - fx) * d[k] + fx * d[k + col]
  const b = (1 - fx) * d[row] + fx * d[row + col]
  return a + (b - a) * fz
}

// The two walk-in beaches face west. Use the easternmost edge so the
// sheltered sand entry stays behind the small knuckle at Kahalewai.
export function shore(x) {
  return crossings(x).at(-1) ?? (x < 0 ? coast[0].z : coast.at(-1).z)
}

// Visual extent of the intertidal rock shelves. Geometry and seabed
// shading share the same gaps for the cove and the two sandy launches.
export function shelfWidth(x, z = 0) {
  if (x >= -9 && x <= 6 && z < -27) return 1.55
  if (x >= 228 && x < 318) return 3.8
  if ((x > 6 && x <= 30) || (x >= 146 && x < 186) || x < -355) return 2.4
  if ((x > 30 && x < 74) || (x > 124 && x < 146) || (x > 206 && x < 228)) return 0.95
  return 0
}

// A second playable beach directly in line with the HMH peak.
export const launch = { x: hmh.x, z: shore(hmh.x), beach: true }
export const nearestBeach = (x) =>
  Math.abs(x - launch.x) < Math.abs(x - kahalewai.x) ? launch : kahalewai

// Slide a hull along the local shore normal, including the back of a spit.
export function clearShore(p, radius) {
  const d = seaDistance(p.x, p.z)
  if (d >= radius) return false
  const dx = seaDistance(p.x + 0.5, p.z) - seaDistance(p.x - 0.5, p.z)
  const dz = seaDistance(p.x, p.z + 0.5) - seaDistance(p.x, p.z - 0.5)
  const len = Math.hypot(dx, dz)
  if (len > 0) {
    p.x += (dx * (radius - d)) / len
    p.z += (dz * (radius - d)) / len
  }
  return true
}
