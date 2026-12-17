# Orca FX 状态信号重构 — 交付报告

实现日期：2026-12-17 · 工作树：`NULL-mat/fx-status-signal`（未提交，保留工作区 diff）

## 一、完成摘要（逐动效）

12 种独立 Canvas 2D 动效都通过同一个引擎（`panels/dashboard/status-fx.js`）注册、调度与绘制。状态栏、侧栏与面板缩略图共用该引擎。

| 动效 | 运动结构 | 默认位置 | 截图 |
| --- | --- | --- | --- |
| `fiber` 光纤流动 | 单条带拖尾光束往返 | top/bottom/both/local/dots/wave | `screenshots/status/fiber-*.png` |
| `pulse` 能量呼吸 | 整条带的明暗呼吸 + 分段光晕 | 同上 | `screenshots/status/pulse-*.png` |
| `soft` 液态柔光 | 多段错相柔光斑 | 同上 | `screenshots/status/soft-*.png` |
| `digital` 数字脉冲 | 三组像素方块追逐 | 同上 | `screenshots/status/digital-*.png` |
| `spectrum` 装饰频谱 | 高低谱柱（装饰性，非真实音频） | 同上 | `screenshots/status/spectrum-*.png` |
| `pixel` 像素传输 | 方块点亮/熄灭网格 | 同上 | `screenshots/status/pixel-*.png` |
| `gather` 双向汇聚 | 两侧光束向中心汇聚 + 中心脉冲 | 同上 | `screenshots/status/gather-*.png` |
| `particle` 轨道粒子 | 带相位的粒子沿轨道摆动 | 同上 | `screenshots/status/particle-*.png` |
| `aurora` 极光波动 | 三条正弦波带 | 同上 | `screenshots/status/aurora-*.png` |
| `neural` 神经信号 | 节点链 + 脉冲放电 | 同上 | `screenshots/status/neural-*.png` |
| `lattice` 晶格充能 | 等宽晶格逐格充能 | 同上 | `screenshots/status/lattice-*.png` |
| `comet` 彗星拖尾 | 长拖尾 + 亮核彗星 | 同上 | `screenshots/status/comet-*.png` |

另含 `static`、`activity`、`history` 三种数据模式。

## 二、真实数据接入（无虚构）

- **状态**：worker 订阅真实 `agent.status.changed`，写入 `ui-live.json` 的 `status/statusRaw/statusAt/history/sessions`；injector 再合并状态栏 DOM 的 `data-agent-activity-status`、`[data-native-chat-working]` 以及 `agents.list` 的真实会话。未知状态只映射为 `idle`，不猜测。
- **活动波形**：`EventActivityMeter` 统计真实 hook 事件（`agent.tool.before/after`、`agent.prompt.before`、`agent.status.changed`）的每秒频率，归一化到 0–1（4 事件/秒 = 1.0），无数据时引擎画静态基线。截图 `screenshots/real/02-activity-live/status.png` 使用实测样本。
- **历史微时间线**：真实状态变化时间戳，worker 保留最近 500 条（并在 worker 重启时从 `ui-live.json` 恢复），引擎画面只展示最近 5 分钟。截图 `screenshots/real/03-history-live/status.png`、`screenshots/data/history-timeline.png`。
- **多会话轨道**：侧栏按真实 `[data-testid="sortable-tab"][data-tab-id]` 会话表面建立独立 canvas；会话状态优先取 `agents.list` 中同一 sessionId 的真实状态，其次取 DOM `data-agent-activity-status`。本机 Orca 当前只暴露 1 个真实 tab + 1 个活动工作区卡片，因此 `multi/sidebar-tracks.png` 展示 2 条真实轨道，未虚构更多会话。
- `spectrum` 全称标注为“装饰频谱（非音频）”，界面和报告均不称其为真实音频。

## 三、配置与迁移

新增配置（`src/protocol.ts`、`src/ui/config.ts`、`src/ui/status-fx.ts`）：

`statusFxMode`（uniform/perState）、`statusFxMapping`（8 状态，字符串或 `{style,color}`）、`statusFxPosition`、`statusFxThickness`、`statusFxBrightness`、`statusFxSpeed`、`statusFxDensity`、`statusFxTrail`、`statusFxGlow`、`statusFxColor`、`statusFxFps`、`statusFxAnimated`、`sidebarPosition`。

- 默认：`perState`、`working=particle`、`both`、4px、65%、45%、密度/拖尾 100%、光晕 60%、45fps。
- 统一模式与按状态模式同时保存，互不覆盖。
- 旧配置迁移：`sweep→fiber`、`glow→soft`；旧 `statusEffect` 存在时迁移为 `uniform`，保留用户原有观感；`sidebarStyle` 的 `sweep/pulse-inner/pulse-outside` 同样映射。
- 面板：状态组为分组式胶囊 + 12 个动态缩略图（同一引擎），窄栏自动换行；侧栏组使用 12+3 动效胶囊、6 位置胶囊与配色。截图见 `screenshots/panel/`。

## 四、文件清单

新增：
- `panels/dashboard/status-fx.js` — 无依赖 Canvas 引擎（15 样式、8 状态、6 位置、统一 RAF、DPR≤2、可见性暂停、reduced-motion、fps 上限、CPU 降级、dispose）
- `panels/dashboard/status-fx-preview.js` — 面板实时预览与 12 缩略图
- `src/ui/status-fx.ts` — 词汇表、状态映射、迁移、清洗、Node 侧解析
- `tools/status-fx-options.mjs` — injector 侧共享词汇与设置/实时数据序列化
- `tools/status-fx-runtime.mjs` — CDP 注入宿主：状态栏 + 每个真实会话轨道、DOM 观察、销毁
- `src/ui/status-fx.test.mjs` — 引擎/运行时/词汇一致性测试

修改：
- `src/protocol.ts`、`src/ui/config.ts`、`src/ui/config.test.ts`
- `src/ui/agent-live.ts`、`src/ui/agent-live.test.ts`、`src/hooks/register.ts`、`src/worker.ts`
- `tools/ui-inject.mjs`、`tools/powertools-ui.css`
- `panels/dashboard/index.html`、`panels/dashboard/visual.css`
- `src/ui/panel-contract.test.mjs`、`src/metrics/observer.test.mjs`

## 五、验证

- `orca plugin test .` → **607 / 607 通过**（0 fail，约 88s；原基线 595，新增 12 个测试）。
- `orca plugin validate .` → `orca-plugin.json: ok`。
- 实机：真实 Orca 状态栏、真实侧栏 tab/活动工作区卡片、真实 `ui-live.json` 数据；`real/` 下保存 `status.png`、`sidebar.png`、`diagnostics.json`。
- 截图统计：212 个文件。`status/` 84（12×6 + 12 个关键帧）、`sidebar/` 84、`states/` 10、`modes/` 2、`data/` 3、`multi/` 2、`narrow/` 2、`theme/` 2、`cleanup/` 1、`real/` 9、`panel/` 9。
- 性能观测：真实注入时 `drawCost` 约 0.1–1.4ms/帧，45fps 上限；`degraded=false`（未做重载压力测试）。

## 六、如实列出的未实现 / 近似 / 未验证项

1. **仅一个真实会话可见**：当前 Orca 窗口只暴露 1 个会话 tab 和 1 个活动工作区卡片；多会话分轨由运行时按每个真实 tab 建立，但本次截图没有多个并行 Agent 的实拍。单测覆盖多实例/多轨道。
2. **`thinking` 状态**：Orca 当前不产生 `thinking` 状态字符串，代码只在 DOM 真实出现 `data-agent-activity-status="thinking"` 时使用；没有为了截图伪造该状态。
3. **完成/失败的真实过渡**：实机 `real/` 截图未恰好捕获到完成/失败瞬间；`states/` 截图使用面板/引擎的受控预览状态（真实时间戳、非随机）验证“短暂过渡后静态”。真实 `agent.status.changed` 的 completed 事件已出现在 `real/01/diagnostics.json` 的 history 中。
4. **活动波形归一化**：固定 4 事件/秒 = 1.0；不是 token/s。若 hook 事件稀疏，波形会很低或为基线，这是实测结果而非缺陷。未接入 token 速度（现有指标是请求级，不是实时流）。
5. **频谱**：`spectrum` 是装饰性频谱，与音频无关。
6. **窄侧栏**：`narrow/` 使用 760px 视口；侧栏本身仍为 220px，没有把 Orca 侧栏拖到更窄的极限；面板在 393px 窗口下已实拍换行。
7. **主题**：`theme/dark.png`、`theme/light.png` 为真实状态栏；侧栏主题未单独逐一截图。
8. **多窗口 / 长时间运行 / 中文输入法**：未单独实拍验证；渲染层 `pointer-events:none`、`aria-hidden`、不 mounted 到 input，理论上不影响输入与布局。滚动性能只测了 `drawCost`，未做长列表压力测试。
9. **CPU 降级**：实现为绘制耗时 >18ms 连续 20 帧则将 fps 减半至最低 20；本次没有制造高负载来触发实拍。
10. **历史持久化**：worker 会从 `ui-live.json` 恢复真实历史（最多 500 条），但文件本身不是长期数据库；插件重装/清空数据目录后历史为空。
11. **开发目录 50MB 限制**：仓库含 63MB 参考截图，`orca plugin dev load` 会报 `plugin exceeds the 52428800-byte limit`。实机验证使用了一个排除参考截图的 6.7MB 最小副本（`C:\Users\YQSL\AppData\Local\Temp\fx-status-live`）加载新代码。验证后已将 `local.fx` 恢复为主仓库代码的最小副本 `C:\Users\YQSL\AppData\Local\orca-fx-main-live`，并恢复原 `ui-config.json`；当前 Orca 运行的是原功能，不是本次新代码。若要长期使用新代码，请把这些参考截图移出插件目录后再 `orca plugin dev load` 工作树。

## 七、截图目录

`orca-status-fx/screenshots/`

- `status-contact.png` / `sidebar-contact.png`：12 动效 × 6 位置总览
- `status/`、`sidebar/`：逐动效逐位置实拍（含 `both` 的第二关键帧）
- `states/`：8 状态过渡；completed/failed 另有 settled
- `modes/`：uniform vs per-state
- `data/`：实测活动波形、历史时间线
- `multi/`：状态栏 + 侧栏多表面总览、全窗口
- `narrow/`、`theme/`、`cleanup/`
- `real/01-per-state-default`、`real/02-activity-live`、`real/03-history-live`：真实注入器 + 真实 `ui-live.json`（含 `diagnostics.json`）
- `panel/`：面板状态组、缩略图/胶囊、位置与滑条、侧栏组
