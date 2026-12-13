import * as T from 'three'
import { launch, shore, beachFactor, roadEnd, rock } from './bay.js'
import { sand, smooth, sin, cos, PI, clamp } from './surf.js'

export function land(scene) {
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
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
    g.computeVertexNormals()
    const m = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
    if (beach)
      m.onBeforeCompile = (s) => {
        s.vertexShader =
          'varying vec3 wp;\n' +
          s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nwp=position;')
        s.fragmentShader =
          'varying vec3 wp;\n' +
          s.fragmentShader.replace(
            '#include <color_fragment>',
            `
        #include <color_fragment>
        vec2 st=floor(wp.xz*165.);
        float r=fract(52.982*fract(dot(st,vec2(.06711056,.00583715))));
        diffuseColor.rgb*=.87+.22*r+.04*sin(wp.x*2.+wp.z*7.+sin(wp.x*3.));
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
  function grid(n, m, point, shade) {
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
          const tint = shade(a, b, c)
          tri(a, b, c, tint)
          tri(c, d, a, tint)
        }
      }
      last = row
    }
  }
  // The footpath from the end of Kahalewai Pl meets the beach at the origin.
  const pathX = (z) => roadEnd.x * Math.min(1, z / roadEnd.z) + Math.max(0, z - roadEnd.z) * 0.18
  function terrain(x, z) {
    const d = (z - shore(x)) * beachFactor(x)
    const rise = Math.min(3, sand(x, z)) + smooth(10, 21, d) * (1.6 * sin(0.08 * x + 0.12 * z) + 2)
    const access = (1 - smooth(5, 12, Math.abs(x - pathX(z)))) * smooth(6, 14, z)
    return rise * (1 - access) + access * Math.min(1.7, z * 0.068)
  }
  grid(
    1240,
    46,
    (i, j) => {
      const x = i - 600
      const z = shore(x) + (j <= 30 ? j - 8 : 22 + (j - 30) ** 1.85 * 3)
      return V(x, terrain(x, z), z)
    },
    (a) => {
      const f = smooth(
        9,
        16,
        (a.z - shore(a.x)) * beachFactor(a.x) + sin(a.x * 0.6) * 1.5 + cos(a.x * 0.35),
      )
      return color(0xffda97)
        .lerp(color(0xffedbe), smooth(0.6, 3, a.z - shore(a.x)))
        .lerp(color(0x709a3c, rand() * 0.45 + 0.64), f)
    },
  )
  flush(false, true)
  grid(
    80,
    4,
    (i, j) => {
      const z = 11 + i,
        x = pathX(z) + (j - 2) * (z < roadEnd.z ? 0.85 : 1.75)
      return V(x, terrain(x, z) + 0.07, z)
    },
    (a) => color(a.z < roadEnd.z ? 0xeed3a0 : 0x888684, 0.92 + rand() * 0.1),
  )
  flush()
  // Ridgelines beyond Waialua Bay and inland.
  for (let layer = 0; layer < 3; layer++) {
    const radius = 1270 - layer * 200
    grid(
      300,
      16,
      (i, j) => {
        const a = (i / 300) * 5.79 - 3.19
        const x = radius * sin(a),
          z = radius * cos(a)
        const h =
          (46 + 12 * sin(11 * a + layer) + 6 * cos(29 * a) + 4 * sin(63 * a) + 4 * rand()) *
          smooth(-3.1 + layer * 0.037, -2.61 + layer * 0.09, a) *
          (1 - 0.18 * layer) *
          (1 - smooth(1.63, 2.5, a))
        const f = 1 - j / 16
        const sc = 1 - 0.29 * f + 0.012 * rand() + 0.027 * sin(a * 66) * sin(f * 3.14)
        return V(x * sc, 3.1 * h * (1 - f) ** 1.5 - 2 + rand() * 1.5, z * sc)
      },
      (a, b, c) =>
        color([0x6190af, 0x437987, 0x326963][layer], 0.8 + rand() * 0.28 + 0.3 * sin(a.z * 0.25)),
    )
  }
  flush()
  const poly = [0, 1].map((n) => new T.DodecahedronGeometry(1, n).attributes.position)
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
  // Keep the decorative boulders and foliage on land around steep bends.
  function inland(x, radius) {
    return Math.max(shore(x - radius), shore(x), shore(x + radius)) + radius
  }
  for (let i = 0; i < 1510; i++) {
    const x = rand() * 1130 - 540
    const z = shore(x) + 22 + rand() * 26
    if ((z > 0 && Math.abs(x - pathX(z)) < 12) || (x > 0 && x < 18 && z > -40)) continue
    lump(
      x,
      2,
      Math.max(z, inland(x, 7)),
      3 + rand() * 5,
      3 + rand() * 8,
      3 + rand() * 4,
      pick(leaves),
    )
    if ((x > 8 || x < -405) && Math.abs(x - launch.x) > 17) {
      const s = 0.45 + rand() ** 2 * 2.85
      lump(x, 0, inland(x, s) + rand() * 3, s, s * 0.8, s * 0.85, pick(rocks))
    }
  }
  for (let i = 0; i < 160; i++) {
    const x = rand() * 260 + 14,
      z = shore(x) + 4 + rand() * 6
    if (Math.abs(x - launch.x) < 16) continue
    lump(x, 1.3, Math.max(z, inland(x, 2)), 2, 1.4 + rand() * 2.2, 2, pick(leaves))
  }
  flush()
  function palm(x, y, z, h, tilt, turn, close = false) {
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
      const count = close ? 33 : 10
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
  for (let i = 0; i < 106; i++) {
    const x = rand() * 935 - 445
    if (x > -8 && x < 18) continue
    palm(x, 1, shore(x) + 14 + rand() * 7, 7 + rand() * 9, rand() * 6 - 3, rand() * 7)
  }
  for (let [x, z, h, lean] of [
    [15, 4, 10, -3],
    [19, 4, 12, -2],
    [23, 5, 9, -3],
    [27, 3, 11, -4],
    [34, 6, 12, -2],
    [37, 5, 10, 1],
    [43, 5, 13, -2],
    [-16, 4, 11, 4],
    [-23, 4, 14, 2],
  ])
    palm(x, 0.3, shore(x) + z, h, lean, 2)
  flush()
  palm(-7, sand(-7, 9), 9, 6.6, 2.4, 2, true)
  palm(7, terrain(7, 0.5), 0.5, 6.7, -1.5, 3, true)
  palm(9, terrain(9, -3), -3, 8.3, 1, 1, true)
  palm(10, terrain(10, -11), -11, 6.1, -2, 4, true)
  palm(-6, sand(-6, 7.8), 7.8, 5.05, 1.6, 5, true)
  for (const [offset, depth, height, lean] of [
    [-10, 6, 9, 2],
    [-7, 8, 7.5, 2],
    [8, 7, 8.5, -2],
    [11, 4, 10, -2],
    [16, 5, 7, 1],
  ]) {
    const x = launch.x + offset
    const z = shore(x) + depth
    palm(x, terrain(x, z), z, height, lean, 2, true)
  }
  for (let i = 0; i < 2800; i++) {
    const x = (i % 2 ? launch.x : 0) + rand() * 40 - 20,
      z = shore(x) + 0.4 + rand() * 11
    const s = 0.006 + rand() ** 6 * 0.069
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
  for (let i = 0; i < 80; i++) {
    const x = rand() * 7 + 9
    lump(x, 0, shore(x) + 2 * rand() - 0.4, rand() * 0.85, rand() * 0.74, rand() * 0.6, pick(rocks))
  }
  flush(true)
}
