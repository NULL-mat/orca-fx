// Runtime and panel contract for the liquid metal system. The WebGL engine
// is a classic script, so the test evaluates it in a VM with a fake canvas:
// this covers shader/technique presence, the SVG fallback, disposal and the
// parameter clamps without a real GPU.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { JSDOM } from 'jsdom'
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
  // Border text/icons use a mask erosion so the edge slider produces an
  // actual outline instead of being identical to "full".
  assert.match(fragment, /float glyphEdge = 0\.0;/)
  assert.match(fragment, /glyphEdge = clamp\(alphaMask - eroded, 0\.0, 1\.0\);/)
  assert.match(fragment, /uSurface == 0 \? glyphEdge : 1\.0/)
  // The roughness slider is authoritative; the old material floor made its
  // lower half inert.
  assert.doesNotMatch(runtime, /material\.roughness \* 0\.5/)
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

test('SVG fallback honours reflection, cursor and neighbour switches', () => {
  const api = loadRuntime()
  const options = { width: 320, height: 180 }
  const on = api.buildFallbackSvg(nodes, { ...METAL_DEFAULTS, reflection: true }, null, options)
  const off = api.buildFallbackSvg(nodes, { ...METAL_DEFAULTS, reflection: false }, null, options)
  assert.match(on, /url\(#[^"]+-grad\)/, 'reflection on uses the gradient')
  assert.doesNotMatch(
    off,
    /url\(#[^"]+-grad\)/,
    'reflection off uses the flat deep tone'
  )
  assert.match(off, /#46525f/, 'the deep tone is still rendered')

  const noNeighbour = api.buildFallbackSvg(
    nodes,
    { ...METAL_DEFAULTS, neighborReflection: false },
    null,
    options
  )
  assert.match(on, /fill="url\(#[^"]+-neighbour\)"/, 'neighbour reflection paints a tint')
  assert.doesNotMatch(
    noNeighbour,
    /fill="url\(#[^"]+-neighbour\)"/,
    'turning neighbour reflection off removes the tint'
  )

  const dom = fakeDom()
  const handle = api.create({
    canvas: dom.canvas,
    fallbackContainer: dom.container,
    nodes,
    config: { ...METAL_DEFAULTS, cursorReflection: false }
  })
  assert.equal(handle.mode, 'fallback')
  handle.setPointer(20, 30, true)
  assert.doesNotMatch(
    dom.container.innerHTML,
    /class="lm-pointer"[^>]*opacity="0\.85"/,
    'cursor reflection off keeps the pointer dot hidden'
  )
  handle.dispose()
})

test('SVG fallback outlines glyphs for the border surface', () => {
  const api = loadRuntime()
  const options = { width: 320, height: 180 }
  const glyphs = [
    ...nodes,
    {
      id: 'icon',
      kind: 'icon',
      rect: { x: 160, y: 90, w: 38, h: 38 },
      radius: 10,
      path: 'M12 2l2.2 6.2L21 10l-5.4 3.6L17.8 21 12 17.2 6.2 21l2.2-7.4L3 10l6.8-1.8z'
    }
  ]
  const border = api.buildFallbackSvg(
    glyphs,
    { ...METAL_DEFAULTS, surface: 'border' },
    null,
    options
  )
  const full = api.buildFallbackSvg(
    glyphs,
    { ...METAL_DEFAULTS, surface: 'full' },
    null,
    options
  )
  assert.match(border, /<text[^>]*fill="none"[^>]*stroke=/, 'text border is stroked')
  assert.match(border, /<path[^>]*fill="none"[^>]*stroke=/, 'icon border is stroked')
  assert.doesNotMatch(full, /<text[^>]*fill="none"/, 'full text is filled')
  assert.doesNotMatch(full, /<path[^>]*fill="none"/, 'full icon is filled')
})

test('theme tone deepens light metal on light backgrounds', () => {
  const api = loadRuntime()
  const deep = [0.27, 0.32, 0.37, 1]
  assert.deepEqual(api.themedDeep(deep, 'dark'), deep)
  const light = api.themedDeep(deep, 'light')
  const luminance = (color) => 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2]
  assert.ok(luminance(light) < luminance(deep), 'light theme uses a deeper crevice tone')
})

test('roughness from the config reaches the shader without a material floor', () => {
  const raf = makeRafQueue()
  const gl = makeGl()
  const uniforms = {}
  gl.getUniformLocation = (program, name) => name
  gl.uniform1f = (location, value) => {
    uniforms[location] = value
  }
  const sandbox = makeGlSandbox(raf, gl)
  const api = loadRuntimeWith(sandbox)
  const handle = api.create({
    canvas: makeGlCanvas(gl),
    nodes,
    config: { ...api.DEFAULTS, roughness: 0.2 },
    // Brushed metal's recommended roughness is 0.72; the old renderer floored
    // the slider at 0.36, so the lower half of the control did nothing.
    material: { ...api.MATERIALS[6], roughness: 0.72 }
  })
  handle.render()
  assert.equal(uniforms.uRoughness, 0.2, 'the slider value is authoritative')
  handle.dispose()
  assert.equal(raf.pending(), 0)
})

function makeEventCanvas(gl) {
  const listeners = new Map()
  return {
    width: 0,
    height: 0,
    getContext: (kind) => (kind === 'webgl2' ? gl : null),
    getBoundingClientRect: () => ({ width: 320, height: 180 }),
    addEventListener(type, listener) {
      listeners.set(type, listener)
    },
    removeEventListener(type) {
      listeners.delete(type)
    },
    dispatch(type, event) {
      const listener = listeners.get(type)
      if (listener) listener(event)
    }
  }
}

test('context restore recreates the program, buffers and uniform locations', () => {
  const raf = makeRafQueue()
  let programs = 0
  let lookups = 0
  const gl = makeGl()
  gl.createProgram = () => {
    programs += 1
    return { id: programs }
  }
  gl.getUniformLocation = () => {
    lookups += 1
    return {}
  }
  const sandbox = makeGlSandbox(raf, gl)
  const api = loadRuntimeWith(sandbox)
  const canvas = makeEventCanvas(gl)
  const handle = api.create({
    canvas,
    nodes,
    config: { ...api.DEFAULTS, motion: 'static' },
    material: api.MATERIALS[0]
  })
  assert.equal(programs, 1)
  const initialLookups = lookups
  assert.equal(handle.diagnostics().frames, 0)

  canvas.dispatch('webglcontextlost', { preventDefault() {} })
  canvas.dispatch('webglcontextrestored', {})
  // A real restore rebuilds the GL objects before the next frame.
  assert.equal(programs, 2, 'the program is recreated')
  assert.equal(lookups, initialLookups * 2, 'uniform locations are fetched again')
  raf.flush(16)
  assert.equal(handle.diagnostics().frames, 1, 'the restored context draws')
  handle.dispose()
})

test('a repeated shader failure releases the WebGL context before fallback', () => {
  const raf = makeRafQueue()
  let compiles = 0
  let lost = false
  const gl = makeGl()
  gl.getShaderParameter = () => false
  gl.getShaderInfoLog = () => 'compile failed'
  gl.getExtension = (name) => (name === 'WEBGL_lose_context' ? { loseContext: () => (lost = true) } : null)
  const originalCompile = gl.compileShader
  gl.compileShader = (shader) => {
    compiles += 1
    originalCompile(shader)
  }
  const sandbox = makeGlSandbox(raf, gl)
  const api = loadRuntimeWith(sandbox)
  const canvas = makeGlCanvas(gl)
  const handle = api.create({
    canvas,
    fallbackContainer: { innerHTML: '', firstElementChild: null, getBoundingClientRect: () => ({ width: 320, height: 180 }), querySelector: () => null },
    nodes,
    config: api.DEFAULTS,
    material: api.MATERIALS[0]
  })
  assert.equal(handle.mode, 'fallback')
  assert.ok(compiles >= 2, 'the shader build is retried once before falling back')
  assert.equal(lost, true, 'the unused WebGL context is released')
  handle.dispose()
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

function makeGlSandbox(raf, gl = makeGl()) {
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

test('panel exposes the metal card and inline detail contract', () => {
  assert.match(html, /data-effect-card="metal"/)
  assert.match(html, /data-effect-detail="metal"/)
  assert.match(html, /id="effectDetail"/)
  assert.match(html, /id="effectDetailBody"/)
  assert.match(html, /<script src="liquid-metal\.js"><\/script>/)
  assert.match(html, /<script src="metal-preview\.js"><\/script>/)
  assert.match(html, /const TABS = EFFECTS_TABS\.concat\(DATA_TABS, GUARD_TABS, \['about'\]\)/)

  const count = (pattern) => (html.match(pattern) ?? []).length
  // The component-type chips and their preview attribute are gone; the
  // preview always draws the default circle button.
  assert.equal(count(/data-metal-component="/g), 0)
  assert.equal(count(/data-i18n="metalComponent/g), 0)
  // Material chips are generated from the worker's `metalMaterials` table so
  // the panel does not carry a second copy of the ids, labels or gradients.
  assert.equal(count(/data-metal-material="/g), 0)
  assert.match(html, /id="metalMaterialChips"/)
  assert.match(html, /function renderMetalMaterialChips\(\)/)
  assert.match(html, /state\.ui\?\.metalMaterials/)
  assert.match(html, /material\.labelKey/)
  assert.match(html, /material\.swatch/)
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
  assert.match(html, /function openEffectDetail\(/)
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
  for (const kind of ['plain', 'circle']) {
    assert.ok(preview.includes(`'${kind}'`), `preview renders ${kind}`)
  }
  assert.ok(!preview.includes('data-metal-component'), 'no component diagnostic attribute')
  assert.ok(!preview.includes("component === 'text'"), 'no selectable component branches')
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
  // Real composer button scale: a compact 112–132px stage, not the old
  // 180–240px ball.
  assert.match(css, /\.metal-stage\s*\{[^}]*height:\s*clamp\(112px,\s*16vh,\s*132px\)/)
  assert.doesNotMatch(css, /height:\s*clamp\(180px,\s*30vh,\s*240px\)/)
  // The preview arrow keeps the real 16px icon size.
  assert.match(
    css,
    /\.metal-label\[data-metal-label="circle"\]\s+svg\s*\{[^}]*max-width:\s*16px/
  )
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))
  assert.match(reduced, /\.metal-stage/)
})

// ---- focused preview ------------------------------------------------------
//
// metal-preview.js is a classic script, so it is loaded into a jsdom window
// with a recording stand-in for the shared engine. That keeps the check on
// the preview adapter itself (which nodes it hands the engine) without needing
// WebGL, and fails if a selectable component type or the old "all five types
// at once" layout ever returns.

function loadPreview(win) {
  const source =
    preview +
    '\n;return (typeof window !== "undefined" ? window : globalThis).OrcaMetalPreview'
  const factory = new Function('window', 'document', 'getComputedStyle', source)
  return factory(win, win.document, win.getComputedStyle.bind(win))
}

function focusedPreview(component, viewport) {
  const size = viewport || { width: 360, height: 132 }
  const dom = new JSDOM(
    '<!doctype html><html><body><div id="metalStage" class="metal-stage">' +
      '<div class="metal-stage__labels">' +
      '<span class="metal-label" data-metal-label="circle"></span>' +
      '<span class="metal-label" data-metal-label="neighbor"></span>' +
      '</div></div></body></html>'
  )
  const win = dom.window
  const stage = win.document.getElementById('metalStage')
  // Matches the compact stage in the panel: 112–132px tall on desktop.
  stage.getBoundingClientRect = () => ({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: size.width,
    bottom: size.height,
    width: size.width,
    height: size.height
  })
  const registered = []
  const add = stage.addEventListener.bind(stage)
  stage.addEventListener = (type, listener, options) => {
    registered.push(type)
    add(type, listener, options)
  }
  const engineCalls = []
  win.OrcaLiquidMetal = {
    create(options) {
      const call = { nodes: options.nodes, config: options.config, updates: [] }
      engineCalls.push(call)
      return {
        mode: 'fallback',
        setNodes(nodes) {
          call.nodes = nodes
          call.updates.push(nodes)
        },
        setConfig(config) {
          call.config = config
        },
        setActive() {},
        setReducedMotion() {},
        setPointer() {},
        setNodeState() {},
        render() {},
        pause() {},
        resume() {},
        dispose() {},
        diagnostics() {
          return {
            version: 1,
            engine: 'liquid-metal',
            mode: 'fallback',
            contexts: 0,
            nodes: call.nodes.length
          }
        }
      }
    }
  }
  const handle = loadPreview(win).mount({
    stage,
    config: { ...METAL_DEFAULTS, component },
    materials: [],
    reducedMotion: false
  })
  return { dom, win, stage, handle, engineCalls, registered }
}

function nodeSignature(node) {
  return [
    node.kind,
    Math.round(node.rect.x),
    Math.round(node.rect.y),
    Math.round(node.rect.w),
    Math.round(node.rect.h)
  ].join(':')
}

test('preview always draws the fixed circle subject at the real button size', () => {
  const savedComponents = ['circle', 'text', 'button', 'badge', 'icon', 'unknown']
  const signatures = new Set()
  for (const component of savedComponents) {
    const { handle, engineCalls, stage } = focusedPreview(component)
    assert.equal(engineCalls.length, 1, 'one engine per mount')
    const nodes = engineCalls[0].nodes
    assert.equal(nodes.length, 2, `${component}: subject plus neighbour only`)
    const kinds = nodes.map((node) => node.kind).sort()
    assert.deepEqual(kinds, ['circle', 'plain'], `${component}: saved type is ignored`)
    const primary = nodes.find((node) => node.selected)
    assert.ok(primary, `${component}: circle subject is selected`)
    assert.equal(primary.kind, 'circle')
    const neighbour = nodes.find((node) => node.kind === 'plain')
    assert.equal(neighbour.selected, false)
    // The real composer send/stop button is 32×32 CSS px on desktop.
    assert.equal(Math.round(primary.rect.w), 32, `${component}: subject matches the real button`)
    assert.equal(Math.round(primary.rect.h), 32, `${component}: subject matches the real button`)
    assert.ok(primary.rect.h <= 32, `${component}: subject never exceeds the real button`)
    assert.ok(primary.rect.y >= 0, `${component}: subject starts inside the stage`)
    assert.ok(
      Math.abs(primary.rect.x + primary.rect.w / 2 - 180) < 1,
      `${component}: subject is horizontally centred`
    )
    // Neighbour sits below the subject and above the hint line, and the
    // compact stage leaves no large empty gap above the pair.
    assert.ok(neighbour.rect.y >= primary.rect.y + primary.rect.h, 'neighbour is below')
    assert.ok(neighbour.rect.y + neighbour.rect.h <= 132, 'neighbour stays in the stage')
    assert.ok(neighbour.rect.h >= 26, 'neighbour card is visible')
    assert.ok(
      primary.rect.y <= 32,
      `${component}: subject sits near the top of the compact stage`
    )
    signatures.add(nodeSignature(primary))
    assert.equal(stage.hasAttribute('data-metal-component'), false)
    handle.dispose()
  }
  assert.equal(signatures.size, 1, 'every saved component type has identical geometry')
})

test('preview clamps the subject on a short stage and never exceeds the real size', () => {
  const { handle, engineCalls, stage } = focusedPreview('circle', { width: 220, height: 96 })
  const nodes = engineCalls[0].nodes
  const primary = nodes.find((node) => node.selected)
  const neighbour = nodes.find((node) => node.kind === 'plain')
  assert.ok(primary.rect.w >= 24 && primary.rect.w <= 32, 'clamped, never larger than real')
  assert.equal(Math.round(primary.rect.w), Math.round(primary.rect.h), 'subject stays a circle')
  assert.ok(neighbour.rect.y >= primary.rect.y + primary.rect.h, 'neighbour stays below')
  assert.ok(neighbour.rect.y + neighbour.rect.h <= 96, 'neighbour fits the short stage')
  assert.equal(stage.hasAttribute('data-metal-component'), false)
  handle.dispose()
})

test('saved metal.component values never change the preview through update()', () => {
  const { handle, engineCalls, stage, win } = focusedPreview('circle')
  assert.deepEqual(engineCalls[0].nodes.map((node) => node.kind), ['circle', 'plain'])
  const labels = (id) => win.document.querySelector(`[data-metal-label="${id}"]`)
  assert.equal(labels('circle').hidden, false)
  assert.equal(labels('neighbor').hidden, false)
  assert.equal(labels('button'), null, 'no stale component label in the markup')

  handle.update({ ...METAL_DEFAULTS, component: 'text', material: 'liquid-gold' })
  assert.deepEqual(engineCalls[0].nodes.map((node) => node.kind), ['circle', 'plain'])
  assert.equal(engineCalls[0].nodes[0].selected, true, 'the circle stays the subject')
  assert.equal(engineCalls[0].nodes[0].id, 'circle')
  assert.equal(engineCalls[0].config.material, 'liquid-gold', 'other config still reaches the engine')
  assert.equal(stage.hasAttribute('data-metal-component'), false)
  assert.equal(labels('circle').hidden, false)
  assert.equal(labels('neighbor').hidden, false)

  handle.update({ ...METAL_DEFAULTS, component: 'icon' })
  assert.deepEqual(engineCalls[0].nodes.map((node) => node.kind), ['circle', 'plain'])
  assert.equal(labels('neighbor').hidden, false)
  handle.dispose()
})

test('focused preview stays idempotent across repeated config renders', () => {
  const { handle, stage, engineCalls, registered } = focusedPreview('circle')
  const listenerCount = registered.length
  for (let index = 0; index < 6; index += 1) {
    handle.update({ ...METAL_DEFAULTS, component: index % 2 ? 'text' : 'circle' })
  }
  assert.equal(engineCalls.length, 1, 'no second engine/WebGL context')
  assert.equal(stage.querySelectorAll('canvas').length, 1, 'one canvas')
  assert.equal(stage.querySelectorAll('.metal-fallback').length, 1, 'one fallback host')
  assert.equal(registered.length, listenerCount, 'no duplicate pointer listeners')
  assert.equal(stage.querySelectorAll('[data-metal-label]').length, 2, 'labels are not cloned')
  handle.dispose()
})

test('metal card stacks preview above controls at every width', () => {
  // Match the standalone rule, not `.effect-detail__metal .metal-layout`.
  const start = css.search(/^\.metal-layout\s*\{/m)
  assert.ok(start > -1, 'CSS defines the metal layout')
  const rule = css.slice(start, css.indexOf('}', start))
  assert.match(rule, /grid-template-columns:\s*minmax\(0,\s*1fr\)/)
  assert.doesNotMatch(css, /grid-template-columns:\s*minmax\(0,\s*1\.25fr\)/)
  assert.doesNotMatch(css, /@media \(min-width: 640px\)\s*\{[^}]*\.metal-layout/)
  // DOM order matches visual order: preview section, then config controls.
  const previewAt = html.indexOf('class="metal-preview-panel"')
  const configAt = html.indexOf('class="metal-config-panel"')
  assert.ok(previewAt > -1 && configAt > previewAt)
  assert.match(html, /class="metal-layout">\s*<section class="metal-preview-panel">/)
})
