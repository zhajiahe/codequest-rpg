import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { TiledParser } from '@canvasengine/tiled'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tiledDir = path.join(root, 'src', 'tiled')
const atlas = JSON.parse(fs.readFileSync(path.join(root, 'packages', 'world', 'atlas.json'), 'utf8'))

function collisionTileIds() {
  const source = fs.readFileSync(path.join(tiledDir, '[Base]BaseChip_pipo.tsx'), 'utf8')
  const ids = new Set()
  for (const match of source.matchAll(/<tile id="(\d+)">([\s\S]*?)<\/tile>/g)) {
    if (/name="collision"[^>]*value="true"/.test(match[2])) ids.add(Number(match[1]))
  }
  return ids
}

const blockedIds = collisionTileIds()
const maps = new Map()

function loadMap(tiledId) {
  if (maps.has(tiledId)) return maps.get(tiledId)
  const file = path.join(tiledDir, `${tiledId}.tmx`)
  const parsed = new TiledParser(fs.readFileSync(file, 'utf8')).parseMap()
  const map = {
    id: tiledId,
    width: Number(parsed.width),
    height: Number(parsed.height),
    tileWidth: Number(parsed.tilewidth ?? parsed.tileWidth ?? 32),
    tileHeight: Number(parsed.tileheight ?? parsed.tileHeight ?? 32),
    layers: parsed.layers.filter((layer) => layer.type === 'tilelayer'),
  }
  maps.set(tiledId, map)
  return map
}

function tileId(gid) {
  const clean = Number(gid) & 0x0fffffff
  return clean > 0 && clean < 1001 ? clean - 1 : null
}

function cellFor(map, point) {
  return {
    x: Math.floor(Number(point.x) / map.tileWidth),
    y: Math.floor(Number(point.y) / map.tileHeight),
  }
}

function inBounds(map, cell) {
  return cell.x >= 0 && cell.y >= 0 && cell.x < map.width && cell.y < map.height
}

function isBlocked(map, cell) {
  if (!inBounds(map, cell)) return true
  const index = cell.y * map.width + cell.x
  return map.layers.some((layer) => {
    const id = tileId(layer.data?.[index] ?? 0)
    return id != null && blockedIds.has(id)
  })
}

function hasAboveArt(map, cell) {
  const layer = map.layers.find((candidate) => candidate.name === 'AbovePlayer')
  if (!layer || !inBounds(map, cell)) return false
  return Number(layer.data?.[cell.y * map.width + cell.x] ?? 0) !== 0
}

function reachable(map, from, to) {
  if (isBlocked(map, from) || isBlocked(map, to)) return false
  const key = (cell) => `${cell.x},${cell.y}`
  const queue = [from]
  const seen = new Set([key(from)])
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i]
    if (current.x === to.x && current.y === to.y) return true
    for (const next of [
      { x: current.x + 1, y: current.y },
      { x: current.x - 1, y: current.y },
      { x: current.x, y: current.y + 1 },
      { x: current.x, y: current.y - 1 },
    ]) {
      const nextKey = key(next)
      if (!seen.has(nextKey) && !isBlocked(map, next)) {
        seen.add(nextKey)
        queue.push(next)
      }
    }
  }
  return false
}

const findings = []
const anchorsByMap = new Map()

function addAnchor(tiledId, id, point, kind, spawn) {
  const map = loadMap(tiledId)
  const cell = cellFor(map, point)
  if (!inBounds(map, cell)) {
    findings.push(`${tiledId}/${id}: out of bounds at (${point.x},${point.y})`)
    return
  }
  if (isBlocked(map, cell)) {
    findings.push(`${tiledId}/${id}: blocked tile (${cell.x},${cell.y})`)
  }
  if (hasAboveArt(map, cell)) {
    findings.push(`${tiledId}/${id}: hidden by AbovePlayer art at (${cell.x},${cell.y})`)
  }
  if (spawn) {
    const spawnCell = cellFor(map, spawn)
    if (!reachable(map, spawnCell, cell)) {
      findings.push(`${tiledId}/${id}: not reachable from map spawn`)
    }
  }
  const key = `${cell.x},${cell.y}`
  const occupied = anchorsByMap.get(tiledId) ?? new Map()
  const previous = occupied.get(key)
  if (previous) findings.push(`${tiledId}/${id}: overlaps ${previous} at tile (${key})`)
  else occupied.set(key, `${kind}:${id}`)
  anchorsByMap.set(tiledId, occupied)
}

const atlasMapById = new Map(atlas.maps.map((map) => [map.id, map]))
const settlementById = new Map(atlas.settlements.map((settlement) => [settlement.id, settlement]))
const spawnByTiled = new Map(atlas.maps.map((map) => [map.tiledId, map.spawn]))

for (const mapBinding of atlas.maps) {
  addAnchor(mapBinding.tiledId, 'map-spawn', mapBinding.spawn, 'spawn')
}

for (const route of atlas.routes) {
  for (const sideName of ['from', 'to']) {
    const side = route[sideName]
    const settlement = settlementById.get(side.settlementId)
    const hub = atlasMapById.get(settlement.hubMapId)
    addAnchor(hub.tiledId, `${route.id}-${sideName}-exit`, side.exitEvent, 'warp', hub.spawn)
    addAnchor(hub.tiledId, `${route.id}-${sideName}-arrival`, side.arrivalSpawn, 'arrival', hub.spawn)
  }
}

const packsDir = path.join(root, 'packages', 'content', 'packs')
for (const packId of fs.readdirSync(packsDir)) {
  const manifestPath = path.join(packsDir, packId, 'manifest.json')
  if (!fs.existsSync(manifestPath)) continue
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  for (const event of manifest.events ?? []) {
    if (event.x == null || event.y == null) continue
    addAnchor(
      event.mapTiledId,
      event.id,
      event,
      event.kind,
      spawnByTiled.get(event.mapTiledId)
    )
  }
}

if (findings.length) {
  console.error(`Map audit failed with ${findings.length} finding(s):`)
  for (const finding of findings) console.error(`- ${finding}`)
  process.exit(1)
}

console.log(`Map audit passed: ${maps.size} maps, ${blockedIds.size} collision tile definitions`)

