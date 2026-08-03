<script setup>
import { inject, nextTick, onMounted, ref } from 'vue'
import { playCue } from './audio'

defineProps({
  topic: { type: String, default: '' },
  tier: { type: String, default: '' },
  goals: { type: Array, default: () => [] },
  placementCorrect: { type: Number, default: 0 },
  body: { type: String, default: 'Keep exploring, or refresh to replay from your save.' },
  buttonLabel: { type: String, default: 'Continue' },
  nextPackId: { type: String, default: '' },
})

const rpgGuiClose = inject('rpgGuiClose')
const rpgGuiInteraction = inject('rpgGuiInteraction')
const firstControl = ref(null)

onMounted(() => {
  playCue('victory')
  nextTick(() => firstControl.value?.focus())
})

function close() {
  rpgGuiClose('cq-complete')
}

function replay() {
  playCue('confirm')
  rpgGuiInteraction('cq-complete', 'replay', {})
}

function nextTopic() {
  playCue('confirm')
  const url = new URL(window.location.href)
  url.searchParams.set('pack', nextPackId)
  url.searchParams.set('newGame', '1')
  window.location.assign(url.toString())
}
</script>

<template>
  <div class="cq-overlay">
    <div class="cq-panel" role="dialog" aria-modal="true" aria-labelledby="cq-complete-title">
      <h1 id="cq-complete-title">Quest Complete!</h1>
      <p class="cq-sub">
        You finished <strong>{{ topic }}</strong> on
        <strong>{{ tier.toUpperCase() }}</strong> difficulty.
      </p>
      <p class="cq-note">Skills you conquered:</p>
      <ul class="cq-goals">
        <li v-for="(goal, i) in goals" :key="i">{{ goal }}</li>
      </ul>
      <p class="cq-note">
        {{ body }}
      </p>
      <div class="cq-actions">
        <button ref="firstControl" class="cq-submit" @click="close">{{ buttonLabel }}</button>
        <button class="cq-secondary" @click="replay">Replay this topic</button>
        <button v-if="nextPackId" class="cq-secondary" @click="nextTopic">Try another topic</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cq-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(10, 12, 24, 0.85);
  z-index: 100;
}
.cq-panel {
  width: min(520px, 92vw);
  background: #1a1c2e;
  border: 4px solid #a6e3a1;
  border-radius: 8px;
  padding: 28px;
  color: #eaeaea;
  font-family: 'Fredoka', sans-serif;
  text-align: center;
}
h1 {
  margin: 0 0 10px;
  color: #a6e3a1;
  font-size: 26px;
}
.cq-sub {
  font-size: 15px;
  margin: 0 0 14px;
}
.cq-goals {
  text-align: left;
  margin: 0 0 14px;
  padding-left: 24px;
  font-size: 13px;
  color: #7ec8e3;
}
.cq-note {
  font-size: 12px;
  color: #9aa0b5;
  margin: 6px 0;
}
.cq-submit {
  width: 100%;
  padding: 12px;
  margin-top: 10px;
  background: #a6e3a1;
  color: #1a1c2e;
  font-weight: 700;
  font-size: 15px;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-family: inherit;
}
.cq-actions {
  display: grid;
  gap: 8px;
}
.cq-secondary {
  width: 100%;
  padding: 10px;
  border: 2px solid var(--cq-border);
  border-radius: var(--cq-radius);
  background: var(--cq-surface-2);
  color: var(--cq-text);
  cursor: pointer;
  font-family: inherit;
}
</style>
