/**
 * Real-path Playwright E2E for CodeQuest content packs (Phase 0 / E12).
 *
 * Plays through the full game loop WITHOUT calling `smoke-unlock`,
 * `__cqUnlockLessons`, or `?unlockCave=1`:
 *   title → placement quiz → walk on foot to all 4 lesson NPCs (including a
 *   recoverable wrong-answer + retry check on lesson 1) → mid-quest reload &
 *   Continue save restore → walk to cave entrance → boss battle → completion
 *   screen → committed fixture restore + cross-pack save isolation guard.
 *
 * Uses read-only HUD telemetry (`data-map`, `data-x`, `data-y`, `data-tier`)
 * with genuine keyboard inputs (`Arrow*`, `Space`, `Enter`) so navigation is
 * closed-loop and deterministic regardless of headless CPU vs GPU framerate.
 *
 * Usage:
 *   node scripts/e2e-real-path.mjs --pack go-basics
 *   node scripts/e2e-real-path.mjs --pack agentic-vs-genai
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { TiledParser } from '@canvasengine/tiled'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const tiledDir = path.join(root, 'src', 'tiled')

const args = process.argv.slice(2)
const packIdx = args.indexOf('--pack')
const packId = packIdx >= 0 ? args[packIdx + 1] : 'go-basics'
const dumpFixture = args.includes('--dump-fixture')
const skipFixtureCheck = args.includes('--skip-fixture')
const baseOrigin = (process.env.CQ_ORIGIN || 'http://localhost:5173').replace(/\/$/, '')
const saveKey = `codequest-save-${packId}`
const otherPackId = packId === 'go-basics' ? 'agentic-vs-genai' : 'go-basics'
const resultsDir = path.join(root, 'test-results', 'e2e')
fs.mkdirSync(resultsDir, { recursive: true })

const pack = JSON.parse(
  fs.readFileSync(path.join(root, 'packages', 'content', 'packs', packId, 'pack.json'), 'utf8')
)
const manifest = JSON.parse(
  fs.readFileSync(path.join(root, 'packages', 'content', 'packs', packId, 'manifest.json'), 'utf8')
)

const LESSON_PROMPT_PATTERNS = {
  'node-vars': /Variables/i,
  'node-flow': /Control Flow/i,
  'node-funcs': /Functions/i,
  'node-structs': /Structs/i,
  'node-genai': /Generative AI/i,
  'node-agentic': /Agentic AI/i,
  'node-compare': /Key Differences/i,
  'node-usecases': /Use Cases/i,
}

const DEFAULT_WATCHDOG_MS = 600_000
const envWatchdogMs = Number(process.env.CQ_E2E_WATCHDOG_MS)
const watchdogMs =
  Number.isFinite(envWatchdogMs) && envWatchdogMs > 0
    ? Math.floor(envWatchdogMs)
    : DEFAULT_WATCHDOG_MS
let activeBrowser = null
let activePage = null
let watchdogTriggered = false

const watchdog = setTimeout(async () => {
  watchdogTriggered = true
  console.error(
    `FAIL: real-path E2E watchdog timeout (${Math.round(watchdogMs / 1000)}s) for ${packId}`
  )
  try {
    if (activePage) {
      await Promise.race([
        writeDiagnostics(activePage, `${packId}-timeout`, {
          status: 'TIMEOUT',
          watchdogMs,
        }),
        new Promise((resolve) => setTimeout(resolve, 5000)),
      ])
    }
  } catch {
    /* ignore */
  }
  try {
    if (activeBrowser) {
      await Promise.race([
        activeBrowser.close(),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ])
    }
  } catch {
    /* ignore */
  }
  process.exit(2)
}, watchdogMs)
watchdog.unref?.()

// ---- Tiled collision grid + clearance-weighted Dijkstra ----

function loadCollisionTileIds() {
  const source = fs.readFileSync(path.join(tiledDir, '[Base]BaseChip_pipo.tsx'), 'utf8')
  const ids = new Set()
  for (const match of source.matchAll(/<tile id="(\d+)">([\s\S]*?)<\/tile>/g)) {
    if (/name="collision"[^>]*value="true"/.test(match[2])) ids.add(Number(match[1]))
  }
  return ids
}

const blockedTileIds = loadCollisionTileIds()
const mapCache = new Map()

function loadTiledMap(tiledId) {
  if (mapCache.has(tiledId)) return mapCache.get(tiledId)
  const parsed = new TiledParser(
    fs.readFileSync(path.join(tiledDir, `${tiledId}.tmx`), 'utf8')
  ).parseMap()
  const map = {
    id: tiledId,
    width: Number(parsed.width),
    height: Number(parsed.height),
    tileWidth: Number(parsed.tilewidth ?? parsed.tileWidth ?? 32),
    tileHeight: Number(parsed.tileheight ?? parsed.tileHeight ?? 32),
    layers: parsed.layers.filter((l) => l.type === 'tilelayer'),
  }
  mapCache.set(tiledId, map)
  return map
}

function tileIdFromGid(gid) {
  const clean = Number(gid) & 0x0fffffff
  return clean > 0 && clean < 1001 ? clean - 1 : null
}

function isCellBlocked(map, x, y) {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return true
  const idx = y * map.width + x
  return map.layers.some((layer) => {
    const id = tileIdFromGid(layer.data?.[idx] ?? 0)
    return id != null && blockedTileIds.has(id)
  })
}

function clearanceCost(map, x, y) {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue
      if (isCellBlocked(map, x + dx, y + dy)) return 30
    }
  }
  return 1
}

function planWaypoints(tiledId, fromPx, toPx) {
  const map = loadTiledMap(tiledId)
  let sx = Math.floor((fromPx.x + 16) / map.tileWidth)
  let sy = Math.floor((fromPx.y + 16) / map.tileHeight)
  const tx = Math.floor((toPx.x + 16) / map.tileWidth)
  const ty = Math.floor((toPx.y + 16) / map.tileHeight)

  // If the hitbox center snapped onto a blocked cell edge, pick nearest unblocked neighbor
  if (isCellBlocked(map, sx, sy)) {
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      if (!isCellBlocked(map, sx + dx, sy + dy)) {
        sx += dx
        sy += dy
        break
      }
    }
  }

  const dirs = [
    { dx: 0, dy: -1, dir: 'ArrowUp' },
    { dx: 0, dy: 1, dir: 'ArrowDown' },
    { dx: -1, dy: 0, dir: 'ArrowLeft' },
    { dx: 1, dy: 0, dir: 'ArrowRight' },
  ]
  const stateKey = (x, y, dir) => `${x},${y},${dir}`
  const dist = new Map([[stateKey(sx, sy, ''), 0]])
  const prev = new Map()
  const pq = [{ x: sx, y: sy, dir: '', d: 0 }]

  let bestGoal = null
  while (pq.length > 0) {
    pq.sort((a, b) => a.d - b.d)
    const cur = pq.shift()
    const ck = stateKey(cur.x, cur.y, cur.dir)
    if (cur.d > (dist.get(ck) ?? Infinity)) continue
    if (cur.x === tx && cur.y === ty) {
      bestGoal = cur
      break
    }
    for (const d of dirs) {
      const nx = cur.x + d.dx
      const ny = cur.y + d.dy
      if (isCellBlocked(map, nx, ny)) continue
      const turnPenalty = cur.dir && cur.dir !== d.dir ? 4 : 0
      const nd = cur.d + clearanceCost(map, nx, ny) + turnPenalty
      const nk = stateKey(nx, ny, d.dir)
      if (nd < (dist.get(nk) ?? Infinity)) {
        dist.set(nk, nd)
        prev.set(nk, cur)
        pq.push({ x: nx, y: ny, dir: d.dir, d: nd })
      }
    }
  }

  if (!bestGoal) {
    throw new Error(`No walkable path on ${tiledId} from (${sx},${sy}) to (${tx},${ty})`)
  }

  const cells = []
  let cur = bestGoal
  while (cur) {
    cells.push({ x: cur.x, y: cur.y, dir: cur.dir })
    cur = prev.get(stateKey(cur.x, cur.y, cur.dir))
  }
  cells.reverse()

  // Compress straight segments into corner waypoints (top-left tile pixels)
  const waypoints = []
  for (let i = 1; i < cells.length; i++) {
    const dir = cells[i].dir
    const wx = cells[i].x * map.tileWidth
    const wy = cells[i].y * map.tileHeight
    if (waypoints.length > 0 && waypoints[waypoints.length - 1].dir === dir) {
      waypoints[waypoints.length - 1].x = wx
      waypoints[waypoints.length - 1].y = wy
    } else {
      waypoints.push({ dir, x: wx, y: wy })
    }
  }
  return waypoints
}

// ---- Playwright helpers ----

const trace = []
const consoleErrors = []
const pageErrors = []
const failedRequests = []
let stepIndex = 0

function logStep(name, detail = {}) {
  const entry = { step: ++stepIndex, t: new Date().toISOString(), name, ...detail }
  trace.push(entry)
  console.log(`[e2e:${packId}] #${entry.step} ${name}`, Object.keys(detail).length ? JSON.stringify(detail) : '')
}

async function waitFrames(page, frames) {
  await page.evaluate(
    (count) =>
      new Promise((resolve) => {
        let i = 0
        function tick() {
          if (++i >= count) resolve()
          else requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }),
    frames
  )
}

async function focusCanvas(page) {
  await page
    .locator('canvas')
    .first()
    .click({ position: { x: 400, y: 225 }, force: true, timeout: 3000 })
    .catch(() => {})
}

async function tapAction(page, key = 'Space') {
  await page.keyboard.down(key)
  await waitFrames(page, 2)
  await page.keyboard.up(key)
  await waitFrames(page, 3)
}

async function dismissDialogs(page, maxRounds = 28) {
  await focusCanvas(page)
  for (let i = 0; i < maxRounds; i++) {
    const open = await page.evaluate(() => !!document.querySelector('.rpg-ui-dialog'))
    if (!open) return true
    await tapAction(page, i % 2 === 0 ? 'Space' : 'Enter')
  }
  return !(await page.evaluate(() => !!document.querySelector('.rpg-ui-dialog')))
}

async function readUi(page) {
  return page.evaluate(() => {
    const hudEl = document.querySelector('.cq-hud')
    const hint = document.querySelector('.cq-prompt-hint')
    const dialog = document.querySelector('.rpg-ui-dialog')
    const overlay = document.getElementById('vue-gui-overlay')
    const objectives = [...document.querySelectorAll('.cq-objective')].map((li) => ({
      text: (li.textContent || '').replace(/\s+/g, ' ').trim(),
      done: li.classList.contains('done'),
    }))
    const lessonsDone = objectives.filter((o) => /Master:/i.test(o.text) && o.done).length
    const lessonsTotal = objectives.filter((o) => /Master:/i.test(o.text)).length
    const x = Number(hudEl?.getAttribute('data-x') ?? -1)
    const y = Number(hudEl?.getAttribute('data-y') ?? -1)
    return {
      mapId: hudEl?.getAttribute('data-map') || '',
      x: Number.isFinite(x) ? x : -1,
      y: Number.isFinite(y) ? y : -1,
      tier: hudEl?.getAttribute('data-tier') || '',
      prompt: hint ? (hint.textContent || '').replace(/\s+/g, ' ').trim() : '',
      dialogOpen: !!dialog,
      dialogText: dialog ? (dialog.textContent || '').trim().slice(0, 200) : '',
      panelVisible: !!document.querySelector('.cq-panel'),
      panelTitle: (document.querySelector('.cq-panel h1')?.textContent || '').trim(),
      overlayText: (overlay?.innerText || '').slice(0, 600),
      objectives,
      lessonsDone,
      lessonsTotal,
    }
  })
}

async function holdDirFrames(page, dir, frames) {
  await focusCanvas(page)
  await page.keyboard.down(dir)
  await waitFrames(page, frames)
  await page.keyboard.up(dir)
  // Wait for 150ms proximity/telemetry tick to publish updated coordinates
  await page.waitForTimeout(180)
}

/**
 * Closed-loop real-keyboard navigation to a target event on `tiledId`.
 * Reads live read-only HUD position (`data-x`, `data-y`) after each burst and
 * stops the moment the expected interaction prompt appears.
 */
async function walkToPrompt(page, tiledId, targetEvent, promptRegex) {
  let state = await readUi(page)
  if (promptRegex.test(state.prompt)) {
    logStep('walk-already-in-range', { target: targetEvent.id, prompt: state.prompt })
    return { prompt: state.prompt, lastDir: 'ArrowUp' }
  }
  if (state.x < 0 || state.y < 0) {
    throw new Error(`HUD telemetry missing position before walking to ${targetEvent.id}`)
  }

  let waypoints = planWaypoints(tiledId, { x: state.x, y: state.y }, targetEvent)
  logStep('walk-start', {
    target: targetEvent.id,
    from: { x: state.x, y: state.y },
    to: { x: targetEvent.x, y: targetEvent.y },
    waypoints: waypoints.map((w) => `${w.dir}->(${w.x},${w.y})`),
  })

  let lastDir = 'ArrowUp'
  let wpIdx = 0
  let stuckCount = 0
  const MAX_BURSTS = 90

  for (let burst = 0; burst < MAX_BURSTS && wpIdx < waypoints.length; burst++) {
    const wp = waypoints[wpIdx]
    const dx = wp.x - state.x
    const dy = wp.y - state.y
    const isFinal = wpIdx === waypoints.length - 1
    const tol = isFinal ? 12 : 10

    if (Math.abs(dx) <= tol && Math.abs(dy) <= tol) {
      wpIdx++
      stuckCount = 0
      continue
    }

    // Move along the axis with larger error (or primary waypoint axis if off-axis)
    let dir
    let distPx
    if (Math.abs(dx) >= Math.abs(dy)) {
      dir = dx > 0 ? 'ArrowRight' : 'ArrowLeft'
      distPx = Math.abs(dx)
    } else {
      dir = dy > 0 ? 'ArrowDown' : 'ArrowUp'
      distPx = Math.abs(dy)
    }
    lastDir = dir

    // Convert distance to conservative frame count (avoids overshooting corners)
    const frames = Math.min(20, Math.max(2, Math.round(distPx / 3.5)))
    const prevX = state.x
    const prevY = state.y
    await holdDirFrames(page, dir, frames)
    state = await readUi(page)

    if (promptRegex.test(state.prompt)) {
      logStep('walk-reached', {
        target: targetEvent.id,
        pos: { x: state.x, y: state.y },
        prompt: state.prompt,
      })
      return { prompt: state.prompt, lastDir: dir }
    }

    const moved = Math.hypot(state.x - prevX, state.y - prevY)
    if (moved < 2) {
      stuckCount++
      // Nudge along the perpendicular axis toward the waypoint (clears 1-tile corners/doorways)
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
      if (promptRegex.test(state.prompt)) {
        logStep('walk-reached-nudge', {
          target: targetEvent.id,
          pos: { x: state.x, y: state.y },
          prompt: state.prompt,
        })
        return { prompt: state.prompt, lastDir: nudgeDir }
      }
      if (stuckCount >= 3) {
        // Re-plan cleanly from current live position
        waypoints = planWaypoints(tiledId, { x: state.x, y: state.y }, targetEvent)
        wpIdx = 0
        stuckCount = 0
      }
    } else {
      stuckCount = 0
    }
  }

  // Final facing check toward targetEvent in case we arrived right beside it facing away
  const finalDx = targetEvent.x - state.x
  const finalDy = targetEvent.y - state.y
  const faceDirs =
    Math.abs(finalDx) >= Math.abs(finalDy)
      ? [finalDx >= 0 ? 'ArrowRight' : 'ArrowLeft', finalDy >= 0 ? 'ArrowDown' : 'ArrowUp']
      : [finalDy >= 0 ? 'ArrowDown' : 'ArrowUp', finalDx >= 0 ? 'ArrowRight' : 'ArrowLeft']
  for (const d of [...faceDirs, 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
    await holdDirFrames(page, d, 3)
    state = await readUi(page)
    if (promptRegex.test(state.prompt)) {
      logStep('walk-reached-face', {
        target: targetEvent.id,
        pos: { x: state.x, y: state.y },
        prompt: state.prompt,
      })
      return { prompt: state.prompt, lastDir: d }
    }
  }

  throw new Error(
    `Failed to reach prompt ${promptRegex} for ${targetEvent.id} on ${tiledId}. Final pos=(${state.x},${state.y}), prompt="${state.prompt}"`
  )
}

async function triggerInteraction(page, targetEvent) {
  await focusCanvas(page)
  await tapAction(page, 'Space')
  for (let i = 0; i < 6; i++) {
    const ui = await readUi(page)
    if (ui.dialogOpen || ui.panelVisible) return
    // Compute direction TOWARD targetEvent from live HUD coordinates so we never
    // accidentally step away from an NPC we slightly overshot.
    let nudgeDir = 'ArrowUp'
    if (targetEvent && ui.x >= 0 && ui.y >= 0) {
      const dx = targetEvent.x - ui.x
      const dy = targetEvent.y - ui.y
      if (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) > 4) {
        nudgeDir = dx > 0 ? 'ArrowRight' : 'ArrowLeft'
      } else if (Math.abs(dy) > 4) {
        nudgeDir = dy > 0 ? 'ArrowDown' : 'ArrowUp'
      } else {
        const fallback = ['ArrowUp', 'ArrowLeft', 'ArrowRight', 'ArrowDown']
        nudgeDir = fallback[i % fallback.length]
      }
    }
    await holdDirFrames(page, nudgeDir, 4)
    await tapAction(page, 'Space')
  }
}

async function solveLessonAtCurrentPrompt(
  page,
  node,
  tier,
  targetEvent,
  { testWrongFirst = false } = {}
) {
  const puzzleId = node.puzzleIdByTier[tier]
  const puzzle = pack.puzzles.find((p) => p.id === puzzleId)
  if (!puzzle) throw new Error(`Missing ${tier} puzzle ${puzzleId} for ${node.id}`)
  const correctChoice = puzzle.choices.find((c) => c.id === puzzle.correctId)
  const wrongChoice = puzzle.choices.find((c) => c.id !== puzzle.correctId)
  const hintsEnabled = Boolean(pack.difficultyTiers[tier]?.hintsEnabled)

  await triggerInteraction(page, targetEvent)

  // Advance lesson dialogue until PuzzlePanel (.cq-panel) opens
  for (let i = 0; i < 40; i++) {
    const ui = await readUi(page)
    if (ui.panelVisible && ui.panelTitle === node.title) break
    if (ui.dialogOpen) {
      await tapAction(page, i % 2 === 0 ? 'Space' : 'Enter')
    } else {
      await tapAction(page, 'Space')
    }
  }

  await page.waitForSelector('.cq-panel .cq-choice', { timeout: 15000 })
  logStep('puzzle-opened', { nodeId: node.id, tier, puzzleId })

  if (testWrongFirst && wrongChoice) {
    await page.locator('.cq-panel .cq-choice', { hasText: wrongChoice.text }).first().click()
    await page.waitForSelector('.cq-result.wrong', { timeout: 10000 })
    const wrongText = await page.locator('.cq-panel').innerText()
    if (hintsEnabled && !/Hint:/i.test(wrongText)) {
      throw new Error(`Expected hint on wrong answer for ${tier} puzzle ${puzzleId}`)
    }
    logStep('puzzle-wrong-recovered', { nodeId: node.id, hintsEnabled })
    await page.getByRole('button', { name: /retry puzzle/i }).click()
    await page.waitForSelector('.cq-panel .cq-choice', { timeout: 10000 })
  }

  await page.locator('.cq-panel .cq-choice', { hasText: correctChoice.text }).first().click()
  await page.waitForSelector('.cq-result.correct', { timeout: 10000 })
  await page.getByRole('button', { name: /continue/i }).click()
  await page.waitForSelector('.cq-panel', { state: 'detached', timeout: 10000 })
  await waitFrames(page, 4)
  logStep('puzzle-mastered', { nodeId: node.id })
}

async function writeDiagnostics(page, filePrefix, extra = {}) {
  try {
    await page.screenshot({
      path: path.join(resultsDir, `${filePrefix}.png`),
      fullPage: true,
    })
  } catch {
    /* page may already be closed */
  }
  let ui = null
  let storageKeys = []
  try {
    ui = await readUi(page)
    storageKeys = await page.evaluate(() => Object.keys(localStorage))
  } catch {
    /* ignore */
  }
  const diag = {
    packId,
    url: page.url(),
    timestamp: new Date().toISOString(),
    ui,
    storageKeys,
    consoleErrors: consoleErrors.slice(-20),
    pageErrors: pageErrors.slice(-20),
    failedRequests: failedRequests.slice(-20),
    trace,
    ...extra,
  }
  fs.writeFileSync(
    path.join(resultsDir, `${filePrefix}-diagnostics.json`),
    `${JSON.stringify(diag, null, 2)}\n`
  )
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
const page = await browser.newPage({ viewport: { width: 800, height: 450 } })
activePage = page
page.setDefaultTimeout(20000)

page.on('pageerror', (err) => pageErrors.push(String(err)))
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text())
})
page.on('requestfailed', (req) => {
  failedRequests.push({ url: req.url(), failure: req.failure()?.errorText || 'failed' })
})

try {
  const hubMap = pack.maps.find((m) => m.role === 'hub')
  const bossMap = pack.maps.find((m) => m.role === 'boss')
  const orderedNodes = [...pack.storyNodes].sort((a, b) => a.order - b.order)

  // 1. Fresh boot + assert debug hook is NOT exposed
  logStep('boot-fresh', { origin: baseOrigin, packId })
  await page.goto(`${baseOrigin}/?pack=${encodeURIComponent(packId)}&newGame=1`, {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  })
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
  await page.goto(`${baseOrigin}/?pack=${encodeURIComponent(packId)}&newGame=1`, {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  })
  await page.waitForSelector('.cq-title', { timeout: 45000 })

  const hasDebugHook = await page.evaluate(() => typeof window.__cqUnlockLessons !== 'undefined')
  if (hasDebugHook) {
    throw new Error('FAIL: window.__cqUnlockLessons must NOT be exposed during default E2E runs')
  }
  logStep('debug-hook-absent-verified')

  const continueDisabled = await page.getByRole('button', { name: /continue/i }).isDisabled()
  if (!continueDisabled) {
    throw new Error('Expected Continue button to be disabled on fresh boot')
  }
  await page.getByRole('button', { name: /new quest/i }).click()

  // 2. Placement quiz (deterministic first-choice answers; read actual scored tier from HUD)
  await page.waitForSelector('.cq-choice', { timeout: 30000 })
  await page.evaluate(() => {
    for (const q of document.querySelectorAll('.cq-question')) {
      q.querySelector('.cq-choice')?.click()
    }
  })
  await page.locator('.cq-submit').click()
  await page.waitForSelector('.rpg-ui-dialog', { timeout: 15000 })
  const closed = await dismissDialogs(page)
  if (!closed) throw new Error('Placement dialogs did not close cleanly')

  let ui = await readUi(page)
  const tier = ui.tier
  if (!tier || !pack.difficultyTiers[tier]) {
    throw new Error(`Missing valid difficulty tier after placement (got "${tier}")`)
  }
  if (ui.lessonsDone !== 0 || ui.lessonsTotal !== orderedNodes.length) {
    throw new Error(`Unexpected post-placement HUD: ${ui.lessonsDone}/${ui.lessonsTotal}`)
  }
  logStep('placement-complete', {
    tier,
    pos: { x: ui.x, y: ui.y },
    lessonsDone: ui.lessonsDone,
    lessonsTotal: ui.lessonsTotal,
  })

  // 3. Walk to all 4 lesson NPCs on foot & complete real puzzles (NO smoke-unlock!)
  for (let i = 0; i < orderedNodes.length; i++) {
    const node = orderedNodes[i]
    const ev = manifest.events.find((e) => e.id === node.npcEventId)
    if (!ev) throw new Error(`Missing manifest event ${node.npcEventId}`)
    const promptRegex = LESSON_PROMPT_PATTERNS[node.id] || new RegExp(node.title, 'i')

    await walkToPrompt(page, hubMap.tiledId, ev, promptRegex)
    await solveLessonAtCurrentPrompt(page, node, tier, ev, {
      testWrongFirst: i === 0,
    })

    ui = await readUi(page)
    if (ui.lessonsDone !== i + 1) {
      throw new Error(`Expected ${i + 1} lessons mastered after ${node.id}, got ${ui.lessonsDone}`)
    }
    logStep('lesson-verified', {
      nodeId: node.id,
      lessonsDone: ui.lessonsDone,
      pos: { x: ui.x, y: ui.y },
    })

    // Mid-quest reload & Continue restore verification after Lesson 1
    if (i === 0) {
      if (dumpFixture) {
        const raw = await page.evaluate((k) => localStorage.getItem(k), saveKey)
        fs.writeFileSync(path.join(resultsDir, `${packId}-dumped-save.json`), raw || '[]')
        logStep('dumped-mid-quest-save')
      }

      logStep('reload-mid-quest-restore')
      await page.goto(`${baseOrigin}/?pack=${encodeURIComponent(packId)}`, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      })
      await page.waitForSelector('.cq-title', { timeout: 45000 })
      const continueBtn = page.getByRole('button', { name: /continue/i })
      if (await continueBtn.isDisabled()) {
        throw new Error('Continue button was disabled after mid-quest checkpoint save')
      }
      await continueBtn.click()
      await page.waitForSelector('.cq-objectives', { timeout: 20000 })
      await waitFrames(page, 6)
      ui = await readUi(page)
      if (ui.lessonsDone !== 1 || ui.tier !== tier) {
        throw new Error(`Expected 1 lesson & tier=${tier} after Continue, got ${ui.lessonsDone} / ${ui.tier}`)
      }
      logStep('mid-quest-restore-verified', {
        lessonsDone: ui.lessonsDone,
        tier: ui.tier,
        pos: { x: ui.x, y: ui.y },
      })
    }
  }

  // 4. Walk to Cave Entrance on foot and warp into Boss Map
  const caveEntrance = manifest.events.find((e) => e.kind === 'boss-entrance')
  await walkToPrompt(page, hubMap.tiledId, caveEntrance, /Enter.*cave|cave/i)
  await triggerInteraction(page, caveEntrance)
  await dismissDialogs(page, 20)

  // Wait for CaveArrival GUI and stay to fight
  const stayBtn = page.getByRole('button', { name: /stay|search|face|explore|fight/i }).first()
  await stayBtn.waitFor({ state: 'visible', timeout: 25000 })
  await stayBtn.click()
  await waitFrames(page, 6)
  await page.waitForTimeout(300)
  logStep('entered-boss-map', { bossMap: bossMap.tiledId })

  // 5. Walk from boss map spawn to boss NPC and defeat Boss
  const bossNpc = manifest.events.find((e) => e.kind === 'boss-encounter')
  await walkToPrompt(
    page,
    bossMap.tiledId,
    bossNpc,
    /Challenge|face|boss|NilPointer|RunawayAgent/i
  )
  await triggerInteraction(page, bossNpc)

  for (let i = 0; i < 30; i++) {
    const state = await readUi(page)
    if (state.panelVisible && /HP|Boss|debugging move/i.test(state.overlayText)) break
    if (state.dialogOpen) await tapAction(page, i % 2 === 0 ? 'Space' : 'Enter')
    else await tapAction(page, 'Space')
  }

  const bossId = pack.difficultyTiers[tier]?.bossId
  const tierBoss = Array.isArray(pack.bosses)
    ? pack.bosses.find((b) => b.id === bossId)
    : pack.bosses?.[tier]
  if (!tierBoss) throw new Error(`Missing boss ${bossId} for ${packId} tier ${tier}`)
  const goodMove = tierBoss.moves.find((m) => m.isCorrect && m.damageToBoss > 0)
  if (!goodMove) throw new Error(`No winning move found for ${packId} ${tier} boss`)

  for (let turn = 0; turn < 14; turn++) {
    const state = await readUi(page)
    if (/Quest Complete|Topic Complete|Village is safe|Prompt Plaza is safe/i.test(state.overlayText)) {
      break
    }
    const finishBtn = page.locator('.cq-panel button', { hasText: /Continue|Return/i }).first()
    if (await finishBtn.isVisible().catch(() => false)) {
      await finishBtn.click()
      await waitFrames(page, 4)
      await dismissDialogs(page, 16)
      continue
    }
    const moveBtn = page.locator('.cq-panel button', { hasText: goodMove.label }).first()
    if (await moveBtn.isVisible().catch(() => false)) {
      await moveBtn.click()
      await waitFrames(page, 4)
      continue
    }
    await dismissDialogs(page, 6)
  }

  await page.waitForFunction(
    () => /Quest Complete|Topic Complete|Gopher Village is safe|Prompt Plaza is safe|Replay|Play Next/i.test(
      document.getElementById('vue-gui-overlay')?.innerText || ''
    ),
    { timeout: 20000 }
  )
  logStep('boss-defeated-and-topic-complete', { tier })

  // 6. Verify committed save fixture restore + cross-pack isolation
  if (!skipFixtureCheck) {
    const fixturePath = path.join(root, 'tests', 'fixtures', 'saves', `${packId}-mid-quest.json`)
    const otherFixturePath = path.join(root, 'tests', 'fixtures', 'saves', `${otherPackId}-mid-quest.json`)
    if (fs.existsSync(fixturePath)) {
      const fixtureRaw = fs.readFileSync(fixturePath, 'utf8')
      await page.evaluate(
        ([k, v]) => {
          localStorage.clear()
          sessionStorage.clear()
          localStorage.setItem(k, v)
        },
        [saveKey, fixtureRaw]
      )
      await page.goto(`${baseOrigin}/?pack=${encodeURIComponent(packId)}`, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      })
      await page.waitForSelector('.cq-title', { timeout: 45000 })
      const continueBtn = page.getByRole('button', { name: /continue/i })
      if (await continueBtn.isDisabled()) {
        throw new Error(`Committed fixture ${path.basename(fixturePath)} did not enable Continue`)
      }
      await continueBtn.click()
      await page.waitForSelector('.cq-objectives', { timeout: 20000 })
      await waitFrames(page, 4)
      ui = await readUi(page)
      if (ui.lessonsDone < 1) {
        throw new Error(`Committed fixture did not restore mastered lesson (got ${ui.lessonsDone})`)
      }
      logStep('committed-fixture-restore-verified', { lessonsDone: ui.lessonsDone, tier: ui.tier })
    }

    if (fs.existsSync(otherFixturePath)) {
      const otherRaw = fs.readFileSync(otherFixturePath, 'utf8')
      await page.evaluate(
        ([k, v]) => {
          localStorage.clear()
          sessionStorage.clear()
          localStorage.setItem(k, v)
        },
        [saveKey, otherRaw]
      )
      await page.goto(`${baseOrigin}/?pack=${encodeURIComponent(packId)}`, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      })
      await page.waitForSelector('.cq-title', { timeout: 45000 })
      const continueDisabledCrossPack = await page.getByRole('button', { name: /continue/i }).isDisabled()
      if (!continueDisabledCrossPack) {
        throw new Error(`Cross-pack save (${otherPackId}) was erroneously accepted by ${packId}`)
      }
      logStep('cross-pack-save-guard-verified', { activePack: packId, foreignPack: otherPackId })
    }
  }

  const badTilesets = pageErrors.filter((e) => /tilesets is not iterable/i.test(e))
  if (badTilesets.length > 0) {
    throw new Error(`Tilemap error detected: ${badTilesets.join('; ')}`)
  }

  await writeDiagnostics(page, `${packId}-pass`, { status: 'PASS' })
  console.log(`PASS: real-path E2E for ${packId} (tier=${tier}, all ${orderedNodes.length} lessons, mid-quest restore, boss, fixtures)`)
  await browser.close()
  clearTimeout(watchdog)
  process.exit(0)
} catch (err) {
  if (watchdogTriggered) {
    // Watchdog handler owns timeout diagnostics and exit code 2
    await new Promise(() => {})
  }
  console.error(`FAIL: real-path E2E for ${packId}:`, err?.message || err)
  await writeDiagnostics(page, `${packId}-failure`, {
    status: 'FAIL',
    error: String(err?.stack || err),
  })
  await browser.close()
  clearTimeout(watchdog)
  process.exit(1)
}
