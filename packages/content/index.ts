import { validateContentPack, type ContentPack } from './schema'
import {
  isSituationalPackRaw,
  validateSituationalPack,
  type SituationalPack,
} from './situational-schema'

export {
  ContentPackSchema,
  TopicManifestSchema,
  validateContentPack,
  validateTopicManifest,
  scorePlacement,
  formatCopy,
  DifficultyTierSchema,
  WeatherKindSchema,
  PackWorldBindSchema,
  type ContentPack,
  type DifficultyTier,
  type TopicManifest,
  type WeatherKind,
} from './schema'

export {
  SemverSchema,
  StableIdSchema,
  AbilityDimensionSchema,
  EvidenceKindSchema,
  VocabGlossSchema,
  ContextualChoiceActivitySchema,
  ShopTransactionActivitySchema,
  LanguageOrderSchema,
  type LanguageOrder,
  ActivityDefinitionSchema,
  QuestStepSchema,
  QuestDefinitionSchema,
  ContentRevisionEntrySchema,
  ContentCompatibilitySchema,
  ContentAuditSchema,
  LearningEvidenceSchema,
  validatePrerequisiteGraph,
  type AbilityDimension,
  type EvidenceKind,
  type ContextualChoiceActivity,
  type ShopTransactionActivity,
  type ActivityDefinition,
  type QuestStep,
  type QuestDefinition,
  type ContentRevisionEntry,
  type ContentCompatibility,
  type ContentAudit,
  type LearningEvidence,
  type PrerequisiteGraphNode,
  type PrerequisiteGraphError,
} from './domain-schema'

export {
  SituationalPackSchema,
  KnowledgePointSchema,
  ProgressiveLineSchema,
  SituationalItemSchema,
  QuantityOptionSchema,
  ContextualChoiceSchema,
  SituationalChoicePromptSchema,
  SituationalNpcSchema,
  validateSituationalPack,
  isSituationalPackRaw,
  resolveActivityById,
  resolveQuestChangeActivity,
  resolveQuestEpilogueActivity,
  type SituationalPack,
  type KnowledgePoint,
  type ProgressiveLine,
  type SituationalItem,
  type QuantityOption,
  type ContextualChoice,
  type SituationalChoicePrompt,
  type SituationalNpc,
} from './situational-schema'

export type AnyContentPack = ContentPack | SituationalPack

export function isSituationalPack(pack: AnyContentPack): pack is SituationalPack {
  const kind = (pack as Partial<SituationalPack>).packKind
  return kind === 'situational-prototype' || kind === 'japanese-rpg'
}

export function validateAnyPack(data: unknown): AnyContentPack {
  return isSituationalPackRaw(data)
    ? validateSituationalPack(data)
    : validateContentPack(data)
}

export { DEFAULT_PACK_ID, KNOWN_PACK_IDS, resolveActivePackId } from './pack-id'
export { eventAnchor, type EventAnchor } from './event-anchor'

export { default as goBasicsPackRaw } from './packs/go-basics/pack.json'
export { default as agenticVsGenaiPackRaw } from './packs/agentic-vs-genai/pack.json'
export { default as jpSakuraVillagePackRaw } from './packs/jp-sakura-village/pack.json'
