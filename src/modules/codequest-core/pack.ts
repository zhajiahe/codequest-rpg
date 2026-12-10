import {
  validateAnyPack,
  isSituationalPack,
  goBasicsPackRaw,
  agenticVsGenaiPackRaw,
  jpSakuraVillagePackRaw,
  resolveActivePackId,
  formatCopy,
  type AnyContentPack,
  type ContentPack,
  type SituationalPack,
  type DifficultyTier,
} from '../../../packages/content'

/**
 * Static pack registry for the runtime (browser + server).
 * CLI tools use packages/content/registry.ts (fs) instead.
 */
const PACK_RAW: Record<string, unknown> = {
  'go-basics': goBasicsPackRaw,
  'agentic-vs-genai': agenticVsGenaiPackRaw,
  'jp-sakura-village': jpSakuraVillagePackRaw,
}

/** Optional per-session override (e.g. ?pack= from client boot). */
let overridePackId: string | null = null

let cached: AnyContentPack | null = null
let cachedId: string | null = null

/**
 * Load and validate the active pack (either classic topic pack or situational prototype).
 * Priority: setActivePackOverride → CODEQUEST_PACK / VITE_CODEQUEST_PACK / ?pack= → go-basics.
 */
export function getAnyPack(): AnyContentPack {
  const id = overridePackId ?? resolveActivePackId()
  if (!cached || cachedId !== id) {
    const raw = PACK_RAW[id]
    if (!raw) {
      throw new Error(
        `Pack "${id}" is not registered in codequest-core/pack.ts. ` +
          `Available: ${Object.keys(PACK_RAW).join(', ')}`
      )
    }
    cached = validateAnyPack(raw)
    cachedId = id
  }
  return cached
}

export function isActiveSituationalPack(): boolean {
  return isSituationalPack(getAnyPack())
}

export function getSituationalPack(): SituationalPack {
  const pack = getAnyPack()
  if (!isSituationalPack(pack)) {
    throw new Error(`Active pack "${pack.id}" is not a situational-prototype pack`)
  }
  return pack
}

export function getPack(): ContentPack {
  const pack = getAnyPack()
  if (isSituationalPack(pack)) {
    throw new Error(`Active pack "${pack.id}" is a situational-prototype pack; use getAnyPack() or getSituationalPack()`)
  }
  return pack
}

/** Isolated storage key: prototype packs use a dedicated prefix so they never pollute long-term saves. */
export function getSaveStorageKey(packId?: string): string {
  const id = packId ?? getActivePackId()
  const raw = PACK_RAW[id]
  if (raw && typeof raw === 'object') {
    const parsed = validateAnyPack(raw)
    if (isSituationalPack(parsed) && parsed.save.isPrototype) {
      return `${parsed.save.storageKeyPrefix}${parsed.id}`
    }
  }
  return `codequest-save-${id}`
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

export function getHubMap(pack: AnyContentPack = getAnyPack()) {
  const hub = pack.maps.find((m) => m.role === 'hub' || m.id === 'hub')
  if (!hub) throw new Error(`Pack "${pack.id}" has no hub map`)
  return hub
}

export function getOptionalBossMap(pack: AnyContentPack = getAnyPack()) {
  return pack.maps.find((m) => m.role === 'boss')
}

export function getBossMap(pack: AnyContentPack = getAnyPack()) {
  const boss = getOptionalBossMap(pack)
  if (!boss) throw new Error(`Pack "${pack.id}" has no boss map`)
  return boss
}

export function getMapByRole(
  role: 'hub' | 'boss' | 'interior' | 'other',
  pack: AnyContentPack = getAnyPack()
) {
  return pack.maps.find((m) => m.role === role)
}

export function spawnForTiledId(
  tiledId: string,
  pack: AnyContentPack = getAnyPack()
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
  pack: AnyContentPack = getAnyPack()
): { w: number; h: number } | null {
  const id = String(tiledId ?? '').replace(/^map-/, '')
  const map = pack.maps.find((m) => m.tiledId === id)
  if (!map?.widthPx || !map?.heightPx) return null
  return { w: map.widthPx, h: map.heightPx }
}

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
