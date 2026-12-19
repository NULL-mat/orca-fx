#!/usr/bin/env node
/**
 * Read-only "which chat is in front" bridge.
 *
 * Orca's host API deliberately exposes a focused *workspace* (`workspace.readContext`)
 * and every agent in it (`agents.list`), but no focused terminal or tab. Guessing
 * from `agents.list` order paints a background agent as the current chat, which is
 * exactly the bug this bridge removes.
 *
 * The renderer already marks the focused tab (`[data-testid="sortable-tab"][data-active="true"]`)
 * and its tab id carries the agent session id (`structured-agent-session-<id>`).
 * The injector evaluates the tiny probe below and writes only that id, the tab
 * strip's workspace id and a timestamp to `ui-focus.json`. No prompt, message,
 * tool input/output, file path or credential is read or written.
 *
 * The panel's worker reads the file and exposes it as `dashboard.focus`; the
 * Requests view treats a missing or stale file as "current chat unavailable"
 * rather than falling back to the newest activity.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const FOCUS_FILE_NAME = 'ui-focus.json'
/** The injector probes every few seconds; a minute of silence means stale. */
export const FOCUS_TTL_MS = 60_000
export const FOCUS_SOURCE = 'active-tab'

const MAX_ID_LENGTH = 512
const UNSAFE_ID = /[\s\u0000-\u001f\u007f]/

/**
 * Evaluated in Orca's renderer. It reads DOM attributes only and returns a
 * small JSON value. The injector decides what to write, so this string can be
 * reviewed without Node access.
 */
export const ACTIVE_CHAT_PROBE = `(() => {
  try {
    const parse = (raw) => {
      const match = /^structured-agent-session-(.+)$/.exec(raw || '')
      return match && match[1] ? match[1] : null
    }
    const stripOf = (node) =>
      node && node.closest
        ? node.closest('[data-tab-group-strip-id][data-worktree-id]') ||
          node.closest('[data-worktree-id]')
        : null
    // Split panes: Orca marks the focused pane's title bar. Its tab id is the
    // one the person is actually reading, unlike the first active tab in the
    // document.
    let panes = Array.from(
      document.querySelectorAll('[data-active-pane][data-terminal-tab-id]')
    )
    if (panes.length > 1) {
      const focused = document.activeElement && document.activeElement.closest
        ? document.activeElement.closest('[data-active-pane]')
        : null
      if (focused) {
        panes = [focused]
      } else {
        // A click on a tab makes that tab the active element; match its id to
        // the pane that actually owns it before falling back to a strip.
        const activeTab =
          document.activeElement && document.activeElement.closest
            ? document.activeElement.closest('[data-terminal-tab-id], [data-tab-id]')
            : null
        const activeTabId = activeTab
          ? activeTab.getAttribute('data-terminal-tab-id') ||
            activeTab.getAttribute('data-tab-id')
          : null
        const byTab = activeTabId
          ? panes.find((pane) => pane.getAttribute('data-terminal-tab-id') === activeTabId)
          : null
        if (byTab) {
          panes = [byTab]
        } else {
          const strip = stripOf(document.activeElement)
          const scoped = strip ? panes.filter((pane) => stripOf(pane) === strip) : []
          if (scoped.length === 1) panes = scoped
        }
      }
    }
    if (panes.length > 1) {
      return { sessionId: null, workspaceId: null, tabId: null, reason: 'ambiguous-active-tab' }
    }
    if (panes.length === 1) {
      const pane = panes[0]
      const raw = pane.getAttribute('data-terminal-tab-id') || ''
      const sessionId = parse(raw)
      const strip = stripOf(pane)
      if (!sessionId) {
        return { sessionId: null, workspaceId: null, tabId: raw || null, reason: 'not-agent-tab' }
      }
      return {
        sessionId,
        workspaceId: strip ? strip.getAttribute('data-worktree-id') : null,
        tabId: raw,
        reason: 'active-tab'
      }
    }
    const tabs = Array.from(
      document.querySelectorAll('[data-testid="sortable-tab"][data-active="true"]')
    )
    const visible = tabs.filter((tab) => {
      try {
        return tab.getClientRects().length > 0
      } catch {
        return true
      }
    })
    const read = (tab) => {
      const raw = tab.getAttribute('data-tab-id') || ''
      const strip = stripOf(tab)
      return {
        sessionId: parse(raw),
        workspaceId: strip ? strip.getAttribute('data-worktree-id') : null,
        tabId: raw || null
      }
    }
    const candidates = visible.map(read).filter((item) => item.sessionId)
    if (candidates.length === 1) return { ...candidates[0], reason: 'active-tab' }
    if (candidates.length > 1) {
      try {
        const strip = stripOf(document.activeElement)
        const workspaceId = strip ? strip.getAttribute('data-worktree-id') : null
        if (workspaceId) {
          const scoped = candidates.filter((item) => item.workspaceId === workspaceId)
          if (scoped.length === 1) return { ...scoped[0], reason: 'active-tab' }
        }
      } catch {}
      return { sessionId: null, workspaceId: null, tabId: null, reason: 'ambiguous-active-tab' }
    }
    if (visible.length) {
      return { sessionId: null, workspaceId: null, tabId: null, reason: 'not-agent-tab' }
    }
    return { sessionId: null, workspaceId: null, tabId: null, reason: 'no-active-tab' }
  } catch {
    return { sessionId: null, workspaceId: null, tabId: null, reason: 'probe-failed' }
  }
})()`

function cleanId(value) {
  if (typeof value !== 'string') return null
  const id = value.trim()
  if (!id || id.length > MAX_ID_LENGTH || UNSAFE_ID.test(id)) return null
  return id
}

/** Normalize the probe value without inventing a session. */
export function normalizeProbeResult(value, now = Date.now()) {
  const source = value && typeof value === 'object' ? value : {}
  const sessionId = cleanId(source.sessionId)
  const workspaceId = cleanId(source.workspaceId)
  const reason =
    typeof source.reason === 'string' && source.reason
      ? source.reason
      : sessionId
        ? 'active-tab'
        : 'no-active-tab'
  return {
    version: 1,
    sessionId,
    workspaceId,
    at: Number.isFinite(now) ? now : Date.now(),
    source: sessionId ? FOCUS_SOURCE : null,
    reason: sessionId ? 'active-tab' : reason
  }
}

/** Stable change key; a heartbeat with the same ids does not rewrite the file. */
export function focusKey(state) {
  const value = state && typeof state === 'object' ? state : {}
  return `${value.sessionId ?? ''}\u0000${value.workspaceId ?? ''}\u0000${value.reason ?? ''}`
}

function validRecord(value) {
  const raw = value && typeof value === 'object' ? value : {}
  const sessionId = cleanId(raw.sessionId)
  const workspaceId = cleanId(raw.workspaceId)
  const at =
    typeof raw.at === 'number' && Number.isFinite(raw.at) && raw.at > 0 ? raw.at : null
  const source = raw.source === FOCUS_SOURCE ? FOCUS_SOURCE : null
  const reason = typeof raw.reason === 'string' && raw.reason ? raw.reason : null
  return { sessionId, workspaceId, at, source, reason }
}

export function writeActiveChatFocus(path, state, now = Date.now()) {
  const record = {
    ...normalizeProbeResult(state, now),
    version: 1
  }
  const body = `${JSON.stringify(record, null, 2)}\n`
  mkdirSync(dirname(path), { recursive: true })
  const temporary = `${path}.${process.pid}.tmp`
  try {
    writeFileSync(temporary, body, 'utf8')
    renameSync(temporary, path)
  } catch {
    try {
      unlinkSync(temporary)
    } catch {
      // Nothing to clean up.
    }
    // Windows can refuse the replace while a reader holds the file briefly.
    writeFileSync(path, body, 'utf8')
  }
  return record
}

/**
 * Read `ui-focus.json` for the worker. A missing, malformed, empty or stale
 * record is reported honestly instead of being treated as a chat.
 */
export function readActiveChatFocus(path, now = Date.now()) {
  const generatedAt = Number.isFinite(now) ? now : Date.now()
  if (!existsSync(path)) {
    return {
      available: false,
      sessionId: null,
      workspaceId: null,
      at: null,
      source: null,
      reason: 'focus-missing',
      generatedAt
    }
  }
  let raw
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return {
      available: false,
      sessionId: null,
      workspaceId: null,
      at: null,
      source: null,
      reason: 'focus-unreadable',
      generatedAt
    }
  }
  const record = validRecord(raw)
  if (!record.sessionId || !record.at) {
    return {
      available: false,
      sessionId: null,
      workspaceId: record.workspaceId,
      at: record.at,
      source: record.source,
      reason: record.reason || 'not-agent-tab',
      generatedAt
    }
  }
  if (generatedAt - record.at > FOCUS_TTL_MS || record.at > generatedAt + FOCUS_TTL_MS) {
    return {
      available: false,
      sessionId: null,
      workspaceId: record.workspaceId,
      at: record.at,
      source: record.source,
      reason: 'focus-stale',
      generatedAt
    }
  }
  return {
    available: true,
    sessionId: record.sessionId,
    workspaceId: record.workspaceId,
    at: record.at,
    source: record.source,
    reason: 'active-tab',
    generatedAt
  }
}
