import { defineModule } from '@rpgjs/common'
import { inject, RpgGui, type RpgClient } from '@rpgjs/client'
import { resolveActivePackId } from '../../../packages/content/pack-id'
import { shouldEnableDebugHooks } from './debug'

/**
 * Client side of codequest-core.
 *
 * onAfterLoading fires once the scene is fully loaded (tilesets drawn,
 * viewport assigned). Only then is it safe for the server to open GUIs —
 * server-initiated 'gui.open' emits sent earlier are silently dropped.
 * We report readiness through a GUI interaction on the 'cq-boot' channel;
 * the server starts the save-load / placement flow on receipt.
 */
export default defineModule<RpgClient>({
  sceneMap: {
    onAfterLoading() {
      const gui = inject<RpgGui>(RpgGui)

      // Playwright / hard refresh after localStorage.clear(): tell the server
      // to drop in-memory session flags so placement runs again.
      // Only once per browser tab — map warps remount the scene and must NOT
      // reset sessionBooted (that bounced cave→village warps back to nil-cave).
      try {
        const forceNew =
          sessionStorage.getItem('cq-new-game') === '1' ||
          new URLSearchParams(location.search).has('newGame')
        if (forceNew && sessionStorage.getItem('cq-new-game-sent') !== '1') {
          sessionStorage.setItem('cq-new-game-sent', '1')
          sessionStorage.removeItem('cq-new-game')
          gui.guiInteraction('cq-boot', 'new-game', {})
        }
      } catch {
        /* non-browser */
      }

      // Sync active pack (?pack= / VITE_CODEQUEST_PACK) to the server before boot.
      const packId = resolveActivePackId()
      gui.guiInteraction('cq-boot', 'ready', { packId })

      // QA-only lesson unlock hook: dead-code eliminated in production builds
      // and opt-in only in dev via VITE_CODEQUEST_DEBUG_HOOKS=1 (E12).
      if (
        import.meta.env.DEV &&
        import.meta.env.VITE_CODEQUEST_DEBUG_HOOKS === '1' &&
        shouldEnableDebugHooks(import.meta.env)
      ) {
        const unlock = () => gui.guiInteraction('cq-boot', 'smoke-unlock', {})
        ;(window as any).__cqUnlockLessons = unlock
        try {
          if (new URLSearchParams(location.search).has('unlockCave')) {
            unlock()
          }
        } catch {
          /* non-browser */
        }
      }
    },
  },
})
