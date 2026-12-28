// Ambient FX contract, engine and lifecycle. The canvas engine is a classic
// script, so these tests evaluate it in a VM for the pure model/paint layer and
// in jsdom for the browser controller. No real Orca process is involved.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import vm from 'node:vm'
import { JSDOM } from 'jsdom'
import {
  AMBIENT_DEFAULTS,
  AMBIENT_EFFECTS,
  AMBIENT_PARAM_KEYS,
  migrateAmbientFromFrostSnow,
  sanitizeAmbientPatch
} from './ambient-fx.ts'
import { readUiConfig, writeUiConfig } from './config.ts'
import {
  ambientFxEnabled,
  ambientUiSettings,
  buildAmbientDisposeSource,
  buildAmbientPulseSource,
  buildAmbientSource
} from '../../tools/ambient-fx-runtime.mjs'
import { buildSource } from '../../tools/ui-inject.mjs'

const runtime = readFileSync(
  new URL('../../panels/dashboard/ambient-fx.js', import.meta.url),
  'utf8'
)
const previewSource = readFileSync(
  new URL('../../panels/dashboard/ambient-preview.js', import.meta.url),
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

const BASE_MATH = {
  Math,
  JSON,
  Array,
  Object,
  Number,
  String,
  Boolean,
  Set,
  Map,
  isFinite,
  parseFloat,
  parseInt,
  console
}

function loadEngine() {
  const sandbox = { ...BASE_MATH }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(runtime, sandbox)
  return sandbox.OrcaAmbientFX
}

function fakeContext() {
  const calls = {}
  const gradient = { addColorStop() {} }
  const ctx = new Proxy(
    {},
    {
      get(target, prop) {
        if (prop in target) return target[prop]
        if (prop === 'createRadialGradient' || prop === 'createLinearGradient') {
          return () => {
            calls[prop] = (calls[prop] || 0) + 1
            return gradient
          }
        }
        if (prop === 'measureText') return () => ({ width: 8 })
        return (...args) => {
          calls[prop] = (calls[prop] || 0) + 1
          return args
        }
      },
      set(target, prop, value) {
        target[prop] = value
        return true
      }
    }
  )
  return { ctx, calls }
}

function geometry(width = 900, height = 360) {
  return {
    width,
    height,
    card: { x: 108, y: 108, w: width - 216, h: 80 },
    radius: 14
  }
}

test('the ambient engine ships eighteen distinct, complete presets', () => {
  const engine = loadEngine()
  assert.equal(engine.version, 3)
  assert.deepEqual(Array.from(engine.EFFECTS), [
    'snow', 'sakura', 'fireflies', 'rain', 'autumn', 'butterfly',
    'stardust', 'embers', 'aurora', 'plasma', 'meteor', 'pixel',
    'digital', 'magnetic', 'shards', 'mist', 'bubbles', 'mercury'
  ])
  assert.deepEqual(Array.from(engine.EFFECTS), [...AMBIENT_EFFECTS])
  assert.deepEqual(
    Array.from(engine.GROUPS, (group) => group.id),
    ['nature', 'energy', 'tech', 'fluid']
  )
  const models = new Set()
  const colors = new Set()
  for (const effect of engine.EFFECTS) {
    const preset = engine.PRESETS[effect]
    assert.ok(preset, `${effect} has a preset`)
    assert.equal(preset.group, engine.EFFECTS.indexOf(effect) < 6 ? 'nature' : preset.group)
    assert.ok(preset.name.length > 0)
    assert.match(preset.color, /^#[0-9a-f]{6}$/)
    models.add(preset.model)
    colors.add(preset.color)
    const params = engine.paramsFor(effect)
    assert.ok(params.length >= 2, `${effect} exposes its own parameters`)
    for (const def of params) {
      assert.ok(AMBIENT_PARAM_KEYS[effect].includes(def.key))
      assert.ok(typeof def.zh === 'string' && typeof def.en === 'string')
      assert.ok(def.def >= 0 && def.def <= 100)
    }
  }
  assert.ok(models.size >= 16, 'effects do not share one dot renderer')
  assert.ok(colors.size >= 16, 'effects keep their own palettes')
})

test('options clamp every numeric control and keep effect parameters scoped', () => {
  const engine = loadEngine()
  const options = engine.normalizeOptions({
    effect: 'nope',
    position: 'diagonal',
    density: 99,
    size: -4,
    speed: 99,
    opacity: 4,
    glow: -2,
    wind: 99,
    extent: 1,
    trigger: 'sometimes',
    fps: 999,
    params: { thickness: 400, bogus: 70 }
  })
  assert.equal(options.effect, 'snow')
  assert.equal(options.position, 'top')
  assert.equal(options.density, 2.5)
  assert.equal(options.size, 0.2)
  assert.equal(options.speed, 3)
  assert.equal(options.opacity, 1)
  assert.equal(options.glow, 0)
  assert.equal(options.wind, 2.5)
  assert.equal(options.extent, 24)
  assert.equal(options.trigger, 'always')
  assert.equal(options.fps, 60)
  assert.equal(options.params.thickness, 100)
  assert.equal(options.params.deposit, engine.paramDefaults('snow').deposit)
  assert.ok(!('bogus' in options.params))
})

test('the UI translator maps shared controls and merges the effect profile', () => {
  const engine = loadEngine()
  const options = engine.optionsFromUi({
    ambientFx: true,
    ambientEffect: 'aurora',
    ambientPlacement: 'around',
    ambientDensity: 80,
    ambientSize: 60,
    ambientSpeed: 40,
    ambientOpacity: 70,
    ambientGlow: 20,
    ambientWind: -50,
    ambientColorMode: 'custom',
    ambientColor: '#abcdef',
    ambientExtent: 140,
    ambientInteraction: false,
    ambientCaretGravity: false,
    ambientAnimated: false,
    ambientTrigger: 'working',
    ambientProfiles: {
      aurora: {
        density: 30,
        size: 45,
        speed: 55,
        opacity: 60,
        glow: 75,
        wind: 25,
        extent: 120,
        params: { bands: 80, wave: 20 }
      }
    }
  })
  assert.equal(options.effect, 'aurora')
  assert.equal(options.position, 'around')
  // Shared flat controls are authoritative over a stale/tuned profile.
  assert.equal(options.density, 1.6)
  assert.equal(options.size, 1.2)
  assert.equal(options.speed, 0.8)
  assert.equal(options.opacity, 0.7)
  assert.equal(options.glow, 0.2)
  assert.equal(options.wind, -1)
  assert.equal(options.extent, 140)
  assert.equal(options.color, '#abcdef')
  assert.equal(options.interaction, false)
  assert.equal(options.caretGravity, false)
  assert.equal(options.animated, false)
  assert.equal(options.trigger, 'working')
  assert.equal(options.params.bands, 80)
  assert.equal(options.params.spread, engine.paramDefaults('aurora').spread)

  // When flat shared keys are absent, the profile still supplies them.
  const profileOnly = engine.optionsFromUi({
    ambientFx: true,
    ambientEffect: 'aurora',
    ambientProfiles: {
      aurora: {
        density: 30,
        size: 45,
        speed: 55,
        opacity: 60,
        glow: 75,
        wind: 25,
        extent: 120,
        params: { bands: 80, wave: 20 }
      }
    }
  })
  assert.equal(profileOnly.density, 0.6)
  assert.equal(profileOnly.size, 0.9)
  assert.equal(profileOnly.speed, 1.1)
  assert.equal(profileOnly.opacity, 0.6)
  assert.equal(profileOnly.glow, 0.75)
  assert.equal(profileOnly.wind, 0.5)
  assert.equal(profileOnly.extent, 120)
  assert.equal(profileOnly.params.bands, 80)
})

test('legacy frostSnow settings migrate into the snow ambient profile', () => {
  const config = migrateAmbientFromFrostSnow(
    {
      frostSnow: true,
      frostSnowCount: 30,
      frostSnowSize: 55,
      frostSnowSpeed: 66,
      frostSnowParticleOpacity: 72,
      frostSnowThickness: 40,
      frostSnowDepositSpeed: 25,
      frostSnowPlacement: 'corners',
      frostSnowTheme: 'custom',
      frostSnowColor: '#AABBCC',
      frostSnowTrigger: 'content'
    },
    { ...AMBIENT_DEFAULTS }
  )
  assert.equal(config.ambientFx, true)
  assert.equal(config.ambientEffect, 'snow')
  assert.equal(config.ambientPlacement, 'around')
  assert.equal(config.ambientDensity, 50)
  assert.equal(config.ambientSize, 55)
  assert.equal(config.ambientSpeed, 66)
  assert.equal(config.ambientOpacity, 72)
  assert.equal(config.ambientExtent, 100)
  assert.equal(config.ambientTrigger, 'content')
  assert.equal(config.ambientColorMode, 'custom')
  assert.equal(config.ambientColor, '#aabbcc')
  assert.equal(config.ambientProfiles.snow.params.thickness, 40)
  assert.equal(config.ambientProfiles.snow.params.deposit, 25)
  // An explicit new config wins; migration is only for older files.
  const modern = migrateAmbientFromFrostSnow(
    { frostSnow: true, ambientFx: false },
    { ...AMBIENT_DEFAULTS }
  )
  assert.equal(modern.ambientFx, false)
})

test('the ambient patch sanitiser keeps unknown profiles out and clamps values', () => {
  const patch = sanitizeAmbientPatch({
    ambientFx: true,
    ambientEffect: 'plasma',
    ambientPlacement: 'right',
    ambientDensity: 999,
    ambientSize: -5,
    ambientWind: -400,
    ambientExtent: 4,
    ambientColor: '#ABCDEF',
    ambientColorMode: 'custom',
    ambientTrigger: 'focus',
    ambientProfiles: {
      plasma: {
        density: 120,
        size: -20,
        speed: 75,
        opacity: 90,
        glow: 110,
        wind: -250,
        extent: 500,
        params: { branch: 66, rate: 80, bogus: 100 }
      },
      snow: 'not-a-profile'
    }
  })
  assert.equal(patch.ambientEffect, 'plasma')
  assert.equal(patch.ambientDensity, 100)
  assert.equal(patch.ambientSize, 0)
  assert.equal(patch.ambientWind, -100)
  assert.equal(patch.ambientExtent, 24)
  assert.equal(patch.ambientColor, '#abcdef')
  assert.equal(patch.ambientColorMode, 'custom')
  assert.equal(patch.ambientProfiles.plasma.density, 100)
  assert.equal(patch.ambientProfiles.plasma.size, 0)
  assert.equal(patch.ambientProfiles.plasma.glow, 100)
  assert.equal(patch.ambientProfiles.plasma.wind, -100)
  assert.equal(patch.ambientProfiles.plasma.extent, 240)
  assert.equal(patch.ambientProfiles.plasma.params.branch, 66)
  assert.equal(patch.ambientProfiles.plasma.params.rate, 80)
  assert.ok(!('bogus' in patch.ambientProfiles.plasma.params))
  assert.equal(patch.ambientProfiles.snow, undefined)
  // Only named keys are touched: a slider save cannot reset the others.
  assert.deepEqual(sanitizeAmbientPatch({ ambientDensity: 20 }), { ambientDensity: 20 })
})

test('configs migrate and round-trip ambient profiles per effect', () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-ambient-config-'))
  try {
    const dir = join(root, 'orca-fx')
    mkdirSync(dir, { recursive: true })
    writeFileSync(
      join(dir, 'ui-config.json'),
      JSON.stringify({
        version: 1,
        frostSnow: true,
        frostSnowCount: 24,
        frostSnowSize: 48,
        frostSnowSpeed: 40,
        frostSnowParticleOpacity: 70,
        frostSnowDepositSpeed: 55,
        frostSnowTrigger: 'working'
      })
    )
    const env = { ORCA_USER_DATA_PATH: root }
    const migrated = readUiConfig(env)
    assert.equal(migrated.ambientFx, true)
    assert.equal(migrated.ambientEffect, 'snow')
    assert.equal(migrated.ambientTrigger, 'working')
    assert.equal(migrated.ambientProfiles.snow.params.deposit, 55)

    const written = writeUiConfig(
      {
        ambientEffect: 'mercury',
        ambientDensity: 62,
        ambientProfiles: {
          mercury: {
            density: 62,
            size: 40,
            speed: 30,
            opacity: 80,
            glow: 55,
            wind: 10,
            extent: 130,
            params: { tension: 70, merge: 35 }
          },
          snow: {
            density: 48,
            size: 51,
            speed: 44,
            opacity: 70,
            glow: 45,
            wind: 0,
            extent: 108,
            params: { thickness: 40, deposit: 55 }
          }
        }
      },
      env
    )
    assert.equal(written.ambientEffect, 'mercury')
    assert.equal(written.ambientDensity, 62)
    assert.equal(written.ambientProfiles.mercury.params.tension, 70)
    assert.equal(written.ambientProfiles.snow.params.deposit, 55)
    const reread = readUiConfig(env)
    assert.equal(reread.ambientProfiles.mercury.params.merge, 35)
    // Legacy values remain in the file rather than being rewritten away.
    const raw = JSON.parse(readFileSync(join(dir, 'ui-config.json'), 'utf8'))
    assert.equal(raw.frostSnow, true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('every effect builds, steps and paints through its own model', () => {
  const engine = loadEngine()
  const seen = new Map()
  for (const effect of engine.EFFECTS) {
    const options = engine.normalizeOptions({
      effect,
      position: 'around',
      density: 0.5,
      size: 1,
      speed: 1,
      opacity: 1,
      extent: 108
    })
    const world = engine.buildWorld(options, geometry())
    for (let step = 0; step < 24; step += 1) engine.stepWorld(world, 0.05, options)
    // Plasma is intentionally intermittent: advance until a discharge exists
    // so the test paints a representative frame rather than an idle gap.
    if (effect === 'plasma') {
      let guard = 0
      while (world.arcs.length === 0 && guard < 300) {
        engine.stepWorld(world, 0.02, options)
        guard += 1
      }
    }
    const { ctx, calls } = fakeContext()
    engine.drawWorld(ctx, world, options, 'dark')
    const drawCount = (calls.fill || 0) + (calls.stroke || 0) + (calls.fillRect || 0) + (calls.ellipse || 0) + (calls.fillText || 0)
    assert.ok(drawCount > 0, `${effect} paints something`)
    seen.set(effect, {
      particles: world.particles.length,
      drawCount,
      models: engine.worldStats(world).models
    })
  }
  // Spatial fields have no particles but still paint continuous geometry.
  assert.equal(seen.get('aurora').particles, 0)
  assert.ok(seen.get('aurora').drawCount > 20)
  assert.equal(seen.get('plasma').particles, 0)
  assert.ok(seen.get('magnetic').particles > 0)
  assert.equal(seen.get('snow').models.snow, seen.get('snow').particles)
  assert.equal(seen.get('mercury').models.mercury, seen.get('mercury').particles)
})

test('motion directions differ by effect instead of one falling field', () => {
  const engine = loadEngine()
  const sample = (effect) => {
    const options = engine.normalizeOptions({ effect, density: 1, extent: 100 })
    const world = engine.buildWorld(options, geometry())
    const start = world.particles.map((p) => (p.free ? [p.x, p.y] : p.z))
    for (let step = 0; step < 6; step += 1) engine.stepWorld(world, 0.1, options)
    return world.particles.map((p, index) =>
      p.free ? Math.hypot(p.x - start[index][0], p.y - start[index][1]) : p.z - start[index]
    )
  }
  const snow = sample('snow')
  const embers = sample('embers')
  const stardust = sample('stardust')
  assert.ok(snow.some((delta) => delta < -2), 'snow approaches the composer edge')
  assert.ok(embers.some((delta) => delta > 2), 'embers rise away from the edge')
  assert.ok(stardust.some((delta) => delta > 1), 'stardust floats upward')
  assert.ok(sample('fireflies').some((delta) => delta > 0), 'fireflies move freely')
})

test('trigger gating reads the real editor, caret and working state', () => {
  const engine = loadEngine()
  const editor = { textContent: 'hello', contains: (node) => node === editor }
  const doc = {
    documentElement: { dataset: { powertoolsAgentWorking: 'off' } },
    activeElement: editor,
    querySelector(selector) {
      if (selector.includes('prompt-editor')) return editor
      if (selector.includes('working')) return null
      return null
    }
  }
  assert.equal(engine.computeActive({ trigger: 'always', density: 1 }, doc), true)
  assert.equal(engine.computeActive({ trigger: 'content', density: 1 }, doc), true)
  editor.textContent = '   '
  assert.equal(engine.computeActive({ trigger: 'content', density: 1 }, doc), false)
  assert.equal(engine.computeActive({ trigger: 'focus', density: 1 }, doc), true)
  editor.textContent = 'x'
  assert.equal(engine.computeActive({ trigger: 'working', density: 1 }, doc), false)
  doc.documentElement.dataset.powertoolsAgentWorking = 'on'
  assert.equal(engine.computeActive({ trigger: 'working', density: 1 }, doc), true)
  doc.documentElement.dataset.powertoolsAgentWorking = 'off'
  assert.equal(engine.computeActive({ trigger: 'working', density: 1 }, doc), false)
  assert.equal(engine.computeActive({ trigger: 'always', active: false, density: 1 }, doc), false)
})

function makeDom() {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'http://localhost/panels/dashboard/index.html'
  })
  const { window } = dom
  window.matchMedia = () => ({
    matches: false,
    media: '',
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {}
  })
  const { ctx } = fakeContext()
  window.HTMLCanvasElement.prototype.getContext = () => ctx
  window.eval(runtime)
  window.eval(previewSource)
  return dom
}

test('the browser controller mounts, updates, pulses, pauses and cleans up', async () => {
  const dom = makeDom()
  try {
    const { window } = dom
    const doc = window.document
    const card = doc.createElement('div')
    card.className = 'native-chat-composer-card'
    card.getBoundingClientRect = () => ({
      left: 100, top: 120, width: 320, height: 84, right: 420, bottom: 204
    })
    doc.body.append(card)
    const controller = window.OrcaAmbientFX.mount(card, {
      effect: 'snow',
      extent: 90,
      density: 0.5,
      fps: 20
    })
    assert.ok(controller, 'mount returns a controller')
    assert.equal(controller.diagnostics().attached, true)
    assert.equal(controller.diagnostics().effect, 'snow')
    assert.equal(doc.querySelectorAll('.pt-ambient-canvas').length, 1)
    controller.update({ effect: 'bubbles', density: 0.6 })
    assert.equal(controller.diagnostics().effect, 'bubbles')
    controller.pulse()
    controller.setCaret(200, 150)
    controller.pause()
    assert.equal(controller.diagnostics().paused, true)
    controller.resume()
    controller.setActive(false)
    controller.dispose()
    assert.equal(doc.querySelectorAll('.pt-ambient-canvas').length, 0)
    assert.equal(controller.disposed, true)
  } finally {
    dom.window.close()
  }
})

test('attach follows the composer and the preview adapter owns its canvas', async () => {
  const dom = makeDom()
  try {
    const { window } = dom
    const doc = window.document
    const card = doc.createElement('div')
    card.className = 'native-chat-composer-card'
    card.getBoundingClientRect = () => ({
      left: 40, top: 60, width: 300, height: 80, right: 340, bottom: 140
    })
    doc.body.append(card)
    const host = window.OrcaAmbientFX.attach({ effect: 'rain', density: 0.4, fps: 15 })
    assert.ok(host)
    await new Promise((resolve) => setTimeout(resolve, 120))
    assert.equal(host.diagnostics().attached, true)
    host.pulse()
    host.update({ effect: 'mist' })
    assert.equal(doc.querySelectorAll('.pt-ambient-canvas').length, 1)
    host.dispose()
    assert.equal(doc.querySelectorAll('.pt-ambient-canvas').length, 0)

    const stage = doc.createElement('div')
    stage.style.position = 'relative'
    const canvas = doc.createElement('canvas')
    const previewCard = doc.createElement('div')
    previewCard.getBoundingClientRect = () => ({
      left: 10, top: 100, width: 180, height: 50, right: 190, bottom: 150
    })
    stage.append(canvas, previewCard)
    doc.body.append(stage)
    const preview = window.OrcaAmbientFXPreview.mount({
      stage,
      canvas,
      card: previewCard,
      config: {
        ambientFx: true,
        ambientEffect: 'sakura',
        ambientTrigger: 'focus',
        ambientProfiles: {}
      }
    })
    assert.ok(preview)
    assert.equal(stage.dataset.ambientPreview, 'on')
    assert.equal(stage.dataset.ambientPreviewState, 'idle')
    preview.pause()
    assert.equal(preview.diagnostics().paused, true)
    preview.resume()
    preview.update({ ambientEffect: 'aurora', ambientTrigger: 'always' })
    assert.equal(preview.diagnostics().effect, 'aurora')
    assert.equal(stage.dataset.ambientPreviewEffect, 'aurora')
    assert.equal(stage.dataset.ambientPreviewState, 'live')
    preview.dispose()
    assert.equal(stage.dataset.ambientPreview, 'off')
    assert.equal(canvas.parentNode, stage, 'the preview owns and keeps its canvas')
  } finally {
    dom.window.close()
  }
})

test('a real send key or button fires the ambient pulse independently of the send effect', async () => {
  const dom = makeDom()
  try {
    const { window } = dom
    const doc = window.document
    const card = doc.createElement('div')
    card.className = 'native-chat-composer-card'
    card.getBoundingClientRect = () => ({
      left: 40, top: 60, width: 300, height: 80, right: 340, bottom: 140
    })
    const editor = doc.createElement('div')
    editor.setAttribute('data-native-chat-prompt-editor', 'true')
    editor.textContent = 'hello'
    card.append(editor)
    doc.body.append(card)
    const controller = window.OrcaAmbientFX.mount(card, { effect: 'snow', density: 0.4, fps: 15 })
    window.__powertoolsAmbientFx = controller
    window.eval(buildAmbientPulseSource())
    editor.dispatchEvent(new window.KeyboardEvent('keydown', {
      key: 'Enter', bubbles: true, cancelable: true
    }))
    assert.equal(controller.diagnostics().pulses, 1)
    editor.textContent = '   '
    editor.dispatchEvent(new window.KeyboardEvent('keydown', {
      key: 'Enter', bubbles: true, cancelable: true
    }))
    assert.equal(controller.diagnostics().pulses, 1, 'empty editors do not pulse')
    window.__powertoolsAmbientPulse.dispose()
    assert.equal(window.__powertoolsAmbientPulse, undefined)
    controller.dispose()
  } finally {
    dom.window.close()
  }
})

test('the injector source embeds the engine and storage lifecycle', () => {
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
    ambientFx: true,
    ambientEffect: 'aurora',
    ambientTrigger: 'working',
    ambientProfiles: {},
    customCss: '',
    metal: { enabled: false }
  }
  const enabled = buildSource(base)
  assert.match(enabled, /OrcaAmbientFX/)
  assert.match(enabled, /window\.__powertoolsAmbientFx = engine\.attach\(options\)/)
  assert.match(enabled, /powertools-ambient-fx/)
  assert.match(enabled, /"powertoolsAmbientFx":"on"/)
  assert.match(enabled, /"powertoolsAmbientEffect":"aurora"/)
  // A migrated old config can still carry frostSnow:true; the legacy engine is
  // suppressed so the same snow is not painted twice.
  const both = buildSource({ ...base, frostSnow: true })
  assert.match(both, /"powertoolsFrostSnow":"off"/)
  assert.match(both, /localStorage\.removeItem\('powertools-frost-snow'\)/)
  const disabled = buildSource({ ...base, ambientFx: false })
  assert.match(disabled, /localStorage\.removeItem\('powertools-ambient-fx'\)/)
  assert.match(disabled, /__powertoolsAmbientFx\?\.dispose\?\.\(\)/)
  assert.match(disabled, /\.pt-ambient-canvas/)
  const ambientSource = buildAmbientSource(base)
  assert.match(ambientSource, /optionsFromUi\(settings\)/)
  assert.match(ambientSource, /__powertoolsAmbientPulse/)
  assert.match(ambientSource, /__powertoolsAmbientFx\?\.pulse\?\.\(1\)/)
  const dispose = buildAmbientDisposeSource()
  assert.match(dispose, /delete window\.__powertoolsAmbientFx/)
  assert.match(dispose, /__powertoolsAmbientPulse\?\.dispose\?\.\(\)/)
  assert.equal(ambientFxEnabled({ ambientFx: true }), true)
  assert.equal(ambientFxEnabled({ frostSnow: true }), true)
  assert.equal(ambientFxEnabled({ ambientFx: false, frostSnow: true }), false)
  assert.equal(ambientUiSettings({}).ambientDensity, 50)
})

test('the panel exposes the grouped picker, shared controls and special params', () => {
  assert.match(html, /id="groupAmbient"/)
  assert.match(html, /data-effect-card="ambientFx"/)
  assert.match(html, /data-effect-detail="groupAmbient"/)
  assert.match(html, /data-reset="ambientFx"/)
  assert.match(html, /data-ambient-pills="nature"/)
  assert.match(html, /data-ambient-pills="energy"/)
  assert.match(html, /data-ambient-pills="tech"/)
  assert.match(html, /data-ambient-pills="fluid"/)
  assert.match(html, /<script src="ambient-fx\.js"><\/script>/)
  assert.match(html, /<script src="ambient-preview\.js"><\/script>/)
  for (const id of [
    'uiAmbientPreview', 'uiAmbientPreviewStage', 'uiAmbientPreviewCanvas',
    'uiAmbientPreviewCard', 'uiAmbientPreviewPause', 'uiAmbientPreviewWorking',
    'uiAmbientPicker', 'uiAmbientParams', 'uiAmbientFx', 'uiAmbientPlacement',
    'uiAmbientTrigger', 'uiAmbientDensity', 'uiAmbientSize', 'uiAmbientSpeed',
    'uiAmbientOpacity', 'uiAmbientGlow', 'uiAmbientWind', 'uiAmbientExtent',
    'uiAmbientColorMode', 'uiAmbientColor', 'uiAmbientInteraction',
    'uiAmbientCaretGravity', 'uiAmbientAnimated'
  ]) {
    assert.match(html, new RegExp(`id="${id}"`), `${id} exists`)
  }
  assert.match(html, /function renderAmbientPicker\(/)
  assert.match(html, /function renderAmbientParams\(/)
  assert.match(html, /function ensureAmbientPreview\(/)
  assert.match(html, /function updateAmbientPreview\(/)
  assert.match(html, /function disposeAmbientPreview\(/)
  assert.match(html, /function selectAmbientEffect\(/)
  assert.match(html, /ambientProfilesWith\(/)
  assert.match(html, /if \(target === 'groupAmbient'\)/)
  assert.match(css, /\.ambient-pill\s*\{/)
  assert.match(css, /\.ambient-preview__stage\s*\{/)
  assert.match(css, /\.ambient-params\s*\{/)
})
