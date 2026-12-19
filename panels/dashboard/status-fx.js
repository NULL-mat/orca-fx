/* Orca Status Signal FX — dependency-free Canvas 2D renderer.
 *
 * One engine for the status bar cue, the sidebar activity tracks and the
 * dashboard previews. The host owns the layout and the text; this file only
 * paints an aria-hidden, pointer-events:none canvas inside a non-input host.
 *
 * Lifecycle: mount(el, options) / update(patch) / setState(state, at) /
 * setHistory(entries) / pushActivity(value) / setActivitySamples(values) /
 * destroy(). Instances share one requestAnimationFrame loop and pause while
 * hidden, when motion is reduced, or when the fps cap is already met.
 */
(function (global) {
  'use strict'

  var STYLES = {
    fiber: '光纤流动',
    pulse: '能量呼吸',
    soft: '液态柔光',
    digital: '数字脉冲',
    spectrum: '装饰频谱',
    pixel: '像素传输',
    gather: '双向汇聚',
    particle: '轨道粒子',
    aurora: '极光波动',
    neural: '神经信号',
    lattice: '晶格充能',
    comet: '彗星拖尾',
    static: '静态',
    activity: '真实活动波形',
    history: '历史微时间线'
  }
  var MOTIFS = [
    'fiber',
    'pulse',
    'soft',
    'digital',
    'spectrum',
    'pixel',
    'gather',
    'particle',
    'aurora',
    'neural',
    'lattice',
    'comet'
  ]
  var STATES = {
    working: { label: '工作中', color: '#78aaff', style: 'particle' },
    waiting: { label: '等待中', color: '#e6bd71', style: 'pixel' },
    approval: { label: '等待审批', color: '#ffb657', style: 'pulse' },
    completed: { label: '已完成', color: '#65d6a1', style: 'soft' },
    failed: { label: '执行失败', color: '#f07880', style: 'static' },
    idle: { label: '空闲', color: '#8992a6', style: 'static' }
  }
  var POSITIONS = ['top', 'bottom', 'both', 'local', 'dots', 'wave']
  var DEFAULTS = {
    mode: 'perState',
    state: 'working',
    style: 'particle',
    mapping: {},
    position: 'both',
    brightness: 0.65,
    speed: 0.45,
    thickness: 4,
    density: 1,
    trail: 1,
    glow: 0.6,
    animated: true,
    enabled: true,
    fps: 45,
    color: null,
    preview: false,
    activityDynamic: false
  }
  var TAU = Math.PI * 2
  function clamp(v, a, b) {
    a = a == null ? 0 : a
    b = b == null ? 1 : b
    return Math.min(b, Math.max(a, v))
  }
  function mod(v, n) {
    return ((v % n) + n) % n
  }
  function hash(n) {
    return mod(Math.sin(n * 127.1 + 311.7) * 43758.5453, 1)
  }
  function validColor(v) {
    return typeof v === 'string' && /^#[\da-f]{6}$/i.test(v)
  }
  function rgba(hex, a) {
    return (
      'rgba(' +
      parseInt(hex.slice(1, 3), 16) +
      ',' +
      parseInt(hex.slice(3, 5), 16) +
      ',' +
      parseInt(hex.slice(5, 7), 16) +
      ',' +
      clamp(a) +
      ')'
    )
  }
  function finite(v, f) {
    return typeof v === 'number' && Number.isFinite(v) ? v : f
  }
  function normalize(value) {
    var o = value || {}
    var mapping = {}
    if (o.mapping && typeof o.mapping === 'object') {
      for (var key in o.mapping) {
        if (Object.prototype.hasOwnProperty.call(o.mapping, key)) {
          mapping[key] = o.mapping[key]
        }
      }
    }
    return {
      mode: o.mode === 'uniform' ? 'uniform' : 'perState',
      state: STATES[o.state] ? o.state : 'idle',
      style: STYLES[o.style] && o.style !== 'off' ? o.style : 'fiber',
      mapping: mapping,
      position: POSITIONS.indexOf(o.position) >= 0 ? o.position : 'top',
      brightness: clamp(finite(o.brightness, 0.65)),
      speed: clamp(finite(o.speed, 0.45), 0, 2),
      thickness: clamp(finite(o.thickness, 4), 1, 8),
      density: clamp(finite(o.density, 1), 0.2, 2),
      trail: clamp(finite(o.trail, 1), 0.25, 2),
      glow: clamp(finite(o.glow, 0.6)),
      animated: o.animated !== false,
      enabled: o.enabled !== false,
      fps: clamp(finite(o.fps, 45), 10, 60),
      color: validColor(o.color) ? o.color.toLowerCase() : null,
      preview: o.preview === true,
      activityDynamic: o.activityDynamic === true
    }
  }
  function bindingFor(o) {
    var m = o.mapping && o.mapping[o.state]
    if (typeof m === 'string') return { style: m }
    return m && typeof m === 'object' ? m : null
  }
  function resolve(o) {
    var binding = bindingFor(o)
    var mapped = binding && binding.style
    var style =
      o.mode === 'uniform'
        ? o.style
        : STYLES[mapped] && mapped !== 'off'
          ? mapped
          : STATES[o.state].style
    var color = validColor(o.color)
      ? o.color
      : o.mode === 'perState' && binding && validColor(binding.color)
        ? binding.color
        : STATES[o.state].color
    return { style: style, color: color }
  }
  // resolve() is called several times per frame and per region with the same
  // option object. The option object is replaced on update and its state key
  // is mutated only by setState, so one entry per live option object is
  // enough; a per-instance object keeps multi-canvas frames from thrashing a
  // single cache slot.
  var resolvedCache = typeof WeakMap === 'function' ? new WeakMap() : null
  function resolvedOf(o) {
    if (!resolvedCache) return resolve(o)
    var hit = resolvedCache.get(o)
    if (hit && hit.state === o.state) return hit.value
    var value = resolve(o)
    resolvedCache.set(o, { state: o.state, value: value })
    return value
  }
  // `update()` is called once per surface per synchronisation. When the
  // caller re-sends the same options the renderer must not invalidate its
  // frame. The binding fields below are the only mapping members resolve()
  // reads, so comparing them is equivalent to comparing the render options.
  function sameBinding(a, b) {
    if (a === b) return true
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
    return a.style === b.style && a.color === b.color
  }
  function sameMapping(a, b) {
    if (a === b) return true
    var keys = Object.keys(a || {})
    var other = b || {}
    if (keys.length !== Object.keys(other).length) return false
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i]
      if (!Object.prototype.hasOwnProperty.call(other, key)) return false
      if (!sameBinding(a[key], other[key])) return false
    }
    return true
  }
  function sameOptions(a, b) {
    return (
      a.mode === b.mode &&
      a.style === b.style &&
      a.position === b.position &&
      a.brightness === b.brightness &&
      a.speed === b.speed &&
      a.thickness === b.thickness &&
      a.density === b.density &&
      a.trail === b.trail &&
      a.glow === b.glow &&
      a.animated === b.animated &&
      a.enabled === b.enabled &&
      a.fps === b.fps &&
      a.color === b.color &&
      a.preview === b.preview &&
      a.activityDynamic === b.activityDynamic &&
      sameMapping(a.mapping, b.mapping)
    )
  }

  function paint(c, region, o, t, data) {
    var x = region.x
    var y = region.y
    var w = region.w
    var h = region.h
    var resolved = resolvedOf(o)
    var color = resolved.color
    var energy = data && Number.isFinite(data.energy) ? clamp(data.energy) : 0
    var B = o.brightness * (1 + energy * 0.15)
    var H = o.thickness
    var mid = y + h / 2
    var a = clamp(H, 1, h)
    var n = Math.max(8, Math.floor(((w / 5) * o.density) | 0))
    if (w < 2 || h < 1 || B === 0) return
    c.save()
    c.beginPath()
    c.rect(x, y, w, h)
    c.clip()
    c.globalCompositeOperation = 'source-over'
    function rect(px, py, ww, hh, alpha, col) {
      c.fillStyle = rgba(col || color, alpha * B)
      c.fillRect(px, py, ww, hh)
    }
    function dot(px, py, r, alpha, col) {
      c.fillStyle = rgba(col || color, alpha * B)
      c.beginPath()
      c.arc(px, py, r, 0, TAU)
      c.fill()
    }
    function glow(px, py, r, alpha, col) {
      if (r <= 0 || !o.glow) return
      var g = c.createRadialGradient(px, py, 0, px, py, r)
      g.addColorStop(0, rgba(col || color, alpha * B * o.glow))
      g.addColorStop(1, rgba(col || color, 0))
      c.fillStyle = g
      c.fillRect(px - r, py - r, r * 2, r * 2)
    }
    function line(px, py, qx, qy, alpha, width, col) {
      c.strokeStyle = rgba(col || color, alpha * B)
      c.lineWidth = width || 1
      c.lineCap = 'round'
      c.beginPath()
      c.moveTo(px, py)
      c.lineTo(qx, qy)
      c.stroke()
    }
    function beam(p, len, alpha, comet) {
      var start = p - len
      var end = p + (comet ? len * 0.12 : len * 0.55)
      if (end < x || start > x + w) return
      var g = c.createLinearGradient(start, 0, end, 0)
      g.addColorStop(0, rgba(color, 0))
      g.addColorStop(comet ? 0.89 : 0.62, rgba(color, alpha * B))
      g.addColorStop(1, rgba(color, 0))
      c.fillStyle = g
      c.fillRect(start, mid - a / 2, end - start, a)
      glow(p, mid, Math.min(15, h), alpha * 0.65)
      if (comet) dot(p, mid, Math.min(a * 0.55, 2), alpha, '#e9f4ff')
    }
    var time = t * (0.2 + o.speed * 1.8)
    rect(x, mid - 0.5, w, 1, 0.12)
    if (o.state === 'idle' && resolved.style === 'static') {
      rect(x, mid - a / 2, w, a, 0.13)
      c.restore()
      return
    }
    if (
      (o.state === 'completed' || o.state === 'failed') &&
      !o.preview &&
      resolved.style === 'static'
    ) {
      rect(x, mid - a / 2, w, a, o.state === 'completed' ? 0.74 : 0.88)
      if (data.since < 1.15 && o.animated) {
        var p = x + (data.since / 1.15) * w
        beam(p, w * 0.24, 1, true)
      }
      c.restore()
      return
    }
    switch (resolved.style) {
      case 'fiber': {
        var len = Math.min(w * 0.55, Math.max(30, w * 0.24 * o.trail))
        var fp = x + mod(time * w * 0.48, w + len * 2) - len / 2
        beam(fp, len, 1)
        break
      }
      case 'comet': {
        var clen = Math.min(w * 0.7, Math.max(35, w * 0.38 * o.trail))
        var cp = x + mod(time * w * 0.65 + w * 0.35, w + clen)
        beam(cp, clen, 1, true)
        break
      }
      case 'pulse': {
        var k = 0.23 + 0.77 * (0.5 + 0.5 * Math.sin(time * TAU * 0.44))
        rect(x, mid - a / 2, w, a, k)
        for (var i = 0; i < Math.ceil(w / 14); i++) glow(x + i * 14, mid, 8, k * 0.2)
        break
      }
      case 'soft': {
        for (var si = 0; si < Math.ceil(w / 12); si++) {
          var sx = x + si * 12
          var sk = 0.18 + 0.4 * (0.5 + 0.5 * Math.sin(si * 0.52 - time * 2))
          glow(sx, mid + Math.sin(si * 0.3 + time) * h * 0.1, Math.min(17, h * 1.3), sk)
          rect(sx, mid - a / 2, 12, a, sk * 0.6)
        }
        break
      }
      case 'digital': {
        for (var di = 0; di < 3; di++) {
          var dp = x + mod(time * w * 0.65 + (di * w) / 3, w)
          for (var dj = 0; dj < 4; dj++) {
            rect(dp - dj * 4, mid - a / 2, 2.7, a, 1 - dj * 0.22)
          }
          glow(dp, mid, 8, 0.6)
        }
        break
      }
      case 'gather': {
        var f = mod(time * 0.55, 1)
        for (var gk = 0; gk < 2; gk++) {
          var gp = x + (gk ? w * (1 - f * 0.5) : w * f * 0.5)
          beam(gp, Math.min(w * 0.2, 50), Math.sin(f * Math.PI) * 0.8 + 0.2)
        }
        glow(x + w / 2, mid, 13, Math.pow(f, 7))
        break
      }
      case 'spectrum': {
        for (var pi = 0; pi < n; pi++) {
          var pk =
            0.1 +
            0.9 *
              Math.abs(Math.sin(pi * 0.47 + time * 5) * Math.cos(pi * 0.23 - time * 2))
          var ph = Math.max(1, pk * h * 0.9)
          rect(x + (pi * w) / n, mid - ph / 2, Math.min(2.2, (w / n) * 0.6), ph, 0.25 + 0.75 * pk)
        }
        break
      }
      case 'pixel': {
        var step = clamp(4 / o.density, 2.5, 8)
        var size = Math.min(step - 1, a)
        for (var xi = 0; xi < w / step; xi++) {
          var xk = Math.pow(0.5 + 0.5 * Math.cos(xi * 0.26 - time * 5), 4)
          var xj = hash(xi + 3)
          if (xj < 0.1 + xk * 0.9) {
            rect(x + xi * step, mid - size / 2, size, size, 0.22 + 0.76 * xk)
          }
          if (h > 6 && xk > 0.72 && hash(xi + 52) > 0.6) {
            rect(x + xi * step, mid + size / 2 + 1, size * 0.65, size * 0.65, xk * 0.45)
          }
        }
        break
      }
      case 'particle': {
        for (var qi = 0; qi < n; qi++) {
          var qx = x + mod(hash(qi + 1) * w + time * (12 + hash(qi + 3) * 45), w)
          var qy = mid + Math.sin(qi * 1.7 + time * 2) * Math.max(0, h / 2 - 2)
          var qk = 0.18 + 0.8 * Math.pow(Math.sin(qi + time * 2), 2)
          var qr = Math.min(a * 0.7, 0.45 + hash(qi + 32) * 1.3)
          dot(qx, qy, qr, qk)
          if (qi % 7 === 0) glow(qx, qy, 5, qk * 0.45)
        }
        break
      }
      case 'aurora': {
        var cols = [color, '#76dfce', '#b39df7']
        for (var aj = 0; aj < 3; aj++) {
          c.beginPath()
          for (var ax = 0; ax <= w; ax += 2) {
            var ay =
              mid +
              Math.sin(ax * 0.04 + time * 2 + aj * 1.6) * h * 0.24 +
              Math.sin(ax * 0.015 - time + aj) * h * 0.1
            if (ax) c.lineTo(x + ax, ay)
            else c.moveTo(x + ax, ay)
          }
          c.strokeStyle = rgba(cols[aj], B * 0.58)
          c.lineWidth = Math.max(0.7, a * 0.6)
          c.stroke()
        }
        break
      }
      case 'neural': {
        var count = Math.max(3, Math.floor(w / 13))
        line(x, mid, x + w, mid, 0.3, 0.7)
        for (var ni = 0; ni < count; ni++) {
          var nx = x + ((ni + 0.5) * w) / count
          var nk = 0.15 + 0.85 * Math.pow(0.5 + 0.5 * Math.cos(ni * 0.75 - time * 6), 7)
          dot(nx, mid, Math.min(2, a * 0.75), 0.3 + nk * 0.7)
          glow(nx, mid, 7, nk * 0.65)
        }
        break
      }
      case 'lattice': {
        var lcount = Math.max(6, Math.floor(w / 7))
        for (var li = 0; li < lcount; li++) {
          var lk = Math.pow(0.5 + 0.5 * Math.cos(li * 0.19 - time * 3), 3)
          rect(x + (li * w) / lcount + 1, mid - a / 2, w / lcount - 2, a, 0.08 + 0.9 * lk)
          if (h >= 8) {
            rect(x + (li * w) / lcount + 1, mid + a / 2 + 1, w / lcount - 2, 1, 0.35 * lk)
          }
        }
        break
      }
      case 'activity': {
        var samples = data.activity
        if (!samples.length) {
          line(x, mid, x + w, mid, 0.25, 1)
          break
        }
        var astep = w / Math.max(1, samples.length - 1)
        c.beginPath()
        samples.forEach(function (v, i) {
          var py = mid - (v - 0.5) * h * 0.9
          var px = x + i * astep
          if (i) c.lineTo(px, py)
          else c.moveTo(px, py)
        })
        c.strokeStyle = rgba(color, B)
        c.lineWidth = Math.min(1.6, a)
        c.stroke()
        break
      }
      case 'history': {
        var end = data.now
        var start = Math.max(data.history[0] ? data.history[0].at : end, end - 300000)
        var span = Math.max(1, end - start)
        data.history.forEach(function (v, i) {
          var s = Math.max(start, v.at)
          var e = Math.min(end, data.history[i + 1] ? data.history[i + 1].at : end)
          if (e <= s) return
          var px = x + ((s - start) / span) * w
          var ww = ((e - s) / span) * w
          rect(px, mid - a / 2, Math.max(0.5, ww - 0.6), a, 0.9, (STATES[v.state] || {}).color)
        })
        break
      }
      default:
        rect(x, mid - a / 2, w, a, 0.65)
    }
    c.restore()
  }

  var mounted = new WeakMap()
  var live = new Set()
  var raf = 0
  function tick(ms) {
    raf = 0
    for (var entry of live) entry._tick(ms)
    if (live.size) raf = requestAnimationFrame(tick)
  }
  function add(item) {
    live.add(item)
    if (!raf) raf = requestAnimationFrame(tick)
  }
  function remove(item) {
    live.delete(item)
    if (!live.size && raf) {
      cancelAnimationFrame(raf)
      raf = 0
    }
  }
  function prefersReduced() {
    try {
      return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches)
    } catch (e) {
      return false
    }
  }

  function mount(el, config) {
    if (!(el instanceof Element)) throw new TypeError('mount requires an Element')
    if (mounted.has(el)) {
      var old = mounted.get(el)
      old.update(config || {})
      return old
    }
    var o = normalize(Object.assign({}, DEFAULTS, config || {}))
    var initialAt = config && Number.isFinite(config.at) ? config.at : Date.now()
    var dead = false
    var last = 0
    var due = 0
    var clock = 0
    var transitionAt = Date.now()
    var activity = []
    var history = []
    var lastEvent = null
    var size = { w: 0, h: 0, dpr: 1, ow: 0, oh: 0 }
    var dirty = true
    var localRect = null
    var slowFrames = 0
    var activeFps = o.fps
    var degraded = false
    var drawCost = 0
    var stats = { drawn: 0, frames: 0 }
    // Idempotent-sync accounting. Counters are cheap integer increments and
    // make the regression tests and the isolated harness able to prove that a
    // no-change update no longer reaches the renderer.
    var counts = {
      updateCalls: 0,
      updateSkips: 0,
      historyCalls: 0,
      historySkips: 0,
      activityCalls: 0,
      activitySkips: 0,
      localRectCalls: 0,
      localRectSkips: 0,
      stateCalls: 0,
      stateSkips: 0,
      ticks: 0,
      hiddenSkips: 0,
      draws: 0,
      idleSkips: 0,
      sizeReads: 0,
      rectReads: 0,
      regionBuilds: 0,
      regionReuses: 0,
      invalidations: 0
    }
    var sizeDirty = true
    var canCacheSize = false
    // The last border-box measurement taken by onScreen(). ResizeObserver
    // watches the content box: padding-only changes can grow clientWidth
    // without changing that box. onScreen already reads the outer box every
    // tick for visibility, so reuse it as an invalidation signal for the
    // cached client size.
    var outer = { w: 0, h: 0, measured: false }
    var geometryRev = 0
    var regionCache = null
    function invalidateGeometry() {
      geometryRev += 1
      counts.invalidations += 1
    }

    var originalPosition = el.style.position
    var changedPosition = getComputedStyle(el).position === 'static'
    if (changedPosition) el.style.position = 'relative'

    var canvas = document.createElement('canvas')
    canvas.className = 'orca-status-signal-layer'
    canvas.setAttribute('aria-hidden', 'true')
    Object.assign(canvas.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      pointerEvents: 'none',
      zIndex: '2',
      borderRadius: 'inherit',
      display: 'block'
    })
    el.append(canvas)
    var ctx = null
    try {
      ctx = canvas.getContext('2d')
    } catch (e) {
      ctx = null
    }
    if (!ctx) {
      canvas.remove()
      if (changedPosition) el.style.position = originalPosition
      throw new Error('Canvas 2D unavailable')
    }

    var media = null
    try {
      media = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : null
    } catch (e) {
      media = null
    }
    function reduced() {
      return media ? media.matches : false
    }

    function measureOuter() {
      if (outer.measured || typeof el.getBoundingClientRect !== 'function') return
      try {
        var rect = el.getBoundingClientRect()
        outer = { w: rect.width || 0, h: rect.height || 0, measured: true }
      } catch (e) {}
    }

    function resize(force) {
      if (force) measureOuter()
      // The element's ResizeObserver reports content-box changes. Reuse the
      // border box that onScreen() already measured to catch outer-size
      // changes (for example padding added to a content-box host) that do not
      // move the observed content box. A dpr change is not a box change.
      if (
        !force &&
        canCacheSize &&
        !sizeDirty &&
        Math.min(global.devicePixelRatio || 1, 2) === size.dpr &&
        outer.measured &&
        outer.w === size.ow &&
        outer.h === size.oh
      ) {
        return
      }
      if (dead) return
      sizeDirty = false
      var w = el.clientWidth
      var h = el.clientHeight
      var dpr = Math.min(global.devicePixelRatio || 1, 2)
      counts.sizeReads += 1
      var unchanged = size.w === w && size.h === h && size.dpr === dpr
      size = {
        w: w,
        h: h,
        dpr: dpr,
        ow: outer.measured ? outer.w : size.ow,
        oh: outer.measured ? outer.h : size.oh
      }
      if (unchanged) return
      canvas.width = Math.max(1, Math.round(w * dpr))
      canvas.height = Math.max(1, Math.round(h * dpr))
      invalidateGeometry()
      dirty = true
    }
    var ro = null
    try {
      if (global.ResizeObserver) {
        ro = new ResizeObserver(function () {
          if (dead) return
          sizeDirty = true
          resize()
        })
        ro.observe(el)
        canCacheSize = true
      }
    } catch (e) {
      ro = null
      canCacheSize = false
    }
    resize(true)
    // Element visibility is computed from the real box rather than trusting a
    // single IntersectionObserver callback: Electron's webviews can report a
    // false entry while the host is visibly on screen.
    function onScreen() {
      if (typeof document !== 'undefined' && document.hidden) return false
      if (typeof el.getBoundingClientRect !== 'function') return true
      counts.rectReads += 1
      var rect = el.getBoundingClientRect()
      outer = { w: (rect && rect.width) || 0, h: (rect && rect.height) || 0, measured: true }
      if (!rect || rect.width < 1 || rect.height < 1) return false
      var width = global.innerWidth || 0
      var height = global.innerHeight || 0
      if (!width || !height) return true
      return rect.bottom > 0 && rect.right > 0 && rect.top < height && rect.left < width
    }

    function state(next, at) {
      if (dead || !STATES[next]) return false
      counts.stateCalls += 1
      var when = Number.isFinite(at) ? at : Date.now()
      if (o.state === next && history.length) {
        // A later report of the same state (for example a live file replay)
        // updates the real timestamp without inventing a second transition.
        // Older reports must not rewind the transition.
        var lastEntry = history[history.length - 1]
        if (Number.isFinite(at) && when > lastEntry.at) {
          lastEntry.at = when
          lastEvent = when
          transitionAt = when
          dirty = true
        }
        counts.stateSkips += 1
        return false
      }
      if (lastEvent !== null && when < lastEvent) {
        counts.stateSkips += 1
        return false
      }
      lastEvent = when
      o.state = next
      invalidateGeometry()
      history.push({ state: next, at: when })
      if (history.length > 500) history.shift()
      // A state that changed long ago must not replay its terminal sweep just
      // because a new document re-mounted the engine.
      transitionAt = when
      dirty = true
      return true
    }
    state(o.state, initialAt)

    function bandHeight(style) {
      // Same band geometry as the reference renderer: only the five
      // full-height motifs get a taller strip. Adding fiber/comet/pulse here
      // (as an earlier build did) moves the 4px beam to the middle of the
      // host and inflates every glow radius.
      var tall =
        ['spectrum', 'aurora', 'neural', 'particle', 'activity'].indexOf(style) >= 0
      return Math.min(size.h, Math.max(o.thickness + 2, tall ? 12 : 8))
    }

    function regionFor() {
      var w = size.w
      var h = size.h
      var style = resolvedOf(o).style
      var band = bandHeight(style)
      if (o.position === 'dots' || o.position === 'wave') {
        var ww = Math.min(100, w * 0.28)
        return { x: (w - ww) / 2, y: (h - band) / 2, w: ww, h: band }
      }
      if (o.position === 'local') {
        // The reference slot is a 110px strip on the host's top edge. A host
        // may report the real text/usage box so the slot covers that area;
        // its top edge and the reference width cap still apply.
        var maxW = Math.min(w - 12, 110)
        if (localRect) {
          var lx = Math.max(6, localRect.x)
          var lw = Math.min(localRect.w, Math.max(2, maxW))
          lx = clamp(lx, 0, Math.max(0, w - lw))
          return { x: lx, y: 0, w: lw, h: band }
        }
        return { x: 6, y: 0, w: maxW, h: band }
      }
      return null
    }

    function currentRegions() {
      // A region list only depends on the resolved style, size, position and
      // the measured local rect. Those changes bump geometryRev, so an idle
      // frame reuses the same array instead of re-resolving and re-allocating
      // on every animation frame.
      if (regionCache && regionCache.rev === geometryRev) {
        counts.regionReuses += 1
        return regionCache.list
      }
      var regions = []
      var w = size.w
      var h = size.h
      var style = resolvedOf(o).style
      var band = bandHeight(style)
      var forced = null
      if (o.position === 'dots') forced = 'particle'
      else if (o.position === 'wave') forced = style === 'activity' ? 'activity' : 'spectrum'
      if (forced) {
        var ww = Math.min(100, w * 0.28)
        regions.push({
          x: (w - ww) / 2,
          y: (h - band) / 2,
          w: ww,
          h: band,
          style: forced
        })
        regionCache = { rev: geometryRev, list: regions }
        counts.regionBuilds += 1
        return regions
      }
      if (o.position === 'local') {
        regions.push(regionFor())
        regionCache = { rev: geometryRev, list: regions }
        counts.regionBuilds += 1
        return regions
      }
      if (o.position === 'top' || o.position === 'both') {
        regions.push({ x: 5, y: 0, w: w - 10, h: band })
      }
      if (o.position === 'bottom' || o.position === 'both') {
        regions.push({ x: 5, y: h - band, w: w - 10, h: band })
      }
      regionCache = { rev: geometryRev, list: regions }
      counts.regionBuilds += 1
      return regions
    }

    function activityLevel() {
      if (!activity.length) return 0
      var n = Math.min(activity.length, 12)
      var sum = 0
      for (var i = activity.length - n; i < activity.length; i++) sum += activity[i]
      return sum / n
    }

    function draw(ms) {
      if (dead) return
      resize()
      // Schedule against a due time instead of comparing the last frame gap.
      // At 45fps on a 60Hz display a gap check drops every other frame (30fps);
      // an accumulator occasionally draws two frames closer together so the
      // average rate follows activeFps while the motion clock stays real-time.
      var interval = 1000 / activeFps
      if (last) {
        if (ms + 0.5 < due) return
        due += interval
        if (ms - due > interval) due = ms + interval
      } else {
        due = ms + interval
      }
      var dt = last ? Math.min((ms - last) / 1000, 0.1) : 0
      last = ms
      counts.ticks += 1
      var moving = o.animated && !reduced()
      var energy = o.activityDynamic ? activityLevel() : 0
      if (moving) clock += dt * (1 + energy * 0.45)
      var style = resolvedOf(o).style
      var nowMs = Date.now()
      var since = (nowMs - transitionAt) / 1000
      // Only the static motif settles after its terminal sweep. Every animated
      // motif keeps drawing in completed/failed/idle states; freezing those
      // made a chosen particle/fiber look stuck after a session ended.
      if (
        !dirty &&
        (!moving || (style === 'static' && !o.preview && since > 1.3)) &&
        style !== 'history'
      ) {
        counts.idleSkips += 1
        return
      }
      dirty = false
      var w = size.w
      var h = size.h
      var dpr = size.dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      if (!o.enabled || !w || !h) return
      var data = {
        activity: activity,
        history: history,
        now: nowMs,
        since: reduced() ? 2 : since,
        energy: energy
      }
      var opt = reduced() ? Object.assign({}, o, { animated: false }) : o
      var started = global.performance ? performance.now() : Date.now()
      var regions = currentRegions()
      for (var i = 0; i < regions.length; i++) {
        var region = regions[i]
        var regionOpt = region.style
          ? Object.assign({}, opt, { mode: 'uniform', style: region.style })
          : opt
        paint(ctx, region, regionOpt, clock, data)
      }
      counts.draws += 1
      stats.drawn += 1
      stats.frames += 1
      drawCost = (global.performance ? performance.now() : Date.now()) - started
      if (!o.preview && o.animated && drawCost > 18) {
        slowFrames += 1
        if (slowFrames > 20 && !degraded) {
          degraded = true
          activeFps = Math.max(20, Math.floor(activeFps / 2))
        }
      } else {
        slowFrames = 0
      }
    }

    var api = {
      update: function (patch) {
        if (dead) return
        counts.updateCalls += 1
        patch = patch || {}
        var prev = o.state
        var prevFps = o.fps
        var next = normalize(
          Object.assign({}, o, patch, {
            mapping: patch.mapping
              ? Object.assign({}, o.mapping, patch.mapping)
              : o.mapping
          })
        )
        // A synchronisation that carries no effective change must not dirty
        // the canvas: the next frame would repaint identical pixels. Keep the
        // current state and, when fps is unchanged, the pacing accumulator.
        if (next.state === prev && sameOptions(next, o)) {
          counts.updateSkips += 1
          return
        }
        o = Object.assign({}, next, { state: prev })
        if (next.state !== prev) state(next.state, patch.at)
        // Keep an auto-degraded frame cap across ordinary updates; only an
        // explicit fps change resets it.
        if (next.fps !== prevFps) {
          activeFps = o.fps
          degraded = false
          last = 0
          due = 0
        }
        invalidateGeometry()
        dirty = true
      },
      setState: function (next, at) {
        return state(next, at)
      },
      setHistory: function (entries) {
        if (dead || !Array.isArray(entries)) return
        counts.historyCalls += 1
        // Validate once and remember whether the persisted rows are already
        // ordered. Both the runtime and state() keep history ascending, so the
        // common path is a two-pointer merge instead of concat + sort, and the
        // identical replay is a straight element compare with no allocation.
        var i
        var item
        var order = true
        var prevAt = -Infinity
        for (i = 0; i < entries.length; i += 1) {
          item = entries[i]
          if (!item || !STATES[item.state] || !Number.isFinite(item.at)) continue
          if (item.at < prevAt) order = false
          prevAt = item.at
        }
        var list = entries
        if (!order) {
          list = []
          for (i = 0; i < entries.length; i += 1) {
            item = entries[i]
            if (!item || !STATES[item.state] || !Number.isFinite(item.at)) continue
            list.push(item)
          }
          list.sort(function (a, b) {
            return a.at - b.at
          })
        }
        if (list.length === history.length) {
          var same = true
          for (i = 0; i < list.length; i += 1) {
            item = list[i]
            if (!item || !STATES[item.state] || !Number.isFinite(item.at)) {
              same = false
              break
            }
            if (history[i].at !== item.at || history[i].state !== item.state) {
              same = false
              break
            }
          }
          if (same) {
            counts.historySkips += 1
            return
          }
        }
        var cursor = 0
        var additions = null
        for (i = 0; i < list.length; i += 1) {
          item = list[i]
          if (!item || !STATES[item.state] || !Number.isFinite(item.at)) continue
          while (cursor < history.length && history[cursor].at < item.at) cursor += 1
          var found = false
          for (var j = cursor; j < history.length && history[j].at === item.at; j += 1) {
            if (history[j].state === item.state) {
              found = true
              break
            }
          }
          if (found) continue
          if (additions) {
            for (var k = additions.length - 1; k >= 0 && additions[k].at === item.at; k -= 1) {
              if (additions[k].state === item.state) {
                found = true
                break
              }
            }
          }
          if (found) continue
          if (!additions) additions = []
          additions.push({ state: item.state, at: item.at })
        }
        if (!additions) {
          counts.historySkips += 1
          return
        }
        // Both sides are ascending: keep equal timestamps in history-then-new
        // order, matching the stable sort the previous implementation used.
        var merged = []
        var a = 0
        var b = 0
        while (a < history.length && b < additions.length) {
          if (history[a].at <= additions[b].at) merged.push(history[a++])
          else merged.push(additions[b++])
        }
        while (a < history.length) merged.push(history[a++])
        while (b < additions.length) merged.push(additions[b++])
        if (merged.length > 500) merged = merged.slice(merged.length - 500)
        history = merged
        if (history.length) {
          var newest = history[history.length - 1].at
          if (lastEvent === null || newest > lastEvent) lastEvent = newest
        }
        dirty = true
      },
      pushActivity: function (value) {
        if (dead || !Number.isFinite(value)) return
        activity.push(clamp(value))
        if (activity.length > 100) activity.shift()
        dirty = true
      },
      setActivitySamples: function (values) {
        if (dead) return
        counts.activityCalls += 1
        var next = Array.from(values || [])
          .filter(function (value) {
            return Number.isFinite(value)
          })
          .slice(-100)
          .map(function (value) {
            return clamp(value)
          })
        // The persisted activity window is re-fed on every synchronisation.
        // Only replace it when a sample actually differs so an idle tick does
        // not force a repaint.
        var unchanged = next.length === activity.length
        if (unchanged) {
          for (var i = 0; i < next.length; i += 1) {
            if (next[i] !== activity[i]) {
              unchanged = false
              break
            }
          }
        }
        if (unchanged) {
          counts.activitySkips += 1
          return
        }
        activity = next
        dirty = true
      },
      getHistory: function () {
        return history.map(function (item) {
          return { state: item.state, at: item.at }
        })
      },
      getActivity: function () {
        return activity.slice()
      },
      clearHistory: function () {
        history = [{ state: o.state, at: Date.now() }]
        lastEvent = history[0].at
        dirty = true
      },
      setLocalRect: function (rect) {
        counts.localRectCalls += 1
        if (!rect || !Number.isFinite(rect.x) || !Number.isFinite(rect.w)) {
          if (localRect === null) {
            counts.localRectSkips += 1
            return
          }
          localRect = null
        } else {
          var nextRect = {
            x: rect.x,
            y: rect.y || 0,
            w: Math.max(2, rect.w),
            h: rect.h || 0
          }
          if (
            localRect &&
            localRect.x === nextRect.x &&
            localRect.y === nextRect.y &&
            localRect.w === nextRect.w &&
            localRect.h === nextRect.h
          ) {
            counts.localRectSkips += 1
            return
          }
          localRect = nextRect
        }
        invalidateGeometry()
        dirty = true
      },
      reposition: function () {
        // The host box is authoritative for the reference geometry; a forced
        // read backs an explicit host reposition even when an observer is
        // installed.
        outer.measured = false
        sizeDirty = true
        resize(true)
        dirty = true
      },
      stats: function () {
        return {
          state: o.state,
          style: resolvedOf(o).style,
          visible: onScreen(),
          enabled: o.enabled,
          preview: o.preview,
          dpr: size.dpr,
          fps: activeFps,
          degraded: degraded,
          drawCost: drawCost,
          history: history.length,
          activity: activity.length,
          speed: o.speed,
          time: clock,
          energy: o.activityDynamic ? activityLevel() : 0,
          drawn: stats.drawn,
          reduced: reduced(),
          hidden: typeof document !== 'undefined' ? document.hidden === true : false,
          counters: Object.assign({}, counts)
        }
      },
      destroy: function () {
        if (dead) return
        dead = true
        remove(api)
        try {
          if (ro) ro.disconnect()
        } catch (e) {}
        try {
          if (media && media.removeEventListener) media.removeEventListener('change', invalidate)
        } catch (e) {}
        canvas.remove()
        if (changedPosition && el.style.position === 'relative') {
          el.style.position = originalPosition
        }
        mounted.delete(el)
      },
      _tick: function (ms) {
        if (dead) return
        if (!onScreen()) {
          counts.hiddenSkips += 1
          last = 0
          return
        }
        draw(ms)
      }
    }
    function invalidate() {
      dirty = true
      last = 0
      due = 0
    }
    try {
      if (media && media.addEventListener) media.addEventListener('change', invalidate)
    } catch (e) {}
    mounted.set(el, api)
    add(api)
    return api
  }

  global.OrcaStatusFX = {
    mount: mount,
    styles: STYLES,
    motifs: MOTIFS,
    states: STATES,
    positions: POSITIONS,
    defaults: DEFAULTS,
    normalize: normalize,
    resolve: resolve
  }
})(typeof window !== 'undefined' ? window : globalThis)
