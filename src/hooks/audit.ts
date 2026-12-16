// The audit sink: an append-only JSONL file in the plugin's own data folder.
// Handlers only enqueue an object; a 1 s timer (or a burst of 64) writes it, so
// the hook's 2 s deadline is never spent on disk I/O. Rotation keeps two files.
import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readSync,
  renameSync,
  statSync,
  unlinkSync
} from 'node:fs'
import { join } from 'node:path'
import type {
  AuditClearResult,
  AuditEvent,
  AuditPage,
  AuditQuery,
  GuardSettings
} from '../protocol'
import { powertoolsDataDir } from '../ui/config'

export const DEFAULT_ROTATE_BYTES = 2 * 1024 * 1024
export const DEFAULT_MAX_MEMORY_EVENTS = 256
/** Read-side tail budget per file, so a 2 MiB log never loads whole. */
const TAIL_BYTES = 256 * 1024
const FLUSH_EVENTS = 64
const WRITE_PAUSE_MS = 60_000
const MAX_LINE_CHARS = 8 * 1024

const KINDS = new Set<AuditEvent['kind']>([
  'tool.before',
  'tool.after',
  'terminal.send',
  'prompt.before',
  'launch.before',
  'save.before',
  'deny',
  'status'
])
const DECISIONS = new Set<AuditEvent['decision']>(['allow', 'deny', 'observe', 'error'])

export function auditPath(env: NodeJS.ProcessEnv = process.env): string {
  return join(powertoolsDataDir(env), 'audit.jsonl')
}

export function rotatedAuditPath(env: NodeJS.ProcessEnv = process.env): string {
  return join(powertoolsDataDir(env), 'audit.1.jsonl')
}

export type AuditLogOptions = {
  env?: NodeJS.ProcessEnv
  now?: () => number
  flushMs?: number
  rotateBytes?: number
  maxMemoryEvents?: number
  /** Called once per failure period; the worker forwards it to `orca.log`. */
  onError?: (message: string) => void
}

type AuditSizes = { bytes: number; rotatedBytes: number }

function clampLimit(value: unknown, fallback: number): number {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(20_000, Math.max(1, Math.floor(number)))
}

function optionalString(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function optionalNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** Parses one line; a malformed or foreign line is skipped, never thrown. */
export function parseAuditLine(line: string): AuditEvent | null {
  if (!line || line.length > MAX_LINE_CHARS) return null
  let raw: unknown
  try {
    raw = JSON.parse(line)
  } catch {
    return null
  }
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  if (record.v !== 1) return null
  const at = optionalNumber(record.at)
  const kind = record.kind
  const decision = record.decision
  if (at === null) return null
  if (typeof kind !== 'string' || !KINDS.has(kind as AuditEvent['kind'])) return null
  if (typeof decision !== 'string' || !DECISIONS.has(decision as AuditEvent['decision'])) {
    return null
  }

  return {
    v: 1,
    at,
    kind: kind as AuditEvent['kind'],
    agent: optionalString(record.agent),
    host: optionalString(record.host) ?? 'local',
    ws: optionalString(record.ws),
    terminal: optionalString(record.terminal),
    tool: optionalString(record.tool),
    decision: decision as AuditEvent['decision'],
    rule: optionalString(record.rule),
    summary: optionalString(record.summary),
    summaryTruncated: record.summaryTruncated === true,
    callIdHash: optionalString(record.callIdHash),
    durMs: optionalNumber(record.durMs),
    bytes: optionalNumber(record.bytes),
    dropped: optionalNumber(record.dropped) ?? 0
  }
}

export class AuditLog {
  readonly path: string
  readonly rotatedPath: string
  private readonly env: NodeJS.ProcessEnv
  private readonly now: () => number
  private readonly flushMs: number
  private readonly maxMemoryEvents: number
  private readonly onError?: (message: string) => void
  private rotateBytes: number
  private queue: AuditEvent[] = []
  private dropped = 0
  private writeError: string | null = null
  private pausedUntil = 0
  private lastWrittenAt: number | null = null
  private sizes: AuditSizes = { bytes: 0, rotatedBytes: 0 }
  private timer: ReturnType<typeof setInterval> | undefined

  constructor(options: AuditLogOptions = {}) {
    this.env = options.env ?? process.env
    this.now = options.now ?? Date.now
    this.flushMs = Math.max(50, options.flushMs ?? 1000)
    this.rotateBytes = Math.max(1024, options.rotateBytes ?? DEFAULT_ROTATE_BYTES)
    this.maxMemoryEvents = Math.max(
      FLUSH_EVENTS,
      options.maxMemoryEvents ?? DEFAULT_MAX_MEMORY_EVENTS
    )
    this.onError = options.onError
    this.path = auditPath(this.env)
    this.rotatedPath = rotatedAuditPath(this.env)
    this.refreshSizes()
  }

  /** Applies `auditRotateMiB` without recreating the sink. */
  setRotateMiB(mib: number): void {
    const value = Number(mib)
    const safe = Number.isFinite(value) ? Math.min(16, Math.max(1, value)) : 2
    this.rotateBytes = Math.round(safe * 1024 * 1024)
  }

  /** Starts the 1 s flush timer; unref'd so it never holds the process open. */
  start(): void {
    if (this.timer !== undefined) return
    this.timer = setInterval(() => this.flush(), this.flushMs)
    this.timer.unref?.()
  }

  stop(): void {
    if (this.timer !== undefined) {
      clearInterval(this.timer)
      this.timer = undefined
    }
    this.flush()
  }

  /** Queue one event. Never throws and never touches disk until the flush. */
  append(event: AuditEvent): void {
    this.queue.push(event)
    while (this.queue.length > this.maxMemoryEvents) {
      this.queue.shift()
      this.dropped += 1
    }
    if (this.queue.length >= FLUSH_EVENTS) this.flush()
  }

  /** Writes everything queued. Safe to call from `deactivate`. */
  flush(): void {
    if (this.queue.length === 0) return
    const now = this.now()
    if (now < this.pausedUntil) return

    const batch = this.queue
    this.queue = []
    if (this.dropped > 0) {
      batch[0] = { ...batch[0], dropped: this.dropped }
    }

    try {
      mkdirSync(powertoolsDataDir(this.env), { recursive: true })
      const text = `${batch.map((event) => JSON.stringify(event)).join('\n')}\n`
      appendFileSync(this.path, text, 'utf8')
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const combined = [...batch, ...this.queue]
      const overflow = Math.max(0, combined.length - this.maxMemoryEvents)
      this.queue = overflow > 0 ? combined.slice(overflow) : combined
      this.dropped += overflow
      const firstFailure = this.writeError === null
      this.writeError = message
      this.pausedUntil = now + WRITE_PAUSE_MS
      if (firstFailure) this.onError?.(message)
      return
    }

    this.writeError = null
    this.pausedUntil = 0
    this.dropped = 0
    this.lastWrittenAt = now
    this.rotateIfNeeded()
    this.refreshSizes()
  }

  private rotateIfNeeded(): void {
    try {
      if (statSync(this.path).size <= this.rotateBytes) return
      // Windows refuses to rename onto an existing file.
      if (existsSync(this.rotatedPath)) unlinkSync(this.rotatedPath)
      renameSync(this.path, this.rotatedPath)
    } catch {
      // A size check or rename failure must not fail the write itself.
    }
  }

  private refreshSizes(): void {
    this.sizes = {
      bytes: this.fileSize(this.path),
      rotatedBytes: this.fileSize(this.rotatedPath)
    }
  }

  private fileSize(path: string): number {
    try {
      const stat = statSync(path)
      return stat.isFile() ? stat.size : 0
    } catch {
      return 0
    }
  }

  /** Reads at most the newest `maxBytes` of a file, newest line first. */
  private readTail(path: string, maxLines: number): string[] {
    const size = this.fileSize(path)
    if (size === 0 || maxLines <= 0) return []
    const start = Math.max(0, size - TAIL_BYTES)
    const length = size - start
    const fd = openSync(path, 'r')
    try {
      const buffer = Buffer.alloc(length)
      let read = 0
      while (read < length) {
        const count = readSync(fd, buffer, read, length - read, start + read)
        if (count <= 0) break
        read += count
      }
      let text = buffer.subarray(0, read).toString('utf8')
      if (start > 0) {
        // The first line is cut mid-way; drop it.
        const newline = text.indexOf('\n')
        text = newline === -1 ? '' : text.slice(newline + 1)
      }
      return text
        .split('\n')
        .filter((line) => line.trim().length > 0)
        .slice(-maxLines)
        .reverse()
    } finally {
      closeSync(fd)
    }
  }

  private readEvents(
    path: string,
    limit: number,
    query: AuditQuery | undefined
  ): { events: AuditEvent[]; error: string | null } {
    if (limit <= 0 || !existsSync(path)) return { events: [], error: null }
    let lines: string[]
    try {
      lines = this.readTail(path, limit)
    } catch (error) {
      return {
        events: [],
        error: error instanceof Error ? error.message : String(error)
      }
    }

    const events: AuditEvent[] = []
    for (const line of lines) {
      const event = parseAuditLine(line)
      if (!event) continue
      if (query?.kind && event.kind !== query.kind) continue
      if (query?.decision && event.decision !== query.decision) continue
      events.push(event)
      if (events.length >= limit) break
    }
    return { events, error: null }
  }

  /** Newest-first page, reading the rotated file only when the current one is short. */
  list(query?: AuditQuery, defaultLimit = 2000): AuditPage {
    // The setting is a read-side cap: a panel cannot ask for more than it.
    const max = clampLimit(defaultLimit, 2000)
    const limit = Math.min(max, clampLimit(query?.limit, max))
    this.refreshSizes()
    const currentPath = existsSync(this.path)
    const rotatedPath = existsSync(this.rotatedPath)
    const base: AuditPage = {
      available: currentPath || rotatedPath,
      path: this.path,
      bytes: this.sizes.bytes,
      rotatedBytes: this.sizes.rotatedBytes,
      limit,
      events: [],
      dropped: this.dropped,
      writeError: this.writeError
    }
    if (!base.available) return { ...base, reason: 'audit-not-found' }

    const current = this.readEvents(this.path, limit, query)
    if (current.error) {
      return { ...base, available: false, reason: 'audit-unreadable' }
    }
    const events = current.events
    if (events.length < limit && rotatedPath) {
      const rotated = this.readEvents(this.rotatedPath, limit - events.length, query)
      if (rotated.error) {
        return { ...base, available: false, reason: 'audit-unreadable' }
      }
      events.push(...rotated.events)
    }
    if (events.length === 0) return { ...base, events, reason: 'audit-empty' }
    return { ...base, events }
  }

  clear(): AuditClearResult {
    let removedFiles = 0
    for (const path of [this.path, this.rotatedPath]) {
      try {
        if (existsSync(path)) {
          unlinkSync(path)
          removedFiles += 1
        }
      } catch {
        // Report what was removed; a locked file stays and the next read shows it.
      }
    }
    this.queue = []
    this.dropped = 0
    this.writeError = null
    this.pausedUntil = 0
    this.lastWrittenAt = null
    this.refreshSizes()
    return { cleared: true, path: this.path, removedFiles }
  }

  status(): {
    path: string
    bytes: number
    rotatedBytes: number
    dropped: number
    queued: number
    writeError: string | null
    lastWrittenAt: number | null
  } {
    this.refreshSizes()
    return {
      path: this.path,
      bytes: this.sizes.bytes,
      rotatedBytes: this.sizes.rotatedBytes,
      dropped: this.dropped,
      queued: this.queue.length,
      writeError: this.writeError,
      lastWrittenAt: this.lastWrittenAt
    }
  }
}

/** The audit subset of the settings, with defaults matching the manifest. */
export const DEFAULT_GUARD_SETTINGS: GuardSettings = {
  guardMode: 'audit',
  guardShell: true,
  guardSecrets: true,
  terminalGuard: false,
  auditEnabled: true,
  auditDetail: 'meta',
  auditMaxEntries: 2000,
  auditRotateMiB: 2,
  journalLedger: false
}
