import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { jpSakuraVillagePackRaw, validateSituationalPack, type SituationalPack } from '../packages/content'
import { applyUpdate } from '../scripts/content-updates'
import { gradeOrder } from '../src/modules/codequest-core/language-order'
import { applyEvidenceToProfile, LearningProfileStateSchema, type LearningProfileState } from '../src/modules/codequest-core/learning-profile'
import { gradeChoiceActivity } from '../src/modules/codequest-core/pedagogy'
import { migrateSaveSlotCopy } from '../src/modules/codequest-core/save-migration'
import {
  applyGradedActivityResult, getAvailableQuestsForNpc, issueFreshActivityInstance,
  serializeGameState, SITUATIONAL_STATE_VAR, type GameProgressState,
} from '../src/modules/codequest-core/situational-rules'

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const from = validateSituationalPack(jpSakuraVillagePackRaw)
const drafts = ['01', '02'].map(id => read(`../content-updates/jp-sakura-village/${id}.json`))
const first = applyUpdate(from, drafts[0])
const second = applyUpdate(first, drafts[1])
const npcId = 'npc-sakura-kenji'
const questId = (suffix: string) => `quest.sakura.${suffix}`
const profileFixture = read('./fixtures/learning/profile-v1.json')
const fixtureSlot = (name: string) => read(`./fixtures/saves/jp-sakura-village-v1-${name}.json`)[0]
function restored(slot: ReturnType<typeof fixtureSlot>, pack: SituationalPack, profile: LearningProfileState) {
  const result = migrateSaveSlotCopy(slot, pack, profile, '2026-12-14T00:00:00.000Z')
  assert.ok(result.ok)
  return {
    state: JSON.parse(JSON.parse(result.slot.snapshot).variables[SITUATIONAL_STATE_VAR]) as GameProgressState,
    profile: result.learningProfile,
    slot: result.slot,
  }
}

test('E6: both separate data-only updates preserve old midpoint and completed scenarios', () => {
  assert.deepEqual([from.version, first.version, second.version], ['2.3.0', '2.4.0', '2.5.0'])
  for (const name of ['mid-quest', 'completed']) {
    const old = fixtureSlot(name)
    const original = restored(old, from, profileFixture)
    for (const draft of [first, second]) {
      const advanced = restored(old, draft, profileFixture)
      assert.deepEqual(advanced.state.errand, original.state.errand)
      assert.deepEqual(advanced.state.claimedRewardIds, original.state.claimedRewardIds)
      // Direct import of a v1 observation attaches the version that first
      // imported it. Already-persisted evidence must remain exactly unchanged.
      const stable = (rows: LearningProfileState['evidenceLog']) => rows.map(row =>
        row.migratedFromVersion === 1 ? { ...row, packVersion: '<first-import-version>' } : row)
      assert.deepEqual(stable(advanced.profile.evidenceLog), stable(original.profile.evidenceLog))
      const current = restored(original.slot, draft, original.profile)
      assert.deepEqual(current.profile.evidenceLog, original.profile.evidenceLog)
      for (const quest of from.quests) {
        assert.deepEqual(advanced.state.quests[quest.id], original.state.quests[quest.id])
      }
    }
  }
  assert.ok(!from.quests.some(q => q.id === questId('rain-plan') || q.id === questId('ticket-rule')))
})

test('E4/E7: candidate quests become reachable in sequence, play and reload without altering prior progress', () => {
  const start = restored(fixtureSlot('completed'), first, profileFixture)
  let pack = first
  let { state, profile } = start
  const offered = (suffix: string) => getAvailableQuestsForNpc(pack, state, npcId).some(q => q.id === questId(suffix))
  const activity = (suffix: string) => {
    const quest = pack.quests.find(q => q.id === questId(suffix))
    assert.ok(quest && offered(suffix), suffix)
    const content = pack.activities.find(a => a.id === quest.activityIds[0])
    assert.ok(content)
    return { quest, content }
  }
  const finish = (graded: ReturnType<typeof gradeChoiceActivity>) => {
    const next = applyGradedActivityResult(pack, state, graded)
    assert.ok(!next.rejected)
    state = next.state
    for (const item of graded.evidenceDrafts) profile = applyEvidenceToProfile(profile, item).profile
    return next.questCompleted
  }
  function playChoice(suffix: string, right: string, withRetry = false) {
    const { quest, content } = activity(suffix)
    assert.ok(content.kind === 'contextual-choice')
    let issued = issueFreshActivityInstance(state, { questId: quest.id, activityId: content.id, npcId })
    state = issued.state
    if (withRetry && content.kind === 'contextual-choice') {
      const wrong = content.choices.find(choice => choice.id !== right)!
      const miss = gradeChoiceActivity(pack, content, { questId: quest.id, activityInstanceId: issued.activityInstanceId, choiceId: wrong.id })
      assert.equal(miss.ok, false)
      assert.equal(finish(miss), undefined)
      issued = issueFreshActivityInstance(state, { questId: quest.id, activityId: content.id, npcId })
      state = issued.state
      assert.equal(applyGradedActivityResult(pack, state, miss).rejected, 'stale_or_duplicate_instance')
    }
    const rightGrade = gradeChoiceActivity(pack, content, {
      questId: quest.id, activityInstanceId: issued.activityInstanceId, choiceId: right, retry: withRetry,
    })
    assert.ok(rightGrade.ok)
    assert.equal(finish(rightGrade), true)
    assert.ok(!offered(suffix))
    assert.equal(applyGradedActivityResult(pack, state, rightGrade).rejected, 'stale_or_duplicate_instance')
  }

  assert.ok(!offered('rain-plan'))
  const order = activity('orchard-order')
  assert.ok(order.content.kind === 'language-order')
  const orderAttempt = issueFreshActivityInstance(state, { questId: order.quest.id, activityId: order.content.id, npcId })
  state = orderAttempt.state
  assert.equal(finish(gradeOrder(pack, order.content, profile.evidenceLog, {
    activityInstanceId: orderAttempt.activityInstanceId, value: 'りんごを二つください。',
    audioStatus: 'fallback', retry: false, helpUsed: [],
  })), true)
  playChoice('tea-delivery', 'tea-west')
  playChoice('festival-prep', 'chairs-ready')
  const beforeAdvanced = [...state.claimedRewardIds]
  playChoice('rain-plan', 'rain-hall', true)
  const olderHistory = [...profile.evidenceLog]
  const checkpoint = JSON.parse(start.slot.snapshot)
  checkpoint.variables[SITUATIONAL_STATE_VAR] = serializeGameState(state)
  pack = second
  const reloaded = restored({ ...start.slot, snapshot: JSON.stringify(checkpoint) }, pack, LearningProfileStateSchema.parse(JSON.parse(JSON.stringify(profile))))
  state = reloaded.state
  profile = reloaded.profile
  assert.deepEqual(profile.evidenceLog, olderHistory)
  assert.ok(!offered('rain-plan') && !offered('village-report'))
  playChoice('ticket-rule', 'ticket-blue', true)
  playChoice('village-report', 'report-revise')
  assert.deepEqual(state.errand, start.state.errand)
  assert.deepEqual(state.claimedRewardIds, beforeAdvanced)
  assert.deepEqual(profile.evidenceLog.slice(0, olderHistory.length), olderHistory)
})

test('E11: the CLI validates both drafts but withholds release for actual pending reviews', () => {
  const cli = fileURLToPath(new URL('../scripts/content-updates.ts', import.meta.url))
  const release = spawnSync(process.execPath, ['--import', 'tsx', cli, '--release'], {
    encoding: 'utf8',
  })
  assert.ifError(release.error)
  assert.equal(release.status, 2, release.stderr)
  assert.match(release.stderr, /^REVIEW_PENDING 01\.json: language, rights, playtest; 02\.json: language, rights, playtest$/m)
  assert.doesNotMatch(release.stderr, /INVALID_UPDATE/)
  assert.equal(release.stdout, '')
})
