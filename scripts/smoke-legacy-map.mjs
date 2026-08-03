/**
 * Browser regression: a slot saved on the retired starter island must migrate
 * to Gopher Village without requesting/remounting simplemap.
 */
import { chromium } from 'playwright'

const BASE = process.env.CQ_URL || 'http://localhost:5173/'
const SAVE_KEY = 'codequest-save'

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
let mapRequests = []

page.on('pageerror', (error) => errors.push(String(error)))
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`)
})
page.on('request', (request) => {
  const pathname = new URL(request.url()).pathname
  if (pathname.startsWith('/map/') && pathname.endsWith('.tmx')) {
    mapRequests.push(pathname)
  }
})

await page.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 })
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'networkidle', timeout: 60000 })
await page.waitForSelector('.cq-choice', { timeout: 30000 })

const questions = page.locator('.cq-question')
for (let index = 0; index < await questions.count(); index++) {
  await questions.nth(index).locator('.cq-choice').first().click()
}
await page.locator('.cq-submit').click()
await page.waitForFunction(
  (key) => Boolean(localStorage.getItem(key)),
  SAVE_KEY,
  { timeout: 30000 }
)

const seeded = await page.evaluate((key) => {
  const slots = JSON.parse(localStorage.getItem(key) || '[]')
  const slot = slots[0]
  if (!slot?.snapshot) throw new Error('Checkpoint slot 0 was not created')

  const snapshot = JSON.parse(slot.snapshot)
  slot.map = 'simplemap'
  slot.x = 400
  slot.y = 240
  snapshot.map = 'simplemap'
  snapshot.x = 400
  snapshot.y = 240
  slot.snapshot = JSON.stringify(snapshot)
  localStorage.setItem(key, JSON.stringify(slots))
  return { metaMap: slot.map, snapshotMap: snapshot.map }
}, SAVE_KEY)

mapRequests = []
await page.reload({ waitUntil: 'networkidle', timeout: 60000 })
await page.waitForFunction(
  (key) => {
    const slot = JSON.parse(localStorage.getItem(key) || '[]')[0]
    if (!slot?.snapshot) return false
    const snapshot = JSON.parse(slot.snapshot)
    return String(slot.map).replace(/^map-/, '') === 'gopher-village'
      && String(snapshot.map).replace(/^map-/, '') === 'gopher-village'
  },
  SAVE_KEY,
  { timeout: 30000 }
)

await page.screenshot({ path: 'tmp-smoke-legacy-map.png' })

const migrated = await page.evaluate((key) => {
  const slot = JSON.parse(localStorage.getItem(key) || '[]')[0]
  const snapshot = JSON.parse(slot.snapshot)
  return {
    metaMap: String(slot.map).replace(/^map-/, ''),
    snapshotMap: String(snapshot.map).replace(/^map-/, ''),
    x: snapshot.x,
    y: snapshot.y,
  }
}, SAVE_KEY)

const legacyMapRequests = [...mapRequests]
await page.evaluate((key) => {
  const slots = JSON.parse(localStorage.getItem(key) || '[]')
  const slot = slots[0]
  const snapshot = JSON.parse(slot.snapshot)
  slot.map = 'nil-cave'
  snapshot.map = 'nil-cave'
  snapshot.x = 320
  snapshot.y = 384
  slot.snapshot = JSON.stringify(snapshot)
  localStorage.setItem(key, JSON.stringify(slots))
}, SAVE_KEY)

mapRequests = []
await page.reload({ waitUntil: 'networkidle', timeout: 60000 })
await page.waitForTimeout(1500)
const caveSaveMap = await page.evaluate((key) => {
  const slot = JSON.parse(localStorage.getItem(key) || '[]')[0]
  return String(slot.map).replace(/^map-/, '')
}, SAVE_KEY)

const result = {
  seeded,
  migrated,
  legacyMapRequests,
  caveMapRequests: mapRequests,
  caveSaveMap,
  tilemapErrors: errors.filter((error) => /tilesets is not iterable/i.test(error)),
  errorSample: errors.slice(0, 8),
}
console.log(JSON.stringify(result, null, 2))

await browser.close()

if (
  migrated.metaMap !== 'gopher-village'
  || migrated.snapshotMap !== 'gopher-village'
  || !legacyMapRequests.includes('/map/gopher-village.tmx')
  || legacyMapRequests.includes('/map/simplemap.tmx')
  || caveSaveMap !== 'nil-cave'
  || !mapRequests.includes('/map/nil-cave.tmx')
  || result.tilemapErrors.length
) {
  process.exit(1)
}
