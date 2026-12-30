# FX for Orca

<div align="center">
  <p><strong>面向 Orca 的本地用量遥测、请求统计、守卫审计与主题插件</strong></p>
  <p>
    <a href="RELEASE.md"><img src="https://img.shields.io/badge/version-0.3.0-2563eb" height="20" alt="Version 0.3.0" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/github/license/NULL-mat/orca-fx?label=License&color=16a34a" height="20" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Orca-%3E%3D1.4.310-0f172a" height="20" alt="Orca >= 1.4.310" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22.13-339933" height="20" alt="Node.js >= 22.13" />
  </p>
</div>

> **项目说明**：插件显示名为 **FX for Orca**，公开仓库为 `NULL-mat/orca-fx`。由 **NULL-mat** 开发与维护；第三方组件、版权与 MIT 许可见 [NOTICE.md](NOTICE.md) 与 [LICENSE](LICENSE)。

FX for Orca 的社区市场版本只使用 Orca 支持的扩展点：侧栏面板、状态栏、命令、主题、终端主题与 hooks。主界面动态特效不属于这个版本。

## 功能

- 右侧栏 `FX for Orca` 面板：请求数、会话/轮次/工作区、Token 汇总、估算费用、缓存命中率、平均/峰值 tok/s、TTFT（平均 / P50 / P90 / 最近）、速度曲线、上下文占用与压缩次数。
- 筛选：时间范围（全部 / 今天 / 24 小时 / 7 天 / 30 天）、Provider、模型、工作区、全文搜索和真实会话范围。
- 每日 Token 柱状图（含 30 天合计），按 Provider / 模型 / 工作区分布，最近请求明细表（逐行 TTFT / 流式耗时 / TPS 口径 / 上下文 / 压缩标记）。
- `守卫` 页签：Agent 运行中心、真实事件拓扑与执行时间线、安全中心、审计事件表（决策/来源过滤、搜索、分页、清空）。
- 状态栏 `Token <总 Token>`，按设置间隔刷新；不绑定命令，点击不会执行插件命令。可在 Orca 的状态栏项目设置中隐藏。
- 中英双语界面（`auto` 跟随 Orca locale，或固定语言）。
- **FX for Orca 石墨（深色）** 与 **FX for Orca 纸张（浅色）** 两套应用主题和同名终端配色。

## 面板页签

- `概览`：请求/会话/Token/费用/缓存卡片、每日 Token 柱状图、速度与首字指标、上下文占用、Provider 分布、模型/工作区统计表。
- `请求`：支持当前聊天、全部请求和守卫会话范围；选定真实 `sessionId` 后先筛选再应用 200 条上限与分页。只有上下文、没有 token 用量的 `report` 轮次以 `—` 显示 token 字段。
- `守卫`：读取 hooks worker 的只读接口（`guard.status` / `phases.snapshot` / `audit.list` / `audit.clear` / `guard.journal`），面板不注册额外 hook、不修改规则。
- `关于`：版本、插件 ID、发布者、所需 Orca 版本与数据来源。

## 守卫与审计

- **模式**：`off` / `audit` / `enforce`，来自设置 `guardMode` 与 `guard.status`；面板只展示，不提供切换。
- **规则**：R1 灾难性 Shell 命令、R2 常见凭据读取、R3 Orca 发起的灾难性终端写入；R2/R3 默认只审计。
- **审计表**：时间 / 来源 / 工具 / 决策 / 规则 / 脱敏摘要 / 工作区；支持决策与来源过滤、搜索、每页 100 条分页。最近最多读取 1000 条（受 `auditMaxEntries` 限制）。
- **Journal 会话账本（实验，默认关闭）**：开启后只读查询 Orca 内部 `journal_items`，用 12 位 `callIdHash` 关联审计事件；只返回工具名、状态、时间、哈希 ID、脱敏文件名/命令首词与计数，不返回提示、消息正文、工具输入输出、diff 或问题文本。内部 schema 升级后可能失效，探测失败时接口返回 `{ available: false, reason }`。
- **边界**：只有 Claude Code 的工具调用可被 deny；其他 Agent 仅记录，SSH/WSL 不 hook，手动输入/手动提交 prompt 不触发，原生审批按钮无法点击，也不改写工具参数或 prompt。
- 审计写入插件自己的 `%APPDATA%\orca\orca-fx\audit.jsonl`；不写 Orca 数据库、不读取凭据。

## 数据来源

插件只读打开以下本地数据，不写入 Orca 数据库，也不读取凭据；只写入插件自己的 `%APPDATA%\orca\orca-fx` 配置目录。

| 来源 | 内容 |
| --- | --- |
| `%APPDATA%\orca\agent-session-domain.db` | Orca 自己的 Agent 会话与逐轮 `contextUsage`（input / cacheRead / cacheCreation / output） |
| `%APPDATA%\orca\agy-sessions\<account>\conversations\*.db` | Antigravity conversation DB（`gen_metadata` / `steps`），提供逐请求 input / cache / output / 时长 |

Antigravity 数据优先使用 `agy-sessions` 的 conversation DB；如果某个 conversation 无法读取，则回退到 Orca 自己的 journal 数据。两者不会重复计入 Antigravity 轮次。

费用只对已知模型估算；未知模型显示 `—`，不会猜价。

## 开发

```sh
orca plugin validate .
orca plugin inspect . --json
orca plugin test .
orca plugin dev load .
orca plugin open local.fx
orca plugin dev reload .
orca plugin dev unload .
```

`orca plugin dev load .` 会打印审批指纹；按提示执行 `--approve <fingerprint>`。修改 `src/` 或 `panels/` 后保存即可重载。

发布前检查：

```sh
orca plugin validate .
orca plugin test .
orca plugin release-entry . --json
```

## 目录

```text
orca-plugin.json                # manifest v2, trusted-worker, marketplace metadata
LICENSE                         # MIT 许可
NOTICE.md                       # 版权与第三方组件声明
RELEASE.md                      # 发布说明
assets/icon.png                 # 128×128 插件图标
assets/cover.png                # 1600×1000 封面
docs/MARKETPLACE.md             # 社区市场说明
src/worker.ts                   # activate: RPC、状态栏、设置与 hooks
src/protocol.ts                 # 面板 <-> worker 类型
src/data/orca-db.ts             # 只读读取 agent-session-domain.db
src/data/antigravity-db.ts      # 只读读取 agy-sessions conversation DB
src/data/journal.ts             # 实验性 journal 账本
src/metrics/aggregate.ts        # 过滤、聚合、分布、请求行
src/metrics/pricing.ts          # 已知模型单价与费用估算
src/ui/config.ts                # 插件配置与状态文件
src/hooks/                      # 工具/终端审计、守卫规则、阶段时间线与 hook 注册
src/vendor/                     # Antigravity DB 解析器（MIT）
panels/dashboard/index.html     # 单面板（概览/请求/守卫/关于）
panels/dashboard/visual.css     # 面板样式
themes/                         # 石墨 / 纸张 应用主题
terminal/                       # 同名终端配色
tools/active-chat-bridge.mjs    # 只读前台会话焦点文件桥接
```

## 设置

设置项（`refreshSeconds` / `language` / `currency` / `usdToCny` / 守卫与审计）的键名、默认值、范围与枚举以 `orca-plugin.json` 的 `contributes.settings` 为唯一来源。

## 说明

- manifest id 为 `fx`，显示名为 `FX for Orca`；社区目录安装键为 `null-mat.fx`，本地开发文件夹显示为 `local.fx`。
- 旧本地键 `local.orca-fx` 已改为 `local.fx`，因此 Orca 中的插件设置、审批与启用状态可能需要重新确认；插件自定义数据目录仍为 `%APPDATA%\orca\orca-fx`，并继续从旧 `agy-powertools` 目录迁移 `ui-config.json` / `ui-status.json` / 审计日志，现有配置与审计不会丢失。
- 版本、插件 id 与最低 Orca 版本以 `orca-plugin.json` 为准（当前 `0.3.0` / `>=1.4.310`）。
- `src/vendor/database.mjs` 与 `protobuf.mjs` 复制自 agy-powertools（MIT），见 `src/vendor/NOTICE.md`。
