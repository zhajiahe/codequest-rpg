import assert from 'node:assert/strict'

// Continue the fresh-player path. No profile injection, clock overrides or teleports.
export async function verifyParcel(page, { openNpcPanel, readUi, logStep }) {
  const click = selector => page.locator(selector).click()
  const finish = async () => {
    await click('[data-mode=complete] [data-action=explore]:enabled')
    await page.locator('.cq-sakura-panel').waitFor({ state: 'detached' })
  }
  const attempts = () => page.evaluate(() => JSON.parse(localStorage.getItem('codequest-learning-profile'))
    .evidenceLog.filter(e => e.activityId === 'act.sakura.parcel-route' && e.evidenceKind !== 'exposure')
    .map(e => e.evidenceKind))
  await page.setViewportSize({ width: 1280, height: 800 })
  await openNpcPanel(page, 'npc-sakura-kenji', /健司/)
  await click('[data-action=start-review]')
  await click('[data-choice-id=change-200]')
  await click('[data-choice-id=dir-east]')
  const transferCount = async () => {
    const text = await page.getByTestId('transfer-activities').innerText()
    assert.match(text, /换场景运用：\d+ 项/)
    return Number(text.match(/\d+/)[0])
  }
  const baseline = await transferCount()
  await finish()
  const { wallet, bag } = (await readUi(page)).badges
  const shop = async () => {
    await openNpcPanel(page, 'npc-sakura-shopkeeper', /佐藤/)
    const offer = page.locator('[data-action=start-parcel]')
    assert.match(await offer.innerText(), /可提前练习.*下次复习/)
    await offer.click()
    await click('[data-choice-id=parcel-north]')
    assert.equal(await transferCount(), baseline + 1, 'Only the first parcel adds a transfer activity')
    await finish()
    const badges = (await readUi(page)).badges
    assert.equal(badges.wallet, wallet)
    assert.equal(badges.bag, bag)
  }
  await shop()
  assert.deepEqual(await attempts(), ['transfer'])
  await page.reload({ waitUntil: 'domcontentloaded' })
  await click('.cq-title [data-action=continue]')
  await page.locator('.cq-objectives').waitFor()
  assert.deepEqual(await attempts(), ['transfer'])
  await shop()
  assert.deepEqual(await attempts(), ['transfer', 'independent_correct'])
  logStep('phase5-kenji-to-shop-transfer-reload-practice')
}
