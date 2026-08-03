<script setup>
import { inject, computed, nextTick, onMounted, ref, watch } from 'vue'
import { playCue } from './audio'

const props = defineProps({
  phase: { type: String, default: 'ongoing' }, // ongoing | won | lost
  bossName: { type: String, default: 'Bug' },
  persona: { type: String, default: '' },
  bossHp: { type: Number, default: 0 },
  bossMaxHp: { type: Number, default: 1 },
  playerHp: { type: Number, default: 0 },
  playerMaxHp: { type: Number, default: 1 },
  moves: { type: Array, default: () => [] },
  lastMove: { type: Object, default: null },
})

const rpgGuiClose = inject('rpgGuiClose')
const rpgGuiInteraction = inject('rpgGuiInteraction')
const firstControl = ref(null)

const bossPct = computed(() => Math.round((props.bossHp / props.bossMaxHp) * 100))
const playerPct = computed(() => Math.round((props.playerHp / props.playerMaxHp) * 100))

function useMove(moveId) {
  playCue('confirm')
  rpgGuiInteraction('cq-boss', 'move', { moveId })
}

function finish() {
  rpgGuiInteraction('cq-boss', 'finish', { result: props.phase })
  rpgGuiClose('cq-boss')
}

function focusFirst() {
  nextTick(() => firstControl.value?.[0]?.focus?.() ?? firstControl.value?.focus?.())
}
onMounted(focusFirst)
watch(() => props.phase, (phase) => {
  playCue(phase === 'won' ? 'victory' : phase === 'lost' ? 'wrong' : 'confirm')
  focusFirst()
})
</script>

<template>
  <div class="cq-overlay">
    <div class="cq-panel" role="dialog" aria-modal="true" aria-labelledby="cq-boss-title">
      <h1 id="cq-boss-title">BUG BATTLE</h1>
      <p class="cq-persona">{{ persona }}</p>

      <div class="cq-hp-row">
        <div class="cq-hp">
          <span class="cq-hp-label">{{ bossName }}</span>
          <div class="cq-bar"><div class="cq-fill boss" :style="{ width: bossPct + '%' }" /></div>
          <span class="cq-hp-num">{{ bossHp }} / {{ bossMaxHp }}</span>
        </div>
        <div class="cq-hp">
          <span class="cq-hp-label">You</span>
          <div class="cq-bar"><div class="cq-fill player" :style="{ width: playerPct + '%' }" /></div>
          <span class="cq-hp-num">{{ playerHp }} / {{ playerMaxHp }}</span>
        </div>
      </div>

      <p v-if="lastMove" class="cq-last" :class="lastMove.isCorrect ? 'good' : 'bad'">
        {{ lastMove.label }} — {{ lastMove.isCorrect ? 'effective!' : 'that made things worse...' }}
      </p>

      <template v-if="phase === 'ongoing'">
        <p class="cq-note">Choose a debugging move:</p>
        <button ref="firstControl" v-for="m in moves" :key="m.id" class="cq-choice" @click="useMove(m.id)">
          <strong>{{ m.label }}</strong>
          <span class="cq-desc">{{ m.description }}</span>
        </button>
      </template>

      <template v-else-if="phase === 'won'">
        <p class="cq-result correct">{{ bossName }} defeated!</p>
        <button ref="firstControl" class="cq-submit" @click="finish">Continue</button>
      </template>

      <template v-else>
        <p class="cq-result wrong">You were overwhelmed by panics...</p>
        <p class="cq-note">Review the lessons with the villagers, then return to the cave.</p>
        <button ref="firstControl" class="cq-submit" @click="finish">Retreat</button>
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
  background: rgba(20, 4, 8, 0.85);
  z-index: 100;
}
.cq-panel {
  width: min(560px, 92vw);
  max-height: 85vh;
  overflow-y: auto;
  background: #1a1c2e;
  border: 4px solid #f38ba8;
  border-radius: 8px;
  padding: 24px;
  color: #eaeaea;
  font-family: 'Fredoka', sans-serif;
}
h1 {
  margin: 0 0 4px;
  color: #f38ba8;
  font-size: 22px;
  letter-spacing: 2px;
}
.cq-persona {
  font-size: 13px;
  color: #9aa0b5;
  margin: 0 0 14px;
}
.cq-hp-row {
  display: flex;
  gap: 16px;
  margin-bottom: 12px;
}
.cq-hp {
  flex: 1;
}
.cq-hp-label {
  font-size: 12px;
  font-weight: 700;
}
.cq-bar {
  height: 12px;
  background: #0d0f1d;
  border: 1px solid #3a3f63;
  border-radius: 6px;
  overflow: hidden;
  margin: 3px 0;
}
.cq-fill {
  height: 100%;
  transition: width 0.3s;
}
.cq-fill.boss {
  background: #f38ba8;
}
.cq-fill.player {
  background: #a6e3a1;
}
.cq-hp-num {
  font-size: 11px;
  color: #9aa0b5;
}
.cq-last {
  font-size: 13px;
  padding: 8px 12px;
  border-radius: 6px;
  margin: 0 0 10px;
}
.cq-last.good {
  background: rgba(166, 227, 161, 0.15);
  color: #a6e3a1;
}
.cq-last.bad {
  background: rgba(243, 139, 168, 0.15);
  color: #f38ba8;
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
  border-color: #f38ba8;
  background: #33365a;
}
.cq-desc {
  display: block;
  font-size: 12px;
  color: #9aa0b5;
}
.cq-note {
  font-size: 12px;
  color: #9aa0b5;
  margin: 6px 0;
}
.cq-result {
  font-size: 22px;
  font-weight: 700;
  margin: 10px 0;
}
.cq-result.correct {
  color: #a6e3a1;
}
.cq-result.wrong {
  color: #f38ba8;
}
.cq-submit {
  width: 100%;
  padding: 12px;
  margin-top: 8px;
  background: #f38ba8;
  color: #1a1c2e;
  font-weight: 700;
  font-size: 15px;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-family: inherit;
}
</style>
