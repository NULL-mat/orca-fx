;(function (root) {
  'use strict'

  var SKIN_ID = 'pixel-neon'
  var DEFAULT_COLORS = { primary: '#5ce6ff', secondary: '#c56bff' }
  var DEFAULT_TUNING = {
    pixelNeonSize: 8,
    pixelNeonDensity: 55,
    pixelNeonFlicker: 2,
    pixelNeonDecoration: 'none'
  }
  var TAU = Math.PI * 2

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v }
  function num(v, fallback) { return typeof v === 'number' && isFinite(v) ? v : fallback }
  function lerp(a, b, t) { return a + (b - a) * t }

  function mulberry32(seed) {
    var s = seed | 0
    return function () {
      s = (s + 0x6D2B79F5) | 0
      var t = Math.imul(s ^ (s >>> 15), 1 | s)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  function hashSize(w, h) {
    var s = (Math.round(w) * 374761393 + Math.round(h) * 668265263) | 0
    s = Math.imul(s ^ (s >>> 13), 1274126177)
    return (s ^ (s >>> 16)) | 0
  }

  function parseColor(str) {
    if (typeof str !== 'string') return null
    var s = str.trim()
    var hex = /^#([0-9a-f]{3,8})$/i.exec(s)
    if (hex) {
      var x = hex[1]
      if (x.length === 3 || x.length === 4) {
        return [parseInt(x[0] + x[0], 16), parseInt(x[1] + x[1], 16), parseInt(x[2] + x[2], 16)]
      }
      if (x.length === 6 || x.length === 8) {
        return [parseInt(x.slice(0, 2), 16), parseInt(x.slice(2, 4), 16), parseInt(x.slice(4, 6), 16)]
      }
      return null
    }
    var rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s)
    if (rgb) return [clamp(+rgb[1], 0, 255), clamp(+rgb[2], 0, 255), clamp(+rgb[3], 0, 255)]
    return null
  }

  function sanitizeColor(value, fallback) {
    if (typeof value === 'string') {
      var s = value.trim()
      if (parseColor(s) || /^hsla?\(\s*[\d.\s,]+(%|deg)?\s*(,\s*[\d.\s,]+(%|deg)?\s*)*\)$/i.test(s)) return s
    }
    return fallback
  }

  function rgba(c, a) {
    return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + clamp(a, 0, 1).toFixed(3) + ')'
  }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] }
  function lighten(c, t) { return mix(c, [255, 255, 255], t) }

  var DEFAULTS = {
    skin: SKIN_ID,
    theme: 'dark',
    motion: true,
    reducedMotion: false,
    strength: 0.6,
    speed: 0.35,
    density: 0.55,
    glow: 0.45,
    colors: { primary: DEFAULT_COLORS.primary, secondary: DEFAULT_COLORS.secondary },
    width: 736,
    height: 95,
    radius: 14,
    tuning: {
      pixelNeonSize: DEFAULT_TUNING.pixelNeonSize,
      pixelNeonDensity: DEFAULT_TUNING.pixelNeonDensity,
      pixelNeonFlicker: DEFAULT_TUNING.pixelNeonFlicker,
      pixelNeonDecoration: DEFAULT_TUNING.pixelNeonDecoration
    }
  }

  var DECORATIONS = ['none', 'cat', 'planet', 'star']

  function normalizeOptions(raw, prev) {
    raw = raw && typeof raw === 'object' ? raw : {}
    var base = prev && typeof prev === 'object' ? prev : DEFAULTS
    var rc = raw.colors && typeof raw.colors === 'object' ? raw.colors : {}
    var rt = raw.tuning && typeof raw.tuning === 'object' ? raw.tuning : {}
    var bc = base.colors && typeof base.colors === 'object' ? base.colors : DEFAULTS.colors
    var bt = base.tuning && typeof base.tuning === 'object' ? base.tuning : DEFAULTS.tuning
    var tuning = {
      pixelNeonSize: Math.round(clamp(num(rt.pixelNeonSize, num(bt.pixelNeonSize, 8)), 4, 16)),
      pixelNeonDensity: clamp(num(rt.pixelNeonDensity, num(bt.pixelNeonDensity, 55)), 0, 100),
      pixelNeonFlicker: clamp(num(rt.pixelNeonFlicker, num(bt.pixelNeonFlicker, 2)), 0, 10),
      pixelNeonDecoration: DECORATIONS.indexOf(rt.pixelNeonDecoration) >= 0
        ? rt.pixelNeonDecoration
        : (DECORATIONS.indexOf(bt.pixelNeonDecoration) >= 0 ? bt.pixelNeonDecoration : 'none')
    }
    var width = num(raw.width, num(base.width, 736))
    var height = num(raw.height, num(base.height, 95))
    return {
      skin: SKIN_ID,
      theme: raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : (base.theme === 'light' ? 'light' : 'dark'),
      motion: raw.motion === undefined ? base.motion !== false : Boolean(raw.motion),
      reducedMotion: raw.reducedMotion === undefined ? Boolean(base.reducedMotion) : Boolean(raw.reducedMotion),
      strength: clamp01(num(raw.strength, num(base.strength, 0.6))),
      speed: clamp01(num(raw.speed, num(base.speed, 0.35))),
      density: clamp01(num(raw.density, num(base.density, 0.55))),
      glow: clamp01(num(raw.glow, num(base.glow, 0.45))),
      colors: {
        primary: sanitizeColor(rc.primary, sanitizeColor(bc.primary, DEFAULT_COLORS.primary)),
        secondary: sanitizeColor(rc.secondary, sanitizeColor(bc.secondary, DEFAULT_COLORS.secondary))
      },
      width: width > 0 ? width : 736,
      height: height > 0 ? height : 95,
      radius: clamp(num(raw.radius, num(base.radius, 14)), 0, 4000),
      tuning: tuning
    }
  }

  function visibility(o) { return clamp(0.5 + o.strength * 0.84, 0.32, 1.38) }
  function glowFactor(o) { return clamp(0.35 + o.glow * 1.45, 0.2, 1.9) }
  function densityFactor(o) {
    return clamp((o.density / 0.55) * (o.tuning.pixelNeonDensity / 55), 0.12, 2.4)
  }
  function animRate(o) { return o.speed <= 0 ? 0 : 0.35 + o.speed * 1.85 }
  function flickerRate(o) { return clamp(o.tuning.pixelNeonFlicker / 2, 0, 5) }

  // ---- palette -------------------------------------------------------------

  function buildPalette(o) {
    var p = parseColor(o.colors.primary) || [92, 230, 255]
    var s = parseColor(o.colors.secondary) || [197, 107, 255]
    var cyan = lighten(mix(p, [70, 236, 250], 0.58), 0.05)
    var blue = [60, 140, 255]
    var violet = [130, 96, 255]
    var magenta = mix(s, [226, 92, 255], 0.6)
    var pink = lighten(mix(s, [255, 102, 236], 0.58), 0.05)
    var stops = [
      [0.0, cyan],
      [0.26, mix(cyan, blue, 0.8)],
      [0.5, mix(blue, violet, 0.72)],
      [0.72, mix(violet, magenta, 0.8)],
      [1.0, pink]
    ]
    var core = stops.map(function (s0) { return [s0[0], lighten(s0[1], 0.16)] })
    var hot = stops.map(function (s0) { return [s0[0], lighten(s0[1], 0.58)] })
    var ridge = [
      [0.0, mix(p, [72, 210, 246], 0.62)],
      [0.24, [62, 148, 248]],
      [0.48, [102, 100, 246]],
      [0.7, [154, 78, 240]],
      [0.88, [214, 82, 238]],
      [1.0, mix(s, [255, 104, 228], 0.56)]
    ]
    return {
      cyan: cyan,
      pink: pink,
      rim: stops,
      rimCore: core,
      rimHot: hot,
      ridge: ridge,
      cornerLeft: mix(p, [66, 240, 246], 0.55),
      cornerRight: mix(s, [240, 112, 255], 0.55)
    }
  }

  function sampleStops(stops, t) {
    t = clamp01(t)
    for (var i = 1; i < stops.length; i++) {
      if (t <= stops[i][0]) {
        var a = stops[i - 1]
        var b = stops[i]
        var k = (t - a[0]) / Math.max(1e-6, b[0] - a[0])
        return mix(a[1], b[1], k)
      }
    }
    return stops[stops.length - 1][1]
  }

  function cssStops(stops) {
    return stops.map(function (s) { return [s[0], 'rgb(' + Math.round(s[1][0]) + ',' + Math.round(s[1][1]) + ',' + Math.round(s[1][2]) + ')'] })
  }

  // ---- layout / scene ------------------------------------------------------

  function ridgeYAt(u) {
    u = clamp01(u)
    return 0.645 - 0.315 * Math.pow(u, 1.55) + 0.010 * Math.sin(u * 9.5 + 0.5)
  }

  function computeLayout(w, h, r, o) {
    var px = Math.round(o.tuning.pixelNeonSize * Math.max(0.55, Math.min(1, h / 510)))
    px = clamp(px, 3, 20)
    var gap = Math.max(1, Math.round(px * 0.16))
    var cornerSq = Math.max(4, Math.round(px * 1.3))
    var cornerGap = Math.max(1, Math.round(cornerSq * 0.3))
    var cornerPitch = cornerSq + cornerGap
    var pad = Math.max(5, Math.round(h * 0.02))
    var borderW = clamp(h * 0.0053, 1.4, 2.7)
    var compact = h < 190
    return {
      w: w,
      h: h,
      r: r,
      px: px,
      gap: gap,
      pxMed: Math.max(3, Math.round(px * 1.5)),
      step: px + gap,
      stepMed: Math.max(3, Math.round(px * 1.5)) + gap,
      cornerSq: cornerSq,
      cornerGap: cornerGap,
      cornerPitch: cornerPitch,
      pad: pad,
      borderW: borderW,
      glowScale: clamp(h / 480, 0.3, 1.05),
      compact: compact,
      x0: Math.round(w * (compact ? 0.64 : 0.555))
    }
  }

  function buildScene(lyt, o, pal) {
    var w = lyt.w
    var h = lyt.h
    var px = lyt.px
    var step = lyt.step
    var rand = mulberry32((hashSize(w, h) ^ 0x51f15e) | 0)
    var dN = densityFactor(o)
    var vf = visibility(o)
    var gf = glowFactor(o)
    var x0 = lyt.x0
    var span = Math.max(1, w - x0)
    var scene = {
      crest: [], secondary: [], body: [], cloud: [], cubes: [], dots: [], dither: [],
      twinklers: [], drifters: [], glints: [], corners: [],
      sparkles: [], micro: []
    }
    var compactDim = lyt.compact ? 0.56 : 1
    var rd = lyt.compact ? 0.74 : 1
    var rhythm = 0.72 + 0.28 * Math.min(1.2, dN)

    // faint pixel-block matrix spread around the wave across the right half
    var cubeStep = Math.max(5, Math.round(px * 2.0)) + Math.round(lyt.gap * 1.6)
    for (var cx = Math.floor((w * 0.56) / cubeStep) * cubeStep; cx < w; cx += cubeStep) {
      for (var cy = Math.floor((h * 0.03) / cubeStep) * cubeStep; cy < h * 0.93; cy += cubeStep) {
        var nx = (cx + cubeStep * 0.5) / w
        var ny = (cy + cubeStep * 0.5) / h
        if (nx < 0.58) continue
        var edge = clamp((nx - 0.56) / 0.26, 0, 1) * 0.55 + 0.45
        var bandDist = Math.abs(ny - ridgeYAt(clamp01((nx - x0 / w) / (span / w))))
        if (bandDist < 0.18) edge *= 1.4
        if (ny > 0.78) edge *= clamp((0.95 - ny) / 0.17, 0, 1)
        if (ny < 0.36 && nx > 0.74) edge *= 1.1
        if (rand() > 0.56 * Math.min(1.3, dN)) continue
        var cc = mix([50, 40, 126], [120, 62, 184], clamp01((nx - 0.6) * 1.4 + (rand() - 0.5) * 0.4))
        var csz = rand() < 0.22 ? Math.round(cubeStep * 0.62) : Math.round(cubeStep - lyt.gap * 1.5)
        scene.cubes.push({
          x: Math.round(cx), y: Math.round(cy), s: Math.max(3, csz),
          c: cc, a: (0.022 + rand() * 0.04) * vf * edge * rhythm
        })
      }
    }

    // faint dot-matrix field around the wave
    var dotCount = Math.round(clamp((w * h) / 3400 * Math.min(1.5, dN), 12, 360))
    for (var di = 0; di < dotCount; di++) {
      var right = rand() < 0.88
      var fx = right ? 0.4 + rand() * 0.6 : rand() * 0.4
      var fy = right ? 0.06 + rand() * 0.86 : rand()
      var ds = Math.max(1, Math.round(px * (0.24 + rand() * 0.28)))
      var dc = mix(sampleStops(pal.ridge, clamp01((fx - 0.42) / 0.5)), [70, 60, 160], 0.35)
      scene.dots.push({
        x: Math.round(fx * w), y: Math.round(fy * h), s: ds, c: dc,
        a: (0.04 + rand() * 0.1) * vf * (right ? 1 : 0.3)
      })
    }

    // fine 2-4px dither cells forming a granular cloud around the wave
    var ditherCount = Math.round(clamp((w * h) / 850 * Math.min(1.25, dN), 18, 620))
    for (var fi = 0; fi < ditherCount; fi++) {
      var fu = -0.12 + rand() * 1.12
      var fclamp = clamp01(fu)
      var fdx = x0 + fu * span + (rand() - 0.5) * px * 2
      var fry = ridgeYAt(fclamp) * h
      var fBelow = rand() < 0.56
      var fspan = fu < 0 ? 0.09 * h : (fBelow ? 0.34 * h : 0.2 * h)
      var fdy = (rand() * rand()) * fspan * (fBelow ? 1 : -1)
      var fys = fry + fdy
      if (fdx < w * 0.4 || fdx > w - 2 || fys < h * 0.06 || fys > h * 0.9) continue
      var fsz = Math.max(2, Math.round(px * (0.28 + rand() * 0.4)))
      var fcol = mix(sampleStops(pal.ridge, fclamp), [64, 48, 140], rand() * 0.45)
      if (rand() < 0.18) fcol = lighten(fcol, 0.22)
      var falloff = 1 - 0.35 * Math.min(1, Math.abs(fdy) / Math.max(1, fspan))
      scene.dither.push({
        x: Math.round(fdx), y: Math.round(fys), s: fsz, c: fcol,
        a: clamp((0.075 + rand() * 0.19) * falloff * vf * compactDim * rd * (fu < 0 ? 0.55 : 1) * rhythm, 0, 0.38)
      })
    }

    // layered cloud squares thickening the diagonal dune around the ridge
    var cloudCount = Math.round(clamp((w * h) / 2300 * Math.min(1.25, dN), 24, 340) * (lyt.compact ? 0.42 : 1))
    for (var qi = 0; qi < cloudCount; qi++) {
      var qu = -0.04 + rand() * 1.04
      var qc = clamp01(qu)
      var qx = x0 + qu * span + (rand() - 0.5) * px * 1.5
      var qry = ridgeYAt(qc) * h
      var qUp = rand() < 0.42
      var qSpan = qUp ? 0.13 * h : (0.12 + 0.26 * Math.pow(rand(), 1.2)) * h
      var qdy = (qUp ? -1 : 1) * Math.pow(rand(), 1.35) * qSpan
      var qy = qry + qdy
      if (qx < x0 + px || qx > w - 2 || qy < h * 0.05 || qy > h * 0.9) continue
      var qroll = rand()
      var qsz = qroll < 0.16 ? Math.min(px + 2, Math.round(px * 1.25))
        : qroll < 0.6 ? Math.max(2, Math.round(px * (0.45 + rand() * 0.32)))
          : px
      var qcol = sampleStops(pal.ridge, clamp01(qc + (rand() - 0.5) * 0.09))
      if (rand() < 0.5) qcol = lighten(qcol, rand() * 0.26)
      else qcol = mix(qcol, [58, 46, 136], rand() * 0.4)
      var qNear = 1 - 0.55 * Math.min(1, Math.abs(qdy) / Math.max(1, qSpan))
      var qa = clamp((0.1 + rand() * 0.24) * qNear * vf * compactDim * rd * clamp(qc * 8 + 0.16, 0, 1) * rhythm, 0, 0.46)
      var qxr = Math.round(qx - qsz / 2)
      var qyr = Math.round(qy - qsz / 2)
      scene.cloud.push({ x: qxr, y: qyr, s: qsz, c: qcol, a: qa, u: qc })
      if (rand() < 0.12) {
        scene.twinklers.push({
          cx: qxr + qsz * 0.5, cy: qyr + qsz * 0.5, s: qsz, c: qcol,
          a: 0.2 + rand() * 0.26, phase: rand() * TAU, freq: 0.7 + rand() * 1.7
        })
      }
    }

    // dune body blocks below the ridge
    var bx0 = Math.floor((x0 - px * 3) / lyt.stepMed) * lyt.stepMed
    for (var bx = bx0; bx < w; bx += lyt.stepMed) {
      var u = clamp01((bx + lyt.pxMed * 0.5 - x0) / span)
      var fadeIn = clamp((bx - x0 + px * 2.5) / (px * 7), 0, 1)
      if (fadeIn <= 0.01) continue
      var ry = ridgeYAt(u) * h
      var maxDepth = (0.06 + 0.4 * Math.pow(u, 1.1)) * h
      var startY = Math.floor((ry + px * 0.7) / lyt.stepMed) * lyt.stepMed
      for (var by = startY; by < ry + maxDepth; by += lyt.stepMed) {
        if (by < 0) continue
        var df = clamp01((by - ry) / Math.max(1, maxDepth))
        var prob = (0.82 - 0.18 * df) * Math.min(1.2, dN) * rd
        if (rand() > prob) continue
        var fade = Math.pow(1 - df, 1.35)
        var bc = mix([44, 38, 114], [104, 60, 184], clamp01(u + (rand() - 0.5) * 0.22))
        var bsz = rand() < 0.32 ? px : lyt.pxMed
        var ba = fade * (0.115 + 0.095 * u) * fadeIn * vf * compactDim * rhythm * (0.65 + rand() * 0.55)
        scene.body.push({ x: bx + Math.round((lyt.pxMed - bsz) / 2), y: by, s: bsz, c: bc, a: clamp(ba, 0, 0.38) })
      }
    }

    // ridge crest pixels (small crisp squares, stepped along the curve)
    var startX = Math.round(x0 / step) * step
    function addCrest(px0, py0, ru2, sz, alphaScale) {
      var hu = clamp01(ru2 + (rand() - 0.5) * 0.05)
      var col = sampleStops(pal.ridge, hu)
      var bright = 0.24 + rand() * 0.42 + (alphaScale > 1 ? 0.09 : 0)
      var leftFade = 0.72 + 0.28 * clamp(ru2 * 3, 0, 1)
      var a = clamp(bright, 0, 1) * vf * compactDim * leftFade * clamp(ru2 * 7 - 0.12, 0, 1) * rhythm * alphaScale
      col = lighten(col, 0.03 + rand() * 0.14 + (alphaScale > 1 ? 0.06 : 0))
      scene.crest.push({ x: px0, y: py0, s: sz, c: col, a: clamp(a, 0, 1), u: ru2 })
      if (rand() < 0.36) {
        scene.twinklers.push({
          cx: px0 + sz * 0.5, cy: py0 + sz * 0.5, s: sz, c: col,
          a: 0.24 + rand() * 0.3, phase: rand() * TAU, freq: 0.7 + rand() * 1.6
        })
      }
    }
    var crestRows = [-2, -1, 0, 1, 2]
    var crestProbs = [0.12, 0.34, 0.9, 0.44, 0.14]
    for (var x = startX; x < w - 1; x += step) {
      var ru = clamp01((x - x0) / span)
      var rry = ridgeYAt(ru) * h
      var baseRow = Math.round(rry / step)
      var edgeFade = clamp(ru * 6 - 0.1, 0, 1)
      for (var ki = 0; ki < crestRows.length; ki++) {
        var k = crestRows[ki]
        if (rand() > crestProbs[ki] * (0.55 + 0.45 * dN) * rd) continue
        var py = (baseRow + k) * step
        var sz = px
        var ox = 0
        var oy = 0
        var roll = rand()
        if (roll < 0.14) {
          sz = Math.min(px + 2, Math.round(px * 1.25))
          ox = -Math.round((sz - px) / 2)
          oy = -Math.round((sz - px) / 2)
        } else if (roll < 0.56) {
          sz = Math.max(3, Math.round(px * (rand() < 0.35 ? 0.5 : 0.68)))
          ox = Math.round((px - sz) / 2)
          oy = Math.round((px - sz) / 2)
        }
        if (Math.round(x + ox + sz) > w - 1) continue
        var kScale = k === 0 ? 1 : (Math.abs(k) === 1 ? 0.86 : 0.68)
        addCrest(x + ox, py + oy, ru, sz, kScale)
      }
      // half-step pixels fill gaps for a finer pixel staircase
      if (rand() < 0.64 * Math.min(1.1, dN) * rd) {
        var hx = x + Math.round(step * 0.5)
        if (hx + px < w) {
          var hu = clamp01((hx - x0) / span)
          var hRow = Math.round((ridgeYAt(hu) * h) / step)
          var hsz = Math.max(2, Math.round(px * (rand() < 0.5 ? 0.45 : 0.68)))
          addCrest(hx + Math.round((px - hsz) / 2), (hRow + (rand() < 0.5 ? 1 : 0)) * step + Math.round((px - hsz) / 2), hu, hsz, 0.78)
        }
      }
      // speckle dither pixels scattered along the crest edge
      if (rand() < 0.72 * Math.min(1.1, dN) * rd) {
        var sx2 = x + Math.round((rand() - 0.5) * step)
        var su = clamp01((sx2 - x0) / span)
        var srow = baseRow + (rand() < 0.5 ? -1 : 1) * (2 + Math.floor(rand() * 2))
        var sy2 = srow * step + Math.round(rand() * px * 0.6)
        var ssz2 = Math.max(2, Math.round(px * (0.25 + rand() * 0.35)))
        var scol2 = mix(sampleStops(pal.ridge, su), [64, 48, 138], rand() * 0.4)
        if (sx2 > x0 + px && sx2 < w - ssz2 && sy2 > 0 && sy2 < h - ssz2) {
          scene.dither.push({
            x: sx2, y: sy2, s: ssz2, c: scol2,
            a: clamp((0.09 + rand() * 0.18) * vf * compactDim * clamp(su * 6, 0, 1) * rhythm, 0, 0.34)
          })
        }
      }
      // secondary ripple lines under the crest
      if (rand() < 0.5 * Math.min(1.1, dN) * rd) {
        var secRow = baseRow + 3 + Math.floor(rand() * 3)
        var ssz = Math.max(2, Math.round(px * (rand() < 0.4 ? 0.5 : 0.68)))
        scene.secondary.push({
          x: x + Math.round((px - ssz) * 0.5), y: secRow * step + Math.round((px - ssz) * 0.5), s: ssz,
          c: sampleStops(pal.ridge, ru),
          a: (0.075 + rand() * 0.12) * vf * compactDim * edgeFade
        })
      }
    }

    // bright ridge glint squares (animated in fx layer)
    var glintUs = [0.05, 0.12, 0.19, 0.27, 0.34, 0.42, 0.5, 0.58, 0.66, 0.73, 0.8, 0.86, 0.91, 0.95, 0.98]
    for (var gi = 0; gi < glintUs.length; gi++) {
      if (rand() > 0.85 * Math.min(1.3, dN)) continue
      var gu = clamp(glintUs[gi] + (rand() - 0.5) * 0.03, 0.01, 0.99)
      var gx = x0 + gu * span
      var gy = ridgeYAt(gu) * h
      var above = rand() < 0.5 ? -(rand() * 2.4 + 0.6) * px : (rand() - 0.2) * px
      var gs = Math.max(2, Math.round(px * (1.0 + rand() * 0.6)))
      scene.glints.push({
        cx: gx, cy: gy + above, s: gs, c: mix(sampleStops(pal.ridge, gu), [240, 200, 255], 0.4),
        phase: rand() * TAU, freq: 0.9 + rand() * 1.8,
        base: 0.55 + rand() * 0.34, glowR: gs * (3.2 + rand() * 1.7)
      })
    }

    // floating pixels that drift/aggregate around the ridge
    var drifterCount = Math.round(clamp(20 * Math.min(1.25, dN) * (lyt.compact ? 0.65 : 1), 5, 32))
    for (var j = 0; j < drifterCount; j++) {
      var du = 0.03 + rand() * 0.94
      var dx0 = x0 + du * span
      var dy0 = ridgeYAt(du) * h + (rand() - 0.35) * px * 3.6
      scene.drifters.push({
        bx: dx0, by: dy0, s: Math.max(2, Math.round(px * (0.5 + rand() * 0.45))),
        c: mix(sampleStops(pal.ridge, du), [224, 176, 250], 0.3 + rand() * 0.22),
        ax: px * (1.1 + rand() * 2.3), ay: px * (0.7 + rand() * 1.6),
        f: 0.42 + rand() * 0.85, ph: rand() * TAU, ph2: rand() * TAU,
        a: 0.28 + rand() * 0.36
      })
    }

    // corner pixel clusters
    var pattern = [[1, 0, 0.92], [2, 0, 0.76], [0, 1, 0.56], [0, 2, 0.88]]
    var cornersDef = [
      ['tl', 1, 1, pal.cornerLeft],
      ['bl', 1, -1, pal.cornerLeft],
      ['tr', -1, 1, pal.cornerRight],
      ['br', -1, -1, pal.cornerRight]
    ]
    for (var ci = 0; ci < cornersDef.length; ci++) {
      var def = cornersDef[ci]
      for (var pi = 0; pi < pattern.length; pi++) {
        var off = pattern[pi]
        var sx = def[1] > 0 ? lyt.pad + off[0] * lyt.cornerPitch : w - lyt.pad - lyt.cornerSq - off[0] * lyt.cornerPitch
        var sy = def[2] > 0 ? lyt.pad + off[1] * lyt.cornerPitch : h - lyt.pad - lyt.cornerSq - off[1] * lyt.cornerPitch
        scene.corners.push({
          x: Math.round(sx), y: Math.round(sy), s: lyt.cornerSq, c: def[3], a: off[2],
          side: def[0], phase: rand() * TAU, freq: 0.75 + rand() * 0.9
        })
      }
    }

    // plus-shaped pixel sparkles
    var mainArm = clamp(Math.round((0.046 * h) / px), 2, 4)
    var mainCx = Math.round(w * 0.725)
    var mainCy = Math.round(h * (lyt.compact ? 0.28 : 0.335))
    scene.sparkles.push({
      cx: mainCx, cy: mainCy, unit: px * (lyt.compact ? 0.72 : 0.82), arm: mainArm,
      phase: 0.6, freq: 1.15, big: true
    })
    scene.sparkles.push({
      cx: Math.round(mainCx + w * 0.03), cy: Math.round(mainCy - h * 0.075),
      unit: Math.max(2, Math.round(px * 0.45)), arm: lyt.compact ? 1 : 2,
      phase: 2.1, freq: 1.55, big: false
    })

    // scattered micro glints
    var microDefs = [
      [0.635, 0.585, 0.45, 'dot'],
      [0.675, 0.555, 0.6, 'dot'],
      [0.715, 0.535, 0.75, 'dot'],
      [0.752, 0.512, 0.65, 'dot'],
      [0.79, 0.492, 0.72, 'plus'],
      [0.862, 0.442, 0.95, 'glint'],
      [0.905, 0.36, 0.55, 'dot'],
      [0.602, 0.642, 0.4, 'dot'],
      [0.834, 0.295, 0.52, 'plus'],
      [0.93, 0.55, 0.62, 'dot'],
      [0.955, 0.245, 0.58, 'dot'],
      [0.885, 0.27, 0.42, 'dot']
    ]
    for (var mi = 0; mi < microDefs.length; mi++) {
      var md = microDefs[mi]
      if (rand() > 0.86 + 0.14 * Math.min(1.2, dN)) continue
      var mx = md[0] * w
      var my = md[1] * h
      // keep micro glints out of the compact text row area on the left
      if (lyt.compact && mx < w * 0.64) continue
      scene.micro.push({
        cx: mx, cy: my, s: Math.max(2, Math.round(px * md[2] * 1.35)), kind: md[3],
        c: mix(sampleStops(pal.ridge, clamp01((md[0] - x0) / span)), [226, 178, 250], 0.3),
        phase: rand() * TAU, freq: 0.85 + rand() * 2.2, base: 0.54 + rand() * 0.32
      })
    }

    return scene
  }

  // ---- canvas primitives ---------------------------------------------------

  function softGlow(ctx, x, y, radius, color, alpha) {
    if (!(radius > 0) || alpha <= 0.001) return
    var g = ctx.createRadialGradient(x, y, 0, x, y, radius)
    g.addColorStop(0, rgba(color, alpha))
    g.addColorStop(0.45, rgba(color, alpha * 0.45))
    g.addColorStop(1, rgba(color, 0))
    ctx.fillStyle = g
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2))
    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.lineTo(x + w - r, y)
    ctx.quadraticCurveTo(x + w, y, x + w, y + r)
    ctx.lineTo(x + w, y + h - r)
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
    ctx.lineTo(x + r, y + h)
    ctx.quadraticCurveTo(x, y + h, x, y + h - r)
    ctx.lineTo(x, y + r)
    ctx.quadraticCurveTo(x, y, x + r, y)
    ctx.closePath()
  }

  function makeRimGradient(ctx, w, stops) {
    var g = ctx.createLinearGradient(0, 0, w, 0)
    for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1])
    return g
  }

  function drawRim(ctx, lyt, o, pal, vf, gf) {
    var w = lyt.w
    var h = lyt.h
    var r = lyt.r
    var core = lyt.borderW
    var inset = Math.max(core * 0.5, 0.75)
    var gScale = lyt.glowScale
    var gGlow = makeRimGradient(ctx, w, cssStops(pal.rim))
    var gCore = makeRimGradient(ctx, w, cssStops(pal.rimCore))
    var gHot = makeRimGradient(ctx, w, cssStops(pal.rimHot))

    ctx.lineJoin = 'round'

    function strokeRing(ins, width, style, alpha) {
      ctx.globalAlpha = clamp(alpha, 0, 1)
      ctx.strokeStyle = style
      ctx.lineWidth = width
      roundRectPath(ctx, ins, ins, Math.max(1, w - ins * 2), Math.max(1, h - ins * 2), Math.max(0, r - ins))
      ctx.stroke()
    }

    var layers = [
      [36, 0.05], [27, 0.065], [20, 0.088], [14, 0.12],
      [9.5, 0.17], [6, 0.235], [3.8, 0.34]
    ]
    for (var i = 0; i < layers.length; i++) {
      strokeRing(inset, Math.max(1.2, layers[i][0] * gScale), gGlow, layers[i][1] * gf * vf)
    }
    strokeRing(inset, core * 1.12, gCore, 1)
    strokeRing(inset + Math.min(0.5, core * 0.2), Math.max(0.9, core * 0.42), gHot, 0.95 * clamp(0.6 + 0.4 * gf, 0, 1))
    ctx.globalAlpha = 1
  }

  function drawBackground(ctx, lyt, o, pal, scene, vf, gf) {
    var w = lyt.w
    var h = lyt.h
    var px = lyt.px

    ctx.globalAlpha = 1
    ctx.fillStyle = '#05060e'
    ctx.fillRect(0, 0, w, h)

    var base = ctx.createLinearGradient(0, 0, w, 0)
    base.addColorStop(0, '#091120')
    base.addColorStop(0.34, '#0a0f1d')
    base.addColorStop(0.62, '#0d0b1b')
    base.addColorStop(0.84, '#120b22')
    base.addColorStop(1, '#150c26')
    ctx.fillStyle = base
    ctx.fillRect(0, 0, w, h)

    // glass depth washes
    softGlow(ctx, w * 0.15, h * 0.45, w * 0.62, [34, 76, 152], 0.17 * vf)
    softGlow(ctx, w * 0.86, h * 0.25, w * 0.5, [92, 42, 152], 0.13 * vf)
    softGlow(ctx, w * 0.7, h * 0.42, w * 0.3, [138, 68, 212], 0.06 * vf)
    softGlow(ctx, w * 0.96, h * 0.86, w * 0.36, [164, 78, 236], 0.1 * vf)
    softGlow(ctx, w * 0.3, h * 0.95, w * 0.45, [20, 46, 98], 0.12 * vf)
    softGlow(ctx, w * 0.02, h * 0.1, w * 0.2, pal.cyan, 0.055 * vf)
    softGlow(ctx, w * 0.99, h * 0.08, w * 0.22, pal.pink, 0.07 * vf)

    if (o.theme === 'light') {
      ctx.fillStyle = 'rgba(255,255,255,0.06)'
      ctx.fillRect(0, 0, w, h)
    }

    // faint block matrix
    for (var i = 0; i < scene.cubes.length; i++) {
      var cu = scene.cubes[i]
      ctx.fillStyle = rgba(cu.c, cu.a)
      ctx.fillRect(cu.x, cu.y, cu.s, cu.s)
    }
    // fine dither cloud
    for (var f = 0; f < scene.dither.length; f++) {
      var fd = scene.dither[f]
      ctx.fillStyle = rgba(fd.c, fd.a)
      ctx.fillRect(fd.x, fd.y, fd.s, fd.s)
    }
    // dot-matrix field
    for (var d = 0; d < scene.dots.length; d++) {
      var dt = scene.dots[d]
      ctx.fillStyle = rgba(dt.c, dt.a)
      ctx.fillRect(dt.x, dt.y, dt.s, dt.s)
    }
    // layered cloud squares
    for (var q = 0; q < scene.cloud.length; q++) {
      var qd = scene.cloud[q]
      ctx.fillStyle = rgba(qd.c, qd.a)
      ctx.fillRect(qd.x, qd.y, qd.s, qd.s)
    }
    // dune body
    for (var b = 0; b < scene.body.length; b++) {
      var bd = scene.body[b]
      ctx.fillStyle = rgba(bd.c, bd.a)
      ctx.fillRect(bd.x, bd.y, bd.s, bd.s)
    }

    // luminous haze halo along the ridge and dune
    var span = Math.max(1, w - lyt.x0)
    softGlow(ctx, lyt.x0 + span * 0.55, h * 0.62, span * 0.55, [140, 76, 224], 0.08 * gf * vf)
    softGlow(ctx, lyt.x0 + span * 0.08, h * 0.68, px * 10, pal.cyan, 0.05 * gf * vf)
    softGlow(ctx, lyt.x0 + span * 0.92, h * 0.42, px * 11, pal.pink, 0.06 * gf * vf)
    for (var gu = 0; gu <= 1.001; gu += 0.035) {
      var gx = lyt.x0 + gu * span
      var gy = ridgeYAt(gu) * h + px * 0.5
      softGlow(ctx, gx, gy, px * 4.6, sampleStops(pal.ridge, clamp01(gu + 0.04)), 0.042 * gf * vf)
    }

    // secondary ripple pixels
    for (var s = 0; s < scene.secondary.length; s++) {
      var sc = scene.secondary[s]
      ctx.fillStyle = rgba(sc.c, sc.a)
      ctx.fillRect(sc.x, sc.y, sc.s, sc.s)
    }
    // crest pixels
    for (var c = 0; c < scene.crest.length; c++) {
      var cr = scene.crest[c]
      ctx.fillStyle = rgba(cr.c, cr.a)
      ctx.fillRect(cr.x, cr.y, cr.s, cr.s)
    }

    // corner pixel clusters
    for (var k = 0; k < scene.corners.length; k++) {
      var co = scene.corners[k]
      var half = co.s * 0.5
      softGlow(ctx, co.x + half, co.y + half, co.s * 2.4, co.c, 0.3 * co.a * gf * vf)
      var ca = clamp(co.a * vf * 1.05, 0, 1)
      ctx.fillStyle = rgba(co.c, ca)
      ctx.fillRect(co.x, co.y, co.s, co.s)
      var cs = Math.max(2, Math.round(co.s * 0.4))
      ctx.fillStyle = rgba(lighten(co.c, 0.35), 0.4 * ca)
      ctx.fillRect(co.x + Math.round((co.s - cs) / 2), co.y + Math.round((co.s - cs) / 2), cs, cs)
    }

    // neon rim
    drawRim(ctx, lyt, o, pal, vf, gf)

    // optional pixel decoration glyph
    if (o.tuning.pixelNeonDecoration !== 'none') {
      var glyphs = {
        star: ['00100', '01110', '11111', '01110', '00100'],
        cat: ['0100010', '0110110', '1111111', '1101011', '1111111', '0101010'],
        planet: ['0011100', '0111110', '1110111', '1101110', '0111110', '0011100']
      }
      var glyph = glyphs[o.tuning.pixelNeonDecoration]
      if (glyph) {
        var gu2 = Math.max(2, Math.round(px * 0.55))
        var rows = glyph.length
        var cols = glyph[0].length
        var ox = Math.round(w * 0.86 - (cols * gu2) / 2)
        var oy = Math.round(h * 0.12 - (rows * gu2) / 2)
        if (lyt.compact) { ox = Math.round(w * 0.52); oy = Math.round(h * 0.1) }
        for (var ry2 = 0; ry2 < rows; ry2++) {
          for (var rx2 = 0; rx2 < cols; rx2++) {
            if (glyph[ry2].charAt(rx2) !== '1') continue
            softGlow(ctx, ox + rx2 * gu2 + gu2 / 2, oy + ry2 * gu2 + gu2 / 2, gu2 * 2.2, pal.cornerRight, 0.22 * gf * vf)
            ctx.fillStyle = rgba(lighten(pal.cornerRight, 0.35), clamp(0.85 * vf, 0, 1))
            ctx.fillRect(ox + rx2 * gu2, oy + ry2 * gu2, gu2, gu2)
          }
        }
      }
    }
  }

  function drawSparkle(ctx, sp, t, cad, vf, gf) {
    var s1 = Math.sin(t * sp.freq * cad + sp.phase)
    var pulse = 0.68 + 0.32 * Math.pow(0.5 + 0.5 * s1, 1.4)
    var flash = Math.pow(Math.max(0, Math.sin(t * sp.freq * 0.42 * cad + sp.phase * 2.3)), 10) * 0.3
    var k = clamp(pulse + flash, 0.44, 1.25)
    var cx = sp.cx
    var cy = sp.cy
    var u = sp.unit
    var arm = sp.arm
    var thick = Math.max(2, Math.round(u * 1.12))

    softGlow(ctx, cx, cy, u * (arm + 1.8) * 1.15, [184, 112, 255], 0.22 * gf * vf * k)
    softGlow(ctx, cx, cy, u * (arm * 0.6 + 1.1) * 0.85, [246, 208, 255], 0.3 * gf * vf * k)

    var cell = Math.ceil(u * (0.92 + 0.06 * s1))
    for (var i = -arm; i <= arm; i++) {
      var d = Math.abs(i) / Math.max(1, arm)
      var col = mix([252, 240, 255], [204, 140, 255], clamp(Math.pow(d, 1.05), 0, 1))
      var a = clamp((1 - 0.4 * d) * vf * (0.85 + 0.15 * k), 0, 1)
      var t2 = Math.max(2, Math.round(thick * (1 - 0.28 * d)))
      var y0 = Math.round(cy + i * u - cell / 2)
      var x0 = Math.round(cx + i * u - cell / 2)
      ctx.fillStyle = rgba(col, a)
      // vertical bar cells
      ctx.fillRect(Math.round(cx - t2 / 2), y0, t2, cell + 1)
      // horizontal bar cells
      ctx.fillRect(x0, Math.round(cy - t2 / 2), cell + 1, t2)
    }
    // bright center core + inner white cross
    var cs = Math.max(2, Math.round(u * 1.45))
    ctx.fillStyle = rgba([255, 240, 255], clamp(0.72 * vf * (0.7 + 0.3 * k), 0, 1))
    ctx.fillRect(Math.round(cx - cs / 2), Math.round(cy - cs / 2), cs, cs)
    ctx.fillStyle = rgba([255, 252, 255], clamp(0.9 * vf * k, 0, 1))
    var hw = Math.max(2, Math.round(u * 0.62))
    ctx.fillRect(Math.round(cx - hw / 2), Math.round(cy - hw / 2), hw, hw)

    // corner pixel bloom around the center
    var bs = Math.max(2, Math.round(u * 0.46))
    var off = Math.max(2, Math.round(u * Math.max(1.2, arm * 0.58)))
    ctx.fillStyle = rgba([222, 162, 255], clamp(0.28 * vf * k, 0, 1))
    ctx.fillRect(Math.round(cx - off - bs / 2), Math.round(cy - off - bs / 2), bs, bs)
    ctx.fillRect(Math.round(cx + off - bs / 2), Math.round(cy - off - bs / 2), bs, bs)
    ctx.fillRect(Math.round(cx - off - bs / 2), Math.round(cy + off - bs / 2), bs, bs)
    ctx.fillRect(Math.round(cx + off - bs / 2), Math.round(cy + off - bs / 2), bs, bs)
  }

  function renderFx(ctx, t, dpr, lyt, o, pal, scene, pointer, vf, gf) {
    var w = lyt.w
    var h = lyt.h
    var cad = flickerRate(o)
    if (ctx.setTransform) ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.globalAlpha = 1
    ctx.clearRect(0, 0, w, h)

    if (pointer && pointer.active) {
      softGlow(ctx, pointer.x * w, pointer.y * h, Math.max(w, h) * 0.34, [130, 190, 255], 0.07 * gf * vf)
      softGlow(ctx, pointer.x * w, pointer.y * h, Math.max(w, h) * 0.16, [235, 160, 255], 0.06 * gf * vf)
    }

    // travelling shimmer band along the crest
    var sweep = ((t * 0.22 * Math.max(0.25, cad)) % 1.6) - 0.3
    for (var i = 0; i < scene.crest.length; i++) {
      var cr = scene.crest[i]
      var du = cr.u - sweep
      if (du > -0.13 && du < 0.13) {
        var sa = Math.exp(-(du * du) / (2 * 0.055 * 0.055)) * 0.42 * vf
        if (sa > 0.02) {
          ctx.fillStyle = rgba(lighten(cr.c, 0.55), sa)
          ctx.fillRect(cr.x, cr.y, cr.s, cr.s)
        }
      }
    }

    // twinkling crest pixels
    for (var ti = 0; ti < scene.twinklers.length; ti++) {
      var tw = scene.twinklers[ti]
      var pulse = Math.pow(0.5 + 0.5 * Math.sin(t * tw.freq * cad + tw.phase), 2.5)
      if (pulse < 0.05) continue
      var ta = clamp(tw.a * pulse * vf, 0, 1)
      ctx.fillStyle = rgba(lighten(tw.c, 0.55), ta)
      ctx.fillRect(Math.round(tw.cx - tw.s / 2), Math.round(tw.cy - tw.s / 2), tw.s, tw.s)
    }

    // drifting pixels (aggregate / spread / disperse)
    for (var di = 0; di < scene.drifters.length; di++) {
      var dr = scene.drifters[di]
      var px2 = dr.bx + Math.sin(t * dr.f * cad + dr.ph) * dr.ax
      var py2 = dr.by + Math.cos(t * dr.f * 0.83 * cad + dr.ph * 1.37) * dr.ay
      var da = dr.a * (0.22 + 0.78 * Math.pow(0.5 + 0.5 * Math.sin(t * dr.f * 0.7 * cad + dr.ph2), 1.8)) * vf
      if (da < 0.03) continue
      ctx.fillStyle = rgba(dr.c, clamp(da, 0, 1))
      ctx.fillRect(Math.round(px2 - dr.s / 2), Math.round(py2 - dr.s / 2), dr.s, dr.s)
    }

    // ridge glints
    for (var gi = 0; gi < scene.glints.length; gi++) {
      var gl = scene.glints[gi]
      var gt = 0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(t * gl.freq * cad + gl.phase), 1.6)
      var ga = gl.base * gt * vf
      softGlow(ctx, gl.cx, gl.cy, gl.glowR * (0.8 + 0.4 * gf), lighten(gl.c, 0.18), 0.28 * gf * ga)
      var gx = Math.round(gl.cx - gl.s / 2)
      var gy = Math.round(gl.cy - gl.s / 2)
      ctx.fillStyle = rgba(lighten(gl.c, 0.15), clamp(ga + 0.12, 0, 1))
      ctx.fillRect(gx, gy, gl.s, gl.s)
      var gcore = Math.max(1, Math.round(gl.s * 0.45))
      ctx.fillStyle = rgba([255, 240, 255], clamp(ga * 0.7, 0, 1))
      ctx.fillRect(gx + Math.round((gl.s - gcore) / 2), gy + Math.round((gl.s - gcore) / 2), gcore, gcore)
    }

    // micro glints
    for (var mi = 0; mi < scene.micro.length; mi++) {
      var mc = scene.micro[mi]
      var mt = 0.42 + 0.58 * Math.pow(0.5 + 0.5 * Math.sin(t * mc.freq * cad + mc.phase), 1.8)
      var ma = mc.base * mt * vf
      var ms = mc.s
      softGlow(ctx, mc.cx, mc.cy, ms * (mc.kind === 'glint' ? 4.2 : 3.0), lighten(mc.c, 0.2), 0.26 * gf * ma)
      var col = lighten(mc.c, 0.28)
      ctx.fillStyle = rgba(col, clamp(ma + 0.08, 0, 1))
      if (mc.kind === 'plus') {
        var armLen = Math.max(2, Math.round(ms * 1.55))
        var armW = Math.max(1, Math.round(ms * 0.45))
        ctx.fillRect(Math.round(mc.cx - armLen / 2), Math.round(mc.cy - armW / 2), armLen, armW)
        ctx.fillRect(Math.round(mc.cx - armW / 2), Math.round(mc.cy - armLen / 2), armW, armLen)
        ctx.fillStyle = rgba([255, 240, 255], clamp(ma * 0.9, 0, 1))
        ctx.fillRect(Math.round(mc.cx - ms / 2), Math.round(mc.cy - ms / 2), ms, ms)
      } else {
        var ss = Math.max(2, Math.round(ms))
        ctx.fillRect(Math.round(mc.cx - ss / 2), Math.round(mc.cy - ss / 2), ss, ss)
        if (mc.kind === 'glint') {
          var ic = Math.max(1, Math.round(ss * 0.45))
          ctx.fillStyle = rgba([255, 242, 255], clamp(ma * 0.8, 0, 1))
          ctx.fillRect(Math.round(mc.cx - ic / 2), Math.round(mc.cy - ic / 2), ic, ic)
        }
      }
    }

    // corner squares twinkle boost
    for (var ci = 0; ci < scene.corners.length; ci++) {
      var co = scene.corners[ci]
      var ct = Math.pow(0.5 + 0.5 * Math.sin(t * co.freq * cad + co.phase), 2)
      if (ct < 0.04) continue
      ctx.fillStyle = rgba(lighten(co.c, 0.65), clamp(ct * co.a * 0.42 * vf, 0, 1))
      ctx.fillRect(co.x, co.y, co.s, co.s)
    }

    // plus sparkles
    for (var si = 0; si < scene.sparkles.length; si++) {
      drawSparkle(ctx, scene.sparkles[si], t, cad, vf, gf)
    }
    ctx.globalAlpha = 1
  }

  // ---- controller ----------------------------------------------------------

  function create(container, options) {
    var doc = root.document
    var disposed = false
    var opts = normalizeOptions(options, DEFAULTS)
    var raw = options && typeof options === 'object' ? options : {}
    var systemReduced = false
    var mq = null
    var mqHandler = null
    var ro = null
    var resizeHandler = null
    var rafId = 0
    var lastTs = 0
    var lastDrawTs = 0
    var sceneTime = 0
    var animating = false
    var pointer = { active: false, x: 0.5, y: 0.5 }
    var lyt = null
    var scene = null
    var pal = null
    var dpr = 1
    var layer = null
    var bgCanvas = null
    var fxCanvas = null
    var bgCtx = null
    var fxCtx = null

    function measure() {
      var w = opts.width
      var h = opts.height
      var r = opts.radius
      if (container && typeof container.getBoundingClientRect === 'function') {
        var rect = container.getBoundingClientRect()
        if (rect && rect.width > 1) w = rect.width
        if (rect && rect.height > 1) h = rect.height
      }
      if (root.getComputedStyle && container) {
        try {
          var cs = root.getComputedStyle(container)
          if (cs) {
            var rad = parseFloat(cs.borderTopLeftRadius)
            if (isFinite(rad) && rad >= 0) r = rad
          }
        } catch (e) {}
      }
      if (!(w > 1)) w = opts.width > 1 ? opts.width : 736
      if (!(h > 1)) h = opts.height > 1 ? opts.height : 95
      return { w: w, h: h, r: Math.min(r, Math.min(w, h) / 2) }
    }

    function sizeCanvas(canvas, w, h) {
      if (!canvas) return
      var cw = Math.max(1, Math.round(w * dpr))
      var ch = Math.max(1, Math.round(h * dpr))
      if (canvas.width !== cw) canvas.width = cw
      if (canvas.height !== ch) canvas.height = ch
    }

    function rebuild() {
      if (disposed) return
      var m = measure()
      dpr = Math.min(2, Math.max(1, num(root.devicePixelRatio, 1)))
      lyt = computeLayout(m.w, m.h, m.r, opts)
      pal = buildPalette(opts)
      scene = buildScene(lyt, opts, pal)
      sizeCanvas(bgCanvas, m.w, m.h)
      sizeCanvas(fxCanvas, m.w, m.h)
      var vf = visibility(opts)
      var gf = glowFactor(opts)
      if (bgCtx) {
        if (bgCtx.setTransform) bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
        bgCtx.globalAlpha = 1
        drawBackground(bgCtx, lyt, opts, pal, scene, vf, gf)
      }
      if (fxCtx) renderFx(fxCtx, sceneTime, dpr, lyt, opts, pal, scene, pointer, vf, gf)
      if (layer && layer.style) {
        layer.style.boxShadow = '0 0 ' + Math.round(10 + 14 * gf) + 'px rgba(84,228,255,' + (0.17 * vf).toFixed(3) + '), 0 0 ' + Math.round(24 + 34 * gf) + 'px rgba(198,92,255,' + (0.24 * vf).toFixed(3) + ')'
      }
    }

    function redrawFx() {
      if (disposed || !fxCtx || !lyt) return
      renderFx(fxCtx, sceneTime, dpr, lyt, opts, pal, scene, pointer, visibility(opts), glowFactor(opts))
    }

    function shouldAnimate() {
      return !disposed && opts.motion && !opts.reducedMotion && !systemReduced &&
        opts.speed > 0 && opts.tuning.pixelNeonFlicker > 0
    }

    function tick(ts) {
      rafId = 0
      if (disposed) return
      if (!shouldAnimate()) {
        animating = false
        redrawFx()
        return
      }
      var now = typeof ts === 'number' && isFinite(ts) ? ts : (root.performance && root.performance.now ? root.performance.now() : Date.now())
      if (lastTs > 0) {
        var dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000))
        sceneTime += dt * animRate(opts)
      } else {
        lastTs = now - 16
      }
      lastTs = now
      if (now - lastDrawTs >= 16) {
        lastDrawTs = now
        redrawFx()
      }
      rafId = root.requestAnimationFrame(tick)
      animating = true
    }

    function startLoop() {
      stopLoop()
      if (!shouldAnimate()) {
        animating = false
        redrawFx()
        return
      }
      animating = true
      lastTs = 0
      lastDrawTs = 0
      if (typeof root.requestAnimationFrame === 'function') {
        rafId = root.requestAnimationFrame(tick)
      } else {
        animating = false
      }
    }

    function stopLoop() {
      if (rafId && typeof root.cancelAnimationFrame === 'function') {
        try { root.cancelAnimationFrame(rafId) } catch (e) {}
      }
      rafId = 0
      animating = false
    }

    function onResize() {
      if (disposed) return
      rebuild()
      if (shouldAnimate() && !rafId) startLoop()
    }

    function buildDom() {
      layer = doc.createElement('div')
      layer.className = 'orac-v2-layer'
      layer.setAttribute('data-material', SKIN_ID)
      layer.setAttribute('aria-hidden', 'true')
      layer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:0;overflow:hidden;border-radius:inherit;'
      if (layer.style.setProperty) {
        layer.style.setProperty('position', 'absolute')
        layer.style.setProperty('inset', '0')
        layer.style.setProperty('pointer-events', 'none')
        layer.style.setProperty('z-index', '0')
        layer.style.setProperty('overflow', 'hidden')
        layer.style.setProperty('border-radius', 'inherit')
      }
      bgCanvas = doc.createElement('canvas')
      bgCanvas.className = 'orac-v2-pixel-bg'
      bgCanvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;pointer-events:none;'
      fxCanvas = doc.createElement('canvas')
      fxCanvas.className = 'orac-v2-pixel-fx'
      fxCanvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;pointer-events:none;'
      if (bgCanvas.setAttribute) bgCanvas.setAttribute('aria-hidden', 'true')
      if (fxCanvas.setAttribute) fxCanvas.setAttribute('aria-hidden', 'true')
      layer.appendChild(bgCanvas)
      layer.appendChild(fxCanvas)
      if (container) {
        if (container.insertBefore && container.firstChild) container.insertBefore(layer, container.firstChild)
        else if (container.insertBefore) container.insertBefore(layer, null)
        else if (container.appendChild) container.appendChild(layer)
      }
      bgCtx = bgCanvas.getContext ? bgCanvas.getContext('2d') : null
      fxCtx = fxCanvas.getContext ? fxCanvas.getContext('2d') : null
    }

    buildDom()

    function refreshMotion() {
      if (disposed) return
      if (shouldAnimate()) startLoop()
      else {
        stopLoop()
        redrawFx()
      }
    }

    if (root.matchMedia) {
      try {
        mq = root.matchMedia('(prefers-reduced-motion: reduce)')
        if (mq) {
          systemReduced = Boolean(mq.matches)
          mqHandler = function (e) {
            systemReduced = Boolean(e && e.matches)
            refreshMotion()
          }
          if (mq.addEventListener) mq.addEventListener('change', mqHandler)
          else if (mq.addListener) mq.addListener(mqHandler)
        }
      } catch (e) {
        mq = null
      }
    }

    if (root.ResizeObserver) {
      try {
        ro = new root.ResizeObserver(function () { onResize() })
        ro.observe(container)
      } catch (e) {
        ro = null
      }
    }
    if (root.addEventListener) {
      resizeHandler = function () { onResize() }
      root.addEventListener('resize', resizeHandler)
    }

    rebuild()
    refreshMotion()

    return {
      update: function (next) {
        if (disposed) return
        if (next && typeof next === 'object') {
          var merged = {}
          for (var key in raw) merged[key] = raw[key]
          for (var k2 in next) merged[k2] = next[k2]
          if (raw.colors || next.colors) {
            merged.colors = {}
            if (raw.colors) for (var ck in raw.colors) merged.colors[ck] = raw.colors[ck]
            if (next.colors && typeof next.colors === 'object') for (var ck2 in next.colors) merged.colors[ck2] = next.colors[ck2]
          }
          if (raw.tuning || next.tuning) {
            merged.tuning = {}
            if (raw.tuning) for (var tk in raw.tuning) merged.tuning[tk] = raw.tuning[tk]
            if (next.tuning && typeof next.tuning === 'object') for (var tk2 in next.tuning) merged.tuning[tk2] = next.tuning[tk2]
          }
          raw = merged
          opts = normalizeOptions(raw, opts)
        }
        rebuild()
        refreshMotion()
      },
      setPointer: function (nx, ny) {
        if (disposed) return
        var x = clamp01(num(nx, 0.5))
        var y = clamp01(num(ny, 0.5))
        pointer.active = true
        pointer.x = x
        pointer.y = y
        if (!animating) redrawFx()
      },
      clearPointer: function () {
        if (disposed) return
        pointer.active = false
        pointer.x = 0.5
        pointer.y = 0.5
        if (!animating) redrawFx()
      },
      resize: function () {
        if (disposed) return
        rebuild()
      },
      dispose: function () {
        if (disposed) return
        disposed = true
        stopLoop()
        if (ro) {
          try { ro.disconnect() } catch (e) {}
          ro = null
        }
        if (mq && mqHandler) {
          try {
            if (mq.removeEventListener) mq.removeEventListener('change', mqHandler)
            else if (mq.removeListener) mq.removeListener(mqHandler)
          } catch (e) {}
        }
        mq = null
        mqHandler = null
        if (resizeHandler && root.removeEventListener) {
          try { root.removeEventListener('resize', resizeHandler) } catch (e) {}
        }
        resizeHandler = null
        if (layer && layer.parentNode && layer.parentNode.removeChild) {
          try { layer.parentNode.removeChild(layer) } catch (e) {}
        }
        layer = null
        bgCanvas = null
        fxCanvas = null
        bgCtx = null
        fxCtx = null
        scene = null
        lyt = null
      },
      diagnostics: function () {
        return {
          skin: SKIN_ID,
          webgl: false,
          layers: ['background', 'pixel-matrix', 'pixel-wave', 'rim', 'sparkles'],
          animated: Boolean(animating && !disposed),
          disposed: disposed,
          size: lyt ? { width: lyt.w, height: lyt.h } : null,
          counts: scene ? {
            crest: scene.crest.length,
            body: scene.body.length,
            corners: scene.corners.length,
            sparkles: scene.sparkles.length,
            glints: scene.glints.length
          } : null,
          options: opts
        }
      }
    }
  }

  var material = {
    id: SKIN_ID,
    version: 2,
    defaults: DEFAULTS,
    normalizeOptions: normalizeOptions,
    create: create
  }

  root.OrcaSkinV2Materials = root.OrcaSkinV2Materials || {}
  root.OrcaSkinV2Materials[material.id] = material
})(typeof window !== 'undefined' ? window : globalThis)
