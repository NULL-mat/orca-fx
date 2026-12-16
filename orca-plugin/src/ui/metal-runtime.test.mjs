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
  assert.match(html, /const TABS = EFFECTS_TABS\.concat\(DATA_TABS, GUARD_TABS, \['settings', 'about'\]\)/)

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
