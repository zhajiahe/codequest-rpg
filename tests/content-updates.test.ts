import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyUpdate, stage } from '../scripts/content-updates'

const read = (path: string) => JSON.parse(readFileSync(new URL('../' + path, import.meta.url), 'utf8'))
const base = read('packages/content/packs/jp-sakura-village/pack.json')
const first = () => read('content-updates/jp-sakura-village/01.json')

test('content pipeline rejects incompatible versions, edits, graph and trigger errors', () => {
  const original = structuredClone(base)
  for (const mutate of [
    u => { u.fromVersion = '1.0.0' },
    u => { u.toVersion = u.fromVersion },
    u => { u.add.maps = [] },
    u => { u.add.knowledgePoints[0].id = base.knowledgePoints[0].id },
    u => { u.add.quests[0].prerequisites = [u.add.quests[0].id] },
    u => { u.add.quests[0].prerequisites = ['quest.unknown'] },
    u => { u.add.activities[0].correctChoiceId = 'choice.missing' },
    u => { u.add.quests[0].repeatable = true },
    u => {
      u.add.quests[0].triggerNpcId = 'npc-sakura-shopkeeper'
      u.add.quests[0].npcIds = ['npc-sakura-shopkeeper']
    },
  ] as Array<(u: any) => void>) {
    const invalid = first()
    mutate(invalid)
    assert.throws(() => applyUpdate(base, invalid))
  }
  const next = applyUpdate(base, first())
  assert.throws(() => applyUpdate(next, first()), /wrong base version/)
  assert.deepEqual(base, original)
})

test('review records are strict, independent and bound to cumulative content', () => {
  const u = first()
  for (const role of ['language', 'rights', 'playtest']) u.reviews[role] = { status: 'pending' }
  u.source.license = 'MIT'
  const { pending, sha256 } = stage(base, u)
  assert.deepEqual(pending, ['language', 'rights', 'playtest'])
  u.reviews.language = { status: 'approved', reviewer: 'fixture' }
  assert.throws(() => stage(base, u))
  for (const role of pending) {
    u.reviews[role] = { status: 'approved', reviewer: 'fixture-' + role,
      reviewedAt: '2020-01-01T00:00:00Z', evidence: 'synthetic test only', sha256 }
  }
  assert.deepEqual(stage(base, u).pending, [])
  const duplicate = structuredClone(u)
  duplicate.reviews.rights = duplicate.reviews.language
  assert.throws(() => stage(base, duplicate), /independent/)
  u.add.quests[0].title += ' modified'
  assert.throws(() => stage(base, u), /stale review/)
})
