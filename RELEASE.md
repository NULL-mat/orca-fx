# FX for Orca 0.2.0 发布说明

- 发布日期：2026-12-16
- 发布渠道：https://github.com/NULL-mat/orca-fx
- 显示名：`FX for Orca`（产品别名 Orca FX）
- 版本：`0.2.0`
- Manifest id：`fx`（社区目录 ID：`null-mat.fx`）
- 适用 Orca：`>= 1.4.310`
- 运行时：Node.js `>= 22.13`（使用 Orca 自带运行时即可）
- 发布状态：社区市场上架就绪版

## 概述

FX for Orca（Orca FX）是面向 Orca 的组件 UI 特效与界面增强插件。它把输入框、发送按钮、审批栏、状态栏和侧栏变成可配置的动态界面，同时保留只读的本地用量与上下文遥测。

插件只读 Orca 本地会话数据，只写自己的 `%APPDATA%\orca\orca-fx` 配置目录，不收集、不上传用户数据。

## 0.2.0 重点

### 市场上架身份

- Manifest `id` 从 `orca-fx` 改为 `fx`，显示名从 `Orca FX` 改为 `FX for Orca`，避免占用官方保留的 `orca-` id 前缀与显示名开头的保留词 `Orca`。仓库名 `orca-fx` 与产品别名 Orca FX 保留在描述性文字中。
- 社区目录安装键变为 `null-mat.fx`；本地开发文件夹显示为 `local.fx`。
- 面板标题、关于页、命令/状态栏/主题显示名同步更新为 FX for Orca；`dashboard` 面板 id、命令 id、主题 id、设置键与数据文件名保持不变。

### 市场元数据与资产

- `orca-plugin.json` 补充 `$schema`、`author`、`repository`、`license`（MIT）、`homepage`、`icon`（`assets/icon.png`，128×128 PNG）与 `cover`（`assets/cover.png`，1600×1000 16:10 PNG，含替代文本）。
- 仓库补充 `LICENSE`、`NOTICE.md`、`docs/images/` 面板截图与 `docs/MARKETPLACE.md`（规则证据、上架步骤与风险说明）。
- 社区目录的 `categories` 由目录 CI 根据 `contributes` 推导，不写入 manifest（manifest 严格拒绝未知字段）。

### 测试与校验

- 更新状态栏摘要与面板身份测试。
- 新增市场契约测试，校验 id/显示名不触发保留名规则、版本与包元数据一致、图标/封面存在且满足格式、尺寸与大小限制、数据目录保留与旧目录迁移仍生效。

### 功能与稳定性

- 0.1.0 的界面特效、液态金属、输入框皮肤、Agent 身份色、守卫 Agent 运行中心、Journal 会话账本（实验）与本地用量遥测行为保持不变。

## 升级与身份变更

- 从 `orca-fx` 改为 `fx` 会改变 Orca 中已安装/索引的插件身份（旧本地键 `local.orca-fx` → `local.fx`，社区目录键为 `null-mat.fx`）。因此 Orca 自身的插件设置、审批与启用状态可能需要重新确认或会重置。
- 插件自定义数据目录仍保留为 `%APPDATA%\orca\orca-fx`；首次读取会继续从旧 `agy-powertools` 目录迁移 `ui-config.json`、`ui-status.json` 与审计日志，现有配置与审计不会丢失。旧目录保留作为备份。
- 迁移不会复制注入器锁和 relaunch 标记，避免旧进程状态阻塞新实例。

## 安装与验证

```sh
git clone https://github.com/NULL-mat/orca-fx.git
cd orca-fx
orca plugin validate .
orca plugin inspect . --json
orca plugin test .
orca plugin dev load .
```

从社区目录安装时使用目录 ID `null-mat.fx`。主界面注入（输入框流光、发送特效、审批栏、状态栏、背景、思维球、液态金属）需要 Orca 以 `--remote-debugging-port=0` 启动；`tools/ui-inject.mjs` 和插件 worker 会处理调试端口。

发布标签：

```sh
git tag -a v0.2.0 -m v0.2.0
git push origin v0.2.0
```

## 数据与隐私

- 遥测只读 Orca 的 `agent-session-domain.db` 与 Antigravity conversation DB（`PRAGMA query_only=ON`）。
- 配置、状态和审计只写入插件自己的 `%APPDATA%\orca\orca-fx`。
- 不读取凭据，不写入 Orca 数据库，不发送遥测网络请求。

## 权限、注入方式与风险说明

- 插件以 `trusted-worker` 运行，拥有 `storage:own`、`settings:own`、`agent:read` 能力，并注册工具/终端/提示/启动/保存 hooks；安装与启用需要用户明确批准。
- 主界面特效通过本地 `127.0.0.1` CDP 调试端口注入 CSS/脚本，不发送外部网络数据；未带调试端口启动的 Orca 不会显示主界面特效。
- 若 Orca 冷启动 2 分钟内没有调试端口，worker 可能通过隐藏的 PowerShell/WMI 辅助进程后台以 `--remote-debugging-port=0` 重启 Orca 一次（当前窗口会关闭，未保存状态与运行中的 Agent 可能受影响）；运行超过 2 分钟的 Orca 不会被自动重启。
- 原生窗口控制按钮由 Electron `titleBarOverlay` 绘制，插件无法让其跟随背景图；Orca 升级后 DOM 选择器变化可能需要更新 `tools/powertools-ui.css`。
- 守卫的 enforce 仅覆盖 Claude Code 工具调用；其他 Agent、SSH/WSL、手动输入仅审计或不触发。

## 许可与第三方组件

- FX for Orca（Orca FX）由 **NULL-mat** 开发与维护，采用 MIT 许可，完整文本见 [LICENSE](LICENSE)。
- 第三方组件、版权与许可信息见 [NOTICE.md](NOTICE.md)。

## 反馈

- Issues：https://github.com/NULL-mat/orca-fx/issues
- 项目主页：https://github.com/NULL-mat/orca-fx
