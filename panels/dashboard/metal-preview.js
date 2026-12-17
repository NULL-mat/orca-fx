/*
 * Metal preview adapter for the dashboard.
 *
 * The panel owns the configuration UI; this file owns the two live surfaces:
 *
 *   - the focused preview stage: one real 32×32 circular send-button subject
 *     (the same size as Orca's composer button) plus a plain neighbour card
 *     used only to inspect neighbour reflection;
 *   - material chips: each chip gets a real circular button thumbnail driven
 *     by the same renderer, so the gallery shows the material, not a gradient.
 *
 * Everything is delegated to `window.OrcaMetalFX`; this adapter never draws
 * metal itself.
 */
;(function (root) {
  'use strict'

  var VERSION = 2
  var clamp = function (value, min, max) { return Math.max(min, Math.min(max, value)) }

  function fx() {
    return root.OrcaMetalFX && typeof root.OrcaMetalFX.mount === 'function' ? root.OrcaMetalFX : null
  }

  function layout(stage) {
    var rect = stage.getBoundingClientRect()
    var style = typeof getComputedStyle === 'function' ? getComputedStyle(stage) : null
    var width = Math.max(180, rect.width || stage.clientWidth || 300)
    var height = Math.max(96, rect.height || stage.clientHeight || 120)
    var hint = 20
    var pad = 10
    var gap = 10
    var neighbourH = clamp(height * 0.2, 26, 34)
    var neighbourW = clamp(width * 0.5, 140, 240)
    var neighbourY = height - hint - neighbourH
    var areaH = Math.max(24, neighbourY - gap - pad)
    var cx = width / 2
    var circleSize = clamp(32, 24, Math.min(areaH, width * 0.5))
    return {
      style: style,
      width: width,
      height: height,
      circle: {
        x: cx - circleSize / 2,
        y: pad + (areaH - circleSize) / 2,
        w: circleSize,
        h: circleSize
      },
      neighbour: {
        x: cx - neighbourW / 2,
        y: neighbourY,
        w: neighbourW,
        h: neighbourH
      }
    }
  }

  function place(element, box) {
    if (!element) return
    element.hidden = false
    element.style.left = box.x + 'px'
    element.style.top = box.y + 'px'
    element.style.width = box.w + 'px'
    element.style.height = box.h + 'px'
  }

  function mountElement(element, config, extra) {
    var api = fx()
    if (!api || !element) return null
    var options = Object.assign({}, config || {}, {
      trigger: 'always',
      animated: true,
      reflectionTargets: []
    }, extra || {})
    var instance = api.mount(element, options)
    instance.setActive(config ? config.enabled !== false : true)
    instance.render()
    return instance
  }

  function mount(options) {
    var opts = options || {}
    var stage = opts.stage
    if (!stage || typeof document === 'undefined') return null
    var circle = stage.querySelector('[data-metal-label="circle"]')
    var neighbour = stage.querySelector('[data-metal-label="neighbor"]')
    var api = fx()
    var config = opts.config || {}
    var paused = false
    var disposed = false
    var engine = null

    function boxes() {
      var boxes = layout(stage)
      place(circle, boxes.circle)
      place(neighbour, boxes.neighbour)
      return boxes
    }
    boxes()

    function targets() {
      return config.neighborReflection && neighbour ? [neighbour] : []
    }

    function buildOptions() {
      return Object.assign({}, config, {
        trigger: 'always',
        animated: !paused,
        reflectionTargets: targets()
      })
    }

    if (api && circle) {
      engine = api.mount(circle, buildOptions())
      engine.setActive(config.enabled !== false)
      engine.render()
    }

    function report() {
      if (typeof opts.onStatus !== 'function') return
      var diagnostic = engine
        ? engine.diagnostics()
        : { version: VERSION, engine: 'metal-fx', mode: 'off', nodes: 0, contexts: 0 }
      diagnostic.preview = true
      diagnostic.fallback = diagnostic.mode === 'canvas2d'
      try { opts.onStatus(diagnostic) } catch (error) {}
    }

    var resizeObserver = null
    if (typeof ResizeObserver === 'function') {
      try {
        resizeObserver = new ResizeObserver(function () {
          if (disposed) return
          boxes()
          if (engine) engine.render()
        })
        resizeObserver.observe(stage)
      } catch (error) {
        resizeObserver = null
      }
    }

    // The renderer reads the real window pointer; the stage needs no pointer
    // wiring of its own (and must not swallow the panel's clicks).

    report()

    return {
      version: VERSION,
      get mode() { return engine ? engine.mode : 'off' },
      update: function (nextConfig) {
        if (disposed) return
        config = nextConfig || config
        boxes()
        if (engine) {
          engine.update(buildOptions())
          engine.setActive(config.enabled !== false)
          engine.render()
        }
        report()
      },
      pause: function () {
        paused = true
        if (engine) {
          engine.setAnimated(false)
          engine.render()
        }
        report()
      },
      resume: function () {
        paused = false
        if (engine) {
          engine.setAnimated(true)
          engine.render()
        }
        report()
      },
      diagnostics: function () {
        var diagnostic = engine
          ? engine.diagnostics()
          : { version: VERSION, engine: 'metal-fx', mode: 'off', nodes: 0, contexts: 0 }
        diagnostic.preview = true
        diagnostic.fallback = diagnostic.mode === 'canvas2d'
        return diagnostic
      },
      dispose: function () {
        if (disposed) return
        disposed = true
        if (resizeObserver) resizeObserver.disconnect()
        if (engine) {
          try { engine.destroy() } catch (error) {}
          engine = null
        }
      }
    }
  }

  /** A live circular button thumbnail for a material chip. */
  function mountThumbnail(element, config, materialId) {
    if (!element) return null
    var thumbConfig = Object.assign({}, config || {}, {
      material: materialId || (config && config.material) || 'silver',
      halo: false,
      cursorReflection: false,
      neighborReflection: false,
      trigger: 'always',
      surface: (config && config.surface) || 'rim',
      motion: (config && config.motion) || 'flow',
      animated: true
    })
    return mountElement(element, thumbConfig)
  }

  root.OrcaMetalPreview = {
    version: VERSION,
    mount: mount,
    mountThumbnail: mountThumbnail,
    layout: layout
  }
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this)
