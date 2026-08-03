import atlasRaw from './atlas.json'
import {
  validateWorldAtlas,
  type WorldAtlas,
  type AtlasMap,
  type WeatherKind,
  type Settlement,
  type Route,
  type District,
} from './schema'

export * from './schema'

let cached: WorldAtlas | null = null

export function getAtlas(): WorldAtlas {
  if (!cached) {
    cached = validateWorldAtlas(atlasRaw)
  }
  return cached
}

export function clearAtlasCache(): void {
  cached = null
}

export function getAtlasMap(mapId: string): AtlasMap {
  const m = getAtlas().maps.find((x) => x.id === mapId)
  if (!m) throw new Error(`Atlas map "${mapId}" not found`)
  return m
}

export function getAtlasMapByTiledId(tiledId: string): AtlasMap | undefined {
  return getAtlas().maps.find((x) => x.tiledId === tiledId)
}

export function weatherForTiledId(tiledId: string): WeatherKind {
  return getAtlasMapByTiledId(tiledId)?.weather ?? 'clear'
}

export function getSettlement(id: string): Settlement {
  const s = getAtlas().settlements.find((x) => x.id === id)
  if (!s) throw new Error(`Settlement "${id}" not found`)
  return s
}

export function getDistrictForPack(packId: string): District | undefined {
  return getAtlas().districts.find((d) => d.packId === packId)
}

export function getRoutes(): Route[] {
  return getAtlas().routes
}

/** Hub tiled id for a pack via its district → settlement → hub map. */
export function hubTiledIdForPack(packId: string): string | undefined {
  const district = getDistrictForPack(packId)
  if (!district) return undefined
  const settlement = getSettlement(district.settlementId)
  return getAtlasMap(settlement.hubMapId).tiledId
}
