import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  validateContentPack,
  type ContentPack,
} from './schema'
import { validateAnyPack, type AnyContentPack } from './index'
import { DEFAULT_PACK_ID, resolveActivePackId } from './pack-id'

const __dirname = dirname(fileURLToPath(import.meta.url))
export const PACKS_DIR = resolve(__dirname, 'packs')

export { DEFAULT_PACK_ID, resolveActivePackId }

export function listPackIds(): string[] {
  if (!existsSync(PACKS_DIR)) return []
  return readdirSync(PACKS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .filter((id) => existsSync(join(PACKS_DIR, id, 'pack.json')))
    .sort()
}

export function packJsonPath(packId: string): string {
  return join(PACKS_DIR, packId, 'pack.json')
}

export function manifestJsonPath(packId: string): string {
  return join(PACKS_DIR, packId, 'manifest.json')
}

export function loadPackRaw(packId: string): unknown {
  const path = packJsonPath(packId)
  if (!existsSync(path)) {
    throw new Error(
      `Pack "${packId}" not found at ${path}. Available: ${listPackIds().join(', ') || '(none)'}`
    )
  }
  return JSON.parse(readFileSync(path, 'utf8'))
}

export function loadAndValidatePack(packId?: string): ContentPack {
  const id = resolveActivePackId(packId)
  return validateContentPack(loadPackRaw(id))
}

export function loadAndValidateAnyPack(packId?: string): AnyContentPack {
  const id = resolveActivePackId(packId)
  return validateAnyPack(loadPackRaw(id))
}
