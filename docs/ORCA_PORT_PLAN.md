# Token Lens：Agy Powertools → Orca 插件移植方案

> 状态：分析完成，进入 P0 可行性验证
> 目标 Orca 版本：>= 1.4.310（本机 1.4.310）
> 原项目：<https://github.com/WhiteBr1ck/agy-powertools>（MIT）

## 1. 结论

1. **不能直接移植**。原插件是 Antigravity 的 CDP 注入器：通过 `--remote-debugging-port=0` 启动客户端，读取 `DevToolsActivePort`，用 `Page.addScriptToEvaluateOnNewDocument` / `Runtime.evaluate` 把 `native-host.mjs`、`native-ui.js`、`native-panels.js` 注入渲染进程，并依赖 Antigravity 的 React 组件名、protobuf schema、内部路由和 `modelQuotaApi`。Orca 插件是正式的 manifest + 沙箱 UI + 独立 Node worker 模型，没有可对接的注入层。
2. **业务逻辑可复用 60%~80%**：会话数据库解析、Token/缓存/成本聚合、额度曲线、外部子智能体、代理探测、AI 调用等纯逻辑可以迁移；UI、启动器、React 内部绑定、Antigravity 专属 API 必须重写或丢弃。
3. **推荐形态**：`trusted-worker` 插件 + 右侧 HTML 面板 + 状态栏 + 命令 + hooks + 可选 MCP server。
4. **差异化重点**：Orca 原生已有 “Stats & Usage”、状态栏用量、速率限制和账号管理。移植版应聚焦逐请求明细、缓存/TTFT/TPS、额度燃烧曲线、跨 Agent 统一视图、外部子智能体和守卫/遥测，而不是复刻“用量面板”。

## 2. 非目标

以下功能无法或不应移植，明确排除：

- 官方插件 API 不提供主聊天 DOM/CSS 注入；本方案通过独立 CDP 注入实现输入框流光、侧栏流光、紧凑排版、气泡着色与自定义 CSS（非官方，Orca 升级后可能失效）。3D 进度球、字体字重等尚未实现。
- 替换 Orca 的 React 组件、内部路由、右键菜单、拖拽建项目、粘贴转附件、Git 分支栏。
- 翻译 Orca 自身 UI 的 13 种语言（`languagePacks` 只服务插件自己的界面）。
- Antigravity 启动器、调试端口、冷启动重启、WSL/SSH 远端桥接。
- 插件自更新、启动器安装/卸载、社区伴生插件目录（Orca 插件系统接管）。
- Google 账号凭据保险库、Refresh Token 读写（安全与 ToS 风险）。
- 自动切号等高风险后台操作（可作为只读展示 + 手动命令，默认不启用）。

## 3. 原插件架构与复用度

| 层 | 代表文件 | 复用度 | 说明 |
| --- | --- | --- | --- |
| 数据解析 | `lib/database.mjs`、`lib/session-parser.mjs` | 高 80% | 解析 Antigravity conversation DB |
| 聚合/指标 | `lib/dashboard.mjs`、`lib/context.mjs`、`lib/cache.mjs`、`lib/pricing.mjs` | 高 85% | 请求、Token、缓存、成本、速度、模型分布 |
| 额度/账号 | `lib/quota.mjs`、`lib/accounts.mjs`、`lib/account-helpers.mjs` | 中低 30%~50% | 账号切换需改为只读/CLI |
| 外部子智能体 | `lib/external-agent.mjs`、`lib/external-wakeup.mjs`、`lib/codex-bridge.mjs`、`lib/claude-bridge.mjs`、`lib/ai-provider.mjs` | 高 70% | MCP 工具、后台 worker、Codex/Claude/直连 API |
| 代理 | `lib/proxy.mjs`、`lib/proxy-detect.mjs` | 中 60% | 用 `agent.launch.before` 注入环境变量 |
| 设置 | `lib/settings.mjs` | 中 50% | 改为 `contributes.settings` + worker storage |
| 注入层 | `lib/native-*.js`、`lib/native-host.mjs`、`lib/launcher.mjs`、`lib/relaunch-worker.mjs` | 极低 0%~10% | 不可移植 |
| 更新/伴生 | `lib/update-manager.mjs`、`lib/updates.mjs`、`lib/companion-mods.mjs` | 0% | Orca 自带 |
| 预览 | `lib/office-preview.mjs`、`lib/local-html-preview.mjs` | 中 40% | 可选 `customEditors` |
| AI 辅助 | `lib/translator.mjs`、`lib/prompt-enhancer.mjs`、`lib/intent-predictor.mjs`、`lib/conversation-title-translator.mjs` | 高 70% | 改为命令/面板，无 composer 注入 |

## 4. Orca 插件能力边界

### 可用

- 右侧栏面板：`contributes.panels`，`ui: "html"`（隔离网页，适合图表）或 `ui: "components"`（原生组件）。
- 命令/快捷键：`contributes.commands` + `keybindings`。
- 状态栏：`contributes.statusBarItems`（最多 8 个），worker 可 `statusBar.update`。
- 自定义编辑器：`contributes.customEditors`。
- 设置页：`contributes.settings`（最多 64 项）。
- 事件：`agent.status.changed`、`workspace.changed`、`workspace.created/removed`、`editor.typography.changed`。
- Hooks：`terminal.send`、`workspace.create.before/after`、`agent.launch.before`、`agent.prompt.before`、`agent.tool.before/after`、`editor.save.before`。
- MCP server：`contributes.mcpServers`（Orca >= 1.4.276）。
- 宿主 API：workspace/agent/terminal/automation/history/appearance 等。
- 存储/密钥：`storage:own`、`settings:own`、`secrets:own`。
- 通知/打开外部链接/另存为。

### 不可用

- 主聊天 UI 注入、宿主 CSS 覆盖、React 组件替换。
- 直接修改 Orca 数据库（只应只读）。
- 直接控制账号登录/切换（只能读 `orca account` 或用 CLI）。
- 插件 id 不能以 `orca-` 开头；publisher 由仓库 owner 推导。

## 5. 数据源（本机实测）

| 数据源 | 内容 |
| --- | --- |
| `%APPDATA%\orca\agent-session-domain.db` | `agent_session_records`（provider、model、workspace、lastTurn）、`journal_items`（逐轮 `contextUsage`） |
| `%APPDATA%\orca\agy-sessions\<hash>\conversations\*.db` | Antigravity 同构 conversation DB：`gen_metadata`、`steps`、`trajectory_metadata_blob` |
| `%APPDATA%\orca\orca-codex-usage.json` | Codex 用量桶 |
| `%APPDATA%\orca\orca-usage-readings.json` | 5h/周限额序列 |
| `%APPDATA%\orca\orca-stats.json` | 汇总统计 |
| `~/.claude/projects/**/*.jsonl`、`~/.codex/sessions/**` | Claude/Codex 原始会话 |

> `agy-sessions` 的 conversation DB 与 Antigravity 同构，原 `lib/database.mjs` 的 `gen_metadata` / `steps` / `trajectory_metadata_blob` 查询可直接复用。

## 6. 目标架构

### 6.1 插件 manifest

```json
{
  "manifestVersion": 2,
  "id": "agy-powertools",
  "name": "Token Lens",
  "version": "0.1.0",
  "execution": "trusted-worker",
  "pluginApi": 1,
  "main": "src/worker.ts",
  "engines": { "orca": ">=1.4.310" },
  "contributes": {
    "panels": [
      {
        "id": "dashboard",
        "title": "Token Lens",
        "icon": "gauge",
        "entry": "panels/dashboard/index.html",
        "ui": "html"
      }
    ],
    "commands": [
      { "id": "dashboard.summary", "title": "Token Lens: 显示用量摘要" }
    ],
    "statusBarItems": [
      { "id": "quota", "text": "Tok --", "icon": "gauge", "command": "dashboard.summary" }
    ],
    "settings": [
      {
        "key": "refreshSeconds",
        "title": "刷新间隔（秒）",
        "type": "integer",
        "default": 15,
        "minimum": 5,
        "maximum": 300
      },
      {
        "key": "language",
        "title": "语言",
        "type": "string",
        "default": "auto",
        "enum": ["auto", "zh-CN", "en"]
      },
      {
        "key": "currency",
        "title": "显示币种",
        "type": "string",
        "default": "USD",
        "enum": ["USD", "CNY"]
      },
      {
        "key": "usdToCny",
        "title": "USD → CNY 汇率",
        "type": "number",
        "default": 7.2,
        "minimum": 0.01,
        "maximum": 100
      }
    ]
  },
  "capabilities": [
    { "kind": "storage:own" },
    { "kind": "settings:own" }
  ]
}
```

### 6.2 目录结构

```text
orca-plugin/
  orca-plugin.json
  tsconfig.json
  .gitignore
  README.md
  src/
    protocol.ts        # 面板 <-> worker 请求类型
    worker.ts          # activate：RPC、状态栏、刷新定时器
    data/
      orca-db.ts       # 读取 agent-session-domain.db
      antigravity-db.ts# 读取 agy-sessions conversation DB
    metrics/
      aggregate.ts     # 请求/Token/缓存/成本聚合
      pricing.ts       # 已知模型单价与费用估算
    vendor/            # 从 agy-powertools 复制的 Antigravity DB 解析器（MIT）
  panels/
    dashboard/
      index.html       # HTML 面板
  test/
    worker.test.ts     # orca plugin test
```

### 6.3 数据流

```text
HTML 面板 --window.orca.plugin.request('dashboard.snapshot')--> worker
worker --node:sqlite 只读--> agent-session-domain.db / agy-sessions
worker --orca.panels.handle 返回 JSON--> 面板渲染
worker --statusBar.update--> Orca 状态栏
worker --hooks/events--> 增量遥测（P4）
```

## 7. 功能映射矩阵

| 原功能 | 结论 | 说明 |
| --- | --- | --- |
| 请求明细、Token、缓存命中、成本、TTFT/TPS | 复用+适配 | 复用 `dashboard.mjs`、`pricing.mjs`、`context.mjs` |
| 上下文拆解、窗口占用、压缩次数 | 复用+适配 | 读 `journal_items.contextUsage` |
| 5h/周限额、燃烧曲线、7 天节奏 | 重写 UI | 读 `orca-usage-readings.json` + CLI 额度 |
| 多账号切换、额度归属 | 降级 | 只读展示 + 手动 CLI，默认不自动切号 |
| 免 TUN 代理 | 适配 | `agent.launch.before` 注入代理环境变量 |
| 外部子智能体 | 复用+适配 | MCP server + worker runtime |
| 思维翻译/标题翻译/意图预测/提示词增强 | 适配 | 命令/面板，无 composer 注入 |
| 会话分支/原位编辑/导出 | 部分 | 导出 Markdown 可做；分支/编辑受 API 限制 |
| 13 语言 UI 翻译 | 不可移植 | 插件自身可做中英双语 |
| 紧凑排版/主题/动效 | 不可移植 | 无法改宿主样式 |
| Office/HTML 预览 | 可选 | `customEditors` |
| 多设备同步/WebDAV | 后置 | worker 可实现，非核心 |
| SSH/WSL | 不可移植 | Orca 原生支持 |
| 安装/更新/启动器 | 不可移植 | Orca 插件系统接管 |
| 安全监控/自动放行 | 适配 | hooks 守卫 |

## 8. 分阶段计划

| 阶段 | 内容 | 预估 |
| --- | --- | --- |
| P0 可行性验证 | worker 读 `agent-session-domain.db`、HTML 面板、状态栏、`orca plugin validate` | 1~2 天 |
| P1 遥测 MVP | 数据适配 + 聚合 + Dashboard（概览/请求/模型/工作区）+ 状态栏 + 设置 + 中英 i18n | 1~2 周（已完成） |
| P2 额度与账号 | 5h/周限额、燃烧曲线、账号只读面板、手动切换命令 | 1 周 |
| P3 外部子智能体 | 迁移 external-agent/codex/claude/ai-provider，MCP + 面板 + 唤醒 | 2~3 周 |
| P4 守卫/自动化 | tool 审计、terminal 守卫、通知、定时报表 | 1 周 |
| P5 可选预览/同步 | Office/HTML 编辑器、WebDAV、多设备汇总 | 2~4 周 |
| P6 发布 | `orca plugin test` / `validate` / `inspect`、文档、marketplace | 1 周 |

## 9. 风险

| 风险 | 缓解 |
| --- | --- |
| Orca DB schema 非公开、可能变化 | schema 探测 + 版本适配 + fixture 测试 |
| 139MB DB + WAL 读取性能 | 只读连接、`busy_timeout`、增量查询、worker 缓存 |
| worker 的 `node:sqlite` 可用性 | P0 实测；失败用 sql.js/WASM 或子进程 |
| MCP 贡献点命令/路径解析 | P0 最小 MCP 插件验证 |
| 与 Orca 原生用量功能重叠 | 差异化：逐请求、缓存/TTFT/TPS、跨 Agent、外部子智能体 |
| 插件 id/publisher 规则 | 不用 `orca-` 前缀，publisher 与仓库 owner 一致 |
| 安全与同意 | 最小 capabilities、只读、脱敏、无凭据、审计日志 |

## 10. 验收标准（P1）

- `orca plugin validate ./orca-plugin` 通过。
- `orca plugin test ./orca-plugin` 全部通过。
- 面板可按时间范围 / Provider / 模型 / 工作区 / 搜索过滤，并展示概览、每日柱状图、分布和请求表。
- Antigravity conversation DB 与 Orca journal 合并时不重复计入 Antigravity 轮次。
- 状态栏显示 `Tok <tokens>` 并在刷新后更新；注入器连接状态只在状态栏显示。
- 中英双语可切换（`auto` 跟随 Orca locale）。
- 只读打开所有数据库，不修改 Orca 数据库，不读取任何凭据/密钥文件（只写插件自己的配置目录）。

## 11. 决策记录

- 插件 id：`agy-powertools`（不使用 `orca-` 前缀）。
- 插件显示名：`Token Lens`（中性描述名，不借用 Orca/Stably 或其他品牌；id 保持 `agy-powertools` 不变）。
- 执行档位：`trusted-worker`（需要 Node/SQLite/子进程/MCP/hooks）。
- 面板 UI：HTML 隔离 frame（图表能力优先），不引入 React 构建链。
- 数据访问：只读；不写入 Orca 数据库；不读取凭据。
- 数据源：Antigravity 优先用 `agy-sessions` conversation DB，缺失时回退到 Orca journal；其他 Provider 用 Orca journal。
- 费用：只对已知模型估算；未知模型显示 `—`，不猜价。
- P0/P1 只做数据读取 + 面板 + 状态栏 + 筛选/导出，不做外部子智能体/代理/账号切换。

## 12. P0/P1 完成记录（2026-12-15）

已新增 `orca-plugin/`：manifest v2、`trusted-worker`、HTML 面板、状态栏、命令、设置。

### P0

- 只读读取 `%APPDATA%\orca\agent-session-domain.db`，从 `journal_items.contextUsage` 聚合逐轮 Token。
- 会话 Provider/模型来自 `agent_session_records`；Antigravity 模型名从 `providerHandleChain[].handle.resumeCursor` 解析。
- 状态栏显示 `Tok <总 Token>`，按设置间隔刷新；命令 `dashboard.summary` 输出一行摘要。
- 面板包含概览卡片、Provider/模型分布、最近轮次表格。

### P1

- 新增 `src/data/antigravity-db.ts`，只读解析 `%APPDATA%\orca\agy-sessions\<account>\conversations\*.db`（`gen_metadata` / `steps`），提供逐请求 input / cache / output / 时长 / TTFT 数据。
- 新增 `src/metrics/aggregate.ts` 与 `pricing.ts`：时间范围 / Provider / 模型 / 工作区 / 搜索过滤，缓存命中率、平均 TPS、已知模型费用、每日序列。
- 面板新增筛选栏、每日 Token 柱状图、工作区分布、请求明细表、中英双语、币种/汇率设置。
- 数据层按数据库 + WAL 文件戳缓存 10 秒，避免状态栏与面板重复扫描 139MB DB。
- 从 agy-powertools 复制 `database.mjs` / `protobuf.mjs` 到 `src/vendor/`（MIT，见 `NOTICE.md`）。

### 验证结果

- `orca plugin validate .\orca-plugin` → ok
- `orca plugin test .\orca-plugin` → 全部通过（数量以命令输出为准）
- `orca plugin dev load .\orca-plugin --approve <fingerprint>` → running
- `orca plugin shot local.agy-powertools --panel dashboard` → 正常渲染，`errors: []`
- `orca plugin shot local.agy-powertools --status-bar` → 显示 `Tok 327.6M`，`errors: []`
- 当前数据快照：1,331 请求 / 49 会话 / 20,861 journal / 327.6M Token / 95.4% 缓存命中 / 65.5 tok/s / 已知模型费用 $103.35

常用命令：

```sh
orca plugin dev reload .\orca-plugin
orca plugin dev unload .\orca-plugin
orca plugin logs local.agy-powertools
```

后续：P2 接入 5h/周限额与燃烧曲线、账号只读面板；P3 迁移外部子智能体。

## 13. 界面增强（P1.5，2026-12-15）

按“1、2、3 都要做”落地为三层：

### 13.1 官方主题包

- 新增 `themes/powertools-graphite.json`（深色）、`themes/powertools-paper.json`（浅色），显示名为 `Token Lens 石墨（深色）` / `Token Lens 纸张（浅色）`。
- 新增 `terminal/powertools-graphite.json`、`terminal/powertools-paper.json` 终端配色。
- 在 `orca-plugin.json` 的 `contributes.themes` / `contributes.terminalThemes` 中注册。
- 用户在 设置 → 外观 → 主题 中选择；不需要重启，也不需要注入。

### 13.2 官方面板重做

- 只保留一个 `Token Lens` 面板，六个页签：
  - `概览`：卡片、每日柱状图（含 30 天合计）、Provider/模型/工作区分布。
  - `请求`：搜索/筛选、详情抽屉、复制 JSON、分页（最多 200 条）。
  - `模型`：模型统计表。
  - `工作区`：工作区统计表。
  - `设置`：五组可调项 + 搜索 + 分组重置 + JSON 导入导出：
    - 输入框流光：触发方式可选“输入内容时 / 聚焦输入框时 / 一直显示 / Agent 工作时”；6 配色、0.25x–2x 速度、1–4px 粗细、空闲淡出。
    - 皮肤库：8 套内置纹理（`skins.json`：霜蓝 / 纸纹 / 晨雾 / 樱粉 / 极光 / 石墨 / 深海 / 暮色）+ 自定义图片；遮罩 0–90%，面板内压缩并本地保存。
    - 侧栏流光：底部扫光 / 内发光脉冲 / 外发光脉冲 3 种样式、6 配色；作用在运行中的标签页与当前活动工作区卡片（`data-worktree-card-active`）上，等待琥珀色。
    - 紧凑排版：字号 12–18px、行高 1.2–1.8、字重 300–700、代码字号 10–16px、消息间距 0–12px、段落间距 0–0.6em。
    - 用户气泡：7 预设 + 自定义颜色、0–100% 不透明度、描边开关、链接/代码对比度。
  - `关于`：版本、插件 ID、选择器基准与 `db` / `selectors` / `missing` 诊断。
  - 面板视觉系统位于 `panels/dashboard/visual.css`，跟随 Orca 明暗主题。
- 移除独立的旧 `Powertools UI` 面板，只保留 `Token Lens`，避免右侧栏出现两个插件入口。
- 状态栏 `Token` 显示总 Token，`界面` 显示注入器连接状态；`ui.get` / `ui.set` / `ui.toggleCompact` 由 worker 处理并写入 `%APPDATA%\orca\agy-powertools\ui-config.json`。

### 13.3 主界面注入（非官方 CDP）

- 新增 `tools/ui-inject.mjs`：读取 `DevToolsActivePort`，连接 Orca 主渲染页，注入 `tools/powertools-ui.css` + 自定义 CSS。
- 支持 `--watch` / `--once` / `--remove` / `--status` / `--launch` / `--restart`。
- 通过 `Page.addScriptToEvaluateOnNewDocument` + `localStorage` 在重载后恢复；`--remove` 清空 localStorage 并删除样式。
- 选择器基于 Orca 1.4.310 源码：`data-native-chat-transcript-column`、`data-native-chat-message-author="user"`、`data-native-chat-working="true"`、`data-worktree-card-surface`、`data-status-glyph-ink="working"`。
- 只在 `127.0.0.1` 调试端口上工作，不发送任何网络数据。

### 验证

- `orca plugin validate .\orca-plugin` → ok（1 个面板、2 个命令、2 个主题、2 个终端主题、2 个状态栏项）。
- `orca plugin test .\orca-plugin` → 全部通过（数量以命令输出为准）。
- 通过补丁快捷方式重启后，注入器状态应为 `connected: true`、`targets: 1`；若 Orca 冷启动 2 分钟内没有调试端口，插件会自动带参数重启一次；运行超过 2 分钟仍无端口时状态为 `connected: false`，四个效果都不会出现。
- 实时 DOM 验证：
  - `data-powertools-*` 属性存在，`data-powertools-compact="on"`。
  - 用户气泡 `border-radius: 14px` / `max-width: 88%` / 蓝色渐变与描边。
  - 输入框卡片 `contain: layout style`、`conic-gradient` + `pt-spin` + 外发光。
  - 运行中标签页 `box-shadow` 蓝色描边 + `pt-pulse`。
  - 转录列 `gap: 6px`，`--chat-prose-line-height: 1.35`。
- `--remove` 后样式与属性全部移除。
- 面板只有一个 `Token Lens`，六个页签均为中文；注入器连接状态只在状态栏的 `界面` 项显示。

### 启动方式（重要）

主界面注入要求 Orca 每次都以 `--remote-debugging-port=0` 启动；正常双击启动的 Orca 没有调试端口，四个效果都不会出现，但 **Orca 不会因此退出**。已做：

- 备份并修改 **桌面 `Orca.lnk`** 和开始菜单 `Orca.lnk`，追加 `--remote-debugging-port=0`；备份为 `Orca.lnk.powertools-backup`。
- 已删除所有 `Orca (Powertools)` 快捷方式和启动项；登录不再自动启动 Orca，之后只用普通 Orca 图标。
- 注入器改为 **插件 worker 内部线程**：不打开独立终端。Orca 冷启动 2 分钟内若没有调试端口，插件会自动带 `--remote-debugging-port=0` 后台重启一次（当前窗口会关闭；仅一次，10 分钟内不重试）；运行超过 2 分钟的 Orca 不会被自动重启，状态栏 `界面` 显示未连接。
- 本机任务栏没有 Orca 固定项；以后重新固定时固定普通 `Orca`（已带参数）。

### 风险

- 非官方注入依赖 Orca 的 renderer 属性；Orca 升级后可能失效，只需更新 `tools/powertools-ui.css`。
- 手动 `--restart` 会关闭 Orca 与所有运行中的 Agent；仅在用户明确准备好时执行。worker 线程只会在 Orca 冷启动 2 分钟内且没有调试端口时自动重启一次（有 10 分钟冷却标记），不会在运行较久的会话上触发。
- 调试端口仅绑定 localhost；不要把端口暴露到局域网。
- Orca 自动更新可能重写快捷方式；更新后如效果消失，重新给桌面/开始菜单 `Orca.lnk` 追加调试端口。

## 14. 显示名与图表改进（2026-12-15）

- **显示名**：Orca 插件改名为 `Token Lens`（中性描述名，不借用 Orca/Stably 或其他品牌）；插件 id 仍为 `agy-powertools`，数据目录 `%APPDATA%\orca\agy-powertools` 与命令 key 保持不变。manifest、面板标题/页头、命令、状态栏 tooltip、主题/终端主题名称、README 与本方案中的 Orca 端口均已同步；上游 `Agy Powertools` 仅在移植来源与 MIT 归属处保留。
- **30 天热力图**（后续已在第 15 节移除，保留为当时记录）：固定 10 列 × 3 行的 30 天网格，格子直接显示日号；独立绿色色阶（不再依赖主题 accent），明暗两套 `--ptv-heat-*`；补齐 6 级图例、悬停/聚焦明细行、今日描边、空数据占位和窄面板（≤300px 六列）适配。
- **每日 Token**：按最近 30 个自然日补零成连续时间线；新增 Y 轴刻度与网格线、X 轴日期标签、悬停/聚焦柱形明细、柱形渐变与横向命中区；图表按面板实测宽度生成 viewBox，文字保持可读字号并随 `ResizeObserver` 重绘。数据聚合与筛选语义不变。
- **验证**：`orca plugin validate ./orca-plugin` → ok；`orca plugin test ./orca-plugin` → 全部通过（数量以命令输出为准）；`orca plugin shot local.agy-powertools --panel dashboard --theme dark --width 420/760` → `errors: []`。亮色主题另用 Orca 亮色 CSS 变量在无头 Chrome 中渲染 `preview-light.png` / `preview-light-narrow.png` 复核（截图位于 `orca-plugin/.orca/shots/`，该目录已 gitignore）。

## 15. 面板收敛与 UI P2（2026-12-15）

这一轮只改 `panels/dashboard/**`、README 与本方案，不动 worker/data/metrics。

- **D1 去重**：只保留每日 Token 柱状图；删除 30 天热力图的标记、渲染、样式、i18n 与 `--ptv-heat-*`，因此“30 天合计”只剩柱状图标题处一处。
- **D2 去重**：Provider/模型/工作区分布只在概览保留一份；模型/工作区页签只保留表格。
- **D3 状态单一来源**：删除设置页与关于页的注入器状态卡，连接状态只在 Orca 状态栏 `界面` 项显示；关于页同时展示 `db` / `selectors` / `missing` 诊断。
- **D4 CSV 移除**：删除两个导出按钮、`exportCsv`/`csvCell`、文件保存调用与全部 CSV i18n/README 文案；产品不再有 CSV 导出。
- **D5 汇总与时间**：卡片收敛为 8 项核心指标并成为唯一汇总位置；删除页脚、分页总数、副标题刷新时间与原始 range key，更新时间只保留在筛选栏 `#loadState`。
- **D6 元数据单源**：关于页版本/ID/发布者/最低 Orca/选择器基准从面板内单一 `PLUGIN_META` 对象渲染；manifest 仍是发布来源，README 指向 manifest 而不是复制设置表。
- **D7 清理**：删除未使用 i18n key，`data-i18n` 兜底与 `MESSAGES` 由面板契约测试校验；README 设置表改为指向 manifest。
- **样式单源**：删除 `index.html` 内联 `<style>`（约 970 行），所有组件样式合并进 `visual.css`；统一 `--ptv-accent → --orca-primary`；修复 `.notice` 层级（55，高于抽屉 41）与页签滚动/换行可发现性。
- **交互修复**：进行中的加载遇到筛选变化会排队并最新优先；`auto` 语言读取 `window.orca.locale`；柱状图改为 roving tabindex（一个 Tab 停靠点，方向键移动）；窄面板隐藏次要列并让页签换行；清除自定义皮肤会同时关闭 `composerSkin`；隐藏视图懒渲染；防抖保存合并多个 patch。
- **验证**：`orca plugin validate ./orca-plugin` → ok；`orca plugin test ./orca-plugin` → 全部通过（含新增 `src/ui/panel-contract.test.mjs`）。

## 16. 遥测接线与守卫页签（D1，2026-12-15）

这一轮只改 `panels/dashboard/**`、README、本方案与 `src/ui/panel-contract.test.mjs`；数据/协议/worker/hooks/manifest 由其他 worker 拥有。

### 16.1 概览接入 Task A 字段

- **速度与首字**：平均/峰值 TPS、TTFT 平均 / P50 / P90 / 最近、流式请求数（`totals.avgTps/peakTps/avgTtftMs/p50TtftMs/p90TtftMs/lastTtftMs/ttftCount/streamedRequests`）。
- **上下文**：`snapshot.context` 的 `usedTokens/windowTokens/occupancy/compactions/samples/updatedAt`，占用率用进度条；`occupancy > 1` 保留并标记“超过窗口容量”（不隐藏 Orca 上报的 105%）。
- **速度曲线**：`snapshot.speedSeries`（最多 120 点，旧 → 新），按索引绘制折线与面积；只绘制 `tps` 非 null 的点，标题给出峰值/平均。
- **截断提示**：`truncated === true` 或 `loadedTurns >= turnLimit` 时在卡片下方显示“仅载入最近 n / limit 轮”。
- 每日 Token 柱状图、三组分布、8 张汇总卡片保持不变，没有新增第二套汇总/分布。

### 16.2 请求表与详情

- 请求表新增 `TTFT`、`流式`、`上下文` 列；`tok/s` 单元格的 tooltip 给出 `tpsMode` 与 `wholeTps`。
- `hasUsage === false` 的 journal `report` 轮次：输入/缓存读/输出/TPS/费用/缓存命中显示 `—`（零值占位符不展示为 0），行加 `is-report` 类与提示；上下文字段仍展示。
- 详情抽屉新增：用量记录状态、TTFT、流式耗时、整体 TPS、速率口径、上下文已用/窗口/占用率、压缩后标记。

### 16.3 模型表

- 缓存命中改用 `ModelStat.cacheHitRate`，tooltip 给出 `cacheReadTokens / cacheBaseTokens`；删除 `modelCacheStats(snapshot.requests)`，不再从最近 200 行推导。
- 同时展示 `avgTps/peakTps/p50TtftMs/contextOccupancy/compactions`；null 一律 `—`。

### 16.4 守卫页签（前端）

- 新页签 `守卫`，不在 `DATA_TABS`；`GUARD_TABS = ['guard']`，`switchTab` / `refresh` / `restartTimer` / `visibilitychange` / 设置变更都有独立分支，切换时才请求。
- 只读守卫状态：`guard.status` 的 `settings.guardMode` + R1/R2/R3 规则；后端未就绪时回退到面板设置 `guardMode/guardShell/guardSecrets/terminalGuard`。
- 阶段时间线：`phases.snapshot.terminals`，每个终端最近 20 个阶段块（prompt/working/tool/blocked/waiting/done/guard-deny）。
- 审计表：`audit.list`（只传 `limit`，前端对返回的最近 N 条做决策/来源/搜索过滤与每页 100 条分页）；`audit-not-found` / `audit-empty` 视为正常空态，`audit-unreadable` 与 RPC 失败才是错误态；显示 `writeError` 与 `dropped`。
- 清空：二次确认后 `audit.clear`，随后重读；页面不写入审计文件。
- 三个接口独立 try/catch：全部失败显示“守卫后端尚未就绪”，部分失败显示“部分守卫接口暂不可用”，不会阻塞数据页签。

### 16.5 验证与遗留

- `orca plugin validate ./orca-plugin` → ok（面板、命令、hooks、主题、状态栏项均通过 manifest 校验）。
- `orca plugin test ./orca-plugin` → 93 项中 91 通过；2 项失败在 hooks worker 的 `src/hooks/audit.test.ts`（ENOENT fixture 目录）与 `src/hooks/guard.test.ts`（`Remove-Item -Recurse -Force C:\` 未命中），不在本轮文件内。
- `orca plugin dev reload ./orca-plugin --approve <fingerprint>` → running；manifest 新增 hooks 后需要重新批准。
- `orca plugin shot local.agy-powertools --panel dashboard --theme dark --width 420` → `settled:true`、`errors:[]`；Orca 窗口可见时 `themeApplied:false`，浅色截图仍按当前主题绘制（与 Task B 相同的限制）。
- 面板接口按最终 `protocol.ts` 对齐：`audit.list` 只接收 `limit/kind/decision`，搜索与来源过滤在面板内完成；若后端以后把过滤下推到 worker，面板无需改动（客户端过滤是幂等的）。
