import { defineModule } from '@rpgjs/common'
import { RpgServer } from '@rpgjs/server'
import {
  MentorNpc,
  LessonNpc,
  CaveEntrance,
  CaveExit,
  BossEncounter,
  AmbientVillager,
  AmbientAnimal,
} from './events'
import { createRouteWarpEvent } from '../codequest-core/events'
import { WORLD_HUB_EXITS } from '../codequest-world'
import { eventAnchor, validateTopicManifest } from '../../../packages/content'
import manifestRaw from '../../../packages/content/packs/go-basics/manifest.json'

/**
 * Go-basics topic module: Gopher Village hub + Nil Cave boss scene.
 * Hub→route exits must live HERE (not codequest-world): RPGJS keeps one
 * events[] per map id, so a second hub registration would wipe topic NPCs.
 */
const routeExit = WORLD_HUB_EXITS.gopherHamletToRoute1
const manifest = validateTopicManifest(manifestRaw)
const at = (id: string, map = 'gopher-village') => eventAnchor(manifest, id, map)

export default defineModule<RpgServer>({
  maps: [
    {
      id: 'gopher-village',
      events: [
        { id: 'npc-mentor', ...at('npc-mentor'), event: MentorNpc({ graphic: 'female' }) },
        {
          id: 'npc-go-vars',
          ...at('npc-go-vars'),
          event: LessonNpc('node-vars', { graphic: 'hero', promptLabel: 'Talk — Variables' }),
        },
        {
          id: 'npc-go-flow',
          ...at('npc-go-flow'),
          event: LessonNpc('node-flow', { graphic: 'female', promptLabel: 'Talk — Control Flow' }),
        },
        {
          id: 'npc-go-funcs',
          ...at('npc-go-funcs'),
          event: LessonNpc('node-funcs', { graphic: 'hero', promptLabel: 'Talk — Functions' }),
        },
        {
          id: 'npc-go-structs',
          ...at('npc-go-structs'),
          event: LessonNpc('node-structs', {
            graphic: 'female',
            promptLabel: 'Talk — Structs & Errors',
          }),
        },
        { id: 'npc-cave-entrance', ...at('npc-cave-entrance'), event: CaveEntrance() },
        {
          id: routeExit.id,
          x: routeExit.x,
          y: routeExit.y,
          event: createRouteWarpEvent({
            targetTiledId: routeExit.targetTiledId,
            targetSpawn: routeExit.targetSpawn,
            promptLabel: routeExit.promptLabel,
            confirmText: routeExit.confirmText,
            graphic: 'hero',
          }),
        },
        {
          id: 'npc-well-gossip',
          ...at('npc-well-gossip'),
          event: AmbientVillager('female', [
            'The well never runs dry — unlike my patience for nil pointers.',
            'Fill your gourd, then talk to the Elder if you have not been assessed.',
          ]),
        },
        {
          id: 'npc-gardener',
          ...at('npc-gardener'),
          event: AmbientVillager('hero', [
            'Cabbage row, pumpkin row, scarecrow in between.',
            'Farming is like Go: plant types carefully and watch them grow.',
          ]),
        },
        {
          id: 'npc-pen-keeper',
          ...at('npc-pen-keeper'),
          event: AmbientVillager('hero', [
            'Pen is mended, feed is down. The flock is quieter than NilPointer.',
            'Stay on the path — the south road leads to the cave.',
          ]),
        },
        {
          id: 'animal-pen-chicken-a',
          ...at('animal-pen-chicken-a'),
          event: AmbientAnimal('animal-chicken', [
            '*cluck* The rope yard keeps us out of the cabbage… mostly.',
          ]),
        },
        {
          id: 'animal-pen-cow',
          ...at('animal-pen-cow'),
          event: AmbientAnimal('animal-cow', [
            '*moo* Slow and steady — like a well-typed Go program.',
          ]),
        },
      ],
    },
    {
      id: 'nil-cave',
      events: [
        { id: 'npc-cave-exit', ...at('npc-cave-exit', 'nil-cave'), event: CaveExit() },
        { id: 'npc-boss-nil', ...at('npc-boss-nil', 'nil-cave'), event: BossEncounter() },
      ],
    },
  ],
})
