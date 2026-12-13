import { eta, incomingSwell, takeoff, update } from '../src/surf.js'

// A player holding through the pull and switching sides as the blade
// reaches the hip. The helpers only use the normal game inputs.
export function paddle(p, first = 'frontLeft') {
  if (p.mode === 'walk') return { up: true }
  if (p.mode !== 'paddle' || p.pivot || p.recovery) return {}
  const a = p.paddle
  if (a.queued) return { [a.queued]: true }
  if (a.key?.startsWith('front')) {
    const next = a.side > 0 ? 'frontLeft' : 'frontRight'
    return { [a.phase < 0.61 ? a.key : next]: true }
  }
  return { [first]: true }
}
// Respond to the same swell cue as the player, then return to center.
export function paddleOut(p, first) {
  const keys = paddle(p, first)
  const swell = incomingSwell(p)
  if (swell && !swell.clear) keys.back = p.trim > -0.35
  else if (p.mode === 'paddle' && p.trim < -0.01) keys.up = true
  return keys
}
export function approach(p, lead = takeoff(p).lead) {
  if (p.mode !== 'paddle' || p.pivot || p.recovery) return {}
  if (
    p.paddle.key?.startsWith('front') ||
    p.paddle.queued ||
    (eta(p) < lead && eta(p) > lead - 0.4)
  )
    return paddle(p)
  return {}
}

export function retrieve(p, key = 'back') {
  update(p, {}, 1 / 90)
  for (let i = 0; i < 900 && p.recovery; i++) update(p, { [key]: true }, 1 / 90)
}
