import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  jpSakuraVillagePackRaw,
  resolveQuestChangeActivity,
  resolveQuestEpilogueActivity,
  validateSituationalPack,
  validateTopicManifest,
  validateAnyPack,
  isSituationalPack,
} from '../packages/content'
import { getSaveStorageKey } from '../src/modules/codequest-core/pack'
import { gradeChoiceActivity } from '../src/modules/codequest-core/pedagogy'
import {
  applyEvidenceToProfile,
  applyExposureToProfile,
  applyHelpUsageToProfile,
  createInitialLearningProfile,
  summarizeLearningProfileForPack,
} from '../src/modules/codequest-core/learning-profile'
import {
  applyAcceptErrand,
  applyGradedActivityResult,
  applyNoticeRead,
  applyShopPurchase,
  applyShopRefund,
  buildSituationalObjectives,
  buildSituationalStatusBadges,
  createInitialGameState,
  deserializeGameState,
  evaluateDelivery,
  isSituationalNpcActive,
  issueActivityInstance,
  serializeGameState,
} from '../src/modules/codequest-core/situational-rules'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function cloneJson<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T
}

test('jp-sakura-village pack and manifest satisfy Japanese RPG schema contracts', () => {
  const pack = validateAnyPack(jpSakuraVillagePackRaw)
  assert.ok(isSituationalPack(pack), 'jp-sakura-village must be a situational/japanese-rpg pack')
  assert.equal(pack.id, 'jp-sakura-village')
  assert.equal(pack.packKind, 'japanese-rpg')
  assert.equal(pack.quest.budgetYen, 500)
  assert.equal(pack.quest.targetItemId, 'item.ringo')
  assert.equal(pack.quest.targetQuantity, 3)
  assert.equal(pack.quest.expectedChangeYen, 200)

  const manifestRaw = JSON.parse(
    fs.readFileSync(
      path.join(root, 'packages/content/packs/jp-sakura-village/manifest.json'),
      'utf8'
    )
  )
  const manifest = validateTopicManifest(manifestRaw)
  const eventIds = new Set(manifest.events.map((e) => e.id))
  for (const npc of pack.npcs) {
    assert.ok(eventIds.has(npc.id), `manifest missing npc ${npc.id}`)
  }
})

test('situational schema rejects broken references, duplicate IDs, and bad change math', () => {
  // 1. Mismatched expectedChangeYen
  const badMath = cloneJson(jpSakuraVillagePackRaw) as any
  badMath.quest.expectedChangeYen = 150
  assert.throws(() => validateSituationalPack(badMath), /expectedChangeYen/)

  // 2. Dangling knowledgePointId
  const badKp = cloneJson(jpSakuraVillagePackRaw) as any
  badKp.scenes.noticeBoard.lines[0].knowledgePointIds.push('jp.n5.nonexistent')
  assert.throws(() => validateSituationalPack(badKp), /unknown knowledgePointId/)

  // 3. Duplicate knowledgePoint id
  const dupKp = cloneJson(jpSakuraVillagePackRaw) as any
  dupKp.knowledgePoints.push({ ...dupKp.knowledgePoints[0] })
  assert.throws(() => validateSituationalPack(dupKp), /Duplicate knowledgePoint id/)

  // 4. Unknown targetItemId
  const badItem = cloneJson(jpSakuraVillagePackRaw) as any
  badItem.quest.targetItemId = 'item.missing'
  assert.throws(() => validateSituationalPack(badItem), /targetItemId/)

  // 5. Missing required NPC role
  const badRole = cloneJson(jpSakuraVillagePackRaw) as any
  badRole.npcs = badRole.npcs.filter((n: any) => n.role !== 'shopkeeper')
  assert.throws(() => validateSituationalPack(badRole), /missing required role/)
})

test('happy path: notice → Hanako → shop (3 apples) → delivery + 200円 change → Kenji → complete', () => {
  const pack = validateSituationalPack(jpSakuraVillagePackRaw)
  let state = createInitialGameState(pack)
  let profile = createInitialLearningProfile('2026-12-10T08:00:00.000Z')
  assert.equal(state.errand.stage, 'arrived')
  assert.ok(isSituationalNpcActive(pack, state, 'obj-sakura-notice'))

  // Step 1: Read notice + toggle progressive help
  state = applyNoticeRead(pack, state)
  profile = applyExposureToProfile(profile, pack, 'scene.notice', pack.scenes.noticeBoard.lines)
  profile = applyHelpUsageToProfile(profile, pack.id, 'scene.notice', 'kana')
  profile = applyHelpUsageToProfile(profile, pack.id, 'scene.notice', 'vocab')
  assert.equal(state.errand.stage, 'notice_read')
  assert.ok(isSituationalNpcActive(pack, state, 'npc-sakura-hanako'))

  // Step 2: Accept errand (idempotent budget grant)
  state = applyAcceptErrand(pack, state)
  assert.equal(state.errand.stage, 'errand_accepted')
  assert.equal(state.errand.walletYen, 500)
  const again = applyAcceptErrand(pack, state)
  assert.equal(again.errand.walletYen, 500, 're-accepting must not double-grant yen')

  // Step 3: Buy 3 apples (300円)
  const buyRes = applyShopPurchase(pack, state, 'item.ringo', 3)
  assert.equal(buyRes.ok, true)
  assert.equal(buyRes.totalYen, 300)
  state = buyRes.state
  assert.equal(state.errand.walletYen, 200)
  assert.deepEqual(state.errand.bagItem, { itemId: 'item.ringo', quantity: 3 })

  // Step 4: Deliver to Hanako + change check (with recoverable wrong answer first)
  const deliv = evaluateDelivery(pack, state)
  assert.equal(deliv.outcome, 'ready_for_change')
  state = deliv.state

  const changeAct = resolveQuestChangeActivity(pack)
  const changeIssued = issueActivityInstance(state, {
    questId: pack.quest.id,
    activityId: changeAct.id,
    npcId: 'npc-sakura-hanako',
  })
  state = changeIssued.state

  const wrongGrade = gradeChoiceActivity(pack, changeAct, {
    questId: pack.quest.id,
    activityInstanceId: changeIssued.activityInstanceId,
    choiceId: 'change-100',
  })
  assert.equal(wrongGrade.ok, false)
  for (const d of wrongGrade.evidenceDrafts) {
    profile = applyEvidenceToProfile(profile, d).profile
  }
  const wrongChange = applyGradedActivityResult(pack, state, wrongGrade)
  assert.equal(wrongChange.ok, false)
  assert.equal(wrongChange.state.errand.stage, 'item_bought')
  state = wrongChange.state

  const rightGrade = gradeChoiceActivity(pack, changeAct, {
    questId: pack.quest.id,
    activityInstanceId: changeIssued.activityInstanceId,
    choiceId: 'change-200',
  })
  assert.equal(rightGrade.ok, true)
  for (const d of rightGrade.evidenceDrafts) {
    profile = applyEvidenceToProfile(profile, d).profile
  }
  const rightChange = applyGradedActivityResult(pack, state, rightGrade)
  assert.equal(rightChange.ok, true)
  state = rightChange.state
  assert.equal(state.errand.stage, 'delivered')
  assert.equal(state.errand.walletYen, 0)
  assert.equal(state.errand.bagItem, null)
  assert.equal(state.errand.rewardItemId, 'item.sakura_mochi')

  // Idempotency: submitting change answer again with consumed instance is rejected
  const dupChange = applyGradedActivityResult(pack, state, rightGrade)
  assert.equal(dupChange.ok, false)
  assert.equal(dupChange.rejected, 'stale_or_duplicate_instance')

  // Step 5: Greet Kenji (world reaction + closing choice)
  assert.ok(isSituationalNpcActive(pack, state, 'npc-sakura-kenji'))
  const epiAct = resolveQuestEpilogueActivity(pack)
  const epiIssued = issueActivityInstance(state, {
    questId: pack.quest.id,
    activityId: epiAct.id,
    npcId: 'npc-sakura-kenji',
  })
  state = epiIssued.state

  const wrongEpiGrade = gradeChoiceActivity(pack, epiAct, {
    questId: pack.quest.id,
    activityInstanceId: epiIssued.activityInstanceId,
    choiceId: 'epi-price',
  })
  assert.equal(wrongEpiGrade.ok, false)
  for (const d of wrongEpiGrade.evidenceDrafts) {
    profile = applyEvidenceToProfile(profile, d).profile
  }
  state = applyGradedActivityResult(pack, state, wrongEpiGrade).state

  const rightEpiGrade = gradeChoiceActivity(pack, epiAct, {
    questId: pack.quest.id,
    activityInstanceId: epiIssued.activityInstanceId,
    choiceId: 'epi-thanks',
  })
  assert.equal(rightEpiGrade.ok, true)
  for (const d of rightEpiGrade.evidenceDrafts) {
    profile = applyEvidenceToProfile(profile, d).profile
  }
  const rightEpi = applyGradedActivityResult(pack, state, rightEpiGrade)
  assert.equal(rightEpi.ok, true)
  state = rightEpi.state
  assert.equal(state.errand.stage, 'completed')
  assert.equal(state.errand.completed, true)

  const objectives = buildSituationalObjectives(pack, state)
  assert.ok(objectives.every((o) => o.done), 'all 5 quest objectives must be done')

  const badges = buildSituationalStatusBadges(pack, state)
  assert.ok(badges.some((b) => b.value.includes('さくらもち')), 'reward item badge visible')

  const summary = summarizeLearningProfileForPack(pack, profile)
  assert.equal(summary.helpToggleCount, 2)
  assert.equal(summary.incorrectCount, 2)
  assert.ok(summary.knowledgePointsSeenCount >= 6)
})

test('recoverable misunderstandings: wrong item and wrong quantity allow full 500円 refund and retry', () => {
  const pack = validateSituationalPack(jpSakuraVillagePackRaw)
  let state = applyAcceptErrand(pack, applyNoticeRead(pack, createInitialGameState(pack)))

  // Misunderstanding 1: buys 3 mikan (240円) instead of 3 apples
  const buyWrongItem = applyShopPurchase(pack, state, 'item.mikan', 3)
  assert.equal(buyWrongItem.ok, true)
  assert.equal(buyWrongItem.state.errand.walletYen, 260)
  const checkItem = evaluateDelivery(pack, buyWrongItem.state)
  assert.equal(checkItem.outcome, 'wrong_item')
  assert.equal(checkItem.state.errand.exchangeUnlocked, true)
  assert.ok(isSituationalNpcActive(pack, checkItem.state, 'npc-sakura-shopkeeper'))

  // Refund restores full 500円
  const refund1 = applyShopRefund(pack, checkItem.state)
  assert.equal(refund1.ok, true)
  assert.equal(refund1.state.errand.walletYen, 500)
  assert.equal(refund1.state.errand.bagItem, null)
  assert.equal(refund1.state.errand.stage, 'errand_accepted')

  // Misunderstanding 2: buys 2 apples (200円) instead of 3 apples
  const buyWrongQty = applyShopPurchase(pack, refund1.state, 'item.ringo', 2)
  assert.equal(buyWrongQty.ok, true)
  const checkQty = evaluateDelivery(pack, buyWrongQty.state)
  assert.equal(checkQty.outcome, 'wrong_quantity')
  assert.equal(checkQty.state.errand.exchangeUnlocked, true)

  // Refund again and buy correct 3 apples
  const refund2 = applyShopRefund(pack, checkQty.state)
  assert.equal(refund2.ok, true)
  const buyCorrect = applyShopPurchase(pack, refund2.state, 'item.ringo', 3)
  assert.equal(buyCorrect.ok, true)
  const checkOk = evaluateDelivery(pack, buyCorrect.state)
  assert.equal(checkOk.outcome, 'ready_for_change')
})

test('rule authority & save isolation contracts (E1, E7, Phase 2)', () => {
  const pack = validateSituationalPack(jpSakuraVillagePackRaw)
  const initial = createInitialGameState(pack)

  // Cannot buy before errand accepted or with invalid item/quantity
  assert.equal(applyShopPurchase(pack, initial, 'item.ringo', 3).ok, false)
  const accepted = applyAcceptErrand(pack, initial)
  assert.equal(applyShopPurchase(pack, accepted, 'item.sakura_mochi', 1).ok, false)
  assert.equal(applyShopPurchase(pack, accepted, 'item.ringo', 99).ok, false)

  // Phase 2 save key is isolated per pack (not prototype prefix, not go-basics)
  const sakuraKey = getSaveStorageKey('jp-sakura-village')
  assert.equal(sakuraKey, 'codequest-save-jp-sakura-village')
  assert.notEqual(sakuraKey, getSaveStorageKey('go-basics'))
  assert.notEqual(sakuraKey, getSaveStorageKey('agentic-vs-genai'))

  // Serialization round-trip preserves pure GameProgressState
  const bought = applyShopPurchase(pack, accepted, 'item.ringo', 3).state
  const serialized = serializeGameState(bought)
  const restored = deserializeGameState(pack, serialized)
  assert.deepEqual(restored, bought)

  // Engine & GUI files must not hardcode Japanese lesson lines (E1, E4)
  for (const rel of [
    'src/modules/codequest-core/pedagogy.ts',
    'src/modules/codequest-core/learning-profile.ts',
    'src/modules/codequest-core/situational-rules.ts',
    'src/modules/codequest-core/situational.ts',
    'src/gui/QuestInteractionPanel.vue',
  ]) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8')
    assert.doesNotMatch(src, /りんご|みかん|おにぎり|おつり/, `${rel} hardcoded Japanese lesson text`)
  }
})
