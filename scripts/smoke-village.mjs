/**
 * Extended smoke: answer placement → screenshot village → verify cave assets.
 */
import { chromium } from 'playwright'

const BASE = process.env.CQ_URL || 'http://localhost:5173/'

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`)
})

await page.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 })
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'networkidle', timeout: 60000 })
const newQuest = page.getByRole('button', { name: /new quest/i })
if (await newQuest.isVisible().catch(() => false)) {
  await newQuest.click()
}
await page.waitForSelector('.cq-choice', { timeout: 30000 })

// One choice per question group
const questions = page.locator('.cq-question')
const qCount = await questions.count()
for (let i = 0; i < qCount; i++) {
  await questions.nth(i).locator('.cq-choice').first().click()
  await page.waitForTimeout(100)
}
await page.locator('.cq-submit').click()
await page.waitForTimeout(800)

// Dismiss post-placement dialogue
for (let i = 0; i < 8; i++) {
  await page.keyboard.press('Space')
  await page.waitForTimeout(350)
}

await page.waitForTimeout(1000)
await page.screenshot({ path: 'tmp-smoke-village.png' })

const assets = await page.evaluate(async () => {
  const village = await fetch('/map/gopher-village.tmx')
  const cave = await fetch('/map/nil-cave.tmx')
  const tileset = await fetch('/map/[Base]BaseChip_pipo.png')
  const vText = await village.text()
  return {
    village: village.status,
    cave: cave.status,
    tileset: tileset.status,
    villageBase64: vText.includes('encoding="base64"'),
    overlay: (document.getElementById('vue-gui-overlay')?.innerText || '').slice(0, 120),
  }
})

const bad = errors.filter((e) => /tilesets is not iterable/i.test(e))
console.log(JSON.stringify({ assets, bad, errorSample: errors.slice(0, 8) }, null, 2))
await browser.close()
if (bad.length || assets.village !== 200 || assets.cave !== 200 || assets.tileset !== 200) {
  process.exit(1)
}
