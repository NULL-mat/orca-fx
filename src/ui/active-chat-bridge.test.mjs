// Focus bridge contract: the injector may publish only an explicit session
// id and workspace id. A missing, malformed or stale file is reported as
// unavailable so the Requests view never falls back to "newest activity".
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import {
  ACTIVE_CHAT_PROBE,
  FOCUS_TTL_MS,
  focusKey,
  normalizeProbeResult,
  readActiveChatFocus,
  writeActiveChatFocus
} from '../../tools/active-chat-bridge.mjs'

function tempPath(name = 'ui-focus.json') {
  return join(mkdtempSync(join(tmpdir(), 'orca-fx-focus-')), name)
}

test('probe expression only reads tab/session attributes', () => {
  assert.match(ACTIVE_CHAT_PROBE, /sortable-tab/)
  assert.match(ACTIVE_CHAT_PROBE, /structured-agent-session-/)
  assert.match(ACTIVE_CHAT_PROBE, /data-worktree-id/)
  assert.match(ACTIVE_CHAT_PROBE, /data-active-pane/)
  assert.ok(!/localStorage|fetch\(|XMLHttpRequest|prompt|message/i.test(ACTIVE_CHAT_PROBE))
})

function probeWindow(body) {
  const dom = new JSDOM(`<!doctype html><html><body>${body}</body></html>`, {
    runScripts: 'outside-only',
    pretendToBeVisual: true
  })
  return dom.window
}

test('split panes follow the focused pane and refuse to guess when neither is focused', () => {
  const body =
    '<div data-tab-group-strip-id="g1" data-worktree-id="ws-1">' +
    '<div tabindex="0" data-active-pane data-terminal-tab-id="structured-agent-session-background"></div>' +
    '<div tabindex="0" data-active-pane data-terminal-tab-id="structured-agent-session-foreground"></div>' +
    '<button type="button" tabindex="0" data-testid="sortable-tab" data-active="true" data-tab-id="structured-agent-session-foreground"></button>' +
    '</div>'
  const window = probeWindow(body)
  const panes = window.document.querySelectorAll('[data-active-pane]')

  // Neither pane has DOM focus: an honest ambiguous answer, not the first one.
  const ambiguous = window.eval(ACTIVE_CHAT_PROBE)
  assert.equal(ambiguous.reason, 'ambiguous-active-tab')
  assert.equal(ambiguous.sessionId, null)

  // The genuinely focused pane wins, including its workspace strip.
  panes[1].focus()
  const focused = window.eval(ACTIVE_CHAT_PROBE)
  assert.equal(focused.reason, 'active-tab')
  assert.equal(focused.sessionId, 'foreground')
  assert.equal(focused.workspaceId, 'ws-1')

  // A clicked tab also resolves to the pane that owns that tab id.
  window.document.querySelector('[data-testid="sortable-tab"]').focus()
  const byTab = window.eval(ACTIVE_CHAT_PROBE)
  assert.equal(byTab.sessionId, 'foreground')
})

test('a focused non-agent pane is reported as not-agent-tab', () => {
  const window = probeWindow(
    '<div data-tab-group-strip-id="g1" data-worktree-id="ws-1">' +
      '<div tabindex="0" data-active-pane data-terminal-tab-id="terminal-1"></div>' +
      '</div>'
  )
  window.document.querySelector('[data-active-pane]').focus()
  const result = window.eval(ACTIVE_CHAT_PROBE)
  assert.equal(result.sessionId, null)
  assert.equal(result.reason, 'not-agent-tab')
})

test('normalizes a focused-tab result and rejects unsafe ids', () => {
  const now = 1_760_000_000_000
  const focused = normalizeProbeResult(
    { sessionId: ' session-1 ', workspaceId: 'ws-1', reason: 'active-tab' },
    now
  )
  assert.deepEqual(focused, {
    version: 1,
    sessionId: 'session-1',
    workspaceId: 'ws-1',
    at: now,
    source: 'active-tab',
    reason: 'active-tab'
  })

  const missing = normalizeProbeResult({ reason: 'not-agent-tab' }, now)
  assert.equal(missing.sessionId, null)
  assert.equal(missing.reason, 'not-agent-tab')

  const unsafe = normalizeProbeResult({ sessionId: 'bad id\n' }, now)
  assert.equal(unsafe.sessionId, null)
})

test('writes and reads only the minimum focused-session metadata', () => {
  const path = tempPath()
  const now = 1_760_000_000_000
  const written = writeActiveChatFocus(
    path,
    { sessionId: 'session-1', workspaceId: 'ws-1', reason: 'active-tab' },
    now
  )
  assert.deepEqual(Object.keys(written).sort(), [
    'at',
    'reason',
    'sessionId',
    'source',
    'version',
    'workspaceId'
  ])

  const focus = readActiveChatFocus(path, now + 1_000)
  assert.equal(focus.available, true)
  assert.equal(focus.sessionId, 'session-1')
  assert.equal(focus.workspaceId, 'ws-1')
  assert.equal(focus.reason, 'active-tab')
})

test('a missing, malformed or stale file is unavailable, not a guess', () => {
  const missing = readActiveChatFocus(tempPath(), 1_760_000_000_000)
  assert.equal(missing.available, false)
  assert.equal(missing.sessionId, null)
  assert.equal(missing.reason, 'focus-missing')

  const malformedPath = tempPath()
  writeFileSync(malformedPath, '{not json', 'utf8')
  const malformed = readActiveChatFocus(malformedPath, 1_760_000_000_000)
  assert.equal(malformed.available, false)
  assert.equal(malformed.reason, 'focus-unreadable')

  const stalePath = tempPath()
  const now = 1_760_000_000_000
  writeActiveChatFocus(stalePath, { sessionId: 's', reason: 'active-tab' }, now)
  const stale = readActiveChatFocus(stalePath, now + FOCUS_TTL_MS + 1)
  assert.equal(stale.available, false)
  assert.equal(stale.sessionId, null)
  assert.equal(stale.reason, 'focus-stale')
})

test('the change key ignores heartbeats but changes with the focused tab', () => {
  const first = { sessionId: 'a', workspaceId: 'w', reason: 'active-tab' }
  const same = { ...first }
  const next = { ...first, sessionId: 'b' }
  assert.equal(focusKey(first), focusKey(same))
  assert.notEqual(focusKey(first), focusKey(next))
})
