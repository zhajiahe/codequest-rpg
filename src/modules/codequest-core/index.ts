import { createModule } from '@rpgjs/common'
import server from './server'
import client from './client'

export function provideCodequestCore() {
  return createModule('codequest-core', [
    {
      server,
      client,
    },
  ])
}

export {
  createMentorEvent,
  createLessonEvent,
  createBossEntranceEvent,
  createBossExitEvent,
  createBossEncounterEvent,
  createAmbientNpcEvent,
  createAmbientAnimalEvent,
  createRouteWarpEvent,
  showQuestMarker,
  safeShowText,
} from './events'

export { getPack, getHubMap, getBossMap, packCopy, clearPackCache, setActivePackOverride, listRegisteredPackIds } from './pack'
export { withInteractPrompt, syncHud, buildObjectives } from './hud'
