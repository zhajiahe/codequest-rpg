import type { RpgPlayer } from '@rpgjs/server'
import { scorePlacement, type ContentPack, type DifficultyTier } from '../../../packages/content/schema'

export async function runPlacementQuiz(
  player: RpgPlayer,
  pack: ContentPack
): Promise<DifficultyTier> {
  await player.showText(
    `Placement for ${pack.topic}. Answer 5 fixed questions. Same answers always yield the same difficulty.`,
    { speaker: 'CodeQuest' }
  )

  const answers: Record<string, string> = {}

  for (const q of pack.placementQuestions) {
    const choice = await player.showChoices(q.prompt, q.choices.map((c) => ({
      text: c.text,
      value: c.id,
    })), { speaker: 'Placement' })

    if (!choice) {
      // Deterministic fallback: treat cancel as first choice (still reproducible path)
      answers[q.id] = q.choices[0].id
    } else {
      answers[q.id] = String(choice.value)
    }
  }

  const { correct, tier } = scorePlacement(pack, answers)
  player.setVariable(pack.engineFlags.difficulty, tier)
  player.setVariable('cq_placement_done', true)
  player.setVariable('cq_pack_id', pack.id)
  player.setVariable(pack.engineFlags.placementCorrect, correct)
  player.setVariable('cq_placement_score', correct)

  await player.showText(
    `Score: ${correct}/5. Difficulty locked: ${tier.toUpperCase()}.`,
    { speaker: 'CodeQuest' }
  )

  return tier
}
