import type { SaveSlotMeta } from '@rpgjs/common'
import {
  LocalStorageSaveStorageStrategy,
  type RpgPlayer,
} from '@rpgjs/server'
import { isSituationalPack } from '../../../packages/content'
import { getAnyPack, getHubMap } from './pack'

function mapId(value: unknown): string {
  return String(value ?? '').replace(/^map-/, '')
}

/**
 * Migrates retired map IDs / pack metadata before RPGJS applies the snapshot.
 * Legacy hub ids (e.g. simplemap → go-basics hub) come from pack.save.legacyMapIds.
 * Keeps the initial hub scene mounted and avoids the same-map Tilemap race that
 * occurs when migration is attempted after player.load().
 */
export class CodequestSaveStorageStrategy extends LocalStorageSaveStorageStrategy {
  async save(
    player: RpgPlayer,
    index: number,
    snapshot: string,
    meta: SaveSlotMeta
  ): Promise<void> {
    const pack = getAnyPack()
    try {
      const parsed = JSON.parse(snapshot)
      if (parsed && typeof parsed === 'object') {
        parsed.cqPackId = pack.id
        parsed.cqSaveSchema = pack.save.schemaVersion
        parsed.cqSaveScope = isSituationalPack(pack) && pack.save.isPrototype ? 'prototype' : 'standard'
        snapshot = JSON.stringify(parsed)
      }
    } catch {
      // Preserve RPGJS behavior if a custom serializer supplied opaque data.
    }
    await super.save(player, index, snapshot, {
      ...meta,
      label: meta.label ?? pack.topic,
    })
  }

  async get(player: RpgPlayer, index: number) {
    const slot = await super.get(player, index)
    if (!slot?.snapshot) return slot

    try {
      const pack = getAnyPack()
      const legacyIds = new Set(pack.save.legacyMapIds)
      const snapshot = JSON.parse(slot.snapshot)

      // A storage key can be shared when ?pack= switches at runtime. Never
      // hydrate one topic's variables, map, or difficulty into another pack.
      if (
        snapshot?.cqPackId &&
        String(snapshot.cqPackId) !== pack.id
      ) {
        console.warn(
          `[codequest] ignored save for pack "${snapshot.cqPackId}" while "${pack.id}" is active`
        )
        return null
      }

      // Namespace metadata for future multi-topic migrations.
      if (snapshot && typeof snapshot === 'object') {
        snapshot.cqPackId = snapshot.cqPackId ?? pack.id
        snapshot.cqSaveSchema = snapshot.cqSaveSchema ?? pack.save.schemaVersion
      }

      const hasLegacyMap = [slot.map, snapshot?.map]
        .map(mapId)
        .some((id) => legacyIds.has(id))
      if (!hasLegacyMap) {
        const { map: _savedMap, ...runtimeSnapshot } = snapshot
        return { ...slot, snapshot: JSON.stringify(runtimeSnapshot) }
      }

      const hub = getHubMap(pack)
      const migrated = {
        ...slot,
        map: hub.tiledId,
        snapshot: JSON.stringify({
          ...snapshot,
          map: hub.tiledId,
          x: hub.spawn.x,
          y: hub.spawn.y,
          cqPackId: pack.id,
          cqSaveSchema: pack.save.schemaVersion,
        }),
      }
      const { snapshot: migratedSnapshot, ...meta } = migrated
      await super.save(
        player,
        index,
        migratedSnapshot,
        meta as SaveSlotMeta
      )
      const { map: _savedMap, ...runtimeSnapshot } = JSON.parse(migratedSnapshot)
      return { ...migrated, snapshot: JSON.stringify(runtimeSnapshot) }
    } catch {
      // Let RPGJS handle malformed snapshots as it normally would.
      return slot
    }
  }
}
