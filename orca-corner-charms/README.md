# FX · Corner Charms / 输入框角饰

无第三方运行时依赖的原生 JS + CSS 装饰层。附六张透明 WebP 素材（按设计稿重制，而非 Emoji），可单独替换；所有配置在运行时更新。

## 文件
- `corner-charms.js`：渲染器、配置/触发状态机、定位、生命周期。
- `corner-charms.css`：六种专属动画、通用动画、雪粒和星光。
- `assets/*.webp`：六款独立透明素材。
- `orca-corner-charms-demo.html`：独立 HTML，本地双击即可使用；内嵌素材与代码。
- `PROMPT.md`：交给 Codex 的集成任务。
- `demo-template.html`、`build-demo.py`：独立预览页面的构建源。
- `extract-assets.py`：透明素材图集裁切工具。
- `tests/`：纯逻辑和 Chromium 浏览器测试。

## 使用
CSS 需加载到实际挂件所在的 document；通过你的前端集成方式传入真实 composer 节点。

```js
import { mountCornerCharm } from './corner-charms.js';
import './corner-charms.css'; // Vite 等支持 CSS import 的构建环境；否则使用 link

const controller = mountCornerCharm(composerElement, {
  config: {
    charm: 'santa',
    corner: 'top-right',
    size: 80,
    offsetX: 0,
    offsetY: 0,
    speed: 1,
    animation: 'auto',
    trigger: 'working',
    triggerBehavior: 'animate',
  },
  // 可选：自定义资源 URL，适用于打包后的宿主
  // assetUrls: { santa: importedSantaUrl, bell: importedBellUrl, ... },
});

controller.update({ charm: 'moon', size: 100, speed: 1.5 });
controller.setState({ working: true }); // 从真实 Agent 事件接入
controller.notifySend(); // 真实发送事件
controller.refresh(); // 当应用代码非用户事件地修改 composer 的内容时
controller.destroy(); // 组件卸载、换会话或插件停用时
```

`triggerBehavior: 'animate'` 代表静态常驻、触发时才动；`'show'` 代表只有触发时出现。触发条件为 `always`、`focus`、`typing`、`has-content`、`hover`、`working`、`send`。

默认挂件大小使用最长边，不随原输入框比例拉伸。核心支持 32–160px、偏移 -100–100px、速度 0.25–3×。预览中的偏移滑块范围为 ±36px，避免误拖出视图。默认 zIndex 为 100，可按宿主层级调整；默认挂载在当前 document.body。保持 portal 不在有 CSS transform 的祖先内，以正确使用 fixed 定位坐标。

## 验证
```bash
npm test
# 安装 playwright 且存在 Chromium 时：
node tests/browser.test.cjs
```

这不是现有 Orca 项目的直接补丁。需将控制器接入真实 Orca composer、工作状态与发送事件，按项目现有配置机制保存。Demo 使用 localStorage，并提供模拟 Agent 与发送。当前版本为单图层精细材质+低幅度整体 CSS 动画；不含独立毛球、尾巴、铃舌或链条的骨骼/多层关节动画。借助资源路径参数可嵌入不同构建环境。
