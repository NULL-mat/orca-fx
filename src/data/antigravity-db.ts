import { existsSync, readdirSync, statSync, type Dirent } from 'node:fs'
import { basename, join } from 'node:path'
import type { RawTurn } from '../metrics/aggregate'
import { readDatabase } from '../vendor/database.mjs'

type Generation = {
  index?: number
  executionId?: string | null
  requestId?: string | null
  stepIndices?: number[] | null
  modelName?: string | null
  responseModel?: string | null
  responseModelFull?: string | null
  inputTokens?: number | null
  cacheReadTokens?: number | null
  outputTokens?: number | null
  /** ChatModelMetadata timings: decode start and decode end relative to the request. */
  ttftMs?: number | null
  streamingMs?: number | null
  context?: {
    usedTokens?: number | null
    maxTokens?: number | null
  } | null
}

type GenerationTime = {
  createdMs?: number | null
  viewableMs?: number | null
  finishedMs?: number | null
  completedMs?: number | null
  startedMs?: number | null
}

type Workspace = { name?: string | null; path?: string | null }
type WorkspaceDetails = {
  projectId?: string | null
  worktreeId?: string | null
  workspaces?: Workspace[] | null
}

type AntigravityDatabase = {
  generations?: Generation[] | null
  times?: Map<number, GenerationTime> | null
  workspace?: Workspace | null
  workspaceDetails?: WorkspaceDetails | null
}

type ConversationCacheEntry = {
  stamp: string
  turns: RawTurn[]
}

/** Parsed turns keyed by conversation DB path, invalidated by DB+WAL stamp. */
const conversationCache = new Map<string, ConversationCacheEntry>()

/** Test/diagnostic hook: drop the per-conversation derivation cache. */
export function clearAntigravityCache(): void {
  conversationCache.clear()
}

function safeReaddir(path: string): Dirent[] {
  try {
    return readdirSync(path, { withFileTypes: true })
  } catch {
    return []
  }
}

function fileStamp(path: string): string {
  try {
    const stat = statSync(path)
    return `${stat.mtimeMs}:${stat.size}`
  } catch {
    return 'missing'
  }
}

function conversationStamp(dbPath: string): string {
  return `${fileStamp(dbPath)}|${fileStamp(`${dbPath}-wal`)}`
}

function token(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

function positiveElapsed(start: unknown, end: unknown): number | null {
  return typeof start === 'number' &&
    Number.isFinite(start) &&
    start > 0 &&
    typeof end === 'number' &&
    Number.isFinite(end) &&
    end > start
    ? end - start
    : null
}

function resolveWorkspaceId(
  database: AntigravityDatabase,
  accountName: string
): string | null {
  return (
    database.workspaceDetails?.worktreeId ||
    database.workspaceDetails?.workspaces?.[0]?.path ||
    database.workspace?.path ||
    database.workspace?.name ||
    accountName ||
    null
  )
}

/**
 * Convert one Antigravity generation into a `RawTurn`.
 *
 * Timing semantics (ported from lib/analytics.mjs `requestEvents`):
 * - `ttftMs` is the provider's generation TTFT; when absent on a single-step
 *   generation it falls back to `viewableMs - createdMs`.
 * - `streamingMs` is the provider's decode duration; when absent on a
 *   single-step generation it falls back to `finished/completedMs - viewableMs`.
 * - `durationMs` is the single-step start → finish span. Multi-step
 *   generations only expose the provider TTFT/streaming pair.
 * - `contextUsedTokens` / `contextWindowTokens` come from the generation's
 *   context metadata (`usedTokens`, `maxTokens`); they are null when absent.
 */
export function turnFromGeneration(
  accountName: string,
  conversationId: string,
  workspaceId: string | null,
  generation: Generation,
  times: Map<number, GenerationTime>,
  position: number
): RawTurn {
  const stepIndices = Array.isArray(generation.stepIndices) ? generation.stepIndices : []
  const stepTimes = stepIndices
    .map((stepIndex) => times.get(stepIndex))
    .filter((time): time is GenerationTime => Boolean(time))

  const starts = stepTimes
    .map((time) => time.createdMs ?? time.startedMs)
    .map(finite)
    .filter((value): value is number => value !== null)
  const ends = stepTimes
    .map((time) => time.finishedMs ?? time.completedMs)
    .map(finite)
    .filter((value): value is number => value !== null)

  // Upstream only uses step times for a single-step generation; multi-step
  // generations may include tool rounds that would inflate the duration.
  const single = stepIndices.length === 1 ? times.get(stepIndices[0]) : undefined
  const startAnchor = single ? (finite(single.createdMs) ?? finite(single.startedMs)) : null
  const endAnchor = single ? (finite(single.finishedMs) ?? finite(single.completedMs)) : null
  const ttftMs =
    finite(generation.ttftMs) ?? positiveElapsed(startAnchor, single?.viewableMs)
  const streamingMs =
    finite(generation.streamingMs) ?? positiveElapsed(single?.viewableMs, endAnchor)
  const durationMs =
    positiveElapsed(startAnchor, endAnchor) ??
    (ttftMs !== null && streamingMs !== null ? ttftMs + streamingMs : null)

  const contextUsedTokens = finite(generation.context?.usedTokens)
  const contextWindowTokens = finite(generation.context?.maxTokens)

  const generationId =
    generation.executionId ||
    generation.requestId ||
    `${conversationId}:${generation.index ?? position}`

  return {
    id: `${accountName}:${generationId}`,
    sessionId: conversationId,
    turnId: generationId,
    provider: 'antigravity',
    model:
      generation.modelName ||
      generation.responseModel ||
      generation.responseModelFull ||
      null,
    workspaceId,
    startedAt: starts.length ? Math.min(...starts) : startAnchor,
    completedAt: ends.length ? Math.max(...ends) : endAnchor,
    durationMs,
    ttftMs,
    streamingMs,
    hasUsage: true,
    contextUsedTokens,
    contextWindowTokens,
    inputTokens: token(generation.inputTokens),
    cacheReadTokens: token(generation.cacheReadTokens),
    cacheCreationTokens: 0,
    outputTokens: token(generation.outputTokens),
    state: null,
    outcome: null
  }
}

/**
 * Read the Antigravity conversation databases Orca keeps under
 * `agy-sessions/<account>/conversations/*.db`. The schedule is the same
 * Antigravity schema the original plugin parses (`gen_metadata`, `steps`,
 * `trajectory_metadata_blob`), so the vendored parser can decode per-request
 * input, cache, output, TTFT, duration and context metadata.
 *
 * Read-only: `readDatabase` opens each database with `PRAGMA query_only=ON`.
 * Derived turns are cached per conversation DB and invalidated by the DB+WAL
 * stamp, so a refresh that does not change conversation files does not
 * re-derive every generation.
 */
export function readAntigravityTurns(dataDir: string): RawTurn[] {
  const root = join(dataDir, 'agy-sessions')
  if (!existsSync(root)) return []

  const turns: RawTurn[] = []
  for (const account of safeReaddir(root)) {
    if (!account.isDirectory()) continue
    const accountDir = join(root, account.name)
    const conversationsDir = join(accountDir, 'conversations')
    if (!existsSync(conversationsDir)) continue

    for (const file of safeReaddir(conversationsDir)) {
      if (!file.isFile() || !file.name.endsWith('.db')) continue
      const conversationId = basename(file.name, '.db')
      const dbPath = join(conversationsDir, file.name)
      const stamp = conversationStamp(dbPath)
      const cached = conversationCache.get(dbPath)
      if (cached && cached.stamp === stamp) {
        turns.push(...cached.turns)
        continue
      }

      let database: AntigravityDatabase | null = null
      // A WAL checkpoint can make the first snapshot inconsistent; retry once
      // instead of dropping a whole conversation from the dashboard.
      for (let attempt = 0; attempt < 2 && !database; attempt += 1) {
        try {
          database = readDatabase(accountDir, conversationId, {
            force: attempt > 0
          }) as AntigravityDatabase | null
        } catch {
          database = null
        }
      }
      if (!database) continue

      const workspaceId = resolveWorkspaceId(database, account.name)
      const times = database.times ?? new Map<number, GenerationTime>()
      const conversationTurns: RawTurn[] = []
      for (const [position, generation] of (database.generations ?? []).entries()) {
        conversationTurns.push(
          turnFromGeneration(
            account.name,
            conversationId,
            workspaceId,
            generation,
            times,
            position
          )
        )
      }
      conversationCache.set(dbPath, { stamp, turns: conversationTurns })
      turns.push(...conversationTurns)
    }
  }

  return turns
}
