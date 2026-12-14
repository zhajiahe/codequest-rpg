<script setup>
import { onMounted, ref, shallowRef } from 'vue'
import { getSituationalPack } from '../modules/codequest-core/pack'
import { MAX_BACKUP_BYTES, applyBackup, exportBackup, previewBackup } from '../modules/codequest-core/backup'

const emit = defineEmits(['close'])
const pack = getSituationalPack()
const heading = ref(null)
const preview = shallowRef(null)
const message = ref('')
const busy = ref(false)
const error = ref('')

onMounted(() => heading.value?.focus())

function download() {
  error.value = message.value = ''
  try {
    const result = exportBackup(pack)
    if (!result.ok) {
      error.value = result.error
      return
    }
    const link = document.createElement('a')
    const url = URL.createObjectURL(new Blob([result.text], { type: 'application/json' }))
    setTimeout(() => URL.revokeObjectURL(url), 60000)
    link.href = url
    link.download = 'sakura-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json'
    link.click()
    message.value = '已请求下载，请确认文件已保存。'
  } catch {
    error.value = '无法导出，请检查浏览器存储和下载权限。'
  }
}

async function inspect(event) {
  const input = event.target
  const file = input.files?.[0]
  input.value = ''
  if (!file || busy.value) return
  error.value = message.value = ''
  preview.value = null
  if (file.size > MAX_BACKUP_BYTES) {
    error.value = '文件超过 5 MiB，请选择较小的备份。'
    return
  }
  busy.value = true
  try {
    const result = previewBackup(await file.text(), pack)
    if (result.ok) preview.value = result.preview
    else error.value = result.error
  } catch {
    error.value = '读取失败，请检查备份文件。'
  } finally {
    busy.value = false
  }
}

function restore() {
  if (!preview.value || busy.value) return
  busy.value = true
  try {
    const result = applyBackup(preview.value, pack)
    if (!result.ok) {
      error.value = result.error
      busy.value = false
      return
    }
    message.value = '已恢复，正在刷新。请在标题页选择继续。'
    // Continue captures the inspected game state at boot. A fresh boot is required.
    window.location.reload()
  } catch {
    error.value = '恢复过程中出现异常，请刷新并检查本地存档。'
    busy.value = false
  } finally {
    preview.value = null
  }
}
</script>

<template>
  <section class="backup">
    <h2 ref="heading" tabindex="-1">樱花村 · 本地备份</h2>
    <p>包含樱花村存档和本机全部学习记录（含其他主题），可能含输入原文。文件不上传，请妥善保管。</p>
    <template v-if="preview">
      <div data-testid="backup-preview" role="status">
        <p>备份时间：{{ new Date(preview.createdAt).toLocaleString('zh-CN') }}<br>
          学习记录：{{ preview.evidenceCount }} 条</p>
        <p>确认后将替换樱花村存档和本机全部学习记录，不合并。其他游戏存档不变。</p>
        <p v-if="preview.hasLocalGame || preview.hasLocalLearning">本机已有数据，建议先取消并导出当前备份。</p>
        <p>请关闭其他游戏标签页。恢复后将自动刷新，选择「继续」进入游戏。</p>
      </div>
    </template>
    <template v-else>
      <button type="button" data-action="export-backup" :disabled="busy" @click="download">导出备份</button>
      <label>选择要恢复的备份（JSON，最多 5 MiB）
        <input type="file" accept=".json,application/json" :disabled="busy" @change="inspect">
      </label>
    </template>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="message" role="status">{{ message }}</p>
    <button type="button" data-action="cancel-backup" :disabled="busy" @click="emit('close')">
      {{ preview ? '取消恢复' : '返回标题页' }}
    </button>
    <button v-if="preview" type="button" data-action="restore-backup" :disabled="busy" @click="restore">
      确认替换并恢复
    </button>
  </section>
</template>

<style scoped>
.backup { text-align: left; line-height: 1.5; font-size: 0.9rem; }
h2 { text-align: center; font-size: 1.1rem; color: var(--cq-gold); }
button, input { display: block; box-sizing: border-box; width: 100%; margin: 0.65rem 0; padding: 0.8rem; color: inherit; }
button { border: 1px solid var(--cq-border); border-radius: var(--cq-radius); background: var(--cq-surface-2); cursor: pointer; }
input { border: 1px dashed var(--cq-muted); }
[data-action=restore-backup], [role=alert] { color: var(--cq-danger); }
[data-action=restore-backup] { border-color: currentColor; }
</style>
