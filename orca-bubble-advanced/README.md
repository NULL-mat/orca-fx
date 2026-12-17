# Orca FX 进阶用户气泡

24 款独立程序化 SVG 装饰，CSS 材质层和轻量动态效果，原生 DOM 挂载接口。无运行时第三方依赖。

## 接入

依次加载 `advanced-bubble.css`、`advanced-art.js`、`advanced-bubble.js`。`advanced-art.js` 是预生成资源，运行时无需 Python。`generate-art.py` 可重新生成资源。

```js
const fx = OrcaAdvancedBubbleFX.mount(existingUserBubble, {
  skin: 'whale', intensity: .75, opacity: .9, glow: .65,
  animated: true, speed: 1, border: true, theme: 'auto', overflow: false
});
fx.update({skin: 'blackhole'});
fx.update({animated: false});
fx.destroy();
```

挂载节点应为实际用户消息容器；不要挂载整条含按钮和菜单的外层。旧用户气泡的背景/描边样式应在宿主中统一管理，避免双层描边。默认不越界；鲸鱼越界装饰可选，需确认宿主裁剪和相邻消息空间。组件不会改写正文、调整尺寸或替换原生交互，装饰层不接收鼠标事件。自定义 color 只改变边缘与基础色，不会重新染色 SVG 素材。theme:auto 根据宿主文字颜色判断；宿主应负责正文与 Markdown 子组件的对比度。

24 个皮肤 ID 可通过 `Object.values(OrcaAdvancedBubbleFX.presets)` 获取。支持 `opacity/intensity/glow` (0..1), `speed` (.1..4), `animated/border/overflow` (boolean), `theme` (auto/dark/light), `color` (#RRGGBB)。

## 文件

- `advanced-bubble.js`：挂载、更新、可见性监听、卸载
- `advanced-bubble.css`：基础材质、边缘、遮罩、轻动效
- `advanced-art.js`：24 个独立 SVG 图案和皮肤注册
- `generate-art.py`：矢量图案生成算法
- `demo.html`：自包含演示
- `demo-template.html`：演示模板
- `test.py`：Chromium/Playwright 测试（测试环境禁用 file://，使用 set_content）
- `reference.png`：概念设计参考图，不参与渲染

## 测试与限制

Chromium 测试通过：24 款切换、消息折叠、深浅主题、390px 宽度、重复挂载及卸载、无页面 JavaScript 异常。尚未接入实际 Orca FX。独立图案为程序化矢量近似，不是参考图的逐像素复刻，鲸鱼和晶体不是真实 3D；黑洞、雨滴、花瓣等目前主要使用整体漂移/亮度动画，没有独立粒子物理或实时光学材质仿真。请勿将这些未实现功能标记为完成。
