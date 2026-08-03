/**
 * Headless smoke: boot the game, wait for canvas/map, report errors.
 * Run while `npm run dev` is up: node scripts/smoke-boot.mjs
 */
import { chromium } from 'playwright'

const BASE = process.env.CQ_URL || 'http://localhost:5173/'

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`)
})

await page.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 })
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'networkidle', timeout: 60000 })

// Wait for RPG canvas / vue overlay
await page.waitForTimeout(4000)

const state = await page.evaluate(() => {
  const canvas = document.querySelector('canvas')
  const overlay = document.getElementById('vue-gui-overlay')
  return {
    hasCanvas: !!canvas,
    canvasSize: canvas ? { w: canvas.width, h: canvas.height } : null,
    overlayText: (overlay?.innerText || '').slice(0, 200),
    bodyText: (document.body?.innerText || '').slice(0, 200),
  }
})

await page.screenshot({ path: 'tmp-smoke-boot.png', fullPage: true })
console.log(JSON.stringify({ state, errors: errors.slice(0, 20) }, null, 2))
await browser.close()
process.exit(errors.some((e) => /tilesets is not iterable/i.test(e)) ? 1 : 0)
