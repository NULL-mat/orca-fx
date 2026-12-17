/*
 * Ambient FX preview adapter for the FX panel.
 *
 * The panel is a separate document from Orca's chat renderer, so it cannot
 * reuse the injector's `attach()` discovery. This adapter mounts the same
 * `OrcaAmbientFX` engine on one isolated composer stage, with the stage's own
 * canvas. The injected effect is never shared or touched.
 *
 * Preview triggers:
 *   always  -> live
 *   focus   -> live while the stage is hovered or focused
 *   content -> live (the stage shows what typing will produce; it has no editor)
 *   working -> live only after setWorking(true)
 */
;(function (root) {
  'use strict'

  var VERSION = 1

  function now() {
    return root.performance && typeof root.performance.now === 'function'
      ? root.performance.now()
      : Date.now()
  }

  function mount(options) {
    var opts = options || {}
    var stage = opts.stage
    var canvas = opts.canvas
    var card = opts.card
    var engine = root.OrcaAmbientFX
    if (!stage || !canvas || !card || !engine || typeof engine.mount !== 'function') {
      return null
    }

    var config = opts.config || {}
    var paused = Boolean(opts.paused)
    var reduced = Boolean(opts.reducedMotion)
    var hovering = false
    var focused = false
    var working = false
    var disposed = false
    var handle = null
    var motionQuery = null
    var frames = 0

    try {
      motionQuery = root.matchMedia
        ? root.matchMedia('(prefers-reduced-motion: reduce)')
        : null
      if (motionQuery) reduced = motionQuery.matches
    } catch (error) {
      motionQuery = null
    }

    function optionsFor(next) {
      var source = next || config
      var engineOptions = engine.optionsFromUi
        ? engine.optionsFromUi(source)
        : engine.normalizeOptions(source)
      engineOptions.enabled = true
      engineOptions.active = true
      engineOptions.trigger = 'always'
      engineOptions.fps = 30
      engineOptions.animated = engineOptions.animated !== false && !reduced
      return engineOptions
    }

    function triggerActive() {
      var trigger = config.ambientTrigger || 'always'
      if (trigger === 'working') return working
      if (trigger === 'focus') return hovering || focused
      return true
    }

    function syncActive() {
      if (!handle) return
      handle.setActive(!paused && triggerActive())
    }

    function syncDataset() {
      var diagnostics = handle && typeof handle.diagnostics === 'function' ? handle.diagnostics() : null
      stage.dataset.ambientPreview = disposed ? 'off' : 'on'
      if (disposed) {
        delete stage.dataset.ambientPreviewEffect
        delete stage.dataset.ambientPreviewState
        delete stage.dataset.ambientPreviewPaused
        return
      }
      stage.dataset.ambientPreviewEffect = config.ambientEffect || 'snow'
      stage.dataset.ambientPreviewState = paused
        ? 'paused'
        : triggerActive()
          ? 'live'
          : 'idle'
      stage.dataset.ambientPreviewPaused = String(paused)
      if (diagnostics) frames = diagnostics.frames || frames
    }

    try {
      handle = engine.mount(card, Object.assign(optionsFor(config), {
        preview: true,
        container: stage,
        canvas: canvas,
        fixed: false
      }))
    } catch (error) {
      handle = null
    }
    if (!handle) return null

    function onPointerEnter() {
      hovering = true
      syncActive()
      syncDataset()
    }

    function onPointerLeave() {
      hovering = false
      syncActive()
      syncDataset()
    }

    function onFocusIn() {
      focused = true
      syncActive()
      syncDataset()
    }

    function onFocusOut() {
      focused = false
      syncActive()
      syncDataset()
    }

    function onVisibility() {
      if (root.document && root.document.hidden) handle.pause()
      else if (!paused) handle.resume()
      syncDataset()
    }

    function onMotionChange(event) {
      reduced = Boolean(event && event.matches)
      if (handle) handle.update(optionsFor(config))
      syncDataset()
    }

    stage.addEventListener('pointerenter', onPointerEnter)
    stage.addEventListener('pointerleave', onPointerLeave)
    stage.addEventListener('focusin', onFocusIn)
    stage.addEventListener('focusout', onFocusOut)
    if (root.document) root.document.addEventListener('visibilitychange', onVisibility)
    if (motionQuery && motionQuery.addEventListener) {
      motionQuery.addEventListener('change', onMotionChange)
    }

    if (paused) handle.pause()
    else syncActive()
    syncDataset()

    return {
      version: VERSION,
      get disposed() {
        return disposed
      },
      update: function (next) {
        if (disposed) return
        config = next || config
        handle.update(optionsFor(config))
        syncActive()
        syncDataset()
      },
      pause: function () {
        if (disposed || paused) return
        paused = true
        handle.pause()
        syncDataset()
      },
      resume: function () {
        if (disposed || !paused) return
        paused = false
        handle.resume()
        syncActive()
        syncDataset()
      },
      setWorking: function (value) {
        working = Boolean(value)
        syncActive()
        syncDataset()
      },
      refresh: function () {
        if (!disposed) handle.refresh()
      },
      diagnostics: function () {
        var inner = handle.diagnostics ? handle.diagnostics() : {}
        return Object.assign({}, inner, {
          version: VERSION,
          paused: paused,
          reducedMotion: reduced,
          frames: frames || inner.frames || 0,
          state: paused ? 'paused' : triggerActive() ? 'live' : 'idle'
        })
      },
      dispose: function () {
        if (disposed) return
        disposed = true
        handle.dispose()
        stage.removeEventListener('pointerenter', onPointerEnter)
        stage.removeEventListener('pointerleave', onPointerLeave)
        stage.removeEventListener('focusin', onFocusIn)
        stage.removeEventListener('focusout', onFocusOut)
        if (root.document) root.document.removeEventListener('visibilitychange', onVisibility)
        if (motionQuery && motionQuery.removeEventListener) {
          motionQuery.removeEventListener('change', onMotionChange)
        }
        syncDataset()
        handle = null
      }
    }
  }

  root.OrcaAmbientFXPreview = {
    version: VERSION,
    mount: mount
  }
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this)
