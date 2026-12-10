import { z } from 'zod'

export const DifficultyTierSchema = z.enum(['easy', 'medium', 'hard'])
export type DifficultyTier = z.infer<typeof DifficultyTierSchema>

export const PlacementQuestionSchema = z.object({
  id: z.string().min(1),
  prompt: z.string().min(1),
  choices: z
    .array(
      z.object({
        id: z.string().min(1),
        text: z.string().min(1),
        correct: z.boolean(),
      })
    )
    .min(2),
})

export const StoryNodeSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().nonnegative(),
  title: z.string().min(1),
  prerequisites: z.array(z.string()),
  dialogue: z.array(z.string()).min(1),
  puzzleIdByTier: z.object({
    easy: z.string().min(1),
    medium: z.string().min(1),
    hard: z.string().min(1),
  }),
  unlocks: z.array(z.string()),
  npcEventId: z.string().min(1),
})

export const PuzzleChoiceSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
})

export const PuzzleSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['spot-the-bug', 'choose-correct', 'order-concept']),
  prompt: z.string().min(1),
  code: z.string().optional(),
  choices: z.array(PuzzleChoiceSchema).min(2),
  correctId: z.string().min(1),
  hint: z.string().optional(),
  explanation: z.string().min(1),
})

export const BossMoveSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  description: z.string().min(1),
  damageToBoss: z.number().int().nonnegative(),
  damageToPlayer: z.number().int().nonnegative().default(0),
  isCorrect: z.boolean(),
})

export const BossSchema = z.object({
  id: z.string().min(1),
  persona: z.string().min(1),
  intro: z.array(z.string()).min(1),
  maxHp: z.number().int().positive(),
  playerHp: z.number().int().positive(),
  moves: z.array(BossMoveSchema).min(2),
  winText: z.array(z.string()).min(1),
  loseText: z.array(z.string()).min(1),
  unlocks: z.array(z.string()),
})

export const DifficultyTierConfigSchema = z.object({
  hintsEnabled: z.boolean(),
  puzzleIds: z.array(z.string()).min(1),
  bossId: z.string().min(1),
})

/** Authored atmosphere — same map always same weather (no playtime RNG). */
export const WeatherKindSchema = z.enum(['clear', 'wind', 'rain', 'snow', 'fog'])
export type WeatherKind = z.infer<typeof WeatherKindSchema>

export const MapBindingSchema = z.object({
  id: z.string().min(1),
  tiledId: z.string().min(1),
  /** Logical role: hub settlement, boss arena, interior, route, etc. */
  role: z.enum(['hub', 'boss', 'interior', 'route', 'other']).default('other'),
  spawn: z.object({
    x: z.number(),
    y: z.number(),
  }),
  /** Optional pixel bounds used when RpgMap size getters are empty. */
  widthPx: z.number().int().positive().optional(),
  heightPx: z.number().int().positive().optional(),
  /** Required for outdoor maps in the template; defaults to clear. */
  weather: WeatherKindSchema.default('clear'),
})

/**
 * Bind a topic pack into the shared knowledge-world atlas
 * (packages/world/atlas.json). Home settlement hosts the district;
 * boss map may be the settlement's dungeon or a pack-owned boss tiled id.
 */
export const PackWorldBindSchema = z.object({
  homeSettlementId: z.string().min(1),
  districtId: z.string().min(1),
  bossMapId: z.string().min(1).optional(),
})

export const VariableDeclSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
})

/**
 * Engine flag names used by codequest-core. Topics choose their own
 * identifiers (Go uses cq_beat_nil_pointer); the harness never hard-codes them.
 */
export const EngineFlagsSchema = z.object({
  difficulty: z.string().min(1),
  placementCorrect: z.string().min(1),
  topicComplete: z.string().min(1),
  bossBeaten: z.string().min(1),
})

export const PackPlayerSchema = z.object({
  name: z.string().min(1),
  graphic: z.string().min(1).default('hero'),
})

export const PackSaveSchema = z.object({
  /** Bump when save snapshot shape changes; migrations can key off this. */
  schemaVersion: z.number().int().positive(),
  /** Retired Tiled map ids that migrate onto the hub spawn. */
  legacyMapIds: z.array(z.string()).default([]),
})

/**
 * All player-facing copy that used to be Go-hardcoded in core/GUI.
 * Topics fill these; the engine only interpolates {{topic}}, {{title}}, etc.
 */
export const PackCopySchema = z.object({
  hubName: z.string().min(1),
  bossMapName: z.string().min(1),
  mentorTitle: z.string().min(1),
  bossName: z.string().min(1),
  placementIntro: z.string().min(1),
  placementAfter: z.string().min(1),
  placementObjective: z.string().min(1),
  bossObjective: z.string().min(1),
  mentorWelcome: z.array(z.string()).min(1),
  mentorComplete: z.string().min(1),
  mentorReadyForBoss: z.string().min(1),
  caveArrivalTitle: z.string().min(1),
  caveArrivalBody: z.string().min(1),
  caveLeaveLabel: z.string().min(1),
  caveStayLabel: z.string().min(1),
  caveEnterPrompt: z.string().min(1),
  caveEnterBlocked: z.string().min(1),
  caveEnterConfirm: z.string().min(1),
  completeBody: z.string().min(1),
  completeButton: z.string().min(1),
  lessonNeedMentor: z.string().min(1),
  lessonAlreadyDone: z.string().min(1),
  lessonLocked: z.string().min(1),
  bossSealedNeedMentor: z.string().min(1),
  bossAlreadyBeaten: z.string().min(1),
  bossSealedNeedLessons: z.string().min(1),
})

export const ContentPackSchema = z
  .object({
    id: z.string().min(1),
    topic: z.string().min(1),
    version: z.string().min(1),
    learningGoals: z.array(z.string()).min(3).max(5),
    targetAudience: z.string().min(1),
    placementQuestions: z.array(PlacementQuestionSchema).length(5),
    placementRubric: z.object({
      easyMaxCorrect: z.number().int().min(0).max(5),
      mediumMaxCorrect: z.number().int().min(0).max(5),
    }),
    difficultyTiers: z.object({
      easy: DifficultyTierConfigSchema,
      medium: DifficultyTierConfigSchema,
      hard: DifficultyTierConfigSchema,
    }),
    storyNodes: z.array(StoryNodeSchema).min(3),
    puzzles: z.array(PuzzleSchema).min(3),
    bosses: z.array(BossSchema).min(1),
    // At least two scenes: a hub + one other (boss cave, interior, …).
    maps: z.array(MapBindingSchema).min(2),
    variables: z.array(VariableDeclSchema).min(1),
    mentorNpcId: z.string().min(1),
    engineFlags: EngineFlagsSchema,
    player: PackPlayerSchema,
    save: PackSaveSchema,
    copy: PackCopySchema,
    /** Optional bind into packages/world atlas (required for new topics). */
    world: PackWorldBindSchema.optional(),
  })
  .superRefine((pack, ctx) => {
    const puzzleIds = new Set(pack.puzzles.map((p) => p.id))
    const bossIds = new Set(pack.bosses.map((b) => b.id))
    const varNames = new Set(pack.variables.map((v) => v.name))
    const hubMaps = pack.maps.filter((m) => m.role === 'hub' || m.id === 'hub')
    if (hubMaps.length < 1) {
      ctx.addIssue({
        code: 'custom',
        message: 'maps[] must include a hub (role:"hub" or id:"hub")',
        path: ['maps'],
      })
    }
    if (!pack.maps.some((m) => m.role === 'boss')) {
      ctx.addIssue({
        code: 'custom',
        message: 'maps[] must include a boss scene with role:"boss"',
        path: ['maps'],
      })
    }

    const tiledIds = pack.maps.map((m) => m.tiledId)
    if (new Set(tiledIds).size !== tiledIds.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'maps[].tiledId values must be unique',
        path: ['maps'],
      })
    }

    for (const tier of ['easy', 'medium', 'hard'] as const) {
      const cfg = pack.difficultyTiers[tier]
      if (!bossIds.has(cfg.bossId)) {
        ctx.addIssue({
          code: 'custom',
          message: `Tier ${tier} bossId "${cfg.bossId}" missing from bosses[]`,
          path: ['difficultyTiers', tier, 'bossId'],
        })
      }
      for (const pid of cfg.puzzleIds) {
        if (!puzzleIds.has(pid)) {
          ctx.addIssue({
            code: 'custom',
            message: `Tier ${tier} puzzleId "${pid}" missing from puzzles[]`,
            path: ['difficultyTiers', tier, 'puzzleIds'],
          })
        }
      }
    }

    const npcEventIds = new Set<string>()
    for (const node of pack.storyNodes) {
      for (const tier of ['easy', 'medium', 'hard'] as const) {
        const pid = node.puzzleIdByTier[tier]
        if (!puzzleIds.has(pid)) {
          ctx.addIssue({
            code: 'custom',
            message: `Story node ${node.id} puzzle "${pid}" missing`,
            path: ['storyNodes'],
          })
        }
      }
      if (npcEventIds.has(node.npcEventId)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate storyNodes.npcEventId "${node.npcEventId}"`,
          path: ['storyNodes'],
        })
      }
      npcEventIds.add(node.npcEventId)

      for (const flag of [...node.prerequisites, ...node.unlocks]) {
        if (!varNames.has(flag)) {
          ctx.addIssue({
            code: 'custom',
            message: `Story node ${node.id} flag "${flag}" missing from variables[]`,
            path: ['storyNodes'],
          })
        }
      }
    }

    for (const puzzle of pack.puzzles) {
      if (!puzzle.choices.some((c) => c.id === puzzle.correctId)) {
        ctx.addIssue({
          code: 'custom',
          message: `Puzzle ${puzzle.id} correctId not in choices`,
          path: ['puzzles'],
        })
      }
    }

    for (const boss of pack.bosses) {
      for (const flag of boss.unlocks) {
        if (!varNames.has(flag)) {
          ctx.addIssue({
            code: 'custom',
            message: `Boss ${boss.id} unlock "${flag}" missing from variables[]`,
            path: ['bosses'],
          })
        }
      }
    }

    for (const key of Object.values(pack.engineFlags)) {
      if (!varNames.has(key)) {
        ctx.addIssue({
          code: 'custom',
          message: `engineFlags value "${key}" missing from variables[]`,
          path: ['engineFlags'],
        })
      }
    }

    if (pack.placementRubric.easyMaxCorrect >= pack.placementRubric.mediumMaxCorrect) {
      ctx.addIssue({
        code: 'custom',
        message: 'easyMaxCorrect must be < mediumMaxCorrect',
        path: ['placementRubric'],
      })
    }
  })

export type ContentPack = z.infer<typeof ContentPackSchema>

/** Topic module event kinds for machine-readable manifests. */
export const TopicEventKindSchema = z.enum([
  'mentor',
  'lesson',
  'boss-entrance',
  'boss-exit',
  'boss-encounter',
  'ambient-npc',
  'ambient-animal',
  'route-warp',
  'situational-npc',
  'other',
])

export const TopicManifestEventSchema = z.object({
  id: z.string().min(1),
  kind: TopicEventKindSchema,
  mapTiledId: z.string().min(1),
  /** Required when kind === "lesson". */
  storyNodeId: z.string().min(1).optional(),
  x: z.number().optional(),
  y: z.number().optional(),
})

export const TopicManifestSchema = z
  .object({
    packId: z.string().min(1),
    moduleId: z.string().min(1),
    events: z.array(TopicManifestEventSchema).min(1),
  })
  .superRefine((manifest, ctx) => {
    const ids = manifest.events.map((e) => e.id)
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'manifest.events[].id values must be unique',
        path: ['events'],
      })
    }
    for (const [i, ev] of manifest.events.entries()) {
      if (ev.kind === 'lesson' && !ev.storyNodeId) {
        ctx.addIssue({
          code: 'custom',
          message: `lesson event "${ev.id}" requires storyNodeId`,
          path: ['events', i, 'storyNodeId'],
        })
      }
    }
  })

export type TopicManifest = z.infer<typeof TopicManifestSchema>

export function validateContentPack(data: unknown): ContentPack {
  return ContentPackSchema.parse(data)
}

export function validateTopicManifest(data: unknown): TopicManifest {
  return TopicManifestSchema.parse(data)
}

export function scorePlacement(
  pack: ContentPack,
  answers: Record<string, string>
): { correct: number; tier: DifficultyTier } {
  let correct = 0
  for (const q of pack.placementQuestions) {
    const chosen = answers[q.id]
    const match = q.choices.find((c) => c.id === chosen)
    if (match?.correct) correct += 1
  }
  const { easyMaxCorrect, mediumMaxCorrect } = pack.placementRubric
  let tier: DifficultyTier = 'hard'
  if (correct <= easyMaxCorrect) tier = 'easy'
  else if (correct <= mediumMaxCorrect) tier = 'medium'
  return { correct, tier }
}

/** Simple {{token}} substitution for pack.copy strings. */
export function formatCopy(
  template: string,
  vars: Record<string, string | number | undefined>
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    const v = vars[key]
    return v == null ? '' : String(v)
  })
}
