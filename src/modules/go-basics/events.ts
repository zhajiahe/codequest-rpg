/**
 * Go-basics event bindings — thin re-exports of harness factories.
 * Topic modules only place/bind; factories live in codequest-core.
 */
export {
  createMentorEvent as MentorNpc,
  createLessonEvent as LessonNpc,
  createBossEntranceEvent as CaveEntrance,
  createBossExitEvent as CaveExit,
  createBossEncounterEvent as BossEncounter,
  createAmbientNpcEvent as AmbientVillager,
  createAmbientAnimalEvent as AmbientAnimal,
  type AnimalGraphic,
} from '../codequest-core/events'
