import assert from 'node:assert/strict'

// Continue the same real touch playthrough at Kenji after closing the tea summary.
export async function verifyFestival(page, { tap, logStep }) {
  const history = () => page.evaluate(() =>
    JSON.parse(localStorage.getItem('codequest-learning-profile')).evidenceLog
      .filter(e => e.evidenceKind !== 'exposure'))
  const before = await history()
  assert.ok(before.some(e => e.activityId === 'act.sakura.tea-delivery' && e.outcome === 'correct'))
  const start = page.locator('[data-action="start-side"][data-quest-id="quest.sakura.festival-prep"]')
  await tap(page.locator('.cq-touch-action'))
  await start.waitFor()
  assert.match(await start.innerText(), /N4/)
  await tap(start)
  const late = page.locator('[data-choice-id="chairs-later"]')
  await late.waitFor()
  await tap(late)
  await page.locator('.cq-feedback-card.wrong').waitFor()
  await tap(page.locator('[data-choice-id="chairs-ready"]'))
  await page.locator('[data-scene="quest.side.complete"]').waitFor()
  const after = await history()
  assert.deepEqual(after.slice(0, before.length), before)
  const festival = after.filter(e => e.activityId === 'act.sakura.festival-prep')
  assert.deepEqual(festival.map(e => e.outcome), ['incorrect', 'correct'])
  assert.ok(festival.every(e => e.knowledgePointIds.includes('jp.n4.grammar.te-oku')))
  await tap(page.locator('[data-action=explore]:enabled'))
  await page.locator('.cq-sakura-panel').waitFor({ state: 'detached' })
  await page.reload({ waitUntil: 'domcontentloaded' })
  const resume = page.locator('.cq-title button:not(.cq-primary)')
  await resume.waitFor()
  await tap(resume)
  await page.locator('.cq-objectives').waitFor()
  assert.deepEqual(await history(), after)
  logStep('phase4-n4-festival-retry-reload')
}
