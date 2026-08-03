/**
 * Re-apply runtime patches that keep mid-session map warps (village → cave)
 * from crashing with `tilesets is not iterable`.
 *
 * Safe to run multiple times (idempotent string checks).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

function patchFile(rel, find, replace, label) {
  const file = path.join(root, rel)
  if (!fs.existsSync(file)) {
    console.warn('[patch-tiled] missing', rel)
    return
  }
  const src = fs.readFileSync(file, 'utf8')
  if (src.includes(replace.trim().slice(0, 40)) || src.includes('tilesets already loaded')) {
    console.log('[patch-tiled] ok (already):', label)
    return
  }
  if (!src.includes(find)) {
    console.warn('[patch-tiled] pattern not found:', label)
    return
  }
  fs.writeFileSync(file, src.replace(find, replace))
  console.log('[patch-tiled] applied:', label)
}

patchFile(
  'node_modules/@rpgjs/tiledmap/src/client-provider.ts',
  `  parsedMap.tilesets = tilesets;
  const mapObject: any = {
    data: mapData,
    component: Tiled,
    parsedMap,
    id: map,
    params: { basePath: options.basePath },
  };`,
  `  parsedMap.tilesets = tilesets;
  const mapObject: any = {
    // Pass the fully-resolved parsed map (tilesets already loaded). Feeding the
    // raw TMX string forces @canvasengine/presets TiledMap to re-parse + refetch
    // tilesets on every remount; mid-session changeMap then races and throws
    // \`tilesets is not iterable\`.
    data: parsedMap,
    component: Tiled,
    parsedMap,
    id: map,
    params: { basePath: options.basePath },
  };`,
  'tiledmap client-provider data=parsedMap'
)

patchFile(
  'node_modules/@canvasengine/presets/dist/index.js',
  `			f = await m(e, r()), d = [];
			for (let e of f.tilesets) e.tile && (e.tiles = e.tile), e.tiles ||= [], d.push(await new mn(e).load(e.image.source));`,
  `			f = await m(e, r()), d = [];
			if (!Array.isArray(f?.tilesets)) return;
			for (let e of f.tilesets) e.tile && (e.tiles = e.tile), e.tiles ||= [], d.push(await new mn(e).load(e.image.source));`,
  'presets TiledMap tilesets guard'
)

// Also patch dist client bundle if present (built copy of client-provider)
const distClient = path.join(root, 'node_modules/@rpgjs/tiledmap/dist/client')
if (fs.existsSync(distClient)) {
  for (const name of fs.readdirSync(distClient)) {
    if (!name.endsWith('.js')) continue
    const file = path.join(distClient, name)
    let src = fs.readFileSync(file, 'utf8')
    if (src.includes('data: mapData') && src.includes('parsedMap.tilesets = tilesets')) {
      const next = src.replace(
        /parsedMap\.tilesets = tilesets;\s*const mapObject[^=]*=\s*\{[^}]*data:\s*mapData,/,
        (m) => m.replace('data: mapData,', 'data: parsedMap,')
      )
      if (next !== src) {
        fs.writeFileSync(file, next)
        console.log('[patch-tiled] applied: dist', name)
      }
    }
  }
}
