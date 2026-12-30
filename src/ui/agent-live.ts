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
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { uiLivePath } from './config'
import { isStatusFxState, mapRawStatus, type StatusFxStateKey } from './status-fx'
// Classic script shared with the panel and the injector; the side-effect
// import is the same pattern used by the shared panel modules for liquid-metal.js.
import '../../panels/dashboard/agent-palette.js'

const ACTIVE_STATES = new Set([
  'working',
  'blocked',
  'waiting',
  'tool',
  'monitoring',
  'permission'
])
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

export type LiveSession = {
  sessionId: string
  agent: string | null
  /** The raw Orca state string; the injector maps it to one of six keys. */
  state: string | null
  at: number | null
}

export type LiveStatusEvent = {
  state: string
  at: number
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
  /** Newest authoritative `agent.status.changed` state, if one arrived. */
  status: StatusFxStateKey | null
  /** Raw Orca state string for the same event; kept for diagnostics. */
  statusRaw: string | null
  statusAt: number | null
  /** Real sessions from `agents.list`, for per-session sidebar tracks. */
  sessions: LiveSession[]
  /** Real status changes, oldest first, at most 500. */
  history: Array<{ state: StatusFxStateKey; at: number }>
  /** Measured hook-event frequency, one 0–1 sample per second, last 60s. */
  activity: number[]
  updatedAt: number
}

/** One-second buckets from real hook events; never a random walk. */
export class EventActivityMeter {
  private readonly now: () => number
  private readonly bucketMs: number
  private readonly span: number
  private readonly perBucketMax: number
  private readonly buckets = new Map<number, number>()

  constructor(options: { now?: () => number; bucketMs?: number; span?: number; perBucketMax?: number } = {}) {
    this.now = options.now ?? Date.now
    this.bucketMs = Math.max(100, options.bucketMs ?? 1000)
    this.span = Math.max(5, options.span ?? 60)
    this.perBucketMax = Math.max(1, options.perBucketMax ?? 4)
  }

  note(at?: number): void {
    const when = Number.isFinite(at) ? (at as number) : this.now()
    if (!Number.isFinite(when)) return
    const bucket = Math.floor(when / this.bucketMs)
    this.buckets.set(bucket, (this.buckets.get(bucket) ?? 0) + 1)
    const oldest = bucket - this.span + 1
    for (const key of this.buckets.keys()) {
      if (key < oldest) this.buckets.delete(key)
    }
  }

  /** One 0–1 sample per bucket, oldest first; gaps are real zeros. */
  samples(at?: number): number[] {
    const when = Number.isFinite(at) ? (at as number) : this.now()
    const end = Math.floor(when / this.bucketMs)
    const limit = Math.max(1, this.perBucketMax)
    const list: number[] = []
    for (let index = end - this.span + 1; index <= end; index += 1) {
      list.push(Math.min(1, (this.buckets.get(index) ?? 0) / limit))
    }
    return list
  }

  clear(): void {
    this.buckets.clear()
  }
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
    status: null,
    statusRaw: null,
    statusAt: null,
    sessions: [],
    history: [],
    activity: [],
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
    status: null,
    statusRaw: null,
    statusAt: null,
    sessions: [],
    history: [],
    activity: [],
    updatedAt: now
  }
}

/** Collapse repeated reports of one state into a single real transition. */
export function normalizeStatusHistory(
  rows: unknown,
  limit = 500
): Array<{ state: StatusFxStateKey; at: number }> {
  if (!Array.isArray(rows)) return []
  const sorted = rows
    .filter(
      (row): row is { state: StatusFxStateKey; at: number } =>
        Boolean(row && typeof row === 'object') &&
        typeof (row as { state?: unknown }).state === 'string' &&
        isStatusFxState((row as { state: string }).state) &&
        typeof (row as { at?: unknown }).at === 'number' &&
        Number.isFinite((row as { at: number }).at)
    )
    .map((row) => ({ state: row.state, at: row.at }))
    .sort((a, b) => a.at - b.at)
  const out: Array<{ state: StatusFxStateKey; at: number }> = []
  for (const row of sorted) {
    const last = out[out.length - 1]
    if (last && (last.state === row.state || row.at <= last.at)) continue
    out.push(row)
  }
  return out.length > limit ? out.slice(-limit) : out
}

/** Read the real transition ring left by the previous worker process. */
function readHistorySeed(env: NodeJS.ProcessEnv): UiLiveState['history'] {
  try {
    const raw = JSON.parse(readFileSync(uiLivePath(env), 'utf8')) as Record<string, unknown>
    return normalizeStatusHistory(raw.history)
  } catch {
    return []
  }
}

/** Atomic write: the injector may read the file at any moment. */
export function writeUiLive(state: UiLiveState, env: NodeJS.ProcessEnv = process.env): void {  const path = uiLivePath(env)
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
 * Writes the live file when the active agent or a real status event changes.
 * `schedule()` coalesces bursts of `agent.status.changed` events; activity is
 * a throttled flush of measured hook-event frequency, not a polling loop.
 */
export class AgentLivePublisher {
  private readonly orca: PublisherOrca
  private readonly now: () => number
  private readonly env: NodeJS.ProcessEnv
  private readonly delayMs: number
  private readonly log: (message: string) => void
  private timer: ReturnType<typeof setTimeout> | null = null
  private activityTimer: ReturnType<typeof setTimeout> | null = null
  private reading = false
  private pending = false
  private disposed = false
  private lastErrorAt = 0
  private nextEvent: LiveStatusEvent | null = null
  private lastState: UiLiveState | null = null
  private readonly historySeed: UiLiveState['history']
  private readonly meter: EventActivityMeter

  constructor(options: AgentLivePublisherOptions) {
    this.orca = options.orca
    this.now = options.now ?? Date.now
    this.env = options.env ?? process.env
    this.delayMs = Math.max(0, options.delayMs ?? DEFAULT_DELAY_MS)
    this.log = options.log ?? (() => {})
    this.meter = new EventActivityMeter({ now: this.now })
    // A worker restart must not erase real transitions that are still inside
    // the five-minute history window. Only validated timestamps survive.
    this.historySeed = readHistorySeed(this.env)
  }

  /** Coalesced update after a status event (or plugin activation). */
  schedule(event?: LiveStatusEvent): void {
    if (this.disposed) return
    if (event && typeof event.state === 'string' && Number.isFinite(event.at)) {
      this.nextEvent = { state: event.state, at: event.at }
    }
    if (this.timer !== null || this.reading) {
      this.pending = true
      return
    }
    this.timer = setTimeout(() => {
      this.timer = null
      void this.publish()
    }, this.delayMs)
  }

  /** Measured hook frequency; one write per second while events arrive. */
  noteActivity(at?: number): void {
    if (this.disposed) return
    this.meter.note(Number.isFinite(at) ? (at as number) : this.now())
    if (this.activityTimer !== null) return
    this.activityTimer = setTimeout(() => {
      this.activityTimer = null
      void this.flushActivity()
    }, 900)
  }

  /** Immediate update, for activation and tests. */
  async publishNow(event?: LiveStatusEvent): Promise<UiLiveState | null> {
    if (this.disposed || this.reading) return null
    if (event) this.nextEvent = event
    return this.publish()
  }

  private sessionsFrom(payload: unknown): LiveSession[] {
    return agentList(payload)
      .filter((row) => typeof row.sessionId === 'string' && row.sessionId.length > 0)
      .slice(0, 64)
      .map((row) => ({
        sessionId: String(row.sessionId),
        agent: typeof row.agent === 'string' && row.agent.trim() ? row.agent.trim() : null,
        state: typeof row.state === 'string' ? row.state : null,
        at: asTime(row.stateStartedAt) || null
      }))
  }

  private async publish(): Promise<UiLiveState | null> {
    if (this.disposed) return null
    this.reading = true
    const event = this.nextEvent
    this.nextEvent = null
    const withEvent = (base: UiLiveState): UiLiveState => {
      let history = normalizeStatusHistory(base.history)
      if (event) {
        const mapped = mapRawStatus(event.state)
        const last = history[history.length - 1]
        // Repeated reports of the same state are heartbeats, not transitions;
        // older events must not rewrite the newest recorded transition.
        if (!last || event.at >= last.at) {
          history = normalizeStatusHistory([...history, { state: mapped, at: event.at }])
          return {
            ...base,
            status: mapped,
            statusRaw: event.state,
            statusAt: event.at,
            history,
            activity: this.meter.samples(this.now())
          }
        }
      }
      return {
        ...base,
        history,
        activity: this.meter.samples(this.now())
      }
    }
    let next: UiLiveState
    try {
      const host = this.orca?.host
      if (!host || typeof host.call !== 'function') {
        next = withEvent(this.lastState ?? idleState('agents-unavailable', this.now()))
      } else if (typeof host.has === 'function' && !host.has('agents.list')) {
        next = withEvent(this.lastState ?? idleState('agents-unavailable', this.now()))
      } else {
        const result = await host.call('agents.list', {})
        const active = newestActiveAgent(result)
        const rows = agentList(result)
        const activeRow = active
          ? rows.find((row) => String(row.sessionId) === active.sessionId) ?? null
          : null
        const base = active
          ? active.agent
            ? stateForAgent(active.agent, this.now())
            : idleState('agent-unknown', this.now())
          : idleState('no-active-agent', this.now())
        next = withEvent({
          ...base,
          sessions: this.sessionsFrom(result),
          status: event
            ? mapRawStatus(event.state)
            : active
              ? mapRawStatus(active.state)
              : null,
          statusRaw: event ? event.state : active ? active.state : null,
          statusAt: event
            ? event.at
            : activeRow
              ? asTime(activeRow.stateStartedAt) || null
              : null,
          history: this.lastState ? [...this.lastState.history] : [...this.historySeed],
          activity: this.meter.samples(this.now())
        })
      }
    } catch (error) {
      next = withEvent(
        this.lastState
          ? { ...this.lastState, updatedAt: this.now() }
          : idleState('agents-unavailable', this.now())
      )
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
    this.lastState = { ...next, updatedAt: this.now() }
    this.writeState(this.lastState)

    if (this.pending && !this.disposed) {
      this.pending = false
      this.schedule()
    }
    return this.lastState
  }

  private async flushActivity(): Promise<void> {
    if (this.disposed) return
    if (!this.lastState) {
      await this.publish()
      return
    }
    const next: UiLiveState = {
      ...this.lastState,
      activity: this.meter.samples(this.now()),
      updatedAt: this.now()
    }
    this.lastState = next
    this.writeState(next)
  }

  private writeState(state: UiLiveState): void {
    try {
      writeUiLive(state, this.env)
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

  dispose(): void {
    this.disposed = true
    this.pending = false
    this.nextEvent = null
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    if (this.activityTimer !== null) {
      clearTimeout(this.activityTimer)
      this.activityTimer = null
    }
    this.meter.clear()
  }
}
