import { readFileSync, existsSync } from 'node:fs'
import { validateContentPack } from './schema'
import { resolveActivePackId } from './pack-id'
import { packJsonPath, listPackIds } from './registry'

const arg = process.argv[2]
const packId = resolveActivePackId(arg)
const packPath = packJsonPath(packId)

if (!existsSync(packPath)) {
  console.error(`Pack not found: ${packPath}`)
  console.error(`Available: ${listPackIds().join(', ') || '(none)'}`)
  process.exit(1)
}

const raw = JSON.parse(readFileSync(packPath, 'utf8'))

try {
  const pack = validateContentPack(raw)
  console.log(`OK: ${pack.id}@${pack.version} (${pack.topic})`)
  process.exit(0)
} catch (err) {
  console.error(`Pack validation failed for ${packId}:`)
  console.error(err)
  process.exit(1)
}
