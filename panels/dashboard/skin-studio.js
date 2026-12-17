/*
 * Procedural Skin Studio runtime.
 *
 * A classic script on purpose, like `frosted-crystal.js`: the Token Lens panel
 * is loaded from a file:// URL (where ES modules are blocked) and the CDP
 * injector evaluates this file as a string inside Orca's renderer. It defines
 * `window.OrcaSkinStudio` and, for compatibility with the existing injector
 * and bootstrap, `window.OrcaFrostedCrystal`.
 *
 * Twelve skins share one controller, one canvas and one lifecycle:
 *
 *   frosted-crystal   translucent ice glass + dendrite frost + faceted shards
 *   aurora-glass      deep blue-violet glass + silk aurora ribbons
 *   liquid-metal-skin graphite body + mercury blobs + polished bevel
 *   pixel-neon        deep purple-black + neon border + crisp pixel matrix
 *
 * Everything is generated from a seeded model at runtime. `skins.json` only
 * carries a static gallery preview; the composer never paints it.
 *
 * `attach()` owns one canvas, one ResizeObserver, one IntersectionObserver and
 * one timer. `dispose()` removes every listener, observer and node it created.
 */
;(function (root) {
  'use strict'

  var VERSION = 1
  // The injector compares this revision with the live controller and recreates
  // it when the engine changed, so a UI apply never keeps a stale renderer.
  var REVISION = 6

  var SKINS = [
    'frosted-crystal',
    'aurora-glass',
    'liquid-metal-skin',
    'pixel-neon',
    'nebula',
    'ripple',
    'obsidian',
    'dawn',
    'cyber',
    'jade',
    'silk',
    'lava'
  ]
  var PLACEMENTS = [
    'diagonal',
    'bottom-left',
    'top-right',
    'all',
    'top-left',
    'bottom-right',
    'four-corners',
    'top',
    'bottom',
    'free'
  ]
  var MOTIONS = ['static', 'flow', 'breathe', 'twinkle', 'pointer']
  var TRIGGERS = ['content', 'focus', 'always', 'working']
  var CRYSTAL_MODES = ['static', 'grow', 'shimmer']
  var PIXEL_DECORATIONS = ['none', 'cat', 'planet', 'star']

  var DEFAULTS = {
    skin: 'frosted-crystal',
    color: '#bfe4f2',
    secondary: '#8b7cf6',
    backgroundOpacity: 62,
    materialStrength: 60,
    textureDensity: 55,
    borderWidth: 1.5,
    cornerRadius: 0,
    decorationCoverage: 55,
    glow: 45,
    placement: 'diagonal',
    motion: 'flow',
    trigger: 'always',
    veil: 35,
    seed: 0,

    // crystal
    density: 55,
    opacity: 62,
    reach: 52,
    grain: 45,
    complexity: 58,
    mode: 'static',
    size: 50,
    refraction: 55,

    // aurora
    auroraBandCount: 5,
    auroraFlowSpeed: 35,
    auroraColorBlend: 70,
    auroraWaveAmplitude: 45,

    // liquid metal skin
    metalSkinRoughness: 30,
    metalSkinReflection: 78,
    metalSkinDispersion: 24,
    metalSkinDeform: 40,

    // pixel neon
    pixelNeonSize: 8,
    pixelNeonDensity: 55,
    pixelNeonFlicker: 2,
    pixelNeonDecoration: 'none',

    // V3 materials
    nebulaDensity: 55,
    nebulaGlow: 60,
    nebulaStars: 45,
    nebulaBand: 55,
    rippleFrequency: 50,
    rippleCaustic: 55,
    rippleRefraction: 50,
    rippleFlow: 45,
    obsidianFacet: 55,
    obsidianWidth: 45,
    obsidianReflection: 60,
    obsidianSharpness: 55,
    dawnFog: 55,
    dawnSunGlow: 50,
    dawnHorizon: 50,
    dawnSunSize: 40,
    cyberCircuit: 50,
    cyberMatrix: 55,
    cyberFlicker: 35,
    cyberEdgeGlow: 50,
    jadeVein: 50,
    jadeMineral: 55,
    jadeGold: 45,
    jadeTranslucency: 55,
    silkFold: 55,
    silkFoldDepth: 50,
    silkSheen: 55,
    silkFlow: 45,
    lavaCrack: 55,
    lavaHeat: 55,
    lavaCrystal: 50,
    lavaGlow: 55
  }

  var MAX_BRANCH_DEPTH = 3
  var MAX_SEGMENTS = 2200
  var MAX_PRIMITIVES = 4200
  var MAX_PIXEL_BLOCKS = 1800
  var CRYSTAL_FPS = 24
  var SCENE_FPS = 30
  var GROW_MS = 7200
  var HOLD_MS = 2400
  var FADE_MS = 3200

  /* -- small helpers ------------------------------------------------------ */

  function clamp(value, fallback, min, max) {
    var number = Number(value)
    if (!isFinite(number)) return fallback
    return Math.min(max, Math.max(min, number))
  }

  function round1(value) {
    return Math.round(value * 10) / 10
  }

  function round3(value) {
    return Math.round(value * 1000) / 1000
  }

  function normalizeHex(value, fallback) {
    var base = typeof fallback === 'string' ? fallback : DEFAULTS.color
    if (typeof value !== 'string') return base
    var text = value.trim().toLowerCase()
    if (/^#[0-9a-f]{6}$/.test(text)) return text
    if (/^#[0-9a-f]{3}$/.test(text)) {
      return '#' + text.charAt(1) + text.charAt(1) + text.charAt(2) + text.charAt(2) + text.charAt(3) + text.charAt(3)
    }
    return base
  }

  function normalizeConfig(raw) {
    var input = raw && typeof raw === 'object' ? raw : {}
    var skin = SKINS.indexOf(input.skin) >= 0 ? input.skin : DEFAULTS.skin
    var color = normalizeHex(input.color !== undefined ? input.color : input.crystalColor)
    var secondary = normalizeHex(
      input.secondary !== undefined ? input.secondary : DEFAULTS.secondary,
      DEFAULTS.secondary
    )
    var placement = PLACEMENTS.indexOf(input.placement) >= 0 ? input.placement : DEFAULTS.placement
    var motion = MOTIONS.indexOf(input.motion) >= 0 ? input.motion : DEFAULTS.motion
    var trigger = TRIGGERS.indexOf(input.trigger) >= 0 ? input.trigger : DEFAULTS.trigger
    var mode = CRYSTAL_MODES.indexOf(input.mode) >= 0 ? input.mode : DEFAULTS.mode
    var decoration =
      PIXEL_DECORATIONS.indexOf(input.pixelNeonDecoration) >= 0
        ? input.pixelNeonDecoration
        : DEFAULTS.pixelNeonDecoration
    return {
      skin: skin,
      color: color,
      secondary: secondary,
      backgroundOpacity: clamp(input.backgroundOpacity, DEFAULTS.backgroundOpacity, 0, 100),
      materialStrength: clamp(input.materialStrength, DEFAULTS.materialStrength, 0, 100),
      textureDensity: clamp(input.textureDensity, DEFAULTS.textureDensity, 0, 100),
      borderWidth: clamp(input.borderWidth, DEFAULTS.borderWidth, 0, 6),
      cornerRadius: clamp(input.cornerRadius, DEFAULTS.cornerRadius, 0, 40),
      decorationCoverage: clamp(input.decorationCoverage, DEFAULTS.decorationCoverage, 0, 100),
      glow: clamp(input.glow, DEFAULTS.glow, 0, 100),
      placement: placement,
      motion: motion,
      trigger: trigger,
      veil: clamp(input.veil, DEFAULTS.veil, 0, 90),
      seed: isFinite(Number(input.seed)) ? Math.floor(Number(input.seed)) : 0,

      density: clamp(input.density !== undefined ? input.density : input.crystalDensity, DEFAULTS.density, 0, 100),
      opacity: clamp(input.opacity !== undefined ? input.opacity : input.crystalOpacity, DEFAULTS.opacity, 0, 100),
      reach: clamp(input.reach !== undefined ? input.reach : input.crystalReach, DEFAULTS.reach, 0, 100),
      grain: clamp(input.grain !== undefined ? input.grain : input.crystalGrain, DEFAULTS.grain, 0, 100),
      complexity: clamp(input.complexity !== undefined ? input.complexity : input.crystalComplexity, DEFAULTS.complexity, 0, 100),
      mode: mode,
      size: clamp(input.size !== undefined ? input.size : input.crystalSize, DEFAULTS.size, 0, 100),
      refraction: clamp(input.refraction !== undefined ? input.refraction : input.crystalRefraction, DEFAULTS.refraction, 0, 100),

      auroraBandCount: Math.round(clamp(input.auroraBandCount, DEFAULTS.auroraBandCount, 1, 10)),
      auroraFlowSpeed: clamp(input.auroraFlowSpeed, DEFAULTS.auroraFlowSpeed, 0, 100),
      auroraColorBlend: clamp(input.auroraColorBlend, DEFAULTS.auroraColorBlend, 0, 100),
      auroraWaveAmplitude: clamp(input.auroraWaveAmplitude, DEFAULTS.auroraWaveAmplitude, 0, 100),

      metalSkinRoughness: clamp(input.metalSkinRoughness, DEFAULTS.metalSkinRoughness, 0, 100),
      metalSkinReflection: clamp(input.metalSkinReflection, DEFAULTS.metalSkinReflection, 0, 100),
      metalSkinDispersion: clamp(input.metalSkinDispersion, DEFAULTS.metalSkinDispersion, 0, 100),
      metalSkinDeform: clamp(input.metalSkinDeform, DEFAULTS.metalSkinDeform, 0, 100),

      pixelNeonSize: Math.round(clamp(input.pixelNeonSize, DEFAULTS.pixelNeonSize, 4, 16)),
      pixelNeonDensity: clamp(input.pixelNeonDensity, DEFAULTS.pixelNeonDensity, 0, 100),
      pixelNeonFlicker: clamp(input.pixelNeonFlicker, DEFAULTS.pixelNeonFlicker, 0, 10),
      pixelNeonDecoration: decoration,

      nebulaDensity: clamp(input.nebulaDensity, DEFAULTS.nebulaDensity, 0, 100),
      nebulaGlow: clamp(input.nebulaGlow, DEFAULTS.nebulaGlow, 0, 100),
      nebulaStars: clamp(input.nebulaStars, DEFAULTS.nebulaStars, 0, 100),
      nebulaBand: clamp(input.nebulaBand, DEFAULTS.nebulaBand, 0, 100),
      rippleFrequency: clamp(input.rippleFrequency, DEFAULTS.rippleFrequency, 0, 100),
      rippleCaustic: clamp(input.rippleCaustic, DEFAULTS.rippleCaustic, 0, 100),
      rippleRefraction: clamp(input.rippleRefraction, DEFAULTS.rippleRefraction, 0, 100),
      rippleFlow: clamp(input.rippleFlow, DEFAULTS.rippleFlow, 0, 100),
      obsidianFacet: clamp(input.obsidianFacet, DEFAULTS.obsidianFacet, 0, 100),
      obsidianWidth: clamp(input.obsidianWidth, DEFAULTS.obsidianWidth, 0, 100),
      obsidianReflection: clamp(input.obsidianReflection, DEFAULTS.obsidianReflection, 0, 100),
      obsidianSharpness: clamp(input.obsidianSharpness, DEFAULTS.obsidianSharpness, 0, 100),
      dawnFog: clamp(input.dawnFog, DEFAULTS.dawnFog, 0, 100),
      dawnSunGlow: clamp(input.dawnSunGlow, DEFAULTS.dawnSunGlow, 0, 100),
      dawnHorizon: clamp(input.dawnHorizon, DEFAULTS.dawnHorizon, 0, 100),
      dawnSunSize: clamp(input.dawnSunSize, DEFAULTS.dawnSunSize, 0, 100),
      cyberCircuit: clamp(input.cyberCircuit, DEFAULTS.cyberCircuit, 0, 100),
      cyberMatrix: clamp(input.cyberMatrix, DEFAULTS.cyberMatrix, 0, 100),
      cyberFlicker: clamp(input.cyberFlicker, DEFAULTS.cyberFlicker, 0, 100),
      cyberEdgeGlow: clamp(input.cyberEdgeGlow, DEFAULTS.cyberEdgeGlow, 0, 100),
      jadeVein: clamp(input.jadeVein, DEFAULTS.jadeVein, 0, 100),
      jadeMineral: clamp(input.jadeMineral, DEFAULTS.jadeMineral, 0, 100),
      jadeGold: clamp(input.jadeGold, DEFAULTS.jadeGold, 0, 100),
      jadeTranslucency: clamp(input.jadeTranslucency, DEFAULTS.jadeTranslucency, 0, 100),
      silkFold: clamp(input.silkFold, DEFAULTS.silkFold, 0, 100),
      silkFoldDepth: clamp(input.silkFoldDepth, DEFAULTS.silkFoldDepth, 0, 100),
      silkSheen: clamp(input.silkSheen, DEFAULTS.silkSheen, 0, 100),
      silkFlow: clamp(input.silkFlow, DEFAULTS.silkFlow, 0, 100),
      lavaCrack: clamp(input.lavaCrack, DEFAULTS.lavaCrack, 0, 100),
      lavaHeat: clamp(input.lavaHeat, DEFAULTS.lavaHeat, 0, 100),
      lavaCrystal: clamp(input.lavaCrystal, DEFAULTS.lavaCrystal, 0, 100),
      lavaGlow: clamp(input.lavaGlow, DEFAULTS.lavaGlow, 0, 100)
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

  function hashAt(seed, index) {
    var value = Math.imul((seed ^ (index * 374761393)) >>> 0, 2246822519) >>> 0
    value = Math.imul((value ^ (value >>> 13)) >>> 0, 3266489917) >>> 0
    return ((value ^ (value >>> 16)) >>> 0) / 4294967296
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

  function rgba(hex, alpha) {
    var rgb = parseHex(hex)
    return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + Math.max(0, Math.min(1, alpha)).toFixed(3) + ')'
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

  /** Clamp any picked colour into pale ice so crystal never becomes neon. */
  function icyColor(hex, theme) {
    var hsl = rgbToHsl(parseHex(hex))
    var s = Math.min(hsl.s, theme === 'dark' ? 0.4 : 0.34)
    var l = Math.max(theme === 'dark' ? 0.56 : 0.7, Math.min(theme === 'dark' ? 0.8 : 0.92, hsl.l))
    return hslToHex({ h: hsl.h, s: s, l: l })
  }

  function crystalPalette(color, theme) {
    var ice = icyColor(normalizeHex(color), theme)
    if (theme === 'dark') {
      return {
        line: mixHex(ice, '#ffffff', 0.46),
        lineAlt: mixHex(ice, '#d8f1fb', 0.3),
        grain: mixHex(ice, '#ffffff', 0.64),
        dot: mixHex(ice, '#dff4fc', 0.46),
        surface: '#0e161d',
        edge: mixHex(ice, '#ffffff', 0.72)
      }
    }
    return {
      line: mixHex(ice, '#6b8394', 0.42),
      lineAlt: mixHex(ice, '#8fa6b6', 0.35),
      grain: mixHex(ice, '#7890a0', 0.3),
      dot: mixHex(ice, '#ffffff', 0.5),
      surface: '#fbfdfe',
      edge: mixHex(ice, '#ffffff', 0.66)
    }
  }

  /** Aurora ribbon colours: cyan, blue, violet, pale pink, mixed with the picks. */
  function auroraPalette(cfg) {
    var blend = cfg.auroraColorBlend / 100
    var base = cfg.color
    var second = cfg.secondary
    var raw = ['#67e8f9', '#34d399', '#38bdf8', '#60a5fa', '#a78bfa', '#f0abfc', '#f5c7e8']
    var out = []
    for (var index = 0; index < raw.length; index += 1) {
      var tint = raw[index]
      var mixed = mixHex(tint, index % 2 ? second : base, 0.08 + blend * 0.14)
      out.push(mixed)
    }
    return out
  }

  function liquidPalette(cfg, theme) {
    var primary = normalizeHex(cfg.color)
    var secondary = normalizeHex(cfg.secondary)
    if (theme === 'dark') {
      return {
        body: '#0a0c10',
        deep: '#05060a',
        graphite: '#161b21',
        silver: mixHex(primary, '#ffffff', 0.68),
        silverAlt: mixHex('#dbe4ec', primary, 0.32),
        dark: '#232a32',
        rim: mixHex(primary, '#ffffff', 0.8)
      }
    }
    return {
      body: '#e9edf1',
      deep: '#c8d0d8',
      graphite: '#b7c0c9',
      silver: mixHex(primary, '#ffffff', 0.8),
      silverAlt: mixHex('#ffffff', primary, 0.42),
      dark: '#7b8792',
      rim: mixHex(primary, '#ffffff', 0.9)
    }
  }

  function neonPalette(cfg) {
    var primary = normalizeHex(cfg.color)
    var second = normalizeHex(cfg.secondary)
    return {
      cyan: mixHex('#22d3ee', primary, 0.24),
      blue: mixHex('#60a5fa', primary, 0.16),
      violet: mixHex('#8b5cf6', second, 0.2),
      magenta: mixHex('#e879f9', second, 0.14),
      white: '#f5f9ff'
    }
  }

  /* -- placement ---------------------------------------------------------- */

  function cornerIdsFor(placement) {
    if (placement === 'top-left') return ['top-left']
    if (placement === 'top-right') return ['top-right']
    if (placement === 'bottom-left') return ['bottom-left']
    if (placement === 'bottom-right') return ['bottom-right']
    if (placement === 'top') return ['top-left', 'top-right']
    if (placement === 'bottom') return ['bottom-left', 'bottom-right']
    if (placement === 'four-corners' || placement === 'all' || placement === 'free') {
      return ['bottom-left', 'top-right', 'top-left', 'bottom-right']
    }
    return ['bottom-left', 'top-right']
  }

  /**
   * Each corner has one edge tangent and one inward direction. Both are unit
   * vectors in canvas coordinates, so one generator works at all four corners.
   */
  function cornerSpec(id, width, height) {
    if (id === 'top-right') {
      return { id: id, x: width, y: 0, ex: -1, ey: 0, ix: 0, iy: 1, sx: -1, sy: 1 }
    }
    if (id === 'top-left') {
      return { id: id, x: 0, y: 0, ex: 1, ey: 0, ix: 0, iy: 1, sx: 1, sy: 1 }
    }
    if (id === 'bottom-right') {
      return { id: id, x: width, y: height, ex: -1, ey: 0, ix: 0, iy: -1, sx: -1, sy: -1 }
    }
    return { id: id, x: 0, y: height, ex: 1, ey: 0, ix: 0, iy: -1, sx: 1, sy: -1 }
  }

  function cornerFade(x, y, spec, rx, ry) {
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

  function tracePolygon(ctx, points) {
    if (!points.length) return
    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)
    for (var index = 1; index < points.length; index += 1) {
      ctx.lineTo(points[index].x, points[index].y)
    }
    ctx.closePath()
  }

  /* -- model generation --------------------------------------------------- */

  function modelHeader(config, width, height, salt) {
    var cfg = normalizeConfig(config)
    var w = Math.max(1, Math.round(Number(width) || 1))
    var h = Math.max(1, Math.round(Number(height) || 1))
    var safeSalt = isFinite(Number(salt)) ? Math.floor(Number(salt)) : 0
    var seed = hashString([
      cfg.skin,
      cfg.color,
      cfg.secondary,
      cfg.placement,
      cfg.density,
      cfg.size,
      cfg.textureDensity,
      w,
      h,
      safeSalt
    ].join('|'))
    return {
      skin: cfg.skin,
      width: w,
      height: h,
      seed: seed,
      config: cfg,
      rand: mulberry32(seed),
      corners: [],
      branches: [],
      nets: [],
      grains: [],
      dots: [],
      highlights: [],
      shards: [],
      flowers: [],
      sparkles: []
    }
  }

  /* -- crystal geometry --------------------------------------------------- */

  function generateBranch(model, cfg, spec, rx, ry, rand, startX, startY, dx, dy, maxDepth, depth, width, cornerIndex, segmentCount) {
    if (segmentCount >= MAX_SEGMENTS) return segmentCount
    var complexity = cfg.complexity / 100
    var grain = cfg.grain / 100
    var size = 0.5 + cfg.size / 100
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
        x: round1(x),
        y: round1(y),
        a: round3(Math.min(1, info.fade * (0.55 + rand() * 0.45))),
        d: round3(info.d)
      })
      var angle = Math.atan2(dy, dx) + (rand() - 0.5) * 0.55
      dx = Math.cos(angle)
      dy = Math.sin(angle)
      var step = ((2.2 + rand() * 5.4) * (0.7 + grain * 0.8) * size) / (1 + depth * 0.35)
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

  function generateCrystalCorner(model, cfg, spec, rx, ry, rand, cornerIndex, segmentCount) {
    var density = cfg.density / 100
    var complexity = cfg.complexity / 100
    var grain = cfg.grain / 100
    var size = 0.5 + cfg.size / 100
    var branchCount = 5 + Math.round(density * 15)
    var maxDepth = 1 + Math.round(complexity * 2)
    var index

    for (index = 0; index < branchCount && segmentCount < MAX_SEGMENTS; index += 1) {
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

    var netCount = 20 + Math.round(density * 80 + complexity * 30)
    for (index = 0; index < netCount; index += 1) {
      var u = Math.pow(rand(), 1.65)
      var v = Math.pow(rand(), 1.35)
      var px = spec.x + spec.ex * u * rx * 0.98 + spec.ix * v * ry * 0.92
      var py = spec.y + spec.ey * u * rx * 0.98 + spec.iy * v * ry * 0.92
      var first = cornerFade(px, py, spec, rx, ry)
      if (first.fade < 0.05) continue
      var angle = rand() * Math.PI * 2
      var length = (1.5 + rand() * (2.5 + grain * 5)) * size
      var qx = px + Math.cos(angle) * length
      var qy = py + Math.sin(angle) * length
      var second = cornerFade(qx, qy, spec, rx, ry)
      if (second.fade <= 0.01) continue
      model.nets.push({
        c: cornerIndex,
        x1: round1(px),
        y1: round1(py),
        x2: round1(qx),
        y2: round1(qy),
        a: Math.min(first.fade, second.fade) * (0.25 + rand() * 0.35),
        w: (0.45 + grain * 0.5) * (0.7 + size * 0.4),
        tone: rand() < 0.25 ? 1 : 0,
        d: round3(Math.min(first.d, second.d))
      })
      if (model.nets.length >= MAX_PRIMITIVES) break
    }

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
        x: round1(gx),
        y: round1(gy),
        s: round1((0.35 + rand() * (0.6 + grain * 2.4)) * (0.7 + size * 0.5)),
        a: grainInfo.fade * (0.12 + rand() * 0.5),
        d: round3(grainInfo.d),
        round: rand() < 0.32
      })
      if (model.grains.length >= MAX_PRIMITIVES) break
    }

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
        x: round1(dxp),
        y: round1(dyp),
        r: round1((0.7 + rand() * (1.1 + grain * 2.1)) * (0.7 + size * 0.5)),
        a: dotInfo.fade * (0.05 + rand() * 0.16),
        d: round3(dotInfo.d)
      })
    }
  }

  /**
   * Faceted shards and frost flowers are the asymmetric crystal ornaments.
   * Shards are transparent polygons with a bright edge; flowers are six-fold
   * hairlines. Both fade with the same elliptical corner mask as the frost.
   */
  function generateCrystalOrnaments(model, cfg, spec, rx, ry, rand, cornerIndex) {
    var coverage = cfg.decorationCoverage / 100
    var size = 0.5 + cfg.size / 100
    var shardCount = Math.round((2 + coverage * 6) * (0.6 + cfg.textureDensity / 100 * 0.8))
    var index
    for (index = 0; index < shardCount; index += 1) {
      var su = Math.pow(rand(), 1.5) * 0.78
      var sv = Math.pow(rand(), 1.35) * 0.78
      var cx = spec.x + spec.ex * su * rx + spec.ix * sv * ry
      var cy = spec.y + spec.ey * su * rx + spec.iy * sv * ry
      var info = cornerFade(cx, cy, spec, rx, ry)
      if (info.fade < 0.08) continue
      var radius = (4 + rand() * 12) * size
      var points = []
      var sides = 3 + Math.round(rand() * 2)
      var rotation = rand() * Math.PI * 2
      for (var side = 0; side < sides; side += 1) {
        var angle = rotation + (side / sides) * Math.PI * 2
        var r = radius * (0.55 + rand() * 0.7)
        points.push({ x: round1(cx + Math.cos(angle) * r), y: round1(cy + Math.sin(angle) * r) })
      }
      model.shards.push({
        c: cornerIndex,
        points: points,
        a: info.fade * (0.08 + rand() * 0.14),
        edge: info.fade * (0.2 + rand() * 0.32),
        tone: rand() < 0.4 ? 1 : 0,
        d: round3(info.d)
      })
      if (model.shards.length >= MAX_PRIMITIVES) break
    }

    var flowerCount = 1 + Math.round(coverage * 4)
    for (var flower = 0; flower < flowerCount; flower += 1) {
      var fu = Math.pow(rand(), 1.6) * 0.72
      var fv = Math.pow(rand(), 1.45) * 0.72
      var fx = spec.x + spec.ex * fu * rx + spec.ix * fv * ry
      var fy = spec.y + spec.ey * fu * rx + spec.iy * fv * ry
      var flowerInfo = cornerFade(fx, fy, spec, rx, ry)
      if (flowerInfo.fade < 0.12) continue
      var arms = []
      var armCount = 6
      var base = rand() * Math.PI
      for (var arm = 0; arm < armCount; arm += 1) {
        var armAngle = base + (arm / armCount) * Math.PI * 2
        var armLength = (4 + rand() * 8) * size
        arms.push({
          x: round1(fx + Math.cos(armAngle) * armLength),
          y: round1(fy + Math.sin(armAngle) * armLength),
          bx: round1(fx + Math.cos(armAngle) * armLength * 0.45),
          by: round1(fy + Math.sin(armAngle) * armLength * 0.45)
        })
      }
      model.flowers.push({
        c: cornerIndex,
        x: round1(fx),
        y: round1(fy),
        arms: arms,
        a: flowerInfo.fade * (0.12 + rand() * 0.18)
      })
    }

    // Occasional slow sparkle on a local crystal facet. Drawn only while the
    // skin is animated; static frames keep a few faint glints.
    var sparkleCount = 3 + Math.round(coverage * 6)
    for (var spark = 0; spark < sparkleCount; spark += 1) {
      var ku = Math.pow(rand(), 1.4) * 0.82
      var kv = Math.pow(rand(), 1.3) * 0.82
      var kx = spec.x + spec.ex * ku * rx + spec.ix * kv * ry
      var ky = spec.y + spec.ey * ku * rx + spec.iy * kv * ry
      var sparkInfo = cornerFade(kx, ky, spec, rx, ry)
      if (sparkInfo.fade < 0.12) continue
      model.sparkles.push({
        c: cornerIndex,
        x: round1(kx),
        y: round1(ky),
        size: round1(2 + rand() * 4.5 * size),
        phase: rand() * Math.PI * 2,
        period: 6 + rand() * 8,
        a: sparkInfo.fade * (0.2 + rand() * 0.35)
      })
    }
  }

  function generateCrystalHighlights(model, cfg, rand) {
    var count = 8 + Math.round((cfg.density / 100) * 10)
    for (var index = 0; index < count; index += 1) {
      var corner = model.corners[index % Math.max(1, model.corners.length)]
      var u = Math.pow(rand(), 1.5) * 0.85
      var v = Math.pow(rand(), 1.2) * 0.85
      var signX = corner.id === 'top-right' || corner.id === 'bottom-right' ? -1 : 1
      var signY = corner.id === 'top-left' || corner.id === 'top-right' ? 1 : -1
      var x = corner.x + signX * u * corner.rx
      var y = corner.y + signY * v * corner.ry
      model.highlights.push({
        c: index % Math.max(1, model.corners.length),
        x: round1(x),
        y: round1(y),
        len: 3 + rand() * 12,
        angle: rand() * Math.PI,
        phase: rand() * Math.PI * 2,
        speed: 0.4 + rand() * 0.9,
        a: 0.04 + rand() * 0.1
      })
    }
  }

  function buildCrystalModel(config, width, height, seedSalt) {
    var model = modelHeader(config, width, height, seedSalt)
    var cfg = model.config
    var rand = model.rand
    var w = model.width
    var h = model.height
    var reach = cfg.reach / 100
    var rx = Math.max(14, w * (0.1 + 0.32 * reach))
    var ry = Math.max(14, h * (0.3 + 0.55 * reach))
    var ids = cornerIdsFor(cfg.placement)
    for (var index = 0; index < ids.length; index += 1) {
      var spec = cornerSpec(ids[index], w, h)
      model.corners.push({ id: spec.id, x: spec.x, y: spec.y, rx: rx, ry: ry })
      generateCrystalCorner(model, cfg, spec, rx, ry, rand, index, 0)
      generateCrystalOrnaments(model, cfg, spec, rx, ry, rand, index)
    }
    generateCrystalHighlights(model, cfg, rand)
    return model
  }

  /* -- aurora geometry ---------------------------------------------------- */

  function buildAuroraModel(config, width, height, seedSalt) {
    var model = modelHeader(config, width, height, seedSalt)
    var cfg = model.config
    var rand = model.rand
    var w = model.width
    var h = model.height
    var ids = cornerIdsFor(cfg.placement)
    var palette = auroraPalette(cfg)
    var count = cfg.auroraBandCount
    var minDim = Math.min(w, h)

    for (var index = 0; index < count; index += 1) {
      var spec = cornerSpec(ids[index % ids.length], w, h)
      var start = -0.25 + rand() * 0.5
      var span = 1.15 + rand() * 0.8
      var radius =
        minDim * (0.22 + (cfg.decorationCoverage / 100) * 0.62 + rand() * 0.16)
      model.corners.push({ id: spec.id, x: spec.x, y: spec.y, rx: radius, ry: radius })
      model.bands = model.bands || []
      model.bands.push({
        corner: spec.id,
        x: spec.x,
        y: spec.y,
        sx: spec.sx,
        sy: spec.sy,
        start: start,
        span: span,
        radius: radius,
        phase: rand() * Math.PI * 2,
        speed: (0.25 + rand() * 0.7) * (0.35 + cfg.auroraFlowSpeed / 100),
        width: 11 + rand() * 26,
        tone: index % palette.length,
        alpha: 0.115 + rand() * 0.11,
        wobble: 0.1 + rand() * 0.3
      })
    }
    model.palette = palette

    // Stardust: sparse points only, never dense noise.
    var dustCount = 18 + Math.round((cfg.textureDensity / 100) * 30)
    for (var dust = 0; dust < dustCount; dust += 1) {
      var u = rand()
      var v = rand()
      var edge = rand()
      var x
      var y
      if (edge < 0.5) {
        x = u * w
        y = v < 0.5 ? v * h * 0.22 : h - (1 - v) * h * 0.22
      } else {
        y = u * h
        x = v < 0.5 ? v * w * 0.2 : w - (1 - v) * w * 0.2
      }
      model.dots.push({
        x: round1(x),
        y: round1(y),
        r: 0.5 + rand() * 1.1,
        phase: rand() * Math.PI * 2,
        speed: 0.5 + rand() * 1.4,
        a: 0.12 + rand() * 0.4
      })
    }
    return model
  }

  /* -- liquid metal geometry ---------------------------------------------- */

  function buildLiquidModel(config, width, height, seedSalt) {
    var model = modelHeader(config, width, height, seedSalt)
    var cfg = model.config
    var rand = model.rand
    var w = model.width
    var h = model.height
    var ids = cornerIdsFor(cfg.placement)
    var minDim = Math.min(w, h)
    var palette = liquidPalette(cfg, 'dark')
    model.palette = palette
    model.blobs = []

    for (var index = 0; index < ids.length; index += 1) {
      var spec = cornerSpec(ids[index], w, h)
      var reach = minDim * (0.26 + (cfg.decorationCoverage / 100) * 0.36)
      var cx = spec.x + spec.sx * reach * (0.2 + rand() * 0.5)
      var cy = spec.y + spec.sy * reach * (0.2 + rand() * 0.5)
      var radius = minDim * (0.16 + rand() * 0.2)
      var points = []
      var count = 10 + Math.round(rand() * 4)
      for (var point = 0; point < count; point += 1) {
        points.push({
          angle: (point / count) * Math.PI * 2,
          radius: 0.7 + rand() * 0.45,
          harmonic: 0.04 + rand() * 0.12,
          harmonic2: 0.02 + rand() * 0.08
        })
      }
      model.blobs.push({
        corner: ids[index],
        sx: spec.sx,
        sy: spec.sy,
        x: cx,
        y: cy,
        radius: radius,
        stretch: 1.1 + rand() * 0.55,
        angle: rand() * Math.PI,
        phase: rand() * Math.PI * 2,
        speed: 0.12 + rand() * 0.24,
        points: points,
        folds: [
          { offset: 0.18 + rand() * 0.22, bend: -0.5 + rand(), width: 1 + rand() * 2.4, alpha: 0.1 + rand() * 0.2 },
          { offset: 0.58 + rand() * 0.2, bend: -0.5 + rand(), width: 0.8 + rand() * 1.8, alpha: 0.08 + rand() * 0.16 }
        ]
      })
    }
    return model
  }

  /* -- pixel neon geometry ------------------------------------------------ */

  var DECORATION_ART = {
    cat: [
      '.a...a.',
      '.aa.aa.',
      '.aaaaa.',
      '.awawa.',
      '.aaaaa.',
      '.a.a.a.',
      '.......'
    ],
    planet: [
      '..aaa..',
      '.aaaaa.',
      'aaabaaa',
      'aaaaaaa',
      'aaabaaa',
      '.aaaaa.',
      '..aaa..'
    ],
    star: [
       '...a...',
       '..aaa..',
       '.aaaaa.',
       'aaaaaaa',
       '.aaaaa.',
       '..a.a..',
       '.a...a.'
    ]
  }

  function buildPixelModel(config, width, height, seedSalt) {
    var model = modelHeader(config, width, height, seedSalt)
    var cfg = model.config
    var rand = model.rand
    var w = model.width
    var h = model.height
    var ids = cornerIdsFor(cfg.placement)
    // The preset promises four-corner pixel clusters. The shared placement
    // control still narrows it when the person picks a single corner, a top or
    // a bottom band; the default diagonal reads as four corners here.
    if (cfg.placement === 'diagonal') {
      ids = ['bottom-left', 'top-right', 'top-left', 'bottom-right']
    }
    var cell = cfg.pixelNeonSize
    var palette = neonPalette(cfg)
    var colors = [palette.cyan, palette.blue, palette.violet, palette.magenta]
    var density = cfg.pixelNeonDensity / 100
    var reach = Math.min(w, h) * (0.24 + (cfg.decorationCoverage / 100) * 0.5)
    var id

    model.pixelColors = colors
    model.pixelCell = cell
    model.pixels = []
    model.dotMatrix = []

    function addRegion(spec) {
      var edgeX = spec.x + spec.sx * reach * 1.1
      var edgeY = spec.y + spec.sy * reach * 1.1
      var minX = Math.max(0, Math.min(spec.x, edgeX))
      var maxX = Math.min(w, Math.max(spec.x, edgeX))
      var minY = Math.max(0, Math.min(spec.y, edgeY))
      var maxY = Math.min(h, Math.max(spec.y, edgeY))
      var originX = spec.sx > 0 ? Math.ceil(minX / cell) * cell : Math.floor(maxX / cell) * cell
      var originY = spec.sy > 0 ? Math.ceil(minY / cell) * cell : Math.floor(maxY / cell) * cell
      var spanX = Math.abs(maxX - minX)
      var spanY = Math.abs(maxY - minY)
      var cols = Math.ceil(spanX / cell)
      var rows = Math.ceil(spanY / cell)
      for (var row = 0; row < rows; row += 1) {
        for (var col = 0; col < cols; col += 1) {
          var x = originX + spec.sx * col * cell
          var y = originY + spec.sy * row * cell
          if (spec.sx < 0) x -= cell
          if (spec.sy < 0) y -= cell
          var nx = Math.abs(x - spec.x) / (reach * 1.1)
          var ny = Math.abs(y - spec.y) / (reach * 1.1)
          var d = Math.sqrt(nx * nx + ny * ny)
          if (d > 1) continue
          // Stepwise falloff, not a smooth gradient.
          var bucket = d < 0.28 ? 1 : d < 0.52 ? 0.68 : d < 0.74 ? 0.4 : d < 0.9 ? 0.2 : 0
          if (!bucket) continue
          var chance = Math.min(
            0.92,
            density * (bucket * 0.85 + 0.18) * (0.7 + (cfg.textureDensity / 100) * 0.6)
          )
          if (rand() > chance) {
            // Low-brightness dot matrix in the same local region.
            if (rand() < 0.16 * density) {
              model.dotMatrix.push({
                x: Math.round(x + cell / 2),
                y: Math.round(y + cell / 2),
                s: Math.max(1, Math.round(cell / 3)),
                a: 0.06 + rand() * 0.12,
                phase: rand() * Math.PI * 2,
                color: colors[Math.round(rand() * (colors.length - 1))]
              })
            }
            continue
          }
          var shade = colors[Math.abs(Math.round((x + y) / cell)) % colors.length]
          var kind = rand()
          model.pixels.push({
            x: Math.round(x),
            y: Math.round(y),
            s: cell - 1,
            color: shade,
            alpha: (0.28 + rand() * 0.5) * bucket * (0.65 + density * 0.7),
            phase: rand() * Math.PI * 2,
            rate: 0.5 + rand() * 1.6,
            // 0 steady, 1 stepping blink, 2 travelling wave, 3 rare glint
            kind: kind < 0.22 ? 0 : kind < 0.52 ? 1 : kind < 0.9 ? 2 : 3,
            id: model.pixels.length + Math.round(rand() * 1e6)
          })
          if (model.pixels.length >= MAX_PIXEL_BLOCKS) return
        }
      }
    }

    for (id = 0; id < ids.length; id += 1) {
      if (model.pixels.length >= MAX_PIXEL_BLOCKS) break
      addRegion(cornerSpec(ids[id], w, h))
    }

    var decoration = cfg.pixelNeonDecoration
    if (decoration !== 'none' && DECORATION_ART[decoration]) {
      model.decoration = {
        art: DECORATION_ART[decoration],
        cell: Math.max(3, Math.round(cell * 0.8)),
        x: Math.max(8, w - cell * 10),
        y: Math.max(8, h - cell * 10),
        colors: [palette.violet, palette.cyan, palette.white]
      }
    }
    // Small pixel plus/star glints are part of the material language (not the
    // optional cat/planet/star art), so the surface always reads as pixel art.
    model.glints = [
      { x: Math.round(w * 0.62), y: Math.round(h * 0.28), s: Math.max(2, Math.round(cell * 0.45)), color: palette.white, phase: 0.4, speed: 1.3 },
      { x: Math.round(w * 0.78), y: Math.round(h * 0.56), s: Math.max(2, Math.round(cell * 0.38)), color: palette.violet, phase: 2.2, speed: 1.1 },
      { x: Math.round(w * 0.24), y: Math.round(h * 0.68), s: Math.max(2, Math.round(cell * 0.36)), color: palette.cyan, phase: 4.1, speed: 1.6 },
      { x: Math.round(w * 0.88), y: Math.round(h * 0.2), s: Math.max(2, Math.round(cell * 0.34)), color: palette.magenta, phase: 5.2, speed: 0.9 }
    ]
    return model
  }

  /* -- model dispatcher --------------------------------------------------- */

  function buildModel(config, width, height, seedSalt) {
    var cfg = normalizeConfig(config)
    if (cfg.skin === 'aurora-glass') return buildAuroraModel(config, width, height, seedSalt)
    if (cfg.skin === 'liquid-metal-skin') return buildLiquidModel(config, width, height, seedSalt)
    if (cfg.skin === 'pixel-neon') return buildPixelModel(config, width, height, seedSalt)
    return buildCrystalModel(config, width, height, seedSalt)
  }

  function modelStats(model) {
    if (!model) return { branches: 0, segments: 0, nets: 0, grains: 0, dots: 0, corners: [] }
    var segments = 0
    for (var index = 0; index < (model.branches || []).length; index += 1) {
      segments += Math.max(0, model.branches[index].points.length - 1)
    }
    return {
      skin: model.skin || 'frosted-crystal',
      branches: (model.branches || []).length,
      segments: segments,
      nets: (model.nets || []).length,
      grains: (model.grains || []).length,
      dots: (model.dots || []).length,
      shards: (model.shards || []).length,
      bands: (model.bands || []).length,
      blobs: (model.blobs || []).length,
      pixels: (model.pixels || []).length,
      corners: (model.corners || []).map(function (corner) { return corner.id })
    }
  }

  /* -- drawing helpers ---------------------------------------------------- */

  function paintCrystalSurface(ctx, model, theme) {
    var cfg = model.config
    var w = model.width
    var h = model.height
    var palette = crystalPalette(cfg.color, theme)
    var veil = cfg.backgroundOpacity / 100
    var material = cfg.materialStrength / 100

    // Reference look: a cool blue-grey frosted glass slab rather than a dark
    // composer. The centre stays translucent, edges catch cold-white light.
    var top
    var bottom
    if (theme === 'dark') {
      top = 'rgba(112,138,164,' + (0.66 + veil * 0.2).toFixed(3) + ')'
      bottom = 'rgba(58,80,104,' + (0.74 + veil * 0.18).toFixed(3) + ')'
    } else {
      top = 'rgba(244,250,255,' + (0.72 + veil * 0.2).toFixed(3) + ')'
      bottom = 'rgba(206,226,240,' + (0.78 + veil * 0.18).toFixed(3) + ')'
    }
    if (typeof ctx.createLinearGradient === 'function') {
      var slab = ctx.createLinearGradient(0, 0, w * 0.35, h)
      slab.addColorStop(0, top)
      slab.addColorStop(0.52, theme === 'dark'
        ? 'rgba(84,108,132,' + (0.6 + veil * 0.2).toFixed(3) + ')'
        : 'rgba(232,243,251,' + (0.66 + veil * 0.2).toFixed(3) + ')')
      slab.addColorStop(1, bottom)
      ctx.fillStyle = slab
    } else {
      ctx.fillStyle = top
    }
    ctx.fillRect(0, 0, w, h)

    // Large cold-white light bloom in the corners, stronger at the top-right.
    for (var index = 0; index < 4; index += 1) {
      var cx0 = index % 2 === 0 ? w * 0.08 : w * 0.92
      var cy0 = index < 2 ? h * 0.1 : h * 0.9
      var radius0 = Math.max(w, h) * 0.42
      if (typeof ctx.createRadialGradient !== 'function') continue
      var bloom = ctx.createRadialGradient(cx0, cy0, 0, cx0, cy0, radius0)
      bloom.addColorStop(0, theme === 'dark'
        ? 'rgba(222,242,255,' + (0.16 + material * 0.12).toFixed(3) + ')'
        : 'rgba(255,255,255,' + (0.3 + material * 0.1).toFixed(3) + ')')
      bloom.addColorStop(0.55, theme === 'dark'
        ? 'rgba(170,214,238,' + (0.06 + material * 0.05).toFixed(3) + ')'
        : 'rgba(200,229,246,0.12)')
      bloom.addColorStop(1, 'rgba(180,220,245,0)')
      ctx.fillStyle = bloom
      ctx.fillRect(0, 0, w, h)
    }

    for (var index = 0; index < model.corners.length; index += 1) {
      var corner = model.corners[index]
      var radius = Math.max(corner.rx, corner.ry)
      if (typeof ctx.createRadialGradient !== 'function') continue
      var gradient = ctx.createRadialGradient(corner.x, corner.y, 0, corner.x, corner.y, radius)
      if (theme === 'dark') {
        gradient.addColorStop(0, 'rgba(214,238,252,' + (0.22 + material * 0.1).toFixed(3) + ')')
        gradient.addColorStop(1, 'rgba(160,202,226,0)')
      } else {
        gradient.addColorStop(0, 'rgba(214,235,246,0.36)')
        gradient.addColorStop(1, 'rgba(214,235,246,0)')
      }
      ctx.fillStyle = gradient
      ctx.fillRect(corner.x - corner.rx, corner.y - corner.ry, corner.rx * 2, corner.ry * 2)
    }

    // Refractive clear-ice edge: cold-white core rim, blue halo and bottom glow.
    var strength = cfg.refraction / 100
    if (strength > 0.01) {
      var rim = Math.max(1.4, cfg.borderWidth)
      var rr = radiusFor(model)
      // Outer halo.
      ctx.save()
      ctx.lineJoin = 'round'
      ctx.strokeStyle = theme === 'dark'
        ? 'rgba(170,220,248,' + (0.05 + strength * 0.1).toFixed(3) + ')'
        : 'rgba(180,224,246,' + (0.08 + strength * 0.14).toFixed(3) + ')'
      ctx.lineWidth = rim + 7
      roundRectPath(ctx, w, h, rr)
      ctx.stroke()
      ctx.strokeStyle = theme === 'dark'
        ? 'rgba(204,238,255,' + (0.13 + strength * 0.18).toFixed(3) + ')'
        : 'rgba(220,242,255,' + (0.2 + strength * 0.2).toFixed(3) + ')'
      ctx.lineWidth = rim + 2.5
      roundRectPath(ctx, w, h, rr)
      ctx.stroke()
      // Crisp cold-white rim.
      ctx.strokeStyle = theme === 'dark'
        ? 'rgba(238,250,255,' + (0.42 + strength * 0.46).toFixed(3) + ')'
        : 'rgba(255,255,255,' + (0.62 + strength * 0.34).toFixed(3) + ')'
      ctx.lineWidth = rim
      roundRectPath(ctx, w, h, rr)
      ctx.stroke()
      ctx.restore()

      // Bottom reflection band.
      var bottomGlow = typeof ctx.createLinearGradient === 'function'
        ? ctx.createLinearGradient(0, 0, w, 0)
        : null
      if (bottomGlow) {
        bottomGlow.addColorStop(0, 'rgba(180,226,250,0)')
        bottomGlow.addColorStop(0.18, 'rgba(190,232,252,' + (0.16 + strength * 0.34).toFixed(3) + ')')
        bottomGlow.addColorStop(0.5, 'rgba(220,244,255,' + (0.22 + strength * 0.34).toFixed(3) + ')')
        bottomGlow.addColorStop(0.82, 'rgba(190,232,252,' + (0.14 + strength * 0.28).toFixed(3) + ')')
        bottomGlow.addColorStop(1, 'rgba(180,226,250,0)')
        ctx.fillStyle = bottomGlow
        var bandH = Math.max(4, h * 0.075)
        ctx.fillRect(0, h - bandH, w, bandH)
      }

      // A bright top-left/right edge glint, like light catching cut ice.
      var topLine = typeof ctx.createLinearGradient === 'function'
        ? ctx.createLinearGradient(0, 0, w, 0)
        : null
      if (topLine) {
        topLine.addColorStop(0, 'rgba(255,255,255,0)')
        topLine.addColorStop(0.12, 'rgba(255,255,255,' + (0.35 + strength * 0.25).toFixed(3) + ')')
        topLine.addColorStop(0.42, 'rgba(230,248,255,0.1)')
        topLine.addColorStop(0.78, 'rgba(255,255,255,' + (0.4 + strength * 0.25).toFixed(3) + ')')
        topLine.addColorStop(1, 'rgba(255,255,255,0)')
        ctx.fillStyle = topLine
        ctx.fillRect(0, 1, w, Math.max(1.2, rim * 0.75))
      }

      // A few cold-white glints on the edge keep it from reading as a line.
      ctx.fillStyle = palette.edge
      for (var glint = 0; glint < 6; glint += 1) {
        var gx = w * (0.1 + glint * 0.15) + (model.seed % 13)
        ctx.globalAlpha = (0.18 + strength * 0.4) * (0.45 + ((model.seed >> glint) & 1) * 0.55)
        ctx.fillRect(glint % 2 ? gx : w - gx, glint < 2 ? 1.5 : h - 2.5, 12 + (glint * 9) % 28, 1.4)
      }
      ctx.globalAlpha = 1
    }
  }

  function drawCrystalShards(ctx, model, theme, layerAlpha) {
    var palette = crystalPalette(model.config.color, theme)
    var strength = (model.config.materialStrength / 100) * (layerAlpha == null ? 1 : layerAlpha)
    ctx.lineJoin = 'round'
    for (var index = 0; index < model.shards.length; index += 1) {
      var shard = model.shards[index]
      tracePolygon(ctx, shard.points)
      ctx.fillStyle = rgba(shard.tone === 1 ? palette.dot : palette.edge, Math.min(0.9, shard.a * strength * 2.2))
      ctx.fill()
      ctx.strokeStyle = rgba('#ffffff', Math.min(0.95, shard.edge * strength * 1.9))
      ctx.lineWidth = 0.9
      ctx.stroke()
      // Facet line from the first vertex toward the centre of the polygon.
      var first = shard.points[0]
      var cx = 0
      var cy = 0
      for (var point = 0; point < shard.points.length; point += 1) {
        cx += shard.points[point].x
        cy += shard.points[point].y
      }
      cx /= shard.points.length
      cy /= shard.points.length
      ctx.strokeStyle = rgba(palette.dot, Math.min(0.95, shard.a * strength * 2.8))
      ctx.beginPath()
      ctx.moveTo(first.x, first.y)
      ctx.lineTo(cx, cy)
      ctx.stroke()
    }
    for (var flowerIndex = 0; flowerIndex < model.flowers.length; flowerIndex += 1) {
      var flower = model.flowers[flowerIndex]
      ctx.strokeStyle = rgba(palette.grain, Math.min(0.9, flower.a * strength * 1.8))
      ctx.lineWidth = 0.65
      for (var arm = 0; arm < flower.arms.length; arm += 1) {
        var branch = flower.arms[arm]
        ctx.beginPath()
        ctx.moveTo(flower.x, flower.y)
        ctx.lineTo(branch.bx, branch.by)
        ctx.lineTo(branch.x, branch.y)
        ctx.stroke()
      }
      ctx.beginPath()
      ctx.arc(flower.x, flower.y, 0.8, 0, Math.PI * 2)
      ctx.fillStyle = rgba(palette.dot, flower.a * strength * 1.4)
      ctx.fill()
    }
  }

  function drawCrystalFrost(ctx, model, theme, layerAlpha) {
    var palette = crystalPalette(model.config.color, theme)
    var cfg = model.config
    var strength =
      (cfg.opacity / 100) *
      (0.7 + (cfg.materialStrength / 100) * 0.8) *
      (layerAlpha == null ? 1 : layerAlpha)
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
    drawCrystalShards(ctx, model, theme, layerAlpha)
  }

  function drawSparkles(ctx, model, theme, time, animated) {
    var palette = crystalPalette(model.config.color, theme)
    var strength = model.config.materialStrength / 100
    for (var index = 0; index < model.sparkles.length; index += 1) {
      var sparkle = model.sparkles[index]
      var alpha
      if (animated) {
        var wave = Math.sin((time / sparkle.period) * Math.PI * 2 + sparkle.phase)
        wave = Math.max(0, wave)
        alpha = sparkle.a * Math.pow(wave, 6) * strength * 2.2
      } else {
        alpha = sparkle.a * 0.18
      }
      if (alpha <= 0.004) continue
      var size = sparkle.size
      ctx.globalAlpha = Math.min(0.75, alpha)
      ctx.strokeStyle = palette.edge
      ctx.lineWidth = 0.8
      ctx.beginPath()
      ctx.moveTo(sparkle.x - size, sparkle.y)
      ctx.lineTo(sparkle.x + size, sparkle.y)
      ctx.moveTo(sparkle.x, sparkle.y - size)
      ctx.lineTo(sparkle.x, sparkle.y + size)
      ctx.stroke()
      ctx.fillStyle = palette.dot
      ctx.beginPath()
      ctx.arc(sparkle.x, sparkle.y, Math.max(0.6, size * 0.22), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  function drawCrystalShimmer(ctx, model, theme, time, layerAlpha) {
    var palette = crystalPalette(model.config.color, theme)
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
    drawSparkles(ctx, model, theme, time, true)
  }

  function radiusFor(model) {
    if (model.config.cornerRadius > 0) return model.config.cornerRadius
    return model.radius || 14
  }

  /* -- aurora drawing ----------------------------------------------------- */

  function bandPoints(band, cfg, time) {
    var points = []
    var steps = 18
    var amplitude = cfg.auroraWaveAmplitude / 100
    for (var step = 0; step <= steps; step += 1) {
      var t = step / steps
      var angle = band.start + t * band.span
      var drift = Math.sin(t * 3.1 + time * band.speed + band.phase) * band.wobble
      var wave = Math.sin(t * 6.2 + time * band.speed * 1.7 + band.phase) * amplitude * 0.16
      var radius = band.radius * (1 + drift * 0.12 + wave)
      points.push({
        x: band.x + band.sx * radius * Math.cos(angle),
        y: band.y + band.sy * radius * Math.sin(angle),
        t: t
      })
    }
    return points
  }

  function strokeBand(ctx, palette, band, points, width, alpha, blend) {
    if (points.length < 2) return
    var first = points[0]
    var last = points[points.length - 1]
    var gradient
    if (typeof ctx.createLinearGradient === 'function') {
      gradient = ctx.createLinearGradient(first.x, first.y, last.x, last.y)
      var offset = band.tone % palette.length
      for (var stop = 0; stop < 4; stop += 1) {
        var color = palette[(offset + stop) % palette.length]
        gradient.addColorStop(stop / 3, rgba(color, alpha))
      }
      ctx.strokeStyle = gradient
    } else {
      ctx.strokeStyle = rgba(palette[band.tone % palette.length], alpha)
    }
    ctx.lineWidth = width
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)
    for (var index = 1; index < points.length - 1; index += 1) {
      var midX = (points[index].x + points[index + 1].x) / 2
      var midY = (points[index].y + points[index + 1].y) / 2
      ctx.quadraticCurveTo(points[index].x, points[index].y, midX, midY)
    }
    var penultimate = points[points.length - 2]
    ctx.quadraticCurveTo(penultimate.x, penultimate.y, last.x, last.y)
    ctx.stroke()
  }

  function paintAuroraFrame(ctx, model, theme, time, pointer) {
    var cfg = model.config
    var w = model.width
    var h = model.height
    var palette = model.palette
    var glow = 0.45 + cfg.glow / 100
    var breathe = cfg.motion === 'breathe' ? 0.8 + Math.sin(time * 0.9) * 0.2 : 1

    var base = ctx.createLinearGradient(0, 0, w, h)
    if (theme === 'dark') {
      base.addColorStop(0, 'rgba(12,18,52,' + (0.62 + cfg.backgroundOpacity / 100 * 0.32).toFixed(3) + ')')
      base.addColorStop(0.55, 'rgba(30,22,72,' + (0.58 + cfg.backgroundOpacity / 100 * 0.28).toFixed(3) + ')')
      base.addColorStop(1, 'rgba(9,11,30,' + (0.66 + cfg.backgroundOpacity / 100 * 0.28).toFixed(3) + ')')
    } else {
      base.addColorStop(0, 'rgba(244,247,255,0.86)')
      base.addColorStop(0.55, 'rgba(238,240,252,0.8)')
      base.addColorStop(1, 'rgba(233,238,250,0.86)')
    }
    ctx.fillStyle = base
    ctx.fillRect(0, 0, w, h)

    var amplitude = cfg.auroraWaveAmplitude / 100
    var material = 0.55 + (cfg.materialStrength / 100) * 0.85
    // Soft colored pools anchored in the corners give the glass its luminous
    // depth before the ribbons are drawn on top.
    if (typeof ctx.createRadialGradient === 'function') {
      for (var pool = 0; pool < 4; pool += 1) {
        var pcx = pool % 2 === 0 ? w * 0.06 : w * 0.94
        var pcy = pool < 2 ? h * 0.08 : h * 0.92
        var pcol = palette[(pool + 1) % palette.length]
        var poolGradient = ctx.createRadialGradient(pcx, pcy, 0, pcx, pcy, Math.max(w, h) * 0.55)
        poolGradient.addColorStop(0, rgba(pcol, 0.28 + cfg.glow / 480))
        poolGradient.addColorStop(0.5, rgba(pcol, 0.1))
        poolGradient.addColorStop(1, rgba(pcol, 0))
        ctx.fillStyle = poolGradient
        ctx.fillRect(0, 0, w, h)
      }
    }
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (var index = 0; index < model.bands.length; index += 1) {
      var band = model.bands[index]
      var points = bandPoints(band, cfg, time)
      strokeBand(ctx, palette, band, points, band.width * 2.8, band.alpha * 1.05 * glow * breathe * material, cfg.auroraColorBlend)
      strokeBand(ctx, palette, band, points, band.width, band.alpha * 2.6 * glow * breathe * material, cfg.auroraColorBlend)
      strokeBand(ctx, palette, band, points, Math.max(1.2, band.width * 0.3), band.alpha * 4.4 * glow * breathe * material, cfg.auroraColorBlend)
      if (amplitude > 0.4) {
        band.points = points
      }
    }
    ctx.restore()

    // Spatial falloff: the centre stays restrained, the corners keep colour.
    var cx = w / 2
    var cy = h / 2
    var minDim = Math.min(w, h)
    if (typeof ctx.createRadialGradient === 'function') {
      var fade = ctx.createRadialGradient(cx, cy, minDim * 0.05, cx, cy, Math.max(w, h) * 0.72)
      var centerColor = theme === 'dark' ? 'rgba(8,10,20,' : 'rgba(246,248,255,'
      fade.addColorStop(0, centerColor + (theme === 'dark' ? 0.34 : 0.5) + ')')
      fade.addColorStop(0.62, centerColor + (theme === 'dark' ? 0.14 : 0.22) + ')')
      fade.addColorStop(1, centerColor + '0)')
      ctx.fillStyle = fade
      ctx.fillRect(0, 0, w, h)
    }

    // Iridescent border with a slow travelling highlight and glow halo.
    var rim = Math.max(1.8, cfg.borderWidth * 1.25)
    var conic = null
    if (typeof ctx.createConicGradient === 'function') {
      conic = ctx.createConicGradient(time * 0.08, cx, cy)
      for (var conicStop = 0; conicStop <= 6; conicStop += 1) {
        conic.addColorStop(conicStop / 6, rgba(palette[conicStop % palette.length], 0.94))
      }
    } else {
      conic = ctx.createLinearGradient(0, 0, w, h)
      conic.addColorStop(0, rgba(palette[0], 0.94))
      conic.addColorStop(0.4, rgba(palette[2], 0.94))
      conic.addColorStop(0.75, rgba(palette[3], 0.94))
      conic.addColorStop(1, rgba(palette[1], 0.94))
    }
    ctx.save()
    ctx.lineJoin = 'round'
    ctx.strokeStyle = conic
    ctx.lineWidth = rim + 6
    ctx.globalAlpha = 0.12 + (cfg.glow / 100) * 0.2
    roundRectPath(ctx, w, h, radiusFor(model))
    ctx.stroke()
    ctx.lineWidth = rim + 2.5
    ctx.globalAlpha = 0.32 + (cfg.glow / 100) * 0.24
    ctx.stroke()
    ctx.globalAlpha = 1
    ctx.lineWidth = rim
    ctx.stroke()
    ctx.restore()

    // Slow highlight dashes on the top and bottom edges.
    var travel = (time * (0.035 + cfg.auroraFlowSpeed / 2600)) % 1
    var dashX = travel * w
    var dash = ctx.createLinearGradient(dashX - 70, 0, dashX + 70, 0)
    dash.addColorStop(0, 'rgba(255,255,255,0)')
    dash.addColorStop(0.5, 'rgba(235,250,255,' + (0.3 + cfg.glow / 340).toFixed(3) + ')')
    dash.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.strokeStyle = dash
    ctx.lineWidth = rim + 0.6
    roundRectPath(ctx, w, h, radiusFor(model))
    ctx.stroke()

    // Sparse stardust.
    for (var dust = 0; dust < model.dots.length; dust += 1) {
      var star = model.dots[dust]
      var twinkle = cfg.motion === 'twinkle'
        ? 0.35 + 0.65 * Math.max(0, Math.sin(time * star.speed + star.phase))
        : 0.6 + 0.4 * Math.sin(time * star.speed * 0.5 + star.phase)
      ctx.fillStyle = rgba(palette[(dust + 1) % palette.length], star.a * twinkle)
      ctx.fillRect(star.x, star.y, star.r, star.r)
    }

    if (pointer && pointer.active) {
      var px = clamp(pointer.x, cx, 0, w)
      var py = clamp(pointer.y, cy, 0, h)
      var halo = ctx.createRadialGradient(px, py, 0, px, py, minDim * 0.5)
      halo.addColorStop(0, rgba(palette[0], 0.1 + cfg.glow / 900))
      halo.addColorStop(1, rgba(palette[0], 0))
      ctx.fillStyle = halo
      ctx.fillRect(0, 0, w, h)
    }
  }

  /* -- liquid metal drawing ---------------------------------------------- */

  function blobPoints(blob, cfg, time, pointer) {
    var points = []
    var deform = cfg.metalSkinDeform / 100
    var px = pointer && pointer.active ? pointer.x : 0
    var py = pointer && pointer.active ? pointer.y : 0
    var dx = px - blob.x
    var dy = py - blob.y
    var distance = Math.sqrt(dx * dx + dy * dy)
    var pull = pointer && pointer.active ? Math.max(0, 1 - distance / (blob.radius * 2.4)) : 0
    for (var index = 0; index < blob.points.length; index += 1) {
      var point = blob.points[index]
      var breathe = Math.sin(time * blob.speed + blob.phase + point.angle * 2) * deform * 0.22
      var shape = 1 + point.harmonic * Math.sin(point.angle * 3 + blob.phase) + point.harmonic2 * Math.sin(point.angle * 5 - blob.phase)
      var radius = blob.radius * point.radius * (shape + breathe + pull * 0.12)
      var angle = point.angle + Math.sin(time * blob.speed * 0.7 + point.angle) * deform * 0.06
      points.push({
        x: blob.x + Math.cos(angle) * radius * blob.stretch + dx * pull * 0.02,
        y: blob.y + Math.sin(angle) * radius
      })
    }
    return points
  }

  function paintLiquidBlob(ctx, blob, cfg, theme, palette, time, pointer) {
    var points = blobPoints(blob, cfg, time, pointer)
    var reflection = cfg.metalSkinReflection / 100
    var roughness = cfg.metalSkinRoughness / 100
    var dispersion = cfg.metalSkinDispersion / 100

    tracePolygon(ctx, points)
    var gradient = ctx.createLinearGradient(
      blob.x - blob.radius,
      blob.y - blob.radius,
      blob.x + blob.radius,
      blob.y + blob.radius
    )
    if (theme === 'dark') {
      gradient.addColorStop(0, 'rgba(255,255,255,0.98)')
      gradient.addColorStop(0.28, rgba(palette.silver, 0.9))
      gradient.addColorStop(0.54, rgba(palette.silverAlt, 0.72))
      gradient.addColorStop(0.7, rgba(palette.dark, 0.9))
      gradient.addColorStop(1, 'rgba(4,6,9,0.96)')
    } else {
      gradient.addColorStop(0, 'rgba(255,255,255,0.98)')
      gradient.addColorStop(0.4, rgba(palette.silver, 0.9))
      gradient.addColorStop(0.72, rgba(palette.graphite, 0.72))
      gradient.addColorStop(1, rgba(palette.dark, 0.66))
    }
    ctx.fillStyle = gradient
    ctx.fill()

    // Fold lines are stretched reflective creases inside the mercury body.
    ctx.lineCap = 'round'
    for (var foldIndex = 0; foldIndex < blob.folds.length; foldIndex += 1) {
      var fold = blob.folds[foldIndex]
      var startX = blob.x - blob.radius * blob.stretch * 0.9
      var startY = blob.y - blob.radius * (0.5 - fold.offset)
      ctx.beginPath()
      ctx.moveTo(startX, startY)
      ctx.bezierCurveTo(
        blob.x - blob.radius * 0.2,
        blob.y + blob.radius * (fold.bend + time * blob.speed * 0.08),
        blob.x + blob.radius * 0.45,
        blob.y - blob.radius * (fold.bend - time * blob.speed * 0.06),
        blob.x + blob.radius * blob.stretch,
        blob.y + blob.radius * (0.5 - fold.offset)
      )
      ctx.strokeStyle = theme === 'dark'
        ? 'rgba(238,247,255,' + (fold.alpha * reflection).toFixed(3) + ')'
        : 'rgba(255,255,255,' + (fold.alpha * reflection * 1.1).toFixed(3) + ')'
      ctx.lineWidth = fold.width * (1 - roughness * 0.5)
      ctx.stroke()
      ctx.strokeStyle = theme === 'dark'
        ? 'rgba(0,0,0,' + (fold.alpha * 0.7).toFixed(3) + ')'
        : 'rgba(70,82,94,' + (fold.alpha * 0.4).toFixed(3) + ')'
      ctx.lineWidth = Math.max(0.6, fold.width * 0.6)
      ctx.stroke()
    }

    // Rim: polished silver edge plus a faint red/cyan dispersion.
    tracePolygon(ctx, points)
    ctx.strokeStyle = 'rgba(255,255,255,' + Math.min(0.95, 0.5 + reflection * 0.45).toFixed(3) + ')'
    ctx.lineWidth = 1.6 + reflection * 1.2
    ctx.stroke()
    if (dispersion > 0.02) {
      ctx.save()
      ctx.translate(1.3, 0)
      tracePolygon(ctx, points)
      ctx.strokeStyle = 'rgba(255,90,120,' + (dispersion * 0.34).toFixed(3) + ')'
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.restore()
      ctx.save()
      ctx.translate(-1.3, 0)
      tracePolygon(ctx, points)
      ctx.strokeStyle = 'rgba(90,220,255,' + (dispersion * 0.34).toFixed(3) + ')'
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.restore()
    }

    // Specular streaks travel slowly along the top of the blob.
    var specular = Math.max(0, reflection * (1 - roughness * 0.85))
    if (specular > 0.02) {
      for (var streak = 0; streak < 2; streak += 1) {
        var offset = 0.16 + streak * 0.28
        var y = blob.y - blob.radius * (0.5 - offset) + Math.sin(time * blob.speed + streak) * 2
        var length = blob.radius * (1.5 - streak * 0.35)
        ctx.beginPath()
        ctx.moveTo(blob.x - length, y)
        ctx.quadraticCurveTo(blob.x, y - blob.radius * 0.16, blob.x + length * 0.7, y + blob.radius * 0.06)
        ctx.strokeStyle = 'rgba(255,255,255,' + (specular * (0.3 - streak * 0.09)).toFixed(3) + ')'
        ctx.lineWidth = 1 + (1 - roughness) * 1.6
        ctx.stroke()
      }
      // A concentrated specular dot reads as a mirror highlight.
      ctx.fillStyle = 'rgba(255,255,255,' + (specular * 0.42).toFixed(3) + ')'
      ctx.beginPath()
      ctx.ellipse(
        blob.x - blob.radius * 0.32 + Math.sin(time * 0.4) * 3,
        blob.y - blob.radius * 0.38,
        blob.radius * 0.2,
        blob.radius * 0.09,
        -0.5,
        0,
        Math.PI * 2
      )
      ctx.fill()
    }

    // Roughness: short graphite scratches, clipped to the blob polygon.
    if (roughness > 0.05) {
      ctx.save()
      tracePolygon(ctx, points)
      ctx.clip()
      ctx.strokeStyle = theme === 'dark'
        ? 'rgba(255,255,255,' + (roughness * 0.05).toFixed(3) + ')'
        : 'rgba(50,60,70,' + (roughness * 0.06).toFixed(3) + ')'
      ctx.lineWidth = 0.6
      for (var scratch = 0; scratch < 16; scratch += 1) {
        var sy = blob.y - blob.radius + (scratch / 16) * blob.radius * 2
        var sx = blob.x - blob.radius * blob.stretch
        ctx.beginPath()
        ctx.moveTo(sx, sy)
        ctx.lineTo(sx + blob.radius * blob.stretch * 2, sy + Math.sin(scratch * 2.1) * 3)
        ctx.stroke()
      }
      ctx.restore()
    }
  }

  function paintLiquidFrame(ctx, model, theme, time, pointer) {
    var cfg = model.config
    var w = model.width
    var h = model.height
    var palette = liquidPalette(cfg, theme)
    var reflection = cfg.metalSkinReflection / 100
    var dispersion = cfg.metalSkinDispersion / 100

    var base = ctx.createLinearGradient(0, 0, w, h)
    if (theme === 'dark') {
      base.addColorStop(0, 'rgba(24,27,32,' + (0.72 + cfg.backgroundOpacity / 100 * 0.24).toFixed(3) + ')')
      base.addColorStop(0.45, 'rgba(8,10,13,' + (0.78 + cfg.backgroundOpacity / 100 * 0.2).toFixed(3) + ')')
      base.addColorStop(1, 'rgba(17,20,24,' + (0.74 + cfg.backgroundOpacity / 100 * 0.24).toFixed(3) + ')')
    } else {
      base.addColorStop(0, 'rgba(238,242,246,0.9)')
      base.addColorStop(0.45, 'rgba(226,231,237,0.86)')
      base.addColorStop(1, 'rgba(236,240,244,0.9)')
    }
    ctx.fillStyle = base
    ctx.fillRect(0, 0, w, h)

    // Broad diagonal chrome reflection across the graphite slab.
    if (typeof ctx.createLinearGradient === 'function') {
      var sheen = ctx.createLinearGradient(0, 0, w, h)
      sheen.addColorStop(0, 'rgba(255,255,255,0.11)')
      sheen.addColorStop(0.24, 'rgba(255,255,255,0.02)')
      sheen.addColorStop(0.46, 'rgba(255,255,255,0.08)')
      sheen.addColorStop(0.58, 'rgba(0,0,0,0.16)')
      sheen.addColorStop(0.8, 'rgba(255,255,255,0.05)')
      sheen.addColorStop(1, 'rgba(0,0,0,0.18)')
      ctx.fillStyle = sheen
      ctx.fillRect(0, 0, w, h)
    }

    // Brushed metal grain: horizontal hairlines, deliberately low contrast.
    var brushed = theme === 'dark' ? 'rgba(255,255,255,' : 'rgba(40,50,60,'
    ctx.lineWidth = 0.5
    var brushedLines = Math.round(10 + cfg.textureDensity * 0.3)
    for (var line = 0; line < brushedLines; line += 1) {
      var y = Math.round((line / brushedLines) * h) + 0.5
      ctx.strokeStyle = brushed + (0.012 + (line % 4) * 0.006).toFixed(3) + ')'
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(w, y)
      ctx.stroke()
    }

    for (var index = 0; index < model.blobs.length; index += 1) {
      paintLiquidBlob(ctx, model.blobs[index], cfg, theme, palette, time, pointer)
    }

    // Polished silver bevel: dark outer line, bright gradient face, inner
    // highlight and chromatic dispersion offsets.
    var rim = Math.max(1.8, cfg.borderWidth * 1.35)
    var bevel = ctx.createLinearGradient(0, 0, w, h)
    bevel.addColorStop(0, theme === 'dark' ? 'rgba(246,251,255,0.96)' : 'rgba(255,255,255,0.98)')
    bevel.addColorStop(0.26, theme === 'dark' ? 'rgba(110,122,136,0.55)' : 'rgba(150,160,172,0.62)')
    bevel.addColorStop(0.5, theme === 'dark' ? 'rgba(236,244,252,0.92)' : 'rgba(255,255,255,0.98)')
    bevel.addColorStop(0.74, theme === 'dark' ? 'rgba(70,80,92,0.6)' : 'rgba(130,142,154,0.58)')
    bevel.addColorStop(1, theme === 'dark' ? 'rgba(255,255,255,0.82)' : 'rgba(255,255,255,0.95)')
    ctx.save()
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'rgba(0,0,0,' + (theme === 'dark' ? 0.78 : 0.2) + ')'
    ctx.lineWidth = rim + 2.4
    roundRectPath(ctx, w, h, radiusFor(model))
    ctx.stroke()
    ctx.strokeStyle = bevel
    ctx.lineWidth = rim
    roundRectPath(ctx, w, h, radiusFor(model))
    ctx.stroke()
    ctx.globalAlpha = 0.78
    ctx.strokeStyle = theme === 'dark' ? 'rgba(255,255,255,0.78)' : 'rgba(255,255,255,0.95)'
    ctx.lineWidth = Math.max(0.7, rim * 0.38)
    ctx.save()
    ctx.translate(0, 0.8)
    roundRectPath(ctx, w, h, radiusFor(model))
    ctx.stroke()
    ctx.restore()
    ctx.globalAlpha = 1
    // Soft outer bloom around the polished bevel.
    ctx.strokeStyle = theme === 'dark'
      ? 'rgba(210,232,250,' + (0.04 + reflection * 0.1).toFixed(3) + ')'
      : 'rgba(255,255,255,0.2)'
    ctx.lineWidth = rim + 6
    roundRectPath(ctx, w, h, radiusFor(model))
    ctx.stroke()
    // Travelling chrome highlight along the top and bottom edges.
    var travel = (time * 0.12) % 1
    var hx = -0.3 + travel * 1.6
    var shine = ctx.createLinearGradient(hx * w, 0, (hx + 0.34) * w, 0)
    shine.addColorStop(0, 'rgba(255,255,255,0)')
    shine.addColorStop(0.5, 'rgba(255,255,255,' + (0.45 + reflection * 0.4).toFixed(3) + ')')
    shine.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.strokeStyle = shine
    ctx.lineWidth = Math.max(1, rim * 0.75)
    ctx.beginPath()
    ctx.moveTo(radiusFor(model) * 0.4, 1.5)
    ctx.lineTo(w - radiusFor(model) * 0.4, 1.5)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(radiusFor(model) * 0.4, h - 1.5)
    ctx.lineTo(w - radiusFor(model) * 0.4, h - 1.5)
    ctx.stroke()
    ctx.restore()

    if (dispersion > 0.02) {
      ctx.save()
      ctx.translate(1, 0)
      roundRectPath(ctx, w, h, radiusFor(model))
      ctx.strokeStyle = 'rgba(255,80,110,' + (dispersion * 0.3).toFixed(3) + ')'
      ctx.lineWidth = rim * 0.7
      ctx.stroke()
      ctx.restore()
      ctx.save()
      ctx.translate(-1, 0)
      roundRectPath(ctx, w, h, radiusFor(model))
      ctx.strokeStyle = 'rgba(80,220,255,' + (dispersion * 0.3).toFixed(3) + ')'
      ctx.lineWidth = rim * 0.7
      ctx.stroke()
      ctx.restore()
    }

    // Cursor reflection: proximity lifts a local chrome highlight.
    if (pointer && pointer.active) {
      var px = clamp(pointer.x, w / 2, 0, w)
      var py = clamp(pointer.y, h / 2, 0, h)
      var halo = ctx.createRadialGradient(px, py, 0, px, py, Math.min(w, h) * 0.62)
      var strength = 0.14 + reflection * 0.2
      halo.addColorStop(0, theme === 'dark' ? 'rgba(235,245,255,' + strength.toFixed(3) + ')' : 'rgba(255,255,255,' + (strength * 1.2).toFixed(3) + ')')
      halo.addColorStop(0.45, theme === 'dark' ? 'rgba(170,185,200,' + (strength * 0.28).toFixed(3) + ')' : 'rgba(255,255,255,' + (strength * 0.35).toFixed(3) + ')')
      halo.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = halo
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = 'rgba(255,255,255,' + (0.2 + reflection * 0.4).toFixed(3) + ')'
      ctx.beginPath()
      ctx.arc(px, py, 1.2 + reflection * 1.8, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  /* -- pixel neon drawing ------------------------------------------------- */

  function drawPixelDecor(ctx, model, time) {
    if (!model.decoration) return
    var deco = model.decoration
    var cell = deco.cell
    for (var row = 0; row < deco.art.length; row += 1) {
      var line = deco.art[row]
      for (var col = 0; col < line.length; col += 1) {
        var token = line.charAt(col)
        if (token === '.') continue
        var color = token === 'w' ? deco.colors[2] : token === 'b' ? deco.colors[1] : deco.colors[0]
        var alpha = 0.55 + Math.sin(time * 1.4 + row * 0.4 + col * 0.3) * 0.18
        ctx.fillStyle = rgba(color, alpha)
        ctx.fillRect(
          Math.round(deco.x + col * cell),
          Math.round(deco.y + row * cell),
          Math.max(1, cell - 1),
          Math.max(1, cell - 1)
        )
      }
    }
  }

  function pixelAlpha(block, cfg, time) {
    var material = 0.45 + cfg.materialStrength / 100 * 0.65
    var base = block.alpha * material
    var motion = cfg.motion
    if (motion === 'static') return base
    var rate = cfg.pixelNeonFlicker * (0.5 + block.rate)
    if (motion === 'breathe') {
      return base * (0.68 + 0.32 * Math.sin(time * 0.9 + block.phase))
    }
    if (motion === 'flow') {
      var wave = 0.5 + 0.5 * Math.sin(time * (0.45 + rate * 0.16) + (block.x + block.y) * 0.035 + block.phase)
      return base * (0.4 + 0.6 * wave)
    }
    // Twinkle / pointer: quantised steps so pixels switch rather than fade.
    var step = Math.floor(time * Math.max(0.3, rate) + block.phase * 6)
    var random = hashAt(block.id, step)
    if (block.kind === 0) return base
    if (block.kind === 1) return random < 0.26 ? 0 : base * (0.55 + random * 0.45)
    if (block.kind === 2) return base * (0.4 + 0.6 * Math.abs(Math.sin(step * 0.7 + block.phase)))
    return random > 0.82 ? base * 1.8 : base * 0.5
  }

  function paintPixelFrame(ctx, model, theme, time, pointer) {
    var cfg = model.config
    var w = model.width
    var h = model.height
    var palette = neonPalette(cfg)
    var cell = model.pixelCell
    var glow = cfg.glow / 100

    var base = ctx.createLinearGradient(0, 0, w, h)
    if (theme === 'dark') {
      base.addColorStop(0, 'rgba(8,12,28,' + (0.78 + cfg.backgroundOpacity / 100 * 0.2).toFixed(3) + ')')
      base.addColorStop(0.5, 'rgba(19,13,42,' + (0.76 + cfg.backgroundOpacity / 100 * 0.2).toFixed(3) + ')')
      base.addColorStop(1, 'rgba(7,9,22,' + (0.8 + cfg.backgroundOpacity / 100 * 0.18).toFixed(3) + ')')
    } else {
      base.addColorStop(0, 'rgba(241,244,255,0.9)')
      base.addColorStop(0.5, 'rgba(234,238,252,0.88)')
      base.addColorStop(1, 'rgba(240,244,255,0.9)')
    }
    ctx.fillStyle = base
    ctx.fillRect(0, 0, w, h)

    // Local dot matrix, always crisp 1–3 px squares.
    for (var dot = 0; dot < model.dotMatrix.length; dot += 1) {
      var matrixDot = model.dotMatrix[dot]
      var dotAlpha = matrixDot.a * (0.55 + 0.45 * Math.sin(time * 0.7 + matrixDot.phase))
      ctx.fillStyle = rgba(matrixDot.color, dotAlpha)
      ctx.fillRect(matrixDot.x, matrixDot.y, matrixDot.s, matrixDot.s)
    }

    var pointerRadius = Math.min(w, h) * 0.55
    for (var index = 0; index < model.pixels.length; index += 1) {
      var block = model.pixels[index]
      var alpha = pixelAlpha(block, cfg, time)
      if (cfg.motion === 'pointer' && pointer && pointer.active) {
        var dx = block.x - pointer.x
        var dy = block.y - pointer.y
        var lift = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / pointerRadius)
        alpha *= 0.55 + lift * 0.9
      }
      if (alpha <= 0.008) continue
      ctx.fillStyle = rgba(block.color, Math.min(1, alpha))
      ctx.fillRect(block.x, block.y, Math.max(1, block.s), Math.max(1, block.s))
      if (block.kind === 3 && alpha > 0.45) {
        ctx.fillStyle = rgba(palette.white, Math.min(0.9, alpha * 0.8))
        ctx.fillRect(block.x, block.y, Math.max(1, Math.floor(block.s / 2)), Math.max(1, Math.floor(block.s / 2)))
      }
    }

    drawPixelDecor(ctx, model, time)

    // Crisp pixel plus/star glints.
    if (Array.isArray(model.glints)) {
      for (var g = 0; g < model.glints.length; g += 1) {
        var glint = model.glints[g]
        var pulse = 0.45 + 0.55 * Math.max(0, Math.sin(time * glint.speed + glint.phase))
        var gs = glint.s
        ctx.fillStyle = rgba(glint.color, Math.min(0.95, 0.35 + pulse * 0.6))
        var gx = Math.round(glint.x / gs) * gs
        var gy = Math.round(glint.y / gs) * gs
        ctx.fillRect(gx, gy, gs, gs)
        ctx.fillRect(gx - gs, gy, gs, gs)
        ctx.fillRect(gx + gs, gy, gs, gs)
        ctx.fillRect(gx, gy - gs, gs, gs)
        ctx.fillRect(gx, gy + gs, gs, gs)
      }
    }

    // Neon gradient border: cyan -> blue-violet -> magenta, with a soft bloom
    // made from wider low-alpha strokes (no filter).
    var rim = Math.max(2.2, cfg.borderWidth * 1.55)
    var border = ctx.createLinearGradient(0, 0, w, h)
    border.addColorStop(0, rgba(palette.cyan, 0.98))
    border.addColorStop(0.32, rgba(palette.blue, 0.94))
    border.addColorStop(0.64, rgba(palette.violet, 0.98))
    border.addColorStop(1, rgba(palette.magenta, 0.96))
    ctx.save()
    ctx.lineJoin = 'round'
    ctx.strokeStyle = border
    ctx.lineWidth = rim + 8
    ctx.globalAlpha = 0.14 + glow * 0.22
    roundRectPath(ctx, w, h, radiusFor(model))
    ctx.stroke()
    ctx.lineWidth = rim + 4
    ctx.globalAlpha = 0.28 + glow * 0.26
    ctx.stroke()
    ctx.globalAlpha = 1
    ctx.lineWidth = rim
    ctx.stroke()
    // Bright white core along the top-left / bottom-right arcs.
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'
    ctx.lineWidth = Math.max(0.8, rim * 0.32)
    ctx.globalAlpha = 0.35 + glow * 0.35
    roundRectPath(ctx, w, h, radiusFor(model))
    ctx.stroke()
    ctx.restore()

    // A slow digital scan along the top edge, still square-edged.
    var travel = (time * (0.08 + cfg.pixelNeonFlicker * 0.01)) % 1
    var scanX = Math.round(travel * w / cell) * cell
    ctx.fillStyle = rgba(palette.white, 0.35 + glow * 0.3)
    ctx.fillRect(scanX, 1, cell, Math.max(1, Math.round(rim)))
  }

  /* -- scene dispatcher --------------------------------------------------- */

  function paintCrystalFrame(ctx, model, theme, time, animateSparkles, layerAlpha) {
    ctx.drawImage(model.surface, 0, 0, model.width, model.height)
    ctx.drawImage(model.frost, 0, 0, model.width, model.height)
    drawSparkles(ctx, model, theme, time, animateSparkles)
  }

  function drawScene(ctx, model, theme, time, pointer, animateSparkles) {
    var skin = model.skin
    if (skin === 'aurora-glass') {
      paintAuroraFrame(ctx, model, theme, time, pointer)
    } else if (skin === 'liquid-metal-skin') {
      paintLiquidFrame(ctx, model, theme, time, pointer)
    } else if (skin === 'pixel-neon') {
      paintPixelFrame(ctx, model, theme, time, pointer)
    } else if (V3_PREVIEW[skin]) {
      paintMaterialFrame(ctx, model, theme, time, pointer)
    } else {
      paintCrystalFrame(ctx, model, theme, time, animateSparkles === true)
    }
  }

  /* -- V3 material previews (fallback only) ------------------------------- */
  /*
   * The live V2 materials paint the composer and the gallery. These preview
   * builders are the static fallback used when the renderer scripts are absent
   * (marketplace thumbnail, test harness). They share the V3 palettes and a
   * compact procedural language for each material.
   */

  var V3_PREVIEW = {
    nebula: {
      dark: ['#14172f', '#211a42', '#0d1024'], light: ['#f3f1ff', '#e8e4fb', '#f7f4ff'],
      edge: ['#a79aff', '#565dc0', '#d1a9ff'], accent: '#dedaff', freq: '.008 .06',
      motif: 'stars'
    },
    ripple: {
      dark: ['#0a1e30', '#0d2940', '#123a56'], light: ['#eef8fd', '#e2f1fa', '#f4fbff'],
      edge: ['#c3edff', '#4a87b6', '#7bd3ff'], accent: '#d2edff', freq: '.01 .08',
      motif: 'waves'
    },
    obsidian: {
      dark: ['#090d16', '#0b101c', '#101726'], light: ['#f1f3f8', '#e8ecf4', '#f7f8fb'],
      edge: ['#c0cde8', '#353c4f', '#9db0ce'], accent: '#e0e7f8', freq: '.012 .1',
      motif: 'facet'
    },
    dawn: {
      dark: ['#3a3b55', '#33354f', '#2b2d44'], light: ['#f7f0f3', '#f1e7ec', '#fbf6f4'],
      edge: ['#d8d4ff', '#8585a8', '#ffd4c0'], accent: '#eee2ff', freq: '.004 .03',
      motif: 'dawn'
    },
    cyber: {
      dark: ['#0a0e1d', '#11162b', '#161029'], light: ['#eef3fb', '#e7edfa', '#f5f0fb'],
      edge: ['#29e9ff', '#766af0', '#ff89e0'], accent: '#ffd2f3', freq: '.02 .12',
      motif: 'circuit'
    },
    jade: {
      dark: ['#0d2f2b', '#124039', '#16483e'], light: ['#eef7f2', '#e4f2ea', '#f6fbf7'],
      edge: ['#e8dba8', '#6eb9a6', '#f2e0af'], accent: '#fff0cd', freq: '.008 .05',
      motif: 'veins'
    },
    silk: {
      dark: ['#292c49', '#3d3f63', '#47486b'], light: ['#f5f3fa', '#eceaf6', '#faf8fd'],
      edge: ['#dfdbff', '#7779b6', '#e0d1f4'], accent: '#e6e1ff', freq: '.006 .03',
      motif: 'folds'
    },
    lava: {
      dark: ['#1b1417', '#251a1b', '#2a1b1b'], light: ['#f7f0ec', '#f0e6e0', '#fbf5f0'],
      edge: ['#ffca7b', '#ad573a', '#ff984c'], accent: '#ffddc4', freq: '.012 .09',
      motif: 'cracks'
    }
  }

  function paintMaterialFrame(ctx, model, theme, time, pointer) {
    var cfg = model.config
    var spec = V3_PREVIEW[cfg.skin]
    if (!spec || typeof ctx.fillRect !== 'function') return
    var w = model.width
    var h = model.height
    var light = theme === 'light'
    var base = light ? spec.light : spec.dark
    if (typeof ctx.createLinearGradient === 'function') {
      var slab = ctx.createLinearGradient(0, 0, w, h)
      slab.addColorStop(0, base[0])
      slab.addColorStop(0.55, base[1])
      slab.addColorStop(1, base[2])
      ctx.fillStyle = slab
    } else {
      ctx.fillStyle = base[0]
    }
    ctx.fillRect(0, 0, w, h)

    function glow(cx, cy, radius, color) {
      if (typeof ctx.createRadialGradient !== 'function') return
      var grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius)
      grad.addColorStop(0, color)
      grad.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = grad
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)
    }

    var index
    if (spec.motif === 'stars') {
      glow(w * 0.74, h * 0.46, w * 0.24, 'rgba(220,110,210,0.30)')
      glow(w * 0.88, h * 0.28, w * 0.16, 'rgba(130,120,255,0.26)')
      for (index = 0; index < 54; index += 1) {
        var sx = w * (0.34 + 0.64 * hashAt(cfg.seed, index))
        var sy = h * hashAt(cfg.seed + 9, index)
        ctx.fillStyle = 'rgba(235,236,255,' + (0.2 + 0.6 * hashAt(cfg.seed + 3, index)).toFixed(2) + ')'
        ctx.fillRect(sx, sy, 1.4, 1.4)
      }
      for (index = 0; index < 4; index += 1) {
        ctx.beginPath()
        for (var x = 0; x <= w; x += Math.max(4, w / 60)) {
          var y = h * (0.32 + index * 0.11) + Math.sin(x / w * 8 + index * 1.6 + time * 0.1) * h * 0.06
          if (x === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.strokeStyle = index % 2 ? 'rgba(210,110,210,0.24)' : 'rgba(120,120,240,0.26)'
        ctx.lineWidth = Math.max(1, h * 0.012)
        ctx.stroke()
      }
    } else if (spec.motif === 'waves') {
      glow(w * 0.78, h * 0.3, w * 0.3, 'rgba(120,200,255,0.22)')
      for (index = 0; index < 9; index += 1) {
        ctx.beginPath()
        for (var wx = 0; wx <= w; wx += Math.max(4, w / 70)) {
          var wy = h * (0.16 + 0.72 * (wx / w)) + Math.sin(wx / w * 9 + index * 1.4 + time * 0.2) * h * 0.09 + Math.sin(wx / w * 20 + index) * h * 0.02
          if (wx === 0) ctx.moveTo(wx, wy)
          else ctx.lineTo(wx, wy)
        }
        ctx.strokeStyle = index % 3 === 0 ? 'rgba(225,247,255,0.30)' : 'rgba(120,200,255,0.16)'
        ctx.lineWidth = Math.max(1, h * (index % 3 === 0 ? 0.008 : 0.022))
        ctx.stroke()
      }
    } else if (spec.motif === 'facet') {
      var pathY = function (x) {
        return h * (0.92 - 0.86 * Math.pow(x / w, 2.58) - 0.06 * Math.sin((x / w) * 6.4 + 0.5))
      }
      ctx.beginPath()
      ctx.moveTo(0, h)
      for (var fx = 0; fx <= w; fx += Math.max(4, w / 70)) ctx.lineTo(fx, pathY(fx))
      ctx.lineTo(w, 0)
      ctx.lineTo(w, h)
      ctx.closePath()
      if (typeof ctx.createLinearGradient === 'function') {
        var facet = ctx.createLinearGradient(w, 0, 0, h)
        facet.addColorStop(0, light ? 'rgba(180,195,225,0.45)' : 'rgba(70,90,130,0.34)')
        facet.addColorStop(0.6, light ? 'rgba(220,228,242,0.20)' : 'rgba(28,38,58,0.20)')
        facet.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = facet
      } else {
        ctx.fillStyle = 'rgba(60,80,120,0.2)'
      }
      ctx.fill()
      ctx.beginPath()
      for (var rx = 0; rx <= w; rx += Math.max(4, w / 80)) {
        var ry = pathY(rx)
        if (rx === 0) ctx.moveTo(rx, ry)
        else ctx.lineTo(rx, ry)
      }
      ctx.strokeStyle = light ? 'rgba(120,145,190,0.55)' : 'rgba(200,220,255,0.55)'
      ctx.lineWidth = Math.max(1, h * 0.01)
      ctx.stroke()
      ctx.strokeStyle = light ? 'rgba(90,115,165,0.18)' : 'rgba(90,120,185,0.22)'
      ctx.lineWidth = Math.max(2, h * 0.04)
      ctx.stroke()
      glow(w * 0.9, h * 0.1, w * 0.12, light ? 'rgba(255,255,255,0.4)' : 'rgba(220,235,255,0.25)')
    } else if (spec.motif === 'dawn') {
      glow(w * 0.89, h * 0.34, w * 0.36, light ? 'rgba(255,205,170,0.55)' : 'rgba(255,185,140,0.30)')
      ctx.beginPath()
      ctx.moveTo(0, h)
      for (var hx = 0; hx <= w; hx += Math.max(4, w / 70)) {
        var hy = h * (0.74 - 0.30 * Math.pow(hx / w, 4) - 0.11 * Math.sin((hx / w) * 5.2 - 0.7) - 0.06 * Math.sin((hx / w) * 10.3 + 0.8))
        ctx.lineTo(hx, hy)
      }
      ctx.lineTo(w, h)
      ctx.closePath()
      if (typeof ctx.createLinearGradient === 'function') {
        var fog = ctx.createLinearGradient(0, 0, 0, h)
        fog.addColorStop(0, light ? 'rgba(240,230,245,0.10)' : 'rgba(200,190,230,0.08)')
        fog.addColorStop(1, light ? 'rgba(245,220,210,0.45)' : 'rgba(210,160,150,0.24)')
        ctx.fillStyle = fog
      } else {
        ctx.fillStyle = 'rgba(220,180,170,0.18)'
      }
      ctx.fill()
      ctx.save()
      ctx.clip()
      glow(w * 0.89, h * 0.27, h * 0.2, light ? 'rgba(255,245,220,1)' : 'rgba(255,232,190,0.95)')
      ctx.restore()
      for (index = 0; index < 4; index += 1) {
        ctx.beginPath()
        for (var dfx = 0; dfx <= w; dfx += Math.max(4, w / 50)) {
          var dfy = h * (0.56 + index * 0.09) + Math.sin((dfx / w) * (5 + index * 2) + index) * h * 0.03
          if (dfx === 0) ctx.moveTo(dfx, dfy)
          else ctx.lineTo(dfx, dfy)
        }
        ctx.strokeStyle = 'rgba(230,225,240,0.10)'
        ctx.lineWidth = h * 0.06
        ctx.stroke()
      }
    } else if (spec.motif === 'circuit') {
      glow(w * 0.88, h * 0.62, w * 0.3, 'rgba(110,90,240,0.26)')
      var cell = Math.max(5, h * 0.11)
      for (var gy = cell * 0.5; gy < h; gy += cell) {
        for (var gx = w * 0.32; gx < w; gx += cell) {
          if (hashAt(cfg.seed, Math.floor(gx / cell) * 31 + Math.floor(gy / cell)) < 0.34) continue
          ctx.fillStyle = 'rgba(90,200,255,0.28)'
          ctx.fillRect(gx, gy, cell * 0.4, cell * 0.4)
        }
      }
      for (index = 0; index < 3; index += 1) {
        ctx.beginPath()
        var c0 = w * (0.48 + index * 0.11)
        var c1 = h * (0.16 + index * 0.28)
        ctx.moveTo(c0, c1)
        ctx.lineTo(c0 + w * 0.1, c1)
        ctx.lineTo(c0 + w * 0.1, c1 + h * 0.1)
        ctx.lineTo(c0 + w * 0.18, c1 + h * 0.1)
        ctx.strokeStyle = index % 2 ? 'rgba(255,120,220,0.45)' : 'rgba(80,200,255,0.5)'
        ctx.lineWidth = Math.max(1, h * 0.012)
        ctx.stroke()
      }
    } else if (spec.motif === 'veins') {
      glow(w * 0.76, h * 0.3, w * 0.32, light ? 'rgba(150,210,180,0.30)' : 'rgba(120,200,170,0.18)')
      for (index = 0; index < 8; index += 1) {
        var vx = w * (0.35 + 0.6 * hashAt(cfg.seed, index))
        var vy = h * (0.1 + 0.8 * hashAt(cfg.seed + 2, index))
        ctx.beginPath()
        ctx.moveTo(vx, vy)
        for (var step = 0; step < 5; step += 1) {
          vx += (hashAt(cfg.seed + 11, index * 7 + step) - 0.4) * w * 0.06
          vy += (hashAt(cfg.seed + 17, index * 5 + step) - 0.5) * h * 0.12
          ctx.lineTo(vx, vy)
        }
        ctx.strokeStyle = 'rgba(238,206,140,0.35)'
        ctx.lineWidth = Math.max(0.7, h * (index % 3 === 0 ? 0.006 : 0.003))
        ctx.stroke()
      }
      for (index = 0; index < 4; index += 1) {
        ctx.beginPath()
        for (var jx = 0; jx <= w; jx += Math.max(4, w / 60)) {
          var jy = h * (0.16 + index * 0.2) + Math.sin((jx / w) * 4 + index * 1.2) * h * 0.06
          if (jx === 0) ctx.moveTo(jx, jy)
          else ctx.lineTo(jx, jy)
        }
        ctx.strokeStyle = 'rgba(160,220,195,0.12)'
        ctx.lineWidth = h * 0.04
        ctx.stroke()
      }
    } else if (spec.motif === 'folds') {
      glow(w * 0.7, h * 0.3, w * 0.3, 'rgba(220,214,255,0.16)')
      for (index = 0; index < 7; index += 1) {
        ctx.beginPath()
        for (var sxx = 0; sxx <= w; sxx += Math.max(4, w / 60)) {
          var syy = h * (0.08 + index * 0.13) + Math.sin((sxx / w) * (4.2 + index * 0.35) + index * 1.35) * h * 0.09
          if (sxx === 0) ctx.moveTo(sxx, syy)
          else ctx.lineTo(sxx, syy)
        }
        ctx.strokeStyle = index % 2 ? 'rgba(220,216,250,0.16)' : 'rgba(120,120,170,0.14)'
        ctx.lineWidth = h * (0.05 + (index % 3) * 0.015)
        ctx.stroke()
        ctx.strokeStyle = 'rgba(238,234,255,0.20)'
        ctx.lineWidth = Math.max(1, h * 0.005)
        ctx.stroke()
      }
    } else if (spec.motif === 'cracks') {
      glow(w * 0.7, h * 0.62, w * 0.28, light ? 'rgba(255,160,80,0.28)' : 'rgba(255,110,30,0.22)')
      for (index = 0; index < 11; index += 1) {
        var lx = w * (0.08 + 0.9 * hashAt(cfg.seed, index))
        var ly = h * (0.1 + 0.8 * hashAt(cfg.seed + 1, index))
        ctx.beginPath()
        ctx.moveTo(lx, ly)
        for (var cs = 0; cs < 4; cs += 1) {
          lx += (hashAt(cfg.seed + 5, index * 7 + cs) - 0.35) * w * 0.07
          ly += (hashAt(cfg.seed + 9, index * 5 + cs) - 0.5) * h * 0.12
          ctx.lineTo(lx, ly)
        }
        ctx.strokeStyle = 'rgba(255,150,60,0.40)'
        ctx.lineWidth = Math.max(2, h * 0.02)
        ctx.stroke()
        ctx.strokeStyle = 'rgba(255,235,190,0.55)'
        ctx.lineWidth = Math.max(0.7, h * 0.004)
        ctx.stroke()
      }
    }
    // Rim highlight and left-side readability shade.
    if (typeof ctx.createLinearGradient === 'function') {
      var shade = ctx.createLinearGradient(0, 0, w * 0.3, 0)
      shade.addColorStop(0, light ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.18)')
      shade.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = shade
      ctx.fillRect(0, 0, w * 0.3, h)
    }
    ctx.strokeStyle = spec.edge[0]
    ctx.lineWidth = Math.max(1, cfg.borderWidth)
    if (typeof ctx.strokeRect === 'function') {
      ctx.strokeRect(0.6, 0.6, w - 1.2, h - 1.2)
    } else if (typeof ctx.stroke === 'function') {
      ctx.beginPath()
      ctx.moveTo(0.6, 0.6)
      ctx.lineTo(w - 0.6, 0.6)
      ctx.lineTo(w - 0.6, h - 0.6)
      ctx.lineTo(0.6, h - 0.6)
      ctx.closePath()
      ctx.stroke()
    }
  }

  /* -- SVG previews ------------------------------------------------------- */

  function opacityBucket(alpha) {
    return Math.max(1, Math.round(alpha * 10))
  }

  function svgHeader(w, h) {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">'
  }

  function crystalPreviewSvg(config, width, height, theme) {
    var w = Math.max(32, Math.round(Number(width) || 960))
    var h = Math.max(32, Math.round(Number(height) || 240))
    var kind = theme === 'dark' ? 'dark' : 'light'
    var model = buildCrystalModel(config, w, h, 0)
    var cfg = model.config
    var palette = crystalPalette(cfg.color, kind)
    var parts = []
    var gradientId = 'ptc' + (model.seed % 100000)
    var radius = cfg.cornerRadius > 0 ? cfg.cornerRadius : 14
    parts.push(svgHeader(w, h))
    parts.push('<defs><linearGradient id="' + gradientId + '" x1="0" y1="0" x2="1" y2="1">')
    if (kind === 'dark') {
      parts.push('<stop offset="0" stop-color="#141d25"/><stop offset="1" stop-color="#0b1117"/>')
    } else {
      parts.push('<stop offset="0" stop-color="#fdfeff"/><stop offset="1" stop-color="#eef5f9"/>')
    }
    parts.push('</linearGradient>')
    parts.push('<clipPath id="clip' + gradientId + '"><rect width="100%" height="100%" rx="' + radius + '"/></clipPath></defs>')
    parts.push('<g clip-path="url(#clip' + gradientId + ')">')
    parts.push('<rect width="100%" height="100%" fill="url(#' + gradientId + ')"/>')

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

    for (index = 0; index < model.shards.length; index += 1) {
      var shard = model.shards[index]
      var points = shard.points.map(function (point) { return point.x + ',' + point.y }).join(' ')
      parts.push('<polygon points="' + points + '" fill="' + (shard.tone === 1 ? palette.dot : palette.edge) + '" fill-opacity="' + (shard.a * 0.75).toFixed(2) + '" stroke="' + palette.edge + '" stroke-opacity="' + shard.edge.toFixed(2) + '" stroke-width="0.7"/>')
    }
    for (index = 0; index < model.flowers.length; index += 1) {
      var flower = model.flowers[index]
      var flowerPath = ''
      for (var arm = 0; arm < flower.arms.length; arm += 1) {
        flowerPath += 'M' + flower.x + ' ' + flower.y + 'L' + flower.arms[arm].bx + ' ' + flower.arms[arm].by + 'L' + flower.arms[arm].x + ' ' + flower.arms[arm].y
      }
      parts.push('<path d="' + flowerPath + '" fill="none" stroke="' + palette.grain + '" stroke-opacity="' + flower.a.toFixed(2) + '" stroke-width="0.55"/>')
    }
    parts.push('</g>')
    parts.push('<rect x="0.6" y="0.6" width="' + (w - 1.2) + '" height="' + (h - 1.2) + '" rx="' + radius + '" fill="none" stroke="' + palette.edge + '" stroke-opacity="' + (0.18 + cfg.refraction / 300).toFixed(2) + '" stroke-width="' + Math.max(1, cfg.borderWidth) + '"/>')
    parts.push('</svg>')
    return parts.join('')
  }

  function auroraPreviewSvg(config, width, height, theme) {
    var w = Math.max(32, Math.round(Number(width) || 960))
    var h = Math.max(32, Math.round(Number(height) || 240))
    var kind = theme === 'dark' ? 'dark' : 'light'
    var model = buildAuroraModel(config, w, h, 0)
    var cfg = model.config
    var palette = model.palette
    var radius = cfg.cornerRadius > 0 ? cfg.cornerRadius : 14
    var parts = []
    var id = 'pta' + (model.seed % 100000)
    parts.push(svgHeader(w, h))
    parts.push('<defs>')
    parts.push('<linearGradient id="a' + id + '" x1="0" y1="0" x2="1" y2="1">')
    if (kind === 'dark') {
      parts.push('<stop offset="0" stop-color="#0b0d1f"/><stop offset="0.55" stop-color="#181333"/><stop offset="1" stop-color="#070912"/>')
    } else {
      parts.push('<stop offset="0" stop-color="#f2f5ff"/><stop offset="0.55" stop-color="#eceefb"/><stop offset="1" stop-color="#e9eefc"/>')
    }
    parts.push('</linearGradient>')
    parts.push('<clipPath id="ac' + id + '"><rect width="100%" height="100%" rx="' + radius + '"/></clipPath>')
    for (var bandIndex = 0; bandIndex < model.bands.length; bandIndex += 1) {
      var band = model.bands[bandIndex]
      parts.push('<linearGradient id="ag' + id + bandIndex + '" x1="0" y1="0" x2="1" y2="1">')
      for (var stop = 0; stop < 4; stop += 1) {
        parts.push('<stop offset="' + (stop / 3).toFixed(2) + '" stop-color="' + palette[(band.tone + stop) % palette.length] + '"/>')
      }
      parts.push('</linearGradient>')
    }
    parts.push('</defs>')
    parts.push('<g clip-path="url(#ac' + id + ')">')
    parts.push('<rect width="100%" height="100%" fill="url(#a' + id + ')"/>')
    for (bandIndex = 0; bandIndex < model.bands.length; bandIndex += 1) {
      var current = model.bands[bandIndex]
      var points = bandPoints(current, cfg, 0)
      var d = 'M' + points[0].x.toFixed(1) + ' ' + points[0].y.toFixed(1)
      for (var p = 1; p < points.length; p += 1) {
        d += 'L' + points[p].x.toFixed(1) + ' ' + points[p].y.toFixed(1)
      }
      parts.push('<path d="' + d + '" fill="none" stroke="url(#ag' + id + bandIndex + ')" stroke-opacity="' + (current.alpha * 1.5).toFixed(2) + '" stroke-width="' + current.width.toFixed(1) + '" stroke-linecap="round"/>')
      parts.push('<path d="' + d + '" fill="none" stroke="url(#ag' + id + bandIndex + ')" stroke-opacity="' + (current.alpha * 2.4).toFixed(2) + '" stroke-width="' + Math.max(1, current.width * 0.28).toFixed(1) + '" stroke-linecap="round"/>')
    }
    // Edge stardust.
    for (var dust = 0; dust < model.dots.length; dust += 1) {
      var star = model.dots[dust]
      parts.push('<rect x="' + star.x.toFixed(1) + '" y="' + star.y.toFixed(1) + '" width="' + star.r.toFixed(1) + '" height="' + star.r.toFixed(1) + '" fill="' + palette[(dust + 1) % palette.length] + '" opacity="' + star.a.toFixed(2) + '"/>')
    }
    parts.push('</g>')
    parts.push('<rect x="0.7" y="0.7" width="' + (w - 1.4) + '" height="' + (h - 1.4) + '" rx="' + radius + '" fill="none" stroke="url(#ag' + id + '0)" stroke-opacity="0.65" stroke-width="' + Math.max(1, cfg.borderWidth) + '"/>')
    parts.push('</svg>')
    return parts.join('')
  }

  function liquidPreviewSvg(config, width, height, theme) {
    var w = Math.max(32, Math.round(Number(width) || 960))
    var h = Math.max(32, Math.round(Number(height) || 240))
    var kind = theme === 'dark' ? 'dark' : 'light'
    var model = buildLiquidModel(config, w, h, 0)
    var cfg = model.config
    var palette = liquidPalette(cfg, kind)
    var radius = cfg.cornerRadius > 0 ? cfg.cornerRadius : 14
    var parts = []
    var id = 'ptl' + (model.seed % 100000)
    parts.push(svgHeader(w, h))
    parts.push('<defs>')
    parts.push('<linearGradient id="l' + id + '" x1="0" y1="0" x2="1" y2="1">')
    if (kind === 'dark') {
      parts.push('<stop offset="0" stop-color="#12161b"/><stop offset="0.5" stop-color="#080a0d"/><stop offset="1" stop-color="#0f1216"/>')
    } else {
      parts.push('<stop offset="0" stop-color="#eef2f6"/><stop offset="0.5" stop-color="#e2e7ed"/><stop offset="1" stop-color="#ecf0f4"/>')
    }
    parts.push('</linearGradient>')
    for (var blobIndex = 0; blobIndex < model.blobs.length; blobIndex += 1) {
      parts.push('<linearGradient id="bg' + id + blobIndex + '" x1="0" y1="0" x2="1" y2="1">')
      if (kind === 'dark') {
        parts.push('<stop offset="0" stop-color="' + palette.silver + '" stop-opacity="0.82"/><stop offset="0.55" stop-color="' + palette.dark + '" stop-opacity="0.85"/><stop offset="1" stop-color="' + palette.deep + '" stop-opacity="0.9"/>')
      } else {
        parts.push('<stop offset="0" stop-color="#ffffff" stop-opacity="0.95"/><stop offset="0.55" stop-color="' + palette.graphite + '" stop-opacity="0.7"/><stop offset="1" stop-color="' + palette.dark + '" stop-opacity="0.6"/>')
      }
      parts.push('</linearGradient>')
    }
    parts.push('<clipPath id="lc' + id + '"><rect width="100%" height="100%" rx="' + radius + '"/></clipPath></defs>')
    parts.push('<g clip-path="url(#lc' + id + ')">')
    parts.push('<rect width="100%" height="100%" fill="url(#l' + id + ')"/>')
    for (blobIndex = 0; blobIndex < model.blobs.length; blobIndex += 1) {
      var blob = model.blobs[blobIndex]
      var points = blobPoints(blob, cfg, 0, null)
      var d = points.map(function (point) { return point.x.toFixed(1) + ',' + point.y.toFixed(1) }).join(' ')
      parts.push('<polygon points="' + d + '" fill="url(#bg' + id + blobIndex + ')" stroke="' + palette.rim + '" stroke-opacity="' + (0.2 + cfg.metalSkinReflection / 220).toFixed(2) + '" stroke-width="1.2"/>')
      parts.push('<ellipse cx="' + (blob.x - blob.radius * 0.3).toFixed(1) + '" cy="' + (blob.y - blob.radius * 0.36).toFixed(1) + '" rx="' + (blob.radius * 0.24).toFixed(1) + '" ry="' + (blob.radius * 0.08).toFixed(1) + '" fill="#ffffff" opacity="' + (0.16 + cfg.metalSkinReflection / 480).toFixed(2) + '"/>')
    }
    parts.push('</g>')
    parts.push('<rect x="0.8" y="0.8" width="' + (w - 1.6) + '" height="' + (h - 1.6) + '" rx="' + radius + '" fill="none" stroke="' + palette.rim + '" stroke-opacity="0.6" stroke-width="' + Math.max(1, cfg.borderWidth) + '"/>')
    parts.push('<rect x="1.8" y="1.8" width="' + (w - 3.6) + '" height="' + (h - 3.6) + '" rx="' + radius + '" fill="none" stroke="#000000" stroke-opacity="0.25" stroke-width="0.7"/>')
    parts.push('</svg>')
    return parts.join('')
  }

  function pixelPreviewSvg(config, width, height, theme) {
    var w = Math.max(32, Math.round(Number(width) || 960))
    var h = Math.max(32, Math.round(Number(height) || 240))
    var kind = theme === 'dark' ? 'dark' : 'light'
    var model = buildPixelModel(config, w, h, 0)
    var cfg = model.config
    var palette = neonPalette(cfg)
    var radius = cfg.cornerRadius > 0 ? cfg.cornerRadius : 14
    var parts = []
    var id = 'ptp' + (model.seed % 100000)
    parts.push(svgHeader(w, h))
    parts.push('<defs>')
    parts.push('<linearGradient id="p' + id + '" x1="0" y1="0" x2="1" y2="1">')
    if (kind === 'dark') {
      parts.push('<stop offset="0" stop-color="#080a16"/><stop offset="0.5" stop-color="#100b20"/><stop offset="1" stop-color="#060812"/>')
    } else {
      parts.push('<stop offset="0" stop-color="#f1f4ff"/><stop offset="0.5" stop-color="#eaeefc"/><stop offset="1" stop-color="#f0f4ff"/>')
    }
    parts.push('</linearGradient>')
    parts.push('<linearGradient id="pb' + id + '" x1="0" y1="0" x2="1" y2="1">')
    parts.push('<stop offset="0" stop-color="' + palette.cyan + '"/><stop offset="0.34" stop-color="' + palette.blue + '"/><stop offset="0.68" stop-color="' + palette.violet + '"/><stop offset="1" stop-color="' + palette.magenta + '"/>')
    parts.push('</linearGradient>')
    parts.push('<clipPath id="pc' + id + '"><rect width="100%" height="100%" rx="' + radius + '"/></clipPath></defs>')
    parts.push('<g clip-path="url(#pc' + id + ')">')
    parts.push('<rect width="100%" height="100%" fill="url(#p' + id + ')"/>')
    var paths = {}
    for (var index = 0; index < model.pixels.length; index += 1) {
      var block = model.pixels[index]
      var key = block.color + '-' + opacityBucket(block.alpha)
      paths[key] = (paths[key] || '') + 'M' + block.x + ' ' + block.y + 'h' + block.s + 'v' + block.s + 'h-' + block.s + 'z'
    }
    for (var key in paths) {
      if (!Object.prototype.hasOwnProperty.call(paths, key)) continue
      var dash = key.lastIndexOf('-')
      var color = key.slice(0, dash)
      var bucket = Number(key.slice(dash + 1))
      parts.push('<path d="' + paths[key] + '" fill="' + color + '" opacity="' + (bucket / 10).toFixed(1) + '"/>')
    }
    for (index = 0; index < model.dotMatrix.length; index += 1) {
      var dot = model.dotMatrix[index]
      parts.push('<rect x="' + dot.x + '" y="' + dot.y + '" width="' + dot.s + '" height="' + dot.s + '" fill="' + dot.color + '" opacity="' + dot.a.toFixed(2) + '"/>')
    }
    if (model.decoration) {
      var deco = model.decoration
      for (var row = 0; row < deco.art.length; row += 1) {
        for (var col = 0; col < deco.art[row].length; col += 1) {
          var token = deco.art[row].charAt(col)
          if (token === '.') continue
          var decoColor = token === 'w' ? deco.colors[2] : token === 'b' ? deco.colors[1] : deco.colors[0]
          parts.push('<rect x="' + (deco.x + col * deco.cell) + '" y="' + (deco.y + row * deco.cell) + '" width="' + (deco.cell - 1) + '" height="' + (deco.cell - 1) + '" fill="' + decoColor + '" opacity="0.7"/>')
        }
      }
    }
    parts.push('</g>')
    parts.push('<rect x="0.7" y="0.7" width="' + (w - 1.4) + '" height="' + (h - 1.4) + '" rx="' + radius + '" fill="none" stroke="url(#pb' + id + ')" stroke-opacity="0.8" stroke-width="' + Math.max(1.2, cfg.borderWidth) + '"/>')
    parts.push('</svg>')
    return parts.join('')
  }

  /**
   * One static SVG from the same seeded model as the live overlay. Used for the
   * public `skins.json` entries and the gallery; the composer never paints it.
   */
  /**
   * Static fallback preview for the eight V3 materials. The gallery normally
   * mounts the live renderer, so this only paints when the renderer scripts
   * are unavailable (marketplace thumbnail / no-WebGL host).
   */
  function materialPreviewSvg(config, width, height, theme) {
    var cfg = normalizeConfig(config)
    var w = Math.max(32, Math.round(Number(width) || 960))
    var h = Math.max(32, Math.round(Number(height) || 240))
    var kind = theme === 'dark' ? 'dark' : 'light'
    var spec = V3_PREVIEW[cfg.skin] || V3_PREVIEW.nebula
    var radius = cfg.cornerRadius > 0 ? cfg.cornerRadius : 14
    var base = kind === 'dark' ? spec.dark : spec.light
    var id = 'ptv' + (cfg.skin || 'nebula')
    var parts = []
    parts.push(svgHeader(w, h))
    parts.push('<defs>')
    parts.push('<linearGradient id="v' + id + '" x1="0" y1="0" x2="1" y2="1">')
    parts.push('<stop offset="0" stop-color="' + base[0] + '"/><stop offset="0.55" stop-color="' + base[1] + '"/><stop offset="1" stop-color="' + base[2] + '"/>')
    parts.push('</linearGradient>')
    parts.push('<radialGradient id="vg' + id + '" cx="78%" cy="36%" r="55%"><stop offset="0" stop-color="' + spec.accent + '" stop-opacity="0.38"/><stop offset="1" stop-color="' + spec.accent + '" stop-opacity="0"/></radialGradient>')
    parts.push('<filter id="vt' + id + '" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="' + spec.freq + '" numOctaves="4" seed="' + (Math.abs(cfg.seed) % 97) + '" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0.25"/><feComponentTransfer><feFuncA type="linear" slope="0.42"/></feComponentTransfer></filter>')
    parts.push('<clipPath id="vc' + id + '"><rect width="100%" height="100%" rx="' + radius + '"/></clipPath>')
    parts.push('</defs>')
    parts.push('<g clip-path="url(#vc' + id + ')">')
    parts.push('<rect width="100%" height="100%" fill="url(#v' + id + ')"/>')
    parts.push('<rect width="100%" height="100%" fill="url(#vg' + id + ')"/>')
    parts.push('<rect width="100%" height="100%" filter="url(#vt' + id + ')" opacity="0.32" style="mix-blend-mode:overlay"/>')

    var dot = function (x, y, r, color, alpha) {
      return '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + r.toFixed(2) + '" fill="' + color + '" opacity="' + alpha.toFixed(2) + '"/>'
    }
    var line = function (x1, y1, x2, y2, color, width, alpha) {
      return '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke="' + color + '" stroke-width="' + width.toFixed(2) + '" stroke-opacity="' + alpha.toFixed(2) + '"/>'
    }
    var index
    if (spec.motif === 'stars') {
      for (index = 0; index < 34; index += 1) {
        var sx = w * (0.34 + 0.64 * hashAt(cfg.seed, index))
        var sy = h * hashAt(cfg.seed + 5, index)
        parts.push(dot(sx, sy, 0.55 + hashAt(cfg.seed + 9, index) * 0.75, '#eceeff', 0.25 + hashAt(cfg.seed + 3, index) * 0.6))
      }
      for (index = 0; index < 4; index += 1) {
        var d = ''
        for (var x = 0; x <= w; x += Math.max(5, w / 50)) {
          var y = h * (0.30 + index * 0.12) + Math.sin((x / w) * 8 + index * 1.6) * h * 0.06
          d += (x === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1) + ' '
        }
        parts.push('<path d="' + d + '" fill="none" stroke="' + (index % 2 ? '#d46ed2' : '#7878f0') + '" stroke-opacity="0.34" stroke-width="' + (h * 0.012).toFixed(2) + '"/>')
      }
    } else if (spec.motif === 'waves') {
      for (index = 0; index < 8; index += 1) {
        var wd = ''
        for (var wx = 0; wx <= w; wx += Math.max(5, w / 45)) {
          var wy = h * (0.16 + 0.72 * (wx / w)) + Math.sin((wx / w) * 9 + index * 1.4) * h * 0.09 + Math.sin((wx / w) * 20 + index) * h * 0.02
          wd += (wx === 0 ? 'M' : 'L') + wx.toFixed(1) + ' ' + wy.toFixed(1) + ' '
        }
        parts.push('<path d="' + wd + '" fill="none" stroke="' + (index % 3 === 0 ? '#e1f7ff' : '#78c8ff') + '" stroke-opacity="' + (index % 3 === 0 ? 0.34 : 0.18) + '" stroke-width="' + (h * (index % 3 === 0 ? 0.008 : 0.022)).toFixed(2) + '"/>')
      }
    } else if (spec.motif === 'facet') {
      var fd = 'M0 ' + h + ' '
      for (var fx = 0; fx <= w; fx += Math.max(5, w / 45)) {
        fd += 'L' + fx.toFixed(1) + ' ' + (h * (0.92 - 0.86 * Math.pow(fx / w, 2.58) - 0.06 * Math.sin((fx / w) * 6.4 + 0.5))).toFixed(1) + ' '
      }
      fd += 'L' + w + ' 0 L' + w + ' ' + h + ' Z'
      parts.push('<path d="' + fd + '" fill="' + (kind === 'light' ? '#c3cee2' : '#3a4a68') + '" fill-opacity="0.32"/>')
      parts.push('<path d="' + fd.replace('Z', '') + '" fill="none" stroke="' + spec.edge[0] + '" stroke-opacity="0.55" stroke-width="' + Math.max(1, h * 0.01).toFixed(2) + '"/>')
      for (index = 0; index < 3; index += 1) {
        var rd = ''
        for (var rx = 0; rx <= w; rx += Math.max(5, w / 45)) {
          var ry = h * (0.92 - 0.86 * Math.pow(rx / w, 2.58) - 0.06 * Math.sin((rx / w) * 6.4 + 0.5)) - index * h * 0.055
          rd += (rx === 0 ? 'M' : 'L') + rx.toFixed(1) + ' ' + ry.toFixed(1) + ' '
        }
        parts.push('<path d="' + rd + '" fill="none" stroke="' + spec.edge[0] + '" stroke-opacity="' + (0.10 + index * 0.03) + '" stroke-width="' + (h * 0.03).toFixed(2) + '"/>')
      }
    } else if (spec.motif === 'dawn') {
      var horizon = function (x) {
        var n = x / w
        return h * (0.74 - 0.30 * Math.pow(n, 4) - 0.11 * Math.sin(n * 5.2 - 0.7) - 0.06 * Math.sin(n * 10.3 + 0.8))
      }
      var ld = 'M0 ' + h + ' '
      for (var hx = 0; hx <= w; hx += Math.max(5, w / 45)) ld += 'L' + hx.toFixed(1) + ' ' + horizon(hx).toFixed(1) + ' '
      ld += 'L' + w + ' ' + h + ' Z'
      parts.push('<path d="' + ld + '" fill="' + spec.edge[2] + '" fill-opacity="0.16"/>')
      parts.push('<circle cx="' + (w * 0.89).toFixed(1) + '" cy="' + (h * 0.27).toFixed(1) + '" r="' + (h * 0.14).toFixed(1) + '" fill="#ffe8c4" opacity="0.9"/>')
      parts.push('<circle cx="' + (w * 0.89).toFixed(1) + '" cy="' + (h * 0.27).toFixed(1) + '" r="' + (h * 0.2).toFixed(1) + '" fill="#ffd0a0" opacity="0.18"/>')
      for (index = 0; index < 3; index += 1) {
        var dd = ''
        for (var dx = w * 0.55; dx <= w; dx += Math.max(5, w / 30)) {
          var dy = horizon(dx)
          dd += (dx === w * 0.55 ? 'M' : 'L') + dx.toFixed(1) + ' ' + dy.toFixed(1) + ' '
        }
        parts.push('<path d="' + dd + '" fill="none" stroke="#ffd6b0" stroke-opacity="' + (0.24 - index * 0.05) + '" stroke-width="' + (h * 0.02).toFixed(2) + '"/>')
      }
    } else if (spec.motif === 'circuit') {
      var cell = h * 0.13
      for (var gy = cell * 0.5; gy < h; gy += cell) {
        for (var gx = w * 0.34; gx < w * 0.96; gx += cell) {
          if (hashAt(cfg.seed, Math.floor(gx / cell) * 31 + Math.floor(gy / cell)) < 0.3) continue
          parts.push('<rect x="' + gx.toFixed(1) + '" y="' + gy.toFixed(1) + '" width="' + (cell * 0.38).toFixed(1) + '" height="' + (cell * 0.38).toFixed(1) + '" fill="#5ce6ff" opacity="0.30"/>')
        }
      }
      for (index = 0; index < 3; index += 1) {
        var cx0 = w * (0.48 + index * 0.11)
        var cy0 = h * (0.16 + index * 0.28)
        var cd = 'M' + cx0.toFixed(1) + ' ' + cy0.toFixed(1) + 'h' + (w * 0.1).toFixed(1) + 'v' + (h * 0.1).toFixed(1) + 'h' + (w * 0.08).toFixed(1)
        parts.push('<path d="' + cd + '" fill="none" stroke="' + (index % 2 ? '#ff78dc' : '#50c8ff') + '" stroke-opacity="0.55" stroke-width="' + Math.max(1, h * 0.012).toFixed(2) + '"/>')
      }
    } else if (spec.motif === 'veins') {
      for (index = 0; index < 7; index += 1) {
        var vx = w * (0.35 + 0.6 * hashAt(cfg.seed, index))
        var vy = h * (0.1 + 0.8 * hashAt(cfg.seed + 2, index))
        var vd = 'M' + vx.toFixed(1) + ' ' + vy.toFixed(1) + ' '
        for (var step = 0; step < 5; step += 1) {
          vx += (hashAt(cfg.seed + 11, index * 7 + step) - 0.4) * w * 0.06
          vy += (hashAt(cfg.seed + 17, index * 5 + step) - 0.5) * h * 0.12
          vd += 'L' + vx.toFixed(1) + ' ' + vy.toFixed(1) + ' '
        }
        parts.push('<path d="' + vd + '" fill="none" stroke="#eece8c" stroke-opacity="0.38" stroke-width="' + Math.max(0.7, h * (index % 3 === 0 ? 0.006 : 0.003)).toFixed(2) + '"/>')
      }
    } else if (spec.motif === 'folds') {
      for (index = 0; index < 7; index += 1) {
        var sd = ''
        for (var sxx = 0; sxx <= w; sxx += Math.max(5, w / 40)) {
          var syy = h * (0.08 + index * 0.13) + Math.sin((sxx / w) * (4.2 + index * 0.35) + index * 1.35) * h * 0.09
          sd += (sxx === 0 ? 'M' : 'L') + sxx.toFixed(1) + ' ' + syy.toFixed(1) + ' '
        }
        parts.push('<path d="' + sd + '" fill="none" stroke="' + (index % 2 ? '#dcd8fa' : '#8c8cc0') + '" stroke-opacity="' + (index % 2 ? 0.20 : 0.16) + '" stroke-width="' + (h * 0.05).toFixed(2) + '"/>')
        parts.push('<path d="' + sd + '" fill="none" stroke="#eeebff" stroke-opacity="0.18" stroke-width="' + Math.max(1, h * 0.005).toFixed(2) + '"/>')
      }
    } else if (spec.motif === 'cracks') {
      for (index = 0; index < 10; index += 1) {
        var lx = w * (0.08 + 0.9 * hashAt(cfg.seed, index))
        var ly = h * (0.1 + 0.8 * hashAt(cfg.seed + 1, index))
        var cd2 = 'M' + lx.toFixed(1) + ' ' + ly.toFixed(1) + ' '
        for (var cs = 0; cs < 4; cs += 1) {
          lx += (hashAt(cfg.seed + 5, index * 7 + cs) - 0.35) * w * 0.07
          ly += (hashAt(cfg.seed + 9, index * 5 + cs) - 0.5) * h * 0.12
          cd2 += 'L' + lx.toFixed(1) + ' ' + ly.toFixed(1) + ' '
        }
        parts.push('<path d="' + cd2 + '" fill="none" stroke="#ff963c" stroke-opacity="0.42" stroke-width="' + Math.max(2, h * 0.02).toFixed(2) + '"/>')
        parts.push('<path d="' + cd2 + '" fill="none" stroke="#ffebbe" stroke-opacity="0.6" stroke-width="' + Math.max(0.7, h * 0.004).toFixed(2) + '"/>')
      }
    }
    parts.push('<rect width="100%" height="100%" fill="none" stroke="' + spec.edge[0] + '" stroke-opacity="0.48" stroke-width="' + Math.max(1, cfg.borderWidth).toFixed(2) + '"/>')
    parts.push('</g></svg>')
    return parts.join('')
  }


  function buildSkinPreviewSvg(config, width, height, theme) {
    var cfg = normalizeConfig(config)
    if (V3_PREVIEW[cfg.skin]) return materialPreviewSvg(config, width, height, theme)
    if (cfg.skin === 'aurora-glass') return auroraPreviewSvg(config, width, height, theme)
    if (cfg.skin === 'liquid-metal-skin') return liquidPreviewSvg(config, width, height, theme)
    if (cfg.skin === 'pixel-neon') return pixelPreviewSvg(config, width, height, theme)
    return crystalPreviewSvg(config, width, height, theme)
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
    if (typeof root.getComputedStyle !== 'function') return 14
    var style = root.getComputedStyle(card)
    var value = style ? parseFloat(style.borderTopLeftRadius || style.borderRadius || '') : NaN
    return isFinite(value) && value > 0 ? value : 14
  }

  function paintCrystalDirect(ctx, model, theme, time, animateSparkles) {
    paintCrystalSurface(ctx, model, theme)
    drawCrystalFrost(ctx, model, theme, 1)
    drawSparkles(ctx, model, theme, time, animateSparkles)
    if (model.config.mode === 'shimmer' && animateSparkles) {
      drawCrystalShimmer(ctx, model, theme, time, 1)
    }
  }

  /**
   * Draw one static/standalone preview into any 2D context. The panel uses this
   * for a live canvas; tests use it with a fake context. It never touches the
   * composer.
   */
  function drawPreview(ctx, config, width, height, theme, time, pointer, dpr) {
    if (!ctx) return null
    var cfg = normalizeConfig(config)
    var w = Math.max(1, Math.round(Number(width) || 1))
    var h = Math.max(1, Math.round(Number(height) || 1))
    var model = buildModel(cfg, w, h, 0)
    model.radius = cfg.cornerRadius > 0 ? cfg.cornerRadius : 14
    var scale = Math.min(2, Math.max(1, Number(dpr) || 1))
    if (ctx.setTransform) ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.clearRect(0, 0, w, h)
    ctx.save()
    roundRectPath(ctx, w, h, model.radius)
    ctx.clip()
    if (cfg.skin === 'frosted-crystal') {
      paintCrystalDirect(ctx, model, theme === 'dark' ? 'dark' : 'light', time || 0, true)
    } else {
      drawScene(ctx, model, theme === 'dark' ? 'dark' : 'light', time || 0, pointer || null, false)
    }
    ctx.restore()
    return model
  }

  /* -- V2 renderer bridge ------------------------------------------------- */
  /*
   * When the injector evaluates the four V2 material renderers they register
   * on `window.OrcaSkinV2Materials`. Each one owns its own layer, shaders and
   * animation loop, so the bridge only maps the plugin config onto the V2
   * options, finds the composer card, forwards pointer coordinates and keeps
   * the lifecycle (discovery/theme/motion/dispose) in sync.
   */
  var V2_TUNING = {
    'frosted-crystal': {
      density: 'crystalDensity',
      opacity: 'crystalOpacity',
      reach: 'crystalReach',
      grain: 'crystalGrain',
      complexity: 'crystalComplexity',
      placement: 'crystalPlacement',
      mode: 'crystalMode',
      size: 'crystalSize',
      refraction: 'crystalRefraction'
    },
    'aurora-glass': {
      auroraBandCount: 'auroraBandCount',
      auroraFlowSpeed: 'auroraFlowSpeed',
      auroraColorBlend: 'auroraColorBlend',
      auroraWaveAmplitude: 'auroraWaveAmplitude'
    },
    'liquid-metal-skin': {
      metalSkinRoughness: 'metalSkinRoughness',
      metalSkinReflection: 'metalSkinReflection',
      metalSkinDispersion: 'metalSkinDispersion',
      metalSkinDeform: 'metalSkinDeform'
    },
    'pixel-neon': {
      pixelNeonSize: 'pixelNeonSize',
      pixelNeonDensity: 'pixelNeonDensity',
      pixelNeonFlicker: 'pixelNeonFlicker',
      pixelNeonDecoration: 'pixelNeonDecoration'
    },
    nebula: {
      nebulaDensity: 'nebulaDensity',
      nebulaGlow: 'nebulaGlow',
      nebulaStars: 'nebulaStars',
      nebulaBand: 'nebulaBand'
    },
    ripple: {
      rippleFrequency: 'rippleFrequency',
      rippleCaustic: 'rippleCaustic',
      rippleRefraction: 'rippleRefraction',
      rippleFlow: 'rippleFlow'
    },
    obsidian: {
      obsidianFacet: 'obsidianFacet',
      obsidianWidth: 'obsidianWidth',
      obsidianReflection: 'obsidianReflection',
      obsidianSharpness: 'obsidianSharpness'
    },
    dawn: {
      dawnFog: 'dawnFog',
      dawnSunGlow: 'dawnSunGlow',
      dawnHorizon: 'dawnHorizon',
      dawnSunSize: 'dawnSunSize'
    },
    cyber: {
      cyberCircuit: 'cyberCircuit',
      cyberMatrix: 'cyberMatrix',
      cyberFlicker: 'cyberFlicker',
      cyberEdgeGlow: 'cyberEdgeGlow'
    },
    jade: {
      jadeVein: 'jadeVein',
      jadeMineral: 'jadeMineral',
      jadeGold: 'jadeGold',
      jadeTranslucency: 'jadeTranslucency'
    },
    silk: {
      silkFold: 'silkFold',
      silkFoldDepth: 'silkFoldDepth',
      silkSheen: 'silkSheen',
      silkFlow: 'silkFlow'
    },
    lava: {
      lavaCrack: 'lavaCrack',
      lavaHeat: 'lavaHeat',
      lavaCrystal: 'lavaCrystal',
      lavaGlow: 'lavaGlow'
    }
  }

  function v2TuningFor(material, config) {
    var map = V2_TUNING[config.skin]
    var defaults = material && material.defaults && material.defaults.tuning
    var tuning = {}
    if (!map || !defaults) return tuning
    for (var key in map) {
      if (!Object.prototype.hasOwnProperty.call(map, key)) continue
      var target = map[key]
      var value = config[key]
      var base = defaults[target]
      if (base === undefined) continue
      if (typeof base === 'string') {
        if (value !== DEFAULTS[key]) tuning[target] = value
        continue
      }
      if (typeof value !== 'number' || !isFinite(value)) continue
      var legacy = DEFAULTS[key]
      if (typeof legacy !== 'number' || !isFinite(legacy)) legacy = value
      // The legacy panel sliders were calibrated for the V1 engine: keep the
      // user's offset from the old default around the V2 reference default so
      // the untouched config renders exactly like the V2 design target.
      var mapped = base + (value - legacy)
      if (target === 'auroraBandCount') mapped = Math.min(10, Math.max(1, Math.round(mapped)))
      else if (target === 'pixelNeonSize') mapped = Math.min(16, Math.max(4, Math.round(mapped)))
      else mapped = Math.min(100, Math.max(0, mapped))
      tuning[target] = mapped
    }
    return tuning
  }

  /**
   * Map the flat UI config onto the V2 material options. Shared by the composer
   * bridge and the panel's live gallery previews so both render the same
   * material; `overrides` carries the preview box, theme and motion state.
   */
  function buildV2Options(rawConfig, overrides) {
    var cfg = normalizeConfig(rawConfig)
    var o = overrides || {}
    var material = root.OrcaSkinV2Materials && root.OrcaSkinV2Materials[cfg.skin]
    var width = Number(o.width)
    var height = Number(o.height)
    if (!isFinite(width) || width <= 0) width = 736
    if (!isFinite(height) || height <= 0) height = 95
    var radius = Number(o.radius)
    if (!isFinite(radius) || radius < 0) radius = cfg.cornerRadius
    var options = {
      skin: cfg.skin,
      theme: o.theme === 'light' ? 'light' : 'dark',
      motion: o.motion !== false,
      reducedMotion: Boolean(o.reducedMotion),
      strength: cfg.materialStrength / 100,
      speed: 0.35,
      density: cfg.textureDensity / 100,
      glow: cfg.glow / 100,
      width: width,
      height: height,
      radius: Math.max(0, Math.min(radius, Math.min(width, height) / 2)),
      tuning: v2TuningFor(material, cfg)
    }
    if (cfg.color !== DEFAULTS.color || cfg.secondary !== DEFAULTS.secondary) {
      options.colors = { primary: cfg.color, secondary: cfg.secondary }
    }
    return options
  }

  function attachV2(material, initialConfig) {
    var state = {
      config: initialConfig,
      material: material,
      card: null,
      controller: null,
      layer: null,
      theme: 'dark',
      reduce: false,
      visible: document.visibilityState !== 'hidden',
      paused: false,
      triggerActive: true,
      pointerActive: false,
      pointerTimer: 0,
      discoveryTimer: 0,
      discoveryInterval: 0,
      themeObserver: null,
      borderKey: '',
      disposed: false
    }

    var motionQuery = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : null
    if (motionQuery) state.reduce = motionQuery.matches

    function motionOn() {
      if (state.reduce || state.paused) return false
      if (state.config.motion === 'static') return false
      return true
    }

    function editorNode() {
      return (
        document.querySelector('[data-native-chat-prompt-editor="true"]') ||
        document.querySelector('[data-native-chat-prompt-editor]')
      )
    }

    function editorHasContent() {
      var editor = editorNode()
      if (!editor) return false
      if (typeof editor.value === 'string') return editor.value.trim().length > 0
      return String(editor.textContent || '').trim().length > 0
    }

    function isTriggerActive() {
      var trigger = state.config.trigger
      if (trigger === 'content') return editorHasContent()
      if (trigger === 'focus') {
        var editor = editorNode()
        var active = document.activeElement
        if (!active) return false
        return Boolean(
          (state.card && state.card.contains(active)) ||
            (editor && (editor === active || editor.contains(active)))
        )
      }
      if (trigger === 'working') {
        return Boolean(document.querySelector('[data-native-chat-working="true"]'))
      }
      return true
    }

    function buildOptions() {
      var cfg = state.config
      var card = state.card
      var rect = card && card.getBoundingClientRect ? card.getBoundingClientRect() : null
      var width = rect && rect.width > 0 ? rect.width : 736
      var height = rect && rect.height > 0 ? rect.height : 95
      var radius = card ? radiusOf(card) : 14
      radius = Math.max(0, Math.min(radius, Math.min(width, height) / 2))
      var options = {
        skin: cfg.skin,
        theme: state.theme,
        motion: motionOn() && state.visible,
        reducedMotion: state.reduce,
        strength: cfg.materialStrength / 100,
        speed: 0.35,
        density: cfg.textureDensity / 100,
        glow: cfg.glow / 100,
        width: width,
        height: height,
        radius: radius,
        tuning: v2TuningFor(state.material, cfg)
      }
      if (cfg.color !== DEFAULTS.color || cfg.secondary !== DEFAULTS.secondary) {
        options.colors = { primary: cfg.color, secondary: cfg.secondary }
      }
      return options
    }

    function findLayer() {
      if (!state.card) return null
      return state.card.querySelector('.orac-v2-layer[data-material="' + state.config.skin + '"]')
    }

    function applyTriggerVisibility() {
      if (!state.layer) return
      state.layer.style.visibility = state.triggerActive ? '' : 'hidden'
    }

    function removeRenderer() {
      if (state.controller) {
        try {
          state.controller.dispose()
        } catch (error) {
          /* already gone */
        }
      }
      state.controller = null
      state.layer = null
      state.borderKey = ''
      if (state.card) {
        var stray = state.card.querySelectorAll('.orac-v2-layer')
        for (var i = 0; i < stray.length; i += 1) {
          if (stray[i].parentNode) stray[i].parentNode.removeChild(stray[i])
        }
      }
    }

    function createRenderer() {
      if (!state.card || !state.material || typeof state.material.create !== 'function') return
      state.triggerActive = isTriggerActive()
      try {
        state.controller = state.material.create(state.card, buildOptions())
      } catch (error) {
        state.controller = null
        try {
          console.warn('[powertools-skin]', error)
        } catch (ignored) {}
        return
      }
      state.layer = findLayer()
      if (state.layer) {
        // Reuse the proven stacking of the V1 canvas: isolation on the card
        // lifts a negative-z child above the card background and below text.
        state.layer.style.zIndex = '-1'
      }
      coverCardBorder()
      applyTriggerVisibility()
    }

    /**
     * Absolutely positioned children are laid out against the card's padding
     * box, so an `inset: 0` layer stops at the card border and leaves a
     * hairline of the card background around the material. The compositor card
     * keeps `overflow: visible` and no paint containment, so offsetting the
     * layer by the border widths makes the material cover the whole input box
     * and lets it render at the card's exact size (no downscaled bitmap).
     */
    function coverCardBorder() {
      var layer = state.layer
      var card = state.card
      if (!layer || !card || typeof root.getComputedStyle !== 'function') return
      var style = null
      try {
        style = root.getComputedStyle(card)
      } catch (error) {
        style = null
      }
      if (!style) return
      var widths = [
        parseFloat(style.borderTopWidth),
        parseFloat(style.borderRightWidth),
        parseFloat(style.borderBottomWidth),
        parseFloat(style.borderLeftWidth)
      ]
      for (var i = 0; i < widths.length; i += 1) {
        if (!isFinite(widths[i]) || widths[i] < 0) widths[i] = 0
      }
      var key = widths.join(',')
      if (state.borderKey === key) return
      state.borderKey = key
      layer.style.top = widths[0] ? -widths[0] + 'px' : '0px'
      layer.style.right = widths[1] ? -widths[1] + 'px' : '0px'
      layer.style.bottom = widths[2] ? -widths[2] + 'px' : '0px'
      layer.style.left = widths[3] ? -widths[3] + 'px' : '0px'
    }


    function bindCard(card) {
      removeRenderer()
      state.card = card
      if (!card) return
      state.theme = readTheme(card)
      createRenderer()
    }

    function discover() {
      if (state.disposed) return
      if (!state.visible) return
      var card = document.querySelector('.native-chat-composer-card')
      if (!card) {
        if (state.controller) removeRenderer()
        state.card = null
        return
      }
      if (card !== state.card) {
        bindCard(card)
        return
      }
      if (!state.controller || (state.layer && !state.layer.isConnected)) {
        removeRenderer()
        state.theme = readTheme(card)
        createRenderer()
        return
      }
      coverCardBorder()
      var active = isTriggerActive()
      if (active !== state.triggerActive) {
        state.triggerActive = active
        if (state.controller) state.controller.update(buildOptions())
        applyTriggerVisibility()
      }
    }

    function scheduleDiscover() {
      if (state.discoveryTimer) return
      state.discoveryTimer = root.setTimeout(function () {
        state.discoveryTimer = 0
        discover()
      }, 60)
    }

    function onPointerMove(event) {
      if (!state.card || state.disposed || !state.controller) return
      var rect = state.card.getBoundingClientRect()
      if (!rect || rect.width <= 0 || rect.height <= 0) return
      var nx = (Number(event.clientX) - rect.left) / rect.width
      var ny = (Number(event.clientY) - rect.top) / rect.height
      if (!isFinite(nx) || !isFinite(ny)) return
      var inside = nx > -0.15 && nx < 1.15 && ny > -0.15 && ny < 1.15
      if (inside) {
        if (state.pointerTimer) {
          root.clearTimeout(state.pointerTimer)
          state.pointerTimer = 0
        }
        state.pointerActive = true
        try {
          state.controller.setPointer(Math.min(1, Math.max(0, nx)), Math.min(1, Math.max(0, ny)))
        } catch (error) {}
      } else if (state.pointerActive) {
        state.pointerActive = false
        if (!state.pointerTimer) {
          state.pointerTimer = root.setTimeout(function () {
            state.pointerTimer = 0
            if (state.controller) {
              try {
                state.controller.clearPointer()
              } catch (error) {}
            }
          }, 900)
        }
      }
    }

    function onVisibility() {
      state.visible = document.visibilityState !== 'hidden'
      discover()
      if (state.controller) state.controller.update(buildOptions())
    }

    function onMotionChange() {
      state.reduce = motionQuery ? motionQuery.matches : false
      if (state.controller) state.controller.update(buildOptions())
    }

    function onThemeChange() {
      if (!state.card) return
      var theme = readTheme(state.card)
      if (theme === state.theme) return
      state.theme = theme
      if (state.controller) state.controller.update(buildOptions())
    }

    state.discoveryInterval = root.setInterval(discover, 1200)
    document.addEventListener('focusin', scheduleDiscover, true)
    document.addEventListener('focusout', scheduleDiscover, true)
    document.addEventListener('input', scheduleDiscover, true)
    document.addEventListener('keyup', scheduleDiscover, true)
    document.addEventListener('visibilitychange', onVisibility)
    document.addEventListener('pointermove', onPointerMove, true)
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
      __v2: true,
      version: VERSION,
      revision: REVISION,
      get disposed() {
        return state.disposed
      },
      update: function (next) {
        if (state.disposed) return
        var cfg = normalizeConfig(next)
        var nextMaterial = root.OrcaSkinV2Materials && root.OrcaSkinV2Materials[cfg.skin]
        var materialChanged = Boolean(
          nextMaterial && typeof nextMaterial.create === 'function' && nextMaterial !== state.material
        )
        state.config = cfg
        if (materialChanged) {
          state.material = nextMaterial
          if (state.card) {
            removeRenderer()
            state.theme = readTheme(state.card)
            createRenderer()
          } else {
            discover()
          }
          return
        }
        if (!state.card) discover()
        if (!state.controller && state.card) {
          state.theme = readTheme(state.card)
          createRenderer()
        } else if (state.controller) {
          coverCardBorder()
          state.controller.update(buildOptions())
        }
        state.triggerActive = isTriggerActive()
        applyTriggerVisibility()
      },
      refresh: function () {
        discover()
        if (state.card && state.controller) state.controller.update(buildOptions())
      },
      resume: function () {
        if (state.disposed) return
        state.paused = false
        if (state.controller) state.controller.update(buildOptions())
      },
      pause: function () {
        state.paused = true
        if (state.controller) state.controller.update(buildOptions())
      },
      diagnostics: function () {
        var inner = state.controller && typeof state.controller.diagnostics === 'function'
          ? state.controller.diagnostics()
          : null
        var report = {
          version: VERSION,
          revision: REVISION,
          engine: 'v2',
          skin: state.config.skin,
          attached: Boolean(state.card),
          layer: Boolean(state.layer),
          theme: state.theme,
          mode: isCrystalConfig(state.config) ? state.config.mode : state.config.motion,
          motion: motionOn(),
          trigger: state.config.trigger,
          triggerActive: state.triggerActive,
          reducedMotion: state.reduce,
          paused: !motionOn(),
          webgl: Boolean(inner && inner.webgl),
          animated: Boolean(inner && inner.animated),
          layers: inner && inner.layers ? inner.layers : []
        }
        if (inner) {
          for (var key in inner) {
            if (!Object.prototype.hasOwnProperty.call(inner, key)) continue
            if (report[key] === undefined) report[key] = inner[key]
          }
        }
        return report
      },
      dispose: function () {
        if (state.disposed) return
        state.disposed = true
        if (state.discoveryTimer) root.clearTimeout(state.discoveryTimer)
        state.discoveryTimer = 0
        if (state.pointerTimer) root.clearTimeout(state.pointerTimer)
        state.pointerTimer = 0
        if (state.discoveryInterval) root.clearInterval(state.discoveryInterval)
        state.discoveryInterval = 0
        document.removeEventListener('focusin', scheduleDiscover, true)
        document.removeEventListener('focusout', scheduleDiscover, true)
        document.removeEventListener('input', scheduleDiscover, true)
        document.removeEventListener('keyup', scheduleDiscover, true)
        document.removeEventListener('visibilitychange', onVisibility)
        document.removeEventListener('pointermove', onPointerMove, true)
        root.removeEventListener('resize', scheduleDiscover)
        if (motionQuery && motionQuery.removeEventListener) {
          motionQuery.removeEventListener('change', onMotionChange)
        }
        if (state.themeObserver) state.themeObserver.disconnect()
        state.themeObserver = null
        removeRenderer()
        state.card = null
        if (root.__powertoolsCrystal === controller) delete root.__powertoolsCrystal
      }
    }
    root.__powertoolsCrystal = controller
    return controller
  }

  function isCrystalConfig(config) {
    return config && config.skin === 'frosted-crystal'
  }

  function attach(options) {
    if (typeof document === 'undefined') return null
    var normalized = normalizeConfig(options)
    var v2 = root.OrcaSkinV2Materials && root.OrcaSkinV2Materials[normalized.skin]
    if (v2 && typeof v2.create === 'function') {
      var existingV2 = root.__powertoolsCrystal
      if (
        existingV2 &&
        existingV2.__v2 === true &&
        existingV2.version === VERSION &&
        existingV2.revision === REVISION &&
        typeof existingV2.update === 'function' &&
        !existingV2.disposed
      ) {
        existingV2.update(options)
        return existingV2
      }
      if (existingV2 && existingV2.dispose) {
        try {
          existingV2.dispose()
        } catch (error) {
          /* already gone */
        }
      }
      return attachV2(v2, normalized)
    }
    var existing = root.__powertoolsCrystal
    if (
      existing &&
      existing.version === VERSION &&
      existing.revision === REVISION &&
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
      surface: null,
      frost: null,
      model: null,
      theme: 'light',
      width: 0,
      height: 0,
      radius: 14,
      dpr: 1,
      reduce: false,
      visible: document.visibilityState !== 'hidden',
      inView: true,
      raf: 0,
      lastFrame: 0,
      growStart: 0,
      animationStart: 0,
      seedSalt: 0,
      triggerActive: true,
      pointer: { x: 0, y: 0, active: false },
      pointerTimer: 0,
      resizeObserver: null,
      intersectionObserver: null,
      themeObserver: null,
      discoveryTimer: 0,
      discoveryInterval: 0,
      disposeHandlers: [],
      disposed: false
    }

    var motionQuery = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : null
    if (motionQuery) state.reduce = motionQuery.matches

    function now() {
      return root.performance && typeof root.performance.now === 'function'
        ? root.performance.now()
        : Date.now()
    }

    function isCrystal() {
      return state.config.skin === 'frosted-crystal'
    }

    function mainContext() {
      if (!state.context) return null
      state.context.setTransform(state.dpr, 0, 0, state.dpr, 0, 0)
      return state.context
    }

    function clipRadius() {
      return state.config.cornerRadius > 0
        ? Math.min(state.width, state.height) / 2 > state.config.cornerRadius
          ? state.config.cornerRadius
          : Math.min(state.width, state.height) / 2
        : state.radius
    }

    function clipToCard(ctx) {
      roundRectPath(ctx, state.width, state.height, clipRadius())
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

    function editorNode() {
      return (
        document.querySelector('[data-native-chat-prompt-editor="true"]') ||
        document.querySelector('[data-native-chat-prompt-editor]')
      )
    }

    function editorHasContent() {
      var editor = editorNode()
      if (!editor) return false
      if (typeof editor.value === 'string') return editor.value.trim().length > 0
      return String(editor.textContent || '').trim().length > 0
    }

    function triggerActive() {
      var trigger = state.config.trigger
      if (trigger === 'content') return editorHasContent()
      if (trigger === 'focus') {
        var editor = editorNode()
        var active = document.activeElement
        if (!active) return false
        return Boolean(
          (state.card && state.card.contains(active)) ||
            (editor && (editor === active || editor.contains(active)))
        )
      }
      if (trigger === 'working') {
        return Boolean(document.querySelector('[data-native-chat-working="true"]'))
      }
      return true
    }

    function clearCanvas() {
      var ctx = mainContext()
      if (!ctx) return
      ctx.clearRect(0, 0, state.width, state.height)
    }

    function rebuild(start) {
      if (state.disposed || !state.card || state.width < 8 || state.height < 8) return
      state.theme = readTheme(state.card)
      state.model = buildModel(state.config, state.width, state.height, state.seedSalt)
      state.model.radius = clipRadius()
      if (isCrystal()) {
        state.surface = makeLayer(function (ctx) {
          paintCrystalSurface(ctx, state.model, state.theme)
        })
        state.frost = makeLayer(function (ctx) {
          drawCrystalFrost(ctx, state.model, state.theme, 1)
        })
      } else {
        state.surface = null
        state.frost = null
      }
      state.animationStart = now()
      state.triggerActive = triggerActive()
      if (start === false) return
      if (!state.triggerActive) {
        clearCanvas()
        stopAnimation()
        return
      }
      if (isCrystal() && state.config.mode !== 'static' && !state.reduce) startAnimation()
      else if (!isCrystal() && state.config.motion !== 'static' && !state.reduce) startAnimation()
      else drawStatic()
    }

    function drawCrystalBase(ctx) {
      if (state.surface) ctx.drawImage(state.surface, 0, 0, state.width, state.height)
      if (state.frost) ctx.drawImage(state.frost, 0, 0, state.width, state.height)
    }

    function drawStatic() {
      stopAnimation()
      var ctx = mainContext()
      if (!ctx) return
      ctx.clearRect(0, 0, state.width, state.height)
      if (!state.triggerActive) return
      ctx.save()
      clipToCard(ctx)
      if (isCrystal()) {
        drawCrystalBase(ctx)
        drawSparkles(ctx, state.model, state.theme, 0, false)
      } else {
        drawScene(ctx, state.model, state.theme, 0, state.pointer, false)
      }
      ctx.restore()
    }

    function drawCrystalGrow(now) {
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

    function drawFrame(now) {
      var ctx = mainContext()
      if (!ctx || !state.model) return
      if (!triggerActive()) {
        state.triggerActive = false
        clearCanvas()
        return
      }
      state.triggerActive = true
      var time = (now - state.animationStart) / 1000
      if (isCrystal()) {
        if (state.config.mode === 'grow') {
          drawCrystalGrow(now)
          return
        }
        ctx.clearRect(0, 0, state.width, state.height)
        ctx.save()
        clipToCard(ctx)
        drawCrystalBase(ctx)
        if (state.config.mode === 'shimmer') {
          drawCrystalShimmer(ctx, state.model, state.theme, time, 1)
        }
        drawSparkles(ctx, state.model, state.theme, time, true)
        ctx.restore()
        return
      }
      ctx.clearRect(0, 0, state.width, state.height)
      ctx.save()
      clipToCard(ctx)
      drawScene(ctx, state.model, state.theme, time, state.pointer, false)
      ctx.restore()
    }

    function animate(now) {
      state.raf = 0
      if (state.disposed || !state.card) return
      if (state.reduce || !state.visible || !state.inView) return
      if (!triggerActive()) {
        state.triggerActive = false
        clearCanvas()
        return
      }
      state.triggerActive = true
      var fps = isCrystal()
        ? state.config.mode === 'grow'
          ? CRYSTAL_FPS
          : 20
        : state.config.motion === 'twinkle'
          ? 20
          : SCENE_FPS
      if (state.lastFrame && now - state.lastFrame < 1000 / fps - 2) {
        state.raf = root.requestAnimationFrame(animate)
        return
      }
      state.lastFrame = now
      drawFrame(now)
      state.raf = root.requestAnimationFrame(animate)
    }

    function startAnimation() {
      stopAnimation()
      if (state.disposed || !state.card) return
      if (state.reduce || !state.visible || !state.inView) return
      if (!state.triggerActive) return
      var animated = isCrystal()
        ? state.config.mode !== 'static'
        : state.config.motion !== 'static' && state.config.motion !== 'pointer'
      if (!animated) return
      if (!state.growStart) state.growStart = now()
      if (!state.animationStart) state.animationStart = now()
      state.lastFrame = 0
      state.raf = root.requestAnimationFrame(animate)
    }

    function stopAnimation() {
      if (state.raf) root.cancelAnimationFrame(state.raf)
      state.raf = 0
    }

    function requestDraw() {
      if (state.disposed || !state.card) return
      if (state.raf) return
      if (state.reduce || !state.visible || !state.inView) return
      if (!triggerActive()) {
        state.triggerActive = false
        clearCanvas()
        return
      }
      state.triggerActive = true
      state.raf = root.requestAnimationFrame(function (stamp) {
        state.raf = 0
        if (state.disposed) return
        if (isCrystal()) drawStatic()
        else {
          var ctx = mainContext()
          if (!ctx || !state.model) return
          ctx.clearRect(0, 0, state.width, state.height)
          ctx.save()
          clipToCard(ctx)
          drawScene(
            ctx,
            state.model,
            state.theme,
            state.config.motion === 'static' ? 0 : (now() - state.animationStart) / 1000,
            state.pointer,
            false
          )
          ctx.restore()
        }
      })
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
      state.canvas.style.borderRadius =
        state.config.cornerRadius > 0 ? state.config.cornerRadius + 'px' : ''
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
      state.canvas.className = 'pt-crystal-canvas pt-skin-studio-canvas'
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
            if (state.config.motion === 'static' && !isCrystal()) drawStatic()
            else if (isCrystal() && state.config.mode === 'static') drawStatic()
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
      if (!state.canvas.isConnected) card.insertBefore(state.canvas, card.firstChild)
      resize()
      // The runtime pick can change without a resize; refresh the gate too.
      var active = triggerActive()
      if (active !== state.triggerActive) {
        state.triggerActive = active
        if (active) {
          if (isCrystal() && state.config.mode === 'static') drawStatic()
          else if (!isCrystal() && state.config.motion === 'static') drawStatic()
          else startAnimation()
        } else {
          stopAnimation()
          clearCanvas()
        }
      }
    }

    function scheduleDiscover() {
      if (state.discoveryTimer) return
      state.discoveryTimer = root.setTimeout(function () {
        state.discoveryTimer = 0
        discover()
      }, 60)
    }

    function onPointerMove(event) {
      if (!state.card || state.disposed) return
      var rect = state.card.getBoundingClientRect()
      var x = Number(event.clientX) - rect.left
      var y = Number(event.clientY) - rect.top
      var inside =
        x > -60 && y > -60 && x < rect.width + 60 && y < rect.height + 60
      state.pointer = { x: x, y: y, active: inside }
      if (inside && state.pointerTimer) {
        root.clearTimeout(state.pointerTimer)
        state.pointerTimer = 0
      }
      if (!inside && !state.pointerTimer) {
        state.pointerTimer = root.setTimeout(function () {
          state.pointerTimer = 0
          state.pointer = { x: x, y: y, active: false }
          requestDraw()
        }, 900)
      }
      var interactive =
        state.config.motion === 'pointer' ||
        state.config.skin === 'liquid-metal-skin' ||
        state.config.skin === 'pixel-neon'
      if (interactive) requestDraw()
    }

    function onVisibility() {
      state.visible = document.visibilityState !== 'hidden'
      if (!state.visible) {
        stopAnimation()
        return
      }
      discover()
      if (isCrystal() && state.config.mode === 'static') drawStatic()
      else if (!isCrystal() && state.config.motion === 'static') drawStatic()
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
    state.discoveryInterval = root.setInterval(discover, 1200)
    document.addEventListener('focusin', scheduleDiscover, true)
    document.addEventListener('focusout', scheduleDiscover, true)
    document.addEventListener('input', scheduleDiscover, true)
    document.addEventListener('keyup', scheduleDiscover, true)
    document.addEventListener('visibilitychange', onVisibility)
    document.addEventListener('pointermove', onPointerMove, true)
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
      revision: REVISION,
      get disposed() {
        return state.disposed
      },
      update: function (next) {
        if (state.disposed) return
        state.config = normalizeConfig(next)
        state.seedSalt = 0
        if (!state.card) discover()
        if (state.card) {
          state.growStart = 0
          state.animationStart = 0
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
      resume: function () {
        if (state.disposed) return
        startAnimation()
      },
      pause: function () {
        stopAnimation()
      },
      diagnostics: function () {
        var stats = state.model ? modelStats(state.model) : null
        return {
          version: VERSION,
          revision: REVISION,
          skin: state.config.skin,
          attached: Boolean(state.card),
          width: state.width,
          height: state.height,
          radius: state.radius,
          dpr: state.dpr,
          theme: state.theme,
          mode: isCrystal() ? state.config.mode : state.config.motion,
          motion: state.config.motion,
          trigger: state.config.trigger,
          triggerActive: state.triggerActive,
          reducedMotion: state.reduce,
          paused: !state.raf,
          seed: state.model ? state.model.seed : null,
          branches: stats ? stats.branches : 0,
          segments: stats ? stats.segments : 0,
          grains: stats ? stats.grains : 0,
          shards: stats ? stats.shards : 0,
          bands: stats ? stats.bands : 0,
          blobs: stats ? stats.blobs : 0,
          pixels: stats ? stats.pixels : 0
        }
      },
      dispose: function () {
        if (state.disposed) return
        state.disposed = true
        if (state.discoveryTimer) root.clearTimeout(state.discoveryTimer)
        state.discoveryTimer = 0
        if (state.pointerTimer) root.clearTimeout(state.pointerTimer)
        state.pointerTimer = 0
        if (state.discoveryInterval) root.clearInterval(state.discoveryInterval)
        state.discoveryInterval = 0
        stopAnimation()
        document.removeEventListener('focusin', scheduleDiscover, true)
        document.removeEventListener('focusout', scheduleDiscover, true)
        document.removeEventListener('input', scheduleDiscover, true)
        document.removeEventListener('keyup', scheduleDiscover, true)
        document.removeEventListener('visibilitychange', onVisibility)
        document.removeEventListener('pointermove', onPointerMove, true)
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
    revision: REVISION,
    SKINS: SKINS,
    DEFAULTS: DEFAULTS,
    PLACEMENTS: PLACEMENTS,
    MOTIONS: MOTIONS,
    TRIGGERS: TRIGGERS,
    normalizeConfig: normalizeConfig,
    normalizeHex: normalizeHex,
    buildModel: buildModel,
    modelStats: modelStats,
    crystalPalette: crystalPalette,
    auroraPalette: auroraPalette,
    liquidPalette: liquidPalette,
    neonPalette: neonPalette,
    cornerIdsFor: cornerIdsFor,
    drawScene: drawScene,
    drawPreview: drawPreview,
    buildSkinPreviewSvg: buildSkinPreviewSvg,
    buildPreviewSvg: buildSkinPreviewSvg,
    buildV2Options: buildV2Options,
    svgDataUrl: svgDataUrl,
    attach: attach
  }

  if (typeof module === 'object' && module && module.exports) module.exports = api
  root.OrcaSkinStudio = api
  // Compatibility: the injector/bootstrap still refers to the historic global.
  root.OrcaFrostedCrystal = api
  if (root.window) {
    root.window.OrcaSkinStudio = api
    root.window.OrcaFrostedCrystal = api
  }
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this)
