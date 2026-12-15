import type { EventDefinition, RpgPlayer } from '@rpgjs/server'
import {
  formatCopy,
  resolveActivityById,
  resolveQuestChangeActivity,
  resolveQuestEpilogueActivity,
  type ProgressiveLine,
  type LanguageOrder,
  type QuestDefinition,
  type SituationalPack,
} from '../../../packages/content'
import {
  getHubMap,
  getSaveStorageKey,
  getSituationalPack,
} from './pack'
import {
  clearAllInteractPrompts,
  startProximityWatcher,
  syncHud,
  withInteractPrompt,
} from './hud'
import { gradeOrder, orderSupport, type AudioStatus } from './language-order'
import { reviewKind, reviewSchedule } from './review-schedule'
import { showQuestMarker } from './events'
import {
  gradeChoiceActivity,
  gradeShopActivity,
  type HelpLevel,
} from './pedagogy'
import {
  LearningProfileStore,
  applyEvidenceToProfile,
  applyExposureToProfile,
  applyHelpUsageToProfile,
  createInitialLearningProfile,
  getBrowserStorage,
  reconcileProfileWithPackCompatibility,
  recordRefundInProfile,
  summarizeLearningProfileForPack,
  type LearningProfileState,
} from './learning-profile'
import { getLastSaveLoadDiagnostic } from './save'
import {
  SITUATIONAL_STATE_VAR,
  applyAcceptErrand,
  applyGradedActivityResult,
  applyNoticeRead,
  applyShopPurchase,
  applyShopRefund,
  clearPendingActivity,
  createInitialGameState,
  deserializeGameState,
  evaluateDelivery,
  getAvailableQuestsForNpc,
  getNextActivityForQuest,
  isSituationalNpcActive,
  issueOrderInstance,
  issueFreshActivityInstance,
  serializeGameState,
  type GameProgressState,
} from './situational-rules'

export const SITUATIONAL_GUI_ID = 'cq-quest-scene'

const learningStore = new LearningProfileStore()

let sessionGameState: GameProgressState | null = null
let sessionLearningProfile: LearningProfileState | null = null
const reviewActions = new WeakMap<RpgPlayer, (npc: string) => void>()
let sessionSituationalBooted = false
const titlePending = new WeakSet<RpgPlayer>()
const activePanelByPlayer = new Map<
  string,
  {
    gui: any
    npcId: string
    sceneKey: string
    mode: string
    questId?: string
    activityId?: string
    activityInstanceId?: string
    openedHelp: Set<HelpLevel>
    audioStatus: AudioStatus
    retry: boolean
  }
>()

function unlockMovement(player: RpgPlayer): void {
  try {
    ;(player as any).canMove = true
  } catch {
    /* ignore */
  }
}

export function resetSituationalSession(): void {
  sessionGameState = null
  sessionSituationalBooted = false
}

function getOrLoadLearningProfile(pack: SituationalPack): LearningProfileState {
  const storage = getBrowserStorage()
  if (storage) {
    const res = learningStore.load(storage)
    if (res.ok) {
      const reconciled = reconcileProfileWithPackCompatibility(res.profile, pack)
      sessionLearningProfile = reconciled
      return reconciled
    }
  }
  if (!sessionLearningProfile) {
    sessionLearningProfile = createInitialLearningProfile()
  }
  sessionLearningProfile = reconcileProfileWithPackCompatibility(
    sessionLearningProfile,
    pack
  )
  return sessionLearningProfile
}

function saveLearningProfile(profile: LearningProfileState): void {
  sessionLearningProfile = profile
  const storage = getBrowserStorage()
  if (storage) {
    const res = learningStore.save(storage, profile)
    if (!res.ok) {
      console.warn('[codequest] failed to persist learning profile:', res.error)
    }
  }
}

function recordLinesExposure(
  pack: SituationalPack,
  sceneKey: string,
  lines: ProgressiveLine[]
): LearningProfileState {
  const current = getOrLoadLearningProfile(pack)
  const next = applyExposureToProfile(current, pack, sceneKey, lines)
  saveLearningProfile(next)
  return next
}

export function getSituationalState(player: RpgPlayer): GameProgressState {
  const pack = getSituationalPack()
  const raw = player.getVariable(SITUATIONAL_STATE_VAR)
  const parsed = deserializeGameState(pack, raw)
  if (parsed) {
    sessionGameState = parsed
    return parsed
  }
  if (sessionGameState && sessionGameState.packId === pack.id) {
    player.setVariable(SITUATIONAL_STATE_VAR, serializeGameState(sessionGameState))
    return sessionGameState
  }
  const fresh = createInitialGameState(pack)
  setSituationalState(player, fresh)
  return fresh
}

function setSituationalState(player: RpgPlayer, state: GameProgressState): void {
  sessionGameState = state
  player.setVariable(SITUATIONAL_STATE_VAR, serializeGameState(state))
  try {
    player.syncChanges()
  } catch {
    /* optional */
  }
}

async function saveSituationalCheckpoint(
  player: RpgPlayer,
  label?: string
): Promise<void> {
  const pack = getSituationalPack()
  try {
    await player.save(0, { label: label ?? pack.topic })
    if (label) {
      await player.showNotification(`存档已保存 · ${label}`, {
        type: 'info',
        time: 1800,
      })
    }
  } catch (err) {
    console.warn('[codequest] situational checkpoint save failed:', err)
  }
}

export async function handleSituationalClientReady(
  player: RpgPlayer
): Promise<void> {
  const pack = getSituationalPack()
  if (import.meta.env?.DEV && typeof window !== 'undefined' && pack.id === 'jp-sakura-village') {
    const query = new URLSearchParams(window.location.search)
    const weather = query.get('deliveryReview')
    if (weather === 'rain' || weather === 'clear') {
      const { openRoute } = await import('../../../scripts/sakura-route-review')
      const destination = query.get('deliveryDestination')
      const run = openRoute(weather, destination === 'east' || destination === 'west' ? destination : undefined)
      const hub = getHubMap(pack)
      if (reviewActions.has(player)) return
      let panelNumber = 0
      reviewActions.set(player, npc => {
        const gui = player.gui(SITUATIONAL_GUI_ID)
        const show = (result: ReturnType<typeof run.visit>) => {
          const instance = 'review.delivery.' + ++panelNumber
          player.setVariable('reviewDeliveryObjective', result.objective)
          gui.on('choice', async (data?: { choiceId?: string; activityInstanceId?: string }) => {
            if (instance !== 'review.delivery.' + panelNumber ||
                data?.activityInstanceId !== instance || !result.canChoose) return
            const next = run.act(npc, data.choiceId ?? '')
            if (next) show(next)
          })
          gui.on('close', async () => {
            ++panelNumber
            run.close()
            await gui.close()
            unlockMovement(player)
            syncHud(player)
          })
          gui.open(makeBasePayload(pack, createInitialGameState(pack), createInitialLearningProfile(), {
            mode: result.canChoose ? 'choice' : 'dialogue', activityInstanceId: instance,
            sceneKey: result.line.id, title: '临时配送 · 审稿试玩',
            lines: [result.line], actionType: 'close',
            choices: result.canChoose ? [
              { id: 'ask', labelJp: '道を聞く（问路）', reading: 'みちをきく' },
              { id: 'deliver', labelJp: '荷物を渡す（交付）', reading: 'にもつをわたす' },
            ] : [],
          }), { waitingAction: false, blockPlayerInput: true })
        }
        show(run.visit(npc))
      })
      player.setVariable('reviewDeliveryObjective', '请到村口查看告示')
      if (player.getCurrentMap()?.id?.replace(/^map-/, '') !== hub.tiledId) {
        await player.changeMap(hub.tiledId, hub.spawn)
      }
      unlockMovement(player)
      startProximityWatcher(player)
      syncHud(player)
      return
    }
  }
  const firstBoot = !sessionSituationalBooted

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
    const diag = getLastSaveLoadDiagnostic(pack.id)
    const restored = deserializeGameState(
      pack,
      player.getVariable(SITUATIONAL_STATE_VAR)
    )
    const hasSave = Boolean(saved?.ok && restored && !diag)
    const learningProfile = getOrLoadLearningProfile(pack)
    const learnSummary = summarizeLearningProfileForPack(pack, learningProfile)

    const title = player.gui('cq-title')
    title.on('new', async () => {
      titlePending.delete(player)
      await title.close()
      await startFreshSituationalRun(player)
    })
    title.on('continue', async () => {
      if (!hasSave || !restored) return
      titlePending.delete(player)
      await title.close()
      setSituationalState(player, restored)
      sessionSituationalBooted = true
      unlockMovement(player)
      startProximityWatcher(player)
      syncHud(player)
    })

    const stageHint = restored
      ? `${pack.copy.hubName} · ${restored.errand.stage}`
      : ''

    let saveMessage = ''
    if (diag?.reason === 'unsupported_future_version') {
      saveMessage = pack.copy.futureSaveMessage
    } else if (diag?.reason === 'corrupted') {
      saveMessage = pack.copy.corruptedSaveMessage
    } else if (!hasSave) {
      saveMessage = pack.copy.noSaveMessage
    }

    const profileSummaryLine =
      learnSummary.totalEvidenceCount > 0 || learnSummary.knowledgePointsSeenCount > 0
        ? ` ${formatCopy(pack.copy.learningProfilePreserved, {
            kps: learnSummary.knowledgePointsSeenCount,
            evidences: learnSummary.totalEvidenceCount,
          })}`
        : ''

    await title.open(
      {
        topic: pack.topic,
        hasSave,
        saveLabel: hasSave ? stageHint : '',
        saveMessage,
        kicker: pack.copy.titleKicker,
        heading: pack.copy.titleHeading,
        description: pack.copy.titleDescription,
        primaryLabel: pack.copy.startButton,
        secondaryLabel: pack.copy.continueButton,
        prototypeNote: `${pack.copy.titlePrototypeNote}${profileSummaryLine}`,
      },
      { waitingAction: false, blockPlayerInput: true }
    )
    return
  }

  // Already booted (e.g. reconnect)
  getSituationalState(player)
  getOrLoadLearningProfile(pack)
  sessionSituationalBooted = true
  unlockMovement(player)
  syncHud(player)
}

/**
 * Starts a fresh adventure run (New Game / Replay).
 * IMPORTANT (E2, M2): resets ONLY GameProgressState and game save slot;
 * NEVER clears or overwrites the independent LearningProfileState!
 */
export async function startFreshSituationalRun(
  player: RpgPlayer,
  opts: { teleportToSpawn?: boolean } = {}
): Promise<void> {
  const pack = getSituationalPack()
  const hub = getHubMap(pack)
  resetSituationalSession()
  clearAllInteractPrompts(player)
  // Ensure existing learning profile stays loaded in memory & storage
  getOrLoadLearningProfile(pack)

  const fresh = createInitialGameState(pack)
  setSituationalState(player, fresh)
  sessionSituationalBooted = true

  const currentMapId = player.getCurrentMap()?.id?.replace(/^map-/, '')
  if (currentMapId !== hub.tiledId) {
    await player.changeMap(hub.tiledId, hub.spawn)
  } else if (
    opts.teleportToSpawn &&
    typeof (player as any).teleport === 'function'
  ) {
    try {
      await (player as any).teleport(hub.spawn)
    } catch {
      /* ignore */
    }
  }
  await saveSituationalCheckpoint(player, pack.copy.hubName)
  unlockMovement(player)
  startProximityWatcher(player)
  syncHud(player)
}

function shopReviews(pack: SituationalPack, state: GameProgressState, profile: LearningProfileState, npcId: string) {
  const schedule = reviewSchedule(pack, profile.evidenceLog, new Date().toISOString())
  return getAvailableQuestsForNpc(pack, state, npcId).flatMap(q => {
    if (q.kind !== 'side' || !q.repeatable || q.activityIds.length !== 1) return []
    const act = resolveActivityById(pack, q.activityIds[0])
    if (act?.kind !== 'contextual-choice' || act.knowledgePointIds.length !== 1) return []
    const point = schedule.find(p => p.ability === act.ability && p.knowledgePointId === act.knowledgePointIds[0])
    const when = !point ? '随时练习' : point.due ? '已到复习时间' :
      '可提前练习，下次复习：' + new Date(point.dueAt).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' })
    return [{ id: q.id, title: q.title, when }]
  })
}

function makeBasePayload(
  pack: SituationalPack,
  state: GameProgressState,
  profile: LearningProfileState,
  opts: {
    mode: 'dialogue' | 'shop' | 'choice' | 'complete' | 'input'
    sideChoices?: Array<{ id: string; title: string }>
    canStartLanguage?: boolean
    audioStatus?: AudioStatus
    audioText?: string
    supportText?: string
    retryDraft?: string
    retry?: boolean
    openedHelp?: HelpLevel[]
    sceneKey: string
    questId?: string
    activityId?: string
    activityInstanceId?: string
    title: string
    lines: ProgressiveLine[]
    actionType?: 'close' | 'accept-errand' | 'start-review'
    feedbackLine?: ProgressiveLine | null
    feedbackStatus?: 'wrong' | 'correct' | ''
    choices?: Array<{ id: string; labelJp: string; reading: string }>
    canRefund?: boolean
    canBuy?: boolean
    completeTitle?: string
    completeBody?: string
  }
) {
  const bagItemInfo = state.errand.bagItem
    ? pack.items.find((i) => i.id === state.errand.bagItem?.itemId)
    : null
  const rewardItemInfo = state.errand.rewardItemId
    ? pack.items.find((i) => i.id === state.errand.rewardItemId)
    : null
  const stats = summarizeLearningProfileForPack(pack, profile)

  return {
    mode: opts.mode,
    sideChoices: opts.sideChoices ?? [],
    canStartLanguage: Boolean(opts.canStartLanguage),
    audioText: opts.audioText ?? '',
    audioStatus: opts.audioStatus ?? 'pending',
    supportText: opts.supportText ?? '',
    retryDraft: opts.retryDraft ?? '',
    retry: Boolean(opts.retry),
    sceneKey: opts.sceneKey,
    questId: opts.questId ?? '',
    activityId: opts.activityId ?? '',
    activityInstanceId: opts.activityInstanceId ?? '',
    title: opts.title,
    lines: opts.lines,
    actionType: opts.actionType ?? 'close',
    feedbackLine: opts.feedbackLine ?? null,
    feedbackStatus: opts.feedbackStatus ?? '',
    choices: opts.choices ?? [],
    walletYen: state.errand.walletYen,
    currencyUnit: pack.copy.currencyUnit,
    walletLabel: pack.copy.walletLabel,
    bagLabel: pack.copy.bagLabel,
    bagSummary: bagItemInfo
      ? `${bagItemInfo.nameJp} ×${state.errand.bagItem!.quantity}`
      : rewardItemInfo
        ? `${rewardItemInfo.nameJp} ×1`
        : pack.copy.emptyBagLabel,
    shopItems: pack.items
      .filter((i) => i.forSale)
      .map((i) => ({
        id: i.id,
        nameJp: i.nameJp,
        reading: i.reading,
        unitPriceYen: i.unitPriceYen,
        counterJp: i.counterJp,
      })),
    quantityOptions: pack.quantityOptions,
    canBuy: Boolean(opts.canBuy),
    canRefund: Boolean(opts.canRefund),
    helpLabels: pack.copy.helpLabels,
    actionLabels: pack.copy.actionLabels,
    // A new prompt starts with help closed. Only explicit retries inherit hints.
    openedHelp: opts.openedHelp ?? (opts.activityInstanceId ? [] : profile.helpOpenedByPack[pack.id]?.[opts.sceneKey] ?? []),
    completeSummary:
      opts.mode === 'complete'
        ? {
            title: opts.completeTitle ?? pack.copy.completeTitle,
            body: opts.completeBody ?? pack.copy.completeSummary,
            exploreButton: pack.copy.exploreButton,
            replayButton: pack.copy.replayButton,
            stats,
          }
        : null,
  }
}

export async function openSituationalNpc(
  player: RpgPlayer,
  npcId: string
): Promise<void> {
  const pack = getSituationalPack()
  const npc = pack.npcs.find((n) => n.id === npcId)
  if (!npc) return

  if (import.meta.env?.DEV && reviewActions.has(player)) {
    reviewActions.get(player)!(npcId)
    return
  }
  let state = getSituationalState(player)
  let profile = getOrLoadLearningProfile(pack)
  const changeAct = resolveQuestChangeActivity(pack)
  const epilogueAct = resolveQuestEpilogueActivity(pack)

  const gui = player.gui(SITUATIONAL_GUI_ID)
  const closeAndUnlock = async () => {
    activePanelByPlayer.delete(player.id)
    setSituationalState(player, clearPendingActivity(getSituationalState(player)))
    try {
      await gui.close()
    } catch {
      /* ignore */
    }
    unlockMovement(player)
    syncHud(player)
  }

  const openPayload = (payload: ReturnType<typeof makeBasePayload>) => {
    const prev = activePanelByPlayer.get(player.id)
    const sameInstance =
      prev &&
      prev.sceneKey === payload.sceneKey &&
      prev.activityInstanceId === payload.activityInstanceId
    activePanelByPlayer.set(player.id, {
      gui,
      npcId,
      sceneKey: payload.sceneKey,
      mode: payload.mode,
      questId: payload.questId,
      activityId: payload.activityId,
      activityInstanceId: payload.activityInstanceId,
      openedHelp: sameInstance ? prev.openedHelp : new Set<HelpLevel>(payload.openedHelp),
      audioStatus: payload.audioStatus,
      retry: payload.retry,
    })
    gui.open(payload, { waitingAction: false, blockPlayerInput: true })
  }

  gui.on('help', async (data: { sceneKey?: string; level?: string; activityInstanceId?: string }) => {
    const active = activePanelByPlayer.get(player.id)
    if (!active) return
    if (active.npcId !== npcId || (data?.sceneKey && data.sceneKey !== active.sceneKey)) return
    if (active.activityInstanceId && data?.activityInstanceId !== active.activityInstanceId) return
    const lvl = String(data?.level || '')
    if (
      lvl !== 'kana' &&
      lvl !== 'vocab' &&
      lvl !== 'grammar' &&
      lvl !== 'translation'
    ) {
      return
    }
    active.openedHelp.add(lvl)
    const nextProfile = applyHelpUsageToProfile(
      getOrLoadLearningProfile(pack),
      pack.id,
      String(data?.sceneKey || active.sceneKey),
      lvl
    )
    saveLearningProfile(nextProfile)
  })

  gui.on('close', async () => {
    await closeAndUnlock()
  })

  gui.on('accept-errand', async () => {
    const active = activePanelByPlayer.get(player.id)
    if (active?.sceneKey !== 'scene.hanako.intro' || active.npcId !== npcId) return
    const next = applyAcceptErrand(pack, getSituationalState(player))
    setSituationalState(player, next)
    await saveSituationalCheckpoint(player, pack.quest.title)
    await closeAndUnlock()
  })

  gui.on(
    'buy',
    async (data: {
      activityInstanceId?: string
      itemId?: string
      quantity?: number
      helpUsed?: string[]
    }) => {
      const active = activePanelByPlayer.get(player.id)
      const current = getSituationalState(player)
      const pending = current.pendingActivity
      if (!pending || active?.sceneKey !== 'shop.open' ||
          active.npcId !== npcId || pending.npcId !== npcId ||
          active.questId !== pending.questId || active.activityId !== pending.activityId ||
          active.activityInstanceId !== pending.activityInstanceId ||
          data?.activityInstanceId !== pending.activityInstanceId) return
      const itemId = String(data?.itemId || '')
      const quantity = Number(data?.quantity || 0)
      const res = applyShopPurchase(pack, current, itemId, quantity)
      if (!res.ok) return

      const shopAct = resolveActivityById(pack, current.pendingActivity.activityId)
      let currentProfile = getOrLoadLearningProfile(pack)
      if (shopAct && shopAct.kind === 'shop-transaction') {
        const mergedHelp = [...active.openedHelp]
        const grading = gradeShopActivity(
          pack,
          shopAct,
          {
            questId: current.pendingActivity.questId,
            activityInstanceId: current.pendingActivity.activityInstanceId,
            itemId,
            quantity,
            helpUsed: mergedHelp,
          },
          {
            targetItemId: pack.quest.targetItemId,
            targetQuantity: pack.quest.targetQuantity,
          }
        )
        for (const draft of grading.evidenceDrafts) {
          currentProfile = applyEvidenceToProfile(currentProfile, draft).profile
        }
      }

      const nextState = clearPendingActivity(res.state)
      currentProfile = applyExposureToProfile(
        currentProfile,
        pack,
        'shop.bought',
        [pack.scenes.shopOpen.purchaseConfirmLine]
      )
      saveLearningProfile(currentProfile)
      setSituationalState(player, nextState)
      await saveSituationalCheckpoint(player, pack.scenes.shopOpen.title)

      openPayload(
        makeBasePayload(pack, nextState, currentProfile, {
          mode: 'dialogue',
          sceneKey: 'shop.bought',
          title: pack.scenes.shopOpen.title,
          lines: [pack.scenes.shopOpen.purchaseConfirmLine],
          actionType: 'close',
        })
      )
    }
  )

  gui.on('refund', async () => {
    const active = activePanelByPlayer.get(player.id)
    if (active?.sceneKey !== 'shop.holding' || active.npcId !== npcId) return
    const res = applyShopRefund(pack, getSituationalState(player))
    if (!res.ok) return

    let currentProfile = recordRefundInProfile(
      getOrLoadLearningProfile(pack),
      pack.id
    )
    currentProfile = applyExposureToProfile(currentProfile, pack, 'shop.refund', [
      pack.scenes.shopOpen.refundLine,
      ...pack.scenes.shopOpen.lines,
    ])
    saveLearningProfile(currentProfile)

    const shopAct = pack.activities.find((a) => a.kind === 'shop-transaction')
    const issued = shopAct
      ? issueFreshActivityInstance(res.state, {
          questId: pack.quest.id,
          activityId: shopAct.id,
          npcId,
        })
      : { state: res.state, activityInstanceId: '' }

    setSituationalState(player, issued.state)
    await saveSituationalCheckpoint(player, pack.scenes.shopOpen.title)
    openPayload(
      makeBasePayload(pack, issued.state, currentProfile, {
        mode: 'shop',
        sceneKey: 'shop.open',
        questId: pack.quest.id,
        activityId: shopAct?.id,
        activityInstanceId: issued.activityInstanceId,
        title: pack.scenes.shopOpen.title,
        lines: [pack.scenes.shopOpen.refundLine, ...pack.scenes.shopOpen.lines],
        canBuy: true,
        canRefund: false,
      })
    )
  })

  function findOrder(current: GameProgressState) {
    for (const quest of getAvailableQuestsForNpc(pack, current, npcId)) {
      if (quest.kind !== 'side' || quest.activityIds.length !== 1) continue
      const act = resolveActivityById(pack, quest.activityIds[0])
      if (act?.kind === 'language-order' && act.status === 'active') return { quest, act }
    }
  }

  function showOrder(
    current: GameProgressState, quest: QuestDefinition, act: LanguageOrder,
    audioStatus: AudioStatus, retry: boolean, openedHelp: HelpLevel[], retryDraft = ''
  ) {
    const currentProfile = getOrLoadLearningProfile(pack)
    openPayload(makeBasePayload(pack, current, currentProfile, {
      mode: 'input', sceneKey: 'quest.language.order', title: quest.title,
      activityId: act.id, questId: quest.id,
      activityInstanceId: current.pendingActivity!.activityInstanceId,
      lines: act.lines, audioText: act.audioText, audioStatus, retry, openedHelp, retryDraft,
      supportText: orderSupport(pack, act, currentProfile.evidenceLog),
      feedbackLine: retry ? act.wrongFeedback : null,
      feedbackStatus: retry ? 'wrong' : '',
    }))
  }

  function issueOrder(current: GameProgressState, quest: QuestDefinition, act: LanguageOrder) {
    const next = issueOrderInstance(current, { questId: quest.id, activityId: act.id, npcId })
    setSituationalState(player, next)
    return next
  }

  function currentOrder(id: unknown) {
    const active = activePanelByPlayer.get(player.id)
    const current = getSituationalState(player)
    const pending = current.pendingActivity
    if (!active || active.mode !== 'input' || active.npcId !== npcId ||
        !pending || pending.npcId !== npcId || !id || id !== pending.activityInstanceId ||
        id !== active.activityInstanceId || current.consumedActivityInstanceIds.includes(id)) return
    const order = findOrder(current)
    if (!order || order.quest.id !== pending.questId || order.act.id !== pending.activityId) return
    return { ...order, active, current, activityInstanceId: pending.activityInstanceId }
  }

  gui.on('start-language', () => {
    const active = activePanelByPlayer.get(player.id)
    const current = getSituationalState(player)
    const order = findOrder(current)
    if (!order || active?.sceneKey !== 'scene.epilogue.revisit' || active.npcId !== npcId) return
    const { quest, act } = order
    recordLinesExposure(pack, 'quest.language.order', act.lines)
    showOrder(issueOrder(current, quest, act), quest, act, 'pending', false, [])
  })

  gui.on('audio-result', (data: { activityInstanceId?: string; result?: unknown }) => {
    const order = currentOrder(data?.activityInstanceId)
    if (!order || (data.result !== 'played' && data.result !== 'fallback')) return
    const { active, current, quest, act } = order
    // Text disclosure is sticky; late playback callbacks cannot undo it.
    if (active.audioStatus === 'fallback' || active.audioStatus === data.result) return
    showOrder(current, quest, act, data.result, active.retry, [...active.openedHelp])
  })

  gui.on('submit-input', async (data: { activityInstanceId?: string; value?: unknown }) => {
    const order = currentOrder(data?.activityInstanceId)
    if (!order) return
    const { active, current, quest, act, activityInstanceId } = order
    let nextProfile = getOrLoadLearningProfile(pack)
    const grading = gradeOrder(pack, act, nextProfile.evidenceLog, {
      activityInstanceId, value: data.value, audioStatus: active.audioStatus,
      helpUsed: [...active.openedHelp], retry: active.retry,
    })
    const result = applyGradedActivityResult(pack, current, grading)
    if (result.rejected) return
    for (const draft of grading.evidenceDrafts) {
      nextProfile = applyEvidenceToProfile(nextProfile, draft).profile
    }
    const lines = grading.ok ? act.correctFeedback : [act.wrongFeedback]
    nextProfile = applyExposureToProfile(nextProfile, pack, 'quest.language.feedback', lines)
    saveLearningProfile(nextProfile)
    if (!grading.ok) {
      showOrder(issueOrder(current, quest, act), quest, act,
        active.audioStatus, true, [...active.openedHelp], String(data.value))
      return
    }
    setSituationalState(player, result.state)
    openPayload(makeBasePayload(pack, result.state, nextProfile, {
      mode: 'complete', sceneKey: 'quest.language.complete', title: quest.title,
      lines, completeTitle: quest.title, completeBody: act.completeBody,
    }))
    await saveSituationalCheckpoint(player, quest.title)
  })

  function startChoiceQuest(kind: 'review' | 'side', questId?: string) {
    const active = activePanelByPlayer.get(player.id)
    if (!active || active.npcId !== npcId) return
    if (active.sceneKey !== 'scene.epilogue.revisit' &&
      !(active.sceneKey === 'scene.shop.done' && kind === 'side')) return
    const current = getSituationalState(player)
    if (current.errand.stage !== 'completed') return
    const available = getAvailableQuestsForNpc(pack, current, npcId)
    const selectedQuest = available.find(q => q.kind === kind && (kind === 'review' || q.id === questId))
    if (!selectedQuest) return
    const nextActId = getNextActivityForQuest(pack, current, selectedQuest.id)
    if (!nextActId) return
    const act = resolveActivityById(pack, nextActId)
    if (!act || act.kind !== 'contextual-choice') return

    const issued = issueFreshActivityInstance(current, {
      questId: selectedQuest.id,
      activityId: act.id,
      npcId,
    })
    setSituationalState(player, issued.state)

    const introLines = [...(selectedQuest.introLines ?? []), ...act.lines]
    const currentProfile = recordLinesExposure(
      pack,
      `${kind}.${selectedQuest.id}.${act.id}`,
      introLines
    )
    openPayload(
      makeBasePayload(pack, issued.state, currentProfile, {
        mode: 'choice',
        sceneKey: `quest.${kind}.${act.id}`,
        questId: selectedQuest.id,
        activityId: act.id,
        activityInstanceId: issued.activityInstanceId,
        title: selectedQuest.title,
        openedHelp: [],
        lines: introLines,
        choices: act.choices,
      })
    )
  }
  gui.on('start-review', () => startChoiceQuest('review'))
  gui.on('start-side', (data: { questId?: string }) => startChoiceQuest('side', data?.questId))

  gui.on(
    'choice',
    async (data: {
      activityInstanceId?: string
      choiceId?: string
      helpUsed?: string[]
    }) => {
      const active = activePanelByPlayer.get(player.id)
      if (!active) return
      const current = getSituationalState(player)
      const pending = current.pendingActivity
      if (!pending || pending.activityInstanceId !== active.activityInstanceId) {
        return
      }
      if (
        active.mode !== 'choice' || active.npcId !== npcId || pending.npcId !== npcId ||
        active.questId !== pending.questId || active.activityId !== pending.activityId ||
        data?.activityInstanceId !== pending.activityInstanceId
      ) {
        return
      }

      const quest = pack.quests.find((q) => q.id === pending.questId)
      const activity = resolveActivityById(pack, pending.activityId)
      if (!quest || !activity || activity.kind !== 'contextual-choice') {
        return
      }

      let currentProfile = getOrLoadLearningProfile(pack)
      const mergedHelp = [...active.openedHelp]
      const grading = gradeChoiceActivity(pack, activity, {
        questId: quest.id,
        activityInstanceId: pending.activityInstanceId,
        choiceId: String(data?.choiceId || ''),
        retry: active.retry,
        helpUsed: mergedHelp,
      })

      if (grading.invalid) return

      for (const draft of grading.evidenceDrafts) {
        // Multi-point prompts must not award retention for unrelated concepts.
        if (quest.kind === 'side' && quest.repeatable && draft.evidenceKind === 'independent_correct' &&
            draft.knowledgePointIds.length === 1) {
          const point = reviewSchedule(pack, currentProfile.evidenceLog, draft.timestamp)
            .find(p => p.ability === draft.ability && p.knowledgePointId === draft.knowledgePointIds[0])
          draft.evidenceKind = reviewKind(point, activity.id)
        }
        currentProfile = applyEvidenceToProfile(currentProfile, draft).profile
      }

      const ruleRes = applyGradedActivityResult(pack, current, grading)
      if (ruleRes.rejected) {
        return
      }

      if (!grading.ok) {
        // A correction is help, not an independent recall. Rotate the attempt
        // before accepting another click, without dropping the opened hints.
        const retry = issueFreshActivityInstance(ruleRes.state, {
          questId: quest.id, activityId: activity.id, npcId,
        })
        setSituationalState(player, retry.state)
        if (grading.feedbackLine) {
          currentProfile = applyExposureToProfile(
            currentProfile,
            pack,
            `${active.sceneKey}.wrong`,
            [grading.feedbackLine]
          )
        }
        saveLearningProfile(currentProfile)
        openPayload(
          makeBasePayload(pack, retry.state, currentProfile, {
            mode: 'choice',
            sceneKey: active.sceneKey,
            questId: quest.id,
            activityId: activity.id,
            activityInstanceId: retry.activityInstanceId,
            retry: true,
            openedHelp: mergedHelp,
            title:
              quest.kind === 'main' && activity.id === changeAct.id
                ? pack.scenes.requesterIntro.title
                : quest.kind === 'main' && activity.id === epilogueAct.id
                  ? pack.scenes.epilogueBeforeDelivery.title
                  : quest.title,
            lines: activity.lines,
            choices: activity.choices,
            feedbackLine: grading.feedbackLine ?? activity.wrongFeedback,
            feedbackStatus: 'wrong',
          })
        )
        return
      }

      setSituationalState(player, ruleRes.state)
      // Correct choice!
      if (grading.feedbackLines?.length) {
        currentProfile = applyExposureToProfile(
          currentProfile,
          pack,
          `${active.sceneKey}.ok`,
          grading.feedbackLines
        )
      }

      if (quest.kind === 'main') {
        saveLearningProfile(currentProfile)
        if (activity.id === changeAct.id) {
          await saveSituationalCheckpoint(
            player,
            pack.scenes.requesterAfterDelivery.title
          )
          openPayload(
            makeBasePayload(pack, ruleRes.state, currentProfile, {
              mode: 'dialogue',
              sceneKey: 'quest.change.done',
              title: pack.scenes.requesterAfterDelivery.title,
              lines: grading.feedbackLines ?? activity.correctFeedback,
              actionType: 'close',
            })
          )
          return
        }
        if (activity.id === epilogueAct.id) {
          await saveSituationalCheckpoint(player, pack.copy.completeTitle)
          openPayload(
            makeBasePayload(pack, ruleRes.state, currentProfile, {
              mode: 'complete',
              sceneKey: 'quest.complete',
              title: pack.copy.completeTitle,
              lines: grading.feedbackLines ?? activity.correctFeedback,
              completeTitle: pack.copy.completeTitle,
              completeBody: pack.copy.completeSummary,
            })
          )
          return
        }
      }

      // Review or side quest progression
      if (!ruleRes.questCompleted) {
        const nextActId = getNextActivityForQuest(pack, ruleRes.state, quest.id)
        const nextAct = nextActId ? resolveActivityById(pack, nextActId) : undefined
        if (nextAct && nextAct.kind === 'contextual-choice') {
          const nextIssued = issueFreshActivityInstance(ruleRes.state, {
            questId: quest.id,
            activityId: nextAct.id,
            npcId,
          })
          setSituationalState(player, nextIssued.state)
          currentProfile = applyExposureToProfile(
            currentProfile,
            pack,
            `quest.review.${nextAct.id}`,
            nextAct.lines
          )
          saveLearningProfile(currentProfile)
          openPayload(
            makeBasePayload(pack, nextIssued.state, currentProfile, {
              mode: 'choice',
              sceneKey: `quest.review.${nextAct.id}`,
              questId: quest.id,
              activityId: nextAct.id,
              activityInstanceId: nextIssued.activityInstanceId,
              title: quest.title,
              openedHelp: [],
              lines: [...(grading.feedbackLines ?? []), ...nextAct.lines],
              choices: nextAct.choices,
            })
          )
          return
        }
      }

      if (quest.completionLines?.length) {
        currentProfile = applyExposureToProfile(
          currentProfile,
          pack,
          `quest.${quest.id}.done`,
          quest.completionLines
        )
      }
      saveLearningProfile(currentProfile)
      const side = quest.kind === 'side'
      const reward = pack.items.find(item => item.id === quest.oneTimeRewardId &&
        !current.claimedRewardIds.includes(item.id))
      await saveSituationalCheckpoint(player, quest.title)
      openPayload(
        makeBasePayload(pack, ruleRes.state, currentProfile, {
          mode: 'complete',
          sceneKey: side ? 'quest.side.complete' : 'quest.review.complete',
          title: side ? quest.title : pack.copy.reviewTitle,
          lines: [
            ...(grading.feedbackLines ?? []),
            ...(quest.completionLines ?? []),
          ],
          completeTitle: side ? quest.title : pack.copy.reviewTitle,
          completeBody: side && quest.repeatable
            ? '包裹已装车。可随时来店里帮忙，不会重复发放谢礼。'
            : side
            ? [reward && `收到：${reward.meaningZh}。`, '委托完成。回到茶亭，可继续复习或查看新委托。'].filter(Boolean).join('')
            : pack.copy.reviewCompleteSummary,
        })
      )
    }
  )

  gui.on('replay', async () => {
    await closeAndUnlock()
    await startFreshSituationalRun(player, { teleportToSpawn: true })
  })

  // Route by NPC role + authoritative game state
  if (npc.role === 'notice') {
    state = applyNoticeRead(pack, state)
    setSituationalState(player, state)
    profile = recordLinesExposure(pack, 'scene.notice', pack.scenes.noticeBoard.lines)
    await saveSituationalCheckpoint(player, pack.scenes.noticeBoard.title)
    syncHud(player)
    openPayload(
      makeBasePayload(pack, state, profile, {
        mode: 'dialogue',
        sceneKey: 'scene.notice',
        title: pack.scenes.noticeBoard.title,
        lines: pack.scenes.noticeBoard.lines,
        actionType: 'close',
      })
    )
    return
  }

  if (npc.role === 'requester') {
    if (state.errand.stage === 'arrived' || state.errand.stage === 'notice_read') {
      profile = recordLinesExposure(
        pack,
        'scene.hanako.intro',
        pack.scenes.requesterIntro.lines
      )
      openPayload(
        makeBasePayload(pack, state, profile, {
          mode: 'dialogue',
          sceneKey: 'scene.hanako.intro',
          title: pack.scenes.requesterIntro.title,
          lines: pack.scenes.requesterIntro.lines,
          actionType: 'accept-errand',
        })
      )
      return
    }
    if (state.errand.stage === 'errand_accepted') {
      profile = recordLinesExposure(
        pack,
        'scene.hanako.reminder',
        pack.scenes.requesterReminder.lines
      )
      openPayload(
        makeBasePayload(pack, state, profile, {
          mode: 'dialogue',
          sceneKey: 'scene.hanako.reminder',
          title: pack.scenes.requesterReminder.title,
          lines: pack.scenes.requesterReminder.lines,
          actionType: 'close',
        })
      )
      return
    }
    if (state.errand.stage === 'item_bought') {
      const delivery = evaluateDelivery(pack, state)
      setSituationalState(player, delivery.state)
      if (delivery.outcome === 'wrong_item') {
        profile = recordLinesExposure(
          pack,
          'scene.hanako.wrong_item',
          pack.scenes.requesterWrongItem.lines
        )
        await saveSituationalCheckpoint(
          player,
          pack.scenes.requesterWrongItem.title
        )
        syncHud(player)
        openPayload(
          makeBasePayload(pack, delivery.state, profile, {
            mode: 'dialogue',
            sceneKey: 'scene.hanako.wrong_item',
            title: pack.scenes.requesterWrongItem.title,
            lines: pack.scenes.requesterWrongItem.lines,
            actionType: 'close',
          })
        )
        return
      }
      if (delivery.outcome === 'wrong_quantity') {
        profile = recordLinesExposure(
          pack,
          'scene.hanako.wrong_qty',
          pack.scenes.requesterWrongQuantity.lines
        )
        await saveSituationalCheckpoint(
          player,
          pack.scenes.requesterWrongQuantity.title
        )
        syncHud(player)
        openPayload(
          makeBasePayload(pack, delivery.state, profile, {
            mode: 'dialogue',
            sceneKey: 'scene.hanako.wrong_qty',
            title: pack.scenes.requesterWrongQuantity.title,
            lines: pack.scenes.requesterWrongQuantity.lines,
            actionType: 'close',
          })
        )
        return
      }
      if (delivery.outcome === 'ready_for_change') {
        const issued = issueFreshActivityInstance(delivery.state, {
          questId: pack.quest.id,
          activityId: changeAct.id,
          npcId,
        })
        setSituationalState(player, issued.state)
        profile = recordLinesExposure(pack, 'quest.change', changeAct.lines)
        openPayload(
          makeBasePayload(pack, issued.state, profile, {
            mode: 'choice',
            sceneKey: 'quest.change',
            questId: pack.quest.id,
            activityId: changeAct.id,
            activityInstanceId: issued.activityInstanceId,
            title: pack.scenes.requesterIntro.title,
            lines: changeAct.lines,
            choices: changeAct.choices,
          })
        )
        return
      }
    }
    profile = recordLinesExposure(
      pack,
      'scene.hanako.done',
      pack.scenes.requesterAfterDelivery.lines
    )
    openPayload(
      makeBasePayload(pack, state, profile, {
        mode: 'dialogue',
        sceneKey: 'scene.hanako.done',
        title: pack.scenes.requesterAfterDelivery.title,
        lines: pack.scenes.requesterAfterDelivery.lines,
        actionType: 'close',
      })
    )
    return
  }

  if (npc.role === 'shopkeeper') {
    if (state.errand.stage === 'arrived' || state.errand.stage === 'notice_read') {
      profile = recordLinesExposure(
        pack,
        'scene.shop.before',
        pack.scenes.shopBeforeErrand.lines
      )
      openPayload(
        makeBasePayload(pack, state, profile, {
          mode: 'dialogue',
          sceneKey: 'scene.shop.before',
          title: pack.scenes.shopBeforeErrand.title,
          lines: pack.scenes.shopBeforeErrand.lines,
          actionType: 'close',
        })
      )
      return
    }
    if (state.errand.stage === 'errand_accepted') {
      const shopAct = pack.activities.find((a) => a.kind === 'shop-transaction')
      const issued = shopAct
        ? issueFreshActivityInstance(state, {
            questId: pack.quest.id,
            activityId: shopAct.id,
            npcId,
          })
        : { state, activityInstanceId: '' }
      setSituationalState(player, issued.state)
      profile = recordLinesExposure(pack, 'shop.open', pack.scenes.shopOpen.lines)
      openPayload(
        makeBasePayload(pack, issued.state, profile, {
          mode: 'shop',
          sceneKey: 'shop.open',
          questId: pack.quest.id,
          activityId: shopAct?.id,
          activityInstanceId: issued.activityInstanceId,
          title: pack.scenes.shopOpen.title,
          lines: pack.scenes.shopOpen.lines,
          canBuy: true,
          canRefund: false,
        })
      )
      return
    }
    if (state.errand.stage === 'item_bought') {
      profile = recordLinesExposure(pack, 'shop.holding', [
        pack.scenes.shopOpen.alreadyHoldingLine,
      ])
      openPayload(
        makeBasePayload(pack, state, profile, {
          mode: 'shop',
          sceneKey: 'shop.holding',
          title: pack.scenes.shopOpen.title,
          lines: [pack.scenes.shopOpen.alreadyHoldingLine],
          canBuy: false,
          canRefund: true,
        })
      )
      return
    }
    profile = recordLinesExposure(
      pack,
      'scene.shop.done',
      pack.scenes.shopOpen.afterCompleteLines
    )
    openPayload(
      makeBasePayload(pack, state, profile, {
        mode: 'dialogue',
        sceneKey: 'scene.shop.done',
        sideChoices: state.errand.stage === 'completed' ? shopReviews(pack, state, profile, npcId) : [],
        title: pack.scenes.shopOpen.title,
        lines: pack.scenes.shopOpen.afterCompleteLines,
        actionType: 'close',
      })
    )
    return
  }

  if (npc.role === 'epilogue') {
    if (state.errand.stage === 'delivered') {
      const issued = issueFreshActivityInstance(state, {
        questId: pack.quest.id,
        activityId: epilogueAct.id,
        npcId,
      })
      setSituationalState(player, issued.state)
      profile = recordLinesExposure(pack, 'quest.epilogue', epilogueAct.lines)
      openPayload(
        makeBasePayload(pack, issued.state, profile, {
          mode: 'choice',
          sceneKey: 'quest.epilogue',
          questId: pack.quest.id,
          activityId: epilogueAct.id,
          activityInstanceId: issued.activityInstanceId,
          title: pack.scenes.epilogueBeforeDelivery.title,
          lines: epilogueAct.lines,
          choices: epilogueAct.choices,
        })
      )
      return
    }
    if (state.errand.stage === 'completed') {
      const available = getAvailableQuestsForNpc(pack, state, npcId)
      const sideChoices = available.filter(q => {
        if (q.kind !== 'side') return false
        const id = getNextActivityForQuest(pack, state, q.id)
        return id && resolveActivityById(pack, id)?.kind === 'contextual-choice'
      }).map(({ id, title }) => ({ id, title }))
      // A finished one-shot errand leaves a visible trace on subsequent visits.
      const lastDelivery = pack.quests.filter(q =>
        q.kind === 'side' && !q.repeatable && q.status !== 'retired' &&
        q.triggerNpcId === npcId && q.completionLines?.length &&
        state.quests[q.id]?.status === 'completed'
      ).sort((a, b) => b.order - a.order)[0]
      const revisitLines = lastDelivery?.completionLines ?? pack.scenes.epilogueAfterComplete.lines
      const hasReview = available.some((q) => q.kind === 'review')
      profile = recordLinesExposure(
        pack,
        'scene.epilogue.revisit',
        revisitLines
      )
      openPayload(
        makeBasePayload(pack, state, profile, {
          mode: 'dialogue',
          sceneKey: 'scene.epilogue.revisit',
          title: pack.scenes.epilogueAfterComplete.title,
          lines: revisitLines,
          sideChoices,
          canStartLanguage: Boolean(findOrder(state)),
          actionType: hasReview ? 'start-review' : 'close',
        })
      )
      return
    }
    profile = recordLinesExposure(
      pack,
      'scene.epilogue.before',
      pack.scenes.epilogueBeforeDelivery.lines
    )
    openPayload(
      makeBasePayload(pack, state, profile, {
        mode: 'dialogue',
        sceneKey: 'scene.epilogue.before',
        title: pack.scenes.epilogueBeforeDelivery.title,
        lines: pack.scenes.epilogueBeforeDelivery.lines,
        actionType: 'close',
      })
    )
  }
}

export function getActiveStorageKeyForSituational(): string {
  return getSaveStorageKey(getSituationalPack().id)
}

/** Generic thin event factory for situational/Japanese RPG NPCs/objects (E1, E4). */
export function createSituationalNpcEvent(
  npcId: string,
  options?: { graphic?: string; promptLabel?: string }
): EventDefinition {
  const resolveNpc = () => {
    try {
      return getSituationalPack().npcs.find((n) => n.id === npcId)
    } catch {
      return undefined
    }
  }
  const graphic = options?.graphic ?? resolveNpc()?.graphic ?? 'female'
  const label = () => options?.promptLabel ?? resolveNpc()?.promptLabel ?? '对话'

  return withInteractPrompt(
    {
      onInit() {
        this.setGraphic(graphic)
        this.through = true
        showQuestMarker(this, resolveNpc()?.role === 'notice')
      },
      onChanges(player: RpgPlayer) {
        try {
          const pack = getSituationalPack()
          const state = getSituationalState(player)
          showQuestMarker(this, isSituationalNpcActive(pack, state, npcId))
        } catch {
          showQuestMarker(this, false)
        }
      },
      async onAction(player: RpgPlayer) {
        await openSituationalNpc(player, npcId)
      },
    },
    label
  )
}
