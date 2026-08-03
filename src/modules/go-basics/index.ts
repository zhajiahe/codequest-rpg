import { createModule } from '@rpgjs/common'
import server from './server'

export function provideGoBasics() {
  return createModule('go-basics', [
    {
      server,
    },
  ])
}
