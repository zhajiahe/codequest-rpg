import test from 'node:test'
import assert from 'node:assert/strict'
import { jpSakuraVillagePackRaw, validateSituationalPack } from '../packages/content'
import { applyEvidenceToProfile, createInitialLearningProfile } from '../src/modules/codequest-core/learning-profile'
import { gradeChoiceActivity } from '../src/modules/codequest-core/pedagogy'
import {
  createInitialGameState, issueFreshActivityInstance, applyGradedActivityResult,
  deserializeGameState, serializeGameState,
} from '../src/modules/codequest-core/situational-rules'

const pack = validateSituationalPack(jpSakuraVillagePackRaw)
for (const [questId, activityId] of [
  ['quest.sakura.tea-delivery', 'act.sakura.tea-delivery'],
  ['quest.sakura.village-review', 'act.sakura.direction-review'],
]) {
  test(`M2/M8: ${questId} separates identical choices across restart, restore and correction`, () => {
    const act = pack.activities.find(a => a.id === activityId)
    assert.ok(act?.kind === 'contextual-choice')
    const wrong = act.choices.find(c => c.id !== act.correctChoiceId)!.id
    const issue = (state = createInitialGameState(pack)) =>
      issueFreshActivityInstance(state, { questId, activityId, npcId: 'npc-sakura-kenji' })
    const grade = (activityInstanceId: string, choiceId = act.correctChoiceId, retry = false, helpUsed: string[] = []) =>
      gradeChoiceActivity(pack, act, { questId, activityInstanceId, choiceId, retry, helpUsed })
    const checkpoint = createInitialGameState(pack)
    const first = issue(checkpoint)
    const restored = issue(deserializeGameState(pack, serializeGameState(checkpoint))!)
    const restarted = issue()
    const correction = issue(first.state)
    let profile = createInitialLearningProfile()
    for (const attempt of [first, restored, restarted]) {
      const draft = grade(attempt.activityInstanceId).evidenceDrafts[0]
      assert.equal(draft.evidenceKind, 'independent_correct')
      const saved = applyEvidenceToProfile(profile, draft)
      assert.ok(saved.added)
      profile = saved.profile
      assert.ok(!applyEvidenceToProfile(profile, draft).added)
    }
    for (const current of [restored, restarted, correction]) {
      for (const previous of [grade(first.activityInstanceId), grade(first.activityInstanceId, wrong)]) {
        const stale = applyGradedActivityResult(pack, current.state, previous)
        assert.equal(stale.rejected, 'stale_or_duplicate_instance')
        assert.equal(stale.state, current.state)
      }
    }
    assert.equal(grade(first.activityInstanceId, wrong).evidenceDrafts[0].evidenceKind, 'incorrect')
    for (const hints of [[], ['translation']]) {
      const recovered = grade(correction.activityInstanceId, act.correctChoiceId, true, hints).evidenceDrafts[0]
      assert.equal(recovered.evidenceKind, 'assisted_correct')
      assert.deepEqual(recovered.helpUsed, hints)
    }
  })
}
