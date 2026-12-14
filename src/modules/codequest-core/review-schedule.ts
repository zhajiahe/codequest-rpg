import type { AbilityDimension, LearningEvidence, SituationalPack } from '../../../packages/content'

// Auditable heuristic, not a retention estimate. We lack the longitudinal
// recall data needed to calibrate or compare a fitted model such as FSRS.
const DAY = 86_400_000
const DAYS = [1, 3, 7, 14, 30]

export interface ReviewPoint {
  knowledgePointId: string
  ability: AbilityDimension
  due: boolean
  dueAt: string
  weak: boolean
  previousSuccess: boolean
  successfulActivityIds: string[]
  independent: number
  assisted: number
  incorrect: number
  spaced: number
  transfer: number
}

// Call only for an already graded, independent success in a distinct authored
// context. A first transfer takes precedence over recall; never award both.
export function reviewKind(point: ReviewPoint | undefined, activityId: string): 'independent_correct' | 'spaced_recall' | 'transfer' {
  if (!point?.previousSuccess || point.weak) return 'independent_correct'
  if (!point.successfulActivityIds.includes(activityId)) return 'transfer'
  return point.due ? 'spaced_recall' : 'independent_correct'
}

function replay(rows: LearningEvidence[], knowledgePointId: string, now: number): ReviewPoint {
  const point: ReviewPoint = {
    knowledgePointId, ability: rows[0].ability, due: false, dueAt: '',
    weak: false, previousSuccess: false, successfulActivityIds: [],
    independent: 0, assisted: 0, incorrect: 0, spaced: 0, transfer: 0,
  }
  let step = 0
  let dueAt = Infinity
  const instances = new Map<string, LearningEvidence>()
  for (const row of rows) {
    // Older order grading emits independent + retention for one response.
    const key = JSON.stringify([row.activityId, row.activityInstanceId])
    const prior = instances.get(key)
    if (!prior || (prior.evidenceKind === 'independent_correct' &&
      (row.evidenceKind === 'spaced_recall' || row.evidenceKind === 'transfer'))) {
      instances.set(key, row)
    }
  }
  for (const row of instances.values()) {
    const at = Date.parse(row.timestamp)
    point.due = at >= dueAt
    if (row.outcome === 'incorrect' || row.helpUsed.length || row.evidenceKind === 'assisted_correct') {
      if (row.outcome === 'incorrect') point.incorrect++
      else point.assisted++
      point.weak = true
      step = 0
    } else {
      const eligible = reviewKind(point, row.activityId)
      if (row.evidenceKind === 'transfer' && eligible === 'transfer') {
        point.transfer++
      } else if (row.evidenceKind === 'spaced_recall' && eligible === 'spaced_recall') {
        point.spaced++
        step = Math.min(step + 1, DAYS.length - 1)
      } else {
        point.independent++
      }
      if (!point.successfulActivityIds.includes(row.activityId)) {
        point.successfulActivityIds.push(row.activityId)
      }
      point.previousSuccess = true
      point.weak = false
    }
    // Recent practice contaminates recall even if it did not advance the step.
    dueAt = at + DAYS[step] * DAY
  }
  point.due = now >= dueAt
  point.dueAt = new Date(dueAt).toISOString()
  return point
}

/** Exposure alone neither schedules a drill nor clears a weakness. */
export function reviewSchedule(pack: SituationalPack, history: readonly LearningEvidence[], now: string) {
  const clock = Date.parse(now)
  if (!Number.isFinite(clock)) throw new RangeError('Invalid review clock')
  const groups = new Map<string, Map<AbilityDimension, LearningEvidence[]>>()
  const seen = new Set<string>()
  for (const row of history) {
    if (row.packId !== pack.id || row.outcome === 'exposure' || row.evidenceKind === 'exposure' ||
        !(Date.parse(row.timestamp) <= clock) || seen.has(row.dedupeKey)) continue
    const activity = pack.activities.find(a => a.id === row.activityId)
    if (!activity || activity.status !== 'active' || activity.revision !== row.activityRevision ||
        (activity.kind !== 'language-order' && activity.ability !== row.ability)) continue
    seen.add(row.dedupeKey)
    for (const id of row.knowledgePointIds) {
      if (!activity.knowledgePointIds.includes(id) ||
          !pack.knowledgePoints.some(k => k.id === id && k.status === 'active')) continue
      const abilities = groups.get(id) ?? new Map<AbilityDimension, LearningEvidence[]>()
      const rows = abilities.get(row.ability) ?? []
      rows.push(row)
      abilities.set(row.ability, rows)
      groups.set(id, abilities)
    }
  }
  const points: ReviewPoint[] = []
  for (const [id, abilities] of groups) {
    for (const rows of abilities.values()) {
      rows.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
      points.push(replay(rows, id, clock))
    }
  }
  return points.sort((a, b) => Number(b.due) - Number(a.due) ||
    Number(b.weak) - Number(a.weak) || Date.parse(a.dueAt) - Date.parse(b.dueAt))
}
