import { z } from 'zod'
import type { SituationalPack } from '../../../packages/content'
import {
  CURRENT_LEARNING_SCHEMA_VERSION, LearningProfileStateSchema, createInitialLearningProfile,
  getBrowserStorage, type StorageLike,
} from './learning-profile'
import { migrateSaveSlotCopy } from './save-migration'
import { deserializeGameState, SITUATIONAL_STATE_VAR } from './situational-rules'
import { checksum, JOURNAL_KEY, readPair, replacePair, type Pair } from './backup-journal'

export const MAX_BACKUP_BYTES = 5 * 1024 * 1024
const envelope = z.object({
  format: z.literal('codequest-sakura'), version: z.literal(1), packId: z.literal('jp-sakura-village'),
  packVersion: z.string(), createdAt: z.string().datetime(), game: z.string(), learning: z.string(),
  checksum: z.string(),
}).strict()
type Failure = { ok: false; error: string }
export interface BackupPreview {
  readonly createdAt: string
  readonly evidenceCount: number
  readonly hasLocalGame: boolean
  readonly hasLocalLearning: boolean
}
type Plan = { before: Pair; next: readonly [string, string]; version: string; storage: StorageLike }
const plans = new WeakMap<BackupPreview, Plan>()

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('Invalid backup')
}

function bounded(raw: string) {
  check(typeof raw === 'string' && raw.length <= MAX_BACKUP_BYTES &&
    new TextEncoder().encode(raw).length <= MAX_BACKUP_BYTES)
}

// Bound nesting and fan-out before invoking schemas, deep copies or the engine.
function parse(raw: string) {
  bounded(raw)
  const result = JSON.parse(raw)
  let remaining = 200_000
  function visit(value: unknown, depth: number) {
    check(depth < 24 && --remaining >= 0)
    if (typeof value === 'number') check(Number.isFinite(value))
    if (!value || typeof value !== 'object') return
    if (Array.isArray(value)) check(value.length <= 20_000)
    for (const [key, child] of Object.entries(value)) {
      check(!['__proto__', 'prototype', 'constructor'].includes(key))
      visit(child, depth + 1)
    }
  }
  visit(result, 0)
  return result
}

// Compare shape as well as values: do not let defaults, coercion or unknown-key
// stripping quietly rewrite a future or damaged payload.
function same(a: any, b: any): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' ||
      Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b, k) && same(a[k], b[k]))
}

const slotSchema = z.object({
  level: z.number().optional(), exp: z.number().optional(), date: z.union([z.string(), z.number()]).optional(),
  label: z.string().optional(), map: z.string().optional(), snapshot: z.string(),
}).strict()
const snapshotKeys = new Set((
  '_name type x y z tint direction _speed graphics _graphicScale hitbox _gold animationName ' +
  'hpSignal spSignal _exp _level _class items equipments states skills _effects _through ' +
  '_throughOtherPlayer _throughEvent _pushable _frequency _frames componentsTop componentsBottom ' +
  'componentsCenter componentsLeft componentsRight _mass _paramsModifierSignal _parametersSignal ' +
  '_param _expCurveSignal variables events name speed canMove _canMove expCurve locale ' +
  'cqPackId cqSaveSchema cqSaveScope map'
).split(' '))

function validate(pair: Pair, pack: SituationalPack) {
  const [game, learning] = pair
  const raw = learning === null ? createInitialLearningProfile() : parse(learning)
  const profile = LearningProfileStateSchema.parse(raw)
  check(profile.schemaVersion === CURRENT_LEARNING_SCHEMA_VERSION && same(raw, profile))
  if (game !== null) {
    const [slot] = z.tuple([slotSchema]).parse(parse(game))
    const snap = parse(slot.snapshot)
    check(Object.keys(snap).every(k => snapshotKeys.has(k)))
    check(snap.cqPackId === pack.id && snap.cqSaveSchema === pack.save.schemaVersion &&
      snap.cqSaveScope === 'standard' && Number.isFinite(snap.x) && Number.isFinite(snap.y))
    for (const map of [snap.map, slot.map]) {
      check(map === undefined || pack.maps.some(m => map === m.tiledId || map === `map-${m.tiledId}`))
    }
    for (const k of ['items', 'equipments', 'states', 'skills', '_effects', 'graphics', '_frames']) {
      check(snap[k] === undefined || Array.isArray(snap[k]))
    }
    for (const k of ['name', '_name', 'locale', 'direction']) {
      check(snap[k] === undefined || typeof snap[k] === 'string')
    }
    check(Object.keys(snap.variables).every(k => k === SITUATIONAL_STATE_VAR ||
      (k === 'cq_pack_id' && snap.variables[k] === pack.id)))
    const state = parse(snap.variables[SITUATIONAL_STATE_VAR])
    const restored = deserializeGameState(pack, state)
    check(restored && same(state, restored) && pack.quests.some(q => q.id === restored.activeQuestId))
    // Only the purchase stage holds an item. A wrong purchase is valid:
    // Hanako can redirect the player to the shop for a refund.
    const { stage, bagItem } = restored.errand
    check((stage === 'item_bought') === (bagItem !== null))
    if (bagItem) {
      check(pack.items.some(i => i.forSale && i.id === bagItem.itemId) &&
        pack.quantityOptions.some(q => q.value === bagItem.quantity))
    }
    const pending = restored.pendingActivity
    if (pending) {
      check(pack.quests.some(q => q.id === pending.questId) &&
        pack.activities.some(a => a.id === pending.activityId) &&
        !restored.consumedActivityInstanceIds.includes(pending.activityInstanceId))
    }
    const result = migrateSaveSlotCopy(slot, pack, profile)
    check(result.ok && !result.migrated)
  }
  return profile.evidenceLog.length
}

function current(pack: SituationalPack, storage: StorageLike | null) {
  check(storage && pack.id === 'jp-sakura-village' && storage.getItem(JOURNAL_KEY) === null)
  const pair = readPair(storage)
  // Do not hide a legacy save by writing a new primary key over it.
  if (pair[0] === null) check(pack.save.legacyStorageKeys.every(k => storage.getItem(k) === null))
  validate(pair, pack)
  return pair
}

const protectedData: Failure = { ok: false, error: '本地存档或学习记录受保护，请检查版本、浏览器存储或刷新后重试。' }

export function exportBackup(pack: SituationalPack, storage = getBrowserStorage()):
  { ok: true; text: string } | Failure {
  try {
    const [game, learning] = current(pack, storage)
    if (!game || !learning) return { ok: false, error: '需要同时存在樱花村存档和学习记录才能导出。' }
    const data = { format: 'codequest-sakura', version: 1, packId: pack.id, packVersion: pack.version,
      createdAt: new Date().toISOString(), game, learning }
    const text = JSON.stringify({ ...data, checksum: checksum(JSON.stringify(data)) })
    bounded(text)
    return { ok: true, text }
  } catch {
    return protectedData
  }
}

export function previewBackup(text: string, pack: SituationalPack, storage = getBrowserStorage()):
  { ok: true; preview: BackupPreview } | Failure {
  try {
    const { checksum: digest, ...data } = envelope.parse(parse(text))
    check(data.packId === pack.id && data.packVersion === pack.version &&
      digest === checksum(JSON.stringify(data)))
    const next = [data.game, data.learning] as const
    const evidenceCount = validate(next, pack)
    if (!storage) return protectedData
    let before: Pair
    try { before = current(pack, storage) } catch { return protectedData }
    const preview = Object.freeze({ createdAt: data.createdAt, evidenceCount,
      hasLocalGame: before[0] !== null, hasLocalLearning: before[1] !== null })
    plans.set(preview, { before, next, version: pack.version, storage })
    return { ok: true, preview }
  } catch {
    return { ok: false, error: '备份损坏、过大或版本不兼容，未写入。' }
  }
}

export function applyBackup(preview: BackupPreview, pack: SituationalPack, storage = getBrowserStorage()):
  { ok: true } | Failure {
  const plan = plans.get(preview)
  plans.delete(preview)
  try {
    if (!storage || !plan || storage !== plan.storage || pack.version !== plan.version ||
        !same(current(pack, storage), plan.before)) {
      return { ok: false, error: '本地数据或预览已变化，请重新选择备份。' }
    }
    replacePair(storage, plan.before, plan.next)
    return { ok: true }
  } catch {
    return { ok: false, error: '恢复失败，请关闭其他标签页、检查存储空间并刷新以重试回滚。' }
  }
}
