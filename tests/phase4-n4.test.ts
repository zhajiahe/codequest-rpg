import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { jpSakuraVillagePackRaw, validateSituationalPack, resolveActivityById } from '../packages/content'
import { gradeChoiceActivity } from '../src/modules/codequest-core/pedagogy'
import { applyEvidenceToProfile, reconcileProfileWithPackCompatibility } from '../src/modules/codequest-core/learning-profile'
import { applyGradedActivityResult, createInitialGameState, getAvailableQuestsForNpc,
  getNextActivityForQuest, issueActivityInstance } from '../src/modules/codequest-core/situational-rules'

test('M5/M7: festival invitation follows tea, retains earlier N5 evidence and closes once', () => {
  const pack = validateSituationalPack(jpSakuraVillagePackRaw)
  const npcId = 'npc-sakura-kenji'
  const questId = 'quest.sakura.festival-prep'
  const kp = 'jp.n4.grammar.te-oku'
  const prior = JSON.parse(readFileSync(new URL('./fixtures/learning/profile-v1.json', import.meta.url), 'utf8'))
  const history = structuredClone(prior.evidenceLog)
  let profile = reconcileProfileWithPackCompatibility(prior, pack)
  let state = createInitialGameState(pack)
  const offered = () => getAvailableQuestsForNpc(pack, state, npcId).some(q => q.id === questId)
  for (const id of ['first-errand', 'orchard-order', 'tea-delivery']) {
    assert.equal(offered(), false)
    state.quests['quest.sakura.' + id].status = 'completed'
  }
  assert.equal(offered(), true)
  const activityId = getNextActivityForQuest(pack, state, questId)!
  const act = resolveActivityById(pack, activityId)!
  assert.equal(act.kind, 'contextual-choice')
  assert.deepEqual(act.knowledgePointIds, [kp])
  assert.equal(pack.knowledgePoints.find(k => k.id === kp)?.level, 'N4')
  const issued = issueActivityInstance(state, { questId, activityId, npcId })
  state = issued.state
  for (const choiceId of ['chairs-later', 'chairs-clear', 'chairs-ready']) {
    const grade = gradeChoiceActivity(pack, act, {
      questId, activityInstanceId: issued.activityInstanceId, choiceId,
    })
    assert.equal(grade.ok, choiceId === 'chairs-ready')
    const result = applyGradedActivityResult(pack, state, grade)
    assert.ok(!result.rejected)
    state = result.state
    for (const draft of grade.evidenceDrafts) profile = applyEvidenceToProfile(profile, draft).profile
    assert.equal(offered(), !grade.ok)
  }
  assert.equal(state.quests[questId].completedCount, 1)
  assert.equal(profile.knowledgePoints[kp].incorrectCount, 2)
  assert.deepEqual(profile.evidenceLog.slice(0, history.length), history)
  assert.equal(profile.evidenceLog.at(-1)?.activityId, activityId)
})
