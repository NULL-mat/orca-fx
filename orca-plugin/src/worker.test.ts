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

  // The status bar uses the lightweight totals path and no longer leaks
  // database read timing into the injector tooltip.
  const statusCalls = host.callsOf('statusBar.update') as {
    id: string
    text?: string
    tooltip?: string
  }[]
  const quota = statusCalls.filter((call) => call.id === 'quota').at(-1)
  const ui = statusCalls.filter((call) => call.id === 'ui').at(-1)
  assert.ok(quota)
  assert.match(quota.text ?? '', /^Token /)
  assert.equal(/读取|lastQueryMs|ms/.test(quota.tooltip ?? ''), false)
  assert.ok(ui)
  assert.equal(/读取|lastQueryMs|ms/.test(ui.tooltip ?? ''), false)

  const summary = await worker.request('dashboard.summary')
  assert.match(summary, /^Token Lens: /)

  const english = await worker.request('dashboard.summary', { language: 'en' })
  assert.match(english, /^Token Lens: /)
  const chinese = await worker.request('dashboard.summary', { language: 'zh-CN' })
  assert.match(chinese, /^Token Lens：/)

  await worker.deactivate()
})
