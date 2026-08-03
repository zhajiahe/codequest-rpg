import type { TopicManifest } from './schema'

export type EventAnchor = Readonly<{ x: number; y: number }>

/**
 * Manifests are the single source of truth for authored event coordinates.
 * Topic server modules must resolve positions through this helper instead of
 * duplicating pixel literals.
 */
export function eventAnchor(
  manifest: TopicManifest,
  id: string,
  expectedMapTiledId?: string
): EventAnchor {
  const event = manifest.events.find((candidate) => candidate.id === id)
  if (!event) throw new Error(`Event anchor "${id}" is missing from ${manifest.packId}`)
  if (event.x == null || event.y == null) {
    throw new Error(`Event anchor "${id}" has no authored coordinates`)
  }
  if (expectedMapTiledId && event.mapTiledId !== expectedMapTiledId) {
    throw new Error(
      `Event anchor "${id}" belongs to ${event.mapTiledId}, expected ${expectedMapTiledId}`
    )
  }
  return { x: event.x, y: event.y }
}

