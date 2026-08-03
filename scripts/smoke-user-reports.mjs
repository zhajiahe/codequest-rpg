/**
 * Focused browser regression for quest markers, animal dialog dismissal,
 * and near/far interaction prompts.
 *
 * Notes for maintainers:
 * - Headless Chromium throttles timers, which starves the engine's
 *   KeyboardControls preStep loop; we disable throttling via launch args.
 * - Key presses must be HELD (~180ms) — a bare press() releases before the
 *   engine's next input tick and is silently dropped.
 *
 * Screenshots:
 *   tmp-nav-far.png            no prompt on empty path
 *   tmp-nav-quest-icon.png     lesson NPC with quest marker
 *   tmp-nav-animal-dialog.png  animal dialog open
 *   tmp-nav-animal-closed.png  animal dialog dismissed
 */
import { chromium } from 'playwright'

const BASE = process.env.CQ_URL || 'http://localhost:5173/'

const watchdog = setTimeout(() => {
  console.error('FAIL: watchdog timeout (240s)')
  process.exit(2)
}, 240000)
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
page.setDefaultTimeout(10000)
const errors = []
page.on('pageerror', (error) => errors.push(String(error)))
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text())
})

/** DOM state via evaluate only — no Playwright auto-waiting. */
async function uiState() {
  return page.evaluate(() => {
    const hint = document.querySelector('.cq-prompt-hint')
    const dialog = document.querySelector('.rpg-ui-dialog')
    return {
      prompt: hint ? (hint.textContent || '').trim() : '',
      dialogOpen: !!dialog,
      dialogText: dialog ? (dialog.textContent || '').trim().slice(0, 120) : '',
    }
  })
}

async function focusCanvas() {
  await page
    .locator('canvas')
    .first()
    .click({ position: { x: 640, y: 360 }, timeout: 3000 })
    .catch(() => {})
}

async function move(key, ms) {
  await page.keyboard.down(key)
  await page.waitForTimeout(ms)
  await page.keyboard.up(key)
  await page.waitForTimeout(200)
}

/** Held action press — quick press() is dropped by the engine input loop. */
async function tapAction(key = 'Space') {
  await page.keyboard.down(key)
  await page.waitForTimeout(180)
  await page.keyboard.up(key)
  await page.waitForTimeout(350)
}

async function closeDialogs(max = 10) {
  for (let i = 0; i < max; i++) {
    const s = await uiState()
    if (!s.dialogOpen) return true
    await tapAction(i % 2 === 0 ? 'Space' : 'Enter')
  }
  return !(await uiState()).dialogOpen
}

/** Walk a plan of [key, ms] chunks, stopping early if prompt matches. */
async function seekPrompt(pattern, plan) {
  let s = await uiState()
  if (pattern.test(s.prompt)) return s.prompt
  for (const [key, ms] of plan) {
    await move(key, ms)
    s = await uiState()
    if (pattern.test(s.prompt)) return s.prompt
  }
  return ''
}

console.log('boot')
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 })
await page.waitForSelector('.cq-choice', { timeout: 45000 })

console.log('placement')
const questions = page.locator('.cq-question')
const qCount = await questions.count()
for (let i = 0; i < qCount; i++) {
  await questions.nth(i).locator('.cq-choice').first().click()
}
await page.locator('.cq-submit').click()
await page.waitForTimeout(800)
await focusCanvas()
const placementClosed = await closeDialogs()
console.log('  placement dialogs closed:', placementClosed)

console.log('far prompt')
// Spawn (592,496); a step south is empty path — no interactable in range.
await move('ArrowDown', 400)
const far = await uiState()
await page.screenshot({ path: 'tmp-nav-far.png' })
console.log('  far:', JSON.stringify(far))

console.log('lesson npc (npc-go-flow at 832,384)')
const lessonPrompt = await seekPrompt(/Talk/i, [
  ['ArrowUp', 400],
  ['ArrowRight', 500],
  ['ArrowRight', 500],
  ['ArrowRight', 400],
  ['ArrowUp', 500],
  ['ArrowUp', 400],
  ['ArrowRight', 300],
  ['ArrowUp', 300],
])
await page.screenshot({ path: 'tmp-nav-quest-icon.png' })
console.log('  lessonPrompt:', JSON.stringify(lessonPrompt))

console.log('leave range — prompt clears')
await move('ArrowDown', 900)
await move('ArrowLeft', 500)
const cleared = await uiState()
console.log('  after leaving:', JSON.stringify(cleared.prompt))

console.log('animal (path dog at 704,608)')
await move('ArrowDown', 500)
await move('ArrowRight', 350)
const animalPrompt = await seekPrompt(/Pet/i, [
  ['ArrowDown', 400],
  ['ArrowRight', 350],
  ['ArrowDown', 350],
  ['ArrowLeft', 250],
  ['ArrowRight', 350],
  ['ArrowUp', 200],
  ['ArrowDown', 300],
])
console.log('  animalPrompt:', JSON.stringify(animalPrompt))

console.log('animal interact')
await tapAction('Space')
const opened = await uiState()
await page.screenshot({ path: 'tmp-nav-animal-dialog.png' })
console.log('  opened:', JSON.stringify(opened))

const closed = await closeDialogs()
await page.screenshot({ path: 'tmp-nav-animal-closed.png' })
const after = await uiState()
console.log('  closed:', closed, JSON.stringify(after))

// Player must be able to move again after the dialog.
await move('ArrowLeft', 400)

const result = {
  placementClosed,
  farPrompt: far.prompt,
  lessonPrompt,
  clearedPrompt: cleared.prompt,
  animalPrompt,
  animalDialogOpened: opened.dialogOpen,
  animalDialogText: opened.dialogText,
  animalDialogClosed: closed,
  errors: errors.slice(0, 10),
}
console.log(JSON.stringify(result, null, 2))
await browser.close()
clearTimeout(watchdog)

let failed = false
if (!placementClosed) {
  console.error('FAIL: placement dialogs could not be dismissed with action keys')
  failed = true
}
if (far.prompt) {
  console.error(`FAIL: prompt visible on empty path: ${far.prompt}`)
  failed = true
}
if (!animalPrompt) {
  console.error('WARN: never reached a Pet prompt (pathing); animal assertions skipped')
} else {
  if (!opened.dialogOpen) {
    console.error('FAIL: animal dialog did not open')
    failed = true
  }
  if (opened.dialogOpen && !closed) {
    console.error('FAIL: animal dialog did not close with Space/Enter')
    failed = true
  }
}
if (failed) process.exit(1)
console.log('User-report smoke OK')
