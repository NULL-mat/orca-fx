/**
 * Requests-view "current chat" scope.
 *
 * Orca's frame exposes no direct active-chat id, but a panel may call the
 * `agents.list` host method (`agent:read`) to learn which agent sessions are
 * active in the focused workspace. The panel passes those session ids in; the
 * snapshot supplies the readable workspace/model/last-activity context. When
 * the host reports no active session, the newest running session wins, then
 * the newest session in the snapshot (which is the most recent workspace).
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
      const sessionId =
        request && typeof request.sessionId === 'string' ? request.sessionId.trim() : ''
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

  function newest(sessions, predicate) {
    let best = null
    for (const session of sessions) {
      if (predicate && !predicate(session)) continue
      if (best === null) {
        best = session
        continue
      }
      const at = session.lastActivityAt ?? -Infinity
      const bestAt = best.lastActivityAt ?? -Infinity
      if (at > bestAt || (at === bestAt && session.requestCount > best.requestCount)) {
        best = session
      }
    }
    return best
  }

  /**
   * Ordered active agent sessions for the focused workspace, newest status
   * change first. Accepts the `agents.list` result as-is and keeps the whole
   * entry so callers can read the agent label as well as the session id.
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
   * Pick the current chat.
   *
   * `options.activeSessionIds` (newest first) come from Orca's `agents.list`
   * and win over the snapshot heuristic. The first active session is the
   * current chat even when the snapshot has no matching request rows (the
   * panel then shows its empty state). Without an active session, the newest
   * running session wins; otherwise the newest session overall is the most
   * recent workspace's chat. Returns null only when neither source names a
   * session, and the panel then shows every request.
   */
  function resolveCurrentChat(snapshot, options = {}) {
    const sessions = summarizeSessions(snapshot?.requests)
    const activeIds = [
      ...new Set(
        (Array.isArray(options.activeSessionIds) ? options.activeSessionIds : []).filter(
          (id) => typeof id === 'string' && id
        )
      )
    ]

    if (activeIds.length) {
      const activeId = activeIds[0]
      const match = sessions.find((session) => session.sessionId === activeId)
      return match
        ? { ...match, source: 'agent' }
        : {
            sessionId: activeId,
            workspaceId: null,
            workspaceName: null,
            model: null,
            requestCount: 0,
            lastActivityAt: null,
            running: true,
            source: 'agent'
          }
    }

    if (!sessions.length) return null

    const running = newest(sessions, (session) => session.running)
    if (running) return { ...running, source: 'running' }

    return { ...newest(sessions), source: 'recent' }
  }

  /**
   * Apply the Requests scope to already-fetched rows. `current` keeps only the
   * selected session; `all` (or no current chat) keeps every row.
   */
  function scopeRequests(requests, scope, currentChat) {
    const rows = Array.isArray(requests) ? requests : []
    if (scope !== 'current' || !currentChat?.sessionId) return rows
    return rows.filter((request) => request?.sessionId === currentChat.sessionId)
  }

  global.OrcaFxRequestsScope = Object.freeze({
    activeAgents,
    activeSessionIds,
    summarizeSessions,
    resolveCurrentChat,
    scopeRequests
  })
})(typeof globalThis !== 'undefined' ? globalThis : this)
