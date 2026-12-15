import test from 'node:test'
import assert from 'node:assert/strict'
import { openRoute } from '../scripts/sakura-route-review'
import { ProgressiveLineSchema } from '../packages/content/domain-schema'

test('fixed weather: changing the clue changes active delivery; asking cannot deliver', () => {
  const board = 'obj-sakura-notice'
  const east = 'npc-sakura-shopkeeper'
  const west = 'npc-sakura-kenji'
  for (const destination of ['east', 'west'] as const) {
    const session = openRoute('rain', destination)
    const [right, wrong] = destination === 'west' ? [west, east] : [east, west]
    assert.equal(session.visit(right).stamp, 0)
    assert.equal(session.act(right, 'deliver'), null)
    const clue = session.visit(board)
    ProgressiveLineSchema.parse(clue.line)
    assert.match(clue.line.jp, destination === 'west' ? /雨.*西の茶屋/ : /雨.*東の店/)
    assert.equal(session.visit(right).line.id, 'review.delivery.contact')
    assert.equal(session.act(wrong, 'deliver'), null) // NPC must be the one in the live panel
    const hint = session.act(right, 'ask')!
    assert.equal(hint.stamp, 0)
    assert.equal(hint.carrying, true)
    assert.equal(hint.line.vocab[0].term, '届け先')
    assert.equal(session.act(right, 'deliver'), null) // reopen after asking
    session.visit(wrong)
    const lost = session.act(wrong, 'deliver')!
    assert.equal(lost.stamp, 0)
    assert.ok(lost.carrying)
    assert.match(lost.line.jp, destination === 'west' ? /西の茶屋/ : /東の店/)
    session.visit(right)
    session.close()
    assert.equal(session.act(right, 'deliver'), null)
    assert.equal(session.visit(board).stamp, 0)
    assert.equal(session.visit(right).canChoose, true)
    const delivery = session.act(right, 'deliver')!
    assert.equal(delivery.stamp, 1)
    assert.equal(delivery.carrying, false)
    assert.equal(session.act(right, 'deliver'), null)
    for (const id of [right, wrong, board]) {
      const replay = session.visit(id)
      assert.equal(replay.line.id, 'review.delivery.again')
      assert.equal(replay.stamp, 1)
      assert.equal(replay.carrying, false)
      assert.equal(replay.canChoose, false)
    }
  }
  assert.match(openRoute('clear').visit(board).line.jp, /晴れ.*東の店/)
})
