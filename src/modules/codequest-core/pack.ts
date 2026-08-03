import {
  validateContentPack,
  goBasicsPackRaw,
  agenticVsGenaiPackRaw,
  resolveActivePackId,
  formatCopy,
  type ContentPack,
  type DifficultyTier,
} from '../../../packages/content'

/**
 * Static pack registry for the runtime (browser + server).
 * CLI tools use packages/content/registry.ts (fs) instead.
 * Add new packs here when registering a second topic.
 */
const PACK_RAW: Record<string, unknown> = {
  'go-basics': goBasicsPackRaw,
  'agentic-vs-genai': agenticVsGenaiPackRaw,
}

/** Optional per-session override (e.g. ?pack= from client boot). */
let overridePackId: string | null = null

let cached: ContentPack | null = null
let cachedId: string | null = null

/**
 * Load and validate the active content pack.
 * Priority: setActivePackOverride → CODEQUEST_PACK / VITE_CODEQUEST_PACK / ?pack= → go-basics.
 */
export function getPack(): ContentPack {
  const id = overridePackId ?? resolveActivePackId()
  if (!cached || cachedId !== id) {
    const raw = PACK_RAW[id]
    if (!raw) {
      throw new Error(
        `Pack "${id}" is not registered in codequest-core/pack.ts. ` +
          `Available: ${Object.keys(PACK_RAW).join(', ')}`
      )
    }
    cached = validateContentPack(raw)
    cachedId = id
  }
  return cached
}

/** Switch active pack at runtime (single-player). Returns false if unknown. */
export function setActivePackOverride(packId: string | null | undefined): boolean {
  if (packId == null || String(packId).trim() === '') {
    overridePackId = null
    clearPackCache()
    return true
  }
  const id = String(packId).trim()
  if (!PACK_RAW[id]) return false
  if (overridePackId === id) return true
  overridePackId = id
  clearPackCache()
  return true
}

export function listRegisteredPackIds(): string[] {
  return Object.keys(PACK_RAW).sort()
}

/** Test / harness helper — clear cached pack between checks. */
export function clearPackCache(): void {
  cached = null
  cachedId = null
}

export function getActivePackId(): string {
  return overridePackId ?? resolveActivePackId()
}

export function registerPackRaw(id: string, raw: unknown): void {
  PACK_RAW[id] = raw
  if (cachedId === id) {
    cached = null
    cachedId = null
  }
}

export function getPuzzle(pack: ContentPack, id: string) {
  const puzzle = pack.puzzles.find((p) => p.id === id)
  if (!puzzle) throw new Error(`Puzzle "${id}" not found in pack "${pack.id}"`)
  return puzzle
}

export function getBossForTier(pack: ContentPack, tier: DifficultyTier) {
  const bossId = pack.difficultyTiers[tier].bossId
  const boss = pack.bosses.find((b) => b.id === bossId)
  if (!boss) throw new Error(`Boss "${bossId}" not found in pack "${pack.id}"`)
  return boss
}

/** @deprecated alias — prefer getBossForTier */
export const getTierBoss = getBossForTier

export function hintsEnabled(pack: ContentPack, tier: DifficultyTier): boolean {
  return pack.difficultyTiers[tier].hintsEnabled
}

export function getStoryNode(pack: ContentPack, nodeId: string) {
  const node = pack.storyNodes.find((n) => n.id === nodeId)
  if (!node) throw new Error(`Story node "${nodeId}" not found in pack "${pack.id}"`)
  return node
}

export function getHubMap(pack: ContentPack = getPack()) {
  const hub = pack.maps.find((m) => m.role === 'hub' || m.id === 'hub')
  if (!hub) throw new Error(`Pack "${pack.id}" has no hub map`)
  return hub
}

export function getBossMap(pack: ContentPack = getPack()) {
  const boss = pack.maps.find((m) => m.role === 'boss')
  if (!boss) throw new Error(`Pack "${pack.id}" has no boss map`)
  return boss
}

export function getMapByRole(
  role: 'hub' | 'boss' | 'interior' | 'other',
  pack: ContentPack = getPack()
) {
  return pack.maps.find((m) => m.role === role)
}

/** Pixel spawn for a pack map. Prefer this over Tiled "start" after session
 * transfer — named positions often fail to apply, leaving the previous map's
 * x/y which can be outside the destination map bounds. */
export function spawnForTiledId(
  tiledId: string,
  pack: ContentPack = getPack()
): { x: number; y: number } {
  const id = String(tiledId ?? '').replace(/^map-/, '')
  const map = pack.maps.find((m) => m.tiledId === id)
  if (!map?.spawn) {
    throw new Error(`Pack "${pack.id}" has no spawn for map "${id}"`)
  }
  return { x: map.spawn.x, y: map.spawn.y }
}

export function mapBoundsPx(
  tiledId: string,
  pack: ContentPack = getPack()
): { w: number; h: number } | null {
  const id = String(tiledId ?? '').replace(/^map-/, '')
  const map = pack.maps.find((m) => m.tiledId === id)
  if (!map?.widthPx || !map?.heightPx) return null
  return { w: map.widthPx, h: map.heightPx }
}

/** Interpolate pack.copy string templates with common topic context. */
export function packCopy(
  key: Exclude<keyof ContentPack['copy'], 'mentorWelcome'>,
  extra: Record<string, string | number | undefined> = {},
  pack: ContentPack = getPack()
): string {
  return formatCopy(pack.copy[key], {
    topic: pack.topic,
    hubName: pack.copy.hubName,
    bossMapName: pack.copy.bossMapName,
    mentorTitle: pack.copy.mentorTitle,
    bossName: pack.copy.bossName,
    ...extra,
  })
}

export function packCopyLines(
  key: 'mentorWelcome',
  extra: Record<string, string | number | undefined> = {},
  pack: ContentPack = getPack()
): string[] {
  return pack.copy[key].map((line) =>
    formatCopy(line, {
      topic: pack.topic,
      hubName: pack.copy.hubName,
      bossMapName: pack.copy.bossMapName,
      mentorTitle: pack.copy.mentorTitle,
      bossName: pack.copy.bossName,
      ...extra,
    })
  )
}
