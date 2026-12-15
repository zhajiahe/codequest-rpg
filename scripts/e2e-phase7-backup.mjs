import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

// Compare digests, not learner data in CI failures. Never seed or patch localStorage.
async function fingerprints(page) {
  const values = await page.evaluate(() => {
    const profile = localStorage.getItem('codequest-learning-profile')
    const game = localStorage.getItem('codequest-save-jp-sakura-village')
    return [game, profile, JSON.stringify(JSON.parse(profile).evidenceLog)]
  })
  return values.map(value => createHash('sha256').update(value).digest('hex'))
}

export async function exportMidQuest(page, logStep) {
  const before = await fingerprints(page)
  await page.locator('[data-action=open-backup]').click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-action=export-backup]').click(),
  ])
  const name = download.suggestedFilename()
  assert.match(name, /^sakura-.*\.json$/)
  const buffer = await readFile(await download.path())
  assert.ok(buffer.length > 0)
  // Rehearse the real browser download in an isolated process without logging it.
  const rehearsal = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/rehearse-sakura-backup.ts'],
    { input: buffer, timeout: 30_000 })
  assert.equal(rehearsal.status, 0, '2.3 → 2.4 recovery rehearsal failed')
  logStep('phase7-downloaded-backup-additive-rehearsal')
  await page.locator('[data-action=cancel-backup]').click()
  assert.deepEqual(await fingerprints(page), before)
  logStep('phase7-exported-mid-quest')
  return { file: { name, mimeType: 'application/json', buffer }, history: before[2] }
}

export async function restoreMidQuest(page, backup, { logStep, readUi }) {
  await page.reload({ waitUntil: 'domcontentloaded' })
  const open = page.locator('[data-action=open-backup]')
  const file = page.locator('.cq-title input[type=file]')
  const preview = page.getByTestId('backup-preview')
  const confirm = page.locator('[data-action=restore-backup]')
  await open.click()
  const completed = await fingerprints(page)
  assert.notEqual(completed[2], backup.history)
  await file.setInputFiles({ ...backup.file, buffer: Buffer.from('{"packId":"go-basics"}') })
  await page.locator('.backup [role=alert]').waitFor()
  assert.equal(await confirm.count(), 0)
  assert.deepEqual(await fingerprints(page), completed)
  await file.setInputFiles({ ...backup.file, buffer: Buffer.alloc(5 * 1024 * 1024 + 1) })
  await page.getByText('文件超过 5 MiB', { exact: false }).waitFor()
  assert.equal(await confirm.count(), 0)
  await file.setInputFiles(backup.file)
  assert.match(await preview.innerText(), /本机全部学习记录/)
  await page.locator('[data-action=cancel-backup]').click()
  assert.deepEqual(await fingerprints(page), completed)
  await open.click()
  await file.setInputFiles(backup.file)
  await preview.waitFor()
  await Promise.all([page.waitForEvent('domcontentloaded'), confirm.click()])
  const resume = page.locator('.cq-title [data-action=continue]')
  await resume.waitFor()
  assert.equal((await fingerprints(page))[2], backup.history)
  await resume.click()
  await page.locator('.cq-objectives').waitFor()
  const { wallet, bag } = (await readUi(page)).badges
  assert.match(wallet, /200円/)
  assert.match(bag, /りんご ×3/)
  assert.equal((await fingerprints(page))[2], backup.history)
  logStep('phase7-invalid-size-cancel-restore-reload-continue')
}
