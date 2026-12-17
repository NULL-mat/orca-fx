// Canvas renderer for the composer-beam preview.
//
// The preview and the real composer share one engine: `beam-fx.js` (loaded
// before this script) draws the same rounded path, colour ramp, envelopes,
// particles and pixel grid in both hosts. This file only reads the preview
// element's resolved CSS variables back into engine options and forwards
// pause / sweep-one-shot actions.
(() => {
  const STYLES = ['smooth', 'glow', 'particle', 'pixel', 'mixed']
  let preview = null
  let card = null
  let mount = null
  let observer = null

  const num = (style, name, fallback) => {
    const value = parseFloat(style.getPropertyValue(name))
    return Number.isFinite(value) ? value : fallback
  }

  const options = (element) => {
    const style = getComputedStyle(element)
    const length = (num(style, '--ptv-beam-length', 120) * Math.PI) / 180
    return {
      style: STYLES.includes(element.dataset.quality) ? element.dataset.quality : 'smooth',
      motion: element.dataset.motion || 'rotate',
      form: element.dataset.form || 'wide',
      colors: [
        style.getPropertyValue('--ptv-beam-a').trim() || '#22d3ee',
        style.getPropertyValue('--ptv-beam-b').trim() || '#a78bfa',
        style.getPropertyValue('--ptv-beam-c').trim() || '#34d399'
      ],
      speed: num(style, '--ptv-beam-speed', 1),
      width: num(style, '--ptv-beam-width', 2),
      length,
      intensity: num(style, '--ptv-beam-brightness', 1),
      glow: num(style, '--ptv-beam-glow', 45) / 100,
      trail: num(style, '--ptv-beam-trail', 60) / 100,
      opacity: num(style, '--ptv-beam-opacity', 0.8),
      density: Math.max(0, num(style, '--ptv-beam-particle-density', 40)) / 100,
      pixelSize: Math.max(1, Math.min(3, num(style, '--ptv-beam-pixel', 2))),
      pixelDensity: Math.max(0, num(style, '--ptv-beam-pixel-density', 50)) / 100,
      flicker: Math.max(0, num(style, '--ptv-beam-flicker-rate', 2)),
      dim: 1,
      active: true,
      animated: true,
      paused: element.classList.contains('is-paused'),
      radius: (() => {
        const value = num(style, '--ptv-beam-radius', 0)
        return value > 0 ? value : null
      })()
    }
  }

  const stop = () => {
    if (mount) {
      try {
        mount.destroy()
      } catch {
        /* The engine is already gone. */
      }
      mount = null
    }
    if (observer) {
      observer.disconnect()
      observer = null
    }
    if (preview) preview.dataset.canvas = 'off'
  }

  const update = (element) => {
    preview = element || null
    if (!preview) return stop()
    card = preview.querySelector('.beam-preview__card')
    const engine = window.OrcaBeamFX
    if (!card || !engine) return stop()
    const canvas = preview.querySelector('.beam-preview__canvas')
    if (!mount) {
      try {
        mount = engine.mount(card, {
          ...options(preview),
          canvas: canvas || undefined
        })
      } catch {
        mount = null
        preview.dataset.canvas = 'off'
        return
      }
      try {
        observer = new ResizeObserver(() => mount && mount.reposition())
        observer.observe(card)
      } catch {
        observer = null
      }
    }
    mount.update(options(preview))
    mount.setPaused(preview.classList.contains('is-paused'))
    preview.dataset.canvas = 'on'
  }

  const playOnce = () => {
    if (mount) mount.playOnce()
  }

  document.addEventListener('visibilitychange', () => {
    if (!preview || !mount) return
    if (document.hidden) mount.setPaused(true)
    else mount.setPaused(preview.classList.contains('is-paused'))
  })

  window.__beamPreviewCanvas = { update, stop, playOnce }
})()
