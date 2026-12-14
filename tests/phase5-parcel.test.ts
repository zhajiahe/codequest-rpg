import assert from 'node:assert/strict'
import test from 'node:test'
import { getSituationalPack, setActivePackOverride } from '../src/modules/codequest-core/pack'
import { openSituationalNpc, resetSituationalSession, getSituationalState } from '../src/modules/codequest-core/situational'
import {
  createInitialGameState, applyNoticeRead, applyAcceptErrand, applyShopPurchase, serializeGameState,
} from '../src/modules/codequest-core/situational-rules'

test('NPC runtime: optional shop revisit after Kenji, transfer once, restored practice and assisted retry', async t => {
  setActivePackOverride('jp-sakura-village')
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const storage = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  } })
  t.after(() => {
    resetSituationalSession()
    setActivePackOverride(null)
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const pack = getSituationalPack()
  const accepted = applyAcceptErrand(pack, applyNoticeRead(pack, createInitialGameState(pack)))
  let snapshot = serializeGameState(applyShopPurchase(pack, accepted, 'item.ringo', 3).state)
  let checkpoint = snapshot
  const events = new Map<string, (data: unknown) => Promise<void>>()
  let panel: any
  const player = {
    id: 'parcel-player', getVariable: () => snapshot,
    setVariable: (_: string, value: string) => { snapshot = value },
    save: () => { checkpoint = snapshot }, showNotification: () => {},
    gui: () => ({
      open: (payload: unknown) => { panel = payload },
      on: (key: string, fn: (data: unknown) => Promise<void>) => events.set(key, fn),
    }),
  } as never
  const open = (npc: string) => openSituationalNpc(player, 'npc-sakura-' + npc)
  const choose = (choiceId: string) => events.get('choice')!({ activityInstanceId: panel.activityInstanceId, choiceId })
  const parcel = () => events.get('start-side')!({ questId: 'quest.sakura.parcel-route' })
  await open('hanako')
  await choose('change-200')
  await open('shopkeeper')
  assert.deepEqual(panel.sideChoices, [])
  await parcel()
  assert.equal(panel.mode, 'dialogue')
  await open('kenji')
  await choose('epi-thanks')
  await open('kenji')
  await events.get('start-review')!({})
  await choose('change-200')
  await choose('dir-east')
  const before = getSituationalState(player)
  for (let i = 0; i < 3; i++) {
    await open('shopkeeper')
    assert.match(panel.sideChoices[0].when, /下次复习/)
    await parcel()
    if (i === 2) await choose('parcel-east')
    await choose('parcel-north')
    assert.equal(panel.mode, 'complete')
    assert.equal(panel.completeSummary.stats.transferActivityCount, 1)
    resetSituationalSession()
    snapshot = checkpoint
    const restored = getSituationalState(player)
    assert.equal(restored.quests['quest.sakura.parcel-route'].completedCount, i + 1)
    assert.deepEqual(restored.errand, before.errand)
    assert.deepEqual(restored.claimedRewardIds, before.claimedRewardIds)
  }
  const profile = JSON.parse(storage.get('codequest-learning-profile')!)
  assert.deepEqual(profile.evidenceLog.filter((e: any) => e.activityId === 'act.sakura.parcel-route' &&
    e.evidenceKind !== 'exposure').map((e: any) => e.evidenceKind),
  ['transfer', 'independent_correct', 'incorrect', 'assisted_correct'])
})
