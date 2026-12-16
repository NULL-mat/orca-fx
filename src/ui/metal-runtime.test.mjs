// Runtime and panel contract for the liquid metal system. The WebGL engine
// is a classic script, so the test evaluates it in a VM with a fake canvas:
// this covers shader/technique presence, the SVG fallback, disposal and the
// parameter clamps without a real GPU.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { buildSource } from '../../tools/ui-inject.mjs'
import { METAL_DEFAULTS, METAL_MATERIALS } from './liquid-metal.ts'

const runtime = readFileSync(
  new URL('../../panels/dashboard/liquid-metal.js', import.meta.url),
  'utf8'
)
const preview = readFileSync(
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

function loadRuntime() {
  const sandbox = { Math, JSON, Array, Object, Number, String, Boolean, isFinite, parseFloat, parseInt }
  sandbox.window = sandbox
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(runtime, sandbox)
  return sandbox.OrcaLiquidMetal
}

function fakeDom() {
  const container = {
    innerHTML: '',
    firstElementChild: null,
    getBoundingClientRect: () => ({ width: 320, height: 180 }),
    querySelector: () => null
  }
  const canvas = {
    style: {},
    parentElement: null,
    width: 0,
    height: 0,
    getContext: () => null,
    getBoundingClientRect: () => ({ width: 320, height: 180 }),
    addEventListener() {},
    removeEventListener() {}
  }
  return { container, canvas }
}

const nodes = [
  { id: 'circle', kind: 'circle', rect: { x: 10, y: 10, w: 58, h: 58 }, radius: 29, selected: true },
  { id: 'text', kind: 'text', rect: { x: 88, y: 10, w: 120, h: 40 }, radius: 8, text: 'Liquid' },
  { id: 'plain', kind: 'plain', rect: { x: 210, y: 20, w: 90, h: 40 }, radius: 8 }
]

test('runtime is a classic script and exposes the expected API', () => {
  assert.ok(!/^\s*(?:import|export)\s/m.test(runtime), 'no module syntax')
  const api = loadRuntime()
  assert.equal(api.version, 1)
  assert.equal(typeof api.create, 'function')
  assert.equal(typeof api.attachOrca, 'function')
  assert.equal(typeof api.removeOrca, 'function')
  assert.equal(typeof api.buildFallbackSvg, 'function')
  assert.equal(typeof api.shaderSource, 'function')
})

test('runtime material table and defaults match the typed model', () => {
  const api = loadRuntime()
  assert.equal(api.MATERIALS.length, METAL_MATERIALS.length)
  for (let index = 0; index < METAL_MATERIALS.length; index += 1) {
    const typed = METAL_MATERIALS[index]
    const runtimeMaterial = api.MATERIALS[index]
    assert.equal(runtimeMaterial.id, typed.id)
    for (const key of ['base', 'deep', 'tintA', 'tintB', 'highlight']) {
      assert.equal(runtimeMaterial[key], typed[key], `${typed.id}.${key}`)
    }
    assert.equal(runtimeMaterial.roughness, typed.roughness, `${typed.id}.roughness`)
    assert.equal(runtimeMaterial.dispersion, typed.dispersion, `${typed.id}.dispersion`)
  }
  for (const [key, value] of Object.entries(METAL_DEFAULTS)) {
    assert.equal(api.DEFAULTS[key], value, `default ${key}`)
  }
  assert.equal(api.getMaterial('missing').id, 'liquid-silver')
})

test('shader implements reflection, dispersion, roughness, liquid warp and neighbours', () => {
  const { fragment, vertex } = loadRuntime().shaderSource()
  assert.match(vertex, /gl_Position/)
  for (const technique of [
    'fbm',
    'sdRoundBox',
    'studio',
    'uDispersion',
    'uRoughness',
    'uDeform',
    'uNeighbor',
    'uCursorRange',
    'uReflection',
    'uSurface',
    'uMotion',
    'uHover',
    'uPress',
    'texture(uMask',
    'spec',
    'fres',
    'ring'
  ]) {
    assert.ok(fragment.includes(technique), `shader uses ${technique}`)
  }
  // The metal is an environment reflection, not a flat gradient.
  assert.match(fragment, /reflect\(-V, N\)/)
  assert.match(fragment, /neighbourTint/)
  // The glyph atlas is stage-sized, so it must be sampled in stage space.
  // Sampling it per node stretches the whole atlas into every text/icon box.
  assert.match(fragment, /vec2 muv = pixel \/ uResolution;/)
  assert.doesNotMatch(fragment, /\(pixel - rect\.xy\) \/ max\(rect\.zw/)
  // Light-weight switches must actually gate the shader, not only the slider.
  assert.match(fragment, /neighbourTint \*= uNeighborOn;/)
  assert.match(fragment, /uGlowOn > 0\.5 && uActive > 0\.5/)
  assert.match(fragment, /uSelected\[i\] > 0\.5 && uActive > 0\.5/)
})

test('falls back to a specular SVG when WebGL2 is unavailable', () => {
  const api = loadRuntime()
  const dom = fakeDom()
  const handle = api.create({
    canvas: dom.canvas,
    fallbackContainer: dom.container,
    nodes,
    config: METAL_DEFAULTS,
    material: { base: '#d9e2ec', deep: '#46525f', tintA: '#9fd3ff', tintB: '#cfc0ff', highlight: '#fff' }
  })
  assert.equal(handle.mode, 'fallback')
  assert.equal(handle.diagnostics().mode, 'fallback')
  assert.match(dom.container.innerHTML, /feTurbulence/)
  assert.match(dom.container.innerHTML, /feSpecularLighting/)
  assert.match(dom.container.innerHTML, /feDisplacementMap/)
  assert.match(dom.container.innerHTML, /linearGradient/)
  assert.match(dom.container.innerHTML, /data-lm-node/)
  assert.doesNotMatch(dom.container.innerHTML, /<style/)
  // Pointer, pause/resume and disposal are all safe without a GPU.
  handle.setPointer(20, 30, true)
  handle.setNodeState(0, true, true)
  assert.match(dom.container.innerHTML, /opacity="0.22"/)
  handle.setNodeState(0, false, false)
  handle.pause()
  assert.equal(handle.diagnostics().paused, true)
  handle.resume()
  assert.equal(handle.diagnostics().paused, false)
  handle.dispose()
  assert.equal(dom.container.innerHTML, '')
})

test('SVG fallback drops animation under reduced motion', () => {
  const api = loadRuntime()
  const markup = api.buildFallbackSvg(nodes, METAL_DEFAULTS, null, {
    width: 320,
    height: 180,
    reducedMotion: true
  })
  assert.ok(!markup.includes('<animate'), 'no ambient animation')
  assert.match(markup, /feDistantLight/)
})

test('normalises configuration and material colours', () => {
  const api = loadRuntime()
  const config = api.normalizeConfig({
    component: 'icon',
    material: 'aurora-metal',
    surface: 'full',
    motion: 'wave',
    reflectionStrength: 4,
    roughness: -2,
    edgeThickness: 99
  })
  assert.equal(config.component, 'icon')
  assert.equal(config.material, 'aurora-metal')
  assert.equal(config.surface, 'full')
  assert.equal(config.motion, 'wave')
  assert.equal(config.reflectionStrength, 1)
  assert.equal(config.roughness, 0)
  assert.equal(config.edgeThickness, 8)

  const material = api.normalizeMaterial({ base: '#ff0000', roughness: 9 })
  assert.equal(material.base.join(','), '1,0,0,1')
  assert.equal(material.roughness, 1)
})

test('normalizeMaterial is idempotent so an update cannot reset the material', () => {
  const api = loadRuntime()
  const once = api.normalizeMaterial({
    id: 'liquid-gold',
    base: '#f2cf7a',
    deep: '#6b4a12',
    tintA: '#ffe9a8',
    tintB: '#ffb347',
    highlight: '#fff8df',
    roughness: 0.24,
    dispersion: 0.22
  })
  const twice = api.normalizeMaterial(once)
  assert.equal(twice.id, 'liquid-gold')
  for (const key of ['base', 'deep', 'tintA', 'tintB', 'highlight']) {
    assert.deepEqual(twice[key], once[key], `${key} survives a round trip`)
  }
  assert.equal(twice.roughness, 0.24)
  assert.equal(twice.dispersion, 0.22)
})

test('SVG fallback respects the deform switch when scaling displacement', () => {
  const api = loadRuntime()
  const options = { width: 320, height: 180 }
  const on = api.buildFallbackSvg(
    nodes,
    { ...METAL_DEFAULTS, deform: true, deformStrength: 0.9 },
    null,
    options
  )
  const off = api.buildFallbackSvg(
    nodes,
    { ...METAL_DEFAULTS, deform: false, deformStrength: 0.9 },
    null,
    options
  )
  assert.match(on, /feDisplacementMap[^>]*scale="11\.00"/)
  assert.match(off, /feDisplacementMap[^>]*scale="2\.00"/)
})

function loadRuntimeWith(sandbox) {
  sandbox.window = sandbox
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(runtime, sandbox)
  return sandbox.OrcaLiquidMetal
}

function makeGl() {
  const gl = {
    VERTEX_SHADER: 1,
    FRAGMENT_SHADER: 2,
    COMPILE_STATUS: 3,
    LINK_STATUS: 4,
    ARRAY_BUFFER: 5,
    STATIC_DRAW: 6,
    FLOAT: 7,
    TRIANGLES: 8,
    TEXTURE_2D: 9,
    TEXTURE_MIN_FILTER: 10,
    TEXTURE_MAG_FILTER: 11,
    LINEAR: 12,
    TEXTURE_WRAP_S: 13,
    TEXTURE_WRAP_T: 14,
    CLAMP_TO_EDGE: 15,
    RGBA: 16,
    UNSIGNED_BYTE: 17,
    TEXTURE0: 18,
    BLEND: 19,
    ONE: 20,
    ONE_MINUS_SRC_ALPHA: 21,
    COLOR_BUFFER_BIT: 22,
    DEPTH_TEST: 23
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
    'uniform1f',
    'uniform2f',
    'uniform4fv',
    'uniform1fv',
    'viewport',
    'disable',
    'enable',
    'blendFunc',
    'clearColor',
    'clear',
    'drawArrays',
    'shaderSource',
    'compileShader',
    'attachShader',
    'linkProgram',
    'deleteShader',
    'deleteTexture',
    'deleteBuffer',
    'deleteVertexArray',
    'deleteProgram'
  ]) {
    gl[name] = () => {}
  }
  gl.createBuffer = () => ({})
  gl.createVertexArray = () => ({})
  gl.createTexture = () => ({})
  gl.getAttribLocation = () => 0
  gl.getUniformLocation = () => ({})
  gl.createShader = () => ({})
  gl.getShaderParameter = () => true
  gl.getShaderInfoLog = () => ''
  gl.createProgram = () => ({})
  gl.getProgramParameter = () => true
  gl.getProgramInfoLog = () => ''
  gl.getExtension = () => null
  return gl
}

function makeRafQueue() {
  let nextId = 1
  const queue = new Map()
  return {
    requestAnimationFrame(callback) {
      const id = nextId
      nextId += 1
      queue.set(id, callback)
      return id
    },
    cancelAnimationFrame(id) {
      queue.delete(id)
    },
    pending() {
      return queue.size
    },
    flush(now) {
      const callbacks = [...queue.values()]
      queue.clear()
      for (const callback of callbacks) callback(now)
    }
  }
}

function makeGlSandbox(raf) {
  const maskContext = {
    setTransform() {},
    clearRect() {},
    scale() {},
    fillText() {},
    save() {},
    translate() {},
    fill() {},
    restore() {},
    beginPath() {},
    arc() {}
  }
  const gl = makeGl()
  return {
    document: {
      hidden: false,
      createElement(tag) {
        if (tag !== 'canvas') return { style: {} }
        return {
          width: 0,
          height: 0,
          getContext: (kind) => (kind === '2d' ? maskContext : null)
        }
      },
      addEventListener() {},
      removeEventListener() {}
    },
    devicePixelRatio: 1,
    requestAnimationFrame: raf.requestAnimationFrame,
    cancelAnimationFrame: raf.cancelAnimationFrame,
    __gl: gl
  }
}

function makeGlCanvas(gl) {
  return {
    width: 0,
    height: 0,
    getContext: (kind) => (kind === 'webgl2' ? gl : null),
    getBoundingClientRect: () => ({ width: 320, height: 180 }),
    addEventListener() {},
    removeEventListener() {}
  }
}

test('the WebGL loop stops when idle and never queues a second rAF', () => {
  const circle = [{ id: 'circle', kind: 'circle', rect: { x: 10, y: 10, w: 40, h: 40 }, radius: 20 }]

  // Animating motion: a setNodes call from inside onBeforeFrame must not
  // schedule an extra frame on top of the one the loop itself schedules.
  const raf = makeRafQueue()
  const sandbox = makeGlSandbox(raf)
  const api = loadRuntimeWith(sandbox)
  let handle = null
  let moved = false
  handle = api.create({
    canvas: makeGlCanvas(sandbox.__gl),
    nodes: circle,
    config: { ...api.DEFAULTS, motion: 'flow' },
    material: api.MATERIALS[0],
    onBeforeFrame() {
      if (moved) return
      moved = true
      handle.setNodes([
        ...circle,
        { id: 'second', kind: 'circle', rect: { x: 60, y: 10, w: 40, h: 40 }, radius: 20 }
      ])
    }
  })
  assert.equal(raf.pending(), 1, 'create schedules exactly one frame')
  raf.flush(16)
  assert.equal(handle.diagnostics().frames, 1)
  assert.equal(raf.pending(), 1, 'one frame queued, not two')
  handle.dispose()
  assert.equal(raf.pending(), 0)

  // Static motion: draw the dirty frame, then park the loop until an event.
  const idleRaf = makeRafQueue()
  const idleSandbox = makeGlSandbox(idleRaf)
  const idleApi = loadRuntimeWith(idleSandbox)
  const idle = idleApi.create({
    canvas: makeGlCanvas(idleSandbox.__gl),
    nodes: circle,
    config: { ...idleApi.DEFAULTS, motion: 'static' },
    material: idleApi.MATERIALS[0]
  })
  assert.equal(idleRaf.pending(), 1)
  idleRaf.flush(16)
  assert.equal(idle.diagnostics().frames, 1)
  assert.equal(idleRaf.pending(), 0, 'static motion parks the loop')
  idle.setPointer(20, 20, true)
  assert.equal(idleRaf.pending(), 1, 'pointer movement wakes it')
  let frames = 0
  let stamp = 32
  while (idleRaf.pending() && frames < 200) {
    idleRaf.flush(stamp)
    stamp += 16
    frames += 1
  }
  assert.equal(idleRaf.pending(), 0, 'the eased pointer settles and parks the loop')
  assert.ok(frames > 1, 'pointer easing keeps the loop alive until it converges')
  idle.dispose()
})

function makeAttachSandbox() {
  function makeElement(tag) {
    return {
      tagName: tag,
      className: '',
      style: {},
      innerHTML: '',
      firstElementChild: null,
      children: [],
      parentNode: null,
      isConnected: true,
      setAttribute() {},
      removeAttribute() {},
      appendChild(child) {
        this.children.push(child)
        child.parentNode = this
        return child
      },
      remove() {
        this.isConnected = false
        if (!this.parentNode) return
        const index = this.parentNode.children.indexOf(this)
        if (index >= 0) this.parentNode.children.splice(index, 1)
      },
      querySelector: () => null,
      getBoundingClientRect: () => ({ left: 100, top: 100, width: 32, height: 32 }),
      addEventListener() {},
      removeEventListener() {},
      matches: () => false,
      contains: () => false
    }
  }
  const body = makeElement('body')
  const button = makeElement('button')
  const doc = {
    hidden: false,
    body,
    documentElement: makeElement('html'),
    activeElement: null,
    createElement(tag) {
      const element = makeElement(tag)
      if (tag === 'canvas') element.getContext = () => null
      return element
    },
    querySelector: () => null,
    querySelectorAll(selector) {
      const text = String(selector)
      if (text.includes('composer-primary')) return [button]
      if (text.includes('orca-liquid-metal-host')) {
        return body.children.filter((child) => child.className === 'orca-liquid-metal-host')
      }
      return []
    },
    addEventListener() {},
    removeEventListener() {}
  }
  return {
    body,
    sandbox: {
      document: doc,
      getComputedStyle: () => ({ getPropertyValue: () => '' }),
      setTimeout: () => 0,
      clearTimeout: () => {},
      addEventListener() {},
      removeEventListener() {},
      matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
      devicePixelRatio: 1
    }
  }
}

test('attachOrca re-applies trigger gating when the config is updated', () => {
  const { sandbox, body } = makeAttachSandbox()
  const api = loadRuntimeWith(sandbox)
  const controller = api.attachOrca({ config: { ...api.DEFAULTS, trigger: 'always' } })
  assert.ok(controller)
  const host = body.children.find((child) => child.className === 'orca-liquid-metal-host')
  assert.ok(host, 'the overlay host is mounted')
  assert.equal(host.style.opacity, '1')

  // A re-injection with "content" and an empty editor must hide the overlay.
  controller.update({ ...api.DEFAULTS, trigger: 'content' })
  assert.equal(host.style.opacity, '0')
  assert.equal(controller.diagnostics().active, false)

  controller.update({ ...api.DEFAULTS, trigger: 'always' })
  assert.equal(host.style.opacity, '1')
  assert.equal(controller.diagnostics().active, true)

  // Re-injecting with the effect disabled must dispose the existing host.
  assert.equal(api.attachOrca({ config: { ...api.DEFAULTS, enabled: false } }), null)
  assert.equal(body.children.length, 0)
  assert.equal(sandbox.__orcaLiquidMetal, undefined)
})




test('injector embeds the runtime and attaches/removes the composer ring', () => {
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
  assert.match(source, /OrcaLiquidMetal/)
  assert.match(source, /attachOrca/)
  assert.match(source, /button\[data-variant="composer-primary"\]\[data-size="icon-round"\]/)
  assert.match(source, /powertools-metal/)

  const removed = buildSource({ ...base, metal: { ...base.metal, enabled: false } })
  assert.match(removed, /removeOrca/)
  assert.ok(!removed.includes('attachOrca'))
})

test('panel exposes the metal tab, capsules and preview contract', () => {
  assert.match(html, /id="tab-metal"[^>]*data-tab="metal"/)
  assert.match(html, /id="view-metal"/)
  assert.match(html, /<script src="liquid-metal\.js"><\/script>/)
  assert.match(html, /<script src="metal-preview\.js"><\/script>/)
  assert.match(html, /const TABS = DATA_TABS\.concat\(GUARD_TABS, \['metal', 'settings', 'about'\]\)/)

  const count = (pattern) => (html.match(pattern) ?? []).length
  assert.equal(count(/data-metal-component="/g), 5)
  assert.equal(count(/data-metal-material="/g), 8)
  assert.equal(count(/data-metal-surface="/g), 3)
  assert.equal(count(/data-metal-light="/g), 4)
  assert.equal(count(/data-metal-deform="/g), 2)
  assert.equal(count(/data-metal-motion="/g), 4)
  assert.equal(count(/data-metal-trigger="/g), 4)
  assert.equal(count(/data-metal-param="[a-zA-Z]/g), 10)
  assert.equal(count(/data-i18n-aria="metalParam/g), 20)

  assert.match(html, /id="metalPause"/)
  assert.match(html, /id="metalReset"/)
  assert.match(html, /id="metalStatus"/)
  assert.match(html, /id="metalEnabled"/)
  assert.match(html, /patchMetal\(\{ enabled:/)
  assert.match(html, /stateData\.metalParams/)
  assert.match(html, /ensureMetalPreview\(\)/)
  assert.match(html, /state\.metalHandle\?\.pause\(\)/)
  assert.match(html, /patchMetal\(\{ material:/)
  assert.match(html, /metal: null/)
  assert.match(html, /metal: \{ enabled: false \}/)
})

test('preview adapter owns the stage and exposes a disposable handle', () => {
  assert.ok(!/^\s*(?:import|export)\s/m.test(preview), 'classic script')
  assert.match(preview, /root\.OrcaMetalPreview = \{/)
  assert.match(preview, /mount: mount/)
  for (const token of ['stage', 'layout', 'setPointer', 'setNodeState', 'onPointerDown', 'dispose', 'diagnostics']) {
    assert.ok(preview.includes(token), `preview uses ${token}`)
  }
  for (const kind of ['plain', 'circle', 'text', 'button', 'badge', 'icon']) {
    assert.ok(preview.includes(`'${kind}'`), `preview renders ${kind}`)
  }
})

test('metal styles define the dark stage, capsules and reduced motion', () => {
  for (const name of [
    'metal-layout',
    'metal-preview-panel',
    'metal-stage',
    'metal-canvas',
    'metal-fallback',
    'metal-label',
    'metal-chip',
    'metal-chip__dot',
    'metal-params',
    'metal-field'
  ]) {
    assert.match(css, new RegExp(`\\.${name}\\b`), `CSS defines .${name}`)
  }
  assert.match(css, /\.metal-field\[hidden\]\s*\{\s*display:\s*none/)
  assert.match(css, /\.metal-chip\[aria-pressed="true"\]/)
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))
  assert.match(reduced, /\.metal-stage/)
})
