import { Components, type EventDefinition, type RpgPlayer } from '@rpgjs/server'
import {
  runLessonNode,
  startBossBattle,
  talkToMentor,
  allNodesDone,
  isNodeDone,
  isBossBeaten,
  checkpoint,
  leaveBossMap,
} from './logic'
import { getBossMap, getPack, packCopy, spawnForTiledId } from './pack'
import { withInteractPrompt } from './hud'

/**
 * Quest `!` above unfinished quest NPCs.
 *
 * Pixi/canvasengine text often renders `!` as a 1px stem (glyph metrics), so
 * we draw the mark with shapes: yellow stem + dot. Fresh components + a tiny
 * per-event layout nudge keep payloads unique (identical JSON can collapse to
 * one client sprite). marginTop keeps the mark over the head, not in the roof.
 */
export function showQuestMarker(event: any, visible: boolean): void {
  if (!visible) {
    event.removeComponents('top')
    return
  }
  const id = String(event?.id ?? event?.name ?? 'quest')
  const nudge = (id.split('').reduce((a, c) => a + c.charCodeAt(0), 0) % 7) * 0.01
  event.setComponentsTop(
    [
      Components.shape({
        type: 'rectangle',
        fill: '#ffd54a',
        width: 5,
        height: 12,
      }),
      Components.shape({
        type: 'circle',
        fill: '#ffd54a',
        radius: 2.5,
      }),
    ],
    {
      width: 16,
      height: 28,
      marginTop: 10 + nudge,
      marginBottom: 0,
      marginLeft: nudge,
      rowGap: 2,
    }
  )
}

/** Safe dialog: typewriter off so a single Space/Enter dismisses immediately. */
export async function safeShowText(
  player: RpgPlayer,
  text: string,
  opts: Record<string, unknown> = {}
): Promise<void> {
  await player.showText(text, {
    typewriterEffect: false,
    ...opts,
  })
}

/** Mentor: intro, placement quiz, progress summary. */
export function createMentorEvent(options?: {
  graphic?: string
  promptLabel?: string
}): EventDefinition {
  const graphic = options?.graphic ?? 'female'

  return withInteractPrompt(
    {
      onInit() {
        this.setGraphic(graphic)
        this.through = true
        showQuestMarker(this, true)
      },
      onChanges(player: RpgPlayer) {
        showQuestMarker(this, !player.getVariable(getPack().engineFlags.difficulty))
      },
      async onAction(player: RpgPlayer) {
        await talkToMentor(player)
      },
    },
    () => options?.promptLabel ?? `Talk to ${getPack().copy.mentorTitle}`
  )
}

/** Lesson NPC bound to one story node of the active pack. */
export function createLessonEvent(
  nodeId: string,
  options?: { graphic?: string; promptLabel?: string }
): EventDefinition {
  const graphic = options?.graphic ?? 'female'
  const label = options?.promptLabel ?? 'Talk'

  return withInteractPrompt(
    {
      onInit() {
        this.setGraphic(graphic)
        this.through = true
        showQuestMarker(this, true)
      },
      onChanges(player: RpgPlayer) {
        showQuestMarker(this, !isNodeDone(player, nodeId))
      },
      async onAction(player: RpgPlayer) {
        await runLessonNode(player, nodeId)
      },
    },
    label
  )
}

/**
 * Flavor-only settler. Lines are fixed (no RNG). Used to populate the hub so
 * the settlement feels lived-in without affecting pedagogy or flags.
 */
export function createAmbientNpcEvent(
  graphic: 'hero' | 'female' | string,
  lines: string[],
  options?: { promptLabel?: string }
): EventDefinition {
  return withInteractPrompt(
    {
      onInit() {
        this.setGraphic(graphic)
        this.through = true
      },
      async onAction(player: RpgPlayer) {
        for (const line of lines) {
          await safeShowText(player, line, { talkWith: this })
        }
      },
    },
    options?.promptLabel ?? 'Talk'
  )
}

export type AnimalGraphic =
  | 'animal-chicken'
  | 'animal-cow'
  | 'animal-pig'
  | 'animal-sheep'
  | 'animal-dog'
  | 'animal-cat'
  | string

/**
 * Visible livestock / pet NPC. Fixed lines, no flags / no RNG.
 * Graphics live under public/spritesheets/.
 */
export function createAmbientAnimalEvent(
  graphic: AnimalGraphic,
  lines: string[],
  options?: { promptLabel?: string; speaker?: string }
): EventDefinition {
  return withInteractPrompt(
    {
      onInit() {
        this.setGraphic(graphic)
        this.through = true
      },
      async onAction(player: RpgPlayer) {
        for (const line of lines) {
          await safeShowText(player, line, {
            speaker: options?.speaker ?? 'Animal',
            talkWith: this,
          })
        }
      },
    },
    options?.promptLabel ?? 'Pet'
  )
}

/** Hub warp into the boss map (gated by lesson flags). */
export function createBossEntranceEvent(options?: {
  graphic?: string
  promptLabel?: string
}): EventDefinition {
  const graphic = options?.graphic ?? 'female'

  return withInteractPrompt(
    {
      onInit() {
        this.setGraphic(graphic)
        this.through = true
        showQuestMarker(this, false)
      },
      onChanges(player: RpgPlayer) {
        showQuestMarker(this, allNodesDone(player) && !isBossBeaten(player))
      },
      async onAction(player: RpgPlayer) {
        if (!allNodesDone(player)) {
          await safeShowText(player, packCopy('caveEnterBlocked'))
          return
        }
        const boss = getBossMap()
        await safeShowText(player, packCopy('caveEnterConfirm'))
        try {
          await new Promise<void>((resolve) => setTimeout(resolve, 100))
          await checkpoint(player)
          await player.changeMap(boss.tiledId, spawnForTiledId(boss.tiledId))
        } catch (err) {
          console.error('[codequest] boss-entrance changeMap failed:', err)
          await safeShowText(
            player,
            'The path shuddered — it failed to open. Try again in a moment.'
          )
        }
      },
    },
    options?.promptLabel ?? (() => packCopy('caveEnterPrompt'))
  )
}

/** Exit tile on the boss map: return to the hub. */
export function createBossExitEvent(options?: {
  graphic?: string
  promptLabel?: string
}): EventDefinition {
  return withInteractPrompt(
    {
      onInit() {
        this.setGraphic(options?.graphic ?? 'female')
        this.through = true
      },
      async onAction(player: RpgPlayer) {
        await leaveBossMap(player)
      },
    },
    options?.promptLabel ?? (() => packCopy('caveLeaveLabel'))
  )
}

/** Boss encounter — lives on the boss map only. */
export function createBossEncounterEvent(options?: {
  graphic?: string
  promptLabel?: string
}): EventDefinition {
  return withInteractPrompt(
    {
      onInit() {
        this.setGraphic(options?.graphic ?? 'female')
        this.through = true
        showQuestMarker(this, false)
      },
      onChanges(player: RpgPlayer) {
        showQuestMarker(this, allNodesDone(player) && !isBossBeaten(player))
      },
      async onAction(player: RpgPlayer) {
        await startBossBattle(player)
      },
    },
    options?.promptLabel ?? 'Challenge'
  )
}

/**
 * Overworld route / settlement connection warp.
 * Deterministic: fixed destination tiled id + spawn pixels from the atlas.
 */
export function createRouteWarpEvent(options: {
  targetTiledId: string
  targetSpawn: { x: number; y: number }
  promptLabel: string
  confirmText?: string
  graphic?: string
}): EventDefinition {
  return withInteractPrompt(
    {
      onInit() {
        this.setGraphic(options.graphic ?? 'hero')
        this.through = true
      },
      async onAction(player: RpgPlayer) {
        if (options.confirmText) {
          await safeShowText(player, options.confirmText)
        }
        try {
          await checkpoint(player)
          await player.changeMap(options.targetTiledId, options.targetSpawn)
        } catch (err) {
          console.error('[codequest] route warp failed:', err)
          await safeShowText(player, 'The path is blocked for a moment. Try again.')
        }
      },
    },
    options.promptLabel
  )
}

/** @deprecated Prefer createMentorEvent — kept for topic re-exports. */
export const MentorNpc = createMentorEvent
/** @deprecated Prefer createLessonEvent */
export const LessonNpc = (nodeId: string) => createLessonEvent(nodeId)
/** @deprecated Prefer createAmbientNpcEvent */
export const AmbientVillager = createAmbientNpcEvent
/** @deprecated Prefer createAmbientAnimalEvent */
export const AmbientAnimal = createAmbientAnimalEvent
/** @deprecated Prefer createBossEntranceEvent */
export const CaveEntrance = createBossEntranceEvent
/** @deprecated Prefer createBossExitEvent */
export const CaveExit = createBossExitEvent
/** @deprecated Prefer createBossEncounterEvent */
export const BossEncounter = createBossEncounterEvent
/** Alias for route warps */
export const RouteWarp = createRouteWarpEvent
