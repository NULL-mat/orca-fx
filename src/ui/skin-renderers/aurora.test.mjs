import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const here = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(
  join(here, '..', '..', '..', 'panels', 'dashboard', 'skin-renderers', 'aurora.js'),
  'utf8'
)

function makeGL(opts = {}) {
  const gl = {
    VERTEX_SHADER: 35633,
    FRAGMENT_SHADER: 35632,
    COMPILE_STATUS: 35713,
    LINK_STATUS: 35714,
    ARRAY_BUFFER: 34962,
    STATIC_DRAW: 35044,
    FLOAT: 5126,
    TRIANGLE_STRIP: 5,
    draws: 0,
    uniforms: 0,
    deleted: { programs: 0, shaders: 0, buffers: 0 },
    loseContextCalls: 0,
    createShader() { return {} },
    shaderSource() {},
    compileShader() {},
    getShaderParameter() { return opts.compileOk !== false },
    getShaderInfoLog() { return opts.compileOk === false ? 'compile failed (test)' : '' },
    deleteShader() { gl.deleted.shaders += 1 },
    createProgram() { return {} },
    attachShader() {},
    linkProgram() {},
    getProgramParameter() { return opts.linkOk !== false },
    getProgramInfoLog() { return opts.linkOk === false ? 'link failed (test)' : '' },
    deleteProgram() { gl.deleted.programs += 1 },
    useProgram() {},
    createBuffer() { return {} },
    bindBuffer() {},
    bufferData() {},
    deleteBuffer() { gl.deleted.buffers += 1 },
    getAttribLocation() { return 0 },
    enableVertexAttribArray() {},
    vertexAttribPointer() {},
    getUniformLocation() { return {} },
    viewport() {},
    uniform1f() { gl.uniforms += 1 },
    uniform2f() { gl.uniforms += 1 },
    uniform3f() { gl.uniforms += 1 },
    drawArrays() { gl.draws += 1 },
    getExtension(name) {
      if (name !== 'WEBGL_lose_context') return null
      return { loseContext() { gl.loseContextCalls += 1 } }
    }
  }
  return gl
}

function make2d() {
  const grad = { addColorStop() {} }
  const ctx = {
    fills: 0,
    strokes: 0,
    createLinearGradient() { return grad },
    createRadialGradient() { return grad },
    fillRect() { ctx.fills += 1 },
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    bezierCurveTo() {},
    quadraticCurveTo() {},
    stroke() { ctx.strokes += 1 },
    fill() {}
  }
  return ctx
}

function makeElement(tag, env) {
  const el = {
    tagName: String(tag).toUpperCase(),
    className: '',
    style: {},
    attributes: {},
    children: [],
    parentNode: null,
    width: 0,
    height: 0,
    get firstChild() { return el.children[0] || null },
    setAttribute(name, value) { el.attributes[name] = String(value) },
    getAttribute(name) { return el.attributes[name] === undefined ? null : el.attributes[name] },
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child)
      child.parentNode = el
      el.children.push(child)
      return child
    },
    insertBefore(child, ref) {
      if (child.parentNode) child.parentNode.removeChild(child)
      const idx = el.children.indexOf(ref)
      child.parentNode = el
      if (idx < 0) el.children.push(child)
      else el.children.splice(idx, 0, child)
      return child
    },
    replaceChild(next, old) {
      const idx = el.children.indexOf(old)
      if (idx < 0) throw new Error('replaceChild: missing old child')
      if (next.parentNode) next.parentNode.removeChild(next)
      next.parentNode = el
      old.parentNode = null
      el.children.splice(idx, 1, next)
      return old
    },
    removeChild(child) {
      const idx = el.children.indexOf(child)
      if (idx < 0) throw new Error('removeChild: missing child')
      el.children.splice(idx, 1)
      child.parentNode = null
      return child
    },
    getBoundingClientRect() {
      return { width: env.rect.width, height: env.rect.height, left: 0, top: 0 }
    },
    getContext(type) {
      if (type === 'webgl' || type === 'experimental-webgl') {
        if (env.webgl === 'throw') throw new Error('webgl blocked (test)')
        if (env.webgl === 'none') return null
        if (!env.gl) env.gl = makeGL(env.glOpts)
        return env.gl
      }
      if (type === '2d') {
        if (!env.has2d) return null
        if (!env.ctx2d) env.ctx2d = make2d()
        return env.ctx2d
      }
      return null
    }
  }
  return el
}

function makeEnv(overrides = {}) {
  const env = {
    webgl: 'ok',
    has2d: true,
    glOpts: {},
    rect: { width: 736, height: 95 },
    radius: '14px',
    reduced: false,
    gl: null,
    ctx2d: null,
    raf: { next: 1, pending: new Map() },
    mediaListeners: [],
    resizeObserver: null,
    ...overrides
  }
  const sandbox = {
    devicePixelRatio: 2,
    document: {
      createElement(tag) { return makeElement(tag, env) }
    },
    getComputedStyle() { return { borderTopLeftRadius: env.radius } },
    requestAnimationFrame(fn) {
      const id = env.raf.next++
      env.raf.pending.set(id, fn)
      return id
    },
    cancelAnimationFrame(id) { env.raf.pending.delete(id) },
    matchMedia() {
      const mql = {
        matches: env.reduced,
        addEventListener(type, fn) { env.mediaListeners.push({ type, fn }) },
        removeEventListener(type, fn) {
          const i = env.mediaListeners.findIndex((l) => l.type === type && l.fn === fn)
          if (i >= 0) env.mediaListeners.splice(i, 1)
        }
      }
      return mql
    },
    ResizeObserver: class {
      constructor(cb) {
        this.cb = cb
        this.observed = []
        this.disconnected = 0
        env.resizeObserver = this
      }
      observe(target) { this.observed.push(target) }
      disconnect() { this.disconnected += 1 }
    },
    addEventListener() { env.winResize = (env.winResize || 0) + 1 },
    removeEventListener() { env.winResizeRemoved = (env.winResizeRemoved || 0) + 1 }
  }
  sandbox.window = sandbox
  vm.createContext(sandbox)
  vm.runInContext(source, sandbox, { filename: 'aurora.js' })
  const material = sandbox.OrcaSkinV2Materials && sandbox.OrcaSkinV2Materials['aurora-glass']
  return { env, sandbox, material, make: (opts) => makeElement('div', env) }
}

function tick(env, ts) {
  const entry = env.raf.pending.entries().next().value
  if (!entry) return false
  const [id, fn] = entry
  env.raf.pending.delete(id)
  fn(ts)
  return true
}

const BASE_OPTS = {
  motion: true,
  reducedMotion: false,
  strength: 0.6,
  speed: 0.35,
  density: 0.55,
  glow: 0.45,
  width: 736,
  height: 95,
  radius: 14
}

test('is a classic script and registers OrcaSkinV2Materials["aurora-glass"]', () => {
  assert.equal(/\bimport\s+[\w{*]/.test(source), false, 'no import syntax')
  assert.equal(/\bexport\s+(default|const|function|class|\{)/.test(source), false, 'no export syntax')
  assert.equal(/\beval\s*\(/.test(source), false, 'no eval')
  const { material } = makeEnv()
  assert.ok(material, 'material registered')
  assert.equal(material.id, 'aurora-glass')
  assert.equal(material.version, 2)
  assert.equal(typeof material.create, 'function')
  assert.equal(typeof material.defaults, 'object')
  assert.equal(material.defaults.strength, 0.6)
  assert.equal(material.defaults.speed, 0.35)
  assert.equal(material.defaults.density, 0.55)
  assert.equal(material.defaults.glow, 0.45)
  assert.equal(material.defaults.tuning.auroraBandCount, 5)
})

test('normalizeOptions falls back defensively and clamps ranges', () => {
  const { material } = makeEnv()
  const def = material.normalizeOptions()
  assert.equal(def.skin, 'aurora-glass')
  assert.equal(def.theme, 'dark')
  assert.equal(def.motion, true)
  assert.equal(def.strength, 0.6)
  assert.equal(def.colors.primary.length, 3)
  assert.equal(def.colors.secondary.length, 3)
  assert.equal(def.tuning.auroraFlowSpeed, 50)
  assert.equal(def.tuning.auroraColorBlend, 50)
  assert.equal(def.tuning.auroraWaveAmplitude, 50)

  const weird = material.normalizeOptions({
    theme: 'neon',
    strength: 'nope',
    speed: -3,
    density: 9,
    glow: '0.5',
    colors: { primary: '#ffffff', secondary: 'rgb(0, 128, 255)' },
    width: -10,
    height: 'NaN',
    radius: -5,
    tuning: { auroraBandCount: 99, auroraFlowSpeed: -4, auroraColorBlend: 500, auroraWaveAmplitude: 'x' }
  })
  assert.equal(weird.theme, 'dark')
  assert.equal(weird.strength, 0.6)
  assert.equal(weird.speed, 0)
  assert.equal(weird.density, 1)
  assert.equal(weird.glow, 0.5)
  assert.deepEqual(Array.from(weird.colors.primary), [1, 1, 1])
  assert.equal(weird.colors.secondary[0], 0)
  assert.equal(weird.colors.secondary[2], 1)
  assert.equal(weird.width, 1)
  assert.equal(weird.height, 95)
  assert.equal(weird.radius, 0)
  assert.equal(weird.tuning.auroraBandCount, 10)
  assert.equal(weird.tuning.auroraFlowSpeed, 0)
  assert.equal(weird.tuning.auroraColorBlend, 100)
  assert.equal(weird.tuning.auroraWaveAmplitude, 50)
})

test('WebGL path: layer injection, controller API, update, pointer, dispose', () => {
  const { env, material, make } = makeEnv()
  const container = make('div')
  const existing = make('div')
  container.appendChild(existing)

  const ctrl = material.create(container, BASE_OPTS)
  for (const method of ['update', 'setPointer', 'clearPointer', 'resize', 'dispose', 'diagnostics']) {
    assert.equal(typeof ctrl[method], 'function', method + ' present')
  }

  // layer sits behind existing content and has the required shape
  assert.equal(container.children.length, 2)
  const layer = container.children[0]
  assert.equal(layer.className, 'orac-v2-layer')
  assert.equal(layer.getAttribute('data-material'), 'aurora-glass')
  assert.equal(layer.getAttribute('aria-hidden'), 'true')
  assert.match(layer.style.cssText, /position:absolute/)
  assert.match(layer.style.cssText, /pointer-events:none/)
  assert.match(layer.style.cssText, /z-index:0/)
  assert.match(layer.style.cssText, /border-radius:inherit/)
  assert.equal(layer.children.length, 1)
  const canvas = layer.children[0]
  assert.equal(canvas.width, 736 * 2) // DPR capped at 2
  assert.equal(canvas.height, 95 * 2)
  assert.ok(env.gl, 'webgl context created')
  assert.ok(env.gl.draws >= 1, 'rendered at least once')

  const diag = ctrl.diagnostics()
  assert.equal(diag.skin, 'aurora-glass')
  assert.equal(diag.webgl, true)
  assert.equal(diag.animated, true)
  assert.deepEqual(Array.from(diag.layers), ['webgl-aurora'])
  assert.equal(env.raf.pending.size, 1, 'one RAF scheduled')
  assert.equal(env.mediaListeners.length, 1, 'reduced-motion listener attached')
  assert.ok(env.resizeObserver && env.resizeObserver.observed.length === 1, 'ResizeObserver attached')

  // animation frames advance time and redraw
  const drawsBefore = env.gl.draws
  assert.equal(tick(env, 1000), true)
  assert.equal(tick(env, 1100), true)
  assert.ok(env.gl.draws > drawsBefore, 'redrew on frame')
  assert.equal(env.raf.pending.size, 1, 'rescheduled next frame')

  // pointer updates do not throw
  ctrl.setPointer(0.8, 0.2)
  ctrl.setPointer(-5, 99)
  ctrl.clearPointer()

  // update does not leak layers or listeners
  ctrl.update({ strength: 0.9, tuning: { auroraBandCount: 8 } })
  ctrl.update({ theme: 'light', colors: { primary: '#123456' } })
  ctrl.update(BASE_OPTS)
  assert.equal(container.children.length, 2, 'still one layer')
  assert.equal(layer.children.length, 1, 'still one canvas')
  assert.equal(env.raf.pending.size, 1, 'still one RAF')

  // static modes stop the loop
  ctrl.update({ motion: false })
  assert.equal(ctrl.diagnostics().animated, false)
  assert.equal(env.raf.pending.size, 0, 'RAF cancelled when motion is off')
  ctrl.update({ motion: true, reducedMotion: true })
  assert.equal(ctrl.diagnostics().animated, false)
  assert.equal(env.raf.pending.size, 0)
  ctrl.update({ motion: true, reducedMotion: false, speed: 0 })
  assert.equal(ctrl.diagnostics().animated, false)
  ctrl.update({ motion: true, speed: 0.35 })
  assert.equal(ctrl.diagnostics().animated, true)
  assert.equal(env.raf.pending.size, 1)

  // explicit resize picks up new container size
  env.rect.width = 970
  env.rect.height = 510
  env.radius = '24px'
  ctrl.resize()
  assert.equal(canvas.width, 970 * 2)
  assert.equal(canvas.height, 510 * 2)
  assert.equal(env.gl.draws > 0, true)

  // dispose frees resources and removes the layer
  ctrl.dispose()
  assert.equal(layer.parentNode, null)
  assert.equal(container.children.length, 1)
  assert.equal(container.children[0], existing)
  assert.equal(env.raf.pending.size, 0, 'no RAF left after dispose')
  assert.ok(env.gl.deleted.programs >= 1, 'program deleted')
  assert.ok(env.gl.deleted.shaders >= 2, 'shaders deleted')
  assert.ok(env.gl.deleted.buffers >= 1, 'buffer deleted')
  assert.equal(env.gl.loseContextCalls, 1, 'loseContext requested')
  assert.equal(env.mediaListeners.length, 0, 'reduced-motion listener removed')
  assert.equal(env.resizeObserver.disconnected, 1, 'ResizeObserver disconnected')
  assert.equal(ctrl.diagnostics().webgl, false)

  // calls after dispose are safe no-ops
  const drawsAtDispose = env.gl.draws
  ctrl.update({ strength: 1 })
  ctrl.setPointer(0.1, 0.1)
  ctrl.clearPointer()
  ctrl.resize()
  ctrl.dispose()
  assert.equal(env.gl.draws, drawsAtDispose)
  assert.equal(env.gl.loseContextCalls, 1)
  assert.equal(env.raf.pending.size, 0)
})

test('missing WebGL falls back to Canvas 2D without throwing', () => {
  const { env, material, make } = makeEnv({ webgl: 'none', has2d: true })
  const container = make('div')
  assert.doesNotThrow(() => {
    const ctrl = material.create(container, BASE_OPTS)
    const diag = ctrl.diagnostics()
    assert.equal(diag.webgl, false)
    assert.deepEqual(Array.from(diag.layers), ['fallback-2d'])
    assert.equal(diag.renderer, 'canvas2d')
    assert.equal(diag.animated, true)
    assert.ok(env.ctx2d && env.ctx2d.fills > 0, 'fallback 2d painted')
    assert.ok(env.ctx2d.strokes > 0, 'fallback 2d drew ribbons/rim')
    ctrl.setPointer(0.3, 0.7)
    ctrl.clearPointer()
    ctrl.update({ motion: false, strength: 0.9 })
    assert.equal(ctrl.diagnostics().animated, false)
    ctrl.dispose()
  })
  assert.equal(container.children.length, 0, 'layer removed on dispose')
  assert.equal(env.raf.pending.size, 0)
})

test('WebGL that throws on getContext also falls back without throwing', () => {
  const { material, make } = makeEnv({ webgl: 'throw', has2d: false })
  const container = make('div')
  let ctrl = null
  assert.doesNotThrow(() => { ctrl = material.create(container, BASE_OPTS) })
  const diag = ctrl.diagnostics()
  assert.equal(diag.webgl, false)
  assert.equal(diag.renderer, 'css')
  assert.deepEqual(Array.from(diag.layers), ['fallback-css'])
  const layer = container.children[0]
  assert.equal(typeof layer.style.background, 'string')
  assert.match(layer.style.background, /gradient/)
  ctrl.dispose()
})

test('shader compile failure reports glError and falls back to Canvas 2D', () => {
  const { env, material, make } = makeEnv({ glOpts: { compileOk: false } })
  const container = make('div')
  let ctrl = null
  assert.doesNotThrow(() => { ctrl = material.create(container, BASE_OPTS) })
  const diag = ctrl.diagnostics()
  assert.equal(diag.webgl, false)
  assert.equal(diag.renderer, 'canvas2d')
  assert.ok(typeof diag.glError === 'string' && diag.glError.length > 0, 'glError recorded')
  assert.ok(env.ctx2d.fills > 0)
  ctrl.dispose()
})

test('motion:false / reducedMotion / prefers-reduced-motion stay static', () => {
  const { env, material, make } = makeEnv()
  const container = make('div')
  const ctrl = material.create(container, { ...BASE_OPTS, motion: false })
  assert.equal(ctrl.diagnostics().animated, false)
  assert.equal(env.raf.pending.size, 0, 'no RAF for static frame')
  const draws = env.gl.draws
  ctrl.setPointer(0.7, 0.3)
  assert.ok(env.gl.draws > draws, 'pointer re-renders static frame')
  const afterPointer = env.gl.draws
  ctrl.clearPointer()
  assert.ok(env.gl.draws > afterPointer, 'clearPointer re-renders static frame')
  ctrl.dispose()

  const env2 = makeEnv({ reduced: true })
  const ctrl2 = env2.material.create(env2.make('div'), BASE_OPTS)
  assert.equal(ctrl2.diagnostics().animated, false, 'reduced-motion media query freezes')
  assert.equal(env2.env.raf.pending.size, 0)
  ctrl2.dispose()
  const ctrl3 = env2.material.create(env2.make('div'), { ...BASE_OPTS, reducedMotion: true })
  assert.equal(ctrl3.diagnostics().animated, false, 'reducedMotion option freezes')
  assert.equal(env2.env.raf.pending.size, 0)
  ctrl3.dispose()
})
