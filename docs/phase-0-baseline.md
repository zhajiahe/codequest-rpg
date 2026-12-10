# 阶段 0：工程基线验证记录

状态：已完成阶段 0 工程基线落地与收尾（PR #3 已合入 `main @ 5f20854`），已修复 GitHub 无 GPU Runner 上 E2E watchdog 偶发超时并于 [开发路线图](roadmap.md) 勾选阶段 0 退出。关联契约：**E12、E13、M9**。

> **声明**：阶段 0 仅验证既有工程基线与两个原示例（`go-basics`、`agentic-vs-genai`），**不声称已满足日语学习 RPG MVP（M1–M9）**。

## 1. 验证环境与命令

- **系统**：Ubuntu 24.04 (`Linux 6.6.159+ x86_64`, 8 vCPU, CPU-only 无头 Chromium)
- **运行时**：Node.js `v22.23.5` / npm `11.21.3` / Playwright Chromium `131.0.6778.33`
- **基线提交**：`main @ 698a586`

已实际执行的验证命令及结果：

| 命令 | 覆盖范围 | 结果 |
|---|---|---|
| `npm ci` | 依赖安装 + `postinstall`（`patch-tiled-changemap.mjs`） | PASS |
| `npm run maps:generate && git diff --exit-code -- src/tiled` | Tiled 地图确定性生成 | PASS |
| `npm run quality:check` | `assets:check`、`maps:audit`、`npm test`（9/9）、`harness:check`（两包）、`npm run build` | PASS |
| `npm run visual:check` | TitleScreen 3 视口布局回归（1024×576 / 1280×720 / 1600×900） | PASS |
| `npm run smoke:boot` | `go-basics` 启动与标题页 | PASS |
| `npm run smoke:hud` | 分班测验、目标 HUD 与靠近长老交互提示 | PASS |
| `npm run smoke:legacy-map` | `simplemap` 旧档迁移至 `gopher-village` + `nil-cave` 存档恢复 | PASS |
| `npm run smoke:agentic` | `agentic-vs-genai` 启动与标题页 | PASS |
| `npm run e2e:go-basics` | 真实玩家路径（无 `smoke-unlock`）：全 4 课、错答提示重试、中途重载 `Continue` 恢复、Boss 洞穴通关、fixture 恢复、跨包存档隔离 | PASS (`tier=easy`) |
| `npm run e2e:agentic` | 同上完整真实路径 | PASS (`tier=medium`) |
| `npm run e2e:prod-isolation` | 生产构建 `dist/` 静态扫描 + `vite preview` 运行时 `?unlockCave=1` / `__cqUnlockLessons` 隔离验证 | PASS |

## 2. 发现并修复的阻塞缺陷

1. **生产构建地图路径错位（`vite.config.ts`）**：`tiledMapFolderPlugin` 构建输出目录为 `assets/data`，而客户端 `provideTiledMap({ basePath: "map" })` 请求 `/map/*.tmx`，导致 `vite preview` 返回 SPA fallback `index.html` 并触发 `TiledParser.parseMap` 的 `Unexpected close tag` 崩溃；同时 `decodeMapAssetUrls` 仅挂载在 `configureServer` 未挂载到 `configurePreviewServer`。已改为 `buildOutputPath: 'map'` 并补齐 `configurePreviewServer`。
2. **CI 探测地址在 Linux Node 22 失败（`.github/workflows/quality.yml`）**：原示例工作流轮询 `http://127.0.0.1:5173`，但 Vite 在 Ubuntu + Node 22 默认绑定 `[::1]:5173` 导致 `Connection refused`。已启用正式 CI 工作流并改用 `http://localhost:5173`，纳入两包真实路径 E2E、生产隔离验证与失败诊断产物上传。
3. **分班测验后移动解锁与 `smoke:hud` 无头帧率问题（`logic.ts`、`scripts/smoke-hud.mjs`）**：`handlePlacementSubmit` 在关闭测验 GUI 并结束开场对话后显式调用 `unlockMovement(player)`；`smoke-hud.mjs` 改用强制点击聚焦画布与基于 `requestAnimationFrame` 的帧数校准行走，避免无头 CPU 软件 WebGL（约 5–12 FPS）下固定时长按键走不到目标。
4. **`smoke:legacy-map` 与现有标题页/存档键失配（`scripts/smoke-legacy-map.mjs`）**：原脚本仍使用旧键 `codequest-save`（实际为 `codequest-save-go-basics`）且未点击标题页 `New Quest` / `Continue`。已同步修复并纳入 CI。
5. **GitHub CPU Runner 上真实路径 E2E watchdog 阈值过紧（`scripts/e2e-real-path.mjs`、`.github/workflows/quality.yml`）**：PR #3 合入 `main` 后的 `push` CI（Run `#48472374644`）中，`e2e:go-basics` 在完成全部 4 课与 Boss 击败（`#32`）后 4 秒撞上硬编码的 `360s` watchdog 上限。已将默认单包 watchdog 放宽至 `600s`（支持 `CQ_E2E_WATCHDOG_MS` 覆盖）、在超时退出前尽量落盘诊断信息与截图，并将 CI job `timeout-minutes` 调整为 `30`。

## 3. 调试入口生产隔离策略（E12）

- 新增 [src/modules/codequest-core/debug.ts](../src/modules/codequest-core/debug.ts)，并在 `client.ts` 与 `logic.ts` 中使用静态字面量条件 `import.meta.env.DEV && import.meta.env.VITE_CODEQUEST_DEBUG_HOOKS === '1'` 门控 `smoke-unlock`、`window.__cqUnlockLessons` 与 `?unlockCave=1`。
- **生产构建（`npm run build`）**：即使构建环境误设 `VITE_CODEQUEST_DEBUG_HOOKS=1`，Vite 也会在编译期静态剔除全部调试入口代码（由 `tests/baseline-contracts.test.mjs` 与 `npm run e2e:prod-isolation` 双重校验）。
- **本地开发（`npm run dev`）**：默认关闭调试入口；仅在明确设置 `VITE_CODEQUEST_DEBUG_HOOKS=1` 时可供历史 QA 脚本（`smoke:cave`、`smoke:demo`）临时使用，且这些脚本不作为真实玩法验收依据。
- **只读观测边界**：`HudOverlay.vue` 仅在 `.cq-hud` DOM 暴露只读属性 `data-pack` / `data-map` / `data-x` / `data-y` / `data-tier`，不暴露答案、不提供任何状态写入口，仅用于 Coding Agent 与 Playwright 的闭环位置观测。

## 4. 脱敏存档 Fixtures 与失败诊断

- `tests/fixtures/saves/` 收录 3 份确定性脱敏存档 fixture（`go-basics-mid-quest.json`、`agentic-vs-genai-mid-quest.json`、`go-basics-legacy-simplemap.json`），由 `tests/baseline-contracts.test.mjs` 自动校验结构与无秘密/无个人数据。
- `scripts/e2e-real-path.mjs` 在失败时自动输出完整截图与结构化诊断 JSON（步骤轨迹、HUD 状态、控制台错误、页面错误、失败请求与存储键）至 `test-results/e2e/`，并在 CI 失败时自动上传为 Artifact。

## 5. 记录的非阻塞后续事项（阶段 0 不做过度重构）

- **历史辅助脚本**：`scripts/smoke-proximity.mjs` 仍早于 `TitleScreen.vue` 引入，未纳入 CI；`scripts/smoke-cave.mjs` 与 `scripts/smoke-demo-e2e.mjs` 依赖 `__cqUnlockLessons`（需在 dev 下显式加 `VITE_CODEQUEST_DEBUG_HOOKS=1`），已被 `e2e:go-basics` / `e2e:agentic` 取代为主门禁。
- **无头软件 WebGL 渲染耗时**：在无 GPU 的 Linux CI Runner 上，PixiJS 8 软件 WebGL 帧率约 12 FPS（800×450），两包完整真实路径 E2E 合计耗时约 7–9 分钟（单包 watchdog 默认 `600s`，CI `timeout-minutes: 30` 已留足余量）。
- **`smoke:legacy-map` 切换地图瞬态日志**：切图重载 `nil-cave` 时控制台偶发一条非致命 `TypeError: e is not iterable`（不影响地图加载与存档恢复，待后续 RPGJS/tiledmap 升级时统一观察）。
- **上游依赖与构建告警**：`npm ci` 报告上游依赖传递告警（26 advisories），`vite build` 存在 `@rpgjs/ui-css` `theme.css` 运行时解析提示与单 chunk > 500 kB 提示，均属既有上游现状，阶段 0 保持依赖稳定不强行升级。
