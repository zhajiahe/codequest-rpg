import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { jpSakuraVillagePackRaw, validateSituationalPack } from '../packages/content'
import { LearningProfileStore } from '../src/modules/codequest-core/learning-profile'
import { loadAndMigrateSaveFromStorage } from '../src/modules/codequest-core/save-migration'

const pack = validateSituationalPack(jpSakuraVillagePackRaw)
const primary = 'codequest-save-jp-sakura-village'
const legacy = 'codequest-prototype-save-jp-sakura-village'
const profile = new LearningProfileStore()
const fixture = (name: string) => readFileSync(new URL('./fixtures/' + name + '.json', import.meta.url), 'utf8')

for (const fault of [profile.key, primary]) {
  test('M6: preserve populated profile and sibling slot on failed write to ' + fault, () => {
    const mid = JSON.parse(fixture('saves/jp-sakura-village-v1-mid-quest'))[0]
    const done = JSON.parse(fixture('saves/jp-sakura-village-v1-completed'))[0]
    const data = new Map([
      [primary, JSON.stringify([done, mid], null, 2)],
      [profile.key, fixture('learning/profile-v1')],
    ])
    const before = new Map(data)
    let fail = true
    const load = () => loadAndMigrateSaveFromStorage({
      getItem: key => data.get(key) ?? null,
      setItem(key, value) {
        if (fail && key === fault) throw new Error('quota exhausted')
        data.set(key, value)
      },
      removeItem: key => { data.delete(key) },
    }, pack, primary, profile)
    const failed = load()
    assert.ok(!failed.ok && failed.reason === 'write_failed')
    assert.deepEqual(data, before)
    fail = false
    const first = load()
    assert.ok(first.ok && first.slot)
    assert.deepEqual(JSON.parse(data.get(primary)!)[1], mid)
    const second = load()
    assert.ok(second.ok && second.slot)
    assert.deepEqual(second.learningProfile.evidenceLog, first.learningProfile.evidenceLog)
    assert.deepEqual(second.slot, first.slot)
  })
}

test('M6: never silently replace damaged primary progress with an older valid backup', () => {
  const data = new Map([[primary, '{'], [legacy, fixture('saves/jp-sakura-village-v1-mid-quest')]])
  const result = loadAndMigrateSaveFromStorage({
    getItem: key => data.get(key) ?? null,
    setItem: () => assert.fail('unexpected overwrite'),
    removeItem: () => assert.fail('unexpected removal'),
  }, pack, primary, profile)
  assert.ok(!result.ok && result.reason === 'corrupted')
})

test('M7: a duplicated quest ID must block pack validation', () => {
  const invalid = structuredClone(jpSakuraVillagePackRaw)
  invalid.quests.push(structuredClone(invalid.quests.at(-1)!))
  assert.throws(() => validateSituationalPack(invalid), /duplicate|unique/i)
})
