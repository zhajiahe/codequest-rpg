import { defineModule } from '@rpgjs/common'
import { RpgServer } from '@rpgjs/server'
import { createRouteWarpEvent } from '../codequest-core/events'
import { getAtlas, getAtlasMap, getSettlement } from '../../../packages/world'

/**
 * Shared knowledge-world module: ONLY route / peak maps.
 *
 * Do NOT register events on hub tiled ids here — RPGJS keeps a single events[]
 * per map id, so a second module's hub entry would wipe topic NPCs.
 * Hub → route exits live in each topic module (go-basics / agentic-vs-genai).
 */
function settlementHubTiled(settlementId: string): string {
  const s = getSettlement(settlementId)
  return getAtlasMap(s.hubMapId).tiledId
}

function routeMapTiled(routeMapId: string): string {
  return getAtlasMap(routeMapId).tiledId
}

const atlas = getAtlas()
const r1 = atlas.routes.find((r) => r.id === 'route-hamlet-plaza')!
const r2 = atlas.routes.find((r) => r.id === 'route-plaza-peak')!

const hamletHub = settlementHubTiled('gopher-hamlet')
const plazaHub = settlementHubTiled('prompt-plaza')
const peakHub = settlementHubTiled('null-peak')
const route1Tiled = routeMapTiled(r1.mapId)
const route2Tiled = routeMapTiled(r2.mapId)

export default defineModule<RpgServer>({
  maps: [
    {
      id: route1Tiled,
      events: [
        {
          id: 'world-route-1-to-hamlet',
          x: 64,
          y: 320,
          event: createRouteWarpEvent({
            targetTiledId: hamletHub,
            targetSpawn: r1.from.arrivalSpawn,
            promptLabel: 'Enter Gopher Hamlet',
          }),
        },
        {
          id: 'world-route-1-to-plaza',
          x: 896,
          y: 320,
          event: createRouteWarpEvent({
            targetTiledId: plazaHub,
            targetSpawn: r1.to.arrivalSpawn,
            promptLabel: 'Enter Prompt Plaza',
          }),
        },
      ],
    },
    {
      id: route2Tiled,
      events: [
        {
          id: 'world-route-2-to-plaza',
          x: 480,
          y: 576,
          event: createRouteWarpEvent({
            targetTiledId: plazaHub,
            targetSpawn: r2.from.arrivalSpawn,
            promptLabel: 'Return to Prompt Plaza',
          }),
        },
        {
          id: 'world-route-2-to-peak',
          x: 480,
          y: 64,
          event: createRouteWarpEvent({
            targetTiledId: peakHub,
            targetSpawn: r2.to.arrivalSpawn,
            promptLabel: 'Climb Null Peak',
          }),
        },
      ],
    },
    {
      id: peakHub,
      events: [
        {
          id: 'world-peak-to-route-2',
          x: r2.to.exitEvent.x,
          y: r2.to.exitEvent.y,
          event: createRouteWarpEvent({
            targetTiledId: route2Tiled,
            targetSpawn: { x: 480, y: 96 },
            promptLabel: 'Descend Route 2',
            confirmText: 'A cold wind pushes you back down the alpine path…',
          }),
        },
      ],
    },
  ],
})

/** Shared coords for topic modules to place hub → route exits. */
export const WORLD_HUB_EXITS = {
  gopherHamletToRoute1: {
    id: 'world-exit-route-1',
    x: r1.from.exitEvent.x,
    y: r1.from.exitEvent.y,
    targetTiledId: route1Tiled,
    targetSpawn: { x: 160, y: 320 },
    promptLabel: 'Take Route 1',
    confirmText: 'A windy meadow path leads toward Prompt Plaza…',
  },
  promptPlazaToRoute1: {
    id: 'world-exit-route-1-west',
    x: r1.to.exitEvent.x,
    y: r1.to.exitEvent.y,
    targetTiledId: route1Tiled,
    targetSpawn: { x: 800, y: 320 },
    promptLabel: 'Take Route 1',
    confirmText: 'The meadow path winds back to Gopher Hamlet…',
  },
  promptPlazaToRoute2: {
    id: 'world-exit-route-2',
    x: r2.from.exitEvent.x,
    y: r2.from.exitEvent.y,
    targetTiledId: route2Tiled,
    targetSpawn: { x: 480, y: 480 },
    promptLabel: 'Take Route 2',
    confirmText: 'Snow dusts the alpine approach to Null Peak…',
  },
} as const
