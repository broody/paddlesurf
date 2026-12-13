import { waterfront } from './waterfront.js'
import * as T from 'three'
import { launch, shore, roads, stream, segments, seaDistance, rock, shelfWidth } from './bay.js'
import { sand, smooth, sin, cos, PI, clamp } from './surf.js'

// The shadow camera covers the rider's immediate surroundings. Bake
// diffuse shade once so trees still sit on the sand from out in the bay.
function beachShade() {
  const width = 1536,
    height = 1152
  const data = new Uint8Array(width * height)
  const map = new T.DataTexture(data, width, height, T.RedFormat)
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  function shade(x, z, radius, opacity) {
    const u = (x + 380) * 2,
      v = (z + 400) * 2
    const r = radius * 2
    for (let j = Math.max(1, Math.floor(v - r)); j < Math.min(height - 1, v + r); j++) {
      for (let i = Math.max(1, Math.floor(u - r)); i < Math.min(width - 1, u + r); i++) {
        const weight = clamp(1 - ((i - u) ** 2 + (j - v) ** 2) / (r * r))
        const k = i + j * width
        data[k] += (255 - data[k]) * weight ** 2 * opacity
      }
    }
  }
  return { map, shade }
}

export function land(scene) {
  const { map, shade } = beachShade()
  let seed = 174
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const pick = (a) => a[Math.floor(rand() * a.length)]
  const V = (...a) => new T.Vector3(...a)
  const color = (c, b = 1) => new T.Color(c).multiplyScalar(b)
  let xyz = [],
    rgb = []
  function tri(a, b, c, col) {
    xyz.push(...a, ...b, ...c)
    for (let i = 0; i < 3; i++) rgb.push(col.r, col.g, col.b)
  }
  function flush(cast = false, beach = false) {
    if (!xyz.length) return
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
    g.computeVertexNormals()
    const m = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
    if (beach)
      m.onBeforeCompile = (s) => {
        s.uniforms.shade = { value: map }
        s.vertexShader =
          'varying vec3 wp;\n' +
          s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nwp=position;')
        s.fragmentShader =
          'uniform sampler2D shade;\nvarying vec3 wp;\n' +
          s.fragmentShader.replace(
            '#include <color_fragment>',
            `
        #include <color_fragment>
        vec2 st=floor(wp.xz*165.);
        float r=fract(52.982*fract(dot(st,vec2(.06711056,.00583715))));
        diffuseColor.rgb*=.87+.22*r+.04*sin(wp.x*2.+wp.z*7.+sin(wp.x*3.));
        float shadeAmount=texture2D(shade,(wp.xz+vec2(380.,400.))/vec2(768.,576.)).r;
        diffuseColor.rgb*=1.-vec3(.69,.64,.55)*shadeAmount;
      `,
          )
      }
    const mesh = new T.Mesh(g, m)
    mesh.castShadow = cast
    mesh.receiveShadow = cast || beach
    scene.add(mesh)
    xyz = []
    rgb = []
  }
  // An irregular strip follows the bay and wraps around the headland.
  function grid(n, m, point, tintAt) {
    let last = []
    for (let i = 0; i <= n; i++) {
      const row = []
      for (let j = 0; j <= m; j++) {
        const a = point(i, j)
        row.push(a)
        if (i && j) {
          const b = row[j - 1],
            c = last[j - 1],
            d = last[j]
          const tint = tintAt(a, b, c)
          tri(a, b, c, tint)
          tri(c, d, a, tint)
        }
      }
      last = row
    }
  }
  // Subdivide only tiles that touch the beach. The inland edge is
  // level, so the coarse park lawn meets the finer sand without seams.
  function terrain(x, z) {
    return Math.min(1.7, sand(x, z))
  }
  function beachColor(a) {
    const d = -seaDistance(a.x, a.z)
    const tip = smooth(226, 260, a.x) * (1 - smooth(298, 330, a.x))
    const north = smooth(315, 338, a.x) * (1 - smooth(418, 460, a.x))
    const f = smooth(7, 13, d - 12 * tip - 21 * north + sin(a.x * 0.6) * 1.5 + cos(a.z * 0.35))
    return color(0xdea96d)
      .lerp(color(0xf3d29c), smooth(0.6, 3, d))
      .lerp(color(0x81765b), tip * 0.65)
      .lerp(color(0x648436, 0.76 + 0.05 * sin(a.x * 0.08 + a.z * 0.13) + 0.09 * rand()), f)
  }
  for (let x = -600; x < 640; x += 8) {
    for (let z = -392; z < 632; z += 8) {
      const d = seaDistance(x + 4, z + 4)
      if (d > 10) continue
      const n = d < -31 ? 1 : 8
      grid(
        n,
        n,
        (i, j) => {
          const X = x + (8 * i) / n,
            Z = z + (8 * j) / n
          return V(X, terrain(X, Z), Z)
        },
        beachColor,
      )
    }
    if (x % 160 === 0) flush(false, true)
  }
  flush(false, true)

  // Join the highway, spur, loop and inland stream at their mapped vertices.
  // Paved surfaces and the footpath follow the same sand elevation.
  function routeDistance(o) {
    let d = Infinity
    for (const { a, dx, dz, length, width } of routeEdges) {
      const t = clamp(((o.x - a.x) * dx + (o.z - a.z) * dz) / (length * length))
      d = Math.min(d, Math.hypot(o.x - a.x - t * dx, o.z - a.z - t * dz) - width / 2)
    }
    return d
  }
  const routeEdges = []
  for (const { points, width, trail } of [...roads, { points: stream, width: 5 }]) {
    const surfaceColor = points === stream ? 0x388983 : trail ? 0xeed3a0 : 0x888684
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i],
        dx = b.x - a.x,
        dz = b.z - a.z,
        length = Math.hypot(dx, dz)
      routeEdges.push({ a, dx, dz, length, width })
      const steps = Math.ceil(length / 2)
      grid(
        steps,
        2,
        (k, j) => {
          const t = k / steps,
            offset = ((j - 1) * width) / (2 * length)
          const x = a.x + dx * t - dz * offset,
            z = a.z + dz * t + dx * offset
          return V(x, terrain(x, z) + 0.085, z)
        },
        () => color(surfaceColor),
      )
      for (const end of [a, b]) {
        const mid = V(end.x, terrain(end.x, end.z) + 0.08, end.z)
        const pt = (a) => {
          const x = end.x + width * 0.5 * sin(a),
            z = end.z + width * 0.5 * cos(a)
          return V(x, terrain(x, z) + 0.08, z)
        }
        for (let i = 0; i < 12; i++)
          tri(mid, pt((i * PI) / 6), pt(((i + 1) * PI) / 6), color(surfaceColor))
      }
    }
  }
  flush()
  // Bearings run from southwest, through inland, to the north coast.
  // High folded Waiʻanae ridges across the bay, then a low saddle, the
  // inland hills and the gentler country above the northern shoreline.
  const skyline = [
    [-154, 0],
    [-145, 19],
    [-133, 34],
    [-128, 51],
    [-122, 64],
    [-116, 94],
    [-110, 108],
    [-105, 150],
    [-100, 133],
    [-96, 167],
    [-93, 150],
    [-90, 163],
    [-85, 125],
    [-82, 138],
    [-73, 84],
    [-66, 78],
    [-55, 33],
    [-49, 25],
    [-33, 47],
    [-25, 82],
    [-13, 98],
    [-2, 91],
    [13, 73],
    [27, 86],
    [39, 68],
    [54, 59],
    [67, 45],
    [80, 31],
    [91, 24],
    [97, 8],
    [101, 0],
  ]
  function elevation(deg) {
    let i = 1
    while (i < skyline.length - 1 && skyline[i][0] < deg) i++
    const [a, h] = skyline[i - 1],
      [b, k] = skyline[i]
    return h + (k - h) * clamp((deg - a) / (b - a))
  }
  for (let layer = 0; layer < 3; layer++) {
    grid(
      380,
      12,
      (i, j) => {
        const deg = -154 + (255 * i) / 380
        const a = (deg * PI) / 180
        const f = j / 12
        const peak = elevation(deg + 4 * layer)
        const gully = sin(39 * a + layer + f) * 0.6 + sin(87 * a + f * 2.3) * 0.39
        const h = peak * (1 + 0.12 * gully + 0.052 * sin(197 * a) + 0.025 * rand())
        const radius = 1110 - layer * 137 - 208 * f + 54 * gully * f
        return V(radius * sin(a), h * (1 - 0.29 * layer) * (1 - f) ** 1.36 - 3, radius * cos(a))
      },
      (a) =>
        color(
          [0x475779, 0x375979, 0x355d5e][layer],
          0.77 + 0.12 * rand() + 0.14 * sin(a.z * 0.033 + a.x * 0.017 + a.y * 0.06),
        ),
    )
  }
  // The wind farm sits on a broad, low terrace above the north coast.
  grid(
    72,
    10,
    (i, j) => {
      const deg = 43 + (53 * i) / 72
      const a = (deg * PI) / 180
      const f = j / 10
      const r = 1090 - 480 * f
      const h = (32 - 0.3 * (deg - 43) + 1.6 * sin(24 * a)) * smooth(43, 63, deg)
      const y = h * (1 - smooth(83, 96, deg)) * (1 - smooth(0.62, 1, f))
      return V(r * sin(a), y - 2, r * cos(a))
    },
    (a) => color(0x486541, 0.92 + 0.12 * sin(a.z * 0.08 + a.x * 0.04)),
  )
  flush()
  const poly = [
    new T.IcosahedronGeometry(1, 0).attributes.position,
    new T.DodecahedronGeometry(1, 1).attributes.position,
  ]
  function lump(x, y, z, w, h, d, c, detail = 0) {
    const f = poly[detail],
      r = rand() * 6.28
    function point(i) {
      const X = f.getX(i) * w,
        Y = f.getY(i) * h,
        Z = f.getZ(i) * d
      return V(x + X * cos(r) - Z * sin(r), y + Y + 0.19 * X, z + Z * cos(r) + X * sin(r))
    }
    for (let i = 0; i < f.count; i += 3)
      tri(point(i), point(i + 1), point(i + 2), color(c, 0.82 + rand() * 0.32))
  }
  const rocks = [0x554847, 0x615350, 0x493f3c, 0x846d58, 0x635958]
  const leaves = [0x167050, 0x225b3c, 0x417932, 0x588f39, 0x14563d, 0x67963c]
  // Roughly 4.5 m long with a dark wet base and an exposed crown.
  lump(rock.x, -0.32, rock.z, 2.4, 1.43, 1.55, 0x413b39, 1)
  lump(rock.x + 0.5, 0.28, rock.z - 0.18, 1.54, 0.99, 1.3, 0x655a52, 1)
  for (let i = 0; i < 32; i++) {
    const a = rand() * 2 * PI
    lump(
      rock.x + 1.93 * cos(a),
      0.02,
      rock.z + 1.2 * sin(a),
      0.35 + rand() * 0.36,
      0.25 + rand() * 0.37,
      0.41,
      pick(rocks),
    )
  }
  flush(true)
  seed = 921
  // Walk the actual length of each edge, including the south-facing
  // stretches. Positive offsets always go inland.
  function* coastline(spacing) {
    for (const { a, dx, dz, length } of segments) {
      const n = Math.ceil(length / spacing)
      for (let j = 0; j < n; j++) {
        const f = (j + 0.5) / n
        const x = a.x + dx * f,
          z = a.z + dz * f
        if (x < -550 || x > 560) continue
        yield { x, z, offset: (d) => V(x - (d * dz) / length, 0, z + (d * dx) / length) }
      }
    }
  }
  // Individually placed trees use a known west-facing section.
  function edge(x, depth = 0) {
    return V(x, 0, shore(x) + depth)
  }
  const basalt = [0x514943, 0x423e39, 0x665547, 0x756453, 0x4c4945]
  // Flat wave-cut ledges, with a damp band on the edge and occasional limu.
  function ledge(o, width, height, moss) {
    shade(o.x, o.z, width * 1.65, 0.9)
    const start = rand() * 2 * PI
    const stone = pick(basalt)
    const top = color(moss ? pick([0x829539, 0x668225, 0x91a632]) : stone, 1.24)
    const center = o.clone().add(V(0, height, 0))
    let prev, first
    for (let j = 0; j <= 7; j++) {
      const a = start + (j * 2 * PI) / 7
      const d = V(cos(a), 0, sin(a)).multiplyScalar(width * (0.72 + 0.36 * rand()))
      const h = height * (0.58 + rand() * 0.46)
      const row =
        j === 7
          ? first
          : [
              center.clone().addScaledVector(d, 0.8).setY(h),
              center
                .clone()
                .addScaledVector(d, 1)
                .setY(h * 0.51),
              center.clone().addScaledVector(d, 1.09).setY(-0.25),
            ]
      if (!j) first = row
      else {
        tri(center, prev[0], row[0], top.clone().multiplyScalar(0.82 + 0.28 * rand()))
        for (let n = 0; n < 2; n++) {
          const tint = color(stone, n ? 0.54 : 0.9)
          tri(prev[n], prev[n + 1], row[n], tint)
          tri(row[n], prev[n + 1], row[n + 1], tint)
        }
      }
      prev = row
    }
  }
  let nextBatch = -430
  for (const { x, z, offset } of coastline(0.82)) {
    if (x > nextBatch) {
      flush()
      nextBatch += 120
    }
    const width = shelfWidth(x, z)
    if (!width || (width < 1 && rand() < 0.39)) continue
    for (let j = 0; j < Math.ceil(width); j++) {
      const s = width * (0.21 + 0.44 * rand())
      const d = j ? j * width * 0.67 + rand() : 0.39 * s
      const pos = offset(d)
      const h = 0.12 + s * (0.09 + 0.18 * rand()) + 0.082 * d
      ledge(pos, s, h, !j && rand() < (width > 3 ? 0.09 : 0.47))
    }
    const pos = offset(-0.28)
    ledge(pos, 0.22 + 0.36 * rand(), 0.08 + 0.15 * rand(), rand() < 0.26)
  }
  flush()

  function branch(base, end, r, tip, c, sides = 6) {
    const dir = end.clone().sub(base).normalize()
    const right = V(dir.y, -dir.x, 0).normalize()
    const front = V().crossVectors(dir, right)
    let a, b
    for (let i = 0; i <= sides; i++) {
      const theta = (i * 2 * PI) / sides
      const v = right.clone().multiplyScalar(cos(theta)).addScaledVector(front, sin(theta))
      const A = base.clone().addScaledVector(v, r)
      const B = end.clone().addScaledVector(v, tip)
      if (i) {
        const col = color(c, 0.74 + 0.38 * rand())
        tri(a, A, B, col)
        tri(a, B, b, col)
      }
      a = A
      b = B
    }
  }
  const bark = 0x584137
  const foliage = [0x476c32, 0x66812e, 0x315e3c, 0x567c3d, 0x7d9438, 0x365735]
  seed = 309
  // Ironwoods have airy, trailing sprays. Bend the trunks toward the
  // beach, split them above head height, and leave gaps under the crown.
  function ironwood(base, h, dx, dz, near) {
    shade(base.x, base.z, 1.42, 0.87)
    shade(base.x + dx * 0.56, base.z + dz * 0.56, h * 0.52, 0.57)
    const trunk = (f) => base.clone().add(V(dx * f ** 1.4, h * f, dz * f))
    if (near) {
      const state = seed
      // Exposed spreading roots at the sand line.
      for (let k = 0; k < 8; k++) {
        const a = k * 2.4
        const reach = 0.6 + 0.78 * sin(a + h) ** 2
        const x = base.x + cos(a) * reach
        const z = base.z + sin(a) * reach
        branch(trunk(0.045), V(x, terrain(x, z) - 0.02, z), h * 0.014, 0.034, bark, 5)
      }
      seed = state
    }
    const fork = trunk(0.31)
    branch(base, fork, h * 0.026, h * 0.018, bark)
    const mid = trunk(0.65)
    branch(fork, mid, h * 0.019, h * 0.014, bark)
    branch(mid, trunk(1), h * 0.014, 0.02, bark)
    const tint = pick([0x3e5937, 0x42552a, 0x516331, 0x355042])
    const count = near ? 17 : 10
    for (let i = 0; i < count; i++) {
      const f = i / count
      const a = i * 2.4 + dx
      const length = h * (0.15 + 0.19 * (1 - f)) * (0.65 + 0.47 * rand())
      const outward = V(cos(a), 0, sin(a))
      const from = trunk(0.31 + 0.59 * f)
      const bend = from.clone().addScaledVector(outward, length * 0.54)
      bend.y += h * (0.07 + 0.12 * rand())
      const end = bend.clone().addScaledVector(outward, length * 0.48)
      end.y += h * (0.13 * rand() - 0.039)
      branch(from, bend, h * 0.009, h * 0.005, bark, 4)
      branch(bend, end, h * 0.005, 0.008, bark, 4)
      const r = h * (0.09 + 0.067 * rand())
      const green = color(tint, 0.7 + 0.42 * f + 0.38 * rand())
      const center = end.clone().lerp(bend, 0.3)
      lump(...center, r * 1.25, r * 0.87, r, green)
      for (let j = 0; j < (near ? 32 : 9); j++) {
        const t = 2.4 * j
        const u = V(sin(t), 0, cos(t))
        const b = center.clone().addScaledVector(u, r * (0.4 + 0.65 * rand()))
        b.y += r * (rand() - 0.46)
        const e = b.clone().addScaledVector(u, r * (0.18 + 0.58 * rand()))
        e.y -= r * (0.45 + rand() * 0.78)
        const l = V(cos(t), 0, -sin(t)).multiplyScalar(r * (0.034 + 0.077 * rand()))
        const v = b
          .clone()
          .lerp(e, 0.42)
          .addScaledVector(u, r * 0.21)
        const col = green.clone().multiplyScalar(0.74 + 0.62 * rand())
        tri(b.clone().add(l), v, e, col)
        tri(b.clone().sub(l), v, e, col)
        tri(b.clone().add(l), b.clone().sub(l), v, col)
      }
    }
  }

  // Varied heights, a darker understorey and broken crowns along the
  // inside cove. The far tip and the park lawns are much more open.
  nextBatch = -450
  for (const { x, offset } of coastline(3.35)) {
    if (x > nextBatch) {
      flush()
      nextBatch += 100
    }
    const park = x < -5 && x > -326
    const bare = x > 242 && x < 425
    const near = x > -10 && x < 245
    const setback = park
      ? 34
      : bare
        ? 20 + 14 * sin(((x - 242) / 183) * PI)
        : 9 + 1.6 * cos(x * 0.3)
    for (let j = 0; j < 4; j++) {
      const o = offset(setback + 10 * j + 4 * rand())
      if (seaDistance(o.x, o.z) > -6 || routeDistance(o) < 4 || (o.x < 10 && o.z > 0 && o.z < 42))
        continue
      if (Math.abs(o.x - launch.x) < 6 && o.z < launch.z + 24) continue
      if (o.x > -12 && o.x < 14 && o.z > -29) continue
      o.y = terrain(o.x, o.z) - 0.29
      shade(o.x, o.z, 6, 0.49)
      if (j === 0 && !park) {
        for (let k = 0; k < 5; k++) {
          const s = 0.74 + 1.52 * rand()
          lump(o.x + 4 * rand() - 2, o.y + 0.66 * s, o.z + 3 * rand(), s, s, s, pick(foliage))
        }
      }
      const h = (j ? 5 : 3.3) + rand() * (j ? 6.7 : 4.3)
      const top = o.clone().add(V(rand() * 3 - 1.5, h, -1.6))
      branch(o, top, 0.21, 0.13, bark, 5)
      const c = pick(foliage)
      for (let k = 0; k < 5; k++) {
        const a = k * 2.4
        const s = h * (0.25 + 0.17 * rand())
        const b = top.clone().add(V(0.87 * s * cos(a), s * (rand() - 0.42), 0.87 * s * sin(a)))
        if (near && !j) branch(o.clone().lerp(top, 0.39), b, 0.12, 0.04, bark, 4)
        lump(...b, s * 1.14, s * 0.81, s, color(c, 0.62 + 0.68 * rand()))
      }
    }
  }
  flush()
  for (const { x, offset } of coastline(11.5)) {
    if (x < 4 || x > 455) continue
    const bare = x > 243 && x < 320
    if (Math.abs(x - launch.x) < 16 || (bare && rand() < 0.68)) continue
    const o = offset(bare || x > 320 ? 29 : 6 + rand() * 13)
    if (seaDistance(o.x, o.z) > -4 || routeDistance(o) < 4 || Math.abs(o.x - launch.x) < 8) continue
    o.y = terrain(o.x, o.z) - 0.45
    ironwood(o, 9.5 + 9 * rand(), -1.2 - rand() * 3, -2.4, false)
  }
  flush()
  seed = 74
  for (const [x, d, h, dx, dz] of [
    [launch.x + 7.9, 3.6, 10.1, -3.4, -2.1],
    [launch.x + 11, 6, 14.7, -1, -3],
    [launch.x - 7, 9.8, 12.1, 3.8, -4.8],
    [launch.x - 14, 4, 9.1, 2.1, -2.5],
    [10, 4, 11.5, -2, -3.2],
    [15, 5, 14, -2.5, -3.9],
    [64, 3.8, 12, 3, -3],
    [95, 4.5, 13, -4, -4],
    [117, 6, 15, 4, -5],
    [141, 5, 12, -1.7, -3.6],
  ]) {
    const o = edge(x, d)
    o.y = terrain(o.x, o.z) - 0.1
    ironwood(o, h, dx, dz, true)
    if (x === launch.x - 14 || x === 15) flush(true)
  }
  flush(true)
  // Under the tree line the beach grades into dense shrubs and clumps
  // of strap leaves. Keep the two paths and the surf-school entry clear.
  function rosette(o, scale) {
    shade(o.x, o.z, scale * 1.3, 0.81)
    for (let b = 0; b < 17; b++) {
      const a = b * 2.4
      const len = scale * (0.53 + 0.63 * rand())
      const s = V(cos(a), 0, sin(a))
      const half = V(-s.z, 0, s.x).multiplyScalar(0.09 * len)
      const mid = o.clone().addScaledVector(s, 0.42 * len)
      mid.y += (0.44 + rand() * 0.32) * len
      const tip = mid.clone().addScaledVector(s, 0.36 * len)
      tip.y += (0.5 - b / 17) * len
      const c = color(pick([0x6a8c21, 0x899f32, 0x436a22, 0x54762a]))
      const rib = mid.clone().add(V(0, 0.054 * len, 0))
      for (const side of [-1, 1]) {
        const edge = mid.clone().addScaledVector(half, side)
        tri(o, rib, edge, c)
        tri(edge, rib, tip, c)
      }
    }
  }
  for (const { x, offset } of coastline(1.35)) {
    if (x < 4 || x > 322) continue
    if (Math.abs(x - launch.x) < 7 || Math.abs(x - 95) < 4) continue
    const o = offset((x > 245 && x < 320 ? 18 : 6) + rand() * 3)
    o.y = terrain(o.x, o.z) - 0.07
    if (
      Math.abs(o.x - launch.x) < 7 ||
      (o.x < 14 && o.z > -1) ||
      seaDistance(o.x, o.z) > -4 ||
      routeDistance(o) < 2
    )
      continue
    for (let i = 0; i < 3; i++) {
      const s = 0.36 + 1.15 * rand()
      lump(o.x + rand() * 1.7, o.y + s * 0.5, o.z + rand(), s, s * 0.89, s, pick(foliage))
    }
    if (x < 245 && rand() < 0.52) rosette(o.add(V(-0.2, 0, -0.5)), 0.74 + 1.13 * rand())
  }
  flush()
  // The park opens onto lawns, with a second tree line behind them.
  for (let x = -398; x < 245; x += 5) {
    const o = edge(x, x < 0 ? 59 : 38)
    if (routeDistance(o) < 5 || seaDistance(o.x, o.z) > -5) continue
    const s = 4 + rand() * 4
    lump(o.x, 3.8, o.z, s, s * 0.81, s, pick(foliage))
  }
  flush()
  // Inland the park boundary angles southeast from the airstrip to the
  // road loop. Keep the coastal tree belt dense, with open grass on the
  // former strip, along the access roads and across the beach park lawn.
  seed = 529
  for (let tile = -432; tile < 580; tile += 96) {
    for (let i = 0; i < 470; i++) {
      const x = tile + 96 * rand(),
        z = -340 + 710 * rand()
      const d = -seaDistance(x, z)
      if (d < 34 || (x < 0 && z < 97) || (x < 32 && z < 18)) continue
      const park = x > 0 && z < 71 - 0.257 * x
      const strip = x > 311 && Math.abs(z + 192 - 1.66 * (x - 300)) < 25
      if (strip || (!park && rand() < 0.48) || routeDistance({ x, z }) < 7) continue
      const s = 6 + rand() * 7
      const c = pick(foliage)
      lump(x, 4.2, z, s, s * 0.66, s * 1.1, c)
      lump(x + 3, 7, z + 1, s * 0.61, s * 0.54, s * 0.61, color(c, 1.14))
    }
    flush()
  }

  seed = 1340
  const wind = waterfront(scene, {
    V,
    color,
    tri,
    flush,
    rand,
    pick,
    lump,
    branch,
    terrain,
    shade,
    basalt,
    bark,
  })
  function palm(x, y, z, h, tilt, turn, close = false) {
    shade(x, z, 1.1, 0.82)
    shade(x + tilt, z, h * 0.28, 0.19)
    const center = (f) => V(x + tilt * f ** 1.4, y + h * f, z + 0.11 * h * f * f * sin(turn))
    const pt = (i, j) => {
      const r = h * (0.011 + 0.01 * (1 - i / 18) ** 3) * (i % 2 ? 0.94 : 1.04)
      return center(i / 18).add(V(cos((j * PI) / 4) * r, 0, sin((j * PI) / 4) * r))
    }
    grid(18, 8, pt, (a) => color(0x77523b, 0.77 + 0.28 * rand()))
    const crown = center(1)
    for (let b = 0; b < 14; b++) {
      const theta = b * 2.4 + turn,
        len = h * (0.27 + 0.15 * rand()),
        sag = 0.2 + 0.83 * (b / 14)
      const side = V(-sin(theta), 0, cos(theta)),
        along = V(cos(theta), 0, sin(theta))
      function leaf(f, s) {
        let w = len * 0.117 * Math.pow(sin(PI * clamp(f)), 0.62) * s
        return crown
          .clone()
          .addScaledVector(along, len * (f + 0.064 * Math.abs(s)))
          .addScaledVector(side, w)
          .add(V(0, len * ((0.65 - 0.36 * sag) * f - sag * f * f) - Math.abs(w) * 0.51, 0))
      }
      const c = pick(
        b < 6 ? [0x659927, 0x91ac28, 0x468330, 0x9ebd31] : [0x285e24, 0x347128, 0x507e17, 0x124c2b],
      )
      const count = close ? 20 : 8
      for (let j = 0; j < count; j++) {
        const f = j / count,
          u = (j + 1) / count
        for (let s of [-1, 1]) {
          const a = leaf(f, 0),
            d = leaf(u, 0),
            b1 = leaf(f, s),
            e = leaf(u - 0.012, s * (0.7 + rand() * 0.3))
          const tint = color(c, 0.83 + rand() * 0.35)
          tri(a, b1, e, tint)
          tri(a, e, d, tint)
        }
      }
    }
    for (let i = 0; i < 5; i++)
      lump(
        crown.x + rand() * 0.42 - 0.2,
        crown.y - 0.16,
        crown.z + rand() * 0.42 - 0.2,
        0.13,
        0.18,
        0.13,
        0x765122,
      )
  }
  for (let i = 0; i < 62; i++) {
    const x = rand() * 960 - 483
    if (x > -40 && x < 20) continue
    const o = edge(x, x < -16 ? 12 + rand() * 21 : 22 + rand() * 29)
    if (routeDistance(o) < 2 || seaDistance(o.x, o.z) > -2 || (x > -100 && x < -20)) continue
    palm(o.x, terrain(o.x, o.z) - 0.1, o.z, 10 + rand() * 11, rand() * 5 - 3.5, rand() * 7)
  }
  flush()
  for (const [x, d, h, lean] of [
    [-17, 15, 14, 1],
    [-26, 17, 11, -2],
    [-38, 13, 13, -2.6],
    [-47, 5, 17, -2.4],
    [-67, 5, 13.5, 2],
    [-74, 4, 17, -3],
    [-86, 7, 15, -1],
    [9, 6, 9.5, 1.5],
    [10, 13, 8.4, -2],
    [12, 9, 10.1, 2.2],
    [13, 14, 12, 1],
    [25, 10, 8, -4],
    [28, 12, 14.5, -2.1],
    [41, 12, 11, -1],
    [67, 14, 16, -3],
    [137, 16, 16.4, -2],
    [183, 15, 11, -1],
  ]) {
    const o = edge(x, d)
    palm(o.x, terrain(o.x, o.z) - 0.17, o.z, h, lean, rand() * 6, true)
    if (x === -86 || x === 41) flush(true)
  }
  flush(true)
  for (let i = 0; i < 1360; i++) {
    if (i === 680) flush(true)
    const x = (i < 680 ? launch.x : 0) + rand() * 40 - 20,
      z = shore(x) + 0.4 + rand() * 11
    const s = 0.009 + rand() ** 6 * 0.071
    lump(
      x,
      sand(x, z),
      z,
      s,
      s * 0.33,
      s * 0.71,
      pick([0xfff0cf, 0xdaaa70, 0xb48758, 0xd3a277, 0xfff8de]),
    )
  }
  flush(true)
  // A low fringe of greenery between the old ironwoods and the sand.
  for (const [x, z] of [
    [launch.x + 8, launch.z + 4],
    [11, -34],
    [17, -40],
    [110, shore(110) + 6],
  ]) {
    for (let i = 0; i < 19; i++) {
      const X = x + rand() * 2.9,
        Z = z + rand() * 1.8
      const r = 0.16 + rand() * 0.43
      lump(X, terrain(X, Z) + 0.4 * r, Z, r, 0.87 * r, r, pick(foliage))
    }
  }
  // Washed-up twigs, small coral pieces and a little leaf litter.
  for (const beach of [0, launch.x]) {
    for (let i = 0; i < 165; i++) {
      const x = beach + 19 * rand() - 11
      const d = 2.5 + 0.48 * sin(x * 0.81) + rand() ** 2 * 4.7
      const z = shore(x) + d
      const o = V(x, sand(x, z) + 0.006, z)
      const size = 0.035 + rand() ** 3 * 0.16
      const tip = V(x + size, 0, z + size * (rand() - 0.5))
      tip.y = sand(tip.x, tip.z) + 0.008
      tri(
        o,
        tip,
        o.clone().add(V(0, 0.006, size * 0.25)),
        color(pick([0xbe8d53, 0x9a622c, 0x966d42, 0x97843b])),
      )
    }
    for (let i = 0; i < 6; i++) {
      const x = beach + 7.6 + rand() * 2.1
      const z = shore(x) + 2.9 + rand() * 2.6
      rosette(V(x, terrain(x, z) - 0.03, z), 0.64 + rand() * 0.72)
    }
  }
  flush(true)
  return wind
}
