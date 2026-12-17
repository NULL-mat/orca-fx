import { assert, test } from 'orca/testing'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readJournal, resetJournalCache } from './journal'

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
type TestRow = {
  session_id: string
  item_id: string
  sequence: number
  kind: string
  payload_json: string
  observedAt?: number
  subagent_row?: number
  subagent_group_key?: string | null
  producer_agent_id?: string | null
  producer_parent_ref?: string | null
  turn_id?: string | null
  revision?: number
}

function sha(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

function createDatabase(options: { observedAt?: boolean } = {}): {
  dir: string
  dbPath: string
  db: TestDatabase
} {
  const dir = mkdtempSync(join(tmpdir(), 'orca-journal-'))
  const dbPath = join(dir, 'agent-session-domain.db')
  const db = new DatabaseSync(dbPath)
  const observed = options.observedAt ? ', observedAt INTEGER' : ''
  db.exec(`
    CREATE TABLE journal_items (
      session_id TEXT NOT NULL,
      epoch TEXT NOT NULL DEFAULT 'e1',
      item_id TEXT NOT NULL,
      ordinal INTEGER NOT NULL DEFAULT 0,
      revision INTEGER NOT NULL DEFAULT 0,
      sequence INTEGER NOT NULL,
      hidden INTEGER NOT NULL DEFAULT 0,
      subagent_row INTEGER NOT NULL DEFAULT 0,
      subagent_group_key TEXT,
      turn_id TEXT,
      producer_agent_id TEXT,
      producer_parent_ref TEXT,
      kind TEXT,
      payload_json TEXT NOT NULL${observed},
      PRIMARY KEY (session_id, epoch, item_id)
    );
  `)
  return { dir, dbPath, db }
}

const observedAtSupport = new WeakMap<object, boolean>()

function hasObservedAtColumn(db: TestDatabase): boolean {
  const cached = observedAtSupport.get(db)
  if (cached !== undefined) return cached
  const columns = (
    db.prepare('PRAGMA table_info(journal_items)').all() as Array<{ name?: unknown }>
  ).map((row) => String(row.name ?? ''))
  const supported = columns.includes('observedAt')
  observedAtSupport.set(db, supported)
  return supported
}

function insert(db: TestDatabase, row: TestRow): void {
  const hasObservedAt = hasObservedAtColumn(db) && 'observedAt' in row
  const columns = [
    'session_id',
    'epoch',
    'item_id',
    'ordinal',
    'revision',
    'sequence',
    'hidden',
    'subagent_row',
    'subagent_group_key',
    'turn_id',
    'producer_agent_id',
    'producer_parent_ref',
    'kind',
    'payload_json'
  ]
  const values: unknown[] = [
    row.session_id,
    'e1',
    row.item_id,
    0,
    row.revision ?? 0,
    row.sequence,
    0,
    row.subagent_row ?? 0,
    row.subagent_group_key ?? null,
    row.turn_id ?? null,
    row.producer_agent_id ?? null,
    row.producer_parent_ref ?? null,
    row.kind,
    row.payload_json
  ]
  if (hasObservedAt) {
    columns.push('observedAt')
    values.push(row.observedAt)
  }
  db.prepare(
    `INSERT INTO journal_items (${columns.join(', ')}) VALUES (${columns
      .map(() => '?')
      .join(', ')})`
  ).run(...values)
}

function payload(body: Record<string, unknown>, observedAt = 0): string {
  return JSON.stringify({
    itemId: 'item',
    revision: 1,
    body,
    sequence: 1,
    observedAt
  })
}

function seed(db: TestDatabase): void {
  insert(db, {
    session_id: 's1',
    item_id: 'tool-1',
    sequence: 1,
    kind: 'tool-call',
    observedAt: 1_000,
    payload_json: payload(
      {
        kind: 'tool-call',
        callId: 'call-1',
        name: 'Bash',
        input: { command: 'rm -rf /tmp/x # SECRET_PROMPT', description: 'SECRET_DESCRIPTION' },
        state: 'completed',
        durationMs: 12,
        output: { head: 'TOP_SECRET_OUTPUT', byteLength: 99 }
      },
      1_000
    )
  })
  insert(db, {
    session_id: 's1',
    item_id: 'tool-2',
    sequence: 2,
    kind: 'tool-call',
    observedAt: 1_100,
    payload_json: payload(
      {
        kind: 'tool-call',
        callId: 'call-2',
        name: 'Edit C:\\very\\secret\\prompt.txt',
        input: { file_path: 'C:/very/secret/.env', old_string: 'OLD_SECRET', new_string: 'NEW_SECRET' },
        state: 'failed',
        output: { head: 'FAIL_SECRET' }
      },
      1_100
    )
  })
  insert(db, {
    session_id: 's1',
    item_id: 'question-1',
    sequence: 3,
    kind: 'question',
    observedAt: 1_200,
    payload_json: payload(
      {
        kind: 'question',
        question: 'SECRET_QUESTION_TEXT',
        options: [
          { id: 'opt-1', label: 'OPTION_SECRET_1' },
          { id: 'opt-2', label: 'OPTION_SECRET_2' }
        ],
        questions: [
          {
            id: 'q1',
            question: 'SECRET_QUESTION_TEXT',
            header: 'HEADER_SECRET',
            options: [
              { id: 'opt-1', label: 'OPTION_SECRET_1' },
              { id: 'opt-2', label: 'OPTION_SECRET_2' }
            ]
          }
        ],
        resolution: { state: 'pending', selectedOptionId: 'OPTION_SECRET_1' }
      },
      1_200
    )
  })
  insert(db, {
    session_id: 's1',
    item_id: 'diff-1',
    sequence: 4,
    kind: 'diff',
    observedAt: 1_300,
    payload_json: payload(
      {
        kind: 'diff',
        path: 'C:/repo/src/secret-file.ts',
        patch: { head: 'PATCH_SECRET', byteLength: 1234, digest: 'digest' }
      },
      1_300
    )
  })
  insert(db, {
    session_id: 's1',
    item_id: 'status-compaction',
    sequence: 5,
    kind: 'status',
    observedAt: 1_400,
    payload_json: payload(
      {
        kind: 'status',
        presentation: 'compaction',
        text: 'COMPACTION_SECRET',
        compaction: { tokensBefore: 120_000, tokensAfter: 30_000 }
      },
      1_400
    )
  })
  insert(db, {
    session_id: 's1',
    item_id: 'status-stop',
    sequence: 6,
    kind: 'status',
    observedAt: 1_450,
    payload_json: payload(
      {
        kind: 'status',
        presentation: 'orca-stop',
        text: 'STOP_SECRET',
        failure: { kind: 'SECRET_FAILURE' }
      },
      1_450
    )
  })
  insert(db, {
    session_id: 's1',
    item_id: 'agent-start-1',
    sequence: 7,
    kind: 'agent-start',
    observedAt: 1_500,
    payload_json: payload(
      {
        kind: 'agent-start',
        dispatchId: 'dispatch-SECRET',
        worker: {
          party: {
            address: 'SECRET_ADDRESS',
            terminalHandle: 'SECRET_TERMINAL',
            orcaSessionId: 's2'
          },
          name: 'SECRET_NAME',
          agent: 'claude'
        },
        task: 'TASK_SECRET'
      },
      1_500
    )
  })
  insert(db, {
    session_id: 's1',
    item_id: 'handoff-1',
    sequence: 8,
    kind: 'agent-handoff',
    observedAt: 1_550,
    payload_json: payload(
      {
        kind: 'agent-handoff',
        launchId: 'launch-SECRET',
        agent: {
          party: { terminalHandle: {}, orcaSessionId: 's3', address: 'SECRET_ADDRESS' },
          name: 'SECRET_NAME',
          agent: 'qoder-cn'
        },
        task: 'HANDOFF_SECRET'
      },
      1_550
    )
  })
  insert(db, {
    session_id: 's1',
    item_id: 'subagent-tool',
    sequence: 9,
    kind: 'tool-call',
    observedAt: 1_600,
    subagent_row: 1,
    subagent_group_key: 'GROUP_SECRET_KEY',
    producer_agent_id: 'producer-secret-id',
    producer_parent_ref: 'PARENT_SECRET',
    turn_id: 'turn-secret-id',
    payload_json: payload(
      {
        kind: 'tool-call',
        callId: 'call-3',
        name: 'Read',
        input: { file_path: 'C:/repo/src/subagent.ts' },
        state: 'completed',
        output: { head: 'SUBAGENT_OUTPUT_SECRET' }
      },
      1_600
    )
  })
  insert(db, {
    session_id: 's1',
    item_id: 'malformed',
    sequence: 10,
    kind: 'tool-call',
    observedAt: 1_700,
    payload_json: '{ this is not json'
  })
  insert(db, {
    session_id: 's2',
    item_id: 'tool-s2',
    sequence: 1,
    kind: 'tool-call',
    observedAt: 2_000,
    payload_json: payload(
      {
        kind: 'tool-call',
        callId: 'call-s2',
        name: 'Write',
        input: { file_path: 'C:/repo/src/other.ts', content: 'SECRET_CONTENT' },
        state: 'completed'
      },
      2_000
    )
  })
}

function eventOf(response: ReturnType<typeof readJournal>, sequence: number) {
  const session = response.sessions.find((item) => item.sessionId === 's1')
  return session?.events.find((item) => item.sequence === sequence)
}

test('reads selected sessions and maps tool calls, questions, diffs and compactions', () => {
  resetJournalCache()
  const { dir, dbPath, db } = createDatabase()
  try {
    seed(db)
    const response = readJournal(['s1'], { dbPath, ttlMs: 60_000 })

    assert.equal(response.available, true)
    assert.equal(response.reason, undefined)
    assert.equal(response.schema.ok, true)
    assert.equal(response.schema.schemaVersion, 0)
    assert.deepEqual(response.schema.missing, [])
    assert.equal(response.sessions.length, 1)
    assert.equal(response.sessions[0].sessionId, 's1')
    assert.equal(response.sessions[0].limit, 400)
    assert.equal(response.sessions[0].truncated, false, 'all 10 rows fit under the 400-event cap')
    assert.equal(response.coverage.requested, 1)
    assert.equal(response.coverage.queried, 1)

    const tool = eventOf(response, 1)
    assert.ok(tool)
    assert.equal(tool.kind, 'tool-call')
    assert.equal(tool.tool, 'Bash')
    assert.equal(tool.callIdHash, sha('call-1').slice(0, 12))
    assert.equal(tool.state, 'completed')
    assert.equal(tool.durationMs, 12)
    assert.equal(tool.command, 'rm', 'only the first command token is returned')
    assert.equal(tool.sessionId, 's1')

    const edit = eventOf(response, 2)
    assert.ok(edit)
    assert.equal(edit.tool, 'Edit', 'a path embedded in the tool name is stripped')
    assert.equal(edit.basename, '.env')
    assert.equal(edit.state, 'failed')

    const question = eventOf(response, 3)
    assert.ok(question)
    assert.equal(question.question?.questionCount, 1)
    assert.equal(question.question?.optionCount, 2)
    assert.equal(question.question?.resolved, false)
    assert.equal(question.question?.state, 'pending')

    const diff = eventOf(response, 4)
    assert.ok(diff)
    assert.equal(diff.diff?.basename, 'secret-file.ts')
    assert.equal(diff.diff?.fileCount, 1)

    const compaction = eventOf(response, 5)
    assert.ok(compaction)
    assert.equal(compaction.compaction?.tokensBefore, 120_000)
    assert.equal(compaction.compaction?.tokensAfter, 30_000)
    assert.equal(compaction.compaction?.presentation, 'compaction')

    assert.equal(eventOf(response, 6), undefined, 'non-compaction status text is not a timeline event')

    const start = eventOf(response, 7)
    assert.ok(start)
    assert.equal(start.agent?.agent, 'claude')
    assert.equal(start.agent?.dispatchIdHash, sha('dispatch-SECRET').slice(0, 12))
    assert.equal(start.agent?.workerSessionIdHash, sha('s2').slice(0, 12))

    const handoff = eventOf(response, 8)
    assert.ok(handoff)
    assert.equal(handoff.agent?.agent, 'qoder-cn')
    assert.equal(handoff.agent?.workerSessionIdHash, sha('s3').slice(0, 12))

    const subagent = eventOf(response, 9)
    assert.ok(subagent)
    assert.equal(subagent.subagent?.row, true)
    assert.equal(subagent.subagent?.groupKeyHash, sha('GROUP_SECRET_KEY').slice(0, 16))
    assert.equal(subagent.subagent?.producerAgentIdHash, sha('producer-secret-id').slice(0, 12))
    assert.equal(subagent.subagent?.parentRefHash, sha('PARENT_SECRET').slice(0, 12))
    assert.equal(subagent.turnIdHash, sha('turn-secret-id').slice(0, 12))

    assert.ok(response.coverage.skippedEvents >= 2, 'malformed JSON and non-timeline statuses are skipped')
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('never returns prompt, message, output, patch, question or credential text', () => {
  resetJournalCache()
  const { dir, dbPath, db } = createDatabase()
  try {
    seed(db)
    const serialized = JSON.stringify(readJournal(['s1'], { dbPath, ttlMs: 60_000 }))
    for (const secret of [
      'SECRET_PROMPT',
      'SECRET_DESCRIPTION',
      'TOP_SECRET_OUTPUT',
      'FAIL_SECRET',
      'OLD_SECRET',
      'NEW_SECRET',
      'SECRET_QUESTION_TEXT',
      'OPTION_SECRET_1',
      'OPTION_SECRET_2',
      'HEADER_SECRET',
      'PATCH_SECRET',
      'COMPACTION_SECRET',
      'STOP_SECRET',
      'SECRET_FAILURE',
      'TASK_SECRET',
      'HANDOFF_SECRET',
      'SECRET_ADDRESS',
      'SECRET_TERMINAL',
      'SECRET_NAME',
      'GROUP_SECRET_KEY',
      'producer-secret-id',
      'PARENT_SECRET',
      'SUBAGENT_OUTPUT_SECRET',
      'SECRET_CONTENT'
    ]) {
      assert.ok(!serialized.includes(secret), `payload omits ${secret}`)
    }
    // Allowed metadata is still present.
    assert.ok(serialized.includes('Bash'))
    assert.ok(serialized.includes('secret-file.ts'))
    assert.ok(serialized.includes('.env'))
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('schema probe failure is a diagnostic, not a throw', () => {
  resetJournalCache()
  const dir = mkdtempSync(join(tmpdir(), 'orca-journal-bad-'))
  const dbPath = join(dir, 'agent-session-domain.db')
  const db = new DatabaseSync(dbPath)
  try {
    db.exec('CREATE TABLE journal_items (session_id TEXT, kind TEXT, payload_json TEXT)')
    const response = readJournal(['s1'], { dbPath })
    assert.equal(response.available, false)
    assert.equal(response.reason, 'schema-mismatch')
    assert.equal(response.schema.ok, false)
    assert.ok(response.schema.missing.includes('journal_items.sequence'))
    assert.ok(response.schema.missing.includes('journal_items.item_id'))
    assert.ok(Array.isArray(response.coverage.notes))
    assert.equal(response.sessions.length, 0)
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a missing database, missing sqlite and the disabled flag degrade honestly', () => {
  resetJournalCache()
  const missing = readJournal(['s1'], {
    dbPath: join(tmpdir(), 'definitely-not-here', 'agent-session-domain.db')
  })
  assert.equal(missing.available, false)
  assert.equal(missing.reason, 'database-not-found')

  const { dir, dbPath, db } = createDatabase()
  try {
    const noSqlite = readJournal(['s1'], { dbPath, databaseSync: null })
    assert.equal(noSqlite.available, false)
    assert.equal(noSqlite.reason, 'sqlite-unavailable')

    const disabled = readJournal(['s1'], { dbPath, enabled: false })
    assert.equal(disabled.available, false)
    assert.equal(disabled.reason, 'disabled')
    assert.equal(disabled.schema.ok, false, 'the disabled path does not open the database')
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('caps sessions and events and reports both', () => {
  resetJournalCache()
  const { dir, dbPath, db } = createDatabase()
  try {
    seed(db)
    const capped = readJournal(['s1', 's2'], { dbPath, maxSessions: 1, ttlMs: 60_000 })
    assert.equal(capped.available, true)
    assert.equal(capped.coverage.queried, 1)
    assert.equal(capped.coverage.capped, 1)
    assert.equal(capped.sessions.length, 1)
    assert.ok(capped.coverage.notes.some((note) => note.includes('not queried')))

    const limited = readJournal(['s1', 's2'], { dbPath, eventLimit: 4, ttlMs: 60_000 })
    const session = limited.sessions.find((item) => item.sessionId === 's1')
    assert.ok(session)
    assert.equal(session.limit, 4)
    // The newest four rows include one malformed payload; it is skipped, so
    // three valid events survive while the row cap still reports truncation.
    assert.equal(session.events.length, 3)
    assert.equal(session.truncated, true)
    assert.ok(session.events[0].sequence < session.events[1].sequence, 'oldest first')
    assert.ok(limited.coverage.notes.some((note) => note.includes('exceeded 4 journal events')))
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('cache is keyed by the database stamp and expires with the TTL', () => {
  resetJournalCache()
  const { dir, dbPath, db } = createDatabase()
  try {
    seed(db)
    const first = readJournal(['s1'], { dbPath, ttlMs: 60_000 })
    assert.equal(first.coverage.cache.misses, 1)
    assert.equal(first.coverage.cache.hits, 0)

    const cached = readJournal(['s1'], { dbPath, ttlMs: 60_000 })
    assert.equal(cached.coverage.cache.hits, 1)
    assert.equal(cached.coverage.cache.misses, 1)
    assert.deepEqual(cached.sessions, first.sessions)

    // A new row changes the database size, so the stamp changes and the next
    // read must miss even inside the TTL.
    insert(db, {
      session_id: 's1',
      item_id: 'tool-late',
      sequence: 11,
      kind: 'tool-call',
      payload_json: payload({
        kind: 'tool-call',
        callId: 'call-late',
        name: 'Glob',
        input: { pattern: 'SECRET_PATTERN' },
        state: 'completed'
      })
    })
    const afterWrite = readJournal(['s1'], { dbPath, ttlMs: 60_000 })
    assert.equal(afterWrite.coverage.cache.misses, 2)

    const expired = readJournal(['s1'], { dbPath, ttlMs: 0 })
    assert.equal(expired.coverage.cache.misses, 3)
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('uses the optional observedAt column when a future schema has one', () => {
  resetJournalCache()
  const { dir, dbPath, db } = createDatabase({ observedAt: true })
  try {
    insert(db, {
      session_id: 's1',
      item_id: 'tool-1',
      sequence: 1,
      kind: 'tool-call',
      observedAt: 9_999,
      payload_json: payload(
        {
          kind: 'tool-call',
          callId: 'call-1',
          name: 'Read',
          input: { file_path: 'C:/repo/a.ts' },
          state: 'completed'
        },
        1
      )
    })
    const response = readJournal(['s1'], { dbPath, ttlMs: 60_000 })
    assert.equal(response.available, true)
    assert.equal(response.sessions[0].events[0].at, 9_999)
    assert.ok(!response.schema.notes.some((note) => note.includes('observedAt is absent')))
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
