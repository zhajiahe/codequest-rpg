/**
 * Smoke: boot agentic-vs-genai topic and check canvas + placement/copy.
 * Requires: npm run dev:agentic
 */
import { chromium } from 'playwright'

const BASE =
  process.env.CQ_URL ||
  'http://localhost:5173/?pack=agentic-vs-genai&newGame=1'

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`)
})

await page.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 })
await page.evaluate(() => {
  localStorage.clear()
  sessionStorage.clear()
})
await page.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 })
await page.waitForTimeout(5000)

const state = await page.evaluate(() => {
  const canvas = document.querySelector('canvas')
  const overlay = document.getElementById('vue-gui-overlay')
  const text = `${overlay?.innerText || ''}\n${document.body?.innerText || ''}`
  return {
    hasCanvas: !!canvas,
    canvasSize: canvas ? { w: canvas.width, h: canvas.height } : null,
    hasGenAiCopy: /Generative AI|Agentic|Prompt Plaza|Curator|RunawayAgent/i.test(
      text
    ),
    overlaySnippet: (overlay?.innerText || '').slice(0, 500),
  }
})

await page.screenshot({ path: 'tmp-smoke-agentic.png', fullPage: true })
console.log(JSON.stringify({ state, errors: errors.slice(0, 20) }, null, 2))
await browser.close()

const bad = errors.some((e) => /tilesets is not iterable/i.test(e))
process.exit(!state.hasCanvas || bad ? 1 : 0)
