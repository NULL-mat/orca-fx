/**
 * Caret Glow: spatial light effect drawn around the real chat composer caret.
 *
 * The drawing lives in `panels/dashboard/caret-glow.js`, a dependency-free
 * classic script shared with the CDP injector and the panel's live preview.
 * This module owns only the configuration contract so the worker sanitises and
 * persists the effect through the same pipeline as every other UI option.
 */

/** Visual style of the light around the caret. */
export type CaretGlowStyle =
  | 'soft-glow'
  | 'energy-trail'
  | 'stardust'
  | 'pulse'
  | 'aurora'
  | 'pixel'
  | 'liquid-light'
/** Colour palette; `custom` reads `caretGlowColor`. */
export type CaretGlowTheme =
  | 'coolWhite'
  | 'blueViolet'
  | 'iceBlue'
  | 'aurora'
  | 'sunset'
  | 'rainbow'
  | 'custom'
/** Spatial form of the halo around the caret. */
export type CaretGlowForm = 'symmetric' | 'directional' | 'bidirectional' | 'focused'
/** What makes the caret glow appear while the editor is focused. */
export type CaretGlowTrigger = 'content' | 'focus'

export type CaretGlowUiConfig = {
  /** Master switch for the effect. */
  caretGlow: boolean
  /** 柔光 / 能量拖尾 / 星尘 / 呼吸 / 极光 / 像素 / 液态光. */
  caretGlowStyle: CaretGlowStyle
  /** 冷白 / 蓝紫 / 冰蓝 / 极光 / 日落 / 彩虹 / 自定义. */
  caretGlowTheme: CaretGlowTheme
  /** #rrggbb, only used by `caretGlowTheme: 'custom'`. */
  caretGlowColor: string
  /** 对称扩散 / 单向扩散 / 双向拖尾 / 局部聚焦. */
  caretGlowForm: CaretGlowForm
  /** 输入内容时 / 聚焦输入框时. */
  caretGlowTrigger: CaretGlowTrigger
  /** 1–5 px; crisp core line width. */
  caretGlowWidth: number
  /** 0–100; core line brightness. */
  caretGlowBrightness: number
  /** 0–100; inner halo strength. */
  caretGlowInnerGlow: number
  /** 0–100; outer halo reach. */
  caretGlowOuterGlow: number
  /** 0–100; movement trail length. */
  caretGlowTrailLength: number
  /** 0–100; how quickly the movement trail dissipates. */
  caretGlowTrailDecay: number
  /** 0–100; stardust particle density. */
  caretGlowParticleDensity: number
  /** 0.2–2 Hz; breathing/pulse frequency. */
  caretGlowBreathRate: number
  /** 0–100; overall effect opacity. */
  caretGlowOpacity: number
  /** 0–100; caret smoothing amount (0 snaps, 100 glides). */
  caretGlowSmoothing: number
}

export const CARET_GLOW_STYLES: readonly CaretGlowStyle[] = [
  'soft-glow',
  'energy-trail',
  'stardust',
  'pulse',
  'aurora',
  'pixel',
  'liquid-light'
]

export const CARET_GLOW_THEMES: readonly CaretGlowTheme[] = [
  'coolWhite',
  'blueViolet',
  'iceBlue',
  'aurora',
  'sunset',
  'rainbow',
  'custom'
]

export const CARET_GLOW_FORMS: readonly CaretGlowForm[] = [
  'symmetric',
  'directional',
  'bidirectional',
  'focused'
]

export const CARET_GLOW_TRIGGERS: readonly CaretGlowTrigger[] = ['content', 'focus']

export const CARET_GLOW_DEFAULTS: CaretGlowUiConfig = {
  caretGlow: false,
  caretGlowStyle: 'soft-glow',
  caretGlowTheme: 'coolWhite',
  caretGlowColor: '#c4b5fd',
  caretGlowForm: 'symmetric',
  caretGlowTrigger: 'content',
  caretGlowWidth: 2,
  caretGlowBrightness: 88,
  caretGlowInnerGlow: 65,
  caretGlowOuterGlow: 55,
  caretGlowTrailLength: 45,
  caretGlowTrailDecay: 55,
  caretGlowParticleDensity: 45,
  caretGlowBreathRate: 0.6,
  caretGlowOpacity: 95,
  caretGlowSmoothing: 55
}

const CARET_GLOW_HEX = /^#[0-9a-f]{6}$/i

function hex(value: unknown, fallback: string): string {
  return typeof value === 'string' && CARET_GLOW_HEX.test(value)
    ? value.toLowerCase()
    : fallback
}

function bounded(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback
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
 * Validate only the keys a patch actually named, so one slider save cannot
 * reset the other controls. `config.ts` merges the result like any other patch
 * and the runtime normalises again, so both sides share one contract.
 */
export function sanitizeCaretGlowPatch(
  input: Partial<Record<keyof CaretGlowUiConfig, unknown>> | null | undefined
): Partial<CaretGlowUiConfig> {
  const out: Partial<CaretGlowUiConfig> = {}
  if (!input || typeof input !== 'object') return out
  if (typeof input.caretGlow === 'boolean') out.caretGlow = input.caretGlow
  if (input.caretGlowStyle !== undefined) {
    out.caretGlowStyle = oneOf(
      input.caretGlowStyle,
      CARET_GLOW_STYLES,
      CARET_GLOW_DEFAULTS.caretGlowStyle
    )
  }
  if (input.caretGlowTheme !== undefined) {
    out.caretGlowTheme = oneOf(
      input.caretGlowTheme,
      CARET_GLOW_THEMES,
      CARET_GLOW_DEFAULTS.caretGlowTheme
    )
  }
  if (input.caretGlowColor !== undefined) {
    out.caretGlowColor = hex(
      input.caretGlowColor,
      CARET_GLOW_DEFAULTS.caretGlowColor
    )
  }
  if (input.caretGlowForm !== undefined) {
    out.caretGlowForm = oneOf(
      input.caretGlowForm,
      CARET_GLOW_FORMS,
      CARET_GLOW_DEFAULTS.caretGlowForm
    )
  }
  if (input.caretGlowTrigger !== undefined) {
    out.caretGlowTrigger = oneOf(
      input.caretGlowTrigger,
      CARET_GLOW_TRIGGERS,
      CARET_GLOW_DEFAULTS.caretGlowTrigger
    )
  }
  if (input.caretGlowWidth !== undefined) {
    out.caretGlowWidth = bounded(
      input.caretGlowWidth,
      1,
      5,
      CARET_GLOW_DEFAULTS.caretGlowWidth
    )
  }
  const hundred: Array<[keyof CaretGlowUiConfig, unknown]> = [
    ['caretGlowBrightness', input.caretGlowBrightness],
    ['caretGlowInnerGlow', input.caretGlowInnerGlow],
    ['caretGlowOuterGlow', input.caretGlowOuterGlow],
    ['caretGlowTrailLength', input.caretGlowTrailLength],
    ['caretGlowTrailDecay', input.caretGlowTrailDecay],
    ['caretGlowParticleDensity', input.caretGlowParticleDensity],
    ['caretGlowOpacity', input.caretGlowOpacity],
    ['caretGlowSmoothing', input.caretGlowSmoothing]
  ]
  for (const [key, value] of hundred) {
    if (value !== undefined) {
      out[key] = bounded(
        value,
        0,
        100,
        CARET_GLOW_DEFAULTS[key] as number
      ) as never
    }
  }
  if (input.caretGlowBreathRate !== undefined) {
    out.caretGlowBreathRate = bounded(
      input.caretGlowBreathRate,
      0.2,
      2,
      CARET_GLOW_DEFAULTS.caretGlowBreathRate
    )
  }
  return out
}
