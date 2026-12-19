// Journal ledger merge and panel wiring. guard-ops.js is a classic script, so
// it is loaded in a `node:vm` context exactly as the panel loads it. The
// Guard Center is evaluated in jsdom against the real model.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createContext, Script } from 'node:vm'
import { JSDOM } from 'jsdom'

const html = readFileSync(new URL('../../panels/dashboard/index.html', import.meta.url), 'utf8')
const manifest = JSON.parse(
  readFileSync(new URL('../../orca-plugin.json', import.meta.url), 'utf8')
)
const worker = readFileSync(new URL('../worker.ts', import.meta.url), 'utf8')

const opsSource = readFileSync(
  new URL('../../panels/dashboard/guard-ops.js', import.meta.url),
  'utf8'
)
const centerSource = readFileSync(
  new URL('../../panels/dashboard/guard-center.js', import.meta.url),
  'utf8'
)

function loadGuardOps() {
  const sandbox = {}
  createContext(sandbox)
  new Script(opsSource, { filename: 'guard-ops.js' }).runInContext(sandbox)
  return sandbox.OrcaFxGuardOps
}

const guardOps = loadGuardOps()

function plain(value) {
  return JSON.parse(JSON.stringify(value))
}

function hash12(value) {
  return createHash('sha256').update(value, 'utf8').digest('hex').slice(0, 12)
}

const BASE = 1_760_000_000_000

function journalEvent(overrides = {}) {
  return {
    id: 'journal:1:' + hash12('item-1') + ':1',
    sessionId: 'sess-a',
    sequence: 1,
    at: BASE,
    kind: 'tool-call',
    tool: 'Bash',
    callIdHash: hash12('call-1'),
    state: 'completed',
    durationMs: 12,
    basename: null,
    command: 'rm',
    question: null,
    diff: null,
    compaction: null,
    agent: null,
    subagent: null,
    turnIdHash: null,
    ...overrides
  }
}

function journalPayload(events = [journalEvent()], extra = {}) {
  return {
    available: true,
    dbPath: 'C:/orca/agent-session-domain.db',
    generatedAt: BASE,
    sessions: [
      {
        sessionId: 'sess-a',
        events,
        total: events.length,
        limit: 400,
        truncated: false
      }
    ],
    coverage: {
      requested: 1,
      queried: 1,
      capped: 0,
      maxSessions: 8,
      maxEventsPerSession: 400,
      eventLimit: 400,
      totalEvents: events.length,
      truncatedSessions: 0,
      skippedEvents: 0,
      cache: { hits: 0, misses: 1, ttlMs: 30_000 },
      notes: []
    },
    ...extra
  }
}

function agent(overrides = {}) {
  return {
    terminalId: null,
    title: 'Claude A',
    agent: 'claude',
    state: 'working',
    stateStartedAt: BASE - 5000,
    sessionId: 'sess-a',
    ...overrides
  }
}

test('journal events attach to the exact session even when agents.list has no terminalId', () => {
  const model = guardOps.buildModel({
    agents: [agent()],
    phases: { terminals: [] },
    audit: { events: [] },
    journal: journalPayload()
  })

  const session = model.sessions.find((item) => item.id === 'sess-a')
  assert.ok(session)
  assert.equal(session.mapping, 'exact')
  assert.equal(session.journalEventCount, 1)
  assert.equal(session.journalToolCount, 1)
  assert.equal(session.journalTotal, 1)
  assert.equal(session.meta.journal, true)

  const topology = guardOps.topologyFor(model, 'sess-a')
  assert.ok(topology.nodes.length >= 2, 'the session node and journal tool node exist')
  assert.ok(topology.nodes.some((node) => node.id === 'journal:1:' + hash12('item-1') + ':1'))
  assert.ok(!topology.unsupported.includes('no-events-for-session'))
  assert.equal(model.coverage.exactSessionLink, true)
  assert.equal(model.coverage.journal.available, true)
  assert.equal(model.coverage.journal.events, 1)
})

test('a journal session missing from agents.list is not dropped', () => {
  const model = guardOps.buildModel({
    agents: [],
    phases: { terminals: [] },
    audit: { events: [] },
    journal: journalPayload()
  })
  const session = model.sessions.find((item) => item.id === 'sess-a')
  assert.ok(session, 'a synthetic session is created for the exact journal id')
  assert.equal(session.meta.idSource, 'journal')
  assert.equal(session.mapping, 'exact')
  assert.ok(guardOps.topologyFor(model, 'sess-a').nodes.length > 0)
})

test('audit tool events join the journal call by callIdHash and inherit its session', () => {
  const model = guardOps.buildModel({
    agents: [agent()],
    phases: { terminals: [] },
    audit: {
      events: [
        {
          v: 1,
          at: BASE,
          kind: 'tool.before',
          agent: 'claude',
          host: 'local',
          ws: null,
          terminal: null,
          tool: 'Bash',
          decision: 'observe',
          rule: 'R1',
          summary: null,
          summaryTruncated: false,
          callIdHash: hash12('call-1'),
          durMs: 12,
          bytes: null,
          dropped: 0
        },
        {
          v: 1,
          at: BASE + 5000,
          kind: 'tool.before',
          agent: 'claude',
          host: 'local',
          ws: null,
          terminal: null,
          tool: 'Read',
          decision: 'allow',
          rule: null,
          summary: null,
          summaryTruncated: false,
          callIdHash: hash12('other-call'),
          durMs: null,
          bytes: null,
          dropped: 0
        }
      ]
    },
    journal: journalPayload()
  })

  assert.equal(model.coverage.journal.joinedAudit, 1)
  const raw = model.rawTimeline
  const joined = raw.find((event) => event.id === 'journal:1:' + hash12('item-1') + ':1')
  assert.ok(joined)
  assert.equal(joined.sessionId, 'sess-a')
  assert.equal(joined.decision, 'observe')
  assert.equal(joined.rule, 'R1')
  assert.equal(joined.meta.joinedBy, 'callIdHash')
  assert.equal(joined.meta.auditDecision, 'observe')

  // The joined audit row is not duplicated in the timeline.
  assert.equal(
    raw.filter(
      (event) => event.meta.source === 'audit' && event.tool === 'Bash'
    ).length,
    0
  )

  // The unmatched audit event keeps the existing fallback and stays unmapped.
  const unmatched = raw.find((event) => event.tool === 'Read')
  assert.ok(unmatched)
  assert.equal(unmatched.sessionId, null)
  assert.equal(unmatched.meta.mapping, 'unmapped')
  assert.ok(
    model.coverage.notes.some((note) => note.includes('joined a journal tool call by the 12-hex callIdHash'))
  )
})

test('phase tool events do not duplicate their journal call', () => {
  const model = guardOps.buildModel({
    agents: [agent()],
    phases: {
      terminals: [
        {
          terminal: 'term-a',
          workspaceId: 'ws',
          agent: 'claude',
          current: 'working',
          since: BASE,
          events: [
            { at: BASE, terminal: 'term-a', workspaceId: 'ws', agent: 'claude', phase: 'tool', detail: 'Bash' }
          ]
        }
      ]
    },
    audit: { events: [] },
    journal: journalPayload()
  })
  const toolEvents = model.rawTimeline.filter(
    (event) =>
      event.tool === 'Bash' &&
      (event.meta.source === 'journal' || event.meta.source === 'phase')
  )
  assert.equal(toolEvents.length, 1)
  assert.equal(toolEvents[0].meta.source, 'journal')
})

test('the journal payload never carries text into the Guard model', () => {
  const model = guardOps.buildModel({
    agents: [agent()],
    phases: { terminals: [] },
    audit: { events: [] },
    journal: journalPayload([
      journalEvent({
        id: 'journal:1:diff:1',
        sequence: 2,
        kind: 'diff',
        tool: null,
        callIdHash: null,
        basename: 'redacted.ts',
        diff: { basename: 'redacted.ts', fileCount: 1 }
      }),
      journalEvent({
        id: 'journal:1:q:1',
        sequence: 3,
        kind: 'question',
        tool: null,
        callIdHash: null,
        question: { questionCount: 1, optionCount: 2, resolved: true, state: 'answered' }
      })
    ])
  })
  const serialized = JSON.stringify(plain(model))
  for (const secret of ['SECRET_PROMPT', 'TOOL_OUTPUT', 'PATCH_TEXT', 'QUESTION_TEXT']) {
    assert.ok(!serialized.includes(secret))
  }
  assert.ok(serialized.includes('redacted.ts'))
  assert.ok(serialized.includes('answered'))
})

function setupCenter(options = {}) {
  const dom = new JSDOM(
    '<!doctype html><html><body><section id="view-guard"><div id="guardCenter"></div></section></body></html>',
    { runScripts: 'outside-only', pretendToBeVisual: true }
  )
  const { window } = dom
  window.matchMedia = (query) => ({
    matches: false,
    media: String(query),
    addEventListener() {},
    removeEventListener() {}
  })
  window.eval(centerSource)
  const root = window.document.getElementById('guardCenter')
  const center = window.OrcaFxGuardCenter.create({
    root,
    window,
    document: window.document,
    ops: options.ops || guardOps,
    language: options.language || 'en',
    now: () => BASE
  })
  return { window, root, center }
}

function centerPayload(journal) {
  return {
    agents: [agent()],
    phases: { terminals: [] },
    audit: { events: [] },
    guard: {
      settings: { guardMode: 'audit', guardShell: true },
      coverage: { denyAgents: ['claude'], observeOnlyAgents: true }
    },
    journal,
    now: BASE
  }
}

test('guard-center shows a journal source badge and exact session count', () => {
  const { root, center } = setupCenter()
  center.render(centerPayload(journalPayload()))

  const source = root.querySelector('[data-gc="source"]')
  assert.ok(source)
  assert.equal(source.hidden, false)
  assert.match(source.textContent, /Journal/)
  assert.match(source.textContent, /exact/i)
  assert.equal(source.dataset.state, 'on')

  const count = root.querySelector('.gc-robot__journal')
  assert.ok(count, 'the robot card shows the exact journal event count')
  assert.match(count.textContent, /Journal 1/)

  const coverage = root.querySelector('[data-gc="coverage"]').textContent
  assert.match(coverage, /Journal/)
})

test('guard-center hides the badge when the flag is off and says unavailable otherwise', () => {
  const off = setupCenter()
  off.center.render(centerPayload(null))
  const sourceOff = off.root.querySelector('[data-gc="source"]')
  assert.equal(sourceOff.hidden, true)
  assert.equal(off.root.querySelector('.gc-robot__journal'), null)

  const unavailable = setupCenter()
  unavailable.center.render(
    centerPayload({
      available: false,
      reason: 'schema-mismatch',
      dbPath: 'C:/orca/agent-session-domain.db',
      generatedAt: BASE,
      schema: { ok: false, checkedAt: BASE, schemaVersion: 2, missing: ['journal_items.revision'], notes: [] },
      sessions: [],
      coverage: {
        requested: 1,
        queried: 0,
        capped: 0,
        maxSessions: 8,
        maxEventsPerSession: 400,
        eventLimit: 400,
        totalEvents: 0,
        truncatedSessions: 0,
        skippedEvents: 0,
        cache: { hits: 0, misses: 0, ttlMs: 30_000 },
        notes: []
      }
    })
  )
  const sourceUnavailable = unavailable.root.querySelector('[data-gc="source"]')
  assert.equal(sourceUnavailable.hidden, false)
  assert.equal(sourceUnavailable.dataset.state, 'off')
  assert.match(sourceUnavailable.textContent, /unavailable/i)
  assert.equal(unavailable.root.querySelector('.gc-robot__journal'), null)
})

test('the panel requests guard.journal only when journalLedger is on', () => {
  for (const token of [
    'id="guardJournalBadge"',
    "frame.plugin.request('guard.journal'",
    'state.guard.status?.settings?.journalLedger === true',
    'state.guard.status?.settings?.journalLedger !== true',
    'journal: state.guard.journal',
    'journalSessionIds()',
    "t('journalOff')",
    "t('journalUnavailable')",
    "t('journalTruncated')"
  ]) {
    assert.ok(html.includes(token), `panel includes ${token}`)
  }
  const loadStart = html.indexOf('async function loadGuard(')
  const loadEnd = html.indexOf('async function clearAudit(', loadStart)
  const loadGuard = html.slice(loadStart, loadEnd)
  assert.ok(loadGuard.indexOf('await agentsPromise') >= 0)
  assert.ok(loadGuard.indexOf('void loadGuardJournal()') >= 0)
  assert.ok(
    loadGuard.indexOf('await agentsPromise') < loadGuard.indexOf('void loadGuardJournal()'),
    'the journal loads after agents.list and after the existing Guard render'
  )
  const clearAt = loadGuard.indexOf('if (!state.guard.journalEnabled) clearGuardJournal()')
  assert.ok(clearAt >= 0, 'a disabled or lost journal clears state in loadGuard')
  assert.ok(
    clearAt < loadGuard.indexOf('renderGuard()', clearAt),
    'the stale journal is cleared before Guard renders, not just the badge'
  )
  const coverAt = loadGuard.indexOf(
    '!journalPayloadCovers(state.guard.journal, journalSessionIds())'
  )
  assert.ok(coverAt >= 0, 'a changed query set is detected before the Guard render')
  assert.ok(
    coverAt < loadGuard.indexOf('renderGuard()', coverAt),
    'a new session set or focus order drops the old payload before the first render'
  )
})

test('the manifest ships journalLedger off by default with a warning', () => {
  const setting = manifest.contributes.settings.find((item) => item.key === 'journalLedger')
  assert.ok(setting)
  assert.equal(setting.type, 'boolean')
  assert.equal(setting.default, false)
  assert.match(setting.description, /只读/)
  assert.match(setting.description, /内部/)
  assert.match(setting.description, /可能失效/)
})

test('the worker loads the setting and exposes guard.journal behind it', () => {
  assert.match(worker, /orca\.settings\.get\('journalLedger'\)/)
  assert.match(worker, /journalLedger: asBool\(journal, DEFAULT_GUARD_SETTINGS\.journalLedger\)/)
  assert.match(worker, /orca\.panels\.handle\('guard\.journal'/)
  assert.match(worker, /enabled: currentGuard\.journalLedger/)
})

// ---------------------------------------------------------------------------
// Panel journal loading: focus inclusion and refresh races.
// ---------------------------------------------------------------------------

function journalLoaderFactory() {
  const start = html.indexOf('function journalPayloadCovers')
  const end = html.indexOf('function renderGuard()', start)
  assert.ok(start > 0 && end > start, 'the panel journal loader is present')
  const source = html.slice(start, end)
  return new Function(
    'state',
    'frame',
    'guardError',
    'journalSessionIds',
    'renderGuardJournalBadge',
    'renderGuard',
    `let guardJournalLoad = 0
${source}
return {
  loadGuardJournal: loadGuardJournal,
  clearGuardJournal: clearGuardJournal,
  token: () => guardJournalLoad
}`
  )
}

function deferredRequest() {
  const calls = []
  const pending = []
  const frame = {
    plugin: {
      request(name, input) {
        calls.push({ name, input })
        return new Promise((resolve, reject) => pending.push({ resolve, reject }))
      }
    }
  }
  return { frame, calls, pending }
}

function journalState(extra = {}) {
  return {
    tab: 'guard',
    guard: {
      status: { settings: { journalLedger: true } },
      journal: null,
      journalError: null,
      journalLoading: false,
      ...extra
    }
  }
}

test('turning the journal off during a read clears state and ignores the late reply', async () => {
  const { frame, calls, pending } = deferredRequest()
  const state = journalState({
    journal: {
      available: true,
      sessions: [{ sessionId: 'sess-a', events: [] }],
      coverage: { notes: ['old coverage'] }
    }
  })
  const badges = []
  let renders = 0
  const api = journalLoaderFactory()(
    state,
    frame,
    (error) => String(error && error.message ? error.message : error),
    () => ['sess-a'],
    () => badges.push(state.guard.journalLoading),
    () => {
      renders += 1
    }
  )

  const first = api.loadGuardJournal()
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].input, { sessionIds: ['sess-a'] })
  assert.equal(state.guard.journalLoading, true)

  state.guard.status.settings.journalLedger = false
  await api.loadGuardJournal()
  assert.equal(state.guard.journal, null, 'the old payload is cleared synchronously')
  assert.equal(state.guard.journalLoading, false)

  pending[0].resolve({
    available: true,
    sessions: [{ sessionId: 'sess-a', events: [] }],
    coverage: { notes: ['late coverage'] }
  })
  await first
  assert.equal(state.guard.journal, null, 'a late reply for the old mode is ignored')
  assert.equal(state.guard.journalError, null)
  assert.ok(badges.length >= 1)
  assert.equal(renders, 0, 'the disabled state does not render a stale Guard view')
})

test('a journal read for different sessions drops old coverage before the reply', async () => {
  const { frame, calls, pending } = deferredRequest()
  const state = journalState({
    journal: {
      available: true,
      sessions: [{ sessionId: 'sess-old', events: [] }],
      coverage: { notes: ['old coverage'] }
    }
  })
  let renders = 0
  const api = journalLoaderFactory()(
    state,
    frame,
    (error) => String(error && error.message ? error.message : error),
    () => ['sess-new'],
    () => {},
    () => {
      renders += 1
    }
  )

  const read = api.loadGuardJournal()
  assert.deepEqual(calls[0].input, { sessionIds: ['sess-new'] })
  assert.equal(state.guard.journal, null, 'old coverage cannot label the new query')
  assert.equal(state.guard.journalLoading, true)
  assert.equal(renders, 1, 'Guard is re-rendered without the stale journal state')

  const payload = {
    available: true,
    sessions: [{ sessionId: 'sess-new', events: [] }],
    coverage: { notes: ['new coverage'] }
  }
  pending[0].resolve(payload)
  await read
  assert.equal(state.guard.journal, payload)
  assert.equal(state.guard.journalLoading, false)
})

test('a journal read for the same sessions keeps the old payload while pending', async () => {
  const payload = {
    available: true,
    sessions: [{ sessionId: 'sess-a', events: [] }],
    coverage: { notes: ['same coverage'] }
  }
  const { frame, pending } = deferredRequest()
  const state = journalState({ journal: payload })
  let renders = 0
  const api = journalLoaderFactory()(
    state,
    frame,
    (error) => String(error && error.message ? error.message : error),
    () => ['sess-a'],
    () => {},
    () => {
      renders += 1
    }
  )

  const read = api.loadGuardJournal()
  assert.equal(state.guard.journal, payload, 'same-session polling does not flicker')
  assert.equal(renders, 0)
  pending[0].resolve(payload)
  await read
  assert.equal(state.guard.journal, payload)
})

test('a reordered query (focus priority) drops the old coverage before the reply', async () => {
  const { frame, calls, pending } = deferredRequest()
  const state = journalState({
    journal: {
      available: true,
      sessions: [
        { sessionId: 'sess-a', events: [] },
        { sessionId: 'sess-b', events: [] }
      ],
      coverage: { notes: ['old order'] }
    }
  })
  let renders = 0
  const api = journalLoaderFactory()(
    state,
    frame,
    (error) => String(error && error.message ? error.message : error),
    () => ['sess-b', 'sess-a'],
    () => {},
    () => {
      renders += 1
    }
  )

  const read = api.loadGuardJournal()
  assert.deepEqual(calls[0].input, { sessionIds: ['sess-b', 'sess-a'] })
  assert.equal(state.guard.journal, null, 'the same set in a new order is not the same budget')
  assert.equal(renders, 1)
  const payload = {
    available: true,
    sessions: [
      { sessionId: 'sess-b', events: [] },
      { sessionId: 'sess-a', events: [] }
    ]
  }
  pending[0].resolve(payload)
  await read
  assert.equal(state.guard.journal, payload)
})
