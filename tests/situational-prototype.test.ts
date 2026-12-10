import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  jpSakuraVillagePackRaw,
  validateSituationalPack,
  validateTopicManifest,
  validateAnyPack,
  isSituationalPack,
} from '../packages/content'
import { getSaveStorageKey } from '../src/modules/codequest-core/pack'
import {
  applyAcceptErrand,
  applyChangeAnswer,
  applyEpilogueAnswer,
  applyNoticeRead,
  applyShopPurchase,
  applyShopRefund,
  buildSituationalObjectives,
  buildSituationalStatusBadges,
  createInitialSituationalState,
  deserializeSituationalState,
  evaluateDelivery,
  isSituationalNpcActive,
  recordHelpToggle,
  serializeSituationalState,
  summarizePrototypeLearning,
} from '../src/modules/codequest-core/situational-rules'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function cloneJson<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T
}

test('jp-sakura-village pack and manifest satisfy situational schema contracts', () => {
  const pack = validateAnyPack(jpSakuraVillagePackRaw)
  assert.ok(isSituationalPack(pack), 'jp-sakura-village must be a situational-prototype pack')
  assert.equal(pack.id, 'jp-sakura-village')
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
  let state = createInitialSituationalState(pack)
  assert.equal(state.game.stage, 'arrived')
  assert.ok(isSituationalNpcActive(pack, state, 'obj-sakura-notice'))

  // Step 1: Read notice + toggle progressive help
  state = applyNoticeRead(pack, state)
  state = recordHelpToggle(state, 'scene.notice', 'kana')
  state = recordHelpToggle(state, 'scene.notice', 'vocab')
  assert.equal(state.game.stage, 'notice_read')
  assert.ok(isSituationalNpcActive(pack, state, 'npc-sakura-hanako'))

  // Step 2: Accept errand (idempotent budget grant)
  state = applyAcceptErrand(pack, state)
  assert.equal(state.game.stage, 'errand_accepted')
  assert.equal(state.game.walletYen, 500)
  const again = applyAcceptErrand(pack, state)
  assert.equal(again.game.walletYen, 500, 're-accepting must not double-grant yen')

  // Step 3: Buy 3 apples (300円)
  const buyRes = applyShopPurchase(pack, state, 'item.ringo', 3)
  assert.equal(buyRes.ok, true)
  assert.equal(buyRes.totalYen, 300)
  state = buyRes.state
  assert.equal(state.game.walletYen, 200)
  assert.deepEqual(state.game.bagItem, { itemId: 'item.ringo', quantity: 3 })

  // Step 4: Deliver to Hanako + change check (with recoverable wrong answer first)
  const deliv = evaluateDelivery(pack, state)
  assert.equal(deliv.outcome, 'ready_for_change')
  state = deliv.state

  const wrongChange = applyChangeAnswer(pack, state, 'change-100')
  assert.equal(wrongChange.ok, false)
  assert.equal(wrongChange.state.game.stage, 'item_bought')
  state = wrongChange.state

  const rightChange = applyChangeAnswer(pack, state, 'change-200')
  assert.equal(rightChange.ok, true)
  state = rightChange.state
  assert.equal(state.game.stage, 'delivered')
  assert.equal(state.game.walletYen, 0)
  assert.equal(state.game.bagItem, null)
  assert.equal(state.game.rewardItemId, 'item.sakura_mochi')

  // Idempotency: submitting change answer again is rejected
  const dupChange = applyChangeAnswer(pack, state, 'change-200')
  assert.equal(dupChange.ok, false)
  assert.equal(dupChange.invalid, true)

  // Step 5: Greet Kenji (world reaction + closing choice)
  assert.ok(isSituationalNpcActive(pack, state, 'npc-sakura-kenji'))
  const wrongEpi = applyEpilogueAnswer(pack, state, 'epi-price')
  assert.equal(wrongEpi.ok, false)
  state = wrongEpi.state

  const rightEpi = applyEpilogueAnswer(pack, state, 'epi-thanks')
  assert.equal(rightEpi.ok, true)
  state = rightEpi.state
  assert.equal(state.game.stage, 'completed')
  assert.equal(state.game.completed, true)

  const objectives = buildSituationalObjectives(pack, state)
  assert.ok(objectives.every((o) => o.done), 'all 5 quest objectives must be done')

  const badges = buildSituationalStatusBadges(pack, state)
  assert.ok(badges.some((b) => b.value.includes('さくらもち')), 'reward item badge visible')

  const summary = summarizePrototypeLearning(pack, state)
  assert.equal(summary.helpToggleCount, 2)
  assert.equal(summary.misunderstandingsCount, 2)
  assert.ok(summary.knowledgePointsSeenCount >= 8)
})

test('recoverable misunderstandings: wrong item and wrong quantity allow full 500円 refund and retry', () => {
  const pack = validateSituationalPack(jpSakuraVillagePackRaw)
  let state = applyAcceptErrand(pack, applyNoticeRead(pack, createInitialSituationalState(pack)))

  // Misunderstanding 1: buys 3 mikan (240円) instead of 3 apples
  const buyWrongItem = applyShopPurchase(pack, state, 'item.mikan', 3)
  assert.equal(buyWrongItem.ok, true)
  assert.equal(buyWrongItem.state.game.walletYen, 260)
  const checkItem = evaluateDelivery(pack, buyWrongItem.state)
  assert.equal(checkItem.outcome, 'wrong_item')
  assert.equal(checkItem.state.game.exchangeUnlocked, true)
  assert.ok(isSituationalNpcActive(pack, checkItem.state, 'npc-sakura-shopkeeper'))

  // Refund restores full 500円
  const refund1 = applyShopRefund(pack, checkItem.state)
  assert.equal(refund1.ok, true)
  assert.equal(refund1.state.game.walletYen, 500)
  assert.equal(refund1.state.game.bagItem, null)
  assert.equal(refund1.state.game.stage, 'errand_accepted')

  // Misunderstanding 2: buys 2 apples (200円) instead of 3 apples
  const buyWrongQty = applyShopPurchase(pack, refund1.state, 'item.ringo', 2)
  assert.equal(buyWrongQty.ok, true)
  const checkQty = evaluateDelivery(pack, buyWrongQty.state)
  assert.equal(checkQty.outcome, 'wrong_quantity')
  assert.equal(checkQty.state.game.exchangeUnlocked, true)

  // Refund again and buy correct 3 apples
  const refund2 = applyShopRefund(pack, checkQty.state)
  assert.equal(refund2.ok, true)
  assert.equal(refund2.state.learning.refundCount, 2)
  const buyCorrect = applyShopPurchase(pack, refund2.state, 'item.ringo', 3)
  assert.equal(buyCorrect.ok, true)
  const checkOk = evaluateDelivery(pack, buyCorrect.state)
  assert.equal(checkOk.outcome, 'ready_for_change')
})

test('rule authority & prototype save isolation contracts (E1, E7, Phase 1)', () => {
  const pack = validateSituationalPack(jpSakuraVillagePackRaw)
  const initial = createInitialSituationalState(pack)

  // Cannot buy before errand accepted or with invalid item/quantity
  assert.equal(applyShopPurchase(pack, initial, 'item.ringo', 3).ok, false)
  const accepted = applyAcceptErrand(pack, initial)
  assert.equal(applyShopPurchase(pack, accepted, 'item.sakura_mochi', 1).ok, false)
  assert.equal(applyShopPurchase(pack, accepted, 'item.ringo', 99).ok, false)

  // Prototype save key is isolated from standard topic packs
  const sakuraKey = getSaveStorageKey('jp-sakura-village')
  assert.equal(sakuraKey, 'codequest-prototype-save-jp-sakura-village')
  assert.notEqual(sakuraKey, getSaveStorageKey('go-basics'))
  assert.notEqual(sakuraKey, getSaveStorageKey('agentic-vs-genai'))

  // Serialization round-trip preserves both game and learning boundaries
  const bought = applyShopPurchase(pack, accepted, 'item.ringo', 3).state
  const serialized = serializeSituationalState(bought)
  const restored = deserializeSituationalState(pack, serialized)
  assert.deepEqual(restored, bought)

  // Engine files must not hardcode Japanese lesson lines (E1, E4)
  for (const rel of [
    'src/modules/codequest-core/situational-rules.ts',
    'src/modules/codequest-core/situational.ts',
    'src/gui/QuestInteractionPanel.vue',
  ]) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8')
    assert.doesNotMatch(src, /りんご|みかん|おにぎり|おつり/, `${rel} hardcoded Japanese lesson text`)
  }
})
