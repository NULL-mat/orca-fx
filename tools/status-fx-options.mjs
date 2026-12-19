#!/usr/bin/env node
/**
 * Runtime constants for the status signal injector.
 *
 * `src/ui/status-fx.ts` is the persisted-config owner (worker side); this
 * module is the Node/worker-thread side of the same vocabulary. The injector
 * imports it because `ui-inject.mjs` cannot import TypeScript. A unit test
 * asserts the four tables stay identical to the engine and the TS module.
 */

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
]

export const STATUS_FX_EXTRAS = ['static', 'activity', 'history']
export const STATUS_FX_STYLES = [...STATUS_FX_MOTIFS, ...STATUS_FX_EXTRAS]
export const STATUS_FX_POSITIONS = ['top', 'bottom', 'both', 'local', 'dots', 'wave']
export const STATUS_FX_STATES = ['working', 'waiting', 'approval', 'completed', 'failed', 'idle']

export const STATUS_FX_STATE_INFO = {
  working: { color: '#78aaff', style: 'particle' },
  waiting: { color: '#e6bd71', style: 'pixel' },
  approval: { color: '#ffb657', style: 'pulse' },
  completed: { color: '#65d6a1', style: 'soft' },
  failed: { color: '#f07880', style: 'static' },
  idle: { color: '#8992a6', style: 'static' }
}

export const STATUS_FX_DEFAULT_MAPPING = {
  working: { style: 'particle' },
  waiting: { style: 'pixel' },
  approval: { style: 'pulse' },
  completed: { style: 'soft' },
  failed: { style: 'static' },
  idle: { style: 'static' }
}

/** The authoritative Orca strings the injector may receive. */
export const STATUS_FX_STATUS_MAP = {
  working: 'working',
  monitoring: 'working',
  // Orca has no separate thinking/tool status; both are active work phases.
  thinking: 'working',
  tool: 'working',
  tooling: 'working',
  waiting: 'waiting',
  permission: 'approval',
  approval: 'approval',
  needs: 'approval',
  blocked: 'approval',
  'guard-deny': 'approval',
  done: 'completed',
  completed: 'completed',
  unread: 'completed',
  success: 'completed',
  failed: 'failed',
  failure: 'failed',
  error: 'failed',
  interrupted: 'failed',
  interruption: 'failed',
  unconfirmed: 'failed',
  idle: 'idle',
  inactive: 'idle',
  cancellation: 'idle',
  canceled: 'idle',
  cancelled: 'idle',
  superseded: 'idle',
  '': 'idle'
}

const LEGACY_STATUS_EFFECT = { sweep: 'fiber', glow: 'soft' }
export const STATUS_FX_DEFAULTS = {
  mode: 'perState',
  position: 'both',
  thickness: 4,
  brightness: 65,
  speed: 45,
  density: 100,
  trail: 100,
  glow: 60,
  color: '',
  fps: 45,
  animated: true
}

function clampInt(value, min, max, fallback) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.round(number)))
}

function hex(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
    ? value.toLowerCase()
    : ''
}

export function normalizeStatusFxStyle(value, fallback = 'particle') {
  if (value === 'off') return 'off'
  if (typeof value === 'string' && LEGACY_STATUS_EFFECT[value]) {
    return LEGACY_STATUS_EFFECT[value]
  }
  return STATUS_FX_STYLES.includes(value) ? value : fallback
}

// Legacy sidebar fields are accepted by the worker but do not drive rendering.
export function statusFxSettings(config = {}) {
  const source = config && typeof config === 'object' ? config : {}
  const style = normalizeStatusFxStyle(source.statusEffect, 'particle')
  const mapping = {}
  for (const state of STATUS_FX_STATES) {
    const binding = source.statusFxMapping && source.statusFxMapping[state]
    if (typeof binding === 'string' && STATUS_FX_STYLES.includes(binding)) {
      mapping[state] = binding
    } else if (binding && typeof binding === 'object') {
      const entry = {}
      if (STATUS_FX_STYLES.includes(binding.style)) entry.style = binding.style
      if (hex(binding.color)) entry.color = hex(binding.color)
      mapping[state] = Object.keys(entry).length ? entry : STATUS_FX_DEFAULT_MAPPING[state]
    } else {
      mapping[state] = STATUS_FX_DEFAULT_MAPPING[state]
    }
  }
  return {
    statusEnabled: style !== 'off',
    effect: style === 'off' ? 'particle' : style,
    mode: source.statusFxMode === 'uniform' ? 'uniform' : 'perState',
    mapping,
    position: STATUS_FX_POSITIONS.includes(source.statusFxPosition)
      ? source.statusFxPosition
      : STATUS_FX_DEFAULTS.position,
    thickness: clampInt(source.statusFxThickness, 1, 8, STATUS_FX_DEFAULTS.thickness),
    brightness: clampInt(source.statusFxBrightness, 0, 100, STATUS_FX_DEFAULTS.brightness) / 100,
    speed: clampInt(source.statusFxSpeed, 0, 100, STATUS_FX_DEFAULTS.speed) / 100,
    density: clampInt(source.statusFxDensity, 20, 200, STATUS_FX_DEFAULTS.density) / 100,
    trail: clampInt(source.statusFxTrail, 25, 200, STATUS_FX_DEFAULTS.trail) / 100,
    glow: clampInt(source.statusFxGlow, 0, 100, STATUS_FX_DEFAULTS.glow) / 100,
    color: hex(source.statusFxColor) || null,
    fps: clampInt(source.statusFxFps, 10, 60, STATUS_FX_DEFAULTS.fps),
    animated: source.statusFxAnimated !== false,
    statusMap: STATUS_FX_STATUS_MAP
  }
}

/** Only the live fields the status engine consumes. */
export function statusFxLive(live = {}) {
  const source = live && typeof live === 'object' ? live : {}
  return {
    status: typeof source.status === 'string' ? source.status : null,
    statusAt: typeof source.statusAt === 'number' && Number.isFinite(source.statusAt) ? source.statusAt : null,
    sessions: Array.isArray(source.sessions) ? source.sessions : [],
    history: Array.isArray(source.history) ? source.history : [],
    activity: Array.isArray(source.activity) ? source.activity : []
  }
}
