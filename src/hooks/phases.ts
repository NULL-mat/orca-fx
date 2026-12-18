// Phase timeline: an in-memory, best-effort view of what each hooked terminal
// is doing. Orca has no phase hook — phases are inferred from prompt/tool hooks
// and the authoritative `agent.status.changed` event. `blocked` and `waiting`
// stay distinct: both need a person, but they mean different things per agent.
import type { PluginEvents } from 'orca/worker'
import type { PhaseEvent, PhaseName, PhaseTerminal, PhasesSnapshot } from '../protocol'
import { hashId } from './redact'

type StatusEvent = PluginEvents['agent.status.changed']

export const MAX_PHASE_EVENTS = 200
export const MAX_PHASE_TERMINALS = 64

export type PhaseTrackerOptions = {
  now?: () => number
  maxEventsPerTerminal?: number
  maxTerminals?: number
}

export type PhaseNote = {
  terminalId?: string
  paneKey?: string
  workspaceId: string | null
  agent: string | null
  at?: number
}

type TerminalState = {
  terminal: string
  workspaceId: string | null
  agent: string | null
  events: PhaseEvent[]
  /** Time of the newest phase event (not a duration update). */
  lastAt: number
}

function terminalKey(note: PhaseNote): string {
  // Hooks do not always carry a terminal id; keep those panes separated by
  // workspace instead of collapsing every workspace into one row.
  const raw = note.terminalId ?? note.paneKey ?? (note.workspaceId ? `ws:${note.workspaceId}` : 'unknown')
  return hashId(raw)
}

export class PhaseTracker {
  private readonly now: () => number
  private readonly maxEventsPerTerminal: number
  private readonly maxTerminals: number
  private readonly terminals = new Map<string, TerminalState>()
  /** `${terminal}|${callIdHash}` → start time, for tool durations. */
  private readonly toolStarts = new Map<string, number>()

  constructor(options: PhaseTrackerOptions = {}) {
    this.now = options.now ?? Date.now
    this.maxEventsPerTerminal = Math.max(10, options.maxEventsPerTerminal ?? MAX_PHASE_EVENTS)
    this.maxTerminals = Math.max(1, options.maxTerminals ?? MAX_PHASE_TERMINALS)
  }

  private state(note: PhaseNote, at: number): TerminalState {
    const key = terminalKey(note)
    let state = this.terminals.get(key)
    if (!state) {
      state = {
        terminal: key,
        workspaceId: note.workspaceId,
        agent: note.agent,
        events: [],
        lastAt: at
      }
      this.terminals.set(key, state)
      this.trimTerminals()
    }
    if (note.workspaceId !== null) state.workspaceId = note.workspaceId
    if (note.agent) state.agent = note.agent
    return state
  }

  private trimTerminals(): void {
    while (this.terminals.size > this.maxTerminals) {
      let oldestKey: string | null = null
      let oldestAt = Number.POSITIVE_INFINITY
      for (const [key, state] of this.terminals) {
        if (state.lastAt < oldestAt) {
          oldestAt = state.lastAt
          oldestKey = key
        }
      }
      if (oldestKey === null) return
      this.terminals.delete(oldestKey)
    }
  }

  private push(state: TerminalState, event: PhaseEvent): void {
    state.events.push(event)
    if (state.events.length > this.maxEventsPerTerminal) {
      state.events.splice(0, state.events.length - this.maxEventsPerTerminal)
    }
    state.lastAt = event.at
  }

  notePrompt(note: PhaseNote): void {
    const at = note.at ?? this.now()
    const state = this.state(note, at)
    this.push(state, {
      at,
      terminal: state.terminal,
      workspaceId: note.workspaceId,
      agent: note.agent,
      phase: 'prompt'
    })
  }

  noteToolBefore(note: PhaseNote & { tool: string; callId?: string }): void {
    const at = note.at ?? this.now()
    const state = this.state(note, at)
    if (note.callId) {
      this.toolStarts.set(`${state.terminal}|${hashId(note.callId, 12)}`, at)
      // Bound the pairing map independently of the event ring.
      if (this.toolStarts.size > this.maxEventsPerTerminal * 2) {
        const first = this.toolStarts.keys().next().value
        if (first !== undefined) this.toolStarts.delete(first)
      }
    }
    this.push(state, {
      at,
      terminal: state.terminal,
      workspaceId: note.workspaceId,
      agent: note.agent,
      phase: 'tool',
      detail: note.tool
    })
  }

  /** Pairs with the earlier `tool` event; returns the duration when known. */
  noteToolAfter(note: PhaseNote & { tool: string; callId?: string }): number | null {
    const at = note.at ?? this.now()
    const state = this.state(note, at)
    const startKey = note.callId ? `${state.terminal}|${hashId(note.callId, 12)}` : null
    let durationMs: number | null = null
    if (startKey) {
      const startedAt = this.toolStarts.get(startKey)
      if (startedAt !== undefined) {
        durationMs = Math.max(0, at - startedAt)
        this.toolStarts.delete(startKey)
      }
    }

    // Update the matching open tool block instead of adding a duplicate step.
    for (let i = state.events.length - 1; i >= 0; i -= 1) {
      const event = state.events[i]
      if (event.phase !== 'tool' || event.detail !== note.tool) continue
      if (event.durationMs !== undefined) continue
      if (durationMs !== null) event.durationMs = durationMs
      if (note.agent) state.agent = note.agent
      return durationMs
    }

    this.push(state, {
      at,
      terminal: state.terminal,
      workspaceId: note.workspaceId,
      agent: note.agent,
      phase: 'tool',
      detail: note.tool,
      ...(durationMs === null ? {} : { durationMs })
    })
    return durationMs
  }

  noteGuardDeny(note: PhaseNote & { rule?: string | null }): void {
    const at = note.at ?? this.now()
    const state = this.state(note, at)
    this.push(state, {
      at,
      terminal: state.terminal,
      workspaceId: note.workspaceId,
      agent: note.agent,
      phase: 'guard-deny',
      ...(note.rule ? { detail: note.rule } : {})
    })
  }

  /** The authoritative status event; `blocked` is never folded into `waiting`. */
  noteStatus(event: StatusEvent): void {
    const at = Number.isFinite(event.receivedAt) ? event.receivedAt : this.now()
    const state = this.state(
      {
        terminalId: event.terminalId,
        paneKey: event.paneKey,
        workspaceId: event.workspaceId,
        agent: null,
        at
      },
      at
    )
    const phase: PhaseName = event.state
    this.push(state, {
      at,
      terminal: state.terminal,
      workspaceId: event.workspaceId,
      agent: state.agent,
      phase,
      ...(event.mainAgent?.outcome ? { detail: event.mainAgent.outcome } : {})
    })
  }

  snapshot(): PhasesSnapshot {
    const terminals: PhaseTerminal[] = [...this.terminals.values()]
      .map((state) => {
        const last = state.events.at(-1)
        return {
          terminal: state.terminal,
          workspaceId: state.workspaceId,
          agent: state.agent,
          current: last?.phase ?? 'waiting',
          since: last?.at ?? state.lastAt,
          events: state.events.map((event) => ({ ...event }))
        }
      })
      .sort((a, b) => b.since - a.since)
    return { generatedAt: this.now(), terminals }
  }

  stats(): { terminals: number; events: number } {
    let events = 0
    for (const state of this.terminals.values()) events += state.events.length
    return { terminals: this.terminals.size, events }
  }

  clear(): void {
    this.terminals.clear()
    this.toolStarts.clear()
  }
}
