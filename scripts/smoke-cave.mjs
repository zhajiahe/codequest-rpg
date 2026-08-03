/**
 * Cave entry E2E smoke:
 * 1) Placement → walk south → "Enter cave" prompt
 * 2) Action while sealed → gate dialog (dismissible)
 * 3) Unlock lessons via cq-boot smoke-unlock → enter nil-cave
 * 4) Leave cave → back to village
 *
 * Screenshots:
 *   tmp-cave-prompt.png tmp-cave-sealed.png
 *   tmp-cave-inside.png tmp-cave-returned.png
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
page.setDefaultTimeout(12000)
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))

async function focusCanvas() {
  await page.locator('canvas').first().click({ position: { x: 640, y: 360 } }).catch(() => {})
}
async function move(key, ms) {
  await page.keyboard.down(key)
  await page.waitForTimeout(ms)
  await page.keyboard.up(key)
  await page.waitForTimeout(180)
}
async function tap(key = 'Space') {
  await page.keyboard.down(key)
  await page.waitForTimeout(180)
  await page.keyboard.up(key)
  await page.waitForTimeout(350)
}
async function closeDialogs(max = 16) {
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
    const objs = [...document.querySelectorAll('.cq-objective')].map((li) => ({
      text: (li.querySelector('.cq-objective-text')?.textContent || '').trim(),
      done: li.classList.contains('done'),
    }))
    return {
      prompt: hint ? (hint.textContent || '').trim() : '',
      dialogOpen: !!dialog,
      dialogText: dialog ? (dialog.textContent || '').trim().slice(0, 240) : '',
      objectives: objs,
      mastersDone: objs.filter((o) => /Master:/i.test(o.text) && o.done).length,
    }
  })
}
async function seekPrompt(pattern, plan) {
  let s = await ui()
  if (pattern.test(s.prompt)) return s.prompt
  for (const [key, ms] of plan) {
    await move(key, ms)
    s = await ui()
    if (pattern.test(s.prompt)) return s.prompt
  }
  return ''
}
const southPlan = [
  ['ArrowDown', 500],
  ['ArrowDown', 500],
  ['ArrowDown', 500],
  ['ArrowDown', 500],
  ['ArrowDown', 500],
  ['ArrowDown', 400],
  ['ArrowLeft', 150],
  ['ArrowRight', 250],
  ['ArrowDown', 350],
  ['ArrowUp', 150],
  ['ArrowDown', 300],
]

console.log('boot')
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.evaluate(() => {
  localStorage.clear()
  sessionStorage.setItem('cq-new-game', '1')
})
await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 })
await page.waitForSelector('.cq-choice', { timeout: 45000 })

console.log('placement')
const questions = page.locator('.cq-question')
for (let i = 0; i < (await questions.count()); i++) {
  await questions.nth(i).locator('.cq-choice').first().click()
}
await page.locator('.cq-submit').click()
await page.waitForTimeout(800)
await focusCanvas()
await closeDialogs()

console.log('1) seek Enter cave (sealed)')
const cavePrompt = await seekPrompt(/Enter cave/i, southPlan)
await page.screenshot({ path: 'tmp-cave-prompt.png' })
console.log('  cavePrompt:', JSON.stringify(cavePrompt))

console.log('2) sealed gate dialog')
let sealedText = ''
if (cavePrompt) {
  await tap('Space')
  await page.waitForTimeout(400)
  sealedText = (await ui()).dialogText
  await page.screenshot({ path: 'tmp-cave-sealed.png' })
  console.log('  sealed:', JSON.stringify(sealedText.slice(0, 140)))
  const dismissed = await closeDialogs()
  console.log('  sealed dismissed:', dismissed)
}

console.log('3) unlock lessons via __cqUnlockLessons')
const unlockOk = await page.evaluate(async () => {
  const fn = window.__cqUnlockLessons
  if (typeof fn !== 'function') return false
  fn()
  // allow server round-trip
  await new Promise((r) => setTimeout(r, 400))
  return true
})
console.log('  unlockOk:', unlockOk)
await page.waitForTimeout(600)
const afterUnlock = await ui()
console.log('  mastersDone:', afterUnlock.mastersDone)

console.log('4) enter cave (unlocked)')
// May still be at mouth; re-seek if needed
let cavePrompt2 = (await ui()).prompt
if (!/Enter cave/i.test(cavePrompt2)) {
  // walk north then south again to refresh proximity after syncChanges
  await move('ArrowUp', 400)
  cavePrompt2 = await seekPrompt(/Enter cave/i, southPlan)
}
console.log('  cavePrompt2:', JSON.stringify(cavePrompt2))

let enteredCave = false
let leavePrompt = ''
let returnedVillage = false

if (cavePrompt2) {
  await tap('Space')
  await page.waitForTimeout(500)
  // Dismiss "You step into the Nil Cave..."
  for (let i = 0; i < 12; i++) {
    const s = await ui()
    if (/cold draft|Finish every lesson/i.test(s.dialogText)) {
      console.log('  FAIL still sealed after unlock')
      await closeDialogs()
      break
    }
    if (!s.dialogOpen) break
    await tap('Space')
  }
  await page.waitForTimeout(1500)
  await focusCanvas()
  await page.screenshot({ path: 'tmp-cave-inside.png' })

  // Arrival menu on nil-cave (Vue cq-cave-arrival).
  let sawMenu = false
  for (let i = 0; i < 25; i++) {
    const s = await ui()
    const hasLeaveBtn = await page.locator('.cq-leave, button.cq-choice').filter({ hasText: /Leave cave/i }).count()
    if (hasLeaveBtn > 0 || /Leave cave|Nil Cave/i.test(s.dialogText)) {
      sawMenu = true
      leavePrompt = s.dialogText || 'Leave cave (vue)'
      break
    }
    await page.waitForTimeout(250)
  }
  enteredCave =
    sawMenu ||
    /Leave cave|Nil Cave/i.test(leavePrompt) ||
    (await ui()).mastersDone >= 4
  console.log(
    '  leavePrompt:',
    JSON.stringify((leavePrompt || '').slice(0, 120)),
    'enteredCave:',
    enteredCave,
    'sawMenu:',
    sawMenu
  )

  if (enteredCave && sawMenu) {
    await page.waitForTimeout(200)
    const leaveBtn = page.locator('.cq-leave, button.cq-choice').filter({ hasText: /Leave cave/i }).first()
    await leaveBtn.click({ timeout: 5000 })
    await page.waitForTimeout(2000)
    await closeDialogs()
    await page.waitForTimeout(2000)
    await page.screenshot({ path: 'tmp-cave-returned.png' })
    const back = await ui()
    const villagePrompt = /Enter cave|Talk to the Elder/i.test(back.prompt)
      ? back.prompt
      : await seekPrompt(/Enter cave|Talk to the Elder/i, [
          ['ArrowDown', 500],
          ['ArrowDown', 500],
          ['ArrowDown', 500],
          ['ArrowDown', 400],
          ['ArrowLeft', 200],
          ['ArrowRight', 300],
          ['ArrowDown', 400],
        ])
    returnedVillage =
      /Enter cave|Talk to the Elder/i.test(villagePrompt) ||
      (!(await page.locator('.cq-leave').count()) &&
        back.mastersDone >= 4 &&
        !back.dialogOpen)
    console.log(
      '  returnedVillage:',
      returnedVillage,
      'prompt:',
      JSON.stringify(villagePrompt),
      'dialogOpen:',
      back.dialogOpen
    )
  } else if (enteredCave) {
    console.log('  WARN: entered cave but arrival Leave menu not found')
  }
}

const result = {
  cavePrompt,
  sealedText: sealedText.slice(0, 180),
  unlockOk,
  mastersDone: afterUnlock.mastersDone,
  cavePrompt2,
  enteredCave,
  leavePrompt,
  returnedVillage,
  errors: errors.slice(0, 10),
}
console.log(JSON.stringify(result, null, 2))
await browser.close()
clearTimeout(watchdog)

let failed = false
if (!cavePrompt) {
  console.error('FAIL: no Enter cave prompt at mouth')
  failed = true
}
if (!/cold draft|Finish every lesson/i.test(sealedText)) {
  console.error('FAIL: sealed gate message missing')
  failed = true
}
if (!unlockOk) {
  console.error('FAIL: __cqUnlockLessons not available')
  failed = true
}
if (afterUnlock.mastersDone < 4) {
  console.error('FAIL: smoke-unlock did not mark lessons done')
  failed = true
}
if (!enteredCave) {
  console.error('FAIL: did not enter nil-cave after unlock')
  failed = true
}
if (!returnedVillage) {
  console.error('FAIL: did not return to village from cave')
  failed = true
}
if (failed) process.exit(1)
console.log('Cave E2E smoke OK')
