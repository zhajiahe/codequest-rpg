/**
 * harness:check — validate a topic pack + maps + event manifest + no-RNG guard.
 * Usage: npm run harness:check -- [pack-id]
 * Default pack: CODEQUEST_PACK or go-basics.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { TiledParser } from '@canvasengine/tiled'
import {
  validateAnyPack,
  isSituationalPack,
  validateTopicManifest,
  type AnyContentPack,
} from '../packages/content'
import { resolveActivePackId } from '../packages/content/pack-id'
import {
  packJsonPath,
  manifestJsonPath,
  listPackIds,
} from '../packages/content/registry'
import { validateWorldAtlas } from '../packages/world/schema'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const packId = resolveActivePackId(process.argv[2])

const errors: string[] = []
const warnings: string[] = []

function fail(msg: string) {
  errors.push(msg)
  console.error(`✗ ${msg}`)
}

function ok(msg: string) {
  console.log(`✓ ${msg}`)
}

function warn(msg: string) {
  warnings.push(msg)
  console.warn(`⚠ ${msg}`)
}

console.log(`\nCodeQuest harness check: ${packId}\n`)

// ---- 1. Pack schema ----
const packPath = packJsonPath(packId)
if (!fs.existsSync(packPath)) {
  fail(`pack.json missing at ${packPath}`)
  console.error(`Available packs: ${listPackIds().join(', ') || '(none)'}`)
  process.exit(1)
}

let pack: AnyContentPack
try {
  const input = process.argv[3] === "--candidate-stdin" ? 0 : packPath
  pack = validateAnyPack(JSON.parse(fs.readFileSync(input, 'utf8')))
  ok(`schema: ${pack.id}@${pack.version} (${pack.topic})`)
  if (isSituationalPack(pack)) {
    ok(
      `domain: ${pack.knowledgePoints.length} KPs, ${pack.activities.length} activities, ${pack.quests.length} quests`
    )
  }
} catch (err: any) {
  fail(`schema validation failed: ${err?.message ?? err}`)
  process.exit(1)
}

// ---- 2. Manifest ----
const manPath = manifestJsonPath(packId)
if (!fs.existsSync(manPath)) {
  fail(`manifest.json missing at ${manPath}`)
} else {
  try {
    const manifest = validateTopicManifest(JSON.parse(fs.readFileSync(manPath, 'utf8')))
    if (manifest.packId !== pack.id) {
      fail(`manifest.packId "${manifest.packId}" != pack.id "${pack.id}"`)
    }

    const eventIds = new Set(manifest.events.map((e) => e.id))
    if (isSituationalPack(pack)) {
      for (const npc of pack.npcs) {
        if (!eventIds.has(npc.id)) {
          fail(`situational npc "${npc.id}" missing from manifest.events`)
        }
        const ev = manifest.events.find((e) => e.id === npc.id)
        if (ev && ev.kind !== 'situational-npc') {
          fail(`manifest event "${ev.id}" expected kind "situational-npc", got "${ev.kind}"`)
        }
      }
      for (const q of pack.quests) {
        for (const npcId of q.npcIds) {
          if (!eventIds.has(npcId)) {
            fail(`quest "${q.id}" npcId "${npcId}" missing from manifest.events`)
          }
        }
        if (q.triggerNpcId && !eventIds.has(q.triggerNpcId)) {
          fail(`quest "${q.id}" triggerNpcId "${q.triggerNpcId}" missing from manifest.events`)
        }
      }
    } else {
      if (!eventIds.has(pack.mentorNpcId)) {
        fail(`mentorNpcId "${pack.mentorNpcId}" not in manifest.events`)
      }

      for (const node of pack.storyNodes) {
        if (!eventIds.has(node.npcEventId)) {
          fail(`story node ${node.id} npcEventId "${node.npcEventId}" missing from manifest`)
        }
        const ev = manifest.events.find((e) => e.id === node.npcEventId)
        if (ev && ev.kind === 'lesson' && ev.storyNodeId !== node.id) {
          fail(
            `manifest lesson ${ev.id} storyNodeId "${ev.storyNodeId}" != node "${node.id}"`
          )
        }
      }
    }

    const tiledIds = new Set(pack.maps.map((m) => m.tiledId))
    for (const ev of manifest.events) {
      if (!tiledIds.has(ev.mapTiledId)) {
        fail(`manifest event ${ev.id} mapTiledId "${ev.mapTiledId}" not in pack.maps`)
      }
      if (ev.x != null && ev.y != null) {
        const map = pack.maps.find((m) => m.tiledId === ev.mapTiledId)
        if (map?.widthPx && map?.heightPx) {
          if (ev.x < 0 || ev.y < 0 || ev.x >= map.widthPx || ev.y >= map.heightPx) {
            fail(
              `event ${ev.id} at (${ev.x},${ev.y}) outside map ${ev.mapTiledId} bounds ${map.widthPx}×${map.heightPx}`
            )
          }
        }
      }
    }

    const kinds = new Set(manifest.events.map((e) => e.kind))
    const requiredKinds = isSituationalPack(pack)
      ? ['situational-npc']
      : ['mentor', 'lesson', 'boss-entrance', 'boss-encounter']
    for (const required of requiredKinds) {
      if (!kinds.has(required)) {
        fail(`manifest missing required event kind "${required}"`)
      }
    }

    ok(`manifest: ${manifest.events.length} events cross-checked`)
  } catch (err: any) {
    fail(`manifest validation failed: ${err?.message ?? err}`)
  }
}

// ---- 3. Maps (dimensions, base64, NaN, spawn bounds) ----
for (const binding of pack.maps) {
  const tmx = path.join(root, 'src', 'tiled', `${binding.tiledId}.tmx`)
  if (!fs.existsSync(tmx)) {
    fail(`TMX missing for map "${binding.tiledId}": ${tmx}`)
    continue
  }
  const xml = fs.readFileSync(tmx, 'utf8')
  if (!/encoding="base64"/.test(xml) && /encoding="csv"/.test(xml)) {
    warn(`${binding.tiledId}: CSV layer encoding — prefer base64 (NaN GID risk)`)
  }
  try {
    const map = new TiledParser(xml).parseMap()
    const w = Number(map.width)
    const h = Number(map.height)
    const tw = Number(map.tilewidth ?? map.tileWidth ?? 32)
    const th = Number(map.tileheight ?? map.tileHeight ?? 32)
    const expected = w * h
    const widthPx = w * tw
    const heightPx = h * th

    if (binding.widthPx && binding.widthPx !== widthPx) {
      warn(
        `${binding.tiledId}: pack widthPx ${binding.widthPx} != TMX ${widthPx}`
      )
    }
    if (binding.heightPx && binding.heightPx !== heightPx) {
      warn(
        `${binding.tiledId}: pack heightPx ${binding.heightPx} != TMX ${heightPx}`
      )
    }

    const { x, y } = binding.spawn
    if (x < 0 || y < 0 || x >= widthPx || y >= heightPx) {
      fail(
        `${binding.tiledId}: spawn (${x},${y}) outside map ${widthPx}×${heightPx}`
      )
    } else {
      ok(`${binding.tiledId}: spawn in bounds (${x},${y}) / ${widthPx}×${heightPx}`)
    }

    for (const layer of map.layers.filter((l) => l.type === 'tilelayer')) {
      const len = Array.isArray(layer.data) ? layer.data.length : -1
      const nan = Array.isArray(layer.data)
        ? layer.data.filter((n) => Number.isNaN(n)).length
        : -1
      if (len !== expected || nan !== 0) {
        fail(
          `${binding.tiledId} layer ${layer.name}: dataLen=${len} expected=${expected} nan=${nan}`
        )
      }
    }
    ok(`${binding.tiledId}: tile layers OK (${w}×${h})`)
  } catch (err: any) {
    fail(`${binding.tiledId}: parse failed: ${err?.message ?? err}`)
  }
}

// ---- 4. Deterministic / no-RNG guard in topic + core gameplay paths ----
const scanRoots = [
  path.join(root, 'src', 'modules', 'codequest-core'),
  path.join(root, 'src', 'modules', packId),
  path.join(root, 'packages', 'content', 'packs', packId),
]
const rngPattern = /\bMath\.random\s*\(|\bcrypto\.getRandomValues\s*\(/
for (const dir of scanRoots) {
  if (!fs.existsSync(dir)) continue
  const files = walk(dir).filter((f) => /\.(ts|js|mjs|vue|json)$/.test(f))
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8')
    if (rngPattern.test(text)) {
      fail(`RNG found in ${path.relative(root, file)} (packs must be deterministic)`)
    }
  }
}
ok('no Math.random / getRandomValues in pack/core/topic gameplay paths')

// ---- 5. World atlas bind + weather ----
try {
  const atlas = validateWorldAtlas(
    JSON.parse(fs.readFileSync(path.join(root, 'packages', 'world', 'atlas.json'), 'utf8'))
  )
  ok(`world atlas: ${atlas.id}@${atlas.version} (${atlas.settlements.length} settlements)`)

  for (const binding of pack.maps) {
    if (!binding.weather) {
      fail(`map ${binding.tiledId} missing weather (clear|wind|rain|snow|fog)`)
    } else {
      ok(`${binding.tiledId}: weather=${binding.weather}`)
    }
  }

  if (pack.world) {
    const settlement = atlas.settlements.find((s) => s.id === pack.world!.homeSettlementId)
    if (!settlement) {
      fail(`pack.world.homeSettlementId "${pack.world.homeSettlementId}" not in atlas`)
    } else {
      ok(`world bind: settlement ${settlement.id} (${settlement.kind})`)
    }
    const district = atlas.districts.find((d) => d.id === pack.world!.districtId)
    if (!district) {
      fail(`pack.world.districtId "${pack.world.districtId}" not in atlas.districts`)
    } else if (district.packId !== pack.id) {
      fail(`atlas district ${district.id} packId "${district.packId}" != pack.id`)
    } else {
      ok(`world bind: district ${district.id}`)
    }
    if (pack.world.bossMapId && !atlas.maps.some((m) => m.id === pack.world!.bossMapId)) {
      fail(`pack.world.bossMapId "${pack.world.bossMapId}" not in atlas.maps`)
    }
  } else {
    warn('pack.world missing — new topics should bind to the shared atlas')
  }
} catch (err: any) {
  fail(`world atlas validation failed: ${err?.message ?? err}`)
}

// ---- summary ----
console.log('')
if (errors.length) {
  console.error(`FAILED: ${errors.length} error(s), ${warnings.length} warning(s)`)
  process.exit(1)
}
console.log(`PASSED: ${packId} (${warnings.length} warning(s))`)
process.exit(0)

function walk(dir: string): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full))
    else out.push(full)
  }
  return out
}
