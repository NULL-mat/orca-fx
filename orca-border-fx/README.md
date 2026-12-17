# Orca Border FX

无依赖 Canvas 2D 核心。`border-fx.js` 为浏览器 IIFE，`demo.html` 为交互示例，`PROMPT.md` 为宿主接入指令。另有内联脚本的单文件演示版本。

```js
const fx = OrcaBorderFX.mount(composerRoot, {
  style: 'pixel', motion: 'wave', shape: 'thin',
  palette: 'rainbow', intensity: .82, period: 4.6,
  density: .75, pixelSize: 2.1, glow: .75,
  active: true, animated: true
});
fx.update({ style: 'mixed', palette: 'aurora' });
fx.setActive(false); // fade out
fx.playOnce(); // preview one sweep
fx.destroy(); // detach observers and canvas
```

style: smooth/glow/particle/pixel/mixed; motion: rotate/pingpong/pulse/wave/flicker/static; shape: wide/thin/short/multi; palette: rainbow/aurora/ocean/sunset/mono or an array of hex RGB strings. `period` in seconds; intensity/glow/density in 0–1; radius and pixelSize in CSS px. One renderer per DOM element. The path models uniform circular corners; use explicit radius if computed radius is a percentage or corners differ. The canvas extends 24px around the root; ancestors with overflow clipping can cut off glow, so mount on an appropriate non-clipping wrapper. Host event bindings, trigger rules, end-effect variants and config persistence remain the host's responsibility. No Orca repository was modified.
