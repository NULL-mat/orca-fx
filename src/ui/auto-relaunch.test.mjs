import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  AUTO_RELAUNCH_COOLDOWN_MS,
  AUTO_RELAUNCH_MAX_AGE_MS,
  autoRelaunchDecision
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
