// Dry run only. Never write the active registry, save, or build tree.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { validateSituationalPack } from '../packages/content/situational-schema'
import { packJsonPath } from '../packages/content/registry'

const text = z.string().trim().min(1)
const review = z.discriminatedUnion('status', [
  z.object({ status: z.literal('pending') }).strict(),
  z.object({
    status: z.literal('approved'), reviewer: text, evidence: text,
    reviewedAt: z.string().datetime(), sha256: z.string().regex(/^[a-f0-9]{64}$/),
  }).strict(),
])
const additions = z.array(z.record(z.string(), z.unknown())).min(1)
const updateSchema = z.object({
  fromVersion: text, toVersion: text, author: text, goal: text,
  source: z.object({
    kind: z.literal('original'), license: text, references: z.array(text).min(1),
  }).strict(),
  reviews: z.object({ language: review, rights: review, playtest: review }).strict(),
  add: z.object({ knowledgePoints: additions, activities: additions, quests: additions }).strict(),
}).strict()

const packId = 'jp-sakura-village'
const npc = 'npc-sakura-kenji'
export function stage(base: unknown, candidate: unknown) {
  const before = validateSituationalPack(base)
  const { reviews, ...body } = updateSchema.parse(candidate)
  const { add, fromVersion, toVersion } = body
  assert.equal(before.id, packId)
  assert.equal(fromVersion, before.version, 'wrong base version')
  const [major, minor] = before.version.split('.')
  assert.equal(toVersion, major + '.' + (Number(minor) + 1) + '.0', 'expected next minor version')
  const pack = validateSituationalPack({
    ...before, version: toVersion,
    knowledgePoints: [...before.knowledgePoints, ...add.knowledgePoints],
    activities: [...before.activities, ...add.activities],
    quests: [...before.quests, ...add.quests],
  })

  // Existing revisit path only. Schema-valid arbitrary NPCs may have no interaction.
  const quests = pack.quests.slice(before.quests.length)
  const activities = pack.activities.slice(before.activities.length)
  const prior = new Set(before.quests.filter(q => q.status === "active" && q.kind !== "review").map(q => q.id))
  for (const q of quests) {
    assert(q.status === 'active' && q.kind === 'side' && !q.repeatable && q.triggerNpcId === npc,
      'only nonrepeatable Kenji side quests are supported')
    assert.deepEqual(q.npcIds, [npc])
    assert(q.prerequisites.length && q.prerequisites.every(id => prior.has(id)),
      "requires an active prior quest")
    prior.add(q.id)
  }
  assert.deepEqual(quests.flatMap(q => q.activityIds).sort(), activities.map(a => a.id).sort(),
    'each new activity must be used exactly once')
  for (const a of activities) {
    assert(a.kind === 'contextual-choice' && a.status === 'active', 'expected active contextual choice')
  }
  for (const kp of pack.knowledgePoints.slice(before.knowledgePoints.length)) {
    assert(kp.status === 'active' && activities.some(a => a.knowledgePointIds.includes(kp.id)),
      'new knowledge point must be active and exercised')
  }

  // Evidence binding only, not signature verification. Maintainers verify identity and records.
  const sha256 = createHash('sha256').update(JSON.stringify({ body, pack })).digest('hex')
  const pending: string[] = []
  const people = new Set([body.author.toLowerCase()])
  for (const [role, record] of Object.entries(reviews)) {
    if (record.status === 'pending') {
      pending.push(role)
      continue
    }
    assert.equal(record.sha256, sha256, 'stale review: ' + role)
    assert(Date.parse(record.reviewedAt) <= Date.now(), 'invalid or future review date')
    if (role === 'rights') assert.equal(body.source.license, 'MIT', 'expected reviewed MIT declaration')
    const name = record.reviewer.toLowerCase()
    assert(!/^(pending|tbd|unknown|todo|n\/a|待审核)$/i.test(name), 'placeholder reviewer')
    assert(!people.has(name), 'reviewers must be independent')
    people.add(name)
  }
  return { pack, pending, sha256 }
}

export function applyUpdate(base: unknown, candidate: unknown) {
  return stage(base, candidate).pack
}

function check(mode?: string) {
  const dir = new URL('../content-updates/' + packId + '/', import.meta.url)
  const files = readdirSync(dir).filter(file => file.endsWith('.json')).sort()
  assert(files.length >= 2, 'expected at least two consecutive updates')
  let pack = validateSituationalPack(JSON.parse(readFileSync(packJsonPath(packId), 'utf8')))
  const blockers: string[] = []
  for (const [i, file] of files.entries()) {
    assert.equal(file, String(i + 1).padStart(2, '0') + '.json', 'update sequence gap')
    const result = stage(pack, JSON.parse(readFileSync(new URL(file, dir), 'utf8')))
    pack = result.pack
    console.error(file, pack.version, 'dry run sha256:', result.sha256)
    const harness = fileURLToPath(new URL('./harness-check.ts', import.meta.url))
    const child = spawnSync(process.execPath, ['--import', 'tsx', harness, packId, '--candidate-stdin'], {
      input: JSON.stringify(pack), stdio: ['pipe', 2, 2],
    })
    if (child.error) throw child.error
    assert.equal(child.status, 0, 'candidate harness failed')
    if (result.pending.length) blockers.push(file + ': ' + result.pending.join(', '))
  }
  if (mode === '--preview') console.log(JSON.stringify(pack, null, 2))
  console.error('Dry run complete. No pack written or published.')
  if (blockers.length) {
    console.error('REVIEW_PENDING', blockers.join('; '))
    if (mode === '--release') process.exitCode = 2
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    assert(process.argv.length === 2 || (process.argv.length === 3 && ['--release', '--preview'].includes(process.argv[2])))
    check(process.argv[2])
  } catch (error) {
    console.error('INVALID_UPDATE', error)
    process.exitCode = 1
  }
}
