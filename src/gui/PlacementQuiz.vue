<script setup>
import { inject, reactive, computed, nextTick, onMounted, ref } from 'vue'
import { playCue } from './audio'

const props = defineProps({
  topic: { type: String, default: '' },
  goals: { type: Array, default: () => [] },
  questions: { type: Array, default: () => [] },
  intro: { type: String, default: '' },
})

const rpgGuiClose = inject('rpgGuiClose')
const rpgGuiInteraction = inject('rpgGuiInteraction')

const answers = reactive({})
const firstControl = ref(null)

const allAnswered = computed(() =>
  props.questions.length > 0 && props.questions.every((q) => answers[q.id])
)

function pick(questionId, choiceId) {
  playCue('confirm')
  answers[questionId] = choiceId
}

function submit() {
  if (!allAnswered.value) return
  rpgGuiInteraction('cq-placement', 'submit', { answers: { ...answers } })
  rpgGuiClose('cq-placement')
}
onMounted(() => nextTick(() => firstControl.value?.[0]?.focus?.()))
</script>

<template>
  <div class="cq-overlay">
    <div class="cq-panel" role="dialog" aria-modal="true" aria-labelledby="cq-placement-title">
      <h1 id="cq-placement-title">CodeQuest: {{ topic }}</h1>
      <p class="cq-story">
        {{ intro || `Learn ${topic} from the villagers, then face the bug in the cave. Move with the arrow keys; talk with Space or Enter.` }}
      </p>
      <p class="cq-sub">Answer honestly — this sets your quest difficulty. Same answers, same quest, every time.</p>
      <ul class="cq-goals">
        <li v-for="(goal, i) in goals" :key="i">{{ goal }}</li>
      </ul>
      <div v-for="(q, qi) in questions" :key="q.id" class="cq-question">
        <p class="cq-prompt">{{ qi + 1 }}. {{ q.prompt }}</p>
        <button
          ref="firstControl"
          v-for="c in q.choices"
          :key="c.id"
          class="cq-choice"
          :class="{ selected: answers[q.id] === c.id }"
          @click="pick(q.id, c.id)"
        >
          {{ c.text }}
        </button>
      </div>
      <button class="cq-submit" :disabled="!allAnswered" @click="submit">
        {{ allAnswered ? 'Begin the quest!' : 'Answer all questions to continue' }}
      </button>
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
  width: min(640px, 92vw);
  max-height: 88vh;
  overflow-y: auto;
  background: #1a1c2e;
  border: 4px solid #f2c94c;
  border-radius: 8px;
  padding: 24px;
  color: #eaeaea;
  font-family: 'Fredoka', sans-serif;
}
h1 {
  margin: 0 0 4px;
  color: #f2c94c;
  font-size: 22px;
}
.cq-story {
  margin: 0 0 8px;
  font-size: 14px;
  color: #eaeaea;
  line-height: 1.5;
}
.cq-sub {
  margin: 0 0 12px;
  font-size: 13px;
  color: #9aa0b5;
}
.cq-goals {
  margin: 0 0 16px;
  padding-left: 20px;
  font-size: 13px;
  color: #7ec8e3;
}
.cq-question {
  margin-bottom: 16px;
}
.cq-prompt {
  margin: 0 0 6px;
  font-weight: 600;
}
.cq-choice {
  display: block;
  width: 100%;
  text-align: left;
  margin-bottom: 4px;
  padding: 8px 12px;
  background: #252840;
  color: #eaeaea;
  border: 2px solid #3a3f63;
  border-radius: 6px;
  cursor: pointer;
  font-family: inherit;
  font-size: 14px;
}
.cq-choice:hover {
  border-color: #7ec8e3;
}
.cq-choice.selected {
  border-color: #f2c94c;
  background: #33365a;
}
.cq-submit {
  width: 100%;
  padding: 12px;
  margin-top: 8px;
  background: #f2c94c;
  color: #1a1c2e;
  font-weight: 700;
  font-size: 16px;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-family: inherit;
}
.cq-submit:disabled {
  background: #3a3f63;
  color: #9aa0b5;
  cursor: not-allowed;
}
</style>
