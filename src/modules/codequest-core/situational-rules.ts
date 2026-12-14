import type {
  QuestDefinition,
  SituationalPack,
} from '../../../packages/content'
import type { ActivityGradingResult } from './pedagogy'

export const CURRENT_GAME_STATE_SCHEMA_VERSION = 2
export const SITUATIONAL_STATE_VAR = 'cq_situational_state'

export type SituationalStage =
  | 'arrived'
  | 'notice_read'
  | 'errand_accepted'
  | 'item_bought'
  | 'delivered'
  | 'completed'

export type QuestProgressEntry = {
  status: 'not_started' | 'in_progress' | 'completed'
  completedActivities: string[]
  completedCount: number
}

export type PendingActivityInstance = {
  activityInstanceId: string
  questId: string
  activityId: string
  npcId: string
}

export type ErrandGameState = {
  stage: SituationalStage
  noticeRead: boolean
  walletYen: number
  bagItem: { itemId: string; quantity: number } | null
  exchangeUnlocked: boolean
  rewardItemId: string | null
  completed: boolean
}

/**
 * Pure Game Progress State (E1, E2):
 * Owns map/quest/inventory/reward progress ONLY. Contains NO learning evidence.
 */
export type GameProgressState = {
  schemaVersion: 2
  packId: string
  packVersion: string
  activeQuestId: string
  activitySeq: number
  pendingActivity: PendingActivityInstance | null
  consumedActivityInstanceIds: string[]
  claimedRewardIds: string[]
  quests: Record<string, QuestProgressEntry>
  errand: ErrandGameState
}

const VALID_STAGES = new Set<SituationalStage>([
  'arrived',
  'notice_read',
  'errand_accepted',
  'item_bought',
  'delivered',
  'completed',
])

export function cloneGameState(state: GameProgressState): GameProgressState {
  return JSON.parse(JSON.stringify(state)) as GameProgressState
}

export function createInitialGameState(pack: SituationalPack): GameProgressState {
  const quests: Record<string, QuestProgressEntry> = {}
  for (const q of pack.quests) {
    quests[q.id] = {
      status: 'not_started',
      completedActivities: [],
      completedCount: 0,
    }
  }
  return {
    schemaVersion: CURRENT_GAME_STATE_SCHEMA_VERSION,
    packId: pack.id,
    packVersion: pack.version,
    activeQuestId: pack.quest.id,
    activitySeq: 0,
    pendingActivity: null,
    consumedActivityInstanceIds: [],
    claimedRewardIds: [],
    quests,
    errand: {
      stage: 'arrived',
      noticeRead: false,
      walletYen: 0,
      bagItem: null,
      exchangeUnlocked: false,
      rewardItemId: null,
      completed: false,
    },
  }
}

export function serializeGameState(state: GameProgressState): string {
  return JSON.stringify(state)
}

export function deserializeGameState(
  pack: SituationalPack,
  raw: unknown
): GameProgressState | null {
  if (!raw) return null
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!parsed || typeof parsed !== 'object') return null
    if (
      parsed.packId !== pack.id ||
      parsed.schemaVersion !== CURRENT_GAME_STATE_SCHEMA_VERSION
    ) {
      return null
    }
    const errand = parsed.errand
    if (!errand || !VALID_STAGES.has(errand.stage)) return null

    const quests: Record<string, QuestProgressEntry> = {}
    for (const q of pack.quests) {
      const existing = parsed.quests?.[q.id]
      quests[q.id] = {
        status:
          existing?.status === 'in_progress' || existing?.status === 'completed'
            ? existing.status
            : 'not_started',
        completedActivities: Array.isArray(existing?.completedActivities)
          ? existing.completedActivities.map(String)
          : [],
        completedCount: Number.isFinite(Number(existing?.completedCount))
          ? Math.max(0, Math.floor(Number(existing.completedCount)))
          : 0,
      }
    }

    const pending =
      parsed.pendingActivity &&
      typeof parsed.pendingActivity.activityInstanceId === 'string' &&
      typeof parsed.pendingActivity.questId === 'string' &&
      typeof parsed.pendingActivity.activityId === 'string'
        ? {
            activityInstanceId: parsed.pendingActivity.activityInstanceId,
            questId: parsed.pendingActivity.questId,
            activityId: parsed.pendingActivity.activityId,
            npcId: String(parsed.pendingActivity.npcId || ''),
          }
        : null

    return {
      schemaVersion: CURRENT_GAME_STATE_SCHEMA_VERSION,
      packId: pack.id,
      packVersion: String(parsed.packVersion || pack.version),
      activeQuestId: String(parsed.activeQuestId || pack.quest.id),
      activitySeq: Number.isFinite(Number(parsed.activitySeq))
        ? Math.max(0, Math.floor(Number(parsed.activitySeq)))
        : 0,
      pendingActivity: pending,
      consumedActivityInstanceIds: Array.isArray(parsed.consumedActivityInstanceIds)
        ? parsed.consumedActivityInstanceIds.map(String)
        : [],
      claimedRewardIds: Array.isArray(parsed.claimedRewardIds)
        ? [...new Set(parsed.claimedRewardIds.map(String))]
        : [],
      quests,
      errand: {
        stage: errand.stage,
        noticeRead: Boolean(errand.noticeRead),
        walletYen: Number.isFinite(Number(errand.walletYen))
          ? Math.max(0, Math.floor(Number(errand.walletYen)))
          : 0,
        bagItem:
          errand.bagItem &&
          typeof errand.bagItem.itemId === 'string' &&
          Number.isFinite(Number(errand.bagItem.quantity))
            ? {
                itemId: errand.bagItem.itemId,
                quantity: Math.max(1, Math.floor(Number(errand.bagItem.quantity))),
              }
            : null,
        exchangeUnlocked: Boolean(errand.exchangeUnlocked),
        rewardItemId:
          typeof errand.rewardItemId === 'string' ? errand.rewardItemId : null,
        completed: Boolean(errand.completed),
      },
    }
  } catch {
    return null
  }
}

export function issueActivityInstance(
  state: GameProgressState,
  opts: { questId: string; activityId: string; npcId: string }
): { state: GameProgressState; activityInstanceId: string } {
  const next = cloneGameState(state)
  next.activitySeq += 1
  const activityInstanceId = `${opts.questId}:${opts.activityId}:${next.activitySeq}`
  next.pendingActivity = {
    activityInstanceId,
    questId: opts.questId,
    activityId: opts.activityId,
    npcId: opts.npcId,
  }
  return { state: next, activityInstanceId }
}

// LAN playtests over HTTP lack randomUUID(). getRandomValues works there too.
// Restoring a checkpoint must not reuse the earlier attempt's evidence key.
export function issueFreshActivityInstance(
  state: GameProgressState,
  opts: { questId: string; activityId: string; npcId: string },
  source: Pick<Crypto, 'getRandomValues'> = crypto
) {
  const issued = issueActivityInstance(state, opts)
  const nonce = source.getRandomValues(new Uint8Array(16))
  issued.activityInstanceId += ':' +
    Array.from(nonce, (n) => n.toString(16).padStart(2, '0')).join('')
  issued.state.pendingActivity!.activityInstanceId = issued.activityInstanceId
  return issued
}

export function issueOrderInstance(...args: Parameters<typeof issueFreshActivityInstance>): GameProgressState {
  return issueFreshActivityInstance(...args).state
}

export function clearPendingActivity(state: GameProgressState): GameProgressState {
  if (!state.pendingActivity) return state
  const next = cloneGameState(state)
  next.pendingActivity = null
  return next
}

export function applyNoticeRead(
  _pack: SituationalPack,
  state: GameProgressState
): GameProgressState {
  const next = cloneGameState(state)
  next.errand.noticeRead = true
  if (next.errand.stage === 'arrived') {
    next.errand.stage = 'notice_read'
  }
  const mainEntry = next.quests[next.activeQuestId]
  if (mainEntry && mainEntry.status === 'not_started') {
    mainEntry.status = 'in_progress'
  }
  return next
}

export function applyAcceptErrand(
  pack: SituationalPack,
  state: GameProgressState
): GameProgressState {
  if (state.errand.stage !== 'arrived' && state.errand.stage !== 'notice_read') {
    return state
  }
  const next = cloneGameState(state)
  next.errand.stage = 'errand_accepted'
  next.errand.walletYen = pack.quest.budgetYen
  next.errand.bagItem = null
  next.errand.exchangeUnlocked = false
  const mainEntry = next.quests[pack.quest.id]
  if (mainEntry) {
    mainEntry.status = 'in_progress'
  }
  return next
}

export function applyShopPurchase(
  pack: SituationalPack,
  state: GameProgressState,
  itemId: string,
  quantity: number
): { ok: boolean; error?: string; totalYen?: number; state: GameProgressState } {
  if (state.errand.stage !== 'errand_accepted' || state.errand.bagItem !== null) {
    return { ok: false, error: 'not_ready_to_buy', state }
  }
  const item = pack.items.find((i) => i.id === itemId && i.forSale)
  if (!item) {
    return { ok: false, error: 'invalid_item', state }
  }
  const validQty = pack.quantityOptions.some((q) => q.value === quantity)
  if (!validQty) {
    return { ok: false, error: 'invalid_quantity', state }
  }
  const totalYen = item.unitPriceYen * quantity
  if (state.errand.walletYen < totalYen) {
    return { ok: false, error: 'insufficient_funds', state }
  }
  const next = cloneGameState(state)
  next.errand.walletYen = state.errand.walletYen - totalYen
  next.errand.bagItem = { itemId: item.id, quantity }
  next.errand.stage = 'item_bought'
  next.errand.exchangeUnlocked = false
  return { ok: true, totalYen, state: next }
}

export function applyShopRefund(
  pack: SituationalPack,
  state: GameProgressState
): { ok: boolean; state: GameProgressState } {
  if (state.errand.stage !== 'item_bought' || state.errand.bagItem === null) {
    return { ok: false, state }
  }
  const next = cloneGameState(state)
  next.errand.walletYen = pack.quest.budgetYen
  next.errand.bagItem = null
  next.errand.stage = 'errand_accepted'
  next.errand.exchangeUnlocked = false
  return { ok: true, state: next }
}

export type DeliveryOutcome =
  | 'need_item'
  | 'wrong_item'
  | 'wrong_quantity'
  | 'ready_for_change'

export function evaluateDelivery(
  pack: SituationalPack,
  state: GameProgressState
): { outcome: DeliveryOutcome; state: GameProgressState } {
  if (state.errand.stage !== 'item_bought' || !state.errand.bagItem) {
    return { outcome: 'need_item', state }
  }
  if (state.errand.bagItem.itemId !== pack.quest.targetItemId) {
    const next = cloneGameState(state)
    next.errand.exchangeUnlocked = true
    return { outcome: 'wrong_item', state: next }
  }
  if (state.errand.bagItem.quantity !== pack.quest.targetQuantity) {
    const next = cloneGameState(state)
    next.errand.exchangeUnlocked = true
    return { outcome: 'wrong_quantity', state: next }
  }
  return { outcome: 'ready_for_change', state }
}

/**
 * Authoritative Game Rule transition consuming a Pedagogy grading result (E1, E7):
 * - Rejects stale, duplicate, or invalid activityInstanceId submissions with zero state mutation.
 * - Grants one-time rewards idempotently via claimedRewardIds.
 * - Review quests never roll back main quest progress or grant duplicate rewards.
 */
export function applyGradedActivityResult(
  pack: SituationalPack,
  state: GameProgressState,
  grading: ActivityGradingResult
): {
  ok: boolean
  rejected?: string
  questCompleted?: boolean
  state: GameProgressState
} {
  if (!grading || grading.invalid) {
    return { ok: false, rejected: grading?.reason || 'invalid_grading', state }
  }
  const pending = state.pendingActivity
  if (
    !pending ||
    pending.activityInstanceId !== grading.activityInstanceId ||
    pending.activityId !== grading.activityId ||
    state.consumedActivityInstanceIds.includes(grading.activityInstanceId)
  ) {
    return { ok: false, rejected: 'stale_or_duplicate_instance', state }
  }

  // Wrong answer keeps the pending activity instance open for retry with zero game mutation.
  if (!grading.ok) {
    return { ok: false, state }
  }

  const quest = pack.quests.find((q) => q.id === pending.questId)
  if (!quest || quest.status === 'retired') {
    return { ok: false, rejected: 'unknown_or_retired_quest', state }
  }

  // Precondition checks before mutating state
  const changeActId = pack.quest.changeActivityId ?? pack.quest.changeCheck?.id
  const epilogueActId = pack.quest.epilogueActivityId ?? pack.quest.epilogueCheck?.id

  if (quest.kind === 'main') {
    if (grading.activityId === changeActId) {
      if (
        state.errand.stage !== 'item_bought' ||
        !state.errand.bagItem ||
        state.errand.bagItem.itemId !== pack.quest.targetItemId ||
        state.errand.bagItem.quantity !== pack.quest.targetQuantity
      ) {
        return { ok: false, rejected: 'precondition_failed', state }
      }
    } else if (grading.activityId === epilogueActId) {
      if (state.errand.stage !== 'delivered') {
        return { ok: false, rejected: 'precondition_failed', state }
      }
    }
  } else {
    const prereqsMet = quest.prerequisites.every(
      (preId) => state.quests[preId]?.status === 'completed'
    )
    if (!prereqsMet) {
      return { ok: false, rejected: 'prerequisites_not_met', state }
    }
  }

  const next = cloneGameState(state)
  next.pendingActivity = null
  next.consumedActivityInstanceIds = [
    ...next.consumedActivityInstanceIds.slice(-199),
    grading.activityInstanceId,
  ]

  const entry = next.quests[quest.id] ?? {
    status: 'not_started',
    completedActivities: [],
    completedCount: 0,
  }
  if (!entry.completedActivities.includes(grading.activityId)) {
    entry.completedActivities.push(grading.activityId)
  }

  if (quest.kind === 'main') {
    if (grading.activityId === changeActId) {
      next.errand.bagItem = null
      next.errand.walletYen = 0
      next.errand.exchangeUnlocked = false
      next.errand.stage = 'delivered'
      if (!next.claimedRewardIds.includes(pack.quest.rewardItemId)) {
        next.claimedRewardIds.push(pack.quest.rewardItemId)
        next.errand.rewardItemId = pack.quest.rewardItemId
      } else {
        next.errand.rewardItemId = next.errand.rewardItemId ?? pack.quest.rewardItemId
      }
      entry.status = 'in_progress'
    } else if (grading.activityId === epilogueActId) {
      next.errand.stage = 'completed'
      next.errand.completed = true
      entry.status = 'completed'
      entry.completedCount += 1
    } else if (quest.activityIds.every((id) => entry.completedActivities.includes(id))) {
      entry.status = 'completed'
      entry.completedCount += 1
    } else {
      entry.status = 'in_progress'
    }
    next.quests[quest.id] = entry
    return {
      ok: true,
      questCompleted: entry.status === 'completed',
      state: next,
    }
  }

  // Review or side quest: NEVER rolls back errand / main quest
  const allDone = quest.activityIds.every((id) => entry.completedActivities.includes(id))
  if (allDone) {
    entry.status = 'completed'
    entry.completedCount += 1
    if (
      quest.kind === 'side' &&
      quest.oneTimeRewardId &&
      !next.claimedRewardIds.includes(quest.oneTimeRewardId)
    ) {
      next.claimedRewardIds.push(quest.oneTimeRewardId)
    }
    if (quest.repeatable) {
      entry.completedActivities = []
    }
  } else {
    if (entry.status === 'not_started') entry.status = 'in_progress'
  }
  next.quests[quest.id] = entry
  return {
    ok: true,
    questCompleted: allDone,
    state: next,
  }
}

export function getAvailableQuestsForNpc(
  pack: SituationalPack,
  state: GameProgressState,
  npcId: string
): QuestDefinition[] {
  return [...pack.quests]
    .filter((q) => q.status !== 'retired')
    .filter((q) => q.kind !== 'main')
    .filter((q) => (q.triggerNpcId ? q.triggerNpcId === npcId : q.npcIds.includes(npcId)))
    .filter((q) =>
      q.prerequisites.every((preId) => state.quests[preId]?.status === 'completed')
    )
    .filter((q) => q.repeatable || state.quests[q.id]?.status !== 'completed')
    .sort((a, b) => a.order - b.order)
}

export function getNextActivityForQuest(
  pack: SituationalPack,
  state: GameProgressState,
  questId: string
): string | null {
  const quest = pack.quests.find((q) => q.id === questId && q.status !== 'retired')
  if (!quest) return null
  const completed = state.quests[quest.id]?.completedActivities ?? []
  const nextActId = quest.activityIds.find((id) => !completed.includes(id))
  return nextActId ?? quest.activityIds[0] ?? null
}

export function buildSituationalObjectives(
  pack: SituationalPack,
  state: GameProgressState
): Array<{ id: string; text: string; done: boolean }> {
  const stage = state.errand.stage
  const boughtCorrectly =
    (stage === 'item_bought' &&
      state.errand.bagItem?.itemId === pack.quest.targetItemId &&
      state.errand.bagItem?.quantity === pack.quest.targetQuantity) ||
    stage === 'delivered' ||
    stage === 'completed'

  const doneByStepId: Record<string, boolean> = {
    'step.read_notice': state.errand.noticeRead,
    'step.talk_hanako':
      stage === 'errand_accepted' ||
      stage === 'item_bought' ||
      stage === 'delivered' ||
      stage === 'completed',
    'step.buy_at_shop': boughtCorrectly,
    'step.deliver_hanako': stage === 'delivered' || stage === 'completed',
    'step.greet_kenji': stage === 'completed',
  }

  const mainQuest = pack.quests.find((q) => q.id === pack.quest.id)
  const steps = mainQuest?.steps ?? pack.quest.steps

  return [...steps]
    .sort((a, b) => a.order - b.order)
    .map((step) => ({
      id: step.id,
      text: step.objectiveText,
      done: Boolean(doneByStepId[step.id]),
    }))
}

export function buildSituationalStatusBadges(
  pack: SituationalPack,
  state: GameProgressState
): Array<{ id: string; label: string; value: string }> {
  const bagLabel = (() => {
    if (state.errand.bagItem) {
      const item = pack.items.find((i) => i.id === state.errand.bagItem?.itemId)
      const name = item ? item.nameJp : state.errand.bagItem.itemId
      return `${name} ×${state.errand.bagItem.quantity}`
    }
    if (state.errand.rewardItemId) {
      const reward = pack.items.find((i) => i.id === state.errand.rewardItemId)
      return reward ? `${reward.nameJp} ×1` : state.errand.rewardItemId
    }
    return pack.copy.emptyBagLabel
  })()

  return [
    {
      id: 'wallet',
      label: pack.copy.walletLabel,
      value: `${state.errand.walletYen}${pack.copy.currencyUnit}`,
    },
    {
      id: 'bag',
      label: pack.copy.bagLabel,
      value: bagLabel,
    },
  ]
}

export function isSituationalNpcActive(
  pack: SituationalPack,
  state: GameProgressState,
  npcId: string
): boolean {
  const npc = pack.npcs.find((n) => n.id === npcId)
  if (!npc) return false
  const stage = state.errand.stage
  if (stage === 'arrived') return npc.role === 'notice'
  if (stage === 'notice_read') return npc.role === 'requester'
  if (stage === 'errand_accepted') return npc.role === 'shopkeeper'
  if (stage === 'item_bought') {
    return state.errand.exchangeUnlocked
      ? npc.role === 'shopkeeper'
      : npc.role === 'requester'
  }
  if (stage === 'delivered') return npc.role === 'epilogue'
  if (stage === 'completed') {
    return getAvailableQuestsForNpc(pack, state, npcId).some((q) => q.kind === 'side')
  }
  return false
}
