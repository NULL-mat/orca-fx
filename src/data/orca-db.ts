import { existsSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type {
  DashboardSnapshot,
  DatasetDiagnostics,
  SessionRequestView,
  SnapshotFilters,
  StatusTotals
} from '../protocol'
import {
  buildSessionView,
  buildSnapshot,
  mergeProviderTurns,
  mergeTurns,
  summarizeDataset,
  summarizeTurns,
  type Dataset,
  type RawTurn
} from '../metrics/aggregate'
import { readAntigravityTurns } from './antigravity-db'

const require = createRequire(import.meta.url)

export type SqliteStatement = {
  all(...params: unknown[]): unknown[]
  get(...params: unknown[]): unknown
}
export type SqliteDatabase = {
  exec(sql: string): void
  prepare(sql: string): SqliteStatement
  close(): void
}
export type DatabaseSyncCtor = new (
  path: string,
  options?: { readOnly?: boolean }
) => SqliteDatabase

let sqliteModule: { DatabaseSync: DatabaseSyncCtor } | null | undefined
let sqliteLoadError: string | null = null

/**
 * Load `node:sqlite` lazily so a Node build without it cannot crash the worker
 * at import time. Mirrors the vendored parser's `hasSqlite` degradation.
 */
export function loadSqlite(): DatabaseSyncCtor | null {  if (sqliteModule !== undefined) return sqliteModule?.DatabaseSync ?? null
  try {
    const loaded = require('node:sqlite') as { DatabaseSync?: unknown }
    if (typeof loaded.DatabaseSync === 'function') {
      sqliteModule = { DatabaseSync: loaded.DatabaseSync as DatabaseSyncCtor }
      return sqliteModule.DatabaseSync
    }
    sqliteLoadError = 'node:sqlite does not export DatabaseSync'
  } catch (error) {
    sqliteLoadError = error instanceof Error ? error.message : String(error)
  }
  sqliteModule = null
  return null
}

export function sqliteAvailable(): boolean {
  return loadSqlite() !== null
}

type SessionRecord = {
  provider?: unknown
  options?: { model?: unknown } | null
  location?: { workspaceId?: unknown } | null
  providerHandleChain?: { handle?: { resumeCursor?: unknown } | null }[] | null
}

type SessionInfo = {
  provider: string | null
  model: string | null
  workspaceId: string | null
}

type SessionRow = {
  session_id: string
  record_json: string
}

type ContextUsage = {
  used?:
    | {
        usage?: Record<string, unknown> | null
        usedTokens?: unknown
        windowTokens?: unknown
      }
    | null
  window?: { tokens?: unknown } | null
}

type TurnBody = {
  turnId?: unknown
  state?: unknown
  outcome?: unknown
  startedAt?: unknown
  completedAt?: unknown
  /** Whole-request wall time, when Orca records it (throttled providers). */
  durationMs?: unknown
  contextUsage?: ContextUsage | null
}

type TurnItem = {
  body?: TurnBody | null
}

/** Journal columns extracted by SQLite JSON1, so payload_json is never copied. */
type ExtractedTurnRow = {
  row_id: number | null
  session_id: string
  item_id: string
  turn_id: unknown
  started_at: unknown
  completed_at: unknown
  duration_ms: unknown
  input_tokens: unknown
  cache_read_tokens: unknown
  cache_creation_tokens: unknown
  output_tokens: unknown
  ctx_used_tokens: unknown
  ctx_used_window_tokens: unknown
  ctx_window_tokens: unknown
  has_usage: unknown
  state: unknown
  outcome: unknown
}

type PayloadTurnRow = {
  row_id?: number | null
  session_id: string
  item_id: string
  payload_json: string
}

type TurnRead = {
  ok: boolean
  rows: RawTurn[]
  rowsRead: number
  /** Highest rowid consumed by this read, when rowid was available. */
  lastRowId: number | null
  /** True when the read had to fall back to a full scan. */
  full: boolean
  /** True when a full read reached the journal turn cap. */
  truncated: boolean
}

export type ReadDatasetOptions = {
  /** Test seam: pass null to exercise the `sqlite-unavailable` path. */
  databaseSync?: DatabaseSyncCtor | null
  /** Override the cache TTL in milliseconds (tests only). */
  ttlMs?: number
  /** Override the journal turn cap (tests only). */
  turnLimit?: number
}

/** Default journal turn cap; exported for diagnostics and tests. */
export const TURN_LIMIT = 5000
const DEFAULT_TURN_LIMIT = TURN_LIMIT
/**
 * Journal items are append-only in normal use, but turn rows can be updated
 * after their first insert. Re-read a small rowid overlap on every
 * incremental pass and fall back to a full scan at this interval.
 */
const FULL_REFRESH_MS = 5 * 60_000
const INCREMENTAL_OVERLAP_ROWS = 200
const INCREMENTAL_LIMIT = 10_000
const USAGE_PATH = '$.body.contextUsage.used.usage'
/** A turn with either per-turn usage or a reported context occupancy. */
const TURN_PREDICATE = `kind = 'turn' AND (json_type(payload_json, '${USAGE_PATH}') = 'object' OR json_type(payload_json, '$.body.contextUsage.used.usedTokens') IN ('integer', 'real'))`

/**
 * The cache must outlive at least two refresh ticks, otherwise every 15s
 * refresh would leave the cache immediately and rescan the 139 MB journal.
 */
const MIN_CACHE_TTL_MS = 30_000
let refreshSeconds = 15

/** Called by the worker when `refreshSeconds` is read or changes. */
export function setRefreshSeconds(value: unknown): void {
  const number = Number(value)
  refreshSeconds = Number.isFinite(number) ? Math.min(300, Math.max(5, number)) : 15
}

export function cacheTtlMs(seconds: number = refreshSeconds): number {
  return Math.max(MIN_CACHE_TTL_MS, Math.round(seconds * 2000))
}

type CacheEntry = {
  stamp: string
  dataset: Dataset
  /** Journal turns before the Antigravity replacement is applied. */
  baseTurns: RawTurn[]
  items: number
  lastRowId: number
  /** Highest journal rowid seen, so a capped page can be resumed. */
  maxRowId: number
  fullReadAt: number
  generatedAt: number
  journalTurns: number
  turnLimit: number
  truncated: boolean
}

type Counters = {
  cacheHits: number
  cacheMisses: number
  incrementalReads: number
  fullReads: number
  antigravityRefresh: number
}

const cache = new Map<string, CacheEntry>()
const counters = new Map<string, Counters>()
const diagnostics = new Map<string, DatasetDiagnostics>()

const compactFormatter = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1
})

export function formatCompact(value: number): string {
  return compactFormatter.format(Number.isFinite(value) ? value : 0)
}

export function resolveOrcaDataDir(env: NodeJS.ProcessEnv = process.env): string {
  if (env.ORCA_USER_DATA_PATH) return env.ORCA_USER_DATA_PATH
  switch (process.platform) {
    case 'win32':
      return join(env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'orca')
    case 'darwin':
      return join(homedir(), 'Library', 'Application Support', 'orca')
    default:
      return join(env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'orca')
  }
}

export function resolveOrcaSessionDbPath(env: NodeJS.ProcessEnv = process.env): string {
  return join(resolveOrcaDataDir(env), 'agent-session-domain.db')
}

function fileStamp(path: string): string {
  try {
    const stat = statSync(path)
    return `${stat.mtimeMs}:${stat.size}`
  } catch {
    return 'missing'
  }
}

function fileBytes(path: string): number | null {
  try {
    const stat = statSync(path)
    return stat.isFile() ? stat.size : null
  } catch {
    return null
  }
}

export function databaseStamp(path: string): string {
  return `${fileStamp(path)}|${fileStamp(`${path}-wal`)}`
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function asTokenCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

function asTimestamp(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

function asDuration(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

/** Context counts may legitimately be zero, unlike token usage. */
function asCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

/**
 * Orca stores the model for ACP agents (Antigravity) in the latest
 * `providerHandleChain[].handle.resumeCursor` JSON, not in `options.model`.
 */
function resolveModel(record: SessionRecord): string | null {
  const direct = asString(record.options?.model)
  if (direct) return direct

  const chain = Array.isArray(record.providerHandleChain) ? record.providerHandleChain : []
  for (let index = chain.length - 1; index >= 0; index -= 1) {
    const cursor = chain[index]?.handle?.resumeCursor
    if (typeof cursor !== 'string') continue
    try {
      const parsed = JSON.parse(cursor) as { model?: unknown }
      const model = asString(parsed.model)
      if (model) return model
    } catch {
      // Ignore a malformed cursor and keep looking at older handles.
    }
  }
  return null
}

function unavailableDataset(
  dbPath: string,
  reason: string,
  turnLimit: number = DEFAULT_TURN_LIMIT
): Dataset {
  return {
    available: false,
    reason,
    dbPath,
    generatedAt: Date.now(),
    sessions: 0,
    items: 0,
    workspaceCount: 0,
    turns: [],
    journalTurns: 0,
    turnLimit,
    truncated: false
  }
}

function countersFor(dbPath: string): Counters {
  let value = counters.get(dbPath)
  if (!value) {
    value = {
      cacheHits: 0,
      cacheMisses: 0,
      incrementalReads: 0,
      fullReads: 0,
      antigravityRefresh: 0
    }
    counters.set(dbPath, value)
  }
  return value
}

function idleDiagnostics(dbPath: string): DatasetDiagnostics {
  const value = countersFor(dbPath)
  return {
    dbPath,
    mode: 'idle',
    cacheHit: false,
    cacheHits: value.cacheHits,
    cacheMisses: value.cacheMisses,
    incrementalReads: value.incrementalReads,
    fullReads: value.fullReads,
    antigravityRefresh: value.antigravityRefresh,
    lastReadAt: null,
    lastQueryMs: null,
    lastTotalMs: null,
    lastRowsRead: 0,
    newRows: 0,
    maxRowId: null,
    dbBytes: fileBytes(dbPath),
    walBytes: fileBytes(`${dbPath}-wal`),
    turns: 0,
    items: 0,
    sessions: 0,
    turnsLoaded: 0,
    turnLimit: DEFAULT_TURN_LIMIT,
    truncated: false,
    error: null
  }
}

/** Last read diagnostics, without triggering a new database read. */
export function getDatasetDiagnostics(
  dbPath: string = resolveOrcaSessionDbPath()
): DatasetDiagnostics {
  return diagnostics.get(dbPath) ?? idleDiagnostics(dbPath)
}

function recordDiagnostics(
  dbPath: string,
  counter: Counters,
  patch: Partial<DatasetDiagnostics> & Pick<DatasetDiagnostics, 'mode' | 'cacheHit'>
): DatasetDiagnostics {
  const previous = diagnostics.get(dbPath) ?? idleDiagnostics(dbPath)
  const next: DatasetDiagnostics = {
    ...previous,
    ...patch,
    dbBytes: fileBytes(dbPath),
    walBytes: fileBytes(`${dbPath}-wal`),
    cacheHits: counter.cacheHits,
    cacheMisses: counter.cacheMisses,
    incrementalReads: counter.incrementalReads,
    fullReads: counter.fullReads,
    antigravityRefresh: counter.antigravityRefresh
  }
  diagnostics.set(dbPath, next)
  return next
}

function parseSessionRows(rows: SessionRow[]): Map<string, SessionInfo> {
  const sessions = new Map<string, SessionInfo>()
  for (const row of rows) {
    let record: SessionRecord = {}
    try {
      record = JSON.parse(row.record_json) as SessionRecord
    } catch {
      // A malformed record should not hide the rest of the database.
    }
    sessions.set(row.session_id, {
      provider: asString(record.provider),
      model: resolveModel(record),
      workspaceId: asString(record.location?.workspaceId)
    })
  }
  return sessions
}

function readSessionRows(db: SqliteDatabase): Map<string, SessionInfo> {
  const rows = db
    .prepare('SELECT session_id, record_json FROM agent_session_records')
    .all() as SessionRow[]
  return parseSessionRows(rows)
}

function usageTokenCount(usage: Record<string, unknown> | null | undefined, key: string): number {
  return asTokenCount(usage?.[key])
}

function usageContextUsed(usage: Record<string, unknown> | null | undefined): number | null {
  if (!usage) return null
  const input = usageTokenCount(usage, 'inputTokens')
  const cacheRead = usageTokenCount(usage, 'cacheReadInputTokens')
  const cacheCreation = usageTokenCount(usage, 'cacheCreationInputTokens')
  return input + cacheRead + cacheCreation
}

function contextFromUsage(contextUsage: ContextUsage | null | undefined): {
  hasUsage: boolean
  used: number | null
  window: number | null
} {
  const usage = contextUsage?.used?.usage
  const hasUsage = Boolean(usage && typeof usage === 'object')
  const reportedUsed = asCount(contextUsage?.used?.usedTokens)
  const window =
    asCount(contextUsage?.used?.windowTokens) ?? asCount(contextUsage?.window?.tokens)
  return {
    hasUsage,
    used: reportedUsed ?? (hasUsage ? usageContextUsed(usage) : null),
    window
  }
}

function durationFrom(startedAt: number | null, completedAt: number | null): number | null {
  return startedAt !== null && completedAt !== null && completedAt >= startedAt
    ? completedAt - startedAt
    : null
}

function turnFromExtracted(row: ExtractedTurnRow, sessions: Map<string, SessionInfo>): RawTurn {
  const info = sessions.get(row.session_id)
  // SQLite JSON1 reports a missing `usage` object as has_usage = 0; `report`
  // turns still carry usedTokens/windowTokens and join counts/context.
  const hasUsage = Number(row.has_usage) === 1
  const inputTokens = asTokenCount(row.input_tokens)
  const cacheReadTokens = asTokenCount(row.cache_read_tokens)
  const cacheCreationTokens = asTokenCount(row.cache_creation_tokens)
  const startedAt = asTimestamp(row.started_at)
  const completedAt = asTimestamp(row.completed_at)
  const usageUsed = hasUsage
    ? inputTokens + cacheReadTokens + cacheCreationTokens
    : null
  const contextUsed = asCount(row.ctx_used_tokens) ?? usageUsed
  const contextWindow = asCount(row.ctx_used_window_tokens) ?? asCount(row.ctx_window_tokens)

  return {
    id: row.item_id,
    sessionId: row.session_id,
    turnId: asString(row.turn_id),
    provider: info?.provider ?? null,
    model: info?.model ?? null,
    workspaceId: info?.workspaceId ?? null,
    startedAt,
    completedAt,
    durationMs: asDuration(row.duration_ms) ?? durationFrom(startedAt, completedAt),
    ttftMs: null,
    streamingMs: null,
    hasUsage,
    contextUsedTokens: contextUsed,
    contextWindowTokens: contextWindow,
    inputTokens,
    cacheReadTokens,
    cacheCreationTokens,
    outputTokens: asTokenCount(row.output_tokens),
    state: asString(row.state),
    outcome: asString(row.outcome)
  }
}

function turnFromPayload(row: PayloadTurnRow, sessions: Map<string, SessionInfo>): RawTurn | null {
  let item: TurnItem
  try {
    item = JSON.parse(row.payload_json) as TurnItem
  } catch {
    return null
  }

  // `payload_json` is the whole journal item; the turn fields live under `body`.
  const body = item.body
  if (!body) return null

  const context = contextFromUsage(body.contextUsage)
  if (!context.hasUsage && context.used === null && context.window === null) return null

  const usage = body.contextUsage?.used?.usage
  const info = sessions.get(row.session_id)
  const startedAt = asTimestamp(body.startedAt)
  const completedAt = asTimestamp(body.completedAt)
  const inputTokens = usageTokenCount(usage, 'inputTokens')
  const cacheReadTokens = usageTokenCount(usage, 'cacheReadInputTokens')
  const cacheCreationTokens = usageTokenCount(usage, 'cacheCreationInputTokens')

  return {
    id: row.item_id,
    sessionId: row.session_id,
    turnId: asString(body.turnId),
    provider: info?.provider ?? null,
    model: info?.model ?? null,
    workspaceId: info?.workspaceId ?? null,
    startedAt,
    completedAt,
    durationMs: asDuration(body.durationMs) ?? durationFrom(startedAt, completedAt),
    ttftMs: null,
    streamingMs: null,
    hasUsage: context.hasUsage,
    contextUsedTokens: context.used,
    contextWindowTokens: context.window,
    inputTokens,
    cacheReadTokens,
    cacheCreationTokens,
    outputTokens: usageTokenCount(usage, 'outputTokens'),
    state: asString(body.state),
    outcome: asString(body.outcome)
  }
}

function readMaxRowId(db: SqliteDatabase): number | null {
  try {
    const row = db.prepare('SELECT MAX(rowid) AS n FROM journal_items').get() as {
      n: number | null
    }
    return typeof row?.n === 'number' && Number.isFinite(row.n) ? row.n : 0
  } catch {
    return null
  }
}

function readItemCount(db: SqliteDatabase): number {
  const row = db.prepare('SELECT COUNT(*) AS n FROM journal_items').get() as { n: number }
  return typeof row?.n === 'number' ? row.n : 0
}

function countRowsAfter(db: SqliteDatabase, rowId: number): number {
  try {
    const row = db
      .prepare('SELECT COUNT(*) AS n FROM journal_items WHERE rowid > ?')
      .get(rowId) as { n: number }
    return typeof row?.n === 'number' ? row.n : 0
  } catch {
    return 0
  }
}

function readExtractedRows(
  db: SqliteDatabase,
  fromRowId: number | null,
  limit: number
): ExtractedTurnRow[] {
  const where = fromRowId === null ? TURN_PREDICATE : `rowid > ? AND ${TURN_PREDICATE}`
  const order = fromRowId === null ? 'sequence DESC' : 'rowid ASC'
  const statement = db.prepare(
    `SELECT rowid AS row_id, session_id, item_id,
       json_extract(payload_json, '$.body.turnId') AS turn_id,
       json_extract(payload_json, '$.body.startedAt') AS started_at,
       json_extract(payload_json, '$.body.completedAt') AS completed_at,
       json_extract(payload_json, '$.body.durationMs') AS duration_ms,
       json_extract(payload_json, '$.body.contextUsage.used.usage.inputTokens') AS input_tokens,
       json_extract(payload_json, '$.body.contextUsage.used.usage.cacheReadInputTokens') AS cache_read_tokens,
       json_extract(payload_json, '$.body.contextUsage.used.usage.cacheCreationInputTokens') AS cache_creation_tokens,
       json_extract(payload_json, '$.body.contextUsage.used.usage.outputTokens') AS output_tokens,
       json_extract(payload_json, '$.body.contextUsage.used.usedTokens') AS ctx_used_tokens,
       json_extract(payload_json, '$.body.contextUsage.used.windowTokens') AS ctx_used_window_tokens,
       json_extract(payload_json, '$.body.contextUsage.window.tokens') AS ctx_window_tokens,
       json_type(payload_json, '${USAGE_PATH}') = 'object' AS has_usage,
       json_extract(payload_json, '$.body.state') AS state,
       json_extract(payload_json, '$.body.outcome') AS outcome
     FROM journal_items
     WHERE ${where}
     ORDER BY ${order}
     LIMIT ${limit}`
  )
  return (
    fromRowId === null ? statement.all() : statement.all(fromRowId)
  ) as ExtractedTurnRow[]
}

function readPayloadRows(
  db: SqliteDatabase,
  fromRowId: number | null,
  limit: number
): PayloadTurnRow[] {
  const where =
    fromRowId === null
      ? `kind = 'turn' AND payload_json LIKE '%contextUsage%'`
      : `rowid > ? AND kind = 'turn' AND payload_json LIKE '%contextUsage%'`
  const order = fromRowId === null ? 'sequence DESC' : 'rowid ASC'
  const statement = db.prepare(
    `SELECT rowid AS row_id, session_id, item_id, payload_json
     FROM journal_items
     WHERE ${where}
     ORDER BY ${order}
     LIMIT ${limit}`
  )
  return (fromRowId === null ? statement.all() : statement.all(fromRowId)) as PayloadTurnRow[]
}

/** Last-resort read for a future WITHOUT ROWID schema change. */
function readLegacyRows(db: SqliteDatabase, limit: number): PayloadTurnRow[] {
  return db
    .prepare(
      `SELECT session_id, item_id, payload_json
       FROM journal_items
       WHERE kind = 'turn' AND payload_json LIKE '%contextUsage%'
       ORDER BY sequence DESC
       LIMIT ${limit}`
    )
    .all() as PayloadTurnRow[]
}

function highestRowId(rows: { row_id?: number | null }[]): number | null {
  let highest: number | null = null
  for (const row of rows) {
    const value = Number(row.row_id)
    if (Number.isFinite(value) && value > 0 && (highest === null || value > highest)) {
      highest = value
    }
  }
  return highest
}

/**
 * Prefer targeted JSON extraction. If JSON1 is unavailable or a payload is
 * malformed, fall back to the original LIKE query and JavaScript parsing. The
 * legacy path has no rowid, so callers must treat it as a full read.
 */
function readTurns(
  db: SqliteDatabase,
  sessions: Map<string, SessionInfo>,
  fromRowId: number | null,
  turnLimit: number
): TurnRead {
  const limit = fromRowId === null ? turnLimit : INCREMENTAL_LIMIT
  try {
    const rows = readExtractedRows(db, fromRowId, limit)
    return {
      ok: true,
      rows: rows.map((row) => turnFromExtracted(row, sessions)),
      rowsRead: rows.length,
      lastRowId: highestRowId(rows),
      full: false,
      truncated: fromRowId === null && rows.length >= turnLimit
    }
  } catch {
    // JSON1 or an individual payload was not usable; try the LIKE query.
  }

  try {
    const rows = readPayloadRows(db, fromRowId, limit)
    return {
      ok: true,
      rows: rows
        .map((row) => turnFromPayload(row, sessions))
        .filter((turn): turn is RawTurn => turn !== null),
      rowsRead: rows.length,
      lastRowId: highestRowId(rows),
      full: false,
      truncated: fromRowId === null && rows.length >= turnLimit
    }
  } catch {
    // rowid is not available; fall through to the legacy full read.
  }

  try {
    const rows = readLegacyRows(db, turnLimit)
    return {
      ok: true,
      rows: rows
        .map((row) => turnFromPayload(row, sessions))
        .filter((turn): turn is RawTurn => turn !== null),
      rowsRead: rows.length,
      lastRowId: null,
      full: true,
      truncated: rows.length >= turnLimit
    }
  } catch {
    return {
      ok: false,
      rows: [],
      rowsRead: 0,
      lastRowId: null,
      full: true,
      truncated: false
    }
  }
}

function readAntigravity(dataDir: string): RawTurn[] {
  try {
    return readAntigravityTurns(dataDir)
  } catch {
    // Antigravity data is optional; keep the journal turns if it is unreadable.
    return []
  }
}

/** Build the merged dataset from journal turns and Antigravity turns. */
function buildDataset(
  dbPath: string,
  generatedAt: number,
  items: number,
  baseTurns: RawTurn[],
  turnLimit: number,
  truncated: boolean
): Dataset {
  const merged = mergeProviderTurns(baseTurns, readAntigravity(resolveOrcaDataDir()))
  const summary = summarizeTurns(merged)
  return {
    available: true,
    dbPath,
    generatedAt,
    sessions: summary.sessions,
    items,
    workspaceCount: summary.workspaceCount,
    turns: merged,
    journalTurns: baseTurns.length,
    turnLimit,
    truncated
  }
}

/**
 * Read Orca's own agent session database in read-only mode.
 *
 * The first read loads the journal once. Later reads are keyed by the database
 * and WAL file stamps:
 *   - unchanged stamp inside the TTL: return the cached dataset;
 *   - unchanged stamp after the TTL: refresh only the Antigravity databases,
 *     without reopening the journal (`mode: 'refresh'`, not a cache hit);
 *   - changed stamp: read just the new rowids and merge, with a periodic full
 *     refresh so late updates and deletions are reconciled.
 *
 * The database belongs to Orca: this module never writes to it.
 */
export function readDataset(
  dbPath: string = resolveOrcaSessionDbPath(),
  options: ReadDatasetOptions = {}
): Dataset {
  const startedAt = Date.now()
  const counter = countersFor(dbPath)
  const cached = cache.get(dbPath)
  const turnLimit = Math.max(1, Math.floor(options.turnLimit ?? DEFAULT_TURN_LIMIT))

  if (!existsSync(dbPath)) {
    cache.delete(dbPath)
    const reason = 'database-not-found'
    recordDiagnostics(dbPath, counter, {
      mode: 'unavailable',
      cacheHit: false,
      lastReadAt: startedAt,
      lastQueryMs: 0,
      lastTotalMs: 0,
      lastRowsRead: 0,
      newRows: 0,
      maxRowId: null,
      turns: 0,
      items: 0,
      sessions: 0,
      turnsLoaded: 0,
      turnLimit,
      truncated: false,
      error: reason
    })
    return unavailableDataset(dbPath, reason, turnLimit)
  }

  const DatabaseSyncCtor =
    options.databaseSync === undefined ? loadSqlite() : options.databaseSync
  if (!DatabaseSyncCtor) {
    cache.delete(dbPath)
    const reason = 'sqlite-unavailable'
    recordDiagnostics(dbPath, counter, {
      mode: 'unavailable',
      cacheHit: false,
      lastReadAt: startedAt,
      lastQueryMs: 0,
      lastTotalMs: 0,
      lastRowsRead: 0,
      newRows: 0,
      maxRowId: null,
      turns: 0,
      items: 0,
      sessions: 0,
      turnsLoaded: 0,
      turnLimit,
      truncated: false,
      error: sqliteLoadError ?? reason
    })
    return unavailableDataset(dbPath, reason, turnLimit)
  }

  const stamp = databaseStamp(dbPath)
  const ttl = options.ttlMs ?? cacheTtlMs()

  if (
    cached &&
    cached.stamp === stamp &&
    cached.lastRowId >= cached.maxRowId &&
    startedAt - cached.generatedAt < ttl
  ) {
    counter.cacheHits += 1
    recordDiagnostics(dbPath, counter, {
      mode: 'cache',
      cacheHit: true,
      lastReadAt: startedAt,
      lastQueryMs: 0,
      lastTotalMs: 0,
      lastRowsRead: 0,
      newRows: 0,
      maxRowId: cached.maxRowId,
      turns: cached.dataset.turns.length,
      items: cached.items,
      sessions: cached.dataset.sessions,
      turnsLoaded: cached.journalTurns,
      turnLimit: cached.turnLimit,
      truncated: cached.truncated,
      error: null
    })
    return cached.dataset
  }

  const totalStarted = performance.now()

  // The main journal stamp did not move. Orca's Antigravity conversation
  // databases live outside it, so refresh those without reopening 139 MB.
  // This branch re-derives merged turns, so it is reported as `refresh`, not
  // as a cache hit (the audit flagged `mode: refresh, cacheHit: true`).
  if (cached && cached.stamp === stamp && cached.lastRowId >= cached.maxRowId) {
    counter.antigravityRefresh += 1
    const generatedAt = Date.now()
    const dataset = buildDataset(
      dbPath,
      generatedAt,
      cached.items,
      cached.baseTurns,
      cached.turnLimit,
      cached.truncated
    )
    cache.set(dbPath, {
      ...cached,
      dataset,
      generatedAt,
      journalTurns: cached.baseTurns.length
    })
    recordDiagnostics(dbPath, counter, {
      mode: 'refresh',
      cacheHit: false,
      lastReadAt: generatedAt,
      lastQueryMs: 0,
      lastTotalMs: performance.now() - totalStarted,
      lastRowsRead: 0,
      newRows: 0,
      maxRowId: cached.maxRowId,
      turns: dataset.turns.length,
      items: cached.items,
      sessions: dataset.sessions,
      turnsLoaded: cached.baseTurns.length,
      turnLimit: cached.turnLimit,
      truncated: cached.truncated,
      error: null
    })
    return dataset
  }

  counter.cacheMisses += 1
  let db: SqliteDatabase | undefined
  let queryMs = 0
  let mode: DatasetDiagnostics['mode'] = 'full'

  try {
    db = new DatabaseSyncCtor(dbPath, { readOnly: true })
    db.exec('PRAGMA query_only = ON; PRAGMA busy_timeout = 2000;')

    const queryStarted = performance.now()
    const maxRowId = readMaxRowId(db)
    const sessions = readSessionRows(db)

    const canIncrement =
      Boolean(cached) &&
      maxRowId !== null &&
      cached !== undefined &&
      cached.lastRowId > 0 &&
      maxRowId >= cached.lastRowId &&
      startedAt - cached.fullReadAt < FULL_REFRESH_MS

    let baseTurns: RawTurn[]
    let items: number
    let lastRowId: number
    let rowsRead: number
    let newRows: number
    let truncated: boolean

    if (canIncrement && cached) {
      const from = Math.max(0, cached.lastRowId - INCREMENTAL_OVERLAP_ROWS)
      let read = readTurns(db, sessions, from, turnLimit)

      if (read.ok && !read.full) {
        baseTurns = mergeTurns(cached.baseTurns, read.rows)
        // Count rows beyond the last known maximum, not the last read page:
        // a capped page has already been included in the item count.
        newRows = countRowsAfter(db, cached.maxRowId)
        items = cached.items + newRows
        // If the incremental page was capped, keep the highest row actually
        // read so the next refresh continues from there instead of skipping.
        lastRowId =
          read.rowsRead > 0 && read.lastRowId !== null
            ? read.lastRowId
            : (maxRowId ?? cached.lastRowId)
        rowsRead = read.rowsRead
        mode = 'incremental'
        // A capped full read stays truncated even as new rows stream in.
        truncated = cached.truncated
        counter.incrementalReads += 1
      } else {
        // The incremental query degraded to a full scan; rebuild coherently.
        read = readTurns(db, sessions, null, turnLimit)
        if (!read.ok) throw new Error('journal-read-failed')
        baseTurns = read.rows
        items = readItemCount(db)
        lastRowId = read.full ? 0 : (maxRowId ?? 0)
        rowsRead = read.rowsRead
        newRows = read.rows.length
        truncated = read.truncated
        mode = 'full'
        counter.fullReads += 1
      }
    } else {
      const read = readTurns(db, sessions, null, turnLimit)
      if (!read.ok) throw new Error('journal-read-failed')
      baseTurns = read.rows
      items = readItemCount(db)
      lastRowId = read.full ? 0 : (maxRowId ?? 0)
      rowsRead = read.rowsRead
      newRows = read.rows.length
      truncated = read.truncated
      mode = 'full'
      counter.fullReads += 1
    }

    queryMs = performance.now() - queryStarted

    const generatedAt = Date.now()
    const dataset = buildDataset(dbPath, generatedAt, items, baseTurns, turnLimit, truncated)

    cache.set(dbPath, {
      stamp,
      dataset,
      baseTurns,
      items,
      lastRowId,
      maxRowId: maxRowId ?? lastRowId,
      fullReadAt: mode === 'incremental' && cached ? cached.fullReadAt : generatedAt,
      generatedAt,
      journalTurns: baseTurns.length,
      turnLimit,
      truncated
    })
    recordDiagnostics(dbPath, counter, {
      mode,
      cacheHit: false,
      lastReadAt: generatedAt,
      lastQueryMs: queryMs,
      lastTotalMs: performance.now() - totalStarted,
      lastRowsRead: rowsRead,
      newRows,
      maxRowId: maxRowId ?? null,
      turns: dataset.turns.length,
      items,
      sessions: dataset.sessions,
      turnsLoaded: baseTurns.length,
      turnLimit,
      truncated,
      error: null
    })
    return dataset
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    recordDiagnostics(dbPath, counter, {
      mode: cached ? 'cache' : 'unavailable',
      cacheHit: Boolean(cached),
      lastReadAt: Date.now(),
      lastQueryMs: queryMs,
      lastTotalMs: performance.now() - totalStarted,
      lastRowsRead: 0,
      newRows: 0,
      turns: cached?.dataset.turns.length ?? 0,
      items: cached?.items ?? 0,
      sessions: cached?.dataset.sessions ?? 0,
      turnsLoaded: cached?.journalTurns ?? 0,
      turnLimit: cached?.turnLimit ?? turnLimit,
      truncated: cached?.truncated ?? false,
      error: message
    })
    // A transient failure (WAL lock, schema change) should not blank the
    // dashboard while a recently read dataset is still available.
    if (cached) return cached.dataset
    return unavailableDataset(dbPath, message, turnLimit)
  } finally {
    try {
      db?.close()
    } catch {
      // Closing a read-only connection is best effort.
    }
  }
}

export function readSnapshot(
  filters: SnapshotFilters = {},
  dbPath: string = resolveOrcaSessionDbPath(),
  options: ReadDatasetOptions = {}
): DashboardSnapshot {
  return buildSnapshot(readDataset(dbPath, options), filters)
}

/**
 * Guard fallback: one session's request turns without the global report.
 * Uses the same cached dataset read; no extra database scan is requested.
 */
export function readSessionView(
  sessionId: string,
  limit = 200,
  dbPath: string = resolveOrcaSessionDbPath(),
  options: ReadDatasetOptions = {}
): SessionRequestView {
  return buildSessionView(readDataset(dbPath, options), sessionId, limit)
}

/**
 * Status-bar path: the cached dataset plus a linear token/cost sum. It avoids
 * building request rows, distributions, options and sorts on every refresh.
 */
export function readTotals(
  dbPath: string = resolveOrcaSessionDbPath(),
  options: ReadDatasetOptions = {}
): StatusTotals {
  return summarizeDataset(readDataset(dbPath, options))
}
