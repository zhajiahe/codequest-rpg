<script setup>
import { inject, nextTick, onMounted, ref } from 'vue'
import { playCue } from './audio'

const props = defineProps({
  topic: { type: String, default: '' },
  hasSave: { type: Boolean, default: false },
  saveLabel: { type: String, default: '' },
  saveMessage: { type: String, default: '' },
})

const rpgGuiInteraction = inject('rpgGuiInteraction')
const firstControl = ref(null)

onMounted(() => nextTick(() => firstControl.value?.focus()))

function choose(action) {
  playCue('confirm')
  rpgGuiInteraction('cq-title', action, {})
}
</script>

<template>
  <div class="cq-overlay cq-title-overlay">
    <main
      class="cq-panel cq-title"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cq-title-heading"
      aria-describedby="cq-title-description"
    >
      <img class="cq-emblem" src="/codequest-art/codequest-emblem.png" alt="" width="64" height="64" />
      <p class="cq-kicker">An adaptive learning adventure</p>
      <h1 id="cq-title-heading">Code<span>Quest</span></h1>
      <p id="cq-title-description">Learn {{ topic }}. Help the village. Defeat the bug.</p>
      <p v-if="saveMessage" class="cq-save-message" role="status">{{ saveMessage }}</p>
      <div class="cq-actions">
        <button ref="firstControl" type="button" class="cq-primary" @click="choose('new')">
          New Quest
        </button>
        <button type="button" :disabled="!hasSave" @click="choose('continue')">
          Continue<span v-if="saveLabel" class="cq-button-detail">{{ saveLabel }}</span>
        </button>
      </div>
    </main>
  </div>
</template>

<style scoped>
.cq-title-overlay {
  background:
    radial-gradient(circle at 50% 30%, rgba(126, 200, 227, 0.2), transparent 35%),
    rgba(8, 10, 22, 0.94);
}
.cq-title {
  width: min(560px, 90vw);
  text-align: center;
  border-color: var(--cq-gold);
  box-shadow: 0 0 0 2px #58471b, 0 20px 70px #000;
}
.cq-kicker {
  margin: 0;
  color: var(--cq-muted);
  font-size: 0.78rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}
.cq-emblem {
  width: 64px;
  height: 64px;
  image-rendering: pixelated;
}
h1 {
  margin: 0.2rem 0 0.4rem;
  color: var(--cq-text);
  font-size: clamp(2.5rem, 10vw, 4.5rem);
  line-height: 1;
  letter-spacing: -0.05em;
}
h1 span {
  color: var(--cq-gold);
}
#cq-title-description {
  color: var(--cq-blue);
}
.cq-actions {
  display: grid;
  gap: 0.65rem;
  margin-top: 1.4rem;
}
button {
  padding: 0.85rem 1rem;
  border: 2px solid var(--cq-border);
  border-radius: var(--cq-radius);
  background: var(--cq-surface-2);
  color: var(--cq-text);
  font: 600 1rem inherit;
  cursor: pointer;
}
button.cq-primary {
  border-color: var(--cq-gold);
  background: var(--cq-gold);
  color: var(--cq-bg);
}
button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}
.cq-button-detail {
  display: block;
  margin-top: 0.15rem;
  color: inherit;
  font-size: 0.72rem;
  font-weight: 400;
  opacity: 0.75;
}
.cq-save-message {
  padding: 0.55rem;
  border-radius: var(--cq-radius);
  background: rgba(243, 139, 168, 0.12);
  color: var(--cq-danger);
  font-size: 0.82rem;
}
</style>
