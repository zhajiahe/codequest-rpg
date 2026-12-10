import { RpgPlayer, type RpgPlayerHooks } from '@rpgjs/server'
import { getHubMap, getAnyPack, getOptionalBossMap, spawnForTiledId, mapBoundsPx } from './pack'
import { clearBootProbe, wireBootProbe } from './logic'
import {
  clearAllInteractPrompts,
  refreshProximityPrompt,
  startProximityWatcher,
  stopProximityWatcher,
} from './hud'
import { clearWeatherOverlay, syncWeatherOverlay } from './weather'

/**
 * NOTES on RPGJS v5 standalone lifecycle (hard-won):
 * - onConnected is awaited by the engine boot: never block on dialogs/GUIs.
 * - The client joins a lobby room first, then reconnects to the map room with
 *   a NEW player instance. Anything registered on the lobby instance (like
 *   GUI handlers) is lost — register per map join, in onJoinMap.
 * - changeMap uses $sessionTransfer → new map room + new RpgPlayer. Do NOT
 *   re-run save→changeMap here or a hub checkpoint yanks boss warps back.
 * - Named Tiled "start" positions often fail after transfer; always pass pack
 *   spawn {x,y} pixels so hub coords cannot leak onto the boss map.
 * - Server-initiated GUI opens before the client scene finishes loading are
 *   silently dropped. The client pings 'cq-boot'/'ready' from the sceneMap
 *   onAfterLoading hook (see client.ts); the boot flow starts on receipt.
 */
function readMapSize(map: any): { w: number; h: number } {
  const tw = Number(
    typeof map?.tileWidth === 'function' ? map.tileWidth() : map?.tileWidth ?? 32
  )
  const th = Number(
    typeof map?.tileHeight === 'function' ? map.tileHeight() : map?.tileHeight ?? 32
  )
  const widthPx = typeof map?.widthPx === 'function' ? map.widthPx() : map?.widthPx
  const heightPx = typeof map?.heightPx === 'function' ? map.heightPx() : map?.heightPx
  if (typeof widthPx === 'number' && widthPx > 0 && typeof heightPx === 'number' && heightPx > 0) {
    return { w: widthPx, h: heightPx }
  }
  const cols = Number(typeof map?.width === 'function' ? map.width() : map?.width ?? 0)
  const rows = Number(typeof map?.height === 'function' ? map.height() : map?.height ?? 0)
  return { w: cols * (tw || 32), h: rows * (th || 32) }
}

function readPlayerPos(player: RpgPlayer): { x: number; y: number } | null {
  const x = typeof player.x === 'function' ? player.x() : (player as any).x
  const y = typeof player.y === 'function' ? player.y() : (player as any).y
  if (typeof x !== 'number' || typeof y !== 'number' || Number.isNaN(x) || Number.isNaN(y)) {
    return null
  }
  return { x, y }
}

async function forceSpawnOnMap(player: RpgPlayer, mapId: string): Promise<void> {
  try {
    const spawn = spawnForTiledId(mapId)
    if (typeof (player as any).teleport === 'function') {
      await (player as any).teleport(spawn)
    } else {
      ;(player as any).x = spawn.x
      ;(player as any).y = spawn.y
    }
  } catch (err) {
    console.warn('[codequest] forceSpawn failed:', mapId, err)
  }
}

function clampPlayerToMap(player: RpgPlayer): void {
  const map = player.getCurrentMap?.() as any
  if (!map) return
  const mapId = String(map.id ?? '').replace(/^map-/, '')
  const { w, h } = readMapSize(map)
  const known = mapBoundsPx(mapId)
  const maxW = w > 0 ? w : known?.w ?? 0
  const maxH = h > 0 ? h : known?.h ?? 0
  if (!(maxW > 0 && maxH > 0)) return
  const pos = readPlayerPos(player)
  if (!pos) return
  const margin = 40
  const out =
    pos.x < margin || pos.y < margin || pos.x > maxW - margin || pos.y > maxH - margin
  if (!out) return
  void forceSpawnOnMap(player, mapId)
  const spawn = known ? spawnForTiledId(mapId) : null
  console.warn(
    `[codequest] clamped out-of-bounds on ${mapId}: (${pos.x},${pos.y}) → pack spawn` +
      (spawn ? ` (${spawn.x},${spawn.y})` : '')
  )
}

export const player: RpgPlayerHooks = {
  async onConnected(player: RpgPlayer) {
    const hub = getHubMap()
    const pack = getAnyPack() // validate at connect
    player.name = pack.player.name
    player.setGraphic(pack.player.graphic)

    // Session transfer already joined a map room (boss entry / exit). Leave it.
    if (player.getCurrentMap?.()?.id) {
      return
    }

    // Fresh connect only — resume from save happens once in handleClientReady.
    await player.changeMap(hub.tiledId, hub.spawn)
  },
  onJoinMap(player: RpgPlayer) {
    const mapId = String(player.getCurrentMap?.()?.id ?? '').replace(/^map-/, '')
    // Boss map is only entered via warp — always snap to pack spawn.
    // Named "start" / transferred hub coords routinely land out of bounds.
    // Teleport twice: once immediately, once after the transfer finishes applying
    // leftover coords (otherwise the first snap gets overwritten).
    if (mapId === getOptionalBossMap()?.tiledId) {
      void (async () => {
        await forceSpawnOnMap(player, mapId)
        await new Promise<void>((r) => setTimeout(r, 50))
        await forceSpawnOnMap(player, mapId)
        clampPlayerToMap(player)
      })()
    } else {
      clampPlayerToMap(player)
    }
    clearAllInteractPrompts(player)
    startProximityWatcher(player)
    wireBootProbe(player)
    syncWeatherOverlay(player)
    try {
      ;(player as any).canMove = true
    } catch {
      /* ignore */
    }
  },
  onDisconnected(player: RpgPlayer) {
    stopProximityWatcher(player)
    clearBootProbe(player)
    clearWeatherOverlay(player)
  },
  onInput(player: RpgPlayer, { action }: any) {
    // Refresh promptly on any control so prompts feel snappy while walking.
    refreshProximityPrompt(player)
    if (action === 'escape') {
      player.callMainMenu()
    }
  },
}
