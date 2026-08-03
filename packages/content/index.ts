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

export { DEFAULT_PACK_ID, resolveActivePackId } from './pack-id'
export { eventAnchor, type EventAnchor } from './event-anchor'

export { default as goBasicsPackRaw } from './packs/go-basics/pack.json'
export { default as agenticVsGenaiPackRaw } from './packs/agentic-vs-genai/pack.json'
