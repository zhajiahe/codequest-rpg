// Human-review slice only, dynamically loaded by the development client.
// Same board, NPCs and map as the core story. No writes to progress or evidence.
import type { ProgressiveLine } from '../packages/content'

export const routes = {
  rain: { npc: 'npc-sakura-kenji', place: '西の茶屋', kana: 'にしのちゃや', zh: '西边的茶馆', weather: '雨', reading: 'あめ', condition: '下雨' },
  clear: { npc: 'npc-sakura-shopkeeper', place: '東の店', kana: 'ひがしのみせ', zh: '东边的商店', weather: '晴れ', reading: 'はれ', condition: '晴天' },
} as const
type Weather = keyof typeof routes
type Scene = 'start' | 'board' | 'lost' | 'arrival' | 'again'
export function openRoute(weather: Weather) {
  const route = routes[weather]
  let carrying = false
  let delivered = false
  let stamp = 0
  function visit(id: string) {
    let scene: Scene
    if (delivered) scene = 'again'
    else if (id === 'obj-sakura-notice') {
      carrying = true
      scene = 'board'
    } else if (!carrying) scene = 'start'
    else if (id !== route.npc) scene = 'lost'
    else {
      carrying = false
      delivered = true
      stamp++
      scene = 'arrival'
    }
    const messages = {
      start: ['まず、入口の掲示板を見てください。', 'まず、いりぐちのけいじばんをみてください。', '请先看入口的告示牌。'],
      board: ['今日は' + route.weather + 'です。荷物を' + route.place + 'に届けてください。',
        'きょうは' + route.reading + 'です。にもつを' + route.kana + 'にとどけてください。',
        '今天' + route.condition + '，请把包裹送到' + route.zh + '。'],
      lost: ['ここではありません。今日は' + route.place + 'ですよ。',
        'ここではありません。きょうは' + route.kana + 'ですよ。', '不是这里，今天在' + route.zh + '。'],
      arrival: ['荷物、ありがとう！ お礼のスタンプです。', 'にもつ、ありがとう！ おれいのすたんぷです。', '谢谢你送来包裹！这是给你的纪念章。'],
      again: ['今日の配達は終わりました。', 'きょうのはいたつはおわりました。', '今天的配送已结束。'],
    }
    const [jp, kana, translation] = messages[scene]
    const line: ProgressiveLine = {
      id: 'review.delivery.' + scene, jp, kana, translation, auditNote: '审稿用原创草案，待独立复核',
      grammar: '地点 + に + 届ける 表示把东西送到某处。', knowledgePointIds: ['jp.n5.vocab.directions'],
      vocab: [{ term: '荷物', reading: 'にもつ', meaning: '包裹' }, { term: '掲示板', reading: 'けいじばん', meaning: '告示牌' }],
    }
    const objective = stamp ? '已送达 · 纪念章 ×1' : carrying ? '包裹 ×1 · 按告示送达' : '请到村口查看告示'
    return { stamp, carrying, objective, line }
  }
  return { visit }
}
