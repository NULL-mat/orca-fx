import type { OrcaWorkerApi } from 'orca/worker'
import type { DashboardSnapshot, UiConfig, UiState, UiStatus } from './protocol'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import { formatCompact, getDatasetDiagnostics, readSnapshot } from './data/orca-db'
import { readSkinLibrary } from './ui/skins'
import { readUiConfig, readUiStatus, writeUiConfig } from './ui/config'

const INJECTOR_PATH = fileURLToPath(new URL('../tools/ui-inject.mjs', import.meta.url))
const LAUNCH_COMMAND = `"${process.execPath}" --remote-debugging-port=0`

let timer: ReturnType<typeof setInterval> | undefined
let disposed = false
let uiWorker: Worker | undefined
let uiDisposed = false
let uiRestartTimer: ReturnType<typeof setTimeout> | undefined
let uiRestartAttempts = 0

function isChinese(language: unknown): boolean {
  return !String(language ?? '').toLowerCase().startsWith('en')
}

function summaryText(snapshot: DashboardSnapshot, language: unknown): string {
  if (!snapshot.available) {
    return `Powertools: ${snapshot.reason ?? 'unavailable'} (${snapshot.dbPath})`
  }

  if (isChinese(language)) {
    return [
      `Powertools：${snapshot.sessions} 会话`,
      `${snapshot.turns} 轮`,
      `输入 ${formatCompact(snapshot.totals.inputTokens)}`,
      `输出 ${formatCompact(snapshot.totals.outputTokens)}`,
      `缓存 ${formatCompact(snapshot.totals.cacheReadTokens)}`
    ].join(' · ')
  }

  return [
    `Powertools: ${snapshot.sessions} sessions`,
    `${snapshot.turns} turns`,
    `${formatCompact(snapshot.totals.inputTokens)} in`,
    `${formatCompact(snapshot.totals.outputTokens)} out`,
    `cache ${formatCompact(snapshot.totals.cacheReadTokens)}`
  ].join(' · ')
}

async function refreshStatusBar(orca: OrcaWorkerApi): Promise<void> {
  try {
    const snapshot = readSnapshot()
    const diagnostics = getDatasetDiagnostics()
    const timing =
      diagnostics.mode === 'idle'
        ? ''
        : diagnostics.cacheHit
          ? ' · 缓存命中'
          : ` · 读取 ${Math.round(diagnostics.lastQueryMs ?? 0)}ms`
    const text = snapshot.available
      ? `Token ${formatCompact(snapshot.totals.totalTokens)}`
      : 'Token --'
    const cost =
      snapshot.totals.costUsd !== null ? ` · $${snapshot.totals.costUsd.toFixed(2)}` : ''
    await orca.host.call('statusBar.update', {
      id: 'quota',
      text,
      tone: snapshot.available ? 'accent' : 'neutral',
      tooltip: snapshot.available
        ? `${snapshot.totals.requests} 次请求 · ${formatCompact(snapshot.totals.totalTokens)} Token${cost}${timing}`
        : 'Powertools：未找到 Orca 会话数据库'
    })
  } catch (error) {
    orca.log(`状态栏更新失败：${error instanceof Error ? error.message : String(error)}`)
  }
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
    status: withDiagnostics(readUiStatus()),
    skins: readSkinLibrary(),
    injectorPath: INJECTOR_PATH,
    launchCommand: LAUNCH_COMMAND
  }
}

async function refreshUiStatusBar(orca: OrcaWorkerApi): Promise<void> {
  try {
    const config = readUiConfig()
    const status = readUiStatus()
    const diagnostics = getDatasetDiagnostics()
    const timing =
      diagnostics.mode === 'idle'
        ? ''
        : diagnostics.cacheHit
          ? ' · 缓存命中'
          : ` · 读取 ${Math.round(diagnostics.lastQueryMs ?? 0)}ms`
    await orca.host.call('statusBar.update', {
      id: 'ui',
      text: config.compact ? '紧凑' : '界面',
      icon: 'layers',
      tone: status.connected ? 'success' : 'neutral',
      tooltip: status.connected
        ? `Powertools 界面：已连接 ${status.targets} 个目标${timing}`
        : 'Powertools 界面：注入器未连接'
    })
  } catch (error) {
    orca.log(`界面状态栏更新失败：${error instanceof Error ? error.message : String(error)}`)
  }
}

function startUiWorker(orca: OrcaWorkerApi): void {
  if (uiDisposed || uiWorker) return
  if (uiRestartTimer !== undefined) {
    clearTimeout(uiRestartTimer)
    uiRestartTimer = undefined
  }

  const startedAt = Date.now()
  const worker = new Worker(INJECTOR_PATH, {
    workerData: { mode: 'worker' }
  })
  worker.on('error', (error) => {
    orca.log(`UI 注入线程错误：${error instanceof Error ? error.message : String(error)}`)
  })
  worker.on('exit', (code) => {
    if (uiWorker === worker) uiWorker = undefined
    if (uiDisposed) return

    // A clean exit means the injector stopped itself (for example another
    // instance holds the single-instance lock); do not fight it.
    if (Date.now() - startedAt > 60_000) uiRestartAttempts = 0
    if (code === 0) {
      orca.log('UI 注入线程已正常退出，不再自动重启')
      return
    }

    uiRestartAttempts += 1
    const delay = Math.min(30_000, 3000 * uiRestartAttempts)
    orca.log(`UI 注入线程已退出（${code}），${Math.round(delay / 1000)} 秒后重启`)
    uiRestartTimer = setTimeout(() => {
      uiRestartTimer = undefined
      startUiWorker(orca)
    }, delay)
  })
  uiWorker = worker
  orca.log('UI 注入线程已启动（无独立终端）')
}

export default async function activate(orca: OrcaWorkerApi): Promise<void> {
  orca.panels.handle('dashboard.snapshot', (input) => readSnapshot(input ?? {}))
  orca.panels.handle('dashboard.summary', async () => {
    const language = await orca.settings.get('language')
    return summaryText(readSnapshot(), language)
  })

  orca.panels.handle('ui.get', () => makeUiState())
  orca.panels.handle('ui.set', async (input) => {
    const config = writeUiConfig(input ?? {})
    const state = makeUiState(config)
    orca.panels.post('ui.changed', state)
    await refreshUiStatusBar(orca)
    return state
  })
  orca.panels.handle('ui.toggleCompact', async () => {
    const config = writeUiConfig({ compact: !readUiConfig().compact })
    const state = makeUiState(config)
    orca.panels.post('ui.changed', state)
    await refreshUiStatusBar(orca)
    return state
  })

  const configured = await orca.settings.get('refreshSeconds')
  const seconds = Math.min(300, Math.max(5, Number(configured) || 15))

  await refreshStatusBar(orca)
  await refreshUiStatusBar(orca)
  startUiWorker(orca)
  timer = setInterval(() => {
    if (!disposed) void refreshStatusBar(orca)
  }, seconds * 1000)

  orca.log(`Agy Powertools 工作线程已就绪；每 ${seconds} 秒刷新一次`)
}

export function deactivate(): void {
  disposed = true
  uiDisposed = true
  if (timer !== undefined) {
    clearInterval(timer)
    timer = undefined
  }
  if (uiRestartTimer !== undefined) {
    clearTimeout(uiRestartTimer)
    uiRestartTimer = undefined
  }
  if (uiWorker) {
    const worker = uiWorker
    uiWorker = undefined
    try {
      worker.postMessage({ type: 'dispose' })
    } catch {
      // The thread may already be gone.
    }
    // Let the injector remove its styles and release the single-instance lock
    // before forcing termination.
    const killTimer = setTimeout(() => {
      void worker.terminate()
    }, 8000)
    worker.once('exit', () => clearTimeout(killTimer))
  }
}
