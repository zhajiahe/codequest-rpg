<script setup>
import { ref } from 'vue'
import { isMuted, playCue, setMuted } from './audio'

defineProps({
  title: { type: String, default: 'Objectives' },
  topic: { type: String, default: '' },
  objectives: { type: Array, default: () => [] },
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
function toggleMute() {
  muted.value = !muted.value
  setMuted(muted.value)
  if (!muted.value) playCue('confirm')
}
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

    <div v-if="prompt?.visible" class="cq-prompt-hint">
      <kbd class="cq-key">{{ prompt.actionKey }}</kbd>
      <span class="cq-prompt-label">{{ prompt.label }}</span>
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
  max-height: min(46vh, 320px);
  overflow: hidden;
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
