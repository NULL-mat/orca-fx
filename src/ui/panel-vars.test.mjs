// The panel reads compact/bubble values from the worker config; the injector
// publishes them as CSS custom properties and dataset gates. These checks pin
// the mapping so a renamed variable is caught without a browser.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildSource } from '../../tools/ui-inject.mjs'

test('buildSource publishes the compact layout variables and gate', () => {
  const on = buildSource({
    compact: true,
    compactFontSize: 14,
    compactLineHeight: 1.45,
    compactFontWeight: 500,
    compactCodeFontSize: 13,
    compactGap: 6,
    compactParagraphGap: 0.4
  })
  for (const fragment of [
    '"--pt-compact-font-size":"14px"',
    '"--pt-compact-line-height":"1.45"',
    '"--pt-compact-font-weight":"500"',
    '"--pt-compact-code-font-size":"13px"',
    '"--pt-compact-gap":"6px"',
    '"--pt-compact-paragraph-gap":"0.4em"',
    '"powertoolsCompact":"on"'
  ]) {
    assert.ok(on.includes(fragment), `buildSource publishes ${fragment}`)
  }

  const off = buildSource({ compact: false, composerBeam: true })
  assert.ok(off.includes('"powertoolsCompact":"off"'))
})

test('buildSource publishes the user bubble variables for preset and custom colours', () => {
  const preset = buildSource({
    userBubble: true,
    bubblePreset: 'ocean',
    bubbleOpacity: 42,
    bubbleBorder: true
  })
  for (const fragment of [
    '"powertoolsBubble":"on"',
    '"--pt-bubble-color":"#2563eb"',
    '"--pt-bubble-opacity":"42%"',
    '"--pt-bubble-border":"#2563eb"',
    '"--pt-bubble-text":"#ffffff"'
  ]) {
    assert.ok(preset.includes(fragment), `buildSource publishes ${fragment}`)
  }

  // A custom colour overrides the preset and a light colour flips the text.
  const custom = buildSource({
    userBubble: true,
    bubblePreset: 'custom',
    bubbleColor: '#f8fafc',
    bubbleOpacity: 20,
    bubbleBorder: false
  })
  assert.ok(custom.includes('"--pt-bubble-color":"#f8fafc"'))
  assert.ok(custom.includes('"--pt-bubble-text":"#111827"'))
  assert.ok(custom.includes('"--pt-bubble-border":"transparent"'))
  // The bubble switch gate stays independent from the preset.
  assert.ok(buildSource({ userBubble: false, composerBeam: true }).includes('"powertoolsBubble":"off"'))
})
