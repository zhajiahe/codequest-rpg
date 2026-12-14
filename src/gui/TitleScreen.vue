<script setup>
import { inject, nextTick, onMounted, ref } from 'vue'
import BackupPanel from './BackupPanel.vue'
import { getActivePackId } from '../modules/codequest-core/pack'
import { playCue } from './audio'

const props = defineProps({
  topic: { type: String, default: '' },
  hasSave: { type: Boolean, default: false },
  saveLabel: { type: String, default: '' },
  saveMessage: { type: String, default: '' },
  kicker: { type: String, default: '' },
  heading: { type: String, default: '' },
  description: { type: String, default: '' },
  primaryLabel: { type: String, default: '' },
  secondaryLabel: { type: String, default: '' },
  prototypeNote: { type: String, default: '' },
})

const rpgGuiInteraction = inject('rpgGuiInteraction')
const firstControl = ref(null)
const backupControl = ref(null)
const backupOpen = ref(false)
const supportsBackup = getActivePackId() === 'jp-sakura-village'

function closeBackup() {
  backupOpen.value = false
  nextTick(() => backupControl.value?.focus())
}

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
      :aria-describedby="backupOpen ? undefined : 'cq-title-description'"
    >
      <img class="cq-emblem" src="/codequest-art/codequest-emblem.png" alt="" width="64" height="64" />
      <p class="cq-kicker">{{ kicker || 'An adaptive learning adventure' }}</p>
      <h1 id="cq-title-heading" v-if="heading">{{ heading }}</h1>
      <h1 id="cq-title-heading" v-else>Code<span>Quest</span></h1>
      <BackupPanel v-if="backupOpen" @close="closeBackup" />
      <template v-else>
        <p id="cq-title-description">
          {{ description || `Learn ${topic}. Help the village. Defeat the bug.` }}
        </p>
        <p v-if="prototypeNote" class="cq-prototype-note">{{ prototypeNote }}</p>
        <p v-if="saveMessage" class="cq-save-message" role="status">{{ saveMessage }}</p>
        <div class="cq-actions">
          <button ref="firstControl" type="button" class="cq-primary" @click="choose('new')">
            {{ primaryLabel || 'New Quest' }}
          </button>
          <button type="button" data-action="continue" :disabled="!hasSave" @click="choose('continue')">
            {{ secondaryLabel || 'Continue' }}<span v-if="saveLabel" class="cq-button-detail">{{ saveLabel }}</span>
          </button>
        </div>
        <button
          v-if="supportsBackup"
          ref="backupControl"
          type="button"
          data-action="open-backup"
          @click="backupOpen = true"
        >本地备份 · 导出 / 恢复</button>
      </template>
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
  max-height: 92vh;
  overflow-y: auto;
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
.cq-prototype-note {
  margin: 0.4rem 0 0;
  padding: 0.5rem 0.7rem;
  border-radius: var(--cq-radius);
  background: rgba(242, 167, 184, 0.12);
  border: 1px solid rgba(242, 167, 184, 0.4);
  color: #ffd1dc;
  font-size: 0.78rem;
  line-height: 1.45;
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
[data-action="open-backup"] {
  margin-top: 0.7rem;
  color: var(--cq-blue);
  background: transparent;
  border: none;
  text-decoration: underline;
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
