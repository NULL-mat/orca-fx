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
  dom.window.HTMLElement.prototype.getClientRects = function () {
    return this.closest('[hidden], [aria-hidden="true"], [inert]') ? [] : [{}]
  }
  return dom.window
}

test('real split-group markers retain the foreground tab through sidebar focus', () => {
  const group = (id, type, title, inactive = '') => `
    <div data-split-group ${inactive}>
      <div data-tab-group-strip-id="${id}" data-worktree-id="ws">
        <div tabindex="0" data-testid="sortable-tab" data-active="true"
          data-tab-id="${type}" data-tab-title="${title}"></div>
      </div>
      <div data-tab-group-body-id="${id}" data-worktree-id="ws">
        <div data-pane-card data-active-pane><textarea></textarea></div>
      </div>
    </div>`
  const window = probeWindow(`
    <div data-rendered-active-worktree-id="ws">
      <div data-workspace-surface-id="ws">
        ${group('left', 'structured-agent-session-a', 'Chat A')}
        ${group('right', 'structured-agent-session-b', 'Chat B', 'data-unfocused-split-group')}
      </div>
      <div data-workspace-surface-id="other" aria-hidden="true" inert>
        ${group('other-right', 'structured-agent-session-old', 'Other chat').replaceAll('data-worktree-id="ws"', 'data-worktree-id="other"')}
      </div>
    </div>
    <button id="sidebar">Plugin sidebar</button>`)
  const doc = window.document
  const read = () => window.eval(ACTIVE_CHAT_PROBE)
  const sidebar = doc.querySelector('#sidebar')
  const [left, right] = doc.querySelectorAll('[data-workspace-surface-id="ws"] [data-split-group]')
  sidebar.focus()
  assert.equal(read().sessionId, 'a')
  assert.equal(read().title, 'Chat A')

  // Focus inside a group can be observed before the native marker commits.
  right.querySelector('textarea').focus()
  assert.equal(read().sessionId, 'b')
  left.setAttribute('data-unfocused-split-group', '')
  right.removeAttribute('data-unfocused-split-group')
  sidebar.focus()
  assert.equal(read().sessionId, 'b')
  assert.equal(read().title, 'Chat B')

  const tab = right.querySelector('[data-tab-id]')
  tab.setAttribute('data-tab-id', 'terminal-not-chat')
  assert.equal(read().reason, 'not-agent-tab')
  assert.equal(read().sessionId, null)

  doc.querySelector('[data-rendered-active-worktree-id]').setAttribute('data-rendered-active-worktree-id', 'other')
  assert.equal(read().sessionId, null, 'old visible tabs cannot cross workspace')
  const active = doc.querySelector('[data-workspace-surface-id="other"]')
  active.removeAttribute('aria-hidden')
  active.removeAttribute('inert')
  assert.equal(read().sessionId, 'old')

  doc.querySelector('[data-rendered-active-worktree-id]').setAttribute('data-rendered-active-worktree-id', 'ws')
  right.removeAttribute('data-unfocused-split-group')
  left.removeAttribute('data-unfocused-split-group')
  assert.equal(read().reason, 'ambiguous-active-tab')
  tab.focus()
  assert.equal(read().reason, 'not-agent-tab', 'exact focused terminal wins over another group')
  window.close()
})

test('a tab rename refreshes its bounded display title without changing its identity', () => {
  const path = tempPath()
  const now = Date.now()
  const first = { sessionId: 'a', workspaceId: 'ws', title: ' Chat A ' }
  const renamed = { ...first, title: 'Renamed A' }
  assert.notEqual(focusKey(first), focusKey(renamed))
  writeActiveChatFocus(path, first, now)
  assert.equal(readActiveChatFocus(path, now).title, 'Chat A')
  assert.equal(normalizeProbeResult({ ...first, title: 'x'.repeat(500) }).title.length, 160)
  assert.equal(readActiveChatFocus(path, now + FOCUS_TTL_MS + 1).title ?? null, null)
})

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
