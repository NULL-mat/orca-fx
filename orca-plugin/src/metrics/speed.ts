/**
 * Speed and TTFT definitions ported from agy-powertools `lib/dashboard.mjs`
 * (MIT, see src/vendor/NOTICE.md).
 *
 * Semantics, kept identical to upstream:
 * - `durationMs` is the whole request: Antigravity step start → finish, or
 *   TTFT + streaming when a provider only reports the two parts.
 * - `streamingMs` is the decode window (first token visible → stream finished).
 * - A request is streamed when its decode window is at least 500 ms, it produced
 *   at least 20 output tokens, and it is not a buffered tail flush.
 * - A buffered tail flush is a request that finished almost immediately after
 *   the first token (`streamingMs < 1500`, under 6% of the request) while still
 *   returning 500+ tokens; some providers deliver the whole answer at the end,
 *   so that short "stream" is an artefact, not decode speed.
 * - For streamed requests `tps` uses `streamingMs`; for buffered/whole requests
 *   it uses the whole duration. `wholeTps` always uses the whole duration.
 * - Aggregate `avgTps`/`peakTps` use sustained streamed samples when available,
 *   with an IQR fence (q3 + 1.5·IQR or q3·1.25, whichever is higher) so one
 *   pathological request cannot dominate the dashboard.
 */
export type TpsMode = 'stream' | 'whole'

export type RequestSpeedInput = {
  outputTokens: number
  ttftMs?: number | null
  streamingMs?: number | null
  durationMs?: number | null
}

export type RequestSpeed = {
  /** Whole-request duration after falling back to TTFT + streaming. */
  durationMs: number | null
  /** Duration divisor used for `tps`. */
  tpsDurationMs: number | null
  tps: number | null
  wholeTps: number | null
  tpsMode: TpsMode | null
  isStreamed: boolean
}

/** One request as the aggregate speed helpers need it. */
export type SpeedRow = {
  outputTokens: number
  durationMs: number | null
  ttftMs: number | null
  streamingMs: number | null
  tpsDurationMs: number | null
  tpsMode: TpsMode | null
}

export type SpeedSummary = {
  /** Output tokens represented by the selected samples. */
  outputTokens: number
  /** Decode duration represented by the selected samples, in ms. */
  durationMs: number
  avgTps: number | null
  peakTps: number | null
  sampleCount: number
}

export type TtftSummary = {
  avgTtftMs: number | null
  p50TtftMs: number | null
  p90TtftMs: number | null
  lastTtftMs: number | null
  bufferedTtftCount: number
  ttftCount: number
  genuineTtftCount: number
}

const MS_PER_SECOND = 1000

function positive(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

export function isBufferedTailFlush(
  outputTokens: number,
  streamingMs: number | null | undefined,
  durationMs: number | null | undefined
): boolean {
  return Boolean(
    durationMs != null &&
      durationMs > 0 &&
      streamingMs != null &&
      streamingMs < 1500 &&
      streamingMs / durationMs < 0.06 &&
      outputTokens >= 500
  )
}

export function resolveRequestSpeed({
  outputTokens,
  ttftMs,
  streamingMs,
  durationMs
}: RequestSpeedInput): RequestSpeed {
  const outTok = Number.isFinite(outputTokens) ? outputTokens : 0
  const streamMs = positive(streamingMs)
  const firstTokenMs = positive(ttftMs)
  const resolvedDuration =
    positive(durationMs) ?? (firstTokenMs != null && streamMs != null ? firstTokenMs + streamMs : null)
  const bufferedTail = isBufferedTailFlush(outTok, streamMs, resolvedDuration)
  const isStreamed = Boolean(streamMs != null && streamMs >= 500 && outTok >= 20 && !bufferedTail)
  const tpsDurationMs = isStreamed ? streamMs : resolvedDuration
  const tps =
    outTok > 0 && tpsDurationMs != null && tpsDurationMs > 0
      ? Number(((outTok * MS_PER_SECOND) / tpsDurationMs).toFixed(1))
      : null
  const wholeTps =
    outTok > 0 && resolvedDuration != null && resolvedDuration > 0
      ? Number(((outTok * MS_PER_SECOND) / resolvedDuration).toFixed(1))
      : null
  return {
    durationMs: resolvedDuration,
    tpsDurationMs,
    tps,
    wholeTps,
    tpsMode: tps == null ? null : isStreamed ? 'stream' : 'whole',
    isStreamed
  }
}

type SpeedSample = {
  output: number
  duration: number
  streamingMs: number | null
  tps: number
  wholeTps: number | null
}

function requestSpeedSamples(rows: readonly SpeedRow[]): {
  stream: SpeedSample[]
  whole: SpeedSample[]
} {
  const stream: SpeedSample[] = []
  const whole: SpeedSample[] = []
  for (const row of rows) {
    if (!row) continue
    const outTok = Number(row.outputTokens)
    if (!(outTok > 0) || !Number.isFinite(outTok)) continue
    const fullDuration =
      positive(row.durationMs) ??
      (positive(row.ttftMs) != null && positive(row.streamingMs) != null
        ? (positive(row.ttftMs) as number) + (positive(row.streamingMs) as number)
        : null)
    const streamMode =
      row.tpsMode === 'stream' ||
      (row.tpsMode == null && (row.streamingMs ?? 0) > 0 && row.tpsDurationMs === row.streamingMs)
    const bufferedTail =
      streamMode && isBufferedTailFlush(outTok, row.streamingMs, fullDuration)
    const isStream = streamMode && !bufferedTail
    const duration = bufferedTail
      ? fullDuration
      : (positive(row.tpsDurationMs) ??
        (isStream && (row.streamingMs ?? 0) > 0 ? row.streamingMs : fullDuration))
    if (!(duration != null && duration > 0) || !Number.isFinite(duration)) continue
    const tps = (outTok * MS_PER_SECOND) / duration
    const wholeTps =
      fullDuration != null && fullDuration > 0 ? (outTok * MS_PER_SECOND) / fullDuration : null
    ;(isStream ? stream : whole).push({
      output: outTok,
      duration,
      streamingMs: row.streamingMs,
      tps,
      wholeTps
    })
  }
  return { stream, whole }
}

function selectSpeedSamples(
  { stream, whole }: { stream: SpeedSample[]; whole: SpeedSample[] },
  {
    minStreamMs = 3000,
    minOutputTokens = 100,
    iqrFactor = 1.5,
    minSamplesForFence = 5
  }: {
    minStreamMs?: number
    minOutputTokens?: number
    iqrFactor?: number
    minSamplesForFence?: number
  } = {}
): SpeedSample[] {
  const sustained = stream.filter(
    (row) => (row.streamingMs ?? 0) >= minStreamMs && row.output >= minOutputTokens
  )
  const pool = sustained.length ? sustained : stream.length ? stream : whole
  if (pool.length < minSamplesForFence) return pool
  const sorted = pool.map((row) => row.tps).sort((a, b) => a - b)
  const quantile = (p: number): number => {
    const pos = (sorted.length - 1) * p
    const lo = Math.floor(pos)
    const hi = Math.ceil(pos)
    return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
  }
  const q1 = quantile(0.25)
  const q3 = quantile(0.75)
  const fence = Math.max(q3 + iqrFactor * (q3 - q1), q3 * 1.25)
  const accepted = pool.filter(
    (row) => row.tps <= fence || (row.wholeTps != null && row.wholeTps >= row.tps * 0.5)
  )
  return accepted.length ? accepted : pool
}

function summarizeSamples(samples: readonly SpeedSample[]): SpeedSummary {
  let output = 0
  let duration = 0
  let peak = 0
  for (const sample of samples) {
    output += sample.output
    duration += sample.duration
    peak = Math.max(peak, sample.tps)
  }
  return {
    outputTokens: output,
    durationMs: duration,
    avgTps: duration > 0 ? Number(((output * MS_PER_SECOND) / duration).toFixed(1)) : null,
    peakTps: duration > 0 ? Number(peak.toFixed(1)) : null,
    sampleCount: samples.length
  }
}

export function summarizeSpeedRows(
  rows: readonly SpeedRow[],
  options?: Parameters<typeof selectSpeedSamples>[1]
): SpeedSummary {
  const samples = requestSpeedSamples(Array.isArray(rows) ? rows : [])
  return summarizeSamples(selectSpeedSamples(samples, options))
}

/** Port of `summarizeTtftValues` from lib/dashboard.mjs. */
export function summarizeTtftValues(
  genuineValues: readonly number[] = [],
  bufferedValues: readonly number[] = [],
  lastValue?: number | null
): TtftSummary {
  const pool = genuineValues.length ? genuineValues : bufferedValues
  const sorted = [...pool].sort((a, b) => a - b)
  const percentile = (p: number): number | null => {
    if (!sorted.length) return null
    const pos = (sorted.length - 1) * p
    const lo = Math.floor(pos)
    const hi = Math.ceil(pos)
    return Math.round(sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo))
  }
  return {
    avgTtftMs: pool.length
      ? Math.round(pool.reduce((sum, value) => sum + value, 0) / pool.length)
      : null,
    p50TtftMs: percentile(0.5),
    p90TtftMs: percentile(0.9),
    lastTtftMs: pool.length ? Math.round(lastValue ?? pool.at(-1) ?? 0) : null,
    bufferedTtftCount: bufferedValues.length,
    ttftCount: pool.length,
    genuineTtftCount: genuineValues.length
  }
}
