/* Obsidian Glass — Orca FX V3 material. Classic script, no dependencies. */
;(function (root) {
  'use strict'
  var SKIN = 'obsidian'
  var DEFAULTS = {
    strength: 0.6,
    speed: 0.35,
    density: 0.55,
    glow: 0.45,
    tuning: { obsidianFacet: 55, obsidianWidth: 45, obsidianReflection: 60, obsidianSharpness: 55 }
  }
  function normalizeOptions(options) {
    if (root.OrcaSkinV3Shared) return root.OrcaSkinV3Shared.normalizeOptions(SKIN, options)
    return { skin: SKIN, theme: 'dark', motion: true, reducedMotion: false, strength: 0.6, speed: 0.35, density: 0.55, glow: 0.45, colors: { primary: '#c0cde8', secondary: '#9db0ce' }, width: 736, height: 95, radius: 14, tuning: Object.assign({}, DEFAULTS.tuning) }
  }
  function localCreate(container, options) {
    if (typeof document === 'undefined' || !container) return { update: function () {}, setPointer: function () {}, clearPointer: function () {}, resize: function () {}, dispose: function () {}, diagnostics: function () { return { skin: SKIN, webgl: false, animated: false, layers: [] } } }
    var layer = document.createElement('div')
    layer.className = 'orac-v2-layer'
    layer.setAttribute('data-material', SKIN)
    layer.setAttribute('aria-hidden', 'true')
    var style = layer.style
    style.position = 'absolute'; style.top = '0'; style.right = '0'; style.bottom = '0'; style.left = '0'
    style.overflow = 'hidden'; style.borderRadius = 'inherit'; style.pointerEvents = 'none'; style.zIndex = '0'
    style.background = 'linear-gradient(155deg, rgba(80,104,150,.42) 0%, rgba(26,34,52,.18) 28%, rgba(9,13,22,0) 46%), linear-gradient(135deg, #0b101c, #090d16 60%, #101726)'
    var rim = document.createElement('div')
    rim.className = 'orac-v2-rim'
    rim.setAttribute('aria-hidden', 'true')
    var rs = rim.style
    rs.position = 'absolute'; rs.top = '0'; rs.right = '0'; rs.bottom = '0'; rs.left = '0'
    rs.borderRadius = 'inherit'; rs.pointerEvents = 'none'; rs.border = '1px solid rgba(192,205,232,.42)'
    rs.boxShadow = 'inset 0 0 18px rgba(56,64,86,.40), inset 0 1px 6px rgba(192,205,232,.30)'
    layer.appendChild(rim)
    if (container.firstChild) container.insertBefore(layer, container.firstChild)
    else container.appendChild(layer)
    return {
      update: function () {}, setPointer: function () {}, clearPointer: function () {}, resize: function () {},
      dispose: function () { if (layer.parentNode) layer.parentNode.removeChild(layer) },
      diagnostics: function () { return { skin: SKIN, webgl: false, animated: false, fallback: true, layers: ['material', 'rim'] } }
    }
  }
  var material = {
    id: SKIN,
    version: 2,
    defaults: DEFAULTS,
    normalizeOptions: normalizeOptions,
    create: function (container, options) {
      if (root.OrcaSkinV3Shared) return root.OrcaSkinV3Shared.createMaterial(SKIN, container, options)
      return localCreate(container, options)
    }
  }
  root.OrcaSkinV2Materials = root.OrcaSkinV2Materials || {}
  root.OrcaSkinV2Materials[SKIN] = material
})(typeof window !== 'undefined' ? window : globalThis)
