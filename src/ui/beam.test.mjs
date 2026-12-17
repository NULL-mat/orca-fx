// Pure mapping tests for the decoupled composer beam. The injector resolves
// every axis into attributes and CSS custom properties; the browser only has to
// paint them, so these checks catch enum, theme and clamp regressions early.
import assert from 'node:assert/strict'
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
  assert.equal(beam.vars['--pt-beam-length'], '120deg')
  assert.equal(beam.vars['--pt-beam-pixel-size'], '2px')
  assert.equal(beam.attrs.powertoolsBeamMotion, 'rotate')
  assert.equal(beam.attrs.powertoolsBeamQuality, 'smooth')
  assert.equal(beam.attrs.powertoolsBeamTheme, 'aurora')
  assert.equal(beam.attrs.powertoolsBeamSuccess, 'off')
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

test('buildSource removes the canvas toggle when the feature is off', () => {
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

test('canvas runtime mirrors form, density, pixel opacity and idle end', () => {
  // Form changes the drawn stroke, not only the CSS ring.
  assert.ok(BEAM_CANVAS_SOURCE.includes('renderWidth:'))
  assert.ok(BEAM_CANVAS_SOURCE.includes('renderLength:'))
  assert.ok(BEAM_CANVAS_SOURCE.includes('opts.renderWidth * 0.8'))
  assert.ok(BEAM_CANVAS_SOURCE.includes('opts.renderLength / TAU'))

  // A zero density must remove the layer instead of leaving a floor of it.
  assert.ok(BEAM_CANVAS_SOURCE.includes('opts.particleDensity <= 0'))
  assert.ok(BEAM_CANVAS_SOURCE.includes('if (density <= 0) return;'))
  // Pixel-only quality must still respect the opacity slider.
  assert.ok(BEAM_CANVAS_SOURCE.includes('idleDim() * opts.opacity'))
  assert.ok(BEAM_CANVAS_SOURCE.includes('brightness * dim'))
  assert.ok(
    BEAM_CANVAS_SOURCE.includes('Math.max(0, Math.min(1, brightness * dim))'),
    'opacity 0 really clears the pixel layer'
  )
  assert.ok(BEAM_CANVAS_SOURCE.includes("opts.form === 'multi' ? 3"))

  // Reduced motion / hidden card pause, and the canvas tag lets CSS fall back.
  assert.ok(BEAM_CANVAS_SOURCE.includes("root.dataset.powertoolsBeamCanvas = 'on'"))
  assert.ok(BEAM_CANVAS_SOURCE.includes('delete root.dataset.powertoolsBeamCanvas'))
  assert.ok(BEAM_CANVAS_SOURCE.includes('state.visible'))
  assert.ok(
    BEAM_CANVAS_SOURCE.includes("editor.matches(':focus')"),
    'canvas focus gate matches the CSS :focus gate'
  )
  assert.ok(BEAM_CANVAS_SOURCE.includes("motionQuery.addEventListener('change', sync)"))
  assert.ok(BEAM_CANVAS_SOURCE.includes('if (!state.visible || !triggerActive(card))'))

  // Leaving the canvas qualities tears the overlay down from the attribute
  // observer, not only on the next body mutation.
  const observer = BEAM_CANVAS_SOURCE.slice(
    BEAM_CANVAS_SOURCE.indexOf('rootObserver = new MutationObserver'),
    BEAM_CANVAS_SOURCE.indexOf("document.addEventListener('scroll'")
  )
  assert.ok(observer.includes('sync();'), 'quality change runs the full sync')

  // Idle end styling is shared with CSS.
  assert.ok(BEAM_CANVAS_SOURCE.includes('const idleDim = () =>'))
  assert.ok(BEAM_CANVAS_SOURCE.includes("=== 'dissipate'"))
})
