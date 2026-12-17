#!/usr/bin/env node
/**
 * Node-side bridge between the dashboard composer-beam controls and the
 * shared canvas engine.
 *
 * The engine is `panels/dashboard/beam-fx.js`, a classic script: the dashboard
 * panel loads it with a <script> tag (file:// blocks ES modules) and this
 * module embeds the same source into the expression the CDP injector evaluates
 * inside Orca. The two hosts therefore share one renderer, not two divs that
 * drift apart.
 *
 * Only the host wiring lives here: resolving the config attributes/CSS custom
 * properties that `resolveBeamOptions` already publishes, one engine per
 * composer card, trigger gating, idle fade and teardown.
 */
import { readFileSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

export const BEAM_ENGINE_PATH = fileURLToPath(
  new URL('../panels/dashboard/beam-fx.js', import.meta.url)
)

let cached = null

export function readBeamEngine() {
  try {
    const stat = statSync(BEAM_ENGINE_PATH)
    const stamp = `${stat.mtimeMs}:${stat.size}`
    if (cached && cached.stamp === stamp) return cached.source
    const source = readFileSync(BEAM_ENGINE_PATH, 'utf8')
    cached = { stamp, source }
    return source
  } catch {
    return cached?.source ?? ''
  }
}

/**
 * The expression evaluated in Orca's renderer. Attaching is idempotent: when
 * the engine version is unchanged it only re-reads the options, so dragging a
 * slider updates the live canvas instead of rebuilding it.
 */
export function buildBeamCanvasSource() {
  const engine = readBeamEngine()
  if (!engine.trim()) return 'false'
  // Source hash, not mtime: an injector restart after an engine edit must
  // replace the already-evaluated engine in a long-lived renderer, and every
  // cached host must rebuild with the new module.
  const build = createHash('sha1').update(engine).digest('hex').slice(0, 12)
  return `;(() => {
  const ENGINE_BUILD = '${build}'
  if (!window.OrcaBeamFX || window.OrcaBeamFX.build !== ENGINE_BUILD) {
    try {
      ${engine}
      window.OrcaBeamFX.build = ENGINE_BUILD
    } catch (error) {
      try { console.warn('[powertools-beam-engine]', error) } catch {}
    }
  }
  const engine = window.OrcaBeamFX
  if (!engine) return
  const VERSION = '5:${build}'
  const STYLES = engine.STYLES
  const existing = window.__powertoolsBeamCanvas
  if (existing && existing.version === VERSION) {
    try {
      existing.sync()
      return
    } catch {
      // A stale instance from a previous document has no live root; rebuild.
      try { existing.dispose?.() } catch {}
    }
  }
  existing?.dispose?.()

  const root = document.documentElement
  const states = new Map()
  let opts = null
  let disposed = false
  let discoverTimer = 0
  let mutationObserver = null
  let rootObserver = null
  let motionQuery = null

  const reduced = () => {
    try {
      return motionQuery ? motionQuery.matches : false
    } catch {
      return false
    }
  }
  const quality = () => root.dataset.powertoolsBeamQuality || 'smooth'
  const motion = () => root.dataset.powertoolsBeamMotion || 'rotate'
  const form = () => root.dataset.powertoolsBeamForm || 'wide'
  const enabled = () => root.dataset.powertoolsComposer === 'on'

  /**
   * The CSS ring dims or disappears while idle; the canvas mirrors the same
   * end style so it does not keep a bright stream after the ring faded.
   * 'off' and a missing idle state keep full brightness.
   */
  const idleDim = () => {
    if (root.dataset.powertoolsComposerTyping !== 'on') return 1
    if (root.dataset.powertoolsComposerIdle !== 'on') return 1
    if (root.dataset.powertoolsBeamIdleFade !== 'on') return 1
    const end = root.dataset.powertoolsBeamEnd || 'fade'
    if (end === 'fade') return 0.22
    if (end === 'dissipate') return 0.05
    if (end === 'sweep') return 0.05
    return 1
  }

  /** The end effect is a fade duration for the canvas, not a CSS property. */
  const fadeMs = () => {
    const end = root.dataset.powertoolsBeamEnd || 'fade'
    if (end === 'off') return 0
    if (end === 'dissipate') return 620
    if (end === 'sweep') return 900
    return 420
  }

  /** Read the resolved CSS custom properties once per sync, never per frame. */
  const readOptions = () => {
    let style
    try {
      style = getComputedStyle(root)
    } catch {
      return
    }
    const number = (name, fallback) => {
      const value = parseFloat(style.getPropertyValue(name))
      return Number.isFinite(value) ? value : fallback
    }
    const lengthDeg = number('--pt-beam-length', 120)
    opts = {
      style: STYLES.indexOf(quality()) >= 0 ? quality() : 'smooth',
      motion: motion(),
      form: form(),
      colors: [
        style.getPropertyValue('--pt-beam-a').trim() || '#7c9cff',
        style.getPropertyValue('--pt-beam-b').trim() || '#c084fc',
        style.getPropertyValue('--pt-beam-c').trim() || '#22d3ee'
      ],
      speed: number('--pt-beam-speed', 1),
      width: number('--pt-beam-width', 2),
      // 0 means "follow the composer's own radius"; the engine reads the
      // card's computed border radius when this is null.
      radius: (() => {
        const value = number('--pt-beam-radius', 0)
        return value > 0 ? value : null
      })(),
      length: Math.max(0.02, Math.min(0.5, lengthDeg / 360)),
      intensity: number('--pt-beam-brightness', 1),
      glow: number('--pt-beam-glow', 45) / 100,
      trail: number('--pt-beam-trail', 60) / 100,
      opacity: number('--pt-beam-opacity', 0.8),
      density: Math.max(0, number('--pt-beam-particle-density', 40)) / 100,
      pixelSize: Math.max(1, Math.min(3, number('--pt-beam-pixel-size', 2))),
      pixelDensity: Math.max(0, number('--pt-beam-pixel-density', 50)) / 100,
      flicker: Math.max(0, number('--pt-beam-flicker-rate', 2))
    }
  }

  const triggerActive = (card) => {
    const trigger = root.dataset.powertoolsBeamTrigger || 'focus'
    if (trigger === 'always') return true
    if (trigger === 'content') return root.dataset.powertoolsComposerTyping === 'on'
    if (trigger === 'working') {
      return Boolean(document.querySelector('[data-native-chat-working="true"]'))
    }
    const editor = card.querySelector('[data-native-chat-prompt-editor="true"]')
    // Match the CSS :focus gate exactly. document.activeElement stays set when
    // the Orca window is in the background, so it would over-draw the canvas
    // while the ring is correctly hidden.
    return Boolean(editor && editor.matches(':focus'))
  }

  const destroyCard = (card) => {
    const state = states.get(card)
    if (!state) return
    try {
      state.fx.destroy()
    } catch {}
    states.delete(card)
    if (states.size === 0) delete root.dataset.powertoolsBeamCanvas
  }

  const destroyAll = () => {
    for (const card of Array.from(states.keys())) destroyCard(card)
  }

  const mountCard = (card) => {
    if (!opts || states.has(card)) return
    let fx
    try {
      fx = engine.mount(card, {
        ...opts,
        active: false,
        dim: idleDim(),
        fadeMs: fadeMs(),
        animated: true,
        className: 'pt-beam-canvas'
      })
    } catch {
      // No Canvas 2D: leave the CSS ring as the fallback. In particular, do
      // not publish the canvas toggle the stylesheet keys off.
      return
    }
    states.set(card, { fx })
    root.dataset.powertoolsBeamCanvas = 'on'
  }

  const syncCard = (card, state) => {
    if (!opts) return
    state.fx.update({
      ...opts,
      active: triggerActive(card),
      dim: idleDim(),
      fadeMs: fadeMs()
    })
    state.fx.reposition()
  }

  const discover = () => {
    if (disposed) return
    if (!opts) readOptions()
    if (!enabled() || reduced() || !opts) {
      destroyAll()
      return
    }
    const cards = document.querySelectorAll('.native-chat-composer-card')
    for (const card of cards) mountCard(card)
    for (const card of Array.from(states.keys())) {
      if (!card.isConnected) destroyCard(card)
    }
  }

  const sync = () => {
    if (disposed) return
    readOptions()
    if (!enabled() || reduced() || !opts) {
      destroyAll()
      return
    }
    discover()
    for (const [card, state] of states) {
      if (!card.isConnected) {
        destroyCard(card)
        continue
      }
      syncCard(card, state)
    }
  }

  const scheduleDiscover = () => {
    if (disposed || discoverTimer) return
    discoverTimer = setTimeout(() => {
      discoverTimer = 0
      discover()
      if (opts) {
        for (const [card, state] of states) syncCard(card, state)
      }
    }, 160)
  }

  const onFocusChange = () => {
    if (disposed) return
    sync()
  }

  const api = {
    version: VERSION,
    sync,
    diagnostics() {
      let particles = 0
      let pixels = 0
      let active = 0
      for (const state of states.values()) {
        const stats = state.fx.stats()
        if (stats.visible && stats.alpha > 0) active += 1
        particles += stats.particles || 0
        pixels += stats.pixels || 0
      }
      return {
        canvases: states.size,
        quality: quality(),
        motion: motion(),
        form: opts ? opts.form : form(),
        style: opts ? opts.style : quality(),
        renderWidth: opts ? opts.width : null,
        speed: opts ? opts.speed : null,
        trail: opts ? opts.trail : null,
        opacity: opts ? opts.opacity : null,
        particleDensity: opts ? opts.density : null,
        pixelSize: opts ? opts.pixelSize : null,
        pixelDensity: opts ? opts.pixelDensity : null,
        flicker: opts ? opts.flicker : null,
        active,
        particles,
        canvasesDrawingPixels: pixels,
        reduced: reduced()
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      if (discoverTimer) clearTimeout(discoverTimer)
      discoverTimer = 0
      destroyAll()
      try {
        mutationObserver?.disconnect()
      } catch {}
      mutationObserver = null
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
        document.removeEventListener('focusin', onFocusChange, true)
        document.removeEventListener('focusout', onFocusChange, true)
        window.removeEventListener('resize', onFocusChange)
      } catch {}
      delete root.dataset.powertoolsBeamCanvas
      if (window.__powertoolsBeamCanvas === api) delete window.__powertoolsBeamCanvas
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
    mutationObserver = new MutationObserver(scheduleDiscover)
    if (document.body) {
      mutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-native-chat-working']
      })
    } else {
      // The bootstrap injection can run before <body> exists. Attach then,
      // instead of losing the child-list observer for the whole page.
      document.addEventListener(
        'DOMContentLoaded',
        () => {
          if (disposed || !document.body || !mutationObserver) return
          mutationObserver.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['data-native-chat-working']
          })
          sync()
        },
        { once: true }
      )
    }
    document.addEventListener('focusin', onFocusChange, true)
    document.addEventListener('focusout', onFocusChange, true)
    window.addEventListener('resize', onFocusChange)
    rootObserver = new MutationObserver(() => {
      if (!enabled() || reduced()) {
        sync()
        return
      }
      readOptions()
      scheduleDiscover()
      sync()
    })
    rootObserver.observe(root, {
      attributes: true,
      attributeFilter: [
        'data-powertools-composer-typing',
        'data-powertools-composer-idle',
        'data-powertools-beam-quality',
        'data-powertools-beam-motion',
        'data-powertools-beam-form',
        'data-powertools-beam-theme',
        'data-powertools-beam-direction',
        'data-powertools-beam-trigger',
        'data-powertools-beam-end',
        'data-powertools-beam-idle-fade'
      ]
    })
  } catch {
    /* No DOM observers; sync() still draws a static frame. */
  }

  window.__powertoolsBeamCanvas = api
  sync()
})()`
}
