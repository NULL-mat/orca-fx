// Unit tests for the Frost & Snow panel preview adapter. The adapter drives
// the shared engine's pure model/paint functions against an isolated stage;
// these tests stub the 2D context so no real canvas is required.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const engineSource = readFileSync(
  new URL('../../panels/dashboard/frost-snow.js', import.meta.url),
  'utf8'
)
const previewSource = readFileSync(
  new URL('../../panels/dashboard/frost-snow-preview.js', import.meta.url),
  'utf8'
)

function contextStub() {
  return {
    setTransform() {},
    clearRect() {},
    save() {},
    restore() {},
    translate() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    closePath() {},
    roundRect() {},
    clip() {},
    fill() {},
    stroke() {},
    ellipse() {},
    arc() {},
    fillRect() {}
  }
}

function mountHarness(config) {
  const dom = new JSDOM(
    '<div id="stage"><canvas id="canvas"></canvas><div id="card"></div></div>',
    {
      pretendToBeVisual: true,
      runScripts: 'outside-only',
      url: 'http://localhost/panels/dashboard/index.html',
      beforeParse(window) {
        window.matchMedia = () => ({
          matches: false,
          media: '',
          onchange: null,
          addEventListener() {},
          removeEventListener() {},
          addListener() {},
          removeListener() {}
        })
        window.HTMLCanvasElement.prototype.getContext = () => contextStub()
      }
    }
  )
  const { window } = dom
  const stage = window.document.getElementById('stage')
  const canvas = window.document.getElementById('canvas')
  const card = window.document.getElementById('card')
  stage.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    right: 240,
    bottom: 190,
    width: 240,
    height: 190
  })
  card.getBoundingClientRect = () => ({
    left: 20,
    top: 128,
    right: 220,
    bottom: 174,
    width: 200,
    height: 46
  })
  window.eval(engineSource)
  window.eval(previewSource)
  const handle = window.OrcaFrostSnowPreview.mount({
    stage,
    canvas,
    card,
    config
  })
  return { dom, window, stage, canvas, card, handle }
}

const BASE_CONFIG = {
  enabled: true,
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
  trigger: 'always'
}

test('mounts an isolated engine instance with a real model', (t) => {
  const harness = mountHarness(BASE_CONFIG)
  t.after(() => harness.dom.window.close())
  assert.ok(harness.handle, 'adapter mounts')
  const info = harness.handle.diagnostics()
  assert.equal(info.attached, true)
  assert.equal(info.width, 200)
  assert.equal(info.height, 46)
  assert.ok(info.bands > 0, 'the frost model has bands')
  assert.ok(info.particles > 0, 'the particle field is built')
  assert.equal(harness.stage.dataset.frostPreview, 'on')
  assert.equal(harness.stage.dataset.frostPreviewMotion, 'fall')
  // The adapter must never claim the injector's singleton.
  assert.equal(harness.window.__powertoolsFrostSnow, undefined)
})

test('updates the live model when the configuration changes', (t) => {
  const harness = mountHarness(BASE_CONFIG)
  t.after(() => harness.dom.window.close())
  harness.handle.update({
    ...BASE_CONFIG,
    motion: 'float',
    form: 'crystal',
    placement: 'corners',
    theme: 'lilac',
    trigger: 'always',
    count: 40
  })
  const info = harness.handle.diagnostics()
  assert.equal(info.motion, 'float')
  assert.equal(info.form, 'crystal')
  assert.equal(info.placement, 'corners')
  assert.equal(info.theme, 'lilac')
  assert.equal(info.particles, 40)
  assert.equal(harness.stage.dataset.frostPreviewMotion, 'float')
  assert.equal(harness.stage.dataset.frostPreviewForm, 'crystal')
  assert.equal(harness.stage.dataset.frostPreviewPlacement, 'corners')
  assert.equal(harness.stage.dataset.frostPreviewTheme, 'lilac')
})

test('pause, resume and the simulated working trigger gate the loop', (t) => {
  const harness = mountHarness({ ...BASE_CONFIG, trigger: 'working' })
  t.after(() => harness.dom.window.close())

  harness.handle.setWorking(false)
  assert.equal(harness.handle.diagnostics().active, false)
  assert.equal(harness.stage.dataset.frostPreviewState, 'idle')

  harness.handle.setWorking(true)
  assert.equal(harness.handle.diagnostics().active, true)
  assert.equal(harness.stage.dataset.frostPreviewState, 'live')

  harness.handle.pause()
  assert.equal(harness.handle.diagnostics().paused, true)
  assert.equal(harness.stage.dataset.frostPreviewState, 'paused')
  harness.handle.resume()
  assert.equal(harness.handle.diagnostics().paused, false)
  assert.equal(harness.stage.dataset.frostPreviewState, 'live')
})

test('dispose stops the preview and leaves the stage clean', (t) => {
  const harness = mountHarness(BASE_CONFIG)
  t.after(() => harness.dom.window.close())
  harness.handle.dispose()
  assert.equal(harness.handle.disposed, true)
  assert.equal(harness.stage.dataset.frostPreview, 'off')
  assert.equal(harness.stage.dataset.frostPreviewMotion, undefined)
  // Disposing twice stays safe.
  assert.doesNotThrow(() => harness.handle.dispose())
})
