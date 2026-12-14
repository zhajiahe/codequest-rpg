import type { StorageLike } from './learning-profile'

export const GAME_KEY = 'codequest-save-jp-sakura-village'
export const PROFILE_KEY = 'codequest-learning-profile'
export const JOURNAL_KEY = 'codequest-sakura-restore-v1'
const keys = [GAME_KEY, PROFILE_KEY] as const
export type Pair = readonly [string | null, string | null]

export function readPair(storage: StorageLike): Pair {
  return [storage.getItem(GAME_KEY), storage.getItem(PROFILE_KEY)]
}

// Accidental corruption check only, not authentication or anti-cheat.
export function checksum(value: string) {
  let hash = 2166136261
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619)
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function verify(ok: boolean) {
  if (!ok) throw new Error('存储发生变化，已停止恢复。')
}

// A journal is uncommitted until removal. Only roll back our own writes,
// never an unrelated value from another tab. No compare-and-swap exists in
// localStorage; close other tabs before applying a backup.
export function recoverBackup(storage: StorageLike): boolean {
  try {
    const raw = storage.getItem(JOURNAL_KEY)
    if (raw === null) return true
    verify(raw.length <= 24 * 1024 * 1024 && checksum(raw.slice(8)) === raw.slice(0, 8))
    const [before, next] = JSON.parse(raw.slice(8))
    for (const pair of [before, next]) {
      verify(Array.isArray(pair) && pair.length === 2 &&
        pair.every(v => typeof v === 'string' || (pair === before && v === null)))
    }
    const values = readPair(storage)
    verify(keys.every((_, i) => values[i] === before[i] || values[i] === next[i]))
    for (const i of [1, 0]) {
      if (values[i] === before[i]) continue
      verify(storage.getItem(JOURNAL_KEY) === raw && storage.getItem(keys[i]) === next[i])
      if (before[i] === null) storage.removeItem!(keys[i])
      else storage.setItem(keys[i], before[i])
    }
    verify(storage.getItem(JOURNAL_KEY) === raw && readPair(storage).every((v, i) => v === before[i]))
    storage.removeItem!(JOURNAL_KEY)
    return storage.getItem(JOURNAL_KEY) === null
  } catch {
    return false
  }
}

export function replacePair(storage: StorageLike, before: Pair, next: readonly [string, string]) {
  const payload = JSON.stringify([before, next])
  verify(payload.length <= 24 * 1024 * 1024 && !!storage.removeItem && storage.getItem(JOURNAL_KEY) === null)
  const raw = checksum(payload) + payload
  storage.setItem(JOURNAL_KEY, raw)
  try {
    for (let i = 0; i <= keys.length; i++) {
      verify(storage.getItem(JOURNAL_KEY) === raw &&
        readPair(storage).every((v, j) => v === (j < i ? next[j] : before[j])))
      if (i < keys.length) storage.setItem(keys[i], next[i])
    }
    storage.removeItem!(JOURNAL_KEY)
    verify(storage.getItem(JOURNAL_KEY) === null)
  } catch {
    if (storage.getItem(JOURNAL_KEY) === raw) recoverBackup(storage)
    throw new Error('恢复失败')
  }
}
