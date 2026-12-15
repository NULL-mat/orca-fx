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
