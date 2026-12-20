// Guard Center UI tests. The module is a classic script, so jsdom evaluates it
// directly. A stub `OrcaFxGuardOps` supplies the model; the UI must never
// invent sessions, topology nodes, metrics or replay states on its own.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const source = readFileSync(
  new URL('../../panels/dashboard/guard-center.js', import.meta.url),
  'utf8'
)
const paletteSource = readFileSync(
  new URL('../../panels/dashboard/agent-palette.js', import.meta.url),
  'utf8'
)
const guardOpsSource = readFileSync(new URL('../../panels/dashboard/guard-ops.js', import.meta.url), 'utf8')
const html = readFileSync(
  new URL('../../panels/dashboard/index.html', import.meta.url),
  'utf8'
)
const css = readFileSync(
  new URL('../../panels/dashboard/visual.css', import.meta.url),
  'utf8'
)

const BASE = 1_760_000_000_000

/* Mirrors the real `OrcaFxGuardOps` model: `stats`, real session field names,
 * a flat linked timeline, a `topologyFor(model, id)` session graph and a
 * cursor-based `replayAt(model, id, at)`. */
const SESSIONS = [
  {
    id: 's1',
    realSessionId: 'session-s1',
    agent: 'claude',
    title: 'Guard center UI',
    state: 'working',
    stateStartedAt: BASE - 125000,
    workspaceId: '/w/orca',
    workspaceName: 'orca/guard-center',
    terminal: 'term-a',
    currentPhase: 'tool',
    recentAction: 'Edit guard-center.js',
    toolCount: 2,
    mapping: 'terminal',
    meta: { runningMs: 125000 }
  },
  {
    id: 's2',
    realSessionId: 'session-s2',
    agent: 'codex',
    title: 'Data model',
    state: 'waiting',
    stateStartedAt: BASE - 300000,
    workspaceId: '/w/orca',
    workspaceName: 'orca/guard-ops',
    terminal: 'term-b',
    currentPhase: 'waiting',
    recentAction: 'Await approval',
    toolCount: 1,
    mapping: 'agent-workspace',
    meta: {}
  },
  {
    id: 's3',
    agent: 'claude',
    title: 'Docs',
    state: 'done',
    stateStartedAt: BASE - 600000,
    workspaceId: '/w/docs',
    workspaceName: 'orca/docs',
    terminal: 'term-c',
    currentPhase: 'done',
    recentAction: 'Updated README',
    toolCount: 1,
    mapping: 'terminal',
    meta: { runningMs: 420000 }
  }
]

const TIMELINE = [
  { id: 'e1', sessionId: 's1', at: BASE - 120000, phase: 'prompt', status: 'ok', label: 'Prompt', terminal: 'term-a' },
  {
    id: 'e2',
    sessionId: 's1',
    at: BASE - 60000,
    phase: 'tool',
    status: 'working',
    label: 'Read file',
    tool: 'Read',
    terminal: 'term-a'
  },
  {
    id: 'e3',
    sessionId: 's1',
    at: BASE - 20000,
    phase: 'guard-deny',
    status: 'denied',
    label: 'Guard deny',
    rule: 'R1',
    terminal: 'term-a'
  },
  { id: 'f1', sessionId: 's2', at: BASE - 290000, phase: 'prompt', status: 'ok', label: 'Prompt', terminal: 'term-b' },
  {
    id: 'f2',
    sessionId: 's2',
    at: BASE - 240000,
    phase: 'waiting',
    status: 'waiting',
    label: 'Approval wait',
    terminal: 'term-b'
  }
]

const RAW_TIMELINE = [
  ...TIMELINE,
  {
    id: 'a1',
    sessionId: 's1',
    at: BASE - 40000,
    phase: null,
    status: 'risk',
    label: 'R2 credential read',
    tool: 'Read',
    rule: 'R2',
    terminal: 'term-a',
    decision: 'observe'
  },
  {
    id: 'a2',
    sessionId: 's2',
    at: BASE - 50000,
    phase: null,
    status: 'risk',
    label: 'R1 terminal guard',
    tool: 'input',
    rule: 'R1',
    terminal: 'term-b',
    decision: 'observe'
  }
]

const TOPOLOGY = {
  s1: {
    sessionId: 's1',
    mapping: 'terminal',
    unsupported: [],
    nodes: [
      {
        id: 'session:s1',
        type: 'session',
        label: 'Guard center UI',
        detail: 'working',
        status: 'working',
        at: BASE - 125000,
        meta: { agent: 'claude', terminal: 'term-a', mapping: 'terminal' }
      },
      {
        id: 'e1',
        type: 'prompt',
        label: 'Prompt',
        detail: null,
        status: 'ok',
        at: BASE - 120000,
        meta: { agent: 'claude', terminal: 'term-a' }
      },
      {
        id: 'e2',
        type: 'read',
        label: 'Read file',
        detail: null,
        status: 'ok',
        at: BASE - 60000,
        meta: { agent: 'claude', terminal: 'term-a', tool: 'Read', auditKey: 'k2' }
      },
      {
        id: 'e3',
        type: 'rule',
        label: 'Guard deny',
        detail: 'R1',
        status: 'denied',
        at: BASE - 20000,
        meta: { agent: 'claude', terminal: 'term-a', rule: 'R1' }
      }
    ],
    edges: [
      { from: 'session:s1', to: 'e1', active: false, status: 'ok' },
      { from: 'e1', to: 'e2', active: false, status: 'ok' },
      { from: 'e2', to: 'e3', active: true, status: 'denied' }
    ]
  },
  s2: {
    sessionId: 's2',
    mapping: 'agent-workspace',
    unsupported: [],
    nodes: [
      {
        id: 'session:s2',
        type: 'session',
        label: 'Data model',
        detail: 'waiting',
        status: 'waiting',
        at: BASE - 300000,
        meta: { agent: 'codex', terminal: 'term-b', mapping: 'agent-workspace' }
      },
      {
        id: 'f1',
        type: 'prompt',
        label: 'Prompt',
        detail: null,
        status: 'ok',
        at: BASE - 290000,
        meta: { agent: 'codex', terminal: 'term-b' }
      },
      {
        id: 'f2',
        type: 'waiting',
        label: 'Approval wait',
        detail: null,
        status: 'waiting',
        at: BASE - 240000,
        meta: { agent: 'codex', terminal: 'term-b' }
      }
    ],
    edges: [
      { from: 'session:s2', to: 'f1', active: false, status: 'ok' },
      { from: 'f1', to: 'f2', active: true, status: 'waiting' }
    ]
  }
}

function topologyPrefix(sessionId, cursor) {
  const topology = TOPOLOGY[sessionId]
  if (!topology) return { nodes: [], edges: [] }
  const sessionNode = topology.nodes[0]
  const events = TIMELINE.filter(
    (event) => event.sessionId === sessionId && event.at <= cursor
  )
  const nodes = [sessionNode]
  const edges = []
  let previous = sessionNode.id
  for (const event of events) {
    const node = topology.nodes.find((item) => item.id === event.id)
    if (!node) continue
    nodes.push(node)
    edges.push({
      from: previous,
      to: node.id,
      active: false,
      status: event.status
    })
    previous = node.id
  }
  if (edges.length) edges[edges.length - 1].active = true
  return { nodes, edges }
}

function stubModel() {
  return {
    stats: {
      sessions: 3,
      working: 1,
      done: 1,
      waiting: 1,
      toolCalls: 4,
      auditEvents: 3,
      riskEvents: 1,
      deniedEvents: 0,
      dropped: 0
    },
    sessions: SESSIONS,
    timeline: TIMELINE.slice(),
    rawTimeline: RAW_TIMELINE.slice(),
    coverage: {
      exactSessionLink: false,
      filePaths: false,
      subAgents: false,
      replayHistory: false,
      notes: [
        'Audit and phase events carry no real session id; sessions link by terminal hash then agent + workspace.'
      ]
    }
  }
}

function stubOps(model) {
  return {
    buildModel: () => model,
    topologyFor: (value, sessionId) => TOPOLOGY[sessionId] || { nodes: [], edges: [] },
    timelineFor: (value, sessionId) =>
      (Array.isArray(model.timeline) ? model.timeline : []).filter(
        (event) => event.sessionId === sessionId
      ),
    replayAt: (value, sessionId, cursor) => ({
      session: model.sessions.find((session) => session.id === sessionId) || null,
      topology: topologyPrefix(sessionId, cursor),
      timeline: model.timeline.filter(
        (event) => event.sessionId === sessionId && event.at <= cursor
      ),
      cursor
    })
  }
}

function payload() {
  return {
    agents: null,
    phases: null,
    audit: {
      events: [
        {
          at: BASE - 20000,
          terminal: 'term-a',
          agent: 'claude',
          ws: '/w/orca',
          tool: 'Bash',
          rule: 'R1',
          decision: 'observe',
          summary: 'rm -rf build'
        }
      ]
    },
    guard: {
      settings: {
        guardMode: 'audit',
        guardShell: true,
        guardSecrets: true,
        terminalGuard: false
      },
      coverage: {
        denyAgents: ['claude'],
        observeOnlyAgents: true,
        sshWslHooked: false,
        manualInputHooked: false,
        nativeApprovals: false
      }
    }
  }
}

function setup(options = {}) {
  const dom = new JSDOM(
    '<!doctype html><html><body><section id="view-guard"><div id="guardCenter"></div></section></body></html>',
    { runScripts: 'outside-only', pretendToBeVisual: true }
  )
  const { window } = dom
  const reduced = options.reduced === true
  window.matchMedia = (query) => ({
    matches: reduced && String(query).indexOf('reduce') >= 0,
    media: String(query),
    addEventListener() {},
    removeEventListener() {}
  })
  window.eval(paletteSource)
  window.eval(source)
  if (options.realOps) window.eval(guardOpsSource)
  const root = window.document.getElementById('guardCenter')
  const calls = { select: [], audit: [], sessions: [], focus: [], requests: [], requestDetails: [], views: [], attribution: [] }
  let loadCount = 0
  const model = options.model || stubModel()
  const ops = options.realOps ? window.OrcaFxGuardOps : Object.prototype.hasOwnProperty.call(options, 'ops')
    ? options.ops
    : stubOps(model)
  const center = window.OrcaFxGuardCenter.create({
    root,
    window,
    document: window.document,
    ops,
    initialGraphView: options.initialGraphView,
    animationsOff: options.animationsOff !== false,
    language: () => options.language || 'zh-CN',
    now: () => BASE,
    loadOps: function () {
      loadCount += 1
      return options.loadOps ? options.loadOps() : Promise.resolve(null)
    },
    onSelectSession: (session) => calls.select.push(session && session.id),
    onOpenRequests: (session) => {
      calls.requests.push(session && (session.realSessionId || session.id))
      calls.requestDetails.push(session?.requestId)
    },
    onLoadSessionView: (session) =>
      calls.views.push(session && (session.realSessionId || session.id)),
    onLocateAudit: (ref) => calls.audit.push(ref),
    onSessions: (sessions) => calls.sessions.push(sessions),
    onAuditAttribution: (attribution) => calls.attribution.push(attribution),
    onFocusAudit: () => calls.focus.push(true)
  })
  return { dom, window, root, center, calls, model, ops, loadCount: () => loadCount }
}

function click(window, node) {
  node.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
}

function text(root, selector) {
  const node = root.querySelector(selector)
  return node ? node.textContent.trim() : null
}

test('only the graph background captures the pointer for panning', (t) => {
  const { dom, root, window, center } = setup({ initialGraphView: 'session' })
  t.after(() => dom.window.close())
  center.render(payload())
  const svg = root.querySelector('[data-gc="svg"]')
  const captures = []
  svg.setPointerCapture = (id) => captures.push(id)
  const pointerDown = (target, id) => {
    const event = new window.MouseEvent('pointerdown', { bubbles: true })
    Object.defineProperty(event, 'pointerId', { value: id })
    target.dispatchEvent(event)
  }

  pointerDown(root.querySelector('[data-gc-action="zoom-in"]'), 1)
  pointerDown(root.querySelector('[data-gc-action="replay-play"]'), 2)
  pointerDown(root.querySelector('[data-node-id]'), 3)
  pointerDown(svg, 4)
  assert.deepEqual(captures, [4])
})

test('renders eight global metrics from the model, not from invented values', () => {
  const { root, center } = setup()
  const result = center.render(payload())
  assert.equal(result.active, true)
  const metrics = [...root.querySelectorAll('.gc-metric')]
  assert.deepEqual(
    metrics.map((node) => node.dataset.metric),
    ['working', 'done', 'risk', 'auditEvents', 'sessions', 'waiting', 'toolCalls', 'dropped']
  )
  assert.deepEqual(
    metrics.map((node) => node.querySelector('.gc-metric__value').textContent),
    ['1', '1', '1', '3', '3', '1', '4', '0']
  )
  assert.equal(root.querySelector('#guardSummary'), root.querySelector('[data-gc="metrics"]'))
})

test('robot cards publish the shared agent accent and keep state separate', () => {
  const { root, window, center } = setup()
  center.render(payload())
  const palette = window.OrcaFxAgentPalette
  assert.ok(palette, 'the panel palette is loaded')

  const claude = root.querySelector('.gc-robot[data-session-id="s1"]')
  const codex = root.querySelector('.gc-robot[data-session-id="s2"]')
  assert.equal(claude.dataset.agent, 'claude')
  assert.equal(claude.dataset.agentKey, 'claude')
  assert.equal(claude.dataset.agentKnown, 'true')
  assert.equal(claude.style.getPropertyValue('--agent-accent'), palette.colorFor('claude', 'dark'))
  assert.equal(
    claude.style.getPropertyValue('--agent-accent-soft'),
    palette.softFor('claude', 'dark')
  )
  // The older guard variable stays in step; no second colour map is consulted.
  assert.equal(
    claude.style.getPropertyValue('--gc-agent-accent'),
    palette.colorFor('claude', 'dark')
  )

  assert.equal(codex.dataset.agent, 'codex')
  assert.equal(codex.style.getPropertyValue('--agent-accent'), palette.colorFor('codex', 'dark'))
  assert.notEqual(
    claude.style.getPropertyValue('--agent-accent'),
    codex.style.getPropertyValue('--agent-accent')
  )

  // State is its own attribute/colour, never the agent accent.
  assert.equal(claude.dataset.state, 'working')
  assert.equal(codex.dataset.state, 'waiting')
  assert.match(css, /\.gc-robot__agent\s*\{[^}]*var\(--agent-accent/)
})

test('renders one industrial robot card per real session with search and state filters', () => {
  const { root, center } = setup()
  center.render(payload())
  const cards = [...root.querySelectorAll('.gc-robot')]
  assert.equal(cards.length, 3)
  assert.deepEqual(
    cards.map((card) => card.dataset.sessionId),
    ['s1', 's2', 's3']
  )
  const first = cards[0]
  assert.match(first.textContent, /claude/)
  assert.match(first.textContent, /Guard center UI/)
  assert.match(first.textContent, /orca\/guard-center/)
  assert.match(first.textContent, /Edit guard-center\.js/)
  assert.equal(first.dataset.state, 'working')
  assert.match(first.querySelector('.gc-robot__svg').outerHTML, /gc-eye/)

  const search = root.querySelector('[data-gc="search"]')
  search.value = 'docs'
  search.dispatchEvent(new root.ownerDocument.defaultView.Event('input', { bubbles: true }))
  assert.equal(root.querySelectorAll('.gc-robot').length, 1)
  assert.equal(root.querySelector('.gc-robot').dataset.sessionId, 's3')

  search.value = ''
  search.dispatchEvent(new root.ownerDocument.defaultView.Event('input', { bubbles: true }))
  const waiting = root.querySelector('.gc-metric[data-metric="waiting"]')
  click(root.ownerDocument.defaultView, waiting)
  assert.equal(root.querySelectorAll('.gc-robot').length, 1)
  assert.equal(root.querySelector('.gc-robot').dataset.sessionId, 's2')
  assert.equal(waiting.getAttribute('aria-pressed'), 'true')
  click(root.ownerDocument.defaultView, waiting)
  assert.equal(root.querySelectorAll('.gc-robot').length, 3)
})

test('selecting a session updates the command center, safety and timeline', () => {
  const { root, window, center, calls } = setup()
  center.render(payload())
  const first = root.querySelector('.gc-robot[data-session-id="s1"]')
  assert.ok(first.classList.contains('is-selected'))
  assert.equal(text(root, '[data-gc="command-title"]'), '正在查看 · Guard center UI')
  assert.equal(root.querySelectorAll('.gc-step').length, 3)
  assert.equal(root.querySelectorAll('.gc-node').length, 4)

  click(window, root.querySelector('.gc-robot[data-session-id="s2"]'))
  assert.deepEqual(calls.select, ['s2'])
  assert.ok(root.querySelector('.gc-robot[data-session-id="s2"]').classList.contains('is-selected'))
  assert.equal(text(root, '[data-gc="command-title"]'), '正在查看 · Data model')
  assert.equal(root.querySelectorAll('.gc-step').length, 2)
  assert.equal(root.querySelectorAll('.gc-node').length, 3)
  assert.equal(root.querySelector('#guardModeBanner').dataset.mode, 'audit')
  assert.match(text(root, '#guardModeBanner'), /仅审计/)
  assert.equal(
    root.querySelector('#guardAttention').children.length,
    3,
    'the global attention list keeps denials and risks from other sessions'
  )
})

test('clicking a topology node shows its real event and locates the audit record', () => {
  const { root, window, center, calls } = setup()
  center.render(payload())
  const node = root.querySelector('[data-node-id="e2"]')
  assert.ok(node)
  click(window, node)
  assert.equal(root.querySelector('[data-node-id="e2"]').classList.contains('is-selected'), true)
  assert.equal(center.getState().selectedNodeId, 'e2')
  assert.equal(center.getState().replayIndex, 1)
  assert.equal(root.querySelector('.gc-step.is-current').dataset.timelineIndex, '1')
  const detail = root.querySelector('[data-gc="node-detail"]')
  assert.match(detail.textContent, /Read file/)
  assert.match(detail.textContent, /read/)
  assert.match(detail.textContent, /claude/)
  const locate = detail.querySelector('[data-gc-action="locate-audit"]')
  assert.ok(locate)
  click(window, locate)
  assert.equal(calls.audit.length, 1)
  assert.equal(calls.audit[0].auditKey, 'k2')
})

test('the live topology links real sessions to Orca and opens a real session trace', () => {
  const { root, window, center } = setup({ initialGraphView: 'overview' })
  const canvas = root.querySelector('[data-gc="canvas"]')
  Object.defineProperty(canvas, 'clientWidth', { value: 800 })
  center.render(payload())
  assert.equal(canvas.dataset.graphView, 'overview')
  assert.equal(root.querySelectorAll('.gc-node[data-kind="hub"]').length, 1)
  assert.equal(root.querySelectorAll('.gc-node[data-kind="agent"]').length, 3)
  assert.equal(root.querySelector('[data-gc="svg"]').getAttribute('viewBox'), '0 0 830 360')
  const session = root.querySelector('.gc-node[data-kind="agent"][data-open-session="s2"]')
  session.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  assert.equal(canvas.dataset.graphView, 'session')
  assert.equal(center.getState().selectedId, 's2')
  click(window, root.querySelector('[data-gc-action="graph-overview"]'))
  assert.equal(canvas.dataset.graphView, 'overview')
})

test('Guard follows tab titles, keeps a manually inspected focus-only chat, and resumes in one click', () => {
  const { root, window, center } = setup({ realOps: true })
  const render = (id, title) => center.render({ agents: [], focus: { available: !!id, sessionId: id, title, workspaceId: 'ws' } })
  const foreground = '[data-gc="foreground"]'
  const trace = '.gc-node[data-kind="session"] .gc-node__label'
  render('session-a', 'Chat A')
  assert.equal(text(root, foreground), '前台会话 · Chat A')
  assert.equal(text(root, trace), 'Chat A')
  render('session-b', 'Chat B')
  assert.equal(text(root, trace), 'Chat B')
  assert.equal(center.getState().selectedId, 'session-b')
  click(window, root.querySelector('.gc-robot[data-session-id="session-b"]'))
  render('session-a', 'Chat A')
  assert.equal(text(root, foreground), '前台会话 · Chat A')
  assert.equal(text(root, trace), 'Chat B')
  assert.equal(center.getState().selectedId, 'session-b')
  const follow = root.querySelector('[data-gc-action="follow-foreground"]')
  assert.equal(follow.getAttribute('aria-pressed'), 'false')
  click(window, follow)
  assert.equal(center.getState().selectedId, 'session-a')
  assert.equal(text(root, trace), 'Chat A')
  assert.equal(follow.getAttribute('aria-pressed'), 'true')
  render(null, null)
  assert.equal(text(root, foreground), '无法确定前台会话')
})

test('unnamed topology sessions use readable labels and requests open their own records', () => {
  const model = stubModel()
  model.sessions = model.sessions.map((session, index) => index === 0
    ? { ...session, title: null, agent: null, focus: true }
    : session)
  const ops = stubOps(model)
  const topologyFor = ops.topologyFor
  ops.topologyFor = (value, id) => id === 's1'
    ? {
        nodes: [
          { id: 'session:s1', type: 'session', label: '8a305a37' },
          { id: 'request:s1:record-1', type: 'request', label: 'model', meta: { requestId: 'record-1' } }
        ],
        edges: [{ from: 'session:s1', to: 'request:s1:record-1' }]
      }
    : topologyFor(value, id)
  const { root, window, center, calls } = setup({ model, ops, initialGraphView: 'overview' })
  center.render(payload())
  assert.equal(root.querySelector('[data-open-session="s1"] .gc-node__label').textContent, '未命名会话 1')
  click(window, root.querySelector('[data-open-request="record-1"]'))
  assert.deepEqual(calls.requests, ['session-s1'])
  assert.deepEqual(calls.requestDetails, ['record-1'])
})

test('the wheel scrolls the panel unless Ctrl is held over the topology', () => {
  const { root, window, center } = setup()
  center.render(payload())
  const svg = root.querySelector('[data-gc="svg"]')
  const viewport = root.querySelector('[data-gc="viewport"]')
  const before = viewport.getAttribute('transform')
  const wheel = (target, ctrlKey = false) =>
    target.dispatchEvent(new window.WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      deltaY: -120,
      ctrlKey
    }))

  assert.equal(wheel(svg), true)
  assert.equal(wheel(root.querySelector('[data-gc="node-detail"]'), true), true)
  assert.equal(viewport.getAttribute('transform'), before)
  assert.equal(wheel(svg, true), false)
  assert.notEqual(viewport.getAttribute('transform'), before)
})

test('replay walks only loaded events and states when history is truncated', () => {
  const { root, window, center } = setup()
  center.render(payload())
  const scrub = root.querySelector('[data-gc="scrub"]')
  assert.equal(scrub.max, '2')
  assert.equal(scrub.value, '2')
  assert.equal(text(root, '[data-gc="replay-pos"]'), '3 / 3')
  const history = root.querySelector('[data-gc="history-note"]')
  assert.equal(history.hidden, false)
  assert.match(history.textContent, /更早的历史/)

  click(window, root.querySelector('[data-gc-action="replay-prev"]'))
  assert.equal(center.getState().replayIndex, 1)
  assert.equal(text(root, '[data-gc="replay-pos"]'), '2 / 3')
  click(window, root.querySelector('[data-gc-action="replay-next"]'))
  assert.equal(center.getState().replayIndex, 2)
  click(window, root.querySelector('[data-gc-action="replay-prev"]'))
  click(window, root.querySelector('[data-gc-action="replay-prev"]'))
  assert.equal(center.getState().replayIndex, 0)

  scrub.value = '1'
  scrub.dispatchEvent(new window.Event('input', { bubbles: true }))
  assert.equal(center.getState().replayIndex, 1)

  click(window, root.querySelector('[data-gc-action="replay-live"]'))
  assert.equal(center.getState().replayIndex, 2)
  assert.equal(root.querySelector('.gc-step.is-current').dataset.timelineIndex, '2')
})

test('an unavailable data layer is explicit and fabricates nothing', async () => {
  const { root, center, loadCount } = setup({ ops: null, loadOps: () => Promise.resolve(null) })
  const first = center.render(payload())
  assert.equal(first.active, false)
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.match(text(root, '[data-gc="unavailable-title"]'), /数据层不可用/)
  const metricsHost = root.querySelector('[data-gc="metrics"]')
  assert.ok(!metricsHost || metricsHost.hidden === true)
  assert.equal(root.querySelectorAll('.gc-robot').length, 0)
  assert.equal(root.querySelectorAll('.gc-node').length, 0)
  assert.equal(root.querySelectorAll('.gc-step').length, 0)
  assert.equal(loadCount(), 1)
})

test('a model with no sessions or topology shows honest empty states', () => {
  const empty = {
    stats: { sessions: 0, working: 0, done: 0, waiting: 0, toolCalls: 0, auditEvents: 0, riskEvents: 0, deniedEvents: 0, dropped: 0 },
    sessions: [],
    timeline: [],
    rawTimeline: [],
    coverage: { exactSessionLink: false, replayHistory: false, notes: [] }
  }
  const { root, center } = setup({ model: empty, ops: stubOps(empty) })
  center.render({ audit: { events: [] }, guard: null })
  assert.match(text(root, '[data-gc="robots"]'), /没有可见的 Agent 会话/)
  assert.match(text(root, '[data-gc="topology-empty"]'), /没有真实的拓扑节点/)
  assert.match(text(root, '[data-gc="timeline-track"]'), /没有可回放的已加载事件/)
  assert.equal(root.querySelectorAll('.gc-step').length, 0)
  assert.equal(root.querySelector('[data-gc-action="replay-play"]').disabled, true)
  assert.equal(root.querySelector('[data-gc-action="zoom-in"]').disabled, true)
})

test('reduced motion and the animations switch stop decorative loops', () => {
  const { root, window, center } = setup({ reduced: true, animationsOff: false })
  center.render(payload())
  assert.equal(root.dataset.reduced, 'true')
  assert.equal(root.dataset.animations, 'on')
  const toggle = root.querySelector('[data-gc-action="animations"]')
  assert.equal(toggle.getAttribute('aria-pressed'), 'false')
  click(window, toggle)
  assert.equal(root.dataset.animations, 'off')
  assert.equal(toggle.getAttribute('aria-pressed'), 'true')
  assert.match(toggle.textContent, /开启动效/)
  assert.equal(center.getState().animationsOff, true)
})

test('metric counters settle on the real value without animation', async () => {
  const { root, center } = setup({ animationsOff: false, reduced: false })
  center.render(payload())
  await new Promise((resolve) => setTimeout(resolve, 520))
  const values = [...root.querySelectorAll('.gc-metric__value')].map((node) => node.textContent)
  assert.deepEqual(values, ['1', '1', '1', '3', '3', '1', '4', '0'])
})

test('the panel wires the center, agents.list and the audit session filter', () => {
  assert.match(html, /<script src="guard-center\.js"><\/script>/)
  assert.match(html, /id="guardCenter"/)
  assert.match(html, /id="auditSession"/)
  assert.match(html, /id="auditWorkspace"/)
  assert.match(html, /id="auditCollapse"/)
  assert.match(html, /call\('agents\.list'/)
  assert.match(html, /state\.guard\.filters\.session =/)
  assert.match(html, /function renderGuardCenter\(\)/)
  assert.match(html, /window\.OrcaFxGuardCenter/)
  assert.match(html, /onSessions: \(sessions\)/)
  assert.match(html, /onLocateAudit: \(ref\) => locateAudit\(ref\)/)
  assert.match(html, /guardSession: '会话'/)
  assert.match(html, /guardCollapse: '折叠'/)
  assert.match(html, /guardExpand: '展开'/)
  assert.match(html, /guardExpand: 'Expand'/)
  assert.match(html, /is-center-active/)
})

test('the guard center styles cover states, motion and reduced motion', () => {
  for (const token of [
    '.gc-metrics',
    '.gc-robot',
    '.gc-canvas',
    '.gc-node',
    '.gc-edge',
    '.gc-edge--spark',
    '.gc-mode',
    '.gc-timeline',
    '.gc-root [hidden]',
    '.gc-root[data-animations="off"]',
    '.gc-root[data-paused="true"]'
  ]) {
    assert.ok(css.includes(token), `visual.css defines ${token}`)
  }
  for (const state of ['working', 'waiting', 'done', 'blocked', 'error', 'offline']) {
    assert.ok(css.includes(`.gc-robot[data-state="${state}"]`), `robot state ${state} is styled`)
  }
  for (const state of ['risk', 'future']) {
    assert.ok(css.includes(`.gc-node[data-state="${state}"]`), `node state ${state} is styled`)
  }
  for (const name of [
    'gc-breath',
    'gc-eye-flow',
    'gc-scan',
    'gc-wait-pulse',
    'gc-done-glow',
    'gc-error-flicker',
    'gc-shield-pulse',
    'gc-flow',
    'gc-node-pulse'
  ]) {
    assert.match(css, new RegExp(`@keyframes ${name}\\b`), `keyframes ${name}`)
  }
  assert.match(
    css,
    /@media \(prefers-reduced-motion: reduce\) \{\s*\.gc-root \*/,
    'the guard center has its own reduced-motion block'
  )
  assert.match(css, /animation:\s*none !important/)
})

test('run health shows the real mode and a proportional session track', () => {
  const { root, center } = setup()
  center.render(payload())
  const health = root.querySelector('[data-gc="health"]')
  assert.ok(health, 'health strip is present')
  assert.equal(health.dataset.mode, 'audit')
  assert.match(text(root, '[data-gc="health-mode"]'), /仅审计|Audit/i)
  const segments = [...root.querySelectorAll('.gc-health__seg')]
  assert.deepEqual(
    segments.map((node) => node.dataset.state),
    ['working', 'waiting', 'done']
  )
  assert.match(health.getAttribute('aria-label'), /执行中|working/i)
})

test('a real selected session can drill into its Requests without inventing an id', () => {
  const { root, window, center, calls } = setup()
  center.render(payload())
  const open = root.querySelector(
    '.gc-session-actions [data-gc-action="open-requests"]'
  )
  assert.ok(open, 'the action is offered for a real session id')
  click(window, open)
  assert.deepEqual(calls.requests, ['session-s1'])

  // Attention rows expose the same action and a session locator.
  const attention = root.querySelector('[data-gc="attention"]')
  const select = [...attention.querySelectorAll('[data-gc-action="select-session"]')].find(
    (node) => node.dataset.sessionId === 's1'
  )
  assert.ok(select, 'an attention event with a session can be located')
  click(window, select)
  assert.deepEqual(calls.select, ['s1'])
})

test('a session without a real id does not offer Requests', () => {
  const model = stubModel()
  model.sessions = [
    { ...SESSIONS[0], realSessionId: null, meta: { idSource: 'terminalHash' } }
  ]
  const { root, center } = setup({ model })
  center.render(payload())
  assert.equal(
    root.querySelector('.gc-session-actions [data-gc-action="open-requests"]'),
    null
  )
})

test('global health counts a deny from a non-selected session and keeps its audit link', () => {
  const model = stubModel()
  model.rawTimeline = [
    ...RAW_TIMELINE,
    {
      id: 'deny-other',
      sessionId: 's2',
      at: BASE - 1000,
      phase: 'guard-deny',
      status: 'denied',
      label: 'Denied in another session',
      tool: 'Bash',
      rule: 'R1',
      decision: 'deny',
      terminal: 'term-b'
    }
  ]
  const payloadValue = payload()
  payloadValue.audit.events = [
    ...payloadValue.audit.events,
    {
      at: BASE - 1000,
      terminal: 'term-b',
      agent: 'codex',
      ws: '/w/orca',
      tool: 'Bash',
      rule: 'R1',
      decision: 'deny',
      summary: 'denied elsewhere'
    }
  ]
  const { root, window, center, calls } = setup({ model })
  center.render(payloadValue)
  const health = root.querySelector('[data-gc="health"]')
  assert.equal(health.dataset.tone, 'attention')
  assert.match(text(root, '[data-gc="health-count"]'), /需关注|need attention/i)
  // The selected session is s1; the other session's denial is still visible.
  assert.match(text(root, '[data-gc="attention-scope"]'), /全局|global/i)
  const locate = root.querySelector('[data-gc="attention"] [data-gc-action="locate-audit"]')
  assert.ok(locate, 'a global denial keeps its audit navigation')
  click(window, locate)
  assert.ok(calls.audit.length >= 1)
})

test('unavailable or partial audit is unknown, never healthy', () => {
  const empty = stubModel()
  empty.rawTimeline = []
  empty.timeline = []
  const unavailable = payload()
  unavailable.audit = { available: false, error: 'read failed', events: [] }
  const first = setup({ model: empty })
  first.center.render(unavailable)
  assert.equal(
    first.root.querySelector('[data-gc="health"]').dataset.tone,
    'unknown'
  )
  assert.match(text(first.root, '[data-gc="health-count"]'), /审计不可用|Audit unavailable/i)

  const partial = payload()
  partial.audit = {
    available: true,
    limit: 1,
    events: [{ at: BASE, tool: 'Read', decision: 'allow' }]
  }
  const second = setup({ model: empty })
  second.center.render(partial)
  assert.equal(
    second.root.querySelector('[data-gc="health"]').dataset.tone,
    'unknown'
  )
  assert.match(text(second.root, '[data-gc="health-count"]'), /上限|limit/i)
})

test('global health counts every loaded deny/error while the list stays capped', () => {
  const model = stubModel()
  model.timeline = []
  model.rawTimeline = Array.from({ length: 10 }, (_, index) => ({
    id: `global-deny-${index}`,
    sessionId: 's1',
    at: BASE - 10_000 - index,
    phase: 'guard-deny',
    status: 'denied',
    label: `Denied ${index}`,
    tool: 'Bash',
    rule: 'R1',
    decision: 'deny',
    terminal: 'term-a'
  }))
  const { root, center } = setup({ model })
  center.render(payload())
  assert.match(text(root, '[data-gc="health-count"]'), /10 项需关注|10 need attention/i)
  assert.equal(
    root.querySelector('[data-gc="attention"]').children.length,
    6,
    'the visible list keeps its own cap'
  )
})

test('raw audit fallback never borrows the selected session id for another session', () => {
  const model = stubModel()
  model.timeline = null
  model.rawTimeline = null
  const payloadValue = payload()
  payloadValue.audit.events = [
    {
      at: BASE - 1000,
      terminal: 'term-b',
      agent: 'codex',
      ws: '/w/orca',
      tool: 'Bash',
      rule: 'R1',
      decision: 'deny',
      summary: 'other session'
    },
    {
      at: BASE - 2000,
      tool: 'Bash',
      rule: 'R1',
      decision: 'deny',
      summary: 'unmapped'
    }
  ]
  const { root, center } = setup({ model })
  center.render(payloadValue)
  const attention = root.querySelector('[data-gc="attention"]')
  const sessionIds = [...attention.querySelectorAll('[data-session-id]')].map(
    (node) => node.dataset.sessionId
  )
  assert.ok(!sessionIds.includes('s1'), 'the selected session is not fabricated')
  assert.ok(sessionIds.includes('s2'), 'terminal hash links to the real session')
  assert.equal(
    attention.querySelectorAll('[data-gc-action="locate-audit"]').length,
    2,
    'every audit row keeps an audit link, mapped or not'
  )
})

test('a blank attention event falls back to a localized label without the mounted lang helper', () => {
  const model = stubModel()
  model.timeline = null
  model.rawTimeline = [
    { id: 'blank-error', sessionId: 's1', at: BASE - 5000, status: 'error' }
  ]
  const { root, center } = setup({ model, language: 'en' })
  assert.doesNotThrow(() => center.render(payload()))
  const attention = root.querySelector('[data-gc="attention"]')
  assert.match(attention.textContent, /risk/i)
})

test('the focused session is selected, manual choice sticks, and A -> B -> A reloads A', () => {
  const model = stubModel()
  model.sessions = [
    ...SESSIONS,
    {
      id: 'focus-1',
      realSessionId: 'focus-1',
      agent: null,
      title: null,
      state: null,
      stateStartedAt: BASE,
      workspaceId: 'ws-focus',
      workspaceName: 'orca/fx',
      terminal: null,
      requestView: false
    }
  ]
  const focusPayload = () => ({
    ...payload(),
    focus: { available: true, sessionId: 'focus-1', workspaceId: 'ws-focus' },
    sessionView: { sessionId: 'focus-1', available: true, turns: 2 }
  })
  const { root, window, center, calls } = setup({ model })
  center.render(focusPayload())
  assert.equal(center.getState().selectedId, 'focus-1')
  assert.deepEqual(calls.views, [], 'the stored view already covers the focused session')

  click(window, root.querySelector('[data-session-id="s2"]'))
  assert.equal(center.getState().selectedId, 's2')
  assert.deepEqual(calls.views, ['session-s2'])
  // A later focus refresh must not steal the manual selection.
  center.render(focusPayload())
  assert.equal(center.getState().selectedId, 's2')

  // Stored view is now B; going back to A must request A again.
  center.render({ ...focusPayload(), sessionView: { sessionId: 's2', available: true, turns: 1 } })
  click(window, root.querySelector('[data-session-id="s1"]'))
  assert.equal(center.getState().selectedId, 's1')
  assert.deepEqual(calls.views, ['session-s2', 'session-s1'])
})

test('request fallback failures are not Guard risk or exact-event coverage', () => {
  const model = stubModel()
  const failing = {
    ...model,
    sessions: [
      {
        ...SESSIONS[0],
        requestFallback: true,
        requestTurns: 2,
        requestView: true,
        eventCount: 2,
        toolCount: 0
      }
    ],
    rawTimeline: [
      {
        id: 'request:err',
        kind: 'request',
        status: 'error',
        meta: { source: 'request' },
        sessionId: 's1',
        at: BASE - 1000,
        label: 'claude-sonnet'
      }
    ],
    timeline: []
  }
  const { root, center } = setup({ model: failing })
  const view = payload()
  view.audit.events = []
  center.render(view)
  assert.equal(root.querySelector('[data-gc="health"]').dataset.tone, 'clear')
  assert.match(text(root, '[data-gc="source-state"]'), /请求记录|Request records/i)
})

test('a failed session-view request shows a request-level retry, not Guard risk', () => {
  const model = stubModel()
  model.rawTimeline = []
  model.timeline = []
  const { root, center } = setup({ model })
  const view = payload()
  view.sessionViewError = 'permission denied'
  view.sessionViewSessionId = 's1'
  view.audit.events = []
  center.render(view)
  assert.equal(root.querySelector('[data-gc="health"]').dataset.tone, 'clear')
  assert.match(text(root, '[data-gc="source-state"]'), /不可用|unavailable/i)
  const retry = root.querySelector('[data-gc-action="load-session-view"]')
  assert.ok(retry, 'a retry entry is offered for the real session')
})

// ---------------------------------------------------------------------------
// Refresh while replaying, and audit attribution to the panel.
// ---------------------------------------------------------------------------

test('a refresh keeps the replay event and playing state when it still exists', () => {
  const model = stubModel()
  const { root, window, center } = setup({ model })
  center.render(payload())
  assert.equal(center.getState().replayEventId, 'e3')

  click(window, root.querySelector('[data-gc-action="replay-prev"]'))
  assert.equal(center.getState().replayIndex, 1)
  assert.equal(center.getState().replayEventId, 'e2')
  click(window, root.querySelector('[data-gc-action="replay-play"]'))
  assert.equal(center.getState().playing, true)
  assert.equal(center.getState().timerActive, true)

  // An older event arriving at the front shifts the array but not the target.
  model.timeline.unshift({
    id: 'e0',
    sessionId: 's1',
    at: BASE - 150000,
    phase: 'prompt',
    status: 'ok',
    label: 'Older prompt',
    terminal: 'term-a'
  })
  center.render(payload())
  const state = center.getState()
  assert.equal(state.replayEventId, 'e2')
  assert.equal(state.replayIndex, 2, 'the cursor follows the event, not the old index')
  assert.equal(state.playing, true)
  assert.equal(state.timerActive, true)
  assert.equal(state.followLive, false)
  assert.equal(root.querySelector('.gc-step.is-current').dataset.timelineIndex, '2')

  // Removing an event before the target shifts it again but keeps the cursor.
  model.timeline.shift()
  center.render(payload())
  assert.equal(center.getState().replayEventId, 'e2')
  assert.equal(center.getState().replayIndex, 1)
  assert.equal(center.getState().playing, true)
  assert.equal(center.getState().timerActive, true)
  center.destroy()
  assert.equal(center.getState().timerActive, false, 'destroy clears the replay timer')
})

test('starting replay keeps the inspected session when the foreground changes', () => {
  const { root, window, center } = setup()
  const render = (sessionId) => center.render({ ...payload(), focus: { available: true, sessionId } })
  render('session-s1')
  click(window, root.querySelector('[data-gc-action="replay-prev"]'))
  click(window, root.querySelector('[data-gc-action="replay-play"]'))
  render('session-s2')
  assert.equal(text(root, '[data-gc="foreground"]'), '前台会话 · Data model')
  assert.equal(center.getState().selectedId, 's1')
  assert.equal(center.getState().replayEventId, 'e2')
  assert.equal(center.getState().playing, true)
  click(window, root.querySelector('[data-gc-action="follow-foreground"]'))
  assert.equal(center.getState().selectedId, 's2')
  assert.equal(center.getState().replayEventId, 'f2')
  assert.equal(center.getState().playing, false)
  center.destroy()
})

test('a live refresh follows the newest event, and a vanished cursor falls back to live', () => {
  const model = stubModel()
  const { root, window, center } = setup({ model })
  center.render(payload())
  assert.equal(center.getState().followLive, true)

  model.timeline.push({
    id: 'e4',
    sessionId: 's1',
    at: BASE - 10000,
    phase: 'tool',
    status: 'working',
    label: 'New tool call',
    terminal: 'term-a'
  })
  center.render(payload())
  assert.equal(center.getState().replayEventId, 'e4')
  assert.equal(center.getState().replayIndex, 3)
  assert.equal(center.getState().followLive, true)

  // Walk back to e2 and play, then remove that very event from the history.
  click(window, root.querySelector('[data-gc-action="replay-prev"]'))
  click(window, root.querySelector('[data-gc-action="replay-prev"]'))
  assert.equal(center.getState().replayEventId, 'e2')
  click(window, root.querySelector('[data-gc-action="replay-play"]'))
  assert.equal(center.getState().playing, true)

  model.timeline = model.timeline.filter((event) => event.id !== 'e2')
  center.render(payload())
  const state = center.getState()
  assert.equal(state.replayEventId, 'e4')
  assert.equal(state.followLive, true, 'a vanished cursor falls back to the newest event')
  assert.equal(state.playing, false, 'the old interval is not left running')
  assert.equal(state.timerActive, false)
  center.destroy()
})

test('switching sessions while replaying stops playback and starts live', () => {
  const model = stubModel()
  const { root, window, center } = setup({ model })
  center.render(payload())
  click(window, root.querySelector('[data-gc-action="replay-prev"]'))
  click(window, root.querySelector('[data-gc-action="replay-play"]'))
  assert.equal(center.getState().playing, true)

  click(window, root.querySelector('[data-session-id="s2"]'))
  const state = center.getState()
  assert.equal(state.timelineSessionId, 's2')
  assert.equal(state.replayEventId, 'f2')
  assert.equal(state.replayIndex, 1)
  assert.equal(state.followLive, true)
  assert.equal(state.playing, false)
  assert.equal(state.timerActive, false)
  assert.equal(root.querySelector('.gc-step.is-current').dataset.timelineIndex, '1')
  center.destroy()
})

test('the center hands the panel exact raw-audit links for the audit array', () => {
  const model = stubModel()
  const base = stubOps(model)
  const ops = {
    ...base,
    auditAttribution: (value) => ({ 'audit:0': value.sessions[0].id })
  }
  const { center, calls } = setup({ model, ops })
  const input = payload()
  center.render(input)
  const attribution = calls.attribution.at(-1)
  assert.ok(attribution, 'the panel receives an attribution payload')
  assert.equal(attribution.events, input.audit.events, 'links describe this exact array')
  assert.deepEqual(attribution.links, { 'audit:0': 's1' })

  // A data layer that cannot run must clear the previous links, not reuse them.
  ops.auditAttribution = undefined
  center.render(input)
  assert.equal(calls.attribution.at(-1), null)
})

test('a refresh right after play from live keeps the pending start and its timer', async () => {
  const model = stubModel()
  const { root, window, center } = setup({ model })
  center.render(payload())

  let sets = 0
  let clears = 0
  const realSet = window.setInterval
  const realClear = window.clearInterval
  window.setInterval = function (...args) {
    sets += 1
    return realSet.apply(this, args)
  }
  window.clearInterval = function (...args) {
    clears += 1
    return realClear.apply(this, args)
  }

  try {
    click(window, root.querySelector('[data-gc-action="replay-play"]'))
    const started = center.getState()
    assert.equal(started.replayIndex, -1, 'the first tick has not run yet')
    assert.equal(started.replayPending, true)
    assert.equal(started.replayEventId, 'e1')
    assert.equal(started.followLive, false)
    assert.equal(sets, 1)

    // An immediate refresh must neither end playback nor reset its interval.
    center.render(payload())
    const refreshed = center.getState()
    assert.equal(refreshed.playing, true)
    assert.equal(refreshed.timerActive, true)
    assert.equal(refreshed.replayPending, false)
    assert.equal(refreshed.replayIndex, 0, 'the pending first step is materialized')
    assert.equal(refreshed.replayEventId, 'e1')
    assert.equal(sets, 1, 'the active interval is reused, not recreated')
    assert.equal(clears, 0, 'the active interval is not cleared')

    await new Promise((resolve) => setTimeout(resolve, 1100))
    const advanced = center.getState()
    assert.equal(advanced.replayIndex, 1, 'the existing timer still advances the cursor')
    assert.equal(advanced.playing, true)
  } finally {
    center.destroy()
    window.setInterval = realSet
    window.clearInterval = realClear
  }
})
