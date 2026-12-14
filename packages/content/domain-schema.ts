import { z } from 'zod'

export const SemverSchema = z
  .string()
  .regex(
    /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/,
    'Expected semantic version (e.g. 2.0.0)'
  )

export const StableIdSchema = z
  .string()
  .regex(
    /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)+$/,
    'Expected namespaced stable ID (e.g. jp.n5.vocab.ringo or quest.sakura.first-errand)'
  )

export const AbilityDimensionSchema = z.enum([
  'vocab',
  'grammar',
  'reading',
  'listening',
  'expression',
  'pragmatics',
])
export type AbilityDimension = z.infer<typeof AbilityDimensionSchema>

export const EvidenceKindSchema = z.enum([
  'exposure',
  'assisted_correct',
  'independent_correct',
  'incorrect',
  'spaced_recall',
  'transfer',
])
export type EvidenceKind = z.infer<typeof EvidenceKindSchema>

export const VocabGlossSchema = z.object({
  term: z.string().min(1),
  reading: z.string().min(1),
  meaning: z.string().min(1),
})

export const ProgressiveLineSchema = z.object({
  id: z.string().min(1),
  speaker: z.string().min(1).optional(),
  jp: z.string().min(1),
  kana: z.string().min(1),
  vocab: z.array(VocabGlossSchema).min(1),
  grammar: z.string().min(1),
  translation: z.string().min(1),
  knowledgePointIds: z.array(StableIdSchema).min(1),
  auditNote: z.string().min(1),
})
export type ProgressiveLine = z.infer<typeof ProgressiveLineSchema>

export const ContextualChoiceSchema = z.object({
  id: z.string().min(1),
  labelJp: z.string().min(1),
  reading: z.string().min(1),
})
export type ContextualChoice = z.infer<typeof ContextualChoiceSchema>

export const KnowledgePointSchema = z.object({
  id: StableIdSchema,
  category: AbilityDimensionSchema,
  level: z.enum(['N5', 'N4', 'N3', 'N2', 'N1']),
  label: z.string().min(1),
  summaryZh: z.string().min(1),
  prerequisites: z.array(StableIdSchema).default([]),
  revision: z.number().int().positive().default(1),
  status: z.enum(['active', 'retired']).default('active'),
  replacedBy: StableIdSchema.optional(),
  auditNote: z.string().min(1).optional(),
})
export type KnowledgePoint = z.infer<typeof KnowledgePointSchema>

export const ContextualChoiceActivitySchema = z.object({
  id: StableIdSchema,
  kind: z.literal('contextual-choice'),
  ability: AbilityDimensionSchema,
  revision: z.number().int().positive().default(1),
  knowledgePointIds: z.array(StableIdSchema).min(1),
  lines: z.array(ProgressiveLineSchema).min(1),
  choices: z.array(ContextualChoiceSchema).min(2),
  correctChoiceId: z.string().min(1),
  wrongFeedback: ProgressiveLineSchema,
  correctFeedback: z.array(ProgressiveLineSchema).min(1),
  status: z.enum(['active', 'retired']).default('active'),
  replacedBy: StableIdSchema.optional(),
})
export type ContextualChoiceActivity = z.infer<typeof ContextualChoiceActivitySchema>

export const ShopTransactionActivitySchema = z.object({
  id: StableIdSchema,
  kind: z.literal('shop-transaction'),
  ability: AbilityDimensionSchema,
  revision: z.number().int().positive().default(1),
  knowledgePointIds: z.array(StableIdSchema).min(1),
  lines: z.array(ProgressiveLineSchema).min(1),
  allowedItemIds: z.array(StableIdSchema).min(1),
  allowedQuantities: z.array(z.number().int().positive()).min(1),
  status: z.enum(['active', 'retired']).default('active'),
  replacedBy: StableIdSchema.optional(),
})
export type ShopTransactionActivity = z.infer<typeof ShopTransactionActivitySchema>

export const LanguageOrderSchema = z.object({
  id: StableIdSchema,
  kind: z.literal('language-order'),
  ability: z.literal('expression'),
  revision: z.number().int().positive(),
  knowledgePointIds: z.array(StableIdSchema).min(1),
  lines: z.array(ProgressiveLineSchema).min(1),
  audioText: z.string().min(1),
  audioAudit: z.string().min(1),
  answerAudit: z.string().min(1),
  normalization: z.object({
    kanaWidth: z.boolean(),
    digitWidth: z.boolean(),
    ignoreSpaces: z.boolean(),
    finalPunctuation: z.array(z.string().length(1)),
  }),
  // Each slot must match one literal. No regexes or code from content.
  slots: z.array(z.array(z.string().min(1)).min(1)).min(1),
  support: z.object({
    initial: z.string().min(1),
    listening: z.string().min(1),
    expression: z.string().min(1),
    challenge: z.string().min(1),
  }),
  wrongFeedback: ProgressiveLineSchema,
  correctFeedback: z.array(ProgressiveLineSchema).min(1),
  completeBody: z.string().min(1),
  status: z.enum(['active', 'retired']).default('active'),
  replacedBy: StableIdSchema.optional(),
})
export type LanguageOrder = z.infer<typeof LanguageOrderSchema>

export const ActivityDefinitionSchema = z.discriminatedUnion('kind', [
  ContextualChoiceActivitySchema,
  ShopTransactionActivitySchema,
  LanguageOrderSchema,
])
export type ActivityDefinition = z.infer<typeof ActivityDefinitionSchema>

export const QuestStepSchema = z.object({
  id: StableIdSchema,
  order: z.number().int().nonnegative(),
  objectiveText: z.string().min(1),
})
export type QuestStep = z.infer<typeof QuestStepSchema>

export const QuestDefinitionSchema = z.object({
  id: StableIdSchema,
  order: z.number().int().nonnegative(),
  title: z.string().min(1),
  kind: z.enum(['main', 'side', 'review']).default('main'),
  prerequisites: z.array(StableIdSchema).default([]),
  npcIds: z.array(StableIdSchema).min(1),
  activityIds: z.array(StableIdSchema).min(1),
  steps: z.array(QuestStepSchema).min(1),
  oneTimeRewardId: StableIdSchema.optional(),
  repeatable: z.boolean().default(false),
  triggerNpcId: StableIdSchema.optional(),
  introLines: z.array(ProgressiveLineSchema).optional(),
  completionLines: z.array(ProgressiveLineSchema).optional(),
  status: z.enum(['active', 'retired']).default('active'),
  replacedBy: StableIdSchema.optional(),
})
export type QuestDefinition = z.infer<typeof QuestDefinitionSchema>

export const ContentRevisionEntrySchema = z.object({
  targetId: StableIdSchema,
  revision: z.number().int().positive(),
  reason: z.string().min(1),
  requiresReevaluation: z.boolean().default(true),
})
export type ContentRevisionEntry = z.infer<typeof ContentRevisionEntrySchema>

export const ContentCompatibilitySchema = z.object({
  retiredIds: z.record(z.string().min(1), z.string().min(1)).default({}),
  idAliases: z.record(z.string().min(1), z.string().min(1)).default({}),
  revisions: z.array(ContentRevisionEntrySchema).default([]),
})
export type ContentCompatibility = z.infer<typeof ContentCompatibilitySchema>

export const ContentAuditSchema = z.object({
  reviewer: z.string().min(1),
  reviewedAt: z.string().min(1),
  licenseNote: z.string().min(1),
})
export type ContentAudit = z.infer<typeof ContentAuditSchema>

export const LearningEvidenceSchema = z.object({
  evidenceId: z.string().min(1),
  dedupeKey: z.string().min(1),
  packId: z.string().min(1),
  packVersion: z.string().min(1),
  activityId: z.string().min(1),
  activityInstanceId: z.string().min(1),
  activityRevision: z.number().int().positive(),
  knowledgePointIds: z.array(z.string().min(1)).min(1),
  ability: AbilityDimensionSchema,
  evidenceKind: EvidenceKindSchema,
  helpUsed: z.array(z.enum(['kana', 'vocab', 'grammar', 'translation'])).default([]),
  outcome: z.enum(['correct', 'incorrect', 'exposure']),
  timestamp: z.string().min(1),
  detail: z.string().optional(),
  rawInput: z.string().max(128).optional(),
  normalizedInput: z.string().optional(),
  audioStatus: z.enum(['played', 'fallback']).optional(),
  migratedFromVersion: z.number().int().positive().optional(),
})
export type LearningEvidence = z.infer<typeof LearningEvidenceSchema>

export type PrerequisiteGraphNode = {
  id: string
  prerequisites: string[]
  status?: 'active' | 'retired'
}

export type PrerequisiteGraphError = {
  nodeId: string
  kind: 'self_dependency' | 'dangling' | 'cycle' | 'unreachable'
  message: string
}

/**
 * Validates prerequisite DAGs for knowledge points and quests (E5, M7):
 * - No self-dependencies or dangling prerequisites
 * - No cycles (3-color DFS)
 * - Every active node must be reachable from active root nodes (prerequisites = [])
 */
export function validatePrerequisiteGraph(
  nodes: PrerequisiteGraphNode[]
): PrerequisiteGraphError[] {
  const errors: PrerequisiteGraphError[] = []
  const byId = new Map<string, PrerequisiteGraphNode>()
  for (const node of nodes) {
    byId.set(node.id, node)
  }

  for (const node of nodes) {
    for (const pre of node.prerequisites) {
      if (pre === node.id) {
        errors.push({
          nodeId: node.id,
          kind: 'self_dependency',
          message: `Node "${node.id}" cannot depend on itself`,
        })
      } else if (!byId.has(pre)) {
        errors.push({
          nodeId: node.id,
          kind: 'dangling',
          message: `Node "${node.id}" has dangling prerequisite "${pre}"`,
        })
      }
    }
  }

  // 3-color DFS for cycles: 0 = unvisited, 1 = visiting, 2 = visited
  const color = new Map<string, 0 | 1 | 2>()
  const reportedCycles = new Set<string>()
  const visit = (id: string, stack: string[]) => {
    color.set(id, 1)
    const node = byId.get(id)
    if (node) {
      for (const pre of node.prerequisites) {
        if (!byId.has(pre) || pre === id) continue
        const c = color.get(pre) ?? 0
        if (c === 1) {
          const cycleKey = [id, pre].sort().join('::')
          if (!reportedCycles.has(cycleKey)) {
            reportedCycles.add(cycleKey)
            errors.push({
              nodeId: id,
              kind: 'cycle',
              message: `Prerequisite cycle detected involving "${id}" -> "${pre}" (${[...stack, pre].join(' -> ')})`,
            })
          }
        } else if (c === 0) {
          visit(pre, [...stack, pre])
        }
      }
    }
    color.set(id, 2)
  }

  for (const node of nodes) {
    if ((color.get(node.id) ?? 0) === 0) {
      visit(node.id, [node.id])
    }
  }

  // Iterative reachability from active roots (nodes with no prerequisites)
  const reachable = new Set<string>()
  for (const node of nodes) {
    if (node.status !== 'retired' && node.prerequisites.length === 0) {
      reachable.add(node.id)
    }
  }
  let progressed = true
  while (progressed) {
    progressed = false
    for (const node of nodes) {
      if (node.status === 'retired' || reachable.has(node.id)) continue
      if (
        node.prerequisites.length > 0 &&
        node.prerequisites.every((pre) => reachable.has(pre))
      ) {
        reachable.add(node.id)
        progressed = true
      }
    }
  }

  for (const node of nodes) {
    if (node.status !== 'retired' && !reachable.has(node.id)) {
      errors.push({
        nodeId: node.id,
        kind: 'unreachable',
        message: `Active node "${node.id}" is unreachable from any root prerequisite`,
      })
    }
  }

  return errors
}
