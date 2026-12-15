/**
 * Production build debug-isolation E2E (Phase 0 / E12 / M8 prep).
 *
 * Verifies against a built `dist/` served by `vite preview` that:
 * 1) `dist/assets/*.js` contains zero references to `smoke-unlock`,
 *    `__cqUnlockLessons`, or `unlockCave`.
 * 2) Loading `/?pack=go-basics&newGame=1&unlockCave=1` does NOT expose
 *    `window.__cqUnlockLessons` and does NOT unlock any lessons after placement.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const distAssetsDir = path.join(root, 'dist', 'assets')
const baseOrigin = (process.env.CQ_PREVIEW_ORIGIN || 'http://localhost:4173').replace(/\/$/, '')
const resultsDir = path.join(root, 'test-results', 'e2e')
fs.mkdirSync(resultsDir, { recursive: true })

const watchdog = setTimeout(() => {
  console.error('FAIL: prod-isolation watchdog timeout (120s)')
  process.exit(2)
}, 120000)
watchdog.unref?.()

// 1. Static bundle scan on dist/assets/*.js
if (!fs.existsSync(distAssetsDir)) {
  console.error('FAIL: dist/assets not found — run `npm run build` first')
  process.exit(1)
}
const forbiddenTokens = ['deliveryReview', 'deliveryDestination', 'review.delivery.', 'reviewDeliveryObjective', 'smoke-unlock', '__cqUnlockLessons', 'unlockCave']
// Candidate lessons are reviewed outside the shipped runtime. Check the real bundle,
// not just the directory layout: accidental imports must not make them playable.
const candidateDir = path.join(root, 'content-updates', 'jp-sakura-village')
const candidateActivityIds = fs.readdirSync(candidateDir)
  .filter(file => file.endsWith('.json'))
  .flatMap(file => JSON.parse(fs.readFileSync(path.join(candidateDir, file), 'utf8')).add.activities.map(item => item.id))
for (const id of candidateActivityIds) {
  if (typeof id !== 'string' || !id.startsWith('act.')) throw new Error('Invalid candidate activity ID')
}

for (const file of fs.readdirSync(distAssetsDir)) {
  if (!file.endsWith('.js')) continue
  const content = fs.readFileSync(path.join(distAssetsDir, file), 'utf8')
  for (const id of candidateActivityIds) {
    if (content.includes(id)) {
      throw new Error(`Production bundle ${file} leaked draft activity "${id}"`)
    }
  }
  for (const token of forbiddenTokens) {
    if (content.includes(token)) {
      console.error(`FAIL: production bundle ${file} leaked debug token "${token}"`)
      process.exit(1)
    }
  }
}
console.log('[e2e:prod-isolation] dist/assets static scan passed; candidate activity IDs absent')

// 2. Runtime browser verification against `vite preview`
const browser = await chromium.launch({
  headless: true,
  args: [
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
  ],
})
const page = await browser.newPage({ viewport: { width: 800, height: 450 } })
const pageErrors = []
page.on('pageerror', (err) => pageErrors.push(String(err)))

try {
  const url = `${baseOrigin}/?pack=go-basics&newGame=1&unlockCave=1`
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForSelector('.cq-title', { timeout: 45000 })

  const hookType = await page.evaluate(() => typeof window.__cqUnlockLessons)
  if (hookType !== 'undefined') {
    throw new Error(`Expected window.__cqUnlockLessons to be undefined in prod, got ${hookType}`)
  }

  await page.getByRole('button', { name: /new quest/i }).click()
  await page.waitForSelector('.cq-choice', { timeout: 30000 })
  await page.evaluate(() => {
    for (const q of document.querySelectorAll('.cq-question')) {
      q.querySelector('.cq-choice')?.click()
    }
  })
  await page.locator('.cq-submit').click()
  await page.waitForSelector('.cq-objectives', { timeout: 15000 })

  const lessonsDone = await page.evaluate(() =>
    [...document.querySelectorAll('.cq-objective')]
      .filter((li) => /Master:/i.test(li.textContent || '') && li.classList.contains('done'))
      .length
  )
  if (lessonsDone !== 0) {
    throw new Error(`Expected 0 lessons mastered in prod even with ?unlockCave=1, got ${lessonsDone}`)
  }

  const badTilesets = pageErrors.filter((e) => /tilesets is not iterable/i.test(e))
  if (badTilesets.length > 0) {
    throw new Error(`Production bundle tilemap error: ${badTilesets.join('; ')}`)
  }

  console.log('PASS: production build debug isolation verified (bundle + runtime)')
  await browser.close()
  clearTimeout(watchdog)
  process.exit(0)
} catch (err) {
  console.error('FAIL: production isolation check:', err?.message || err)
  await page
    .screenshot({ path: path.join(resultsDir, 'prod-isolation-failure.png'), fullPage: true })
    .catch(() => {})
  await browser.close()
  clearTimeout(watchdog)
  process.exit(1)
}
