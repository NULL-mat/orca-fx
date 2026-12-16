/**
 * Liquid Metal: shared, DOM-free model for the metal rendering system.
 *
 * This file is the single source of truth for what a metal configuration may
 * contain, which materials exist, and which parameters apply to a given
 * component/surface/motion combination. The worker uses it to validate
 * `ui-config.json`; the panel and the CDP injector use the same tables so the
 * preview and the real composer button never drift apart.
 *
 * The WebGL shader itself lives in `panels/dashboard/liquid-metal.js` (a
 * classic script so the panel can load it from a file:// URL). Keep the
 * material ids and the enum members in this file and in that runtime aligned;
 * `src/ui/liquid-metal.test.ts` and `src/ui/metal.test.mjs` enforce it.
 */

export type MetalComponent = 'circle' | 'text' | 'button' | 'badge' | 'icon'

export type MetalMaterialId =
  | 'liquid-silver'
  | 'mirror-chrome'
  | 'color-chrome'
  | 'titanium'
  | 'liquid-gold'
  | 'dark-metal'
  | 'brushed-metal'
  | 'aurora-metal'

/** How much of the component the metal fills. */
export type MetalSurface = 'border' | 'full' | 'highlight'

/** None of these are a linear gradient: the shader always builds a specular reflection. */
export type MetalMotion = 'static' | 'flow' | 'ring-sweep' | 'wave'

/** When the effect is allowed to draw. */
export type MetalTrigger = 'content' | 'focus' | 'always' | 'working'

/** Parameter ids, used by the panel to show only the relevant sliders. */
export type MetalParamKey =
  | 'reflectionStrength'
  | 'highlightBrightness'
  | 'roughness'
  | 'edgeThickness'
  | 'glowRange'
  | 'dispersion'
  | 'flowSpeed'
  | 'deformStrength'
  | 'neighborDistance'
  | 'cursorRange'

export type MetalMaterial = {
  id: MetalMaterialId
  /** i18n key in the panel; both languages must define it. */
  labelKey: string
  /** Base / mid tone of the metal. */
  base: string
  /** Crevice and reflected-shadow tone. */
  deep: string
  /** First dispersion tint (blue/cyan). */
  tintA: string
  /** Second dispersion tint (violet/gold). */
  tintB: string
  /** Near-white specular tone. */
  highlight: string
  /** Recommended roughness, 0 (mirror) – 1 (brushed). */
  roughness: number
  /** Recommended dispersion amount, 0 – 1. */
  dispersion: number
  /** CSS gradient used by the material chip in the panel. */
  swatch: string
}

export type MetalConfig = {
  enabled: boolean
  /**
   * Accepted for backward compatibility with saved configs and the injected
   * composer button. The panel no longer offers a component-type control and
   * the panel preview always draws the default circle button.
   */
  component: MetalComponent
  material: MetalMaterialId
  surface: MetalSurface
  /** Outer halo around the surface. */
  glow: boolean
  /** Environment reflection. */
  reflection: boolean
  /** Pointer changes the reflection direction and highlight. */
  cursorReflection: boolean
  /** Nearby components appear as a soft reflection. */
  neighborReflection: boolean
  /** Liquid bending near the pointer. */
  deform: boolean
  motion: MetalMotion
  trigger: MetalTrigger
  reflectionStrength: number
  highlightBrightness: number
  roughness: number
  edgeThickness: number
  glowRange: number
  dispersion: number
  flowSpeed: number
  deformStrength: number
  neighborDistance: number
  cursorRange: number
}

export const METAL_COMPONENTS: readonly MetalComponent[] = [
  'circle',
  'text',
  'button',
  'badge',
  'icon'
]

export const METAL_SURFACES: readonly MetalSurface[] = ['border', 'full', 'highlight']
export const METAL_MOTIONS: readonly MetalMotion[] = ['static', 'flow', 'ring-sweep', 'wave']
export const METAL_TRIGGERS: readonly MetalTrigger[] = ['content', 'focus', 'always', 'working']

/**
 * Eight materials. Silver-white is the default; colour chrome is the second
 * preset and the one to use when the request says “彩色铬”. Dispersion stays
 * low enough that the surface reads as metal, not a rainbow.
 */
export const METAL_MATERIALS: readonly MetalMaterial[] = [
  {
    id: 'liquid-silver',
    labelKey: 'metalMaterialLiquidSilver',
    base: '#d9e2ec',
    deep: '#46525f',
    tintA: '#9fd3ff',
    tintB: '#cfc0ff',
    highlight: '#ffffff',
    roughness: 0.26,
    dispersion: 0.2,
    swatch: 'radial-gradient(circle at 30% 24%, #ffffff 0%, #d9e2ec 38%, #8b98a8 70%, #46525f 100%)'
  },
  {
    id: 'mirror-chrome',
    labelKey: 'metalMaterialMirrorChrome',
    base: '#eef2f7',
    deep: '#2b3442',
    tintA: '#bfe6ff',
    tintB: '#e8d8ff',
    highlight: '#ffffff',
    roughness: 0.1,
    dispersion: 0.16,
    swatch: 'radial-gradient(circle at 28% 20%, #ffffff 0%, #eef2f7 30%, #7f8b9c 62%, #2b3442 100%)'
  },
  {
    id: 'color-chrome',
    labelKey: 'metalMaterialColorChrome',
    base: '#dfe7f5',
    deep: '#3b2a5a',
    tintA: '#7db9ff',
    tintB: '#ff9ad5',
    highlight: '#ffffff',
    roughness: 0.18,
    dispersion: 0.68,
    swatch: 'linear-gradient(135deg, #7db9ff 0%, #dfe7f5 38%, #ff9ad5 66%, #3b2a5a 100%)'
  },
  {
    id: 'titanium',
    labelKey: 'metalMaterialTitanium',
    base: '#b8b2a8',
    deep: '#4b4640',
    tintA: '#d9c7a8',
    tintB: '#a8c4d4',
    highlight: '#fbf7ef',
    roughness: 0.5,
    dispersion: 0.12,
    swatch: 'linear-gradient(145deg, #d9c7a8 0%, #b8b2a8 40%, #6f6a63 72%, #4b4640 100%)'
  },
  {
    id: 'liquid-gold',
    labelKey: 'metalMaterialLiquidGold',
    base: '#f2cf7a',
    deep: '#6b4a12',
    tintA: '#ffe9a8',
    tintB: '#ffb347',
    highlight: '#fff8df',
    roughness: 0.24,
    dispersion: 0.22,
    swatch: 'radial-gradient(circle at 32% 22%, #fff8df 0%, #f2cf7a 36%, #c9942f 68%, #6b4a12 100%)'
  },
  {
    id: 'dark-metal',
    labelKey: 'metalMaterialDarkMetal',
    base: '#6f7784',
    deep: '#14181f',
    tintA: '#8fb6d9',
    tintB: '#b39ddb',
    highlight: '#e8edf5',
    roughness: 0.42,
    dispersion: 0.18,
    swatch: 'radial-gradient(circle at 30% 24%, #b8c0cc 0%, #6f7784 40%, #2a303a 72%, #14181f 100%)'
  },
  {
    id: 'brushed-metal',
    labelKey: 'metalMaterialBrushed',
    base: '#c3c8cf',
    deep: '#59616b',
    tintA: '#dfe6ee',
    tintB: '#aab4c0',
    highlight: '#ffffff',
    roughness: 0.72,
    dispersion: 0.08,
    swatch: 'repeating-linear-gradient(115deg, #dfe6ee 0 2px, #c3c8cf 2px 5px, #9aa3ae 5px 6px, #c3c8cf 6px 9px)'
  },
  {
    id: 'aurora-metal',
    labelKey: 'metalMaterialAurora',
    base: '#cfe3ee',
    deep: '#24424f',
    tintA: '#7cf0d0',
    tintB: '#b18cff',
    highlight: '#f2fffb',
    roughness: 0.3,
    dispersion: 0.55,
    swatch: 'linear-gradient(125deg, #7cf0d0 0%, #cfe3ee 36%, #b18cff 68%, #24424f 100%)'
  }
]

export const METAL_DEFAULTS: MetalConfig = {
  enabled: true,
  component: 'circle',
  material: 'liquid-silver',
  surface: 'border',
  glow: true,
  reflection: true,
  cursorReflection: true,
  neighborReflection: true,
  deform: true,
  motion: 'ring-sweep',
  trigger: 'always',
  reflectionStrength: 0.78,
  highlightBrightness: 0.9,
  roughness: 0.28,
  edgeThickness: 1.6,
  glowRange: 16,
  dispersion: 0.28,
  flowSpeed: 1,
  deformStrength: 0.45,
  neighborDistance: 56,
  cursorRange: 120
}

/** Clamp ranges, in the order the panel lists the parameters. */
export const METAL_PARAM_RANGES: Readonly<
  Record<MetalParamKey, { min: number; max: number; step: number; fallback: number }>
> = {
  reflectionStrength: { min: 0, max: 1, step: 0.05, fallback: METAL_DEFAULTS.reflectionStrength },
  highlightBrightness: {
    min: 0,
    max: 1,
    step: 0.05,
    fallback: METAL_DEFAULTS.highlightBrightness
  },
  roughness: { min: 0, max: 1, step: 0.01, fallback: METAL_DEFAULTS.roughness },
  edgeThickness: { min: 0, max: 8, step: 0.1, fallback: METAL_DEFAULTS.edgeThickness },
  glowRange: { min: 0, max: 48, step: 1, fallback: METAL_DEFAULTS.glowRange },
  dispersion: { min: 0, max: 1, step: 0.01, fallback: METAL_DEFAULTS.dispersion },
  flowSpeed: { min: 0.1, max: 2.5, step: 0.1, fallback: METAL_DEFAULTS.flowSpeed },
  deformStrength: { min: 0, max: 1, step: 0.05, fallback: METAL_DEFAULTS.deformStrength },
  neighborDistance: { min: 0, max: 160, step: 1, fallback: METAL_DEFAULTS.neighborDistance },
  cursorRange: { min: 0, max: 240, step: 1, fallback: METAL_DEFAULTS.cursorRange }
}

const MATERIAL_IDS = METAL_MATERIALS.map((material) => material.id)
const MATERIAL_BY_ID = new Map(METAL_MATERIALS.map((material) => [material.id, material]))

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback
}

export function getMetalMaterial(id: unknown): MetalMaterial {
  return (
    (typeof id === 'string' ? MATERIAL_BY_ID.get(id as MetalMaterialId) : undefined) ??
    METAL_MATERIALS[0]
  )
}

/**
 * Validate an untrusted metal configuration. Missing keys fall back to
 * `fallback`, so a partial nested patch can be merged by the caller.
 */
export function sanitizeMetalConfig(
  value: unknown,
  fallback: MetalConfig = METAL_DEFAULTS
): MetalConfig {
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  const out: MetalConfig = { ...fallback }

  if (typeof raw.enabled === 'boolean') out.enabled = raw.enabled
  if (typeof raw.glow === 'boolean') out.glow = raw.glow
  if (typeof raw.reflection === 'boolean') out.reflection = raw.reflection
  if (typeof raw.cursorReflection === 'boolean') out.cursorReflection = raw.cursorReflection
  if (typeof raw.neighborReflection === 'boolean') out.neighborReflection = raw.neighborReflection
  if (typeof raw.deform === 'boolean') out.deform = raw.deform

  out.component = oneOf(raw.component, METAL_COMPONENTS, fallback.component)
  out.material = oneOf(raw.material, MATERIAL_IDS as readonly MetalMaterialId[], fallback.material)
  out.surface = oneOf(raw.surface, METAL_SURFACES, fallback.surface)
  out.motion = oneOf(raw.motion, METAL_MOTIONS, fallback.motion)
  out.trigger = oneOf(raw.trigger, METAL_TRIGGERS, fallback.trigger)

  // Switching material applies that material's recommended finish unless the
  // same patch explicitly sets it. Without this the sliders kept the previous
  // material's values (e.g. a mirror's roughness on brushed metal) and the
  // preset table's roughness/dispersion were dead data.
  const materialChanged = out.material !== fallback.material
  const preset = getMetalMaterial(out.material)
  for (const key of Object.keys(METAL_PARAM_RANGES) as MetalParamKey[]) {
    const range = METAL_PARAM_RANGES[key]
    const recommended =
      materialChanged && raw[key] === undefined
        ? key === 'roughness'
          ? preset.roughness
          : key === 'dispersion'
            ? preset.dispersion
            : fallback[key]
        : fallback[key]
    out[key] = clamp(raw[key], range.min, range.max, recommended)
  }

  return out
}

/**
 * Which parameter sliders make sense for this configuration. The panel reads
 * this list from `ui.get`, so the worker stays the only place that decides.
 */
export function visibleMetalParams(
  config: MetalConfig,
  material: MetalMaterial = getMetalMaterial(config.material)
): MetalParamKey[] {
  const ringCapable =
    config.component === 'circle' || config.component === 'button' || config.component === 'badge'
  const visibility: Record<MetalParamKey, boolean> = {
    reflectionStrength: config.reflection,
    highlightBrightness: true,
    roughness: true,
    // Border uses the value for the shape ring or the glyph outline;
    // highlight uses it for the specular band, but only on shapes (the glyph
    // highlight is spec-driven and has no ring). Full metal never uses it.
    edgeThickness:
      config.surface === 'border' || (config.surface === 'highlight' && ringCapable),
    glowRange: config.glow,
    // Dispersion tints the fresnel term independently of the reflection and
    // glow switches, so hide it only for materials that have no dispersion.
    dispersion: material.dispersion > 0.05,
    flowSpeed: config.motion !== 'static',
    deformStrength: config.deform,
    neighborDistance: config.neighborReflection,
    cursorRange: config.cursorReflection || config.deform
  }
  return (Object.keys(visibility) as MetalParamKey[]).filter((key) => visibility[key])
}

/** A resolved configuration plus the material descriptor the shader needs. */
export type ResolvedMetal = {
  config: MetalConfig
  material: MetalMaterial
}

export function resolveMetalConfig(value: unknown): ResolvedMetal {
  const config = sanitizeMetalConfig(value, METAL_DEFAULTS)
  return { config, material: getMetalMaterial(config.material) }
}

/**
 * A compact, deterministic description used by the panel status line and by
 * diagnostics. Never includes user content.
 */
export function describeMetal(config: MetalConfig): string {
  const material = getMetalMaterial(config.material)
  return `${config.component}/${material.id}/${config.surface}/${config.motion}`
}

export const METAL_RUNTIME_VERSION = 1
