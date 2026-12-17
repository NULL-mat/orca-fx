# 社区市场上架说明（FX for Orca 0.2.0）

本文记录 Orca 社区插件目录（Orca Community Plugins，`https://github.com/stablyai/orca-community-plugins.git`）的规则证据、选择的插件身份、资产要求、迁移注意事项与上架后步骤。

## 规则证据

1. **保留 id 前缀与显示名**
   - `docs/reference/plugin-catalog.md`（Orca 仓库）“Reserved names install only from Orca's official catalog”：
     > The publishers `stablyai`, `official`, `anthropic`, `openai`, `github` and any starting `orca` (any case), and ids starting `orca-`, are refused from any other catalog, a Git URL or a local folder.
   - `docs/reference/plugin-manifest.md`：`id` 为 kebab-case，保留 `constructor`、`prototype`；`publisher` 已废弃并由安装来源推导；官方目录保留 `orca-` 前缀与 `orca` 开头的 owner。
   - 社区目录 `status.json` 对本仓库旧版本的记录：
     ```json
     "null-mat/orca-fx": {
       "state": "rejected",
       "ref": "v0.1.0",
       "reasons": [{
         "category": "reserved-name",
         "detail": "id \"orca-fx\" starts with \"orca-\", which is reserved for official plugins"
       }]
     }
     ```
   - 同一 `status.json` 中其他显示名以 `Orca` 开头的拒绝记录：
     ```json
     {"category":"reserved-name","detail":"name \"Orca Board Pro\" starts with the word \"Orca\", which is reserved for official plugins: rename it, e.g. \"<Name> for Orca\" (a pun such as \"Orcatopia\" is fine)"}
     ```
   - 因此选择 manifest `id: "fx"`、`name: "FX for Orca"`。社区目录安装键为 `<owner>.<id>`，即 `null-mat.fx`；已核对 `identities.json` 与 `orca-catalog.json`，没有 `null-mat.fx` 或 `null-mat.*` 冲突。
   - 仓库名 `orca-fx`、Git URL、`%APPDATA%\orca\orca-fx` 数据目录以及描述性文字中的产品别名 “Orca FX” 均保留；这些不是社区目录保留名检查的对象。

2. **许可证与安全策略**
   - 上架页 <https://onorca.dev/plugins/add/> 与 `docs/reference/plugin-listing-policy.md`：清单必须有 SPDX `license` 或可被 GitHub 识别的 `LICENSE` 文件；禁止付费墙、伪装、恶意/混淆/跟踪代码、显式内容；禁止二进制可执行文件、原生模块、压缩包与符号链接（PNG/JPEG/WEBP 图片与 WOFF/WOFF2 字体允许）。
   - 本仓库声明 `license: "MIT"` 并提供根目录 `LICENSE`（MIT，含上游 WhiteBr1ck 版权）。

3. **Manifest 字段**
   - `docs/reference/plugin-manifest.md` 与 `orca-plugin.v2.schema.json`：`additionalProperties: false`，未知字段会被拒绝。支持的展示元数据为 `author`、`repository`、`license`、`homepage`、`icon`、`cover`、`screenshots`；`categories` 属于 `orca-catalog.json`（由目录 CI 从 `contributes` 推导），不能写进 manifest。

4. **图片限制**
   - `icon`：PNG/WEBP，静态，正方形，至少 128×128，至多 256 KB。
   - `cover`：`{ path, alt }`，PNG/JPEG/WEBP，静态，16:10 推荐 1600×1000，至少 800×500，至多 1024 KB，`alt` 必填。
   - `screenshots`：至多 6 张，每张 PNG/JPEG/WEBP，至少 1280×800，至多 1536 KB，合计至多 8 MB，`alt` 必填。

## 本仓库的身份与资产

| 项目 | 值 |
| --- | --- |
| Manifest id | `fx` |
| 显示名 | `FX for Orca` |
| 社区目录 ID | `null-mat.fx` |
| 本地开发键 | `local.fx` |
| 仓库名 / URL | `orca-fx-plugin` / `https://github.com/NULL-mat/orca-fx-plugin` |
| 版本 | `0.2.0` |
| 许可证 | MIT |
| 图标 | `assets/icon.png`（128×128，PNG，约 18 KB） |
| 封面 | `assets/cover.png`（1600×1000，PNG，约 430 KB） |
| 文档截图 | `docs/images/*.png`（原 760px 宽面板截图，保留供 README/文档使用） |

说明：

- 现有 `docs/images/*.png` 宽度为 760px，低于 manifest `screenshots` 的最低要求 1280×800，因此**未写入 manifest `screenshots`**，以免被校验或目录 CI 拒绝。后续如需 manifest 截图，请使用 Orca 以至少 1280×800 分辨率重新截图后再加入 `screenshots`。
- `cover.png` 右侧嵌入了真实的 `docs/images/panel-effects.png` 面板截图（缩放排版），没有伪造 Orca 信任徽章。
- 资产文件位于仓库内且使用相对路径 `assets/icon.png`、`assets/cover.png`；不含 `..`、绝对路径或 Windows 保留设备名。

## 数据目录与身份迁移

- 插件自定义数据目录保持 `%APPDATA%\orca\orca-fx`（`src/ui/config.ts` 与 `tools/ui-inject.mjs` 中的 `DATA_DIR_NAME` 未改）。
- 旧 `agy-powertools` 数据目录到 `orca-fx` 的一次性迁移（`ui-config.json` / `ui-status.json` / `audit.jsonl` / `audit.1.jsonl`）保持不变，且不会复制锁文件与 relaunch 标记。
- 插件 id 从 `orca-fx` 改为 `fx` 会改变 Orca 中已安装/索引的插件身份：旧本地键 `local.orca-fx` 变为 `local.fx`，社区目录键为 `null-mat.fx`。这可能导致 Orca 自身的插件设置、审批与启用状态需要重新确认或重置；插件自定义数据目录与内容不受影响。

## 上架 / 发布步骤（由协调者执行）

1. 在公开仓库 `NULL-mat/orca-fx-plugin` 同步并推送 `0.2.0` 提交（仓库根目录平铺布局，保留仓库名与默认分支）。
2. 确认仓库 About 已有 `orca-plugin` topic（不修改其他 GitHub 设置）。
3. 给发布提交打标签并推送：
   ```sh
   git tag -a v0.2.0 -m v0.2.0
   git push origin v0.2.0
   ```
4. 等待社区目录索引器自动运行（通常 1 小时内），检查：
   - `https://orca.dev/plugins/NULL-mat/orca-fx-plugin`
   - `https://github.com/stablyai/orca-community-plugins` 的 `status.json` 中 `null-mat/orca-fx` 应更新为 `listed`，`plugins` 中包含 `null-mat.fx`。
5. 若索引器仍报错，重点检查：tag 指向的提交是否为根目录 `orca-plugin.json`、清单是否通过 `orca plugin validate`、资产是否满足尺寸/大小、LICENSE 是否可识别。

## 本地验证（Orca CLI 1.4.311）

- `orca plugin validate .`：通过（`ok`，`local.fx 0.2.0 (trusted-worker)`）。
- `orca plugin test .`：35 个测试文件、352 项测试全部通过。
- `orca plugin inspect . --json`：通过（`ok: true`，100 个文件，约 4.19 MB）。本地开发用的 `node_modules/` 未提交，但 `inspect` 统计工作区全部文件；本地验证时需先暂时移出 `node_modules/`（或使用干净 clone），否则会触发 2000-entry 限制。
- `orca plugin release-entry . --json`：提交后对 `HEAD` 运行，输出 `0.2.0` 发布条目（`commit`、`contentHash`、`minimumOrca`、`name`、贡献项、能力等）。

> 目录索引器状态只能在推送新 tag 后由 `stablyai/orca-community-plugins` CI 刷新；当前公开 `status.json` 仍记录旧 `v0.1.0` 的 `reserved-name` 拒绝，因此本仓库不会在本地提交/推送前伪造 `listed` 状态。

## 市场审核风险

- **trusted-worker 全权限**：插件以 `trusted-worker` 运行 Node worker，申请 `storage:own`、`settings:own`、`agent:read`，并注册 `agent.tool.before/after`、`terminal.send`、`agent.prompt.before`、`agent.launch.before`、`editor.save.before` hooks。安装与启用需要用户逐项批准；社区目录说明“自动检查、非人工审核”，但安全扫描/举报仍可能关注此权限级别。
- **本地 CDP 注入**：`tools/ui-inject.mjs` 通过 `127.0.0.1` 调试端口连接 Orca renderer 并注入 CSS/脚本，不发起外部网络请求；但调试端口本身扩大了本机攻击面，审核可能关注。
- **自动重启助手**：冷启动 2 分钟内无调试端口时，worker 会通过隐藏的 PowerShell / WMI (`Win32_Process.Create`) 启动分离助手，以 `--remote-debugging-port=0` 重启 Orca（内部使用 `taskkill` 结束旧进程）。这可能关闭当前窗口并中断运行中的 Agent，审核可能将其视为高风险行为；`--restart` 手动路径也使用同样机制。文档与 RELEASE 已明确说明。
- **内部数据库只读访问**：读取 `agent-session-domain.db` 与 Antigravity conversation DB（`PRAGMA query_only=ON`），使用非公开内部 schema（Journal 账本默认关闭），升级后可能失效。
- **二进制/混淆检查**：仓库无可执行文件、原生模块、压缩包或符号链接；PNG 图片与源码均为明文。`tools/ui-inject.mjs` 中运行时构造 UTF-16LE PowerShell 命令属于实现细节，非打包混淆代码，但可能触发人工复核。
