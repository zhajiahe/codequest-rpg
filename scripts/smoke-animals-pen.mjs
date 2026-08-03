/**
 * Walk to SE pen with dialogue dismissed; screenshot close-up.
 */
import { chromium } from 'playwright'

const BASE = process.env.CQ_URL || 'http://localhost:5173/'
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })

await page.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 })
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'networkidle', timeout: 60000 })
await page.waitForSelector('.cq-choice', { timeout: 30000 })

const questions = page.locator('.cq-question')
const qCount = await questions.count()
for (let i = 0; i < qCount; i++) {
  await questions.nth(i).locator('.cq-choice').first().click()
  await page.waitForTimeout(60)
}
await page.locator('.cq-submit').click()
await page.waitForTimeout(600)

// Dismiss all dialogue aggressively
for (let i = 0; i < 20; i++) {
  await page.keyboard.press('Enter')
  await page.waitForTimeout(200)
  await page.keyboard.press('Space')
  await page.waitForTimeout(200)
}

await page.mouse.click(640, 360)
// Walk SE toward pen (spawn is plaza ~17,13)
for (let i = 0; i < 40; i++) {
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(70)
}
await page.keyboard.up('ArrowRight')
for (let i = 0; i < 35; i++) {
  await page.keyboard.down('ArrowDown')
  await page.waitForTimeout(70)
}
await page.keyboard.up('ArrowDown')
await page.waitForTimeout(500)
await page.screenshot({ path: 'tmp-smoke-animals-pen.png' })

// Also try talking to nearby animal (Action / Enter)
await page.keyboard.press('Enter')
await page.waitForTimeout(400)
await page.screenshot({ path: 'tmp-smoke-animals-talk.png' })

await browser.close()
console.log('wrote tmp-smoke-animals-pen.png and tmp-smoke-animals-talk.png')
