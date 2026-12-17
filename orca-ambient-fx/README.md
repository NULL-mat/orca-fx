# Orca Ambient FX

零依赖 Canvas 2D 实现，含 18 种特效预设。`demo.html` 与 `ambient-fx.js` 放在同一目录打开；外部独立 HTML 将 JS 内联，无需安装依赖。

```js
const fx = OrcaAmbientFX.mount(composerRoot, {
  effect: 'sakura', position: 'top', trigger: 'always',
  density: 1, size: 1, speed: 1, opacity: .85,
  wind: 0, accumulation: .65, extent: 108, fps: 45,
  interaction: true, animated: true
});
fx.update({effect:'rain', trigger:'working'});
fx.setWorking(true); // bind to actual agent state
fx.setCaret(clientX,clientY); // optional viewport coords
fx.pulse(); // call after a real message-send event
fx.setActive(false);
fx.destroy();
```

Triggers: `always`, `typing` (750 ms idle timeout), `focus`, `working`. Positions: `top`, `bottom`, `left`, `right`, `around`. Custom colors: hex CSS RGB format. Density is 0–2.5; size and speed are multipliers, opacity 0–1, wind signed, accumulation 0–1. `getOptions()` returns current settings for host persistence. The body-level fixed canvas avoids layout mutation but host must verify clipping and z-index. Pointer/caret uses viewport coordinates. A shared requestAnimationFrame scheduler throttles drawing, pauses offscreen and in background; reduced-motion uses static frames.

Tested via Chromium Playwright set_content (file:// restricted in this environment): all 18 choices, text editing, send pulse call, density changes, simulated working trigger, reset, 390 px no horizontal overflow, position switching, animation checkbox, disable; no JS exceptions. Not tested inside Orca, no performance benchmark or real agent integration. Surface collision uses rectangular bounds, not exact corner geometry. Canvas 2D approximates material effects; no actual fluid solver, metal fusion, bubble bursting or per-leaf collision physics. See PROMPT.md for desired enhancements.
