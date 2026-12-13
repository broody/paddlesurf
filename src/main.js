import './style.css'
import * as T from 'three'
import { kahalewai, hmh, outside, inside, rock, seaDistance, distance } from './bay.js'
import { map, overview } from './chart.js'
import { land } from './land.js'
import { ocean } from './ocean.js'
import { wakeMap } from './wakes.js'
import { waterAudio } from './water-audio.js'
import { spray } from './spray.js'
import { strokeCue, fullPull, rhythmBonus } from './paddle.js'
import { rider } from './rider.js'
import { createLineup, updateLineup } from './lineup.js'
import { surferView } from './surfers.js'
import {
  boardPose,
  balanceGuide,
  takeoff,
  takeoffClearance,
  incomingSwell,
  start,
  outerEnergy,
  pointEnergy,
  hugeSet,
  breakingWaveAt,
  update,
  pivot,
  sand,
  surface,
  eta,
  nextWave,
  clamp,
  sin,
  cos,
  angle,
  mix,
  PI,
  smooth,
} from './surf.js'

const $ = (s) => document.querySelector(s)
const scene = new T.Scene()
scene.fog = new T.FogExp2(0xc0e6f4, 0.00133)
const camera = new T.PerspectiveCamera(48, 1, 0.08, 2400)
const renderer = new T.WebGLRenderer({
  canvas: $('#game'),
  antialias: true,
  powerPreference: 'high-performance',
})
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFSoftShadowMap
function resize() {
  camera.aspect = innerWidth / innerHeight
  camera.fov = camera.aspect < 1 ? 58 : 48
  camera.updateProjectionMatrix()
  renderer.setPixelRatio(
    Math.min(1.6, devicePixelRatio, Math.sqrt(2350000 / (innerWidth * innerHeight))),
  )
  renderer.setSize(innerWidth, innerHeight)
}
resize()
window.addEventListener('resize', resize)
const sun = new T.DirectionalLight(0xffecce, 2.38)
sun.castShadow = true
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 90 })
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.018
sun.shadow.bias = -0.00015
scene.add(sun, sun.target, new T.HemisphereLight(0xfffaff, 0xffd5a5, 1.66))
const wakes = wakeMap()
const sea = ocean(scene, wakes)
const wind = land(scene)
const player = rider(scene)
const drawSurfers = surferView(scene)
let lineup = createLineup()
const splash = spray(scene)
let p = start(),
  k = {},
  heading = 0.275,
  orbit = 0,
  pitch = 0,
  drag = null,
  eyeY = 2.61
const menu = $('#menu')
const coarse = matchMedia('(pointer:coarse)')
const gauges = $('#gauges')
const gaugeKey = 'puaena.riderGauges'
try {
  gauges.checked = localStorage.getItem(gaugeKey) !== 'off'
} catch {
  // Keep the default when browser storage is disabled.
}
gauges.onchange = () => {
  try {
    localStorage.setItem(gaugeKey, gauges.checked ? 'on' : 'off')
  } catch {
    // The checkbox still controls the current session.
  }
}
// Start on a gameplay gesture and preserve the player's choice across
// restarts. The surf's AudioContext can be suspended independently.
const music = $('#background')
music.volume = 0.24
const musicButton = $('#music')
let musicOn = false
let firstMove = true
let effectsOn = true,
  audio,
  mixWater
function setMusic(on) {
  musicOn = on
  musicButton.setAttribute('aria-pressed', String(on))
  if (!on || menu.open || document.hidden) {
    music.pause()
    return
  }
  music.play().catch((error) => {
    // Pausing during buffering aborts the pending play request.
    if (error.name !== 'AbortError') setMusic(false)
  })
}
function syncWater() {
  if (!effectsOn || document.hidden || menu.open) {
    stopTalking()
    audio?.suspend()
    return
  }
  if (!audio) {
    audio = new AudioContext()
    mixWater = waterAudio(audio)
  }
  if (audio.state !== 'running') audio.resume()
}
let speaking = null
function stopTalking() {
  if (speaking) window.speechSynthesis?.cancel()
  speaking = null
}
// Only use installed local voices. The projected subtitles also work offline
// on browsers without speech synthesis or an installed English voice.
function calls() {
  const synth = window.speechSynthesis
  if (!synth || !effectsOn || !$('#voices').checked || firstMove || menu.open) return
  for (const a of lineup.surfers) {
    if (!a.chat || a.chat.spoken || p.t - a.chat.at > 0.45) continue
    a.chat.spoken = true
    const voices = synth.getVoices().filter((v) => v.localService && /^en[-_]/.test(v.lang))
    if (!voices.length || synth.speaking) continue
    const utterance = new SpeechSynthesisUtterance(
      ($('#swearing').checked && a.chat.spicy) || a.chat.text,
    )
    utterance.voice = voices[a.look % voices.length]
    utterance.volume = 0.85 - 0.034 * Math.min(20, distance(a, p))
    utterance.pitch = 0.86 + (a.look % 6) * 0.055
    utterance.rate = a.chat.kind === 'angry' ? 1.18 : 1.04
    utterance.onend = utterance.onerror = () => {
      if (speaking === utterance) speaking = null
    }
    speaking = utterance
    synth.speak(utterance)
  }
}
function startAudio() {
  if (firstMove) {
    firstMove = false
    setMusic(true)
  }
  if (!audio || audio.state !== 'running') syncWater()
}
musicButton.onclick = () => {
  firstMove = false
  setMusic(!musicOn)
}
$('#sound').onclick = () => {
  effectsOn = !effectsOn
  $('#sound').classList.toggle('audible', effectsOn)
  $('#sound').setAttribute('aria-pressed', String(effectsOn))
  syncWater()
}
menu.addEventListener('close', () => {
  setMusic(musicOn)
  if (audio) syncWater()
})
function pause() {
  if (menu.open) {
    menu.close()
    return
  }
  k = {}
  drag = null
  orbit = 0
  pitch = 0
  $('#record').textContent =
    p.count + ' waves   ·   Best ride ' + Math.round(Math.max(p.ride, p.best)) + ' m'
  audio?.suspend()
  stopTalking()
  music.pause()
  overview($('#chart'), p)
  menu.showModal()
}
$('#pause').onclick = $('#help').onclick = $('#continue').onclick = pause
function restart(spot) {
  p = start(p.bigDay, spot)
  lineup = createLineup($('#crowd').value)
  heading = p.yaw + (p.wet ? 0 : 0.275)
  eyeY = p.wet ? surface(p.x, p.z, p.t, p.bigDay) + 3.08 : 2.61
  menu.close()
}
$('#reset').onclick = () => restart()
$('#road').onclick = () => restart(kahalewai)
$('#outer').onclick = () => restart(outside)
$('#hmh').onclick = () => restart(hmh)
$('#rock').onclick = () => restart({ x: rock.x - 6, z: rock.z + 12 })
$('#crowd').onchange = (e) => {
  lineup = createLineup(e.target.value)
}
$('#day').onchange = (e) => {
  p.bigDay = e.target.value === 'big'
  overview($('#chart'), p)
}
const keys = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  KeyQ: 'frontLeft',
  KeyE: 'frontRight',
  ArrowRight: 'right',
  ShiftLeft: 'look',
  ShiftRight: 'look',
}
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' || e.code === 'KeyC') {
    e.preventDefault()
    if (!e.repeat) pause()
  }
  if (menu.open) return
  if (e.code === 'KeyB' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) gauges.click()
  if (keys[e.code] || e.code === 'Space') startAudio()
  if (e.code === 'Space') {
    e.preventDefault()
    if (!e.repeat) pivot(p)
  }
  if (keys[e.code]) k[keys[e.code]] = true
  // Keep taps shorter than a render frame until the next physics step.
  if (
    !e.repeat &&
    p.mode === 'paddle' &&
    ['left', 'right', 'frontLeft', 'frontRight'].includes(keys[e.code])
  ) {
    k.strokeTap = keys[e.code]
  }
})
window.addEventListener('keyup', (e) => {
  k[keys[e.code]] = false
})
window.addEventListener('blur', () => {
  k = {}
  drag = null
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !menu.open && p.mode !== 'walk') pause()
  setMusic(musicOn)
  if (audio) syncWater()
})
$('#turn').onclick = () => {
  startAudio()
  pivot(p)
}
for (let b of document.querySelectorAll('[data-key]')) {
  // Touch input grants media playback on release.
  b.onpointerup = startAudio
  b.onpointerdown = (e) => {
    if (e.pointerType === 'mouse') startAudio()
    else if (!audio || audio.state !== 'running') syncWater()
    b.setPointerCapture(e.pointerId)
    k[b.dataset.key] = true
    if (p.mode === 'paddle' && ['left', 'right', 'frontLeft', 'frontRight'].includes(b.dataset.key))
      k.strokeTap = b.dataset.key
  }
  b.onlostpointercapture = () => (k[b.dataset.key] = false)
}
$('#game').onpointerdown = (e) => {
  drag = [e.clientX, e.clientY]
  e.target.setPointerCapture(e.pointerId)
}
$('#game').onpointermove = (e) => {
  if (!drag) return
  orbit = (drag[0] - e.clientX) * 0.006
  pitch = clamp((e.clientY - drag[1]) * 0.004, -0.22, 0.55)
}
$('#game').onlostpointercapture = () => {
  drag = null
}
const ctx = $('#map canvas').getContext('2d')
const ribbon = $('#ribbon')
for (let i = -54; i <= 54; i++) {
  const tick = document.createElement('span')
  tick.style.left = i * 13 + 'px'
  if (i % 9 === 0) tick.textContent = ['W', 'NW', 'N', 'NE', 'E', 'SE', 'S', 'SW'][(i / 9 + 8) % 8]
  ribbon.appendChild(tick)
}
let lastHint, lastRead
const anchor = new T.Vector3()
function hud(wave, swell, guide, deckHeight) {
  map(ctx, p, lineup.surfers)
  ribbon.style.transform = 'translateX(' + (-angle(heading) * 468) / PI + 'px)'
  const walk = p.mode === 'walk',
    ride = p.mode === 'ride',
    dist = seaDistance(p.x, p.z)
  const sec = eta(p)
  const away = cos(p.yaw) > 0.2
  const lineupDistance = Math.round(distance(p, inside))
  const key = (x) => '<kbd>' + x + '</kbd>'
  const section = breakingWaveAt(p.x, p.z, p.t, p.bigDay)
  const { weight, limit, target, width, phase, danger, onTarget } = guide
  const pulls = key('Q') + key('E')
  const balance = $('#balance')
  balance.hidden = !gauges.checked || p.wet < 1 || !!p.recovery
  if (!balance.hidden) {
    // Project the mid-body height over the hull so individual steps and
    // paddle strokes do not shake the gauge. Leave room for a broadside board.
    anchor.set(p.x, deckHeight + 0.9, p.z).project(camera)
    const broadside = Math.abs(sin(heading - p.yaw))
    const offset = innerHeight * (0.17 + 0.1 * broadside)
    const x = ((1 + anchor.x) * innerWidth) / 2 + offset
    const y = ((1 - anchor.y) * innerHeight) / 2
    balance.style.setProperty('--x', Math.round(x) + 'px')
    balance.style.setProperty('--y', Math.round(y) + 'px')
    balance.style.setProperty('--weight', 50 + clamp(weight, -1.2, 1.2) * 37 + '%')
    balance.style.setProperty('--safe', 37 * limit + '%')
    balance.style.setProperty('--target', 50 + 37 * target + '%')
    balance.style.setProperty('--band', 74 * width + '%')
    balance.classList.toggle('danger', danger)
    balance.classList.toggle('on-target', onTarget)
    const phaseLabel = $('#phase')
    const cue = onTarget ? phase : weight > target ? '↓ ' + phase : '↑ ' + phase
    if (phaseLabel.textContent !== cue) phaseLabel.textContent = cue
    const a = p.paddle
    const pull = $('#pull')
    pull.hidden = ride
    const rhythm = $('#rhythm')
    rhythm.hidden = ride || !!p.pivot
    if (!rhythm.hidden) {
      const bonus = Math.round(rhythmBonus(a) * 100)
      const left = a.beatSide > 0
      const side = coarse.matches ? (left ? 'L' : 'R') : left ? 'Q' : 'E'
      const next = a.rhythm ? 'Next ' + side : ''
      const drive = bonus ? '+' + bonus + '%' : ''
      if (rhythm.lastElementChild.textContent !== next) rhythm.lastElementChild.textContent = next
      const label = rhythm.querySelector('b')
      if (label.textContent !== drive) label.textContent = drive
      rhythm.querySelectorAll('i').forEach((pip, i) => pip.classList.toggle('lit', i < a.rhythm))
    }
    if (!ride) {
      const status = strokeCue(p)
      const work = a.swap ? 0 : a.work
      pull.style.setProperty('--work', clamp(work / fullPull) * 100 + '%')
      pull.classList.toggle('full', work >= fullPull)
      if (pull.lastElementChild.textContent !== status) pull.lastElementChild.textContent = status
    }
  }
  let hint
  const retrieving = p.recovery?.phase === 'retrieve'
  if (retrieving) {
    const gap = p.recovery.gap.toFixed(1) + ' m'
    if (p.trimLocked) hint = coarse.matches ? 'Release to recover' : 'Release W / S to recover'
    else if (k.up) hint = 'Swimming to board  ·  ' + gap
    else if (k.back) hint = 'Pulling leash  ·  ' + gap
    else hint = 'Hold ' + key('W') + ' Swim or ' + key('S') + ' Pull leash  ·  ' + gap
  } else if (p.recovery?.phase === 'climb') hint = 'Climbing back on…'
  else if (p.until > p.t) hint = p.notice
  else if (walk)
    hint = away
      ? 'Hold ' + key('W') + ' to walk to the water'
      : key('A') + key('D') + ' Turn toward the ocean'
  else if (!ride && section?.curl > 0.65) hint = 'Breaking wave!'
  else if (swell && !swell.clear && !swell.braced)
    hint = key('S') + ' Shift back to clear the swell'
  else if (swell?.clear && p.trim < -0.07) hint = key('W') + ' Center your stance'
  else if (swell && !swell.clear && p.trim < -0.55) hint = key('W') + ' Ease forward a little'
  else if (swell && !swell.clear)
    hint = k.back ? 'Release ' + key('S') + ' · Glide over the swell' : 'Glide over the swell'
  else if (wave.diving) hint = key('S') + ' Nose diving · Step back'
  else if (!ride && danger)
    hint = weight > 0 ? key('S') + ' Shift toward the tail' : key('W') + ' Shift toward the nose'
  else if (ride && weight > 0.63) hint = key('S') + ' Nose diving  ·  Ease back'
  else if (ride && p.trim < -0.65) hint = 'Braking  ·  Hold back to exit'
  else if (ride && section?.curl > 0.32 && angle(p.yaw - PI) < 0.65)
    hint = key('D') + ' Carve right toward the shoulder'
  else if (ride && section?.curl > 0.32 && k.right) hint = 'Release to hold your line'
  else if (ride) hint = key('A') + key('D') + ' Carve  ·  ' + Math.round(p.ride) + ' m'
  else if (p.pivot) hint = 'Turning…'
  else if (distance(p, rock) < 21 && cos(p.yaw) > 0 && p.z > rock.z)
    hint = 'Exposed rock  ·  ' + Math.round(distance(p, rock)) + ' m'
  else if (distance(p, outside) < 18 && away)
    hint = key('Space') + ' Turn toward shore  ·  Outer reef'
  else if (distance(p, hmh) < 9 && away) hint = key('Space') + ' Turn toward shore  ·  HMH'
  else if (away && dist < 18 && !p.paddle.strokes)
    hint = pulls + ' Alternate pulls  ·  Hold, then release'
  else if (
    away &&
    (distance(p, outside) < distance(p, hmh) || (p.x > hmh.x + 10 && p.z < hmh.z + 50))
  )
    hint = pulls + ' Outer reef  ·  ' + Math.round(distance(p, outside)) + ' m'
  else if (away && p.z < -74)
    hint = pulls + ' HMH lineup  ·  ' + Math.round(distance(p, hmh)) + ' m'
  else if (lineupDistance <= 14 && p.z <= -59 && away) hint = key('Space') + ' Turn toward shore'
  else if (away) hint = pulls + ' Paddle to the lineup  ·  ' + lineupDistance + ' m'
  else if (dist < takeoffClearance) hint = key('Space') + ' Turn out to sea'
  else if (!wave.aligned && !wave.canPowerThrough)
    hint =
      wave.error > 0 ? key('D') + ' Sweep right to line up' : key('A') + ' Sweep left to line up'
  else if (p.z < outside.z - 23) hint = pulls + ' Paddle in toward the reef'
  else if (wave.late) hint = 'Wait for the next swell'
  else if (
    wave.approaching &&
    wave.lift > 0.45 &&
    wave.wall > 0.5 &&
    weight > target + width &&
    !wave.ready
  )
    hint = key('S') + ' Step back and pull'
  else if (wave.steepFace) hint = pulls + ' Deep pulls for the drop'
  else if (!wave.aligned && sec < wave.lead) hint = pulls + ' Build speed for an angled takeoff'
  else if (
    sec >= wave.lead &&
    outerEnergy(p.x, p.z) > 0.65 &&
    hugeSet(nextWave(p.x, p.z, p.t), p.bigDay)
  )
    hint = '15 ft set  ·  Paddle in ' + Math.ceil(sec - wave.lead) + ' s'
  else if (sec < 2.5 && wave.size < 1.5 && !wave.active && p.v < 1.6)
    hint = 'Wait for the next swell'
  else if (sec < wave.lead && sec > 0.26) {
    if (wave.approaching && weight < target - width && wave.lift < 0.45)
      hint = key('W') + ' Ease forward · Deep pulls'
    else if (wave.approaching && weight < target - width && wave.wall < 0.5)
      hint = key('W') + ' Shift forward · Keep pulling'
    else hint = pulls + (wave.ready ? ' Keep pulling' : ' Deep pulls to catch the wave')
  } else if (sec <= 0.26 || sec > 9.6) hint = 'Wait for the next swell'
  else hint = key('Shift') + ' Look back  ·  Paddle in ' + Math.ceil(sec - wave.lead) + ' s'
  if (coarse.matches) {
    hint = hint
      .replace('Release <kbd>S</kbd>', 'Release Tail')
      .replace(/^<kbd>S<\/kbd>/, 'Tail ·')
      .replace(/^<kbd>W<\/kbd>/, 'Nose ·')
      .replace(/<kbd>.*?<\/kbd>/g, '')
      .trim()
      .replace('Hold  to walk to the water', 'Walk to the water')
      .replace('Look back', 'Drag to look')
    const paddling = p.mode === 'paddle' && !p.recovery
    $('#turn').hidden = !paddling
    $('#touch').classList.toggle('paddling', paddling)
    for (const button of document.querySelectorAll('#touch [data-key]')) {
      const action = button.dataset.key
      if (action.startsWith('front')) button.hidden = !paddling
      if (action === 'left' || action === 'right') button.hidden = !!p.recovery
      const label = {
        up: p.recovery ? 'Swim' : walk ? 'Walk' : 'Nose',
        back: p.recovery ? 'Pull leash' : walk ? 'Back' : 'Tail',
        left: paddling ? 'Sweep L' : '‹',
        right: paddling ? 'Sweep R' : '›',
      }[action]
      if (label && label !== button.textContent) button.textContent = label
    }
  }
  $('#hint').hidden = !$('#coach').checked && !p.recovery && !ride && !danger && p.until <= p.t
  if (lastHint !== hint) {
    $('#hint').innerHTML = hint
    lastHint = hint
  }
  const forecast = p.beach === kahalewai ? '1–2 ft' : p.bigDay ? 'HMH · 10 ft' : 'HMH · 5–6 ft'
  const reading = p.recovery
    ? ''
    : walk
      ? '<svg viewBox="0 0 24 20" fill="none" stroke="white" stroke-width="2" stroke-linecap="round"><path d="M2 7q3-4 7 0t7 0q3-3 6 0M2 13q3-4 7 0t7 0q3-3 6 0"/></svg> ' +
        forecast +
        '  ·  10 s'
      : (p.v * 3.6).toFixed(1) + ' km/h'
  if (lastRead !== reading) {
    $('#reading').innerHTML = reading
    lastRead = reading
  }
}
function draw(dt) {
  const afloat = boardPose(p)
  const wave = takeoff(p)
  const swell = incomingSwell(p)
  const guide = balanceGuide(p, wave, swell)
  wakes.draw(p)
  sea(p)
  wind(p.t)
  splash(p)
  const follow = 1 - Math.exp(-dt * 5)
  if (!drag) {
    orbit *= 1 - follow
    pitch *= 1 - follow
  }
  const depth = seaDistance(p.x, p.z)
  const boarding = (1 - smooth(0.16, 1, p.wet)) * smooth(-3.2, 0.5, depth)
  const intro = 0.275 * smooth(0.3, 6, -depth) * (1 - p.wet) + 0.62 * boarding
  const carve = p.mode === 'ride' ? clamp(angle(p.yaw - PI), -1.3, 1.3) * 0.51 : 0
  const offshore = Math.max(outerEnergy(p.x, p.z), p.bigDay ? pointEnergy(p.x, p.z) * 0.84 : 0)
  // Move around the shoulder before the approaching crest obscures the takeoff.
  const sec = eta(p)
  const incoming = (1 - smooth(0.9, 2.7, Math.min(sec, 10 - sec))) * smooth(0.3, 0.9, -cos(p.yaw))
  const recoveryAge = p.recovery?.clock ?? 0
  const floating = smooth(0.42, 1, recoveryAge) * (1 - smooth(1.02, 1.68, recoveryAge))
  const climbing = p.recovery ? 1 - smooth(1.48, 2.77, recoveryAge) : 0
  const shoulder = offshore * (p.mode === 'ride' ? 1 : Math.max(incoming, climbing))
  // Look back along the hollow from the open shoulder as the lip throws.
  const section =
    p.mode === 'ride' || p.mode === 'fall' ? breakingWaveAt(p.x, p.z, p.t, p.bigDay) : null
  const tube =
    smooth(0.08, 0.84, section?.curl ?? 0) *
    (p.mode === 'fall' ? 1 - smooth(0, 0.45, p.t - p.down) : 1)
  const chase = p.yaw + intro - carve
  const shoulderView = 1.415 + tube * 0.33
  // Follow the rider independently of the spinning board until he kneels.
  const view = p.recovery
    ? angle(p.recovery.yaw + offshore * angle(shoulderView - p.recovery.yaw)) * climbing
    : chase + shoulder * angle(shoulderView - chase)
  heading += angle(view + orbit + (k.look ? PI : 0) - heading) * follow
  const portrait = clamp((0.94 - camera.aspect) * 2)
  const radius =
    mix(5.34, 6.12, p.wet) +
    portrait * 1.25 +
    portrait * floating * 3.2 +
    shoulder * 1.25 +
    tube * 0.85 -
    0.82 * boarding -
    1.15 * climbing * smooth(0.55, 1.35, recoveryAge)
  const focusX = floating ? mix(p.x, p.recovery.swimmer.x, 0.48 * floating) : p.x
  const focusZ = floating ? mix(p.z, p.recovery.swimmer.z, 0.48 * floating) : p.z
  const cx = focusX - sin(heading) * radius,
    cz = focusZ + cos(heading) * radius
  const targetHeight = mix(sand(p.x, p.z), afloat.height - 0.102, p.wet)
  const targetEye = targetHeight + 2.17 + 0.91 * p.wet - shoulder * 1.22 + 0.67 * floating
  eyeY = mix(eyeY, targetEye, 1 - Math.exp(-dt * 4))
  let lift = Math.max(0, 1.6 + surface(cx, cz, p.t, p.bigDay) - eyeY - pitch * radius)
  // Keep the crest between the chase camera and the deck out of the sightline.
  const sightline = p.recovery ? smooth(0.42, 0.92, p.t - p.down) : Number(p.mode === 'paddle')
  if (sightline && offshore > 0.01) {
    for (let i = 2; i < 10; i++) {
      const f = i / 10
      const wave = surface(mix(p.x, cx, f), mix(p.z, cz, f), p.t, p.bigDay)
      const sight = mix(afloat.height + 0.28, eyeY + pitch * radius, f)
      lift = Math.max(lift, (sightline * (wave + 0.1 - sight)) / f)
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
      0.13 * shoulder +
      0.113 * tube -
      Math.atan2(lift + 0.86 * sightline * (eyeY - targetEye), radius) * offshore,
    -heading,
    -p.lean * p.wet * 0.046,
    'YXZ',
  )
  player(p, afloat, guide, gauges.checked ? null : camera)
  sun.position.set(p.x - 21, 26, p.z - 14)
  sun.target.position.set(p.x, 0, p.z)
  drawSurfers(lineup, p, camera, $('#swearing').checked)
  calls()
  if (effectsOn && audio?.state === 'running')
    mixWater(p, audio.currentTime, lineup.surfers, heading)
  hud(wave, swell, guide, afloat.height)
  renderer.render(scene, camera)
}
let last = performance.now(),
  acc = 0
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (!menu.open) {
    acc += dt
    while (acc >= 1 / 90) {
      update(p, k.strokeTap ? { ...k, [k.strokeTap]: true } : k, 1 / 90)
      updateLineup(lineup, p, 1 / 90)
      wakes.record(p, lineup.surfers)
      k.strokeTap = null
      acc -= 1 / 90
    }
    draw(dt)
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
