# Orca FX · 圆形液态金属发送按钮重构报告

日期：2026-12-17 · 分支：`NULL-mat/fx-metal-button`（基于 `main` HEAD `e89cba0`，未提交）

## 1. 完成摘要（逐材质）

| 材质 | 实际表现 |
| --- | --- |
| 液态银 `silver` | 宽幅自然弯曲的镜面反射带、银白高光、深色暗部，连续曲面 + 双层金属倒角；`bend 0.85` 的液态流动感最强。 |
| 镜面铬 `chrome` | 极低粗糙度（0.045），清晰的黑白反射分界与锐利银白高光，流体纹理显著少于液态银。 |
| 彩色铬 `chromatic` | 银白镜面基底，色散集中在曲面/边缘，呈淡粉、冰蓝、青、淡紫；保留金属明暗与近白高光，不是整面彩虹。 |
| 钛金属 `titanium` | 低饱和冷灰、中等粗糙度（0.42）、宽而柔和的环境反射与细腻工业颗粒，镜面高光被明显收敛。 |
| 液态金 `gold` | 深金暗部 + 香槟金中间调 + 近白金色高光，厚倒角与清晰曲面层次；没有黄色霓虹环。 |
| 深色金属 `dark` | 石墨黑/深蓝灰主体，低亮度，边缘与局部曲面产生银蓝色反光。 |
| 磨砂金属 `brushed` | 细密方向性拉丝（屏幕空间确定性条纹，非随机噪点）、较高粗糙度、宽幅柔光与漫反射。 |
| 极光金属 `aurora` | 冷色镜面基底 + 青/蓝/紫光谱沿曲面反射流动、交错融合，形成立体虹彩金属。 |

表现形式：`rim`（真实厚度金属环：外缘高光 + 暗槽 + 内倒角 + 材质环）、`full`（完整金属曲面，中心轻微内凹保证箭头对比）、`local`（深色主体 + 有方向的局部镜面高光与边缘光）。

运动：`static` 冻结时间相位但保留指针交互；`flow` 宽幅光带弯曲移动；`sweep` 压暗镜面并让一个清晰镜面核心 + 渐隐尾迹沿边缘连续移动；`wave` 高频波纹使反射方向随曲面变化。

## 2. 实现

- 新渲染器 `panels/dashboard/metal-fx.js`（classic script）：
  - WebGL2 单共享上下文 + 一个全屏三角形；解析式曲面法线、程序化 studio 环境、粗糙度、双层倒角、色散、亮度 tone-map。
  - 八材质分支（tint / roughness / bend / grain / 特殊高光）、三表现分支、四光影 uniform、四运动结构分支。
  - 光标反射：随指针位置/距离移动的局部 glint，离开后由弹簧插值恢复；液态形变使用欠阻尼弹簧回弹。
  - 箭头可读性：读取原生按钮 `currentColor` 亮度，深色箭头时中心使用中间调金属圆盘，浅色箭头时中心加深；不改图标本身。
  - 邻近反射：仅对显式传入的目标生成固定定位、低透明度、随距离衰减的柔光层，并在销毁时恢复目标样式。
  - Canvas 2D 逐像素降级（同一套材质/运动/光影数学），CPU 光栅上限约 132px、20fps；WebGL 不可用时自动切换。
  - 共享 rAF 调度、IntersectionObserver 不可见暂停、`prefers-reduced-motion`、`destroy()` 完整恢复/清理、构建号防止旧闭包复用。
- `panels/dashboard/liquid-metal.js` 重写为 Orca 适配器：
  - 同时匹配 `composer-primary`（发送）与 `composer-secondary`（停止）的 `icon-round` 按钮。
  - 真实宿主触发：编辑器 input/focus/blur/keyup/compositionend、`data-native-chat-working` 属性、resize/scroll/visibilitychange。
  - 400ms 轻量对账，React 替换按钮后自动重新挂载；重新注入时平滑更新，禁用时销毁。
- `panels/dashboard/metal-preview.js`：面板预览挂载 32px 真实圆形主体 + 邻近卡片；材质 chips 使用同一渲染器的实时圆形缩略图。
- 配置模型 `src/ui/liquid-metal.ts`：
  - 八材质、三表现、四运动、四触发、四光影、形变与 9 个参数（`reflection`/`highlight`/`roughness`/`edgeWidth`/`haloRange`/`dispersion`/`speed`/`bendStrength`/`cursorRange`）。
  - `roughness: null` 跟随材质；旧配置（`liquid-gold`/`border`/`ring-sweep`/`content`/`glow`/`deform`/`reflectionStrength` 等）自动迁移，布尔 `reflection` 不会被误当作数值参数。
  - 切换任一维度不会重置其它维度；材质切换仅让 roughness 回到“跟随材质”，并应用该材质推荐色散。
- 面板 `index.html` / `visual.css`：
  - 新 chip 值（`rim/full/local`、`halo/environment`、`sweep`、`typing`），9 个参数滑杆与“跟随材质/手动覆盖”反馈。
  - 材质 chips 生成真实圆形按钮缩略图（窄栏自动换行），保留全部原有分组胶囊、滑动条、触发方式、暂停/重置/总开关。
- 注入器 `tools/ui-inject.mjs`：嵌入 `metal-fx.js` + 适配器；`metal-fx.js` 先于适配器执行；保留 `powertools-metal` 属性与单实例锁。

零运行时依赖，未新增安装包。

## 3. 测试与验证

- `orca plugin test .`：**587 passed / 0 failed**，60 个测试文件，约 120s。
  - 覆盖八材质预设、三表现、四运动、四触发、四光影、参数解耦、旧配置迁移、配置持久化、运行时材质表与 typed model 对齐、触发器门控、共享 rAF 停放/唤醒、卸载恢复、邻近反射目标、注入器嵌入、CPU 逐像素降级回归（含本次修复的 `width` 变量遮蔽 bug）。
- `orca plugin validate .`：`orca-plugin.json: ok`，`local.fx 0.2.0 (trusted-worker)` 校验通过。
- 实机 WebGL2：在真实 Orca 渲染器与 Chrome ANGLE 中均 `mode: webgl2`，箭头保留原生 SVG/事件，canvas 图层 `pointer-events:none; aria-hidden; z-index:-1`。
- 发送验证：合成 click 触发了原生按钮并发送了一条测试消息 `draft`（随后收到 Agent 响应）；同时验证了点击命中处是 BUTTON（画布不在命中栈），原生禁用态/命中区域未被替换。
- 高 DPI：`devicePixelRatio=2` 下 32px 按钮箭头清晰、无过曝；截图见 `dpi2-silver-full.png` / `lab-dpi2-silver-full.png`。

## 4. 截图

目录：`orca-metal-v2/screenshots/`（69 张，已剔除失败/全黑尝试）。

真实 Orca 按钮（当前运行时通过 CDP 直接注入到宿主页面）：
- 材质：`material-silver.png`、`material-chrome.png`、`material-chromatic.png`、`material-titanium.png`、`material-gold.png`、`material-dark.png`、`material-brushed.png`、`material-aurora.png`
- 表现：`surface-silver-{rim,full,local}.png`、`surface-gold-{rim,full}.png`
- 触发：`trigger-typing-empty.png`（隐藏）、`trigger-typing-cjk.png`（中文输入显示）、`trigger-always.png`
- 尺寸：`size-24.png`、`size-32.png`、`size-48.png`；实机 40px 抓取因窗口状态失败，由 lab 覆盖
- 高 DPI：`dpi2-silver-full.png`
- 卸载：`before-uninstall.png`、`uninstalled.png`
- 真实输入框概览：`real-composer-overview.png`

稳定 lab（Chrome 158 / 同一 `metal-fx.js` 与 shader，用于覆盖矩阵和交互）：
- `lab-materials-surfaces.png`（8 材质 × 3 表现）、`lab-motions.png`（8 材质 × 4 运动）、`lab-lights.png`（四光影）、`lab-sizes-row.png`（24/32/40/48）、`lab-stage.png`
- 材质特写：`lab-close-{silver,chrome,chromatic,titanium,gold,dark,brushed,aurora}.png`
- 表现特写：`lab-surface-{silver,gold}-{rim,full,local}.png`
- 运动关键帧：`lab-motion-{static,flow,sweep,wave}-{a,b}.png`
- 光标反射：`lab-cursor-upper-right.png`、`lab-cursor-lower-left.png`、`lab-cursor-off.png`
- 液态形变：`lab-bend-on.png`、`lab-bend-off.png`
- 邻近反射：`lab-neighbor-on.png`、`lab-neighbor-off.png`
- 触发：`lab-trigger-typing-empty.png`、`lab-trigger-typing-active.png`、`lab-trigger-focus-blur.png`、`lab-trigger-focus-active.png`、`lab-trigger-always.png`
- 高 DPI：`lab-dpi2-silver-full.png`
- CPU 降级：`lab-cpu-materials.png`、`lab-cpu-motions.png`、`lab-cpu-close-silver.png`、`lab-cpu-close-gold.png`
- 卸载：`lab-before-uninstall.png`、`lab-uninstalled.png`（layers=0，isolation/overflow 恢复为空）

复现工具（非运行时依赖）：`orca-metal-v2/lab.html`、`orca-metal-v2/tools/*.mjs`。

## 5. 未实现 / 近似 / 未验证

1. **真实宿主的插件注入器被并发任务切到别的开发目录**：运行中的 `local.fx` dev 目录在验证期间被另一个 worker 切到 `C:\Users\YQSL\orca\workspaces\orca插件\fx-quiet-bg`，注入器长期持有旧运行时（version 1），因此实际 Orca 截图通过 CDP 直接注入本工作区当前 `metal-fx.js` / 适配器完成；任务结束时已把 `local.fx` 重新启用回该并发目录，未强行覆盖其他 worker。本工作区改动未提交。
2. **工作触发实机截图缺失**：抓取时当前会话没有 Agent 处于 `data-native-chat-working="true"`；逻辑由单元/集成测试和真实属性读取验证，lab 用 `setTyping/setFocused/setActive` 覆盖了状态门控。
3. **浅色主题未实机截图**：只验证了深色主题。箭头可读性做了自适应（读取 `currentColor` 亮度），但浅色主题的完整视觉未截图核对。
4. **面板预览/材质缩略图未取得实机截图**：插件面板由并发 dev 目录提供；面板代码、缩略图挂载路径与测试已通过，但没有在真实面板 webview 中截图。
5. **非物理 PBR**：环境为解析式程序化 studio 反射，不是 ray tracing/真实 HDR 环境贴图；不是对参考图的逐像素复刻。
6. **性能未做低端 GPU/多窗口长会话压测**：WebGL2 使用共享上下文/共享 rAF；CPU 降级有 132px 与 20fps 上限，但未在低端机器上量化。
7. **40px 真实按钮**：实机 40px 抓取因 Orca 窗口被最小化/改尺寸而失败；lab 的 `lab-sizes-row.png` 覆盖 24/32/40/48。
8. **一次测试消息**：发送功能验证时合成 click 发出了一条内容为 `draft` 的测试消息，Agent 已响应；这是验证副作用，特此说明。
9. **卸载样式恢复**：干净挂载时恢复挂载前 inline 样式；在已被旧运行时装饰过的按钮上，恢复的是挂载时快照（可能包含旧效果的 `isolation/overflow`）。真实首次挂载路径由 lab 验证为恢复为空。
