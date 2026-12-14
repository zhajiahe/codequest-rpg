import assert from 'node:assert/strict'
import { test } from 'node:test'
import { playJapanese } from '../src/gui/japanese-speech'

function fixture(languages = ['en-US', 'ja-JP'], localService = true) {
  let current!: SpeechSynthesisUtterance
  const results: string[] = []
  const browser = {
    speechSynthesis: {
      getVoices: () => languages.map(lang => ({ lang, localService })),
      speak: (u: SpeechSynthesisUtterance) => { current = u },
      cancel: () => {},
    },
    SpeechSynthesisUtterance: class {
      constructor(public text: string) {}
    },
  } as unknown as Parameters<typeof playJapanese>[2]
  const stop = playJapanese('こんにちは。', result => results.push(result), browser)
  return { current, results, stop }
}

test('Japanese speech requires a matching voice, start, and completion', () => {
  for (const voices of [[], ['en-US']]) {
    assert.deepEqual(fixture(voices).results, ['fallback'])
  }
  assert.deepEqual(fixture(['ja-JP'], false).results, ['fallback'])
  const { current, results } = fixture()
  assert.equal(current.lang, 'ja-JP')
  assert.equal(current.voice?.lang, 'ja-JP')
  assert.equal(current.text, 'こんにちは。')
  current.onstart!(new Event('start') as SpeechSynthesisEvent)
  assert.equal(results.length, 0)
  current.onend!(new Event('end') as SpeechSynthesisEvent)
  assert.deepEqual(results, ['played'])
  const silent = fixture()
  silent.current.onend!(new Event('end') as SpeechSynthesisEvent)
  assert.deepEqual(silent.results, ['fallback'])
})

test('voice failure, cancellation and stale events never earn listening credit', () => {
  for (const cancelled of [true, false]) {
    const { current, results, stop } = fixture()
    const end = current.onend!.bind(current)
    current.onstart!(new Event('start') as SpeechSynthesisEvent)
    if (cancelled) stop()
    else current.onerror!(new Event('error') as SpeechSynthesisErrorEvent)
    end(new Event('end') as SpeechSynthesisEvent)
    assert.deepEqual(results, cancelled ? [] : ['fallback'])
  }
})
