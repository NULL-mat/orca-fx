/*
 * Liquid Metal preview adapter for the Token Lens panel.
 *
 * The panel owns the capsule configuration UI; this file only owns the stage:
 * it lays out the five component types plus a plain neighbour card, hands
 * them to the shared WebGL engine, forwards pointer movement so the cursor
 * reflection and liquid bending can be felt, and reports the render mode.
 *
 * The stage canvas is created here, not in index.html, so a WebGL failure
 * falls back to the SVG metal without leaving a dead canvas behind.
 */
;(function (root) {
  'use strict'

  var VERSION = 1
  var SPARK =
    'M12 2l2.2 6.2L21 10l-5.4 3.6L17.8 21 12 17.2 6.2 21l2.2-7.4L3 10l6.8-1.8z'
  var FALLBACK_MATERIAL = {
    id: 'liquid-silver',
    base: '#d9e2ec',
    deep: '#46525f',
    tintA: '#9fd3ff',
    tintB: '#cfc0ff',
    highlight: '#ffffff',
    roughness: 0.26,
    dispersion: 0.2
  }

  function resolveMaterial(materials, id) {
    var list = Array.isArray(materials) ? materials : []
    for (var i = 0; i < list.length; i += 1) {
      if (list[i] && list[i].id === id) return list[i]
    }
    return list[0] || FALLBACK_MATERIAL
  }

  function readAccent(stage) {
    try {
      var style = getComputedStyle(stage)
      var value = style.getPropertyValue('--ptv-accent').trim() || style.getPropertyValue('--orca-primary').trim()
      return /^#[0-9a-f]{3,6}$/i.test(value) ? value : '#9fd3ff'
    } catch (error) {
      return '#9fd3ff'
    }
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value))
  }

  /**
   * Design-space layout (360 × 220) scaled to the stage. All five component
   * types are visible at once, and the plain card on the right is what the
   * metal components reflect.
   */
  function layout(stage, config) {
    var rect = stage.getBoundingClientRect()
    var width = Math.max(260, rect.width || stage.clientWidth || 360)
    var height = Math.max(200, rect.height || stage.clientHeight || 260)
    var scale = clamp(Math.min(width / 360, height / 220), 0.62, 1.5)
    var offsetX = (width - 360 * scale) / 2
    var offsetY = (height - 220 * scale) / 2 - 6
    var family = ''
    try {
      family = getComputedStyle(stage).fontFamily || ''
    } catch (error) {
      family = ''
    }
    var font =
      '700 ' + (46 * scale).toFixed(1) + 'px ' + (family || 'system-ui, sans-serif')

    function node(id, kind, x, y, w, h, radius, extra) {
      return Object.assign(
        {
          id: id,
          kind: kind,
          rect: {
            x: offsetX + x * scale,
            y: offsetY + y * scale,
            w: w * scale,
            h: h * scale
          },
          radius: radius * scale,
          selected: kind === config.component
        },
        extra || {}
      )
    }

    return [
      node('circle', 'circle', 14, 12, 58, 58, 29, { text: 'ArrowUp' }),
      node('text', 'text', 88, 10, 170, 62, 10, { text: 'Liquid', font: font }),
      node('badge', 'badge', 274, 32, 58, 24, 12, { text: 'NEW' }),
      node('button', 'button', 14, 104, 120, 40, 20, { text: 'Send' }),
      node('icon', 'icon', 150, 105, 38, 38, 10, { path: SPARK }),
      node('neighbor', 'plain', 204, 100, 142, 48, 14, { text: 'Neighbour' })
    ]
  }

  function placeLabels(stage, nodes) {
    var labels = stage.querySelectorAll('[data-metal-label]')
    var byId = {}
    for (var i = 0; i < nodes.length; i += 1) byId[nodes[i].id] = nodes[i]
    for (var j = 0; j < labels.length; j += 1) {
      var label = labels[j]
      var node = byId[label.getAttribute('data-metal-label')]
      if (!node) continue
      label.style.left = node.rect.x + 'px'
      label.style.top = node.rect.y + 'px'
      label.style.width = node.rect.w + 'px'
      label.style.height = node.rect.h + 'px'
    }
  }

  function mount(options) {
    var opts = options || {}
    var stage = opts.stage
    if (!stage || typeof document === 'undefined') return null
    if (!root.OrcaLiquidMetal || typeof root.OrcaLiquidMetal.create !== 'function') {
      return {
        version: VERSION,
        mode: 'off',
        update: function () {},
        pause: function () {},
        resume: function () {},
        dispose: function () {},
        diagnostics: function () {
          return { version: VERSION, engine: 'liquid-metal', mode: 'off', contexts: 0, nodes: 0 }
        }
      }
    }

    var config = opts.config || {}
    var materials = Array.isArray(opts.materials) ? opts.materials : []
    var reducedMotion = Boolean(opts.reducedMotion)
    var onStatus = typeof opts.onStatus === 'function' ? opts.onStatus : null
    var disposed = false
    var paused = false

    var canvas = document.createElement('canvas')
    canvas.className = 'metal-canvas'
    canvas.setAttribute('aria-hidden', 'true')
    stage.insertBefore(canvas, stage.firstChild)
    var fallback = document.createElement('div')
    fallback.className = 'metal-fallback'
    fallback.setAttribute('aria-hidden', 'true')
    stage.insertBefore(fallback, canvas.nextSibling)

    var nodes = layout(stage, config)
    placeLabels(stage, nodes)
    var engine = root.OrcaLiquidMetal.create({
      canvas: canvas,
      fallbackContainer: fallback,
      nodes: nodes,
      config: config,
      material: resolveMaterial(materials, config.material),
      reducedMotion: reducedMotion,
      accent: readAccent(stage),
      // The preview stage paints its own dark backdrop in both themes, so
      // theme detection from the surrounding panel would pick the wrong tone.
      theme: 'dark',
      mode: 'preview'
    })
    engine.setActive(config.enabled !== false)
    engine.render()

    function report() {
      if (!onStatus) return
      try {
        onStatus(engine.diagnostics())
      } catch (error) {
        /* status is diagnostic only */
      }
    }

    function relayout() {
      if (disposed) return
      nodes = layout(stage, config)
      placeLabels(stage, nodes)
      engine.setNodes(nodes)
      engine.setConfig(config, resolveMaterial(materials, config.material))
      engine.setActive(config.enabled !== false)
      engine.render()
      report()
    }

    var resizeObserver = null
    if (typeof ResizeObserver === 'function') {
      try {
        resizeObserver = new ResizeObserver(relayout)
        resizeObserver.observe(stage)
      } catch (error) {
        resizeObserver = null
      }
    }

    var motionQuery = null
    function onMotionChange(event) {
      reducedMotion = Boolean(event.matches)
      engine.setReducedMotion(reducedMotion)
      engine.render()
    }
    try {
      motionQuery =
        typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null
      if (motionQuery && motionQuery.addEventListener) {
        motionQuery.addEventListener('change', onMotionChange)
      }
    } catch (error) {
      motionQuery = null
    }

    var pressedIndex = -1
    function pointerPoint(event) {
      var rect = stage.getBoundingClientRect()
      return { x: event.clientX - rect.left, y: event.clientY - rect.top }
    }
    function applyHover(event, press) {
      if (disposed || paused) return
      var point = pointerPoint(event)
      engine.setPointer(point.x, point.y, true)
      for (var i = 0; i < nodes.length; i += 1) {
        var r = nodes[i].rect
        var inside =
          point.x >= r.x && point.x <= r.x + r.w && point.y >= r.y && point.y <= r.y + r.h
        engine.setNodeState(i, inside, inside && (press || pressedIndex === i))
      }
    }
    function onPointerMove(event) {
      applyHover(event, false)
    }
    function onPointerDown(event) {
      pressedIndex = -1
      var point = pointerPoint(event)
      for (var i = 0; i < nodes.length; i += 1) {
        var r = nodes[i].rect
        if (point.x >= r.x && point.x <= r.x + r.w && point.y >= r.y && point.y <= r.y + r.h) {
          pressedIndex = i
          break
        }
      }
      applyHover(event, true)
    }
    function onPointerUp(event) {
      pressedIndex = -1
      applyHover(event, false)
    }
    function onPointerLeave() {
      if (disposed) return
      pressedIndex = -1
      engine.setPointer(0, 0, false)
      for (var i = 0; i < nodes.length; i += 1) engine.setNodeState(i, false, false)
    }
    stage.addEventListener('pointermove', onPointerMove, { passive: true })
    stage.addEventListener('pointerdown', onPointerDown, { passive: true })
    stage.addEventListener('pointerleave', onPointerLeave)
    stage.addEventListener('pointercancel', onPointerLeave)
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerup', onPointerUp, { passive: true })
      window.addEventListener('pointercancel', onPointerUp, { passive: true })
    }

    report()

    return {
      version: VERSION,
      get mode() {
        return engine.mode
      },
      update: function (nextConfig, nextMaterials) {
        if (disposed) return
        config = nextConfig || config
        if (Array.isArray(nextMaterials)) materials = nextMaterials
        relayout()
      },
      setReducedMotion: function (value) {
        reducedMotion = Boolean(value)
        engine.setReducedMotion(reducedMotion)
        engine.render()
      },
      pause: function () {
        paused = true
        engine.pause()
        report()
      },
      resume: function () {
        paused = false
        engine.resume()
        engine.render()
        report()
      },
      diagnostics: function () {
        var diag = engine.diagnostics()
        diag.preview = true
        diag.fallback = engine.mode === 'fallback'
        return diag
      },
      dispose: function () {
        if (disposed) return
        disposed = true
        stage.removeEventListener('pointermove', onPointerMove)
        stage.removeEventListener('pointerdown', onPointerDown)
        stage.removeEventListener('pointerleave', onPointerLeave)
        stage.removeEventListener('pointercancel', onPointerLeave)
        if (typeof window !== 'undefined') {
          window.removeEventListener('pointerup', onPointerUp)
          window.removeEventListener('pointercancel', onPointerUp)
        }
        if (resizeObserver) resizeObserver.disconnect()
        if (motionQuery && motionQuery.removeEventListener) {
          motionQuery.removeEventListener('change', onMotionChange)
        }
        try {
          engine.dispose()
        } catch (error) {
          /* already disposed */
        }
        canvas.remove()
        fallback.remove()
      }
    }
  }

  root.OrcaMetalPreview = {
    version: VERSION,
    mount: mount
  }
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this)
