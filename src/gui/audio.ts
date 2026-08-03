type Cue = 'confirm' | 'correct' | 'wrong' | 'save' | 'victory'

const MUTE_KEY = 'codequest-muted'
let context: AudioContext | null = null

export function isMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

export function setMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0')
  } catch {
    /* Storage is optional; the current control still reflects the choice. */
  }
}

export function playCue(cue: Cue): void {
  if (isMuted() || typeof window === 'undefined' || !window.AudioContext) return
  try {
    context ??= new AudioContext()
    const now = context.currentTime
    const notes: Record<Cue, number[]> = {
      confirm: [440],
      correct: [523, 659],
      wrong: [220, 185],
      save: [659, 784],
      victory: [523, 659, 784],
    }
    notes[cue].forEach((frequency, index) => {
      const oscillator = context!.createOscillator()
      const gain = context!.createGain()
      const start = now + index * 0.09
      oscillator.type = cue === 'wrong' ? 'triangle' : 'sine'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(0.055, start + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.12)
      oscillator.connect(gain).connect(context!.destination)
      oscillator.start(start)
      oscillator.stop(start + 0.13)
    })
  } catch {
    /* Audio is progressive enhancement. */
  }
}
