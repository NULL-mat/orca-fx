/**
 * Requests-view "current chat" scope.
 *
 * Orca's host API exposes a focused *workspace* and every agent in it, but no
 * focused terminal/tab. Ordering `agents.list` by `stateStartedAt` therefore
 * picks whichever agent changed state last, not the chat the person is reading:
 * a background worker can fill the Requests table and the foreground chat can
 * look empty. This module no longer guesses.
 *
 * The injector's read-only DOM probe writes the focused tab's session id to
 * `ui-focus.json`; the worker returns it as `dashboard.focus`, and the panel
 * passes it here as `options.focus`. Without that explicit id this resolver
 * returns null, so the UI shows a recoverable "current chat unavailable" state
 * instead of mislabelling the newest active session.
 *
 * Every id returned here was reported by Orca or by a snapshot request row;
 * nothing is fabricated. This file is a classic script so the panel can load it
 * with `<script src>` and the tests can run it in a vm context without a DOM.
 */
;(function (global) {
  'use strict'

  const ACTIVE_STATES = new Set(['working', 'blocked', 'waiting'])

  function asTime(value) {
    return typeof value === 'number' && Number.isFinite(value) ? value : null
  }

  function asId(value) {
    return typeof value === 'string' && value.trim() ? value.trim() : null
  }

  function requestTime(request) {
    return asTime(request?.completedAt) ?? asTime(request?.startedAt)
  }

  function isActiveAgent(agent) {
    return Boolean(
      agent &&
        typeof agent.sessionId === 'string' &&
        agent.sessionId &&
        ACTIVE_STATES.has(agent.state)
    )
  }

  /**
   * Collapse request rows into one record per session id. The newest request
   * supplies the workspace/model/last-activity context so the panel can show a
   * readable label instead of a raw UUID.
   */
  function summarizeSessions(requests) {
    const sessions = new Map()
    for (const request of Array.isArray(requests) ? requests : []) {
      const sessionId = asId(request && request.sessionId)
      if (!sessionId) continue

      let session = sessions.get(sessionId)
      if (!session) {
        session = {
          sessionId,
          workspaceId: null,
          workspaceName: null,
          model: null,
          requestCount: 0,
          lastActivityAt: null,
          running: false
        }
        sessions.set(sessionId, session)
      }

      session.requestCount += 1
      if (request.state === 'running') session.running = true

      // Fallbacks keep a workspace/model even when only older rows carry one.
      session.workspaceId = session.workspaceId ?? request.workspaceId ?? null
      session.workspaceName = session.workspaceName ?? request.workspaceName ?? null
      session.model = session.model ?? request.model ?? null

      const at = requestTime(request)
      if (at !== null && (session.lastActivityAt === null || at > session.lastActivityAt)) {
        session.lastActivityAt = at
        session.workspaceId = request.workspaceId ?? session.workspaceId
        session.workspaceName = request.workspaceName ?? session.workspaceName
        session.model = request.model ?? session.model
      }
    }
    return [...sessions.values()]
  }

  /** How many rows carry a real session id; old/foreign rows may not. */
  function sessionIdentityCount(requests) {
    let count = 0
    for (const request of Array.isArray(requests) ? requests : []) {
      if (asId(request && request.sessionId)) count += 1
    }
    return count
  }

  /**
   * Ordered active agent sessions for the focused workspace, newest status
   * change first. Kept for callers that need an activity view; it is not used
   * to decide which chat is current.
   */
  function activeAgents(agents) {
    const seen = new Set()
    return (Array.isArray(agents) ? agents : [])
      .filter(isActiveAgent)
      .sort((a, b) => (asTime(b.stateStartedAt) ?? 0) - (asTime(a.stateStartedAt) ?? 0))
      .filter((agent) => {
        if (seen.has(agent.sessionId)) return false
        seen.add(agent.sessionId)
        return true
      })
  }

  /**
   * Ordered session ids for the focused workspace's active agents, newest
   * status change first. Accepts the `agents.list` result as-is.
   */
  function activeSessionIds(agents) {
    return activeAgents(agents).map((agent) => agent.sessionId)
  }

  /**
   * Every real session Orca listed, including idle and done. The current chat
   * may be a finished conversation, so filtering to "active" states would hide
   * the very session the person is reading.
   */
  function sessionsFromAgents(agents) {
    const seen = new Set()
    const rows = []
    for (const agent of Array.isArray(agents) ? agents : []) {
      const sessionId = asId(agent && agent.sessionId)
      if (!sessionId || seen.has(sessionId)) continue
      seen.add(sessionId)
      rows.push({
        sessionId,
        agent: asId(agent.agent),
        title: asId(agent.title) || asId(agent.task && agent.task.title),
        state: asId(agent.state),
        stateStartedAt: asTime(agent.stateStartedAt),
        terminalId: asId(agent.terminalId),
        workspaceId: asId(agent.workspaceId),
        workspaceName: asId(agent.workspaceName)
      })
    }
    return rows.sort((a, b) => (b.stateStartedAt ?? 0) - (a.stateStartedAt ?? 0))
  }

  /**
   * Accept only an explicit, fresh focus from the injector bridge. Anything
   * else is "no reliable foreground evidence".
   */
  function normalizeFocus(focus) {
    if (!focus || typeof focus !== 'object') return null
    if (focus.available !== true) return null
    const sessionId = asId(focus.sessionId)
    if (!sessionId) return null
    return {
      sessionId,
      workspaceId: asId(focus.workspaceId),
      at: asTime(focus.at),
      source: 'focus'
    }
  }

  /**
   * Pick the current chat from the explicit focused-tab session only.
   *
   * `options.focus` is `dashboard.focus` (`{ available, sessionId, … }`).
   * `options.agents` are real `agents.list` rows; they enrich the label but
   * never choose the session. Returns null when no explicit id is available.
   */
  function resolveCurrentChat(snapshot, options = {}) {
    const focus = normalizeFocus(options.focus)
    if (!focus) return null

    const sessions = summarizeSessions(snapshot?.requests)
    const match = sessions.find((session) => session.sessionId === focus.sessionId) || null
    const agent =
      (Array.isArray(options.agents) ? options.agents : []).find(
        (row) => row && row.sessionId === focus.sessionId
      ) || null

    const state = asId(agent && agent.state)
    return {
      sessionId: focus.sessionId,
      workspaceId:
        (match && match.workspaceId) ||
        (agent && asId(agent.workspaceId)) ||
        focus.workspaceId ||
        null,
      workspaceName:
        (match && match.workspaceName) || (agent && asId(agent.workspaceName)) || null,
      model: (match && match.model) || null,
      requestCount: match ? match.requestCount : 0,
      lastActivityAt: match ? match.lastActivityAt : null,
      running: match ? match.running : state === 'working',
      agent: asId(agent && agent.agent),
      title: asId(agent && agent.title) || asId(agent && agent.task && agent.task.title),
      state,
      source: 'focus'
    }
  }

  /**
   * Apply the Requests scope to already-fetched rows. `current` keeps only the
   * selected session; `all` (or no current chat) keeps every row. The panel
   * also asks the worker to filter by session before its 200-row limit; this
   * client-side pass keeps the rendered snapshot consistent.
   */
  function scopeRequests(requests, scope, currentChat) {
    const rows = Array.isArray(requests) ? requests : []
    if (scope !== 'current' || !currentChat?.sessionId) return rows
    return rows.filter((request) => request?.sessionId === currentChat.sessionId)
  }

  /**
   * Restore the scope that was active before a Guard-session drill-down.
   * A prior explicit "all" wins; otherwise a real current chat can be followed
   * again. When neither is available the result is an explicit all so the UI
   * does not silently claim a chat.
   */
  function restoreScope(previous, hasCurrentChat) {
    const scope = previous && typeof previous === 'object' ? previous.scope : null
    if (scope === 'all') return { scope: 'all', explicit: true }
    if (scope === 'current') {
      return {
        scope: hasCurrentChat ? 'current' : 'all',
        explicit: previous.explicit === true
      }
    }
    return {
      scope: hasCurrentChat ? 'current' : 'all',
      explicit: hasCurrentChat ? false : true
    }
  }

  global.OrcaFxRequestsScope = Object.freeze({
    activeAgents,
    activeSessionIds,
    sessionsFromAgents,
    summarizeSessions,
    sessionIdentityCount,
    normalizeFocus,
    resolveCurrentChat,
    scopeRequests,
    restoreScope
  })
})(typeof globalThis !== 'undefined' ? globalThis : this)
