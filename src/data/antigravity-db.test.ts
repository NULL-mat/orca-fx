import { assert, test } from 'orca/testing'
import { mkdirSync, mkdtempSync, rmSync, utimesSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readAntigravityTurns, turnFromGeneration } from './antigravity-db'

const require = createRequire(import.meta.url)
const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: new (path: string) => {
    exec(sql: string): void
    prepare(sql: string): { run(...params: unknown[]): unknown }
    close(): void
  }
}

function varint(value: number): Buffer {
  const bytes: number[] = []
  let rest = value
  while (rest >= 0x80) {
    bytes.push((rest & 0x7f) | 0x80)
    rest = Math.floor(rest / 0x80)
  }
  bytes.push(rest)
  return Buffer.from(bytes)
}

function fieldVarint(field: number, value: number): Buffer {
  return Buffer.concat([varint((field << 3) | 0), varint(value)])
}

function fieldBytes(field: number, value: Buffer): Buffer {
  return Buffer.concat([varint((field << 3) | 2), varint(value.length), value])
}

function text(value: string): Buffer {
  return Buffer.from(value, 'utf8')
}

/** A protobuf Duration message (field 1 seconds, field 2 nanos). */
function durationMs(ms: number): Buffer {
  const seconds = Math.floor(ms / 1000)
  const nanos = Math.round((ms - seconds * 1000) * 1e6)
  return Buffer.concat([fieldVarint(1, seconds), ...(nanos ? [fieldVarint(2, nanos)] : [])])
}

function generationBytes(): Buffer {
  const usage = Buffer.concat([
    fieldVarint(2, 2_000), // inputTokens
    fieldVarint(3, 1_500), // outputTokens
    fieldVarint(5, 8_000) // cacheReadTokens
  ])
  const context = Buffer.concat([
    fieldVarint(1, 120_000), // usedTokens
    fieldVarint(4, 1_000_000) // maxTokens
  ])
  const start = fieldBytes(10, context)
  const chat = Buffer.concat([
    fieldBytes(4, usage),
    fieldBytes(9, start),
    fieldBytes(11, durationMs(2_000)), // ttftMs
    fieldBytes(12, durationMs(6_000)), // streamingMs
    fieldBytes(21, text('Gemini 4 Neon (Medium)'))
  ])
  return Buffer.concat([
    fieldBytes(1, chat),
    fieldBytes(2, Buffer.from([0])), // packed stepIndices [0]
    fieldBytes(4, text('exec-1'))
  ])
}

function writeConversation(dataDir: string): void {
  const conversations = join(dataDir, 'agy-sessions', 'acct', 'conversations')
  mkdirSync(conversations, { recursive: true })
  const db = new DatabaseSync(join(conversations, 'conv.db'))
  db.exec(`
    CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB NOT NULL);
    CREATE TABLE steps (
      idx INTEGER PRIMARY KEY,
      step_type INTEGER,
      status INTEGER,
      metadata BLOB,
      step_payload BLOB
    );
  `)
  db.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)').run(0, generationBytes())
  db.prepare(
    'INSERT INTO steps (idx, step_type, status, metadata, step_payload) VALUES (?, ?, ?, ?, ?)'
  ).run(
    0,
    15,
    0,
    Buffer.concat([
      fieldBytes(1, durationMs(1_000)),
      fieldBytes(6, durationMs(3_000)),
      fieldBytes(7, durationMs(9_000))
    ]),
    null
  )
  db.close()
}

test('reads and caches derived turns by conversation file stamp', () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-agy-'))
  try {
    writeConversation(root)

    const first = readAntigravityTurns(root)
    assert.equal(first.length, 1)
    assert.equal(first[0].id, 'acct:exec-1')
    assert.equal(first[0].provider, 'antigravity')
    assert.equal(first[0].model, 'Gemini 4 Neon (Medium)')
    assert.equal(first[0].durationMs, 8_000)
    assert.equal(first[0].ttftMs, 2_000)
    assert.equal(first[0].streamingMs, 6_000)
    assert.equal(first[0].contextUsedTokens, 120_000)
    assert.equal(first[0].contextWindowTokens, 1_000_000)
    assert.equal(first[0].workspaceId, 'acct')

    // Unchanged stamp: the derived RawTurn object is reused, not rebuilt.
    const second = readAntigravityTurns(root)
    assert.equal(second[0], first[0])

    // Moving the file stamp invalidates the cache and re-derives the turn.
    const future = new Date(Date.now() + 5_000)
    utimesSync(join(root, 'agy-sessions', 'acct', 'conversations', 'conv.db'), future, future)
    const third = readAntigravityTurns(root)
    assert.notEqual(third[0], first[0])
    assert.equal(third[0].ttftMs, 2_000)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('maps Antigravity generation timing, cache and context metadata', () => {
  const times = new Map([
    [
      7,
      {
        createdMs: 1_000,
        viewableMs: 3_000,
        finishedMs: 9_000,
        completedMs: 9_500
      }
    ]
  ])
  const turn = turnFromGeneration(
    'account',
    'conversation',
    'workspace',
    {
      index: 0,
      executionId: 'exec-1',
      stepIndices: [7],
      modelName: 'Gemini 4 Neon (Medium)',
      inputTokens: 2_000,
      cacheReadTokens: 8_000,
      outputTokens: 1_500,
      ttftMs: 2_000,
      streamingMs: 6_000,
      context: { usedTokens: 120_000, maxTokens: 1_000_000 }
    },
    times,
    0
  )

  assert.equal(turn.id, 'account:exec-1')
  assert.equal(turn.sessionId, 'conversation')
  assert.equal(turn.provider, 'antigravity')
  assert.equal(turn.startedAt, 1_000)
  assert.equal(turn.completedAt, 9_000)
  assert.equal(turn.durationMs, 8_000)
  assert.equal(turn.ttftMs, 2_000)
  assert.equal(turn.streamingMs, 6_000)
  assert.equal(turn.hasUsage, true)
  assert.equal(turn.contextUsedTokens, 120_000)
  assert.equal(turn.contextWindowTokens, 1_000_000)
  assert.equal(turn.inputTokens, 2_000)
  assert.equal(turn.cacheReadTokens, 8_000)
  assert.equal(turn.outputTokens, 1_500)
})

test('falls back to single-step step times when provider timing is absent', () => {
  const times = new Map([
    [3, { createdMs: 1_000, viewableMs: 1_500, finishedMs: 4_000, completedMs: 4_200 }]
  ])
  const turn = turnFromGeneration(
    'account',
    'conversation',
    null,
    { index: 0, stepIndices: [3], modelName: 'Gemini 4 Neon (High)' },
    times,
    0
  )
  assert.equal(turn.ttftMs, 500)
  assert.equal(turn.streamingMs, 2_500)
  assert.equal(turn.durationMs, 3_000)
  assert.equal(turn.startedAt, 1_000)
  assert.equal(turn.completedAt, 4_000)
  assert.equal(turn.contextUsedTokens, null)
})

test('does not invent timing for multi-step generations without provider values', () => {
  const times = new Map([
    [1, { createdMs: 1_000, finishedMs: 5_000 }],
    [2, { createdMs: 6_000, finishedMs: 9_000 }]
  ])
  const turn = turnFromGeneration(
    'account',
    'conversation',
    null,
    { index: 0, stepIndices: [1, 2], modelName: 'Gemini 4 Neon (High)' },
    times,
    0
  )
  assert.equal(turn.ttftMs, null)
  assert.equal(turn.streamingMs, null)
  assert.equal(turn.durationMs, null)
  assert.equal(turn.startedAt, 1_000)
  assert.equal(turn.completedAt, 9_000)
})
