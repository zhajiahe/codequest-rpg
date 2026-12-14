import type { LanguageOrder, LearningEvidence, SituationalPack } from '../../../packages/content'
import type { ActivityGradingResult, HelpLevel, LearningEvidenceDraft } from './pedagogy'

export type AudioStatus = 'pending' | 'played' | 'fallback'

export function normalizeOrder(raw: string, policy: LanguageOrder['normalization']): string {
  let value = raw.normalize('NFC')
  // Deliberately not whole-string NFKC: e.g. ② must not become 2.
  if (policy.kanaWidth) value = value.replace(/[ｦ-ﾟ]+/gu, (kana) => kana.normalize('NFKC'))
  if (policy.digitWidth) value = value.replace(/[０-９]/gu, (n) => n.normalize('NFKC'))
  if (policy.ignoreSpaces) value = value.replace(/[ 　]/gu, '')
  if (policy.finalPunctuation.includes(value.slice(-1))) value = value.slice(0, -1)
  return value
}

function matchesSlots(value: string, slots: string[][]): boolean {
  let offsets = new Set([0])
  for (const alternatives of slots) {
    const next = new Set<number>()
    for (const offset of offsets) {
      for (const literal of alternatives) {
        if (value.startsWith(literal, offset)) next.add(offset + literal.length)
      }
    }
    offsets = next
  }
  return offsets.has(value.length)
}

function history(pack: SituationalPack, act: LanguageOrder, log: LearningEvidence[]) {
  return log.filter((e) => e.packId === pack.id && e.activityId === act.id &&
    e.activityRevision === act.revision && e.outcome !== 'exposure' &&
    e.evidenceKind !== 'spaced_recall' && e.evidenceKind !== 'transfer')
}

export function orderSupport(pack: SituationalPack, act: LanguageOrder, log: LearningEvidence[]) {
  const attempts = history(pack, act, log)
  const listening = attempts.filter((e) => e.ability === 'listening').slice(-2)
  const expression = attempts.filter((e) => e.ability === 'expression').slice(-2)
  const last = expression.at(-1)
  if (last?.outcome === 'incorrect') {
    // A polite paraphrase can miss the requested form without missing the order.
    // Reuse the authored slots; never infer correctness from the ending alone.
    const target = act.slots.at(-1)
    if (target?.includes('ください') && last.normalizedInput &&
        matchesSlots(last.normalizedInput, [...act.slots.slice(0, -1), ['お願いします', 'おねがいします']])) {
      return '物品和数量都对。「お願いします」也很自然。这次练习改写，保留前半句，把结尾换成「ください」。'
    }
    return act.support.expression
  }
  // A learner who succeeded through reading still has unknown listening ability.
  if (expression.at(-1)?.audioStatus === 'fallback' ||
      (listening.length && listening.at(-1)?.evidenceKind !== 'independent_correct')) {
    return act.support.listening
  }
  const strong = (events: LearningEvidence[]) =>
    events.length === 2 && events.every((e) => e.evidenceKind === 'independent_correct')
  return strong(expression) && strong(listening) ? act.support.challenge : act.support.initial
}

export function gradeOrder(
  pack: SituationalPack,
  act: LanguageOrder,
  log: LearningEvidence[],
  attempt: {
    activityInstanceId: string
    value: unknown
    audioStatus: AudioStatus
    helpUsed: HelpLevel[]
    retry: boolean
  },
  now = new Date()
): ActivityGradingResult {
  const { activityInstanceId, value, audioStatus, helpUsed, retry } = attempt
  const result = { activityId: act.id, activityInstanceId }
  const normalizedInput = typeof value === 'string' && value.length <= 128
    ? normalizeOrder(value, act.normalization) : ''
  if (!activityInstanceId || !normalizedInput || typeof value !== 'string' ||
      (audioStatus !== 'played' && audioStatus !== 'fallback')) {
    return { ...result, invalid: true, ok: false, evidenceDrafts: [] }
  }
  const ok = matchesSlots(normalizedInput, act.slots)
  const assisted = helpUsed.length > 0 || retry || audioStatus === 'fallback'
  const points = (category: string) => act.knowledgePointIds.filter((id) =>
    pack.knowledgePoints.some((kp) => kp.id === id && kp.category === category))
  const base: LearningEvidenceDraft = {
    ...result, dedupeKey: activityInstanceId + '::expression',
    packId: pack.id, packVersion: pack.version, activityRevision: act.revision,
    knowledgePointIds: points('expression'), ability: 'expression',
    evidenceKind: !ok ? 'incorrect' : assisted ? 'assisted_correct' : 'independent_correct',
    outcome: ok ? 'correct' : 'incorrect', timestamp: now.toISOString(), helpUsed,
    audioStatus, rawInput: value, normalizedInput, detail: retry ? 'retry' : 'order',
  }
  const evidenceDrafts = [base]
  // A malformed written response alone cannot establish a listening failure.
  const channel = audioStatus === 'played' ? 'listening' : 'reading'
  const { rawInput: _raw, normalizedInput: _normalized, ...shared } = base
  evidenceDrafts.push({
    ...shared, dedupeKey: activityInstanceId + '::' + channel, ability: channel,
    knowledgePointIds: points('vocab'),
    ...(!ok ? { outcome: 'exposure' as const, evidenceKind: 'exposure' as const } : {}),
  })
  if (ok) {
    evidenceDrafts.push({ ...shared, dedupeKey: activityInstanceId + '::grammar',
      ability: 'grammar', knowledgePointIds: points('grammar') })
  }
  if (ok && !assisted) {
    const previous = history(pack, act, log).filter((e) => e.ability === 'expression').at(-1)
    // Use latest attempt, not an arbitrarily old success behind recent practice.
    if (previous?.evidenceKind === 'independent_correct' &&
        previous.activityInstanceId !== activityInstanceId &&
        now.getTime() - Date.parse(previous.timestamp) >= 86_400_000) {
      evidenceDrafts.push({ ...shared, dedupeKey: activityInstanceId + '::retention',
        evidenceKind: 'spaced_recall', detail: previous.evidenceId })
    }
    // Previously selected the item in a shop; now independently produced it in a note.
    // A fresh attempt ID is not a new context. Keep old evidence intact, but
    // exclude points already transferred to this version of the target task.
    const vocab = points('vocab').filter(id => !log.some(e =>
      e.packId === pack.id && e.activityId === act.id && e.activityRevision === act.revision &&
      e.evidenceKind === 'transfer' && e.ability === 'vocab' && e.knowledgePointIds.includes(id)))
    const prior = log.find((e) => e.packId === pack.id && e.evidenceKind === 'independent_correct' &&
      vocab.some((id) => e.knowledgePointIds.includes(id)) &&
      e.ability === 'vocab' && pack.activities.some((a) => a.kind === 'shop-transaction' &&
        a.id === e.activityId && a.revision === e.activityRevision && a.status === 'active'))
    const sharedVocab = vocab.filter((id) => prior?.knowledgePointIds.includes(id))
    if (prior && sharedVocab.length) {
      evidenceDrafts.push({ ...shared, dedupeKey: activityInstanceId + '::transfer',
        evidenceKind: 'transfer', ability: 'vocab', knowledgePointIds: sharedVocab, detail: prior.evidenceId })
    }
  }
  return { ...result, ok, evidenceDrafts,
    feedbackLine: ok ? null : act.wrongFeedback, feedbackLines: ok ? act.correctFeedback : [] }
}
