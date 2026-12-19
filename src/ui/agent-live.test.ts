import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Script } from 'node:vm'
import {
  AgentLivePublisher,
  EventActivityMeter,
  newestActiveAgent,
  normalizeStatusHistory,
  stateForAgent,
  writeUiLive
} from './agent-live'
import { uiLivePath } from './config'

type TestEnv = { ORCA_USER_DATA_PATH: string }

function withRoot(): { root: string; env: TestEnv } {
  const root = mkdtempSync(join(tmpdir(), 'orca-agent-live-'))
  return { root, env: { ORCA_USER_DATA_PATH: root } }
}

function publisherFor(payload: unknown, env: TestEnv, now = () => 1234): AgentLivePublisher {
  const orca = {
    host: {
      call: async (method: string) => {
        assert.equal(method, 'agents.list')
        return payload
      }
    },
    log: () => {}
  }
  return new AgentLivePublisher({
    orca: orca as never,
    env: env as NodeJS.ProcessEnv,
    now,
    delayMs: 0,
    log: () => {}
  })
}

function readLive(env: TestEnv): Record<string, unknown> {
  return JSON.parse(readFileSync(uiLivePath(env as NodeJS.ProcessEnv), 'utf8'))
}

test('picks the newest active agents.list session, like the Requests scope', () => {
  const payload = {
    agents: [
      {
        sessionId: 'old',
        agent: 'codex',
        state: 'waiting',
        stateStartedAt: 10
      },
      {
        sessionId: 'done',
        agent: 'cursor',
        state: 'done',
        stateStartedAt: 99
      },
      {
        sessionId: 'new',
        agent: 'claude',
        state: 'working',
        stateStartedAt: 20
      },
      { agent: 'claude', state: 'working', stateStartedAt: 30 }
    ]
  }
  assert.deepEqual(newestActiveAgent(payload), {
    agent: 'claude',
    sessionId: 'new',
    state: 'working'
  })

  // The panel resolver is the same heuristic; its first id must agree.
  const source = readFileSync(
    new URL('../../panels/dashboard/requests-scope.js', import.meta.url),
    'utf8'
  )
  const sandbox = {}
  new Script(source, { filename: 'requests-scope.js' }).runInNewContext(sandbox)
  assert.equal(
    sandbox.OrcaFxRequestsScope.activeSessionIds(payload.agents)[0],
    'new'
  )
})

test('returns null when no session is active', () => {
  assert.equal(
    newestActiveAgent({
      agents: [{ sessionId: 'a', agent: 'claude', state: 'done', stateStartedAt: 5 }]
    }),
    null
  )
  assert.equal(newestActiveAgent({ agents: [] }), null)
  assert.equal(newestActiveAgent(null), null)
})

test('keeps a session with no agent label honest', () => {
  assert.deepEqual(
    newestActiveAgent({
      agents: [{ sessionId: 's', state: 'blocked', stateStartedAt: 1 }]
    }),
    { agent: null, sessionId: 's', state: 'blocked' }
  )
})

test('stateForAgent uses the shared palette for both themes', () => {
  const palette = (globalThis as { OrcaFxAgentPalette?: Record<string, never> })
    .OrcaFxAgentPalette as unknown as {
    colorFor(agent: string, theme: string): string
    softFor(agent: string, theme: string): string
    idFor(agent: string): string
  }
  const state = stateForAgent('Claude Code', 9876)
  assert.equal(state.activeAgent, 'Claude Code')
  assert.equal(state.activeAgentId, 'claude')
  assert.equal(state.activeAccent, palette.colorFor('claude', 'dark'))
  assert.equal(state.activeAccentLight, palette.colorFor('claude', 'light'))
  assert.equal(state.activeAccentSoft, palette.softFor('claude', 'dark'))
  assert.equal(state.activeAccentLightSoft, palette.softFor('claude', 'light'))
  assert.equal(state.reason, 'active-agent')
  assert.equal(state.updatedAt, 9876)
})

test('publisher writes the live file for the active agent', async () => {
  const { root, env } = withRoot()
  try {
    const publisher = publisherFor(
      {
        agents: [
          {
            sessionId: 's1',
            agent: 'qoder',
            state: 'working',
            stateStartedAt: 5
          }
        ]
      },
      env
    )
    const state = await publisher.publishNow()
    assert.equal(state?.activeAgent, 'qoder')
    const file = readLive(env)
    assert.equal(file.activeAgent, 'qoder')
    assert.equal(file.activeAgentId, 'qoder')
    assert.equal(file.reason, 'active-agent')
    assert.equal(file.updatedAt, 1234)
    assert.match(String(file.activeAccent), /^#[0-9a-f]{6}$/i)
    assert.match(String(file.activeAccentLight), /^#[0-9a-f]{6}$/i)
    assert.ok(!readdirSync(root).some((name) => name.includes('.tmp')))
    publisher.dispose()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('publisher clears the tint when no agent is active', async () => {
  const { root, env } = withRoot()
  try {
    const publisher = publisherFor({ agents: [] }, env)
    const state = await publisher.publishNow()
    const file = readLive(env)
    assert.equal(state?.reason, 'no-active-agent')
    assert.equal(file.activeAgent, null)
    assert.equal(file.activeAccent, null)
    assert.equal(file.reason, 'no-active-agent')
    publisher.dispose()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('publisher never invents a label for an unnamed active session', async () => {
  const { root, env } = withRoot()
  try {
    const publisher = publisherFor(
      { agents: [{ sessionId: 's1', state: 'working', stateStartedAt: 1 }] },
      env
    )
    await publisher.publishNow()
    const file = readLive(env)
    assert.equal(file.activeAgent, null)
    assert.equal(file.activeAccent, null)
    assert.equal(file.reason, 'agent-unknown')
    publisher.dispose()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('publisher reports an unavailable agents.list without a tint', async () => {
  const { root, env } = withRoot()
  try {
    const orca = {
      host: {
        call: async () => {
          throw new Error('unknown_method')
        }
      },
      log: () => {}
    }
    const publisher = new AgentLivePublisher({
      orca: orca as never,
      env: env as NodeJS.ProcessEnv,
      now: () => 5,
      delayMs: 0,
      log: () => {}
    })
    await publisher.publishNow()
    const file = readLive(env)
    assert.equal(file.activeAgent, null)
    assert.equal(file.reason, 'agents-unavailable')
    publisher.dispose()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('dispose cancels a scheduled status update', async () => {
  const { root, env } = withRoot()
  try {
    const publisher = new AgentLivePublisher({
      orca: {
        host: { call: async () => ({ agents: [] }) },
        log: () => {}
      } as never,
      env: env as NodeJS.ProcessEnv,
      delayMs: 20,
      log: () => {}
    })
    publisher.schedule()
    publisher.dispose()
    await new Promise((resolve) => setTimeout(resolve, 60))
    assert.equal(existsSync(uiLivePath(env as NodeJS.ProcessEnv)), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('writeUiLive writes parseable JSON atomically', () => {
  const { root, env } = withRoot()
  try {
    writeUiLive(stateForAgent('gemini', 42), env as NodeJS.ProcessEnv)
    const file = readLive(env)
    assert.equal(file.activeAgent, 'gemini')
    assert.equal(file.reason, 'active-agent')
    assert.equal(file.updatedAt, 42)
    assert.ok(!readdirSync(join(root, 'orca-fx')).some((name) => name.endsWith('.tmp')))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('publisher trims the status history to the newest 500 entries', async () => {
  const { root, env } = withRoot()
  try {
    const payload = {
      agents: [{ sessionId: 'a', agent: 'claude', state: 'working', stateStartedAt: 100 }]
    }
    const publisher = publisherFor(payload, env, () => 5000)
    for (let index = 0; index < 505; index += 1) {
      await publisher.publishNow({
        state: index % 2 === 0 ? 'working' : 'permission',
        at: 1000 + index
      })
    }
    const file = readLive(env)
    assert.equal((file.history as unknown[]).length, 500)
    assert.deepEqual((file.history as Array<Record<string, unknown>>).at(-1), {
      state: 'working',
      at: 1504
    })
    assert.equal(file.status, 'working')
    publisher.dispose()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('publisher records real status events, sessions and a 500-entry history', async () => {
  const { root, env } = withRoot()
  try {
    const payload = {
      agents: [
        { sessionId: 'a', agent: 'claude', state: 'working', stateStartedAt: 100 },
        { sessionId: 'b', agent: 'codex', state: 'waiting', stateStartedAt: 90 }
      ]
    }
    const publisher = publisherFor(payload, env, () => 5000)
    await publisher.publishNow({ state: 'working', at: 1000 })
    await publisher.publishNow({ state: 'permission', at: 1100 })
    const file = readLive(env)
    assert.equal(file.status, 'approval')
    assert.equal(file.statusRaw, 'permission')
    assert.equal(file.statusAt, 1100)
    assert.deepEqual(
      (file.sessions as Array<Record<string, unknown>>).map((row) => [row.sessionId, row.state]),
      [
        ['a', 'working'],
        ['b', 'waiting']
      ]
    )
    assert.deepEqual(file.history, [
      { state: 'working', at: 1000 },
      { state: 'approval', at: 1100 }
    ])
    // The meter has no events yet, so the request waveform is a real zero
    // baseline rather than a fabricated curve.
    assert.ok(Array.isArray(file.activity))
    assert.equal((file.activity as number[]).every((value) => value === 0), true)
    publisher.dispose()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('repeated same-state status reports collapse into one transition', async () => {
  const { root, env } = withRoot()
  try {
    assert.deepEqual(
      normalizeStatusHistory([
        { state: 'working', at: 1000 },
        { state: 'working', at: 1200 },
        { state: 'completed', at: 1500 },
        { state: 'completed', at: 1600 },
        { state: 'working', at: 1900 }
      ]),
      [
        { state: 'working', at: 1000 },
        { state: 'completed', at: 1500 },
        { state: 'working', at: 1900 }
      ]
    )
    const payload = {
      agents: [{ sessionId: 'a', agent: 'claude', state: 'working', stateStartedAt: 100 }]
    }
    const publisher = publisherFor(payload, env, () => 5000)
    await publisher.publishNow({ state: 'working', at: 1000 })
    await publisher.publishNow({ state: 'working', at: 1200 })
    await publisher.publishNow({ state: 'done', at: 1500 })
    await publisher.publishNow({ state: 'working', at: 1900 })
    const file = readLive(env)
    assert.deepEqual(file.history, [
      { state: 'working', at: 1000 },
      { state: 'completed', at: 1500 },
      { state: 'working', at: 1900 }
    ])
    publisher.dispose()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('measured hook frequency becomes one 0–1 sample per second', () => {
  const meter = new EventActivityMeter({
    now: () => 0,
    bucketMs: 1000,
    span: 5,
    perBucketMax: 2
  })
  meter.note(0)
  meter.note(0)
  meter.note(0)
  meter.note(2000)
  assert.deepEqual(meter.samples(4000), [1, 0, 0.5, 0, 0])
  meter.clear()
  assert.deepEqual(meter.samples(4000), [0, 0, 0, 0, 0])
})

test('noteActivity flushes measured samples without re-reading agents.list', async () => {
  const { root, env } = withRoot()
  try {
    let calls = 0
    const publisher = new AgentLivePublisher({
      orca: {
        host: {
          call: async () => {
            calls += 1
            return { agents: [] }
          }
        },
        log: () => {}
      } as never,
      env: env as NodeJS.ProcessEnv,
      now: () => 1234,
      delayMs: 0,
      log: () => {}
    })
    await publisher.publishNow()
    const before = calls
    publisher.noteActivity(1234)
    publisher.noteActivity(1234)
    await new Promise((resolve) => setTimeout(resolve, 1000))
    assert.equal(calls, before, 'activity does not poll agents.list')
    const file = readLive(env)
    assert.ok(Array.isArray(file.activity))
    assert.ok((file.activity as number[]).some((value) => value > 0))
    publisher.dispose()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
