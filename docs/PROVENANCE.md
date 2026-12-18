# 参考原型来源与归档说明

本仓库早期在根目录保留了八个 `orca-*` 参考目录，用来验证输入框皮肤、边框流光、环境特效、气泡、液态金属、背景与状态栏动效。这些目录是项目在设计、验收阶段使用的内部原型与参考素材（设计图、演示页、测试脚本与截图），随仓库以 MIT 分发；审计时未发现附带的第三方许可文件或上游仓库地址。

2026-12-18 对这批目录做了使用情况审计（基线提交 `fb32713`）：

- 运行时真正读取的资源已迁入正式目录，引用路径同步更新；
- 渲染器契约测试一并迁入 `src/ui/`，继续参与 `orca plugin test`；
- 只用于演示与截图的原型源码已删除，需要时仍可从 git 历史找回；
- 大体积概念参考图（`reference.png`、截图）不再随插件包分发。

## 逐目录处理

| 原目录 | 用途 | 处理 |
| --- | --- | --- |
| `orca-skins-v2/` | 四款 V2 程序化皮肤渲染器；八款 V3 材质由 `renderers/shared/v3-materials.js` 共享引擎驱动。含 demo、preview harness 与独立测试。 | **部分迁移**：`renderers/**` → `panels/dashboard/skin-renderers/`；12 个渲染器测试与 VM harness → `src/ui/skin-renderers/`；其余（`demo.html`、`preview/`、`skins.css`、`skins.js`、报告及含旧协作路径的 `CONTRACT.md`）删除。 |
| `orca-skins-v3/` | 八款 GLSL 材质原型、程序化纹理生成脚本与 2D 降级纹理。 | **部分迁移**：`fallback-textures.js` → `panels/dashboard/skin-renderers/fallback-textures.js`；其余删除。 |
| `orca-border-fx/` | 输入框边框流光原型（Canvas 2D），含 demo、单文件演示与概念图。 | **仅参考**，删除；正式实现见 `panels/dashboard/beam-fx.js` 与 `tools/beam-fx-runtime.mjs`。 |
| `orca-ambient-fx/` | 18 种环境特效原型与演示。 | **仅参考**，删除；正式实现见 `panels/dashboard/ambient-fx.js` 与 `tools/ambient-fx-runtime.mjs`。 |
| `orca-bubble-advanced/` | 24 款程序化 SVG 用户气泡装饰原型。 | **仅参考**，删除；正式实现见 `panels/dashboard/bubble-advanced.js`、`bubble-art.js` 与 `tools/bubble-advanced-runtime.mjs`。 |
| `orca-metal-v2/` | 圆形发送按钮液态金属材质原型（WebGL + Canvas 2D 降级）与大量 CDP 截图脚本。 | **仅参考**，删除；正式实现见 `panels/dashboard/metal-fx.js`、`liquid-metal.js`。 |
| `orca-quiet-bg/` | 六款 1920×1080 程序化背景纹理、引擎与演示。 | **部分迁移**：`textures/*.webp` → `assets/quiet-bg/dark/`；引擎早已在 `panels/dashboard/quiet-bg.js`；其余删除。 |
| `orca-status-fx/` | 12 种状态栏动效原型与调试报告。 | **仅参考**，删除；正式实现见 `panels/dashboard/status-fx.js` 与 `tools/status-fx-runtime.mjs`。 |

## 迁移后的正式路径

```text
panels/dashboard/skin-renderers/*.js          # 12 款程序化材质渲染器（面板 <script> 与注入器共用）
panels/dashboard/skin-renderers/shared/       # 八款 V3 材质的共享 WebGL/Canvas 引擎
panels/dashboard/skin-renderers/fallback-textures.js
src/ui/skin-renderers/*.test.mjs              # 12 个渲染器契约测试（82 个用例）
src/ui/skin-renderers/support/v3-harness.mjs  # 八款 V3 材质的 VM 测试环境
assets/quiet-bg/dark/*.webp                   # 静默背景深色纹理（浅色变体在 assets/quiet-bg/）
```

引用更新点：`panels/dashboard/index.html`、`tools/skin-studio-runtime.mjs`、`tools/quiet-bg-runtime.mjs`、`src/ui/quiet-bg.ts`、`src/ui/quiet-bg.test.mjs`、`assets/quiet-bg/README.md`；迁移后的测试通过相对路径直接读取 `panels/dashboard/skin-renderers/`。
