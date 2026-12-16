# Token Lens for Orca

Token Lens 是面向 Orca 的本地用量与界面增强插件，由 Agy Powertools 移植而来。P1 遥测 MVP 提供**只读**的本地用量与上下文遥测（只读 Orca 数据库，只写入插件自己的配置目录）：

- 右侧栏 `Token Lens` 面板：请求数、会话/轮次/工作区、Token 汇总、估算费用、缓存命中率、平均/峰值 tok/s、TTFT（平均 / P50 / P90 / 最近）、速度曲线、上下文占用与压缩次数。
- 筛选：时间范围（全部 / 今天 / 24 小时 / 7 天 / 30 天）、Provider、模型、工作区、全文搜索。
- 每日 Token 柱状图（含 30 天合计），按 Provider / 模型 / 工作区分布，最近请求明细表（逐行 TTFT / 流式耗时 / TPS 口径 / 上下文 / 压缩标记）。
- 状态栏 `Token <总 Token>`，按设置间隔刷新；命令 `Token Lens: Show usage summary` 输出一行摘要。
- 中英双语界面（`auto` 跟随 Orca locale，或固定语言）。

## 界面增强

### 官方支持（无需重启）

- **主题包**：设置 → 外观 → 主题，可选用 **Token Lens 石墨（深色）** 与 **Token Lens 纸张（浅色）**；终端配色同名可选。
- **单一 Token Lens 面板**：右侧栏只有一个 `Token Lens` 面板，七个页签：
  - `概览`：请求/会话/Token/费用/缓存卡片、每日 Token 柱状图、速度与首字（平均/峰值 TPS、TTFT 平均/P50/P90/最近、流式请求数）、上下文占用条与压缩次数、速度曲线、Provider/模型/工作区分布；日志在 `turnLimit` 处截断时显示提示。
  - `请求`：搜索与筛选、TTFT / 流式耗时 / TPS 口径（整体 TPS 在提示中）、上下文占用与压缩标记、请求详情抽屉、复制 JSON、分页（最多 200 条）；只有上下文、没有 token 用量的 `report` 轮次以 `—` 显示 token 字段。
  - `模型`：模型统计表；缓存命中、平均/峰值 TPS、P50 TTFT、上下文与压缩次数都来自完整筛选集，不再从请求页推导。
  - `工作区`：工作区统计表。
  - `守卫`：只读守卫模式与规则、阶段时间线、审计事件表（决策/来源过滤、搜索、分页、清空）；后端未就绪时显示明确的空态/错误态。
  - `设置`：六组可调项 + 设置搜索 + 分组重置 + JSON 导入导出：
    - 输入框流光：触发方式可选“输入内容时 / 聚焦输入框时 / 一直显示 / Agent 工作时”；6 套配色、0.25x–2x 速度、1–4px 粗细、空闲淡出。
    - 皮肤库：8 套内置纹理（霜蓝 / 纸纹 / 晨雾 / 樱粉 / 极光 / 石墨 / 深海 / 暮色）+ 自定义图片；遮罩强度 0–90%，点卡片即可应用。
    - 思维球：9 种风格、20/32/64px 三档尺寸、6 套颜色（冷白 / 银灰 / 冰蓝 / 极光 / 彩虹 / 自定义）、光标引力、0.25x–2.5x 速度、0–100 发光；深色实时预览支持独立球与“球 + 状态胶囊”、暂停/继续，切换风格不重建画布。
    - 侧栏流光：底部扫光 / 内发光脉冲 / 外发光脉冲 3 种样式、6 套配色；作用在运行中的标签页与当前活动工作区卡片，等待审批琥珀色。
    - 紧凑排版：字号 12–18px、行高 1.2–1.8、字重 300–700、代码字号 10–16px、消息间距 0–12px、段落间距 0–0.6em。
    - 用户气泡：7 套预设 + 自定义颜色、0–100% 不透明度、描边开关、链接/代码对比度。
  - `关于`：版本、插件 ID、发布者、所需 Orca、选择器基准与 `db` / `selectors` / `orb` / `missing` 诊断。
  - 面板视觉系统位于 `panels/dashboard/visual.css`（唯一样式源），跟随 Orca 明暗主题。
- **状态栏**：`Token` 显示总 Token；`界面` 是注入器连接状态的**唯一**位置，点击可快速切换紧凑模式。

### 思维球（Thinking Orb）

- 引擎在 `panels/dashboard/thinking-orb.js`，面板预览与 CDP 注入共用同一份代码；`tools/thinking-orb-runtime.mjs` 只负责把配置和引擎源码交给注入器。
- 九种风格分别是：工作（松散球体粒子）、搜索（三层倾斜粒子环 + 扫描高亮）、求解（稠密 3D 点阵重组）、聆听（紧凑球体径向声波）、连接（极细动态连线）、编排（多层螺旋轨道）、呼吸（中空环 + 放射短线）、编织（经纬/莫比乌斯线条）、塑形（球/环/螺旋/椭球连续形变）。
- 挂载点：优先注入 `[data-native-chat-turn-status="active"]` 这一行（零尺寸宿主，不改变行高），没有活动行时回退为 `[data-native-chat-root]` 内的浮层；只在 `[data-native-chat-working="true"]` 或有活动行时显示。宿主为 `position:absolute`/零尺寸，不改变 Orca 组件尺寸、布局与交互。
- 性能：每实例单一 rAF，隐藏、离屏、后台标签、暂停、`prefers-reduced-motion` 时停止；DPR 上限 2；粒子数按风格与尺寸限制（64px 时 120–260 粒子，编织约 300–500 线段）；同时运行 3 个以上实例时降低帧率上限。
- 兼容：深/浅主题下都使用冷白/银灰光晕；也可选择“替换原生工作指示”，只隐藏聊天内原生小点，侧栏工作指示不受影响。


### 皮肤库

- 在 `设置 → 皮肤库` 中点击卡片即可应用；`无皮肤` 关闭，`自定义图片` 打开文件选择器。
- 浅色皮肤建议 35% 左右遮罩，深色皮肤建议 10–15%；遮罩用当前主题画布色，保证输入文字可读。
- 内置皮肤在根目录 `skins.json`，每条为 `{ id, name, nameEn, tone, veil, image }`，`image` 使用 `data:image/svg+xml,...`。追加条目后重新打开面板或修改一次界面设置即可看到；单条图片上限 96K 字符、总计 200K，较大的照片请用自定义图片槽。
- 自定义图片只在面板内压缩（WebP/JPEG，≤160K 字符）并存入本机 `ui-config.json`，不会上传。

### 守卫与审计

`守卫` 页签读取后台 hooks worker 的只读接口（`guard.status` / `phases.snapshot` / `audit.list` / `audit.clear`），本面板不注册 hook、不修改规则：

- **守卫模式**：`off` / `audit` / `enforce`，来自设置 `guardMode` 与 `guard.status`；面板只展示，不提供切换。
- **规则**：R1 灾难性 Shell 命令、R2 常见凭据读取、R3 Orca 发起的灾难性终端写入；R2/R3 默认只审计。
- **审计表**：时间 / 来源 / 工具 / 决策 / 规则 / 脱敏摘要 / 工作区；支持决策与来源过滤、搜索、每页 100 条分页；最近最多读取 1000 条（受 `auditMaxEntries` 限制），超出时在表头提示。
- **阶段时间线**：每个终端最近 20 个推断阶段（prompt / working / tool / blocked / waiting / done / guard-deny）。
- **清空**：二次确认后调用 `audit.clear`，删除 `audit.jsonl` 与 `audit.1.jsonl`。
- **边界**：只有 Claude Code 的工具调用可被 deny；其他 Agent 仅记录，SSH/WSL 不 hook，手动输入/手动提交 prompt 不触发，原生审批按钮无法点击，也不改写工具参数或 prompt。
- 审计写入插件自己的 `%APPDATA%\orca\agy-powertools\audit.jsonl`；不写 Orca 数据库、不读取凭据。



Orca 的插件 API 不能修改主聊天/侧栏 DOM，所以这一部分由独立脚本通过本地 CDP 注入 `tools/powertools-ui.css`：

```powershell
# 方式一：先退出 Orca，再用调试端口启动并注入
node .\tools\ui-inject.mjs --launch --watch

# 方式二：让脚本关闭并重启 Orca（会结束当前会话与所有运行中的 Agent）
node .\tools\ui-inject.mjs --restart --watch

# Windows 快捷入口
.\tools\powertools-ui.cmd --restart

# 查看状态 / 回滚
node .\tools\ui-inject.mjs --status
node .\tools\ui-inject.mjs --remove
```

> `--restart` 会关闭 Orca 和当前对话，请在保存工作后执行。注入只绑定 `127.0.0.1` 的调试端口，不发送任何网络数据；`--remove` 会删除注入的样式并恢复原样。
>
> 选择器基于 Orca 1.4.310 的 renderer 源码（`data-native-chat-*`、`data-worktree-card-surface`、`data-native-chat-working` 等）。Orca 升级后如果界面属性变化，只需更新 `tools/powertools-ui.css`。

### 启动方式（重要）

主界面注入要求 Orca **每次**都以 `--remote-debugging-port=0` 启动；正常双击启动的 Orca 没有调试端口，四个效果都不会出现，但 **Orca 不会因此退出**。安装脚本已做：

- 备份并修改 **桌面 `Orca.lnk`** 和开始菜单 `Orca.lnk`，追加 `--remote-debugging-port=0`；备份为同目录的 `Orca.lnk.powertools-backup`。
- 已删除所有 `Orca (Powertools)` 快捷方式和启动项；登录不再自动启动 Orca，之后只用普通 Orca 图标即可。
- 注入器已改为 **插件 worker 内部线程**：不打开独立终端、不弹黑框。Orca 冷启动 2 分钟内若没有调试端口，插件会自动带 `--remote-debugging-port=0` 后台重启一次（当前窗口会关闭；仅尝试一次，10 分钟内不重试）；运行超过 2 分钟的 Orca 不会被自动重启，状态栏 `界面` 显示未连接。

**正常双击桌面/开始菜单的 Orca 即可**；本机任务栏没有 Orca 固定项（只有资源管理器）。如果以后重新固定任务栏，请固定普通 `Orca`（已带调试端口）。不会再出现“打开后自动退出”的循环。

回滚：

```powershell
node "D:\project\orca插件\orca-plugin\tools\ui-inject.mjs" --remove
Copy-Item "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Orca.lnk.powertools-backup" "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Orca.lnk" -Force
Copy-Item ([Environment]::GetFolderPath('Desktop') + '\Orca.lnk.powertools-backup') ([Environment]::GetFolderPath('Desktop') + '\Orca.lnk') -Force
Remove-Item ([Environment]::GetFolderPath('Desktop') + '\Orca (Powertools).lnk') -ErrorAction SilentlyContinue
Remove-Item "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Orca (Powertools).lnk" -ErrorAction SilentlyContinue
Remove-Item "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Startup\Orca (Powertools).lnk" -ErrorAction SilentlyContinue
Remove-Item "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Startup\Powertools UI Injector.lnk" -ErrorAction SilentlyContinue
```

## 数据来源

插件只读打开以下本地数据，不写入 Orca 数据库，也不读取凭据；只写入插件自己的 `%APPDATA%\orca\agy-powertools` 配置目录（`ui-config.json` / `ui-status.json` 等）。

| 来源 | 内容 |
| --- | --- |
| `%APPDATA%\orca\agent-session-domain.db` | Orca 自己的 Agent 会话与逐轮 `contextUsage`（input / cacheRead / cacheCreation / output） |
| `%APPDATA%\orca\agy-sessions\<account>\conversations\*.db` | Antigravity conversation DB（`gen_metadata` / `steps`），提供逐请求 input / cache / output / 时长 |

Antigravity 数据优先使用 `agy-sessions` 的 conversation DB；如果某个 conversation 无法读取，则回退到 Orca 自己的 journal 数据。两者不会重复计入 Antigravity 轮次。

## 开发

```sh
orca plugin validate .
orca plugin dev load .
orca plugin open agy-powertools
orca plugin test .
orca plugin dev reload .\orca-plugin
orca plugin dev unload .\orca-plugin
```

`orca plugin dev load .` 会打印审批指纹；按提示执行 `--approve <fingerprint>`。修改 `src/` 或 `panels/` 后保存即可重载。

## 目录

```text
orca-plugin.json                # manifest v2, trusted-worker
skins.json                      # 可编辑的内置皮肤库（id / 名称 / 推荐遮罩 / data URL）
src/worker.ts                   # activate: RPC、状态栏、UI 配置
src/protocol.ts                 # 面板 <-> worker 类型
src/data/orca-db.ts             # 只读读取 agent-session-domain.db
src/data/antigravity-db.ts      # 只读读取 agy-sessions conversation DB
src/metrics/aggregate.ts        # 过滤、聚合、分布、请求行
src/metrics/pricing.ts          # 已知模型单价与费用估算
src/ui/config.ts                # UI 开关配置与注入器状态文件
src/ui/skins.ts                 # 皮肤库读取与 IPC 上限校验
src/hooks/                      # 工具/终端审计、守卫规则、阶段时间线与 hook 注册
src/vendor/                     # 从 agy-powertools 复制的 Antigravity DB 解析器（MIT）
panels/dashboard/index.html     # Token Lens 单面板（七页签 + 皮肤库 + 守卫 + 思维球）
panels/dashboard/thinking-orb.js # 思维球引擎（面板预览与注入共用）
panels/dashboard/visual.css      # 面板唯一样式源（内联样式已合并到这里）
themes/                         # Token Lens 石墨 / 纸张 应用主题
terminal/                       # 同名终端配色
tools/powertools-ui.css         # 主界面注入的 CSS
tools/ui-inject.mjs             # 本地 CDP 注入器
tools/thinking-orb-runtime.mjs  # 思维球注入桥（读取引擎 + 配置）
tools/powertools-ui.cmd         # Windows 启动入口
tools/restart-with-delay.cmd    # 延迟重启并注入（当前对话会结束）
```

## 设置

设置项（`refreshSeconds` / `language` / `currency` / `usdToCny`）的键名、默认值、范围与枚举以 `orca-plugin.json` 的 `contributes.settings` 为唯一来源，不再在本文件重复维护。

## 说明

- 插件 id 为 `agy-powertools`，publisher 由安装来源推导（本地文件夹为 `local`）；面板显示为 `local.agy-powertools`。
- 版本、插件 id 与最低 Orca 版本以 `orca-plugin.json` 为准（当前 `0.1.0` / `>=1.4.310`）。
- 费用只对已知模型（Gemini 4 系列、Claude Opus/Sonnet 5.5）估算；未知模型显示 `—`，不会猜价。
- `src/vendor/database.mjs` 与 `protobuf.mjs` 复制自 agy-powertools（MIT），见 `src/vendor/NOTICE.md`。
- 完整移植分析见仓库根目录的 `docs/ORCA_PORT_PLAN.md`。
