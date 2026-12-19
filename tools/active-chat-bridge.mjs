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
 * The injector writes the session id, workspace id, optional visible tab
 * title, timestamp and reason to `ui-focus.json`. The probe reads tab and
 * workspace attributes and never reads the chat transcript or tool contents.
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
const MAX_TITLE_LENGTH = 160
const UNSAFE_ID = /[\s\u0000-\u001f\u007f]/

/**
 * Evaluated in Orca's renderer. It reads DOM attributes only and returns a
 * small JSON value. The injector decides what to write, so this string can be
 * reviewed without Node access.
 */
export const ACTIVE_CHAT_PROBE = `(() => {
  try {
    const activeTabSelector = '[data-testid="sortable-tab"][data-active="true"][data-tab-id]'
    const paneSelector = '[data-active-pane][data-terminal-tab-id]'
    const id = (node, key) => node?.getAttribute(key) || null
    const workspaceOf = (node) =>
      id(node.closest('[data-tab-group-strip-id][data-worktree-id], [data-tab-group-body-id][data-worktree-id]'), 'data-worktree-id') ||
      id(node.closest('[data-workspace-surface-id]'), 'data-workspace-surface-id') ||
      id(node.closest('[data-worktree-id]'), 'data-worktree-id')
    const rendered = document.querySelector('[data-rendered-active-worktree-id]')
    const workspace = id(rendered, 'data-rendered-active-worktree-id')
    const visible = (node) =>
      !node.closest('[hidden], [inert], [aria-hidden="true"], [data-worktree-surface-hidden]') &&
      node.getClientRects().length > 0
    const inWorkspace = (node) => !workspace || workspaceOf(node) === workspace
    const tabs = Array.from(document.querySelectorAll(activeTabSelector))
      .filter((node) => visible(node) && inWorkspace(node))
    const panes = Array.from(document.querySelectorAll(paneSelector))
      .filter((node) => visible(node) && inWorkspace(node))
    const empty = (reason) => ({ sessionId: null, workspaceId: workspace, tabId: null, reason })
    const read = (node) => {
      const tabId = id(node, 'data-tab-id') || id(node, 'data-terminal-tab-id')
      const workspaceId = workspaceOf(node)
      const sessionId = /^structured-agent-session-(.+)$/.exec(tabId || '')?.[1] || null
      const tab = node.matches(activeTabSelector)
        ? node
        : tabs.find((tab) => id(tab, 'data-tab-id') === tabId && workspaceOf(tab) === workspaceId)
      return {
        sessionId,
        workspaceId,
        tabId,
        title: sessionId ? id(tab, 'data-tab-title') : null,
        reason: sessionId ? 'active-tab' : 'not-agent-tab'
      }
    }
    const resolve = (nodes) => nodes.length === 1
      ? read(nodes[0])
      : empty(nodes.length ? 'ambiguous-active-tab' : 'no-active-tab')

    const active = document.activeElement
    const directTab = active?.closest(activeTabSelector)
    if (tabs.includes(directTab)) return read(directTab)
    const directPane = active?.closest('[data-terminal-tab-id]')
    if (panes.includes(directPane)) return read(directPane)

    const groupNode = active?.closest('[data-tab-group-strip-id], [data-tab-group-body-id]')
    if (groupNode && visible(groupNode) && inWorkspace(groupNode)) {
      const groupId = id(groupNode, 'data-tab-group-strip-id') || id(groupNode, 'data-tab-group-body-id')
      const groupWorkspace = workspaceOf(groupNode)
      const groupTabs = tabs.filter((tab) =>
        id(tab.closest('[data-tab-group-strip-id]'), 'data-tab-group-strip-id') === groupId &&
        workspaceOf(tab) === groupWorkspace
      )
      return resolve(groupTabs.length ? groupTabs : panes.filter((pane) =>
        id(pane.closest('[data-tab-group-body-id]'), 'data-tab-group-body-id') === groupId &&
        workspaceOf(pane) === groupWorkspace
      ))
    }

    // Orca marks every split group and leaves exactly one group without
    // data-unfocused-split-group. The host retains that selection in the sidebar.
    const groups = Array.from(document.querySelectorAll('[data-split-group]'))
      .filter((group) => visible(group) && (!rendered || rendered.contains(group)) &&
        (!workspace || id(group.closest('[data-workspace-surface-id]'), 'data-workspace-surface-id') === workspace))
    if (groups.length) {
      const focused = groups.filter((group) => !group.hasAttribute('data-unfocused-split-group'))
      if (focused.length !== 1) return empty('ambiguous-active-tab')
      const scoped = tabs.filter((tab) => tab.closest('[data-split-group]') === focused[0])
      return resolve(scoped.length ? scoped : panes.filter((pane) => pane.closest('[data-split-group]') === focused[0]))
    }
    // Older renderers have no focused-group marker. A single visible pane
    // or tab is evidence, but several active candidates are ambiguous.
    return resolve(panes.length ? panes : tabs)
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

function cleanTitle(value) {
  if (typeof value !== 'string') return null
  return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, MAX_TITLE_LENGTH) || null
}

/** Normalize the probe value without inventing a session. */
export function normalizeProbeResult(value, now = Date.now()) {
  const source = value && typeof value === 'object' ? value : {}
  const sessionId = cleanId(source.sessionId)
  const workspaceId = cleanId(source.workspaceId)
  const title = sessionId ? cleanTitle(source.title) : null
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
    ...(title ? { title } : {}),
    at: Number.isFinite(now) ? now : Date.now(),
    source: sessionId ? FOCUS_SOURCE : null,
    reason: sessionId ? 'active-tab' : reason
  }
}

/** Stable change key; a heartbeat with the same ids does not rewrite the file. */
export function focusKey(state) {
  const value = state && typeof state === 'object' ? state : {}
  return `${value.sessionId ?? ''}\u0000${value.workspaceId ?? ''}\u0000${value.reason ?? ''}\u0000${value.title ?? ''}`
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
  const title = cleanTitle(raw.title)
  return {
    available: true,
    sessionId: record.sessionId,
    workspaceId: record.workspaceId,
    ...(title ? { title } : {}),
    at: record.at,
    source: record.source,
    reason: 'active-tab',
    generatedAt
  }
}
