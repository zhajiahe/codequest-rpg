// Called after the *actual* Sakura epilogue. Never set a game flag, profile or save.
// Chromium composition and speech callbacks exercise integration, not an OS IME or voice.
import assert from 'node:assert/strict'
import path from 'node:path'

const activity = 'act.sakura.orchard-order'
const order = 'りんごを二つお願いします。'
const wrong = 'りんごを三つください。'
const variant = 'リンゴを２つください！'

async function evidence(page) {
  return page.evaluate(id =>
    JSON.parse(localStorage.getItem('codequest-learning-profile')).evidenceLog
      .filter(e => e.activityId === id && e.evidenceKind !== 'exposure'), activity)
}

async function speechDouble(page, fail) {
  await page.evaluate(({ fail, order }) => {
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      configurable: true, value: class { constructor(text) { this.text = text } },
    })
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => [{ lang: 'ja-JP', localService: true }],
        cancel() {},
        speak(line) {
          this.called = line.lang === 'ja-JP' && line.text === order
          queueMicrotask(() => {
            if (fail) return line.onerror()
            line.onstart()
            line.onend()
          })
        },
      },
    })
  }, { fail, order })
}

// CDP operates on the focused editor, including real browser-generated composition
// events. Candidate keys themselves are synthetic and have no OS candidate window.
async function compose(cdp, field, submit, answer) {
  const preedit = text => cdp.send('Input.imeSetComposition', {
    text, selectionStart: text.length, selectionEnd: text.length,
  })
  await preedit('りん')
  assert.equal(await field.inputValue(), 'りん')
  assert.ok(await submit.isDisabled())
  for (const key of [' ', 'ArrowDown', 'Escape']) {
    await field.dispatchEvent('keydown', { key, isComposing: true, bubbles: true })
    await field.dispatchEvent('keyup', { key, isComposing: true, bubbles: true })
  }
  await preedit('')
  assert.equal(await field.inputValue(), '')
  assert.ok(await submit.isDisabled())
  await preedit(answer)
  await field.dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })
  await cdp.send('Input.insertText', { text: answer })
  await field.press('Enter')
  assert.equal(await field.inputValue(), answer)
  assert.ok(await submit.isEnabled())
}

export async function verifyLanguage(page, { openNpcPanel, readUi, logStep, resultsDir }) {
  const cdp = await page.context().newCDPSession(page)
  const play = page.getByTestId('jp-play')
  const input = page.getByTestId('jp-input')
  const submit = page.getByTestId('jp-submit')
  const start = page.locator('[data-action=start-language]')
  const complete = page.locator('[data-scene="quest.language.complete"]')
  const explore = page.locator('[data-action=explore]:enabled')
  const status = value => page.locator(`[data-testid=jp-audio-status][data-status=${value}]`).waitFor()
  const position = async () => {
    const { x, y } = await readUi(page)
    return [x, y]
  }

  await openNpcPanel(page, 'npc-sakura-kenji', /健司/)
  await speechDouble(page, true)
  await start.click()
  await status('pending')
  assert.ok(await submit.isDisabled())
  await play.click()
  await status('fallback')
  assert.ok(await page.evaluate(() => speechSynthesis.called), 'Expected a Japanese playback attempt')
  assert.equal(await page.getByTestId('jp-text').innerText(), order)
  const initial = await position()
  await input.click()
  await compose(cdp, input, submit, wrong)
  assert.deepEqual(await position(), initial)
  assert.deepEqual(await evidence(page), [])
  await submit.click()
  await page.locator('.cq-feedback-card.wrong').waitFor()
  await page.locator('[data-testid=jp-input]:focus').waitFor()
  assert.equal(await input.inputValue(), wrong, 'Retry preserves the player’s original draft')
  await input.fill(order)
  await submit.click()
  await page.getByText(/物品和数量都对。.*お願いします.*ください/).waitFor()
  assert.equal(await input.inputValue(), order)
  await input.fill(variant)
  await input.evaluate(el => {
    // Record actions at the real UI boundary; this never modifies the game.
    window.__cqOrderClickTrace = []
    document.addEventListener('click', ev => {
      window.__cqOrderClickTrace.push(ev.target.closest('[data-action]')?.dataset.action ?? '')
    }, { capture: true })
  })
  await submit.click({ clickCount: 2 })
  logStep('phase3-order-double-click', { actions: await page.evaluate(() => window.__cqOrderClickTrace) })
  await complete.waitFor()
  const first = await evidence(page)
  const attempts = first.filter(e => e.ability === 'expression')
  assert.deepEqual(attempts.map(e => e.rawInput), [wrong, order, variant])
  assert.deepEqual(attempts.map(e => e.evidenceKind), ['incorrect', 'incorrect', 'assisted_correct'])
  assert.ok(first.some(e => e.ability === 'reading'))
  assert.ok(!first.some(e => e.ability === 'listening'))
  logStep('phase3-fallback-retry-composition')
  await explore.click()
  await page.locator('.cq-sakura-panel').waitFor({ state: 'detached' })

  // Preserve the live character position; switch the same page to narrow touch.
  await page.setViewportSize({ width: 390, height: 844 })
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true })
  const tap = async locator => {
    await locator.scrollIntoViewIfNeeded()
    const box = await locator.boundingBox()
    assert.ok(box)
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    assert.ok(x > 0 && x < 390 && y > 0 && y < 844, 'Control outside touch viewport')
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await speechDouble(page, false)
  await tap(page.locator('.cq-touch-action'))
  await tap(start)
  await status('pending')
  await tap(play)
  await status('played')
  assert.ok(await page.evaluate(() => speechSynthesis.called))
  assert.equal(await page.getByTestId('jp-text').count(), 0)
  await tap(input)
  await compose(cdp, input, submit, 'りんごを二つください。')
  await page.screenshot({ path: path.join(resultsDir, 'phase3-touch.png') })
  await tap(submit)
  await complete.waitFor()
  const all = await evidence(page)
  const additional = all.slice(first.length)
  assert.equal(additional.filter(e => e.ability === 'expression').length, 1)
  assert.ok(additional.some(e => e.ability === 'listening' && e.evidenceKind === 'independent_correct'))
  assert.ok(!all.some(e => e.evidenceKind === 'spaced_recall'))
  await tap(explore)
  await page.locator('.cq-sakura-panel').waitFor({ state: 'detached' })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.cq-title [data-action=continue]').waitFor()
  await tap(page.locator('.cq-title [data-action=continue]'))
  await page.locator('.cq-objectives').waitFor()
  assert.deepEqual(await evidence(page), all)
  logStep('phase3-touch-played-reload', { simulatedSpeech: true, simulatedIME: true })
  const { verifyTea } = await import('./e2e-phase4-tea.mjs')
  await verifyTea(page, { tap, logStep })
  const { verifyFestival } = await import('./e2e-phase4-n4.mjs')
  await verifyFestival(page, { tap, logStep })
  await cdp.detach()
}
