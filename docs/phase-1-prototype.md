# 阶段 1：最小可玩原型验证记录（「初到樱花村」）

状态：**已完成最小可玩原型实现与全量自动化真实路径验证，待目标用户完成人工试玩并填写下方试玩记录、通过审查后，再于 [开发路线图](roadmap.md) 勾选阶段 1 退出。**

关联契约：**P1、P5、E1、E4、M1**。基线：`main @ 4c3099c`（阶段 0 已退出）。

> **诚实声明**：本阶段仅交付「初到樱花村」最小可玩垂直切片，**不声称已满足完整日语学习 RPG MVP（M1–M9）**；按路线图规范，自动化测试不能替代至少一位目标用户的真实人工试玩，因此 `docs/roadmap.md` 中阶段 1 仍保持未勾选状态，待人工试玩确认玩法成立后再正式退出。

---

## 1. 试玩入口与玩法闭环（P1 学习即玩法）

- **本地开发入口**：`npm run dev:sakura` 或启动 `npm run dev` 后访问 `http://localhost:5173/?pack=jp-sakura-village`
- **生产预览入口**：`npm run build && npm run preview` 后访问 `http://localhost:4173/?pack=jp-sakura-village`
- **核心情境任务**（`quest.sakura.first-errand`）：
  1. **阅读村口告示牌**（`obj-sakura-notice`）：从日语告示获取商品单价（`りんご 100えん`、`みかん 80えん`、`おにぎり 120えん`）与方位线索（商店在东 `ひがし`、花子在北 `きた`）。
  2. **拜访北侧村民花子**（`npc-sakura-hanako`）：理解委托「`ひがし の おみせ で りんご を みっつ かってきて ください`」，领取 `500円` 预算与带回找零的要求。
  3. **前往东侧水果摊购物**（`npc-sakura-shopkeeper`）：面对店主日语询问，结合前两处线索自行选择物品（`りんご / みかん / おにぎり`）与和语量词（`ひとつ / ふたつ / みっつ / よっつ`）并真实扣款。
  4. **可恢复的理解错误闭环**：若买错物品（如 `みかん ×3`）或数量不对（如 `りんご ×2`），商店仍会如实售出；回到花子处交付时，花子会用温和日语指出具体偏差并提示可去商店全额退换（`はらいもどし 500えん`），零卡关恢复。
  5. **交付与找零确认**：买对 `りんご ×3`（花费 `300円`、剩余 `200円`）回到花子处，回答找零金额（`おつり は いくら ですか？` → `200えん です。`，答错可当场重试），获得谢礼 **「さくらもち」** 并得知西侧健司爷爷在等候。
  6. **世界反馈与回访**：前往西侧茶亭（`npc-sakura-kenji`），健司爷爷对跑腿完成与樱饼做出世界变化反馈，礼貌回礼后进入完成总结（展示已接触 N5 知识点数、按需辅助次数、购买/退换次数），支持「继续在村里逛逛（回访）」或「重新开始试玩」。

---

## 2. 架构边界与既有机制复用（E1、E4、E7、E11）

- **内容与规则分离（E1 / E4）**：
  - 全部日语台词、4 级渐进辅助、商品价格、任务步骤与稳定 ID 均声明式定义于 [packages/content/packs/jp-sakura-village/pack.json](../packages/content/packs/jp-sakura-village/pack.json) 与 [manifest.json](../packages/content/packs/jp-sakura-village/manifest.json)，并由 [packages/content/situational-schema.ts](../packages/content/situational-schema.ts) 的 Zod Schema 严格校验（ID 唯一性、知识点引用、`budget - price*qty === expectedChangeYen` 算术不变量）。
  - 规则层 [src/modules/codequest-core/situational-rules.ts](../src/modules/codequest-core/situational-rules.ts) 与交互界面 [src/gui/QuestInteractionPanel.vue](../src/gui/QuestInteractionPanel.vue) 不含任何硬编码日语课文，由单测自动守卫。
  - 薄绑定模块 [src/modules/jp-sakura-village/](../src/modules/jp-sakura-village/) 仅将 `manifest.json` 坐标绑定到通用事件工厂。
- **渐进式按需辅助（P5）**：每段日语默认不展示中文翻译，提供 4 级独立开关（**假名 / 词义 / 语法 / 中文**），打开记录保存在独立学习观察结构 `learning.helpOpened` 中。
- **隔离的原型测试存档**：使用独立存储键 `codequest-prototype-save-jp-sakura-village` 与 `cqSaveScope: "prototype"`，不写入/不污染 `go-basics`、`agentic-vs-genai` 或未来正式长期学习档案；原型包禁用所有调试跳过 hook。
- **桌面与移动端操作**：桌面保留方向键 + `Space/Enter` 交互；窄屏与触屏设备（`@media (pointer: coarse), (max-width: 680px)`）在 [HudOverlay.vue](../src/gui/HudOverlay.vue) 提供虚拟方向键与可点击交互提示按钮。
- **零新增外部授权风险（E11）**：地图 [sakura-village.tmx](../src/tiled/sakura-village.tmx) 由 [generate-village-maps.mjs](../scripts/generate-village-maps.mjs) 复用既有 Pipoya BaseChip 图块确定性生成，NPC 与动物复用既有合法素材。

---

## 3. 已审核 N5 教学内容清单（P6 / E11）

全部 10 个 N5 知识点均使用稳定命名空间 ID（`jp.n5.*`），每条台词在 `pack.json` 中附带 `auditNote` 审阅依据（全部三种商品 `りんご / みかん / おにぎり` 均自然适用和语量词 `ひとつ〜よっつ`，避免量词混用误差）：

| 知识点 ID | 类别 | 内容与审阅要点 |
|---|---|---|
| `jp.n5.vocab.ringo` | 词汇 | `りんご`（苹果），单价 `100えん` |
| `jp.n5.vocab.mikan` | 词汇 | `みかん`（橘子），单价 `80えん`，用于物品区分 |
| `jp.n5.vocab.onigiri` | 词汇 | `おにぎり`（饭团），单价 `120えん`，与果蔬同样适用 `〜つ` 量词 |
| `jp.n5.counter.tsu` | 语法 | `ひとつ(1) / ふたつ(2) / みっつ(3) / よっつ(4)` 与疑问词 `いくつ` |
| `jp.n5.vocab.price-change` | 词汇 | `〜えん`（含 `300えん = さんびゃくえん` 音变）、`いくら`、`おつり` |
| `jp.n5.vocab.directions` | 词汇 | `きた`（北）、`ひがし`（东）、`にし`（西），与地图实际罗盘方位一致 |
| `jp.n5.grammar.wo-kudasai` | 语法 | `场所 で N を 数量 かってきて ください` / `〜て ください` |
| `jp.n5.grammar.wa-ni-arimasu` | 语法 | 无生命地点 `あります` 与人物 `います` 的 N5 经典区分 |
| `jp.n5.pragmatics.greeting` | 语用 | `こんにちは`、`すみません`、`いらっしゃいませ`、`よろしく おねがいします` |
| `jp.n5.pragmatics.thanks-recovery` | 语用 | `ありがとうございます`、`たすかりました`、`だいじょうぶ です` |

---

## 4. 暂未满足的 MVP 项（留待阶段 2–4）

为避免阶段 1 过度重构，以下 MVP 能力明确不在本切片承诺范围内：
- **阶段 2（M2、M6、E2、E6）**：独立跨章节学习持久化与版本迁移引擎、重开新档保留长期学习记录、旧档坏档/未知版本/写入失败故障注入迁移。
- **阶段 3（M3、M4、E9）**：自由日语输入活动与真实桌面/移动端日语 IME（composition）验收、日语语音朗读及降级策略、敬体/简体等多变体判分器、区分接触/辅助答对/独立答对/间隔提取的掌握度状态机。
- **阶段 4（M5、M7）**：完整 N5 章节体量与小型 N4 跨级样例、基于新任务的发布兼容回归。

---

## 5. 实际验证命令与结果（Colab Ubuntu 24.04, Node v22.23.5）

| 命令 | 覆盖范围 | 实际结果 |
|---|---|---|
| `npm run maps:generate && git diff --exit-code -- src/tiled` | 含 `sakura-village.tmx` 在内 8 张地图确定性生成 | PASS |
| `npm run quality:check` | `assets:check`、`maps:audit`（8 图）、`npm test`（14/14，含 5 项阶段 1 单测与负例）、三包 `harness:check`（`go-basics` / `agentic-vs-genai` / `jp-sakura-village` 均 0 warning）、`npm run build` | PASS |
| `npm run visual:check` | `go-basics` 标题页 3 视口回归（无回退） | PASS |
| `npm run smoke:boot` / `smoke:hud` / `smoke:legacy-map` / `smoke:agentic` | 原两包核心冒烟回归 | PASS |
| `npm run e2e:sakura` | 桌面真实路径（告示牌 4 级辅助、花子委托、买错物品与买错数量二次退换恢复、隔离存档重载恢复、交付找零得樱饼、健司收尾回访）+ 移动端 `390×844` 触屏方向键真实位移与布局检查 | PASS（`3m15s`） |
| `npm run e2e:prod-isolation` | 生产构建 `dist/` 静态扫描与运行时调试隔离回归 | PASS |

---

## 6. 目标用户人工试玩记录（待填写，阶段 1 退出必需）

> 按 [开发路线图](roadmap.md) 阶段 1 退出条件，需至少一位目标用户（已掌握五十音、N5 学习者）在桌面与移动端实际走完约 10–15 分钟试玩并记录真实观察后，方可勾选阶段 1 退出。

- **试玩日期 / 设备与浏览器**：_待填写（建议包含 1 次桌面 + 1 次手机浏览器）_
- **试玩者背景**：_待填写_
- **实际用时**：_待填写_
- **观察项记录**：
  - [ ] 是否出现卡顿、按键失灵或移动端触屏不便：_待填写_
  - [ ] 是否在村里迷路或不清楚下一步去哪里：_待填写_
  - [ ] 日语文本难度与按需 4 级辅助（假名/词义/语法/中文）是否顺手：_待填写_
  - [ ] 买错退换或对话流程是否存在令人烦躁的重复操作：_待填写_
  - [ ] 玩完后是否愿意继续玩下一段剧情（玩法是否成立）：_待填写_
- **试玩结论与迭代建议**：_待填写_
