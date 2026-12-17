// Thinking Orb contract and runtime checks.
//
// The engine is a classic script shared by the panel and the CDP injector, so
// these tests load it in a bare VM context (no DOM at import time) and then
// drive it with small fakes for the animation loop, the DOM host and the
// injector source. No browser, no Orca process and no network are needed.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { buildSource, buildDiagnosticsSource } from '../../tools/ui-inject.mjs'
import {
  buildOrbDisposeSource,
  buildOrbSource,
  orbConfigFromUi
} from '../../tools/thinking-orb-runtime.mjs'

const ENGINE_SOURCE = readFileSync(
  new URL('../../panels/dashboard/thinking-orb.js', import.meta.url),
  'utf8'
)
const HTML = readFileSync(
  new URL('../../panels/dashboard/index.html', import.meta.url),
  'utf8'
)
const CSS = readFileSync(
  new URL('../../panels/dashboard/visual.css', import.meta.url),
  'utf8'
)
const UI_CSS = readFileSync(
  new URL('../../tools/powertools-ui.css', import.meta.url),
  'utf8'
)

function loadEngine() {
  const sandbox = { window: {}, console: { warn: console.warn, log() {} } }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(ENGINE_SOURCE, sandbox, { filename: 'thinking-orb.js' })
  return sandbox.window.ThinkingOrb
}

const ORB = loadEngine()

function fakeContext(stats) {
  const count = (name) => () => {
    stats[name] = (stats[name] ?? 0) + 1
  }
  return {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalCompositeOperation: 'source-over',
    setTransform: count('transform'),
    clearRect: count('clear'),
    beginPath: count('beginPath'),
    arc: count('arc'),
    fill: count('fill'),
    moveTo: count('move'),
    lineTo: count('line'),
    stroke: count('stroke')
  }
}

function fakeCanvas(stats) {
  const style = {}
  const context = fakeContext(stats)
  const canvas = {
    width: 0,
    height: 0,
    style,
    getContext: () => context,
    addEventListener() {},
    removeEventListener() {},
    setAttribute() {},
    appendChild() {},
    contains: () => false,
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      width: Number.parseFloat(style.width) || 0,
      height: Number.parseFloat(style.height) || 0,
      right: Number.parseFloat(style.width) || 0,
      bottom: Number.parseFloat(style.height) || 0
    })
  }
  return canvas
}

function fakeEnv({ reducedMotion = false, devicePixelRatio = 3 } = {}) {
  const stats = { raf: 0, cancelled: 0, drawn: 0, observed: 0 }
  const handlers = new Map()
  const win = {
    devicePixelRatio,
    requestAnimationFrame(callback) {
      stats.raf += 1
      return stats.raf
    },
    cancelAnimationFrame() {
      stats.cancelled += 1
    },
    matchMedia() {
      return {
        matches: reducedMotion,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {}
      }
    },
    addEventListener() {},
    removeEventListener() {},
    setTimeout,
    clearTimeout,
    IntersectionObserver: class {
      constructor(callback) {
        this.callback = callback
        stats.observers = stats.observers ?? []
        stats.observers.push(this)
      }
      observe() {
        stats.observed += 1
      }
      disconnect() {}
    }
  }
  const doc = {
    hidden: false,
    visibilityState: 'visible',
    addEventListener(type, handler) {
      handlers.set(type, handler)
    },
    removeEventListener(type) {
      handlers.delete(type)
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => fakeCanvas(stats),
    documentElement: {},
    body: {}
  }
  return { win, doc, stats, handlers }
}

function matchesSelector(element, selector) {
  if (!element || typeof element.getAttribute !== 'function') return false
  if (selector === '[data-native-chat-root]') {
    return element.getAttribute('data-native-chat-root') !== null
  }
  if (selector === '[data-native-chat-turn-status="active"]') {
    return element.getAttribute('data-native-chat-turn-status') === 'active'
  }
  if (selector === '.native-chat-composer-card') {
    return String(element.className).includes('native-chat-composer-card')
  }
  if (selector === '[data-native-chat-dock-pinned]') {
    return element.getAttribute('data-native-chat-dock-pinned') !== null
  }
  return false
}

function fakeElement(tag, attributes = {}) {
  return {
    tagName: tag.toUpperCase(),
    className: '',
    style: {},
    dataset: {},
    attributes: { ...attributes },
    children: [],
    parentNode: null,
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attributes, name)
        ? this.attributes[name]
        : null
    },
    setAttribute(name, value) {
      this.attributes[name] = String(value)
    },
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child)
      this.children.push(child)
      child.parentNode = this
      return child
    },
    removeChild(child) {
      const index = this.children.indexOf(child)
      if (index !== -1) this.children.splice(index, 1)
      child.parentNode = null
    },
    contains(child) {
      if (this.children.includes(child)) return true
      return this.children.some((item) => item.contains?.(child) === true)
    },
    querySelector(selector) {
      for (const child of this.children) {
        if (matchesSelector(child, selector)) return child
        const nested = child.querySelector?.(selector)
        if (nested) return nested
      }
      return null
    },
    closest(selector) {
      let node = this
      while (node) {
        if (matchesSelector(node, selector)) return node
        node = node.parentNode
      }
      return null
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, right: 120, bottom: 120, width: 120, height: 120 }
    },
    addEventListener() {},
    removeEventListener() {}
  }
}

function fakeAttachEnv({ withActiveRow = true, working = true, withRoot = true } = {}) {
  const stats = {}
  const root = fakeElement('div', {
    'data-native-chat-root': 'true',
    'data-native-chat-working': working ? 'true' : 'false'
  })
  const row = fakeElement('div', { 'data-native-chat-turn-status': 'active' })
  if (withActiveRow) root.appendChild(row)
  const documentElement = fakeElement('div')
  documentElement.appendChild(root)
  const doc = {
    hidden: false,
    visibilityState: 'visible',
    documentElement,
    body: documentElement,
    createElement(tag) {
      return tag === 'canvas' ? fakeCanvas(stats) : fakeElement(tag)
    },
    querySelector(selector) {
      if (!withRoot) return null
      if (selector === '[data-native-chat-root]') return root
      if (selector === '[data-native-chat-turn-status="active"]') {
        return withActiveRow ? root.querySelector(selector) : null
      }
      return null
    },
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {}
  }
  const win = {
    devicePixelRatio: 2,
    document: doc,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    addEventListener() {},
    removeEventListener() {},
    setTimeout,
    clearTimeout,
    IntersectionObserver: class {
      observe() {}
      disconnect() {}
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    }
  }
  return { win, doc, root, row, stats }
}

// ---------------------------------------------------------------------------
// Nine styles: distinct structures, not one drawing with different labels.
// ---------------------------------------------------------------------------

test('the engine exposes nine structurally distinct styles and six colours', () => {
  assert.equal(ORB.version, 2)
  assert.deepEqual([...ORB.STYLES], [
    'working',
    'searching',
    'solving',
    'listening',
    'connecting',
    'composing',
    'breathing',
    'weaving',
    'shaping'
  ])
  assert.deepEqual([...ORB.SIZES], [20, 32, 64])
  assert.deepEqual([...ORB.COLORS], [
    'coolWhite',
    'silver',
    'ice',
    'aurora',
    'rainbow',
    'custom'
  ])

  const signatures = new Set()
  for (const style of ORB.STYLES) {
    const profile = ORB.buildProfile({ style, size: 64 })
    assert.equal(profile.style, style)
    assert.ok(profile.particles >= 100, `${style} has a real particle budget`)
    signatures.add(profile.signature)
  }
  assert.equal(signatures.size, 9, 'every style has a unique profile signature')

  // The structural differences that matter, asserted directly.
  const working = ORB.buildProfile({ style: 'working', size: 64 })
  const connecting = ORB.buildProfile({ style: 'connecting', size: 64 })
  const breathing = ORB.buildProfile({ style: 'breathing', size: 64 })
  const weaving = ORB.buildProfile({ style: 'weaving', size: 64 })
  const solving = ORB.buildProfile({ style: 'solving', size: 64 })
  assert.ok(connecting.maxLinks > 0, 'connecting draws links')
  assert.equal(working.maxLinks, 0, 'working does not draw links')
  assert.equal(breathing.draw, 'radial-dashes')
  assert.equal(weaving.draw, 'curves')
  assert.ok(weaving.points > 300, 'weaving has real polyline points')
  assert.ok(solving.particles > working.particles, 'solving is denser')
  assert.notEqual(
    ORB.buildProfile({ style: 'searching', size: 64 }).geometry,
    ORB.buildProfile({ style: 'listening', size: 64 }).geometry
  )
})

test('size changes particle count, core size and stroke width', () => {
  for (const style of ORB.STYLES) {
    const small = ORB.buildProfile({ style, size: 20 })
    const medium = ORB.buildProfile({ style, size: 32 })
    const large = ORB.buildProfile({ style, size: 64 })
    assert.ok(small.particles < medium.particles, `${style}: 20 < 32 particles`)
    assert.ok(medium.particles < large.particles, `${style}: 32 < 64 particles`)
    assert.ok(medium.core > small.core, `${style}: core grows with size`)
    assert.ok(large.lineWidth > small.lineWidth, `${style}: lines grow with size`)
  }
})

test('colour presets resolve to restrained palettes and custom hex works', () => {
  const cool = ORB.makePalette({ color: 'coolWhite' })
  for (const stop of cool) {
    assert.ok(stop.r >= 160 && stop.b >= stop.r - 10, 'cool white is bright and cool')
  }
  const custom = ORB.makePalette({ color: 'custom', customColor: '#ff0000' })
  assert.equal(custom[1].r, 255)
  assert.equal(custom[1].g, 0)
  assert.equal(custom[1].b, 0)
  const rainbow = ORB.makePalette({ color: 'rainbow' })
  assert.ok(rainbow.length >= 6, 'rainbow has a real spectrum')
  const mixed = ORB.colorAt(rainbow, 0.33)
  assert.ok(mixed.r >= 0 && mixed.g >= 0 && mixed.b >= 0)
})

test('light themes get readable ink palettes, not invisible white', () => {
  for (const color of ['coolWhite', 'silver', 'ice', 'aurora', 'rainbow']) {
    const light = ORB.makePalette({ color }, 'light')
    const luma = (stop) => (stop.r * 299 + stop.g * 587 + stop.b * 114) / 1000
    assert.ok(
      light.every((stop) => luma(stop) < 190),
      `${color} light palette stays below paper white`
    )
  }
  const custom = ORB.makePalette({ color: 'custom', customColor: '#ffffff' }, 'light')
  const luma = (stop) => (stop.r * 299 + stop.g * 587 + stop.b * 114) / 1000
  assert.ok(custom.every((stop) => luma(stop) < 190), 'white custom ink is darkened')
})

test('normalize clamps values and falls back for unknown options', () => {
  const clean = ORB.normalize({
    style: 'sparkle',
    size: 48,
    color: 'neon',
    speed: 99,
    glow: -10,
    customColor: 'red',
    cursorGravity: true
  })
  assert.equal(clean.style, 'working')
  assert.equal(clean.size, 32)
  assert.equal(clean.color, 'coolWhite')
  assert.equal(clean.speed, 2.5)
  assert.equal(clean.glow, 0)
  assert.equal(clean.customColor, '#dbeafe')
  assert.equal(clean.cursorGravity, true)
  for (const style of ORB.STYLES) {
    assert.equal(ORB.normalize({ style }).style, style)
  }
  for (const size of ORB.SIZES) {
    assert.equal(ORB.normalize({ size }).size, size)
  }
})

// ---------------------------------------------------------------------------
// Runtime: reduced motion, visibility, cleanup, style morphing, DPR cap.
// ---------------------------------------------------------------------------

test('reduced motion draws a static frame and never schedules rAF', () => {
  const env = fakeEnv({ reducedMotion: true })
  const canvas = fakeCanvas(env.stats)
  const engine = ORB.create({
    canvas,
    config: { style: 'solving', size: 32 },
    win: env.win,
    doc: env.doc
  })
  assert.ok(engine)
  const diag = engine.diagnostics()
  assert.equal(diag.paused, true)
  assert.equal(diag.reason, 'reduced-motion')
  assert.equal(diag.reducedMotion, true)
  assert.equal(env.stats.raf, 0, 'no animation frame was requested')
  assert.ok((env.stats.arc ?? 0) + (env.stats.line ?? 0) > 0, 'a static frame was drawn')
  engine.dispose()
  assert.equal(engine.diagnostics().reason, 'disposed')
})

test('DPR is capped at 2 and resizing follows the selected size', () => {
  const env = fakeEnv({ devicePixelRatio: 3 })
  const canvas = fakeCanvas(env.stats)
  const engine = ORB.create({
    canvas,
    config: { style: 'working', size: 32 },
    win: env.win,
    doc: env.doc
  })
  assert.equal(canvas.width, 64, '32 css px × capped DPR 2')
  assert.equal(canvas.height, 64)
  assert.equal(canvas.style.width, '32px')
  engine.apply({ style: 'working', size: 64 })
  assert.equal(canvas.width, 128)
  assert.equal(canvas.style.width, '64px')
  engine.dispose()
})

test('theme detection reports the palette actually in use', () => {
  const env = fakeEnv()
  const darkCanvas = fakeCanvas(env.stats)
  const dark = ORB.create({
    canvas: darkCanvas,
    config: { style: 'working', size: 32 },
    win: env.win,
    doc: env.doc
  })
  assert.equal(dark.diagnostics().theme, 'dark')

  const lightEnv = fakeEnv()
  lightEnv.doc.documentElement = { classList: { contains: (name) => name === 'light' } }
  const light = ORB.create({
    canvas: fakeCanvas(lightEnv.stats),
    config: { style: 'working', size: 32 },
    win: lightEnv.win,
    doc: lightEnv.doc
  })
  assert.equal(light.diagnostics().theme, 'light')

  const forced = ORB.create({
    canvas: fakeCanvas(env.stats),
    config: { style: 'working', size: 20, theme: 'light' },
    win: env.win,
    doc: env.doc
  })
  assert.equal(forced.diagnostics().theme, 'light')
  dark.dispose()
  light.dispose()
  forced.dispose()
})

test('hidden and manually paused instances stop their loop and resume', () => {
  const env = fakeEnv()
  const canvas = fakeCanvas(env.stats)
  const engine = ORB.create({
    canvas,
    config: { style: 'working', size: 32 },
    win: env.win,
    doc: env.doc
  })
  assert.equal(engine.isPaused(), false)
  assert.ok(env.stats.raf > 0, 'the loop started')

  const visibility = env.handlers.get('visibilitychange')
  assert.equal(typeof visibility, 'function')
  env.doc.hidden = true
  visibility()
  assert.equal(engine.diagnostics().reason, 'hidden')
  assert.equal(engine.isPaused(), true)

  env.doc.hidden = false
  visibility()
  assert.equal(engine.diagnostics().reason, null)
  assert.equal(engine.isPaused(), false)

  engine.setPaused(true)
  assert.equal(engine.diagnostics().reason, 'paused')
  engine.setPaused(false)
  assert.equal(engine.diagnostics().reason, null)
  engine.dispose()
  assert.equal(env.handlers.has('visibilitychange'), false, 'listener removed on dispose')
})

test('offscreen hosts pause and resume through IntersectionObserver', () => {
  const env = fakeEnv()
  const target = { marker: 'canvas' }
  const engine = ORB.create({
    canvas: fakeCanvas(env.stats),
    config: { style: 'working', size: 32 },
    win: env.win,
    doc: env.doc,
    observe: target
  })
  assert.equal(env.stats.observers.length, 1, 'the engine observes its visibility target')
  const observer = env.stats.observers[0]
  observer.callback([{ isIntersecting: false, target }])
  assert.equal(engine.diagnostics().reason, 'offscreen')
  assert.equal(engine.isPaused(), true)
  observer.callback([{ isIntersecting: true, target }])
  assert.equal(engine.diagnostics().reason, null)
  assert.equal(engine.isPaused(), false)
  engine.dispose()
})

test('style changes morph the same instance instead of recreating it', () => {
  const env = fakeEnv()
  const canvas = fakeCanvas(env.stats)
  const engine = ORB.create({
    canvas,
    config: { style: 'working', size: 64 },
    win: env.win,
    doc: env.doc
  })
  const seen = new Set()
  for (const style of ORB.STYLES) {
    const returned = engine.apply({ style, size: 64, color: 'aurora', glow: 80 })
    assert.equal(returned, engine, 'apply returns the same instance')
    const diag = engine.diagnostics()
    assert.equal(diag.style, style)
    assert.equal(diag.color, 'aurora')
    seen.add(diag.style)
  }
  assert.equal(seen.size, 9)
  engine.dispose()
})

test('cursor gravity is reported and pointer calls are safe without a canvas rect', () => {
  const env = fakeEnv()
  const canvas = fakeCanvas(env.stats)
  const engine = ORB.create({
    canvas,
    config: { style: 'listening', size: 32, cursorGravity: true },
    win: env.win,
    doc: env.doc
  })
  assert.equal(engine.diagnostics().gravity, true)
  engine.setPointer(10, 10, true)
  engine.clearPointer()
  engine.dispose()
})

test('the instance governor reduces the frame budget for many instances', () => {
  const env = fakeEnv()
  const engines = []
  for (let index = 0; index < 5; index += 1) {
    engines.push(
      ORB.create({
        canvas: fakeCanvas(env.stats),
        config: { style: 'working', size: 20 },
        win: env.win,
        doc: env.doc
      })
    )
  }
  assert.ok(engines.every(Boolean))
  assert.ok(engines[0].diagnostics().fpsCap <= 30)
  for (const engine of engines) engine.dispose()
  assert.equal(ORB.activeInstances(), 0)
})

// ---------------------------------------------------------------------------
// Attach: the renderer mount contract.
// ---------------------------------------------------------------------------

test('attach mounts a zero-layout host into the active turn status row', () => {
  const env = fakeAttachEnv()
  const controller = ORB.attach(
    { style: 'searching', size: 32, cursorGravity: false },
    { win: env.win, doc: env.doc }
  )
  assert.ok(controller)
  assert.equal(env.win.__powertoolsOrb, controller)
  assert.equal(controller.isWorking(), true)
  const diag = controller.diagnostics()
  assert.equal(diag.mount, 'inline')
  assert.equal(diag.working, true)
  assert.equal(diag.style, 'searching')
  assert.equal(env.row.children.length, 1, 'host is the only injected child')
  const host = env.row.children[0]
  assert.ok(String(host.className).includes('pt-orb-host--inline'))
  assert.equal(host.style.width, '0px', 'row layout is untouched')
  assert.equal(host.style.height, '0px')
  assert.equal(env.stats.arc > 0, true, 'the orb drew into its canvas')

  // Same config returns the singleton instead of a second host.
  const again = ORB.attach({ style: 'searching', size: 32 }, { win: env.win, doc: env.doc })
  assert.equal(again, controller)
  assert.equal(env.row.children.length, 1)

  controller.dispose()
  assert.equal(env.row.children.length, 0)
  assert.equal(env.win.__powertoolsOrb, null)
})

test('attach hides and pauses when the chat is no longer working, then resumes', () => {
  const env = fakeAttachEnv()
  const controller = ORB.attach({ style: 'working' }, { win: env.win, doc: env.doc })
  const host = env.row.children[0]
  assert.notEqual(host.style.display, 'none')

  env.root.setAttribute('data-native-chat-working', 'false')
  env.root.removeChild(env.row)
  controller.sync()
  assert.equal(controller.isWorking(), false)
  assert.equal(host.style.display, 'none')
  assert.equal(controller.diagnostics().paused, true)

  env.root.setAttribute('data-native-chat-working', 'true')
  env.root.appendChild(env.row)
  controller.sync()
  assert.equal(controller.isWorking(), true)
  assert.equal(host.style.display, '')
  controller.dispose()
})

test('attach falls back to a floating host when no active row exists', () => {
  const env = fakeAttachEnv({ withActiveRow: false, working: true })
  const controller = ORB.attach({ style: 'breathing', size: 20 }, { win: env.win, doc: env.doc })
  assert.ok(controller)
  assert.equal(controller.diagnostics().mount, 'float')
  assert.equal(env.root.children.length, 1)
  assert.ok(String(env.root.children[0].className).includes('pt-orb-host--float'))
  controller.dispose()
  assert.equal(env.root.children.length, 0)
})

test('attach is silent when the chat root is absent', () => {
  const env = fakeAttachEnv({ withActiveRow: false, working: false, withRoot: false })
  const controller = ORB.attach({ style: 'shaping' }, { win: env.win, doc: env.doc })
  assert.ok(controller)
  assert.equal(controller.diagnostics().mount, 'none')
  assert.equal(controller.diagnostics().host, false)
  controller.dispose()
})

// ---------------------------------------------------------------------------
// Injection source and panel contract.
// ---------------------------------------------------------------------------

test('the injector source embeds the engine and the orb settings', () => {
  const source = buildOrbSource({
    orbEnabled: true,
    orbStyle: 'connecting',
    orbSize: 64,
    orbGravity: true,
    orbColor: 'ice',
    orbCustomColor: '#123456',
    orbSpeed: 1.5,
    orbGlow: 40,
    orbReplaceSpinner: true
  })
  assert.match(source, /window\.ThinkingOrb/)
  assert.match(source, /window\.__powertoolsOrb/)
  assert.match(source, /data-native-chat-turn-status/)
  assert.match(source, /"style":"connecting"/)
  assert.match(source, /"size":64/)
  assert.match(source, /"cursorGravity":true/)
  assert.match(source, /"color":"ice"/)
  assert.match(source, /"customColor":"#123456"/)
  assert.match(source, /"speed":1\.5/)
  assert.match(source, /"glow":40/)
})

test('UI config maps to the engine config one way', () => {
  assert.deepEqual(
    orbConfigFromUi({
      orbEnabled: false,
      orbStyle: 'weaving',
      orbSize: 20,
      orbGravity: true,
      orbColor: 'custom',
      orbCustomColor: '#abcdef',
      orbSpeed: 0.5,
      orbGlow: 10,
      orbReplaceSpinner: false
    }),
    {
      enabled: false,
      style: 'weaving',
      size: 20,
      cursorGravity: true,
      color: 'custom',
      customColor: '#abcdef',
      speed: 0.5,
      glow: 10,
      replaceSpinner: false
    }
  )
  assert.equal(orbConfigFromUi(undefined).enabled, true)
})

test('buildSource toggles the orb with the rest of the UI config', () => {
  const base = {
    compact: false,
    userBubble: false,
    composerBeam: false,
    sendEffect: false,
    approvalEffect: 'off',
    statusEffect: 'off',
    composerSkin: false,
    sidebarBeam: false,
    customCss: '',
    beamPalette: 'aurora',
    sidebarPalette: 'sync',
    sidebarStyle: 'sweep',
    beamSpeed: 1,
    beamWidth: 2,
    beamIdleFade: true,
    beamTrigger: 'focus',
    bubblePreset: 'ocean',
    bubbleColor: '#2563eb',
    bubbleOpacity: 35,
    bubbleBorder: true,
    compactFontSize: 13,
    compactLineHeight: 1.3,
    compactFontWeight: 400,
    compactCodeFontSize: 12,
    compactGap: 4,
    compactParagraphGap: 0.25
  }
  const on = buildSource({ ...base, orbEnabled: true, orbStyle: 'solving', orbReplaceSpinner: true })
  assert.match(on, /__powertoolsOrb/)
  assert.match(on, /powertoolsOrb/)
  assert.match(on, /powertoolsOrbSpinner/)
  assert.match(on, /powertoolsOrbStyle/)

  const off = buildSource({ ...base, orbEnabled: false })
  assert.match(off, /__powertoolsOrb\?\.dispose/)
  assert.doesNotMatch(off, /window\.ThinkingOrb\s*=\s*api/)
  assert.doesNotMatch(off, /ThinkingOrb\.attach\(/)
  assert.match(buildOrbDisposeSource(), /querySelectorAll\('\.pt-orb-host'\)/)
})

test('diagnostics report the orb and its host', () => {
  const source = buildDiagnosticsSource()
  assert.match(source, /window\.__powertoolsOrb/)
  assert.match(source, /typeof orb\.diagnostics === 'function'/)
  assert.match(source, /orbHost: has\('\.pt-orb-host'\)/)
})

test('the panel ships the preview, capsule controls and the shared engine', () => {
  assert.match(HTML, /<script src="thinking-orb\.js"><\/script>/)
  for (const id of [
    'orbPreview',
    'orbPreviewCanvas',
    'orbPreviewState',
    'orbPause',
    'orbPreviewReset',
    'orbModeOrb',
    'orbModeCapsule',
    'uiOrbStyles',
    'uiOrbSizes',
    'uiOrbColors',
    'uiOrbEnabled',
    'uiOrbGravity',
    'uiOrbReplaceSpinner',
    'uiOrbCustomColor',
    'uiOrbSpeed',
    'uiOrbSpeedValue',
    'uiOrbGlow',
    'uiOrbGlowValue',
    'diagnosticsOrb'
  ]) {
    assert.equal(HTML.split(`id="${id}"`).length - 1, 1, `exactly one #${id}`)
  }
  assert.match(HTML, /data-reset="orb"/)
  assert.match(HTML, /data-orb-mode="orb"/)
  assert.match(HTML, /data-orb-mode="capsule"/)
  assert.match(HTML, /const ORB_STYLE_OPTIONS = \[/)
  assert.match(HTML, /const ORB_SIZE_OPTIONS = \[/)
  assert.match(HTML, /const ORB_COLOR_OPTIONS = \[/)
  for (const style of ORB.STYLES) {
    assert.ok(HTML.includes(`['${style}', 'orbStyle`), `panel lists ${style}`)
  }
  assert.match(HTML, /saveUi\(\{ orbStyle: value \}\)/)
  assert.match(HTML, /saveUi\(\{ orbSize: Number\(value\) \}\)/)
  assert.match(HTML, /saveUi\(\{ orbGravity: event\.target\.checked \}\)/)
  assert.match(HTML, /bindRange\('uiOrbGlow'/)
  assert.match(HTML, /bindRange\('uiOrbSpeed'/)
  assert.match(HTML, /previewOrbPatch\(\{ orbGlow/)
  assert.match(HTML, /setOrbPreviewMode\('capsule'\)/)
  assert.match(HTML, /toggleOrbPreview/)
  assert.match(HTML, /resetOrbPreview/)
  assert.match(HTML, /void saveUi\(RESET_DEFAULTS\.orb\)/)
  assert.match(HTML, /state\.orbPreview\.instance/)
  assert.match(CSS, /\.orb-preview\s*\{/)
  assert.match(CSS, /\.orb-preview-frame\s*\{/)
  assert.match(CSS, /data-mode="capsule"/)
  assert.match(CSS, /\.orb-chip\s*\{/)
  assert.match(CSS, /\.orb-color-dot\s*\{/)
  assert.match(UI_CSS, /\.pt-orb-host--inline/)
  assert.match(UI_CSS, /\.pt-orb-host--float/)
  assert.match(UI_CSS, /data-powertools-orb-spinner/)
  assert.ok(!UI_CSS.includes('data-agent-spinner] {\n  display: none'), 'spinner stays laid out')
})

test('orb defaults in the panel mirror src/ui/config.ts', () => {
  const start = HTML.indexOf('const RESET_DEFAULTS = {')
  const end = HTML.indexOf('const UI_CONFIG_KEYS')
  assert.ok(start > 0 && end > start)
  const source = HTML.slice(start + 'const RESET_DEFAULTS = '.length, end).trim()
  const defaults = new Function(`return (${source})`)()
  // Resetting restores the appearance only; the master `orbEnabled` switch is
  // intentionally absent so "reset" cannot turn the effect back on.
  assert.deepEqual(defaults.orb, {
    orbStyle: 'working',
    orbSize: 32,
    orbGravity: false,
    orbColor: 'coolWhite',
    orbCustomColor: '#dbeafe',
    orbSpeed: 1,
    orbGlow: 62,
    orbReplaceSpinner: true
  })
  assert.ok(!('orbEnabled' in defaults.orb), 'reset preserves the master switch')
  // The UI config keys include every orb field so import/export round-trips.
  const keysStart = HTML.indexOf('const UI_CONFIG_KEYS = [')
  const keysEnd = HTML.indexOf(']', keysStart)
  const keys = new Function(`return (${HTML.slice(keysStart + 'const UI_CONFIG_KEYS = '.length, keysEnd + 1)})`)()
  for (const key of Object.keys(defaults.orb)) {
    assert.ok(keys.includes(key), `UI_CONFIG_KEYS includes ${key}`)
  }
})
