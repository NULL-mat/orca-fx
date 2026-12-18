/**
 * Shared VM harness for the eight V3 material renderer tests.
 *
 * Each `<skin>.test.mjs` loads this helper, which evaluates the shared engine
 * and the one skin file in a minimal fake DOM. It covers the classic-script
 * contract, default/option normalisation, the WebGL path with a fake context,
 * the Canvas 2D fallback when WebGL is missing, animation/static scheduling,
 * pointer forwarding and dispose cleanup — without a browser.
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const here = dirname(fileURLToPath(import.meta.url))
const rendererDir = resolve(
  here,
  '..',
  '..',
  '..',
  '..',
  'panels',
  'dashboard',
  'skin-renderers'
)
const sharedSource = readFileSync(join(rendererDir, 'shared', 'v3-materials.js'), 'utf8')

export const SPECS = {
  nebula: {
    tuning: { nebulaDensity: 55, nebulaGlow: 60, nebulaStars: 45, nebulaBand: 55 },
    primary: '#a79aff'
  },
  ripple: {
    tuning: { rippleFrequency: 50, rippleCaustic: 55, rippleRefraction: 50, rippleFlow: 45 },
    primary: '#c3edff'
  },
  obsidian: {
    tuning: {
      obsidianFacet: 55,
      obsidianWidth: 45,
      obsidianReflection: 60,
      obsidianSharpness: 55
    },
    primary: '#c0cde8'
  },
  dawn: {
    tuning: { dawnFog: 55, dawnSunGlow: 50, dawnHorizon: 50, dawnSunSize: 40 },
    primary: '#d8d4ff'
  },
  cyber: {
    tuning: { cyberCircuit: 50, cyberMatrix: 55, cyberFlicker: 35, cyberEdgeGlow: 50 },
    primary: '#29e9ff'
  },
  jade: {
    tuning: { jadeVein: 50, jadeMineral: 55, jadeGold: 45, jadeTranslucency: 55 },
    primary: '#e8dba8'
  },
  silk: {
    tuning: { silkFold: 55, silkFoldDepth: 50, silkSheen: 55, silkFlow: 45 },
    primary: '#dfdbff'
  },
  lava: {
    tuning: { lavaCrack: 55, lavaHeat: 55, lavaCrystal: 50, lavaGlow: 55 },
    primary: '#ffca7b'
  }
}

export function rendererSource(skin) {
  return readFileSync(join(rendererDir, skin + '.js'), 'utf8')
}

function makeCtx() {
  const record = { fills: 0, strokes: 0, images: 0, fillRects: 0, gradients: 0 }
  const gradient = () => {
    record.gradients += 1
    return { addColorStop() {} }
  }
  const base = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    createPattern() {
      return {}
    },
    setTransform() {},
    clearRect() {},
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    arc() {},
    arcTo() {},
    ellipse() {},
    rect() {},
    roundRect() {},
    clip() {},
    fill() {
      record.fills += 1
    },
    stroke() {
      record.strokes += 1
    },
    fillRect() {
      record.fills += 1
      record.fillRects += 1
    },
    strokeRect() {
      record.strokes += 1
    },
    drawImage() {
      record.images += 1
    },
    putImageData() {},
    createImageData(w, h) {
      return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }
    }
  }
  return new Proxy(base, {
    get(target, prop) {
      if (prop === '__record') return record
      if (prop in target) return target[prop]
      return function noop() {}
    },
    set(target, prop, value) {
      target[prop] = value
      return true
    }
  })
}

function makeGL() {
  const state = { draws: 0, uniforms: 0, lost: false, textures: 0 }
  return {
    VERTEX_SHADER: 35633,
    FRAGMENT_SHADER: 35632,
    COMPILE_STATUS: 35713,
    LINK_STATUS: 35714,
    ARRAY_BUFFER: 34962,
    STATIC_DRAW: 35044,
    FLOAT: 5126,
    TRIANGLE_STRIP: 5,
    state,
    createShader() {
      return {}
    },
    shaderSource() {},
    compileShader() {},
    getShaderParameter() {
      return true
    },
    getShaderInfoLog() {
      return ''
    },
    deleteShader() {},
    createProgram() {
      return {}
    },
    attachShader() {},
    linkProgram() {},
    getProgramParameter() {
      return true
    },
    getProgramInfoLog() {
      return ''
    },
    useProgram() {},
    createBuffer() {
      return {}
    },
    bindBuffer() {},
    bufferData() {},
    getAttribLocation() {
      return 0
    },
    enableVertexAttribArray() {},
    vertexAttribPointer() {},
    getUniformLocation() {
      return {}
    },
    viewport() {},
    uniform1f() {
      state.uniforms += 1
    },
    uniform2f() {
      state.uniforms += 1
    },
    uniform3f() {
      state.uniforms += 1
    },
    uniform4f() {
      state.uniforms += 1
    },
    drawArrays() {
      state.draws += 1
    },
    isContextLost() {
      return state.lost
    }
  }
}

class FakeElement {
  constructor(tag, env) {
    this.tagName = String(tag).toUpperCase()
    this.env = env
    this.ownerDocument = env.document
    this.children = []
    this.parentNode = null
    this.style = {}
    this.attributes = {}
    this.className = ''
    this.width = 0
    this.height = 0
    this._rect = { width: 736, height: 95 }
    this.isConnected = false
  }
  get firstChild() {
    return this.children[0] || null
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value)
  }
  getAttribute(name) {
    return name in this.attributes ? this.attributes[name] : null
  }
  appendChild(child) {
    if (child.parentNode) child.parentNode.removeChild(child)
    this.children.push(child)
    child.parentNode = this
    child.isConnected = true
    return child
  }
  insertBefore(child, ref) {
    if (!ref) return this.appendChild(child)
    const index = this.children.indexOf(ref)
    if (index < 0) return this.appendChild(child)
    if (child.parentNode) child.parentNode.removeChild(child)
    this.children.splice(index, 0, child)
    child.parentNode = this
    child.isConnected = true
    return child
  }
  removeChild(child) {
    const index = this.children.indexOf(child)
    if (index >= 0) this.children.splice(index, 1)
    child.parentNode = null
    child.isConnected = false
    return child
  }
  remove() {
    if (this.parentNode) this.parentNode.removeChild(this)
  }
  getBoundingClientRect() {
    return {
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      width: this._rect.width,
      height: this._rect.height
    }
  }
  getContext(type) {
    if (type === 'webgl' || type === 'experimental-webgl') {
      return this.env.webgl ? this.env.gl : null
    }
    if (type === '2d') return this.env.ctx
    return null
  }
}

function createEnv(opts = {}) {
  const rafQueue = new Map()
  const cancelled = []
  const observers = []
  const docListeners = new Map()
  const winListeners = new Map()
  let seq = 0
  const gl = makeGL()
  const ctx = makeCtx()

  const document = {
    hidden: false,
    visibilityState: 'visible',
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, [])
      docListeners.get(type).push(fn)
    },
    removeEventListener(type, fn) {
      const list = docListeners.get(type) || []
      const i = list.indexOf(fn)
      if (i >= 0) list.splice(i, 1)
    },
    createElement(tag) {
      return new FakeElement(tag, env)
    }
  }

  const root = {
    devicePixelRatio: 3,
    document,
    requestAnimationFrame(cb) {
      seq += 1
      rafQueue.set(seq, cb)
      return seq
    },
    cancelAnimationFrame(id) {
      cancelled.push(id)
      rafQueue.delete(id)
    },
    matchMedia() {
      return {
        matches: !!opts.reducedMotion,
        addEventListener() {},
        removeEventListener() {}
      }
    },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, [])
      winListeners.get(type).push(fn)
    },
    removeEventListener(type, fn) {
      const list = winListeners.get(type) || []
      const i = list.indexOf(fn)
      if (i >= 0) list.splice(i, 1)
    }
  }

  const ResizeObserver = class {
    constructor(cb) {
      this.cb = cb
      this.observed = []
      this.disconnected = 0
      observers.push(this)
    }
    observe(el) {
      this.observed.push(el)
    }
    unobserve() {}
    disconnect() {
      this.disconnected += 1
    }
  }
  const IntersectionObserver = class {
    constructor(cb) {
      this.cb = cb
      this.observed = []
      this.disconnected = 0
    }
    observe(el) {
      this.observed.push(el)
    }
    unobserve() {}
    disconnect() {
      this.disconnected += 1
    }
  }

  const env = {
    root,
    document,
    gl,
    ctx,
    rafQueue,
    cancelled,
    observers,
    docListeners,
    winListeners,
    webgl: opts.webgl !== false
  }

  const sandbox = {
    window: root,
    document,
    console,
    Math,
    JSON,
    Array,
    Object,
    Number,
    String,
    Boolean,
    Float32Array,
    Uint8ClampedArray,
    isFinite,
    parseFloat,
    parseInt,
    Date,
    ResizeObserver,
    IntersectionObserver,
    Image: undefined
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(sharedSource, sandbox, { filename: 'v3-materials.js' })
  env.sandbox = sandbox
  env.shared = sandbox.OrcaSkinV3Shared
  return env
}

export function loadMaterial(skin, opts = {}) {
  const env = createEnv(opts)
  vm.runInContext(rendererSource(skin), env.sandbox, { filename: skin + '.js' })
  const materials = env.root.OrcaSkinV2Materials
  const material = materials && materials[skin]
  function makeContainer(rect) {
    const el = new FakeElement('div', env)
    el._rect = rect || { width: 736, height: 95 }
    const content = new FakeElement('div', env)
    content.className = 'host-content'
    el.appendChild(content)
    return el
  }
  return {
    env,
    material,
    makeContainer,
    flush(ts) {
      const entries = Array.from(env.rafQueue.entries())
      env.rafQueue.clear()
      for (const [, cb] of entries) cb(ts)
    }
  }
}

export const FALLBACK_ASSERTIONS = {
  nebula: (record) => record.fills > 30 && record.strokes > 0,
  ripple: (record) => record.fills > 3 && record.strokes > 6,
  obsidian: (record) => record.fills > 3 && record.strokes > 4,
  dawn: (record) => record.fills > 3 && record.strokes > 4,
  cyber: (record) => record.fills > 20 && record.strokes > 2,
  jade: (record) => record.fills > 6 && record.strokes > 5,
  silk: (record) => record.fillRects >= 2 && record.strokes > 7,
  lava: (record) => record.fills > 10 && record.strokes > 8
}
