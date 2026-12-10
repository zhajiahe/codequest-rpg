/** Browser-safe pack id resolution (no node:fs). */

export const DEFAULT_PACK_ID = 'go-basics'

/** Known pack ids (keep in sync with codequest-core/pack.ts PACK_RAW). */
export const KNOWN_PACK_IDS = ['go-basics', 'agentic-vs-genai', 'jp-sakura-village'] as const

export function resolveActivePackId(explicit?: string): string {
  let fromEnv: string | undefined
  if (explicit != null && String(explicit).trim()) {
    fromEnv = String(explicit).trim()
  } else {
    try {
      if (typeof location !== 'undefined' && location?.search) {
        const q = new URLSearchParams(location.search).get('pack')
        if (q && q.trim()) fromEnv = q.trim()
      }
    } catch {
      /* non-browser */
    }
    if (!fromEnv) {
      try {
        const g = globalThis as { process?: { env?: Record<string, string | undefined> } }
        fromEnv = g.process?.env?.CODEQUEST_PACK
      } catch {
        fromEnv = undefined
      }
    }
    if (!fromEnv) {
      try {
        const meta = import.meta as ImportMeta & { env?: Record<string, string | undefined> }
        fromEnv = meta.env?.VITE_CODEQUEST_PACK
      } catch {
        fromEnv = undefined
      }
    }
  }
  return String(fromEnv ?? DEFAULT_PACK_ID).trim() || DEFAULT_PACK_ID
}
