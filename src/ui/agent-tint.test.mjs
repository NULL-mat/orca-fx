// The injector publishes the active-agent identity as a root attribute and two
// CSS variables. These tests cover the generated source, the cleanup path and
// the theme switch in a real (jsdom) document.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { AGENT_TINT_SOURCE, buildSource } from '../../tools/ui-inject.mjs'

const INJECTED_CSS = readFileSync(
  new URL('../../tools/powertools-ui.css', import.meta.url),
  'utf8'
)

const LIVE = {
  agent: 'claude',
  label: 'Claude Code',
  accent: '#e08b6d',
  accentLight: '#b4532a',
  soft: 'rgba(224, 139, 109, 0.18)',
  softLight: 'rgba(180, 83, 42, 0.14)',
  updatedAt: 123,
  reason: 'active-agent'
}

const BASE = {
  compact: true,
  userBubble: true,
  composerBeam: true,
  sendEffect: false,
  approvalEffect: 'off',
  statusEffect: 'off',
  composerSkin: false,
  appBackground: false,
  sidebarBeam: false,
  orbEnabled: false,
  metal: { enabled: false },
  customCss: ''
}

const OFF = {
  compact: false,
  userBubble: false,
  composerBeam: false,
  sendEffect: false,
  approvalEffect: 'off',
  statusEffect: 'off',
  composerSkin: false,
  appBackground: false,
  sidebarBeam: false,
  orbEnabled: false,
  metal: { enabled: false },
  customCss: ''
}

function documentFor(className = 'dark') {
  const dom = new JSDOM(`<!doctype html><html class="${className}"><body></body></html>`, {
    runScripts: 'outside-only',
    url: 'https://orca.test/',
    pretendToBeVisual: true
  })
  const { window } = dom
  window.matchMedia = (query) => ({
    matches: false,
    media: String(query),
    addEventListener() {},
    removeEventListener() {}
  })
  return { dom, window }
}

test('buildSource publishes and restores the active-agent payload', () => {
  const source = buildSource(BASE, LIVE)
  assert.ok(source.includes("localStorage.setItem('powertools-agent'"))
  assert.ok(source.includes('__powertoolsAgentTint'))
  assert.ok(source.includes('--pt-agent-accent'))
  assert.ok(source.includes('--pt-agent-accent-soft'))
  assert.ok(source.includes('powertoolsAgent'))
})

test('buildSource removes the tint when no active agent is known', () => {
  const source = buildSource(BASE, { agent: null })
  assert.ok(source.includes("localStorage.removeItem('powertools-agent')"))
  assert.ok(source.includes('__powertoolsAgentTint'))
})

test('the disabled source cleans the root attribute, variable and storage', () => {
  const source = buildSource(OFF, LIVE)
  assert.ok(source.includes("localStorage.removeItem('powertools-agent')"))
  assert.ok(source.includes('__powertoolsAgentTint?.dispose?.()'))
  assert.ok(source.includes('powertoolsAgent'))
  assert.ok(source.includes('powertoolsAgentTone'))
  assert.ok(source.includes('--pt-agent-accent'))
  assert.ok(source.includes('--pt-agent-accent-soft'))
})

test('the tint runtime sets the attribute and both variables per theme', () => {
  const { window } = documentFor('dark')
  const root = window.document.documentElement
  window.localStorage.setItem('powertools-agent', JSON.stringify(LIVE))

  window.eval(AGENT_TINT_SOURCE)
  assert.equal(root.dataset.powertoolsAgent, 'claude')
  assert.equal(root.dataset.powertoolsAgentTone, 'dark')
  assert.equal(root.style.getPropertyValue('--pt-agent-accent'), LIVE.accent)
  assert.equal(root.style.getPropertyValue('--pt-agent-accent-soft'), LIVE.soft)

  root.classList.remove('dark')
  root.classList.add('light')
  window.__powertoolsAgentTint.apply()
  assert.equal(root.dataset.powertoolsAgentTone, 'light')
  assert.equal(root.style.getPropertyValue('--pt-agent-accent'), LIVE.accentLight)
  assert.equal(root.style.getPropertyValue('--pt-agent-accent-soft'), LIVE.softLight)
})

test('the tint runtime removes everything when no active agent is stored', () => {
  const { window } = documentFor('dark')
  const root = window.document.documentElement
  window.localStorage.setItem('powertools-agent', JSON.stringify(LIVE))
  window.eval(AGENT_TINT_SOURCE)
  assert.equal(root.dataset.powertoolsAgent, 'claude')

  window.localStorage.removeItem('powertools-agent')
  window.__powertoolsAgentTint.apply()
  assert.equal(root.dataset.powertoolsAgent, undefined)
  assert.equal(root.dataset.powertoolsAgentTone, undefined)
  assert.equal(root.style.getPropertyValue('--pt-agent-accent'), '')
  assert.equal(root.style.getPropertyValue('--pt-agent-accent-soft'), '')

  window.__powertoolsAgentTint.dispose()
  assert.equal(root.dataset.powertoolsAgent, undefined)
})

test('a fresh document without a payload stays on the current appearance', () => {
  const { window } = documentFor('dark')
  window.eval(AGENT_TINT_SOURCE)
  const root = window.document.documentElement
  assert.equal(root.dataset.powertoolsAgent, undefined)
  assert.equal(root.style.getPropertyValue('--pt-agent-accent'), '')
})

test('the tint keeps user palettes and the effect switches intact', () => {
  const tint = INJECTED_CSS.slice(INJECTED_CSS.indexOf('active agent identity tint'))
  // No effect palette is rewritten; the accent is a secondary layer only.
  assert.ok(!/--pt-sidebar-[abc]\s*:/.test(tint), 'does not rewrite the sidebar palette')
  assert.ok(!/--pt-beam-[abc]\s*:/.test(tint), 'does not rewrite the beam palette')
  assert.ok(!/--pt-status-[ab]\s*:/.test(tint), 'does not rewrite status colours')
  // The status hairline only appears when the status effect is enabled.
  assert.match(tint, /\[data-powertools-status-effect="sweep"\]/)
  assert.match(tint, /\[data-powertools-status-effect="pulse"\]/)
  assert.match(tint, /\[data-powertools-status-effect="glow"\]/)
  // Each attached effect is gated by its own switch.
  assert.match(tint, /\[data-powertools-composer="on"\]/)
  assert.doesNotMatch(tint, /\[data-powertools-sidebar="on"\]/)
})
