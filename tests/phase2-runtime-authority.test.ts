import assert from 'node:assert/strict'
import test from 'node:test'
import { setActivePackOverride, getSituationalPack } from '../src/modules/codequest-core/pack'
import { openSituationalNpc, resetSituationalSession, getSituationalState } from '../src/modules/codequest-core/situational'
import { createInitialGameState, applyNoticeRead, applyAcceptErrand, serializeGameState } from '../src/modules/codequest-core/situational-rules'
import { LearningProfileStore } from '../src/modules/codequest-core/learning-profile'

test('M2/M8 shop, change and epilogue bind to the current attempt across refund, restore and new story', async t => {
  setActivePackOverride('jp-sakura-village')
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const data = new Map<string, string>()
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v) },
    removeItem: (k: string) => { data.delete(k) },
  }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
  t.after(() => {
    resetSituationalSession()
    setActivePackOverride(null)
    if (prior) Object.defineProperty(globalThis, 'localStorage', prior)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const pack = getSituationalPack()
  const accepted = serializeGameState(applyAcceptErrand(pack, applyNoticeRead(pack, createInitialGameState(pack))))
  let snapshot = accepted
  let checkpoint = accepted
  const events = new Map<string, (payload: unknown) => Promise<void>>()
  let panel: { activityInstanceId: string }
  const player = {
    id: 'shop-run', getVariable: () => snapshot,
    setVariable: (_: string, v: string) => { snapshot = v },
    save: () => { checkpoint = snapshot }, showNotification: () => {},
    gui: () => ({
      update: () => {},
      open: (payload: typeof panel) => { panel = payload },
      on: (key: string, fn: (payload: unknown) => Promise<void>) => events.set(key, fn),
    }),
  } as never
  const open = (npc: string) => openSituationalNpc(player, 'npc-sakura-' + npc)
  const emit = (key: string, payload = {}) => events.get(key)!(payload)
  const unchanged = async (key: string, payload: object) => {
    const before = [snapshot, checkpoint, new Map(data)]
    await emit(key, payload)
    assert.deepEqual([snapshot, checkpoint, data], before)
  }
  const id = () => panel.activityInstanceId
  const order = { itemId: 'item.ringo', quantity: 3 }
  const seen = new Set<string>()
  for (let round = 0; round < 3; round++) {
    resetSituationalSession()
    snapshot = accepted
    await open('shopkeeper')
    const original = id()
    assert.ok(original && !seen.has(original))
    seen.add(original)
    await unchanged('buy', order)
    await unchanged('help', { level: 'translation', activityInstanceId: 'expired' })
    const wrong = { itemId: round ? 'item.ringo' : 'item.mikan', quantity: round ? 2 : 3, activityInstanceId: original }
    await emit('buy', wrong)
    await unchanged('buy', wrong)
    await open('hanako')
    await unchanged('refund', {})
    await open('shopkeeper')
    await emit('refund')
    assert.equal(getSituationalState(player).errand.walletYen, 500)
    const refunded = id()
    resetSituationalSession()
    snapshot = checkpoint
    await open('shopkeeper')
    await unchanged('buy', { ...order, activityInstanceId: refunded })
    if (round === 1) await emit('help', { level: 'translation', activityInstanceId: id(), sceneKey: 'shop.open' })
    const purchase = { ...order, activityInstanceId: id(), helpUsed: round ? [] : ['translation'] }
    await emit('buy', purchase)
    await unchanged('buy', purchase)
    assert.equal(getSituationalState(player).errand.walletYen, 200)
    for (const [npc, choiceId] of [['hanako', 'change-200'], ['kenji', 'epi-thanks']]) {
      await open(npc)
      assert.ok(id() && !seen.has(id()))
      seen.add(id())
      const choice = { activityInstanceId: id(), choiceId }
      await emit('choice', choice)
      await unchanged('choice', choice)
    }
    assert.equal(getSituationalState(player).errand.stage, 'completed')
    const result = new LearningProfileStore().load(storage)
    assert.ok(result.ok)
    const successes = result.profile.evidenceLog.filter(e => e.activityId === 'act.sakura.shop-order' && e.outcome === 'correct')
    assert.equal(successes.length, round + 1)
    assert.equal(successes.at(-1)?.evidenceKind, round === 1 ? 'assisted_correct' : 'independent_correct')
  }
})
