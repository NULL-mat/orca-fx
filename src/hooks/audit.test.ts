import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { AuditEvent } from '../protocol'
import { AuditLog, auditPath, parseAuditLine, rotatedAuditPath } from './audit'

function fixture(
  options: { rotateBytes?: number; maxMemoryEvents?: number } = {}
): {
  root: string
  env: NodeJS.ProcessEnv
  log: AuditLog
  cleanup: () => void
} {
  const root = mkdtempSync(join(tmpdir(), 'orca-audit-'))
  const env = { ORCA_USER_DATA_PATH: root } as NodeJS.ProcessEnv
  const log = new AuditLog({
    env,
    flushMs: 60_000,
    ...options
  })
  return {
    root,
    env,
    log,
    cleanup: () => rmSync(root, { recursive: true, force: true })
  }
}

function event(overrides: Partial<AuditEvent> = {}): AuditEvent {
  return {
    v: 1,
    at: 1000,
    kind: 'tool.before',
    agent: 'claude',
    host: 'local',
    ws: null,
    terminal: 'abc12345',
    tool: 'Bash',
    decision: 'observe',
    rule: 'R1',
    summary: null,
    summaryTruncated: false,
    callIdHash: null,
    durMs: null,
    bytes: null,
    dropped: 0,
    ...overrides
  }
}

test('appends JSONL and lists newest first', () => {
  const { env, log, cleanup } = fixture()
  try {
    log.append(event({ at: 1 }))
    log.append(event({ at: 2, kind: 'tool.after', durMs: 12 }))
    log.flush()

    const lines = readFileSync(auditPath(env), 'utf8').trim().split('\n')
    assert.equal(lines.length, 2)
    assert.equal(JSON.parse(lines[0]).at, 1)

    const page = log.list({ limit: 10 })
    assert.equal(page.available, true)
    assert.equal(page.events.length, 2)
    assert.equal(page.events[0].at, 2)
    assert.equal(page.events[0].durMs, 12)
    assert.equal(page.writeError, null)
  } finally {
    cleanup()
  }
})

test('filters by kind and decision', () => {
  const { log, cleanup } = fixture()
  try {
    log.append(event({ at: 1, kind: 'tool.before', decision: 'allow' }))
    log.append(event({ at: 2, kind: 'tool.before', decision: 'deny' }))
    log.append(event({ at: 3, kind: 'terminal.send', decision: 'deny' }))
    log.flush()

    const denied = log.list({ limit: 10, decision: 'deny' })
    assert.deepEqual(
      denied.events.map((entry) => entry.at),
      [3, 2]
    )
    const tools = log.list({ limit: 10, kind: 'tool.before' })
    assert.deepEqual(
      tools.events.map((entry) => entry.at),
      [2, 1]
    )
  } finally {
    cleanup()
  }
})

test('rotates to audit.1.jsonl past the byte budget', () => {
  const { env, log, cleanup } = fixture({ rotateBytes: 256 })
  try {
    for (let index = 0; index < 6; index += 1) {
      log.append(event({ at: index, summary: 'x'.repeat(200), summaryTruncated: true }))
    }
    log.flush()

    assert.equal(existsSync(auditPath(env)), false)
    assert.equal(existsSync(rotatedAuditPath(env)), true)
    const page = log.list({ limit: 10 })
    assert.equal(page.available, true)
    assert.equal(page.events.length, 6)
    assert.ok(page.rotatedBytes > 0)
    assert.equal(page.bytes, 0)

    // A later write creates a fresh current file; the page reads both.
    log.append(event({ at: 99 }))
    log.flush()
    const both = log.list({ limit: 10 })
    assert.equal(both.events[0].at, 99)
    assert.equal(both.events.length, 7)
  } finally {
    cleanup()
  }
})

test('reads only the requested tail', () => {
  const { log, cleanup } = fixture()
  try {
    for (let index = 1; index <= 50; index += 1) log.append(event({ at: index }))
    log.flush()

    const page = log.list({ limit: 10 })
    assert.equal(page.limit, 10)
    assert.equal(page.events.length, 10)
    assert.deepEqual(
      page.events.map((entry) => entry.at),
      [50, 49, 48, 47, 46, 45, 44, 43, 42, 41]
    )
  } finally {
    cleanup()
  }
})

test('clears both files and forgets queued events', () => {
  const { env, log, cleanup } = fixture({ rotateBytes: 256 })
  try {
    for (let index = 0; index < 4; index += 1) log.append(event({ at: index }))
    log.flush()
    log.append(event({ at: 5 })) // still queued
    const result = log.clear()
    assert.equal(result.cleared, true)
    assert.ok(result.removedFiles >= 1)
    assert.equal(existsSync(auditPath(env)), false)
    assert.equal(existsSync(rotatedAuditPath(env)), false)

    const page = log.list()
    assert.equal(page.available, false)
    assert.equal(page.reason, 'audit-not-found')
    assert.equal(page.events.length, 0)
  } finally {
    cleanup()
  }
})

test('reports a failed deletion and keeps pending audit entries', () => {
  const { env, log, cleanup } = fixture()
  try {
    const path = auditPath(env)
    mkdirSync(path, { recursive: true })
    log.append(event({ at: 5 }))

    assert.throws(() => log.clear())
    assert.equal(log.status().queued, 1)
  } finally {
    cleanup()
  }
})

test('skips malformed and foreign lines', () => {
  const { root, env, log, cleanup } = fixture()
  try {
    const good = JSON.stringify(event({ at: 7 }))
    mkdirSync(join(root, 'orca-fx'), { recursive: true })
    writeFileSync(
      auditPath(env),
      [
        good,
        'not json',
        '{"v":2,"at":1}',
        JSON.stringify({ ...event({ at: 9 }), kind: 'bogus' }),
        JSON.stringify({ ...event({ at: 9 }), decision: 'bogus' })
      ].join('\n'),
      'utf8'
    )
    const page = log.list({ limit: 10 })
    assert.equal(page.events.length, 1)
    assert.equal(page.events[0].at, 7)
  } finally {
    cleanup()
  }
})

test('parseAuditLine normalizes optional fields', () => {
  const parsed = parseAuditLine('{"v":1,"at":1,"kind":"tool.before","decision":"allow"}')
  assert.ok(parsed)
  assert.equal(parsed.host, 'local')
  assert.equal(parsed.summary, null)
  assert.equal(parsed.dropped, 0)
  assert.equal(parseAuditLine(''), null)
  assert.equal(parseAuditLine('{"v":1}'), null)
})

test('reports a write failure once and keeps events in memory', () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-audit-bad-'))
  const env = { ORCA_USER_DATA_PATH: root } as NodeJS.ProcessEnv
  // Make the plugin data path a file so mkdir/append fail.
  writeFileSync(join(root, 'orca-fx'), 'not a directory', 'utf8')
  const errors: string[] = []
  const log = new AuditLog({ env, flushMs: 60_000, onError: (message) => errors.push(message) })
  try {
    for (let index = 0; index < 70; index += 1) log.append(event({ at: index }))
    log.flush()

    assert.equal(errors.length, 1)
    const status = log.status()
    assert.ok(status.writeError)
    assert.ok(status.queued > 0)
    // Every event is still accounted for, not silently lost.
    assert.equal(status.queued + status.dropped, 70)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('dropped counts queue overflow while writes are failing', () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-audit-drop-'))
  const env = { ORCA_USER_DATA_PATH: root } as NodeJS.ProcessEnv
  writeFileSync(join(root, 'orca-fx'), 'not a directory', 'utf8')
  const log = new AuditLog({ env, flushMs: 60_000, maxMemoryEvents: 16 })
  try {
    for (let index = 0; index < 80; index += 1) log.append(event({ at: index }))
    const status = log.status()
    assert.ok(status.dropped > 0)
    assert.ok(status.queued <= 64)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
