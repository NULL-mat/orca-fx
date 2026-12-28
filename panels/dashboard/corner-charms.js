/*
 * FX for Orca — Corner Charms runtime core (输入框角饰).
 *
 * A classic script on purpose: the dashboard panel loads it from a
 * plugin-frame URL and the CDP injector evaluates the same source inside
 * Orca's renderer. It defines `OrcaCornerCharms` on `window`/`globalThis`.
 *
 * The renderer is one transparent overlay per real composer, driven only by
 * the six bundled WebP materials (no emoji, icon fonts or CSS shapes). It
 * never changes the composer's layout, hit area or content:
 *   - the overlay is `pointer-events:none` + `aria-hidden`, portalled out of
 *     clipped composer ancestors and positioned from the composer's rect;
 *   - every animation is a CSS transform on an isolated inner layer; paused /
 *     idle states use `animation:none`, so stopping always restores the static
 *     hanging pose instead of freezing mid-keyframe;
 *   - configurations are normalized with one shared contract so the panel
 *     preview, the config sanitiser and the injector agree on every value.
 */
;(function (root) {
  'use strict'

  var VERSION = 2

  var CHARMS = Object.freeze({
    santa: {
      label: '圣诞帽',
      file: 'santa.webp',
      anchor: [0.64, 0.68],
      bottomAnchor: [0.64, 0.29],
      origin: '60% 63%',
      animation: 'santa',
      duration: 4.8,
      aspect: 409 / 326
    },
    bell: {
      label: '复古铃铛',
      file: 'bell.webp',
      anchor: [0.46, 0.24],
      bottomAnchor: [0.46, 0.10],
      origin: '46% 13%',
      animation: 'bell',
      duration: 3.8,
      aspect: 292 / 364
    },
    seal: {
      label: '围巾小海豹',
      file: 'seal.webp',
      anchor: [0.72, 0.64],
      bottomAnchor: [0.72, 0.30],
      origin: '66% 66%',
      animation: 'seal',
      duration: 4.3,
      aspect: 459 / 319
    },
    pixelcat: {
      label: '像素小猫',
      file: 'pixelcat.webp',
      anchor: [0.76, 0.73],
      bottomAnchor: [0.76, 0.30],
      origin: '73% 75%',
      animation: 'pixelcat',
      duration: 3.2,
      aspect: 358 / 300
    },
    moon: {
      label: '月亮星坠',
      file: 'moon.webp',
      anchor: [0.64, 0.40],
      bottomAnchor: [0.64, 0.12],
      origin: '65% 25%',
      animation: 'moon',
      duration: 5.6,
      aspect: 272 / 392
    },
    pine: {
      label: '冬日松枝',
      file: 'pine.webp',
      anchor: [0.62, 0.55],
      bottomAnchor: [0.62, 0.23],
      origin: '64% 55%',
      animation: 'pine',
      duration: 6.4,
      aspect: 486 / 314
    }
  })

  var DEFAULT_CONFIG = Object.freeze({
    enabled: true,
    charm: 'santa',
    corner: 'top-right',
    size: 80,              // longest artwork dimension, CSS px
    offsetX: 0,            // horizontal offset, physical +right
    offsetY: 0,            // vertical offset, physical +down
    speed: 1,
    animation: 'auto',
    trigger: 'always',
    triggerBehavior: 'animate', // animate: static while idle; show: hidden while idle
    eventDuration: 1500,
    typingDuration: 900,
    mirrorLeft: true,
    zIndex: 100,
    respectReducedMotion: true
  })

  var CORNERS = ['top-right', 'top-left', 'bottom-right', 'bottom-left']
  var TRIGGERS = ['always', 'focus', 'typing', 'has-content', 'hover', 'working', 'send']
  var ANIMATIONS = ['auto', 'static', 'swing', 'breathe', 'bob', 'wiggle', 'pulse']
  var BEHAVIORS = ['animate', 'show']

  function clamps(value, lo, hi, fallback) {
    if (value === null || value === undefined || value === '' || typeof value === 'boolean') {
      return fallback
    }
    var number = Number(value)
    return Number.isFinite(number) ? Math.max(lo, Math.min(hi, number)) : fallback
  }

  function enumOf(value, list, fallback) {
    return typeof value === 'string' && list.indexOf(value) >= 0 ? value : fallback
  }

  function normalizeConfig(input) {
    var source = input && typeof input === 'object' ? input : {}
    var o = {}
    var key
    for (key in DEFAULT_CONFIG) o[key] = DEFAULT_CONFIG[key]
    for (key in source) o[key] = source[key]
    return {
      enabled: o.enabled !== false,
      charm: Object.prototype.hasOwnProperty.call(CHARMS, o.charm) && typeof o.charm === 'string'
        ? o.charm
        : DEFAULT_CONFIG.charm,
      corner: enumOf(o.corner, CORNERS, DEFAULT_CONFIG.corner),
      size: clamps(o.size, 32, 160, DEFAULT_CONFIG.size),
      offsetX: clamps(o.offsetX, -100, 100, DEFAULT_CONFIG.offsetX),
      offsetY: clamps(o.offsetY, -100, 100, DEFAULT_CONFIG.offsetY),
      speed: clamps(o.speed, 0.25, 3, DEFAULT_CONFIG.speed),
      animation: enumOf(o.animation, ANIMATIONS, DEFAULT_CONFIG.animation),
      trigger: enumOf(o.trigger, TRIGGERS, DEFAULT_CONFIG.trigger),
      triggerBehavior: enumOf(o.triggerBehavior, BEHAVIORS, DEFAULT_CONFIG.triggerBehavior),
      eventDuration: clamps(o.eventDuration, 250, 8000, DEFAULT_CONFIG.eventDuration),
      typingDuration: clamps(o.typingDuration, 200, 5000, DEFAULT_CONFIG.typingDuration),
      mirrorLeft: o.mirrorLeft !== false,
      zIndex: Math.round(clamps(o.zIndex, 0, 99999, DEFAULT_CONFIG.zIndex)),
      respectReducedMotion: o.respectReducedMotion !== false
    }
  }

  /**
   * Map the flat FX UI config onto the engine contract. Both the panel preview
   * and the injector use this translator, so preview and live rendering read
   * the same parameters.
   */
  function configFromUi(input, extra) {
    var source = input && typeof input === 'object' ? input : {}
    var config = {
      enabled: source.cornerCharm === true,
      charm: source.cornerCharmStyle,
      corner: source.cornerCharmCorner,
      size: source.cornerCharmSize,
      offsetX: source.cornerCharmOffsetX,
      offsetY: source.cornerCharmOffsetY,
      speed: source.cornerCharmSpeed,
      animation: source.cornerCharmAnimation,
      trigger: source.cornerCharmTrigger,
      triggerBehavior: source.cornerCharmTriggerBehavior,
      mirrorLeft: source.cornerCharmMirrorLeft,
      respectReducedMotion: source.cornerCharmRespectReducedMotion
    }
    var key
    for (key in config) {
      if (config[key] === undefined) delete config[key]
    }
    if (extra && typeof extra === 'object') {
      for (key in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, key)) config[key] = extra[key]
      }
    }
    return config
  }

  /** Pure logic, easy to test independently of DOM. */
  function deriveState(config, state, visible, reducedMotion) {
    var s = state && typeof state === 'object' ? state : {}
    var active = config.trigger === 'always' || Boolean({
      focus: s.focused,
      typing: s.typing,
      'has-content': s.hasContent,
      hover: s.hovered,
      working: s.working,
      send: s.sending
    }[config.trigger])
    var show = config.enabled && visible !== false && (config.triggerBehavior === 'animate' || active)
    return {
      active: active,
      show: show,
      animate: show && active && config.animation !== 'static' &&
        !(reducedMotion === true && config.respectReducedMotion)
    }
  }

  function resolveAnchor(config) {
    var art = CHARMS[config.charm] || CHARMS[DEFAULT_CONFIG.charm]
    var left = config.corner.indexOf('left') >= 0
    var bottom = config.corner.indexOf('bottom') === 0
    var point = bottom ? art.bottomAnchor : art.anchor
    var x = left && config.mirrorLeft ? 1 - point[0] : point[0]
    return { left: left, bottom: bottom, x: x, y: point[1], mirror: left && config.mirrorLeft }
  }

  var instances = new WeakMap()

  /**
   * @param {HTMLElement} composer real composer container
   * @param {{config?:object, assetUrls?:Record<string,string>, assetBase?:string,
   *          input?:HTMLElement, portal?:HTMLElement, state?:object}} options
   * @returns {{update:Function,setState:Function,notifySend:Function,refresh:Function,
   *           getConfig:Function,destroy:Function,element:HTMLElement}}
   */
  function mountCornerCharm(composer, options) {
    if (!composer || composer.nodeType !== 1 || !composer.ownerDocument) {
      throw new TypeError('Expected a mounted composer HTMLElement')
    }
    options = options && typeof options === 'object' ? options : {}
    var old = instances.get(composer)
    if (old) old.destroy()

    var doc = composer.ownerDocument
    var win = doc.defaultView || root
    var config = normalizeConfig(options.config)
    var destroyed = false
    var raf = 0
    var typingTimer = 0
    var sendTimer = 0
    var typingActive = false
    var sendingActive = false

    var ui = {
      focused: false,
      hovered: false,
      typing: false,
      hasContent: false,
      working: false,
      sending: false
    }
    var initial = options.state && typeof options.state === 'object' ? options.state : {}
    var uiKey
    for (uiKey in initial) {
      if (Object.prototype.hasOwnProperty.call(ui, uiKey)) ui[uiKey] = Boolean(initial[uiKey])
    }

    var root = doc.createElement('div')
    root.className = 'fx-corner-charm'
    root.setAttribute('aria-hidden', 'true')
    root.setAttribute('role', 'presentation')
    root.dataset.visible = 'false'
    root.dataset.running = 'false'
    root.dataset.active = 'false'
    root.dataset.send = 'false'

    var motion = doc.createElement('div')
    motion.className = 'fx-corner-charm__motion'

    var img = doc.createElement('img')
    img.alt = ''
    img.draggable = false
    img.className = 'fx-corner-charm__image'
    img.setAttribute('draggable', 'false')

    var particles = doc.createElement('span')
    particles.className = 'fx-corner-charm__particles'
    particles.setAttribute('aria-hidden', 'true')
    for (var index = 0; index < 4; index += 1) {
      var part = doc.createElement('i')
      part.style.setProperty('--i', String(index))
      particles.append(part)
    }

    motion.append(img, particles)
    root.append(motion)

    var portal = options.portal && options.portal.nodeType === 1
      ? options.portal
      : doc.body || doc.documentElement
    if (portal && typeof portal.append === 'function') portal.append(root)
    else if (portal) portal.appendChild(root)

    var assetBase = typeof options.assetBase === 'string' ? options.assetBase : ''
    var assetUrls = options.assetUrls && typeof options.assetUrls === 'object'
      ? options.assetUrls
      : null

    function urlFor(id) {
      if (assetUrls && typeof assetUrls[id] === 'string' && assetUrls[id]) return assetUrls[id]
      if (assetBase) {
        try {
          return new URL(CHARMS[id].file, new URL(assetBase, doc.baseURI)).href
        } catch (error) {
          return ''
        }
      }
      return ''
    }

    var lastId = null
    var imageReady = false
    var cleanups = []

    function listen(target, name, fn, opts) {
      if (!target || typeof target.addEventListener !== 'function') return
      target.addEventListener(name, fn, opts)
      cleanups.push(function () {
        try {
          target.removeEventListener(name, fn, opts)
        } catch (error) {
          /* The target or document is already gone. */
        }
      })
    }

    var media = typeof win.matchMedia === 'function'
      ? win.matchMedia('(prefers-reduced-motion: reduce)')
      : null

    function findInput() {
      if (options.input) return options.input
      if (composer.matches && composer.matches('textarea, input, [contenteditable="true"]')) {
        return composer
      }
      return composer.querySelector
        ? composer.querySelector(
            'textarea, input:not([type=hidden]), [data-native-chat-prompt-editor="true"], [data-native-chat-prompt-editor], [contenteditable="true"]'
          )
        : null
    }

    function inputText(el) {
      if (!el) return ''
      if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') return String(el.value || '')
      if (typeof el.value === 'string') return el.value
      return String(el.textContent || '')
    }

    function readInput() {
      var el = findInput()
      if (!el) return
      ui.hasContent = inputText(el).replace(/[\u200b\u200c\u200d\ufeff]/g, '').trim().length > 0
    }

    function schedule() {
      if (destroyed || raf) return
      raf = win.requestAnimationFrame(function () {
        raf = 0
        position()
      })
    }

    function render() {
      if (destroyed) return
      var def = CHARMS[config.charm] || CHARMS[DEFAULT_CONFIG.charm]
      var anchor = resolveAnchor(config)
      if (lastId !== config.charm) {
        lastId = config.charm
        imageReady = false
        root.dataset.visible = 'false'
        root.dataset.running = 'false'
        var src = urlFor(config.charm)
        if (src) {
          img.setAttribute('src', src)
        } else {
          // Avoid assigning an empty src (it would request the page itself).
          img.removeAttribute('src')
        }
        // A cached image may already be complete.
        if (img.complete && img.naturalWidth > 0) imageReady = true
      }
      root.dataset.charm = config.charm
      root.dataset.corner = config.corner
      root.dataset.animation = config.animation === 'auto' ? def.animation : config.animation
      root.style.setProperty('--fx-size', config.size + 'px')
      root.style.setProperty('--fx-anchor-x', (-anchor.x * 100) + '%')
      root.style.setProperty('--fx-anchor-y', (-anchor.y * 100) + '%')
      root.style.setProperty('--fx-mirror', anchor.mirror ? '-1' : '1')
      root.style.setProperty('--fx-origin', def.origin)
      root.style.setProperty('--fx-duration', (def.duration / config.speed) + 's')
      root.style.setProperty('--fx-event-ms', (config.eventDuration / config.speed) + 'ms')
      root.style.zIndex = String(config.zIndex)
      schedule()
    }

    function position() {
      if (destroyed) return
      if (!root.isConnected && portal && portal.isConnected && typeof portal.append === 'function') {
        portal.append(root)
      }
      var rect = composer.getBoundingClientRect()
      var style = win.getComputedStyle
        ? win.getComputedStyle(composer)
        : { visibility: 'visible', display: 'block' }
      var onScreen = composer.isConnected !== false &&
        doc.visibilityState !== 'hidden' &&
        rect.width > 0 && rect.height > 0 &&
        rect.right > 0 && rect.bottom > 0 &&
        (win.innerWidth === undefined || rect.left < win.innerWidth) &&
        (win.innerHeight === undefined || rect.top < win.innerHeight) &&
        (!style || (style.visibility !== 'hidden' && style.display !== 'none'))
      var state = deriveState(
        config,
        ui,
        onScreen && imageReady,
        Boolean(media && media.matches)
      )
      root.dataset.visible = String(state.show)
      root.dataset.running = String(state.animate)
      root.dataset.active = String(state.active)
      root.dataset.send = String(ui.sending && state.animate)
      if (!state.show) return
      var a = resolveAnchor(config)
      var left = (a.left ? rect.left : rect.right) + config.offsetX
      var top = (a.bottom ? rect.bottom : rect.top) + config.offsetY
      root.style.left = left + 'px'
      root.style.top = top + 'px'
    }

    function clearSendTimer() {
      if (sendTimer) {
        win.clearTimeout(sendTimer)
        sendTimer = 0
      }
    }

    function clearTypingTimer() {
      if (typingTimer) {
        win.clearTimeout(typingTimer)
        typingTimer = 0
      }
    }

    function notifySend() {
      if (destroyed) return
      sendingActive = true
      ui.sending = true
      clearSendTimer()
      sendTimer = win.setTimeout(function () {
        sendTimer = 0
        sendingActive = false
        ui.sending = false
        schedule()
      }, config.eventDuration / config.speed)
      schedule()
    }

    function setState(next) {
      if (destroyed) return
      var source = next && typeof next === 'object' ? next : {}
      var keys = ['focused', 'hovered', 'typing', 'hasContent', 'working', 'sending']
      for (var i = 0; i < keys.length; i += 1) {
        var key = keys[i]
        if (key in source) ui[key] = Boolean(source[key])
      }
      if ('sending' in source && !ui.sending) {
        sendingActive = false
        clearSendTimer()
      }
      schedule()
    }

    function onTyping() {
      if (destroyed) return
      readInput()
      typingActive = true
      ui.typing = true
      clearTypingTimer()
      typingTimer = win.setTimeout(function () {
        typingTimer = 0
        typingActive = false
        ui.typing = false
        schedule()
      }, config.typingDuration / config.speed)
      schedule()
    }

    function onImageLoad() {
      if (destroyed) return
      imageReady = true
      root.dataset.failed = 'false'
      schedule()
    }

    function onImageError() {
      if (destroyed) return
      imageReady = false
      root.dataset.failed = 'true'
      schedule()
    }

    function onFocusOut() {
      if (destroyed) return
      var check = function () {
        if (destroyed) return
        ui.focused = Boolean(doc.activeElement && composer.contains(doc.activeElement))
        schedule()
      }
      if (typeof win.queueMicrotask === 'function') win.queueMicrotask(check)
      else Promise.resolve().then(check)
    }

    listen(img, 'load', onImageLoad)
    listen(img, 'error', onImageError)
    listen(composer, 'focusin', function () {
      ui.focused = true
      schedule()
    })
    listen(composer, 'focusout', onFocusOut)
    listen(composer, 'pointerenter', function () {
      ui.hovered = true
      schedule()
    })
    listen(composer, 'pointerleave', function () {
      ui.hovered = false
      schedule()
    })
    listen(composer, 'input', onTyping)
    listen(composer, 'compositionupdate', onTyping)
    listen(win, 'resize', schedule, { passive: true })
    listen(win, 'scroll', schedule, { passive: true, capture: true })
    listen(doc, 'visibilitychange', schedule)
    if (media) {
      if (typeof media.addEventListener === 'function') {
        listen(media, 'change', schedule)
      } else if (typeof media.addListener === 'function') {
        media.addListener(schedule)
        cleanups.push(function () {
          try {
            media.removeListener(schedule)
          } catch (error) {
            /* The media query belongs to a closed window. */
          }
        })
      }
    }
    if (typeof win.ResizeObserver === 'function') {
      var ro = new win.ResizeObserver(schedule)
      try {
        ro.observe(composer)
        if (composer.parentElement) ro.observe(composer.parentElement)
      } catch (error) {
        /* A stub observer may not accept the node. */
      }
      cleanups.push(function () {
        try {
          ro.disconnect()
        } catch (error) {}
      })
    }
    if (typeof win.IntersectionObserver === 'function') {
      var io = new win.IntersectionObserver(schedule)
      try {
        io.observe(composer)
      } catch (error) {}
      cleanups.push(function () {
        try {
          io.disconnect()
        } catch (error) {}
      })
    }
    // ResizeObserver will not catch pure translations; an inexpensive fallback
    // catches layout shifts while the document is visible.
    var timer = win.setInterval(function () {
      if (!destroyed && doc.visibilityState !== 'hidden' && config.enabled) schedule()
    }, 250)
    cleanups.push(function () {
      win.clearInterval(timer)
    })

    ui.focused = Boolean(doc.activeElement && composer.contains(doc.activeElement))
    readInput()
    render()

    function destroy() {
      if (destroyed) return
      destroyed = true
      if (raf) {
        try {
          win.cancelAnimationFrame(raf)
        } catch (error) {}
        raf = 0
      }
      clearTypingTimer()
      clearSendTimer()
      typingActive = false
      sendingActive = false
      for (var i = 0; i < cleanups.length; i += 1) {
        try {
          cleanups[i]()
        } catch (error) {}
      }
      cleanups.length = 0
      if (root.parentNode) root.parentNode.removeChild(root)
      else if (typeof root.remove === 'function') root.remove()
      if (instances.get(composer) === api) instances.delete(composer)
    }

    var api = {
      version: VERSION,
      element: root,
      update: function (patch) {
        if (destroyed) return
        var merged = {}
        var key
        for (key in config) merged[key] = config[key]
        if (patch && typeof patch === 'object') {
          for (key in patch) merged[key] = patch[key]
        }
        config = normalizeConfig(merged)
        render()
      },
      setState: setState,
      notifySend: notifySend,
      refresh: function () {
        if (destroyed) return
        readInput()
        schedule()
      },
      getConfig: function () {
        var copy = {}
        for (var key in config) copy[key] = config[key]
        return copy
      },
      diagnostics: function () {
        return {
          version: VERSION,
          charm: config.charm,
          visible: root.dataset.visible === 'true',
          running: root.dataset.running === 'true',
          active: root.dataset.active === 'true',
          imageReady: imageReady,
          typing: typingActive,
          sending: sendingActive
        }
      },
      destroy: destroy
    }

    instances.set(composer, api)
    return api
  }

  var api = {
    version: VERSION,
    CHARMS: CHARMS,
    DEFAULT_CONFIG: DEFAULT_CONFIG,
    CORNERS: Object.freeze(CORNERS.slice()),
    TRIGGERS: Object.freeze(TRIGGERS.slice()),
    ANIMATIONS: Object.freeze(ANIMATIONS.slice()),
    normalizeConfig: normalizeConfig,
    configFromUi: configFromUi,
    deriveState: deriveState,
    resolveAnchor: resolveAnchor,
    mountCornerCharm: mountCornerCharm
  }

  if (typeof module === 'object' && module && module.exports) module.exports = api
  root.OrcaCornerCharms = api
  if (root.window) root.window.OrcaCornerCharms = api
})(
  typeof window !== 'undefined'
    ? window
    : typeof globalThis !== 'undefined'
      ? globalThis
      : this
)
