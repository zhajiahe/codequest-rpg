import type { RpgPlayer } from '@rpgjs/server'
import { scorePlacement, type DifficultyTier } from '../../../packages/content'
import {
  getPack,
  getPuzzle,
  getBossForTier,
  getStoryNode,
  getHubMap,
  getBossMap,
  spawnForTiledId,
  packCopy,
  packCopyLines,
  setActivePackOverride,
  listRegisteredPackIds,
} from './pack'
import { clearHud, HUD_GUI_ID, syncHud } from './hud'
import { shouldEnableDebugHooks } from './debug'
import { handleSituationalClientReady, resetSituationalSession } from './situational'
import { isActiveSituationalPack } from './pack'

export const GUI = {
  boot: 'cq-boot',
  title: 'cq-title',
  placement: 'cq-placement',
  puzzle: 'cq-puzzle',
  boss: 'cq-boss',
  complete: 'cq-complete',
  caveArrival: 'cq-cave-arrival',
  hud: HUD_GUI_ID,
} as const

/** Engine flag names from the active pack (never hard-code topic ids here). */
export function flags() {
  return getPack().engineFlags
}

// NOTE on RPGJS v5 GUI instances: player.gui(id) creates a NEW instance and
// replaces the previous one, dropping its event handlers. Always register
// handlers and open() on the SAME instance, and keep that instance around
// for multi-turn GUIs (boss battle, puzzle feedback).

// ---- per-player transient state (deterministic; no RNG anywhere) ----

type BattleState = { bossHp: number; playerHp: number; gui: any }
type ProgressSnap = {
  difficulty?: DifficultyTier
  flags: Record<string, boolean | DifficultyTier | number | string>
}

const pendingPuzzles = new Map<string, { nodeId: string; gui: any }>()
const battles = new Map<string, BattleState>()
/** Connections that finished the one-shot boot (load save / placement). */
const initialBootDoneConns = new WeakSet<object>()
const bootedConnections = new WeakMap<RpgPlayer, unknown>()
const titlePending = new WeakSet<RpgPlayer>()
/**
 * Single-player session memory. Map-room transfers create a new RpgPlayer and
 * sometimes a new conn object; WeakMaps keyed only on those miss. Keep a
 * process-local snapshot so cave warps retain lesson flags.
 */
let sessionProgress: ProgressSnap | null = null
let sessionBooted = false
const progressByConn = new WeakMap<object, ProgressSnap>()

function collectProgress(player: RpgPlayer): ProgressSnap {
  const pack = getPack()
  const ef = pack.engineFlags
  const snapFlags: ProgressSnap['flags'] = {}
  const difficulty = player.getVariable(ef.difficulty) as DifficultyTier | undefined
  if (difficulty != null) snapFlags[ef.difficulty] = difficulty
  for (const key of [ef.placementCorrect, ef.topicComplete, ef.bossBeaten]) {
    const v = player.getVariable(key) as ProgressSnap['flags'][string] | undefined
    if (v != null) snapFlags[key] = v
  }
  for (const node of pack.storyNodes) {
    for (const flag of node.unlocks) {
      const v = player.getVariable(flag) as ProgressSnap['flags'][string] | undefined
      if (v != null) snapFlags[flag] = v
    }
  }
  return { difficulty, flags: snapFlags }
}

function rememberProgress(player: RpgPlayer): void {
  const snap = collectProgress(player)
  sessionProgress = snap
  const conn = player.conn as object | undefined
  if (conn) progressByConn.set(conn, snap)
}

function restoreRememberedProgress(player: RpgPlayer): boolean {
  const conn = player.conn as object | undefined
  const snap =
    (conn ? progressByConn.get(conn) : undefined) ?? sessionProgress
  if (!snap?.flags || Object.keys(snap.flags).length === 0) return false
  for (const [key, value] of Object.entries(snap.flags)) {
    player.setVariable(key, value)
  }
  return !!getTier(player)
}

export function getTier(player: RpgPlayer): DifficultyTier | undefined {
  return player.getVariable(flags().difficulty)
}

export function isBossBeaten(player: RpgPlayer): boolean {
  const ef = flags()
  return !!player.getVariable(ef.bossBeaten) || !!player.getVariable(ef.topicComplete)
}

export async function checkpoint(player: RpgPlayer, label?: string): Promise<void> {
  rememberProgress(player)
  try {
    await player.save(0, label ? { label } : {})
    if (label) {
      await player.showNotification(`Quest saved · ${label}`, {
        type: 'info',
        time: 1800,
      })
    }
  } catch (err) {
    console.warn('[codequest] checkpoint save failed:', err)
  }
}

/** Call when the browser starts a genuine new game (client cleared storage). */
export function resetSessionMemory(): void {
  sessionProgress = null
  sessionBooted = false
}

// ---- boot: client reports scene ready through the cq-boot channel ----

export function wireBootProbe(player: RpgPlayer): void {
  const gui = player.gui(GUI.boot)
  gui.on('ready', (data: any) => {
    const requested = data?.packId ?? data?.pack
    if (requested) {
      if (setActivePackOverride(String(requested))) {
        console.log('[codequest] active pack override:', requested)
      } else {
        console.warn('[codequest] unknown pack override ignored:', requested)
      }
    }
    void handleClientReady(player)
  })
  gui.on('new-game', () => {
    resetSessionMemory()
    resetSituationalSession()
  })
  // Smoke / QA: unlock all lesson seals so cave warp can be verified without
  // grinding four puzzles. Strictly isolated from production builds and opt-in
  // only in dev via VITE_CODEQUEST_DEBUG_HOOKS=1 (E12).
  if (
    import.meta.env?.DEV &&
    import.meta.env?.VITE_CODEQUEST_DEBUG_HOOKS === '1' &&
    shouldEnableDebugHooks(import.meta.env)
  ) {
    gui.on('smoke-unlock', async () => {
      if (isActiveSituationalPack()) return
      const pack = getPack()
      for (const node of pack.storyNodes) {
        for (const flag of node.unlocks) {
          player.setVariable(flag, true)
        }
      }
      rememberProgress(player)
      syncHud(player)
      try {
        player.syncChanges()
      } catch {
        /* sync optional */
      }
      await checkpoint(player)
    })
  }
}

export function clearBootProbe(player: RpgPlayer): void {
  bootedConnections.delete(player)
  clearHud(player)
}

async function handleClientReady(player: RpgPlayer): Promise<void> {
  if (isActiveSituationalPack()) {
    await handleSituationalClientReady(player)
    return
  }
  const connection = player.conn as object | undefined
  const firstBoot = !sessionBooted
  const currentMapId = player.getCurrentMap()?.id?.replace(/^map-/, '')
  const hubId = getHubMap().tiledId
  const bossId = getBossMap().tiledId

  if (firstBoot && !titlePending.has(player)) {
    titlePending.add(player)
    let saved: any = null
    try {
      saved = await player.load(
        0,
        { reason: 'inspect', source: 'title' },
        { changeMap: false }
      )
    } catch {
      saved = null
    }
    const hasSave = Boolean(saved?.ok && getTier(player))
    const title = player.gui(GUI.title)
    title.on('new', async () => {
      titlePending.delete(player)
      await title.close()
      await beginNewQuest(player)
    })
    title.on('continue', async () => {
      if (!hasSave) return
      titlePending.delete(player)
      await title.close()
      await resumeQuest(player, saved, currentMapId)
    })
    await title.open(
      {
        topic: getPack().topic,
        hasSave,
        saveLabel: hasSave ? `${String(getTier(player)).toUpperCase()} · ${getPack().topic}` : '',
        saveMessage: hasSave ? '' : 'No compatible save was found for this topic.',
      },
      { waitingAction: false, blockPlayerInput: true }
    )
    return
  }

  // Same player + connection already booted with progress — keep HUD alive.
  if (
    !firstBoot &&
    bootedConnections.get(player) === connection &&
    getTier(player)
  ) {
    syncHud(player)
    unlockMovement(player)
    return
  }
  bootedConnections.set(player, connection)

  // Restore checkpoint vars. Never changeMap away from an intentional warp
  // except on the true first boot of a browser session.
  try {
    const result: any = await player.load(
      0,
      { reason: 'load', source: 'login' },
      { changeMap: false }
    )
    if (result?.ok && getTier(player)) {
      const savedMap = String(result.slot?.map ?? '').replace(/^map-/, '')
      if (firstBoot && savedMap && savedMap !== currentMapId) {
        // Fresh browser session resume — OK to relocate.
        // Never yank someone who just warped into the boss map back to a
        // pre-warp village checkpoint (session transfer remounts look "new").
        // Also never yank someone off the hub back into a cave save mid-exit.
        if (currentMapId === bossId || currentMapId === hubId) {
          await checkpoint(player)
        } else {
          await new Promise<void>((resolve) => setTimeout(resolve, 0))
          await player.changeMap(savedMap, spawnForTiledId(savedMap))
        }
      } else if (
        !firstBoot &&
        currentMapId &&
        savedMap &&
        savedMap !== currentMapId
      ) {
        await checkpoint(player)
      }
      rememberProgress(player)
      sessionBooted = true
      if (connection) initialBootDoneConns.add(connection)
      unlockMovement(player)
      syncHud(player)
      if (currentMapId === bossId) {
        await forceBossSpawn(player)
        void offerCaveArrivalMenu(player)
      }
      return
    }
  } catch {
    // no save yet — try connection-scoped memory next
  }

  // Map-room remount with a new RpgPlayer id: slot load misses, but the
  // session still holds lesson flags from before changeMap.
  if (!getTier(player) && restoreRememberedProgress(player)) {
    rememberProgress(player)
    sessionBooted = true
    if (connection) initialBootDoneConns.add(connection)
    await checkpoint(player)
    unlockMovement(player)
    syncHud(player)
    if (currentMapId === bossId) {
      await forceBossSpawn(player)
      void offerCaveArrivalMenu(player)
    }
    return
  }

  sessionBooted = true
  if (connection) initialBootDoneConns.add(connection)
  unlockMovement(player)
  syncHud(player)

  if (!getTier(player)) {
    // Never open placement on the boss map — that ate cave input (canMove=false).
    if (currentMapId && currentMapId !== hubId) {
      console.warn(
        '[codequest] missing difficulty on',
        currentMapId,
        '— returning to hub for placement'
      )
      try {
        await player.changeMap(hubId, spawnForTiledId(hubId))
      } catch (err) {
        console.error('[codequest] hub return failed:', err)
      }
      return
    }
    await startPlacement(player)
  }
}

async function beginNewQuest(player: RpgPlayer): Promise<void> {
  const pack = getPack()
  resetSessionMemory()
  for (const variable of pack.variables) player.removeVariable(variable.name)
  for (const key of Object.values(pack.engineFlags)) player.removeVariable(key)
  for (const key of ['cq_pack_id', 'cq_placement_done', 'cq_placement_score']) {
    player.removeVariable(key)
  }
  sessionBooted = true
  const connection = player.conn as object | undefined
  if (connection) initialBootDoneConns.add(connection)
  const hub = getHubMap()
  const current = player.getCurrentMap()?.id?.replace(/^map-/, '')
  if (current !== hub.tiledId) {
    await player.changeMap(hub.tiledId, spawnForTiledId(hub.tiledId))
    return
  }
  unlockMovement(player)
  syncHud(player)
  await startPlacement(player)
}

async function resumeQuest(
  player: RpgPlayer,
  result: any,
  currentMapId?: string
): Promise<void> {
  sessionBooted = true
  const connection = player.conn as object | undefined
  if (connection) initialBootDoneConns.add(connection)
  rememberProgress(player)
  const savedMap = String(result?.slot?.map ?? '').replace(/^map-/, '')
  if (savedMap && savedMap !== currentMapId) {
    await player.changeMap(savedMap, spawnForTiledId(savedMap))
    return
  }
  unlockMovement(player)
  syncHud(player)
}

function unlockMovement(player: RpgPlayer): void {
  try {
    ;(player as any).canMove = true
  } catch {
    /* ignore */
  }
}

/** Snap to pack spawn on the boss map — hub coords often leak through transfer. */
async function forceBossSpawn(player: RpgPlayer): Promise<void> {
  const boss = getBossMap()
  try {
    const spawn = spawnForTiledId(boss.tiledId)
    if (typeof (player as any).teleport === 'function') {
      await (player as any).teleport(spawn)
    }
  } catch (err) {
    console.warn('[codequest] forceBossSpawn failed:', err)
  }
}

/** Once per cave visit — Action routing is flaky after session transfer. */
const caveMenuShown = new WeakSet<object>()

async function offerCaveArrivalMenu(player: RpgPlayer): Promise<void> {
  const conn = player.conn as object | undefined
  if (conn && caveMenuShown.has(conn)) return
  if (conn) caveMenuShown.add(conn)
  await new Promise<void>((resolve) => setTimeout(resolve, 350))
  const stillBoss =
    player.getCurrentMap()?.id?.replace(/^map-/, '') === getBossMap().tiledId
  if (!stillBoss) return
  unlockMovement(player)
  try {
    const gui = player.gui(GUI.caveArrival)
    gui.on('leave', async () => {
      try {
        await gui.close()
      } catch {
        /* already closed from client */
      }
      await leaveBossMap(player)
    })
    gui.on('stay', async () => {
      try {
        await gui.close()
      } catch {
        /* already closed */
      }
      unlockMovement(player)
      syncHud(player)
    })
    await gui.open(
      {
        title: packCopy('caveArrivalTitle'),
        body: packCopy('caveArrivalBody'),
        leaveLabel: packCopy('caveLeaveLabel'),
        stayLabel: packCopy('caveStayLabel'),
      },
      { waitingAction: false, blockPlayerInput: false }
    )
  } catch (err) {
    console.warn('[codequest] cave arrival menu failed:', err)
    unlockMovement(player)
  }
}

export async function leaveBossMap(player: RpgPlayer): Promise<void> {
  const hub = getHubMap()
  const conn = player.conn as object | undefined
  // Keep caveMenuShown set until we are stably on the hub so a remount cannot
  // re-open the arrival menu mid-transfer.
  try {
    await player.changeMap(hub.tiledId, spawnForTiledId(hub.tiledId))
  } catch (err) {
    console.error('[codequest] cave exit changeMap failed:', err)
    await player.changeMap(hub.tiledId, hub.spawn)
  } finally {
    if (conn) caveMenuShown.delete(conn)
  }
}

// ---- placement quiz ----

export async function startPlacement(player: RpgPlayer): Promise<void> {
  const pack = getPack()
  const gui = player.gui(GUI.placement)
  gui.on('submit', (data: any) => handlePlacementSubmit(player, gui, data))
  await gui.open({
    topic: pack.topic,
    goals: pack.learningGoals,
    intro: packCopy('placementIntro'),
    // strip `correct` flags: only the server scores answers
    questions: pack.placementQuestions.map((q) => ({
      id: q.id,
      prompt: q.prompt,
      choices: q.choices.map((c) => ({ id: c.id, text: c.text })),
    })),
  })
}

async function handlePlacementSubmit(
  player: RpgPlayer,
  gui: any,
  data: { answers?: Record<string, string> }
): Promise<void> {
  try {
    await gui.close()
  } catch {
    /* already closed from client */
  }
  const pack = getPack()
  const ef = pack.engineFlags
  const { correct, tier } = scorePlacement(pack, data?.answers ?? {})
  player.setVariable(ef.placementCorrect, correct)
  player.setVariable(ef.difficulty, tier)
  player.setVariable('cq_pack_id', pack.id)
  await checkpoint(player, 'Journey started')
  syncHud(player)
  await player.showText(
    `You answered ${correct}/${pack.placementQuestions.length} correctly. ` +
      `Your quest difficulty is ${tier.toUpperCase()}.`
  )
  await player.showText(packCopy('placementAfter'))
  unlockMovement(player)
}

// ---- lessons + puzzles ----

export function isNodeDone(player: RpgPlayer, nodeId: string): boolean {
  const node = getStoryNode(getPack(), nodeId)
  return node.unlocks.every((flag) => !!player.getVariable(flag))
}

export function allNodesDone(player: RpgPlayer): boolean {
  return getPack().storyNodes.every((n) => n.unlocks.every((f) => !!player.getVariable(f)))
}

export async function runLessonNode(player: RpgPlayer, nodeId: string): Promise<void> {
  const pack = getPack()
  const tier = getTier(player)
  if (!tier) {
    await player.showText(packCopy('lessonNeedMentor'))
    return
  }
  const node = getStoryNode(pack, nodeId)
  if (isNodeDone(player, nodeId)) {
    await player.showText(packCopy('lessonAlreadyDone', { title: node.title }))
    return
  }
  const missing = node.prerequisites.filter((flag) => !player.getVariable(flag))
  if (missing.length > 0) {
    await player.showText(packCopy('lessonLocked'))
    return
  }
  for (const line of node.dialogue) {
    await player.showText(line)
  }
  const puzzle = getPuzzle(pack, node.puzzleIdByTier[tier])
  const gui = player.gui(GUI.puzzle)
  gui.on('answer', (data: any) => handlePuzzleAnswer(player, data))
  gui.on('retry', () => openPuzzleQuestion(player))
  pendingPuzzles.set(player.id, { nodeId, gui })
  await gui.open({
    phase: 'question',
    title: node.title,
    prompt: puzzle.prompt,
    code: puzzle.code ?? '',
    choices: puzzle.choices,
    hintsEnabled: pack.difficultyTiers[tier].hintsEnabled,
  })
}

function openPuzzleQuestion(player: RpgPlayer): void {
  const ctx = pendingPuzzles.get(player.id)
  const tier = getTier(player)
  if (!ctx || !tier) return
  const pack = getPack()
  const node = getStoryNode(pack, ctx.nodeId)
  const puzzle = getPuzzle(pack, node.puzzleIdByTier[tier])
  ctx.gui.open({
    phase: 'question',
    title: node.title,
    prompt: puzzle.prompt,
    code: puzzle.code ?? '',
    choices: puzzle.choices,
    hintsEnabled: pack.difficultyTiers[tier].hintsEnabled,
  })
}

async function handlePuzzleAnswer(
  player: RpgPlayer,
  data: { choiceId?: string }
): Promise<void> {
  const ctx = pendingPuzzles.get(player.id)
  if (!ctx) return
  const pack = getPack()
  const tier = getTier(player)
  if (!tier) return
  const node = getStoryNode(pack, ctx.nodeId)
  const puzzle = getPuzzle(pack, node.puzzleIdByTier[tier])
  if (data?.choiceId === puzzle.correctId) {
    pendingPuzzles.delete(player.id)
    for (const flag of node.unlocks) {
      player.setVariable(flag, true)
    }
    await checkpoint(player, `${node.title} mastered`)
    syncHud(player)
    ctx.gui.open({
      phase: 'correct',
      title: node.title,
      explanation: puzzle.explanation,
    })
  } else {
    const hintsEnabled = pack.difficultyTiers[tier].hintsEnabled
    ctx.gui.open({
      phase: 'wrong',
      title: node.title,
      hint: hintsEnabled && puzzle.hint ? puzzle.hint : '',
    })
  }
}

// ---- bug boss battle (turn-based, fully deterministic) ----

export async function startBossBattle(player: RpgPlayer): Promise<void> {
  const pack = getPack()
  const tier = getTier(player)
  if (!tier) {
    await player.showText(packCopy('bossSealedNeedMentor'))
    return
  }
  if (isBossBeaten(player)) {
    await player.showText(packCopy('bossAlreadyBeaten'))
    return
  }
  if (!allNodesDone(player)) {
    await player.showText(packCopy('bossSealedNeedLessons'))
    return
  }
  const boss = getBossForTier(pack, tier)
  for (const line of boss.intro) {
    await player.showText(line)
  }
  const gui = player.gui(GUI.boss)
  gui.on('move', (data: any) => handleBossMove(player, data))
  gui.on('finish', (data: any) => handleBossFinish(player, data))
  battles.set(player.id, { bossHp: boss.maxHp, playerHp: boss.playerHp, gui })
  openBossGui(player, 'ongoing')
}

function openBossGui(
  player: RpgPlayer,
  phase: 'ongoing' | 'won' | 'lost',
  lastMove?: { label: string; isCorrect: boolean; description: string }
): void {
  const tier = getTier(player)
  if (!tier) return
  const boss = getBossForTier(getPack(), tier)
  const state = battles.get(player.id)
  if (!state) return
  state.gui.open({
    phase,
    bossName: getPack().copy.bossName,
    persona: boss.persona,
    bossHp: state.bossHp,
    bossMaxHp: boss.maxHp,
    playerHp: state.playerHp,
    playerMaxHp: boss.playerHp,
    moves: boss.moves.map((m) => ({ id: m.id, label: m.label, description: m.description })),
    lastMove: lastMove ?? null,
  })
}

async function handleBossMove(player: RpgPlayer, data: { moveId?: string }): Promise<void> {
  const state = battles.get(player.id)
  if (!state) return
  const pack = getPack()
  const tier = getTier(player)
  if (!tier) return
  const boss = getBossForTier(pack, tier)
  const move = boss.moves.find((m) => m.id === data?.moveId)
  if (!move) return

  state.bossHp = Math.max(0, state.bossHp - move.damageToBoss)
  state.playerHp = Math.max(0, state.playerHp - move.damageToPlayer)
  const lastMove = { label: move.label, isCorrect: move.isCorrect, description: move.description }

  if (state.bossHp <= 0) {
    for (const flag of boss.unlocks) {
      player.setVariable(flag, true)
    }
    await checkpoint(player, `${boss.persona} defeated`)
    syncHud(player)
    openBossGui(player, 'won', lastMove)
  } else if (state.playerHp <= 0) {
    openBossGui(player, 'lost', lastMove)
  } else {
    openBossGui(player, 'ongoing', lastMove)
  }
}

async function handleBossFinish(player: RpgPlayer, data: { result?: string }): Promise<void> {
  battles.delete(player.id)
  const pack = getPack()
  const tier = getTier(player)
  if (!tier) return
  const boss = getBossForTier(pack, tier)
  if (data?.result === 'won') {
    for (const line of boss.winText) {
      await player.showText(line)
    }
    const gui = player.gui(GUI.complete)
    gui.on('replay', async () => {
      await gui.close()
      await beginNewQuest(player)
    })
    gui.open({
      topic: pack.topic,
      tier,
      goals: pack.learningGoals,
      placementCorrect: player.getVariable(pack.engineFlags.placementCorrect) ?? 0,
      body: packCopy('completeBody'),
      buttonLabel: packCopy('completeButton'),
      nextPackId: listRegisteredPackIds().find((id) => id !== pack.id) ?? '',
    })
  } else {
    for (const line of boss.loseText) {
      await player.showText(line)
    }
  }
}

// ---- mentor ----

export async function talkToMentor(player: RpgPlayer): Promise<void> {
  const pack = getPack()
  const tier = getTier(player)
  if (!tier) {
    for (const line of packCopyLines('mentorWelcome')) {
      await player.showText(line)
    }
    await startPlacement(player)
    return
  }
  if (player.getVariable(pack.engineFlags.topicComplete)) {
    await player.showText(packCopy('mentorComplete'))
    return
  }
  if (allNodesDone(player)) {
    await player.showText(packCopy('mentorReadyForBoss'))
    return
  }
  const done = pack.storyNodes.filter((n) => isNodeDone(player, n.id)).length
  const next = [...pack.storyNodes]
    .sort((a, b) => a.order - b.order)
    .find((n) => !isNodeDone(player, n.id))
  await player.showText(
    `Lessons mastered: ${done}/${pack.storyNodes.length}. ` +
      (next ? `Seek out "${next.title}" next.` : '')
  )
}
