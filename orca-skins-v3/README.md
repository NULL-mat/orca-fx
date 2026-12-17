# Orca FX · 八款输入框材质 V3

八款：nebula 星云深空、ripple 水波玻璃、obsidian 暗曜玻璃、dawn 薄雾晨光、cyber 赛博霓虹、jade 翡翠玉石、silk 流光丝绸、lava 熔岩晶体。

## 文件
- `skin-renderer.js`：八种 GLSL 材质、共享渲染调度、挂载/更新/卸载接口。
- `skins.css`：边缘高光、材质基础色、非交互 Canvas 层。
- `fallback-textures.js`：原创程序化 WebP 纹理，以 data URL 内嵌，WebGL 不可用时由 Canvas 2D 绘制。
- `generate-textures.py`：离线纹理生成算法（需要 numpy、Pillow）。运行时无需 Python。
- `demo.html`、`demo.js`、`demo.css`：独立演示。
- `PROMPT.md`：Orca FX 接入及视觉验收任务。

## 接入示例

```html
<link rel="stylesheet" href="skins.css">
<script src="fallback-textures.js"></script>
<script src="skin-renderer.js"></script>
```

```js
// composerRoot 必须是从 Orca 实际 DOM 或组件引用获得的输入框容器。
const skin = window.OrcaMaterialFX.mount(composerRoot, 'nebula', {
  intensity: 1,
  speed: 1,
  animated: true
});
skin.update({skin: 'jade', intensity: 0.8});
// 卸载、会话切换时调用：
skin.destroy();
```

每个容器只挂载一次，切换皮肤使用 update；销毁时清理观察器和 canvas。保留宿主编辑器及事件，检查宿主是否已有伪元素用于边框光效，若冲突须改为专用装饰节点，不直接覆盖。`--fx-radius` 可按宿主圆角配置。若宿主 CSP 禁止 data URL，改用插件本地纹理资源；宿主内部若有不透明背景需在限定作用域内适配。使用皮肤时确认浅色主题与文字对比度；本演示仅展示暗色主题。

## 性能及测试说明

渲染循环共享一个 WebGL context（若可用），按约 30fps 调度并限制绘制宽度和 DPR；不可见/后台暂停，支持 reduced-motion。WebGL 不可用时采用 Canvas 2D 绘制预生成纹理并轻微平移，不等价于逐像素实时流体形变。当前 Chromium 测试环境禁用 WebGL，因此已实际验证的是 2D 降级渲染、八款显示、文字输入、发送演示、强度调节及 390px 宽度布局；GLSL GPU 编译与性能、Orca 宿主集成、中文 IME 等尚未验证。预览截图是浏览器实际 2D 渲染结果，不是设计图，不代表像素级复刻。
