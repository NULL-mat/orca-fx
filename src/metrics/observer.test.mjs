import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  COMPOSER_OBSERVER_SOURCE,
  OBSERVER_DEBOUNCE_MS,
  OBSERVER_DISCOVERY_MS,
  OBSERVER_IDLE_MS,
  SEND_EFFECT_SOURCE,
  buildDiagnosticsSource,
  buildSource
} from '../../tools/ui-inject.mjs'

const UI_CSS = readFileSync(
  new URL('../../tools/powertools-ui.css', import.meta.url),
  'utf8'
)

test('composer observer source compiles and stays scoped to the composer', () => {
  assert.doesNotThrow(() => new Function(COMPOSER_OBSERVER_SOURCE))
  assert.doesNotThrow(() => new Function(buildDiagnosticsSource()))

  // Mutations must be observed on the composer container, not the document.
  assert.match(COMPOSER_OBSERVER_SOURCE, /observer\.observe\(boundContainer/)
  assert.doesNotMatch(COMPOSER_OBSERVER_SOURCE, /observer\.observe\(document/)
  assert.match(COMPOSER_OBSERVER_SOURCE, /MutationObserver/)
  assert.match(COMPOSER_OBSERVER_SOURCE, /clearTimeout\(debounceTimer\)/)
  assert.match(COMPOSER_OBSERVER_SOURCE, /clearInterval\(discoveryTimer\)/)
  assert.match(COMPOSER_OBSERVER_SOURCE, /powertoolsComposerIdle/)
  assert.match(COMPOSER_OBSERVER_SOURCE, /removeEventListener/)
  assert.ok(OBSERVER_DEBOUNCE_MS > 0)
  assert.ok(OBSERVER_IDLE_MS > OBSERVER_DEBOUNCE_MS)
  assert.ok(OBSERVER_DISCOVERY_MS > OBSERVER_IDLE_MS)
})

test('send effect source compiles and detects real composer submissions', () => {
  assert.doesNotThrow(() => new Function(SEND_EFFECT_SOURCE))
  assert.match(SEND_EFFECT_SOURCE, /__powertoolsSendEffect/)
  assert.match(SEND_EFFECT_SOURCE, /data-native-chat-prompt-editor/)
  assert.match(SEND_EFFECT_SOURCE, /composer-primary/)
  assert.match(SEND_EFFECT_SOURCE, /composer-suggestions/)
  assert.match(SEND_EFFECT_SOURCE, /isComposing/)
  assert.match(SEND_EFFECT_SOURCE, /prefers-reduced-motion/)
  assert.match(SEND_EFFECT_SOURCE, /pt-send-fx/)
  assert.match(SEND_EFFECT_SOURCE, /pt-send-host/)
  assert.match(SEND_EFFECT_SOURCE, /addEventListener\('keydown'/)
  assert.match(SEND_EFFECT_SOURCE, /addEventListener\('click'/)
  assert.match(SEND_EFFECT_SOURCE, /removeEventListener\('keydown'/)
  assert.match(SEND_EFFECT_SOURCE, /removeEventListener\('click'/)
  assert.doesNotMatch(SEND_EFFECT_SOURCE, /--pt-angle/)
})

test('send effect stylesheet defines the overlay and hides it for reduced motion', () => {
  for (const selector of [
    '.pt-send-fx',
    '.pt-send-fx__ring',
    '.pt-send-fx__core',
    '.pt-send-fx__dot',
    '.pt-send-host',
    '.pt-send-rotor'
  ]) {
    assert.ok(UI_CSS.includes(selector), `stylesheet defines ${selector}`)
  }
  for (const name of ['pt-send-ring', 'pt-send-core', 'pt-send-dot', 'pt-send-sweep']) {
    assert.match(UI_CSS, new RegExp(`@keyframes ${name}\\b`))
  }
  const reduced = UI_CSS.slice(UI_CSS.indexOf('@media (prefers-reduced-motion: reduce)'))
  assert.match(reduced, /\.pt-send-fx,\s*\.pt-send-host\s*\{[^}]*display:\s*none/)
})

test('diagnostics source reports selector fallbacks and useful status fields', () => {
  const source = buildDiagnosticsSource()
  for (const selector of [
    'data-native-chat-prompt-editor',
    'data-native-chat-transcript-column',
    'data-native-chat-message-author',
    'data-worktree-card-surface',
    'data-status-glyph-ink'
  ]) {
    assert.ok(source.includes(selector), `missing selector probe: ${selector}`)
  }
  assert.match(source, /missing\.push/)
  assert.match(source, /observer\.diagnostics/)
  assert.match(source, /editorFallback/)
})

test('disabled configuration removes styles without reading injected CSS', () => {
  const source = buildSource({
    compact: false,
    userBubble: false,
    composerBeam: false,
    sendEffect: false,
    approvalEffect: 'off',
    statusEffect: 'off',
    sidebarBeam: false,
    customCss: ''
  })
  assert.doesNotThrow(() => new Function(source))
  assert.match(source, /removeItem\('powertools-ui-css'\)/)
  assert.match(source, /__powertoolsComposerObserver\?\.dispose/)
  assert.match(source, /__powertoolsSendEffect\?\.dispose/)
  assert.match(source, /pt-send-fx/)
  // The cleanup list clears the approval and status bar effect attributes too.
  assert.match(source, /powertoolsApprovalEffect/)
  assert.match(source, /powertoolsStatusEffect/)
})

test('status bar effect variant is published with the other UI attributes', () => {
  const source = buildSource({ compact: true, statusEffect: 'pulse' })
  assert.doesNotThrow(() => new Function(source))
  assert.match(source, /"powertoolsStatusEffect":"pulse"/)

  // An unknown value falls back to the new 4 px particle default; the legacy
  // sweep id migrates to the closest independent motif.
  const fallback = buildSource({ compact: true, statusEffect: 'sparkle' })
  assert.match(fallback, /"powertoolsStatusEffect":"particle"/)
  const legacy = buildSource({ compact: true, statusEffect: 'sweep' })
  assert.match(legacy, /"powertoolsStatusEffect":"fiber"/)

  const off = buildSource({ compact: true, statusEffect: 'off' })
  assert.match(off, /"powertoolsStatusEffect":"off"/)
})

test('approval effect variant is published with the other UI attributes', () => {
  const source = buildSource({ compact: true, approvalEffect: 'sweep' })
  assert.doesNotThrow(() => new Function(source))
  assert.match(source, /"powertoolsApprovalEffect":"sweep"/)
  assert.match(source, /pt-approval/)

  const fallback = buildSource({ compact: true, approvalEffect: 'sparkle' })
  assert.match(fallback, /"powertoolsApprovalEffect":"pulse"/)

  const off = buildSource({ compact: true, approvalEffect: 'off' })
  assert.match(off, /"powertoolsApprovalEffect":"off"/)
})
