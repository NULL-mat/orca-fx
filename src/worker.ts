import type { OrcaWorkerApi } from 'orca/worker'
import type {
  AuditPage,
  GuardSettings,
  GuardStatus,
  StatusTotals,
  UiConfig,
  UiState,
  UiStatus
} from './protocol'
import {
  formatCompact,
  getDatasetDiagnostics,
  readSessionView,
  readSnapshot,
  readTotals,
  setRefreshSeconds
} from './data/orca-db'
import { readSkinLibrary } from './ui/skins'
import { readQuietBackgrounds } from './ui/quiet-bg'
import { readCornerCharmAssets } from './ui/corner-charms'
import {
  METAL_MATERIALS,
  visibleMetalParams
} from './ui/liquid-metal'
import {
  readUiConfig,
  uiFocusPath,
  writeUiConfig
} from './ui/config'
import { readActiveChatFocus } from '../tools/active-chat-bridge.mjs'
import { AuditLog, DEFAULT_GUARD_SETTINGS } from './hooks/audit'
import { PhaseTracker } from './hooks/phases'
import { readJournal } from './data/journal'
import {
  GUARD_COVERAGE,
  registerHooks,
  type HookRegistration
} from './hooks/register'
import { AgentLivePublisher } from './ui/agent-live'

type WorkerSettings = {
  refreshSeconds: number
  language: string
  currency: 'USD' | 'CNY'
  usdToCny: number
}

const DEFAULT_SETTINGS: WorkerSettings = {
  refreshSeconds: 15,
  language: 'auto',
  currency: 'USD',
  usdToCny: 7.2
}

let timer: ReturnType<typeof setInterval> | undefined
let settingsSubscription: { dispose(): void } | undefined
let disposed = false
let currentSettings: WorkerSettings = { ...DEFAULT_SETTINGS }
let auditLog: AuditLog | undefined
let phaseTracker: PhaseTracker | undefined
let hookRegistration: HookRegistration | undefined
let currentGuard: GuardSettings = { ...DEFAULT_GUARD_SETTINGS }
let livePublisher: AgentLivePublisher | undefined

/**
 * The worker API has no host-locale read (unlike the panel frame's
 * `orca.env.locale`). Explicit tags are honoured; `auto` and unknown values
 * fall back to Chinese, and the panel can pass its resolved locale through
 * `dashboard.summary` input.
 */
function isChinese(language: unknown): boolean {
  const value = String(language ?? '').trim().toLowerCase()
  if (value === 'en' || value.startsWith('en-')) return false
  if (value === 'zh' || value.startsWith('zh-')) return true
  return true
}

function percent(value: number | null): string {
  return value === null ? '—' : `${(value * 100).toFixed(1)}%`
}

function summaryText(totals: StatusTotals, language: unknown): string {
  if (!totals.available) {
    // Keep the local database location (and any reason that may embed it)
    // out of the status bar.
    return 'FX for Orca: unavailable'
  }

  if (isChinese(language)) {
    return [
      `FX for Orca：${totals.sessions} 会话`,
      `${totals.turns} 轮`,
      `${formatCompact(totals.totalTokens)} Token`,
      `缓存 ${percent(totals.cacheHitRate)}`
    ].join(' · ')
  }

  return [
    `FX for Orca: ${totals.sessions} sessions`,
    `${totals.turns} turns`,
    `${formatCompact(totals.totalTokens)} tokens`,
    `cache ${percent(totals.cacheHitRate)}`
  ].join(' · ')
}

function formatCost(usd: number | null): string {
  if (usd === null) return ''
  return currentSettings.currency === 'CNY'
    ? ` · ¥${(usd * currentSettings.usdToCny).toFixed(2)}`
    : ` · $${usd.toFixed(2)}`
}

async function loadSettings(orca: OrcaWorkerApi): Promise<WorkerSettings> {
  try {
    const [refresh, language, currency, rate] = await Promise.all([
      orca.settings.get('refreshSeconds'),
      orca.settings.get('language'),
      orca.settings.get('currency'),
      orca.settings.get('usdToCny')
    ])
    const seconds = Math.min(300, Math.max(5, Number(refresh) || DEFAULT_SETTINGS.refreshSeconds))
    const cny = Number(rate)
    return {
      refreshSeconds: seconds,
      language: typeof language === 'string' && language ? language : DEFAULT_SETTINGS.language,
      currency: currency === 'CNY' ? 'CNY' : 'USD',
      usdToCny: Number.isFinite(cny) && cny > 0 ? cny : DEFAULT_SETTINGS.usdToCny
    }
  } catch (error) {
    orca.log(`读取设置失败：${error instanceof Error ? error.message : String(error)}`)
    return { ...DEFAULT_SETTINGS }
  }
}

function asBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') {
    const text = value.trim().toLowerCase()
    if (text === 'true' || text === 'on' || text === '1') return true
    if (text === 'false' || text === 'off' || text === '0') return false
  }
  return fallback
}

function asInt(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.round(number)))
}

/**
 * Loads the guard/audit settings. Missing or malformed values fall back to the
 * manifest defaults, whose important property is that `guardMode` is `audit`
 * and `terminalGuard` is off: nothing is denied until the person opts in.
 */
async function loadGuardSettings(orca: OrcaWorkerApi): Promise<GuardSettings> {
  try {
    const [mode, shell, secrets, terminal, auditEnabled, detail, maxEntries, rotateMiB, journal] =
      await Promise.all([
        orca.settings.get('guardMode'),
        orca.settings.get('guardShell'),
        orca.settings.get('guardSecrets'),
        orca.settings.get('terminalGuard'),
        orca.settings.get('auditEnabled'),
        orca.settings.get('auditDetail'),
        orca.settings.get('auditMaxEntries'),
        orca.settings.get('auditRotateMiB'),
        orca.settings.get('journalLedger')
      ])
    return {
      guardMode: mode === 'enforce' || mode === 'off' ? mode : 'audit',
      guardShell: asBool(shell, DEFAULT_GUARD_SETTINGS.guardShell),
      guardSecrets: asBool(secrets, DEFAULT_GUARD_SETTINGS.guardSecrets),
      terminalGuard: asBool(terminal, DEFAULT_GUARD_SETTINGS.terminalGuard),
      auditEnabled: asBool(auditEnabled, DEFAULT_GUARD_SETTINGS.auditEnabled),
      auditDetail: detail === 'summary' ? 'summary' : 'meta',
      auditMaxEntries: asInt(
        maxEntries,
        200,
        20_000,
        DEFAULT_GUARD_SETTINGS.auditMaxEntries
      ),
      auditRotateMiB: asInt(rotateMiB, 1, 16, DEFAULT_GUARD_SETTINGS.auditRotateMiB),
      journalLedger: asBool(journal, DEFAULT_GUARD_SETTINGS.journalLedger)
    }
  } catch (error) {
    orca.log(`读取守卫设置失败：${error instanceof Error ? error.message : String(error)}`)
    return { ...DEFAULT_GUARD_SETTINGS }
  }
}

function emptyAuditPage(): AuditPage {
  const status = auditLog?.status()
  return {
    available: false,
    reason: 'audit-not-found',
    path: status?.path ?? '',
    bytes: status?.bytes ?? 0,
    rotatedBytes: status?.rotatedBytes ?? 0,
    limit: currentGuard.auditMaxEntries,
    events: [],
    dropped: status?.dropped ?? 0,
    writeError: status?.writeError ?? null
  }
}

/**
 * The status bar items stay in the manifest; `visible` hides them from the
 * panel's "状态栏项目" switches without removing the item from Orca's bar.
 */
async function refreshStatusBar(orca: OrcaWorkerApi): Promise<void> {
  try {
    const totals = readTotals()
    const text = totals.available ? `Token ${formatCompact(totals.totalTokens)}` : 'Token --'
    const zh = isChinese(currentSettings.language)
    const cost = formatCost(totals.costUsd)
    const tooltip = totals.available
      ? zh
        ? `${totals.requests} 次请求 · ${formatCompact(totals.totalTokens)} Token${cost}`
        : `${totals.requests} requests · ${formatCompact(totals.totalTokens)} tokens${cost}`
      : zh
        ? 'FX for Orca：未找到 Orca 会话数据库'
        : 'FX for Orca: Orca session database not found'
    await orca.host.call('statusBar.update', {
      id: 'quota',
      text,
      tone: totals.available ? 'accent' : 'neutral',
      tooltip,
      visible: readUiConfig().statusBarToken === true
    })
  } catch (error) {
    orca.log(`状态栏更新失败：${error instanceof Error ? error.message : String(error)}`)
  }
}

const MARKETPLACE_UI_STATUS: UiStatus = {
  connected: false,
  reconnecting: false,
  appliedAt: null,
  targets: 0,
  error: null
}

function withDiagnostics(status: UiStatus): UiStatus {
  return {
    ...status,
    diagnostics: { ...status.diagnostics, db: getDatasetDiagnostics() }
  }
}

function makeUiState(config: UiConfig = readUiConfig()): UiState {
  return {
    config,
    status: withDiagnostics({ ...MARKETPLACE_UI_STATUS }),
    skins: readSkinLibrary(),
    quietBackgrounds: readQuietBackgrounds(),
    metalMaterials: [...METAL_MATERIALS],
    metalParams: visibleMetalParams(config.metal),
    // The community-listed build has no renderer injector. These fields stay
    // as empty strings so older panel code cannot suggest a command to run.
    injectorPath: '',
    launchCommand: ''
  }
}

function startRefreshTimer(orca: OrcaWorkerApi, seconds: number): void {
  if (timer !== undefined) clearInterval(timer)
  timer = setInterval(() => {
    if (!disposed) void refreshStatusBar(orca)
  }, seconds * 1000)
}

async function applySettings(orca: OrcaWorkerApi): Promise<WorkerSettings> {
  const previous = currentSettings
  const [next, guard] = await Promise.all([loadSettings(orca), loadGuardSettings(orca)])
  currentSettings = next
  currentGuard = guard
  auditLog?.setRotateMiB(guard.auditRotateMiB)
  setRefreshSeconds(next.refreshSeconds)
  if (timer !== undefined && previous.refreshSeconds !== next.refreshSeconds) {
    startRefreshTimer(orca, next.refreshSeconds)
  }
  return next
}

export default async function activate(orca: OrcaWorkerApi): Promise<void> {
  disposed = false
  // Guard defaults, not the previous session's settings, until applySettings runs.
  currentGuard = { ...DEFAULT_GUARD_SETTINGS }

  // Hooks are registered first, with defaults (`audit`, terminal guard off), so
  // events that arrive while settings load are still observed. Handlers read
  // `currentGuard` on every event, so applySettings is enough to change modes.
  auditLog?.stop()
  hookRegistration?.dispose()
  auditLog = new AuditLog({
    onError: (message) => orca.log(`审计写入失败（60 秒内暂停写盘）：${message}`)
  })
  auditLog.start()
  phaseTracker = new PhaseTracker()
  livePublisher?.dispose()
  livePublisher = new AgentLivePublisher({
    orca,
    log: (message) => orca.log(message)
  })
  hookRegistration = registerHooks(orca, {
    audit: auditLog,
    phases: phaseTracker,
    settings: () => currentGuard,
    log: (message) => orca.log(message),
    onStatus: (event) => {
      // A finished run carries its real outcome on mainAgent; a failure must
      // not be painted as a green "completed" signal.
      const outcome = event.state === 'done' ? event.mainAgent?.outcome : undefined
      const state = outcome && outcome !== 'success' ? outcome : event.state
      livePublisher?.schedule({
        state,
        at: Number.isFinite(event.receivedAt) ? event.receivedAt : Date.now()
      })
    },
    onActivity: (_kind, at) => livePublisher?.noteActivity(at)
  })

  orca.panels.handle('dashboard.snapshot', (input) => readSnapshot(input ?? {}))
  orca.panels.handle('dashboard.focus', () => readActiveChatFocus(uiFocusPath()))
  orca.panels.handle('dashboard.session', (input) => {
    const sessionId =
      input && typeof input.sessionId === 'string' ? input.sessionId.trim().slice(0, 512) : ''
    const limit = Number(input?.limit)
    return readSessionView(
      sessionId,
      Number.isFinite(limit) ? Math.min(200, Math.max(1, Math.round(limit))) : 200
    )
  })
  orca.panels.handle('dashboard.totals', () => readTotals())
  orca.panels.handle('dashboard.summary', async (input) => {
    const language = input?.language ?? (await orca.settings.get('language'))
    return summaryText(readTotals(), language)
  })

  orca.panels.handle('ui.get', () => makeUiState())
  // The six charm materials are read from local plugin files only when the
  // panel asks, so slider saves do not carry ~800 KB of data URLs each time.
  orca.panels.handle('cornerCharm.assets', () => readCornerCharmAssets())
  orca.panels.handle('ui.status.get', () => withDiagnostics({ ...MARKETPLACE_UI_STATUS }))
  orca.panels.handle('ui.set', async (input) => {
    const config = writeUiConfig(input ?? {})
    const state = makeUiState(config)
    orca.panels.post('ui.changed', state)
    await refreshStatusBar(orca)
    return state
  })

  orca.panels.handle('audit.list', (input) => {
    if (!auditLog) return emptyAuditPage()
    return auditLog.list(input, currentGuard.auditMaxEntries)
  })
  orca.panels.handle('audit.clear', () => {
    if (!auditLog) return { cleared: true as const, path: '', removedFiles: 0 }
    return auditLog.clear()
  })
  orca.panels.handle('phases.snapshot', () =>
    phaseTracker?.snapshot() ?? { generatedAt: Date.now(), terminals: [] }
  )
  orca.panels.handle('guard.journal', (input) =>
    readJournal(input?.sessionIds ?? [], { enabled: currentGuard.journalLedger })
  )
  orca.panels.handle('guard.status', (): GuardStatus => {
    const audit = auditLog?.status() ?? {
      path: '',
      bytes: 0,
      rotatedBytes: 0,
      dropped: 0,
      queued: 0,
      writeError: null,
      lastWrittenAt: null
    }
    return {
      settings: { ...currentGuard },
      audit: {
        path: audit.path,
        bytes: audit.bytes,
        rotatedBytes: audit.rotatedBytes,
        dropped: audit.dropped,
        queued: audit.queued,
        writeError: audit.writeError,
        lastWrittenAt: audit.lastWrittenAt
      },
      phases: phaseTracker?.stats() ?? { terminals: 0, events: 0 },
      hooks: hookRegistration?.stats() ?? [],
      coverage: {
        ...GUARD_COVERAGE,
        denyAgents: [...GUARD_COVERAGE.denyAgents]
      }
    }
  })

  const settings = await applySettings(orca)

  settingsSubscription = orca.settings.onDidChange(() => {
    void (async () => {
      await applySettings(orca)
      await refreshStatusBar(orca)
    })()
  })

  await refreshStatusBar(orca)
  startRefreshTimer(orca, settings.refreshSeconds)
  // One immediate identity read, then only on status events (coalesced).
  void livePublisher?.publishNow()
}

export function deactivate(): void {
  disposed = true
  hookRegistration?.dispose()
  hookRegistration = undefined
  livePublisher?.dispose()
  livePublisher = undefined
  auditLog?.stop()
  auditLog = undefined
  phaseTracker = undefined
  if (timer !== undefined) {
    clearInterval(timer)
    timer = undefined
  }
  if (settingsSubscription) {
    settingsSubscription.dispose()
    settingsSubscription = undefined
  }
}
