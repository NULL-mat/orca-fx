import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildSource, resolveBackgroundImage, resolveSkinImage } from '../../tools/ui-inject.mjs'

test('resolves built-in and custom composer skins', () => {
  assert.equal(resolveSkinImage({ composerSkin: false, composerSkinPreset: 'frost' }), '')
  assert.match(
    resolveSkinImage({ composerSkin: true, composerSkinPreset: 'frost' }),
    /^data:image\/svg\+xml/
  )
  assert.match(
    resolveSkinImage({ composerSkin: true, composerSkinPreset: 'paper' }),
    /^data:image\/svg\+xml/
  )
  assert.match(
    resolveSkinImage({ composerSkin: true, composerSkinPreset: 'aurora' }),
    /^data:image\/svg\+xml/
  )
  assert.equal(resolveSkinImage({ composerSkin: true, composerSkinPreset: 'none' }), '')
  assert.equal(resolveSkinImage({ composerSkin: true, composerSkinPreset: 'missing-skin' }), '')
  // The procedural preset has a gallery preview, but the composer must never
  // paint that static image: its canvas overlay owns the real effect.
  assert.equal(
    resolveSkinImage({ composerSkin: true, composerSkinPreset: 'frosted-crystal' }),
    ''
  )

  const custom = 'data:image/webp;base64,AAAA'
  assert.equal(
    resolveSkinImage({
      composerSkin: true,
      composerSkinPreset: 'custom',
      composerSkinImage: custom
    }),
    custom
  )
  assert.equal(
    resolveSkinImage({
      composerSkin: true,
      composerSkinPreset: 'custom',
      composerSkinImage: ''
    }),
    ''
  )
})

test('buildSource publishes the skin attribute and image variable', () => {
  const source = buildSource({
    compact: true,
    userBubble: false,
    composerBeam: false,
    composerSkin: true,
    composerSkinPreset: 'frost',
    composerSkinImage: '',
    composerSkinVeil: 40,
    sidebarBeam: false,
    customCss: '',
    beamPalette: 'aurora',
    sidebarPalette: 'sync',
    sidebarStyle: 'sweep',
    beamSpeed: 1,
    beamWidth: 2,
    beamIdleFade: true,
    beamTrigger: 'working',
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
  })
  assert.match(source, /powertoolsSkin/)
  assert.match(source, /powertoolsBeamTrigger/)
  assert.match(source, /--pt-skin-image/)
  assert.match(source, /--pt-skin-veil/)
  assert.match(source, /data:image\/svg\+xml/)
})

test('resolves built-in, none and custom background images', () => {
  assert.equal(
    resolveBackgroundImage({ appBackground: false, appBackgroundPreset: 'frost' }),
    ''
  )
  assert.match(
    resolveBackgroundImage({ appBackground: true, appBackgroundPreset: 'aurora' }),
    /^data:image\/svg\+xml/
  )
  assert.match(
    resolveBackgroundImage({ appBackground: true, appBackgroundPreset: 'ocean' }),
    /^data:image\/svg\+xml/
  )
  assert.equal(resolveBackgroundImage({ appBackground: true, appBackgroundPreset: 'none' }), '')
  assert.equal(
    resolveBackgroundImage({ appBackground: true, appBackgroundPreset: 'missing-skin' }),
    ''
  )

  const custom = 'data:image/webp;base64,BBBB'
  assert.equal(
    resolveBackgroundImage({
      appBackground: true,
      appBackgroundPreset: 'custom',
      appBackgroundImage: custom
    }),
    custom
  )
  assert.equal(
    resolveBackgroundImage({
      appBackground: true,
      appBackgroundPreset: 'custom',
      appBackgroundImage: ''
    }),
    ''
  )
})

test('buildSource publishes the background attrs and variables', () => {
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

  const source = buildSource({
    ...base,
    appBackground: true,
    appBackgroundPreset: 'aurora',
    appBackgroundScope: 'sidebar',
    appBackgroundVeil: 60
  })
  assert.match(source, /"powertoolsBackground":"on"/)
  assert.match(source, /"powertoolsBackgroundScope":"sidebar"/)
  assert.match(source, /"--pt-bg-image":"url\(/)
  assert.match(source, /"--pt-bg-veil":"60%"/)
  assert.match(source, /data:image\/svg\+xml/)

  // `none` keeps the surfaces untouched: the attribute stays off, no image.
  const none = buildSource({
    ...base,
    compact: true,
    appBackground: true,
    appBackgroundPreset: 'none'
  })
  assert.match(none, /"powertoolsBackground":"off"/)
  assert.match(none, /"--pt-bg-image":"none"/)

  // The panel falls back to these presets when the switch is turned on with
  // nothing to paint; they must produce real images in the injector.
  assert.match(
    resolveBackgroundImage({ appBackground: true, appBackgroundPreset: 'aurora' }),
    /^data:image\/svg\+xml/
  )
  assert.match(
    resolveSkinImage({ composerSkin: true, composerSkinPreset: 'frost' }),
    /^data:image\/svg\+xml/
  )
  const fallback = buildSource({
    ...base,
    appBackground: true,
    appBackgroundPreset: 'aurora',
    composerSkin: true,
    composerSkinPreset: 'frost'
  })
  assert.match(fallback, /"powertoolsBackground":"on"/)
  assert.match(fallback, /"powertoolsSkin":"on"/)
  assert.match(fallback, /"--pt-bg-image":"url\(/)
  assert.match(fallback, /"--pt-skin-image":"url\(/)
})

test('buildSource removes background attrs and variables when disabled', () => {
  const source = buildSource({
    compact: false,
    userBubble: false,
    composerBeam: false,
    sendEffect: false,
    approvalEffect: 'off',
    statusEffect: 'off',
    composerSkin: false,
    appBackground: false,
    sidebarBeam: false,
    customCss: ''
  })
  assert.match(source, /powertoolsBackground'/)
  assert.match(source, /powertoolsBackgroundScope'/)
  assert.match(source, /--pt-bg-image/)
  assert.match(source, /--pt-bg-veil/)
  assert.match(source, /removeItem\('powertools-ui-css'\)/)
})

test('buildSource publishes every decoupled beam attribute and variable', () => {
  const source = buildSource({
    compact: false,
    userBubble: false,
    composerBeam: true,
    sendEffect: false,
    approvalEffect: 'off',
    statusEffect: 'off',
    composerSkin: false,
    appBackground: false,
    sidebarBeam: false,
    customCss: '',
    beamPalette: 'neon',
    beamSpeed: 1.5,
    beamWidth: 3,
    beamIdleFade: true,
    beamTrigger: 'working',
    beamMotion: 'wave',
    beamForm: 'multi',
    beamQuality: 'pixel',
    beamTheme: 'sunset',
    beamEnd: 'dissipate',
    beamDirection: 'ccw',
    beamLength: 210,
    beamBrightness: 88,
    beamGlow: 64,
    beamTrail: 72,
    beamOpacity: 66,
    beamParticleDensity: 55,
    beamPixelSize: 3,
    beamPixelDensity: 61,
    beamFlickerRate: 4.5,
    beamSuccess: true
  })
  for (const fragment of [
    /"powertoolsBeamMotion":"wave"/,
    /"powertoolsBeamForm":"multi"/,
    /"powertoolsBeamQuality":"pixel"/,
    /"powertoolsBeamTheme":"sunset"/,
    /"powertoolsBeamEnd":"dissipate"/,
    /"powertoolsBeamDirection":"ccw"/,
    /"powertoolsBeamTrigger":"working"/,
    /"powertoolsBeamSuccess":"on"/,
    /"--pt-beam-length":"210deg"/,
    /"--pt-beam-pixel-size":"3px"/,
    /"--pt-beam-pixel-density":"61"/,
    /"--pt-beam-opacity":"0.66"/,
    /"--pt-beam-trail":"72"/
  ]) {
    assert.match(source, fragment)
  }
  // The quality renderer is part of the injected source and is disposed with it.
  assert.match(source, /__powertoolsBeamCanvas/)
  assert.match(source, /pt-beam-canvas/)
  assert.match(source, /prefers-reduced-motion/)
  assert.match(source, /requestAnimationFrame/)
  assert.match(source, /cancelAnimationFrame/)
  assert.match(source, /ResizeObserver/)
  assert.match(source, /dispose\(\)/)
})

test('buildSource removes the beam canvas and attributes when disabled', () => {
  const source = buildSource({
    compact: false,
    userBubble: false,
    composerBeam: false,
    sendEffect: false,
    approvalEffect: 'off',
    statusEffect: 'off',
    composerSkin: false,
    appBackground: false,
    sidebarBeam: false,
    customCss: ''
  })
  for (const key of [
    'powertoolsBeamMotion',
    'powertoolsBeamForm',
    'powertoolsBeamQuality',
    'powertoolsBeamTheme',
    'powertoolsBeamEnd',
    'powertoolsBeamDirection',
    'powertoolsBeamSuccess'
  ]) {
    assert.ok(source.includes(`'${key}'`), `cleanup deletes ${key}`)
  }
  assert.match(source, /__powertoolsBeamCanvas\?\.dispose\?\.\(\)/)
  assert.match(source, /\.pt-beam-canvas[\s\S]{0,220}\.forEach/)
  assert.match(source, /\.pt-ambient-canvas/)
})

test('injects the frosted crystal runtime only for its preset', () => {
  const base = {
    compact: false,
    userBubble: false,
    composerBeam: false,
    sendEffect: false,
    approvalEffect: 'off',
    statusEffect: 'off',
    appBackground: false,
    sidebarBeam: false,
    customCss: '',
    crystalColor: '#bfe4f2',
    crystalDensity: 70,
    crystalOpacity: 55,
    crystalReach: 60,
    crystalGrain: 40,
    crystalComplexity: 65,
    crystalPlacement: 'all',
    crystalMode: 'shimmer'
  }
  const active = buildSource({
    ...base,
    composerSkin: true,
    composerSkinPreset: 'frosted-crystal'
  })
  assert.match(active, /"powertoolsCrystal":"on"/)
  // The static gallery preview stays out of the composer background path.
  assert.match(active, /"powertoolsSkin":"off"/)
  assert.match(active, /OrcaFrostedCrystal/)
  assert.match(active, /__powertoolsCrystal/)
  assert.match(active, /powertools-crystal/)
  assert.match(active, /pt-crystal-canvas/)
  assert.match(active, /prefers-reduced-motion/)
  assert.match(active, /ResizeObserver/)
  assert.match(active, /IntersectionObserver/)
  assert.match(active, /requestAnimationFrame/)
  assert.match(active, /"placement":"all"/)
  assert.match(active, /"mode":"shimmer"/)

  // Another skin is still enabled, so the injector must dispose the overlay.
  const other = buildSource({
    ...base,
    composerSkin: true,
    composerSkinPreset: 'frost'
  })
  assert.match(other, /"powertoolsCrystal":"off"/)
  assert.match(other, /__powertoolsCrystal\?\.dispose\?\.\(\)/)
  assert.match(other, /removeItem\('powertools-crystal'\)/)

  const off = buildSource({ ...base, composerSkin: false })
  assert.match(off, /'powertoolsCrystal'/)
  assert.match(off, /__powertoolsCrystal\?\.dispose\?\.\(\)/)
  assert.match(off, /removeItem\('powertools-crystal'\)/)
  assert.match(off, /\.pt-crystal-canvas/)
})
