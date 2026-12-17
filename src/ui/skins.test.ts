import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readSkinLibrary } from './skins'

test('loads the editable built-in skin library', () => {
  const skins = readSkinLibrary()
  assert.equal(skins.length, 12, `expected the twelve procedural skins, got ${skins.length}`)

  const ids = new Set(skins.map((skin) => skin.id))
  for (const id of [
    'frosted-crystal',
    'aurora-glass',
    'liquid-metal-skin',
    'pixel-neon',
    'nebula',
    'ripple',
    'obsidian',
    'dawn',
    'cyber',
    'jade',
    'silk',
    'lava'
  ]) {
    assert.ok(ids.has(id), `missing skin: ${id}`)
  }

  // The procedural presets ship gallery previews as public library entries.
  const crystal = skins.find((skin) => skin.id === 'frosted-crystal')
  assert.ok(crystal, 'missing skin: frosted-crystal')
  assert.equal(crystal.name, '冰晶霜华')
  assert.equal(crystal.nameEn, 'Frosted Crystal')
  assert.match(crystal.image, /^data:image\/svg\+xml/)
  for (const id of ['aurora-glass', 'liquid-metal-skin', 'pixel-neon', 'nebula', 'ripple', 'obsidian', 'dawn', 'cyber', 'jade', 'silk', 'lava']) {
    const entry = skins.find((skin) => skin.id === id)
    assert.ok(entry, `missing skin: ${id}`)
    assert.ok(entry.name.length > 0)
    assert.ok(entry.description && entry.description.length > 0)
    assert.match(entry.image, /^data:image\/svg\+xml/)
  }

  for (const skin of skins) {
    assert.match(skin.id, /^[a-z0-9][a-z0-9-]*$/)
    assert.ok(skin.name.length > 0)
    assert.match(skin.image, /^data:image\//)
    assert.ok(skin.veil !== undefined && skin.veil >= 0 && skin.veil <= 90)
  }
})
