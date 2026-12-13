import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

await mkdir('test-results', { recursive: true })
const server = await createServer({ server: { host: '127.0.0.1', port: 5187 } })
await server.listen()
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const errors = []
  async function load(options) {
    const page = await browser.newPage(options)
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    page.on('pageerror', (m) => errors.push(m.message))
    await page.goto(server.resolvedUrls.local[0])
    await page.waitForSelector('#hint:not(:empty)')
    await page.evaluate(() => document.fonts.ready)
    return page
  }
  const snap = async (page, name) =>
    page.screenshot({ path: 'test-results/' + name + '.jpg', quality: 92 })
  const checkGauge = async (page) => {
    const rail = page.locator('#balance .rail')
    await rail.waitFor()
    const box = await rail.boundingBox()
    const { width, height } = page.viewportSize()
    assert.ok(box.height > 3 * box.width)
    assert.ok(box.x > width / 2 && box.x + box.width < width)
    assert.ok(box.y > 0 && box.y + box.height < height)
    assert.ok(Math.abs(box.y + box.height / 2 - height / 2) < height * 0.25)
  }
  const musicPlaying = (page) =>
    page.waitForFunction(
      () => {
        const track = document.querySelector('#background')
        return track.loop && !track.paused && track.currentTime > 0
      },
      null,
      { timeout: 8000 },
    )
  const phone = await load({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  await snap(phone, 'mobile')
  assert.ok(await phone.locator('#background').evaluate((track) => track.paused))
  await phone.locator('[data-key="up"]').tap()
  await musicPlaying(phone)
  await phone.locator('#help').tap()
  assert.ok(await phone.locator('#menu').isVisible())
  assert.equal(await phone.inputValue('#crowd'), 'normal')
  await phone.selectOption('#crowd', 'packed')
  await phone.uncheck('#voices')
  await phone.uncheck('#swearing')
  assert.ok(await phone.locator('#background').evaluate((track) => track.paused))
  await phone.locator('#continue').tap()
  await musicPlaying(phone)
  assert.equal(await phone.getAttribute('#sound', 'aria-pressed'), 'true')
  await phone.locator('#sound').tap()
  assert.equal(await phone.getAttribute('#sound', 'aria-pressed'), 'false')
  await phone.locator('#sound').tap()
  await phone.locator('#music').tap()
  await phone.locator('[data-key="up"]').tap()
  assert.ok(await phone.locator('#background').evaluate((track) => track.paused))
  assert.equal(await phone.getAttribute('#sound', 'aria-pressed'), 'true')
  await phone.locator('#pause').tap()
  await phone.locator('#rock').tap()
  await phone.locator('[data-key=frontRight]').waitFor()
  await checkGauge(phone)
  await snap(phone, 'mobile-paddling')
  await phone.locator('#pause').tap()
  await phone.uncheck('#gauges')
  await phone.locator('#continue').tap()
  await phone.locator('#balance').waitFor({ state: 'hidden' })
  assert.ok(await phone.locator('[data-key=frontRight]').isVisible())
  await snap(phone, 'mobile-ring')
  await phone.reload()
  await phone.locator('#pause').tap()
  assert.equal(await phone.isChecked('#gauges'), false)
  await phone.close()
  const page = await load({ viewport: { width: 1280, height: 800 } })
  const hint = async (label) => {
    await page.waitForFunction(
      (text) => document.getElementById('hint').textContent.includes(text),
      label,
      { timeout: 115000 },
    )
    console.log(await page.locator('#hint').textContent())
  }
  await snap(page, 'beach')
  // Exercise the populated reef before the timed solo ride. A randomly
  // timed collision should not invalidate the course and wave checks.
  await page.click('#pause')
  await page.click('#hmh')
  await hint('HMH')
  await checkGauge(page)
  await page.keyboard.press('b')
  await page.locator('#balance').waitFor({ state: 'hidden' })
  assert.equal(await page.isChecked('#gauges'), false)
  await page.keyboard.press('b')
  await checkGauge(page)
  await page.waitForTimeout(1700)
  await snap(page, 'lineup')
  await page.click('#pause')
  await page.selectOption('#crowd', 'solo')
  await page.click('#reset')
  await hint('walk to the water')
  await page.keyboard.down('w')
  await musicPlaying(page)
  await hint('Alternate pulls')
  await page.keyboard.up('w')
  // Hold through the submerged pull, then release and change sides.
  const strokesUntil = async (label, maxStrokes) => {
    for (let i = 0; i < maxStrokes; i++) {
      const side = i % 2 ? 'e' : 'q'
      await page.keyboard.down(side)
      await page.waitForFunction(
        (text) => {
          const hint = document.querySelector('#hint').textContent
          return (
            hint.includes(text) ||
            hint.includes('Wipeout') ||
            document.querySelector('#pull strong').textContent === 'Release'
          )
        },
        label,
        { timeout: 5000 },
      )
      await page.keyboard.up(side)
      const current = await page.locator('#hint').textContent()
      assert.doesNotMatch(current, /Wipeout/)
      if (current.includes(label)) return
      await page.waitForFunction(
        () =>
          document.querySelector('#pull strong').textContent !== 'Release' ||
          document.querySelector('#pull').hidden,
        null,
        { timeout: 5000 },
      )
      if ((await page.locator('#hint').textContent()).includes(label)) return
    }
    assert.fail(await page.locator('#hint').textContent())
  }
  // Keep alternating strokes while responding to the outgoing swell cues.
  const crossing = await page.evaluateHandle(() => {
    const hint = document.querySelector('#hint')
    let held = null
    let cleared = 0
    const observer = new MutationObserver(() => {
      const text = hint.textContent
      const next = text.includes('Shift back to clear') ? 'KeyS'
        : text.includes('Center your stance') ? 'KeyW' : null
      if (held === next) return
      if (held) window.dispatchEvent(new KeyboardEvent('keyup', { code: held }))
      if (next) window.dispatchEvent(new KeyboardEvent('keydown', { code: next }))
      if (next === 'KeyW') cleared++
      held = next
    })
    observer.observe(hint, { childList: true })
    return () => {
      observer.disconnect()
      return cleared
    }
  })
  await strokesUntil('Turn toward shore', 70)
  assert.ok(await crossing.evaluate((finish) => finish()) > 0)
  await snap(page, 'paddling')
  await page.keyboard.press('Space')
  await hint('Deep pulls')
  await strokesUntil('Carve', 10)
  await page.keyboard.down('d')
  await page.waitForTimeout(460)
  await page.keyboard.up('d')
  await page.waitForTimeout(350)
  await snap(page, 'surf')
  await page.keyboard.press('Escape')
  await page.locator('#menu').waitFor()
  await page.locator('#road').click()
  await hint('walk to the water')
  await page.keyboard.press('Escape')
  await page.locator('#reset').click()
  await hint('walk to the water')
  await page.keyboard.press('Escape')
  assert.equal(await page.inputValue('#day'), 'big')
  await snap(page, 'chart')
  await page.click('#rock')
  await hint('Exposed rock')
  await snap(page, 'rock')
  await page.keyboard.down('s')
  await hint('Shift toward the nose')
  await snap(page, 'tail-heavy')
  await hint('Lost balance')
  await page.keyboard.up('s')
  await hint('Pull leash')
  await page.keyboard.down('w')
  await hint('Climbing back')
  await page.keyboard.up('w')
  await hint('Exposed rock')
  await page.keyboard.press('Escape')
  await page.click('#hmh')
  await hint('HMH')
  await snap(page, 'hmh')
  await page.keyboard.press('Space')
  await hint('Deep pulls')
  await strokesUntil('Carve', 10)
  await page.waitForTimeout(1400)
  await snap(page, 'inside-ride')
  // Shift latches once per press, even if the keyboard repeats.
  await page.keyboard.down('ShiftLeft')
  await page.keyboard.down('ShiftLeft')
  await page.keyboard.up('ShiftLeft')
  await hint('Auto view')
  assert.equal(await page.getAttribute('#barrel', 'aria-pressed'), 'true')
  await page.keyboard.press('ShiftRight')
  await hint('Barrel view')
  assert.equal(await page.getAttribute('#barrel', 'aria-pressed'), 'false')
  await page.keyboard.press('Escape')
  await page.locator('#outer').click()
  await hint('Outer reef')
  await page.keyboard.press('Space')
  await hint('15 ft set')
  await hint('Deep pulls')
  await strokesUntil('Carve', 10)
  await hint('shoulder')
  await page.keyboard.press('Shift')
  await page.waitForTimeout(500)
  await snap(page, 'barrel')
  await hint('Wipeout')
  assert.equal(await page.getAttribute('#barrel', 'aria-pressed'), 'false')
  await snap(page, 'impact')
  await hint('Pull leash')
  await snap(page, 'leash')
  await page.keyboard.down('s')
  await hint('Pulling leash')
  await snap(page, 'retrieving')
  await hint('Climbing back')
  await page.keyboard.up('s')
  await hint('Outer reef')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server.close()
}
