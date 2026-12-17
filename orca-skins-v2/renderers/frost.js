;(function (root) {
  'use strict'

  var SKIN_ID = 'frosted-crystal'
  var VERSION = 2

  var PLACEMENTS = [
    'diagonal',
    'four-corners',
    'top-left',
    'top-right',
    'bottom-left',
    'bottom-right',
    'top',
    'bottom',
    'free'
  ]
  var MODES = ['static', 'grow', 'shimmer']
  var NOISE_SIZE = 160

  var TUNING_DEFAULTS = {
    crystalDensity: 55,
    crystalOpacity: 62,
    crystalReach: 52,
    crystalGrain: 45,
    crystalComplexity: 58,
    crystalPlacement: 'diagonal',
    crystalMode: 'static',
    crystalSize: 50,
    crystalRefraction: 55
  }

  var DEFAULTS = {
    skin: SKIN_ID,
    theme: 'dark',
    motion: true,
    reducedMotion: false,
    strength: 0.6,
    speed: 0.35,
    density: 0.55,
    glow: 0.45,
    colors: { primary: '#bfe4f2', secondary: '#8b7cf6' },
    width: 736,
    height: 95,
    radius: 14,
    tuning: TUNING_DEFAULTS
  }

  var uidCounter = 0
  var noiseTile = null

  /* -- small utilities ---------------------------------------------------- */

  function clampNum(value, min, max) {
    var n = Number(value)
    if (!isFinite(n)) return min
    return Math.min(max, Math.max(min, n))
  }

  function clampDef(value, fallback, min, max) {
    var n = Number(value)
    if (!isFinite(n)) return fallback
    return Math.min(max, Math.max(min, n))
  }

  function toBool(value, fallback) {
    if (typeof value === 'boolean') return value
    if (value === 0 || value === '0' || value === 'false') return false
    if (value === 1 || value === '1' || value === 'true') return true
    return fallback
  }

  function normalizeHex(value, fallback) {
    var base = typeof fallback === 'string' ? fallback : '#bfe4f2'
    if (typeof value !== 'string') return base
    var text = value.trim().toLowerCase()
    if (/^#[0-9a-f]{6}$/.test(text)) return text
    if (/^#[0-9a-f]{3}$/.test(text)) {
      return '#' + text.charAt(1) + text.charAt(1) + text.charAt(2) + text.charAt(2) + text.charAt(3) + text.charAt(3)
    }
    return base
  }

  function hexToRgb(hex) {
    var text = normalizeHex(hex).slice(1)
    return {
      r: parseInt(text.slice(0, 2), 16),
      g: parseInt(text.slice(2, 4), 16),
      b: parseInt(text.slice(4, 6), 16)
    }
  }

  function mixHex(a, b, t) {
    var ca = hexToRgb(a)
    var cb = hexToRgb(b)
    var k = clampDef(t, 0.5, 0, 1)
    function ch(x, y) {
      var v = Math.round(x + (y - x) * k)
      return (v < 16 ? '0' : '') + v.toString(16)
    }
    return '#' + ch(ca.r, cb.r) + ch(ca.g, cb.g) + ch(ca.b, cb.b)
  }

  function rgbaFrom(hex, alpha) {
    var c = hexToRgb(hex)
    var a = clampDef(alpha, 0, 0, 1)
    return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + (Math.round(a * 1000) / 1000) + ')'
  }

  function hashString(text) {
    var str = String(text)
    var hash = 2166136261
    for (var i = 0; i < str.length; i += 1) {
      hash ^= str.charCodeAt(i)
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

  /* -- options ------------------------------------------------------------ */

  function pickTuning(tuning, input, name) {
    if (tuning[name] !== undefined) return tuning[name]
    if (input[name] !== undefined) return input[name]
    return undefined
  }

  function normalizeOptions(raw) {
    var input = raw && typeof raw === 'object' ? raw : {}
    var colors = input.colors && typeof input.colors === 'object' ? input.colors : {}
    var tuning = input.tuning && typeof input.tuning === 'object' ? input.tuning : {}
    var placement = pickTuning(tuning, input, 'crystalPlacement')
    var mode = pickTuning(tuning, input, 'crystalMode')
    return {
      skin: SKIN_ID,
      theme: input.theme === 'light' ? 'light' : 'dark',
      motion: toBool(input.motion, DEFAULTS.motion),
      reducedMotion: toBool(input.reducedMotion, DEFAULTS.reducedMotion),
      strength: clampDef(input.strength, DEFAULTS.strength, 0, 1),
      speed: clampDef(input.speed, DEFAULTS.speed, 0, 1),
      density: clampDef(input.density, DEFAULTS.density, 0, 1),
      glow: clampDef(input.glow, DEFAULTS.glow, 0, 1),
      colors: {
        primary: normalizeHex(colors.primary, DEFAULTS.colors.primary),
        secondary: normalizeHex(colors.secondary, DEFAULTS.colors.secondary)
      },
      width: clampDef(input.width, DEFAULTS.width, 1, 8192),
      height: clampDef(input.height, DEFAULTS.height, 1, 8192),
      radius: clampDef(input.radius, DEFAULTS.radius, 0, 2048),
      tuning: {
        crystalDensity: clampDef(pickTuning(tuning, input, 'crystalDensity'), 55, 0, 100),
        crystalOpacity: clampDef(pickTuning(tuning, input, 'crystalOpacity'), 62, 0, 100),
        crystalReach: clampDef(pickTuning(tuning, input, 'crystalReach'), 52, 0, 100),
        crystalGrain: clampDef(pickTuning(tuning, input, 'crystalGrain'), 45, 0, 100),
        crystalComplexity: clampDef(pickTuning(tuning, input, 'crystalComplexity'), 58, 0, 100),
        crystalPlacement: PLACEMENTS.indexOf(placement) >= 0 ? placement : 'diagonal',
        crystalMode: MODES.indexOf(mode) >= 0 ? mode : 'static',
        crystalSize: clampDef(pickTuning(tuning, input, 'crystalSize'), 50, 0, 100),
        crystalRefraction: clampDef(pickTuning(tuning, input, 'crystalRefraction'), 55, 0, 100)
      }
    }
  }

  function mergeOptions(base, next) {
    if (!next || typeof next !== 'object') return normalizeOptions(base)
    var merged = {}
    var keys = ['skin', 'theme', 'motion', 'reducedMotion', 'strength', 'speed', 'density', 'glow', 'width', 'height', 'radius']
    for (var i = 0; i < keys.length; i += 1) {
      merged[keys[i]] = next[keys[i]] !== undefined ? next[keys[i]] : base[keys[i]]
    }
    merged.colors = {
      primary: next.colors && next.colors.primary !== undefined ? next.colors.primary : base.colors.primary,
      secondary: next.colors && next.colors.secondary !== undefined ? next.colors.secondary : base.colors.secondary
    }
    merged.tuning = {}
    for (var key in base.tuning) {
      if (Object.prototype.hasOwnProperty.call(base.tuning, key)) {
        merged.tuning[key] = next.tuning && next.tuning[key] !== undefined ? next.tuning[key] : base.tuning[key]
      }
    }
    if (next.tuning && typeof next.tuning === 'object') {
      for (var extra in next.tuning) {
        if (Object.prototype.hasOwnProperty.call(next.tuning, extra) && merged.tuning[extra] === undefined) {
          merged.tuning[extra] = next.tuning[extra]
        }
      }
    }
    return normalizeOptions(merged)
  }

  /* -- canvas helpers ----------------------------------------------------- */

  function pathRoundRect(ctx, x, y, w, h, r) {
    var rr = Math.max(0, Math.min(r, w / 2, h / 2))
    ctx.beginPath()
    ctx.moveTo(x + rr, y)
    ctx.lineTo(x + w - rr, y)
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr)
    ctx.lineTo(x + w, y + h - rr)
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h)
    ctx.lineTo(x + rr, y + h)
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr)
    ctx.lineTo(x, y + rr)
    ctx.quadraticCurveTo(x, y, x + rr, y)
    ctx.closePath()
  }

  /** Soft elliptical blob drawn via a scaled radial gradient (no hard edges). */
  function softEllipse(ctx, cx, cy, rx, ry, stops) {
    if (!(rx > 0.01) || !(ry > 0.01)) return
    ctx.save()
    ctx.translate(cx, cy)
    ctx.scale(rx, ry)
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    for (var i = 0; i < stops.length; i += 1) {
      g.addColorStop(stops[i][0], stops[i][1])
    }
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(0, 0, 1, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  function fillPolygon(ctx, pts, style) {
    if (!pts.length) return
    ctx.beginPath()
    ctx.moveTo(pts[0].x, pts[0].y)
    for (var i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y)
    ctx.closePath()
    ctx.fillStyle = style
    ctx.fill()
  }

  function strokeSegment(ctx, x1, y1, x2, y2, style, width) {
    ctx.strokeStyle = style
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
  }

  function getNoiseTile(doc) {
    if (noiseTile) return noiseTile
    if (!doc || typeof doc.createElement !== 'function') return null
    try {
      var canvas = doc.createElement('canvas')
      canvas.width = NOISE_SIZE
      canvas.height = NOISE_SIZE
      var ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null
      if (!ctx || typeof ctx.createImageData !== 'function') return null
      var image = ctx.createImageData(NOISE_SIZE, NOISE_SIZE)
      var data = image.data
      var rand = mulberry32(0x5eed1ce)
      for (var i = 0; i < data.length; i += 4) {
        var v = rand()
        if (v < 0.5) {
          data[i] = 255
          data[i + 1] = 250
          data[i + 2] = 255
          data[i + 3] = Math.round(8 + rand() * 20)
        } else if (v < 0.86) {
          data[i] = 8
          data[i + 1] = 18
          data[i + 2] = 38
          data[i + 3] = Math.round(6 + rand() * 14)
        } else {
          data[i] = 205
          data[i + 1] = 230
          data[i + 2] = 255
          data[i + 3] = Math.round(14 + rand() * 26)
        }
      }
      ctx.putImageData(image, 0, 0)
      noiseTile = canvas
      return canvas
    } catch (error) {
      return null
    }
  }

  /* -- corner placement --------------------------------------------------- */

  function cornerIdsFor(placement) {
    if (placement === 'four-corners' || placement === 'free') {
      return ['top-right', 'bottom-left', 'top-left', 'bottom-right']
    }
    if (placement === 'top') return ['top-left', 'top-right']
    if (placement === 'bottom') return ['bottom-left', 'bottom-right']
    if (placement === 'top-left' || placement === 'top-right' || placement === 'bottom-left' || placement === 'bottom-right') {
      return [placement]
    }
    return ['top-right', 'bottom-left']
  }

  function cornerSpec(id, scene, intensity, salt) {
    var w = scene.w
    var h = scene.h
    var m = scene.margin
    var spec
    if (id === 'top-right') {
      spec = { id: id, ax: w - m, ay: m, e1: [-1, 0], e2: [0, 1] }
    } else if (id === 'top-left') {
      spec = { id: id, ax: m, ay: m, e1: [1, 0], e2: [0, 1] }
    } else if (id === 'bottom-right') {
      spec = { id: id, ax: w - m, ay: h - m, e1: [-1, 0], e2: [0, -1] }
    } else {
      spec = { id: id, ax: m, ay: h - m, e1: [1, 0], e2: [0, -1] }
    }
    var a1 = Math.atan2(spec.e1[1], spec.e1[0])
    var a2 = Math.atan2(spec.e2[1], spec.e2[0])
    var delta = a2 - a1
    if (delta > Math.PI) delta -= Math.PI * 2
    if (delta < -Math.PI) delta += Math.PI * 2
    spec.ang1 = a1
    spec.delta = delta
    spec.reachX = scene.reachX
    spec.reachY = scene.reachY
    spec.intensity = intensity
    spec.seed = (scene.seed ^ hashString(id) ^ Math.imul(salt || 1, 2654435761)) >>> 0
    return spec
  }

  function specFade(spec, x, y) {
    var dx = (x - spec.ax) / spec.reachX
    var dy = (y - spec.ay) / spec.reachY
    var d = Math.sqrt(dx * dx + dy * dy)
    if (d >= 1) return 0
    return Math.pow(1 - d, 1.95) * spec.intensity
  }

  function allCornerSpecs(scene) {
    var placement = scene.tuning.crystalPlacement
    var primary = cornerIdsFor(placement)
    var specs = []
    for (var i = 0; i < primary.length; i += 1) {
      var single = primary.length === 1
      specs.push(cornerSpec(primary[i], scene, single ? 1 : 1, i + 1))
    }
    if (placement === 'diagonal') {
      specs.push(cornerSpec('top-left', scene, 0.035, 7))
      specs.push(cornerSpec('bottom-right', scene, 0.05, 8))
    }
    return specs
  }

  /* -- scene derivation --------------------------------------------------- */

  function buildSceneBase(opts, w, h, r) {
    var dark = opts.theme !== 'light'
    var t = opts.tuning
    var strengthVis = clampNum(Math.pow(Math.max(0, opts.strength) / 0.6, 0.5), 0, 1.38)
    var densityVis = clampNum(Math.pow(Math.max(0, opts.density) / 0.55, 0.7), 0, 1.75)
    var glowVis = clampNum(Math.pow(Math.max(0, opts.glow) / 0.45, 0.7), 0, 1.75)
    var tDensity = clampNum(Math.pow(t.crystalDensity / 55, 0.85), 0, 1.9)
    var tOpacity = clampNum(Math.pow(t.crystalOpacity / 62, 0.85), 0, 1.8)
    var tReach = clampNum(Math.pow(t.crystalReach / 52, 0.8), 0.12, 1.8)
    var tGrain = clampNum(Math.pow(t.crystalGrain / 45, 0.8), 0, 1.9)
    var tComplexity = clampNum(t.crystalComplexity / 58, 0.2, 1.8)
    var tSize = clampNum(0.55 + (t.crystalSize / 50) * 0.45, 0.3, 1.6)
    var tRefraction = clampNum(t.crystalRefraction / 55, 0, 1.8)
    var densFactor = clampNum(densityVis * tDensity, 0, 2.4)
    var alphaScale = clampNum(strengthVis * tOpacity, 0, 1.5) * (dark ? 1 : 0.66)
    var geoScale = clampNum(h / 260, 0.4, 1.9)
    var sizeScale = clampNum(h / 195, 0.5, 2.35)
    var reachX = Math.min(w * 0.25, h * 2.2) * tReach
    var reachY = Math.min(h * 0.36, w * 0.3) * tReach

    var primary = opts.colors.primary
    var secondary = opts.colors.secondary
    var pal = dark
      ? {
          line: mixHex(primary, '#ffffff', 0.66),
          lineAlt: mixHex(primary, '#d6eeff', 0.38),
          hair: mixHex(primary, '#ffffff', 0.55),
          hairAlt: mixHex(primary, '#d8efff', 0.42),
          mist: '#e2f2ff',
          speck: '#ffffff',
          edge: mixHex(primary, '#ffffff', 0.7),
          deep: mixHex(secondary, '#2f4f80', 0.74),
          clusterBright: '#ffffff',
          clusterLight: '#d8ecfc',
          clusterMid: '#a9c9ee',
          clusterDeep: mixHex(secondary, '#44659a', 0.72),
          clusterGlow: '#d6ecff'
        }
      : {
          line: mixHex(primary, '#4b6c8a', 0.62),
          lineAlt: mixHex(primary, '#6f8fa9', 0.45),
          hair: mixHex(primary, '#5a7791', 0.5),
          hairAlt: mixHex(primary, '#4f7391', 0.55),
          mist: '#ffffff',
          speck: '#ffffff',
          edge: mixHex(primary, '#5c7c99', 0.5),
          deep: mixHex(secondary, '#7d92b8', 0.72),
          clusterBright: '#ffffff',
          clusterLight: '#eef7ff',
          clusterMid: '#a9c8e6',
          clusterDeep: mixHex(secondary, '#8da6c8', 0.72),
          clusterGlow: '#ffffff'
        }

    return {
      opts: opts,
      tuning: t,
      w: w,
      h: h,
      r: clampDef(r, 14, 0, Math.min(w, h) / 2),
      dark: dark,
      pal: pal,
      strengthVis: strengthVis,
      densityVis: densityVis,
      glowVis: glowVis,
      densFactor: densFactor,
      complexity: tComplexity,
      geoScale: geoScale,
      sizeScale: sizeScale,
      reachX: reachX,
      reachY: reachY,
      margin: Math.max(3, Math.min(w, h) * 0.03) + 2,
      alphaScale: alphaScale,
      frostAlpha: clampNum(alphaScale * 0.96, 0, 1.25),
      grainAmount: clampNum(tGrain * (0.55 + 0.45 * strengthVis), 0, 1.6),
      rimAlpha: clampNum(0.8 + 0.18 * glowVis, 0.55, 1.3),
      clusterSize: clampNum(tSize, 0.4, 1.5),
      facetAlpha: clampNum(tRefraction * (0.55 + 0.45 * strengthVis), 0, 1.6),
      seed: hashString([SKIN_ID, VERSION, w, h].join('|')),
      maxGlints: 88,
      glints: [],
      cornerSpecs: []
    }
  }

  /* -- glass body --------------------------------------------------------- */

  function drawBody(ctx, scene) {
    var w = scene.w
    var h = scene.h
    var dark = scene.dark
    var pal = scene.pal
    var g = ctx.createLinearGradient(0, 0, w * 0.72, h)
    if (dark) {
      g.addColorStop(0, '#647a9a')
      g.addColorStop(0.26, '#586c8b')
      g.addColorStop(0.55, '#495b7b')
      g.addColorStop(0.8, '#4f6383')
      g.addColorStop(1, '#5f7596')
    } else {
      g.addColorStop(0, 'rgba(247,252,255,0.96)')
      g.addColorStop(0.5, 'rgba(230,242,253,0.96)')
      g.addColorStop(1, 'rgba(210,230,249,0.96)')
    }
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)

    if (dark) {
      // depth gradient toward the edges: the glass gets deeper and richer near the borders
      var dt = ctx.createLinearGradient(0, 0, 0, h * 0.3)
      dt.addColorStop(0, 'rgba(34,50,82,0.34)')
      dt.addColorStop(1, 'rgba(34,50,82,0)')
      ctx.fillStyle = dt
      ctx.fillRect(0, 0, w, h * 0.3)
      var dl = ctx.createLinearGradient(0, 0, w * 0.14, 0)
      dl.addColorStop(0, 'rgba(34,50,82,0.34)')
      dl.addColorStop(1, 'rgba(34,50,82,0)')
      ctx.fillStyle = dl
      ctx.fillRect(0, 0, w * 0.14, h)
      var dr = ctx.createLinearGradient(w, 0, w * 0.86, 0)
      dr.addColorStop(0, 'rgba(34,50,82,0.32)')
      dr.addColorStop(1, 'rgba(34,50,82,0)')
      ctx.fillStyle = dr
      ctx.fillRect(w * 0.86, 0, w * 0.14, h)
      var db = ctx.createLinearGradient(0, h, 0, h * 0.7)
      db.addColorStop(0, 'rgba(26,42,72,0.34)')
      db.addColorStop(1, 'rgba(26,42,72,0)')
      ctx.fillStyle = db
      ctx.fillRect(0, h * 0.7, w, h * 0.3)
      // deep translucent pools for glass depth
      softEllipse(ctx, w * 0.62, h * 0.42, Math.max(w * 0.44, h * 0.72), Math.max(h * 0.64, w * 0.2), [
        [0, 'rgba(38,56,90,0.3)'],
        [0.55, 'rgba(38,56,90,0.14)'],
        [1, 'rgba(38,56,90,0)']
      ])
      softEllipse(ctx, w * 0.22, h * 0.6, w * 0.34, h * 0.62, [
        [0, 'rgba(42,60,96,0.2)'],
        [1, 'rgba(42,60,96,0)']
      ])
      // luminous ice light pooling near the edges and corners
      softEllipse(ctx, w * 0.05, h * 0.02, w * 0.3, h * 0.38, [
        [0, 'rgba(232,245,255,0.2)'],
        [0.5, 'rgba(204,230,254,0.08)'],
        [1, 'rgba(204,230,254,0)']
      ])
      softEllipse(ctx, w * 0.98, h * 0.03, Math.max(w * 0.2, h * 0.42), Math.max(h * 0.36, w * 0.1), [
        [0, 'rgba(228,243,255,0.28)'],
        [0.5, 'rgba(198,226,254,0.1)'],
        [1, 'rgba(198,226,254,0)']
      ])
      softEllipse(ctx, w * 0.02, h * 0.78, Math.max(w * 0.16, 60), Math.max(h * 0.36, 24), [
        [0, 'rgba(212,234,255,0.22)'],
        [1, 'rgba(212,234,255,0)']
      ])
      softEllipse(ctx, w * 1.0, h * 0.84, Math.max(w * 0.17, 60), Math.max(h * 0.34, 24), [
        [0, 'rgba(206,232,255,0.22)'],
        [1, 'rgba(206,232,255,0)']
      ])
      // clear luminous band along the bottom edge
      softEllipse(ctx, w * 0.5, h * 1.04, Math.max(w * 0.5, h), Math.max(h * 0.2, 12), [
        [0, 'rgba(224,240,255,0.36)'],
        [0.45, 'rgba(176,210,250,0.16)'],
        [1, 'rgba(150,192,240,0)']
      ])
      softEllipse(ctx, w * 0.47, h * 1.08, Math.max(w * 0.3, 80), Math.max(h * 0.12, 8), [
        [0, 'rgba(248,253,255,0.58)'],
        [0.5, 'rgba(214,234,255,0.24)'],
        [1, 'rgba(194,224,255,0)']
      ])
      // soft top sheen
      softEllipse(ctx, w * 0.42, -h * 0.04, w * 0.58, Math.max(h * 0.11, 12), [
        [0, 'rgba(236,247,255,0.24)'],
        [0.5, 'rgba(212,232,254,0.09)'],
        [1, 'rgba(212,232,254,0)']
      ])
      // diagonal light transmission sweeps through the glass
      softEllipse(ctx, w * 0.72, h * 0.2, w * 0.26, h * 0.6, [
        [0, 'rgba(214,234,255,0.09)'],
        [1, 'rgba(214,234,255,0)']
      ])
      softEllipse(ctx, w * 0.24, h * 0.74, w * 0.28, h * 0.42, [
        [0, 'rgba(198,228,255,0.08)'],
        [1, 'rgba(198,228,255,0)']
      ])
      // faint violet-blue depth pocket (secondary tint)
      softEllipse(ctx, w * 0.16, h * 0.86, Math.max(w * 0.2, 60), Math.max(h * 0.22, 18), [
        [0, rgbaFrom(mixHex(pal.deep, '#6d7fd8', 0.35), 0.16)],
        [1, rgbaFrom(pal.deep, 0)]
      ])
    } else {
      softEllipse(ctx, w * 0.6, h * 1.0, w * 0.5, h * 0.5, [
        [0, 'rgba(150,195,240,0.35)'],
        [1, 'rgba(150,195,240,0)']
      ])
      softEllipse(ctx, w * 0.75, h * 0.4, w * 0.4, h * 0.6, [
        [0, 'rgba(120,150,190,0.12)'],
        [1, 'rgba(120,150,190,0)']
      ])
    }
  }

  /* -- interior crystal planes / refraction ------------------------------- */

  function drawInteriorFacets(ctx, scene) {
    var w = scene.w
    var h = scene.h
    var pal = scene.pal
    var vis = clampNum(scene.facetAlpha * (scene.dark ? 1 : 0.7), 0, 1.6)
    if (vis <= 0.02) return
    var compactK = scene.h < 160 ? 0.75 : 1
    var rnd = mulberry32((scene.seed ^ 0x9e3779b9) >>> 0)
    var lightHex = scene.dark ? '#f4fbff' : '#ffffff'
    var edgeHex = scene.dark ? '#e2f2ff' : '#6d8fae'

    // translucent depth panes (slightly darker blue glass layers)
    if (scene.dark) {
      var shadeHex = mixHex(pal.deep, '#4d6c9c', 0.4)
      fillPolygon(ctx, [{ x: 0, y: 0 }, { x: w * 0.4, y: 0 }, { x: 0, y: h * 0.56 }], rgbaFrom(shadeHex, 0.1 * vis * compactK))
      fillPolygon(ctx, [{ x: w, y: h }, { x: w * 0.52, y: h }, { x: w, y: h * 0.44 }], rgbaFrom(shadeHex, 0.11 * vis * compactK))
    }

    function facet(pts, ax, ay, bx, by, a0, a1, edgeA) {
      var g = ctx.createLinearGradient(ax, ay, bx, by)
      g.addColorStop(0, rgbaFrom(lightHex, a0 * vis * compactK))
      g.addColorStop(1, rgbaFrom(lightHex, a1 * vis * compactK))
      fillPolygon(ctx, pts, g)
      if (edgeA > 0) {
        ctx.beginPath()
        ctx.moveTo(pts[0].x, pts[0].y)
        for (var i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y)
        ctx.closePath()
        ctx.strokeStyle = rgbaFrom(edgeHex, edgeA * vis * compactK * 0.62)
        ctx.lineWidth = 0.9
        ctx.stroke()
      }
    }

    // top-right crystal wing (planes radiating from the crystal cluster)
    facet(
      [{ x: w * 0.70, y: 0 }, { x: w, y: 0 }, { x: w, y: h * 0.34 }],
      w * 0.94, 0, w * 0.7, h * 0.3, 0.11, 0.0, 0.18
    )
    facet(
      [{ x: w * 0.60, y: 0 }, { x: w * 0.78, y: 0 }, { x: w * 0.96, y: h * 0.52 }],
      w * 0.72, 0, w * 0.92, h * 0.48, 0.06, 0.0, 0.11
    )
    facet(
      [{ x: w * 0.86, y: 0 }, { x: w, y: h * 0.1 }, { x: w, y: h * 0.62 }],
      w, h * 0.1, w * 0.86, h * 0.5, 0.08, 0.01, 0.12
    )
    // bottom-left crystal wing
    facet(
      [{ x: 0, y: h * 0.64 }, { x: w * 0.26, y: h }, { x: 0, y: h }],
      0, h, w * 0.24, h * 0.66, 0.11, 0.0, 0.18
    )
    facet(
      [{ x: 0, y: h * 0.74 }, { x: w * 0.14, y: h }, { x: 0, y: h }],
      0, h, w * 0.14, h * 0.78, 0.08, 0.0, 0.1
    )
    facet(
      [{ x: 0, y: h * 0.42 }, { x: w * 0.1, y: h * 0.72 }, { x: w * 0.34, y: h }],
      0, h * 0.45, w * 0.32, h, 0.05, 0.0, 0.1
    )
    // tall left glass plane
    facet(
      [{ x: 0, y: h * 0.05 }, { x: w * 0.16, y: h * 0.22 }, { x: w * 0.09, y: h * 0.9 }, { x: 0, y: h }],
      0, h * 0.18, w * 0.12, h * 0.86, 0.05, 0.01, 0.07
    )
    // long thin diagonal seams that give refraction depth without touching center text
    var seams = [
      [{ x: w * 0.3, y: 0 }, { x: w * 0.46, y: h * 0.2 }],
      [{ x: w * 0.62, y: h * 0.05 }, { x: w * 0.5, y: h * 0.26 }],
      [{ x: 0, y: h * 0.3 }, { x: w * 0.2, y: h * 0.5 }],
      [{ x: w * 0.74, y: h * 0.58 }, { x: w, y: h * 0.8 }]
    ]
    for (var s = 0; s < seams.length; s += 1) {
      var a = seams[s][0]
      var b = seams[s][1]
      var sg = ctx.createLinearGradient(a.x, a.y, b.x, b.y)
      var sa = (0.07 + rnd() * 0.04) * vis * compactK
      sg.addColorStop(0, rgbaFrom(edgeHex, sa))
      sg.addColorStop(1, rgbaFrom(edgeHex, 0))
      strokeSegment(ctx, a.x, a.y, b.x, b.y, sg, 1)
      // parallel internal refraction echo
      var ox = (b.y - a.y) * 0.06
      var oy = (b.x - a.x) * -0.06
      strokeSegment(ctx, a.x + ox * 0.4, a.y + oy * 0.4, a.x + (b.x - a.x) * 0.6 + ox * 0.4, a.y + (b.y - a.y) * 0.6 + oy * 0.4, rgbaFrom(edgeHex, sa * 0.4), 0.7)
    }
  }

  /* -- icy mist near corners ---------------------------------------------- */

  function drawCornerMist(ctx, scene) {
    var specs = scene.cornerSpecs
    var pal = scene.pal
    var strength = clampNum(scene.alphaScale, 0, 1.25)
    for (var i = 0; i < specs.length; i += 1) {
      var spec = specs[i]
      var k = spec.intensity * (0.7 + 0.3 * strength)
      softEllipse(ctx, spec.ax, spec.ay, spec.reachX * 0.98, spec.reachY * 1.02, [
        [0, rgbaFrom(pal.mist, 0.22 * k)],
        [0.42, rgbaFrom(pal.mist, 0.1 * k)],
        [1, rgbaFrom(pal.mist, 0)]
      ])
      softEllipse(ctx, spec.ax, spec.ay, spec.reachX * 0.5, spec.reachY * 0.62, [
        [0, rgbaFrom('#ffffff', 0.15 * k)],
        [1, rgbaFrom('#ffffff', 0)]
      ])
    }
  }

  /* -- frost dendrites ---------------------------------------------------- */

  function drawPolylineSection(ctx, pts, from, to, style, width) {
    if (to - from < 1) return
    ctx.strokeStyle = style
    ctx.lineWidth = width
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(pts[from].x, pts[from].y)
    if (to - from === 1) {
      ctx.lineTo(pts[to].x, pts[to].y)
    } else {
      for (var i = from + 1; i < to; i += 1) {
        var mx = (pts[i].x + pts[i + 1].x) * 0.5
        var my = (pts[i].y + pts[i + 1].y) * 0.5
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my)
      }
      ctx.lineTo(pts[to].x, pts[to].y)
    }
    ctx.stroke()
  }

  function drawFrostBranch(ctx, pts, scene, spec, baseW, baseAlpha, tone) {
    var n = pts.length
    if (n < 2) return
    var pal = scene.pal
    var line = tone ? pal.lineAlt : pal.line
    var sections = Math.max(1, Math.min(6, Math.round((n - 1) / 2)))
    var per = (n - 1) / sections
    for (var s = 0; s < sections; s += 1) {
      var a0 = Math.floor(s * per)
      var a1 = s === sections - 1 ? n - 1 : Math.ceil((s + 1) * per)
      if (a1 <= a0) continue
      var mid = pts[Math.round((a0 + a1) * 0.5)]
      var f = specFade(spec, mid.x, mid.y)
      if (f <= 0.02) continue
      var t = (s + 0.5) / sections
      var taper = Math.pow(1 - t * 0.82, 0.85)
      var w = Math.max(0.45, baseW * taper * (0.62 + 0.55 * f))
      var a = Math.min(1, Math.pow(f, 0.55) * 2.35 * baseAlpha * (0.68 + 0.32 * taper)) * scene.frostAlpha
      if (a <= 0.014) continue
      drawPolylineSection(ctx, pts, a0, a1, rgbaFrom(line, a), w)
    }
  }

  function drawNeedles(ctx, list, color, width, alphaMul, scene) {
    if (!list.length) return
    var a = clampNum(alphaMul * scene.frostAlpha, 0, 1)
    if (a <= 0.015) return
    ctx.strokeStyle = rgbaFrom(color, a)
    ctx.lineWidth = width
    ctx.lineCap = 'round'
    ctx.beginPath()
    for (var i = 0; i < list.length; i += 1) {
      ctx.moveTo(list[i].x1, list[i].y1)
      ctx.lineTo(list[i].x2, list[i].y2)
    }
    ctx.stroke()
  }

  function growFrostBranch(ctx, scene, spec, rnd, st, sx, sy, angle, length, width, depth, bendBias) {
    if (st.strokes >= st.cap) return
    var geo = scene.geoScale
    var step = (2.6 + 1.7 * geo) * (depth === 0 ? 1 : depth === 1 ? 0.86 : depth === 2 ? 0.72 : 0.62)
    var steps = Math.max(2, Math.min(52, Math.round(length / step)))
    var seg = length / steps
    var pts = [{ x: sx, y: sy }]
    var x = sx
    var y = sy
    var a = angle
    var curve = (rnd() - 0.5) * 0.03
    var side = rnd() < 0.5 ? -1 : 1
    var bend = depth === 0 ? (rnd() - 0.5) * 0.012 + (bendBias || 0) : -side * 0.012
    var spawnProb = depth === 0 ? 0.94 : depth === 1 ? 0.72 : 0
    var needleProb = depth === 0 ? 0.98 : depth === 1 ? 0.94 : 0.74
    var children = []
    var needlesHi = []
    var needlesLo = []
    for (var i = 0; i < steps; i += 1) {
      if (st.strokes >= st.cap) break
      curve = curve * 0.86 + (rnd() - 0.5) * 0.028
      a += curve * 0.5 + bend
      var nx = x + Math.cos(a) * seg
      var ny = y + Math.sin(a) * seg
      var fn = specFade(spec, nx, ny)
      if (fn <= 0.035) break
      x = nx
      y = ny
      pts.push({ x: x, y: y })
      st.strokes += 1
      var progress = (i + 1) / steps
      if (rnd() < needleProb) {
        var hs = rnd() < 0.5 ? -1 : 1
        var ha = a + hs * (0.7 + rnd() * 0.44)
        var hl = (2.8 + rnd() * 3.9) * (0.55 + 0.5 * geo) * (depth === 0 ? 1 : depth === 1 ? 0.86 : 0.72)
        var jx = x + (rnd() - 0.5) * seg * 0.4
        var jy = y + (rnd() - 0.5) * seg * 0.4
        var nd = { x1: jx, y1: jy, x2: jx + Math.cos(ha) * hl, y2: jy + Math.sin(ha) * hl }
        if (fn > 0.42) needlesHi.push(nd)
        else needlesLo.push(nd)
      }
      if (depth < 2 && i > 0 && i % 2 === 0 && rnd() < spawnProb) {
        side = -side
        var pAngle = a + side * (0.9 + rnd() * 0.34)
        var prof = Math.pow(1 - progress, 0.62) * (0.28 + 0.72 * Math.min(1, progress * 3.4 + 0.12))
        var pLen = length * (depth === 0 ? 0.38 : 0.4) * prof * (0.7 + rnd() * 0.5)
        var minPinna = (depth === 0 ? 4.2 : 2.4) * (0.55 + 0.45 * geo)
        if (pLen > minPinna) {
          children.push({ x: x, y: y, angle: pAngle, len: pLen, w: width * (0.54 + rnd() * 0.14), bend: side * 0.008 })
        }
      }
      if (depth === 0 && rnd() < 0.006 && scene.glints.length < scene.maxGlints && fn > 0.24) {
        scene.glints.push({
          x: x, y: y,
          size: (1.0 + rnd() * 1.5) * (0.6 + 0.45 * geo),
          phase: rnd() * Math.PI * 2,
          speed: 0.7 + rnd() * 1.6,
          alpha: 0.4 + rnd() * 0.3,
          kind: 1
        })
      }
    }
    var pal = scene.pal
    var tone = rnd() < 0.4 ? 1 : 0
    var alphaMul = depth === 0 ? 1 : depth === 1 ? 0.92 : 0.84
    drawFrostBranch(ctx, pts, scene, spec, width, alphaMul, tone)
    var hairCol = tone ? pal.hairAlt : pal.hair
    var hairW = Math.max(0.42, (0.56 + 0.22 * geo) * (depth === 0 ? 1 : depth === 1 ? 0.88 : 0.76))
    drawNeedles(ctx, needlesHi, hairCol, hairW, 0.95 * alphaMul, scene)
    drawNeedles(ctx, needlesLo, hairCol, hairW, 0.48 * alphaMul, scene)
    for (var c = 0; c < children.length; c += 1) {
      var ch = children[c]
      growFrostBranch(ctx, scene, spec, rnd, st, ch.x, ch.y, ch.angle, ch.len, ch.w, depth + 1, ch.bend)
    }
  }

  function drawCornerFrost(ctx, scene, spec) {
    var rand = mulberry32(spec.seed)
    var complex = scene.complexity
    var dens = Math.min(1.7, scene.densFactor)
    var state = {
      strokes: 0,
      cap: Math.round((1300 + 1000 * complex + 900 * dens) * spec.intensity)
    }
    var minDim = Math.min(spec.reachX, spec.reachY)
    var maxReach = Math.max(spec.reachX, spec.reachY)
    // main plumes fanning out of the corner, shorter toward the interior
    var stalkCount = Math.max(2, Math.round((5 + dens * 2.6) * (0.7 + complex * 0.42) * (spec.intensity >= 0.9 ? 1 : 0.7)))
    var baseT = [0.04, 0.14, 0.28, 0.42, 0.6, 0.78, 0.92, 0.2, 0.52, 0.86, 0.35, 0.7]
    for (var i = 0; i < stalkCount; i += 1) {
      var t = baseT[i % baseT.length] + (rand() - 0.5) * 0.08
      t = Math.min(0.99, Math.max(0.01, t))
      var central = 1 - Math.min(1, Math.abs(t - 0.5) * 2)
      var ang = spec.ang1 + spec.delta * t
      var off = (0.02 + rand() * 0.1) * minDim
      var sx = spec.ax + Math.cos(ang) * off + (rand() - 0.5) * minDim * 0.03
      var sy = spec.ay + Math.sin(ang) * off + (rand() - 0.5) * minDim * 0.03
      var len = maxReach * (0.5 + rand() * 0.42) * (1 - 0.45 * central)
      var width = (1.7 + rand() * 0.9) * (0.5 + 0.56 * scene.geoScale) * (0.82 + dens * 0.2)
      growFrostBranch(ctx, scene, spec, rand, state, sx, sy, ang, len, width, 0, 0)
    }
    // short dense tufts hugging the corner
    var tuftCount = Math.max(3, Math.round(10 * dens * (spec.intensity >= 0.9 ? 1 : 0.6)))
    for (var q = 0; q < tuftCount; q += 1) {
      var qt = 0.02 + rand() * 0.96
      var qa = spec.ang1 + spec.delta * qt
      var qo = rand() * 0.08 * minDim
      growFrostBranch(ctx, scene, spec, rand, state,
        spec.ax + Math.cos(qa) * qo, spec.ay + Math.sin(qa) * qo,
        qa + (rand() - 0.5) * 0.2,
        maxReach * (0.16 + rand() * 0.22),
        (1.5 + rand() * 0.75) * (0.5 + 0.56 * scene.geoScale) * (0.82 + dens * 0.2), 0, 0)
    }
    // frost stars / tiny hexagonal plates for fractal sparkle
    var pal = scene.pal
    var starCount = Math.round(9 * dens * spec.intensity)
    var starMin = 2.0 * (0.5 + 0.7 * scene.geoScale)
    for (var s = 0; s < starCount; s += 1) {
      var rr = Math.pow(rand(), 1.2) * 0.78
      var theta = spec.ang1 + spec.delta * (0.05 + 0.9 * rand())
      var stx = spec.ax + Math.cos(theta) * rr * spec.reachX
      var sty = spec.ay + Math.sin(theta) * rr * spec.reachY
      var sf = specFade(spec, stx, sty)
      if (sf < 0.1) continue
      var sr = starMin * (0.55 + rand() * 1.05)
      var sa = Math.min(1, Math.pow(sf, 0.7) * 0.8) * scene.frostAlpha
      var baseRot = rand() * Math.PI
      var plate = []
      for (var pv = 0; pv < 6; pv += 1) {
        var pa = baseRot + pv * (Math.PI / 3)
        plate.push({ x: stx + Math.cos(pa) * sr * 0.72, y: sty + Math.sin(pa) * sr * 0.72 })
      }
      fillPolygon(ctx, plate, rgbaFrom('#ffffff', sa * 0.12))
      for (var arm = 0; arm < 3; arm += 1) {
        var aa = baseRot + arm * (Math.PI / 3)
        strokeSegment(ctx, stx - Math.cos(aa) * sr, sty - Math.sin(aa) * sr, stx + Math.cos(aa) * sr, sty + Math.sin(aa) * sr, rgbaFrom(pal.line, sa * 0.85), Math.max(0.4, 0.55 * scene.geoScale))
      }
      for (var arm2 = 0; arm2 < 6; arm2 += 1) {
        var a2 = baseRot + arm2 * (Math.PI / 3)
        var bx = stx + Math.cos(a2) * sr * 0.62
        var by = sty + Math.sin(a2) * sr * 0.62
        strokeSegment(ctx, bx, by, bx + Math.cos(a2 + Math.PI / 3) * sr * 0.26, by + Math.sin(a2 + Math.PI / 3) * sr * 0.26, rgbaFrom(pal.lineAlt, sa * 0.6), 0.45)
      }
      if (scene.glints.length < scene.maxGlints) {
        scene.glints.push({
          x: stx, y: sty,
          size: (1.2 + rand() * 1.6) * (0.6 + 0.45 * scene.geoScale),
          phase: rand() * Math.PI * 2,
          speed: 0.7 + rand() * 1.4,
          alpha: 0.45 + rand() * 0.3,
          kind: 1
        })
      }
    }
  }

  function drawFrostLayer(ctrl, scene) {
    var fctx = ctrl.frostCtx
    if (!fctx) return
    var w = scene.w
    var h = scene.h
    var dpr = scene.dpr
    fctx.setTransform(1, 0, 0, 1, 0, 0)
    fctx.clearRect(0, 0, Math.ceil(w * dpr), Math.ceil(h * dpr))
    fctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    fctx.lineCap = 'round'
    fctx.lineJoin = 'round'
    for (var i = 0; i < scene.cornerSpecs.length; i += 1) {
      drawCornerFrost(fctx, scene, scene.cornerSpecs[i])
    }
  }

  /* -- crystal shard clusters --------------------------------------------- */

  function cornerMapper(id, w, h, inset) {
    if (id === 'top-right') return function (u, v) { return { x: w - inset - u, y: inset + v } }
    if (id === 'top-left') return function (u, v) { return { x: inset + u, y: inset + v } }
    if (id === 'bottom-right') return function (u, v) { return { x: w - inset - u, y: h - inset - v } }
    return function (u, v) { return { x: inset + u, y: h - inset - v } }
  }

  function drawIceShard(ctx, scene, shape, alpha, shift, rnd) {
    var pal = scene.pal
    var base = shape.base
    var shoulder = shape.shoulder
    var tip = shape.tip
    var side = shape.side
    var hub = shape.hub
    var lx = -0.7
    var ly = -0.68
    var a = clampNum(alpha, 0, 1.25)

    // soft internal shadow so overlapping shards separate cleanly
    var cx = (base.x + tip.x + side.x + shoulder.x) * 0.25
    var cy = (base.y + tip.y + side.y + shoulder.y) * 0.25
    softEllipse(ctx, cx + 1.5, cy + 1.5, Math.abs(tip.x - base.x) * 0.62 + 2, Math.abs(side.y - base.y) * 0.62 + 2, [
      [0, rgbaFrom('#2a4570', 0.2 * a)],
      [1, rgbaFrom('#2a4570', 0)]
    ])

    // contrasting bright / dark ice facet planes meeting at the hub
    var defs = [
      { tri: [base, shoulder, hub], b: 0.92 + shift },
      { tri: [shoulder, tip, hub], b: 0.66 + shift },
      { tri: [tip, side, hub], b: 0.24 + shift },
      { tri: [side, base, hub], b: 0.4 + shift }
    ]
    for (var i = 0; i < defs.length; i += 1) {
      var tri = defs[i].tri
      var b = clampNum(defs[i].b + (rnd() - 0.5) * 0.08, 0, 1)
      var c0
      var c1
      var edgeCol
      var edgeW
      if (b > 0.74) {
        c0 = rgbaFrom('#ffffff', 0.56 * a)
        c1 = rgbaFrom('#d6ecff', 0.42 * a)
        edgeCol = rgbaFrom('#ffffff', 0.98 * a)
        edgeW = 0.9
      } else if (b > 0.52) {
        c0 = rgbaFrom('#e4f4ff', 0.52 * a)
        c1 = rgbaFrom('#a8c9ef', 0.42 * a)
        edgeCol = rgbaFrom('#f6fcff', 0.86 * a)
        edgeW = 0.8
      } else if (b > 0.32) {
        c0 = rgbaFrom('#9fc0e6', 0.5 * a)
        c1 = rgbaFrom('#6385b5', 0.46 * a)
        edgeCol = rgbaFrom('#eaf6ff', 0.72 * a)
        edgeW = 0.72
      } else {
        c0 = rgbaFrom('#54749f', 0.68 * a)
        c1 = rgbaFrom('#2f4b76', 0.72 * a)
        edgeCol = rgbaFrom('#d8ecff', 0.62 * a)
        edgeW = 0.68
      }
      var li = 0
      var lmin = 9
      var di = 0
      var dmax = -9
      for (var v = 0; v < 3; v += 1) {
        var score = tri[v].x * lx + tri[v].y * ly
        if (score < lmin) { lmin = score; li = v }
        if (score > dmax) { dmax = score; di = v }
      }
      var grad = ctx.createLinearGradient(tri[li].x, tri[li].y, tri[di].x, tri[di].y)
      grad.addColorStop(0, c0)
      grad.addColorStop(1, c1)
      fillPolygon(ctx, tri, grad)
      ctx.beginPath()
      ctx.moveTo(tri[0].x, tri[0].y)
      ctx.lineTo(tri[1].x, tri[1].y)
      ctx.lineTo(tri[2].x, tri[2].y)
      ctx.closePath()
      ctx.strokeStyle = edgeCol
      ctx.lineWidth = edgeW
      ctx.stroke()
    }

    // silhouette edge so the shard stays crisp against the glass
    ctx.beginPath()
    ctx.moveTo(base.x, base.y)
    ctx.lineTo(shoulder.x, shoulder.y)
    ctx.lineTo(tip.x, tip.y)
    ctx.lineTo(side.x, side.y)
    ctx.closePath()
    ctx.strokeStyle = rgbaFrom('#f6fcff', 0.86 * a)
    ctx.lineWidth = 1.05
    ctx.stroke()

    // internal refraction ridges and specular streaks
    strokeSegment(ctx, hub.x, hub.y, tip.x, tip.y, rgbaFrom('#ffffff', 0.82 * a), 1.25)
    strokeSegment(ctx, hub.x, hub.y, shoulder.x, shoulder.y, rgbaFrom('#ffffff', 0.62 * a), 0.85)
    strokeSegment(ctx, hub.x, hub.y, side.x, side.y, rgbaFrom('#ffffff', 0.4 * a), 0.8)
    strokeSegment(ctx, hub.x, hub.y, base.x, base.y, rgbaFrom('#ffffff', 0.34 * a), 0.7)
    var mx = (base.x + shoulder.x) * 0.5
    var my = (base.y + shoulder.y) * 0.5
    strokeSegment(ctx, (mx + shoulder.x) * 0.5, (my + shoulder.y) * 0.5, (hub.x + shoulder.x) * 0.5, (hub.y + shoulder.y) * 0.5, rgbaFrom('#ffffff', 0.72 * a), 1.4)
    var bx = base.x + (shoulder.x - base.x) * 0.32
    var by = base.y + (shoulder.y - base.y) * 0.32
    strokeSegment(ctx, bx, by, bx + (tip.x - base.x) * 0.4, by + (tip.y - base.y) * 0.4, rgbaFrom('#ffffff', 0.42 * a), 0.7)
    softEllipse(ctx, hub.x, hub.y, 3.2, 2.6, [
      [0, rgbaFrom('#ffffff', 0.85 * a)],
      [1, rgbaFrom('#ffffff', 0)]
    ])
  }

  function drawCluster(ctx, scene, cornerId, scale, alphaMul, salt) {
    var pal = scene.pal
    var w = scene.w
    var h = scene.h
    var S = clampNum(h * 0.26, 26, 108) * scene.clusterSize * scale
    var inset = scene.r * 0.34 + 1.5
    var map = cornerMapper(cornerId, w, h, inset)
    var rnd = mulberry32((scene.seed ^ hashString('cluster:' + cornerId) ^ Math.imul(salt, 40503)) >>> 0)
    var alpha = clampNum(scene.alphaScale * alphaMul, 0, 1.25)
    if (alpha <= 0.02) return

    function pt(u, v) { return map(u * S, v * S) }

    var main = {
      base: pt(-0.02 + rnd() * 0.04, 0.05 + rnd() * 0.04),
      shoulder: pt(0.5 + rnd() * 0.08, -0.03 + rnd() * 0.05),
      tip: pt(0.88 + rnd() * 0.1, 0.54 + rnd() * 0.1),
      side: pt(0.08 + rnd() * 0.06, 0.64 + rnd() * 0.08),
      hub: pt(0.34 + rnd() * 0.06, 0.28 + rnd() * 0.06)
    }
    var sub = {
      base: pt(0.04 + rnd() * 0.05, 0.16 + rnd() * 0.05),
      shoulder: pt(0.36 + rnd() * 0.06, 0.42 + rnd() * 0.06),
      tip: pt(0.14 + rnd() * 0.06, 0.9 + rnd() * 0.08),
      side: pt(-0.03 + rnd() * 0.04, 0.44 + rnd() * 0.06),
      hub: pt(0.12 + rnd() * 0.05, 0.44 + rnd() * 0.05)
    }
    var hubP = main.hub
    // wide transparent glass plate peeking out from under the shard pair
    var plate = {
      base: pt(0.3 + rnd() * 0.05, 0.4 + rnd() * 0.05),
      shoulder: pt(0.86 + rnd() * 0.06, 0.26 + rnd() * 0.05),
      tip: pt(0.94 + rnd() * 0.06, 0.64 + rnd() * 0.06),
      side: pt(0.42 + rnd() * 0.05, 0.78 + rnd() * 0.05),
      hub: pt(0.6 + rnd() * 0.05, 0.5 + rnd() * 0.05)
    }
    // thin angular wedge above the main shard
    var wedge = {
      base: pt(0.4 + rnd() * 0.05, 0.14 + rnd() * 0.04),
      shoulder: pt(0.82 + rnd() * 0.06, 0.06 + rnd() * 0.04),
      tip: pt(0.72 + rnd() * 0.06, 0.34 + rnd() * 0.05),
      side: pt(0.5 + rnd() * 0.05, 0.28 + rnd() * 0.04),
      hub: pt(0.6 + rnd() * 0.05, 0.2 + rnd() * 0.04)
    }

    // soft contact shadow under the crystal mass
    softEllipse(ctx, hubP.x + S * 0.14, hubP.y + S * 0.18, S * 1.0, S * 0.86, [
      [0, rgbaFrom('#22365c', 0.3 * alpha)],
      [0.55, rgbaFrom('#22365c', 0.13 * alpha)],
      [1, rgbaFrom('#22365c', 0)]
    ])
    // icy glow bed
    softEllipse(ctx, hubP.x, hubP.y, S * 1.15, S * 1.05, [
      [0, rgbaFrom(pal.clusterGlow, 0.5 * alpha)],
      [0.45, rgbaFrom(pal.clusterGlow, 0.22 * alpha)],
      [1, rgbaFrom(pal.clusterGlow, 0)]
    ])

    drawIceShard(ctx, scene, plate, alpha * 0.78, 0.04, rnd)
    drawIceShard(ctx, scene, wedge, alpha * 0.72, 0.08, rnd)
    drawIceShard(ctx, scene, sub, alpha * 0.92, -0.1, rnd)
    drawIceShard(ctx, scene, main, alpha, 0, rnd)

    // small splinter shards near the cluster
    for (var sp = 0; sp < 3; sp += 1) {
      var su = 0.42 + rnd() * 0.74
      var sv = 0.12 + rnd() * 0.82
      var base = pt(su, sv)
      var ss = S * (0.07 + rnd() * 0.08)
      var rot = rnd() * Math.PI * 2
      var spts = []
      for (var k = 0; k < 4; k += 1) {
        var ang = rot + (k * Math.PI * 2) / 4 + (rnd() - 0.5) * 0.4
        var rad = k % 2 === 0 ? ss : ss * (0.5 + rnd() * 0.25)
        spts.push({ x: base.x + Math.cos(ang) * rad, y: base.y + Math.sin(ang) * rad })
      }
      var sa2 = clampNum(alpha * 0.88, 0, 1)
      fillPolygon(ctx, spts, rgbaFrom('#eef8ff', 0.66 * sa2))
      strokeSegment(ctx, spts[0].x, spts[0].y, spts[2].x, spts[2].y, rgbaFrom(pal.clusterDeep, 0.55 * sa2), 0.7)
      ctx.beginPath()
      ctx.moveTo(spts[0].x, spts[0].y)
      for (var q = 1; q < spts.length; q += 1) ctx.lineTo(spts[q].x, spts[q].y)
      ctx.closePath()
      ctx.strokeStyle = rgbaFrom('#ffffff', 0.7 * sa2)
      ctx.lineWidth = 0.6
      ctx.stroke()
    }

    // inner refraction glow
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    softEllipse(ctx, hubP.x, hubP.y, S * 0.46, S * 0.4, [
      [0, rgbaFrom('#f4fbff', 0.4 * alpha)],
      [0.5, rgbaFrom('#cfe8ff', 0.16 * alpha)],
      [1, rgbaFrom('#cfe8ff', 0)]
    ])
    ctx.restore()

    // glints on hub + shoulder
    if (scene.glints.length < scene.maxGlints) {
      scene.glints.push({
        x: hubP.x, y: hubP.y,
        size: (2.8 + rnd() * 1.8) * (0.65 + 0.5 * scene.geoScale),
        phase: rnd() * 6.283,
        speed: 0.6 + rnd() * 1.1,
        alpha: 0.75,
        kind: 0
      })
    }
    if (scene.glints.length < scene.maxGlints) {
      var gp = main.shoulder
      scene.glints.push({
        x: gp.x, y: gp.y,
        size: (1.6 + rnd() * 1.4) * (0.65 + 0.5 * scene.geoScale),
        phase: rnd() * 6.283,
        speed: 0.9 + rnd() * 1.3,
        alpha: 0.6,
        kind: 0
      })
    }
  }

  function drawCrystalClusters(ctx, scene) {
    var placement = scene.tuning.crystalPlacement
    var primary = cornerIdsFor(placement)
    for (var i = 0; i < primary.length; i += 1) {
      var id = primary[i]
      var small = id === 'bottom-left' ? 0.72 : id === 'bottom-right' ? 0.62 : 1
      drawCluster(ctx, scene, id, small, 1, i + 3)
    }
    if (placement === 'diagonal') {
      drawCluster(ctx, scene, 'top-left', 0.3, 0.2, 19)
      drawCluster(ctx, scene, 'bottom-right', 0.32, 0.22, 23)
    }
  }

  /* -- grain + speckles --------------------------------------------------- */

  function drawGrain(ctx, scene) {
    var w = scene.w
    var h = scene.h
    var dpr = scene.dpr
    var pal = scene.pal
    var amount = scene.grainAmount
    if (amount <= 0.01) return
    var tile = getNoiseTile(scene.doc)
    if (tile && typeof ctx.createPattern === 'function' && typeof ctx.setTransform === 'function') {
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      var pat = ctx.createPattern(tile, 'repeat')
      if (pat) {
        ctx.globalAlpha = clampNum(0.46 * amount, 0, 1)
        ctx.fillStyle = pat
        ctx.fillRect(0, 0, Math.ceil(w * dpr), Math.ceil(h * dpr))
      }
      ctx.restore()
      if (typeof ctx.setTransform === 'function') ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    var rnd = mulberry32((scene.seed ^ 0x51ed27) >>> 0)
    var specs = scene.cornerSpecs
    var geo = scene.geoScale
    for (var s = 0; s < specs.length; s += 1) {
      var spec = specs[s]
      var count = Math.round(150 * Math.min(1.8, scene.densFactor) * spec.intensity * (0.7 + 0.5 * geo))
      for (var i = 0; i < count; i += 1) {
        var rr = Math.pow(rnd(), 1.5) * 0.95
        var theta = spec.ang1 + spec.delta * (0.03 + 0.94 * rnd())
        var x = spec.ax + Math.cos(theta) * rr * spec.reachX
        var y = spec.ay + Math.sin(theta) * rr * spec.reachY
        var f = specFade(spec, x, y)
        if (f < 0.03) continue
        var radius = (0.35 + rnd() * rnd() * 1.15) * (0.6 + 0.55 * geo)
        var a = f * (0.18 + rnd() * 0.5) * Math.min(1.3, scene.frostAlpha)
        if (a <= 0.015) continue
        ctx.fillStyle = rgbaFrom(pal.speck, a)
        ctx.beginPath()
        ctx.arc(x, y, radius, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    // sparse glass frost dust everywhere (very faint)
    var dust = Math.round(70 * Math.min(1.5, amount))
    for (var d = 0; d < dust; d += 1) {
      var dx = rnd() * w
      var dy = rnd() * h
      var da = (0.05 + rnd() * 0.12) * amount
      ctx.fillStyle = rgbaFrom(pal.speck, da)
      ctx.beginPath()
      ctx.arc(dx, dy, 0.4 + rnd() * 0.9, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  /* -- inner edge shading ------------------------------------------------- */

  function drawEdgeShading(ctx, scene) {
    var w = scene.w
    var h = scene.h
    var r = scene.r
    var dark = scene.dark
    // luminous top sheen inside the border
    var topH = Math.min(h * 0.16, 30)
    var g = ctx.createLinearGradient(0, 0, 0, topH)
    g.addColorStop(0, dark ? 'rgba(240,249,255,0.18)' : 'rgba(255,255,255,0.26)')
    g.addColorStop(1, 'rgba(240,249,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, topH)

    // soft inner glow on the side edges
    var sideW = Math.min(w * 0.06, 28)
    var gl = ctx.createLinearGradient(0, 0, sideW, 0)
    gl.addColorStop(0, dark ? 'rgba(226,242,255,0.16)' : 'rgba(255,255,255,0.24)')
    gl.addColorStop(1, 'rgba(226,242,255,0)')
    ctx.fillStyle = gl
    ctx.fillRect(0, 0, sideW, h)
    var gr = ctx.createLinearGradient(w, 0, w - sideW, 0)
    gr.addColorStop(0, dark ? 'rgba(220,238,255,0.14)' : 'rgba(255,255,255,0.24)')
    gr.addColorStop(1, 'rgba(220,238,255,0)')
    ctx.fillStyle = gr
    ctx.fillRect(w - sideW, 0, sideW, h)

    // clear luminous band along the bottom edge
    var botH = Math.max(h * 0.2, 12)
    var gb = ctx.createLinearGradient(0, h, 0, h - botH)
    gb.addColorStop(0, dark ? 'rgba(228,243,255,0.3)' : 'rgba(255,255,255,0.5)')
    gb.addColorStop(0.45, dark ? 'rgba(170,206,248,0.1)' : 'rgba(220,238,255,0.2)')
    gb.addColorStop(1, 'rgba(160,200,246,0)')
    ctx.fillStyle = gb
    ctx.fillRect(0, h - botH, w, botH)

    // bright reflection pool along the bottom center
    softEllipse(ctx, w * 0.5, h, Math.max(w * 0.27, 90), Math.max(h * 0.12, 8), [
      [0, dark ? 'rgba(238,249,255,0.46)' : 'rgba(255,255,255,0.55)'],
      [0.5, dark ? 'rgba(198,226,255,0.18)' : 'rgba(220,238,255,0.2)'],
      [1, 'rgba(198,226,255,0)']
    ])

    pathRoundRect(ctx, 0.8, 0.8, Math.max(0, w - 1.6), Math.max(0, h - 1.6), Math.max(0, r - 0.8))
    ctx.strokeStyle = dark ? 'rgba(240,250,255,0.42)' : 'rgba(255,255,255,0.5)'
    ctx.lineWidth = 1.4
    ctx.stroke()
  }

  /* -- SVG rim light layer ------------------------------------------------ */

  function roundRectPathD(x, y, w, h, r) {
    var rr = Math.max(0, Math.min(r, w / 2, h / 2))
    return 'M ' + (x + rr) + ',' + y +
      ' H ' + (x + w - rr) +
      ' A ' + rr + ',' + rr + ' 0 0 1 ' + (x + w) + ',' + (y + rr) +
      ' V ' + (y + h - rr) +
      ' A ' + rr + ',' + rr + ' 0 0 1 ' + (x + w - rr) + ',' + (y + h) +
      ' H ' + (x + rr) +
      ' A ' + rr + ',' + rr + ' 0 0 1 ' + x + ',' + (y + h - rr) +
      ' V ' + (y + rr) +
      ' A ' + rr + ',' + rr + ' 0 0 1 ' + (x + rr) + ',' + y + ' Z'
  }

  function stopsMarkup(stops) {
    var out = ''
    for (var i = 0; i < stops.length; i += 1) {
      out += '<stop offset="' + stops[i][0] + '" stop-color="' + stops[i][1] + '" stop-opacity="' + stops[i][2] + '"/>'
    }
    return out
  }

  function buildRimMarkup(scene, uid) {
    var w = scene.w
    var h = scene.h
    var r = scene.r
    var dark = scene.dark
    var gv = clampNum(scene.glowVis, 0, 1.75)
    var av = clampNum(scene.rimAlpha, 0.55, 1.3)
    var sv = clampNum(0.55 + 0.45 * scene.strengthVis, 0, 1.25)
    var t = 0.8
    var ri = Math.max(0, r - t)
    function id(name) { return 'orac-v2-frost-' + uid + '-' + name }

    var topStops = dark
      ? [[0, '#cfe8ff', 0.34], [0.05, '#f0f9ff', 0.85], [0.15, '#ffffff', 1], [0.34, '#eef9ff', 0.96], [0.5, '#e2f2ff', 0.86], [0.64, '#f2faff', 0.95], [0.79, '#ffffff', 1], [0.93, '#f8fdff', 1], [1, '#d4e8fb', 0.55]]
      : [[0, '#ffffff', 0.7], [0.3, '#ffffff', 0.95], [0.6, '#f2f9ff', 0.8], [0.8, '#ffffff', 0.98], [1, '#eef8ff', 0.7]]
    var bottomStops = dark
      ? [[0, '#f0faff', 0.7], [0.05, '#ffffff', 1], [0.15, '#e2f3ff', 0.9], [0.38, '#d2e8ff', 0.82], [0.55, '#e6f4ff', 0.92], [0.67, '#ffffff', 1], [0.8, '#eef9ff', 0.95], [0.94, '#ffffff', 1], [1, '#f0faff', 0.72]]
      : [[0, '#ffffff', 0.6], [0.3, '#ffffff', 0.85], [0.65, '#eaf6ff', 0.8], [1, '#ffffff', 0.9]]
    var leftStops = dark
      ? [[0, '#c6e2ff', 0.25], [0.3, '#bcd8f5', 0.18], [0.52, '#d6ecff', 0.55], [0.7, '#f6fcff', 0.95], [0.82, '#ffffff', 1], [1, '#e8f6ff', 0.9]]
      : [[0, '#ffffff', 0.5], [0.5, '#eaf6ff', 0.4], [0.8, '#ffffff', 0.85], [1, '#ffffff', 0.9]]
    var rightStops = dark
      ? [[0, '#ffffff', 0.85], [0.1, '#e0f2ff', 0.55], [0.35, '#aacaf0', 0.22], [0.68, '#c0dcfa', 0.35], [0.88, '#eefaff', 0.75], [1, '#ffffff', 0.92]]
      : [[0, '#ffffff', 0.8], [0.4, '#eef7ff', 0.45], [0.8, '#ffffff', 0.85], [1, '#ffffff', 0.9]]

    var topD = 'M ' + r + ',' + t + ' H ' + (w - r)
    var bottomD = 'M ' + r + ',' + (h - t) + ' H ' + (w - r)
    var leftD = 'M ' + t + ',' + r + ' V ' + (h - r)
    var rightD = 'M ' + (w - t) + ',' + r + ' V ' + (h - r)
    var tlD = 'M ' + t + ',' + r + ' A ' + ri + ',' + ri + ' 0 0 1 ' + r + ',' + t
    var trD = 'M ' + (w - r) + ',' + t + ' A ' + ri + ',' + ri + ' 0 0 1 ' + (w - t) + ',' + r
    var brD = 'M ' + (w - t) + ',' + (h - r) + ' A ' + ri + ',' + ri + ' 0 0 1 ' + (w - r) + ',' + (h - t)
    var blD = 'M ' + r + ',' + (h - t) + ' A ' + ri + ',' + ri + ' 0 0 1 ' + t + ',' + (h - r)

    var edgePaths =
      '<path d="' + topD + '" stroke="url(#' + id('gt') + ')"/>' +
      '<path d="' + bottomD + '" stroke="url(#' + id('gb') + ')"/>' +
      '<path d="' + leftD + '" stroke="url(#' + id('gl') + ')"/>' +
      '<path d="' + rightD + '" stroke="url(#' + id('gr') + ')"/>' +
      '<path d="' + tlD + '" stroke="' + (dark ? '#eaf7ff' : '#ffffff') + '" stroke-opacity="' + (0.85 * av) + '"/>' +
      '<path d="' + trD + '" stroke="#ffffff" stroke-opacity="' + (0.98 * av) + '"/>' +
      '<path d="' + brD + '" stroke="' + (dark ? '#eaf7ff' : '#ffffff') + '" stroke-opacity="' + (0.82 * av) + '"/>' +
      '<path d="' + blD + '" stroke="#ffffff" stroke-opacity="' + (1 * av) + '"/>'

    var crisp =
      '<g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" opacity="' + clampNum(av, 0, 1) + '">' + edgePaths + '</g>' +
      '<g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="0.9" opacity="' + clampNum(0.6 * av, 0, 1) + '" transform="translate(0 0)">' +
      '<path d="' + topD + '" stroke="url(#' + id('gt') + ')" transform="translate(0 1.4)"/>' +
      '<path d="' + bottomD + '" stroke="url(#' + id('gb') + ')" transform="translate(0 -1.4)"/>' +
      '<path d="' + leftD + '" stroke="url(#' + id('gl') + ')" transform="translate(1.4 0)"/>' +
      '<path d="' + rightD + '" stroke="url(#' + id('gr') + ')" transform="translate(-1.4 0)"/>' +
      '</g>'

    var bloom =
      '<g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="5.2" filter="url(#' + id('bloom') + ')" opacity="' + clampNum(0.95 * (0.6 + 0.4 * gv), 0, 1) + '">' + edgePaths + '</g>'

    var innerBevel = '<rect x="2.6" y="2.6" width="' + Math.max(0, w - 5.2) + '" height="' + Math.max(0, h - 5.2) + '" rx="' + Math.max(0, r - 2.6) + '" fill="none" stroke="url(#' + id('gi') + ')" stroke-width="1"/>'
    var innerBevel2 = '<rect x="3.8" y="3.8" width="' + Math.max(0, w - 7.6) + '" height="' + Math.max(0, h - 7.6) + '" rx="' + Math.max(0, r - 3.8) + '" fill="none" stroke="#ffffff" stroke-opacity="' + (dark ? 0.14 : 0.3) + '" stroke-width="0.7"/>'

    var bottomGlowRx = Math.max(w * 0.34, 110)
    var bottomGlowRy = Math.max(h * 0.16, 12)
    var topGlowRx = Math.max(w * 0.3, 110)
    var topGlowRy = Math.max(h * 0.08, 10)
    var flareR = Math.max(h * 0.36, 34)
    var topSheenH = Math.max(h * 0.2, 14)
    var bottomBandH = Math.max(h * 0.18, 14)
    var sideGlowW = Math.max(w * 0.06, 22)
    var sideGlowR = Math.max(w * 0.055, 20)

    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="100%" aria-hidden="true" ' +
      'style="position:absolute;left:0;top:0;width:100%;height:100%;display:block;overflow:visible;pointer-events:none">' +
      '<defs>' +
      '<linearGradient id="' + id('gt') + '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="' + w + '" y2="0">' + stopsMarkup(topStops) + '</linearGradient>' +
      '<linearGradient id="' + id('gb') + '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="' + w + '" y2="0">' + stopsMarkup(bottomStops) + '</linearGradient>' +
      '<linearGradient id="' + id('gl') + '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="' + h + '">' + stopsMarkup(leftStops) + '</linearGradient>' +
      '<linearGradient id="' + id('gr') + '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="' + h + '">' + stopsMarkup(rightStops) + '</linearGradient>' +
      '<linearGradient id="' + id('gi') + '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="' + w + '" y2="' + h + '">' +
      '<stop offset="0" stop-color="#ffffff" stop-opacity="' + (dark ? 0.52 : 0.7) + '"/>' +
      '<stop offset="0.45" stop-color="#d6ecff" stop-opacity="' + (dark ? 0.22 : 0.3) + '"/>' +
      '<stop offset="1" stop-color="#ffffff" stop-opacity="' + (dark ? 0.46 : 0.6) + '"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + id('ts') + '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="' + topSheenH + '">' +
      '<stop offset="0" stop-color="#dcefff" stop-opacity="' + (dark ? 0.28 : 0.3) + '"/>' +
      '<stop offset="1" stop-color="#dcefff" stop-opacity="0"/>' +
      '</linearGradient>' +
      '<radialGradient id="' + id('bg') + '" cx="0.5" cy="0.5" r="0.5">' +
      '<stop offset="0" stop-color="#ffffff" stop-opacity="' + (1.0 * sv) + '"/>' +
      '<stop offset="0.45" stop-color="#cfe6ff" stop-opacity="' + (0.68 * sv) + '"/>' +
      '<stop offset="1" stop-color="#9ac6f8" stop-opacity="0"/>' +
      '</radialGradient>' +
      '<radialGradient id="' + id('tg') + '" cx="0.5" cy="0.5" r="0.5">' +
      '<stop offset="0" stop-color="#e4f4ff" stop-opacity="' + (0.5 * sv) + '"/>' +
      '<stop offset="1" stop-color="#cfe8ff" stop-opacity="0"/>' +
      '</radialGradient>' +
      '<radialGradient id="' + id('fl') + '" cx="0.5" cy="0.5" r="0.5">' +
      '<stop offset="0" stop-color="#ffffff" stop-opacity="' + (0.55 * sv) + '"/>' +
      '<stop offset="0.5" stop-color="#d4ecff" stop-opacity="' + (0.22 * sv) + '"/>' +
      '<stop offset="1" stop-color="#d4ecff" stop-opacity="0"/>' +
      '</radialGradient>' +
      '<linearGradient id="' + id('bs') + '" gradientUnits="userSpaceOnUse" x1="' + w * 0.3 + '" y1="0" x2="' + w * 0.82 + '" y2="0">' +
      '<stop offset="0" stop-color="#ffffff" stop-opacity="0"/>' +
      '<stop offset="0.5" stop-color="#ffffff" stop-opacity="' + (0.72 * sv) + '"/>' +
      '<stop offset="1" stop-color="#ffffff" stop-opacity="0"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + id('bb') + '" gradientUnits="userSpaceOnUse" x1="0" y1="' + (h - bottomBandH) + '" x2="0" y2="' + h + '">' +
      '<stop offset="0" stop-color="#dcefff" stop-opacity="0"/>' +
      '<stop offset="1" stop-color="#ecf7ff" stop-opacity="' + (0.32 * sv) + '"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + id('hl') + '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="' + sideGlowW + '" y2="0">' +
      '<stop offset="0" stop-color="#e6f4ff" stop-opacity="' + (0.34 * sv) + '"/>' +
      '<stop offset="1" stop-color="#e6f4ff" stop-opacity="0"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + id('hr') + '" gradientUnits="userSpaceOnUse" x1="' + w + '" y1="0" x2="' + (w - sideGlowR) + '" y2="0">' +
      '<stop offset="0" stop-color="#e0f1ff" stop-opacity="' + (0.3 * sv) + '"/>' +
      '<stop offset="1" stop-color="#e0f1ff" stop-opacity="0"/>' +
      '</linearGradient>' +
      '<filter id="' + id('bloom') + '" x="-10%" y="-25%" width="120%" height="150%"><feGaussianBlur stdDeviation="3.2"/></filter>' +
      '<filter id="' + id('soft') + '" x="-40%" y="-120%" width="180%" height="340%"><feGaussianBlur stdDeviation="' + Math.max(4, Math.min(h * 0.03, 12)) + '"/></filter>' +
      '<filter id="' + id('soft2') + '" x="-40%" y="-120%" width="180%" height="340%"><feGaussianBlur stdDeviation="' + Math.max(2.5, Math.min(h * 0.018, 8)) + '"/></filter>' +
      '<clipPath id="' + id('cp') + '"><rect x="0" y="0" width="' + w + '" height="' + h + '" rx="' + r + '"/></clipPath>' +
      '</defs>' +
      '<g clip-path="url(#' + id('cp') + ')">' +
      '<rect x="0" y="0" width="' + w + '" height="' + topSheenH + '" fill="url(#' + id('ts') + ')" opacity="' + clampNum(0.5 + 0.2 * gv, 0, 1) + '"/>' +
      '<rect x="0" y="' + (h - bottomBandH) + '" width="' + w + '" height="' + bottomBandH + '" fill="url(#' + id('bb') + ')" opacity="' + clampNum(0.55 + 0.16 * gv, 0, 1) + '"/>' +
      '<rect x="0" y="0" width="' + sideGlowW + '" height="' + h + '" fill="url(#' + id('hl') + ')" opacity="' + clampNum(0.6 + 0.2 * gv, 0, 1.1) + '"/>' +
      '<rect x="' + (w - sideGlowR) + '" y="0" width="' + sideGlowR + '" height="' + h + '" fill="url(#' + id('hr') + ')" opacity="' + clampNum(0.55 + 0.2 * gv, 0, 1.05) + '"/>' +
      '<ellipse cx="' + (w * 0.5) + '" cy="' + (h * 1.01) + '" rx="' + bottomGlowRx + '" ry="' + bottomGlowRy + '" fill="url(#' + id('bg') + ')" filter="url(#' + id('soft') + ')" opacity="' + clampNum(0.74 + 0.2 * gv, 0, 1.15) + '"/>' +
      '<ellipse cx="' + (w * 0.45) + '" cy="' + (-h * 0.005) + '" rx="' + topGlowRx + '" ry="' + topGlowRy + '" fill="url(#' + id('tg') + ')" filter="url(#' + id('soft') + ')" opacity="' + clampNum(0.44 + 0.22 * gv, 0, 1.1) + '"/>' +
      '<path d="M ' + (w * 0.34) + ',' + (h - Math.max(4, h * 0.035)) + ' H ' + (w * 0.8) + '" fill="none" stroke="url(#' + id('bs') + ')" stroke-width="' + Math.max(1.6, h * 0.009) + '" filter="url(#' + id('soft2') + ')" opacity="' + clampNum(0.68 + 0.26 * gv, 0, 1.15) + '"/>' +
      '<ellipse cx="' + (w - r * 0.55) + '" cy="' + (r * 0.3) + '" rx="' + flareR + '" ry="' + (flareR * 0.78) + '" fill="url(#' + id('fl') + ')" filter="url(#' + id('soft2') + ')" opacity="' + clampNum(0.68 + 0.3 * gv, 0, 1.15) + '"/>' +
      '<ellipse cx="' + (r * 0.45) + '" cy="' + (h - r * 0.35) + '" rx="' + (flareR * 0.9) + '" ry="' + (flareR * 0.7) + '" fill="url(#' + id('fl') + ')" filter="url(#' + id('soft2') + ')" opacity="' + clampNum(0.58 + 0.26 * gv, 0, 1.1) + '"/>' +
      bloom +
      crisp +
      innerBevel +
      innerBevel2 +
      '</g>' +
      '<rect x="0.6" y="0.6" width="' + Math.max(0, w - 1.2) + '" height="' + Math.max(0, h - 1.2) + '" rx="' + Math.max(0, r - 0.6) + '" fill="none" stroke="' + (dark ? '#081a30' : '#5f7f9c') + '" stroke-opacity="' + (dark ? 0.32 : 0.14) + '" stroke-width="1"/>' +
      '</svg>'
    )

    function unused() { return roundRectPathD(0, 0, 1, 1, 0) }
  }

  /* -- animated fx layer -------------------------------------------------- */

  function renderFx(ctrl, now) {
    var ctx = ctrl.fxCtx
    var scene = ctrl.scene
    if (!ctx || !scene) return
    var w = scene.w
    var h = scene.h
    var dpr = scene.dpr
    var pal = scene.pal
    var mode = scene.tuning.crystalMode
    var glow = clampNum(0.45 + 0.55 * scene.glowVis, 0, 1.4)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    ctx.clearRect(0, 0, w, h)
    ctx.save()
    pathRoundRect(ctx, 0, 0, w, h, scene.r)
    ctx.clip()

    var elapsed = Math.max(0, now - ctrl.t0)
    var speed = ctrl.options.speed
    var t = elapsed * (0.00042 + 0.00115 * speed)
    var glintBoost = mode === 'shimmer' ? 1.35 : mode === 'grow' ? 0.85 : 1
    var glintSpeed = mode === 'shimmer' ? 1.5 : mode === 'grow' ? 0.72 : 1

    // slow drifting glass sheen
    var sweep = ((t * 0.055) % 1 + 1) % 1
    var sx = (-0.25 + sweep * 1.5) * w
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    softEllipse(ctx, sx, h * 0.36, Math.max(w * 0.16, 60), Math.max(h * 0.75, 30), [
      [0, 'rgba(210,234,255,' + (0.055 * glow).toFixed(3) + ')'],
      [0.55, 'rgba(190,222,255,' + (0.024 * glow).toFixed(3) + ')'],
      [1, 'rgba(190,222,255,0)']
    ])
    ctx.restore()

    // pointer-driven environment reflection
    if (ctrl.pointerCur) {
      var px = ctrl.pointerCur.x * w
      var py = ctrl.pointerCur.y * h
      var pr = Math.max(w * 0.24, h * 0.55)
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      softEllipse(ctx, px, py, pr, Math.max(h * 0.5, 46), [
        [0, 'rgba(190,224,255,' + (0.085 * glow).toFixed(3) + ')'],
        [0.5, 'rgba(160,205,250,' + (0.035 * glow).toFixed(3) + ')'],
        [1, 'rgba(160,205,250,0)']
      ])
      softEllipse(ctx, px, py, Math.max(pr * 0.32, 24), Math.max(h * 0.2, 16), [
        [0, 'rgba(235,248,255,' + (0.08 * glow).toFixed(3) + ')'],
        [1, 'rgba(235,248,255,0)']
      ])
      ctx.restore()
    }

    // grow mode: breathing icy light in the corners
    if (mode === 'grow') {
      var specs = scene.cornerSpecs
      for (var c = 0; c < specs.length && c < 4; c += 1) {
        var sp = specs[c]
        if (sp.intensity < 0.8) continue
        var breathe = 0.5 + 0.5 * Math.sin(t * 0.85 + c * 1.7)
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        softEllipse(ctx, sp.ax + Math.cos(sp.ang1 + sp.delta * 0.5) * sp.reachX * 0.25, sp.ay + Math.sin(sp.ang1 + sp.delta * 0.5) * sp.reachY * 0.25, sp.reachX * 0.5, sp.reachY * 0.7, [
          [0, 'rgba(190,228,255,' + ((0.05 + 0.07 * breathe) * glow * sp.intensity).toFixed(3) + ')'],
          [1, 'rgba(190,228,255,0)']
        ])
        ctx.restore()
      }
    }

    // twinkling glints
    var glints = scene.glints
    ctx.save()
    ctx.lineCap = 'round'
    for (var i = 0; i < glints.length; i += 1) {
      var g = glints[i]
      var wave = 0.5 + 0.5 * Math.sin(g.phase + elapsed * (0.00035 + 0.0014 * speed) * g.speed * 6.283 * glintSpeed)
      var tw = Math.pow(wave, 4.5)
      if (tw < 0.05) continue
      var a = clampNum(g.alpha * tw * glintBoost * (0.7 + 0.3 * glow), 0, 1)
      if (a < 0.04) continue
      var sz = g.size * (0.75 + 0.5 * tw) * (0.8 + 0.2 * glow)
      softEllipse(ctx, g.x, g.y, sz * 2.4, sz * 2.4, [
        [0, 'rgba(228,246,255,' + (a * 0.6).toFixed(3) + ')'],
        [0.45, 'rgba(170,215,255,' + (a * 0.2).toFixed(3) + ')'],
        [1, 'rgba(170,215,255,0)']
      ])
      if (g.kind === 0 || sz > 2.2) {
        var wl = Math.max(0.55, sz * 0.16)
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        ctx.strokeStyle = rgbaFrom('#ffffff', a)
        ctx.lineWidth = wl
        ctx.beginPath()
        ctx.moveTo(g.x - sz, g.y)
        ctx.lineTo(g.x + sz, g.y)
        ctx.moveTo(g.x, g.y - sz)
        ctx.lineTo(g.x, g.y + sz)
        ctx.stroke()
        ctx.restore()
      }
    }
    ctx.restore()

    ctx.restore()
  }

  /* -- DOM + controller --------------------------------------------------- */

  function measure(container, opts) {
    var w = opts.width
    var h = opts.height
    var rect = null
    try {
      if (container && typeof container.getBoundingClientRect === 'function') rect = container.getBoundingClientRect()
    } catch (error) {
      rect = null
    }
    if (rect && rect.width > 0.5) w = rect.width
    if (rect && rect.height > 0.5) h = rect.height
    return { w: Math.max(1, Math.round(w * 100) / 100), h: Math.max(1, Math.round(h * 100) / 100) }
  }

  function computeDpr() {
    var raw = root.devicePixelRatio
    var n = Number(raw)
    if (!isFinite(n) || n <= 0) n = 1
    return Math.min(2, Math.max(1, n))
  }

  function create(container, rawOptions) {
    var options = normalizeOptions(rawOptions)
    if (!container || typeof container.appendChild !== 'function') {
      return {
        update: function () {},
        setPointer: function () {},
        clearPointer: function () {},
        resize: function () {},
        dispose: function () {},
        diagnostics: function () { return { skin: SKIN_ID, webgl: false, layers: [], animated: false } }
      }
    }
    var doc = container.ownerDocument || root.document
    var uid = (uidCounter += 1)
    var ctrl = {
      disposed: false,
      options: options,
      doc: doc,
      container: container,
      layer: null,
      staticCanvas: null,
      staticCtx: null,
      fxCanvas: null,
      fxCtx: null,
      frostCanvas: null,
      frostCtx: null,
      rimHost: null,
      scene: null,
      width: options.width,
      height: options.height,
      radius: options.radius,
      dpr: computeDpr(),
      animated: false,
      raf: null,
      lastFrame: 0,
      t0: 0,
      pointerTarget: null,
      pointerCur: null,
      resizeObserver: null,
      mql: null,
      onMqlChange: null,
      onWindowResize: null,
      layers: []
    }

    function safeCtx(canvas) {
      if (!canvas || typeof canvas.getContext !== 'function') return null
      try {
        return canvas.getContext('2d')
      } catch (error) {
        return null
      }
    }

    function resizeCanvas(canvas, w, h, dpr) {
      if (!canvas) return
      var bw = Math.max(1, Math.round(w * dpr))
      var bh = Math.max(1, Math.round(h * dpr))
      if (canvas.width !== bw) canvas.width = bw
      if (canvas.height !== bh) canvas.height = bh
    }

    function buildDom() {
      var layer = doc.createElement('div')
      layer.className = 'orac-v2-layer'
      layer.setAttribute('data-material', SKIN_ID)
      layer.setAttribute('aria-hidden', 'true')
      layer.style.position = 'absolute'
      layer.style.inset = '0'
      layer.style.left = '0'
      layer.style.top = '0'
      layer.style.right = '0'
      layer.style.bottom = '0'
      layer.style.pointerEvents = 'none'
      layer.style.zIndex = '0'
      layer.style.overflow = 'hidden'
      layer.style.borderRadius = 'inherit'

      var staticCanvas = doc.createElement('canvas')
      staticCanvas.className = 'orac-v2-frosted-crystal-static'
      staticCanvas.setAttribute('aria-hidden', 'true')
      staticCanvas.style.position = 'absolute'
      staticCanvas.style.left = '0'
      staticCanvas.style.top = '0'
      staticCanvas.style.width = '100%'
      staticCanvas.style.height = '100%'
      staticCanvas.style.display = 'block'
      staticCanvas.style.pointerEvents = 'none'

      var fxCanvas = doc.createElement('canvas')
      fxCanvas.className = 'orac-v2-frosted-crystal-fx'
      fxCanvas.setAttribute('aria-hidden', 'true')
      fxCanvas.style.position = 'absolute'
      fxCanvas.style.left = '0'
      fxCanvas.style.top = '0'
      fxCanvas.style.width = '100%'
      fxCanvas.style.height = '100%'
      fxCanvas.style.display = 'block'
      fxCanvas.style.pointerEvents = 'none'

      var rimHost = doc.createElement('div')
      rimHost.className = 'orac-v2-frosted-crystal-rim'
      rimHost.setAttribute('aria-hidden', 'true')
      rimHost.style.position = 'absolute'
      rimHost.style.inset = '0'
      rimHost.style.left = '0'
      rimHost.style.top = '0'
      rimHost.style.width = '100%'
      rimHost.style.height = '100%'
      rimHost.style.display = 'block'
      rimHost.style.pointerEvents = 'none'

      layer.appendChild(staticCanvas)
      layer.appendChild(fxCanvas)
      layer.appendChild(rimHost)
      if (container.firstChild && typeof container.insertBefore === 'function') {
        container.insertBefore(layer, container.firstChild)
      } else {
        container.appendChild(layer)
      }
      ctrl.layer = layer
      ctrl.staticCanvas = staticCanvas
      ctrl.fxCanvas = fxCanvas
      ctrl.rimHost = rimHost
      ctrl.layers = ['glass', 'facets', 'mist', 'frost', 'crystal-cluster', 'grain', 'rim', 'fx']
    }

    function ensureOffscreen(w, h, dpr) {
      if (!ctrl.frostCanvas) {
        var fc = doc.createElement('canvas')
        fc.className = 'orac-v2-frosted-crystal-frost'
        ctrl.frostCanvas = fc
        ctrl.frostCtx = safeCtx(fc)
      }
      resizeCanvas(ctrl.frostCanvas, w, h, dpr)
    }

    function rebuild() {
      if (ctrl.disposed) return
      var size = measure(container, ctrl.options)
      var o = ctrl.options
      var radius = o.radius
      if (!isFinite(radius) || radius <= 0) radius = Math.min(size.w, size.h) * 0.08
      ctrl.width = size.w
      ctrl.height = size.h
      ctrl.radius = clampDef(radius, 14, 0, Math.min(size.w, size.h) / 2)
      ctrl.dpr = computeDpr()
      var scene = buildSceneBase(o, ctrl.width, ctrl.height, ctrl.radius)
      scene.dpr = ctrl.dpr
      scene.doc = doc
      scene.cornerSpecs = allCornerSpecs(scene)
      scene.glints = []
      ctrl.scene = scene

      resizeCanvas(ctrl.staticCanvas, scene.w, scene.h, scene.dpr)
      resizeCanvas(ctrl.fxCanvas, scene.w, scene.h, scene.dpr)
      ensureOffscreen(scene.w, scene.h, scene.dpr)

      ctrl.staticCtx = safeCtx(ctrl.staticCanvas)
      ctrl.fxCtx = safeCtx(ctrl.fxCanvas)
      paintStatic(ctrl, scene)

      if (ctrl.rimHost) {
        try {
          ctrl.rimHost.innerHTML = buildRimMarkup(scene, uid)
        } catch (error) {
          ctrl.rimHost.innerHTML = ''
        }
      }
      renderFx(ctrl, ctrl.t0 + 900)
    }

    function paintStatic(ctrlArg, scene) {
      var ctx = ctrlArg.staticCtx
      if (!ctx) return
      var w = scene.w
      var h = scene.h
      var r = scene.r
      var dpr = scene.dpr
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, Math.ceil(w * dpr), Math.ceil(h * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.save()
      pathRoundRect(ctx, 0, 0, w, h, r)
      ctx.clip()
      drawBody(ctx, scene)
      drawInteriorFacets(ctx, scene)
      drawCornerMist(ctx, scene)
      drawFrostLayer(ctrlArg, scene)
      if (ctrlArg.frostCanvas) {
        var blurPx = clampNum(3.6 * Math.max(0.55, scene.geoScale * 0.8), 2, 8)
        ctx.save()
        try { ctx.filter = 'blur(' + blurPx.toFixed(2) + 'px)' } catch (error) { /* ignore */ }
        ctx.globalAlpha = 0.95
        ctx.drawImage(ctrlArg.frostCanvas, 0, 0, w, h)
        ctx.restore()
        ctx.save()
        ctx.globalAlpha = 0.96
        ctx.drawImage(ctrlArg.frostCanvas, 0, 0, w, h)
        ctx.restore()
      }
      drawCrystalClusters(ctx, scene)
      drawGrain(ctx, scene)
      drawEdgeShading(ctx, scene)
      ctx.restore()
    }

    function nowMs() {
      if (root.performance && typeof root.performance.now === 'function') return root.performance.now()
      return Date.now()
    }

    function frame(ts) {
      if (ctrl.disposed) {
        ctrl.raf = null
        return
      }
      ctrl.raf = null
      if (!ctrl.animated) return
      var now = typeof ts === 'number' && isFinite(ts) ? ts : nowMs()
      if (now - ctrl.lastFrame >= 28) {
        ctrl.lastFrame = now
        // ease pointer
        if (ctrl.pointerTarget) {
          if (!ctrl.pointerCur) ctrl.pointerCur = { x: ctrl.pointerTarget.x, y: ctrl.pointerTarget.y }
          else {
            ctrl.pointerCur.x += (ctrl.pointerTarget.x - ctrl.pointerCur.x) * 0.16
            ctrl.pointerCur.y += (ctrl.pointerTarget.y - ctrl.pointerCur.y) * 0.16
          }
        } else if (ctrl.pointerCur) {
          ctrl.pointerCur = null
        }
        renderFx(ctrl, now)
      }
      schedule()
    }

    function schedule() {
      if (!ctrl.animated || ctrl.disposed || ctrl.raf !== null) return
      if (typeof root.requestAnimationFrame !== 'function') {
        ctrl.animated = false
        return
      }
      ctrl.raf = root.requestAnimationFrame(frame)
    }

    function syncAnimation() {
      if (ctrl.disposed) return
      var o = ctrl.options
      var mqlReduced = !!(ctrl.mql && ctrl.mql.matches)
      var canAnimate = o.motion && !o.reducedMotion && !mqlReduced && o.speed > 0 && typeof root.requestAnimationFrame === 'function'
      var was = ctrl.animated
      ctrl.animated = !!canAnimate
      if (!ctrl.animated) {
        if (ctrl.raf !== null && typeof root.cancelAnimationFrame === 'function') {
          try { root.cancelAnimationFrame(ctrl.raf) } catch (error) { /* ignore */ }
        }
        ctrl.raf = null
        if (was) renderFx(ctrl, ctrl.t0 + 900)
        else if (!was) renderFx(ctrl, ctrl.t0 + 900)
        return
      }
      if (!was) {
        var now = nowMs()
        ctrl.t0 = now
        ctrl.lastFrame = 0
        ctrl.raf = null
        schedule()
      } else if (ctrl.raf === null) {
        schedule()
      }
    }

    function update(next) {
      if (ctrl.disposed) return
      ctrl.options = mergeOptions(ctrl.options, next)
      rebuild()
      syncAnimation()
    }

    function setPointer(nx, ny) {
      if (ctrl.disposed) return
      var x = Number(nx)
      var y = Number(ny)
      if (!isFinite(x) || !isFinite(y)) return
      ctrl.pointerTarget = { x: clampDef(x, 0.5, 0, 1), y: clampDef(y, 0.5, 0, 1) }
      if (!ctrl.animated) {
        if (!ctrl.pointerCur) ctrl.pointerCur = { x: ctrl.pointerTarget.x, y: ctrl.pointerTarget.y }
        else { ctrl.pointerCur.x = ctrl.pointerTarget.x; ctrl.pointerCur.y = ctrl.pointerTarget.y }
        renderFx(ctrl, ctrl.t0 + 900)
      }
    }

    function clearPointer() {
      if (ctrl.disposed) return
      ctrl.pointerTarget = null
      ctrl.pointerCur = null
      if (!ctrl.animated) renderFx(ctrl, ctrl.t0 + 900)
    }

    function resize() {
      if (ctrl.disposed) return
      var size = measure(container, ctrl.options)
      if (Math.abs(size.w - ctrl.width) < 0.5 && Math.abs(size.h - ctrl.height) < 0.5) return
      rebuild()
    }

    function dispose() {
      if (ctrl.disposed) return
      ctrl.disposed = true
      ctrl.animated = false
      if (ctrl.raf !== null && typeof root.cancelAnimationFrame === 'function') {
        try { root.cancelAnimationFrame(ctrl.raf) } catch (error) { /* ignore */ }
      }
      ctrl.raf = null
      if (ctrl.resizeObserver && typeof ctrl.resizeObserver.disconnect === 'function') {
        try { ctrl.resizeObserver.disconnect() } catch (error) { /* ignore */ }
      }
      ctrl.resizeObserver = null
      if (ctrl.onWindowResize && typeof root.removeEventListener === 'function') {
        try { root.removeEventListener('resize', ctrl.onWindowResize) } catch (error) { /* ignore */ }
      }
      ctrl.onWindowResize = null
      if (ctrl.mql && ctrl.onMqlChange) {
        try {
          if (typeof ctrl.mql.removeEventListener === 'function') ctrl.mql.removeEventListener('change', ctrl.onMqlChange)
          else if (typeof ctrl.mql.removeListener === 'function') ctrl.mql.removeListener(ctrl.onMqlChange)
        } catch (error) { /* ignore */ }
      }
      ctrl.mql = null
      ctrl.onMqlChange = null
      if (ctrl.layer) {
        if (ctrl.layer.parentNode && typeof ctrl.layer.parentNode.removeChild === 'function') {
          ctrl.layer.parentNode.removeChild(ctrl.layer)
        } else if (typeof ctrl.layer.remove === 'function') {
          ctrl.layer.remove()
        }
      }
      ctrl.layer = null
      ctrl.staticCanvas = null
      ctrl.fxCanvas = null
      ctrl.rimHost = null
      ctrl.staticCtx = null
      ctrl.fxCtx = null
      ctrl.frostCanvas = null
      ctrl.frostCtx = null
      ctrl.scene = null
      ctrl.layers = []
    }

    function diagnostics() {
      return {
        skin: SKIN_ID,
        webgl: false,
        layers: ctrl.layers.slice(),
        animated: !!ctrl.animated
      }
    }

    // observers
    try {
      var ResizeObs = root.ResizeObserver || (typeof ResizeObserver !== 'undefined' ? ResizeObserver : null)
      if (typeof ResizeObs === 'function') {
        ctrl.resizeObserver = new ResizeObs(function () {
          if (!ctrl.disposed) resize()
        })
        if (typeof ctrl.resizeObserver.observe === 'function') ctrl.resizeObserver.observe(container)
      } else if (typeof root.addEventListener === 'function') {
        ctrl.onWindowResize = function () { resize() }
        root.addEventListener('resize', ctrl.onWindowResize)
      }
    } catch (error) {
      ctrl.resizeObserver = null
    }

    ctrl.onMqlChange = function () {
      if (!ctrl.disposed) syncAnimation()
    }
    try {
      if (typeof root.matchMedia === 'function') {
        ctrl.mql = root.matchMedia('(prefers-reduced-motion: reduce)')
        if (ctrl.mql) {
          if (typeof ctrl.mql.addEventListener === 'function') ctrl.mql.addEventListener('change', ctrl.onMqlChange)
          else if (typeof ctrl.mql.addListener === 'function') ctrl.mql.addListener(ctrl.onMqlChange)
        }
      }
    } catch (error) {
      ctrl.mql = null
    }

    buildDom()
    ctrl.t0 = nowMs()
    rebuild()
    syncAnimation()

    return {
      update: update,
      setPointer: setPointer,
      clearPointer: clearPointer,
      resize: resize,
      dispose: dispose,
      diagnostics: diagnostics
    }
  }

  var material = {
    id: SKIN_ID,
    version: VERSION,
    defaults: DEFAULTS,
    normalizeOptions: normalizeOptions,
    create: create
  }

  root.OrcaSkinV2Materials = root.OrcaSkinV2Materials || {}
  root.OrcaSkinV2Materials[material.id] = material
})(typeof window !== 'undefined' ? window : globalThis)
