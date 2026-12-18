// Pure mapping tests for the decoupled composer beam. The injector resolves
// every axis into attributes and CSS custom properties; the browser only has to
// paint them, so these checks catch enum, theme and clamp regressions early.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  BEAM_CANVAS_SOURCE,
  buildSource,
  resolveBeamOptions
} from '../../tools/ui-inject.mjs'

test('resolves the default composable beam', () => {
  const beam = resolveBeamOptions({})
  assert.equal(beam.motion, 'rotate')
  assert.equal(beam.form, 'wide')
  assert.equal(beam.quality, 'smooth')
  assert.equal(beam.theme, 'aurora')
  assert.equal(beam.end, 'fade')
  assert.equal(beam.direction, 'cw')
  assert.equal(beam.trigger, 'focus')
  assert.equal(beam.success, false)
  assert.deepEqual(beam.colors, ['#22d3ee', '#a78bfa', '#34d399'])
  assert.equal(beam.vars['--pt-beam-speed'], '1')
  assert.equal(beam.vars['--pt-beam-width'], '2px')
  // 0 keeps the composer's own corner radius.
  assert.equal(beam.vars['--pt-beam-radius'], '0px')
  assert.equal(beam.vars['--pt-beam-length'], '120deg')
  assert.equal(beam.vars['--pt-beam-pixel-size'], '2px')
  assert.equal(beam.attrs.powertoolsBeamMotion, 'rotate')
  assert.equal(beam.attrs.powertoolsBeamQuality, 'smooth')
  assert.equal(beam.attrs.powertoolsBeamTheme, 'aurora')
  assert.equal(beam.attrs.powertoolsBeamSuccess, 'off')
})

test('the corner radius is a 0–48px override with 0 following the composer', () => {
  assert.equal(resolveBeamOptions({}).radius, 0)
  assert.equal(resolveBeamOptions({}).vars['--pt-beam-radius'], '0px')
  const custom = resolveBeamOptions({ beamRadius: 18 })
  assert.equal(custom.radius, 18)
  assert.equal(custom.vars['--pt-beam-radius'], '18px')
  assert.equal(resolveBeamOptions({ beamRadius: 999 }).radius, 48)
  assert.equal(resolveBeamOptions({ beamRadius: -5 }).radius, 0)
  assert.equal(resolveBeamOptions({ beamRadius: 'abc' }).radius, 0)
})

test('maps every theme to a colour ramp', () => {
  const seen = new Set()
  for (const theme of [
    'rainbow',
    'aurora',
    'ocean',
    'sunset',
    'forest',
    'cyber',
    'silver',
    'mono',
    'custom'
  ]) {
    const beam = resolveBeamOptions({ beamTheme: theme })
    assert.equal(beam.theme, theme, `theme ${theme} is kept`)
    // Only three stops are rendered (a/b/c), so every theme publishes exactly
    // three; extra stops used to be dead data.
    assert.equal(beam.colors.length, 3, `theme ${theme} has exactly three stops`)
    assert.ok(
      beam.colors.every((color) => /^#[0-9a-f]{6}$/i.test(color)),
      `theme ${theme} uses hex colours`
    )
    assert.equal(beam.vars['--pt-beam-a'], beam.colors[0])
    assert.equal(beam.vars['--pt-beam-b'], beam.colors[1])
    assert.equal(beam.vars['--pt-beam-c'], beam.colors[2])
    seen.add(beam.colors[0])
  }
  assert.ok(seen.size >= 6, 'themes are visually distinct')
  assert.deepEqual(resolveBeamOptions({ beamTheme: 'rainbow' }).colors, [
    '#ff3d8b',
    '#ffb800',
    '#5cff9d'
  ])
})

test('keeps custom on the legacy palette and maps old palettes to themes', () => {
  const custom = resolveBeamOptions({ beamTheme: 'custom', beamPalette: 'quota' })
  assert.equal(custom.theme, 'custom')
  assert.deepEqual(custom.colors, ['#f59e0b', '#ef4444', '#22c55e'])

  const legacy = resolveBeamOptions({ beamPalette: 'neon' })
  assert.equal(legacy.theme, 'cyber')
  assert.deepEqual(legacy.colors, ['#00f5ff', '#ff00e5', '#a3ff00'])

  // Unknown enums fall back per field instead of breaking the whole effect.
  const unknown = resolveBeamOptions({
    beamMotion: 'explode',
    beamForm: 'blocky',
    beamQuality: 'hologram',
    beamTheme: 'solar',
    beamEnd: 'vanish',
    beamDirection: 'sideways',
    beamTrigger: 'sometimes'
  })
  assert.equal(unknown.motion, 'rotate')
  assert.equal(unknown.form, 'wide')
  assert.equal(unknown.quality, 'smooth')
  assert.equal(unknown.theme, 'aurora')
  assert.equal(unknown.end, 'fade')
  assert.equal(unknown.direction, 'cw')
  assert.equal(unknown.trigger, 'focus')
})

test('clamps every continuous beam parameter into its range', () => {
  const low = resolveBeamOptions({
    beamSpeed: 0,
    beamWidth: 0,
    beamLength: 1,
    beamBrightness: -5,
    beamGlow: -5,
    beamTrail: -5,
    beamOpacity: -5,
    beamParticleDensity: -5,
    beamPixelSize: 0,
    beamPixelDensity: -5,
    beamFlickerRate: -5
  })
  assert.equal(low.speed, 0.25)
  assert.equal(low.width, 1)
  assert.equal(low.length, 12)
  assert.equal(low.brightness, 0)
  assert.equal(low.glow, 0)
  assert.equal(low.trail, 0)
  assert.equal(low.opacity, 0)
  assert.equal(low.particleDensity, 0)
  assert.equal(low.pixelSize, 1)
  assert.equal(low.pixelDensity, 0)
  assert.equal(low.flickerRate, 0)
  assert.equal(low.vars['--pt-beam-opacity'], '0.00')
  assert.equal(low.vars['--pt-beam-brightness'], '0.35')
  assert.equal(low.vars['--pt-beam-glow'], '0')
  assert.equal(low.vars['--pt-beam-trail'], '0')

  const high = resolveBeamOptions({
    beamSpeed: 99,
    beamWidth: 99,
    beamLength: 999,
    beamBrightness: 999,
    beamGlow: 999,
    beamTrail: 999,
    beamOpacity: 999,
    beamParticleDensity: 999,
    beamPixelSize: 99,
    beamPixelDensity: 999,
    beamFlickerRate: 99
  })
  assert.equal(high.speed, 2)
  assert.equal(high.width, 4)
  assert.equal(high.length, 360)
  assert.equal(high.brightness, 100)
  assert.equal(high.glow, 100)
  assert.equal(high.trail, 100)
  assert.equal(high.opacity, 100)
  assert.equal(high.particleDensity, 100)
  assert.equal(high.pixelSize, 3)
  assert.equal(high.pixelDensity, 100)
  assert.equal(high.flickerRate, 10)
  assert.equal(high.vars['--pt-beam-opacity'], '1.00')
  assert.equal(high.vars['--pt-beam-brightness'], '1.35')
  assert.equal(high.vars['--pt-beam-glow'], '100')
  assert.equal(high.vars['--pt-beam-trail'], '100')
})

test('keeps every axis independent (pixel + wave + sunset is valid)', () => {
  const beam = resolveBeamOptions({
    beamMotion: 'wave',
    beamForm: 'thin',
    beamQuality: 'pixel',
    beamTheme: 'sunset',
    beamEnd: 'sweep',
    beamDirection: 'ccw',
    beamTrigger: 'content',
    beamSuccess: true
  })
  assert.equal(beam.motion, 'wave')
  assert.equal(beam.form, 'thin')
  assert.equal(beam.quality, 'pixel')
  assert.equal(beam.theme, 'sunset')
  assert.equal(beam.end, 'sweep')
  assert.equal(beam.direction, 'ccw')
  assert.equal(beam.trigger, 'content')
  assert.equal(beam.success, true)
  assert.equal(beam.attrs.powertoolsBeamSuccess, 'on')
  // Colour never leaks into motion/quality.
  assert.deepEqual(beam.colors, ['#fb7185', '#f59e0b', '#f472b6'])
})

test('buildSource publishes every beam axis and the idle fade gate', () => {
  const source = buildSource({
    composerBeam: true,
    beamMotion: 'wave',
    beamForm: 'multi',
    beamQuality: 'pixel',
    beamTheme: 'forest',
    beamEnd: 'dissipate',
    beamDirection: 'ccw',
    beamTrigger: 'working',
    beamSuccess: true,
    beamIdleFade: false,
    beamPalette: 'neon'
  })
  for (const fragment of [
    '"powertoolsBeamMotion":"wave"',
    '"powertoolsBeamForm":"multi"',
    '"powertoolsBeamQuality":"pixel"',
    '"powertoolsBeamTheme":"forest"',
    '"powertoolsBeamEnd":"dissipate"',
    '"powertoolsBeamDirection":"ccw"',
    '"powertoolsBeamTrigger":"working"',
    '"powertoolsBeamSuccess":"on"',
    '"powertoolsBeamIdleFade":"off"',
    '"--pt-beam-a":"#4ade80"',
    '"--pt-beam-pixel-size":"2px"'
  ]) {
    assert.ok(source.includes(fragment), `buildSource publishes ${fragment}`)
  }
  // The canvas runtime is part of the same evaluated bundle, and the config
  // itself never writes the canvas toggle (the runtime owns it).
  assert.ok(source.includes('__powertoolsBeamCanvas'))
  assert.ok(!source.includes('"powertoolsBeamCanvas":"on"'))
})


test('buildSource keeps the teardown path for the shared canvas engine', () => {
  const source = buildSource({
    composerBeam: false,
    compact: false,
    userBubble: false,
    sendEffect: false,
    sidebarBeam: false,
    approvalEffect: 'off',
    statusEffect: 'off'
  })
  assert.ok(source.includes(`'powertoolsBeamCanvas'`))
  assert.ok(source.includes('.pt-beam-canvas'))
  assert.ok(source.includes('__powertoolsBeamCanvas?.dispose?.()'))
})

/*
 * The renderer itself. `panels/dashboard/beam-fx.js` is the classic script the
 * panel loads with a <script> tag and the injector embeds verbatim, so these
 * tests evaluate that exact file and exercise its pure geometry, colour,
 * envelope, motion, pixel-grid and particle helpers.
 */
const ENGINE_SOURCE = readFileSync(
  new URL('../../panels/dashboard/beam-fx.js', import.meta.url),
  'utf8'
)

function loadEngine() {
  const win = {}
  new Function('window', ENGINE_SOURCE)(win)
  return win.OrcaBeamFX
}

test('the shared engine is injectable: no template-literal hazards', () => {
  const engine = loadEngine()
  assert.equal(typeof engine.mount, 'function')
  assert.deepEqual(engine.STYLES, ['smooth', 'glow', 'particle', 'pixel', 'mixed'])
  assert.deepEqual(engine.MOTIONS, ['rotate', 'alternate', 'breathe', 'wave', 'sparkle', 'static'])
  assert.deepEqual(engine.SHAPES, ['wide', 'thin', 'short', 'multi'])
  assert.ok(!ENGINE_SOURCE.includes('`'), 'engine embeds into a template literal')
  assert.ok(!ENGINE_SOURCE.includes('${'), 'engine embeds into a template literal')
  assert.ok(ENGINE_SOURCE.includes('requestAnimationFrame'))
  assert.ok(ENGINE_SOURCE.includes('cancelAnimationFrame'))
  assert.ok(ENGINE_SOURCE.includes('ResizeObserver'))
  assert.ok(ENGINE_SOURCE.includes('IntersectionObserver'))
  assert.ok(ENGINE_SOURCE.includes('prefers-reduced-motion'))
  assert.ok(!ENGINE_SOURCE.includes("'lighter'"), 'no additive compositing')
  assert.ok(!ENGINE_SOURCE.includes('"lighter"'), 'no additive compositing')
})

test('the rounded path is arc-length parameterised and continuous', () => {
  const { roundedPath } = loadEngine()._internals
  const width = 318
  const height = 62
  const radius = 14
  const path = roundedPath(width, height, radius)
  const expected =
    2 * (width - 2 * radius) + 2 * (height - 2 * radius) + 2 * Math.PI * radius
  assert.ok(Math.abs(path.length - expected) < 1e-6, 'perimeter is exact')
  assert.deepEqual(path.at(0).slice(0, 2), [radius, 0])

  let previous = path.at(0)
  let largestStep = 0
  let smallestStep = Infinity
  for (let distance = 0.5; distance <= path.length; distance += 0.5) {
    const point = path.at(distance)
    const step = Math.hypot(point[0] - previous[0], point[1] - previous[1])
    // On a quarter circle a 0.5px arc chord is slightly shorter than 0.5.
    assert.ok(step <= 0.501, `no jump at arc length ${distance}: ${step}`)
    assert.ok(step >= 0.45, `no stall at arc length ${distance}: ${step}`)
    largestStep = Math.max(largestStep, step)
    smallestStep = Math.min(smallestStep, step)
    const normal = Math.hypot(point[2], point[3])
    assert.ok(Math.abs(normal - 1) < 1e-6, 'normal stays a unit vector')
    previous = point
  }
  assert.ok(largestStep - smallestStep < 0.06, 'speed stays uniform through corners')

  // Wrapping is seamless and radii are clamped for square or pill shapes.
  const wrap = path.at(path.length + 3)
  const start = path.at(3)
  assert.ok(Math.abs(wrap[0] - start[0]) < 1e-6)
  const pill = roundedPath(200, 40, 999)
  assert.equal(pill.radius, 20)
  assert.ok(pill.length > 0)
})

test('the brightness envelope has a sharp head and a trail-controlled tail', () => {
  const { envelopeAt, shapeFor } = loadEngine()._internals
  const shape = shapeFor('wide', 2, 120 / 360)
  const phase = 0.3
  assert.ok(Math.abs(envelopeAt(phase, phase, shape, 'rotate', 0.6) - 1) < 1e-9)
  const behind = envelopeAt(phase - 0.12, phase, shape, 'rotate', 0.6)
  const ahead = envelopeAt(phase + 0.12, phase, shape, 'rotate', 0.6)
  assert.ok(behind > ahead, 'tail is longer than the leading edge')
  assert.ok(behind > 0.2 && ahead < 0.2)
  const shortTail = envelopeAt(phase - 0.12, phase, shape, 'rotate', 0)
  assert.ok(behind > shortTail, 'trail slider lengthens the tail')

  const thin = shapeFor('thin', 4, 120 / 360)
  assert.equal(thin.width, 2, 'thin halves the stroke')
  const short = shapeFor('short', 2, 120 / 360)
  assert.ok(short.length < shape.length * 0.5)
  const multi = shapeFor('multi', 2, 120 / 360)
  assert.equal(multi.count, 3)
  const peaks = [0, 1 / 3, 2 / 3].map((u) =>
    envelopeAt(u, 0, multi, 'rotate', 0.6)
  )
  assert.ok(peaks.every((peak) => peak > 0.9), 'multi has three full bands')
  assert.ok(
    envelopeAt(1 / 6, 0, multi, 'rotate', 0.6) < 0.3,
    'bands stay separated'
  )

  const waveA = envelopeAt(0.2, 0.1, shape, 'wave', 0.6)
  const waveB = envelopeAt(0.7, 0.1, shape, 'wave', 0.6)
  assert.notEqual(waveA, waveB, 'wave modulates along the contour')
})

test('motions share one phase/amplitude contract', () => {
  const { motionState, periodFor } = loadEngine()._internals
  const period = periodFor({ motion: 'rotate', speed: 1 })
  const a = motionState(0, 'rotate', period, 2)
  const b = motionState(period / 2, 'rotate', period, 2)
  assert.equal(a.phase, 0)
  assert.ok(Math.abs(b.phase - 0.5) < 1e-9)
  assert.equal(a.amp, 1)

  const pingpong = [0, 0.25, 0.5, 0.75].map((p) => motionState(p * 6, 'alternate', 6, 2).phase)
  assert.ok(pingpong.every((phase) => phase >= 0 && phase <= 1))
  assert.ok(Math.abs(pingpong[1] - 0.5) < 1e-9)

  const breathe = [0, 0.25, 0.5].map((p) => motionState(p * 2.6, 'breathe', 2.6, 2).amp)
  assert.ok(Math.min(...breathe) >= 0.34 && Math.max(...breathe) <= 1)

  for (const name of ['sparkle', 'static']) {
    const state = motionState(1.2, name, 2, 3)
    assert.equal(state.phase, 0.17)
    assert.ok(state.amp >= 0 && state.amp <= 1)
  }
  // Speed is just a period divisor; it never changes style or colour.
  assert.ok(periodFor({ motion: 'rotate', speed: 2 }) < period)
})

test('the palette LUT interpolates every stop without dropping colour', () => {
  const { paletteLut } = loadEngine()._internals
  const colors = ['#22d3ee', '#a78bfa', '#34d399']
  const lut = paletteLut(colors)
  assert.equal(lut.length, 256)
  assert.deepEqual(lut[0], [34, 211, 238])
  const mid = lut[128]
  assert.ok(mid[1] > 120 && mid[2] > 150, 'midpoint sits between cyan and violet')
  assert.deepEqual(paletteLut(colors.slice(0, 1)), paletteLut([colors[0], colors[0]]))
  const whiteCells = lut.filter((c) => c[0] > 250 && c[1] > 250 && c[2] > 250)
  assert.equal(whiteCells.length, 0, 'the aurora ramp never turns pure white')
})

test('the pixel planner keeps square cells, grid gaps and capped alpha', () => {
  const { roundedPath, shapeFor, planPixels, paletteLut } = loadEngine()._internals
  const path = roundedPath(300, 56, 14)
  const shape = shapeFor('wide', 2, 120 / 360)
  const lut = paletteLut(['#22d3ee', '#a78bfa', '#34d399'])
  const colorAt = (u) => lut[Math.floor(((u % 1) + 1) % 1 * 256) % 256]
  const state = { phase: 0.17, amp: 1, motion: 'rotate' }
  const cells = planPixels(
    path,
    shape,
    state,
    { density: 0.8, pixelSize: 2, time: 1.3, flicker: 2 },
    colorAt,
    2,
    1
  )
  assert.ok(cells.length > 40, 'a bright wide beam fills a pixel band')
  assert.ok(cells.every((cell) => cell.size >= 1 && cell.size <= 3), '1-3px cells')
  assert.ok(cells.every((cell) => cell.alpha > 0 && cell.alpha <= 0.9), 'alpha is capped')
  const keys = new Set(cells.map((cell) => cell.key))
  assert.equal(keys.size, cells.length, 'the grid deduplicates overlapping cells')
  // Grid spacing is pixelSize + at least a 0.6px gap, so no two cells overlap.
  const spacing = new Set(cells.map((cell) => `${cell.x}|${cell.y}`))
  assert.equal(spacing.size, cells.length, 'no two cells share a centre')
  assert.deepEqual(
    planPixels(path, shape, state, { density: 0, pixelSize: 2, time: 1 }, colorAt, 2, 1),
    [],
    'density 0 removes the pixel layer'
  )
  // The same pixel size and density on a thin beam uses fewer rows.
  const thinShape = shapeFor('thin', 2, 120 / 360)
  const thin = planPixels(
    path,
    thinShape,
    state,
    { density: 0.8, pixelSize: 2, time: 1.3, flicker: 2 },
    colorAt,
    2,
    1
  )
  assert.ok(thin.length < cells.length, 'thin stays a narrow dotted band')
  const dark = planPixels(
    path,
    shape,
    { phase: 0.17, amp: 1, motion: 'rotate' },
    { density: 0.5, pixelSize: 2, time: 1, flicker: 2 },
    colorAt,
    2,
    0.35
  )
  assert.ok(dark.length < cells.length, 'dimmer output decomposes into sparse dots')
})

test('the particle planner gives every particle a colour and a lifecycle', () => {
  const { roundedPath, shapeFor, planParticles, paletteLut } = loadEngine()._internals
  const path = roundedPath(300, 56, 14)
  const shape = shapeFor('wide', 2, 120 / 360)
  const lut = paletteLut(['#22d3ee', '#a78bfa', '#34d399'])
  const colorAt = (u) => lut[Math.floor(((u % 1) + 1) % 1 * 256) % 256]
  const state = { phase: 0.2, amp: 1, motion: 'rotate' }
  const first = planParticles(path, shape, state, { density: 0.7, time: 1.2, flicker: 2 }, colorAt, 1)
  assert.ok(first.length > 40)
  assert.ok(first.every((particle) => particle.radius >= 0.5 && particle.radius <= 1.8))
  assert.ok(first.every((particle) => particle.alpha > 0 && particle.alpha <= 0.92))
  const colors = new Set(first.map((particle) => particle.color.join(',')))
  assert.ok(colors.size > 4, 'particles inherit several path colours')
  assert.ok(
    first.some((particle) => particle.seed % 2 === 0) &&
      first.some((particle) => particle.seed % 2 === 1),
    'particles use independent stable seeds'
  )
  const later = planParticles(path, shape, state, { density: 0.7, time: 2.4, flicker: 2 }, colorAt, 1)
  assert.notDeepEqual(
    first.map((particle) => particle.x),
    later.map((particle) => particle.x),
    'particles move along the path over time'
  )
  assert.deepEqual(
    planParticles(path, shape, state, { density: 0, time: 1 }, colorAt, 1),
    [],
    'density 0 removes particles'
  )
})

test('five styles, six motions and four forms combine without special cases', () => {
  const { shapeFor, motionState, envelopeAt, planPixels, planParticles, paletteLut, roundedPath } =
    loadEngine()._internals
  const path = roundedPath(260, 54, 12)
  const lut = paletteLut(['#ff3d8b', '#ffb800', '#5cff9d'])
  const colorAt = (u) => lut[Math.floor(((u % 1) + 1) % 1 * 256) % 256]
  for (const motion of ['rotate', 'alternate', 'breathe', 'wave', 'sparkle', 'static']) {
    for (const form of ['wide', 'thin', 'short', 'multi']) {
      const shape = shapeFor(form, 3, 200 / 360)
      const state = motionState(1.1, motion, 3.1, 2)
      state.motion = motion
      assert.ok(Number.isFinite(envelopeAt(0.33, state.phase, shape, motion, 0.6)))
      assert.ok(planPixels(path, shape, state, { density: 0.6, pixelSize: 2, time: 1 }, colorAt, 2, 0.8).length > 0)
      assert.ok(planParticles(path, shape, state, { density: 0.6, time: 1 }, colorAt, 0.8).length > 0)
    }
  }
})

test('the injected host mounts one engine per card and mirrors state', () => {
  const source = BEAM_CANVAS_SOURCE
  assert.ok(source.includes('window.OrcaBeamFX'))
  assert.ok(source.includes('engine.mount(card'))
  assert.ok(source.includes('const states = new Map()'))
  assert.ok(source.includes("querySelectorAll('.native-chat-composer-card')"))
  assert.ok(source.includes("state.fx.destroy()"))
  assert.ok(source.includes("root.dataset.powertoolsBeamCanvas = 'on'"))
  assert.ok(source.includes('delete root.dataset.powertoolsBeamCanvas'))
  assert.ok(source.includes('prefers-reduced-motion'))
  assert.ok(source.includes("editor.matches(':focus')"))
  assert.ok(source.includes('const idleDim = () =>'))
  assert.ok(source.includes("=== 'dissipate'"))
  assert.ok(source.includes("=== 'sweep'"))
  assert.ok(source.includes('playOnce'))
  assert.ok(source.includes('dispose()'))
  // The host source is a valid expression the injector can evaluate.
  assert.doesNotThrow(() => new Function(BEAM_CANVAS_SOURCE))
})

test('the stroke layer batches colour/alpha runs instead of dotting', () => {
  assert.ok(ENGINE_SOURCE.includes('COLOR_BUCKETS'))
  assert.ok(ENGINE_SOURCE.includes('ALPHA_BUCKETS'))
  // Consecutive segments inside a bucket join one subpath, so round caps only
  // appear at run ends and a 1-2px line reads as continuous, not scalloped.
  assert.ok(ENGINE_SOURCE.includes('point.index !== previousIndex + 1'))
  assert.ok(ENGINE_SOURCE.includes('target.stroke()'))
  assert.ok(ENGINE_SOURCE.includes('COLOR_BUCKETS = 48'))
  assert.ok(ENGINE_SOURCE.includes('ALPHA_BUCKETS = 32'))
  // The deterministic frame driver lets the screenshot harness and tests
  // advance frames while the renderer is occluded.
  const engine = loadEngine()
  assert.equal(typeof engine._internals.tick, 'function')
})

test('one renderer drives both the composer and the panel preview', () => {
  const preview = readFileSync(
    new URL('../../panels/dashboard/beam-preview-canvas.js', import.meta.url),
    'utf8'
  )
  const html = readFileSync(
    new URL('../../panels/dashboard/index.html', import.meta.url),
    'utf8'
  )
  assert.ok(preview.includes('window.OrcaBeamFX'))
  assert.ok(preview.includes('engine.mount('))
  assert.ok(preview.includes('playOnce'))
  assert.ok(preview.includes("preview.dataset.canvas = 'on'"))
  const engineTag = html.indexOf('src="beam-fx.js"')
  const previewTag = html.indexOf('src="beam-preview-canvas.js"')
  assert.ok(engineTag > 0 && previewTag > engineTag, 'engine loads before the preview')
})
