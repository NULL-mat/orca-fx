import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PhaseTracker } from './phases'

test('orders prompt, tool and done phases for one terminal', () => {
  let clock = 1000
  const tracker = new PhaseTracker({ now: () => clock })
  tracker.notePrompt({ terminalId: 't1', workspaceId: 'w1', agent: 'claude', at: clock })
  clock += 10
  tracker.noteToolBefore({
    terminalId: 't1',
    workspaceId: 'w1',
    agent: 'claude',
    tool: 'Bash',
    callId: 'c1',
    at: clock
  })
  clock += 500
  const duration = tracker.noteToolAfter({
    terminalId: 't1',
    workspaceId: 'w1',
    agent: 'claude',
    tool: 'Bash',
    callId: 'c1',
    at: clock
  })
  clock += 10
  tracker.noteStatus({
    workspaceId: 'w1',
    paneKey: 't1',
    terminalId: 't1',
    state: 'done',
    receivedAt: clock,
    mainAgent: { state: 'done', outcome: 'success', stateStartedAt: clock }
  })

  assert.equal(duration, 500)
  const snapshot = tracker.snapshot()
  assert.equal(snapshot.terminals.length, 1)
  const [terminal] = snapshot.terminals
  assert.equal(terminal.workspaceId, 'w1')
  assert.equal(terminal.agent, 'claude')
  assert.equal(terminal.current, 'done')
  assert.deepEqual(
    terminal.events.map((event) => event.phase),
    ['prompt', 'tool', 'done']
  )
  // tool.after updates the open block rather than adding a duplicate step.
  assert.equal(terminal.events[1].detail, 'Bash')
  assert.equal(terminal.events[1].durationMs, 500)
  assert.equal(terminal.events[2].detail, 'success')
})

test('blocked and waiting stay distinct and are never merged', () => {
  const tracker = new PhaseTracker()
  tracker.noteStatus({
    workspaceId: 'w1',
    paneKey: 'blocked-pane',
    terminalId: 'tb',
    state: 'blocked',
    receivedAt: 10
  })
  tracker.noteStatus({
    workspaceId: 'w1',
    paneKey: 'waiting-pane',
    terminalId: 'tw',
    state: 'waiting',
    receivedAt: 20
  })

  const snapshot = tracker.snapshot()
  assert.deepEqual(
    snapshot.terminals.map((terminal) => terminal.current).sort(),
    ['blocked', 'waiting']
  )
  // Most recent activity first.
  assert.equal(snapshot.terminals[0].current, 'waiting')
})

test('a terminal without an id falls back to its workspace key', () => {
  const tracker = new PhaseTracker()
  tracker.notePrompt({ workspaceId: 'w9', agent: 'claude', at: 1 })
  tracker.noteGuardDeny({ workspaceId: 'w9', agent: 'claude', rule: 'R1', at: 2 })
  const [terminal] = tracker.snapshot().terminals
  assert.equal(terminal.current, 'guard-deny')
  assert.equal(terminal.events.at(-1)?.detail, 'R1')
  assert.match(terminal.terminal, /^[0-9a-f]{8}$/)
})

test('caps events per terminal and terminals overall', () => {
  const tracker = new PhaseTracker({ maxEventsPerTerminal: 10, maxTerminals: 2 })
  for (let index = 0; index < 20; index += 1) {
    tracker.notePrompt({ terminalId: 't1', workspaceId: null, agent: 'claude', at: index })
  }
  assert.equal(tracker.snapshot().terminals[0].events.length, 10)

  tracker.noteStatus({
    workspaceId: null,
    paneKey: 'p2',
    state: 'working',
    receivedAt: 100
  })
  tracker.noteStatus({
    workspaceId: null,
    paneKey: 'p3',
    state: 'working',
    receivedAt: 200
  })
  assert.equal(tracker.stats().terminals, 2)
  // The oldest terminal (t1) was evicted, leaving one event on each new pane.
  assert.equal(tracker.stats().events, 2)
})

test('clear drops every terminal', () => {
  const tracker = new PhaseTracker()
  tracker.notePrompt({ terminalId: 't1', workspaceId: null, agent: 'claude' })
  tracker.clear()
  assert.deepEqual(tracker.stats(), { terminals: 0, events: 0 })
})
