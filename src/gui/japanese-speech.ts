// Only the pack's fixed line goes to the browser voice, never the learner's draft.
export function playJapanese(
  text: string,
  finish: (result: 'played' | 'fallback') => void,
  browser: Pick<Window & typeof globalThis, 'speechSynthesis' | 'SpeechSynthesisUtterance'> = window
): () => void {
  let active = true
  let started = false
  let utterance: SpeechSynthesisUtterance | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  function stop() {
    if (!active) return
    active = false
    clearTimeout(timer)
    if (utterance) {
      utterance.onstart = utterance.onend = utterance.onerror = null
      try { browser.speechSynthesis.cancel() } catch { /* engine disconnected */ }
    }
  }

  function settle(success: boolean) {
    if (!active) return
    stop()
    finish(success ? 'played' : 'fallback')
  }

  try {
    const synth = browser.speechSynthesis
    const voice = synth.getVoices().find(v => v.localService && /^ja(?:[-_]|$)/i.test(v.lang))
    if (!voice || !text) {
      settle(false)
      return stop
    }
    utterance = new browser.SpeechSynthesisUtterance(text)
    utterance.voice = voice
    utterance.lang = voice.lang
    utterance.onstart = () => { started = true }
    utterance.onend = () => settle(started)
    utterance.onerror = () => settle(false)
    // Some mobile engines silently refuse playback or never dispatch end.
    timer = setTimeout(() => settle(false), 15000)
    synth.speak(utterance)
  } catch {
    settle(false)
  }
  return stop
}
