import { assert, test } from 'orca/testing'
import {
  buildSessionView,
  buildSnapshot,
  detectCompactions,
  mergeProviderTurns,
  mergeTurns,
  summarizeDataset,
  summarizeTurns,
  type Dataset,
  type RawTurn
} from './aggregate'

const dataset: Dataset = {
  available: true,
  dbPath: 'test.db',
  generatedAt: 0,
  sessions: 2,
  items: 4,
  workspaceCount: 2,
  turns: [
    {
      id: 'a',
      sessionId: 's1',
      turnId: 't1',
      provider: 'codex',
      model: 'gpt-6.2-sol',
      workspaceId: 'p1::C:/work/alpha',
      startedAt: 1_000,
      completedAt: 3_000,
      inputTokens: 1_000_000,
      cacheReadTokens: 0,
      cacheCreationTokens: 0,
      outputTokens: 500_000,
      state: 'completed',
      outcome: 'success'
    },
    {
      id: 'b',
      sessionId: 's2',
      turnId: 't2',
      provider: 'antigravity',
      model: 'gemini-4-neon-medium',
      workspaceId: 'p2::C:/work/beta',
      startedAt: 4_000,
      completedAt: 8_000,
      inputTokens: 2_000_000,
      cacheReadTokens: 1_000_000,
      cacheCreationTokens: 0,
      outputTokens: 1_000_000,
      state: 'completed',
      outcome: 'success'
    }
  ]
}

test('aggregates totals, cache hit rate, cost and distributions', () => {
  const snapshot = buildSnapshot(dataset, { range: 'all' })

  assert.equal(snapshot.totals.requests, 2)
  assert.equal(snapshot.totals.inputTokens, 3_000_000)
  assert.equal(snapshot.totals.cacheReadTokens, 1_000_000)
  assert.equal(snapshot.totals.outputTokens, 1_500_000)
  assert.equal(snapshot.totals.totalTokens, 5_500_000)
  assert.ok(Math.abs((snapshot.totals.cacheHitRate ?? 0) - 0.25) < 1e-9)
  assert.ok(Math.abs((snapshot.totals.avgTps ?? 0) - 250_000) < 1e-6)
  assert.ok(Math.abs((snapshot.totals.costUsd ?? 0) - 21.15) < 1e-9)

  assert.equal(snapshot.byProvider.length, 2)
  assert.equal(snapshot.byProvider[0].provider, 'antigravity')
  assert.equal(snapshot.byWorkspace[0].workspaceName, 'beta')
  assert.equal(snapshot.byDay.length, 1)
  assert.deepEqual(snapshot.options.providers, ['antigravity', 'codex'])
})

test('filters by provider, workspace and search', () => {
  assert.equal(buildSnapshot(dataset, { provider: 'codex' }).totals.requests, 1)
  assert.equal(buildSnapshot(dataset, { workspace: 'p2::C:/work/beta' }).totals.requests, 1)
  assert.equal(buildSnapshot(dataset, { search: 'alpha' }).totals.requests, 1)
  assert.equal(buildSnapshot(dataset, { range: 'today' }).totals.requests, 0)
})

test('derives sessions, turns and workspaces from the filtered turn set', () => {
  const all = buildSnapshot(dataset, {})
  assert.equal(all.sessions, 2)
  assert.equal(all.turns, 2)
  assert.equal(all.workspaceCount, 2)
  assert.equal(all.loadedTurns, 2)
  assert.equal(all.turnLimit, 5000)
  assert.equal(all.truncated, false)

  const codex = buildSnapshot(dataset, { provider: 'codex' })
  assert.equal(codex.totals.requests, 1)
  assert.equal(codex.sessions, 1)
  assert.equal(codex.turns, 1)
  assert.equal(codex.workspaceCount, 1)
  // Filter options still list every model/provider in the dataset.
  assert.deepEqual(codex.options.providers, ['antigravity', 'codex'])
})

test('computes per-model cache hit inputs from the filtered data', () => {
  const snapshot = buildSnapshot(dataset, {})
  const gemini = snapshot.byModel.find((model) => model.model === 'gemini-4-neon-medium')
  const gpt = snapshot.byModel.find((model) => model.model === 'gpt-6.2-sol')
  assert.ok(gemini)
  assert.ok(gpt)
  assert.equal(gemini.cacheReadTokens, 1_000_000)
  assert.equal(gemini.cacheBaseTokens, 3_000_000)
  assert.ok(Math.abs((gemini.cacheHitRate ?? 0) - 1 / 3) < 1e-9)
  assert.equal(gpt.cacheReadTokens, 0)
  assert.equal(gpt.cacheBaseTokens, 1_000_000)
  assert.equal(gpt.cacheHitRate, 0)
})

const speedDataset: Dataset = {
  available: true,
  dbPath: 'test.db',
  generatedAt: 0,
  sessions: 1,
  items: 3,
  workspaceCount: 1,
  journalTurns: 3,
  turnLimit: 5000,
  truncated: false,
  turns: [
    {
      id: 'a',
      sessionId: 's1',
      turnId: 't1',
      provider: 'antigravity',
      model: 'gemini-4-neon-medium',
      workspaceId: 'p1::C:/work/alpha',
      startedAt: 1_000,
      completedAt: 6_000,
      durationMs: 5_000,
      ttftMs: 1_000,
      streamingMs: 4_000,
      hasUsage: true,
      contextUsedTokens: 200_000,
      contextWindowTokens: 1_000_000,
      inputTokens: 2_000,
      cacheReadTokens: 8_000,
      cacheCreationTokens: 0,
      outputTokens: 1_000,
      state: null,
      outcome: null
    },
    {
      id: 'b',
      sessionId: 's1',
      turnId: 't2',
      provider: 'antigravity',
      model: 'gemini-4-neon-medium',
      workspaceId: 'p1::C:/work/alpha',
      startedAt: 10_000,
      completedAt: 20_000,
      durationMs: 10_000,
      ttftMs: 2_000,
      streamingMs: 8_000,
      hasUsage: true,
      contextUsedTokens: 180_000,
      contextWindowTokens: 1_000_000,
      inputTokens: 1_000,
      cacheReadTokens: 500,
      cacheCreationTokens: 0,
      outputTokens: 2_000,
      state: null,
      outcome: null
    },
    {
      id: 'c',
      sessionId: 's1',
      turnId: 't3',
      provider: 'antigravity',
      model: 'gemini-4-neon-medium',
      workspaceId: 'p1::C:/work/alpha',
      startedAt: 20_000,
      completedAt: 22_000,
      durationMs: 2_000,
      ttftMs: 500,
      streamingMs: null,
      hasUsage: true,
      contextUsedTokens: 100_000,
      contextWindowTokens: 1_000_000,
      inputTokens: 0,
      cacheReadTokens: 0,
      cacheCreationTokens: 0,
      outputTokens: 500,
      state: null,
      outcome: null
    }
  ]
}

test('aggregates TTFT, streaming/peak TPS, speed series and context occupancy', () => {
  const snapshot = buildSnapshot(speedDataset, {})
  assert.equal(snapshot.totals.requests, 3)
  assert.equal(snapshot.totals.streamedRequests, 2)
  assert.equal(snapshot.totals.avgTps, 250)
  assert.equal(snapshot.totals.peakTps, 250)
  assert.equal(snapshot.totals.avgTtftMs, 1167)
  assert.equal(snapshot.totals.p50TtftMs, 1000)
  assert.equal(snapshot.totals.p90TtftMs, 1800)
  assert.equal(snapshot.totals.lastTtftMs, 500)
  assert.equal(snapshot.totals.ttftCount, 3)
  assert.equal(snapshot.totals.bufferedTtftCount, 0)

  assert.equal(snapshot.context.usedTokens, 100_000)
  assert.equal(snapshot.context.windowTokens, 1_000_000)
  assert.equal(snapshot.context.occupancy, 0.1)
  assert.equal(snapshot.context.samples, 3)
  assert.equal(snapshot.context.compactions, 1)

  assert.equal(snapshot.speedSeries.length, 3)
  assert.deepEqual(
    snapshot.speedSeries.map((point) => point.at),
    [1_000, 10_000, 20_000]
  )
  assert.deepEqual(
    snapshot.speedSeries.map((point) => point.tps),
    [250, 250, 250]
  )

  // Newest request first; only the post-drop turn is marked as a compaction.
  assert.equal(snapshot.requests[0].id, 'c')
  assert.equal(snapshot.requests[0].compaction, true)
  assert.equal(snapshot.requests[0].contextOccupancy, 0.1)
  assert.equal(snapshot.requests[0].ttftMs, 500)
  assert.equal(snapshot.requests[1].compaction, false)
})

test('per-model stats include speed, TTFT, cache and context fields', () => {
  const model = buildSnapshot(speedDataset, {}).byModel[0]
  assert.equal(model.model, 'gemini-4-neon-medium')
  assert.equal(model.cacheReadTokens, 8_500)
  assert.equal(model.cacheBaseTokens, 11_500)
  assert.ok(Math.abs((model.cacheHitRate ?? 0) - 8_500 / 11_500) < 1e-9)
  assert.equal(model.avgTps, 250)
  assert.equal(model.peakTps, 250)
  assert.equal(model.avgTtftMs, 1167)
  assert.equal(model.p50TtftMs, 1000)
  assert.equal(model.contextUsedTokens, 100_000)
  assert.equal(model.contextWindowTokens, 1_000_000)
  assert.equal(model.contextOccupancy, 0.1)
  assert.equal(model.compactions, 1)
})

test('the speed series keeps the newest 120 points, oldest first', () => {
  const many: Dataset = {
    ...speedDataset,
    turns: Array.from({ length: 130 }, (_, index) =>
      turn(`t${index}`, {
        startedAt: index * 1_000,
        completedAt: index * 1_000 + 500,
        durationMs: 500,
        ttftMs: null,
        streamingMs: null,
        outputTokens: 50
      })
    )
  }
  const series = buildSnapshot(many, {}).speedSeries
  assert.equal(series.length, 120)
  assert.equal(series[0].at, 10_000)
  assert.equal(series.at(-1)?.at, 129_000)
  assert.equal(series.at(-1)?.tps, 100)
})

test('detectCompactions applies the 72% ratio and 30k drop heuristic', () => {
  const detection = detectCompactions(speedDataset.turns)
  assert.equal(detection.count, 1)
  assert.equal(detection.keys.size, 1)
  assert.equal(detection.byModel.get('gemini-4-neon-medium'), 1)

  const noDrop = detectCompactions([
    turn('a', { contextUsedTokens: 200_000, contextWindowTokens: 1_000_000 }),
    turn('b', { contextUsedTokens: 190_000, contextWindowTokens: 1_000_000 })
  ])
  assert.equal(noDrop.count, 0)
})

test('summarizeDataset is the lightweight status-bar path', () => {
  const totals = summarizeDataset(speedDataset)
  assert.equal(totals.available, true)
  assert.equal(totals.requests, 3)
  assert.equal(totals.turns, 3)
  assert.equal(totals.sessions, 1)
  assert.equal(totals.workspaceCount, 1)
  assert.equal(totals.totalTokens, 15_000)
  assert.equal(totals.cacheHitRate, 8_500 / 11_500)
  assert.ok(Math.abs((totals.costUsd ?? 0) - 0.062775) < 1e-9)
  assert.equal(totals.loadedTurns, 3)
  assert.equal(totals.turnLimit, 5000)
  assert.equal(totals.truncated, false)
})

function turn(id: string, overrides: Partial<RawTurn> = {}): RawTurn {
  return {
    id,
    sessionId: 's1',
    turnId: id,
    provider: 'codex',
    model: 'gpt-6.2-sol',
    workspaceId: 'p1::C:/work/alpha',
    startedAt: 1_000,
    completedAt: 2_000,
    inputTokens: 10,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    outputTokens: 5,
    state: 'completed',
    outcome: 'success',
    ...overrides
  }
}

test('merges incremental turns by session/item id and lets newer rows win', () => {
  const first = turn('a')
  const second = turn('b', { sessionId: 's2' })
  const merged = mergeTurns([first, second], [
    turn('a', { outputTokens: 99 }),
    turn('c', { sessionId: 's3' })
  ])

  assert.equal(merged.length, 3)
  const updated = merged.find((item) => item.id === 'a')
  assert.equal(updated?.outputTokens, 99)
  assert.equal(mergeTurns([first], []).length, 1)
})

test('replaces Antigravity journal turns only when conversation DB turns exist', () => {
  const journal = [turn('a'), turn('b', { provider: 'antigravity' })]
  const withoutReplacement = mergeProviderTurns(journal, [])
  assert.equal(withoutReplacement.length, 2)

  const replacement = [turn('ag-1', { provider: 'antigravity', sessionId: 'conv' })]
  const merged = mergeProviderTurns(journal, replacement)
  assert.deepEqual(
    merged.map((item) => item.id),
    ['a', 'ag-1']
  )
})

test('summarizes sessions and workspaces from merged turns', () => {
  const summary = summarizeTurns([
    turn('a'),
    turn('b'),
    turn('c', { sessionId: 's2', workspaceId: null }),
    turn('d', { sessionId: 's3', workspaceId: 'p2::C:/work/beta' })
  ])
  assert.equal(summary.sessions, 3)
  assert.equal(summary.workspaceCount, 2)
})

test('scopes to a session before the request limit so a busy background chat cannot hide it', () => {
  const background = Array.from({ length: 205 }, (_, index) =>
    turn(`background-${index}`, {
      sessionId: 'background',
      startedAt: 10_000 + index,
      completedAt: 10_000 + index
    })
  )
  const foreground = [
    turn('foreground-old', { sessionId: 'foreground', startedAt: 1, completedAt: 1 }),
    turn('foreground-new', { sessionId: 'foreground', startedAt: 2, completedAt: 2 })
  ]
  const busy: Dataset = {
    available: true,
    dbPath: 'test.db',
    generatedAt: 0,
    sessions: 2,
    items: 207,
    workspaceCount: 1,
    turns: [...background, ...foreground]
  }

  const unfiltered = buildSnapshot(busy, { range: 'all', limit: 200 })
  assert.equal(unfiltered.requests.length, 200)
  assert.equal(
    unfiltered.requests.some((row) => row.sessionId === 'foreground'),
    false,
    'the foreground session is outside the newest 200 rows'
  )

  const scoped = buildSnapshot(busy, { range: 'all', sessionId: 'foreground', limit: 200 })
  assert.deepEqual(
    scoped.requests.map((row) => row.id),
    ['foreground-new', 'foreground-old']
  )
  assert.equal(scoped.turns, 2)
  assert.equal(scoped.sessions, 1)
})

test('session view returns bounded real turns without the global report', () => {
  const turns = [
    turn('a1', { sessionId: 's1', startedAt: 1000, completedAt: 2000 }),
    turn('a2', { sessionId: 's1', startedAt: 3000, completedAt: 4000 }),
    turn('b1', { sessionId: 's2', startedAt: 5000, completedAt: 6000 })
  ]
  const dataset: Dataset = {
    available: true,
    dbPath: 'test.db',
    generatedAt: 0,
    sessions: 2,
    items: turns.length,
    workspaceCount: 1,
    turns
  }
  const view = buildSessionView(dataset, 's1', 1)
  assert.equal(view.available, true)
  assert.equal(view.sessionId, 's1')
  assert.equal(view.turns, 2)
  assert.deepEqual(view.requests.map((row) => row.id), ['a2'])
  assert.equal(view.firstAt, 1000)
  assert.equal(view.lastAt, 4000)
  assert.deepEqual(view.models, ['gpt-6.2-sol'])
  assert.ok(!('dbPath' in view), 'the Guard response does not carry the local path')

  const empty = buildSessionView(dataset, 'missing', 5)
  assert.equal(empty.available, true)
  assert.equal(empty.turns, 0)
  assert.deepEqual(empty.requests, [])
  assert.equal(buildSessionView(dataset, '', 5).available, false)
})
