// V2 material bridge contract: when `OrcaSkinV2Materials` is loaded the
// studio engine delegates rendering to the matching V2 renderer instead of the
// V1 canvas, mapping plugin config onto V2 options and keeping the lifecycle.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { readSkinStudioEngine } from '../../tools/skin-studio-runtime.mjs'

const engineSource = readFileSync(
  new URL('../../panels/dashboard/skin-studio.js', import.meta.url),
  'utf8'
)

function makeElement(tag) {
  const listeners = new Map()
  return {
    tagName: String(tag || 'div').toUpperCase(),
    className: '',
    style: {},
    attrs: {},
    parentNode: null,
    isConnected: false,
    children: [],
    setAttribute(name, value) {
      this.attrs[name] = value
    },
    getAttribute(name) {
      return this.attrs[name]
    },
    addEventListener(type, handler) {
      listeners.set(type, handler)
    },
    removeEventListener(type) {
      listeners.delete(type)
    },
    appendChild(node) {
      node.parentNode = this
      node.isConnected = true
      this.children.push(node)
      return node
    },
    insertBefore(node, before) {
      node.parentNode = this
      node.isConnected = true
      const index = this.children.indexOf(before)
      if (index >= 0) this.children.splice(index, 0, node)
      else this.children.push(node)
      return node
    },
    removeChild(node) {
      const index = this.children.indexOf(node)
      if (index >= 0) this.children.splice(index, 1)
      node.parentNode = null
      node.isConnected = false
      return node
    },
    querySelector(selector) {
      if (selector === '.orac-v2-layer') {
        return this.children.find((node) => node.className === 'orac-v2-layer') || null
      }
      const match = /^\.orac-v2-layer\[data-material="([^"]+)"\]$/.exec(selector)
      if (match) {
        return (
          this.children.find(
            (node) => node.className === 'orac-v2-layer' && node.attrs['data-material'] === match[1]
          ) || null
        )
      }
      return null
    },
    querySelectorAll(selector) {
      if (selector === '.orac-v2-layer') {
        return this.children.filter((node) => node.className === 'orac-v2-layer')
      }
      return []
    }
  }
}

function makeStubMaterial(id, tuningDefaults = {}) {
  const calls = []
  return {
    id,
    calls,
    defaults: { tuning: tuningDefaults },
    lastOptions: null,
    create(container, options) {
      calls.push({ type: 'create', options })
      const layer = container.ownerDocument.createElement('div')
      layer.className = 'orac-v2-layer'
      layer.setAttribute('data-material', id)
      layer.setAttribute('aria-hidden', 'true')
      container.appendChild(layer)
      let current = options
      let pointer = null
      const controller = {
        disposed: false,
        update(next) {
          current = { ...current, ...next }
          calls.push({ type: 'update', options: next })
        },
        setPointer(nx, ny) {
          pointer = { nx, ny }
          calls.push({ type: 'pointer', nx, ny })
        },
        clearPointer() {
          pointer = null
          calls.push({ type: 'pointer-clear' })
        },
        resize() {},
        dispose() {
          controller.disposed = true
          calls.push({ type: 'dispose' })
          if (layer.parentNode) layer.parentNode.removeChild(layer)
        },
        diagnostics() {
          return {
            skin: id,
            webgl: true,
            layers: [`stub-${id}`],
            animated: Boolean(current && current.motion) && !pointer
          }
        }
      }
      return controller
    }
  }
}

function mount(options = {}) {
  const state = {
    visible: true,
    theme: options.theme || 'dark',
    reduced: Boolean(options.reduced)
  }
  const card = makeElement('div')
  card.ownerDocument = null
  card.isConnected = true
  card.getBoundingClientRect = () => ({ x: 100, y: 50, left: 100, top: 50, width: 736, height: 95 })
  const listeners = new Map()
  const document = {
    get visibilityState() {
      return state.visible ? 'visible' : 'hidden'
    },
    documentElement: {},
    body: {},
    activeElement: null,
    querySelector(selector) {
      if (selector === '.native-chat-composer-card') return card
      return null
    },
    querySelectorAll() {
      return []
    },
    createElement(tag) {
      const node = makeElement(tag)
      node.ownerDocument = document
      return node
    },
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, [])
      listeners.get(type).push(handler)
    },
    removeEventListener(type, handler) {
      const list = listeners.get(type)
      if (!list) return
      const index = list.indexOf(handler)
      if (index >= 0) list.splice(index, 1)
    }
  }
  card.ownerDocument = document
  const aurora = makeStubMaterial('aurora-glass', {
    auroraBandCount: 5,
    auroraFlowSpeed: 50,
    auroraColorBlend: 50,
    auroraWaveAmplitude: 50
  })
  const pixel = makeStubMaterial('pixel-neon', {
    pixelNeonSize: 8,
    pixelNeonDensity: 55,
    pixelNeonFlicker: 2,
    pixelNeonDecoration: 'none'
  })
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
    document,
    devicePixelRatio: 1,
    getComputedStyle() {
      return {
        backgroundColor: state.theme === 'dark' ? 'rgb(18, 20, 24)' : 'rgb(250, 252, 253)',
        borderTopLeftRadius: '14px'
      }
    },
    matchMedia(query) {
      return {
        matches: query.includes('reduced-motion') ? state.reduced : false,
        addEventListener() {},
        removeEventListener() {}
      }
    },
    performance: { now: () => 0 },
    setTimeout() {
      return 1
    },
    clearTimeout() {},
    setInterval() {
      return 2
    },
    clearInterval() {},
    addEventListener() {},
    removeEventListener() {},
    MutationObserver: class {
      observe() {}
      disconnect() {}
    }
  }
  sandbox.OrcaSkinV2Materials = {
    'aurora-glass': aurora,
    'pixel-neon': pixel
  }
  sandbox.window = sandbox
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(engineSource, sandbox)
  return { api: sandbox.OrcaSkinStudio, sandbox, card, document, listeners, state, aurora, pixel }
}

test('combined runtime source registers every V2 material', () => {
  const source = readSkinStudioEngine()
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
    parseInt
  }
  sandbox.globalThis = sandbox
  sandbox.window = sandbox
  vm.createContext(sandbox)
  vm.runInContext(source, sandbox)
  assert.deepEqual(Object.keys(sandbox.OrcaSkinV2Materials).sort(), [
    'aurora-glass',
    'cyber',
    'dawn',
    'frosted-crystal',
    'jade',
    'lava',
    'liquid-metal-skin',
    'nebula',
    'obsidian',
    'pixel-neon',
    'ripple',
    'silk'
  ])
  assert.ok(sandbox.OrcaSkinStudio)
})

test('attach delegates to the V2 renderer and maps plugin config onto V2 options', () => {
  const harness = mount()
  const { api, card, aurora } = harness
  const controller = api.attach({
    skin: 'aurora-glass',
    materialStrength: 60,
    textureDensity: 55,
    glow: 45,
    motion: 'flow'
  })
  assert.ok(controller)
  assert.equal(controller.__v2, true)
  assert.equal(aurora.calls.filter((c) => c.type === 'create').length, 1)
  const created = aurora.calls[0].options
  assert.equal(created.skin, 'aurora-glass')
  assert.equal(created.strength, 0.6)
  assert.equal(created.density, 0.55)
  assert.equal(created.glow, 0.45)
  assert.equal(created.motion, true)
  assert.equal(created.width, 736)
  assert.equal(created.height, 95)
  assert.equal(created.radius, 14)
  assert.equal(created.colors, undefined, 'untouched legacy palette delegates to V2 defaults')
  // Legacy aurora defaults (35) map onto the V2 reference default (50) with
  // the user's offset preserved.
  assert.equal(created.tuning.auroraFlowSpeed, 50)
  assert.equal(created.tuning.auroraColorBlend, 50)

  const layer = card.children[0]
  assert.equal(layer.className, 'orac-v2-layer')
  assert.equal(layer.style.zIndex, '-1')

  const diagnostics = controller.diagnostics()
  assert.equal(diagnostics.engine, 'v2')
  assert.equal(diagnostics.skin, 'aurora-glass')
  assert.equal(diagnostics.webgl, true)
  assert.equal(diagnostics.attached, true)

  controller.update({ skin: 'aurora-glass', materialStrength: 80, motion: 'flow', auroraFlowSpeed: 70 })
  const updated = aurora.calls.filter((c) => c.type === 'update').pop().options
  assert.equal(updated.strength, 0.8)
  // 50 + (70 - 35) = 85
  assert.equal(updated.tuning.auroraFlowSpeed, 85)

  controller.dispose()
  assert.equal(controller.disposed, true)
  assert.equal(card.children.length, 0)
  assert.equal(harness.sandbox.__powertoolsCrystal, undefined)
})

test('V2 bridge forwards pointer, honors static/reduced motion and swaps materials', () => {
  const harness = mount({ reduced: false })
  const { api, card, aurora, pixel, listeners, sandbox } = harness
  const controller = api.attach({ skin: 'aurora-glass', motion: 'flow' })
  assert.equal(controller.diagnostics().motion, true)

  const pointerHandlers = listeners.get('pointermove') || []
  assert.ok(pointerHandlers.length >= 1, 'pointermove listener attached')
  for (const handler of pointerHandlers) {
    handler({ clientX: 100 + 368, clientY: 50 + 47.5 })
  }
  const pointerCall = [...aurora.calls].reverse().find((c) => c.type === 'pointer')
  assert.ok(pointerCall, 'pointer forwarded to V2 renderer')
  assert.ok(Math.abs(pointerCall.nx - 0.5) < 1e-6)
  assert.ok(Math.abs(pointerCall.ny - 0.5) < 1e-6)

  // Switch to pixel material: old renderer disposed, single layer remains.
  controller.update({ skin: 'pixel-neon', motion: 'flow', pixelNeonSize: 8 })
  assert.equal(controller.diagnostics().skin, 'pixel-neon')
  assert.equal(card.children.length, 1)
  assert.equal(pixel.calls.filter((c) => c.type === 'create').length, 1)
  assert.ok(aurora.calls.some((c) => c.type === 'dispose'))

  controller.pause()
  assert.equal(controller.diagnostics().motion, false)
  controller.resume()
  assert.equal(controller.diagnostics().motion, true)

  controller.update({ skin: 'pixel-neon', motion: 'static' })
  assert.equal(controller.diagnostics().motion, false)
  controller.dispose()
  assert.equal(card.children.length, 0)
  assert.equal((listeners.get('pointermove') || []).length, 0)
  assert.equal(sandbox.__powertoolsCrystal, undefined)
})
