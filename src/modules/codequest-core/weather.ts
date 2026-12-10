import type { RpgPlayer } from '@rpgjs/server'
import type { WeatherKind } from '../../../packages/content'
import { weatherForTiledId, getAtlasMapByTiledId } from '../../../packages/world'
import { getAnyPack } from './pack'

export const GUI_WEATHER = 'cq-weather' as const

const weatherByPlayer = new Map<string, { gui: any; weather: WeatherKind }>()

const WEATHER_LABEL: Record<WeatherKind, string> = {
  clear: '',
  wind: 'Wind',
  rain: 'Rain',
  snow: 'Snow',
  fog: 'Fog',
}

/** Resolve authored weather for the player's current map (pack maps, else atlas). */
export function resolveMapWeather(tiledId: string): WeatherKind {
  const packMap = getAnyPack().maps.find((m) => m.tiledId === tiledId)
  if (packMap?.weather) return packMap.weather
  return weatherForTiledId(tiledId)
}

export function syncWeatherOverlay(player: RpgPlayer): void {
  const map = player.getCurrentMap?.() as any
  const mapId = String(map?.id ?? '').replace(/^map-/, '')
  if (!mapId) return

  const weather = resolveMapWeather(mapId)
  const atlas = getAtlasMapByTiledId(mapId)
  const label = WEATHER_LABEL[weather] || atlas?.label || ''

  let entry = weatherByPlayer.get(player.id)
  if (!entry) {
    const gui = player.gui(GUI_WEATHER)
    entry = { gui, weather: 'clear' }
    weatherByPlayer.set(player.id, entry)
  }

  // Reuse GUI instance — player.gui() replaces and drops handlers.
  entry.weather = weather
  try {
    entry.gui.open({ weather, label })
  } catch {
    /* client not ready */
  }
}

export function clearWeatherOverlay(player: RpgPlayer): void {
  const entry = weatherByPlayer.get(player.id)
  if (!entry) return
  try {
    entry.gui.close()
  } catch {
    /* ignore */
  }
  weatherByPlayer.delete(player.id)
}
