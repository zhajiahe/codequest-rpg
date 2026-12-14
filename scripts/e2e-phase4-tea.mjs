import assert from 'node:assert/strict'

// Continue from the restored orchard checkpoint, at the tea house on touch.
export async function verifyTea(page, { tap, logStep }) {
  const tea = page.locator('[data-action=start-side][data-quest-id="quest.sakura.tea-delivery"]')
  const closed = () => page.locator('.cq-sakura-panel').waitFor({ state: 'detached' })
  await tap(page.locator('.cq-touch-action'))
  await tea.waitFor()
  assert.equal(await page.locator('[data-action=start-side]').count(), 1)
  await tap(tea)
  await tap(page.locator('[data-choice-id=tea-east]'))
  await page.locator('.cq-feedback-card.wrong').waitFor()
  await tap(page.locator('[data-choice-id=tea-west]'))
  const finish = page.locator('[data-scene="quest.side.complete"]')
  await finish.waitFor()
  assert.match(await finish.innerText(), /苹果茶/)
  const attempts = await page.evaluate(() => JSON.parse(localStorage.getItem('codequest-learning-profile')).evidenceLog
    .filter(e => e.activityId === 'act.sakura.tea-delivery' && e.evidenceKind !== 'exposure').slice(-2))
  assert.deepEqual(attempts.map(e => e.evidenceKind), ['incorrect', 'assisted_correct'])
  assert.notEqual(attempts[0].activityInstanceId, attempts[1].activityInstanceId)
  await tap(finish.locator('[data-action=explore]:enabled'))
  await closed()
  await tap(page.locator('.cq-touch-action'))
  await page.locator('[data-line-id="line.tea.welcome"]').waitFor()
  assert.equal(await tea.count(), 0)
  assert.equal(await page.locator('[data-action=start-review]').count(), 1)
  await tap(page.locator('[data-action=close]'))
  await closed()
  logStep('phase4-tea-retry-delivery-revisit')
}
