import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  AUTO_RELAUNCH_COOLDOWN_MS,
  AUTO_RELAUNCH_MAX_AGE_MS,
  AUTO_RELAUNCH_UPDATED_MAX_AGE_MS,
  autoRelaunchDecision,
  missingPortStatus,
  parseOrcaProcessInfoOutput
} from '../../tools/ui-inject.mjs'

const NOW = 1_800_000_000_000

test('only a cold-started worker may relaunch Orca', () => {
  assert.deepEqual(autoRelaunchDecision({ isWorker: false, pid: 1, ageMs: 1000 }), {
    ok: false,
    reason: 'not-worker'
  })
  assert.equal(
    autoRelaunchDecision({ isWorker: true, pid: 0, ageMs: 1000 }).reason,
    'no-process'
  )
  assert.equal(
    autoRelaunchDecision({ isWorker: true, pid: 1, ageMs: Number.NaN }).reason,
    'unknown-age'
  )
  assert.equal(
    autoRelaunchDecision({
      isWorker: true,
      pid: 1,
      ageMs: AUTO_RELAUNCH_MAX_AGE_MS + 1
    }).reason,
    'not-cold-start'
  )
  assert.equal(
    autoRelaunchDecision({
      isWorker: true,
      pid: 1,
      ageMs: AUTO_RELAUNCH_MAX_AGE_MS
    }).ok,
    true
  )
})

test('a recent attempt blocks a relaunch loop across plugin reloads', () => {
  const recent = { attemptedAt: NOW - AUTO_RELAUNCH_COOLDOWN_MS + 1 }
  assert.equal(
    autoRelaunchDecision({
      isWorker: true,
      pid: 1,
      ageMs: 2000,
      marker: recent,
      now: NOW
    }).reason,
    'cooldown'
  )

  const expired = { attemptedAt: NOW - AUTO_RELAUNCH_COOLDOWN_MS - 1 }
  assert.equal(
    autoRelaunchDecision({
      isWorker: true,
      pid: 2,
      ageMs: 2000,
      marker: expired,
      now: NOW
    }).ok,
    true
  )
})

test('a process that still carries the debug flag is never relaunched', () => {
  const decision = autoRelaunchDecision({
    isWorker: true,
    pid: 7,
    ageMs: 4000,
    hasDebugPortFlag: true,
    updated: true
  })
  assert.deepEqual(decision, { ok: false, reason: 'has-debug-flag' })
})

test('a freshly updated process without the debug flag may relaunch once', () => {
  const decision = autoRelaunchDecision({
    isWorker: true,
    pid: 9,
    ageMs: 30_000,
    hasDebugPortFlag: false,
    updated: true
  })
  assert.deepEqual(decision, { ok: true, reason: 'updated-cold-start' })

  // The update window is bounded too: a long-running session is not killed.
  assert.equal(
    autoRelaunchDecision({
      isWorker: true,
      pid: 9,
      ageMs: AUTO_RELAUNCH_UPDATED_MAX_AGE_MS + 1,
      hasDebugPortFlag: false,
      updated: true
    }).reason,
    'not-cold-start'
  )
  // A normal process keeps the stricter cold-start window.
  assert.equal(
    autoRelaunchDecision({
      isWorker: true,
      pid: 9,
      ageMs: AUTO_RELAUNCH_MAX_AGE_MS + 1,
      hasDebugPortFlag: false,
      updated: false
    }).reason,
    'not-cold-start'
  )
  // Cooldown still applies across update relaunches / plugin reloads.
  assert.equal(
    autoRelaunchDecision({
      isWorker: true,
      pid: 10,
      ageMs: 10_000,
      hasDebugPortFlag: false,
      updated: true,
      marker: { attemptedAt: NOW - 1000 },
      now: NOW
    }).reason,
    'cooldown'
  )
})

test('the Windows process probe parses pid, age, debug flag and updated flag', () => {
  assert.deepEqual(parseOrcaProcessInfoOutput('31592 12345 1 1\n'), {
    pid: 31592,
    ageMs: 12345,
    hasDebugPortFlag: true,
    updated: true
  })
  assert.deepEqual(parseOrcaProcessInfoOutput('44 500 0 0'), {
    pid: 44,
    ageMs: 500,
    hasDebugPortFlag: false,
    updated: false
  })
  // Unknown command line (null from CIM) stays unknown, never "flag missing".
  assert.deepEqual(parseOrcaProcessInfoOutput('44 500 ? ?'), {
    pid: 44,
    ageMs: 500,
    hasDebugPortFlag: null,
    updated: false
  })
  assert.equal(parseOrcaProcessInfoOutput(''), null)
  assert.equal(parseOrcaProcessInfoOutput('not a process'), null)
})

test('stale port on a no-flag updated process triggers the relaunch path', () => {
  const launched = missingPortStatus({
    port: 64379,
    stalePort: true,
    relaunch: {
      launched: true,
      reason: 'updated-cold-start',
      message: 'Orca 更新后没有调试端口，正在后台带 --remote-debugging-port=0 重启…'
    }
  })
  assert.equal(launched.reconnecting, true)
  assert.match(launched.message, /--remote-debugging-port=0/)

  // During a normal update restart the new process still has the flag and is
  // only starting up: reconnect, do not launch a competing Orca.
  const starting = missingPortStatus({
    port: 64379,
    stalePort: true,
    relaunch: { launched: false, reason: 'has-debug-flag' }
  })
  assert.equal(starting.reconnecting, true)
  assert.match(starting.message, /正在重新连接/)

  // A long-running Orca without the flag is a permanent, actionable failure.
  const permanent = missingPortStatus({
    port: null,
    relaunch: {
      launched: false,
      reason: 'not-cold-start',
      info: { ageMs: 900_000 }
    }
  })
  assert.equal(permanent.reconnecting, false)
  assert.match(permanent.message, /退出 Orca 后.*重新启动/)
  assert.doesNotMatch(permanent.message, /调试端口|900 秒|--remote-debugging-port/)

  // Missing port while the probe is still inconclusive stays reconnecting.
  const waiting = missingPortStatus({ port: null })
  assert.equal(waiting.reconnecting, true)
})
