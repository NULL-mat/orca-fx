import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  COMPOSER_OBSERVER_SOURCE,
  OBSERVER_DEBOUNCE_MS,
  OBSERVER_DISCOVERY_MS,
  OBSERVER_IDLE_MS,
  buildDiagnosticsSource,
  buildSource
} from '../../tools/ui-inject.mjs'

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
    sidebarBeam: false,
    customCss: ''
  })
  assert.doesNotThrow(() => new Function(source))
  assert.match(source, /removeItem\('powertools-ui-css'\)/)
  assert.match(source, /__powertoolsComposerObserver\?\.dispose/)
})
