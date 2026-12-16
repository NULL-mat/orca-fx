# Orca FX 0.1.0 发布说明

- 发布日期：2026-12-16
- 发布渠道：https://github.com/NULL-mat/orca-fx
- 适用 Orca：`>= 1.4.310`
- 运行时：Node.js `>= 22.13`（使用 Orca 自带运行时即可）
- 发布状态：公开预览版

## 概述

Orca FX 是面向 Orca 的组件 UI 特效与界面增强插件。它把输入框、发送按钮、审批栏、状态栏和侧栏变成可配置的动态界面，同时保留只读的本地用量与上下文遥测。

插件只读 Orca 本地会话数据，只写自己的 `%APPDATA%\orca\orca-fx` 配置目录，不收集、不上传用户数据。

## 本版重点

### 面板

- 新增默认 `特效` 首页：注入器状态、已启用特效数量、11 个特效卡片、快速开关与「调整」入口。
- 页签按 UI 优先重排：`特效 / 液态金属 / 概览 / 请求 / 模型 / 工作区 / 守卫 / 设置 / 关于`。
- 设置页拆分为「界面特效」与「通用」，筛选栏只在数据页显示。
- 特效卡片与设置组双向联动，修改无需重新加载面板。

### 界面特效

- 输入框流光：运动方式、光束形态、渲染风格、颜色主题、结束效果、触发方式均可组合；顶部实时预览。
- 发送特效：涟漪脉冲 / 边框扫光 / 粒子爆发。
- 审批提示：脉冲环 / 扫光 / 呼吸光。
- 底部状态栏：扫光 / 呼吸 / 柔光。
- 整窗 Orca 背景、侧栏流光、紧凑排版与用户气泡。

### 思维球

- 9 种风格、3 种尺寸、6 套颜色、光标引力、速度与发光可调。
- 面板实时预览；单实例 rAF、不可见暂停、DPR 上限 2、reduced-motion 降级。

### 液态金属

- 8 种材质：液态银 / 镜面铬 / 彩色铬 / 钛金属 / 液态金 / 深色金属 / 磨砂金属 / 极光金属。
- 5 种组件类型、3 种表现形式、光影、液态形变、4 种运动、触发方式与 10 个参数。
- 组件类型、材质、运动、表现形式的选项即时生效；切换材质会应用该材质推荐的粗糙度与色散。
- 单 WebGL2 上下文、DPR≤2、单 rAF、不可见暂停；WebGL2 不可用时降级为 SVG 金属。
- 支持 WebGL context 恢复、文字/图标描边、浅色主题下的深色金属层次。

### 遥测与守卫

- 右侧栏 `Orca FX` 面板：请求、会话/轮次/工作区、Token、费用、缓存、TTFT、TPS、上下文占用与压缩。
- 每日 Token 柱状图在周期刷新时原地更新，不会重复播放入场动画。
- 状态栏 `Token` 与 `界面` 两项可分别隐藏，且不绑定命令。
- `守卫` 页签提供只读审计、阶段时间线与规则状态；enforce 仅作用于 Claude Code 工具调用。

## 安装

```sh
git clone https://github.com/NULL-mat/orca-fx.git
cd orca-fx
orca plugin dev load .
```

按 CLI 提示执行 `--approve <fingerprint>`。如果只需要安装而不开发：

```sh
orca plugin install .
```

主界面注入（输入框流光、发送特效、审批栏、状态栏、背景、思维球、液态金属）需要 Orca 以 `--remote-debugging-port=0` 启动；`tools/ui-inject.mjs` 和安装脚本会处理启动参数。

## 升级

- 插件 id 现在是 `orca-fx`。
- 首次读取会把旧版数据目录中的 `ui-config.json`、`ui-status.json` 与审计日志迁移到 `%APPDATA%\orca\orca-fx`；旧目录保留作为备份。
- 迁移不会复制注入器锁和 relaunch 标记，避免旧进程状态阻塞新实例。

## 数据与隐私

- 遥测只读 Orca 的 `agent-session-domain.db` 与 Antigravity conversation DB。
- 所有数据库以只读方式打开（`PRAGMA query_only=ON`）。
- 配置、状态和审计只写入插件自己的 `%APPDATA%\orca\orca-fx`。
- 不读取凭据，不写入 Orca 数据库，不发送网络请求。

## 兼容性与已知限制

- 主界面注入依赖本地调试端口；未带调试端口启动的 Orca 不会显示主界面特效。
- 原生窗口控制按钮（最小化 / 最大化 / 关闭）由 Electron `titleBarOverlay` 绘制，插件无法让它跟随背景图。
- 液态金属注入层只装饰 composer 的发送/停止按钮；面板中的“组件类型”是预览与参数作用域，不会重定向任意 Orca 文本、徽章或图标节点。
- WebGL2 不可用时使用 SVG 降级；SVG 下 `flow` 与 `ring-sweep` 共用旋转动画，WebGL 路径保持独立运动。
- 守卫的 enforce 仅覆盖 Claude Code 工具调用；其他 Agent、SSH/WSL、手动输入仅审计或不触发。
- Orca 升级后如果 DOM 选择器变化，主界面注入可能需要更新 `tools/powertools-ui.css`。

## 许可与第三方组件

- Orca FX 由 **NULL-mat** 开发与维护。
- 项目采用 MIT 许可，完整文本见 [LICENSE](LICENSE)。
- 第三方组件、版权与许可信息见 [NOTICE.md](NOTICE.md)。

## 反馈

- Issues：https://github.com/NULL-mat/orca-fx/issues
- 项目主页：https://github.com/NULL-mat/orca-fx
