<script setup>
import { inject, nextTick, onMounted, ref, watch } from 'vue'
import { playCue } from './audio'

const props = defineProps({
  phase: { type: String, default: 'question' }, // question | correct | wrong
  title: { type: String, default: '' },
  prompt: { type: String, default: '' },
  code: { type: String, default: '' },
  choices: { type: Array, default: () => [] },
  hintsEnabled: { type: Boolean, default: false },
  explanation: { type: String, default: '' },
  hint: { type: String, default: '' },
})

const rpgGuiClose = inject('rpgGuiClose')
const rpgGuiInteraction = inject('rpgGuiInteraction')
const firstControl = ref(null)

function answer(choiceId) {
  playCue('confirm')
  rpgGuiInteraction('cq-puzzle', 'answer', { choiceId })
}

function retry() {
  playCue('confirm')
  rpgGuiInteraction('cq-puzzle', 'retry', {})
}

function close() {
  rpgGuiClose('cq-puzzle')
}

function focusFirst() {
  nextTick(() => firstControl.value?.[0]?.focus?.() ?? firstControl.value?.focus?.())
}
onMounted(focusFirst)
watch(() => props.phase, (phase) => {
  playCue(phase === 'correct' ? 'correct' : phase === 'wrong' ? 'wrong' : 'confirm')
  focusFirst()
})
</script>

<template>
  <div class="cq-overlay">
    <div class="cq-panel" role="dialog" aria-modal="true" aria-labelledby="cq-puzzle-title">
      <h1 id="cq-puzzle-title">{{ title }}</h1>

      <template v-if="phase === 'question'">
        <p class="cq-prompt">{{ prompt }}</p>
        <pre v-if="code" class="cq-code">{{ code }}</pre>
        <button ref="firstControl" v-for="c in choices" :key="c.id" class="cq-choice" @click="answer(c.id)">
          {{ c.text }}
        </button>
        <p v-if="hintsEnabled" class="cq-note">A wrong answer will reveal a hint.</p>
      </template>

      <template v-else-if="phase === 'correct'">
        <p class="cq-result correct">Correct!</p>
        <p class="cq-explanation">{{ explanation }}</p>
        <button ref="firstControl" class="cq-submit" @click="close">Continue</button>
      </template>

      <template v-else>
        <p class="cq-result wrong">Not quite...</p>
        <p v-if="hint" class="cq-explanation">Hint: {{ hint }}</p>
        <p class="cq-note">Try again here when you are ready.</p>
        <button ref="firstControl" class="cq-submit" @click="retry">Retry puzzle</button>
      </template>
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
  background: rgba(10, 12, 24, 0.75);
  z-index: 100;
}
.cq-panel {
  width: min(560px, 92vw);
  max-height: 85vh;
  overflow-y: auto;
  background: #1a1c2e;
  border: 4px solid #7ec8e3;
  border-radius: 8px;
  padding: 24px;
  color: #eaeaea;
  font-family: 'Fredoka', sans-serif;
}
h1 {
  margin: 0 0 12px;
  color: #7ec8e3;
  font-size: 20px;
}
.cq-prompt {
  font-weight: 600;
  margin: 0 0 10px;
}
.cq-code {
  background: #0d0f1d;
  border: 1px solid #3a3f63;
  border-radius: 6px;
  padding: 12px;
  font-family: Consolas, monospace;
  font-size: 13px;
  color: #a6e3a1;
  white-space: pre;
  overflow-x: auto;
}
.cq-choice {
  display: block;
  width: 100%;
  text-align: left;
  margin-bottom: 6px;
  padding: 10px 12px;
  background: #252840;
  color: #eaeaea;
  border: 2px solid #3a3f63;
  border-radius: 6px;
  cursor: pointer;
  font-family: inherit;
  font-size: 14px;
}
.cq-choice:hover {
  border-color: #f2c94c;
  background: #33365a;
}
.cq-note {
  font-size: 12px;
  color: #9aa0b5;
  margin-top: 10px;
}
.cq-result {
  font-size: 22px;
  font-weight: 700;
  margin: 0 0 10px;
}
.cq-result.correct {
  color: #a6e3a1;
}
.cq-result.wrong {
  color: #f38ba8;
}
.cq-explanation {
  background: #252840;
  border-radius: 6px;
  padding: 12px;
  font-size: 14px;
  line-height: 1.5;
}
.cq-submit {
  width: 100%;
  padding: 12px;
  margin-top: 12px;
  background: #7ec8e3;
  color: #1a1c2e;
  font-weight: 700;
  font-size: 15px;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-family: inherit;
}
</style>
