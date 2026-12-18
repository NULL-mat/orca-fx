// Frost & Snow model and runtime contract. The canvas engine is a classic
// script, so these tests evaluate it in a VM: geometry, palettes, trigger
// gating and the browser controller are covered without a real browser.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import vm from 'node:vm'
import {
  buildFrostSnowDisposeSource,
  buildFrostSnowSource,
  frostSnowConfigFromUi,
  frostSnowEnabled
} from '../../tools/frost-snow-runtime.mjs'
import { buildSource } from '../../tools/ui-inject.mjs'
import { FROST_SNOW_DEFAULTS, sanitizeFrostSnowPatch } from './frost-snow.ts'
import { readUiConfig } from './config.ts'

const runtime = readFileSync(
  new URL('../../panels/dashboard/frost-snow.js', import.meta.url),
  'utf8'
)
const html = readFileSync(
  new URL('../../panels/dashboard/index.html', import.meta.url),
  'utf8'
)

const BASE_MATH = {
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

function loadRuntime() {
  const sandbox = { ...BASE_MATH }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(runtime, sandbox)
  return sandbox.OrcaFrostSnow
}

function luminance(hex) {
  const value = hex.replace('#', '')
  const r = parseInt(value.slice(0, 2), 16)
  const g = parseInt(value.slice(2, 4), 16)
  const b = parseInt(value.slice(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000
}

function saturation(hex) {
  const value = hex.replace('#', '')
  const channels = [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16)
  ]
  const max = Math.max(...channels)
  const min = Math.min(...channels)
  return max === 0 ? 0 : (max - min) / max
}

function frostPrimitives(model) {
  return [...model.relief, ...model.grains]
}

test('runtime is a classic script with the documented API', () => {
  assert.ok(!/^\s*(?:import|export)\s/m.test(runtime), 'no module syntax')
  const api = loadRuntime()
  assert.equal(api.version, 1)
  for (const name of [
    'normalizeConfig',
    'paletteFor',
    'activeBands',
    'buildModel',
    'modelStats',
    'particleFrame',
    'computeActive',
    'attach'
  ]) {
    assert.equal(typeof api[name], 'function', `${name} is exported`)
  }
  assert.deepEqual(Array.from(api.MOTIONS), ['fall', 'rise', 'float', 'twinkle'])
  assert.deepEqual(Array.from(api.FORMS), ['thin', 'snow', 'crystal'])
  assert.deepEqual(Array.from(api.PLACEMENTS), ['top', 'bottom', 'all', 'corners'])
  assert.deepEqual(Array.from(api.THEMES), ['ice', 'silver', 'lilac', 'custom'])
  assert.deepEqual(Array.from(api.TRIGGERS), ['content', 'focus', 'always', 'working'])
})

test('runtime defaults match the typed config defaults', () => {
  const api = loadRuntime()
  const mapping = {
    frostSnowMotion: 'motion',
    frostSnowForm: 'form',
    frostSnowPlacement: 'placement',
    frostSnowTheme: 'theme',
    frostSnowColor: 'color',
    frostSnowCount: 'count',
    frostSnowSize: 'size',
    frostSnowSpeed: 'speed',
    frostSnowParticleOpacity: 'particleOpacity',
    frostSnowThickness: 'thickness',
    frostSnowRelief: 'relief',
    frostSnowDepositSpeed: 'depositSpeed',
    frostSnowTrigger: 'trigger'
  }
  for (const [typed, engine] of Object.entries(mapping)) {
    assert.equal(api.DEFAULTS[engine], FROST_SNOW_DEFAULTS[typed], `default ${typed}`)
  }
})

test('normalises every control and clamps its range', () => {
  const api = loadRuntime()
  const config = api.normalizeConfig({
    motion: 'rise',
    form: 'crystal',
    placement: 'corners',
    theme: 'custom',
    color: '#ABC',
    count: 999,
    size: -20,
    speed: 140,
    particleOpacity: 'half',
    thickness: 400,
    relief: -3,
    depositSpeed: 12.5,
    trigger: 'working',
    radius: 900
  })
  assert.equal(config.motion, 'rise')
  assert.equal(config.form, 'crystal')
  assert.equal(config.placement, 'corners')
  assert.equal(config.theme, 'custom')
  assert.equal(config.color, '#aabbcc')
  assert.equal(config.count, 60)
  assert.equal(config.size, 0)
  assert.equal(config.speed, 100)
  assert.equal(config.particleOpacity, FROST_SNOW_DEFAULTS.frostSnowParticleOpacity)
  assert.equal(config.thickness, 100)
  assert.equal(config.relief, 0)
  assert.equal(config.depositSpeed, 12.5)
  assert.equal(config.trigger, 'working')
  assert.equal(config.radius, 80)

  const bad = api.normalizeConfig({
    motion: 'sideways',
    form: 'slush',
    placement: 'middle',
    theme: 'neon',
    color: 'blue',
    trigger: 'sometimes'
  })
  assert.equal(bad.motion, 'fall')
  assert.equal(bad.form, 'thin')
  assert.equal(bad.placement, 'top')
  assert.equal(bad.theme, 'ice')
  assert.equal(bad.color, FROST_SNOW_DEFAULTS.frostSnowColor)
  assert.equal(bad.trigger, 'content')
  assert.equal(bad.enabled, true)
})

test('the typed patch sanitiser only touches named keys', () => {
  assert.deepEqual(sanitizeFrostSnowPatch({}), {})
  assert.deepEqual(sanitizeFrostSnowPatch(null), {})
  const patch = sanitizeFrostSnowPatch({
    frostSnow: true,
    frostSnowCount: 999,
    frostSnowMotion: 'spin',
    frostSnowTheme: 'custom',
    frostSnowColor: '#ABCDEF',
    frostSnowThickness: -5,
    frostSnowRelief: 'bumpy',
    frostSnowTrigger: 'working'
  })
  assert.equal(patch.frostSnow, true)
  assert.equal(patch.frostSnowCount, 60)
  assert.equal(patch.frostSnowMotion, 'fall')
  assert.equal(patch.frostSnowTheme, 'custom')
  assert.equal(patch.frostSnowColor, '#abcdef')
  assert.equal(patch.frostSnowThickness, 0)
  assert.equal(patch.frostSnowRelief, FROST_SNOW_DEFAULTS.frostSnowRelief)
  assert.equal(patch.frostSnowTrigger, 'working')
  // Behavioural booleans survive an explicit false.
  assert.equal(sanitizeFrostSnowPatch({ frostSnow: false }).frostSnow, false)
})

test('generation is deterministic for one size and re-seeds with the size', () => {
  const api = loadRuntime()
  const first = api.buildModel(FROST_SNOW_DEFAULTS, 720, 144)
  const second = api.buildModel(FROST_SNOW_DEFAULTS, 720, 144)
  assert.equal(JSON.stringify(first), JSON.stringify(second))
  assert.notEqual(first.seed, api.buildModel(FROST_SNOW_DEFAULTS, 721, 144).seed)
  const stats = api.modelStats(first)
  assert.deepEqual(Array.from(stats.edges), ['top'])
  assert.ok(stats.points > 10, `generated ${stats.points} band points`)
  assert.ok(stats.relief > 10, `generated ${stats.relief} relief blobs`)
  assert.ok(stats.grains > 30, `generated ${stats.grains} grains`)
  assert.ok(stats.particles === FROST_SNOW_DEFAULTS.frostSnowCount)
})

test('placement selects exactly the requested bands', () => {
  const api = loadRuntime()
  const cases = [
    ['top', ['top']],
    ['bottom', ['bottom']],
    ['corners', ['corner-tl', 'corner-tr', 'corner-br', 'corner-bl']],
    [
      'all',
      [
        'top-edge',
        'right-edge',
        'bottom-edge',
        'left-edge',
        'corner-tl',
        'corner-tr',
        'corner-br',
        'corner-bl'
      ]
    ]
  ]
  for (const [placement, expected] of cases) {
    const model = api.buildModel({ ...FROST_SNOW_DEFAULTS, placement }, 640, 160)
    assert.deepEqual(
      Array.from(model.bands, (band) => band.id),
      expected,
      `placement ${placement}`
    )
  }
})

test('frost hugs the active edges and leaves the centre clean', () => {
  const api = loadRuntime()
  const width = 900
  const height = 160
  const config = { ...FROST_SNOW_DEFAULTS, thickness: 80, relief: 90 }
  const within = (value, min, max) => value >= min - 0.6 && value <= max + 0.6

  const top = api.buildModel({ ...config, placement: 'top' }, width, height)
  for (const primitive of [...frostPrimitives(top), ...top.needles]) {
    const x = primitive.x ?? primitive.x1
    const y = primitive.y ?? primitive.y1
    assert.ok(within(x, 0, width), `x ${x} stays inside`)
    assert.ok(within(y, 0, height), `y ${y} stays inside`)
    assert.ok(y < 40, `top frost stays near the edge (y=${y})`)
  }

  const bottom = api.buildModel({ ...config, placement: 'bottom' }, width, height)
  for (const primitive of frostPrimitives(bottom)) {
    assert.ok(primitive.y > height - 40, `bottom frost stays near the edge (y=${primitive.y})`)
  }

  // `all` puts every primitive within the deposit band of some edge.
  const all = api.buildModel({ ...config, placement: 'all' }, width, height)
  for (const primitive of [...frostPrimitives(all), ...all.needles]) {
    const x = primitive.x ?? primitive.x1
    const y = primitive.y ?? primitive.y1
    const nearEdge =
      x < 40 || x > width - 40 || y < 40 || y > height - 40
    assert.ok(nearEdge, `all-placement primitive (${x}, ${y}) stays near an edge`)
  }

  // Corners keep the middle of every edge clean.
  const corners = api.buildModel({ ...config, placement: 'corners' }, width, height)
  for (const primitive of frostPrimitives(corners)) {
    const nearCornerX = primitive.x < 40 || primitive.x > width - 40
    const nearCornerY = primitive.y < 40 || primitive.y > height - 40
    assert.ok(nearCornerX && nearCornerY, `corner primitive (${primitive.x}, ${primitive.y})`)
  }
})

test('particles live above the composer inside its width', () => {
  const api = loadRuntime()
  const width = 720
  const model = api.buildModel(
    { ...FROST_SNOW_DEFAULTS, count: 30, size: 80, speed: 90 },
    width,
    144
  )
  assert.equal(model.particles.length, 30)
  for (const particle of model.particles) {
    assert.ok(particle.x >= 0 && particle.x <= width, `x ${particle.x} is horizontal`)
    assert.ok(particle.baseY < 0, `baseY ${particle.baseY} is above the card`)
    assert.ok(particle.baseY >= -(api.HEADROOM + 1), 'the field stays inside the headroom')
    assert.ok(particle.r > 0 && particle.r < 6, `radius ${particle.r}`)
    assert.ok(particle.alpha >= 0 && particle.alpha <= 1, `alpha ${particle.alpha}`)
  }
})

test('particle motion is deterministic and cycles the field', () => {
  const api = loadRuntime()
  const model = api.buildModel(FROST_SNOW_DEFAULTS, 640, 144)
  const particle = model.particles[0]
  const cfg = model.config
  const first = api.particleFrame(particle, 1.25, cfg, model.headroom)
  const second = api.particleFrame(particle, 1.25, cfg, model.headroom)
  assert.deepEqual(first, second)
  assert.ok(first.y <= 0, 'falling particles stay above the composer')

  // Falling particles reach the top edge and deposit a fleck.
  let deposited = false
  let sawAbove = false
  for (let step = 0; step < 400; step += 1) {
    const frame = api.particleFrame(particle, step * 0.05, cfg, model.headroom)
    if (frame.deposit) deposited = true
    if (frame.y < -20) sawAbove = true
    assert.ok(frame.y <= 0.1, 'the field never enters the card')
  }
  assert.ok(sawAbove, 'the particle travels through the air')
  assert.ok(deposited, 'a falling particle contacts the edge')

  // Rising particles travel the other way.
  const rise = api.particleFrame(particle, 1, { ...cfg, motion: 'rise' }, model.headroom)
  assert.ok(rise.y <= 0)
})

test('palettes stay low-saturation and flip luminance for the theme', () => {
  const api = loadRuntime()
  const light = api.paletteFor('ice', null, 'light')
  const dark = api.paletteFor('ice', null, 'dark')
  for (const key of ['frost', 'frostAlt', 'particle', 'core']) {
    assert.ok(saturation(light[key]) < 0.4, `light ${key} is low saturation`)
    assert.ok(saturation(dark[key]) < 0.45, `dark ${key} is low saturation`)
    assert.match(light[key], /^#[0-9a-f]{6}$/i)
  }
  assert.ok(luminance(light.surface) > 230, 'light surface is nearly white')
  assert.ok(luminance(dark.surface) < 40, 'dark surface is deep glass')
  // Custom colours are clamped into pale ice rather than a saturated gradient.
  const custom = api.paletteFor('custom', '#0000ff', 'light')
  assert.ok(saturation(custom.frost) < 0.4, 'a saturated pick becomes pale ice')
  for (const theme of ['silver', 'lilac']) {
    const palette = api.paletteFor(theme, null, 'dark')
    assert.ok(saturation(palette.frost) < 0.45, `${theme} stays low-saturation`)
  }
})

function triggerDoc({ text = '', focused = false, working = false } = {}) {
  const editor = {
    textContent: text,
    contains(node) {
      return node === this
    }
  }
  return {
    documentElement: { dataset: working ? { powertoolsAgentWorking: 'on' } : {} },
    activeElement: focused ? editor : null,
    editor,
    querySelector(selector) {
      if (selector.includes('prompt-editor')) return editor
      if (selector.includes('data-native-chat-working="true"')) {
        return working ? { working: true } : null
      }
      if (selector.includes('data-agent-activity-status="working"')) {
        return working ? { working: true } : null
      }
      return null
    }
  }
}

test('trigger gating matches the other composer effects', () => {
  const api = loadRuntime()
  const config = (trigger) => ({ ...api.DEFAULTS, enabled: true, trigger })
  assert.equal(api.computeActive(config('always'), triggerDoc()), true)
  assert.equal(api.computeActive({ ...api.DEFAULTS, enabled: false, trigger: 'always' }, triggerDoc()), false)
  assert.equal(api.computeActive(config('content'), triggerDoc({ text: 'hello' })), true)
  assert.equal(api.computeActive(config('content'), triggerDoc({ text: '   ' })), false)
  assert.equal(api.computeActive(config('focus'), triggerDoc({ focused: true, text: 'x' })), true)
  assert.equal(api.computeActive(config('focus'), triggerDoc({ focused: false, text: 'x' })), false)
  assert.equal(api.computeActive(config('working'), triggerDoc({ working: true })), true)
  assert.equal(api.computeActive(config('working'), triggerDoc()), false)
})

/* -- browser controller -------------------------------------------------- */

function makeContext(calls) {
  const context = {
    setTransform() {},
    clearRect() {},
    save() {},
    restore() {},
    clip() {},
    translate() {},
    beginPath() {},
    roundRect() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    arcTo() {},
    arc() {},
    ellipse() {},
    fill() {},
    stroke() {},
    fillRect() {},
    drawImage() {
      calls.push('drawImage')
    },
    set fillStyle(value) {},
    set strokeStyle(value) {},
    set lineWidth(value) {},
    set lineCap(value) {},
    set lineJoin(value) {},
    set globalAlpha(value) {}
  }
  return context
}

function makeHarness({ reducedMotion = false, text = '' } = {}) {
  const calls = []
  const listeners = new Map()
  let clock = 0
  const raf = new Map()
  let nextRaf = 1

  const makeCanvas = () => ({
    className: '',
    style: {},
    width: 0,
    height: 0,
    isConnected: false,
    parentNode: null,
    setAttribute() {},
    getContext() {
      return makeContext(calls)
    }
  })

  const editor = { textContent: text, contains: () => false }
  const card = {
    parentElement: null,
    firstChild: null,
    isConnected: true,
    children: [],
    getBoundingClientRect() {
      return { left: 100, top: 200, width: 640, height: 120 }
    }
  }
  const body = {
    children: [],
    appendChild(node) {
      this.children.push(node)
      node.parentNode = this
      node.isConnected = true
      return node
    },
    removeChild(node) {
      const index = this.children.indexOf(node)
      if (index >= 0) this.children.splice(index, 1)
      node.parentNode = null
      node.isConnected = false
    }
  }
  const document = {
    visibilityState: 'visible',
    documentElement: { dataset: {} },
    body,
    activeElement: null,
    querySelector(selector) {
      if (selector === '.native-chat-composer-card') return card
      if (selector.includes('prompt-editor')) return editor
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
    ...BASE_MATH,
    document,
    devicePixelRatio: 2,
    getComputedStyle() {
      return { backgroundColor: 'rgb(250, 252, 253)', borderTopLeftRadius: '16px' }
    },
    matchMedia() {
      return {
        matches: reducedMotion,
        addEventListener() {},
        removeEventListener() {}
      }
    },
    performance: {
      now() {
        return clock
      }
    },
    requestAnimationFrame(callback) {
      const id = nextRaf
      nextRaf += 1
      raf.set(id, callback)
      return id
    },
    cancelAnimationFrame(id) {
      raf.delete(id)
    },
    setTimeout() {
      return 1
    },
    clearTimeout() {},
    setInterval() {
      return 2
    },
    clearInterval() {},
    addEventListener(type, handler) {
      listeners.set(`root:${type}`, handler)
    },
    removeEventListener(type) {
      listeners.delete(`root:${type}`)
    },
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
    api: sandbox.OrcaFrostSnow,
    sandbox,
    document,
    card,
    body,
    listeners,
    calls,
    setClock(value) {
      clock = value
    },
    flush(now = clock) {
      const pending = [...raf.values()]
      raf.clear()
      for (const callback of pending) callback(now)
    },
    pendingRaf() {
      return raf.size
    }
  }
}

test('attach owns one fixed canvas outside the composer and disposes cleanly', () => {
  const harness = makeHarness({ text: 'hello' })
  const { api, card, body, sandbox, listeners, calls } = harness
  assert.equal(card.children.length, 0, 'the composer is untouched before attach')

  const controller = api.attach({ ...api.DEFAULTS, trigger: 'content' })
  assert.ok(controller)
  assert.equal(body.children.length, 1, 'exactly one overlay canvas')
  const canvas = body.children[0]
  assert.equal(canvas.className, 'pt-frost-snow-canvas')
  assert.equal(canvas.style.position, 'fixed')
  assert.equal(canvas.style.pointerEvents, 'none')
  assert.equal(canvas.parentNode, body)
  assert.equal(card.children.length, 0, 'the canvas is not a composer child, so layout is unchanged')

  const diagnostics = controller.diagnostics()
  assert.equal(diagnostics.attached, true)
  assert.equal(diagnostics.active, true)
  assert.equal(diagnostics.width, 640)
  assert.equal(diagnostics.height, 120)
  assert.equal(diagnostics.radius, 16)
  assert.equal(diagnostics.dpr, 2, 'DPR is capped at 2')
  assert.equal(diagnostics.theme, 'light')
  assert.equal(diagnostics.bands, 1)
  assert.ok(diagnostics.particles > 0)

  // A later frame after the deposit completes composites the cached frost and
  // the particle field.
  const before = calls.length
  harness.setClock(5000)
  harness.flush(5000)
  assert.ok(calls.length > before, 'the frame composited the cached frost')
  assert.ok(controller.diagnostics().particlesDrawn > 0)

  // Updating a setting reuses the same canvas instead of stacking overlays.
  controller.update({ ...api.DEFAULTS, trigger: 'content', motion: 'twinkle', count: 8 })
  assert.equal(body.children.length, 1, 'no second canvas')
  assert.equal(controller.diagnostics().motion, 'twinkle')
  assert.equal(controller.diagnostics().particles, 8)

  // A second attach returns the same controller (idempotent).
  const again = api.attach({ ...api.DEFAULTS, trigger: 'always' })
  assert.equal(again, controller)
  assert.equal(body.children.length, 1)

  controller.dispose()
  assert.equal(controller.disposed, true)
  assert.equal(body.children.length, 0, 'the canvas was removed')
  assert.equal(sandbox.__powertoolsFrostSnow, undefined)
  assert.equal(listeners.size, 0, 'document and window listeners were removed')
})

test('disabling via update disposes the overlay', () => {
  const harness = makeHarness({ text: 'hello' })
  const { api, body, sandbox } = harness
  const controller = api.attach({ ...api.DEFAULTS, trigger: 'always' })
  assert.equal(body.children.length, 1)
  controller.update({ ...api.DEFAULTS, enabled: false })
  assert.equal(body.children.length, 0)
  assert.equal(sandbox.__powertoolsFrostSnow, undefined)
})

test('reduced motion paints static frost and no particles', () => {
  const harness = makeHarness({ reducedMotion: true, text: 'hello' })
  const { api, calls } = harness
  const controller = api.attach({ ...api.DEFAULTS, trigger: 'content' })
  assert.ok(controller)
  const diagnostics = controller.diagnostics()
  assert.equal(diagnostics.reducedMotion, true)
  assert.equal(diagnostics.paused, true, 'no animation loop is scheduled')
  assert.equal(harness.pendingRaf(), 0)
  assert.ok(calls.includes('drawImage'), 'the static frost is composited once')
  assert.equal(diagnostics.particlesDrawn, 0, 'particles are not drawn')
  controller.dispose()
})

test('the injector source carries the runtime, settings and disposal', () => {
  assert.equal(frostSnowEnabled({ frostSnow: true }), true)
  assert.equal(frostSnowEnabled({ frostSnow: false }), false)
  assert.equal(frostSnowEnabled({}), false)

  assert.deepEqual(frostSnowConfigFromUi({}), {
    enabled: false,
    motion: 'fall',
    form: 'thin',
    placement: 'top',
    theme: 'ice',
    color: '#bfe4f2',
    count: 24,
    size: 42,
    speed: 34,
    particleOpacity: 68,
    thickness: 40,
    relief: 55,
    depositSpeed: 45,
    trigger: 'content'
  })

  const source = buildFrostSnowSource({
    frostSnow: true,
    frostSnowMotion: 'rise',
    frostSnowCount: 12
  })
  assert.match(source, /OrcaFrostSnow/)
  assert.match(source, /window\.__powertoolsFrostSnow = engine\.attach\(settings\)/)
  assert.match(source, /prefers-reduced-motion/)
  assert.match(source, /ResizeObserver/)
  assert.match(source, /IntersectionObserver/)
  assert.match(source, /requestAnimationFrame/)
  assert.match(source, /pt-frost-snow-canvas/)
  assert.match(source, /"motion":"rise"/)
  assert.match(source, /"count":12/)

  const dispose = buildFrostSnowDisposeSource()
  assert.match(dispose, /__powertoolsFrostSnow\?\.dispose\?\.\(\)/)
  assert.match(dispose, /delete window\.__powertoolsFrostSnow/)
  assert.match(dispose, /\.pt-frost-snow-canvas/)

  // The enabled injector source gates the local-storage bootstrap and the
  // dataset attribute, while the disabled source clears both.
  const base = {
    compact: false,
    userBubble: false,
    composerBeam: false,
    sendEffect: false,
    approvalEffect: 'off',
    statusEffect: 'off',
    sidebarBeam: false,
    composerSkin: false,
    appBackground: false,
    customCss: '',
    metal: { ...apiMetalDefaults() }
  }
  const enabled = buildSource({ ...base, frostSnow: true })
  assert.match(enabled, /powertools-frost-snow/)
  assert.match(enabled, /OrcaFrostSnow/)
  assert.match(enabled, /"powertoolsFrostSnow":"on"/)
  const disabled = buildSource({ ...base, frostSnow: false })
  assert.match(disabled, /localStorage\.removeItem\('powertools-frost-snow'\)/)
  assert.match(disabled, /__powertoolsFrostSnow\?\.dispose\?\.\(\)/)
  assert.match(disabled, /\.pt-frost-snow-canvas/)
})

function apiMetalDefaults() {
  return {
    enabled: false,
    component: 'circle',
    material: 'liquid-silver',
    surface: 'border',
    glow: true,
    reflection: true,
    cursorReflection: true,
    neighborReflection: true,
    deform: true,
    motion: 'ring-sweep',
    trigger: 'always'
  }
}

test('the panel exposes the ambient card, detail group and controls', () => {
  assert.match(html, /data-effect-card="ambientFx"/)
  assert.match(html, /data-effect-detail="groupAmbient"/)
  assert.match(html, /id="groupAmbient"/)
  assert.match(html, /id="uiAmbientFx"[^>]*type="checkbox"/)
  assert.match(html, /data-reset="ambientFx"/)
  for (const id of [
    'uiAmbientPreview',
    'uiAmbientPreviewStage',
    'uiAmbientPreviewCanvas',
    'uiAmbientPreviewCard',
    'uiAmbientPreviewPause',
    'uiAmbientPreviewWorking',
    'uiAmbientPicker',
    'uiAmbientPlacement',
    'uiAmbientTrigger',
    'uiAmbientColorMode',
    'uiAmbientColor',
    'uiAmbientDensity',
    'uiAmbientDensityValue',
    'uiAmbientSize',
    'uiAmbientSizeValue',
    'uiAmbientSpeed',
    'uiAmbientSpeedValue',
    'uiAmbientOpacity',
    'uiAmbientOpacityValue',
    'uiAmbientGlow',
    'uiAmbientGlowValue',
    'uiAmbientWind',
    'uiAmbientWindValue',
    'uiAmbientExtent',
    'uiAmbientExtentValue',
    'uiAmbientInteraction',
    'uiAmbientCaretGravity',
    'uiAmbientAnimated',
    'uiAmbientParams'
  ]) {
    assert.equal(html.split(`id="${id}"`).length - 1, 1, `exactly one #${id}`)
  }
  for (const group of ['nature', 'energy', 'tech', 'fluid']) {
    assert.match(html, new RegExp(`data-ambient-pills="${group}"`))
  }
  for (const key of [
    'ambientFx',
    'ambientFxHint',
    'effectAmbientDesc',
    'ambientPlacement',
    'ambientPlacementTop',
    'ambientPlacementBottom',
    'ambientPlacementLeft',
    'ambientPlacementRight',
    'ambientPlacementAround',
    'ambientTrigger',
    'ambientTriggerContent',
    'ambientTriggerFocus',
    'ambientTriggerAlways',
    'ambientTriggerWorking',
    'ambientDensity',
    'ambientSize',
    'ambientSpeed',
    'ambientOpacity',
    'ambientGlow',
    'ambientWind',
    'ambientExtent',
    'ambientInteraction',
    'ambientCaretGravity',
    'ambientAnimated',
    'ambientParamsTitle'
  ]) {
    assert.ok(html.includes(key), `${key} is defined`)
  }
  assert.match(html, /key: 'ambientFx'/)
  assert.match(html, /groupAmbient: \['groupAmbient'\]/)
  assert.match(html, /void saveUi\(card\.patch\(toggle\.checked\)\)/)
  assert.match(html, /bindRange\(\s*'uiAmbientDensity'/)
  assert.match(html, /ambientColor: event\.target\.value/)
  const keys = html.slice(html.indexOf('const UI_CONFIG_KEYS'), html.indexOf('const ARIA_LABELS'))
  for (const key of [
    'ambientFx',
    'ambientEffect',
    'ambientPlacement',
    'ambientDensity',
    'ambientSize',
    'ambientSpeed',
    'ambientOpacity',
    'ambientGlow',
    'ambientWind',
    'ambientColorMode',
    'ambientColor',
    'ambientExtent',
    'ambientInteraction',
    'ambientCaretGravity',
    'ambientAnimated',
    'ambientTrigger',
    'ambientProfiles'
  ]) {
    assert.ok(keys.includes(`'${key}'`), `UI_CONFIG_KEYS includes ${key}`)
  }
})

test('readUiConfig persists and clamps the new fields', () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-frost-snow-'))
  const dir = join(root, 'orca-fx')
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    join(dir, 'ui-config.json'),
    JSON.stringify({
      version: 1,
      frostSnow: true,
      frostSnowMotion: 'float',
      frostSnowForm: 'snow',
      frostSnowPlacement: 'corners',
      frostSnowTheme: 'custom',
      frostSnowColor: '#AABBCC',
      frostSnowCount: 999,
      frostSnowSize: -4,
      frostSnowSpeed: 140,
      frostSnowParticleOpacity: 33,
      frostSnowThickness: 70,
      frostSnowRelief: 12,
      frostSnowDepositSpeed: 88,
      frostSnowTrigger: 'working'
    })
  )
  try {
    const config = readUiConfig({ ORCA_USER_DATA_PATH: root })
    assert.equal(config.frostSnow, true)
    assert.equal(config.frostSnowMotion, 'float')
    assert.equal(config.frostSnowForm, 'snow')
    assert.equal(config.frostSnowPlacement, 'corners')
    assert.equal(config.frostSnowTheme, 'custom')
    assert.equal(config.frostSnowColor, '#aabbcc')
    assert.equal(config.frostSnowCount, 60)
    assert.equal(config.frostSnowSize, 0)
    assert.equal(config.frostSnowSpeed, 100)
    assert.equal(config.frostSnowParticleOpacity, 33)
    assert.equal(config.frostSnowThickness, 70)
    assert.equal(config.frostSnowRelief, 12)
    assert.equal(config.frostSnowDepositSpeed, 88)
    assert.equal(config.frostSnowTrigger, 'working')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
