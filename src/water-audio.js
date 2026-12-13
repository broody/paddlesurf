import { seaDistance } from './bay.js'
import { breakingWaveAt, clamp, eta, faceHeight, nextWave, remount, smooth } from './surf.js'

// A short impact with a low, turbulent body, then a scattering of
// higher bubbles as the blade clears the water. Generate once per session.
function splashBuffer(ctx, lift) {
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(1, Math.ceil(rate * 0.52), rate)
  const data = buffer.getChannelData(0)
  let low = 0,
    high = 0
  for (let i = 0; i < data.length; i++) {
    const t = i / rate
    const noise = Math.random() * 2 - 1
    low += 0.063 * (noise - low)
    high += 0.39 * (noise - high)
    const attack = 1 - Math.exp(-295 * t)
    data[i] = attack * (low * 1.65 * Math.exp(-18 * t) + (high - low) * 0.46 * Math.exp(-12 * t))
  }
  for (let j = 0; j < 68; j++) {
    const start = Math.floor(rate * Math.random() ** 2 * (lift ? 0.34 : 0.19))
    const frequency = (lift ? 470 : 185) * Math.pow(6, Math.random())
    const volume = (0.026 + Math.random() * 0.055) * Math.exp((-start / rate) * 5)
    for (let i = 0; i < rate * 0.08; i++) {
      const t = i / rate
      const envelope = (1 - Math.exp(-1500 * t)) * Math.exp(-t * (80 + frequency * 0.035))
      data[start + i] += volume * envelope * Math.sin(2 * Math.PI * frequency * t * (1 + 4 * t))
    }
  }
  return buffer
}

// Keep the event detector independent of the audio clock. Momentary losses
// of contact in chop must not produce multiple splashes on the same pull.
export function waterEvents() {
  let previous,
    stroke,
    handStroke,
    planted = false,
    depth = 0,
    impacted = false
  return (p, play) => {
    const a = p.paddle
    if (previous !== p) {
      previous = p
      planted = false
      stroke = null
      impacted = false
    }
    const active = p.mode === 'paddle' && !p.recovery && a.phase && !a.exit && !a.swap
    if (planted && (!active || stroke !== a.strokes)) {
      if (!p.recovery) play('lift', a.side, clamp(depth / 0.32))
      planted = false
    }
    if (active && !planted && a.contact > 0.015) {
      stroke = a.strokes
      planted = true
      depth = 0
      play('plant', a.side, a.front ? 0.9 : 1)
    }
    if (planted) depth = Math.max(depth, a.depth)
    const r = p.recovery
    const beat = r?.phase === 'retrieve' ? Math.floor(r.stroke / Math.PI) : null
    if (beat !== null && beat !== handStroke && (r.swim > 0.4 || r.pull > 0.4))
      play('plant', beat % 2 ? -1 : 1, 0.38 * r.swim + 0.2 * r.pull)
    handStroke = beat
    if (!p.recovery) impacted = false
    else if (!impacted && p.t - p.down >= remount.impact) {
      impacted = true
      play('fall', 0, 1)
    }
  }
}

export function waterAudio(ctx) {
  const master = ctx.createBiquadFilter()
  master.type = 'lowpass'
  master.frequency.value = 15000
  master.connect(ctx.destination)
  const noise = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 6.7), ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const samples = noise.getChannelData(c)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  }
  // Independent bands for the roll of a swell, breaking foam and the
  // close swish of the loaded blade. Keep the loops out of phase.
  function band(hz, offset) {
    const src = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter()
    const gain = ctx.createGain(),
      pan = ctx.createStereoPanner()
    src.buffer = noise
    src.loop = true
    filter.type = 'bandpass'
    filter.frequency.value = hz
    filter.Q.value = 0.65
    gain.gain.value = 0
    src.connect(filter).connect(gain).connect(pan).connect(master)
    src.start(0, offset)
    return (time, level, freq, response, side = 0) => {
      gain.gain.setTargetAtTime(level, time, response)
      filter.frequency.setTargetAtTime(freq, time, response)
      pan.pan.setTargetAtTime(side, time, 0.045)
    }
  }
  const swell = band(135, 0),
    foam = band(1180, 2.1),
    pull = band(480, 4.7)
  const entry = splashBuffer(ctx, false),
    drips = splashBuffer(ctx, true)
  const events = waterEvents()
  function play(kind, side, amount, time) {
    const src = ctx.createBufferSource(),
      pan = ctx.createStereoPanner(),
      gain = ctx.createGain()
    const fall = kind === 'fall',
      lift = kind === 'lift'
    src.buffer = lift ? drips : entry
    src.playbackRate.value = (fall ? 0.48 : lift ? 1.26 : 0.95) * (0.91 + 0.18 * Math.random())
    gain.gain.value = (fall ? 0.79 : lift ? 0.27 : 0.48) * amount
    pan.pan.value = 0.55 * side
    src.connect(gain).connect(pan).connect(master)
    src.start(time)
  }
  const heard = new WeakMap()
  return (p, time = ctx.currentTime, surfers = [], heading = p.yaw) => {
    const wave = nextWave(p.x, p.z, p.t - 2.6)
    const seconds = eta(p, wave)
    const size = faceHeight(p.x, p.z, wave, p.bigDay)
    const peak = Math.exp(-((seconds / 1.26) ** 2))
    const near = 1 - smooth(0, 27, seaDistance(p.x, p.z))
    const wall = breakingWaveAt(p.x, p.z, p.t, p.bigDay)
    const crash = (wall?.crash ?? 0) + 0.4 * (wall?.curl ?? 0)
    const wash = near * (0.5 + 0.5 * Math.cos(p.t * 1.257 + 0.38))
    const rush = peak * (0.36 + 0.64 * clamp(size / 4.5))
    const speed = p.wet * clamp(p.v / 8)
    // Let the whitewater surge and recede separately from the deeper rumble.
    const froth = 1 + 0.13 * Math.sin(4.3 * p.t) + 0.085 * Math.sin(7.7 * p.t + 0.38)
    const age = p.recovery ? p.t - p.down : 0
    const submerged = smooth(0.32, 0.5, age) * (1 - smooth(0.76, 1.12, age))
    master.frequency.setTargetAtTime(15000 - 14500 * submerged, time, 0.042)
    swell(time, 0.066 + 0.23 * rush + 0.14 * crash + 0.068 * wash, 126 + 57 * rush, 0.16)
    foam(
      time,
      0.016 + froth * (0.033 * wash + 0.032 * speed + 0.051 * rush + 0.061 * crash),
      950 + 920 * speed + 510 * wash + 380 * crash,
      0.105,
    )
    const a = p.paddle
    const drive = a.contact * clamp((0.64 - a.phase) * 6)
    pull(
      time,
      drive * (0.055 + 0.17 * clamp(a.depth / 0.38)),
      680 - 320 * clamp(a.depth / 0.4),
      0.032,
      a.side * 0.48,
    )
    events(p, (kind, side, amount) => play(kind, side, amount, time))
    for (const surfer of surfers) {
      const dx = surfer.x - p.x,
        dz = surfer.z - p.z
      const distance = Math.hypot(dx, dz)
      if (distance > 20) continue
      const falling = surfer.mode === 'fall' && surfer.age > 0.32 && surfer.age < 0.63
      const pulling = (surfer.mode === 'in' || surfer.mode === 'out') && surfer.dive < 0.3
      if (!falling && !pulling) continue
      const event = falling ? 'fall' + surfer.falls : Math.floor(surfer.phase / Math.PI)
      if (heard.get(surfer) === event) continue
      heard.set(surfer, event)
      const pan = (dx * Math.cos(heading) + dz * Math.sin(heading)) / Math.max(distance, 1)
      play(
        falling ? 'fall' : 'plant',
        pan * 1.65,
        (1 - distance / 20) ** 2 * (falling ? 0.77 : 0.22),
        time,
      )
    }
  }
}
