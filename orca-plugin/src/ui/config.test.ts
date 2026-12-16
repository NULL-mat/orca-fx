import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { readUiConfig } from './config'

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

test('the thinking orb defaults match the panel reset group', () => {
  const fixture = withConfig({})
  try {
    const config = fixture.read()
    assert.equal(config.orbEnabled, true)
    assert.equal(config.orbStyle, 'working')
    assert.equal(config.orbSize, 32)
    assert.equal(config.orbGravity, false)
    assert.equal(config.orbColor, 'coolWhite')
    assert.equal(config.orbCustomColor, '#dbeafe')
    assert.equal(config.orbSpeed, 1)
    assert.equal(config.orbGlow, 62)
    assert.equal(config.orbReplaceSpinner, true)
  } finally {
    rmSync(fixture.root, { recursive: true, force: true })
  }
})

test('accepts the nine orb styles and falls back for unknown ones', () => {
  for (const style of [
    'working',
    'searching',
    'solving',
    'listening',
    'connecting',
    'composing',
    'breathing',
    'weaving',
    'shaping'
  ]) {
    const fixture = withConfig({ orbStyle: style })
    try {
      assert.equal(fixture.read().orbStyle, style)
    } finally {
      rmSync(fixture.root, { recursive: true, force: true })
    }
  }

  const bad = withConfig({ orbStyle: 'wobbling' })
  try {
    assert.equal(bad.read().orbStyle, 'working')
  } finally {
    rmSync(bad.root, { recursive: true, force: true })
  }
})

test('accepts only 20/32/64 px orb sizes', () => {
  for (const size of [20, 32, 64]) {
    const fixture = withConfig({ orbSize: size })
    try {
      assert.equal(fixture.read().orbSize, size)
    } finally {
      rmSync(fixture.root, { recursive: true, force: true })
    }
  }
  for (const size of [24, 48, 'large', null]) {
    const fixture = withConfig({ orbSize: size })
    try {
      assert.equal(fixture.read().orbSize, 32)
    } finally {
      rmSync(fixture.root, { recursive: true, force: true })
    }
  }
})

test('bounds orb speed and glow, and validates the custom colour', () => {
  const extremes = withConfig({
    orbSpeed: 9,
    orbGlow: -20,
    orbGravity: true,
    orbEnabled: false,
    orbReplaceSpinner: false
  })
  try {
    const config = extremes.read()
    assert.equal(config.orbSpeed, 2.5)
    assert.equal(config.orbGlow, 0)
    assert.equal(config.orbGravity, true)
    assert.equal(config.orbEnabled, false)
    assert.equal(config.orbReplaceSpinner, false)
  } finally {
    rmSync(extremes.root, { recursive: true, force: true })
  }

  const low = withConfig({ orbSpeed: 0.01, orbGlow: 200 })
  try {
    const config = low.read()
    assert.equal(config.orbSpeed, 0.25)
    assert.equal(config.orbGlow, 100)
  } finally {
    rmSync(low.root, { recursive: true, force: true })
  }

  const colour = withConfig({ orbColor: 'custom', orbCustomColor: '#ABCDEF' })
  try {
    const config = colour.read()
    assert.equal(config.orbColor, 'custom')
    assert.equal(config.orbCustomColor, '#abcdef')
  } finally {
    rmSync(colour.root, { recursive: true, force: true })
  }

  const badColour = withConfig({ orbColor: 'neon', orbCustomColor: 'red' })
  try {
    const config = badColour.read()
    assert.equal(config.orbColor, 'coolWhite')
    assert.equal(config.orbCustomColor, '#dbeafe')
  } finally {
    rmSync(badColour.root, { recursive: true, force: true })
  }
})
