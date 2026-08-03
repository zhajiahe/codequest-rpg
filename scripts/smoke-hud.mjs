/**
 * Verify interaction prompts + objectives HUD.
 * Screenshots: tmp-hud-objectives.png, tmp-hud-prompt.png
 */
import { chromium } from 'playwright'

const BASE = process.env.CQ_URL || 'http://localhost:5173/'

async function dismissDialogs(page, rounds = 12) {
  await page.locator('canvas').first().click({ position: { x: 640, y: 400 } }).catch(() => {})
  for (let i = 0; i < rounds; i++) {
    const open = await page.evaluate(() => !!document.querySelector('.rpg-ui-dialog'))
    if (!open) break
    const key = i % 2 === 0 ? 'Space' : 'Enter'
    await page.keyboard.down(key)
    await page.waitForTimeout(180)
    await page.keyboard.up(key)
    await page.waitForTimeout(350)
  }
}

const browser = await chromium.launch({
  headless: true,
  // Headless timer throttling starves the engine input loop (dropped keys).
  args: [
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
  ],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`)
})

await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 })
await page.waitForSelector('.cq-title, .cq-choice', { timeout: 45000 })
const newQuest = page.getByRole('button', { name: /new quest/i })
if (await newQuest.isVisible().catch(() => false)) {
  await newQuest.click()
}
await page.waitForSelector('.cq-choice', { timeout: 45000 })
await page.waitForSelector('.cq-objectives', { timeout: 15000 })

const questions = page.locator('.cq-question')
const qCount = await questions.count()
for (let i = 0; i < qCount; i++) {
  await questions.nth(i).locator('.cq-choice').first().click()
  await page.waitForTimeout(80)
}
await page.locator('.cq-submit').click()
await page.waitForTimeout(700)
await dismissDialogs(page)

const afterPlacement = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.cq-objective')].map((el) => ({
    text: el.textContent?.trim(),
    done: el.classList.contains('done'),
  }))
  const dialogOpen = !!document.querySelector('.rpg-ui-dialog, .rpg-ui-dialog-layer')
  return { items, dialogOpen }
})

await page.screenshot({ path: 'tmp-hud-objectives.png' })

async function walk(dir, steps) {
  await page.locator('canvas').first().click({ position: { x: 640, y: 360 } }).catch(() => {})
  for (let i = 0; i < steps; i++) {
    await page.keyboard.down(dir)
    await page.waitForTimeout(80)
    await page.keyboard.up(dir)
    await page.waitForTimeout(30)
  }
}

// Walk north along the spine to the Elder (544,320).
if (afterPlacement.dialogOpen) await dismissDialogs(page, 12)

async function moveHeld(dir, ms) {
  await page.locator('canvas').first().click({ position: { x: 640, y: 360 } }).catch(() => {})
  await page.keyboard.down(dir)
  await page.waitForTimeout(ms)
  await page.keyboard.up(dir)
  await page.waitForTimeout(250)
}

const promptSeen = () =>
  page.evaluate(() => !!document.querySelector('.cq-prompt-hint'))

let promptVisible = false
for (const [dir, ms] of [
  ['ArrowUp', 450],
  ['ArrowUp', 450],
  ['ArrowUp', 400],
  ['ArrowUp', 350],
  ['ArrowLeft', 150],
  ['ArrowRight', 200],
  ['ArrowUp', 250],
]) {
  await moveHeld(dir, ms)
  promptVisible = await promptSeen()
  if (promptVisible) break
}

await page.screenshot({ path: 'tmp-hud-prompt.png' })

const promptInfo = await page.evaluate(() => {
  const hint = document.querySelector('.cq-prompt-hint')
  return {
    visible: !!hint,
    text: hint?.textContent?.trim() || '',
    key: document.querySelector('.cq-key')?.textContent?.trim() || '',
    dialogOpen: !!document.querySelector('.rpg-ui-dialog, .rpg-ui-dialog-layer'),
    hud: (document.querySelector('.cq-hud')?.innerText || '').slice(0, 300),
  }
})

const placementDone = afterPlacement.items.find((i) => /Elder|placement/i.test(i.text || ''))
const doneCount = afterPlacement.items.filter((i) => i.done).length

const summary = {
  afterPlacement: { doneCount, placementDone, dialogOpen: afterPlacement.dialogOpen, items: afterPlacement.items },
  promptInfo,
  badTilesets: errors.filter((e) => /tilesets is not iterable/i.test(e)),
  errorSample: errors.slice(0, 10),
}

console.log(JSON.stringify(summary, null, 2))
await browser.close()

if (summary.badTilesets.length) process.exit(1)
if (!afterPlacement.items.length) {
  console.error('FAIL: no objectives rendered')
  process.exit(1)
}
if (!placementDone?.done) {
  console.error('FAIL: placement objective not marked done after quiz')
  process.exit(1)
}
if (!promptInfo.visible) {
  console.error('FAIL: interaction prompt did not appear near NPC')
  process.exit(1)
}
console.log('HUD smoke OK')
