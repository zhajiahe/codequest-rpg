import test from 'node:test'
import assert from 'node:assert/strict'
import { openRoute } from '../scripts/sakura-route-review'
import { ProgressiveLineSchema } from '../packages/content/domain-schema'

test('delivery clue reverses real NPC destination, recoverable detour, one stamp', () => {
  const board = 'obj-sakura-notice'
  for (const weather of ['clear', 'rain'] as const) {
    const session = openRoute(weather)
    const east = 'npc-sakura-shopkeeper'
    const west = 'npc-sakura-kenji'
    const [right, wrong] = weather === 'rain' ? [west, east] : [east, west]
    assert.equal(session.visit(right).stamp, 0)
    const clue = session.visit(board)
    ProgressiveLineSchema.parse(clue.line)
    assert.match(clue.line.jp, weather === 'rain' ? /雨.*西の茶屋/ : /晴れ.*東の店/)
    const lost = session.visit(wrong)
    assert.equal(lost.stamp, 0)
    assert.ok(lost.carrying)
    assert.match(lost.line.jp, weather === 'rain' ? /西の茶屋/ : /東の店/)
    assert.equal(session.visit(board).stamp, 0)
    const delivery = session.visit(right)
    assert.equal(delivery.stamp, 1)
    assert.equal(delivery.carrying, false)
    for (const id of [right, wrong, board, right]) {
      const replay = session.visit(id)
      assert.equal(replay.line.id, 'review.delivery.again')
      assert.equal(replay.stamp, 1)
      assert.equal(replay.carrying, false)
    }
  }
})
