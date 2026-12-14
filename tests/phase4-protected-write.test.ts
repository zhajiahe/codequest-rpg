import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CodequestSaveStorageStrategy, getLastSaveLoadDiagnostic } from '../src/modules/codequest-core/save'
import { setActivePackOverride, getSaveStorageKey } from '../src/modules/codequest-core/pack'
import { LearningProfileStore, createInitialLearningProfile } from '../src/modules/codequest-core/learning-profile'

test('M6: real checkpoint and exposure writes protect rejected data even on new game', async t => {
  const id = 'jp-sakura-village'
  setActivePackOverride(id)
  const key = getSaveStorageKey(id)
  const store = new LearningProfileStore()
  const strategy = new CodequestSaveStorageStrategy()
  const raw = readFileSync(new URL('./fixtures/saves/jp-sakura-village-v1-mid-quest.json', import.meta.url), 'utf8')
  const data = new Map<string, string>()
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v) },
    removeItem: (k: string) => { data.delete(k) },
  }
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    setActivePackOverride(null)
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
  const player = {} as never
  const save = () => strategy.save(player, 0, JSON.parse(raw)[0].snapshot, {} as never)
  for (const scenario of ['empty', 'malformed', 'future']) {
    const future = scenario === 'future'
    const reason = future ? 'unsupported_future_version' : 'corrupted'
    for (const target of [key, store.key]) {
      data.clear()
      const invalid = target === key
        ? JSON.stringify([{ snapshot: JSON.stringify({ cqSaveSchema: 99 }) }])
        : JSON.stringify({ ...createInitialLearningProfile(), schemaVersion: 99 })
      data.set(target, future ? invalid : scenario === 'empty' ? '' : '{')
      const before = new Map(data)
      await assert.rejects(save(), /存档受保护/)
      assert.equal(getLastSaveLoadDiagnostic(id)?.reason, reason)
      if (target === store.key) assert.equal(store.save(storage, createInitialLearningProfile()).ok, false)
      assert.deepEqual(data, before)
    }
  }
  // A compatible backup unlocks saving without a sticky diagnostic.
  data.clear()
  data.set(key, raw)
  await save()
  assert.equal(getLastSaveLoadDiagnostic(id), null)
  assert.equal(store.save(storage, createInitialLearningProfile()).ok, true)
})
