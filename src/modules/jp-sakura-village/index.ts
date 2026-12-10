import { createModule } from '@rpgjs/common'
import server from './server'

export function provideJpSakuraVillage() {
  return createModule('jp-sakura-village', [
    {
      server,
    },
  ])
}
