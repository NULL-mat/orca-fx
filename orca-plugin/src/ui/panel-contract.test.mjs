// Static contract checks for the Token Lens panel markup, styles and i18n.
// No DOM dependency: the panel is HTML-in-HTML, so reading the two files is
// enough to catch removed features, duplicate sections and class drift.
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
const uiCss = readFileSync(
  new URL('../../tools/powertools-ui.css', import.meta.url),
  'utf8'
)

function messages() {
  const start = html.indexOf('const MESSAGES = {')
  const end = html.indexOf('const RANGE_OPTIONS')
  assert.ok(start > 0 && end > start, 'MESSAGES object is present')
  const source = html.slice(start + 'const MESSAGES = '.length, end).trim()
  return new Function(`return (${source})`)()
}

function resetDefaults() {
  const start = html.indexOf('const RESET_DEFAULTS = {')
  const end = html.indexOf('const UI_CONFIG_KEYS')
  assert.ok(start > 0 && end > start, 'RESET_DEFAULTS object is present')
  const source = html.slice(start + 'const RESET_DEFAULTS = '.length, end).trim()
  return new Function(`return (${source})`)()
}

/** Concatenate every @media (prefers-reduced-motion: reduce) block body. */
function reducedMotionBlocks(source) {
  const marker = '@media (prefers-reduced-motion: reduce)'
  const blocks = []
  let index = source.indexOf(marker)
  while (index !== -1) {
    const open = source.indexOf('{', index)
    if (open === -1) break
    let depth = 0
    let end = open
    for (; end < source.length; end += 1) {
      if (source[end] === '{') depth += 1
      else if (source[end] === '}') {
        depth -= 1
        if (depth === 0) break
      }
    }
    blocks.push(source.slice(open + 1, end))
    index = source.indexOf(marker, end + 1)
  }
  return blocks.join('\n')
}

test('panel keeps a single stylesheet and no inline component CSS', () => {
  assert.match(html, /<link rel="stylesheet" href="visual\.css"\s*\/>/)
  assert.ok(!/<style[\s>]/.test(html), 'inline <style> block is gone')
})

test('accent token is unified and the notice sits above the drawer', () => {
  assert.match(css, /--ptv-accent:\s*var\(--orca-primary/)
  assert.ok(!css.includes('--orca-accent'), 'no stale --orca-accent token')
  const rule = css.match(/\.notice\s*\{([^}]*)\}/)
  assert.ok(rule, '.notice rule exists')
  const zIndex = Number(rule[1].match(/z-index:\s*(\d+)/)?.[1])
  assert.ok(zIndex > 41, `notice z-index ${zIndex} is above the drawer`)
})

test('tabs stay discoverable instead of hiding their scrollbar', () => {
  assert.ok(!css.includes('scrollbar-width: none'))
  const rule = css.match(/\.tabs\s*\{([^}]*)\}/)
  assert.ok(rule, '.tabs rule exists')
  assert.match(rule[1], /flex-wrap:\s*wrap/)
})

test('CSV export and the 30-day heatmap are removed', () => {
  for (const token of ['csv', 'CSV', 'exportCsv', 'requestExport', 'heatmap', 'heat-cell']) {
    assert.ok(!html.includes(token), `panel no longer mentions ${token}`)
    assert.ok(!css.includes(token), `visual.css no longer mentions ${token}`)
  }
  for (const id of ['export', 'requestExport', 'heatmap', 'heatmapSummary', 'heatmapDetail']) {
    assert.ok(!html.includes(`id="${id}"`), `removed id ${id} is not in the panel`)
  }
})

test('one distribution set, one status hint, no detail-tab bars', () => {
  for (const id of ['providerBars', 'modelBars', 'workspaceBars']) {
    assert.equal(
      html.split(`id="${id}"`).length - 1,
      1,
      `exactly one #${id}`
    )
  }
  assert.ok(!html.includes('BarsDetail'))
  for (const id of [
    'uiStatusDot',
    'uiStatusTitle',
    'uiStatusDetail',
    'aboutStatusDot',
    'aboutStatusTitle',
    'aboutStatusDetail'
  ]) {
    assert.ok(!html.includes(id), `status card ${id} is gone`)
  }
  assert.ok(!html.includes('renderInjectorStatus'))
  assert.ok(html.includes('statusBarHint'), 'panel points at the status bar')
})

test('one totals place and one refresh time', () => {
  assert.ok(!html.includes('id="footer"'), 'footer duplicates are gone')
  assert.equal(html.split('id="loadState"').length - 1, 1)
  assert.equal(html.split('id="dailySummary"').length - 1, 1)
  // zh + en message definitions plus one render use: no second total label.
  assert.equal(html.split('dayTotal').length - 1, 3)
  assert.ok(!html.includes('heatmapTotal'))
})

test('removed ids are not read back by the panel or styled', () => {
  for (const id of [
    'export',
    'requestExport',
    'heatmap',
    'modelBarsDetail',
    'workspaceBarsDetail',
    'uiStatusDot',
    'aboutStatusDot',
    'footer'
  ]) {
    assert.ok(!html.includes(`byId('${id}')`), `byId('${id}') is gone`)
    assert.ok(!css.includes(`#${id}`), `#${id} is not styled`)
  }
})

test('key layout classes exist in both the panel and the stylesheet', () => {
  for (const name of [
    'topbar',
    'app-header',
    'filterbar',
    'tabs',
    'cards',
    'chart-wrap',
    'table-wrap',
    'settings-grid',
    'skin-gallery',
    'drawer',
    'drawer-backdrop',
    'notice',
    'detail-row'
  ]) {
    assert.match(html, new RegExp(`class="[^"]*\\b${name}\\b`), `HTML uses .${name}`)
    assert.match(css, new RegExp(`\\.${name}\\b`), `CSS defines .${name}`)
  }
  assert.match(css, /\.bar-hit\s*\{/)
})

test('i18n keys are defined in both languages and used', () => {
  const all = messages()
  const zh = all['zh-CN']
  const en = all.en
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort())

  const refs = new Set()
  for (const match of html.matchAll(/data-i18n(?:-placeholder|-aria)?="([^"]+)"/g)) {
    refs.add(match[1])
  }
  for (const key of refs) {
    assert.ok(key in zh, `HTML key ${key} exists in zh-CN`)
    assert.ok(key in en, `HTML key ${key} exists in en`)
  }

  const start = html.indexOf('const MESSAGES = {')
  const end = html.indexOf('const RANGE_OPTIONS')
  const body = html.slice(0, start) + html.slice(end)
  for (const key of Object.keys(zh)) {
    assert.match(body, new RegExp(`\\b${key}\\b`), `i18n key ${key} is used`)
  }
})

test('HTML fallback text matches the zh-CN messages', () => {
  const zh = messages()['zh-CN']
  const simple = /<([a-z][\w-]*)\b[^>]*\bdata-i18n="([^"]+)"[^>]*>([^<]+)<\/\1>/g
  let checked = 0
  for (const match of html.matchAll(simple)) {
    const [, , key, text] = match
    if (!(key in zh)) continue
    const fallback = text.replace(/\s+/g, ' ').trim()
    if (!fallback) continue
    assert.equal(
      fallback,
      zh[key],
      `fallback for ${key} matches zh-CN (keep both in sync)`
    )
    checked += 1
  }
  assert.ok(checked > 40, `checked ${checked} fallbacks`)
})

test('reset-group defaults restore the config defaults', () => {
  const defaults = resetDefaults()
  assert.deepEqual(defaults.toggles, {
    compact: true,
    userBubble: true,
    composerBeam: true,
    sendEffect: true,
    sidebarBeam: true
  })
  assert.equal(defaults.sendEffect.sendEffectStyle, 'pulse')
  assert.equal(defaults.sendEffect.sendEffectDuration, 460)
  assert.deepEqual(defaults.approval, { approvalEffect: 'pulse' })
  assert.deepEqual(defaults.status, { statusEffect: 'sweep' })
  assert.equal(defaults.skin.composerSkin, false)
})

test('approval effect is selectable and defaults to pulse', () => {
  assert.match(html, /<select id="uiApprovalEffect"><\/select>/)
  assert.match(html, /saveUi\(\{ approvalEffect: event\.target\.value \}\)/)
  assert.match(html, /'approvalEffect',/)
  for (const key of [
    'approvalEffectPulse',
    'approvalEffectSweep',
    'approvalEffectGlow',
    'approvalEffectOff'
  ]) {
    assert.ok(html.includes(key), `panel lists ${key}`)
  }
})

test('approval effect styles are gated by variant and reduced-motion safe', () => {
  for (const variant of ['pulse', 'sweep', 'glow']) {
    assert.ok(
      uiCss.includes(`data-powertools-approval-effect="${variant}"`),
      `stylesheet styles the ${variant} variant`
    )
  }
  for (const name of ['pt-approval-sweep', 'pt-approval-glow']) {
    assert.match(uiCss, new RegExp(`@keyframes ${name}\\b`))
  }
  // `off` adds no pseudo-element, so nothing is left behind.
  assert.ok(
    !/data-powertools-approval-effect="off"[\s\S]{0,200}::(?:before|after)/.test(uiCss),
    'off variant has no pseudo-element rule'
  )
  const reduced = reducedMotionBlocks(uiCss)
  for (const variant of ['pulse', 'sweep', 'glow']) {
    assert.ok(
      reduced.includes(`data-powertools-approval-effect="${variant}"`),
      `reduced motion covers the ${variant} variant`
    )
  }
  assert.ok(
    !uiCss.includes('data-agent-activity-status="attention"'),
    'attention is still not a real activity status'
  )
})

test('status bar effect is selectable and defaults to sweep', () => {
  assert.match(html, /<select id="uiStatusEffect"><\/select>/)
  assert.match(html, /saveUi\(\{ statusEffect: event\.target\.value \}\)/)
  assert.match(html, /'statusEffect',/)
  for (const key of [
    'statusEffectSweep',
    'statusEffectPulse',
    'statusEffectGlow',
    'statusEffectOff'
  ]) {
    assert.ok(html.includes(key), `panel lists ${key}`)
  }
})

test('status bar effects are gated by variant and reduced-motion safe', () => {
  for (const variant of ['sweep', 'pulse', 'glow']) {
    assert.ok(
      uiCss.includes(`data-powertools-status-effect="${variant}"`),
      `stylesheet styles the ${variant} variant`
    )
  }
  for (const name of ['pt-status-line', 'pt-status-pulse', 'pt-status-glow']) {
    assert.match(uiCss, new RegExp(`@keyframes ${name}\\b`))
  }
  // `off` adds no pseudo-element, so no status colour or line is left behind.
  assert.ok(
    !/data-powertools-status-effect="off"[\s\S]{0,200}::(?:before|after)/.test(uiCss),
    'off variant has no status bar pseudo-element rule'
  )
  const reduced = reducedMotionBlocks(uiCss)
  for (const variant of ['sweep', 'pulse', 'glow']) {
    assert.ok(
      reduced.includes(`data-powertools-status-effect="${variant}"`),
      `reduced motion covers the ${variant} variant`
    )
  }
  // The glow is an inset shadow on the clipped bar, never an outer glow.
  const glowRule = uiCss.match(
    /\[data-powertools-status-effect="glow"\]\s*\[data-orca-status-bar\]::before\s*\{([^}]*)\}/
  )?.[1]
  assert.ok(glowRule, 'glow variant rule exists')
  assert.match(glowRule, /box-shadow:\s*inset\b/)
  assert.doesNotMatch(glowRule, /animation:/, 'glow stays static on the pseudo-element')
})

test('guard is its own tab and never a DATA_TAB', () => {
  assert.match(html, /id="tab-guard"[^>]*data-tab="guard"/)
  assert.match(html, /id="view-guard"/)
  const dataTabs = html.match(/const DATA_TABS = \[([^\]]+)\]/)?.[1] ?? ''
  assert.ok(!dataTabs.includes('guard'), 'guard is not in DATA_TABS')
  assert.match(html, /const GUARD_TABS = \['guard'\]/)
  assert.match(html, /const TABS = DATA_TABS\.concat\(GUARD_TABS/)
  assert.match(html, /function loadGuard\(/)
  assert.match(html, /state\.tab === 'guard'/)
})

test('guard view exposes the audit, phase and status ids', () => {
  for (const id of [
    'guardRefresh',
    'guardClear',
    'guardState',
    'guardStatus',
    'phaseTimeline',
    'phaseSummary',
    'auditDecision',
    'auditSource',
    'auditSearch',
    'auditTable',
    'auditSummary',
    'auditPrevPage',
    'auditNextPage',
    'auditPageInfo'
  ]) {
    assert.equal(html.split(`id="${id}"`).length - 1, 1, `exactly one #${id}`)
  }
})

test('guard uses the C-prep RPC names and handles a missing backend', () => {
  for (const name of ['audit.list', 'audit.clear', 'phases.snapshot', 'guard.status']) {
    assert.ok(html.includes(`'${name}'`), `panel calls ${name}`)
  }
  assert.match(html, /failures\.push\('audit\.list'\)/)
  assert.match(html, /failures\.push\('phases\.snapshot'\)/)
  assert.match(html, /failures\.push\('guard\.status'\)/)
  assert.match(html, /guardUnavailable/)
  assert.match(html, /auditUnavailable/)
  assert.ok(html.includes('state.guard.audit.error'))
})

test('guard filter, clear and pagination paths exist', () => {
  assert.match(html, /byId\('auditDecision'\)\.addEventListener\('change'/)
  assert.match(html, /byId\('auditSource'\)\.addEventListener\('change'/)
  assert.match(html, /byId\('auditSearch'\)\.addEventListener\('input'/)
  assert.match(html, /byId\('auditPrevPage'\)\.addEventListener/)
  assert.match(html, /byId\('auditNextPage'\)\.addEventListener/)
  assert.match(html, /window\.confirm\(t\('guardClearConfirm'\)\)/)
  assert.match(html, /AUDIT_FETCH_LIMIT/)
  assert.match(html, /AUDIT_PAGE_SIZE/)
})

test('task A telemetry fields are rendered, not recomputed from request rows', () => {
  for (const token of [
    'speedSeries',
    'ttftMs',
    'streamingMs',
    'wholeTps',
    'tpsMode',
    'hasUsage',
    'cacheReadTokens',
    'cacheBaseTokens',
    'cacheHitRate',
    'avgTtftMs',
    'p50TtftMs',
    'p90TtftMs',
    'lastTtftMs',
    'peakTps',
    'streamedRequests',
    'contextOccupancy',
    'contextUsedTokens',
    'contextWindowTokens',
    'compactions',
    'loadedTurns',
    'turnLimit',
    'truncated'
  ]) {
    assert.ok(html.includes(token), `panel renders ${token}`)
  }
  assert.ok(!html.includes('modelCacheStats'), 'model cache is not derived from request rows')
  assert.match(html, /snapshot\.speedSeries/)
  assert.match(html, /snapshot\.truncated/)
})

test('telemetry and guard classes are defined in visual.css', () => {
  for (const name of [
    'inline-notice',
    'speed-area',
    'speed-line',
    'speed-dot',
    'context-card',
    'context-meter',
    'badge',
    'badge-danger',
    'badge-deny',
    'badge-warn',
    'guard-status',
    'guard-rule',
    'phase-timeline',
    'phase-row',
    'phase-chip',
    'phase-guard-deny',
    'audit-summary'
  ]) {
    assert.match(css, new RegExp(`\\.${name}\\b`), `CSS defines .${name}`)
  }
  assert.match(css, /#speedChart\s*\{/)
  assert.match(css, /#view-requests th:nth-child\(12\)/)
})

test('native chat FX are pure CSS and reduced-motion safe', () => {
  for (const selector of [
    '[data-native-chat-tool-run-state="live"]',
    '[data-native-chat-approval-card]',
    '[data-native-chat-question-card]',
    '[data-native-chat-message-id][data-native-chat-reply-landed]',
    '[data-orca-status-bar]'
  ]) {
    assert.ok(uiCss.includes(selector), `stylesheet defines ${selector}`)
  }
  for (const name of ['pt-tool-live', 'pt-needs-you', 'pt-reply-landed', 'pt-status-line']) {
    assert.match(uiCss, new RegExp(`@keyframes ${name}\\b`))
  }
  const reduced = reducedMotionBlocks(uiCss)
  for (const selector of [
    '[data-native-chat-tool-run-state="live"]',
    '[data-native-chat-approval-card]',
    '[data-native-chat-question-card]',
    '[data-native-chat-reply-landed]',
    '[data-orca-status-bar]'
  ]) {
    assert.ok(reduced.includes(selector), `reduced motion covers ${selector}`)
  }
  // The chat FX reuse the existing html[data-powertools-ui="on"] gateway.
  assert.ok(!html.includes('chatFx'), 'no chat FX config key was added')
})

test('sidebar beam matches the real activity status enum', () => {
  for (const status of [
    'working',
    'monitoring',
    'permission',
    'blocked',
    'waiting',
    'failed',
    'interrupted',
    'unconfirmed',
    'unread'
  ]) {
    assert.ok(
      uiCss.includes(`data-agent-activity-status="${status}"`),
      `sidebar styles ${status}`
    )
  }
  assert.ok(
    !uiCss.includes('data-agent-activity-status="attention"'),
    'attention is not a real activity status in 1.4.310'
  )
})

test('panel views and charts animate once with reduced-motion coverage', () => {
  assert.match(css, /\.view:not\(\[hidden\]\)\s*\{[^}]*animation:\s*ptv-view-in/)
  assert.match(css, /\.bar-rect\s*\{[^}]*animation:\s*ptv-bar-rise/)
  assert.match(css, /\.bar-rect\s*\{[^}]*animation-delay:\s*calc\(var\(--i/)
  assert.match(css, /\.speed-line\s*\{[^}]*animation:\s*ptv-speed-draw/)
  assert.match(css, /\.speed-area\s*\{[^}]*animation:\s*ptv-fade-in/)
  for (const name of ['ptv-view-in', 'ptv-bar-rise', 'ptv-speed-draw', 'ptv-fade-in']) {
    assert.match(css, new RegExp(`@keyframes ${name}\\b`))
  }
  assert.match(html, /setProperty\('--i', String\(index\)\)/)
  assert.match(html, /setAttribute\('pathLength', '1'\)/)
  assert.ok(reducedMotionBlocks(css).length > 0, 'visual.css keeps a reduced-motion block')
})

