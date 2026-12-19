#!/usr/bin/env node
/**
 * Node-side bridge for the status signal engine.
 *
 * The renderer is `panels/dashboard/status-fx.js`, a classic script shared by
 * the dashboard preview and the CDP injector. This wrapper hosts it inside
 * Orca: it finds the real status bar and the real session surfaces, maps their
 * authoritative status attributes onto the six state keys, feeds measured
 * activity samples and tears every canvas down again.
 *
 * No state is inferred. A status is only painted when the live worker file or
 * a `data-agent-activity-status` attribute names it; otherwise the host stays
 * untouched (or the configured idle baseline is drawn).
 */
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const STATUS_FX_ENGINE_PATH = fileURLToPath(
  new URL('../panels/dashboard/status-fx.js', import.meta.url)
)

let cached = null

export function readStatusFxEngine() {
  try {
    const stat = statSync(STATUS_FX_ENGINE_PATH)
    const stamp = `${stat.mtimeMs}:${stat.size}`
    if (cached && cached.stamp === stamp) return cached.source
    const source = readFileSync(STATUS_FX_ENGINE_PATH, 'utf8')
    cached = { stamp, source }
    return source
  } catch {
    return cached?.source ?? ''
  }
}

/**
 * The expression evaluated in Orca's renderer. `settings` and `live` are plain
 * JSON values so the manager can be re-applied without rebuilding the engine.
 */
export function buildStatusFxSource(settings = {}, live = {}) {
  const engine = readStatusFxEngine()
  if (!engine.trim()) return 'false'
  // The version must change with the bridge code too, not only the engine:
  // otherwise a renderer keeps the previous apply() closure after an update.
  const build = createHash('sha1')
    .update(engine)
    .update(buildStatusFxSource.toString())
    .digest('hex')
    .slice(0, 12)
  return `;(() => {
  const ENGINE_BUILD = '${build}'
  if (!window.OrcaStatusFX || window.OrcaStatusFX.build !== ENGINE_BUILD) {
    try {
      ${engine}
      window.OrcaStatusFX.build = ENGINE_BUILD
    } catch (error) {
      try { console.warn('[powertools-status-fx-engine]', error) } catch {}
    }
  }
  const engine = window.OrcaStatusFX
  if (!engine) return
  const VERSION = 'status-fx:5:${build}'
  let settings = ${JSON.stringify(settings)}
  const liveIn = ${JSON.stringify(live)}
  const existing = window.__powertoolsStatusFx
  if (existing && existing.version === VERSION) {
    try {
      existing.apply(settings, liveIn)
      return
    } catch {
      // Fall through to a clean rebuild.
    }
  }
  existing?.dispose?.()

  const root = document.documentElement
  const STATUS_MAP = settings.statusMap || {}
  const ALL_STATES = ['working','waiting','approval','completed','failed','idle']
  const now = () => Date.now()
  const mapState = (raw) => {
    const key = String(raw == null ? '' : raw).trim().toLowerCase()
    return ALL_STATES.includes(STATUS_MAP[key]) ? STATUS_MAP[key] : 'idle'
  }
  const valid = (value) => typeof value === 'number' && Number.isFinite(value)
  const clamp01 = (value) => Math.min(1, Math.max(0, value))

  let live = normalizeLive(liveIn)
  function normalizeLive(raw) {
    const source = raw && typeof raw === 'object' ? raw : {}
    const sessions = Array.isArray(source.sessions)
      ? source.sessions
          .filter((row) => row && typeof row === 'object' && typeof row.sessionId === 'string')
          .slice(0, 64)
          .map((row) => ({
            sessionId: row.sessionId,
            state: typeof row.state === 'string' ? row.state : null,
            at: valid(row.at) ? row.at : null,
            agent: typeof row.agent === 'string' ? row.agent : null
          }))
      : []
    const historyRows = Array.isArray(source.history)
      ? source.history
          .filter((row) => row && ALL_STATES.includes(row.state) && valid(row.at))
          .map((row) => ({ state: row.state, at: row.at }))
          .sort((a, b) => a.at - b.at)
      : []
    const history = []
    for (const row of historyRows) {
      const last = history[history.length - 1]
      // Worker history is a transition ring; collapse repeated reports of the
      // same state and stale out-of-order timestamps before drawing it.
      if (last && (last.state === row.state || row.at <= last.at)) continue
      history.push(row)
    }
    if (history.length > 500) history.splice(0, history.length - 500)
    const activity = Array.isArray(source.activity)
      ? source.activity.filter(valid).slice(-100).map(clamp01)
      : []
    return {
      status: typeof source.status === 'string' ? source.status : null,
      statusAt: valid(source.statusAt) ? source.statusAt : null,
      sessions,
      history,
      activity
    }
  }

  let disposed = false
  let observer = null
  let rootObserver = null
  let discoverTimer = 0
  let motionQuery = null
  const status = { host: null, fx: null, state: null, at: null }
  const sidebar = new Map()
  let dataStamp = 0

  const reduced = () => {
    try {
      return motionQuery ? motionQuery.matches : false
    } catch {
      return false
    }
  }

  const lookupSession = (sessionId) => {
    if (!sessionId) return null
    for (const row of live.sessions) if (row.sessionId === sessionId) return row
    return null
  }
  const tabSessionId = (el) => {
    const id = el.getAttribute('data-tab-id') || ''
    const match = /structured-agent-session-(.+)$/.exec(id)
    return match ? match[1] : ''
  }
  const activeDomStatus = () => {
    const active = document.querySelector(
      '[data-testid="sortable-tab"][data-active="true"][data-agent-activity-status]'
    )
    if (active) {
      return {
        state: mapState(active.getAttribute('data-agent-activity-status')),
        at: null
      }
    }
    if (document.querySelector('[data-native-chat-working="true"]')) {
      return { state: 'working', at: null }
    }
    return null
  }
  const statusBarState = () => {
    // The focused chat tab carries the state of the conversation the person
    // is looking at. Worker status events cover every terminal/pane in the
    // app, so they are only a fallback when no focused tab is exposed.
    const focused = activeDomStatus()
    if (focused) return focused
    const current = live.status
      ? { state: mapState(live.status), at: live.statusAt || null }
      : null
    const latest = live.history.length ? live.history[live.history.length - 1] : null
    if (current) {
      // A real transition newer than the polled status wins.
      if (latest && current.at !== null && latest.at > current.at) {
        return { state: latest.state, at: latest.at }
      }
      return current
    }
    // A persisted history without a current status is not live truth: do not
    // resurrect the last historical state when the worker has no active agent.
    return { state: 'idle', at: null }
  }

  const baseOptions = () => {
    const mode = settings.mode === 'uniform' ? 'uniform' : 'perState'
    return {
      mode,
      style: settings.effect || 'particle',
      mapping: settings.mapping || {},
      position: settings.position || 'both',
      brightness: valid(settings.brightness) ? settings.brightness : 0.65,
      speed: valid(settings.speed) ? settings.speed : 0.45,
      thickness: valid(settings.thickness) ? settings.thickness : 4,
      density: valid(settings.density) ? settings.density : 1,
      trail: valid(settings.trail) ? settings.trail : 1,
      glow: valid(settings.glow) ? settings.glow : 0.6,
      fps: valid(settings.fps) ? settings.fps : 45,
      animated: settings.animated !== false,
      enabled: true,
      // The global colour belongs to uniform mode; per-state mode uses the
      // state binding colour or the state default.
      color: mode === 'uniform' ? settings.color || null : null,
      activityDynamic: true
    }
  }
  // Raw Orca signals that share one of the six configured states still carry
  // distinct urgency. These multipliers refine the user's parameters instead
  // of overriding the selected style.
  const RAW_MOODS = {
    monitoring: { speed: 0.78, glow: 0.85, density: 0.9 },
    permission: { speed: 1.12, glow: 1.08 },
    needs: { speed: 1.12, glow: 1.08 },
    approval: { speed: 1.08 },
    blocked: { speed: 0.9, brightness: 0.95 },
    waiting: { speed: 0.92 },
    interrupted: { speed: 0.82, brightness: 0.9 },
    unconfirmed: { speed: 0.82, brightness: 0.9 },
    done: { speed: 0.95 },
    unread: { speed: 0.95 },
    failed: { speed: 0.9 }
  }
  const sidebarOptions = (raw) => {
    const base = baseOptions()
    const mood = RAW_MOODS[String(raw == null ? '' : raw).trim().toLowerCase()]
    if (!mood) return base
    return {
      ...base,
      speed: Math.min(2, base.speed * (mood.speed || 1)),
      brightness: Math.min(1, base.brightness * (mood.brightness || 1)),
      density: Math.min(2, Math.max(0.2, base.density * (mood.density || 1))),
      glow: Math.min(1, base.glow * (mood.glow || 1))
    }
  }

  function textRect(el) {
    if (!el || !document.createRange) return null
    try {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      const range = document.createRange()
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      let node
      while ((node = walker.nextNode())) {
        if (!node.nodeValue || !node.nodeValue.trim()) continue
        range.selectNodeContents(node)
        const rect = range.getBoundingClientRect()
        if (rect.width < 1 || rect.height < 1) continue
        minX = Math.min(minX, rect.left)
        minY = Math.min(minY, rect.top)
        maxX = Math.max(maxX, rect.right)
        maxY = Math.max(maxY, rect.bottom)
      }
      if (minX === Infinity) return null
      return { left: minX, top: minY, right: maxX, bottom: maxY }
    } catch {
      return null
    }
  }

  /**
   * The local energy slot follows what the host actually occupies. For the
   * status bar that is the measured usage area; for a session tab it is the
   * union of the real text nodes. Never a hard-coded guess about an empty box.
   */
  function localRectFor(host) {
    const hostRect = host.getBoundingClientRect()
    if (!hostRect.width || !hostRect.height) return null
    let target = null
    if (host.matches('[data-orca-status-bar]')) {
      target = host.querySelector('[data-usage-area]') || host.firstElementChild
    }
    let rect = target ? target.getBoundingClientRect() : null
    if (!rect || rect.width < 2 || rect.height < 2) {
      const union = textRect(host)
      rect = union
        ? {
            left: union.left,
            top: union.top,
            width: union.right - union.left,
            height: union.bottom - union.top
          }
        : null
    }
    if (!rect || rect.width < 2) return null
    const x = Math.max(0, rect.left - hostRect.left)
    const y = Math.max(0, rect.top - hostRect.top)
    const w = Math.min(rect.width, hostRect.width - x)
    const h = Math.min(rect.height, hostRect.height - y)
    if (w < 4 || h < 2) return null
    return { x, y, w: Math.min(w, 160), h }
  }

  function destroyStatus() {
    try {
      status.fx?.destroy()
    } catch {}
    status.fx = null
    status.host = null
    status.state = null
    status.at = null
  }

  // The bottom status bar is no longer a target surface: its native layout
  // stays untouched. The same effect still paints the session labels in the
  // sidebar, top tabs and active worktree card below.
  function syncStatus() {
    if (disposed) return
    destroyStatus()
  }

  // A worktree card exposes its own session state: the slot carries working /
  // monitoring / needs / failed / unread / time, and the mark badge refines
  // working into monitoring or needs. Never substitute another card's status.
  function cardSignal(el) {
    const badge = el.querySelector('[data-agent-mark-badge]')
    if (badge) return String(badge.getAttribute('data-agent-mark-badge') || '').trim().toLowerCase()
    if (el.querySelector('[data-agent-spinner]')) return 'working'
    // Orca's v2 card draws an unread result as an sr-only title prefix and has
    // no data attribute for it; the older layout exposes the lane marker.
    if (
      el.querySelector(
        '[data-worktree-status-lane-unread], [data-worktree-unread-alert], span.sr-only'
      )
    ) {
      return 'unread'
    }
    // The slot lives on a child span, and a card can also carry a separate
    // time slot; the session signal wins over the clock.
    const slots = Array.from(el.querySelectorAll('[data-worktree-card-slot]')).map((node) =>
      String(node.getAttribute('data-worktree-card-slot') || '').trim().toLowerCase()
    )
    const root = String(el.getAttribute('data-worktree-card-slot') || '').trim().toLowerCase()
    if (root) slots.unshift(root)
    return slots.find((value) => value && value !== 'time' && value !== 'quiet') || slots[0] || ''
  }

  function cardState(el) {
    const raw = cardSignal(el)
    if (!raw || raw === 'time' || raw === 'quiet' || raw === 'offline') {
      // The active worktree still owns the configured idle baseline; quiet
      // background cards stay untouched instead of animating every row.
      return el.hasAttribute('data-worktree-card-active')
        ? { state: 'idle', raw: 'idle', at: null }
        : null
    }
    if (raw === 'needs') return { state: 'approval', raw, at: null }
    return { state: mapState(raw), raw, at: null }
  }

  function tabState(el) {
    // The tab attribute is the live projection of the focused pane's agent
    // status. A matching live session only adds its real transition time.
    const raw = el.getAttribute('data-agent-activity-status')
    if (raw) {
      const session = lookupSession(tabSessionId(el))
      return {
        state: mapState(raw),
        raw: String(raw).trim().toLowerCase(),
        at: session && session.at ? session.at : null
      }
    }
    const session = lookupSession(tabSessionId(el))
    if (session && session.state) {
      return { state: mapState(session.state), raw: session.state, at: session.at || null }
    }
    if (el.querySelector('[data-native-chat-working="true"]')) {
      return { state: 'working', raw: 'working', at: null }
    }
    return el.getAttribute('data-active') === 'true'
      ? { state: 'idle', raw: 'idle', at: null }
      : null
  }

  function sidebarState(el) {
    return el.matches('[data-testid="sortable-tab"]') ? tabState(el) : cardState(el)
  }

  function destroySurface(el) {
    const state = sidebar.get(el)
    if (!state) return
    try {
      state.fx.destroy()
    } catch {}
    sidebar.delete(el)
  }

  function destroySidebar() {
    for (const el of Array.from(sidebar.keys())) destroySurface(el)
  }

  function mountSurface(el) {
    if (sidebar.has(el)) return true
    if (!el.isConnected || el.clientWidth < 8 || el.clientHeight < 4) return false
    const initial = sidebarState(el)
    if (!initial) return false
    try {
      const fx = engine.mount(el, {
        ...sidebarOptions(initial.raw),
        state: initial.state,
        at: initial.at
      })
      try {
        fx.setHistory(live.history)
        fx.setActivitySamples(live.activity)
      } catch {}
      sidebar.set(el, {
        fx,
        state: initial.state,
        raw: initial.raw,
        at: initial.at,
        dataStamp
      })
      return true
    } catch {
      // No Canvas 2D: leave the native surface untouched.
      return false
    }
  }

  function surfaces() {
    const list = Array.from(
      document.querySelectorAll(
        '[data-testid="sortable-tab"][data-agent-activity-status]'
      )
    )
    // Every card with its own session signal gets its own track; the active
    // worktree is included even while idle so the baseline follows the
    // configured idle state. Quiet background cards stay untouched.
    for (const card of document.querySelectorAll('[data-worktree-card-surface]')) {
      if (card.hasAttribute('data-worktree-card-active') || cardSignal(card)) {
        list.push(card)
      }
    }
    return list
  }

  function syncSidebar() {
    if (disposed) return
    // The status bar effect is the single master surface: switching it off
    // clears every session track too, while sidebarBeam still allows hiding
    // the sidebar/top-tab tracks on their own.
    if (settings.statusEnabled === false || settings.sidebarEnabled === false) {
      destroySidebar()
      return
    }
    const wanted = new Set(surfaces())
    // A card can lose its active flag or its session signal while staying
    // connected; its canvas must go with it.
    for (const el of Array.from(sidebar.keys())) {
      if (!el.isConnected || !wanted.has(el)) destroySurface(el)
    }
    for (const el of wanted) {
      if (!mountSurface(el)) continue
      const entry = sidebar.get(el)
      if (!entry) continue
      try {
        const next = sidebarState(el)
        if (!next) {
          destroySurface(el)
          continue
        }
        entry.fx.update(sidebarOptions(next.raw))
        if (entry.dataStamp !== dataStamp) {
          entry.fx.setHistory(live.history)
          entry.fx.setActivitySamples(live.activity)
          entry.dataStamp = dataStamp
        }
        if (next.state !== entry.state) {
          entry.fx.setState(next.state, next.at)
          entry.state = next.state
        }
        entry.raw = next.raw
        entry.at = next.at
        if ((settings.position || 'both') === 'local') {
          entry.fx.setLocalRect(localRectFor(el))
        } else {
          entry.fx.setLocalRect(null)
        }
        entry.fx.reposition()
      } catch {
        destroySurface(el)
      }
    }
  }

  function publishFlags() {
    if (status.fx) root.dataset.powertoolsStatusFxCanvas = 'on'
    else delete root.dataset.powertoolsStatusFxCanvas
    if (sidebar.size) root.dataset.powertoolsSidebarCanvas = 'on'
    else delete root.dataset.powertoolsSidebarCanvas
  }

  function sync() {
    if (disposed) return
    syncStatus()
    syncSidebar()
    publishFlags()
  }

  function scheduleDiscover() {
    if (disposed || discoverTimer) return
    discoverTimer = setTimeout(() => {
      discoverTimer = 0
      sync()
    }, 160)
  }

  const api = {
    version: VERSION,
    apply(nextSettings, nextLive) {
      if (disposed) return
      settings = nextSettings && typeof nextSettings === 'object' ? nextSettings : {}
      live = normalizeLive(nextLive)
      dataStamp += 1
      sync()
    },
    sync,
    diagnostics() {
      const statusStats = status.fx ? status.fx.stats() : null
      let sidebarCanvases = 0
      let sidebarHistory = 0
      let sidebarActivity = 0
      const sidebarStates = []
      for (const state of sidebar.values()) {
        try {
          const stats = state.fx.stats()
          if (stats.visible) sidebarCanvases += 1
          sidebarHistory += stats.history || 0
          sidebarActivity += stats.activity || 0
          sidebarStates.push({
            state: stats.state,
            raw: state.raw,
            style: stats.style,
            speed: stats.speed,
            energy: stats.energy
          })
        } catch {}
      }
      return {
        status: statusStats,
        sidebar: {
          surfaces: sidebar.size,
          visible: sidebarCanvases,
          history: sidebarHistory,
          activity: sidebarActivity,
          states: sidebarStates
        },
        position: settings.position || 'both',
        sidebarPosition: settings.position || 'both',
        mode: settings.mode === 'uniform' ? 'uniform' : 'perState',
        reduced: reduced(),
        hidden: document.hidden === true,
        liveStatus: live.status,
        liveSessions: live.sessions.length,
        liveHistory: live.history.length,
        liveActivity: live.activity.length
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      if (discoverTimer) clearTimeout(discoverTimer)
      discoverTimer = 0
      destroyStatus()
      destroySidebar()
      delete root.dataset.powertoolsStatusFxCanvas
      delete root.dataset.powertoolsSidebarCanvas
      try {
        observer?.disconnect()
      } catch {}
      observer = null
      try {
        rootObserver?.disconnect()
      } catch {}
      rootObserver = null
      try {
        if (motionQuery && motionQuery.removeEventListener) {
          motionQuery.removeEventListener('change', sync)
        }
      } catch {}
      motionQuery = null
      try {
        document.removeEventListener('visibilitychange', scheduleDiscover)
        window.removeEventListener('resize', scheduleDiscover)
      } catch {}
      if (window.__powertoolsStatusFx === api) delete window.__powertoolsStatusFx
    }
  }

  try {
    motionQuery = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)')
    if (motionQuery && motionQuery.addEventListener) {
      motionQuery.addEventListener('change', sync)
    }
  } catch {
    motionQuery = null
  }
  try {
    observer = new MutationObserver(scheduleDiscover)
    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [
          'data-agent-activity-status',
          'data-native-chat-working',
          'data-active',
          'data-worktree-card-active',
          'data-worktree-card-slot',
          'data-agent-mark-badge'
        ]
      })
    } else {
      document.addEventListener(
        'DOMContentLoaded',
        () => {
          if (disposed || !document.body || !observer) return
          observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: [
              'data-agent-activity-status',
              'data-native-chat-working',
              'data-active',
              'data-worktree-card-active',
              'data-worktree-card-slot',
              'data-agent-mark-badge'
            ]
          })
          sync()
        },
        { once: true }
      )
    }
    rootObserver = new MutationObserver(scheduleDiscover)
    rootObserver.observe(root, {
      attributes: true,
      attributeFilter: ['class']
    })
    document.addEventListener('visibilitychange', scheduleDiscover)
    window.addEventListener('resize', scheduleDiscover)
  } catch {
    /* A missing observer still leaves the first sync drawing. */
  }

  window.__powertoolsStatusFx = api
  sync()
})()`
}

/** Removes the canvases, observers and dataset flags. */
export function buildStatusFxDisposeSource() {
  return `;(() => {
    try { window.__powertoolsStatusFx?.dispose?.(); } catch {}
    try { delete window.__powertoolsStatusFx; } catch {}
    try {
      const root = document.documentElement;
      delete root.dataset.powertoolsStatusFxCanvas;
      delete root.dataset.powertoolsSidebarCanvas;
      document.querySelectorAll('.orca-status-signal-layer').forEach((el) => el.remove());
    } catch {}
    return true;
  })()`
}
