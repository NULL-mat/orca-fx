import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { OrcaWorkerApi } from 'orca/worker'
import { mockHost, mountWorker } from 'orca/testing'
import type { GuardSettings } from '../protocol'
import * as main from '../worker'
import { AuditLog, DEFAULT_GUARD_SETTINGS } from './audit'
import { PhaseTracker } from './phases'
import { registerHooks, type HookRuntime } from './register'

type Handler = (event: unknown, next: (event?: unknown) => unknown) => unknown

function fakeOrca(): {
  orca: OrcaWorkerApi
  fire: (name: string, event: unknown) => unknown
  emit: (name: string, payload: unknown) => void
} {
  const hooks = new Map<string, Handler>()
  const events = new Map<string, (payload: unknown) => void>()
  const orca = {
    hooks: {
      on(name: string, handler: Handler) {
        hooks.set(name, handler)
        return { dispose: () => hooks.delete(name) }
      }
    },
    events: {
      on(name: string, handler: (payload: unknown) => void) {
        events.set(name, handler)
        return { dispose: () => events.delete(name) }
      }
    },
    log() {
      /* swallowed */
    }
  } as unknown as OrcaWorkerApi
  return {
    orca,
    fire: (name, event) => hooks.get(name)?.(event, (changed) => changed),
    emit: (name, payload) => events.get(name)?.(payload)
  }
}

function tempRuntime(
  settings: Partial<GuardSettings> = {}
): { runtime: HookRuntime; root: string; cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'orca-hooks-'))
  const env = { ORCA_USER_DATA_PATH: root } as NodeJS.ProcessEnv
  const guard: GuardSettings = { ...DEFAULT_GUARD_SETTINGS, ...settings }
  const audit = new AuditLog({ env, flushMs: 60_000 })
  return {
    runtime: {
      audit,
      phases: new PhaseTracker(),
      settings: () => guard,
      log: () => undefined
    },
    root,
    cleanup: () => rmSync(root, { recursive: true, force: true })
  }
}

test('daemon guard: audit mode never denies, enforce denies Claude Code only', () => {
  const { runtime, cleanup } = tempRuntime()
  const { orca, fire } = fakeOrca()
  const registration = registerHooks(orca, runtime)
  try {
    const event = {
      agent: 'claude',
      workspaceId: null,
      terminalId: 't1',
      tool: 'Bash',
      input: { command: 'rm -rf /' },
      callId: 'c1'
    }
    assert.equal(fire('agent.tool.before', event), undefined)
    assert.equal(fire('agent.tool.before', { ...event, agent: 'codex' }), undefined)

    // Switch the same registration to enforce: settings are read per event.
    const enforced: HookRuntime = {
      ...runtime,
      settings: () => ({ ...DEFAULT_GUARD_SETTINGS, guardMode: 'enforce' })
    }
    registration.dispose()
    const enforcedRegistration = registerHooks(orca, enforced)
    try {
      const denied = fire('agent.tool.before', event) as { deny: string } | undefined
      assert.ok(denied)
      assert.match(denied.deny, /R1/)
      assert.equal(fire('agent.tool.before', { ...event, agent: 'codex' }), undefined)
    } finally {
      enforcedRegistration.dispose()
    }
  } finally {
    registration.dispose()
    cleanup()
  }
})

test('daemon guard: terminal guard is opt-in and never blocks orchestration', () => {
  const { runtime, cleanup } = tempRuntime({ terminalGuard: true, guardMode: 'enforce' })
  const { orca, fire } = fakeOrca()
  const registration = registerHooks(orca, runtime)
  try {
    const event = { terminalId: 't2', text: 'rm -rf /', enter: true, inputKind: 'launch' }
    const denied = fire('terminal.send', event) as { deny: string } | undefined
    assert.ok(denied)
    assert.match(denied.deny, /R3/)
    assert.equal(fire('terminal.send', { ...event, inputKind: 'orchestration' }), undefined)
  } finally {
    registration.dispose()
    cleanup()
  }
})

test('a throwing sink never breaks the hook chain', () => {
  const { runtime, cleanup } = tempRuntime({ guardMode: 'enforce' })
  const broken: HookRuntime = {
    ...runtime,
    audit: {
      append() {
        throw new Error('disk on fire')
      }
    } as unknown as AuditLog
  }
  const { orca, fire } = fakeOrca()
  const registration = registerHooks(orca, broken)
  try {
    // The rule evaluator still denies even though logging failed.
    const decision = fire('agent.tool.before', {
      agent: 'claude',
      workspaceId: null,
      terminalId: 't1',
      tool: 'Bash',
      input: { command: 'rm -rf /' }
    }) as { deny: string } | undefined
    assert.ok(decision)
    const sinkError = registration.stats().find((entry) => entry.event === 'audit.write')
    assert.ok(sinkError)
    assert.equal(sinkError.errors, 1)
  } finally {
    registration.dispose()
    cleanup()
  }
})

test('terminal audit summarizes launch commands but not orchestration prompts', () => {
  const { runtime, cleanup } = tempRuntime({
    terminalGuard: true,
    auditDetail: 'summary'
  })
  const { orca, fire } = fakeOrca()
  const registration = registerHooks(orca, runtime)
  try {
    fire('terminal.send', {
      terminalId: 't3',
      text: 'claude --resume abc',
      enter: true,
      inputKind: 'launch'
    })
    fire('terminal.send', {
      terminalId: 't3',
      text: 'please refactor the secret module',
      enter: true,
      inputKind: 'orchestration'
    })
    runtime.audit.flush()

    const raw = readFileSync(join(runtime.audit.path), 'utf8')
    assert.match(raw, /claude --resume abc/)
    assert.equal(raw.includes('please refactor'), false)
    assert.match(raw, /"tool":"orchestration"/)
  } finally {
    registration.dispose()
    cleanup()
  }
})

test('editor saves record size and basename, never the text', () => {  const { runtime, cleanup } = tempRuntime({
    auditDetail: 'summary',
    guardMode: 'enforce'
  })
  const { orca, fire } = fakeOrca()
  const registration = registerHooks(orca, runtime)
  const secret = 'TOP-SECRET-EDITOR-TEXT'
  try {
    const saved = fire('editor.save.before', {
      workspaceId: 'w1',
      path: 'C:\\repo\\src\\app.ts',
      languageId: 'typescript',
      text: secret
    })
    assert.equal(saved, undefined)
    runtime.audit.flush()

    const raw = readFileSync(join(runtime.audit.path), 'utf8')
    assert.equal(raw.includes(secret), false)
    assert.match(raw, /"kind":"save.before"/)
    assert.match(raw, new RegExp(`"bytes":${secret.length}`))
    assert.match(raw, /app\.ts/)
  } finally {
    registration.dispose()
    cleanup()
  }
})

test('worker exposes audit, phases and guard RPCs over the manifest hooks', async () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-hooks-worker-'))
  const previous = process.env.ORCA_USER_DATA_PATH
  process.env.ORCA_USER_DATA_PATH = root
  const host = mockHost({ settings: { refreshSeconds: 60, language: 'en' } })
  const worker = await mountWorker(main, { host })
  try {
    // No guardMode is set: the manifest default (`audit`) must apply.
    const before = await worker.hooks.fire('agent.tool.before', {
      agent: 'claude',
      workspaceId: 'w1',
      terminalId: 'term-audit',
      tool: 'Bash',
      input: { command: 'rm -rf /' },
      callId: 'call-1'
    })
    assert.equal(before.kind, 'continue')

    // 64 queued events force the audit flush, so audit.list reads real JSONL.
    for (let index = 0; index < 63; index += 1) {
      const decision = await worker.hooks.fire('agent.tool.before', {
        agent: 'claude',
        workspaceId: 'w1',
        terminalId: 'term-audit',
        tool: 'Bash',
        input: { command: 'rm -rf /' },
        callId: `call-${index + 2}`
      })
      assert.equal(decision.kind, 'continue')
    }

    const page = await worker.request('audit.list', { limit: 50 })
    assert.equal(page.available, true)
    assert.equal(page.events.length, 50)
    assert.equal(page.events[0].kind, 'tool.before')
    assert.equal(page.events[0].rule, 'R1')
    assert.equal(page.events[0].decision, 'observe')
    assert.equal(page.events[0].summary, null, 'meta detail stores no summary')
    assert.match(page.events[0].terminal ?? '', /^[0-9a-f]{8}$/)
    assert.equal((page.events[0].terminal ?? '').includes('term-audit'), false)
    assert.ok(page.path.startsWith(root))

    const filtered = await worker.request('audit.list', { limit: 10, decision: 'deny' })
    assert.equal(filtered.events.length, 0)

    await worker.emit('agent.status.changed', {
      workspaceId: 'w1',
      paneKey: 'term-audit',
      terminalId: 'term-audit',
      state: 'blocked',
      receivedAt: Date.now()
    })
    const phases = await worker.request('phases.snapshot')
    assert.equal(phases.terminals.length, 1)
    assert.equal(phases.terminals[0].current, 'blocked')
    const phaseEvents = phases.terminals[0].events
    assert.equal(phaseEvents.at(-1)?.phase, 'blocked')
    assert.equal(phaseEvents.filter((event) => event.phase === 'tool').length, 64)

    const status = await worker.request('guard.status')
    assert.equal(status.settings.guardMode, 'audit')
    assert.equal(status.settings.terminalGuard, false)
    assert.equal(status.settings.auditDetail, 'meta')
    assert.deepEqual(status.coverage.denyAgents, ['claude'])
    assert.equal(status.coverage.onErrorDeny, false)
    assert.equal(status.coverage.nativeApprovals, false)
    assert.ok(status.hooks.some((hook) => hook.event === 'agent.tool.before'))
    assert.equal(status.phases.terminals, 1)

    const cleared = await worker.request('audit.clear')
    assert.equal(cleared.cleared, true)
    const empty = await worker.request('audit.list')
    assert.equal(empty.available, false)
    assert.equal(empty.reason, 'audit-not-found')
  } finally {
    await worker.deactivate()
    if (previous === undefined) delete process.env.ORCA_USER_DATA_PATH
    else process.env.ORCA_USER_DATA_PATH = previous
    rmSync(root, { recursive: true, force: true })
  }
})
