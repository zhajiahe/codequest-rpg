<script setup>
import { inject, nextTick, onMounted, ref } from 'vue'
import { playCue } from './audio'

defineProps({
  title: { type: String, default: 'Boss Map' },
  body: { type: String, default: 'Turn back, or press on into the dark.' },
  leaveLabel: { type: String, default: 'Leave' },
  stayLabel: { type: String, default: 'Stay' },
})

const rpgGuiClose = inject('rpgGuiClose')
const rpgGuiInteraction = inject('rpgGuiInteraction')
const firstControl = ref(null)

function leave() {
  playCue('confirm')
  rpgGuiInteraction('cq-cave-arrival', 'leave', {})
  rpgGuiClose('cq-cave-arrival')
}

function stay() {
  playCue('confirm')
  rpgGuiInteraction('cq-cave-arrival', 'stay', {})
  rpgGuiClose('cq-cave-arrival')
}
onMounted(() => nextTick(() => firstControl.value?.focus()))
</script>

<template>
  <div class="cq-overlay">
    <div class="cq-panel" role="dialog" aria-modal="true" aria-labelledby="cq-cave-title">
      <h1 id="cq-cave-title">{{ title }}</h1>
      <p class="cq-story">{{ body }}</p>
      <div class="cq-actions">
        <button ref="firstControl" type="button" class="cq-choice cq-leave" @click="leave">{{ leaveLabel }}</button>
        <button type="button" class="cq-choice cq-stay" @click="stay">{{ stayLabel }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cq-overlay {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(8, 12, 18, 0.55);
  z-index: 40;
  pointer-events: auto;
}
.cq-panel {
  width: min(440px, 92vw);
  padding: 1.5rem 1.75rem;
  border: 3px solid #c9a227;
  border-radius: 10px;
  background: linear-gradient(160deg, #1a2433 0%, #0f1620 100%);
  color: #e8eef6;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.45);
}
h1 {
  margin: 0 0 0.75rem;
  font-size: 1.5rem;
  color: #ffd54a;
  font-family: Georgia, 'Times New Roman', serif;
}
.cq-story {
  margin: 0 0 1.25rem;
  line-height: 1.45;
  color: #c5d0dc;
}
.cq-actions {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}
.cq-choice {
  appearance: none;
  border: 2px solid #3d4f66;
  border-radius: 8px;
  background: #162033;
  color: #e8eef6;
  padding: 0.7rem 1rem;
  font-size: 1rem;
  cursor: pointer;
  text-align: left;
}
.cq-choice:hover {
  border-color: #c9a227;
  background: #1c2a40;
}
.cq-leave {
  border-color: #c9a227;
  font-weight: 600;
}
</style>
