import assert from 'node:assert/strict'
import test from 'node:test'
import { guardLocalNetwork } from '../scripts/e2e-local-network.mjs'

test('M8 no-model route allows only the exact local game origin including the port', async () => {
  let interceptRequest
  let socketMatch
  let interceptSocket
  const blocked = new Set()
  await guardLocalNetwork({
    route: async (_glob, handler) => { interceptRequest = handler },
    routeWebSocket: async (matches, handler) => {
      socketMatch = matches
      interceptSocket = handler
    },
  }, 'http://localhost:5173/', blocked)
  for (const [url, allowed] of [
    ['http://localhost:5173/map/sakura-village.tmx', true],
    ['http://localhost:9000/v1/completions', false],
    ['https://models.invalid/v1/chat/completions', false],
  ]) {
    let result
    await interceptRequest({
      request: () => ({ url: () => url, resourceType: () => 'fetch' }),
      continue: async () => { result = 'allowed' },
      abort: async () => { result = 'blocked' },
    })
    assert.equal(result, allowed ? 'allowed' : 'blocked', url)
  }
  assert.equal(socketMatch(new URL('ws://localhost:5173/')), false)
  assert.equal(socketMatch(new URL('wss://models.invalid/')), true)
  let closed
  await interceptSocket({
    url: () => 'wss://models.invalid/metastream',
    close: async (message) => { closed = message },
  })
  assert.equal(closed.code, 1008)
  assert.deepEqual([...blocked], ['fetch http://localhost:9000', 'fetch https://models.invalid', 'websocket wss://models.invalid'])
})
