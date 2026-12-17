/*
 * Frosted Crystal runtime.
 *
 * A classic script on purpose: the Token Lens panel is loaded from a file://
 * URL (where ES modules are blocked) and the CDP injector evaluates this file
 * as a string inside Orca's renderer. It defines `window.OrcaFrostedCrystal`.
 *
 * The crystal is not a background image. It is generated from a seeded model
 * every time the composer size or a control changes:
 *   - dendrite branches grow from the chosen corners with irregular bearings,
 *     branching at low probability and fading with an elliptical corner mask;
 *   - a micro-net of short crystalline strokes, fine grains and translucent
 *     dots adds the non-repeating texture;
 *   - the surface and the frost are rendered once to offscreen layers, so the
 *     animation modes only composite cached bitmaps at a capped frame rate.
 *
 * `attach()` owns one canvas, one ResizeObserver and one timer. `dispose()`
 * removes every listener, observer and node it created.
 */
;(function (root) {
  'use strict'

  var VERSION = 1
  var DEFAULTS = {
    color: '#bfe4f2',
    density: 55,
    opacity: 62,
    reach: 52,
    grain: 45,
    complexity: 58,
    placement: 'diagonal',
    mode: 'static'
  }
  var PLACEMENTS = ['diagonal', 'bottom-left', 'top-right', 'all']
  var MODES = ['static', 'grow', 'shimmer']
  var CORNER_IDS = ['bottom-left', 'top-right', 'top-left', 'bottom-right']
  var MAX_BRANCH_DEPTH = 3
  var MAX_SEGMENTS = 2600
  var MAX_PRIMITIVES = 5200
  var GROW_FPS = 24
  var SHIMMER_FPS = 20
  var GROW_MS = 7200
  var HOLD_MS = 2400
  var FADE_MS = 3200

  function clamp(value, fallback, min, max) {
    var number = Number(value)
    if (!isFinite(number)) return fallback
    return Math.min(max, Math.max(min, number))
  }

  function normalizeHex(value) {
    if (typeof value !== 'string') return DEFAULTS.color
    var text = value.trim().toLowerCase()
    if (/^#[0-9a-f]{6}$/.test(text)) return text
    if (/^#[0-9a-f]{3}$/.test(text)) {
      return '#' + text.charAt(1) + text.charAt(1) + text.charAt(2) + text.charAt(2) + text.charAt(3) + text.charAt(3)
    }
    return DEFAULTS.color
  }

  function normalizeConfig(raw) {
    var input = raw && typeof raw === 'object' ? raw : {}
    return {
      color: normalizeHex(input.color),
      density: clamp(input.density, DEFAULTS.density, 0, 100),
      opacity: clamp(input.opacity, DEFAULTS.opacity, 0, 100),
      reach: clamp(input.reach, DEFAULTS.reach, 0, 100),
      grain: clamp(input.grain, DEFAULTS.grain, 0, 100),
      complexity: clamp(input.complexity, DEFAULTS.complexity, 0, 100),
      placement: PLACEMENTS.indexOf(input.placement) >= 0 ? input.placement : DEFAULTS.placement,
      mode: MODES.indexOf(input.mode) >= 0 ? input.mode : DEFAULTS.mode,
      veil: clamp(input.veil, 35, 0, 90),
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
    var t = clamp(amount, 0, 0, 1)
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
   * tint instead of a saturated blue gradient.
   */
  function icyColor(hex, theme) {
    var hsl = rgbToHsl(parseHex(hex))
    var s = Math.min(hsl.s, theme === 'dark' ? 0.4 : 0.34)
    var l = Math.max(theme === 'dark' ? 0.56 : 0.7, Math.min(theme === 'dark' ? 0.8 : 0.92, hsl.l))
    return hslToHex({ h: hsl.h, s: s, l: l })
  }

  /**
   * Low-saturation ice blue, silver grey and pale cyan. Dark theme raises the
   * luminance so the thin lines stay visible on a deep glass surface; it never
   * turns into a saturated blue gradient.
   */
  function paletteFor(color, theme) {
    var ice = icyColor(normalizeHex(color), theme)
    if (theme === 'dark') {
      return {
        line: mixHex(ice, '#ffffff', 0.46),
        lineAlt: mixHex(ice, '#d8f1fb', 0.3),
        grain: mixHex(ice, '#ffffff', 0.64),
        dot: mixHex(ice, '#dff4fc', 0.46),
        surface: '#0e161d'
      }
    }
    return {
      line: mixHex(ice, '#6b8394', 0.42),
      lineAlt: mixHex(ice, '#8fa6b6', 0.35),
      grain: mixHex(ice, '#7890a0', 0.3),
      dot: mixHex(ice, '#ffffff', 0.5),
      surface: '#fbfdfe'
    }
  }

  /* -- corner geometry ---------------------------------------------------- */

  function activeCorners(placement) {
    if (placement === 'bottom-left') return ['bottom-left']
    if (placement === 'top-right') return ['top-right']
    if (placement === 'all') return CORNER_IDS.slice()
    return ['bottom-left', 'top-right']
  }

  /**
   * Each corner has one edge tangent and one inward normal. Both are unit
   * vectors in canvas coordinates, so the same generator works at all four
   * corners without mirrored code paths.
   */
  function cornerSpec(id, width, height) {
    if (id === 'top-right') {
      return { id: id, x: width, y: 0, ex: -1, ey: 0, ix: 0, iy: 1 }
    }
    if (id === 'top-left') {
      return { id: id, x: 0, y: 0, ex: 1, ey: 0, ix: 0, iy: 1 }
    }
    if (id === 'bottom-right') {
      return { id: id, x: width, y: height, ex: -1, ey: 0, ix: 0, iy: -1 }
    }
    return { id: id, x: 0, y: height, ex: 1, ey: 0, ix: 0, iy: -1 }
  }

  /**
   * Elliptical corner mask. `d` is the normalised distance from the corner:
   * 0 at the corner and 1 at the reach limit. The alpha falls off faster than
   * linearly, which keeps the centre of a wide composer clean.
   */
  function cornerFade(x, y, spec, rx, ry) {
    // A corner patch must stay inside the composer. The ellipse itself can
    // extend past an edge when a branch wanders outward, so clamp by the
    // corner's half-plane before computing the distance.
    if (spec.ex > 0 ? x < spec.x : spec.ex < 0 ? x > spec.x : false) {
      return { fade: 0, d: 1 }
    }
    if (spec.iy > 0 ? y < spec.y : spec.iy < 0 ? y > spec.y : false) {
      return { fade: 0, d: 1 }
    }
    var nx = (x - spec.x) / rx
    var ny = (y - spec.y) / ry
    var d = Math.sqrt(nx * nx + ny * ny)
    if (d >= 1) return { fade: 0, d: d }
    return { fade: Math.pow(1 - d, 1.45), d: d }
  }

  /* -- model generation --------------------------------------------------- */

  function generateBranch(model, cfg, spec, rx, ry, rand, startX, startY, dx, dy, maxDepth, depth, width, cornerIndex, segmentCount) {
    if (segmentCount >= MAX_SEGMENTS) return segmentCount
    var complexity = cfg.complexity / 100
    var grain = cfg.grain / 100
    var steps = depth === 0
      ? 5 + Math.round(complexity * 9)
      : Math.max(2, 3 + Math.round(complexity * 4) - depth)
    var branch = {
      c: cornerIndex,
      tone: depth === 0 && rand() < 0.28 ? 1 : depth > 0 ? 2 : 0,
      w: Math.max(0.35, width),
      points: []
    }
    var x = startX
    var y = startY
    for (var index = 0; index < steps; index += 1) {
      var info = cornerFade(x, y, spec, rx, ry)
      if (info.fade <= 0.03) break
      branch.points.push({
        x: Math.round(x * 100) / 100,
        y: Math.round(y * 100) / 100,
        a: Math.round(Math.min(1, info.fade * (0.55 + rand() * 0.45)) * 1000) / 1000,
        d: Math.round(info.d * 1000) / 1000
      })
      var angle = Math.atan2(dy, dx) + (rand() - 0.5) * 0.55
      dx = Math.cos(angle)
      dy = Math.sin(angle)
      var step = ((2.2 + rand() * 5.4) * (0.7 + grain * 0.8)) / (1 + depth * 0.35)
      x += dx * step
      y += dy * step
      if (depth < maxDepth && rand() < 0.06 + complexity * 0.16) {
        var childAngle = Math.atan2(dy, dx) + (rand() < 0.5 ? -1 : 1) * (0.45 + rand() * 0.75)
        segmentCount = generateBranch(
          model,
          cfg,
          spec,
          rx,
          ry,
          rand,
          x,
          y,
          Math.cos(childAngle),
          Math.sin(childAngle),
          maxDepth,
          depth + 1,
          width * 0.62,
          cornerIndex,
          segmentCount
        )
      }
    }
    if (branch.points.length > 1) {
      model.branches.push(branch)
      segmentCount += branch.points.length - 1
    }
    return segmentCount
  }

  function generateCorner(model, cfg, spec, rx, ry, rand, cornerIndex, segmentCount) {
    var density = cfg.density / 100
    var complexity = cfg.complexity / 100
    var grain = cfg.grain / 100
    var branchCount = 5 + Math.round(density * 15)
    var maxDepth = 1 + Math.round(complexity * 2)
    var index

    for (index = 0; index < branchCount && segmentCount < MAX_SEGMENTS; index += 1) {
      // Start along the edge, then fan inward: 0 is along the edge and 1.15
      // is almost diagonal, so the patch is asymmetric and never a rectangle.
      var theta = 0.1 + rand() * 1.05
      var dx = spec.ex * Math.cos(theta) + spec.ix * Math.sin(theta)
      var dy = spec.ey * Math.cos(theta) + spec.iy * Math.sin(theta)
      var along = rand() * rx * 0.22
      var inward = rand() * ry * 0.16
      var startX = spec.x + spec.ex * along + spec.ix * inward
      var startY = spec.y + spec.ey * along + spec.iy * inward
      segmentCount = generateBranch(
        model,
        cfg,
        spec,
        rx,
        ry,
        rand,
        startX,
        startY,
        dx,
        dy,
        maxDepth,
        0,
        0.55 + grain * 0.95,
        cornerIndex,
        segmentCount
      )
    }

    // Micro-net: short, disconnected crystalline strokes. Sampling with a
    // power bias keeps them near the corner instead of tiling the surface.
    var netCount = 20 + Math.round(density * 80 + complexity * 30)
    for (index = 0; index < netCount; index += 1) {
      var u = Math.pow(rand(), 1.65)
      var v = Math.pow(rand(), 1.35)
      var px = spec.x + spec.ex * u * rx * 0.98 + spec.ix * v * ry * 0.92
      var py = spec.y + spec.ey * u * rx * 0.98 + spec.iy * v * ry * 0.92
      var first = cornerFade(px, py, spec, rx, ry)
      if (first.fade < 0.05) continue
      var angle = rand() * Math.PI * 2
      var length = 1.5 + rand() * (2.5 + grain * 5)
      var qx = px + Math.cos(angle) * length
      var qy = py + Math.sin(angle) * length
      var second = cornerFade(qx, qy, spec, rx, ry)
      // Skip strokes that would leave the composer; the clip hides them but
      // keeping the model bounded makes the geometry testable.
      if (second.fade <= 0.01) continue
      model.nets.push({
        c: cornerIndex,
        x1: Math.round(px * 10) / 10,
        y1: Math.round(py * 10) / 10,
        x2: Math.round(qx * 10) / 10,
        y2: Math.round(qy * 10) / 10,
        a: Math.min(first.fade, second.fade) * (0.25 + rand() * 0.35),
        w: 0.45 + grain * 0.5,
        tone: rand() < 0.25 ? 1 : 0,
        d: Math.round(Math.min(first.d, second.d) * 1000) / 1000
      })
      if (model.nets.length >= MAX_PRIMITIVES) break
    }

    // Fine grains: the tiny irregular speckle that reads as frost dust.
    var grainCount = 30 + Math.round(density * 220 + grain * 80)
    for (index = 0; index < grainCount; index += 1) {
      var gu = Math.pow(rand(), 1.55)
      var gv = Math.pow(rand(), 1.3)
      var gx = spec.x + spec.ex * gu * rx + spec.ix * gv * ry
      var gy = spec.y + spec.ey * gu * rx + spec.iy * gv * ry
      var grainInfo = cornerFade(gx, gy, spec, rx, ry)
      if (grainInfo.fade < 0.04) continue
      model.grains.push({
        c: cornerIndex,
        x: Math.round(gx * 10) / 10,
        y: Math.round(gy * 10) / 10,
        s: Math.round((0.35 + rand() * (0.6 + grain * 2.4)) * 10) / 10,
        a: grainInfo.fade * (0.12 + rand() * 0.5),
        d: Math.round(grainInfo.d * 1000) / 1000,
        round: rand() < 0.32
      })
      if (model.grains.length >= MAX_PRIMITIVES) break
    }

    // Translucent dots: sparse larger ice beads, deliberately low alpha.
    var dotCount = 8 + Math.round(density * 28)
    for (index = 0; index < dotCount; index += 1) {
      var du = Math.pow(rand(), 1.7)
      var dv = Math.pow(rand(), 1.4)
      var dxp = spec.x + spec.ex * du * rx * 0.96 + spec.ix * dv * ry * 0.9
      var dyp = spec.y + spec.ey * du * rx * 0.96 + spec.iy * dv * ry * 0.9
      var dotInfo = cornerFade(dxp, dyp, spec, rx, ry)
      if (dotInfo.fade < 0.08) continue
      model.dots.push({
        c: cornerIndex,
        x: Math.round(dxp * 10) / 10,
        y: Math.round(dyp * 10) / 10,
        r: Math.round((0.7 + rand() * (1.1 + grain * 2.1)) * 10) / 10,
        a: dotInfo.fade * (0.05 + rand() * 0.16),
        d: Math.round(dotInfo.d * 1000) / 1000
      })
    }
  }

  function generateHighlights(model, cfg, rand) {
    var count = 8 + Math.round((cfg.density / 100) * 10)
    for (var index = 0; index < count; index += 1) {
      var corner = model.corners[index % Math.max(1, model.corners.length)]
      var u = Math.pow(rand(), 1.5) * 0.85
      var v = Math.pow(rand(), 1.2) * 0.85
      var spec = { x: corner.x, y: corner.y, ex: 0, ey: 0, ix: 0, iy: 0 }
      var x = corner.x
      var y = corner.y
      // Use the corner sign without rebuilding the full spec.
      var signX = corner.id === 'top-right' || corner.id === 'bottom-right' ? -1 : 1
      var signY = corner.id === 'top-left' || corner.id === 'top-right' ? 1 : -1
      x += signX * u * corner.rx
      y += signY * v * corner.ry
      var info = cornerFade(x, y, spec, corner.rx, corner.ry)
      if (info.fade < 0.2) continue
      model.highlights.push({
        c: index % Math.max(1, model.corners.length),
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        len: 3 + rand() * 12,
        angle: rand() * Math.PI,
        phase: rand() * Math.PI * 2,
        speed: 0.4 + rand() * 0.9,
        a: 0.04 + rand() * 0.1
      })
    }
  }

  /**
   * Build the deterministic crystal geometry for one composer size. The same
   * config and size always produce the same model; a new `seedSalt` re-seeds
   * the growth animation without touching the controls.
   */
  function buildModel(config, width, height, seedSalt) {
    var cfg = normalizeConfig(config)
    var w = Math.max(1, Math.round(Number(width) || 1))
    var h = Math.max(1, Math.round(Number(height) || 1))
    var salt = isFinite(Number(seedSalt)) ? Math.floor(Number(seedSalt)) : 0
    var seed = hashString([
      cfg.color,
      cfg.density,
      cfg.opacity,
      cfg.reach,
      cfg.grain,
      cfg.complexity,
      cfg.placement,
      w,
      h,
      salt
    ].join('|'))
    var rand = mulberry32(seed)
    var reach = cfg.reach / 100
    var rx = Math.max(14, w * (0.1 + 0.32 * reach))
    var ry = Math.max(14, h * (0.3 + 0.55 * reach))
    var model = {
      width: w,
      height: h,
      seed: seed,
      config: cfg,
      corners: [],
      branches: [],
      nets: [],
      grains: [],
      dots: [],
      highlights: []
    }
    var ids = activeCorners(cfg.placement)
    for (var index = 0; index < ids.length; index += 1) {
      var spec = cornerSpec(ids[index], w, h)
      model.corners.push({ id: spec.id, x: spec.x, y: spec.y, rx: rx, ry: ry })
      // The segment budget is per corner, so four-corner mode stays
      // proportional instead of starving the later corners.
      generateCorner(model, cfg, spec, rx, ry, rand, index, 0)
    }
    generateHighlights(model, cfg, rand)
    return model
  }

  /** Small, testable summary of what the model contains. */
  function modelStats(model) {
    var segments = 0
    for (var index = 0; index < model.branches.length; index += 1) {
      segments += Math.max(0, model.branches[index].points.length - 1)
    }
    return {
      branches: model.branches.length,
      segments: segments,
      nets: model.nets.length,
      grains: model.grains.length,
      dots: model.dots.length,
      corners: model.corners.map(function (corner) { return corner.id })
    }
  }

  /* -- drawing ------------------------------------------------------------ */

  function roundRectPath(ctx, width, height, radius) {
    var r = Math.max(0, Math.min(radius, width / 2, height / 2))
    ctx.beginPath()
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(0, 0, width, height, r)
      return
    }
    ctx.moveTo(r, 0)
    ctx.lineTo(width - r, 0)
    ctx.arcTo(width, 0, width, r, r)
    ctx.lineTo(width, height - r)
    ctx.arcTo(width, height, width - r, height, r)
    ctx.lineTo(r, height)
    ctx.arcTo(0, height, 0, height - r, r)
    ctx.lineTo(0, r)
    ctx.arcTo(0, 0, r, 0, r)
    ctx.closePath()
  }

  /**
   * The base glass surface. Light theme is nearly white; dark theme is a deep
   * translucent slate. The veil control blends the surface opacity, and the
   * corner sheen is subtle enough not to read as a gradient background.
   */
  function paintSurface(ctx, model, theme) {
    var w = model.width
    var h = model.height
    var veil = model.config.veil / 90
    ctx.fillStyle = theme === 'dark'
      ? 'rgba(13,20,27,' + (0.32 + veil * 0.4).toFixed(3) + ')'
      : 'rgba(251,253,254,' + (0.45 + veil * 0.45).toFixed(3) + ')'
    ctx.fillRect(0, 0, w, h)
    for (var index = 0; index < model.corners.length; index += 1) {
      var corner = model.corners[index]
      var radius = Math.max(corner.rx, corner.ry)
      if (typeof ctx.createRadialGradient !== 'function') continue
      var gradient = ctx.createRadialGradient(corner.x, corner.y, 0, corner.x, corner.y, radius)
      if (theme === 'dark') {
        gradient.addColorStop(0, 'rgba(126,166,190,0.1)')
        gradient.addColorStop(1, 'rgba(126,166,190,0)')
      } else {
        gradient.addColorStop(0, 'rgba(214,235,246,0.24)')
        gradient.addColorStop(1, 'rgba(214,235,246,0)')
      }
      ctx.fillStyle = gradient
      ctx.fillRect(corner.x - corner.rx, corner.y - corner.ry, corner.rx * 2, corner.ry * 2)
    }
  }

  /** Paint the cached frost layer at the configured opacity. */
  function drawFrost(ctx, model, theme, layerAlpha) {
    var palette = paletteFor(model.config.color, theme)
    var strength = (model.config.opacity / 100) * (layerAlpha == null ? 1 : layerAlpha)
    var index

    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    for (index = 0; index < model.nets.length; index += 1) {
      var net = model.nets[index]
      ctx.strokeStyle = net.tone === 1 ? palette.line : palette.lineAlt
      ctx.lineWidth = net.w
      ctx.globalAlpha = Math.min(1, net.a * 1.4) * strength
      ctx.beginPath()
      ctx.moveTo(net.x1, net.y1)
      ctx.lineTo(net.x2, net.y2)
      ctx.stroke()
    }

    for (index = 0; index < model.branches.length; index += 1) {
      var branch = model.branches[index]
      ctx.strokeStyle = branch.tone === 1 ? palette.lineAlt : branch.tone === 2 ? palette.lineAlt : palette.line
      ctx.lineWidth = branch.w
      for (var step = 1; step < branch.points.length; step += 1) {
        var from = branch.points[step - 1]
        var to = branch.points[step]
        ctx.globalAlpha = Math.min(1, ((from.a + to.a) / 2) * 1.7) * strength
        ctx.beginPath()
        ctx.moveTo(from.x, from.y)
        ctx.lineTo(to.x, to.y)
        ctx.stroke()
      }
    }

    for (index = 0; index < model.dots.length; index += 1) {
      var dot = model.dots[index]
      ctx.fillStyle = palette.dot
      ctx.globalAlpha = Math.min(1, dot.a * 1.2) * strength
      ctx.beginPath()
      ctx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2)
      ctx.fill()
    }

    ctx.fillStyle = palette.grain
    for (index = 0; index < model.grains.length; index += 1) {
      var grain = model.grains[index]
      ctx.globalAlpha = Math.min(1, grain.a * 1.25) * strength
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

  /** Shimmer is a handful of faint local reflections, never a large glow. */
  function drawShimmer(ctx, model, theme, time, layerAlpha) {
    var palette = paletteFor(model.config.color, theme)
    var strength = (model.config.opacity / 100) * (layerAlpha == null ? 1 : layerAlpha)
    ctx.lineCap = 'round'
    ctx.strokeStyle = palette.grain
    ctx.lineWidth = 0.7
    for (var index = 0; index < model.highlights.length; index += 1) {
      var highlight = model.highlights[index]
      var wave = Math.sin(time * highlight.speed + highlight.phase)
      if (wave < 0.2) continue
      var alpha = highlight.a * ((wave - 0.2) / 0.8) * strength
      if (alpha <= 0.002) continue
      var dx = Math.cos(highlight.angle) * highlight.len
      var dy = Math.sin(highlight.angle) * highlight.len
      ctx.globalAlpha = Math.min(0.2, alpha)
      ctx.beginPath()
      ctx.moveTo(highlight.x - dx, highlight.y - dy)
      ctx.lineTo(highlight.x + dx, highlight.y + dy)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  /* -- SVG preview (used by settings previews and the build script) -------- */

  function opacityBucket(alpha) {
    return Math.max(1, Math.round(alpha * 10))
  }

  /**
   * A compact static SVG for the skin gallery. It uses the same seeded model
   * as the live overlay, but the composer never paints this image.
   */
  function buildPreviewSvg(config, width, height, theme) {
    var w = Math.max(32, Math.round(Number(width) || 960))
    var h = Math.max(32, Math.round(Number(height) || 240))
    var kind = theme === 'dark' ? 'dark' : 'light'
    var model = buildModel(config, w, h, 0)
    var palette = paletteFor(model.config.color, kind)
    var parts = []
    var gradientId = 'ptc' + (model.seed % 100000)
    parts.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">')
    parts.push('<defs><linearGradient id="' + gradientId + '" x1="0" y1="0" x2="1" y2="1">')
    if (kind === 'dark') {
      parts.push('<stop offset="0" stop-color="#141d25"/><stop offset="1" stop-color="#0b1117"/>')
    } else {
      parts.push('<stop offset="0" stop-color="#fdfeff"/><stop offset="1" stop-color="#eef5f9"/>')
    }
    parts.push('</linearGradient></defs>')
    parts.push('<rect width="100%" height="100%" fill="url(#' + gradientId + ')"/>')

    // Branches and nets are grouped by tone and opacity bucket, so the SVG has
    // a handful of paths instead of one element per segment.
    var paths = {}
    function addPath(key, d) {
      paths[key] = (paths[key] || '') + d
    }
    var index
    for (index = 0; index < model.nets.length; index += 1) {
      var net = model.nets[index]
      addPath('n' + net.tone + '-' + opacityBucket(net.a), 'M' + net.x1 + ' ' + net.y1 + 'L' + net.x2 + ' ' + net.y2)
    }
    for (index = 0; index < model.branches.length; index += 1) {
      var branch = model.branches[index]
      for (var step = 1; step < branch.points.length; step += 1) {
        var from = branch.points[step - 1]
        var to = branch.points[step]
        addPath('b' + branch.tone + '-' + opacityBucket((from.a + to.a) / 2), 'M' + from.x + ' ' + from.y + 'L' + to.x + ' ' + to.y)
      }
    }
    for (var key in paths) {
      if (!Object.prototype.hasOwnProperty.call(paths, key)) continue
      var kindKey = key.charAt(0)
      var tone = key.charAt(1)
      var bucket = key.slice(3)
      var stroke = kindKey === 'b'
        ? (tone === '0' ? palette.line : palette.lineAlt)
        : (tone === '1' ? palette.line : palette.lineAlt)
      var strokeWidth = kindKey === 'b' ? 0.8 : 0.55
      parts.push('<path d="' + paths[key] + '" fill="none" stroke="' + stroke + '" stroke-width="' + strokeWidth + '" stroke-linecap="round" opacity="' + (Number(bucket) / 10).toFixed(1) + '"/>')
    }

    var grainPaths = {}
    for (index = 0; index < model.grains.length; index += 1) {
      var grain = model.grains[index]
      var sizeKey = Math.max(1, Math.round(grain.s * 2) / 2)
      var grainKey = sizeKey + '-' + opacityBucket(grain.a)
      var s = Math.max(0.4, sizeKey)
      grainPaths[grainKey] = (grainPaths[grainKey] || '') + 'M' + grain.x + ' ' + grain.y + 'h' + s + 'v' + s + 'h-' + s + 'z'
    }
    for (var grainKey in grainPaths) {
      if (!Object.prototype.hasOwnProperty.call(grainPaths, grainKey)) continue
      var dash = grainKey.indexOf('-')
      var grainBucket = Number(grainKey.slice(dash + 1))
      parts.push('<path d="' + grainPaths[grainKey] + '" fill="' + palette.grain + '" opacity="' + (grainBucket / 10).toFixed(1) + '"/>')
    }

    var dotPath = ''
    for (index = 0; index < model.dots.length; index += 1) {
      var dot = model.dots[index]
      dotPath += 'M' + (dot.x - dot.r) + ' ' + dot.y + 'a' + dot.r + ' ' + dot.r + ' 0 1 0 ' + (dot.r * 2) + ' 0a' + dot.r + ' ' + dot.r + ' 0 1 0 ' + (-dot.r * 2) + ' 0'
    }
    if (dotPath) {
      parts.push('<path d="' + dotPath + '" fill="' + palette.dot + '" opacity="0.14"/>')
    }
    parts.push('</svg>')
    return parts.join('')
  }

  function svgDataUrl(svg) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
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
    if (root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark'
    return 'light'
  }

  function radiusOf(card) {
    if (typeof root.getComputedStyle !== 'function') return 12
    var style = root.getComputedStyle(card)
    var value = style ? parseFloat(style.borderTopLeftRadius || style.borderRadius || '') : NaN
    return isFinite(value) && value > 0 ? value : 12
  }

  function attach(options) {
    if (typeof document === 'undefined') return null
    var existing = root.__powertoolsCrystal
    if (existing && existing.version === VERSION && typeof existing.update === 'function' && !existing.disposed) {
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
      surface: null,
      frost: null,
      model: null,
      theme: 'light',
      width: 0,
      height: 0,
      radius: 12,
      dpr: 1,
      reduce: false,
      visible: document.visibilityState !== 'hidden',
      inView: true,
      raf: 0,
      lastFrame: 0,
      growStart: 0,
      seedSalt: 0,
      resizeObserver: null,
      intersectionObserver: null,
      themeObserver: null,
      discoveryTimer: 0,
      discoveryInterval: 0,
      disposed: false
    }

    var motionQuery = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : null
    if (motionQuery) state.reduce = motionQuery.matches

    function mainContext() {
      if (!state.context) return null
      state.context.setTransform(state.dpr, 0, 0, state.dpr, 0, 0)
      return state.context
    }

    function clipToCard(ctx) {
      roundRectPath(ctx, state.width, state.height, state.radius)
      ctx.clip()
    }

    function makeLayer(paint) {
      var layer = document.createElement('canvas')
      layer.width = Math.max(1, Math.round(state.width * state.dpr))
      layer.height = Math.max(1, Math.round(state.height * state.dpr))
      var ctx = layer.getContext('2d')
      if (!ctx) return null
      ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0)
      ctx.save()
      clipToCard(ctx)
      paint(ctx)
      ctx.restore()
      return layer
    }

    function rebuild(start) {
      if (state.disposed || !state.card || state.width < 8 || state.height < 8) return
      state.theme = readTheme(state.card)
      state.model = buildModel(state.config, state.width, state.height, state.seedSalt)
      state.surface = makeLayer(function (ctx) {
        paintSurface(ctx, state.model, state.theme)
      })
      state.frost = makeLayer(function (ctx) {
        drawFrost(ctx, state.model, state.theme, 1)
      })
      if (start === false) return
      if (state.config.mode === 'static' || state.reduce) drawStatic()
      else startAnimation()
    }

    function drawSurfaceAndFrost(ctx) {
      if (state.surface) ctx.drawImage(state.surface, 0, 0, state.width, state.height)
      if (state.frost) ctx.drawImage(state.frost, 0, 0, state.width, state.height)
    }

    function drawStatic() {
      stopAnimation()
      var ctx = mainContext()
      if (!ctx) return
      ctx.clearRect(0, 0, state.width, state.height)
      ctx.save()
      clipToCard(ctx)
      drawSurfaceAndFrost(ctx)
      ctx.restore()
    }

    function drawGrow(now) {
      var ctx = mainContext()
      if (!ctx || !state.model) return
      var elapsed = now - state.growStart
      var total = GROW_MS + HOLD_MS + FADE_MS
      if (elapsed >= total) {
        state.seedSalt += 1
        state.growStart = now
        elapsed = 0
        rebuild(false)
        if (state.config.mode !== 'grow') return
      }
      var progress
      var alpha = 1
      if (elapsed < GROW_MS) {
        var t = elapsed / GROW_MS
        progress = 1 - Math.pow(1 - t, 3)
      } else if (elapsed < GROW_MS + HOLD_MS) {
        progress = 1
      } else {
        progress = 1
        alpha = Math.max(0, 1 - (elapsed - GROW_MS - HOLD_MS) / FADE_MS)
      }
      var reveal = []
      for (var index = 0; index < state.model.corners.length; index += 1) {
        reveal.push(Math.min(1.16, progress * 1.06 - index * 0.05))
      }
      ctx.clearRect(0, 0, state.width, state.height)
      ctx.save()
      clipToCard(ctx)
      if (state.surface) ctx.drawImage(state.surface, 0, 0, state.width, state.height)
      if (state.frost && alpha > 0.01) {
        ctx.save()
        ctx.globalAlpha = alpha
        ctx.beginPath()
        for (var cornerIndex = 0; cornerIndex < state.model.corners.length; cornerIndex += 1) {
          var corner = state.model.corners[cornerIndex]
          var limit = reveal[cornerIndex]
          if (limit <= 0.01) continue
          ctx.ellipse(corner.x, corner.y, corner.rx * limit, corner.ry * limit, 0, 0, Math.PI * 2)
        }
        ctx.clip()
        ctx.drawImage(state.frost, 0, 0, state.width, state.height)
        ctx.restore()
      }
      ctx.restore()
    }

    function drawShimmerFrame(now) {
      var ctx = mainContext()
      if (!ctx || !state.model) return
      ctx.clearRect(0, 0, state.width, state.height)
      ctx.save()
      clipToCard(ctx)
      drawSurfaceAndFrost(ctx)
      drawShimmer(ctx, state.model, state.theme, now / 1000, 1)
      ctx.restore()
    }

    function animate(now) {
      state.raf = 0
      if (state.disposed || !state.card) return
      if (state.reduce || !state.visible || !state.inView) return
      if (state.config.mode === 'static') return
      var fps = state.config.mode === 'grow' ? GROW_FPS : SHIMMER_FPS
      if (state.lastFrame && now - state.lastFrame < 1000 / fps - 2) {
        state.raf = root.requestAnimationFrame(animate)
        return
      }
      state.lastFrame = now
      if (state.config.mode === 'grow') drawGrow(now)
      else drawShimmerFrame(now)
      state.raf = root.requestAnimationFrame(animate)
    }

    function startAnimation() {
      stopAnimation()
      if (state.disposed || !state.card) return
      if (state.config.mode === 'static' || state.reduce || !state.visible || !state.inView) return
      if (!state.growStart) state.growStart = now()
      state.lastFrame = 0
      state.raf = root.requestAnimationFrame(animate)
    }

    function stopAnimation() {
      if (state.raf) root.cancelAnimationFrame(state.raf)
      state.raf = 0
    }

    function now() {
      return root.performance && typeof root.performance.now === 'function' ? root.performance.now() : Date.now()
    }

    function resize() {
      if (!state.card) return
      var rect = state.card.getBoundingClientRect()
      var width = Math.max(1, Math.round(rect.width))
      var height = Math.max(1, Math.round(rect.height))
      var dpr = Math.min(2, Math.max(1, root.devicePixelRatio || 1))
      state.radius = radiusOf(state.card)
      if (width === state.width && height === state.height && dpr === state.dpr && state.model) return
      state.width = width
      state.height = height
      state.dpr = dpr
      state.canvas.width = Math.round(width * dpr)
      state.canvas.height = Math.round(height * dpr)
      state.context = state.canvas.getContext('2d')
      state.growStart = 0
      rebuild()
    }

    function removeCanvas() {
      stopAnimation()
      if (state.resizeObserver) state.resizeObserver.disconnect()
      state.resizeObserver = null
      if (state.intersectionObserver) state.intersectionObserver.disconnect()
      state.intersectionObserver = null
      if (state.canvas && state.canvas.parentNode) state.canvas.parentNode.removeChild(state.canvas)
      state.canvas = null
      state.context = null
      state.model = null
      state.surface = null
      state.frost = null
      state.card = null
      state.width = 0
      state.height = 0
    }

    function bindCard(card) {
      removeCanvas()
      if (!card) return
      state.card = card
      state.canvas = document.createElement('canvas')
      state.canvas.className = 'pt-crystal-canvas'
      state.canvas.setAttribute('aria-hidden', 'true')
      state.canvas.style.position = 'absolute'
      state.canvas.style.inset = '0'
      state.canvas.style.width = '100%'
      state.canvas.style.height = '100%'
      state.canvas.style.pointerEvents = 'none'
      state.canvas.style.zIndex = '-1'
      card.insertBefore(state.canvas, card.firstChild)
      if (typeof root.ResizeObserver === 'function') {
        state.resizeObserver = new root.ResizeObserver(function () {
          resize()
        })
        state.resizeObserver.observe(card)
      }
      if (typeof root.IntersectionObserver === 'function') {
        state.intersectionObserver = new root.IntersectionObserver(function (entries) {
          var entry = entries && entries[0]
          state.inView = entry ? entry.isIntersecting : true
          if (state.inView) {
            if (state.config.mode === 'static') drawStatic()
            else startAnimation()
          } else {
            stopAnimation()
          }
        }, { threshold: 0 })
        state.intersectionObserver.observe(card)
      }
      resize()
    }

    function discover() {
      if (state.disposed) return
      if (!state.visible) return
      var card = document.querySelector('.native-chat-composer-card')
      if (!card) {
        if (state.canvas) removeCanvas()
        return
      }
      if (card !== state.card || !state.canvas) {
        bindCard(card)
        return
      }
      // React can replace the composer's children when it re-renders. Put the
      // canvas back if it was detached, and pick up a size change even when
      // ResizeObserver is unavailable.
      if (!state.canvas.isConnected) card.insertBefore(state.canvas, card.firstChild)
      resize()
    }

    function scheduleDiscover() {
      if (state.discoveryTimer) return
      state.discoveryTimer = root.setTimeout(function () {
        state.discoveryTimer = 0
        discover()
      }, 80)
    }

    function onVisibility() {
      state.visible = document.visibilityState !== 'hidden'
      if (!state.visible) {
        stopAnimation()
        return
      }
      discover()
      if (state.config.mode === 'static') drawStatic()
      else startAnimation()
    }

    function onMotionChange() {
      state.reduce = motionQuery ? motionQuery.matches : false
      if (state.reduce) drawStatic()
      else startAnimation()
    }

    function onThemeChange() {
      if (!state.card) return
      var theme = readTheme(state.card)
      if (theme === state.theme) return
      state.theme = theme
      rebuild()
    }

    // The composer can be replaced when Orca switches workspace or chat. A
    // light interval re-discovers it; no document-wide MutationObserver is
    // needed, which keeps streaming transcript updates cheap.
    state.discoveryInterval = root.setInterval(discover, 1500)
    document.addEventListener('focusin', scheduleDiscover, true)
    document.addEventListener('visibilitychange', onVisibility)
    root.addEventListener('resize', scheduleDiscover)
    if (motionQuery && motionQuery.addEventListener) {
      motionQuery.addEventListener('change', onMotionChange)
    }
    if (typeof MutationObserver === 'function') {
      state.themeObserver = new MutationObserver(onThemeChange)
      try {
        state.themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['class', 'data-theme', 'data-variant', 'data-mode', 'style']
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
        state.config = normalizeConfig(next)
        if (!state.card) discover()
        if (state.card) {
          state.growStart = 0
          rebuild()
        }
      },
      refresh: function () {
        discover()
        if (state.card) {
          state.width = 0
          resize()
        }
      },
      diagnostics: function () {
        var stats = state.model ? modelStats(state.model) : null
        return {
          version: VERSION,
          attached: Boolean(state.card),
          width: state.width,
          height: state.height,
          radius: state.radius,
          dpr: state.dpr,
          theme: state.theme,
          mode: state.config.mode,
          reducedMotion: state.reduce,
          paused: !state.raf,
          seed: state.model ? state.model.seed : null,
          branches: stats ? stats.branches : 0,
          segments: stats ? stats.segments : 0,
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
        stopAnimation()
        document.removeEventListener('focusin', scheduleDiscover, true)
        document.removeEventListener('visibilitychange', onVisibility)
        root.removeEventListener('resize', scheduleDiscover)
        if (motionQuery && motionQuery.removeEventListener) {
          motionQuery.removeEventListener('change', onMotionChange)
        }
        if (state.themeObserver) state.themeObserver.disconnect()
        state.themeObserver = null
        removeCanvas()
        if (root.__powertoolsCrystal === controller) delete root.__powertoolsCrystal
      }
    }
    root.__powertoolsCrystal = controller
    return controller
  }

  var api = {
    version: VERSION,
    DEFAULTS: DEFAULTS,
    PLACEMENTS: PLACEMENTS,
    MODES: MODES,
    normalizeConfig: normalizeConfig,
    normalizeHex: normalizeHex,
    paletteFor: paletteFor,
    activeCorners: activeCorners,
    cornerFade: cornerFade,
    buildModel: buildModel,
    modelStats: modelStats,
    buildPreviewSvg: buildPreviewSvg,
    svgDataUrl: svgDataUrl,
    paintSurface: paintSurface,
    drawFrost: drawFrost,
    drawShimmer: drawShimmer,
    attach: attach
  }

  if (typeof module === 'object' && module && module.exports) module.exports = api
  root.OrcaFrostedCrystal = api
  if (root.window) root.window.OrcaFrostedCrystal = api
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this)
