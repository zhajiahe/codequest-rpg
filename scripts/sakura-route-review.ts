// Review-only slice. Game/learning saves and production content are not changed.
import type { ProgressiveLine } from '../packages/content'

const places = {
  west: { npc: 'npc-sakura-kenji', place: '西の茶屋', kana: 'にしのちゃや', zh: '西边的茶馆', word: '茶屋', reading: 'ちゃや', meaning: '茶馆' },
  east: { npc: 'npc-sakura-shopkeeper', place: '東の店', kana: 'ひがしのみせ', zh: '东边的商店', word: '店', reading: 'みせ', meaning: '商店' },
} as const
const weatherCopy = {
  rain: { jp: '雨', kana: 'あめ', zh: '下雨', destination: 'west' },
  clear: { jp: '晴れ', kana: 'はれ', zh: '晴天', destination: 'east' },
} as const
type Weather = keyof typeof weatherCopy
type Destination = keyof typeof places
type Scene = 'start' | 'board' | 'contact' | 'hint' | 'lost' | 'arrival' | 'again'

export function openRoute(weather: Weather, destination = weatherCopy[weather].destination as Destination) {
  const sky = weatherCopy[weather]
  const route = places[destination]
  const board = 'obj-sakura-notice'
  const recipient = (id: string) => Object.values(places).some(place => place.npc === id)
  let carrying = false
  let delivered = false
  let activeRecipient: string | null = null
  function render(scene: Scene) {
    const messages = {
      start: ['まず、入口の掲示板を見てください。', 'まず、いりぐちのけいじばんをみてください。', '请先看入口的告示牌。'],
      board: [`今日は${sky.jp}です。荷物を${route.place}に届けてください。`,
        `きょうは${sky.kana}です。にもつを${route.kana}にとどけてください。`,
        `今天${sky.zh}，请把包裹送到${route.zh}。`],
      contact: ['こんにちは。どうしましたか。', 'こんにちは。どうしましたか。', '你好。怎么了？'],
      hint: [`届け先は${route.place}です。`, `とどけさきは${route.kana}です。`, `收货地点是${route.zh}。`],
      lost: [`ここではありません。${route.place}へ行ってください。`,
        `ここではありません。${route.kana}へいってください。`, `不是这里，请去${route.zh}。`],
      arrival: ['荷物、ありがとう！ お礼のスタンプです。', 'にもつ、ありがとう！ おれいのすたんぷです。', '谢谢你送来包裹！这是给你的纪念章。'],
      again: ['今日の配達は終わりました。', 'きょうのはいたつはおわりました。', '今天的配送已结束。'],
    }
    const [jp, kana, translation] = messages[scene]
    const placeWord = { term: route.word, reading: route.reading, meaning: route.meaning }
    const words = {
      start: [{ term: '掲示板', reading: 'けいじばん', meaning: '告示牌' }],
      board: [{ term: '荷物', reading: 'にもつ', meaning: '包裹' }, placeWord],
      contact: [{ term: 'どう', reading: 'どう', meaning: '怎样' }],
      hint: [{ term: '届け先', reading: 'とどけさき', meaning: '收货地点' }, placeWord],
      lost: [placeWord],
      arrival: [{ term: 'お礼', reading: 'おれい', meaning: '谢礼' }],
      again: [{ term: '配達', reading: 'はいたつ', meaning: '配送' }],
    }
    const grammar = {
      start: '～てください：请做某事。', board: '地点 + に + 届ける：把东西送到某处。',
      contact: 'どうしましたか：怎么了？', hint: 'A は B です：A 是 B。',
      lost: '地点 + へ + 行く：前往某处。', arrival: 'ありがとう：表示感谢。', again: '終わりました：已经结束。',
    }
    const line: ProgressiveLine = {
      id: 'review.delivery.' + scene, jp, kana, translation, auditNote: '审稿用原创草案，待独立复核',
      grammar: grammar[scene], knowledgePointIds: ['jp.n5.vocab.directions'], vocab: words[scene],
    }
    return {
      stamp: Number(delivered), carrying, line, canChoose: scene === 'contact',
      objective: delivered ? '已送达 · 纪念章 ×1' : carrying ? '包裹 ×1 · 按告示送达' : '请到村口查看告示',
    }
  }
  function close() { activeRecipient = null }
  function visit(id: string) {
    close()
    if (delivered) return render('again')
    if (id === board) {
      carrying = true
      return render('board')
    }
    if (!carrying || !recipient(id)) return render('start')
    activeRecipient = id
    return render('contact')
  }
  function act(id: string, action: string) {
    if (delivered || !carrying || id !== activeRecipient ||
        (action !== 'ask' && action !== 'deliver')) return null
    close()
    if (action === 'ask') return render('hint')
    if (id !== route.npc) return render('lost')
    carrying = false
    delivered = true
    return render('arrival')
  }
  return { visit, act, close }
}
