/**
 * agentic-vs-genai event bindings — thin re-exports of harness factories.
 */
export {
  createMentorEvent as MentorNpc,
  createLessonEvent as LessonNpc,
  createBossEntranceEvent as CaveEntrance,
  createBossExitEvent as CaveExit,
  createBossEncounterEvent as BossEncounter,
  createAmbientNpcEvent as AmbientVillager,
  createAmbientAnimalEvent as AmbientAnimal,
} from '../codequest-core/events'
