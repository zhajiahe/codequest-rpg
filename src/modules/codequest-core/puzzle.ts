import type { RpgPlayer } from '@rpgjs/server'
import type { ContentPack, DifficultyTier } from '../../../packages/content/schema'
import { getPuzzle, hintsEnabled } from './pack'

export async function runPuzzle(
  player: RpgPlayer,
  pack: ContentPack,
  puzzleId: string,
  tier: DifficultyTier
): Promise<boolean> {
  const puzzle = getPuzzle(pack, puzzleId)
  const showHints = hintsEnabled(pack, tier)

  if (puzzle.code) {
    await player.showText(puzzle.prompt, { speaker: 'Puzzle' })
    await player.showText(puzzle.code, { speaker: 'Code' })
  } else {
    await player.showText(puzzle.prompt, { speaker: 'Puzzle' })
  }

  if (showHints && puzzle.hint) {
    const wantHint = await player.showChoices('Need a hint?', [
      { text: 'Yes, show hint', value: 'hint' },
      { text: 'No, I will solve it', value: 'no' },
    ], { speaker: 'Mentor' })
    if (wantHint?.value === 'hint') {
      await player.showText(puzzle.hint, { speaker: 'Hint' })
    }
  }

  const choice = await player.showChoices('Your answer:', puzzle.choices.map((c) => ({
    text: c.text,
    value: c.id,
  })), { speaker: 'Puzzle' })

  const selected = choice ? String(choice.value) : ''
  const ok = selected === puzzle.correctId

  if (ok) {
    await player.showText(`Correct! ${puzzle.explanation}`, { speaker: 'Puzzle' })
  } else {
    await player.showText(`Not quite. ${puzzle.explanation}`, { speaker: 'Puzzle' })
  }

  return ok
}
