// Advanced user-bubble skin contract.
//
// The engine, the 24 generated SVG assets and the manifest are classic scripts
// shared by the panel and the CDP injector. These tests load them in a bare VM
// context with small DOM fakes: no browser, no Orca process, no network.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import {
  BUBBLE_SKIN_DEFAULTS,
  BUBBLE_SKIN_GROUPS,
  BUBBLE_SKIN_IDS,
  BUBBLE_SKIN_MANIFEST,
  bubbleSkinConfigFromUi,
  bubbleSkinEnabled,
  buildBubbleAdvancedDisposeSource,
  buildBubbleAdvancedSource,
  normalizeBubbleSkinParams,
  readBubbleSkinCss
} from '../../tools/bubble-advanced-runtime.mjs'
import { buildSource } from '../../tools/ui-inject.mjs'

const MANIFEST_SOURCE = readFileSync(
  new URL('../../panels/dashboard/bubble-skins.js', import.meta.url),
  'utf8'
)
const ART_SOURCE = readFileSync(
  new URL('../../panels/dashboard/bubble-art.js', import.meta.url),
  'utf8'
)
const ENGINE_SOURCE = readFileSync(
  new URL('../../panels/dashboard/bubble-advanced.js', import.meta.url),
  'utf8'
)
const SELECTOR = '[data-native-chat-message-author="user"] [class*="bg-chat-user-surface"]'

function fakeContext(stats) {
  const count = (name) => () => {
    stats[name] = (stats[name] ?? 0) + 1
  }
  const gradient = { addColorStop() {} }
  return {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: '',
    setTransform: count('transform'),
    clearRect: count('clear'),
    createLinearGradient: () => gradient,
    beginPath: count('beginPath'),
    closePath: count('closePath'),
    arc: count('arc'),
    ellipse: count('ellipse'),
    fill: count('fill'),
    moveTo: count('moveTo'),
    lineTo: count('lineTo'),
    stroke: count('stroke'),
    fillRect: count('fillRect'),
    fillText: count('fillText'),
    save: count('save'),
    restore: count('restore'),
    translate: count('translate'),
    rotate: count('rotate')
  }
}

function makeElement(tag, stats, rect = { width: 360, height: 120 }) {
  const node = {
    tagName: String(tag).toUpperCase(),
    nodeType: 1,
    className: '',
    dataset: {},
    attributes: {},
    children: [],
    parentNode: null,
    firstChild: null,
    style: {
      setProperty(name, value) {
        this[name] = String(value)
      },
      removeProperty(name) {
        delete this[name]
      }
    },
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attributes, name)
        ? this.attributes[name]
        : null
    },
    setAttribute(name, value) {
      this.attributes[name] = String(value)
    },
    removeAttribute(name) {
      delete this.attributes[name]
    },
    hasAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attributes, name)
    },
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child)
      this.children.push(child)
      child.parentNode = this
      this.firstChild = this.children[0] ?? null
      return child
    },
    insertBefore(child, reference) {
      if (child.parentNode) child.parentNode.removeChild(child)
      const index = reference ? this.children.indexOf(reference) : -1
      if (index === -1) this.children.push(child)
      else this.children.splice(index, 0, child)
      child.parentNode = this
      this.firstChild = this.children[0] ?? null
      return child
    },
    removeChild(child) {
      const index = this.children.indexOf(child)
      if (index !== -1) this.children.splice(index, 1)
      child.parentNode = null
      this.firstChild = this.children[0] ?? null
      return child
    },
    contains(child) {
      if (this.children.includes(child)) return true
      return this.children.some((item) => item.contains?.(child) === true)
    },
    getBoundingClientRect() {
      return {
        left: 0,
        top: 0,
        right: rect.width,
        bottom: rect.height,
        width: rect.width,
        height: rect.height
      }
    },
    addEventListener() {},
    removeEventListener() {}
  }
  if (String(tag).toLowerCase() === 'canvas') {
    node.width = 0
    node.height = 0
    node.getContext = () => fakeContext(stats)
  }
  return node
}

function createEnvironment({ reducedMotion = false } = {}) {
  const stats = { raf: 0, cancelled: 0, observers: [] }
  const roots = []
  const nodes = new Set()
  const body = makeElement('body', stats)
  const doc = {
    hidden: false,
    visibilityState: 'visible',
    body,
    documentElement: body,
    createElement(tag) {
      return makeElement(tag, stats)
    },
    querySelectorAll(selector) {
      return selector === SELECTOR
        ? roots.filter((root) => nodes.has(root))
        : []
    },
    querySelector() {
      return null
    },
    contains(node) {
      return nodes.has(node)
    },
    addEventListener() {},
    removeEventListener() {}
  }
  const sandbox = {
    console: { warn() {}, log() {}, error: console.error },
    setTimeout,
    clearTimeout,
    performance: { now: () => 0 },
    devicePixelRatio: 2,
    document: doc,
    getComputedStyle: () => ({ position: 'static', color: 'rgb(234, 240, 255)' }),
    matchMedia: () => ({
      matches: reducedMotion,
      addEventListener() {},
      addListener() {},
      removeEventListener() {},
      removeListener() {}
    }),
    requestAnimationFrame() {
      stats.raf += 1
      return stats.raf
    },
    cancelAnimationFrame() {
      stats.cancelled += 1
    },
    IntersectionObserver: class {
      constructor(callback) {
        this.callback = callback
        stats.observers.push(this)
      }
      observe(node) {
        this.node = node
      }
      disconnect() {}
    },
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    }
  }
  sandbox.window = sandbox
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(MANIFEST_SOURCE, sandbox, { filename: 'bubble-skins.js' })
  vm.runInContext(ART_SOURCE, sandbox, { filename: 'bubble-art.js' })
  vm.runInContext(ENGINE_SOURCE, sandbox, { filename: 'bubble-advanced.js' })

  function bubble(rect) {
    const node = makeElement('div', stats, rect)
    node.className = 'rounded-2xl bg-chat-user-surface'
    nodes.add(node)
    roots.push(node)
    return node
  }

  function remove(node) {
    nodes.delete(node)
    const index = roots.indexOf(node)
    if (index !== -1) roots.splice(index, 1)
  }

  return {
    stats,
    roots,
    engine: sandbox.window.OrcaAdvancedBubble,
    assets: sandbox.window.OrcaAdvancedBubbleAssets,
    bubble,
    remove,
    sandbox
  }
}

test('the manifest defines all 24 skins in six categories with per-skin params', () => {
  assert.equal(BUBBLE_SKIN_IDS.length, 24)
  assert.equal(new Set(BUBBLE_SKIN_IDS).size, 24)
  assert.equal(BUBBLE_SKIN_GROUPS.length, 6)
  const grouped = BUBBLE_SKIN_GROUPS.flatMap((group) => group.skins)
  assert.deepEqual(grouped.sort(), [...BUBBLE_SKIN_IDS].sort())
  for (const group of BUBBLE_SKIN_GROUPS) {
    assert.equal(group.skins.length, 4, `${group.id} has four skins`)
    assert.ok(group.name && group.nameEn, `${group.id} is named in both languages`)
  }
  for (const id of BUBBLE_SKIN_IDS) {
    const skin = BUBBLE_SKIN_MANIFEST.skins[id]
    assert.equal(skin.id, id)
    assert.match(skin.base, /^#[0-9a-f]{6}$/i)
    assert.match(skin.edge, /^#[0-9a-f]{6}$/i)
    assert.ok(skin.name && skin.nameEn, `${id} is named`)
    assert.ok(skin.params.length >= 1, `${id} has at least one dedicated parameter`)
    for (const param of skin.params) {
      assert.ok(param.min < param.max, `${id}.${param.key} has a range`)
      assert.ok(param.default >= param.min && param.default <= param.max)
    }
  }
  assert.equal(BUBBLE_SKIN_DEFAULTS.skin, 'off')
})

test('every skin ships a generated vector asset and renders without throwing', () => {
  const env = createEnvironment()
  assert.ok(env.engine, 'engine attached to window')
  assert.equal(Object.keys(env.assets).length, 24)
  for (const id of BUBBLE_SKIN_IDS) {
    assert.match(env.assets[id], /^data:image\/svg\+xml,/, `${id} has an SVG data URL`)
    const root = env.bubble()
    let instance
    assert.doesNotThrow(() => {
      instance = env.engine.mount(root, { skin: id, intensity: 0.8, speed: 1 })
    }, `${id} mounts`)
    assert.equal(root.getAttribute('data-ptb-skin'), id)
    assert.ok(root.children[0], `${id} inserted an overlay`)
    assert.match(root.children[0].className, /ptb-art/)
    assert.doesNotThrow(() => instance.update({ skin: id, animated: false }))
    assert.doesNotThrow(() => instance.destroy())
    assert.equal(root.children.length, 0, `${id} cleans up its overlay`)
    assert.equal(root.getAttribute('data-ptb-skin'), null)
  }
})

test('switching a mounted bubble off and back on re-attaches the overlay', () => {
  const env = createEnvironment()
  const root = env.bubble()
  const instance = env.engine.mount(root, { skin: 'off' })
  assert.equal(root.children.length, 0, 'off mounts no decoration')
  instance.update({ skin: 'ink' })
  assert.equal(root.getAttribute('data-ptb-skin'), 'ink')
  assert.equal(root.children.length, 1, 'the overlay comes back')
  assert.match(root.children[0].className, /ptb-art/)
  instance.update({ skin: 'off' })
  assert.equal(root.children.length, 0)
  instance.destroy()
})

test('mount reuses one renderer per bubble and updates in place', () => {
  const env = createEnvironment()
  const root = env.bubble()
  const first = env.engine.mount(root, { skin: 'whale' })
  const second = env.engine.mount(root, { skin: 'blackhole' })
  assert.equal(first, second, 'the same instance is updated')
  assert.equal(root.getAttribute('data-ptb-skin'), 'blackhole')
  assert.equal(root.children.length, 1, 'only one overlay is mounted')
  second.destroy()
  assert.equal(root.children.length, 0)
})

test('the manager mounts one instance per user bubble and pauses offscreen ones', () => {
  const env = createEnvironment()
  const first = env.bubble()
  const second = env.bubble({ width: 280, height: 96 })
  const manager = env.engine.mountAll({ skin: 'whale', animated: true })
  const diagnostics = env.engine.diagnostics()
  assert.equal(diagnostics.instances, 2)
  assert.equal(diagnostics.skin, 'whale')
  assert.equal(first.getAttribute('data-ptb-skin'), 'whale')
  assert.equal(second.getAttribute('data-ptb-skin'), 'whale')

  const observer = env.stats.observers[0]
  observer.callback([{ isIntersecting: false }])
  assert.equal(first.getAttribute('data-ptb-visible'), 'false')
  observer.callback([{ isIntersecting: true }])
  assert.equal(first.getAttribute('data-ptb-visible'), 'true')

  manager.update({ skin: 'reactor' })
  assert.equal(first.getAttribute('data-ptb-skin'), 'reactor')
  assert.equal(env.engine.diagnostics().instances, 2)

  env.remove(second)
  manager.scan()
  assert.equal(env.engine.diagnostics().instances, 1)
  assert.equal(second.children.length, 0, 'removed bubbles are cleaned up')

  manager.update({ skin: 'off' })
  assert.equal(env.engine.diagnostics().instances, 0)
  assert.equal(first.children.length, 0)
  env.engine.disposeAll()
})

test('reduced motion renders a static frame and marks the bubble', () => {
  const env = createEnvironment({ reducedMotion: true })
  const root = env.bubble()
  const manager = env.engine.mountAll({ skin: 'quantum', animated: true })
  assert.equal(root.getAttribute('data-ptb-motion'), 'off')
  assert.equal(env.engine.diagnostics().reducedMotion, true)
  assert.equal(env.engine.diagnostics().active, 0, 'no animation loop is registered')
  manager.destroy()
})

test('the config bridge clamps values and preserves every skin map', () => {
  const config = bubbleSkinConfigFromUi({
    bubbleSkin: 'whale',
    bubbleSkinIntensity: 140,
    bubbleSkinOpacity: -5,
    bubbleSkinGlow: 30,
    bubbleSkinSpeed: 9,
    bubbleSkinOverflow: true,
    bubbleSkinAnimated: false,
    bubbleSkinBorder: false,
    bubbleSkinTheme: 'light',
    bubbleSkinParams: { whale: { swimSpeed: 99, dust: -4 } }
  })
  assert.equal(config.skin, 'whale')
  assert.equal(config.intensity, 1)
  assert.equal(config.opacity, 0)
  assert.equal(config.speed, 4)
  assert.equal(config.overflow, true)
  assert.equal(config.animated, false)
  assert.equal(config.border, false)
  assert.equal(config.theme, 'light')
  assert.equal(config.params.whale.swimSpeed, 2.5)
  assert.equal(config.params.whale.dust, 0)
  assert.ok(config.params.crystal.shimmer > 0, 'other skins keep their defaults')
  assert.equal(bubbleSkinConfigFromUi({ bubbleSkin: 'nope' }).skin, 'off')
  assert.equal(bubbleSkinEnabled({ bubbleSkin: 'crystal' }), true)
  assert.equal(bubbleSkinEnabled({ bubbleSkin: 'off' }), false)
  const defaults = normalizeBubbleSkinParams({})
  assert.equal(Object.keys(defaults).length, 24)
})

test('the injector embeds the engine, assets and CSS only when a skin is on', () => {
  const on = buildSource({
    userBubble: true,
    bubbleSkin: 'whale',
    bubbleSkinIntensity: 70,
    bubbleSkinParams: { whale: { swimSpeed: 1.6 } }
  })
  assert.ok(on.includes('"powertoolsBubbleSkin":"whale"'))
  assert.ok(on.includes('OrcaAdvancedBubbleAssets'))
  assert.ok(on.includes('OrcaAdvancedBubble'))
  assert.ok(on.includes('"skin":"whale"'))
  assert.ok(on.includes('"swimSpeed":1.6'))
  assert.ok(on.includes('.ptb-material'), 'the skin CSS is injected')
  assert.ok(on.includes('data-ptb-group'))

  const off = buildSource({ userBubble: true, bubbleSkin: 'off' })
  assert.ok(off.includes('"powertoolsBubbleSkin":"off"'))
  assert.ok(off.includes('disposeAll'))
  assert.ok(!off.includes('.ptb-material'), 'no skin CSS without a skin')

  const source = buildBubbleAdvancedSource({ bubbleSkin: 'butterfly' })
  assert.ok(source.includes('mountAll'))
  assert.ok(source.includes('OrcaBubbleSkinManifest'))
  assert.ok(buildBubbleAdvancedDisposeSource().includes('disposeAll'))
  assert.ok(readBubbleSkinCss().includes('.ptb-whale'))
})

test('the panel ships the gallery, preview and dynamic parameter sliders', () => {
  const html = readFileSync(
    new URL('../../panels/dashboard/index.html', import.meta.url),
    'utf8'
  )
  const css = readFileSync(
    new URL('../../panels/dashboard/visual.css', import.meta.url),
    'utf8'
  )
  for (const marker of [
    'bubbleSkinGallery',
    'bubbleSkinPreview',
    'bubbleSkinParams',
    'uiBubbleSkinIntensity',
    'uiBubbleSkinOpacity',
    'uiBubbleSkinGlow',
    'uiBubbleSkinSpeed',
    'uiBubbleSkinOverflow',
    'uiBubbleSkinAnimated',
    'uiBubbleSkinBorder',
    'uiBubbleSkinTheme',
    'renderBubbleSkinGallery',
    'renderBubbleSkinParams',
    'defaultBubbleSkinParams'
  ]) {
    assert.ok(html.includes(marker), `panel includes ${marker}`)
  }
  assert.ok(html.includes('bubble-skins.js'))
  assert.ok(html.includes('bubble-advanced.js'))
  assert.ok(html.includes('../../tools/bubble-advanced.css'))
  assert.ok(css.includes('.bubble-skin-gallery'))
  assert.ok(css.includes('.bubble-skin-preview'))
  assert.ok(css.includes('.settings-group:has(.group-toggle input:not(:checked))'))
})
