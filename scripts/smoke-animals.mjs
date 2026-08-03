/**
 * Smoke: placement → walk SE to livestock pen → screenshot animals.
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
await page.waitForSelector('.cq-choice', { timeout: 30000 })

const questions = page.locator('.cq-question')
const qCount = await questions.count()
for (let i = 0; i < qCount; i++) {
  await questions.nth(i).locator('.cq-choice').first().click()
  await page.waitForTimeout(80)
}
await page.locator('.cq-submit').click()
await page.waitForTimeout(800)

for (let i = 0; i < 10; i++) {
  await page.keyboard.press('Space')
  await page.waitForTimeout(300)
}

// Focus canvas then walk toward SE livestock pen
await page.mouse.click(640, 360)
await page.waitForTimeout(200)
for (let i = 0; i < 28; i++) {
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(80)
}
await page.keyboard.up('ArrowRight')
for (let i = 0; i < 22; i++) {
  await page.keyboard.down('ArrowDown')
  await page.waitForTimeout(80)
}
await page.keyboard.up('ArrowDown')
await page.waitForTimeout(600)
await page.screenshot({ path: 'tmp-smoke-animals.png' })

const assets = await page.evaluate(async () => {
  const ids = [
    'animal-chicken',
    'animal-cow',
    'animal-pig',
    'animal-sheep',
    'animal-dog',
    'animal-cat',
  ]
  const sheets = {}
  for (const id of ids) {
    const r = await fetch(`/spritesheets/${id}.png`)
    sheets[id] = { status: r.status, len: Number(r.headers.get('content-length') || 0) }
  }
  return { sheets }
})

console.log(JSON.stringify({ assets, errorSample: errors.slice(0, 12) }, null, 2))
await browser.close()

const missing = Object.entries(assets.sheets).filter(([, v]) => v.status !== 200)
if (missing.length) {
  console.error('missing sprites', missing)
  process.exit(1)
}
