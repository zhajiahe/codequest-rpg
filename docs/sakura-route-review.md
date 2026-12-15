# 临时配送 · 仅供内部审稿

这不是正式章节。先做[不剧透首玩](sakura-field-trial.md)；下文只给观察者。

用 `npm run dev:sakura` 打印的本地地址，打开独立浏览器档案：
- A：`/?pack=jp-sakura-village&deliveryReview=rain&deliveryDestination=west`
- B：`/?pack=jp-sakura-village&deliveryReview=rain&deliveryDestination=east`

两版天气相同，告示改变目的地。若有两位愿意参加的目标新手，随机分配 A/B，每人只算一次盲首玩（同一个人重玩不算独立样本）。只说「看告示，按它的要求完成配送」。保持提示可用，不中途指导、不加测验；结束后问「刚才什么让你先交给这位 NPC？」猜对不等于读懂，走对方向但找不到 NPC 不等于日语读错。

| 版本 / 匿名场次 | 先去哪里 | 第一次主动交给谁 | 交货前看过的提示 | 玩家说的理由 | 走错与恢复 |
|---|---|---|---|---|---|
| 待填 | | | | | |

分开记录：日文独立判断、假名/词义协助、整句翻译、问路或试错恢复、猜测/不明。只留必要记录，不上传存档。生产试玩 ZIP 不含此路径，勿拿来做 A/B。

验收者：西侧健司、东侧佐藤。未读告示不能交付，走到 NPC 面前或问路都不会交货；交错后包裹仍在，提示解释眼前这一句；交对只给一枚纪念章。试玩刷新重置，不写正式存档、学习记录或钱包。开发服另开终端执行 `npm run e2e:sakura -- --phase3 --local-network-only`，看两条 `review-explicit-delivery-rain-*` 与生产隔离。脚本验证规则，不证明真人理解。正式版仍需内容、真机、授权与玩家审查。
