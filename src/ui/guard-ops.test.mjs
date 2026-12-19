// Tests for the Guard monitoring data layer. The module is a classic browser
// script, so it is loaded into a `node:vm` context exactly as the panel loads
// it; nothing here touches the DOM or the Orca host.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createContext, Script } from 'node:vm'

const source = readFileSync(
  new URL('../../panels/dashboard/guard-ops.js', import.meta.url),
  'utf8'
)

function loadGuardOps() {
  const sandbox = {}
  createContext(sandbox)
  new Script(source, { filename: 'panels/dashboard/guard-ops.js' }).runInContext(sandbox)
  return sandbox.OrcaFxGuardOps
}

const guardOps = loadGuardOps()

/** Copy vm-realm values into this realm so strict deep equality compares values. */
function plain(value) {
  return JSON.parse(JSON.stringify(value))
}

/** Same value the worker writes: `sha256(utf8(terminalId)).slice(0, 8)`. */
function terminalHash(value) {
  return createHash('sha256').update(value, 'utf8').digest('hex').slice(0, 8)
}

function agent(overrides = {}) {
  return {
    terminalId: null,
    title: null,
    agent: 'claude',
    state: 'working',
    stateStartedAt: 0,
    sessionId: null,
    task: null,
    ...overrides
  }
}

function phaseEvent(overrides = {}) {
  return {
    at: 0,
    terminal: '',
    workspaceId: 'ws-1',
    agent: 'claude',
    phase: 'working',
    ...overrides
  }
}

function terminal(overrides = {}) {
  return {
    terminal: '',
    workspaceId: 'ws-1',
    agent: 'claude',
    current: 'working',
    since: 0,
    events: [],
    ...overrides
  }
}

function auditEvent(overrides = {}) {
  return {
    v: 1,
    at: 0,
    kind: 'tool.before',
    agent: 'claude',
    host: 'local',
    ws: 'ws-1',
    terminal: null,
    tool: 'Read',
    decision: 'allow',
    rule: null,
    summary: null,
    summaryTruncated: false,
    callIdHash: null,
    durMs: null,
    bytes: null,
    dropped: 0,
    ...overrides
  }
}

const H = {
  a: terminalHash('term-a'),
  b: terminalHash('term-b'),
  c: terminalHash('term-c')
}

/**
 * Four sessions: A links exactly (an event carries its sessionId), B by
 * terminal hash, C has no events, D by agent + workspace (its terminal is not
 * listed). A's phase stream repeats `working` and duplicates audit tool/prompt
 * events; audit `tool.after` pairs with `tool.before`.
 */
function fixture() {
  const agents = [
    agent({
      terminalId: 'term-a',
      title: 'Claude A',
      agent: 'claude',
      state: 'working',
      stateStartedAt: 1000,
      sessionId: 'sess-a',
      task: { title: 'Fix guard' }
    }),
    agent({
      terminalId: 'term-b',
      title: 'Codex B',
      agent: 'codex',
      state: 'done',
      stateStartedAt: 2000
    }),
    agent({
      terminalId: 'term-c',
      title: 'Claude C',
      agent: 'claude',
      state: 'blocked',
      stateStartedAt: 3000,
      sessionId: 'sess-c'
    }),
    agent({
      terminalId: null,
      title: 'No terminal D',
      agent: 'claude',
      state: 'waiting',
      stateStartedAt: 4000,
      workspaceId: 'ws-d'
    })
  ]

  const phases = {
    generatedAt: 9999,
    terminals: [
      terminal({
        terminal: H.a,
        workspaceId: 'ws-1',
        agent: 'claude',
        current: 'working',
        since: 1000,
        events: [
          phaseEvent({ at: 1000, terminal: H.a, phase: 'prompt' }),
          phaseEvent({ at: 1100, terminal: H.a, phase: 'working' }),
          phaseEvent({ at: 1200, terminal: H.a, phase: 'working' }),
          phaseEvent({ at: 1300, terminal: H.a, phase: 'tool', detail: 'Read', durationMs: 25 }),
          phaseEvent({ at: 1450, terminal: H.a, phase: 'working' })
        ]
      }),
      terminal({
        terminal: H.b,
        workspaceId: 'ws-2',
        agent: 'codex',
        current: 'done',
        since: 2000,
        events: [phaseEvent({ at: 2000, terminal: H.b, workspaceId: 'ws-2', agent: 'codex', phase: 'done' })]
      })
    ]
  }

  const audit = {
    available: true,
    limit: 1000,
    dropped: 0,
    events: [
      // Defensive: a real sessionId on an event links exactly before any
      // terminal fallback. Real audit/phase payloads omit it.
      auditEvent({
        at: 900,
        kind: 'prompt.before',
        terminal: null,
        sessionId: 'sess-a',
        tool: 'driving',
        decision: 'observe',
        rule: 'R4',
        summary: '12 chars · sha256:abc12345',
        bytes: 12
      }),
      auditEvent({
        at: 1300,
        kind: 'tool.before',
        terminal: H.a,
        tool: 'Read',
        decision: 'observe',
        rule: 'R2',
        summary: '.env',
        callIdHash: 'call-1'
      }),
      auditEvent({
        at: 1325,
        kind: 'tool.after',
        terminal: H.a,
        tool: 'Read',
        decision: 'allow',
        summary: null,
        callIdHash: 'call-1',
        durMs: 25
      }),
      auditEvent({
        at: 1400,
        kind: 'deny',
        terminal: H.a,
        tool: 'Bash',
        decision: 'deny',
        rule: 'R1',
        summary: 'rm -rf /',
        callIdHash: 'call-2'
      }),
      auditEvent({
        at: 1500,
        kind: 'tool.before',
        terminal: null,
        agent: 'claude',
        ws: 'ws-d',
        tool: 'Task',
        decision: 'allow',
        summary: 'not a path / with spaces'
      })
    ]
  }

  const guard = {
    settings: { guardMode: 'enforce' },
    audit: { dropped: 2 },
    phases: { terminals: 2, events: 6 },
    hooks: [],
    coverage: {}
  }

  return { agents, phases, audit, guard, now: 5000 }
}

function sessionById(model, id) {
  return model.sessions.find((session) => session.id === id)
}

// ---------------------------------------------------------------------------
// Sessions and mapping modes.
// ---------------------------------------------------------------------------

test('sessions come from agents.list with every documented field', () => {
  const model = guardOps.buildModel(fixture())
  assert.equal(model.sessions.length, 4)

  const a = sessionById(model, 'sess-a')
  assert.ok(a, 'session A keeps its real sessionId as id')
  assert.equal(a.agent, 'claude')
  assert.equal(a.title, 'Claude A')
  assert.equal(a.task, 'Fix guard')
  assert.equal(a.state, 'working')
  assert.equal(a.stateStartedAt, 1000)
  assert.equal(a.workspaceId, 'ws-1')
  assert.equal(a.workspaceName, null)
  assert.equal(a.terminal, H.a)
  assert.equal(a.currentPhase, 'working')
  assert.equal(a.mapping, 'exact')
  assert.equal(a.eventCount, 7)
  assert.equal(a.toolCount, 1)
  assert.equal(a.deniedCount, 1)
  assert.equal(a.riskCount, 2)
  assert.equal(a.lastEventAt, 1450)
  assert.equal(a.recentAction, 'working')
  assert.equal(a.meta.realSessionId, 'sess-a')
  assert.equal(a.meta.terminalId, 'term-a')
  assert.equal(a.meta.idSource, 'sessionId')

  const b = sessionById(model, 'terminal:' + H.b)
  assert.ok(b, 'a session without sessionId is keyed by its terminal hash')
  assert.equal(b.mapping, 'terminal')
  assert.equal(b.currentPhase, 'done')
  assert.equal(b.meta.idSource, 'terminalHash')

  const c = sessionById(model, 'sess-c')
  assert.equal(c.mapping, 'unmapped', 'a session with no linked events is unmapped')
  assert.equal(c.eventCount, 0)
  assert.equal(c.currentPhase, null)

  const d = model.sessions.find((session) => session.title === 'No terminal D')
  assert.equal(d.mapping, 'agent-workspace')
  assert.equal(d.id, 'agent:3')
  assert.equal(d.meta.idSource, 'index')
})

test('terminal mapping hashes terminalId exactly like the worker', () => {
  const unicodeTerminal = '终端-α'
  const model = guardOps.buildModel({
    agents: [agent({ terminalId: unicodeTerminal, sessionId: 'unicode-1' })],
    phases: { terminals: [] },
    audit: {
      events: [auditEvent({ at: 1, terminal: terminalHash(unicodeTerminal), tool: 'Read' })]
    }
  })
  assert.equal(model.sessions[0].mapping, 'terminal')
  assert.equal(model.sessions[0].eventCount, 1)
})

test('an event without a terminal or workspace id stays unmapped', () => {
  const model = guardOps.buildModel({
    agents: [agent({ terminalId: 'term-a', sessionId: 'sess-a' })],
    phases: { terminals: [] },
    audit: {
      events: [
        auditEvent({ at: 10, terminal: null, agent: null, ws: null, tool: 'Read' })
      ]
    }
  })
  assert.equal(model.sessions[0].mapping, 'unmapped')
  assert.equal(model.sessions[0].eventCount, 0)
  assert.equal(model.timeline.length, 1)
  assert.equal(model.timeline[0].sessionId, null)
  assert.ok(
    model.coverage.notes.some((note) => note.includes('could not be linked to a session')),
    'coverage states the unmapped event'
  )
})

test('an ambiguous agent + workspace pair is not guessed', () => {
  const model = guardOps.buildModel({
    agents: [
      agent({ terminalId: null, sessionId: null, agent: 'claude', workspaceId: 'ws-1' }),
      agent({ terminalId: null, sessionId: null, agent: 'claude', workspaceId: 'ws-1' })
    ],
    phases: { terminals: [] },
    audit: {
      events: [auditEvent({ at: 10, terminal: null, agent: 'claude', ws: 'ws-1' })]
    }
  })
  assert.equal(model.timeline[0].sessionId, null)
  assert.equal(model.timeline[0].meta.mapping, 'unmapped')
})

// ---------------------------------------------------------------------------
// Stats and coverage.
// ---------------------------------------------------------------------------

test('stats come from the real payloads, including dropped audit events', () => {
  const model = guardOps.buildModel(fixture())
  assert.deepEqual(plain(model.stats), {
    sessions: 4,
    working: 1,
    done: 1,
    waiting: 2,
    toolCalls: 2,
    auditEvents: 5,
    riskEvents: 2,
    deniedEvents: 1,
    dropped: 2
  })
  assert.ok(
    model.coverage.notes.some((note) => note.includes('waiting counts both waiting and blocked')),
    'blocked is folded into waiting with a note'
  )
  assert.ok(
    model.coverage.notes.some((note) => note.includes('were dropped before reaching disk')),
    'dropped count is stated'
  )
})

test('dropped falls back to audit.list and then zero', () => {
  const fromPage = guardOps.buildModel({ audit: { events: [], dropped: 7 } })
  assert.equal(fromPage.stats.dropped, 7)
  assert.equal(guardOps.buildModel().stats.dropped, 0)
})

test('coverage reports the data limitations instead of simulating them', () => {
  const model = guardOps.buildModel(fixture())
  assert.equal(model.coverage.exactSessionLink, true)
  assert.equal(model.coverage.filePaths, false, 'only redacted basenames are stored')
  assert.equal(model.coverage.subAgents, false)
  assert.equal(model.coverage.replayHistory, false)
  assert.ok(
    model.coverage.notes.some((note) => note.includes('At least one loaded event carries a real sessionId'))
  )
  assert.ok(
    model.coverage.notes.some((note) => note.includes('workspaceName is not exposed'))
  )
  assert.ok(
    model.coverage.notes.some((note) => note.includes('replayHistory is false'))
  )

  const noExact = guardOps.buildModel({
    agents: [agent({ terminalId: 'term-a', sessionId: 'sess-a' })],
    phases: { terminals: [] },
    audit: { events: [] }
  })
  assert.equal(noExact.coverage.exactSessionLink, false)
  assert.ok(
    noExact.coverage.notes.some((note) => note.includes('carry no real session id'))
  )
  assert.ok(
    guardOps.topologyFor(noExact, 'sess-a').unsupported.includes('session-id-not-in-events')
  )
})

test('explicit file paths and subagent identities raise coverage', () => {
  const model = guardOps.buildModel({
    agents: [agent({ terminalId: 'term-a', sessionId: 'sess-a' })],
    phases: { terminals: [] },
    audit: {
      events: [
        auditEvent({
          at: 10,
          terminal: terminalHash('term-a'),
          tool: 'Read',
          path: '/home/u/.env'
        }),
        auditEvent({
          at: 20,
          terminal: terminalHash('term-a'),
          tool: 'Task',
          subagent: 'reviewer'
        })
      ]
    }
  })
  assert.equal(model.coverage.filePaths, true)
  assert.equal(model.coverage.subAgents, true)
  const topology = guardOps.topologyFor(model, 'sess-a')
  const file = topology.nodes.find((node) => node.type === 'file-read')
  assert.equal(file.meta.fullPath, '/home/u/.env')
  assert.ok(topology.nodes.some((node) => node.type === 'subagent'))
})

// ---------------------------------------------------------------------------
// Phase collapse and audit/phase dedupe.
// ---------------------------------------------------------------------------

test('consecutive working phases collapse with start, end, duration and count', () => {
  const model = guardOps.buildModel(fixture())
  const working = model.timeline.filter(
    (event) => event.sessionId === 'sess-a' && event.phase === 'working'
  )
  assert.equal(working.length, 2)
  assert.equal(working[0].count, 2)
  assert.equal(working[0].at, 1100)
  assert.equal(working[0].endedAt, 1200)
  assert.equal(working[0].durationMs, 100)
  assert.deepEqual(plain(working[0].meta.ids), ['phase:' + H.a + ':0:1', 'phase:' + H.a + ':0:2'])
  assert.equal(working[1].count, 1, 'a later working run is a separate step')
  assert.equal(working[1].at, 1450)
})

test('working phases separated by another step are not merged', () => {
  const model = guardOps.buildModel({
    agents: [agent({ terminalId: 'term-a', sessionId: 'sess-a' })],
    phases: {
      terminals: [
        terminal({
          terminal: terminalHash('term-a'),
          events: [
            phaseEvent({ at: 10, terminal: terminalHash('term-a'), phase: 'working' }),
            phaseEvent({ at: 20, terminal: terminalHash('term-a'), phase: 'tool', detail: 'Read' }),
            phaseEvent({ at: 30, terminal: terminalHash('term-a'), phase: 'working' })
          ]
        })
      ]
    },
    audit: { events: [] }
  })
  const working = model.timeline.filter((event) => event.phase === 'working')
  assert.deepEqual(plain(working.map((event) => event.count)), [1, 1])
  assert.equal(model.stats.toolCalls, 1)
})

test('audit tool.before absorbs the phase tool event and its tool.after duration', () => {
  const model = guardOps.buildModel(fixture())
  const read = model.rawTimeline.find((event) => event.id === 'audit:1')
  assert.ok(read, 'the audit tool.before survives')
  assert.equal(read.durationMs, 25, 'duration came from the paired tool.after')
  assert.equal(read.meta.outputObserved, true)
  assert.equal(read.meta.phaseDeduped, true)
  assert.equal(
    model.rawTimeline.some((event) => event.id === 'audit:2'),
    false,
    'tool.after is paired, not a second event'
  )
  assert.equal(
    model.rawTimeline.some(
      (event) => event.meta.source === 'phase' && event.phase === 'tool'
    ),
    false,
    'the duplicate phase tool event is dropped'
  )
})

test('phase prompt dedupes against audit prompt.before', () => {
  const h = terminalHash('term-a')
  const model = guardOps.buildModel({
    agents: [agent({ terminalId: 'term-a', sessionId: 'sess-a' })],
    phases: {
      terminals: [
        terminal({
          terminal: h,
          events: [phaseEvent({ at: 100, terminal: h, phase: 'prompt' })]
        })
      ]
    },
    audit: {
      events: [
        auditEvent({
          at: 100,
          terminal: h,
          kind: 'prompt.before',
          decision: 'observe',
          rule: 'R4',
          summary: '10 chars · sha256:abc'
        })
      ]
    }
  })
  assert.equal(model.rawTimeline.length, 1)
  assert.equal(model.rawTimeline[0].meta.source, 'audit')
  assert.equal(model.stats.riskEvents, 0, 'R4 is an audit category, not a risk rule')
})

test('a phase tool event and a different audit tool are both kept', () => {
  const h = terminalHash('term-a')
  const model = guardOps.buildModel({
    agents: [agent({ terminalId: 'term-a', sessionId: 'sess-a' })],
    phases: {
      terminals: [
        terminal({
          terminal: h,
          events: [phaseEvent({ at: 100, terminal: h, phase: 'tool', detail: 'Read' })]
        })
      ]
    },
    audit: {
      events: [auditEvent({ at: 100, terminal: h, tool: 'Write', decision: 'allow' })]
    }
  })
  assert.equal(model.rawTimeline.length, 2)
  assert.equal(model.stats.toolCalls, 2)
})

// ---------------------------------------------------------------------------
// Topology.
// ---------------------------------------------------------------------------

test('topology chains real timeline events and marks the active edge', () => {
  const model = guardOps.buildModel(fixture())
  const topology = guardOps.topologyFor(model, 'sess-a')
  assert.equal(topology.sessionId, 'sess-a')
  assert.equal(topology.mapping, 'exact')
  assert.deepEqual(
    plain(topology.nodes.map((node) => node.type)),
    ['session', 'prompt', 'prompt', 'session', 'file-read', 'rule', 'session']
  )
  assert.equal(topology.edges.length, topology.nodes.length - 1)
  assert.equal(topology.edges[0].type, 'starts')
  assert.ok(topology.edges.slice(1).every((edge) => edge.type === 'next'))
  assert.equal(topology.edges.at(-1).active, true)
  assert.ok(topology.edges.slice(0, -1).every((edge) => edge.active === false))

  const ids = new Set(topology.nodes.map((node) => node.id))
  for (const edge of topology.edges) {
    assert.ok(ids.has(edge.from), 'edge starts at a real node')
    assert.ok(ids.has(edge.to), 'edge ends at a real node')
  }

  const file = topology.nodes.find((node) => node.type === 'file-read')
  assert.equal(file.meta.tool, 'Read')
  assert.equal(file.meta.fileBasename, '.env')
  assert.equal(file.meta.terminal, H.a)
  assert.equal(file.meta.decision, 'observe')
  assert.equal(file.meta.rule, 'R2')
})

test('a known session keeps a real root node and a clear reason when it has no events', () => {
  const model = guardOps.buildModel(fixture())
  const empty = guardOps.topologyFor(model, 'sess-c')
  assert.deepEqual(
    plain(empty.nodes.map((node) => [node.id, node.type, node.label])),
    [['session:sess-c', 'session', 'Claude C']]
  )
  assert.deepEqual(plain(empty.edges), [])
  assert.ok(empty.unsupported.includes('no-events-for-session'))

  const unknown = guardOps.topologyFor(model, 'not-a-session')
  assert.deepEqual(plain(unknown.nodes), [])
  assert.deepEqual(plain(unknown.edges), [])
  assert.deepEqual(plain(unknown.unsupported), ['unknown-session'])
})

test('topology reports unavailable streams as unsupported', () => {
  const model = guardOps.buildModel({
    agents: [agent({ terminalId: 'term-a', sessionId: 'sess-a' })]
  })
  const reasons = guardOps.topologyFor(model, 'sess-a').unsupported
  assert.ok(reasons.includes('phase-stream-unavailable'))
  assert.ok(reasons.includes('audit-stream-unavailable'))
  assert.ok(reasons.includes('no-events-for-session'))
})

test('file and subagent nodes are not fabricated without an identity', () => {
  const h = terminalHash('term-a')
  const model = guardOps.buildModel({
    agents: [agent({ terminalId: 'term-a', sessionId: 'sess-a' })],
    phases: { terminals: [] },
    audit: {
      events: [
        auditEvent({
          at: 10,
          terminal: h,
          tool: 'Read',
          summary: 'some command --flag'
        }),
        auditEvent({ at: 20, terminal: h, tool: 'Task', summary: null }),
        auditEvent({ at: 30, terminal: h, tool: 'Read', summary: null })
      ]
    }
  })
  const topology = guardOps.topologyFor(model, 'sess-a')
  const eventNodes = topology.nodes.filter((node) => node.type !== 'session')
  assert.ok(eventNodes.every((node) => node.type === 'tool'))
  assert.ok(!topology.nodes.some((node) => node.type === 'file-read'))
  assert.ok(!topology.nodes.some((node) => node.type === 'file-write'))
  assert.ok(!topology.nodes.some((node) => node.type === 'subagent'))
  assert.ok(eventNodes.some((node) => node.meta.category === 'subagent'))
})

test('a redacted basename becomes a file node; a full path raises coverage', () => {
  const h = terminalHash('term-a')
  const basenameModel = guardOps.buildModel({
    agents: [agent({ terminalId: 'term-a', sessionId: 'sess-a' })],
    phases: { terminals: [] },
    audit: {
      events: [auditEvent({ at: 10, terminal: h, tool: 'Write', summary: 'notes.txt' })]
    }
  })
  const basenameNode = guardOps.topologyFor(basenameModel, 'sess-a').nodes.find(
    (node) => node.type === 'file-write'
  )
  assert.ok(basenameNode)
  assert.equal(basenameNode.meta.fileBasename, 'notes.txt')
  assert.equal(basenameNode.meta.fullPath, undefined)
})

// ---------------------------------------------------------------------------
// Timeline and replay.
// ---------------------------------------------------------------------------

test('timelineFor returns only the collapsed events of one session', () => {
  const model = guardOps.buildModel(fixture())
  const timeline = guardOps.timelineFor(model, 'sess-a')
  assert.equal(timeline.length, 6)
  assert.ok(timeline.every((event) => event.sessionId === 'sess-a'))
  assert.deepEqual(plain(guardOps.timelineFor(model, 'not-a-session')), [])
})

test('replayAt filters raw events at or before the cursor and rebuilds topology', () => {
  const model = guardOps.buildModel(fixture())
  const replay = guardOps.replayAt(model, 'sess-a', 1150)
  assert.equal(replay.cursor, 1150)
  assert.deepEqual(
    plain(replay.timeline.map((event) => event.label)),
    ['prompt', 'prompt', 'working']
  )
  assert.ok(replay.timeline.every((event) => event.at <= 1150))
  assert.deepEqual(
    plain(replay.topology.nodes.map((node) => node.type)),
    ['session', 'prompt', 'prompt', 'session']
  )
  assert.equal(replay.topology.edges.at(-1).active, true)

  const early = guardOps.replayAt(model, 'sess-a', 1000)
  assert.equal(early.timeline.length, 2)

  const beforeAny = guardOps.replayAt(model, 'sess-a', 0)
  assert.deepEqual(plain(beforeAny.timeline), [])
  assert.deepEqual(
    plain(beforeAny.topology.nodes.map((node) => node.type)),
    ['session']
  )
  assert.ok(beforeAny.topology.unsupported.includes('no-events-for-session'))

  const atFile = guardOps.replayAt(model, 'sess-a', 1300)
  assert.ok(atFile.timeline.some((event) => event.kind === 'file-read'))
  assert.ok(!atFile.timeline.some((event) => event.kind === 'rule'))
})

test('replayAt keeps a non-finite cursor at zero and rejects unknown sessions', () => {
  const model = guardOps.buildModel(fixture())
  const invalid = guardOps.replayAt(model, 'sess-a', Number.NaN)
  assert.equal(invalid.cursor, 0)
  assert.deepEqual(plain(invalid.timeline), [])

  const unknown = guardOps.replayAt(model, 'not-a-session', 100)
  assert.equal(unknown.session, null)
  assert.deepEqual(plain(unknown.timeline), [])
  assert.deepEqual(plain(unknown.topology.unsupported), ['unknown-session'])
  assert.equal(unknown.cursor, 100)
})

test('replayAt returns a public session without the internal event list', () => {
  const model = guardOps.buildModel(fixture())
  const replay = guardOps.replayAt(model, 'sess-a', 1450)
  assert.ok(replay.session)
  assert.equal(replay.session.id, 'sess-a')
  assert.equal(Object.prototype.hasOwnProperty.call(replay.session, 'events'), false)
  assert.equal(replay.session.meta.realSessionId, 'sess-a')
})

// ---------------------------------------------------------------------------
// Unknown data safety.
// ---------------------------------------------------------------------------

test('buildModel applies safe defaults with no input', () => {
  const model = guardOps.buildModel()
  assert.deepEqual(plain(model.stats), {
    sessions: 0,
    working: 0,
    done: 0,
    waiting: 0,
    toolCalls: 0,
    auditEvents: 0,
    riskEvents: 0,
    deniedEvents: 0,
    dropped: 0
  })
  assert.deepEqual(plain(model.sessions), [])
  assert.deepEqual(plain(model.timeline), [])
  assert.equal(model.coverage.exactSessionLink, false)
  assert.equal(model.coverage.replayHistory, false)
  assert.ok(model.coverage.notes.length > 0)
})

test('unknown shapes and malformed events never throw', () => {
  assert.doesNotThrow(() =>
    guardOps.buildModel({
      agents: 'nope',
      phases: { terminals: 'nope' },
      audit: 42,
      guard: 'nope',
      now: 'not-a-number'
    })
  )

  const model = guardOps.buildModel({
    agents: [null, 'x', {}],
    phases: {
      terminals: [
        null,
        'x',
        {
          terminal: 'unknown-terminal',
          events: [
            null,
            'x',
            { at: 'bad', phase: 'unknown-phase' },
            { at: 10, phase: 'working', terminal: 'unknown-terminal' }
          ]
        }
      ]
    },
    audit: { events: [null, 'x', { v: 1 }] }
  })

  assert.equal(model.sessions.length, 1, 'only the record-shaped agent is used')
  assert.equal(model.sessions[0].id, 'agent:0')
  assert.equal(model.timeline.length, 3, 'unknown-phase, working and record-shaped audit events are kept')
  assert.equal(model.timeline[0].at, 10)
  assert.equal(model.timeline[1].at, null, 'a missing timestamp sorts last')
  assert.equal(model.timeline[2].at, null)
  const unknownPhase = model.timeline.find(
    (event) => event.meta.source === 'phase' && event.phase === null
  )
  assert.ok(unknownPhase, 'an unknown phase is kept with phase null, never invented')
  assert.equal(unknownPhase.kind, 'session')
})

test('the API is a frozen object with exactly the contract functions', () => {
  assert.equal(Object.isFrozen(guardOps), true)
  assert.deepEqual(plain(Object.keys(guardOps).sort()), [
    'auditAttribution',
    'buildModel',
    'journalSessionIds',
    'replayAt',
    'timelineFor',
    'topologyFor'
  ])
})

function requestRow(overrides = {}) {
  return {
    id: 'r1',
    sessionId: 'focus-1',
    turnId: null,
    provider: 'claude',
    model: 'claude-sonnet',
    workspaceId: 'ws-focus',
    workspaceName: 'orca/fx',
    startedAt: 1000,
    completedAt: 2000,
    durationMs: 1000,
    tps: 5,
    totalTokens: 20,
    inputTokens: 10,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    outputTokens: 10,
    state: 'completed',
    outcome: 'success',
    ...overrides
  }
}

function sessionView(overrides = {}) {
  return {
    available: true,
    sessionId: 'focus-1',
    turns: 2,
    firstAt: 1000,
    lastAt: 4000,
    models: ['claude-sonnet'],
    workspaces: [{ id: 'ws-focus', name: 'orca/fx' }],
    truncated: false,
    loadedTurns: 2,
    turnLimit: 5000,
    requests: [
      requestRow({ id: 'r2', startedAt: 3000, completedAt: 4000 }),
      requestRow({ id: 'r1', startedAt: 1000, completedAt: 2000 })
    ],
    ...overrides
  }
}

test('a focused session missing from agents.list still gets a real root and request records', () => {
  const model = guardOps.buildModel({
    agents: { agents: [agent({ sessionId: 'other', title: 'Other', state: 'working' })] },
    focus: { available: true, sessionId: 'focus-1', workspaceId: 'ws-focus', at: 5000 },
    sessionView: sessionView(),
    phases: { terminals: [] },
    audit: { events: [auditEvent({ agent: 'qoder', terminal: null, ws: null })] },
    journal: { available: false, reason: 'disabled' },
    now: 6000
  })
  const session = model.sessions.find((item) => item.id === 'focus-1')
  assert.ok(session, 'the focus session is admitted')
  assert.equal(session.realSessionId, 'focus-1')
  assert.equal(session.focus, true)
  assert.equal(session.requestTurns, 2)
  assert.equal(session.requestFallback, true)
  assert.equal(session.workspaceName, 'orca/fx')
  assert.equal(session.mapping, 'exact')
  assert.equal(session.toolCount, 0)

  const topology = guardOps.topologyFor(model, 'focus-1')
  assert.deepEqual(
    plain(topology.nodes.map((node) => node.type)),
    ['session', 'request', 'request']
  )
  assert.equal(topology.edges.length, 2)
  assert.ok(topology.unsupported.includes('request-records-only'))
  assert.deepEqual(
    plain(guardOps.timelineFor(model, 'focus-1').map((event) => event.kind)),
    ['request', 'request']
  )
  // Unrelated audit rows stay unlinked; they must not be attached to focus-1.
  const unlinked = model.rawTimeline.filter((event) => event.meta.source === 'audit')
  assert.equal(unlinked.length, 1)
  assert.equal(unlinked[0].sessionId, null)
})

test('an unavailable request view keeps the root and reports its real reason', () => {
  const model = guardOps.buildModel({
    agents: { agents: [] },
    focus: { available: true, sessionId: 'focus-1', workspaceId: 'ws-focus', at: 5000 },
    sessionView: { ...sessionView(), available: false, reason: 'disabled', turns: 0, requests: [] },
    journal: { available: false, reason: 'disabled' },
    now: 6000
  })
  const session = model.sessions.find((item) => item.id === 'focus-1')
  assert.equal(session.requestUnavailable, 'disabled')
  const topology = guardOps.topologyFor(model, 'focus-1')
  assert.deepEqual(plain(topology.nodes.map((node) => node.type)), ['session'])
  assert.ok(topology.unsupported.includes('request-view-unavailable'))
})

test('exact linked events win over the request fallback', () => {
  const model = guardOps.buildModel({
    ...fixture(),
    sessionView: sessionView({ sessionId: 'sess-a', requests: [requestRow({ sessionId: 'sess-a' })] })
  })
  const session = model.sessions.find((item) => item.id === 'sess-a')
  assert.equal(session.requestFallback, false)
  const topology = guardOps.topologyFor(model, 'sess-a')
  assert.equal(topology.nodes.some((node) => node.type === 'request'), false)
  assert.equal(topology.nodes[0].type, 'session')
})

test('request fallback statuses stay out of Guard coverage and risk stats', () => {
  const model = guardOps.buildModel({
    agents: { agents: [] },
    focus: { available: true, sessionId: 'focus-1', workspaceId: 'ws-focus', at: 5000 },
    sessionView: sessionView({
      turns: 1,
      requests: [requestRow({ id: 'failed-request', state: 'error' })]
    }),
    audit: { events: [] },
    phases: { terminals: [] },
    journal: { available: false, reason: 'disabled' }
  })
  assert.equal(model.coverage.exactSessionLink, false)
  assert.equal(model.stats.riskEvents, 0)
  assert.equal(model.stats.deniedEvents, 0)
  const request = model.sessions.find((item) => item.id === 'focus-1')
  assert.equal(request.requestFallback, true)
  assert.equal(request.toolCount, 0)
  assert.equal(guardOps.timelineFor(model, 'focus-1')[0].status, 'ok')
})

test('a 120-row request fallback keeps only a recent readable graph slice', () => {
  const requests = Array.from({ length: 120 }, (_, index) =>
    requestRow({
      id: `req-${index}`,
      startedAt: 1000 + index * 10,
      completedAt: 1005 + index * 10,
      model: 'claude-sonnet'
    })
  )
  const model = guardOps.buildModel({
    agents: { agents: [] },
    focus: { available: true, sessionId: 'focus-1', workspaceId: 'ws-focus', at: 9000 },
    sessionView: sessionView({ turns: 193, requests }),
    now: 10_000
  })
  const topology = guardOps.topologyFor(model, 'focus-1')
  assert.deepEqual(
    plain(topology.nodes.map((node) => node.type)),
    ['session', 'request', 'request', 'request', 'request', 'request']
  )
  assert.equal(topology.graph.total, 120)
  assert.equal(topology.graph.shown, 5)
  assert.equal(topology.graph.limit, 5)
  assert.ok(topology.unsupported.includes('request-graph-recent-slice'))
  assert.equal(guardOps.timelineFor(model, 'focus-1').length, 120)
  const request = model.sessions.find((item) => item.id === 'focus-1')
  assert.equal(request.requestTurns, 193)
})

// ---------------------------------------------------------------------------
// Journal query ids and raw audit attribution.
// ---------------------------------------------------------------------------

test('journal session ids put the real focus first, dedupe and keep the cap', () => {
  const agents = Array.from({ length: 8 }, (_, index) =>
    agent({ sessionId: `sess-${index}` })
  )
  const ids = guardOps.journalSessionIds(agents, {
    available: true,
    sessionId: 'focus-1'
  })
  assert.equal(ids.length, 8, 'the query keeps its eight-session cap')
  assert.equal(ids[0], 'focus-1', 'the foreground chat is queried first')
  assert.equal(ids.includes('sess-7'), false, 'the eighth agent is the one dropped')
  assert.deepEqual(
    plain(guardOps.journalSessionIds(agents, { available: true, sessionId: 'focus-1' }, 3, 'inspected')),
    ['focus-1', 'inspected', 'sess-0']
  )

  assert.deepEqual(
    plain(
      guardOps.journalSessionIds(
        [
          agent({ sessionId: 'sess-a' }),
          agent({ sessionId: 'sess-a' }),
          agent({ sessionId: 'sess-b' })
        ],
        { available: true, sessionId: 'sess-a' }
      )
    ),
    ['sess-a', 'sess-b'],
    'duplicate ids collapse and focus is not repeated'
  )

  for (const invalid of [
    null,
    { available: false, sessionId: 'focus-1' },
    { available: true, sessionId: '   ' },
    { available: true, sessionId: 42 }
  ]) {
    assert.deepEqual(
      plain(guardOps.journalSessionIds([agent({ sessionId: 'sess-a' })], invalid)),
      ['sess-a'],
      'an invalid focus never replaces the agent ids'
    )
  }
})

test('audit attribution uses terminals for two same-agent workspace sessions', () => {
  const model = guardOps.buildModel({
    agents: [
      agent({
        terminalId: 'term-a',
        sessionId: 'sess-a',
        agent: 'claude',
        workspaceId: 'ws-1'
      }),
      agent({
        terminalId: 'term-b',
        sessionId: 'sess-b',
        agent: 'claude',
        workspaceId: 'ws-1'
      })
    ],
    phases: { terminals: [] },
    audit: {
      events: [
        auditEvent({ at: 10, terminal: H.a, tool: 'Read', kind: 'tool.before' }),
        auditEvent({ at: 20, terminal: H.b, tool: 'Bash', kind: 'tool.before' }),
        auditEvent({
          at: 30,
          terminal: null,
          tool: 'Edit',
          kind: 'tool.before',
          agent: 'claude',
          ws: 'ws-1'
        })
      ]
    }
  })

  const links = guardOps.auditAttribution(model)
  assert.equal(links['audit:0'], 'sess-a')
  assert.equal(links['audit:1'], 'sess-b')
  assert.equal(links['audit:2'], null, 'an ambiguous agent+workspace event stays unmapped')

  assert.ok(guardOps.topologyFor(model, 'sess-a').nodes.some((node) => node.id === 'audit:0'))
  assert.equal(
    guardOps.topologyFor(model, 'sess-a').nodes.some((node) => node.id === 'audit:1'),
    false
  )
  assert.equal(
    guardOps.topologyFor(model, 'sess-a').nodes.some((node) => node.id === 'audit:2'),
    false,
    'the topology never guesses the ambiguous row into sess-a'
  )
})

test('paired and journal-joined audit rows keep their exact raw reference', () => {
  const model = guardOps.buildModel({
    agents: [
      agent({ terminalId: 'term-a', sessionId: 'sess-a', agent: 'claude', workspaceId: 'ws-1' })
    ],
    phases: { terminals: [] },
    audit: {
      events: [
        auditEvent({
          at: 10,
          terminal: H.a,
          tool: 'Read',
          kind: 'tool.before',
          callIdHash: 'call-pair'
        }),
        auditEvent({
          at: 15,
          terminal: H.a,
          tool: 'Read',
          kind: 'tool.after',
          callIdHash: 'call-pair',
          durMs: 5
        }),
        auditEvent({
          at: 20,
          terminal: null,
          tool: 'Bash',
          kind: 'tool.before',
          callIdHash: 'call-join',
          agent: 'claude'
        })
      ]
    },
    journal: {
      available: true,
      sessions: [
        {
          sessionId: 'sess-a',
          total: 1,
          truncated: false,
          events: [
            {
              id: 'journal:1:abc:1',
              at: 20,
              kind: 'tool-call',
              tool: 'Bash',
              state: 'completed',
              callIdHash: 'call-join'
            }
          ]
        }
      ]
    }
  })

  const links = guardOps.auditAttribution(model)
  assert.equal(links['audit:0'], 'sess-a')
  assert.equal(
    links['audit:1'],
    'sess-a',
    'a tool.after absorbed by its before still belongs to the same session'
  )
  assert.equal(
    links['audit:2'],
    'sess-a',
    'a journal join records the raw audit reference on the journal event'
  )
  assert.equal(
    model.rawTimeline.some((event) => event.id === 'audit:2'),
    false,
    'the joined audit event is no longer a timeline node'
  )
})
