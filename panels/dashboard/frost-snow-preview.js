/*
 * Frost & Snow preview adapter for the FX for Orca panel.
 *
 * The panel is a separate document from Orca's chat renderer, so it cannot
 * reuse the injector's `attach()` runtime (that one discovers the real chat
 * composer card, appends a fixed canvas to `document.body` and owns a
 * renderer-global singleton). Instead this adapter drives the same engine's
 * pure model/paint functions against one small, isolated composer stage. The
 * injected effect is never touched.
 *
 * The adapter owns one canvas, one animation loop and its listeners. The
 * panel mounts it when the Frost & Snow detail opens and disposes it when the
 * detail closes or another tab is shown.
 */
;(function (root) {
  'use strict'

  var VERSION = 1
  /** Visible air above the preview composer card, in CSS pixels. */
  var STAGE_HEADROOM = 128
  var FPS_BY_MOTION = { fall: 30, rise: 30, float: 24, twinkle: 18 }

  function clamp01(value) {
    return Math.min(1, Math.max(0, value))
  }

  function now() {
    return root.performance && typeof root.performance.now === 'function'
      ? root.performance.now()
      : Date.now()
  }

  function depositMs(config) {
    return 2600 - (config.depositSpeed / 100) * 2000
  }

  function schemeOf(node) {
    try {
      var style = root.getComputedStyle ? root.getComputedStyle(node) : null
      var match = style && String(style.backgroundColor || '').match(/rgba?\(([^)]+)\)/)
      if (match) {
        var parts = match[1].replace(/\//g, ' ').split(/[\s,]+/)
        var r = Number(parts[0])
        var g = Number(parts[1])
        var b = Number(parts[2])
        var alpha = parts.length > 3 ? Number(parts[3]) : 1
        if (
          isFinite(r) &&
          isFinite(g) &&
          isFinite(b) &&
          (!isFinite(alpha) || alpha >= 0.45)
        ) {
          var luma = (r * 299 + g * 587 + b * 114) / 1000
          return luma < 138 ? 'dark' : 'light'
        }
      }
    } catch (error) {
      /* fall through to the OS preference */
    }
    try {
      if (
        root.matchMedia &&
        root.matchMedia('(prefers-color-scheme: dark)').matches
      ) {
        return 'dark'
      }
    } catch (error) {
      /* keep light */
    }
    return 'light'
  }

  function roundRectPath(ctx, x, y, width, height, radius) {
    var r = Math.max(0, Math.min(radius, width / 2, height / 2))
    ctx.beginPath()
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, width, height, r)
      return
    }
    ctx.moveTo(x + r, y)
    ctx.lineTo(x + width - r, y)
    ctx.arcTo(x + width, y, x + width, y + r, r)
    ctx.lineTo(x + width, y + height - r)
    ctx.arcTo(x + width, y + height, x + width - r, y + height, r)
    ctx.lineTo(x + r, y + height)
    ctx.arcTo(x, y + height, x, y + height - r, r)
    ctx.lineTo(x, y + r)
    ctx.arcTo(x, y, x + r, y, r)
    ctx.closePath()
  }

  function mount(options) {
    var opts = options || {}
    var stage = opts.stage
    var canvas = opts.canvas || (stage && stage.querySelector('canvas'))
    var card = opts.card || (stage && stage.querySelector('[data-frost-preview-card]'))
    var engine = root.OrcaFrostSnow
    if (
      !stage ||
      !canvas ||
      !card ||
      !engine ||
      typeof engine.buildModel !== 'function'
    ) {
      return null
    }

    var context =
      typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null
    var config = engine.normalizeConfig(
      Object.assign({}, opts.config, { enabled: true })
    )
    var radius = Number.isFinite(opts.radius) ? opts.radius : 12
    var scheme = schemeOf(card)
    var model = null
    var width = 0
    var height = 0
    var offsetX = 0
    var offsetY = 0
    var dpr = 1
    var paused = Boolean(opts.paused)
    var reduced = Boolean(opts.reducedMotion)
    var hovering = false
    var working = false
    var active = false
    var disposed = false
    var raf = 0
    var lastFrame = 0
    var revealStart = 0
    var frames = 0
    var observer = null
    var motionQuery = null
    var themeObserver = null

    function isActive() {
      if (config.trigger === 'focus') return hovering
      if (config.trigger === 'working') return working
      // `content` treats the placeholder copy in the preview card as content,
      // so the stage shows what typing will produce without a real editor.
      return true
    }

    function measure() {
      var stageRect = stage.getBoundingClientRect()
      var cardRect = card.getBoundingClientRect()
      var cssW = Math.max(1, Math.round(stageRect.width))
      var cssH = Math.max(1, Math.round(stageRect.height))
      var nextW = Math.max(1, Math.round(cardRect.width))
      var nextH = Math.max(1, Math.round(cardRect.height))
      dpr = Math.min(2, Math.max(1, root.devicePixelRatio || 1))
      var pixelW = Math.round(cssW * dpr)
      var pixelH = Math.round(cssH * dpr)
      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW
        canvas.height = pixelH
      }
      canvas.style.width = cssW + 'px'
      canvas.style.height = cssH + 'px'
      offsetX = Math.round(cardRect.left - stageRect.left)
      offsetY = Math.round(cardRect.top - stageRect.top)
      if (nextW !== width || nextH !== height || !model) {
        width = nextW
        height = nextH
        rebuild()
      }
    }

    function rebuild() {
      if (disposed) return
      scheme = schemeOf(card)
      model = engine.buildModel(
        Object.assign({}, config, { radius: radius }),
        width,
        height,
        0
      )
      revealStart = now()
    }

    function clear() {
      if (!context) return
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, canvas.width, canvas.height)
    }

    function draw(time) {
      if (!context || !model) return
      measure()
      var reveal =
        reduced || paused
          ? 1
          : clamp01((time - revealStart) / depositMs(config))
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, canvas.width, canvas.height)
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      context.save()
      context.translate(offsetX, offsetY)
      roundRectPath(context, 0, 0, width, height, radius)
      context.clip()
      engine.paintFrost(context, model, scheme, reveal)
      context.restore()
      if (!reduced) {
        context.save()
        context.translate(offsetX, offsetY)
        engine.paintParticles(context, model, scheme, time / 1000)
        context.restore()
      }
      frames += 1
    }

    function start() {
      stop()
      if (disposed || paused || document.hidden) return
      if (!isActive()) {
        active = false
        clear()
        syncDataset()
        return
      }
      active = true
      if (!context) {
        // No 2D context (headless test DOM): keep the state honest but do not
        // spin a frame loop that can never paint.
        syncDataset()
        return
      }
      if (reduced) {
        draw(now())
        syncDataset()
        return
      }
      if (!revealStart) revealStart = now()
      lastFrame = 0
      raf = root.requestAnimationFrame(animate)
      syncDataset()
    }

    function stop() {
      if (raf) root.cancelAnimationFrame(raf)
      raf = 0
    }

    function animate(time) {
      raf = 0
      if (disposed || paused || !active || document.hidden) return
      var fps = FPS_BY_MOTION[config.motion] || 24
      if (lastFrame && time - lastFrame < 1000 / fps - 1) {
        raf = root.requestAnimationFrame(animate)
        return
      }
      lastFrame = time
      draw(time)
      raf = root.requestAnimationFrame(animate)
    }

    function syncDataset() {
      stage.dataset.frostPreview = disposed ? 'off' : 'on'
      if (disposed) return
      stage.dataset.frostPreviewMotion = config.motion
      stage.dataset.frostPreviewForm = config.form
      stage.dataset.frostPreviewPlacement = config.placement
      stage.dataset.frostPreviewTheme = config.theme
      stage.dataset.frostPreviewTrigger = config.trigger
      stage.dataset.frostPreviewState = paused
        ? 'paused'
        : active
          ? 'live'
          : 'idle'
    }

    function onPointerEnter() {
      hovering = true
      if (config.trigger === 'focus') start()
    }

    function onPointerLeave() {
      hovering = false
      if (config.trigger === 'focus') start()
    }

    function onFocusIn() {
      hovering = true
      if (config.trigger === 'focus') start()
    }

    function onFocusOut() {
      hovering = false
      if (config.trigger === 'focus') start()
    }

    function onVisibility() {
      if (document.hidden) stop()
      else start()
    }

    function onMotionChange(event) {
      reduced = Boolean(event.matches)
      if (reduced) {
        stop()
        if (active) draw(now())
      } else {
        start()
      }
      syncDataset()
    }

    function onResize() {
      if (disposed) return
      measure()
      if (!active && !paused) {
        clear()
        return
      }
      if (paused || !active) {
        if (model) draw(now())
        return
      }
      if (reduced) draw(now())
      else start()
    }

    function onThemeChange() {
      if (disposed) return
      scheme = schemeOf(card)
      if (model && (active || paused)) draw(now())
    }

    try {
      motionQuery =
        typeof root.matchMedia === 'function'
          ? root.matchMedia('(prefers-reduced-motion: reduce)')
          : null
      if (motionQuery) reduced = motionQuery.matches
    } catch (error) {
      motionQuery = null
    }

    if (typeof root.ResizeObserver === 'function') {
      observer = new root.ResizeObserver(onResize)
      observer.observe(stage)
      observer.observe(card)
    }
    stage.addEventListener('pointerenter', onPointerEnter)
    stage.addEventListener('pointerleave', onPointerLeave)
    stage.addEventListener('focusin', onFocusIn)
    stage.addEventListener('focusout', onFocusOut)
    document.addEventListener('visibilitychange', onVisibility)
    root.addEventListener('resize', onResize)
    if (motionQuery && motionQuery.addEventListener) {
      motionQuery.addEventListener('change', onMotionChange)
    }
    if (typeof MutationObserver === 'function') {
      themeObserver = new MutationObserver(onThemeChange)
      try {
        themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['class', 'data-theme', 'data-variant', 'data-mode', 'style']
        })
      } catch (error) {
        themeObserver = null
      }
    }

    measure()
    syncDataset()
    start()

    return {
      version: VERSION,
      get disposed() {
        return disposed
      },
      update: function (next) {
        if (disposed) return
        config = engine.normalizeConfig(Object.assign({}, next, { enabled: true }))
        width = 0
        height = 0
        model = null
        measure()
        if (paused) {
          active = false
          if (model) draw(now())
          syncDataset()
          return
        }
        if (!isActive()) {
          active = false
          clear()
          syncDataset()
          return
        }
        if (reduced) {
          active = true
          draw(now())
          syncDataset()
          return
        }
        start()
      },
      pause: function () {
        if (disposed || paused) return
        paused = true
        stop()
        syncDataset()
      },
      resume: function () {
        if (disposed || !paused) return
        paused = false
        start()
      },
      setWorking: function (value) {
        working = Boolean(value)
        start()
      },
      refresh: function () {
        if (disposed) return
        width = 0
        height = 0
        model = null
        measure()
        start()
      },
      diagnostics: function () {
        var stats = model && typeof engine.modelStats === 'function'
          ? engine.modelStats(model)
          : null
        return {
          version: VERSION,
          attached: Boolean(model),
          active: active,
          paused: paused,
          reducedMotion: reduced,
          width: width,
          height: height,
          scheme: scheme,
          motion: config.motion,
          form: config.form,
          placement: config.placement,
          theme: config.theme,
          trigger: config.trigger,
          frames: frames,
          bands: stats ? stats.bands : 0,
          particles: stats ? stats.particles : 0
        }
      },
      dispose: function () {
        if (disposed) return
        disposed = true
        stop()
        if (observer) observer.disconnect()
        observer = null
        stage.removeEventListener('pointerenter', onPointerEnter)
        stage.removeEventListener('pointerleave', onPointerLeave)
        stage.removeEventListener('focusin', onFocusIn)
        stage.removeEventListener('focusout', onFocusOut)
        document.removeEventListener('visibilitychange', onVisibility)
        root.removeEventListener('resize', onResize)
        if (motionQuery && motionQuery.removeEventListener) {
          motionQuery.removeEventListener('change', onMotionChange)
        }
        if (themeObserver) themeObserver.disconnect()
        themeObserver = null
        clear()
        syncDataset()
        delete stage.dataset.frostPreviewMotion
        delete stage.dataset.frostPreviewForm
        delete stage.dataset.frostPreviewPlacement
        delete stage.dataset.frostPreviewTheme
        delete stage.dataset.frostPreviewTrigger
        delete stage.dataset.frostPreviewState
        model = null
        active = false
      }
    }
  }

  root.OrcaFrostSnowPreview = {
    version: VERSION,
    STAGE_HEADROOM: STAGE_HEADROOM,
    mount: mount,
    schemeOf: schemeOf
  }
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this)
