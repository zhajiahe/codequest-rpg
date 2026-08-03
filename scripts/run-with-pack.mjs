/**
 * Run a command with CODEQUEST_PACK / VITE_CODEQUEST_PACK set.
 * Usage: node scripts/run-with-pack.mjs <pack-id> <command...>
 * Example: node scripts/run-with-pack.mjs agentic-vs-genai npm run dev
 */
import { spawn } from 'node:child_process'

const pack = process.argv[2]
const cmd = process.argv.slice(3)
if (!pack || cmd.length === 0) {
  console.error('Usage: node scripts/run-with-pack.mjs <pack-id> <command...>')
  process.exit(1)
}

const env = {
  ...process.env,
  CODEQUEST_PACK: pack,
  VITE_CODEQUEST_PACK: pack,
}
console.log(`[codequest] pack=${pack}`)

const child = spawn(cmd[0], cmd.slice(1), {
  env,
  stdio: 'inherit',
  shell: true,
  cwd: process.cwd(),
})
child.on('exit', (code) => process.exit(code ?? 0))
