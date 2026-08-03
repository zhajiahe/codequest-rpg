import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'))

test('content manifests have unique positioned events and required roles', () => {
  for (const packId of ['go-basics', 'agentic-vs-genai']) {
    const manifest = readJson(`packages/content/packs/${packId}/manifest.json`)
    const ids = manifest.events.map((event) => event.id)
    assert.equal(new Set(ids).size, ids.length, `${packId} has duplicate event ids`)
    for (const event of manifest.events) {
      assert.equal(typeof event.x, 'number', `${event.id} is missing x`)
      assert.equal(typeof event.y, 'number', `${event.id} is missing y`)
    }
    const kinds = new Set(manifest.events.map((event) => event.kind))
    for (const required of ['mentor', 'lesson', 'boss-entrance', 'boss-encounter']) {
      assert.ok(kinds.has(required), `${packId} is missing ${required}`)
    }
  }
})

test('boss GUI has no topic-specific boss literal', () => {
  const source = fs.readFileSync(path.join(root, 'src/gui/BossBattle.vue'), 'utf8')
  assert.doesNotMatch(source, /NilPointer|RunawayAgent/)
  assert.match(source, /\{\{\s*bossName\s*\}\}/)
})

test('world districts use distinct tiled maps', () => {
  const atlas = readJson('packages/world/atlas.json')
  const hubs = atlas.settlements
    .filter((settlement) => settlement.districtIds.length)
    .map((settlement) => atlas.maps.find((map) => map.id === settlement.hubMapId)?.tiledId)
  assert.equal(new Set(hubs).size, hubs.length)
})

test('generated pixel assets are hard-alpha and match their manifest', () => {
  const manifest = readJson('assets/source/asset-manifest.json')
  for (const asset of manifest.assets) {
    const file = path.join(root, asset.output)
    assert.ok(fs.existsSync(file), `${asset.id} output is missing`)
    const png = PNG.sync.read(fs.readFileSync(file))
    assert.equal(png.width, asset.width)
    assert.equal(png.height, asset.height)
    for (let i = 3; i < png.data.length; i += 4) {
      assert.ok(
        png.data[i] === 0 || png.data[i] === 255,
        `${asset.id} has soft alpha at pixel ${(i - 3) / 4}`
      )
    }
  }
})

test('all authored product maps use base64 tile data', () => {
  const atlas = readJson('packages/world/atlas.json')
  for (const map of atlas.maps) {
    const source = fs.readFileSync(path.join(root, 'src/tiled', `${map.tiledId}.tmx`), 'utf8')
    assert.match(source, /<data encoding="base64">/, map.tiledId)
    assert.doesNotMatch(source, /encoding="csv"/, map.tiledId)
  }
})

