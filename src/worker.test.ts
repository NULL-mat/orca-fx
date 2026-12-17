// Runs src/worker.ts's activate(orca) with the orca object Orca passes, over a mock host.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'

/** Point the worker's config file at a throwaway data dir for one test. */
function withTempDataDir<T>(fn: (root: string) => Promise<T>): Promise<T> {
  const root = mkdtempSync(join(tmpdir(), 'orca-fx-worker-'))
  const previous = process.env.ORCA_USER_DATA_PATH
  process.env.ORCA_USER_DATA_PATH = root
  return fn(root).finally(() => {
    if (previous === undefined) delete process.env.ORCA_USER_DATA_PATH
    else process.env.ORCA_USER_DATA_PATH = previous
    rmSync(root, { recursive: true, force: true })
  })
}

test('answers a dashboard snapshot from the local Orca database', async () => {
  const host = mockHost({ settings: { refreshSeconds: 5, language: 'en' } })
  const worker = await mountWorker(main, { host })

  const snapshot = await worker.request('dashboard.snapshot', { range: 'all' })
  assert.equal(typeof snapshot.available, 'boolean')
  assert.equal(typeof snapshot.totals.requests, 'number')
  assert.ok(Array.isArray(snapshot.byProvider))
  assert.ok(Array.isArray(snapshot.byModel))
  assert.ok(Array.isArray(snapshot.byWorkspace))
  assert.ok(Array.isArray(snapshot.byDay))
  assert.ok(Array.isArray(snapshot.requests))

  const filtered = await worker.request('dashboard.snapshot', { range: 'all', provider: 'codex' })
  assert.ok(filtered.totals.requests <= snapshot.totals.requests)
  assert.ok(filtered.sessions <= snapshot.sessions)
  assert.ok(filtered.turns <= snapshot.turns)
  assert.ok(filtered.workspaceCount <= snapshot.workspaceCount)

  const totals = await worker.request('dashboard.totals')
  assert.equal(typeof totals.totalTokens, 'number')
  assert.equal(totals.turnLimit, 5000)
  assert.equal(typeof totals.truncated, 'boolean')

  // The two native status bar items stay in the manifest; the worker fills
  // them in and keeps them visible by default. Nothing is bound to a command.
  const statusBarUpdates = host.callsOf('statusBar.update') as Array<{
    id: string
    visible?: boolean
  }>
  const quota = statusBarUpdates.find((call) => call.id === 'quota')
  const ui = statusBarUpdates.find((call) => call.id === 'ui')
  assert.ok(quota, 'the quota status bar item is updated')
  assert.equal(quota.visible, true)
  assert.ok(ui, 'the ui status bar item is updated')
  assert.equal(ui.visible, true)

  const summary = await worker.request('dashboard.summary')
  assert.match(summary, /^FX for Orca: /)

  const english = await worker.request('dashboard.summary', { language: 'en' })
  assert.match(english, /^FX for Orca: /)
  const chinese = await worker.request('dashboard.summary', { language: 'zh-CN' })
  assert.match(chinese, /^FX for Orca：/)

  // The experimental journal ledger is off by default. The worker refuses the
  // read before touching the database, and the flag is part of GuardStatus.
  const guard = await worker.request('guard.status')
  assert.equal(guard.settings.journalLedger, false)
  const journal = await worker.request('guard.journal', { sessionIds: [] })
  assert.equal(journal.available, false)
  assert.equal(journal.reason, 'disabled')
  assert.equal(journal.sessions.length, 0)

  await worker.deactivate()
})

test('status bar items hide when their config switches are off', async () => {
  await withTempDataDir(async () => {
    const host = mockHost({ settings: { refreshSeconds: 5, language: 'en' } })
    const worker = await mountWorker(main, { host })
    try {
      const state = await worker.request('ui.set', {
        statusBarToken: false,
        statusBarUi: false
      })
      assert.equal(state.config.statusBarToken, false)
      assert.equal(state.config.statusBarUi, false)

      const updates = host.callsOf('statusBar.update') as Array<{
        id: string
        visible?: boolean
      }>
      const last = (id: string) => updates.filter((call) => call.id === id).at(-1)
      assert.equal(last('quota')?.visible, false, 'the token item hides')
      assert.equal(last('ui')?.visible, false, 'the UI item hides')
    } finally {
      await worker.deactivate()
    }
  })
})

test('ui.toggleCompact flips compact and pushes ui.changed', async () => {
  await withTempDataDir(async () => {
    const host = mockHost({ settings: { refreshSeconds: 5, language: 'en' } })
    const worker = await mountWorker(main, { host })
    try {
      const before = await worker.request('ui.get')
      const postsBefore = worker.posts.filter((post) => post.event === 'ui.changed').length

      const toggled = await worker.request('ui.toggleCompact')
      assert.equal(toggled.config.compact, !before.config.compact)
      assert.equal(
        worker.posts.filter((post) => post.event === 'ui.changed').length,
        postsBefore + 1,
        'the panel hears about the new compact state'
      )

      // The command toggles, not merely sets: a second call returns.
      const again = await worker.request('ui.toggleCompact')
      assert.equal(again.config.compact, before.config.compact)
    } finally {
      await worker.deactivate()
    }
  })
})
