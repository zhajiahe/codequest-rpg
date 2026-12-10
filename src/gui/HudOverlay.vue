<script setup>
import { onBeforeUnmount, ref } from 'vue'
import { isMuted, playCue, setMuted } from './audio'

defineProps({
  title: { type: String, default: 'Objectives' },
  topic: { type: String, default: '' },
  objectives: { type: Array, default: () => [] },
  statusBadges: { type: Array, default: () => [] },
  prompt: {
    type: Object,
    default: () => ({ visible: false, label: '', actionKey: 'Space' }),
  },
  telemetry: {
    type: Object,
    default: () => ({ packId: '', mapId: '', x: -1, y: -1, tier: '' }),
  },
})

const muted = ref(isMuted())
const heldKeys = new Set()

function toggleMute() {
  muted.value = !muted.value
  setMuted(muted.value)
  if (!muted.value) playCue('confirm')
}

const KEY_CODES = {
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
  ' ': 32,
}

function dispatchSyntheticKey(type, key, code) {
  const keyCode = KEY_CODES[key] ?? 0
  const ev = new KeyboardEvent(type, {
    key,
    code,
    keyCode,
    which: keyCode,
    bubbles: true,
    cancelable: true,
  })
  document.dispatchEvent(ev)
}

function pressDir(key) {
  if (heldKeys.has(key)) return
  heldKeys.add(key)
  dispatchSyntheticKey('keydown', key, key)
}

function releaseDir(key) {
  if (!heldKeys.has(key)) return
  heldKeys.delete(key)
  dispatchSyntheticKey('keyup', key, key)
}

function tapAction() {
  dispatchSyntheticKey('keydown', ' ', 'Space')
  setTimeout(() => dispatchSyntheticKey('keyup', ' ', 'Space'), 160)
}

onBeforeUnmount(() => {
  for (const key of [...heldKeys]) {
    releaseDir(key)
  }
})
</script>

<template>
  <div
    class="cq-hud"
    aria-live="polite"
    :data-pack="telemetry?.packId || ''"
    :data-map="telemetry?.mapId || ''"
    :data-x="telemetry?.x ?? -1"
    :data-y="telemetry?.y ?? -1"
    :data-tier="telemetry?.tier || ''"
  >
    <button
      type="button"
      class="cq-audio"
      :aria-pressed="muted"
      :aria-label="muted ? 'Unmute sound effects' : 'Mute sound effects'"
      @click="toggleMute"
    >
      {{ muted ? 'Sound off' : 'Sound on' }}
    </button>
    <aside class="cq-objectives" v-if="objectives.length">
      <header class="cq-objectives-head">
        <h2>{{ title }}</h2>
        <p v-if="topic" class="cq-objectives-topic">{{ topic }}</p>
      </header>
      <div v-if="statusBadges?.length" class="cq-status-badges">
        <span
          v-for="badge in statusBadges"
          :key="badge.id"
          class="cq-status-badge"
          :data-badge-id="badge.id"
        >
          {{ badge.label }}: {{ badge.value }}
        </span>
      </div>
      <ul class="cq-objectives-list">
        <li
          v-for="obj in objectives"
          :key="obj.id"
          class="cq-objective"
          :class="{ done: obj.done }"
        >
          <span class="cq-bullet" aria-hidden="true">{{ obj.done ? '✓' : '•' }}</span>
          <span class="cq-objective-text">{{ obj.text }}</span>
        </li>
      </ul>
    </aside>

    <button
      v-if="prompt?.visible"
      type="button"
      class="cq-prompt-hint"
      @click="tapAction"
    >
      <kbd class="cq-key">{{ prompt.actionKey }}</kbd>
      <span class="cq-prompt-label">{{ prompt.label }}</span>
    </button>

    <!-- Touch / mobile viewport controls (hidden on desktop pointer viewports) -->
    <div class="cq-touch-controls" aria-label="触屏方向与交互按钮">
      <div class="cq-dpad">
        <button
          type="button"
          class="cq-dpad-btn cq-dpad-up"
          aria-label="向上移动"
          @pointerdown.prevent="pressDir('ArrowUp')"
          @pointerup="releaseDir('ArrowUp')"
          @pointercancel="releaseDir('ArrowUp')"
          @pointerleave="releaseDir('ArrowUp')"
        >▲</button>
        <div class="cq-dpad-mid">
          <button
            type="button"
            class="cq-dpad-btn cq-dpad-left"
            aria-label="向左移动"
            @pointerdown.prevent="pressDir('ArrowLeft')"
            @pointerup="releaseDir('ArrowLeft')"
            @pointercancel="releaseDir('ArrowLeft')"
            @pointerleave="releaseDir('ArrowLeft')"
          >◀</button>
          <button
            type="button"
            class="cq-dpad-btn cq-dpad-right"
            aria-label="向右移动"
            @pointerdown.prevent="pressDir('ArrowRight')"
            @pointerup="releaseDir('ArrowRight')"
            @pointercancel="releaseDir('ArrowRight')"
            @pointerleave="releaseDir('ArrowRight')"
          >▶</button>
        </div>
        <button
          type="button"
          class="cq-dpad-btn cq-dpad-down"
          aria-label="向下移动"
          @pointerdown.prevent="pressDir('ArrowDown')"
          @pointerup="releaseDir('ArrowDown')"
          @pointercancel="releaseDir('ArrowDown')"
          @pointerleave="releaseDir('ArrowDown')"
        >▼</button>
      </div>
      <button
        type="button"
        class="cq-touch-action"
        aria-label="对话或调查"
        @click="tapAction"
      >
        对话
      </button>
    </div>
  </div>
</template>

<style scoped>
.cq-hud {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 40;
  font-family: 'Fredoka', sans-serif;
}
.cq-audio {
  position: absolute;
  right: 12px;
  bottom: 12px;
  pointer-events: auto;
  padding: 6px 9px;
  border: 2px solid var(--cq-border);
  border-radius: var(--cq-radius);
  background: rgba(26, 28, 46, 0.9);
  color: var(--cq-text);
  font: 600 11px 'Fredoka', sans-serif;
  cursor: pointer;
}

.cq-objectives {
  position: absolute;
  top: 12px;
  left: 12px;
  width: min(260px, 42vw);
  max-height: min(62vh, 360px);
  overflow-y: auto;
  background: rgba(18, 28, 22, 0.88);
  border: 3px solid #6fbf73;
  border-radius: 8px;
  padding: 10px 12px 12px;
  color: #e8f0e9;
  box-shadow: 0 4px 0 rgba(0, 0, 0, 0.35);
}

.cq-objectives-head h2 {
  margin: 0;
  font-size: 14px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #a6e3a1;
}

.cq-objectives-topic {
  margin: 2px 0 8px;
  font-size: 11px;
  color: #8fa894;
}

.cq-status-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-bottom: 8px;
}

.cq-status-badge {
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(242, 201, 76, 0.16);
  border: 1px solid rgba(242, 201, 76, 0.5);
  color: #f6e7c1;
  font-size: 11px;
  font-weight: 600;
}

.cq-objectives-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.cq-objective {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 12px;
  line-height: 1.35;
  color: #e8f0e9;
}

.cq-bullet {
  flex: 0 0 auto;
  width: 12px;
  text-align: center;
  color: #f2c94c;
  font-weight: 700;
}

.cq-objective.done {
  color: #6d7a70;
}

.cq-objective.done .cq-objective-text {
  text-decoration: line-through;
  text-decoration-thickness: 1.5px;
}

.cq-objective.done .cq-bullet {
  color: #6fbf73;
}

.cq-prompt-hint {
  position: absolute;
  left: 50%;
  bottom: 28px;
  transform: translateX(-50%);
  pointer-events: auto;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  background: rgba(18, 28, 22, 0.92);
  border: 3px solid #f2c94c;
  border-radius: 8px;
  color: #e8f0e9;
  box-shadow: 0 4px 0 rgba(0, 0, 0, 0.35);
  animation: cq-prompt-pop 180ms ease-out;
  font-family: inherit;
}

.cq-key {
  display: inline-block;
  min-width: 4.5em;
  padding: 4px 8px;
  text-align: center;
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  color: #1a1c2e;
  background: #f2c94c;
  border: 2px solid #c9a227;
  border-radius: 5px;
  box-shadow: 0 2px 0 #8a7018;
}

.cq-prompt-label {
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
}

.cq-touch-controls {
  display: none;
}

@media (pointer: coarse), (max-width: 680px) {
  .cq-audio {
    top: 12px;
    bottom: auto;
    right: 12px;
  }
  .cq-objectives {
    width: min(230px, 60vw);
    max-height: 36vh;
    overflow-y: auto;
  }
  .cq-prompt-hint {
    bottom: 132px;
  }
  .cq-touch-controls {
    display: flex;
    position: absolute;
    inset-inline: 14px;
    bottom: 14px;
    justify-content: space-between;
    align-items: flex-end;
    pointer-events: none;
  }
  .cq-dpad {
    pointer-events: auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    touch-action: none;
  }
  .cq-dpad-mid {
    display: flex;
    gap: 36px;
  }
  .cq-dpad-btn {
    width: 44px;
    height: 44px;
    border-radius: 10px;
    border: 2px solid rgba(255, 255, 255, 0.45);
    background: rgba(20, 24, 38, 0.78);
    color: #f3f1f5;
    font-size: 16px;
    font-weight: 700;
    touch-action: none;
    user-select: none;
  }
  .cq-touch-action {
    pointer-events: auto;
    width: 66px;
    height: 66px;
    border-radius: 999px;
    border: 3px solid #f2c94c;
    background: rgba(242, 167, 184, 0.9);
    color: #18141d;
    font-size: 15px;
    font-weight: 700;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
    touch-action: manipulation;
    user-select: none;
  }
}

@keyframes cq-prompt-pop {
  from {
    opacity: 0;
    transform: translate(-50%, 6px);
  }
  to {
    opacity: 1;
    transform: translate(-50%, 0);
  }
}
</style>
