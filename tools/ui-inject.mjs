#!/usr/bin/env node
/**
 * Orca FX UI injector.
 *
 * Orca's plugin API cannot touch the main chat/sidebar DOM, so this standalone
 * script talks to Orca's Chromium DevTools Protocol endpoint and injects
 * `powertools-ui.css` plus any custom CSS from the plugin's UI config.
 *
 * Requirements:
 *   - Orca must be started with `--remote-debugging-port=0`, which writes
 *     `<userDataDir>/DevToolsActivePort`.
 *   - The port is localhost-only. This script never sends data anywhere.
 *
 * Usage:
 *   node ui-inject.mjs --watch        # attach, apply, watch config changes
 *   node ui-inject.mjs --once         # apply once and exit
 *   node ui-inject.mjs --remove       # remove the injected styles
 *   node ui-inject.mjs --status       # print the last injector status
 *   node ui-inject.mjs --launch       # start Orca with a debug port, then watch
 *   node ui-inject.mjs --restart      # close Orca, start it with a debug port, watch
 *
 * Only a single injector may run at a time (including the plugin's worker
 * thread). A lock file in `<userDataDir>/orca-fx` enforces this.
 *
 * `--restart` closes Orca and every agent running in it. Use it only when you
 * are ready for the current chat to end.
 *
 * The plugin's worker thread never launches Orca itself. It may relaunch Orca
 * exactly once, and only when Orca has been running for less than two minutes
 * (a cold start), has no debug port, and no recent attempt is recorded. That
 * closes the just-started window so the next launch carries the debug port;
 * a long-running Orca is never restarted automatically.
 */
import { execFileSync, spawn } from 'node:child_process'
import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  utimesSync,
  watchFile,
  writeFileSync
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parentPort, threadId, workerData } from 'node:worker_threads'
import {
  buildOrbDisposeSource,
  buildOrbSource,
  orbEnabled
} from './thinking-orb-runtime.mjs'
import {
  PROCEDURAL_SKINS,
  buildSkinStudioDisposeSource,
  buildSkinStudioSource,
  proceduralSkinEnabled,
  readSkinStudioEngine,
  skinStudioConfigFromUi
} from './skin-studio-runtime.mjs'
import {
  buildFrostSnowDisposeSource,
  buildFrostSnowSource,
  frostSnowConfigFromUi,
  frostSnowEnabled,
  readFrostSnowEngine
} from './frost-snow-runtime.mjs'
import {
  buildCaretGlowDisposeSource,
  buildCaretGlowSource,
  caretGlowConfigFromUi,
  caretGlowEnabled,
  readCaretGlowEngine
} from './caret-glow-runtime.mjs'
import {
  ambientUiSettings,
  buildAmbientDisposeSource,
  buildAmbientRestoreSource,
  buildAmbientSource,
  ambientFxEnabled,
  readAmbientEngine
} from './ambient-fx-runtime.mjs'
// The runtime is self-contained (materials, defaults, shader). Importing it
// for its side effect gives this Node script the same normalisation the page
// uses, without depending on TypeScript type stripping.
import '../panels/dashboard/liquid-metal.js'
// The agent palette is the same classic script the panel loads. Importing it
// here keeps the known-agent map in one place instead of copying it.
import '../panels/dashboard/agent-palette.js'

const metalRuntimeApi = globalThis.OrcaLiquidMetal
const agentPaletteApi = globalThis.OrcaFxAgentPalette

const SCRIPT_PATH = fileURLToPath(import.meta.url)
const HERE = dirname(SCRIPT_PATH)
const CSS_PATH = join(HERE, 'powertools-ui.css')
const SKINS_PATH = join(HERE, '..', 'skins.json')
const METAL_RUNTIME_PATH = join(HERE, '..', 'panels', 'dashboard', 'liquid-metal.js')
const METAL_RUNTIME_SOURCE = readFileSync(METAL_RUNTIME_PATH, 'utf8')
const SKIN_STUDIO_RUNTIME_SOURCE = readSkinStudioEngine()
const FROST_SNOW_RUNTIME_SOURCE = readFrostSnowEngine()
const AMBIENT_RUNTIME_SOURCE = readAmbientEngine()
const CARET_GLOW_RUNTIME_SOURCE = readCaretGlowEngine()
const IS_WORKER = workerData?.mode === 'worker'
const DEFAULT_CONFIG = {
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
  crystalColor: '#bfe4f2',
  crystalDensity: 55,
  crystalOpacity: 62,
  crystalReach: 52,
  crystalGrain: 45,
  crystalComplexity: 58,
  crystalPlacement: 'diagonal',
  crystalMode: 'static',
  crystalSize: 50,
  crystalRefraction: 55,
  skinPrimaryColor: '#bfe4f2',
  skinSecondaryColor: '#8b7cf6',
  skinBackgroundOpacity: 62,
  skinMaterialStrength: 60,
  skinTextureDensity: 55,
  skinBorderWidth: 1.5,
  skinCornerRadius: 0,
  skinDecorationCoverage: 55,
  skinGlow: 45,
  skinPlacement: 'diagonal',
  skinMotion: 'flow',
  skinTrigger: 'always',
  skinFavorites: [],
  skinCustomProfiles: {},
  auroraBandCount: 5,
  auroraFlowSpeed: 35,
  auroraColorBlend: 70,
  auroraWaveAmplitude: 45,
  metalSkinRoughness: 30,
  metalSkinReflection: 78,
  metalSkinDispersion: 24,
  metalSkinDeform: 40,
  pixelNeonSize: 8,
  pixelNeonDensity: 55,
  pixelNeonFlicker: 2,
  pixelNeonDecoration: 'none',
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
  frostSnowTrigger: 'content',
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
  ambientProfiles: {},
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
  caretGlowSmoothing: 55,
  appBackground: false,
  appBackgroundScope: 'both',
  appBackgroundPreset: 'aurora',
  appBackgroundImage: '',
  appBackgroundVeil: 55,
  orbEnabled: true,
  orbStyle: 'working',
  orbSize: 32,
  orbGravity: false,
  orbColor: 'coolWhite',
  orbCustomColor: '#dbeafe',
  orbSpeed: 1,
  orbGlow: 62,
  orbReplaceSpinner: true,
  metal: { ...metalRuntimeApi.DEFAULTS },
  updatedAt: 0
}

function defaultUserDataDir() {
  if (process.env.ORCA_USER_DATA_PATH) return process.env.ORCA_USER_DATA_PATH
  switch (process.platform) {
    case 'win32':
      return join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'orca')
    case 'darwin':
      return join(homedir(), 'Library', 'Application Support', 'orca')
    default:
      return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'orca')
  }
}

const USER_DATA_DIR = defaultUserDataDir()
const DATA_DIR_NAME = 'orca-fx'
const LEGACY_DATA_DIR = join(USER_DATA_DIR, 'agy-powertools')
const DATA_DIR = join(USER_DATA_DIR, DATA_DIR_NAME)
const CONFIG_PATH = join(DATA_DIR, 'ui-config.json')
const STATUS_PATH = join(DATA_DIR, 'ui-status.json')
/** Written by the worker when the active agent changes; not polled, watched. */
const LIVE_PATH = join(DATA_DIR, 'ui-live.json')
const PORT_PATH = join(USER_DATA_DIR, 'DevToolsActivePort')
const LOCK_PATH = join(DATA_DIR, 'ui-inject.lock')
const RELAUNCH_PATH = join(DATA_DIR, 'ui-relaunch.json')

/**
 * One-time copy from the old plugin data folder. Do not copy the lock or
 * relaunch marker: they belong to the previous process and would block the
 * new injector.
 */
function migrateLegacyDataDir() {
  if (existsSync(DATA_DIR) || !existsSync(LEGACY_DATA_DIR)) return
  try {
    mkdirSync(DATA_DIR, { recursive: true })
    for (const name of [
      'ui-config.json',
      'ui-status.json',
      'audit.jsonl',
      'audit.1.jsonl'
    ]) {
      const source = join(LEGACY_DATA_DIR, name)
      if (existsSync(source)) copyFileSync(source, join(DATA_DIR, name))
    }
  } catch {
    // A failed copy must not prevent the injector from starting.
  }
}

migrateLegacyDataDir()

const LOCK_STALE_MS = 45_000
const LOCK_MALFORMED_STALE_MS = 5_000
const LOCK_HEARTBEAT_MS = 10_000
/** The worker may only replace a cold-started Orca, never a session in use. */
export const AUTO_RELAUNCH_MAX_AGE_MS = 120_000
/**
 * A process launched by Orca's updater (`--updated`) is still fresh work at
 * startup; allow a little extra time for the plugin host to come up, but keep
 * the window bounded so a long-running session is never killed.
 */
export const AUTO_RELAUNCH_UPDATED_MAX_AGE_MS = 180_000
/** One attempted relaunch per window, even across plugin reloads. */
export const AUTO_RELAUNCH_COOLDOWN_MS = 10 * 60_000
/** Do not run the PowerShell process probe on every reconnect tick. */
export const AUTO_RELAUNCH_PROBE_INTERVAL_MS = 5_000
export const OBSERVER_DEBOUNCE_MS = 90
export const OBSERVER_IDLE_MS = 1200
export const OBSERVER_DISCOVERY_MS = 1500

let lockToken = null
let lockHeartbeat = null
let lockError = null
let shutdownRequested = false
let autoRelaunchRequested = false
let lastRelaunchProbe = null
let lastRelaunchLogKey = ''
let lastRelaunchLogAt = 0

const log = (...args) => console.log('[powertools-ui]', ...args)

function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return fallback
  }
}

/**
 * Pure gate for the worker's one automatic relaunch. Kept separate from the
 * OS probes so the policy can be tested without starting or stopping Orca.
 *
 * `ageMs` is how long the main Orca process has been running. Only a cold
 * start (or a freshly updated process within the bounded update window)
 * qualifies, and a recent marker blocks a retry loop even if Orca is reloaded
 * with a different process id. When the process command line still carries
 * `--remote-debugging-port`, the port is merely starting up: never relaunch.
 */
export function autoRelaunchDecision({
  isWorker,
  pid,
  ageMs,
  marker,
  now = Date.now(),
  maxAgeMs = AUTO_RELAUNCH_MAX_AGE_MS,
  updatedMaxAgeMs = AUTO_RELAUNCH_UPDATED_MAX_AGE_MS,
  cooldownMs = AUTO_RELAUNCH_COOLDOWN_MS,
  hasDebugPortFlag = null,
  updated = false
}) {
  if (!isWorker) return { ok: false, reason: 'not-worker' }
  if (hasDebugPortFlag === true) return { ok: false, reason: 'has-debug-flag' }
  if (!Number.isInteger(pid) || pid <= 0) return { ok: false, reason: 'no-process' }
  if (!Number.isFinite(ageMs) || ageMs < 0) return { ok: false, reason: 'unknown-age' }
  const limit = updated === true ? Math.max(maxAgeMs, updatedMaxAgeMs) : maxAgeMs
  if (ageMs > limit) return { ok: false, reason: 'not-cold-start' }
  const attemptedAt = Number(marker?.attemptedAt)
  if (Number.isFinite(attemptedAt) && attemptedAt > 0 && now - attemptedAt < cooldownMs) {
    return { ok: false, reason: 'cooldown' }
  }
  return { ok: true, reason: updated === true ? 'updated-cold-start' : 'cold-start' }
}

/**
 * Parse the single line written by the Windows process probe:
 * `<pid> <ageMs> <hasDebugPortFlag:1|0|?> <updated:1|0|?>`.
 */
export function parseOrcaProcessInfoOutput(output) {
  const [pidText, ageText, flagText, updatedText] = String(output ?? '')
    .trim()
    .split(/\s+/)
  const pid = Number(pidText)
  const ageMs = Number(ageText)
  if (!Number.isInteger(pid) || pid <= 0 || !Number.isFinite(ageMs) || ageMs < 0) {
    return null
  }
  const flag = (value) => (value === '1' ? true : value === '0' ? false : null)
  return {
    pid,
    ageMs,
    hasDebugPortFlag: flag(flagText),
    updated: updatedText === '1'
  }
}

/**
 * Translate a missing/unreachable debug port into the status the panel
 * should show. Transient states are marked `reconnecting: true`; only a
 * confirmed denial on a long-running Orca becomes a permanent failure.
 */
export function missingPortStatus({
  relaunch = null,
  port = null,
  stalePort = false,
  reconnectingMessage = null
} = {}) {
  if (relaunch?.launched) {
    return {
      reconnecting: true,
      message: relaunch.message ?? '正在重启 Orca 并等待调试端口…'
    }
  }
  if (relaunch?.reason === 'has-debug-flag') {
    return {
      reconnecting: true,
      message: stalePort
        ? `检测到 Orca 正在运行，但调试端口 ${port} 暂不可用，正在重新连接…`
        : 'Orca 正在启动调试端口，正在重新连接…'
    }
  }
  if (relaunch?.reason === 'not-cold-start' || relaunch?.reason === 'cooldown') {
    const ageSeconds = Math.round((relaunch?.info?.ageMs ?? 0) / 1000)
    const why =
      relaunch.reason === 'cooldown'
        ? '自动重启冷却中'
        : `已运行 ${ageSeconds} 秒，超过自动重启窗口`
    return {
      reconnecting: false,
      message: `Orca 正在运行但没有调试端口（${why}）。请退出 Orca 后使用带 --remote-debugging-port=0 的快捷方式启动。`
    }
  }
  return {
    reconnecting: true,
    message:
      reconnectingMessage ??
      (stalePort
        ? `调试端口 ${port} 已失效，正在等待 Orca 重新写入端口…`
        : '未检测到调试端口，正在等待 Orca 暴露调试端口…')
  }
}

function readRelaunchMarker() {
  return readJson(RELAUNCH_PATH, null)
}

function writeRelaunchMarker(entry) {
  try {
    mkdirSync(DATA_DIR, { recursive: true })
    writeFileSync(RELAUNCH_PATH, `${JSON.stringify(entry, null, 2)}\n`, 'utf8')
  } catch (error) {
    log(
      '写入自动重启标记失败：',
      error instanceof Error ? error.message : String(error)
    )
  }
}

/** Main Orca process id, age and launch flags, read from Windows' process table. */
function mainOrcaProcessInfo() {
  if (process.platform !== 'win32') return null
  try {
    const script = [
      `$p = Get-Process -Name Orca -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1`,
      `if ($p) { $id = $p.Id; $start = $p.StartTime; $cmd = (Get-CimInstance Win32_Process -Filter "ProcessId=$id" -ErrorAction SilentlyContinue).CommandLine } else { $q = Get-CimInstance Win32_Process -Filter "Name='Orca.exe'" | Where-Object { $_.CommandLine -notmatch '--type=' -and $_.CommandLine -notmatch '--user-data-dir=' -and $_.CommandLine -notmatch '--max-semi-space-size' -and $_.CommandLine -notmatch '\\.js' } | Sort-Object CreationDate -Descending | Select-Object -First 1; if ($q) { $id = $q.ProcessId; $start = $q.CreationDate; $cmd = $q.CommandLine } }`,
      `if ($id) { $age = [int64]((Get-Date) - $start).TotalMilliseconds; $flag = '?'; $upd = '?'; if ($cmd) { if ($cmd -match '--remote-debugging-port(?:=|\\s|$)') { $flag = '1' } else { $flag = '0' }; if ($cmd -match '(?:^|\\s)--updated(?:\\s|$)') { $upd = '1' } else { $upd = '0' } }; Write-Output ("{0} {1} {2} {3}" -f $id, $age, $flag, $upd) }`
    ].join('; ')
    const output = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { encoding: 'utf8', windowsHide: true, timeout: 8000 }
    ).trim()
    return parseOrcaProcessInfoOutput(output)
  } catch {
    return null
  }
}

function readConfig() {
  const source = readJson(CONFIG_PATH, {})
  const raw = typeof source === 'object' && source ? source : {}
  const config = { ...DEFAULT_CONFIG, ...raw, version: 1 }
  // Backward compatibility: a config written before `beamTheme` existed only
  // has `beamPalette`. Mirror src/ui/config.ts so the injector and the panel
  // agree on the rendered theme without rewriting the file.
  if (raw.beamTheme === undefined && typeof raw.beamPalette === 'string') {
    config.beamTheme = PALETTE_TO_THEME[raw.beamPalette] ?? config.beamTheme
  }
  return config
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i
const AGENT_ID = /^[a-z0-9][a-z0-9-]{0,47}$/i

function agentSlug(value) {
  const text = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return text.slice(0, 48)
}

/**
 * The worker's `ui-live.json` names the active agent and both theme variants.
 * Anything malformed or missing becomes "no tint"; the injector never invents
 * an agent. Older files without the computed accents fall back to the shared
 * palette (same classic script the panel loads).
 */
function readLive() {
  const source = readJson(LIVE_PATH, {})
  const raw = typeof source === 'object' && source ? source : {}
  const label =
    typeof raw.activeAgent === 'string' && raw.activeAgent.trim()
      ? raw.activeAgent.trim()
      : null
  if (!label) {
    return {
      agent: null,
      label: null,
      accent: null,
      accentLight: null,
      soft: null,
      softLight: null,
      reason: typeof raw.reason === 'string' ? raw.reason : null,
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : null
    }
  }

  const declared =
    typeof raw.activeAgentId === 'string' && AGENT_ID.test(raw.activeAgentId)
      ? raw.activeAgentId.toLowerCase()
      : agentSlug(label) || 'unknown'
  const agent = declared || 'unknown'
  const fromPalette = (theme) => {
    try {
      return agentPaletteApi?.colorFor?.(label, theme) ?? null
    } catch {
      return null
    }
  }
  const softFromPalette = (theme) => {
    try {
      return agentPaletteApi?.softFor?.(label, theme) ?? null
    } catch {
      return null
    }
  }
  const accent = HEX_COLOR.test(raw.activeAccent) ? raw.activeAccent : fromPalette('dark')
  const accentLight = HEX_COLOR.test(raw.activeAccentLight)
    ? raw.activeAccentLight
    : fromPalette('light') || accent
  return {
    agent,
    label,
    accent,
    accentLight,
    soft:
      typeof raw.activeAccentSoft === 'string' && raw.activeAccentSoft
        ? raw.activeAccentSoft
        : softFromPalette('dark'),
    softLight:
      typeof raw.activeAccentLightSoft === 'string' && raw.activeAccentLightSoft
        ? raw.activeAccentLightSoft
        : softFromPalette('light') || softFromPalette('dark'),
    reason: typeof raw.reason === 'string' ? raw.reason : null,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : null
  }
}

function statusPayload({
  connected,
  appliedAt = null,
  targets = 0,
  error = null,
  selectors = null,
  reconnecting = false
}) {
  return {
    connected,
    reconnecting,
    appliedAt,
    targets,
    error,
    version: process.env.ORCA_APP_VERSION ?? null,
    diagnostics: { selectors }
  }
}

function writeStatus(status) {
  const temporary = `${STATUS_PATH}.${process.pid}.${threadId}.tmp`
  const body = `${JSON.stringify(status, null, 2)}\n`
  try {
    if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true })
    writeFileSync(temporary, body, 'utf8')
    // Atomic replace so the worker never reads a half-written status.
    renameSync(temporary, STATUS_PATH)
  } catch {
    try {
      unlinkSync(temporary)
    } catch {
      // Nothing to clean up.
    }
    try {
      // Windows can refuse the replace if a reader has the file open briefly.
      writeFileSync(STATUS_PATH, body, 'utf8')
    } catch (fallbackError) {
      log(
        '写入状态失败：',
        fallbackError instanceof Error ? fallbackError.message : String(fallbackError)
      )
    }
  }
}

function readPort() {
  try {
    const [port] = readFileSync(PORT_PATH, 'utf8').split(/\r?\n/)
    const value = Number(port)
    return Number.isInteger(value) && value > 0 ? value : null
  } catch {
    return null
  }
}

function processAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}

function readLock() {
  try {
    return JSON.parse(readFileSync(LOCK_PATH, 'utf8'))
  } catch {
    return null
  }
}

/** True while the on-disk lock still names this process/thread. */
function ownsLock() {
  if (!lockToken) return false
  return readLock()?.token === lockToken
}

function lockAgeMs() {
  try {
    return Date.now() - statSync(LOCK_PATH).mtimeMs
  } catch {
    return Number.POSITIVE_INFINITY
  }
}

function startLockHeartbeat() {
  if (lockHeartbeat) clearInterval(lockHeartbeat)
  lockHeartbeat = setInterval(() => {
    // Another instance may have taken over a stale lock; stop refreshing a
    // lock file we no longer own.
    if (lockToken && !ownsLock()) {
      clearInterval(lockHeartbeat)
      lockHeartbeat = null
      return
    }
    try {
      const now = new Date()
      utimesSync(LOCK_PATH, now, now)
    } catch {
      // The lock was removed; stale detection will let a new owner take over.
    }
  }, LOCK_HEARTBEAT_MS)
  lockHeartbeat.unref?.()
}

/**
 * Acquire the cross-process/thread single-instance lock atomically. A lock is
 * stale when its owner process is gone or its heartbeat stopped.
 */
function tryAcquireLock(role, attempt = 0) {
  if (lockToken) return true
  try {
    mkdirSync(DATA_DIR, { recursive: true })
  } catch (error) {
    lockError = `无法创建注入器数据目录：${error instanceof Error ? error.message : String(error)}`
    log(lockError)
    return false
  }

  const token = `${process.pid}:${threadId}:${Date.now()}:${Math.random().toString(16).slice(2)}`
  try {
    const fd = openSync(LOCK_PATH, 'wx', 0o600)
    try {
      writeFileSync(
        fd,
        JSON.stringify({ token, pid: process.pid, threadId, role, startedAt: Date.now() })
      )
    } finally {
      closeSync(fd)
    }
    lockToken = token
    lockError = null
    startLockHeartbeat()
    return true
  } catch (error) {
    if (error?.code !== 'EEXIST') {
      lockError = `无法获取注入器锁：${error instanceof Error ? error.message : String(error)}`
      log(lockError)
      return false
    }
  }

  const holder = readLock()
  if (holder && holder.pid === process.pid && holder.threadId === threadId) {
    lockToken = typeof holder.token === 'string' ? holder.token : token
    startLockHeartbeat()
    return true
  }

  const validHolder =
    holder &&
    typeof holder === 'object' &&
    typeof holder.token === 'string' &&
    Number.isInteger(holder.pid) &&
    holder.pid > 0
  // A half-written/corrupt lock gets a short grace period instead of blocking
  // the new worker for the full heartbeat timeout after an update kill.
  const stale = validHolder
    ? !processAlive(holder.pid) || lockAgeMs() > LOCK_STALE_MS
    : lockAgeMs() > LOCK_MALFORMED_STALE_MS
  if (stale) {
    try {
      unlinkSync(LOCK_PATH)
    } catch {
      // Another instance may have removed it first.
    }
    if (attempt < 2) return tryAcquireLock(role, attempt + 1)
  }
  return false
}

function releaseLock() {
  if (lockHeartbeat) {
    clearInterval(lockHeartbeat)
    lockHeartbeat = null
  }
  if (!lockToken) return
  const token = lockToken
  lockToken = null
  const holder = readLock()
  if (holder && holder.token !== token && !(holder.pid === process.pid && holder.threadId === threadId)) {
    return
  }
  try {
    unlinkSync(LOCK_PATH)
  } catch {
    // Already released.
  }
}

async function ensureLock(role, wait) {
  let warned = false
  for (;;) {
    lockError = null
    if (tryAcquireLock(role)) {
      log(`已获取注入器单实例锁（${role}）`)
      return true
    }
    if (lockError) return false
    if (!wait) {
      log('另一个注入器实例正在运行，当前实例不重复注入')
      return false
    }
    if (!warned) {
      log('另一个注入器实例正在运行，等待锁释放…')
      warned = true
    }
    await new Promise((done) => setTimeout(done, 5000))
    if (shutdownRequested) return false
  }
}

async function handleWorkerDispose() {
  if (shutdownRequested) return
  shutdownRequested = true
  const heldLock = ownsLock()
  try {
    // A reload can start a newer worker before this one finishes disposing.
    // Only the lock holder may remove the styles, or the old worker would
    // strip the new worker's injection and leave the panel showing offline.
    if (!heldLock) {
      log('注入器锁已由新实例接管，跳过移除')
      return
    }
    const port = readPort()
    if (port) await removeAll(port)
  } catch (error) {
    log('停用时移除注入失败：', error instanceof Error ? error.message : String(error))
  } finally {
    if (heldLock) {
      // Even when the old Orca debug port has already vanished, leave an
      // explicit stopped status instead of a stale connected:true file.
      writeStatus(
        statusPayload({
          connected: false,
          reconnecting: false,
          appliedAt: Date.now(),
          targets: 0,
          error: null,
          selectors: null
        })
      )
    }
    releaseLock()
    process.exit(0)
  }
}

class PortUnreachableError extends Error {}

class InjectorError extends Error {
  constructor(message, { reconnecting = true } = {}) {
    super(message)
    this.reconnecting = reconnecting
  }
}

async function listPages(port) {
  let response
  try {
    response = await fetch(`http://127.0.0.1:${port}/json/list`, {
      signal: AbortSignal.timeout(2500)
    })
  } catch {
    throw new PortUnreachableError(`调试端口 ${port} 无法连接`)
  }
  if (!response.ok) throw new PortUnreachableError(`DevTools HTTP ${response.status}`)
  let targets
  try {
    targets = await response.json()
  } catch {
    throw new PortUnreachableError(`调试端口 ${port} 返回了无法解析的目标列表`)
  }
  if (!Array.isArray(targets)) {
    throw new PortUnreachableError(`调试端口 ${port} 返回了无效的目标列表`)
  }
  const seen = new Set()
  const pages = []
  for (const target of targets) {
    if (
      !target ||
      target.type !== 'page' ||
      !(
        String(target.url).includes('/renderer/index.html') ||
        String(target.title) === 'Orca'
      )
    ) {
      continue
    }
    const key = target.webSocketDebuggerUrl || target.id || target.url
    if (seen.has(key)) continue
    seen.add(key)
    pages.push(target)
  }
  return pages
}

class CdpClient {
  constructor(url, { onClose = null } = {}) {
    this.url = url
    this.seq = 0
    this.pending = new Map()
    this.closed = false
    this.closedByUs = false
    this.bootstrapAdded = false
    this.onCloseCallback = onClose
    this.ws = new WebSocket(url)
    this.ws.onmessage = (event) => this.onMessage(event)
    this.ws.onclose = () => this.onClose()
    this.ws.onerror = () => this.onClose()
  }

  onMessage(event) {
    let message
    try {
      message = JSON.parse(event.data)
    } catch {
      return
    }
    if (!message.id || !this.pending.has(message.id)) return
    const { resolve, reject } = this.pending.get(message.id)
    this.pending.delete(message.id)
    if (message.error) reject(new Error(JSON.stringify(message.error)))
    else resolve(message.result)
  }

  onClose() {
    if (this.closed) return
    this.closed = true
    for (const { reject } of this.pending.values()) reject(new Error('CDP connection closed'))
    this.pending.clear()
    if (!this.closedByUs && typeof this.onCloseCallback === 'function') {
      try {
        this.onCloseCallback(this)
      } catch {
        // A notification failure must not leave an unhandled rejection.
      }
    }
  }

  async open() {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP connect timeout')), 5000)
      this.ws.onopen = () => {
        clearTimeout(timer)
        resolve()
      }
      this.ws.onerror = () => {
        clearTimeout(timer)
        reject(new Error('CDP connect failed'))
      }
    })
    await this.send('Runtime.enable')
    await this.send('Page.enable')
  }

  send(method, params = {}) {
    if (this.closed) return Promise.reject(new Error('CDP connection closed'))
    const id = ++this.seq
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }

  close() {
    this.closedByUs = true
    try {
      this.ws.close()
    } catch {
      // Already closed.
    }
    this.onClose()
  }
}

function enabled(config) {
  return Boolean(
    config.compact ||
      config.userBubble ||
      config.composerBeam ||
      config.sendEffect ||
      config.approvalEffect !== 'off' ||
      config.statusEffect !== 'off' ||
      config.composerSkin ||
      proceduralSkinEnabled(config) ||
      frostSnowEnabled(config) ||
      ambientFxEnabled(config) ||
      caretGlowEnabled(config) ||
      config.appBackground ||
      config.sidebarBeam ||
      orbEnabled(config) ||
      config.metal?.enabled === true ||
      String(config.customCss || '').trim()
  )
}

let skinLibraryCache = null

/**
 * The editable skin library. The panel reads the same file through the
 * worker; keeping it out of this script means built-ins can be added without
 * touching the injector. The cache is keyed by the file stamp so a config
 * change after editing `skins.json` picks up the new entries.
 */
export function readSkinLibrary() {
  try {
    const stat = statSync(SKINS_PATH)
    const stamp = `${stat.mtimeMs}:${stat.size}`
    if (skinLibraryCache && skinLibraryCache.stamp === stamp) {
      return skinLibraryCache.images
    }
    const raw = JSON.parse(readFileSync(SKINS_PATH, 'utf8'))
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.skins) ? raw.skins : []
    const images = new Map()
    const seen = new Set()
    let total = 0
    for (const item of list.slice(0, 32)) {
      if (!item || typeof item !== 'object') continue
      const id = typeof item.id === 'string' ? item.id.trim() : ''
      const image = typeof item.image === 'string' ? item.image : ''
      if (
        !/^[a-z0-9][a-z0-9-]*$/.test(id) ||
        seen.has(id) ||
        !image.startsWith('data:image/') ||
        image.length > 96_000 ||
        total + image.length > 200_000
      ) {
        continue
      }
      images.set(id, image)
      seen.add(id)
      total += image.length
    }
    skinLibraryCache = { stamp, images }
    return images
  } catch {
    return skinLibraryCache?.images ?? new Map()
  }
}

/**
 * The image for the current skin. Built-in presets live in `skins.json` and
 * are data URLs too, so the renderer never fetches a plugin resource.
 */
export function resolveSkinImage(config, library = readSkinLibrary()) {
  if (!config || config.composerSkin !== true) return ''
  const preset = config.composerSkinPreset
  // The four procedural presets are drawn by a canvas overlay. Their
  // skins.json entries only supply static gallery previews, so painting one
  // onto the composer would double the effect and freeze the animation.
  if (PROCEDURAL_SKINS.includes(preset)) return ''
  if (preset === 'custom') {
    return typeof config.composerSkinImage === 'string' ? config.composerSkinImage : ''
  }
  return library.get(preset) ?? ''
}

const APP_BACKGROUND_SCOPES = ['both', 'chat', 'sidebar']

/**
 * The image for the Orca background. `none` and a missing custom image leave
 * the native surfaces untouched, so the injector never paints a bare veil.
 */
export function resolveBackgroundImage(config, library = readSkinLibrary()) {
  if (!config || config.appBackground !== true) return ''
  const preset =
    typeof config.appBackgroundPreset === 'string' ? config.appBackgroundPreset : ''
  if (preset === 'none' || preset === '') return ''
  if (preset === 'custom') {
    return typeof config.appBackgroundImage === 'string' ? config.appBackgroundImage : ''
  }
  return library.get(preset) ?? ''
}

const BEAM_PALETTES = {
  gemini: ['#4285f4', '#9b72cb', '#d96570'],
  aurora: ['#22d3ee', '#a78bfa', '#34d399'],
  colorful: ['#f43f5e', '#f59e0b', '#22c55e'],
  neon: ['#00f5ff', '#ff00e5', '#a3ff00'],
  accent: ['#7c9cff', '#c084fc', '#22d3ee'],
  quota: ['#f59e0b', '#ef4444', '#22c55e']
}

const SIDEBAR_PALETTES = {
  sync: ['#7c9cff', '#c084fc', '#22d3ee'],
  gemini: ['#4285f4', '#9b72cb', '#d96570'],
  aurora: ['#22d3ee', '#a78bfa', '#34d399'],
  colorful: ['#f43f5e', '#f59e0b', '#22c55e'],
  neon: ['#00f5ff', '#ff00e5', '#a3ff00'],
  accent: ['#7c9cff', '#c084fc', '#22d3ee']
}

const BUBBLE_PRESETS = {
  accent: '#6366f1',
  slate: '#64748b',
  ocean: '#2563eb',
  sage: '#16a34a',
  sand: '#d97706',
  plum: '#9333ea',
  custom: '#2563eb'
}

/**
 * The beam colour ramps. A theme is only colour: motion, form, quality, end
 * and trigger are resolved separately, so every combination is valid. The
 * renderer (CSS ring + canvas overlay) only consumes three stops, so every
 * theme publishes exactly three; extra stops used to be dead data.
 */
const BEAM_THEMES = {
  rainbow: ['#ff3d8b', '#ffb800', '#5cff9d'],
  aurora: ['#22d3ee', '#a78bfa', '#34d399'],
  ocean: ['#38bdf8', '#2563eb', '#14b8a6'],
  sunset: ['#fb7185', '#f59e0b', '#f472b6'],
  forest: ['#4ade80', '#16a34a', '#a3e635'],
  cyber: ['#00f5ff', '#ff00e5', '#a3ff00'],
  silver: ['#f8fafc', '#cbd5e1', '#94a3b8'],
  mono: ['#f8fafc', '#d4d4d8', '#a1a1aa'],
  custom: ['#7c9cff', '#c084fc', '#22d3ee']
}

/** Old palettes map onto the closest new theme so saved configs keep working. */
const PALETTE_TO_THEME = {
  gemini: 'rainbow',
  aurora: 'aurora',
  colorful: 'rainbow',
  neon: 'cyber',
  accent: 'aurora',
  quota: 'sunset'
}

const BEAM_MOTIONS = ['rotate', 'alternate', 'breathe', 'wave', 'sparkle', 'static']
const BEAM_FORMS = ['wide', 'thin', 'short', 'multi']
const BEAM_QUALITIES = ['smooth', 'glow', 'particle', 'pixel', 'mixed']
const BEAM_ENDS = ['off', 'fade', 'sweep', 'dissipate']
const BEAM_DIRECTIONS = ['cw', 'ccw']
const BEAM_TRIGGERS = ['content', 'focus', 'always', 'working']

function pick(value, allowed, fallback) {
  return typeof value === 'string' && allowed.includes(value) ? value : fallback
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback
}

/**
 * Resolve the decoupled beam configuration into the attributes and CSS custom
 * properties the stylesheet and the canvas overlay consume. Pure and exported
 * so the tests can cover the mapping without a browser.
 */
export function resolveBeamOptions(config = {}) {
  const motion = pick(config.beamMotion, BEAM_MOTIONS, 'rotate')
  const form = pick(config.beamForm, BEAM_FORMS, 'wide')
  const quality = pick(config.beamQuality, BEAM_QUALITIES, 'smooth')
  const end = pick(config.beamEnd, BEAM_ENDS, 'fade')
  const direction = pick(config.beamDirection, BEAM_DIRECTIONS, 'cw')
  const trigger = pick(config.beamTrigger, BEAM_TRIGGERS, 'focus')

  let theme = pick(config.beamTheme, Object.keys(BEAM_THEMES), 'aurora')
  // A config saved before `beamTheme` existed only has `beamPalette`.
  if (typeof config.beamTheme !== 'string' && typeof config.beamPalette === 'string') {
    theme = PALETTE_TO_THEME[config.beamPalette] ?? 'aurora'
  }

  const colors =
    theme === 'custom'
      ? BEAM_PALETTES[config.beamPalette] ?? BEAM_THEMES.custom
      : BEAM_THEMES[theme] ?? BEAM_THEMES.aurora

  const speed = clampNumber(config.beamSpeed, 0.25, 2, 1)
  const width = clampNumber(config.beamWidth, 1, 4, 2)
  const length = clampNumber(config.beamLength, 12, 360, 120)
  const brightness = clampNumber(config.beamBrightness, 0, 100, 70)
  const glow = clampNumber(config.beamGlow, 0, 100, 45)
  const trail = clampNumber(config.beamTrail, 0, 100, 60)
  const opacity = clampNumber(config.beamOpacity, 0, 100, 80)
  const particleDensity = clampNumber(config.beamParticleDensity, 0, 100, 40)
  const pixelSize = clampNumber(config.beamPixelSize, 1, 3, 2)
  const pixelDensity = clampNumber(config.beamPixelDensity, 0, 100, 50)
  const flickerRate = clampNumber(config.beamFlickerRate, 0, 10, 2)

  const vars = {
    '--pt-beam-a': colors[0],
    '--pt-beam-b': colors[1] ?? colors[0],
    '--pt-beam-c': colors[2] ?? colors[0],
    '--pt-beam-speed': String(speed),
    '--pt-beam-width': `${width}px`,
    '--pt-beam-length': `${length}deg`,
    // Brightness is a filter() factor, so 0–100 maps onto 0.35–1.35.
    '--pt-beam-brightness': (0.35 + (brightness / 100) * 1).toFixed(2),
    '--pt-beam-glow': String(glow),
    '--pt-beam-trail': String(trail),
    '--pt-beam-opacity': (opacity / 100).toFixed(2),
    '--pt-beam-particle-density': String(particleDensity),
    '--pt-beam-pixel-size': `${pixelSize}px`,
    '--pt-beam-pixel-density': String(pixelDensity),
    '--pt-beam-flicker-rate': String(flickerRate)
  }

  const attrs = {
    powertoolsBeamMotion: motion,
    powertoolsBeamForm: form,
    powertoolsBeamQuality: quality,
    powertoolsBeamTheme: theme,
    powertoolsBeamEnd: end,
    powertoolsBeamDirection: direction,
    powertoolsBeamTrigger: trigger,
    powertoolsBeamSuccess: config.beamSuccess === true ? 'on' : 'off'
  }

  return {
    motion,
    form,
    quality,
    theme,
    end,
    direction,
    trigger,
    colors,
    speed,
    width,
    length,
    brightness,
    glow,
    trail,
    opacity,
    particleDensity,
    pixelSize,
    pixelDensity,
    flickerRate,
    success: config.beamSuccess === true,
    vars,
    attrs
  }
}


const CSS_VARS = [
  '--pt-compact-font-size',
  '--pt-compact-line-height',
  '--pt-compact-font-weight',
  '--pt-compact-code-font-size',
  '--pt-compact-gap',
  '--pt-compact-paragraph-gap',
  '--pt-bubble-color',
  '--pt-bubble-opacity',
  '--pt-bubble-border',
  '--pt-bubble-text',
  '--pt-beam-a',
  '--pt-beam-b',
  '--pt-beam-c',
  '--pt-beam-speed',
  '--pt-beam-width',
  '--pt-beam-length',
  '--pt-beam-brightness',
  '--pt-beam-glow',
  '--pt-beam-trail',
  '--pt-beam-opacity',
  '--pt-beam-particle-density',
  '--pt-beam-pixel-size',
  '--pt-beam-pixel-density',
  '--pt-beam-flicker-rate',
  '--pt-send-duration',
  '--pt-sidebar-a',
  '--pt-sidebar-b',
  '--pt-sidebar-c',
  '--pt-skin-image',
  '--pt-skin-veil',
  '--pt-bg-image',
  '--pt-bg-veil'
]

/** Published by the active-agent tint, not by ui-config.json. */
const AGENT_VARS = ['--pt-agent-accent', '--pt-agent-accent-soft']

function isLightColor(hex) {
  const value = String(hex || '').replace('#', '')
  if (value.length !== 6) return false
  const r = parseInt(value.slice(0, 2), 16)
  const g = parseInt(value.slice(2, 4), 16)
  const b = parseInt(value.slice(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000 > 150
}

/**
 * Composer observer. The MutationObserver is scoped to the composer container
 * instead of the whole document. Updates are debounced, the idle fade timer is
 * preserved, and a light discovery interval re-scopes if Orca replaces the
 * composer while the app is running.
 */
export const COMPOSER_OBSERVER_SOURCE = `(() => {
  const VERSION = 2;
  const DEBOUNCE_MS = ${OBSERVER_DEBOUNCE_MS};
  const IDLE_MS = ${OBSERVER_IDLE_MS};
  const DISCOVERY_MS = ${OBSERVER_DISCOVERY_MS};
  const EDITOR_SELECTORS = ['[data-native-chat-prompt-editor="true"]', '[data-native-chat-prompt-editor]'];
  const CONTAINER_SELECTORS = '[data-native-chat-composer], [data-composer], form';
  const EVENTS = ['input', 'keyup', 'keydown', 'paste', 'cut', 'compositionend', 'focusin', 'focusout'];
  const existing = window.__powertoolsComposerObserver;
  if (existing && existing.version === VERSION) {
    existing.sync();
    return;
  }
  existing?.dispose?.();

  const root = document.documentElement;
  let boundEditor = null;
  let boundContainer = null;
  let observer = null;
  let scheduled = false;
  let debounceTimer = 0;
  let idleTimer = 0;
  let discoveryTimer = 0;
  let lastSyncAt = 0;
  let lastReason = 'init';
  let editorFallback = false;
  let containerFallback = false;

  const clean = (value) =>
    String(value || '').replace(/[\\u200b\\u200c\\u200d\\ufeff]/g, '').trim();

  const findEditor = () => {
    for (let index = 0; index < EDITOR_SELECTORS.length; index += 1) {
      const el = document.querySelector(EDITOR_SELECTORS[index]);
      if (el) return { el, fallback: index > 0 };
    }
    return null;
  };

  const findContainer = (editor) => {
    const explicit = editor.closest(CONTAINER_SELECTORS);
    if (explicit) return { el: explicit, fallback: false };
    let node = editor.parentElement;
    for (let depth = 0; node && depth < 4 && node !== document.body; depth += 1) {
      if (node.matches('form, [role="form"]')) return { el: node, fallback: true };
      node = node.parentElement;
    }
    return { el: editor.parentElement || editor, fallback: true };
  };

  const describe = (el) => {
    if (!el) return null;
    const name = el.tagName ? el.tagName.toLowerCase() : 'node';
    if (el.matches && el.matches('[data-native-chat-composer]')) return name + '[data-native-chat-composer]';
    if (el.matches && el.matches('[data-composer]')) return name + '[data-composer]';
    if (el.tagName === 'FORM') return 'form';
    return name;
  };

  function unbind() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (boundContainer) {
      for (const name of EVENTS) boundContainer.removeEventListener(name, onEvent, true);
    }
    boundEditor = null;
    boundContainer = null;
    containerFallback = false;
  }

  function sync(reason) {
    lastReason = reason || lastReason;
    const found = findEditor();
    if (!found) {
      if (boundEditor) unbind();
      editorFallback = false;
      root.dataset.powertoolsComposerTyping = 'off';
      delete root.dataset.powertoolsComposerIdle;
      lastSyncAt = Date.now();
      return;
    }

    editorFallback = found.fallback;
    if (found.el !== boundEditor || !boundContainer || !boundContainer.isConnected) {
      bind(found.el);
      return;
    }

    const hasContent = Boolean(clean(found.el.textContent));
    root.dataset.powertoolsComposerTyping = hasContent ? 'on' : 'off';
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = 0;
    }
    if (hasContent) {
      delete root.dataset.powertoolsComposerIdle;
      idleTimer = setTimeout(() => {
        idleTimer = 0;
        if (root.dataset.powertoolsComposerTyping === 'on') {
          root.dataset.powertoolsComposerIdle = 'on';
        }
      }, IDLE_MS);
    } else {
      delete root.dataset.powertoolsComposerIdle;
    }
    lastSyncAt = Date.now();
  }

  function schedule(reason) {
    lastReason = reason || lastReason;
    if (scheduled) return;
    scheduled = true;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      scheduled = false;
      debounceTimer = 0;
      sync(lastReason);
    }, DEBOUNCE_MS);
  }

  function onEvent(event) {
    schedule(event.type);
  }

  function bind(editor) {
    unbind();
    const container = findContainer(editor);
    boundEditor = editor;
    boundContainer = container.el;
    containerFallback = container.fallback;
    for (const name of EVENTS) boundContainer.addEventListener(name, onEvent, true);
    observer = new MutationObserver(() => schedule('mutation'));
    // Scope the observer to the composer container, never the whole document.
    observer.observe(boundContainer, { childList: true, subtree: true, characterData: true });
    sync('bind');
  }

  function discover() {
    const found = findEditor();
    if (!found) {
      if (boundEditor) {
        unbind();
        root.dataset.powertoolsComposerTyping = 'off';
        delete root.dataset.powertoolsComposerIdle;
      }
      return;
    }
    if (found.el !== boundEditor || !boundContainer || !boundContainer.isConnected) {
      sync('discover');
    }
  }

  function diagnostics() {
    return {
      version: VERSION,
      bound: Boolean(boundEditor),
      scoped: Boolean(observer),
      container: describe(boundContainer),
      containerFallback,
      editorFallback,
      typing: root.dataset.powertoolsComposerTyping === 'on',
      idle: root.dataset.powertoolsComposerIdle === 'on',
      lastSyncAt: lastSyncAt || null,
      lastReason
    };
  }

  const api = { version: VERSION, sync: () => sync('api'), dispose, diagnostics };

  function dispose() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = 0;
    }
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = 0;
    }
    if (discoveryTimer) {
      clearInterval(discoveryTimer);
      discoveryTimer = 0;
    }
    unbind();
    scheduled = false;
    delete root.dataset.powertoolsComposerTyping;
    delete root.dataset.powertoolsComposerIdle;
    if (window.__powertoolsComposerObserver === api) delete window.__powertoolsComposerObserver;
  }

  window.__powertoolsComposerObserver = api;
  discoveryTimer = setInterval(discover, DISCOVERY_MS);
  sync('init');
})()`

/**
 * One-shot send effect. It attaches two capture listeners, detects a real
 * composer submission, and creates a short-lived overlay. Every animated
 * property is transform/opacity; the effect element is removed immediately
 * afterwards. The sweep variant uses a static gradient rotor, not a per-frame
 * custom property.
 */
export const SEND_EFFECT_SOURCE = `(() => {
  const VERSION = 1;
  const GAP_MS = 320;
  const CLEANUP_MS = 300;
  const existing = window.__powertoolsSendEffect;
  if (existing && existing.version === VERSION) {
    existing.sync();
    return;
  }
  existing?.dispose?.();

  const root = document.documentElement;
  if (root.dataset.powertoolsSendEffect !== 'on') {
    existing?.dispose?.();
    return;
  }

  const active = new WeakMap();
  const live = new Set();
  let disposed = false;

  const clean = (value) =>
    String(value || '').replace(/[\\u200b\\u200c\\u200d\\ufeff]/g, '').trim();

  const duration = () => {
    const parsed = parseFloat(getComputedStyle(root).getPropertyValue('--pt-send-duration'));
    return Number.isFinite(parsed) ? Math.min(900, Math.max(280, parsed)) : 460;
  };

  const palette = () => {
    const style = getComputedStyle(root);
    return [
      style.getPropertyValue('--pt-beam-a').trim() || '#7c9cff',
      style.getPropertyValue('--pt-beam-b').trim() || '#c084fc',
      style.getPropertyValue('--pt-beam-c').trim() || '#22d3ee'
    ];
  };

  const reducedMotion = () => {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  };

  const suggestionsOpen = () => {
    const list = document.querySelector(
      '[role="listbox"][data-focus-behavior="composer-suggestions"]'
    );
    return Boolean(list && list.getClientRects().length);
  };

  const sendButtonFor = (card) => {
    if (!card) return null;
    const buttons = card.querySelectorAll(
      'button[data-variant="composer-primary"][data-size="icon-round"]'
    );
    for (const button of buttons) {
      if (!button.querySelector('[data-composer-primary-label]')) return button;
    }
    return null;
  };

  const canPlay = (editor) => {
    if (!editor || !editor.isConnected) return false;
    if (!clean(editor.textContent)) return false;
    if (editor.closest('[data-queued-message-editor]')) return false;
    if (suggestionsOpen()) return false;
    const card = editor.closest('.native-chat-composer-card');
    if (!card) return false;
    if (card.querySelector('[data-composer-primary-label]')) return false;
    const button = sendButtonFor(card);
    if (button && button.disabled) return false;
    return true;
  };

  const anchor = (card) => {
    const button = sendButtonFor(card);
    const target = button && button.getClientRects().length ? button : card;
    const rect = target.getBoundingClientRect();
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      size: Math.max(24, Math.min(40, rect.width || 32))
    };
  };

  const createPulse = (card, ms, colors) => {
    const point = anchor(card);
    const el = document.createElement('div');
    el.className = 'pt-send-fx';
    el.setAttribute('aria-hidden', 'true');
    el.style.left = point.x + 'px';
    el.style.top = point.y + 'px';
    el.style.setProperty('--pt-send-duration', ms + 'ms');
    el.style.setProperty('--pt-send-size', point.size + 'px');
    for (let index = 0; index < 2; index += 1) {
      const ring = document.createElement('span');
      ring.className = 'pt-send-fx__ring';
      ring.style.setProperty('--pt-send-color', colors[index % colors.length]);
      ring.style.setProperty('--pt-send-delay', index * 70 + 'ms');
      el.appendChild(ring);
    }
    const core = document.createElement('span');
    core.className = 'pt-send-fx__core';
    core.style.setProperty('--pt-send-color', colors[1] || colors[0]);
    el.appendChild(core);
    document.body.appendChild(el);
    return el;
  };

  const createBurst = (card, ms, colors) => {
    const point = anchor(card);
    const el = document.createElement('div');
    el.className = 'pt-send-fx';
    el.setAttribute('aria-hidden', 'true');
    el.style.left = point.x + 'px';
    el.style.top = point.y + 'px';
    el.style.setProperty('--pt-send-duration', ms + 'ms');
    const count = 10;
    for (let index = 0; index < count; index += 1) {
      const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
      const distance = 28 + (index % 3) * 8;
      const dot = document.createElement('span');
      dot.className = 'pt-send-fx__dot';
      dot.style.setProperty('--pt-send-dx', Math.round(Math.cos(angle) * distance) + 'px');
      dot.style.setProperty('--pt-send-dy', Math.round(Math.sin(angle) * distance) + 'px');
      dot.style.setProperty('--pt-send-color', colors[index % colors.length]);
      dot.style.setProperty('--pt-send-delay', (index % 4) * 12 + 'ms');
      el.appendChild(dot);
    }
    document.body.appendChild(el);
    return el;
  };

  const createSweep = (card, ms, colors) => {
    const parent = card.parentElement;
    if (!parent) return null;
    const rect = card.getBoundingClientRect();
    const parentRect = parent.getBoundingClientRect();
    const width = 4;
    const host = document.createElement('div');
    host.className = 'pt-send-host';
    host.setAttribute('aria-hidden', 'true');
    host.style.left = (rect.left - parentRect.left - parent.clientLeft - width) + 'px';
    host.style.top = (rect.top - parentRect.top - parent.clientTop - width) + 'px';
    host.style.width = (rect.width + width * 2) + 'px';
    host.style.height = (rect.height + width * 2) + 'px';
    host.style.borderRadius = getComputedStyle(card).borderRadius;
    const rotor = document.createElement('div');
    rotor.className = 'pt-send-rotor';
    rotor.style.setProperty('--pt-send-duration', ms + 'ms');
    rotor.style.setProperty('--pt-send-a', colors[0]);
    rotor.style.setProperty('--pt-send-b', colors[1]);
    rotor.style.setProperty('--pt-send-c', colors[2]);
    host.appendChild(rotor);
    parent.insertBefore(host, card);
    return host;
  };

  const remove = (card, el) => {
    el.remove();
    live.delete(el);
    const current = active.get(card);
    if (current && current.el === el) active.delete(card);
  };

  const play = (editor, card) => {
    if (disposed || reducedMotion() || !card) return;
    const now = Date.now();
    const previous = active.get(card);
    if (previous && now - previous.at < GAP_MS) return;
    if (previous?.el) {
      previous.el.remove();
      live.delete(previous.el);
    }
    const ms = duration();
    const colors = palette();
    const requested = root.dataset.powertoolsSendEffectStyle;
    const style = requested === 'sweep' || requested === 'burst' ? requested : 'pulse';
    let el = null;
    try {
      el =
        style === 'sweep'
          ? createSweep(card, ms, colors)
          : style === 'burst'
            ? createBurst(card, ms, colors)
            : createPulse(card, ms, colors);
    } catch {
      el = null;
    }
    if (!el) return;
    active.set(card, { at: now, el });
    live.add(el);
    setTimeout(() => remove(card, el), ms + CLEANUP_MS);
  };

  const onKeyDown = (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.repeat) return;
    if (event.isComposing || event.keyCode === 229) return;
    const target = event.target;
    const editor =
      target && target.closest
        ? target.closest('[data-native-chat-prompt-editor="true"]')
        : null;
    if (!editor || !canPlay(editor)) return;
    play(editor, editor.closest('.native-chat-composer-card'));
  };

  const onClick = (event) => {
    if (event.detail > 1) return;
    const target = event.target;
    const button =
      target && target.closest
        ? target.closest('button[data-variant="composer-primary"][data-size="icon-round"]')
        : null;
    if (!button || button.disabled) return;
    if (button.closest('[data-native-chat-critical-action="stop"]')) return;
    if (button.querySelector('[data-composer-primary-label]')) return;
    const card = button.closest('.native-chat-composer-card');
    const editor = card ? card.querySelector('[data-native-chat-prompt-editor="true"]') : null;
    if (!editor || !canPlay(editor)) return;
    play(editor, card);
  };

  const api = {
    version: VERSION,
    sync() {
      if (root.dataset.powertoolsSendEffect !== 'on') dispose();
    },
    diagnostics() {
      return { bound: !disposed, active: live.size };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('click', onClick, true);
      for (const el of live) el.remove();
      live.clear();
      if (window.__powertoolsSendEffect === api) delete window.__powertoolsSendEffect;
    }
  };
  window.__powertoolsSendEffect = api;

  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('click', onClick, true);
})()`

/**
 * Canvas overlay for the particle, pixel and mixed qualities. CSS alone cannot
 * draw crisp 1–3px pixel clusters or independently-fading sparkles, so this
 * creates exactly one overlay per composer card and draws only along the
 * rounded border.
 *
 * Lifecycle: one rAF loop for every card, stopped when no card is active,
 * when the document is hidden, when the person prefers reduced motion, or when
 * the quality returns to a CSS-only value. Canvases are removed on dispose so
 * removing the injector leaves no DOM behind.
 */
export const BEAM_CANVAS_SOURCE = `(() => {
  const VERSION = 3;
  const existing = window.__powertoolsBeamCanvas;
  if (existing && existing.version === VERSION) {
    existing.sync();
    return;
  }
  existing?.dispose?.();

  const root = document.documentElement;
  const QUALITIES = ['particle', 'pixel', 'mixed'];
  const PIXEL_COLORS = ['#22d3ee', '#38bdf8', '#f8fafc', '#a78bfa', '#f472b6'];
  const TAU = Math.PI * 2;
  const states = new Map();
  let opts = {};
  let disposed = false;
  let raf = 0;
  let last = 0;
  let discoverTimer = 0;
  let anyActive = false;
  let mutationObserver = null;
  let rootObserver = null;
  let resizeObserver = null;
  let motionQuery = null;
  try {
    motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  } catch {
    motionQuery = null;
  }

  const reduced = () => {
    try {
      return motionQuery ? motionQuery.matches : false;
    } catch {
      return false;
    }
  };
  const quality = () => root.dataset.powertoolsBeamQuality || 'smooth';
  const motion = () => root.dataset.powertoolsBeamMotion || 'rotate';
  const direction = () => (root.dataset.powertoolsBeamDirection === 'ccw' ? -1 : 1);
  const enabled = () =>
    root.dataset.powertoolsComposer === 'on' && QUALITIES.indexOf(quality()) !== -1;

  /**
   * The CSS ring dims or disappears while idle; mirror the same end style so
   * the canvas does not keep a bright particle stream after the CSS beam has
   * faded. 'off' and a missing idle state keep full brightness.
   */
  const idleDim = () => {
    if (root.dataset.powertoolsComposerTyping !== 'on') return 1;
    if (root.dataset.powertoolsComposerIdle !== 'on') return 1;
    if (root.dataset.powertoolsBeamIdleFade !== 'on') return 1;
    const end = root.dataset.powertoolsBeamEnd || 'fade';
    if (end === 'fade') return 0.22;
    if (end === 'dissipate') return 0.05;
    // The CSS sweep-out animation ends at opacity 0; keep the canvas in step.
    if (end === 'sweep') return 0.05;
    return 1;
  };

  /** Read the resolved CSS custom properties once per sync, never per frame. */
  const readOptions = () => {
    let style
    try {
      style = getComputedStyle(root)
    } catch {
      return
    }
    const number = (name, fallback) => {
      const value = parseFloat(style.getPropertyValue(name))
      return Number.isFinite(value) ? value : fallback
    }
    const form = root.dataset.powertoolsBeamForm || 'wide'
    const width = number('--pt-beam-width', 2)
    const length = (number('--pt-beam-length', 120) * Math.PI) / 180
    opts = {
      colors: [
        style.getPropertyValue('--pt-beam-a').trim() || '#7c9cff',
        style.getPropertyValue('--pt-beam-b').trim() || '#c084fc',
        style.getPropertyValue('--pt-beam-c').trim() || '#22d3ee'
      ],
      form,
      speed: number('--pt-beam-speed', 1),
      length,
      // Form thin/short also change the canvas stroke, not only the CSS ring.
      renderWidth: form === 'thin' ? Math.max(1, width * 0.5) : width,
      renderLength: form === 'short' ? length * 0.45 : length,
      trail: number('--pt-beam-trail', 60) / 100,
      width,
      brightness: number('--pt-beam-brightness', 1),
      glow: number('--pt-beam-glow', 45),
      opacity: number('--pt-beam-opacity', 0.8),
      particleDensity: number('--pt-beam-particle-density', 40),
      pixelSize: Math.max(1, Math.round(number('--pt-beam-pixel-size', 2))),
      pixelDensity: number('--pt-beam-pixel-density', 50),
      flicker: number('--pt-beam-flicker-rate', 2)
    }
  };

  const triggerActive = (card) => {
    const trigger = root.dataset.powertoolsBeamTrigger || 'focus';
    if (trigger === 'always') return true;
    if (trigger === 'content') return root.dataset.powertoolsComposerTyping === 'on';
    if (trigger === 'working') {
      return Boolean(document.querySelector('[data-native-chat-working="true"]'));
    }
    const editor = card.querySelector('[data-native-chat-prompt-editor="true"]');
    // Match the CSS :focus gate exactly. document.activeElement stays set when
    // the Orca window is in the background, so it would over-draw the canvas
    // while the ring is correctly hidden.
    return Boolean(editor && editor.matches(':focus'));
  };

  const roundRect = (ctx, x, y, w, h, radius) => {
    const r = Math.max(0, Math.min(radius, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  /**
   * Walk a rounded-rect perimeter by arc length so every particle and pixel
   * sits exactly on the border, corners included. The four straight edges are
   * walked first; at() then falls through the matching quarter arc.
   */
  const makeWalker = (w, h, radius) => {
    const r = Math.max(0, Math.min(radius, w / 2, h / 2));
    const straightH = Math.max(0, w - 2 * r);
    const straightV = Math.max(0, h - 2 * r);
    const arc = (Math.PI * r) / 2;
    const total = 2 * straightH + 2 * straightV + 4 * arc;
    if (total <= 0) {
      return { total: 1, at: () => ({ x: w / 2, y: h / 2 }) };
    }
    const at = (distance) => {
      let d = ((distance % total) + total) % total;
      if (d < straightH) return { x: r + d, y: 0 };
      d -= straightH;
      if (d < arc) {
        const a = -Math.PI / 2 + d / r;
        return { x: w - r + Math.cos(a) * r, y: r + Math.sin(a) * r };
      }
      d -= arc;
      if (d < straightV) return { x: w, y: r + d };
      d -= straightV;
      if (d < arc) {
        const a = d / r;
        return { x: w - r + Math.cos(a) * r, y: h - r + Math.sin(a) * r };
      }
      d -= arc;
      if (d < straightH) return { x: w - r - d, y: h };
      d -= straightH;
      if (d < arc) {
        const a = Math.PI / 2 + d / r;
        return { x: r + Math.cos(a) * r, y: h - r + Math.sin(a) * r };
      }
      d -= arc;
      if (d < straightV) return { x: 0, y: h - r - d };
      d -= straightV;
      const a = Math.PI + d / r;
      return { x: r + Math.cos(a) * r, y: r + Math.sin(a) * r };
    };
    return { total, at };
  };

  const canvasFor = (card) => {
    let state = states.get(card);
    if (state) return state;
    const canvas = document.createElement('canvas');
    canvas.className = 'pt-beam-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.dataset.powertoolsBeamCanvas = 'on';
    document.body.appendChild(canvas);
    state = {
      canvas,
      ctx: canvas.getContext('2d'),
      width: 0,
      height: 0,
      radius: 0,
      pad: 8,
      dpr: 1,
      visible: true,
      particles: [],
      spawn: 0,
      offset: 0,
      phase: Math.random() * TAU,
      drawn: false
    };
    states.set(card, state);
    if (resizeObserver) resizeObserver.observe(card);
    syncRect(card, state);
    // Tells the stylesheet that the canvas is the pixel renderer, so it can
    // fall back to a visible CSS ring when it is not.
    root.dataset.powertoolsBeamCanvas = 'on';
    return state;
  };

  const syncRect = (card, state) => {
    const rect = card.getBoundingClientRect();
    let radius = state.radius;
    try {
      radius = parseFloat(getComputedStyle(card).borderTopLeftRadius) || 0;
    } catch {
      /* Keep the previous radius. */
    }
    const pad = 8 + (opts.glow ?? 45) * 0.16;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round((rect.width + pad * 2) * dpr));
    const height = Math.max(1, Math.round((rect.height + pad * 2) * dpr));
    state.dpr = dpr;
    state.pad = pad;
    state.radius = radius;
    state.cssWidth = rect.width;
    state.cssHeight = rect.height;
    // A collapsed composer (hidden pane, display:none) should not keep a rAF
    // loop alive just to draw off-screen pixels.
    state.visible = rect.width > 1 && rect.height > 1;
    state.canvas.style.left = rect.left - pad + 'px';
    state.canvas.style.top = rect.top - pad + 'px';
    state.canvas.style.width = rect.width + pad * 2 + 'px';
    state.canvas.style.height = rect.height + pad * 2 + 'px';
    if (state.canvas.width !== width || state.canvas.height !== height) {
      state.canvas.width = width;
      state.canvas.height = height;
    }
  };

  const clear = (state) => {
    if (!state || !state.ctx || !state.drawn) return;
    state.ctx.setTransform(1, 0, 0, 1, 0, 0);
    state.ctx.clearRect(0, 0, state.canvas.width, state.canvas.height);
    state.drawn = false;
  };

  const destroy = (card) => {
    const state = states.get(card);
    if (!state) return;
    state.canvas.remove();
    states.delete(card);
    if (resizeObserver) resizeObserver.unobserve(card);
    if (states.size === 0) delete root.dataset.powertoolsBeamCanvas;
  };

  const drawBeam = (state, time, dt) => {
    const ctx = state.ctx;
    if (!ctx) return;
    if (typeof ctx.createConicGradient !== 'function') return;
    const w = state.cssWidth;
    const h = state.cssHeight;
    const pad = state.pad;
    const qualityValue = quality();
    const motionValue = motion();
    const dir = direction();
    const dim = idleDim();
    state.offset += dt * 0.00035 * opts.speed * dir;
    let angle = state.offset * TAU;
    let alpha = opts.opacity * (qualityValue === 'particle' ? 0.5 : 1) * dim;
    if (motionValue === 'static') {
      angle = state.phase;
    } else if (motionValue === 'alternate') {
      angle = Math.sin(time * 0.0008 * opts.speed * dir + state.phase) * Math.PI;
    } else if (motionValue === 'breathe') {
      alpha *= 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(time * 0.0016 * opts.speed + state.phase));
    } else if (motionValue === 'wave') {
      alpha *= 0.7 + 0.3 * Math.sin(time * 0.002 * opts.speed * dir + state.phase);
    } else if (motionValue === 'sparkle') {
      alpha *= 0.4 + 0.6 * Math.random();
    }
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.globalCompositeOperation = 'lighter';
    if (opts.glow > 0) {
      ctx.shadowBlur = 2 + opts.glow * 0.14;
      ctx.shadowColor = opts.colors[0];
    }
    const gradient = ctx.createConicGradient(angle, pad + w / 2, pad + h / 2);
    const span = Math.max(0.05, Math.min(0.9, opts.renderLength / TAU));
    const tail = Math.min(0.35, opts.trail * span * 0.6);
    gradient.addColorStop(0, 'rgba(0,0,0,0)');
    if (opts.form === 'multi') {
      // Three bands, matching the multi CSS ring.
      const band = span / 3;
      for (let index = 0; index < 3; index += 1) {
        const start = index / 3;
        gradient.addColorStop(Math.min(0.999, start + 0.002), opts.colors[0]);
        gradient.addColorStop(
          Math.min(0.999, start + band * 0.4),
          opts.colors[1] || opts.colors[0]
        );
        gradient.addColorStop(
          Math.min(0.999, start + band * 0.8),
          opts.colors[2] || opts.colors[0]
        );
        gradient.addColorStop(Math.min(0.999, start + band), 'rgba(0,0,0,0)');
      }
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      gradient.addColorStop(0.002, opts.colors[0]);
      gradient.addColorStop(span * 0.35, opts.colors[1] || opts.colors[0]);
      gradient.addColorStop(span * 0.7, opts.colors[2] || opts.colors[0]);
      gradient.addColorStop(Math.min(0.999, span), 'rgba(0,0,0,0)');
      gradient.addColorStop(Math.min(0.999, span + tail), 'rgba(0,0,0,0)');
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
    }
    ctx.strokeStyle = gradient;
    ctx.lineWidth = Math.max(1, opts.renderWidth * 0.8);
    try {
      ctx.filter = 'brightness(' + opts.brightness.toFixed(2) + ')';
    } catch {
      /* Older Chromium: keep the default filter. */
    }
    roundRect(ctx, pad, pad, w, h, state.radius);
    ctx.stroke();
    ctx.restore();
  };

  const drawParticles = (state, time, dt) => {
    const ctx = state.ctx;
    if (!ctx) return;
    // Density 0 means no particles at all; the old floor of 8 made that
    // slider's minimum look broken.
    const max =
      opts.particleDensity <= 0 ? 0 : Math.round(8 + (opts.particleDensity / 100) * 64);
    const dim = idleDim();
    if (max === 0) {
      state.particles = [];
      return;
    }
    const walker = makeWalker(state.cssWidth, state.cssHeight, state.radius);
    state.spawn += dt * 0.001 * (max * 0.35) * (0.4 + opts.speed);
    while (state.spawn >= 1) {
      state.spawn -= 1;
      if (state.particles.length >= max) break;
      state.particles.push({
        at: Math.random() * walker.total,
        life: 0,
        max: 500 + Math.random() * 1100,
        size: 1 + Math.random() * 1.6,
        color: PIXEL_COLORS[(Math.random() * PIXEL_COLORS.length) | 0]
      });
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const keep = [];
    for (const particle of state.particles) {
      particle.life += dt;
      const progress = particle.life / particle.max;
      if (progress >= 1) continue;
      const distance = particle.at + particle.life * 0.02 * opts.speed * direction();
      const point = walker.at(distance);
      const fade = Math.sin(Math.PI * progress);
      const twinkle =
        opts.flicker > 0
          ? 0.55 + 0.45 * Math.sin(time * 0.01 * opts.flicker + particle.at)
          : 1;
      ctx.globalAlpha = Math.max(0, Math.min(1, fade * twinkle * dim));
      ctx.fillStyle = particle.color;
      ctx.fillRect(
        Math.round(state.pad + point.x - particle.size / 2),
        Math.round(state.pad + point.y - particle.size / 2),
        Math.max(1, Math.round(particle.size)),
        Math.max(1, Math.round(particle.size))
      );
      keep.push(particle);
    }
    state.particles = keep;
    ctx.restore();
  };

  const drawPixels = (state, time, dt) => {
    const ctx = state.ctx;
    if (!ctx) return;
    const density = opts.pixelDensity;
    // Density 0 means the pixel stream is off, so the quality does not paint
    // a ring of always-on blocks the slider cannot remove.
    if (density <= 0) return;
    const pixel = opts.pixelSize;
    const motionValue = motion();
    const dim = idleDim() * opts.opacity;
    const walker = makeWalker(state.cssWidth, state.cssHeight, state.radius);
    // Pixel mode is a dense matrix band, not a dotted single-pixel line.
    const spacing = Math.max(1, Math.round(3.5 - (density / 100) * 2.5));
    // Form multi reads as three repeated bands in the pixel stream too.
    const clusters =
      opts.form === 'multi' ? 3 : Math.max(1, Math.round(1 + (density / 100) * 3));
    state.offset += dt * 0.00009 * opts.speed * direction();
    // Static stays fixed around the whole frame; the other motions may travel.
    const base =
      motionValue === 'static' ? state.phase * walker.total : state.offset * walker.total;
    const colors = PIXEL_COLORS.concat(opts.colors);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const count = Math.max(1, Math.ceil(walker.total / spacing));
    const clusterSize = Math.max(4, Math.round(count / clusters));
    for (let index = 0; index < count; index += 1) {
      const distance = (base + index * spacing) % walker.total;
      const point = walker.at(distance);
      const cluster = Math.floor(index / clusterSize);
      const along = (index % clusterSize) / clusterSize;
      let brightness = 0.25 + 0.75 * Math.abs(Math.sin((along + cluster * 0.37) * TAU));
      if (motionValue === 'wave') {
        brightness *= 0.5 + 0.5 * Math.sin((index / count) * Math.PI * 4 - time * 0.003 * opts.speed);
      } else if (motionValue === 'breathe') {
        brightness *= 0.55 + 0.45 * Math.sin(time * 0.0018 * opts.speed + state.phase);
      } else if (motionValue === 'sparkle') {
        const hash = Math.sin(index * 12.9898 + Math.floor(time * 0.01 * opts.flicker) * 78.233) * 43758.5453;
        brightness *= 0.35 + 0.65 * (hash - Math.floor(hash));
      } else if (motionValue === 'alternate') {
        brightness *= 0.4 + 0.6 * Math.abs(Math.sin(time * 0.001 * opts.speed + index * 0.2));
      } else if (motionValue === 'static') {
        brightness = 0.35 + 0.65 * Math.abs(Math.sin(index * 0.7));
      } else if (opts.flicker > 0) {
        const hash = Math.sin(index * 12.9898 + Math.floor(time * 0.01 * opts.flicker) * 78.233) * 43758.5453;
        brightness *= 0.65 + 0.35 * (hash - Math.floor(hash));
      }
      if (brightness * dim < 0.18) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, brightness * dim));
      ctx.fillStyle = colors[index % colors.length];
      const rows = brightness > 0.88 ? 5 : brightness > 0.7 ? 4 : brightness > 0.5 ? 2 : 1;
      const size = pixel + (brightness > 0.85 ? 1 : 0);
      const span = (rows - 1) * size;
      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < rows; col += 1) {
          ctx.fillRect(
            Math.round(state.pad + point.x - size / 2 + col * size - span / 2),
            Math.round(state.pad + point.y - size / 2 + row * size - span / 2),
            size,
            size
          );
        }
      }
    }
    ctx.restore();
  };

  const drawCard = (card, state, time, dt) => {
    const ctx = state.ctx;
    if (!ctx) return;
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    ctx.clearRect(0, 0, state.canvas.width / state.dpr, state.canvas.height / state.dpr);
    const qualityValue = quality();
    if (qualityValue === 'particle' || qualityValue === 'mixed') {
      drawBeam(state, time, dt);
      drawParticles(state, time, dt);
    }
    if (qualityValue === 'pixel' || qualityValue === 'mixed') {
      drawPixels(state, time, dt);
    }
    state.drawn = true;
  };

  const discover = () => {
    if (disposed) return;
    if (!enabled() || reduced()) {
      for (const card of Array.from(states.keys())) destroy(card);
      return;
    }
    const cards = document.querySelectorAll('.native-chat-composer-card');
    for (const card of cards) {
      canvasFor(card);
      syncRect(card, canvasFor(card));
    }
    for (const card of Array.from(states.keys())) {
      if (!card.isConnected) destroy(card);
    }
  };

  const frame = (time) => {
    raf = 0;
    if (disposed) return;
    if (document.hidden || !enabled() || reduced()) {
      anyActive = false;
      for (const state of states.values()) clear(state);
      return;
    }
    const dt = Math.min(64, last ? time - last : 16);
    last = time;
    anyActive = false;
    for (const [card, state] of states) {
      if (!card.isConnected) {
        destroy(card);
        continue;
      }
      if (!state.visible || !triggerActive(card)) {
        clear(state);
        continue;
      }
      anyActive = true;
      drawCard(card, state, time, dt);
    }
    if (anyActive) raf = requestAnimationFrame(frame);
  };

  const ensure = () => {
    if (disposed || raf) return;
    if (!enabled() || reduced() || document.hidden) return;
    last = 0;
    raf = requestAnimationFrame(frame);
  };

  const sync = () => {
    if (disposed) return;
    readOptions();
    if (!enabled() || reduced()) {
      for (const card of Array.from(states.keys())) destroy(card);
      anyActive = false;
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      return;
    }
    discover();
    ensure();
  };

  const onScroll = () => {
    if (!enabled()) return;
    for (const [card, state] of states) {
      if (card.isConnected) syncRect(card, state);
    }
    // A card that was collapsed or off-screen may have become drawable again.
    ensure();
  };

  const onVisibility = () => {
    if (document.hidden) {
      for (const state of states.values()) clear(state);
      return;
    }
    ensure();
  };

  const scheduleDiscover = () => {
    if (discoverTimer) return;
    discoverTimer = setTimeout(() => {
      discoverTimer = 0;
      discover();
      ensure();
    }, 180);
  };

  try {
    resizeObserver =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => onScroll())
        : null;
    mutationObserver = new MutationObserver(scheduleDiscover);
    rootObserver = new MutationObserver(() => {
      // Leaving the canvas qualities (or turning the beam off) must tear the
      // overlay down at once; typing/idle/form changes only need a debounced
      // rescan so per-keystroke mutations never force a synchronous layout.
      if (!enabled()) {
        sync();
        return;
      }
      readOptions();
      scheduleDiscover();
      ensure();
    });
    rootObserver.observe(root, {
      attributes: true,
      attributeFilter: [
        'data-powertools-composer-typing',
        'data-powertools-composer-idle',
        'data-powertools-beam-quality',
        'data-powertools-beam-trigger',
        'data-powertools-beam-form',
        'data-powertools-beam-end',
        'data-powertools-beam-idle-fade'
      ]
    });
    if (motionQuery && motionQuery.addEventListener) {
      motionQuery.addEventListener('change', sync);
    }
    document.addEventListener('scroll', onScroll, true);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('focusin', scheduleDiscover, true);
    document.addEventListener('focusout', scheduleDiscover, true);
    window.addEventListener('resize', onScroll);
    // The bootstrap can run before <body> exists; attach then, not at the
    // cost of the other listeners.
    if (document.body) {
      mutationObserver.observe(document.body, { childList: true, subtree: true });
    } else {
      document.addEventListener(
        'DOMContentLoaded',
        () => {
          if (disposed || !document.body || !mutationObserver) return;
          mutationObserver.observe(document.body, { childList: true, subtree: true });
          sync();
        },
        { once: true }
      );
    }
  } catch {
    /* No DOM observers; sync() still draws a static frame. */
  }

  const api = {
    version: VERSION,
    sync,
    diagnostics() {
      return {
        canvases: states.size,
        quality: quality(),
        motion: motion(),
        form: opts.form,
        renderWidth: opts.renderWidth,
        renderLength: opts.renderLength,
        speed: opts.speed,
        trail: opts.trail,
        opacity: opts.opacity,
        particleDensity: opts.particleDensity,
        pixelSize: opts.pixelSize,
        pixelDensity: opts.pixelDensity,
        flicker: opts.flicker,
        particles: [...states.values()].reduce(
          (total, state) => total + state.particles.length,
          0
        ),
        visible: [...states.values()].filter((state) => state.visible).length,
        reduced: reduced(),
        active: anyActive
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (discoverTimer) clearTimeout(discoverTimer);
      discoverTimer = 0;
      mutationObserver?.disconnect();
      mutationObserver = null;
      rootObserver?.disconnect();
      rootObserver = null;
      resizeObserver?.disconnect();
      resizeObserver = null;
      if (motionQuery && motionQuery.removeEventListener) {
        motionQuery.removeEventListener('change', sync);
      }
      document.removeEventListener('scroll', onScroll, true);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('focusin', scheduleDiscover, true);
      document.removeEventListener('focusout', scheduleDiscover, true);
      window.removeEventListener('resize', onScroll);
      for (const card of Array.from(states.keys())) destroy(card);
      states.clear();
      delete root.dataset.powertoolsBeamCanvas;
      if (window.__powertoolsBeamCanvas === api) delete window.__powertoolsBeamCanvas;
    }
  };
  window.__powertoolsBeamCanvas = api;
  sync();
})()`

/**
 * Publishes the active-agent tint from localStorage. It reads the payload the
 * direct apply (or the bootstrap) stored, sets `data-powertools-agent` and the
 * two CSS variables on `<html>`, and re-resolves on a light/dark switch. With
 * no payload it removes everything, so the appearance falls back untouched.
 * Exported so a jsdom test can exercise the same source the renderer runs.
 */
export const AGENT_TINT_SOURCE = `(() => {
  const KEY = 'powertools-agent';
  const VARS = ['--pt-agent-accent', '--pt-agent-accent-soft'];
  const root = document.documentElement;
  let media = null;

  const read = () => {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const live = JSON.parse(raw);
      return live && typeof live === 'object' ? live : null;
    } catch {
      return null;
    }
  };

  const clear = () => {
    delete root.dataset.powertoolsAgent;
    delete root.dataset.powertoolsAgentTone;
    for (const key of VARS) root.style.removeProperty(key);
  };

  const lightTheme = () => {
    if (root.classList.contains('light')) return true;
    if (root.classList.contains('dark')) return false;
    try {
      return Boolean(
        window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches
      );
    } catch {
      return false;
    }
  };

  const apply = () => {
    const live = read();
    if (!live || !live.agent) {
      clear();
      return;
    }
    const light = lightTheme();
    root.dataset.powertoolsAgent = String(live.agent);
    root.dataset.powertoolsAgentTone = light ? 'light' : 'dark';
    root.style.setProperty(
      '--pt-agent-accent',
      light ? live.accentLight || live.accent : live.accent
    );
    root.style.setProperty(
      '--pt-agent-accent-soft',
      light ? live.softLight || live.soft : live.soft
    );
  };

  if (window.__powertoolsAgentTint) {
    window.__powertoolsAgentTint.apply();
    return;
  }

  let observer = null;
  try {
    observer = new MutationObserver(apply);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
  } catch {
    /* No class observer; a reload still replays the latest payload. */
  }
  try {
    media = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
    if (media && media.addEventListener) media.addEventListener('change', apply);
  } catch {
    media = null;
  }
  window.__powertoolsAgentTint = {
    apply,
    dispose() {
      try {
        observer?.disconnect();
      } catch {}
      observer = null;
      try {
        if (media && media.removeEventListener) media.removeEventListener('change', apply);
      } catch {}
      media = null;
      clear();
      // A later enable must be able to rebuild the observer and media listener.
      if (window.__powertoolsAgentTint === this) delete window.__powertoolsAgentTint;
    }
  };
  apply();
})()`

/**
 * Runs on every new document. The current page is updated directly; this
 * bootstrap replays the latest config after a reload. Removal clears the
 * localStorage keys, so the bootstrap becomes a no-op.
 */
const BOOTSTRAP_SOURCE = `(() => {
  try {
    const css = localStorage.getItem('powertools-ui-css');
    if (!css) return;
    const attrs = JSON.parse(localStorage.getItem('powertools-ui-attrs') || '{}');
    const vars = JSON.parse(localStorage.getItem('powertools-ui-vars') || '{}');
    const root = document.documentElement;
    for (const [key, value] of Object.entries(attrs)) root.dataset[key] = value;
    for (const [key, value] of Object.entries(vars)) root.style.setProperty(key, value);
    let style = document.getElementById('powertools-ui-style');
    if (!style) {
      style = document.createElement('style');
      style.id = 'powertools-ui-style';
      document.head.append(style);
    }
    style.textContent = css;
  } catch {
    /* localStorage can be unavailable; the direct apply still works. */
  }
})()
;${AGENT_TINT_SOURCE}
;${COMPOSER_OBSERVER_SOURCE}
;${SEND_EFFECT_SOURCE}
;${BEAM_CANVAS_SOURCE}
;${METAL_RUNTIME_SOURCE}
;${SKIN_STUDIO_RUNTIME_SOURCE}
;${FROST_SNOW_RUNTIME_SOURCE}
;${AMBIENT_RUNTIME_SOURCE}
;${CARET_GLOW_RUNTIME_SOURCE}
;(() => {
  try {
    const raw = localStorage.getItem('powertools-metal');
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.config) window.OrcaLiquidMetal?.attachOrca(parsed);
  } catch {}
})()
;(() => {
  try {
    const raw = localStorage.getItem('powertools-crystal');
    if (!raw) return;
    const settings = JSON.parse(raw);
    window.OrcaFrostedCrystal?.attach(settings);
  } catch {}
})()
;(() => {
  try {
    const raw = localStorage.getItem('powertools-frost-snow');
    if (!raw) return;
    const settings = JSON.parse(raw);
    window.OrcaFrostSnow?.attach(settings);
  } catch {}
})()
${buildAmbientRestoreSource()}
;(() => {
  try {
    const raw = localStorage.getItem('powertools-caret-glow');
    if (!raw) return;
    const settings = JSON.parse(raw);
    window.OrcaCaretGlow?.attach(settings);
  } catch {}
})()`

/**
 * Feature detection for the renderer selectors the injector relies on. The
 * result is written to `ui-status.json` so the worker can expose it through
 * `ui.get` without any panel HTML changes.
 */
export function buildDiagnosticsSource() {
  return `(() => {
    const has = (selector) => Boolean(document.querySelector(selector));
    const editor = has('[data-native-chat-prompt-editor="true"]');
    const editorFallback = !editor && has('[data-native-chat-prompt-editor]');
    const transcript = has('[data-native-chat-transcript-column]');
    const transcriptFallback = !transcript && has('[data-native-chat-transcript]');
    const userMessage = has('[data-native-chat-message-author="user"]');
    const worktreeCard = has('[data-worktree-card-surface]');
    const working = has('[data-native-chat-working="true"]');
    const statusGlyph = has('[data-status-glyph-ink="working"]');
    const style = Boolean(document.getElementById('powertools-ui-style'));
    const observer = window.__powertoolsComposerObserver;
    const orb = window.__powertoolsOrb;
    const metal =
      window.OrcaLiquidMetal && typeof window.OrcaLiquidMetal.diagnostics === 'function'
        ? window.OrcaLiquidMetal.diagnostics()
        : null;
    const missing = [];
    if (!editor && !editorFallback) missing.push('composer-editor');
    if (!transcript && !transcriptFallback) missing.push('transcript');
    if (!userMessage) missing.push('user-message');
    if (!worktreeCard) missing.push('worktree-card');
    return {
      checkedAt: Date.now(),
      editor,
      editorFallback,
      transcript,
      transcriptFallback,
      userMessage,
      worktreeCard,
      working,
      statusGlyph,
      style,
      observer: observer && typeof observer.diagnostics === 'function' ? observer.diagnostics() : null,
      orb: orb && typeof orb.diagnostics === 'function' ? orb.diagnostics() : null,
      orbHost: has('.pt-orb-host'),
      metal,
      missing
    };
  })()`
}

export function buildSource(config, live = readLive()) {
  if (!enabled(config)) {
    return `(() => {
      try {
        localStorage.removeItem('powertools-ui-css');
        localStorage.removeItem('powertools-ui-attrs');
        localStorage.removeItem('powertools-ui-vars');
        localStorage.removeItem('powertools-metal');
        localStorage.removeItem('powertools-crystal');
        localStorage.removeItem('powertools-frost-snow');
        localStorage.removeItem('powertools-ambient-fx');
        localStorage.removeItem('powertools-caret-glow');
        localStorage.removeItem('powertools-agent');
      } catch {}
      document.getElementById('powertools-ui-style')?.remove();
      window.__powertoolsComposerObserver?.dispose?.();
      window.__powertoolsSendEffect?.dispose?.();
      window.OrcaLiquidMetal?.removeOrca?.();
      window.__powertoolsBeamCanvas?.dispose?.();
      window.__powertoolsCrystal?.dispose?.();
      window.__powertoolsAgentTint?.dispose?.();
      window.__powertoolsFrostSnow?.dispose?.();
      window.__powertoolsAmbientFx?.dispose?.();
      window.__powertoolsCaretGlow?.dispose?.();
      document.querySelectorAll('.pt-send-fx, .pt-send-host, .pt-beam-canvas, .pt-crystal-canvas, .pt-frost-snow-canvas, .pt-caret-glow-canvas, .pt-ambient-canvas').forEach((el) => el.remove());
      document.querySelectorAll('.pt-skin-studio-canvas').forEach((el) => el.remove());
      ${buildOrbDisposeSource()};
      document.querySelectorAll('.pt-orb-host').forEach((el) => el.remove());
      const root = document.documentElement;
      for (const key of ['powertoolsUi','powertoolsCompact','powertoolsBubble','powertoolsComposer','powertoolsSendEffect','powertoolsSendEffectStyle','powertoolsApprovalEffect','powertoolsStatusEffect','powertoolsSkin','powertoolsCrystal','powertoolsBackground','powertoolsBackgroundScope','powertoolsSidebar','powertoolsSidebarStyle','powertoolsBeamPalette','powertoolsBeamTrigger','powertoolsBeamMotion','powertoolsBeamForm','powertoolsBeamQuality','powertoolsBeamTheme','powertoolsBeamEnd','powertoolsBeamDirection','powertoolsBeamSuccess','powertoolsBeamCanvas','powertoolsBubblePreset','powertoolsComposerTyping','powertoolsComposerIdle','powertoolsBeamIdleFade','powertoolsOrb','powertoolsOrbStyle','powertoolsOrbSpinner','powertoolsMetal','powertoolsAgent','powertoolsAgentTone','powertoolsFrostSnow','powertoolsFrostSnowMotion','powertoolsFrostSnowForm','powertoolsFrostSnowPlacement','powertoolsFrostSnowTheme','powertoolsFrostSnowTrigger','powertoolsAmbientFx','powertoolsAmbientEffect','powertoolsAmbientPlacement','powertoolsAmbientTrigger','powertoolsCaretGlow','powertoolsCaretGlowStyle','powertoolsCaretGlowTheme','powertoolsCaretGlowForm','powertoolsCaretGlowTrigger']) {
        delete root.dataset[key];
      }
      for (const key of ${JSON.stringify([...CSS_VARS, ...AGENT_VARS])}) root.style.removeProperty(key);
      return true;
    })()`
  }

  const base = readFileSync(CSS_PATH, 'utf8')
  const css = `${base}\n${String(config.customCss || '')}`
  const on = (value) => (value ? 'on' : 'off')
  const beamOptions = resolveBeamOptions(config)
  const sidebar = SIDEBAR_PALETTES[config.sidebarPalette] ?? SIDEBAR_PALETTES.sync
  const bubbleColor =
    config.bubblePreset === 'custom'
      ? config.bubbleColor
      : (BUBBLE_PRESETS[config.bubblePreset] ?? BUBBLE_PRESETS.ocean)
  const bubbleText = isLightColor(bubbleColor) ? '#111827' : '#ffffff'
  const skinImage = resolveSkinImage(config)
  const skinVeil = Math.min(90, Math.max(0, Number(config.composerSkinVeil) || 0))
  const crystalActive = proceduralSkinEnabled(config)
  const crystalSettings = skinStudioConfigFromUi(config)
  const crystalSource = crystalActive
    ? buildSkinStudioSource(config)
    : buildSkinStudioDisposeSource()
  // An old config can carry `frostSnow: true` while migration also turns on
  // the snow ambient preset. The legacy engine must then stay off, otherwise
  // the same snow would render twice. It remains available only for a config
  // written before the ambient keys existed.
  const legacyFrostActive =
    frostSnowEnabled(config) && config.ambientFx === undefined
  const frostSnowSettings = frostSnowConfigFromUi(config)
  const frostSnowSource = legacyFrostActive
    ? buildFrostSnowSource(config)
    : buildFrostSnowDisposeSource()
  const ambientActive = ambientFxEnabled(config)
  const ambientSettings = ambientUiSettings(config)
  const ambientSource = ambientActive
    ? buildAmbientSource(config)
    : buildAmbientDisposeSource()
  const caretGlowActive = caretGlowEnabled(config)
  const caretGlowSettings = caretGlowConfigFromUi(config)
  const caretGlowSource = caretGlowActive
    ? buildCaretGlowSource(config)
    : buildCaretGlowDisposeSource()
  const backgroundImage = resolveBackgroundImage(config)
  const backgroundVeil = Math.min(90, Math.max(0, Number(config.appBackgroundVeil) || 0))
  const backgroundScope = APP_BACKGROUND_SCOPES.includes(config.appBackgroundScope)
    ? config.appBackgroundScope
    : 'both'
  const sendEffectDuration = Math.min(
    900,
    Math.max(280, Number(config.sendEffectDuration) || 460)
  )
  const sendEffectStyle = ['pulse', 'sweep', 'burst'].includes(config.sendEffectStyle)
    ? config.sendEffectStyle
    : 'pulse'
  const approvalEffect = ['pulse', 'sweep', 'glow', 'off'].includes(config.approvalEffect)
    ? config.approvalEffect
    : 'pulse'
  const statusEffect = ['sweep', 'pulse', 'glow', 'off'].includes(config.statusEffect)
    ? config.statusEffect
    : 'sweep'
  const metalConfig = metalRuntimeApi.normalizeConfig(config.metal)
  const metalMaterial = metalRuntimeApi.getMaterial(metalConfig.material)
  const metalRuntime = METAL_RUNTIME_SOURCE
  const agentPayload = live?.agent
    ? {
        agent: live.agent,
        label: live.label ?? live.agent,
        accent: live.accent ?? null,
        accentLight: live.accentLight ?? live.accent ?? null,
        soft: live.soft ?? null,
        softLight: live.softLight ?? live.soft ?? null,
        updatedAt: live.updatedAt ?? null
      }
    : null
  const vars = {
    '--pt-compact-font-size': `${config.compactFontSize}px`,
    '--pt-compact-line-height': String(config.compactLineHeight),
    '--pt-compact-font-weight': String(config.compactFontWeight),
    '--pt-compact-code-font-size': `${config.compactCodeFontSize}px`,
    '--pt-compact-gap': `${config.compactGap}px`,
    '--pt-compact-paragraph-gap': `${config.compactParagraphGap}em`,
    '--pt-bubble-color': bubbleColor,
    '--pt-bubble-opacity': `${config.bubbleOpacity}%`,
    '--pt-bubble-border': config.bubbleBorder ? bubbleColor : 'transparent',
    '--pt-bubble-text': bubbleText,
    ...beamOptions.vars,
    '--pt-send-duration': `${sendEffectDuration}ms`,
    '--pt-sidebar-a': sidebar[0],
    '--pt-sidebar-b': sidebar[1],
    '--pt-sidebar-c': sidebar[2],
    '--pt-skin-image': skinImage ? `url(${JSON.stringify(skinImage)})` : 'none',
    '--pt-skin-veil': `${skinVeil}%`,
    '--pt-bg-image': backgroundImage ? `url(${JSON.stringify(backgroundImage)})` : 'none',
    '--pt-bg-veil': `${backgroundVeil}%`
  }
  const attrs = {
    powertoolsUi: 'on',
    powertoolsCompact: on(config.compact),
    powertoolsBubble: on(config.userBubble),
    powertoolsComposer: on(config.composerBeam),
    powertoolsSendEffect: on(config.sendEffect),
    powertoolsSendEffectStyle: sendEffectStyle,
    powertoolsApprovalEffect: approvalEffect,
    powertoolsStatusEffect: statusEffect,
    powertoolsSkin: on(Boolean(skinImage)),
    powertoolsCrystal: on(crystalActive),
    powertoolsFrostSnow: on(legacyFrostActive),
    powertoolsFrostSnowMotion: frostSnowSettings.motion,
    powertoolsFrostSnowForm: frostSnowSettings.form,
    powertoolsFrostSnowPlacement: frostSnowSettings.placement,
    powertoolsFrostSnowTheme: frostSnowSettings.theme,
    powertoolsFrostSnowTrigger: frostSnowSettings.trigger,
    powertoolsAmbientFx: on(ambientActive),
    powertoolsAmbientEffect: ambientSettings.ambientEffect,
    powertoolsAmbientPlacement: ambientSettings.ambientPlacement,
    powertoolsAmbientTrigger: ambientSettings.ambientTrigger,
    powertoolsCaretGlow: on(caretGlowActive),
    powertoolsCaretGlowStyle: caretGlowSettings.style,
    powertoolsCaretGlowTheme: caretGlowSettings.theme,
    powertoolsCaretGlowForm: caretGlowSettings.form,
    powertoolsCaretGlowTrigger: caretGlowSettings.trigger,
    powertoolsBackground: on(Boolean(backgroundImage)),
    powertoolsBackgroundScope: backgroundScope,
    powertoolsSidebar: on(config.sidebarBeam),
    powertoolsSidebarStyle: config.sidebarStyle,
    ...beamOptions.attrs,
    powertoolsBeamPalette: config.beamPalette,
    powertoolsBubblePreset: config.bubblePreset,
    powertoolsBeamIdleFade: on(config.beamIdleFade),
    powertoolsOrb: on(orbEnabled(config)),
    powertoolsOrbStyle: config.orbStyle ?? 'working',
    powertoolsOrbSpinner: on(orbEnabled(config) && config.orbReplaceSpinner !== false),
    powertoolsMetal: on(metalConfig.enabled)
  }
  const orbSource = orbEnabled(config) ? buildOrbSource(config) : buildOrbDisposeSource()
  return `(() => {
    try {
      localStorage.setItem('powertools-ui-css', ${JSON.stringify(css)});
      localStorage.setItem('powertools-ui-attrs', ${JSON.stringify(JSON.stringify(attrs))});
      localStorage.setItem('powertools-ui-vars', ${JSON.stringify(JSON.stringify(vars))});
      ${
        agentPayload
          ? `localStorage.setItem('powertools-agent', ${JSON.stringify(
              JSON.stringify(agentPayload)
            )});`
          : `localStorage.removeItem('powertools-agent');`
      }
    } catch {}
    const root = document.documentElement;
    for (const [key, value] of Object.entries(${JSON.stringify(attrs)})) root.dataset[key] = value;
    for (const [key, value] of Object.entries(${JSON.stringify(vars)})) root.style.setProperty(key, value);
    let style = document.getElementById('powertools-ui-style');
    if (!style) {
      style = document.createElement('style');
      style.id = 'powertools-ui-style';
      document.head.append(style);
    }
    style.textContent = ${JSON.stringify(css)};
    return true;
  })()
  ;${AGENT_TINT_SOURCE}
  ;${COMPOSER_OBSERVER_SOURCE}
  ;${SEND_EFFECT_SOURCE}
  ;${BEAM_CANVAS_SOURCE}
  ;${orbSource}
  ;${metalRuntime}
  ;(() => {
    try {
      if (${metalConfig.enabled ? 'true' : 'false'}) {
        const metal = {
          config: ${JSON.stringify(metalConfig)},
          material: ${JSON.stringify(metalMaterial)}
        };
        localStorage.setItem('powertools-metal', JSON.stringify(metal));
        window.OrcaLiquidMetal?.attachOrca(metal);
      } else {
        localStorage.removeItem('powertools-metal');
        window.OrcaLiquidMetal?.removeOrca?.();
      }
    } catch {}
  })()
  ;${crystalSource}
  ;(() => {
    try {
      if (${crystalActive ? 'true' : 'false'}) {
        localStorage.setItem('powertools-crystal', JSON.stringify(${JSON.stringify(crystalSettings)}));
      } else {
        localStorage.removeItem('powertools-crystal');
      }
    } catch {}
  })()
  ;${frostSnowSource}
  ;(() => {
    try {
      if (${legacyFrostActive ? 'true' : 'false'}) {
        localStorage.setItem('powertools-frost-snow', JSON.stringify(${JSON.stringify(frostSnowSettings)}));
      } else {
        localStorage.removeItem('powertools-frost-snow');
      }
    } catch {}
  })()
  ;${ambientSource}
  ;(() => {
    try {
      if (${ambientActive ? 'true' : 'false'}) {
        localStorage.setItem('powertools-ambient-fx', JSON.stringify(${JSON.stringify(ambientSettings)}));
      } else {
        localStorage.removeItem('powertools-ambient-fx');
      }
    } catch {}
  })()
  ;${caretGlowSource}
  ;(() => {
    try {
      if (${caretGlowActive ? 'true' : 'false'}) {
        localStorage.setItem('powertools-caret-glow', JSON.stringify(${JSON.stringify(caretGlowSettings)}));
      } else {
        localStorage.removeItem('powertools-caret-glow');
      }
    } catch {}
  })()`
}

function evaluateValue(response) {
  if (!response || typeof response !== 'object') return undefined
  const remote = response.result
  if (!remote || typeof remote !== 'object') return undefined
  return remote.value
}

async function applyToClient(client, config, live = readLive()) {
  await client.send('Runtime.evaluate', {
    expression: buildSource(config, live),
    returnByValue: true
  })
  if (enabled(config) && !client.bootstrapAdded) {
    await client
      .send('Page.addScriptToEvaluateOnNewDocument', { source: BOOTSTRAP_SOURCE })
      .then(() => {
        client.bootstrapAdded = true
      })
      .catch(() => {})
  }

  try {
    const response = await client.send('Runtime.evaluate', {
      expression: buildDiagnosticsSource(),
      returnByValue: true
    })
    return evaluateValue(response) ?? null
  } catch (error) {
    log(`功能检测失败：${error instanceof Error ? error.message : String(error)}`)
    return null
  }
}

async function connectAll(port, config, { onClientClosed = null } = {}) {
  const pages = await listPages(port)
  const clients = []
  let selectors = null
  try {
    for (const page of pages) {
      const client = new CdpClient(page.webSocketDebuggerUrl, {
        onClose: onClientClosed
      })
      try {
        await client.open()
        const diagnostics = await applyToClient(client, config)
        if (!selectors && diagnostics) selectors = diagnostics
        clients.push(client)
      } catch (error) {
        client.close()
        log(`目标 ${page.url}：${error instanceof Error ? error.message : String(error)}`)
      }
    }
  } catch (error) {
    for (const client of clients) client.close()
    throw error
  }
  return { clients, selectors }
}

async function removeAll(port) {
  try {
    const pages = await listPages(port)
    for (const page of pages) {
      const client = new CdpClient(page.webSocketDebuggerUrl)
      try {
        await client.open()
        await client.send('Runtime.evaluate', {
          expression: buildSource({
            ...DEFAULT_CONFIG,
            compact: false,
            userBubble: false,
            composerBeam: false,
            sendEffect: false,
            approvalEffect: 'off',
            statusEffect: 'off',
            sidebarBeam: false,
            composerSkin: false,
            appBackground: false,
            orbEnabled: false,
            metal: { ...metalRuntimeApi.DEFAULTS, enabled: false },
            customCss: ''
          }),
          returnByValue: true
        })
      } catch (error) {
        log(`移除 ${page.url}：${error instanceof Error ? error.message : String(error)}`)
      } finally {
        client.close()
      }
    }
  } finally {
    writeStatus(
      statusPayload({
        connected: false,
        reconnecting: false,
        appliedAt: Date.now(),
        targets: 0,
        error: null,
        selectors: null
      })
    )
  }
}

function orcaExecutable() {
  if (process.env.ORCA_EXE) return process.env.ORCA_EXE
  if (process.platform === 'win32') {
    return join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'Programs', 'orca', 'Orca.exe')
  }
  if (process.platform === 'darwin') return '/Applications/Orca.app/Contents/MacOS/Orca'
  return '/usr/bin/orca'
}

function findMainOrcaPid() {
  return mainOrcaProcessInfo()?.pid ?? null
}

function killOrca(pid) {
  log(`正在关闭 Orca（PID ${pid}）…`)
  if (process.platform === 'win32') {
    execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    process.kill(pid, 'SIGTERM')
  }
}

function spawnOrca() {
  const exe = orcaExecutable()
  if (!existsSync(exe)) throw new Error(`找不到 Orca 可执行文件：${exe}`)
  log(`正在启动 ${exe}（--remote-debugging-port=0）`)
  const child = spawn(exe, ['--remote-debugging-port=0'], {
    detached: true,
    stdio: 'ignore',
    windowsHide: false
  })
  child.unref()
}

async function waitForPort(timeoutMs = 30000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    const port = readPort()
    if (port) {
      try {
        const pages = await listPages(port)
        if (pages.length > 0) return port
      } catch {
        // Renderer not ready yet.
      }
    }
    await new Promise((done) => setTimeout(done, 300))
  }
  throw new Error(`Orca 在 ${timeoutMs}ms 内没有暴露调试端口`)
}

async function ensurePort({ restart }) {
  if (IS_WORKER) {
    throw new Error('worker 注入线程不会自动启动、重启或关闭 Orca')
  }
  const existing = readPort()
  if (existing) {
    try {
      const pages = await listPages(existing)
      if (pages.length > 0) return existing
    } catch {
      // Stale port file.
    }
  }

  const pid = findMainOrcaPid()
  if (pid && !restart) {
    throw new Error(
      'Orca 正在运行但没有调试端口。请退出 Orca 后使用 --launch，或用 --restart 关闭并重启它。'
    )
  }
  if (pid && restart) {
    killOrca(pid)
    await new Promise((done) => setTimeout(done, 1500))
  }
  try {
    unlinkSync(PORT_PATH)
  } catch {
    // No stale port file.
  }
  spawnOrca()
  return waitForPort()
}

/**
 * Spawn a detached, hidden helper that relaunches Orca with the debug port.
 * It must not be a child of Orca, or taskkill /T would kill it before it can
 * start the new instance; on Windows the helper is created through WMI.
 */
function spawnRelaunchHelper() {
  const node = process.execPath
  const inner = `$env:ELECTRON_RUN_AS_NODE='1'\n& '${node.replace(/'/g, "''")}' '${SCRIPT_PATH.replace(/'/g, "''")}' --relaunch-only`

  if (process.platform === 'win32') {
    const encoded = Buffer.from(inner, 'utf16le').toString('base64')
    const ps = [
      `$cmd = "powershell.exe -NoProfile -WindowStyle Hidden -EncodedCommand ${encoded}"`,
      'Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd } | Out-Null'
    ].join('; ')
    execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], {
      stdio: 'ignore',
      windowsHide: true
    })
    return
  }

  spawn(node, [SCRIPT_PATH, '--relaunch-only'], {
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
  }).unref()
}

/**
 * The worker's one permitted relaunch path. Gated by the cold/updated-start
 * age, the process command line and the on-disk cooldown marker. A transient
 * probe failure (process table not ready, unknown age) is retried instead of
 * permanently latching "already checked", so an update relaunch cannot slip
 * through the first probe.
 */
function maybeAutoRelaunch() {
  if (autoRelaunchRequested && lastRelaunchProbe) return lastRelaunchProbe
  const now = Date.now()
  if (
    lastRelaunchProbe &&
    now - lastRelaunchProbe.at < AUTO_RELAUNCH_PROBE_INTERVAL_MS
  ) {
    return lastRelaunchProbe
  }

  const info = mainOrcaProcessInfo()
  const decision = autoRelaunchDecision({
    isWorker: IS_WORKER,
    pid: info?.pid,
    ageMs: info?.ageMs,
    marker: readRelaunchMarker(),
    now,
    hasDebugPortFlag: info?.hasDebugPortFlag ?? null,
    updated: info?.updated === true
  })
  if (!decision.ok) {
    const key = `${decision.reason}:${info?.pid ?? 'none'}`
    if (info && (key !== lastRelaunchLogKey || now - lastRelaunchLogAt > 30_000)) {
      lastRelaunchLogKey = key
      lastRelaunchLogAt = now
      log(
        `未自动重启 Orca：${decision.reason}（已运行 ${Math.round(info.ageMs / 1000)} 秒${
          info.updated ? '，--updated' : ''
        }）`
      )
    }
    lastRelaunchProbe = { launched: false, reason: decision.reason, info, at: now }
    return lastRelaunchProbe
  }
  if (autoRelaunchRequested) return lastRelaunchProbe

  autoRelaunchRequested = true
  writeRelaunchMarker({
    pid: info.pid,
    ageMs: info.ageMs,
    reason: decision.reason,
    updated: info.updated === true,
    attemptedAt: now
  })
  const message =
    decision.reason === 'updated-cold-start'
      ? 'Orca 更新后没有调试端口，正在后台带 --remote-debugging-port=0 重启…'
      : 'Orca 冷启动时没有调试端口，正在后台带 --remote-debugging-port=0 重启…'
  try {
    log(
      `Orca ${
        info.updated ? '更新后' : '冷启动'
      } ${Math.round(info.ageMs / 1000)} 秒且没有调试端口，正在后台带调试端口重启…`
    )
    spawnRelaunchHelper()
  } catch (error) {
    autoRelaunchRequested = false
    log(
      '启动自动重启助手失败：',
      error instanceof Error ? error.message : String(error)
    )
    lastRelaunchProbe = { launched: false, reason: 'spawn-failed', info, at: now }
    return lastRelaunchProbe
  }
  lastRelaunchProbe = {
    launched: true,
    reason: decision.reason,
    info,
    message,
    at: now
  }
  return lastRelaunchProbe
}

async function watchLoop({ restart, launch, autoRestart, autoRelaunch = false }) {
  let clients = []
  let currentPort = null
  let lastSelectors = null
  let lastLiveKey = null
  let stopping = false
  let lastAutoRestart = 0
  let lastRelaunch = 0
  let lastFailureAt = 0
  let lastFailureMessage = ''
  // The worker never launches or kills Orca except through maybeAutoRelaunch,
  // which is limited to a cold start and a single attempt.
  const canRestart = !IS_WORKER && (restart || autoRestart)
  const canRelaunch = !IS_WORKER && autoRelaunch
  let reconnectPromise = null
  let immediateReconnectTimer = null
  let immediateReconnectScheduled = false

  const closeClients = () => {
    if (clients.length === 0) return
    const current = clients
    clients = []
    for (const client of current) client.close()
  }

  const writeConnectedStatus = () => {
    writeStatus(
      statusPayload({
        connected: true,
        reconnecting: false,
        appliedAt: Date.now(),
        targets: clients.length,
        error: null,
        selectors: lastSelectors
      })
    )
  }

  const openPort = async (port) => {
    let result
    try {
      result = await connectAll(port, readConfig(), {
        onClientClosed: scheduleReconnect
      })
    } catch (error) {
      if (error instanceof PortUnreachableError) throw error
      throw new InjectorError(
        error instanceof Error ? error.message : String(error),
        { reconnecting: true }
      )
    }
    if (!result.clients || result.clients.length === 0) {
      throw new InjectorError(
        `调试端口 ${port} 已就绪，但页面目标尚未加载，正在重新连接…`,
        { reconnecting: true }
      )
    }
    clients = result.clients
    lastSelectors = result.selectors
    lastLiveKey = JSON.stringify(readLive())
    currentPort = port
    writeConnectedStatus()
    log(`已连接 ${clients.length} 个渲染目标（端口 ${port}）`)
  }

  const ensurePortSafe = async (options) => {
    try {
      return await ensurePort(options)
    } catch (error) {
      throw new InjectorError(
        error instanceof Error ? error.message : String(error),
        { reconnecting: true }
      )
    }
  }

  const connectCurrent = async () => {
    closeClients()
    let port = readPort()
    if (port) {
      try {
        await openPort(port)
        return
      } catch (error) {
        if (!(error instanceof PortUnreachableError)) {
          if (canRestart && Date.now() - lastAutoRestart >= 15000) {
            lastAutoRestart = Date.now()
            log(
              `端口 ${port} 连接失败，准备重启 Orca：${
                error instanceof Error ? error.message : String(error)
              }`
            )
            port = await ensurePortSafe({ restart: true })
            await openPort(port)
            return
          }
          if (canRelaunch && Date.now() - lastRelaunch > 60_000 && findMainOrcaPid()) {
            lastRelaunch = Date.now()
            spawnRelaunchHelper()
            throw new InjectorError('Orca 未带调试端口，正在后台重启 Orca…', {
              reconnecting: true
            })
          }
          throw error
        }
        // A stale DevToolsActivePort from the previous Orca process must not
        // hide a freshly updated process that has no debug flag. Fall through
        // to the missing-port decision path below.
      }
    }

    if (canRelaunch && Date.now() - lastRelaunch > 60_000 && findMainOrcaPid()) {
      lastRelaunch = Date.now()
      spawnRelaunchHelper()
      throw new InjectorError('Orca 未带调试端口，正在后台重启 Orca…', {
        reconnecting: true
      })
    }
    if (canRestart) {
      if (port && Date.now() - lastAutoRestart < 15000) {
        throw new PortUnreachableError(`调试端口 ${port} 无法连接`)
      }
      if (port) lastAutoRestart = Date.now()
      port = await ensurePortSafe({ restart: true })
      await openPort(port)
      return
    }
    if (launch) {
      port = await ensurePortSafe({ restart: false })
      await openPort(port)
      return
    }
    const stalePort = Boolean(port)
    if (IS_WORKER) {
      const relaunch = autoRelaunch ? maybeAutoRelaunch() : null
      const outcome = missingPortStatus({ relaunch, port, stalePort })
      throw new InjectorError(outcome.message, {
        reconnecting: outcome.reconnecting
      })
    }
    throw new InjectorError(
      stalePort
        ? `调试端口 ${port} 已失效，正在等待 Orca 重新写入端口…`
        : '未检测到调试端口；正在等待 Orca 启动（也可用 --restart 或 --launch 带调试端口启动）。',
      { reconnecting: true }
    )
  }

  const reconnect = () => {
    if (stopping) return Promise.resolve()
    if (reconnectPromise) return reconnectPromise
    reconnectPromise = (async () => {
      try {
        await connectCurrent()
        lastFailureMessage = ''
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        const reconnecting =
          error instanceof InjectorError ? error.reconnecting !== false : false
        const now = Date.now()
        // Do not rewrite status or spam logs every 3 seconds while Orca runs
        // without a usable debug port; report the same failure at most every
        // 30s.
        if (message !== lastFailureMessage || now - lastFailureAt > 30_000) {
          lastFailureAt = now
          lastFailureMessage = message
          lastSelectors = null
          writeStatus(
            statusPayload({
              connected: false,
              reconnecting,
              appliedAt: null,
              targets: 0,
              error: message,
              selectors: null
            })
          )
          log(`${reconnecting ? '重新连接中' : '连接失败'}：${message}`)
        }
      }
    })().finally(() => {
      reconnectPromise = null
    })
    return reconnectPromise
  }

  const scheduleReconnect = () => {
    if (stopping || immediateReconnectScheduled) return
    immediateReconnectScheduled = true
    immediateReconnectTimer = setTimeout(() => {
      immediateReconnectTimer = null
      immediateReconnectScheduled = false
      if (stopping) return
      void reconnect()
    }, 250)
    immediateReconnectTimer.unref?.()
  }

  // Replace any stale status left by the previous Orca process before the
  // first connection resolves, so the panel shows "reconnecting" instead of a
  // possibly wrong connected/disconnected snapshot.
  writeStatus(
    statusPayload({
      connected: false,
      reconnecting: true,
      appliedAt: null,
      targets: 0,
      error: null,
      selectors: null
    })
  )
  await reconnect()

  const watcher = watchFile(CONFIG_PATH, { interval: 800 }, async () => {
    if (stopping) return
    const next = readConfig()
    log('配置已变化，重新注入')
    if (clients.length === 0) {
      await reconnect()
      return
    }
    const activeClients = clients
    let needReconnect = false
    for (const client of activeClients) {
      if (client.closed || clients !== activeClients) {
        needReconnect = true
        break
      }
      try {
        const diagnostics = await applyToClient(client, next)
        if (diagnostics) lastSelectors = diagnostics
      } catch (error) {
        log(`注入失败：${error instanceof Error ? error.message : String(error)}`)
        needReconnect = true
        break
      }
    }
    if (needReconnect) {
      // A concurrent reconnect already replaced the clients; reconnect only
      // when the old set is still the active one.
      if (clients === activeClients || clients.length === 0) await reconnect()
      return
    }
    if (clients !== activeClients || clients.length === 0) return
    writeConnectedStatus()
  })

  /*
   * The worker writes ui-live.json when the active agent changes. Coalesce
   * watchFile bursts so a status change causes one re-apply, not several.
   */
  let liveTimer = null
  const applyLive = async () => {
    if (stopping) return
    const live = readLive()
    const liveKey = JSON.stringify(live)
    const config = readConfig()
    if (clients.length > 0 && liveKey === lastLiveKey) return
    log(
      live.agent
        ? `活动 Agent 变化，应用身份色：${live.label ?? live.agent}`
        : '没有活动 Agent，移除身份色'
    )
    if (clients.length === 0) {
      await reconnect()
      return
    }
    const activeClients = clients
    let needReconnect = false
    for (const client of activeClients) {
      if (client.closed || clients !== activeClients) {
        needReconnect = true
        break
      }
      try {
        const diagnostics = await applyToClient(client, config, live)
        if (diagnostics) lastSelectors = diagnostics
      } catch (error) {
        log(`身份色注入失败：${error instanceof Error ? error.message : String(error)}`)
        needReconnect = true
        break
      }
    }
    if (needReconnect) {
      if (clients === activeClients || clients.length === 0) await reconnect()
      return
    }
    if (clients !== activeClients || clients.length === 0) return
    lastLiveKey = liveKey
    writeConnectedStatus()
  }
  const liveWatcher = watchFile(LIVE_PATH, { interval: 800 }, () => {
    if (liveTimer !== null) return
    liveTimer = setTimeout(() => {
      liveTimer = null
      void applyLive()
    }, 150)
  })

  const timer = setInterval(async () => {
    if (stopping) return
    if (clients.length === 0 || clients.some((client) => client.closed)) {
      await reconnect()
      return
    }
    // Orca was restarted with a new --remote-debugging-port=0, so its port
    // changed while the old page target is still around.
    const port = readPort()
    if (port && port !== currentPort) {
      log(`检测到新的调试端口 ${port}，重新连接…`)
      lastFailureMessage = ''
      writeStatus(
        statusPayload({
          connected: false,
          reconnecting: true,
          appliedAt: null,
          targets: 0,
          error: '检测到 Orca 已重启，正在重新连接…',
          selectors: null
        })
      )
      closeClients()
      currentPort = null
      await reconnect()
      return
    }

    // A renderer reload removes the injected <style> but keeps localStorage.
    // Re-apply when that happens; an explicit --remove clears both, so this
    // never fights the user's rollback.
    const config = readConfig()
    if (enabled(config)) {
      const activeClients = clients
      for (const client of activeClients.slice()) {
        if (stopping || clients !== activeClients || client.closed) break
        try {
          const response = await client.send('Runtime.evaluate', {
            expression:
              "({ style: Boolean(document.getElementById('powertools-ui-style')), stored: Boolean(localStorage.getItem('powertools-ui-css')) })",
            returnByValue: true
          })
          const state = evaluateValue(response)
          if (state && state.style === false && state.stored === true) {
            await applyToClient(client, config)
            log('检测到注入样式丢失，已重新注入')
          }
        } catch {
          // A navigation can close the execution context; the next tick
          // reconnects or retries.
        }
      }
    }
  }, 3000)

  const stop = () => {
    if (stopping) return
    stopping = true
    clearInterval(timer)
    if (immediateReconnectTimer !== null) {
      clearTimeout(immediateReconnectTimer)
      immediateReconnectTimer = null
    }
    if (liveTimer !== null) {
      clearTimeout(liveTimer)
      liveTimer = null
    }
    watcher.close?.()
    liveWatcher.close?.()
    for (const client of clients) client.close()
    clients = []
    writeStatus(
      statusPayload({
        connected: false,
        reconnecting: false,
        appliedAt: Date.now(),
        targets: 0,
        error: null,
        selectors: null
      })
    )
    releaseLock()
    log('注入器已停止')
    process.exit(0)
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  process.once('SIGBREAK', stop)
}

function usage() {
  console.log(`FX for Orca 界面注入器

用法：
  node ui-inject.mjs --watch        连接、注入并监听配置变化
  node ui-inject.mjs --watch --auto-restart
                                    发现 Orca 没有调试端口时自动关闭并重启
  node ui-inject.mjs --once         注入一次后退出
  node ui-inject.mjs --remove       移除已注入的样式
  node ui-inject.mjs --status       打印上次注入状态
  node ui-inject.mjs --launch       带调试端口启动 Orca，然后监听
  node ui-inject.mjs --restart      关闭 Orca，带调试端口重启，然后监听

环境变量：
  ORCA_USER_DATA_PATH   覆盖 Orca 用户数据目录
  ORCA_EXE              覆盖 Orca 可执行文件路径

同一时间只允许一个注入器实例（含插件 worker 线程）。
`)
}

function installProcessErrorHandlers() {
  process.on('exit', releaseLock)
  const fail = (error) => {
    const message = error instanceof Error ? error.message : String(error)
    log('注入器异常：', message)
    writeStatus(
      statusPayload({
        connected: false,
        appliedAt: null,
        targets: 0,
        error: message,
        selectors: null
      })
    )
    releaseLock()
    process.exit(1)
  }
  process.on('uncaughtException', fail)
  process.on('unhandledRejection', fail)
}

async function main() {
  installProcessErrorHandlers()

  if (IS_WORKER) {
    parentPort?.on('message', (message) => {
      if (message?.type !== 'dispose') return
      void handleWorkerDispose()
    })
    // Retry the lock instead of exiting: a standalone injector may be running.
    const locked = await ensureLock('worker', true)
    if (!locked) {
      if (lockError) {
        writeStatus(
          statusPayload({
            connected: false,
            reconnecting: false,
            appliedAt: null,
            targets: 0,
            error: lockError,
            selectors: null
          })
        )
        // Signal the plugin host to restart the thread with backoff instead
        // of leaving the injector permanently dead after a clean-looking exit.
        process.exitCode = 1
      }
      releaseLock()
      return
    }
    try {
      // The worker may relaunch a cold-started Orca once; it never kills an
      // Orca that has been running for longer than the cold-start window.
      await watchLoop({ restart: false, launch: false, autoRestart: false, autoRelaunch: true })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      log(`注入线程停止：${message}`)
      writeStatus(
        statusPayload({
          connected: false,
          appliedAt: null,
          targets: 0,
          error: message,
          selectors: null
        })
      )
      releaseLock()
      process.exitCode = 1
    }
    return
  }

  const args = new Set(process.argv.slice(2))
  if (args.has('--relaunch-only')) {
    // Give the current chat a moment to receive its final message before the
    // parent Orca process is closed.
    await new Promise((done) => setTimeout(done, 5000))
    const port = await ensurePort({ restart: true })
    writeRelaunchMarker({
      ...(readRelaunchMarker() ?? {}),
      completedAt: Date.now(),
      port
    })
    log(`Orca 已带调试端口重启：${port}`)
    return
  }
  if (args.has('--help') || args.has('-h')) {
    usage()
    return
  }
  if (args.has('--status')) {
    console.log(JSON.stringify(readJson(STATUS_PATH, { connected: false }), null, 2))
    return
  }
  if (args.has('--remove')) {
    const port = readPort()
    if (!port) throw new Error('Orca 没有以调试端口运行，无需移除。')
    await removeAll(port)
    // Do not leave the panel showing the generic "start with a debug port"
    // hint: the port is fine and the styles were removed on purpose.
    writeStatus(
      statusPayload({
        connected: false,
        appliedAt: Date.now(),
        targets: 0,
        error:
          '已手动移除界面注入；重载插件或修改任一界面设置即可恢复。 / UI tweaks were removed manually; reload the plugin or change any UI setting to restore.',
        selectors: null
      })
    )
    log('已移除注入的界面修改')
    return
  }

  const restart = args.has('--restart')
  const launch = args.has('--launch')
  const autoRestart = args.has('--auto-restart')

  const locked = await ensureLock('standalone', false)
  if (!locked) {
    releaseLock()
    process.exitCode = 1
    return
  }

  if (args.has('--once')) {
    try {
      const port = await ensurePort({ restart })
      const { clients, selectors } = await connectAll(port, readConfig())
      writeStatus(
        statusPayload({
          connected: clients.length > 0,
          appliedAt: Date.now(),
          targets: clients.length,
          error: clients.length > 0 ? null : '没有可注入的渲染目标',
          selectors
        })
      )
      log(`已注入 ${clients.length} 个渲染目标`)
      for (const client of clients) client.close()
    } finally {
      releaseLock()
    }
    return
  }

  await watchLoop({ restart, launch, autoRestart })
}

const isDirectRun =
  typeof process.argv[1] === 'string' &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url

if (IS_WORKER || isDirectRun) {
  main().catch((error) => {
    console.error('[powertools-ui]', error instanceof Error ? error.message : String(error))
    writeStatus(
      statusPayload({
        connected: false,
        appliedAt: null,
        targets: 0,
        error: error instanceof Error ? error.message : String(error),
        selectors: null
      })
    )
    releaseLock()
    process.exitCode = 1
  })
}
