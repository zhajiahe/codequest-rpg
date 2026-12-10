/**
 * Production isolation policy for QA / debug hooks.
 *
 * Rule-bypassing shortcuts (`smoke-unlock`, `window.__cqUnlockLessons`,
 * `?unlockCave=1`) must NEVER be reachable in production builds (E12 / M8).
 * Even in local dev, they stay off by default and require explicit opt-in via
 * `VITE_CODEQUEST_DEBUG_HOOKS=1`.
 *
 * Callers in Vite-bundled modules should also guard with literal
 * `import.meta.env.DEV && import.meta.env.VITE_CODEQUEST_DEBUG_HOOKS === '1'`
 * so Vite statically dead-code-eliminates the hook code from `dist/`.
 */
export interface DebugEnvLike {
  DEV?: boolean | string
  PROD?: boolean | string
  MODE?: string
  VITE_CODEQUEST_DEBUG_HOOKS?: string
}

export function shouldEnableDebugHooks(env: DebugEnvLike | undefined | null): boolean {
  if (!env) return false
  if (env.PROD === true || env.PROD === 'true' || env.MODE === 'production') {
    return false
  }
  const isDev = env.DEV === true || env.DEV === 'true'
  return isDev && env.VITE_CODEQUEST_DEBUG_HOOKS === '1'
}
