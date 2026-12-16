// Focused behaviour tests for the Requests-view "current chat" scope.
// The resolver is a classic script (the panel loads it with <script src>), so
// it is executed in a vm context and read off `globalThis`.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Script } from 'node:vm'

const source = readFileSync(
  new URL('../../panels/dashboard/requests-scope.js', import.meta.url),
  'utf8'
)
const sandbox = {}
new Script(source, { filename: 'panels/dashboard/requests-scope.js' }).runInNewContext(sandbox)
const { activeSessionIds, summarizeSessions, resolveCurrentChat, scopeRequests } =
  sandbox.OrcaFxRequestsScope

const snapshot = {
  requests: [
    {
      id: 'r1',
      sessionId: 'session-a',
      workspaceId: 'ws-orca',
      workspaceName: 'orca-plugin',
      model: 'claude-sonnet',
      startedAt: 1_000,
      completedAt: 2_000,
      state: 'running'
    },
    {
      id: 'r2',
      sessionId: 'session-b',
      workspaceId: 'ws-tools',
      workspaceName: 'agy-powertools',
      model: 'gpt-5',
      startedAt: 5_000,
      completedAt: 9_000,
      state: 'completed'
    },
    {
      id: 'r3',
      sessionId: 'session-a',
      workspaceId: 'ws-orca',
      workspaceName: 'orca-plugin',
      model: 'claude-sonnet',
      startedAt: 3_000,
      completedAt: 4_000,
      state: 'running'
    }
  ]
}

test('summarizes one record per session and ignores rows without a session id', () => {
  const sessions = summarizeSessions([
    ...snapshot.requests,
    { id: 'no-session', sessionId: '', startedAt: 1 },
    { id: 'missing-session' }
  ])
  assert.deepEqual(Array.from(sessions, (session) => session.sessionId), [
    'session-a',
    'session-b'
  ])
  const a = sessions.find((session) => session.sessionId === 'session-a')
  assert.equal(a.requestCount, 2)
  assert.equal(a.running, true)
  assert.equal(a.workspaceName, 'orca-plugin')
  assert.equal(a.model, 'claude-sonnet')
  assert.equal(a.lastActivityAt, 4_000)
})

test('defaults to the newest running session when Orca reports no active agent', () => {
  const chat = resolveCurrentChat(snapshot)
  assert.equal(chat.sessionId, 'session-a')
  assert.equal(chat.source, 'running')
  assert.equal(chat.workspaceName, 'orca-plugin')
  assert.equal(chat.model, 'claude-sonnet')
  assert.equal(chat.lastActivityAt, 4_000)
  assert.equal(chat.requestCount, 2)
})

test('an active agent session wins even when another session is newer', () => {
  const chat = resolveCurrentChat(snapshot, { activeSessionIds: ['session-b'] })
  assert.equal(chat.sessionId, 'session-b')
  assert.equal(chat.source, 'agent')
  assert.equal(chat.workspaceName, 'agy-powertools')
})

test('an active session with no matching rows is still the current chat', () => {
  // The active chat may be excluded by the range/provider/search filters; the
  // panel must still scope to it and show its empty state.
  const chat = resolveCurrentChat(snapshot, { activeSessionIds: ['session-filtered-out'] })
  assert.equal(chat.sessionId, 'session-filtered-out')
  assert.equal(chat.source, 'agent')
  assert.equal(chat.requestCount, 0)
  assert.equal(chat.workspaceName, null)
  assert.equal(scopeRequests(snapshot.requests, 'current', chat).length, 0)
})

test('falls back to the newest session when nothing is running', () => {
  const completed = {
    requests: snapshot.requests.map((request) => ({ ...request, state: 'completed' }))
  }
  const chat = resolveCurrentChat(completed)
  assert.equal(chat.sessionId, 'session-b')
  assert.equal(chat.source, 'recent')
  assert.equal(chat.lastActivityAt, 9_000)
})

test('returns null when neither the host nor the snapshot names a session', () => {
  assert.equal(resolveCurrentChat({ requests: [] }), null)
  assert.equal(resolveCurrentChat({ requests: [] }, { activeSessionIds: [] }), null)
  assert.equal(resolveCurrentChat(undefined), null)
})

test('scopeRequests filters by session id and leaves all requests for the all scope', () => {
  const chat = resolveCurrentChat(snapshot)
  assert.deepEqual(
    Array.from(scopeRequests(snapshot.requests, 'current', chat), (request) => request.id),
    ['r1', 'r3']
  )
  assert.equal(scopeRequests(snapshot.requests, 'all', chat).length, 3)
  assert.equal(scopeRequests(snapshot.requests, 'current', null).length, 3)
  assert.equal(scopeRequests(undefined, 'current', chat).length, 0)
})

test('activeSessionIds orders active agents newest-first and skips idle ones', () => {
  const ids = activeSessionIds([
    { sessionId: 'older', state: 'working', stateStartedAt: 1 },
    { sessionId: 'idle', state: 'done', stateStartedAt: 9 },
    { sessionId: 'newer', state: 'blocked', stateStartedAt: 5 },
    { sessionId: 'older', state: 'waiting', stateStartedAt: 2 }
  ])
  assert.deepEqual(Array.from(ids), ['newer', 'older'])
  assert.equal(activeSessionIds(undefined).length, 0)
})
