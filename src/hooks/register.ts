// Wires Orca's hooks to the audit sink and phase tracker. Handlers do no I/O:
// they evaluate pure rules, enqueue one object and return. Exceptions are
// swallowed (Orca would pass on a throw anyway) and logged once a minute.
import type {
  Disposable,
  HookHandler,
  OrcaWorkerApi,
  PluginEvents,
  PluginHookName,
  PluginHooks
} from 'orca/worker'
import type { AuditEvent, GuardHookStat, GuardSettings } from '../protocol'
import type { AuditLog } from './audit'
import type { PhaseTracker } from './phases'
import {
  basename,
  commandName,
  hashId,
  promptSummary,
  safeSummary,
  scrubText,
  toolSummary
} from './redact'
import {
  evaluateTerminal,
  evaluateTool,
  type TerminalVerdict,
  type ToolVerdict
} from './guard'

export type HookRuntime = {
  audit: AuditLog
  phases: PhaseTracker
  /** Read on every event so settings changes apply without re-registering. */
  settings: () => GuardSettings
  log: (message: string) => void
  /** Optional live-identity hook; may schedule work but must not block. */
  onStatus?: (event: PluginEvents['agent.status.changed']) => void
  /** Optional measured-activity hook; called for real hook events only. */
  onActivity?: (kind: string, at: number) => void
  now?: () => number
}

export type HookRegistration = {
  dispose(): void
  stats(): GuardHookStat[]
  /** The manifest never declares `onError: "deny"`; exported for the panel copy. */
  coverage: typeof GUARD_COVERAGE
}

/** Stated limits, so no UI implies coverage Orca does not provide. */
export const GUARD_COVERAGE = {
  denyAgents: ['claude'],
  observeOnlyAgents: true,
  sshWslHooked: false,
  manualInputHooked: false,
  nativeApprovals: false,
  pathFencing: false,
  inputRewrite: false,
  onErrorDeny: false
} as const

function toolName(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  return scrubText(value, 64).text
}

function toolSummaryFields(
  input: PluginHooks['agent.tool.before']['event']['input'],
  settings: GuardSettings
): { summary: string | null; summaryTruncated: boolean } {
  const { summary, truncated } = toolSummary(input, settings.auditDetail)
  return { summary, summaryTruncated: truncated }
}

export function registerHooks(orca: OrcaWorkerApi, runtime: HookRuntime): HookRegistration {
  const now = runtime.now ?? Date.now
  const disposables: Disposable[] = []
  const stats = new Map<string, GuardHookStat>()
  let lastErrorText = ''
  let lastErrorAt = 0

  const statFor = (event: string): GuardHookStat => {
    let stat = stats.get(event)
    if (!stat) {
      stat = { event, handled: 0, errors: 0, lastAt: null }
      stats.set(event, stat)
    }
    return stat
  }

  const noteError = (event: string, error: unknown): void => {
    const message = error instanceof Error ? error.message : String(error)
    statFor(event).errors += 1
    const at = now()
    if (message !== lastErrorText || at - lastErrorAt > 60_000) {
      lastErrorText = message
      lastErrorAt = at
      runtime.log(`守卫 hook 异常（${event}）：${message}`)
    }
  }

  /**
   * Registers one hook. A thrown handler is treated as "pass" (Orca's default)
   * and never reaches Orca as an error, so `onError: deny` cannot be triggered.
   */
  function register<H extends PluginHookName>(
    name: H,
    handler: HookHandler<H>
  ): void {
    const stat = statFor(name)
    const subscription = orca.hooks.on(name, (event, next) => {
      stat.handled += 1
      stat.lastAt = now()
      try {
        return handler(event, next)
      } catch (error) {
        noteError(name, error)
        return undefined
      }
    })
    disposables.push(subscription)
  }

  const auditAppend = (
    kind: AuditEvent['kind'],
    fields: Omit<AuditEvent, 'v' | 'at' | 'kind' | 'host' | 'dropped'>
  ): void => {
    try {
      runtime.audit.append({
        v: 1,
        at: now(),
        kind,
        host: 'local',
        dropped: 0,
        ...fields
      })
    } catch (error) {
      // A broken sink must not swallow a guard decision or fail the hook.
      noteError('audit.write', error)
    }
  }

  const decisionFor = (verdict: ToolVerdict | TerminalVerdict | null): AuditEvent['decision'] => {
    if (verdict?.deny) return 'deny'
    if (verdict?.hit) return 'observe'
    return 'allow'
  }

  const noteActivity = (kind: string): void => {
    try {
      runtime.onActivity?.(kind, runtime.now?.() ?? Date.now())
    } catch (error) {
      noteError('activity', error)
    }
  }

  register('agent.tool.before', (event) => {
    noteActivity('tool')
    const settings = runtime.settings()
    const verdict = evaluateTool(event, settings)
    const terminal = event.terminalId ? hashId(event.terminalId) : null
    const callIdHash = event.callId ? hashId(event.callId, 12) : null
    const summary = toolSummaryFields(event.input, settings)

    runtime.phases.noteToolBefore({
      terminalId: event.terminalId,
      workspaceId: event.workspaceId,
      agent: event.agent,
      tool: toolName(event.tool) ?? 'tool',
      callId: event.callId
    })

    if (settings.auditEnabled) {
      auditAppend('tool.before', {
        agent: event.agent ?? null,
        ws: event.workspaceId,
        terminal,
        tool: toolName(event.tool),
        decision: decisionFor(verdict),
        rule: verdict.rule,
        summary: summary.summary,
        summaryTruncated: summary.summaryTruncated,
        callIdHash,
        durMs: null,
        bytes: null
      })
    }

    if (verdict.deny) {
      runtime.phases.noteGuardDeny({
        terminalId: event.terminalId,
        workspaceId: event.workspaceId,
        agent: event.agent,
        rule: verdict.rule
      })
      // The reason is the only thing returned; input is never rewritten.
      return { deny: verdict.deny }
    }
    return undefined
  })

  register('agent.tool.after', (event) => {
    noteActivity('tool')
    const settings = runtime.settings()
    const durationMs = runtime.phases.noteToolAfter({
      terminalId: event.terminalId,
      workspaceId: event.workspaceId,
      agent: event.agent,
      tool: toolName(event.tool) ?? 'tool',
      callId: event.callId
    })
    // `event.output` is deliberately never read or stored.
    if (settings.auditEnabled) {
      const summary = toolSummaryFields(event.input, settings)
      auditAppend('tool.after', {
        agent: event.agent ?? null,
        ws: event.workspaceId,
        terminal: event.terminalId ? hashId(event.terminalId) : null,
        tool: toolName(event.tool),
        decision: 'allow',
        rule: null,
        summary: summary.summary,
        summaryTruncated: summary.summaryTruncated,
        callIdHash: event.callId ? hashId(event.callId, 12) : null,
        durMs: durationMs,
        bytes: null
      })
    }
    // Observe-only hook: `result` is `never`.
    return undefined
  })

  register('terminal.send', (event) => {
    const settings = runtime.settings()
    // The terminal guard is its own switch, off by default; when it is off the
    // write is not recorded either, because the text can carry prompt content.
    if (!settings.terminalGuard) return undefined
    const verdict = evaluateTerminal(event, settings)

    if (settings.auditEnabled) {
      const firstLine = event.text.split(/\r?\n/, 1)[0] ?? ''
      // Only a `launch` command is command-like enough to summarize; driving
      // and orchestration writes can carry prompt text, so they stay metadata.
      const summary =
        settings.auditDetail === 'summary' && event.inputKind === 'launch'
          ? safeSummary(firstLine).text
          : null
      auditAppend('terminal.send', {
        agent: null,
        ws: null,
        terminal: hashId(event.terminalId),
        tool: event.inputKind,
        decision: decisionFor(verdict),
        rule: verdict.rule,
        summary,
        summaryTruncated: false,
        callIdHash: null,
        durMs: null,
        bytes: null
      })
    }

    if (verdict.deny) return { deny: verdict.deny }
    return undefined
  })

  register('agent.prompt.before', (event) => {
    noteActivity('prompt')
    const settings = runtime.settings()

    runtime.phases.notePrompt({
      terminalId: event.terminalId,
      workspaceId: null,
      agent: event.agent ?? null
    })

    if (settings.auditEnabled) {
      // Length and hash are cheap, but only computed when they will be stored.
      const info = promptSummary(event.prompt)
      auditAppend('prompt.before', {
        agent: event.agent ?? null,
        ws: null,
        terminal: hashId(event.terminalId),
        tool: event.inputKind,
        decision: 'observe',
        rule: 'R4',
        // Never the prompt body. A length plus a one-way hash is metadata, so
        // it is stored even in `meta` detail; no text is ever written.
        summary: info.summary,
        summaryTruncated: false,
        callIdHash: null,
        durMs: null,
        bytes: info.bytes
      })
    }
    return undefined
  })

  register('agent.launch.before', (event) => {
    const settings = runtime.settings()
    if (settings.auditEnabled) {
      const name = commandName(event.command)
      const envKeys = Object.keys(event.env ?? {}).length
      auditAppend('launch.before', {
        agent: event.agent ?? null,
        ws: event.workspaceId,
        terminal: event.terminalId ? hashId(event.terminalId) : null,
        tool: name ? scrubText(name, 64).text : null,
        decision: 'observe',
        rule: 'R5',
        // Command name only; arguments and env values are never stored.
        summary:
          settings.auditDetail === 'summary' && name
            ? safeSummary(`${name} · env:${envKeys}`).text
            : null,
        summaryTruncated: false,
        callIdHash: null,
        durMs: null,
        bytes: null
      })
    }
    return undefined
  })

  register('editor.save.before', (event) => {
    const settings = runtime.settings()
    if (settings.auditEnabled) {
      const bytes = Buffer.byteLength(event.text ?? '', 'utf8')
      auditAppend('save.before', {
        agent: null,
        ws: event.workspaceId,
        terminal: null,
        tool: event.languageId ?? null,
        decision: 'observe',
        rule: 'R6',
        // Basename and size only; editor text is never stored.
        summary:
          settings.auditDetail === 'summary' ? safeSummary(basename(event.path)).text : null,
        summaryTruncated: false,
        callIdHash: null,
        durMs: null,
        bytes
      })
    }
    return undefined
  })

  const statusStat = statFor('agent.status.changed')
  const statusSubscription = orca.events.on('agent.status.changed', (event) => {
    statusStat.handled += 1
    statusStat.lastAt = now()
    try {
      runtime.phases.noteStatus(event)
      // Coalesced downstream: the publisher only schedules one short timer.
      const at = Number.isFinite(event.receivedAt) ? event.receivedAt : (runtime.now?.() ?? Date.now())
      runtime.onStatus?.(event)
      runtime.onActivity?.('status', at)
    } catch (error) {
      noteError('agent.status.changed', error)
    }
  })
  disposables.push(statusSubscription)

  return {
    dispose(): void {
      for (const disposable of disposables.splice(0)) {
        try {
          disposable.dispose()
        } catch {
          // Already disposed by Orca.
        }
      }
    },
    stats(): GuardHookStat[] {
      return [...stats.values()].map((stat) => ({ ...stat }))
    },
    coverage: GUARD_COVERAGE
  }
}
