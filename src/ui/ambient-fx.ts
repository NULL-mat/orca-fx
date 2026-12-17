/**
 * Ambient FX: the typed half of the 18-effect composer module.
 *
 * The drawing lives in `panels/dashboard/ambient-fx.js`, a dependency-free
 * classic script shared by the panel preview and the CDP injector. This module
 * owns only the configuration contract, so the worker validates and persists
 * the effect through the same pipeline as every other UI option.
 *
 * Two layers of settings exist on purpose:
 *   - shared controls (`ambientDensity`, `ambientSize`, ...) describe the
 *     currently selected effect and are what the sidebar edits;
 *   - `ambientProfiles[effect]` keeps the last tuning of every effect, so
 *     switching from sakura to mercury and back restores the sakura values.
 * Legacy `frostSnow*` keys are migrated on read and left untouched, so no
 * setting is lost when an older config is opened.
 */

export type AmbientEffect =
  | 'snow'
  | 'sakura'
  | 'fireflies'
  | 'rain'
  | 'autumn'
  | 'butterfly'
  | 'stardust'
  | 'embers'
  | 'aurora'
  | 'plasma'
  | 'meteor'
  | 'pixel'
  | 'digital'
  | 'magnetic'
  | 'shards'
  | 'mist'
  | 'bubbles'
  | 'mercury'

export type AmbientPlacement = 'top' | 'bottom' | 'left' | 'right' | 'around'
export type AmbientTrigger = 'content' | 'focus' | 'always' | 'working'
export type AmbientColorMode = 'preset' | 'custom'

/** Per-effect saved tuning. Values use the same 0–100 UI scale. */
export type AmbientProfile = {
  density: number
  size: number
  speed: number
  opacity: number
  glow: number
  wind: number
  extent: number
  /** Effect-specific sliders (frost depth, splash strength, band count...). */
  params: Record<string, number>
}

export type AmbientProfiles = Partial<Record<AmbientEffect, AmbientProfile>>

export type AmbientFxUiConfig = {
  /** Master switch for the whole ambient layer. */
  ambientFx: boolean
  /** One of the 18 presets. */
  ambientEffect: AmbientEffect
  ambientPlacement: AmbientPlacement
  /** 0–100; particle count relative to the preset. */
  ambientDensity: number
  /** 0–100; particle size multiplier. */
  ambientSize: number
  /** 0–100; motion speed multiplier. */
  ambientSpeed: number
  /** 0–100; overall opacity. */
  ambientOpacity: number
  /** 0–100; halo/glow strength. */
  ambientGlow: number
  /** -100–100; signed wind. */
  ambientWind: number
  /** `preset` uses the effect palette; `custom` reads `ambientColor`. */
  ambientColorMode: AmbientColorMode
  /** #rrggbb, only used by `ambientColorMode: 'custom'`. */
  ambientColor: string
  /** 24–240 px; how far the effect reaches outside the composer. */
  ambientExtent: number
  /** Particles push away from the pointer. */
  ambientInteraction: boolean
  /** Magnetic field uses the real text caret as an attractor. */
  ambientCaretGravity: boolean
  /** Disable the animation loop; a static frame remains. */
  ambientAnimated: boolean
  ambientTrigger: AmbientTrigger
  /** Saved tuning for each effect; switching effects never discards it. */
  ambientProfiles: AmbientProfiles
}

export const AMBIENT_EFFECTS: readonly AmbientEffect[] = [
  'snow',
  'sakura',
  'fireflies',
  'rain',
  'autumn',
  'butterfly',
  'stardust',
  'embers',
  'aurora',
  'plasma',
  'meteor',
  'pixel',
  'digital',
  'magnetic',
  'shards',
  'mist',
  'bubbles',
  'mercury'
]

export const AMBIENT_PLACEMENTS: readonly AmbientPlacement[] = [
  'top',
  'bottom',
  'left',
  'right',
  'around'
]

export const AMBIENT_TRIGGERS: readonly AmbientTrigger[] = [
  'content',
  'focus',
  'always',
  'working'
]

export const AMBIENT_COLOR_MODES: readonly AmbientColorMode[] = ['preset', 'custom']

/** Shared profile sliders; each effect persists all of them. */
export const AMBIENT_PROFILE_FIELDS = [
  'density',
  'size',
  'speed',
  'opacity',
  'glow',
  'wind',
  'extent'
] as const

/**
 * Effect-specific parameter keys. Kept in sync with
 * `PARAM_DEFS` in `panels/dashboard/ambient-fx.js`; the engine still clamps
 * values, this list only stops unknown keys from being persisted.
 */
export const AMBIENT_PARAM_KEYS: Record<AmbientEffect, readonly string[]> = {
  snow: ['thickness', 'deposit'],
  sakura: ['rest', 'flip'],
  fireflies: ['breath', 'scatter'],
  rain: ['splash', 'slide'],
  autumn: ['tumble', 'rest'],
  butterfly: ['flap', 'iridescence'],
  stardust: ['sparkle', 'drift'],
  embers: ['cooling', 'trail'],
  aurora: ['bands', 'wave', 'spread'],
  plasma: ['branch', 'rate'],
  meteor: ['trail', 'angle'],
  pixel: ['gap', 'spread'],
  digital: ['chain', 'flicker'],
  magnetic: ['gravity', 'curves'],
  shards: ['facets', 'dispersion'],
  mist: ['curl', 'spread'],
  bubbles: ['burst', 'iridescence'],
  mercury: ['tension', 'merge']
}

export const AMBIENT_DEFAULTS: AmbientFxUiConfig = {
  ambientFx: false,
  ambientEffect: 'snow',
  ambientPlacement: 'top',
  ambientDensity: 50,
  ambientSize: 50,
  ambientSpeed: 50,
  ambientOpacity: 85,
  ambientGlow: 45,
  ambientWind: 0,
  ambientColorMode: 'preset',
  ambientColor: '#c8e7ff',
  ambientExtent: 108,
  ambientInteraction: true,
  ambientCaretGravity: true,
  ambientAnimated: true,
  ambientTrigger: 'always',
  ambientProfiles: {}
}

const HEX = /^#[0-9a-f]{6}$/i

function hex(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : fallback
}

function bounded(value: unknown, fallback: number, min = 0, max = 100): number {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback
}

function effectOf(value: unknown, fallback: AmbientEffect): AmbientEffect {
  return oneOf(value, AMBIENT_EFFECTS, fallback)
}

function sanitizeParams(
  effect: AmbientEffect,
  value: unknown,
  fallback?: Record<string, number>
): Record<string, number> {
  const out: Record<string, number> = {}
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : null
  for (const key of AMBIENT_PARAM_KEYS[effect]) {
    const previous = fallback && Number.isFinite(Number(fallback[key])) ? Number(fallback[key]) : 50
    out[key] = bounded(raw?.[key], previous)
  }
  return out
}

/** Fill a partial profile with defaults so the engine always sees all keys. */
export function normalizeAmbientProfile(
  effect: AmbientEffect,
  value: unknown,
  fallback?: Partial<AmbientProfile>
): AmbientProfile {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  return {
    density: bounded(raw.density, fallback?.density ?? 50),
    size: bounded(raw.size, fallback?.size ?? 50),
    speed: bounded(raw.speed, fallback?.speed ?? 50),
    opacity: bounded(raw.opacity, fallback?.opacity ?? 85),
    glow: bounded(raw.glow, fallback?.glow ?? 45),
    wind: bounded(raw.wind, fallback?.wind ?? 0, -100, 100),
    extent: bounded(raw.extent, fallback?.extent ?? 108, 24, 240),
    params: sanitizeParams(effect, raw.params, fallback?.params)
  }
}

export function sanitizeAmbientProfiles(
  value: unknown,
  fallback: AmbientProfiles = {}
): AmbientProfiles {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const out: AmbientProfiles = {}
  for (const effect of AMBIENT_EFFECTS) {
    const candidate = raw[effect]
    const previous = fallback[effect]
    if (candidate === undefined) {
      if (previous) out[effect] = normalizeAmbientProfile(effect, previous, previous)
      continue
    }
    if (!candidate || typeof candidate !== 'object') continue
    out[effect] = normalizeAmbientProfile(effect, candidate, previous)
  }
  return out
}

/**
 * Validate only the keys a patch actually named, like the other effects, so
 * one slider save cannot reset the rest. Profiles are validated per effect.
 */
export function sanitizeAmbientPatch(
  input: Partial<Record<keyof AmbientFxUiConfig, unknown>> | null | undefined,
  fallbackProfiles: AmbientProfiles = {}
): Partial<AmbientFxUiConfig> {
  const out: Partial<AmbientFxUiConfig> = {}
  if (!input || typeof input !== 'object') return out
  if (typeof input.ambientFx === 'boolean') out.ambientFx = input.ambientFx
  if (input.ambientEffect !== undefined) {
    out.ambientEffect = effectOf(input.ambientEffect, AMBIENT_DEFAULTS.ambientEffect)
  }
  if (input.ambientPlacement !== undefined) {
    out.ambientPlacement = oneOf(
      input.ambientPlacement,
      AMBIENT_PLACEMENTS,
      AMBIENT_DEFAULTS.ambientPlacement
    )
  }
  if (input.ambientDensity !== undefined) {
    out.ambientDensity = bounded(input.ambientDensity, AMBIENT_DEFAULTS.ambientDensity)
  }
  if (input.ambientSize !== undefined) {
    out.ambientSize = bounded(input.ambientSize, AMBIENT_DEFAULTS.ambientSize)
  }
  if (input.ambientSpeed !== undefined) {
    out.ambientSpeed = bounded(input.ambientSpeed, AMBIENT_DEFAULTS.ambientSpeed)
  }
  if (input.ambientOpacity !== undefined) {
    out.ambientOpacity = bounded(input.ambientOpacity, AMBIENT_DEFAULTS.ambientOpacity)
  }
  if (input.ambientGlow !== undefined) {
    out.ambientGlow = bounded(input.ambientGlow, AMBIENT_DEFAULTS.ambientGlow)
  }
  if (input.ambientWind !== undefined) {
    out.ambientWind = bounded(input.ambientWind, AMBIENT_DEFAULTS.ambientWind, -100, 100)
  }
  if (input.ambientColorMode !== undefined) {
    out.ambientColorMode = oneOf(
      input.ambientColorMode,
      AMBIENT_COLOR_MODES,
      AMBIENT_DEFAULTS.ambientColorMode
    )
  }
  if (input.ambientColor !== undefined) {
    out.ambientColor = hex(input.ambientColor, AMBIENT_DEFAULTS.ambientColor)
  }
  if (input.ambientExtent !== undefined) {
    out.ambientExtent = bounded(input.ambientExtent, AMBIENT_DEFAULTS.ambientExtent, 24, 240)
  }
  if (typeof input.ambientInteraction === 'boolean') {
    out.ambientInteraction = input.ambientInteraction
  }
  if (typeof input.ambientCaretGravity === 'boolean') {
    out.ambientCaretGravity = input.ambientCaretGravity
  }
  if (typeof input.ambientAnimated === 'boolean') {
    out.ambientAnimated = input.ambientAnimated
  }
  if (input.ambientTrigger !== undefined) {
    out.ambientTrigger = oneOf(
      input.ambientTrigger,
      AMBIENT_TRIGGERS,
      AMBIENT_DEFAULTS.ambientTrigger
    )
  }
  if (input.ambientProfiles !== undefined) {
    out.ambientProfiles = sanitizeAmbientProfiles(input.ambientProfiles, fallbackProfiles)
  }
  return out
}

/**
 * Read-only migration: an old config with `frostSnow: true` opens as the snow
 * ambient effect with its count/size/speed/opacity/thickness mapped across.
 * The original `frostSnow*` values stay in the file, so nothing is destroyed.
 */
export function migrateAmbientFromFrostSnow(
  raw: Record<string, unknown> | null | undefined,
  config: AmbientFxUiConfig
): AmbientFxUiConfig {
  if (!raw || raw.ambientFx !== undefined) return config
  if (raw.frostSnow !== true) return config
  const placement =
    raw.frostSnowPlacement === 'bottom'
      ? 'bottom'
      : raw.frostSnowPlacement === 'all' || raw.frostSnowPlacement === 'corners'
        ? 'around'
        : 'top'
  const count = bounded(raw.frostSnowCount, 24, 0, 60)
  const thickness = bounded(raw.frostSnowThickness, 40)
  const profile: AmbientProfile = normalizeAmbientProfile('snow', {
    density: (count / 60) * 100,
    size: bounded(raw.frostSnowSize, 50),
    speed: bounded(raw.frostSnowSpeed, 50),
    opacity: bounded(raw.frostSnowParticleOpacity, 85),
    glow: 45,
    wind: 0,
    extent: 60 + thickness,
    params: {
      thickness,
      deposit: bounded(raw.frostSnowDepositSpeed, 45)
    }
  })
  return {
    ...config,
    ambientFx: true,
    ambientEffect: 'snow',
    ambientPlacement: placement,
    ambientDensity: Math.round(profile.density),
    ambientSize: Math.round(profile.size),
    ambientSpeed: Math.round(profile.speed),
    ambientOpacity: Math.round(profile.opacity),
    ambientExtent: Math.round(profile.extent),
    ambientColorMode: raw.frostSnowTheme === 'custom' ? 'custom' : 'preset',
    ambientColor: /^#[0-9a-f]{6}$/i.test(String(raw.frostSnowColor ?? ''))
      ? String(raw.frostSnowColor).toLowerCase()
      : AMBIENT_DEFAULTS.ambientColor,
    ambientTrigger: oneOf(
      raw.frostSnowTrigger,
      AMBIENT_TRIGGERS,
      AMBIENT_DEFAULTS.ambientTrigger
    ),
    ambientProfiles: {
      ...config.ambientProfiles,
      snow: profile
    }
  }
}
