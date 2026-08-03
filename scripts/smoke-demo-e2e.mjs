/**
 * Demo E2E — title → placement → unlock → cave → boss → complete.
 * Mirrors reliable patterns from smoke-cave.mjs.
 *
 *   npm run smoke:demo
 *   npm run smoke:demo:agentic   (with npm run dev:agentic)
 */
import { chromium } from 'playwright'

const args = process.argv.slice(2)
const packIdx = args.indexOf('--pack')
const pack = packIdx >= 0 ? args[packIdx + 1] : 'go-basics'
const BASE =
  process.env.CQ_URL ||
  `http://localhost:5173/?pack=${encodeURIComponent(pack)}&newGame=1`

const watchdog = setTimeout(() => {
  console.error('FAIL: watchdog 300s')
  process.exit(2)
}, 300000)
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
page.setDefaultTimeout(15000)
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))

async function focusCanvas() {
  await page.locator('canvas').first().click({ position: { x: 640, y: 360 } }).catch(() => {})
}
async function move(key, ms) {
  await page.keyboard.down(key)
  await page.waitForTimeout(ms)
  await page.keyboard.up(key)
  await page.waitForTimeout(160)
}
async function tap(key = 'Space') {
  await page.keyboard.down(key)
  await page.waitForTimeout(180)
  await page.keyboard.up(key)
  await page.waitForTimeout(320)
}
async function closeDialogs(max = 18) {
  for (let i = 0; i < max; i++) {
    const open = await page.evaluate(() => !!document.querySelector('.rpg-ui-dialog'))
    if (!open) return true
    await tap(i % 2 === 0 ? 'Space' : 'Enter')
  }
  return !(await page.evaluate(() => !!document.querySelector('.rpg-ui-dialog')))
}
async function ui() {
  return page.evaluate(() => {
    const hint = document.querySelector('.cq-prompt-hint')
    const dialog = document.querySelector('.rpg-ui-dialog')
    const overlay = document.getElementById('vue-gui-overlay')
    const objs = [...document.querySelectorAll('.cq-objective')].map((li) => ({
      text: (li.querySelector('.cq-objective-text')?.textContent || '').trim(),
      done: li.classList.contains('done'),
    }))
    return {
      prompt: hint ? (hint.textContent || '').trim() : '',
      dialogOpen: !!dialog,
      dialogText: dialog ? (dialog.textContent || '').trim().slice(0, 240) : '',
      overlay: (overlay?.innerText || '').slice(0, 600),
      objectives: objs,
      mastersDone: objs.filter((o) => /Master:|lesson/i.test(o.text) && o.done).length,
      buttons: [...document.querySelectorAll('button')].map((b) =>
        (b.textContent || '').trim()
      ),
    }
  })
}
async function shot(name) {
  await page.screenshot({ path: `tmp-demo-${pack}-${name}.png`, fullPage: true })
}
async function seekPrompt(pattern, plan) {
  let s = await ui()
  if (pattern.test(s.prompt)) return s.prompt
  for (const [key, ms] of plan) {
    await move(key, ms)
    s = await ui()
    if (pattern.test(s.prompt)) return s.prompt
  }
  return s.prompt
}

console.log('demo E2E', pack, BASE)
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.evaluate(() => {
  localStorage.clear()
  sessionStorage.clear()
})
await page.goto(`${BASE}${BASE.includes('?') ? '&' : '?'}newGame=1`, {
  waitUntil: 'networkidle',
  timeout: 60000,
})
await page.waitForTimeout(4500)
await shot('01-boot')

// Branded title flow
const newQuest = page.getByRole('button', { name: /new quest/i })
if (await newQuest.isVisible().catch(() => false)) {
  await newQuest.click()
  await page.waitForTimeout(700)
}

// Placement
await page.evaluate(() => {
  const buttons = [...document.querySelectorAll('.cq-panel .cq-choice')]
  for (const i of [0, 3, 6, 9, 12]) buttons[i]?.click()
})
await page.waitForTimeout(400)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) =>
    /begin|continue|submit/i.test(x.textContent || '')
  )
  b?.click()
})
await page.waitForTimeout(1200)
await closeDialogs()
await shot('02-placed')

await page.evaluate(() => window.__cqUnlockLessons?.())
await page.waitForTimeout(900)
await closeDialogs(6)
let s = await ui()
if (s.mastersDone < 3) {
  console.warn('mastersDone low after unlock:', s.mastersDone)
}

await focusCanvas()
const southPlan = [
  ['ArrowDown', 500],
  ['ArrowDown', 500],
  ['ArrowDown', 500],
  ['ArrowDown', 500],
  ['ArrowDown', 450],
  ['ArrowDown', 400],
  ['ArrowLeft', 120],
  ['ArrowRight', 220],
  ['ArrowDown', 350],
]
const cavePrompt = await seekPrompt(/Enter\s*cave|cave/i, southPlan)
await shot('03-cave-prompt')
console.log('cavePrompt:', cavePrompt)

if (/Enter|cave/i.test(cavePrompt)) {
  await tap('Space')
  await page.waitForTimeout(800)
  await closeDialogs(10)
  await page.waitForTimeout(1800)
}

// Cave arrival menu
s = await ui()
await shot('04-cave')
const stay = s.buttons.find((t) => /Search|Stay|Nil|Runaway/i.test(t))
const leave = s.buttons.find((t) => /Leave/i.test(t))
if (stay) {
  await page.evaluate((label) => {
    const b = [...document.querySelectorAll('button')].find((x) =>
      x.textContent?.includes(label)
    )
    b?.click()
  }, stay)
  await page.waitForTimeout(800)
} else if (leave) {
  // still try to stay by not leaving — walk for boss
  console.warn('no stay button; overlay=', s.overlay.slice(0, 160))
}

// Seek boss challenge prompt
await focusCanvas()
const bossPlan = [
  ['ArrowRight', 400],
  ['ArrowRight', 400],
  ['ArrowUp', 300],
  ['ArrowUp', 300],
  ['ArrowLeft', 200],
  ['ArrowRight', 250],
  ['ArrowDown', 200],
]
const bossPrompt = await seekPrompt(/Challenge|Fight|Boss|Nil|Runaway|Search/i, bossPlan)
console.log('bossPrompt:', bossPrompt)
if (/Challenge|Fight|Boss|Nil|Runaway/i.test(bossPrompt)) {
  await tap('Space')
  await page.waitForTimeout(1000)
}
await shot('05-boss')

// Battle loop
for (let turn = 0; turn < 16; turn++) {
  s = await ui()
  if (/Quest Complete|Topic Complete|defeated|NilPointer dissolves|restored/i.test(s.overlay)) {
    break
  }
  const clicked = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.cq-panel button')]
    const good = btns.find((b) =>
      /nil check|stack|Verify|Restate|definition|lesson|guard|allowlist|tool|Read the/i.test(
        b.textContent || ''
      )
    )
    const cont = btns.find((b) => /Continue|Return/i.test(b.textContent || ''))
    const anyMove = btns.find(
      (b) =>
        b.offsetParent !== null &&
        !/escape|menu|Leave|Sound on|Sound off/i.test(b.textContent || '')
    )
    ;(cont || good || anyMove)?.click()
    return !!(cont || good || anyMove)
  })
  if (!clicked) await tap('Space')
  await page.waitForTimeout(650)
}
await shot('06-after-battle')

for (let i = 0; i < 10; i++) {
  s = await ui()
  if (/Quest Complete|Return to the village|Return$/i.test(s.overlay)) break
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) =>
      /Continue|Return|Close/i.test(x.textContent || '')
    )
    b?.click()
  })
  await closeDialogs(3)
  await page.waitForTimeout(400)
}
await shot('07-complete')
s = await ui()

const okComplete = /Quest Complete|Topic Complete|finished|safe|Village is safe/i.test(
  s.overlay
)
const enteredCave =
  /Leave cave|Search for|Nil Cave|Cave of Misuse|fog|NilPointer/i.test(s.overlay) ||
  /Challenge|boss/i.test(bossPrompt) ||
  okComplete

console.log(
  JSON.stringify(
    {
      pack,
      cavePrompt,
      bossPrompt,
      mastersDone: s.mastersDone,
      okComplete,
      enteredCave,
      overlay: s.overlay.slice(0, 320),
      errors: errors.slice(0, 12),
    },
    null,
    2
  )
)

await browser.close()
const bad = errors.some((e) => /tilesets is not iterable/i.test(e))
if (bad) {
  console.error('FAIL: tilesets error')
  process.exit(1)
}
if (!enteredCave) {
  console.error('FAIL: never entered cave')
  process.exit(1)
}
if (!okComplete) {
  console.error('FAIL: completion GUI not confirmed')
  process.exit(1)
}
console.log('PASS: demo E2E for', pack)
process.exit(0)
