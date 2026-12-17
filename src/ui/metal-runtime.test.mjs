// Runtime contract for the circular metal send button.
//
// The renderer and the Orca adapter are classic scripts. This suite runs both
// in a VM with a small fake DOM: a recording WebGL2 context exercises the GPU
// path (shader source, uniforms, draw), and a per-pixel Canvas 2D context
// exercises the no-WebGL fallback. No real GPU or pixel comparison is needed
// to verify configuration plumbing, trigger gating and disposal.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { buildSource } from '../../tools/ui-inject.mjs'
import { METAL_DEFAULTS, METAL_MATERIALS } from './liquid-metal.ts'

const rendererSource = readFileSync(
  new URL('../../panels/dashboard/metal-fx.js', import.meta.url),
  'utf8'
)
const adapterSource = readFileSync(
  new URL('../../panels/dashboard/liquid-metal.js', import.meta.url),
  'utf8'
)
const previewSource = readFileSync(
  new URL('../../panels/dashboard/metal-preview.js', import.meta.url),
  'utf8'
)
const html = readFileSync(
  new URL('../../panels/dashboard/index.html', import.meta.url),
  'utf8'
)
const css = readFileSync(
  new URL('../../panels/dashboard/visual.css', import.meta.url),
  'utf8'
)

/* ------------------------------------------------------------------ DOM -- */

function makeStyle() {
  return {
    setProperty(name, value) {
      this[name] = value
    },
    removeProperty(name) {
      delete this[name]
    }
  }
}

function makeCtx(canvas, { webgl = null } = {}) {
  const ctx = {
    canvas,
    transforms: [],
    draws: 0,
    putImageDataCalls: 0,
    lastImage: null,
    setTransform() {},
    clearRect() {},
    drawImage() {
      this.draws += 1
      this.lastDraw = Array.prototype.slice.call(arguments)
    },
    createImageData(width, height) {
      return { width, height, data: new Uint8ClampedArray(width * height * 4) }
    },
    putImageData(image) {
      this.putImageDataCalls += 1
      this.lastImage = image
    },
    fillText() {},
    save() {},
    restore() {},
    scale() {},
    translate() {},
    fill() {},
    beginPath() {},
    arc() {}
  }
  return ctx
}

function makeElement(tag, options = {}) {
  const element = {
    nodeType: 1,
    tagName: String(tag).toUpperCase(),
    className: '',
    style: makeStyle(),
    dataset: {},
    attributes: {},
    children: [],
    parentNode: null,
    isConnected: options.connected !== false,
    listeners: {},
    textContent: options.text || '',
    clientWidth: options.width || 0,
    clientHeight: options.height || 0,
    rect: options.rect || { left: 0, top: 0, width: 0, height: 0 },
    setAttribute(name, value) {
      this.attributes[name] = String(value)
      if (name === 'class') this.className = String(value)
    },
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null
    },
    removeAttribute(name) {
      delete this.attributes[name]
    },
    appendChild(child) {
      child.parentNode = this
      child.isConnected = this.isConnected !== false
      this.children.push(child)
      return child
    },
    insertBefore(child, reference) {
      child.parentNode = this
      child.isConnected = this.isConnected !== false
      const index = reference ? this.children.indexOf(reference) : -1
      if (index >= 0) this.children.splice(index, 0, child)
      else this.children.push(child)
      return child
    },
    remove() {
      this.isConnected = false
      if (this.parentNode) {
        const index = this.parentNode.children.indexOf(this)
        if (index >= 0) this.parentNode.children.splice(index, 1)
      }
    },
    addEventListener(type, handler) {
      if (!this.listeners[type]) this.listeners[type] = []
      this.listeners[type].push(handler)
    },
    removeEventListener(type, handler) {
      const list = this.listeners[type]
      if (!list) return
      const index = list.indexOf(handler)
      if (index >= 0) list.splice(index, 1)
    },
    dispatch(type, event = {}) {
      for (const handler of this.listeners[type] || []) handler(event)
    },
    getBoundingClientRect() {
      return {
        left: this.rect.left,
        top: this.rect.top,
        width: this.rect.width,
        height: this.rect.height,
        right: this.rect.left + this.rect.width,
        bottom: this.rect.top + this.rect.height
      }
    },
    querySelector() {
      return null
    },
    querySelectorAll() {
      return []
    },
    matches() {
      return false
    },
    contains(node) {
      if (node === this) return true
      return this.children.some((child) => child.contains ? child.contains(node) : child === node)
    },
    getContext(kind) {
      if (kind === '2d') return this.__ctx || null
      if (kind === 'webgl2') return this.__gl || null
      return null
    },
    focus() {},
    click() {
      this.nativeClicks = (this.nativeClicks || 0) + 1
    }
  }
  return element
}

function makeCanvas(options = {}) {
  const canvas = makeElement('canvas', options)
  canvas.width = 0
  canvas.height = 0
  canvas.__ctx = options.ctx === false ? null : makeCtx(canvas)
  canvas.__gl = options.gl || null
  return canvas
}

function makeGl() {
  const uniformNames = [
    'res',
    'center',
    'halfSize',
    'pointer',
    'dpr',
    'time',
    'reflection',
    'highlight',
    'roughness',
    'edgeWidth',
    'haloRange',
    'dispersion',
    'bendStrength',
    'cursorRange',
    'hover',
    'bendAmt',
    'alpha',
    'materialBend',
    'materialDisp',
    'grain',
    'tint',
    'deepTint',
    'mode',
    'motion',
    'materialId',
    'halo',
    'environment',
    'cursorGlint',
    'bendOn'
  ]
  const gl = {
    VERTEX_SHADER: 1,
    FRAGMENT_SHADER: 2,
    COMPILE_STATUS: 3,
    LINK_STATUS: 4,
    ACTIVE_UNIFORMS: 5,
    TRIANGLES: 6,
    COLOR_BUFFER_BIT: 7,
    uniforms: Object.create(null),
    programs: 0,
    draws: 0,
    loseContextCalls: 0
  }
  for (const name of [
    'bindBuffer',
    'bufferData',
    'bindVertexArray',
    'enableVertexAttribArray',
    'vertexAttribPointer',
    'bindTexture',
    'texParameteri',
    'texImage2D',
    'useProgram',
    'activeTexture',
    'uniform1i',
    'uniform2f',
    'uniform4fv',
    'uniform1fv',
    'viewport',
    'disable',
    'enable',
    'blendFunc',
    'clearColor',
    'clear',
    'shaderSource',
    'compileShader',
    'attachShader',
    'linkProgram',
    'deleteShader',
    'deleteTexture',
    'deleteBuffer',
    'deleteVertexArray',
    'deleteProgram',
    'drawArrays'
  ]) {
    gl[name] = () => {}
  }
  gl.drawArrays = () => {
    gl.draws += 1
  }
  gl.uniform1f = (location, value) => {
    gl.uniforms[location] = value
  }
  gl.uniform1i = (location, value) => {
    gl.uniforms[location] = value
  }
  gl.uniform2f = (location, x, y) => {
    gl.uniforms[location] = [x, y]
  }
  gl.uniform3fv = (location, value) => {
    gl.uniforms[location] = Array.prototype.slice.call(value)
  }
  gl.createShader = () => ({})
  gl.getShaderParameter = () => true
  gl.getShaderInfoLog = () => ''
  gl.createProgram = () => {
    gl.programs += 1
    return { id: gl.programs }
  }
  gl.getProgramParameter = (program, parameter) =>
    parameter === gl.ACTIVE_UNIFORMS ? uniformNames.length : true
  gl.getProgramInfoLog = () => ''
  gl.getUniformLocation = (program, name) => name
  gl.getActiveUniform = (program, index) => ({ name: uniformNames[index] || 'unused' + index })
  gl.getExtension = (name) =>
    name === 'WEBGL_lose_context' ? { loseContext: () => { gl.loseContextCalls += 1 } } : null
  return gl
}

function makeSandbox({ webgl = true } = {}) {
  const raf = {
    next: 1,
    queue: new Map(),
    requestAnimationFrame(callback) {
      const id = raf.next
      raf.next += 1
      raf.queue.set(id, callback)
      return id
    },
    cancelAnimationFrame(id) {
      raf.queue.delete(id)
    },
    pending() {
      return raf.queue.size
    },
    flush(now) {
      const callbacks = [...raf.queue.values()]
      raf.queue.clear()
      for (const callback of callbacks) callback(now)
    }
  }
  const interval = { next: 1, timers: new Map() }
  const created = { canvases: [], gl: webgl ? makeGl() : null }
  const state = {
    hidden: false,
    activeElement: null,
    buttons: [],
    editor: null,
    working: false,
    listeners: {}
  }
  const body = makeElement('body')
  const documentElement = makeElement('html')
  body.isConnected = true
  documentElement.isConnected = true

  function createElement(tag) {
    if (tag === 'canvas') {
      const canvas = makeCanvas({ gl: created.gl })
      created.canvases.push(canvas)
      return canvas
    }
    const element = makeElement(tag)
    return element
  }

  const document = {
    body,
    documentElement,
    hidden: false,
    activeElement: null,
    createElement,
    querySelector(selector) {
      if (!selector) return null
      if (selector.includes('prompt-editor')) return state.editor
      if (selector.includes('native-chat-working')) return state.working ? makeElement('span') : null
      if (selector.includes('data-theme')) return documentElement
      return null
    },
    querySelectorAll(selector) {
      if (!selector) return []
      if (selector.includes('composer-primary')) return state.buttons.slice()
      if (selector.includes('orca-metal-fx-layer')) {
        const result = []
        for (const button of state.buttons) {
          for (const child of button.children) if (child.classList) result.push(child)
        }
        return result
      }
      if (selector.includes('orca-metal-fx-neighbor')) return []
      return []
    },
    addEventListener(type, handler) {
      if (!state.listeners[type]) state.listeners[type] = []
      state.listeners[type].push(handler)
    },
    removeEventListener(type, handler) {
      const list = state.listeners[type]
      if (!list) return
      const index = list.indexOf(handler)
      if (index >= 0) list.splice(index, 1)
    },
    dispatch(type, event) {
      for (const handler of state.listeners[type] || []) handler(event)
    }
  }

  const sandbox = {
    Math,
    JSON,
    Array,
    Object,
    Number,
    String,
    Boolean,
    isFinite,
    parseFloat,
    parseInt,
    Set,
    Map,
    WeakMap,
    Uint8ClampedArray,
    Float32Array,
    Date,
    console: { warn() {}, log() {} },
    devicePixelRatio: 2,
    requestAnimationFrame: raf.requestAnimationFrame,
    cancelAnimationFrame: raf.cancelAnimationFrame,
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval(callback) {
      const id = interval.next
      interval.next += 1
      interval.timers.set(id, callback)
      return id
    },
    clearInterval(id) {
      interval.timers.delete(id)
    },
    matchMedia: () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {}
    }),
    getComputedStyle: () => ({ position: 'relative', backgroundColor: 'rgb(12, 14, 18)' }),
    IntersectionObserver: class {
      constructor(callback) { this.callback = callback }
      observe() {}
      disconnect() {}
    },
    ResizeObserver: class {
      constructor(callback) { this.callback = callback }
      observe() {}
      disconnect() {}
    },
    MutationObserver: class {
      constructor(callback) { this.callback = callback }
      observe() {}
      disconnect() {}
    },
    addEventListener(type, handler) {
      if (!state.listeners[type]) state.listeners[type] = []
      state.listeners[type].push(handler)
    },
    removeEventListener(type, handler) {
      const list = state.listeners[type]
      if (!list) return
      const index = list.indexOf(handler)
      if (index >= 0) list.splice(index, 1)
    },
    document
  }
  sandbox.window = sandbox
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(rendererSource, sandbox)
  vm.runInContext(adapterSource, sandbox)
  return {
    sandbox,
    raf,
    interval,
    created,
    state,
    document,
    body,
    makeButton(width = 32, height = 32) {
      const button = makeElement('button', {
        rect: { left: 100, top: 100, width, height },
        width,
        height
      })
      button.nativeClicks = 0
      button.className = 'composer-primary'
      button.click = function () { this.nativeClicks += 1 }
      body.appendChild(button)
      state.buttons.push(button)
      return button
    },
    makeEditor() {
      const editor = makeElement('div', { rect: { left: 20, top: 100, width: 300, height: 32 } })
      body.appendChild(editor)
      state.editor = editor
      document.activeElement = null
      return editor
    }
  }
}

/* -------------------------------------------------------------- runtime -- */

test('runtime scripts are classic scripts with the expected API', () => {
  assert.ok(!/^\s*(?:import|export)\s/m.test(rendererSource), 'renderer has no module syntax')
  assert.ok(!/^\s*(?:import|export)\s/m.test(adapterSource), 'adapter has no module syntax')
  const { sandbox } = makeSandbox()
  const fx = sandbox.OrcaMetalFX
  const api = sandbox.OrcaLiquidMetal
  assert.equal(fx.version, 2)
  assert.equal(typeof fx.mount, 'function')
  assert.equal(typeof fx.normalizeOptions, 'function')
  assert.equal(typeof fx.shaderSource, 'function')
  assert.equal(fx.materials.length, 8)
  assert.equal(api.version, 2)
  assert.equal(typeof api.attachOrca, 'function')
  assert.equal(typeof api.removeOrca, 'function')
  assert.equal(typeof api.normalizeConfig, 'function')
  assert.equal(typeof api.getMaterial, 'function')
  assert.equal(api.getMaterial('missing').id, 'silver')
  assert.equal(api.getMaterial('liquid-gold').id, 'gold')
})

test('runtime material table and defaults match the typed model', () => {
  const { sandbox } = makeSandbox()
  const fx = sandbox.OrcaMetalFX
  const api = sandbox.OrcaLiquidMetal
  assert.equal(fx.materials.length, METAL_MATERIALS.length)
  for (let index = 0; index < METAL_MATERIALS.length; index += 1) {
    const typed = METAL_MATERIALS[index]
    const runtime = fx.materials[index]
    assert.equal(runtime.id, typed.id)
    assert.deepEqual([...runtime.tint], typed.tint, `${typed.id}.tint`)
    assert.equal(runtime.roughness, typed.roughness, `${typed.id}.roughness`)
    assert.equal(runtime.dispersion, typed.dispersion, `${typed.id}.dispersion`)
    assert.equal(runtime.bend, typed.bend, `${typed.id}.bend`)
    assert.equal(runtime.grain, typed.grain, `${typed.id}.grain`)
    const adapterMaterial = api.MATERIALS[index]
    assert.equal(adapterMaterial.id, typed.id)
    for (const key of ['base', 'deep', 'tintA', 'tintB', 'highlight', 'labelKey']) {
      assert.equal(adapterMaterial[key], typed[key], `${typed.id}.${key}`)
    }
    assert.equal(adapterMaterial.roughness, typed.roughness)
    assert.equal(adapterMaterial.dispersion, typed.dispersion)
  }
  for (const [key, value] of Object.entries(METAL_DEFAULTS)) {
    assert.equal(api.DEFAULTS[key], value, `adapter default ${key}`)
    assert.equal(fx.defaults[key], value, `renderer default ${key}`)
  }
})

test('shader implements curved normals, environment, dispersion, bend and four motions', () => {
  const { sandbox } = makeSandbox()
  const { fragment, vertex } = sandbox.OrcaMetalFX.shaderSource()
  assert.match(vertex, /gl_Position/)
  for (const technique of [
    'reflect(vec3(0.0, 0.0, -1.0), n)',
    'spectrum(',
    'roughness',
    'dispersion',
    'bendStrength',
    'cursorRange',
    'reflection',
    'haloRange',
    'materialId',
    'motion == 3',
    'motion == 2',
    'sweepCore',
    'ribbon',
    'hash(',
    'outBase / (1.0 + outBase * 0.42)'
  ]) {
    assert.ok(fragment.includes(technique), `shader uses ${technique}`)
  }
  // Eight material responses, three presentation branches, four lights.
  for (const branch of ['materialId == 1', 'materialId == 2', 'materialId == 3', 'materialId == 4', 'materialId == 5', 'materialId == 6', 'materialId == 7']) {
    assert.ok(fragment.includes(branch), `shader has ${branch}`)
  }
  assert.match(fragment, /mode == 0/)
  assert.match(fragment, /mode == 2/)
  assert.match(fragment, /environment == 0/)
  assert.match(fragment, /cursorGlint == 1/)
  assert.match(fragment, /float\(halo\)/)
  // The metal itself must never be a CSS gradient. The only gradient in the
  // renderer is the low-alpha neighbour-reflection overlay, which is not the
  // button surface.
  assert.ok(!fragment.includes('gradient'), 'the shader has no gradient surface')
  assert.ok(!/\.orca-metal-fx-layer\s*\{[^}]*gradient/.test(rendererSource))
  assert.ok(!/createLinearGradient|createRadialGradient/.test(rendererSource))
})

test('normalizeOptions migrates legacy ids and keeps dimensions independent', () => {
  const { sandbox } = makeSandbox()
  const fx = sandbox.OrcaMetalFX
  const legacy = fx.normalizeOptions({
    material: 'liquid-gold',
    surface: 'border',
    motion: 'ring-sweep',
    trigger: 'content',
    glow: false,
    reflection: false,
    deform: false,
    reflectionStrength: 0.6,
    edgeThickness: 2,
    glowRange: 30,
    flowSpeed: 1.5,
    deformStrength: 0.8,
    roughness: 0.4
  })
  assert.equal(legacy.material, 'gold')
  assert.equal(legacy.surface, 'rim')
  assert.equal(legacy.motion, 'sweep')
  assert.equal(legacy.trigger, 'typing')
  assert.equal(legacy.halo, false)
  assert.equal(legacy.environment, false)
  assert.equal(legacy.bend, false)
  assert.equal(legacy.reflection, 0.6)
  assert.equal(legacy.edgeWidth, 2)
  assert.equal(legacy.haloRange, 30)
  assert.equal(legacy.speed, 1.5)
  assert.equal(legacy.bendStrength, 0.8)
  assert.equal(legacy.roughness, 0.4)

  const silver = fx.normalizeOptions({ material: 'silver', roughness: null })
  const gold = fx.normalizeOptions({ material: 'gold' })
  assert.equal(silver.roughness, null)
  assert.equal(fx.resolvedRoughness(silver, fx.getMaterial('silver')), 0.14)
  assert.equal(gold.roughness, null)
})

test('WebGL path sets every material, presentation, motion and light uniform', () => {
  const harness = makeSandbox({ webgl: true })
  const fx = harness.sandbox.OrcaMetalFX
  const button = harness.makeButton()
  const instance = fx.mount(button, {
    material: 'gold',
    surface: 'full',
    motion: 'wave',
    halo: false,
    environment: false,
    cursorReflection: false,
    bend: true,
    reflection: 0.6,
    highlight: 0.4,
    roughness: 0.7,
    edgeWidth: 2.5,
    haloRange: 30,
    dispersion: 0.5,
    speed: 1.5,
    bendStrength: 0.8,
    cursorRange: 90,
    trigger: 'always'
  })
  instance.render()
  const uniforms = harness.created.gl.uniforms
  assert.equal(instance.backend, 'webgl2')
  assert.equal(uniforms.materialId, 4)
  assert.equal(uniforms.mode, 1)
  assert.equal(uniforms.motion, 3)
  assert.equal(uniforms.halo, 0)
  assert.equal(uniforms.environment, 0)
  assert.equal(uniforms.cursorGlint, 0)
  assert.equal(uniforms.bendOn, 1)
  assert.equal(uniforms.reflection, 0.6)
  assert.equal(uniforms.highlight, 0.4)
  assert.equal(uniforms.roughness, 0.7)
  assert.equal(uniforms.edgeWidth, 2.5)
  assert.equal(uniforms.haloRange, 30)
  assert.equal(uniforms.dispersion, 0.5)
  assert.equal(uniforms.bendStrength, 0.8)
  assert.equal(uniforms.cursorRange, 90)
  assert.deepEqual(uniforms.tint, [1, 0.74, 0.34])
  assert.ok(harness.created.gl.draws > 0, 'drawArrays is called')

  // Changing one dimension leaves every other one untouched.
  instance.update({ surface: 'local' })
  instance.render()
  assert.equal(uniforms.mode, 2)
  assert.equal(uniforms.materialId, 4)
  assert.equal(uniforms.motion, 3)
  assert.equal(uniforms.roughness, 0.7)
  assert.equal(uniforms.reflection, 0.6)
  instance.update({ motion: 'static' })
  instance.render()
  assert.equal(uniforms.motion, 0)
  assert.equal(uniforms.mode, 2)
  assert.equal(uniforms.roughness, 0.7)
  instance.destroy()
})

test('Canvas 2D fallback renders per-pixel instead of a CSS gradient', () => {
  const harness = makeSandbox({ webgl: false })
  const fx = harness.sandbox.OrcaMetalFX
  const button = harness.makeButton()
  const instance = fx.mount(button, { material: 'brushed', surface: 'rim', motion: 'flow' })
  instance.render()
  assert.equal(instance.backend, 'canvas2d')
  const offscreen = harness.created.canvases.find(
    (canvas) => canvas.__ctx && canvas.__ctx.putImageDataCalls > 0
  )
  assert.ok(offscreen, 'an offscreen raster canvas is written with putImageData')
  assert.ok(offscreen.__ctx.putImageDataCalls > 0, 'pixels are written with putImageData')
  const image = offscreen.__ctx.lastImage
  assert.ok(image && image.data && image.data.length > 0)
  let opaque = 0
  for (let index = 3; index < image.data.length; index += 4) if (image.data[index] > 0) opaque += 1
  assert.ok(opaque > 0, 'the raster contains visible pixels')
  const layer = button.children.find((child) => child.tagName === 'CANVAS')
  const draw = layer.__ctx.lastDraw
  assert.ok(draw, 'the raster is copied onto the button canvas')
  // Regression: a local environment-width variable once shadowed the
  // renderCpu width parameter, so drawImage was called with a 0.15px width
  // and the CPU fallback stayed invisible.
  assert.ok(draw[3] > 32 && Number.isFinite(draw[3]), `copy width ${draw[3]} is the button canvas width`)
  assert.ok(draw[4] > 32 && Number.isFinite(draw[4]), `copy height ${draw[4]} is the button canvas height`)
  assert.ok(
    !/\.orca-metal-fx-layer\s*\{[^}]*gradient/.test(css),
    'the fallback layer is not a CSS gradient'
  )
  instance.destroy()
})

test('mount keeps the native button intact and restores styles on dispose', () => {
  const harness = makeSandbox({ webgl: true })
  const fx = harness.sandbox.OrcaMetalFX
  const button = harness.makeButton()
  button.style.isolation = 'auto'
  button.style.position = 'absolute'
  button.style.overflow = 'hidden'
  const instance = fx.mount(button, { trigger: 'always' })
  const layer = button.children.find((child) => child.className === 'orca-metal-fx-layer')
  assert.ok(layer, 'canvas layer inserted')
  assert.equal(layer.getAttribute('aria-hidden'), 'true')
  assert.equal(layer.style.pointerEvents, 'none')
  assert.equal(layer.style.zIndex, '-1')
  assert.notEqual(button.style.isolation, 'auto', 'button becomes a stacking context')
  assert.equal(button.style.overflow, 'visible', 'halo is not clipped by the button')
  // The native click handler is untouched and the layer does not intercept it.
  button.click()
  assert.equal(button.nativeClicks, 1)
  instance.destroy()
  assert.equal(button.children.length, 0, 'layer removed')
  assert.equal(button.style.isolation, 'auto')
  assert.equal(button.style.position, 'absolute')
  assert.equal(button.style.overflow, 'hidden')
  assert.equal(harness.raf.pending(), 0, 'the shared loop stops with the last instance')
})

test('trigger flags gate drawing without resetting other options', () => {
  const harness = makeSandbox({ webgl: true })
  const fx = harness.sandbox.OrcaMetalFX
  const button = harness.makeButton()
  const instance = fx.mount(button, {
    trigger: 'typing',
    material: 'chrome',
    surface: 'full',
    motion: 'sweep',
    halo: false
  })
  assert.equal(instance.diagnostics().active, false)
  instance.setTyping(true)
  assert.equal(instance.diagnostics().active, true)
  instance.setTyping(false)
  assert.equal(instance.diagnostics().active, false)
  instance.update({ trigger: 'focus' })
  instance.setFocused(true)
  assert.equal(instance.diagnostics().active, true)
  instance.setFocused(false)
  instance.update({ trigger: 'working' })
  instance.setWorking(true)
  assert.equal(instance.diagnostics().active, true)
  instance.update({ trigger: 'always' })
  assert.equal(instance.diagnostics().active, true)
  // Explicit overrides win and null returns to the configured trigger.
  instance.setActive(false)
  assert.equal(instance.diagnostics().active, false)
  instance.setActive(null)
  assert.equal(instance.diagnostics().active, true)
  const diag = instance.diagnostics()
  assert.equal(diag.material, 'chrome')
  assert.equal(diag.surface, 'full')
  assert.equal(diag.motion, 'sweep')
  instance.destroy()
})

test('static motion parks the shared loop and pointer movement wakes it', () => {
  const harness = makeSandbox({ webgl: true })
  const fx = harness.sandbox.OrcaMetalFX
  const button = harness.makeButton()
  const instance = fx.mount(button, { trigger: 'always', motion: 'static' })
  assert.equal(harness.raf.pending(), 1)
  let stamp = 16
  for (let index = 0; index < 80 && harness.raf.pending(); index += 1) {
    harness.raf.flush(stamp)
    stamp += 16
  }
  assert.equal(harness.raf.pending(), 0, 'static, settled and idle parks the loop')
  const move = harness.state.listeners.pointermove
  assert.ok(Array.isArray(move) && move.length, 'a global pointer listener is installed')
  for (const handler of move) handler({ type: 'pointermove', clientX: 110, clientY: 110 })
  assert.equal(harness.raf.pending(), 1, 'pointer movement wakes the parked loop')
  instance.destroy()
})

test('preview adapter mounts one real subject and reports the mode', () => {
  assert.ok(!/^\s*(?:import|export)\s/m.test(previewSource), 'classic script')
  assert.match(previewSource, /root\.OrcaMetalPreview = \{/)
  for (const token of ['mount', 'mountThumbnail', 'dispose', 'diagnostics', 'layout']) {
    assert.ok(previewSource.includes(token), `preview uses ${token}`)
  }
})

test('attachOrca mounts the real composer button and follows host triggers', () => {
  const harness = makeSandbox({ webgl: true })
  const api = harness.sandbox.OrcaLiquidMetal
  const button = harness.makeButton()
  const editor = harness.makeEditor()
  const controller = api.attachOrca({
    config: { ...api.DEFAULTS, trigger: 'focus' }
  })
  assert.ok(controller, 'controller created')
  const layer = button.children.find((child) => child.className === 'orca-metal-fx-layer')
  assert.ok(layer, 'button decorated')
  assert.equal(controller.diagnostics().buttons, 1)
  assert.equal(controller.diagnostics().active, false)

  harness.document.activeElement = editor
  controller.update({ ...api.DEFAULTS, trigger: 'focus' })
  assert.equal(controller.diagnostics().active, true)
  assert.equal(controller.diagnostics().trigger, 'focus')

  controller.update({ ...api.DEFAULTS, trigger: 'typing' })
  assert.equal(controller.diagnostics().active, false)
  editor.textContent = 'hello'
  harness.document.dispatch('input', {})
  assert.equal(controller.diagnostics().active, true)

  controller.update({ ...api.DEFAULTS, trigger: 'always' })
  assert.equal(controller.diagnostics().active, true)
  controller.pause()
  assert.equal(controller.diagnostics().active, false)
  controller.resume()
  assert.equal(controller.diagnostics().active, true)

  controller.update({ ...api.DEFAULTS, enabled: false })
  assert.equal(controller.diagnostics().buttons, 0)
  assert.equal(
    button.children.filter((child) => child.className === 'orca-metal-fx-layer').length,
    0,
    'disabling removes the layer'
  )
  controller.dispose()
  assert.equal(harness.sandbox.__orcaLiquidMetal, undefined)
})

test('neighbour reflection is only drawn for explicitly supplied targets', () => {
  const harness = makeSandbox({ webgl: true })
  const fx = harness.sandbox.OrcaMetalFX
  const button = harness.makeButton()
  const neighbour = makeElement('div', { rect: { left: 20, top: 100, width: 220, height: 32 } })
  harness.body.appendChild(neighbour)
  const off = fx.mount(button, { neighborReflection: false })
  assert.equal(off.element, button)
  off.update({ reflectionTargets: [] })
  assert.equal(harness.body.children.filter((child) => child.className === 'orca-metal-fx-neighbor').length, 0)
  off.update({ neighborReflection: true, reflectionTargets: [neighbour] })
  assert.equal(
    harness.body.children.filter((child) => child.className === 'orca-metal-fx-neighbor').length,
    1,
    'one target overlay'
  )
  off.update({ neighborReflection: false })
  off.destroy()
  assert.equal(
    harness.body.children.filter((child) => child.className === 'orca-metal-fx-neighbor').length,
    0,
    'overlays are removed on dispose'
  )
})

test('injector embeds both runtimes and attaches/removes the circular button', () => {
  const base = {
    compact: false,
    userBubble: false,
    composerBeam: false,
    sendEffect: false,
    approvalEffect: 'off',
    statusEffect: 'off',
    sidebarBeam: false,
    composerSkin: false,
    customCss: '',
    metal: { ...METAL_DEFAULTS, enabled: true }
  }
  const source = buildSource(base)
  assert.match(source, /OrcaMetalFX/)
  assert.match(source, /OrcaLiquidMetal/)
  assert.match(source, /attachOrca/)
  assert.match(source, /composer-primary/)
  assert.match(source, /composer-secondary/)
  assert.match(source, /data-size="icon-round"/)
  assert.match(source, /powertools-metal/)

  const removed = buildSource({ ...base, metal: { ...METAL_DEFAULTS, enabled: false } })
  assert.match(removed, /removeOrca/)
  assert.ok(!removed.includes('attachOrca'))
})

test('panel exposes the metal card, live thumbnails and the parameter contract', () => {
  assert.match(html, /data-effect-card="metal"/)
  assert.match(html, /data-effect-detail="metal"/)
  assert.match(html, /<script src="metal-fx\.js"><\/script>/)
  assert.match(html, /<script src="liquid-metal\.js"><\/script>/)
  assert.match(html, /<script src="metal-preview\.js"><\/script>/)

  const count = (pattern) => (html.match(pattern) ?? []).length
  assert.equal(count(/data-metal-component="/g), 0)
  assert.equal(count(/data-metal-material="/g), 0)
  assert.match(html, /id="metalMaterialChips"/)
  assert.match(html, /function renderMetalMaterialChips\(config\)/)
  assert.match(html, /function renderMetalThumbnails\(/)
  assert.match(html, /mountThumbnail/)
  assert.match(html, /state\.ui\?\.metalMaterials/)
  assert.match(html, /material\.swatch/)
  assert.equal(count(/data-metal-surface="/g), 3)
  assert.equal(count(/data-metal-light="/g), 4)
  assert.equal(count(/data-metal-deform="/g), 2)
  assert.equal(count(/data-metal-motion="/g), 4)
  assert.equal(count(/data-metal-trigger="/g), 4)
  assert.equal(count(/data-metal-param="[a-zA-Z]/g), 9)
  assert.equal(count(/data-i18n-aria="metalParam/g), 18)
  for (const value of ['rim', 'full', 'local']) {
    assert.match(html, new RegExp(`data-metal-surface="${value}"`))
  }
  for (const value of ['halo', 'environment', 'cursorReflection', 'neighborReflection']) {
    assert.match(html, new RegExp(`data-metal-light="${value}"`))
  }
  for (const value of ['static', 'flow', 'sweep', 'wave']) {
    assert.match(html, new RegExp(`data-metal-motion="${value}"`))
  }
  for (const value of ['typing', 'focus', 'always', 'working']) {
    assert.match(html, new RegExp(`data-metal-trigger="${value}"`))
  }
  assert.match(html, /id="metalRoughnessFollow"/)
  assert.match(html, /metalRoughnessFollowing/)
  assert.match(html, /metalRoughnessManual/)
  assert.match(html, /id="metalPause"/)
  assert.match(html, /id="metalReset"/)
  assert.match(html, /id="metalStatus"/)
  assert.match(html, /id="metalEnabled"/)
  assert.match(html, /patchMetal\(\{ enabled:/)
  assert.match(html, /patchMetal\(\{ roughness: null \}\)/)
  assert.match(html, /stateData\.metalParams/)
  assert.match(html, /function openEffectDetail\(/)
  assert.match(html, /ensureMetalPreview\(\)/)
  assert.match(html, /state\.metalHandle\?\.pause\(\)/)
  assert.match(html, /patchMetal\(\{ material:/)
  assert.match(html, /metal: null/)
  assert.match(html, /metal: \{ enabled: false \}/)
})

test('metal styles define the stage, live thumbnails and reduced motion', () => {
  for (const name of [
    'metal-layout',
    'metal-preview-panel',
    'metal-stage',
    'metal-chip',
    'metal-chip__dot',
    'metal-follow',
    'metal-field__state',
    'metal-params',
    'metal-field'
  ]) {
    assert.match(css, new RegExp(`\\.${name}\\b`), `CSS defines .${name}`)
  }
  assert.match(css, /\.metal-chip\[aria-pressed="true"\]/)
  assert.match(css, /\.metal-stage\s*\{[^}]*height:\s*clamp\(112px,\s*16vh,\s*132px\)/)
  assert.match(
    css,
    /\.metal-label\[data-metal-label="circle"\]\s+svg\s*\{[^}]*max-width:\s*16px/
  )
  assert.match(css, /\.metal-chip__dot svg\s*\{[^}]*width:\s*11px/)
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))
  assert.match(reduced, /\.metal-stage/)
})
