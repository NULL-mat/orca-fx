# FX for Orca 0.3.0 发布说明

- 发布渠道：https://github.com/NULL-mat/orca-fx
- 显示名：`FX for Orca`
- Manifest id：`fx`（社区目录 ID：`null-mat.fx`）
- 适用 Orca：`>= 1.4.310`
- 运行时：Node.js `>= 22.13`（使用 Orca 自带运行时即可）

## 0.3.0 重点

- **面向社区市场的安全版本**：移除主界面代码注入、调试端口连接与自动结束/重启 Orca 的逻辑，只使用 Orca 支持的面板、状态栏、命令、主题、终端主题与 hooks 扩展点。
- **保留用量与请求能力**：概览、请求筛选、真实会话范围、Token/费用/缓存/TPS/TTFT、上下文占用与压缩统计继续可用。
- **保留守卫与审计**：Agent 运行中心、真实事件时间线、安全中心、审计表与实验性 journal 会话账本继续可用。
- **主题保留**：FX for Orca 石墨（深色）与纸张（浅色）应用主题、终端配色继续提供。
- 移除不再适用的紧凑界面命令和注入器状态状态栏项；Token 状态栏项保留。
- 清理主界面特效演示素材与开发文档，减小发布包体积。

## 数据与隐私

- 遥测只读 Orca 的 `agent-session-domain.db` 与 Antigravity conversation DB（`PRAGMA query_only=ON`）。
- 配置、状态和审计只写入插件自己的 `%APPDATA%\orca\orca-fx`。
- 不读取凭据，不写入 Orca 数据库，不发送遥测网络请求。

## 权限与边界

- 插件以 `trusted-worker` 运行，拥有 `storage:own`、`settings:own`、`agent:read` 能力，并注册工具/终端/提示/启动/保存 hooks；安装与启用需要用户明确批准。
- 守卫 enforce 仅覆盖 Claude Code 工具调用；其他 Agent、SSH/WSL、手动输入仅审计或不触发。
- Journal 账本读取 Orca 内部非公开 schema，升级后可能失效；该功能默认关闭。

## 许可与第三方组件

- FX for Orca 由 **NULL-mat** 开发与维护，采用 MIT 许可，完整文本见 [LICENSE](LICENSE)。
- 第三方组件、版权与许可信息见 [NOTICE.md](NOTICE.md)。

## 反馈

- Issues：https://github.com/NULL-mat/orca-fx/issues
- 项目主页：https://github.com/NULL-mat/orca-fx
