import assert from 'node:assert/strict'
import test from 'node:test'
import { jpSakuraVillagePackRaw, validateSituationalPack, type LearningEvidence } from '../packages/content'
import { gradeChoiceActivity } from '../src/modules/codequest-core/pedagogy'
import {
  applyEvidenceToProfile, createInitialLearningProfile, LearningProfileStore,
} from '../src/modules/codequest-core/learning-profile'
import { reviewKind, reviewSchedule } from '../src/modules/codequest-core/review-schedule'

const pack = validateSituationalPack(jpSakuraVillagePackRaw)
const at = (days: number, ms = 0) => new Date(days * 86_400_000 + ms).toISOString()
const tea = 'act.sakura.tea-delivery'
const directions = 'act.sakura.direction-review'
function answer(day: number, id = tea, retry = false) {
  const act = pack.activities.find(a => a.id === id)
  assert.ok(act?.kind === 'contextual-choice')
  const draft = gradeChoiceActivity(pack, act, {
    choiceId: act.correctChoiceId, activityInstanceId: 'session-' + day, retry, timestamp: at(day),
  }).evidenceDrafts[0]
  return applyEvidenceToProfile(createInitialLearningProfile(), draft).profile.evidenceLog[0]
}
function point(rows: LearningEvidence[], day: number) {
  return reviewSchedule(pack, rows, at(day)).find(p => p.knowledgePointId === 'jp.n5.vocab.directions')!
}

test('N5: delayed retrieval, same-day replay, interval ceiling and assisted reset', () => {
  const rows = [answer(0)]
  assert.equal(reviewSchedule(pack, rows, at(1, -1))[0].due, false)
  assert.equal(reviewKind(point(rows, 1), tea), 'spaced_recall')
  for (const [day, next] of [[1, 4], [4, 11], [11, 25], [25, 55], [55, 85]]) {
    const item = answer(day)
    rows.push(item, { ...item, dedupeKey: item.dedupeKey + ':retention', evidenceKind: 'spaced_recall' })
    assert.equal(point(rows, day).dueAt, at(next))
    assert.equal(reviewKind(point(rows, day), tea), 'independent_correct')
  }
  assert.equal(point(rows, 55).spaced, 5)
  assert.equal(point(rows, 55).independent, 1)
  rows.push(answer(56, tea, true))
  assert.equal(point(rows, 56).dueAt, at(57))
  assert.equal(point(rows, 57).weak, true)
  assert.equal(reviewKind(point(rows, 57), tea), 'independent_correct')
})

test('N5: new context transfers once, never stacked with recall; survives save/load', () => {
  const first = answer(0)
  const kind = reviewKind(point([first], 1), directions)
  assert.equal(kind, 'transfer')
  const second = { ...answer(1, directions), evidenceKind: kind }
  const rows = [second, first, first]
  const expected = point(rows, 1)
  assert.equal(expected.transfer, 1)
  assert.equal(expected.independent, 1)
  assert.equal(expected.spaced, 0)
  assert.equal(reviewKind(expected, directions), 'independent_correct')
  const store = new LearningProfileStore()
  const records = new Map<string, string>()
  const storage = {
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, value: string) => { records.set(key, value) },
  }
  assert.ok(store.save(storage, { ...createInitialLearningProfile(), evidenceLog: [first, second] }).ok)
  const restored = store.load(storage)
  assert.ok(restored.ok)
  assert.deepEqual(point(restored.profile.evidenceLog, 1), expected)
  assert.equal(reviewKind(point(restored.profile.evidenceLog, 2), directions), 'spaced_recall')
  assert.deepEqual(reviewSchedule(pack, createInitialLearningProfile().evidenceLog, at(2)), [])
})

test('foreign, stale, unsupported and future evidence cannot seed a schedule; exposure cannot clear errors', () => {
  const row = answer(0)
  assert.deepEqual(reviewSchedule(pack, [
    { ...row, activityRevision: row.activityRevision + 1 }, { ...row, activityId: 'unknown.activity' },
    { ...row, packId: 'other.pack' }, { ...row, ability: 'listening' }, answer(2),
  ], at(1)), [])
  const result = point([
    { ...row, evidenceKind: 'incorrect', outcome: 'incorrect' },
    { ...answer(1), evidenceKind: 'exposure', outcome: 'exposure' },
  ], 1)
  assert.ok(result.weak && result.due && !result.previousSuccess)
})
