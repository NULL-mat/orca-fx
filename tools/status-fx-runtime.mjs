#!/usr/bin/env node
/**
 * Node-side bridge for the status signal engine.
 *
 * The renderer is `panels/dashboard/status-fx.js`, a classic script shared by
 * the dashboard preview and the CDP injector. This wrapper hosts it inside
 * Orca: it finds the real status bar and the real session surfaces, maps their
 * authoritative status attributes onto the eight state keys, feeds measured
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
  const build = createHash('sha1').update(engine).digest('hex').slice(0, 12)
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
  const VERSION = 'status-fx:2:${build}'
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
  const ALL_STATES = ['working','thinking','tool','waiting','approval','completed','failed','idle']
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
    const history = Array.isArray(source.history)
      ? source.history
          .filter((row) => row && ALL_STATES.includes(row.state) && valid(row.at))
          .slice(-500)
          .map((row) => ({ state: row.state, at: row.at }))
      : []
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
    // A real transition is the newest truth. agents.list can lag behind the
    // event that just arrived, so use history when it is at least as new.
    const latest = live.history.length ? live.history[live.history.length - 1] : null
    if (latest && (!live.statusAt || latest.at >= live.statusAt)) {
      return { state: latest.state, at: latest.at }
    }
    if (live.status) {
      return { state: mapState(live.status), at: live.statusAt || null }
    }
    return activeDomStatus() || { state: 'idle', at: null }
  }

  const baseOptions = () => ({
    mode: settings.mode === 'uniform' ? 'uniform' : 'perState',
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
    color: settings.color || null
  })
  const sidebarOptions = () => {
    const base = baseOptions()
    // The sidebar has its own style and position controls. The per-state
    // mapping drives the status bar, not the session tracks: every session
    // row keeps the chosen sidebar style, and the real per-session state only
    // changes the animation intensity/colour through uniform mode.
    const palette = Array.isArray(settings.paletteColors) ? settings.paletteColors : []
    base.mode = 'uniform'
    base.style = settings.sidebarStyle || 'particle'
    base.color = settings.color || palette[0] || null
    base.position = settings.sidebarPosition || 'both'
    return base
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

  function syncStatus() {
    if (disposed) return
    if (settings.statusEnabled === false) {
      destroyStatus()
      return
    }
    const host = document.querySelector('[data-orca-status-bar]')
    if (!host) {
      destroyStatus()
      return
    }
    if (!status.fx || status.host !== host) {
      destroyStatus()
      try {
        const initial = statusBarState()
        status.fx = engine.mount(host, { ...baseOptions(), state: initial.state })
        status.host = host
        status.state = initial.state
        status.at = initial.at
      } catch {
        status.fx = null
        status.host = null
        return
      }
    }
    try {
      status.fx.update(baseOptions())
      if (live.history.length) status.fx.setHistory(live.history)
      status.fx.setActivitySamples(live.activity)
      const next = statusBarState()
      // Only a real state change or a newer real timestamp is a transition;
      // repeated syncs must not move the history timestamp forward.
      if (
        next.state !== status.state ||
        (Number.isFinite(next.at) && Number.isFinite(status.at) && next.at > status.at)
      ) {
        status.fx.setState(next.state, next.at)
        status.state = next.state
        status.at = next.at
      }
      if ((settings.position || 'both') === 'local') {
        status.fx.setLocalRect(localRectFor(host))
      } else {
        status.fx.setLocalRect(null)
      }
      status.fx.reposition()
    } catch {
      destroyStatus()
    }
  }

  function sidebarState(el) {
    if (el.matches('[data-testid="sortable-tab"]')) {
      const session = lookupSession(tabSessionId(el))
      if (session && session.state) {
        return {
          state: mapState(session.state),
          at: session.at || null
        }
      }
      return {
        state: mapState(el.getAttribute('data-agent-activity-status')),
        at: null
      }
    }
    // The active worktree card mirrors the active chat strip; both surfaces
    // carry the same authoritative session status.
    const strip = document.querySelector(
      '[data-shell-top-strip] [data-agent-activity-status]'
    )
    if (strip) {
      return { state: mapState(strip.getAttribute('data-agent-activity-status')), at: null }
    }
    if (live.status) return { state: mapState(live.status), at: live.statusAt || null }
    return { state: mapState(el.getAttribute('data-agent-activity-status')), at: null }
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
    if (sidebar.has(el)) return
    if (!el.isConnected || el.clientWidth < 8 || el.clientHeight < 4) return
    try {
      const initial = sidebarState(el)
      const fx = engine.mount(el, {
        ...sidebarOptions(),
        state: initial.state,
        fps: Math.min(30, settings.fps || 45)
      })
      sidebar.set(el, { fx, state: initial.state, at: initial.at })
    } catch {
      // No Canvas 2D: leave the native surface untouched.
    }
  }

  function surfaces() {
    const list = Array.from(
      document.querySelectorAll(
        '[data-testid="sortable-tab"][data-agent-activity-status]'
      )
    )
    const card = document.querySelector(
      '[data-worktree-card-surface][data-worktree-card-active]'
    )
    if (card) list.push(card)
    return list
  }

  function syncSidebar() {
    if (disposed) return
    if (settings.sidebarEnabled === false) {
      destroySidebar()
      return
    }
    for (const el of surfaces()) mountSurface(el)
    for (const el of Array.from(sidebar.keys())) {
      if (!el.isConnected) {
        destroySurface(el)
        continue
      }
      const entry = sidebar.get(el)
      try {
        entry.fx.update(sidebarOptions())
        const next = sidebarState(el)
        if (
          next.state !== entry.state ||
          (Number.isFinite(next.at) && Number.isFinite(entry.at) && next.at > entry.at)
        ) {
          entry.fx.setState(next.state, next.at)
          entry.state = next.state
          entry.at = next.at
        }
        if ((settings.sidebarPosition || 'both') === 'local') {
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
          sidebarStates.push({ state: stats.state, style: stats.style })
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
        sidebarPosition: settings.sidebarPosition || 'both',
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
          'data-worktree-card-active'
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
              'data-worktree-card-active'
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
