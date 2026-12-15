import { assert, test } from 'orca/testing'
import {
  isBufferedTailFlush,
  resolveRequestSpeed,
  summarizeSpeedRows,
  summarizeTtftValues
} from './speed'

test('uses the streaming window for TPS when a request genuinely streams', () => {
  const speed = resolveRequestSpeed({
    outputTokens: 1000,
    ttftMs: 1000,
    streamingMs: 4000,
    durationMs: 5000
  })
  assert.equal(speed.isStreamed, true)
  assert.equal(speed.tpsMode, 'stream')
  assert.equal(speed.tpsDurationMs, 4000)
  assert.equal(speed.tps, 250)
  assert.equal(speed.wholeTps, 200)
  assert.equal(speed.durationMs, 5000)
})

test('treats a buffered tail flush as a whole-request sample', () => {
  assert.equal(isBufferedTailFlush(1000, 200, 4000), true)
  const speed = resolveRequestSpeed({
    outputTokens: 1000,
    ttftMs: 3800,
    streamingMs: 200,
    durationMs: 4000
  })
  assert.equal(speed.isStreamed, false)
  assert.equal(speed.tpsMode, 'whole')
  assert.equal(speed.tps, 250)
  assert.equal(speed.wholeTps, 250)
})

test('falls back to whole-request TPS when streaming time is absent', () => {
  const speed = resolveRequestSpeed({
    outputTokens: 500,
    ttftMs: null,
    streamingMs: null,
    durationMs: 2000
  })
  assert.equal(speed.isStreamed, false)
  assert.equal(speed.tpsMode, 'whole')
  assert.equal(speed.tps, 250)
  assert.equal(speed.wholeTps, 250)
})

test('derives the duration from TTFT + streaming when duration is missing', () => {
  const speed = resolveRequestSpeed({ outputTokens: 400, ttftMs: 1000, streamingMs: 1000 })
  assert.equal(speed.durationMs, 2000)
  assert.equal(speed.tps, 400)
  assert.equal(speed.wholeTps, 200)
})

test('robust peak TPS fences out a pathological sample', () => {
  const row = (
    outputTokens: number,
    streamingMs: number,
    durationMs: number
  ) => ({
    outputTokens,
    streamingMs,
    durationMs,
    ttftMs: 1000,
    tpsDurationMs: streamingMs,
    tpsMode: 'stream' as const
  })
  const summary = summarizeSpeedRows([
    row(400, 4000, 4500),
    row(800, 4000, 4500),
    row(1000, 5000, 5500),
    row(600, 4000, 4500),
    row(1200, 6000, 6500),
    // 1000 tok/s with whole-request TPS far below half of its stream TPS.
    row(5000, 5000, 20_000)
  ])
  assert.equal(summary.sampleCount, 5)
  assert.equal(summary.peakTps, 200)
  assert.equal(summary.outputTokens, 4000)
  assert.equal(summary.durationMs, 23_000)
  assert.equal(summary.avgTps, 173.9)
})

test('summarizes TTFT with genuine samples preferred over buffered ones', () => {
  const genuine = summarizeTtftValues([1000, 2000, 3000], [500], 3000)
  assert.equal(genuine.avgTtftMs, 2000)
  assert.equal(genuine.p50TtftMs, 2000)
  assert.equal(genuine.p90TtftMs, 2800)
  assert.equal(genuine.lastTtftMs, 3000)
  assert.equal(genuine.ttftCount, 3)
  assert.equal(genuine.genuineTtftCount, 3)
  assert.equal(genuine.bufferedTtftCount, 1)

  const bufferedOnly = summarizeTtftValues([], [100, 200])
  assert.equal(bufferedOnly.avgTtftMs, 150)
  assert.equal(bufferedOnly.p50TtftMs, 150)
  assert.equal(bufferedOnly.p90TtftMs, 190)
  assert.equal(bufferedOnly.ttftCount, 2)
  assert.equal(bufferedOnly.genuineTtftCount, 0)
  assert.equal(bufferedOnly.bufferedTtftCount, 2)
})
