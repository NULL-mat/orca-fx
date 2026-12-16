import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readSkinLibrary } from './skins'

test('loads the editable built-in skin library', () => {
  const skins = readSkinLibrary()
  assert.ok(skins.length >= 6, `expected at least 6 skins, got ${skins.length}`)

  const ids = new Set(skins.map((skin) => skin.id))
  for (const id of ['frost', 'paper', 'aurora', 'graphite', 'ocean', 'sunset']) {
    assert.ok(ids.has(id), `missing skin: ${id}`)
  }

  for (const skin of skins) {
    assert.match(skin.id, /^[a-z0-9][a-z0-9-]*$/)
    assert.ok(skin.name.length > 0)
    assert.match(skin.image, /^data:image\//)
    assert.ok(skin.veil !== undefined && skin.veil >= 0 && skin.veil <= 90)
  }
})
