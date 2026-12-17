/*!
 * Orca liquid-metal adapter.
 *
 * The renderer (`OrcaMetalFX`, metal-fx.js) decorates one element at a time.
 * This file owns the Orca-specific wiring for the round composer send/stop
 * button: finding the real button, host trigger events (typing / focus /
 * working), the explicit neighbour-reflection target, re-injection updates and
 * full disposal. It never touches the button's click handler, disabled state,
 * focus visibility, ARIA or icon.
 *
 * It is a classic script because the dashboard loads it from file:// and the
 * injector embeds it verbatim into Orca's renderer. Keep the material table
 * aligned with `src/ui/liquid-metal.ts`; the runtime tests enforce it.
 */
;(function (root) {
  'use strict'

  var VERSION = 2
  var ENGINE = 'liquid-metal'
  // Keep this in step with metal-fx.js: a re-injection only reuses a
  // controller whose renderer build matches the freshly embedded one.
  var BUILD = 'fx-metal-2.2.6'
  // The round right-hand composer action is a send button while idle and a
  // stop button while an agent works. Both variants must keep the material.
  var BUTTON_SELECTOR =
    'button[data-size="icon-round"][data-variant="composer-primary"], button[data-size="icon-round"][data-variant="composer-secondary"]'
  var EDITOR_SELECTOR =
    '[data-native-chat-prompt-editor="true"], [data-native-chat-prompt-editor]'
  var WORKING_SELECTOR = '[data-native-chat-working="true"]'

  var MATERIALS = [
    {
      id: 'silver',
      labelKey: 'metalMaterialLiquidSilver',
      base: '#dbe4ef',
      deep: '#39434f',
      tintA: '#9fc9ff',
      tintB: '#cfd9ff',
      highlight: '#ffffff',
      roughness: 0.14,
      dispersion: 0.05,
      tint: [0.8, 0.86, 0.98],
      bend: 0.85,
      grain: 0,
      swatch:
        'radial-gradient(circle at 30% 22%, #ffffff 0%, #dbe4ef 34%, #7f8ea1 68%, #39434f 100%)'
    },
    {
      id: 'chrome',
      labelKey: 'metalMaterialMirrorChrome',
      base: '#f2f6fb',
      deep: '#1b2129',
      tintA: '#cfeaff',
      tintB: '#e8edff',
      highlight: '#ffffff',
      roughness: 0.045,
      dispersion: 0.03,
      tint: [0.9, 0.93, 1],
      bend: 0.12,
      grain: 0,
      swatch:
        'linear-gradient(150deg, #ffffff 0%, #f2f6fb 24%, #8a97a8 52%, #1b2129 76%, #f2f6fb 100%)'
    },
    {
      id: 'chromatic',
      labelKey: 'metalMaterialColorChrome',
      base: '#e2e9f6',
      deep: '#2a2440',
      tintA: '#8ec8ff',
      tintB: '#ffa6e2',
      highlight: '#ffffff',
      roughness: 0.12,
      dispersion: 0.78,
      tint: [0.78, 0.84, 1],
      bend: 0.42,
      grain: 0,
      swatch:
        'radial-gradient(circle at 30% 22%, #ffffff 0%, #e2e9f6 30%, #a9c8ff 56%, #f0a6e0 76%, #2a2440 100%)'
    },
    {
      id: 'titanium',
      labelKey: 'metalMaterialTitanium',
      base: '#c4c3bd',
      deep: '#34383d',
      tintA: '#aebfc8',
      tintB: '#d8d2c4',
      highlight: '#f6f4ee',
      roughness: 0.42,
      dispersion: 0.05,
      tint: [0.7, 0.72, 0.74],
      bend: 0.1,
      grain: 0.18,
      swatch:
        'linear-gradient(145deg, #e7e6e1 0%, #c4c3bd 38%, #82868c 70%, #34383d 100%)'
    },
    {
      id: 'gold',
      labelKey: 'metalMaterialLiquidGold',
      base: '#e8bd66',
      deep: '#4a2f08',
      tintA: '#ffe6a8',
      tintB: '#d98c2b',
      highlight: '#fff7e0',
      roughness: 0.16,
      dispersion: 0.06,
      tint: [1, 0.74, 0.34],
      bend: 0.55,
      grain: 0,
      swatch:
        'radial-gradient(circle at 32% 20%, #fff7e0 0%, #e8bd66 34%, #b57b1e 68%, #4a2f08 100%)'
    },
    {
      id: 'dark',
      labelKey: 'metalMaterialDarkMetal',
      base: '#4a5462',
      deep: '#090c12',
      tintA: '#7fb3e6',
      tintB: '#9a8fd8',
      highlight: '#dfe9f7',
      roughness: 0.22,
      dispersion: 0.06,
      tint: [0.3, 0.37, 0.5],
      bend: 0.22,
      grain: 0.04,
      swatch:
        'radial-gradient(circle at 28% 22%, #8fa9c9 0%, #4a5462 38%, #1b2230 68%, #090c12 100%)'
    },
    {
      id: 'brushed',
      labelKey: 'metalMaterialBrushed',
      base: '#c9cdd2',
      deep: '#4b525b',
      tintA: '#e2e7ec',
      tintB: '#aab3bd',
      highlight: '#ffffff',
      roughness: 0.55,
      dispersion: 0.02,
      tint: [0.78, 0.81, 0.85],
      bend: 0.08,
      grain: 1,
      swatch:
        'repeating-linear-gradient(112deg, #eef1f4 0 1px, #c9cdd2 1px 3px, #8f97a1 3px 4px, #c9cdd2 4px 6px)'
    },
    {
      id: 'aurora',
      labelKey: 'metalMaterialAurora',
      base: '#cfe6f2',
      deep: '#142f3d',
      tintA: '#6ff0d0',
      tintB: '#a88bff',
      highlight: '#f0fffb',
      roughness: 0.16,
      dispersion: 0.85,
      tint: [0.56, 0.72, 0.98],
      bend: 0.62,
      grain: 0,
      swatch:
        'linear-gradient(125deg, #6ff0d0 0%, #cfe6f2 34%, #a88bff 66%, #142f3d 100%)'
    }
  ]

  var DEFAULTS = {
    enabled: true,
    material: 'silver',
    surface: 'rim',
    halo: true,
    environment: true,
    cursorReflection: true,
    neighborReflection: false,
    bend: true,
    motion: 'flow',
    trigger: 'always',
    reflection: 0.78,
    highlight: 0.9,
    roughness: null,
    edgeWidth: 1.6,
    haloRange: 16,
    dispersion: 0.22,
    speed: 1,
    bendStrength: 0.45,
    cursorRange: 120
  }

  var LEGACY_MATERIALS = {
    'liquid-silver': 'silver',
    'mirror-chrome': 'chrome',
    'color-chrome': 'chromatic',
    titanium: 'titanium',
    'liquid-gold': 'gold',
    'dark-metal': 'dark',
    'brushed-metal': 'brushed',
    'aurora-metal': 'aurora'
  }
  var LEGACY_SURFACES = { border: 'rim', full: 'full', highlight: 'local' }
  var LEGACY_MOTIONS = { 'ring-sweep': 'sweep', flow: 'flow', static: 'static', wave: 'wave' }
  var LEGACY_TRIGGERS = { content: 'typing', focus: 'focus', always: 'always', working: 'working' }
  var SURFACES = ['rim', 'full', 'local']
  var MOTIONS = ['static', 'flow', 'sweep', 'wave']
  var TRIGGERS = ['typing', 'focus', 'always', 'working']

  var clamp = function (value, min, max) { return Math.max(min, Math.min(max, value)) }
  function number(value, fallback) {
    var n = Number(value)
    return Number.isFinite(n) ? n : fallback
  }
  function oneOf(value, allowed, legacy, fallback) {
    if (typeof value === 'string' && legacy && Object.prototype.hasOwnProperty.call(legacy, value)) {
      return legacy[value]
    }
    return typeof value === 'string' && allowed.indexOf(value) >= 0 ? value : fallback
  }
  function getMaterial(id) {
    var key = typeof id === 'string' && LEGACY_MATERIALS[id] ? LEGACY_MATERIALS[id] : id
    for (var i = 0; i < MATERIALS.length; i += 1) if (MATERIALS[i].id === key) return MATERIALS[i]
    return MATERIALS[0]
  }

  /** Normalise a full or partial config, including old saved shapes. */
  function normalizeConfig(value, fallback) {
    var base = fallback && typeof fallback === 'object' ? fallback : DEFAULTS
    var raw = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
    var has = function (key) {
      return Object.prototype.hasOwnProperty.call(raw, key) && raw[key] !== undefined
    }
    var out = {
      enabled: typeof raw.enabled === 'boolean' ? raw.enabled : base.enabled !== false,
      material: oneOf(raw.material, MATERIALS.map(function (m) { return m.id }), LEGACY_MATERIALS, base.material),
      surface: oneOf(raw.surface, SURFACES, LEGACY_SURFACES, base.surface),
      halo: typeof raw.halo === 'boolean' ? raw.halo : typeof raw.glow === 'boolean' ? raw.glow : base.halo,
      environment:
        typeof raw.environment === 'boolean'
          ? raw.environment
          : typeof raw.reflection === 'boolean'
            ? raw.reflection
            : base.environment,
      cursorReflection: typeof raw.cursorReflection === 'boolean' ? raw.cursorReflection : base.cursorReflection,
      neighborReflection:
        typeof raw.neighborReflection === 'boolean' ? raw.neighborReflection : base.neighborReflection,
      bend: typeof raw.bend === 'boolean' ? raw.bend : typeof raw.deform === 'boolean' ? raw.deform : base.bend,
      motion: oneOf(raw.motion, MOTIONS, LEGACY_MOTIONS, base.motion),
      trigger: oneOf(raw.trigger, TRIGGERS, LEGACY_TRIGGERS, base.trigger),
      reflection: clamp(
        number(
          has('reflection') && typeof raw.reflection === 'number' ? raw.reflection : raw.reflectionStrength,
          base.reflection
        ),
        0,
        1
      ),
      highlight: clamp(number(has('highlight') ? raw.highlight : raw.highlightBrightness, base.highlight), 0, 1),
      edgeWidth: clamp(number(has('edgeWidth') ? raw.edgeWidth : raw.edgeThickness, base.edgeWidth), 0, 8),
      haloRange: clamp(number(has('haloRange') ? raw.haloRange : raw.glowRange, base.haloRange), 0, 48),
      dispersion: clamp(number(has('dispersion') ? raw.dispersion : undefined, base.dispersion), 0, 1),
      speed: clamp(number(has('speed') ? raw.speed : raw.flowSpeed, base.speed), 0.1, 2.5),
      bendStrength: clamp(
        number(has('bendStrength') ? raw.bendStrength : raw.deformStrength, base.bendStrength),
        0,
        1
      ),
      cursorRange: clamp(number(has('cursorRange') ? raw.cursorRange : undefined, base.cursorRange), 0, 240)
    }
    var preset = getMaterial(out.material)
    if (has('roughness')) {
      out.roughness = raw.roughness === null ? null : clamp(number(raw.roughness, preset.roughness), 0, 1)
    } else if (raw.material !== undefined && out.material !== base.material) {
      out.roughness = null
    } else {
      out.roughness = base.roughness === undefined ? DEFAULTS.roughness : base.roughness
    }
    return out
  }
  function resolveRoughness(config) {
    var material = getMaterial(config.material)
    return config.roughness === null || config.roughness === undefined
      ? material.roughness
      : clamp(config.roughness, 0, 1)
  }

  function findComposerButtons() {
    if (typeof document === 'undefined' || !document.querySelectorAll) return []
    try {
      return Array.prototype.slice.call(document.querySelectorAll(BUTTON_SELECTOR))
    } catch (error) {
      return []
    }
  }
  function findEditor() {
    if (typeof document === 'undefined' || !document.querySelector) return null
    try {
      return document.querySelector(EDITOR_SELECTOR)
    } catch (error) {
      return null
    }
  }
  function editorText(editor) {
    if (!editor) return ''
    return String(editor.textContent || '')
      .replace(/[​‌‍﻿]/g, '')
      .trim()
  }
  function isWorking() {
    if (typeof document === 'undefined' || !document.querySelector) return false
    try {
      return Boolean(document.querySelector(WORKING_SELECTOR))
    } catch (error) {
      return false
    }
  }
  function computeActive(config) {
    if (config.enabled === false) return false
    if (config.trigger === 'always') return true
    if (config.trigger === 'working') return isWorking()
    var editor = findEditor()
    if (!editor) return false
    if (config.trigger === 'focus') {
      return document.activeElement === editor || !!(editor.contains && editor.contains(document.activeElement))
    }
    return editorText(editor).length > 0
  }
  function neighborTargets(button, config) {
    if (!config.neighborReflection) return []
    // The adjacent component is the composer toolbar row that holds the
    // model selector and the round action. It sits right beside the button,
    // so the reflection is local instead of tinting the message editor.
    var row = button.parentElement && button.parentElement.parentElement
    if (row && row !== button && row.getBoundingClientRect && row.getBoundingClientRect().width) {
      return [row]
    }
    var parent = button.parentElement
    if (parent && parent !== button) return [parent]
    var editor = findEditor()
    return editor && editor !== button ? [editor] : []
  }

  var orcaRetryTimer = 0
  var orcaRetryOptions = null

  function renderer() {
    return root.OrcaMetalFX || null
  }

  function buildMountOptions(config) {
    return {
      enabled: config.enabled,
      material: config.material,
      surface: config.surface,
      halo: config.halo,
      environment: config.environment,
      cursorReflection: config.cursorReflection,
      neighborReflection: config.neighborReflection,
      bend: config.bend,
      motion: config.motion,
      trigger: 'always',
      reflection: config.reflection,
      highlight: config.highlight,
      roughness: config.roughness,
      edgeWidth: config.edgeWidth,
      haloRange: config.haloRange,
      dispersion: config.dispersion,
      speed: config.speed,
      bendStrength: config.bendStrength,
      cursorRange: config.cursorRange,
      animated: true
    }
  }

  function attachOrca(options) {
    var opts = options || {}
    var config = normalizeConfig(opts.config)
    var existing = root.__orcaLiquidMetal
    if (existing && existing.version === VERSION && existing.update && existing.build === BUILD) {
      if (!config.enabled) {
        if (existing.dispose) existing.dispose()
        return null
      }
      existing.update(config)
      return existing
    }
    if (existing && existing.dispose) existing.dispose()

    if (!config.enabled || typeof document === 'undefined' || !document.body) return null
    var fx = renderer()
    if (!fx || typeof fx.mount !== 'function') {
      // The injector embeds metal-fx.js first; if a host somehow lacks it,
      // retry quietly instead of throwing into the host page.
      orcaRetryOptions = opts
      if (!orcaRetryTimer) {
        orcaRetryTimer = setTimeout(function () {
          orcaRetryTimer = 0
          if (orcaRetryOptions) attachOrca(orcaRetryOptions)
        }, 1200)
      }
      return null
    }
    var buttons = findComposerButtons()
    if (!buttons.length) {
      orcaRetryOptions = opts
      if (!orcaRetryTimer) {
        orcaRetryTimer = setTimeout(function () {
          orcaRetryTimer = 0
          if (orcaRetryOptions) attachOrca(orcaRetryOptions)
        }, 1200)
      }
      return null
    }
    orcaRetryOptions = null
    if (orcaRetryTimer) {
      clearTimeout(orcaRetryTimer)
      orcaRetryTimer = 0
    }

    var registry = []
    var active = false
    var disposed = false
    var paused = false
    var reconcileTimer = 0
    var mutationObserver = null
    var editorListeners = []
    var lastEditor = null

    function mountButton(button) {
      var instance = fx.mount(button, Object.assign(buildMountOptions(config), {
        reflectionTargets: neighborTargets(button, config)
      }))
      instance.setActive(active && !paused)
      return instance
    }

    function reconcile() {
      if (disposed) return
      var connected = []
      for (var i = 0; i < registry.length; i += 1) {
        if (registry[i].element.isConnected) connected.push(registry[i])
        else registry[i].instance.destroy()
      }
      registry = connected
      var found = findComposerButtons()
      for (var j = 0; j < found.length; j += 1) {
        var exists = false
        for (var k = 0; k < registry.length; k += 1) {
          if (registry[k].element === found[j]) { exists = true; break }
        }
        if (!exists) registry.push({ element: found[j], instance: mountButton(found[j]) })
      }
      // Re-target the neighbour reflection when the composer editor changed.
      var editor = findEditor()
      if (editor !== lastEditor) {
        lastEditor = editor
        updateTargets()
      }
    }

    function updateTargets() {
      for (var i = 0; i < registry.length; i += 1) {
        registry[i].instance.update({
          reflectionTargets: neighborTargets(registry[i].element, config)
        })
      }
    }

    function updateActive() {
      if (disposed) return
      var next = paused ? false : computeActive(config)
      if (next === active) return
      active = next
      for (var i = 0; i < registry.length; i += 1) registry[i].instance.setActive(active)
    }

    function onDocumentEvent() {
      reconcile()
      updateActive()
      // The native icon colour follows the composer state (empty / typing /
      // disabled); redraw once so the adaptive centre contrast keeps up even
      // when the motion is static and the loop is parked.
      for (var i = 0; i < registry.length; i += 1) registry[i].instance.render()
    }
    function onViewportChange() {
      reconcile()
      for (var i = 0; i < registry.length; i += 1) registry[i].instance.render()
    }
    function onVisibilityChange() {
      if (typeof document !== 'undefined' && document.hidden) {
        for (var i = 0; i < registry.length; i += 1) registry[i].instance.setPaused(true)
      } else {
        for (var i = 0; i < registry.length; i += 1) registry[i].instance.setPaused(paused)
        updateActive()
      }
    }

    function bindEditor() {
      var editor = findEditor()
      if (editor === lastEditor) return
      for (var i = 0; i < editorListeners.length; i += 1) {
        var item = editorListeners[i]
        item.target.removeEventListener(item.type, item.handler, item.capture)
      }
      editorListeners = []
      lastEditor = editor
      if (!editor) return
      var events = ['input', 'focus', 'blur', 'keyup', 'compositionend']
      for (var j = 0; j < events.length; j += 1) {
        var handler = function () { updateActive() }
        editor.addEventListener(events[j], handler, true)
        editorListeners.push({ target: editor, type: events[j], handler: handler, capture: true })
      }
    }

    document.addEventListener('input', onDocumentEvent, true)
    document.addEventListener('focusin', onDocumentEvent, true)
    document.addEventListener('focusout', onDocumentEvent, true)
    document.addEventListener('keyup', onDocumentEvent, true)
    root.addEventListener('resize', onViewportChange, { passive: true })
    root.addEventListener('scroll', onViewportChange, { passive: true, capture: true })
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', onVisibilityChange)
    }
    if (typeof MutationObserver === 'function') {
      try {
        mutationObserver = new MutationObserver(function () {
          bindEditor()
          reconcile()
          updateActive()
        })
        mutationObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['data-native-chat-working', 'data-variant', 'data-size'],
          subtree: true
        })
      } catch (error) {
        mutationObserver = null
      }
    }
    if (typeof setInterval === 'function') {
      reconcileTimer = setInterval(function () {
        bindEditor()
        reconcile()
        updateActive()
      }, 400)
    }

    reconcile()
    bindEditor()
    updateActive()

    var controller = {
      version: VERSION,
      build: BUILD,
      engine: ENGINE,
      get mode() {
        return registry.length ? registry[0].instance.mode : 'off'
      },
      update: function (nextConfig) {
        if (disposed) return controller
        config = normalizeConfig(nextConfig, config)
        if (!config.enabled) {
          for (var i = 0; i < registry.length; i += 1) registry[i].instance.destroy()
          registry = []
          active = false
          return controller
        }
        for (var j = 0; j < registry.length; j += 1) {
          registry[j].instance.update(Object.assign(buildMountOptions(config), {
            reflectionTargets: neighborTargets(registry[j].element, config)
          }))
        }
        reconcile()
        updateActive()
        return controller
      },
      pause: function () {
        paused = true
        updateActive()
        return controller
      },
      resume: function () {
        paused = false
        updateActive()
        return controller
      },
      diagnostics: function () {
        var diag = registry.length
          ? registry[0].instance.diagnostics()
          : { version: VERSION, engine: ENGINE, mode: 'off', contexts: 0, backend: 'off' }
        diag.buttons = registry.length
        diag.trigger = config.trigger
        diag.active = active
        diag.paused = paused
        return diag
      },
      dispose: function () {
        if (disposed) return
        disposed = true
        document.removeEventListener('input', onDocumentEvent, true)
        document.removeEventListener('focusin', onDocumentEvent, true)
        document.removeEventListener('focusout', onDocumentEvent, true)
        document.removeEventListener('keyup', onDocumentEvent, true)
        root.removeEventListener('resize', onViewportChange)
        root.removeEventListener('scroll', onViewportChange, true)
        if (typeof document !== 'undefined' && document.removeEventListener) {
          document.removeEventListener('visibilitychange', onVisibilityChange)
        }
        for (var i = 0; i < editorListeners.length; i += 1) {
          var item = editorListeners[i]
          item.target.removeEventListener(item.type, item.handler, item.capture)
        }
        editorListeners = []
        if (mutationObserver) mutationObserver.disconnect()
        if (reconcileTimer) clearInterval(reconcileTimer)
        reconcileTimer = 0
        for (var j = 0; j < registry.length; j += 1) {
          try { registry[j].instance.destroy() } catch (error) {}
        }
        registry = []
        if (root.__orcaLiquidMetal === controller) delete root.__orcaLiquidMetal
      }
    }
    root.__orcaLiquidMetal = controller
    return controller
  }

  function removeOrca() {
    if (orcaRetryTimer) {
      clearTimeout(orcaRetryTimer)
      orcaRetryTimer = 0
    }
    orcaRetryOptions = null
    var controller = root.__orcaLiquidMetal
    if (controller && controller.dispose) controller.dispose()
    if (root.__orcaLiquidMetal) delete root.__orcaLiquidMetal
    if (typeof document !== 'undefined' && document.querySelectorAll) {
      var layers = document.querySelectorAll('.orca-metal-fx-layer')
      for (var i = 0; i < layers.length; i += 1) layers[i].remove()
      var neighbors = document.querySelectorAll('.orca-metal-fx-neighbor')
      for (var j = 0; j < neighbors.length; j += 1) neighbors[j].remove()
    }
  }

  var api = {
    version: VERSION,
    build: BUILD,
    engine: ENGINE,
    BUTTON_SELECTOR: BUTTON_SELECTOR,
    MATERIALS: MATERIALS,
    DEFAULTS: DEFAULTS,
    getMaterial: getMaterial,
    normalizeConfig: normalizeConfig,
    normalizeMaterial: function (value) { return getMaterial(value && value.id) },
    resolveRoughness: resolveRoughness,
    attachOrca: attachOrca,
    removeOrca: removeOrca,
    diagnostics: function () {
      var controller = root.__orcaLiquidMetal
      return controller && controller.diagnostics
        ? controller.diagnostics()
        : { version: VERSION, engine: ENGINE, mode: 'off', contexts: 0 }
    },
    shaderSource: function () {
      var fx = renderer()
      return fx && fx.shaderSource ? fx.shaderSource() : { vertex: '', fragment: '' }
    }
  }

  if (typeof module === 'object' && module && module.exports) module.exports = api
  root.OrcaLiquidMetal = api
  if (root.window && root.window !== root) root.window.OrcaLiquidMetal = api
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this)
