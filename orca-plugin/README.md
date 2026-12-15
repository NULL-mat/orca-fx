# Agy Powertools for Orca

Orca 版的 Agy Powertools。P1 遥测 MVP 提供**只读**的本地用量与上下文遥测：

- 右侧栏 `Powertools` 面板：请求数、会话/轮次/工作区、Token 汇总、估算费用、缓存命中率、平均 tok/s。
- 筛选：时间范围（全部 / 今天 / 24 小时 / 7 天 / 30 天）、Provider、模型、工作区、全文搜索。
- 每日 Token 柱状图，按 Provider / 模型 / 工作区分布，最近请求明细表。
- `导出 CSV`：通过 Orca 的保存对话框导出当前筛选结果；无桌面文件 API 时复制到剪贴板。
- 状态栏 `Token <总 Token>`，按设置间隔刷新；命令 `Powertools: Show usage summary` 输出一行摘要。
- 中英双语界面（跟随 Orca locale 或设置固定语言）。

## 界面增强

### 官方支持（无需重启）

- **主题包**：设置 → 外观 → 主题，可选用 **Powertools 石墨（深色）** 与 **Powertools 纸张（浅色）**；终端配色同名可选。
- **单一 Powertools 面板**：右侧栏只有一个 `Powertools` 面板，六个页签：
  - `概览`：请求/Token/缓存/费用卡片、每日柱状图、Provider/模型/工作区分布、30 天 Token 热力图。
  - `请求`：搜索与筛选、请求详情抽屉、复制 JSON、CSV 导出、分页（最多 200 条）。
  - `模型`：模型统计表、模型分布。
  - `工作区`：工作区统计表。
  - `设置`：五组可调项 + 设置搜索 + 分组重置 + JSON 导入导出：
    - 输入框流光：输入框有内容时沿边框旋转，清空或发送后停止；6 套配色、0.25x–2x 速度、1–4px 粗细、空闲淡出。
    - 皮肤库：8 套内置纹理（霜蓝 / 纸纹 / 晨雾 / 樱粉 / 极光 / 石墨 / 深海 / 暮色）+ 自定义图片；遮罩强度 0–90%，点卡片即可应用。
    - 侧栏流光：底部扫光 / 内发光脉冲 / 外发光脉冲 3 种样式、6 套配色；作用在运行中的标签页与当前活动工作区卡片，等待审批琥珀色。
    - 紧凑排版：字号 12–18px、行高 1.2–1.8、字重 300–700、代码字号 10–16px、消息间距 0–12px、段落间距 0–0.6em。
    - 用户气泡：7 套预设 + 自定义颜色、0–100% 不透明度、描边开关、链接/代码对比度。
  - `关于`：版本、插件 key、Orca 选择器基准、注入器诊断。
  - 面板视觉系统位于 `panels/dashboard/visual.css`，跟随 Orca 明暗主题。
- **状态栏**：`Token` 显示总 Token，`界面` 显示注入器连接状态；点击 `界面` 可快速切换紧凑模式。

### 皮肤库

- 在 `设置 → 输入框皮肤 → 皮肤库` 中点击卡片即可应用；`无皮肤` 关闭，`自定义图片` 打开文件选择器。
- 浅色皮肤建议 35% 左右遮罩，深色皮肤建议 10–15%；遮罩用当前主题画布色，保证输入文字可读。
- 内置皮肤在根目录 `skins.json`，每条为 `{ id, name, nameEn, tone, veil, image }`，`image` 使用 `data:image/svg+xml,...`。追加条目后重新打开面板或修改一次界面设置即可看到；单条图片上限 96K 字符、总计 200K，较大的照片请用自定义图片槽。
- 自定义图片只在面板内压缩（WebP/JPEG，≤160K 字符）并存入本机 `ui-config.json`，不会上传。

### 主界面注入（非官方，需要重启）

Orca 的插件 API 不能修改主聊天/侧栏 DOM，所以这一部分由独立脚本通过本地 CDP 注入 `tools/powertools-ui.css`：

```powershell
# 方式一：先退出 Orca，再用调试端口启动并注入
node .\tools\ui-inject.mjs --launch --watch

# 方式二：让脚本关闭并重启 Orca（会结束当前会话与所有运行中的 Agent）
node .\tools\ui-inject.mjs --restart --watch

# Windows 快捷入口
.\tools\powertools-ui.cmd --restart

# 查看状态 / 回滚
node .\tools\ui-inject.mjs --status
node .\tools\ui-inject.mjs --remove
```

> `--restart` 会关闭 Orca 和当前对话，请在保存工作后执行。注入只绑定 `127.0.0.1` 的调试端口，不发送任何网络数据；`--remove` 会删除注入的样式并恢复原样。
>
> 选择器基于 Orca 1.4.310 的 renderer 源码（`data-native-chat-*`、`data-worktree-card-surface`、`data-native-chat-working` 等）。Orca 升级后如果界面属性变化，只需更新 `tools/powertools-ui.css`。

### 启动方式（重要）

主界面注入要求 Orca **每次**都以 `--remote-debugging-port=0` 启动；正常双击启动的 Orca 没有调试端口，四个效果都不会出现，但 **Orca 不会因此退出**。安装脚本已做：

- 备份并修改 **桌面 `Orca.lnk`** 和开始菜单 `Orca.lnk`，追加 `--remote-debugging-port=0`；备份为同目录的 `Orca.lnk.powertools-backup`。
- 已删除所有 `Orca (Powertools)` 快捷方式和启动项；登录不再自动启动 Orca，之后只用普通 Orca 图标即可。
- 注入器已改为 **插件 worker 内部线程**：不打开独立终端、不弹黑框。Orca 冷启动 2 分钟内若没有调试端口，插件会自动带 `--remote-debugging-port=0` 后台重启一次（当前窗口会关闭；仅尝试一次，10 分钟内不重试）；运行超过 2 分钟的 Orca 不会被自动重启，面板显示“未连接”。

**正常双击桌面/开始菜单的 Orca 即可**；本机任务栏没有 Orca 固定项（只有资源管理器）。如果以后重新固定任务栏，请固定普通 `Orca`（已带调试端口）。不会再出现“打开后自动退出”的循环。

回滚：

```powershell
node "D:\project\orca插件\orca-plugin\tools\ui-inject.mjs" --remove
Copy-Item "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Orca.lnk.powertools-backup" "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Orca.lnk" -Force
Copy-Item ([Environment]::GetFolderPath('Desktop') + '\Orca.lnk.powertools-backup') ([Environment]::GetFolderPath('Desktop') + '\Orca.lnk') -Force
Remove-Item ([Environment]::GetFolderPath('Desktop') + '\Orca (Powertools).lnk') -ErrorAction SilentlyContinue
Remove-Item "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Orca (Powertools).lnk" -ErrorAction SilentlyContinue
Remove-Item "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Startup\Orca (Powertools).lnk" -ErrorAction SilentlyContinue
Remove-Item "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Startup\Powertools UI Injector.lnk" -ErrorAction SilentlyContinue
```

## 数据来源

插件只读打开以下本地数据，不写入任何 Orca 文件，也不读取凭据：

| 来源 | 内容 |
| --- | --- |
| `%APPDATA%\orca\agent-session-domain.db` | Orca 自己的 Agent 会话与逐轮 `contextUsage`（input / cacheRead / cacheCreation / output） |
| `%APPDATA%\orca\agy-sessions\<account>\conversations\*.db` | Antigravity conversation DB（`gen_metadata` / `steps`），提供逐请求 input / cache / output / 时长 |

Antigravity 数据优先使用 `agy-sessions` 的 conversation DB；如果某个 conversation 无法读取，则回退到 Orca 自己的 journal 数据。两者不会重复计入 Antigravity 轮次。

## 开发

```sh
orca plugin validate .
orca plugin dev load .
orca plugin open agy-powertools
orca plugin test .
orca plugin dev reload .\orca-plugin
orca plugin dev unload .\orca-plugin
```

`orca plugin dev load .` 会打印审批指纹；按提示执行 `--approve <fingerprint>`。修改 `src/` 或 `panels/` 后保存即可重载。

## 目录

```text
orca-plugin.json                # manifest v2, trusted-worker
skins.json                      # 可编辑的内置皮肤库（id / 名称 / 推荐遮罩 / data URL）
src/worker.ts                   # activate: RPC、状态栏、UI 配置
src/protocol.ts                 # 面板 <-> worker 类型
src/data/orca-db.ts             # 只读读取 agent-session-domain.db
src/data/antigravity-db.ts      # 只读读取 agy-sessions conversation DB
src/metrics/aggregate.ts        # 过滤、聚合、分布、请求行
src/metrics/pricing.ts          # 已知模型单价与费用估算
src/ui/config.ts                # UI 开关配置与注入器状态文件
src/ui/skins.ts                 # 皮肤库读取与 IPC 上限校验
src/vendor/                     # 从 agy-powertools 复制的 Antigravity DB 解析器（MIT）
panels/dashboard/index.html     # 用量 + 界面（单面板六页签 + 皮肤库）
themes/                         # Powertools 石墨 / 纸张 应用主题
terminal/                       # 同名终端配色
tools/powertools-ui.css         # 主界面注入的 CSS
tools/ui-inject.mjs             # 本地 CDP 注入器
tools/powertools-ui.cmd         # Windows 启动入口
tools/restart-with-delay.cmd    # 延迟重启并注入（当前对话会结束）
```

## 设置

| 设置 | 默认 | 说明 |
| --- | --- | --- |
| `refreshSeconds` | 15 | 状态栏与面板刷新间隔（5–300 秒） |
| `language` | auto | `auto` / `zh-CN` / `en` |
| `currency` | USD | `USD` / `CNY` |
| `usdToCny` | 7.2 | 仅 `currency=CNY` 时使用 |

## 说明

- 插件 id 为 `agy-powertools`，publisher 由安装来源推导（本地文件夹为 `local`）。
- 需要 Orca `>= 1.4.310`。
- 费用只对已知模型（Gemini 4 系列、Claude Opus/Sonnet 5.5）估算；未知模型显示 `—`，不会猜价。
- `src/vendor/database.mjs` 与 `protobuf.mjs` 复制自 agy-powertools（MIT），见 `src/vendor/NOTICE.md`。
- 完整移植分析见仓库根目录的 `docs/ORCA_PORT_PLAN.md`。
