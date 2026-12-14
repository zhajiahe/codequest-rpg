# 阶段 2：核心领域与独立存档验证记录

状态：**已完成阶段 2 核心领域边界、独立学习档案、声明式内容 Schema 与容错迁移引擎实现及全量自动化验证，待人工审查与 PR 合入后由产品负责人决定阶段 2 退出。**

关联契约：**E1–E7、M2、M6、M7**。基线：`main @ 12e6223`（阶段 1 代码已合入，阶段 1 人工试玩记录仍由 [阶段 1 文档](phase-1-prototype.md) 独立跟踪）。

> **诚实声明**：阶段 2 聚焦课程领域 Schema、教学判分与游戏规则边界、独立学习持久化、以及 copy-before-commit 存档迁移与故障恢复；**不声称已满足阶段 3 日语 IME / 语音 / 自由输入（M3、M4）或完整 N5 MVP（M5、M9）**。按 [开发路线图](roadmap.md) 规范，未在合并前提前勾选路线图阶段完成框。

---

## 1. 领域边界与单向数据流（E1 / E2 / E7）

严格区分四个逻辑层，且由静态单测守卫禁止反向依赖：

1. **课程与冒险声明式 Schema**（[packages/content/domain-schema.ts](../packages/content/domain-schema.ts)、[situational-schema.ts](../packages/content/situational-schema.ts)）：
   - 显式分离包内容版本 `version`（Semver）与存档结构版本 `save.schemaVersion`（E5）。
   - 定义 `KnowledgePointSchema`（含 `prerequisites`、`revision`、`status`、`replacedBy`）、`ActivityDefinitionSchema`（可复用的 `contextual-choice` 与 `shop-transaction`）、`QuestDefinitionSchema`（`main` / `side` / `review`、`prerequisites`、`oneTimeRewardId`、`repeatable`）以及 `ContentCompatibilitySchema`（`retiredIds`、`idAliases`、`revisions`）。
   - `validatePrerequisiteGraph` 自动拒绝自依赖、悬空前置、循环依赖与不可达节点；Zod `.superRefine` 拒绝重复 ID、非 Semver 版本、已退役 ID 重用与错误算术不变量。
2. **纯教学判分引擎**（[src/modules/codequest-core/pedagogy.ts](../src/modules/codequest-core/pedagogy.ts)）：
   - **零游戏状态/地图/奖励/RPGJS 依赖**。
   - `gradeChoiceActivity` / `gradeShopActivity` 忽略任何客户端伪造字段，按已审核规则判分并输出区分 `exposure` / `assisted_correct` / `independent_correct` / `incorrect` 的 `LearningEvidenceDraft`（带确定性 `dedupeKey`）。
3. **独立学习档案与持久化**（[src/modules/codequest-core/learning-profile.ts](../src/modules/codequest-core/learning-profile.ts)）：
   - 使用独立存储键 `codequest-learning-profile`（`LearningProfileStore`，`schemaVersion: 1`），按知识点、能力维度（`vocab / grammar / reading / listening / expression / pragmatics`）与证据日志持久化。
   - **单次答对不会自动标为掌握**（P3）；开始新游戏或重玩仅重置游戏进度，**不清空学习历史**（M2）。
   - `reconcileProfileWithPackCompatibility` 在包版本修订时保留历史 `evidenceLog`，仅将受影响且 `lastActivityRevision < rev.revision` 的知识点标记 `needsReevaluation = true`。
4. **纯游戏规则层**（[src/modules/codequest-core/situational-rules.ts](../src/modules/codequest-core/situational-rules.ts)）：
   - 仅保留 v2 `GameProgressState`（不再内嵌学习记录）。
   - 通过递增 `activityInstanceId` 发行与 `consumedActivityInstanceIds` 防重放，拒绝过期/重复提交与未授权动作。
   - 通过 `claimedRewardIds` 保证一次性奖励幂等；`review` 任务（如健司爷爷处的 `quest.sakura.village-review`）复用既有活动 `act.sakura.change-check`（E1），完成后记录普通练习证据（无提示答对为 `independent_correct`），不因回访自动计为间隔复习，也不回滚主线或重复发 `さくらもち`。保留已有 `spaced_recall` 格式的存档读取兼容；新的间隔证据待阶段 5 验证时间条件后再写入。

---

## 2. 存档分离、旧档迁移与故障恢复（E6 / M6）

统一迁移引擎 [src/modules/codequest-core/save-migration.ts](../src/modules/codequest-core/save-migration.ts) 与 [save.ts](../src/modules/codequest-core/save.ts) 提供以下保证：

- **存档键分离**：`jp-sakura-village` 升级为 `packKind: "japanese-rpg"`（`2.0.0`、`save.schemaVersion: 2`），主存档键迁移至 `codequest-save-jp-sakura-village`，兼容读取旧键 `codequest-prototype-save-jp-sakura-village` 并无损导入 v1 学习观察。
- **Copy-Before-Commit**：`migrateSaveSlotCopy` 与 `loadAndMigrateSaveFromStorage` 仅在深拷贝上校验并转换；先验证拷贝并提交学习档案，再提交主存档。
- **异常与故障保护**：
  - **损坏 JSON / 非法结构**：拒绝加载并原样保留原始 `localStorage` 字节。
  - **未知未来版本**（`cqSaveSchema > pack.save.schemaVersion`、`cq_situational_state.schemaVersion > 2` 或 `learningProfile.schemaVersion > 1`）：拒绝覆盖读取，原样保留原始存档并在标题页给出清晰提示。
  - **写入失败（`QuotaExceededError`）**：回滚已写入的关联键并保留原旧档，修复后重试幂等且不重复写入证据或奖励。
  - **经典包回归兼容**：保留 `go-basics`（含 `simplemap` → `gopher-village` 迁移）与 `agentic-vs-genai` 全量行为。

---

## 3. 声明式扩展验证（E4 / M7）

- `jp-sakura-village` 新增复习任务 `quest.sakura.village-review` 与方位/存在句复习活动 `act.sakura.direction-review`，并复用主线活动 `act.sakura.change-check`，全程由声明式配置驱动。
- 单测 `tests/phase2-domain-save.test.ts` 在不改动任何引擎规则文件的前提下，向包配置动态注入一条全新支线任务 `quest.sakura.tea-side`（含前置依赖、一次性奖励与可重复游玩），验证可解锁、可完成且一次性奖励仅发放一次。

---

## 4. 实际验证命令与结果（Colab Ubuntu 24.04）

| 命令 | 覆盖范围 | 实际结果 |
|---|---|---|
| `npm run maps:generate && git diff --exit-code -- src/tiled` | 8 张 Tiled 地图确定性生成 | PASS |
| `npm run quality:check` | `assets:check`、`maps:audit`（8 图）、`npm test`（20/20 PASS，含 `phase2-domain-save.test.ts` 与 `situational-prototype.test.ts`）、三包 `harness:check`（均 0 warning）、`npm run build` | PASS |
| `npm run visual:check` | 标题页 3 视口视觉回归（1024×576 / 1280×720 / 1600×900） | PASS |
| `npm run smoke:boot` / `smoke:hud` / `smoke:legacy-map` / `smoke:agentic` | 原两包启动、HUD、旧图迁移冒烟 | PASS |
| `npm run e2e:go-basics` & `npm run e2e:agentic` | 原两包真实玩家全路径 E2E | PASS |
| `npm run e2e:sakura` | 樱花村桌面 31 步 + 移动端 `390×844` 触屏真实路径 E2E | PASS |
| `npm run e2e:phase2` | 浏览器真实路径：v1 夹具迁移、健司回访复习（练习证据不回滚剧情）、新游戏保留学习档案、未来版本与坏档原样保留 | PASS |
| `npm run e2e:prod-isolation` | 生产构建 `dist/` 静态扫描与运行时调试隔离 | PASS |

---

## 5. 新增 / 更新夹具清单（均已脱敏，无密钥或 PII）

- [tests/fixtures/saves/jp-sakura-village-v1-mid-quest.json](../tests/fixtures/saves/jp-sakura-village-v1-mid-quest.json)：阶段 1 v1 途中存档夹具
- [tests/fixtures/saves/jp-sakura-village-v1-completed.json](../tests/fixtures/saves/jp-sakura-village-v1-completed.json)：阶段 1 v1 通关存档夹具
- [tests/fixtures/learning/profile-v1.json](../tests/fixtures/learning/profile-v1.json)：独立学习档案 v1 夹具
