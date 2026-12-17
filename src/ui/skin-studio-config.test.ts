// Skin studio configuration contract: defaults, bounded patches, per-key
// merging, legacy crystal compatibility, favourites and saved profiles.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { readUiConfig, writeUiConfig } from './config'
import { SKIN_STUDIO_DEFAULTS } from './skin-studio.ts'

function withConfig(config: Record<string, unknown>): {
  root: string
  env: NodeJS.ProcessEnv
  read: () => ReturnType<typeof readUiConfig>
} {
  const root = mkdtempSync(join(tmpdir(), 'orca-skin-studio-'))
  const dir = join(root, 'orca-fx')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'ui-config.json'), JSON.stringify({ version: 1, ...config }))
  const env = { ORCA_USER_DATA_PATH: root } as NodeJS.ProcessEnv
  return { root, env, read: () => readUiConfig(env) }
}

test('skin studio defaults ship with every procedural key', () => {
  const fixture = withConfig({})
  try {
    const config = fixture.read()
    for (const [key, value] of Object.entries(SKIN_STUDIO_DEFAULTS)) {
      assert.deepEqual(config[key], value, `default ${key}`)
    }
    assert.equal(config.composerSkinPreset, 'frosted-crystal')
    assert.equal(config.composerSkin, false)
  } finally {
    rmSync(fixture.root, { recursive: true, force: true })
  }
})

test('skin studio patches clamp and validate each family', () => {
  const fixture = withConfig({
    skinPrimaryColor: '#ABCDEF',
    skinSecondaryColor: 'violet',
    skinBackgroundOpacity: 200,
    skinMaterialStrength: -3,
    skinTextureDensity: 99.5,
    skinBorderWidth: 9,
    skinCornerRadius: 90,
    skinDecorationCoverage: 300,
    skinGlow: -20,
    skinPlacement: 'middle',
    skinMotion: 'spin',
    skinTrigger: 'never',
    crystalSize: 999,
    crystalRefraction: -1,
    auroraBandCount: 30,
    auroraFlowSpeed: 101,
    auroraColorBlend: -1,
    auroraWaveAmplitude: 55,
    metalSkinRoughness: 120,
    metalSkinReflection: -4,
    metalSkinDispersion: 33,
    metalSkinDeform: 200,
    pixelNeonSize: 99,
    pixelNeonDensity: 120,
    pixelNeonFlicker: 12,
    pixelNeonDecoration: 'dragon'
  })
  try {
    const config = fixture.read()
    assert.equal(config.skinPrimaryColor, '#abcdef')
    assert.equal(config.skinSecondaryColor, SKIN_STUDIO_DEFAULTS.skinSecondaryColor)
    assert.equal(config.skinBackgroundOpacity, 100)
    assert.equal(config.skinMaterialStrength, 0)
    assert.equal(config.skinTextureDensity, 99.5)
    assert.equal(config.skinBorderWidth, 6)
    assert.equal(config.skinCornerRadius, 40)
    assert.equal(config.skinDecorationCoverage, 100)
    assert.equal(config.skinGlow, 0)
    assert.equal(config.skinPlacement, SKIN_STUDIO_DEFAULTS.skinPlacement)
    assert.equal(config.skinMotion, SKIN_STUDIO_DEFAULTS.skinMotion)
    assert.equal(config.skinTrigger, SKIN_STUDIO_DEFAULTS.skinTrigger)
    assert.equal(config.crystalSize, 100)
    assert.equal(config.crystalRefraction, 0)
    assert.equal(config.auroraBandCount, 10)
    assert.equal(config.auroraFlowSpeed, 100)
    assert.equal(config.auroraColorBlend, 0)
    assert.equal(config.auroraWaveAmplitude, 55)
    assert.equal(config.metalSkinRoughness, 100)
    assert.equal(config.metalSkinReflection, 0)
    assert.equal(config.metalSkinDispersion, 33)
    assert.equal(config.metalSkinDeform, 100)
    assert.equal(config.pixelNeonSize, 16)
    assert.equal(config.pixelNeonDensity, 100)
    assert.equal(config.pixelNeonFlicker, 10)
    assert.equal(config.pixelNeonDecoration, 'none')
  } finally {
    rmSync(fixture.root, { recursive: true, force: true })
  }
})

test('studio patches merge one key at a time and persist', () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-skin-studio-merge-'))
  const env = { ORCA_USER_DATA_PATH: root } as NodeJS.ProcessEnv
  try {
    const first = writeUiConfig(
      {
        composerSkinPreset: 'aurora-glass',
        skinPrimaryColor: '#8ad8f0',
        auroraBandCount: 7,
        auroraFlowSpeed: 62
      },
      env
    )
    assert.equal(first.composerSkinPreset, 'aurora-glass')
    assert.equal(first.skinPrimaryColor, '#8ad8f0')
    assert.equal(first.auroraBandCount, 7)
    assert.equal(first.auroraFlowSpeed, 62)
    assert.equal(first.auroraColorBlend, SKIN_STUDIO_DEFAULTS.auroraColorBlend)

    const second = writeUiConfig(
      { auroraBandCount: 3, metalSkinReflection: 90, pixelNeonDecoration: 'star' },
      env
    )
    assert.equal(second.auroraBandCount, 3)
    assert.equal(second.auroraFlowSpeed, 62, 'other aurora keys survive')
    assert.equal(second.skinPrimaryColor, '#8ad8f0')
    assert.equal(second.metalSkinReflection, 90)
    assert.equal(second.pixelNeonDecoration, 'star')
    assert.equal(second.composerSkinPreset, 'aurora-glass')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('legacy crystal-only configs map onto the shared studio keys', () => {
  const fixture = withConfig({
    composerSkin: true,
    composerSkinPreset: 'frosted-crystal',
    crystalColor: '#A8D8EC',
    crystalDensity: 72,
    crystalPlacement: 'all',
    crystalMode: 'shimmer',
    crystalSize: 70,
    crystalRefraction: 44
  })
  try {
    const config = fixture.read()
    // New shared keys derive from the historic crystal config.
    assert.equal(config.skinPrimaryColor, '#a8d8ec')
    assert.equal(config.skinPlacement, 'four-corners')
    // The crystal keeps every old value.
    assert.equal(config.crystalColor, '#a8d8ec')
    assert.equal(config.crystalDensity, 72)
    assert.equal(config.crystalPlacement, 'all')
    assert.equal(config.crystalMode, 'shimmer')
    assert.equal(config.crystalSize, 70)
    assert.equal(config.crystalRefraction, 44)
  } finally {
    rmSync(fixture.root, { recursive: true, force: true })
  }
})

test('a crystal colour patch also updates the shared primary colour', () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-skin-studio-sync-'))
  const env = { ORCA_USER_DATA_PATH: root } as NodeJS.ProcessEnv
  try {
    const config = writeUiConfig({ crystalColor: '#ccddee' }, env)
    assert.equal(config.crystalColor, '#ccddee')
    assert.equal(config.skinPrimaryColor, '#ccddee')

    // An explicit shared colour wins over the legacy key.
    const explicit = writeUiConfig(
      { crystalColor: '#112233', skinPrimaryColor: '#445566' },
      env
    )
    assert.equal(explicit.crystalColor, '#112233')
    assert.equal(explicit.skinPrimaryColor, '#445566')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('favourites and saved profiles are bounded and sanitised', () => {
  const fixture = withConfig({
    skinFavorites: [
      'aurora-glass',
      'aurora-glass',
      'pixel-neon',
      'Bad Id!',
      'liquid-metal-skin',
      ...Array.from({ length: 20 }, (_, index) => `extra-${index}`)
    ],
    skinCustomProfiles: {
      'aurora-glass': {
        auroraBandCount: 99,
        auroraFlowSpeed: -2,
        skinPrimaryColor: '#ABCDEF',
        crystalColor: '#123456',
        unknownKey: 'ignored'
      },
      'bad id': { auroraBandCount: 4 },
      'pixel-neon': { pixelNeonDensity: 300, pixelNeonDecoration: 'cat' }
    }
  })
  try {
    const config = fixture.read()
    assert.ok(config.skinFavorites.includes('aurora-glass'))
    assert.equal(
      config.skinFavorites.filter((id: string) => id === 'aurora-glass').length,
      1,
      'favourites are de-duplicated'
    )
    assert.ok(config.skinFavorites.length <= 16)
    assert.ok(!config.skinFavorites.includes('Bad Id!'))
    assert.equal(config.skinCustomProfiles['aurora-glass'].auroraBandCount, 10)
    assert.equal(config.skinCustomProfiles['aurora-glass'].auroraFlowSpeed, 0)
    assert.equal(config.skinCustomProfiles['aurora-glass'].skinPrimaryColor, '#abcdef')
    assert.equal(config.skinCustomProfiles['aurora-glass'].crystalColor, '#123456')
    assert.equal(config.skinCustomProfiles['aurora-glass'].unknownKey, undefined)
    assert.equal(config.skinCustomProfiles['bad id'], undefined)
    assert.equal(config.skinCustomProfiles['pixel-neon'].pixelNeonDensity, 100)
    assert.equal(config.skinCustomProfiles['pixel-neon'].pixelNeonDecoration, 'cat')
  } finally {
    rmSync(fixture.root, { recursive: true, force: true })
  }
})

test('every procedural preset id is accepted by the skin selector', () => {
  for (const preset of [
    'frosted-crystal',
    'aurora-glass',
    'liquid-metal-skin',
    'pixel-neon'
  ]) {
    const fixture = withConfig({ composerSkinPreset: preset })
    try {
      assert.equal(fixture.read().composerSkinPreset, preset)
    } finally {
      rmSync(fixture.root, { recursive: true, force: true })
    }
  }
})
