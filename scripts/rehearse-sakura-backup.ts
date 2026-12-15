// Offline review only: no writes to browser, active content, source backup or disk.
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { validateSituationalPack, jpSakuraVillagePackRaw } from '../packages/content'
import { stage } from './content-updates'
import { applyBackup, exportBackup, previewBackup, MAX_BACKUP_BYTES } from '../src/modules/codequest-core/backup'
import { GAME_KEY, PROFILE_KEY } from '../src/modules/codequest-core/backup-journal'
import { loadAndMigrateSaveFromStorage } from '../src/modules/codequest-core/save-migration'
import { deserializeGameState, SITUATIONAL_STATE_VAR } from '../src/modules/codequest-core/situational-rules'

function memory() {
  const values = new Map<string, string>()
  return {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => { values.set(k, v) },
    removeItem: (k: string) => { values.delete(k) },
  }
}

const base = validateSituationalPack(jpSakuraVillagePackRaw)
// Only the registered additive update, never a target specified by a backup.
const candidate = stage(base, JSON.parse(readFileSync(
  new URL('../content-updates/jp-sakura-village/01.json', import.meta.url), 'utf8')))
export const target = candidate.pack

function requireValid(ok: unknown): asserts ok {
  if (!ok) throw new Error('Incompatible Sakura backup')
}

export function rehearseBackup(text: string) {
  requireValid(base.version === '2.3.0' && target.version === '2.4.0')
  const scratch = memory()
  const old = previewBackup(text, base, scratch)
  requireValid(old.ok && applyBackup(old.preview, base, scratch).ok)
  const profile = scratch.getItem(PROFILE_KEY)
  const migration = loadAndMigrateSaveFromStorage(scratch, target, GAME_KEY)
  requireValid(migration.ok && migration.migrated && migration.slot)
  // For this additive-only update even the exact profile bytes must survive.
  if (scratch.getItem(PROFILE_KEY) !== profile) {
    requireValid(profile && JSON.stringify(JSON.parse(profile)) === scratch.getItem(PROFILE_KEY))
    scratch.setItem(PROFILE_KEY, profile)
  }
  const upgraded = exportBackup(target, scratch)
  requireValid(upgraded.ok)
  const destination = memory()
  const check = previewBackup(upgraded.text, target, destination)
  requireValid(check.ok && applyBackup(check.preview, target, destination).ok)
  const loaded = loadAndMigrateSaveFromStorage(destination, target, GAME_KEY)
  requireValid(loaded.ok && loaded.slot &&
    destination.getItem(PROFILE_KEY) === scratch.getItem(PROFILE_KEY))
  const state = deserializeGameState(target, JSON.parse(loaded.slot.snapshot).variables[SITUATIONAL_STATE_VAR])
  requireValid(state && state.packVersion === target.version)
  return { state, upgraded: upgraded.text, pending: candidate.pending }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    let size = 0
    const chunks: Buffer[] = []
    for await (const chunk of process.stdin) {
      size += chunk.length
      requireValid(size <= MAX_BACKUP_BYTES)
      chunks.push(chunk)
    }
    const result = rehearseBackup(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)))
    console.log('Sakura 2.3.0 -> 2.4.0: restored in memory only; pending:', result.pending.join(', '))
  } catch {
    console.error('Sakura rehearsal failed. No backup written.')
    process.exitCode = 1
  }
}
