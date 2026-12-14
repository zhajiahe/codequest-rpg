<script setup>
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'
import { playJapanese } from './japanese-speech'

const props = defineProps({
  activityInstanceId: { type: String, required: true },
  audioText: { type: String, required: true },
  audioStatus: { type: String, required: true },
  supportText: String,
  initialDraft: { type: String, default: '' },
  closeLabel: String,
})
defineEmits(['close'])
const interact = inject('rpgGuiInteraction')
const playButton = ref(null)
const field = ref(null)
const composing = ref(false)
const draft = ref(props.initialDraft)
const sending = ref(false)
const playing = ref(false)
const switchingToText = ref(false)
let stopSpeech

// Each attempt has a keyed component; status updates keep the current draft.
onMounted(() => {
  // Start loading the browser's voice inventory before the first gesture.
  // Re-check it on every play; late voices can still be used for practice.
  try { window.speechSynthesis?.getVoices() } catch { /* optional capability */ }
  const touch = window.matchMedia?.('(pointer: coarse)').matches
  if (field.value) field.value.value = draft.value
  const target = props.audioStatus === 'pending' || (touch && !props.initialDraft) ? playButton : field
  target.value?.focus()
})
onBeforeUnmount(() => stopSpeech?.())

function report(result) {
  playing.value = false
  // Reading is sticky: listening again after disclosure is practice only.
  if (props.audioStatus === 'fallback') return
  if (result === 'fallback') switchingToText.value = true
  if (result !== props.audioStatus) {
    interact('cq-quest-scene', 'audio-result', { activityInstanceId: props.activityInstanceId, result })
  }
}

function play() {
  if (playing.value || sending.value || (switchingToText.value && props.audioStatus !== 'fallback')) return
  playing.value = true
  stopSpeech = playJapanese(props.audioText, report)
}

function readInstead() {
  stopSpeech?.()
  report('fallback')
}

const canSubmit = computed(() =>
  !sending.value && !composing.value && /[\p{L}\p{N}]/u.test(draft.value) && draft.value.length <= 128 && !playing.value &&
  (props.audioStatus === 'fallback' || (props.audioStatus === 'played' && !switchingToText.value))
)

function updateDraft(event) {
  if (event.isComposing) composing.value = true
  if (!composing.value) draft.value = event.target.value
}

function endComposition(event) {
  composing.value = false
  // The DOM also reflects cancellation; event.data can be empty or stale.
  draft.value = event.target.value
}

function submit(event) {
  if (!canSubmit.value || event.isComposing) return
  sending.value = true
  interact('cq-quest-scene', 'submit-input', {
    activityInstanceId: props.activityInstanceId,
    value: field.value.value,
  })
}
</script>

<template>
  <!-- Keep RPGJS's document keyboard listeners out of the editor. Native IME
       defaults still run; there is no form or Enter-to-submit handler. -->
  <div class="order" @keydown.stop @keyup.stop @keypress.stop>
    <div class="actions">
      <button ref="playButton" type="button" data-testid="jp-play" :disabled="playing || sending" @click="play">
        {{ playing ? '正在播放…' : '播放日语委托' }}
      </button>
      <button v-if="audioStatus !== 'fallback'" type="button" data-testid="jp-transcript"
              :disabled="switchingToText || sending" @click="readInstead">改看原文</button>
    </div>
    <div role="status" data-testid="jp-audio-status" :data-status="audioStatus">
      <template v-if="audioStatus === 'fallback'">
        <p lang="ja" data-testid="jp-text">{{ audioText }}</p>
        已切换为阅读，本次不计听力。
      </template>
      <template v-else-if="playing">请听委托，也可以改看原文。</template>
      <template v-else-if="audioStatus === 'played'">没听清？可以重听，或改看原文。</template>
      <template v-else>先听委托。没有本机日语语音时可改看原文，不计听力。</template>
    </div>
    <p v-if="supportText">{{ supportText }}</p>
    <label for="jp-order">用日语向店主转达</label>
    <input id="jp-order" ref="field" lang="ja" data-testid="jp-input" type="text"
           maxlength="128" autocomplete="off" autocapitalize="off" :spellcheck="false" :readonly="sending"
           aria-describedby="jp-ime-help" @compositionstart="composing = true"
           @compositionend="endComposition" @input="updateDraft">
    <small id="jp-ime-help">用输入法确认或取消候选词。回车不会提交，请单独点「交给店主」。</small>
    <div class="actions">
      <button type="button" class="submit" data-testid="jp-submit" data-action="submit-input"
              :disabled="!canSubmit" @click="submit">交给店主</button>
      <button type="button" data-action="close" @click="$emit('close')">{{ closeLabel }}</button>
    </div>
  </div>
</template>

<style scoped>
.order { display: grid; gap: 10px; color: #dce0f0; line-height: 1.5; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; }
p { margin: 0; color: #f6e7c1; }
p[lang="ja"] { font-size: 1.2rem; }
button, input {
  border: 2px solid #606999;
  background: #262a44;
  color: white;
  border-radius: 8px;
  font-size: 16px;
  padding: 8px;
  min-height: 46px;
  box-sizing: border-box;
}
button { flex: 1 1 120px; cursor: pointer; }
input { min-width: 0; width: 100%; background: #141728; scroll-margin-block: 5rem; }
.submit { background: #f2a7b8; color: #18141d; border-color: #f2a7b8; font-weight: bold; }
button:disabled { opacity: .55; cursor: not-allowed; }
:focus-visible { outline: 3px solid #f2c94c; outline-offset: 2px; }
</style>
