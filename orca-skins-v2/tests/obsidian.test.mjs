import test from 'node:test'
import assert from 'node:assert/strict'
import { loadMaterial, SPECS, FALLBACK_ASSERTIONS } from './support/v3-harness.mjs'

const SKIN = 'obsidian'
const SPEC = SPECS[SKIN]

test('obsidian.js is a classic script registering the obsidian material', () => {
  const h = loadMaterial(SKIN)
  assert.ok(h.material, SKIN + ' is registered on OrcaSkinV2Materials')
  assert.equal(h.material.id, SKIN)
  assert.equal(h.material.version, 2)
  assert.equal(typeof h.material.create, 'function')
  assert.equal(typeof h.material.normalizeOptions, 'function')
  assert.equal(h.material.defaults.strength, 0.6)
  assert.equal(h.material.defaults.speed, 0.35)
  assert.equal(h.material.defaults.density, 0.55)
  assert.equal(h.material.defaults.glow, 0.45)
  for (const key of Object.keys(SPEC.tuning)) {
    assert.equal(h.material.defaults.tuning[key], SPEC.tuning[key], key)
  }
})

test('normalizeOptions validates and clamps every obsidian tuning control', () => {
  const h = loadMaterial(SKIN)
  const norm = h.material.normalizeOptions
  for (const bad of [undefined, null, 'nope', 42, []]) {
    const o = norm(bad)
    assert.equal(o.skin, SKIN)
    assert.equal(o.theme, 'dark')
    assert.equal(o.motion, true)
    assert.equal(o.reducedMotion, false)
    assert.equal(o.strength, 0.6)
    assert.equal(o.speed, 0.35)
    assert.equal(o.density, 0.55)
    assert.equal(o.glow, 0.45)
    assert.equal(o.width, 736)
    assert.equal(o.height, 95)
    assert.equal(o.radius, 14)
    for (const key of Object.keys(SPEC.tuning)) assert.equal(o.tuning[key], SPEC.tuning[key], key)
  }
  const high = {}
  const low = {}
  for (const key of Object.keys(SPEC.tuning)) {
    high[key] = 999
    low[key] = -50
  }
  const clampedHigh = norm({ strength: 9, speed: -1, density: 3, glow: 4, theme: 'light', motion: 0, reducedMotion: 'yes', width: 970, height: 510, radius: 24, tuning: high })
  assert.equal(clampedHigh.strength, 1)
  assert.equal(clampedHigh.speed, 0)
  assert.equal(clampedHigh.density, 1)
  assert.equal(clampedHigh.glow, 1)
  assert.equal(clampedHigh.theme, 'light')
  assert.equal(clampedHigh.motion, false)
  assert.equal(clampedHigh.reducedMotion, true)
  assert.equal(clampedHigh.width, 970)
  assert.equal(clampedHigh.height, 510)
  assert.equal(clampedHigh.radius, 24)
  for (const key of Object.keys(SPEC.tuning)) assert.equal(clampedHigh.tuning[key], 100)
  const clampedLow = norm({ tuning: low })
  for (const key of Object.keys(SPEC.tuning)) assert.equal(clampedLow.tuning[key], 0)
})

test('create mounts one non-interactive layer and renders through WebGL', () => {
  const h = loadMaterial(SKIN)
  const container = h.makeContainer({ width: 736, height: 95 })
  const ctrl = h.material.create(container, { motion: true, speed: 0.35 })
  for (const name of ['update', 'setPointer', 'clearPointer', 'resize', 'dispose', 'diagnostics']) {
    assert.equal(typeof ctrl[name], 'function', 'controller method ' + name)
  }
  const layer = container.firstChild
  assert.equal(layer.className, 'orac-v2-layer')
  assert.equal(layer.getAttribute('data-material'), SKIN)
  assert.equal(layer.getAttribute('aria-hidden'), 'true')
  assert.equal(layer.style.position, 'absolute')
  assert.equal(layer.style.pointerEvents, 'none')
  assert.equal(layer.style.zIndex, '0')
  assert.equal(layer.style.overflow, 'hidden')
  assert.equal(layer.style.borderRadius, 'inherit')
  const canvases = layer.children.filter((child) => child.tagName === 'CANVAS')
  assert.equal(canvases.length, 1)
  h.flush(1000)
  h.flush(1040)
  const diag = ctrl.diagnostics()
  assert.equal(diag.skin, SKIN)
  assert.equal(diag.webgl, true)
  assert.equal(diag.animated, true)
  assert.ok(diag.layers.indexOf('material') >= 0 && diag.layers.indexOf('rim') >= 0)
  assert.ok(h.env.gl.state.draws > 0, 'shared WebGL shader drew')
  assert.ok(h.env.ctx.__record.images > 0, 'shader result was composited into the skin canvas')
  ctrl.setPointer(0.8, 0.2)
  ctrl.clearPointer()
  ctrl.update({ strength: 0.9, tuning: Object.assign({}, SPEC.tuning) })
  h.flush(1080)
  assert.equal(container.children.filter((child) => child.className === 'orac-v2-layer').length, 1, 'update reuses one layer')
  ctrl.dispose()
})

test('missing WebGL falls back to a detailed Canvas 2D material', () => {
  const h = loadMaterial(SKIN, { webgl: false })
  const container = h.makeContainer({ width: 736, height: 95 })
  const ctrl = h.material.create(container, { motion: false })
  h.flush(1000)
  const diag = ctrl.diagnostics()
  assert.equal(diag.webgl, false)
  assert.equal(diag.fallback, true)
  const record = h.env.ctx.__record
  assert.ok(FALLBACK_ASSERTIONS[SKIN](record), SKIN + ' fallback paints layered detail: ' + JSON.stringify(record))
  assert.ok(record.fillRects > 0, 'fallback paints a surface')
  assert.equal(h.env.rafQueue.size, 0, 'motion:false schedules nothing after the static frame')
  ctrl.dispose()
})

test('static, reduced motion and zero speed stop scheduling while update stays safe', () => {
  const h = loadMaterial(SKIN)
  const container = h.makeContainer()
  const ctrl = h.material.create(container, { motion: true })
  assert.equal(h.env.rafQueue.size, 1)
  h.flush(1000)
  ctrl.update({ motion: false })
  h.flush(1040)
  assert.equal(ctrl.diagnostics().animated, false)
  assert.equal(h.env.rafQueue.size, 0)
  ctrl.update({ motion: true, reducedMotion: true })
  h.flush(1080)
  assert.equal(ctrl.diagnostics().animated, false)
  assert.equal(h.env.rafQueue.size, 0)
  ctrl.update({ reducedMotion: false, motion: true, speed: 0.5 })
  assert.equal(h.env.rafQueue.size, 1)
  h.flush(1120)
  ctrl.setPointer(5, -3)
  ctrl.setPointer(NaN, 0.5)
  ctrl.setPointer('x', null)
  ctrl.clearPointer()
  ctrl.resize()
  h.flush(1160)
  assert.equal(ctrl.diagnostics().skin, SKIN)
  ctrl.dispose()
})

test('dispose removes the layer, disconnects observers and stops RAF', () => {
  const h = loadMaterial(SKIN)
  const container = h.makeContainer()
  const ctrl = h.material.create(container, { motion: true })
  assert.equal(h.env.rafQueue.size, 1)
  ctrl.dispose()
  assert.equal(container.children.filter((child) => child.className === 'orac-v2-layer').length, 0)
  assert.equal(ctrl.diagnostics().animated, false)
  assert.equal(ctrl.diagnostics().layers.length, 0)
  assert.equal(h.env.observers[0].disconnected, 1)
  assert.ok(h.env.cancelled.length >= 1)
  assert.equal(h.env.rafQueue.size, 0)
  ctrl.update({ strength: 1 })
  ctrl.setPointer(0.5, 0.5)
  ctrl.clearPointer()
  ctrl.resize()
  ctrl.dispose()
  h.flush(1200)
  assert.equal(container.children.filter((child) => child.className === 'orac-v2-layer').length, 0)
})
