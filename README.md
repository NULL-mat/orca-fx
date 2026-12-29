# FX for Orca

<div align="center">
  <p><strong>面向 Orca 的组件 UI 特效、动态光效与本地用量遥测插件（产品别名 Orca FX）</strong></p>
  <p>
    <a href="RELEASE.md"><img src="https://img.shields.io/badge/version-0.2.1-2563eb" height="20" alt="Version 0.2.1" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/github/license/NULL-mat/orca-fx?label=License&color=16a34a" height="20" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Orca-%3E%3D1.4.310-0f172a" height="20" alt="Orca >= 1.4.310" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22.13-339933" height="20" alt="Node.js >= 22.13" />
  </p>
</div>

<p align="center">
  <img src="assets/cover.png" alt="FX for Orca 特效面板封面" width="720" />
</p>

> **项目说明**：插件显示名为 **FX for Orca**，公开仓库为 `NULL-mat/orca-fx`，产品别名 **Orca FX** 保留在描述性文字中。由 **NULL-mat** 开发与维护；第三方组件、版权与 MIT 许可见 [NOTICE.md](NOTICE.md) 与 [LICENSE](LICENSE)。

FX for Orca（Orca FX）是面向 Orca 的组件 UI 特效与界面增强插件。主要能力包括输入框动态光效、发送特效、审批与提问提示、状态栏提示、全局背景、思维球与液态金属等；同时保留**只读**的本地用量与上下文遥测（只读 Orca 数据库，只写插件自己的配置目录）。

## 特效面板预览

> 以下为插件侧边栏面板的实时 GIF 截图（由真实运行的 Orca 面板逐帧录制）。

![输入框综合特效：流光、皮肤、环境特效、光标光效、角饰与液态金属](docs/gifs/input-effects.gif)

| 输入框皮肤 | 输入框流光 |
| --- | --- |
| ![输入框皮肤面板：八款程序化材质实时预览](docs/gifs/skin.gif) | ![输入框流光面板：五风格光束实时预览](docs/gifs/beam.gif) |
| **光标光效** | **输入框角饰** |
| ![光标光效面板：跟随真实光标的星光拖尾预览](docs/gifs/caret-glow.gif) | ![输入框角饰面板：六款透明挂件与实时输入框预览](docs/gifs/corner-charms.gif) |
| **环境特效** | **用户气泡** |
| ![环境特效面板：十八种环境材质实时预览](docs/gifs/ambient.gif) | ![用户气泡面板：二十四款进阶装饰实时预览](docs/gifs/bubble.gif) |
| **液态金属** | **状态栏提示** |
| ![液态金属面板：圆形发送按钮实时预览](docs/gifs/metal.gif) | ![状态栏提示面板：十二种动效实时预览](docs/gifs/status.gif) |
| **Orca 背景** | |
| ![Orca 背景面板：六款静谧材质背景](docs/gifs/background.gif) | |

## 功能

- 右侧栏 `FX for Orca` 面板：请求数、会话/轮次/工作区、Token 汇总、估算费用、缓存命中率、平均/峰值 tok/s、TTFT（平均 / P50 / P90 / 最近）、速度曲线、上下文占用与压缩次数。
- 筛选：时间范围（全部 / 今天 / 24 小时 / 7 天 / 30 天）、Provider、模型、工作区、全文搜索。
- 每日 Token 柱状图（含 30 天合计），按 Provider / 模型 / 工作区分布，最近请求明细表（逐行 TTFT / 流式耗时 / TPS 口径 / 上下文 / 压缩标记）。
- 状态栏 `Token <总 Token>` 与 `界面` 两项，按设置间隔刷新；两项不绑定命令，点击不会执行插件命令。可在设置 → 状态栏项目中分别隐藏。
- 中英双语界面（`auto` 跟随 Orca locale，或固定语言）。

## 发布状态

- 当前版本：`0.2.1`
- 发布说明：[RELEASE.md](RELEASE.md)
- 适用：Orca `>= 1.4.310` / Node.js `>= 22.13`
- 市场标识：manifest id `fx`，社区目录 ID `null-mat.fx`，显示名 `FX for Orca`
- 数据：只读本地 Orca / Antigravity 数据，不上传

## 界面增强

### 官方支持（无需重启）

- **主题包**：设置 → 外观 → 主题，可选用 **FX for Orca 石墨（深色）** 与 **FX for Orca 纸张（浅色）**；终端配色同名可选。
- **单一 FX for Orca 面板**：右侧栏只有一个 `FX for Orca` 面板，五个页签：
  - `概览`：请求/会话/Token/费用/缓存卡片、每日 Token 柱状图、速度与首字（平均/峰值 TPS、TTFT 平均/P50/P90/最近、流式请求数）、上下文占用条与压缩次数、速度曲线、Provider 分布，以及模型/工作区统计表；日志在 `turnLimit` 处截断时显示提示。
  - `请求`：范围分为“当前聊天 / 全部请求 / 守卫会话”。当前聊天只来自 Orca 前台标签页的只读会话 ID（注入器写入 `ui-focus.json`，worker 以 `dashboard.focus` 返回）；注入器未运行、标签页不是 Agent、焦点过期或旧数据缺少会话 ID 时显示可恢复的“无法确定当前聊天”状态，并提供“全部请求”，不会把最近活动的后台会话误标为当前聊天。选定范围后会先由 worker 按 `sessionId` 筛选，再套用 200 条上限与分页；用户手动选择“全部请求”后不会被自动切回。支持搜索与筛选、TTFT / 流式耗时 / TPS 口径（整体 TPS 在提示中）、上下文占用与压缩标记、请求详情抽屉、复制 JSON；只有上下文、没有 token 用量的 `report` 轮次以 `—` 显示 token 字段。守卫页选中真实会话后可直接跳到该会话的请求范围。
  - `守卫`：Agent 运行中心（每个真实会话一张机器人卡、全局指标、真实事件拓扑、执行时间线与回放）、运行健康条（模式、需关注数量与真实会话状态轨道）、安全中心、审计事件表（决策/来源过滤、搜索、分页、清空）；点击会话或需关注事件可定位到对应时间线/审计，真实 `agents.list` 会话还可直接打开该会话的请求。后端未就绪或数据无法关联时显示明确的空态/错误态，不伪造拓扑或事件。
  - `特效`：卡片按输入与消息、状态与运行、风格与皮肤、排版与气泡排列。“调整”会在卡片下展开细节。配置导入导出和高级注入可从页首打开。包含：
    - 输入框流光：可组合的动态边框系统。顶部实时预览；运动方式（旋转 / 往返 / 呼吸 / 波浪 / 闪烁 / 静态）、光束形态（宽光束 / 细线 / 短光束 / 多段）、渲染风格（平滑 / 光晕 / 粒子 / 像素 / 混合）、颜色主题（彩虹 / 极光 / 海洋 / 日落 / 森林 / 赛博 / 银白 / 单色 / 自定义，自定义主题从 6 套预设配色方案中选择）、结束效果（关闭 / 淡出 / 扫光 / 消散）、触发方式（输入内容时 / 聚焦输入框时 / 一直显示 / Agent 工作时）均为独立胶囊选择。速度、长度、亮度、光晕、拖尾、不透明度、粒子密度、像素尺寸/密度、闪烁频率可调；像素与粒子相关参数按渲染风格自动显示。另有独立“绿色扫光（常驻）”样式（开启后持续循环，与发送成功事件无关）、暂停预览与关闭特效；旧 `beamPalette` 配置会自动映射到最接近的新主题。
    - 发送特效：涟漪脉冲 / 边框扫光 / 粒子爆发，时长 280–900ms。
    - 输入框角饰：六款独立透明 WebP 挂件（圣诞帽 / 复古铃铛 / 围巾小海豹 / 像素小猫 / 月亮星坠 / 冬日松枝），贴在真实输入框边角；`pointer-events:none`、不改变高度/命中区/正文。支持左上/右上/左下/右下、左角镜像、32–160px 大小、±100px 偏移、0.25–3× 速度、跟随挂件/静态/摇摆/呼吸/浮动/轻晃/微光脉冲，以及始终/聚焦/正在输入/有内容/悬停/Agent 工作中/发送消息时触发和「停止动画 / 隐藏挂件」两种未触发行为；面板内先用同一核心模块与素材做实时预览。
    - 审批与提问提示：脉冲环 / 扫光 / 呼吸光；状态栏提示：顶部会话标签的光轨根据工作、等待、审批、失败等活动状态切换。
    - 思维球：9 种风格、20/32/64px、颜色/引力/速度/发光；面板实时预览。
    - 液态金属：输入框发送/停止按钮的液态金属渲染，8 种材质、表面/光影/形变/运动/触发与 10 个参数；紧凑实时预览与调节区上下排列，固定以圆形按钮为主体并保留邻近卡片。
    - 状态栏项目：`Token 用量` 与 `界面状态` 两个开关（默认开启），用于隐藏对应的原生状态栏项。
    - 输入框皮肤：从内置皮肤库选择 9 套纹理（霜蓝 / 纸纹 / 晨雾 / 樱粉 / 极光 / 石墨 / 深海 / 暮色 / 冰晶）+ 自定义图片；遮罩强度 0–90%，点卡片即可应用。冰晶是程序化 Canvas 皮肤，支持颜色、密度、透明度、覆盖范围、颗粒、复杂度、装饰位置以及静态/动态生长/微光三种模式。
    - Orca 背景：内置背景或自定义图片，作用范围为整个 Orca / 仅聊天 / 仅侧栏，遮罩 0–90%；全窗口模式会把主壳、标题栏、侧栏、聊天画布和状态栏变透明，像 VSCode 一样铺满背景。
    - 紧凑排版：字号 12–18px、行高 1.2–1.8、字重 300–700、代码字号 10–16px、消息间距 0–12px、段落间距 0–0.6em。
    - 用户气泡：7 套预设 + 自定义颜色、0–100% 不透明度、描边开关；圆角、阴影与对比色自动适配。
    - 旧版配置中的侧栏流光字段仍可读取和导入。顶部会话光轨由状态栏提示控制。
  - `关于`：版本、插件 ID、发布者、所需 Orca 版本与数据来源。
  - **当前聊天身份契约**：注入器读取 Orca 当前工作区的活跃标签或窗格，按 `structured-agent-session-<sessionId>` 确定身份。`ui-focus.json` 保存会话 ID、工作区 ID、时间戳、原因与可选的 Orca 标签标题（最多 160 字符）。worker 的 `dashboard.focus` 在 60 秒后将记录视为过期。点击分屏后，Orca 的分屏标记会保留最近聚焦的组，侧栏可据此确定前台；多组仍无法唯一确定时显示“无法确定当前聊天”。请求页用真实 `sessionId` 在 worker 的 200 条上限之前筛选，守卫打开某会话的请求后可以恢复此前的显式范围。
  - 面板视觉系统位于 `panels/dashboard/visual.css`（唯一样式源），跟随 Orca 明暗主题；Agent 身份色用于面板会话卡与当前活跃 Agent 的全局光效染色。
- **状态栏**：`Token` 显示总 Token；`界面` 是注入器连接状态的**唯一**位置，并显示当前紧凑/界面状态。两项均无 `command`，点击不会执行插件命令；可在 `特效 → 状态栏项目` 中分别隐藏。

### 思维球（Thinking Orb）

- 九种风格：工作（松散球体粒子）、搜索（粒子环 + 扫描高亮）、求解（3D 点阵重组）、聆听（径向声波）、连接（动态细线）、作曲（多层螺旋）、呼吸（中空环短线）、编织（经纬/莫比乌斯）、塑形（连续几何形变）。
- 尺寸 20/32/64px、6 套颜色、光标引力、速度与发光可调；面板实时预览支持独立球与“球 + 状态胶囊”。
- 引擎在 `panels/dashboard/thinking-orb.js`，面板与注入共用；单实例 rAF、不可见暂停、DPR 上限 2、reduced-motion 降级。
- 挂载在聊天工作状态区域；可替换原生聊天工作指示，可随时关闭。

### 液态金属（Liquid Metal）

- 在 `特效 → 液态金属 → 调整` 中打开内联编辑器：上方紧凑的深色实时预览（固定圆形按钮主体 + 邻近卡片），下方胶囊配置；组件类型不再可选，旧配置中的 `metal.component` 仍会被接受但预览始终使用圆形按钮。
- 8 种材质：液态银 / 镜面铬 / 彩色铬 / 钛金属 / 液态金 / 深色金属 / 磨砂金属 / 极光金属；默认液态银。
- 表现形式、光影（光晕 / 环境反射 / 光标反射 / 邻近反射）、液态形变、运动、触发方式与 10 个参数；参数按材质/开关动态显示，修改即时保存。
- 渲染：`panels/dashboard/liquid-metal.js` 的单个 WebGL2 上下文（DPR≤2、单 rAF、不可见暂停、reduced-motion 冻结）；WebGL2 不可用时降级为 SVG 金属。
- 集成：`tools/ui-inject.mjs` 把同一运行时注入 composer 发送/停止按钮；覆盖层 `pointer-events:none`，不改变布局/尺寸/命中区，可逆。

### 输入框皮肤

- 在 `特效 → 输入框皮肤 → 调整` 中点击卡片即可应用；`无皮肤` 关闭，`自定义图片` 打开文件选择器。
- 浅色皮肤建议 35% 左右遮罩，深色皮肤建议 10–15%；遮罩用当前主题画布色，保证输入文字可读。
- 内置皮肤在根目录 `skins.json`，每条为 `{ id, name, nameEn, tone, veil, image }`，`image` 使用 `data:image/svg+xml,...`。追加条目后重新打开面板或修改一次界面设置即可看到；单条图片上限 96K 字符、总计 200K，较大的照片请用自定义图片槽。
- **冰晶（Frosted Crystal）** 是程序化 Canvas 皮肤，不依赖固定背景图：左下 + 右上非对称冰晶、细密分叉、微型网状、颗粒与点阵，中心保持干净；支持冰晶颜色、纹理密度、透明度、边角覆盖、颗粒大小、复杂度、装饰位置，以及静态 / 动态生长 / 微光闪动三种模式；跟随明暗主题，并在 reduced-motion 下退化为静态。
- 自定义图片只在面板内压缩（WebP/JPEG，≤160K 字符）并存入本机 `ui-config.json`，不会上传。

### Agent 身份色

- Claude、Codex、Antigravity、Gemini、Qoder、Cursor、OpenCode、Kimi 各有稳定的明暗双主题强调色；未知 Agent 用名称哈希得到确定的冷色，不会每次随机。
- 面板中的 Guard 机器人卡、审计来源和请求/会话行使用同一套颜色；主界面的当前活跃 Agent 通过 `ui-live.json` 发布为 `data-powertools-agent`，只对输入框光效、状态栏细线、活动侧栏卡和思维球做克制染色，不覆盖用户已选调色板。
- Orca 1.4.310 不暴露稳定的“每个标签页/每条消息属于哪个 Agent”属性，因此不按标签页或消息逐个染色。请求页的“当前聊天”使用注入器从**前台标签页**读取的只读会话 ID（`ui-focus.json` → `dashboard.focus`），不按最近活动推断；没有前台会话证据时明确显示不可用。全局注入的“当前活跃 Agent”身份色仍只用于克制染色，并在没有 `agents.list` 会话时保持原样。

### 守卫与审计

`守卫` 页签读取后台 hooks worker 的只读接口（`guard.status` / `phases.snapshot` / `audit.list` / `audit.clear` / `guard.journal`），本面板不注册 hook、不修改规则：

- **Agent 运行中心**：顶部 8 项全局指标；每个真实会话一张工业机器人卡（搜索、状态/工作区筛选）；运行健康条按真实模式、需关注数量和会话状态比例绘制，需关注数量取全局审计（含未映射记录），审计不可用或读取达到上限时显示“未知”而不是“无需关注”（无动画、无伪造趋势）；指挥中心用真实事件绘制拓扑并支持缩放/拖动/适应。打开守卫时优先选中 `dashboard.focus` 的前台会话，即使 `agents.list` 未列出也会以真实 session id 建立根节点；守卫分别显示前台会话与正在查看的会话，手选会话或操作回放会保留当前查看项，点击“跟随前台会话”继续自动跟随。journal 账本关闭或没有可关联 hook 时，若存在该会话的真实请求轮次，会用 `dashboard.session` 的有界请求视图显示最近 5 条“请求记录”节点和完整时间线（明确不是工具调用，也不参与守卫风险/覆盖统计）；没有记录时区分暂无事件、请求视图不可用与无可归属事件，并提供“该会话请求”、加载/重试和审计定位入口。执行时间线支持暂停、前后步进、拖动与速度回放；安全中心展示模式、规则、覆盖范围与风险/拦截；审计表支持会话/Agent/工作区联动筛选、搜索、分页、详情与清空。只有带真实 `agents.list` / journal 会话 ID 的会话才提供“该会话请求”，点击后切到请求页并按该会话服务端筛选，不会为终端哈希或位置生成的内部键伪造请求关联。需关注列表标注“当前会话 / 全局”范围；全局风险和未映射审计行保留“定位审计”。没有可关联事件时显示明确空态，不伪造节点或关系。
- **守卫模式**：`off` / `audit` / `enforce`，来自设置 `guardMode` 与 `guard.status`；面板只展示，不提供切换。
- **规则**：R1 灾难性 Shell 命令、R2 常见凭据读取、R3 Orca 发起的灾难性终端写入；R2/R3 默认只审计。
- **审计表**：时间 / 来源 / 工具 / 决策 / 规则 / 脱敏摘要 / 工作区；支持决策与来源过滤、搜索、每页 100 条分页；最近最多读取 1000 条（受 `auditMaxEntries` 限制），超出时在表头提示。
  “查看审计”和“定位审计”会展开审计表。定位时，若筛选条件隐藏了目标记录，会重置筛选并跳到目标页。清空审计需在面板内确认。
- **阶段时间线**：每个终端最近 20 个推断阶段（prompt / working / tool / blocked / waiting / done / guard-deny）。
- **Journal 会话账本（实验，默认关闭）**：设置 `journalLedger` 打开后，worker 只读打开 Orca 内部的 `agent-session-domain.db`（`PRAGMA query_only = ON`），按 `session_id` 查询 `journal_items` 中的工具调用、问题/审批、diff、压缩、agent-start/handoff 与子 Agent 分组，并用 12 位 `callIdHash` 把审计事件精确归属到会话。只返回工具名、状态、时间、哈希 ID、脱敏文件名/命令首词与计数；不返回提示、消息正文、工具输入/输出、diff 补丁、问题文本或凭据。该表是 Orca 内部非公开 schema，升级后可能失效：探测失败或数据库不可用时接口返回 `{ available: false, reason }`，面板保留原有守卫视图。单次最多 8 个会话、每会话 400 条事件，并受 1200 条响应预算限制；缓存按数据库/WAL 时间戳 + 会话 + 上限失效。
- **清空**：二次确认后调用 `audit.clear`，删除 `audit.jsonl` 与 `audit.1.jsonl`。
- **边界**：只有 Claude Code 的工具调用可被 deny；其他 Agent 仅记录，SSH/WSL 不 hook，手动输入/手动提交 prompt 不触发，原生审批按钮无法点击，也不改写工具参数或 prompt。
- 审计写入插件自己的 `%APPDATA%\orca\orca-fx\audit.jsonl`；不写 Orca 数据库、不读取凭据。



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
orca plugin inspect . --json
orca plugin test .
orca plugin dev load .
orca plugin open local.fx
orca plugin dev reload .
orca plugin dev unload .
```

`orca plugin dev load .` 会打印审批指纹；按提示执行 `--approve <fingerprint>`。修改 `src/` 或 `panels/` 后保存即可重载。

## 目录

```text
orca-plugin.json                # manifest v2, trusted-worker, marketplace metadata
LICENSE                         # MIT 许可
NOTICE.md                       # 版权与第三方组件声明
RELEASE.md                      # 发布说明
assets/icon.png                 # 128×128 插件图标（清单引用）
assets/cover.png                # 1600×1000 16:10 封面（清单引用）
docs/images/                    # 面板截图（文档使用）
docs/MARKETPLACE.md             # 社区市场上架说明与规则证据
docs/PROVENANCE.md              # 参考原型来源与归档说明
assets/quiet-bg/dark/           # 六款深色背景纹理（浅色变体见 assets/quiet-bg/）
assets/corner-charms/           # 六款透明 WebP 输入框角饰素材（本地读取，不依赖外部图片）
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
panels/dashboard/index.html     # FX for Orca 单面板（特效/概览/请求/守卫/关于）
panels/dashboard/visual.css      # 面板唯一样式源（内联样式已合并到这里）
panels/dashboard/corner-charms.js # 输入框角饰核心渲染器（面板预览与注入器共用）
panels/dashboard/corner-charms.css # 输入框角饰覆盖层样式（仅作用于 .fx-corner-charm）
panels/dashboard/skin-renderers/ # 12 款程序化材质渲染器（面板预览与注入器共用）
themes/                         # FX for Orca 石墨 / 纸张 应用主题
terminal/                       # 同名终端配色
tools/powertools-ui.css         # 主界面注入的 CSS
tools/ui-inject.mjs             # 本地 CDP 注入器
tools/corner-charms-runtime.mjs # 输入框角饰注入宿主（真实 composer、工作状态、确认发送与清理）
tools/powertools-ui.cmd         # Windows 启动入口
tools/restart-with-delay.cmd    # 延迟重启并注入（当前对话会结束）
```

## 设置

设置项（`refreshSeconds` / `language` / `currency` / `usdToCny`）的键名、默认值、范围与枚举以 `orca-plugin.json` 的 `contributes.settings` 为唯一来源，不再在本文件重复维护。

## 说明

- manifest id 为 `fx`，显示名为 `FX for Orca`，publisher 由安装来源推导：社区目录安装键为 `null-mat.fx`，本地开发文件夹面板显示为 `local.fx`；仓库名仍为 `orca-fx`。
- **身份变更说明**：从 `orca-fx` 改为 `fx` 会改变 Orca 中已安装/索引的插件身份（旧本地键 `local.orca-fx` → `local.fx`，社区目录键为 `null-mat.fx`），因此 Orca 自身的插件设置、审批与启用状态可能需要重新确认或会重置。插件自定义数据目录仍保留为 `%APPDATA%\orca\orca-fx`，并继续从旧 `agy-powertools` 目录迁移 `ui-config.json` / `ui-status.json` / 审计日志，现有配置与审计不会丢失。
- 版本、插件 id 与最低 Orca 版本以 `orca-plugin.json` 为准（当前 `0.2.1` / `>=1.4.310`）。
- 市场元数据（`license` / `repository` / `author` / `icon` / `cover`）与仓库资产见 `orca-plugin.json`、`assets/`；上架规则证据与风险说明见 [docs/MARKETPLACE.md](docs/MARKETPLACE.md)。
- 费用只对已知模型（Gemini 4 系列、Claude Opus/Sonnet 5.5）估算；未知模型显示 `—`，不会猜价。
- `src/vendor/database.mjs` 与 `protobuf.mjs` 复制自 agy-powertools（MIT），见 `src/vendor/NOTICE.md`。
