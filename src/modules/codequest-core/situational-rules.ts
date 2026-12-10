import type {
  ProgressiveLine,
  SituationalPack,
} from '../../../packages/content'

export type HelpLevel = 'kana' | 'vocab' | 'grammar' | 'translation'

export type SituationalStage =
  | 'arrived'
  | 'notice_read'
  | 'errand_accepted'
  | 'item_bought'
  | 'delivered'
  | 'completed'

export type MisunderstandingRecord = {
  kind: 'wrong_item' | 'wrong_quantity' | 'wrong_change' | 'wrong_epilogue'
  detail: string
}

export type PurchaseRecord = {
  itemId: string
  quantity: number
  totalYen: number
}

export type SituationalGameState = {
  stage: SituationalStage
  noticeRead: boolean
  walletYen: number
  bagItem: { itemId: string; quantity: number } | null
  exchangeUnlocked: boolean
  rewardItemId: string | null
  completed: boolean
}

export type SituationalLearningObservation = {
  knowledgePointsSeen: string[]
  helpOpened: Record<string, HelpLevel[]>
  misunderstandings: MisunderstandingRecord[]
  purchaseHistory: PurchaseRecord[]
  refundCount: number
}

export type SituationalState = {
  schemaVersion: 1
  scope: 'prototype'
  packId: string
  questId: string
  game: SituationalGameState
  learning: SituationalLearningObservation
}

export const SITUATIONAL_STATE_VAR = 'cq_situational_state'

export function createInitialSituationalState(
  pack: SituationalPack
): SituationalState {
  return {
    schemaVersion: 1,
    scope: 'prototype',
    packId: pack.id,
    questId: pack.quest.id,
    game: {
      stage: 'arrived',
      noticeRead: false,
      walletYen: 0,
      bagItem: null,
      exchangeUnlocked: false,
      rewardItemId: null,
      completed: false,
    },
    learning: {
      knowledgePointsSeen: [],
      helpOpened: {},
      misunderstandings: [],
      purchaseHistory: [],
      refundCount: 0,
    },
  }
}

export function cloneState(state: SituationalState): SituationalState {
  return JSON.parse(JSON.stringify(state)) as SituationalState
}

export function serializeSituationalState(state: SituationalState): string {
  return JSON.stringify(state)
}

const VALID_STAGES = new Set<SituationalStage>([
  'arrived',
  'notice_read',
  'errand_accepted',
  'item_bought',
  'delivered',
  'completed',
])

export function deserializeSituationalState(
  pack: SituationalPack,
  raw: unknown
): SituationalState | null {
  if (!raw) return null
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!parsed || typeof parsed !== 'object') return null
    if (parsed.packId !== pack.id || parsed.schemaVersion !== 1) return null
    if (!parsed.game || !VALID_STAGES.has(parsed.game.stage)) return null
    return {
      schemaVersion: 1,
      scope: 'prototype',
      packId: pack.id,
      questId: String(parsed.questId || pack.quest.id),
      game: {
        stage: parsed.game.stage,
        noticeRead: Boolean(parsed.game.noticeRead),
        walletYen: Number.isFinite(Number(parsed.game.walletYen))
          ? Math.max(0, Math.floor(Number(parsed.game.walletYen)))
          : 0,
        bagItem:
          parsed.game.bagItem &&
          typeof parsed.game.bagItem.itemId === 'string' &&
          Number.isFinite(Number(parsed.game.bagItem.quantity))
            ? {
                itemId: parsed.game.bagItem.itemId,
                quantity: Math.max(1, Math.floor(Number(parsed.game.bagItem.quantity))),
              }
            : null,
        exchangeUnlocked: Boolean(parsed.game.exchangeUnlocked),
        rewardItemId:
          typeof parsed.game.rewardItemId === 'string'
            ? parsed.game.rewardItemId
            : null,
        completed: Boolean(parsed.game.completed),
      },
      learning: {
        knowledgePointsSeen: Array.isArray(parsed.learning?.knowledgePointsSeen)
          ? [...new Set(parsed.learning.knowledgePointsSeen.map(String))].sort()
          : [],
        helpOpened:
          parsed.learning?.helpOpened && typeof parsed.learning.helpOpened === 'object'
            ? parsed.learning.helpOpened
            : {},
        misunderstandings: Array.isArray(parsed.learning?.misunderstandings)
          ? parsed.learning.misunderstandings
          : [],
        purchaseHistory: Array.isArray(parsed.learning?.purchaseHistory)
          ? parsed.learning.purchaseHistory
          : [],
        refundCount: Number.isFinite(Number(parsed.learning?.refundCount))
          ? Math.max(0, Math.floor(Number(parsed.learning.refundCount)))
          : 0,
      },
    }
  } catch {
    return null
  }
}

export function recordSeenLines(
  state: SituationalState,
  lines: ProgressiveLine[]
): SituationalState {
  const next = cloneState(state)
  const seen = new Set(next.learning.knowledgePointsSeen)
  for (const line of lines) {
    for (const kpid of line.knowledgePointIds) {
      seen.add(kpid)
    }
  }
  next.learning.knowledgePointsSeen = [...seen].sort()
  return next
}

const VALID_HELP_LEVELS = new Set<HelpLevel>([
  'kana',
  'vocab',
  'grammar',
  'translation',
])

export function recordHelpToggle(
  state: SituationalState,
  sceneKey: string,
  level: string
): SituationalState {
  if (!sceneKey || !VALID_HELP_LEVELS.has(level as HelpLevel)) return state
  const next = cloneState(state)
  const existing = new Set<HelpLevel>(next.learning.helpOpened[sceneKey] ?? [])
  existing.add(level as HelpLevel)
  next.learning.helpOpened[sceneKey] = [...existing]
  return next
}

export function applyNoticeRead(
  pack: SituationalPack,
  state: SituationalState
): SituationalState {
  const next = recordSeenLines(state, pack.scenes.noticeBoard.lines)
  next.game.noticeRead = true
  if (next.game.stage === 'arrived') {
    next.game.stage = 'notice_read'
  }
  return next
}

export function applyAcceptErrand(
  pack: SituationalPack,
  state: SituationalState
): SituationalState {
  const next = recordSeenLines(state, pack.scenes.requesterIntro.lines)
  if (next.game.stage === 'arrived' || next.game.stage === 'notice_read') {
    next.game.stage = 'errand_accepted'
    next.game.walletYen = pack.quest.budgetYen
    next.game.bagItem = null
    next.game.exchangeUnlocked = false
  }
  return next
}

export function applyShopPurchase(
  pack: SituationalPack,
  state: SituationalState,
  itemId: string,
  quantity: number
): { ok: boolean; error?: string; totalYen?: number; state: SituationalState } {
  if (state.game.stage !== 'errand_accepted' || state.game.bagItem !== null) {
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
  if (state.game.walletYen < totalYen) {
    return { ok: false, error: 'insufficient_funds', state }
  }
  const next = recordSeenLines(state, [pack.scenes.shopOpen.purchaseConfirmLine])
  next.game.walletYen = state.game.walletYen - totalYen
  next.game.bagItem = { itemId: item.id, quantity }
  next.game.stage = 'item_bought'
  next.game.exchangeUnlocked = false
  next.learning.purchaseHistory.push({
    itemId: item.id,
    quantity,
    totalYen,
  })
  return { ok: true, totalYen, state: next }
}

export function applyShopRefund(
  pack: SituationalPack,
  state: SituationalState
): { ok: boolean; state: SituationalState } {
  if (state.game.stage !== 'item_bought' || state.game.bagItem === null) {
    return { ok: false, state }
  }
  const next = recordSeenLines(state, [pack.scenes.shopOpen.refundLine])
  next.game.walletYen = pack.quest.budgetYen
  next.game.bagItem = null
  next.game.stage = 'errand_accepted'
  next.game.exchangeUnlocked = false
  next.learning.refundCount += 1
  return { ok: true, state: next }
}

export type DeliveryOutcome =
  | 'need_item'
  | 'wrong_item'
  | 'wrong_quantity'
  | 'ready_for_change'

export function evaluateDelivery(
  pack: SituationalPack,
  state: SituationalState
): { outcome: DeliveryOutcome; state: SituationalState } {
  if (state.game.stage !== 'item_bought' || !state.game.bagItem) {
    return { outcome: 'need_item', state }
  }
  if (state.game.bagItem.itemId !== pack.quest.targetItemId) {
    const next = recordSeenLines(state, pack.scenes.requesterWrongItem.lines)
    next.game.exchangeUnlocked = true
    next.learning.misunderstandings.push({
      kind: 'wrong_item',
      detail: `${state.game.bagItem.itemId}x${state.game.bagItem.quantity}`,
    })
    return { outcome: 'wrong_item', state: next }
  }
  if (state.game.bagItem.quantity !== pack.quest.targetQuantity) {
    const next = recordSeenLines(state, pack.scenes.requesterWrongQuantity.lines)
    next.game.exchangeUnlocked = true
    next.learning.misunderstandings.push({
      kind: 'wrong_quantity',
      detail: `${state.game.bagItem.itemId}x${state.game.bagItem.quantity}`,
    })
    return { outcome: 'wrong_quantity', state: next }
  }
  const next = recordSeenLines(state, pack.quest.changeCheck.lines)
  return { outcome: 'ready_for_change', state: next }
}

export function applyChangeAnswer(
  pack: SituationalPack,
  state: SituationalState,
  choiceId: string
): { ok: boolean; invalid?: boolean; state: SituationalState } {
  if (
    state.game.stage !== 'item_bought' ||
    !state.game.bagItem ||
    state.game.bagItem.itemId !== pack.quest.targetItemId ||
    state.game.bagItem.quantity !== pack.quest.targetQuantity
  ) {
    return { ok: false, invalid: true, state }
  }
  const validChoice = pack.quest.changeCheck.choices.some((c) => c.id === choiceId)
  if (!validChoice) {
    return { ok: false, invalid: true, state }
  }
  if (choiceId === pack.quest.changeCheck.correctChoiceId) {
    const next = recordSeenLines(state, pack.quest.changeCheck.correctFeedback)
    next.game.bagItem = null
    next.game.walletYen = 0
    next.game.rewardItemId = pack.quest.rewardItemId
    next.game.exchangeUnlocked = false
    next.game.stage = 'delivered'
    return { ok: true, state: next }
  }
  const next = recordSeenLines(state, [pack.quest.changeCheck.wrongFeedback])
  next.learning.misunderstandings.push({
    kind: 'wrong_change',
    detail: choiceId,
  })
  return { ok: false, state: next }
}

export function applyEpilogueAnswer(
  pack: SituationalPack,
  state: SituationalState,
  choiceId: string
): { ok: boolean; invalid?: boolean; state: SituationalState } {
  if (state.game.stage !== 'delivered') {
    return { ok: false, invalid: true, state }
  }
  const validChoice = pack.quest.epilogueCheck.choices.some((c) => c.id === choiceId)
  if (!validChoice) {
    return { ok: false, invalid: true, state }
  }
  if (choiceId === pack.quest.epilogueCheck.correctChoiceId) {
    const next = recordSeenLines(state, pack.quest.epilogueCheck.correctFeedback)
    next.game.stage = 'completed'
    next.game.completed = true
    return { ok: true, state: next }
  }
  const next = recordSeenLines(state, [pack.quest.epilogueCheck.wrongFeedback])
  next.learning.misunderstandings.push({
    kind: 'wrong_epilogue',
    detail: choiceId,
  })
  return { ok: false, state: next }
}

export function buildSituationalObjectives(
  pack: SituationalPack,
  state: SituationalState
): Array<{ id: string; text: string; done: boolean }> {
  const stage = state.game.stage
  const boughtCorrectly =
    (stage === 'item_bought' &&
      state.game.bagItem?.itemId === pack.quest.targetItemId &&
      state.game.bagItem?.quantity === pack.quest.targetQuantity) ||
    stage === 'delivered' ||
    stage === 'completed'

  const doneByStepId: Record<string, boolean> = {
    'step.read_notice': state.game.noticeRead,
    'step.talk_hanako':
      stage === 'errand_accepted' ||
      stage === 'item_bought' ||
      stage === 'delivered' ||
      stage === 'completed',
    'step.buy_at_shop': boughtCorrectly,
    'step.deliver_hanako': stage === 'delivered' || stage === 'completed',
    'step.greet_kenji': stage === 'completed',
  }

  return [...pack.quest.steps]
    .sort((a, b) => a.order - b.order)
    .map((step) => ({
      id: step.id,
      text: step.objectiveText,
      done: Boolean(doneByStepId[step.id]),
    }))
}

export function buildSituationalStatusBadges(
  pack: SituationalPack,
  state: SituationalState
): Array<{ id: string; label: string; value: string }> {
  const bagLabel = (() => {
    if (state.game.bagItem) {
      const item = pack.items.find((i) => i.id === state.game.bagItem?.itemId)
      const name = item ? item.nameJp : state.game.bagItem.itemId
      return `${name} ×${state.game.bagItem.quantity}`
    }
    if (state.game.rewardItemId) {
      const reward = pack.items.find((i) => i.id === state.game.rewardItemId)
      return reward ? `${reward.nameJp} ×1` : state.game.rewardItemId
    }
    return pack.copy.emptyBagLabel
  })()

  return [
    {
      id: 'wallet',
      label: pack.copy.walletLabel,
      value: `${state.game.walletYen}${pack.copy.currencyUnit}`,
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
  state: SituationalState,
  npcId: string
): boolean {
  const npc = pack.npcs.find((n) => n.id === npcId)
  if (!npc) return false
  const stage = state.game.stage
  if (stage === 'arrived') return npc.role === 'notice'
  if (stage === 'notice_read') return npc.role === 'requester'
  if (stage === 'errand_accepted') return npc.role === 'shopkeeper'
  if (stage === 'item_bought') {
    return state.game.exchangeUnlocked
      ? npc.role === 'shopkeeper'
      : npc.role === 'requester'
  }
  if (stage === 'delivered') return npc.role === 'epilogue'
  return false
}

export function summarizePrototypeLearning(
  pack: SituationalPack,
  state: SituationalState
) {
  const helpToggleCount = Object.values(state.learning.helpOpened).reduce(
    (sum, levels) => sum + levels.length,
    0
  )
  return {
    knowledgePointsSeenCount: state.learning.knowledgePointsSeen.length,
    knowledgePointsTotal: pack.knowledgePoints.length,
    helpToggleCount,
    misunderstandingsCount: state.learning.misunderstandings.length,
    refundCount: state.learning.refundCount,
    purchaseCount: state.learning.purchaseHistory.length,
  }
}
