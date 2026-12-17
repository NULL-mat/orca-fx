/**
 * Frost & Snow composer effect: the typed half of the feature.
 *
 * The drawing lives in `panels/dashboard/frost-snow.js`, a dependency-free
 * classic script shared with the CDP injector. This module owns only the
 * configuration contract, so the worker sanitises and persists the effect
 * through the same pipeline as every other UI option.
 */

/** How the micro-snow particles travel above the composer. */
export type FrostSnowMotion = 'fall' | 'rise' | 'float' | 'twinkle'
/** The character of the deposit along the composer edge. */
export type FrostSnowForm = 'thin' | 'snow' | 'crystal'
/** Which composer edges carry frost. */
export type FrostSnowPlacement = 'top' | 'bottom' | 'all' | 'corners'
/** Colour ramp; `custom` reads `frostSnowColor`. */
export type FrostSnowTheme = 'ice' | 'silver' | 'lilac' | 'custom'
/** What makes the effect appear, matching the composer beam triggers. */
export type FrostSnowTrigger = 'content' | 'focus' | 'always' | 'working'

export type FrostSnowUiConfig = {
  /** Master switch for the effect. */
  frostSnow: boolean
  /** 飘落 / 上浮 / 悬浮 / 闪烁. */
  frostSnowMotion: FrostSnowMotion
  /** 薄霜 / 积雪 / 冰晶. */
  frostSnowForm: FrostSnowForm
  /** 顶部 / 底部 / 四周 / 边角. */
  frostSnowPlacement: FrostSnowPlacement
  /** 冰蓝 / 银白 / 淡紫 / 自定义. */
  frostSnowTheme: FrostSnowTheme
  /** #rrggbb, only used by `frostSnowTheme: 'custom'`. */
  frostSnowColor: string
  /** 0–60; number of micro-snow particles above the composer. */
  frostSnowCount: number
  /** 0–100; particle radius. */
  frostSnowSize: number
  /** 0–100; particle travel speed. */
  frostSnowSpeed: number
  /** 0–100; particle opacity. */
  frostSnowParticleOpacity: number
  /** 0–100; how far the frost reaches inward from the edge. */
  frostSnowThickness: number
  /** 0–100; edge relief and irregular bumpiness. */
  frostSnowRelief: number
  /** 0–100; how quickly the frost deposits from the edge inward. */
  frostSnowDepositSpeed: number
  /** 输入内容时 / 聚焦输入框时 / 一直显示 / Agent 工作时. */
  frostSnowTrigger: FrostSnowTrigger
}

export const FROST_SNOW_MOTIONS: readonly FrostSnowMotion[] = [
  'fall',
  'rise',
  'float',
  'twinkle'
]

export const FROST_SNOW_FORMS: readonly FrostSnowForm[] = ['thin', 'snow', 'crystal']

export const FROST_SNOW_PLACEMENTS: readonly FrostSnowPlacement[] = [
  'top',
  'bottom',
  'all',
  'corners'
]

export const FROST_SNOW_THEMES: readonly FrostSnowTheme[] = [
  'ice',
  'silver',
  'lilac',
  'custom'
]

export const FROST_SNOW_TRIGGERS: readonly FrostSnowTrigger[] = [
  'content',
  'focus',
  'always',
  'working'
]

export const FROST_SNOW_DEFAULTS: FrostSnowUiConfig = {
  frostSnow: false,
  frostSnowMotion: 'fall',
  frostSnowForm: 'thin',
  frostSnowPlacement: 'top',
  frostSnowTheme: 'ice',
  frostSnowColor: '#bfe4f2',
  frostSnowCount: 24,
  frostSnowSize: 42,
  frostSnowSpeed: 34,
  frostSnowParticleOpacity: 68,
  frostSnowThickness: 40,
  frostSnowRelief: 55,
  frostSnowDepositSpeed: 45,
  frostSnowTrigger: 'content'
}

const FROST_HEX = /^#[0-9a-f]{6}$/i

function hex(value: unknown, fallback: string): string {
  return typeof value === 'string' && FROST_HEX.test(value)
    ? value.toLowerCase()
    : fallback
}

function bounded(value: unknown, fallback: number): number {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(100, Math.max(0, number)) : fallback
}

function boundedCount(value: unknown, fallback: number): number {
  const number = Number(value)
  return Number.isFinite(number)
    ? Math.min(60, Math.max(0, Math.round(number)))
    : fallback
}

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback
}

/**
 * Validate only the keys a patch actually named, so a slider save cannot
 * reset the other controls. `config.ts` merges the result like any other
 * patch and the runtime normalises again, so both sides share one contract.
 */
export function sanitizeFrostSnowPatch(
  input: Partial<Record<keyof FrostSnowUiConfig, unknown>> | null | undefined
): Partial<FrostSnowUiConfig> {
  const out: Partial<FrostSnowUiConfig> = {}
  if (!input || typeof input !== 'object') return out
  if (typeof input.frostSnow === 'boolean') out.frostSnow = input.frostSnow
  if (input.frostSnowMotion !== undefined) {
    out.frostSnowMotion = oneOf(
      input.frostSnowMotion,
      FROST_SNOW_MOTIONS,
      FROST_SNOW_DEFAULTS.frostSnowMotion
    )
  }
  if (input.frostSnowForm !== undefined) {
    out.frostSnowForm = oneOf(
      input.frostSnowForm,
      FROST_SNOW_FORMS,
      FROST_SNOW_DEFAULTS.frostSnowForm
    )
  }
  if (input.frostSnowPlacement !== undefined) {
    out.frostSnowPlacement = oneOf(
      input.frostSnowPlacement,
      FROST_SNOW_PLACEMENTS,
      FROST_SNOW_DEFAULTS.frostSnowPlacement
    )
  }
  if (input.frostSnowTheme !== undefined) {
    out.frostSnowTheme = oneOf(
      input.frostSnowTheme,
      FROST_SNOW_THEMES,
      FROST_SNOW_DEFAULTS.frostSnowTheme
    )
  }
  if (input.frostSnowColor !== undefined) {
    out.frostSnowColor = hex(
      input.frostSnowColor,
      FROST_SNOW_DEFAULTS.frostSnowColor
    )
  }
  if (input.frostSnowCount !== undefined) {
    out.frostSnowCount = boundedCount(
      input.frostSnowCount,
      FROST_SNOW_DEFAULTS.frostSnowCount
    )
  }
  if (input.frostSnowSize !== undefined) {
    out.frostSnowSize = bounded(
      input.frostSnowSize,
      FROST_SNOW_DEFAULTS.frostSnowSize
    )
  }
  if (input.frostSnowSpeed !== undefined) {
    out.frostSnowSpeed = bounded(
      input.frostSnowSpeed,
      FROST_SNOW_DEFAULTS.frostSnowSpeed
    )
  }
  if (input.frostSnowParticleOpacity !== undefined) {
    out.frostSnowParticleOpacity = bounded(
      input.frostSnowParticleOpacity,
      FROST_SNOW_DEFAULTS.frostSnowParticleOpacity
    )
  }
  if (input.frostSnowThickness !== undefined) {
    out.frostSnowThickness = bounded(
      input.frostSnowThickness,
      FROST_SNOW_DEFAULTS.frostSnowThickness
    )
  }
  if (input.frostSnowRelief !== undefined) {
    out.frostSnowRelief = bounded(
      input.frostSnowRelief,
      FROST_SNOW_DEFAULTS.frostSnowRelief
    )
  }
  if (input.frostSnowDepositSpeed !== undefined) {
    out.frostSnowDepositSpeed = bounded(
      input.frostSnowDepositSpeed,
      FROST_SNOW_DEFAULTS.frostSnowDepositSpeed
    )
  }
  if (input.frostSnowTrigger !== undefined) {
    out.frostSnowTrigger = oneOf(
      input.frostSnowTrigger,
      FROST_SNOW_TRIGGERS,
      FROST_SNOW_DEFAULTS.frostSnowTrigger
    )
  }
  return out
}
