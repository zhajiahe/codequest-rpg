import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { agenticVsGenaiPackRaw, goBasicsPackRaw, validateContentPack } from '../packages/content'
import { GAME_KEY, PROFILE_KEY, JOURNAL_KEY } from '../src/modules/codequest-core/backup-journal'
import { loadAndMigrateSaveFromStorage } from '../src/modules/codequest-core/save-migration'

for (const raw of [goBasicsPackRaw, agenticVsGenaiPackRaw]) {
  const pack = validateContentPack(raw)
  test(pack.id + ': Continue and migration never touch an interrupted Sakura restore', () => {
    const key = 'codequest-save-' + pack.id
    const input = readFileSync(new URL('./fixtures/saves/' + pack.id + '-mid-quest.json', import.meta.url), 'utf8')
    const data = new Map([[key, input], [JOURNAL_KEY, 'invalid'], [GAME_KEY, 'protected'], [PROFILE_KEY, 'protected']])
    const accessed = new Set<string>()
    let quota = false
    const storage = {
      getItem(k: string) { accessed.add(k); return data.get(k) ?? null },
      setItem(k: string, v: string) {
        accessed.add(k)
        if (quota) throw new Error('quota')
        data.set(k, v)
      },
      removeItem(k: string) { accessed.add(k); data.delete(k) },
    }
    const load = () => loadAndMigrateSaveFromStorage(storage, pack, key)
    const result = load()
    assert.ok(result.ok && result.slot)
    assert.equal(JSON.parse(result.slot.snapshot).cqPackId, pack.id)
    // Missing scope forces a write even for an otherwise current classic map.
    data.set(key, input)
    quota = true
    const failed = load()
    assert.ok(!failed.ok && failed.reason === 'write_failed')
    assert.equal(data.get(key), input)
    assert.deepEqual([...accessed], [key])
  })
}
