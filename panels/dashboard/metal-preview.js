/*
 * Liquid Metal preview adapter for the Token Lens panel.
 *
 * The panel owns the capsule configuration UI; this file only owns the stage:
 * it lays out one fixed circle-button subject plus one plain neighbour card,
 * hands them to the shared WebGL engine, forwards pointer movement so the
 * cursor reflection and liquid bending can be felt, and reports the render
 * mode.
 *
 * The preview subject is always the default circle button. The component type
 * is no longer selectable; an old saved `metal.component` value is accepted by
 * the config model for backward compatibility but deliberately ignored here.
 * The stage canvas is created here, not in index.html, so a WebGL failure falls
 * back to the SVG metal without leaving a dead canvas behind.
 */
;(function (root) {
  'use strict'

  var VERSION = 1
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
   * Compact layout: one fixed circle-button subject at the real composer
   * button size (32×32 CSS px on desktop), drawn above a plain neighbour card
   * so the neighbour reflection still has something to reflect. Only a short
   * clamp shrinks the subject on a very short stage, never grows it.
   */
  function layout(stage) {
    var rect = stage.getBoundingClientRect()
    var width = Math.max(180, rect.width || stage.clientWidth || 300)
    var height = Math.max(96, rect.height || stage.clientHeight || 120)

    var buttonSize = 32
    var pad = 10
    var hint = 20
    var gap = 10
    var neighbourH = clamp(height * 0.2, 26, 34)
    var neighbourW = clamp(width * 0.5, 140, 240)
    var neighbourY = height - hint - neighbourH
    var areaTop = pad
    var areaH = Math.max(24, neighbourY - gap - areaTop)
    var cx = width / 2

    function subject(kind, w, h, radius, extra) {
      return Object.assign(
        {
          id: kind,
          kind: kind,
          rect: {
            x: cx - w / 2,
            y: areaTop + (areaH - h) / 2,
            w: w,
            h: h
          },
          radius: radius,
          selected: kind === 'circle'
        },
        extra || {}
      )
    }

    // Real composer button size on desktop; the clamp is a safety net for an
    // unusually short stage and never grows the subject past 32px.
    var circleSize = clamp(buttonSize, 24, Math.min(areaH, width * 0.5))
    var primary = subject('circle', circleSize, circleSize, circleSize / 2, {
      text: 'ArrowUp'
    })

    var neighbour = {
      id: 'neighbor',
      kind: 'plain',
      rect: {
        x: cx - neighbourW / 2,
        y: neighbourY,
        w: neighbourW,
        h: neighbourH
      },
      radius: Math.min(12, neighbourH / 2),
      selected: false,
      text: 'Neighbour',
      labelSize: clamp(neighbourH * 0.3, 10, 14)
    }

    return [primary, neighbour]
  }

  function placeLabels(stage, nodes) {
    var labels = stage.querySelectorAll('[data-metal-label]')
    var byId = {}
    for (var i = 0; i < nodes.length; i += 1) byId[nodes[i].id] = nodes[i]
    for (var j = 0; j < labels.length; j += 1) {
      var label = labels[j]
      var node = byId[label.getAttribute('data-metal-label')]
      // Tight, non-overlapping layout: a label without a node must not
      // linger at a stale position from the previous component type.
      label.hidden = !node
      if (!node) continue
      label.style.left = node.rect.x + 'px'
      label.style.top = node.rect.y + 'px'
      label.style.width = node.rect.w + 'px'
      label.style.height = node.rect.h + 'px'
      label.style.fontSize = node.labelSize ? node.labelSize + 'px' : ''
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

    var nodes = layout(stage)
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
      nodes = layout(stage)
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
