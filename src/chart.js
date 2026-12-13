import { kahalewai, distance, hmh, inside, launch, outside, roadEnd, rock, shore } from './bay.js'
import { PI, breaker, crest, nextWave, hugeSet } from './surf.js'

function diamond(ctx, x, y, color, size) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(PI / 4)
  ctx.fillStyle = color
  ctx.strokeStyle = 'white'
  ctx.lineWidth = size * 0.35
  ctx.fillRect(-size, -size, size * 2, size * 2)
  ctx.strokeRect(-size, -size, size * 2, size * 2)
  ctx.restore()
}

function arrow(ctx, x, y, angle, size) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(size, size)
  ctx.fillStyle = 'white'
  ctx.shadowColor = '#063b44'
  ctx.shadowBlur = 8
  ctx.fill(new Path2D('M0 -26 18 18 0 11 -18 18Z'))
  ctx.restore()
}
const markers = [
  [inside, '#ff752c'],
  [hmh, '#ffcd56'],
  [outside, '#62efff'],
]
function land(ctx, left, right, end) {
  for (const [off, color] of [
    [-38, '#188ea7'],
    [-24, '#1da5ad'],
    [-9, '#52d3c7'],
    [-2, '#b3f6db'],
    [0, '#ffdb93'],
    [7, '#70a854'],
    [16, '#307553'],
  ]) {
    ctx.beginPath()
    ctx.moveTo(left, end)
    for (let x = left; x <= right; x++) ctx.lineTo(x, shore(x) + off)
    ctx.lineTo(right, end)
    ctx.fillStyle = color
    ctx.fill()
  }
  ctx.beginPath()
  ctx.moveTo(kahalewai.x, kahalewai.z)
  ctx.lineTo(roadEnd.x, roadEnd.z)
  ctx.lineTo(42, 225)
  ctx.lineWidth = 5
  ctx.strokeStyle = '#ffedb5'
  ctx.stroke()
  ctx.beginPath()
  ctx.ellipse(rock.x, rock.z, 3.8, 2.7, 0.3, 0, 2 * PI)
  ctx.lineWidth = 1.5
  ctx.strokeStyle = 'white'
  ctx.fillStyle = '#594336'
  ctx.fill()
  ctx.stroke()
}

export function map(ctx, p, surfers = []) {
  ctx.fillStyle = '#147997'
  ctx.fillRect(0, 0, 360, 360)
  ctx.save()
  const scale = 1.68
  ctx.translate(180 - scale * p.x, 180 - scale * p.z)
  ctx.scale(scale, scale)
  land(ctx, Math.floor(p.x) - 112, Math.floor(p.x) + 112, 220)
  const next = nextWave(p.x, p.z, p.t)
  for (let i = next - 3; i <= next + 3; i++) {
    const giant = hugeSet(i, p.bigDay) && distance(p, outside) < 100
    ctx.strokeStyle = giant ? '#fff5a8' : i === next ? '#e4fffae8' : '#c4fff978'
    ctx.lineWidth = giant ? 3 : i === next ? 1.6 : 1
    ctx.beginPath()
    let wet = false
    for (let x = p.x - 112; x <= p.x + 112; x += 2) {
      const z = crest(x, p.t, i)
      if (z < shore(x) - 4) {
        if (wet) ctx.lineTo(x, z)
        else ctx.moveTo(x, z)
        wet = true
      } else wet = false
    }
    ctx.stroke()
    if (distance(p, outside) > 200) continue
    ctx.beginPath()
    let active = false
    for (let x = outside.x - 26; x <= outside.x + 56; x++) {
      const { z, reach, curl } = breaker(x, p.t, i, p.bigDay)
      if (curl > 0.48) {
        if (active) ctx.lineTo(x, z + reach)
        else ctx.moveTo(x, z + reach)
        active = true
      } else active = false
    }
    ctx.strokeStyle = '#ff7140'
    ctx.lineWidth = 2.7
    ctx.stroke()
  }
  for (const [spot, color] of markers) {
    const d = distance(p, spot)
    if (d > 95 && (spot === inside || (spot === outside && distance(p, hmh) > 150 && d > 175))) continue
    const f = Math.min(1, 93 / d)
    diamond(ctx, p.x + (spot.x - p.x) * f, p.z + (spot.z - p.z) * f, color, 5.5)
  }
  for (const a of surfers) {
    if (distance(p, a) > 102) continue
    ctx.beginPath()
    ctx.arc(a.x, a.z, a.mode === 'ride' ? 3.2 : 2.25, 0, PI * 2)
    ctx.fillStyle = a.mode === 'ride' ? '#ff733a' : '#f3ffff'
    ctx.strokeStyle = '#08455c'
    ctx.lineWidth = 0.9
    ctx.fill()
    ctx.stroke()
  }
  ctx.restore()
  arrow(ctx, 180, 180, p.yaw, 1)
}

// Fixed north-up overview. Keep both axes at one map unit per metre.
export function overview(canvas, p) {
  const ctx = canvas.getContext('2d')
  ctx.save()
  ctx.scale(2, 2)
  ctx.fillStyle = '#147997'
  ctx.fillRect(0, 0, 740, 570)
  ctx.translate(610, 438)
  ctx.save()
  ctx.rotate(-PI / 2)
  land(ctx, -150, 460, 190)
  ctx.restore()
  for (const [spot, color] of markers) diamond(ctx, spot.z, -spot.x, color, 8)
  const label = (pt, title, detail, dx, dy) => {
    const x = pt.z + dx,
      y = -pt.x + dy
    ctx.save()
    ctx.textAlign = dx < 0 ? 'right' : 'left'
    ctx.shadowColor = '#032533'
    ctx.shadowBlur = 5
    ctx.fillStyle = '#fff'
    ctx.font = '800 24px "DM Sans"'
    ctx.fillText(title, x, y)
    ctx.fillStyle = '#dcfffa'
    ctx.font = '600 20px "DM Sans"'
    ctx.fillText(detail, x, y + 25)
    ctx.restore()
  }
  const metres = (spot) => Math.round(distance(p.beach, spot)) + ' m · '
  label(outside, 'Outer reef', metres(outside) + (p.bigDay ? '15 ft' : '6–7 ft'), 20, -3)
  label(hmh, 'HMH', metres(hmh) + (p.bigDay ? '10 ft' : '5–6 ft'), -18, 6)
  ctx.beginPath()
  ctx.ellipse(rock.z, -rock.x, 7, 5, 0.3, 0, 2 * PI)
  ctx.strokeStyle = '#e3fffd'
  ctx.lineWidth = 2
  ctx.fillStyle = '#594336'
  ctx.fill()
  ctx.stroke()
  label(rock, 'Exposed rock', metres(rock) + '1–2 ft', -18, -7)
  for (const beach of [launch, kahalewai]) {
    ctx.beginPath()
    ctx.arc(beach.z, -beach.x, 7, 0, 2 * PI)
    ctx.fillStyle = beach === p.beach ? '#ff7339' : '#073646'
    ctx.strokeStyle = 'white'
    ctx.fill()
    ctx.stroke()
  }
  label(launch, 'Point beach', p.beach === launch ? 'Launch' : '', 23, -10)
  label(kahalewai, 'Kahalewai Pl', p.beach === kahalewai ? 'Launch' : '', -15, 47)
  ctx.fillStyle = 'white'
  ctx.strokeStyle = 'white'
  ctx.font = '800 20px "DM Sans"'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.moveTo(-575, 81)
  ctx.lineTo(-575, 96)
  ctx.lineTo(-422.6, 96)
  ctx.lineTo(-422.6, 81)
  ctx.stroke()
  ctx.fillText('500 ft', -526, 80)
  ctx.fillText('N', 82, -370)
  arrow(ctx, 90, -407, 0, 0.65)
  arrow(ctx, p.z, -p.x, p.yaw - PI / 2, 0.83)
  ctx.restore()
}
