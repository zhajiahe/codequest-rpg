import type { RpgPlayer } from '@rpgjs/server'
import type { ContentPack, DifficultyTier } from '../../../packages/content/schema'
import { getTierBoss } from './pack'

/**
 * Deterministic turn-based bug-boss fight.
 * Moves are shown in fixed pack order — no RNG.
 */
export async function runBossBattle(
  player: RpgPlayer,
  pack: ContentPack,
  tier: DifficultyTier
): Promise<boolean> {
  const boss = getTierBoss(pack, tier)

  for (const line of boss.intro) {
    await player.showText(line, { speaker: boss.persona })
  }

  let bossHp = boss.maxHp
  let playerHp = boss.playerHp

  while (bossHp > 0 && playerHp > 0) {
    await player.showText(
      `${boss.persona} HP ${bossHp}/${boss.maxHp} | You HP ${playerHp}/${boss.playerHp}`,
      { speaker: 'Battle' }
    )

    const choice = await player.showChoices('Choose a debugging action:', boss.moves.map((m) => ({
      text: `${m.label} — ${m.description}`,
      value: m.id,
    })), { speaker: boss.persona })

    const moveId = choice ? String(choice.value) : boss.moves[0].id
    const move = boss.moves.find((m) => m.id === moveId) ?? boss.moves[0]

    bossHp = Math.max(0, bossHp - move.damageToBoss)
    playerHp = Math.max(0, playerHp - move.damageToPlayer)

    if (move.isCorrect && move.damageToBoss > 0) {
      await player.showText(`Effective! ${move.label} deals ${move.damageToBoss} to ${boss.persona}.`, {
        speaker: 'Battle',
      })
    } else if (move.damageToPlayer > 0) {
      await player.showText(`Backfire! You take ${move.damageToPlayer} damage.`, {
        speaker: 'Battle',
      })
    } else {
      await player.showText('Nothing happens...', { speaker: 'Battle' })
    }
  }

  if (bossHp <= 0) {
    for (const line of boss.winText) {
      await player.showText(line, { speaker: boss.persona })
    }
    for (const flag of boss.unlocks) {
      player.setVariable(flag, true)
    }
    return true
  }

  for (const line of boss.loseText) {
    await player.showText(line, { speaker: boss.persona })
  }
  return false
}
