/*
 * Frost & Snow runtime.
 *
 * A classic script on purpose: the Token Lens panel is loaded from a file://
 * URL (where ES modules are blocked) and the CDP injector evaluates this file
 * as a string inside Orca's renderer. It defines `window.OrcaFrostSnow`.
 *
 * The effect is procedural. Winter glass frost is generated from a seeded
 * model every time the composer size or a control changes:
 *   - a thin translucent band hugs the configured edges and rounded corners;
 *     its inner boundary is irregular, so the deposit reads as natural relief
 *     rather than a regular outline;
 *   - relief blobs, fine grains and (for the crystal form) short needles add
 *     the non-repeating texture, and every primitive fades toward the centre;
 *   - a small field of micro-snow particles drifts in the air above the
 *     composer. Falling/rising particles that reach the top edge deposit a
 *     faint fleck of frost.
 *
 * The overlay is one fixed canvas appended to `document.body`, so it can
 * extend above the composer without being clipped or changing layout. It is
 * `pointer-events: none` and never touches editor focus, clicks or input.
 *
 * `attach()` owns one canvas, its observers and one timer. `dispose()` removes
 * every listener, observer and node it created.
 */
;(function (root) {
  'use strict'

  var VERSION = 1
  var DEFAULTS = {
    enabled: true,
    motion: 'fall',
    form: 'thin',
    placement: 'top',
    theme: 'ice',
    color: '#bfe4f2',
    count: 24,
    size: 42,
    speed: 34,
    particleOpacity: 68,
    thickness: 40,
    relief: 55,
    depositSpeed: 45,
    trigger: 'content',
    radius: 12,
    seed: 0
  }
  var MOTIONS = ['fall', 'rise', 'float', 'twinkle']
  var FORMS = ['thin', 'snow', 'crystal']
  var PLACEMENTS = ['top', 'bottom', 'all', 'corners']
  var THEMES = ['ice', 'silver', 'lilac', 'custom']
  var TRIGGERS = ['content', 'focus', 'always', 'working']
  var THEME_COLORS = {
    ice: '#bfe4f2',
    silver: '#dfe7ee',
    lilac: '#d8cdf0'
  }
  /** Air above the composer that the particle field occupies, in CSS pixels. */
  var HEADROOM = 120
  /** Canvas margin beside and below the card, so particles never touch an edge. */
  var SIDE_MARGIN = 48
  var BOTTOM_MARGIN = 48
  var FPS_BY_MOTION = { fall: 30, rise: 30, float: 24, twinkle: 18 }
  var STRIPS = 4
  var MAX_FROST = 4200
  var SEGMENT_STEP = 10

  function clampNum(value, fallback, min, max) {
    var number = Number(value)
    if (!isFinite(number)) return fallback
    return Math.min(max, Math.max(min, number))
  }

  function clampInt(value, fallback, min, max) {
    var number = Number(value)
    if (!isFinite(number)) return fallback
    return Math.min(max, Math.max(min, Math.round(number)))
  }

  function clampRange(value, min, max) {
    return clampNum(value, min, min, max)
  }

  function clamp01(value) {
    return Math.min(1, Math.max(0, value))
  }

  function round1(value) {
    return Math.round(value * 10) / 10
  }

  function normalizeHex(value) {
    if (typeof value !== 'string') return DEFAULTS.color
    var text = value.trim().toLowerCase()
    if (/^#[0-9a-f]{6}$/.test(text)) return text
    if (/^#[0-9a-f]{3}$/.test(text)) {
      return (
        '#' +
        text.charAt(1) +
        text.charAt(1) +
        text.charAt(2) +
        text.charAt(2) +
        text.charAt(3) +
        text.charAt(3)
      )
    }
    return DEFAULTS.color
  }

  function oneOf(value, allowed, fallback) {
    return typeof value === 'string' && allowed.indexOf(value) >= 0 ? value : fallback
  }

  function normalizeConfig(raw) {
    var input = raw && typeof raw === 'object' ? raw : {}
    return {
      enabled: input.enabled !== false,
      motion: oneOf(input.motion, MOTIONS, DEFAULTS.motion),
      form: oneOf(input.form, FORMS, DEFAULTS.form),
      placement: oneOf(input.placement, PLACEMENTS, DEFAULTS.placement),
      theme: oneOf(input.theme, THEMES, DEFAULTS.theme),
      color: normalizeHex(input.color),
      count: clampInt(input.count, DEFAULTS.count, 0, 60),
      size: clampNum(input.size, DEFAULTS.size, 0, 100),
      speed: clampNum(input.speed, DEFAULTS.speed, 0, 100),
      particleOpacity: clampNum(
        input.particleOpacity,
        DEFAULTS.particleOpacity,
        0,
        100
      ),
      thickness: clampNum(input.thickness, DEFAULTS.thickness, 0, 100),
      relief: clampNum(input.relief, DEFAULTS.relief, 0, 100),
      depositSpeed: clampNum(input.depositSpeed, DEFAULTS.depositSpeed, 0, 100),
      trigger: oneOf(input.trigger, TRIGGERS, DEFAULTS.trigger),
      radius: clampNum(input.radius, DEFAULTS.radius, 0, 80),
      seed: isFinite(Number(input.seed)) ? Math.floor(Number(input.seed)) : 0
    }
  }

  /* -- deterministic randomness ------------------------------------------ */

  function hashString(value) {
    var text = String(value)
    var hash = 2166136261
    for (var index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index)
      hash = Math.imul(hash, 16777619)
    }
    return hash >>> 0
  }

  function mulberry32(seed) {
    var state = seed >>> 0
    return function random() {
      state = (state + 0x6d2b79f5) | 0
      var t = Math.imul(state ^ (state >>> 15), 1 | state)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  /* -- colour ------------------------------------------------------------- */

  function parseHex(hex) {
    var text = normalizeHex(hex).slice(1)
    return [
      parseInt(text.slice(0, 2), 16),
      parseInt(text.slice(2, 4), 16),
      parseInt(text.slice(4, 6), 16)
    ]
  }

  function hexFromRgb(rgb) {
    var out = '#'
    for (var index = 0; index < 3; index += 1) {
      var part = Math.max(0, Math.min(255, Math.round(rgb[index])))
      out += (part < 16 ? '0' : '') + part.toString(16)
    }
    return out
  }

  function mixHex(left, right, amount) {
    var a = parseHex(left)
    var b = parseHex(right)
    var t = clamp01(amount)
    return hexFromRgb([
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t
    ])
  }

  function rgbToHsl(rgb) {
    var r = rgb[0] / 255
    var g = rgb[1] / 255
    var b = rgb[2] / 255
    var max = Math.max(r, g, b)
    var min = Math.min(r, g, b)
    var l = (max + min) / 2
    if (max === min) return { h: 0, s: 0, l: l }
    var delta = max - min
    var s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min)
    var h
    if (max === r) h = (g - b) / delta + (g < b ? 6 : 0)
    else if (max === g) h = (b - r) / delta + 2
    else h = (r - g) / delta + 4
    return { h: h / 6, s: s, l: l }
  }

  function hueChannel(p, q, t) {
    var value = t
    if (value < 0) value += 1
    if (value > 1) value -= 1
    if (value < 1 / 6) return p + (q - p) * 6 * value
    if (value < 1 / 2) return q
    if (value < 2 / 3) return p + (q - p) * (2 / 3 - value) * 6
    return p
  }

  function hslToHex(hsl) {
    if (hsl.s === 0) {
      var grey = Math.round(hsl.l * 255)
      return hexFromRgb([grey, grey, grey])
    }
    var q = hsl.l < 0.5 ? hsl.l * (1 + hsl.s) : hsl.l + hsl.s - hsl.l * hsl.s
    var p = 2 * hsl.l - q
    return hexFromRgb([
      hueChannel(p, q, hsl.h + 1 / 3) * 255,
      hueChannel(p, q, hsl.h) * 255,
      hueChannel(p, q, hsl.h - 1 / 3) * 255
    ])
  }

  /**
   * Clamp saturation and luminance so any picked colour becomes a pale ice
   * tint instead of a saturated blue gradient. Dark themes raise luminance so
   * the thin deposit stays visible on deep glass.
   */
  function icyColor(hex, scheme) {
    var hsl = rgbToHsl(parseHex(hex))
    var dark = scheme === 'dark'
    var s = Math.min(hsl.s, dark ? 0.36 : 0.3)
    var l = Math.max(dark ? 0.58 : 0.72, Math.min(dark ? 0.82 : 0.94, hsl.l))
    return hslToHex({ h: hsl.h, s: s, l: l })
  }

  function paletteFor(theme, customColor, scheme) {
    var base =
      theme === 'custom'
        ? normalizeHex(customColor)
        : THEME_COLORS[theme] || THEME_COLORS.ice
    var ice = icyColor(base, scheme)
    var dark = scheme === 'dark'
    return {
      frost: mixHex(ice, '#ffffff', dark ? 0.5 : 0.36),
      frostAlt: mixHex(ice, dark ? '#93bcd2' : '#9fb8c8', dark ? 0.34 : 0.44),
      particle: mixHex(ice, '#ffffff', dark ? 0.74 : 0.58),
      core: '#ffffff',
      surface: dark ? '#0d151c' : '#f8fbfd'
    }
  }

  /* -- edge geometry ------------------------------------------------------ */

  function arcPoints(cx, cy, radius, a0, a1, out) {
    var span = Math.abs(a1 - a0) * radius
    var count = Math.max(2, Math.ceil(span / SEGMENT_STEP) + 1)
    for (var index = 0; index < count; index += 1) {
      var t = count === 1 ? 0 : index / (count - 1)
      var angle = a0 + (a1 - a0) * t
      var cos = Math.cos(angle)
      var sin = Math.sin(angle)
      out.push({
        x: cx + cos * radius,
        y: cy + sin * radius,
        nx: -cos,
        ny: -sin
      })
    }
  }

  function edgePoints(x1, y1, x2, y2, nx, ny, out) {
    var length = Math.hypot(x2 - x1, y2 - y1)
    var count = Math.max(2, Math.ceil(length / SEGMENT_STEP) + 1)
    for (var index = 0; index < count; index += 1) {
      var t = index / (count - 1)
      out.push({
        x: x1 + (x2 - x1) * t,
        y: y1 + (y2 - y1) * t,
        nx: nx,
        ny: ny
      })
    }
  }

  /** Band ids for one placement. `all` splits edges and corners to avoid double paint. */
  function activeBands(placement) {
    if (placement === 'bottom') return ['bottom']
    if (placement === 'all') {
      return [
        'top-edge',
        'right-edge',
        'bottom-edge',
        'left-edge',
        'corner-tl',
        'corner-tr',
        'corner-br',
        'corner-bl'
      ]
    }
    if (placement === 'corners') return ['corner-tl', 'corner-tr', 'corner-br', 'corner-bl']
    return ['top']
  }

  /** Outer-boundary samples with an inward unit normal, in card-local space. */
  function rawBand(id, width, height, radius) {
    var out = []
    var r = radius >= 1 ? radius : 0
    var hasRadius = r > 0
    function arc(cx, cy, a0, a1) {
      if (hasRadius) arcPoints(cx, cy, r, a0, a1, out)
    }
    function edge(x1, y1, x2, y2, nx, ny) {
      edgePoints(x1, y1, x2, y2, nx, ny, out)
    }
    var PI = Math.PI
    switch (id) {
      case 'top':
        arc(r, r, PI, PI * 1.5)
        edge(r, 0, width - r, 0, 0, 1)
        arc(width - r, r, PI * 1.5, PI * 2)
        break
      case 'bottom':
        arc(r, height - r, PI, PI * 0.5)
        edge(r, height, width - r, height, 0, -1)
        arc(width - r, height - r, PI * 0.5, 0)
        break
      case 'left':
        arc(r, r, PI * 1.5, PI)
        edge(0, r, 0, height - r, 1, 0)
        arc(r, height - r, PI, PI * 0.5)
        break
      case 'right':
        arc(width - r, r, PI * 1.5, PI * 2)
        edge(width, r, width, height - r, -1, 0)
        arc(width - r, height - r, 0, PI * 0.5)
        break
      case 'top-edge':
        edge(r, 0, width - r, 0, 0, 1)
        break
      case 'bottom-edge':
        edge(width - r, height, r, height, 0, -1)
        break
      case 'left-edge':
        edge(0, height - r, 0, r, 1, 0)
        break
      case 'right-edge':
        edge(width, r, width, height - r, -1, 0)
        break
      case 'corner-tl':
        arc(r, r, PI, PI * 1.5)
        break
      case 'corner-tr':
        arc(width - r, r, PI * 1.5, PI * 2)
        break
      case 'corner-br':
        arc(width - r, height - r, 0, PI * 0.5)
        break
      case 'corner-bl':
        arc(r, height - r, PI * 0.5, PI)
        break
      default:
        break
    }
    return out
  }

  /**
   * Assign each sample a slowly varying inward depth, which is what makes the
   * deposit edge irregular instead of a clean offset outline.
   */
  function buildBand(id, raw, baseDepth, rand) {
    var phase = rand() * Math.PI * 2
    var points = []
    var last = null
    for (var index = 0; index < raw.length; index += 1) {
      var point = raw[index]
      if (
        last &&
        Math.abs(point.x - last.x) < 0.05 &&
        Math.abs(point.y - last.y) < 0.05
      ) {
        continue
      }
      var noise =
        0.64 +
        0.24 * Math.sin(index * 0.6 + phase) +
        0.14 * Math.sin(index * 1.7 + phase * 2.1)
      var depth = Math.max(1.4, baseDepth * clampRange(noise, 0.35, 1.15))
      last = {
        x: round1(point.x),
        y: round1(point.y),
        nx: point.nx,
        ny: point.ny,
        depth: round1(depth)
      }
      points.push(last)
    }
    return { id: id, points: points, depth: round1(baseDepth) }
  }

  function buildBandTextures(model, band, cfg, rand) {
    var points = band.points
    if (!points.length) return
    var width = model.width
    var height = model.height
    var reliefScale = 0.18 + (cfg.relief / 100) * 1.1
    var reliefCount = Math.round(points.length * reliefScale)
    var index
    var p
    var d
    var along
    var x
    var y

    // Relief blobs: soft bumps that sit on the deposit and break its outline.
    for (index = 0; index < reliefCount && model.relief.length < MAX_FROST; index += 1) {
      p = points[Math.floor(rand() * points.length)]
      d = Math.pow(rand(), 1.6)
      along = (rand() - 0.5) * 4
      x = p.x + p.nx * p.depth * d - p.ny * along
      y = p.y + p.ny * p.depth * d + p.nx * along
      model.relief.push({
        x: round1(clampRange(x, 0, width)),
        y: round1(clampRange(y, 0, height)),
        rx: round1(0.5 + rand() * (0.8 + cfg.thickness * 0.02)),
        ry: round1(0.4 + rand() * (0.6 + cfg.thickness * 0.014)),
        a: 0.04 + rand() * 0.13,
        d: round1(d),
        tone: rand() < 0.55 ? 0 : 1,
        round: rand() < 0.7
      })
    }

    // Short crystalline needles for the thin and crystal forms.
    if (cfg.form === 'crystal' || cfg.form === 'thin') {
      var needleCount = Math.round(
        points.length * (cfg.form === 'crystal' ? 0.6 : 0.26)
      )
      for (index = 0; index < needleCount && model.needles.length < MAX_FROST; index += 1) {
        p = points[Math.floor(rand() * points.length)]
        d = Math.pow(rand(), 1.4) * 0.9
        var length = p.depth * (0.35 + rand() * 0.9) * (cfg.form === 'crystal' ? 1 : 0.7)
        var x1 = p.x + (rand() - 0.5) * 2
        var y1 = p.y + (rand() - 0.5) * 2
        model.needles.push({
          x1: round1(clampRange(x1, 0, width)),
          y1: round1(clampRange(y1, 0, height)),
          x2: round1(clampRange(x1 + p.nx * length, 0, width)),
          y2: round1(clampRange(y1 + p.ny * length, 0, height)),
          w: round1(0.4 + rand() * 0.7),
          a: 0.05 + rand() * 0.12,
          d: round1(d),
          tone: rand() < 0.5 ? 0 : 1
        })
      }
    }

    // Fine grains: the irregular speckle that reads as frost dust.
    var grainCount = Math.round(points.length * (1.1 + (cfg.relief / 100) * 2.2))
    for (index = 0; index < grainCount && model.grains.length < MAX_FROST; index += 1) {
      p = points[Math.floor(rand() * points.length)]
      d = Math.pow(rand(), 1.35)
      along = (rand() - 0.5) * 3
      x = p.x + p.nx * p.depth * d - p.ny * along
      y = p.y + p.ny * p.depth * d + p.nx * along
      model.grains.push({
        x: round1(clampRange(x, 0, width)),
        y: round1(clampRange(y, 0, height)),
        s: round1(0.35 + rand() * (0.7 + cfg.relief * 0.02)),
        a: 0.05 + rand() * 0.4,
        d: round1(d),
        round: rand() < 0.45,
        tone: rand() < 0.5 ? 0 : 1
      })
    }
  }

  function buildParticles(cfg, width, rand) {
    var list = []
    var count = clampInt(cfg.count, DEFAULTS.count, 0, 60)
    for (var index = 0; index < count; index += 1) {
      var u = count === 1 ? 0.5 : index / (count - 1)
      var jitter = (rand() - 0.5) * Math.min(24, width * 0.04)
      var x = clampRange(8 + u * (width - 16) + jitter, 0, width)
      list.push({
        x: round1(x),
        baseY: round1(-8 - rand() * (HEADROOM - 24)),
        r: round1((0.6 + rand() * 0.8) * (0.5 + (cfg.size / 100) * 2.2)),
        alpha: (0.2 + rand() * 0.6) * (cfg.particleOpacity / 100),
        speed: (10 + rand() * 26) * (0.35 + (cfg.speed / 100) * 1.65),
        drift: (rand() - 0.5) * (6 + cfg.speed * 0.12),
        phase: rand(),
        twinkle: 0.6 + rand() * 1.8,
        brightness: 0.7 + rand() * 0.3
      })
    }
    return list
  }

  /**
   * Build the deterministic geometry for one composer size. The same config
   * and size always produce the same model; a new `seedSalt` re-seeds the
   * deposit animation without touching the controls.
   */
  function buildModel(config, width, height, seedSalt) {
    var cfg = normalizeConfig(config)
    var w = Math.max(1, Math.round(Number(width) || 1))
    var h = Math.max(1, Math.round(Number(height) || 1))
    var salt = isFinite(Number(seedSalt)) ? Math.floor(Number(seedSalt)) : 0
    var seed = hashString(
      [
        cfg.placement,
        cfg.form,
        cfg.motion,
        cfg.count,
        cfg.size,
        cfg.speed,
        cfg.particleOpacity,
        cfg.thickness,
        cfg.relief,
        Math.round(cfg.radius),
        w,
        h,
        salt
      ].join('|')
    )
    var rand = mulberry32(seed)
    var baseDepth = clampRange(6 + (cfg.thickness / 100) * 34, 4, Math.min(48, h * 0.3))
    var model = {
      width: w,
      height: h,
      radius: cfg.radius,
      headroom: HEADROOM,
      seed: seed,
      config: cfg,
      baseDepth: round1(baseDepth),
      bands: [],
      relief: [],
      needles: [],
      grains: [],
      particles: []
    }
    var ids = activeBands(cfg.placement)
    for (var index = 0; index < ids.length; index += 1) {
      var raw = rawBand(ids[index], w, h, cfg.radius)
      if (!raw.length) continue
      var band = buildBand(ids[index], raw, baseDepth, rand)
      model.bands.push(band)
      buildBandTextures(model, band, cfg, rand)
    }
    model.particles = buildParticles(cfg, w, rand)
    return model
  }

  /** Small, testable summary of what the model contains. */
  function modelStats(model) {
    var points = 0
    for (var index = 0; index < model.bands.length; index += 1) {
      points += model.bands[index].points.length
    }
    return {
      bands: model.bands.length,
      points: points,
      relief: model.relief.length,
      needles: model.needles.length,
      grains: model.grains.length,
      particles: model.particles.length,
      edges: model.bands.map(function (band) {
        return band.id
      })
    }
  }

  /* -- particle simulation (pure, so it is testable) ---------------------- */

  function wrap01(value) {
    var wrapped = value % 1
    return wrapped < 0 ? wrapped + 1 : wrapped
  }

  function particleFrame(particle, timeSec, cfg, headroom) {
    var travel = headroom + 10
    var t = wrap01((timeSec * particle.speed) / travel + particle.phase)
    var x
    var y
    var alpha
    var deposit = false
    if (cfg.motion === 'rise') {
      y = -t * travel
      alpha = particle.alpha * Math.min(1, t * 10, (1 - t) * 4)
      x =
        particle.x +
        Math.cos(timeSec * 0.5 + particle.phase * Math.PI * 2) * particle.drift
    } else if (cfg.motion === 'float') {
      y =
        particle.baseY +
        Math.sin(timeSec * 0.55 + particle.phase * Math.PI * 2) * 12
      alpha =
        particle.alpha *
        (0.65 + 0.35 * Math.sin(timeSec * 0.9 + particle.phase * 4))
      x =
        particle.x +
        Math.sin(timeSec * 0.32 + particle.phase * Math.PI * 2) * particle.drift
    } else if (cfg.motion === 'twinkle') {
      y = particle.baseY
      alpha =
        particle.alpha *
        (0.25 +
          0.75 * (0.5 + 0.5 * Math.sin(timeSec * particle.twinkle + particle.phase * Math.PI * 2)))
      x = particle.x
    } else {
      y = -travel + t * travel
      alpha = particle.alpha * Math.min(1, t * 10, (1 - t) * 4)
      x =
        particle.x +
        Math.sin(timeSec * 0.6 + particle.phase * Math.PI * 2) * particle.drift
      if (y > -2) {
        deposit = true
        y = 0
      }
    }
    return {
      x: x,
      y: y,
      r: particle.r,
      alpha: Math.max(0, Math.min(1, alpha)),
      brightness: particle.brightness,
      deposit: deposit
    }
  }

  /* -- trigger gating ----------------------------------------------------- */

  function readEditor(doc) {
    if (!doc || typeof doc.querySelector !== 'function') return null
    return (
      doc.querySelector('[data-native-chat-prompt-editor="true"]') ||
      doc.querySelector('[data-native-chat-prompt-editor]')
    )
  }

  function editorText(editor) {
    return String((editor && editor.textContent) || '')
      .replace(/[​‌‍﻿]/g, '')
      .trim()
  }

  /**
   * Content = editor has text, focus = editor focused, working = an agent is
   * working, always = whenever the effect is enabled. Mirrors the composer
   * beam and liquid metal gating so the three effects agree.
   */
  function computeActive(config, doc) {
    if (!config || config.enabled === false) return false
    if (config.trigger === 'always') return true
    var rootEl = doc && doc.documentElement
    var data = (rootEl && rootEl.dataset) || {}
    if (config.trigger === 'working') {
      if (data.powertoolsAgentWorking === 'on') return true
      return Boolean(
        doc &&
          typeof doc.querySelector === 'function' &&
          (doc.querySelector('[data-native-chat-working="true"]') ||
            doc.querySelector('[data-agent-activity-status="working"]'))
      )
    }
    var editor = readEditor(doc)
    if (config.trigger === 'focus') {
      var active = doc && doc.activeElement
      return Boolean(
        editor && active && (active === editor || (editor.contains && editor.contains(active)))
      )
    }
    return editorText(editor).length > 0 || data.powertoolsComposerTyping === 'on'
  }

  /* -- drawing ------------------------------------------------------------ */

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

  function bandPath(ctx, band, t0, t1) {
    var points = band.points
    var index
    var point
    var x
    var y
    ctx.beginPath()
    for (index = 0; index < points.length; index += 1) {
      point = points[index]
      x = point.x + point.nx * point.depth * t0
      y = point.y + point.ny * point.depth * t0
      if (index === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    for (index = points.length - 1; index >= 0; index -= 1) {
      point = points[index]
      x = point.x + point.nx * point.depth * t1
      y = point.y + point.ny * point.depth * t1
      ctx.lineTo(x, y)
    }
    ctx.closePath()
  }

  /** Paint the deposit in card-local coordinates. `reveal` grows from 0 to 1. */
  function paintFrost(ctx, model, scheme, reveal) {
    var cfg = model.config
    var palette = paletteFor(cfg.theme, cfg.color, scheme)
    var baseAlpha = cfg.form === 'snow' ? 0.22 : cfg.form === 'crystal' ? 0.2 : 0.15
    var index
    var k
    var t0
    var t1
    var local
    var alpha

    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    for (index = 0; index < model.bands.length; index += 1) {
      var band = model.bands[index]
      for (k = 0; k < STRIPS; k += 1) {
        t0 = k / STRIPS
        t1 = (k + 1) / STRIPS
        local = clamp01((reveal - t0) / (t1 - t0))
        if (local <= 0) continue
        alpha = baseAlpha * Math.pow(1 - (t0 + t1) / 2, 1.25) * local
        ctx.globalAlpha = alpha
        ctx.fillStyle = k % 2 === 0 ? palette.frost : palette.frostAlt
        bandPath(ctx, band, t0, t1)
        ctx.fill()
      }
    }

    for (index = 0; index < model.relief.length; index += 1) {
      var relief = model.relief[index]
      if (relief.d > reveal) continue
      ctx.globalAlpha =
        relief.a * clamp01((reveal - relief.d) * 6) * ((cfg.relief / 100) * 0.8 + 0.4)
      ctx.fillStyle = relief.tone ? palette.frostAlt : palette.frost
      if (typeof ctx.ellipse === 'function') {
        ctx.beginPath()
        ctx.ellipse(relief.x, relief.y, relief.rx, relief.ry, 0, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.beginPath()
        ctx.arc(relief.x, relief.y, Math.max(relief.rx, relief.ry), 0, Math.PI * 2)
        ctx.fill()
      }
    }

    for (index = 0; index < model.needles.length; index += 1) {
      var needle = model.needles[index]
      if (needle.d > reveal) continue
      ctx.globalAlpha = needle.a * clamp01((reveal - needle.d) * 5)
      ctx.strokeStyle = needle.tone ? palette.frostAlt : palette.frost
      ctx.lineWidth = needle.w
      ctx.beginPath()
      ctx.moveTo(needle.x1, needle.y1)
      ctx.lineTo(needle.x2, needle.y2)
      ctx.stroke()
    }

    ctx.fillStyle = palette.frost
    for (index = 0; index < model.grains.length; index += 1) {
      var grain = model.grains[index]
      if (grain.d > reveal) continue
      ctx.globalAlpha = grain.a * clamp01((reveal - grain.d) * 7)
      if (grain.tone) ctx.fillStyle = palette.frostAlt
      else ctx.fillStyle = palette.frost
      if (grain.round) {
        ctx.beginPath()
        ctx.arc(grain.x, grain.y, grain.s / 2, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.fillRect(grain.x, grain.y, grain.s, grain.s)
      }
    }

    ctx.globalAlpha = 1
  }

  /** Paint the micro-snow field in card-local coordinates (y < 0 is above). */
  function paintParticles(ctx, model, scheme, timeSec) {
    if (!model.particles.length) return
    var cfg = model.config
    var palette = paletteFor(cfg.theme, cfg.color, scheme)
    for (var index = 0; index < model.particles.length; index += 1) {
      var particle = model.particles[index]
      var frame = particleFrame(particle, timeSec, cfg, model.headroom)
      if (frame.alpha <= 0.004) continue
      if (frame.deposit) {
        // A particle that reaches the composer edge leaves a faint fleck.
        ctx.globalAlpha = Math.min(0.22, particle.alpha * 0.5)
        ctx.fillStyle = palette.frost
        ctx.beginPath()
        ctx.arc(frame.x, 0.5, Math.max(0.6, particle.r * 0.55), 0, Math.PI * 2)
        ctx.fill()
        continue
      }
      ctx.globalAlpha = frame.alpha * 0.28
      ctx.fillStyle = palette.frost
      ctx.beginPath()
      ctx.arc(frame.x, frame.y, frame.r * 2.1, 0, Math.PI * 2)
      ctx.fill()

      ctx.globalAlpha = frame.alpha * frame.brightness
      ctx.fillStyle = palette.particle
      ctx.beginPath()
      ctx.arc(frame.x, frame.y, frame.r, 0, Math.PI * 2)
      ctx.fill()

      ctx.globalAlpha = frame.alpha * frame.brightness * 0.85
      ctx.fillStyle = palette.core
      ctx.beginPath()
      ctx.arc(
        frame.x - frame.r * 0.25,
        frame.y - frame.r * 0.25,
        Math.max(0.35, frame.r * 0.4),
        0,
        Math.PI * 2
      )
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  /* -- browser runtime ---------------------------------------------------- */

  function parseCssColor(value) {
    if (!value || value === 'transparent') return null
    var match = String(value).match(/rgba?\(([^)]+)\)/)
    if (!match) return null
    var parts = match[1].replace(/\//g, ' ').split(/[\s,]+/)
    var r = Number(parts[0])
    var g = Number(parts[1])
    var b = Number(parts[2])
    var a = parts.length > 3 ? Number(parts[3]) : 1
    if (!isFinite(r) || !isFinite(g) || !isFinite(b)) return null
    return { r: r, g: g, b: b, a: isFinite(a) ? a : 1 }
  }

  /** Read the actual chat theme from the composer surface, not the panel. */
  function readTheme(card) {
    if (typeof root.getComputedStyle !== 'function') return 'light'
    var node = card
    var depth = 0
    while (node && depth < 5) {
      var style = root.getComputedStyle(node)
      var parsed = style ? parseCssColor(style.backgroundColor) : null
      if (parsed && parsed.a >= 0.45) {
        var luma = (parsed.r * 299 + parsed.g * 587 + parsed.b * 114) / 1000
        return luma < 138 ? 'dark' : 'light'
      }
      node = node.parentElement
      depth += 1
    }
    if (root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark'
    }
    return 'light'
  }

  function radiusOf(card) {
    if (typeof root.getComputedStyle !== 'function') return 12
    var style = root.getComputedStyle(card)
    var value = style ? parseFloat(style.borderTopLeftRadius || style.borderRadius || '') : NaN
    return isFinite(value) && value > 0 ? Math.min(80, value) : 12
  }

  function depositMs(config) {
    return 2600 - (config.depositSpeed / 100) * 2000
  }

  function attach(options) {
    if (typeof document === 'undefined') return null
    var existing = root.__powertoolsFrostSnow
    if (
      existing &&
      existing.version === VERSION &&
      typeof existing.update === 'function' &&
      !existing.disposed
    ) {
      existing.update(options)
      return existing
    }
    if (existing && existing.dispose) {
      try {
        existing.dispose()
      } catch (error) {
        /* already gone */
      }
    }

    var state = {
      config: normalizeConfig(options),
      card: null,
      canvas: null,
      context: null,
      frostLayer: null,
      model: null,
      theme: 'light',
      cardW: 0,
      cardH: 0,
      radius: 12,
      dpr: 1,
      canvasW: 0,
      canvasH: 0,
      cssLeft: null,
      cssTop: null,
      reduce: false,
      visible: typeof document.visibilityState !== 'string' || document.visibilityState !== 'hidden',
      inView: true,
      active: false,
      raf: 0,
      lastFrame: 0,
      revealStart: 0,
      seedSalt: 0,
      particlesDrawn: 0,
      frames: 0,
      resizeObserver: null,
      intersectionObserver: null,
      themeObserver: null,
      discoveryTimer: 0,
      discoveryInterval: 0,
      disposed: false
    }

    var motionQuery = root.matchMedia
      ? root.matchMedia('(prefers-reduced-motion: reduce)')
      : null
    if (motionQuery) state.reduce = motionQuery.matches

    function now() {
      return root.performance && typeof root.performance.now === 'function'
        ? root.performance.now()
        : Date.now()
    }

    function mainContext() {
      if (!state.context) return null
      state.context.setTransform(state.dpr, 0, 0, state.dpr, 0, 0)
      return state.context
    }

    function makeLayer(paint) {
      var layer = document.createElement('canvas')
      layer.width = Math.max(1, Math.round(state.cardW * state.dpr))
      layer.height = Math.max(1, Math.round(state.cardH * state.dpr))
      var ctx = layer.getContext('2d')
      if (!ctx) return null
      ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0)
      paint(ctx)
      return layer
    }

    function ensureFrostLayer() {
      if (state.frostLayer) return state.frostLayer
      if (!state.model) return null
      state.frostLayer = makeLayer(function (ctx) {
        paintFrost(ctx, state.model, state.theme, 1)
      })
      return state.frostLayer
    }

    function rebuild() {
      if (state.disposed || !state.card || state.cardW < 8 || state.cardH < 8) return
      state.theme = readTheme(state.card)
      state.model = buildModel(
        {
          ...state.config,
          radius: state.radius
        },
        state.cardW,
        state.cardH,
        state.seedSalt
      )
      state.frostLayer = null
      state.revealStart = now()
    }

    function clearCanvas() {
      var ctx = mainContext()
      if (!ctx) return
      ctx.clearRect(0, 0, state.canvasW, state.canvasH)
      state.particlesDrawn = 0
    }

    function drawFrame(nowMs) {
      var ctx = mainContext()
      if (!ctx || !state.model) return
      ctx.clearRect(0, 0, state.canvasW, state.canvasH)
      var reveal = state.reduce
        ? 1
        : clamp01((nowMs - state.revealStart) / depositMs(state.config))

      // Frost is clipped to the rounded composer so it follows the corners.
      ctx.save()
      roundRectPath(ctx, SIDE_MARGIN, HEADROOM, state.cardW, state.cardH, state.radius)
      ctx.clip()
      ctx.translate(SIDE_MARGIN, HEADROOM)
      if (reveal >= 1) {
        var layer = ensureFrostLayer()
        if (layer) ctx.drawImage(layer, 0, 0, state.cardW, state.cardH)
      } else {
        paintFrost(ctx, state.model, state.theme, reveal)
      }
      ctx.restore()

      // Particles live above the card, so they are not clipped to it.
      state.particlesDrawn = 0
      if (!state.reduce) {
        ctx.save()
        ctx.translate(SIDE_MARGIN, HEADROOM)
        paintParticles(ctx, state.model, state.theme, nowMs / 1000)
        ctx.restore()
        state.particlesDrawn = state.model.particles.length
      }
      state.frames += 1
    }

    function fpsFor(motion) {
      return FPS_BY_MOTION[motion] || 24
    }

    function animate(nowMs) {
      state.raf = 0
      if (state.disposed || !state.active || !state.visible || !state.inView) return
      if (state.reduce) {
        drawFrame(nowMs)
        return
      }
      var fps = fpsFor(state.config.motion)
      if (state.lastFrame && nowMs - state.lastFrame < 1000 / fps - 1) {
        state.raf = root.requestAnimationFrame(animate)
        return
      }
      state.lastFrame = nowMs
      syncRect()
      drawFrame(nowMs)
      state.raf = root.requestAnimationFrame(animate)
    }

    function startLoop() {
      stopLoop()
      if (state.disposed || !state.active || !state.visible || !state.inView) return
      if (!state.revealStart) state.revealStart = now()
      if (state.reduce) {
        drawFrame(now())
        return
      }
      state.lastFrame = 0
      state.raf = root.requestAnimationFrame(animate)
    }

    function stopLoop() {
      if (state.raf) root.cancelAnimationFrame(state.raf)
      state.raf = 0
    }

    function syncActive() {
      var next = computeActive(state.config, document)
      if (next === state.active) return
      state.active = next
      if (next) {
        state.revealStart = now()
        startLoop()
      } else {
        stopLoop()
        clearCanvas()
      }
    }

    function syncRect() {
      if (!state.card || !state.canvas) return
      var rect = state.card.getBoundingClientRect()
      var cardW = Math.max(1, Math.round(rect.width))
      var cardH = Math.max(1, Math.round(rect.height))
      var left = Math.round(rect.left) - SIDE_MARGIN
      var top = Math.round(rect.top) - HEADROOM
      var canvasW = cardW + SIDE_MARGIN * 2
      var canvasH = cardH + HEADROOM + BOTTOM_MARGIN
      var dpr = Math.min(2, Math.max(1, root.devicePixelRatio || 1))

      if (left !== state.cssLeft) {
        state.cssLeft = left
        state.canvas.style.left = left + 'px'
      }
      if (top !== state.cssTop) {
        state.cssTop = top
        state.canvas.style.top = top + 'px'
      }
      if (canvasW !== state.canvasW || canvasH !== state.canvasH || dpr !== state.dpr) {
        state.canvasW = canvasW
        state.canvasH = canvasH
        state.dpr = dpr
        state.canvas.style.width = canvasW + 'px'
        state.canvas.style.height = canvasH + 'px'
        state.canvas.width = Math.round(canvasW * dpr)
        state.canvas.height = Math.round(canvasH * dpr)
        state.context = state.canvas.getContext('2d')
      }
      if (cardW !== state.cardW || cardH !== state.cardH || !state.model) {
        state.cardW = cardW
        state.cardH = cardH
        state.radius = radiusOf(state.card)
        rebuild()
      }
    }

    function createCanvas() {
      var canvas = document.createElement('canvas')
      canvas.className = 'pt-frost-snow-canvas'
      canvas.setAttribute('aria-hidden', 'true')
      canvas.style.position = 'fixed'
      canvas.style.left = '0px'
      canvas.style.top = '0px'
      canvas.style.width = '1px'
      canvas.style.height = '1px'
      canvas.style.pointerEvents = 'none'
      canvas.style.display = 'block'
      canvas.style.zIndex = '2147483000'
      if (document.body) document.body.appendChild(canvas)
      return canvas
    }

    function bindCard(card) {
      removeCanvas()
      state.card = card
      state.canvas = createCanvas()
      state.cssLeft = null
      state.cssTop = null
      if (typeof root.ResizeObserver === 'function') {
        state.resizeObserver = new root.ResizeObserver(function () {
          syncRect()
        })
        state.resizeObserver.observe(card)
      }
      if (typeof root.IntersectionObserver === 'function') {
        state.intersectionObserver = new root.IntersectionObserver(function (entries) {
          var entry = entries && entries[0]
          state.inView = entry ? entry.isIntersecting : true
          if (state.inView) startLoop()
          else stopLoop()
        }, { threshold: 0 })
        state.intersectionObserver.observe(card)
      }
      syncRect()
      syncActive()
      if (state.active) startLoop()
    }

    function removeCanvas() {
      stopLoop()
      if (state.resizeObserver) state.resizeObserver.disconnect()
      state.resizeObserver = null
      if (state.intersectionObserver) state.intersectionObserver.disconnect()
      state.intersectionObserver = null
      if (state.canvas && state.canvas.parentNode) {
        state.canvas.parentNode.removeChild(state.canvas)
      }
      state.canvas = null
      state.context = null
      state.card = null
      state.model = null
      state.frostLayer = null
      state.cardW = 0
      state.cardH = 0
      state.canvasW = 0
      state.canvasH = 0
      state.cssLeft = null
      state.cssTop = null
      state.active = false
      state.particlesDrawn = 0
    }

    function discover() {
      if (state.disposed) return
      if (!state.visible) return
      var card = document.querySelector('.native-chat-composer-card')
      if (!card) {
        if (state.card) removeCanvas()
        return
      }
      if (card !== state.card || !state.canvas) {
        bindCard(card)
        return
      }
      if (!state.canvas.isConnected && document.body) {
        document.body.appendChild(state.canvas)
      }
      syncRect()
      syncActive()
    }

    function scheduleDiscover() {
      if (state.discoveryTimer) return
      state.discoveryTimer = root.setTimeout(function () {
        state.discoveryTimer = 0
        discover()
      }, 80)
    }

    function onScroll() {
      syncRect()
    }

    function onVisibility() {
      state.visible = document.visibilityState !== 'hidden'
      if (!state.visible) {
        stopLoop()
        return
      }
      discover()
      startLoop()
    }

    function onMotionChange() {
      state.reduce = motionQuery ? motionQuery.matches : false
      if (state.reduce) {
        stopLoop()
        if (state.active) drawFrame(now())
      } else {
        startLoop()
      }
    }

    function onThemeChange() {
      if (!state.card) return
      var theme = readTheme(state.card)
      if (theme === state.theme) return
      state.theme = theme
      state.frostLayer = null
      if (state.active) drawFrame(now())
    }

    // The composer can be replaced when Orca switches workspace or chat, and
    // the trigger can change without a config save. Both are re-checked
    // cheaply; the animation loop itself stays at a capped frame rate.
    state.discoveryInterval = root.setInterval(function () {
      discover()
      syncActive()
    }, 1500)
    document.addEventListener('focusin', scheduleDiscover, true)
    document.addEventListener('focusout', scheduleDiscover, true)
    document.addEventListener('input', scheduleDiscover, true)
    document.addEventListener('keyup', scheduleDiscover, true)
    document.addEventListener('visibilitychange', onVisibility)
    root.addEventListener('resize', scheduleDiscover)
    root.addEventListener('scroll', onScroll, true)
    if (motionQuery && motionQuery.addEventListener) {
      motionQuery.addEventListener('change', onMotionChange)
    }
    if (typeof MutationObserver === 'function') {
      state.themeObserver = new MutationObserver(function () {
        onThemeChange()
        syncActive()
      })
      try {
        state.themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: [
            'class',
            'data-theme',
            'data-variant',
            'data-mode',
            'data-native-chat-working',
            'style'
          ]
        })
        if (document.body) {
          state.themeObserver.observe(document.body, {
            attributes: true,
            attributeFilter: ['class', 'data-theme', 'data-variant', 'data-mode', 'style']
          })
        }
      } catch (error) {
        state.themeObserver = null
      }
    }

    discover()

    var controller = {
      __engine: api,
      version: VERSION,
      get disposed() {
        return state.disposed
      },
      update: function (next) {
        if (state.disposed) return
        var normalized = normalizeConfig(next)
        if (normalized.enabled === false) {
          controller.dispose()
          return
        }
        var radius = state.card ? radiusOf(state.card) : normalized.radius
        state.config = Object.assign({}, normalized, { radius: radius })
        if (!state.card) discover()
        if (state.card) {
          state.frostLayer = null
          state.revealStart = now()
          state.cardW = 0
          state.cardH = 0
          syncRect()
          syncActive()
          startLoop()
        }
      },
      refresh: function () {
        discover()
        if (state.card) {
          state.cardW = 0
          state.cardH = 0
          syncRect()
        }
      },
      diagnostics: function () {
        var stats = state.model ? modelStats(state.model) : null
        return {
          version: VERSION,
          attached: Boolean(state.card),
          active: state.active,
          width: state.cardW,
          height: state.cardH,
          radius: state.radius,
          dpr: state.dpr,
          theme: state.theme,
          motion: state.config.motion,
          form: state.config.form,
          placement: state.config.placement,
          trigger: state.config.trigger,
          reducedMotion: state.reduce,
          paused: !state.raf,
          particles: stats ? stats.particles : 0,
          particlesDrawn: state.particlesDrawn,
          frames: state.frames,
          seed: state.model ? state.model.seed : null,
          bands: stats ? stats.bands : 0,
          relief: stats ? stats.relief : 0,
          grains: stats ? stats.grains : 0
        }
      },
      dispose: function () {
        if (state.disposed) return
        state.disposed = true
        if (state.discoveryTimer) root.clearTimeout(state.discoveryTimer)
        state.discoveryTimer = 0
        if (state.discoveryInterval) root.clearInterval(state.discoveryInterval)
        state.discoveryInterval = 0
        stopLoop()
        document.removeEventListener('focusin', scheduleDiscover, true)
        document.removeEventListener('focusout', scheduleDiscover, true)
        document.removeEventListener('input', scheduleDiscover, true)
        document.removeEventListener('keyup', scheduleDiscover, true)
        document.removeEventListener('visibilitychange', onVisibility)
        root.removeEventListener('resize', scheduleDiscover)
        root.removeEventListener('scroll', onScroll, true)
        if (motionQuery && motionQuery.removeEventListener) {
          motionQuery.removeEventListener('change', onMotionChange)
        }
        if (state.themeObserver) state.themeObserver.disconnect()
        state.themeObserver = null
        removeCanvas()
        if (root.__powertoolsFrostSnow === controller) delete root.__powertoolsFrostSnow
      }
    }
    root.__powertoolsFrostSnow = controller
    return controller
  }

  var api = {
    version: VERSION,
    DEFAULTS: DEFAULTS,
    MOTIONS: MOTIONS,
    FORMS: FORMS,
    PLACEMENTS: PLACEMENTS,
    THEMES: THEMES,
    TRIGGERS: TRIGGERS,
    HEADROOM: HEADROOM,
    SIDE_MARGIN: SIDE_MARGIN,
    normalizeConfig: normalizeConfig,
    normalizeHex: normalizeHex,
    paletteFor: paletteFor,
    activeBands: activeBands,
    rawBand: rawBand,
    buildModel: buildModel,
    modelStats: modelStats,
    particleFrame: particleFrame,
    computeActive: computeActive,
    paintFrost: paintFrost,
    paintParticles: paintParticles,
    attach: attach
  }

  if (typeof module === 'object' && module && module.exports) module.exports = api
  root.OrcaFrostSnow = api
  if (root.window) root.window.OrcaFrostSnow = api
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this)
