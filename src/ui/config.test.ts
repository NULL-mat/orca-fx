import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { readUiConfig, readUiStatus, uiStatusBarState, writeUiConfig, writeUiStatus } from './config'

const TINY =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nWQAAAAASUVORK5CYII='

function withConfig(config: Record<string, unknown>): {
  root: string
  read: () => ReturnType<typeof readUiConfig>
  write: (patch: Parameters<typeof writeUiConfig>[0]) => ReturnType<typeof writeUiConfig>
} {
  const root = mkdtempSync(join(tmpdir(), 'orca-skin-'))
  const dir = join(root, 'orca-fx')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'ui-config.json'), JSON.stringify({ version: 1, ...config }))
  const env = { ORCA_USER_DATA_PATH: root } as NodeJS.ProcessEnv
  return {
    root,
    read: () => readUiConfig(env),
    write: (patch) => writeUiConfig(patch, env)
  }
}

test('migrates the legacy plugin data directory once', () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-fx-migrate-'))
  try {
    const legacy = join(root, 'agy-powertools')
    mkdirSync(legacy, { recursive: true })
    writeFileSync(
      join(legacy, 'ui-config.json'),
      JSON.stringify({ version: 1, beamSuccess: true })
    )
    writeFileSync(join(legacy, 'audit.jsonl'), '{"v":1}\n')

    const config = readUiConfig({ ORCA_USER_DATA_PATH: root } as NodeJS.ProcessEnv)
    assert.equal(config.beamSuccess, true)
    assert.ok(existsSync(join(root, 'orca-fx', 'ui-config.json')))
    assert.ok(existsSync(join(root, 'orca-fx', 'audit.jsonl')))
    // Process-owned files are not copied into the new folder.
    assert.equal(existsSync(join(root, 'orca-fx', 'ui-inject.lock')), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('reads a bounded custom composer skin', () => {
  const fixture = withConfig({
    composerSkin: true,
    composerSkinPreset: 'custom',
    composerSkinImage: TINY,
    composerSkinVeil: 42
  })
  try {
    const config = fixture.read()
    assert.equal(config.composerSkin, true)
    assert.equal(config.composerSkinPreset, 'custom')
    assert.equal(config.composerSkinImage, TINY)
    assert.equal(config.composerSkinVeil, 42)
  } finally {
    rmSync(fixture.root, { recursive: true, force: true })
  }
})

test('drops an oversized image and clamps the veil', () => {
  const fixture = withConfig({
    composerSkinPreset: 'custom',
    composerSkinImage: `data:image/png;base64,${'A'.repeat(200000)}`,
    composerSkinVeil: 200
  })
  try {
    const config = fixture.read()
    assert.equal(config.composerSkinImage, '')
    assert.equal(config.composerSkinVeil, 90)
  } finally {
    rmSync(fixture.root, { recursive: true, force: true })
  }
})

test('accepts library skin ids and rejects malformed ones', () => {
  const good = withConfig({ composerSkinPreset: 'nebula' })
  try {
    assert.equal(good.read().composerSkinPreset, 'nebula')
  } finally {
    rmSync(good.root, { recursive: true, force: true })
  }

  const bad = withConfig({ composerSkinPreset: 'Bad Id!' })
  try {
    assert.equal(bad.read().composerSkinPreset, 'frosted-crystal')
  } finally {
    rmSync(bad.root, { recursive: true, force: true })
  }

  // A valid-looking id that is not in the editable library falls back instead
  // of leaving an orphan gallery card with no image.
  const missing = withConfig({ composerSkinPreset: 'missing-skin' })
  try {
    assert.equal(missing.read().composerSkinPreset, 'frosted-crystal')
  } finally {
    rmSync(missing.root, { recursive: true, force: true })
  }
})

test('clamps compact and bubble numeric options', () => {
  const low = withConfig({
    compactFontSize: 1,
    compactLineHeight: 0,
    compactFontWeight: 10,
    compactCodeFontSize: 1,
    compactGap: -4,
    compactParagraphGap: -1,
    bubbleOpacity: -10
  })
  try {
    const config = low.read()
    assert.equal(config.compactFontSize, 12)
    assert.equal(config.compactLineHeight, 1.2)
    assert.equal(config.compactFontWeight, 300)
    assert.equal(config.compactCodeFontSize, 10)
    assert.equal(config.compactGap, 0)
    assert.equal(config.compactParagraphGap, 0)
    assert.equal(config.bubbleOpacity, 0)
  } finally {
    rmSync(low.root, { recursive: true, force: true })
  }

  const high = withConfig({
    compactFontSize: 99,
    compactLineHeight: 9,
    compactFontWeight: 9000,
    compactCodeFontSize: 99,
    compactGap: 99,
    compactParagraphGap: 9,
    bubbleOpacity: 999
  })
  try {
    const config = high.read()
    assert.equal(config.compactFontSize, 18)
    assert.equal(config.compactLineHeight, 1.8)
    assert.equal(config.compactFontWeight, 700)
    assert.equal(config.compactCodeFontSize, 16)
    assert.equal(config.compactGap, 12)
    assert.equal(config.compactParagraphGap, 0.6)
    assert.equal(config.bubbleOpacity, 100)
  } finally {
    rmSync(high.root, { recursive: true, force: true })
  }
})

test('keeps a known beam trigger and falls back for an unknown one', () => {
  const good = withConfig({ beamTrigger: 'working' })
  try {
    assert.equal(good.read().beamTrigger, 'working')
  } finally {
    rmSync(good.root, { recursive: true, force: true })
  }

  const bad = withConfig({ beamTrigger: 'sometimes' })
  try {
    assert.equal(bad.read().beamTrigger, 'focus')
  } finally {
    rmSync(bad.root, { recursive: true, force: true })
  }
})

test('accepts every decoupled beam enum and falls back per field', () => {
  const good = withConfig({
    beamMotion: 'wave',
    beamForm: 'multi',
    beamQuality: 'pixel',
    beamTheme: 'sunset',
    beamEnd: 'dissipate',
    beamDirection: 'ccw'
  })
  try {
    const config = good.read()
    assert.equal(config.beamMotion, 'wave')
    assert.equal(config.beamForm, 'multi')
    assert.equal(config.beamQuality, 'pixel')
    assert.equal(config.beamTheme, 'sunset')
    assert.equal(config.beamEnd, 'dissipate')
    assert.equal(config.beamDirection, 'ccw')
  } finally {
    rmSync(good.root, { recursive: true, force: true })
  }

  const bad = withConfig({
    beamMotion: 'explode',
    beamForm: 'blocky',
    beamQuality: 'hologram',
    beamTheme: 'solar',
    beamEnd: 'vanish',
    beamDirection: 'sideways'
  })
  try {
    const config = bad.read()
    assert.equal(config.beamMotion, 'rotate')
    assert.equal(config.beamForm, 'wide')
    assert.equal(config.beamQuality, 'smooth')
    assert.equal(config.beamTheme, 'aurora')
    assert.equal(config.beamEnd, 'fade')
    assert.equal(config.beamDirection, 'cw')
  } finally {
    rmSync(bad.root, { recursive: true, force: true })
  }
})

test('clamps every continuous beam parameter', () => {
  const low = withConfig({
    beamLength: 0,
    beamBrightness: -10,
    beamGlow: -10,
    beamTrail: -10,
    beamOpacity: -10,
    beamParticleDensity: -10,
    beamPixelSize: 0,
    beamPixelDensity: -10,
    beamFlickerRate: -1
  })
  try {
    const config = low.read()
    assert.equal(config.beamLength, 12)
    assert.equal(config.beamBrightness, 0)
    assert.equal(config.beamGlow, 0)
    assert.equal(config.beamTrail, 0)
    assert.equal(config.beamOpacity, 0)
    assert.equal(config.beamParticleDensity, 0)
    assert.equal(config.beamPixelSize, 1)
    assert.equal(config.beamPixelDensity, 0)
    assert.equal(config.beamFlickerRate, 0)
  } finally {
    rmSync(low.root, { recursive: true, force: true })
  }

  const high = withConfig({
    beamLength: 999,
    beamBrightness: 999,
    beamGlow: 999,
    beamTrail: 999,
    beamOpacity: 999,
    beamParticleDensity: 999,
    beamPixelSize: 9,
    beamPixelDensity: 999,
    beamFlickerRate: 99
  })
  try {
    const config = high.read()
    assert.equal(config.beamLength, 360)
    assert.equal(config.beamBrightness, 100)
    assert.equal(config.beamGlow, 100)
    assert.equal(config.beamTrail, 100)
    assert.equal(config.beamOpacity, 100)
    assert.equal(config.beamParticleDensity, 100)
    assert.equal(config.beamPixelSize, 3)
    assert.equal(config.beamPixelDensity, 100)
    assert.equal(config.beamFlickerRate, 10)
  } finally {
    rmSync(high.root, { recursive: true, force: true })
  }
})

test('maps a legacy beamPalette onto a theme without breaking saved configs', () => {
  const legacy = withConfig({ beamPalette: 'neon' })
  try {
    const config = legacy.read()
    assert.equal(config.beamPalette, 'neon')
    assert.equal(config.beamTheme, 'cyber')
  } finally {
    rmSync(legacy.root, { recursive: true, force: true })
  }

  // An explicit theme always wins over the legacy palette.
  const explicit = withConfig({ beamPalette: 'neon', beamTheme: 'ocean' })
  try {
    assert.equal(explicit.read().beamTheme, 'ocean')
  } finally {
    rmSync(explicit.root, { recursive: true, force: true })
  }
})

test('defaults the decoupled beam system and keeps the green sweep off', () => {
  const fixture = withConfig({})
  try {
    const config = fixture.read()
    assert.equal(config.beamMotion, 'rotate')
    assert.equal(config.beamForm, 'wide')
    assert.equal(config.beamQuality, 'smooth')
    assert.equal(config.beamTheme, 'aurora')
    assert.equal(config.beamEnd, 'fade')
    assert.equal(config.beamDirection, 'cw')
    assert.equal(config.beamLength, 120)
    assert.equal(config.beamBrightness, 70)
    assert.equal(config.beamGlow, 45)
    assert.equal(config.beamTrail, 60)
    assert.equal(config.beamOpacity, 80)
    assert.equal(config.beamParticleDensity, 40)
    assert.equal(config.beamPixelSize, 2)
    assert.equal(config.beamPixelDensity, 50)
    assert.equal(config.beamFlickerRate, 2)
    assert.equal(config.beamSuccess, false)
  } finally {
    rmSync(fixture.root, { recursive: true, force: true })
  }
})

test('keeps a known send effect style and clamps its duration', () => {
  const good = withConfig({
    sendEffect: true,
    sendEffectStyle: 'sweep',
    sendEffectDuration: 900
  })
  try {
    const config = good.read()
    assert.equal(config.sendEffect, true)
    assert.equal(config.sendEffectStyle, 'sweep')
    assert.equal(config.sendEffectDuration, 900)
  } finally {
    rmSync(good.root, { recursive: true, force: true })
  }

  const bad = withConfig({ sendEffectStyle: 'sparkle', sendEffectDuration: 20 })
  try {
    const config = bad.read()
    assert.equal(config.sendEffectStyle, 'pulse')
    assert.equal(config.sendEffectDuration, 280)
  } finally {
    rmSync(bad.root, { recursive: true, force: true })
  }
})

test('defaults the approval effect to pulse and accepts the known styles', () => {
  const defaults = withConfig({})
  try {
    assert.equal(defaults.read().approvalEffect, 'pulse')
  } finally {
    rmSync(defaults.root, { recursive: true, force: true })
  }

  for (const style of ['pulse', 'sweep', 'glow', 'off']) {
    const fixture = withConfig({ approvalEffect: style })
    try {
      assert.equal(fixture.read().approvalEffect, style)
    } finally {
      rmSync(fixture.root, { recursive: true, force: true })
    }
  }

  const bad = withConfig({ approvalEffect: 'sparkle' })
  try {
    assert.equal(bad.read().approvalEffect, 'pulse')
  } finally {
    rmSync(bad.root, { recursive: true, force: true })
  }
})

test('status signal defaults to the per-state particle mapping and migrates legacy styles', () => {
  const defaults = withConfig({})
  try {
    const config = defaults.read()
    assert.equal(config.statusEffect, 'particle')
    assert.equal(config.statusFxMode, 'perState')
    assert.equal(config.statusFxPosition, 'both')
    assert.equal(config.statusFxThickness, 4)
    assert.equal(config.statusFxBrightness, 65)
    assert.equal(config.statusFxSpeed, 45)
    assert.deepEqual(config.statusFxMapping.working, { style: 'particle' })
    assert.deepEqual(config.statusFxMapping.waiting, { style: 'pixel' })
    assert.equal(config.sidebarStyle, 'particle')
    assert.equal(config.sidebarPosition, 'both')
  } finally {
    rmSync(defaults.root, { recursive: true, force: true })
  }

  for (const style of ['fiber', 'pulse', 'soft', 'particle', 'history', 'static']) {
    const fixture = withConfig({ statusEffect: style })
    try {
      assert.equal(fixture.read().statusEffect, style)
    } finally {
      rmSync(fixture.root, { recursive: true, force: true })
    }
  }

  // Old sweep / glow drawings map onto their closest independent motifs; the
  // migration keeps a uniform mode so an existing look does not jump states.
  for (const [legacy, mapped] of [
    ['sweep', 'fiber'],
    ['glow', 'soft']
  ]) {
    const fixture = withConfig({ statusEffect: legacy })
    try {
      const config = fixture.read()
      assert.equal(config.statusEffect, mapped)
      assert.equal(config.statusFxMode, 'uniform')
    } finally {
      rmSync(fixture.root, { recursive: true, force: true })
    }
  }

  const bad = withConfig({ statusEffect: 'sparkle' })
  try {
    assert.equal(bad.read().statusEffect, 'particle')
  } finally {
    rmSync(bad.root, { recursive: true, force: true })
  }
})

test('uniform and per-state status config never overwrite each other', () => {
  const fixture = withConfig({})
  try {
    fixture.write({ statusEffect: 'comet', statusFxMode: 'uniform' })
    fixture.write({
      statusFxMapping: { working: { style: 'aurora', color: '#112233' } }
    })
    const config = fixture.read()
    assert.equal(config.statusEffect, 'comet')
    assert.equal(config.statusFxMode, 'uniform')
    assert.deepEqual(config.statusFxMapping.working, { style: 'aurora', color: '#112233' })
    assert.deepEqual(config.statusFxMapping.failed, { style: 'static' })
  } finally {
    rmSync(fixture.root, { recursive: true, force: true })
  }
})

test('Orca background defaults to off with the nebula preset, 55% veil and full texture', () => {
  const fixture = withConfig({})
  try {
    const config = fixture.read()
    assert.equal(config.appBackground, false)
    assert.equal(config.appBackgroundScope, 'both')
    assert.equal(config.appBackgroundPreset, 'nebula')
    assert.equal(config.appBackgroundImage, '')
    assert.equal(config.appBackgroundVeil, 55)
    assert.equal(config.appBackgroundTexture, 100)
    assert.equal(config.appBackgroundMotion, false)
  } finally {
    rmSync(fixture.root, { recursive: true, force: true })
  }
})

test('accepts every background scope and falls back for an unknown one', () => {
  for (const scope of ['both', 'chat', 'sidebar']) {
    const fixture = withConfig({ appBackgroundScope: scope })
    try {
      assert.equal(fixture.read().appBackgroundScope, scope)
    } finally {
      rmSync(fixture.root, { recursive: true, force: true })
    }
  }

  const bad = withConfig({ appBackgroundScope: 'window' })
  try {
    assert.equal(bad.read().appBackgroundScope, 'both')
  } finally {
    rmSync(bad.root, { recursive: true, force: true })
  }
})

test('accepts library, quiet, none and custom background presets', () => {
  for (const preset of [
    'nebula',
    'dawn',
    'silk',
    'quiet-graphite',
    'quiet-sage',
    'quiet-moon',
    'quiet-coffee',
    'quiet-ink',
    'quiet-silk',
    'none',
    'custom'
  ]) {
    const fixture = withConfig({ appBackgroundPreset: preset })
    try {
      assert.equal(fixture.read().appBackgroundPreset, preset)
    } finally {
      rmSync(fixture.root, { recursive: true, force: true })
    }
  }

  for (const preset of ['missing-skin', 'Bad Id!', 42, 'quiet-unknown', 'graphite']) {
    const fixture = withConfig({ appBackgroundPreset: preset })
    try {
      assert.equal(fixture.read().appBackgroundPreset, 'nebula')
    } finally {
      rmSync(fixture.root, { recursive: true, force: true })
    }
  }
})

test('validates quiet texture strength and slow motion and migrates old configs', () => {
  // A config written before the quiet controls existed keeps its old preset
  // and reads the new fields from defaults.
  const legacy = withConfig({
    appBackground: true,
    appBackgroundPreset: 'quiet-ink',
    appBackgroundVeil: 48
  })
  try {
    const config = legacy.read()
    assert.equal(config.appBackgroundPreset, 'quiet-ink')
    assert.equal(config.appBackgroundVeil, 48)
    assert.equal(config.appBackgroundTexture, 100)
    assert.equal(config.appBackgroundMotion, false)
  } finally {
    rmSync(legacy.root, { recursive: true, force: true })
  }

  const clamped = withConfig({
    appBackground: true,
    appBackgroundPreset: 'quiet-silk',
    appBackgroundTexture: 260,
    appBackgroundMotion: true
  })
  try {
    const config = clamped.read()
    assert.equal(config.appBackgroundTexture, 100)
    assert.equal(config.appBackgroundMotion, true)
  } finally {
    rmSync(clamped.root, { recursive: true, force: true })
  }

  const low = withConfig({ appBackgroundTexture: -30 })
  try {
    assert.equal(low.read().appBackgroundTexture, 0)
  } finally {
    rmSync(low.root, { recursive: true, force: true })
  }
})

test('quiet background fields persist without resetting other values', () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-quiet-bg-'))
  const env = { ORCA_USER_DATA_PATH: root } as NodeJS.ProcessEnv
  try {
    const first = writeUiConfig(
      {
        appBackground: true,
        appBackgroundScope: 'chat',
        appBackgroundPreset: 'quiet-coffee',
        appBackgroundVeil: 64,
        appBackgroundTexture: 72,
        appBackgroundMotion: true
      },
      env
    )
    assert.equal(first.appBackgroundPreset, 'quiet-coffee')
    assert.equal(first.appBackgroundTexture, 72)
    assert.equal(first.appBackgroundMotion, true)

    const second = writeUiConfig({ appBackgroundVeil: 30 }, env)
    assert.equal(second.appBackgroundVeil, 30)
    assert.equal(second.appBackgroundScope, 'chat')
    assert.equal(second.appBackgroundPreset, 'quiet-coffee')
    assert.equal(second.appBackgroundTexture, 72)
    assert.equal(second.appBackgroundMotion, true)

    const third = writeUiConfig({ appBackgroundPreset: 'quiet-moon' }, env)
    assert.equal(third.appBackgroundPreset, 'quiet-moon')
    assert.equal(third.appBackgroundTexture, 72)
    assert.equal(third.appBackgroundMotion, true)
    assert.equal(third.appBackgroundScope, 'chat')

    const reread = readUiConfig(env)
    assert.equal(reread.appBackgroundPreset, 'quiet-moon')
    assert.equal(reread.appBackgroundVeil, 30)
    assert.equal(reread.appBackgroundTexture, 72)
    assert.equal(reread.appBackgroundMotion, true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('clamps the background veil and keeps a bounded custom image', () => {
  const fixture = withConfig({
    appBackground: true,
    appBackgroundPreset: 'custom',
    appBackgroundImage: TINY,
    appBackgroundVeil: 200
  })
  try {
    const config = fixture.read()
    assert.equal(config.appBackground, true)
    assert.equal(config.appBackgroundImage, TINY)
    assert.equal(config.appBackgroundVeil, 90)
  } finally {
    rmSync(fixture.root, { recursive: true, force: true })
  }

  const low = withConfig({ appBackgroundVeil: -20 })
  try {
    assert.equal(low.read().appBackgroundVeil, 0)
  } finally {
    rmSync(low.root, { recursive: true, force: true })
  }
})

test('drops an oversized or malformed background image', () => {
  const oversized = withConfig({
    appBackgroundPreset: 'custom',
    appBackgroundImage: `data:image/png;base64,${'A'.repeat(200000)}`
  })
  try {
    assert.equal(oversized.read().appBackgroundImage, '')
  } finally {
    rmSync(oversized.root, { recursive: true, force: true })
  }

  const malformed = withConfig({
    appBackgroundPreset: 'custom',
    appBackgroundImage: 'https://example.com/background.png'
  })
  try {
    assert.equal(malformed.read().appBackgroundImage, '')
  } finally {
    rmSync(malformed.root, { recursive: true, force: true })
  }
})

test('reads thinking orb defaults and validates its enums and bounds', () => {
  const defaults = withConfig({})
  try {
    const config = defaults.read()
    assert.equal(config.orbEnabled, true)
    assert.equal(config.orbStyle, 'working')
    assert.equal(config.orbSize, 32)
    assert.equal(config.orbGravity, false)
    assert.equal(config.orbColor, 'coolWhite')
    assert.equal(config.orbSpeed, 1)
    assert.equal(config.orbGlow, 62)
  } finally {
    rmSync(defaults.root, { recursive: true, force: true })
  }

  const shaped = withConfig({
    orbStyle: 'shaping',
    orbSize: 20,
    orbColor: 'custom',
    orbCustomColor: '#ABCDEF',
    orbSpeed: 9,
    orbGlow: -5,
    orbReplaceSpinner: false
  })
  try {
    const config = shaped.read()
    assert.equal(config.orbStyle, 'shaping')
    assert.equal(config.orbSize, 20)
    assert.equal(config.orbColor, 'custom')
    assert.equal(config.orbCustomColor, '#abcdef')
    assert.equal(config.orbSpeed, 2.5)
    assert.equal(config.orbGlow, 0)
    assert.equal(config.orbReplaceSpinner, false)
  } finally {
    rmSync(shaped.root, { recursive: true, force: true })
  }

  const bad = withConfig({ orbStyle: 'wobble', orbSize: 48, orbColor: 'neon' })
  try {
    const config = bad.read()
    assert.equal(config.orbStyle, 'working')
    assert.equal(config.orbSize, 32)
    assert.equal(config.orbColor, 'coolWhite')
  } finally {
    rmSync(bad.root, { recursive: true, force: true })
  }
})

test('liquid metal defaults are sanitised on read', () => {
  const defaults = withConfig({})
  try {
    const config = defaults.read()
    assert.equal(config.metal.material, 'silver')
    assert.equal(config.metal.surface, 'rim')
    assert.equal(config.metal.motion, 'flow')
    assert.equal(config.metal.reflection, 0.78)
    assert.equal(config.metal.roughness, null)
  } finally {
    rmSync(defaults.root, { recursive: true, force: true })
  }

  const bad = withConfig({
    metal: {
      material: 'unobtainium',
      surface: 'chrome',
      motion: 'spin',
      trigger: 'never',
      reflection: 9,
      roughness: -3
    }
  })
  try {
    const config = bad.read()
    assert.equal(config.metal.material, 'silver')
    assert.equal(config.metal.surface, 'rim')
    assert.equal(config.metal.motion, 'flow')
    assert.equal(config.metal.trigger, 'always')
    assert.equal(config.metal.reflection, 1)
    assert.equal(config.metal.roughness, 0)
  } finally {
    rmSync(bad.root, { recursive: true, force: true })
  }
})

test('metal patches merge key by key and null restores defaults', () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-metal-'))
  const env = { ORCA_USER_DATA_PATH: root } as NodeJS.ProcessEnv
  try {
    const first = writeUiConfig({ metal: { material: 'gold', haloRange: 30 } }, env)
    assert.equal(first.metal.material, 'gold')
    assert.equal(first.metal.haloRange, 30)
    // A material change follows that material's finish (null = follow preset).
    assert.equal(first.metal.roughness, null)
    assert.equal(first.metal.dispersion, 0.06)

    const second = writeUiConfig({ metal: { roughness: 0.75 } }, env)
    assert.equal(second.metal.roughness, 0.75)
    assert.equal(second.metal.material, 'gold')

    const reset = writeUiConfig({ metal: null }, env)
    assert.equal(reset.metal.material, 'silver')
    assert.equal(reset.metal.roughness, null)

    // "Restore defaults" keeps the master switch: a person who turned the
    // effect off must not have it turned back on by a reset.
    writeUiConfig({ metal: { enabled: false } }, env)
    const disabledReset = writeUiConfig({ metal: null }, env)
    assert.equal(disabledReset.metal.enabled, false)
    assert.equal(disabledReset.metal.material, 'silver')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('frosted crystal defaults are stored with the skin config', () => {
  const fixture = withConfig({})
  try {
    const config = fixture.read()
    assert.equal(config.crystalColor, '#bfe4f2')
    assert.equal(config.crystalDensity, 55)
    assert.equal(config.crystalOpacity, 62)
    assert.equal(config.crystalReach, 52)
    assert.equal(config.crystalGrain, 45)
    assert.equal(config.crystalComplexity, 58)
    assert.equal(config.crystalPlacement, 'diagonal')
    assert.equal(config.crystalMode, 'static')
  } finally {
    rmSync(fixture.root, { recursive: true, force: true })
  }
})

test('frosted crystal controls are clamped and validated', () => {
  const fixture = withConfig({
    crystalColor: '#ABCDEF',
    crystalDensity: 999,
    crystalOpacity: -10,
    crystalReach: 'wide',
    crystalGrain: 250,
    crystalComplexity: 12,
    crystalPlacement: 'all',
    crystalMode: 'shimmer'
  })
  try {
    const config = fixture.read()
    assert.equal(config.crystalColor, '#abcdef')
    assert.equal(config.crystalDensity, 100)
    assert.equal(config.crystalOpacity, 0)
    assert.equal(config.crystalReach, 52)
    assert.equal(config.crystalGrain, 100)
    assert.equal(config.crystalComplexity, 12)
    assert.equal(config.crystalPlacement, 'all')
    assert.equal(config.crystalMode, 'shimmer')
  } finally {
    rmSync(fixture.root, { recursive: true, force: true })
  }

  const bad = withConfig({
    crystalColor: 'ice-blue',
    crystalPlacement: 'middle',
    crystalMode: 'spin'
  })
  try {
    const config = bad.read()
    assert.equal(config.crystalColor, '#bfe4f2')
    assert.equal(config.crystalPlacement, 'diagonal')
    assert.equal(config.crystalMode, 'static')
  } finally {
    rmSync(bad.root, { recursive: true, force: true })
  }
})

test('frosted crystal patches persist one field at a time', () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-crystal-'))
  const env = { ORCA_USER_DATA_PATH: root } as NodeJS.ProcessEnv
  try {
    const first = writeUiConfig(
      {
        composerSkin: true,
        composerSkinPreset: 'frosted-crystal',
        crystalColor: '#a8d8ec',
        crystalDensity: 72
      },
      env
    )
    assert.equal(first.composerSkinPreset, 'frosted-crystal')
    assert.equal(first.crystalColor, '#a8d8ec')
    assert.equal(first.crystalDensity, 72)
    assert.equal(first.crystalMode, 'static')

    const second = writeUiConfig({ crystalMode: 'grow', crystalPlacement: 'all' }, env)
    assert.equal(second.crystalMode, 'grow')
    assert.equal(second.crystalPlacement, 'all')
    assert.equal(second.crystalColor, '#a8d8ec')
    assert.equal(second.crystalDensity, 72)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('readUiStatus keeps the reconnecting state distinct from failures', () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-status-'))
  const env = { ORCA_USER_DATA_PATH: root } as NodeJS.ProcessEnv
  try {
    writeUiStatus(
      {
        connected: false,
        reconnecting: true,
        appliedAt: null,
        targets: 0,
        error: '调试端口 64379 无法连接',
        version: null
      },
      env
    )
    const reconnecting = readUiStatus(env)
    assert.equal(reconnecting.connected, false)
    assert.equal(reconnecting.reconnecting, true)
    assert.equal(uiStatusBarState(reconnecting, true).tone, 'accent')
    assert.match(uiStatusBarState(reconnecting, true).tooltip, /正在重新连接/)
    assert.match(uiStatusBarState(reconnecting, false).tooltip, /reconnecting/i)

    writeUiStatus(
      {
        connected: true,
        reconnecting: false,
        appliedAt: 123,
        targets: 2,
        error: null,
        version: null
      },
      env
    )
    const connected = readUiStatus(env)
    assert.equal(connected.connected, true)
    assert.equal(connected.reconnecting, false)
    assert.equal(uiStatusBarState(connected, true).tone, 'success')

    // A legacy status file without the new field defaults to not reconnecting.
    writeFileSync(
      join(root, 'orca-fx', 'ui-status.json'),
      JSON.stringify({ connected: false, appliedAt: null, targets: 0, error: null })
    )
    const legacy = readUiStatus(env)
    assert.equal(legacy.reconnecting, false)
    assert.equal(uiStatusBarState(legacy, true).tone, 'neutral')
    assert.match(uiStatusBarState(legacy, true).tooltip, /注入器未连接/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('readUiStatus returns plain JSON diagnostics without undefined fields', () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-status-json-'))
  const env = { ORCA_USER_DATA_PATH: root } as NodeJS.ProcessEnv
  try {
    mkdirSync(join(root, 'orca-fx'), { recursive: true })
    writeFileSync(
      join(root, 'orca-fx', 'ui-status.json'),
      JSON.stringify({
        connected: true,
        reconnecting: false,
        appliedAt: 123,
        targets: 1,
        error: null,
        diagnostics: {
          selectors: {
            checkedAt: 1,
            editor: true,
            orb: {
              version: 2,
              style: 'working',
              size: 32,
              particles: 0,
              paused: true,
              reason: 'no-engine',
              mount: 'none',
              host: false,
              working: false,
              enabled: true
            }
          }
        }
      })
    )
    const status = readUiStatus(env)
    const walk = (value: unknown, path: string): void => {
      if (value === undefined) assert.fail(`undefined value at ${path}`)
      if (!value || typeof value !== 'object') return
      if (Array.isArray(value)) {
        value.forEach((item, index) => walk(item, `${path}[${index}]`))
        return
      }
      for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
        walk(item, `${path}.${key}`)
      }
    }
    walk(status, 'status')
    // Every optional field that was absent stays omitted instead of `undefined`.
    const orb = status.diagnostics?.selectors?.orb
    assert.ok(orb)
    assert.equal('color' in orb, false)
    assert.equal('family' in orb, false)
    assert.equal('dpr' in orb, false)
    assert.equal(JSON.parse(JSON.stringify(status)).diagnostics.selectors.orb.style, 'working')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('frost & snow patches merge without resetting the other controls', () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-frost-snow-'))
  const env = { ORCA_USER_DATA_PATH: root } as NodeJS.ProcessEnv
  try {
    const first = writeUiConfig(
      {
        frostSnow: true,
        frostSnowMotion: 'twinkle',
        frostSnowForm: 'crystal',
        frostSnowColor: '#A8D8EC',
        frostSnowCount: 48
      },
      env
    )
    assert.equal(first.frostSnow, true)
    assert.equal(first.frostSnowMotion, 'twinkle')
    assert.equal(first.frostSnowForm, 'crystal')
    assert.equal(first.frostSnowColor, '#a8d8ec')
    assert.equal(first.frostSnowCount, 48)
    // Untouched controls keep their shipped defaults.
    assert.equal(first.frostSnowPlacement, 'top')
    assert.equal(first.frostSnowRelief, 55)

    const second = writeUiConfig(
      { frostSnowPlacement: 'corners', frostSnowCount: 999, frostSnowTheme: 'neon' },
      env
    )
    assert.equal(second.frostSnowPlacement, 'corners')
    assert.equal(second.frostSnowCount, 60)
    assert.equal(second.frostSnowTheme, 'ice')
    assert.equal(second.frostSnowMotion, 'twinkle')
    assert.equal(second.frostSnowColor, '#a8d8ec')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('advanced bubble skins sanitize, persist and keep legacy presets readable', () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-bubble-skin-'))
  const env = { ORCA_USER_DATA_PATH: root } as NodeJS.ProcessEnv
  try {
    const first = writeUiConfig(
      {
        userBubble: true,
        bubblePreset: 'plum',
        bubbleSkin: 'whale',
        bubbleSkinIntensity: 140,
        bubbleSkinOpacity: 20,
        bubbleSkinGlow: 55,
        bubbleSkinSpeed: 9,
        bubbleSkinOverflow: true,
        bubbleSkinAnimated: false,
        bubbleSkinBorder: false,
        bubbleSkinTheme: 'light',
        bubbleSkinParams: { whale: { swimSpeed: 1.7, dust: 999 } }
      },
      env
    )
    assert.equal(first.bubbleSkin, 'whale')
    assert.equal(first.bubbleSkinIntensity, 100)
    assert.equal(first.bubbleSkinOpacity, 20)
    assert.equal(first.bubbleSkinGlow, 55)
    assert.equal(first.bubbleSkinSpeed, 4)
    assert.equal(first.bubbleSkinOverflow, true)
    assert.equal(first.bubbleSkinAnimated, false)
    assert.equal(first.bubbleSkinBorder, false)
    assert.equal(first.bubbleSkinTheme, 'light')
    assert.equal(first.bubbleSkinParams.whale.swimSpeed, 1.7)
    assert.equal(first.bubbleSkinParams.whale.dust, 100)
    // Every other skin keeps its own defaults so switching never loses values.
    assert.ok(first.bubbleSkinParams.blackhole.diskSpeed > 0)
    assert.equal(first.bubblePreset, 'plum', 'the legacy preset stays readable')

    const second = writeUiConfig(
      { bubbleSkin: 'not-a-skin', bubbleSkinParams: { whale: { swimSpeed: 0.5 } } },
      env
    )
    assert.equal(second.bubbleSkin, 'off')
    assert.equal(second.bubbleSkinParams.whale.swimSpeed, 0.5)
    assert.equal(second.bubblePreset, 'plum')

    // A config written before the advanced skins still reads without them.
    writeFileSync(
      join(root, 'orca-fx', 'ui-config.json'),
      JSON.stringify({
        version: 1,
        userBubble: true,
        bubblePreset: 'sage',
        bubbleColor: '#16a34a',
        bubbleOpacity: 40
      })
    )
    const legacy = readUiConfig(env)
    assert.equal(legacy.bubbleSkin, 'off')
    assert.equal(legacy.bubblePreset, 'sage')
    assert.equal(legacy.bubbleSkinIntensity, 80)
    assert.equal(Object.keys(legacy.bubbleSkinParams).length, 24)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
