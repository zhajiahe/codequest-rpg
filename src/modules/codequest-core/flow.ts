import type { RpgPlayer } from '@rpgjs/server'
import type { ContentPack, DifficultyTier } from '../../../packages/content/schema'
import { getPack } from './pack'
import { runPlacementQuiz } from './placement'

const SAVE_SLOT = 1

export async function checkpointSave(player: RpgPlayer, label: string) {
  try {
    await player.save(SAVE_SLOT, { label }, { reason: 'manual', source: 'codequest' })
    await player.showNotification(`Saved: ${label}`, { type: 'info', time: 2000 })
  } catch {
    // Storage may be unavailable in some hosts; session variables still work.
  }
}

export async function tryContinue(player: RpgPlayer): Promise<boolean> {
  try {
    const result = await player.load(SAVE_SLOT, { reason: 'load', source: 'title' }, { changeMap: true })
    return Boolean(result)
  } catch {
    return false
  }
}

export async function startTitleFlow(player: RpgPlayer): Promise<void> {
  const pack = getPack()
  const hub = pack.maps.find((m) => m.role === 'hub' || m.id === 'hub') ?? pack.maps[0]

  player.name = pack.player.name
  player.setGraphic(pack.player.graphic)

  // Must be on a map before dialogs
  await player.changeMap(hub.tiledId, { x: hub.spawn.x, y: hub.spawn.y })

  const selection = await player.showChoices('CodeQuest — Adaptive Educational RPG', [
    { text: `New Game (${pack.topic})`, value: 'new' },
    { text: 'Continue', value: 'continue' },
  ], { speaker: 'CodeQuest' })

  if (selection?.value === 'continue') {
    const loaded = await tryContinue(player)
    if (loaded && player.getVariable(pack.engineFlags.difficulty)) {
      await player.showText('Welcome back. Your difficulty and flags were restored.', {
        speaker: 'CodeQuest',
      })
      return
    }
    await player.showText('No save found. Starting a new game.', { speaker: 'CodeQuest' })
  }

  for (const v of pack.variables) {
    player.removeVariable(v.name)
  }
  player.removeVariable('cq_placement_score')

  await runPlacementQuiz(player, pack)
  await checkpointSave(player, 'after-placement')

  await player.showText(pack.copy.placementAfter.replace(/\{\{topic\}\}/g, pack.topic)
    .replace(/\{\{hubName\}\}/g, pack.copy.hubName)
    .replace(/\{\{bossMapName\}\}/g, pack.copy.bossMapName)
    .replace(/\{\{bossName\}\}/g, pack.copy.bossName)
    .replace(/\{\{mentorTitle\}\}/g, pack.copy.mentorTitle), {
    speaker: 'CodeQuest',
  })
}

export function getPlayerTier(player: RpgPlayer): DifficultyTier {
  const pack = getPack()
  const tier = player.getVariable<DifficultyTier>(pack.engineFlags.difficulty)
  return tier ?? 'medium'
}

export function getActivePack(_player: RpgPlayer): ContentPack {
  return getPack()
}

export function hasFlag(player: RpgPlayer, flag: string): boolean {
  return player.getVariable(flag) === true
}

export function setFlags(player: RpgPlayer, flags: string[]) {
  for (const f of flags) {
    player.setVariable(f, true)
  }
}
