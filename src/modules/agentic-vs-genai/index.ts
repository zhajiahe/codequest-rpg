import { createModule } from '@rpgjs/common'
import server from './server'

export function provideAgenticVsGenai() {
  return createModule('agentic-vs-genai', [
    {
      server,
    },
  ])
}
