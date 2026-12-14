/**
 * Real-path Playwright E2E for Phase 2: Core Domain & Save (`jp-sakura-village`).
 *
 * Verifies in live browser without debug hooks:
 *   1. Committed Phase 1 v1 save migration (`codequest-prototype-save-jp-sakura-village` ->
 *      `codequest-save-jp-sakura-village` + `codequest-learning-profile`) and Continue restore.
 *   2. Main quest completion -> Kenji revisit -> Review quest (`quest.sakura.village-review`)
 *      reusing `act.sakura.change-check` + `act.sakura.direction-review` -> records independent practice, not spaced recall
 *      evidence without rolling back main story or duplicating `item.sakura_mochi`.
 *   3. New Game resets game progress (`0円`, empty bag) while `codequest-learning-profile`
 *      retains all historical evidence & KPs.
 *   4. Future-version (`cqSaveSchema: 99`) and corrupted saves are rejected safely on TitleScreen
 *      while preserving raw `localStorage` data byte-for-byte.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { TiledParser } from '@canvasengine/tiled'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const tiledDir = path.join(root, 'src', 'tiled')
const baseOrigin = (process.env.CQ_ORIGIN || 'http://localhost:5173').replace(/\/$/, '')
const packId = 'jp-sakura-village'
const primarySaveKey = `codequest-save-${packId}`
const legacySaveKey = `codequest-prototype-save-${packId}`
const learningKey = 'codequest-learning-profile'
const resultsDir = path.join(root, 'test-results', 'e2e')
fs.mkdirSync(resultsDir, { recursive: true })

const manifest = JSON.parse(
  fs.readFileSync(
    path.join(root, 'packages', 'content', 'packs', packId, 'manifest.json'),
    'utf8'
  )
)
const v1MidQuestFixtureRaw = fs.readFileSync(
  path.join(root, 'tests', 'fixtures', 'saves', 'jp-sakura-village-v1-mid-quest.json'),
  'utf8'
)

const DEFAULT_WATCHDOG_MS = 480_000
const envWatchdogMs = Number(process.env.CQ_E2E_WATCHDOG_MS)
const watchdogMs =
  Number.isFinite(envWatchdogMs) && envWatchdogMs > 0
    ? Math.floor(envWatchdogMs)
    : DEFAULT_WATCHDOG_MS

let activeBrowser = null
let activePage = null
let watchdogTriggered = false
const trace = []
const pageErrors = []

function logStep(step, detail = {}) {
  trace.push({ t: new Date().toISOString(), step, ...detail })
  const extra = Object.keys(detail).length ? JSON.stringify(detail) : ''
  console.log(`[e2e:phase2] #${trace.length} ${step} ${extra}`)
}

const watchdog = setTimeout(async () => {
  watchdogTriggered = true
  console.error(`FAIL: phase2 E2E watchdog timeout (${Math.round(watchdogMs / 1000)}s)`)
  try {
    if (activePage) {
      await activePage.screenshot({ path: path.join(resultsDir, 'phase2-timeout.png'), fullPage: true })
    }
  } catch {
    /* ignore */
  }
  try {
    if (activeBrowser) await activeBrowser.close()
  } catch {
    /* ignore */
  }
  process.exit(2)
}, watchdogMs)
watchdog.unref?.()

// ---- Tiled collision grid + Dijkstra navigation ----
function loadCollisionTileIds() {
  const source = fs.readFileSync(path.join(tiledDir, '[Base]BaseChip_pipo.tsx'), 'utf8')
  const ids = new Set()
  for (const match of source.matchAll(/<tile id="(\d+)">([\s\S]*?)<\/tile>/g)) {
    if (/name="collision"[^>]*value="true"/.test(match[2])) ids.add(Number(match[1]))
  }
  return ids
}
const blockedTileIds = loadCollisionTileIds()

function loadMap(tiledId) {
  const parsed = new TiledParser(
    fs.readFileSync(path.join(tiledDir, `${tiledId}.tmx`), 'utf8')
  ).parseMap()
  const width = Number(parsed.width)
  const height = Number(parsed.height)
  const tw = Number(parsed.tilewidth ?? parsed.tileWidth ?? 32)
  const th = Number(parsed.tileheight ?? parsed.tileHeight ?? 32)
  const layers = parsed.layers.filter((l) => l.type === 'tilelayer')
  const blocked = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x
      for (const layer of layers) {
        const clean = Number(layer.data?.[idx] ?? 0) & 0x1fffffff
        if (clean > 0 && blockedTileIds.has(clean - 1)) {
          blocked[idx] = 1
          break
        }
      }
    }
  }
  return { width, height, tw, th, blocked }
}
const villageMap = loadMap('sakura-village')

function findWaypoints(map, fromPx, toPx) {
  const start = {
    x: Math.max(1, Math.min(map.width - 2, Math.round(fromPx.x / map.tw))),
    y: Math.max(1, Math.min(map.height - 2, Math.round(fromPx.y / map.th))),
  }
  const goal = {
    x: Math.max(1, Math.min(map.width - 2, Math.round(toPx.x / map.tw))),
    y: Math.max(1, Math.min(map.height - 2, Math.round(toPx.y / map.th))),
  }
  const total = map.width * map.height
  const dist = new Int32Array(total).fill(-1)
  const prev = new Int32Array(total).fill(-1)
  const sIdx = start.y * map.width + start.x
  const gIdx = goal.y * map.width + goal.x
  dist[sIdx] = 0
  const queue = [sIdx]
  let qi = 0
  let reached = -1
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]
  while (qi < queue.length) {
    const cur = queue[qi++]
    const cx = cur % map.width
    const cy = Math.floor(cur / map.width)
    if (cur === gIdx || Math.abs(cx - goal.x) + Math.abs(cy - goal.y) <= 1) {
      reached = cur
      break
    }
    for (const [dx, dy] of dirs) {
      const nx = cx + dx
      const ny = cy + dy
      if (nx < 1 || ny < 1 || nx >= map.width - 1 || ny >= map.height - 1) continue
      const nIdx = ny * map.width + nx
      if (dist[nIdx] !== -1) continue
      if (map.blocked[nIdx] && nIdx !== gIdx) continue
      dist[nIdx] = dist[cur] + 1
      prev[nIdx] = cur
      queue.push(nIdx)
    }
  }
  if (reached === -1) throw new Error(`No path from (${start.x},${start.y}) to (${goal.x},${goal.y})`)
  const cells = []
  for (let cur = reached; cur !== -1; cur = prev[cur]) {
    cells.push({ x: cur % map.width, y: Math.floor(cur / map.width) })
  }
  cells.reverse()
  const segments = []
  for (let i = 1; i < cells.length; i++) {
    const dx = cells[i].x - cells[i - 1].x
    const dy = cells[i].y - cells[i - 1].y
    const dir = dx > 0 ? 'ArrowRight' : dx < 0 ? 'ArrowLeft' : dy > 0 ? 'ArrowDown' : 'ArrowUp'
    const goalPx = { x: cells[i].x * map.tw, y: cells[i].y * map.th }
    if (segments.length && segments[segments.length - 1].dir === dir) {
      segments[segments.length - 1].to = goalPx
    } else {
      segments.push({ dir, to: goalPx })
    }
  }
  return segments
}

async function waitFrames(page, n = 4) {
  await page.evaluate(
    (count) =>
      new Promise((resolve) => {
        let i = 0
        const tick = () => (++i >= count ? resolve() : requestAnimationFrame(tick))
        requestAnimationFrame(tick)
      }),
    n
  )
}

async function readUi(page) {
  return page.evaluate(() => {
    const hud = document.querySelector('.cq-hud')
    const promptEl = document.querySelector('.cq-prompt-hint')
    const panel = document.querySelector('.cq-sakura-panel')
    const badges = Object.fromEntries(
      [...document.querySelectorAll('.cq-status-badge')].map((el) => [
        el.getAttribute('data-badge-id') || '',
        el.textContent?.trim() || '',
      ])
    )
    const objectives = [...document.querySelectorAll('.cq-objective')].map((li) => ({
      text: li.textContent?.trim() || '',
      done: li.classList.contains('done'),
    }))
    return {
      x: Number(hud?.getAttribute('data-x') ?? -1),
      y: Number(hud?.getAttribute('data-y') ?? -1),
      stage: hud?.getAttribute('data-tier') || '',
      promptVisible: Boolean(promptEl),
      promptText: promptEl?.textContent?.replace(/\s+/g, ' ').trim() || '',
      panelOpen: Boolean(panel),
      panelScene: panel?.getAttribute('data-scene') || '',
      panelMode: panel?.getAttribute('data-mode') || '',
      badges,
      objectives,
    }
  })
}

async function focusCanvas(page) {
  await page.locator('canvas').first().click({ position: { x: 400, y: 225 }, force: true, timeout: 3000 }).catch(() => {})
}

function anchorFor(id) {
  const ev = manifest.events.find((e) => e.id === id)
  if (!ev) throw new Error(`Missing manifest event ${id}`)
  return { x: ev.x, y: ev.y }
}

async function holdDirFrames(page, dir, frames) {
  await focusCanvas(page)
  await page.keyboard.down(dir)
  await waitFrames(page, frames)
  await page.keyboard.up(dir)
  await page.waitForTimeout(180)
}

async function walkToNpc(page, npcId, promptRegex) {
  const target = anchorFor(npcId)
  let state = await readUi(page)
  if (state.promptVisible && promptRegex.test(state.promptText)) return state

  let waypoints = findWaypoints(villageMap, { x: state.x, y: state.y }, target).map((s) => s.to)
  let wpIdx = 0
  let stuckCount = 0
  let pxPerFrame = 18
  for (let burst = 0; burst < 70 && wpIdx < waypoints.length; burst++) {
    const wp = waypoints[wpIdx]
    const dx = wp.x - state.x
    const dy = wp.y - state.y
    const tol = wpIdx === waypoints.length - 1 ? 18 : 22
    if (Math.abs(dx) <= tol && Math.abs(dy) <= tol) {
      wpIdx++
      stuckCount = 0
      continue
    }
    const dir =
      Math.abs(dx) >= Math.abs(dy)
        ? dx > 0 ? 'ArrowRight' : 'ArrowLeft'
        : dy > 0 ? 'ArrowDown' : 'ArrowUp'
    const distPx = Math.abs(dx) >= Math.abs(dy) ? Math.abs(dx) : Math.abs(dy)
    const frames = Math.min(12, Math.max(1, Math.round(distPx / pxPerFrame)))
    const prevX = state.x
    const prevY = state.y
    await holdDirFrames(page, dir, frames)
    state = await readUi(page)
    if (state.promptVisible && promptRegex.test(state.promptText)) return state

    const moved = Math.hypot(state.x - prevX, state.y - prevY)
    if (moved >= 4) {
      pxPerFrame = Math.max(3, Math.min(48, pxPerFrame * 0.4 + (moved / frames) * 0.6))
    }
    if (moved < 2) {
      stuckCount++
      const nudgeDir =
        dir === 'ArrowLeft' || dir === 'ArrowRight'
          ? stuckCount % 2 === 1 ? 'ArrowDown' : 'ArrowUp'
          : stuckCount % 2 === 1 ? 'ArrowRight' : 'ArrowLeft'
      await holdDirFrames(page, nudgeDir, 5)
      state = await readUi(page)
      if (state.promptVisible && promptRegex.test(state.promptText)) return state
      if (stuckCount >= 3) {
        waypoints = findWaypoints(villageMap, { x: state.x, y: state.y }, target).map((s) => s.to)
        wpIdx = 0
        stuckCount = 0
      }
    } else {
      stuckCount = 0
    }
  }
  for (const dir of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
    await holdDirFrames(page, dir, 3)
    state = await readUi(page)
    if (state.promptVisible && promptRegex.test(state.promptText)) return state
  }
  throw new Error(`Failed to reach ${npcId} (pos=${state.x},${state.y}, prompt="${state.promptText}")`)
}

async function tapAction(page, key = 'Space') {
  await focusCanvas(page)
  await page.keyboard.down(key)
  await waitFrames(page, 2)
  await page.keyboard.up(key)
  await waitFrames(page, 3)
  await page.waitForTimeout(180)
}

async function openNpcPanel(page, npcId, promptRegex) {
  await walkToNpc(page, npcId, promptRegex)
  const target = anchorFor(npcId)
  for (let i = 0; i < 6; i++) {
    await tapAction(page, 'Space')
    const ui = await readUi(page)
    if (ui.panelOpen) return ui
    const dx = target.x - ui.x
    const dy = target.y - ui.y
    const dir =
      Math.abs(dx) >= Math.abs(dy)
        ? dx >= 0
          ? 'ArrowRight'
          : 'ArrowLeft'
        : dy >= 0
          ? 'ArrowDown'
          : 'ArrowUp'
    await holdDirFrames(page, dir, 3)
  }
  await page.waitForSelector('.cq-sakura-panel', { timeout: 4000 })
  return await readUi(page)
}

async function closePanel(page) {
  await page.locator('.cq-sakura-panel [data-action="close"]').click()
  await page.waitForSelector('.cq-sakura-panel', { state: 'detached', timeout: 10000 })
  await waitFrames(page, 4)
}

// ---- Main Phase 2 Browser E2E ----
const browser = await chromium.launch({
  headless: true,
  args: [
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
  ],
})
activeBrowser = browser

try {
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } })
  activePage = page
  page.setDefaultTimeout(20000)
  page.on('pageerror', (err) => pageErrors.push(String(err)))

  // 1. Seed v1 committed fixture into legacy prototype key and verify migration on Continue
  await page.goto(`${baseOrigin}/?pack=${packId}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.evaluate(
    ({ legacyKey, rawFixture }) => {
      localStorage.clear()
      sessionStorage.clear()
      localStorage.setItem(legacyKey, rawFixture)
    },
    { legacyKey: legacySaveKey, rawFixture: v1MidQuestFixtureRaw }
  )
  await page.goto(`${baseOrigin}/?pack=${packId}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForSelector('.cq-title', { timeout: 45000 })
  const continueBtn = page.locator('.cq-title button:not(.cq-primary)')
  if (await continueBtn.isDisabled()) {
    throw new Error('Continue button disabled despite valid v1 save fixture')
  }
  await continueBtn.click()
  await page.waitForSelector('.cq-objectives', { timeout: 20000 })
  await waitFrames(page, 6)

  let ui = await readUi(page)
  if (!ui.badges.wallet?.includes('200円') || !ui.badges.bag?.includes('りんご ×3')) {
    throw new Error(`v1 migration failed to restore wallet/bag: ${JSON.stringify(ui.badges)}`)
  }
  const migratedStorage = await page.evaluate(
    ({ primarySaveKey, learningKey }) => ({
      primary: localStorage.getItem(primarySaveKey),
      learning: JSON.parse(localStorage.getItem(learningKey) || 'null'),
    }),
    { primarySaveKey, learningKey }
  )
  if (!migratedStorage.primary || !migratedStorage.learning?.evidenceLog?.length) {
    throw new Error('v1 migration did not populate primary save & learning profile')
  }
  logStep('v1-migration-verified', {
    badges: ui.badges,
    migratedEvidence: migratedStorage.learning.evidenceLog.length,
  })

  // 2. Finish main quest (Hanako -> Kenji), then run Review Quest at Kenji
  ui = await openNpcPanel(page, 'npc-sakura-hanako', /花子/)
  if (ui.panelScene !== 'quest.change') throw new Error(`Expected quest.change, got ${ui.panelScene}`)
  await page.locator('[data-choice-id="change-200"]').click()
  await page.waitForSelector('[data-scene="quest.change.done"]', { timeout: 10000 })
  await closePanel(page)

  ui = await openNpcPanel(page, 'npc-sakura-kenji', /健司/)
  if (ui.panelScene !== 'quest.epilogue') throw new Error(`Expected quest.epilogue, got ${ui.panelScene}`)
  await page.locator('[data-choice-id="epi-thanks"]').click()
  await page.waitForSelector('[data-mode="complete"]', { timeout: 10000 })
  await page.locator('[data-action="explore"]').click()
  await page.waitForSelector('.cq-sakura-panel', { state: 'detached', timeout: 10000 })
  await waitFrames(page, 4)

  const evidenceBeforeReview = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k) || '{}').evidenceLog?.length || 0,
    learningKey
  )

  // Re-interact with Kenji to launch Review Quest
  ui = await openNpcPanel(page, 'npc-sakura-kenji', /健司/)
  if (ui.panelScene !== 'scene.epilogue.revisit') {
    throw new Error(`Expected scene.epilogue.revisit, got ${ui.panelScene}`)
  }
  const reviewBtn = page.locator('[data-action="start-review"]')
  await reviewBtn.waitFor({ state: 'visible', timeout: 5000 })
  await reviewBtn.click()
  await page.waitForSelector('[data-scene="quest.review.act.sakura.change-check"]', { timeout: 10000 })
  await page.screenshot({ path: path.join(resultsDir, 'phase2-review.png'), fullPage: true })
  await page.locator('[data-choice-id="change-200"]').click()
  await page.waitForSelector('[data-scene="quest.review.act.sakura.direction-review"]', { timeout: 10000 })
  await page.locator('[data-choice-id="dir-east"]').click()
  await page.waitForSelector('[data-scene="quest.review.complete"]', { timeout: 10000 })
  await page.locator('[data-action="explore"]').click()
  await page.waitForSelector('.cq-sakura-panel', { state: 'detached', timeout: 10000 })
  await waitFrames(page, 4)

  const postReviewCheck = await page.evaluate(
    ({ primarySaveKey, learningKey }) => {
      const slots = JSON.parse(localStorage.getItem(primarySaveKey) || '[]')
      const snap = JSON.parse(slots[0].snapshot)
      const game = JSON.parse(snap.variables.cq_situational_state)
      const learning = JSON.parse(localStorage.getItem(learningKey) || '{}')
      return { game, learning }
    },
    { primarySaveKey, learningKey }
  )
  if (postReviewCheck.learning.evidenceLog.length <= evidenceBeforeReview) {
    throw new Error('Review quest did not append new learning evidence')
  }
  const reviewEvidence = postReviewCheck.learning.evidenceLog.slice(evidenceBeforeReview)
  if (!reviewEvidence.some((e) =>
    e.activityId === 'act.sakura.change-check' && e.evidenceKind === 'independent_correct'
  )) {
    throw new Error('Expected new independent practice evidence from the reused review activity')
  }
  if (reviewEvidence.some((e) => e.evidenceKind === 'spaced_recall')) {
    throw new Error('An immediate review must not count as spaced recall')
  }
  if (
    !postReviewCheck.game.errand.completed ||
    postReviewCheck.game.claimedRewardIds.length !== 1 ||
    postReviewCheck.game.quests['quest.sakura.village-review'].completedCount !== 1
  ) {
    throw new Error(`Review quest corrupted main/reward state: ${JSON.stringify(postReviewCheck.game)}`)
  }
  logStep('review-quest-verified', {
    evidenceAfter: postReviewCheck.learning.evidenceLog.length,
    reviewCount: postReviewCheck.game.quests['quest.sakura.village-review'].completedCount,
  })

  // 3. Reload -> verify TitleScreen shows preserved learning profile -> click New Game -> learning preserved!
  await page.goto(`${baseOrigin}/?pack=${packId}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForSelector('.cq-title', { timeout: 45000 })
  const noteText = await page.locator('.cq-prototype-note').innerText()
  if (!noteText.includes('独立学习档案')) {
    throw new Error(`Expected preserved learning profile indicator on TitleScreen, got: ${noteText}`)
  }
  await page.screenshot({ path: path.join(resultsDir, 'phase2-title-preserved.png'), fullPage: true })
  const evidenceBeforeNewGame = postReviewCheck.learning.evidenceLog.length

  await page.locator('.cq-title button.cq-primary').click()
  await page.waitForSelector('.cq-objectives', { timeout: 20000 })
  await waitFrames(page, 6)
  ui = await readUi(page)
  if (!ui.badges.wallet?.includes('0円') || !ui.badges.bag?.includes('空')) {
    throw new Error(`New Game failed to reset game state: ${JSON.stringify(ui.badges)}`)
  }
  const evidenceAfterNewGame = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k) || '{}').evidenceLog?.length || 0,
    learningKey
  )
  if (evidenceAfterNewGame < evidenceBeforeNewGame) {
    throw new Error(`New Game wiped learning evidence! before=${evidenceBeforeNewGame}, after=${evidenceAfterNewGame}`)
  }
  logStep('new-game-preserves-learning-verified', { evidenceAfterNewGame })

  // 4. Future version & corrupted save rejection preserves raw localStorage byte-for-byte
  const futurePayload = await page.evaluate((k) => {
    const slots = JSON.parse(localStorage.getItem(k) || '[]')
    const snap = JSON.parse(slots[0].snapshot)
    snap.cqSaveSchema = 99
    slots[0].snapshot = JSON.stringify(snap)
    const raw = JSON.stringify(slots)
    localStorage.setItem(k, raw)
    return raw
  }, primarySaveKey)

  await page.goto(`${baseOrigin}/?pack=${packId}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForSelector('.cq-title', { timeout: 45000 })
  if (!(await page.locator('.cq-title button:not(.cq-primary)').isDisabled())) {
    throw new Error('Continue must be disabled on unsupported future save')
  }
  const futureMsg = await page.locator('.cq-save-message').innerText()
  if (!futureMsg.includes('更高版本')) {
    throw new Error(`Expected future-version diagnostic message, got: ${futureMsg}`)
  }
  const rawAfterFuture = await page.evaluate((k) => localStorage.getItem(k), primarySaveKey)
  if (rawAfterFuture !== futurePayload) {
    throw new Error('Unsupported future save was modified or overwritten!')
  }
  await page.screenshot({ path: path.join(resultsDir, 'phase2-future-save-guard.png'), fullPage: true })

  const corruptedPayload = '{corrupted-save-json'
  await page.evaluate(
    ({ k, raw }) => localStorage.setItem(k, raw),
    { k: primarySaveKey, raw: corruptedPayload }
  )
  await page.goto(`${baseOrigin}/?pack=${packId}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForSelector('.cq-title', { timeout: 45000 })
  if (!(await page.locator('.cq-title button:not(.cq-primary)').isDisabled())) {
    throw new Error('Continue must be disabled on corrupted save')
  }
  const rawAfterCorrupt = await page.evaluate((k) => localStorage.getItem(k), primarySaveKey)
  if (rawAfterCorrupt !== corruptedPayload) {
    throw new Error('Corrupted save was modified or overwritten!')
  }
  const protection = page.waitForEvent('console', {
    predicate: (msg) => msg.text().includes('situational checkpoint save failed')
      && msg.text().includes('存档受保护'),
  })
  await page.locator('.cq-title button.cq-primary').click()
  await protection
  await page.locator('.cq-objectives').waitFor()
  const afterFreshRun = await page.evaluate(k => localStorage.getItem(k), primarySaveKey)
  if (afterFreshRun !== corruptedPayload) {
    throw new Error('New Game overwrote the original corrupted save')
  }
  logStep('future-and-corrupted-save-preservation-verified', { protectedAfterNewGame: true })

  console.log('PASS: Phase 2 Core Domain & Save real-path E2E (v1 migration, review practice evidence, new-game preservation, future/corrupted guard)')
  await browser.close()
  clearTimeout(watchdog)
  process.exit(0)
} catch (err) {
  if (watchdogTriggered) await new Promise(() => {})
  console.error('FAIL: phase2 E2E:', err?.message || err)
  if (activePage) {
    try {
      await activePage.screenshot({ path: path.join(resultsDir, 'phase2-failure.png'), fullPage: true })
    } catch {
      /* ignore */
    }
  }
  await browser.close()
  clearTimeout(watchdog)
  process.exit(1)
}
