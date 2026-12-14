import assert from 'node:assert/strict'
import test from 'node:test'
import { jpSakuraVillagePackRaw, validateSituationalPack } from '../packages/content'
import { gradeOrder, normalizeOrder, orderSupport } from '../src/modules/codequest-core/language-order'
import {
  LearningProfileStateSchema, applyEvidenceToProfile, createInitialLearningProfile,
  summarizeLearningProfileForPack,
} from '../src/modules/codequest-core/learning-profile'
import {
  applyGradedActivityResult, createInitialGameState, getAvailableQuestsForNpc, issueOrderInstance,
} from '../src/modules/codequest-core/situational-rules'
import { gradeShopActivity } from '../src/modules/codequest-core/pedagogy'

const pack = validateSituationalPack(jpSakuraVillagePackRaw)
const act = pack.activities.find(a => a.kind === 'language-order')!
const quest = pack.quests.find(q => q.activityIds.includes(act.id))!
const start = new Date('2026-12-01T06:00:00Z')
const attempt: Parameters<typeof gradeOrder>[3] = {
  activityInstanceId: 'one', value: 'りんごを二つください。',
  audioStatus: 'played', retry: false, helpUsed: [],
}
function run(
  options: Partial<typeof attempt> = {},
  profile = createInitialLearningProfile(),
  elapsed = 0
) {
  const result = gradeOrder(pack, act, profile.evidenceLog, { ...attempt, ...options },
    new Date(start.getTime() + elapsed))
  for (const draft of result.evidenceDrafts) profile = applyEvidenceToProfile(profile, draft).profile
  return { profile, result }
}

test('E9: only explicitly authorized normalization and literal variants, with exact raw round-trip', () => {
  for (const value of ['りんこ\u3099 を ふたつ 下さい','ﾘﾝｺﾞを２つください！','林檎を二つ下さい。','リンゴを2つください']) {
    const { profile, result } = run({ value })
    assert.ok(result.ok, value)
    const [entry] = LearningProfileStateSchema.parse(JSON.parse(JSON.stringify(profile))).evidenceLog
    assert.equal(entry.rawInput, value)
    assert.equal(entry.normalizedInput, normalizeOrder(value, act.normalization))
  }
  assert.equal(normalizeOrder('ﾘﾝｺﾞを２つください！', act.normalization), 'リンゴを2つください')
  assert.equal(normalizeOrder('ﾘﾝｺﾞを２つください！', {
    kanaWidth: false, digitWidth: false, ignoreSpaces: false, finalPunctuation: [],
  }), 'ﾘﾝｺﾞを２つください！')
  for (const value of ['りんごを三つください', 'りんこを二つください', 'りんごを②つください',
    'りんごは二つください', 'りんごを二つお願いします。', 'りんごを二つください。別の注文']) {
    assert.equal(run({ value }).result.ok, false, value)
  }
  for (const value of [null, {}, '　 ', '。', 'あ'.repeat(129)]) {
    assert.equal(run({ value }).profile.evidenceLog.length, 0)
  }
})

test('M2/M3: unknown, reading fallback, production error and strong profiles get distinct support', () => {
  assert.equal(orderSupport(pack, act, []), act.support.initial)
  assert.equal(run({ audioStatus: 'pending' }).profile.evidenceLog.length, 0)
  const read = run({ audioStatus: 'fallback' }).profile
  assert.ok(read.byAbility.reading)
  assert.equal(read.byAbility.listening, undefined)
  assert.equal(orderSupport(pack, act, read.evidenceLog), act.support.listening)
  const miss = run({ value: 'りんごを三つください' }).profile
  assert.equal(miss.byAbility.listening.incorrectCount, 0)
  assert.equal(orderSupport(pack, act, miss.evidenceLog), act.support.expression)
  const once = run().profile
  assert.equal(once.byAbility.grammar.independentCorrectCount, 1)
  assert.equal(summarizeLearningProfileForPack(pack, once).independentCorrectCount, 1)
  assert.ok(Object.values(once.knowledgePoints).every(k => k.masteryBand === 'practicing'))
  const twice = run({ activityInstanceId: 'two' }, once).profile
  assert.equal(orderSupport(pack, act, twice.evidenceLog), act.support.challenge)
  assert.equal(summarizeLearningProfileForPack(pack, twice).spacedRecallCount, 0)
})

test('P3: only elapsed, unassisted retrieval counts; transfer requires prior independent shop use', () => {
  const day = 86_400_000
  const once = run().profile
  const again = { activityInstanceId: 'two' }
  const spaced = run(again, once, day).profile
  assert.equal(spaced.byAbility.expression.spacedRecallCount, 1)
  assert.equal(orderSupport(pack, act, spaced.evidenceLog), act.support.challenge)
  assert.equal(run({ activityInstanceId: 'three' }, spaced, 2 * day)
    .profile.byAbility.expression.spacedRecallCount, 2)
  assert.equal(summarizeLearningProfileForPack(pack, spaced).independentCorrectCount, 2)
  assert.equal(run(again, once, day - 1).profile.byAbility.expression.spacedRecallCount, 0)
  for (const assist of [{ retry: true }, { helpUsed: ['grammar' as const] }, { audioStatus: 'fallback' as const }]) {
    const assisted = run({ ...again, ...assist }, once, day).profile
    assert.equal(assisted.byAbility.expression.assistedCorrectCount, 1)
    assert.equal(assisted.byAbility.expression.spacedRecallCount, 0)
    assert.equal(run(again, run(assist).profile, day).profile.byAbility.expression.spacedRecallCount, 0)
  }
  const shop = pack.activities.find(a => a.kind === 'shop-transaction')!
  for (const helpUsed of [[], ['translation']]) {
    const purchase = gradeShopActivity(pack, shop, {
      activityInstanceId: 'shop', itemId: pack.quest.targetItemId,
      quantity: pack.quest.targetQuantity, helpUsed, timestamp: start.toISOString(),
    }, pack.quest)
    const history = applyEvidenceToProfile(createInitialLearningProfile(), purchase.evidenceDrafts[0]).profile
    assert.equal(run({}, history).profile.byAbility.vocab.transferCount, helpUsed.length ? 0 : 1)
  }
})

test('E7: LAN-safe issuance, wrong retry, restored checkpoint, stale & duplicate submissions', () => {
  const state = createInitialGameState(pack)
  const npcId = quest.triggerNpcId!
  assert.equal(getAvailableQuestsForNpc(pack, state, npcId).some(q => q.id === quest.id), false)
  state.quests[pack.quest.id].status = 'completed'
  const issue = (s = state) => issueOrderInstance(s, { questId: quest.id, activityId: act.id, npcId },
    { getRandomValues: crypto.getRandomValues.bind(crypto) })
  const first = issue()
  const activityInstanceId = first.pendingActivity!.activityInstanceId
  assert.notEqual(issue().pendingActivity!.activityInstanceId, activityInstanceId)
  const wrong = run({ activityInstanceId, value: 'みかん' }).result
  const retry = issue(applyGradedActivityResult(pack, first, wrong).state)
  assert.ok(applyGradedActivityResult(pack, retry, wrong).rejected)
  assert.ok(applyGradedActivityResult(pack, retry, run({ activityInstanceId }).result).rejected)
  const answer = run({ activityInstanceId: retry.pendingActivity!.activityInstanceId, retry: true })
  const done = applyGradedActivityResult(pack, retry, answer.result)
  assert.ok(done.questCompleted)
  assert.deepEqual(done.state.errand, state.errand)
  assert.deepEqual(done.state.claimedRewardIds, state.claimedRewardIds)
  assert.ok(applyGradedActivityResult(pack, done.state, answer.result).rejected)
  for (const draft of answer.result.evidenceDrafts) {
    assert.equal(applyEvidenceToProfile(answer.profile, draft).added, false)
  }
})

test('M3: distinguish a natural request from the target form without accepting a different order', () => {
  for (const value of [act.audioText, 'リンゴ を ２つ おねがいします！']) {
    const { profile, result } = run({ value })
    assert.equal(result.ok, false)
    assert.equal(profile.byAbility.expression.incorrectCount, 1)
    assert.match(orderSupport(pack, act, profile.evidenceLog), /物品和数量都对。.*お願いします.*ください/)
    const fixed = run({ activityInstanceId: 'fixed', retry: true }, profile)
    assert.equal(fixed.profile.byAbility.expression.assistedCorrectCount, 1)
    assert.doesNotMatch(orderSupport(pack, act, fixed.profile.evidenceLog), /物品和数量都对/)
  }
  for (const value of ['りんごを三つお願いします', 'みかんを二つお願いします', 'お願いします']) {
    assert.equal(orderSupport(pack, act, run({ value }).profile.evidenceLog), act.support.expression)
  }
})

test('M2: shop → note transfer is earned once per target, even after restoring the profile', () => {
  const shop = pack.activities.find(a => a.kind === 'shop-transaction')!
  const purchase = gradeShopActivity(pack, shop, {
    activityInstanceId: 'purchase', itemId: pack.quest.targetItemId,
    quantity: pack.quest.targetQuantity, helpUsed: [], timestamp: start.toISOString(),
  }, pack.quest)
  const initial = applyEvidenceToProfile(createInitialLearningProfile(), purchase.evidenceDrafts[0]).profile
  const first = run({}, initial).profile
  const transfer = first.evidenceLog.find(e => e.evidenceKind === 'transfer')!
  assert.equal(first.byAbility.vocab.transferCount, 1)
  const replay = run({ activityInstanceId: 'replay' }, first, 1000)
  assert.ok(replay.result.ok)
  assert.equal(replay.profile.byAbility.vocab.transferCount, 1)
  assert.equal(replay.profile.byAbility.expression.independentCorrectCount, 2)
  const restored = LearningProfileStateSchema.parse(JSON.parse(JSON.stringify(replay.profile)))
  const later = run({ activityInstanceId: 'later' }, restored, 86_401_000)
  assert.equal(later.profile.byAbility.vocab.transferCount, 1)
  assert.equal(later.profile.byAbility.expression.spacedRecallCount, 1)
  assert.deepEqual(later.profile.evidenceLog.filter(e => e.evidenceKind === 'transfer'), [transfer])
  const extra = 'jp.n5.vocab.mikan'
  const extended = { ...act, knowledgePointIds: [...act.knowledgePointIds, extra] }
  const priorPurchase = initial.evidenceLog[0]
  const partial = gradeOrder(pack, extended, [
    { ...priorPurchase, knowledgePointIds: [...priorPurchase.knowledgePointIds, extra] }, transfer,
  ], { ...attempt, activityInstanceId: 'partial' })
  assert.deepEqual(partial.evidenceDrafts.find(d => d.evidenceKind === 'transfer')?.knowledgePointIds, [extra])
  for (const other of [
    { packId: 'another-pack' }, { activityId: 'another-note' }, { activityRevision: act.revision + 1 },
    { ability: 'reading' as const }, { knowledgePointIds: ['jp.n5.vocab.mikan'] },
  ]) {
    const log = [...initial.evidenceLog, { ...transfer, ...other }]
    const result = gradeOrder(pack, act, log, { ...attempt, activityInstanceId: 'new' })
    assert.ok(result.evidenceDrafts.some(d => d.evidenceKind === 'transfer'))
  }
})
