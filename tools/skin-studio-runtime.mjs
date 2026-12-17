#!/usr/bin/env node
/**
 * Node-side bridge between the skin studio controls and the procedural canvas
 * engine. The engine is `panels/dashboard/skin-studio.js`, a classic script
 * shared with the injector's evaluated source, the panel gallery and the
 * `skins.json` preview builder.
 *
 * The four procedural presets replace the static background-image path:
 *   frosted-crystal, aurora-glass, liquid-metal-skin, pixel-neon
 */
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SKIN_STUDIO_ENGINE_PATH = fileURLToPath(
  new URL('../panels/dashboard/skin-studio.js', import.meta.url)
)

export const SKIN_STUDIO_RENDERER_DIR = fileURLToPath(
  new URL('../orca-skins-v2/renderers/', import.meta.url)
)

const SKIN_STUDIO_RENDERER_FILES = ['frost.js', 'aurora.js', 'metal.js', 'pixel.js']

export const PROCEDURAL_SKINS = [
  'frosted-crystal',
  'aurora-glass',
  'liquid-metal-skin',
  'pixel-neon'
]

let cached = null

/**
 * The V2 material renderers register themselves on `window.OrcaSkinV2Materials`
 * when evaluated. They are injected before the engine so `attach()` can pick
 * the matching renderer for the active preset.
 */
export function readSkinV2RenderersSource() {
  const parts = []
  try {
    for (const file of SKIN_STUDIO_RENDERER_FILES) {
      const source = readFileSync(join(SKIN_STUDIO_RENDERER_DIR, file), 'utf8')
      if (source.trim()) parts.push(source)
    }
  } catch {
    return parts.join('\n')
  }
  return parts.join('\n')
}

export function readSkinStudioEngine() {
  try {
    const paths = [
      ...SKIN_STUDIO_RENDERER_FILES.map((file) => join(SKIN_STUDIO_RENDERER_DIR, file)),
      SKIN_STUDIO_ENGINE_PATH
    ]
    const stamp = paths
      .map((path) => {
        const stat = statSync(path)
        return `${stat.mtimeMs}:${stat.size}`
      })
      .join('|')
    if (cached && cached.stamp === stamp) return cached.source
    const engine = readFileSync(SKIN_STUDIO_ENGINE_PATH, 'utf8')
    const renderers = readSkinV2RenderersSource()
    const source = renderers.trim() ? `${renderers}\n;${engine}` : engine
    cached = { stamp, source }
    return source
  } catch {
    return cached?.source ?? ''
  }
}

/** True only for the four procedural presets; image skins keep their path. */
export function proceduralSkinEnabled(config) {
  return Boolean(
    config &&
      config.composerSkin === true &&
      PROCEDURAL_SKINS.includes(config.composerSkinPreset)
  )
}

/** Compatibility alias for the historic frosted-crystal helper. */
export function skinStudioEnabled(config) {
  return proceduralSkinEnabled(config)
}

/**
 * Translate the flat UI config into the engine's own object. Unknown values
 * stay as-is on purpose: the engine normalizes them, so the panel, the worker
 * and the injector all share one validation path.
 */
export function skinStudioConfigFromUi(config) {
  const raw = config && typeof config === 'object' ? config : {}
  const preset = PROCEDURAL_SKINS.includes(raw.composerSkinPreset)
    ? raw.composerSkinPreset
    : 'frosted-crystal'
  const crystal = preset === 'frosted-crystal'
  return {
    skin: preset,
    color: raw.skinPrimaryColor ?? raw.crystalColor ?? '#bfe4f2',
    secondary: raw.skinSecondaryColor ?? '#8b7cf6',
    backgroundOpacity: raw.skinBackgroundOpacity ?? 62,
    materialStrength: raw.skinMaterialStrength ?? 60,
    textureDensity: raw.skinTextureDensity ?? 55,
    borderWidth: raw.skinBorderWidth ?? 1.5,
    cornerRadius: raw.skinCornerRadius ?? 0,
    decorationCoverage: raw.skinDecorationCoverage ?? 55,
    glow: raw.skinGlow ?? 45,
    // The crystal keeps the historic four-value placement; every other skin
    // uses the shared placement. Both are accepted by the engine.
    placement: crystal
      ? raw.crystalPlacement ?? raw.skinPlacement ?? 'diagonal'
      : raw.skinPlacement ?? 'diagonal',
    motion: raw.skinMotion ?? 'flow',
    trigger: raw.skinTrigger ?? 'always',
    veil: raw.composerSkinVeil ?? 35,

    crystalColor: raw.crystalColor ?? raw.skinPrimaryColor ?? '#bfe4f2',
    crystalDensity: raw.crystalDensity ?? 55,
    crystalOpacity: raw.crystalOpacity ?? 62,
    crystalReach: raw.crystalReach ?? 52,
    crystalGrain: raw.crystalGrain ?? 45,
    crystalComplexity: raw.crystalComplexity ?? 58,
    crystalPlacement: raw.crystalPlacement ?? 'diagonal',
    mode: raw.crystalMode ?? 'static',
    size: raw.crystalSize ?? 50,
    refraction: raw.crystalRefraction ?? 55,
    density: raw.crystalDensity ?? 55,
    opacity: raw.crystalOpacity ?? 62,
    reach: raw.crystalReach ?? 52,
    grain: raw.crystalGrain ?? 45,
    complexity: raw.crystalComplexity ?? 58,

    auroraBandCount: raw.auroraBandCount ?? 5,
    auroraFlowSpeed: raw.auroraFlowSpeed ?? 35,
    auroraColorBlend: raw.auroraColorBlend ?? 70,
    auroraWaveAmplitude: raw.auroraWaveAmplitude ?? 45,

    metalSkinRoughness: raw.metalSkinRoughness ?? 30,
    metalSkinReflection: raw.metalSkinReflection ?? 78,
    metalSkinDispersion: raw.metalSkinDispersion ?? 24,
    metalSkinDeform: raw.metalSkinDeform ?? 40,

    pixelNeonSize: raw.pixelNeonSize ?? 8,
    pixelNeonDensity: raw.pixelNeonDensity ?? 55,
    pixelNeonFlicker: raw.pixelNeonFlicker ?? 2,
    pixelNeonDecoration: raw.pixelNeonDecoration ?? 'none'
  }
}

/**
 * The expression evaluated in the Orca renderer. Attaching is idempotent: a
 * second apply updates the existing controller when the engine revision
 * matches, and recreates it when the renderer changed.
 */
export function buildSkinStudioSource(config) {
  const source = readSkinStudioEngine()
  if (!source.trim()) return 'false'
  const settings = JSON.stringify(skinStudioConfigFromUi(config))
  return `;(() => {
  try {
    ${source}
    const engine = window.OrcaSkinStudio || window.OrcaFrostedCrystal;
    if (!engine) return false;
    const settings = ${settings};
    const existing = window.__powertoolsCrystal;
    if (
      existing &&
      existing.version === engine.version &&
      existing.revision === engine.revision &&
      typeof existing.update === 'function' &&
      !existing.disposed
    ) {
      existing.update(settings);
    } else {
      try { existing?.dispose?.(); } catch {}
      window.__powertoolsCrystal = engine.attach(settings);
    }
    return Boolean(window.__powertoolsCrystal);
  } catch (error) {
    try { console.warn('[powertools-skin]', error); } catch {}
    return false;
  }
})()`
}

export function buildSkinStudioDisposeSource() {
  return `;(() => {
  try {
    window.__powertoolsCrystal?.dispose?.();
  } catch {}
  try {
    delete window.__powertoolsCrystal;
  } catch {}
  document.querySelectorAll('.pt-crystal-canvas, .pt-skin-studio-canvas, .orac-v2-layer').forEach((el) => el.remove());
})()`
}
