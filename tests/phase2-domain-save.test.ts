import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  goBasicsPackRaw,
  jpSakuraVillagePackRaw,
  resolveActivityById,
  resolveQuestChangeActivity,
  resolveQuestEpilogueActivity,
  validateContentPack,
  validateSituationalPack,
  type SituationalPack,
} from '../packages/content'
import {
  gradeChoiceActivity,
  type ActivityGradingResult,
} from '../src/modules/codequest-core/pedagogy'
import {
  LEARNING_PROFILE_STORAGE_KEY,
  LearningProfileStore,
  applyEvidenceToProfile,
  createInitialLearningProfile,
  reconcileProfileWithPackCompatibility,
  summarizeLearningProfileForPack,
  type StorageLike,
} from '../src/modules/codequest-core/learning-profile'
import {
  applyAcceptErrand,
  applyGradedActivityResult,
  applyNoticeRead,
  applyShopPurchase,
  createInitialGameState,
  getAvailableQuestsForNpc,
  getNextActivityForQuest,
  issueActivityInstance,
  serializeGameState,
  SITUATIONAL_STATE_VAR,
} from '../src/modules/codequest-core/situational-rules'
import {
  loadAndMigrateSaveFromStorage,
  migrateSaveSlotCopy,
} from '../src/modules/codequest-core/save-migration'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function cloneJson<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T
}

function makeMockStorage(
  initial: Record<string, string> = {},
  failWritesForKeys: Set<string> = new Set()
): { storage: StorageLike; rawMap: Map<string, string> } {
  const rawMap = new Map<string, string>(Object.entries(initial))
  const storage: StorageLike = {
    getItem(key: string) {
      return rawMap.has(key) ? rawMap.get(key)! : null
    },
    setItem(key: string, value: string) {
      if (failWritesForKeys.has(key)) {
        throw new Error(`QuotaExceededError: simulated write failure for ${key}`)
      }
      rawMap.set(key, value)
    },
    removeItem(key: string) {
      rawMap.delete(key)
    },
  }
  return { storage, rawMap }
}

function completeMainQuest(pack: SituationalPack) {
  let state = createInitialGameState(pack)
  let profile = createInitialLearningProfile('2026-12-10T08:00:00.000Z')
  state = applyNoticeRead(pack, state)
  state = applyAcceptErrand(pack, state)
  state = applyShopPurchase(pack, state, 'item.ringo', 3).state

  const changeAct = resolveQuestChangeActivity(pack)
  const cIssued = issueActivityInstance(state, {
    questId: pack.quest.id,
    activityId: changeAct.id,
    npcId: 'npc-sakura-hanako',
  })
  state = cIssued.state
  const cGrade = gradeChoiceActivity(pack, changeAct, {
    questId: pack.quest.id,
    activityInstanceId: cIssued.activityInstanceId,
    choiceId: changeAct.correctChoiceId,
    timestamp: '2026-12-10T08:05:00.000Z',
  })
  for (const d of cGrade.evidenceDrafts) {
    profile = applyEvidenceToProfile(profile, d).profile
  }
  state = applyGradedActivityResult(pack, state, cGrade).state

  const epiAct = resolveQuestEpilogueActivity(pack)
  const eIssued = issueActivityInstance(state, {
    questId: pack.quest.id,
    activityId: epiAct.id,
    npcId: 'npc-sakura-kenji',
  })
  state = eIssued.state
  const eGrade = gradeChoiceActivity(pack, epiAct, {
    questId: pack.quest.id,
    activityInstanceId: eIssued.activityInstanceId,
    choiceId: epiAct.correctChoiceId,
    timestamp: '2026-12-10T08:06:00.000Z',
  })
  for (const d of eGrade.evidenceDrafts) {
    profile = applyEvidenceToProfile(profile, d).profile
  }
  state = applyGradedActivityResult(pack, state, eGrade).state

  return { state, profile }
}

test('E1 static boundary: pedagogy and learning-profile have zero imports from game rules or RPGJS', () => {
  for (const rel of [
    'src/modules/codequest-core/pedagogy.ts',
    'src/modules/codequest-core/learning-profile.ts',
  ]) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8')
    assert.doesNotMatch(
      src,
      /situational-rules|situational\.ts|hud|save\.ts|@rpgjs\/server/,
      `${rel} must not depend on game rules, HUD, save, or RPGJS server`
    )
  }
})

test('E1/E2/M2: same activity reused across two quests; review adds spaced_recall without rolling back story; new game preserves learning profile', () => {
  const pack = validateSituationalPack(jpSakuraVillagePackRaw)
  const { state: afterMain, profile: profileAfterMain } = completeMainQuest(pack)

  assert.equal(afterMain.errand.completed, true)
  assert.equal(afterMain.errand.rewardItemId, 'item.sakura_mochi')
  assert.deepEqual(afterMain.claimedRewardIds, ['item.sakura_mochi'])
  assert.equal(afterMain.quests['quest.sakura.first-errand'].status, 'completed')

  // Verify review quest is unlocked at Kenji and reuses act.sakura.change-check
  const availableAtKenji = getAvailableQuestsForNpc(pack, afterMain, 'npc-sakura-kenji')
  const reviewQuest = availableAtKenji.find((q) => q.id === 'quest.sakura.village-review')
  assert.ok(reviewQuest, 'review quest must unlock after main quest')
  assert.ok(reviewQuest.activityIds.includes('act.sakura.change-check'))

  // Run review quest activities
  let state = afterMain
  let profile = profileAfterMain
  for (const actId of reviewQuest.activityIds) {
    const act = resolveActivityById(pack, actId)!
    assert.equal(act.kind, 'contextual-choice')
    const issued = issueActivityInstance(state, {
      questId: reviewQuest.id,
      activityId: act.id,
      npcId: 'npc-sakura-kenji',
    })
    state = issued.state
    const hasPrior = profile.evidenceLog.some(
      (e) => e.activityId === act.id && e.outcome === 'correct'
    )
    const grading = gradeChoiceActivity(pack, act, {
      questId: reviewQuest.id,
      activityInstanceId: issued.activityInstanceId,
      choiceId: act.correctChoiceId,
      context: 'review',
      hasPriorEvidence: hasPrior,
      timestamp: '2026-12-10T09:00:00.000Z',
    })
    for (const d of grading.evidenceDrafts) {
      profile = applyEvidenceToProfile(profile, d).profile
    }
    const res = applyGradedActivityResult(pack, state, grading)
    assert.equal(res.ok, true)
    state = res.state
  }

  // Review quest completed without rolling back main quest or double-granting sakura_mochi
  assert.equal(state.quests[reviewQuest.id].completedCount, 1)
  assert.equal(state.errand.stage, 'completed')
  assert.equal(state.errand.completed, true)
  assert.equal(state.errand.rewardItemId, 'item.sakura_mochi')
  assert.deepEqual(state.claimedRewardIds, ['item.sakura_mochi'])

  // Learning profile distinguishes spaced_recall on reused activity & single answer never marks mastered
  const spaced = profile.evidenceLog.filter((e) => e.evidenceKind === 'spaced_recall')
  assert.equal(spaced.length, 1)
  assert.equal(spaced[0].activityId, 'act.sakura.change-check')

  // Simulate New Game: game state resets, learning profile persists in LearningProfileStore
  const { storage } = makeMockStorage()
  const store = new LearningProfileStore()
  assert.equal(store.save(storage, profile).ok, true)
  const freshGame = createInitialGameState(pack)
  assert.equal(freshGame.errand.stage, 'arrived')
  assert.deepEqual(freshGame.claimedRewardIds, [])
  const reloadedProfile = store.load(storage)
  assert.equal(reloadedProfile.ok, true)
  if (reloadedProfile.ok) {
    assert.equal(reloadedProfile.profile.evidenceLog.length, profile.evidenceLog.length)
  }
})

test('E7 authority & idempotency: forged client flags, stale/duplicate instances, and invalid choices produce zero mutations', () => {
  const pack = validateSituationalPack(jpSakuraVillagePackRaw)
  let state = applyAcceptErrand(pack, applyNoticeRead(pack, createInitialGameState(pack)))
  state = applyShopPurchase(pack, state, 'item.ringo', 3).state
  let profile = createInitialLearningProfile('2026-12-10T08:00:00.000Z')

  const changeAct = resolveQuestChangeActivity(pack)
  const issued = issueActivityInstance(state, {
    questId: pack.quest.id,
    activityId: changeAct.id,
    npcId: 'npc-sakura-hanako',
  })
  state = issued.state

  // Forged client claim `correct: true` with wrong choiceId is ignored
  const forgedWrong = gradeChoiceActivity(pack, changeAct, {
    questId: pack.quest.id,
    activityInstanceId: issued.activityInstanceId,
    choiceId: 'change-100',
    ...({ correct: true } as any),
  })
  assert.equal(forgedWrong.ok, false)

  // Invalid choiceId rejected without evidence
  const badChoice = gradeChoiceActivity(pack, changeAct, {
    questId: pack.quest.id,
    activityInstanceId: issued.activityInstanceId,
    choiceId: 'change-9999',
  })
  assert.equal(badChoice.invalid, true)
  assert.equal(badChoice.evidenceDrafts.length, 0)
  const badApply = applyGradedActivityResult(pack, state, badChoice)
  assert.equal(badApply.ok, false)
  assert.deepEqual(badApply.state, state)

  // Valid submission succeeds once
  const validGrade = gradeChoiceActivity(pack, changeAct, {
    questId: pack.quest.id,
    activityInstanceId: issued.activityInstanceId,
    choiceId: 'change-200',
  })
  assert.equal(validGrade.ok, true)
  const firstApply = applyGradedActivityResult(pack, state, validGrade)
  assert.equal(firstApply.ok, true)
  profile = applyEvidenceToProfile(profile, validGrade.evidenceDrafts[0]).profile

  // Replay same activityInstanceId -> rejected by rules AND deduplicated by LearningProfile
  const replayApply = applyGradedActivityResult(pack, firstApply.state, validGrade)
  assert.equal(replayApply.ok, false)
  assert.equal(replayApply.rejected, 'stale_or_duplicate_instance')
  assert.deepEqual(replayApply.state, firstApply.state)

  const dupEvidence = applyEvidenceToProfile(profile, validGrade.evidenceDrafts[0])
  assert.equal(dupEvidence.added, false)
  assert.equal(dupEvidence.profile.evidenceLog.length, 1)

  // Spoofed grading result for an unissued instance -> rejected with zero mutation
  const spoofed: ActivityGradingResult = {
    ok: true,
    activityId: changeAct.id,
    activityInstanceId: 'forged-instance-id',
    evidenceDrafts: [],
  }
  const spoofApply = applyGradedActivityResult(pack, firstApply.state, spoofed)
  assert.equal(spoofApply.ok, false)
  assert.deepEqual(spoofApply.state, firstApply.state)
})

test('E3/E5 negative schema tests: cycles, unreachable nodes, non-semver, retired ID reuse, and dangling refs are rejected', () => {
  // 1. Non-semver version
  const badVer = cloneJson(jpSakuraVillagePackRaw) as any
  badVer.version = 'v2'
  assert.throws(() => validateSituationalPack(badVer), /semantic version/)

  // 2. Prerequisite cycle in quests
  const questCycle = cloneJson(jpSakuraVillagePackRaw) as any
  questCycle.quests[0].prerequisites = ['quest.sakura.village-review']
  assert.throws(() => validateSituationalPack(questCycle), /cycle|unreachable/i)

  // 3. Unreachable active quest (depends on retired quest)
  const unreachableQuest = cloneJson(jpSakuraVillagePackRaw) as any
  unreachableQuest.quests[0].status = 'retired'
  assert.throws(() => validateSituationalPack(unreachableQuest), /unreachable/i)

  // 4. Knowledge point cycle
  const kpCycle = cloneJson(jpSakuraVillagePackRaw) as any
  kpCycle.knowledgePoints[0].prerequisites = [kpCycle.knowledgePoints[1].id]
  kpCycle.knowledgePoints[1].prerequisites = [kpCycle.knowledgePoints[0].id]
  assert.throws(() => validateSituationalPack(kpCycle), /cycle/i)

  // 5. Active ID collides with compatibility.retiredIds
  const retiredReuse = cloneJson(jpSakuraVillagePackRaw) as any
  retiredReuse.compatibility.retiredIds['item.ringo'] = 'item.apple_v2'
  assert.throws(() => validateSituationalPack(retiredReuse), /retired/i)

  // 6. Quest references unknown activityId
  const badQuestAct = cloneJson(jpSakuraVillagePackRaw) as any
  badQuestAct.quests[1].activityIds.push('act.sakura.missing')
  assert.throws(() => validateSituationalPack(badQuestAct), /unknown activityId/)

  // 7. Missing correctChoiceId in activity
  const badChoiceId = cloneJson(jpSakuraVillagePackRaw) as any
  badChoiceId.activities[1].correctChoiceId = 'change-unknown'
  assert.throws(() => validateSituationalPack(badChoiceId), /correctChoiceId/)
})

test('E3/E4/M7: reordering lists preserves history; adding declarative side quest works with zero engine edits', () => {
  const basePack = validateSituationalPack(jpSakuraVillagePackRaw)
  const { state: completedMain, profile: baseProfile } = completeMainQuest(basePack)

  // Reorder arrays and add a brand new declarative side quest + activity + reward item
  const extendedRaw = cloneJson(jpSakuraVillagePackRaw) as any
  extendedRaw.version = '2.1.0'
  extendedRaw.knowledgePoints.reverse()
  extendedRaw.items.push({
    id: 'item.matcha_tea',
    nameJp: 'まっちゃ',
    reading: 'まっちゃ',
    meaningZh: '抹茶（支线谢礼）',
    unitPriceYen: 0,
    counterJp: 'ひとつ',
    forSale: false,
  })
  extendedRaw.activities.push({
    id: 'act.sakura.tea-side',
    kind: 'contextual-choice',
    ability: 'pragmatics',
    revision: 1,
    knowledgePointIds: ['jp.n5.pragmatics.greeting', 'jp.n5.pragmatics.thanks-recovery'],
    lines: [
      {
        id: 'line.side.tea.01',
        speaker: 'けんじ',
        jp: 'おちゃ を どうぞ。なん と いいますか？',
        kana: 'おちゃ を どうぞ。なん と いいますか？',
        vocab: [{ term: 'おちゃ', reading: 'おちゃ', meaning: '茶' }],
        grammar: '收到食物或饮品时礼貌表示「いただきます」。',
        translation: '请喝茶。这时候怎么说呢？',
        knowledgePointIds: ['jp.n5.pragmatics.greeting'],
        auditNote: 'N5 mealtime etiquette verified.',
      },
    ],
    choices: [
      { id: 'tea-itadakimasu', labelJp: 'いただきます！', reading: 'いただきます！' },
      { id: 'tea-sayonara', labelJp: 'さようなら！', reading: 'さようなら！' },
    ],
    correctChoiceId: 'tea-itadakimasu',
    wrongFeedback: {
      id: 'line.side.tea.wrong',
      speaker: 'けんじ',
      jp: 'まだ 帰らないで くださいね。',
      kana: 'まだ かえらないで くださいね。',
      vocab: [{ term: 'まだ', reading: 'まだ', meaning: '还、尚未' }],
      grammar: '开动前应说「いただきます」。',
      translation: '别急着告别哦。',
      knowledgePointIds: ['jp.n5.pragmatics.greeting'],
      auditNote: 'Gentle prompt verified.',
    },
    correctFeedback: [
      {
        id: 'line.side.tea.ok',
        speaker: 'けんじ',
        jp: 'どうぞ、ゆっくり のんで ください。',
        kana: 'どうぞ、ゆっくり のんで ください。',
        vocab: [{ term: 'ゆっくり', reading: 'ゆっくり', meaning: '慢慢地' }],
        grammar: '「〜て ください」礼貌邀请。',
        translation: '请慢慢享用。',
        knowledgePointIds: ['jp.n5.pragmatics.thanks-recovery'],
        auditNote: 'Closing verified.',
      },
    ],
    status: 'active',
  })
  extendedRaw.quests.push({
    id: 'quest.sakura.tea-side',
    order: 2,
    title: '茶亭支线 · 礼貌品茶',
    kind: 'side',
    prerequisites: ['quest.sakura.first-errand'],
    npcIds: ['npc-sakura-kenji'],
    triggerNpcId: 'npc-sakura-kenji',
    activityIds: ['act.sakura.tea-side'],
    oneTimeRewardId: 'item.matcha_tea',
    repeatable: true,
    steps: [
      {
        id: 'step.side_tea',
        order: 0,
        objectiveText: '回应健司爷爷的奉茶礼仪',
      },
    ],
    status: 'active',
  })
  extendedRaw.quests.reverse()

  const extendedPack = validateSituationalPack(extendedRaw)

  // Old save & profile load cleanly despite reordered lists + addition
  const oldSlot = {
    level: 1,
    exp: 0,
    map: 'sakura-village',
    snapshot: JSON.stringify({
      cqPackId: basePack.id,
      cqSaveSchema: 2,
      variables: { [SITUATIONAL_STATE_VAR]: serializeGameState(completedMain) },
    }),
  }
  const mig = migrateSaveSlotCopy(oldSlot, extendedPack, baseProfile)
  assert.equal(mig.ok, true)
  if (!mig.ok) return

  // Play the brand new declarative side quest twice: reward granted ONCE!
  let state = JSON.parse(
    JSON.parse(mig.slot.snapshot).variables[SITUATIONAL_STATE_VAR]
  )
  const avail = getAvailableQuestsForNpc(extendedPack, state, 'npc-sakura-kenji')
  const sideQuest = avail.find((q) => q.id === 'quest.sakura.tea-side')
  assert.ok(sideQuest, 'declarative side quest must be discovered automatically')

  for (let round = 0; round < 2; round++) {
    const actId = getNextActivityForQuest(extendedPack, state, sideQuest.id)!
    const act = resolveActivityById(extendedPack, actId)!
    const issued = issueActivityInstance(state, {
      questId: sideQuest.id,
      activityId: act.id,
      npcId: 'npc-sakura-kenji',
    })
    state = issued.state
    const grade = gradeChoiceActivity(extendedPack, act, {
      questId: sideQuest.id,
      activityInstanceId: issued.activityInstanceId,
      choiceId: 'tea-itadakimasu',
    })
    const res = applyGradedActivityResult(extendedPack, state, grade)
    assert.equal(res.ok, true)
    assert.equal(res.questCompleted, true)
    state = res.state
  }

  assert.equal(state.quests[sideQuest.id].completedCount, 2)
  assert.equal(
    state.claimedRewardIds.filter((id: string) => id === 'item.matcha_tea').length,
    1,
    'one-time reward must never be duplicated on repeat'
  )
})

test('E6/M6 migration matrix: v1->v2 lossless migration, revision reeval, aliases, corruption, future version, write failure & idempotency', () => {
  const pack = validateSituationalPack(jpSakuraVillagePackRaw)
  const v1MidRaw = fs.readFileSync(
    path.join(root, 'tests/fixtures/saves/jp-sakura-village-v1-mid-quest.json'),
    'utf8'
  )
  const v1DoneRaw = fs.readFileSync(
    path.join(root, 'tests/fixtures/saves/jp-sakura-village-v1-completed.json'),
    'utf8'
  )

  // 1. v1 mid-quest migration from legacy prototype storage key -> primary key + learning profile
  const { storage: migStorage, rawMap: migMap } = makeMockStorage({
    'codequest-prototype-save-jp-sakura-village': v1MidRaw,
  })
  const learnStore = new LearningProfileStore()
  const res1 = loadAndMigrateSaveFromStorage(
    migStorage,
    pack,
    'codequest-save-jp-sakura-village',
    learnStore
  )
  assert.equal(res1.ok, true)
  if (!res1.ok || !res1.slot) assert.fail('expected v1 migration to succeed')
  assert.equal(res1.migrated, true)
  const migratedSnap = JSON.parse(res1.slot.snapshot)
  const migratedGame = JSON.parse(migratedSnap.variables[SITUATIONAL_STATE_VAR])
  assert.equal(migratedGame.schemaVersion, 2)
  assert.equal(migratedGame.errand.stage, 'item_bought')
  assert.equal(migratedGame.errand.walletYen, 200)
  assert.deepEqual(migratedGame.errand.bagItem, { itemId: 'item.ringo', quantity: 3 })
  assert.ok(res1.learningProfile.evidenceLog.length >= 10)
  assert.ok(migMap.has('codequest-save-jp-sakura-village'))
  assert.ok(migMap.has(LEARNING_PROFILE_STORAGE_KEY))

  // 2. Repeated migration idempotency (running 3x leaves exact same evidence & rewards)
  const evidenceCountBefore = res1.learningProfile.evidenceLog.length
  const res2 = loadAndMigrateSaveFromStorage(
    migStorage,
    pack,
    'codequest-save-jp-sakura-village',
    learnStore
  )
  const res3 = loadAndMigrateSaveFromStorage(
    migStorage,
    pack,
    'codequest-save-jp-sakura-village',
    learnStore
  )
  assert.equal(res2.ok, true)
  assert.equal(res3.ok, true)
  if (res2.ok && res3.ok) {
    assert.equal(res2.migrated, false)
    assert.equal(res3.learningProfile.evidenceLog.length, evidenceCountBefore)
  }

  // 3. v1 completed migration sets claimedRewardIds cleanly
  const { storage: doneStorage } = makeMockStorage({
    'codequest-prototype-save-jp-sakura-village': v1DoneRaw,
  })
  const doneRes = loadAndMigrateSaveFromStorage(
    doneStorage,
    pack,
    'codequest-save-jp-sakura-village',
    learnStore
  )
  assert.equal(doneRes.ok, true)
  if (doneRes.ok && doneRes.slot) {
    const g = JSON.parse(JSON.parse(doneRes.slot.snapshot).variables[SITUATIONAL_STATE_VAR])
    assert.equal(g.errand.stage, 'completed')
    assert.deepEqual(g.claimedRewardIds, ['item.sakura_mochi'])
    assert.equal(g.quests['quest.sakura.first-errand'].status, 'completed')
  }

  // 4. Revision compatibility: preserves historical evidence & flags ONLY affected KPs
  const profileFixture = JSON.parse(
    fs.readFileSync(path.join(root, 'tests/fixtures/learning/profile-v1.json'), 'utf8')
  )
  const revisedRaw = cloneJson(jpSakuraVillagePackRaw) as any
  revisedRaw.version = '2.2.0'
  revisedRaw.activities[1].revision = 2 // act.sakura.change-check
  revisedRaw.compatibility.revisions.push({
    targetId: 'jp.n5.vocab.ringo',
    revision: 2,
    reason: 'Clarified pronunciation note',
    requiresReevaluation: true,
  })
  const revisedPack = validateSituationalPack(revisedRaw)
  const reconciled = reconcileProfileWithPackCompatibility(profileFixture, revisedPack)
  assert.equal(reconciled.evidenceLog.length, profileFixture.evidenceLog.length)
  assert.equal(reconciled.knowledgePoints['jp.n5.vocab.ringo'].needsReevaluation, true)
  assert.equal(reconciled.knowledgePoints['jp.n5.vocab.directions'].needsReevaluation, false)

  // 5. Retirement / alias resolution maps retired ID cleanly
  const aliasRaw = cloneJson(jpSakuraVillagePackRaw) as any
  aliasRaw.compatibility.idAliases['item.old_apple'] = 'item.ringo'
  const aliasPack = validateSituationalPack(aliasRaw)
  const aliasSlot = cloneJson(JSON.parse(v1MidRaw)[0])
  aliasSlot.snapshot = aliasSlot.snapshot.replace('item.ringo', 'item.old_apple')
  const aliasMig = migrateSaveSlotCopy(aliasSlot, aliasPack, createInitialLearningProfile())
  assert.equal(aliasMig.ok, true)
  if (aliasMig.ok) {
    const g = JSON.parse(JSON.parse(aliasMig.slot.snapshot).variables[SITUATIONAL_STATE_VAR])
    assert.equal(g.errand.bagItem.itemId, 'item.ringo')
  }

  // 6. Corrupted save & learning profile -> rejected, raw preserved byte-for-byte
  const corruptedRaw = '{broken-json-save'
  const { storage: corruptStorage, rawMap: corruptMap } = makeMockStorage({
    'codequest-save-jp-sakura-village': corruptedRaw,
  })
  const corruptRes = loadAndMigrateSaveFromStorage(
    corruptStorage,
    pack,
    'codequest-save-jp-sakura-village',
    learnStore
  )
  assert.equal(corruptRes.ok, false)
  if (!corruptRes.ok) {
    assert.equal(corruptRes.reason, 'corrupted')
    assert.equal(corruptRes.rawPreserved, true)
  }
  assert.equal(corruptMap.get('codequest-save-jp-sakura-village'), corruptedRaw)

  // 7. Unsupported future schemaVersion (game & learning) -> rejected, raw preserved byte-for-byte
  const futureSlots = cloneJson(JSON.parse(v1MidRaw))
  const fSnap = JSON.parse(futureSlots[0].snapshot)
  fSnap.cqSaveSchema = 99
  futureSlots[0].snapshot = JSON.stringify(fSnap)
  const futureRaw = JSON.stringify(futureSlots)
  const { storage: futureStorage, rawMap: futureMap } = makeMockStorage({
    'codequest-save-jp-sakura-village': futureRaw,
  })
  const futureRes = loadAndMigrateSaveFromStorage(
    futureStorage,
    pack,
    'codequest-save-jp-sakura-village',
    learnStore
  )
  assert.equal(futureRes.ok, false)
  if (!futureRes.ok) {
    assert.equal(futureRes.reason, 'unsupported_future_version')
    assert.equal(futureRes.foundVersion, 99)
  }
  assert.equal(futureMap.get('codequest-save-jp-sakura-village'), futureRaw)

  const futureLearnRaw = JSON.stringify({ ...profileFixture, schemaVersion: 99 })
  const { storage: futureLearnStorage, rawMap: futureLearnMap } = makeMockStorage({
    [LEARNING_PROFILE_STORAGE_KEY]: futureLearnRaw,
  })
  const futureLearnRes = learnStore.load(futureLearnStorage)
  assert.equal(futureLearnRes.ok, false)
  if (!futureLearnRes.ok) {
    assert.equal(futureLearnRes.reason, 'unsupported_future_version')
  }
  assert.equal(futureLearnMap.get(LEARNING_PROFILE_STORAGE_KEY), futureLearnRaw)

  // 8. Write failure fault injection during migration rolls back learning profile & preserves legacy save; retry succeeds
  const failKeys = new Set(['codequest-save-jp-sakura-village'])
  const { storage: failStorage, rawMap: failMap } = makeMockStorage(
    { 'codequest-prototype-save-jp-sakura-village': v1MidRaw },
    failKeys
  )
  const failRes = loadAndMigrateSaveFromStorage(
    failStorage,
    pack,
    'codequest-save-jp-sakura-village',
    learnStore
  )
  assert.equal(failRes.ok, false)
  if (!failRes.ok) assert.equal(failRes.reason, 'write_failed')
  assert.equal(failMap.has(LEARNING_PROFILE_STORAGE_KEY), false, 'learning profile write must roll back on game write failure')
  assert.equal(failMap.get('codequest-prototype-save-jp-sakura-village'), v1MidRaw)

  // Clear fault and retry -> succeeds cleanly
  failKeys.clear()
  const retryRes = loadAndMigrateSaveFromStorage(
    failStorage,
    pack,
    'codequest-save-jp-sakura-village',
    learnStore
  )
  assert.equal(retryRes.ok, true)
  if (retryRes.ok) {
    assert.equal(retryRes.learningProfile.evidenceLog.length, evidenceCountBefore)
  }

  // 9. Classic go-basics legacy simplemap migration + corrupted preservation
  const goPack = validateContentPack(goBasicsPackRaw)
  const legacyGoRaw = fs.readFileSync(
    path.join(root, 'tests/fixtures/saves/go-basics-legacy-simplemap.json'),
    'utf8'
  )
  const { storage: goStorage } = makeMockStorage({ 'codequest-save-go-basics': legacyGoRaw })
  const goRes = loadAndMigrateSaveFromStorage(
    goStorage,
    goPack,
    'codequest-save-go-basics',
    learnStore
  )
  assert.equal(goRes.ok, true)
  if (goRes.ok && goRes.slot) {
    assert.equal(goRes.slot.map, 'gopher-village')
    assert.equal(JSON.parse(goRes.slot.snapshot).map, 'gopher-village')
  }
})
