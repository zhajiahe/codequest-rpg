import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const manifestPath = path.join(root, 'assets', 'source', 'asset-manifest.json')
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))

const rgba = (hex, alpha = 255) => {
  const value = Number.parseInt(hex.slice(1), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255, alpha]
}

function canvas(width, height) {
  const image = new PNG({ width, height })
  image.data.fill(0)
  const set = (x, y, color) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return
    const offset = (y * width + x) * 4
    image.data.set(color, offset)
  }
  const rect = (x, y, w, h, color) => {
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) set(xx, yy, color)
    }
  }
  return { image, set, rect }
}

const palette = Object.fromEntries(
  Object.entries(manifest.palette).map(([name, hex]) => [name, rgba(hex)])
)

function emblem() {
  const c = canvas(32, 32)
  c.rect(4, 4, 24, 24, palette.ink)
  c.rect(4, 4, 24, 2, palette.gold)
  c.rect(4, 26, 24, 2, palette.gold)
  c.rect(4, 4, 2, 24, palette.gold)
  c.rect(26, 4, 2, 24, palette.gold)
  c.rect(9, 9, 3, 14, palette.cyan)
  c.rect(12, 9, 7, 3, palette.cyan)
  c.rect(12, 20, 7, 3, palette.cyan)
  c.rect(18, 17, 3, 6, palette.cyan)
  c.rect(18, 18, 7, 3, palette.gold)
  c.rect(22, 21, 3, 3, palette.gold)
  return c.image
}

function gopherSign() {
  const c = canvas(32, 32)
  c.rect(5, 7, 22, 15, palette.ink)
  c.rect(6, 8, 20, 13, palette.gold)
  c.rect(8, 10, 16, 9, palette.grass)
  c.rect(9, 12, 4, 4, palette.ink)
  c.rect(19, 12, 4, 4, palette.ink)
  c.rect(13, 16, 6, 2, palette.gold)
  c.rect(14, 22, 4, 8, palette.stone)
  return c.image
}

function nilGlyph() {
  const c = canvas(32, 32)
  c.rect(3, 3, 26, 26, palette.ink)
  for (let i = 0; i < 18; i++) {
    c.rect(7 + i, 7 + i, 2, 2, palette.cyan)
    c.rect(23 - i, 7 + i, 2, 2, palette.danger)
  }
  c.rect(13, 13, 6, 6, palette.gold)
  c.rect(15, 15, 2, 2, palette.ink)
  return c.image
}

function agenticSigil() {
  const c = canvas(32, 32)
  c.rect(4, 4, 24, 24, palette.ink)
  c.rect(14, 7, 4, 18, palette.cyan)
  c.rect(7, 14, 18, 4, palette.cyan)
  c.rect(8, 8, 5, 5, palette.gold)
  c.rect(19, 8, 5, 5, palette.gold)
  c.rect(8, 19, 5, 5, palette.gold)
  c.rect(19, 19, 5, 5, palette.gold)
  c.rect(15, 15, 2, 2, palette.danger)
  return c.image
}

const factories = {
  'codequest-emblem': emblem,
  'gopher-sign': gopherSign,
  'nil-glyph': nilGlyph,
  'agentic-sigil': agenticSigil,
}

const errors = []
for (const asset of manifest.assets) {
  const factory = factories[asset.id]
  if (!factory) {
    errors.push(`${asset.id}: no deterministic generator`)
    continue
  }
  const image = factory()
  if (image.width !== asset.width || image.height !== asset.height) {
    errors.push(`${asset.id}: generated ${image.width}x${image.height}, expected ${asset.width}x${asset.height}`)
  }
  if (asset.width % asset.frameWidth || asset.height % asset.frameHeight) {
    errors.push(`${asset.id}: dimensions are not divisible by frame dimensions`)
  }
  for (let i = 3; i < image.data.length; i += 4) {
    if (image.data[i] !== 0 && image.data[i] !== 255) {
      errors.push(`${asset.id}: contains a soft alpha edge`)
      break
    }
  }
  const output = path.join(root, asset.output)
  fs.mkdirSync(path.dirname(output), { recursive: true })
  fs.writeFileSync(output, PNG.sync.write(image, { colorType: 6 }))
  console.log(`built ${asset.id} -> ${path.relative(root, output)}`)
}

if (errors.length) {
  for (const error of errors) console.error(`- ${error}`)
  process.exit(1)
}

console.log(`Asset build passed: ${manifest.assets.length} generated assets`)

