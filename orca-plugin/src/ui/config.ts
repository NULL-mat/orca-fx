import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type {
  ApprovalEffectStyle,
  BeamPalette,
  BubblePreset,
  ComposerBeamTrigger,
  ComposerSkinPreset,
  ComposerObserverDiagnostics,
  SelectorDiagnostics,
  SendEffectStyle,
  SidebarBeamPalette,
  SidebarBeamStyle,
  StatusEffectStyle,
  UiConfig,
  UiPatch,
  UiStatus,
  UiStatusDiagnostics
} from '../protocol'
import { METAL_DEFAULTS, sanitizeMetalConfig } from './liquid-metal'
import { resolveOrcaDataDir } from '../data/orca-db'

const BEAM_PALETTES: BeamPalette[] = ['gemini', 'aurora', 'colorful', 'neon', 'accent', 'quota']
const BEAM_TRIGGERS: ComposerBeamTrigger[] = ['content', 'focus', 'always', 'working']
const SEND_EFFECT_STYLES: SendEffectStyle[] = ['pulse', 'sweep', 'burst']
const APPROVAL_EFFECT_STYLES: ApprovalEffectStyle[] = ['pulse', 'sweep', 'glow', 'off']
const STATUS_EFFECT_STYLES: StatusEffectStyle[] = ['sweep', 'pulse', 'glow', 'off']
const SIDEBAR_PALETTES: SidebarBeamPalette[] = [
  'sync',
  'gemini',
  'aurora',
  'colorful',
  'neon',
  'accent'
]
const SIDEBAR_STYLES: SidebarBeamStyle[] = ['sweep', 'pulse-inner', 'pulse-outside']
const BUBBLE_PRESETS: BubblePreset[] = [
  'accent',
  'slate',
  'ocean',
  'sage',
  'sand',
  'plum',
  'custom'
]
const SKIN_ID = /^[a-z0-9][a-z0-9-]{0,47}$/
/** Keep the data URL small enough for the panel IPC and ui-config.json. */
const MAX_SKIN_IMAGE_CHARS = 160_000

const DEFAULTS: UiConfig = {
  version: 1,
  compact: true,
  userBubble: true,
  composerBeam: true,
  sendEffect: true,
  sendEffectStyle: 'pulse',
  sendEffectDuration: 460,
  approvalEffect: 'pulse',
  statusEffect: 'sweep',
  sidebarBeam: true,
  customCss: '',
  beamPalette: 'aurora',
  beamSpeed: 1,
  beamWidth: 2,
  beamIdleFade: true,
  beamTrigger: 'focus',
  sidebarStyle: 'sweep',
  sidebarPalette: 'sync',
  compactFontSize: 13,
  compactLineHeight: 1.3,
  compactFontWeight: 400,
  compactCodeFontSize: 12,
  compactGap: 4,
  compactParagraphGap: 0.25,
  bubblePreset: 'ocean',
  bubbleColor: '#2563eb',
  bubbleOpacity: 35,
  bubbleBorder: true,
  composerSkin: false,
  composerSkinPreset: 'frost',
  composerSkinImage: '',
  composerSkinVeil: 35,
  metal: METAL_DEFAULTS,
  updatedAt: 0
}

const MAX_CUSTOM_CSS = 100_000

export function powertoolsDataDir(env: NodeJS.ProcessEnv = process.env): string {
  return join(resolveOrcaDataDir(env), 'agy-powertools')
}

export function uiConfigPath(env: NodeJS.ProcessEnv = process.env): string {
  return join(powertoolsDataDir(env), 'ui-config.json')
}

export function uiStatusPath(env: NodeJS.ProcessEnv = process.env): string {
  return join(powertoolsDataDir(env), 'ui-status.json')
}

function ensureDir(path: string): void {
  if (!existsSync(path)) mkdirSync(path, { recursive: true })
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

function sanitizePatch(
  patch: UiPatch | null | undefined,
  metalFallback: UiConfig['metal'] = METAL_DEFAULTS
): UiPatch {
  const clean: UiPatch = {}
  if (!patch || typeof patch !== 'object') return clean

  for (const key of ['compact', 'userBubble', 'composerBeam', 'sendEffect', 'sidebarBeam', 'bubbleBorder', 'beamIdleFade'] as const) {
    if (typeof patch[key] === 'boolean') clean[key] = patch[key]
  }
  if (typeof patch.customCss === 'string') {
    clean.customCss = patch.customCss.slice(0, MAX_CUSTOM_CSS)
  }
  if (patch.beamPalette !== undefined) {
    clean.beamPalette = oneOf(patch.beamPalette, BEAM_PALETTES, DEFAULTS.beamPalette)
  }
  if (patch.beamSpeed !== undefined) {
    clean.beamSpeed = clamp(patch.beamSpeed, 0.25, 2, DEFAULTS.beamSpeed)
  }
  if (patch.beamWidth !== undefined) {
    clean.beamWidth = clamp(patch.beamWidth, 1, 4, DEFAULTS.beamWidth)
  }
  if (patch.beamTrigger !== undefined) {
    clean.beamTrigger = oneOf(patch.beamTrigger, BEAM_TRIGGERS, DEFAULTS.beamTrigger)
  }
  if (patch.sendEffectStyle !== undefined) {
    clean.sendEffectStyle = oneOf(
      patch.sendEffectStyle,
      SEND_EFFECT_STYLES,
      DEFAULTS.sendEffectStyle
    )
  }
  if (patch.sendEffectDuration !== undefined) {
    clean.sendEffectDuration = clamp(
      patch.sendEffectDuration,
      280,
      900,
      DEFAULTS.sendEffectDuration
    )
  }
  if (patch.approvalEffect !== undefined) {
    clean.approvalEffect = oneOf(
      patch.approvalEffect,
      APPROVAL_EFFECT_STYLES,
      DEFAULTS.approvalEffect
    )
  }
  if (patch.statusEffect !== undefined) {
    clean.statusEffect = oneOf(
      patch.statusEffect,
      STATUS_EFFECT_STYLES,
      DEFAULTS.statusEffect
    )
  }
  if (patch.sidebarStyle !== undefined) {
    clean.sidebarStyle = oneOf(patch.sidebarStyle, SIDEBAR_STYLES, DEFAULTS.sidebarStyle)
  }
  if (patch.sidebarPalette !== undefined) {
    clean.sidebarPalette = oneOf(
      patch.sidebarPalette,
      SIDEBAR_PALETTES,
      DEFAULTS.sidebarPalette
    )
  }
  if (patch.compactFontSize !== undefined) {
    clean.compactFontSize = clamp(patch.compactFontSize, 12, 18, DEFAULTS.compactFontSize)
  }
  if (patch.compactLineHeight !== undefined) {
    clean.compactLineHeight = clamp(
      patch.compactLineHeight,
      1.2,
      1.8,
      DEFAULTS.compactLineHeight
    )
  }
  if (patch.compactFontWeight !== undefined) {
    clean.compactFontWeight = clamp(
      patch.compactFontWeight,
      300,
      700,
      DEFAULTS.compactFontWeight
    )
  }
  if (patch.compactCodeFontSize !== undefined) {
    clean.compactCodeFontSize = clamp(
      patch.compactCodeFontSize,
      10,
      16,
      DEFAULTS.compactCodeFontSize
    )
  }
  if (patch.compactGap !== undefined) {
    clean.compactGap = clamp(patch.compactGap, 0, 12, DEFAULTS.compactGap)
  }
  if (patch.compactParagraphGap !== undefined) {
    clean.compactParagraphGap = clamp(
      patch.compactParagraphGap,
      0,
      0.6,
      DEFAULTS.compactParagraphGap
    )
  }
  if (patch.bubblePreset !== undefined) {
    clean.bubblePreset = oneOf(patch.bubblePreset, BUBBLE_PRESETS, DEFAULTS.bubblePreset)
  }
  if (patch.bubbleColor !== undefined) {
    clean.bubbleColor =
      typeof patch.bubbleColor === 'string' && /^#[0-9a-f]{6}$/i.test(patch.bubbleColor)
        ? patch.bubbleColor
        : DEFAULTS.bubbleColor
  }
  if (patch.bubbleOpacity !== undefined) {
    clean.bubbleOpacity = clamp(patch.bubbleOpacity, 0, 100, DEFAULTS.bubbleOpacity)
  }
  if (typeof patch.composerSkin === 'boolean') {
    clean.composerSkin = patch.composerSkin
  }
  if (patch.composerSkinPreset !== undefined) {
    const value =
      typeof patch.composerSkinPreset === 'string' ? patch.composerSkinPreset.trim() : ''
    clean.composerSkinPreset = SKIN_ID.test(value)
      ? (value as ComposerSkinPreset)
      : DEFAULTS.composerSkinPreset
  }
  if (typeof patch.composerSkinImage === 'string') {
    const image = patch.composerSkinImage
    // Empty clears the stored image. Only reasonably sized image data URLs
    // are kept, so a bad import cannot bloat the config or the panel IPC.
    if (
      image === '' ||
      (image.length <= MAX_SKIN_IMAGE_CHARS &&
        /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i.test(image))
    ) {
      clean.composerSkinImage = image
    }
  }
  if (patch.composerSkinVeil !== undefined) {
    clean.composerSkinVeil = clamp(
      patch.composerSkinVeil,
      0,
      90,
      DEFAULTS.composerSkinVeil
    )
  }
  // `null` restores the defaults; an object merges key by key with the
  // current configuration so the panel can patch one slider at a time.
  if (patch.metal === null) {
    clean.metal = { ...METAL_DEFAULTS }
  } else if (patch.metal && typeof patch.metal === 'object') {
    clean.metal = sanitizeMetalConfig(patch.metal, metalFallback)
  }

  return clean
}

function sanitizeObserverDiagnostics(value: unknown): ComposerObserverDiagnostics | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  return {
    version: typeof raw.version === 'number' ? raw.version : 0,
    bound: raw.bound === true,
    scoped: raw.scoped === true,
    container: typeof raw.container === 'string' ? raw.container : null,
    containerFallback: raw.containerFallback === true,
    editorFallback: raw.editorFallback === true,
    typing: raw.typing === true,
    idle: raw.idle === true,
    lastSyncAt: typeof raw.lastSyncAt === 'number' ? raw.lastSyncAt : null,
    lastReason: typeof raw.lastReason === 'string' ? raw.lastReason : null
  }
}

function sanitizeSelectorDiagnostics(value: unknown): SelectorDiagnostics | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  return {
    checkedAt: typeof raw.checkedAt === 'number' ? raw.checkedAt : 0,
    editor: raw.editor === true,
    editorFallback: raw.editorFallback === true,
    transcript: raw.transcript === true,
    transcriptFallback: raw.transcriptFallback === true,
    userMessage: raw.userMessage === true,
    worktreeCard: raw.worktreeCard === true,
    working: raw.working === true,
    statusGlyph: raw.statusGlyph === true,
    style: raw.style === true,
    observer: sanitizeObserverDiagnostics(raw.observer),
    missing: Array.isArray(raw.missing)
      ? raw.missing.filter((item): item is string => typeof item === 'string').slice(0, 20)
      : []
  }
}

function sanitizeDiagnostics(value: unknown): UiStatusDiagnostics | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Record<string, unknown>
  if (!Object.prototype.hasOwnProperty.call(raw, 'selectors')) return undefined
  return { selectors: sanitizeSelectorDiagnostics(raw.selectors) }
}

export function readUiConfig(env: NodeJS.ProcessEnv = process.env): UiConfig {
  try {
    const raw = JSON.parse(readFileSync(uiConfigPath(env), 'utf8')) as Partial<UiConfig>
    const clean = sanitizePatch(raw)
    return {
      ...DEFAULTS,
      ...clean,
      // Never hand out the shared defaults object: a caller mutating the
      // returned config must not change every later read.
      metal: { ...METAL_DEFAULTS, ...(clean.metal ?? {}) },
      version: 1,
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0
    }
  } catch {
    return { ...DEFAULTS, metal: { ...METAL_DEFAULTS } }
  }
}

export function writeUiConfig(
  patch: UiPatch,
  env: NodeJS.ProcessEnv = process.env
): UiConfig {
  ensureDir(powertoolsDataDir(env))
  const current = readUiConfig(env)
  const clean = sanitizePatch(patch, current.metal)
  const next: UiConfig = {
    ...current,
    ...clean,
    metal:
      clean.metal === undefined
        ? current.metal
        : sanitizeMetalConfig(clean.metal, current.metal),
    version: 1,
    updatedAt: Date.now()
  }
  writeFileSync(uiConfigPath(env), `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  return next
}

export function readUiStatus(env: NodeJS.ProcessEnv = process.env): UiStatus {
  try {
    const raw = JSON.parse(readFileSync(uiStatusPath(env), 'utf8')) as Partial<UiStatus>
    const diagnostics = sanitizeDiagnostics(raw.diagnostics)
    return {
      connected: raw.connected === true,
      appliedAt: typeof raw.appliedAt === 'number' ? raw.appliedAt : null,
      targets: typeof raw.targets === 'number' && raw.targets > 0 ? raw.targets : 0,
      error: typeof raw.error === 'string' && raw.error ? raw.error : null,
      version: typeof raw.version === 'string' ? raw.version : null,
      ...(diagnostics ? { diagnostics } : {})
    }
  } catch {
    return { connected: false, appliedAt: null, targets: 0, error: null, version: null }
  }
}

export function writeUiStatus(
  status: UiStatus,
  env: NodeJS.ProcessEnv = process.env
): void {
  ensureDir(powertoolsDataDir(env))
  writeFileSync(uiStatusPath(env), `${JSON.stringify(status, null, 2)}\n`, 'utf8')
}
