import type { EventDefinition, RpgPlayer } from '@rpgjs/server'
import type { ProgressiveLine, SituationalPack } from '../../../packages/content'
import { getHubMap, getSituationalPack } from './pack'
import { clearAllInteractPrompts, startProximityWatcher, syncHud, withInteractPrompt } from './hud'
import { showQuestMarker } from './events'
import {
  SITUATIONAL_STATE_VAR,
  applyAcceptErrand,
  applyChangeAnswer,
  applyEpilogueAnswer,
  applyNoticeRead,
  applyShopPurchase,
  applyShopRefund,
  createInitialSituationalState,
  deserializeSituationalState,
  evaluateDelivery,
  isSituationalNpcActive,
  recordHelpToggle,
  recordSeenLines,
  serializeSituationalState,
  summarizePrototypeLearning,
  type SituationalState,
} from './situational-rules'

export const SITUATIONAL_GUI_ID = 'cq-quest-scene'

let sessionSituationalState: SituationalState | null = null
let sessionSituationalBooted = false
const titlePending = new WeakSet<RpgPlayer>()
const activePanelByPlayer = new Map<
  string,
  { gui: any; npcId: string; sceneKey: string; mode: string }
>()

function unlockMovement(player: RpgPlayer): void {
  try {
    ;(player as any).canMove = true
  } catch {
    /* ignore */
  }
}

export function resetSituationalSession(): void {
  sessionSituationalState = null
  sessionSituationalBooted = false
}

export function getSituationalState(player: RpgPlayer): SituationalState {
  const pack = getSituationalPack()
  const raw = player.getVariable(SITUATIONAL_STATE_VAR)
  const parsed = deserializeSituationalState(pack, raw)
  if (parsed) {
    sessionSituationalState = parsed
    return parsed
  }
  if (sessionSituationalState && sessionSituationalState.packId === pack.id) {
    player.setVariable(
      SITUATIONAL_STATE_VAR,
      serializeSituationalState(sessionSituationalState)
    )
    return sessionSituationalState
  }
  const fresh = createInitialSituationalState(pack)
  setSituationalState(player, fresh)
  return fresh
}

function setSituationalState(player: RpgPlayer, state: SituationalState): void {
  sessionSituationalState = state
  player.setVariable(SITUATIONAL_STATE_VAR, serializeSituationalState(state))
  try {
    player.syncChanges()
  } catch {
    /* optional */
  }
}

async function saveSituationalCheckpoint(
  player: RpgPlayer,
  label?: string
): Promise<void> {
  const pack = getSituationalPack()
  try {
    await player.save(0, { label: label ?? pack.topic })
    if (label) {
      await player.showNotification(`原型存档已保存 · ${label}`, {
        type: 'info',
        time: 1800,
      })
    }
  } catch (err) {
    console.warn('[codequest] situational checkpoint save failed:', err)
  }
}

export async function handleSituationalClientReady(
  player: RpgPlayer
): Promise<void> {
  const pack = getSituationalPack()
  const firstBoot = !sessionSituationalBooted

  if (firstBoot && !titlePending.has(player)) {
    titlePending.add(player)
    let saved: any = null
    try {
      saved = await player.load(
        0,
        { reason: 'inspect', source: 'title' },
        { changeMap: false }
      )
    } catch {
      saved = null
    }
    const restored = deserializeSituationalState(
      pack,
      player.getVariable(SITUATIONAL_STATE_VAR)
    )
    const hasSave = Boolean(saved?.ok && restored)
    const title = player.gui('cq-title')
    title.on('new', async () => {
      titlePending.delete(player)
      await title.close()
      await startFreshSituationalRun(player)
    })
    title.on('continue', async () => {
      if (!hasSave || !restored) return
      titlePending.delete(player)
      await title.close()
      setSituationalState(player, restored)
      sessionSituationalBooted = true
      unlockMovement(player)
      syncHud(player)
    })

    const stageHint = restored
      ? `${pack.copy.hubName} · ${restored.game.stage}`
      : ''

    await title.open(
      {
        topic: pack.topic,
        hasSave,
        saveLabel: hasSave ? stageHint : '',
        saveMessage: hasSave ? '' : pack.copy.noSaveMessage,
        kicker: pack.copy.titleKicker,
        heading: pack.copy.titleHeading,
        description: pack.copy.titleDescription,
        primaryLabel: pack.copy.startButton,
        secondaryLabel: pack.copy.continueButton,
        prototypeNote: pack.copy.titlePrototypeNote,
      },
      { waitingAction: false, blockPlayerInput: true }
    )
    return
  }

  // Already booted (e.g. reconnect)
  getSituationalState(player)
  sessionSituationalBooted = true
  unlockMovement(player)
  syncHud(player)
}

export async function startFreshSituationalRun(
  player: RpgPlayer,
  opts: { teleportToSpawn?: boolean } = {}
): Promise<void> {
  const pack = getSituationalPack()
  const hub = getHubMap(pack)
  resetSituationalSession()
  clearAllInteractPrompts(player)
  const fresh = createInitialSituationalState(pack)
  setSituationalState(player, fresh)
  sessionSituationalBooted = true
  const currentMapId = player.getCurrentMap()?.id?.replace(/^map-/, '')
  if (currentMapId !== hub.tiledId) {
    await player.changeMap(hub.tiledId, hub.spawn)
  } else if (opts.teleportToSpawn && typeof (player as any).teleport === 'function') {
    try {
      await (player as any).teleport(hub.spawn)
    } catch {
      /* ignore */
    }
  }
  await saveSituationalCheckpoint(player, pack.copy.hubName)
  unlockMovement(player)
  startProximityWatcher(player)
  syncHud(player)
}

function makeBasePayload(
  pack: SituationalPack,
  state: SituationalState,
  opts: {
    mode: 'dialogue' | 'shop' | 'choice' | 'complete'
    sceneKey: string
    title: string
    lines: ProgressiveLine[]
    actionType?: 'close' | 'accept-errand' | 'complete-open'
    feedbackLine?: ProgressiveLine | null
    feedbackStatus?: 'wrong' | 'correct' | ''
    choices?: Array<{ id: string; labelJp: string; reading: string }>
    canRefund?: boolean
    canBuy?: boolean
  }
) {
  const bagItemInfo = state.game.bagItem
    ? pack.items.find((i) => i.id === state.game.bagItem?.itemId)
    : null
  const rewardItemInfo = state.game.rewardItemId
    ? pack.items.find((i) => i.id === state.game.rewardItemId)
    : null

  return {
    mode: opts.mode,
    sceneKey: opts.sceneKey,
    title: opts.title,
    lines: opts.lines,
    actionType: opts.actionType ?? 'close',
    feedbackLine: opts.feedbackLine ?? null,
    feedbackStatus: opts.feedbackStatus ?? '',
    choices: opts.choices ?? [],
    walletYen: state.game.walletYen,
    currencyUnit: pack.copy.currencyUnit,
    walletLabel: pack.copy.walletLabel,
    bagLabel: pack.copy.bagLabel,
    bagSummary: bagItemInfo
      ? `${bagItemInfo.nameJp} ×${state.game.bagItem!.quantity}`
      : rewardItemInfo
        ? `${rewardItemInfo.nameJp} ×1`
        : pack.copy.emptyBagLabel,
    shopItems: pack.items
      .filter((i) => i.forSale)
      .map((i) => ({
        id: i.id,
        nameJp: i.nameJp,
        reading: i.reading,
        unitPriceYen: i.unitPriceYen,
        counterJp: i.counterJp,
      })),
    quantityOptions: pack.quantityOptions,
    canBuy: Boolean(opts.canBuy),
    canRefund: Boolean(opts.canRefund),
    helpLabels: pack.copy.helpLabels,
    actionLabels: pack.copy.actionLabels,
    openedHelp: state.learning.helpOpened[opts.sceneKey] ?? [],
    completeSummary:
      opts.mode === 'complete'
        ? {
            title: pack.copy.completeTitle,
            body: pack.copy.completeSummary,
            exploreButton: pack.copy.exploreButton,
            replayButton: pack.copy.replayButton,
            stats: summarizePrototypeLearning(pack, state),
          }
        : null,
  }
}

export async function openSituationalNpc(
  player: RpgPlayer,
  npcId: string
): Promise<void> {
  const pack = getSituationalPack()
  const npc = pack.npcs.find((n) => n.id === npcId)
  if (!npc) return

  let state = getSituationalState(player)

  const gui = player.gui(SITUATIONAL_GUI_ID)
  const closeAndUnlock = async () => {
    activePanelByPlayer.delete(player.id)
    try {
      await gui.close()
    } catch {
      /* ignore */
    }
    unlockMovement(player)
    syncHud(player)
  }

  const openPayload = (payload: ReturnType<typeof makeBasePayload>) => {
    activePanelByPlayer.set(player.id, {
      gui,
      npcId,
      sceneKey: payload.sceneKey,
      mode: payload.mode,
    })
    gui.open(payload, { waitingAction: false, blockPlayerInput: true })
  }

  gui.on('help', async (data: { sceneKey?: string; level?: string }) => {
    const active = activePanelByPlayer.get(player.id)
    if (!active) return
    const next = recordHelpToggle(
      getSituationalState(player),
      String(data?.sceneKey || active.sceneKey),
      String(data?.level || '')
    )
    setSituationalState(player, next)
    await saveSituationalCheckpoint(player)
  })

  gui.on('close', async () => {
    await closeAndUnlock()
  })

  gui.on('accept-errand', async () => {
    const next = applyAcceptErrand(pack, getSituationalState(player))
    setSituationalState(player, next)
    await saveSituationalCheckpoint(player, pack.quest.title)
    await closeAndUnlock()
  })

  gui.on('buy', async (data: { itemId?: string; quantity?: number }) => {
    const res = applyShopPurchase(
      pack,
      getSituationalState(player),
      String(data?.itemId || ''),
      Number(data?.quantity || 0)
    )
    if (!res.ok) return
    setSituationalState(player, res.state)
    await saveSituationalCheckpoint(player, pack.scenes.shopOpen.title)
    openPayload(
      makeBasePayload(pack, res.state, {
        mode: 'dialogue',
        sceneKey: 'shop.bought',
        title: pack.scenes.shopOpen.title,
        lines: [pack.scenes.shopOpen.purchaseConfirmLine],
        actionType: 'close',
      })
    )
  })

  gui.on('refund', async () => {
    const res = applyShopRefund(pack, getSituationalState(player))
    if (!res.ok) return
    setSituationalState(player, res.state)
    await saveSituationalCheckpoint(player, pack.scenes.shopOpen.title)
    openPayload(
      makeBasePayload(pack, res.state, {
        mode: 'shop',
        sceneKey: 'shop.open',
        title: pack.scenes.shopOpen.title,
        lines: [pack.scenes.shopOpen.refundLine, ...pack.scenes.shopOpen.lines],
        canBuy: true,
        canRefund: false,
      })
    )
  })

  gui.on('choice', async (data: { choiceId?: string }) => {
    const active = activePanelByPlayer.get(player.id)
    if (!active) return
    const choiceId = String(data?.choiceId || '')
    const current = getSituationalState(player)

    if (active.sceneKey === 'quest.change') {
      const res = applyChangeAnswer(pack, current, choiceId)
      if (res.invalid) return
      setSituationalState(player, res.state)
      if (res.ok) {
        await saveSituationalCheckpoint(player, pack.scenes.requesterAfterDelivery.title)
        openPayload(
          makeBasePayload(pack, res.state, {
            mode: 'dialogue',
            sceneKey: 'quest.change.done',
            title: pack.scenes.requesterAfterDelivery.title,
            lines: pack.quest.changeCheck.correctFeedback,
            actionType: 'close',
          })
        )
      } else {
        await saveSituationalCheckpoint(player)
        openPayload(
          makeBasePayload(pack, res.state, {
            mode: 'choice',
            sceneKey: 'quest.change',
            title: pack.scenes.requesterIntro.title,
            lines: pack.quest.changeCheck.lines,
            choices: pack.quest.changeCheck.choices,
            feedbackLine: pack.quest.changeCheck.wrongFeedback,
            feedbackStatus: 'wrong',
          })
        )
      }
      return
    }

    if (active.sceneKey === 'quest.epilogue') {
      const res = applyEpilogueAnswer(pack, current, choiceId)
      if (res.invalid) return
      setSituationalState(player, res.state)
      if (res.ok) {
        await saveSituationalCheckpoint(player, pack.copy.completeTitle)
        openPayload(
          makeBasePayload(pack, res.state, {
            mode: 'complete',
            sceneKey: 'quest.complete',
            title: pack.copy.completeTitle,
            lines: pack.quest.epilogueCheck.correctFeedback,
          })
        )
      } else {
        await saveSituationalCheckpoint(player)
        openPayload(
          makeBasePayload(pack, res.state, {
            mode: 'choice',
            sceneKey: 'quest.epilogue',
            title: pack.scenes.epilogueBeforeDelivery.title,
            lines: pack.quest.epilogueCheck.lines,
            choices: pack.quest.epilogueCheck.choices,
            feedbackLine: pack.quest.epilogueCheck.wrongFeedback,
            feedbackStatus: 'wrong',
          })
        )
      }
    }
  })

  gui.on('replay', async () => {
    await closeAndUnlock()
    await startFreshSituationalRun(player, { teleportToSpawn: true })
  })

  // Route by NPC role + authoritative game state
  if (npc.role === 'notice') {
    state = applyNoticeRead(pack, state)
    setSituationalState(player, state)
    await saveSituationalCheckpoint(player, pack.scenes.noticeBoard.title)
    syncHud(player)
    openPayload(
      makeBasePayload(pack, state, {
        mode: 'dialogue',
        sceneKey: 'scene.notice',
        title: pack.scenes.noticeBoard.title,
        lines: pack.scenes.noticeBoard.lines,
        actionType: 'close',
      })
    )
    return
  }

  if (npc.role === 'requester') {
    if (state.game.stage === 'arrived' || state.game.stage === 'notice_read') {
      state = recordSeenLines(state, pack.scenes.requesterIntro.lines)
      setSituationalState(player, state)
      openPayload(
        makeBasePayload(pack, state, {
          mode: 'dialogue',
          sceneKey: 'scene.hanako.intro',
          title: pack.scenes.requesterIntro.title,
          lines: pack.scenes.requesterIntro.lines,
          actionType: 'accept-errand',
        })
      )
      return
    }
    if (state.game.stage === 'errand_accepted') {
      state = recordSeenLines(state, pack.scenes.requesterReminder.lines)
      setSituationalState(player, state)
      openPayload(
        makeBasePayload(pack, state, {
          mode: 'dialogue',
          sceneKey: 'scene.hanako.reminder',
          title: pack.scenes.requesterReminder.title,
          lines: pack.scenes.requesterReminder.lines,
          actionType: 'close',
        })
      )
      return
    }
    if (state.game.stage === 'item_bought') {
      const delivery = evaluateDelivery(pack, state)
      setSituationalState(player, delivery.state)
      if (delivery.outcome === 'wrong_item') {
        await saveSituationalCheckpoint(player, pack.scenes.requesterWrongItem.title)
        syncHud(player)
        openPayload(
          makeBasePayload(pack, delivery.state, {
            mode: 'dialogue',
            sceneKey: 'scene.hanako.wrong_item',
            title: pack.scenes.requesterWrongItem.title,
            lines: pack.scenes.requesterWrongItem.lines,
            actionType: 'close',
          })
        )
        return
      }
      if (delivery.outcome === 'wrong_quantity') {
        await saveSituationalCheckpoint(player, pack.scenes.requesterWrongQuantity.title)
        syncHud(player)
        openPayload(
          makeBasePayload(pack, delivery.state, {
            mode: 'dialogue',
            sceneKey: 'scene.hanako.wrong_qty',
            title: pack.scenes.requesterWrongQuantity.title,
            lines: pack.scenes.requesterWrongQuantity.lines,
            actionType: 'close',
          })
        )
        return
      }
      if (delivery.outcome === 'ready_for_change') {
        openPayload(
          makeBasePayload(pack, delivery.state, {
            mode: 'choice',
            sceneKey: 'quest.change',
            title: pack.scenes.requesterIntro.title,
            lines: pack.quest.changeCheck.lines,
            choices: pack.quest.changeCheck.choices,
          })
        )
        return
      }
    }
    state = recordSeenLines(state, pack.scenes.requesterAfterDelivery.lines)
    setSituationalState(player, state)
    openPayload(
      makeBasePayload(pack, state, {
        mode: 'dialogue',
        sceneKey: 'scene.hanako.done',
        title: pack.scenes.requesterAfterDelivery.title,
        lines: pack.scenes.requesterAfterDelivery.lines,
        actionType: 'close',
      })
    )
    return
  }

  if (npc.role === 'shopkeeper') {
    if (state.game.stage === 'arrived' || state.game.stage === 'notice_read') {
      state = recordSeenLines(state, pack.scenes.shopBeforeErrand.lines)
      setSituationalState(player, state)
      openPayload(
        makeBasePayload(pack, state, {
          mode: 'dialogue',
          sceneKey: 'scene.shop.before',
          title: pack.scenes.shopBeforeErrand.title,
          lines: pack.scenes.shopBeforeErrand.lines,
          actionType: 'close',
        })
      )
      return
    }
    if (state.game.stage === 'errand_accepted') {
      state = recordSeenLines(state, pack.scenes.shopOpen.lines)
      setSituationalState(player, state)
      openPayload(
        makeBasePayload(pack, state, {
          mode: 'shop',
          sceneKey: 'shop.open',
          title: pack.scenes.shopOpen.title,
          lines: pack.scenes.shopOpen.lines,
          canBuy: true,
          canRefund: false,
        })
      )
      return
    }
    if (state.game.stage === 'item_bought') {
      state = recordSeenLines(state, [pack.scenes.shopOpen.alreadyHoldingLine])
      setSituationalState(player, state)
      openPayload(
        makeBasePayload(pack, state, {
          mode: 'shop',
          sceneKey: 'shop.holding',
          title: pack.scenes.shopOpen.title,
          lines: [pack.scenes.shopOpen.alreadyHoldingLine],
          canBuy: false,
          canRefund: true,
        })
      )
      return
    }
    state = recordSeenLines(state, pack.scenes.shopOpen.afterCompleteLines)
    setSituationalState(player, state)
    openPayload(
      makeBasePayload(pack, state, {
        mode: 'dialogue',
        sceneKey: 'scene.shop.done',
        title: pack.scenes.shopOpen.title,
        lines: pack.scenes.shopOpen.afterCompleteLines,
        actionType: 'close',
      })
    )
    return
  }

  if (npc.role === 'epilogue') {
    if (state.game.stage === 'delivered') {
      state = recordSeenLines(state, pack.quest.epilogueCheck.lines)
      setSituationalState(player, state)
      openPayload(
        makeBasePayload(pack, state, {
          mode: 'choice',
          sceneKey: 'quest.epilogue',
          title: pack.scenes.epilogueBeforeDelivery.title,
          lines: pack.quest.epilogueCheck.lines,
          choices: pack.quest.epilogueCheck.choices,
        })
      )
      return
    }
    if (state.game.stage === 'completed') {
      state = recordSeenLines(state, pack.scenes.epilogueAfterComplete.lines)
      setSituationalState(player, state)
      openPayload(
        makeBasePayload(pack, state, {
          mode: 'dialogue',
          sceneKey: 'scene.epilogue.revisit',
          title: pack.scenes.epilogueAfterComplete.title,
          lines: pack.scenes.epilogueAfterComplete.lines,
          actionType: 'close',
        })
      )
      return
    }
    state = recordSeenLines(state, pack.scenes.epilogueBeforeDelivery.lines)
    setSituationalState(player, state)
    openPayload(
      makeBasePayload(pack, state, {
        mode: 'dialogue',
        sceneKey: 'scene.epilogue.before',
        title: pack.scenes.epilogueBeforeDelivery.title,
        lines: pack.scenes.epilogueBeforeDelivery.lines,
        actionType: 'close',
      })
    )
  }
}

/** Generic thin event factory for situational prototype NPCs/objects (E1, E4). */
export function createSituationalNpcEvent(
  npcId: string,
  options?: { graphic?: string; promptLabel?: string }
): EventDefinition {
  const resolveNpc = () => {
    try {
      return getSituationalPack().npcs.find((n) => n.id === npcId)
    } catch {
      return undefined
    }
  }
  const graphic = options?.graphic ?? resolveNpc()?.graphic ?? 'female'
  const label = () => options?.promptLabel ?? resolveNpc()?.promptLabel ?? '对话'

  return withInteractPrompt(
    {
      onInit() {
        this.setGraphic(graphic)
        this.through = true
        showQuestMarker(this, resolveNpc()?.role === 'notice')
      },
      onChanges(player: RpgPlayer) {
        try {
          const pack = getSituationalPack()
          const state = getSituationalState(player)
          showQuestMarker(this, isSituationalNpcActive(pack, state, npcId))
        } catch {
          showQuestMarker(this, false)
        }
      },
      async onAction(player: RpgPlayer) {
        await openSituationalNpc(player, npcId)
      },
    },
    label
  )
}
