// Read-only journal ledger for Guard.
//
// Orca's `agent-session-domain.db` keeps an internal, non-public `journal_items`
// table with real `session_id` values. This module reads only the selected
// sessions, only the item kinds Guard needs, and deliberately drops every free
// text field: message bodies, prompts, tool input/output, diff patches, question
// text and credentials never enter the returned payload.
//
// Follows `orca-db.ts`: read-only connection, `PRAGMA query_only = ON`, a
// schema probe instead of throwing, and a per-session cache keyed by the
// database/WAL stamp. The database belongs to Orca; nothing here writes to it.
import { existsSync } from 'node:fs'
import type {
  JournalEvent,
  JournalResponse,
  JournalSchema,
  JournalSession
} from '../protocol'
import {
  basename,
  commandName,
  hashId,
  hashText,
  safeSummary
} from '../hooks/redact'
import {
  cacheTtlMs,
  databaseStamp,
  loadSqlite,
  resolveOrcaSessionDbPath,
  type DatabaseSyncCtor,
  type SqliteDatabase
} from './orca-db'

/** Caps that keep one response well under the 1 MiB worker result limit. */
export const MAX_JOURNAL_SESSIONS = 8
export const MAX_JOURNAL_EVENTS = 400
/** Response-wide budget; 8 × 400 events would otherwise approach 1 MiB. */
export const MAX_TOTAL_EVENTS = 1200

/** Item kinds Guard turns into exact events. `status` is filtered to compaction. */
const JOURNAL_KINDS = [
  'tool-call',
  'question',
  'approval',
  'diff',
  'status',
  'agent-start',
  'agent-handoff'
] as const

/** Required columns, verified before any query runs. */
const REQUIRED_COLUMNS = [
  'session_id',
  'kind',
  'payload_json',
  'sequence',
  'item_id',
  'revision',
  'subagent_row',
  'subagent_group_key',
  'producer_agent_id',
  'producer_parent_ref',
  'turn_id'
] as const

/**
 * `observedAt` is not a column in Orca 1.4.310; it lives in `payload_json`.
 * A future schema may add it, so it is read when present but never required.
 */
const OPTIONAL_COLUMN = 'observedAt'

const KIND_SQL = JOURNAL_KINDS.map(() => '?').join(', ')
const MAX_TOOL_CHARS = 64
const MAX_BASENAME_CHARS = 96

type RecordValue = Record<string, unknown>

type JournalRow = {
  item_id?: unknown
  revision?: unknown
  sequence?: unknown
  kind?: unknown
  payload_json?: unknown
  subagent_row?: unknown
  subagent_group_key?: unknown
  producer_agent_id?: unknown
  producer_parent_ref?: unknown
  turn_id?: unknown
  observedAt?: unknown
}

type CacheEntry = {
  stamp: string
  at: number
  session: JournalSession
  skipped: number
}

export type ReadJournalOptions = {
  dbPath?: string
  /** `false` returns `reason: 'disabled'` without opening the database. */
  enabled?: boolean
  /** Test seams. */
  databaseSync?: DatabaseSyncCtor | null
  ttlMs?: number
  maxSessions?: number
  eventLimit?: number
}

const cache = new Map<string, CacheEntry>()
const counters = { hits: 0, misses: 0 }

function asRecord(value: unknown): RecordValue | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as RecordValue)
    : null
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim()) {
    const number = Number(value)
    return Number.isFinite(number) ? number : null
  }
  return null
}

function asNonNegative(value: unknown): number | null {
  const number = asNumber(value)
  return number !== null && number >= 0 ? number : null
}

function asTimestamp(value: unknown): number | null {
  const number = asNumber(value)
  return number !== null && number > 0 ? number : null
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const number = Math.floor(Number(value))
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

function payloadOf(text: unknown): RecordValue | null {
  if (typeof text !== 'string') return null
  try {
    const parsed: unknown = JSON.parse(text)
    return asRecord(parsed)
  } catch {
    return null
  }
}

/** Redacted first token/name, used for both tool names and command tokens. */
function safeToken(value: unknown, maxChars = MAX_TOOL_CHARS): string | null {
  const text = asString(value)
  if (!text) return null
  const token = commandName(text) || text
  const summary = safeSummary(token, maxChars)
  return summary.text || null
}

/** Redacted basename; the directory and file contents never leave the DB. */
function safeBasename(value: unknown, maxChars = MAX_BASENAME_CHARS): string | null {
  const text = asString(value)
  if (!text) return null
  const summary = safeSummary(basename(text), maxChars)
  return summary.text || null
}

function fileBasename(input: RecordValue | null): string | null {
  if (!input) return null
  for (const key of ['file_path', 'filePath', 'path', 'notebook_path']) {
    const value = input[key]
    if (typeof value === 'string' && value.trim()) return safeBasename(value)
  }
  return null
}

/** First command token only, from the few input fields that carry a command. */
function commandToken(input: RecordValue | null): string | null {
  if (!input) return null
  for (const key of ['command', 'cmd', 'script']) {
    const value = input[key]
    if (typeof value === 'string' && value.trim()) return safeToken(value)
  }
  return null
}

function emptySchema(checkedAt: number): JournalSchema {
  return { ok: false, checkedAt, schemaVersion: null, missing: [], notes: [] }
}

function probeSchema(db: SqliteDatabase, checkedAt: number): JournalSchema {
  const schema = emptySchema(checkedAt)

  try {
    const version = db.prepare('PRAGMA user_version').get() as RecordValue | undefined
    const value = asNumber(version?.user_version)
    schema.schemaVersion = value
  } catch {
    schema.notes.push('user_version could not be read')
  }

  let columns: string[] = []
  try {
    const rows = db.prepare('PRAGMA table_info(journal_items)').all() as RecordValue[]
    columns = rows.map((row) => String(row.name ?? '')).filter(Boolean)
  } catch {
    schema.missing.push('journal_items')
    return schema
  }

  if (!columns.length) {
    schema.missing.push('journal_items')
    return schema
  }

  for (const column of REQUIRED_COLUMNS) {
    if (!columns.includes(column)) schema.missing.push(`journal_items.${column}`)
  }
  if (!columns.includes(OPTIONAL_COLUMN)) {
    schema.notes.push('journal_items.observedAt is absent; using payload.observedAt')
  }
  schema.ok = schema.missing.length === 0
  return schema
}

function questionShape(body: RecordValue): NonNullable<JournalEvent['question']> {
  const questions = asArray(body.questions).filter(asRecord)
  const directOptions = asArray(body.options)
  // `questions[*].options` is the canonical multi-question shape; the flat
  // `options` array is a legacy single-question shape. Do not count both.
  let optionCount = directOptions.length
  if (questions.length) {
    optionCount = 0
    for (const question of questions) {
      optionCount += asArray(question.options).length
    }
  }
  const resolution = asRecord(body.resolution)
  const state = asString(resolution?.state)
  return {
    questionCount: questions.length || 1,
    optionCount,
    // A resolution record with no state is still a resolution; `pending`
    // explicitly means it is not resolved.
    resolved: resolution !== null && (state === null || state !== 'pending'),
    state
  }
}

function agentShape(
  kind: 'agent-start' | 'agent-handoff',
  body: RecordValue
): NonNullable<JournalEvent['agent']> {
  const holder = kind === 'agent-start' ? asRecord(body.worker) : asRecord(body.agent)
  const party = asRecord(holder?.party)
  const dispatchId = asString(body.dispatchId)
  const launchId = asString(body.launchId)
  const workerSession = asString(party?.orcaSessionId)
  return {
    event: kind,
    agent: safeToken(holder?.agent, 64),
    dispatchIdHash: dispatchId ? hashId(dispatchId, 12) : null,
    workerSessionIdHash: workerSession ? hashText(workerSession, 12) : null,
    launchIdHash: launchId ? hashId(launchId, 12) : null
  }
}

function subagentShape(row: JournalRow): JournalEvent['subagent'] {
  const isRow = asNumber(row.subagent_row) === 1
  const groupKey = asString(row.subagent_group_key)
  const producer = asString(row.producer_agent_id)
  const parent = asString(row.producer_parent_ref)
  if (!isRow && !groupKey && !producer && !parent) return null
  return {
    row: isRow,
    groupKeyHash: groupKey ? hashText(groupKey, 16) : null,
    producerAgentIdHash: producer ? hashId(producer, 12) : null,
    parentRefHash: parent ? hashId(parent, 12) : null
  }
}

function eventFromRow(
  row: JournalRow,
  sessionId: string,
  hasObservedAtColumn: boolean
): JournalEvent | null {
  const payload = payloadOf(row.payload_json)
  if (!payload) return null

  const body = asRecord(payload.body) ?? {}
  const kind = asString(row.kind) ?? asString(body.kind)
  if (!kind || !(JOURNAL_KINDS as readonly string[]).includes(kind)) return null

  const sequence = asNumber(row.sequence) ?? asNumber(payload.sequence)
  if (sequence === null) return null

  const observedAt = hasObservedAtColumn
    ? asTimestamp(row.observedAt)
    : asTimestamp(payload.observedAt)
  const at = observedAt ?? asTimestamp(payload.observedAt)
  const itemId = asString(row.item_id) ?? asString(payload.itemId) ?? `${sequence}`
  const revision = asNumber(row.revision) ?? asNumber(payload.revision) ?? 0
  const input = asRecord(body.input)
  const callId = asString(body.callId)
  const turnScope = asRecord(body.turnScope)
  const turnId = asString(row.turn_id) ?? asString(turnScope?.turnItemId)

  const event: JournalEvent = {
    id: `journal:${sequence}:${hashText(itemId, 12)}:${revision}`,
    sessionId,
    sequence,
    at,
    kind: kind as JournalEvent['kind'],
    tool: kind === 'tool-call' || kind === 'diff' ? safeToken(body.name) : null,
    callIdHash: callId ? hashId(callId, 12) : null,
    state: kind === 'tool-call' ? safeToken(body.state, 24) : null,
    durationMs: kind === 'tool-call' ? asNonNegative(body.durationMs) : null,
    basename:
      kind === 'diff'
        ? safeBasename(body.path)
        : kind === 'tool-call'
          ? fileBasename(input)
          : null,
    command: kind === 'tool-call' ? commandToken(input) : null,
    question:
      kind === 'question' || kind === 'approval' ? questionShape(body) : null,
    diff: kind === 'diff' ? { basename: safeBasename(body.path), fileCount: 1 } : null,
    compaction: null,
    agent:
      kind === 'agent-start' || kind === 'agent-handoff'
        ? agentShape(kind, body)
        : null,
    subagent: subagentShape(row),
    turnIdHash: turnId ? hashId(turnId, 12) : null
  }

  if (kind === 'status') {
    // Only compaction statuses are timeline events; every other status is
    // free text and must not be returned.
    const presentation = asString(body.presentation)
    const compaction = asRecord(body.compaction)
    const tokensBefore = asNonNegative(compaction?.tokensBefore)
    const tokensAfter = asNonNegative(compaction?.tokensAfter)
    const isCompaction =
      presentation === 'compaction' || asString(body.kind) === 'compaction' || compaction !== null
    if (!isCompaction) return null
    event.compaction = {
      tokensBefore,
      tokensAfter,
      presentation: presentation ? safeToken(presentation, 32) : null
    }
  }

  return event
}

type SessionRead = { session: JournalSession; skipped: number }

function readSession(
  db: SqliteDatabase,
  sessionId: string,
  limit: number,
  hasHiddenColumn: boolean,
  hasObservedAtColumn: boolean
): SessionRead {
  const hidden = hasHiddenColumn ? ' AND hidden = 0' : ''
  const countRow = db
    .prepare(
      `SELECT COUNT(*) AS n FROM journal_items
       WHERE session_id = ? AND kind IN (${KIND_SQL})${hidden}`
    )
    .get(sessionId, ...JOURNAL_KINDS) as RecordValue | undefined
  const total = asNumber(countRow?.n) ?? 0

  // Newest first so the cap keeps the most recent activity, then reverse so
  // the timeline stays oldest first.
  const columns = [
    'item_id',
    'revision',
    'sequence',
    'kind',
    'payload_json',
    'subagent_row',
    'subagent_group_key',
    'producer_agent_id',
    'producer_parent_ref',
    'turn_id'
  ]
  if (hasObservedAtColumn) columns.push(OPTIONAL_COLUMN)
  const rows = db
    .prepare(
      `SELECT ${columns.join(', ')} FROM journal_items
       WHERE session_id = ? AND kind IN (${KIND_SQL})${hidden}
       ORDER BY sequence DESC, item_id DESC
       LIMIT ?`
    )
    .all(sessionId, ...JOURNAL_KINDS, limit) as JournalRow[]

  const events: JournalEvent[] = []
  let skipped = 0
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const event = eventFromRow(rows[index], sessionId, hasObservedAtColumn)
    if (event) events.push(event)
    else skipped += 1
  }

  return {
    session: {
      sessionId,
      events,
      total,
      limit,
      truncated: total > rows.length
    },
    skipped
  }
}

function normalizeSessionIds(input: unknown): {
  requested: number
  ids: string[]
} {
  const raw = asArray(input)
  const seen = new Set<string>()
  const ids: string[] = []
  for (const value of raw) {
    if (typeof value !== 'string') continue
    const id = value.trim()
    if (!id || id.length > 200 || seen.has(id)) continue
    seen.add(id)
    ids.push(id)
  }
  return { requested: raw.length, ids }
}

function unavailable(
  dbPath: string,
  generatedAt: number,
  schema: JournalSchema,
  reason: string,
  requested: number,
  notes: string[] = []
): JournalResponse {
  return {
    available: false,
    reason,
    dbPath,
    generatedAt,
    schema,
    sessions: [],
    coverage: {
      requested,
      queried: 0,
      capped: 0,
      maxSessions: MAX_JOURNAL_SESSIONS,
      maxEventsPerSession: MAX_JOURNAL_EVENTS,
      eventLimit: MAX_JOURNAL_EVENTS,
      eventBudget: MAX_TOTAL_EVENTS,
      budgetCapped: false,
      totalEvents: 0,
      truncatedSessions: 0,
      skippedEvents: 0,
      cache: { hits: counters.hits, misses: counters.misses, ttlMs: cacheTtlMs() },
      notes
    }
  }
}

function columnsOf(db: SqliteDatabase): string[] {
  try {
    return (db.prepare('PRAGMA table_info(journal_items)').all() as RecordValue[])
      .map((row) => String(row.name ?? ''))
      .filter(Boolean)
  } catch {
    return []
  }
}

/**
 * Read a bounded, redacted journal ledger for the given sessions.
 *
 * If `enabled` is false, the database is missing, `node:sqlite` is unavailable
 * or the schema probe fails, the result is `{ available: false, reason }` and
 * the caller leaves the existing Guard view unchanged.
 */
export function readJournal(
  sessionIds: unknown,
  options: ReadJournalOptions = {}
): JournalResponse {
  const generatedAt = Date.now()
  const dbPath = options.dbPath ?? resolveOrcaSessionDbPath()
  const { requested, ids } = normalizeSessionIds(sessionIds)
  const maxSessions = clampInt(
    options.maxSessions,
    MAX_JOURNAL_SESSIONS,
    1,
    MAX_JOURNAL_SESSIONS * 4
  )
  const eventLimit = clampInt(
    options.eventLimit,
    MAX_JOURNAL_EVENTS,
    1,
    MAX_JOURNAL_EVENTS * 5
  )
  const ttl = options.ttlMs ?? cacheTtlMs()
  const schema = emptySchema(generatedAt)

  if (options.enabled === false) {
    return unavailable(dbPath, generatedAt, schema, 'disabled', requested, [
      'journalLedger is off; the internal journal is not read.'
    ])
  }
  if (!existsSync(dbPath)) {
    return unavailable(dbPath, generatedAt, schema, 'database-not-found', requested, [
      'Orca agent-session-domain.db was not found.'
    ])
  }

  const DatabaseSyncCtor =
    options.databaseSync === undefined ? loadSqlite() : options.databaseSync
  if (!DatabaseSyncCtor) {
    return unavailable(dbPath, generatedAt, schema, 'sqlite-unavailable', requested, [
      'node:sqlite is not available in this Node build.'
    ])
  }

  const stamp = databaseStamp(dbPath)
  const capped = Math.max(0, ids.length - maxSessions)
  const queried = ids.slice(0, maxSessions)
  const sessions: JournalSession[] = []
  const notes: string[] = []
  let skippedEvents = 0
  let totalEvents = 0
  let truncatedSessions = 0
  let budgetCapped = false
  let remainingBudget = MAX_TOTAL_EVENTS

  let db: SqliteDatabase | undefined
  try {
    db = new DatabaseSyncCtor(dbPath, { readOnly: true })
    db.exec('PRAGMA query_only = ON; PRAGMA busy_timeout = 2000;')

    const probe = probeSchema(db, generatedAt)
    Object.assign(schema, probe)
    if (!probe.ok) {
      notes.push('journal_items schema did not match the required columns.')
      return unavailable(dbPath, generatedAt, schema, 'schema-mismatch', requested, notes)
    }

    const columns = columnsOf(db)
    const hasHidden = columns.includes('hidden')
    const hasObservedAt = columns.includes(OPTIONAL_COLUMN)

    for (const sessionId of queried) {
      // The response budget can shrink a later session's page; keep it in the
      // cache key so a small page is never reused for a larger request.
      const sessionLimit = Math.max(0, Math.min(eventLimit, remainingBudget))
      const key = `${dbPath}\u0000${sessionId}\u0000${sessionLimit}`
      const cached = cache.get(key)
      if (cached && cached.stamp === stamp && generatedAt - cached.at < ttl) {
        counters.hits += 1
        sessions.push(cached.session)
        skippedEvents += cached.skipped
      } else {
        counters.misses += 1
        const read = readSession(db, sessionId, sessionLimit, hasHidden, hasObservedAt)
        cache.set(key, {
          stamp,
          at: generatedAt,
          session: read.session,
          skipped: read.skipped
        })
        sessions.push(read.session)
        skippedEvents += read.skipped
      }
      const last = sessions[sessions.length - 1]
      totalEvents += last.events.length
      remainingBudget = Math.max(0, remainingBudget - last.events.length)
      if (last.truncated) {
        truncatedSessions += 1
        if (sessionLimit < eventLimit) budgetCapped = true
      }
    }

    if (capped > 0) {
      notes.push(`${capped} session id(s) were not queried (cap ${maxSessions}).`)
    }
    if (budgetCapped) {
      notes.push(
        `The ${MAX_TOTAL_EVENTS}-event response budget cut at least one session's page; older events were omitted.`
      )
    }
    if (truncatedSessions > 0) {
      notes.push(
        `${truncatedSessions} session(s) exceeded ${eventLimit} journal events; older events were omitted.`
      )
    }
    if (skippedEvents > 0) {
      notes.push(
        `${skippedEvents} journal item(s) had malformed or non-timeline payloads and were skipped.`
      )
    }
    notes.push(
      'journal_items is an internal Orca schema; only tool names, states, timestamps, hashed ids, redacted basenames and counts are returned.'
    )
    for (const note of probe.notes) if (!notes.includes(note)) notes.push(note)

    return {
      available: true,
      dbPath,
      generatedAt,
      schema,
      sessions,
      coverage: {
        requested,
        queried: queried.length,
        capped,
        maxSessions,
        maxEventsPerSession: eventLimit,
        eventLimit,
        eventBudget: MAX_TOTAL_EVENTS,
        budgetCapped,
        totalEvents,
        truncatedSessions,
        skippedEvents,
        cache: { hits: counters.hits, misses: counters.misses, ttlMs: ttl },
        notes
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    notes.push(`journal read failed: ${message}`)
    return unavailable(dbPath, generatedAt, schema, 'journal-read-failed', requested, notes)
  } finally {
    try {
      db?.close()
    } catch {
      // Closing a read-only connection is best effort.
    }
  }
}

/** Tests only: clear the per-session cache and counters. */
export function resetJournalCache(): void {
  cache.clear()
  counters.hits = 0
  counters.misses = 0
}
