# 日语学习 RPG：工程契约与现状

状态：规范性目标，不代表功能已经实现。基线为 fork 的 main 提交 [67880bd](https://github.com/zhajiahe/codequest-rpg/tree/67880bd4d784852d95f3e99bdd16ba9936241a96)。产品目标见 [产品契约](japanese-rpg-product.md)，验收见 [MVP 验收](japanese-rpg-mvp.md)。

## 原则：边界严格，内部宽容（Slop Lasagna）

在数据入口、模块交互、持久化、权限与玩家可见行为处严格验证；模块内部优先简单、可读、正确，不以风格统一、漂亮抽象或假想扩展性为目标。现有 RPGJS v5 standalone、Vue、Zod、Tiled、共享 atlas、Content Pack、事件工厂及现有测试优先复用。只在实际玩法无法由现有机制表达时增加通用能力。以下是逻辑职责，而非要求新增目录、数据库、服务或框架。

## 硬性工程约束

| ID | 契约 | 验证方式 |
|---|---|---|
| E1 | 分清游戏规则（地图、事件、任务、物品、奖励）、教学规则（活动、判分、证据、复习）、课程内容（知识点、例句、答案、来源）、冒险内容（剧情、NPC、场景与活动引用）。内容通过稳定引用连接；游戏引擎不硬编码日语课文，教学逻辑不直接写地图或奖励。 | 代码审查依赖方向；用同一活动在两个任务中复用，判分不触发未经规则授权的状态更新。 |
| E2 | 游戏状态与学习状态有独立所有权、版本、生命周期。游戏保存位置、剧情/任务、物品和奖励；学习保存知识点、活动尝试、时间、结果、辅助及能力证据。允许同一物理存储；新游戏/切换章节不默认清空学习历史，复习不回滚剧情。 | 两类状态分别保存、恢复、重置及跨章节读取；模拟中断重试，无重复奖励或证据。 |
| E3 | Pack、知识点、活动、任务、NPC 等持久引用使用稳定且命名空间清晰的 ID；禁止复用已退役 ID 表示不同概念，排序字段只用于展示/流程。 | 重排 JSON、增加中间任务仍能读取旧记录；重复 ID、悬空引用、冲突 ID 拒绝发布。 |
| E4 | 现有机制能表达的新增内容无需改变引擎行为；允许声明式注册、地图、资源或薄事件绑定，不允许为每个句子编写专用逻辑。 | 对已支持的活动增加一个任务及 N4 样例，审查 diff 无核心规则改动。 |
| E5 | 内容 Schema 及版本明确，校验类型、唯一性、引用、可达性/前置条件、答案、必要文案、资源与授权；明确内容版本与存档结构版本的区别。变更审核及校验先于发布，非法包不得激活。 | 扩展现有 Zod 与 harness；负例覆盖重复 ID、无答案、循环/不可达任务、缺资源、不兼容版本。 |
| E6 | 内容更新默认兼容旧档；新增项保留历史，修正项保留原证据和版本，语义变更采用新 ID 或显式迁移/别名，删除项有退役映射或安全落点。拒绝未知未来版本；迁移先验证副本，失败保留原档，不静默重置/覆盖。 | 旧版固定 fixture 经过新增、重排、修正、退役、损坏、未知版本及写入失败；重复迁移幂等，失败后可恢复。 |
| E7 | UI 仅展示活动并发送回答；判分依据经审核的规则，返回结果、解释与辅助信息；学习记录根据结果和证据更新；游戏规则决定任务与奖励。绑定活动实例并防重复提交；正确答案不能由客户端事件宣称。 | 单测正确/错误/合理变体、辅助影响、重复和过期提交；无合法活动或非法动作不能改变权威状态。 |
| E8 | AI 可产生草稿、对话或动作提案，不直接写权威游戏/学习状态；动作由规则验证前置条件、权限及参数；生成的教学内容须审核后发布。MVP 不需要运行时模型。 | 无 key/模型故障走完整流程；未来 AI 的越权、格式错误、超时提案不改变状态。 |
| E9 | Unicode 和 IME 是输入契约。保留原始输入；按活动声明的策略处理 NFC、宽度、空格、标点、假名/汉字等变体，不一律折叠有语义差异的字符。输入聚焦、compositionstart/end、isComposing 等期间抑制游戏动作；确认候选的 Enter/Space 不提交答案，明确提交只发生一次，退出后恢复游戏按键。 | 日文组合字符、半角片假名、合法/非法变体单测；浏览器模拟 composition，并用真实移动/桌面日语 IME 验收。 |
| E10 | 不将模型 key、私有 token 放入浏览器 bundle、公开配置、日志或仓库；standalone 的 RPGJS server 逻辑也在浏览器运行，不是秘密保护边界。若以后接外部模型，仅通过真实受控服务或不需秘密的机制。 | 源码/构建产物及日志扫描，禁止客户端直接携带服务秘密。 |
| E11 | 外部教材、词典、音频、美术、字体等在发布前有来源、作者、许可证/授权范围、署名及衍生/再分发限制记录；仅有公开链接不是授权。 | 复用 assets-licenses.md，增加教学来源与审阅记录；抽查新增资源；无授权不发布。 |
| E12 | 关键行为、Schema、迁移与安全边界应逐步成为自动化测试/CI；真实玩法 E2E 不得借助直接置完成标志的 QA hook；发布构建隔离能绕过规则的调试入口。 | npm test、harness、quality、Playwright 回归；实际章节路径与非法事件负测。 |
| E13 | 不为未来假设引入微服务、数据库、多 Agent、重写引擎或大而全抽象。保留现有示例行为，新增依赖必须说明实际需求及更简单方案为何不足。 | 每个实现 PR 的 diff 与回归检查；仅在明确需求下扩展引擎。 |

建议的最小数据流（非字段设计）：活动引用 + 玩家输入 + 已使用辅助 → 判分结果 → 学习证据；判分结果/语言行动 → 游戏规则 → 任务结果。分别持久化；跨域失败/重试要有一致恢复语义，不规定必须用事务数据库。复习判断应依赖多次、间隔与情境证据，具体算法可在实现中选择。权威状态指规则层所有的数据，不意味着 standalone 可防止玩家自行修改本地存储。

## 源码审查：现有能力与风险

「已具备」表示可在源码找到机制，不代表运行通过；「部分」表示有基础但未达目标；「缺失」表示在审查的相关模块中未找到该能力。以下均为静态检查。

| 对应契约 | 状态 | 证据及主要差距 |
|---|---|---|
| P1/P2/E1/E4 | 部分 | [events.ts](../src/modules/codequest-core/events.ts) 提供通用 NPC/lesson/boss/route 事件工厂，[go-basics/server.ts](../src/modules/go-basics/server.ts) 使用 manifest 锚点但显式绑定事件；[logic.ts](../src/modules/codequest-core/logic.ts) 以 placement→lesson→boss→complete 为主，答对即解锁节点。已有世界与地图，不是已实现语言驱动任务、通关后复习或内容自注册。保留薄绑定，避免把剧情写死在引擎。 |
| P3/P4/E2 | 缺失/部分 | [schema.ts](../packages/content/schema.ts) 的 scorePlacement 用固定五题正确数映射 easy/medium/hard；[logic.ts](../src/modules/codequest-core/logic.ts) 将 tier、分数及剧情 flag 记入 RpgPlayer 变量/单会话快照，checkpoint 使用 slot 0；答对节点标为 mastered。无独立知识点证据及跨章节学习记录。全局 sessionProgress 和 pack override 也限制多会话扩展，MVP 不引入多用户架构。 |
| P5/P6/E7/E9 | 部分 | [PuzzlePanel.vue](../src/gui/PuzzlePanel.vue) 提交 choiceId、显示反馈/提示；[logic.ts](../src/modules/codequest-core/logic.ts) 校验 pending puzzle 与 correctId 后设置解锁 flag；[schema.ts](../packages/content/schema.ts) 三种 puzzle type 都共享 choices/correctId。已有呈现/判分分工雏形，缺多级帮助、日语答案变体、学习证据及自由输入；[config.client.ts](../src/config/config.client.ts) Space/Enter 绑定 action，需实测 IME 冲突。 |
| P7/E3/E5 | 部分 | [schema.ts](../packages/content/schema.ts) 已有 ID、version、save.schemaVersion、引用验证；manifest 拒绝重复 event ID，[pack.ts](../src/modules/codequest-core/pack.ts) 按 ID 查找 puzzle/node。但 version 仅非空字符串，并未验证 semver；puzzle/node/choice 等 ID 并非全部强制唯一；缺知识点、内容修订兼容、教学授权与可达性等语言契约校验。CLI registry 从文件系统发现包，运行时 registry 与客户端模块仍静态注册。 |
| P7/E2/E6 | 部分 | [save.ts](../src/modules/codequest-core/save.ts) 基于 RPGJS LocalStorageSaveStorageStrategy，写入 cqPackId/cqSaveSchema，拒绝有不同 pack ID 的快照，并将 legacyMapIds 迁至 hub；未见一般版本分派、未知版本拒绝、独立学习快照或失败回滚。旧档缺 pack 元数据时按当前包补齐、迁移会写回原 slot；跨包共享 storage key 的覆盖风险需 fixture 验证。 |
| P8 | 部分 | PuzzlePanel 有 viewport 限制，README 主要描述键盘操作；[audio.ts](../src/gui/audio.ts) 为 Web Audio 提示音而非日语语音。触屏全流程、竖屏可用、真实 IME、语音不可用降级尚未证明。 |
| P9/E8/E10 | 已具备基础 | [authoring-pipeline.md](authoring-pipeline.md) 明确 playtime 无 LLM；[topic-from-source.mjs](../scripts/topic-from-source.mjs) 为模板式作者工具；[standalone.ts](../src/standalone.ts) 在客户端提供本地 server。静态路径不要求模型，但未运行断模测试，也未做完整秘密扫描。 |
| E11 | 部分 | [assets-licenses.md](assets-licenses.md) 记录已有图形来源和授权，README 区分未分发的商业素材；未来教材、语料及声音仍须单独审查，不把 MIT 代码许可视作全部素材许可。 |
| E12/E13 | 部分 | [package.json](../package.json)、[harness-check.ts](../scripts/harness-check.ts)、[product-contracts.test.mjs](../tests/product-contracts.test.mjs) 已有质量脚本、引用/地图/事件检查和确定性约束；CI 仅在 workflow-examples 中，并未启用。现有 [smoke-demo-e2e.mjs](../scripts/smoke-demo-e2e.mjs) 调用 __cqUnlockLessons；[client.ts](../src/modules/codequest-core/client.ts) 与 logic.ts 暴露 smoke-unlock，能直接置剧情 flag，不能作为真实学习闭环验收，发布前须隔离。未见日语判分、迁移与学习证据测试。 |

## 维护规则

实现 PR 标明涉及的 P/E/M 编号、现有机制复用、测试证据、兼容性影响及未验证事项。改变硬性约束须显式更新契约并解释取舍；不要仅为实现方便静默降低验收门槛。现有 [pack schema](pack-schema.md) 是当前 schema 的说明，而本文件是演进目标；待实现后同步更新。
