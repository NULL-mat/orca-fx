/*
 * Orca Beam FX — the shared composer-border renderer.
 *
 * One dependency-free Canvas 2D engine drives all five render qualities
 * (smooth, glow, particle, pixel, mixed). It is a classic script on purpose:
 * the dashboard panel is loaded from a file:// URL (where ES modules are
 * blocked) and the CDP injector evaluates this same file as a string inside
 * Orca's renderer. It defines 'window.OrcaBeamFX'.
 *
 * Geometry: a rounded rectangle is walked by exact arc length — four straight
 * runs plus four quarter circles — so position, tangent and outward normal stay
 * continuous at the corners. Every layer (beam stroke, glow, particles, pixel
 * grid) samples that same path, so nothing stretches or bunches up in a corner.
 *
 * Compositing is always source-over. The glow is drawn on an offscreen canvas
 * and blurred in two passes; its opacity is controlled by globalAlpha instead
 * of additive blending, so no colour channel can overflow into a white block.
 *
 * Scheduling: every mounted target shares one requestAnimationFrame loop. The
 * loop stops when every target is invisible, idle, paused, static or hidden,
 * and a target only redraws when its geometry, options or animation changed.
 *
 * 'mount()' owns its canvas, observers and listeners; 'destroy()' releases all
 * of them. 'update()', 'setActive()', 'playOnce()', 'reposition()' and
 * 'stats()' are the host-facing API.
 */
;(function (root) {
  'use strict'

  var VERSION = 2
  var TAU = Math.PI * 2
  var ONE_SHOT_MS = 1400
  var STYLES = ['smooth', 'glow', 'particle', 'pixel', 'mixed']
  var MOTIONS = ['rotate', 'alternate', 'breathe', 'wave', 'sparkle', 'static']
  var FORMS = ['wide', 'thin', 'short', 'multi']
  var PALETTES = {
    rainbow: ['#ff3d8b', '#ffb800', '#5cff9d'],
    aurora: ['#22d3ee', '#a78bfa', '#34d399'],
    ocean: ['#38bdf8', '#2563eb', '#14b8a6'],
    sunset: ['#fb7185', '#f59e0b', '#f472b6'],
    forest: ['#4ade80', '#16a34a', '#a3e635'],
    cyber: ['#00f5ff', '#ff00e5', '#a3ff00'],
    silver: ['#f8fafc', '#cbd5e1', '#94a3b8'],
    mono: ['#f8fafc', '#d4d4d8', '#a1a1aa']
  }
  /* Base visible length of a highlight as a fraction of the loop. */
  var BASE_LENGTH = 0.333
  var BASE_PERIOD = {
    rotate: 3.6,
    alternate: 6,
    breathe: 2.6,
    wave: 3,
    sparkle: 1.8,
    static: 4
  }

  var clamp = function (x, a, b) {
    var min = a === undefined ? 0 : a
    var max = b === undefined ? 1 : b
    var n = Number(x)
    if (!isFinite(n)) n = min
    return n < min ? min : n > max ? max : n
  }
  var mod = function (x, n) {
    var size = n === undefined ? 1 : n
    return ((x % size) + size) % size
  }
  var smoothStep = function (a, b, x) {
    var t = clamp((x - a) / (b - a || 1e-6))
    return t * t * (3 - 2 * t)
  }
  var hash = function (n) {
    var v = Math.sin(Number(n) * 127.1 + 311.7) * 43758.5453
    return v - Math.floor(v)
  }

  function parseHex(value) {
    if (!/^#[0-9a-f]{6}$/i.test(value || '')) return [144, 216, 237]
    return [
      parseInt(value.slice(1, 3), 16),
      parseInt(value.slice(3, 5), 16),
      parseInt(value.slice(5, 7), 16)
    ]
  }

  /* 256-entry colour ramp, linear between adjacent stops. */
  function paletteLut(palette) {
    var list = Array.isArray(palette) && palette.length ? palette.slice() : PALETTES.aurora
    if (list.length === 1) list.push(list[0])
    var stops = list.map(parseHex)
    var out = new Array(256)
    for (var i = 0; i < 256; i += 1) {
      var q = (i / 256) * (stops.length - 1)
      var j = Math.floor(q)
      var f = q - j
      var first = stops[j]
      var second = stops[Math.min(stops.length - 1, j + 1)]
      out[i] = [
        Math.round(first[0] + (second[0] - first[0]) * f),
        Math.round(first[1] + (second[1] - first[1]) * f),
        Math.round(first[2] + (second[2] - first[2]) * f)
      ]
    }
    return out
  }

  function rgb(color, alpha) {
    return (
      'rgba(' +
      color[0] +
      ',' +
      color[1] +
      ',' +
      color[2] +
      ',' +
      clamp(alpha, 0, 0.96).toFixed(3) +
      ')'
    )
  }

  /*
   * Exact arc-length parameterisation of a rounded rectangle, clockwise from
   * (r, 0). 'at(s)' returns [x, y, normalX, normalY]; the normal points away
   * from the component. Tangent is (normalY, -normalX) for clockwise travel.
   */
  function roundedPath(w, h, radius) {
    var width = Math.max(0, Number(w) || 0)
    var height = Math.max(0, Number(h) || 0)
    var r = clamp(Number(radius) || 0, 0, Math.min(width, height) / 2)
    var a = Math.max(0, width - 2 * r)
    var b = Math.max(0, height - 2 * r)
    var q = (r * Math.PI) / 2
    var total = 2 * a + 2 * b + 4 * q
    var arc = function (cx, cy, start, s) {
      var t = start + s / (r || 1)
      return [cx + r * Math.cos(t), cy + r * Math.sin(t), Math.cos(t), Math.sin(t)]
    }
    var parts = [
      [a, function (s) { return [r + s, 0, 0, -1] }],
      [q, function (s) { return arc(width - r, r, -Math.PI / 2, s) }],
      [b, function (s) { return [width, r + s, 1, 0] }],
      [q, function (s) { return arc(width - r, height - r, 0, s) }],
      [a, function (s) { return [width - r - s, height, 0, 1] }],
      [q, function (s) { return arc(r, height - r, Math.PI / 2, s) }],
      [b, function (s) { return [0, height - r - s, -1, 0] }],
      [q, function (s) { return arc(r, r, Math.PI, s) }]
    ]
    return {
      width: width,
      height: height,
      radius: r,
      length: total,
      at: function (distance) {
        if (!(total > 0)) return [width / 2, height / 2, 0, -1]
        var s = mod(distance, total)
        for (var i = 0; i < parts.length; i += 1) {
          if (s < parts[i][0]) return parts[i][1](s)
          s -= parts[i][0]
        }
        return [r, 0, 0, -1]
      }
    }
  }

  /*
   * Motion is a head phase plus a global amplitude; style and colour never
   * change it. 'sparkle' quantises time by the flicker rate instead of
   * turning every frame into noise.
   */
  function motionState(t, motion, period, flicker) {
    var name = MOTIONS.indexOf(motion) >= 0 ? motion : 'rotate'
    var span = Math.max(0.2, Number(period) || BASE_PERIOD[name] || 4)
    var p = t / span
    var rate = Math.max(1, Number(flicker) || 0)
    if (name === 'alternate') return { phase: 0.5 - 0.5 * Math.cos(TAU * p), amp: 1 }
    if (name === 'breathe') return { phase: 0.17, amp: 0.34 + 0.66 * (0.5 + 0.5 * Math.sin(TAU * p)) }
    if (name === 'wave') return { phase: mod(p), amp: 1 }
    if (name === 'sparkle') return { phase: 0.17, amp: 0.55 + 0.45 * hash(Math.floor(t * rate)) }
    if (name === 'static') return { phase: 0.17, amp: 1 }
    return { phase: mod(p), amp: 1 }
  }

  /* Resolve form into the stroke width, visible length, band count and rows. */
  function shapeFor(form, widthPx, lengthFraction) {
    var kind = FORMS.indexOf(form) >= 0 ? form : 'wide'
    var width = clamp(Number(widthPx) || 2, 0.75, 6)
    var length = clamp(Number(lengthFraction) || BASE_LENGTH, 0.02, 0.5)
    var shape = {
      form: kind,
      width: width,
      length: length,
      count: 1,
      rows: 3,
      trail: 0.6
    }
    if (kind === 'thin') {
      shape.width = Math.max(1, width * 0.5)
      shape.length = length * 0.92
      shape.rows = 2
    } else if (kind === 'short') {
      shape.length = Math.max(0.045, length * 0.45)
      shape.rows = 3
    } else if (kind === 'multi') {
      shape.length = Math.max(0.05, Math.min(0.22, length * 0.55))
      shape.count = 3
      shape.rows = 3
    } else {
      shape.rows = 4
    }
    return shape
  }

  /*
   * Brightness envelope: one asymmetric Gaussian per band. The head is sharp;
   * the tail length follows the trail control. 'wave' adds a slow brightness
   * wave running along the contour without moving the head.
   */
  function envelopeAt(u, phase, shape, motion, trail) {
    var count = Math.max(1, shape.count || 1)
    var tail = clamp(trail === undefined ? shape.trail : trail, 0, 1)
    var tailSigma = shape.length * (0.34 + 0.5 * tail)
    var headSigma = shape.length * 0.22
    var peak = 0
    for (var i = 0; i < count; i += 1) {
      var d = mod(u - phase - i / count + 0.5) - 0.5
      var sigma = d < 0 ? tailSigma : headSigma
      var value = Math.exp(-Math.pow(d / (sigma || 1e-4), 2))
      if (motion === 'wave') value *= 0.78 + 0.22 * Math.cos(TAU * (u * 3 - phase))
      if (value > peak) peak = value
    }
    return peak
  }

  function periodFor(options) {
    var motion = options.motion
    var base = BASE_PERIOD[motion] || BASE_PERIOD.rotate
    return base / clamp(Number(options.speed) || 1, 0.25, 2)
  }

  /*
   * Pixel plan. Samples the path on a fixed grid, lays rows along the normal,
   * de-duplicates cells by grid key, and caps every cell's alpha below 1.
   * The grid spacing keeps at least a sub-pixel gap between squares.
   */
  function planPixels(path, shape, state, options, colorAt, dpr, global) {
    var density = clamp(options.density)
    if (density <= 0 || !(path.length > 0)) return []
    var size = clamp(Number(options.pixelSize) || 2, 1, 3)
    var gap = Math.max(0.6, size * 0.36)
    var step = size + gap
    var count = Math.max(1, Math.ceil(path.length / step))
    var rowsBase = clamp(shape.rows || 3, 1, 5)
    var used = {}
    var cells = []
    var time = Number(options.time) || 0
    var flicker = clamp(Number(options.flicker) || 0, 0, 10)
    for (var i = 0; i < count; i += 1) {
      var u = (i + 0.5) / count
      var energy = envelopeAt(u, state.phase, shape, state.motion, shape.trail) * state.amp
      var rows = 1 + Math.round((rowsBase - 1) * clamp(energy * 1.5))
      var at = path.at(u * path.length)
      for (var j = 0; j < rows; j += 1) {
        var offset = (j - (rows - 1) / 2) * step
        var gx = Math.round((at[0] + at[2] * offset) / step)
        var gy = Math.round((at[1] + at[3] * offset) / step)
        var key = gx + ':' + gy
        if (used[key]) continue
        var seed = hash(i * 17 + j * 53 + 3)
        var chance = clamp(density * (0.22 + 1.05 * energy), 0, 1)
        if (j > 0) chance *= 0.86
        if (seed > chance) continue
        var twinkle =
          0.72 + 0.28 * (0.5 + 0.5 * Math.sin(time * (2.2 + flicker * 1.6) + seed * TAU))
        var rowWeight = j === 0 || j === rows - 1 ? 0.82 : 1
        var alpha = clamp((0.1 + 0.86 * energy) * twinkle * rowWeight * global, 0, 0.9)
        if (alpha < 0.035) continue
        used[key] = true
        cells.push({
          x: Math.round((gx * step - size / 2) * dpr) / dpr,
          y: Math.round((gy * step - size / 2) * dpr) / dpr,
          size: size,
          color: colorAt(u),
          alpha: alpha,
          key: key
        })
      }
    }
    return cells
  }

  /*
   * Particle plan. Every particle has a stable seed, its own tangential speed,
   * lifetime, radius and outward offset; colour comes from its position on the
   * path, never from a fixed palette. Brightness is driven by the same
   * envelope, so particles gather near the head and fade along the tail.
   */
  function planParticles(path, shape, state, options, colorAt, global) {
    var density = clamp(options.density)
    if (density <= 0 || !(path.length > 0)) return []
    var count = Math.min(240, Math.floor(path.length * 0.56 * density))
    var time = Number(options.time) || 0
    var flicker = clamp(Number(options.flicker) || 0, 0, 10)
    var out = []
    for (var i = 0; i < count; i += 1) {
      var seed = i + 31
      var lifeSpeed = 0.22 + 0.34 * hash(seed + 11)
      var life = mod(time * lifeSpeed + hash(seed + 3))
      var lifeFade = Math.sin(Math.PI * life)
      if (lifeFade <= 0.01) continue
      var u = mod(hash(seed) * 0.997 + time * (0.012 + 0.02 * hash(seed + 23)))
      var energy = envelopeAt(u, state.phase, shape, state.motion, shape.trail) * state.amp
      var spread = (hash(seed + 7) - 0.32) * (1.4 + 5.5 * lifeFade)
      var at = path.at(u * path.length)
      var radius = 0.5 + hash(seed + 13) * 1.25
      var twinkle = 0.55 + 0.45 * Math.sin(time * (1.1 + flicker * 0.8) + hash(seed + 5) * TAU)
      var alpha = lifeFade * (0.2 + 0.8 * energy) * twinkle * global
      if (alpha < 0.03) continue
      out.push({
        x: at[0] + at[2] * spread,
        y: at[1] + at[3] * spread,
        radius: radius,
        alpha: clamp(alpha, 0, 0.92),
        color: colorAt(u),
        seed: seed
      })
    }
    return out
  }

  /* Shared RAF for every mounted target. */
  var instances = []
  var raf = 0
  var listening = false
  var motionQuery = null

  function reducedMotion() {
    try {
      return !!(motionQuery && motionQuery.matches)
    } catch (error) {
      return false
    }
  }

  function markDirty() {
    for (var i = 0; i < instances.length; i += 1) instances[i].invalidate()
    startLoop()
  }

  function onReduceChange() {
    markDirty()
  }

  function onVisibilityChange() {
    if (document.hidden) {
      if (raf) root.cancelAnimationFrame(raf)
      raf = 0
      return
    }
    markDirty()
  }

  function attachGlobalListeners() {
    if (listening) return
    listening = true
    try {
      motionQuery = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)')
      if (motionQuery && motionQuery.addEventListener) {
        motionQuery.addEventListener('change', onReduceChange)
      }
    } catch (error) {
      motionQuery = null
    }
    root.addEventListener('scroll', markDirty, true)
    root.addEventListener('resize', markDirty)
    document.addEventListener('visibilitychange', onVisibilityChange)
  }

  function detachGlobalListeners() {
    if (!listening) return
    listening = false
    try {
      if (motionQuery && motionQuery.removeEventListener) {
        motionQuery.removeEventListener('change', onReduceChange)
      }
    } catch (error) {}
    motionQuery = null
    root.removeEventListener('scroll', markDirty, true)
    root.removeEventListener('resize', markDirty)
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }

  function tick(ms) {
    raf = 0
    if (document.hidden) return
    var busy = false
    for (var i = 0; i < instances.length; i += 1) {
      if (instances[i].frame(ms)) busy = true
    }
    if (busy && instances.length) raf = root.requestAnimationFrame(tick)
  }

  function startLoop() {
    if (raf || document.hidden || !instances.length) return
    raf = root.requestAnimationFrame(tick)
  }

  function normalizeOptions(initial) {
    var options = initial && typeof initial === 'object' ? initial : {}
    var style = STYLES.indexOf(options.style) >= 0 ? options.style : 'smooth'
    var motion = MOTIONS.indexOf(options.motion) >= 0 ? options.motion : 'rotate'
    var colors =
      Array.isArray(options.colors) && options.colors.length
        ? options.colors.slice(0, 4)
        : PALETTES.aurora.slice()
    return {
      style: style,
      motion: motion,
      form: FORMS.indexOf(options.form) >= 0 ? options.form : 'wide',
      colors: colors,
      speed: clamp(Number(options.speed) || 1, 0.25, 2),
      width: clamp(Number(options.width) || 2, 1, 4),
      length: clamp(
        options.length === undefined ? BASE_LENGTH : Number(options.length),
        0.02,
        0.5
      ),
      intensity: clamp(
        options.intensity === undefined ? 1 : Number(options.intensity),
        0,
        1.35
      ),
      glow: clamp(options.glow === undefined ? 0.45 : Number(options.glow), 0, 1),
      trail: clamp(options.trail === undefined ? 0.6 : Number(options.trail), 0, 1),
      opacity: clamp(options.opacity === undefined ? 0.8 : Number(options.opacity), 0, 1),
      density: clamp(options.density === undefined ? 0.4 : Number(options.density), 0, 1),
      pixelSize: clamp(
        options.pixelSize === undefined ? 2 : Number(options.pixelSize),
        1,
        3
      ),
      pixelDensity: clamp(
        options.pixelDensity === undefined ? 0.5 : Number(options.pixelDensity),
        0,
        1
      ),
      flicker: clamp(options.flicker === undefined ? 2 : Number(options.flicker), 0, 10),
      dim: clamp(options.dim === undefined ? 1 : Number(options.dim), 0, 1),
      fadeMs: clamp(options.fadeMs === undefined ? 420 : Number(options.fadeMs), 0, 2000),
      radius: Number.isFinite(Number(options.radius)) ? Number(options.radius) : null,
      pad: clamp(options.pad === undefined ? 24 : Number(options.pad), 8, 40),
      active: options.active !== false,
      animated: options.animated !== false,
      paused: options.paused === true,
      className: typeof options.className === 'string' ? options.className : 'pt-beam-canvas',
      zIndex: Number.isFinite(Number(options.zIndex)) ? Number(options.zIndex) : 2147483000
    }
  }

  function mount(target, initial) {
    if (!target || typeof target.getBoundingClientRect !== 'function') {
      throw new TypeError('OrcaBeamFX.mount expects a DOM element')
    }
    attachGlobalListeners()
    var opts = normalizeOptions(initial)
    var lut = paletteLut(opts.colors)

    var adopted = initial && initial.canvas instanceof HTMLCanvasElement ? initial.canvas : null
    var originalParent = adopted ? adopted.parentNode : null
    var originalNext = adopted ? adopted.nextSibling : null
    var canvas = adopted || document.createElement('canvas')
    if (!adopted) {
      canvas.className = opts.className
      ;(document.body || document.documentElement).appendChild(canvas)
    } else if (originalParent !== document.body) {
      // A fixed canvas inside a transformed/contained ancestor would use that
      // ancestor as its viewport, so adopt it onto body for exact placement.
      ;(document.body || document.documentElement).appendChild(canvas)
    }
    canvas.setAttribute('aria-hidden', 'true')
    canvas.style.position = 'fixed'
    canvas.style.pointerEvents = 'none'
    canvas.style.display = 'block'
    canvas.style.zIndex = String(opts.zIndex)
    canvas.style.borderRadius = '0'
    canvas.style.maxWidth = 'none'
    canvas.style.maxHeight = 'none'

    var ctx = null
    try {
      ctx = canvas.getContext('2d', { alpha: true })
    } catch (error) {
      ctx = null
    }
    if (!ctx) {
      if (!adopted && canvas.parentNode) canvas.parentNode.removeChild(canvas)
      throw new Error('Canvas 2D is unavailable')
    }
    var glowCanvas = document.createElement('canvas')
    var gc = glowCanvas.getContext('2d')

    var path = null
    var segments = []
    var pathWidth = -1
    var pathHeight = -1
    var pathRadius = -1
    var drawVersion = -1
    var version = 0
    var dpr = 1
    var drawn = false
    var dead = false
    var dirty = true
    var visible = true
    var alpha = opts.active ? 1 : 0
    var dim = opts.dim
    var time = 0
    var last = null
    var oneShot = null
    var lastParticles = 0
    var lastPixels = 0
    var lastLeft = null
    var lastTop = null
    var lastBoxWidth = null
    var lastBoxHeight = null

    var colorAt = function (u) {
      return lut[Math.floor(mod(u, 1) * 256) % 256]
    }

    function setCanvasBox(left, top, width, height) {
      if (left !== lastLeft) {
        canvas.style.left = left + 'px'
        lastLeft = left
      }
      if (top !== lastTop) {
        canvas.style.top = top + 'px'
        lastTop = top
      }
      if (width !== lastBoxWidth) {
        canvas.style.width = width + 'px'
        lastBoxWidth = width
      }
      if (height !== lastBoxHeight) {
        canvas.style.height = height + 'px'
        lastBoxHeight = height
      }
    }

    function resolveRadius(width, height) {
      if (opts.radius !== null) return opts.radius
      var raw = ''
      try {
        raw = getComputedStyle(target).borderTopLeftRadius || ''
      } catch (error) {
        raw = ''
      }
      if (raw.indexOf('%') >= 0) {
        return (Math.min(width, height) * (parseFloat(raw) || 0)) / 100
      }
      return parseFloat(raw) || 0
    }

    function measure() {
      var rect
      try {
        rect = target.getBoundingClientRect()
      } catch (error) {
        path = null
        return false
      }
      var width = rect.width
      var height = rect.height
      if (!(width > 1 && height > 1) || !target.isConnected) {
        path = null
        return false
      }
      dpr = Math.min(2, root.devicePixelRatio || 1)
      var pad = opts.pad
      setCanvasBox(rect.left - pad, rect.top - pad, width + pad * 2, height + pad * 2)
      var pixelWidth = Math.max(1, Math.round((width + pad * 2) * dpr))
      var pixelHeight = Math.max(1, Math.round((height + pad * 2) * dpr))
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth
        canvas.height = pixelHeight
        glowCanvas.width = pixelWidth
        glowCanvas.height = pixelHeight
        drawn = false
      }
      ctx.setTransform(dpr, 0, 0, dpr, pad * dpr, pad * dpr)
      if (gc) gc.setTransform(dpr, 0, 0, dpr, pad * dpr, pad * dpr)
      if (width !== pathWidth || height !== pathHeight || drawVersion !== version) {
        var radius = resolveRadius(width, height)
        pathWidth = width
        pathHeight = height
        pathRadius = radius
        drawVersion = version
        path = roundedPath(width, height, radius)
        // Segments must overlap under round caps or a 1-2px stroke reads as a
        // dotted line. 1.6px keeps thin and wide beams continuous.
        var count = Math.max(48, Math.ceil(path.length / 1.6))
        segments = new Array(count)
        for (var i = 0; i < count; i += 1) {
          segments[i] = {
            u: (i + 0.5) / count,
            p: path.at((path.length * i) / count),
            q: path.at((path.length * (i + 1)) / count)
          }
        }
        dirty = true
      }
      return true
    }

    function clear() {
      if (!drawn) return
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.restore()
      drawn = false
    }

    /*
     * Stroke the path in colour/alpha buckets instead of one stroke per 1.6px
     * segment. Quantising to 48 colours and 32 alpha steps is invisible at
     * these sizes, and it cuts the per-frame stroke count from hundreds to a
     * few dozen — the difference between a 60fps beam and a stuttering one.
     */
    var COLOR_BUCKETS = 48
    var ALPHA_BUCKETS = 32

    function strokeLayer(target, shape, state, width, base, peak, scale) {
      target.lineCap = 'round'
      target.lineJoin = 'round'
      target.lineWidth = width
      var buckets = {}
      for (var i = 0; i < segments.length; i += 1) {
        var segment = segments[i]
        var energy =
          envelopeAt(segment.u, state.phase, shape, state.motion, opts.trail) * state.amp
        var value = clamp((base + peak * energy) * scale, 0, 0.94)
        if (value < 0.008) continue
        var colorIndex = Math.floor(mod(segment.u, 1) * COLOR_BUCKETS)
        var alphaIndex = Math.min(
          ALPHA_BUCKETS,
          Math.max(1, Math.round(value * ALPHA_BUCKETS))
        )
        var key = colorIndex * (ALPHA_BUCKETS + 1) + alphaIndex
        var list = buckets[key]
        if (!list) {
          list = buckets[key] = {
            color: lut[Math.floor(((colorIndex + 0.5) / COLOR_BUCKETS) * 256) % 256],
            alpha: alphaIndex / ALPHA_BUCKETS,
            segments: []
          }
        }
        list.segments.push({ index: i, p: segment.p, q: segment.q })
      }
      for (var bucketKey in buckets) {
        if (!Object.prototype.hasOwnProperty.call(buckets, bucketKey)) continue
        var bucket = buckets[bucketKey]
        target.strokeStyle = rgb(bucket.color, bucket.alpha)
        target.beginPath()
        var points = bucket.segments
        var previousIndex = -2
        for (var j = 0; j < points.length; j += 1) {
          var point = points[j]
          // Consecutive segments join into one subpath, so round caps only
          // appear at the ends of a run instead of bulging every 1.6px.
          if (point.index !== previousIndex + 1) target.moveTo(point.p[0], point.p[1])
          target.lineTo(point.q[0], point.q[1])
          previousIndex = point.index
        }
        target.stroke()
      }
    }

    function drawGlow(shape, state, global) {
      if (!gc) return
      var strength = clamp(opts.glow * global, 0, 1)
      if (strength < 0.015) return
      gc.clearRect(-opts.pad, -opts.pad, pathWidth + opts.pad * 2, pathHeight + opts.pad * 2)
      strokeLayer(gc, shape, state, shape.width + 6, 0.02, 0.95, 1)
      ctx.save()
      ctx.globalCompositeOperation = 'source-over'
      try {
        ctx.filter = 'blur(7px)'
        ctx.globalAlpha = strength * 0.85
        ctx.drawImage(glowCanvas, -opts.pad, -opts.pad, pathWidth + opts.pad * 2, pathHeight + opts.pad * 2)
        ctx.filter = 'blur(2.5px)'
        ctx.globalAlpha = strength * 0.7
        ctx.drawImage(glowCanvas, -opts.pad, -opts.pad, pathWidth + opts.pad * 2, pathHeight + opts.pad * 2)
      } catch (error) {
        /* No filter support: the wide low-alpha strokes still read as a halo. */
      }
      ctx.restore()
    }

    function drawParticles(shape, state, global, densityScale) {
      ctx.save()
      ctx.globalCompositeOperation = 'source-over'
      var list = planParticles(
        path,
        shape,
        state,
        {
          density: opts.density * densityScale,
          time: time,
          flicker: opts.flicker
        },
        colorAt,
        global
      )
      lastParticles = list.length
      for (var i = 0; i < list.length; i += 1) {
        var particle = list[i]
        ctx.fillStyle = rgb(particle.color, particle.alpha * 0.2)
        ctx.beginPath()
        ctx.arc(particle.x, particle.y, particle.radius + 1.6, 0, TAU)
        ctx.fill()
        ctx.fillStyle = rgb(particle.color, particle.alpha)
        ctx.beginPath()
        ctx.arc(particle.x, particle.y, particle.radius, 0, TAU)
        ctx.fill()
      }
      ctx.restore()
    }

    function drawPixels(shape, state, global, densityScale) {
      ctx.save()
      ctx.globalCompositeOperation = 'source-over'
      var cells = planPixels(
        path,
        shape,
        state,
        {
          density: opts.pixelDensity * densityScale,
          pixelSize: opts.pixelSize,
          time: time,
          flicker: opts.flicker
        },
        colorAt,
        dpr,
        global
      )
      lastPixels = cells.length
      for (var i = 0; i < cells.length; i += 1) {
        var cell = cells[i]
        ctx.fillStyle = rgb(cell.color, cell.alpha)
        var size = Math.max(1 / dpr, Math.round(cell.size * dpr) / dpr)
        ctx.fillRect(cell.x, cell.y, size, size)
      }
      ctx.restore()
    }

    function draw(ms) {
      if (!measure()) {
        clear()
        return
      }
      clear()
      var global =
        clamp(opts.intensity, 0, 1.35) * clamp(opts.opacity) * clamp(dim) * alpha
      if (global <= 0.002) return
      var state
      if (oneShot !== null) {
        var progress = clamp((ms - oneShot) / ONE_SHOT_MS)
        state = { phase: progress, amp: 1, motion: 'rotate' }
      } else if (reducedMotion()) {
        state = { phase: 0.17, amp: 1, motion: 'static' }
      } else {
        state = motionState(time, opts.motion, periodFor(opts), opts.flicker)
        state.motion = opts.motion
      }
      var shape = shapeFor(opts.form, opts.width, opts.length)
      var style = opts.style
      ctx.globalCompositeOperation = 'source-over'
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'

      if (style === 'smooth') {
        strokeLayer(ctx, shape, state, shape.width, 0.13, 0.8, global)
        strokeLayer(ctx, shape, state, Math.max(0.8, shape.width * 0.42), 0, 0.58, global)
        drawn = true
        return
      }
      if (style === 'glow') {
        drawGlow(shape, state, global)
        strokeLayer(ctx, shape, state, shape.width, 0.12, 0.8, global)
        strokeLayer(ctx, shape, state, Math.max(0.8, shape.width * 0.42), 0, 0.6, global)
        drawn = true
        return
      }
      if (style === 'particle') {
        strokeLayer(ctx, shape, state, Math.max(1, shape.width * 0.6), 0.07, 0.34, global)
        drawParticles(shape, state, global, 1)
        drawn = true
        return
      }
      if (style === 'pixel') {
        drawPixels(shape, state, global, 1)
        drawn = true
        return
      }
      /* mixed: each layer keeps its own budget instead of four full passes. */
      drawGlow(shape, state, global * 0.45)
      strokeLayer(ctx, shape, state, shape.width * 0.85, 0.07, 0.52, global * 0.82)
      drawParticles(shape, state, global * 0.8, 0.45)
      drawPixels(shape, state, global * 0.7, 0.6)
      drawn = true
    }

    function frame(ms) {
      if (dead) return false
      if (!visible || document.hidden) {
        clear()
        last = null
        return false
      }
      if (oneShot !== null && ms - oneShot >= ONE_SHOT_MS + 200) {
        oneShot = null
        dirty = true
      }
      var dt = last === null ? 0 : Math.min(64, ms - last)
      last = ms
      var reduced = reducedMotion()
      var running =
        opts.animated && !opts.paused && !reduced && opts.motion !== 'static'
      var goal = opts.active || oneShot !== null ? 1 : 0
      var previous = alpha
      var previousDim = dim
      if (reduced || opts.fadeMs <= 0) {
        alpha = goal
        dim = opts.dim
      } else {
        var step = dt / opts.fadeMs
        if (goal > alpha) alpha = Math.min(goal, alpha + step)
        else if (goal < alpha) alpha = Math.max(goal, alpha - step)
        // The idle dim eases with the same end duration, so fade/dissipate/
        // sweep read as a transition instead of a brightness jump.
        if (opts.dim > dim) dim = Math.min(opts.dim, dim + step)
        else if (opts.dim < dim) dim = Math.max(opts.dim, dim - step)
      }
      if (running && alpha > 0.001) time += dt / 1000
      var alphaChanged =
        Math.abs(alpha - previous) > 0.0005 || Math.abs(dim - previousDim) > 0.0005
      var needsDraw =
        dirty || alphaChanged || (running && alpha > 0.001) || oneShot !== null
      if (needsDraw) {
        draw(ms)
        dirty = false
      }
      if (!path) return false
      if (alpha <= 0.001 && !oneShot) {
        clear()
        return false
      }
      return running || oneShot !== null || alpha !== goal || dim !== opts.dim
    }

    var item = {
      frame: frame,
      invalidate: function () {
        dirty = true
        startLoop()
      }
    }
    instances.push(item)
    version += 1

    var ro = null
    var io = null
    try {
      if (typeof ResizeObserver === 'function') {
        ro = new ResizeObserver(function () {
          dirty = true
          startLoop()
        })
        ro.observe(target)
      }
    } catch (error) {
      ro = null
    }
    try {
      if (typeof IntersectionObserver === 'function') {
        io = new IntersectionObserver(function (entries) {
          visible = !!(entries[0] && entries[0].isIntersecting)
          dirty = true
          startLoop()
        })
        io.observe(target)
      }
    } catch (error) {
      io = null
    }

    if (!measure()) dirty = true
    draw(root.performance ? root.performance.now() : Date.now())
    startLoop()

    return {
      version: VERSION,
      update: function (next) {
        if (dead) return
        var wasColors = opts.colors.join(',')
        opts = normalizeOptions(Object.assign({}, opts, next || {}))
        if (opts.colors.join(',') !== wasColors) lut = paletteLut(opts.colors)
        version += 1
        dirty = true
        startLoop()
      },
      setActive: function (active) {
        if (dead) return
        opts.active = active !== false
        dirty = true
        startLoop()
      },
      setPaused: function (paused) {
        if (dead) return
        opts.paused = paused === true
        dirty = true
        last = null
        startLoop()
      },
      playOnce: function () {
        if (dead) return
        oneShot = (root.performance ? root.performance.now() : Date.now())
        dirty = true
        last = null
        startLoop()
      },
      reposition: function () {
        if (dead) return
        dirty = true
        startLoop()
      },
      stats: function () {
        return {
          style: opts.style,
          motion: opts.motion,
          form: opts.form,
          visible: visible,
          active: opts.active,
          alpha: alpha,
          dim: dim,
          time: time,
          particles: lastParticles,
          pixels: lastPixels,
          pathLength: path ? path.length : 0
        }
      },
      destroy: function () {
        if (dead) return
        dead = true
        var index = instances.indexOf(item)
        if (index >= 0) instances.splice(index, 1)
        clear()
        try {
          if (ro) ro.disconnect()
        } catch (error) {}
        try {
          if (io) io.disconnect()
        } catch (error) {}
        if (!adopted && canvas.parentNode) canvas.parentNode.removeChild(canvas)
        if (
          adopted &&
          originalParent &&
          originalParent.isConnected &&
          canvas.parentNode !== originalParent
        ) {
          originalParent.insertBefore(
            canvas,
            originalNext && originalNext.parentNode === originalParent ? originalNext : null
          )
        }
        if (!instances.length && raf) {
          root.cancelAnimationFrame(raf)
          raf = 0
        }
        if (!instances.length) detachGlobalListeners()
      },
      canvas: canvas,
      target: target
    }
  }

  root.OrcaBeamFX = {
    version: VERSION,
    STYLES: STYLES,
    MOTIONS: MOTIONS,
    SHAPES: FORMS,
    PALETTES: PALETTES,
    mount: mount,
    _internals: {
      roundedPath: roundedPath,
      paletteLut: paletteLut,
      envelopeAt: envelopeAt,
      motionState: motionState,
      shapeFor: shapeFor,
      planPixels: planPixels,
      planParticles: planParticles,
      periodFor: periodFor,
      hash: hash,
      clamp: clamp,
      smoothStep: smoothStep,
      /* Deterministic frame driver for tests and screenshot harnesses: the
         module's own RAF is throttled while the page is occluded, but the
         renderer stays identical when advanced by explicit timestamps. */
      tick: function (ms) {
        for (var i = 0; i < instances.length; i += 1) instances[i].frame(ms)
      },
      instanceCount: function () {
        return instances.length
      }
    }
  }
})(typeof window !== 'undefined' ? window : globalThis)
