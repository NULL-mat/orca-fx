import { assert, test } from 'orca/testing'
import { mkdtempSync, rmSync, utimesSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  cacheTtlMs,
  getDatasetDiagnostics,
  readDataset,
  readSnapshot,
  readTotals
} from './orca-db'

const require = createRequire(import.meta.url)
const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: new (
    path: string,
    options?: { readOnly?: boolean }
  ) => {
    exec(sql: string): void
    prepare(sql: string): {
      run(...params: unknown[]): unknown
      all(...params: unknown[]): unknown[]
      get(...params: unknown[]): unknown
    }
    close(): void
  }
}

type TestDatabase = InstanceType<typeof DatabaseSync>

function createDatabase(): { dir: string; dbPath: string; db: TestDatabase } {
  const dir = mkdtempSync(join(tmpdir(), 'orca-plugin-db-'))
  const dbPath = join(dir, 'agent-session-domain.db')
  const db = new DatabaseSync(dbPath)
  db.exec(`
    CREATE TABLE agent_session_records (
      session_id TEXT PRIMARY KEY,
      record_json TEXT NOT NULL
    );
    CREATE TABLE journal_items (
      session_id TEXT NOT NULL,
      epoch TEXT NOT NULL,
      item_id TEXT NOT NULL,
      ordinal INTEGER NOT NULL DEFAULT 0,
      sequence INTEGER NOT NULL DEFAULT 0,
      kind TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      PRIMARY KEY (session_id, epoch, item_id)
    );
  `)
  db.prepare('INSERT INTO agent_session_records (session_id, record_json) VALUES (?, ?)').run(
    's1',
    JSON.stringify({
      provider: 'codex',
      options: { model: 'gpt-6.2-sol' },
      location: { workspaceId: 'p1::C:/work/alpha' }
    })
  )
  return { dir, dbPath, db }
}

function turnPayload(
  outputTokens = 50,
  options: { durationMs?: number; contextUsage?: unknown } = {}
): string {
  return JSON.stringify({
    body: {
      turnId: 'turn-1',
      state: 'completed',
      outcome: 'success',
      startedAt: 1_000,
      completedAt: 2_000,
      ...(options.durationMs ? { durationMs: options.durationMs } : {}),
      contextUsage: options.contextUsage ?? {
        used: {
          usage: {
            inputTokens: 100,
            cacheReadInputTokens: 20,
            cacheCreationInputTokens: 0,
            outputTokens
          }
        }
      }
    }
  })
}

function insertTurn(
  db: TestDatabase,
  itemId: string,
  outputTokens = 50,
  options: { durationMs?: number; contextUsage?: unknown } = {}
): void {
  db.prepare(
    `INSERT INTO journal_items (session_id, epoch, item_id, ordinal, sequence, kind, payload_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run('s1', 'e1', itemId, 1, 1, 'turn', turnPayload(outputTokens, options))
}

function updateTurn(db: TestDatabase, itemId: string, outputTokens: number): void {
  db.prepare(
    `UPDATE journal_items SET payload_json = ? WHERE session_id = ? AND epoch = ? AND item_id = ?`
  ).run(turnPayload(outputTokens), 's1', 'e1', itemId)
}

/** Force the DB file stamp to move even on a coarse filesystem timestamp. */
function touchDatabase(dbPath: string): void {
  const future = new Date(Date.now() + 5000)
  utimesSync(dbPath, future, future)
}

async function withIsolatedDataDir<T>(dir: string, run: () => T): Promise<T> {
  const previous = process.env.ORCA_USER_DATA_PATH
  process.env.ORCA_USER_DATA_PATH = dir
  try {
    return run()
  } finally {
    if (previous === undefined) delete process.env.ORCA_USER_DATA_PATH
    else process.env.ORCA_USER_DATA_PATH = previous
  }
}

test('cache TTL is at least two refresh intervals and 30 seconds', () => {
  assert.equal(cacheTtlMs(5), 30_000)
  assert.equal(cacheTtlMs(15), 30_000)
  assert.equal(cacheTtlMs(20), 40_000)
  assert.equal(cacheTtlMs(300), 600_000)
})

test('caches by DB+WAL stamp and merges only new journal rows', async () => {
  const { dir, dbPath, db } = createDatabase()
  try {
    await withIsolatedDataDir(dir, () => {
      insertTurn(db, 'item-1')
      db.close()

      const first = readDataset(dbPath)
      assert.equal(first.available, true)
      assert.equal(first.turns.length, 1)
      assert.equal(first.sessions, 1)
      assert.equal(first.workspaceCount, 1)
      assert.equal(first.items, 1)
      assert.equal(first.turns[0].outputTokens, 50)
      assert.equal(first.turns[0].model, 'gpt-6.2-sol')

      const fullDiagnostics = getDatasetDiagnostics(dbPath)
      assert.equal(fullDiagnostics.mode, 'full')
      assert.equal(fullDiagnostics.cacheHit, false)
      assert.equal(fullDiagnostics.fullReads, 1)
      assert.ok((fullDiagnostics.lastQueryMs ?? -1) >= 0)

      const second = readDataset(dbPath)
      assert.equal(second.generatedAt, first.generatedAt)
      const cacheDiagnostics = getDatasetDiagnostics(dbPath)
      assert.equal(cacheDiagnostics.mode, 'cache')
      assert.equal(cacheDiagnostics.cacheHit, true)
      assert.equal(cacheDiagnostics.cacheHits, 1)
      assert.equal(cacheDiagnostics.lastQueryMs, 0)
    })

    // Append a second turn and move the stamp.
    const writable = new DatabaseSync(dbPath)
    insertTurn(writable, 'item-2', 75)
    writable.close()
    touchDatabase(dbPath)

    await withIsolatedDataDir(dir, () => {
      const third = readDataset(dbPath)
      assert.equal(third.turns.length, 2)
      assert.equal(third.items, 2)
      const incremental = getDatasetDiagnostics(dbPath)
      assert.equal(incremental.mode, 'incremental')
      assert.equal(incremental.incrementalReads, 1)
      assert.equal(incremental.newRows, 1)
      assert.equal(incremental.cacheHit, false)
    })

    // Update an existing row inside the overlap window.
    const writableAgain = new DatabaseSync(dbPath)
    updateTurn(writableAgain, 'item-1', 999)
    writableAgain.close()
    touchDatabase(dbPath)

    await withIsolatedDataDir(dir, () => {
      const fourth = readDataset(dbPath)
      assert.equal(fourth.turns.length, 2)
      const updated = fourth.turns.find((turn) => turn.id === 'item-1')
      assert.equal(updated?.outputTokens, 999)
    })
  } finally {
    try {
      db.close()
    } catch {
      // Already closed.
    }
    rmSync(dir, { recursive: true, force: true })
  }
})

test('reports an unavailable database without throwing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'orca-plugin-db-missing-'))
  const dbPath = join(dir, 'missing.db')
  try {
    await withIsolatedDataDir(dir, () => {
      const dataset = readDataset(dbPath)
      assert.equal(dataset.available, false)
      assert.equal(dataset.reason, 'database-not-found')
      const diagnostics = getDatasetDiagnostics(dbPath)
      assert.equal(diagnostics.mode, 'unavailable')
      assert.equal(diagnostics.error, 'database-not-found')

      const snapshot = readSnapshot({ range: 'all' }, dbPath)
      assert.equal(snapshot.available, false)
      assert.equal(snapshot.totals.requests, 0)
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('reads duration, context occupancy and report-only turns from the journal', async () => {
  const { dir, dbPath, db } = createDatabase()
  try {
    insertTurn(db, 'estimate', 50, {
      durationMs: 1_500,
      contextUsage: {
        window: { tokens: 200_000 },
        used: {
          kind: 'estimate',
          usage: { inputTokens: 150_000, cacheReadInputTokens: 0, outputTokens: 0 }
        }
      }
    })
    db.prepare(
      `INSERT INTO journal_items (session_id, epoch, item_id, ordinal, sequence, kind, payload_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      's1',
      'e1',
      'report',
      1,
      2,
      'turn',
      JSON.stringify({
        body: {
          turnId: 'turn-report',
          state: 'completed',
          outcome: 'success',
          startedAt: 3_000,
          completedAt: 5_000,
          durationMs: 2_000,
          contextUsage: {
            window: { tokens: 1_000 },
            used: { kind: 'report', usedTokens: 900, windowTokens: 1_000 }
          }
        }
      })
    )
    db.close()

    await withIsolatedDataDir(dir, () => {
      const dataset = readDataset(dbPath)
      assert.equal(dataset.available, true)
      assert.equal(dataset.turns.length, 2)

      const estimate = dataset.turns.find((turn) => turn.id === 'estimate')
      assert.ok(estimate)
      assert.equal(estimate.hasUsage, true)
      assert.equal(estimate.durationMs, 1_500)
      assert.equal(estimate.ttftMs, null)
      assert.equal(estimate.contextUsedTokens, 150_000)
      assert.equal(estimate.contextWindowTokens, 200_000)

      const report = dataset.turns.find((turn) => turn.id === 'report')
      assert.ok(report)
      assert.equal(report.hasUsage, false)
      assert.equal(report.durationMs, 2_000)
      assert.equal(report.contextUsedTokens, 900)
      assert.equal(report.contextWindowTokens, 1_000)
      assert.equal(report.inputTokens, 0)

      const snapshot = readSnapshot({ range: 'all' }, dbPath)
      assert.equal(snapshot.totals.requests, 2)
      assert.equal(snapshot.totals.inputTokens, 150_000)
      // The report-only turn has no token usage, but the newest context sample
      // still drives the aggregate occupancy.
      assert.equal(snapshot.context.usedTokens, 900)
      assert.equal(snapshot.context.windowTokens, 1_000)
      assert.equal(snapshot.context.occupancy, 0.9)
      assert.equal(snapshot.requests[0].durationMs, 2_000)
      assert.equal(snapshot.requests[0].contextOccupancy, 0.9)
      assert.equal(snapshot.requests[0].hasUsage, false)
      assert.equal(
        readTotals(dbPath).totalTokens,
        snapshot.totals.totalTokens
      )
    })
  } finally {
    try {
      db.close()
    } catch {
      // Already closed.
    }
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a stamp-unchanged refresh is not reported as a cache hit', async () => {
  const { dir, dbPath, db } = createDatabase()
  try {
    insertTurn(db, 'item-1')
    db.close()

    await withIsolatedDataDir(dir, () => {
      readDataset(dbPath, { ttlMs: 60_000 })
      const cached = readDataset(dbPath, { ttlMs: 60_000 })
      assert.equal(cached.turns.length, 1)
      assert.equal(getDatasetDiagnostics(dbPath).mode, 'cache')
      assert.equal(getDatasetDiagnostics(dbPath).cacheHits, 1)

      // TTL expired but the stamp did not move: the reader refreshes only the
      // Antigravity side and must not claim a cache hit.
      const refreshed = readDataset(dbPath, { ttlMs: 0 })
      assert.equal(refreshed.turns.length, 1)
      const diagnostics = getDatasetDiagnostics(dbPath)
      assert.equal(diagnostics.mode, 'refresh')
      assert.equal(diagnostics.cacheHit, false)
      assert.equal(diagnostics.cacheHits, 1)
      assert.equal(diagnostics.antigravityRefresh, 1)
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('degrades to an unavailable dataset when node:sqlite is missing', async () => {
  const { dir, dbPath, db } = createDatabase()
  try {
    insertTurn(db, 'item-1')
    db.close()
    await withIsolatedDataDir(dir, () => {
      const dataset = readDataset(dbPath, { databaseSync: null })
      assert.equal(dataset.available, false)
      assert.equal(dataset.reason, 'sqlite-unavailable')
      const diagnostics = getDatasetDiagnostics(dbPath)
      assert.equal(diagnostics.mode, 'unavailable')
      assert.ok(diagnostics.error)
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('exposes the turn cap and reports truncation in diagnostics', async () => {
  const { dir, dbPath, db } = createDatabase()
  try {
    insertTurn(db, 'item-1')
    insertTurn(db, 'item-2')
    insertTurn(db, 'item-3')
    db.close()

    await withIsolatedDataDir(dir, () => {
      const dataset = readDataset(dbPath, { turnLimit: 2 })
      assert.equal(dataset.turns.length, 2)
      assert.equal(dataset.truncated, true)
      assert.equal(dataset.turnLimit, 2)
      const diagnostics = getDatasetDiagnostics(dbPath)
      assert.equal(diagnostics.turnLimit, 2)
      assert.equal(diagnostics.turnsLoaded, 2)
      assert.equal(diagnostics.truncated, true)

      const snapshot = readSnapshot({ range: 'all' }, dbPath, { turnLimit: 2 })
      assert.equal(snapshot.truncated, true)
      assert.equal(snapshot.turnLimit, 2)
      assert.equal(snapshot.loadedTurns, 2)
      assert.equal(snapshot.turns, 2)
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
