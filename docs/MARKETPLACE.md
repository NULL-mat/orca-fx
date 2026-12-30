# 社区市场上架说明（FX for Orca 0.3.0）

本文记录 Orca 社区插件目录的插件身份、资产要求与发布步骤。

## 身份

| 项目 | 值 |
| --- | --- |
| Manifest id | `fx` |
| 显示名 | `FX for Orca` |
| 社区目录 ID | `null-mat.fx` |
| 本地开发键 | `local.fx` |
| 仓库 / URL | `orca-fx` / `https://github.com/NULL-mat/orca-fx` |
| 版本 | `0.3.0` |
| 许可证 | MIT |

`id: "fx"` 与 `name: "FX for Orca"` 避开了官方保留的 `orca-` id 前缀和显示名开头的保留词 `Orca`。发布者由仓库 owner 推导，manifest 不声明 `publisher`。

## 0.3.0 审核整改

社区目录在 `null-mat.fx@0.2.1` 的审核 issue `NULL-mat/orca-fx#1` 中要求：

1. 移除自动结束/重启 Orca 并附加调试参数的逻辑；
2. 移除向 Orca 主界面注入代码与样式的能力；
3. 只保留 Orca 支持的扩展点。

`0.3.0` 已删除注入器、相关运行时和自动重启逻辑，主界面特效面板入口同步隐藏。保留：

- 侧栏面板（概览 / 请求 / 守卫 / 关于）
- Token 状态栏项
- 用量摘要命令
- 应用主题与终端主题
- 守卫与审计 hooks

完整主界面特效版本保留在 `full/cdp-effects` 分支，不进入社区目录发布标签。

## 资产要求

- `assets/icon.png`：128×128 PNG，小于 256 KB。
- `assets/cover.png`：可选；如提供，需为 1600×1000 PNG、16:10、小于 1 MiB，且 `alt` 必填。`0.3.0` 暂不提供封面，避免使用已移除的特效界面截图。
- manifest 未声明 `screenshots`：现有文档截图宽度不足 1280 px，不满足目录要求。
- 插件目录上限为 2,000 个文件、50 MiB；发布前用 `orca plugin inspect . --json` 核对。

## 发布步骤

1. 确认 `main` 工作区干净，运行：
   ```sh
   orca plugin validate .
   orca plugin test .
   orca plugin inspect . --json
   ```
2. 同步 `package.json`、`package-lock.json`、`orca-plugin.json` 与面板中的版本号。
3. 提交并推送到 `NULL-mat/orca-fx` 的 `main`。
4. 为发布提交打标签并推送：
   ```sh
   git tag -a v0.3.0 -m v0.3.0
   git push origin v0.3.0
   ```
5. 确认仓库保留 `orca-plugin` topic。
6. 社区目录索引器会自动刷新；如仍有审核项，在 `NULL-mat/orca-fx#1` 中回复新版本、提交 SHA 与整改说明。
7. 检查：
   - `https://orca.dev/plugins/NULL-mat/orca-fx`
   - `https://github.com/stablyai/orca-community-plugins` 的 `status.json` 与 `orca-catalog.json`

## 隐私与权限证据

- 只读打开本地 Orca / Antigravity 会话数据库，并使用 `query_only`；不写 Orca 数据库。
- 配置与审计只写入插件自己的 `%APPDATA%\orca\orca-fx`。
- 无遥测、统计上报或外部网络请求。
- `trusted-worker` 与 hooks 权限在安装时向用户展示；守卫 enforce 默认关闭，终端写入守卫默认关闭。
- Journal 账本默认关闭，只返回脱敏元数据，不返回正文、提示、工具输入输出或 diff。
