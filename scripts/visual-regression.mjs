import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const baselinePath = path.join(root, 'tests', 'visual', 'title-layout.json')
const update = process.argv.includes('--update')
const url = process.env.CQ_URL ?? 'http://localhost:5173/?pack=go-basics&newGame=1'
const viewports = [
  { width: 1024, height: 576 },
  { width: 1280, height: 720 },
  { width: 1600, height: 900 },
]

const browser = await chromium.launch({ headless: true })
const snapshots = []
try {
  for (const viewport of viewports) {
    const page = await browser.newPage({ viewport })
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60_000 })
    const title = page.locator('.cq-title')
    await title.waitFor({ state: 'visible', timeout: 20_000 })
    snapshots.push(
      await title.evaluate((element, size) => {
        const box = element.getBoundingClientRect()
        const style = getComputedStyle(element)
        const buttons = [...element.querySelectorAll('button')].map((button) => {
          const rect = button.getBoundingClientRect()
          return {
            label: button.textContent?.replace(/\s+/g, ' ').trim(),
            disabled: button.disabled,
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          }
        })
        return {
          viewport: size,
          panel: {
            width: Math.round(box.width),
            height: Math.round(box.height),
            overflowY: style.overflowY,
          },
          heading: element.querySelector('h1')?.textContent?.trim(),
          description: element.querySelector('#cq-title-description')?.textContent?.trim(),
          buttons,
        }
      }, viewport)
    )
    await page.close()
  }
} finally {
  await browser.close()
}

const rendered = `${JSON.stringify(snapshots, null, 2)}\n`
if (update || !fs.existsSync(baselinePath)) {
  fs.mkdirSync(path.dirname(baselinePath), { recursive: true })
  fs.writeFileSync(baselinePath, rendered)
  console.log(`Updated visual baseline: ${path.relative(root, baselinePath)}`)
  process.exit(0)
}

const expected = fs.readFileSync(baselinePath, 'utf8')
if (expected !== rendered) {
  const actualPath = baselinePath.replace(/\.json$/, '.actual.json')
  fs.writeFileSync(actualPath, rendered)
  console.error(`Visual layout changed. Review ${path.relative(root, actualPath)} and run npm run visual:update if intentional.`)
  process.exit(1)
}

console.log(`Visual regression passed at ${viewports.length} viewports`)

