import assert from 'node:assert/strict'

// Two fresh contexts: same weather, only the Japanese notice's destination differs.
export async function checkRoute(page, destination, { baseOrigin, openNpcPanel, closePanel, logStep }) {
  await page.goto(baseOrigin + '/?pack=jp-sakura-village&deliveryReview=rain&deliveryDestination=' + destination, {
    waitUntil: 'domcontentloaded', timeout: 60000,
  })
  await page.waitForSelector('.cq-objectives', { timeout: 45000 })
  const board = ['obj-sakura-notice', /告示牌/]
  const east = ['npc-sakura-shopkeeper', /佐藤/]
  const west = ['npc-sakura-kenji', /健司/]
  const [right, wrong] = destination === 'west' ? [west, east] : [east, west]
  const place = destination === 'west' ? /西の茶屋/ : /東の店/
  const panel = page.locator('.cq-sakura-panel')
  const assertLine = expected => panel.locator('.cq-jp-text').filter({ hasText: expected }).first().waitFor()
  const objective = label => page.locator('.cq-objective').filter({ hasText: label }).waitFor()
  const observe = async ([id, prompt], scene, expected) => {
    const ui = await openNpcPanel(page, id, prompt)
    assert.equal(ui.panelScene, 'review.delivery.' + scene)
    await assertLine(expected)
  }
  await observe(board, 'board', destination === 'west' ? /雨.*西の茶屋/ : /雨.*東の店/)
  await closePanel(page)
  await observe(wrong, 'contact', /どうしましたか/)
  await panel.locator('[data-choice-id=ask]').click()
  await assertLine(place)
  await closePanel(page)
  await objective('包裹 ×1')
  await observe(wrong, 'contact', /どうしましたか/)
  await panel.locator('[data-choice-id=deliver]').click()
  await assertLine(/ここではありません/)
  await closePanel(page)
  await objective('包裹 ×1')
  await observe(right, 'contact', /どうしましたか/)
  await closePanel(page)
  await objective('包裹 ×1') // merely reaching and speaking to the recipient is not enough
  await observe(right, 'contact', /どうしましたか/)
  await panel.locator('[data-choice-id=deliver]').click()
  await assertLine(/ありがとう/)
  await closePanel(page)
  await objective('纪念章 ×1')
  await observe(right, 'again', /終わりました/)
  assert.equal(await panel.locator('[data-choice-id=deliver]').count(), 0)
  await closePanel(page)
  assert.ok(await page.evaluate(() => ['codequest-save-jp-sakura-village', 'codequest-learning-profile']
    .every(key => localStorage.getItem(key) === null)))
  logStep('review-explicit-delivery-rain-' + destination)
}
