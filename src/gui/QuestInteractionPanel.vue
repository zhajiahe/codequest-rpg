<script setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import LanguageOrder from './LanguageOrder.vue'
import { playCue } from './audio'

const props = defineProps({
  mode: { type: String, default: 'dialogue' }, // dialogue | shop | choice | input | complete
  sideChoices: { type: Array, default: () => [] },
  canStartLanguage: Boolean,
  audioText: String,
  audioStatus: { type: String, default: 'pending' },
  supportText: String,
  retryDraft: String,
  sceneKey: { type: String, default: '' },
  questId: { type: String, default: '' },
  activityId: { type: String, default: '' },
  activityInstanceId: { type: String, default: '' },
  title: { type: String, default: '' },
  lines: { type: Array, default: () => [] },
  actionType: { type: String, default: 'close' }, // close | accept-errand | start-review
  feedbackLine: { type: Object, default: null },
  feedbackStatus: { type: String, default: '' },
  choices: { type: Array, default: () => [] },
  walletYen: { type: Number, default: 0 },
  currencyUnit: { type: String, default: '円' },
  walletLabel: { type: String, default: '所持金' },
  bagLabel: { type: String, default: '持ち物' },
  bagSummary: { type: String, default: '' },
  shopItems: { type: Array, default: () => [] },
  quantityOptions: { type: Array, default: () => [] },
  canBuy: { type: Boolean, default: false },
  canRefund: { type: Boolean, default: false },
  helpLabels: {
    type: Object,
    default: () => ({
      kana: '假名',
      vocab: '词义',
      grammar: '语法',
      translation: '中文',
    }),
  },
  actionLabels: {
    type: Object,
    default: () => ({
      close: '关闭',
      acceptErrand: '接受委托',
      buyConfirm: '确认购买',
      refund: '全额退换',
      retryChoice: '重新回答',
      startReview: '进行情境复习',
      totalLabel: '合计',
      selectItemLabel: '选择商品',
      selectQuantityLabel: '选择数量',
    }),
  },
  openedHelp: { type: Array, default: () => [] },
  completeSummary: { type: Object, default: null },
})

const rpgGuiInteraction = inject('rpgGuiInteraction')

const activeHelp = ref({
  kana: false,
  vocab: false,
  grammar: false,
  translation: false,
})

const selectedItemId = ref('')
const selectedQty = ref(1)
const primaryAction = ref(null)
const panelRef = ref(null)
const completionActionsLocked = ref(false)
let completionUnlockTimer

function separateOrderConfirmation() {
  clearTimeout(completionUnlockTimer)
  completionActionsLocked.value = props.sceneKey === 'quest.language.complete'
  if (!completionActionsLocked.value) return
  // A rapid second tap on Submit can land on a newly rendered exit button.
  completionUnlockTimer = setTimeout(() => {
    completionActionsLocked.value = false
    nextTick(() => primaryAction.value?.focus?.({ preventScroll: true }))
  }, 400)
}

onBeforeUnmount(() => clearTimeout(completionUnlockTimer))

function resetLocalState() {
  // Progressive help always defaults to OFF (Japanese-first, P5)
  activeHelp.value = {
    kana: false,
    vocab: false,
    grammar: false,
    translation: false,
  }
  if (props.shopItems?.length) {
    selectedItemId.value = props.shopItems[0].id
  }
  if (props.quantityOptions?.length) {
    selectedQty.value = props.quantityOptions[0].value
  }
}

onMounted(() => {
  resetLocalState()
  separateOrderConfirmation()
  nextTick(() => {
    if (panelRef.value) panelRef.value.scrollTop = 0
    if (!completionActionsLocked.value) primaryAction.value?.focus?.({ preventScroll: true })
  })
})

watch(
  () => [props.sceneKey, props.mode],
  () => {
    resetLocalState()
    separateOrderConfirmation()
    nextTick(() => {
      if (panelRef.value) panelRef.value.scrollTop = 0
      if (!completionActionsLocked.value) primaryAction.value?.focus?.({ preventScroll: true })
    })
  }
)

const selectedItem = computed(() =>
  (props.shopItems || []).find((i) => i.id === selectedItemId.value) ?? null
)

const totalCost = computed(() => {
  if (!selectedItem.value) return 0
  return Number(selectedItem.value.unitPriceYen || 0) * Number(selectedQty.value || 1)
})

const canAfford = computed(() => totalCost.value <= Number(props.walletYen || 0))

function toggleHelp(level) {
  const nextVal = !activeHelp.value[level]
  activeHelp.value = { ...activeHelp.value, [level]: nextVal }
  playCue('confirm')
  if (nextVal) {
    rpgGuiInteraction('cq-quest-scene', 'help', {
      sceneKey: props.sceneKey,
      activityInstanceId: props.activityInstanceId,
      level,
    })
  }
}

function openedHelpList() {
  return Object.entries(activeHelp.value)
    .filter(([, enabled]) => Boolean(enabled))
    .map(([level]) => level)
}

function acceptErrand() {
  playCue('correct')
  rpgGuiInteraction('cq-quest-scene', 'accept-errand', {})
}

function startReview() {
  playCue('confirm')
  rpgGuiInteraction('cq-quest-scene', 'start-review', {})
}

function startLanguage() {
  playCue('confirm')
  rpgGuiInteraction('cq-quest-scene', 'start-language', {})
}

function buySelected() {
  if (!selectedItem.value || !canAfford.value) return
  playCue('confirm')
  rpgGuiInteraction('cq-quest-scene', 'buy', {
    activityInstanceId: props.activityInstanceId,
    itemId: selectedItem.value.id,
    quantity: selectedQty.value,
    helpUsed: openedHelpList(),
  })
}

function requestRefund() {
  playCue('confirm')
  rpgGuiInteraction('cq-quest-scene', 'refund', {})
}

function pickChoice(choiceId) {
  playCue('confirm')
  rpgGuiInteraction('cq-quest-scene', 'choice', {
    activityInstanceId: props.activityInstanceId,
    choiceId,
    helpUsed: openedHelpList(),
  })
}

function closePanel() {
  playCue('confirm')
  rpgGuiInteraction('cq-quest-scene', 'close', {})
}

function replayPrototype() {
  playCue('confirm')
  rpgGuiInteraction('cq-quest-scene', 'replay', {})
}
</script>

<template>
  <div class="cq-overlay cq-sakura-overlay">
    <section
      ref="panelRef"
      class="cq-panel cq-sakura-panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cq-sakura-title"
      :data-scene="sceneKey"
      :data-mode="mode"
    >
      <header class="cq-sakura-header">
        <div>
          <h1 id="cq-sakura-title">{{ title }}</h1>
        </div>
        <div class="cq-sakura-status">
          <span class="cq-pill">{{ walletLabel }}: {{ walletYen }}{{ currencyUnit }}</span>
          <span class="cq-pill">{{ bagLabel }}: {{ bagSummary }}</span>
        </div>
      </header>

      <!-- Progressive On-Demand Help Toolbar (P5: default OFF) -->
      <div class="cq-help-bar" role="group" aria-label="日语渐进辅助开关">
        <span class="cq-help-caption">按需辅助：</span>
        <button
          v-for="lvl in ['kana', 'vocab', 'grammar', 'translation']"
          :key="lvl"
          type="button"
          class="cq-help-toggle"
          :class="{ active: activeHelp[lvl] }"
          :data-help-level="lvl"
          :aria-pressed="activeHelp[lvl]"
          @click="toggleHelp(lvl)"
        >
          {{ helpLabels[lvl] }}
        </button>
      </div>

      <!-- Dialogue Lines -->
      <div class="cq-lines">
        <article
          v-for="line in lines"
          :key="line.id"
          class="cq-line-card"
          :data-line-id="line.id"
        >
          <p v-if="line.speaker" class="cq-speaker">{{ line.speaker }}</p>
          <p class="cq-jp-text">{{ line.jp }}</p>

          <p v-if="activeHelp.kana" class="cq-help-box cq-help-kana" data-help-content="kana">
            <strong>{{ helpLabels.kana }}：</strong>{{ line.kana }}
          </p>

          <div v-if="activeHelp.vocab && line.vocab?.length" class="cq-help-box cq-help-vocab" data-help-content="vocab">
            <strong>{{ helpLabels.vocab }}：</strong>
            <span v-for="v in line.vocab" :key="v.term" class="cq-vocab-chip">
              {{ v.term }}（{{ v.meaning }}）
            </span>
          </div>

          <p v-if="activeHelp.grammar" class="cq-help-box cq-help-grammar" data-help-content="grammar">
            <strong>{{ helpLabels.grammar }}：</strong>{{ line.grammar }}
          </p>

          <p v-if="activeHelp.translation" class="cq-help-box cq-help-translation" data-help-content="translation">
            <strong>{{ helpLabels.translation }}：</strong>{{ line.translation }}
          </p>
        </article>
      </div>

      <!-- Recoverable Wrong-Choice Feedback -->
      <div
        v-if="feedbackLine"
        class="cq-feedback-card"
        :class="{ wrong: feedbackStatus === 'wrong' }"
        role="status"
      >
        <p v-if="feedbackLine.speaker" class="cq-speaker">{{ feedbackLine.speaker }}</p>
        <p class="cq-jp-text">{{ feedbackLine.jp }}</p>
        <p v-if="activeHelp.kana" class="cq-help-box cq-help-kana">
          <strong>{{ helpLabels.kana }}：</strong>{{ feedbackLine.kana }}
        </p>
        <p v-if="activeHelp.grammar" class="cq-help-box cq-help-grammar">
          <strong>{{ helpLabels.grammar }}：</strong>{{ feedbackLine.grammar }}
        </p>
        <p v-if="activeHelp.translation" class="cq-help-box cq-help-translation">
          <strong>{{ helpLabels.translation }}：</strong>{{ feedbackLine.translation }}
        </p>
      </div>

      <!-- Shop Mode -->
      <div v-if="mode === 'shop'" class="cq-shop-section">
        <template v-if="canBuy">
          <div class="cq-shop-group">
            <p class="cq-shop-label">{{ actionLabels.selectItemLabel }}</p>
            <div class="cq-shop-grid">
              <button
                v-for="item in shopItems"
                :key="item.id"
                type="button"
                class="cq-shop-option"
                :class="{ selected: selectedItemId === item.id }"
                :data-shop-item="item.id"
                @click="selectedItemId = item.id"
              >
                <span class="cq-option-main">{{ item.nameJp }}</span>
                <span class="cq-option-sub">{{ item.counterJp }} {{ item.unitPriceYen }}{{ currencyUnit }}</span>
              </button>
            </div>
          </div>

          <div class="cq-shop-group">
            <p class="cq-shop-label">{{ actionLabels.selectQuantityLabel }}</p>
            <div class="cq-shop-grid cq-qty-grid">
              <button
                v-for="q in quantityOptions"
                :key="q.value"
                type="button"
                class="cq-shop-option"
                :class="{ selected: selectedQty === q.value }"
                :data-shop-qty="q.value"
                @click="selectedQty = q.value"
              >
                <span class="cq-option-main">{{ q.labelJp }}</span>
                <span v-if="activeHelp.kana || activeHelp.vocab || activeHelp.translation" class="cq-option-sub">
                  {{ q.value }}
                </span>
              </button>
            </div>
          </div>

          <div class="cq-shop-footer">
            <p class="cq-total">
              {{ actionLabels.totalLabel }}：<strong>{{ totalCost }}{{ currencyUnit }}</strong>
            </p>
            <div class="cq-btn-row">
              <button
                ref="primaryAction"
                type="button"
                class="cq-btn-primary"
                data-action="buy"
                :disabled="!canAfford"
                @click="buySelected"
              >
                {{ actionLabels.buyConfirm }}
              </button>
              <button type="button" class="cq-btn-secondary" data-action="close" @click="closePanel">
                {{ actionLabels.close }}
              </button>
            </div>
          </div>
        </template>

        <template v-else-if="canRefund">
          <div class="cq-btn-row">
            <button
              ref="primaryAction"
              type="button"
              class="cq-btn-primary"
              data-action="refund"
              @click="requestRefund"
            >
              {{ actionLabels.refund }}
            </button>
            <button type="button" class="cq-btn-secondary" data-action="close" @click="closePanel">
              {{ actionLabels.close }}
            </button>
          </div>
        </template>
      </div>

      <!-- Contextual Japanese Choice Mode -->
      <div v-else-if="mode === 'choice'" class="cq-choice-section">
        <button
          v-for="(ch, idx) in choices"
          :key="ch.id"
          :ref="idx === 0 ? (el) => (primaryAction = el) : undefined"
          type="button"
          class="cq-choice-btn"
          :data-choice-id="ch.id"
          @click="pickChoice(ch.id)"
        >
          <span>{{ ch.labelJp }}</span>
          <span v-if="activeHelp.kana" class="cq-choice-reading">{{ ch.reading }}</span>
        </button>
        <div class="cq-btn-row">
          <button type="button" class="cq-btn-secondary" data-action="close" @click="closePanel">
            {{ actionLabels.close }}
          </button>
        </div>
      </div>

      <LanguageOrder
        v-else-if="mode === 'input'"
        :key="activityInstanceId"
        :activity-instance-id="activityInstanceId"
        :audio-text="audioText"
        :audio-status="audioStatus"
        :support-text="supportText"
        :initial-draft="retryDraft"
        :close-label="actionLabels.close"
        @close="closePanel"
      />

      <!-- Complete Mode -->
      <div v-else-if="mode === 'complete' && completeSummary" class="cq-complete-section">
        <p class="cq-complete-body">{{ completeSummary.body }}</p>
        <ul class="cq-stats-list">
          <li>接触知识点：{{ completeSummary.stats.knowledgePointsSeenCount }} / {{ completeSummary.stats.knowledgePointsTotal }}</li>
          <li>独立 / 辅助答对证据：{{ completeSummary.stats.independentCorrectCount }} / {{ completeSummary.stats.assistedCorrectCount }}</li>
          <li data-testid="transfer-activities">换场景运用：{{ completeSummary.stats.transferActivityCount }} 项（同一活动只计一次）</li>
          <li>间隔提取 / 累计学习证据：{{ completeSummary.stats.spacedRecallCount }} / {{ completeSummary.stats.totalEvidenceCount }}</li>
          <li>打开按需辅助次数：{{ completeSummary.stats.helpToggleCount }}（退换 {{ completeSummary.stats.refundCount }} 次）</li>
        </ul>
        <div class="cq-btn-row">
          <button
            ref="primaryAction"
            type="button"
            class="cq-btn-primary"
            data-action="explore"
            :disabled="completionActionsLocked"
            @click="closePanel"
          >
            {{ completeSummary.exploreButton }}
          </button>
          <button type="button" class="cq-btn-secondary" data-action="replay" :disabled="completionActionsLocked" @click="replayPrototype">
            {{ completeSummary.replayButton }}
          </button>
        </div>
      </div>

      <!-- Standard Dialogue Actions -->
      <div v-else class="cq-btn-row">
        <button
          v-if="actionType === 'accept-errand'"
          ref="primaryAction"
          type="button"
          class="cq-btn-primary"
          data-action="accept-errand"
          @click="acceptErrand"
        >
          {{ actionLabels.acceptErrand }}
        </button>
        <button
          v-if="actionType === 'start-review'"
          ref="primaryAction"
          type="button"
          class="cq-btn-primary"
          data-action="start-review"
          @click="startReview"
        >
          {{ actionLabels.startReview }}
        </button>
        <button
          v-for="quest in sideChoices"
          :key="quest.id"
          type="button"
          class="cq-btn-primary"
          :data-action="quest.when ? 'start-parcel' : 'start-side'"
          :data-quest-id="quest.id"
          @click="rpgGuiInteraction('cq-quest-scene', 'start-side', { questId: quest.id })"
        >
          {{ quest.title }}
          <span v-if="quest.when" style="display: block; white-space: normal">{{ quest.when }}</span>
        </button>
        <button
          v-if="canStartLanguage"
          type="button"
          class="cq-btn-primary"
          data-action="start-language"
          @click="startLanguage"
        >
          听取新委托
        </button>
        <button
          :ref="actionType !== 'accept-errand' && actionType !== 'start-review' ? (el) => (primaryAction = el) : undefined"
          type="button"
          :class="actionType === 'accept-errand' || actionType === 'start-review' ? 'cq-btn-secondary' : 'cq-btn-primary'"
          data-action="close"
          @click="closePanel"
        >
          {{ actionLabels.close }}
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.cq-sakura-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  background: rgba(12, 14, 24, 0.78);
  z-index: 120;
  box-sizing: border-box;
}
.cq-sakura-panel {
  width: min(640px, 96vw);
  max-height: 90vh;
  max-height: 90dvh;
  overscroll-behavior: contain;
  overflow-wrap: anywhere;
  overflow-y: auto;
  background: #1b1d2e;
  border: 3px solid #f2a7b8;
  border-radius: 12px;
  padding: 16px 18px;
  color: #f3f1f5;
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.55);
  box-sizing: border-box;
}
.cq-sakura-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}
h1 {
  margin: 0;
  font-size: clamp(1rem, 3.2vw, 1.25rem);
  color: #ffd1dc;
}
.cq-sakura-status {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.cq-pill {
  padding: 3px 9px;
  border-radius: 999px;
  background: #292d46;
  border: 1px solid #4d5378;
  font-size: 0.78rem;
  color: #f6e7c1;
}
.cq-help-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 12px;
  padding: 8px 10px;
  border-radius: 8px;
  background: #131524;
  border: 1px solid #323756;
}
.cq-help-caption {
  font-size: 0.78rem;
  color: #a9b1cc;
}
.cq-help-toggle {
  min-height: 44px;
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid #4a5074;
  background: #23273e;
  color: #dce0f0;
  font-size: 0.8rem;
  cursor: pointer;
}
.cq-help-toggle.active {
  background: #f2a7b8;
  border-color: #ffd1dc;
  color: #1a1520;
  font-weight: 700;
}
.cq-lines {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 12px;
}
.cq-line-card {
  padding: 11px 13px;
  border-radius: 8px;
  background: #242840;
  border: 1px solid #3a4064;
}
.cq-speaker {
  margin: 0 0 4px;
  font-size: 0.78rem;
  font-weight: 700;
  color: #f7c6d0;
}
.cq-jp-text {
  margin: 0;
  font-size: clamp(0.98rem, 2.8vw, 1.08rem);
  line-height: 1.55;
  color: #ffffff;
}
.cq-help-box {
  margin: 7px 0 0;
  padding: 6px 8px;
  border-radius: 6px;
  background: #171a2b;
  font-size: 0.84rem;
  line-height: 1.45;
  color: #d6dcf0;
}
.cq-vocab-chip {
  display: inline-block;
  margin: 2px 6px 2px 0;
  padding: 2px 6px;
  border-radius: 4px;
  background: #2b3150;
  color: #f6e7c1;
  font-size: 0.8rem;
}
.cq-feedback-card {
  margin-bottom: 12px;
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(243, 139, 168, 0.16);
  border: 1px solid #f38ba8;
}
.cq-shop-section,
.cq-choice-section,
.cq-complete-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.cq-shop-label {
  margin: 0 0 6px;
  font-size: 0.84rem;
  color: #cdd6f4;
  font-weight: 600;
}
.cq-shop-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 8px;
}
.cq-shop-option {
  min-height: 48px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 2px solid #3f456b;
  background: #252944;
  color: #f3f1f5;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
}
.cq-shop-option.selected {
  border-color: #f2c94c;
  background: #36324f;
}
.cq-option-main {
  font-size: 0.96rem;
  font-weight: 700;
}
.cq-option-sub {
  font-size: 0.76rem;
  color: #f6e7c1;
}
.cq-total {
  margin: 0 0 8px;
  font-size: 0.94rem;
  color: #a6e3a1;
}
.cq-choice-btn {
  min-height: 46px;
  width: 100%;
  text-align: left;
  padding: 10px 12px;
  border-radius: 8px;
  border: 2px solid #414872;
  background: #252944;
  color: #ffffff;
  font-size: 0.96rem;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.cq-choice-btn:hover {
  border-color: #f2c94c;
  background: #32375a;
}
.cq-choice-reading {
  font-size: 0.78rem;
  color: #f7c6d0;
}
.cq-complete-body {
  margin: 0;
  font-size: 0.94rem;
  line-height: 1.5;
  color: #a6e3a1;
}
.cq-stats-list {
  margin: 0;
  padding: 8px 14px 8px 26px;
  border-radius: 8px;
  background: #141728;
  font-size: 0.85rem;
  line-height: 1.65;
  color: #dce0f0;
}
.cq-btn-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
}
.cq-btn-primary,
.cq-btn-secondary {
  flex: 1 1 160px;
  min-height: 44px;
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 0.95rem;
  font-weight: 700;
  cursor: pointer;
}
.cq-btn-primary {
  border: 2px solid #f2a7b8;
  background: #f2a7b8;
  color: #18141d;
}
.cq-btn-primary:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.cq-btn-secondary {
  border: 2px solid #49507a;
  background: #262a44;
  color: #e6e8f2;
}
@media (max-width: 480px), (max-height: 500px) {
  .cq-sakura-overlay { padding: 4px; }
  .cq-sakura-panel { padding: 10px; max-height: 96dvh; }
  .cq-help-bar { padding: 6px; }
  .cq-help-caption { flex-basis: 100%; }
  .cq-help-toggle { flex: 1; padding: 4px; }
}
</style>
