<div align="center">
  <h1>Orca FX</h1>
  <p><strong>面向 Orca 的组件 UI 特效、动态光效与本地用量遥测插件</strong></p>
  <p>
    <a href="RELEASE.md"><img src="https://img.shields.io/badge/version-0.1.0-2563eb" height="20" alt="Version 0.1.0" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/github/license/NULL-mat/orca-fx?label=License&color=16a34a" height="20" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Orca-%3E%3D1.4.310-0f172a" height="20" alt="Orca >= 1.4.310" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22.13-339933" height="20" alt="Node.js >= 22.13" />
  </p>
</div>

<p align="center">
  <img src="docs/images/panel-effects.png" alt="Orca FX 特效面板" width="520" />
</p>

> **项目说明**：Orca FX 由 **NULL-mat** 开发与维护。第三方组件、版权与 MIT 许可见 [NOTICE.md](NOTICE.md) 与 [LICENSE](LICENSE)。

Orca FX 把输入框、发送按钮、审批栏、状态栏和侧栏变成可配置的动态界面，同时保留**只读**的本地用量与上下文遥测：只读 Orca 数据库，只写插件自己的配置目录，不上传任何数据。

## 发布状态

- 当前版本：`0.1.0`（公开预览）
- 发布说明：[RELEASE.md](RELEASE.md)
- 适用：Orca `>= 1.4.310` / Node.js `>= 22.13`
- 数据：只读本地 Orca / Antigravity 数据，不上传

## 功能

- `特效` 首页：11 个界面特效卡片、快速开关、注入器状态与启用数量汇总。
- 右侧栏 `Orca FX` 面板：请求数、会话/轮次/工作区、Token 汇总、估算费用、缓存命中率、平均/峰值 tok/s、TTFT（平均 / P50 / P90 / 最近）、速度曲线、上下文占用与压缩次数。
- 筛选：时间范围（全部 / 今天 / 24 小时 / 7 天 / 30 天）、Provider、模型、工作区、全文搜索。
- 每日 Token 柱状图（含 30 天合计）、Provider / 模型 / 工作区分布、最近请求明细表（逐行 TTFT / 流式耗时 / TPS 口径 / 上下文 / 压缩标记）。
- 状态栏 `Token <总 Token>` 与 `界面` 两项，按设置间隔刷新；两项不绑定命令，点击不会执行插件命令。可在设置 → 状态栏项目中分别隐藏。
- 中英双语界面（`auto` 跟随 Orca locale，或固定语言）。

## 界面与特效

### 面板

右侧栏只有一个 `Orca FX` 面板，九个页签，按 UI 特效优先排列：

- `特效`：默认首页。11 个界面特效卡片、快速开关、注入器连接状态、已启用数量与「调整」入口。
- `液态金属`：实时预览与胶囊配置，见下文。
- `概览`：请求/会话/Token/费用/缓存卡片、每日 Token 柱状图、速度与首字（平均/峰值 TPS、TTFT 平均/P50/P90/最近、流式请求数）、上下文占用条与压缩次数、速度曲线、Provider/模型/工作区分布；日志在 `turnLimit` 处截断时显示提示。
- `请求`：搜索与筛选、TTFT / 流式耗时 / TPS 口径、上下文占用与压缩标记、请求详情抽屉、复制 JSON、分页（最多 200 条）。
- `模型`：模型统计表；缓存命中、平均/峰值 TPS、P50 TTFT、上下文与压缩次数都来自完整筛选集。
- `工作区`：工作区统计表。
- `守卫`：只读守卫模式与规则、阶段时间线、审计事件表（决策/来源过滤、搜索、分页、清空）。
- `设置`：分为「界面特效」与「通用」；特效组保留开关与调节项，关闭开关后只保留组头。另有设置搜索、分组重置与 JSON 导入导出。
- `关于`：版本、插件 ID、发布者、所需 Orca、选择器基准与诊断信息。

面板视觉系统位于 `panels/dashboard/visual.css`，跟随 Orca 明暗主题。筛选栏只在概览/请求/模型/工作区显示。

### 输入框流光

可组合的动态边框系统，顶部带实时预览：

- 运动方式：旋转 / 往返 / 呼吸 / 波浪 / 闪烁 / 静态
- 光束形态：宽光束 / 细线 / 短光束 / 多段
- 渲染风格：流光 / 光晕 / 粒子 / 像素 / 混合
- 颜色主题：彩虹 / 极光 / 海洋 / 日落 / 森林 / 赛博 / 银白 / 单色 / 自定义
- 结束效果：关闭 / 淡出 / 扫光 / 消散
- 触发方式：输入内容时 / 聚焦输入框时 / 一直显示 / Agent 工作时

速度、长度、亮度、光晕、拖尾、不透明度、粒子密度、像素尺寸/密度、闪烁频率可调；像素与粒子参数按渲染风格自动显示。旧 `beamPalette` 配置会自动映射到最接近的新主题。

### 发送、审批与状态栏

- 发送特效：涟漪脉冲 / 边框扫光 / 粒子爆发，时长 280–900ms。
- 审批提示：脉冲环 / 扫光 / 呼吸光。
- 底部状态栏：扫光 / 呼吸 / 柔光。
- 状态栏项目：`Token 用量` 与 `界面状态` 两个开关（默认开启）。

### 思维球（Thinking Orb）

- 九种风格：工作、搜索、求解、聆听、连接、作曲、呼吸、编织、塑形。
- 尺寸 20/32/64px、6 套颜色、光标引力、速度与发光可调；面板实时预览支持独立球与“球 + 状态胶囊”。
- 引擎在 `panels/dashboard/thinking-orb.js`，面板与注入共用；单实例 rAF、不可见暂停、DPR 上限 2、reduced-motion 降级。

### 液态金属（Liquid Metal）

- 左侧深色实时预览（圆形按钮、金属文字、胶囊按钮、徽章、图标 + 邻近组件），右侧胶囊配置。
- 8 种材质：液态银 / 镜面铬 / 彩色铬 / 钛金属 / 液态金 / 深色金属 / 磨砂金属 / 极光金属。
- 组件类型、表现形式、光影（光晕 / 环境反射 / 光标反射 / 邻近反射）、液态形变、运动、触发方式与 10 个参数；参数按组件/材质/开关动态显示，修改即时生效。
- 组件类型、材质、运动、表现形式的胶囊会同步预览与持久化配置；切换材质会应用该材质的推荐粗糙度/色散。
- 支持 WebGL context 恢复、文字/图标描边、浅色主题下的深色金属层次；SVG 降级保留反射、光标反射与邻近反射开关。
- 渲染：`panels/dashboard/liquid-metal.js` 的单个 WebGL2 上下文（DPR≤2、单 rAF、不可见暂停、reduced-motion 冻结）；WebGL2 不可用时降级为 SVG 金属。
- 集成：`tools/ui-inject.mjs` 把同一运行时注入 composer 发送/停止按钮；覆盖层 `pointer-events:none`，不改变布局、尺寸和命中区，可逆。

### 皮肤库

- 在 `设置 → 皮肤库` 中点击卡片即可应用；`无皮肤` 关闭，`自定义图片` 打开文件选择器。
- 浅色皮肤建议 35% 左右遮罩，深色皮肤建议 10–15%。
- 内置皮肤在根目录 `skins.json`，每条为 `{ id, name, nameEn, tone, veil, image }`；单条图片上限 96K 字符、总计 200K。
- 自定义图片只在面板内压缩（WebP/JPEG，≤160K 字符）并存入本机 `ui-config.json`，不会上传。

### Orca 背景与侧栏

- Orca 背景：内置背景或自定义图片，作用范围为整个 Orca / 仅聊天 / 仅侧栏，遮罩 0–90%；全窗口模式会把主壳、标题栏、侧栏、聊天画布和状态栏变透明。
- 侧栏流光：底部扫光 / 内发光脉冲 / 外发光脉冲 3 种样式、6 套配色；作用在运行中的标签页与当前活动工作区卡片，等待审批时显示琥珀色。

### 紧凑排版与用户气泡

- 紧凑排版：字号 12–18px、行高 1.2–1.8、字重 300–700、代码字号 10–16px、消息间距 0–12px、段落间距 0–0.6em。
- 用户气泡：7 套预设 + 自定义颜色、0–100% 不透明度、描边开关、链接/代码对比度。

## 守卫与审计

`守卫` 页签读取后台 hooks worker 的只读接口（`guard.status` / `phases.snapshot` / `audit.list` / `audit.clear`），面板不注册 hook、不修改规则：

- **守卫模式**：`off` / `audit` / `enforce`，来自设置 `guardMode` 与 `guard.status`。
- **规则**：R1 灾难性 Shell 命令、R2 常见凭据读取、R3 Orca 发起的灾难性终端写入；R2/R3 默认只审计。
- **审计表**：时间 / 来源 / 工具 / 决策 / 规则 / 脱敏摘要 / 工作区；支持过滤、搜索、分页。
- **阶段时间线**：每个终端最近 20 个推断阶段。
- **边界**：只有 Claude Code 的工具调用可被 deny；其他 Agent 仅记录，SSH/WSL 不 hook，手动输入不触发。
- 审计写入插件自己的 `%APPDATA%\orca\orca-fx\audit.jsonl`；不写 Orca 数据库、不读取凭据。

## 安装

要求：Orca `>= 1.4.310`，Node.js `>= 22.13`（Orca 自带运行时即可）。

```sh
git clone https://github.com/NULL-mat/orca-fx.git
cd orca-fx
orca plugin dev load .
```

`orca plugin dev load .` 会打印审批指纹；按提示执行 `--approve <fingerprint>`。修改 `src/` 或 `panels/` 后保存即可重载。

如果只想安装而不开发：

```sh
orca plugin install .
```

## 主界面注入

Orca 的插件 API 不能修改主聊天/侧栏 DOM，因此输入框流光、发送特效、审批栏、状态栏、背景、思维球和液态金属由独立脚本通过本地 CDP 注入 `tools/powertools-ui.css` 与运行时：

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

### 启动方式

主界面注入要求 Orca **每次**都以 `--remote-debugging-port=0` 启动；正常双击启动的 Orca 没有调试端口，主界面特效不会出现，但 Orca 不会因此退出。安装脚本会：

- 备份并修改桌面和开始菜单的 `Orca.lnk`，追加 `--remote-debugging-port=0`；备份为同目录的 `Orca.lnk.powertools-backup`。
- 注入器运行在插件 worker 内部线程，不打开独立终端。Orca 冷启动 2 分钟内若没有调试端口，插件会自动带参数后台重启一次（仅一次，10 分钟内不重试）；运行超过 2 分钟的 Orca 不会被自动重启，状态栏 `界面` 显示未连接。

回滚：

```powershell
node .\tools\ui-inject.mjs --remove
Copy-Item "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Orca.lnk.powertools-backup" "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Orca.lnk" -Force
Copy-Item ([Environment]::GetFolderPath('Desktop') + '\Orca.lnk.powertools-backup') ([Environment]::GetFolderPath('Desktop') + '\Orca.lnk') -Force
Remove-Item ([Environment]::GetFolderPath('Desktop') + '\Orca (Powertools).lnk') -ErrorAction SilentlyContinue
Remove-Item "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Orca (Powertools).lnk" -ErrorAction SilentlyContinue
Remove-Item "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Startup\Orca (Powertools).lnk" -ErrorAction SilentlyContinue
Remove-Item "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Startup\Powertools UI Injector.lnk" -ErrorAction SilentlyContinue
```

## 数据来源

插件只读打开以下本地数据，不写入 Orca 数据库，也不读取凭据；只写入插件自己的 `%APPDATA%\orca\orca-fx` 配置目录（`ui-config.json` / `ui-status.json` 等）。

| 来源 | 内容 |
| --- | --- |
| `%APPDATA%\orca\agent-session-domain.db` | Orca 自己的 Agent 会话与逐轮 `contextUsage`（input / cacheRead / cacheCreation / output） |
| `%APPDATA%\orca\agy-sessions\<account>\conversations\*.db` | Antigravity conversation DB（`gen_metadata` / `steps`），提供逐请求 input / cache / output / 时长 |

Antigravity 数据优先使用 `agy-sessions` 的 conversation DB；如果某个 conversation 无法读取，则回退到 Orca 自己的 journal 数据。两者不会重复计入 Antigravity 轮次。

## 开发

```sh
orca plugin validate .
orca plugin dev load .
orca plugin open local.orca-fx
orca plugin test .
orca plugin dev reload
orca plugin dev unload .
```

`orca plugin dev load .` 会打印审批指纹；按提示执行 `--approve <fingerprint>`。

## 目录

```text
RELEASE.md                      # 发布说明
package.json                    # 测试依赖（jsdom）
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
src/vendor/                     # 只读 Antigravity DB 解析器（第三方许可见 NOTICE.md）
panels/dashboard/index.html     # Orca FX 单面板（八页签 + 皮肤库 + 守卫）
panels/dashboard/visual.css     # 面板唯一样式源
themes/                         # Orca FX 石墨 / 纸张 应用主题
terminal/                       # 同名终端配色
tools/powertools-ui.css         # 主界面注入的 CSS
tools/ui-inject.mjs             # 本地 CDP 注入器
tools/powertools-ui.cmd         # Windows 启动入口
tools/restart-with-delay.cmd    # 延迟重启并注入（当前对话会结束）
```

## 已知限制

- 主界面注入依赖本地调试端口；未带 `--remote-debugging-port=0` 启动的 Orca 不会显示输入框、发送、审批栏、背景等主界面特效。
- 原生窗口控制按钮（最小化 / 最大化 / 关闭）由 Electron `titleBarOverlay` 绘制，插件无法让它跟随背景图。
- 液态金属注入层只装饰 composer 的发送/停止按钮；面板里的“组件类型”是预览与参数作用域，不会重定向任意 Orca 文本、徽章或图标节点。
- WebGL2 不可用时使用 SVG 降级；SVG 下 `flow` 与 `ring-sweep` 共用旋转动画，WebGL 路径保持独立运动。
- 守卫的 enforce 仅覆盖 Claude Code 工具调用；其他 Agent、SSH/WSL、手动输入仅审计或不触发。
- Orca 升级后如果 DOM 选择器变化，主界面注入可能需要更新 `tools/powertools-ui.css`。

## 说明

- 插件 id 为 `orca-fx`，显示名为 `Orca FX`。
- 从旧版插件升级时，首次读取会把 `ui-config.json`、`ui-status.json` 和审计日志迁移到 `%APPDATA%\orca\orca-fx`；旧目录保留作为备份。
- 版本、插件 id 与最低 Orca 版本以 `orca-plugin.json` 为准。
- 费用只对已知模型（Gemini 4 系列、Claude Opus/Sonnet 5.5）估算；未知模型显示 `—`，不会猜价。
- 第三方组件、版权与 MIT 许可文本见 [NOTICE.md](NOTICE.md)。

## 发布声明

本仓库发布的是 Orca FX 插件源码、面板与文档。插件在本机运行：

- 不收集、不上传任何用户数据。
- 只读 Orca / Antigravity 本地数据库，不写入 Orca 数据库。
- 配置、状态和审计只写入 `%APPDATA%\orca\orca-fx`。
- 不读取凭据，不发起遥测网络请求。
- 第三方组件与版权署名见 [NOTICE.md](NOTICE.md) 与 [LICENSE](LICENSE)。

完整版本说明见 [RELEASE.md](RELEASE.md)。

## 许可

- Orca FX 由 **NULL-mat** 开发与维护。
- 第三方组件、版权与 MIT 许可文本见 [NOTICE.md](NOTICE.md) 与 [LICENSE](LICENSE)。

## 反馈

- Issues：https://github.com/NULL-mat/orca-fx/issues
- 发布说明：[RELEASE.md](RELEASE.md)
