/**
 * Procedural skin studio: the typed configuration contract shared by the
 * worker, the panel and the injector.
 *
 * Four skins live behind the existing `composerSkinPreset` gallery id:
 *   - `frosted-crystal`  (enhanced crystal frost)
 *   - `aurora-glass`     (flowing aurora ribbons in blue-violet glass)
 *   - `liquid-metal-skin`(graphite metal with mercury surfaces)
 *   - `pixel-neon`       (neon border and local pixel matrix)
 *
 * The drawing lives in `panels/dashboard/frosted-crystal.js`, a classic script
 * shared with the injector and the gallery preview builder. This module owns
 * only the configuration contract: defaults, bounded sanitisation, patch
 * merging and the flat UI -> engine mapping.
 *
 * Naming rules:
 *   - shared controls use the `skin*` prefix;
 *   - the crystal keeps its historic `crystal*` keys;
 *   - liquid metal uses `metalSkin*` so it cannot collide with the `metal`
 *     send-button object;
 *   - pixel neon uses `pixelNeon*` so it cannot collide with `beamPixel*`.
 */

export type SkinStudioPreset =
  | 'frosted-crystal'
  | 'aurora-glass'
  | 'liquid-metal-skin'
  | 'pixel-neon'

/** Where the material ornaments gather. */
export type SkinStudioPlacement =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'diagonal'
  | 'four-corners'
  | 'top'
  | 'bottom'
  | 'free'

/** Shared motion vocabulary; the engine degrades `static` under reduced motion. */
export type SkinStudioMotion = 'static' | 'flow' | 'breathe' | 'twinkle' | 'pointer'

/** What makes the canvas paint. Mirrors the composer beam trigger wording. */
export type SkinStudioTrigger = 'content' | 'focus' | 'always' | 'working'

/** Optional pixel decoration; `none` keeps the composer clean by default. */
export type PixelNeonDecoration = 'none' | 'cat' | 'planet' | 'star'

export type SkinStudioConfig = {
  /* -- shared ------------------------------------------------------------ */
  /** Primary material colour, #rrggbb. */
  skinPrimaryColor: string
  /** Secondary accent colour, #rrggbb. */
  skinSecondaryColor: string
  /** 0–100; translucent body strength. */
  skinBackgroundOpacity: number
  /** 0–100; branch/ribbon/blob/block material strength. */
  skinMaterialStrength: number
  /** 0–100; texture/grain/band/pixel density. */
  skinTextureDensity: number
  /** 0–6 px; painted material border. */
  skinBorderWidth: number
  /** 0 follows the native composer radius; 1–40 overrides the preview clip. */
  skinCornerRadius: number
  /** 0–100; how far corner ornaments reach inward. */
  skinDecorationCoverage: number
  /** 0–100; halo/glow/brightness of the material. */
  skinGlow: number
  skinPlacement: SkinStudioPlacement
  skinMotion: SkinStudioMotion
  skinTrigger: SkinStudioTrigger
  /** Starred library ids, ordered as the person starred them. */
  skinFavorites: string[]
  /** Per-preset snapshots saved from the studio; bounded to 8 entries. */
  skinCustomProfiles: Record<string, Partial<SkinStudioConfig>>

  /* -- crystal ----------------------------------------------------------- */
  crystalColor: string
  crystalDensity: number
  crystalOpacity: number
  crystalReach: number
  crystalGrain: number
  crystalComplexity: number
  crystalPlacement: 'diagonal' | 'bottom-left' | 'top-right' | 'all'
  crystalMode: 'static' | 'grow' | 'shimmer'
  /** 0–100; crystal branch/grain/ornament scale. */
  crystalSize: number
  /** 0–100; clear-ice edge and refraction strength. */
  crystalRefraction: number

  /* -- aurora ------------------------------------------------------------ */
  /** 1–10 silk ribbons. */
  auroraBandCount: number
  /** 0–100; drift speed. */
  auroraFlowSpeed: number
  /** 0–100; cyan/blue/violet/pink blend softness. */
  auroraColorBlend: number
  /** 0–100; sine deformation of the ribbons. */
  auroraWaveAmplitude: number

  /* -- liquid metal skin ------------------------------------------------- */
  /** 0–100; 0 is mirror-polished, 100 is matte graphite. */
  metalSkinRoughness: number
  /** 0–100; specular/mirror highlight strength. */
  metalSkinReflection: number
  /** 0–100; red/cyan chromatic dispersion on the bevel. */
  metalSkinDispersion: number
  /** 0–100; mercury surface deformation. */
  metalSkinDeform: number

  /* -- pixel neon -------------------------------------------------------- */
  /** 4–16 px; crisp square cell size. */
  pixelNeonSize: number
  /** 0–100; lit pixel density. */
  pixelNeonDensity: number
  /** 0–10 Hz; lighting/extinguishing cadence. */
  pixelNeonFlicker: number
  pixelNeonDecoration: PixelNeonDecoration
}

export const SKIN_STUDIO_PRESETS: readonly SkinStudioPreset[] = [
  'frosted-crystal',
  'aurora-glass',
  'liquid-metal-skin',
  'pixel-neon'
]

export const SKIN_STUDIO_PLACEMENTS: readonly SkinStudioPlacement[] = [
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
  'diagonal',
  'four-corners',
  'top',
  'bottom',
  'free'
]

export const SKIN_STUDIO_MOTIONS: readonly SkinStudioMotion[] = [
  'static',
  'flow',
  'breathe',
  'twinkle',
  'pointer'
]

export const SKIN_STUDIO_TRIGGERS: readonly SkinStudioTrigger[] = [
  'content',
  'focus',
  'always',
  'working'
]

export const PIXEL_NEON_DECORATIONS: readonly PixelNeonDecoration[] = [
  'none',
  'cat',
  'planet',
  'star'
]

export const SKIN_STUDIO_DEFAULTS: SkinStudioConfig = {
  skinPrimaryColor: '#bfe4f2',
  skinSecondaryColor: '#8b7cf6',
  skinBackgroundOpacity: 62,
  skinMaterialStrength: 60,
  skinTextureDensity: 55,
  skinBorderWidth: 1.5,
  skinCornerRadius: 0,
  skinDecorationCoverage: 55,
  skinGlow: 45,
  skinPlacement: 'diagonal',
  skinMotion: 'flow',
  skinTrigger: 'always',
  skinFavorites: [],
  skinCustomProfiles: {},

  crystalColor: '#bfe4f2',
  crystalDensity: 55,
  crystalOpacity: 62,
  crystalReach: 52,
  crystalGrain: 45,
  crystalComplexity: 58,
  crystalPlacement: 'diagonal',
  crystalMode: 'static',
  crystalSize: 50,
  crystalRefraction: 55,

  auroraBandCount: 5,
  auroraFlowSpeed: 35,
  auroraColorBlend: 70,
  auroraWaveAmplitude: 45,

  metalSkinRoughness: 30,
  metalSkinReflection: 78,
  metalSkinDispersion: 24,
  metalSkinDeform: 40,

  pixelNeonSize: 8,
  pixelNeonDensity: 55,
  pixelNeonFlicker: 2,
  pixelNeonDecoration: 'none'
}

export const SKIN_STUDIO_KEYS = Object.keys(SKIN_STUDIO_DEFAULTS) as (keyof SkinStudioConfig)[]

/** Every key the studio owns, in UI order. Used by the panel's import/export. */
export const SKIN_STUDIO_EXPORT_KEYS: readonly string[] = [
  'skinPrimaryColor',
  'skinSecondaryColor',
  'skinBackgroundOpacity',
  'skinMaterialStrength',
  'skinTextureDensity',
  'skinBorderWidth',
  'skinCornerRadius',
  'skinDecorationCoverage',
  'skinGlow',
  'skinPlacement',
  'skinMotion',
  'skinTrigger',
  'skinFavorites',
  'skinCustomProfiles',
  'crystalColor',
  'crystalDensity',
  'crystalOpacity',
  'crystalReach',
  'crystalGrain',
  'crystalComplexity',
  'crystalPlacement',
  'crystalMode',
  'crystalSize',
  'crystalRefraction',
  'auroraBandCount',
  'auroraFlowSpeed',
  'auroraColorBlend',
  'auroraWaveAmplitude',
  'metalSkinRoughness',
  'metalSkinReflection',
  'metalSkinDispersion',
  'metalSkinDeform',
  'pixelNeonSize',
  'pixelNeonDensity',
  'pixelNeonFlicker',
  'pixelNeonDecoration'
]

/** Metadata for the panel gallery and the public `skins.json` entries. */
export const SKIN_STUDIO_META: Record<
  SkinStudioPreset,
  { name: string; nameEn: string; description: string; descriptionEn: string; tone: 'light' | 'dark' }
> = {
  'frosted-crystal': {
    name: '冰晶霜华',
    nameEn: 'Frosted Crystal',
    description: '清透冰蓝霜面，角落晶簇与折射冷光',
    descriptionEn: 'Translucent icy frost, faceted corner shards and refractive cold light',
    tone: 'light'
  },
  'aurora-glass': {
    name: '极光玻璃',
    nameEn: 'Aurora Glass',
    description: '深蓝紫玻璃上缓慢流动的极光绸带',
    descriptionEn: 'Slow aurora ribbons drifting across deep blue-violet glass',
    tone: 'dark'
  },
  'liquid-metal-skin': {
    name: '液态金属',
    nameEn: 'Liquid Metal',
    description: '石墨金属表面与流动汞面高光',
    descriptionEn: 'Graphite metal with flowing mercury surfaces and travelling highlights',
    tone: 'dark'
  },
  'pixel-neon': {
    name: '像素霓虹',
    nameEn: 'Pixel Neon',
    description: '深紫黑底上的霓虹边框与局部像素点阵',
    descriptionEn: 'Neon border and local pixel matrix over deep purple-black',
    tone: 'dark'
  }
}

export function isSkinStudioPreset(value: unknown): value is SkinStudioPreset {
  return typeof value === 'string' && (SKIN_STUDIO_PRESETS as readonly string[]).includes(value)
}

const HEX = /^#[0-9a-f]{6}$/i
const SKIN_ID = /^[a-z0-9][a-z0-9-]{0,47}$/
const MAX_PROFILES = 8
const MAX_FAVORITES = 16

function hex(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : fallback
}

function bounded(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback
}

function favorites(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const item of value) {
    if (typeof item !== 'string' || !SKIN_ID.test(item) || out.includes(item)) continue
    out.push(item)
    if (out.length >= MAX_FAVORITES) break
  }
  return out
}

/**
 * Saved profiles are snapshots of studio keys. Only known keys survive, values
 * are sanitised through the same patch pipeline, and the map is capped so an
 * imported file cannot bloat `ui-config.json`.
 */
function profiles(value: unknown): Record<string, Partial<SkinStudioConfig>> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const out: Record<string, Partial<SkinStudioConfig>> = {}
  for (const [id, profile] of Object.entries(value as Record<string, unknown>)) {
    if (!SKIN_ID.test(id) || !profile || typeof profile !== 'object' || Array.isArray(profile)) {
      continue
    }
    const clean = sanitizeSkinStudioPatch(profile as Partial<Record<keyof SkinStudioConfig, unknown>>)
    // Snapshots describe material tuning, not the gallery selection itself.
    delete clean.skinFavorites
    delete clean.skinCustomProfiles
    if (Object.keys(clean).length) out[id] = clean
    if (Object.keys(out).length >= MAX_PROFILES) break
  }
  return out
}

/**
 * Validate only the keys a patch actually named, so a slider save cannot reset
 * the other controls. `config.ts` merges the result like any other patch.
 */
export function sanitizeSkinStudioPatch(
  input: Partial<Record<keyof SkinStudioConfig, unknown>> | null | undefined
): Partial<SkinStudioConfig> {
  const out: Partial<SkinStudioConfig> = {}
  if (!input || typeof input !== 'object') return out
  const d = SKIN_STUDIO_DEFAULTS

  if (input.skinPrimaryColor !== undefined) {
    out.skinPrimaryColor = hex(input.skinPrimaryColor, d.skinPrimaryColor)
  }
  if (input.skinSecondaryColor !== undefined) {
    out.skinSecondaryColor = hex(input.skinSecondaryColor, d.skinSecondaryColor)
  }
  if (input.skinBackgroundOpacity !== undefined) {
    out.skinBackgroundOpacity = bounded(input.skinBackgroundOpacity, 0, 100, d.skinBackgroundOpacity)
  }
  if (input.skinMaterialStrength !== undefined) {
    out.skinMaterialStrength = bounded(input.skinMaterialStrength, 0, 100, d.skinMaterialStrength)
  }
  if (input.skinTextureDensity !== undefined) {
    out.skinTextureDensity = bounded(input.skinTextureDensity, 0, 100, d.skinTextureDensity)
  }
  if (input.skinBorderWidth !== undefined) {
    out.skinBorderWidth = bounded(input.skinBorderWidth, 0, 6, d.skinBorderWidth)
  }
  if (input.skinCornerRadius !== undefined) {
    out.skinCornerRadius = bounded(input.skinCornerRadius, 0, 40, d.skinCornerRadius)
  }
  if (input.skinDecorationCoverage !== undefined) {
    out.skinDecorationCoverage = bounded(
      input.skinDecorationCoverage,
      0,
      100,
      d.skinDecorationCoverage
    )
  }
  if (input.skinGlow !== undefined) {
    out.skinGlow = bounded(input.skinGlow, 0, 100, d.skinGlow)
  }
  if (input.skinPlacement !== undefined) {
    out.skinPlacement = oneOf(input.skinPlacement, SKIN_STUDIO_PLACEMENTS, d.skinPlacement)
  }
  if (input.skinMotion !== undefined) {
    out.skinMotion = oneOf(input.skinMotion, SKIN_STUDIO_MOTIONS, d.skinMotion)
  }
  if (input.skinTrigger !== undefined) {
    out.skinTrigger = oneOf(input.skinTrigger, SKIN_STUDIO_TRIGGERS, d.skinTrigger)
  }
  if (input.skinFavorites !== undefined) {
    out.skinFavorites = favorites(input.skinFavorites)
  }
  if (input.skinCustomProfiles !== undefined) {
    out.skinCustomProfiles = profiles(input.skinCustomProfiles)
  }

  // Crystal keeps the historic flat keys and their historic bounds.
  if (input.crystalColor !== undefined) {
    out.crystalColor = hex(input.crystalColor, d.crystalColor)
  }
  if (input.crystalDensity !== undefined) {
    out.crystalDensity = bounded(input.crystalDensity, 0, 100, d.crystalDensity)
  }
  if (input.crystalOpacity !== undefined) {
    out.crystalOpacity = bounded(input.crystalOpacity, 0, 100, d.crystalOpacity)
  }
  if (input.crystalReach !== undefined) {
    out.crystalReach = bounded(input.crystalReach, 0, 100, d.crystalReach)
  }
  if (input.crystalGrain !== undefined) {
    out.crystalGrain = bounded(input.crystalGrain, 0, 100, d.crystalGrain)
  }
  if (input.crystalComplexity !== undefined) {
    out.crystalComplexity = bounded(input.crystalComplexity, 0, 100, d.crystalComplexity)
  }
  if (input.crystalPlacement !== undefined) {
    out.crystalPlacement = oneOf(
      input.crystalPlacement,
      ['diagonal', 'bottom-left', 'top-right', 'all'] as const,
      d.crystalPlacement
    )
  }
  if (input.crystalMode !== undefined) {
    out.crystalMode = oneOf(
      input.crystalMode,
      ['static', 'grow', 'shimmer'] as const,
      d.crystalMode
    )
  }
  if (input.crystalSize !== undefined) {
    out.crystalSize = bounded(input.crystalSize, 0, 100, d.crystalSize)
  }
  if (input.crystalRefraction !== undefined) {
    out.crystalRefraction = bounded(
      input.crystalRefraction,
      0,
      100,
      d.crystalRefraction
    )
  }

  if (input.auroraBandCount !== undefined) {
    out.auroraBandCount = Math.round(bounded(input.auroraBandCount, 1, 10, d.auroraBandCount))
  }
  if (input.auroraFlowSpeed !== undefined) {
    out.auroraFlowSpeed = bounded(input.auroraFlowSpeed, 0, 100, d.auroraFlowSpeed)
  }
  if (input.auroraColorBlend !== undefined) {
    out.auroraColorBlend = bounded(input.auroraColorBlend, 0, 100, d.auroraColorBlend)
  }
  if (input.auroraWaveAmplitude !== undefined) {
    out.auroraWaveAmplitude = bounded(
      input.auroraWaveAmplitude,
      0,
      100,
      d.auroraWaveAmplitude
    )
  }

  if (input.metalSkinRoughness !== undefined) {
    out.metalSkinRoughness = bounded(input.metalSkinRoughness, 0, 100, d.metalSkinRoughness)
  }
  if (input.metalSkinReflection !== undefined) {
    out.metalSkinReflection = bounded(
      input.metalSkinReflection,
      0,
      100,
      d.metalSkinReflection
    )
  }
  if (input.metalSkinDispersion !== undefined) {
    out.metalSkinDispersion = bounded(
      input.metalSkinDispersion,
      0,
      100,
      d.metalSkinDispersion
    )
  }
  if (input.metalSkinDeform !== undefined) {
    out.metalSkinDeform = bounded(input.metalSkinDeform, 0, 100, d.metalSkinDeform)
  }

  if (input.pixelNeonSize !== undefined) {
    out.pixelNeonSize = Math.round(bounded(input.pixelNeonSize, 4, 16, d.pixelNeonSize))
  }
  if (input.pixelNeonDensity !== undefined) {
    out.pixelNeonDensity = bounded(input.pixelNeonDensity, 0, 100, d.pixelNeonDensity)
  }
  if (input.pixelNeonFlicker !== undefined) {
    out.pixelNeonFlicker = bounded(input.pixelNeonFlicker, 0, 10, d.pixelNeonFlicker)
  }
  if (input.pixelNeonDecoration !== undefined) {
    out.pixelNeonDecoration = oneOf(
      input.pixelNeonDecoration,
      PIXEL_NEON_DECORATIONS,
      d.pixelNeonDecoration
    )
  }

  return out
}

/**
 * Legacy reconciliation:
 *   - configs written before the studio only stored `crystalColor`; use it as
 *     the shared primary colour so the crystal does not change appearance;
 *   - the historic four-value `crystalPlacement` maps onto the shared
 *     placement vocabulary, but the crystal keeps its own key for compatibility.
 */
export function migrateSkinStudioConfig(
  raw: Record<string, unknown>,
  config: SkinStudioConfig
): SkinStudioConfig {
  let next = config
  if (raw.skinPrimaryColor === undefined && typeof raw.crystalColor === 'string') {
    next = { ...next, skinPrimaryColor: hex(raw.crystalColor, next.skinPrimaryColor) }
  }
  if (raw.skinPlacement === undefined && typeof raw.crystalPlacement === 'string') {
    const map: Record<string, SkinStudioPlacement> = {
      diagonal: 'diagonal',
      'bottom-left': 'bottom-left',
      'top-right': 'top-right',
      all: 'four-corners'
    }
    if (map[raw.crystalPlacement]) {
      next = { ...next, skinPlacement: map[raw.crystalPlacement] }
    }
  }
  return next
}

/** Map a studio placement onto the four historic crystal placements. */
export function crystalPlacementFor(placement: SkinStudioPlacement): SkinStudioConfig['crystalPlacement'] {
  if (placement === 'bottom-left') return 'bottom-left'
  if (placement === 'top-right') return 'top-right'
  if (placement === 'four-corners' || placement === 'top' || placement === 'bottom' || placement === 'free') {
    return 'all'
  }
  if (placement === 'top-left' || placement === 'bottom-right') {
    // The legacy vocabulary has no single-corner entries for these; the
    // engine accepts the richer shared placement directly, so keep `all` as
    // the nearest legacy value while `skinPlacement` carries the exact corner.
    return 'all'
  }
  return 'diagonal'
}

/**
 * The flat UI config -> engine settings mapping. The runtime normalises every
 * field again, so panel, worker and injector share one validation path.
 */
export function skinStudioSettingsFromUi(
  config: Record<string, unknown> | null | undefined,
  preset?: string
): Record<string, unknown> {
  const raw = config && typeof config === 'object' ? config : {}
  const value = (key: string): unknown => raw[key]
  const selected = isSkinStudioPreset(preset)
    ? preset
    : isSkinStudioPreset(raw.composerSkinPreset)
      ? raw.composerSkinPreset
      : 'frosted-crystal'
  const crystal = selected === 'frosted-crystal'
  return {
    skin: selected,
    color: raw.skinPrimaryColor ?? raw.crystalColor ?? SKIN_STUDIO_DEFAULTS.skinPrimaryColor,
    secondary: raw.skinSecondaryColor ?? SKIN_STUDIO_DEFAULTS.skinSecondaryColor,
    backgroundOpacity: value('skinBackgroundOpacity'),
    materialStrength: value('skinMaterialStrength'),
    textureDensity: value('skinTextureDensity'),
    borderWidth: value('skinBorderWidth'),
    cornerRadius: value('skinCornerRadius'),
    decorationCoverage: value('skinDecorationCoverage'),
    glow: value('skinGlow'),
    // The crystal keeps its historic placement so old presets render the same
    // corners they always did.
    placement: crystal
      ? raw.crystalPlacement ?? raw.skinPlacement ?? 'diagonal'
      : raw.skinPlacement ?? 'diagonal',
    motion: raw.skinMotion ?? 'flow',
    trigger: raw.skinTrigger ?? 'always',
    veil: raw.composerSkinVeil ?? 35,

    crystalColor: raw.crystalColor ?? raw.skinPrimaryColor ?? SKIN_STUDIO_DEFAULTS.crystalColor,
    crystalDensity: raw.crystalDensity,
    crystalOpacity: raw.crystalOpacity,
    crystalReach: raw.crystalReach,
    crystalGrain: raw.crystalGrain,
    crystalComplexity: raw.crystalComplexity,
    crystalPlacement: raw.crystalPlacement ?? 'diagonal',
    mode: raw.crystalMode ?? 'static',
    size: raw.crystalSize ?? SKIN_STUDIO_DEFAULTS.crystalSize,
    refraction: raw.crystalRefraction ?? SKIN_STUDIO_DEFAULTS.crystalRefraction,

    auroraBandCount: raw.auroraBandCount ?? SKIN_STUDIO_DEFAULTS.auroraBandCount,
    auroraFlowSpeed: raw.auroraFlowSpeed ?? SKIN_STUDIO_DEFAULTS.auroraFlowSpeed,
    auroraColorBlend: raw.auroraColorBlend ?? SKIN_STUDIO_DEFAULTS.auroraColorBlend,
    auroraWaveAmplitude: raw.auroraWaveAmplitude ?? SKIN_STUDIO_DEFAULTS.auroraWaveAmplitude,

    metalSkinRoughness: raw.metalSkinRoughness ?? SKIN_STUDIO_DEFAULTS.metalSkinRoughness,
    metalSkinReflection: raw.metalSkinReflection ?? SKIN_STUDIO_DEFAULTS.metalSkinReflection,
    metalSkinDispersion: raw.metalSkinDispersion ?? SKIN_STUDIO_DEFAULTS.metalSkinDispersion,
    metalSkinDeform: raw.metalSkinDeform ?? SKIN_STUDIO_DEFAULTS.metalSkinDeform,

    pixelNeonSize: raw.pixelNeonSize ?? SKIN_STUDIO_DEFAULTS.pixelNeonSize,
    pixelNeonDensity: raw.pixelNeonDensity ?? SKIN_STUDIO_DEFAULTS.pixelNeonDensity,
    pixelNeonFlicker: raw.pixelNeonFlicker ?? SKIN_STUDIO_DEFAULTS.pixelNeonFlicker,
    pixelNeonDecoration: raw.pixelNeonDecoration ?? SKIN_STUDIO_DEFAULTS.pixelNeonDecoration,

    // Engine-only tuning that the historic crystal default object also uses.
    density: raw.crystalDensity ?? SKIN_STUDIO_DEFAULTS.crystalDensity,
    opacity: raw.crystalOpacity ?? SKIN_STUDIO_DEFAULTS.crystalOpacity,
    reach: raw.crystalReach ?? SKIN_STUDIO_DEFAULTS.crystalReach,
    grain: raw.crystalGrain ?? SKIN_STUDIO_DEFAULTS.crystalGrain,
    complexity: raw.crystalComplexity ?? SKIN_STUDIO_DEFAULTS.crystalComplexity
  }
}

/** Per-preset defaults for the studio's "restore this skin" action. */
export function skinPresetDefaults(preset: SkinStudioPreset): Partial<SkinStudioConfig> {
  const d = SKIN_STUDIO_DEFAULTS
  if (preset === 'frosted-crystal') {
    return {
      crystalColor: d.crystalColor,
      crystalDensity: d.crystalDensity,
      crystalOpacity: d.crystalOpacity,
      crystalReach: d.crystalReach,
      crystalGrain: d.crystalGrain,
      crystalComplexity: d.crystalComplexity,
      crystalPlacement: d.crystalPlacement,
      crystalMode: d.crystalMode,
      crystalSize: d.crystalSize,
      crystalRefraction: d.crystalRefraction,
      skinPrimaryColor: d.crystalColor
    }
  }
  if (preset === 'aurora-glass') {
    return {
      auroraBandCount: d.auroraBandCount,
      auroraFlowSpeed: d.auroraFlowSpeed,
      auroraColorBlend: d.auroraColorBlend,
      auroraWaveAmplitude: d.auroraWaveAmplitude,
      skinPrimaryColor: d.skinPrimaryColor,
      skinSecondaryColor: d.skinSecondaryColor
    }
  }
  if (preset === 'liquid-metal-skin') {
    return {
      metalSkinRoughness: d.metalSkinRoughness,
      metalSkinReflection: d.metalSkinReflection,
      metalSkinDispersion: d.metalSkinDispersion,
      metalSkinDeform: d.metalSkinDeform,
      skinPrimaryColor: d.skinPrimaryColor,
      skinSecondaryColor: d.skinSecondaryColor
    }
  }
  return {
    pixelNeonSize: d.pixelNeonSize,
    pixelNeonDensity: d.pixelNeonDensity,
    pixelNeonFlicker: d.pixelNeonFlicker,
    pixelNeonDecoration: d.pixelNeonDecoration,
    skinPrimaryColor: d.skinPrimaryColor,
    skinSecondaryColor: d.skinSecondaryColor
  }
}

/** Snapshot a preset's tunable keys for the "save custom config" action. */
export function skinCustomSnapshot(
  config: Record<string, unknown>,
  preset: SkinStudioPreset
): Partial<SkinStudioConfig> {
  const keys: (keyof SkinStudioConfig)[] =
    preset === 'frosted-crystal'
      ? [
          'crystalColor',
          'crystalDensity',
          'crystalOpacity',
          'crystalReach',
          'crystalGrain',
          'crystalComplexity',
          'crystalPlacement',
          'crystalMode',
          'crystalSize',
          'crystalRefraction'
        ]
      : preset === 'aurora-glass'
        ? ['auroraBandCount', 'auroraFlowSpeed', 'auroraColorBlend', 'auroraWaveAmplitude']
        : preset === 'liquid-metal-skin'
          ? ['metalSkinRoughness', 'metalSkinReflection', 'metalSkinDispersion', 'metalSkinDeform']
          : ['pixelNeonSize', 'pixelNeonDensity', 'pixelNeonFlicker', 'pixelNeonDecoration']
  const patch: Partial<Record<keyof SkinStudioConfig, unknown>> = {
    skinPrimaryColor: config.skinPrimaryColor,
    skinSecondaryColor: config.skinSecondaryColor,
    skinBackgroundOpacity: config.skinBackgroundOpacity,
    skinMaterialStrength: config.skinMaterialStrength,
    skinTextureDensity: config.skinTextureDensity,
    skinBorderWidth: config.skinBorderWidth,
    skinCornerRadius: config.skinCornerRadius,
    skinDecorationCoverage: config.skinDecorationCoverage,
    skinGlow: config.skinGlow,
    skinPlacement: config.skinPlacement,
    skinMotion: config.skinMotion,
    skinTrigger: config.skinTrigger
  }
  for (const key of keys) patch[key] = config[key]
  return sanitizeSkinStudioPatch(patch)
}
