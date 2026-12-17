// Procedural skin studio model/runtime contract. The engine is a classic
// script, so these tests evaluate it in a VM: the four material models, the
// preview SVG builder, trigger gating, themes, reduced motion and dispose are
// covered without a browser or a real composer.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import {
  SKIN_STUDIO_DEFAULTS,
  SKIN_STUDIO_EXPORT_KEYS,
  SKIN_STUDIO_KEYS
} from './skin-studio.ts'

const runtime = readFileSync(
  new URL('../../panels/dashboard/skin-studio.js', import.meta.url),
  'utf8'
)

function loadRuntime() {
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
  vm.createContext(sandbox)
  vm.runInContext(runtime, sandbox)
  return sandbox.OrcaSkinStudio
}

function fakeContext() {
  const calls = []
  const gradient = { addColorStop() {} }
  const record = (name) => (...args) => calls.push({ name, args })
  const ctx = {
    calls,
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    setTransform: record('setTransform'),
    clearRect: record('clearRect'),
    save: record('save'),
    restore: record('restore'),
    clip: record('clip'),
    beginPath: record('beginPath'),
    roundRect: record('roundRect'),
    moveTo: record('moveTo'),
    lineTo: record('lineTo'),
    quadraticCurveTo: record('quadraticCurveTo'),
    bezierCurveTo: record('bezierCurveTo'),
    arc: record('arc'),
    ellipse: record('ellipse'),
    arcTo: record('arcTo'),
    closePath: record('closePath'),
    fill: record('fill'),
    stroke: record('stroke'),
    fillRect: record('fillRect'),
    drawImage: record('drawImage'),
    translate: record('translate'),
    createRadialGradient() {
      return gradient
    },
    createLinearGradient() {
      return gradient
    },
    createConicGradient() {
      return gradient
    }
  }
  return ctx
}

test('engine is a classic script exposing every skin API', () => {
  assert.ok(!/^\s*(?:import|export)\s/m.test(runtime), 'no module syntax')
  const api = loadRuntime()
  assert.equal(api.version, 1)
  assert.equal(api.revision, 6)
  assert.deepEqual(Array.from(api.SKINS), [
    'frosted-crystal',
    'aurora-glass',
    'liquid-metal-skin',
    'pixel-neon',
    'nebula',
    'ripple',
    'obsidian',
    'dawn',
    'cyber',
    'jade',
    'silk',
    'lava'
  ])
  for (const name of [
    'normalizeConfig',
    'buildModel',
    'modelStats',
    'drawPreview',
    'buildSkinPreviewSvg',
    'attach'
  ]) {
    assert.equal(typeof api[name], 'function', `${name} is exported`)
  }
})

test('typed defaults and export keys cover the engine controls', () => {
  for (const key of SKIN_STUDIO_KEYS) {
    assert.ok(SKIN_STUDIO_EXPORT_KEYS.includes(key), `${key} is exported`)
  }
  const api = loadRuntime()
  for (const [typed, engine] of [
    ['skinPrimaryColor', 'color'],
    ['skinSecondaryColor', 'secondary'],
    ['skinBackgroundOpacity', 'backgroundOpacity'],
    ['skinMaterialStrength', 'materialStrength'],
    ['skinTextureDensity', 'textureDensity'],
    ['skinBorderWidth', 'borderWidth'],
    ['skinCornerRadius', 'cornerRadius'],
    ['skinDecorationCoverage', 'decorationCoverage'],
    ['skinGlow', 'glow'],
    ['skinPlacement', 'placement'],
    ['skinMotion', 'motion'],
    ['skinTrigger', 'trigger'],
    ['crystalSize', 'size'],
    ['crystalRefraction', 'refraction'],
    ['auroraBandCount', 'auroraBandCount'],
    ['metalSkinRoughness', 'metalSkinRoughness'],
    ['pixelNeonSize', 'pixelNeonSize']
  ]) {
    assert.equal(api.DEFAULTS[engine], SKIN_STUDIO_DEFAULTS[typed], `default ${typed}`)
  }
})

test('normalises and clamps every skin family', () => {
  const api = loadRuntime()
  const config = api.normalizeConfig({
    skin: 'aurora-glass',
    color: '#ABC',
    secondary: 'violet',
    backgroundOpacity: 300,
    materialStrength: -4,
    borderWidth: 9,
    cornerRadius: 99,
    placement: 'bottom',
    motion: 'breathe',
    trigger: 'working',
    auroraBandCount: 30,
    auroraFlowSpeed: 400,
    auroraColorBlend: -1,
    auroraWaveAmplitude: 42,
    pixelNeonSize: 99,
    pixelNeonDecoration: 'dragon'
  })
  assert.equal(config.skin, 'aurora-glass')
  assert.equal(config.color, '#aabbcc')
  assert.equal(config.secondary, SKIN_STUDIO_DEFAULTS.skinSecondaryColor)
  assert.equal(config.backgroundOpacity, 100)
  assert.equal(config.materialStrength, 0)
  assert.equal(config.borderWidth, 6)
  assert.equal(config.cornerRadius, 40)
  assert.equal(config.placement, 'bottom')
  assert.equal(config.motion, 'breathe')
  assert.equal(config.trigger, 'working')
  assert.equal(config.auroraBandCount, 10)
  assert.equal(config.auroraFlowSpeed, 100)
  assert.equal(config.auroraColorBlend, 0)
  assert.equal(config.auroraWaveAmplitude, 42)
  assert.equal(config.pixelNeonSize, 16)
  assert.equal(config.pixelNeonDecoration, 'none')

  const unknown = api.normalizeConfig({ skin: 'glass', motion: 'spin', trigger: 'never' })
  assert.equal(unknown.skin, 'frosted-crystal')
  assert.equal(unknown.motion, 'flow')
  assert.equal(unknown.trigger, 'always')
})

test('normalises and clamps the eight V3 material families', () => {
  const api = loadRuntime()
  const config = api.normalizeConfig({
    skin: 'nebula',
    nebulaDensity: 300,
    nebulaGlow: -4,
    nebulaStars: 45,
    nebulaBand: 55,
    rippleFrequency: 500,
    rippleCaustic: 33,
    rippleRefraction: 0,
    rippleFlow: 12,
    obsidianFacet: 88,
    obsidianWidth: 120,
    obsidianReflection: 61,
    obsidianSharpness: 49,
    dawnFog: 55,
    dawnSunGlow: 200,
    dawnHorizon: 7,
    dawnSunSize: 40,
    cyberCircuit: 50,
    cyberMatrix: 101,
    cyberFlicker: 35,
    cyberEdgeGlow: 50,
    jadeVein: 25,
    jadeMineral: 55,
    jadeGold: 45,
    jadeTranslucency: 55,
    silkFold: 55,
    silkFoldDepth: 50,
    silkSheen: 55,
    silkFlow: 45,
    lavaCrack: 55,
    lavaHeat: 55,
    lavaCrystal: 50,
    lavaGlow: 55
  })
  assert.equal(config.skin, 'nebula')
  assert.equal(config.nebulaDensity, 100)
  assert.equal(config.nebulaGlow, 0)
  assert.equal(config.rippleFrequency, 100)
  assert.equal(config.rippleCaustic, 33)
  assert.equal(config.rippleFlow, 12)
  assert.equal(config.obsidianWidth, 100)
  assert.equal(config.dawnSunGlow, 100)
  assert.equal(config.dawnHorizon, 7)
  assert.equal(config.cyberMatrix, 100)
  assert.equal(config.jadeVein, 25)
  assert.equal(config.lavaCrack, 55)

  const unknown = api.normalizeConfig({ skin: 'not-a-skin', nebulaDensity: 'bad' })
  assert.equal(unknown.skin, 'frosted-crystal')
  assert.equal(unknown.nebulaDensity, 55)
})

test('all four skins build distinct deterministic models', () => {
  const api = loadRuntime()
  const models = {}
  for (const skin of api.SKINS) {
    const first = api.buildModel({ skin }, 900, 180, 0)
    const second = api.buildModel({ skin }, 900, 180, 0)
    assert.equal(JSON.stringify(first), JSON.stringify(second), `${skin} is deterministic`)
    assert.equal(first.skin, skin)
    const stats = api.modelStats(first)
    if (skin === 'frosted-crystal') {
      assert.ok(stats.branches > 10 && stats.segments > stats.branches)
      assert.ok(stats.shards > 0, 'crystal has faceted shards')
      assert.ok(stats.grains > 50)
    }
    if (skin === 'aurora-glass') {
      assert.ok(stats.bands >= 3, `aurora bands ${stats.bands}`)
      assert.ok(stats.dots > 10)
    }
    if (skin === 'liquid-metal-skin') {
      assert.ok(stats.blobs >= 2, `liquid blobs ${stats.blobs}`)
    }
    if (skin === 'pixel-neon') {
      assert.ok(stats.pixels > 40, `pixel blocks ${stats.pixels}`)
      for (const block of first.pixels) {
        assert.equal(block.x, Math.round(block.x), 'pixel x is crisp')
        assert.equal(block.y, Math.round(block.y), 'pixel y is crisp')
        assert.ok(block.s >= 1)
      }
    }
    models[skin] = stats
  }
  assert.notEqual(models['frosted-crystal'].branches, 0)
  assert.equal(models['aurora-glass'].branches, 0)
  assert.equal(models['liquid-metal-skin'].pixels, 0)
})

test('shared placement selects the requested corners', () => {
  const api = loadRuntime()
  assert.deepEqual(Array.from(api.cornerIdsFor('top-left')), ['top-left'])
  assert.deepEqual(Array.from(api.cornerIdsFor('diagonal')), ['bottom-left', 'top-right'])
  assert.deepEqual(Array.from(api.cornerIdsFor('four-corners')), [
    'bottom-left',
    'top-right',
    'top-left',
    'bottom-right'
  ])
  assert.deepEqual(Array.from(api.cornerIdsFor('top')), ['top-left', 'top-right'])
  const crystal = api.buildModel({ skin: 'frosted-crystal', placement: 'all' }, 640, 140)
  assert.deepEqual(Array.from(crystal.corners, (corner) => corner.id), [
    'bottom-left',
    'top-right',
    'top-left',
    'bottom-right'
  ])
  const single = api.buildModel({ skin: 'liquid-metal-skin', placement: 'top-left' }, 640, 140)
  assert.equal(single.blobs.length, 1)
  assert.equal(single.blobs[0].corner, 'top-left')
})

test('drawPreview paints every skin with the expected primitive language', () => {
  const api = loadRuntime()
  for (const skin of api.SKINS) {
    const ctx = fakeContext()
    api.drawPreview(ctx, { skin }, 480, 140, skin === 'frosted-crystal' ? 'light' : 'dark', 1.2)
    const names = new Set(ctx.calls.map((call) => call.name))
    assert.ok(names.has('save') && names.has('restore') && names.has('clip'))
    assert.ok(names.has('fillRect'), `${skin} paints a surface`)
    assert.ok(names.has('stroke'), `${skin} paints a border`)
    if (skin === 'frosted-crystal') {
      assert.ok(names.has('quadraticCurveTo') || names.has('lineTo'), 'crystal draws branches')
    }
    if (skin === 'pixel-neon') {
      assert.ok(names.has('fillRect'))
      // Pixel blocks are squares; the frame must not fall back to round dots.
      const blockFills = ctx.calls.filter(
        (call) => call.name === 'fillRect' && call.args[2] === call.args[3]
      )
      assert.ok(blockFills.length > 0, 'pixel blocks are square fillRects')
    }
  }
})

test('preview SVG is self-contained and theme-aware for all four skins', () => {
  const api = loadRuntime()
  for (const skin of api.SKINS) {
    const light = api.buildSkinPreviewSvg({ skin }, 360, 132, 'light')
    const dark = api.buildSkinPreviewSvg({ skin }, 360, 132, 'dark')
    assert.match(light, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
    assert.ok(!light.includes('<image'), 'no embedded raster image')
    assert.ok(!/url\(http/.test(light), 'no external resource')
    assert.ok(light.length < 90_000, `${skin} preview is ${light.length} chars`)
    assert.notEqual(light, dark, `${skin} preview reacts to the theme`)
    const url = api.svgDataUrl(light)
    assert.match(url, /^data:image\/svg\+xml;charset=utf-8,/)
    assert.equal(decodeURIComponent(url.split(',')[1]), light)
  }
})

/* -- attach lifecycle ---------------------------------------------------- */

function mount(options = {}) {
  const calls = []
  const listeners = new Map()
  const state = {
    visible: true,
    reduced: Boolean(options.reduced),
    working: false,
    editorText: options.editorText ?? '',
    focus: Boolean(options.focus),
    theme: options.theme ?? 'light'
  }
  const context = () => {
    const gradient = { addColorStop() {} }
    return {
      setTransform() {},
      clearRect() {},
      save() {},
      restore() {},
      clip() {},
      beginPath() {},
      roundRect() {},
      moveTo() {},
      lineTo() {},
      quadraticCurveTo() {},
      bezierCurveTo() {},
      stroke() {},
      arc() {},
      ellipse() {},
      arcTo() {},
      closePath() {},
      fill() {},
      fillRect() {},
      drawImage() {
        calls.push('drawImage')
      },
      translate() {},
      createRadialGradient() {
        return gradient
      },
      createLinearGradient() {
        return gradient
      },
      createConicGradient() {
        return gradient
      },
      set fillStyle(value) {},
      set strokeStyle(value) {},
      set lineWidth(value) {},
      set lineCap(value) {},
      set lineJoin(value) {},
      set globalAlpha(value) {}
    }
  }
  const makeCanvas = () => ({
    className: '',
    style: {},
    width: 0,
    height: 0,
    isConnected: false,
    parentNode: null,
    setAttribute() {},
    getContext() {
      return context()
    }
  })
  const editor = {
    textContent: state.editorText,
    contains(node) {
      return node === editor
    },
    value: undefined
  }
  const card = {
    parentElement: null,
    firstChild: null,
    isConnected: true,
    children: [],
    getBoundingClientRect() {
      return { width: 720, height: 140 }
    },
    insertBefore(node) {
      node.parentNode = this
      node.isConnected = true
      this.children.unshift(node)
    },
    removeChild(node) {
      const index = this.children.indexOf(node)
      if (index >= 0) this.children.splice(index, 1)
      node.parentNode = null
      node.isConnected = false
    },
    contains(node) {
      return state.focus && node === editor
    }
  }
  const workingNode = {}
  const document = {
    get visibilityState() {
      return state.visible ? 'visible' : 'hidden'
    },
    documentElement: {},
    body: {},
    get activeElement() {
      return state.focus ? editor : null
    },
    querySelector(selector) {
      if (selector === '.native-chat-composer-card') return card
      if (selector === '[data-native-chat-prompt-editor="true"]') return editor
      if (selector === '[data-native-chat-working="true"]') return state.working ? workingNode : null
      return null
    },
    querySelectorAll() {
      return []
    },
    createElement() {
      return makeCanvas()
    },
    addEventListener(type, handler) {
      listeners.set(type, handler)
    },
    removeEventListener(type) {
      listeners.delete(type)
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
    document,
    devicePixelRatio: 1,
    getComputedStyle() {
      return {
        backgroundColor:
          state.theme === 'dark' ? 'rgb(18, 20, 24)' : 'rgb(250, 252, 253)',
        borderTopLeftRadius: '16px'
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
    requestAnimationFrame() {
      return 1
    },
    cancelAnimationFrame() {},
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
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    IntersectionObserver: class {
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
  vm.runInContext(runtime, sandbox)
  return {
    api: sandbox.OrcaSkinStudio,
    sandbox,
    card,
    editor,
    listeners,
    calls,
    state
  }
}

test('attach is idempotent, switches skins and disposes every trace', () => {
  const harness = mount()
  const { api, card, sandbox } = harness
  const controller = api.attach({ skin: 'frosted-crystal', mode: 'static' })
  assert.ok(controller)
  assert.equal(card.children.length, 1)
  assert.equal(card.children[0].className, 'pt-crystal-canvas pt-skin-studio-canvas')
  assert.equal(controller.diagnostics().attached, true)
  assert.equal(controller.diagnostics().width, 720)
  assert.equal(controller.diagnostics().radius, 16)
  assert.equal(controller.diagnostics().paused, true)
  assert.ok(harness.calls.includes('drawImage'))

  const again = api.attach({ skin: 'aurora-glass', motion: 'static' })
  assert.equal(again, controller, 'same revision reuses the controller')
  assert.equal(card.children.length, 1, 'no stacked canvas')
  assert.equal(controller.diagnostics().skin, 'aurora-glass')
  assert.ok(controller.diagnostics().bands >= 3)

  for (const skin of ['liquid-metal-skin', 'pixel-neon']) {
    controller.update({ skin, motion: 'static' })
    assert.equal(controller.diagnostics().skin, skin)
    assert.equal(card.children.length, 1)
  }

  controller.dispose()
  controller.dispose()
  assert.equal(controller.disposed, true)
  assert.equal(card.children.length, 0)
  assert.equal(harness.listeners.size, 0)
  assert.equal(sandbox.__powertoolsCrystal, undefined)
})

test('trigger gating follows content, focus, working and always', () => {
  const harness = mount({ editorText: '' })
  const { api, editor, state } = harness
  const controller = api.attach({ skin: 'aurora-glass', trigger: 'content', motion: 'static' })
  assert.equal(controller.diagnostics().triggerActive, false)
  assert.equal(controller.diagnostics().paused, true)

  editor.textContent = 'hello'
  controller.refresh()
  assert.equal(controller.diagnostics().triggerActive, true)

  editor.textContent = ''
  controller.refresh()
  assert.equal(controller.diagnostics().triggerActive, false)

  controller.update({ skin: 'aurora-glass', trigger: 'focus', motion: 'static' })
  assert.equal(controller.diagnostics().triggerActive, false)
  state.focus = true
  controller.refresh()
  assert.equal(controller.diagnostics().triggerActive, true)

  state.focus = false
  controller.update({ skin: 'aurora-glass', trigger: 'working', motion: 'static' })
  assert.equal(controller.diagnostics().triggerActive, false)
  state.working = true
  controller.refresh()
  assert.equal(controller.diagnostics().triggerActive, true)

  controller.update({ skin: 'aurora-glass', trigger: 'always', motion: 'static' })
  assert.equal(controller.diagnostics().triggerActive, true)
})

test('reduced motion and static motion stay paused, animated motion runs', () => {
  const reduced = mount({ reduced: true })
  const reducedController = reduced.api.attach({
    skin: 'liquid-metal-skin',
    motion: 'flow'
  })
  assert.equal(reducedController.diagnostics().reducedMotion, true)
  assert.equal(reducedController.diagnostics().paused, true)
  reducedController.dispose()

  const still = mount()
  const stillController = still.api.attach({ skin: 'pixel-neon', motion: 'static' })
  assert.equal(stillController.diagnostics().paused, true)
  stillController.update({ skin: 'pixel-neon', motion: 'flow' })
  assert.equal(stillController.diagnostics().paused, false)
  stillController.dispose()
})

test('theme changes rebuild the palette without replacing the canvas', () => {
  const harness = mount({ theme: 'light' })
  const { api, card, state } = harness
  const controller = api.attach({ skin: 'frosted-crystal', mode: 'static' })
  assert.equal(controller.diagnostics().theme, 'light')
  state.theme = 'dark'
  // The MutationObserver is stubbed, so call the public refresh path.
  controller.update({ skin: 'frosted-crystal', mode: 'static' })
  assert.equal(controller.diagnostics().theme, 'dark')
  assert.equal(card.children.length, 1)
  controller.dispose()
})

test('invalid skin switches fall back without throwing', () => {
  const harness = mount()
  const controller = harness.api.attach({ skin: 'missing-skin' })
  assert.equal(controller.diagnostics().skin, 'frosted-crystal')
  controller.update({ skin: 'aurora-glass', motion: 'spin' })
  assert.equal(controller.diagnostics().motion, 'flow')
  controller.dispose()
})
