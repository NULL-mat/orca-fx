// Corner Charms (输入框角饰) persisted contract.
//
// The renderer lives in `panels/dashboard/corner-charms.js`, a classic script
// shared by the dashboard preview and the CDP injector. This module owns the
// flat UI-config vocabulary, its sanitiser and the worker-side asset reader so
// the panel, the worker and the injector agree on every value and file.
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import '../../panels/dashboard/corner-charms.js'

export type CornerCharmStyle = 'santa' | 'bell' | 'seal' | 'pixelcat' | 'moon' | 'pine'
export type CornerCharmCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
export type CornerCharmAnimation =
  | 'auto'
  | 'static'
  | 'swing'
  | 'breathe'
  | 'bob'
  | 'wiggle'
  | 'pulse'
export type CornerCharmTrigger =
  | 'always'
  | 'focus'
  | 'typing'
  | 'has-content'
  | 'hover'
  | 'working'
  | 'send'
export type CornerCharmTriggerBehavior = 'animate' | 'show'

export const CORNER_CHARM_STYLES: readonly CornerCharmStyle[] = Object.freeze([
  'santa',
  'bell',
  'seal',
  'pixelcat',
  'moon',
  'pine'
])
export const CORNER_CHARM_CORNERS: readonly CornerCharmCorner[] = Object.freeze([
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right'
])
export const CORNER_CHARM_ANIMATIONS: readonly CornerCharmAnimation[] = Object.freeze([
  'auto',
  'static',
  'swing',
  'breathe',
  'bob',
  'wiggle',
  'pulse'
])
export const CORNER_CHARM_TRIGGERS: readonly CornerCharmTrigger[] = Object.freeze([
  'always',
  'focus',
  'typing',
  'has-content',
  'hover',
  'working',
  'send'
])
export const CORNER_CHARM_BEHAVIORS: readonly CornerCharmTriggerBehavior[] = Object.freeze([
  'animate',
  'show'
])

export type CornerCharmUiConfig = {
  cornerCharm: boolean
  cornerCharmStyle: CornerCharmStyle
  cornerCharmCorner: CornerCharmCorner
  cornerCharmSize: number
  cornerCharmOffsetX: number
  cornerCharmOffsetY: number
  cornerCharmSpeed: number
  cornerCharmAnimation: CornerCharmAnimation
  cornerCharmTrigger: CornerCharmTrigger
  cornerCharmTriggerBehavior: CornerCharmTriggerBehavior
  cornerCharmMirrorLeft: boolean
  cornerCharmRespectReducedMotion: boolean
}

export const CORNER_CHARM_DEFAULTS: Readonly<CornerCharmUiConfig> = Object.freeze({
  cornerCharm: false,
  cornerCharmStyle: 'santa',
  cornerCharmCorner: 'top-right',
  cornerCharmSize: 80,
  cornerCharmOffsetX: 0,
  cornerCharmOffsetY: 0,
  cornerCharmSpeed: 1,
  cornerCharmAnimation: 'auto',
  cornerCharmTrigger: 'always',
  cornerCharmTriggerBehavior: 'animate',
  cornerCharmMirrorLeft: true,
  cornerCharmRespectReducedMotion: true
})

type EngineApi = {
  CHARMS: Record<CornerCharmStyle, { file: string }>
}

const engine = (globalThis as unknown as { OrcaCornerCharms?: EngineApi }).OrcaCornerCharms
const ASSET_DIR = fileURLToPath(new URL('../../assets/corner-charms/', import.meta.url))

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback
}

function bounded(value: unknown, min: number, max: number, fallback: number): number {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') {
    return fallback
  }
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback
}

/**
 * Only fields the patch actually named are sanitized and returned, matching
 * the rest of `src/ui/config.ts`: a partial `ui.set` never resets the tuning.
 */
export function sanitizeCornerCharmPatch(
  input: Partial<Record<keyof CornerCharmUiConfig, unknown>> | null | undefined
): Partial<CornerCharmUiConfig> {
  const out: Partial<CornerCharmUiConfig> = {}
  if (!input || typeof input !== 'object') return out
  if (typeof input.cornerCharm === 'boolean') out.cornerCharm = input.cornerCharm
  if (input.cornerCharmStyle !== undefined) {
    out.cornerCharmStyle = oneOf(
      input.cornerCharmStyle,
      CORNER_CHARM_STYLES,
      CORNER_CHARM_DEFAULTS.cornerCharmStyle
    )
  }
  if (input.cornerCharmCorner !== undefined) {
    out.cornerCharmCorner = oneOf(
      input.cornerCharmCorner,
      CORNER_CHARM_CORNERS,
      CORNER_CHARM_DEFAULTS.cornerCharmCorner
    )
  }
  if (input.cornerCharmSize !== undefined) {
    out.cornerCharmSize = bounded(
      input.cornerCharmSize,
      32,
      160,
      CORNER_CHARM_DEFAULTS.cornerCharmSize
    )
  }
  if (input.cornerCharmOffsetX !== undefined) {
    out.cornerCharmOffsetX = bounded(
      input.cornerCharmOffsetX,
      -100,
      100,
      CORNER_CHARM_DEFAULTS.cornerCharmOffsetX
    )
  }
  if (input.cornerCharmOffsetY !== undefined) {
    out.cornerCharmOffsetY = bounded(
      input.cornerCharmOffsetY,
      -100,
      100,
      CORNER_CHARM_DEFAULTS.cornerCharmOffsetY
    )
  }
  if (input.cornerCharmSpeed !== undefined) {
    out.cornerCharmSpeed = bounded(
      input.cornerCharmSpeed,
      0.25,
      3,
      CORNER_CHARM_DEFAULTS.cornerCharmSpeed
    )
  }
  if (input.cornerCharmAnimation !== undefined) {
    out.cornerCharmAnimation = oneOf(
      input.cornerCharmAnimation,
      CORNER_CHARM_ANIMATIONS,
      CORNER_CHARM_DEFAULTS.cornerCharmAnimation
    )
  }
  if (input.cornerCharmTrigger !== undefined) {
    out.cornerCharmTrigger = oneOf(
      input.cornerCharmTrigger,
      CORNER_CHARM_TRIGGERS,
      CORNER_CHARM_DEFAULTS.cornerCharmTrigger
    )
  }
  if (input.cornerCharmTriggerBehavior !== undefined) {
    out.cornerCharmTriggerBehavior = oneOf(
      input.cornerCharmTriggerBehavior,
      CORNER_CHARM_BEHAVIORS,
      CORNER_CHARM_DEFAULTS.cornerCharmTriggerBehavior
    )
  }
  if (typeof input.cornerCharmMirrorLeft === 'boolean') {
    out.cornerCharmMirrorLeft = input.cornerCharmMirrorLeft
  }
  if (typeof input.cornerCharmRespectReducedMotion === 'boolean') {
    out.cornerCharmRespectReducedMotion = input.cornerCharmRespectReducedMotion
  }
  return out
}

export type CornerCharmAssets = Record<CornerCharmStyle, string>

type AssetCache = { stamp: string; assets: CornerCharmAssets }

let cache: AssetCache | null = null

function fileFor(style: CornerCharmStyle): string {
  const entry = engine?.CHARMS?.[style]
  if (entry && typeof entry.file === 'string' && /^[a-z0-9-]+\.webp$/.test(entry.file)) {
    return `${ASSET_DIR}${entry.file}`
  }
  return `${ASSET_DIR}${style}.webp`
}

function stampOf(file: string): string {
  try {
    const stat = statSync(file)
    return `${file}:${stat.mtimeMs}:${stat.size}`
  } catch {
    return `${file}:missing`
  }
}

function dataUrl(file: string): string {
  try {
    return `data:image/webp;base64,${readFileSync(file).toString('base64')}`
  } catch {
    return ''
  }
}

/**
 * The six transparent WebP materials as local data URLs. Read on the Node
 * side so the panel preview and the injector never fetch an external image;
 * cache keys include mtime/size so replacing a file is picked up on the next
 * read without restarting the worker.
 */
export function readCornerCharmAssets(): CornerCharmAssets {
  const files = CORNER_CHARM_STYLES.map((style) => [style, fileFor(style)] as const)
  const stamp = files.map(([, file]) => stampOf(file)).join('|')
  if (cache && cache.stamp === stamp) return cache.assets
  const assets = {} as CornerCharmAssets
  for (const [style, file] of files) assets[style] = dataUrl(file)
  cache = { stamp, assets }
  return assets
}
