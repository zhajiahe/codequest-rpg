import {
  isSituationalPack,
  type AnyContentPack,
  type SituationalPack,
} from '../../../packages/content'
import { getHubMap } from './pack'
import {
  CURRENT_LEARNING_SCHEMA_VERSION,
  LearningProfileStore,
  createInitialLearningProfile,
  importPhase1LearningObservation,
  reconcileProfileWithPackCompatibility,
  resolveCanonicalId,
  type LegacyPhase1Learning,
  type LearningProfileState,
  type StorageLike,
} from './learning-profile'
import {
  CURRENT_GAME_STATE_SCHEMA_VERSION,
  SITUATIONAL_STATE_VAR,
  createInitialGameState,
  deserializeGameState,
  serializeGameState,
  type GameProgressState,
  type SituationalStage,
} from './situational-rules'

export type SaveSlotRecord = {
  level?: number
  exp?: number
  map?: string
  date?: string | number
  label?: string
  snapshot: string
  [key: string]: unknown
}

export type SaveMigrationErrorReason =
  | 'corrupted'
  | 'pack_mismatch'
  | 'unsupported_future_version'
  | 'write_failed'

export type SaveMigrationDiagnostic = {
  ok: false
  reason: SaveMigrationErrorReason
  foundVersion?: number
  rawPreserved: true
  error: string
}

export type SlotMigrationResult =
  | {
      ok: true
      slot: SaveSlotRecord
      learningProfile: LearningProfileState
      migrated: boolean
      migratedFromSchema: number
    }
  | SaveMigrationDiagnostic

export type StorageLoadMigrationResult =
  | {
      ok: true
      slot: SaveSlotRecord | null
      learningProfile: LearningProfileState
      migrated: boolean
      sourceKey?: string
    }
  | SaveMigrationDiagnostic

const VALID_V1_STAGES = new Set<SituationalStage>([
  'arrived',
  'notice_read',
  'errand_accepted',
  'item_bought',
  'delivered',
  'completed',
])

function normalizeMapId(value: unknown): string {
  return String(value ?? '').replace(/^map-/, '')
}

function deterministicStringHash(input: string): string {
  let hash = 2166136261
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16)
}

function resolveMapTarget(
  pack: AnyContentPack,
  rawMapId: string
): { isLegacyOrRetired: boolean; targetMapId: string } {
  const clean = normalizeMapId(rawMapId)
  if (!clean) return { isLegacyOrRetired: false, targetMapId: '' }
  const legacyIds = new Set(pack.save.legacyMapIds.map(normalizeMapId))
  if (legacyIds.has(clean)) {
    return { isLegacyOrRetired: true, targetMapId: getHubMap(pack).tiledId }
  }
  if (isSituationalPack(pack)) {
    const retiredTarget =
      pack.compatibility.retiredIds[clean] ?? pack.compatibility.idAliases[clean]
    if (retiredTarget && pack.maps.some((m) => m.tiledId === retiredTarget)) {
      return { isLegacyOrRetired: true, targetMapId: retiredTarget }
    }
    if (!pack.maps.some((m) => m.tiledId === clean)) {
      return { isLegacyOrRetired: true, targetMapId: getHubMap(pack).tiledId }
    }
  }
  return { isLegacyOrRetired: false, targetMapId: clean }
}

function migrateV1SituationalToV2(
  pack: SituationalPack,
  v1Raw: Record<string, any>,
  currentLearning: LearningProfileState,
  now: string
):
  | {
      ok: true
      game: GameProgressState
      learning: LearningProfileState
    }
  | SaveMigrationDiagnostic {
  const gameRaw = v1Raw.game
  if (!gameRaw || typeof gameRaw !== 'object' || !VALID_V1_STAGES.has(gameRaw.stage)) {
    return {
      ok: false,
      reason: 'corrupted',
      rawPreserved: true,
      error: 'v1 situational game state missing valid stage',
    }
  }

  const nextGame = createInitialGameState(pack)
  const stage: SituationalStage = gameRaw.stage
  const rawBagItem =
    gameRaw.bagItem &&
    typeof gameRaw.bagItem.itemId === 'string' &&
    Number.isFinite(Number(gameRaw.bagItem.quantity))
      ? {
          itemId: resolveCanonicalId(pack, gameRaw.bagItem.itemId),
          quantity: Math.max(1, Math.floor(Number(gameRaw.bagItem.quantity))),
        }
      : null
  const rawRewardId =
    typeof gameRaw.rewardItemId === 'string'
      ? resolveCanonicalId(pack, gameRaw.rewardItemId)
      : null

  nextGame.errand = {
    stage,
    noticeRead: Boolean(gameRaw.noticeRead),
    walletYen: Number.isFinite(Number(gameRaw.walletYen))
      ? Math.max(0, Math.floor(Number(gameRaw.walletYen)))
      : 0,
    bagItem: rawBagItem,
    exchangeUnlocked: Boolean(gameRaw.exchangeUnlocked),
    rewardItemId: rawRewardId,
    completed: Boolean(gameRaw.completed),
  }

  if (rawRewardId) {
    nextGame.claimedRewardIds = [rawRewardId]
  }

  const mainQuestId = resolveCanonicalId(pack, String(v1Raw.questId || pack.quest.id))
  nextGame.activeQuestId = pack.quests.some((q) => q.id === mainQuestId)
    ? mainQuestId
    : pack.quest.id

  const completedActivities: string[] = []
  const changeActId = pack.quest.changeActivityId ?? pack.quest.changeCheck?.id
  const epilogueActId = pack.quest.epilogueActivityId ?? pack.quest.epilogueCheck?.id
  if (stage === 'delivered' || stage === 'completed') {
    if (changeActId) completedActivities.push(changeActId)
  }
  if (stage === 'completed') {
    if (epilogueActId) completedActivities.push(epilogueActId)
  }

  nextGame.quests[nextGame.activeQuestId] = {
    status:
      stage === 'completed'
        ? 'completed'
        : stage === 'arrived'
          ? 'not_started'
          : 'in_progress',
    completedActivities,
    completedCount: stage === 'completed' ? 1 : 0,
  }

  const legacyLearning: LegacyPhase1Learning =
    v1Raw.learning && typeof v1Raw.learning === 'object' ? v1Raw.learning : {}
  const learningHash = deterministicStringHash(JSON.stringify(legacyLearning))
  const sourceTag = `v1:${pack.id}:${stage}:${learningHash}`
  let nextLearning = importPhase1LearningObservation(
    currentLearning,
    pack,
    legacyLearning,
    sourceTag,
    now
  )
  nextLearning = reconcileProfileWithPackCompatibility(nextLearning, pack)

  return { ok: true, game: nextGame, learning: nextLearning }
}

function applyCompatibilityToV2Game(
  pack: SituationalPack,
  game: GameProgressState
): { game: GameProgressState; changed: boolean } {
  let changed = false
  const next = JSON.parse(JSON.stringify(game)) as GameProgressState

  if (next.packVersion !== pack.version) {
    next.packVersion = pack.version
    changed = true
  }

  if (next.errand.bagItem) {
    const canon = resolveCanonicalId(pack, next.errand.bagItem.itemId)
    if (canon !== next.errand.bagItem.itemId) {
      next.errand.bagItem.itemId = canon
      changed = true
    }
  }
  if (next.errand.rewardItemId) {
    const canon = resolveCanonicalId(pack, next.errand.rewardItemId)
    if (canon !== next.errand.rewardItemId) {
      next.errand.rewardItemId = canon
      changed = true
    }
  }
  next.claimedRewardIds = [
    ...new Set(
      next.claimedRewardIds.map((id) => {
        const canon = resolveCanonicalId(pack, id)
        if (canon !== id) changed = true
        return canon
      })
    ),
  ]

  return { game: next, changed }
}

/**
 * Pure copy-before-commit migration of a single save slot (E6, M6).
 * Never mutates caller objects or storage.
 */
export function migrateSaveSlotCopy(
  slot: SaveSlotRecord,
  pack: AnyContentPack,
  currentLearningProfile: LearningProfileState,
  now: string = new Date().toISOString()
): SlotMigrationResult {
  if (!slot || typeof slot !== 'object' || typeof slot.snapshot !== 'string') {
    return {
      ok: false,
      reason: 'corrupted',
      rawPreserved: true,
      error: 'Save slot missing snapshot string',
    }
  }

  let snapshot: Record<string, any>
  try {
    snapshot = JSON.parse(slot.snapshot)
  } catch (err: any) {
    return {
      ok: false,
      reason: 'corrupted',
      rawPreserved: true,
      error: `Malformed snapshot JSON: ${err?.message ?? err}`,
    }
  }

  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    return {
      ok: false,
      reason: 'corrupted',
      rawPreserved: true,
      error: 'Save snapshot is not an object',
    }
  }

  if (snapshot.cqPackId && String(snapshot.cqPackId) !== pack.id) {
    return {
      ok: false,
      reason: 'pack_mismatch',
      rawPreserved: true,
      error: `Snapshot belongs to pack "${snapshot.cqPackId}", expected "${pack.id}"`,
    }
  }

  let migratedFromSchema = pack.save.schemaVersion
  if (snapshot.cqSaveSchema !== undefined) {
    if (
      typeof snapshot.cqSaveSchema !== 'number' ||
      !Number.isInteger(snapshot.cqSaveSchema) ||
      snapshot.cqSaveSchema < 1
    ) {
      return {
        ok: false,
        reason: 'corrupted',
        rawPreserved: true,
        error: `Invalid cqSaveSchema "${String(snapshot.cqSaveSchema)}"`,
      }
    }
    if (snapshot.cqSaveSchema > pack.save.schemaVersion) {
      return {
        ok: false,
        reason: 'unsupported_future_version',
        foundVersion: snapshot.cqSaveSchema,
        rawPreserved: true,
        error: `Save schemaVersion ${snapshot.cqSaveSchema} > supported ${pack.save.schemaVersion}`,
      }
    }
    migratedFromSchema = snapshot.cqSaveSchema
  }

  let didMigrate = false
  const nextSlot: SaveSlotRecord = JSON.parse(JSON.stringify(slot))
  const nextSnapshot: Record<string, any> = JSON.parse(JSON.stringify(snapshot))
  let nextLearning: LearningProfileState = JSON.parse(
    JSON.stringify(currentLearningProfile)
  )

  // Map migration (retired/legacy map -> hub or replacement spawn)
  const slotMapRes = resolveMapTarget(pack, String(nextSlot.map ?? ''))
  const snapMapRes = resolveMapTarget(pack, String(nextSnapshot.map ?? ''))
  if (slotMapRes.isLegacyOrRetired || snapMapRes.isLegacyOrRetired) {
    const targetId =
      (slotMapRes.isLegacyOrRetired ? slotMapRes.targetMapId : snapMapRes.targetMapId) ||
      getHubMap(pack).tiledId
    const targetMap = pack.maps.find((m) => m.tiledId === targetId) ?? getHubMap(pack)
    nextSlot.map = targetMap.tiledId
    nextSnapshot.map = targetMap.tiledId
    nextSnapshot.x = targetMap.spawn.x
    nextSnapshot.y = targetMap.spawn.y
    didMigrate = true
  }

  // Situational / Japanese RPG domain state migration
  if (isSituationalPack(pack)) {
    const rawSit = nextSnapshot.variables?.[SITUATIONAL_STATE_VAR]
    if (rawSit !== undefined && rawSit !== null) {
      let parsedSit: Record<string, any>
      try {
        parsedSit = typeof rawSit === 'string' ? JSON.parse(rawSit) : rawSit
      } catch (err: any) {
        return {
          ok: false,
          reason: 'corrupted',
          rawPreserved: true,
          error: `Malformed ${SITUATIONAL_STATE_VAR} JSON: ${err?.message ?? err}`,
        }
      }
      if (!parsedSit || typeof parsedSit !== 'object' || Array.isArray(parsedSit)) {
        return {
          ok: false,
          reason: 'corrupted',
          rawPreserved: true,
          error: `${SITUATIONAL_STATE_VAR} is not an object`,
        }
      }
      if (parsedSit.packId && parsedSit.packId !== pack.id) {
        return {
          ok: false,
          reason: 'pack_mismatch',
          rawPreserved: true,
          error: `${SITUATIONAL_STATE_VAR} belongs to "${parsedSit.packId}"`,
        }
      }
      const sitVer = parsedSit.schemaVersion
      if (typeof sitVer !== 'number' || !Number.isInteger(sitVer) || sitVer < 1) {
        return {
          ok: false,
          reason: 'corrupted',
          rawPreserved: true,
          error: `Invalid ${SITUATIONAL_STATE_VAR}.schemaVersion "${String(sitVer)}"`,
        }
      }
      if (sitVer > CURRENT_GAME_STATE_SCHEMA_VERSION) {
        return {
          ok: false,
          reason: 'unsupported_future_version',
          foundVersion: sitVer,
          rawPreserved: true,
          error: `Game state schemaVersion ${sitVer} > supported ${CURRENT_GAME_STATE_SCHEMA_VERSION}`,
        }
      }

      if (sitVer === 1) {
        const v1Mig = migrateV1SituationalToV2(pack, parsedSit, nextLearning, now)
        if (!v1Mig.ok) return v1Mig
        nextSnapshot.variables = nextSnapshot.variables ?? {}
        nextSnapshot.variables[SITUATIONAL_STATE_VAR] = serializeGameState(v1Mig.game)
        nextLearning = v1Mig.learning
        migratedFromSchema = 1
        didMigrate = true
      } else {
        const v2Game = deserializeGameState(pack, parsedSit)
        if (!v2Game) {
          return {
            ok: false,
            reason: 'corrupted',
            rawPreserved: true,
            error: `Invalid v2 ${SITUATIONAL_STATE_VAR} payload`,
          }
        }
        const compatGame = applyCompatibilityToV2Game(pack, v2Game)
        if (compatGame.changed) didMigrate = true
        nextSnapshot.variables = nextSnapshot.variables ?? {}
        nextSnapshot.variables[SITUATIONAL_STATE_VAR] = serializeGameState(compatGame.game)
        nextLearning = reconcileProfileWithPackCompatibility(nextLearning, pack)
      }
    }
  }

  const targetScope =
    isSituationalPack(pack) && pack.save.isPrototype ? 'prototype' : 'standard'
  if (
    nextSnapshot.cqPackId !== pack.id ||
    nextSnapshot.cqSaveSchema !== pack.save.schemaVersion ||
    nextSnapshot.cqSaveScope !== targetScope
  ) {
    nextSnapshot.cqPackId = pack.id
    nextSnapshot.cqSaveSchema = pack.save.schemaVersion
    nextSnapshot.cqSaveScope = targetScope
    didMigrate = true
  }

  nextSlot.snapshot = JSON.stringify(nextSnapshot)

  return {
    ok: true,
    slot: nextSlot,
    learningProfile: nextLearning,
    migrated: didMigrate,
    migratedFromSchema,
  }
}

/**
 * Transactional copy-before-commit load & migration from StorageLike (E6, M6):
 * - Checks primary key first, then pack.save.legacyStorageKeys
 * - Never writes or deletes storage on corrupted or unknown future versions
 * - Validates copies before writing; rolls back on write failure
 */
export function loadAndMigrateSaveFromStorage(
  storage: StorageLike | null | undefined,
  pack: AnyContentPack,
  primaryKey: string,
  learningStore: LearningProfileStore = new LearningProfileStore(),
  index: number = 0,
  now: string = new Date().toISOString()
): StorageLoadMigrationResult {
  // Classic games own only their slot. Never let a blocked Sakura restore
  // hide their Continue option or let a classic migration roll it back.
  const usesProfile = isSituationalPack(pack)
  const learnRes = usesProfile
    ? learningStore.load(storage)
    : { ok: true as const, profile: createInitialLearningProfile(now) }
  if (!learnRes.ok) {
    return {
      ok: false,
      reason: learnRes.reason,
      foundVersion: learnRes.foundVersion,
      rawPreserved: true,
      error: learnRes.error,
    }
  }

  if (!storage) {
    return {
      ok: true,
      slot: null,
      learningProfile: learnRes.profile,
      migrated: false,
    }
  }

  const candidateKeys = [primaryKey]
  if (isSituationalPack(pack)) {
    for (const legacyKey of pack.save.legacyStorageKeys) {
      if (!candidateKeys.includes(legacyKey)) candidateKeys.push(legacyKey)
    }
  }

  let sourceKey: string | undefined
  let rawSlotsText: string | null = null
  for (const k of candidateKeys) {
    const val = storage.getItem(k)
    if (val != null) {
      sourceKey = k
      rawSlotsText = val
      break
    }
  }

  if (!sourceKey || rawSlotsText === null) {
    const reconciled = isSituationalPack(pack)
      ? reconcileProfileWithPackCompatibility(learnRes.profile, pack)
      : learnRes.profile
    return {
      ok: true,
      slot: null,
      learningProfile: reconciled,
      migrated: false,
    }
  }

  let slots: unknown
  try {
    slots = JSON.parse(rawSlotsText)
  } catch (err: any) {
    return {
      ok: false,
      reason: 'corrupted',
      rawPreserved: true,
      error: `Malformed JSON in "${sourceKey}": ${err?.message ?? err}`,
    }
  }

  if (!Array.isArray(slots)) {
    return {
      ok: false,
      reason: 'corrupted',
      rawPreserved: true,
      error: `Save storage "${sourceKey}" is not an array`,
    }
  }

  const slot = slots[index] as SaveSlotRecord | null | undefined
  if (!slot) {
    return {
      ok: true,
      slot: null,
      learningProfile: learnRes.profile,
      migrated: false,
      sourceKey,
    }
  }

  const migRes = migrateSaveSlotCopy(slot, pack, learnRes.profile, now)
  if (!migRes.ok) {
    return migRes
  }

  const needsWrite = migRes.migrated || sourceKey !== primaryKey
  if (needsWrite) {
    const nextSlots = [...slots]
    nextSlots[index] = migRes.slot
    const serializedSlots = JSON.stringify(nextSlots)
    const prevPrimaryRaw = storage.getItem(primaryKey)
    const prevLearningRaw = usesProfile ? storage.getItem(learningStore.key) : null

    if (isSituationalPack(pack)) {
      const saveLearn = learningStore.save(storage, migRes.learningProfile)
      if (!saveLearn.ok) {
        return {
          ok: false,
          reason: 'write_failed',
          rawPreserved: true,
          error: saveLearn.error,
        }
      }
    }

    try {
      storage.setItem(primaryKey, serializedSlots)
    } catch (err: any) {
      // Roll back learning profile if game save write failed
      try {
        if (usesProfile && prevLearningRaw !== null) {
          storage.setItem(learningStore.key, prevLearningRaw)
        } else if (usesProfile) {
          storage.removeItem?.(learningStore.key)
        }
        if (prevPrimaryRaw !== null) {
          storage.setItem(primaryKey, prevPrimaryRaw)
        }
      } catch {
        /* best-effort rollback */
      }
      return {
        ok: false,
        reason: 'write_failed',
        rawPreserved: true,
        error: err?.message ?? String(err),
      }
    }
  }

  return {
    ok: true,
    slot: migRes.slot,
    learningProfile: migRes.learningProfile,
    migrated: needsWrite,
    sourceKey,
  }
}
