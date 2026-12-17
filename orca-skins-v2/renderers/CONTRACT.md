# Orca FX Skins V2 Renderer Contract

Twelve independent material renderers for the Orca composer input box. Each renderer is a classic
script (no ES module syntax, no build step, no external dependencies) that registers itself on
`window.OrcaSkinV2Materials` under its exact skin id:

| File | Skin id |
| --- | --- |
| `renderers/frost.js` | `frosted-crystal` |
| `renderers/aurora.js` | `aurora-glass` |
| `renderers/metal.js` | `liquid-metal-skin` |
| `renderers/pixel.js` | `pixel-neon` |
| `renderers/nebula.js` | `nebula` |
| `renderers/ripple.js` | `ripple` |
| `renderers/obsidian.js` | `obsidian` |
| `renderers/dawn.js` | `dawn` |
| `renderers/cyber.js` | `cyber` |
| `renderers/jade.js` | `jade` |
| `renderers/silk.js` | `silk` |
| `renderers/lava.js` | `lava` |

The eight V3 materials share `renderers/shared/v3-materials.js` (one WebGL context, one 30 fps
scheduler, one Canvas 2D fallback painter). Each per-skin file remains independently registrable;
the shared module is concatenated before the skin files by `tools/skin-studio-runtime.mjs` and
loaded before them by the dashboard panel.

Reference image absolute paths (read them with the Read tool and compare against your own
screenshots repeatedly):

- Frost: `C:/Users/YQSL/AppData/Roaming/orca/agent-session-attachments/a5ef8c63-ed3d-41d8-85f2-0084624f945e/orca-paste-1797473839183-f4d9f091-ca3b-4ff0-9c10-dda5eb636bdf.png`
- Aurora: `C:/Users/YQSL/AppData/Roaming/orca/agent-session-attachments/ed5f651b-f1fb-4075-930d-f1d0b3d492fb/orca-paste-1797473858128-92c2581b-dca4-4654-9c9f-677c04baac4c.png`
- Metal: `C:/Users/YQSL/AppData/Roaming/orca/agent-session-attachments/55c20ec1-444e-47a9-8612-90536fd7a64e/orca-paste-1797473850145-cafc5186-c9be-4fee-b614-e61d2bc534f4.png`
- Pixel: `C:/Users/YQSL/AppData/Roaming/orca/agent-session-attachments/97a708c5-bf46-41e7-b930-316c956cfa4d/orca-paste-1797473865559-77845aee-1d92-41ad-b727-11f5d910bf05.png`

(Read each path as-is; if the first fails, print the directory and pick the single `.png`.)

## Module shape

```js
;(function (root) {
  'use strict'
  var material = {
    id: 'frosted-crystal',
    version: 2,
    defaults: { /* material tuning defaults */ },
    create: function (container, options) { /* returns controller */ }
  }
  root.OrcaSkinV2Materials = root.OrcaSkinV2Materials || {}
  root.OrcaSkinV2Materials[material.id] = material
})(typeof window !== 'undefined' ? window : globalThis)
```

No `import`/`export`, no `eval`, no network, no external files. `create` must never throw when
WebGL is missing: fall back to Canvas 2D/SVG/CSS so the skin still renders.

## Host integration rules (hard constraints)

- `container` is the existing Orca composer card (`.native-chat-composer-card`). Do **not**
  change its size, layout, padding, interaction, events, or existing children.
- Renderer appends one non-interactive layer `<div class="orac-v2-layer" data-material="...">`
  as the first child (or absolute positioned) with inline styles equivalent to:
  `position:absolute; inset:0; pointer-events:none; z-index:0; overflow:hidden; border-radius:inherit;`
  The layer must be `aria-hidden="true"` and sit behind content (`z-index:0`, host content is `z-index:1+`).
- All CSS is inline on the layer or injected via a single `<style>` scoped to a unique
  `data-orac-*` attribute inside the layer; never leak global selectors. Prefer inline styles + a
  small scoped `<style>` only if pseudo-elements/keyframes are needed (prefix all names `orac-v2-<skin>-`).
- The renderer must measure its own box with `container.getBoundingClientRect()` and track resizes
  with `ResizeObserver`. It must work at the real composer size **736×95, radius 14** and at the
  reference-like **970×510, radius 24** (and any size in between), without clipping glitches.
- No pointer listeners on the host that swallow events. The bridge forwards pointer coordinates by
  calling `controller.setPointer(nx, ny)` (normalized 0..1 inside the box) and `controller.clearPointer()`.

## Options passed to `create(container, options)`

`create` must `normalizeOptions(options)` defensively (missing/invalid values fall back to
reference-matched defaults):

```js
{
  skin: 'frosted-crystal',          // exact skin id
  theme: 'dark',                    // 'dark' | 'light'
  motion: true,                     // true => animate; false => static frame
  reducedMotion: false,             // true => static frame (same as motion:false)
  strength: 0.6,                    // 0..1 material visibility/opacity, default from host = 0.6
  speed: 0.35,                      // 0..1 animation speed, default 0.35; 0 => frozen
  density: 0.55,                    // 0..1 texture/detail density
  glow: 0.45,                       // 0..1 glow/brightness
  colors: {                         // optional user overrides; undefined => reference palette
    primary: '#bfe4f2',
    secondary: '#8b7cf6'
  },
  width: 736, height: 95,           // current box size hint (renderer also measures itself)
  radius: 14,
  tuning: { /* raw plugin config fields, see below */ }
}
```

`tuning` carries the material-specific plugin fields (all 0..100 unless noted), so the renderer can
honor the existing panel controls:

- frost: `crystalDensity`, `crystalOpacity`, `crystalReach`, `crystalGrain`, `crystalComplexity`,
  `crystalPlacement`, `crystalMode` (`static|grow|shimmer`), `crystalSize`, `crystalRefraction`
- aurora: `auroraBandCount` (1..10), `auroraFlowSpeed`, `auroraColorBlend`, `auroraWaveAmplitude`
- metal: `metalSkinRoughness`, `metalSkinReflection`, `metalSkinDispersion`, `metalSkinDeform`
- pixel: `pixelNeonSize` (4..16 px), `pixelNeonDensity`, `pixelNeonFlicker` (0..10 Hz),
  `pixelNeonDecoration`
- nebula: `nebulaDensity`, `nebulaGlow`, `nebulaStars`, `nebulaBand`
- ripple: `rippleFrequency`, `rippleCaustic`, `rippleRefraction`, `rippleFlow`
- obsidian: `obsidianFacet`, `obsidianWidth`, `obsidianReflection`, `obsidianSharpness`
- dawn: `dawnFog`, `dawnSunGlow`, `dawnHorizon`, `dawnSunSize`
- cyber: `cyberCircuit`, `cyberMatrix`, `cyberFlicker`, `cyberEdgeGlow`
- jade: `jadeVein`, `jadeMineral`, `jadeGold`, `jadeTranslucency`
- silk: `silkFold`, `silkFoldDepth`, `silkSheen`, `silkFlow`
- lava: `lavaCrack`, `lavaHeat`, `lavaCrystal`, `lavaGlow`

All V3 tuning controls are 0..100 (integer or continuous); the shared engine clamps and maps them
to `uTune`/`uDensity`/`uGlow` uniforms.

The reference design look must be the default when options are defaults (the host defaults are
strength 0.6, speed 0.35, density 0.55, glow 0.45). Map strength so the default 0.6 still looks
rich and close to the reference (do not make the default look washed out).

## Controller interface

```js
{
  update(options) {},        // merge/replace options, re-derive/redo visuals; keep animation running if enabled
  setPointer(nx, ny) {},     // normalized 0..1 box coordinates, drives environment reflection etc.
  clearPointer() {},
  resize() {},               // optional explicit resize (ResizeObserver must already work)
  dispose() {},              // remove layer + any style nodes, cancel RAF/timers, disconnect observers, free WebGL
  diagnostics() { return { skin, webgl: Boolean, layers: [...], animated: Boolean } }
}
```

- Animate with `requestAnimationFrame`, cap to ~30–60 fps, and stop scheduling when
  `motion === false`, `reducedMotion === true`, or disposed. Also listen to
  `matchMedia('(prefers-reduced-motion: reduce)')` if available.
- `update` with new options must not leak layers/listeners/contexts (each update re-uses or cleanly
  replaces resources; creating >1 layer per update is a bug).
- Cache static layers (canvas snapshots) so idle animation is cheap.
- Handle devicePixelRatio (cap at 2).

## Visual direction per material (acceptance is visual fidelity to the reference image)

Use the right technique per material — hybrid CSS + SVG + Canvas + WebGL Shader:

- **Frost (`frosted-crystal`)**: cold blue-grey frosted glass body, fine recursive/fractal ice
  dendrite branches (feathered, not simple tree lines) growing inward from top-right and bottom-left
  corners and fading naturally toward the center, transparent crystal facets with internal
  refraction/edge highlights, micro-grain/frost texture over the glass surface, crisp cold-white rim
  light, bright bottom-center reflection and top highlights. Center remains clean for text.
- **Aurora (`aurora-glass`)**: deep blue-violet glass with continuous, irregular, multi-layered
  aurora curtains/ribbons (teal/cyan/blue/violet/pink), naturally bent/twisted, diffusing and
  slowly flowing — not radial blobs. Add transmitted light through the glass and edge reflections,
  iridescent rim, subtle glass grain. **Use a WebGL fragment shader** for the aurora light curtains
  and glass transmission/reflection; CSS/SVG only as fallback/rim accents.
- **Liquid metal (`liquid-metal-skin`)**: dark graphite metal body with mirror-like specular
  reflections, curved-surface highlights, multi-layer bevels, and a rolled/curled liquid-metal fold
  in the top-right with sharp chrome streaks and soft core shadows. Environment reflection must
  respond to time and pointer position. **Primary rendering must be a WebGL GLSL shader** (analytic
  scene or raymarched/curved surface normals + PMREM-like analytic env map); a simple rotating CSS
  conic/linear gradient is not acceptable as the final material.
- **Pixel neon (`pixel-neon`)**: deep purple-black background, cyan→blue→purple→pink neon rim with
  multi-layer glow, fine pixel matrix/wave bands in the right/bottom area (clusters forming a soft
  wave/cloud), local pixel sparkles/starbursts, pixels at varied size/brightness/opacity, clusters
  that aggregate/spread/twinkle/disperse over time, natural cyan-blue-to-purple-pink transitions.
  Canvas 2D + CSS/SVG accents are appropriate; no WebGL required.

## Preview harness and screenshots

Each worker owns one renderer file, one test file, and may add files only under
`preview/` for their skin if needed; never edit another skin's file, `harness.js`, `harness.css`,
`shot.mjs`, or `skills.js`/`demo.html`/`skins.css` (coordinator owns those).

Shared harness:

- `preview/frost.html`, `preview/aurora.html`, `preview/metal.html`, `preview/pixel.html` load
  `../renderers/<skin>.js` and `./harness.js`; harness builds a mock composer card matching the
  reference layout and calls `material.create(card, options)`. Query params:
  `w`, `h`, `radius`, `motion=0|1`, `strength`, `speed`, `density`, `glow`, `pointer=x,y`
  (e.g. `aurora.html?w=970&h=510&radius=24`).
- Screenshot helper (`shot.mjs`) launches headless Chrome via CDP on an isolated port/profile:

```sh
node orca-skins-v2/preview/shot.mjs --page frost --out orca-skins-v2/screenshots/frost-ref.png --w 970 --h 510 --port 9341
node orca-skins-v2/preview/shot.mjs --page frost --out orca-skins-v2/screenshots/frost-real.png --w 736 --h 95 --radius 14 --compact 1 --port 9341
```

`--compact 1` renders a compact mock composer for the real 736×95 size. Capture at least:
`<skin>-ref.png` (970×510, reference aspect) and `<skin>-real.png` (736×95 actual composer).
Also capture a motion/time variant (e.g. add `--wait 2500` or `--pointer 0.85,0.15` for metal/aurora)
if animation is meaningful. **Open your screenshots with Read and compare them side by side with the
reference image; iterate until visually close (texture, lighting, silhouette/positions, colors,
layering, detail density).**

## Tests

Add `orca-skins-v2/tests/<skin>.test.mjs` runnable with `node --test` from the repo root. Use
Node's `vm` with a minimal fake `window`/`document` (jsdom is available in `node_modules` if
needed) to assert:

- module registers on `OrcaSkinV2Materials[<id>]` without module syntax;
- `create` normalizes options and returns the controller with the required methods;
- `update`/`setPointer`/`clearPointer`/`dispose` are safe and dispose removes the layer and stops
  animation (fake requestAnimationFrame/canvas contexts);
- if WebGL/shaders are involved, a missing WebGL context falls back without throwing.

Keep tests self-contained and fast (< 5s each). Do not edit tests outside your file.
