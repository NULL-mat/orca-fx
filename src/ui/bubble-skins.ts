// Typed access to the advanced bubble skin manifest.
//
// The manifest itself is a classic script shared with the panel and the CDP
// injector (`panels/dashboard/bubble-skins.js`). Importing it here is enough:
// the script attaches `OrcaBubbleSkinManifest` to globalThis in Node, so the
// worker and the browser read exactly the same 24 definitions.
import '../../panels/dashboard/bubble-skins.js'

export type BubbleSkinParam = {
  key: string
  name: string
  nameEn: string
  min: number
  max: number
  step: number
  default: number
}

export type BubbleSkinDefinition = {
  id: string
  name: string
  nameEn: string
  group: string
  base: string
  edge: string
  kind: string
  params: BubbleSkinParam[]
}

export type BubbleSkinGroup = {
  id: string
  name: string
  nameEn: string
  skins: string[]
}

type BubbleSkinManifest = {
  engineVersion: number
  skinCount: number
  defaults: {
    skin: string
    intensity: number
    opacity: number
    glow: number
    speed: number
    overflow: boolean
    animated: boolean
    border: boolean
    theme: string
  }
  groups: BubbleSkinGroup[]
  skins: Record<string, BubbleSkinDefinition>
}

const manifest = (globalThis as { OrcaBubbleSkinManifest?: BubbleSkinManifest })
  .OrcaBubbleSkinManifest

export const BUBBLE_SKIN_MANIFEST = manifest
export const BUBBLE_SKIN_IDS: string[] = manifest ? Object.keys(manifest.skins) : []
export const BUBBLE_SKIN_GROUPS: BubbleSkinGroup[] = manifest?.groups ?? []
export const BUBBLE_SKIN_DEFINITIONS: Record<string, BubbleSkinDefinition> =
  manifest?.skins ?? {}

export function isBubbleSkinId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(BUBBLE_SKIN_DEFINITIONS, value)
  )
}

/** Clamp; an unknown key falls back to the definition default. */
export function bubbleSkinParamValue(
  skin: string,
  key: string,
  value: unknown
): number {
  const param = BUBBLE_SKIN_DEFINITIONS[skin]?.params.find((item) => item.key === key)
  if (!param) return 0
  const number = Number(value)
  return Number.isFinite(number)
    ? Math.max(param.min, Math.min(param.max, number))
    : param.default
}

/**
 * A complete nested map: every skin keeps its own settings, so changing the
 * selected skin never discards the previous skin's tuning.
 */
export function sanitizeBubbleSkinParams(
  value: unknown
): Record<string, Record<string, number>> {
  const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const clean: Record<string, Record<string, number>> = {}
  for (const id of BUBBLE_SKIN_IDS) {
    const definition = BUBBLE_SKIN_DEFINITIONS[id]
    const raw = source[id] && typeof source[id] === 'object'
      ? (source[id] as Record<string, unknown>)
      : {}
    const entry: Record<string, number> = {}
    for (const param of definition.params) {
      entry[param.key] = bubbleSkinParamValue(id, param.key, raw[param.key])
    }
    clean[id] = entry
  }
  return clean
}

export function defaultBubbleSkinParams(): Record<string, Record<string, number>> {
  return sanitizeBubbleSkinParams({})
}
