import assert from 'node:assert/strict'
import test from 'node:test'
import {
  jpSakuraVillagePackRaw, validateSituationalPack, resolveQuestChangeActivity, resolveQuestEpilogueActivity,
} from '../packages/content'
import {
  applyNoticeRead, applyAcceptErrand, applyShopPurchase, applyGradedActivityResult,
  createInitialGameState, getAvailableQuestsForNpc, issueActivityInstance, issueOrderInstance,
} from '../src/modules/codequest-core/situational-rules'
import { gradeOrder } from '../src/modules/codequest-core/language-order'
import { gradeChoiceActivity } from '../src/modules/codequest-core/pedagogy'

test('N5: real errand → order → redirect to tea house; retry, one reward and review survive', () => {
  const pack = validateSituationalPack(jpSakuraVillagePackRaw)
  const npcId = 'npc-sakura-kenji'
  const questId = 'quest.sakura.tea-delivery'
  let state = applyNoticeRead(pack, createInitialGameState(pack))
  state = applyAcceptErrand(pack, state)
  state = applyShopPurchase(pack, state, 'item.ringo', 3).state
  for (const [act, npc] of [
    [resolveQuestChangeActivity(pack), 'npc-sakura-hanako'],
    [resolveQuestEpilogueActivity(pack), npcId],
  ] as const) {
    const issued = issueActivityInstance(state, { questId: pack.quest.id, activityId: act.id, npcId: npc })
    state = applyGradedActivityResult(pack, issued.state, gradeChoiceActivity(pack, act, {
      questId: pack.quest.id, activityInstanceId: issued.activityInstanceId, choiceId: act.correctChoiceId,
    })).state
  }
  const available = () => getAvailableQuestsForNpc(pack, state, npcId).map(q => q.id)
  assert.ok(state.errand.completed && !available().includes(questId))
  const order = pack.activities.find(a => a.id === 'act.sakura.orchard-order')
  assert.ok(order?.kind === 'language-order')
  state = issueOrderInstance(state, { questId: 'quest.sakura.orchard-order', activityId: order.id, npcId })
  state = applyGradedActivityResult(pack, state, gradeOrder(pack, order, [], {
    activityInstanceId: state.pendingActivity!.activityInstanceId, value: 'りんごを二つください。',
    audioStatus: 'fallback', retry: false, helpUsed: [],
  })).state
  assert.ok(available().includes(questId))
  const act = pack.activities.find(a => a.id === 'act.sakura.tea-delivery')!
  const issued = issueActivityInstance(state, { questId, activityId: act.id, npcId })
  const grade = (choiceId: string) => gradeChoiceActivity(pack, act, {
    questId, activityInstanceId: issued.activityInstanceId, choiceId,
  })
  assert.equal(applyGradedActivityResult(pack, issued.state, grade('tea-east')).state, issued.state)
  const answer = grade('tea-west')
  const reopened = issueActivityInstance(issued.state, { questId, activityId: act.id, npcId })
  const stale = applyGradedActivityResult(pack, reopened.state, answer)
  assert.equal(stale.rejected, 'stale_or_duplicate_instance')
  assert.equal(stale.state, reopened.state)
  state = applyGradedActivityResult(pack, issued.state, answer).state
  assert.deepEqual(state.errand, issued.state.errand)
  assert.deepEqual(state.claimedRewardIds, [...issued.state.claimedRewardIds, 'item.apple_tea'])
  assert.ok(!available().includes(questId) && available().includes('quest.sakura.village-review'))
  assert.ok(applyGradedActivityResult(pack, state, answer).rejected)
})
