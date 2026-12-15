import assert from 'node:assert/strict'

// Run on an isolated browser context for each weather, never the player's origin.
export async function checkRoute(page, weather, { baseOrigin, openNpcPanel, closePanel, logStep }) {
  await page.goto(baseOrigin + '/?pack=jp-sakura-village&deliveryReview=' + weather, {
    waitUntil: 'domcontentloaded', timeout: 60000,
  })
  await page.waitForSelector('.cq-objectives', { timeout: 45000 })
  const board = ['obj-sakura-notice', /告示牌/]
  const east = ['npc-sakura-shopkeeper', /佐藤/]
  const west = ['npc-sakura-kenji', /健司/]
  const [right, wrong] = weather === 'rain' ? [west, east] : [east, west]
  const destination = weather === 'rain' ? /西の茶屋/ : /東の店/
  async function visit([id, prompt], scene, expected) {
    const ui = await openNpcPanel(page, id, prompt)
    assert.equal(ui.panelScene, 'review.delivery.' + scene)
    assert.match(await page.locator('.cq-sakura-panel .cq-jp-text').first().innerText(), expected)
    await closePanel(page)
  }
  await visit(board, 'board', destination)
  await visit(wrong, 'lost', destination)
  await page.locator('.cq-objective').filter({ hasText: '包裹 ×1' }).waitFor()
  await visit(right, 'arrival', /ありがとう/)
  await page.locator('.cq-objective').filter({ hasText: '纪念章 ×1' }).waitFor()
  await visit(right, 'again', /終わりました/)
  assert.ok(await page.evaluate(() => ['codequest-save-jp-sakura-village', 'codequest-learning-profile']
    .every(key => localStorage.getItem(key) === null)))
  logStep('review-route-recovery-' + weather)
}
