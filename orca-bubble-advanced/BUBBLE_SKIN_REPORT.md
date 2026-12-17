# 用户气泡 24 款进阶皮肤 — 实现报告

分支：`NULL-mat/fx-bubble-advanced`（基于 `feat/v2-skin-integration` / `a36721d`）
工作区：`C:\Users\YQSL\orca\workspaces\orca插件\fx-bubble-advanced`
日期：2026-12-17

## 完成摘要

- 新增 24 款进阶用户气泡皮肤，按宇宙幻想 / 晶核能量 / 流体异质 / 自然灵境 / 科技未来 / 神秘魔法六类组织。
- 每款皮肤由四层组成：材质层（`.ptb-material`）、装饰层（`.ptb-motif` / `.ptb-ornaments`）、动态层（共享 Canvas 调度器 + CSS 动效）、原生内容层（完全不动）。
- 装饰覆盖层 `aria-hidden="true"`、`pointer-events:none`、负 z-index；不改变消息尺寸、内边距、点击区域、Markdown/代码块/附件/图片/折叠展开。
- 旧 `bubblePreset` 颜色预设保留且仍可读；新增皮肤默认 `off`，旧配置无需迁移即可继续使用。
- 注入器、面板、配置、worker 共用 `panels/dashboard/bubble-skins.js` 一份清单；零运行时依赖，无 Three.js/WebGL 库。
- 性能：单 rAF 调度器、DPR≤2、不可见暂停、后台暂停、`prefers-reduced-motion` 静态化、>8 实例自动 24fps/减粒子、卸载清理。

## 逐皮肤实现（24/24 注册并可渲染）

| # | id | 名称 | 实现要点 | 状态 |
|---|----|------|----------|------|
| 1 | whale | 星海鲸歌 | 独立鲸鱼 SVG 沿椭圆 `offset-path` 游动；星尘/气泡 Canvas；透明度/速度可调 | 完成（2D 矢量，非 3D 实体） |
| 2 | blackhole | 黑洞浩瀚 | 旋转 conic 吸积盘、透镜环、螺旋内落粒子；`diskSpeed`/`lensing` | 完成（光学为近似，无光线追踪） |
| 3 | nebula | 星云折叠 | 多层模糊云团 + 漂移星尘 | 完成 |
| 4 | galaxy | 银河碎屑 | 星尘漂移 + 光晕材质 | 完成 |
| 5 | quantum | 量子晶体 | 多块 clip-path 切面水晶、扫光、折射高光；`refraction`/`shimmer` | 完成（CSS 折射近似） |
| 6 | pulse | 能量脉冲 | 多相正弦能量波 + 呼吸材质 | 完成 |
| 7 | reactor | 核心反应堆 | 三层反向旋转刻度环、脉冲核心、扩散环；`pulseRate`/`ringSpeed` | 完成 |
| 8 | lattice | 晶格生长 | 放射状晶格 + 碎晶 + 闪光 | 完成 |
| 9 | iridescent | 液态虹彩 | 色相偏移流层 + 粒子 | 完成 |
| 10 | gel | 玻色凝胶 | 多个形变 blob、球面高光、上升气泡；`wobble`/`refract` | 完成（CSS 材质近似） |
| 11 | mercury | 水银环流 | 金属渐变 blob、流动形变、镜面 sheen；`flow`/`metalness` | 完成（非实时反射） |
| 12 | ink | 流光油墨 | 多层彩色墨流 ribbon + 漂移光点 | 完成 |
| 13 | sakura | 繁樱流舞 | Canvas 花瓣飘落 + 樱花 motif；`fallSpeed`/`petalDensity` | 完成 |
| 14 | maple | 枫焰秋境 | Canvas 枫叶旋转飘落；`windSpeed`/`leafDensity` | 完成 |
| 15 | rain | 雨夜玻璃 | Canvas 雨滴/雨丝 + 玻璃材质 | 完成 |
| 16 | frost | 霜绒雪境 | Canvas 飘雪 + 霜花 motif | 完成 |
| 17 | grid | 赛博格栅 | 移动网格平面 + Canvas 扫描线 | 完成 |
| 18 | matrix | 数字矩阵 | Canvas 字符列下落 | 完成 |
| 19 | holo | 全息投影 | 多层悬浮光环、扫描线光幕、条纹屏 | 完成 |
| 20 | neural | 神经网络 | 独立运动节点、动态连线、能量脉冲 | 完成 |
| 21 | magic | 魔法咒印 | 双层反向旋转法阵、符文粒子、核心三角 | 完成 |
| 22 | butterfly | 灵蝶幻境 | 左右翅膀独立振翅 + 椭圆飞行轨迹 | 完成（2D 矢量） |
| 23 | rune | 符文流光 | Canvas 符文漂流 + 冷光材质 | 完成 |
| 24 | crystal | 秘境水晶 | 水晶簇 + 扫光 + 碎晶闪光 | 完成（CSS 折射近似） |

## 架构与文件

新增：

- `panels/dashboard/bubble-skins.js` — 24 皮肤清单：id/名称/分类/base/edge/专属参数定义；浏览器、Node、面板、注入器共用。
- `panels/dashboard/bubble-art.js` — 复用 `orca-bubble-advanced/advanced-art.js` 的 24 个程序化 SVG（710,566 字节，data URL）。
- `panels/dashboard/bubble-advanced.js` — 共享引擎：挂载/更新/卸载、MutationObserver 扫描真实用户气泡、IntersectionObserver 可见性、ResizeObserver、共享 rAF、DPR/帧率/低性能、24 个 Canvas painter、reduced-motion。
- `tools/bubble-advanced.css` — 材质/装饰/边缘/描边/主题/动效/暂停规则；注入器与面板共用。
- `tools/bubble-advanced-runtime.mjs` — Node 桥：读取引擎/素材/CSS，构建注入源码，参数清洗。
- `src/ui/bubble-skins.ts` — 清单的类型化访问与参数清洗。
- `src/ui/bubble-advanced.test.mjs` — 9 个契约/运行时测试。

修改：

- `src/protocol.ts` — `bubbleSkin*` 配置类型。
- `src/ui/config.ts` — 默认值、`sanitizePatch`、参数清洗、旧配置兼容。
- `tools/ui-inject.mjs` — 注入 CSS/运行时、`powertoolsBubbleSkin` 属性、禁用清理、重连时检测运行时丢失并重注入。
- `panels/dashboard/index.html` — 六类皮肤画廊、实时预览、公共参数、按皮肤动态专属参数、暂停/关闭/恢复默认、事件与持久化。
- `panels/dashboard/visual.css` — 面板画廊/预览/参数样式。
- `src/ui/config.test.ts`、`src/ui/panel-contract.test.mjs` — 新配置与重置组期望。

## 面板

- 位置：设置 → 用户气泡 → 进阶装饰皮肤。
- 六类分组胶囊缩略图（2 列），选中态高亮；顶部实时预览使用与真实消息相同的引擎。
- 公共参数：材质强度、背景透明度、发光强度、动画速度、主题（auto/dark/light）、动态效果、越界装饰、皮肤描边。
- 专属参数按当前皮肤动态渲染（例如鲸鱼游动速度、黑洞吸积盘速度/光线扭曲、晶体折射/反光、反应堆脉冲/转速、水银流动/金属反射、全息扫描/层数等），切换皮肤保留各自设置。
- 暂停、关闭皮肤、恢复默认；配置通过 `ui.set` 持久化。旧颜色预设仍保留在同一分组内。

## 验证结果

### 单元/回归

- `orca plugin test .`：**519 passed / 0 failed**（51 个测试文件）。
  - 新增 9 个：24 皮肤注册与素材完整性、24 款挂载/更新/卸载不抛异常、off→on 重新挂载、单气泡复用、Manager 多消息/可见性/移除清理、reduced-motion、配置映射与参数清洗、注入源与 CSS 嵌入、面板控件契约。
- `orca plugin validate .`：通过（仅提示 dev 加载需要指纹批准）。
- 无新增第三方依赖；未提交/推送 git。

### 实际 Orca 渲染

通过 CDP `http://127.0.0.1:55600/json` 直接向真实 Orca 渲染页注入 `buildSource(config)`，在真实用户消息上运行：

- 24 款全部在真实用户气泡上挂载成功；`diagnostics.instances`、`data-ptb-*` 属性、Canvas 绘制正常。
- 实测折叠/展开：气泡高度 221.33px → 693.98px，装饰层 220px → 692.65px，跟随 ResizeObserver 精确重排。
- 实测主题：浅色材质下强制深色正文；`whale-light` 截图中文/代码/附件缩略图均可读。
- 实测越界：`clip-path: inset(0 -72px)` 仅允许水平越界；鲸鱼矩形垂直方向始终位于气泡内，避免遮挡相邻消息。
- reduced-motion：模拟 `prefers-reduced-motion: reduce` 后重新 apply，`data-ptb-motion="off"`、`active=0`（不注册动画帧）。
- 注入/卸载：恢复原配置后 `.ptb-art` 数量 0、`powertoolsBubbleSkin="off"`、实例 0。
- 本次注入期间与气泡引擎相关的页面异常：**0**。页面存在既有的 agent-tint 异常循环（基线约 641 次/5 秒，与本引擎无关）。

### 截图

目录：`orca-bubble-advanced/screenshots/`

- 22 款真实消息各 2 帧（不同时间点）：`<id>-frame1.png` / `<id>-frame2.png`（ink/rain 见下）。
- 10 款重点特写：`closeup-{whale,blackhole,quantum,reactor,gel,mercury,holo,neural,magic,butterfly}.png`。
- 主题/越界/窄气泡：`whale-light.png`、`crystal-light.png`、`quantum-dark-forced.png`、`whale-overflow.png`、`butterfly-overflow.png`、`narrow-holo.png`。
- 面板（headless Chrome + stub host，非真实 Orca 面板）：`panel-skin-studio.png`、`panel-skin-gallery.png`。
- **ink / rain**：在真实消息上运行过两轮，但第二轮截图时 Orca 视图切到了空会话，`ink-frame*.png` / `rain-frame*.png` 被裁切且无法重拍；已删除坏图，改用同引擎的独立渲染预览 `ink-preview-frame{1,2}.png`、`rain-preview-frame{1,2}.png`（含相邻消息、中文、代码块，但不是真实 Orca 消息）。

## 未实现 / 近似 / 未验证（如实列出）

1. **非真实 3D/光学仿真**：鲸鱼、晶体、蝴蝶均为 2D 程序化矢量；晶体/凝胶的“折射”是 CSS 渐变/高光近似；水银不是实时环境反射；黑洞“光线扭曲”是旋转透镜环 + 粒子，不是光线追踪；没有 WebGL/GLSL 实时光学。
2. **粒子物理有限**：黑洞、雨、花瓣、雪、神经信号为 2D Canvas 程序化粒子，没有碰撞、流体求解或独立刚体物理。
3. **ink / rain 真实消息截图缺失**：如上；其余 22 款有真实消息截图。
4. **面板截图非 Orca 实拍**：`orca plugin shot` 只能按已加载插件 key 截图，而 `dev load` 本工作区需要用户批准指纹；为避免影响其他 worker/用户，未执行批准。面板截图来自 headless Chrome 的宿主 API stub；`orca plugin test` 的 panel-contract 覆盖了真实面板结构与 i18n。
5. **可见性暂停仅单测覆盖**：最后一次真实页面滚动检查因 Orca 切到空会话未能取到 `data-ptb-visible=false`；Manager 的 IntersectionObserver 暂停/恢复由 `src/ui/bubble-advanced.test.mjs` 覆盖。
6. **相邻消息遮挡**：已通过垂直 clip 与矩形测量保证不向上/下越界；未保留最终的相邻消息实拍图（视图切换导致）。
7. **多消息同时渲染**：实测曾同时挂载 2–6 个真实用户气泡；未做超过 8 个实例的低性能模式实测（逻辑有自动降帧/减粒子，单测覆盖实例计数）。
8. **面板截图中的“读取失败”横幅**：stub snapshot 不完整导致；已隐藏后截图，真实宿主不会出现。不是产品缺陷。

## 建议后续

- 用户/协调方批准 dev load 后，用 `orca plugin shot local.fx --panel dashboard --theme dark --width 560` 拍真实面板。
- 回到有用户消息的会话后补拍 `ink`/`rain` 的真实消息帧与相邻消息实拍。
- 若需要真实折射/流体，可后续在现有 Canvas 层旁增加可选的 WebGL 材质 pass；当前保持零依赖。
