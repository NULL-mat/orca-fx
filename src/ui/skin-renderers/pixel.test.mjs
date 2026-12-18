// V2 pixel-neon renderer contract tests. The renderer is a classic script,
// so it is loaded into a VM with a minimal fake window/document/canvas 2D
// context (same style as src/ui/skin-studio.test.mjs fakeContext).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const runtime = readFileSync(
  new URL('../../../panels/dashboard/skin-renderers/pixel.js', import.meta.url),
  'utf8'
)

function fakeContext() {
  const calls = []
  const record = (name) => (...args) => calls.push({ name, args })
  const gradient = { stops: [], addColorStop(t, c) { this.stops.push([t, c]) } }
  return {
    calls,
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    setTransform: record('setTransform'),
    clearRect: record('clearRect'),
    fillRect: record('fillRect'),
    strokeRect: record('strokeRect'),
    save: record('save'),
    restore: record('restore'),
    beginPath: record('beginPath'),
    moveTo: record('moveTo'),
    lineTo: record('lineTo'),
    quadraticCurveTo: record('quadraticCurveTo'),
    closePath: record('closePath'),
    fill: record('fill'),
    stroke: record('stroke'),
    createLinearGradient() { return gradient },
    createRadialGradient() { return gradient }
  }
}

function createEnv(config = {}) {
  const state = {
    raf: new Map(),
    nextRaf: 1,
    cancelled: [],
    ro: null,
    rootListeners: new Map(),
    mqHandlers: [],
    mql: null,
    dpr: config.dpr ?? 1,
    now: 0,
    noCanvasContext: Boolean(config.noCanvasContext),
    webglAvailable: false
  }

  function makeElement(tag) {
    const el = {
      tagName: String(tag).toUpperCase(),
      className: '',
      children: [],
      parentNode: null,
      attributes: {},
      style: {
        setProperty(name, value) { this[name] = value },
        removeProperty(name) { delete this[name] }
      },
      setAttribute(name, value) { this.attributes[name] = String(value) },
      getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null },
      appendChild(child) {
        if (child.parentNode) child.parentNode.removeChild(child)
        child.parentNode = el
        el.children.push(child)
        return child
      },
      insertBefore(child, ref) {
        if (child.parentNode) child.parentNode.removeChild(child)
        child.parentNode = el
        const index = ref ? el.children.indexOf(ref) : -1
        if (index < 0) el.children.push(child)
        else el.children.splice(index, 0, child)
        return child
      },
      removeChild(child) {
        const index = el.children.indexOf(child)
        if (index >= 0) {
          el.children.splice(index, 1)
          child.parentNode = null
        }
        return child
      },
      get firstChild() { return el.children[0] || null },
      getBoundingClientRect() { return el._rect || { width: 0, height: 0, left: 0, top: 0 } }
    }
    if (tag === 'canvas') {
      el.width = 0
      el.height = 0
      el._ctx = fakeContext()
      el.getContext = (type) => {
        if (type === '2d') return state.noCanvasContext ? null : el._ctx
        if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') {
          return state.webglAvailable ? {} : null
        }
        return null
      }
    }
    return el
  }

  const sandbox = {
    Math,
    JSON,
    Date,
    Object,
    Array,
    Number,
    String,
    Boolean,
    isFinite,
    parseFloat,
    parseInt,
    console,
    document: { createElement: makeElement },
    devicePixelRatio: state.dpr,
    performance: { now: () => state.now },
    getComputedStyle() {
      return { borderTopLeftRadius: (config.computedRadius ?? 24) + 'px' }
    },
    requestAnimationFrame(cb) {
      const id = state.nextRaf++
      state.raf.set(id, cb)
      return id
    },
    cancelAnimationFrame(id) {
      state.cancelled.push(id)
      state.raf.delete(id)
    },
    addEventListener(type, fn) {
      if (!state.rootListeners.has(type)) state.rootListeners.set(type, new Set())
      state.rootListeners.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      if (state.rootListeners.has(type)) state.rootListeners.get(type).delete(fn)
    },
    matchMedia(query) {
      const mql = {
        media: query,
        matches: Boolean(config.reducedMotion),
        addEventListener(type, fn) {
          if (type === 'change') state.mqHandlers.push(fn)
        },
        removeEventListener(type, fn) {
          if (type === 'change') state.mqHandlers = state.mqHandlers.filter((h) => h !== fn)
        },
        dispatch(matches) {
          mql.matches = matches
          for (const fn of state.mqHandlers.slice()) fn({ matches })
        }
      }
      state.mql = mql
      return mql
    }
  }
  class FakeResizeObserver {
    constructor(cb) {
      this.cb = cb
      this.targets = []
      this.disconnected = false
      state.ro = this
    }
    observe(target) { this.targets.push(target) }
    unobserve() {}
    disconnect() { this.disconnected = true }
    trigger() { if (!this.disconnected) this.cb([]) }
  }
  sandbox.ResizeObserver = FakeResizeObserver
  Object.defineProperty(sandbox, 'devicePixelRatio', {
    get() { return state.dpr },
    set(value) { state.dpr = value }
  })
  sandbox.window = sandbox
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(runtime, sandbox)

  const container = makeElement('div')
  container._rect = {
    width: config.width ?? 970,
    height: config.height ?? 510,
    left: 0,
    top: 0
  }
  const content = makeElement('div')
  content.className = 'host-content'
  container.appendChild(content)

  return {
    sandbox,
    state,
    container,
    content,
    material: sandbox.OrcaSkinV2Materials['pixel-neon'],
    makeElement
  }
}

function count(ctx, name) {
  return ctx.calls.filter((c) => c.name === name).length
}

function nextFrame(env, time) {
  env.state.now = time
  const pending = Array.from(env.state.raf.entries())
  env.state.raf.clear()
  for (const [, cb] of pending) cb(time)
}

test('pixel.js is a classic script registering the pixel-neon material', () => {
  assert.ok(!/^\s*(?:import|export)\s/m.test(runtime), 'no ES module syntax')
  assert.ok(!/\beval\s*\(/.test(runtime), 'no eval')
  const env = createEnv()
  const material = env.material
  assert.ok(material, 'registers OrcaSkinV2Materials["pixel-neon"]')
  assert.equal(material.id, 'pixel-neon')
  assert.equal(material.version, 2)
  assert.equal(typeof material.create, 'function')
  assert.equal(typeof material.normalizeOptions, 'function')
  assert.equal(material.defaults.strength, 0.6)
  assert.equal(material.defaults.speed, 0.35)
  assert.equal(material.defaults.density, 0.55)
  assert.equal(material.defaults.glow, 0.45)
  assert.equal(material.defaults.colors.primary, '#5ce6ff')
  assert.equal(material.defaults.colors.secondary, '#c56bff')
  assert.equal(material.defaults.tuning.pixelNeonSize, 8)
  assert.equal(material.defaults.tuning.pixelNeonDensity, 55)
  assert.equal(material.defaults.tuning.pixelNeonFlicker, 2)
  assert.equal(material.defaults.tuning.pixelNeonDecoration, 'none')
})

test('normalizeOptions clamps, validates and merges defensively', () => {
  const { material } = createEnv()
  const normalized = material.normalizeOptions({
    skin: 'something-else',
    theme: 'weird',
    motion: 'yes',
    reducedMotion: 1,
    strength: 9,
    speed: -2,
    density: 'not-a-number',
    glow: NaN,
    colors: { primary: 'notacolor', secondary: '#abc' },
    width: -10,
    height: 0,
    radius: -4,
    tuning: {
      pixelNeonSize: 99,
      pixelNeonDensity: 500,
      pixelNeonFlicker: -3,
      pixelNeonDecoration: 'dragon'
    }
  })
  assert.equal(normalized.skin, 'pixel-neon')
  assert.equal(normalized.theme, 'dark')
  assert.equal(normalized.motion, true)
  assert.equal(normalized.reducedMotion, true)
  assert.equal(normalized.strength, 1)
  assert.equal(normalized.speed, 0)
  assert.equal(normalized.density, 0.55)
  assert.equal(normalized.glow, 0.45)
  assert.equal(normalized.colors.primary, '#5ce6ff')
  assert.equal(normalized.colors.secondary, '#abc')
  assert.equal(normalized.width, 736)
  assert.equal(normalized.height, 95)
  assert.equal(normalized.radius, 0)
  assert.equal(normalized.tuning.pixelNeonSize, 16)
  assert.equal(normalized.tuning.pixelNeonDensity, 100)
  assert.equal(normalized.tuning.pixelNeonFlicker, 0)
  assert.equal(normalized.tuning.pixelNeonDecoration, 'none')

  const base = material.normalizeOptions({ strength: 0.9, glow: 0.8, colors: { primary: '#ff0000' } })
  const merged = material.normalizeOptions({ speed: 0.1, colors: { secondary: '#00ff00' } }, base)
  assert.equal(merged.strength, 0.9)
  assert.equal(merged.glow, 0.8)
  assert.equal(merged.colors.primary, '#ff0000')
  assert.equal(merged.colors.secondary, '#00ff00')
  assert.equal(merged.speed, 0.1)

  // never throws on junk input
  for (const junk of [null, undefined, 42, 'x', [], { colors: null, tuning: null }]) {
    const out = material.normalizeOptions(junk)
    assert.equal(out.skin, 'pixel-neon')
    assert.equal(out.strength, 0.6)
  }
})

test('create appends one non-interactive layer first with cached canvases', () => {
  const env = createEnv({ width: 970, height: 510, computedRadius: 24, dpr: 2 })
  const options = {
    skin: 'pixel-neon',
    theme: 'dark',
    motion: true,
    reducedMotion: false,
    strength: 0.6,
    speed: 0.35,
    density: 0.55,
    glow: 0.45,
    colors: { primary: '#5ce6ff', secondary: '#c56bff' },
    width: 970,
    height: 510,
    radius: 24,
    tuning: {}
  }
  const controller = env.material.create(env.container, options)
  for (const name of ['update', 'setPointer', 'clearPointer', 'resize', 'dispose', 'diagnostics']) {
    assert.equal(typeof controller[name], 'function', `${name} is a function`)
  }
  assert.equal(env.container.children.length, 2, 'layer + host content')
  const layer = env.container.children[0]
  assert.equal(layer.className, 'orac-v2-layer')
  assert.equal(layer.getAttribute('data-material'), 'pixel-neon')
  assert.equal(layer.getAttribute('aria-hidden'), 'true')
  const css = layer.style.cssText
  for (const rule of [
    'position:absolute',
    'inset:0',
    'pointer-events:none',
    'z-index:0',
    'overflow:hidden',
    'border-radius:inherit'
  ]) {
    assert.ok(css.includes(rule), `layer css contains ${rule}`)
  }
  assert.equal(layer.children.length, 2, 'background + fx canvases')
  const [bg, fx] = layer.children
  assert.equal(bg.width, 970 * 2, 'background canvas uses DPR')
  assert.equal(bg.height, 510 * 2)
  assert.equal(fx.width, 970 * 2)
  assert.equal(fx.height, 510 * 2)
  assert.ok(count(bg._ctx, 'fillRect') > 20, 'static pixel matrix drawn')
  assert.ok(count(bg._ctx, 'stroke') >= 6, 'neon rim strokes drawn')
  assert.ok(count(fx._ctx, 'fillRect') > 10, 'sparkle layer drawn')
  const diag = controller.diagnostics()
  assert.equal(diag.skin, 'pixel-neon')
  assert.equal(diag.webgl, false)
  assert.ok(Array.isArray(diag.layers) && diag.layers.length > 0)
  assert.equal(diag.animated, true)
  assert.equal(diag.counts.corners, 16, 'four corner clusters of four pixels')
  assert.equal(diag.counts.sparkles, 2, 'big sparkle + secondary plus')
  assert.equal(diag.options.tuning.pixelNeonSize, 8)
  assert.equal(env.state.raf.size, 1, 'RAF scheduled while animating')
  controller.dispose()
})

test('motion off, reduced motion, zero speed and zero flicker render a static frame', () => {
  const variants = [
    [{}, { motion: false }],
    [{}, { reducedMotion: true }],
    [{}, { speed: 0 }],
    [{}, { tuning: { pixelNeonFlicker: 0 } }],
    [{ reducedMotion: true }, {}]
  ]
  for (const [envConfig, optionPatch] of variants) {
    const env = createEnv({ width: 736, height: 95, dpr: 1, ...envConfig })
    const opts = { motion: true, reducedMotion: false, speed: 0.35, tuning: {}, ...optionPatch }
    const controller = env.material.create(env.container, opts)
    const label = JSON.stringify({ envConfig, optionPatch })
    assert.equal(env.state.raf.size, 0, `no animation for ${label}`)
    const diag = controller.diagnostics()
    assert.equal(diag.animated, false, `static diagnostics for ${label}`)
    const layer = env.container.children[0]
    const fx = layer.children[1]
    assert.ok(count(fx._ctx, 'fillRect') > 10, `static fx frame drawn for ${label}`)
    assert.ok(count(layer.children[0]._ctx, 'fillRect') > 10, `static background drawn for ${label}`)
    controller.dispose()
  }
})

test('RAF ticks advance the animation and dispose removes the layer and stops RAF', () => {
  const env = createEnv({ width: 970, height: 510, dpr: 1 })
  const controller = env.material.create(env.container, { motion: true, speed: 0.35 })
  assert.equal(env.state.raf.size, 1)
  const initialIds = Array.from(env.state.raf.keys())
  const firstFx = env.container.children[0].children[1]
  const before = count(firstFx._ctx, 'fillRect')
  nextFrame(env, 100)
  nextFrame(env, 133)
  nextFrame(env, 166)
  assert.equal(env.state.raf.size, 1, 'loop keeps one pending RAF')
  assert.ok(count(firstFx._ctx, 'fillRect') > before, 'fx layer redraws on animation frames')
  assert.ok(count(firstFx._ctx, 'clearRect') >= 1, 'fx layer cleared before redraw')

  const pending = Array.from(env.state.raf.values())
  controller.dispose()
  assert.equal(env.state.raf.size, 0, 'dispose cancels pending RAF')
  assert.ok(env.state.cancelled.length >= 1 || initialIds.length === 1)
  assert.equal(env.container.children.length, 1, 'layer removed from container')
  assert.equal(env.container.children[0], env.content, 'host content untouched')
  assert.equal(env.state.ro.disconnected, true, 'ResizeObserver disconnected')
  assert.equal(env.state.mqHandlers.length, 0, 'matchMedia listener removed')
  assert.equal((env.state.rootListeners.get('resize') || new Set()).size, 0, 'resize listener removed')

  // A frame callback that was already queued before dispose must not reschedule
  for (const cb of pending) cb(500)
  assert.equal(env.state.raf.size, 0, 'disposed loop does not reschedule')
  assert.equal(controller.diagnostics().disposed, true)
  assert.equal(controller.diagnostics().animated, false)
  assert.doesNotThrow(() => controller.dispose(), 'dispose is idempotent')
  assert.doesNotThrow(() => controller.update({ strength: 1 }), 'update after dispose is a no-op')
  assert.equal(env.container.children.length, 1)
})

test('update merges options and reuses the same layer without leaks', () => {
  const env = createEnv({ width: 970, height: 510, dpr: 1 })
  const controller = env.material.create(env.container, {
    strength: 0.6,
    glow: 0.45,
    density: 0.55,
    speed: 0.35,
    colors: { primary: '#5ce6ff', secondary: '#c56bff' }
  })
  const layer = env.container.children[0]
  const bg = layer.children[0]
  const fillsBefore = count(bg._ctx, 'fillRect')
  controller.update({ strength: 1, glow: 0.9, density: 0.9, speed: 0.8 })
  assert.equal(env.container.children.length, 2, 'still a single layer')
  assert.equal(env.container.children[0], layer, 'same layer node reused')
  let diag = controller.diagnostics()
  assert.equal(diag.options.strength, 1)
  assert.equal(diag.options.glow, 0.9)
  assert.equal(diag.options.density, 0.9)
  assert.equal(diag.options.colors.primary, '#5ce6ff', 'unspecified color preserved')
  assert.equal(diag.options.colors.secondary, '#c56bff')
  assert.ok(count(bg._ctx, 'fillRect') > fillsBefore, 'update redraws static layer')
  assert.ok(env.state.raf.size <= 1, 'never more than one pending RAF')

  controller.update({ colors: { secondary: '#ff3366' }, tuning: { pixelNeonSize: 12 } })
  diag = controller.diagnostics()
  assert.equal(diag.options.colors.secondary, '#ff3366')
  assert.equal(diag.options.colors.primary, '#5ce6ff')
  assert.equal(diag.options.tuning.pixelNeonSize, 12)
  assert.equal(env.container.children.length, 2)

  controller.update({ motion: false })
  assert.equal(env.state.raf.size, 0, 'update to motion:false stops RAF')
  assert.equal(controller.diagnostics().animated, false)
  controller.update({ motion: true })
  assert.equal(env.state.raf.size, 1, 'update back to motion:true restarts RAF')

  assert.doesNotThrow(() => controller.update(null))
  assert.doesNotThrow(() => controller.update({ strength: 'bad', colors: 5, tuning: 9 }))
  assert.equal(controller.diagnostics().options.strength, 1)
  controller.dispose()
})

test('setPointer and clearPointer are safe on static and animated renders', () => {
  const env = createEnv({ width: 970, height: 510, dpr: 1 })
  const controller = env.material.create(env.container, { motion: false })
  const fx = env.container.children[0].children[1]
  const before = count(fx._ctx, 'fillRect')
  assert.doesNotThrow(() => controller.setPointer(0.85, 0.15))
  assert.ok(count(fx._ctx, 'fillRect') > before, 'static frame redraws with pointer sheen')
  assert.doesNotThrow(() => controller.setPointer(-5, 42))
  assert.doesNotThrow(() => controller.setPointer('bad', null))
  assert.doesNotThrow(() => controller.setPointer())
  assert.doesNotThrow(() => controller.clearPointer())
  assert.doesNotThrow(() => controller.resize())
  controller.dispose()
  assert.doesNotThrow(() => controller.setPointer(0.5, 0.5))
  assert.doesNotThrow(() => controller.clearPointer())
})

test('resize follows ResizeObserver, explicit resize and caps DPR at 2', () => {
  const env = createEnv({ width: 970, height: 510, computedRadius: 24, dpr: 1 })
  const controller = env.material.create(env.container, { motion: true })
  const layer = env.container.children[0]
  const bg = layer.children[0]
  const fx = layer.children[1]
  assert.equal(bg.width, 970)
  assert.equal(bg.height, 510)
  env.container._rect = { width: 736, height: 95, left: 0, top: 0 }
  env.state.ro.trigger()
  assert.equal(bg.width, 736)
  assert.equal(bg.height, 95)
  assert.equal(fx.width, 736)
  assert.equal(fx.height, 95)

  env.container._rect = { width: 800, height: 200, left: 0, top: 0 }
  env.state.dpr = 3
  controller.resize()
  assert.equal(bg.width, 800 * 2, 'DPR capped at 2')
  assert.equal(bg.height, 200 * 2)
  assert.equal(env.container.children.length, 2, 'resize never adds layers')
  controller.dispose()
})

test('uses option size hints when the container has no measured box', () => {
  const env = createEnv({ width: 0, height: 0, computedRadius: 0, dpr: 1 })
  const controller = env.material.create(env.container, { width: 500, height: 120, radius: 16, motion: false })
  const bg = env.container.children[0].children[0]
  assert.equal(bg.width, 500)
  assert.equal(bg.height, 120)
  assert.equal(controller.diagnostics().size.width, 500)
  controller.dispose()
})

test('missing WebGL or missing 2D context falls back without throwing', () => {
  const env = createEnv({ width: 736, height: 95, dpr: 1, noCanvasContext: true })
  let controller
  assert.doesNotThrow(() => {
    controller = env.material.create(env.container, { motion: true })
  })
  assert.equal(env.container.children.length, 2)
  const diag = controller.diagnostics()
  assert.equal(diag.webgl, false)
  assert.equal(diag.skin, 'pixel-neon')
  assert.doesNotThrow(() => controller.update({ strength: 0.8 }))
  assert.doesNotThrow(() => controller.setPointer(0.2, 0.8))
  assert.doesNotThrow(() => controller.clearPointer())
  assert.doesNotThrow(() => controller.resize())
  assert.doesNotThrow(() => controller.dispose())
  // explicit webgl probe on a fake canvas stays unavailable
  const canvas = env.sandbox.document.createElement('canvas')
  assert.equal(canvas.getContext('webgl'), null, 'no WebGL needed')
})

test('matchMedia prefers-reduced-motion toggles animation at runtime', () => {
  const env = createEnv({ width: 970, height: 510, dpr: 1 })
  const controller = env.material.create(env.container, { motion: true })
  assert.equal(env.state.raf.size, 1)
  assert.ok(env.state.mql, 'matchMedia queried')
  assert.equal(env.state.mqHandlers.length, 1)
  env.state.mql.dispatch(true)
  assert.equal(env.state.raf.size, 0, 'reduced motion stops RAF')
  assert.equal(controller.diagnostics().animated, false)
  env.state.mql.dispatch(false)
  assert.equal(env.state.raf.size, 1, 'motion resumes when preference clears')
  assert.equal(controller.diagnostics().animated, true)
  controller.dispose()
})

test('honors tuning controls (pixel size, density, decoration, flicker)', () => {
  const env = createEnv({ width: 970, height: 510, dpr: 1 })
  const controller = env.material.create(env.container, {
    motion: true,
    tuning: { pixelNeonSize: 12, pixelNeonDensity: 20, pixelNeonFlicker: 8, pixelNeonDecoration: 'cat' }
  })
  const diag = controller.diagnostics()
  assert.equal(diag.options.tuning.pixelNeonSize, 12)
  assert.equal(diag.options.tuning.pixelNeonDensity, 20)
  assert.equal(diag.options.tuning.pixelNeonFlicker, 8)
  assert.equal(diag.options.tuning.pixelNeonDecoration, 'cat')
  assert.ok(diag.counts.crest > 0)
  assert.equal(diag.animated, true)
  controller.update({ tuning: { pixelNeonDecoration: 'star', pixelNeonFlicker: 0 } })
  assert.equal(controller.diagnostics().options.tuning.pixelNeonDecoration, 'star')
  assert.equal(env.state.raf.size, 0, 'flicker 0 freezes animation')
  controller.dispose()
})
