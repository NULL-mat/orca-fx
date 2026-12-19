import type {
  ContextSummary,
  DashboardSnapshot,
  DayStat,
  ModelStat,
  ProviderStat,
  RangeKey,
  RequestRow,
  SessionRequestView,
  SnapshotFilters,
  SpeedPoint,
  StatusTotals,
  TokenTotals,
  TpsMode,
  WorkspaceStat
} from '../protocol'
import { estimateCostUsd } from './pricing'
import {
  isBufferedTailFlush,
  resolveRequestSpeed,
  summarizeSpeedRows,
  summarizeTtftValues,
  type SpeedRow,
  type SpeedSummary,
  type TtftSummary
} from './speed'

/** One turn as read from Orca's session database, before filtering. */
export type RawTurn = {
  id: string
  sessionId: string
  turnId: string | null
  provider: string | null
  model: string | null
  workspaceId: string | null
  startedAt: number | null
  completedAt: number | null
  /** Whole-request duration when the source records it (journal `body.durationMs`). */
  durationMs?: number | null
  /** Time to first token; only Antigravity generation metadata supplies it. */
  ttftMs?: number | null
  /** Streaming (decode) duration; only Antigravity generation metadata supplies it. */
  streamingMs?: number | null
  /**
   * True when the row carries per-turn token usage. Journal `report` turns only
   * report context occupancy, so they participate in counts/context but add no
   * tokens. Missing means true (Antigravity and legacy fixtures).
   */
  hasUsage?: boolean
  /** Context tokens in use at this turn (`contextUsage.used`). */
  contextUsedTokens?: number | null
  /** Context window size at this turn (`contextUsage.window.tokens`). */
  contextWindowTokens?: number | null
  inputTokens: number
  cacheReadTokens: number
  cacheCreationTokens: number
  outputTokens: number
  state: string | null
  outcome: string | null
}

/** Everything one read of the database produced, cached by the data layer. */
export type Dataset = {
  available: boolean
  reason?: string
  dbPath: string
  generatedAt: number
  sessions: number
  items: number
  workspaceCount: number
  turns: RawTurn[]
  /** Journal turns loaded before the Antigravity replacement. */
  journalTurns?: number
  /** Maximum journal turns a full read loads (TURN_LIMIT). */
  turnLimit?: number
  /** True when the journal hit `turnLimit`; older turns are not loaded. */
  truncated?: boolean
}

const UNKNOWN = 'unknown'
const DEFAULT_TURN_LIMIT = 5000
/**
 * Compaction heuristic from lib/context.mjs `modelContexts`: a turn counts as
 * the first turn after a compaction when its context use falls under 72% of the
 * previous sample **and** the absolute drop exceeds 30k tokens. The group is
 * session + model, so separate models sharing a session do not cross-trigger.
 */
const COMPACTION_USED_RATIO = 0.72
const COMPACTION_MIN_DROP = 30_000
const SPEED_SERIES_LIMIT = 120

export function workspaceName(workspaceId: string | null): string | null {
  if (!workspaceId) return null
  const path = workspaceId.includes('::')
    ? workspaceId.slice(workspaceId.indexOf('::') + 2)
    : workspaceId
  const parts = path.split(/[\\/]/).filter(Boolean)
  return parts.at(-1) ?? workspaceId
}

/** Stable identity for a journal turn, used when merging incremental reads. */
export function turnKey(turn: Pick<RawTurn, 'sessionId' | 'id'>): string {
  return `${turn.sessionId}\u0000${turn.id}`
}

/** Merge incremental rows into a cached turn list; later rows win. */
export function mergeTurns(base: readonly RawTurn[], additions: readonly RawTurn[]): RawTurn[] {
  if (additions.length === 0) return [...base]
  const merged = new Map<string, RawTurn>()
  for (const turn of base) merged.set(turnKey(turn), turn)
  for (const turn of additions) merged.set(turnKey(turn), turn)
  return [...merged.values()]
}

/**
 * Antigravity conversation databases are the preferred source. When any are
 * present they replace the journal's Antigravity turns so a request is never
 * counted twice. An empty replacement keeps the journal fallback.
 */
export function mergeProviderTurns(
  base: readonly RawTurn[],
  replacement: readonly RawTurn[],
  provider = 'antigravity'
): RawTurn[] {
  if (replacement.length === 0) return [...base]
  return [...base.filter((turn) => turn.provider !== provider), ...replacement]
}

/** Sessions/workspaces actually represented by a merged turn list. */
export function summarizeTurns(turns: readonly RawTurn[]): {
  sessions: number
  workspaceCount: number
} {
  const sessionIds = new Set<string>()
  const workspaceIds = new Set<string>()
  for (const turn of turns) {
    sessionIds.add(turn.sessionId)
    if (turn.workspaceId) workspaceIds.add(turn.workspaceId)
  }
  return { sessions: sessionIds.size, workspaceCount: workspaceIds.size }
}

function rangeBounds(key: RangeKey, now: number): { from: number | null; to: number | null } {
  const dayStart = new Date(now)
  dayStart.setHours(0, 0, 0, 0)
  switch (key) {
    case 'today':
      return { from: dayStart.getTime(), to: null }
    case '24h':
      return { from: now - 24 * 60 * 60_000, to: null }
    case '7d':
      return { from: now - 7 * 24 * 60 * 60_000, to: null }
    case '30d':
      return { from: now - 30 * 24 * 60 * 60_000, to: null }
    default:
      return { from: null, to: null }
  }
}

function dayKey(timestamp: number | null): string | null {
  if (timestamp === null) return null
  const date = new Date(timestamp)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

type Bucket = {
  requests: number
  tokens: number
  inputTokens: number
  cacheReadTokens: number
  cacheCreationTokens: number
  outputTokens: number
  cost: number
  costKnown: number
  speedRows: SpeedRow[]
  ttftGenuine: number[]
  ttftBuffered: number[]
  contextUsedTokens: number | null
  contextWindowTokens: number | null
  contextAt: number
  compactions: number
}

function emptyBucket(): Bucket {
  return {
    requests: 0,
    tokens: 0,
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    outputTokens: 0,
    cost: 0,
    costKnown: 0,
    speedRows: [],
    ttftGenuine: [],
    ttftBuffered: [],
    contextUsedTokens: null,
    contextWindowTokens: null,
    contextAt: 0,
    compactions: 0
  }
}

function bucketFor(map: Map<string, Bucket>, key: string): Bucket {
  let bucket = map.get(key)
  if (!bucket) {
    bucket = emptyBucket()
    map.set(key, bucket)
  }
  return bucket
}

function bucketCost(bucket: Bucket): number | null {
  return bucket.costKnown > 0 ? bucket.cost : null
}

function bucketCacheHitRate(bucket: Pick<Bucket, 'inputTokens' | 'cacheReadTokens'>): number | null {
  const base = bucket.inputTokens + bucket.cacheReadTokens
  return base > 0 ? bucket.cacheReadTokens / base : null
}

function bucketContextOccupancy(bucket: Bucket): number | null {
  return contextOccupancy(bucket.contextUsedTokens, bucket.contextWindowTokens)
}

function contextOccupancy(used: number | null, window: number | null): number | null {
  return used !== null && window !== null && window > 0 ? used / window : null
}

function rowTtft(row: RequestRow): { ttft: number | null; buffered: boolean } {
  const ttft = row.ttftMs
  if (ttft === null || !(ttft > 0) || !(row.outputTokens > 0)) return { ttft: null, buffered: false }
  return {
    ttft,
    buffered: isBufferedTailFlush(row.outputTokens, row.streamingMs, row.durationMs)
  }
}

function speedRowFromRequest(row: RequestRow): SpeedRow {
  return {
    outputTokens: row.outputTokens,
    durationMs: row.durationMs,
    ttftMs: row.ttftMs,
    streamingMs: row.streamingMs,
    tpsDurationMs: row.tpsDurationMs,
    tpsMode: row.tpsMode
  }
}

function addRequestToBucket(bucket: Bucket, row: RequestRow): void {
  bucket.requests += 1
  bucket.tokens += row.totalTokens
  bucket.inputTokens += row.inputTokens
  bucket.cacheReadTokens += row.cacheReadTokens
  bucket.cacheCreationTokens += row.cacheCreationTokens
  bucket.outputTokens += row.outputTokens
  if (row.costUsd !== null) {
    bucket.cost += row.costUsd
    bucket.costKnown += 1
  }
  if (row.outputTokens > 0) bucket.speedRows.push(speedRowFromRequest(row))
  const ttft = rowTtft(row)
  if (ttft.ttft !== null) {
    ;(ttft.buffered ? bucket.ttftBuffered : bucket.ttftGenuine).push(ttft.ttft)
  }
  if (row.contextUsedTokens !== null) {
    const at = row.completedAt ?? row.startedAt ?? 0
    if (at >= bucket.contextAt) {
      bucket.contextAt = at
      bucket.contextUsedTokens = row.contextUsedTokens
      bucket.contextWindowTokens = row.contextWindowTokens
    }
  }
  if (row.compaction) bucket.compactions += 1
}

function summaryTotals(rows: readonly RequestRow[]): {
  totals: TokenTotals
  speed: SpeedSummary
  ttft: TtftSummary
  context: ContextSummary
  speedSeries: SpeedPoint[]
} {
  const totals = emptyTotals()
  let costSum = 0
  let costKnown = 0
  let streamedRequests = 0
  const genuine: number[] = []
  const buffered: number[] = []
  let lastTtft: number | null = null
  let lastTtftAt = -1
  let contextUsed: number | null = null
  let contextWindow: number | null = null
  let contextAt = -1
  let contextSamples = 0
  let compactions = 0

  for (const row of rows) {
    totals.requests += 1
    totals.inputTokens += row.inputTokens
    totals.cacheReadTokens += row.cacheReadTokens
    totals.cacheCreationTokens += row.cacheCreationTokens
    totals.outputTokens += row.outputTokens
    totals.totalTokens += row.totalTokens
    if (row.costUsd !== null) {
      costSum += row.costUsd
      costKnown += 1
    }
    if (row.tpsMode === 'stream') streamedRequests += 1
    if (row.compaction) compactions += 1

    const ttft = rowTtft(row)
    if (ttft.ttft !== null) {
      ;(ttft.buffered ? buffered : genuine).push(ttft.ttft)
      const at = row.completedAt ?? row.startedAt ?? 0
      if (at >= lastTtftAt) {
        lastTtftAt = at
        lastTtft = ttft.ttft
      }
    }
    if (row.contextUsedTokens !== null) {
      contextSamples += 1
      const at = row.completedAt ?? row.startedAt ?? 0
      if (at >= contextAt) {
        contextAt = at
        contextUsed = row.contextUsedTokens
        contextWindow = row.contextWindowTokens
      }
    }
  }

  totals.costUsd = costKnown > 0 ? costSum : null
  totals.knownCostRequests = costKnown
  totals.streamedRequests = streamedRequests
  const cacheBase = totals.inputTokens + totals.cacheReadTokens
  totals.cacheHitRate = cacheBase > 0 ? totals.cacheReadTokens / cacheBase : null

  const speed = summarizeSpeedRows(rows.map(speedRowFromRequest))
  totals.avgTps = speed.avgTps
  totals.peakTps = speed.peakTps

  const ttft = summarizeTtftValues(genuine, buffered, lastTtft)
  totals.avgTtftMs = ttft.avgTtftMs
  totals.p50TtftMs = ttft.p50TtftMs
  totals.p90TtftMs = ttft.p90TtftMs
  totals.lastTtftMs = ttft.lastTtftMs
  totals.ttftCount = ttft.ttftCount
  totals.genuineTtftCount = ttft.genuineTtftCount
  totals.bufferedTtftCount = ttft.bufferedTtftCount

  // Rows are newest-first. Collect up to 120 qualifying points from the newest
  // rows, then reverse so the series reads oldest → newest.
  const speedSeries: SpeedPoint[] = []
  for (let index = 0; index < rows.length && speedSeries.length < SPEED_SERIES_LIMIT; index += 1) {
    const row = rows[index]
    const at = row.startedAt ?? row.completedAt
    if (at === null || (row.tps === null && row.ttftMs === null)) continue
    speedSeries.push({ at, tps: row.tps, ttftMs: row.ttftMs, outputTokens: row.outputTokens })
  }
  speedSeries.reverse()

  return {
    totals,
    speed,
    ttft,
    speedSeries,
    context: {
      usedTokens: contextUsed,
      windowTokens: contextWindow,
      occupancy: contextOccupancy(contextUsed, contextWindow),
      compactions,
      samples: contextSamples,
      updatedAt: contextAt >= 0 ? contextAt : null
    }
  }
}

function emptyTotals(): TokenTotals {
  return {
    requests: 0,
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    costUsd: null,
    knownCostRequests: 0,
    cacheHitRate: null,
    avgTps: null,
    peakTps: null,
    streamedRequests: 0,
    avgTtftMs: null,
    p50TtftMs: null,
    p90TtftMs: null,
    lastTtftMs: null,
    ttftCount: 0,
    genuineTtftCount: 0,
    bufferedTtftCount: 0
  }
}

function emptyContext(): ContextSummary {
  return {
    usedTokens: null,
    windowTokens: null,
    occupancy: null,
    compactions: 0,
    samples: 0,
    updatedAt: null
  }
}

export function emptySnapshot(
  dbPath: string,
  reason: string,
  turnLimit: number = DEFAULT_TURN_LIMIT
): DashboardSnapshot {
  return {
    available: false,
    reason,
    dbPath,
    generatedAt: Date.now(),
    sessions: 0,
    items: 0,
    turns: 0,
    workspaceCount: 0,
    loadedTurns: 0,
    journalTurns: 0,
    turnLimit,
    truncated: false,
    range: { key: 'all', from: null, to: null },
    totals: emptyTotals(),
    context: emptyContext(),
    byProvider: [],
    byModel: [],
    byWorkspace: [],
    byDay: [],
    speedSeries: [],
    requests: [],
    options: { providers: [], models: [], workspaces: [] }
  }
}

function turnDuration(turn: RawTurn): number | null {
  if (typeof turn.durationMs === 'number' && Number.isFinite(turn.durationMs) && turn.durationMs > 0) {
    return turn.durationMs
  }
  return turn.startedAt !== null &&
    turn.completedAt !== null &&
    turn.completedAt >= turn.startedAt
    ? turn.completedAt - turn.startedAt
    : null
}

function toRow(turn: RawTurn, compaction: boolean): RequestRow {
  const totalTokens =
    turn.inputTokens + turn.cacheReadTokens + turn.cacheCreationTokens + turn.outputTokens
  const durationMs = turnDuration(turn)
  const speed = resolveRequestSpeed({
    outputTokens: turn.outputTokens,
    ttftMs: turn.ttftMs ?? null,
    streamingMs: turn.streamingMs ?? null,
    durationMs
  })
  const cacheBase = turn.inputTokens + turn.cacheReadTokens
  const cacheHitRate = cacheBase > 0 ? turn.cacheReadTokens / cacheBase : null
  const contextUsedTokens = turn.contextUsedTokens ?? null
  const contextWindowTokens = turn.contextWindowTokens ?? null

  return {
    id: turn.id,
    sessionId: turn.sessionId,
    turnId: turn.turnId,
    provider: turn.provider,
    model: turn.model,
    workspaceId: turn.workspaceId,
    workspaceName: workspaceName(turn.workspaceId),
    startedAt: turn.startedAt,
    completedAt: turn.completedAt,
    durationMs: speed.durationMs,
    tps: speed.tps,
    wholeTps: speed.wholeTps,
    tpsMode: speed.tpsMode as TpsMode | null,
    tpsDurationMs: speed.tpsDurationMs,
    ttftMs: turn.ttftMs ?? null,
    streamingMs: turn.streamingMs ?? null,
    compaction,
    hasUsage: turn.hasUsage ?? true,
    inputTokens: turn.inputTokens,
    cacheReadTokens: turn.cacheReadTokens,
    cacheCreationTokens: turn.cacheCreationTokens,
    outputTokens: turn.outputTokens,
    totalTokens,
    cacheHitRate,
    costUsd: estimateCostUsd({
      model: turn.model,
      inputTokens: turn.inputTokens,
      cacheReadTokens: turn.cacheReadTokens,
      cacheCreationTokens: turn.cacheCreationTokens,
      outputTokens: turn.outputTokens
    }),
    contextUsedTokens,
    contextWindowTokens,
    contextOccupancy: contextOccupancy(contextUsedTokens, contextWindowTokens),
    state: turn.state,
    outcome: turn.outcome
  }
}

function matchesFilters(
  turn: RawTurn,
  options: {
    from: number | null
    to: number | null
    provider: string | null
    model: string | null
    workspace: string | null
    sessionId: string | null
    search: string
  }
): boolean {
  const timestamp = turn.startedAt ?? turn.completedAt ?? 0
  if (options.from !== null && timestamp < options.from) return false
  if (options.to !== null && timestamp > options.to) return false
  if (options.provider !== null && (turn.provider ?? UNKNOWN) !== options.provider) return false
  if (options.model !== null && (turn.model ?? UNKNOWN) !== options.model) return false
  if (options.workspace !== null && (turn.workspaceId ?? UNKNOWN) !== options.workspace) return false
  if (options.sessionId !== null && turn.sessionId !== options.sessionId) return false

  if (options.search) {
    const haystack = [
      turn.provider,
      turn.model,
      turn.workspaceId,
      turn.sessionId,
      turn.turnId,
      turn.state,
      turn.outcome
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    if (!haystack.includes(options.search)) return false
  }
  return true
}

export type CompactionDetection = {
  keys: Set<string>
  count: number
  byModel: Map<string, number>
}

/**
 * Detect occupancy-drop compactions in a turn set. This is the upstream
 * `modelContexts` heuristic applied to Orca/Antigravity context samples:
 * the current sample is under 72% of the previous sample for the same
 * session + model and the drop is larger than 30k tokens.
 *
 * Journal turns without context telemetry are ignored, and because Antigravity
 * turns carry `context.usedTokens`, both providers use the same rule.
 */
export function detectCompactions(turns: readonly RawTurn[]): CompactionDetection {
  const ordered = [...turns]
    .filter((turn) => (turn.contextUsedTokens ?? 0) > 0)
    .sort(
      (a, b) =>
        (a.startedAt ?? a.completedAt ?? 0) - (b.startedAt ?? b.completedAt ?? 0)
    )
  const previous = new Map<string, number>()
  const keys = new Set<string>()
  const byModel = new Map<string, number>()
  let count = 0
  for (const turn of ordered) {
    const used = turn.contextUsedTokens as number
    const group = `${turn.sessionId}\u0000${turn.model ?? ''}`
    const previousUsed = previous.get(group)
    if (
      previousUsed !== undefined &&
      used < previousUsed * COMPACTION_USED_RATIO &&
      previousUsed - used > COMPACTION_MIN_DROP
    ) {
      keys.add(turnKey(turn))
      count += 1
      const model = turn.model ?? UNKNOWN
      byModel.set(model, (byModel.get(model) ?? 0) + 1)
    }
    previous.set(group, used)
  }
  return { keys, count, byModel }
}

/**
 * Pure aggregation over one dataset. Filtering, totals, distributions and the
 * request table all come from here, so the panel and the tests share one
 * definition of each metric.
 *
 * `sessions`/`turns`/`workspaceCount` describe the *filtered* turn set, while
 * `loadedTurns`/`journalTurns`/`turnLimit` describe what the reader loaded.
 */
export function buildSnapshot(
  dataset: Dataset,
  filters: SnapshotFilters = {}
): DashboardSnapshot {
  if (!dataset.available)
    return emptySnapshot(
      dataset.dbPath,
      dataset.reason ?? 'unavailable',
      dataset.turnLimit ?? DEFAULT_TURN_LIMIT
    )

  const rangeKey: RangeKey = filters.range ?? 'all'
  const { from, to } = rangeBounds(rangeKey, Date.now())
  const provider = filters.provider && filters.provider !== 'all' ? filters.provider : null
  const model = filters.model && filters.model !== 'all' ? filters.model : null
  const workspace = filters.workspace && filters.workspace !== 'all' ? filters.workspace : null
  const sessionId = filters.sessionId?.trim() ? filters.sessionId.trim() : null
  const search = filters.search?.trim().toLowerCase() ?? ''

  const filtered = dataset.turns.filter((turn) =>
    matchesFilters(turn, { from, to, provider, model, workspace, sessionId, search })
  )

  const compactions = detectCompactions(filtered)
  const rows = filtered
    .map((turn) => toRow(turn, compactions.keys.has(turnKey(turn))))
    .sort(
      (a, b) => (b.completedAt ?? b.startedAt ?? 0) - (a.completedAt ?? a.startedAt ?? 0)
    )

  const summary = summaryTotals(rows)

  const providerBuckets = new Map<string, Bucket>()
  const modelBuckets = new Map<string, Bucket>()
  const workspaceBuckets = new Map<string, Bucket>()
  const dayBuckets = new Map<string, Bucket>()

  for (const row of rows) {
    addRequestToBucket(bucketFor(providerBuckets, row.provider ?? UNKNOWN), row)
    addRequestToBucket(bucketFor(modelBuckets, row.model ?? UNKNOWN), row)
    addRequestToBucket(bucketFor(workspaceBuckets, row.workspaceId ?? UNKNOWN), row)
    const day = dayKey(row.completedAt ?? row.startedAt)
    if (day) addRequestToBucket(bucketFor(dayBuckets, day), row)
  }

  const byProvider: ProviderStat[] = [...providerBuckets.entries()]
    .map(([name, bucket]) => ({
      provider: name,
      requests: bucket.requests,
      tokens: bucket.tokens,
      costUsd: bucketCost(bucket)
    }))
    .sort((a, b) => b.tokens - a.tokens)

  const byModel: ModelStat[] = [...modelBuckets.entries()]
    .map(([name, bucket]) => {
      const speed = summarizeSpeedRows(bucket.speedRows)
      const ttft = summarizeTtftValues(bucket.ttftGenuine, bucket.ttftBuffered)
      return {
        model: name,
        requests: bucket.requests,
        tokens: bucket.tokens,
        costUsd: bucketCost(bucket),
        cacheReadTokens: bucket.cacheReadTokens,
        cacheBaseTokens: bucket.inputTokens + bucket.cacheReadTokens,
        cacheHitRate: bucketCacheHitRate(bucket),
        avgTps: speed.avgTps,
        peakTps: speed.peakTps,
        avgTtftMs: ttft.avgTtftMs,
        p50TtftMs: ttft.p50TtftMs,
        contextUsedTokens: bucket.contextUsedTokens,
        contextWindowTokens: bucket.contextWindowTokens,
        contextOccupancy: bucketContextOccupancy(bucket),
        compactions: bucket.compactions
      }
    })
    .sort((a, b) => b.tokens - a.tokens)

  const byWorkspace: WorkspaceStat[] = [...workspaceBuckets.entries()]
    .map(([id, bucket]) => ({
      workspaceId: id,
      workspaceName: workspaceName(id) ?? UNKNOWN,
      requests: bucket.requests,
      tokens: bucket.tokens,
      costUsd: bucketCost(bucket)
    }))
    .sort((a, b) => b.tokens - a.tokens)

  const byDay: DayStat[] = [...dayBuckets.entries()]
    .map(([day, bucket]) => {
      const speed = summarizeSpeedRows(bucket.speedRows)
      return {
        day,
        requests: bucket.requests,
        tokens: bucket.tokens,
        costUsd: bucketCost(bucket),
        cacheHitRate: bucketCacheHitRate(bucket),
        avgTps: speed.avgTps,
        peakTps: speed.peakTps
      }
    })
    .sort((a, b) => a.day.localeCompare(b.day))
    .slice(-60)

  const workspaceMap = new Map<string, string>()
  for (const turn of dataset.turns) {
    const id = turn.workspaceId ?? UNKNOWN
    if (!workspaceMap.has(id)) workspaceMap.set(id, workspaceName(turn.workspaceId) ?? UNKNOWN)
  }

  const options = {
    providers: [...new Set(dataset.turns.map((turn) => turn.provider ?? UNKNOWN))].sort(),
    models: [...new Set(dataset.turns.map((turn) => turn.model ?? UNKNOWN))].sort(),
    workspaces: [...workspaceMap.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  const limit = Math.min(500, Math.max(1, filters.limit ?? 200))
  const filteredSummary = summarizeTurns(filtered)

  return {
    available: true,
    dbPath: dataset.dbPath,
    generatedAt: Date.now(),
    sessions: filteredSummary.sessions,
    items: dataset.items,
    turns: filtered.length,
    workspaceCount: filteredSummary.workspaceCount,
    loadedTurns: dataset.turns.length,
    journalTurns: dataset.journalTurns ?? dataset.turns.length,
    turnLimit: dataset.turnLimit ?? DEFAULT_TURN_LIMIT,
    truncated: dataset.truncated === true,
    range: { key: rangeKey, from, to },
    totals: summary.totals,
    context: summary.context,
    byProvider,
    byModel,
    byWorkspace,
    byDay,
    speedSeries: summary.speedSeries,
    requests: rows.slice(0, limit),
    options
  }
}

/**
 * Bounded request turns for one session. Unlike `buildSnapshot` this skips
 * provider/model/day/workspace distributions and options, so the Guard view
 * can refresh one session without rebuilding the global report.
 */
export function buildSessionView(
  dataset: Dataset,
  sessionId: string,
  limit = 200
): SessionRequestView {
  const key = typeof sessionId === 'string' ? sessionId.trim() : ''
  const base = {
    available: false as const,
    sessionId: key,
    generatedAt: Date.now(),
    turns: 0,
    requests: [] as RequestRow[],
    firstAt: null,
    lastAt: null,
    models: [] as string[],
    workspaces: [] as { id: string; name: string }[],
    loadedTurns: dataset.turns.length,
    turnLimit: dataset.turnLimit ?? DEFAULT_TURN_LIMIT,
    truncated: dataset.truncated === true
  }
  if (!dataset.available) {
    return { ...base, reason: dataset.reason ?? 'unavailable' }
  }
  if (!key) return { ...base, reason: 'session-id-missing' }

  const turns = dataset.turns.filter((turn) => turn.sessionId === key)
  const compactions = detectCompactions(turns)
  const requests = turns
    .map((turn) => toRow(turn, compactions.keys.has(turnKey(turn))))
    .sort(
      (a, b) => (b.completedAt ?? b.startedAt ?? 0) - (a.completedAt ?? a.startedAt ?? 0)
    )
  let firstAt: number | null = null
  let lastAt: number | null = null
  const models = new Set<string>()
  const workspaces = new Map<string, { id: string; name: string }>()
  for (const turn of turns) {
    const started = turn.startedAt ?? turn.completedAt
    const ended = turn.completedAt ?? turn.startedAt
    if (started !== null) {
      if (firstAt === null || started < firstAt) firstAt = started
    }
    if (ended !== null) {
      if (lastAt === null || ended > lastAt) lastAt = ended
    }
    if (turn.model) models.add(turn.model)
    if (turn.workspaceId && !workspaces.has(turn.workspaceId)) {
      workspaces.set(turn.workspaceId, {
        id: turn.workspaceId,
        name: workspaceName(turn.workspaceId) ?? turn.workspaceId
      })
    }
  }
  const capped = Math.min(200, Math.max(1, boundedLimit(limit)))
  return {
    available: true,
    sessionId: key,
    generatedAt: Date.now(),
    turns: turns.length,
    requests: requests.slice(0, capped),
    firstAt,
    lastAt,
    models: [...models].sort(),
    workspaces: [...workspaces.values()].sort((a, b) => a.name.localeCompare(b.name)),
    loadedTurns: dataset.turns.length,
    turnLimit: dataset.turnLimit ?? DEFAULT_TURN_LIMIT,
    truncated: dataset.truncated === true
  }
}

function boundedLimit(value: unknown): number {
  const number = Number(value)
  return Number.isFinite(number) ? Math.round(number) : 200
}

/**
 * Status-bar path: sum the cached dataset without building request rows,
 * distributions, options or sorts. The panel still uses `buildSnapshot`.
 */
export function summarizeDataset(dataset: Dataset): StatusTotals {
  if (!dataset.available) {
    return {
      available: false,
      reason: dataset.reason ?? 'unavailable',
      dbPath: dataset.dbPath,
      generatedAt: Date.now(),
      requests: 0,
      sessions: 0,
      turns: 0,
      workspaceCount: 0,
      totalTokens: 0,
      costUsd: null,
      cacheHitRate: null,
      loadedTurns: 0,
      turnLimit: dataset.turnLimit ?? DEFAULT_TURN_LIMIT,
      truncated: dataset.truncated === true
    }
  }

  let inputTokens = 0
  let cacheReadTokens = 0
  let cacheCreationTokens = 0
  let outputTokens = 0
  let costSum = 0
  let costKnown = 0
  for (const turn of dataset.turns) {
    inputTokens += turn.inputTokens
    cacheReadTokens += turn.cacheReadTokens
    cacheCreationTokens += turn.cacheCreationTokens
    outputTokens += turn.outputTokens
    const cost = estimateCostUsd({
      model: turn.model,
      inputTokens: turn.inputTokens,
      cacheReadTokens: turn.cacheReadTokens,
      cacheCreationTokens: turn.cacheCreationTokens,
      outputTokens: turn.outputTokens
    })
    if (cost !== null) {
      costSum += cost
      costKnown += 1
    }
  }
  const cacheBase = inputTokens + cacheReadTokens
  return {
    available: true,
    dbPath: dataset.dbPath,
    generatedAt: dataset.generatedAt,
    requests: dataset.turns.length,
    sessions: dataset.sessions,
    turns: dataset.turns.length,
    workspaceCount: dataset.workspaceCount,
    totalTokens: inputTokens + cacheReadTokens + cacheCreationTokens + outputTokens,
    costUsd: costKnown > 0 ? costSum : null,
    cacheHitRate: cacheBase > 0 ? cacheReadTokens / cacheBase : null,
    loadedTurns: dataset.turns.length,
    turnLimit: dataset.turnLimit ?? DEFAULT_TURN_LIMIT,
    truncated: dataset.truncated === true
  }
}
