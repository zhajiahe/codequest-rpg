import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// Pure JS mirror check of debug isolation policy (also verified directly against source)
test('debug hooks isolation policy blocks production even if opt-in env is set', () => {
  const debugSrc = fs.readFileSync(
    path.join(root, 'src/modules/codequest-core/debug.ts'),
    'utf8'
  )
  const clientSrc = fs.readFileSync(
    path.join(root, 'src/modules/codequest-core/client.ts'),
    'utf8'
  )
  const logicSrc = fs.readFileSync(
    path.join(root, 'src/modules/codequest-core/logic.ts'),
    'utf8'
  )

  assert.match(debugSrc, /env\.PROD === true/, 'debug.ts must explicitly reject PROD')
  assert.match(
    debugSrc,
    /VITE_CODEQUEST_DEBUG_HOOKS === '1'/,
    'debug.ts must require explicit dev opt-in'
  )
  assert.match(
    clientSrc,
    /import\.meta\.env\.DEV\s*&&\s*import\.meta\.env\.VITE_CODEQUEST_DEBUG_HOOKS === '1'/,
    'client.ts must statically gate __cqUnlockLessons for Vite dead-code elimination'
  )
  assert.match(
    logicSrc,
    /import\.meta\.env\?\.DEV\s*&&\s*import\.meta\.env\?\.VITE_CODEQUEST_DEBUG_HOOKS === '1'/,
    'logic.ts must statically gate smoke-unlock for Vite dead-code elimination'
  )
})

test('committed save fixtures are valid, sanitized, and free of secrets or PII', () => {
  const fixtureDir = path.join(root, 'tests/fixtures/saves')
  assert.ok(fs.existsSync(fixtureDir), 'tests/fixtures/saves directory must exist')

  const files = fs.readdirSync(fixtureDir).filter((f) => f.endsWith('.json'))
  assert.ok(files.length >= 5, 'expected mid-quest & v1 migration fixtures + legacy map fixture')

  const learningFixtureDir = path.join(root, 'tests/fixtures/learning')
  assert.ok(fs.existsSync(learningFixtureDir), 'tests/fixtures/learning directory must exist')
  const learningFiles = fs.readdirSync(learningFixtureDir).filter((f) => f.endsWith('.json'))
  assert.ok(learningFiles.length >= 1, 'expected at least one learning profile fixture')

  const secretOrPiiPatterns = [
    /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/, // email
    /ghp_[A-Za-z0-9]{20,}/, // GitHub PAT
    /AIza[0-9A-Za-z_-]{30,}/, // Google API key
    /sk-[A-Za-z0-9]{20,}/, // OpenAI / secret key
    /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, // JWT
    /BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/,
    /\/Users\/|C:\\Users\\/i, // local home paths
  ]

  for (const file of files) {
    const raw = fs.readFileSync(path.join(fixtureDir, file), 'utf8')
    for (const pattern of secretOrPiiPatterns) {
      assert.doesNotMatch(raw, pattern, `fixture ${file} matched forbidden secret/PII pattern ${pattern}`)
    }
    const slots = JSON.parse(raw)
    assert.ok(Array.isArray(slots) && slots.length >= 1, `${file} must be a non-empty slot array`)
    const slot0 = slots[0]
    assert.equal(typeof slot0.map, 'string', `${file} slot 0 missing map`)
    assert.equal(typeof slot0.snapshot, 'string', `${file} slot 0 missing snapshot string`)
    const snap = JSON.parse(slot0.snapshot)
    assert.equal(typeof snap.cqPackId, 'string', `${file} snapshot missing cqPackId`)
    assert.equal(typeof snap.cqSaveSchema, 'number', `${file} snapshot missing cqSaveSchema`)
    assert.ok(snap.variables && typeof snap.variables === 'object', `${file} snapshot missing variables`)
  }

  for (const file of learningFiles) {
    const raw = fs.readFileSync(path.join(learningFixtureDir, file), 'utf8')
    for (const pattern of secretOrPiiPatterns) {
      assert.doesNotMatch(raw, pattern, `learning fixture ${file} matched forbidden secret/PII pattern ${pattern}`)
    }
    const parsed = JSON.parse(raw)
    assert.equal(typeof parsed.schemaVersion, 'number', `${file} missing schemaVersion`)
  }
})

test('CI workflow is enabled and includes required quality and real-path gates', () => {
  const workflowPath = path.join(root, '.github/workflows/quality.yml')
  assert.ok(fs.existsSync(workflowPath), '.github/workflows/quality.yml must be enabled')
  const yml = fs.readFileSync(workflowPath, 'utf8')
  for (const required of [
    'npm ci',
    'npm run maps:generate',
    'npm run quality:check',
    'npm run visual:check',
    'npm run smoke:boot',
    'npm run smoke:hud',
    'npm run smoke:legacy-map',
    'npm run smoke:agentic',
    'npm run e2e:go-basics',
    'npm run e2e:agentic',
    'npm run e2e:sakura',
    'npm run e2e:phase2',
    'npm run e2e:prod-isolation',
  ]) {
    assert.ok(yml.includes(required), `CI workflow missing required gate: ${required}`)
  }
})

test('built production bundle (when present) omits debug hooks', () => {
  const distAssetsDir = path.join(root, 'dist/assets')
  if (!fs.existsSync(distAssetsDir)) return
  for (const file of fs.readdirSync(distAssetsDir)) {
    if (!file.endsWith('.js')) continue
    const content = fs.readFileSync(path.join(distAssetsDir, file), 'utf8')
    assert.doesNotMatch(content, /smoke-unlock|__cqUnlockLessons|unlockCave/, `dist/assets/${file} leaked debug hook`)
  }
})
