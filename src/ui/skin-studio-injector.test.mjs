// Injector contract for the four procedural skins: activation, settings
// payload, static-image suppression and cleanup.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildSource, resolveSkinImage } from '../../tools/ui-inject.mjs'
import {
  PROCEDURAL_SKINS,
  buildSkinStudioDisposeSource,
  buildSkinStudioSource,
  proceduralSkinEnabled,
  skinStudioConfigFromUi
} from '../../tools/skin-studio-runtime.mjs'

const BASE = {
  compact: false,
  userBubble: false,
  composerBeam: false,
  sendEffect: false,
  approvalEffect: 'off',
  statusEffect: 'off',
  composerSkin: false,
  appBackground: false,
  sidebarBeam: false,
  orbEnabled: false,
  metal: { enabled: false },
  customCss: ''
}

test('only the four procedural presets activate the canvas path', () => {
  for (const preset of PROCEDURAL_SKINS) {
    assert.equal(
      proceduralSkinEnabled({ composerSkin: true, composerSkinPreset: preset }),
      true,
      `${preset} is procedural`
    )
    assert.equal(
      proceduralSkinEnabled({ composerSkin: false, composerSkinPreset: preset }),
      false,
      `${preset} respects the master switch`
    )
  }
  for (const preset of ['none', 'custom']) {
    assert.equal(
      proceduralSkinEnabled({ composerSkin: true, composerSkinPreset: preset }),
      false,
      `${preset} stays on the image path`
    )
  }
})

test('procedural presets never paint the static skins.json preview', () => {
  for (const preset of PROCEDURAL_SKINS) {
    assert.equal(
      resolveSkinImage({ composerSkin: true, composerSkinPreset: preset }),
      '',
      `${preset} is generated at runtime`
    )
  }
  assert.equal(
    resolveSkinImage({ composerSkin: true, composerSkinPreset: 'custom', composerSkinImage: '' }),
    '',
    'removed static frost has no preview image'
  )
  assert.equal(
    resolveSkinImage({ composerSkin: true, composerSkinPreset: 'none' }),
    '',
    'removed static paper has no preview image'
  )
  assert.match(
    resolveSkinImage({
      composerSkin: true,
      composerSkinPreset: 'custom',
      composerSkinImage: 'data:image/png;base64,AAAA'
    }),
    /^data:image\/png/
  )
})

test('settings carry every V3 material tuning key', () => {
  const settings = skinStudioConfigFromUi({
    composerSkinPreset: 'jade',
    nebulaDensity: 71,
    nebulaGlow: 62,
    nebulaStars: 43,
    nebulaBand: 58,
    rippleFrequency: 61,
    rippleCaustic: 57,
    rippleRefraction: 48,
    rippleFlow: 39,
    obsidianFacet: 64,
    obsidianWidth: 52,
    obsidianReflection: 73,
    obsidianSharpness: 56,
    dawnFog: 59,
    dawnSunGlow: 54,
    dawnHorizon: 47,
    dawnSunSize: 36,
    cyberCircuit: 51,
    cyberMatrix: 63,
    cyberFlicker: 28,
    cyberEdgeGlow: 66,
    jadeVein: 74,
    jadeMineral: 68,
    jadeGold: 42,
    jadeTranslucency: 77,
    silkFold: 53,
    silkFoldDepth: 44,
    silkSheen: 69,
    silkFlow: 38,
    lavaCrack: 58,
    lavaHeat: 72,
    lavaCrystal: 46,
    lavaGlow: 64
  })
  assert.equal(settings.skin, 'jade')
  for (const [key, value] of Object.entries({
    nebulaDensity: 71,
    nebulaGlow: 62,
    nebulaStars: 43,
    nebulaBand: 58,
    rippleFrequency: 61,
    rippleCaustic: 57,
    rippleRefraction: 48,
    rippleFlow: 39,
    obsidianFacet: 64,
    obsidianWidth: 52,
    obsidianReflection: 73,
    obsidianSharpness: 56,
    dawnFog: 59,
    dawnSunGlow: 54,
    dawnHorizon: 47,
    dawnSunSize: 36,
    cyberCircuit: 51,
    cyberMatrix: 63,
    cyberFlicker: 28,
    cyberEdgeGlow: 66,
    jadeVein: 74,
    jadeMineral: 68,
    jadeGold: 42,
    jadeTranslucency: 77,
    silkFold: 53,
    silkFoldDepth: 44,
    silkSheen: 69,
    silkFlow: 38,
    lavaCrack: 58,
    lavaHeat: 72,
    lavaCrystal: 46,
    lavaGlow: 64
  })) {
    assert.equal(settings[key], value, key)
  }
})

test('settings carry the shared, colour, placement and per-skin keys', () => {
  const settings = skinStudioConfigFromUi({
    composerSkinPreset: 'aurora-glass',
    skinPrimaryColor: '#AACCEE',
    skinSecondaryColor: '#334455',
    skinBackgroundOpacity: 70,
    skinMaterialStrength: 80,
    skinTextureDensity: 40,
    skinBorderWidth: 2.5,
    skinCornerRadius: 12,
    skinDecorationCoverage: 65,
    skinGlow: 55,
    skinPlacement: 'four-corners',
    skinMotion: 'twinkle',
    skinTrigger: 'working',
    composerSkinVeil: 40,
    auroraBandCount: 8,
    auroraFlowSpeed: 70,
    auroraColorBlend: 60,
    auroraWaveAmplitude: 35,
    metalSkinRoughness: 10,
    metalSkinReflection: 90,
    metalSkinDispersion: 40,
    metalSkinDeform: 50,
    pixelNeonSize: 6,
    pixelNeonDensity: 70,
    pixelNeonFlicker: 4,
    pixelNeonDecoration: 'planet'
  })
  assert.equal(settings.skin, 'aurora-glass')
  assert.equal(settings.color, '#AACCEE')
  assert.equal(settings.secondary, '#334455')
  assert.equal(settings.backgroundOpacity, 70)
  assert.equal(settings.materialStrength, 80)
  assert.equal(settings.textureDensity, 40)
  assert.equal(settings.borderWidth, 2.5)
  assert.equal(settings.cornerRadius, 12)
  assert.equal(settings.decorationCoverage, 65)
  assert.equal(settings.glow, 55)
  assert.equal(settings.placement, 'four-corners')
  assert.equal(settings.motion, 'twinkle')
  assert.equal(settings.trigger, 'working')
  assert.equal(settings.veil, 40)
  assert.equal(settings.auroraBandCount, 8)
  assert.equal(settings.auroraFlowSpeed, 70)
  assert.equal(settings.auroraColorBlend, 60)
  assert.equal(settings.auroraWaveAmplitude, 35)
  assert.equal(settings.metalSkinRoughness, 10)
  assert.equal(settings.metalSkinReflection, 90)
  assert.equal(settings.metalSkinDispersion, 40)
  assert.equal(settings.metalSkinDeform, 50)
  assert.equal(settings.pixelNeonSize, 6)
  assert.equal(settings.pixelNeonDensity, 70)
  assert.equal(settings.pixelNeonFlicker, 4)
  assert.equal(settings.pixelNeonDecoration, 'planet')

  // The crystal keeps its historic placement so old configs do not jump.
  const crystal = skinStudioConfigFromUi({
    composerSkinPreset: 'frosted-crystal',
    crystalPlacement: 'all',
    crystalMode: 'shimmer',
    crystalSize: 66,
    crystalRefraction: 44
  })
  assert.equal(crystal.skin, 'frosted-crystal')
  assert.equal(crystal.placement, 'all')
  assert.equal(crystal.mode, 'shimmer')
  assert.equal(crystal.size, 66)
  assert.equal(crystal.refraction, 44)
})

test('the injected source carries the engine and each preset setting', () => {
  for (const preset of PROCEDURAL_SKINS) {
    const source = buildSkinStudioSource({
      composerSkin: true,
      composerSkinPreset: preset,
      skinMotion: 'flow',
      skinTrigger: 'working'
    })
    assert.match(source, /OrcaSkinStudio/)
    assert.match(source, /OrcaFrostedCrystal/, 'historic global stays available')
    assert.match(source, /window\.__powertoolsCrystal = engine\.attach\(settings\)/)
    assert.match(source, /prefers-reduced-motion/)
    assert.match(source, /ResizeObserver/)
    assert.match(source, /IntersectionObserver/)
    assert.match(source, /requestAnimationFrame/)
    assert.match(source, /pointermove/)
    assert.match(source, /data-native-chat-working/)
    assert.match(source, /pt-crystal-canvas/)
    assert.match(source, /pt-skin-studio-canvas/)
    assert.ok(source.includes(`"skin":"${preset}"`), `${preset} settings reach the engine`)
    assert.ok(source.includes('"trigger":"working"'))
  }
})

test('buildSource gates the procedural attr for every preset', () => {
  for (const preset of PROCEDURAL_SKINS) {
    const on = buildSource({
      ...BASE,
      composerSkin: true,
      composerSkinPreset: preset
    })
    assert.match(on, /"powertoolsCrystal":"on"/, `${preset} turns the canvas attr on`)
    // The static composer background stays off: the canvas owns the effect.
    assert.match(on, /"powertoolsSkin":"off"/)
    assert.match(on, new RegExp(`"skin":"${preset}"`))
    assert.match(on, /removeItem\('powertools-crystal'\)/)
  }

  const off = buildSource({
    ...BASE,
    composerSkin: true,
    composerSkinPreset: 'custom'
  })
  assert.match(off, /"powertoolsCrystal":"off"/)
  assert.match(off, /__powertoolsCrystal\?\.dispose\?\.\(\)/)
  assert.match(off, /removeItem\('powertools-crystal'\)/)
  assert.match(off, /pt-skin-studio-canvas/)
})

test('dispose removes the controller, both canvas classes and storage', () => {
  const source = buildSkinStudioDisposeSource()
  assert.match(source, /__powertoolsCrystal\?\.dispose\?\.\(\)/)
  assert.match(source, /delete window\.__powertoolsCrystal/)
  assert.match(source, /\.pt-crystal-canvas/)
  assert.match(source, /\.pt-skin-studio-canvas/)
})
