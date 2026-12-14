import { z } from 'zod'
import {
  MapBindingSchema,
  PackPlayerSchema,
  PackSaveSchema,
  PackWorldBindSchema,
} from './schema'
import {
  ActivityDefinitionSchema,
  ContentAuditSchema,
  ContentCompatibilitySchema,
  ContextualChoiceSchema,
  KnowledgePointSchema,
  ProgressiveLineSchema,
  QuestDefinitionSchema,
  QuestStepSchema,
  SemverSchema,
  StableIdSchema,
  validatePrerequisiteGraph,
  type ContextualChoiceActivity,
  type KnowledgePoint,
  type ProgressiveLine,
} from './domain-schema'

export {
  KnowledgePointSchema,
  ProgressiveLineSchema,
  ContextualChoiceSchema,
  VocabGlossSchema,
  type KnowledgePoint,
  type ProgressiveLine,
  type ContextualChoice,
} from './domain-schema'

export const SituationalItemSchema = z.object({
  id: StableIdSchema,
  nameJp: z.string().min(1),
  reading: z.string().min(1),
  meaningZh: z.string().min(1),
  unitPriceYen: z.number().int().nonnegative(),
  counterJp: z.string().min(1),
  forSale: z.boolean().default(true),
})
export type SituationalItem = z.infer<typeof SituationalItemSchema>

export const QuantityOptionSchema = z.object({
  value: z.number().int().positive(),
  labelJp: z.string().min(1),
  reading: z.string().min(1),
})
export type QuantityOption = z.infer<typeof QuantityOptionSchema>

export const SituationalChoicePromptSchema = z.object({
  id: z.string().min(1),
  lines: z.array(ProgressiveLineSchema).min(1),
  choices: z.array(ContextualChoiceSchema).min(2),
  correctChoiceId: z.string().min(1),
  wrongFeedback: ProgressiveLineSchema,
  correctFeedback: z.array(ProgressiveLineSchema).min(1),
})
export type SituationalChoicePrompt = z.infer<typeof SituationalChoicePromptSchema>

export const SituationalQuestStepSchema = QuestStepSchema

export const SituationalNpcRoleSchema = z.enum([
  'notice',
  'requester',
  'shopkeeper',
  'epilogue',
])

export const SituationalNpcSchema = z.object({
  id: StableIdSchema,
  role: SituationalNpcRoleSchema,
  name: z.string().min(1),
  promptLabel: z.string().min(1),
  graphic: z.string().min(1),
})
export type SituationalNpc = z.infer<typeof SituationalNpcSchema>

export const SituationalSaveSchema = PackSaveSchema.extend({
  isPrototype: z.boolean().default(false),
  storageKeyPrefix: z.string().min(1).default('codequest-save-'),
  legacyStorageKeys: z.array(z.string().min(1)).default([]),
})

export const SituationalCopySchema = z.object({
  hubName: z.string().min(1),
  titleKicker: z.string().min(1),
  titleHeading: z.string().min(1),
  titleDescription: z.string().min(1),
  titlePrototypeNote: z.string().min(1),
  learningProfilePreserved: z.string().min(1).default('独立学习档案：新游戏不会清空已记录知识点与学习证据。'),
  corruptedSaveMessage: z.string().min(1).default('检测到损坏的存档，已保留原始数据，请点击开始新游戏或修复后重试。'),
  futureSaveMessage: z.string().min(1).default('检测到来自更高版本的存档，当前版本拒绝覆盖读取，已原样保留。'),
  startButton: z.string().min(1),
  continueButton: z.string().min(1),
  noSaveMessage: z.string().min(1),
  hudTitle: z.string().min(1),
  walletLabel: z.string().min(1),
  bagLabel: z.string().min(1),
  emptyBagLabel: z.string().min(1),
  currencyUnit: z.string().min(1),
  completeTitle: z.string().min(1),
  completeSummary: z.string().min(1),
  reviewTitle: z.string().min(1).default('樱花村回访复习'),
  reviewCompleteSummary: z.string().min(1).default('已完成本轮情境复习，新的学习证据已记录，主线与一次性奖励不受影响。'),
  exploreButton: z.string().min(1),
  replayButton: z.string().min(1),
  helpLabels: z.object({
    kana: z.string().min(1),
    vocab: z.string().min(1),
    grammar: z.string().min(1),
    translation: z.string().min(1),
  }),
  actionLabels: z.object({
    close: z.string().min(1),
    acceptErrand: z.string().min(1),
    buyConfirm: z.string().min(1),
    refund: z.string().min(1),
    retryChoice: z.string().min(1),
    startReview: z.string().min(1).default('进行情境复习'),
    totalLabel: z.string().min(1),
    selectItemLabel: z.string().min(1),
    selectQuantityLabel: z.string().min(1),
  }),
})

export const SituationalScenesSchema = z.object({
  noticeBoard: z.object({
    title: z.string().min(1),
    lines: z.array(ProgressiveLineSchema).min(1),
  }),
  requesterIntro: z.object({
    title: z.string().min(1),
    lines: z.array(ProgressiveLineSchema).min(1),
  }),
  requesterReminder: z.object({
    title: z.string().min(1),
    lines: z.array(ProgressiveLineSchema).min(1),
  }),
  requesterWrongItem: z.object({
    title: z.string().min(1),
    lines: z.array(ProgressiveLineSchema).min(1),
  }),
  requesterWrongQuantity: z.object({
    title: z.string().min(1),
    lines: z.array(ProgressiveLineSchema).min(1),
  }),
  requesterAfterDelivery: z.object({
    title: z.string().min(1),
    lines: z.array(ProgressiveLineSchema).min(1),
  }),
  shopBeforeErrand: z.object({
    title: z.string().min(1),
    lines: z.array(ProgressiveLineSchema).min(1),
  }),
  shopOpen: z.object({
    title: z.string().min(1),
    lines: z.array(ProgressiveLineSchema).min(1),
    alreadyHoldingLine: ProgressiveLineSchema,
    refundLine: ProgressiveLineSchema,
    purchaseConfirmLine: ProgressiveLineSchema,
    afterCompleteLines: z.array(ProgressiveLineSchema).min(1),
  }),
  epilogueBeforeDelivery: z.object({
    title: z.string().min(1),
    lines: z.array(ProgressiveLineSchema).min(1),
  }),
  epilogueAfterComplete: z.object({
    title: z.string().min(1),
    lines: z.array(ProgressiveLineSchema).min(1),
  }),
})

export const SituationalPackSchema = z
  .object({
    packKind: z.enum(['situational-prototype', 'japanese-rpg']),
    id: StableIdSchema,
    topic: z.string().min(1),
    version: SemverSchema,
    learningGoals: z.array(z.string().min(1)).min(3).max(5),
    targetAudience: z.string().min(1),
    maps: z.array(MapBindingSchema).min(1),
    player: PackPlayerSchema,
    save: SituationalSaveSchema,
    world: PackWorldBindSchema.optional(),
    contentAudit: ContentAuditSchema.optional(),
    knowledgePoints: z.array(KnowledgePointSchema).min(3),
    items: z.array(SituationalItemSchema).min(3),
    quantityOptions: z.array(QuantityOptionSchema).min(3),
    npcs: z.array(SituationalNpcSchema).min(3),
    activities: z.array(ActivityDefinitionSchema).min(1),
    quests: z.array(QuestDefinitionSchema).min(1),
    compatibility: ContentCompatibilitySchema.default({
      retiredIds: {},
      idAliases: {},
      revisions: [],
    }),
    quest: z.object({
      id: StableIdSchema,
      title: z.string().min(1),
      budgetYen: z.number().int().positive(),
      targetItemId: StableIdSchema,
      targetQuantity: z.number().int().positive(),
      expectedChangeYen: z.number().int().nonnegative(),
      rewardItemId: StableIdSchema,
      steps: z.array(SituationalQuestStepSchema).min(4),
      changeActivityId: StableIdSchema.optional(),
      epilogueActivityId: StableIdSchema.optional(),
      changeCheck: SituationalChoicePromptSchema.optional(),
      epilogueCheck: SituationalChoicePromptSchema.optional(),
    }),
    scenes: SituationalScenesSchema,
    copy: SituationalCopySchema,
  })
  .superRefine((pack, ctx) => {
    if (pack.packKind === 'japanese-rpg' && !pack.contentAudit) {
      ctx.addIssue({
        code: 'custom',
        message: 'japanese-rpg packs require contentAudit metadata (E11)',
        path: ['contentAudit'],
      })
    }

    const hubMaps = pack.maps.filter((m) => m.role === 'hub' || m.id === 'hub')
    if (hubMaps.length < 1) {
      ctx.addIssue({
        code: 'custom',
        message: 'maps[] must include a hub map',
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

    const retiredKeySet = new Set(Object.keys(pack.compatibility.retiredIds))
    const aliasKeySet = new Set(Object.keys(pack.compatibility.idAliases))
    const checkActiveNotRetired = (id: string, path: (string | number)[]) => {
      if (retiredKeySet.has(id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Active ID "${id}" cannot be reused after retirement in compatibility.retiredIds (E3)`,
          path,
        })
      }
      if (aliasKeySet.has(id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Active ID "${id}" conflicts with compatibility.idAliases key (E3)`,
          path,
        })
      }
    }

    const kpById = new Map<string, KnowledgePoint>()
    for (const [i, kp] of pack.knowledgePoints.entries()) {
      if (kpById.has(kp.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate knowledgePoint id "${kp.id}"`,
          path: ['knowledgePoints', i, 'id'],
        })
      }
      kpById.set(kp.id, kp)
      if (kp.status !== 'retired') {
        checkActiveNotRetired(kp.id, ['knowledgePoints', i, 'id'])
      }
    }

    // Validate KP prerequisite DAG
    const kpGraphErrors = validatePrerequisiteGraph(
      pack.knowledgePoints.map((kp) => ({
        id: kp.id,
        prerequisites: kp.prerequisites,
        status: kp.status,
      }))
    )
    for (const err of kpGraphErrors) {
      ctx.addIssue({
        code: 'custom',
        message: `knowledgePoints graph error: ${err.message}`,
        path: ['knowledgePoints'],
      })
    }

    const itemById = new Map<string, SituationalItem>()
    for (const [i, item] of pack.items.entries()) {
      if (itemById.has(item.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate item id "${item.id}"`,
          path: ['items', i, 'id'],
        })
      }
      itemById.set(item.id, item)
      checkActiveNotRetired(item.id, ['items', i, 'id'])
    }

    const npcIds = new Set<string>()
    const npcRoles = new Set<string>()
    for (const [i, npc] of pack.npcs.entries()) {
      if (npcIds.has(npc.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate npc id "${npc.id}"`,
          path: ['npcs', i, 'id'],
        })
      }
      npcIds.add(npc.id)
      npcRoles.add(npc.role)
      checkActiveNotRetired(npc.id, ['npcs', i, 'id'])
    }
    for (const requiredRole of ['notice', 'requester', 'shopkeeper', 'epilogue']) {
      if (!npcRoles.has(requiredRole)) {
        ctx.addIssue({
          code: 'custom',
          message: `npcs[] missing required role "${requiredRole}"`,
          path: ['npcs'],
        })
      }
    }

    // Activities registry & validation
    const activityById = new Map<string, (typeof pack.activities)[number]>()
    const allLines: ProgressiveLine[] = [
      ...pack.scenes.noticeBoard.lines,
      ...pack.scenes.requesterIntro.lines,
      ...pack.scenes.requesterReminder.lines,
      ...pack.scenes.requesterWrongItem.lines,
      ...pack.scenes.requesterWrongQuantity.lines,
      ...pack.scenes.requesterAfterDelivery.lines,
      ...pack.scenes.shopBeforeErrand.lines,
      ...pack.scenes.shopOpen.lines,
      pack.scenes.shopOpen.alreadyHoldingLine,
      pack.scenes.shopOpen.refundLine,
      pack.scenes.shopOpen.purchaseConfirmLine,
      ...pack.scenes.shopOpen.afterCompleteLines,
      ...pack.scenes.epilogueBeforeDelivery.lines,
      ...pack.scenes.epilogueAfterComplete.lines,
    ]

    for (const [i, act] of pack.activities.entries()) {
      if (activityById.has(act.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate activity id "${act.id}"`,
          path: ['activities', i, 'id'],
        })
      }
      activityById.set(act.id, act)
      if (act.status !== 'retired') {
        checkActiveNotRetired(act.id, ['activities', i, 'id'])
      }
      for (const kpid of act.knowledgePointIds) {
        if (!kpById.has(kpid)) {
          ctx.addIssue({
            code: 'custom',
            message: `Activity "${act.id}" references unknown knowledgePointId "${kpid}"`,
            path: ['activities', i, 'knowledgePointIds'],
          })
        }
      }
      allLines.push(...act.lines)
      if (act.kind === 'contextual-choice') {
        const cIds = new Set<string>()
        for (const ch of act.choices) {
          if (cIds.has(ch.id)) {
            ctx.addIssue({
              code: 'custom',
              message: `Duplicate choice id "${ch.id}" in activity "${act.id}"`,
              path: ['activities', i, 'choices'],
            })
          }
          cIds.add(ch.id)
        }
        if (!cIds.has(act.correctChoiceId)) {
          ctx.addIssue({
            code: 'custom',
            message: `correctChoiceId "${act.correctChoiceId}" missing in activity "${act.id}"`,
            path: ['activities', i, 'correctChoiceId'],
          })
        }
        allLines.push(act.wrongFeedback, ...act.correctFeedback)
      } else if (act.kind === 'language-order') {
        for (const category of ['vocab', 'grammar', 'expression']) {
          if (!act.knowledgePointIds.some((id) => kpById.get(id)?.category === category)) {
            ctx.addIssue({ code: 'custom', message: 'Missing order knowledge: ' + category,
              path: ['activities', i, 'knowledgePointIds'] })
          }
        }
        allLines.push(act.wrongFeedback, ...act.correctFeedback)
      } else if (act.kind === 'shop-transaction') {
        for (const itemId of act.allowedItemIds) {
          if (!itemById.has(itemId)) {
            ctx.addIssue({
              code: 'custom',
              message: `Shop activity "${act.id}" references unknown item "${itemId}"`,
              path: ['activities', i, 'allowedItemIds'],
            })
          }
        }
      }
    }

    // Quests registry & validation
    const questById = new Map<string, (typeof pack.quests)[number]>()
    const globalStepIds = new Set<string>()
    for (const [i, q] of pack.quests.entries()) {
      if (questById.has(q.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate quest id "${q.id}"`,
          path: ['quests', i, 'id'],
        })
      }
      questById.set(q.id, q)
      if (q.status !== 'retired') {
        checkActiveNotRetired(q.id, ['quests', i, 'id'])
      }
      for (const npcId of q.npcIds) {
        if (!npcIds.has(npcId)) {
          ctx.addIssue({
            code: 'custom',
            message: `Quest "${q.id}" references unknown npcId "${npcId}"`,
            path: ['quests', i, 'npcIds'],
          })
        }
      }
      if (q.triggerNpcId && !npcIds.has(q.triggerNpcId)) {
        ctx.addIssue({
          code: 'custom',
          message: `Quest "${q.id}" references unknown triggerNpcId "${q.triggerNpcId}"`,
          path: ['quests', i, 'triggerNpcId'],
        })
      }
      for (const actId of q.activityIds) {
        const act = activityById.get(actId)
        if (!act) {
          ctx.addIssue({
            code: 'custom',
            message: `Quest "${q.id}" references unknown activityId "${actId}"`,
            path: ['quests', i, 'activityIds'],
          })
        } else if (q.status !== 'retired' && act.status === 'retired') {
          ctx.addIssue({
            code: 'custom',
            message: `Active quest "${q.id}" references retired activity "${actId}"`,
            path: ['quests', i, 'activityIds'],
          })
        }
      }
      if (q.oneTimeRewardId && !itemById.has(q.oneTimeRewardId)) {
        ctx.addIssue({
          code: 'custom',
          message: `Quest "${q.id}" references unknown oneTimeRewardId "${q.oneTimeRewardId}"`,
          path: ['quests', i, 'oneTimeRewardId'],
        })
      }
      for (const step of q.steps) {
        if (globalStepIds.has(step.id)) {
          ctx.addIssue({
            code: 'custom',
            message: `Duplicate quest step id "${step.id}"`,
            path: ['quests', i, 'steps'],
          })
        }
        globalStepIds.add(step.id)
      }
      if (q.introLines?.length) allLines.push(...q.introLines)
      if (q.completionLines?.length) allLines.push(...q.completionLines)
    }

    const questGraphErrors = validatePrerequisiteGraph(
      pack.quests.map((q) => ({
        id: q.id,
        prerequisites: q.prerequisites,
        status: q.status,
      }))
    )
    for (const err of questGraphErrors) {
      ctx.addIssue({
        code: 'custom',
        message: `quests graph error: ${err.message}`,
        path: ['quests'],
      })
    }

    // Legacy / main quest binding checks
    const mainQuest = questById.get(pack.quest.id)
    if (!mainQuest) {
      ctx.addIssue({
        code: 'custom',
        message: `quest.id "${pack.quest.id}" must exist in quests[]`,
        path: ['quest', 'id'],
      })
    }

    const legacyStepIds = new Set<string>()
    for (const step of pack.quest.steps) {
      if (legacyStepIds.has(step.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate quest step id "${step.id}"`,
          path: ['quest', 'steps'],
        })
      }
      legacyStepIds.add(step.id)
    }

    const targetItem = itemById.get(pack.quest.targetItemId)
    if (!targetItem) {
      ctx.addIssue({
        code: 'custom',
        message: `quest.targetItemId "${pack.quest.targetItemId}" missing from items[]`,
        path: ['quest', 'targetItemId'],
      })
    } else {
      if (!targetItem.forSale) {
        ctx.addIssue({
          code: 'custom',
          message: `quest.targetItemId "${pack.quest.targetItemId}" must have forSale=true`,
          path: ['quest', 'targetItemId'],
        })
      }
      const computedChange =
        pack.quest.budgetYen - targetItem.unitPriceYen * pack.quest.targetQuantity
      if (computedChange !== pack.quest.expectedChangeYen) {
        ctx.addIssue({
          code: 'custom',
          message: `quest.expectedChangeYen (${pack.quest.expectedChangeYen}) != budget (${pack.quest.budgetYen}) - price*qty (${targetItem.unitPriceYen * pack.quest.targetQuantity})`,
          path: ['quest', 'expectedChangeYen'],
        })
      }
    }

    if (!itemById.has(pack.quest.rewardItemId)) {
      ctx.addIssue({
        code: 'custom',
        message: `quest.rewardItemId "${pack.quest.rewardItemId}" missing from items[]`,
        path: ['quest', 'rewardItemId'],
      })
    }

    if (!pack.quantityOptions.some((q) => q.value === pack.quest.targetQuantity)) {
      ctx.addIssue({
        code: 'custom',
        message: `quest.targetQuantity (${pack.quest.targetQuantity}) missing from quantityOptions[]`,
        path: ['quest', 'targetQuantity'],
      })
    }

    const validateInlinePrompt = (prompt: SituationalChoicePrompt, pathPrefix: string[]) => {
      const ids = new Set<string>()
      for (const ch of prompt.choices) {
        if (ids.has(ch.id)) {
          ctx.addIssue({
            code: 'custom',
            message: `Duplicate choice id "${ch.id}" in ${prompt.id}`,
            path: [...pathPrefix, 'choices'],
          })
        }
        ids.add(ch.id)
      }
      if (!ids.has(prompt.correctChoiceId)) {
        ctx.addIssue({
          code: 'custom',
          message: `correctChoiceId "${prompt.correctChoiceId}" missing in ${prompt.id}`,
          path: [...pathPrefix, 'correctChoiceId'],
        })
      }
      allLines.push(...prompt.lines, prompt.wrongFeedback, ...prompt.correctFeedback)
    }

    if (pack.quest.changeActivityId) {
      const act = activityById.get(pack.quest.changeActivityId)
      if (!act || act.kind !== 'contextual-choice') {
        ctx.addIssue({
          code: 'custom',
          message: `quest.changeActivityId "${pack.quest.changeActivityId}" must reference a contextual-choice activity`,
          path: ['quest', 'changeActivityId'],
        })
      }
    } else if (pack.quest.changeCheck) {
      validateInlinePrompt(pack.quest.changeCheck, ['quest', 'changeCheck'])
    } else {
      ctx.addIssue({
        code: 'custom',
        message: 'quest must define changeActivityId or changeCheck',
        path: ['quest', 'changeActivityId'],
      })
    }

    if (pack.quest.epilogueActivityId) {
      const act = activityById.get(pack.quest.epilogueActivityId)
      if (!act || act.kind !== 'contextual-choice') {
        ctx.addIssue({
          code: 'custom',
          message: `quest.epilogueActivityId "${pack.quest.epilogueActivityId}" must reference a contextual-choice activity`,
          path: ['quest', 'epilogueActivityId'],
        })
      }
    } else if (pack.quest.epilogueCheck) {
      validateInlinePrompt(pack.quest.epilogueCheck, ['quest', 'epilogueCheck'])
    } else {
      ctx.addIssue({
        code: 'custom',
        message: 'quest must define epilogueActivityId or epilogueCheck',
        path: ['quest', 'epilogueActivityId'],
      })
    }

    if (pack.packKind === 'japanese-rpg') {
      if (!pack.quest.changeActivityId || !pack.quest.epilogueActivityId) {
        ctx.addIssue({
          code: 'custom',
          message: 'japanese-rpg packs must use quest.changeActivityId and quest.epilogueActivityId referencing activities[]',
          path: ['quest'],
        })
      }
    }

    // Check revision references in compatibility
    for (const [i, rev] of pack.compatibility.revisions.entries()) {
      if (!kpById.has(rev.targetId) && !activityById.has(rev.targetId) && !questById.has(rev.targetId)) {
        ctx.addIssue({
          code: 'custom',
          message: `compatibility.revisions[${i}].targetId "${rev.targetId}" does not exist in pack`,
          path: ['compatibility', 'revisions', i, 'targetId'],
        })
      }
    }

    // All lines must have unique IDs and valid knowledgePointIds
    const lineIds = new Set<string>()
    for (const line of allLines) {
      if (lineIds.has(line.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate progressive line id "${line.id}"`,
          path: ['scenes'],
        })
      }
      lineIds.add(line.id)
      for (const kpid of line.knowledgePointIds) {
        if (!kpById.has(kpid)) {
          ctx.addIssue({
            code: 'custom',
            message: `Line "${line.id}" references unknown knowledgePointId "${kpid}"`,
            path: ['scenes'],
          })
        }
      }
    }
  })

export type SituationalPack = z.infer<typeof SituationalPackSchema>

export function validateSituationalPack(data: unknown): SituationalPack {
  return SituationalPackSchema.parse(data)
}

export function isSituationalPackRaw(data: unknown): boolean {
  if (typeof data !== 'object' || data === null) return false
  const kind = (data as { packKind?: unknown }).packKind
  return kind === 'situational-prototype' || kind === 'japanese-rpg'
}

export function resolveActivityById(pack: SituationalPack, activityId: string) {
  return pack.activities.find((a) => a.id === activityId)
}

export function resolveQuestChangeActivity(pack: SituationalPack): ContextualChoiceActivity {
  if (pack.quest.changeActivityId) {
    const act = pack.activities.find((a) => a.id === pack.quest.changeActivityId)
    if (act && act.kind === 'contextual-choice') return act
  }
  if (pack.quest.changeCheck) {
    return {
      id: pack.quest.changeCheck.id,
      kind: 'contextual-choice',
      ability: 'vocab',
      revision: 1,
      knowledgePointIds: [...new Set(pack.quest.changeCheck.lines.flatMap((l) => l.knowledgePointIds))],
      lines: pack.quest.changeCheck.lines,
      choices: pack.quest.changeCheck.choices,
      correctChoiceId: pack.quest.changeCheck.correctChoiceId,
      wrongFeedback: pack.quest.changeCheck.wrongFeedback,
      correctFeedback: pack.quest.changeCheck.correctFeedback,
      status: 'active',
    }
  }
  throw new Error(`Pack "${pack.id}" missing change activity`)
}

export function resolveQuestEpilogueActivity(pack: SituationalPack): ContextualChoiceActivity {
  if (pack.quest.epilogueActivityId) {
    const act = pack.activities.find((a) => a.id === pack.quest.epilogueActivityId)
    if (act && act.kind === 'contextual-choice') return act
  }
  if (pack.quest.epilogueCheck) {
    return {
      id: pack.quest.epilogueCheck.id,
      kind: 'contextual-choice',
      ability: 'pragmatics',
      revision: 1,
      knowledgePointIds: [...new Set(pack.quest.epilogueCheck.lines.flatMap((l) => l.knowledgePointIds))],
      lines: pack.quest.epilogueCheck.lines,
      choices: pack.quest.epilogueCheck.choices,
      correctChoiceId: pack.quest.epilogueCheck.correctChoiceId,
      wrongFeedback: pack.quest.epilogueCheck.wrongFeedback,
      correctFeedback: pack.quest.epilogueCheck.correctFeedback,
      status: 'active',
    }
  }
  throw new Error(`Pack "${pack.id}" missing epilogue activity`)
}
