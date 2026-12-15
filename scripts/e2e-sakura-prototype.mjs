/**
 * Real-path Playwright E2E for Phase 1 Japanese RPG Prototype (`jp-sakura-village`).
 *
 * Plays through the complete situational loop WITHOUT any debug unlock hooks:
 *   title → walk to village notice board (verify P5 progressive help defaults OFF,
 *   toggle all 4 help layers) → walk to Hanako (accept 500円 errand) → walk to
 *   Sato's shop → deliberate wrong-item purchase (みかん×3) → Hanako recoverable
 *   feedback → full 500円 refund → deliberate wrong-quantity purchase (りんご×2) →
 *   Hanako recoverable feedback → refund → correct purchase (りんご×3, 300円) →
 *   mid-quest reload & isolated prototype save verification → deliver to Hanako
 *   (recoverable wrong change → correct 200円 → receive さくらもち) → walk to
 *   Kenji (world reaction + polite response → Complete summary → free revisit) →
 *   mobile touch viewport (390×844, hasTouch: true) D-pad movement & layout check.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { TiledParser } from '@canvasengine/tiled'
import { exportMidQuest, restoreMidQuest } from './e2e-phase7-backup.mjs'
import { guardLocalNetwork } from './e2e-local-network.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const tiledDir = path.join(root, 'src', 'tiled')
const baseOrigin = (process.env.CQ_ORIGIN || 'http://localhost:5173').replace(/\/$/, '')
const packId = 'jp-sakura-village'
const localNetworkOnly = process.argv.includes('--local-network-only')
const blockedOrigins = new Set()
const primarySaveKey = `codequest-save-${packId}`
const learningProfileKey = 'codequest-learning-profile'
const resultsDir = path.join(root, 'test-results', 'e2e')
fs.mkdirSync(resultsDir, { recursive: true })

const manifest = JSON.parse(
  fs.readFileSync(
    path.join(root, 'packages', 'content', 'packs', packId, 'manifest.json'),
    'utf8'
  )
)

const DEFAULT_WATCHDOG_MS = 600_000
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
const consoleErrors = []

function logStep(step, detail = {}) {
  const entry = { t: new Date().toISOString(), step, ...detail }
  trace.push(entry)
  const extra = Object.keys(detail).length ? JSON.stringify(detail) : ''
  console.log(`[e2e:sakura] #${trace.length} ${step} ${extra}`)
}

async function writeDiagnostics(page, prefix, extra = {}) {
  try {
    await page.screenshot({
      path: path.join(resultsDir, `${prefix}.png`),
      fullPage: true,
    })
  } catch {
    /* ignore */
  }
  let ui = null
  let storageKeys = []
  try {
    ui = await readUi(page)
    storageKeys = await page.evaluate(() => Object.keys(localStorage))
  } catch {
    /* ignore */
  }
  fs.writeFileSync(
    path.join(resultsDir, `${prefix}-diagnostics.json`),
    `${JSON.stringify(
      {
        packId,
        timestamp: new Date().toISOString(),
        ui,
        storageKeys,
        pageErrors: pageErrors.slice(-20),
        consoleErrors: consoleErrors.slice(-20),
        trace,
        ...extra,
      },
      null,
      2
    )}\n`
  )
}

const watchdog = setTimeout(async () => {
  watchdogTriggered = true
  console.error(
    `FAIL: sakura prototype E2E watchdog timeout (${Math.round(watchdogMs / 1000)}s)`
  )
  try {
    if (activePage) {
      await Promise.race([
        writeDiagnostics(activePage, 'sakura-timeout', { status: 'TIMEOUT', watchdogMs }),
        new Promise((r) => setTimeout(r, 5000)),
      ])
    }
  } catch {
    /* ignore */
  }
  try {
    if (activeBrowser) {
      await Promise.race([
        activeBrowser.close(),
        new Promise((r) => setTimeout(r, 3000)),
      ])
    }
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
        const clean = Number(layer.data?.[idx] ?? 0) & 0x0fffffff
        if (clean > 0 && clean < 1001 && blockedTileIds.has(clean - 1)) {
          blocked[idx] = 1
          break
        }
      }
    }
  }
  const cost = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let adj = 0
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || blocked[ny * width + nx]) {
          adj++
        }
      }
      cost[y * width + x] = 1 + adj * 4
    }
  }
  return { width, height, tw, th, blocked, cost }
}

const villageMap = loadMap('sakura-village')

function findWaypoints(map, fromPx, toPx) {
  const sx = Math.max(0, Math.min(map.width - 1, Math.floor((fromPx.x + 16) / map.tw)))
  const sy = Math.max(0, Math.min(map.height - 1, Math.floor((fromPx.y + 16) / map.th)))
  const tx = Math.max(0, Math.min(map.width - 1, Math.floor((toPx.x + 16) / map.tw)))
  const ty = Math.max(0, Math.min(map.height - 1, Math.floor((toPx.y + 16) / map.th)))

  const total = map.width * map.height
  const dist = new Float64Array(total).fill(Infinity)
  const prev = new Int32Array(total).fill(-1)
  const visited = new Uint8Array(total)
  const startIdx = sy * map.width + sx
  const targetIdx = ty * map.width + tx
  dist[startIdx] = 0

  while (true) {
    let best = -1
    let bestD = Infinity
    for (let i = 0; i < total; i++) {
      if (!visited[i] && dist[i] < bestD) {
        bestD = dist[i]
        best = i
      }
    }
    if (best === -1 || best === targetIdx) break
    visited[best] = 1
    const cx = best % map.width
    const cy = Math.floor(best / map.width)
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = cx + dx
      const ny = cy + dy
      if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue
      const ni = ny * map.width + nx
      if (map.blocked[ni] && ni !== targetIdx) continue
      const nd = dist[best] + map.cost[ni]
      if (nd < dist[ni]) {
        dist[ni] = nd
        prev[ni] = best
      }
    }
  }

  if (!Number.isFinite(dist[targetIdx])) {
    throw new Error(`No walkable path from (${sx},${sy}) to (${tx},${ty})`)
  }
  const cells = []
  for (let cur = targetIdx; cur !== -1; cur = prev[cur]) {
    cells.push({ x: cur % map.width, y: Math.floor(cur / map.width) })
  }
  cells.reverse()
  const segments = []
  for (let i = 1; i < cells.length; i++) {
    const dx = cells[i].x - cells[i - 1].x
    const dy = cells[i].y - cells[i - 1].y
    const dir =
      dx > 0 ? 'ArrowRight' : dx < 0 ? 'ArrowLeft' : dy > 0 ? 'ArrowDown' : 'ArrowUp'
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
      packId: hud?.getAttribute('data-pack') || '',
      mapId: hud?.getAttribute('data-map') || '',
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
  const canvas = page.locator('canvas').first()
  await canvas.click({ position: { x: 400, y: 225 }, force: true, timeout: 3000 }).catch(() => {})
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
  // Wait for 150ms HUD proximity/telemetry watcher to publish live coords
  await page.waitForTimeout(180)
}

async function walkToNpc(page, npcId, promptRegex) {
  const target = anchorFor(npcId)
  let state = await readUi(page)
  if (state.promptVisible && promptRegex.test(state.promptText)) {
    return state
  }

  let waypoints = findWaypoints(villageMap, { x: state.x, y: state.y }, target).map((s) => s.to)
  logStep('walk-start', {
    target: npcId,
    from: { x: state.x, y: state.y },
    to: target,
    waypoints: waypoints.map((w) => `(${w.x},${w.y})`),
  })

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

    let dir
    let distPx
    if (Math.abs(dx) >= Math.abs(dy)) {
      dir = dx > 0 ? 'ArrowRight' : 'ArrowLeft'
      distPx = Math.abs(dx)
    } else {
      dir = dy > 0 ? 'ArrowDown' : 'ArrowUp'
      distPx = Math.abs(dy)
    }

    const frames = Math.min(12, Math.max(1, Math.round(distPx / pxPerFrame)))
    const prevX = state.x
    const prevY = state.y
    await holdDirFrames(page, dir, frames)
    state = await readUi(page)

    if (state.promptVisible && promptRegex.test(state.promptText)) {
      logStep('walk-reached', { target: npcId, pos: { x: state.x, y: state.y }, prompt: state.promptText })
      return state
    }

    const moved = Math.hypot(state.x - prevX, state.y - prevY)
    if (moved >= 4) {
      pxPerFrame = Math.max(3, Math.min(48, pxPerFrame * 0.4 + (moved / frames) * 0.6))
    }
    if (moved < 2) {
      stuckCount++
      const nudgeDir =
        dir === 'ArrowLeft' || dir === 'ArrowRight'
          ? dy !== 0
            ? dy > 0
              ? 'ArrowDown'
              : 'ArrowUp'
            : stuckCount % 2 === 1
              ? 'ArrowDown'
              : 'ArrowUp'
          : dx !== 0
            ? dx > 0
              ? 'ArrowRight'
              : 'ArrowLeft'
            : stuckCount % 2 === 1
              ? 'ArrowRight'
              : 'ArrowLeft'
      await holdDirFrames(page, nudgeDir, 5)
      state = await readUi(page)
      if (state.promptVisible && promptRegex.test(state.promptText)) {
        logStep('walk-reached-nudge', { target: npcId, pos: { x: state.x, y: state.y }, prompt: state.promptText })
        return state
      }
      if (stuckCount >= 3) {
        waypoints = findWaypoints(villageMap, { x: state.x, y: state.y }, target).map((s) => s.to)
        wpIdx = 0
        stuckCount = 0
      }
    } else {
      stuckCount = 0
    }
  }

  // Final facing check toward target
  const finalDx = target.x - state.x
  const finalDy = target.y - state.y
  const faceDirs =
    Math.abs(finalDx) >= Math.abs(finalDy)
      ? [finalDx >= 0 ? 'ArrowRight' : 'ArrowLeft', finalDy >= 0 ? 'ArrowDown' : 'ArrowUp']
      : [finalDy >= 0 ? 'ArrowDown' : 'ArrowUp', finalDx >= 0 ? 'ArrowRight' : 'ArrowLeft']
  for (const dir of [...faceDirs, 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
    await holdDirFrames(page, dir, 3)
    state = await readUi(page)
    if (state.promptVisible && promptRegex.test(state.promptText)) {
      logStep('walk-reached-face', { target: npcId, pos: { x: state.x, y: state.y }, prompt: state.promptText })
      return state
    }
  }

  throw new Error(
    `Failed to reach ${npcId} matching ${promptRegex} (pos=${state.x},${state.y}, prompt="${state.promptText}")`
  )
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
  try {
    await page.waitForSelector('.cq-sakura-panel', { timeout: 4000 })
    return await readUi(page)
  } catch {
    throw new Error(`Panel did not open after Space at ${npcId}`)
  }
}

async function closePanel(page) {
  await page.locator('.cq-sakura-panel [data-action="close"]').click()
  await page.waitForSelector('.cq-sakura-panel', { state: 'detached', timeout: 10000 })
  await waitFrames(page, 4)
}

// ---- Main E2E run ----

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
  // ===== Part A: Desktop Full Real-Path Playthrough =====
  const desktopCtx = await browser.newContext({
    viewport: { width: 800, height: 450 },
    ...(localNetworkOnly && { serviceWorkers: 'block' }),
  })
  if (localNetworkOnly) await guardLocalNetwork(desktopCtx, baseOrigin, blockedOrigins)
  const page = await desktopCtx.newPage()
  activePage = page
  page.setDefaultTimeout(20000)
  page.on('pageerror', (err) => pageErrors.push(String(err)))
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })

  logStep('boot-fresh', { origin: baseOrigin, packId })
  await page.goto(`${baseOrigin}/?pack=${packId}&newGame=1`, {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  })
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
  await page.goto(`${baseOrigin}/?pack=${packId}&newGame=1`, {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  })
  await page.waitForSelector('.cq-title', { timeout: 45000 })
  const titleText = await page.locator('.cq-title').innerText()
  if (!titleText.includes('初到樱花村')) {
    throw new Error(`Expected Sakura Village title, got: ${titleText}`)
  }
  await page.screenshot({ path: path.join(resultsDir, 'sakura-title.png'), fullPage: true })
  await page.locator('.cq-title button.cq-primary').click()
  await page.waitForSelector('.cq-objectives', { timeout: 20000 })
  await waitFrames(page, 6)
  logStep('entered-sakura-village', await readUi(page))

  // 1. Walk to Notice Board & verify P5 progressive help toggles
  let ui = await openNpcPanel(page, 'obj-sakura-notice', /告示牌/)
  if (ui.panelScene !== 'scene.notice') {
    throw new Error(`Expected scene.notice, got ${ui.panelScene}`)
  }
  const helpVisibleInitially = await page.locator('[data-help-content]').count()
  if (helpVisibleInitially !== 0) {
    throw new Error(`Progressive help must default OFF, found ${helpVisibleInitially} open boxes`)
  }
  for (const level of ['kana', 'vocab', 'grammar', 'translation']) {
    await page.locator(`.cq-help-toggle[data-help-level="${level}"]`).click()
    await page.waitForSelector(`[data-help-content="${level}"]`, { timeout: 5000 })
  }
  await page.screenshot({ path: path.join(resultsDir, 'sakura-notice-help.png'), fullPage: true })
  logStep('notice-progressive-help-verified')
  await closePanel(page)

  // 2. Walk to Hanako & accept errand (500円)
  ui = await openNpcPanel(page, 'npc-sakura-hanako', /花子/)
  if (ui.panelScene !== 'scene.hanako.intro') {
    throw new Error(`Expected scene.hanako.intro, got ${ui.panelScene}`)
  }
  await page.locator('.cq-sakura-panel [data-action="accept-errand"]').click()
  await page.waitForSelector('.cq-sakura-panel', { state: 'detached', timeout: 10000 })
  await waitFrames(page, 4)
  ui = await readUi(page)
  if (!ui.badges.wallet?.includes('500円')) {
    throw new Error(`Expected 500円 in HUD wallet badge, got: ${JSON.stringify(ui.badges)}`)
  }
  logStep('errand-accepted', { badges: ui.badges })

  // 3. Walk to Shopkeeper & deliberately buy WRONG ITEM (みかん × 3 = 240円)
  ui = await openNpcPanel(page, 'npc-sakura-shopkeeper', /佐藤/)
  if (ui.panelMode !== 'shop') throw new Error(`Expected shop mode, got ${ui.panelMode}`)
  await page.locator('[data-shop-item="item.mikan"]').click()
  await page.locator('[data-shop-qty="3"]').click()
  await page.screenshot({ path: path.join(resultsDir, 'sakura-shop.png'), fullPage: true })
  await page.locator('[data-action="buy"]').click()
  await page.waitForSelector('[data-scene="shop.bought"]', { timeout: 10000 })
  await closePanel(page)
  ui = await readUi(page)
  if (!ui.badges.wallet?.includes('260円') || !ui.badges.bag?.includes('みかん ×3')) {
    throw new Error(`Unexpected badges after mikan purchase: ${JSON.stringify(ui.badges)}`)
  }
  logStep('bought-wrong-item', { badges: ui.badges })

  // 4. Deliver wrong item to Hanako → verify recoverable feedback
  ui = await openNpcPanel(page, 'npc-sakura-hanako', /花子/)
  if (ui.panelScene !== 'scene.hanako.wrong_item') {
    throw new Error(`Expected scene.hanako.wrong_item, got ${ui.panelScene}`)
  }
  logStep('wrong-item-feedback-verified')
  await closePanel(page)

  // 5. Return to Shopkeeper → refund 500円 → buy WRONG QUANTITY (りんご × 2 = 200円)
  ui = await openNpcPanel(page, 'npc-sakura-shopkeeper', /佐藤/)
  await page.locator('[data-action="refund"]').click()
  await page.waitForSelector('[data-action="buy"]', { timeout: 10000 })
  await page.locator('[data-shop-item="item.ringo"]').click()
  await page.locator('[data-shop-qty="2"]').click()
  await page.locator('[data-action="buy"]').click()
  await page.waitForSelector('[data-scene="shop.bought"]', { timeout: 10000 })
  await closePanel(page)
  logStep('refunded-and-bought-wrong-qty')

  // 6. Deliver wrong quantity to Hanako → verify recoverable feedback
  ui = await openNpcPanel(page, 'npc-sakura-hanako', /花子/)
  if (ui.panelScene !== 'scene.hanako.wrong_qty') {
    throw new Error(`Expected scene.hanako.wrong_qty, got ${ui.panelScene}`)
  }
  logStep('wrong-qty-feedback-verified')
  await closePanel(page)

  // 7. Return to Shopkeeper → refund → buy CORRECT (りんご × 3 = 300円, 200円 left)
  ui = await openNpcPanel(page, 'npc-sakura-shopkeeper', /佐藤/)
  await page.locator('[data-action="refund"]').click()
  await page.waitForSelector('[data-action="buy"]', { timeout: 10000 })
  await page.locator('[data-shop-item="item.ringo"]').click()
  await page.locator('[data-shop-qty="3"]').click()
  await page.locator('[data-action="buy"]').click()
  await page.waitForSelector('[data-scene="shop.bought"]', { timeout: 10000 })
  await closePanel(page)
  ui = await readUi(page)
  if (!ui.badges.wallet?.includes('200円') || !ui.badges.bag?.includes('りんご ×3')) {
    throw new Error(`Expected 200円 + りんご ×3, got: ${JSON.stringify(ui.badges)}`)
  }
  logStep('bought-correct-apples', { badges: ui.badges })

  // 8. Verify isolated save key + independent learning profile & mid-quest reload restore
  const storageKeys = await page.evaluate(() => Object.keys(localStorage))
  if (!storageKeys.includes(primarySaveKey)) {
    throw new Error(`Missing primary save key ${primarySaveKey}; keys=${storageKeys}`)
  }
  if (!storageKeys.includes(learningProfileKey)) {
    throw new Error(`Missing independent learning profile key ${learningProfileKey}; keys=${storageKeys}`)
  }
  if (storageKeys.includes('codequest-save-go-basics')) {
    throw new Error(`Sakura Village polluted go-basics save key: ${storageKeys}`)
  }
  await page.goto(`${baseOrigin}/?pack=${packId}`, {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  })
  await page.waitForSelector('.cq-title', { timeout: 45000 })
  const midQuestBackup = process.argv.includes('--phase3') ? await exportMidQuest(page, logStep) : null
  const continueBtn = page.locator('.cq-title [data-action=continue]')
  if (await continueBtn.isDisabled()) {
    throw new Error('Continue button disabled after mid-quest save')
  }
  await continueBtn.click()
  await page.waitForSelector('.cq-objectives', { timeout: 20000 })
  await waitFrames(page, 6)
  ui = await readUi(page)
  if (!ui.badges.wallet?.includes('200円') || !ui.badges.bag?.includes('りんご ×3')) {
    throw new Error(`Mid-quest restore lost bag/wallet: ${JSON.stringify(ui.badges)}`)
  }
  logStep('mid-quest-save-restore-verified', { storageKeys, badges: ui.badges })

  // 9. Deliver 3 apples to Hanako → recoverable wrong change → correct 200円 → receive さくらもち
  ui = await openNpcPanel(page, 'npc-sakura-hanako', /花子/)
  if (ui.panelScene !== 'quest.change') {
    throw new Error(`Expected quest.change, got ${ui.panelScene}`)
  }
  await page.locator('[data-choice-id="change-100"]').click()
  await page.waitForSelector('.cq-feedback-card.wrong', { timeout: 10000 })
  logStep('wrong-change-recovered')
  await page.locator('[data-choice-id="change-200"]').click()
  await page.waitForSelector('[data-scene="quest.change.done"]', { timeout: 10000 })
  await closePanel(page)
  ui = await readUi(page)
  if (!ui.badges.bag?.includes('さくらもち') || !ui.badges.wallet?.includes('0円')) {
    throw new Error(`Expected さくらもち + 0円 after delivery, got: ${JSON.stringify(ui.badges)}`)
  }
  logStep('delivery-complete-received-mochi', { badges: ui.badges })

  // 10. Walk to Kenji → world reaction → polite greeting → Complete summary → free revisit
  ui = await openNpcPanel(page, 'npc-sakura-kenji', /健司/)
  if (ui.panelScene !== 'quest.epilogue') {
    throw new Error(`Expected quest.epilogue, got ${ui.panelScene}`)
  }
  await page.locator('[data-choice-id="epi-thanks"]').click()
  await page.waitForSelector('[data-mode="complete"]', { timeout: 10000 })
  await page.screenshot({ path: path.join(resultsDir, 'sakura-complete.png'), fullPage: true })
  logStep('prototype-complete-verified')
  await page.locator('[data-action="explore"]').click()
  await page.waitForSelector('.cq-sakura-panel', { state: 'detached', timeout: 10000 })
  await waitFrames(page, 4)
  ui = await readUi(page)
  if (!ui.objectives.every((o) => o.done)) {
    throw new Error(`Expected all objectives done, got: ${JSON.stringify(ui.objectives)}`)
  }
  if (process.argv.includes('--phase3')) {
    const { verifyLanguage } = await import('./e2e-phase3-language.mjs')
    await verifyLanguage(page, { openNpcPanel, readUi, logStep, resultsDir })
    const { verifyParcel } = await import("./e2e-phase5-parcel.mjs")
    await verifyParcel(page, { openNpcPanel, readUi, logStep })
    await restoreMidQuest(page, midQuestBackup, { readUi, logStep })
  }
  await desktopCtx.close()
  if (process.argv.includes('--phase3')) {
    const { checkRoute } = await import('./e2e-route-review.mjs')
    for (const destination of ['west', 'east']) {
      const review = await browser.newContext({ viewport: { width: 800, height: 450 }, serviceWorkers: 'block' })
      if (localNetworkOnly) await guardLocalNetwork(review, baseOrigin, blockedOrigins)
      activePage = await review.newPage()
      await checkRoute(activePage, destination, { baseOrigin, openNpcPanel, closePanel, logStep })
      await review.close()
    }
  }

  // ===== Part B: Mobile Touch Viewport Verification (390×844, hasTouch: true) =====
  const mobileCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    ...(localNetworkOnly && { serviceWorkers: 'block' }),
  })
  if (localNetworkOnly) await guardLocalNetwork(mobileCtx, baseOrigin, blockedOrigins)
  const mobilePage = await mobileCtx.newPage()
  activePage = mobilePage
  mobilePage.setDefaultTimeout(20000)
  mobilePage.on('pageerror', (err) => pageErrors.push(String(err)))

  await mobilePage.goto(`${baseOrigin}/?pack=${packId}&newGame=1`, {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  })
  await mobilePage.waitForSelector('.cq-title', { timeout: 45000 })
  const titleOverflow = await mobilePage.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
  )
  if (titleOverflow) {
    throw new Error('Mobile title screen has horizontal overflow')
  }
  await mobilePage.locator('.cq-title button.cq-primary').click()
  await mobilePage.waitForSelector('.cq-touch-controls', { state: 'visible', timeout: 20000 })
  await waitFrames(mobilePage, 6)

  const beforeTouch = await readUi(mobilePage)
  const upBtn = mobilePage.locator('.cq-dpad-up')
  await upBtn.dispatchEvent('pointerdown')
  await waitFrames(mobilePage, 16)
  await upBtn.dispatchEvent('pointerup')
  await waitFrames(mobilePage, 4)
  await mobilePage.waitForTimeout(220)
  const afterTouch = await readUi(mobilePage)
  if (!(afterTouch.y < beforeTouch.y)) {
    throw new Error(
      `Mobile touch D-pad up did not move player north (before y=${beforeTouch.y}, after y=${afterTouch.y})`
    )
  }
  await mobilePage.screenshot({
    path: path.join(resultsDir, 'sakura-mobile-hud.png'),
    fullPage: true,
  })
  logStep('mobile-touch-controls-verified', {
    beforeY: beforeTouch.y,
    afterY: afterTouch.y,
  })
  await mobileCtx.close()

  if (localNetworkOnly) {
    logStep('local-network-only-complete', { blocked: [...blockedOrigins].sort() })
  }

  const badTilesets = pageErrors.filter((e) => /tilesets is not iterable/i.test(e))
  if (badTilesets.length > 0) {
    throw new Error(`Tilemap error detected: ${badTilesets.join('; ')}`)
  }

  console.log(
    'PASS: Phase 1 Sakura Village real-path E2E (notice + P5 help, wrong-item & wrong-qty recovery, isolated save restore, delivery + change, Kenji epilogue, mobile touch D-pad)'
  )
  await browser.close()
  clearTimeout(watchdog)
  process.exit(0)
} catch (err) {
  if (watchdogTriggered) {
    await new Promise(() => {})
  }
  console.error('FAIL: sakura prototype E2E:', err?.message || err)
  if (activePage) {
    await writeDiagnostics(activePage, 'sakura-failure', {
      status: 'FAIL',
      error: String(err?.stack || err),
    })
  }
  await browser.close()
  clearTimeout(watchdog)
  process.exit(1)
}
