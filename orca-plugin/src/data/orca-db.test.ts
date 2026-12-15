import { assert, test } from 'orca/testing'
import { mkdtempSync, rmSync, utimesSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getDatasetDiagnostics, readDataset, readSnapshot } from './orca-db'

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

function turnPayload(outputTokens = 50): string {
  return JSON.stringify({
    body: {
      turnId: 'turn-1',
      state: 'completed',
      outcome: 'success',
      startedAt: 1_000,
      completedAt: 2_000,
      contextUsage: {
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

function insertTurn(db: TestDatabase, itemId: string, outputTokens = 50): void {
  db.prepare(
    `INSERT INTO journal_items (session_id, epoch, item_id, ordinal, sequence, kind, payload_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run('s1', 'e1', itemId, 1, 1, 'turn', turnPayload(outputTokens))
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
