import { seaDistance } from './bay.js'
import {
  angle,
  breakingWaveAt,
  clamp,
  cos,
  eta,
  mix,
  outerEnergy,
  PI,
  pointEnergy,
  sand,
  sin,
  smooth,
  surface,
} from './surf.js'

export function createFollowCamera(p) {
  let bearing = p.yaw + (p.wet ? 0 : 0.275)
  let eyeY = p.wet ? surface(p.x, p.z, p.t, p.bigDay) + 3.08 : 2.61
  let rideBlend = 0
  let barrelBlend = 0
  let sideView = 0
  let pan = 0
  return (camera, p, deck, wave, dt, orbit = 0, pitch = 0, alternate = false) => {
    const depth = seaDistance(p.x, p.z)
    const boarding = (1 - smooth(0.16, 1, p.wet)) * smooth(-3.2, 0.5, depth)
    const intro = 0.275 * smooth(0.3, 6, -depth) * (1 - p.wet) + 0.62 * boarding
    const riding = p.mode === 'ride'
    const look = !riding && alternate
    const barrel = riding && alternate
    barrelBlend = mix(barrelBlend, Number(barrel), 1 - Math.exp(-9 * dt))
    const follow = 1 - Math.exp(-dt * 5)
    const offshore = Math.max(outerEnergy(p.x, p.z), p.bigDay ? pointEnergy(p.x, p.z) * 0.84 : 0)
    // Move around the shoulder before the approaching crest obscures the takeoff.
    const sec = eta(p)
    const incoming = (1 - smooth(0.9, 2.7, Math.min(sec, 10 - sec))) * smooth(0.3, 0.9, -cos(p.yaw))
    const recoveryAge = p.recovery?.clock ?? 0
    const floating = smooth(0.42, 1, recoveryAge) * (1 - smooth(1.02, 1.68, recoveryAge))
    const climbing = p.recovery ? 1 - smooth(1.48, 2.77, recoveryAge) : 0
    const settingUp = wave.approaching && wave.active ? smooth(1.5, 3, p.v) : 0
    const shoulder = Math.max(offshore * Math.max(incoming, climbing), settingUp * incoming)
    rideBlend = mix(rideBlend, Number(riding), follow)
    sideView = mix(sideView, riding ? 0.8 : shoulder, follow)
    // Look back along the hollow from the open shoulder as the lip throws.
    const section = riding || p.mode === 'fall' ? breakingWaveAt(p.x, p.z, p.t, p.bigDay) : null
    const tube =
      smooth(0.08, 0.84, section?.curl ?? 0) *
      (p.mode === 'fall' ? 1 - smooth(0, 0.45, p.t - p.down) : 1)
    const chase = p.yaw + intro
    const shoulderView = 1.415 + tube * 0.33
    // Follow the rider independently of the spinning board until he kneels.
    let view = p.recovery
      ? angle(p.recovery.yaw + offshore * angle(shoulderView - p.recovery.yaw)) * climbing
      : chase + shoulder * angle(shoulderView - chase)
    const portrait = clamp((0.94 - camera.aspect) * 2)
    let lead = 0
    if (barrel) {
      // The open end is toward -X. Stay there through turns and look
      // along the hollow from just above the water.
      view = 1.48 + 0.14 * tube
      lead = 0.055 * (1 - portrait)
    } else if (riding) {
      // The wave travels toward +Z. Stay shoreward and arc across the front
      // of the board on a cutback. Ignore small changes in the takeoff angle.
      const across = sin(p.yaw)
      const line = Math.sign(across) * smooth(0.04, 0.81, Math.abs(across))
      // The lip peels toward -X. When riding that way, narrow the orbit
      // before the trailing edge of the curtain crosses the camera.
      const cover = section && line < 0 ? smooth(-1.4, 0.6, section.reach - section.d) : 0
      const straight = 0.28 * (1 - smooth(0.04, 0.31, Math.abs(across)))
      const front = straight + (0.91 - 0.53 * cover) * line
      // A closing curtain hides the surfer from shore. Look through its opening.
      const hollow = smooth(0.63, 0.98, section?.curl ?? 0)
      view = mix(front, shoulderView, hollow)
      // Pan down the line independently of the orbit to leave room ahead.
      // Leave space for the balance gauge on narrow screens.
      lead = mix(line * 0.18, line * 0.05 + 0.03, portrait) * (1 - hollow)
    }
    const manual = look || Math.abs(orbit) > 0.01
    pan = mix(pan, manual ? 0 : lead, follow)
    // A deliberate camera switch must finish before the lip lands.
    const switching = riding && (barrel || barrelBlend > 0.01)
    const delta =
      angle(view + orbit + (look ? PI : 0) - bearing) *
      (switching ? 1 - Math.exp(-10 * dt) : follow)
    const limit = (switching ? 6.5 : 2.6) * dt
    bearing += (riding || rideBlend > 0.003) && !manual ? clamp(delta, -limit, limit) : delta
    const heading = bearing + pan
    const radius =
      mix(5.34, 6.12, p.wet) +
      portrait * (1.25 + 1.15 * rideBlend) +
      portrait * floating * 3.2 +
      sideView * 1.25 +
      tube * 0.85 -
      barrelBlend * (1.45 + 0.32 * tube) -
      0.82 * boarding -
      1.15 * climbing * smooth(0.55, 1.35, recoveryAge)
    const focusX = floating ? mix(p.x, p.recovery.swimmer.x, 0.48 * floating) : p.x
    const focusZ = floating ? mix(p.z, p.recovery.swimmer.z, 0.48 * floating) : p.z
    const cx = focusX - sin(bearing) * radius,
      cz = focusZ + cos(bearing) * radius
    const targetHeight = mix(sand(p.x, p.z), deck - 0.102, p.wet)
    const targetEye =
      targetHeight + 2.17 + 0.91 * p.wet - sideView * 1.22 + 0.67 * floating - 0.8 * barrelBlend
    eyeY = mix(eyeY, targetEye, 1 - Math.exp(-dt * 4))
    let lift = Math.max(
      0,
      1.6 - 0.8 * barrelBlend + surface(cx, cz, p.t, p.bigDay) - eyeY - pitch * radius,
    )
    // Keep the crest between the chase camera and the deck out of the sightline.
    const sightline = p.recovery
      ? smooth(0.42, 0.92, p.t - p.down)
      : Number(p.mode === 'paddle' || riding)
    if (sightline && (offshore > 0.01 || riding)) {
      for (let i = 2; i < 10; i++) {
        const f = i / 10
        const water = surface(mix(p.x, cx, f), mix(p.z, cz, f), p.t, p.bigDay)
        const sight = mix(deck + 0.28, eyeY + pitch * radius, f)
        lift = Math.max(lift, (sightline * (water + 0.1 - sight)) / f)
      }
    }
    camera.position.set(cx, eyeY + pitch * radius + lift, cz)
    camera.rotation.set(
      -0.128 -
        0.117 * p.wet -
        0.139 * boarding -
        0.092 * climbing * sightline -
        (0.24 - portrait * 0.14) * floating -
        pitch -
        0.031 * portrait +
        0.13 * sideView +
        (0.055 - 0.04 * tube) * barrelBlend +
        0.06 * tube -
        Math.atan2(lift + 0.86 * sightline * (eyeY - targetEye), radius) *
          Math.max(offshore, rideBlend),
      -heading,
      -p.lean * p.wet * 0.046,
      'YXZ',
    )
    return heading
  }
}
