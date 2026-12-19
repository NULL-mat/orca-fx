/*
 * Caret Glow runtime.
 *
 * A classic script on purpose: the dashboard panel is loaded from a file:// URL
 * (where ES modules are blocked) and the CDP injector evaluates this file as a
 * string inside Orca's renderer. It defines `window.OrcaCaretGlow`.
 *
 * The effect is drawn on a transparent overlay canvas that follows the real
 * text caret in Orca's chat composer (a Tiptap / ProseMirror contenteditable
 * element), or a textarea/input via the mirror technique in the panel preview.
 *
 * Layers, back to front:
 *   - outer diffuse halo and (per style) aurora flows / pixel field;
 *   - a directional energy band and faint movement trail;
 *   - a very low-alpha local illumination that brightens nearby text;
 *   - fine stardust particles;
 *   - a bright inner halo and a crisp silver-white vertical core line.
 *
 * The runtime never stores prompt text, never mutates the editor content or
 * selection and never intercepts input events: every listener is passive and
 * reads geometry only. `attach(options)` owns one canvas, its listeners and its
 * observers; `dispose()` removes everything it created.
 */
;(function (root) {
  'use strict'

  /*
   * Bump whenever this engine's behaviour changes. The injector reuses an
   * already-attached controller only when its version matches the freshly
   * evaluated engine, so without a bump a hot re-apply would keep the old
   * code (and the old frame pacing) running inside Orca.
   */
  var VERSION = 3
  var DEFAULTS = {
    enabled: true,
    style: 'soft-glow',
    theme: 'coolWhite',
    color: '#c4b5fd',
    form: 'symmetric',
    trigger: 'content',
    width: 2,
    brightness: 88,
    innerGlow: 65,
    outerGlow: 55,
    trailLength: 45,
    trailDecay: 55,
    particleDensity: 45,
    breathRate: 0.6,
    opacity: 95,
    smoothing: 55,
    seed: 1
  }
  var STYLES = [
    'soft-glow',
    'energy-trail',
    'stardust',
    'pulse',
    'aurora',
    'pixel',
    'liquid-light'
  ]
  var THEMES = [
    'coolWhite',
    'blueViolet',
    'iceBlue',
    'aurora',
    'sunset',
    'rainbow',
    'custom'
  ]
  var FORMS = ['symmetric', 'directional', 'bidirectional', 'focused']
  var TRIGGERS = ['content', 'focus']

  /**
   * The overlay paints once per animation frame. A fixed low cap (30 fps) made
   * the halo step in 33 ms increments while the native caret moved at the
   * display refresh rate, which reads as stutter no matter how cheap a frame
   * is; a full frame costs ~0.2 ms, so following the display is the right
   * trade-off while the effect is active.
   */
  var MAX_DPR = 2
  var TAU = Math.PI * 2
  /** Padding around the editor, room for the halo, band and trail. */
  var MARGIN_LEFT = 150
  var MARGIN_RIGHT = 260
  var MARGIN_TOP = 120
  var MARGIN_BOTTOM = 100
  /** A caret jump further than this resets the trail instead of drawing across. */
  var JUMP_RESET = 170
  var MAX_PARTICLES = 72
  var MAX_TRAIL_POINTS = 90
  var EDITOR_SELECTORS = [
    '[data-native-chat-prompt-editor="true"]',
    '[data-native-chat-prompt-editor]'
  ]

  var THEME_PALETTES = {
    coolWhite: {
      core: '#ffffff',
      inner: '#e6edff',
      outer: '#8f9bff',
      accent: '#c4b5fd',
      band: '#b9c7ff',
      aurora: ['#eef3ff', '#b9c7ff', '#c4b5fd', '#8b9bff']
    },
    blueViolet: {
      core: '#ffffff',
      inner: '#c4b5fd',
      outer: '#6d5cff',
      accent: '#8b5cf6',
      band: '#a78bfa',
      aurora: ['#c4b5fd', '#818cf8', '#7c3aed', '#38bdf8']
    },
    iceBlue: {
      core: '#f5fdff',
      inner: '#a5e8ff',
      outer: '#3b82f6',
      accent: '#7dd3fc',
      band: '#93c5fd',
      aurora: ['#e0fbff', '#7dd3fc', '#3b82f6', '#6366f1']
    },
    aurora: {
      core: '#ffffff',
      inner: '#7dffd4',
      outer: '#a78bfa',
      accent: '#5eead4',
      band: '#7dd3fc',
      aurora: ['#6ee7b7', '#38bdf8', '#a78bfa', '#f0abfc']
    },
    sunset: {
      core: '#fff8f0',
      inner: '#ffb38a',
      outer: '#c084fc',
      accent: '#fb7185',
      band: '#fdba74',
      aurora: ['#fdba74', '#fb7185', '#c084fc', '#60a5fa']
    },
    rainbow: {
      core: '#ffffff',
      inner: '#ffe29a',
      outer: '#a5b4fc',
      accent: '#f0abfc',
      band: '#7dd3fc',
      aurora: ['#ff9a9a', '#ffd68c', '#c6f696', '#82dedc', '#94aeff', '#d6a0ff']
    }
  }

  var STYLE_PROFILES = {
    'soft-glow': {
      trail: 0.34,
      particle: 0.3,
      aurora: false,
      pixel: false,
      liquid: false,
      band: 1,
      halo: 1,
      breathAmp: 0.12
    },
    'energy-trail': {
      trail: 1,
      particle: 0.36,
      aurora: false,
      pixel: false,
      liquid: false,
      band: 1.25,
      halo: 0.96,
      breathAmp: 0.1
    },
    stardust: {
      trail: 0.38,
      particle: 1.6,
      aurora: false,
      pixel: false,
      liquid: false,
      band: 0.95,
      halo: 1,
      breathAmp: 0.12
    },
    pulse: {
      trail: 0.3,
      particle: 0.24,
      aurora: false,
      pixel: false,
      liquid: false,
      band: 0.95,
      halo: 1.1,
      breathAmp: 0.42
    },
    aurora: {
      trail: 0.46,
      particle: 0.68,
      aurora: true,
      pixel: false,
      liquid: false,
      band: 1.08,
      halo: 1.16,
      breathAmp: 0.14
    },
    pixel: {
      trail: 0.42,
      particle: 0.26,
      aurora: false,
      pixel: true,
      liquid: false,
      band: 0.9,
      halo: 0.86,
      breathAmp: 0.12
    },
    'liquid-light': {
      trail: 0.72,
      particle: 0.3,
      aurora: false,
      pixel: false,
      liquid: true,
      band: 1,
      halo: 1.06,
      breathAmp: 0.1
    }
  }

  var FORM_PROFILES = {
    symmetric: {
      outerRx: 1,
      outerRy: 1,
      innerRx: 1,
      innerRy: 1.3,
      shift: 0,
      bandLen: 0.7,
      bandAlpha: 0.72,
      leftBand: false,
      reach: 1
    },
    directional: {
      outerRx: 0.92,
      outerRy: 0.95,
      innerRx: 0.92,
      innerRy: 1.18,
      shift: 0.5,
      bandLen: 1.35,
      bandAlpha: 1.15,
      leftBand: false,
      reach: 1.02
    },
    bidirectional: {
      outerRx: 1.38,
      outerRy: 0.95,
      innerRx: 1.24,
      innerRy: 1.18,
      shift: 0,
      bandLen: 0.9,
      bandAlpha: 0.85,
      leftBand: true,
      reach: 1.12
    },
    focused: {
      outerRx: 0.62,
      outerRy: 0.68,
      innerRx: 0.8,
      innerRy: 0.95,
      shift: 0,
      bandLen: 0.38,
      bandAlpha: 0.4,
      leftBand: false,
      reach: 0.66
    }
  }

  /* -- small maths / colour helpers --------------------------------------- */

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

  function clamp01(value) {
    return Math.min(1, Math.max(0, value))
  }

  function round2(value) {
    return Math.round(value * 100) / 100
  }

  function normalizeHex(value, fallback) {
    var fb = typeof fallback === 'string' ? fallback : DEFAULTS.color
    if (typeof value !== 'string') return fb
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
    return fb
  }

  function parseHex(value) {
    var text = normalizeHex(value, '#ffffff').slice(1)
    return {
      r: parseInt(text.slice(0, 2), 16),
      g: parseInt(text.slice(2, 4), 16),
      b: parseInt(text.slice(4, 6), 16)
    }
  }

  function channelHex(value) {
    var n = Math.max(0, Math.min(255, Math.round(value)))
    return (n < 16 ? '0' : '') + n.toString(16)
  }

  function rgbToHex(r, g, b) {
    return '#' + channelHex(r) + channelHex(g) + channelHex(b)
  }

  function mixHex(a, b, amount) {
    var ca = parseHex(a)
    var cb = parseHex(b)
    var t = clamp01(amount)
    return rgbToHex(
      ca.r + (cb.r - ca.r) * t,
      ca.g + (cb.g - ca.g) * t,
      ca.b + (cb.b - ca.b) * t
    )
  }

  /**
   * `rgba()` runs hundreds of times per frame (trail segments, particle
   * layers, gradient stops). Parse each colour once and memoise the string for
   * a quantised opacity so steady-state frames allocate almost nothing.
   */
  var COLOR_CACHE = Object.create(null)
  var COLOR_CACHE_SIZE = 0
  var COLOR_CACHE_LIMIT = 4096

  function rgba(hex, alpha) {
    var level = Math.round(clamp01(alpha) * 255)
    var key = hex + '/' + level
    var cached = COLOR_CACHE[key]
    if (cached !== undefined) return cached
    var c = parseHex(hex)
    var value =
      'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + (level / 255).toFixed(3) + ')'
    if (COLOR_CACHE_SIZE >= COLOR_CACHE_LIMIT) {
      COLOR_CACHE = Object.create(null)
      COLOR_CACHE_SIZE = 0
    }
    COLOR_CACHE[key] = value
    COLOR_CACHE_SIZE += 1
    return value
  }

  function oneOf(value, allowed, fallback) {
    return typeof value === 'string' && allowed.indexOf(value) >= 0 ? value : fallback
  }

  function mulberry32(seed) {
    var state = (Number(seed) || 0) >>> 0
    return function random() {
      state = (state + 0x6d2b79f5) | 0
      var t = Math.imul(state ^ (state >>> 15), 1 | state)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  function hash2(x, y, seed) {
    var n =
      Math.imul(x | 0, 374761393) +
      Math.imul(y | 0, 668265263) +
      Math.imul(seed | 0, 1442695041)
    n = Math.imul(n ^ (n >>> 13), 1274126177)
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296
  }

  function normalizeConfig(raw) {
    var input = raw && typeof raw === 'object' ? raw : {}
    return {
      enabled: input.enabled !== false,
      style: oneOf(input.style, STYLES, DEFAULTS.style),
      theme: oneOf(input.theme, THEMES, DEFAULTS.theme),
      color: normalizeHex(input.color, DEFAULTS.color),
      form: oneOf(input.form, FORMS, DEFAULTS.form),
      trigger: oneOf(input.trigger, TRIGGERS, DEFAULTS.trigger),
      width: clampNum(input.width, DEFAULTS.width, 1, 5),
      brightness: clampNum(input.brightness, DEFAULTS.brightness, 0, 100),
      innerGlow: clampNum(input.innerGlow, DEFAULTS.innerGlow, 0, 100),
      outerGlow: clampNum(input.outerGlow, DEFAULTS.outerGlow, 0, 100),
      trailLength: clampNum(input.trailLength, DEFAULTS.trailLength, 0, 100),
      trailDecay: clampNum(input.trailDecay, DEFAULTS.trailDecay, 0, 100),
      particleDensity: clampNum(input.particleDensity, DEFAULTS.particleDensity, 0, 100),
      breathRate: clampNum(input.breathRate, DEFAULTS.breathRate, 0.2, 2),
      opacity: clampNum(input.opacity, DEFAULTS.opacity, 0, 100),
      smoothing: clampNum(input.smoothing, DEFAULTS.smoothing, 0, 100),
      seed: isFinite(Number(input.seed)) ? Math.floor(Number(input.seed)) : DEFAULTS.seed
    }
  }

  function paletteFor(theme, customColor) {
    if (theme === 'custom') {
      var base = normalizeHex(customColor, DEFAULTS.color)
      var inner = mixHex(base, '#ffffff', 0.55)
      var outer = mixHex(base, '#6d5cff', 0.35)
      var band = mixHex(base, '#ffffff', 0.35)
      return {
        theme: 'custom',
        core: '#ffffff',
        inner: inner,
        outer: outer,
        accent: base,
        band: band,
        aurora: [inner, base, outer, mixHex(base, '#60a5fa', 0.5)]
      }
    }
    var source = THEME_PALETTES[theme] || THEME_PALETTES.coolWhite
    var palette = {
      theme: THEME_PALETTES[theme] ? theme : 'coolWhite',
      core: source.core,
      inner: source.inner,
      outer: source.outer,
      accent: source.accent,
      band: source.band,
      aurora: source.aurora.slice()
    }
    return palette
  }

  function styleProfile(style) {
    var source = STYLE_PROFILES[style] || STYLE_PROFILES['soft-glow']
    return {
      trail: source.trail,
      particle: source.particle,
      aurora: source.aurora,
      pixel: source.pixel,
      liquid: source.liquid,
      band: source.band,
      halo: source.halo,
      breathAmp: source.breathAmp
    }
  }

  function formProfile(form) {
    var source = FORM_PROFILES[form] || FORM_PROFILES.symmetric
    return {
      outerRx: source.outerRx,
      outerRy: source.outerRy,
      innerRx: source.innerRx,
      innerRy: source.innerRy,
      shift: source.shift,
      bandLen: source.bandLen,
      bandAlpha: source.bandAlpha,
      leftBand: source.leftBand,
      reach: source.reach
    }
  }

  /* -- editor helpers ------------------------------------------------------ */

  function getDoc() {
    if (root.document) return root.document
    if (typeof document !== 'undefined') return document
    return null
  }

  function findEditor(doc) {
    if (!doc || typeof doc.querySelector !== 'function') return null
    for (var index = 0; index < EDITOR_SELECTORS.length; index += 1) {
      var found = doc.querySelector(EDITOR_SELECTORS[index])
      if (found) return found
    }
    return null
  }

  function isTextControl(editor) {
    if (!editor) return false
    var tag = String(editor.tagName || '').toUpperCase()
    return tag === 'TEXTAREA' || tag === 'INPUT'
  }

  function isElementInside(editor, node) {
    if (!editor || !node) return false
    if (node === editor) return true
    if (typeof editor.contains === 'function') {
      try {
        return editor.contains(node)
      } catch (error) {
        return false
      }
    }
    return false
  }

  function editorFocused(editor, doc) {
    if (!editor) return false
    var active = doc && doc.activeElement
    if (active && (active === editor || isElementInside(editor, active))) return true
    if (editor.classList && typeof editor.classList.contains === 'function') {
      // ProseMirror marks the focused editor with a class even when the host
      // webview keeps focus on a wrapper element.
      if (editor.classList.contains('ProseMirror-focused')) return true
    }
    return false
  }

  /**
   * Content = the editor has non-whitespace text; focus = editor focused. A
   * caret only exists while the editor is focused, so both triggers require
   * focus and the caret glow fades out when focus leaves the editor. The text
   * itself is never stored; only this boolean is computed.
   */
  function editorHasContent(editor) {
    if (!editor) return false
    var raw = isTextControl(editor) ? editor.value : editor.textContent
    return (
      String(raw || '')
        .replace(/[​‌‍﻿]/g, '')
        .trim().length > 0
    )
  }

  function computeActive(config, doc, editorOverride) {
    if (!config || config.enabled === false) return false
    var editor = editorOverride || findEditor(doc)
    if (!editor) return false
    if (!editorFocused(editor, doc)) return false
    if (config.trigger === 'focus') return true
    return editorHasContent(editor)
  }

  /* -- caret geometry ------------------------------------------------------ */

  function computedStyleOf(editor) {
    if (!editor) return null
    try {
      if (typeof root.getComputedStyle === 'function') {
        return root.getComputedStyle(editor)
      }
      if (typeof getComputedStyle === 'function') return getComputedStyle(editor)
    } catch (error) {
      return null
    }
    return null
  }

  function parsePx(value) {
    var number = parseFloat(value)
    return isFinite(number) ? number : 0
  }

  function lineHeightOf(editor) {
    var style = computedStyleOf(editor)
    if (style) {
      var lh = style.lineHeight
      if (typeof lh === 'string' && lh !== 'normal') {
        var parsed = parseFloat(lh)
        if (isFinite(parsed) && parsed > 0) return parsed
      } else if (typeof lh === 'number' && isFinite(lh) && lh > 0) {
        return lh
      }
      var fs = parseFloat(style.fontSize)
      if (isFinite(fs) && fs > 0) return fs * 1.35
    }
    return 20
  }

  function validRect(rect) {
    if (!rect || typeof rect !== 'object') return null
    var left =
      rect.left !== undefined
        ? Number(rect.left)
        : rect.x !== undefined
          ? Number(rect.x)
          : NaN
    var top =
      rect.top !== undefined
        ? Number(rect.top)
        : rect.y !== undefined
          ? Number(rect.y)
          : NaN
    var width =
      rect.width !== undefined
        ? Number(rect.width)
        : isFinite(Number(rect.right)) && isFinite(left)
          ? Number(rect.right) - left
          : NaN
    var height =
      rect.height !== undefined
        ? Number(rect.height)
        : isFinite(Number(rect.bottom)) && isFinite(top)
          ? Number(rect.bottom) - top
          : NaN
    if (
      !isFinite(left) ||
      !isFinite(top) ||
      !isFinite(width) ||
      !isFinite(height)
    ) {
      return null
    }
    width = Math.max(0, width)
    height = Math.max(0, height)
    if (width === 0 && height === 0) return null
    return {
      left: left,
      top: top,
      width: width,
      height: height,
      right: left + width,
      bottom: top + height
    }
  }

  function elementRect(element) {
    if (!element || typeof element.getBoundingClientRect !== 'function') return null
    try {
      return validRect(element.getBoundingClientRect())
    } catch (error) {
      return null
    }
  }

  function rangeRect(range) {
    if (!range) return null
    try {
      if (typeof range.getBoundingClientRect === 'function') {
        var rect = validRect(range.getBoundingClientRect())
        if (rect) return rect
      }
      if (typeof range.getClientRects === 'function') {
        var list = range.getClientRects()
        var length = list && typeof list.length === 'number' ? list.length : 0
        for (var index = 0; index < length; index += 1) {
          var item = validRect(list[index])
          if (item) return item
        }
      }
    } catch (error) {
      return null
    }
    return null
  }

  function createRange(doc) {
    if (!doc || typeof doc.createRange !== 'function') return null
    try {
      return doc.createRange()
    } catch (error) {
      return null
    }
  }

  function measureRange(doc, startNode, startOffset, endNode, endOffset) {
    var range = createRange(doc)
    if (!range) return null
    try {
      if (typeof range.setStart === 'function') range.setStart(startNode, startOffset)
      if (typeof range.setEnd === 'function') range.setEnd(endNode, endOffset)
    } catch (error) {
      return null
    }
    return rangeRect(range)
  }

  function fallbackCaret(editor, doc) {
    var rect = elementRect(editor)
    if (!rect) return null
    var style = computedStyleOf(editor)
    var padLeft = parsePx(style && style.paddingLeft) + parsePx(style && style.borderLeftWidth)
    var padTop = parsePx(style && style.paddingTop) + parsePx(style && style.borderTopWidth)
    var scrollLeft = isTextControl(editor) ? Number(editor.scrollLeft) || 0 : 0
    var scrollTop = isTextControl(editor) ? Number(editor.scrollTop) || 0 : 0
    var height = lineHeightOf(editor)
    return {
      collapsed: true,
      x: rect.left + padLeft - scrollLeft,
      top: rect.top + padTop - scrollTop,
      height: height,
      source: 'editor-fallback'
    }
  }

  function measurePoint(doc, editor, node, offset) {
    if (!node) return null
    if (node.nodeType === 3 || typeof node.nodeValue === 'string') {
      var length = typeof node.length === 'number' ? node.length : String(node.nodeValue || '').length
      if (length > 0) {
        // Prefer the char before the caret: at a soft-wrap boundary its right
        // edge is the end of the previous visual line, which is where the
        // caret sits. At offset 0 measure the following char instead.
        if (offset > 0) {
          var before = measureRange(doc, node, offset - 1, node, offset)
          if (before) {
            return {
              x: before.right,
              top: before.top,
              height: before.height,
              source: 'char-before'
            }
          }
        }
        if (offset < length) {
          var after = measureRange(doc, node, offset, node, offset + 1)
          if (after) {
            return {
              x: after.left,
              top: after.top,
              height: after.height,
              source: 'char-after'
            }
          }
        }
      }
    }
    var children = node.childNodes
    if (children && typeof children.length === 'number') {
      var child = children[offset] || children[offset - 1]
      if (child) {
        var atEnd = offset >= children.length
        var childRect = null
        if (child.nodeType === 1 || typeof child.getBoundingClientRect === 'function') {
          childRect = elementRect(child)
        } else if (child.nodeType === 3) {
          var cLen = typeof child.length === 'number' ? child.length : String(child.nodeValue || '').length
          if (cLen > 0) {
            childRect = atEnd
              ? measureRange(doc, child, cLen - 1, child, cLen)
              : measureRange(doc, child, 0, child, 1)
            if (childRect && !atEnd) {
              childRect = {
                left: childRect.left,
                right: childRect.left,
                top: childRect.top,
                height: childRect.height
              }
            }
          }
        }
        if (childRect) {
          return {
            x: atEnd ? childRect.right : childRect.left,
            top: childRect.top,
            height: childRect.height || lineHeightOf(editor),
            source: 'child'
          }
        }
      }
    }
    if (node.nodeType === 1) {
      var own = elementRect(node)
      if (own) {
        return {
          x: own.left,
          top: own.top,
          height: own.height || lineHeightOf(editor),
          source: 'node'
        }
      }
    }
    return null
  }

  function resolveContentEditableCaret(editor, doc) {
    var selection = null
    if (doc) {
      if (typeof doc.getSelection === 'function') selection = doc.getSelection()
      else if (root.getSelection) selection = root.getSelection()
    }
    if (!selection || !selection.rangeCount) return fallbackCaret(editor, doc)
    var range = null
    try {
      range =
        typeof selection.getRangeAt === 'function'
          ? selection.getRangeAt(0)
          : selection.rangeCount > 0
            ? selection.getRangeAt(0)
            : null
    } catch (error) {
      range = null
    }
    if (!range || !range.startContainer) return fallbackCaret(editor, doc)
    var startNode = range.startContainer || selection.anchorNode
    if (!isElementInside(editor, startNode)) return fallbackCaret(editor, doc)
    var collapsed = !(
      selection.isCollapsed === false ||
      range.collapsed === false
    )
    if (!collapsed) {
      return {
        collapsed: false,
        x: 0,
        top: 0,
        height: lineHeightOf(editor),
        source: 'selection'
      }
    }
    var rect = rangeRect(range)
    if (rect) {
      var height = rect.height
      if (height < 6) height = lineHeightOf(editor)
      return {
        collapsed: true,
        x: rect.left,
        top: rect.top,
        height: height,
        source: 'range'
      }
    }
    var offset =
      typeof range.startOffset === 'number'
        ? range.startOffset
        : typeof selection.anchorOffset === 'number'
          ? selection.anchorOffset
          : 0
    var point = measurePoint(doc, editor, startNode, offset)
    if (point) {
      var pointHeight = point.height
      if (!isFinite(pointHeight) || pointHeight < 6) pointHeight = lineHeightOf(editor)
      return {
        collapsed: true,
        x: point.x,
        top: point.top,
        height: pointHeight,
        source: point.source
      }
    }
    return fallbackCaret(editor, doc)
  }

  function setMirrorStyle(element, key, value) {
    try {
      element.style[key] = value
    } catch (error) {
      /* A stub element may not accept every style key. */
    }
  }

  /**
   * Textarea / input caret via a hidden mirror. The marker is a zero-width
   * inline-block whose left/top land exactly on the caret position inside the
   * wrapped text. Only the prefix up to the selection is ever mirrored.
   */
  function measureMirror(editor, before, doc) {
    if (!doc || typeof doc.createElement !== 'function' || !doc.body) return null
    var style = computedStyleOf(editor)
    var editorRect = elementRect(editor)
    if (!editorRect || !style) return fallbackCaret(editor, doc)
    var mirror = null
    try {
      mirror = doc.createElement('div')
      var lineHeight = lineHeightOf(editor)
      var lineHeightText =
        typeof style.lineHeight === 'string' && style.lineHeight !== 'normal'
          ? style.lineHeight
          : lineHeight + 'px'
      var width = Number(editor.clientWidth) || Number(parsePx(style.width)) || editorRect.width
      if (!isFinite(width) || width <= 0) width = editorRect.width
      var css = {
        position: 'absolute',
        visibility: 'hidden',
        pointerEvents: 'none',
        top: '-9999px',
        left: '-9999px',
        whiteSpace: 'pre-wrap',
        overflowWrap: style.overflowWrap || style.wordWrap || 'break-word',
        wordBreak: style.wordBreak || 'break-word',
        fontFamily: style.fontFamily || 'sans-serif',
        fontSize: style.fontSize || '14px',
        fontWeight: style.fontWeight || '400',
        fontStyle: style.fontStyle || 'normal',
        fontVariant: style.fontVariant || 'normal',
        letterSpacing: style.letterSpacing || 'normal',
        lineHeight: lineHeightText,
        textTransform: style.textTransform || 'none',
        textIndent: style.textIndent || '0px',
        paddingTop: style.paddingTop || '0px',
        paddingRight: style.paddingRight || '0px',
        paddingBottom: style.paddingBottom || '0px',
        paddingLeft: style.paddingLeft || '0px',
        border: '0',
        margin: '0',
        boxSizing: 'border-box',
        width: width + 'px',
        height: 'auto',
        overflow: 'hidden'
      }
      for (var key in css) {
        if (Object.prototype.hasOwnProperty.call(css, key)) {
          setMirrorStyle(mirror, key, css[key])
        }
      }
      mirror.textContent = before
      var marker = doc.createElement('span')
      setMirrorStyle(marker, 'display', 'inline-block')
      setMirrorStyle(marker, 'width', '0px')
      setMirrorStyle(marker, 'height', lineHeight + 'px')
      setMirrorStyle(marker, 'lineHeight', lineHeight + 'px')
      setMirrorStyle(marker, 'verticalAlign', 'top')
      setMirrorStyle(marker, 'overflow', 'hidden')
      marker.textContent = '​'
      if (typeof mirror.appendChild === 'function') mirror.appendChild(marker)
      if (typeof doc.body.appendChild === 'function') doc.body.appendChild(mirror)
      var mirrorRect = elementRect(mirror)
      var markerRect = elementRect(marker)
      if (!mirrorRect || !markerRect) return null
      var scrollLeft = Number(editor.scrollLeft) || 0
      var scrollTop = Number(editor.scrollTop) || 0
      var clientLeft = Number(editor.clientLeft) || 0
      var clientTop = Number(editor.clientTop) || 0
      var height = markerRect.height || lineHeight
      return {
        x: editorRect.left + clientLeft + (markerRect.left - mirrorRect.left) - scrollLeft,
        top: editorRect.top + clientTop + (markerRect.top - mirrorRect.top) - scrollTop,
        height: height,
        source: 'mirror'
      }
    } catch (error) {
      return null
    } finally {
      if (mirror) {
        try {
          if (mirror.parentNode && typeof mirror.parentNode.removeChild === 'function') {
            mirror.parentNode.removeChild(mirror)
          } else if (doc.body && typeof doc.body.removeChild === 'function') {
            doc.body.removeChild(mirror)
          }
        } catch (error) {
          /* Already detached. */
        }
      }
    }
  }

  function resolveTextareaCaret(editor, doc, preview) {
    var start =
      typeof editor.selectionStart === 'number' ? editor.selectionStart : null
    var end =
      typeof editor.selectionEnd === 'number' ? editor.selectionEnd : start
    if (start === null) return fallbackCaret(editor, doc)
    var collapsed = end === null || end === start
    if (!collapsed && !preview) {
      return {
        collapsed: false,
        x: 0,
        top: 0,
        height: lineHeightOf(editor),
        source: 'selection'
      }
    }
    var value = typeof editor.value === 'string' ? editor.value : ''
    var caretIndex = collapsed || editor.selectionDirection === 'backward' ? start : end
    var before = value.slice(0, caretIndex)
    var mirror = measureMirror(editor, before, doc)
    if (mirror) {
      return {
        collapsed: true,
        x: mirror.x,
        top: mirror.top,
        height: mirror.height,
        source: 'mirror'
      }
    }
    return fallbackCaret(editor, doc)
  }

  /**
   * Resolve the caret geometry in viewport coordinates. Priority:
   * contenteditable Selection/Range rect -> adjacent char / child element rect
   * -> textarea mirror -> editor rect fallback. Never mutates selection or DOM
   * content; the mirror is detached synchronously.
   */
  function resolveCaret(editor, doc, options) {
    if (!editor) return null
    var documentRef = doc || getDoc()
    var editorRect = elementRect(editor)
    if (!editorRect) return null
    if (editorRect.width <= 0 && editorRect.height <= 0) return null
    var result
    if (isTextControl(editor)) result = resolveTextareaCaret(editor, documentRef, options?.preview)
    else result = resolveContentEditableCaret(editor, documentRef)
    if (!result) return null
    if (result.collapsed === false) return result
    if (!isFinite(result.x) || !isFinite(result.top)) {
      return fallbackCaret(editor, documentRef)
    }
    if (!isFinite(result.height) || result.height <= 0) {
      result.height = lineHeightOf(editor)
    }
    result.x = round2(result.x)
    result.top = round2(result.top)
    result.height = round2(result.height)
    return result
  }

  /* -- drawing ------------------------------------------------------------- */

  function radialGlow(ctx, cx, cy, rx, ry, stops, rotation) {
    if (!ctx || !(rx > 0) || !(ry > 0)) return
    if (!stops || !stops.length) return
    ctx.save()
    ctx.translate(cx, cy)
    if (rotation) ctx.rotate(rotation)
    if (rx !== ry) ctx.scale(rx / ry, 1)
    var radius = ry
    var gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius)
    for (var index = 0; index < stops.length; index += 1) {
      var stop = stops[index]
      gradient.addColorStop(stop[0], rgba(stop[1], stop[2]))
    }
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.arc(0, 0, radius, 0, TAU)
    ctx.fill()
    ctx.restore()
  }

  function linearBand(ctx, x, y, width, height, stops) {
    if (!ctx || !(width > 0) || !(height > 0)) return
    var gradient = ctx.createLinearGradient(x, 0, x + width, 0)
    for (var index = 0; index < stops.length; index += 1) {
      gradient.addColorStop(stops[index][0], rgba(stops[index][1], stops[index][2]))
    }
    ctx.fillStyle = gradient
    ctx.fillRect(x, y, width, height)
  }

  function paintCore(ctx, localX, top, height, width, palette, master, pulse, brightness) {
    var alpha = master * (0.32 + 0.68 * brightness) * pulse
    if (alpha <= 0.002) return
    var w = Math.max(1, width)
    // Soft aura around the line.
    var auraW = w * 4.2 + 2
    var aura = ctx.createLinearGradient(localX - auraW / 2, 0, localX + auraW / 2, 0)
    aura.addColorStop(0, rgba(palette.inner, 0))
    aura.addColorStop(0.5, rgba(palette.inner, alpha * 0.38))
    aura.addColorStop(1, rgba(palette.inner, 0))
    ctx.fillStyle = aura
    ctx.fillRect(localX - auraW / 2, top, auraW, height)
    // Crisp silver-white core.
    var coreAlpha = Math.min(1, alpha * 1.08)
    ctx.fillStyle = rgba(palette.core, coreAlpha)
    var x0 = localX - w / 2
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath()
      ctx.roundRect(x0, top, w, height, w / 2)
      ctx.fill()
    } else {
      ctx.fillRect(x0, top, w, height)
    }
    if (w >= 1.6) {
      // Thin white filament keeps the core bright even on busy backgrounds.
      ctx.fillStyle = rgba('#ffffff', coreAlpha * 0.75)
      ctx.fillRect(localX - 0.5, top + 1, 1, Math.max(1, height - 2))
    }
  }

  function paintTrail(ctx, state, nowMs, master, config, profile, form, palette, pulse, originX, originY) {
    var points = state.trail
    if (!points || points.length < 1) return
    if (config.trailLength <= 0 || profile.trail <= 0) return
    var lifetime =
      (110 + 620 * (config.trailLength / 100)) *
      (1.25 - 0.85 * (config.trailDecay / 100))
    if (lifetime < 40) lifetime = 40
    var strength =
      profile.trail *
      (0.28 + 0.72 * (config.trailLength / 100)) *
      (0.55 + 0.45 * form.bandAlpha)
    var brightness = 0.4 + 0.6 * (config.brightness / 100)
    var colors = profile.aurora ? palette.aurora : null
    var drawn = 0
    var lastIndex = points.length - 1
    for (var index = 0; index < lastIndex; index += 1) {
      var a = points[index]
      var b = points[index + 1]
      var age = nowMs - b.t
      if (age < 0) age = 0
      if (age > lifetime) continue
      var fade = Math.pow(1 - age / lifetime, 1.7)
      if (fade <= 0.004) continue
      var alpha = master * fade * strength * 0.75 * brightness * pulse
      if (alpha <= 0.003) continue
      var x1 = a.x - originX
      var y1 = a.y - originY
      var x2 = b.x - originX
      var y2 = b.y - originY
      var color = colors ? colors[index % colors.length] : palette.band
      ctx.save()
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      // Wide soft wake.
      ctx.strokeStyle = rgba(color, alpha * 0.22)
      ctx.lineWidth = Math.max(2, config.width * (2.4 + 1.6 * fade))
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.stroke()
      // Bright filament.
      ctx.strokeStyle = rgba(color, alpha)
      ctx.lineWidth = Math.max(0.8, config.width * (0.45 + 0.55 * fade))
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.stroke()
      ctx.restore()
      drawn += 1
    }
    state.trailSegments = drawn
  }

  function paintBand(ctx, cx, midY, height, config, profile, form, palette, master, pulse) {
    var outer = config.outerGlow / 100
    var inner = config.innerGlow / 100
    var len =
      (18 + 54 * outer + 42 * (config.trailLength / 100)) *
      form.bandLen *
      (0.55 + 0.45 * profile.band)
    if (len < 6) len = 6
    var alpha =
      master * (0.12 + 0.26 * inner) * form.bandAlpha * profile.band * pulse
    if (alpha <= 0.002) return
    // Soft directional bloom to the right.
    radialGlow(
      ctx,
      cx + len * 0.55,
      midY,
      len * 0.58,
      Math.max(height * 1.15, 12),
      [
        [0, palette.band, alpha * 0.85],
        [0.42, palette.accent, alpha * 0.42],
        [1, palette.accent, 0]
      ]
    )
    // Thin energy streak along the line.
    var streakH = Math.max(1.2, Math.min(2.6, config.width * 0.8))
    linearBand(ctx, cx, midY - streakH / 2, len, streakH, [
      [0, palette.inner, alpha * 1.25],
      [0.45, palette.band, alpha * 0.7],
      [1, palette.band, 0]
    ])
    if (form.leftBand) {
      var leftLen = len * 0.72
      radialGlow(
        ctx,
        cx - leftLen * 0.55,
        midY,
        leftLen * 0.58,
        Math.max(height * 1.08, 11),
        [
          [0, palette.band, alpha * 0.68],
          [0.45, palette.accent, alpha * 0.32],
          [1, palette.accent, 0]
        ]
      )
      linearBand(ctx, cx - leftLen, midY - streakH / 2, leftLen, streakH, [
        [0, palette.band, 0],
        [0.55, palette.band, alpha * 0.55],
        [1, palette.inner, alpha * 0.9]
      ])
    }
  }

  function paintAurora(ctx, cx, midY, height, config, profile, form, palette, master, timeSec, haloPulse) {
    var outer = config.outerGlow / 100
    var inner = config.innerGlow / 100
    var reach = (24 + 64 * outer) * form.reach * profile.halo * haloPulse
    var colors = palette.aurora
    var count = Math.min(colors.length, 4)
    var speed = 0.45 + config.breathRate * 0.55
    for (var index = 0; index < count; index += 1) {
      var angle = timeSec * speed * 0.9 + (index / count) * TAU
      var ox =
        Math.cos(angle + index * 0.7) * reach * 0.3 * (form.shift ? 1 : 0.75) +
        form.shift * reach * 0.24
      var oy = Math.sin(angle * 1.25 + index * 1.3) * height * 0.42
      var radius = reach * (0.62 + 0.2 * Math.sin(angle * 0.8 + index))
      var alpha =
        master * (0.13 + 0.2 * inner) * (0.55 + 0.45 * outer) * profile.halo
      radialGlow(ctx, cx + ox, midY + oy, radius * 1.12, radius * 0.94, [
        [0, colors[index % colors.length], alpha],
        [0.5, colors[(index + 1) % colors.length], alpha * 0.42],
        [1, colors[(index + 1) % colors.length], 0]
      ])
    }
  }

  function paintPixelField(ctx, state, cx, midY, height, config, profile, form, palette, master, timeSec, pulse) {
    var outer = config.outerGlow / 100
    var inner = config.innerGlow / 100
    var density = config.particleDensity / 100
    var reach = (22 + 54 * outer) * form.reach * (0.82 + 0.3 * inner) * profile.halo
    var cell = 6
    var colsLeft = Math.ceil((reach * 0.85) / cell)
    var colsRight = Math.ceil((reach * (form.leftBand ? 0.9 : 1.25) + form.shift * reach * 0.5) / cell)
    var rows = Math.max(2, Math.ceil((height * 0.5 + 14) / cell))
    var tick = Math.floor(timeSec * (2.4 + config.breathRate * 2.2))
    var blocks = 0
    for (var col = -colsLeft; col <= colsRight; col += 1) {
      for (var row = -rows; row <= rows; row += 1) {
        var px = cx + col * cell
        var py = midY + row * cell
        var dx = (col * cell) / Math.max(8, reach)
        var dy = (row * cell) / Math.max(8, height * 0.62 + 10)
        var norm = Math.sqrt(dx * dx + dy * dy)
        if (dx < 0 && form.shift > 0) norm += Math.abs(dx) * 0.3
        var falloff = clamp01(1 - norm)
        if (falloff <= 0.12) continue
        var flicker = hash2(col, row, state.config.seed + tick)
        var threshold = falloff * (0.45 + 0.55 * inner) * (0.55 + 0.45 * density) * profile.band
        if (flicker > threshold) continue
        var twinkle = 0.5 + 0.5 * hash2(col, row, state.config.seed + tick + 17)
        var alpha = master * falloff * twinkle * (0.62 + 0.38 * pulse) * 0.95
        if (alpha <= 0.004) continue
        var color =
          hash2(col, row, state.config.seed + 99) > 0.62
            ? palette.inner
            : hash2(col, row, state.config.seed + 131) > 0.45
              ? palette.band
              : palette.core
        var size = cell * (0.48 + 0.22 * hash2(col, row, state.config.seed + 7))
        ctx.fillStyle = rgba(color, alpha)
        ctx.fillRect(px - size / 2, py - size / 2, size, size)
        if (falloff > 0.55) {
          ctx.fillStyle = rgba(color, alpha * 0.28)
          ctx.fillRect(px - size, py - size, size * 2, size * 2)
        }
        blocks += 1
      }
    }
    state.blocksDrawn = blocks
  }

  function paintParticles(ctx, state, originX, originY, master, config, profile, palette, timeSec) {
    var list = state.particles
    state.particlesDrawn = 0
    if (!list || !list.length) return
    var density = config.particleDensity / 100
    var alphaScale = master * (0.45 + 0.55 * density) * Math.min(1.2, profile.particle)
    for (var index = 0; index < list.length; index += 1) {
      var p = list[index]
      var ratio = clamp01(p.life / p.maxLife)
      var fadeIn = clamp01((1 - ratio) * 6)
      var fadeOut = clamp01(ratio * 3.2)
      var twinkle = 0.55 + 0.45 * Math.sin(p.twinkle + timeSec * 3.4)
      var alpha = alphaScale * fadeIn * fadeOut * twinkle * p.brightness
      if (alpha <= 0.006) continue
      var x = p.x - originX
      var y = p.y - originY
      var color = p.tint > 0.66 ? palette.core : p.tint > 0.33 ? palette.inner : palette.band
      ctx.fillStyle = rgba(color, alpha * 0.3)
      ctx.beginPath()
      ctx.arc(x, y, p.size * 2.3, 0, TAU)
      ctx.fill()
      ctx.fillStyle = rgba(color, alpha)
      ctx.beginPath()
      ctx.arc(x, y, p.size, 0, TAU)
      ctx.fill()
      state.particlesDrawn += 1
    }
  }

  function paintFrame(state, nowMs, dt) {
    var ctx = state.context
    var canvas = state.canvas
    if (!ctx || !canvas) return
    var cssW = state.cssWidth
    var cssH = state.cssHeight
    if (!(cssW > 0) || !(cssH > 0)) return
    try {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0)
    } catch (error) {
      /* A stub context may not implement transforms. */
    }
    if (!state.display || state.presence <= 0.001) return
    state.trailSegments = 0
    state.blocksDrawn = 0
    state.particlesDrawn = 0
    var config = state.config
    var profile = state.profile
    var form = state.form
    var palette = state.palette
    var master = state.presence * (config.opacity / 100)
    if (master <= 0.002) return
    var reduce = state.reduce
    var timeSec = reduce ? 0 : nowMs / 1000
    var breathPhase = timeSec * config.breathRate * TAU
    var breath = reduce ? 0.5 : 0.5 + 0.5 * Math.sin(breathPhase)
    var pulse = 1 - profile.breathAmp * (1 - breath) * 0.85
    var haloPulse = 1 + profile.breathAmp * 0.32 * (breath - 0.5) * 2
    var originX = state.originLeft
    var originY = state.originTop
    var disp = state.display
    var height = clampNum(disp.height, 20, 8, 96)
    var cx = disp.x - originX
    var top = disp.y - originY
    var midY = top + height / 2
    var brightness = config.brightness / 100
    var innerStrength = config.innerGlow / 100
    var outerStrength = config.outerGlow / 100
    var width = config.width

    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.globalCompositeOperation = 'lighter'

    // 1. Outer diffuse halo (or style-specific field).
    var outerR =
      (26 + 66 * outerStrength) * form.reach * profile.halo * haloPulse
    if (profile.aurora) {
      paintAurora(ctx, cx, midY, height, config, profile, form, palette, master, timeSec, haloPulse)
    } else if (profile.pixel) {
      radialGlow(
        ctx,
        cx + form.shift * outerR * 0.36,
        midY,
        outerR * form.outerRx * 0.72,
        Math.max(height * 0.8, outerR * form.outerRy * 0.68),
        [
          [0, palette.inner, master * (0.08 + 0.16 * innerStrength) * profile.halo],
          [0.5, palette.outer, master * 0.05],
          [1, palette.outer, 0]
        ]
      )
      paintPixelField(ctx, state, cx, midY, height, config, profile, form, palette, master, timeSec, pulse)
    } else {
      var outerCx = cx + form.shift * outerR * 0.52
      var outerAlpha =
        master *
        (0.07 + 0.24 * outerStrength) *
        profile.halo *
        (0.65 + 0.35 * innerStrength) *
        pulse
      radialGlow(
        ctx,
        outerCx,
        midY,
        outerR * form.outerRx,
        Math.max(height * 0.7, outerR * form.outerRy),
        [
          [0, palette.outer, outerAlpha * 0.9],
          [0.32, palette.outer, outerAlpha * 0.55],
          [0.62, palette.accent, outerAlpha * 0.22],
          [1, palette.outer, 0]
        ]
      )
      // A second, slightly offset lobe gives the halo depth without banding.
      radialGlow(
        ctx,
        outerCx + form.shift * outerR * 0.22,
        midY - height * 0.08,
        outerR * form.outerRx * 0.66,
        Math.max(height * 0.6, outerR * form.outerRy * 0.62),
        [
          [0, palette.band, outerAlpha * 0.5],
          [0.55, palette.accent, outerAlpha * 0.18],
          [1, palette.accent, 0]
        ]
      )
    }

    // 2. Directional energy band to the right (and left for bidirectional).
    paintBand(ctx, cx, midY, height, config, profile, form, palette, master, pulse)

    // 3. Movement trail.
    if (!reduce) {
      paintTrail(ctx, state, nowMs, master, config, profile, form, palette, pulse, originX, originY)
    } else {
      state.trailSegments = 0
    }

    // 4. Subtle local text illumination: low-alpha additive light so nearby
    // text brightens without losing contrast.
    var illumR = (22 + 42 * innerStrength) * (0.7 + 0.3 * form.reach)
    radialGlow(
      ctx,
      cx + illumR * 0.32,
      midY,
      illumR * 1.45,
      Math.max(height * 0.95, 14),
      [
        [0, palette.inner, master * 0.055 * (0.45 + 0.55 * innerStrength)],
        [0.5, palette.band, master * 0.028],
        [1, palette.band, 0]
      ]
    )

    // 5. Stardust particles.
    if (!reduce) {
      paintParticles(ctx, state, originX, originY, master, config, profile, palette, timeSec)
    } else {
      state.particlesDrawn = 0
    }

    // 6. Inner halo, following the liquid spring when the style asks for it.
    var haloX = cx
    var haloY = midY
    var rotation = 0
    var stretchX = 1
    var stretchY = 1
    if (profile.liquid && state.liquid && state.liquid.ready) {
      var lx = state.liquid.x - originX
      var ly = state.liquid.y - originY
      var speed = Math.sqrt(
        state.liquid.vx * state.liquid.vx + state.liquid.vy * state.liquid.vy
      )
      var stretch = reduce ? 0 : Math.min(0.8, speed / 900)
      if (stretch > 0.02) {
        rotation = Math.atan2(state.liquid.vy, state.liquid.vx)
        stretchX = 1 + stretch
        stretchY = 1 / (1 + stretch * 0.45)
      }
      haloX = lx
      haloY = ly
    }
    var innerR = (9 + 17 * innerStrength) * form.reach * profile.halo * haloPulse
    var innerAlpha = master * (0.2 + 0.5 * innerStrength) * (0.72 + 0.28 * brightness) * pulse
    ctx.save()
    if (profile.liquid && rotation) {
      ctx.translate(haloX, haloY)
      ctx.rotate(rotation)
      ctx.scale(stretchX, stretchY)
      ctx.translate(-haloX, -haloY)
    }
    radialGlow(
      ctx,
      haloX,
      haloY,
      innerR * form.innerRx * (profile.liquid ? stretchX : 1),
      Math.max(height * 0.62, innerR * form.innerRy) * (profile.liquid ? stretchY : 1),
      [
        [0, palette.core, innerAlpha * 0.95],
        [0.26, palette.inner, innerAlpha * 0.62],
        [0.58, palette.inner, innerAlpha * 0.2],
        [1, palette.inner, 0]
      ]
    )
    ctx.restore()

    // 7. Crisp core line, drawn with source-over so it stays sharp.
    ctx.globalCompositeOperation = 'source-over'
    paintCore(ctx, cx, top, height, width, palette, master, pulse, brightness)

    ctx.restore()
    state.frames += 1
    if (reduce) state.staticDraws += 1
  }

  /* -- controller ---------------------------------------------------------- */

  function attach(settings, options) {
    var opts = options && typeof options === 'object' ? options : null
    var previewMode = Boolean(opts && opts.preview)
    var explicitEditor = opts && opts.editor ? opts.editor : null
    var explicitHost = opts && opts.host ? opts.host : null

    // The injector/bootstrap path is a singleton; the panel preview uses an
    // isolated controller bound to its own textarea/host.
    if (!previewMode && !explicitEditor) {
      var existing = root.__powertoolsCaretGlow
      if (
        existing &&
        existing.version === VERSION &&
        existing.__engine === api &&
        typeof existing.update === 'function' &&
        !existing.disposed
      ) {
        existing.update(settings)
        return existing
      }
      try {
        if (existing && typeof existing.dispose === 'function') existing.dispose()
      } catch (error) {
        /* Ignore stale controllers. */
      }
    }

    var initial = normalizeConfig(settings)
    var state = {
      config: initial,
      palette: paletteFor(initial.theme, initial.color),
      profile: styleProfile(initial.style),
      form: formProfile(initial.form),
      disposed: false,
      preview: previewMode,
      explicitEditor: explicitEditor,
      explicitHost: explicitHost,
      editor: null,
      host: previewMode ? explicitHost : null,
      canvas: null,
      context: null,
      originLeft: 0,
      originTop: 0,
      cssLeft: 0,
      cssTop: 0,
      cssWidth: 0,
      cssHeight: 0,
      dpr: 1,
      layoutVisible: false,
      visible: true,
      inView: true,
      reduce: false,
      windowBlurred: false,
      active: false,
      focused: false,
      hasCaret: false,
      selectionCollapsed: true,
      composing: false,
      presence: 0,
      target: null,
      display: null,
      trail: [],
      trailSegments: 0,
      particles: [],
      particlesDrawn: 0,
      blocksDrawn: 0,
      spawnAcc: 0,
      liquid: { x: 0, y: 0, vx: 0, vy: 0, ready: false, angle: 0 },
      raf: 0,
      lastFrame: 0,
      frames: 0,
      staticDraws: 0,
      snapUntil: 0,
      lastSource: 'init',
      caretSource: null,
      rng: mulberry32(initial.seed),
      motionQuery: null,
      resizeObserver: null,
      intersectionObserver: null,
      discoveryInterval: 0,
      globalListeners: [],
      editorListeners: [],
      boundEditor: null
    }

    function nowMs() {
      if (root.performance && typeof root.performance.now === 'function') {
        return root.performance.now()
      }
      if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
        return performance.now()
      }
      return Date.now()
    }

    function listen(store, target, type, handler, listenerOptions) {
      if (!target || typeof target.addEventListener !== 'function') return
      try {
        target.addEventListener(type, handler, listenerOptions)
      } catch (error) {
        return
      }
      store.push({ target: target, type: type, handler: handler, options: listenerOptions })
    }

    function removeListeners(store) {
      for (var index = 0; index < store.length; index += 1) {
        var item = store[index]
        try {
          item.target.removeEventListener(item.type, item.handler, item.options)
        } catch (error) {
          /* Target already gone. */
        }
      }
      store.length = 0
    }

    function canRun() {
      return (
        !state.disposed &&
        state.visible &&
        state.inView &&
        state.layoutVisible &&
        Boolean(state.editor) &&
        Boolean(state.canvas)
      )
    }

    function clearCanvas() {
      var ctx = state.context
      var canvas = state.canvas
      if (!ctx || !canvas) return
      try {
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.clearRect(0, 0, canvas.width || state.cssWidth * state.dpr, canvas.height || state.cssHeight * state.dpr)
      } catch (error) {
        /* Stub context. */
      }
    }

    function createCanvas() {
      var doc = getDoc()
      if (!doc || typeof doc.createElement !== 'function') return null
      if (state.canvas && state.canvas.parentNode) return state.canvas
      var canvas = doc.createElement('canvas')
      canvas.className = 'pt-caret-glow-canvas'
      if (typeof canvas.setAttribute === 'function') {
        canvas.setAttribute('aria-hidden', 'true')
      }
      canvas.style.position = previewMode ? 'absolute' : 'fixed'
      canvas.style.left = '0px'
      canvas.style.top = '0px'
      canvas.style.width = '1px'
      canvas.style.height = '1px'
      canvas.style.pointerEvents = 'none'
      canvas.style.display = 'block'
      canvas.style.background = 'transparent'
      canvas.style.zIndex = previewMode ? '2' : '2147483001'
      var mount = previewMode ? state.host : doc.body
      if (mount && typeof mount.appendChild === 'function') {
        mount.appendChild(canvas)
      } else {
        return null
      }
      state.canvas = canvas
      state.context = null
      removeStaleCanvases()
      return canvas
    }

    function removeCanvas() {
      if (state.canvas) {
        try {
          if (state.canvas.parentNode && typeof state.canvas.parentNode.removeChild === 'function') {
            state.canvas.parentNode.removeChild(state.canvas)
          }
        } catch (error) {
          /* Already detached. */
        }
      }
      state.canvas = null
      state.context = null
      state.cssWidth = 0
      state.cssHeight = 0
      state.layoutVisible = false
    }

    /**
     * A crashed injector, a hot-swap or an old controller can leave a second
     * overlay behind; two stacked canvases paint the same caret twice and
     * double the compositing work. The global controller owns every overlay
     * with this class, so anything that is not our own canvas is stale.
     * Preview controllers keep to their host and never touch this path.
     */
    function removeStaleCanvases() {
      if (previewMode || !state.canvas) return
      var doc = getDoc()
      if (!doc || typeof doc.querySelectorAll !== 'function') return
      var nodes
      try {
        nodes = doc.querySelectorAll('.pt-caret-glow-canvas')
      } catch (error) {
        return
      }
      if (!nodes || typeof nodes.length !== 'number') return
      for (var index = 0; index < nodes.length; index += 1) {
        var node = nodes[index]
        if (!node || node === state.canvas) continue
        try {
          if (node.parentNode && typeof node.parentNode.removeChild === 'function') {
            node.parentNode.removeChild(node)
          }
        } catch (error) {
          /* Already detached. */
        }
      }
    }

    function syncCanvasRect(editor) {
      var doc = getDoc()
      if (!doc) return false
      var left
      var top
      var width
      var height
      if (previewMode) {
        if (!state.host) return false
        var hostRect = elementRect(state.host)
        if (!hostRect || hostRect.width <= 0 || hostRect.height <= 0) {
          state.layoutVisible = false
          return false
        }
        left = 0
        top = 0
        width = hostRect.width
        height = hostRect.height
        state.originLeft = hostRect.left
        state.originTop = hostRect.top
      } else {
        var editorRect = elementRect(editor)
        if (!editorRect || editorRect.width <= 0 || editorRect.height <= 0) {
          state.layoutVisible = false
          return false
        }
        left = Math.round(editorRect.left - MARGIN_LEFT)
        top = Math.round(editorRect.top - MARGIN_TOP)
        width = Math.max(1, Math.round(editorRect.width + MARGIN_LEFT + MARGIN_RIGHT))
        height = Math.max(1, Math.round(editorRect.height + MARGIN_TOP + MARGIN_BOTTOM))
        state.originLeft = left
        state.originTop = top
      }
      state.layoutVisible = true
      if (!state.canvas) {
        if (!createCanvas()) {
          state.layoutVisible = false
          return false
        }
      }
      var dpr = Math.min(MAX_DPR, Math.max(1, Number(root.devicePixelRatio) || 1))
      var cssW = Math.max(1, Math.round(width))
      var cssH = Math.max(1, Math.round(height))
      if (cssW !== state.cssWidth || cssH !== state.cssHeight || dpr !== state.dpr) {
        state.cssWidth = cssW
        state.cssHeight = cssH
        state.dpr = dpr
        state.canvas.style.width = cssW + 'px'
        state.canvas.style.height = cssH + 'px'
        state.canvas.width = Math.round(cssW * dpr)
        state.canvas.height = Math.round(cssH * dpr)
        state.context = null
      }
      if (previewMode) {
        state.cssLeft = 0
        state.cssTop = 0
        state.canvas.style.left = '0px'
        state.canvas.style.top = '0px'
      } else {
        state.cssLeft = left
        state.cssTop = top
        state.canvas.style.left = left + 'px'
        state.canvas.style.top = top + 'px'
      }
      if (!state.context) {
        try {
          state.context = state.canvas.getContext('2d')
        } catch (error) {
          state.context = null
        }
      }
      return Boolean(state.context)
    }

    function unbindEditor() {
      removeListeners(state.editorListeners)
      if (state.resizeObserver) {
        try {
          state.resizeObserver.disconnect()
        } catch (error) {
          /* ignore */
        }
        state.resizeObserver = null
      }
      if (state.intersectionObserver) {
        try {
          state.intersectionObserver.disconnect()
        } catch (error) {
          /* ignore */
        }
        state.intersectionObserver = null
      }
      state.boundEditor = null
    }

    function onFocus() {
      state.windowBlurred = false
      syncNow('focus')
    }
    function onBlur() {
      syncNow('blur')
    }
    function onInput() {
      syncNow('input')
    }
    function onKeyDown(event) {
      state.lastKey = event && event.key
      state.lastSource = 'keydown'
      syncNow('keydown')
    }
    function onKeyUp() {
      syncNow('keyup')
    }
    function onPointerDown() {
      state.snapUntil = nowMs() + 180
      syncNow('pointerdown')
    }
    function onClick() {
      state.snapUntil = nowMs() + 140
      syncNow('click')
    }
    function onCompositionStart() {
      state.composing = true
      syncNow('compositionstart')
    }
    function onCompositionEnd() {
      state.composing = false
      syncNow('compositionend')
    }
    function onEditorScroll() {
      syncNow('scroll')
    }
    function onSelectionChange() {
      syncNow('selectionchange')
    }
    function onScrollCapture(event) {
      var target = event && event.target
      if (!state.editor) {
        syncNow('scroll')
        return
      }
      if (
        !target ||
        target === state.editor ||
        target === root ||
        target === root.document ||
        (typeof target.contains === 'function' && target.contains(state.editor)) ||
        isElementInside(state.editor, target)
      ) {
        syncNow('scroll')
      }
    }
    function onResize() {
      syncNow('resize')
    }
    function onGlobalFocus(event) {
      var target = event && event.target
      if (!state.editor && !previewMode) {
        syncNow('focusin')
        return
      }
      if (
        !target ||
        target === state.editor ||
        isElementInside(state.editor, target)
      ) {
        syncNow('focusin')
      } else if (state.editor) {
        // Focus moved elsewhere: fade out.
        syncNow('focusout')
      }
    }
    function onVisibility() {
      var doc = getDoc()
      state.visible = !doc || doc.visibilityState !== 'hidden'
      if (!state.visible) {
        stopLoop()
        clearCanvas()
        return
      }
      /*
       * The IntersectionObserver can miss the re-entry after the window was
       * hidden (it never delivered a fresh record), which left `inView` stuck
       * at false and the effect paused despite a focused, visible editor.
       * Assume visible on restore and let the observer re-assert if needed.
       */
      state.inView = true
      syncNow('visibility')
      if (state.active && !state.reduce) startLoop()
    }
    function onWindowBlur() {
      if (state.editor && editorFocused(state.editor, getDoc())) {
        state.windowBlurred = true
        syncNow('windowblur')
      }
    }
    function onWindowFocus() {
      state.windowBlurred = false
      syncNow('windowfocus')
    }
    function onMotionChange() {
      state.reduce = state.motionQuery ? state.motionQuery.matches : false
      if (state.reduce) {
        stopLoop()
        state.trail = []
        state.particles = []
        state.presence = 0
        syncNow('motion')
      } else {
        syncNow('motion')
      }
    }

    function bindEditor(editor) {
      unbindEditor()
      if (!editor) return
      state.editor = editor
      state.boundEditor = editor
      listen(state.editorListeners, editor, 'focus', onFocus, { passive: true })
      listen(state.editorListeners, editor, 'blur', onBlur, { passive: true })
      listen(state.editorListeners, editor, 'input', onInput, { passive: true })
      listen(state.editorListeners, editor, 'keydown', onKeyDown, { passive: true })
      listen(state.editorListeners, editor, 'keyup', onKeyUp, { passive: true })
      listen(state.editorListeners, editor, 'pointerdown', onPointerDown, { passive: true })
      listen(state.editorListeners, editor, 'mousedown', onPointerDown, { passive: true })
      listen(state.editorListeners, editor, 'click', onClick, { passive: true })
      listen(state.editorListeners, editor, 'compositionstart', onCompositionStart, {
        passive: true
      })
      listen(state.editorListeners, editor, 'compositionend', onCompositionEnd, {
        passive: true
      })
      listen(state.editorListeners, editor, 'scroll', onEditorScroll, { passive: true })
      if (typeof root.ResizeObserver === 'function') {
        try {
          state.resizeObserver = new root.ResizeObserver(function () {
            syncNow('resize-observer')
          })
          state.resizeObserver.observe(editor)
          if (previewMode && state.host) state.resizeObserver.observe(state.host)
        } catch (error) {
          state.resizeObserver = null
        }
      }
      if (typeof root.IntersectionObserver === 'function') {
        try {
          state.intersectionObserver = new root.IntersectionObserver(
            function (entries) {
              var entry = entries && entries[0]
              state.inView = entry ? entry.isIntersecting !== false : true
              if (!state.inView) {
                stopLoop()
              } else {
                syncNow('intersect')
                if (state.active && !state.reduce) startLoop()
              }
            },
            { threshold: 0 }
          )
          state.intersectionObserver.observe(previewMode && state.host ? state.host : editor)
        } catch (error) {
          state.intersectionObserver = null
        }
      }
      state.layoutVisible = false
      state.hasCaret = false
      state.target = null
      state.display = null
      state.trail = []
      state.particles = []
      state.presence = 0
    }

    function discover() {
      if (state.disposed || previewMode) return
      var doc = getDoc()
      if (!doc) return
      var editor = findEditor(doc)
      if (!editor) {
        if (state.editor) {
          unbindEditor()
          removeCanvas()
          state.editor = null
          state.active = false
          state.target = null
          state.display = null
          state.presence = 0
          stopLoop()
        }
        return
      }
      if (editor !== state.editor || state.boundEditor !== editor) {
        bindEditor(editor)
      }
      syncNow('discover')
    }

    function bindGlobals() {
      var doc = getDoc()
      listen(state.globalListeners, doc, 'selectionchange', onSelectionChange)
      listen(state.globalListeners, doc, 'scroll', onScrollCapture, {
        capture: true,
        passive: true
      })
      listen(state.globalListeners, doc, 'visibilitychange', onVisibility)
      listen(state.globalListeners, doc, 'focusin', onGlobalFocus, { capture: true, passive: true })
      listen(state.globalListeners, doc, 'focusout', onGlobalFocus, { capture: true, passive: true })
      listen(state.globalListeners, root, 'resize', onResize, { passive: true })
      listen(state.globalListeners, root, 'scroll', onScrollCapture, { passive: true })
      listen(state.globalListeners, root, 'blur', onWindowBlur)
      listen(state.globalListeners, root, 'focus', onWindowFocus)
      if (typeof root.matchMedia === 'function') {
        try {
          state.motionQuery = root.matchMedia('(prefers-reduced-motion: reduce)')
          state.reduce = Boolean(state.motionQuery && state.motionQuery.matches)
          if (state.motionQuery && typeof state.motionQuery.addEventListener === 'function') {
            state.motionQuery.addEventListener('change', onMotionChange)
          }
        } catch (error) {
          state.motionQuery = null
        }
      }
      if (!previewMode) {
        state.discoveryInterval = root.setInterval(discover, 1200)
      }
    }

    function pushTrailPoint(x, y, time) {
      var trail = state.trail
      var last = trail[trail.length - 1]
      if (last && Math.abs(last.x - x) < 0.8 && Math.abs(last.y - y) < 0.8) {
        last.t = time
        return
      }
      trail.push({ x: x, y: y, t: time })
      if (trail.length > MAX_TRAIL_POINTS) trail.shift()
    }

    function applyTarget(target, time) {
      var previous = state.target
      if (!state.display) {
        state.display = { x: target.x, y: target.y, height: target.height }
        state.liquid.x = target.x
        state.liquid.y = target.y + target.height / 2
        state.liquid.vx = 0
        state.liquid.vy = 0
        state.liquid.ready = true
        state.trail = [{ x: target.x, y: target.y + target.height / 2, t: time }]
        state.target = target
        return
      }
      if (previous) {
        var dx = target.x - previous.x
        var dy = target.y - previous.y
        if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) {
          var lineChanged =
            Math.abs(
              target.y + target.height / 2 - (previous.y + previous.height / 2)
            ) > Math.max(24, previous.height * 0.75)
          var jump = Math.abs(dx) > JUMP_RESET || lineChanged
          var snap = time <= state.snapUntil
          if (snap) {
            state.display.x = target.x
            state.display.y = target.y
            state.display.height = target.height
            state.liquid.x = target.x
            state.liquid.y = target.y + target.height / 2
            state.liquid.vx = 0
            state.liquid.vy = 0
            state.trail = [{ x: target.x, y: target.y + target.height / 2, t: time }]
          } else if (!jump) {
            pushTrailPoint(
              previous.x,
              previous.y + previous.height / 2,
              time
            )
          }
          if (jump && !snap) {
            // A big vertical/horizontal jump (arrow across lines, Home/End)
            // glides to the new line without drawing a streak across text.
            state.trail = []
          }
        }
      }
      state.target = target
      if (state.reduce) {
        state.display.x = target.x
        state.display.y = target.y
        state.display.height = target.height
        state.liquid.x = target.x
        state.liquid.y = target.y + target.height / 2
      }
    }

    function spawnParticles(dt, config, profile) {
      var density = config.particleDensity / 100
      if (density <= 0 || state.reduce || !state.display) return
      var disp = state.display
      var rate = 36 * density * profile.particle * (0.25 + 0.75 * state.presence)
      state.spawnAcc += dt * rate
      while (state.spawnAcc >= 1 && state.particles.length < MAX_PARTICLES) {
        state.spawnAcc -= 1
        var rand = state.rng
        var life = 0.65 + rand() * 1.05
        state.particles.push({
          x: disp.x + (rand() * 30 - 4),
          y: disp.y + rand() * Math.max(8, disp.height),
          vx: 5 + rand() * 24,
          vy: -4 - rand() * 20,
          life: life,
          maxLife: life,
          size: 0.55 + rand() * 1.25,
          twinkle: rand() * TAU,
          tint: rand(),
          brightness: 0.65 + rand() * 0.35
        })
      }
      if (state.spawnAcc > 4) state.spawnAcc = 4
    }

    function updateSimulation(now, dt) {
      var config = state.config
      var profile = state.profile
      var disp = state.display
      if (state.target && disp) {
        var smoothing = config.smoothing / 100
        /*
         * Easing rate towards the real caret. The old curve
         * (70 * 0.075^smoothing) gave the default 55 a ~60 ms time constant,
         * so the halo trailed one-character moves by 130-280 ms on screen.
         * This curve keeps 0 as an (almost) instant snap, makes a default
         * one-character move settle in a few display frames and still gives
         * high values a long, liquid glide.
         */
        var rate = 3 + 220 * Math.pow(1 - smoothing, 2.2)
        var alpha = 1 - Math.exp(-rate * dt)
        var oldX = disp.x
        var oldY = disp.y
        disp.x += (state.target.x - disp.x) * alpha
        disp.y += (state.target.y - disp.y) * alpha
        disp.height += (state.target.height - disp.height) * alpha
        if (Math.abs(state.target.x - disp.x) < 0.15) disp.x = state.target.x
        if (Math.abs(state.target.y - disp.y) < 0.15) disp.y = state.target.y
        if (Math.abs(disp.x - oldX) > 0.25 || Math.abs(disp.y - oldY) > 0.25) {
          pushTrailPoint(disp.x, disp.y + disp.height / 2, now)
        }
      }
      if (profile.liquid && disp) {
        var liquid = state.liquid
        var targetX = disp.x
        var targetY = disp.y + disp.height / 2
        if (!liquid.ready) {
          liquid.x = targetX
          liquid.y = targetY
          liquid.vx = 0
          liquid.vy = 0
          liquid.ready = true
        } else {
          var stiffness = 46 + (100 - config.smoothing) * 1.9
          var damping = 2 * 0.62 * Math.sqrt(stiffness)
          var step = Math.min(0.033, Math.max(0.001, dt))
          var ax = (targetX - liquid.x) * stiffness - liquid.vx * damping
          var ay = (targetY - liquid.y) * stiffness - liquid.vy * damping
          liquid.vx += ax * step
          liquid.vy += ay * step
          liquid.x += liquid.vx * step
          liquid.y += liquid.vy * step
          if (Math.abs(liquid.x - targetX) < 0.02 && Math.abs(liquid.vx) < 0.2) {
            liquid.x = targetX
            liquid.vx = 0
          }
        }
      }
      if (!state.reduce) {
        if (state.active && state.selectionCollapsed && state.target) {
          spawnParticles(dt, config, profile)
        }
        var list = state.particles
        for (var index = list.length - 1; index >= 0; index -= 1) {
          var particle = list[index]
          particle.x += particle.vx * dt
          particle.y += particle.vy * dt
          particle.vy -= 4 * dt
          particle.life -= dt
          if (particle.life <= 0) list.splice(index, 1)
        }
        var lifetime =
          (110 + 620 * (config.trailLength / 100)) *
          (1.25 - 0.85 * (config.trailDecay / 100))
        if (lifetime < 40) lifetime = 40
        while (state.trail.length && now - state.trail[0].t > lifetime) {
          state.trail.shift()
        }
      } else {
        state.trail = []
        state.particles = []
      }
    }

    function startLoop() {
      if (state.disposed || state.raf || state.reduce) return
      if (!canRun()) return
      if (!(state.active || state.presence > 0.001)) return
      state.lastFrame = 0
      state.raf = root.requestAnimationFrame(animate)
    }

    function stopLoop() {
      if (state.raf) {
        try {
          root.cancelAnimationFrame(state.raf)
        } catch (error) {
          /* ignore */
        }
      }
      state.raf = 0
      state.lastFrame = 0
    }

    function animate(timestamp) {
      state.raf = 0
      if (state.disposed || state.reduce || !canRun()) return
      var now = typeof timestamp === 'number' ? timestamp : nowMs()
      var dt = state.lastFrame
        ? Math.min(0.066, Math.max(0.001, (now - state.lastFrame) / 1000))
        : 0.016
      state.lastFrame = now
      updateSimulation(now, dt)
      var want = state.active && state.hasCaret && state.selectionCollapsed && state.target ? 1 : 0
      var fadeRate = want ? 11 : 8
      state.presence += (want - state.presence) * (1 - Math.exp(-fadeRate * dt))
      if (want === 1 && state.presence > 0.995) state.presence = 1
      if (want === 0 && state.presence < 0.012) state.presence = 0
      state.presence = clamp01(state.presence)
      paintFrame(state, now, dt)
      var keepGoing = want === 1 || state.presence > 0.005
      if (keepGoing) {
        state.raf = root.requestAnimationFrame(animate)
      } else {
        state.raf = 0
        state.lastFrame = 0
        state.trail = []
        state.particles = []
        state.particlesDrawn = 0
        state.trailSegments = 0
        clearCanvas()
      }
    }

    function drawStatic() {
      if (!state.reduce) return
      var ok = canRun() && state.active && state.hasCaret && state.selectionCollapsed && state.target
      if (!ok) {
        state.presence = 0
        state.trail = []
        state.particles = []
        state.particlesDrawn = 0
        state.trailSegments = 0
        clearCanvas()
        return
      }
      state.display = {
        x: state.target.x,
        y: state.target.y,
        height: state.target.height
      }
      state.liquid.x = state.target.x
      state.liquid.y = state.target.y + state.target.height / 2
      state.liquid.vx = 0
      state.liquid.vy = 0
      state.liquid.ready = true
      state.trail = []
      state.particles = []
      state.presence = 1
      paintFrame(state, 0, 0)
    }

    function syncNow(reason) {
      if (state.disposed) return
      state.lastSource = reason || state.lastSource
      var doc = getDoc()
      if (!doc) return
      if (!previewMode) {
        var found = findEditor(doc)
        if (!found) {
          if (state.editor) {
            unbindEditor()
            removeCanvas()
            state.editor = null
            state.active = false
            state.target = null
            state.display = null
            state.presence = 0
            state.hasCaret = false
            stopLoop()
          }
          return
        }
        if (found !== state.editor || state.boundEditor !== state.editor) {
          bindEditor(found)
        }
      } else if (!state.editor && explicitEditor) {
        bindEditor(explicitEditor)
      }
      var editor = state.editor
      if (!editor) return
      var wasActive = state.active
      state.focused = editorFocused(editor, doc)
      var active =
        state.config.enabled !== false &&
        (previewMode || (!state.windowBlurred && computeActive(state.config, doc, editor)))
      state.active = active
      var caret = resolveCaret(editor, doc, { preview: previewMode })
      var hasContext = syncCanvasRect(editor)
      if (!hasContext || !caret) {
        state.hasCaret = false
        state.selectionCollapsed = true
        state.target = null
        state.active = active
        if (state.reduce) drawStatic()
        else if (state.presence > 0.001 && canRun()) startLoop()
        return
      }
      state.hasCaret = true
      state.selectionCollapsed = caret.collapsed !== false
      state.caretSource = caret.source || null
      if (state.selectionCollapsed) {
        applyTarget(
          {
            x: caret.x,
            y: caret.top,
            height: clampNum(caret.height, 20, 8, 96),
            source: caret.source
          },
          nowMs()
        )
      } else {
        state.target = null
      }
      if (state.reduce) {
        drawStatic()
        return
      }
      if (state.active && state.target && state.selectionCollapsed) {
        if (!state.raf) startLoop()
      } else if (state.presence > 0.001) {
        if (!state.raf) startLoop()
      } else {
        stopLoop()
        clearCanvas()
      }
      void wasActive
    }

    var controller = {
      version: VERSION,
      __engine: null,
      get disposed() {
        return state.disposed
      },
      get preview() {
        return previewMode
      },
      update: function (next) {
        if (state.disposed) return
        var normalized = normalizeConfig(next)
        if (normalized.enabled === false) {
          controller.dispose()
          return
        }
        removeStaleCanvases()
        var previousSeed = state.config.seed
        state.config = normalized
        state.palette = paletteFor(normalized.theme, normalized.color)
        state.profile = styleProfile(normalized.style)
        state.form = formProfile(normalized.form)
        if (normalized.seed !== previousSeed) state.rng = mulberry32(normalized.seed)
        if (state.motionQuery) state.reduce = Boolean(state.motionQuery.matches)
        if (state.reduce) {
          state.trail = []
          state.particles = []
        }
        if (previewMode || state.editor) {
          syncNow('update')
        } else {
          discover()
        }
      },
      refresh: function () {
        if (state.disposed) return
        if (previewMode || state.editor) syncNow('refresh')
        else discover()
      },
      diagnostics: function () {
        var target = state.target
        return {
          version: VERSION,
          mode: previewMode ? 'preview' : 'editor',
          attached: Boolean(state.editor),
          active: state.active,
          focused: state.focused,
          caret: target
            ? {
                x: round2(target.x),
                y: round2(target.y),
                height: round2(target.height),
                collapsed: state.selectionCollapsed,
                source: state.caretSource
              }
            : null,
          hasCaret: state.hasCaret,
          selectionCollapsed: state.selectionCollapsed,
          display: state.display
            ? {
                x: round2(state.display.x),
                y: round2(state.display.y),
                height: round2(state.display.height)
              }
            : null,
          width: state.cssWidth,
          height: state.cssHeight,
          dpr: state.dpr,
          layoutVisible: state.layoutVisible,
          visible: state.visible,
          inView: state.inView,
          style: state.config.style,
          theme: state.config.theme,
          form: state.config.form,
          trigger: state.config.trigger,
          reducedMotion: state.reduce,
          paused: !state.raf,
          presence: Math.round(state.presence * 1000) / 1000,
          frames: state.frames,
          staticDraws: state.staticDraws,
          trail: state.trail.length,
          trailSegments: state.trailSegments,
          particles: state.particles.length,
          particlesDrawn: state.particlesDrawn,
          blocksDrawn: state.blocksDrawn,
          composing: state.composing,
          source: state.lastSource
        }
      },
      dispose: function () {
        if (state.disposed) return
        state.disposed = true
        stopLoop()
        if (state.discoveryInterval) {
          try {
            root.clearInterval(state.discoveryInterval)
          } catch (error) {
            /* ignore */
          }
          state.discoveryInterval = 0
        }
        removeListeners(state.globalListeners)
        removeListeners(state.editorListeners)
        if (state.resizeObserver) {
          try {
            state.resizeObserver.disconnect()
          } catch (error) {
            /* ignore */
          }
          state.resizeObserver = null
        }
        if (state.intersectionObserver) {
          try {
            state.intersectionObserver.disconnect()
          } catch (error) {
            /* ignore */
          }
          state.intersectionObserver = null
        }
        if (state.motionQuery && typeof state.motionQuery.removeEventListener === 'function') {
          try {
            state.motionQuery.removeEventListener('change', onMotionChange)
          } catch (error) {
            /* ignore */
          }
        }
        state.motionQuery = null
        state.boundEditor = null
        state.editor = null
        state.trail = []
        state.particles = []
        state.presence = 0
        removeCanvas()
        if (root.__powertoolsCaretGlow === controller) {
          try {
            delete root.__powertoolsCaretGlow
          } catch (error) {
            root.__powertoolsCaretGlow = undefined
          }
        }
      }
    }

    controller.__engine = api
    bindGlobals()
    if (previewMode) {
      if (explicitEditor) bindEditor(explicitEditor)
      syncNow('attach')
    } else {
      discover()
    }
    if (!previewMode) {
      root.__powertoolsCaretGlow = controller
    }
    return controller
  }

  var api = {
    version: VERSION,
    DEFAULTS: DEFAULTS,
    STYLES: STYLES,
    THEMES: THEMES,
    FORMS: FORMS,
    TRIGGERS: TRIGGERS,
    normalizeConfig: normalizeConfig,
    normalizeHex: normalizeHex,
    paletteFor: paletteFor,
    styleProfile: styleProfile,
    formProfile: formProfile,
    computeActive: computeActive,
    editorHasContent: editorHasContent,
    editorFocused: editorFocused,
    resolveCaret: resolveCaret,
    attach: attach
  }

  if (typeof module === 'object' && module && module.exports) module.exports = api
  root.OrcaCaretGlow = api
  if (root.window) root.window.OrcaCaretGlow = api
})(
  typeof window !== 'undefined'
    ? window
    : typeof globalThis !== 'undefined'
      ? globalThis
      : this
)
