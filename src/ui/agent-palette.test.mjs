// The agent palette is the single colour source for the panel, the guard
// center and the injector. It is a classic script, so run it in a vm and read
// `globalThis.OrcaFxAgentPalette`.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Script } from 'node:vm'

const source = readFileSync(
  new URL('../../panels/dashboard/agent-palette.js', import.meta.url),
  'utf8'
)
const sandbox = {}
new Script(source, { filename: 'panels/dashboard/agent-palette.js' }).runInNewContext(sandbox)
const palette = sandbox.OrcaFxAgentPalette

const KNOWN = [
  'claude',
  'codex',
  'antigravity',
  'gemini',
  'qoder',
  'cursor',
  'opencode',
  'kimi'
]

test('known agents keep one stable accent per theme', () => {
  assert.deepEqual(Array.from(palette.knownAgents()), KNOWN)
  for (const id of KNOWN) {
    for (const theme of ['light', 'dark']) {
      const first = palette.colorFor(id, theme)
      const second = palette.colorFor(id, theme)
      assert.equal(first, second, `${id} is stable in ${theme}`)
      assert.match(first, /^#[0-9a-f]{6}$/i, `${id} ${theme} is a hex colour`)
      assert.equal(first, palette.colorFor(`  ${id.toUpperCase()}  `, theme))
    }
    assert.notEqual(
      palette.colorFor(id, 'light'),
      palette.colorFor(id, 'dark'),
      `${id} has distinct light and dark variants`
    )
  }
})

test('known agents are visually distinct from each other', () => {
  for (const theme of ['light', 'dark']) {
    const accents = KNOWN.map((id) => palette.colorFor(id, theme))
    assert.equal(new Set(accents).size, KNOWN.length, `unique ${theme} accents`)
  }
})

test('names Orca reports for the same agent collapse to one identity', () => {
  assert.equal(palette.idFor('Claude Code'), 'claude')
  assert.equal(palette.idFor('claude_code'), 'claude')
  assert.equal(palette.idFor('anthropic'), 'claude')
  assert.equal(palette.idFor('codex-cli'), 'codex')
  assert.equal(palette.idFor('Anti-Gravity'), 'antigravity')
  assert.equal(palette.idFor('Qoder-CN'), 'qoder')
  assert.equal(palette.idFor('opencode-ai'), 'opencode')
  assert.equal(palette.colorFor('Claude Code', 'dark'), palette.colorFor('claude', 'dark'))
})

test('unknown agents get a deterministic, clearly generic accent', () => {
  const names = ['mystery-agent', 'qwen', 'deepseek', 'llama-3', 'some-local-model']
  for (const theme of ['light', 'dark']) {
    for (const name of names) {
      assert.equal(palette.isKnown(name), false)
      assert.equal(palette.idFor(name), 'unknown')
      const first = palette.colorFor(name, theme)
      const second = palette.colorFor(name, theme)
      assert.equal(first, second, `${name} hashes deterministically in ${theme}`)
      assert.match(first, /^#[0-9a-f]{6}$/i)
      for (const known of KNOWN) {
        assert.notEqual(
          first,
          palette.colorFor(known, theme),
          `${name} does not reuse the known ${known} accent`
        )
      }
    }
    const sample = new Set(names.map((name) => palette.colorFor(name, theme)))
    assert.ok(sample.size >= 2, `different unknown names vary in ${theme}`)
  }
})

test('the fallback is not random across fresh evaluations', () => {
  const again = {}
  new Script(source, { filename: 'panels/dashboard/agent-palette.js' }).runInNewContext(again)
  for (const name of ['mystery-agent', 'deepseek']) {
    assert.equal(
      again.OrcaFxAgentPalette.colorFor(name, 'dark'),
      palette.colorFor(name, 'dark')
    )
  }
})

test('every accent clears 4.5:1 on the matching panel card surface', () => {
  for (const theme of ['light', 'dark']) {
    const surface = palette.surfaces[theme]
    const agents = [...KNOWN, 'mystery-agent', 'qwen', 'deepseek', 'llama-3']
    for (const agent of agents) {
      const ratio = palette.contrastRatio(palette.colorFor(agent, theme), surface)
      assert.ok(
        ratio >= 4.5,
        `${agent} ${theme} contrast ${ratio.toFixed(2)} clears 4.5:1`
      )
    }
  }
})

test('soft variants are translucent versions of the same accent', () => {
  for (const theme of ['light', 'dark']) {
    for (const agent of [...KNOWN, 'mystery-agent']) {
      const accent = palette.colorFor(agent, theme)
      const soft = palette.softFor(agent, theme)
      assert.match(soft, /^rgba\(\d+, \d+, \d+, 0\.\d+\)$/)
      const rgb = accent
        .replace('#', '')
        .match(/../g)
        .map((part) => parseInt(part, 16))
      assert.ok(soft.startsWith(`rgba(${rgb.join(', ')},`), `${agent} soft matches accent`)
    }
  }
})

test('describe reports identity without inventing a known agent', () => {
  const claude = palette.describe('Claude Code', 'dark')
  assert.equal(claude.id, 'claude')
  assert.equal(claude.known, true)
  assert.equal(claude.accent, palette.colorFor('claude', 'dark'))
  assert.equal(claude.theme, 'dark')

  const unknown = palette.describe('mystery-agent', 'light')
  assert.equal(unknown.id, 'unknown')
  assert.equal(unknown.known, false)
  assert.equal(unknown.name, 'mystery-agent')
  assert.match(unknown.accent, /^#[0-9a-f]{6}$/i)
})

test('themeFor follows the panel class and falls back to dark', () => {
  const classes = (...names) => ({
    classList: { contains: (name) => names.includes(name) }
  })
  assert.equal(palette.themeFor(classes('light')), 'light')
  assert.equal(palette.themeFor(classes('dark')), 'dark')
  assert.equal(palette.themeFor({ classList: { contains: () => false } }), 'dark')
})

test('contrast helpers reject malformed colours', () => {
  assert.equal(palette.contrastRatio('not-a-colour', '#ffffff'), null)
  assert.equal(palette.contrastRatio('#ffffff', '#000000'), 21)
  assert.equal(palette.relativeLuminance('#ffffff'), 1)
})
