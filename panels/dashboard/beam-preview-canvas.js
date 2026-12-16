// Canvas renderer for the composer-beam preview. The geometry, particle and
// pixel math mirrors the injected BEAM_CANVAS_SOURCE so the preview and the
// real composer use the same visual model rather than two unrelated CSS skins.
(() => {
  const TAU = Math.PI * 2
  const PIXEL_COLORS = ['#22d3ee', '#38bdf8', '#f8fafc', '#a78bfa', '#f472b6']
  let preview = null
  let card = null
  let canvas = null
  let ctx = null
  let raf = 0
  let last = 0
  let offset = 0
  let spawn = 0
  let particles = []
  let phase = Math.random() * TAU
  let observer = null
  let reduced = false
  const prefersReduced = () => {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches
    } catch {
      return false
    }
  }

  const num = (style, name, fallback) => {
    const value = parseFloat(style.getPropertyValue(name))
    return Number.isFinite(value) ? value : fallback
  }

  const options = () => {
    if (!preview) return null
    const style = getComputedStyle(preview)
    const form = preview.dataset.form || 'wide'
    const width = num(style, '--ptv-beam-width', 2)
    return {
      quality: preview.dataset.quality || 'smooth',
      motion: preview.dataset.motion || 'rotate',
      form,
      direction: preview.dataset.direction === 'ccw' ? -1 : 1,
      colors: [
        style.getPropertyValue('--ptv-beam-a').trim() || '#7c9cff',
        style.getPropertyValue('--ptv-beam-b').trim() || '#c084fc',
        style.getPropertyValue('--ptv-beam-c').trim() || '#22d3ee'
      ],
      speed: num(style, '--ptv-beam-speed', 1),
      length: (num(style, '--ptv-beam-length', 120) * Math.PI) / 180,
      renderWidth: form === 'thin' ? Math.max(1, width * 0.5) : width,
      trail: num(style, '--ptv-beam-trail', 60) / 100,
      brightness: num(style, '--ptv-beam-brightness', 1),
      glow: num(style, '--ptv-beam-glow', 45),
      opacity: num(style, '--ptv-beam-opacity', 0.8),
      particleDensity: num(style, '--ptv-beam-particle-density', 40),
      pixelSize: Math.max(1, Math.round(num(style, '--ptv-beam-pixel', 2))),
      pixelDensity: num(style, '--ptv-beam-pixel-density', 50),
      flicker: num(style, '--ptv-beam-flicker-rate', 2)
    }
  }

  const roundRect = (context, x, y, width, height, radius) => {
    const r = Math.max(0, Math.min(radius, width / 2, height / 2))
    context.beginPath()
    context.moveTo(x + r, y)
    context.arcTo(x + width, y, x + width, y + height, r)
    context.arcTo(x + width, y + height, x, y + height, r)
    context.arcTo(x, y + height, x, y, r)
    context.arcTo(x, y, x + width, y, r)
    context.closePath()
  }

  const makeWalker = (width, height, radius) => {
    const r = Math.max(0, Math.min(radius, width / 2, height / 2))
    const straightH = Math.max(0, width - 2 * r)
    const straightV = Math.max(0, height - 2 * r)
    const arc = (Math.PI * r) / 2
    const total = 2 * straightH + 2 * straightV + 4 * arc
    if (total <= 0) return { total: 1, at: () => ({ x: width / 2, y: height / 2 }) }
    const at = (distance) => {
      let d = ((distance % total) + total) % total
      if (d < straightH) return { x: r + d, y: 0 }
      d -= straightH
      if (d < arc) {
        const a = -Math.PI / 2 + d / r
        return { x: width - r + Math.cos(a) * r, y: r + Math.sin(a) * r }
      }
      d -= arc
      if (d < straightV) return { x: width, y: r + d }
      d -= straightV
      if (d < arc) {
        const a = d / r
        return { x: width - r + Math.cos(a) * r, y: height - r + Math.sin(a) * r }
      }
      d -= arc
      if (d < straightH) return { x: width - r - d, y: height }
      d -= straightH
      if (d < arc) {
        const a = Math.PI / 2 + d / r
        return { x: r + Math.cos(a) * r, y: height - r + Math.sin(a) * r }
      }
      d -= arc
      if (d < straightV) return { x: 0, y: height - r - d }
      d -= straightV
      const a = Math.PI + d / r
      return { x: r + Math.cos(a) * r, y: r + Math.sin(a) * r }
    }
    return { total, at }
  }

  let cssWidth = 0
  let cssHeight = 0
  let radius = 0
  let pad = 8
  let dpr = 1

  const sync = () => {
    if (!preview || !card || !canvas) return
    const rect = card.getBoundingClientRect()
    cssWidth = Math.max(0, rect.width)
    cssHeight = Math.max(0, rect.height)
    radius = parseFloat(getComputedStyle(card).borderTopLeftRadius) || 0
    const opts = options()
    pad = 8 + (opts ? opts.glow * 0.16 : 0)
    dpr = Math.min(2, window.devicePixelRatio || 1)
    const pixelWidth = Math.max(1, Math.round((cssWidth + pad * 2) * dpr))
    const pixelHeight = Math.max(1, Math.round((cssHeight + pad * 2) * dpr))
    canvas.style.left = `${-pad}px`
    canvas.style.top = `${-pad}px`
    canvas.style.width = `${cssWidth + pad * 2}px`
    canvas.style.height = `${cssHeight + pad * 2}px`
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth
      canvas.height = pixelHeight
    }
  }

  const clear = () => {
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
  }

  const drawBeam = (context, opts, time, dt) => {
    const width = cssWidth
    const height = cssHeight
    let angle = offset * TAU
    if (opts.motion === 'static') angle = phase
    else if (opts.motion === 'alternate') {
      angle = Math.sin(time * 0.0008 * opts.speed * opts.direction + phase) * Math.PI
    }
    const alpha = opts.opacity * (opts.quality === 'particle' ? 0.5 : 1)
    context.save()
    context.globalAlpha = Math.max(0, Math.min(1, alpha))
    context.globalCompositeOperation = 'lighter'
    if (opts.glow > 0) {
      context.shadowBlur = 2 + opts.glow * 0.14
      context.shadowColor = opts.colors[0]
    }
    const gradient = context.createConicGradient(
      angle,
      pad + width / 2,
      pad + height / 2
    )
    const span = Math.max(0.05, Math.min(0.9, opts.length / TAU))
    const tail = Math.min(0.35, opts.trail * span * 0.6)
    gradient.addColorStop(0, 'rgba(0,0,0,0)')
    if (opts.form === 'multi') {
      const band = span / 3
      for (let index = 0; index < 3; index += 1) {
        const start = index / 3
        gradient.addColorStop(Math.min(0.999, start + 0.002), opts.colors[0])
        gradient.addColorStop(Math.min(0.999, start + band * 0.4), opts.colors[1])
        gradient.addColorStop(Math.min(0.999, start + band * 0.8), opts.colors[2])
        gradient.addColorStop(Math.min(0.999, start + band), 'rgba(0,0,0,0)')
      }
    } else {
      gradient.addColorStop(0.002, opts.colors[0])
      gradient.addColorStop(span * 0.35, opts.colors[1])
      gradient.addColorStop(span * 0.7, opts.colors[2])
      gradient.addColorStop(Math.min(0.999, span), 'rgba(0,0,0,0)')
      gradient.addColorStop(Math.min(0.999, span + tail), 'rgba(0,0,0,0)')
    }
    gradient.addColorStop(1, 'rgba(0,0,0,0)')
    context.strokeStyle = gradient
    context.lineWidth = Math.max(1, opts.renderWidth * 0.8)
    try {
      context.filter = `brightness(${opts.brightness.toFixed(2)})`
    } catch {
      /* keep default */
    }
    roundRect(context, pad, pad, width, height, radius)
    context.stroke()
    context.restore()
  }

  const drawParticles = (context, opts, time, dt) => {
    const max =
      opts.particleDensity <= 0 ? 0 : Math.round(8 + (opts.particleDensity / 100) * 64)
    if (max === 0) {
      particles = []
      return
    }
    const walker = makeWalker(cssWidth, cssHeight, radius)
    spawn += dt * 0.001 * (max * 0.35) * (0.4 + opts.speed)
    while (spawn >= 1) {
      spawn -= 1
      if (particles.length >= max) break
      particles.push({
        at: Math.random() * walker.total,
        life: 0,
        max: 500 + Math.random() * 1100,
        size: 1 + Math.random() * 1.6,
        color: PIXEL_COLORS[(Math.random() * PIXEL_COLORS.length) | 0]
      })
    }
    context.save()
    context.globalCompositeOperation = 'lighter'
    particles = particles.filter((particle) => {
      particle.life += dt
      const progress = particle.life / particle.max
      if (progress >= 1) return false
      const distance = particle.at + particle.life * 0.02 * opts.speed * opts.direction
      const point = walker.at(distance)
      const fade = Math.sin(Math.PI * progress)
      const twinkle =
        opts.flicker > 0
          ? 0.55 + 0.45 * Math.sin(time * 0.01 * opts.flicker + particle.at)
          : 1
      context.globalAlpha = Math.max(0, Math.min(1, fade * twinkle * opts.opacity))
      context.fillStyle = particle.color
      context.fillRect(
        Math.round(pad + point.x - particle.size / 2),
        Math.round(pad + point.y - particle.size / 2),
        Math.max(1, Math.round(particle.size)),
        Math.max(1, Math.round(particle.size))
      )
      return true
    })
    context.restore()
  }

  const drawPixels = (context, opts, time, dt) => {
    const density = opts.pixelDensity
    if (density <= 0) return
    const walker = makeWalker(cssWidth, cssHeight, radius)
    const spacing = Math.max(1, Math.round(3.5 - (density / 100) * 2.5))
    const base =
      opts.motion === 'static' ? phase * walker.total : offset * walker.total
    const count = Math.max(1, Math.ceil(walker.total / spacing))
    const colors = PIXEL_COLORS.concat(opts.colors)
    context.save()
    context.globalCompositeOperation = 'lighter'
    for (let index = 0; index < count; index += 1) {
      const point = walker.at(base + index * spacing)
      let brightness = 0.35 + 0.65 * Math.abs(Math.sin(index * 0.7))
      if (opts.motion === 'wave') {
        brightness *= 0.5 + 0.5 * Math.sin((index / count) * Math.PI * 4 - time * 0.003 * opts.speed)
      } else if (opts.motion === 'breathe') {
        brightness *= 0.55 + 0.45 * Math.sin(time * 0.0018 * opts.speed + phase)
      } else if (opts.motion === 'sparkle') {
        const hash = Math.sin(index * 12.9898 + Math.floor(time * 0.01 * opts.flicker) * 78.233) * 43758.5453
        brightness *= 0.35 + 0.65 * (hash - Math.floor(hash))
      }
      if (brightness * opts.opacity < 0.18) continue
      context.globalAlpha = Math.max(0, Math.min(1, brightness * opts.opacity))
      context.fillStyle = colors[index % colors.length]
      const rows = brightness > 0.88 ? 5 : brightness > 0.7 ? 4 : brightness > 0.5 ? 2 : 1
      const size = opts.pixelSize + (brightness > 0.85 ? 1 : 0)
      const span = (rows - 1) * size
      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < rows; col += 1) {
          context.fillRect(
            Math.round(pad + point.x - size / 2 + col * size - span / 2),
            Math.round(pad + point.y - size / 2 + row * size - span / 2),
            size,
            size
          )
        }
      }
    }
    context.restore()
  }

  const frame = (time) => {
    raf = 0
    if (!preview || !canvas || !ctx || document.hidden) return
    const opts = options()
    if (!opts || !['particle', 'pixel', 'mixed'].includes(opts.quality)) {
      preview.dataset.canvas = 'off'
      clear()
      return
    }
    if (preview.classList.contains('is-paused') || prefersReduced()) {
      return
    }
    if (cssWidth < 2 || cssHeight < 2) return
    const dt = Math.max(0, Math.min(64, time - last || 16))
    last = time
    offset += dt * 0.00009 * opts.speed * opts.direction
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr)
    if (opts.quality === 'particle' || opts.quality === 'mixed') {
      drawBeam(ctx, opts, time, dt)
      drawParticles(ctx, opts, time, dt)
    }
    if (opts.quality === 'pixel' || opts.quality === 'mixed') {
      drawPixels(ctx, opts, time, dt)
    }
    raf = requestAnimationFrame(frame)
  }

  const start = () => {
    if (raf) return
    last = performance.now()
    raf = requestAnimationFrame(frame)
  }

  const stop = () => {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    clear()
  }

  const update = (element) => {
    preview = element || null
    if (!preview) return stop()
    card = preview.querySelector('.beam-preview__card')
    canvas = preview.querySelector('.beam-preview__canvas')
    if (!card || !canvas) return stop()
    ctx = canvas.getContext('2d')
    if (!ctx) return stop()
    sync()
    const opts = options()
    const canvasQuality = opts && ['particle', 'pixel', 'mixed'].includes(opts.quality)
    preview.dataset.canvas = canvasQuality && !prefersReduced() ? 'on' : 'off'
    if (!canvasQuality || prefersReduced() || preview.classList.contains('is-paused')) {
      stop()
      return
    }
    if (!observer) {
      observer = new ResizeObserver(() => {
        sync()
        if (!raf) start()
      })
      observer.observe(card)
    }
    start()
  }

  document.addEventListener('visibilitychange', () => {
    if (!preview) return
    if (document.hidden) stop()
    else if (
      preview.dataset.canvas === 'on' &&
      !preview.classList.contains('is-paused') &&
      !prefersReduced()
    ) {
      sync()
      start()
    }
  })

  window.__beamPreviewCanvas = { update, stop }
})()
