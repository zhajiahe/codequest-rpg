import { z } from 'zod'

/** Authored map weather — never rolled at playtime. */
export const WeatherKindSchema = z.enum(['clear', 'wind', 'rain', 'snow', 'fog'])
export type WeatherKind = z.infer<typeof WeatherKindSchema>

export const BiomeKindSchema = z.enum(['meadow', 'coastal', 'alpine', 'dungeon'])
export type BiomeKind = z.infer<typeof BiomeKindSchema>

export const SettlementKindSchema = z.enum(['village', 'town', 'city', 'dungeon'])
export type SettlementKind = z.infer<typeof SettlementKindSchema>

export const AtlasMapSchema = z.object({
  id: z.string().min(1),
  tiledId: z.string().min(1),
  label: z.string().min(1),
  weather: WeatherKindSchema,
  biome: BiomeKindSchema.default('meadow'),
  spawn: z.object({ x: z.number(), y: z.number() }),
  widthPx: z.number().int().positive(),
  heightPx: z.number().int().positive(),
})

export const SettlementSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: SettlementKindSchema,
  /** Primary outdoor / hub map for this settlement. */
  hubMapId: z.string().min(1),
  /** Optional boss / dungeon map id in atlas.maps. */
  bossMapId: z.string().min(1).optional(),
  /** Topic district ids hosted here (filled as packs bind in). */
  districtIds: z.array(z.string()).default([]),
})

export const RouteEndpointSchema = z.object({
  settlementId: z.string().min(1),
  /** Pixel where the player lands when arriving from this route. */
  arrivalSpawn: z.object({ x: z.number(), y: z.number() }),
  /** Pixel of the warp event on the settlement hub that leads onto the route. */
  exitEvent: z.object({ x: z.number(), y: z.number() }),
})

export const RouteSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  mapId: z.string().min(1),
  from: RouteEndpointSchema,
  to: RouteEndpointSchema,
})

export const DistrictSchema = z.object({
  id: z.string().min(1),
  packId: z.string().min(1),
  settlementId: z.string().min(1),
  label: z.string().min(1),
})

export const WorldAtlasSchema = z
  .object({
    id: z.string().min(1),
    version: z.string().min(1),
    title: z.string().min(1),
    description: z.string().min(1),
    maps: z.array(AtlasMapSchema).min(1),
    settlements: z.array(SettlementSchema).min(1),
    routes: z.array(RouteSchema).default([]),
    districts: z.array(DistrictSchema).default([]),
  })
  .superRefine((atlas, ctx) => {
    const mapIds = new Set(atlas.maps.map((m) => m.id))
    const tiledIds = atlas.maps.map((m) => m.tiledId)
    if (new Set(tiledIds).size !== tiledIds.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'atlas.maps[].tiledId values must be unique',
        path: ['maps'],
      })
    }
    const settlementIds = new Set(atlas.settlements.map((s) => s.id))
    for (const s of atlas.settlements) {
      if (!mapIds.has(s.hubMapId)) {
        ctx.addIssue({
          code: 'custom',
          message: `settlement ${s.id} hubMapId "${s.hubMapId}" missing from maps[]`,
          path: ['settlements'],
        })
      }
      if (s.bossMapId && !mapIds.has(s.bossMapId)) {
        ctx.addIssue({
          code: 'custom',
          message: `settlement ${s.id} bossMapId "${s.bossMapId}" missing from maps[]`,
          path: ['settlements'],
        })
      }
    }
    for (const r of atlas.routes) {
      if (!mapIds.has(r.mapId)) {
        ctx.addIssue({
          code: 'custom',
          message: `route ${r.id} mapId "${r.mapId}" missing from maps[]`,
          path: ['routes'],
        })
      }
      for (const end of [r.from, r.to]) {
        if (!settlementIds.has(end.settlementId)) {
          ctx.addIssue({
            code: 'custom',
            message: `route ${r.id} references unknown settlement "${end.settlementId}"`,
            path: ['routes'],
          })
        }
      }
    }
    for (const d of atlas.districts) {
      if (!settlementIds.has(d.settlementId)) {
        ctx.addIssue({
          code: 'custom',
          message: `district ${d.id} settlementId "${d.settlementId}" missing`,
          path: ['districts'],
        })
      }
    }
  })

export type WorldAtlas = z.infer<typeof WorldAtlasSchema>
export type AtlasMap = z.infer<typeof AtlasMapSchema>
export type Settlement = z.infer<typeof SettlementSchema>
export type Route = z.infer<typeof RouteSchema>
export type District = z.infer<typeof DistrictSchema>

export function validateWorldAtlas(data: unknown): WorldAtlas {
  return WorldAtlasSchema.parse(data)
}
