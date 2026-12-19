/*
 * Orca Quiet Background FX runtime.
 *
 * A classic script on purpose: the FX panel loads it from a plugin-frame URL
 * and the CDP injector evaluates the same source inside Orca's renderer. It
 * defines `OrcaQuietBG` on `window`/`globalThis`, and can also be imported for
 * its side effect by Node-side modules that need the preset table.
 *
 * Design:
 *   - Six quiet materials, one shared WebP texture per preset (plus a derived
 *     light-theme variant), painted by a single owned CSS layer.
 *   - No canvas, WebGL, particles or timers. Static by default; optional slow
 *     light drift is pure CSS animation (26s), paused when off-screen and
 *     disabled under prefers-reduced-motion.
 *   - The layer is `pointer-events:none`, `aria-hidden="true"` and sits at
 *     z-index:-1 inside an isolated host, so layout and text opacity are never
 *     touched. Unmount restores every inline property it changed.
 *   - `attach()` manages the Orca scopes (whole window / chat / sidebar) and
 *     rebinds when React replaces a host element; `mount()` keeps the simple
 *     single-host API of the reference runtime.
 */
;(function (root) {
  'use strict'

  var VERSION = 3
  var DEFAULT_THEME = 'quiet-sage'

  var THEME_LIST = [
    {
      id: 'quiet-graphite',
      key: 'graphite',
      name: '墨灰微光',
      nameEn: 'Graphite Glow',
      description: '石墨磨砂、细腻纸面颗粒',
      descriptionEn: 'Matte graphite with fine paper grain',
      base: '#1d1e20',
      lightBase: '#e7e6e3',
      maskColor: '#0f1113',
      lightMaskColor: '#ecebe8',
      position: 'center'
    },
    {
      id: 'quiet-sage',
      key: 'sage',
      name: '青雾',
      nameEn: 'Sage Mist',
      description: '低饱和灰绿、边角薄雾',
      descriptionEn: 'Muted grey-green with corner mist',
      base: '#182320',
      lightBase: '#e1e9e4',
      maskColor: '#0e1513',
      lightMaskColor: '#e8efea',
      position: 'center'
    },
    {
      id: 'quiet-moon',
      key: 'moon',
      name: '深蓝月色',
      nameEn: 'Moonlit Blue',
      description: '深蓝灰底、冷色边缘漫射光',
      descriptionEn: 'Deep blue-grey with soft cool edge light',
      base: '#141b27',
      lightBase: '#e1e7f0',
      maskColor: '#0c111a',
      lightMaskColor: '#e8edf4',
      position: 'center'
    },
    {
      id: 'quiet-coffee',
      key: 'coffee',
      name: '暖咖暮光',
      nameEn: 'Coffee Dusk',
      description: '暖灰棕、纸面细纹与角落暖光',
      descriptionEn: 'Warm taupe paper with faint corner glow',
      base: '#221d1b',
      lightBase: '#ede5dd',
      maskColor: '#120f0e',
      lightMaskColor: '#f1ebe5',
      position: 'center'
    },
    {
      id: 'quiet-ink',
      key: 'ink',
      name: '留白山水',
      nameEn: 'Ink Landscape',
      description: '低位水墨远山与薄雾、大面积留白',
      descriptionEn: 'Misty ink ridges at the bottom, open space above',
      base: '#202527',
      lightBase: '#edf0ec',
      maskColor: '#0d1112',
      lightMaskColor: '#eef0ec',
      position: 'center bottom'
    },
    {
      id: 'quiet-silk',
      key: 'silk',
      name: '灰紫轻纱',
      nameEn: 'Lilac Silk',
      description: '低饱和灰紫、宽幅丝缎褶皱',
      descriptionEn: 'Muted lilac satin with broad soft folds',
      base: '#221e2a',
      lightBase: '#eae4f1',
      maskColor: '#100e15',
      lightMaskColor: '#f0ecf4',
      position: 'center'
    }
  ]

  var presets = Object.freeze(
    Object.fromEntries(
      THEME_LIST.map(function (theme) {
        return [theme.id, Object.freeze(Object.assign({}, theme))]
      })
    )
  )
  var byKey = Object.freeze(
    Object.fromEntries(THEME_LIST.map(function (theme) { return [theme.key, presets[theme.id]] }))
  )

  /** Resolves a full quiet id (`quiet-sage`) or a short key (`sage`). */
  function resolveTheme(id) {
    if (typeof id !== 'string') return null
    var value = id.trim()
    if (!value) return null
    if (presets[value]) return presets[value]
    return byKey[value] || null
  }

  /** True only for the namespaced quiet ids stored in `appBackgroundPreset`. */
  function isQuietPreset(id) {
    return typeof id === 'string' && Boolean(presets[id.trim()])
  }

  function clamp(value, fallback) {
    var number = Number(value)
    return Number.isFinite(number) ? Math.max(0, Math.min(1, number)) : fallback
  }

  function detectTone(doc, explicit) {
    if (explicit === 'light' || explicit === 'dark') return explicit
    var html = doc && doc.documentElement
    if (html) {
      if (html.classList && html.classList.contains('light')) return 'light'
      if (html.classList && html.classList.contains('dark')) return 'dark'
      var theme = html.dataset && (html.dataset.theme || html.dataset.colorScheme)
      if (theme === 'light' || theme === 'dark') return theme
    }
    try {
      var view = doc && doc.defaultView
      if (view && view.matchMedia && view.matchMedia('(prefers-color-scheme: light)').matches) {
        return 'light'
      }
    } catch (_) {
      /* No matchMedia; keep the dark baseline. */
    }
    return 'dark'
  }

  function assetFor(theme, assets, tone) {
    if (!assets || typeof assets !== 'object') return ''
    var raw =
      assets[theme.key] !== undefined
        ? assets[theme.key]
        : assets[theme.id] !== undefined
          ? assets[theme.id]
          : ''
    if (typeof raw === 'string') return raw
    if (raw && typeof raw === 'object') {
      return tone === 'light'
        ? String(raw.light || raw.dark || '')
        : String(raw.dark || raw.light || '')
    }
    return ''
  }

  function normalizeNext(previous, next) {
    var o = next && typeof next === 'object' ? next : {}
    var merged = Object.assign({}, previous, o)
    if (o.theme === undefined && o.preset !== undefined) merged.theme = o.preset
    if (typeof merged.theme !== 'string' || !merged.theme.trim()) merged.theme = DEFAULT_THEME
    merged.animated = merged.animated === true
    merged.enabled = merged.enabled !== false
    merged.scope =
      merged.scope === 'chat' || merged.scope === 'sidebar' ? merged.scope : 'both'
    merged.tone =
      merged.tone === 'light' || merged.tone === 'dark' ? merged.tone : 'auto'
    if (!merged.assets || typeof merged.assets !== 'object') merged.assets = null
    if (typeof merged.maskColor !== 'string') merged.maskColor = ''
    return merged
  }

  /**
   * Style writes are the only work the runtime does after mount, so skip
   * them when an update carries the same material settings. Asset objects
   * are compared by identity: the injector replaces them only when a preset
   * (or its texture file stamp) actually changes.
   */
  function sameConfig(a, b) {
    return Boolean(
      a &&
        b &&
        a.theme === b.theme &&
        a.mask === b.mask &&
        a.texture === b.texture &&
        a.animated === b.animated &&
        a.enabled === b.enabled &&
        a.scope === b.scope &&
        a.tone === b.tone &&
        a.maskColor === b.maskColor &&
        a.assets === b.assets
    )
  }

  function applyLayer(layer, cfg, tone) {
    var theme = resolveTheme(cfg.theme)
    var active = cfg.enabled !== false && Boolean(theme)
    layer.hidden = !active
    if (!active) {
      layer.dataset.motion = 'false'
      return
    }
    var base = tone === 'light' ? theme.lightBase : theme.base
    var maskColor =
      cfg.maskColor || (tone === 'light' ? theme.lightMaskColor : theme.maskColor)
    var texture = clamp(cfg.texture, 1)
    var alpha = Math.round((1 - texture) * 255)
      .toString(16)
      .padStart(2, '0')
    var url = assetFor(theme, cfg.assets, tone)
    var image = url
      ? 'linear-gradient(' +
        base +
        alpha +
        ',' +
        base +
        alpha +
        '),url(' +
        JSON.stringify(url) +
        ')'
      : 'none'
    layer.dataset.tone = tone
    layer.dataset.preset = theme.id
    layer.dataset.motion = String(Boolean(cfg.animated) && active)
    layer.style.setProperty('--oq-base', base)
    layer.style.setProperty('--oq-position', theme.position || 'center')
    layer.style.setProperty('--oq-image', image)
    layer.style.setProperty('--oq-mask', String(clamp(cfg.mask, 0.35)))
    layer.style.setProperty('--oq-mask-color', maskColor)
  }

  function createLayer(doc) {
    var layer = doc.createElement('div')
    layer.className = 'orca-quiet-bg-layer'
    layer.setAttribute('aria-hidden', 'true')
    layer.style.pointerEvents = 'none'
    layer.dataset.motion = 'false'
    layer.dataset.visible = 'true'
    return layer
  }

  function prepareHost(host) {
    var view = (host.ownerDocument && host.ownerDocument.defaultView) || root
    var computed = host.style
    try {
      if (view && typeof view.getComputedStyle === 'function') {
        computed = view.getComputedStyle(host)
      }
    } catch (_) {
      computed = host.style
    }
    var position = computed.position
    var isolation = computed.isolation
    var changePosition = !position || position === 'static'
    var changeIsolation = !isolation || isolation !== 'isolate'
    var original = { position: host.style.position, isolation: host.style.isolation }
    if (changePosition) host.style.position = 'relative'
    if (changeIsolation) host.style.isolation = 'isolate'
    return {
      original: original,
      changePosition: changePosition,
      changeIsolation: changeIsolation
    }
  }

  function createBinding(host, doc) {
    var prep = prepareHost(host)
    var layer = createLayer(doc)
    host.prepend(layer)
    var observer = null
    var view = doc.defaultView || root
    try {
      if (view && typeof view.IntersectionObserver === 'function') {
        observer = new view.IntersectionObserver(function (entries) {
          var entry = entries && entries[0]
          layer.dataset.visible = String(entry ? Boolean(entry.isIntersecting) : true)
        })
        observer.observe(host)
      }
    } catch (_) {
      observer = null
    }
    return {
      host: host,
      layer: layer,
      update: function (cfg, tone) {
        applyLayer(layer, cfg, tone)
      },
      destroy: function () {
        try {
          if (observer) observer.disconnect()
        } catch (_) {}
        observer = null
        layer.remove()
        if (
          prep.changePosition &&
          host.style.position === 'relative'
        ) {
          host.style.position = prep.original.position
        }
        if (
          prep.changeIsolation &&
          host.style.isolation === 'isolate'
        ) {
          host.style.isolation = prep.original.isolation
        }
      }
    }
  }

  function outermost(list) {
    var unique = []
    for (var i = 0; i < list.length; i += 1) {
      if (unique.indexOf(list[i]) === -1) unique.push(list[i])
    }
    return unique.filter(function (el) {
      return !unique.some(function (other) {
        return other !== el && other.contains(el)
      })
    })
  }

  function queryAll(doc, selector) {
    try {
      return Array.prototype.slice.call(doc.querySelectorAll(selector))
    } catch (_) {
      return []
    }
  }

  var SCOPE_SELECTORS = {
    chat: '.native-chat-appearance, [data-native-chat-root]',
    sidebar:
      '[data-sidebar-content-shell], #workspace-list-region, nav.bg-worktree-sidebar, [data-right-sidebar-panel-card]'
  }

  function resolveScopeHosts(doc, scope) {
    if (!doc || !doc.body) return []
    if (scope === 'chat') return outermost(queryAll(doc, SCOPE_SELECTORS.chat))
    if (scope === 'sidebar') return outermost(queryAll(doc, SCOPE_SELECTORS.sidebar))
    // A DOM fullscreen pane is in the browser’s top layer, above the body.
    var fullscreen = doc.fullscreenElement
    if (fullscreen && fullscreen.matches('div, main, section, article, aside, body')) {
      return [fullscreen]
    }
    return [doc.body]
  }

  function createController(options, singleHost) {
    var cfg = normalizeNext({ theme: DEFAULT_THEME }, options)
    var doc = singleHost ? singleHost.ownerDocument || root.document : root.document
    var bindings = new Map()
    var destroyed = false
    var htmlObserver = null
    var domObserver = null
    var mediaQuery = null
    var syncTimer = 0
    var applied = null
    var view = (doc && doc.defaultView) || root

    /**
     * Whole-window mode follows <body> and fullscreenchange. It only needs
     * the subtree observer before <body> exists. Chat and sidebar hosts can
     * be replaced at any time, so those scopes keep watching.
     */
    function wantsDomObserver() {
      if (singleHost || !doc) return false
      if (cfg.scope === 'both') return !doc.body
      return true
    }

    function ensureDomObserver() {
      if (destroyed || !doc) return
      if (wantsDomObserver()) {
        if (domObserver) return
        try {
          if (typeof MutationObserver === 'function') {
            domObserver = new MutationObserver(scheduleSync)
            var rootNode = doc.body || doc.documentElement
            if (rootNode) domObserver.observe(rootNode, { childList: true, subtree: true })
          }
        } catch (_) {
          domObserver = null
        }
        return
      }
      if (!domObserver) return
      try {
        domObserver.disconnect()
      } catch (_) {}
      domObserver = null
    }

    function applyAll(force) {
      if (destroyed || !doc) return
      var tone = detectTone(doc, cfg.tone)
      if (!force && applied && applied.tone === tone && sameConfig(applied.cfg, cfg)) {
        return
      }
      bindings.forEach(function (binding) {
        binding.update(cfg, tone)
      })
      applied = { cfg: cfg, tone: tone }
    }

    function resolveHosts() {
      if (singleHost) return [singleHost]
      return resolveScopeHosts(doc, cfg.scope)
    }

    function sync() {
      if (destroyed || !doc) return
      ensureDomObserver()
      var desired = resolveHosts()
      var changed = false
      bindings.forEach(function (binding, host) {
        if (desired.indexOf(host) === -1 || host.isConnected === false) {
          binding.destroy()
          bindings.delete(host)
          changed = true
        }
      })
      desired.forEach(function (host) {
        if (!bindings.has(host)) {
          bindings.set(host, createBinding(host, doc))
          changed = true
        }
      })
      applyAll(changed)
    }

    function scheduleSync() {
      if (destroyed || singleHost) return
      if (syncTimer) return
      syncTimer = setTimeout(function () {
        syncTimer = 0
        sync()
      }, 160)
    }

    function onThemeChange() {
      applyAll(false)
    }

    function onFullscreenChange() {
      if (cfg.scope === 'both') sync()
    }

    sync()
    if (doc) {
      if (!singleHost) doc.addEventListener('fullscreenchange', onFullscreenChange)
      try {
        if (typeof MutationObserver === 'function') {
          htmlObserver = new MutationObserver(onThemeChange)
          htmlObserver.observe(doc.documentElement, {
            attributes: true,
            attributeFilter: ['class', 'data-theme', 'data-color-scheme']
          })
        }
      } catch (_) {
        htmlObserver = null
      }
      ensureDomObserver()
      try {
        if (view && typeof view.matchMedia === 'function') {
          mediaQuery = view.matchMedia('(prefers-color-scheme: light)')
          if (mediaQuery && mediaQuery.addEventListener) {
            mediaQuery.addEventListener('change', onThemeChange)
          }
        }
      } catch (_) {
        mediaQuery = null
      }
    }

    var controller = {
      version: VERSION,
      document: doc,
      get destroyed() {
        return destroyed
      },
      get layer() {
        var first = bindings.values().next().value
        return first ? first.layer : null
      },
      update: function (next) {
        if (destroyed) return controller
        cfg = normalizeNext(cfg, next)
        if (singleHost) {
          applyAll()
        } else {
          sync()
        }
        return controller
      },
      getConfig: function () {
        return Object.assign({}, cfg)
      },
      destroy: function () {
        if (destroyed) return
        destroyed = true
        if (!singleHost && doc) doc.removeEventListener('fullscreenchange', onFullscreenChange)
        if (syncTimer) {
          clearTimeout(syncTimer)
          syncTimer = 0
        }
        try {
          if (htmlObserver) htmlObserver.disconnect()
        } catch (_) {}
        try {
          if (domObserver) domObserver.disconnect()
        } catch (_) {}
        htmlObserver = null
        domObserver = null
        try {
          if (mediaQuery && mediaQuery.removeEventListener) {
            mediaQuery.removeEventListener('change', onThemeChange)
          }
        } catch (_) {}
        mediaQuery = null
        bindings.forEach(function (binding) {
          binding.destroy()
        })
        bindings.clear()
        if (singleHost) singleInstances.delete(singleHost)
      }
    }
    if (singleHost) singleInstances.set(singleHost, controller)
    return controller
  }

  var singleInstances = new WeakMap()

  /**
   * Reference-compatible single-host mount. Calling it again on the same host
   * updates the existing instance instead of stacking a second layer.
   */
  function mount(host, options) {
    if (!host || host.nodeType !== 1) {
      throw new TypeError('host must be an Element')
    }
    if (singleInstances.has(host)) {
      var previous = singleInstances.get(host)
      if (!previous.destroyed) {
        previous.update(options || {})
        return previous
      }
      singleInstances.delete(host)
    }
    return createController(options || {}, host)
  }

  /** Orca FX controller: owns the layer for the configured scope. */
  function attach(options) {
    return createController(options || {}, null)
  }

  var api = {
    version: VERSION,
    presets: presets,
    themes: Object.freeze(THEME_LIST.slice()),
    resolveTheme: resolveTheme,
    isQuietPreset: isQuietPreset,
    detectTone: detectTone,
    mount: mount,
    attach: attach
  }

  if (typeof module === 'object' && module && module.exports) module.exports = api
  root.OrcaQuietBG = api
  if (root.window) root.window.OrcaQuietBG = api
})(
  typeof window !== 'undefined'
    ? window
    : typeof globalThis !== 'undefined'
      ? globalThis
      : this
)
