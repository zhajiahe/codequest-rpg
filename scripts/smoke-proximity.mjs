/**
 * Focused proximity-prompt smoke:
 * 1) Empty path → prompt OFF
 * 2) Approach Elder → prompt ON with Elder label
 * 3) Leave → prompt OFF
 * Screenshots: tmp-nav-empty.png, tmp-nav-near.png, tmp-nav-leave.png
 *
 * Headless Chromium throttles timers and starves the engine input loop —
 * disable throttling and hold keys (~180ms+) so presses are not dropped.
 */
import { chromium } from 'playwright'

const BASE = process.env.CQ_URL || 'http://localhost:5173/'

const watchdog = setTimeout(() => {
  console.error('FAIL: watchdog timeout (180s)')
  process.exit(2)
}, 180000)
watchdog.unref?.()

const browser = await chromium.launch({
  headless: true,
  args: [
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
  ],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
page.setDefaultTimeout(10000)
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))

async function uiState() {
  return page.evaluate(() => {
    const hint = document.querySelector('.cq-prompt-hint')
    const dialog = document.querySelector('.rpg-ui-dialog')
    return {
      visible: !!hint,
      text: hint ? (hint.textContent || '').trim() : '',
      dialogOpen: !!dialog,
    }
  })
}

async function focusCanvas() {
  await page
    .locator('canvas')
    .first()
    .click({ position: { x: 640, y: 360 }, timeout: 3000 })
    .catch(() => {})
}

async function moveHeld(dir, ms) {
  await focusCanvas()
  await page.keyboard.down(dir)
  await page.waitForTimeout(ms)
  await page.keyboard.up(dir)
  await page.waitForTimeout(200)
}

async function tapAction(key = 'Space') {
  await page.keyboard.down(key)
  await page.waitForTimeout(180)
  await page.keyboard.up(key)
  await page.waitForTimeout(350)
}

async function closeDialogs(max = 12) {
  for (let i = 0; i < max; i++) {
    const s = await uiState()
    if (!s.dialogOpen) return true
    await tapAction(i % 2 === 0 ? 'Space' : 'Enter')
  }
  return !(await uiState()).dialogOpen
}

console.log('boot')
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 })
await page.waitForSelector('.cq-choice', { timeout: 45000 })

console.log('placement')
const questions = page.locator('.cq-question')
const qCount = await questions.count()
for (let i = 0; i < qCount; i++) {
  await questions.nth(i).locator('.cq-choice').first().click()
}
await page.locator('.cq-submit').click()
await page.waitForTimeout(800)
await focusCanvas()
await closeDialogs()

console.log('empty path (short step west — no NPC)')
await moveHeld('ArrowLeft', 280)
const empty = await uiState()
await page.screenshot({ path: 'tmp-nav-empty.png' })
console.log('  empty:', JSON.stringify(empty))

console.log('approach Elder (mentor 544,320 — north along spine)')
let near = await uiState()
for (const [dir, ms] of [
  ['ArrowRight', 280], // back toward spine
  ['ArrowUp', 450],
  ['ArrowUp', 450],
  ['ArrowUp', 400],
  ['ArrowUp', 350],
  ['ArrowLeft', 150],
  ['ArrowRight', 200],
  ['ArrowUp', 250],
]) {
  await moveHeld(dir, ms)
  near = await uiState()
  console.log('  near:', JSON.stringify(near.text))
  if (near.visible && /Elder/i.test(near.text)) break
}
await page.screenshot({ path: 'tmp-nav-near.png' })

console.log('leave')
await moveHeld('ArrowDown', 900)
await moveHeld('ArrowDown', 400)
const left = await uiState()
await page.screenshot({ path: 'tmp-nav-leave.png' })
console.log('  left:', JSON.stringify(left.text))

const summary = { empty, near, left, errorSample: errors.slice(0, 8) }
console.log(JSON.stringify(summary, null, 2))
await browser.close()
clearTimeout(watchdog)

if (empty.visible) {
  console.error('FAIL: prompt visible on empty path')
  process.exit(1)
}
if (!near.visible || !/Elder/i.test(near.text)) {
  console.error('FAIL: Elder prompt did not appear near mentor')
  process.exit(1)
}
if (left.visible) {
  console.error('FAIL: prompt still visible after leaving mentor')
  process.exit(1)
}
console.log('Proximity smoke OK')
