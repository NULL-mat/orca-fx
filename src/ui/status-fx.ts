// Status Signal FX: shared model for the status bar cue and the sidebar
// activity tracks.
//
// The renderer itself lives in `panels/dashboard/status-fx.js`, a classic
// script so the dashboard preview and the CDP injector can embed exactly the
// same source. This module owns the vocabulary and the persisted shape: the
// effect ids, the six real Orca states, the legacy `statusEffect` /
// `sidebarStyle` migration and the sanitiser used by `readUiConfig`.
//
// The ordering here is part of the contract: the panel renders the first
// twelve entries as the 12 independent motifs and keeps `static`, `activity`
// and `history` in a separate group.
import type {
  SidebarBeamStyle,
  StatusEffectStyle,
  StatusFxBinding,
  StatusFxMapping,
  StatusFxMode,
  StatusFxPosition,
  StatusFxStateKey,
  UiConfig,
  UiPatch
} from '../protocol'

/** The twelve independent motion structures from the reference renderer. */
export const STATUS_FX_MOTIFS = [
  'fiber',
  'pulse',
  'soft',
  'digital',
  'spectrum',
  'pixel',
  'gather',
  'particle',
  'aurora',
  'neural',
  'lattice',
  'comet'
] as const

export const STATUS_FX_EXTRAS = ['static', 'activity', 'history'] as const

export const STATUS_FX_STYLES = [...STATUS_FX_MOTIFS, ...STATUS_FX_EXTRAS] as const

/** The six state keys Orca actually emits; the configured mapping addresses these. */
export const STATUS_FX_STATES = [
  'working',
  'waiting',
  'approval',
  'completed',
  'failed',
  'idle'
] as const

export const STATUS_FX_POSITIONS = ['top', 'bottom', 'both', 'local', 'dots', 'wave'] as const

export const STATUS_FX_MODES = ['uniform', 'perState'] as const

/** State labels/default hues. They mirror the engine's STATES table. */
export const STATUS_FX_STATE_INFO: Record<
  StatusFxStateKey,
  { color: string; style: (typeof STATUS_FX_STYLES)[number] }
> = {
  working: { color: '#78aaff', style: 'particle' },
  waiting: { color: '#e6bd71', style: 'pixel' },
  approval: { color: '#ffb657', style: 'pulse' },
  completed: { color: '#65d6a1', style: 'soft' },
  failed: { color: '#f07880', style: 'static' },
  idle: { color: '#8992a6', style: 'static' }
}

export const STATUS_FX_DEFAULT_MAPPING: StatusFxMapping = {
  working: { style: 'particle' },
  waiting: { style: 'pixel' },
  approval: { style: 'pulse' },
  completed: { style: 'soft' },
  failed: { style: 'static' },
  idle: { style: 'static' }
}

export const STATUS_FX_DEFAULTS = {
  mode: 'perState' as StatusFxMode,
  position: 'both' as StatusFxPosition,
  sidebarPosition: 'both' as StatusFxPosition,
  /** 1–8 px band thickness; the shipped default is 4 px. */
  thickness: 4,
  /** 0–100; 65 matches the reference default. */
  brightness: 65,
  /** 0–100; the engine maps this to 0–2×. */
  speed: 45,
  /** 20–200; 100 is the reference density. */
  density: 100,
  /** 25–200; 100 is the reference trail length. */
  trail: 100,
  /** 0–100. */
  glow: 60,
  /** Empty means "use the state colour" (per-state) or no override. */
  color: '',
  fps: 45,
  animated: true
}

const LEGACY_STATUS_EFFECT: Record<string, StatusEffectStyle> = {
  sweep: 'fiber',
  glow: 'soft'
}

const LEGACY_SIDEBAR_STYLE: Record<string, SidebarBeamStyle> = {
  sweep: 'fiber',
  'pulse-inner': 'pulse',
  'pulse-outside': 'pulse'
}

/** The four old values that mean the person already had the feature on. */
export const LEGACY_STATUS_EFFECT_VALUES = ['sweep', 'pulse', 'glow', 'off'] as const

export function isStatusFxStyle(value: unknown): value is (typeof STATUS_FX_STYLES)[number] {
  return typeof value === 'string' && (STATUS_FX_STYLES as readonly string[]).includes(value)
}

export function isStatusFxState(value: unknown): value is StatusFxStateKey {
  return typeof value === 'string' && (STATUS_FX_STATES as readonly string[]).includes(value)
}

export function isStatusFxPosition(value: unknown): value is StatusFxPosition {
  return typeof value === 'string' && (STATUS_FX_POSITIONS as readonly string[]).includes(value)
}

export function isStatusFxMode(value: unknown): value is StatusFxMode {
  return value === 'uniform' || value === 'perState'
}

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

/** Map an authoritative Orca activity/status string to one of the six keys. */
export function mapRawStatus(value: unknown): StatusFxStateKey {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : ''
  switch (raw) {
    case 'working':
    case 'monitoring':
    case 'thinking':
    case 'tool':
    case 'tooling':
      // Orca has no separate thinking/tool status; both are active work phases.
      return 'working'
    case 'waiting':
      return 'waiting'
    case 'permission':
    case 'approval':
    case 'needs':
    case 'blocked':
    case 'guard-deny':
      return 'approval'
    case 'done':
    case 'completed':
    case 'unread':
    case 'success':
      return 'completed'
    case 'failed':
    case 'failure':
    case 'error':
    case 'interrupted':
    case 'interruption':
    case 'unconfirmed':
      return 'failed'
    case 'idle':
    case 'inactive':
    case 'cancellation':
    case 'canceled':
    case 'cancelled':
    case 'superseded':
    case '':
      return 'idle'
    default:
      // Unknown states stay idle. We never invent a richer phase.
      return 'idle'
  }
}

export function sanitizeStatusEffectStyle(
  value: unknown,
  fallback: StatusEffectStyle = 'particle'
): StatusEffectStyle {
  if (value === 'off') return 'off'
  if (typeof value === 'string' && LEGACY_STATUS_EFFECT[value]) {
    return LEGACY_STATUS_EFFECT[value]
  }
  if (isStatusFxStyle(value)) return value
  return fallback
}

export function sanitizeSidebarStyle(
  value: unknown,
  fallback: SidebarBeamStyle = 'particle'
): SidebarBeamStyle {
  if (typeof value === 'string' && LEGACY_SIDEBAR_STYLE[value]) {
    return LEGACY_SIDEBAR_STYLE[value]
  }
  if (isStatusFxStyle(value)) return value
  return fallback
}

/** Never hand a shared binding object to a caller that may mutate it. */
export function cloneStatusFxMapping(): StatusFxMapping {
  const mapping: StatusFxMapping = {}
  for (const state of STATUS_FX_STATES) {
    const binding = STATUS_FX_DEFAULT_MAPPING[state]
    mapping[state] =
      typeof binding === 'string' ? binding : { ...binding }
  }
  return mapping
}

function sanitizeBinding(value: unknown, fallback: StatusFxBinding): StatusFxBinding {
  if (typeof value === 'string') {
    return isStatusFxStyle(value) ? value : fallback
  }
  if (value && typeof value === 'object') {
    const raw = value as Record<string, unknown>
    const binding: { style?: StatusEffectStyle; color?: string } = {}
    if (isStatusFxStyle(raw.style)) binding.style = raw.style
    if (isHexColor(raw.color)) binding.color = raw.color.toLowerCase()
    if (binding.style !== undefined || binding.color !== undefined) return binding
  }
  return fallback
}

/**
 * Merge a stored mapping over the defaults so an older or partial file never
 * removes a state's effect. Values may be a style id or `{style,color}`.
 */
export function sanitizeStatusFxMapping(value: unknown): StatusFxMapping {
  const mapping: StatusFxMapping = cloneStatusFxMapping()
  if (!value || typeof value !== 'object') return mapping
  for (const state of STATUS_FX_STATES) {
    const raw = (value as Record<string, unknown>)[state]
    if (raw === undefined) continue
    mapping[state] = sanitizeBinding(raw, mapping[state])
  }
  return mapping
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.round(number)))
}

/**
 * Sanitiser fragment for `sanitizePatch`. Only fields present in the patch are
 * returned; unknown values fall back to the shipped default, like the rest of
 * the config surface.
 */
export function sanitizeStatusFxPatch(patch: UiPatch | null | undefined): UiPatch {
  const clean: UiPatch = {}
  if (!patch || typeof patch !== 'object') return clean
  const raw = patch as Record<string, unknown>

  if (raw.statusEffect !== undefined) {
    clean.statusEffect = sanitizeStatusEffectStyle(raw.statusEffect)
  }
  if (raw.sidebarStyle !== undefined) {
    clean.sidebarStyle = sanitizeSidebarStyle(raw.sidebarStyle)
  }
  if (raw.statusFxMode !== undefined) {
    clean.statusFxMode = isStatusFxMode(raw.statusFxMode) ? raw.statusFxMode : 'perState'
  }
  if (raw.statusFxMapping !== undefined) {
    clean.statusFxMapping = sanitizeStatusFxMapping(raw.statusFxMapping)
  }
  if (raw.statusFxPosition !== undefined) {
    clean.statusFxPosition = isStatusFxPosition(raw.statusFxPosition)
      ? raw.statusFxPosition
      : 'both'
  }
  if (raw.sidebarPosition !== undefined) {
    clean.sidebarPosition = isStatusFxPosition(raw.sidebarPosition)
      ? raw.sidebarPosition
      : 'both'
  }
  if (raw.statusFxThickness !== undefined) {
    clean.statusFxThickness = clampInt(
      raw.statusFxThickness,
      1,
      8,
      STATUS_FX_DEFAULTS.thickness
    )
  }
  if (raw.statusFxBrightness !== undefined) {
    clean.statusFxBrightness = clampInt(
      raw.statusFxBrightness,
      0,
      100,
      STATUS_FX_DEFAULTS.brightness
    )
  }
  if (raw.statusFxSpeed !== undefined) {
    clean.statusFxSpeed = clampInt(raw.statusFxSpeed, 0, 100, STATUS_FX_DEFAULTS.speed)
  }
  if (raw.statusFxDensity !== undefined) {
    clean.statusFxDensity = clampInt(raw.statusFxDensity, 20, 200, STATUS_FX_DEFAULTS.density)
  }
  if (raw.statusFxTrail !== undefined) {
    clean.statusFxTrail = clampInt(raw.statusFxTrail, 25, 200, STATUS_FX_DEFAULTS.trail)
  }
  if (raw.statusFxGlow !== undefined) {
    clean.statusFxGlow = clampInt(raw.statusFxGlow, 0, 100, STATUS_FX_DEFAULTS.glow)
  }
  if (raw.statusFxColor !== undefined) {
    clean.statusFxColor =
      raw.statusFxColor === '' ? '' : isHexColor(raw.statusFxColor) ? raw.statusFxColor.toLowerCase() : ''
  }
  if (raw.statusFxFps !== undefined) {
    clean.statusFxFps = clampInt(raw.statusFxFps, 10, 60, STATUS_FX_DEFAULTS.fps)
  }
  if (typeof raw.statusFxAnimated === 'boolean') {
    clean.statusFxAnimated = raw.statusFxAnimated
  }
  return clean
}

/**
 * A config written before the 12-motif upgrade has `statusEffect` but no
 * `statusFxMode`. It should keep rendering one uniform drawing, not suddenly
 * switch every state to the new per-state defaults.
 */
export function migrateStatusFxMode(raw: unknown): StatusFxMode | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const record = raw as Record<string, unknown>
  if (record.statusFxMode !== undefined) return undefined
  if (
    typeof record.statusEffect === 'string' &&
    (LEGACY_STATUS_EFFECT_VALUES as readonly string[]).includes(record.statusEffect)
  ) {
    return 'uniform'
  }
  return undefined
}

export type StatusFxSettings = {
  mode: StatusFxMode
  style: StatusEffectStyle
  mapping: StatusFxMapping
  position: StatusFxPosition
  sidebarPosition: StatusFxPosition
  thickness: number
  brightness: number
  speed: number
  density: number
  trail: number
  glow: number
  color: string
  fps: number
  animated: boolean
  enabled: boolean
}

/** The Node-side view of the persisted config; the engine normalises again. */
export function resolveStatusFxSettings(
  config: Partial<UiConfig> | null | undefined
): StatusFxSettings {
  const source = config ?? {}
  return {
    mode: isStatusFxMode(source.statusFxMode) ? source.statusFxMode : 'perState',
    style: sanitizeStatusEffectStyle(source.statusEffect, 'particle'),
    mapping: sanitizeStatusFxMapping(source.statusFxMapping),
    position: isStatusFxPosition(source.statusFxPosition) ? source.statusFxPosition : 'both',
    sidebarPosition: isStatusFxPosition(source.sidebarPosition)
      ? source.sidebarPosition
      : 'both',
    thickness: clampInt(source.statusFxThickness, 1, 8, 4),
    brightness: clampInt(source.statusFxBrightness, 0, 100, 65),
    speed: clampInt(source.statusFxSpeed, 0, 100, 45),
    density: clampInt(source.statusFxDensity, 20, 200, 100),
    trail: clampInt(source.statusFxTrail, 25, 200, 100),
    glow: clampInt(source.statusFxGlow, 0, 100, 60),
    color: isHexColor(source.statusFxColor) ? source.statusFxColor : '',
    fps: clampInt(source.statusFxFps, 10, 60, 45),
    animated: source.statusFxAnimated !== false,
    enabled: sanitizeStatusEffectStyle(source.statusEffect, 'particle') !== 'off'
  }
}

/** Sidebar colours keep following the palette when no per-state colour is set. */
export const SIDEBAR_FX_PALETTES: Record<string, [string, string, string]> = {
  sync: ['#7c9cff', '#c084fc', '#22d3ee'],
  gemini: ['#4285f4', '#9b72cb', '#d96570'],
  aurora: ['#22d3ee', '#a78bfa', '#34d399'],
  colorful: ['#f43f5e', '#f59e0b', '#22c55e'],
  neon: ['#00f5ff', '#ff00e5', '#a3ff00'],
  accent: ['#7c9cff', '#c084fc', '#22d3ee']
}

export function resolveSidebarColor(config: Partial<UiConfig> | null | undefined): string {
  const source = config ?? {}
  if (isHexColor(source.statusFxColor)) return source.statusFxColor
  const palette = SIDEBAR_FX_PALETTES[String(source.sidebarPalette ?? 'sync')]
  return palette?.[0] ?? '#7c9cff'
}
