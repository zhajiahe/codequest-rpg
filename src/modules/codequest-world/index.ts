import { createModule } from '@rpgjs/common'
import server, { WORLD_HUB_EXITS } from './server'

export function provideCodequestWorld() {
  return createModule('codequest-world', [
    {
      server,
    },
  ])
}

export { WORLD_HUB_EXITS }
