import fs from 'node:fs'
import { TiledParser } from '@canvasengine/tiled'

function check(file, expectW, expectH) {
  const xml = fs.readFileSync(file, 'utf8')
  const map = new TiledParser(xml).parseMap()
  const expected = expectW * expectH
  console.log(file)
  console.log('  tilesets iterable', Array.isArray(map.tilesets), 'len', map.tilesets?.length)
  console.log(
    '  tileset sources',
    map.tilesets.map((t) => t.source)
  )
  for (const layer of map.layers.filter((l) => l.type === 'tilelayer')) {
    const len = Array.isArray(layer.data) ? layer.data.length : -1
    const nan = Array.isArray(layer.data) ? layer.data.filter((n) => Number.isNaN(n)).length : -1
    console.log(`  layer ${layer.name}: dataLen=${len} expected=${expected} nan=${nan} ok=${len === expected && nan === 0}`)
  }
}

check('src/tiled/gopher-village.tmx', 36, 28)
check('src/tiled/nil-cave.tmx', 36, 36)
check('src/tiled/agentic-hub.tmx', 36, 28)
check('src/tiled/agentic-boss.tmx', 36, 36)
check('src/tiled/world-route-1.tmx', 30, 20)
check('src/tiled/world-route-2.tmx', 30, 20)
check('src/tiled/world-null-peak.tmx', 25, 20)
check('src/tiled/simplemap.tmx', 25, 20)
