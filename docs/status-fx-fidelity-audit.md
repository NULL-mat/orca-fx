# 状态栏提示效果 · 参考源码保真度核查与修正

日期：2026-12-18 · 工作树：`NULL-mat/fx-status-fidelity`（基于 `main` 的 `fb32713`，未提交）

## 一、结论

**确实使用了参考代码。** `panels/dashboard/status-fx.js` 是参考 `status-fx.js` 的同源移植：12 个动效的绘制公式、调色板、亮度包络、`beam/glow/particle/pixel/aurora` 算法、`states` 表与 demo 一致，不是原来的扫光/呼吸实现。

**“实际效果与 demo 不一致”的根因不是没有用参考代码，而是 v0.2.0 移植时改写了参考的几何：**

1. `bandHeight()` 把 `fiber/comet/gather/pulse` 也放进“高带”列表，并把高带从参考的 **12px** 改成 **14px**。结果：这四种动效的 4px 光束从宿主上/下边缘被推到带中央（top 位置 `mid` 从 4 变成 7），光晕半径从 8 变成 14，`both` 在 24px 宿主的上下轨间距从 16px 变成 10px。
2. `local` 位置在无测量矩形时垂直居中（`y=(h-band)/2`），而参考是固定在宿主顶边 `x=6, y=0`；有测量矩形时还会用整行高度 `max(localRect.h, band)` 再次居中。
3. 面板 12 个缩略图用 `position:'both'`、`thickness:2.5`、`speed:.6`、`fps:30`，并跟随用户亮度/速度；参考 gallery 是 `top`、`2.8px`、`.85` 亮度、`45fps` 的固定参数。所以缩略图比 demo 暗、且多出一条下轨。
4. 无效 style/position 的归一化回退值从参考的 `fiber/top` 被改成 `particle/both`（对合法输入无影响，但保真度上应还原）。

以上 4 处已修正。修正后，在相同输入、相同 clock 下把两个引擎的 Canvas 2D 调用逐条对比（15 风格 × 6 位置 × 8 状态，冻结 `Date.now`）：**0 处差异**。

## 二、代码来源核对

### 2.1 参考目录

- 仓库 `orca-status-fx/status-fx.js`、`demo.html`、`README.md`、`PROMPT.md`、`test.py`
  与 `D:\Users\Downloads\orca-status-fx-source (1)\orca-status-fx\` 逐文件 **内容相同**（仅 CRLF/LF 换行差异；`(1)` 与无 `(1)` 的下载目录也内容相同）。
- 仓库多出的 `STATUS-FX.md` 是上一轮交付报告，不属于参考源码。

### 2.2 仓库引擎与参考引擎

| 项目 | 参考 `status-fx.js` | 仓库 `panels/dashboard/status-fx.js` | 结论 |
| --- | --- | --- | --- |
| 12 动效绘制公式 | `paint()` 的 12 个 `case` | 逐行展开的同公式 | 修正后逐调用一致 |
| 调色板 / `STATES` | 8 状态颜色与默认 style | 相同颜色；`working.style` 为 `particle` | 见 2.3 |
| 亮度/速度/密度/拖尾/光晕 | `alpha*B`、`time=t*(.2+speed*1.8)` 等 | 相同 | 一致 |
| 帧调度 | 共享 RAF、fps 上限、可见性暂停 | 相同，另加 CPU 降级、rect 可见性 | 不改变画面 |
| DPR | `min(devicePixelRatio,2)` | 相同 | 一致 |
| `bandHeight` | 5 个高动效 → 12，否则 8 | **曾为 9 个高动效 → 14，否则 8** | 已还原为参考 |
| `local` | `x=6,y=0,w=min(w-12,110),h=band` | **曾垂直居中/使用整行高度** | 已改为顶边 + 参考宽度上限 |
| `normalize` 回退 | `fiber` / `top` | **曾为 `particle` / `both`** | 已还原 |

所以：**引擎来源是参考代码，但上一版在两处几何上做了改写**；这正是“看起来不像 demo”的直接原因。

### 2.3 默认值：插件采用 demo 的 initial 配置，而不是引擎的 DEFAULTS

参考引擎 `DEFAULTS` 是 `working=fiber`、`position=top`、`thickness=2`；但 `demo.html` 的 initial 配置是 `mapping.working='particle'`、`position:'both'`、`thickness:4`。插件持久化默认采用后者（`perState`、`working=particle`、`both`、4px、65%、45%、100%/100%、60%、45fps），与 demo 实际首屏一致。

有意保留的差异：

- **uniform 模式**的 style 取持久化的 `statusEffect`（默认 `particle`），而 demo 的 uniform 初始值是 `fiber`。这是为了保留用户已有的统一动效选择，不改变其观感。
- 参考 `STATES.working.style` 是 `fiber`；插件默认 mapping 显式写了 `working → particle`（同 demo），引擎回退值不参与实际渲染。

## 三、逐项核对

### 3.1 参数映射

| 面板/demo 值 | 运行时/预览传入引擎 | 参考语义 | 结论 |
| --- | --- | --- | --- |
| 亮度 65 | `0.65` | 0–1 乘子 | 一致 |
| 速度 45 | `0.45` | 0–2，`t*(.2+speed*1.8)` | 一致 |
| 厚度 4 | `4` | 1–5px（参考 clamp） | 4px 一致 |
| 密度 100 | `1` | 0.2–2（面板 20–200 ÷100） | 一致 |
| 拖尾 100 | `1` | 0.25–2（面板 25–200 ÷100） | 一致 |
| 光晕 60 | `0.6` | 0–1 | 一致 |
| fps 45 | `45` | 10–60 | 一致 |
| 颜色 `#RRGGBB` / 空 | `null` 或 hex | 状态默认色 | 一致 |

面板预览 `statusFxPreviewOptions()` 与注入器 `statusFxSettings()` 使用同一套 ÷100 映射。

### 3.2 状态映射

| 状态 | 默认动效 | 默认颜色 | 与参考 |
| --- | --- | --- | --- |
| working | particle | `#78aaff` | demo 的 `mapping.working=particle`；参考引擎回退 fiber |
| thinking | pulse | `#b69aff` | 一致 |
| tool | digital | `#66dbe8` | 一致 |
| waiting | pixel | `#e6bd71` | 一致 |
| approval | pulse | `#ffb657` | 一致 |
| completed | soft（用户当前配置为 history） | `#65d6a1` | 一致 |
| failed | static | `#f07880` | 一致 |
| idle | static | `#8992a6` | 一致 |

- **perState**：先看 `mapping[state]`（字符串或 `{style,color}`），否则用状态默认；`color` 的优先级为全局颜色 > 状态绑定颜色 > 状态默认色。
- **uniform**：style 只取 `statusEffect`，状态只决定颜色；sidebar 在 uniform 下还会用调色板首色作为颜色。
- 真实状态字符串映射：`working/monitoring→working`、`tool/tooling→tool`、`permission/approval/blocked/guard-deny→approval`、`done/completed/unread→completed`、`failed/error/interrupted/unconfirmed→failed`、`idle/inactive/''→idle`；未知值一律 `idle`，不猜测。

### 3.3 位置

| 位置 | 参考几何 | 修正后 |
| --- | --- | --- |
| top | `x=5,y=0,w=w-10,h=band` | 一致 |
| bottom | `x=5,y=h-band,w=w-10,h=band` | 一致 |
| both | 上下各一条 | 一致 |
| local | `x=6,y=0,w=min(w-12,110),h=band` | 无测量矩形时完全一致；有测量矩形时 x 从 6 起、宽最多 110、贴宿主顶边 |
| dots | 居中 `min(100,w*.28)`，强制 particle | 一致 |
| wave | 居中 `min(100,w*.28)`，强制 spectrum（`activity` 时 activity） | 一致 |

说明：参考在 `dots/wave` 下 band 仍按“配置的 style”计算（例如 fiber+wave 用 8px 带），插件保持一致，没有额外“修正”这个参考行为。

`local` 的宿主测量来自真实 `[data-usage-area]` / 真实文本节点（`localRectFor`），这是宿主适配，不凭空虚构；它不再改变垂直位置，只收窄/偏移水平槽位。

### 3.4 渲染

- `paint()` 的调色板、`alpha*B` 亮度包络、`beam` 渐变停靠点（普通 `.62`、彗星 `.89`）、`glow` 径向渐变、`particle` 的 hash 相位、`pixel` 的密度/步长、`aurora` 三条正弦、`lattice` 晶格、`history` 最近 5 分钟分段——均与参考逐调用一致。
- DPR 上限 2、canvas `inset:0`、`z-index:2`、`pointer-events:none`、`aria-hidden` 与参考相同。
- 额外实现（不改变画面）：用真实 DOM rect 判可见（替代 IntersectionObserver，Electron 下更稳）、CPU 耗时降级、状态时间戳合并、`setLocalRect` 宿主适配、诊断 API。
- 侧栏表面 fps 上限 30（状态栏 45），属于性能策略，不影响静帧外观。

### 3.5 预览与实机

- 面板预览与注入器加载的是**同一个文件** `panels/dashboard/status-fx.js`；面板 `status-fx-preview.js` 只是 `mount/update` 适配层。
- 预览参数与实机参数同源（÷100 映射、同一 mapping/position/fps）。
- 面板缩略图已改回参考 gallery 的固定参数：`top`、`.85` 亮度、`2.8px`、`.45` 速度、`45fps`；只跟随“允许动画/启用”两个全局开关，不再被用户亮度/速度改暗或改成双轨。
- 预览舞台高度 42→48px、缩略图舞台 34→40px，与 demo 的 48px 状态条 / 40px gallery tile 对齐。

## 四、修改文件

- `panels/dashboard/status-fx.js`
  - `bandHeight`：还原 12/8px 与 5 个高动效列表。
  - `local`：顶边锚定、`x≥6`、宽度上限 110；无测量矩形时与参考完全一致。
  - `normalize`：无效 style/position 回退 `fiber/top`。
- `panels/dashboard/status-fx-preview.js`
  - 12 缩略图改用 demo gallery 参数；更新循环只同步 animated/enabled。
- `panels/dashboard/visual.css`
  - `.status-preview__bar` 42→48px；`.status-thumb__stage` 34→40px。
- `src/ui/status-fx.test.mjs`
  - 新增“band geometry follows the reference renderer”回归测试（top/bottom/local/wave/24px 宿主）。

工作区 diff：4 个文件，+129/−29（不含本报告）。

## 五、验证

### 5.1 自动测试

- `orca plugin test .` → **615 / 615 通过**，0 fail，62 个测试文件（原基线 614 + 新增 1 个几何回归测试；任务给的基线 615 现已达到）。
- `orca plugin validate .` → `orca-plugin.json: ok`，exit 0。
- `node --test src/ui/status-fx.test.mjs` → 9/9。

### 5.2 引擎绘制调用级对比

用 jsdom + 记录型 Canvas 2D context，把参考引擎与仓库引擎在**同一输入、同一 clock、冻结 `Date.now`** 下运行：

- 15 styles × 6 positions × 8 states（含 `static/activity/history`）；
- 每个组合记录全部 `rect/fillRect/strokeStyle/moveTo/lineTo/...` 调用；
- 冻结时间后 **total diffs 0**。

脚本：`compare-engines.mjs`（证据目录内，需在仓库根目录运行）。

### 5.3 实机与截图

运行环境：Orca 主页面，插件 `local.fx`（dev），引擎 build `acfe56bacaed`；真实状态 `working`；真实状态栏 24px 高；侧栏为真实 session tab 与活动 worktree 卡片；用户配置 `position=wave`、`completed→history`。

证据目录：
`C:\Users\YQSL\AppData\Roaming\orca\agent-session-attachments\fx-status-fidelity-2026-12-18\`

| 文件 | 内容 |
| --- | --- |
| `01-reference-demo.png` | 参考 `demo.html` 原样截图（12 动效 gallery + 双层光轨主预览） |
| `02-engine-parity-motifs-positions.png` | 参考 vs 仓库引擎并排：12 动效 top + particle 的 5 种位置，肉眼一致 |
| `02b-engine-parity-8-states.png` | 参考 vs 仓库引擎并排：8 状态（working/thinking/tool/waiting/approval/completed/failed/idle）的动效与颜色，肉眼一致 |
| `03-live-window-wave.png` | 真实 Orca 窗口（wave 配置，状态栏中央实测波形） |
| `04-live-statusbar-wave.png` | 真实状态栏放大：`wave` 100px 居中谱线 |
| `05-live-statusbar-top-particle.png` | 临时把真实配置改为 `top` 后实拍：4px 粒子束贴顶边 |
| `06-live-statusbar-bottom-particle.png` | 临时改为 `bottom` 后实拍：粒子束贴底边 |
| `07-live-sidebar-tab-history.png` | 真实 session tab：`completed→history`、`both` 上下轨 |
| `08-live-sidebar-card-history.png` | 真实活动 worktree 卡片：同一引擎、同一状态 |
| `09-panel-status-group.png` | 面板状态组：主预览 + 12 缩略图（top 单轨、40px、4 列，与 demo gallery 同视觉语言） |
| `09b-panel-status-group-light.png` | 同上，浅色主题 |
| `10-statusbar-canvas-layer.png` | 真实状态栏 canvas 层单独导出（排除宿主 DOM 噪声） |
| `11-tab-canvas-layer.png` / `12-card-canvas-layer.png` | 侧栏 canvas 层单独导出 |
| `compare-engines.mjs` | 逐调用对比脚本 |

实拍过程中曾临时把 `statusFxPosition` 改成 `top/bottom/both` 以覆盖位置；**验收后已恢复为用户原值 `wave`**。`both` 的实拍因窗口在录制时被系统移动/遮挡而未取得稳定帧，位置一致性由 `02-engine-parity` 与面板预览覆盖。

## 六、仍未完全对齐 / 限制

1. **宿主高度不同**：参考 demo 状态条 48px，Orca 真实状态栏 24px。引擎几何相同，但同样 4px 的线在 24px 宿主里视觉占比更大、更贴近文字；这是宿主布局，不是引擎差异。
2. **uniform 默认 style**：插件用持久化的 `statusEffect`（默认 particle），demo 的 uniform 初始值是 fiber。为保留用户既有统一动效，未改。
3. **厚度 >5px**：参考引擎 clamp 到 1–5；插件面板允许 1–8（历史配置）。≤5 完全一致，6–8 时按插件语义绘制，参考无对应行为。
4. **local 的宿主适配**：有真实测量矩形时，槽位水平起点/宽度取宿主文字/用量区（仍保证 x≥6、宽≤110、贴顶），所以可能比 demo 固定的 `x=6,w=110` 略偏移；这是上一轮报告声明的“局部槽位跟随宿主文字占位”能力，保留。
5. **侧栏 fps**：侧栏独立轨道上限 30fps（状态栏 45fps），是性能策略；不影响静帧。
6. **面板缩略图布局**：面板按自身宽度自动 2/4 列，demo gallery 固定 4 列；每个 tile 的动效参数与视觉语言已一致。
7. **spectrum**：装饰性频谱，与音频无关（README/面板文案已注明）。
8. **completed/failed 过渡**：只有真实状态（非原创预览）才走“短暂扫过→静态”；与参考一致。实机未恰好捕获完成/失败瞬间，使用历史数据与面板受控预览验证。
9. **截图稳定性**：本机窗口在验证期间多次被系统缩放/移屏，个别 `Page.captureScreenshot` 元素裁剪会得到空帧；已改用“整窗截图 + 按 DOM rect 裁剪”和 canvas 层导出，保留的截图均为有效帧。
