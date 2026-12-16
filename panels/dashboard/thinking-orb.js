/*
 * Token Lens Thinking Orb — the single orb engine.
 *
 * This file is a classic script on purpose: the dashboard panel loads it with
 * a relative <script> tag, and tools/thinking-orb-runtime.mjs reads the same
 * file and injects its source into Orca over CDP. One engine, two hosts, no
 * duplicated drawing code.
 *
 * Design rules:
 *   - Canvas 2D with a real 3D pipeline (rotate, perspective, depth sort).
 *   - One requestAnimationFrame loop per instance, paused when hidden, when
 *     the host is offscreen, when the tab is in the background, when the user
 *     pauses the preview, or when prefers-reduced-motion is set.
 *   - DPR is capped at 2 and particle counts follow size and style, so a 20px
 *     orb is a different drawing from a 64px orb, not the same bitmap scaled.
 *   - Style switches never recreate the engine: particle targets morph and
 *     particle counts fade in or out.
 *
 * Nothing here touches the DOM until create()/attach() is called, which keeps
 * the pure profile helpers testable in Node without a browser.
 */
;(function (root) {
  'use strict'

  var VERSION = 2
  var TAU = Math.PI * 2
  var GOLDEN = Math.PI * (3 - Math.sqrt(5))

  var STYLES = [
    'working',
    'searching',
    'solving',
    'listening',
    'connecting',
    'composing',
    'breathing',
    'weaving',
    'shaping'
  ]
  var SIZES = [20, 32, 64]
  var COLORS = ['coolWhite', 'silver', 'ice', 'aurora', 'rainbow', 'custom']

  /*
   * Structural definitions. Every style has its own family, particle counts,
   * geometry and draw mode; `signature` is what the tests compare so two
   * styles can never silently collapse into the same drawing.
   */
  var STYLE_META = {
    working: {
      family: 'loose-sphere',
      draw: 'dots',
      counts: [46, 96, 190],
      cores: [0.5, 0.75, 1.1],
      links: 0,
      geometry: 'orbits+aggregation',
      signature: 'loose-sphere:dots:orbits'
    },
    searching: {
      family: 'rings',
      draw: 'dots+scan',
      counts: [54, 108, 210],
      cores: [0.5, 0.72, 1.05],
      links: 36,
      geometry: '3-tilted-rings+scan',
      signature: 'rings:dots+scan:3-rings'
    },
    solving: {
      family: 'lattice',
      draw: 'dots',
      counts: [64, 132, 260],
      cores: [0.45, 0.6, 0.9],
      links: 0,
      geometry: 'jittered-3d-lattice+recombine',
      signature: 'lattice:dots:recombine'
    },
    listening: {
      family: 'sphere',
      draw: 'dots+outline',
      counts: [44, 88, 170],
      cores: [0.5, 0.75, 1.1],
      links: 0,
      geometry: 'radial-soundwaves+outline',
      signature: 'sphere:dots+outline:radial-waves'
    },
    connecting: {
      family: 'network',
      draw: 'dots+links',
      counts: [34, 64, 120],
      cores: [0.45, 0.65, 0.95],
      links: 26,
      geometry: 'firing-links',
      signature: 'network:dots+links:firing'
    },
    composing: {
      family: 'spirals',
      draw: 'dots',
      counts: [50, 100, 190],
      cores: [0.48, 0.7, 1.05],
      links: 0,
      geometry: 'layered-helices',
      signature: 'spirals:dots:layered-helices'
    },
    breathing: {
      family: 'annulus',
      draw: 'radial-dashes',
      counts: [36, 64, 120],
      cores: [0.55, 0.8, 1.15],
      links: 0,
      geometry: 'hollow-ring+radial-dashes',
      signature: 'annulus:radial-dashes:hollow'
    },
    weaving: {
      family: 'curves',
      draw: 'curves',
      counts: [40, 80, 150],
      cores: [0.5, 0.7, 1.0],
      links: 0,
      geometry: 'lat-long+moebius',
      signature: 'curves:curves:lat-long+moebius'
    },
    shaping: {
      family: 'morph',
      draw: 'dots',
      counts: [46, 92, 180],
      cores: [0.5, 0.75, 1.1],
      links: 0,
      geometry: 'sphere-ring-spiral-ellipsoid',
      signature: 'morph:dots:four-shapes'
    }
  }

  var DEFAULT_CONFIG = {
    enabled: true,
    style: 'working',
    size: 32,
    cursorGravity: false,
    color: 'coolWhite',
    customColor: '#dbeafe',
    speed: 1,
    glow: 62,
    replaceSpinner: true,
    theme: 'auto'
  }

  var CORE_LINE = [0.35, 0.5, 0.72]
  var HALO = [0.7, 0.85, 1]

  /* Instances currently animating. More than a couple share the CPU. */
  var running = new Set()

  function clamp(value, min, max, fallback) {
    var number = Number(value)
    if (!isFinite(number)) return fallback
    return Math.min(max, Math.max(min, number))
  }

  function oneOf(value, allowed, fallback) {
    return allowed.indexOf(value) !== -1 ? value : fallback
  }

  function fract(value) {
    return value - Math.floor(value)
  }

  function hash(value) {
    var scaled = Math.sin(value * 127.1 + 311.7) * 43758.5453
    return fract(scaled)
  }

  function smoothstep(value) {
    var t = Math.min(1, Math.max(0, value))
    return t * t * (3 - 2 * t)
  }

  function hexToRgb(hex) {
    var value = String(hex || '').replace(/^#/, '')
    if (value.length === 3) {
      value = value
        .split('')
        .map(function (part) {
          return part + part
        })
        .join('')
    }
    if (!/^[0-9a-f]{6}$/i.test(value)) return { r: 219, g: 234, b: 254 }
    return {
      r: parseInt(value.slice(0, 2), 16),
      g: parseInt(value.slice(2, 4), 16),
      b: parseInt(value.slice(4, 6), 16)
    }
  }

  function rgbCss(rgb, alpha) {
    return 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',' + alpha.toFixed(3) + ')'
  }

  function normalize(input) {
    var raw = input && typeof input === 'object' ? input : {}
    var custom = typeof raw.customColor === 'string' ? raw.customColor.trim() : ''
    if (!/^#[0-9a-f]{6}$/i.test(custom)) custom = DEFAULT_CONFIG.customColor
    return {
      enabled: raw.enabled !== false,
      style: oneOf(raw.style, STYLES, DEFAULT_CONFIG.style),
      size: oneOf(Number(raw.size), SIZES, DEFAULT_CONFIG.size),
      cursorGravity: raw.cursorGravity === true,
      color: oneOf(raw.color, COLORS, DEFAULT_CONFIG.color),
      customColor: custom.toLowerCase(),
      speed: clamp(raw.speed, 0.25, 2.5, DEFAULT_CONFIG.speed),
      glow: clamp(raw.glow, 0, 100, DEFAULT_CONFIG.glow),
      replaceSpinner: raw.replaceSpinner !== false,
      theme: oneOf(raw.theme, ['auto', 'light', 'dark'], DEFAULT_CONFIG.theme)
    }
  }

  function sizeIndex(size) {
    var index = SIZES.indexOf(size)
    return index === -1 ? 1 : index
  }

  function buildProfile(input) {
    var config = normalize(input)
    var index = sizeIndex(config.size)
    var meta = STYLE_META[config.style]
    var curves = config.style === 'weaving' ? 14 : 0
    var curvePoints = config.style === 'weaving' ? [220, 330, 470][index] : 0
    return {
      style: config.style,
      size: config.size,
      color: config.color,
      family: meta.family,
      draw: meta.draw,
      geometry: meta.geometry,
      signature: meta.signature,
      particles: meta.counts[index],
      core: meta.cores[index],
      lineWidth: CORE_LINE[index],
      halo: HALO[index],
      maxLinks: config.style === 'connecting' ? meta.links * (index + 1) : 0,
      scanLinks: config.style === 'searching' ? meta.links * (index + 1) : 0,
      curves: curves,
      points: curvePoints,
      gravity: config.cursorGravity,
      dprCap: 2
    }
  }

  var PALETTES = {
    coolWhite: [
      { r: 236, g: 245, b: 255 },
      { r: 255, g: 255, b: 255 },
      { r: 196, g: 214, b: 238 },
      { r: 162, g: 186, b: 218 }
    ],
    silver: [
      { r: 228, g: 232, b: 238 },
      { r: 250, g: 252, b: 255 },
      { r: 168, g: 176, b: 188 },
      { r: 132, g: 140, b: 154 }
    ],
    ice: [
      { r: 206, g: 240, b: 255 },
      { r: 150, g: 214, b: 255 },
      { r: 110, g: 184, b: 238 },
      { r: 232, g: 250, b: 255 }
    ],
    aurora: [
      { r: 150, g: 255, b: 220 },
      { r: 118, g: 208, b: 255 },
      { r: 186, g: 160, b: 255 },
      { r: 120, g: 246, b: 196 }
    ],
    rainbow: [
      { r: 255, g: 154, b: 154 },
      { r: 255, g: 214, b: 140 },
      { r: 198, g: 246, b: 150 },
      { r: 130, g: 226, b: 220 },
      { r: 148, g: 174, b: 255 },
      { r: 214, g: 160, b: 255 }
    ]
  }

  /*
   * Light surfaces need darker particles: additively blended white is
   * invisible on a white chat canvas. These palettes keep the same cool
   * character at a readable contrast.
   */
  var LIGHT_PALETTES = {
    coolWhite: [
      { r: 72, g: 86, b: 104 },
      { r: 30, g: 38, b: 52 },
      { r: 118, g: 134, b: 158 },
      { r: 92, g: 108, b: 132 }
    ],
    silver: [
      { r: 92, g: 100, b: 112 },
      { r: 46, g: 52, b: 62 },
      { r: 136, g: 144, b: 156 },
      { r: 70, g: 78, b: 90 }
    ],
    ice: [
      { r: 38, g: 106, b: 154 },
      { r: 18, g: 64, b: 104 },
      { r: 64, g: 140, b: 192 },
      { r: 104, g: 172, b: 216 }
    ],
    aurora: [
      { r: 18, g: 122, b: 98 },
      { r: 28, g: 98, b: 170 },
      { r: 100, g: 74, b: 170 },
      { r: 24, g: 140, b: 94 }
    ]
  }

  function darken(color, amount) {
    var keep = Math.max(0, 1 - amount)
    return {
      r: Math.round(color.r * keep + 8),
      g: Math.round(color.g * keep + 10),
      b: Math.round(color.b * keep + 14)
    }
  }

  function makePalette(input, theme) {
    var config = normalize(input)
    var light = theme === 'light'
    if (config.color === 'custom') {
      var base = hexToRgb(config.customColor)
      if (light) {
        var luma = (base.r * 299 + base.g * 587 + base.b * 114) / 1000
        var ink = luma > 130 ? darken(base, 0.56) : base
        return [
          { r: Math.min(255, ink.r + 26), g: Math.min(255, ink.g + 28), b: Math.min(255, ink.b + 32) },
          ink,
          darken(ink, 0.26),
          darken(ink, 0.5)
        ]
      }
      return [
        { r: Math.round(255 - (255 - base.r) * 0.35), g: Math.round(255 - (255 - base.g) * 0.35), b: Math.round(255 - (255 - base.b) * 0.35) },
        base,
        { r: Math.round(base.r * 0.78), g: Math.round(base.g * 0.78), b: Math.round(base.b * 0.78) },
        { r: Math.round(base.r + (255 - base.r) * 0.55), g: Math.round(base.g + (255 - base.g) * 0.55), b: Math.round(base.b + (255 - base.b) * 0.55) }
      ]
    }
    if (light && LIGHT_PALETTES[config.color]) return LIGHT_PALETTES[config.color]
    var palette = PALETTES[config.color] || PALETTES.coolWhite
    if (light) {
      return palette.map(function (stop) {
        return darken(stop, 0.5)
      })
    }
    return palette
  }

  function colorAt(palette, position) {
    var length = palette.length
    var value = ((position % 1) + 1) % 1 * length
    var index = Math.floor(value) % length
    var next = (index + 1) % length
    var mix = value - Math.floor(value)
    var a = palette[index]
    var b = palette[next]
    return {
      r: Math.round(a.r + (b.r - a.r) * mix),
      g: Math.round(a.g + (b.g - a.g) * mix),
      b: Math.round(a.b + (b.b - a.b) * mix)
    }
  }

  function seedParticle(index) {
    var r1 = hash(index * 1.31 + 0.17)
    var r2 = hash(index * 2.17 + 0.73)
    var r3 = hash(index * 3.07 + 1.19)
    var r4 = hash(index * 4.53 + 2.31)
    var r5 = hash(index * 5.11 + 3.07)
    var r6 = hash(index * 6.23 + 4.41)
    var a1 = r1 * TAU
    var y = 2 * r2 - 1
    var ring = Math.sqrt(Math.max(0, 1 - y * y))
    var a2 = a1 + GOLDEN
    return {
      index: index,
      r1: r1,
      r2: r2,
      r3: r3,
      r4: r4,
      r5: r5,
      r6: r6,
      dir: r3 > 0.5 ? 1 : -1,
      a1: a1,
      a2: y,
      a3: ring * Math.cos(a1),
      a4: ring * Math.sin(a1),
      fx: ring * Math.cos(a1),
      fy: y,
      fz: ring * Math.sin(a1),
      f2x: ring * Math.cos(a2),
      f2y: y,
      f2z: ring * Math.sin(a2),
      x: 0,
      y: 0,
      z: 0,
      tx: 0,
      ty: 0,
      tz: 0,
      ts: 1,
      tb: 1,
      alpha: 0,
      alphaTarget: 0,
      sx: 0,
      sy: 0,
      depth: 0.5,
      scale: 1,
      gx: 0,
      gy: 0,
      boost: 0,
      act: 1
    }
  }

  /*
   * Every style writes a target position (and optional size/brightness
   * multipliers) into the particle. The engine then springs the rendered
   * position toward it, which is what makes a style switch a continuous
   * morph instead of a cut.
   */
  function targetFor(style, p, i, t, count) {
    var x = 0
    var y = 0
    var z = 0
    var sizeBoost = 1
    var bright = 1
    var boost = 0
    var act = 1

    if (style === 'working') {
      var speed = 0.35 + p.r3 * 0.9
      var theta = p.a1 + t * speed
      var phi = 0.25 + p.r4 * 1.5 + t * (0.2 + p.r2 * 0.35)
      var cluster = 1 + 0.14 * Math.sin(t * 0.7 + i * 0.37)
      var radius = (0.42 + p.r5 * 0.5) * cluster
      x = Math.sin(phi) * Math.cos(theta) * radius
      y = Math.cos(phi) * radius * 0.92
      z = Math.sin(phi) * Math.sin(theta) * radius
      bright = 0.7 + 0.3 * Math.sin(t * 1.1 + i * 0.9)
    } else if (style === 'searching') {
      var ring = i % 3
      var ringRadius = 0.52 + ring * 0.15
      var angle = p.a1 + t * (0.5 - ring * 0.09) * p.dir
      var tilt = 0.45 + ring * 0.42
      var localX = Math.cos(angle) * ringRadius
      var localZ = Math.sin(angle) * ringRadius
      var ripple = Math.sin(angle * 2 + t * 0.9 + ring) * 0.045
      x = localX
      y = ripple * Math.cos(tilt) - localZ * Math.sin(tilt) * 0.55
      z = localZ * Math.cos(tilt) + ripple * Math.sin(tilt)
      var scan = fract(t * 0.14) * TAU
      var delta = Math.atan2(Math.sin(angle - scan), Math.cos(angle - scan))
      boost = Math.exp(-(delta * delta) / 0.07)
      radius = 1 + boost * 0.06
      x *= radius
      y *= radius
      z *= radius
      bright = 0.55 + 0.45 * boost
      sizeBoost = 1 + boost * 0.65
    } else if (style === 'solving') {
      var side = Math.max(2, Math.round(Math.cbrt(count)))
      var ix = i % side
      var iy = Math.floor(i / side) % side
      var iz = Math.floor(i / (side * side)) % side
      var jx = (hash(i * 1.7 + 0.31) - 0.5) * 0.24
      var jy = (hash(i * 2.9 + 1.13) - 0.5) * 0.24
      var jz = (hash(i * 3.3 + 2.07) - 0.5) * 0.24
      var gridX = ((ix + 0.5) / side - 0.5) * 1.42 + jx
      var gridY = ((iy + 0.5) / side - 0.5) * 1.42 + jy
      var gridZ = ((iz + 0.5) / side - 0.5) * 1.42 + jz
      var epoch = Math.floor(t * 0.45)
      var blend = smoothstep(fract(t * 0.45) * 1.6)
      var spin = t * 0.18 + epoch * 0.4
      var cos = Math.cos(spin)
      var sin = Math.sin(spin)
      var swizzle = hash(epoch + i * 0.13) > 0.5 ? 1 : -1
      var ax = gridX * cos - gridY * sin
      var ay = gridX * sin + gridY * cos
      var bx = gridZ * cos - gridX * sin * swizzle
      var by = gridZ * sin + gridX * cos
      x = ax + (bx - ax) * blend * 0.7
      y = ay + (by - ay) * blend * 0.7
      z = gridZ * cos - gridX * sin
      var gather = 0.8 + 0.2 * Math.sin(t * 0.65 + i * 0.045)
      x *= gather
      y *= gather
      z *= gather
      bright = 0.55 + p.r6 * 0.45
      sizeBoost = 0.7 + p.r1 * 0.55
    } else if (style === 'listening') {
      var breathe = 1 + 0.035 * Math.sin(t * 2.05)
      var radius2 = 0.62 * breathe
      var wave = Math.sin(radius2 * 9 - t * 5.2 + p.a1 * 0.4) * 0.055
      var rad = radius2 + wave
      x = p.fx * rad
      y = p.fy * rad
      z = p.fz * rad
      bright = 0.6 + 0.4 * (0.5 + 0.5 * Math.sin(t * 2.6 + p.r1 * 6))
      sizeBoost = 0.85 + p.r4 * 0.5
    } else if (style === 'connecting') {
      var drift = 0.78 + 0.035 * Math.sin(t * 0.55 + i * 0.8)
      x = p.fx * drift
      y = p.fy * drift
      z = p.fz * drift
      act = 0.5 + 0.5 * Math.sin(t * 1.35 + i * 1.71)
      bright = 0.35 + 0.65 * act
      sizeBoost = 0.8 + act * 0.5
    } else if (style === 'composing') {
      var layer = i % 3
      var u = p.r1
      var angle2 = u * TAU * 2.1 + t * (0.45 + layer * 0.16) + layer * (TAU / 3)
      var radius3 = 0.28 + 0.44 * u
      x = Math.cos(angle2) * radius3
      z = Math.sin(angle2) * radius3
      y = (u - 0.5) * (1.05 + layer * 0.14) * (layer % 2 === 0 ? 1 : -1)
      y += 0.08 * Math.sin(u * 9 + t * 1.5 + layer)
      x += 0.04 * Math.cos(angle2 * 2 - t * 0.7 + layer)
      z += 0.04 * Math.sin(angle2 * 2 + t * 0.6 + layer)
      bright = 0.6 + 0.4 * (0.5 + 0.5 * Math.sin(angle2 * 2 + t + layer))
      sizeBoost = 0.8 + p.r2 * 0.55
    } else if (style === 'breathing') {
      var spin2 = t * 0.22
      var angle3 = p.a1 + spin2 * p.dir
      var breath = 1 + 0.055 * Math.sin(t * 0.95)
      var inner = 0.55 * breath
      var outer = inner + 0.1 + 0.16 * (0.5 + 0.5 * Math.sin(t * 1.35 + i * 0.41))
      var mid = (inner + outer) / 2
      var tilt2 = 0.16 * Math.sin(angle3 * 3 + t * 0.7)
      x = Math.cos(angle3) * mid
      y = tilt2
      z = Math.sin(angle3) * mid
      bright = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 1.9 + i * 0.23))
      sizeBoost = 1
      p.boost = outer
    } else if (style === 'shaping') {
      var cycle = t * 0.17
      var shapeIndex = Math.floor(cycle) % 4
      var morph = smoothstep(fract(cycle))
      var a = shapePoint(shapeIndex, p)
      var b = shapePoint((shapeIndex + 1) % 4, p)
      x = a.x + (b.x - a.x) * morph
      y = a.y + (b.y - a.y) * morph
      z = a.z + (b.z - a.z) * morph
      bright = 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(t * 1.2 + i * 0.31))
      sizeBoost = 0.8 + p.r5 * 0.5
    } else {
      x = p.fx * 0.7
      y = p.fy * 0.7
      z = p.fz * 0.7
    }

    p.tx = x
    p.ty = y
    p.tz = z
    p.ts = sizeBoost
    p.tb = bright
    p.alphaTarget = i < count ? 1 : 0
    p.act = act
    if (style === 'searching') p.boost = boost
  }

  function shapePoint(index, p) {
    if (index === 1) {
      var angle = p.r1 * TAU
      var tube = 0.1
      return {
        x: (0.64 + tube * Math.cos(p.r2 * TAU)) * Math.cos(angle),
        y: tube * Math.sin(p.r2 * TAU),
        z: (0.64 + tube * Math.cos(p.r2 * TAU)) * Math.sin(angle)
      }
    }
    if (index === 2) {
      var u = p.r1
      var a = u * TAU * 2.4 + p.r2 * 0.4
      return {
        x: Math.cos(a) * (0.16 + u * 0.5),
        y: (u - 0.5) * 1.16,
        z: Math.sin(a) * (0.16 + u * 0.5)
      }
    }
    if (index === 3) {
      return { x: p.fx * 0.78, y: p.fy * 0.48, z: p.fz * 0.62 }
    }
    return { x: p.fx * 0.7, y: p.fy * 0.7, z: p.fz * 0.7 }
  }

  function linkPairs(count, wanted, salt) {
    var pairs = []
    if (count < 2 || wanted <= 0) return pairs
    var guard = wanted * 3
    for (var k = 0; k < wanted && guard > 0; k += 1) {
      guard -= 1
      var a = Math.floor(hash(k * 1.9 + salt) * count)
      var b = Math.floor(hash(k * 2.7 + salt + 7.3) * count)
      if (a === b) b = (b + 1) % count
      if (a < 0 || b < 0) continue
      pairs.push([a, b, 0.4 + hash(k * 3.7 + salt) * 0.6])
    }
    return pairs
  }

  function create(options) {
    var opts = options || {}
    var win = opts.win || (typeof window !== 'undefined' ? window : null)
    var doc = opts.doc || (win && win.document) || (typeof document !== 'undefined' ? document : null)
    var canvas = opts.canvas
    if (!win || !canvas || typeof canvas.getContext !== 'function') return null
    var ctx
    try {
      ctx = canvas.getContext('2d')
    } catch (error) {
      ctx = null
    }
    if (!ctx) return null

    var config = normalize(opts.config)
    var profile = buildProfile(config)
    var activeTheme = 'dark'
    var palette = []
    var particles = []
    var pool = 0
    var rafId = 0
    var lastFrame = 0
    var clock = 0
    var dt = 1 / 60
    var disposed = false
    var failed = false
    var manualPaused = opts.paused === true
    var hidden = Boolean(doc && (doc.hidden || doc.visibilityState === 'hidden'))
    var offscreen = false
    var reduced = typeof opts.reducedMotion === 'boolean'
      ? opts.reducedMotion
      : Boolean(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches)
    var media = null
    var observer = null
    var observeTarget = opts.observe || null
    var initialized = false
    var pointer = { x: 0, y: 0, inside: false }
    var pairs = []
    var order = []
    var drawCount = { dots: 0, links: 0 }

    function dpr() {
      return Math.min(profile.dprCap, Math.max(1, Number(win.devicePixelRatio) || 1))
    }

    function resize() {
      var ratio = dpr()
      var size = profile.size
      canvas.width = Math.max(1, Math.round(size * ratio))
      canvas.height = Math.max(1, Math.round(size * ratio))
      if (canvas.style) {
        canvas.style.width = size + 'px'
        canvas.style.height = size + 'px'
      }
      try {
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      } catch (error) {
        /* A stub context may not implement transforms. */
      }
    }

    function ensurePool() {
      var target = Math.max(profile.particles, pool)
      while (particles.length < target) {
        var particle = seedParticle(particles.length)
        particle.x = particle.fx * 0.5
        particle.y = particle.fy * 0.5
        particle.z = particle.fz * 0.5
        particle.alpha = 0
        particle.alphaTarget = particles.length < profile.particles ? 1 : 0
        particles.push(particle)
      }
      pool = particles.length
    }

    function rebuildPairs() {
      pairs = linkPairs(profile.particles, profile.maxLinks, 3.1)
      var scan = linkPairs(profile.particles, profile.scanLinks, 8.7)
      for (var i = 0; i < scan.length; i += 1) pairs.push(scan[i])
    }

    function visibilityReason() {
      if (disposed) return 'disposed'
      if (config.enabled === false) return 'disabled'
      if (manualPaused) return 'paused'
      if (reduced) return 'reduced-motion'
      if (hidden) return 'hidden'
      if (offscreen) return 'offscreen'
      if (failed) return 'error'
      return null
    }

    /** Follow Orca's html.light/html.dark class, then the surface background. */
    var themeProbedAt = 0
    function detectTheme() {
      if (config.theme === 'light') return 'light'
      if (config.theme === 'dark') return 'dark'
      try {
        var element = doc && doc.documentElement
        if (element && element.classList) {
          if (element.classList.contains('light')) return 'light'
          if (element.classList.contains('dark')) return 'dark'
        }
      } catch (error) {
        /* Fall through to the background probe. */
      }
      // The probe forces a style read, so do it at most once a second and
      // otherwise reuse the last resolved theme.
      var now = Date.now()
      if (now - themeProbedAt < 1000) return activeTheme
      themeProbedAt = now
      try {
        var surface =
          (doc && doc.querySelector && doc.querySelector('[data-native-chat-root]')) ||
          (doc && doc.body)
        if (surface && win.getComputedStyle) {
          var background = win.getComputedStyle(surface).backgroundColor || ''
          var parts = /rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(background)
          if (parts) {
            var luma = (Number(parts[1]) * 299 + Number(parts[2]) * 587 + Number(parts[3]) * 114) / 1000
            if (luma > 170) return 'light'
            if (luma < 80) return 'dark'
          }
        }
      } catch (error) {
        /* Fall through to the media query. */
      }
      try {
        if (win.matchMedia && win.matchMedia('(prefers-color-scheme: light)').matches) {
          return 'light'
        }
      } catch (error) {
        /* Default to dark. */
      }
      return 'dark'
    }

    function active() {
      return visibilityReason() === null
    }

    function fpsCap() {
      var count = running.size + (rafId ? 0 : 1)
      if (count > 4) return 30
      if (count > 2) return 40
      return 60
    }

    function start() {
      if (disposed || rafId || !active()) return
      lastFrame = 0
      running.add(instance)
      try {
        rafId = win.requestAnimationFrame(loop)
      } catch (error) {
        failed = true
      }
    }

    function stop() {
      if (rafId) {
        try {
          win.cancelAnimationFrame(rafId)
        } catch (error) {
          /* Already gone. */
        }
      }
      rafId = 0
      running.delete(instance)
    }

    function sync() {
      if (active()) start()
      else stop()
      if (reduced && !disposed) draw()
    }

    function loop(now) {
      rafId = 0
      if (!active()) {
        running.delete(instance)
        return
      }
      var stamp = Number(now) || 0
      var minDelta = 1000 / fpsCap()
      if (lastFrame && stamp - lastFrame < minDelta - 1) {
        try {
          rafId = win.requestAnimationFrame(loop)
        } catch (error) {
          failed = true
        }
        return
      }
      var elapsed = lastFrame ? (stamp - lastFrame) / 1000 : 1 / 60
      lastFrame = stamp
      dt = Math.min(0.05, Math.max(1 / 120, elapsed))
      clock += dt * config.speed
      try {
        draw()
      } catch (error) {
        failed = true
        stop()
        return
      }
      try {
        rafId = win.requestAnimationFrame(loop)
      } catch (error) {
        failed = true
      }
    }

    function project(p, rotation) {
      var cosY = Math.cos(rotation)
      var sinY = Math.sin(rotation)
      var cosX = Math.cos(rotation * 0.31)
      var sinX = Math.sin(rotation * 0.31)
      var x1 = p.x * cosY + p.z * sinY
      var z1 = -p.x * sinY + p.z * cosY
      var y1 = p.y * cosX - z1 * sinX
      var z2 = p.y * sinX + z1 * cosX
      var perspective = 2.6 / (2.6 - z2 * 0.85)
      var field = profile.size * 0.44
      p.sx = profile.size / 2 + x1 * field * perspective
      p.sy = profile.size / 2 + y1 * field * perspective
      p.depth = Math.min(1, Math.max(0, (z2 + 1) / 2))
      p.scale = perspective
    }

    function update() {
      var t = clock
      var style = profile.style
      var count = profile.particles
      ensurePool()
      var styleAge = clock
      var morphing = instance._styleAt >= 0 && styleAge - instance._styleAt < 0.9
      var spring = 1 - Math.exp(-dt * (morphing ? 11 : 7))
      var alphaSpring = 1 - Math.exp(-dt * 8)
      var rotation = t * 0.36 + 0.4
      var gravity = config.cursorGravity
      var size = profile.size
      var radius = size * 0.55
      for (var i = 0; i < particles.length; i += 1) {
        var p = particles[i]
        targetFor(style, p, i, t, count)
        if (!initialized) {
          p.x = p.tx
          p.y = p.ty
          p.z = p.tz
        } else {
          p.x += (p.tx - p.x) * spring
          p.y += (p.ty - p.y) * spring
          p.z += (p.tz - p.z) * spring
        }
        p.alpha += (p.alphaTarget - p.alpha) * alphaSpring
        project(p, rotation)
        var wantX = 0
        var wantY = 0
        if (gravity && pointer.inside) {
          var dx = pointer.x - p.sx
          var dy = pointer.y - p.sy
          var distance = Math.sqrt(dx * dx + dy * dy)
          if (distance < radius) {
            var pull = 1 - distance / radius
            var strength = pull * pull * size * 0.35 * (0.6 + p.r4 * 0.7)
            var nx = distance > 0.001 ? dx / distance : 0
            var ny = distance > 0.001 ? dy / distance : 0
            wantX = nx * strength - ny * strength * 0.34
            wantY = ny * strength + nx * strength * 0.34
          }
        }
        var pullSpring = 1 - Math.exp(-dt * 12)
        p.gx += (wantX - p.gx) * pullSpring
        p.gy += (wantY - p.gy) * pullSpring
        p.sx += p.gx
        p.sy += p.gy
      }
      initialized = true
    }

    function particleColor(p, t) {
      var position = (p.r6 * 0.55 + p.depth * 0.35) % 1
      if (config.color === 'rainbow') position = (p.r6 + t * 0.03 + p.depth * 0.25) % 1
      return colorAt(palette, position)
    }

    function dotAlpha(p) {
      var glow = config.glow / 100
      return p.alpha * (0.28 + p.depth * 0.72) * (0.55 + 0.45 * glow) * p.tb
    }

    function drawDots(order, t) {
      var glow = config.glow / 100
      var haloStrength = profile.halo * (0.05 + 0.2 * glow)
      for (var n = 0; n < order.length; n += 1) {
        var p = order[n]
        if (p.alpha <= 0.015) continue
        var color = particleColor(p, t)
        var alpha = dotAlpha(p)
        if (alpha <= 0.01) continue
        var core = profile.core * p.ts * (0.55 + p.depth * 0.75)
        if (core < 0.55) core = 0.55
        var halo = core * (2.2 + 1.4 * glow)
        try {
          ctx.fillStyle = rgbCss(color, Math.min(0.95, alpha))
          ctx.beginPath()
          ctx.arc(p.sx, p.sy, Math.max(0.35, core), 0, TAU)
          ctx.fill()
          if (haloStrength > 0.01) {
            ctx.fillStyle = rgbCss(color, Math.min(0.5, alpha * haloStrength))
            ctx.beginPath()
            ctx.arc(p.sx, p.sy, halo, 0, TAU)
            ctx.fill()
          }
        } catch (error) {
          failed = true
          return
        }
        drawCount.dots += 1
      }
    }

    function drawLinks(t) {
      var limit = (profile.size / 32) * 0.62
      for (var i = 0; i < pairs.length; i += 1) {
        var pair = pairs[i]
        var a = particles[pair[0]]
        var b = particles[pair[1]]
        if (!a || !b || a.alpha <= 0.2 || b.alpha <= 0.2) continue
        if (profile.style === 'searching' && a.index === b.index) continue
        var dx = a.x - b.x
        var dy = a.y - b.y
        var dz = a.z - b.z
        var distance = Math.sqrt(dx * dx + dy * dy + dz * dz)
        if (distance > limit) continue
        var activity = profile.style === 'connecting' ? a.act * b.act : a.boost
        if (activity < 0.28) continue
        var alpha =
          (1 - distance / limit) *
          activity *
          (0.18 + 0.25 * (config.glow / 100)) *
          Math.min(a.depth, b.depth)
        if (alpha <= 0.012) continue
        var color = colorAt(palette, (a.r6 + b.r6) / 2)
        ctx.strokeStyle = rgbCss(color, alpha)
        ctx.lineWidth = profile.lineWidth
        ctx.beginPath()
        ctx.moveTo(a.sx, a.sy)
        ctx.lineTo(b.sx, b.sy)
        ctx.stroke()
        drawCount.links += 1
      }
    }

    function drawAnnulus(t) {
      var glow = config.glow / 100
      for (var i = 0; i < particles.length; i += 1) {
        var p = particles[i]
        if (p.alpha <= 0.02) continue
        var inner = 0.55 * (1 + 0.055 * Math.sin(t * 0.95))
        var outer = p.boost || inner + 0.12
        var angle = p.a1 + t * 0.22 * p.dir
        var color = particleColor(p, t)
        var alpha = p.alpha * (0.34 + 0.44 * p.depth) * (0.6 + 0.4 * glow)
        var pointA = projectPoint(Math.cos(angle) * inner, 0, Math.sin(angle) * inner, t)
        var pointB = projectPoint(Math.cos(angle) * outer, 0, Math.sin(angle) * outer, t)
        ctx.strokeStyle = rgbCss(color, Math.min(0.9, alpha))
        ctx.lineWidth = Math.max(0.8, profile.lineWidth * 1.5)
        ctx.beginPath()
        ctx.moveTo(pointA.x, pointA.y)
        ctx.lineTo(pointB.x, pointB.y)
        ctx.stroke()
        drawCount.links += 1
      }
      // Two faint guide rings make the hollow centre legible without filling it.
      var ringColor = palette[0] || { r: 230, g: 240, b: 255 }
      for (var ring = 0; ring < 2; ring += 1) {
        var radius = (0.55 + ring * 0.18) * (1 + 0.055 * Math.sin(t * 0.95))
        ctx.strokeStyle = rgbCss(ringColor, 0.07 + 0.08 * glow)
        ctx.lineWidth = profile.lineWidth * 0.8
        ctx.beginPath()
        for (var step = 0; step <= 48; step += 1) {
          var ringAngle = (step / 48) * TAU
          var point = projectPoint(
            Math.cos(ringAngle) * radius,
            0,
            Math.sin(ringAngle) * radius,
            t
          )
          if (step === 0) ctx.moveTo(point.x, point.y)
          else ctx.lineTo(point.x, point.y)
        }
        ctx.stroke()
      }
    }

    function projectPoint(x, y, z, t) {
      var rotation = t * 0.36 + 0.4
      var cosY = Math.cos(rotation)
      var sinY = Math.sin(rotation)
      var cosX = Math.cos(rotation * 0.31)
      var sinX = Math.sin(rotation * 0.31)
      var x1 = x * cosY + z * sinY
      var z1 = -x * sinY + z * cosY
      var y1 = y * cosX - z1 * sinX
      var z2 = y * sinX + z1 * cosX
      var perspective = 2.6 / (2.6 - z2 * 0.85)
      var field = profile.size * 0.44
      return {
        x: profile.size / 2 + x1 * field * perspective,
        y: profile.size / 2 + y1 * field * perspective,
        depth: Math.min(1, Math.max(0, (z2 + 1) / 2))
      }
    }

    function drawOutline(t) {
      var breathe = 1 + 0.035 * Math.sin(t * 2.05)
      var radius = 0.62 * breathe
      var glow = config.glow / 100
      var alpha = 0.08 + 0.1 * glow
      ctx.strokeStyle = rgbCss(palette[0], alpha)
      ctx.lineWidth = profile.lineWidth
      ctx.beginPath()
      for (var step = 0; step <= 64; step += 1) {
        var angle = (step / 64) * TAU
        var point = projectPoint(Math.cos(angle) * radius, 0, Math.sin(angle) * radius, t)
        if (step === 0) ctx.moveTo(point.x, point.y)
        else ctx.lineTo(point.x, point.y)
      }
      ctx.stroke()
    }

    function drawWeave(t) {
      var glow = config.glow / 100
      var steps = profile.size === 64 ? 30 : 20
      var color = palette[1] || palette[0]
      var lineWidth = profile.lineWidth
      function segment(points) {
        for (var index = 1; index < points.length; index += 1) {
          var a = points[index - 1]
          var b = points[index]
          var alpha = (0.16 + 0.2 * glow) * Math.min(a.depth, b.depth)
          if (alpha <= 0.012) continue
          ctx.strokeStyle = rgbCss(color, alpha)
          ctx.lineWidth = lineWidth
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.stroke()
        }
        drawCount.links += points.length
      }
      var k
      var latitudeCount = 4
      for (k = 0; k < latitudeCount; k += 1) {
        var y0 = (k / (latitudeCount - 1) - 0.5) * 1.38
        var ring = Math.sqrt(Math.max(0, 0.72 * 0.72 - y0 * y0))
        var points = []
        for (var step = 0; step <= steps; step += 1) {
          var angle = (step / steps) * TAU + t * (0.25 + k * 0.05)
          var wobble = 1 + 0.04 * Math.sin(t * 0.8 + angle * 3 + k)
          points.push(
            projectPoint(
              Math.cos(angle) * ring * wobble,
              y0,
              Math.sin(angle) * ring * wobble,
              t
            )
          )
        }
        segment(points)
      }
      var meridianCount = profile.size === 64 ? 9 : 7
      for (k = 0; k < meridianCount; k += 1) {
        var baseAngle = (k / meridianCount) * TAU + t * 0.1
        var arc = []
        for (var step2 = 0; step2 <= steps; step2 += 1) {
          var phi = (step2 / steps - 0.5) * Math.PI
          var radius = 0.72 + 0.05 * Math.sin(t * 0.7 + phi * 4 + k)
          arc.push(
            projectPoint(
              Math.cos(phi) * Math.cos(baseAngle) * radius,
              Math.sin(phi) * radius,
              Math.cos(phi) * Math.sin(baseAngle) * radius,
              t
            )
          )
        }
        segment(arc)
      }
      for (k = 0; k < 2; k += 1) {
        var band = []
        for (var step3 = 0; step3 <= steps * 1.6; step3 += 1) {
          var u = (step3 / (steps * 1.6)) * TAU + t * 0.16 + k * Math.PI
          var twist = u * 0.5
          var width = 0.15
          var radius2 = 0.62 + width * Math.cos(twist)
          band.push(
            projectPoint(
              radius2 * Math.cos(u),
              width * Math.sin(twist),
              radius2 * Math.sin(u),
              t
            )
          )
        }
        segment(band)
      }
    }

    function draw() {
      drawCount.dots = 0
      drawCount.links = 0
      var theme = detectTheme()
      if (theme !== activeTheme) {
        activeTheme = theme
        palette = makePalette(config, activeTheme)
      }
      try {
        ctx.setTransform(dpr(), 0, 0, dpr(), 0, 0)
        ctx.clearRect(0, 0, profile.size, profile.size)
        ctx.globalCompositeOperation = activeTheme === 'light' ? 'source-over' : 'lighter'
      } catch (error) {
        failed = true
        return
      }
      update()
      var t = clock
      order.length = 0
      for (var i = 0; i < particles.length; i += 1) {
        var p = particles[i]
        if (p.alpha > 0.015) order.push(p)
      }
      order.sort(function (a, b) {
        return a.depth - b.depth
      })
      if (profile.style === 'weaving') {
        drawWeave(t)
      } else {
        if (profile.style === 'searching' || profile.style === 'connecting') drawLinks(t)
        if (profile.style === 'listening') drawOutline(t)
        if (profile.style === 'breathing') drawAnnulus(t)
        else drawDots(order, t)
      }
      try {
        ctx.globalCompositeOperation = 'source-over'
      } catch (error) {
        /* Ignore stub contexts. */
      }
    }

    function setReduced(next) {
      reduced = next === true
      sync()
      if (reduced) draw()
    }

    var instance = {
      version: VERSION,
      _styleAt: -1,
      get config() {
        return config
      },
      get profile() {
        return profile
      },
      apply: function (next) {
        if (disposed) return instance
        var beforeStyle = profile.style
        var beforeSize = profile.size
        config = normalize(next)
        profile = buildProfile(config)
        activeTheme = detectTheme()
        palette = makePalette(config, activeTheme)
        if (profile.size !== beforeSize) resize()
        if (profile.style !== beforeStyle) {
          instance._styleAt = clock
          rebuildPairs()
        }
        ensurePool()
        sync()
        if (reduced) draw()
        return instance
      },
      setPaused: function (paused) {
        manualPaused = paused === true
        sync()
        if (reduced) draw()
        return instance
      },
      isPaused: function () {
        return !active()
      },
      setPointer: function (x, y, inside) {
        pointer.x = Number(x) || 0
        pointer.y = Number(y) || 0
        pointer.inside = inside !== false
        return instance
      },
      clearPointer: function () {
        pointer.inside = false
        return instance
      },
      drawOnce: function () {
        draw()
        return instance
      },
      diagnostics: function () {
        return {
          version: VERSION,
          style: profile.style,
          size: profile.size,
          color: profile.color,
          family: profile.family,
          particles: profile.particles,
          pool: particles.length,
          links: profile.maxLinks + profile.scanLinks,
          points: profile.points,
          gravity: config.cursorGravity,
          reducedMotion: reduced,
          theme: activeTheme,
          paused: !active(),
          reason: visibilityReason(),
          dpr: dpr(),
          fpsCap: fpsCap(),
          mount: opts.mount || null,
          drawn: drawCount.dots + drawCount.links
        }
      },
      dispose: function () {
        if (disposed) return
        disposed = true
        stop()
        if (observer) {
          try {
            observer.disconnect()
          } catch (error) {
            /* Already disconnected. */
          }
          observer = null
        }
        if (media) {
          try {
            if (media.removeEventListener) media.removeEventListener('change', onMotionChange)
            else if (media.removeListener) media.removeListener(onMotionChange)
          } catch (error) {
            /* Ignore. */
          }
          media = null
        }
        if (doc && doc.removeEventListener) {
          try {
            doc.removeEventListener('visibilitychange', onVisibilityChange)
          } catch (error) {
            /* Ignore. */
          }
        }
        try {
          ctx.setTransform(1, 0, 0, 1, 0, 0)
          ctx.clearRect(0, 0, canvas.width, canvas.height)
        } catch (error) {
          /* Ignore. */
        }
        particles.length = 0
      }
    }

    function onMotionChange(event) {
      setReduced(event && event.matches === true)
    }

    function onVisibilityChange() {
      hidden = Boolean(doc && (doc.hidden || doc.visibilityState === 'hidden'))
      sync()
    }

    if (typeof win.matchMedia === 'function') {
      try {
        media = win.matchMedia('(prefers-reduced-motion: reduce)')
        reduced = Boolean(media && media.matches)
        if (media) {
          if (media.addEventListener) media.addEventListener('change', onMotionChange)
          else if (media.addListener) media.addListener(onMotionChange)
        }
      } catch (error) {
        media = null
      }
    }
    if (doc && doc.addEventListener) doc.addEventListener('visibilitychange', onVisibilityChange)
    if (typeof win.IntersectionObserver === 'function' && observeTarget) {
      try {
        observer = new win.IntersectionObserver(function (entries) {
          if (!entries || !entries.length) return
          offscreen = !entries.some(function (entry) {
            return entry.isIntersecting
          })
          sync()
        }, { threshold: 0.01 })
        observer.observe(observeTarget)
      } catch (error) {
        observer = null
      }
    }

    activeTheme = detectTheme()
    palette = makePalette(config, activeTheme)
    resize()
    ensurePool()
    rebuildPairs()
    if (reduced) draw()
    else drawOnceIdle()
    sync()
    if (!active() && !reduced) draw()

    return instance

    /* Draw a first frame even while waiting for the first rAF. */
    function drawOnceIdle() {
      try {
        draw()
      } catch (error) {
        failed = true
      }
    }
  }

  function attach(input, env) {
    var e = env || {}
    var win = e.win || root
    var doc = e.doc || (win && win.document)
    if (!win || !doc || typeof doc.createElement !== 'function' || typeof doc.querySelector !== 'function') {
      return null
    }
    var existing = win.__powertoolsOrb
    if (existing && existing.version === VERSION) {
      existing.apply(input)
      return existing
    }
    if (existing && typeof existing.dispose === 'function') {
      try {
        existing.dispose()
      } catch (error) {
        /* Ignore a half-alive previous instance. */
      }
    }

    var config = normalize(input)
    var host = null
    var canvas = null
    var engine = null
    var mountedAt = null
    var working = false
    var scheduled = 0
    var mutationObserver = null
    var pointerBound = false
    var disposed = false

    function setHostPosition() {
      if (!host || mountedAt !== 'float') return
      try {
        var rootEl = doc.querySelector('[data-native-chat-root]')
        if (!rootEl || !rootEl.getBoundingClientRect) return
        var rootRect = rootEl.getBoundingClientRect()
        var reference =
          doc.querySelector('.native-chat-composer-card') ||
          doc.querySelector('[data-native-chat-dock-pinned]')
        var size = config.size
        if (reference && reference.getBoundingClientRect) {
          var rect = reference.getBoundingClientRect()
          var left = rect.right - rootRect.left - size - 14
          var top = rect.top - rootRect.top - size - 8
          host.style.left = Math.max(2, left) + 'px'
          host.style.top = Math.max(2, top) + 'px'
        }
        host.style.width = size + 'px'
        host.style.height = size + 'px'
      } catch (error) {
        /* Fall back to the default CSS position. */
      }
    }

    function ensureCanvas() {
      if (canvas) return
      canvas = doc.createElement('canvas')
      canvas.className = 'pt-orb-canvas'
      canvas.setAttribute('aria-hidden', 'true')
      engine = create({
        canvas: canvas,
        config: config,
        win: win,
        doc: doc,
        // The host is deliberately zero-sized, so observe the canvas: a
        // zero-area intersection target is not a reliable visibility signal.
        observe: canvas,
        mount: 'chat'
      })
    }

    function bindPointer() {
      if (pointerBound || !win.addEventListener) return
      pointerBound = true
      win.addEventListener('pointermove', onPointerMove, true)
      win.addEventListener('pointerleave', onPointerLeave, true)
      win.addEventListener('blur', onPointerLeave, true)
    }

    function onPointerMove(event) {
      if (!config.cursorGravity || !canvas || !canvas.getBoundingClientRect) return
      var rect = canvas.getBoundingClientRect()
      var x = event.clientX - rect.left
      var y = event.clientY - rect.top
      var inside = x > -rect.width * 0.8 && y > -rect.height * 0.8 && x < rect.width * 1.8 && y < rect.height * 1.8
      if (engine) engine.setPointer(x, y, inside)
    }

    function onPointerLeave() {
      if (engine) engine.clearPointer()
    }

    function sync() {
      if (disposed) return
      try {
        var rootEl = doc.querySelector('[data-native-chat-root]')
        var activeRow = rootEl
          ? rootEl.querySelector('[data-native-chat-turn-status="active"]')
          : null
        if (!activeRow) activeRow = doc.querySelector('[data-native-chat-turn-status="active"]')
        var activeRoot = activeRow ? activeRow.closest('[data-native-chat-root]') : null
        var targetRoot = activeRoot || rootEl
        var workingNow = Boolean(
          activeRow ||
            (targetRoot && targetRoot.getAttribute('data-native-chat-working') === 'true')
        )
        working = workingNow
        if (!targetRoot && !activeRow) {
          if (host) host.style.display = 'none'
          if (engine) engine.setPaused(true)
          return false
        }
        if (!host) {
          host = doc.createElement('div')
          host.className = 'pt-orb-host'
          host.setAttribute('aria-hidden', 'true')
          host.style.pointerEvents = 'none'
        }
        ensureCanvas()
        var mountTarget = activeRow || targetRoot
        var mode = activeRow ? 'inline' : 'float'
        if (host.parentNode !== mountTarget) {
          try {
            mountTarget.appendChild(host)
          } catch (error) {
            /* A detached React node; retry on the next mutation. */
          }
        }
        mountedAt = mode
        if (mode === 'inline') {
          host.className = 'pt-orb-host pt-orb-host--inline'
          host.style.position = 'relative'
          host.style.width = '0px'
          host.style.height = '0px'
          host.style.left = ''
          host.style.top = ''
          canvas.style.position = 'absolute'
          canvas.style.left = '6px'
          canvas.style.top = '50%'
          canvas.style.transform = 'translateY(-50%)'
        } else {
          host.className = 'pt-orb-host pt-orb-host--float'
          host.style.position = 'absolute'
          host.style.width = config.size + 'px'
          host.style.height = config.size + 'px'
          canvas.style.position = 'absolute'
          canvas.style.left = '0px'
          canvas.style.top = '0px'
          canvas.style.transform = 'none'
          setHostPosition()
        }
        if (!host.contains(canvas)) host.appendChild(canvas)
        host.style.display = working && config.enabled !== false ? '' : 'none'
        if (engine) engine.setPaused(!working || config.enabled === false)
        return working
      } catch (error) {
        return false
      }
    }

    function schedule() {
      if (disposed || scheduled) return
      scheduled = win.setTimeout
        ? win.setTimeout(function () {
            scheduled = 0
            sync()
          }, 160)
        : 0
      if (!scheduled) sync()
    }

    var controller = {
      version: VERSION,
      apply: function (next) {
        config = normalize(next)
        if (engine) engine.apply(config)
        if (config.cursorGravity) bindPointer()
        sync()
        return controller
      },
      sync: sync,
      setPaused: function (paused) {
        if (engine) engine.setPaused(paused === true)
      },
      isWorking: function () {
        return working
      },
      diagnostics: function () {
        var inner = engine
          ? engine.diagnostics()
          : {
              version: VERSION,
              style: config.style,
              size: config.size,
              particles: 0,
              paused: true,
              reason: 'no-engine'
            }
        inner.mount = mountedAt || 'none'
        inner.host = Boolean(host && host.parentNode)
        inner.working = working
        inner.enabled = config.enabled !== false
        return inner
      },
      dispose: function () {
        if (disposed) return
        disposed = true
        if (mutationObserver) {
          try {
            mutationObserver.disconnect()
          } catch (error) {
            /* Ignore. */
          }
          mutationObserver = null
        }
        if (win.removeEventListener && pointerBound) {
          try {
            win.removeEventListener('pointermove', onPointerMove, true)
            win.removeEventListener('pointerleave', onPointerLeave, true)
            win.removeEventListener('blur', onPointerLeave, true)
          } catch (error) {
            /* Ignore. */
          }
        }
        if (win.removeEventListener) {
          for (var index = 0; index < listenTargets.length; index += 1) {
            var item = listenTargets[index]
            try {
              item.target.removeEventListener(item.event, schedule, true)
            } catch (error) {
              /* Ignore. */
            }
          }
        }
        if (engine) engine.dispose()
        if (host && host.parentNode) host.parentNode.removeChild(host)
        engine = null
        host = null
        canvas = null
        if (win.__powertoolsOrb === controller) win.__powertoolsOrb = null
      }
    }

    var listenTargets = []
    try {
      var MutationObserverCtor = win.MutationObserver
      if (typeof MutationObserverCtor === 'function') {
        mutationObserver = new MutationObserverCtor(schedule)
        mutationObserver.observe(doc.documentElement || doc.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-native-chat-working', 'data-native-chat-turn-status']
        })
      }
      if (win.addEventListener) {
        var targets = [
          [win, 'resize'],
          [win, 'scroll']
        ]
        for (var index = 0; index < targets.length; index += 1) {
          var target = targets[index][0]
          var event = targets[index][1]
          target.addEventListener(event, schedule, true)
          listenTargets.push({ target: target, event: event })
        }
      }
    } catch (error) {
      /* Observation is best effort; the initial sync still mounts. */
    }

    if (config.cursorGravity) bindPointer()
    sync()
    win.__powertoolsOrb = controller
    return controller
  }

  /* A small governor shared by every instance in this document. */
  function activeInstances() {
    return running.size
  }

  var api = {
    version: VERSION,
    STYLES: STYLES.slice(),
    SIZES: SIZES.slice(),
    COLORS: COLORS.slice(),
    DEFAULT_CONFIG: DEFAULT_CONFIG,
    STYLE_META: STYLE_META,
    normalize: normalize,
    buildProfile: buildProfile,
    makePalette: makePalette,
    colorAt: colorAt,
    activeInstances: activeInstances,
    create: create,
    attach: attach
  }

  if (root) root.ThinkingOrb = api
})(typeof window !== 'undefined' ? window : globalThis)
