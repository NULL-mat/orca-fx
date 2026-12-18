// Visual-system contract for the Orca FX panel restyle.
//
// The panel is one HTML document plus one stylesheet, so these checks are
// static: token scale, shared component rules, page grouping and the visual
// boundary that keeps the Guard view's own selectors untouched.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const html = readFileSync(
  new URL('../../panels/dashboard/index.html', import.meta.url),
  'utf8'
)
const css = readFileSync(
  new URL('../../panels/dashboard/visual.css', import.meta.url),
  'utf8'
)

const marker = 'Design system v2'
const restyleAt = css.indexOf(marker)
const restyle = restyleAt >= 0 ? css.slice(restyleAt) : ''

function rule(source, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return source.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? ''
}

test('the restyle lives in one appended design-system section', () => {
  assert.ok(restyleAt > 0, 'visual.css has the design-system section')
  assert.match(html, /<link rel="stylesheet" href="visual\.css"\s*\/>/)
  assert.ok(!/<style[\s>]/.test(html), 'no inline component CSS')
  // The base section keeps the existing Orca/accent tokens working.
  assert.match(css, /--ptv-accent:\s*var\(--orca-primary/)
  assert.match(css, /--ptv-fg:\s*var\(--orca-foreground/)
})

test('the token scale covers radii, surfaces, accents, type and motion', () => {
  for (const token of [
    '--ptv-radius: 10px',
    '--ptv-radius-sm: 6px',
    '--ptv-radius-md: 10px',
    '--ptv-radius-lg: 14px',
    '--ptv-radius-xl: 18px',
    '--ptv-brand:',
    '--ptv-brand-strong:',
    '--ptv-cool:',
    '--ptv-cyan:',
    '--ptv-surface-app:',
    '--ptv-surface-panel:',
    '--ptv-surface-raised:',
    '--ptv-surface-well:',
    '--ptv-gradient-panel:',
    '--ptv-gradient-hero:',
    '--ptv-edge-highlight:',
    '--ptv-shadow-card:',
    '--ptv-shadow-raised:',
    '--ptv-shadow-inset:',
    '--ptv-text-3xl:',
    '--ptv-space-7:',
    '--ptv-ease:',
    '--ptv-dur-fast: 120ms',
    '--ptv-dur: 160ms',
    '--ptv-dur-slow: 200ms'
  ]) {
    assert.ok(restyle.includes(token), `design system defines ${token}`)
  }

  // Dark tokens are defined for both explicit and OS-driven dark mode.
  assert.match(restyle, /html\.dark\s*\{[\s\S]*?--ptv-brand: #8d97f5/)
  assert.match(
    restyle,
    /@media \(prefers-color-scheme: dark\) \{[\s\S]*?--ptv-brand: #8d97f5/
  )
  assert.ok(
    (restyle.match(/--ptv-surface-raised:/g) ?? []).length >= 3,
    'surfaces are re-declared for dark mode'
  )
})

test('shared components are restyled with layered surfaces and edge lights', () => {
  const block = rule(restyle, '.block')
  assert.match(block, /padding:/, '.block is a padded panel')
  assert.match(block, /border-radius:\s*var\(--ptv-radius-lg\)/)
  assert.match(block, /background:\s*var\(--ptv-gradient-panel\)/)
  assert.match(block, /box-shadow:[^;]*--ptv-edge-highlight/)

  const topbar = rule(restyle, '.topbar')
  assert.match(topbar, /background:\s*color-mix\(/)
  assert.match(topbar, /box-shadow:/)

  assert.match(restyle, /\.tab\[aria-selected="true"\]::after\s*\{[^}]*linear-gradient/)
  assert.match(restyle, /\.card:hover\s*\{[^}]*translateY\(-1px\)/)
  assert.match(restyle, /\.effect-card:hover\s*\{[^}]*translateY\(-1px\)/)
  assert.match(restyle, /\.card \.value\s*\{[^}]*clamp\(/)
  assert.match(restyle, /\.table-wrap\s*\{[^}]*border-radius:/)
  assert.match(restyle, /thead th\s*\{[^}]*background:/)
  assert.match(restyle, /tr\.request-row td:first-child::before/)
  assert.match(restyle, /tr\.request-row\.is-report td:first-child::before/)
  assert.match(restyle, /\.page-info\s*\{[^}]*border-radius:\s*999px/)
  assert.match(restyle, /\.empty\s*\{[^}]*border-style:\s*dashed|\.empty\s*\{[^}]*border:\s*1px dashed/)
  assert.match(restyle, /\.filter-chip__value/)
  assert.match(restyle, /\.active-filters\s*\{/)
  assert.match(restyle, /\.scope-button\[aria-pressed="true"\]/)
})

test('effects hub becomes a grouped, premium overview', () => {
  const hero = rule(restyle, '.effects-hero')
  assert.match(hero, /background:\s*var\(--ptv-gradient-hero\)/)
  assert.match(hero, /border-radius:\s*var\(--ptv-radius-xl\)/)
  assert.match(restyle, /\.effects-hero__summary\s*\{[^}]*font-size:\s*clamp\(/)
  assert.match(restyle, /\.effect-group-label\s*\{/)
  assert.match(restyle, /\.effect-group-label::after\s*\{/)
  assert.match(restyle, /\.effect-card\.is-on::before\s*\{/)
  assert.match(restyle, /\.effect-card\[data-effect-card="statusEffect"\]/)
  assert.match(restyle, /\.effect-card__tune::after/)
  assert.match(restyle, /\.group-toggle-track\s*\{[^}]*width:\s*34px/)
  assert.match(
    restyle,
    /\.group-toggle input:checked \+ \.group-toggle-track\s*\{[^}]*linear-gradient/
  )

  // Group labels are full-width grid rows and preserve the card order.
  assert.match(
    restyle,
    /\.effect-group-label\s*\{[^}]*grid-column:\s*1 \/ -1/
  )
  const markup = html.slice(
    html.indexOf('id="effectCards"'),
    html.indexOf('class="effect-detail"')
  )
  const groups = [...markup.matchAll(/effect-group-label" data-i18n="([^"]+)"/g)].map(
    (match) => match[1]
  )
  assert.deepEqual(groups, [
    'effectGroupInput',
    'effectGroupStatus',
    'effectGroupStyle',
    'effectGroupLayout',
    'effectGroupAdvanced'
  ])
  const anchors = [
    ['effectGroupInput', 'data-effect-card="composerBeam"'],
    ['effectGroupStatus', 'data-effect-card="statusEffect"'],
    ['effectGroupStyle', 'data-effect-card="metal"'],
    ['effectGroupLayout', 'data-effect-card="compact"'],
    ['effectGroupAdvanced', 'data-effect-card="statusBarItems"']
  ]
  for (const [key, card] of anchors) {
    assert.ok(
      markup.indexOf(`data-i18n="${key}"`) < markup.indexOf(card),
      `${key} precedes ${card}`
    )
  }
})

test('Overview keeps KPI, chart and table panes but presents them as panels', () => {
  // KPI cards stay generated by renderCards from the real snapshot totals.
  assert.match(html, /function renderCards\(snapshot\)/)
  assert.match(html, /id="cards"/)
  assert.match(restyle, /#view-overview \.cards\s*\{[^}]*grid-template-columns/)
  assert.match(restyle, /\.chart-wrap\s*\{[^}]*var\(--ptv-surface-well\)/)
  assert.match(restyle, /\.chart-grid-line\s*\{[^}]*stroke:/)
  assert.match(html, /class="stats-table model-stats-table"/)
  assert.match(html, /class="stats-table workspace-stats-table"/)
})

test('Requests merges filters, scope, table states and pagination into one toolbar', () => {
  assert.match(
    html,
    /<div class="filter-actions">\s*<div id="activeFilters" class="active-filters"><\/div>/
  )
  assert.match(html, /function renderActiveFilters\(\)/)
  assert.equal(
    (html.match(/renderActiveFilters\(\)/g) ?? []).length >= 3,
    true,
    'the chips render after filters change, after load and on reset'
  )
  assert.match(html, /field\.classList\.toggle\('is-active'/)
  assert.match(restyle, /\.filter-field\.is-active select/)
  assert.match(restyle, /#resetFilters\s*\{[^}]*border-radius:\s*999px/)
  assert.match(restyle, /#loadState\s*\{/)
  assert.match(restyle, /\.scope-bar\s*\{[^}]*var\(--ptv-gradient-panel\)/)

  // The existing scope control, table ids and detail drawer are untouched.
  for (const id of ['requestsScope', 'scopeCurrent', 'scopeAll', 'recent', 'prevPage', 'nextPage', 'pageInfo']) {
    assert.equal(html.split(`id="${id}"`).length - 1, 1, `one #${id}`)
  }
  assert.match(html, /byId\('scopeCurrent'\)\.addEventListener\('click'/)
  assert.match(html, /byId\('nextPage'\)\.addEventListener/)
  assert.match(html, /function buildDetail\(item\)/)
})

test('About reads as a product header plus grouped, scannable panels', () => {
  const about = html.slice(html.indexOf('id="view-about"'), html.indexOf('id="view-about"') + 7000)
  assert.match(about, /class="about-hero"/)
  assert.match(about, /class="about-mark"/)
  assert.match(about, /class="about-product__title"/)
  assert.match(about, /data-i18n="aboutIdentity"/)
  assert.match(about, /data-i18n="aboutCompatibility"/)
  assert.equal(
    (about.match(/class="block about-panel"/g) ?? []).length,
    5,
    'identity, compatibility, diagnostics, selectors and data source'
  )
  for (const id of [
    'aboutVersion',
    'aboutPluginId',
    'aboutPublisher',
    'aboutRequiredOrca',
    'aboutSelectorBaseline',
    'aboutHostApi',
    'diagnosticsDb',
    'diagnosticsSelectors',
    'diagnosticsMissing',
    'diagnosticsOrb'
  ]) {
    assert.equal(html.split(`id="${id}"`).length - 1, 1, `one #${id}`)
  }
  assert.match(restyle, /\.about-hero\s*\{[^}]*var\(--ptv-gradient-hero\)/)
  assert.match(restyle, /\.about-mark\s*\{[^}]*linear-gradient/)
  assert.match(restyle, /\.about-panel \.detail-row dd\[data-state="good"\]/)
  assert.match(restyle, /\.about-panel \.detail-row dd\[data-state="bad"\]/)
  assert.match(html, /dataset\.state = db \? 'neutral' : 'unknown'/)
  assert.match(html, /dataset\.state = selectors/)
})

test('microinteractions stay short and reduced motion is honoured', () => {
  assert.match(restyle, /--ptv-dur-fast:\s*120ms/)
  assert.match(restyle, /--ptv-dur-slow:\s*200ms/)
  const reduced = restyle.slice(
    restyle.lastIndexOf('@media (prefers-reduced-motion: reduce)')
  )
  for (const selector of ['.effect-card', '.card:hover', '.effect-detail:not([hidden])']) {
    assert.ok(reduced.includes(selector), `reduced motion covers ${selector}`)
  }
  assert.match(reduced, /transform:\s*none/)
  assert.match(reduced, /animation:\s*none/)
})

test('the restyle never reaches into Guard-specific selectors', () => {
  // Strip comments: the section intro mentions Guard by name on purpose.
  const selectors = restyle.replace(/\/\*[\s\S]*?\*\//g, '')
  assert.ok(!/#view-guard/.test(selectors), 'no #view-guard rules')
  assert.ok(!/\.guard[-_]/.test(selectors), 'no .guard-* rules')
  assert.ok(!/\.audit[-_]/.test(selectors), 'no .audit-* rules')
  assert.ok(!/\.phase[-_]/.test(selectors), 'no .phase-* rules')
  assert.ok(!/\.mode[-_]/.test(selectors), 'no .mode-* rules')
})
