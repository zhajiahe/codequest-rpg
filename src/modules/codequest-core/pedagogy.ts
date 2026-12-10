import type {
  AbilityDimension,
  ActivityDefinition,
  ContextualChoiceActivity,
  EvidenceKind,
  ProgressiveLine,
  ShopTransactionActivity,
  SituationalPack,
} from '../../../packages/content'

export type HelpLevel = 'kana' | 'vocab' | 'grammar' | 'translation'

const VALID_HELP_LEVELS = new Set<HelpLevel>([
  'kana',
  'vocab',
  'grammar',
  'translation',
])

export type LearningEvidenceDraft = {
  dedupeKey: string
  packId: string
  packVersion: string
  activityId: string
  activityInstanceId: string
  activityRevision: number
  knowledgePointIds: string[]
  ability: AbilityDimension
  evidenceKind: EvidenceKind
  helpUsed: HelpLevel[]
  outcome: 'correct' | 'incorrect' | 'exposure'
  timestamp: string
  detail?: string
}

export type ActivityGradingResult = {
  ok: boolean
  invalid?: boolean
  reason?: string
  questId?: string
  activityId: string
  activityInstanceId: string
  choiceId?: string
  itemId?: string
  quantity?: number
  feedbackLine?: ProgressiveLine | null
  feedbackLines?: ProgressiveLine[]
  evidenceDrafts: LearningEvidenceDraft[]
}

export function sanitizeHelpLevels(levels?: readonly string[]): HelpLevel[] {
  if (!Array.isArray(levels)) return []
  const out = new Set<HelpLevel>()
  for (const lvl of levels) {
    if (VALID_HELP_LEVELS.has(lvl as HelpLevel)) {
      out.add(lvl as HelpLevel)
    }
  }
  return [...out]
}

export function gradeChoiceActivity(
  pack: SituationalPack,
  activity: ActivityDefinition,
  submission: {
    questId?: string
    activityInstanceId: string
    choiceId: string
    helpUsed?: readonly string[]
    context?: 'main' | 'side' | 'review'
    hasPriorEvidence?: boolean
    timestamp?: string
  }
): ActivityGradingResult {
  if (activity.kind !== 'contextual-choice') {
    return {
      ok: false,
      invalid: true,
      reason: 'activity_kind_mismatch',
      questId: submission.questId,
      activityId: activity.id,
      activityInstanceId: submission.activityInstanceId,
      evidenceDrafts: [],
    }
  }

  const instanceId = String(submission.activityInstanceId || '').trim()
  const choiceId = String(submission.choiceId || '').trim()
  if (!instanceId || !choiceId) {
    return {
      ok: false,
      invalid: true,
      reason: 'missing_instance_or_choice',
      questId: submission.questId,
      activityId: activity.id,
      activityInstanceId: instanceId,
      evidenceDrafts: [],
    }
  }

  const choiceActivity = activity as ContextualChoiceActivity
  const validChoice = choiceActivity.choices.some((c) => c.id === choiceId)
  if (!validChoice) {
    return {
      ok: false,
      invalid: true,
      reason: 'invalid_choice',
      questId: submission.questId,
      activityId: activity.id,
      activityInstanceId: instanceId,
      choiceId,
      evidenceDrafts: [],
    }
  }

  const helpUsed = sanitizeHelpLevels(submission.helpUsed)
  const isCorrect = choiceId === choiceActivity.correctChoiceId
  const outcome: 'correct' | 'incorrect' = isCorrect ? 'correct' : 'incorrect'

  let evidenceKind: EvidenceKind
  if (!isCorrect) {
    evidenceKind = 'incorrect'
  } else if (helpUsed.length > 0) {
    evidenceKind = 'assisted_correct'
  } else if (submission.context === 'review' && submission.hasPriorEvidence) {
    evidenceKind = 'spaced_recall'
  } else {
    evidenceKind = 'independent_correct'
  }

  const timestamp = submission.timestamp || new Date().toISOString()
  const dedupeKey = `${pack.id}::${activity.id}::${instanceId}::${outcome}::${choiceId}`

  const draft: LearningEvidenceDraft = {
    dedupeKey,
    packId: pack.id,
    packVersion: pack.version,
    activityId: activity.id,
    activityInstanceId: instanceId,
    activityRevision: activity.revision ?? 1,
    knowledgePointIds: [...activity.knowledgePointIds],
    ability: activity.ability,
    evidenceKind,
    helpUsed,
    outcome,
    timestamp,
    detail: choiceId,
  }

  return {
    ok: isCorrect,
    questId: submission.questId,
    activityId: activity.id,
    activityInstanceId: instanceId,
    choiceId,
    feedbackLine: isCorrect ? null : choiceActivity.wrongFeedback,
    feedbackLines: isCorrect ? choiceActivity.correctFeedback : [],
    evidenceDrafts: [draft],
  }
}

export function gradeShopActivity(
  pack: SituationalPack,
  activity: ActivityDefinition,
  submission: {
    questId?: string
    activityInstanceId: string
    itemId: string
    quantity: number
    helpUsed?: readonly string[]
    timestamp?: string
  },
  expected: {
    targetItemId: string
    targetQuantity: number
  }
): ActivityGradingResult {
  if (activity.kind !== 'shop-transaction') {
    return {
      ok: false,
      invalid: true,
      reason: 'activity_kind_mismatch',
      questId: submission.questId,
      activityId: activity.id,
      activityInstanceId: submission.activityInstanceId,
      evidenceDrafts: [],
    }
  }

  const instanceId = String(submission.activityInstanceId || '').trim()
  const shopActivity = activity as ShopTransactionActivity
  if (
    !instanceId ||
    !shopActivity.allowedItemIds.includes(submission.itemId) ||
    !shopActivity.allowedQuantities.includes(submission.quantity)
  ) {
    return {
      ok: false,
      invalid: true,
      reason: 'invalid_shop_selection',
      questId: submission.questId,
      activityId: activity.id,
      activityInstanceId: instanceId,
      evidenceDrafts: [],
    }
  }

  const helpUsed = sanitizeHelpLevels(submission.helpUsed)
  const matchesGoal =
    submission.itemId === expected.targetItemId &&
    submission.quantity === expected.targetQuantity
  const outcome: 'correct' | 'incorrect' = matchesGoal ? 'correct' : 'incorrect'
  const evidenceKind: EvidenceKind = !matchesGoal
    ? 'incorrect'
    : helpUsed.length > 0
      ? 'assisted_correct'
      : 'independent_correct'

  const timestamp = submission.timestamp || new Date().toISOString()
  const dedupeKey = `${pack.id}::${activity.id}::${instanceId}::${submission.itemId}x${submission.quantity}`

  return {
    ok: matchesGoal,
    questId: submission.questId,
    activityId: activity.id,
    activityInstanceId: instanceId,
    itemId: submission.itemId,
    quantity: submission.quantity,
    evidenceDrafts: [
      {
        dedupeKey,
        packId: pack.id,
        packVersion: pack.version,
        activityId: activity.id,
        activityInstanceId: instanceId,
        activityRevision: activity.revision ?? 1,
        knowledgePointIds: [...activity.knowledgePointIds],
        ability: activity.ability,
        evidenceKind,
        helpUsed,
        outcome,
        timestamp,
        detail: `${submission.itemId}x${submission.quantity}`,
      },
    ],
  }
}

export function buildExposureEvidence(
  pack: SituationalPack,
  sceneKey: string,
  lines: ProgressiveLine[],
  timestamp: string = new Date().toISOString()
): LearningEvidenceDraft[] {
  const drafts: LearningEvidenceDraft[] = []
  for (const line of lines) {
    drafts.push({
      dedupeKey: `${pack.id}::exposure::${sceneKey}::${line.id}`,
      packId: pack.id,
      packVersion: pack.version,
      activityId: `scene.${sceneKey}`,
      activityInstanceId: `${sceneKey}:${line.id}`,
      activityRevision: 1,
      knowledgePointIds: [...line.knowledgePointIds],
      ability: 'reading',
      evidenceKind: 'exposure',
      helpUsed: [],
      outcome: 'exposure',
      timestamp,
      detail: line.id,
    })
  }
  return drafts
}
