import type { SaveSlotMeta } from '@rpgjs/common'
import {
  LocalStorageSaveStorageStrategy,
  type RpgPlayer,
} from '@rpgjs/server'
import { isSituationalPack } from '../../../packages/content'
import { getAnyPack, getSaveStorageKey } from './pack'
import {
  LearningProfileStore,
  getBrowserStorage,
} from './learning-profile'
import {
  loadAndMigrateSaveFromStorage,
  type SaveMigrationDiagnostic,
} from './save-migration'

const lastLoadDiagnostics = new Map<string, SaveMigrationDiagnostic>()
const sharedLearningStore = new LearningProfileStore()

export function getLastSaveLoadDiagnostic(
  packId: string
): SaveMigrationDiagnostic | null {
  return lastLoadDiagnostics.get(packId) ?? null
}

export function clearLastSaveLoadDiagnostic(packId: string): void {
  lastLoadDiagnostics.delete(packId)
}

/**
 * Copy-before-commit save storage strategy (E2, E6, M6):
 * - Separates game saves per pack key and delegates learning state to LearningProfileStore
 * - Migrates legacy maps, legacy storage keys, and v1 saves safely on copies before writing
 * - Preserves raw corrupted or unknown future-version saves without overwriting them
 */
export class CodequestSaveStorageStrategy extends LocalStorageSaveStorageStrategy {
  async save(
    player: RpgPlayer,
    index: number,
    snapshot: string,
    meta: SaveSlotMeta
  ): Promise<void> {
    const pack = getAnyPack()
    const storageKey = getSaveStorageKey(pack.id)
    try {
      const parsed = JSON.parse(snapshot)
      if (parsed && typeof parsed === 'object') {
        parsed.cqPackId = pack.id
        parsed.cqSaveSchema = pack.save.schemaVersion
        parsed.cqSaveScope =
          isSituationalPack(pack) && pack.save.isPrototype
            ? 'prototype'
            : 'standard'
        snapshot = JSON.stringify(parsed)
      }
    } catch {
      // Preserve RPGJS behavior if a custom serializer supplied opaque data.
    }

    const storage = getBrowserStorage()
    if (storage) {
      let slots: any[] = []
      try {
        const raw = storage.getItem(storageKey)
        if (raw) {
          const parsed = JSON.parse(raw)
          if (Array.isArray(parsed)) slots = parsed
        }
      } catch {
        slots = []
      }
      slots[index] = {
        ...(slots[index] ?? {}),
        ...meta,
        label: meta.label ?? pack.topic,
        snapshot,
      }
      storage.setItem(storageKey, JSON.stringify(slots))
      clearLastSaveLoadDiagnostic(pack.id)
      return
    }

    await super.save(player, index, snapshot, {
      ...meta,
      label: meta.label ?? pack.topic,
    })
  }

  async get(player: RpgPlayer, index: number) {
    const pack = getAnyPack()
    const storageKey = getSaveStorageKey(pack.id)
    const storage = getBrowserStorage()

    if (storage) {
      const res = loadAndMigrateSaveFromStorage(
        storage,
        pack,
        storageKey,
        sharedLearningStore,
        index
      )
      if (!res.ok) {
        lastLoadDiagnostics.set(pack.id, res)
        console.warn(`[codequest] save load rejected (${res.reason}): ${res.error}`)
        return null
      }
      clearLastSaveLoadDiagnostic(pack.id)
      if (!res.slot) return null
      try {
        const snap = JSON.parse(res.slot.snapshot)
        const { map: _savedMap, ...runtimeSnapshot } = snap
        return { ...res.slot, snapshot: JSON.stringify(runtimeSnapshot) }
      } catch {
        return res.slot
      }
    }

    const slot = await super.get(player, index)
    if (!slot?.snapshot) return slot
    try {
      const snap = JSON.parse(slot.snapshot)
      const { map: _savedMap, ...runtimeSnapshot } = snap
      return { ...slot, snapshot: JSON.stringify(runtimeSnapshot) }
    } catch {
      return slot
    }
  }
}
