import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type {
  AppBackgroundScope,
  ApprovalEffectStyle,
  BeamDirection,
  BeamEnd,
  BeamForm,
  BeamMotion,
  BeamPalette,
  BeamQuality,
  BeamTheme,
  BubblePreset,
  ComposerBeamTrigger,
  ComposerSkinPreset,
  ComposerObserverDiagnostics,
  OrbColor,
  OrbDiagnostics,
  OrbSize,
  OrbStyle,
  SelectorDiagnostics,
  SendEffectStyle,
  SidebarBeamPalette,
  UiConfig,
  UiPatch,
  UiStatus,
  UiStatusDiagnostics
} from '../protocol'
import { METAL_DEFAULTS, sanitizeMetalConfig } from './liquid-metal'
import {
  SKIN_STUDIO_DEFAULTS,
  migrateSkinStudioConfig,
  sanitizeSkinStudioPatch,
  type SkinStudioConfig
} from './skin-studio'
import { FROST_SNOW_DEFAULTS, sanitizeFrostSnowPatch } from './frost-snow'
import {
  AMBIENT_DEFAULTS,
  migrateAmbientFromFrostSnow,
  sanitizeAmbientPatch
} from './ambient-fx'
import { CARET_GLOW_DEFAULTS, sanitizeCaretGlowPatch } from './caret-glow'
import {
  CORNER_CHARM_DEFAULTS,
  sanitizeCornerCharmPatch
} from './corner-charms'
import {
  STATUS_FX_DEFAULTS,
  cloneStatusFxMapping,
  migrateStatusFxMode,
  sanitizeStatusFxPatch
} from './status-fx'
import { resolveOrcaDataDir } from '../data/orca-db'
import { readSkinLibrary } from './skins'
import {
  QUIET_BACKGROUND_DEFAULTS,
  isQuietBackgroundPreset
} from './quiet-bg'
import {
  defaultBubbleSkinParams,
  isBubbleSkinId,
  sanitizeBubbleSkinParams
} from './bubble-skins'

const BEAM_PALETTES: BeamPalette[] = ['gemini', 'aurora', 'colorful', 'neon', 'accent', 'quota']
const BEAM_TRIGGERS: ComposerBeamTrigger[] = ['content', 'focus', 'always', 'working']
const BEAM_MOTIONS: BeamMotion[] = [
  'rotate',
  'alternate',
  'breathe',
  'wave',
  'sparkle',
  'static'
]
const BEAM_FORMS: BeamForm[] = ['wide', 'thin', 'short', 'multi']
const BEAM_QUALITIES: BeamQuality[] = ['smooth', 'glow', 'particle', 'pixel', 'mixed']
const BEAM_THEMES: BeamTheme[] = [
  'rainbow',
  'aurora',
  'ocean',
  'sunset',
  'forest',
  'cyber',
  'silver',
  'mono',
  'custom'
]
const BEAM_ENDS: BeamEnd[] = ['off', 'fade', 'sweep', 'dissipate']
const BEAM_DIRECTIONS: BeamDirection[] = ['cw', 'ccw']
/**
 * Existing `beamPalette` values map onto the closest new theme so a saved
 * config keeps rendering after the upgrade. `custom` uses the palette itself.
 */
const PALETTE_TO_THEME: Record<BeamPalette, BeamTheme> = {
  gemini: 'rainbow',
  aurora: 'aurora',
  colorful: 'rainbow',
  neon: 'cyber',
  accent: 'aurora',
  quota: 'sunset'
}
const SEND_EFFECT_STYLES: SendEffectStyle[] = ['pulse', 'sweep', 'burst']
const APPROVAL_EFFECT_STYLES: ApprovalEffectStyle[] = ['pulse', 'sweep', 'glow', 'off']
const SIDEBAR_PALETTES: SidebarBeamPalette[] = [
  'sync',
  'gemini',
  'aurora',
  'colorful',
  'neon',
  'accent'
]
const APP_BACKGROUND_SCOPES: AppBackgroundScope[] = ['both', 'chat', 'sidebar']
const BUBBLE_PRESETS: BubblePreset[] = [
  'accent',
  'slate',
  'ocean',
  'sage',
  'sand',
  'plum',
  'custom'
]
const BUBBLE_SKIN_THEMES: Array<UiConfig['bubbleSkinTheme']> = ['auto', 'dark', 'light']
const ORB_STYLES: OrbStyle[] = [
  'working',
  'searching',
  'solving',
  'listening',
  'connecting',
  'composing',
  'breathing',
  'weaving',
  'shaping'
]
const ORB_SIZES: OrbSize[] = [20, 32, 64]
const ORB_COLORS: OrbColor[] = ['coolWhite', 'silver', 'ice', 'aurora', 'rainbow', 'custom']
const SKIN_ID = /^[a-z0-9][a-z0-9-]{0,47}$/
/** Keep a custom image data URL small enough for the panel IPC and ui-config.json. */
const MAX_IMAGE_DATA_URL_CHARS = 160_000
const IMAGE_DATA_URL = /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i

const DEFAULTS: UiConfig = {
  version: 1,
  compact: true,
  userBubble: true,
  composerBeam: true,
  sendEffect: true,
  sendEffectStyle: 'pulse',
  sendEffectDuration: 460,
  approvalEffect: 'pulse',
  statusEffect: 'particle',
  statusFxMode: STATUS_FX_DEFAULTS.mode,
  statusFxMapping: cloneStatusFxMapping(),
  statusFxPosition: STATUS_FX_DEFAULTS.position,
  statusFxThickness: STATUS_FX_DEFAULTS.thickness,
  statusFxBrightness: STATUS_FX_DEFAULTS.brightness,
  statusFxSpeed: STATUS_FX_DEFAULTS.speed,
  statusFxDensity: STATUS_FX_DEFAULTS.density,
  statusFxTrail: STATUS_FX_DEFAULTS.trail,
  statusFxGlow: STATUS_FX_DEFAULTS.glow,
  statusFxColor: STATUS_FX_DEFAULTS.color,
  statusFxFps: STATUS_FX_DEFAULTS.fps,
  statusFxAnimated: STATUS_FX_DEFAULTS.animated,
  statusBarToken: true,
  statusBarUi: true,
  sidebarBeam: false, // Legacy import and persistence only.
  customCss: '',
  beamPalette: 'aurora',
  beamSpeed: 1,
  beamWidth: 2,
  beamRadius: 0,
  beamIdleFade: true,
  beamTrigger: 'focus',
  beamMotion: 'rotate',
  beamForm: 'wide',
  beamQuality: 'smooth',
  beamTheme: 'aurora',
  beamEnd: 'fade',
  beamDirection: 'cw',
  beamLength: 120,
  beamBrightness: 70,
  beamGlow: 45,
  beamTrail: 60,
  beamOpacity: 80,
  beamParticleDensity: 40,
  beamPixelSize: 2,
  beamPixelDensity: 50,
  beamFlickerRate: 2,
  beamSuccess: false,
  sidebarStyle: 'particle',
  sidebarPosition: STATUS_FX_DEFAULTS.sidebarPosition,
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
  bubbleSkin: 'off',
  bubbleSkinIntensity: 80,
  bubbleSkinOpacity: 92,
  bubbleSkinGlow: 65,
  bubbleSkinSpeed: 1,
  bubbleSkinOverflow: false,
  bubbleSkinAnimated: true,
  bubbleSkinBorder: true,
  bubbleSkinTheme: 'auto',
  bubbleSkinParams: defaultBubbleSkinParams(),
  composerSkin: false,
  composerSkinPreset: 'frosted-crystal',
  composerSkinImage: '',
  composerSkinVeil: 35,
  ...SKIN_STUDIO_DEFAULTS,
  ...FROST_SNOW_DEFAULTS,
  ...AMBIENT_DEFAULTS,
  ...CARET_GLOW_DEFAULTS,
  ...CORNER_CHARM_DEFAULTS,
  appBackground: false,
  appBackgroundScope: 'both',
  appBackgroundPreset: 'nebula',
  appBackgroundImage: '',
  appBackgroundVeil: 55,
  ...QUIET_BACKGROUND_DEFAULTS,
  orbEnabled: true,
  orbStyle: 'working',
  orbSize: 32,
  orbGravity: false,
  orbColor: 'coolWhite',
  orbCustomColor: '#dbeafe',
  orbSpeed: 1,
  orbGlow: 62,
  orbReplaceSpinner: true,
  metal: METAL_DEFAULTS,
  updatedAt: 0
}

const MAX_CUSTOM_CSS = 100_000

const DATA_DIR_NAME = 'orca-fx'
const LEGACY_DATA_DIR_NAME = 'agy-powertools'
/** Files worth keeping across the plugin-id change; transient process files are not. */
const MIGRATED_DATA_FILES = [
  'ui-config.json',
  'ui-status.json',
  'audit.jsonl',
  'audit.1.jsonl'
] as const

/**
 * Copy the old plugin data into the new `orca-fx` folder once. The injector
 * lock and relaunch marker are deliberately excluded: they describe a live
 * process, not user data, and copying a stale lock would block the new
 * injector. A failed copy falls back to defaults instead of blocking startup.
 */
function migrateLegacyDataDir(root: string): void {
  const next = join(root, DATA_DIR_NAME)
  const legacy = join(root, LEGACY_DATA_DIR_NAME)
  if (existsSync(next) || !existsSync(legacy)) return
  try {
    mkdirSync(next, { recursive: true })
    for (const name of MIGRATED_DATA_FILES) {
      const source = join(legacy, name)
      if (existsSync(source)) copyFileSync(source, join(next, name))
    }
  } catch {
    // Defaults are still usable; the next write creates a fresh directory.
  }
}

export function powertoolsDataDir(env: NodeJS.ProcessEnv = process.env): string {
  const root = resolveOrcaDataDir(env)
  migrateLegacyDataDir(root)
  return join(root, DATA_DIR_NAME)
}

export function uiConfigPath(env: NodeJS.ProcessEnv = process.env): string {
  return join(powertoolsDataDir(env), 'ui-config.json')
}

export function uiStatusPath(env: NodeJS.ProcessEnv = process.env): string {
  return join(powertoolsDataDir(env), 'ui-status.json')
}

/**
 * Live identity state written by the worker for the injector. It is separate
 * from `ui-config.json` because it changes on agent status events, not only on
 * a person's settings change.
 */
export function uiLivePath(env: NodeJS.ProcessEnv = process.env): string {
  return join(powertoolsDataDir(env), 'ui-live.json')
}

/**
 * Read-only bridge written by the injector: the agent session in the focused
 * Orca tab, plus its workspace id and timestamp. Only session metadata lives
 * here; the worker exposes it to the panel as `dashboard.focus`.
 */
export function uiFocusPath(env: NodeJS.ProcessEnv = process.env): string {
  return join(powertoolsDataDir(env), 'ui-focus.json')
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

/**
 * Empty clears the stored image. Anything else must be a small image data URL,
 * so a bad import cannot bloat ui-config.json or the panel IPC.
 */
function imageDataUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  if (value === '') return ''
  return value.length <= MAX_IMAGE_DATA_URL_CHARS && IMAGE_DATA_URL.test(value)
    ? value
    : undefined
}

/**
 * `none`, `custom`, or an id from the editable `skins.json` library. A stored
 * id that disappeared from the library falls back to the default preset.
 */
function backgroundPreset(value: unknown): string {
  const preset = typeof value === 'string' ? value.trim() : ''
  if (preset === 'none' || preset === 'custom') return preset
  if (isQuietBackgroundPreset(preset)) return preset
  const ids = new Set(readSkinLibrary().map((skin) => skin.id))
  return ids.has(preset) ? preset : DEFAULTS.appBackgroundPreset
}

/**
 * Composer skins use the same editable library as the Orca background. An id
 * that is no longer in `skins.json` falls back to the default preset instead
 * of leaving an orphan gallery card that the injector cannot paint.
 */
function composerSkinPreset(value: unknown): string {
  const preset = typeof value === 'string' ? value.trim() : ''
  if (!SKIN_ID.test(preset)) return DEFAULTS.composerSkinPreset
  if (preset === 'none' || preset === 'custom') return preset
  const ids = new Set(readSkinLibrary().map((skin) => skin.id))
  return ids.has(preset) ? preset : DEFAULTS.composerSkinPreset
}

function sanitizePatch(
  patch: UiPatch | null | undefined,
  metalFallback: UiConfig['metal'] = METAL_DEFAULTS
): UiPatch {
  const clean: UiPatch = {}
  if (!patch || typeof patch !== 'object') return clean

  for (const key of ['compact', 'userBubble', 'composerBeam', 'sendEffect', 'appBackground', 'appBackgroundMotion', 'sidebarBeam', 'statusBarToken', 'statusBarUi', 'bubbleBorder', 'beamIdleFade', 'beamSuccess', 'bubbleSkinOverflow', 'bubbleSkinAnimated', 'bubbleSkinBorder'] as const) {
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
  if (patch.beamRadius !== undefined) {
    clean.beamRadius = clamp(patch.beamRadius, 0, 48, DEFAULTS.beamRadius)
  }
  if (patch.beamTrigger !== undefined) {
    clean.beamTrigger = oneOf(patch.beamTrigger, BEAM_TRIGGERS, DEFAULTS.beamTrigger)
  }
  if (patch.beamMotion !== undefined) {
    clean.beamMotion = oneOf(patch.beamMotion, BEAM_MOTIONS, DEFAULTS.beamMotion)
  }
  if (patch.beamForm !== undefined) {
    clean.beamForm = oneOf(patch.beamForm, BEAM_FORMS, DEFAULTS.beamForm)
  }
  if (patch.beamQuality !== undefined) {
    clean.beamQuality = oneOf(patch.beamQuality, BEAM_QUALITIES, DEFAULTS.beamQuality)
  }
  if (patch.beamTheme !== undefined) {
    clean.beamTheme = oneOf(patch.beamTheme, BEAM_THEMES, DEFAULTS.beamTheme)
  }
  if (patch.beamEnd !== undefined) {
    clean.beamEnd = oneOf(patch.beamEnd, BEAM_ENDS, DEFAULTS.beamEnd)
  }
  if (patch.beamDirection !== undefined) {
    clean.beamDirection = oneOf(
      patch.beamDirection,
      BEAM_DIRECTIONS,
      DEFAULTS.beamDirection
    )
  }
  if (patch.beamLength !== undefined) {
    clean.beamLength = clamp(patch.beamLength, 12, 360, DEFAULTS.beamLength)
  }
  if (patch.beamBrightness !== undefined) {
    clean.beamBrightness = clamp(
      patch.beamBrightness,
      0,
      100,
      DEFAULTS.beamBrightness
    )
  }
  if (patch.beamGlow !== undefined) {
    clean.beamGlow = clamp(patch.beamGlow, 0, 100, DEFAULTS.beamGlow)
  }
  if (patch.beamTrail !== undefined) {
    clean.beamTrail = clamp(patch.beamTrail, 0, 100, DEFAULTS.beamTrail)
  }
  if (patch.beamOpacity !== undefined) {
    clean.beamOpacity = clamp(patch.beamOpacity, 0, 100, DEFAULTS.beamOpacity)
  }
  if (patch.beamParticleDensity !== undefined) {
    clean.beamParticleDensity = clamp(
      patch.beamParticleDensity,
      0,
      100,
      DEFAULTS.beamParticleDensity
    )
  }
  if (patch.beamPixelSize !== undefined) {
    clean.beamPixelSize = clamp(patch.beamPixelSize, 1, 3, DEFAULTS.beamPixelSize)
  }
  if (patch.beamPixelDensity !== undefined) {
    clean.beamPixelDensity = clamp(
      patch.beamPixelDensity,
      0,
      100,
      DEFAULTS.beamPixelDensity
    )
  }
  if (patch.beamFlickerRate !== undefined) {
    clean.beamFlickerRate = clamp(
      patch.beamFlickerRate,
      0,
      10,
      DEFAULTS.beamFlickerRate
    )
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
  // Status Signal FX owns the effect vocabulary, the per-state mapping and the
  // legacy sweep/glow migration. Only fields the patch named are touched.
  Object.assign(clean, sanitizeStatusFxPatch(patch))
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
  // Advanced skin: an unknown or removed id turns the decoration off instead
  // of silently painting a different skin.
  if (patch.bubbleSkin !== undefined) {
    clean.bubbleSkin = isBubbleSkinId(patch.bubbleSkin) ? patch.bubbleSkin : DEFAULTS.bubbleSkin
  }
  if (patch.bubbleSkinIntensity !== undefined) {
    clean.bubbleSkinIntensity = clamp(
      patch.bubbleSkinIntensity,
      0,
      100,
      DEFAULTS.bubbleSkinIntensity
    )
  }
  if (patch.bubbleSkinOpacity !== undefined) {
    clean.bubbleSkinOpacity = clamp(
      patch.bubbleSkinOpacity,
      0,
      100,
      DEFAULTS.bubbleSkinOpacity
    )
  }
  if (patch.bubbleSkinGlow !== undefined) {
    clean.bubbleSkinGlow = clamp(patch.bubbleSkinGlow, 0, 100, DEFAULTS.bubbleSkinGlow)
  }
  if (patch.bubbleSkinSpeed !== undefined) {
    clean.bubbleSkinSpeed = clamp(patch.bubbleSkinSpeed, 0.1, 4, DEFAULTS.bubbleSkinSpeed)
  }
  if (patch.bubbleSkinTheme !== undefined) {
    clean.bubbleSkinTheme = oneOf(
      patch.bubbleSkinTheme,
      BUBBLE_SKIN_THEMES,
      DEFAULTS.bubbleSkinTheme
    )
  }
  if (patch.bubbleSkinParams !== undefined) {
    clean.bubbleSkinParams = sanitizeBubbleSkinParams(patch.bubbleSkinParams)
  }
  if (typeof patch.composerSkin === 'boolean') {
    clean.composerSkin = patch.composerSkin
  }
  if (patch.composerSkinPreset !== undefined) {
    clean.composerSkinPreset = composerSkinPreset(patch.composerSkinPreset) as ComposerSkinPreset
  }
  if (typeof patch.composerSkinImage === 'string') {
    const image = imageDataUrl(patch.composerSkinImage)
    if (image !== undefined) clean.composerSkinImage = image
  }
  if (patch.composerSkinVeil !== undefined) {
    clean.composerSkinVeil = clamp(
      patch.composerSkinVeil,
      0,
      90,
      DEFAULTS.composerSkinVeil
    )
  }
  // The crystal controls, the shared studio controls and the three new
  // procedural materials all use flat config keys, like every other effect;
  // the sanitiser only touches the fields a patch actually named.
  Object.assign(clean, sanitizeSkinStudioPatch(patch))
  // Backward compatibility: a panel build or an old config that writes only
  // `crystalColor` / `crystalPlacement` still drives the shared studio keys
  // when the same patch did not name them explicitly.
  const studioPatch = patch as Partial<Record<keyof UiConfig, unknown>>
  if (studioPatch.crystalColor !== undefined && studioPatch.skinPrimaryColor === undefined) {
    clean.skinPrimaryColor = clean.crystalColor
  }
  if (studioPatch.crystalPlacement !== undefined && studioPatch.skinPlacement === undefined) {
    const placement = clean.crystalPlacement
    clean.skinPlacement =
      placement === 'bottom-left'
        ? 'bottom-left'
        : placement === 'top-right'
          ? 'top-right'
          : placement === 'all'
            ? 'four-corners'
            : 'diagonal'
  }
  // Frost & Snow is a standalone effect with flat config keys, like the
  // crystal controls; the sanitiser only touches the fields a patch named.
  Object.assign(clean, sanitizeFrostSnowPatch(patch))
  // Ambient FX owns one shared control set plus a per-effect profile map.
  Object.assign(clean, sanitizeAmbientPatch(patch))
  // Caret Glow uses the same flat-key pattern and one shared sanitiser.
  Object.assign(clean, sanitizeCaretGlowPatch(patch))
  // Corner Charms (输入框角饰) follows the same flat-key contract.
  Object.assign(clean, sanitizeCornerCharmPatch(patch))
  if (patch.appBackgroundScope !== undefined) {
    clean.appBackgroundScope = oneOf(
      patch.appBackgroundScope,
      APP_BACKGROUND_SCOPES,
      DEFAULTS.appBackgroundScope
    )
  }
  if (patch.appBackgroundPreset !== undefined) {
    clean.appBackgroundPreset = backgroundPreset(patch.appBackgroundPreset)
  }
  if (typeof patch.appBackgroundImage === 'string') {
    const image = imageDataUrl(patch.appBackgroundImage)
    if (image !== undefined) clean.appBackgroundImage = image
  }
  if (patch.appBackgroundVeil !== undefined) {
    clean.appBackgroundVeil = clamp(
      patch.appBackgroundVeil,
      0,
      90,
      DEFAULTS.appBackgroundVeil
    )
  }
  if (patch.appBackgroundTexture !== undefined) {
    clean.appBackgroundTexture = clamp(
      patch.appBackgroundTexture,
      0,
      100,
      DEFAULTS.appBackgroundTexture
    )
  }
  if (typeof patch.appBackgroundMotion === 'boolean') {
    clean.appBackgroundMotion = patch.appBackgroundMotion
  }
  if (typeof patch.orbEnabled === 'boolean') clean.orbEnabled = patch.orbEnabled
  if (patch.orbStyle !== undefined) {
    clean.orbStyle = oneOf(patch.orbStyle, ORB_STYLES, DEFAULTS.orbStyle)
  }
  if (patch.orbSize !== undefined) {
    const size = Number(patch.orbSize)
    clean.orbSize = (ORB_SIZES as number[]).includes(size)
      ? (size as OrbSize)
      : DEFAULTS.orbSize
  }
  if (typeof patch.orbGravity === 'boolean') clean.orbGravity = patch.orbGravity
  if (patch.orbColor !== undefined) {
    clean.orbColor = oneOf(patch.orbColor, ORB_COLORS, DEFAULTS.orbColor)
  }
  if (patch.orbCustomColor !== undefined) {
    clean.orbCustomColor =
      typeof patch.orbCustomColor === 'string' && /^#[0-9a-f]{6}$/i.test(patch.orbCustomColor)
        ? patch.orbCustomColor.toLowerCase()
        : DEFAULTS.orbCustomColor
  }
  if (patch.orbSpeed !== undefined) {
    clean.orbSpeed = clamp(patch.orbSpeed, 0.25, 2.5, DEFAULTS.orbSpeed)
  }
  if (patch.orbGlow !== undefined) {
    clean.orbGlow = clamp(patch.orbGlow, 0, 100, DEFAULTS.orbGlow)
  }
  if (typeof patch.orbReplaceSpinner === 'boolean') {
    clean.orbReplaceSpinner = patch.orbReplaceSpinner
  }
  // `null` restores the appearance defaults; an object merges key by key with
  // the current configuration so the panel can patch one slider at a time.
  // "Restore defaults" must not re-enable the effect: the master switch stays
  // whatever the person set it to.
  if (patch.metal === null) {
    clean.metal = { ...METAL_DEFAULTS, enabled: metalFallback.enabled }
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

function sanitizeOrbDiagnostics(value: unknown): OrbDiagnostics | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const number = (key: string): number =>
    typeof raw[key] === 'number' && Number.isFinite(raw[key]) ? (raw[key] as number) : 0
  // Plugin RPC answers must be plain JSON: optional diagnostics are omitted
  // rather than written as `undefined`, which the Orca bridge rejects as a
  // non-JSON value and leaves the panel unable to read ui.get/ui.status.get.
  const out: OrbDiagnostics = {
    version: number('version'),
    style: typeof raw.style === 'string' ? raw.style : 'working',
    size: number('size'),
    particles: number('particles'),
    gravity: raw.gravity === true,
    reducedMotion: raw.reducedMotion === true,
    paused: raw.paused === true,
    reason: typeof raw.reason === 'string' ? raw.reason : null,
    mount: typeof raw.mount === 'string' ? raw.mount : null,
    host: raw.host === true,
    working: raw.working === true,
    enabled: raw.enabled !== false
  }
  if (typeof raw.color === 'string') out.color = raw.color
  if (typeof raw.family === 'string') out.family = raw.family
  if (typeof raw.pool === 'number') out.pool = raw.pool
  if (typeof raw.links === 'number') out.links = raw.links
  if (typeof raw.points === 'number') out.points = raw.points
  if (typeof raw.theme === 'string') out.theme = raw.theme
  if (typeof raw.dpr === 'number') out.dpr = raw.dpr
  if (typeof raw.fpsCap === 'number') out.fpsCap = raw.fpsCap
  if (typeof raw.drawn === 'number') out.drawn = raw.drawn
  return out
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
    orb: sanitizeOrbDiagnostics(raw.orb),
    orbHost: raw.orbHost === true,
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
    const config: UiConfig = {
      ...DEFAULTS,
      ...clean,
      // Never hand out the shared defaults object: a caller mutating the
      // returned config must not change every later read.
      metal: { ...METAL_DEFAULTS, ...(clean.metal ?? {}) },
      version: 1,
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0
    }
    // Backward compatibility: a config written before `beamTheme` existed only
    // has `beamPalette`. Derive the theme from it instead of silently resetting
    // the person's colours.
    if (raw.beamTheme === undefined && typeof raw.beamPalette === 'string') {
      config.beamTheme = PALETTE_TO_THEME[raw.beamPalette as BeamPalette] ?? DEFAULTS.beamTheme
    }
    // Never hand out shared defaults arrays/objects: a caller mutating the
    // returned config must not change every later read.
    config.skinFavorites = [...config.skinFavorites]
    config.skinCustomProfiles = { ...config.skinCustomProfiles }
    config.ambientProfiles = { ...config.ambientProfiles }
    config.statusFxMapping = { ...config.statusFxMapping }
    // A pre-upgrade file only has `statusEffect` (sweep/pulse/glow/off). It
    // keeps one uniform drawing instead of jumping to the per-state defaults;
    // the mapped style and every other saved field stay intact.
    const migratedMode = migrateStatusFxMode(raw)
    if (migratedMode) config.statusFxMode = migratedMode
    // Backward compatibility: old configs only stored the crystal keys. Map
    // them onto the shared studio controls without changing the crystal look.
    const studio = migrateSkinStudioConfig(
      raw as Record<string, unknown>,
      config as unknown as SkinStudioConfig
    ) as unknown as UiConfig
    // The old `frostSnow*` block opens as the snow ambient preset. Original
    // values remain in the file; only the derived ambient view changes.
    return migrateAmbientFromFrostSnow(raw as Record<string, unknown>, studio) as unknown as UiConfig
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
      reconnecting: raw.reconnecting === true,
      appliedAt: typeof raw.appliedAt === 'number' ? raw.appliedAt : null,
      targets: typeof raw.targets === 'number' && raw.targets > 0 ? raw.targets : 0,
      error: typeof raw.error === 'string' && raw.error ? raw.error : null,
      version: typeof raw.version === 'string' ? raw.version : null,
      ...(diagnostics ? { diagnostics } : {})
    }
  } catch {
    return {
      connected: false,
      reconnecting: false,
      appliedAt: null,
      targets: 0,
      error: null,
      version: null
    }
  }
}

/**
 * Status bar text/tone for the "界面" item. Keeps the reconnecting state
 * distinct from a permanent not-connected failure.
 */
export function uiStatusBarState(
  status: UiStatus,
  zh: boolean
): { tooltip: string; tone: 'success' | 'accent' | 'neutral' } {
  if (status.connected) {
    return {
      tooltip: zh ? 'FX for Orca 界面：已连接' : 'FX for Orca UI: connected',
      tone: 'success'
    }
  }
  if (status.reconnecting) {
    return {
      tooltip: zh
        ? 'FX for Orca 界面：正在重新连接注入器…'
        : 'FX for Orca UI: reconnecting to injector…',
      tone: 'accent'
    }
  }
  return {
    tooltip: zh
      ? 'FX for Orca 界面：注入器未连接'
      : 'FX for Orca UI: injector not connected',
    tone: 'neutral'
  }
}

export function writeUiStatus(
  status: UiStatus,
  env: NodeJS.ProcessEnv = process.env
): void {
  ensureDir(powertoolsDataDir(env))
  writeFileSync(uiStatusPath(env), `${JSON.stringify(status, null, 2)}\n`, 'utf8')
}
