/**
 * Liquid Metal: shared, DOM-free model for the circular composer send button.
 *
 * The effect targets exactly one thing: the round send/stop button on the
 * right of Orca's composer. Eight procedural materials, three presentations,
 * four independent light switches, a liquid bend and four distinct motions are
 * free to combine; switching one dimension never resets another.
 *
 * This file is the single source of truth for the configuration surface. The
 * renderer (`panels/dashboard/metal-fx.js`) and the Orca adapter
 * (`panels/dashboard/liquid-metal.js`) carry their own classic-script copies of
 * the material table because they run inside the host page; the runtime tests
 * assert that both copies stay identical to this typed model.
 */

export type MetalComponent = 'circle'

/** Eight materials. The ids are the canonical values saved in ui-config.json. */
export type MetalMaterialId =
  | 'silver'
  | 'chrome'
  | 'chromatic'
  | 'titanium'
  | 'gold'
  | 'dark'
  | 'brushed'
  | 'aurora'

/** How much of the button the metal fills. */
export type MetalSurface = 'rim' | 'full' | 'local'

/** None of these are a linear gradient: the shader builds a specular surface. */
export type MetalMotion = 'static' | 'flow' | 'sweep' | 'wave'

/** When the effect is allowed to draw. */
export type MetalTrigger = 'typing' | 'focus' | 'always' | 'working'

/** Parameter ids, used by the panel to show only the relevant sliders. */
export type MetalParamKey =
  | 'reflection'
  | 'highlight'
  | 'roughness'
  | 'edgeWidth'
  | 'haloRange'
  | 'dispersion'
  | 'speed'
  | 'bendStrength'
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
  /** Linear RGB tint used by the shader. */
  tint: [number, number, number]
  /** How strongly the surface warps and flows, 0 – 1. */
  bend: number
  /** Fine horizontal brushing strength (0 for polished materials). */
  grain: number
  /** CSS gradient used by the material chip in the panel. */
  swatch: string
}

export type MetalConfig = {
  enabled: boolean
  material: MetalMaterialId
  surface: MetalSurface
  /** Outer halo around the metal edge. */
  halo: boolean
  /** Procedural environment reflection on the metal surface. */
  environment: boolean
  /** Pointer moves a local specular glint. */
  cursorReflection: boolean
  /** Nearby components receive a soft local reflection. */
  neighborReflection: boolean
  /** Liquid bending near the pointer. */
  bend: boolean
  motion: MetalMotion
  trigger: MetalTrigger
  reflection: number
  highlight: number
  /** `null` follows the material preset; a number is an explicit override. */
  roughness: number | null
  edgeWidth: number
  haloRange: number
  dispersion: number
  speed: number
  bendStrength: number
  cursorRange: number
}

export const METAL_SURFACES: readonly MetalSurface[] = ['rim', 'full', 'local']
export const METAL_MOTIONS: readonly MetalMotion[] = ['static', 'flow', 'sweep', 'wave']
export const METAL_TRIGGERS: readonly MetalTrigger[] = ['typing', 'focus', 'always', 'working']

/**
 * Eight materials. Silver-white is the default. Every entry carries a distinct
 * tint, roughness and flow amount so the renderer can produce clearly
 * different surfaces rather than one gradient in eight hues.
 */
export const METAL_MATERIALS: readonly MetalMaterial[] = [
  {
    id: 'silver',
    labelKey: 'metalMaterialLiquidSilver',
    base: '#dbe4ef',
    deep: '#39434f',
    tintA: '#9fc9ff',
    tintB: '#cfd9ff',
    highlight: '#ffffff',
    roughness: 0.14,
    dispersion: 0.05,
    tint: [0.8, 0.86, 0.98],
    bend: 0.85,
    grain: 0,
    swatch: 'radial-gradient(circle at 30% 22%, #ffffff 0%, #dbe4ef 34%, #7f8ea1 68%, #39434f 100%)'
  },
  {
    id: 'chrome',
    labelKey: 'metalMaterialMirrorChrome',
    base: '#f2f6fb',
    deep: '#1b2129',
    tintA: '#cfeaff',
    tintB: '#e8edff',
    highlight: '#ffffff',
    roughness: 0.045,
    dispersion: 0.03,
    tint: [0.9, 0.93, 1],
    bend: 0.12,
    grain: 0,
    swatch: 'linear-gradient(150deg, #ffffff 0%, #f2f6fb 24%, #8a97a8 52%, #1b2129 76%, #f2f6fb 100%)'
  },
  {
    id: 'chromatic',
    labelKey: 'metalMaterialColorChrome',
    base: '#e2e9f6',
    deep: '#2a2440',
    tintA: '#8ec8ff',
    tintB: '#ffa6e2',
    highlight: '#ffffff',
    roughness: 0.12,
    dispersion: 0.78,
    tint: [0.78, 0.84, 1],
    bend: 0.42,
    grain: 0,
    swatch: 'radial-gradient(circle at 30% 22%, #ffffff 0%, #e2e9f6 30%, #a9c8ff 56%, #f0a6e0 76%, #2a2440 100%)'
  },
  {
    id: 'titanium',
    labelKey: 'metalMaterialTitanium',
    base: '#c4c3bd',
    deep: '#34383d',
    tintA: '#aebfc8',
    tintB: '#d8d2c4',
    highlight: '#f6f4ee',
    roughness: 0.42,
    dispersion: 0.05,
    tint: [0.7, 0.72, 0.74],
    bend: 0.1,
    grain: 0.18,
    swatch: 'linear-gradient(145deg, #e7e6e1 0%, #c4c3bd 38%, #82868c 70%, #34383d 100%)'
  },
  {
    id: 'gold',
    labelKey: 'metalMaterialLiquidGold',
    base: '#e8bd66',
    deep: '#4a2f08',
    tintA: '#ffe6a8',
    tintB: '#d98c2b',
    highlight: '#fff7e0',
    roughness: 0.16,
    dispersion: 0.06,
    tint: [1, 0.74, 0.34],
    bend: 0.55,
    grain: 0,
    swatch: 'radial-gradient(circle at 32% 20%, #fff7e0 0%, #e8bd66 34%, #b57b1e 68%, #4a2f08 100%)'
  },
  {
    id: 'dark',
    labelKey: 'metalMaterialDarkMetal',
    base: '#4a5462',
    deep: '#090c12',
    tintA: '#7fb3e6',
    tintB: '#9a8fd8',
    highlight: '#dfe9f7',
    roughness: 0.22,
    dispersion: 0.06,
    tint: [0.3, 0.37, 0.5],
    bend: 0.22,
    grain: 0.04,
    swatch: 'radial-gradient(circle at 28% 22%, #8fa9c9 0%, #4a5462 38%, #1b2230 68%, #090c12 100%)'
  },
  {
    id: 'brushed',
    labelKey: 'metalMaterialBrushed',
    base: '#c9cdd2',
    deep: '#4b525b',
    tintA: '#e2e7ec',
    tintB: '#aab3bd',
    highlight: '#ffffff',
    roughness: 0.55,
    dispersion: 0.02,
    tint: [0.78, 0.81, 0.85],
    bend: 0.08,
    grain: 1,
    swatch: 'repeating-linear-gradient(112deg, #eef1f4 0 1px, #c9cdd2 1px 3px, #8f97a1 3px 4px, #c9cdd2 4px 6px)'
  },
  {
    id: 'aurora',
    labelKey: 'metalMaterialAurora',
    base: '#cfe6f2',
    deep: '#142f3d',
    tintA: '#6ff0d0',
    tintB: '#a88bff',
    highlight: '#f0fffb',
    roughness: 0.16,
    dispersion: 0.85,
    tint: [0.56, 0.72, 0.98],
    bend: 0.62,
    grain: 0,
    swatch: 'linear-gradient(125deg, #6ff0d0 0%, #cfe6f2 34%, #a88bff 66%, #142f3d 100%)'
  }
]

export const METAL_DEFAULTS: MetalConfig = {
  enabled: true,
  material: 'silver',
  surface: 'rim',
  halo: true,
  environment: true,
  cursorReflection: true,
  neighborReflection: false,
  bend: true,
  motion: 'flow',
  trigger: 'always',
  reflection: 0.78,
  highlight: 0.9,
  roughness: null,
  edgeWidth: 1.6,
  haloRange: 16,
  dispersion: 0.22,
  speed: 1,
  bendStrength: 0.45,
  cursorRange: 120
}

/** Clamp ranges, in the order the panel lists the parameters. */
export const METAL_PARAM_RANGES: Readonly<
  Record<MetalParamKey, { min: number; max: number; step: number; fallback: number }>
> = {
  reflection: { min: 0, max: 1, step: 0.05, fallback: METAL_DEFAULTS.reflection },
  highlight: { min: 0, max: 1, step: 0.05, fallback: METAL_DEFAULTS.highlight },
  roughness: { min: 0, max: 1, step: 0.01, fallback: 0.3 },
  edgeWidth: { min: 0, max: 8, step: 0.1, fallback: METAL_DEFAULTS.edgeWidth },
  haloRange: { min: 0, max: 48, step: 1, fallback: METAL_DEFAULTS.haloRange },
  dispersion: { min: 0, max: 1, step: 0.01, fallback: METAL_DEFAULTS.dispersion },
  speed: { min: 0.1, max: 2.5, step: 0.1, fallback: METAL_DEFAULTS.speed },
  bendStrength: { min: 0, max: 1, step: 0.05, fallback: METAL_DEFAULTS.bendStrength },
  cursorRange: { min: 0, max: 240, step: 1, fallback: METAL_DEFAULTS.cursorRange }
}

const MATERIAL_IDS = METAL_MATERIALS.map((material) => material.id)
const MATERIAL_BY_ID = new Map(METAL_MATERIALS.map((material) => [material.id, material]))

/**
 * Saved configurations from earlier versions used longer ids and different
 * names. They are migrated on read, never written back.
 */
const LEGACY_MATERIALS: Record<string, MetalMaterialId> = {
  'liquid-silver': 'silver',
  'mirror-chrome': 'chrome',
  'color-chrome': 'chromatic',
  titanium: 'titanium',
  'liquid-gold': 'gold',
  'dark-metal': 'dark',
  'brushed-metal': 'brushed',
  'aurora-metal': 'aurora'
}
const LEGACY_SURFACES: Record<string, MetalSurface> = {
  border: 'rim',
  full: 'full',
  highlight: 'local'
}
const LEGACY_MOTIONS: Record<string, MetalMotion> = {
  'ring-sweep': 'sweep',
  flow: 'flow',
  static: 'static',
  wave: 'wave'
}
const LEGACY_TRIGGERS: Record<string, MetalTrigger> = {
  content: 'typing',
  focus: 'focus',
  always: 'always',
  working: 'working'
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback
}

function migrateOneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  legacy: Record<string, T>,
  fallback: T
): T {
  if (typeof value === 'string' && legacy[value]) return legacy[value]
  return oneOf(value, allowed, fallback)
}

export function getMetalMaterial(id: unknown): MetalMaterial {
  const key = typeof id === 'string' ? LEGACY_MATERIALS[id] ?? id : id
  return (
    (typeof key === 'string' ? MATERIAL_BY_ID.get(key as MetalMaterialId) : undefined) ??
    METAL_MATERIALS[0]
  )
}

/** The roughness actually used by the shader for this configuration. */
export function resolveMetalRoughness(
  config: Pick<MetalConfig, 'material' | 'roughness'>,
  material: MetalMaterial = getMetalMaterial(config.material)
): number {
  return config.roughness === null || config.roughness === undefined
    ? material.roughness
    : clamp(config.roughness, 0, 1, material.roughness)
}

/**
 * Validate an untrusted metal configuration. Missing keys fall back to
 * `fallback`, so a partial nested patch can be merged by the caller. Legacy
 * saved keys and values are migrated here.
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
  const has = (key: string) => Object.prototype.hasOwnProperty.call(raw, key) && raw[key] !== undefined

  if (typeof raw.enabled === 'boolean') out.enabled = raw.enabled

  // Light switches: the new names win, the old names are migrated. The old
  // `reflection`/`deform` booleans must not be mistaken for the new numeric
  // `reflection` parameter or the new `bend` switch.
  const legacyReflection = typeof raw.reflection === 'boolean' ? raw.reflection : undefined
  if (typeof raw.halo === 'boolean') out.halo = raw.halo
  else if (typeof raw.glow === 'boolean') out.halo = raw.glow
  if (typeof raw.environment === 'boolean') out.environment = raw.environment
  else if (legacyReflection !== undefined) out.environment = legacyReflection
  if (typeof raw.cursorReflection === 'boolean') out.cursorReflection = raw.cursorReflection
  if (typeof raw.neighborReflection === 'boolean') out.neighborReflection = raw.neighborReflection
  if (typeof raw.bend === 'boolean') out.bend = raw.bend
  else if (typeof raw.deform === 'boolean') out.bend = raw.deform

  out.material = migrateOneOf(raw.material, MATERIAL_IDS as readonly MetalMaterialId[], LEGACY_MATERIALS, fallback.material)
  out.surface = migrateOneOf(raw.surface, METAL_SURFACES, LEGACY_SURFACES, fallback.surface)
  out.motion = migrateOneOf(raw.motion, METAL_MOTIONS, LEGACY_MOTIONS, fallback.motion)
  out.trigger = migrateOneOf(raw.trigger, METAL_TRIGGERS, LEGACY_TRIGGERS, fallback.trigger)

  const materialChanged = out.material !== fallback.material
  const preset = getMetalMaterial(out.material)

  // Legacy parameter names. Only numbers count: an old boolean `reflection`
  // switch must not become `reflection: 1`.
  const legacyParam = (key: MetalParamKey): unknown => {
    if (has(key) && typeof raw[key] === 'number') return raw[key]
    switch (key) {
      case 'reflection':
        return typeof raw.reflectionStrength === 'number' ? raw.reflectionStrength : undefined
      case 'highlight':
        return typeof raw.highlightBrightness === 'number' ? raw.highlightBrightness : undefined
      case 'edgeWidth':
        return typeof raw.edgeThickness === 'number' ? raw.edgeThickness : undefined
      case 'haloRange':
        return typeof raw.glowRange === 'number' ? raw.glowRange : undefined
      case 'speed':
        return typeof raw.flowSpeed === 'number' ? raw.flowSpeed : undefined
      case 'bendStrength':
        return typeof raw.deformStrength === 'number' ? raw.deformStrength : undefined
      default:
        return undefined
    }
  }

  for (const key of Object.keys(METAL_PARAM_RANGES) as MetalParamKey[]) {
    const range = METAL_PARAM_RANGES[key]
    if (key === 'roughness') {
      // `null` follows the material. A material switch follows the new preset
      // unless the same patch explicitly overrides roughness.
      if (has('roughness')) {
        out.roughness =
          raw.roughness === null || raw.roughness === undefined
            ? null
            : clamp(raw.roughness, range.min, range.max, preset.roughness)
      } else if (materialChanged) {
        out.roughness = null
      } else {
        out.roughness = fallback.roughness
      }
      continue
    }
    const explicit = legacyParam(key)
    const recommended =
      materialChanged && explicit === undefined
        ? key === 'dispersion'
          ? preset.dispersion
          : fallback[key]
        : fallback[key]
    out[key] = clamp(explicit, range.min, range.max, recommended)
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
  const visibility: Record<MetalParamKey, boolean> = {
    // Reflection strength still shapes the core even when the environment
    // switch is off, so it stays available.
    reflection: true,
    highlight: true,
    roughness: true,
    // Full metal has no separate ring width; its bevel follows the surface.
    edgeWidth: config.surface !== 'full',
    haloRange: config.halo,
    dispersion: material.dispersion > 0.04 || config.dispersion > 0.04,
    speed: config.motion !== 'static',
    bendStrength: config.bend,
    cursorRange: config.cursorReflection || config.bend
  }
  return (Object.keys(visibility) as MetalParamKey[]).filter((key) => visibility[key])
}

/** A resolved configuration plus the material descriptor the shader needs. */
export type ResolvedMetal = {
  config: MetalConfig
  material: MetalMaterial
  roughness: number
}

export function resolveMetalConfig(value: unknown): ResolvedMetal {
  const config = sanitizeMetalConfig(value, METAL_DEFAULTS)
  const material = getMetalMaterial(config.material)
  return { config, material, roughness: resolveMetalRoughness(config, material) }
}

/**
 * A compact, deterministic description used by the panel status line and by
 * diagnostics. Never includes user content.
 */
export function describeMetal(config: MetalConfig): string {
  const material = getMetalMaterial(config.material)
  return `${material.id}/${config.surface}/${config.motion}`
}

export const METAL_RUNTIME_VERSION = 2
