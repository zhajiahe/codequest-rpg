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
  return (pack as Partial<SituationalPack>).packKind === 'situational-prototype'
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
