import { recoverBackup, PROFILE_KEY } from './backup-journal'
import { z } from 'zod'
import {
  AbilityDimensionSchema,
  LearningEvidenceSchema,
  type AbilityDimension,
  type LearningEvidence,
  type ProgressiveLine,
  type SituationalPack,
} from '../../../packages/content'
import type { HelpLevel, LearningEvidenceDraft } from './pedagogy'

export const CURRENT_LEARNING_SCHEMA_VERSION = 1
export const LEARNING_PROFILE_STORAGE_KEY = PROFILE_KEY

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem?(key: string): void
}

export const MasteryBandSchema = z.enum([
  'unknown',
  'exposed',
  'practicing',
  'reinforced',
])
export type MasteryBand = z.infer<typeof MasteryBandSchema>

export const KnowledgePointRecordSchema = z.object({
  id: z.string().min(1),
  packId: z.string().min(1),
  ability: AbilityDimensionSchema,
  exposureCount: z.number().int().nonnegative().default(0),
  assistedCorrectCount: z.number().int().nonnegative().default(0),
  independentCorrectCount: z.number().int().nonnegative().default(0),
  spacedRecallCount: z.number().int().nonnegative().default(0),
  transferCount: z.number().int().nonnegative().default(0),
  incorrectCount: z.number().int().nonnegative().default(0),
  lastActivityRevision: z.number().int().nonnegative().default(1),
  lastEvidenceAt: z.string().nullable().default(null),
  needsReevaluation: z.boolean().default(false),
  masteryBand: MasteryBandSchema.default('unknown'),
})
export type KnowledgePointRecord = z.infer<typeof KnowledgePointRecordSchema>

export const AbilitySummarySchema = z.object({
  exposureCount: z.number().int().nonnegative().default(0),
  assistedCorrectCount: z.number().int().nonnegative().default(0),
  independentCorrectCount: z.number().int().nonnegative().default(0),
  spacedRecallCount: z.number().int().nonnegative().default(0),
  transferCount: z.number().int().nonnegative().default(0),
  incorrectCount: z.number().int().nonnegative().default(0),
})
export type AbilitySummary = z.infer<typeof AbilitySummarySchema>

export const LearningProfileStateSchema = z.object({
  schemaVersion: z.number().int().positive(),
  updatedAt: z.string().min(1),
  migratedSources: z.array(z.string()).default([]),
  knowledgePoints: z.record(z.string(), KnowledgePointRecordSchema).default({}),
  byAbility: z.record(z.string(), AbilitySummarySchema).default({}),
  helpOpenedByPack: z
    .record(
      z.string(),
      z.record(z.string(), z.array(z.enum(['kana', 'vocab', 'grammar', 'translation'])))
    )
    .default({}),
  evidenceLog: z.array(LearningEvidenceSchema).default([]),
  refundCountsByPack: z.record(z.string(), z.number().int().nonnegative()).default({}),
})
export type LearningProfileState = z.infer<typeof LearningProfileStateSchema>

function cloneProfile(profile: LearningProfileState): LearningProfileState {
  return JSON.parse(JSON.stringify(profile)) as LearningProfileState
}

function deterministicEvidenceId(dedupeKey: string, index: number): string {
  let hash = 2166136261
  for (let i = 0; i < dedupeKey.length; i++) {
    hash ^= dedupeKey.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return `ev-${(hash >>> 0).toString(16)}-${index}`
}

function computeMasteryBand(rec: KnowledgePointRecord): MasteryBand {
  const strongSuccesses =
    rec.independentCorrectCount + rec.spacedRecallCount + rec.transferCount
  if (
    strongSuccesses >= 2 &&
    (rec.spacedRecallCount >= 1 || rec.transferCount >= 1 || rec.independentCorrectCount >= 2)
  ) {
    return 'reinforced'
  }
  if (
    rec.assistedCorrectCount > 0 ||
    rec.independentCorrectCount > 0 ||
    rec.incorrectCount > 0 ||
    rec.spacedRecallCount > 0 ||
    rec.transferCount > 0
  ) {
    return 'practicing'
  }
  if (rec.exposureCount > 0) return 'exposed'
  return 'unknown'
}

export function createInitialLearningProfile(
  now: string = new Date().toISOString()
): LearningProfileState {
  return {
    schemaVersion: CURRENT_LEARNING_SCHEMA_VERSION,
    updatedAt: now,
    migratedSources: [],
    knowledgePoints: {},
    byAbility: {},
    helpOpenedByPack: {},
    evidenceLog: [],
    refundCountsByPack: {},
  }
}

export function applyEvidenceToProfile(
  profile: LearningProfileState,
  draft: LearningEvidenceDraft,
  migratedFromVersion?: number
): { profile: LearningProfileState; added: boolean } {
  if (profile.evidenceLog.some((e) => e.dedupeKey === draft.dedupeKey)) {
    return { profile, added: false }
  }

  const next = cloneProfile(profile)
  const evidence: LearningEvidence = {
    evidenceId: deterministicEvidenceId(draft.dedupeKey, next.evidenceLog.length + 1),
    dedupeKey: draft.dedupeKey,
    packId: draft.packId,
    packVersion: draft.packVersion,
    activityId: draft.activityId,
    activityInstanceId: draft.activityInstanceId,
    activityRevision: draft.activityRevision,
    knowledgePointIds: [...draft.knowledgePointIds],
    ability: draft.ability,
    evidenceKind: draft.evidenceKind,
    helpUsed: [...draft.helpUsed],
    outcome: draft.outcome,
    timestamp: draft.timestamp,
    ...(draft.rawInput !== undefined ? { rawInput: draft.rawInput } : {}),
    ...(draft.normalizedInput !== undefined ? { normalizedInput: draft.normalizedInput } : {}),
    ...(draft.audioStatus ? { audioStatus: draft.audioStatus } : {}),
    ...(draft.detail !== undefined ? { detail: draft.detail } : {}),
    ...(migratedFromVersion !== undefined ? { migratedFromVersion } : {}),
  }

  next.evidenceLog.push(evidence)
  next.updatedAt = draft.timestamp

  const abilityBucket: AbilitySummary = next.byAbility[draft.ability] ?? {
    exposureCount: 0,
    assistedCorrectCount: 0,
    independentCorrectCount: 0,
    spacedRecallCount: 0,
    transferCount: 0,
    incorrectCount: 0,
  }
  incrementBucket(abilityBucket, draft.evidenceKind)
  next.byAbility[draft.ability] = abilityBucket

  for (const kpId of draft.knowledgePointIds) {
    const rec: KnowledgePointRecord = next.knowledgePoints[kpId] ?? {
      id: kpId,
      packId: draft.packId,
      ability: draft.ability,
      exposureCount: 0,
      assistedCorrectCount: 0,
      independentCorrectCount: 0,
      spacedRecallCount: 0,
      transferCount: 0,
      incorrectCount: 0,
      lastActivityRevision: draft.activityRevision,
      lastEvidenceAt: null,
      needsReevaluation: false,
      masteryBand: 'unknown',
    }
    incrementBucket(rec, draft.evidenceKind)
    if (draft.activityRevision >= rec.lastActivityRevision) {
      rec.lastActivityRevision = draft.activityRevision
      if (draft.outcome !== 'exposure') {
        rec.needsReevaluation = false
      }
    }
    rec.lastEvidenceAt = draft.timestamp
    rec.masteryBand = computeMasteryBand(rec)
    next.knowledgePoints[kpId] = rec
  }

  return { profile: next, added: true }
}

function incrementBucket(bucket: AbilitySummary, kind: LearningEvidence['evidenceKind']): void {
  if (kind === 'exposure') bucket.exposureCount += 1
  else if (kind === 'assisted_correct') bucket.assistedCorrectCount += 1
  else if (kind === 'independent_correct') bucket.independentCorrectCount += 1
  else if (kind === 'spaced_recall') bucket.spacedRecallCount += 1
  else if (kind === 'transfer') bucket.transferCount += 1
  else if (kind === 'incorrect') bucket.incorrectCount += 1
}

export function applyExposureToProfile(
  profile: LearningProfileState,
  pack: SituationalPack,
  sceneKey: string,
  lines: ProgressiveLine[],
  now: string = new Date().toISOString()
): LearningProfileState {
  let current = profile
  for (const line of lines) {
    const firstKp = pack.knowledgePoints.find((kp) =>
      line.knowledgePointIds.includes(kp.id)
    )
    const ability: AbilityDimension = firstKp?.category ?? 'reading'
    const res = applyEvidenceToProfile(current, {
      dedupeKey: `${pack.id}::exposure::${sceneKey}::${line.id}`,
      packId: pack.id,
      packVersion: pack.version,
      activityId: `scene.${sceneKey}`,
      activityInstanceId: `${sceneKey}:${line.id}`,
      activityRevision: 1,
      knowledgePointIds: [...line.knowledgePointIds],
      ability,
      evidenceKind: 'exposure',
      helpUsed: [],
      outcome: 'exposure',
      timestamp: now,
      detail: line.id,
    })
    current = res.profile
  }
  return current
}

export function applyHelpUsageToProfile(
  profile: LearningProfileState,
  packId: string,
  sceneKey: string,
  level: HelpLevel,
  now: string = new Date().toISOString()
): LearningProfileState {
  if (!sceneKey) return profile
  const next = cloneProfile(profile)
  const packMap = next.helpOpenedByPack[packId] ?? {}
  const existing = new Set<HelpLevel>(packMap[sceneKey] ?? [])
  if (existing.has(level)) return profile
  existing.add(level)
  packMap[sceneKey] = [...existing]
  next.helpOpenedByPack[packId] = packMap
  next.updatedAt = now
  return next
}

export function recordRefundInProfile(
  profile: LearningProfileState,
  packId: string,
  now: string = new Date().toISOString()
): LearningProfileState {
  const next = cloneProfile(profile)
  next.refundCountsByPack[packId] = (next.refundCountsByPack[packId] ?? 0) + 1
  next.updatedAt = now
  return next
}

export function resolveCanonicalId(
  pack: SituationalPack,
  id: string
): string {
  let current = id
  const visited = new Set<string>()
  while (!visited.has(current)) {
    visited.add(current)
    const alias = pack.compatibility.idAliases[current]
    if (alias) {
      current = alias
      continue
    }
    const retired = pack.compatibility.retiredIds[current]
    if (retired) {
      current = retired
      continue
    }
    break
  }
  return current
}

/**
 * Reconciles a learning profile against pack revisions/retirements without
 * rewriting or deleting historical evidenceLog entries (E6, P7, M6).
 */
export function reconcileProfileWithPackCompatibility(
  profile: LearningProfileState,
  pack: SituationalPack
): LearningProfileState {
  const next = cloneProfile(profile)

  for (const rev of pack.compatibility.revisions) {
    if (!rev.requiresReevaluation) continue
    const canonicalTarget = resolveCanonicalId(pack, rev.targetId)

    const kpRec = next.knowledgePoints[canonicalTarget] ?? next.knowledgePoints[rev.targetId]
    if (kpRec && kpRec.lastActivityRevision < rev.revision) {
      kpRec.needsReevaluation = true
    }

    const act = pack.activities.find(
      (a) => a.id === canonicalTarget || a.id === rev.targetId
    )
    if (act) {
      for (const kpId of act.knowledgePointIds) {
        const rec = next.knowledgePoints[kpId]
        if (rec && rec.lastActivityRevision < rev.revision) {
          rec.needsReevaluation = true
        }
      }
    }
  }

  return next
}

export type LegacyPhase1Learning = {
  knowledgePointsSeen?: string[]
  helpOpened?: Record<string, string[]>
  misunderstandings?: Array<{ kind?: string; detail?: string }>
  purchaseHistory?: Array<{ itemId?: string; quantity?: number; totalYen?: number }>
  refundCount?: number
}

/**
 * Losslessly & idempotently imports Phase 1 v1 learning observations into the
 * independent LearningProfileState (M6).
 */
export function importPhase1LearningObservation(
  profile: LearningProfileState,
  pack: SituationalPack,
  legacy: LegacyPhase1Learning,
  sourceTag: string,
  now: string = new Date().toISOString()
): LearningProfileState {
  if (profile.migratedSources.includes(sourceTag)) {
    return profile
  }
  let current = cloneProfile(profile)

  for (const rawKpId of legacy.knowledgePointsSeen ?? []) {
    const kpId = resolveCanonicalId(pack, String(rawKpId))
    const kpMeta = pack.knowledgePoints.find((k) => k.id === kpId)
    current = applyEvidenceToProfile(
      current,
      {
        dedupeKey: `${pack.id}::v1-mig::${sourceTag}::exposure::${kpId}`,
        packId: pack.id,
        packVersion: pack.version,
        activityId: 'legacy.phase1.observation',
        activityInstanceId: `v1-exposure-${kpId}`,
        activityRevision: 1,
        knowledgePointIds: [kpId],
        ability: kpMeta?.category ?? 'reading',
        evidenceKind: 'exposure',
        helpUsed: [],
        outcome: 'exposure',
        timestamp: now,
      },
      1
    ).profile
  }

  if (legacy.helpOpened && typeof legacy.helpOpened === 'object') {
    for (const [sceneKey, levels] of Object.entries(legacy.helpOpened)) {
      if (!Array.isArray(levels)) continue
      for (const lvl of levels) {
        if (
          lvl === 'kana' ||
          lvl === 'vocab' ||
          lvl === 'grammar' ||
          lvl === 'translation'
        ) {
          current = applyHelpUsageToProfile(current, pack.id, sceneKey, lvl, now)
        }
      }
    }
  }

  for (const [idx, m] of (legacy.misunderstandings ?? []).entries()) {
    const kind = String(m?.kind || 'wrong_item')
    const kpIds =
      kind === 'wrong_change'
        ? ['jp.n5.vocab.price-change']
        : kind === 'wrong_epilogue'
          ? ['jp.n5.pragmatics.greeting']
          : kind === 'wrong_quantity'
            ? ['jp.n5.counter.tsu']
            : ['jp.n5.vocab.ringo']
    current = applyEvidenceToProfile(
      current,
      {
        dedupeKey: `${pack.id}::v1-mig::${sourceTag}::misunderstanding::${idx}::${kind}`,
        packId: pack.id,
        packVersion: pack.version,
        activityId: `legacy.phase1.${kind}`,
        activityInstanceId: `v1-misunderstanding-${idx}`,
        activityRevision: 1,
        knowledgePointIds: kpIds,
        ability: kind === 'wrong_epilogue' ? 'pragmatics' : 'vocab',
        evidenceKind: 'incorrect',
        helpUsed: [],
        outcome: 'incorrect',
        timestamp: now,
        detail: String(m?.detail || ''),
      },
      1
    ).profile
  }

  for (const [idx, p] of (legacy.purchaseHistory ?? []).entries()) {
    const itemId = String(p?.itemId || '')
    const qty = Number(p?.quantity || 0)
    const isMatch =
      itemId === pack.quest.targetItemId && qty === pack.quest.targetQuantity
    current = applyEvidenceToProfile(
      current,
      {
        dedupeKey: `${pack.id}::v1-mig::${sourceTag}::purchase::${idx}::${itemId}x${qty}`,
        packId: pack.id,
        packVersion: pack.version,
        activityId: 'act.sakura.shop-order',
        activityInstanceId: `v1-purchase-${idx}`,
        activityRevision: 1,
        knowledgePointIds: ['jp.n5.vocab.ringo', 'jp.n5.counter.tsu'],
        ability: 'vocab',
        evidenceKind: isMatch ? 'independent_correct' : 'incorrect',
        helpUsed: [],
        outcome: isMatch ? 'correct' : 'incorrect',
        timestamp: now,
        detail: `${itemId}x${qty}`,
      },
      1
    ).profile
  }

  if (typeof legacy.refundCount === 'number' && legacy.refundCount > 0) {
    const next = cloneProfile(current)
    next.refundCountsByPack[pack.id] = Math.max(
      next.refundCountsByPack[pack.id] ?? 0,
      Math.floor(legacy.refundCount)
    )
    current = next
  }

  const finalProfile = cloneProfile(current)
  finalProfile.migratedSources.push(sourceTag)
  return finalProfile
}

export function summarizeLearningProfileForPack(
  pack: SituationalPack,
  profile: LearningProfileState
) {
  const packKpIds = new Set(pack.knowledgePoints.map((k) => k.id))
  const seenKps = Object.values(profile.knowledgePoints).filter(
    (rec) => rec.packId === pack.id || packKpIds.has(rec.id)
  )
  const packEvidence = profile.evidenceLog.filter((e) => e.packId === pack.id)
  // One order submission can demonstrate multiple abilities, but it is one attempt.
  const correctAttempts = (kind: 'independent_correct' | 'assisted_correct') =>
    new Set(packEvidence.filter((e) => e.evidenceKind === kind)
      .map((e) => e.audioStatus ? e.activityInstanceId : e.evidenceId)).size
  const helpMap = profile.helpOpenedByPack[pack.id] ?? {}
  const helpToggleCount = Object.values(helpMap).reduce(
    (sum, lvls) => sum + lvls.length,
    0
  )

  return {
    knowledgePointsSeenCount: seenKps.length,
    knowledgePointsTotal: pack.knowledgePoints.filter((k) => k.status !== 'retired').length,
    totalEvidenceCount: packEvidence.length,
    // Repeated orders can emit multiple transfer rows for the same new context.
    // Count distinct activities, not attempts or presumed mastery.
    transferActivityCount: new Set(packEvidence.filter(e => e.evidenceKind === 'transfer')
      .map(e => e.activityId)).size,
    independentCorrectCount: correctAttempts('independent_correct'),
    assistedCorrectCount: correctAttempts('assisted_correct'),
    spacedRecallCount: packEvidence.filter(
      (e) => e.evidenceKind === 'spaced_recall'
    ).length,
    incorrectCount: packEvidence.filter((e) => e.outcome === 'incorrect').length,
    helpToggleCount,
    refundCount: profile.refundCountsByPack[pack.id] ?? 0,
    needsReevaluationCount: seenKps.filter((k) => k.needsReevaluation).length,
  }
}

export type LearningProfileLoadResult =
  | { ok: true; profile: LearningProfileState; isNew: boolean }
  | {
      ok: false
      reason: 'corrupted' | 'unsupported_future_version'
      foundVersion?: number
      rawPreserved: true
      error: string
    }

export type LearningProfileSaveResult =
  | { ok: true }
  | {
      ok: false
      reason: 'invalid_profile' | 'write_failed'
      previousPreserved: true
      error: string
    }

export class LearningProfileStore {
  readonly key: string

  constructor(key: string = LEARNING_PROFILE_STORAGE_KEY) {
    this.key = key
  }

  load(storage: StorageLike | null | undefined): LearningProfileLoadResult {
    if (!storage) {
      return { ok: true, profile: createInitialLearningProfile(), isNew: true }
    }
    // The game load and save paths also enter here before reading a slot.
    if (!recoverBackup(storage)) return {
      ok: false, reason: "corrupted", rawPreserved: true,
      error: "上次恢复尚未完成，请关闭其他标签页、检查存储空间并刷新。",
    }
    const raw = storage.getItem(this.key)
    if (raw == null) {
      return { ok: true, profile: createInitialLearningProfile(), isNew: true }
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch (err: any) {
      return {
        ok: false,
        reason: 'corrupted',
        rawPreserved: true,
        error: `Malformed JSON in ${this.key}: ${err?.message ?? err}`,
      }
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        reason: 'corrupted',
        rawPreserved: true,
        error: `Learning profile in ${this.key} is not an object`,
      }
    }

    const version = (parsed as { schemaVersion?: unknown }).schemaVersion
    if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
      return {
        ok: false,
        reason: 'corrupted',
        rawPreserved: true,
        error: `Invalid schemaVersion "${String(version)}" in ${this.key}`,
      }
    }

    if (version > CURRENT_LEARNING_SCHEMA_VERSION) {
      return {
        ok: false,
        reason: 'unsupported_future_version',
        foundVersion: version,
        rawPreserved: true,
        error: `Learning profile schemaVersion ${version} > supported ${CURRENT_LEARNING_SCHEMA_VERSION}`,
      }
    }

    const checked = LearningProfileStateSchema.safeParse(parsed)
    if (!checked.success) {
      return {
        ok: false,
        reason: 'corrupted',
        rawPreserved: true,
        error: checked.error.message,
      }
    }

    return { ok: true, profile: checked.data, isNew: false }
  }

  save(
    storage: StorageLike | null | undefined,
    nextState: LearningProfileState
  ): LearningProfileSaveResult {
    const copy = cloneProfile(nextState)
    const checked = LearningProfileStateSchema.safeParse(copy)
    if (!checked.success) {
      return {
        ok: false,
        reason: 'invalid_profile',
        previousPreserved: true,
        error: checked.error.message,
      }
    }

    if (!storage) {
      return { ok: true }
    }

    // Exposure and help events may follow a failed load and an in-memory
    // fallback profile. Never let that fallback replace unreadable history.
    const prior = this.load(storage)
    if (!prior.ok) {
      return { ok: false, reason: 'write_failed', previousPreserved: true, error: prior.error }
    }
    const prevRaw = storage.getItem(this.key)
    const serialized = JSON.stringify(checked.data)
    try {
      storage.setItem(this.key, serialized)
      return { ok: true }
    } catch (err: any) {
      try {
        if (prevRaw !== null) {
          storage.setItem(this.key, prevRaw)
        }
      } catch {
        /* previous raw was never overwritten if setItem threw */
      }
      return {
        ok: false,
        reason: 'write_failed',
        previousPreserved: true,
        error: err?.message ?? String(err),
      }
    }
  }
}

export function getBrowserStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return (globalThis as unknown as { localStorage: StorageLike }).localStorage
    }
  } catch {
    /* ignore */
  }
  return null
}
