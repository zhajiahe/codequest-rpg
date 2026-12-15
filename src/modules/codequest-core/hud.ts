import type { RpgPlayer, EventDefinition } from '@rpgjs/server'
import { isSituationalPack } from '../../../packages/content'
import { getAnyPack, getPack, getStoryNode, packCopy } from './pack'
import {
  SITUATIONAL_STATE_VAR,
  buildSituationalObjectives,
  buildSituationalStatusBadges,
  createInitialGameState,
  deserializeGameState,
} from './situational-rules'

/** Matches provideClientGlobalConfig keyboardControls.action (Space + Enter). */
export const ACTION_KEY_LABEL = 'Space / Enter'

/**
 * Proximity uses hitbox *centers* (RPGJS x/y are top-left of the hitbox).
 * Enter is tight; exit is looser to avoid flicker on the edge while walking.
 */
const PROMPT_ENTER = 56
const PROMPT_EXIT = 72
/** Within this distance, facing is not required (adjacent / overlapping). */
const PROMPT_ADJACENT = 40
const PROMPT_SHAPE_ID = 'cq-interact'

export const HUD_GUI_ID = 'cq-hud'

export type HudObjective = {
  id: string
  text: string
  done: boolean
}

export type HudPrompt = {
  visible: boolean
  label: string
  actionKey: string
}

export type HudTelemetry = {
  packId: string
  mapId: string
  x: number
  y: number
  tier: string
}

export type HudStatusBadge = {
  id: string
  label: string
  value: string
}

export type HudData = {
  title: string
  topic: string
  objectives: HudObjective[]
  statusBadges: HudStatusBadge[]
  prompt: HudPrompt
  telemetry: HudTelemetry
}

type PromptSource = { eventId: string; label: string; dist: number }

const hudGuis = new WeakMap<RpgPlayer, any>()
const promptByPlayer = new WeakMap<RpgPlayer, Map<string, PromptSource>>()
/** event instance → prompt label (registered in withInteractPrompt onInit) */
const interactLabels = new WeakMap<object, string>()
/** Stable id → label (backup if event instance identity differs) */
const interactLabelsById = new Map<string, string>()
const proximityTimers = new WeakMap<RpgPlayer, ReturnType<typeof setInterval>>()
/** Last shown prompt id — used for exit hysteresis. */
const lastPromptId = new WeakMap<RpgPlayer, string | null>()
const lastTelemetryKey = new WeakMap<RpgPlayer, string>()
/** Prevent the close key from immediately reopening the same interaction. */
const interactionBusy = new WeakSet<RpgPlayer>()
const interactionBlockedUntil = new WeakMap<RpgPlayer, number>()
const INTERACTION_REOPEN_COOLDOWN = 400

function promptMap(player: RpgPlayer): Map<string, PromptSource> {
  let map = promptByPlayer.get(player)
  if (!map) {
    map = new Map()
    promptByPlayer.set(player, map)
  }
  return map
}

function activePrompt(player: RpgPlayer): HudPrompt {
  const map = promptMap(player)
  if (map.size === 0) {
    return { visible: false, label: '', actionKey: ACTION_KEY_LABEL }
  }
  let best: PromptSource | undefined
  for (const src of map.values()) {
    if (!best || src.dist < best.dist) best = src
  }
  return {
    visible: true,
    label: best?.label ?? 'Interact',
    actionKey: ACTION_KEY_LABEL,
  }
}

function nodeDone(player: RpgPlayer, nodeId: string): boolean {
  const node = getStoryNode(getPack(), nodeId)
  return node.unlocks.every((flag) => !!player.getVariable(flag))
}

function readPos(entity: any): { x: number; y: number } | null {
  if (!entity) return null
  const x = typeof entity.x === 'function' ? entity.x() : entity.x
  const y = typeof entity.y === 'function' ? entity.y() : entity.y
  if (typeof x !== 'number' || typeof y !== 'number' || Number.isNaN(x) || Number.isNaN(y)) {
    return null
  }
  return { x, y }
}

function readHitbox(entity: any): { w: number; h: number } {
  const hb = typeof entity?.hitbox === 'function' ? entity.hitbox() : entity?.hitbox
  const w = Number(hb?.w ?? hb?.width ?? 32)
  const h = Number(hb?.h ?? hb?.height ?? 32)
  return {
    w: Number.isFinite(w) && w > 0 ? w : 32,
    h: Number.isFinite(h) && h > 0 ? h : 32,
  }
}

/** Center of the entity hitbox in map pixels. */
function readCenter(entity: any): { x: number; y: number } | null {
  const pos = readPos(entity)
  if (!pos) return null
  const hb = readHitbox(entity)
  return { x: pos.x + hb.w / 2, y: pos.y + hb.h / 2 }
}

function readDirection(entity: any): string {
  const d = typeof entity?.direction === 'function' ? entity.direction() : entity?.direction
  return String(d ?? 'down').toLowerCase()
}

/**
 * True when the player is facing toward the target (or is adjacent).
 * Soft facing: dominant axis may be loose so diagonal approaches still count.
 */
function isFacingToward(
  me: { x: number; y: number },
  target: { x: number; y: number },
  direction: string,
  dist: number
): boolean {
  if (dist <= PROMPT_ADJACENT) return true
  const dx = target.x - me.x
  const dy = target.y - me.y
  const adx = Math.abs(dx)
  const ady = Math.abs(dy)
  // Very near sideways approaches still count if mostly aligned.
  switch (direction) {
    case 'up':
    case 'top':
      return dy <= 8 && (ady + 12) >= adx * 0.25
    case 'down':
    case 'bottom':
      return dy >= -8 && (ady + 12) >= adx * 0.25
    case 'left':
      return dx <= 8 && (adx + 12) >= ady * 0.25
    case 'right':
      return dx >= -8 && (adx + 12) >= ady * 0.25
    default:
      return true
  }
}

function listMapEvents(map: any): any[] {
  if (!map) return []
  if (typeof map.getEvents === 'function') {
    const list = map.getEvents()
    return Array.isArray(list) ? list : []
  }
  const raw = typeof map.events === 'function' ? map.events() : map.events
  if (raw && typeof raw === 'object') return Object.values(raw)
  return []
}

function eventPromptLabel(ev: any): string | undefined {
  const owned = ev?.cqInteractLabel
  if (typeof owned === 'string' && owned.length > 0) return owned
  const fromInstance = interactLabels.get(ev)
  if (fromInstance) return fromInstance
  const id = String(ev?.id ?? ev?.name ?? '')
  return id ? interactLabelsById.get(id) : undefined
}

function eventKey(ev: any, label: string): string {
  const id = ev?.id ?? ev?.name
  return id != null && String(id).length > 0 ? String(id) : label
}

/** Derive live objectives from the active pack + player flag variables. */
export function buildObjectives(player: RpgPlayer): HudObjective[] {
  const anyPack = getAnyPack()
  if (isSituationalPack(anyPack)) {
    const state =
      deserializeGameState(anyPack, player.getVariable(SITUATIONAL_STATE_VAR)) ??
      createInitialGameState(anyPack)
    if (import.meta.env?.DEV && player.getVariable('reviewDeliveryObjective')) {
      const text = String(player.getVariable('reviewDeliveryObjective'))
      return [{ id: 'review.delivery', text, done: text.startsWith('已送达') }]
    }
    return buildSituationalObjectives(anyPack, state)
  }
  const pack = getPack()
  const ef = pack.engineFlags
  const items: HudObjective[] = [
    {
      id: 'placement',
      text: packCopy('placementObjective'),
      done: !!player.getVariable(ef.difficulty),
    },
  ]

  for (const node of [...pack.storyNodes].sort((a, b) => a.order - b.order)) {
    items.push({
      id: node.id,
      text: `Master: ${node.title}`,
      done: nodeDone(player, node.id),
    })
  }

  items.push({
    id: 'boss',
    text: packCopy('bossObjective'),
    done:
      !!player.getVariable(ef.bossBeaten) || !!player.getVariable(ef.topicComplete),
  })

  return items
}

function readTelemetry(player: RpgPlayer): HudTelemetry {
  const pack = getAnyPack()
  const pos = readPos(player)
  const mapId = String(player.getCurrentMap?.()?.id ?? '').replace(/^map-/, '')
  let tier = ''
  if (isSituationalPack(pack)) {
    const state = deserializeGameState(pack, player.getVariable(SITUATIONAL_STATE_VAR))
    tier = state?.errand.stage ?? 'arrived'
  } else {
    tier = String(player.getVariable(pack.engineFlags.difficulty) ?? '')
  }
  return {
    packId: pack.id,
    mapId,
    x: pos ? Math.round(pos.x) : -1,
    y: pos ? Math.round(pos.y) : -1,
    tier,
  }
}

export function buildHudData(player: RpgPlayer): HudData {
  const pack = getAnyPack()
  const telemetry = readTelemetry(player)
  lastTelemetryKey.set(player, `${telemetry.mapId}:${telemetry.x}:${telemetry.y}:${telemetry.tier}`)
  const statusBadges = isSituationalPack(pack)
    ? buildSituationalStatusBadges(
        pack,
        deserializeGameState(pack, player.getVariable(SITUATIONAL_STATE_VAR)) ??
          createInitialGameState(pack)
      )
    : []
  return {
    title: isSituationalPack(pack) ? pack.copy.hudTitle : 'Objectives',
    topic: pack.topic,
    objectives: buildObjectives(player),
    statusBadges: import.meta.env?.DEV && player.getVariable('reviewDeliveryObjective') ? [] : statusBadges,
    prompt: activePrompt(player),
    telemetry,
  }
}

/**
 * Open or refresh the always-on HUD.
 * Reuses the same Gui instance (player.gui() would drop handlers / reopen churn).
 */
export function syncHud(player: RpgPlayer): void {
  const data = buildHudData(player)
  let gui = hudGuis.get(player) ?? (player as any).getGui?.(HUD_GUI_ID)
  if (!gui) {
    gui = player.gui(HUD_GUI_ID)
    hudGuis.set(player, gui)
    void gui.open(data, { waitingAction: false, blockPlayerInput: false })
    return
  }
  hudGuis.set(player, gui)
  gui.update(data)
}

export function clearHud(player: RpgPlayer): void {
  stopProximityWatcher(player)
  hudGuis.delete(player)
  promptByPlayer.delete(player)
  lastPromptId.delete(player)
  lastTelemetryKey.delete(player)
}

/** Drop proximity prompts (e.g. after a map change) without closing the HUD. */
export function clearAllInteractPrompts(player: RpgPlayer): void {
  const map = promptByPlayer.get(player)
  if (!map || map.size === 0) {
    lastPromptId.set(player, null)
    return
  }
  map.clear()
  lastPromptId.set(player, null)
  syncHud(player)
}

export function setInteractPrompt(
  player: RpgPlayer,
  eventId: string,
  label: string,
  dist = 0
): void {
  promptMap(player).set(eventId, { eventId, label, dist })
  // Re-resolve nearest so overlapping zones don't stick on a far label.
  refreshProximityPrompt(player)
}

export function clearInteractPrompt(player: RpgPlayer, eventId: string): void {
  const map = promptMap(player)
  if (!map.has(eventId)) return
  map.delete(eventId)
  if (lastPromptId.get(player) === eventId) lastPromptId.set(player, null)
  syncHud(player)
}

function playerCanMove(player: any): boolean {
  const raw = player?._canMove ?? player?.canMove
  if (typeof raw === 'function') {
    try {
      return raw() !== false
    } catch {
      return true
    }
  }
  if (raw && typeof raw === 'object' && 'value' in raw) {
    return (raw as { value: unknown }).value !== false
  }
  return raw !== false
}

/**
 * Scan map events for the nearest interactable in range and update the prompt.
 * Uses hitbox centers, facing, and enter/exit hysteresis so empty paths stay quiet.
 */
export function refreshProximityPrompt(player: RpgPlayer): void {
  const map = player.getCurrentMap?.() as any
  if (!map) return
  // Dialogs and custom quest GUIs set canMove=false. Hide the world prompt
  // while they own input so it cannot fight the dialog action key.
  if (!playerCanMove(player) || interactionBusy.has(player)) {
    const current = promptMap(player)
    if (current.size > 0) {
      current.clear()
      lastPromptId.set(player, null)
      syncHud(player)
    }
    return
  }
  const me = readCenter(player)
  if (!me) return
  const facing = readDirection(player)
  const prevId = lastPromptId.get(player) ?? null

  let bestId: string | null = null
  let bestLabel = ''
  let bestDist = Infinity

  for (const ev of listMapEvents(map)) {
    if (!ev || ev === player) continue
    const label = eventPromptLabel(ev)
    if (!label) continue
    const pos = readCenter(ev)
    if (!pos) continue
    const dist = Math.hypot(pos.x - me.x, pos.y - me.y)
    const id = eventKey(ev, label)
    const limit = id === prevId ? PROMPT_EXIT : PROMPT_ENTER
    if (dist > limit) continue
    if (!isFacingToward(me, pos, facing, dist)) continue
    if (dist < bestDist) {
      bestDist = dist
      bestId = id
      bestLabel = label
    }
  }

  const current = promptMap(player)

  const t = readTelemetry(player)
  const tKey = `${t.mapId}:${t.x}:${t.y}:${t.tier}`
  const telemetryChanged = hudGuis.has(player) && lastTelemetryKey.get(player) !== tKey

  if (!bestId) {
    if (current.size > 0) {
      current.clear()
      lastPromptId.set(player, null)
      syncHud(player)
    } else if (telemetryChanged) {
      syncHud(player)
    }
    return
  }

  const prev = current.size === 1 ? [...current.values()][0] : null
  if (prev && prev.eventId === bestId && prev.label === bestLabel) {
    prev.dist = bestDist
    lastPromptId.set(player, bestId)
    if (telemetryChanged) syncHud(player)
    return
  }

  current.clear()
  current.set(bestId, { eventId: bestId, label: bestLabel, dist: bestDist })
  lastPromptId.set(player, bestId)
  syncHud(player)
}

export function startProximityWatcher(player: RpgPlayer): void {
  stopProximityWatcher(player)
  refreshProximityPrompt(player)
  const timer = setInterval(() => {
    try {
      refreshProximityPrompt(player)
    } catch {
      // player may have disconnected mid-tick
    }
  }, 150)
  proximityTimers.set(player, timer)
}

export function stopProximityWatcher(player: RpgPlayer): void {
  const timer = proximityTimers.get(player)
  if (timer) {
    clearInterval(timer)
    proximityTimers.delete(player)
  }
}

/**
 * Mark an event as interactable so the proximity watcher / detect shapes can
 * show a prompt. Attaches an RPGJS detection zone when physics is ready.
 * Does not block movement or auto-open dialogs.
 * `label` may be a string or a thunk resolved at onInit / detect time (multi-pack).
 */
export function withInteractPrompt(
  def: EventDefinition,
  label: string | (() => string)
): EventDefinition {
  const resolveLabel = () => (typeof label === 'function' ? label() : label)
  const prevInit = def.onInit
  const prevAction = def.onAction
  const prevDetectIn = def.onDetectInShape
  const prevDetectOut = def.onDetectOutShape

  return {
    ...def,
    onInit(this: any) {
      prevInit?.call(this)
      const resolved = resolveLabel()
      ;(this as any).cqInteractLabel = resolved
      interactLabels.set(this, resolved)
      const id = this.id ?? this.name
      if (id != null) interactLabelsById.set(String(id), resolved)

      // Prefer engine detect zones; watcher remains as reconciliation.
      // onInit can run before the event is map-attached — retry shortly.
      const attach = () => {
        try {
          if (typeof this.attachShape === 'function' && this.getCurrentMap?.()) {
            this.attachShape(PROMPT_SHAPE_ID, {
              radius: Math.max(PROMPT_ENTER, 72),
              angle: 360,
              name: PROMPT_SHAPE_ID,
              properties: { cqInteract: true, label: resolveLabel() },
            })
          }
        } catch {
          // Physics may not be ready yet; proximity watcher covers this.
        }
      }
      attach()
      setTimeout(attach, 50)
      setTimeout(attach, 250)
    },
    async onAction(this: any, player: RpgPlayer, input: any) {
      if (!prevAction || !player) return
      if (interactionBusy.has(player)) return
      if (Date.now() < (interactionBlockedUntil.get(player) ?? 0)) return

      interactionBusy.add(player)
      clearAllInteractPrompts(player)
      try {
        await prevAction.call(this, player, input)
      } finally {
        interactionBusy.delete(player)
        interactionBlockedUntil.set(
          player,
          Date.now() + INTERACTION_REOPEN_COOLDOWN
        )
        refreshProximityPrompt(player)
      }
    },
    onDetectInShape(this: any, player: RpgPlayer, shape: any) {
      prevDetectIn?.call(this, player, shape)
      const shapeName = shape?.name ?? shape?.properties?.name
      const isOurs =
        shapeName === PROMPT_SHAPE_ID || shape?.properties?.cqInteract === true
      if (!isOurs || !player) return
      const resolved = (this as any).cqInteractLabel ?? resolveLabel()
      const id = eventKey(this, resolved)
      const me = readCenter(player)
      const pos = readCenter(this)
      const dist =
        me && pos ? Math.hypot(pos.x - me.x, pos.y - me.y) : PROMPT_ENTER
      setInteractPrompt(player, id, resolved, dist)
    },
    onDetectOutShape(this: any, player: RpgPlayer, shape: any) {
      prevDetectOut?.call(this, player, shape)
      const shapeName = shape?.name ?? shape?.properties?.name
      const isOurs =
        shapeName === PROMPT_SHAPE_ID || shape?.properties?.cqInteract === true
      if (!isOurs || !player) return
      const resolved = (this as any).cqInteractLabel ?? resolveLabel()
      clearInteractPrompt(player, eventKey(this, resolved))
      // Re-scan in case another interactable is still in range.
      refreshProximityPrompt(player)
    },
  }
}
