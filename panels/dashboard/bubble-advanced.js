/*
 * FX for Orca — advanced user-bubble skin engine (shared classic script).
 *
 * The same file powers the dashboard preview and the CDP-injected runtime. It
 * decorates the real user-message bubble surface with four independent layers:
 *
 *   1. material  — gradient/filter base that replaces the legacy bubble tint
 *   2. decor     — the procedural SVG motif and per-skin DOM ornaments
 *   3. motion    — one shared canvas scheduler for particles and signals
 *   4. content   — untouched native message markup above the overlay
 *
 * The overlay is `pointer-events:none` + `aria-hidden`, never resizes or wraps
 * the message, and every instance is destroyed with its bubble.
 *
 * Load order: bubble-skins.js, bubble-art.js, bubble-advanced.js.
 */
;(function (global) {
  'use strict'

  const MANIFEST = global.OrcaBubbleSkinManifest
  if (!MANIFEST) throw Error('Load bubble-skins.js first')
  const ASSETS = global.OrcaAdvancedBubbleAssets || {}
  const ENGINE_VERSION = MANIFEST.engineVersion || 1
  const SKINS = MANIFEST.skins
  const DEFAULTS = MANIFEST.defaults
  const USER_BUBBLE_SELECTOR =
    '[data-native-chat-message-author="user"] [class*="bg-chat-user-surface"]'

  const MAX_CANVAS_DPR = 2
  const FPS = 45
  const LOW_POWER_FPS = 24
  const LOW_POWER_INSTANCES = 8

  const clamp = (value, min, max, fallback) => {
    const number = Number(value)
    return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback
  }
  const hexRgb = (hex) => {
    const match = /^#([0-9a-f]{6})$/i.exec(String(hex || ''))
    if (!match) return [154, 156, 255]
    const value = Number.parseInt(match[1], 16)
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
  }
  const rgba = (hex, alpha) => {
    const [r, g, b] = hexRgb(hex)
    return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha))})`
  }
  const mixHex = (hex, other, amount) => {
    const a = hexRgb(hex)
    const b = hexRgb(other)
    const t = Math.max(0, Math.min(1, amount))
    const channel = (index) => Math.round(a[index] + (b[index] - a[index]) * t)
    return `#${[0, 1, 2]
      .map((index) => channel(index).toString(16).padStart(2, '0'))
      .join('')}`
  }
  const encodeSvg = (svg) => `data:image/svg+xml,${encodeURIComponent(svg)}`

  /* ---- self-contained ornament art (whale body and one butterfly wing) --- */

  const WHALE_SVG = encodeSvg(
    '<svg xmlns="http://www.w3.org/2000/svg" width="260" height="140" viewBox="0 0 260 140">' +
      '<defs>' +
      '<linearGradient id="w" x1="0" y1="0" x2=".4" y2="1">' +
      '<stop stop-color="#e8f9ff"/><stop offset=".2" stop-color="#82d5ff"/>' +
      '<stop offset=".45" stop-color="#317ec9"/><stop offset=".75" stop-color="#5f8ce3"/>' +
      '<stop offset="1" stop-color="#d5e8ff"/></linearGradient>' +
      '<linearGradient id="b" x1="0" y1="0" x2="0" y2="1">' +
      '<stop stop-color="#5e9bdb"/><stop offset="1" stop-color="#edf4ff"/></linearGradient>' +
      '</defs>' +
      '<path d="M15 96 C42 71 43 48 78 27 C125 -2 198 -4 233 12 C249 20 245 36 226 49 C196 72 135 78 83 84 C60 89 43 99 22 112 C26 99 19 99 0 101 Q8 91 15 96Z" fill="url(#w)" stroke="#b8edff" stroke-width="1.3"/>' +
      '<path d="M70 76 C117 71 185 62 226 35 Q202 72 130 80Z" fill="url(#b)" stroke="#b9eaff" stroke-width=".7"/>' +
      '<path d="M120 70 Q98 101 62 113 Q77 90 92 76Z" fill="url(#w)" stroke="#a4e0ff"/>' +
      '<path d="M154 62 Q136 97 111 100 Q120 76 129 68Z" fill="url(#b)" stroke="#b7dfff" stroke-width=".8" opacity=".7"/>' +
      '<path d="M37 79 Q18 66 0 70 Q10 88 28 91 Q5 100 0 117 Q23 115 43 96" fill="url(#w)" stroke="#a4e0ff" stroke-width=".8"/>' +
      '<path d="M90 75 Q112 64 132 60 M102 74.3 Q124 63.4 142 60.4 M114 73.6 Q135 63.2 152 60.8 M126 72.9 Q145 63.4 162 61.2" stroke="#b8eaff" stroke-width=".55" opacity=".44" fill="none"/>' +
      '<circle cx="218" cy="28" r="2.3" fill="#102749"/><circle cx="218.5" cy="27.6" r=".7" fill="#fff"/>' +
      '<path d="M228 40 Q235 37 240 32" stroke="#c1eaff" stroke-width=".7" fill="none"/>' +
      '</svg>'
  )

  const WING_SVG = encodeSvg(
    '<svg xmlns="http://www.w3.org/2000/svg" width="56" height="68" viewBox="-45 -36 48 70">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop stop-color="#fff0ff"/><stop offset=".3" stop-color="#eda8ff"/>' +
      '<stop offset=".68" stop-color="#8d6be8"/><stop offset="1" stop-color="#3a2a6e"/>' +
      '</linearGradient></defs>' +
      '<path d="M0 0 C-4 -22 -33 -32 -38 -22 C-41 -7 -20 3 -4 5 C-31 1 -30 23 -19 22 Q-7 20 0 0Z" fill="url(#g)" stroke="#f7d4ff" stroke-width=".9"/>' +
      '<path d="M0 0 L-28 -20 M0 0 L-32 -9 M0 0 L-20 16" stroke="#efd7ff" stroke-width=".6" opacity=".75" fill="none"/>' +
      '</svg>'
  )

  /* ---- configuration ---------------------------------------------------- */

  function sanitizeParams(raw) {
    const source = raw && typeof raw === 'object' ? raw : {}
    const clean = {}
    for (const id of Object.keys(SKINS)) {
      const definition = SKINS[id]
      const values = source[id] && typeof source[id] === 'object' ? source[id] : {}
      const entry = {}
      for (const param of definition.params) {
        entry[param.key] = clamp(values[param.key], param.min, param.max, param.default)
      }
      clean[id] = entry
    }
    return clean
  }

  function normalizeConfig(raw) {
    const source = raw && typeof raw === 'object' ? raw : {}
    const skin =
      source.skin === 'off' || !Object.prototype.hasOwnProperty.call(SKINS, source.skin)
        ? 'off'
        : source.skin
    return {
      skin,
      intensity: clamp(source.intensity, 0, 1, DEFAULTS.intensity),
      opacity: clamp(source.opacity, 0, 1, DEFAULTS.opacity),
      glow: clamp(source.glow, 0, 1, DEFAULTS.glow),
      speed: clamp(source.speed, 0.1, 4, DEFAULTS.speed),
      overflow: source.overflow === true,
      animated: source.animated !== false,
      border: source.border !== false,
      theme: source.theme === 'light' || source.theme === 'dark' ? source.theme : 'auto',
      params: sanitizeParams(source.params)
    }
  }

  function skinParam(config, skin, key) {
    const definition = SKINS[skin]
    const param = definition.params.find((item) => item.key === key)
    const values = config.params[skin] || {}
    return clamp(values[key], param ? param.min : 0, param ? param.max : 1, param ? param.default : 0)
  }

  /* ---- shared scheduler ------------------------------------------------- */

  const active = new Set()
  let frameId = 0
  let motionQuery = null
  let motionReduced = false

  function queryMotion() {
    if (motionQuery || typeof global.matchMedia !== 'function') return
    try {
      motionQuery = global.matchMedia('(prefers-reduced-motion: reduce)')
      motionReduced = motionQuery.matches === true
      const listener = (event) => {
        motionReduced = event.matches === true
        restart()
      }
      if (motionQuery.addEventListener) motionQuery.addEventListener('change', listener)
      else if (motionQuery.addListener) motionQuery.addListener(listener)
    } catch {
      motionReduced = false
    }
  }

  function frameBudget() {
    return active.size > LOW_POWER_INSTANCES ? 1000 / LOW_POWER_FPS : 1000 / FPS
  }

  function tick() {
    frameId = 0
    if (global.document && global.document.hidden === true) return
    const now = typeof global.performance?.now === 'function' ? global.performance.now() : Date.now()
    let wantsMore = false
    for (const instance of active) {
      if (instance.pump(now)) wantsMore = true
    }
    if (wantsMore) schedule()
  }

  function schedule() {
    if (frameId || typeof global.requestAnimationFrame !== 'function') return
    frameId = global.requestAnimationFrame(tick)
  }

  function restart() {
    if (frameId && typeof global.cancelAnimationFrame === 'function') {
      global.cancelAnimationFrame(frameId)
    }
    frameId = 0
    if (global.document && global.document.hidden === true) return
    for (const instance of active) instance.invalidate()
    if (active.size) schedule()
  }

  function register(instance) {
    active.add(instance)
    queryMotion()
    schedule()
  }

  function unregister(instance) {
    active.delete(instance)
  }

  if (global.document && global.document.addEventListener) {
    global.document.addEventListener('visibilitychange', () => {
      if (global.document.hidden !== true) restart()
    })
  }
  queryMotion()

  /* ---- DOM helpers ------------------------------------------------------ */

  function make(tag, className) {
    const node = global.document.createElement(tag)
    if (className) node.className = className
    return node
  }

  function append(parent) {
    for (let index = 1; index < arguments.length; index += 1) {
      const child = arguments[index]
      if (child) parent.appendChild(child)
    }
    return parent
  }

  function setVars(node, vars) {
    for (const key of Object.keys(vars)) {
      if (node.style && typeof node.style.setProperty === 'function') {
        node.style.setProperty(key, String(vars[key]))
      } else if (node.style) {
        node.style[key] = vars[key]
      }
    }
  }

  function hashText(text) {
    let hash = 2166136261
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index)
      hash = Math.imul(hash, 16777619)
    }
    return hash >>> 0
  }

  function random(seed) {
    let state = seed >>> 0
    return () => {
      state += 0x6d2b79f5
      let value = state
      value = Math.imul(value ^ (value >>> 15), value | 1)
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296
    }
  }

  const MATRIX_GLYPHS = '01アイウエオカキクケコサシスセソタチツテトナニヌネノ'
  const RUNE_GLYPHS = 'ᚠᚢᚦᚱᚲᚷᚹᛟ◇⊕✦△✧'

  function particleCount(skin, density, lowPower) {
    const definition = SKINS[skin]
    const base = {
      whale: 62, blackhole: 80, nebula: 55, galaxy: 70,
      quantum: 34, pulse: 28, reactor: 30, lattice: 34,
      iridescent: 36, gel: 26, mercury: 26, ink: 40,
      sakura: 48, maple: 34, rain: 56, frost: 46,
      grid: 26, matrix: 44, holo: 30, neural: 30,
      magic: 34, butterfly: 36, rune: 34, crystal: 40
    }[definition ? definition.kind : 'whale'] || 36
    const scale = density === undefined ? 1 : Math.max(0.15, density / 60)
    return Math.max(8, Math.round(base * scale * (lowPower ? 0.55 : 1)))
  }

  /* ---- per-instance renderer ------------------------------------------- */

  let nextId = 1

  function Instance(root, config, manager) {
    this.id = nextId++
    this.root = root
    this.manager = manager
    this.config = normalizeConfig(config)
    this.dead = false
    this.visible = true
    this.skin = ''
    this.ctx = null
    this.width = 0
    this.height = 0
    this.dpr = 1
    this.parts = []
    this.neural = null
    this.clock = 0
    this.lastPump = 0
    this.lastRect = { width: 0, height: 0 }
    this.frameCounter = 0
    this.reduced = false
    this.theme = 'dark'
    this.seed = random(hashText(config.skin + ':' + this.id))

    this.previous = {
      position: root.style ? root.style.position : '',
      attrs: {}
    }
    for (const attr of [
      'data-ptb',
      'data-ptb-skin',
      'data-ptb-theme',
      'data-ptb-group',
      'data-ptb-motion',
      'data-ptb-visible',
      'data-ptb-border',
      'data-ptb-overflow'
    ]) {
      this.previous.attrs[attr] = typeof root.getAttribute === 'function' ? root.getAttribute(attr) : null
    }
    try {
      const computed = global.getComputedStyle ? global.getComputedStyle(root) : null
      if (computed && computed.position === 'static' && root.style) root.style.position = 'relative'
    } catch {
      if (root.style && !root.style.position) root.style.position = 'relative'
    }

    this.art = make('span', 'ptb-art')
    this.art.setAttribute('aria-hidden', 'true')
    this.material = make('span', 'ptb-material')
    this.decor = make('span', 'ptb-decor')
    this.motif = make('span', 'ptb-motif')
    this.ornaments = make('span', 'ptb-ornaments')
    this.canvas = make('canvas', 'ptb-canvas')
    this.canvas.setAttribute('aria-hidden', 'true')
    this.scrim = make('span', 'ptb-scrim')
    this.edge = make('span', 'ptb-edge')
    append(this.decor, this.motif)
    append(this.art, this.material, this.decor, this.ornaments, this.scrim, this.canvas, this.edge)
    if (typeof root.insertBefore === 'function' && root.firstChild) {
      root.insertBefore(this.art, root.firstChild)
    } else {
      root.appendChild(this.art)
    }
    if (root.setAttribute) root.setAttribute('data-ptb', '')

    this.observe()
    this.apply(this.config)
  }

  Instance.prototype.observe = function observe() {
    const target = this.root
    if (typeof global.IntersectionObserver === 'function') {
      try {
        this.intersection = new global.IntersectionObserver(
          (entries) => {
            const entry = entries && entries[0]
            if (!entry) return
            this.visible = entry.isIntersecting !== false
            this.setVisibleAttribute()
            if (this.visible) {
              this.invalidate()
              schedule()
            }
          },
          { rootMargin: '80px' }
        )
        this.intersection.observe(target)
      } catch {
        this.intersection = null
      }
    }
    if (typeof global.ResizeObserver === 'function') {
      try {
        this.resizeObserver = new global.ResizeObserver(() => this.resize())
        this.resizeObserver.observe(target)
      } catch {
        this.resizeObserver = null
      }
    }
  }

  Instance.prototype.setVisibleAttribute = function setVisibleAttribute() {
    if (this.root.setAttribute) {
      this.root.setAttribute('data-ptb-visible', this.visible ? 'true' : 'false')
    }
  }

  Instance.prototype.resolveTheme = function resolveTheme() {
    if (this.config.theme === 'light' || this.config.theme === 'dark') return this.config.theme
    let rgb = [230, 230, 230]
    try {
      const computed = global.getComputedStyle ? global.getComputedStyle(this.root) : null
      const match = computed && computed.color ? String(computed.color).match(/[\d.]+/g) : null
      if (match && match.length >= 3) rgb = match.slice(0, 3).map(Number)
    } catch {
      /* keep the dark default */
    }
    const luminance = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
    return luminance < 135 ? 'light' : 'dark'
  }

  Instance.prototype.apply = function apply(config) {
    if (this.dead) return
    queryMotion()
    this.config = normalizeConfig(config)
    const skin = this.config.skin
    const definition = SKINS[skin]
    if (!definition) {
      this.teardownArt()
      return
    }
    // A skin can be switched off and back on; mounting the instance with
    // `off` detaches the overlay, so re-attach it before painting again.
    if (!this.art.parentNode) {
      if (typeof this.root.insertBefore === 'function' && this.root.firstChild) {
        this.root.insertBefore(this.art, this.root.firstChild)
      } else {
        this.root.appendChild(this.art)
      }
      if (this.root.setAttribute) this.root.setAttribute('data-ptb', '')
    }
    this.theme = this.resolveTheme()
    this.reduced = motionReduced
    const edge = definition.edge
    const accent = mixHex(definition.edge, '#ffffff', this.theme === 'light' ? 0.5 : 0.18)
    const secondary = mixHex(definition.edge, '#7c3aed', 0.35)
    const speed = this.config.speed
    const duration = 12 / speed

    setVars(this.art, {
      '--ptb-base': definition.base,
      '--ptb-edge': definition.edge,
      '--ptb-accent': accent,
      '--ptb-secondary': secondary,
      '--ptb-intensity': this.config.intensity,
      '--ptb-opacity': this.config.opacity,
      '--ptb-glow': this.config.glow,
      '--ptb-duration': `${duration}s`,
      '--ptb-image': ASSETS[skin] ? `url("${ASSETS[skin]}")` : 'none',
      '--ptb-whale-image': `url("${WHALE_SVG}")`,
      '--ptb-wing-image': `url("${WING_SVG}")`,
      '--ptb-whale-duration': `${Math.max(4, 22 / (speed * skinParam(this.config, skin, 'swimSpeed')))}s`,
      '--ptb-fly-duration': `${Math.max(4, 16 / (speed * Math.max(0.2, skinParam(this.config, skin, 'flapSpeed'))))}s`,
      '--ptb-flap-duration': `${Math.max(0.18, 1.1 / (speed * Math.max(0.2, skinParam(this.config, skin, 'flapSpeed'))))}s`,
      '--ptb-wing-scale': skinParam(this.config, skin, 'wingSize') / 100,
      '--ptb-ring-duration': `${Math.max(2, 18 / (speed * Math.max(0.1, skinParam(this.config, skin, 'ringSpeed'))))}s`,
      '--ptb-disk-duration': `${Math.max(1.5, 9 / (speed * Math.max(0.1, skinParam(this.config, skin, 'diskSpeed'))))}s`,
      '--ptb-scan-duration': `${Math.max(1.2, 5 / (speed * Math.max(0.1, skinParam(this.config, skin, 'scanSpeed'))))}s`,
      '--ptb-sigil-duration': `${Math.max(4, 20 / (speed * Math.max(0.1, skinParam(this.config, skin, 'sigilSpeed'))))}s`,
      '--ptb-gel-duration': `${Math.max(2, 7 / (speed * Math.max(0.15, skinParam(this.config, skin, 'wobble') / 55 + 0.35)))}s`,
      '--ptb-mercury-duration': `${Math.max(2.4, 8 / (speed * Math.max(0.2, skinParam(this.config, skin, 'flow') / 60 + 0.3)))}s`,
      '--ptb-pulse-duration': `${Math.max(0.7, 3 / (speed * Math.max(0.1, skinParam(this.config, skin, 'pulseRate'))))}s`,
      '--ptb-ink-duration': `${Math.max(3, 14 / (speed * Math.max(0.1, skinParam(this.config, skin, 'inkSpeed'))))}s`,
      '--ptb-drift-duration': `${Math.max(3, 15 / (speed * Math.max(0.1, skinParam(this.config, skin, 'driftSpeed') || 1)))}s`,
      '--ptb-grow-duration': `${Math.max(2, 8 / (speed * Math.max(0.1, skinParam(this.config, skin, 'growSpeed') || 1)))}s`,
      '--ptb-refraction': skinParam(this.config, skin, 'refraction') / 100,
      '--ptb-shimmer': skinParam(this.config, skin, 'shimmer') / 100,
      '--ptb-lensing': skinParam(this.config, skin, 'lensing') / 100,
      '--ptb-amplitude': skinParam(this.config, skin, 'amplitude') / 100,
      '--ptb-wobble': skinParam(this.config, skin, 'wobble') / 100,
      '--ptb-metalness': skinParam(this.config, skin, 'metalness') / 100,
      '--ptb-bloom': skinParam(this.config, skin, 'bloom') / 100,
      '--ptb-hue': skinParam(this.config, skin, 'hueShift') / 100,
      '--ptb-facet': skinParam(this.config, skin, 'facet') / 100,
      '--ptb-density': skinParam(this.config, skin, 'density') / 100
    })

    if (this.root.setAttribute) {
      this.root.setAttribute('data-ptb-theme', this.theme)
      this.root.setAttribute('data-ptb-group', definition.group)
      this.root.setAttribute('data-ptb-motion', this.config.animated && !this.reduced ? 'on' : 'off')
      this.root.setAttribute('data-ptb-border', this.config.border ? 'true' : 'false')
      this.root.setAttribute('data-ptb-overflow', this.config.overflow ? 'true' : 'false')
    }
    this.setVisibleAttribute()

    if (skin !== this.skin) this.buildSkin(skin)
    this.resize(true)
    this.invalidate()
    if (this.wantsFrames()) {
      register(this)
      schedule()
    }
  }

  Instance.prototype.teardownArt = function teardownArt() {
    if (this.art && this.art.parentNode) this.art.parentNode.removeChild(this.art)
    unregister(this)
  }

  Instance.prototype.clear = function clear(parent) {
    if (!parent) return
    while (parent.firstChild) parent.removeChild(parent.firstChild)
  }

  Instance.prototype.buildSkin = function buildSkin(skin) {
    this.skin = skin
    this.parts = []
    this.neural = null
    this.clear(this.ornaments)
    if (this.art.setAttribute) this.art.setAttribute('data-ptb-skin', skin)
    if (this.root.setAttribute) this.root.setAttribute('data-ptb-skin', skin)
    const definition = SKINS[skin]
    if (!definition) return
    const kind = definition.kind

    if (kind === 'whale') {
      this.whale = make('span', 'ptb-whale')
      append(this.ornaments, this.whale)
    } else if (kind === 'butterfly') {
      this.flight = make('span', 'ptb-flight')
      this.wings = make('span', 'ptb-wings')
      this.wingLeft = make('span', 'ptb-wing ptb-wing-left')
      this.wingRight = make('span', 'ptb-wing ptb-wing-right')
      this.butterflyBody = make('span', 'ptb-butterfly-body')
      append(this.wings, this.wingLeft, this.wingRight, this.butterflyBody)
      append(this.flight, this.wings)
      append(this.ornaments, this.flight)
    } else if (kind === 'blackhole') {
      this.hole = make('span', 'ptb-hole')
      append(
        this.hole,
        make('span', 'ptb-hole-disk'),
        make('span', 'ptb-hole-lens'),
        make('span', 'ptb-hole-core')
      )
      append(this.ornaments, this.hole)
    } else if (kind === 'quantum' || kind === 'crystal') {
      this.crystal = make('span', 'ptb-crystals')
      for (const suffix of ['a', 'b', 'c']) {
        append(this.crystal, make('span', `ptb-crystal ptb-crystal-${suffix}`))
      }
      append(this.crystal, make('span', 'ptb-sheen'))
      append(this.ornaments, this.crystal)
    } else if (kind === 'reactor') {
      this.rings = make('span', 'ptb-rings')
      append(
        this.rings,
        make('span', 'ptb-ring ptb-ring-a'),
        make('span', 'ptb-ring ptb-ring-b'),
        make('span', 'ptb-ring ptb-ring-c'),
        make('span', 'ptb-core')
      )
      append(this.ornaments, this.rings)
    } else if (kind === 'gel' || kind === 'mercury') {
      this.blobs = make('span', `ptb-blobs ptb-blobs-${kind}`)
      for (const suffix of ['a', 'b', 'c']) {
        append(this.blobs, make('span', `ptb-blob ptb-blob-${suffix}`))
      }
      append(this.ornaments, this.blobs)
    } else if (kind === 'holo') {
      this.holo = make('span', 'ptb-holo')
      this.holoRings = make('span', 'ptb-holo-rings')
      append(this.holo, this.holoRings, make('span', 'ptb-holo-screen'), make('span', 'ptb-holo-scan'))
      append(this.ornaments, this.holo)
      this.buildHoloRings()
    } else if (kind === 'sigil') {
      this.sigil = make('span', 'ptb-sigil')
      append(
        this.sigil,
        make('span', 'ptb-sigil-ring ptb-sigil-ring-a'),
        make('span', 'ptb-sigil-ring ptb-sigil-ring-b'),
        make('span', 'ptb-sigil-core')
      )
      append(this.ornaments, this.sigil)
    } else if (kind === 'lattice') {
      this.shards = make('span', 'ptb-shards')
      for (const suffix of ['a', 'b', 'c', 'd']) {
        append(this.shards, make('span', `ptb-shard ptb-shard-${suffix}`))
      }
      append(this.ornaments, this.shards)
    } else if (kind === 'pulse') {
      this.waves = make('span', 'ptb-waves')
      append(this.ornaments, this.waves)
    } else if (kind === 'grid') {
      this.grid = make('span', 'ptb-grid-plane')
      append(this.ornaments, this.grid)
    } else if (kind === 'iridescent' || kind === 'ink' || kind === 'nebula') {
      this.fluid = make('span', `ptb-fluid ptb-fluid-${kind}`)
      append(
        this.fluid,
        make('span', 'ptb-fluid-layer ptb-fluid-a'),
        make('span', 'ptb-fluid-layer ptb-fluid-b')
      )
      append(this.ornaments, this.fluid)
    }

    this.seed = random(hashText(skin + ':' + this.id))
    this.parts = this.createParticles(kind)
    this.neural = kind === 'neural' ? this.createNeural() : null
    this.resize(true)
  }

  Instance.prototype.buildHoloRings = function buildHoloRings() {
    if (!this.holoRings) return
    this.clear(this.holoRings)
    const count = Math.round(skinParam(this.config, this.skin || 'holo', 'layers'))
    for (let index = 0; index < Math.max(2, Math.min(8, count)); index += 1) {
      const ring = make('span', 'ptb-holo-ring')
      ring.style.setProperty('--ptb-ring-index', String(index))
      append(this.holoRings, ring)
    }
  }

  Instance.prototype.createParticles = function createParticles(kind) {
    const densityKey = {
      whale: 'dust', galaxy: 'starDensity', nebula: 'density',
      sakura: 'petalDensity', maple: 'leafDensity', rain: 'dropDensity',
      frost: 'flakeDensity', matrix: 'glyphDensity', neural: 'nodeDensity',
      magic: 'runeDensity', rune: 'runeDensity', crystal: 'shardDensity'
    }[kind]
    const density = densityKey ? skinParam(this.config, this.skin, densityKey) : 60
    const count = particleCount(this.skin, density, this.manager ? this.manager.lowPower : false)
    const randomValue = this.seed
    const parts = []
    for (let index = 0; index < count; index += 1) {
      parts.push({
        x: randomValue(),
        y: randomValue(),
        radius: 0.5 + randomValue() * 2.4,
        speed: 0.4 + randomValue() * 1.6,
        phase: randomValue() * Math.PI * 2,
        drift: (randomValue() - 0.5) * 0.6,
        angle: randomValue() * Math.PI * 2,
        radiusRatio: 0.28 + randomValue() * 0.7,
        size: 0.5 + randomValue() * 1.8,
        glyph: MATRIX_GLYPHS[Math.floor(randomValue() * MATRIX_GLYPHS.length)],
        rune: RUNE_GLYPHS[Math.floor(randomValue() * RUNE_GLYPHS.length)]
      })
    }
    return parts
  }

  Instance.prototype.createNeural = function createNeural() {
    const nodes = this.parts.map((part) => ({
      x: 0.18 + part.x * 0.78,
      y: 0.08 + part.y * 0.84,
      vx: (part.drift || 0) * 0.0006,
      vy: (part.phase % 1) * 0.0006,
      radius: 1 + part.radius * 0.7
    }))
    const edges = []
    for (let a = 0; a < nodes.length; a += 1) {
      for (let b = a + 1; b < nodes.length; b += 1) {
        const dx = nodes[a].x - nodes[b].x
        const dy = nodes[a].y - nodes[b].y
        if (Math.hypot(dx, dy) < 0.16) edges.push({ a, b, phase: (a * 7 + b * 13) % 100 / 100 })
      }
    }
    return { nodes, edges }
  }

  Instance.prototype.wantsFrames = function wantsFrames() {
    return (
      !this.dead &&
      this.visible &&
      this.config.skin !== 'off' &&
      this.config.animated &&
      !motionReduced &&
      Boolean(this.ctx)
    )
  }

  Instance.prototype.invalidate = function invalidate() {
    this.lastPump = 0
  }

  Instance.prototype.resize = function resize(force) {
    if (!this.canvas || !this.root) return
    const rect =
      typeof this.root.getBoundingClientRect === 'function'
        ? this.root.getBoundingClientRect()
        : { width: 0, height: 0 }
    const width = Math.max(0, Math.round(rect.width || 0))
    const height = Math.max(0, Math.round(rect.height || 0))
    if (!width || !height) return
    if (
      !force &&
      width === this.lastRect.width &&
      height === this.lastRect.height &&
      this.ctx
    ) {
      return
    }
    this.lastRect = { width, height }
    this.width = width
    this.height = height
    this.dpr = Math.min(
      MAX_CANVAS_DPR,
      global.devicePixelRatio > 0 ? global.devicePixelRatio : 1
    )
    this.canvas.width = Math.round(width * this.dpr)
    this.canvas.height = Math.round(height * this.dpr)
    this.canvas.style.width = `${width}px`
    this.canvas.style.height = `${height}px`
    try {
      this.ctx = this.canvas.getContext('2d')
    } catch {
      this.ctx = null
    }
    if (this.ctx) {
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
      this.draw(0)
    }
  }

  Instance.prototype.pump = function pump(now) {
    if (this.dead) return false
    if (!this.wantsFrames()) return false
    this.frameCounter += 1
    if (this.frameCounter % 30 === 0) {
      const rect = this.root.getBoundingClientRect
        ? this.root.getBoundingClientRect()
        : null
      if (rect && (Math.round(rect.width) !== this.width || Math.round(rect.height) !== this.height)) {
        this.resize()
      }
    }
    const interval = frameBudget()
    if (now - this.lastPump < interval) return true
    const delta = this.lastPump ? Math.min(80, now - this.lastPump) : 16
    this.lastPump = now
    this.clock += (delta / 1000) * this.config.speed
    this.draw(this.clock)
    return true
  }

  Instance.prototype.draw = function draw(time) {
    const ctx = this.ctx
    if (!ctx || !this.width || !this.height) return
    const width = this.width
    const height = this.height
    const definition = SKINS[this.skin]
    if (!definition) {
      ctx.clearRect(0, 0, width, height)
      return
    }
    ctx.clearRect(0, 0, width, height)
    const edge = definition.edge
    const intensity = this.config.intensity
    const lowPower = this.manager ? this.manager.lowPower : false
    const kind = definition.kind
    const ctxState = {
      ctx,
      width,
      height,
      time,
      edge,
      intensity,
      lowPower,
      parts: this.parts,
      neural: this.neural,
      config: this.config,
      skin: this.skin,
      param: (key, fallback) => {
        const value = skinParam(this.config, this.skin, key)
        return Number.isFinite(value) ? value : fallback
      }
    }
    const painter = PAINTERS[kind] || PAINTERS.generic
    try {
      painter(ctxState)
    } catch {
      /* a single failed frame must never break the message */
    }
  }

  Instance.prototype.destroy = function destroy() {
    if (this.dead) return
    this.dead = true
    unregister(this)
    try {
      this.intersection?.disconnect?.()
      this.resizeObserver?.disconnect?.()
    } catch {
      /* ignore */
    }
    if (this.art && this.art.parentNode) this.art.parentNode.removeChild(this.art)
    if (this.root) {
      for (const attr of Object.keys(this.previous.attrs)) {
        const value = this.previous.attrs[attr]
        if (value === null || value === undefined) this.root.removeAttribute(attr)
        else this.root.setAttribute(attr, value)
      }
      if (this.previous.position === '' && this.root.style.position === 'relative') {
        this.root.style.position = ''
      }
    }
    this.ctx = null
    try {
      mounted.delete(this.root)
    } catch {
      /* ignore */
    }
  }

  Instance.prototype.update = function update(patch) {
    if (this.dead) return
    const previousSkin = this.skin
    const previous = this.config
    this.config = normalizeConfig({ ...previous, ...patch, params: patch?.params ?? previous.params })
    if (this.config.skin !== previousSkin) {
      this.buildSkin(this.config.skin)
    } else if (this.skin === 'holo') {
      this.buildHoloRings()
    }
    this.apply(this.config)
  }

  /* ---- canvas painters -------------------------------------------------- */

  const PAINTERS = {}

  function drawDust(state, options = {}) {
    const { ctx, width, height, time, edge, intensity, parts } = state
    const count = options.count || parts.length
    for (let index = 0; index < count; index += 1) {
      const part = parts[index % parts.length]
      const fall = options.fall || 0
      const drift = options.drift || 0.14
      const x = (part.x * width + Math.sin(time * 0.4 + part.phase) * width * drift +
        time * drift * 10 * part.drift) % (width + 20) - 10
      const yBase = (part.y + time * fall * part.speed * 0.02) % 1
      const y = yBase * height
      const alpha = (0.18 + 0.58 * Math.abs(Math.sin(time * 0.7 + part.phase))) * intensity
      ctx.globalAlpha = alpha
      ctx.fillStyle = index % 9 === 0 ? '#ffffff' : edge
      ctx.beginPath()
      ctx.arc(x < 0 ? x + width : x, y, part.radius * (options.scale || 1), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  PAINTERS.generic = function generic(state) {
    drawDust(state)
  }

  PAINTERS.whale = function whale(state) {
    const { ctx, width, height, time, edge, intensity, parts } = state
    drawDust(state, { drift: 0.1, scale: 0.85 })
    for (let index = 0; index < parts.length; index += 3) {
      const part = parts[index]
      const y = height - ((time * 9 * part.speed + part.y * height * 3) % (height * 1.15))
      const x = part.x * width + Math.sin(time * 0.6 + part.phase) * 12
      ctx.globalAlpha = 0.35 * intensity
      ctx.strokeStyle = rgba(edge, 0.8)
      ctx.lineWidth = 0.8
      ctx.beginPath()
      ctx.arc(x, y, part.radius * 2.2, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  PAINTERS.blackhole = function blackhole(state) {
    const { ctx, width, height, time, intensity, parts } = state
    const cx = width * 0.78
    const cy = height * 0.5
    const reach = Math.min(width * 0.42, height * 0.95)
    for (let index = 0; index < parts.length; index += 1) {
      const part = parts[index]
      const orbit = part.radiusRatio * reach
      const spin = time * (0.35 + part.speed * 0.5)
      const angle = part.angle + spin
      const pull = ((time * (6 + part.speed * 9) + part.phase * 40) % (orbit + 24)) / (orbit + 24)
      const radius = Math.max(10, orbit * (1 - pull))
      const x = cx + Math.cos(angle) * radius
      const y = cy + Math.sin(angle) * radius * 0.45
      const alpha = (0.15 + (1 - pull) * 0.55) * intensity
      ctx.globalAlpha = alpha
      ctx.strokeStyle = index % 3 === 0 ? '#ffe1a0' : rgba('#ff9e60', 0.85)
      ctx.lineWidth = 0.6 + part.radius * 0.35
      ctx.beginPath()
      ctx.moveTo(cx + Math.cos(angle - 0.22) * radius, cy + Math.sin(angle - 0.22) * radius * 0.45)
      ctx.lineTo(x, y)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  PAINTERS.nebula = function nebula(state) {
    drawDust(state, { drift: 0.22, scale: 1.15 })
  }

  PAINTERS.galaxy = function galaxy(state) {
    drawDust(state, { drift: 0.08, scale: 1.4 })
  }

  PAINTERS.quantum = function quantum(state) {
    const { ctx, width, height, time, edge, intensity, parts } = state
    for (let index = 0; index < parts.length; index += 1) {
      const part = parts[index]
      const x = (part.x * width + time * 8 * part.speed) % width
      const y = part.y * height + Math.sin(time * 0.8 + part.phase) * 8
      const twinkle = 0.2 + 0.6 * Math.abs(Math.sin(time * 1.4 + part.phase))
      ctx.globalAlpha = twinkle * intensity
      ctx.fillStyle = index % 4 === 0 ? '#ffffff' : edge
      ctx.beginPath()
      ctx.moveTo(x, y - part.radius * 2)
      ctx.lineTo(x + part.radius, y)
      ctx.lineTo(x, y + part.radius * 2)
      ctx.lineTo(x - part.radius, y)
      ctx.closePath()
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  PAINTERS.pulse = function pulse(state) {
    const { ctx, width, height, time, edge, intensity, param } = state
    const amplitude = height * 0.16 * Math.max(0.15, param('amplitude', 56) / 100)
    for (let layer = 0; layer < 4; layer += 1) {
      ctx.globalAlpha = (0.38 - layer * 0.07) * intensity
      ctx.strokeStyle = layer % 2 === 0 ? edge : '#e5efff'
      ctx.lineWidth = 1.3
      ctx.beginPath()
      for (let x = 0; x <= width; x += 5) {
        const progress = x / width
        const wave =
          Math.sin(progress * 7 + time * (1.3 + layer * 0.4) + layer) * amplitude * progress
        const y = height * 0.54 + wave + layer * 4 - 6
        if (x === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  PAINTERS.reactor = PAINTERS.pulse

  PAINTERS.lattice = function lattice(state) {
    const { ctx, width, height, time, edge, intensity, parts } = state
    const cx = width * 0.79
    const cy = height * 0.5
    ctx.globalAlpha = 0.5 * intensity
    for (let index = 0; index < 7; index += 1) {
      const angle = index * 0.9 + time * 0.15
      const reach = Math.min(width, height) * (0.18 + (index % 3) * 0.07)
      ctx.strokeStyle = rgba(edge, 0.7)
      ctx.lineWidth = 0.7
      ctx.beginPath()
      ctx.moveTo(cx, cy)
      const x = cx + Math.cos(angle) * reach
      const y = cy + Math.sin(angle) * reach * 0.72
      ctx.lineTo(x, y)
      ctx.stroke()
      if (parts[index]) {
        ctx.fillStyle = '#e5f8ff'
        ctx.beginPath()
        ctx.arc(x, y, 1.4 + parts[index].radius * 0.4, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1
  }

  PAINTERS.iridescent = function iridescent(state) {
    drawDust(state, { drift: 0.24, scale: 0.8 })
  }

  PAINTERS.gel = function gel(state) {
    const { ctx, width, height, time, edge, intensity, parts } = state
    for (let index = 0; index < Math.min(parts.length, 18); index += 1) {
      const part = parts[index]
      const x = (part.x * width + Math.sin(time * 0.5 + part.phase) * 20) % width
      const y = height - ((time * 12 * part.speed + part.y * height) % (height + 20))
      ctx.globalAlpha = 0.22 * intensity
      ctx.strokeStyle = rgba(edge, 0.8)
      ctx.lineWidth = 0.7
      ctx.beginPath()
      ctx.arc(x, y, part.radius * 2.4, Math.PI * 0.15, Math.PI * 0.85)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  PAINTERS.mercury = function mercury(state) {
    drawDust(state, { drift: 0.16, scale: 1.3 })
  }

  PAINTERS.ink = function ink(state) {
    drawDust(state, { drift: 0.3, scale: 1.7 })
  }

  PAINTERS.sakura = function sakura(state) {
    const { ctx, width, height, time, edge, intensity, parts, param } = state
    const speed = Math.max(0.2, param('fallSpeed', 1))
    for (let index = 0; index < parts.length; index += 1) {
      const part = parts[index]
      const cycle = (part.y + (time * speed * 0.035 * part.speed)) % 1
      const x = (part.x * width + Math.sin(time * 0.8 + part.phase) * 18) % width
      const y = cycle * height
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(time * 0.7 * part.speed + part.phase)
      ctx.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(time + part.phase))
      ctx.fillStyle = index % 5 === 0 ? '#ffe6f2' : edge
      ctx.beginPath()
      ctx.ellipse(0, 0, part.radius * 2.1, part.radius * 1.1, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  PAINTERS.maple = function maple(state) {
    const { ctx, width, height, time, edge, intensity, parts, param } = state
    const speed = Math.max(0.2, param('windSpeed', 1.1))
    for (let index = 0; index < parts.length; index += 1) {
      const part = parts[index]
      const cycle = (part.y + (time * speed * 0.03 * part.speed)) % 1
      const x = (part.x * width + Math.sin(time * 0.6 + part.phase) * 22) % width
      const y = cycle * height
      const size = part.radius * 2.4
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(Math.sin(time * 0.8 + part.phase) * 0.9)
      ctx.globalAlpha = 0.34 * intensity
      ctx.fillStyle = index % 4 === 0 ? '#ffd7a0' : edge
      ctx.beginPath()
      ctx.moveTo(0, size)
      ctx.lineTo(-size * 0.7, -size * 0.2)
      ctx.lineTo(-size * 0.2, -size * 0.1)
      ctx.lineTo(0, -size)
      ctx.lineTo(size * 0.2, -size * 0.1)
      ctx.lineTo(size * 0.7, -size * 0.2)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  PAINTERS.rain = function rain(state) {
    const { ctx, width, height, time, edge, intensity, parts, param } = state
    const speed = Math.max(0.3, param('rainSpeed', 1.2))
    for (let index = 0; index < parts.length; index += 1) {
      const part = parts[index]
      const xBase = (part.x * width + time * 6 * part.drift) % (width + 20)
      const y = (part.y * height + time * speed * 90 * part.speed) % (height + 30) - 15
      const length = 6 + part.radius * 4
      ctx.globalAlpha = 0.24 * intensity
      ctx.strokeStyle = index % 7 === 0 ? '#eaffff' : edge
      ctx.lineWidth = 0.7
      ctx.beginPath()
      ctx.moveTo(xBase, y)
      ctx.lineTo(xBase - 1.4, y + length)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  PAINTERS.frost = function frost(state) {
    const { ctx, width, height, time, edge, intensity, parts, param } = state
    const speed = Math.max(0.2, param('snowSpeed', 0.8))
    for (let index = 0; index < parts.length; index += 1) {
      const part = parts[index]
      const x = (part.x * width + Math.sin(time * 0.5 + part.phase) * 22 + time * 4) % width
      const y = (part.y * height + time * speed * 16 * part.speed) % height
      ctx.globalAlpha = 0.3 + 0.45 * Math.abs(Math.sin(time * 0.6 + part.phase))
      ctx.fillStyle = index % 6 === 0 ? '#ffffff' : edge
      ctx.beginPath()
      ctx.arc(x, y, part.radius * 0.8, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  PAINTERS.grid = function grid(state) {
    const { ctx, width, height, time, edge, intensity, param } = state
    const speed = Math.max(0.1, param('scanSpeed', 1))
    const y = ((time * speed * 40) % (height + 40)) - 20
    ctx.globalAlpha = 0.34 * intensity
    const gradient = ctx.createLinearGradient(0, y - 22, 0, y + 8)
    gradient.addColorStop(0, rgba(edge, 0))
    gradient.addColorStop(0.7, rgba(edge, 0.45))
    gradient.addColorStop(1, rgba(edge, 0))
    ctx.fillStyle = gradient
    ctx.fillRect(0, y - 22, width, 30)
    ctx.globalAlpha = 1
  }

  PAINTERS.matrix = function matrix(state) {
    const { ctx, width, height, time, edge, intensity, parts, param } = state
    const speed = Math.max(0.2, param('fallSpeed', 1.1))
    ctx.font = '10px ui-monospace, monospace'
    ctx.textAlign = 'center'
    for (let index = 0; index < parts.length; index += 1) {
      const part = parts[index]
      const column = Math.round(part.x * 22)
      const x = (column / 22) * width + 4
      const cycle = (part.phase / (Math.PI * 2) + time * speed * 0.08 * part.speed) % 1
      const y = cycle * (height + 40) - 10
      const gradient = Math.abs(Math.sin(time * 0.8 + part.phase))
      ctx.globalAlpha = (0.12 + gradient * 0.5) * intensity
      ctx.fillStyle = index % 5 === 0 ? '#e6e0ff' : edge
      ctx.fillText(part.glyph, x, y)
    }
    ctx.globalAlpha = 1
  }

  PAINTERS.holo = function holo(state) {
    const { ctx, width, height, time, edge, intensity, param } = state
    const speed = Math.max(0.2, param('scanSpeed', 1.1))
    const y = ((time * speed * 46) % (height + 30)) - 15
    ctx.globalAlpha = 0.5 * intensity
    ctx.strokeStyle = rgba(edge, 0.8)
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
    ctx.globalAlpha = 0.16 * intensity
    ctx.fillStyle = edge
    ctx.fillRect(0, y - 12, width, 12)
    ctx.globalAlpha = 1
  }

  PAINTERS.neural = function neural(state) {
    const { ctx, width, height, time, edge, intensity, neural, param } = state
    if (!neural) return
    const nodes = neural.nodes
    for (let index = 0; index < nodes.length; index += 1) {
      const node = nodes[index]
      node.x += node.vx * 0.35
      node.y += node.vy * 0.35
      if (node.x < 0.12 || node.x > 0.98) node.vx *= -1
      if (node.y < 0.04 || node.y > 0.96) node.vy *= -1
      node.x = Math.max(0.12, Math.min(0.98, node.x))
      node.y = Math.max(0.04, Math.min(0.96, node.y))
    }
    ctx.globalAlpha = 0.28 * intensity
    ctx.strokeStyle = edge
    ctx.lineWidth = 0.6
    for (const edgeRef of neural.edges) {
      const a = nodes[edgeRef.a]
      const b = nodes[edgeRef.b]
      ctx.beginPath()
      ctx.moveTo(a.x * width, a.y * height)
      ctx.lineTo(b.x * width, b.y * height)
      ctx.stroke()
    }
    const speed = Math.max(0.2, param('pulseSpeed', 1))
    for (let index = 0; index < neural.edges.length; index += 1) {
      const edgeRef = neural.edges[index]
      if (index % 3 !== 0) continue
      const progress = (time * speed * 0.6 + edgeRef.phase) % 1
      const a = nodes[edgeRef.a]
      const b = nodes[edgeRef.b]
      const x = (a.x + (b.x - a.x) * progress) * width
      const y = (a.y + (b.y - a.y) * progress) * height
      ctx.globalAlpha = 0.8 * intensity
      ctx.fillStyle = '#eaf5ff'
      ctx.beginPath()
      ctx.arc(x, y, 1.2, 0, Math.PI * 2)
      ctx.fill()
    }
    for (let index = 0; index < nodes.length; index += 1) {
      const node = nodes[index]
      ctx.globalAlpha = (0.4 + 0.3 * Math.sin(time * 1.6 + index)) * intensity
      ctx.fillStyle = index % 4 === 0 ? '#ffffff' : edge
      ctx.beginPath()
      ctx.arc(node.x * width, node.y * height, node.radius, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  PAINTERS.sigil = function sigil(state) {
    const { ctx, width, height, time, edge, intensity, parts, param } = state
    const cx = width * 0.79
    const cy = height * 0.5
    const density = Math.max(10, param('runeDensity', 28))
    ctx.font = '9px ui-serif, serif'
    ctx.textAlign = 'center'
    const count = Math.min(parts.length, Math.round(density))
    for (let index = 0; index < count; index += 1) {
      const part = parts[index]
      const angle = part.angle + time * 0.22
      const radius = Math.min(width, height) * (0.26 + (index % 3) * 0.08)
      const x = cx + Math.cos(angle) * radius
      const y = cy + Math.sin(angle) * radius * 0.7
      ctx.globalAlpha = (0.25 + 0.5 * Math.abs(Math.sin(time * 0.9 + part.phase))) * intensity
      ctx.fillStyle = index % 6 === 0 ? '#fff2ff' : edge
      ctx.fillText(part.rune, x, y)
    }
    ctx.globalAlpha = 1
  }

  PAINTERS.butterfly = function butterfly(state) {
    drawDust(state, { drift: 0.2, scale: 0.7 })
  }

  PAINTERS.rune = function rune(state) {
    const { ctx, width, height, time, edge, intensity, parts, param } = state
    const speed = Math.max(0.2, param('driftSpeed', 0.8))
    ctx.font = '10px ui-serif, serif'
    ctx.textAlign = 'center'
    for (let index = 0; index < parts.length; index += 1) {
      const part = parts[index]
      const x = (part.x * width + time * speed * 8 * part.drift) % (width + 20) - 10
      const y = (part.y * height + Math.sin(time * 0.5 + part.phase) * 12 + height) % height
      ctx.globalAlpha = (0.18 + 0.45 * Math.abs(Math.sin(time * 0.7 + part.phase))) * intensity
      ctx.fillStyle = index % 5 === 0 ? '#e8f6ff' : edge
      ctx.fillText(part.rune, x, y)
    }
    ctx.globalAlpha = 1
  }

  PAINTERS.crystal = function crystal(state) {
    const { ctx, width, height, time, edge, intensity, parts } = state
    for (let index = 0; index < parts.length; index += 1) {
      const part = parts[index]
      const x = part.x * width
      const y = part.y * height
      const twinkle = Math.max(0, Math.sin(time * 1.6 + part.phase))
      ctx.globalAlpha = twinkle * 0.7 * intensity
      ctx.strokeStyle = index % 3 === 0 ? '#ffffff' : edge
      ctx.lineWidth = 0.8
      ctx.beginPath()
      ctx.moveTo(x - part.radius * 2, y)
      ctx.lineTo(x + part.radius * 2, y)
      ctx.moveTo(x, y - part.radius * 2)
      ctx.lineTo(x, y + part.radius * 2)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  /* ---- manager ---------------------------------------------------------- */

  function Manager(raw) {
    this.config = normalizeConfig(raw)
    this.instances = new Map()
    this.dead = false
    this.lowPower = false
    this.scanQueued = false
    this.scan = this.scan.bind(this)
    this.observer = null
    if (typeof global.MutationObserver === 'function' && global.document?.body) {
      try {
        this.observer = new global.MutationObserver(() => this.queueScan())
        this.observer.observe(global.document.body, {
          childList: true,
          subtree: true
        })
      } catch {
        this.observer = null
      }
    }
    this.scan()
  }

  Manager.prototype.queueScan = function queueScan() {
    if (this.scanQueued || this.dead) return
    this.scanQueued = true
    const run = () => {
      this.scanQueued = false
      this.scan()
    }
    if (typeof global.requestAnimationFrame === 'function') global.requestAnimationFrame(run)
    else if (typeof global.setTimeout === 'function') global.setTimeout(run, 120)
  }

  Manager.prototype.scan = function scan() {
    if (this.dead) return
    if (this.config.skin === 'off') {
      this.destroyAll()
      return
    }
    const doc = global.document
    if (!doc || typeof doc.querySelectorAll !== 'function') return
    let roots = []
    try {
      roots = Array.from(doc.querySelectorAll(USER_BUBBLE_SELECTOR))
    } catch {
      roots = []
    }
    const seen = new Set(roots)
    for (const root of roots) {
      if (!root || typeof root.setAttribute !== 'function') continue
      if (this.instances.has(root)) continue
      try {
        this.instances.set(root, new Instance(root, this.config, this))
      } catch (error) {
        try {
          global.console.warn('[orca-bubble-skin]', error)
        } catch {
          /* ignore */
        }
      }
    }
    for (const [root, instance] of this.instances) {
      const connected =
        typeof doc.contains === 'function'
          ? doc.contains(root)
          : root.isConnected !== false
      if (!seen.has(root) && !connected) {
        instance.destroy()
        this.instances.delete(root)
      }
    }
    this.lowPower = this.instances.size > LOW_POWER_INSTANCES
    for (const instance of this.instances.values()) {
      instance.manager = this
      if (instance.config.skin !== this.config.skin) instance.apply(this.config)
    }
  }

  Manager.prototype.update = function update(raw) {
    if (this.dead) return
    this.config = normalizeConfig(raw)
    if (this.config.skin === 'off') {
      this.destroyAll()
      return
    }
    for (const instance of this.instances.values()) instance.apply(this.config)
    this.scan()
    restart()
  }

  Manager.prototype.destroyAll = function destroyAll() {
    for (const instance of this.instances.values()) instance.destroy()
    this.instances.clear()
    restart()
  }

  Manager.prototype.destroy = function destroy() {
    this.dead = true
    this.destroyAll()
    try {
      this.observer?.disconnect?.()
    } catch {
      /* ignore */
    }
  }

  let manager = null
  const mounted = new WeakMap()

  function mount(root, raw) {
    if (!root || typeof root.setAttribute !== 'function') {
      throw new TypeError('Expected a user bubble element')
    }
    const existing = mounted.get(root)
    if (existing && !existing.dead) {
      existing.update(raw || {})
      return existing
    }
    const instance = new Instance(root, raw, null)
    mounted.set(root, instance)
    return instance
  }

  function mountAll(raw) {
    if (!manager || manager.dead) manager = new Manager(raw)
    else manager.update(raw)
    return manager
  }

  function disposeAll() {
    if (manager) manager.destroy()
    manager = null
    for (const instance of Array.from(active)) instance.destroy()
    active.clear()
    if (frameId && typeof global.cancelAnimationFrame === 'function') {
      global.cancelAnimationFrame(frameId)
    }
    frameId = 0
  }

  function diagnostics() {
    return {
      version: ENGINE_VERSION,
      skin: manager ? manager.config.skin : 'off',
      instances: manager ? manager.instances.size : 0,
      active: active.size,
      lowPower: manager ? manager.lowPower : false,
      reducedMotion: motionReduced
    }
  }

  global.OrcaAdvancedBubble = {
    version: ENGINE_VERSION,
    defaults: DEFAULTS,
    manifest: MANIFEST,
    presets: SKINS,
    skins: SKINS,
    groups: MANIFEST.groups,
    selector: USER_BUBBLE_SELECTOR,
    normalize: normalizeConfig,
    skinParam,
    mount,
    mountAll,
    disposeAll,
    diagnostics
  }
})(typeof window !== 'undefined' ? window : globalThis)
