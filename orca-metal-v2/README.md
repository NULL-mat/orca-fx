# Orca Metal FX — 圆形发送按钮核心

`metal-fx.js` 无外部依赖，包含 WebGL2 GLSL 程序化金属材质及 Canvas 2D 逐像素降级渲染。`demo.html` 可本地打开（同目录保留 JS），`standalone.html` 是内嵌源码的单文件版本。

```js
const fx = OrcaMetalFX.mount(sendButton, {
  material: 'silver', variant: 'rim', motion: 'flow',
  halo: true, environment: true, cursorReflection: true,
  neighborReflection: false, bend: true, trigger: 'always',
  reflection: .78, highlight: .9, roughness: null,
  edgeWidth: 1.6, haloRange: 16, dispersion: .22,
  speed: 1, bendStrength: .45, cursorRange: 120,
  reflectionTargets: [composerElement]
});
fx.update({material:'gold', variant:'full'});
fx.setWorking(true); // host agent state
fx.setFocused(true); // host composer focus
fx.setTyping(true); // host composer typing activity; call false on idle
fx.setActive(null); // use configured trigger; true/false override
fx.destroy();
```

`roughness: null` uses material preset. For real host use `update({enabled:false})` to fade out, `destroy()` to remove overlay and restore saved inline styles. Native button event wiring is not included; connect host events yourself. Neighbor reflection is a procedural light overlay, not actual DOM ray tracing. CPU backend caps raster size and draw frequency; real GPU/CPU performance still needs profiling. The shader uses analytic environment strips and approximate normals, not physical ray tracing. Native disabled state, host stacking context, high DPI and theme need integration tests. Gallery thumbnails use a larger demonstration size and static snapshots; the main preview is animated.

Test: `python test.py` with Playwright and Chromium installed; test uses inline HTML because this environment blocks file URLs. This environment also blocks WebGL2, so only Canvas 2D path was exercised: 8 gallery buttons, material switch, rim switch, pause, typing trigger fade, 390px layout, no uncaught JS errors. GPU compilation and actual Orca integration are unverified. Test uses current browser executable `/usr/bin/chromium`; adjust if needed.
