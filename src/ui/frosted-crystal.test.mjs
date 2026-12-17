// Frosted Crystal model and runtime contract. The canvas engine is a classic
// script, so these tests evaluate it in a VM: geometry, palettes and the SVG
// preview are covered without a browser.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import {
  crystalConfigFromUi,
  crystalEnabled,
  buildCrystalDisposeSource,
  buildCrystalSource
} from '../../tools/frosted-crystal-runtime.mjs'
import { CRYSTAL_DEFAULTS } from './frosted-crystal.ts'

const runtime = readFileSync(
  new URL('../../panels/dashboard/frosted-crystal.js', import.meta.url),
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
  return sandbox.OrcaFrostedCrystal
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

test('runtime is a classic script with the documented API', () => {
  assert.ok(!/^\s*(?:import|export)\s/m.test(runtime), 'no module syntax')
  const api = loadRuntime()
  assert.equal(api.version, 1)
  for (const name of [
    'normalizeConfig',
    'paletteFor',
    'cornerFade',
    'buildModel',
    'modelStats',
    'buildPreviewSvg',
    'attach'
  ]) {
    assert.equal(typeof api[name], 'function', `${name} is exported`)
  }
  assert.ok(Array.isArray(api.PLACEMENTS))
  assert.deepEqual(Array.from(api.PLACEMENTS), ['diagonal', 'bottom-left', 'top-right', 'all'])
  assert.deepEqual(Array.from(api.MODES), ['static', 'grow', 'shimmer'])
})

test('runtime defaults match the typed config defaults', () => {
  const api = loadRuntime()
  const mapping = {
    crystalColor: 'color',
    crystalDensity: 'density',
    crystalOpacity: 'opacity',
    crystalReach: 'reach',
    crystalGrain: 'grain',
    crystalComplexity: 'complexity',
    crystalPlacement: 'placement',
    crystalMode: 'mode'
  }
  for (const [typed, engine] of Object.entries(mapping)) {
    assert.equal(api.DEFAULTS[engine], CRYSTAL_DEFAULTS[typed], `default ${typed}`)
  }
})

test('normalises every control and clamps its range', () => {
  const api = loadRuntime()
  const config = api.normalizeConfig({
    color: '#ABC',
    density: 999,
    opacity: -5,
    reach: 'wide',
    grain: 140,
    complexity: 12.5,
    placement: 'all',
    mode: 'shimmer',
    veil: 400
  })
  assert.equal(config.color, '#aabbcc')
  assert.equal(config.density, 100)
  assert.equal(config.opacity, 0)
  assert.equal(config.reach, CRYSTAL_DEFAULTS.crystalReach)
  assert.equal(config.grain, 100)
  assert.equal(config.complexity, 12.5)
  assert.equal(config.placement, 'all')
  assert.equal(config.mode, 'shimmer')
  assert.equal(config.veil, 90)

  const bad = api.normalizeConfig({
    color: 'red',
    placement: 'middle',
    mode: 'spin',
    density: 'many'
  })
  assert.equal(bad.color, CRYSTAL_DEFAULTS.crystalColor)
  assert.equal(bad.placement, 'diagonal')
  assert.equal(bad.mode, 'static')
  assert.equal(bad.density, CRYSTAL_DEFAULTS.crystalDensity)
})

test('generation is deterministic for one size and re-seeds with the size', () => {
  const api = loadRuntime()
  const first = api.buildModel(CRYSTAL_DEFAULTS, 720, 144)
  const second = api.buildModel(CRYSTAL_DEFAULTS, 720, 144)
  assert.equal(JSON.stringify(first), JSON.stringify(second))
  assert.notEqual(first.seed, api.buildModel(CRYSTAL_DEFAULTS, 721, 144).seed)
  assert.deepEqual(Array.from(first.corners, (corner) => corner.id), ['bottom-left', 'top-right'])
  const stats = api.modelStats(first)
  assert.ok(stats.branches > 10, `generated ${stats.branches} branches`)
  assert.ok(stats.segments > stats.branches, 'branches have multiple segments')
  assert.ok(stats.nets > 20, `generated ${stats.nets} micro-net strokes`)
  assert.ok(stats.grains > 50, `generated ${stats.grains} grains`)
})

test('frost hugs the active corners and leaves the centre clean', () => {
  const api = loadRuntime()
  const width = 900
  const height = 160
  const model = api.buildModel(
    { ...CRYSTAL_DEFAULTS, density: 85, complexity: 80, reach: 65 },
    width,
    height
  )

  const centreX = [width * 0.44, width * 0.56]
  const centreY = [height * 0.34, height * 0.66]
  const insideCentre = (x, y) =>
    x > centreX[0] && x < centreX[1] && y > centreY[0] && y < centreY[1]

  let centreHits = 0
  const check = (x, y) => {
    assert.ok(x >= -1 && x <= width + 1, `x ${x} stays inside the composer`)
    assert.ok(y >= -1 && y <= height + 1, `y ${y} stays inside the composer`)
    if (insideCentre(x, y)) centreHits += 1
  }
  for (const grain of model.grains) check(grain.x, grain.y)
  for (const dot of model.dots) check(dot.x, dot.y)
  for (const net of model.nets) {
    check(net.x1, net.y1)
    check(net.x2, net.y2)
  }
  for (const branch of model.branches) {
    for (const point of branch.points) check(point.x, point.y)
  }
  assert.equal(centreHits, 0, 'no frost geometry reaches the centre')

  // Bottom-left frost stays in the lower-left quadrant; top-right in the
  // upper-right. This is the asymmetric look the preset promises.
  const bottomLeft = model.grains.filter((grain) => grain.x < width * 0.4)
  const topRight = model.grains.filter((grain) => grain.x > width * 0.6)
  assert.ok(bottomLeft.length > 20 && topRight.length > 20)
  for (const grain of bottomLeft) assert.ok(grain.y > height * 0.2)
  for (const grain of topRight) assert.ok(grain.y < height * 0.8)
})

test('placement selects exactly the requested corners', () => {
  const api = loadRuntime()
  const cases = [
    ['bottom-left', ['bottom-left']],
    ['top-right', ['top-right']],
    ['diagonal', ['bottom-left', 'top-right']],
    ['all', ['bottom-left', 'top-right', 'top-left', 'bottom-right']]
  ]
  for (const [placement, expected] of cases) {
    const model = api.buildModel({ ...CRYSTAL_DEFAULTS, placement }, 640, 140)
    assert.deepEqual(Array.from(model.corners, (corner) => corner.id), expected)
    const bottoms = model.grains.filter((grain) => grain.y < 14)
    const tops = model.grains.filter((grain) => grain.y > 126)
    if (placement === 'bottom-left') {
      assert.ok(tops.length > 0 && bottoms.length === 0)
    }
    if (placement === 'top-right') {
      assert.ok(bottoms.length > 0 && tops.length === 0)
    }
  }
})

test('palettes stay low-saturation and flip luminance for the theme', () => {
  const api = loadRuntime()
  // A deliberately saturated pick must still become pale ice, not neon blue.
  const light = api.paletteFor('#0000ff', 'light')
  const dark = api.paletteFor('#0000ff', 'dark')
  for (const key of ['line', 'lineAlt', 'grain', 'dot']) {
    assert.ok(saturation(light[key]) < 0.4, `light ${key} is low saturation`)
    assert.ok(saturation(dark[key]) < 0.45, `dark ${key} is low saturation`)
    assert.match(light[key], /^#[0-9a-f]{6}$/i)
    assert.match(dark[key], /^#[0-9a-f]{6}$/i)
  }
  assert.ok(luminance(light.surface) > 230, 'light surface is nearly white')
  assert.ok(luminance(dark.surface) < 40, 'dark surface is deep glass')
  assert.ok(
    luminance(dark.line) > luminance(api.paletteFor('#bfe4f2', 'light').line) - 80,
    'dark-theme lines stay bright'
  )
})

test('builds a static SVG preview without tiling or external resources', () => {
  const api = loadRuntime()
  const svg = api.buildPreviewSvg(api.DEFAULTS, 480, 160, 'light')
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
  assert.match(svg, /<path /)
  assert.ok(!svg.includes('<image'), 'no embedded raster image')
  assert.ok(!svg.includes('url(http'), 'no external resource')
  assert.ok(svg.length < 90_000, `preview is ${svg.length} chars`)
  const url = api.svgDataUrl(svg)
  assert.match(url, /^data:image\/svg\+xml;charset=utf-8,/)
  assert.equal(decodeURIComponent(url.split(',')[1]), svg)
})

test('the injector source carries the runtime and disposes it cleanly', () => {
  assert.equal(
    crystalEnabled({ composerSkin: true, composerSkinPreset: 'frosted-crystal' }),
    true
  )
  assert.equal(
    crystalEnabled({ composerSkin: false, composerSkinPreset: 'frosted-crystal' }),
    false
  )
  assert.equal(
    crystalEnabled({ composerSkin: true, composerSkinPreset: 'frost' }),
    false
  )

  assert.deepEqual(crystalConfigFromUi({}), {
    color: '#bfe4f2',
    density: 55,
    opacity: 62,
    reach: 52,
    grain: 45,
    complexity: 58,
    placement: 'diagonal',
    mode: 'static',
    veil: 35
  })

  const source = buildCrystalSource({ composerSkin: true, composerSkinPreset: 'frosted-crystal' })
  assert.match(source, /OrcaFrostedCrystal/)
  assert.match(source, /window\.__powertoolsCrystal = engine\.attach\(settings\)/)
  assert.match(source, /prefers-reduced-motion/)
  assert.match(source, /ResizeObserver/)
  assert.match(source, /IntersectionObserver/)
  assert.match(source, /requestAnimationFrame/)
  assert.match(source, /pt-crystal-canvas/)
  assert.match(source, /"mode":"static"/)

  const dispose = buildCrystalDisposeSource()
  assert.match(dispose, /__powertoolsCrystal\?\.dispose\?\.\(\)/)
  assert.match(dispose, /delete window\.__powertoolsCrystal/)
  assert.match(dispose, /\.pt-crystal-canvas/)
})

test('attach owns one canvas and dispose removes every trace', () => {
  const calls = []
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
      stroke() {},
      arc() {},
      fill() {},
      fillRect() {},
      arcTo() {},
      closePath() {},
      drawImage() {
        calls.push('drawImage')
      },
      ellipse() {},
      createRadialGradient() {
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
  const listeners = new Map()
  const card = {
    parentElement: null,
    firstChild: null,
    isConnected: true,
    children: [],
    getBoundingClientRect() {
      return { width: 640, height: 120 }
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
    }
  }
  const document = {
    visibilityState: 'visible',
    documentElement: {},
    body: {},
    querySelector(selector) {
      return selector === '.native-chat-composer-card' ? card : null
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
      return { backgroundColor: 'rgb(250, 252, 253)', borderTopLeftRadius: '16px' }
    },
    matchMedia() {
      return { matches: false, addEventListener() {}, removeEventListener() {} }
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
  const api = sandbox.OrcaFrostedCrystal

  const controller = api.attach({ color: '#bfe4f2', mode: 'static', density: 60 })
  assert.ok(controller)
  assert.equal(card.children.length, 1)
  assert.equal(card.children[0].className, 'pt-crystal-canvas')
  assert.equal(controller.diagnostics().attached, true)
  assert.equal(controller.diagnostics().width, 640)
  assert.equal(controller.diagnostics().radius, 16)
  assert.equal(controller.diagnostics().theme, 'light')
  assert.equal(controller.diagnostics().paused, true)
  assert.ok(calls.includes('drawImage'), 'the cached layers were composited')

  // Updating a setting reuses the same canvas instead of stacking overlays.
  controller.update({ color: '#88bbdd', mode: 'shimmer', density: 40 })
  assert.equal(card.children.length, 1)
  assert.equal(controller.diagnostics().mode, 'shimmer')

  controller.dispose()
  assert.equal(controller.disposed, true)
  assert.equal(sandbox.__powertoolsCrystal, undefined)
  assert.equal(card.children.length, 0)
  assert.equal(listeners.size, 0, 'document listeners were removed')
})
