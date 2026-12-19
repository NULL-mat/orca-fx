import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import {
  AGENT_TINT_SOURCE,
  COMPOSER_OBSERVER_SOURCE,
  OBSERVER_DEBOUNCE_MS,
  OBSERVER_DISCOVERY_MS,
  OBSERVER_IDLE_MS,
  SEND_EFFECT_SOURCE,
  buildDiagnosticsSource,
  buildLiveUpdateSource,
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
  // Live payloads are cleared so a later bootstrap cannot replay them.
  assert.match(source, /removeItem\('powertools-status-fx'\)/)
  assert.match(source, /removeItem\('powertools-agent'\)/)
})

const LIVE_CONFIG = {
  compact: true,
  statusEffect: 'particle',
  statusFxPosition: 'both',
  sidebarBeam: true
}

function liveState(agent, at, status = 'working') {
  const accent = agent === 'claude' ? '#c96442' : '#156bda'
  return {
    agent,
    label: agent,
    accent,
    accentLight: accent,
    soft: '#8ca0b5',
    softLight: '#526a7d',
    updatedAt: at,
    status,
    statusAt: at,
    sessions: [{ sessionId: 'qa-0', state: status, at }],
    history: [
      { state: 'working', at: at - 20 },
      { state: 'waiting', at: at - 10 }
    ],
    activity: [0.1, 0.2, (at % 10) / 10]
  }
}

/** A document that already carries the full installation markers. */
function seedInstalled(window) {
  const doc = window.document
  let style = doc.getElementById('powertools-ui-style')
  if (!style) {
    style = doc.createElement('style')
    style.id = 'powertools-ui-style'
    doc.head.append(style)
  }
  doc.documentElement.dataset.powertoolsUi = 'on'
  return style
}


test('the live path writes only the status payload and the tint', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://fixture.invalid',
    runScripts: 'outside-only'
  })
  const { window } = dom
  try {
    const calls = { tint: 0, status: 0, lives: [] }
    const style = seedInstalled(window)
    window.__powertoolsAgentTint = {
      apply() {
        calls.tint += 1
      }
    }
    window.__powertoolsStatusFx = {
      apply(settings, live) {
        calls.status += 1
        calls.lives.push(live)
        calls.settings = settings
      }
    }
    const source = buildLiveUpdateSource(LIVE_CONFIG, liveState('codex', 100))
    assert.doesNotThrow(() => new Function(source))
    assert.ok(
      source.length < buildSource(LIVE_CONFIG, liveState('codex', 100)).length / 10,
      'the live payload is not the full injection bundle'
    )
    // The config-owned outputs must never be written by the live expression.
    // It may read the stylesheet id as an installation marker, but never sets
    // its text, attributes or CSS variables.
    for (const key of [
      'powertools-ui-css',
      'powertools-ui-attrs',
      'powertools-ui-vars',
      'powertools-metal'
    ]) {
      assert.doesNotMatch(source, new RegExp(key))
    }
    assert.doesNotMatch(source, /textContent\s*=/)
    assert.doesNotMatch(source, /createElement\('style'\)/)
    assert.match(source, /getElementById\('powertools-ui-style'\)/)
    assert.match(source, /__powertoolsStatusFx/)
    assert.match(source, /__powertoolsAgentTint/)

    assert.equal(window.eval(source), true)
    assert.equal(calls.tint, 1)
    assert.equal(calls.status, 1)
    assert.equal(style.textContent, '', 'the live path never rewrites the stylesheet')
    assert.ok(window.localStorage.getItem('powertools-agent'))
    assert.ok(window.localStorage.getItem('powertools-status-fx'))
    assert.equal(calls.settings.sidebarEnabled, true)

    // A new status sample with the same identity keeps the tint untouched and
    // still persists the fresh updatedAt.
    const next = liveState('codex', 200, 'waiting')
    next.activity = [0.4, 0.5, 0.6]
    assert.equal(window.eval(buildLiveUpdateSource(LIVE_CONFIG, next)), true)
    assert.equal(calls.tint, 1)
    assert.equal(calls.status, 2)
    assert.equal(JSON.parse(window.localStorage.getItem('powertools-agent')).updatedAt, 200)
    assert.deepEqual([...calls.lives.at(-1).activity], [0.4, 0.5, 0.6])

    // A real identity switch repaints the tint once and stores its colors.
    const switched = liveState('claude', 300)
    assert.equal(window.eval(buildLiveUpdateSource(LIVE_CONFIG, switched)), true)
    assert.equal(calls.tint, 2)
    assert.equal(JSON.parse(window.localStorage.getItem('powertools-agent')).accent, '#c96442')

    // A byte-identical replay rewrites no persistence and leaves the tint
    // alone. The status runtime is still called per document; its own live
    // signature makes that call a no-op.
    const priorAgent = window.localStorage.getItem('powertools-agent')
    const priorStatus = window.localStorage.getItem('powertools-status-fx')
    const before = { tint: calls.tint, status: calls.status }
    assert.equal(window.eval(buildLiveUpdateSource(LIVE_CONFIG, switched)), true)
    assert.equal(calls.tint, before.tint)
    assert.equal(calls.status, before.status + 1)
    assert.equal(window.localStorage.getItem('powertools-agent'), priorAgent)
    assert.equal(window.localStorage.getItem('powertools-status-fx'), priorStatus)

    // Missing live runtimes report false; the injector then full-restores.
    delete window.__powertoolsStatusFx
    assert.equal(window.eval(buildLiveUpdateSource(LIVE_CONFIG, switched)), false)
    window.__powertoolsStatusFx = { apply() {} }
    delete window.__powertoolsAgentTint
    assert.equal(window.eval(buildLiveUpdateSource(LIVE_CONFIG, switched)), false)

    // A cleared identity removes the stored payload and clears the tint.
    window.__powertoolsAgentTint = {
      apply() {
        calls.tint += 1
      }
    }
    const tintBefore = calls.tint
    const noAgent = {
      ...switched,
      agent: null,
      label: null,
      accent: null,
      accentLight: null,
      soft: null,
      softLight: null
    }
    assert.equal(window.eval(buildLiveUpdateSource(LIVE_CONFIG, noAgent)), true)
    assert.equal(window.localStorage.getItem('powertools-agent'), null)
    assert.equal(calls.tint, tintBefore + 1)
  } finally {
    dom.window.close()
  }
})

test('streamed samples never touch the stylesheet or CSS variables', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://fixture.invalid',
    runScripts: 'outside-only'
  })
  const { window } = dom
  try {
    const calls = { tint: 0, status: 0 }
    seedInstalled(window)
    window.__powertoolsAgentTint = {
      apply() {
        calls.tint += 1
      }
    }
    window.__powertoolsStatusFx = {
      apply() {
        calls.status += 1
      }
    }
    const root = window.document.documentElement
    const initialAgent = window.localStorage.getItem('powertools-agent')
    for (let i = 0; i < 12; i += 1) {
      const live = liveState('codex', 1000 + i, i % 4 === 3 ? 'approval' : 'working')
      live.activity = Array.from({ length: 12 }, (_, j) => ((j + i) % 12) / 12)
      assert.equal(window.eval(buildLiveUpdateSource(LIVE_CONFIG, live)), true)
    }
    assert.equal(calls.tint, 1, 'only the initial sample applies the tint')
    assert.equal(calls.status, 12, 'every sample reaches the status runtime')
    assert.equal(window.document.getElementById('powertools-ui-style').textContent, '')
    assert.deepEqual(
      [...root.attributes]
        .filter((attr) => attr.name.startsWith('data-powertools'))
        .map((attr) => attr.name),
      ['data-powertools-ui'],
      'the live path does not republish config attributes'
    )
    assert.notEqual(window.localStorage.getItem('powertools-agent'), initialAgent)
    assert.ok(window.localStorage.getItem('powertools-status-fx'))
  } finally {
    dom.window.close()
  }
})

test('two documents sharing one localStorage each apply the live state', () => {
  const store = new Map()
  const sharedStorage = {
    getItem(key) {
      return store.has(String(key)) ? store.get(String(key)) : null
    },
    setItem(key, value) {
      store.set(String(key), String(value))
    },
    removeItem(key) {
      store.delete(String(key))
    },
    clear() {
      store.clear()
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null
    },
    get length() {
      return store.size
    }
  }
  const worlds = []
  for (let index = 0; index < 2; index += 1) {
    const dom = new JSDOM('<!doctype html><html><body></body></html>', {
      url: 'https://fixture.invalid',
      runScripts: 'outside-only'
    })
    const { window } = dom
    Object.defineProperty(window, 'localStorage', {
      value: sharedStorage,
      configurable: true
    })
    seedInstalled(window)
    const calls = { tint: 0, status: 0 }
    window.__powertoolsAgentTint = {
      apply() {
        calls.tint += 1
      }
    }
    window.__powertoolsStatusFx = {
      apply() {
        calls.status += 1
      }
    }
    worlds.push({ dom, window, calls })
  }
  try {
    const first = liveState('codex', 100)
    for (const { window } of worlds) {
      assert.equal(window.eval(buildLiveUpdateSource(LIVE_CONFIG, first)), true)
    }
    for (const { calls } of worlds) {
      assert.equal(calls.tint, 1)
      assert.equal(calls.status, 1)
    }

    // The first target writes the shared payload; the second target must not
    // use that storage equality to skip its own tint and canvas update.
    const second = liveState('claude', 200)
    assert.equal(worlds[0].window.eval(buildLiveUpdateSource(LIVE_CONFIG, second)), true)
    assert.equal(worlds[1].window.eval(buildLiveUpdateSource(LIVE_CONFIG, second)), true)
    for (const { calls } of worlds) {
      assert.equal(calls.tint, 2, 'each document repaints its own tint')
      assert.equal(calls.status, 2, 'each document receives the live sample')
    }
    assert.equal(JSON.parse(sharedStorage.getItem('powertools-agent')).accent, '#c96442')

    // A document whose stylesheet is gone must ask for a full restore even
    // though its tint and canvas objects are still alive.
    worlds[1].window.document.getElementById('powertools-ui-style').remove()
    assert.equal(worlds[1].window.eval(buildLiveUpdateSource(LIVE_CONFIG, second)), false)
  } finally {
    for (const { dom } of worlds) dom.window.close()
  }
})

test('a full tint install seeds the per-document identity marker', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://fixture.invalid',
    runScripts: 'outside-only'
  })
  const { window } = dom
  try {
    seedInstalled(window)
    window.localStorage.setItem(
      'powertools-agent',
      JSON.stringify({
        agent: 'codex',
        label: 'codex',
        accent: '#156bda',
        accentLight: '#156bda',
        soft: '#8ca0b5',
        softLight: '#526a7d',
        updatedAt: 100
      })
    )
    window.__powertoolsStatusFx = { apply() {} }
    window.eval(AGENT_TINT_SOURCE)
    assert.ok(window.__powertoolsAgentIdentityApplied, 'bootstrap seeds the marker')

    const tint = window.__powertoolsAgentTint
    let applied = 0
    const realApply = tint.apply
    tint.apply = function () {
      applied += 1
      return realApply.call(tint)
    }
    assert.equal(window.eval(buildLiveUpdateSource(LIVE_CONFIG, liveState('codex', 100))), true)
    assert.equal(applied, 0, 'the seeded document does not repaint the same identity')
    assert.equal(window.eval(buildLiveUpdateSource(LIVE_CONFIG, liveState('claude', 200))), true)
    assert.equal(applied, 1, 'a changed identity still repaints')
  } finally {
    dom.window.close()
  }
})

test('a disabled config emits no live writes and leaves removal to buildSource', () => {
  const disabledConfig = {
    compact: false,
    userBubble: false,
    composerBeam: false,
    sendEffect: false,
    approvalEffect: 'off',
    statusEffect: 'off',
    sidebarBeam: false,
    customCss: ''
  }
  const source = buildLiveUpdateSource(disabledConfig)
  assert.doesNotThrow(() => new Function(source))
  assert.doesNotMatch(source, /localStorage\.(setItem|removeItem)/)
  const disabled = buildSource(disabledConfig)
  assert.match(disabled, /removeItem\('powertools-status-fx'\)/)
})

test('the bottom status bar effect attribute stays off while session labels paint', () => {
  for (const statusEffect of ['pulse', 'sparkle', 'sweep', 'off']) {
    const source = buildSource({ compact: true, statusEffect })
    assert.doesNotThrow(() => new Function(source))
    assert.match(source, /"powertoolsStatusEffect":"off"/)
    assert.match(source, /window\.__powertoolsStatusFx/)
  }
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
