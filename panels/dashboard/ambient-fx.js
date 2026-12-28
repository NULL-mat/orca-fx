/*
 * Ambient FX — 18 distinct environment effects for the Orca FX composer.
 *
 * A dependency-free classic script. It is loaded three ways:
 *   - as a <script src> in the FX panel,
 *   - evaluated by the panel preview adapter against its own <canvas>,
 *   - embedded as a string in the CDP injector and evaluated in Orca.
 *
 * The engine is deliberately a small, testable core:
 *   buildWorld()      deterministic field/particle model for one canvas size
 *   stepWorld()       advances every material with its own motion model
 *   drawWorld()       paints the field, the particles and the edge deposits
 *   mount()/attach()  browser lifecycle, DPR, visibility, discovery, teardown
 *
 * Every effect has its own shape, motion and palette. There is no shared
 * "glowing dot" renderer: snow crystals, petals, leaves, rain streaks, aurora
 * curtains, plasma arcs, meteors, pixels, glyph chains, field lines, shards,
 * mist, bubbles and mercury droplets all draw differently. The physics is a
 * lightweight real-time approximation (see README); there is no fluid solver
 * and no rigid-body solver.
 */
;(function (root) {
  'use strict'

  var VERSION = 3
  var TAU = Math.PI * 2
  var MAX_PARTICLES = 280
  var MAX_DEPOSITS = 90
  var MAX_BURST = 140
  var MAX_RIPPLE = 40
  var MAX_ARC = 18

  var GROUPS = [
    { id: 'nature', name: '自然', nameEn: 'Nature' },
    { id: 'energy', name: '能量', nameEn: 'Energy' },
    { id: 'tech', name: '科技', nameEn: 'Tech' },
    { id: 'fluid', name: '流体', nameEn: 'Fluid' }
  ]

  function def(group, name, nameEn, color, accent, model, n, size, speed, dir, extra) {
    var item = {
      group: group,
      name: name,
      nameEn: nameEn,
      color: color,
      accent: accent,
      model: model,
      n: n,
      size: size,
      speed: speed,
      dir: dir
    }
    if (extra) {
      for (var key in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, key)) item[key] = extra[key]
      }
    }
    return item
  }

  /**
   * `model` is the motion/draw family. `dir` is how a particle relates to the
   * composer edge: `in` approaches it, `out` leaves it, `free` roams.
   * The numbers are starting values, not limits; density/size/speed scale them.
   */
  var PRESETS = {
    snow: def('nature', '冰霜飘雪', 'Frost & Snow', '#c8e7ff', '#ffffff', 'snow', 66, 2.15, 25, 'in', { fps: 38 }),
    sakura: def('nature', '樱花飘落', 'Sakura Drift', '#f7a8c8', '#fff2f7', 'sakura', 30, 4.7, 26, 'in', { fps: 32 }),
    fireflies: def('nature', '流萤微光', 'Fireflies', '#ddf48b', '#fff6b8', 'fireflies', 38, 2.05, 11, 'free', { fps: 34, free: true }),
    rain: def('nature', '雨落凝珠', 'Rain Beads', '#9bdcff', '#e8f8ff', 'rain', 72, 1.45, 195, 'in', { fps: 40 }),
    autumn: def('nature', '秋叶随风', 'Autumn Leaves', '#dd8a45', '#ffd28a', 'autumn', 26, 5.1, 27, 'in', { fps: 30 }),
    butterfly: def('nature', '幻蝶', 'Butterflies', '#bca4ff', '#e9e2ff', 'butterfly', 12, 6.4, 16, 'free', { fps: 32, free: true }),
    stardust: def('energy', '星际尘埃', 'Stardust', '#aab4ff', '#f0f4ff', 'stardust', 70, 1.55, 14, 'out', { fps: 34 }),
    embers: def('energy', '熔火余烬', 'Embers', '#ff9947', '#ffe0a3', 'embers', 56, 1.95, 30, 'out', { fps: 36 }),
    aurora: def('energy', '极光光幕', 'Aurora Veil', '#56efcf', '#8a83ff', 'aurora', 0, 1, 13, 'field', { fps: 34, field: true }),
    plasma: def('energy', '等离子电弧', 'Plasma Arc', '#9fc1ff', '#eef6ff', 'plasma', 0, 1, 25, 'field', { fps: 32, field: true }),
    meteor: def('energy', '流星穿梭', 'Meteors', '#c9dcff', '#ffffff', 'meteor', 10, 1.6, 220, 'in', { fps: 40 }),
    pixel: def('tech', '像素消散', 'Pixel Dissolve', '#a685ff', '#dfd4ff', 'pixel', 72, 2.8, 32, 'out', { fps: 32 }),
    digital: def('tech', '数字雨', 'Digital Rain', '#62dcae', '#d8fff0', 'digital', 26, 1.8, 52, 'in', { fps: 30 }),
    magnetic: def('tech', '磁场引力', 'Magnetic Field', '#91acff', '#dbe4ff', 'magnetic', 64, 1.55, 20, 'free', { fps: 34, free: true, field: true }),
    shards: def('tech', '全息碎片', 'Holographic Shards', '#a3dcff', '#f4fbff', 'shards', 24, 4.8, 22, 'out', { fps: 30 }),
    mist: def('fluid', '云雾升腾', 'Rising Mist', '#a4bad8', '#e7f0ff', 'mist', 30, 20, 13, 'out', { fps: 26 }),
    bubbles: def('fluid', '幻彩气泡', 'Iridescent Bubbles', '#a3e5ef', '#f4a4d9', 'bubbles', 22, 6.2, 17, 'in', { fps: 30 }),
    mercury: def('fluid', '液态金属微滴', 'Liquid Mercury', '#c8cddd', '#ffffff', 'mercury', 20, 4.3, 10, 'out', { fps: 32 })
  }

  var EFFECTS = Object.keys(PRESETS)

  /**
   * Special parameters shown only for the selected effect. Values are 0–100 in
   * the UI; the engine converts them per model. `key` is shared by the config
   * profile, the preview and the injector.
   */
  var PARAM_DEFS = {
    snow: [
      { key: 'thickness', zh: '霜层厚度', en: 'Frost depth', def: 55 },
      { key: 'deposit', zh: '沉积速度', en: 'Deposit rate', def: 48 }
    ],
    sakura: [
      { key: 'rest', zh: '停留比例', en: 'Resting petals', def: 42 },
      { key: 'flip', zh: '翻转幅度', en: 'Flip amount', def: 70 }
    ],
    fireflies: [
      { key: 'breath', zh: '呼吸频率', en: 'Breathing rate', def: 55 },
      { key: 'scatter', zh: '受惊散开', en: 'Startle spread', def: 60 }
    ],
    rain: [
      { key: 'splash', zh: '飞溅强度', en: 'Splash strength', def: 58 },
      { key: 'slide', zh: '水珠滑落', en: 'Droplet slide', def: 45 }
    ],
    autumn: [
      { key: 'tumble', zh: '翻转幅度', en: 'Tumble amount', def: 72 },
      { key: 'rest', zh: '落叶沉积', en: 'Leaf deposit', def: 38 }
    ],
    butterfly: [
      { key: 'flap', zh: '振翅频率', en: 'Flap rate', def: 62 },
      { key: 'iridescence', zh: '光谱反射', en: 'Iridescence', def: 58 }
    ],
    stardust: [
      { key: 'sparkle', zh: '星芒密度', en: 'Sparkle density', def: 36 },
      { key: 'drift', zh: '上浮速度', en: 'Rise speed', def: 50 }
    ],
    embers: [
      { key: 'cooling', zh: '冷却速度', en: 'Cooling', def: 55 },
      { key: 'trail', zh: '拖尾长度', en: 'Trail length', def: 60 }
    ],
    aurora: [
      { key: 'bands', zh: '光带数量', en: 'Band count', def: 48 },
      { key: 'wave', zh: '波动幅度', en: 'Wave amplitude', def: 55 },
      { key: 'spread', zh: '扩散范围', en: 'Spread', def: 50 }
    ],
    plasma: [
      { key: 'branch', zh: '分叉密度', en: 'Branching', def: 52 },
      { key: 'rate', zh: '放电间隔', en: 'Strike rate', def: 50 }
    ],
    meteor: [
      { key: 'trail', zh: '拖尾长度', en: 'Trail length', def: 76 },
      { key: 'angle', zh: '倾斜角度', en: 'Angle', def: 48 }
    ],
    pixel: [
      { key: 'gap', zh: '离散间隙', en: 'Discrete gap', def: 55 },
      { key: 'spread', zh: '扩散速度', en: 'Spread speed', def: 52 }
    ],
    digital: [
      { key: 'chain', zh: '字符链长度', en: 'Chain length', def: 62 },
      { key: 'flicker', zh: '字符闪变', en: 'Glyph flicker', def: 45 }
    ],
    magnetic: [
      { key: 'gravity', zh: '引力强度', en: 'Gravity', def: 58 },
      { key: 'curves', zh: '力场曲线', en: 'Field curves', def: 55 }
    ],
    shards: [
      { key: 'facets', zh: '切面光影', en: 'Facet light', def: 62 },
      { key: 'dispersion', zh: '细微色散', en: 'Dispersion', def: 45 }
    ],
    mist: [
      { key: 'curl', zh: '卷曲程度', en: 'Curl', def: 55 },
      { key: 'spread', zh: '扩散范围', en: 'Spread', def: 62 }
    ],
    bubbles: [
      { key: 'burst', zh: '破裂概率', en: 'Burst chance', def: 55 },
      { key: 'iridescence', zh: '虹彩反射', en: 'Iridescence', def: 62 }
    ],
    mercury: [
      { key: 'tension', zh: '表面张力', en: 'Surface tension', def: 60 },
      { key: 'merge', zh: '融合概率', en: 'Merge chance', def: 50 }
    ]
  }

  var TRIGGERS = ['content', 'focus', 'always', 'working']
  var POSITIONS = ['top', 'bottom', 'left', 'right', 'around']

  var DEFAULTS = {
    enabled: true,
    active: true,
    effect: 'snow',
    position: 'top',
    density: 1,
    size: 1,
    speed: 1,
    opacity: 0.85,
    glow: 0.45,
    wind: 0,
    accumulation: 0.6,
    extent: 108,
    interaction: true,
    caretGravity: true,
    animated: true,
    color: null,
    trigger: 'always',
    fps: 45,
    params: {}
  }

  /* -- utility ------------------------------------------------------------- */

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value))
  }

  function clamp01(value) {
    return clamp(value, 0, 1)
  }

  function number(value, fallback) {
    var parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : fallback
  }

  function rnd(a, b) {
    return a + Math.random() * (b - a)
  }

  function pick(list) {
    return list[Math.floor(Math.random() * list.length)]
  }

  function oneOf(value, allowed, fallback) {
    return typeof value === 'string' && allowed.indexOf(value) >= 0 ? value : fallback
  }

  function normalizeHex(value) {
    var text = typeof value === 'string' ? value.trim().toLowerCase() : ''
    if (/^#[0-9a-f]{3}$/.test(text)) {
      return '#' + text[1] + text[1] + text[2] + text[2] + text[3] + text[3]
    }
    return /^#[0-9a-f]{6}$/.test(text) ? text : null
  }

  function hexToRgb(hex) {
    var text = normalizeHex(hex) || '#c8d8ff'
    return [
      parseInt(text.slice(1, 3), 16),
      parseInt(text.slice(3, 5), 16),
      parseInt(text.slice(5, 7), 16)
    ]
  }

  function rgba(hex, alpha) {
    var c = hexToRgb(hex)
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + clamp01(alpha) + ')'
  }

  function mixHex(left, right, amount) {
    var a = hexToRgb(left)
    var b = hexToRgb(right)
    var t = clamp01(amount)
    function channel(i) {
      var value = Math.round(a[i] + (b[i] - a[i]) * t)
      return (value < 16 ? '0' : '') + value.toString(16)
    }
    return '#' + channel(0) + channel(1) + channel(2)
  }

  function lighten(hex, amount) {
    return mixHex(hex, '#ffffff', amount)
  }

  function darken(hex, amount) {
    return mixHex(hex, '#000000', amount)
  }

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

  function pointInRect(x, y, rect, pad) {
    var p = pad || 0
    return x > rect.x - p && x < rect.x + rect.w + p && y > rect.y - p && y < rect.y + rect.h + p
  }

  /* -- options ------------------------------------------------------------- */

  function paramDefaults(effect) {
    var defs = PARAM_DEFS[effect] || []
    var out = {}
    for (var index = 0; index < defs.length; index += 1) out[defs[index].key] = defs[index].def
    return out
  }

  function paramsFor(effect) {
    return (PARAM_DEFS[effect] || []).slice()
  }

  function normalizeOptions(input) {
    var raw = input && typeof input === 'object' ? input : {}
    var effect = PRESETS[raw.effect] ? raw.effect : DEFAULTS.effect
    var params = paramDefaults(effect)
    if (raw.params && typeof raw.params === 'object') {
      for (var key in params) {
        if (Object.prototype.hasOwnProperty.call(params, key) && raw.params[key] !== undefined) {
          params[key] = clamp(number(raw.params[key], params[key]), 0, 100)
        }
      }
    }
    return {
      enabled: raw.enabled !== false,
      active: raw.active !== false,
      effect: effect,
      position: oneOf(raw.position, POSITIONS, DEFAULTS.position),
      density: clamp(number(raw.density, DEFAULTS.density), 0, 2.5),
      size: clamp(number(raw.size, DEFAULTS.size), 0.2, 3),
      speed: clamp(number(raw.speed, DEFAULTS.speed), 0.05, 3),
      opacity: clamp(number(raw.opacity, DEFAULTS.opacity), 0, 1),
      glow: clamp(number(raw.glow, DEFAULTS.glow), 0, 1),
      wind: clamp(number(raw.wind, DEFAULTS.wind), -2.5, 2.5),
      accumulation: clamp(number(raw.accumulation, DEFAULTS.accumulation), 0, 1),
      extent: clamp(number(raw.extent, DEFAULTS.extent), 24, 240),
      interaction: raw.interaction !== false,
      caretGravity: raw.caretGravity !== false,
      animated: raw.animated !== false,
      color: normalizeHex(raw.color),
      trigger: oneOf(raw.trigger, TRIGGERS, DEFAULTS.trigger),
      fps: Math.round(clamp(number(raw.fps, DEFAULTS.fps), 10, 60)),
      params: params
    }
  }

  /**
   * Translate the flat persisted UI config into engine options. The worker
   * stores 0–100 control values; the preview and the injector both call this so
   * a slider change can never be interpreted differently in the two places.
   * Old `frostSnow*` keys are a fallback for configs written before the
   * migration ran in the worker.
   */
  function optionsFromUi(ui) {
    var raw = ui && typeof ui === 'object' ? ui : {}
    var effect = PRESETS[raw.ambientEffect] ? raw.ambientEffect : DEFAULTS.effect
    var profile = raw.ambientProfiles && raw.ambientProfiles[effect]
    var profileValues = profile && typeof profile === 'object' ? profile : {}
    var legacy = raw.ambientFx === undefined && raw.frostSnow === true
    if (legacy) {
      effect = 'snow'
      profileValues = {
        density: clamp((number(raw.frostSnowCount, 24) / 60) * 100, 0, 100),
        size: raw.frostSnowSize,
        speed: raw.frostSnowSpeed,
        opacity: raw.frostSnowParticleOpacity,
        extent: 60 + number(raw.frostSnowThickness, 40),
        params: {
          thickness: raw.frostSnowThickness,
          deposit: raw.frostSnowDepositSpeed
        }
      }
      raw = Object.assign({}, raw, {
        ambientEffect: 'snow',
        ambientPlacement: raw.frostSnowPlacement === 'bottom' ? 'bottom' : raw.frostSnowPlacement === 'all' || raw.frostSnowPlacement === 'corners' ? 'around' : 'top',
        ambientDensity: clamp((number(raw.frostSnowCount, 24) / 60) * 100, 0, 100),
        ambientSize: raw.frostSnowSize,
        ambientSpeed: raw.frostSnowSpeed,
        ambientOpacity: raw.frostSnowParticleOpacity,
        ambientExtent: 60 + number(raw.frostSnowThickness, 40),
        ambientTrigger: raw.frostSnowTrigger,
        ambientColorMode: raw.frostSnowTheme === 'custom' ? 'custom' : 'preset',
        ambientColor: /^#[0-9a-f]{6}$/i.test(String(raw.frostSnowColor || '')) ? raw.frostSnowColor : '#c8e7ff'
      })
    }
    var params = {}
    if (profileValues.params && typeof profileValues.params === 'object') {
      params = Object.assign({}, profileValues.params)
    }
    return normalizeOptions({
      enabled: raw.ambientFx === undefined ? raw.frostSnow === true : raw.ambientFx === true,
      active: raw.ambientFx === undefined ? raw.frostSnow === true : raw.ambientFx === true,
      effect: effect,
      position: raw.ambientPlacement,
      // The panel shows and edits the flat shared controls; they are the
      // authoritative current values. The per-effect profile is kept for
      // params and as a fallback (and for switching effects), so a stale
      // profile can never pull a shared slider back to an older value.
      density: number(raw.ambientDensity, number(profileValues.density, 50)) / 50,
      size: number(raw.ambientSize, number(profileValues.size, 50)) / 50,
      speed: number(raw.ambientSpeed, number(profileValues.speed, 50)) / 50,
      opacity: number(raw.ambientOpacity, number(profileValues.opacity, 85)) / 100,
      glow: number(raw.ambientGlow, number(profileValues.glow, 45)) / 100,
      wind: number(raw.ambientWind, number(profileValues.wind, 0)) / 50,
      accumulation: number(raw.ambientAccumulation, 60) / 100,
      extent: number(raw.ambientExtent, number(profileValues.extent, 108)),
      interaction: raw.ambientInteraction !== false,
      caretGravity: raw.ambientCaretGravity !== false,
      animated: raw.ambientAnimated !== false,
      color: raw.ambientColorMode === 'custom' ? raw.ambientColor : null,
      trigger: raw.ambientTrigger,
      fps: raw.ambientFps,
      params: params
    })
  }

  function paletteFor(options, scheme) {
    var preset = PRESETS[options.effect] || PRESETS.snow
    var base = options.color || preset.color
    var accent = options.color ? lighten(options.color, 0.45) : preset.accent
    var dark = scheme === 'dark'
    return {
      base: base,
      accent: accent,
      glow: lighten(base, dark ? 0.55 : 0.4),
      deep: darken(base, dark ? 0.42 : 0.26),
      pale: lighten(base, dark ? 0.78 : 0.68),
      white: '#ffffff',
      dark: dark,
      surface: dark ? '#0c1219' : '#f7fbfe'
    }
  }

  /* -- world model --------------------------------------------------------- */

  function geometryFrom(width, height, card, radius) {
    var c = card || { x: 0, y: 0, w: width, h: height }
    return {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
      card: {
        x: Math.max(0, Math.round(c.x)),
        y: Math.max(0, Math.round(c.y)),
        w: Math.max(1, Math.round(c.w)),
        h: Math.max(1, Math.round(c.h))
      },
      radius: clamp(number(radius, 12), 0, 80)
    }
  }

  function activeSides(position) {
    return position === 'around' ? ['top', 'bottom', 'left', 'right'] : [position]
  }

  function sideFor(position) {
    return position === 'around' ? pick(['top', 'bottom', 'left', 'right']) : position
  }

  function edgePoint(world, side, u, z) {
    var card = world.card
    if (side === 'bottom') return [card.x + u * card.w, card.y + card.h + z]
    if (side === 'left') return [card.x - z, card.y + u * card.h]
    if (side === 'right') return [card.x + card.w + z, card.y + u * card.h]
    return [card.x + u * card.w, card.y - z]
  }

  function inwardNormal(side) {
    if (side === 'bottom') return [0, 1]
    if (side === 'left') return [-1, 0]
    if (side === 'right') return [1, 0]
    return [0, -1]
  }

  function outsidePoint(world, options) {
    var side = sideFor(options.position)
    if (side === 'top') return { side: side, x: rnd(0, world.width), y: rnd(2, Math.max(4, world.card.y - 2)) }
    if (side === 'bottom') return { side: side, x: rnd(0, world.width), y: rnd(world.card.y + world.card.h + 2, world.height) }
    if (side === 'left') return { side: side, x: rnd(2, Math.max(4, world.card.x - 2)), y: rnd(0, world.height) }
    return { side: side, x: rnd(world.card.x + world.card.w + 2, world.width), y: rnd(0, world.height) }
  }

  function countFor(effect, options) {
    var preset = PRESETS[effect]
    if (!preset) return 0
    return Math.min(MAX_PARTICLES, Math.round(preset.n * options.density))
  }

  function baseRadius(preset, options, factor) {
    return Math.max(0.35, preset.size * options.size * rnd(0.62, 1.3) * (factor || 1))
  }

  function makeParticle(effect, options, world, initial) {
    var preset = PRESETS[effect]
    var particle = {
      model: preset.model,
      age: initial ? rnd(0, 2) : 0,
      life: rnd(5, 11),
      phase: rnd(0, TAU),
      spin: rnd(-1.5, 1.5),
      v: rnd(0.7, 1.3),
      tint: Math.random() < 0.5 ? 0 : 1,
      alpha: rnd(0.5, 1),
      r: baseRadius(preset, options),
      flip: rnd(0, TAU),
      seed: Math.random(),
      squash: 0,
      popped: false,
      char: pick(['0', '1', '7', 'R', '/', '+', ':', 'x', '·'])
    }
    if (preset.free) {
      var spot = outsidePoint(world, options)
      particle.free = true
      particle.side = spot.side
      particle.x = initial ? rnd(2, world.width - 2) : spot.x
      particle.y = initial ? rnd(2, world.height - 2) : spot.y
      if (pointInRect(particle.x, particle.y, world.card, 10)) {
        particle.x = spot.x
        particle.y = spot.y
      }
      particle.vx = rnd(-9, 9) * options.speed
      particle.vy = rnd(-6, 6) * options.speed
      particle.homeX = particle.x
      particle.homeY = particle.y
      particle.baseZ = 0
      particle.u = rnd(0.08, 0.92)
      particle.z = 0
      return particle
    }
    particle.side = sideFor(options.position)
    particle.u = rnd(0.03, 0.97)
    particle.baseZ = rnd(0.45, 0.96) * options.extent
    particle.z = initial ? rnd(2, options.extent) : particle.baseZ
    if (preset.dir === 'in') particle.z = initial ? rnd(4, options.extent) : options.extent * rnd(0.8, 1)
    if (preset.dir === 'out') particle.z = initial ? rnd(2, options.extent * 0.7) : rnd(2, 10)
    particle.drift = rnd(-1, 1) * (6 + options.wind * 18 + options.speed * 20)
    particle.wobble = rnd(0.4, 1.4)
    particle.trail = rnd(0.5, 1)
    return particle
  }

  function buildWorld(options, geometry) {
    var opts = normalizeOptions(options)
    var geo = geometry && geometry.width ? geometry : geometryFrom(1024, 480)
    var world = {
      width: geo.width,
      height: geo.height,
      card: { x: geo.card.x, y: geo.card.y, w: geo.card.w, h: geo.card.h },
      radius: geo.radius,
      t: 0,
      fade: 1,
      particles: [],
      deposits: [],
      ripples: [],
      bursts: [],
      arcs: [],
      droplets: [],
      pulses: [],
      nextArc: rnd(0.3, 1.2),
      stats: { drawn: 0, spawned: 0 }
    }
    var count = countFor(opts.effect, opts)
    for (var index = 0; index < count; index += 1) {
      world.particles.push(makeParticle(opts.effect, opts, world, true))
    }
    return world
  }

  function respawn(world, particle, options) {
    var fresh = makeParticle(options.effect, options, world, false)
    for (var key in fresh) {
      if (Object.prototype.hasOwnProperty.call(fresh, key)) particle[key] = fresh[key]
    }
    world.stats.spawned += 1
  }

  function pointOf(world, particle) {
    if (particle.free) return [particle.x, particle.y]
    return edgePoint(world, particle.side, particle.u, particle.z)
  }

  function addDeposit(world, particle, options, kind) {
    if (!('param' in particle)) particle.param = 0
    var amount = options.accumulation
    if (options.effect === 'rain') amount = clamp01(number(options.params.splash, 55) / 100)
    if (options.effect === 'sakura') amount *= clamp01(number(options.params.rest, 42) / 100)
    if (options.effect === 'autumn') amount *= clamp01(number(options.params.rest, 38) / 100)
    if (Math.random() > amount) return
    world.deposits.push({
      side: particle.side,
      u: particle.u,
      r: particle.r * rnd(0.45, 0.9),
      kind: kind || options.effect,
      phase: rnd(0, TAU),
      age: 0,
      life: rnd(3.5, 9),
      slide: options.effect === 'rain' ? rnd(0.003, 0.02) * number(options.params.slide, 45) / 50 : 0
    })
    if (world.deposits.length > MAX_DEPOSITS) world.deposits.shift()
  }

  function addSplash(world, particle, options) {
    var strength = clamp01(number(options.params.splash, 58) / 100)
    if (options.effect === 'rain') {
      world.ripples.push({ side: particle.side, u: particle.u, age: 0, life: 0.7, r: particle.r })
      if (world.ripples.length > MAX_RIPPLE) world.ripples.shift()
    }
    var count = options.effect === 'rain' ? Math.round(2 + strength * 5) : 3
    for (var index = 0; index < count; index += 1) {
      var normal = inwardNormal(particle.side)
      world.bursts.push({
        side: particle.side,
        u: particle.u + rnd(-0.01, 0.01),
        z: 1,
        vx: rnd(-1, 1) * (10 + strength * 40),
        vz: rnd(1, 14 + strength * 34),
        nx: normal[0],
        ny: normal[1],
        age: 0,
        life: rnd(0.25, 0.7),
        r: rnd(0.5, 1.4) * options.size
      })
    }
    if (world.bursts.length > MAX_BURST) world.bursts.splice(0, world.bursts.length - MAX_BURST)
  }

  /**
   * Free particles need a "keep it outside the composer" rule rather than a
   * hard bounce off the card, so they wander in the visible margin and respawn
   * when they drift behind a card corner.
   */
  function keepFree(world, p, options, dt) {
    p.x += p.vx * dt
    p.y += p.vy * dt
    var margin = 2
    if (p.x < margin || p.x > world.width - margin) {
      p.x = clamp(p.x, margin, world.width - margin)
      p.vx *= -0.7
    }
    if (p.y < margin || p.y > world.height - margin) {
      p.y = clamp(p.y, margin, world.height - margin)
      p.vy *= -0.7
    }
    if (pointInRect(p.x, p.y, world.card, 6)) {
      var dx = p.x - (world.card.x + world.card.w / 2)
      var dy = p.y - (world.card.y + world.card.h / 2)
      var len = Math.hypot(dx, dy) || 1
      p.x += (dx / len) * 26 * dt
      p.y += (dy / len) * 26 * dt
      p.vx = (dx / len) * 8
      p.vy = (dy / len) * 8
    }
  }

  function repelFromPointer(world, p, options, dt, x, y) {
    if (!options.interaction || !world.pointer) return
    var px = world.pointer.x
    var py = world.pointer.y
    var dx = x - px
    var dy = y - py
    var distance = Math.hypot(dx, dy)
    if (distance > 92 || distance < 0.5) return
    var force = (1 - distance / 92) * 120
    if (p.free) {
      p.vx += (dx / distance) * force * dt
      p.vy += (dy / distance) * force * dt
      return
    }
    var normal = inwardNormal(p.side)
    var du = p.side === 'top' || p.side === 'bottom' ? (dx / Math.max(1, world.card.w)) : (dy / Math.max(1, world.card.h))
    var dz = dx * normal[0] + dy * normal[1]
    p.u = clamp(p.u + du * force * dt * 0.06, 0.01, 0.99)
    p.z = clamp(p.z - dz * force * dt * 0.08, 0.5, options.extent)
  }

  /* -- motion models ------------------------------------------------------- */

  function stepSnow(world, p, dt, options) {
    var v = PRESETS.snow.speed * options.speed * p.v
    p.z -= v * dt
    p.u += (Math.sin(world.t * 0.8 + p.phase) * 0.012 + options.wind * 0.02) * dt
    if (p.u < 0.01 || p.u > 0.99) p.u = clamp(p.u, 0.01, 0.99)
    var point = edgePoint(world, p.side, p.u, p.z)
    repelFromPointer(world, p, options, dt, point[0], point[1])
    if (p.z <= 1.5) {
      addDeposit(world, p, options, 'snow')
      respawn(world, p, options)
    }
  }

  function stepSakura(world, p, dt, options) {
    var preset = PRESETS.sakura
    p.z -= preset.speed * options.speed * p.v * dt
    p.u += (Math.sin(world.t * 0.55 + p.phase) * 0.016 + options.wind * 0.03) * dt
    p.flip += dt * (1.4 + number(options.params.flip, 70) / 70)
    if (p.u < 0.01 || p.u > 0.99) p.u = clamp(p.u, 0.01, 0.99)
    var point = edgePoint(world, p.side, p.u, p.z)
    repelFromPointer(world, p, options, dt, point[0], point[1])
    if (p.z <= 2) {
      addDeposit(world, p, options, 'sakura')
      respawn(world, p, options)
    }
  }

  function stepFireflies(world, p, dt, options) {
    var t = world.t
    var breath = number(options.params.breath, 55) / 55
    p.vx += Math.sin(t * 0.4 * breath + p.phase) * 5 * dt
    p.vy += Math.cos(t * 0.33 * breath + p.phase * 1.3) * 4 * dt
    p.vx *= Math.exp(-dt * 0.7)
    p.vy *= Math.exp(-dt * 0.7)
    keepFree(world, p, options, dt)
    var point = [p.x, p.y]
    repelFromPointer(world, p, options, dt, point[0], point[1])
  }

  function stepRain(world, p, dt, options) {
    var preset = PRESETS.rain
    p.z -= preset.speed * options.speed * p.v * dt
    p.u += options.wind * 0.03 * dt
    p.u = clamp(p.u, 0.01, 0.99)
    var point = edgePoint(world, p.side, p.u, p.z)
    repelFromPointer(world, p, options, dt, point[0], point[1])
    if (p.z <= 1) {
      addSplash(world, p, options)
      addDeposit(world, p, options, 'rain')
      respawn(world, p, options)
    }
  }

  function stepAutumn(world, p, dt, options) {
    var preset = PRESETS.autumn
    p.z -= preset.speed * options.speed * p.v * dt
    p.u += (Math.sin(world.t * 0.45 + p.phase) * 0.012 + options.wind * 0.025) * dt
    p.flip += dt * (1.2 + number(options.params.tumble, 72) / 60)
    if (p.u < 0.01 || p.u > 0.99) p.u = clamp(p.u, 0.01, 0.99)
    var point = edgePoint(world, p.side, p.u, p.z)
    repelFromPointer(world, p, options, dt, point[0], point[1])
    if (p.z <= 2) {
      addDeposit(world, p, options, 'autumn')
      respawn(world, p, options)
    }
  }

  function stepButterfly(world, p, dt, options) {
    var t = world.t
    var flap = number(options.params.flap, 62) / 62
    p.vx += Math.sin(t * (0.55 + flap * 0.35) + p.phase) * 7 * dt
    p.vy += Math.cos(t * 0.42 + p.phase * 1.7) * 5 * dt
    p.vx *= Math.exp(-dt * 0.45)
    p.vy *= Math.exp(-dt * 0.45)
    keepFree(world, p, options, dt)
    repelFromPointer(world, p, options, dt, p.x, p.y)
  }

  function stepStardust(world, p, dt, options) {
    var rise = number(options.params.drift, 50) / 50
    p.z += PRESETS.stardust.speed * options.speed * p.v * rise * dt
    p.u += Math.sin(world.t * 0.35 + p.phase) * 0.01 * dt
    var point = edgePoint(world, p.side, p.u, p.z)
    repelFromPointer(world, p, options, dt, point[0], point[1])
    if (p.z > options.extent * 0.98) respawn(world, p, options)
  }

  function stepEmbers(world, p, dt, options) {
    var preset = PRESETS.embers
    var cooling = number(options.params.cooling, 55) / 55
    p.z += preset.speed * options.speed * p.v * (1 - p.age / p.life * 0.5) * dt
    p.u += (Math.sin(world.t * 0.7 + p.phase) * 0.015 + options.wind * 0.03) * dt
    p.age += dt * cooling * 0.55
    var point = edgePoint(world, p.side, p.u, p.z)
    repelFromPointer(world, p, options, dt, point[0], point[1])
    if (p.z > options.extent * 0.98 || p.age > p.life) respawn(world, p, options)
  }

  function stepMeteor(world, p, dt, options) {
    var preset = PRESETS.meteor
    p.z -= preset.speed * options.speed * p.v * dt
    p.u += (0.35 + options.wind * 0.25) * dt
    var point = edgePoint(world, p.side, p.u, p.z)
    repelFromPointer(world, p, options, dt, point[0], point[1])
    if (p.z <= 1 || p.u > 0.99) respawn(world, p, options)
  }

  function stepPixel(world, p, dt, options) {
    var spread = number(options.params.spread, 52) / 52
    p.z += PRESETS.pixel.speed * options.speed * p.v * spread * dt
    p.u += (Math.sin(world.t * 0.6 + p.phase) * 0.008 + options.wind * 0.02) * dt
    var point = edgePoint(world, p.side, p.u, p.z)
    repelFromPointer(world, p, options, dt, point[0], point[1])
    if (p.z > options.extent * 0.92 || p.u < 0.01 || p.u > 0.99) respawn(world, p, options)
  }

  function stepDigital(world, p, dt, options) {
    p.z -= PRESETS.digital.speed * options.speed * p.v * dt
    p.u += options.wind * 0.035 * dt
    var point = edgePoint(world, p.side, p.u, p.z)
    repelFromPointer(world, p, options, dt, point[0], point[1])
    if (Math.random() < dt * (number(options.params.flicker, 45) / 100)) {
      p.char = pick(['0', '1', '7', 'R', '/', '+', ':', 'x', '·'])
    }
    if (p.z <= 1) respawn(world, p, options)
  }

  function stepMagnetic(world, p, dt, options) {
    var t = world.t
    if (options.caretGravity && world.caret) {
      var dx = world.caret.x - p.x
      var dy = world.caret.y - p.y
      var distance = Math.max(14, Math.hypot(dx, dy))
      var gravity = number(options.params.gravity, 58) / 58
      p.vx += (dx / distance) * gravity * 22 * dt
      p.vy += (dy / distance) * gravity * 22 * dt
      p.vx += (-dy / distance) * gravity * 9 * dt
      p.vy += (dx / distance) * gravity * 9 * dt
    } else {
      var cx = world.card.x + world.card.w / 2
      var cy = world.card.y + world.card.h / 2
      var ax = p.x - cx
      var ay = p.y - cy
      var length = Math.max(1, Math.hypot(ax, ay))
      p.vx += (-ay / length) * 8 * dt
      p.vy += (ax / length) * 8 * dt
    }
    p.vx *= Math.exp(-dt * 0.9)
    p.vy *= Math.exp(-dt * 0.9)
    keepFree(world, p, options, dt)
    repelFromPointer(world, p, options, dt, p.x, p.y)
  }

  function stepShards(world, p, dt, options) {
    p.z += PRESETS.shards.speed * options.speed * p.v * dt
    p.u += (Math.sin(world.t * 0.4 + p.phase) * 0.006 + options.wind * 0.015) * dt
    var point = edgePoint(world, p.side, p.u, p.z)
    repelFromPointer(world, p, options, dt, point[0], point[1])
    if (p.z > options.extent * 0.95) respawn(world, p, options)
  }

  function stepMist(world, p, dt, options) {
    var spread = number(options.params.spread, 62) / 62
    p.z += PRESETS.mist.speed * options.speed * p.v * spread * dt
    p.u += (Math.sin(world.t * 0.25 + p.phase) * 0.008 + options.wind * 0.04) * dt
    var point = edgePoint(world, p.side, p.u, p.z)
    repelFromPointer(world, p, options, dt, point[0], point[1])
    if (p.z > options.extent) respawn(world, p, options)
  }

  function stepBubbles(world, p, dt, options) {
    var preset = PRESETS.bubbles
    if (p.popped) {
      p.squash += dt
      if (p.squash > 0.32) respawn(world, p, options)
      return
    }
    p.z -= preset.speed * options.speed * p.v * dt
    p.u = clamp(p.u + (Math.sin(world.t * 0.9 + p.phase) * 0.018 + options.wind * 0.02) * dt, 0.01, 0.99)
    var point = edgePoint(world, p.side, p.u, p.z)
    repelFromPointer(world, p, options, dt, point[0], point[1])
    if (p.z <= p.r * 0.38) {
      p.popped = true
      p.squash = 0
      var chance = clamp01(number(options.params.burst, 55) / 100)
      if (Math.random() < chance) {
        var count = Math.round(2 + chance * 5)
        for (var index = 0; index < count; index += 1) {
          world.droplets.push({
            side: p.side,
            u: p.u + rnd(-0.01, 0.01),
            z: rnd(1, 4),
            vx: rnd(-1, 1) * 28,
            vz: rnd(4, 26),
            age: 0,
            life: rnd(0.3, 0.8),
            r: rnd(0.3, 1.1) * options.size
          })
        }
        if (world.droplets.length > MAX_BURST) world.droplets.splice(0, world.droplets.length - MAX_BURST)
      }
    }
  }

  function stepMercury(world, p, dt, options) {
    var tension = number(options.params.tension, 60) / 60
    p.z += Math.sin(world.t * 0.7 + p.phase) * 3 * dt + 1.6 * options.speed * dt
    p.u += (Math.sin(world.t * 0.35 + p.phase * 1.7) * 0.007 + options.wind * 0.012) * dt
    p.r += Math.sin(world.t * 2 + p.phase) * 0.05 * tension * dt
    p.r = clamp(p.r, 1.2, 7.5)
    var point = edgePoint(world, p.side, p.u, p.z)
    repelFromPointer(world, p, options, dt, point[0], point[1])
    if (p.z > options.extent * 0.95 || p.u < 0.01 || p.u > 0.99) respawn(world, p, options)
  }

  function mergeMercury(world, options) {
    var chance = number(options.params.merge, 50) / 100
    if (Math.random() > chance) return
    for (var i = 0; i < world.particles.length; i += 1) {
      var a = world.particles[i]
      if (a.model !== 'mercury' || a.popped) continue
      for (var j = i + 1; j < world.particles.length; j += 1) {
        var b = world.particles[j]
        if (b.model !== 'mercury' || b.popped) continue
        if (a.side !== b.side) continue
        if (Math.abs(a.u - b.u) > 0.035 || Math.abs(a.z - b.z) > 5) continue
        var area = a.r * a.r + b.r * b.r
        a.r = clamp(Math.sqrt(area), 1.4, 8)
        a.u = (a.u + b.u) / 2
        a.z = (a.z + b.z) / 2
        b.dead = true
        return
      }
    }
  }

  function stepField(world, dt, options) {
    if (options.effect === 'plasma') {
      var rate = number(options.params.rate, 50) / 50
      world.nextArc -= dt
      if (world.nextArc <= 0) {
        world.nextArc = rnd(0.2, 0.72) / Math.max(0.3, rate)
        var side = sideFor(options.position)
        var branch = number(options.params.branch, 52) / 100
        var points = [{ u: rnd(0.12, 0.88), z: 0 }]
        var segments = 4 + Math.round(branch * 5)
        for (var index = 0; index < segments; index += 1) {
          points.push({
            u: clamp(points[index].u + rnd(-0.02, 0.02), 0.05, 0.95),
            z: (index + 1) * rnd(3.2, 6.6)
          })
        }
        var copies = branch > 0.4 ? 3 : 1
        for (var copy = 0; copy < copies; copy += 1) {
          world.arcs.push({
            side: copy ? sideFor(options.position) : side,
            points: points.map(function (point) {
              return { u: clamp(point.u + (copy ? rnd(-0.05, 0.05) : 0), 0.05, 0.95), z: point.z * (copy ? rnd(0.8, 1.2) : 1) }
            }),
            age: 0,
            life: rnd(0.2, 0.52),
            branches: branch > 0.4 ? Math.round(1 + branch * 3) : 0,
            seed: Math.random() * 1000
          })
        }
        if (world.arcs.length > MAX_ARC) world.arcs.splice(0, world.arcs.length - MAX_ARC)
      }
    }
  }

  function stepWorld(world, dt, options) {
    var opts = normalizeOptions(options)
    if (!(dt > 0)) return world
    world.t += dt
    var preset = PRESETS[opts.effect] || PRESETS.snow
    var target = countFor(opts.effect, opts)
    while (world.particles.length < target) world.particles.push(makeParticle(opts.effect, opts, world, false))
    if (world.particles.length > target) world.particles.length = target

    for (var index = 0; index < world.particles.length; index += 1) {
      var p = world.particles[index]
      if (p.side !== 'top' && p.side !== 'bottom' && p.side !== 'left' && p.side !== 'right') p.side = 'top'
      // Re-dispatch after a respawn replaced the object? Objects are mutated,
      // so the dispatch is stable; each model is independent.
      switch (preset.model) {
        case 'snow': stepSnow(world, p, dt, opts); break
        case 'sakura': stepSakura(world, p, dt, opts); break
        case 'fireflies': stepFireflies(world, p, dt, opts); break
        case 'rain': stepRain(world, p, dt, opts); break
        case 'autumn': stepAutumn(world, p, dt, opts); break
        case 'butterfly': stepButterfly(world, p, dt, opts); break
        case 'stardust': stepStardust(world, p, dt, opts); break
        case 'embers': stepEmbers(world, p, dt, opts); break
        case 'meteor': stepMeteor(world, p, dt, opts); break
        case 'pixel': stepPixel(world, p, dt, opts); break
        case 'digital': stepDigital(world, p, dt, opts); break
        case 'magnetic': stepMagnetic(world, p, dt, opts); break
        case 'shards': stepShards(world, p, dt, opts); break
        case 'mist': stepMist(world, p, dt, opts); break
        case 'bubbles': stepBubbles(world, p, dt, opts); break
        case 'mercury': stepMercury(world, p, dt, opts); break
        default: stepSnow(world, p, dt, opts)
      }
    }

    if (opts.effect === 'bubbles') {
      world.particles = world.particles.filter(function (particle) {
        return !(particle.popped && particle.squash > 0.32)
      })
      while (world.particles.length < target) world.particles.push(makeParticle(opts.effect, opts, world, false))
    }
    if (opts.effect === 'mercury') mergeMercury(world, opts)
    if (opts.effect === 'mercury') {
      world.particles = world.particles.filter(function (particle) {
        return !particle.dead
      })
    }

    stepField(world, dt, opts)

    for (index = world.deposits.length - 1; index >= 0; index -= 1) {
      var deposit = world.deposits[index]
      deposit.age += dt
      deposit.u = clamp(deposit.u + deposit.slide * dt, 0.01, 0.99)
      if (deposit.age >= deposit.life) world.deposits.splice(index, 1)
    }
    for (index = world.ripples.length - 1; index >= 0; index -= 1) {
      var ripple = world.ripples[index]
      ripple.age += dt
      if (ripple.age >= ripple.life) world.ripples.splice(index, 1)
    }
    for (index = world.bursts.length - 1; index >= 0; index -= 1) {
      var burst = world.bursts[index]
      burst.age += dt
      burst.u = clamp(burst.u + burst.vx * dt / Math.max(1, world.card.w), 0.01, 0.99)
      burst.z += burst.vz * dt
      burst.vz -= 38 * dt
      if (burst.age >= burst.life || burst.z < 0) world.bursts.splice(index, 1)
    }
    for (index = world.droplets.length - 1; index >= 0; index -= 1) {
      var drop = world.droplets[index]
      drop.age += dt
      drop.u = clamp(drop.u + drop.vx * dt / Math.max(1, world.card.w), 0.01, 0.99)
      drop.z += drop.vz * dt
      drop.vz -= 30 * dt
      if (drop.age >= drop.life || drop.z < 0) world.droplets.splice(index, 1)
    }
    for (index = world.arcs.length - 1; index >= 0; index -= 1) {
      var arc = world.arcs[index]
      arc.age += dt
      if (arc.age >= arc.life) world.arcs.splice(index, 1)
    }
    for (index = world.pulses.length - 1; index >= 0; index -= 1) {
      var pulse = world.pulses[index]
      pulse.age += dt
      if (pulse.age >= pulse.life) world.pulses.splice(index, 1)
    }
    return world
  }

  function pulseWorld(world, strength) {
    var power = number(strength, 1)
    world.pulses.push({ age: 0, life: 0.85, power: power })
    for (var index = 0; index < world.particles.length; index += 1) {
      var p = world.particles[index]
      if (p.free) {
        var cx = world.card.x + world.card.w / 2
        var cy = world.card.y + world.card.h / 2
        var dx = p.x - cx
        var dy = p.y - cy
        var length = Math.max(1, Math.hypot(dx, dy))
        p.vx += (dx / length) * 70 * power
        p.vy += (dy / length) * 70 * power
      } else {
        p.z = clamp(p.z + rnd(4, 22) * power, 0.5, 1000)
      }
    }
    return world
  }

  function worldStats(world) {
    var models = {}
    for (var index = 0; index < world.particles.length; index += 1) {
      models[world.particles[index].model] = (models[world.particles[index].model] || 0) + 1
    }
    return {
      particles: world.particles.length,
      deposits: world.deposits.length,
      ripples: world.ripples.length,
      bursts: world.bursts.length,
      droplets: world.droplets.length,
      arcs: world.arcs.length,
      pulses: world.pulses.length,
      models: models
    }
  }

  /* -- drawing primitives ------------------------------------------------- */

  function halo(ctx, x, y, radius, color, alpha, inner) {
    if (!(radius > 0) || !(alpha > 0)) return
    var start = clamp01(inner == null ? 0 : inner)
    var gradient = ctx.createRadialGradient(x, y, 0, x, y, radius)
    gradient.addColorStop(0, rgba(color, alpha))
    gradient.addColorStop(Math.min(0.96, start + (1 - start) * 0.45), rgba(color, alpha * 0.28))
    gradient.addColorStop(1, rgba(color, 0))
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, TAU)
    ctx.fill()
  }

  function dot(ctx, x, y, radius, color, alpha) {
    if (!(radius > 0) || !(alpha > 0)) return
    ctx.fillStyle = rgba(color, alpha)
    ctx.beginPath()
    ctx.arc(x, y, Math.max(0.18, radius), 0, TAU)
    ctx.fill()
  }

  function segment(ctx, x1, y1, x2, y2, color, alpha, width) {
    ctx.strokeStyle = rgba(color, alpha)
    ctx.lineWidth = Math.max(0.25, width || 1)
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
  }

  function outsideClip(ctx, world) {
    ctx.beginPath()
    ctx.rect(0, 0, world.width, world.height)
    var card = world.card
    if (typeof ctx.roundRect === 'function') ctx.roundRect(card.x, card.y, card.w, card.h, world.radius)
    else {
      var r = Math.min(world.radius, card.w / 2, card.h / 2)
      ctx.moveTo(card.x + r, card.y)
      ctx.lineTo(card.x + card.w - r, card.y)
      ctx.arcTo(card.x + card.w, card.y, card.x + card.w, card.y + r, r)
      ctx.lineTo(card.x + card.w, card.y + card.h - r)
      ctx.arcTo(card.x + card.w, card.y + card.h, card.x + card.w - r, card.y + card.h, r)
      ctx.lineTo(card.x + r, card.y + card.h)
      ctx.arcTo(card.x, card.y + card.h, card.x, card.y + card.h - r, r)
      ctx.lineTo(card.x, card.y + r)
      ctx.arcTo(card.x, card.y, card.x + r, card.y, r)
      ctx.closePath()
    }
    ctx.clip('evenodd')
  }

  function drawSnowFlake(ctx, p, x, y, r, pal, alpha, t) {
    var arm = r * 1.45
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(p.spin + t * 0.16)
    halo(ctx, 0, 0, r * 3.2, pal.glow, alpha * 0.16)
    dot(ctx, 0, 0, r * 0.62, pal.white, alpha * 0.9)
    if (r > 1.15) {
      for (var index = 0; index < 6; index += 1) {
        var angle = (index * TAU) / 6
        var cos = Math.cos(angle)
        var sin = Math.sin(angle)
        segment(ctx, 0, 0, cos * arm, sin * arm, pal.pale, alpha * 0.78, Math.max(0.45, r * 0.16))
        var branch = arm * 0.55
        var bx = cos * branch
        var by = sin * branch
        segment(ctx, bx, by, bx + Math.cos(angle - 0.62) * arm * 0.34, by + Math.sin(angle - 0.62) * arm * 0.34, pal.white, alpha * 0.58, Math.max(0.35, r * 0.12))
        segment(ctx, bx, by, bx + Math.cos(angle + 0.62) * arm * 0.34, by + Math.sin(angle + 0.62) * arm * 0.34, pal.white, alpha * 0.58, Math.max(0.35, r * 0.12))
      }
    }
    ctx.restore()
  }

  function petalPath(ctx, r) {
    ctx.beginPath()
    ctx.moveTo(-r * 0.16, -r * 1.18)
    ctx.lineTo(0, -r * 0.86)
    ctx.lineTo(r * 0.16, -r * 1.18)
    ctx.bezierCurveTo(r * 0.72, -r * 0.88, r * 0.98, r * 0.12, r * 0.26, r * 1.04)
    ctx.quadraticCurveTo(0, r * 0.82, -r * 0.26, r * 1.04)
    ctx.bezierCurveTo(-r * 0.98, r * 0.12, -r * 0.72, -r * 0.88, -r * 0.16, -r * 1.18)
    ctx.closePath()
  }

  function drawPetal(ctx, p, x, y, r, pal, alpha, t) {
    var flipSign = Math.cos(p.flip) < 0 ? -1 : 1
    var flip = 0.3 + 0.7 * Math.abs(Math.cos(p.flip))
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(p.phase + t * 0.25)
    ctx.scale(flipSign * flip, 1)
    var gradient = ctx.createLinearGradient(0, -r, 0, r)
    gradient.addColorStop(0, rgba(p.tint ? pal.accent : pal.pale, alpha * 0.95))
    gradient.addColorStop(0.5, rgba(pal.base, alpha * 0.82))
    gradient.addColorStop(1, rgba(pal.deep, alpha * 0.55))
    ctx.fillStyle = gradient
    petalPath(ctx, r)
    ctx.fill()
    segment(ctx, 0, -r * 0.6, 0, r * 0.82, pal.white, alpha * 0.34, Math.max(0.3, r * 0.05))
    for (var index = -1; index <= 1; index += 1) {
      segment(ctx, 0, r * 0.12, index * r * 0.34, r * 0.62, pal.white, alpha * 0.2, Math.max(0.25, r * 0.04))
    }
    ctx.restore()
  }

  function drawLeaf(ctx, p, x, y, r, pal, alpha, t) {
    var flipSign = Math.cos(p.flip) < 0 ? -1 : 1
    var flip = 0.32 + 0.68 * Math.abs(Math.cos(p.flip))
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(p.phase + t * 0.2)
    ctx.scale(flipSign * flip, 1)
    var gradient = ctx.createLinearGradient(-r * 0.6, -r, r * 0.7, r)
    gradient.addColorStop(0, rgba(p.tint ? pal.accent : pal.base, alpha * 0.94))
    gradient.addColorStop(0.6, rgba(pal.base, alpha * 0.86))
    gradient.addColorStop(1, rgba(pal.deep, alpha * 0.72))
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.moveTo(0, -r * 1.45)
    ctx.bezierCurveTo(r * 0.96, -r * 1.06, r * 1.02, -r * 0.12, 0, r * 1.35)
    ctx.bezierCurveTo(-r * 1.02, -r * 0.12, -r * 0.96, -r * 1.06, 0, -r * 1.45)
    ctx.fill()
    segment(ctx, 0, -r * 1.25, 0, r * 1.15, pal.deep, alpha * 0.5, Math.max(0.4, r * 0.07))
    for (var index = -1; index <= 1; index += 1) {
      segment(ctx, 0, index * r * 0.28, r * 0.46, index * r * 0.28 - r * 0.3, pal.deep, alpha * 0.28, Math.max(0.3, r * 0.05))
      segment(ctx, 0, index * r * 0.28, -r * 0.46, index * r * 0.28 - r * 0.3, pal.deep, alpha * 0.28, Math.max(0.3, r * 0.05))
    }
    ctx.restore()
  }

  function drawRain(ctx, p, x, y, r, pal, alpha, side) {
    var normal = inwardNormal(side)
    var dx = -normal[0]
    var dy = -normal[1]
    var length = r * 10
    var gradient = ctx.createLinearGradient(x, y, x + dx * length, y + dy * length)
    gradient.addColorStop(0, rgba(pal.accent, alpha * 0.85))
    gradient.addColorStop(0.35, rgba(pal.base, alpha * 0.45))
    gradient.addColorStop(1, rgba(pal.base, 0))
    ctx.strokeStyle = gradient
    ctx.lineWidth = Math.max(0.75, r * 0.85)
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + dx * length, y + dy * length)
    ctx.stroke()
    dot(ctx, x, y, Math.max(0.6, r * 0.8), pal.white, alpha * 0.95)
  }

  function drawButterfly(ctx, p, x, y, r, pal, alpha, t, options) {
    var flapRate = 5 + number(options.params.flap, 62) / 16
    var flap = 0.18 + 0.82 * Math.abs(Math.sin(t * flapRate + p.phase))
    var heading = Math.atan2(p.vy || 0, p.vx || 0) + Math.PI / 2
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(heading)
    for (var side = -1; side <= 1; side += 2) {
      ctx.save()
      ctx.scale(side * flap, 1)
      var gradient = ctx.createLinearGradient(0, -r, r * 1.7, r)
      gradient.addColorStop(0, rgba(pal.pale, alpha * 0.9))
      gradient.addColorStop(0.55, rgba(pal.base, alpha * 0.85))
      gradient.addColorStop(1, rgba(pal.accent, alpha * 0.32))
      ctx.fillStyle = gradient
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.bezierCurveTo(r * 0.7, -r * 1.95, r * 2.55, -r * 1.45, r * 1.62, -r * 0.08)
      ctx.bezierCurveTo(r * 1.95, r * 1.55, r * 0.55, r * 1.55, 0, 0)
      ctx.fill()
      ctx.strokeStyle = rgba(pal.white, alpha * 0.55)
      ctx.lineWidth = Math.max(0.35, r * 0.06)
      ctx.stroke()
      var iridescence = number(options.params.iridescence, 58) / 100
      segment(ctx, 0, 0, r * 1.25, -r * 0.7, '#8ef1ff', alpha * iridescence * 0.45, Math.max(0.3, r * 0.045))
      segment(ctx, 0, 0, r * 1.25, -r * 0.2, '#ff9ae4', alpha * iridescence * 0.35, Math.max(0.3, r * 0.04))
      segment(ctx, 0, 0, r * 0.9, r * 0.6, '#b9a0ff', alpha * iridescence * 0.3, Math.max(0.3, r * 0.04))
      ctx.restore()
    }
    ctx.fillStyle = rgba(pal.deep, alpha * 0.85)
    ctx.beginPath()
    ctx.ellipse(0, 0, Math.max(0.5, r * 0.16), r * 0.85, 0, 0, TAU)
    ctx.fill()
    segment(ctx, 0, -r * 0.7, -r * 0.32, -r * 1.15, pal.deep, alpha * 0.6, Math.max(0.3, r * 0.05))
    segment(ctx, 0, -r * 0.7, r * 0.32, -r * 1.15, pal.deep, alpha * 0.6, Math.max(0.3, r * 0.05))
    ctx.restore()
  }

  function drawSparkle(ctx, x, y, r, color, alpha) {
    var length = r * 2.4
    segment(ctx, x - length, y, x + length, y, color, alpha, Math.max(0.35, r * 0.22))
    segment(ctx, x, y - length, x, y + length, color, alpha, Math.max(0.35, r * 0.22))
    dot(ctx, x, y, r * 0.5, color, alpha)
  }

  function drawEmber(ctx, p, x, y, r, pal, alpha, options) {
    var heat = clamp01(p.age / Math.max(0.1, p.life))
    var color = heat < 0.45 ? mixHex('#ffd27a', '#ff8a3d', heat / 0.45) : mixHex('#ff8a3d', '#b9372c', (heat - 0.45) / 0.55)
    var tail = r * 5 * (number(options.params.trail, 60) / 60) * (1 - heat * 0.5)
    var gradient = ctx.createLinearGradient(x, y, x + Math.sin(p.phase + worldTime) * tail, y + tail)
    gradient.addColorStop(0, rgba(color, alpha * 0.85))
    gradient.addColorStop(1, rgba(color, 0))
    ctx.strokeStyle = gradient
    ctx.lineWidth = Math.max(0.4, r * 0.8)
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + Math.sin(p.phase + worldTime) * tail, y + tail)
    ctx.stroke()
    halo(ctx, x, y, r * 4, color, alpha * 0.35)
    dot(ctx, x, y, Math.max(0.5, r * 0.8), '#fff1c7', alpha * (0.55 + 0.45 * (1 - heat)))
  }

  function drawMeteor(ctx, p, x, y, r, pal, alpha, options) {
    var angle = -0.62 - (number(options.params.angle, 48) / 100) * 0.65
    var length = r * 17 * (number(options.params.trail, 76) / 76)
    var dx = Math.cos(angle) * length
    var dy = Math.sin(angle) * length
    var gradient = ctx.createLinearGradient(x, y, x - dx, y - dy)
    gradient.addColorStop(0, rgba(pal.white, alpha * 0.95))
    gradient.addColorStop(0.18, rgba(pal.accent, alpha * 0.8))
    gradient.addColorStop(0.55, rgba(pal.base, alpha * 0.32))
    gradient.addColorStop(1, rgba(pal.base, 0))
    ctx.strokeStyle = gradient
    ctx.lineWidth = Math.max(0.6, r * 0.9)
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x - dx, y - dy)
    ctx.stroke()
    halo(ctx, x, y, r * 4, pal.accent, alpha * 0.4)
    dot(ctx, x, y, Math.max(0.5, r * 0.7), pal.white, alpha)
  }

  function drawPixel(ctx, p, x, y, r, pal, alpha, options) {
    var gap = number(options.params.gap, 55) / 100
    var size = clamp(Math.round(r * (1.1 + (1 - gap) * 0.7)), 1, 3)
    var flicker = 0.55 + 0.45 * Math.abs(Math.sin(worldTime * 2.4 + p.phase))
    var px = Math.round(x / 2) * 2
    var py = Math.round(y / 2) * 2
    if (gap > 0.6) {
      halo(ctx, px, py, size * 2.6, pal.base, alpha * 0.16)
    }
    ctx.fillStyle = rgba(p.tint ? pal.accent : pal.base, alpha * flicker)
    ctx.fillRect(px - size / 2, py - size / 2, size, size)
  }

  function drawDigital(ctx, p, x, y, r, pal, alpha, options) {
    var chain = Math.max(1, Math.round(number(options.params.chain, 62) / 22))
    var size = Math.max(8, r * 5.4)
    ctx.font = size + 'px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (var index = 0; index < chain; index += 1) {
      var factor = index === 0 ? 1 : Math.max(0.08, 1 - index / (chain + 0.4))
      ctx.fillStyle = rgba(index === 0 ? pal.accent : pal.base, alpha * factor * 0.85)
      ctx.fillText(p.char, x, y - index * size * 0.92)
    }
    dot(ctx, x, y, Math.max(0.4, r * 0.3), pal.white, alpha * 0.7)
  }

  function drawShard(ctx, p, x, y, r, pal, alpha, options) {
    var dispersion = number(options.params.dispersion, 45) / 100
    var facet = number(options.params.facets, 62) / 100
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(p.phase + worldTime * p.spin * 0.5)
    ctx.beginPath()
    ctx.moveTo(0, -r * 1.4)
    ctx.lineTo(r * 0.92, r * 0.62)
    ctx.lineTo(-r * 0.82, r)
    ctx.closePath()
    var gradient = ctx.createLinearGradient(-r, 0, r, 0)
    gradient.addColorStop(0, rgba(pal.base, alpha * 0.14))
    gradient.addColorStop(0.55, rgba(pal.base, alpha * 0.4))
    gradient.addColorStop(1, rgba(pal.accent, alpha * (0.35 + facet * 0.5)))
    ctx.fillStyle = gradient
    ctx.fill()
    if (dispersion > 0.02) {
      ctx.strokeStyle = rgba('#8ef1ff', alpha * dispersion * 0.5)
      ctx.lineWidth = 0.5
      ctx.stroke()
      ctx.strokeStyle = rgba('#ff9ae4', alpha * dispersion * 0.35)
      ctx.stroke()
    }
    segment(ctx, 0, -r * 1.4, 0, r * 0.15, pal.white, alpha * (0.25 + facet * 0.35), 0.55)
    ctx.restore()
  }

  function drawMist(ctx, p, x, y, r, pal, alpha, options) {
    var curl = number(options.params.curl, 55) / 55
    var grow = 1 + clamp01(p.age / p.life) * 1.2
    var wobble = Math.sin(worldTime * 0.32 + p.phase) * r * 0.32 * curl
    for (var index = 0; index < 3; index += 1) {
      halo(ctx, x + wobble * (index - 1), y - index * r * 0.18, r * (0.8 + index * 0.24) * grow, pal.pale, alpha * 0.17, 0.1)
    }
  }

  function drawBubble(ctx, p, x, y, r, pal, alpha, options) {
    var iridescence = number(options.params.iridescence, 62) / 100
    var squash = p.popped ? 1 + p.squash * 2.2 : 1
    var rx = r / Math.sqrt(squash)
    var ry = r * squash
    var gradient = ctx.createRadialGradient(x - rx * 0.36, y - ry * 0.42, rx * 0.05, x, y, Math.max(rx, ry))
    gradient.addColorStop(0, rgba(pal.white, alpha * 0.02))
    gradient.addColorStop(0.68, rgba(pal.base, alpha * 0.035))
    gradient.addColorStop(0.9, rgba(pal.base, alpha * 0.32))
    gradient.addColorStop(0.98, rgba(pal.accent, alpha * 0.6 * iridescence))
    gradient.addColorStop(1, rgba(pal.white, alpha * 0.75))
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.ellipse(x, y, Math.max(0.4, rx), Math.max(0.4, ry), 0, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = rgba(pal.white, alpha * 0.5)
    ctx.lineWidth = Math.max(0.35, r * 0.045)
    ctx.beginPath()
    ctx.ellipse(x, y, Math.max(0.4, rx * 0.94), Math.max(0.4, ry * 0.94), 0, Math.PI * 1.05, Math.PI * 1.72)
    ctx.stroke()
    if (iridescence > 0.2) {
      ctx.strokeStyle = rgba(pal.accent, alpha * iridescence * 0.35)
      ctx.beginPath()
      ctx.ellipse(x, y, Math.max(0.4, rx * 0.86), Math.max(0.4, ry * 0.86), 0, Math.PI * 0.08, Math.PI * 0.72)
      ctx.stroke()
    }
    dot(ctx, x - rx * 0.32, y - ry * 0.38, Math.max(0.35, r * 0.16), pal.white, alpha * 0.85)
  }

  function drawMercury(ctx, p, x, y, r, pal, alpha, options) {
    var tension = number(options.params.tension, 60) / 60
    var wobble = 1 + Math.sin(worldTime * 1.6 + p.phase) * 0.06 * tension
    var rx = r * wobble
    var ry = r / wobble
    var gradient = ctx.createRadialGradient(x - rx * 0.36, y - ry * 0.42, rx * 0.05, x, y, Math.max(rx, ry))
    gradient.addColorStop(0, '#ffffff')
    gradient.addColorStop(0.24, '#b8c1cf')
    gradient.addColorStop(0.46, '#252d38')
    gradient.addColorStop(0.72, '#77818f')
    gradient.addColorStop(0.92, '#eef4ff')
    gradient.addColorStop(1, '#5e6977')
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = rgba(pal.white, alpha * 0.5)
    ctx.lineWidth = 0.5
    ctx.beginPath()
    ctx.ellipse(x, y, Math.max(0.4, rx * 0.78), Math.max(0.4, ry * 0.78), 0, Math.PI * 1.1, Math.PI * 1.55)
    ctx.stroke()
    dot(ctx, x - rx * 0.3, y - ry * 0.34, Math.max(0.3, r * 0.16), pal.white, alpha * 0.95)
  }

  function drawStardust(ctx, p, x, y, r, pal, alpha, options) {
    var twinkle = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(worldTime * 1.8 + p.phase), 2)
    halo(ctx, x, y, r * 4.2, pal.base, alpha * 0.18 * twinkle)
    dot(ctx, x, y, r * 0.62, p.tint ? pal.accent : pal.white, alpha * twinkle)
    if (p.seed > 1 - number(options.params.sparkle, 36) / 100) {
      drawSparkle(ctx, x, y, r * 1.1, pal.accent, alpha * twinkle * 0.6)
    }
  }

  var worldTime = 0

  function drawParticle(ctx, p, options, pal, alpha, scheme) {
    var point = pointOf(worldRef, p)
    var x = point[0]
    var y = point[1]
    var r = p.r
    var fade = p.model === 'digital' ? 1 : clamp01(Math.min(p.age * 3 + 0.2, (p.life - p.age) * 1.3 + 0.1))
    var a = alpha * p.alpha * fade
    if (p.model === 'snow') drawSnowFlake(ctx, p, x, y, r, pal, a, worldTime)
    else if (p.model === 'sakura') drawPetal(ctx, p, x, y, r, pal, a, worldTime)
    else if (p.model === 'autumn') drawLeaf(ctx, p, x, y, r, pal, a, worldTime)
    else if (p.model === 'rain') drawRain(ctx, p, x, y, r, pal, a, p.side)
    else if (p.model === 'fireflies') {
      var breath = number(options.params.breath, 55) / 55
      var pulse = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(worldTime * 1.6 * breath + p.phase), 2)
      halo(ctx, x, y, r * 8, pal.base, a * pulse * 0.34)
      dot(ctx, x, y, r * 0.8, pal.accent, a * pulse)
      dot(ctx, x - r * 0.2, y - r * 0.2, r * 0.24, pal.white, a * pulse * 0.9)
    } else if (p.model === 'butterfly') drawButterfly(ctx, p, x, y, r, pal, a, worldTime, options)
    else if (p.model === 'stardust') drawStardust(ctx, p, x, y, r, pal, a, options)
    else if (p.model === 'embers') drawEmber(ctx, p, x, y, r, pal, a, options)
    else if (p.model === 'meteor') drawMeteor(ctx, p, x, y, r, pal, a, options)
    else if (p.model === 'pixel') drawPixel(ctx, p, x, y, r, pal, a, options)
    else if (p.model === 'digital') drawDigital(ctx, p, x, y, r, pal, a, options)
    else if (p.model === 'magnetic') {
      var mPulse = 0.5 + 0.5 * Math.sin(worldTime * 1.5 + p.phase)
      halo(ctx, x, y, r * 5, pal.base, a * 0.3)
      dot(ctx, x, y, r * 0.78, pal.accent, a * (0.6 + mPulse * 0.4))
      if (p.seed > 0.82) drawSparkle(ctx, x, y, r * 1.15, pal.accent, a * 0.62)
    } else if (p.model === 'shards') drawShard(ctx, p, x, y, r, pal, a, options)
    else if (p.model === 'mist') drawMist(ctx, p, x, y, r, pal, a, options)
    else if (p.model === 'bubbles') drawBubble(ctx, p, x, y, r, pal, a, options)
    else if (p.model === 'mercury') drawMercury(ctx, p, x, y, r, pal, a, options)
    else dot(ctx, x, y, r, pal.base, a)
  }

  var worldRef = null

  /* -- field backdrops ----------------------------------------------------- */

  function drawAurora(ctx, world, options, pal, alpha) {
    var sides = options.position === 'around' ? ['top', 'bottom'] : [options.position]
    var bandCount = clamp(Math.round(1 + number(options.params.bands, 48) / 18), 2, 7)
    var wave = 8 + (number(options.params.wave, 55) / 100) * 34
    var spread = 12 + (number(options.params.spread, 50) / 100) * 34
    var colors = [pal.base, pal.accent, '#7fe7ff', '#9d8bff']
    ctx.save()
    for (var s = 0; s < sides.length; s += 1) {
      var side = sides[s]
      var vertical = side === 'left' || side === 'right'
      var normal = inwardNormal(side)
      for (var band = 0; band < bandCount; band += 1) {
        var color = colors[band % colors.length]
        var phase = band * 1.37
        var offset = 7 + band * (spread / bandCount) + Math.sin(world.t * 0.22 + phase) * 3
        var points = []
        var inner = []
        var segments = vertical ? 34 : 48
        for (var index = 0; index <= segments; index += 1) {
          var u = 0.04 + (index / segments) * 0.92
          var ripple =
            Math.sin(u * 7 + world.t * 0.55 + phase) * wave * (0.5 + 0.5 * Math.sin(u * 3.1 + world.t * 0.2)) +
            Math.sin(u * 15 - world.t * 0.33 + phase * 2) * wave * 0.24
          var z = offset + ripple
          var point = edgePoint(world, side, u, z)
          points.push(point)
          inner.push(edgePoint(world, side, u, z + 18 + spread * 0.8 + Math.sin(u * 5 + world.t * 0.4 + phase) * 6))
        }
        var edgeA = edgePoint(world, side, 0.5, 0)
        var edgeB = edgePoint(world, side, 0.5, options.extent)
        var gradient = ctx.createLinearGradient(edgeA[0], edgeA[1], edgeB[0], edgeB[1])
        gradient.addColorStop(0, rgba(color, alpha * 0.2))
        gradient.addColorStop(0.35, rgba(color, alpha * 0.115))
        gradient.addColorStop(1, rgba(color, 0))
        ctx.fillStyle = gradient
        ctx.beginPath()
        for (var i = 0; i < points.length; i += 1) {
          if (i === 0) ctx.moveTo(points[i][0], points[i][1])
          else ctx.lineTo(points[i][0], points[i][1])
        }
        for (var j = inner.length - 1; j >= 0; j -= 1) ctx.lineTo(inner[j][0], inner[j][1])
        ctx.closePath()
        ctx.fill()
        ctx.strokeStyle = rgba(color, alpha * 0.18)
        ctx.lineWidth = 1.3
        ctx.beginPath()
        for (var k = 0; k < points.length; k += 1) {
          if (k === 0) ctx.moveTo(points[k][0], points[k][1])
          else ctx.lineTo(points[k][0], points[k][1])
        }
        ctx.stroke()
        // A few soft rays make the curtain read as light rather than a flat ribbon.
        for (var ray = 2; ray < segments; ray += 9) {
          var from = points[ray]
          var to = inner[ray]
          var rayColor = colors[(band + ray) % colors.length]
          ctx.strokeStyle = rgba(rayColor, alpha * 0.08)
          ctx.lineWidth = 5 + (ray % 4)
          ctx.beginPath()
          ctx.moveTo(from[0], from[1])
          ctx.lineTo(to[0], to[1])
          ctx.stroke()
        }
      }
    }
    ctx.restore()
  }

  function drawMagneticField(ctx, world, options, pal, alpha) {
    var sides = activeSides(options.position)
    var curveCount = clamp(Math.round(1 + number(options.params.curves, 55) / 22), 2, 5)
    ctx.save()
    for (var s = 0; s < sides.length; s += 1) {
      var side = sides[s]
      for (var curve = 0; curve < curveCount; curve += 1) {
        var points = []
        for (var index = 0; index <= 40; index += 1) {
          var u = 0.04 + (index / 40) * 0.92
          var base = 8 + curve * 12 + Math.sin(world.t * 0.35 + curve + s) * 3
          var z = base + Math.sin(u * Math.PI * 2 + world.t * 0.5 + curve) * 8
          points.push(edgePoint(world, side, u, z))
        }
        ctx.strokeStyle = rgba(pal.base, alpha * (0.32 - curve * 0.032))
        ctx.lineWidth = 0.9
        ctx.beginPath()
        for (var pointIndex = 0; pointIndex < points.length; pointIndex += 1) {
          if (pointIndex === 0) ctx.moveTo(points[pointIndex][0], points[pointIndex][1])
          else ctx.lineTo(points[pointIndex][0], points[pointIndex][1])
        }
        ctx.stroke()
      }
    }
    ctx.restore()
  }

  function drawPlasmaArcs(ctx, world, options, pal, alpha) {
    for (var index = 0; index < world.arcs.length; index += 1) {
      var arc = world.arcs[index]
      var life = clamp01(arc.age / arc.life)
      var fadeArc = Math.sin(life * Math.PI)
      var points = arc.points
      ctx.save()
      for (var pass = 0; pass < 2; pass += 1) {
        ctx.strokeStyle = pass === 0 ? rgba(pal.base, alpha * fadeArc * 0.14) : rgba(pal.white, alpha * fadeArc * (pass === 1 ? 1 : 0.65))
        ctx.lineWidth = pass === 0 ? 8.2 : 2.3
        ctx.beginPath()
        for (var pointIndex = 0; pointIndex < points.length; pointIndex += 1) {
          var u = points[pointIndex].u
          var z = points[pointIndex].z
          var jitter = Math.sin(arc.seed + pointIndex * 2.7) * 0.006
          var point = edgePoint(world, arc.side, clamp(u + jitter, 0, 1), z)
          if (pointIndex === 0) ctx.moveTo(point[0], point[1])
          else ctx.lineTo(point[0], point[1])
        }
        ctx.stroke()
      }
      for (var glowIndex = 1; glowIndex < points.length; glowIndex += 2) {
        var glowPoint = edgePoint(world, arc.side, points[glowIndex].u, points[glowIndex].z)
        halo(ctx, glowPoint[0], glowPoint[1], 7, pal.base, alpha * fadeArc * 0.18)
      }
      for (var branch = 0; branch < arc.branches; branch += 1) {
        var origin = points[1 + (branch % Math.max(1, points.length - 1))]
        var start = edgePoint(world, arc.side, origin.u, origin.z)
        var end = edgePoint(world, arc.side, clamp(origin.u + Math.sin(arc.seed + branch) * 0.05, 0, 1), origin.z + 8 + branch * 3)
        segment(ctx, start[0], start[1], end[0], end[1], pal.white, alpha * fadeArc * 0.55, 0.55)
      }
      ctx.restore()
    }
  }

  function drawFrostBand(ctx, world, options, pal, alpha) {
    var sides = activeSides(options.position)
    var thickness = clamp01(number(options.params.thickness, 55) / 100)
    if (thickness <= 0.01) return
    var depth = 2 + thickness * 13
    ctx.save()
    for (var s = 0; s < sides.length; s += 1) {
      var side = sides[s]
      for (var pass = 0; pass < 2; pass += 1) {
        ctx.strokeStyle = rgba(pass ? pal.pale : pal.base, alpha * (pass ? 0.2 : 0.12))
        ctx.lineWidth = pass ? 1.2 : 3.4
        ctx.beginPath()
        for (var index = 0; index <= 88; index += 1) {
          var u = 0.01 + (index / 88) * 0.98
          var relief =
            depth *
            (0.52 +
              0.3 * Math.sin(u * 41 + options.effect.length) +
              0.18 * Math.sin(u * 97 + 1.7))
          var point = edgePoint(world, side, u, Math.max(1, relief))
          if (index === 0) ctx.moveTo(point[0], point[1])
          else ctx.lineTo(point[0], point[1])
        }
        ctx.stroke()
      }
      // Grain specks along the band suggest crystalline relief without a solid fill.
      for (var grain = 0; grain < 34; grain += 1) {
        var gu = (grain + 0.5) / 34
        var gz = 1 + ((grain * 37) % 11) * depth * 0.08 + Math.sin(grain * 2.3) * 1.5
        var gp = edgePoint(world, side, gu, Math.max(0.6, gz))
        dot(ctx, gp[0], gp[1], 0.35 + ((grain * 13) % 5) * 0.16, grain % 3 ? pal.pale : pal.white, alpha * 0.4)
      }
    }
    ctx.restore()
  }

  /* -- deposits and edge reactions ---------------------------------------- */

  function drawDeposit(ctx, world, deposit, options, pal, alpha) {
    var point = edgePoint(world, deposit.side, deposit.u, 1.2)
    var x = point[0]
    var y = point[1]
    var fade = clamp01(Math.min(deposit.age * 4, (deposit.life - deposit.age) * 1.4))
    var a = alpha * fade
    var r = deposit.r
    if (deposit.kind === 'snow') {
      halo(ctx, x, y, r * 2.2, pal.base, a * 0.2)
      dot(ctx, x, y, Math.max(0.45, r * 0.72), pal.pale, a * 0.75)
      dot(ctx, x + r * 0.4, y - r * 0.18, Math.max(0.28, r * 0.28), pal.white, a * 0.65)
    } else if (deposit.kind === 'sakura') {
      drawPetalRest(ctx, x, y, r * 0.9, pal, a, deposit.phase)
    } else if (deposit.kind === 'autumn') {
      drawLeafRest(ctx, x, y, r * 0.85, pal, a, deposit.phase)
    } else if (deposit.kind === 'rain') {
      ctx.fillStyle = rgba(pal.base, a * 0.42)
      ctx.beginPath()
      ctx.ellipse(x, y + r * 0.3, r * 0.95, r * 1.35, 0, 0, TAU)
      ctx.fill()
      dot(ctx, x - r * 0.25, y, Math.max(0.3, r * 0.28), pal.white, a * 0.7)
    }
  }

  function drawPetalRest(ctx, x, y, r, pal, alpha, phase) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(phase * 0.2)
    ctx.scale(0.72, 0.42)
    var gradient = ctx.createLinearGradient(0, -r, 0, r)
    gradient.addColorStop(0, rgba(pal.pale, alpha * 0.75))
    gradient.addColorStop(1, rgba(pal.base, alpha * 0.5))
    ctx.fillStyle = gradient
    petalPath(ctx, r)
    ctx.fill()
    ctx.restore()
  }

  function drawLeafRest(ctx, x, y, r, pal, alpha, phase) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(phase * 0.16)
    ctx.scale(0.8, 0.42)
    ctx.fillStyle = rgba(pal.base, alpha * 0.55)
    ctx.beginPath()
    ctx.moveTo(0, -r)
    ctx.bezierCurveTo(r * 0.8, -r * 0.6, r * 0.8, r * 0.4, 0, r)
    ctx.bezierCurveTo(-r * 0.8, r * 0.4, -r * 0.8, -r * 0.6, 0, -r)
    ctx.fill()
    segment(ctx, 0, -r * 0.7, 0, r * 0.75, pal.deep, alpha * 0.3, 0.4)
    ctx.restore()
  }

  function drawRipple(ctx, world, ripple, pal, alpha) {
    var progress = clamp01(ripple.age / ripple.life)
    var point = edgePoint(world, ripple.side, ripple.u, 1.4)
    var vertical = ripple.side === 'left' || ripple.side === 'right'
    ctx.save()
    ctx.translate(point[0], point[1])
    if (vertical) ctx.rotate(Math.PI / 2)
    ctx.strokeStyle = rgba(pal.accent, alpha * (1 - progress) * 0.5)
    ctx.lineWidth = 0.7
    ctx.beginPath()
    ctx.ellipse(0, 0, 2 + progress * 17, 0.7 + progress * 2.6, 0, 0, TAU)
    ctx.stroke()
    ctx.restore()
  }

  function drawBurst(ctx, world, burst, pal, alpha) {
    var progress = clamp01(burst.age / burst.life)
    var point = edgePoint(world, burst.side, burst.u, Math.max(0.5, burst.z))
    dot(ctx, point[0], point[1], burst.r * (1 - progress * 0.6), burst.age < burst.life * 0.3 ? pal.white : pal.base, alpha * (1 - progress) * 0.85)
  }

  function drawPulse(ctx, world, pulse, pal, alpha) {
    var progress = clamp01(pulse.age / pulse.life)
    var card = world.card
    var expand = progress * (30 + 26 * pulse.power)
    ctx.save()
    ctx.strokeStyle = rgba(pal.accent, alpha * (1 - progress) * 0.4)
    ctx.lineWidth = 2.4 * (1 - progress) + 0.4
    roundRectPath(ctx, card.x - expand, card.y - expand, card.w + expand * 2, card.h + expand * 2, world.radius + expand)
    ctx.stroke()
    ctx.strokeStyle = rgba(pal.white, alpha * (1 - progress) * 0.2)
    ctx.lineWidth = 0.8
    roundRectPath(ctx, card.x - expand * 0.55, card.y - expand * 0.55, card.w + expand * 1.1, card.h + expand * 1.1, world.radius + expand * 0.55)
    ctx.stroke()
    ctx.restore()
  }

  function drawWorld(ctx, world, options, scheme) {
    if (!ctx) return world
    var opts = normalizeOptions(options)
    var pal = paletteFor(opts, scheme)
    var alpha = clamp01(world.fade == null ? 1 : world.fade) * opts.opacity
    worldTime = world.t
    worldRef = world
    ctx.clearRect(0, 0, world.width, world.height)
    if (alpha <= 0.002) return world
    ctx.save()
    outsideClip(ctx, world)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    if (opts.effect === 'aurora') drawAurora(ctx, world, opts, pal, alpha)
    else if (opts.effect === 'magnetic') drawMagneticField(ctx, world, opts, pal, alpha)
    if (opts.effect === 'plasma') drawPlasmaArcs(ctx, world, opts, pal, alpha)
    if (opts.effect === 'snow') drawFrostBand(ctx, world, opts, pal, alpha)

    for (var index = 0; index < world.particles.length; index += 1) {
      drawParticle(ctx, world.particles[index], opts, pal, alpha, scheme)
    }

    for (var depositIndex = 0; depositIndex < world.deposits.length; depositIndex += 1) {
      drawDeposit(ctx, world, world.deposits[depositIndex], opts, pal, alpha)
    }
    for (var rippleIndex = 0; rippleIndex < world.ripples.length; rippleIndex += 1) {
      drawRipple(ctx, world, world.ripples[rippleIndex], pal, alpha)
    }
    for (var burstIndex = 0; burstIndex < world.bursts.length; burstIndex += 1) {
      drawBurst(ctx, world, world.bursts[burstIndex], pal, alpha)
    }
    for (var dropIndex = 0; dropIndex < world.droplets.length; dropIndex += 1) {
      drawBurst(ctx, world, world.droplets[dropIndex], pal, alpha)
    }
    for (var pulseIndex = 0; pulseIndex < world.pulses.length; pulseIndex += 1) {
      drawPulse(ctx, world, world.pulses[pulseIndex], pal, alpha)
    }
    ctx.restore()
    ctx.globalAlpha = 1
    return world
  }

  /* -- triggers ------------------------------------------------------------ */

  function readEditor(doc) {
    if (!doc || typeof doc.querySelector !== 'function') return null
    return (
      doc.querySelector('[data-native-chat-prompt-editor="true"]') ||
      doc.querySelector('[data-native-chat-prompt-editor]') ||
      doc.querySelector('.native-chat-composer-card [contenteditable="true"]')
    )
  }

  function editorText(editor) {
    return String((editor && editor.textContent) || '')
      .replace(/[​‌‍﻿]/g, '')
      .trim()
  }

  function computeActive(options, doc) {
    var opts = optimizeOptionsForTrigger(options)
    if (!opts || opts.active === false || opts.enabled === false) return false
    if (opts.trigger === 'always') return true
    var rootEl = doc && doc.documentElement
    var data = (rootEl && rootEl.dataset) || {}
    if (opts.trigger === 'working') {
      if (data.powertoolsAgentWorking === 'on') return true
      return Boolean(
        doc &&
          typeof doc.querySelector === 'function' &&
          (doc.querySelector('[data-native-chat-working="true"]') ||
            doc.querySelector('[data-agent-activity-status="working"]'))
      )
    }
    var editor = readEditor(doc)
    if (opts.trigger === 'focus') {
      var active = doc && doc.activeElement
      return Boolean(editor && active && (active === editor || (editor.contains && editor.contains(active))))
    }
    return editorText(editor).length > 0 || data.powertoolsComposerTyping === 'on'
  }

  /** `computeActive` is called on the hot path; avoid re-validating defaults. */
  function optimizeOptionsForTrigger(options) {
    if (options && typeof options === 'object' && options.params && typeof options.density === 'number') return options
    return normalizeOptions(options)
  }

  function readScheme(card) {
    try {
      var node = card
      var depth = 0
      while (node && depth < 5 && root.getComputedStyle) {
        var style = root.getComputedStyle(node)
        var match = style && String(style.backgroundColor || '').match(/rgba?\(([^)]+)\)/)
        if (match) {
          var parts = match[1].replace(/\//g, ' ').split(/[\s,]+/)
          var r = Number(parts[0])
          var g = Number(parts[1])
          var b = Number(parts[2])
          var a = parts.length > 3 ? Number(parts[3]) : 1
          if (isFinite(r) && isFinite(g) && isFinite(b) && (!isFinite(a) || a >= 0.45)) {
            return (r * 299 + g * 587 + b * 114) / 1000 < 138 ? 'dark' : 'light'
          }
        }
        node = node.parentElement
        depth += 1
      }
      if (root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark'
    } catch (error) {
      /* keep light */
    }
    return 'light'
  }

  /* -- browser lifecycle --------------------------------------------------- */

  function nowMs() {
    return root.performance && typeof root.performance.now === 'function' ? root.performance.now() : Date.now()
  }

  function mount(rootEl, inputOptions) {
    if (!rootEl || typeof rootEl.getBoundingClientRect !== 'function') {
      throw new TypeError('mount requires an HTMLElement')
    }
    var doc = rootEl.ownerDocument || (typeof document !== 'undefined' ? document : null)
    if (!doc) return null
    var options = normalizeOptions(inputOptions)
    var preview = Boolean(inputOptions && inputOptions.preview)
    var host = (inputOptions && inputOptions.container) || doc.body || rootEl.parentElement
    var fixed = !(inputOptions && inputOptions.fixed === false)
    var ownsCanvas = !(inputOptions && inputOptions.canvas)
    var canvas = (inputOptions && inputOptions.canvas) || doc.createElement('canvas')
    if (!canvas.parentNode && host) host.appendChild(canvas)
    canvas.classList.add('pt-ambient-canvas')
    canvas.setAttribute('aria-hidden', 'true')
    canvas.dataset.orcaAmbient = options.effect
    if (!(inputOptions && inputOptions.canvas)) {
      canvas.style.position = fixed ? 'fixed' : 'absolute'
      canvas.style.pointerEvents = 'none'
      canvas.style.zIndex = fixed ? '2147483000' : '40'
    } else {
      canvas.style.pointerEvents = 'none'
    }
    canvas.style.display = 'block'
    canvas.style.opacity = '1'

    var context = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null
    var state = {
      disposed: false,
      visible: true,
      inView: true,
      enabledActive: true,
      paused: false,
      working: false,
      reduced: false,
      raf: 0,
      lastFrame: 0,
      lastPaint: 0,
      lastActiveCheck: 0,
      lastCaretCheck: 0,
      activeNow: true,
      fade: 0,
      world: null,
      geometryKey: '',
      cssW: 0,
      cssH: 0,
      dpr: 1,
      scheme: 'light',
      frames: 0,
      externalCaret: null,
      disposedObs: []
    }
    var motionQuery = null
    try {
      motionQuery = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : null
      state.reduced = Boolean(motionQuery && motionQuery.matches)
    } catch (error) {
      motionQuery = null
    }

    function schedule() {
      if (state.disposed || state.raf || state.paused) return
      if (!state.visible || !state.inView || doc.hidden) return
      if (typeof root.requestAnimationFrame === 'function') state.raf = root.requestAnimationFrame(frame)
      else state.raf = root.setTimeout(frame, 16)
    }

    function stop() {
      if (!state.raf) return
      if (typeof root.cancelAnimationFrame === 'function') root.cancelAnimationFrame(state.raf)
      else root.clearTimeout(state.raf)
      state.raf = 0
    }

    function radiusOf(el) {
      try {
        var style = root.getComputedStyle ? root.getComputedStyle(el) : null
        var value = style ? parseFloat(style.borderTopLeftRadius || style.borderRadius || '') : NaN
        return isFinite(value) && value > 0 ? Math.min(80, value) : 12
      } catch (error) {
        return 12
      }
    }

    function measure() {
      var cardRect = rootEl.getBoundingClientRect()
      if (!cardRect || !(cardRect.width > 0) || !(cardRect.height > 0)) return false
      var hostRect = fixed ? { left: 0, top: 0 } : host.getBoundingClientRect()
      var hostLeft = fixed ? 0 : hostRect.left + (host.clientLeft || 0)
      var hostTop = fixed ? 0 : hostRect.top + (host.clientTop || 0)
      var pad = Math.round(options.extent)
      var left = Math.round(cardRect.left - hostLeft - pad)
      var top = Math.round(cardRect.top - hostTop - pad)
      var width = Math.round(cardRect.width + pad * 2)
      var height = Math.round(cardRect.height + pad * 2)
      var dpr = Math.min(2, Math.max(1, root.devicePixelRatio || 1))
      var key = [left, top, width, height, dpr, Math.round(cardRect.width), Math.round(cardRect.height)].join(',')
      if (key !== state.geometryKey) {
        state.geometryKey = key
        state.cssW = width
        state.cssH = height
        state.dpr = dpr
        canvas.style.left = left + 'px'
        canvas.style.top = top + 'px'
        canvas.style.width = width + 'px'
        canvas.style.height = height + 'px'
        canvas.width = Math.max(1, Math.round(width * dpr))
        canvas.height = Math.max(1, Math.round(height * dpr))
        if (context) context.setTransform(dpr, 0, 0, dpr, 0, 0)
        var geometry = geometryFrom(width, height, { x: pad, y: pad, w: cardRect.width, h: cardRect.height }, radiusOf(rootEl))
        var previous = state.world
        state.world = buildWorld(options, geometry)
        if (previous && previous.pointer) state.world.pointer = previous.pointer
        state.world.fade = state.fade
      } else if (!state.world) {
        var geo = geometryFrom(width, height, { x: pad, y: pad, w: cardRect.width, h: cardRect.height }, radiusOf(rootEl))
        state.world = buildWorld(options, geo)
      }
      return true
    }

    function desiredActive(now) {
      if (preview) return state.enabledActive !== false
      if (options.enabled === false || options.active === false) return false
      if (now - state.lastActiveCheck < 300) return state.activeNow
      state.lastActiveCheck = now
      state.activeNow = computeActive(options, doc) || state.working
      return state.activeNow
    }

    function readCaretInto(world) {
      if (!world) return
      if (options.effect !== 'magnetic' || options.caretGravity === false) {
        world.caret = null
        return
      }
      if (state.externalCaret) {
        world.caret = state.externalCaret
        return
      }
      var api = root.OrcaCaretGlow
      var editor = readEditor(doc)
      if (!api || typeof api.resolveCaret !== 'function' || !editor) {
        world.caret = null
        return
      }
      var active = doc.activeElement
      if (!(active === editor || (editor.contains && editor.contains(active)))) {
        world.caret = null
        return
      }
      try {
        var caret = api.resolveCaret(editor, doc)
        var rect = canvas.getBoundingClientRect()
        if (!caret || !isFinite(caret.x) || !isFinite(caret.top)) {
          world.caret = null
          return
        }
        world.caret = { x: caret.x - rect.left, y: caret.top + (caret.height || 0) / 2 - rect.top }
      } catch (error) {
        world.caret = null
      }
    }

    function paint(now) {
      if (!state.world || !context) return
      if (now - state.lastCaretCheck > 140) {
        state.lastCaretCheck = now
        readCaretInto(state.world)
      }
      state.world.fade = state.fade
      state.scheme = readScheme(rootEl)
      drawWorld(context, state.world, options, state.scheme)
      state.frames += 1
    }

    function frame(timestamp) {
      state.raf = 0
      if (state.disposed) return
      if (doc.hidden || !state.visible || !state.inView) return
      var now = typeof timestamp === 'number' ? timestamp : nowMs()
      var elapsed = state.lastFrame ? Math.min(0.1, (now - state.lastFrame) / 1000) : 0.016
      state.lastFrame = now
      if (!measure()) {
        canvas.style.display = 'none'
        schedule()
        return
      }
      var target = desiredActive(now) ? 1 : 0
      state.fade = state.reduced ? target : state.fade + (target - state.fade) * (1 - Math.exp(-elapsed * 8))
      if (state.fade < 0.003 && !target) {
        state.fade = 0
        canvas.style.display = 'none'
        if (typeof context !== 'undefined' && context) context.clearRect(0, 0, canvas.width, canvas.height)
        return
      }
      canvas.style.display = 'block'
      canvas.style.opacity = String(Math.max(0.02, state.fade))
      var fps = Math.min(options.fps, (PRESETS[options.effect] && PRESETS[options.effect].fps) || options.fps)
      if (state.reduced) fps = Math.min(10, fps)
      else if (options.animated === false) fps = Math.min(4, fps)
      if (state.lastPaint && now - state.lastPaint < 1000 / fps - 1) {
        schedule()
        return
      }
      var dt = state.lastPaint ? Math.min(0.1, (now - state.lastPaint) / 1000) : 0.016
      state.lastPaint = now
      if (options.animated !== false && !state.reduced) {
        stepWorld(state.world, dt, options)
      }
      paint(now)
      schedule()
    }

    function drawNow() {
      if (state.disposed || !measure()) return
      state.fade = Math.max(state.fade, 1)
      canvas.style.display = 'block'
      paint(nowMs())
    }

    function onPointerMove(event) {
      if (!state.world) return
      var rect = canvas.getBoundingClientRect()
      state.world.pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top }
    }

    function onVisibility() {
      state.visible = doc.visibilityState !== 'hidden'
      if (state.visible) {
        state.lastFrame = 0
        state.lastPaint = 0
        schedule()
      } else {
        stop()
      }
    }

    function onMotionChange(event) {
      state.reduced = Boolean(event && event.matches)
      if (state.reduced) drawNow()
      else schedule()
    }

    function onActivityEvent() {
      state.lastActiveCheck = 0
      schedule()
    }

    if (typeof root.addEventListener === 'function') root.addEventListener('pointermove', onPointerMove, { passive: true })
    if (doc.addEventListener) {
      doc.addEventListener('visibilitychange', onVisibility)
      doc.addEventListener('focusin', onActivityEvent, true)
      doc.addEventListener('focusout', onActivityEvent, true)
      doc.addEventListener('input', onActivityEvent, true)
      doc.addEventListener('selectionchange', onActivityEvent, true)
    }
    if (root.addEventListener) root.addEventListener('resize', onActivityEvent)
    if (motionQuery && motionQuery.addEventListener) motionQuery.addEventListener('change', onMotionChange)

    var observer = null
    if (typeof root.IntersectionObserver === 'function') {
      try {
        observer = new root.IntersectionObserver(function (entries) {
          var entry = entries && entries[0]
          state.inView = entry ? entry.isIntersecting : true
          if (state.inView) schedule()
          else stop()
        }, { threshold: 0 })
        observer.observe(rootEl)
      } catch (error) {
        observer = null
      }
    }

    // First paint is synchronous so the effect is visible before the first RAF.
    measure()
    var initialActive = desiredActive(nowMs())
    state.fade = initialActive ? 1 : 0
    if (state.world && initialActive) paint(nowMs())
    schedule()

    var controller = {
      __engine: api,
      version: VERSION,
      root: rootEl,
      get disposed() {
        return state.disposed
      },
      get options() {
        return options
      },
      update: function (patch) {
        if (state.disposed) return
        var previousEffect = options.effect
        options = normalizeOptions(Object.assign({}, options, patch || {}))
        canvas.dataset.orcaAmbient = options.effect
        state.geometryKey = ''
        state.world = null
        measure()
        if (state.world) {
          state.world.fade = state.fade
          paint(nowMs())
        }
        state.lastFrame = 0
        state.lastPaint = 0
        schedule()
      },
      setActive: function (value) {
        state.enabledActive = Boolean(value)
        onActivityEvent()
      },
      pause: function () {
        state.paused = true
        stop()
      },
      resume: function () {
        if (!state.paused) return
        state.paused = false
        state.lastFrame = 0
        state.lastPaint = 0
        schedule()
      },
      setPaused: function (value) {
        if (value) controller.pause()
        else controller.resume()
      },
      setWorking: function (value) {
        state.working = Boolean(value)
        onActivityEvent()
      },
      /** Viewport coordinates from a real caret; null clears the attractor. */
      setCaret: function (clientX, clientY) {
        if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) {
          state.externalCaret = null
          return
        }
        var rect = canvas.getBoundingClientRect()
        state.externalCaret = { x: clientX - rect.left, y: clientY - rect.top }
        if (state.world) state.world.caret = { x: state.externalCaret.x, y: state.externalCaret.y }
      },
      pulse: function (strength) {
        if (state.disposed) return
        if (!state.world) measure()
        if (state.world) {
          pulseWorld(state.world, strength)
          schedule()
        }
      },
      /**
       * Deterministically advance the simulation by `seconds` and paint once.
       * Used by reduced-motion captures and screenshot tooling when the host
       * window is occluded (browsers throttle RAF to ~1 fps in that state).
       */
      advance: function (seconds) {
        if (state.disposed || !state.world) return null
        var duration = clamp(number(seconds, 1), 0, 30)
        var step = 1 / 30
        var steps = Math.max(1, Math.ceil(duration / step))
        for (var index = 0; index < steps; index += 1) stepWorld(state.world, step, options)
        if (!state.world) return null
        state.lastCaretCheck = 0
        paint(nowMs())
        return this.diagnostics()
      },
      refresh: function () {
        state.geometryKey = ''
        measure()
        schedule()
      },
      getOptions: function () {
        var copy = {}
        for (var key in options) {
          if (Object.prototype.hasOwnProperty.call(options, key)) copy[key] = options[key]
        }
        copy.params = Object.assign({}, options.params)
        return copy
      },
      diagnostics: function () {
        var stats = state.world ? worldStats(state.world) : { particles: 0, deposits: 0 }
        return {
          version: VERSION,
          attached: Boolean(state.world),
          effect: options.effect,
          active: desiredActive(nowMs()),
          paused: state.paused,
          fade: state.fade,
          visible: state.visible && state.inView && !doc.hidden,
          reducedMotion: state.reduced,
          width: state.cssW,
          height: state.cssH,
          dpr: state.dpr,
          particleCount: stats.particles,
          particleModels: stats.models || {},
          deposits: stats.deposits || 0,
          arcs: stats.arcs || 0,
          pulses: stats.pulses || 0,
          frames: state.frames,
          fps: Math.min(options.fps, (PRESETS[options.effect] && PRESETS[options.effect].fps) || options.fps),
          scheme: state.scheme,
          position: options.position,
          trigger: options.trigger,
          caret: state.world && state.world.caret ? { x: Math.round(state.world.caret.x), y: Math.round(state.world.caret.y) } : null
        }
      },
      dispose: function () {
        if (state.disposed) return
        state.disposed = true
        stop()
        if (observer) observer.disconnect()
        if (typeof root.removeEventListener === 'function') root.removeEventListener('pointermove', onPointerMove)
        if (doc.removeEventListener) {
          doc.removeEventListener('visibilitychange', onVisibility)
          doc.removeEventListener('focusin', onActivityEvent, true)
          doc.removeEventListener('focusout', onActivityEvent, true)
          doc.removeEventListener('input', onActivityEvent, true)
          doc.removeEventListener('selectionchange', onActivityEvent, true)
        }
        if (root.removeEventListener) root.removeEventListener('resize', onActivityEvent)
        if (motionQuery && motionQuery.removeEventListener) motionQuery.removeEventListener('change', onMotionChange)
        if (ownsCanvas && canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas)
        else if (context) context.clearRect(0, 0, canvas.width, canvas.height)
        state.world = null
      }
    }
    controller.destroy = controller.dispose
    return controller
  }

  function findComposer(doc) {
    if (!doc || typeof doc.querySelector !== 'function') return null
    return (
      doc.querySelector('[data-native-chat-composer-card]') ||
      doc.querySelector('.native-chat-composer-card') ||
      (readEditor(doc) && readEditor(doc).closest && readEditor(doc).closest('.native-chat-composer-card')) ||
      null
    )
  }

  /**
   * Host singleton: follows the real composer across workspace/session
   * switches and re-mounts the canvas when Orca replaces the card. The panel
   * preview never uses this path, so the two documents stay independent.
   */
  function attach(inputOptions) {
    if (typeof document === 'undefined') return null
    var existing = root.__powertoolsAmbientFx
    if (existing && existing.version === VERSION && !existing.disposed && typeof existing.update === 'function') {
      existing.update(inputOptions)
      return existing
    }
    if (existing && typeof existing.dispose === 'function') {
      try {
        existing.dispose()
      } catch (error) {
        /* already gone */
      }
    }
    var options = normalizeOptions(inputOptions)
    var inner = null
    var card = null
    var timer = 0
    var interval = 0
    var disposed = false
    var dirty = false

    function sync() {
      if (disposed) return
      var next = findComposer(document)
      if (!next) {
        if (inner) {
          inner.dispose()
          inner = null
          card = null
        }
        return
      }
      if (next !== card) {
        if (inner) inner.dispose()
        card = next
        try {
          inner = mount(card, options)
        } catch (error) {
          inner = null
        }
      } else if (inner && dirty) {
        // The discovery interval must not rebuild the field: only an actual
        // config change updates the live controller.
        dirty = false
        inner.update(options)
      }
    }

    function scheduleSync() {
      if (timer || disposed) return
      timer = root.setTimeout(function () {
        timer = 0
        sync()
      }, 80)
    }

    document.addEventListener('focusin', scheduleSync, true)
    document.addEventListener('focusout', scheduleSync, true)
    document.addEventListener('input', scheduleSync, true)
    root.addEventListener('resize', scheduleSync)
    root.addEventListener('scroll', scheduleSync, true)
    document.addEventListener('visibilitychange', scheduleSync)
    interval = root.setInterval(sync, 1500)
    sync()

    var controller = {
      version: VERSION,
      get disposed() {
        return disposed
      },
      update: function (next) {
        options = normalizeOptions(Object.assign({}, options, next || {}))
        dirty = true
        if (inner) {
          dirty = false
          inner.update(options)
        } else {
          scheduleSync()
        }
      },
      setActive: function (value) {
        if (inner) inner.setActive(value)
      },
      setWorking: function (value) {
        if (inner) inner.setWorking(value)
      },
      setCaret: function (x, y) {
        if (inner) inner.setCaret(x, y)
      },
      pulse: function (strength) {
        if (inner) inner.pulse(strength)
      },
      refresh: function () {
        scheduleSync()
        if (inner) inner.refresh()
      },
      getOptions: function () {
        return options
      },
      diagnostics: function () {
        return {
          version: VERSION,
          attached: Boolean(inner),
          card: Boolean(card),
          inner: inner ? inner.diagnostics() : null
        }
      },
      dispose: function () {
        if (disposed) return
        disposed = true
        if (timer) root.clearTimeout(timer)
        if (interval) root.clearInterval(interval)
        document.removeEventListener('focusin', scheduleSync, true)
        document.removeEventListener('focusout', scheduleSync, true)
        document.removeEventListener('input', scheduleSync, true)
        root.removeEventListener('resize', scheduleSync)
        root.removeEventListener('scroll', scheduleSync, true)
        document.removeEventListener('visibilitychange', scheduleSync)
        if (inner) inner.dispose()
        inner = null
        if (root.__powertoolsAmbientFx === controller) delete root.__powertoolsAmbientFx
      }
    }
    root.__powertoolsAmbientFx = controller
    return controller
  }

  var api = {
    version: VERSION,
    DEFAULTS: DEFAULTS,
    PRESETS: PRESETS,
    EFFECTS: EFFECTS,
    GROUPS: GROUPS,
    PARAM_DEFS: PARAM_DEFS,
    TRIGGERS: TRIGGERS,
    POSITIONS: POSITIONS,
    normalizeOptions: normalizeOptions,
    optionsFromUi: optionsFromUi,
    paramsFor: paramsFor,
    paramDefaults: paramDefaults,
    paletteFor: paletteFor,
    computeActive: computeActive,
    buildWorld: buildWorld,
    stepWorld: stepWorld,
    drawWorld: drawWorld,
    pulseWorld: pulseWorld,
    worldStats: worldStats,
    edgePoint: edgePoint,
    mount: mount,
    attach: attach
  }

  if (typeof module === 'object' && module && module.exports) module.exports = api
  root.OrcaAmbientFX = api
  if (root.window) root.window.OrcaAmbientFX = api
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this)
