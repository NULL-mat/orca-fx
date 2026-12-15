import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { buildSource, resolveSkinImage } from '../../tools/ui-inject.mjs'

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
  assert.match(source, /visibilitychange/)
  assert.match(source, /powertoolsPaused/)
  assert.match(source, /--pt-skin-image/)
  assert.match(source, /--pt-skin-veil/)
  assert.match(source, /data:image\/svg\+xml/)
})

test('pauses injected animations only while the page is hidden', () => {
  const css = readFileSync(
    new URL('../../tools/powertools-ui.css', import.meta.url),
    'utf8'
  )
  assert.match(css, /data-powertools-paused="on"/)
  assert.match(css, /animation-play-state:\s*paused/)
})
