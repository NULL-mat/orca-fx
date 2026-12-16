// Live identity state for the main-UI injector.
//
// Orca 1.4.310 exposes no stable per-tab agent-kind attribute in the renderer,
// so the injector cannot colour an individual tab or message. What it can do
// honestly is tint the shared effects for the agent the person is currently
// working with. This module resolves that agent from `agents.list` with the
// same heuristic as the Requests view (newest active session in the focused
// workspace) and writes `ui-live.json` next to `ui-config.json`.
//
// The worker never invents a label: a session without an `agent` field writes
// `activeAgent: null` and the injector leaves the current appearance alone.
import { mkdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { uiLivePath } from './config'
// Classic script shared with the panel and the injector; the side-effect
// import is the same pattern `tools/ui-inject.mjs` uses for liquid-metal.js.
import '../../panels/dashboard/agent-palette.js'

const ACTIVE_STATES = new Set(['working', 'blocked', 'waiting'])
const LOG_INTERVAL_MS = 60_000
const DEFAULT_DELAY_MS = 600

type PaletteApi = {
  idFor(agent: unknown): string
  colorFor(agent: unknown, theme: 'light' | 'dark'): string
  softFor(agent: unknown, theme: 'light' | 'dark'): string
}

const palette = (globalThis as { OrcaFxAgentPalette?: PaletteApi }).OrcaFxAgentPalette

export type ActiveAgentRow = {
  agent: string | null
  sessionId: string
  state: string
}

export type UiLiveState = {
  version: 1
  /** The label Orca reported, or null when the session carries none. */
  activeAgent: string | null
  /** Canonical palette id, or `unknown`. Never a made-up agent name. */
  activeAgentId: string | null
  activeAccent: string | null
  activeAccentLight: string | null
  activeAccentSoft: string | null
  activeAccentLightSoft: string | null
  /** Short, honest explanation of why the tint is on or off. */
  reason: 'active-agent' | 'agent-unknown' | 'no-active-agent' | 'agents-unavailable'
  updatedAt: number
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asTime(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function agentList(payload: unknown): Record<string, unknown>[] {
  const record = asRecord(payload)
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(record?.agents)
      ? record.agents
      : Array.isArray(record?.sessions)
        ? record.sessions
        : Array.isArray(record?.items)
          ? record.items
          : []
  return list.filter((item): item is Record<string, unknown> => Boolean(asRecord(item)))
}

/**
 * The newest active `agents.list` session, exactly like the panel's Requests
 * scope: a session id and one of working / blocked / waiting, sorted by
 * `stateStartedAt` newest first. It does not fall back to a done session or
 * another workspace, and it does not make up an agent label.
 */
export function newestActiveAgent(payload: unknown): ActiveAgentRow | null {
  const active = agentList(payload)
    .filter((row) => {
      const sessionId = row.sessionId
      return (
        typeof sessionId === 'string' &&
        sessionId.length > 0 &&
        typeof row.state === 'string' &&
        ACTIVE_STATES.has(row.state)
      )
    })
    .sort((a, b) => asTime(b.stateStartedAt) - asTime(a.stateStartedAt))

  const first = active[0]
  if (!first) return null
  const agent =
    typeof first.agent === 'string' && first.agent.trim() ? first.agent.trim() : null
  return {
    agent,
    sessionId: String(first.sessionId),
    state: String(first.state)
  }
}

function accent(agent: string, theme: 'light' | 'dark'): string | null {
  try {
    return palette ? palette.colorFor(agent, theme) : null
  } catch {
    return null
  }
}

function soft(agent: string, theme: 'light' | 'dark'): string | null {
  try {
    return palette ? palette.softFor(agent, theme) : null
  } catch {
    return null
  }
}

function idleState(reason: UiLiveState['reason'], now: number): UiLiveState {
  return {
    version: 1,
    activeAgent: null,
    activeAgentId: null,
    activeAccent: null,
    activeAccentLight: null,
    activeAccentSoft: null,
    activeAccentLightSoft: null,
    reason,
    updatedAt: now
  }
}

export function stateForAgent(agent: string | null, now = Date.now()): UiLiveState {
  if (!agent) return idleState('agent-unknown', now)
  const known = palette ? palette.idFor(agent) : 'unknown'
  return {
    version: 1,
    activeAgent: agent,
    activeAgentId: known,
    activeAccent: accent(agent, 'dark'),
    activeAccentLight: accent(agent, 'light'),
    activeAccentSoft: soft(agent, 'dark'),
    activeAccentLightSoft: soft(agent, 'light'),
    reason: 'active-agent',
    updatedAt: now
  }
}

/** Atomic write: the injector may read the file at any moment. */
export function writeUiLive(state: UiLiveState, env: NodeJS.ProcessEnv = process.env): void {
  const path = uiLivePath(env)
  mkdirSync(dirname(path), { recursive: true })
  const body = `${JSON.stringify(state, null, 2)}\n`
  const temporary = `${path}.${process.pid}.tmp`
  try {
    writeFileSync(temporary, body, 'utf8')
    renameSync(temporary, path)
  } catch (error) {
    try {
      unlinkSync(temporary)
    } catch {
      /* Nothing to clean up. */
    }
    // Windows can refuse the replace while a reader holds the file briefly.
    writeFileSync(path, body, 'utf8')
    if (error instanceof Error) {
      throw error
    }
  }
}

type PublisherOrca = Pick<OrcaWorkerApi, 'host'> & {
  log?: (message: string) => void
}

export type AgentLivePublisherOptions = {
  orca: PublisherOrca
  now?: () => number
  env?: NodeJS.ProcessEnv
  /** Coalesce bursts of status events; not a polling interval. */
  delayMs?: number
  log?: (message: string) => void
}

/**
 * Writes the live file when the active agent changes. `schedule()` coalesces
 * bursts of `agent.status.changed` events; there is no polling loop.
 */
export class AgentLivePublisher {
  private readonly orca: PublisherOrca
  private readonly now: () => number
  private readonly env: NodeJS.ProcessEnv
  private readonly delayMs: number
  private readonly log: (message: string) => void
  private timer: ReturnType<typeof setTimeout> | null = null
  private reading = false
  private pending = false
  private disposed = false
  private lastSignature = ''
  private lastErrorAt = 0

  constructor(options: AgentLivePublisherOptions) {
    this.orca = options.orca
    this.now = options.now ?? Date.now
    this.env = options.env ?? process.env
    this.delayMs = Math.max(0, options.delayMs ?? DEFAULT_DELAY_MS)
    this.log = options.log ?? (() => {})
  }

  /** Coalesced update after a status event (or plugin activation). */
  schedule(): void {
    if (this.disposed) return
    if (this.timer !== null || this.reading) {
      this.pending = true
      return
    }
    this.timer = setTimeout(() => {
      this.timer = null
      void this.publish()
    }, this.delayMs)
  }

  /** Immediate update, for activation and tests. */
  async publishNow(): Promise<UiLiveState | null> {
    if (this.disposed || this.reading) return null
    return this.publish()
  }

  private async publish(): Promise<UiLiveState | null> {
    if (this.disposed) return null
    this.reading = true
    let next: UiLiveState
    try {
      const host = this.orca?.host
      if (!host || typeof host.call !== 'function') {
        next = idleState('agents-unavailable', this.now())
      } else if (typeof host.has === 'function' && !host.has('agents.list')) {
        next = idleState('agents-unavailable', this.now())
      } else {
        const result = await host.call('agents.list', {})
        const active = newestActiveAgent(result)
        next = active
          ? active.agent
            ? stateForAgent(active.agent, this.now())
            : idleState('agent-unknown', this.now())
          : idleState('no-active-agent', this.now())
      }
    } catch (error) {
      next = idleState('agents-unavailable', this.now())
      const now = this.now()
      if (now - this.lastErrorAt > LOG_INTERVAL_MS) {
        this.lastErrorAt = now
        this.log(
          `读取活动 Agent 失败：${error instanceof Error ? error.message : String(error)}`
        )
      }
    } finally {
      this.reading = false
    }

    if (this.disposed) return null
    const signature = JSON.stringify({
      agent: next.activeAgent,
      accent: next.activeAccent,
      reason: next.reason
    })
    if (signature !== this.lastSignature) {
      try {
        writeUiLive(next, this.env)
        this.lastSignature = signature
      } catch (error) {
        const now = this.now()
        if (now - this.lastErrorAt > LOG_INTERVAL_MS) {
          this.lastErrorAt = now
          this.log(
            `写入 ui-live.json 失败：${error instanceof Error ? error.message : String(error)}`
          )
        }
      }
    }

    if (this.pending && !this.disposed) {
      this.pending = false
      this.schedule()
    }
    return next
  }

  dispose(): void {
    this.disposed = true
    this.pending = false
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }
}
