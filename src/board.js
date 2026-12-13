import * as T from 'three'

// Carbon epoxy 9'2" x 29" x 4.1" surf SUP. Dimensions are in metres.
// t runs from the nose (-1) to the tail (+1), u from rail to rail.
export const boardLength = (9 * 12 + 2) * 0.0254
const halfLength = boardLength / 2,
  halfWidth = 0.3683
// A fuller midsection fairs into a pulled-in nose and a narrow squash tail.
const width = (t) => {
  const edge = t > 0 ? 0.94 * t : t
  return halfWidth * Math.pow(Math.max(0, 1 - edge * edge), t > 0 ? 0.58 : 0.64) * (1 - 0.025 * t)
}
const rocker = (t) => (t < 0 ? 0.146 : 0.071) * Math.abs(t) ** 2.85
const thickness = (t) =>
  0.052 * (1 - (t < 0 ? 0.82 : 0.61) * t * t) * Math.min(1, (1 - Math.abs(t)) * 120)
const deck = (t, u) => rocker(t) + thickness(t) * (1 - 0.14 * u * u - 0.86 * Math.abs(u) ** 10)
const bottom = (t, u) =>
  rocker(t) - thickness(t) * (1 - Math.abs(u) ** 12) ** 0.48 + 0.004 * (1 - u * u) * (1 - t * t)

// Sample the same deck the rider stands on, including nose and tail rocker.
// Board coordinates are relative to the rider rig when the board is afloat.
export const boardOffset = -0.025
const padHeight = (t, u) => deck(t, u) + 0.007 + 0.016 * T.MathUtils.smoothstep(t, 0.86, 0.94)
export function deckHeight(x, z) {
  const t = z / halfLength
  return boardOffset + padHeight(t, x / width(t))
}
export const deckSamples = []
for (let row = -4; row <= 4; row++) {
  const t = row / 4
  for (const u of row === -4 ? [0] : [-0.84, 0, 0.84]) {
    deckSamples.push(new T.Vector3(width(t) * u, boardOffset + deck(t, u), halfLength * t))
  }
}

function finish(pad = false) {
  const c = document.createElement('canvas')
  c.width = 640
  c.height = 2048
  const ctx = c.getContext('2d')
  const grad = ctx.createLinearGradient(0, 0, c.width, 0)
  ;['#006adb', '#064dcb', '#06389b', '#0645c0', '#0082ef'].forEach((col, i) =>
    grad.addColorStop(i / 4, col),
  )
  ctx.fillStyle = pad ? '#111219' : grad
  ctx.fillRect(0, 0, c.width, c.height)
  if (pad) {
    // Milled EVA diamonds, with a bright edge on the raised side of each cut.
    ctx.save()
    ctx.translate(320, 1024)
    ctx.rotate(Math.PI / 4)
    for (let i = -1200; i < 1200; i += 16) {
      ctx.fillStyle = '#03040a'
      ctx.fillRect(i, -1200, 4, 2400)
      ctx.fillRect(-1200, i, 2400, 4)
      ctx.fillStyle = '#393943'
      ctx.fillRect(i + 4, -1200, 2, 2400)
      ctx.fillRect(-1200, i + 4, 2400, 2)
    }
    ctx.restore()
    ctx.translate(541, 637)
    ctx.rotate(Math.PI / 2)
    ctx.fillStyle = '#c2c5c6'
    ctx.beginPath()
    ctx.roundRect(-48, -14, 96, 28, 12)
    ctx.fill()
    ctx.fillStyle = '#14171d'
    ctx.font = 'italic 900 13px Arial'
    ctx.textAlign = 'center'
    ctx.fillText('BLUE PLANET', 0, 5, 84)
  } else {
    ctx.translate(c.width / 2, 0)
    // Keep the laminate pattern faint under the blue tint.
    ctx.fillStyle = '#030d3221'
    for (let i = -320; i < 320; i += 10) {
      for (let j = 0; j < c.height; j += 10) {
        ctx.fillRect(i, j + ((i / 10) % 2) * 5, 8, 4)
      }
    }
    ctx.fillStyle = '#02152d'
    ctx.fillRect(-4, 0, 8, c.height)
    ctx.fillStyle = '#8296b9'
    ctx.fillRect(4, 0, 1.5, c.height)
    // Silver wave medallion centered on the stringer.
    ctx.save()
    ctx.translate(0, 297)
    ctx.scale(1, (halfWidth * c.height) / (halfLength * c.width))
    for (const [radius, fill] of [
      [74, '#b4bdc4'],
      [70, '#111722'],
      [66, '#c7cace'],
      [51, '#111722'],
      [48, '#818b94'],
      [45, '#141920'],
    ]) {
      ctx.beginPath()
      ctx.arc(0, 0, radius, 0, Math.PI * 2)
      ctx.fillStyle = fill
      ctx.fill()
    }
    ctx.fillStyle = '#dde0df'
    ctx.fill(
      new Path2D(
        'M-42 9 Q-27 4 -14 -17 Q8 -49 36 -11 Q12 -23 9 -5 Q6 7 28 9 Q6 16 -5 1 Q-16 21 -42 9 M-35 17 Q-17 26 -6 13 Q13 26 37 15 Q7 40 -35 17',
      ),
    )
    ctx.fillStyle = '#152332'
    ctx.font = 'bold 12px Arial'
    ctx.textAlign = 'center'
    for (const label of ['BLUE PLANET', '9′2″ CARBON']) {
      ;[...label].forEach((letter, i, letters) => {
        ctx.save()
        ctx.rotate((i - (letters.length - 1) / 2) * 0.215)
        ctx.fillText(letter, 0, -54)
        ctx.restore()
      })
      ctx.rotate(Math.PI)
    }
    ctx.restore()
  }
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

function skin(group, material, point) {
  const n = 96,
    m = 40
  const geo = new T.PlaneGeometry(1, 1, m, n)
  const { position, uv } = geo.attributes
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      const index = i * (m + 1) + j
      const [x, y, z] = point(i / n, Math.sin((j / m - 0.5) * Math.PI))
      position.setXYZ(index, x, y, z)
      uv.setXY(index, 0.5 + x / (halfWidth * 2.03), 0.5 - z / (2 * halfLength))
    }
  }
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, material)
  mesh.castShadow = mesh.receiveShadow = true
  group.add(mesh)
}

// A swept foil with a rounded leading edge and finer trailing edge.
function finGeometry() {
  const segments = 20
  const geo = new T.PlaneGeometry(1, 1, segments, segments)
  const pos = geo.attributes.position
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    const chord = 0.098 * Math.pow(1 - t, 0.63)
    const sweep = -0.01 + 0.15 * t * t
    for (let j = 0; j <= segments; j++) {
      const angle = (2 * Math.PI * j) / segments
      const x = Math.cos(angle)
      const y = 0.083 * chord * Math.sin(angle) * (1 - 0.34 * x)
      pos.setXYZ(i * (segments + 1) + j, sweep + x * chord, 0.02 - 0.19 * t, y)
    }
  }
  geo.computeVertexNormals()
  return geo
}

export function surfBoard(parent) {
  const group = new T.Group()
  parent.add(group)
  const resin = new T.MeshStandardMaterial({
    map: finish(),
    roughness: 0.245,
    metalness: 0.18,
    side: T.DoubleSide,
  })
  const foam = new T.MeshStandardMaterial({
    map: finish(true),
    roughness: 0.94,
    side: T.DoubleSide,
  })
  const graphite = new T.MeshStandardMaterial({
    color: 0x060811,
    roughness: 0.31,
    side: T.DoubleSide,
  })
  const pinstripe = new T.MeshStandardMaterial({
    color: 0xc0cfeb,
    roughness: 0.28,
    side: T.DoubleSide,
  })
  for (const upper of [true, false]) {
    skin(group, resin, (f, u) => {
      const t = -Math.cos(f * Math.PI)
      return [width(t) * u, upper ? deck(t, u) : bottom(t, u), halfLength * t]
    })
  }
  // The black wrap follows the outline, continuing around both rails.
  for (const side of [-1, 1]) {
    for (const upper of [true, false]) {
      for (const [a, b, material] of [
        [0.935, 0.948, pinstripe],
        [0.948, 1, graphite],
      ]) {
        skin(group, material, (f, s) => {
          const t = -Math.cos(f * Math.PI)
          const u = side * (a + (b - a) * (0.5 + 0.5 * s))
          const y = upper ? deck(t, u) : bottom(t, u)
          return [width(t) * u, y + (upper ? 1 : -1) * 0.0009, t * halfLength]
        })
      }
    }
  }
  // One continuous pad with a swept front edge and a little tail kick.
  skin(group, foam, (f, s) => {
    const u = 0.836 * s
    const front = -0.556 + 0.09 * Math.abs(s) + 0.015 * Math.abs(s) ** 10
    const rear = 0.946 - 0.021 * s ** 8
    const t = front + f * (rear - front)
    return [width(t) * u, padHeight(t, u), t * halfLength]
  })
  const handle = new T.Mesh(new T.BoxGeometry(0.048, 0.008, 0.129), graphite)
  handle.position.y = 0.06
  group.add(handle)
  const plug = new T.Mesh(new T.RingGeometry(0.012, 0.024, 24), graphite)
  plug.name = 'leashPlug'
  plug.position.set(0, deck(0.97, 0) + 0.003, 0.97 * halfLength)
  plug.rotation.x = -Math.PI / 2 - 0.09
  group.add(plug)
  const foil = finGeometry()
  for (const side of [-1, 0, 1]) {
    const fin = new T.Mesh(foil, graphite)
    fin.castShadow = true
    const t = side ? 0.603 : 0.79
    fin.position.set(side * 0.143, bottom(t, 0.32), t * halfLength)
    fin.rotation.set(0, -Math.PI / 2 + 0.07 * side, 0.11 * side)
    if (side) fin.scale.setScalar(0.78)
    group.add(fin)
  }
  return group
}
