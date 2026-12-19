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
const {
  activeSessionIds,
  sessionsFromAgents,
  summarizeSessions,
  sessionIdentityCount,
  resolveCurrentChat,
  scopeRequests,
  restoreScope
} = sandbox.OrcaFxRequestsScope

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

const focused = (sessionId, extra = {}) => ({
  available: true,
  sessionId,
  workspaceId: null,
  at: 10_000,
  source: 'active-tab',
  reason: 'active-tab',
  ...extra
})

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
  assert.equal(sessionIdentityCount(snapshot.requests), 3)
  assert.equal(sessionIdentityCount([{ id: 'old' }]), 0)
})

test('the focused tab wins over every activity heuristic', () => {
  const chat = resolveCurrentChat(snapshot, { focus: focused('session-b') })
  assert.equal(chat.sessionId, 'session-b')
  assert.equal(chat.source, 'focus')
  assert.equal(chat.workspaceName, 'agy-powertools')
  assert.equal(chat.requestCount, 1)
  assert.equal(chat.running, false)
})

test('a done or idle focused session is still the current chat', () => {
  const agents = [
    { sessionId: 'session-b', agent: 'codex', state: 'done', title: 'Docs' },
    { sessionId: 'session-a', agent: 'claude', state: 'working', title: 'Code' }
  ]
  const chat = resolveCurrentChat(snapshot, {
    focus: focused('session-b'),
    agents
  })
  assert.equal(chat.sessionId, 'session-b')
  assert.equal(chat.state, 'done')
  assert.equal(chat.title, 'Docs')
  assert.equal(chat.agent, 'codex')
})

test('a focused session with no matching rows is still the current chat', () => {
  // Server-side scoping may legitimately return zero rows for the filters in
  // effect; the panel then shows an empty current chat, not another session.
  const chat = resolveCurrentChat(snapshot, { focus: focused('session-filtered-out') })
  assert.equal(chat.sessionId, 'session-filtered-out')
  assert.equal(chat.source, 'focus')
  assert.equal(chat.requestCount, 0)
  assert.equal(chat.workspaceName, null)
  assert.equal(scopeRequests(snapshot.requests, 'current', chat).length, 0)
})

test('without an explicit focused tab the resolver never guesses', () => {
  assert.equal(resolveCurrentChat(snapshot), null)
  assert.equal(resolveCurrentChat(snapshot, { activeSessionIds: ['session-b'] }), null)
  assert.equal(resolveCurrentChat(snapshot, { focus: { available: false, sessionId: 'session-b' } }), null)
  assert.equal(resolveCurrentChat(snapshot, { focus: focused('') }), null)
  assert.equal(resolveCurrentChat(undefined, { focus: focused('session-a') })?.sessionId, 'session-a')
})

test('sessionsFromAgents keeps idle and done sessions and removes duplicates', () => {
  const rows = sessionsFromAgents([
    { sessionId: 'working', agent: 'claude', state: 'working', stateStartedAt: 9 },
    { sessionId: 'done', agent: 'codex', state: 'done', stateStartedAt: 2 },
    { sessionId: 'working', agent: 'claude', state: 'working', stateStartedAt: 1 },
    { sessionId: null, state: 'working' }
  ])
  assert.deepEqual(
    Array.from(rows, (row) => row.sessionId),
    ['working', 'done']
  )
  assert.equal(rows[0].state, 'working')
})

test('scopeRequests filters by session id and leaves all requests for the all scope', () => {
  const chat = resolveCurrentChat(snapshot, { focus: focused('session-a') })
  assert.deepEqual(
    Array.from(scopeRequests(snapshot.requests, 'current', chat), (request) => request.id),
    ['r1', 'r3']
  )
  assert.equal(scopeRequests(snapshot.requests, 'all', chat).length, 3)
  assert.equal(scopeRequests(snapshot.requests, 'current', null).length, 3)
  assert.equal(scopeRequests(undefined, 'current', chat).length, 0)
})

test('activeSessionIds still orders active agents newest-first for activity views', () => {
  const ids = activeSessionIds([
    { sessionId: 'older', state: 'working', stateStartedAt: 1 },
    { sessionId: 'idle', state: 'done', stateStartedAt: 9 },
    { sessionId: 'newer', state: 'blocked', stateStartedAt: 5 },
    { sessionId: 'older', state: 'waiting', stateStartedAt: 2 }
  ])
  assert.deepEqual(Array.from(ids), ['newer', 'older'])
  assert.equal(activeSessionIds(undefined).length, 0)
})

test('clearing a Guard-session drill-down restores an explicit All or the current chat', () => {
  assert.deepEqual({ ...restoreScope({ scope: 'all', explicit: true }, true) }, {
    scope: 'all',
    explicit: true
  })
  assert.deepEqual({ ...restoreScope({ scope: 'current', explicit: true }, true) }, {
    scope: 'current',
    explicit: true
  })
  assert.deepEqual({ ...restoreScope({ scope: 'current', explicit: true }, false) }, {
    scope: 'all',
    explicit: true
  })
  assert.deepEqual({ ...restoreScope(null, true) }, {
    scope: 'current',
    explicit: false
  })
  assert.deepEqual({ ...restoreScope(null, false) }, {
    scope: 'all',
    explicit: true
  })
})
