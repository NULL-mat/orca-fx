// Runs src/worker.ts's activate(orca) with the orca object Orca passes, over a mock host.
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'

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
