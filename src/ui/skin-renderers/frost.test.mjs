import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const rendererPath = path.resolve(
  here,
  '../../../panels/dashboard/skin-renderers/frost.js'
)
const source = fs.readFileSync(rendererPath, 'utf8')

function makeCtx(options = {}) {
  const record = { strokes: 0, fills: 0, images: 0, gradients: 0 }
  const gradient = () => {
    record.gradients += 1
    return { addColorStop() {} }
  }
  const base = {
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    createPattern() { return {} },
    createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h } },
    putImageData() {},
    drawImage() { record.images += 1 },
    stroke() { record.strokes += 1 },
    fill() { record.fills += 1 }
  }
  const proxy = new Proxy(base, {
    get(target, prop) {
      if (prop in target) return target[prop]
      if (prop === '__record') return record
      return function noop() {}
    },
    set(target, prop, value) {
      target[prop] = value
      return true
    }
  })
  return proxy
}

class FakeElement {
  constructor(tag, doc, opts) {
    this.tagName = String(tag).toUpperCase()
    this.ownerDocument = doc
    this.children = []
    this.parentNode = null
    this.style = {}
    this.attributes = {}
    this.className = ''
    this.innerHTML = ''
    this.width = 0
    this.height = 0
    this._ctx = opts && opts.noCtx ? null : makeCtx()
    this._rect = (opts && opts.rect) || { width: 736, height: 95 }
  }
  get firstChild() { return this.children[0] || null }
  setAttribute(name, value) { this.attributes[name] = String(value) }
  getAttribute(name) { return name in this.attributes ? this.attributes[name] : null }
  appendChild(child) {
    if (child.parentNode) child.parentNode.removeChild(child)
    this.children.push(child)
    child.parentNode = this
    return child
  }
  insertBefore(child, ref) {
    if (!ref) return this.appendChild(child)
    const idx = this.children.indexOf(ref)
    if (idx < 0) return this.appendChild(child)
    if (child.parentNode) child.parentNode.removeChild(child)
    this.children.splice(idx, 0, child)
    child.parentNode = this
    return child
  }
  removeChild(child) {
    const idx = this.children.indexOf(child)
    if (idx >= 0) this.children.splice(idx, 1)
    child.parentNode = null
    return child
  }
  remove() {
    if (this.parentNode) this.parentNode.removeChild(this)
  }
  getBoundingClientRect() {
    return { x: 0, y: 0, left: 0, top: 0, width: this._rect.width, height: this._rect.height }
  }
  getContext(type) {
    if (type !== '2d') return null
    return this._ctx
  }
}

function createEnv(opts = {}) {
  const rafQueue = new Map()
  const cancelled = []
  let rafSeq = 0
  const observers = []
  const mediaListeners = []
  const winListeners = {}

  const doc = {
    createElement(tag) {
      return new FakeElement(tag, doc, { noCtx: !!opts.noCtx })
    }
  }

  const root = {
    devicePixelRatio: opts.dpr === undefined ? 3 : opts.dpr,
    performance: { now: () => 1000 },
    document: doc,
    requestAnimationFrame(cb) {
      rafSeq += 1
      rafQueue.set(rafSeq, cb)
      return rafSeq
    },
    cancelAnimationFrame(id) {
      cancelled.push(id)
      rafQueue.delete(id)
    },
    addEventListener(type, fn) { (winListeners[type] = winListeners[type] || []).push(fn) },
    removeEventListener(type, fn) {
      const list = winListeners[type] || []
      const i = list.indexOf(fn)
      if (i >= 0) list.splice(i, 1)
    },
    matchMedia(query) {
      const mql = {
        media: query,
        matches: !!opts.reducedMotion,
        addEventListener(type, fn) { mediaListeners.push({ type, fn }) },
        removeEventListener(type, fn) {
          const i = mediaListeners.findIndex((m) => m.type === type && m.fn === fn)
          if (i >= 0) mediaListeners.splice(i, 1)
        }
      }
      return mql
    }
  }
  if (!opts.noRaf) {
    // rAF already attached above
  } else {
    delete root.requestAnimationFrame
    delete root.cancelAnimationFrame
  }
  if (!opts.noResizeObserver) {
    root.ResizeObserver = class {
      constructor(cb) {
        this.cb = cb
        this.observed = []
        this.disconnected = 0
        observers.push(this)
      }
      observe(el) { this.observed.push(el) }
      unobserve() {}
      disconnect() { this.disconnected += 1 }
    }
  }

  const sandbox = {
    window: root,
    document: doc,
    console,
    setTimeout,
    clearTimeout,
    Date,
    Math
  }
  const ctx = vm.createContext(sandbox)
  vm.runInContext(source, ctx, { filename: rendererPath })

  const materials = root.OrcaSkinV2Materials
  const material = materials && materials['frosted-crystal']

  function makeContainer(rect) {
    const el = new FakeElement('div', doc, { noCtx: !!opts.noCtx, rect: rect || { width: 736, height: 95 } })
    const first = new FakeElement('div', doc, { noCtx: !!opts.noCtx })
    first.className = 'host-content'
    el.appendChild(first)
    return el
  }

  return {
    root, doc, materials, material, ctx, sandbox,
    rafQueue, cancelled, observers, mediaListeners, winListeners,
    makeContainer,
    flush(ts) {
      const entries = Array.from(rafQueue.entries())
      rafQueue.clear()
      for (const [, cb] of entries) cb(ts)
    }
  }
}

test('renderer is a classic script and registers on OrcaSkinV2Materials', () => {
  assert.equal(/\bimport\s+[\w{*]/.test(source), false, 'must not use ES import syntax')
  assert.equal(/\bexport\s+(default|const|function|\{)/.test(source), false, 'must not use ES export syntax')
  assert.equal(/\beval\s*\(/.test(source), false, 'must not use eval')
  const env = createEnv()
  assert.ok(env.materials, 'OrcaSkinV2Materials registered')
  assert.ok(env.material, 'frosted-crystal material registered')
  assert.equal(env.material.id, 'frosted-crystal')
  assert.equal(env.material.version, 2)
  assert.equal(typeof env.material.create, 'function')
  assert.equal(typeof env.material.normalizeOptions, 'function')
  assert.equal(env.material.defaults.strength, 0.6)
  assert.equal(env.material.defaults.speed, 0.35)
  assert.equal(env.material.defaults.density, 0.55)
  assert.equal(env.material.defaults.glow, 0.45)
})

test('normalizeOptions handles missing, invalid and out-of-range input', () => {
  const env = createEnv()
  const norm = env.material.normalizeOptions
  for (const bad of [undefined, null, 'nope', 42, []]) {
    const o = norm(bad)
    assert.equal(o.skin, 'frosted-crystal')
    assert.equal(o.theme, 'dark')
    assert.equal(o.motion, true)
    assert.equal(o.reducedMotion, false)
    assert.equal(o.strength, 0.6)
    assert.equal(o.speed, 0.35)
    assert.equal(o.density, 0.55)
    assert.equal(o.glow, 0.45)
    assert.equal(o.colors.primary, '#bfe4f2')
    assert.equal(o.colors.secondary, '#8b7cf6')
    assert.equal(o.radius, 14)
    assert.ok(o.tuning && typeof o.tuning === 'object')
    assert.equal(o.tuning.crystalDensity, 55)
    assert.equal(o.tuning.crystalPlacement, 'diagonal')
  }
  const clamped = norm({ strength: 9, speed: -3, density: 5, glow: -1, theme: 'neon', motion: 0, reducedMotion: 'true', colors: { primary: 'bad', secondary: '#abc' } })
  assert.equal(clamped.strength, 1)
  assert.equal(clamped.speed, 0)
  assert.equal(clamped.density, 1)
  assert.equal(clamped.glow, 0)
  assert.equal(clamped.theme, 'dark')
  assert.equal(clamped.motion, false)
  assert.equal(clamped.reducedMotion, true)
  assert.equal(clamped.colors.primary, '#bfe4f2')
  assert.match(clamped.colors.secondary, /^#[0-9a-f]{6}$/i)

  const tuned = norm({
    skin: 'frosted-crystal', theme: 'light', motion: true, strength: 0.9, speed: 0.5, density: 0.8, glow: 0.7,
    colors: { primary: '#aabbcc', secondary: '#123456' }, width: 970, height: 510, radius: 24,
    tuning: {
      crystalDensity: 200, crystalOpacity: -5, crystalReach: 70, crystalGrain: 30, crystalComplexity: 80,
      crystalPlacement: 'four-corners', crystalMode: 'grow', crystalSize: 60, crystalRefraction: 40
    }
  })
  assert.equal(tuned.theme, 'light')
  assert.equal(tuned.colors.primary, '#aabbcc')
  assert.equal(tuned.width, 970)
  assert.equal(tuned.height, 510)
  assert.equal(tuned.radius, 24)
  assert.equal(tuned.tuning.crystalDensity, 100)
  assert.equal(tuned.tuning.crystalOpacity, 0)
  assert.equal(tuned.tuning.crystalReach, 70)
  assert.equal(tuned.tuning.crystalPlacement, 'four-corners')
  assert.equal(tuned.tuning.crystalMode, 'grow')
  const badTune = norm({ tuning: { crystalPlacement: 'mars', crystalMode: 'warp', crystalComplexity: 'x' } })
  assert.equal(badTune.tuning.crystalPlacement, 'diagonal')
  assert.equal(badTune.tuning.crystalMode, 'static')
  assert.equal(badTune.tuning.crystalComplexity, 58)
})

test('create builds a single hidden layer as first child and returns the controller API', () => {
  const env = createEnv()
  const container = env.makeContainer({ width: 736, height: 95 })
  const ctrl = env.material.create(container, { motion: true, speed: 0.35 })
  for (const name of ['update', 'setPointer', 'clearPointer', 'resize', 'dispose', 'diagnostics']) {
    assert.equal(typeof ctrl[name], 'function', 'controller method ' + name)
  }
  assert.equal(container.firstChild.className, 'orac-v2-layer')
  assert.equal(container.firstChild.getAttribute('data-material'), 'frosted-crystal')
  assert.equal(container.firstChild.getAttribute('aria-hidden'), 'true')
  const style = container.firstChild.style
  assert.equal(style.position, 'absolute')
  assert.equal(style.pointerEvents, 'none')
  assert.equal(style.zIndex, '0')
  assert.equal(style.overflow, 'hidden')
  assert.equal(style.borderRadius, 'inherit')

  const layer = container.firstChild
  const canvases = layer.children.filter((c) => c.tagName === 'CANVAS')
  assert.equal(canvases.length, 2, 'static + fx canvas')
  // devicePixelRatio 3 must be capped to 2
  assert.equal(canvases[0].width, Math.round(736 * 2))
  assert.equal(canvases[0].height, Math.round(95 * 2))
  const rim = layer.children.find((c) => String(c.className).indexOf('rim') >= 0)
  assert.ok(rim, 'svg rim host present')
  assert.ok(String(rim.innerHTML).indexOf('<svg') === 0, 'rim svg markup injected')
  assert.ok(String(rim.innerHTML).indexOf('orac-v2-frost-') >= 0, 'svg ids are prefixed')

  const diag = ctrl.diagnostics()
  assert.equal(diag.skin, 'frosted-crystal')
  assert.equal(diag.webgl, false)
  assert.equal(diag.animated, true)
  assert.ok(Array.isArray(diag.layers) && diag.layers.indexOf('frost') >= 0 && diag.layers.indexOf('rim') >= 0)

  // static paint happened via the 2d context
  const rec = canvases[0]._ctx.__record
  assert.ok(rec.strokes > 40, 'frost dendrites drew strokes: ' + rec.strokes)
  assert.ok(rec.fills > 100, 'glass/facets filled: ' + rec.fills)

  // observers wired
  assert.equal(env.observers.length, 1)
  assert.equal(env.observers[0].observed[0], container)
  assert.equal(env.mediaListeners.length, 1)

  // animation loop schedules and keeps scheduling
  assert.equal(env.rafQueue.size, 1)
  env.flush(1040)
  assert.equal(env.rafQueue.size, 1, 'frame re-scheduled')
  env.flush(1080)
  assert.equal(env.rafQueue.size, 1)

  ctrl.dispose()
})

test('update keeps a single layer, re-renders and can stop/restart animation', () => {
  const env = createEnv()
  const container = env.makeContainer({ width: 970, height: 510 })
  const ctrl = env.material.create(container, { motion: true, speed: 0.35 })
  assert.equal(env.rafQueue.size, 1)
  const layer = container.firstChild

  ctrl.update({ motion: false, strength: 0.9, tuning: { crystalMode: 'grow', crystalPlacement: 'four-corners' } })
  const layers = container.children.filter((c) => c.className === 'orac-v2-layer')
  assert.equal(layers.length, 1, 'update must not leak layers')
  assert.equal(layers[0], layer, 'same layer reused')
  assert.equal(ctrl.diagnostics().animated, false)
  assert.equal(env.rafQueue.size, 0, 'animation stopped when motion=false')
  assert.ok(env.cancelled.length >= 1, 'pending raf cancelled')
  env.flush(1120)
  assert.equal(env.rafQueue.size, 0, 'no frames after stop')

  ctrl.update({ motion: true, reducedMotion: true })
  assert.equal(ctrl.diagnostics().animated, false)
  assert.equal(env.rafQueue.size, 0)

  ctrl.update({ reducedMotion: false, motion: true, speed: 0.6 })
  assert.equal(ctrl.diagnostics().animated, true)
  assert.equal(env.rafQueue.size, 1)

  // speed 0 freezes
  ctrl.update({ speed: 0 })
  assert.equal(ctrl.diagnostics().animated, false)
  assert.equal(env.rafQueue.size, 0)

  ctrl.update({ speed: 0.4 })
  assert.equal(ctrl.diagnostics().animated, true)

  ctrl.dispose()
})

test('setPointer / clearPointer / resize are safe and size-aware', () => {
  const env = createEnv()
  const container = env.makeContainer({ width: 736, height: 95 })
  const ctrl = env.material.create(container, { motion: true })
  ctrl.setPointer(0.85, 0.15)
  ctrl.setPointer(5, -3)
  ctrl.setPointer(NaN, 0.5)
  ctrl.setPointer('abc', null)
  env.flush(1040)
  env.flush(1080)
  ctrl.clearPointer()
  env.flush(1120)
  assert.equal(ctrl.diagnostics().skin, 'frosted-crystal')

  const staticEnv = createEnv()
  const staticCard = staticEnv.makeContainer({ width: 970, height: 510 })
  const staticCtrl = staticEnv.material.create(staticCard, { motion: false })
  staticCtrl.setPointer(0.2, 0.8)
  staticCtrl.clearPointer()
  assert.equal(staticCtrl.diagnostics().animated, false)

  // resize picks up new container rect
  container._rect = { width: 970, height: 510 }
  ctrl.resize()
  const fxCanvas = container.firstChild.children.find((c) => String(c.className).indexOf('fx') >= 0)
  assert.equal(fxCanvas.width, Math.round(970 * 2))
  assert.equal(fxCanvas.height, Math.round(510 * 2))

  ctrl.dispose()
  staticCtrl.dispose()
})

test('dispose removes the layer, disconnects observers and stops scheduling', () => {
  const env = createEnv()
  const container = env.makeContainer()
  const ctrl = env.material.create(container, { motion: true })
  const before = env.rafQueue.size
  assert.equal(before, 1)
  ctrl.dispose()
  assert.equal(container.children.filter((c) => c.className === 'orac-v2-layer').length, 0, 'layer removed')
  assert.equal(env.rafQueue.size, 0, 'raf cancelled')
  assert.ok(env.cancelled.length >= 1)
  assert.equal(ctrl.diagnostics().animated, false)
  assert.equal(ctrl.diagnostics().layers.length, 0)
  assert.equal(env.observers[0].disconnected, 1, 'ResizeObserver disconnected')
  assert.equal(env.mediaListeners.length, 0, 'matchMedia listener removed')
  // calls after dispose are no-ops and never throw
  ctrl.update({ strength: 1 })
  ctrl.setPointer(0.5, 0.5)
  ctrl.clearPointer()
  ctrl.resize()
  ctrl.dispose()
  env.flush(1200)
  assert.equal(env.rafQueue.size, 0)
  assert.equal(container.children.filter((c) => c.className === 'orac-v2-layer').length, 0)
})

test('missing 2d canvas API does not throw and still returns a working controller', () => {
  const env = createEnv({ noCtx: true })
  const container = env.makeContainer()
  let ctrl
  assert.doesNotThrow(() => { ctrl = env.material.create(container, { motion: true }) })
  assert.equal(container.firstChild.className, 'orac-v2-layer')
  assert.doesNotThrow(() => {
    ctrl.setPointer(0.3, 0.3)
    ctrl.clearPointer()
    ctrl.resize()
    ctrl.update({ motion: false })
  })
  assert.doesNotThrow(() => env.flush(1040))
  const diag = ctrl.diagnostics()
  assert.equal(diag.skin, 'frosted-crystal')
  assert.equal(typeof diag.animated, 'boolean')
  assert.doesNotThrow(() => ctrl.dispose())
  assert.equal(container.children.filter((c) => c.className === 'orac-v2-layer').length, 0)
})

test('works without ResizeObserver / matchMedia / requestAnimationFrame and honors reduced motion', () => {
  const env = createEnv({ noResizeObserver: true, reducedMotion: true })
  const container = env.makeContainer()
  const ctrl = env.material.create(container, { motion: true })
  assert.equal(ctrl.diagnostics().animated, false, 'prefers-reduced-motion forces static')
  assert.equal(env.rafQueue.size, 0)
  assert.equal((env.winListeners.resize || []).length, 1, 'window resize fallback attached')
  ctrl.dispose()
  assert.equal((env.winListeners.resize || []).length, 0, 'window resize listener removed')

  const noRaf = createEnv({ noRaf: true })
  const card = noRaf.makeContainer()
  const c2 = noRaf.material.create(card, { motion: true, reducedMotion: false })
  assert.equal(c2.diagnostics().animated, false)
  assert.doesNotThrow(() => c2.update({ motion: true }))
  c2.dispose()

  // garbage container returns a harmless stub
  const stub = env.material.create(null, {})
  assert.equal(typeof stub.dispose, 'function')
  assert.doesNotThrow(() => stub.dispose())
})

test('default-size controller renders at compact 736x95 and reference 970x510 from options hints', () => {
  const env = createEnv()
  const cardSmall = env.makeContainer({ width: 0, height: 0 })
  const c1 = env.material.create(cardSmall, { width: 736, height: 95, radius: 14, motion: false })
  const staticCanvas = cardSmall.firstChild.children.find((c) => String(c.className).indexOf('static') >= 0)
  assert.equal(staticCanvas.width, Math.round(736 * 2))
  assert.equal(staticCanvas.height, Math.round(95 * 2))
  const recSmall = staticCanvas._ctx.__record
  assert.ok(recSmall.strokes > 30, 'compact still draws frost')
  c1.dispose()

  const cardBig = env.makeContainer({ width: 970, height: 510 })
  const c2 = env.material.create(cardBig, { width: 970, height: 510, radius: 24, motion: false })
  const bigCanvas = cardBig.firstChild.children.find((c) => String(c.className).indexOf('static') >= 0)
  assert.equal(bigCanvas.width, Math.round(970 * 2))
  assert.equal(bigCanvas.height, Math.round(510 * 2))
  c2.dispose()
})
