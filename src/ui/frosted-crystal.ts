/**
 * Frosted Crystal composer skin: the typed half of the feature.
 *
 * The drawing itself lives in `panels/dashboard/frosted-crystal.js`, a
 * dependency-free classic script shared with the injector and the SVG gallery
 * preview builder. This module owns only the configuration contract, so the
 * worker sanitises and persists it through the same pipeline as every other
 * UI option.
 */

export type CrystalPlacement = 'diagonal' | 'bottom-left' | 'top-right' | 'all'
/**
 * `static` paints the full frost once. `grow` re-seeds slow dendrite growth.
 * `shimmer` keeps the static frost and adds faint local reflections.
 */
export type CrystalMode = 'static' | 'grow' | 'shimmer'

export type CrystalUiConfig = {
  /** Ice colour; low-saturation blues, cyans and silver greys read best. */
  crystalColor: string
  /** 0–100; branch, micro-net and grain count. */
  crystalDensity: number
  /** 0–100; overall frost opacity. */
  crystalOpacity: number
  /** 0–100; how far the frost reaches in from its corners. */
  crystalReach: number
  /** 0–100; grain size and line thickness. */
  crystalGrain: number
  /** 0–100; branch depth and side-branch probability. */
  crystalComplexity: number
  crystalPlacement: CrystalPlacement
  crystalMode: CrystalMode
}

export const CRYSTAL_PLACEMENTS: readonly CrystalPlacement[] = [
  'diagonal',
  'bottom-left',
  'top-right',
  'all'
]

export const CRYSTAL_MODES: readonly CrystalMode[] = ['static', 'grow', 'shimmer']

export const CRYSTAL_DEFAULTS: CrystalUiConfig = {
  crystalColor: '#bfe4f2',
  crystalDensity: 55,
  crystalOpacity: 62,
  crystalReach: 52,
  crystalGrain: 45,
  crystalComplexity: 58,
  crystalPlacement: 'diagonal',
  crystalMode: 'static'
}

const CRYSTAL_HEX = /^#[0-9a-f]{6}$/i

function hex(value: unknown, fallback: string): string {
  return typeof value === 'string' && CRYSTAL_HEX.test(value)
    ? value.toLowerCase()
    : fallback
}

function bounded(value: unknown, fallback: number): number {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(100, Math.max(0, number)) : fallback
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
 * reset the other controls. `config.ts` merges the result like any other patch.
 */
export function sanitizeCrystalPatch(
  input: Partial<Record<keyof CrystalUiConfig, unknown>> | null | undefined
): Partial<CrystalUiConfig> {
  const out: Partial<CrystalUiConfig> = {}
  if (!input || typeof input !== 'object') return out
  if (input.crystalColor !== undefined) {
    out.crystalColor = hex(input.crystalColor, CRYSTAL_DEFAULTS.crystalColor)
  }
  if (input.crystalDensity !== undefined) {
    out.crystalDensity = bounded(input.crystalDensity, CRYSTAL_DEFAULTS.crystalDensity)
  }
  if (input.crystalOpacity !== undefined) {
    out.crystalOpacity = bounded(input.crystalOpacity, CRYSTAL_DEFAULTS.crystalOpacity)
  }
  if (input.crystalReach !== undefined) {
    out.crystalReach = bounded(input.crystalReach, CRYSTAL_DEFAULTS.crystalReach)
  }
  if (input.crystalGrain !== undefined) {
    out.crystalGrain = bounded(input.crystalGrain, CRYSTAL_DEFAULTS.crystalGrain)
  }
  if (input.crystalComplexity !== undefined) {
    out.crystalComplexity = bounded(input.crystalComplexity, CRYSTAL_DEFAULTS.crystalComplexity)
  }
  if (input.crystalPlacement !== undefined) {
    out.crystalPlacement = oneOf(
      input.crystalPlacement,
      CRYSTAL_PLACEMENTS,
      CRYSTAL_DEFAULTS.crystalPlacement
    )
  }
  if (input.crystalMode !== undefined) {
    out.crystalMode = oneOf(input.crystalMode, CRYSTAL_MODES, CRYSTAL_DEFAULTS.crystalMode)
  }
  return out
}
