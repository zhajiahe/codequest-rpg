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
import manifestRaw from '../../../packages/content/packs/agentic-vs-genai/manifest.json'

/**
 * Agentic vs GenAI topic module: Prompt Plaza hub + Cave of Misuse boss.
 * Hub→route exits live here so codequest-world does not wipe district NPCs.
 */
const toRoute1 = WORLD_HUB_EXITS.promptPlazaToRoute1
const toRoute2 = WORLD_HUB_EXITS.promptPlazaToRoute2
const manifest = validateTopicManifest(manifestRaw)
const at = (id: string, map = 'agentic-hub') => eventAnchor(manifest, id, map)

export default defineModule<RpgServer>({
  maps: [
    {
      id: 'agentic-hub',
      events: [
        { id: 'npc-ai-mentor', ...at('npc-ai-mentor'), event: MentorNpc({ graphic: 'female' }) },
        {
          id: 'npc-ai-genai',
          ...at('npc-ai-genai'),
          event: LessonNpc('node-genai', { graphic: 'hero', promptLabel: 'Talk — Generative AI' }),
        },
        {
          id: 'npc-ai-agentic',
          ...at('npc-ai-agentic'),
          event: LessonNpc('node-agentic', {
            graphic: 'female',
            promptLabel: 'Talk — Agentic AI',
          }),
        },
        {
          id: 'npc-ai-compare',
          ...at('npc-ai-compare'),
          event: LessonNpc('node-compare', {
            graphic: 'hero',
            promptLabel: 'Talk — Key Differences',
          }),
        },
        {
          id: 'npc-ai-usecases',
          ...at('npc-ai-usecases'),
          event: LessonNpc('node-usecases', {
            graphic: 'female',
            promptLabel: 'Talk — Use Cases & Risks',
          }),
        },
        { id: 'npc-ai-cave-entrance', ...at('npc-ai-cave-entrance'), event: CaveEntrance() },
        {
          id: toRoute1.id,
          x: toRoute1.x,
          y: toRoute1.y,
          event: createRouteWarpEvent({
            targetTiledId: toRoute1.targetTiledId,
            targetSpawn: toRoute1.targetSpawn,
            promptLabel: toRoute1.promptLabel,
            confirmText: toRoute1.confirmText,
            graphic: 'hero',
          }),
        },
        {
          id: toRoute2.id,
          x: toRoute2.x,
          y: toRoute2.y,
          event: createRouteWarpEvent({
            targetTiledId: toRoute2.targetTiledId,
            targetSpawn: toRoute2.targetSpawn,
            promptLabel: toRoute2.promptLabel,
            confirmText: toRoute2.confirmText,
            graphic: 'hero',
          }),
        },
        {
          id: 'npc-ai-well',
          ...at('npc-ai-well'),
          event: AmbientVillager('female', [
            'They say generative AI draws water from deep pattern wells.',
            'Agentic systems decide when to carry the bucket — talk to the Curator first.',
          ]),
        },
        {
          id: 'npc-ai-gardener',
          ...at('npc-ai-gardener'),
          event: AmbientVillager('hero', [
            'I plant prompts; the harvest is drafts and designs.',
            'Autonomy is another crop — it needs fences, not just fertile soil.',
          ]),
        },
        {
          id: 'npc-ai-pen',
          ...at('npc-ai-pen'),
          event: AmbientVillager('hero', [
            'Livestock stay in the pen. Tools should stay in allowlists.',
            'South road leads to the Cave of Misuse — sealed until lessons are done.',
          ]),
        },
        {
          id: 'animal-ai-chicken-a',
          ...at('animal-ai-chicken-a'),
          event: AmbientAnimal('animal-chicken', [
            '*cluck* Perceive the grain, reason about foxes, act, then learn.',
          ]),
        },
        {
          id: 'animal-ai-cow',
          ...at('animal-ai-cow'),
          event: AmbientAnimal('animal-cow', [
            '*moo* Slow goals beat fast hallucinations.',
          ]),
        },
      ],
    },
    {
      id: 'agentic-boss',
      events: [
        { id: 'npc-ai-cave-exit', ...at('npc-ai-cave-exit', 'agentic-boss'), event: CaveExit() },
        { id: 'npc-ai-boss', ...at('npc-ai-boss', 'agentic-boss'), event: BossEncounter() },
      ],
    },
  ],
})
