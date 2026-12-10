import { z } from 'zod'
import {
  MapBindingSchema,
  PackPlayerSchema,
  PackSaveSchema,
  PackWorldBindSchema,
} from './schema'

export const KnowledgePointCategorySchema = z.enum([
  'vocab',
  'grammar',
  'reading',
  'pragmatics',
])

export const KnowledgePointSchema = z.object({
  id: z.string().min(1),
  category: KnowledgePointCategorySchema,
  level: z.enum(['N5', 'N4', 'N3', 'N2', 'N1']),
  label: z.string().min(1),
  summaryZh: z.string().min(1),
})
export type KnowledgePoint = z.infer<typeof KnowledgePointSchema>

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
  knowledgePointIds: z.array(z.string().min(1)).min(1),
  auditNote: z.string().min(1),
})
export type ProgressiveLine = z.infer<typeof ProgressiveLineSchema>

export const SituationalItemSchema = z.object({
  id: z.string().min(1),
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

export const ContextualChoiceSchema = z.object({
  id: z.string().min(1),
  labelJp: z.string().min(1),
  reading: z.string().min(1),
})
export type ContextualChoice = z.infer<typeof ContextualChoiceSchema>

export const SituationalChoicePromptSchema = z.object({
  id: z.string().min(1),
  lines: z.array(ProgressiveLineSchema).min(1),
  choices: z.array(ContextualChoiceSchema).min(2),
  correctChoiceId: z.string().min(1),
  wrongFeedback: ProgressiveLineSchema,
  correctFeedback: z.array(ProgressiveLineSchema).min(1),
})
export type SituationalChoicePrompt = z.infer<typeof SituationalChoicePromptSchema>

export const SituationalQuestStepSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().nonnegative(),
  objectiveText: z.string().min(1),
})

export const SituationalNpcRoleSchema = z.enum([
  'notice',
  'requester',
  'shopkeeper',
  'epilogue',
])

export const SituationalNpcSchema = z.object({
  id: z.string().min(1),
  role: SituationalNpcRoleSchema,
  name: z.string().min(1),
  promptLabel: z.string().min(1),
  graphic: z.string().min(1),
})
export type SituationalNpc = z.infer<typeof SituationalNpcSchema>

export const SituationalSaveSchema = PackSaveSchema.extend({
  isPrototype: z.boolean().default(true),
  storageKeyPrefix: z.string().min(1).default('codequest-prototype-save-'),
})

export const SituationalCopySchema = z.object({
  hubName: z.string().min(1),
  titleKicker: z.string().min(1),
  titleHeading: z.string().min(1),
  titleDescription: z.string().min(1),
  titlePrototypeNote: z.string().min(1),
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
    packKind: z.literal('situational-prototype'),
    id: z.string().min(1),
    topic: z.string().min(1),
    version: z.string().min(1),
    learningGoals: z.array(z.string().min(1)).min(3).max(5),
    targetAudience: z.string().min(1),
    maps: z.array(MapBindingSchema).min(1),
    player: PackPlayerSchema,
    save: SituationalSaveSchema,
    world: PackWorldBindSchema.optional(),
    knowledgePoints: z.array(KnowledgePointSchema).min(3),
    items: z.array(SituationalItemSchema).min(3),
    quantityOptions: z.array(QuantityOptionSchema).min(3),
    npcs: z.array(SituationalNpcSchema).min(3),
    quest: z.object({
      id: z.string().min(1),
      title: z.string().min(1),
      budgetYen: z.number().int().positive(),
      targetItemId: z.string().min(1),
      targetQuantity: z.number().int().positive(),
      expectedChangeYen: z.number().int().nonnegative(),
      rewardItemId: z.string().min(1),
      steps: z.array(SituationalQuestStepSchema).min(4),
      changeCheck: SituationalChoicePromptSchema,
      epilogueCheck: SituationalChoicePromptSchema,
    }),
    scenes: SituationalScenesSchema,
    copy: SituationalCopySchema,
  })
  .superRefine((pack, ctx) => {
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

    const kpIds = new Set<string>()
    for (const kp of pack.knowledgePoints) {
      if (kpIds.has(kp.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate knowledgePoint id "${kp.id}"`,
          path: ['knowledgePoints'],
        })
      }
      kpIds.add(kp.id)
    }

    const itemById = new Map<string, SituationalItem>()
    for (const item of pack.items) {
      if (itemById.has(item.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate item id "${item.id}"`,
          path: ['items'],
        })
      }
      itemById.set(item.id, item)
    }

    const npcIds = new Set<string>()
    const npcRoles = new Set<string>()
    for (const npc of pack.npcs) {
      if (npcIds.has(npc.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate npc id "${npc.id}"`,
          path: ['npcs'],
        })
      }
      npcIds.add(npc.id)
      npcRoles.add(npc.role)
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

    const stepIds = new Set<string>()
    for (const step of pack.quest.steps) {
      if (stepIds.has(step.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate quest step id "${step.id}"`,
          path: ['quest', 'steps'],
        })
      }
      stepIds.add(step.id)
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

    const validateChoicePrompt = (prompt: SituationalChoicePrompt, pathPrefix: string[]) => {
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
    }

    validateChoicePrompt(pack.quest.changeCheck, ['quest', 'changeCheck'])
    validateChoicePrompt(pack.quest.epilogueCheck, ['quest', 'epilogueCheck'])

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
      ...pack.quest.changeCheck.lines,
      pack.quest.changeCheck.wrongFeedback,
      ...pack.quest.changeCheck.correctFeedback,
      ...pack.quest.epilogueCheck.lines,
      pack.quest.epilogueCheck.wrongFeedback,
      ...pack.quest.epilogueCheck.correctFeedback,
    ]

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
        if (!kpIds.has(kpid)) {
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
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { packKind?: unknown }).packKind === 'situational-prototype'
  )
}
