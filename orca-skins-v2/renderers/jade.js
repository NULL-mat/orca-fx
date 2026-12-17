/* Jade — Orca FX V3 material. Classic script, no dependencies. */
;(function (root) {
  'use strict'
  var SKIN = 'jade'
  var DEFAULTS = {
    strength: 0.6,
    speed: 0.35,
    density: 0.55,
    glow: 0.45,
    tuning: { jadeVein: 50, jadeMineral: 55, jadeGold: 45, jadeTranslucency: 55 }
  }
  function normalizeOptions(options) {
    if (root.OrcaSkinV3Shared) return root.OrcaSkinV3Shared.normalizeOptions(SKIN, options)
    return { skin: SKIN, theme: 'dark', motion: true, reducedMotion: false, strength: 0.6, speed: 0.35, density: 0.55, glow: 0.45, colors: { primary: '#e8dba8', secondary: '#f2e0af' }, width: 736, height: 95, radius: 14, tuning: Object.assign({}, DEFAULTS.tuning) }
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
    style.background = 'radial-gradient(120% 160% at 80% 30%, rgba(120,200,170,.24), transparent 55%), repeating-linear-gradient(115deg, rgba(160,220,195,.10) 0 2px, transparent 3px 16px), linear-gradient(150deg, #0d2f2b, #16483e)'
    var rim = document.createElement('div')
    rim.className = 'orac-v2-rim'
    rim.setAttribute('aria-hidden', 'true')
    var rs = rim.style
    rs.position = 'absolute'; rs.top = '0'; rs.right = '0'; rs.bottom = '0'; rs.left = '0'
    rs.borderRadius = 'inherit'; rs.pointerEvents = 'none'; rs.border = '1px solid rgba(232,219,168,.42)'
    rs.boxShadow = 'inset 0 0 20px rgba(110,185,166,.30), inset 0 1px 6px rgba(242,224,175,.26)'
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
