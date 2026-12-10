import { defineModule } from '@rpgjs/common'
import { RpgServer } from '@rpgjs/server'
import { SituationalNpc, AmbientAnimal } from './events'
import { eventAnchor, validateTopicManifest } from '../../../packages/content'
import manifestRaw from '../../../packages/content/packs/jp-sakura-village/manifest.json'

const manifest = validateTopicManifest(manifestRaw)
const at = (id: string) => eventAnchor(manifest, id, 'sakura-village')

/**
 * Thin declarative binding for the Phase 1 Sakura Village prototype (E1, E4).
 * All Japanese text, prices, quest steps, and progressive help live in pack.json.
 */
export default defineModule<RpgServer>({
  maps: [
    {
      id: 'sakura-village',
      events: [
        {
          id: 'obj-sakura-notice',
          ...at('obj-sakura-notice'),
          event: SituationalNpc('obj-sakura-notice', {
            graphic: 'hero',
            promptLabel: '查看村口告示牌',
          }),
        },
        {
          id: 'npc-sakura-hanako',
          ...at('npc-sakura-hanako'),
          event: SituationalNpc('npc-sakura-hanako', {
            graphic: 'female',
            promptLabel: '与花子对话',
          }),
        },
        {
          id: 'npc-sakura-shopkeeper',
          ...at('npc-sakura-shopkeeper'),
          event: SituationalNpc('npc-sakura-shopkeeper', {
            graphic: 'hero',
            promptLabel: '与店主佐藤对话',
          }),
        },
        {
          id: 'npc-sakura-kenji',
          ...at('npc-sakura-kenji'),
          event: SituationalNpc('npc-sakura-kenji', {
            graphic: 'female',
            promptLabel: '与健司爷爷对话',
          }),
        },
        {
          id: 'animal-sakura-cat',
          ...at('animal-sakura-cat'),
          event: AmbientAnimal(
            'animal-cat',
            ['にゃあ〜。（さくらむら の ねこ が のんびり しています。）'],
            { promptLabel: '摸摸小猫', speaker: 'さくらむら の ねこ' }
          ),
        },
        {
          id: 'animal-sakura-dog',
          ...at('animal-sakura-dog'),
          event: AmbientAnimal(
            'animal-dog',
            ['わん！（おみせ は ひがし だよ、と言っているようだ。）'],
            { promptLabel: '摸摸小狗', speaker: 'さくらむら の いぬ' }
          ),
        },
      ],
    },
  ],
})
