import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validateSituationalPack, jpSakuraVillagePackRaw } from '../packages/content'
import { applyBackup, exportBackup, previewBackup, MAX_BACKUP_BYTES } from '../src/modules/codequest-core/backup'
import { GAME_KEY, PROFILE_KEY, JOURNAL_KEY, checksum } from '../src/modules/codequest-core/backup-journal'
import { LearningProfileStore } from '../src/modules/codequest-core/learning-profile'
import { loadAndMigrateSaveFromStorage } from '../src/modules/codequest-core/save-migration'
import { CodequestSaveStorageStrategy } from '../src/modules/codequest-core/save'
import { applyShopPurchase, applyShopRefund } from '../src/modules/codequest-core/situational-rules'
import { setActivePackOverride } from '../src/modules/codequest-core/pack'

const pack = validateSituationalPack(jpSakuraVillagePackRaw)
function memory() {
  const map = new Map<string, string>()
  return {
    map, getItem: (k: string) => map.get(k) ?? null,
    setItem(k: string, v: string) { map.set(k, v) },
    removeItem(k: string) { map.delete(k) },
  }
}
function source(name = 'mid-quest') {
  const storage = memory()
  storage.setItem(GAME_KEY, readFileSync(new URL('./fixtures/saves/jp-sakura-village-v1-' +
    name + '.json', import.meta.url), 'utf8'))
  const result = loadAndMigrateSaveFromStorage(storage, pack, GAME_KEY)
  assert.ok(result.ok && result.migrated)
  return storage
}
function file(storage = source()) {
  const result = exportBackup(pack, storage)
  assert.ok(result.ok)
  return result.text
}
function plan(storage: ReturnType<typeof memory>, text = file()) {
  const result = previewBackup(text, pack, storage)
  assert.ok(result.ok)
  return result.preview
}

test('real migrated Sakura save + entire profile restored byte for byte, then loaded through game strategy', async t => {
  const src = source()
  const profile = JSON.parse(src.getItem(PROFILE_KEY)!)
  profile.evidenceLog[0].rawInput = '入力例'
  profile.helpOpenedByPack['another-pack'] = {}
  src.setItem(PROFILE_KEY, JSON.stringify(profile))
  const dest = memory()
  assert.equal(exportBackup(pack, dest).ok, false)
  const preview = plan(dest, file(src))
  assert.equal(preview.evidenceCount, profile.evidenceLog.length)
  assert.equal(preview.hasLocalGame, false)
  assert.equal(dest.map.size, 0)
  assert.ok(!applyBackup({ ...preview }, pack, dest).ok)
  assert.ok(applyBackup(preview, pack, dest).ok)
  assert.deepEqual(dest.map, src.map)
  assert.ok(!applyBackup(preview, pack, dest).ok)
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    setActivePackOverride(null)
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: dest })
  setActivePackOverride(pack.id)
  const slot = await new CodequestSaveStorageStrategy().get({} as never, 0)
  assert.ok(slot)
  assert.equal(JSON.parse(JSON.parse(slot.snapshot).variables.cq_situational_state).errand.stage, 'item_bought')
  assert.deepEqual(dest.map, src.map)
})

test('bad envelope, foreign, malformed, future, deep or unsupported payloads rejected before write', () => {
  const dest = source()
  const before = new Map(dest.map)
  const text = file()
  const reject = (raw: string) => assert.ok(!previewBackup(raw, pack, dest).ok)
  for (const bad of ['{', text.replace('sakura', 'other'), text.replace('item_bought', 'completed'),
    ' '.repeat(MAX_BACKUP_BYTES + 1),
    '['.repeat(50) + ']'.repeat(50)]) reject(bad)
  for (const change of [
    (d: any) => d.version++,
    (d: any) => d.packId = 'foreign-pack',
    (d: any) => d.arbitrary = true,
    (d: any) => d.learning = '{}',
    (d: any) => d.learning = JSON.stringify({ ...JSON.parse(d.learning), schemaVersion: 99 }),
    (d: any) => d.game = d.game.replace('item_bought', 'bogus'),
    (d: any) => d.game = d.game.replace('jp-sakura-village', 'foreign-pack'),
    (d: any) => d.game = d.game.replace('cqSaveSchema\\":2', 'cqSaveSchema\\":9'),
    (d: any) => d.game = '[null]',
    (d: any) => d.game = d.game.replace('walletYen', 'constructor'),
  ]) {
    const { checksum: _, ...data } = JSON.parse(text)
    change(data)
    reject(JSON.stringify({ ...data, checksum: checksum(JSON.stringify(data)) }))
  }
  assert.deepEqual(dest.map, before)
})

test('protect empty strings, legacy fallback, future records and concurrent edits', () => {
  for (const key of [GAME_KEY, PROFILE_KEY, ...pack.save.legacyStorageKeys]) {
    for (const value of ['', '{', '{"schemaVersion":999}']) {
      const dest = memory()
      const p = plan(dest)
      dest.setItem(key, value)
      assert.ok(!applyBackup(p, pack, dest).ok)
      assert.ok(!previewBackup(file(), pack, dest).ok)
      assert.deepEqual([...dest.map], [[key, value]])
    }
  }
  const dest = source()
  const p = plan(dest)
  dest.setItem(PROFILE_KEY, dest.getItem(PROFILE_KEY)! + ' ')
  const before = new Map(dest.map)
  assert.ok(!applyBackup(p, pack, dest).ok)
  assert.deepEqual(dest.map, before)
})

test('quota at journal or either key rolls back existing and absent records exactly', () => {
  for (const key of [JOURNAL_KEY, GAME_KEY, PROFILE_KEY]) {
    for (const dest of [memory(), source('completed')]) {
      const before = new Map(dest.map)
      const p = plan(dest)
      const write = dest.setItem
      dest.setItem = (k, v) => {
        if (k === key) throw new Error('quota')
        write(k, v)
      }
      assert.ok(!applyBackup(p, pack, dest).ok)
      assert.deepEqual(dest.map, before)
    }
  }
})

test('interrupted rollback gates loads and saves until recovery; divergent tab bytes never overwritten', () => {
  const dest = source('completed')
  const before = new Map(dest.map)
  const write = dest.setItem
  const p = plan(dest)
  dest.setItem = (k, v) => {
    if (k === PROFILE_KEY || (k === GAME_KEY && v === before.get(k))) throw new Error('blocked')
    write(k, v)
  }
  assert.ok(!applyBackup(p, pack, dest).ok)
  assert.ok(dest.map.has(JOURNAL_KEY))
  const load = () => loadAndMigrateSaveFromStorage(dest, pack, GAME_KEY)
  assert.ok(!load().ok)
  const store = new LearningProfileStore()
  assert.ok(!store.load(dest).ok)
  assert.ok(!store.save(dest, JSON.parse(before.get(PROFILE_KEY)!)).ok)
  dest.setItem = write
  write(PROFILE_KEY, 'other-tab')
  assert.ok(!load().ok)
  assert.equal(dest.getItem(PROFILE_KEY), 'other-tab')
  write(PROFILE_KEY, before.get(PROFILE_KEY)!)
  assert.ok(load().ok)
  assert.deepEqual(dest.map, before)
})

test('item_bought requires a purchase; legitimate wrong purchases survive restore and remain refundable', () => {
  const src = source()
  const { checksum: _, ...data } = JSON.parse(file(src))
  const slots = JSON.parse(data.game)
  const snap = JSON.parse(slots[0].snapshot)
  const game = JSON.parse(snap.variables.cq_situational_state)
  const encode = (state: typeof game) => {
    snap.variables.cq_situational_state = JSON.stringify(state)
    slots[0].snapshot = JSON.stringify(snap)
    return JSON.stringify(slots)
  }
  for (const change of [{ bagItem: null }, { stage: 'delivered' },
    { bagItem: { itemId: 'item.unknown', quantity: 3 } }, { bagItem: { itemId: 'item.ringo', quantity: 99 } }]) {
    data.game = encode({ ...game, errand: { ...game.errand, ...change } })
    src.setItem(GAME_KEY, data.game)
    assert.ok(!exportBackup(pack, src).ok)
    const text = JSON.stringify({ ...data, checksum: checksum(JSON.stringify(data)) })
    assert.ok(!previewBackup(text, pack, memory()).ok)
  }
  const ready = applyShopRefund(pack, game).state
  for (const id of ['item.mikan', 'item.ringo']) {
    const purchase = applyShopPurchase(pack, ready, id, 2)
    assert.ok(purchase.ok)
    src.setItem(GAME_KEY, encode(purchase.state))
    const dest = memory()
    assert.ok(applyBackup(plan(dest, file(src)), pack, dest).ok)
    const loaded = loadAndMigrateSaveFromStorage(dest, pack, GAME_KEY)
    assert.ok(loaded.ok && loaded.slot)
    const state = JSON.parse(JSON.parse(loaded.slot.snapshot).variables.cq_situational_state)
    assert.deepEqual(applyShopRefund(pack, state).state, ready)
  }
})

test('2.3 exported bytes rehearse in 2.4; rollback, continue and preserve original learning', async () => {
  const { rehearseBackup, target } = await import('../scripts/rehearse-sakura-backup')
  const original = source()
  const initial = new Map(original.map)
  const old = file(original)
  const { state, upgraded, pending } = rehearseBackup(old)
  assert.deepEqual(pending, ['language', 'rights', 'playtest'])
  assert.equal(state.packVersion, '2.4.0')
  assert.equal(state.quests['quest.sakura.rain-plan'].status, 'not_started')
  const refund = applyShopRefund(target, state)
  assert.ok(refund.ok)
  assert.equal(refund.state.errand.walletYen, 500)
  assert.ok(applyShopPurchase(target, refund.state, 'item.ringo', 3).ok)
  assert.equal(JSON.parse(upgraded).learning, initial.get(PROFILE_KEY))
  assert.ok(!previewBackup(upgraded, pack, original).ok)
  assert.throws(() => rehearseBackup(upgraded))
  assert.throws(() => rehearseBackup(old.replace('item_bought', 'completed')))
  assert.throws(() => rehearseBackup(' '.repeat(MAX_BACKUP_BYTES + 1)))
  assert.deepEqual(original.map, initial)
  const dest = memory()
  const preview = previewBackup(upgraded, target, dest)
  assert.ok(preview.ok)
  const write = dest.setItem
  dest.setItem = (k, v) => {
    if (k === PROFILE_KEY) throw new Error('quota')
    write(k, v)
  }
  assert.ok(!applyBackup(preview.preview, target, dest).ok)
  assert.equal(dest.map.size, 0)
})
