import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { readUiConfig, writeUiConfig } from './config'

const TINY =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nWQAAAAASUVORK5CYII='

function withConfig(config: Record<string, unknown>): {
  root: string
  read: () => ReturnType<typeof readUiConfig>
} {
  const root = mkdtempSync(join(tmpdir(), 'orca-skin-'))
  const dir = join(root, 'agy-powertools')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'ui-config.json'), JSON.stringify({ version: 1, ...config }))
  return {
    root,
    read: () => readUiConfig({ ORCA_USER_DATA_PATH: root } as NodeJS.ProcessEnv)
  }
}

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
  const good = withConfig({ composerSkinPreset: 'aurora' })
  try {
    assert.equal(good.read().composerSkinPreset, 'aurora')
  } finally {
    rmSync(good.root, { recursive: true, force: true })
  }

  const bad = withConfig({ composerSkinPreset: 'Bad Id!' })
  try {
    assert.equal(bad.read().composerSkinPreset, 'frost')
  } finally {
    rmSync(bad.root, { recursive: true, force: true })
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

test('defaults the status bar effect to sweep and accepts the known styles', () => {
  const defaults = withConfig({})
  try {
    assert.equal(defaults.read().statusEffect, 'sweep')
  } finally {
    rmSync(defaults.root, { recursive: true, force: true })
  }

  for (const style of ['sweep', 'pulse', 'glow', 'off']) {
    const fixture = withConfig({ statusEffect: style })
    try {
      assert.equal(fixture.read().statusEffect, style)
    } finally {
      rmSync(fixture.root, { recursive: true, force: true })
    }
  }

  const bad = withConfig({ statusEffect: 'sparkle' })
  try {
    assert.equal(bad.read().statusEffect, 'sweep')
  } finally {
    rmSync(bad.root, { recursive: true, force: true })
  }
})

test('liquid metal defaults are sanitised on read', () => {
  const defaults = withConfig({})
  try {
    const config = defaults.read()
    assert.equal(config.metal.material, 'liquid-silver')
    assert.equal(config.metal.component, 'circle')
    assert.equal(config.metal.surface, 'border')
    assert.equal(config.metal.motion, 'ring-sweep')
    assert.equal(config.metal.reflectionStrength, 0.78)
  } finally {
    rmSync(defaults.root, { recursive: true, force: true })
  }

  const bad = withConfig({
    metal: {
      component: 'hexagon',
      material: 'unobtainium',
      surface: 'chrome',
      motion: 'spin',
      trigger: 'never',
      reflectionStrength: 9,
      roughness: -3
    }
  })
  try {
    const config = bad.read()
    assert.equal(config.metal.component, 'circle')
    assert.equal(config.metal.material, 'liquid-silver')
    assert.equal(config.metal.surface, 'border')
    assert.equal(config.metal.motion, 'ring-sweep')
    assert.equal(config.metal.trigger, 'always')
    assert.equal(config.metal.reflectionStrength, 1)
    assert.equal(config.metal.roughness, 0)
  } finally {
    rmSync(bad.root, { recursive: true, force: true })
  }
})

test('metal patches merge key by key and null restores defaults', () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-metal-'))
  const env = { ORCA_USER_DATA_PATH: root } as NodeJS.ProcessEnv
  try {
    const first = writeUiConfig(
      { metal: { component: 'text', material: 'liquid-gold', glowRange: 30 } },
      env
    )
    assert.equal(first.metal.component, 'text')
    assert.equal(first.metal.material, 'liquid-gold')
    assert.equal(first.metal.glowRange, 30)

    const second = writeUiConfig({ metal: { roughness: 0.75 } }, env)
    assert.equal(second.metal.roughness, 0.75)
    assert.equal(second.metal.component, 'text', 'partial metal patches keep earlier values')
    assert.equal(second.metal.material, 'liquid-gold')

    const reset = writeUiConfig({ metal: null }, env)
    assert.equal(reset.metal.component, 'circle')
    assert.equal(reset.metal.material, 'liquid-silver')
    assert.equal(reset.metal.roughness, 0.28)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
