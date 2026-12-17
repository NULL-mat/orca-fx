# Orca FX V3 material skins — integration report

## What was added

Eight procedural materials now live in the composer skin library next to the original four V2
skins (`frosted-crystal`, `aurora-glass`, `liquid-metal-skin`, `pixel-neon`):

| id | 名称 | 渲染 |
| --- | --- | --- |
| `nebula` | 星云深空 | shared V3 GLSL: multi-octave fbm clouds + warped band + star field + pink core |
| `ripple` | 水波玻璃 | broad soft caustic bands (no lightning/branch language) + glass refraction |
| `obsidian` | 暗曜玻璃 | broad curved facet fill + layered reflections + thin silver-blue rim |
| `dawn` | 薄雾晨光 | fog layers + warped horizon + partially hidden warm sun + volumetric glow |
| `cyber` | 赛博霓虹 | cyan→violet edge gradient, circuit polylines, dissolving dot matrix |
| `jade` | 翡翠玉石 | mineral fbm bands + marbled translucent layers + branching fine gold veins |
| `silk` | 流光丝绸 | broad directional folds + anisotropic sheen + moving light bands |
| `lava` | 熔岩晶体 | warped Voronoi facets + branching fissures + orange-gold molten cores |

Shared implementation: `orca-skins-v2/renderers/shared/v3-materials.js` owns one WebGL context, a
30 fps scheduler, per-material programs, DPR cap (2, width ≈ 960), visibility/intersection pause,
reduced-motion handling and a detailed Canvas 2D fallback that reuses
`orca-skins-v3/fallback-textures.js` plus procedural overlays.

## Files

- `orca-skins-v2/renderers/{nebula,ripple,obsidian,dawn,cyber,jade,silk,lava}.js`
- `orca-skins-v2/renderers/shared/v3-materials.js`
- `orca-skins-v2/tests/{...}.test.mjs` + `orca-skins-v2/tests/support/v3-harness.mjs`
- `panels/dashboard/skin-studio.js` (12 skins, `REVISION = 6`, V2 tuning map, preview families)
- `panels/dashboard/index.html` (script tags, procedural list, defaults, dynamic V3 controls)
- `src/ui/skin-studio.ts`, `src/ui/config.ts`, `src/protocol.ts` consumers
- `tools/skin-studio-runtime.mjs`, `tools/ui-inject.mjs`, `tools/build-skin-previews.mjs`
- `skins.json` (old eight static skins removed; twelve procedural entries remain)
- `orca-skins-v2/renderers/CONTRACT.md`, `orca-skins-v2/README.md`

`none` and `custom` remain gallery entries; the stored default preset migrates from the removed
`frost` id to `frosted-crystal`, and the default background preset moves to `nebula`.

## Verification

- `orca plugin test .`: **560 passed, 0 failed**
- `orca plugin validate .`: **ok**
- `node --test orca-skins-v2/tests/*.test.mjs`: **82 passed**
- Live Orca (debug port 55600): applied each material to the real composer through the worktree
  engine; WebGL diagnostics reported `webgl: true`, correct skin/mode, one item, one layer.
- Panel gallery: 14 cards with 12 live canvases (none/custom have no live material).
- WebGL-disabled probe in Orca: `fallback: true`, detailed jade Canvas 2D/WebP output.

### Screenshots (`orca-skins-v2/screenshots/`)

- `v3-<id>-real-t0.png`, `v3-<id>-real-t1.png` — eight skins, 736×95.6, two motion frames.
- `v3-real-contact.png` — labelled contact sheet of all 16 frames.
- `v3-gallery-live.png` — panel skin library with every card and live preview.
- `v3-fallback-jade.png` — Canvas 2D fallback with WebGL disabled.
- `hard-contact.png` — all eight GLSL functions rendered in isolation for material comparison.

The real-composer frames snapshot the actual Orca composer DOM/material canvas into a fixed
736×95.6 clone because the shared Orca window is being used concurrently and its composer height
changes with multi-line input; the material bitmap and native text/toolbar are from the real page.

## Known gaps

- **Obsidian** still reads slightly brighter/more neon than the “near-black, very low-key” target;
  the broad facet and layered reflections are present, but the highlight could be further reduced.
- **Cyber** is intentionally subtle; at low `glow` it may be too dark. Raise glow/density to see
  more circuits and matrix dots.
- **Jade** is brighter green than a deep emerald stone; gold veins and translucency are present.
- **Lava** cracks remain somewhat Voronoi-regular although warped.
- **Ripple** now uses broad water bands rather than lightning, but still reads slightly directional.
- A live **light-theme composer** screenshot was not captured because the shared Orca window is in
  dark theme; light palettes are exercised by the dawn/jade/silk gallery previews and the shader's
  theme post-process.
- Chinese IME and native menu interaction were not driven interactively; the layer is
  `pointer-events:none`, `aria-hidden`, z-index behind content and does not attach input listeners.
- The full-effect combination screenshot was taken before the final cleanup and is not included; DOM
  diagnostics showed the skin layer coexisting with frost, caret glow, beam and background attrs.

## Manual check

1. `orca plugin dev load <this worktree>` (approve) and open the FX panel.
2. Effects hub → composer skin → 调整 → the skin library.
3. The eight new cards render live previews; selecting one applies it and reveals the dynamic
   material parameter panel (four sliders + number inputs).
