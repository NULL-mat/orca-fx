// Guard UX contract: the Guard tab must explain what the guard protects,
// summarize activity, describe rules in plain language, surface blocked or
// failed events, and keep the audit table as the secondary "all events" view.
// Like the panel-contract tests, these are static checks against the HTML and
// stylesheet because the panel is one self-contained HTML document.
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

function messages() {
  const start = html.indexOf('const MESSAGES = {')
  const end = html.indexOf('const RANGE_OPTIONS')
  assert.ok(start > 0 && end > start, 'MESSAGES object is present')
  const source = html.slice(start + 'const MESSAGES = '.length, end).trim()
  return new Function(`return (${source})`)()
}

const all = messages()
const zh = all['zh-CN']
const en = all.en

function hasBoth(key) {
  assert.ok(key in zh, `${key} exists in zh-CN`)
  assert.ok(key in en, `${key} exists in en`)
}

test('guard mode banner explains off, audit and enforce in plain language', () => {
  assert.match(html, /id="guardModeBanner"/)
  for (const key of [
    'guardModeBannerOffTitle',
    'guardModeBannerOffExplain',
    'guardModeBannerAuditTitle',
    'guardModeBannerAuditExplain',
    'guardModeBannerEnforceTitle',
    'guardModeBannerEnforceExplain',
    'guardModeBannerUnknownTitle',
    'guardModeBannerUnknownExplain',
    'guardCoveredLabel',
    'guardNotCoveredLabel',
    'guardCoveredOff',
    'guardCoveredAudit',
    'guardCoveredEnforce',
    'guardCoveredUnknown',
    'guardNotCovered'
  ]) {
    hasBoth(key)
  }

  // Each mode picks its own title and explanation.
  assert.match(html, /mode === 'off'[\s\S]{0,160}guardModeBannerOffTitle/)
  assert.match(html, /mode === 'enforce'[\s\S]{0,160}guardModeBannerEnforceTitle/)
  assert.match(html, /mode === 'audit'[\s\S]{0,160}guardModeBannerAuditTitle/)
  assert.match(html, /guardModeBannerAuditExplain/)
  assert.match(html, /guardModeBannerEnforceExplain/)

  // Coverage is stated explicitly, including what enforce does not cover.
  assert.match(en.guardModeBannerAuditExplain, /nothing is stopped/i)
  assert.match(en.guardModeBannerEnforceExplain, /other agents are still audit-only/i)
  assert.match(en.guardNotCovered, /SSH\/WSL/i)
  assert.match(en.guardNotCovered, /manual terminal typing/i)
  assert.match(zh.guardCoveredEnforce, /其他 Agent 只记录/)
  assert.match(zh.guardNotCovered, /SSH\/WSL/)
})

test('at-a-glance summary shows mode, enabled rules, 24h counts and last event', () => {
  assert.match(html, /id="guardSummary"/)
  for (const key of [
    'guardSummaryLabel',
    'guardSummaryMode',
    'guardSummaryRules',
    'guardSummaryEvents',
    'guardSummaryDenied',
    'guardSummaryLast',
    'guardSummaryScope',
    'guardNoEventsYet',
    'guardUnavailableShort'
  ]) {
    hasBoth(key)
  }
  assert.match(html, /function renderGuardSummary/)
  assert.match(html, /events24h/)
  assert.match(html, /denied24h/)
  assert.match(html, /formatRelative\(stats\.lastAt\)/)
  assert.match(html, /enabledRules/)
  // Relative time is built with Intl, not raw timestamps.
  assert.match(html, /function relativeTimeFormatter/)
  assert.match(html, /Intl\.RelativeTimeFormat/)
  assert.match(html, /guardTimeNow/)
})

test('rules render as described cards with state and trigger history', () => {
  assert.match(html, /const GUARD_RULE_DEFS = \[/)
  for (const [id, nameKey, descKey] of [
    ['R1', 'guardRuleR1Name', 'guardRuleR1Desc'],
    ['R2', 'guardRuleR2Name', 'guardRuleR2Desc'],
    ['R3', 'guardRuleR3Name', 'guardRuleR3Desc']
  ]) {
    assert.ok(html.includes(`id: '${id}'`), `${id} is defined`)
    hasBoth(nameKey)
    hasBoth(descKey)
  }
  for (const key of [
    'guardRuleStateEnforce',
    'guardRuleStateEnforceHint',
    'guardRuleStateObserve',
    'guardRuleStateObserveOnly',
    'guardRuleStateObserveHint',
    'guardRuleStateDisabled',
    'guardRuleStateDisabledHint',
    'guardRuleStatePaused',
    'guardRuleStatePausedHint',
    'guardRuleStateUnknown',
    'guardRuleStateUnknownHint',
    'guardRuleMatchCount',
    'guardRuleLastMatched',
    'guardRuleNoMatches',
    'guardRuleStatsUnavailable',
    'guardRuleStatsScope'
  ]) {
    hasBoth(key)
  }
  assert.match(html, /function guardRuleState/)
  assert.match(html, /function renderGuardStatus/)
  assert.match(html, /guard-rule-id/)
  assert.match(html, /guardRuleMatchCount/)
  assert.match(html, /guardRuleLastMatched/)
  assert.match(zh.guardRuleR1Desc, /rm -rf/)
  assert.match(zh.guardRuleR2Desc, /只记录，不会拦截/)
  // The old bare `R1 ✓` chips are gone.
  assert.ok(!html.includes('${rule.enabled ? \'✓\' : \'✗\'}'))
})

test('needs attention lists blocked and error events, with clear empty states', () => {
  assert.match(html, /id="guardAttention"/)
  assert.match(html, /function renderAttention/)
  assert.match(html, /event\.decision === 'deny' \|\| event\.decision === 'error'/)
  assert.match(html, /guardAttentionEmpty/)
  assert.match(html, /guardAttentionEmptyNoEvents/)
  assert.match(html, /guardAttentionOff/)
  assert.match(html, /guardAttentionUnavailable/)
  assert.match(html, /guardAttentionMore/)
  for (const key of [
    'guardAttentionTitle',
    'guardAttentionHint',
    'guardAttentionCount',
    'guardAttentionMore',
    'guardAttentionEmpty',
    'guardAttentionEmptyNoEvents',
    'guardAttentionOff',
    'guardAttentionUnavailable',
    'guardAttentionDeniedTitle',
    'guardAttentionDenyExplain',
    'guardAttentionDenyExplainNoRule',
    'guardAttentionErrorTitle',
    'guardAttentionErrorExplain'
  ]) {
    hasBoth(key)
  }
  // Empty text must name the filter, not just say "no data".
  assert.match(en.guardAttentionEmpty, /current filter/i)
  assert.match(zh.guardAttentionEmpty, /当前筛选/)
  // Each item opens the Guard-scoped detail panel.
  assert.match(html, /function openAuditDetail/)
  assert.match(html, /id="guardDetailPanel"/)
  assert.match(html, /id="guardDetailClose"/)
  assert.match(html, /guardDetailExplanation/)
  for (const key of [
    'guardDetails',
    'guardDetailsFor',
    'guardDetailTitle',
    'guardDetailSecondary',
    'guardDetailClose',
    'guardDetailExplanation',
    'guardDetailKind',
    'guardDetailHost',
    'guardDetailTerminal',
    'guardDetailDuration',
    'guardDetailBytes',
    'guardDetailCallId'
  ]) {
    hasBoth(key)
  }
})

test('audit empty state distinguishes guard-off, empty audit and filters', () => {
  assert.match(html, /function auditEmptyMessage/)
  for (const key of [
    'auditEmptyGuardOff',
    'auditEmptyNoRecords',
    'auditEmptyFiltered'
  ]) {
    hasBoth(key)
  }
  assert.match(html, /if \(mode === 'off'\) return t\('auditEmptyGuardOff'\)/)
  assert.match(html, /return t\('auditEmptyNoRecords'\)/)
  assert.match(html, /return t\('auditEmptyFiltered'\)/)
  assert.match(en.auditEmptyGuardOff, /Guard is off/i)
  assert.match(en.auditEmptyNoRecords, /no tool calls have been recorded yet/i)
  assert.match(en.auditEmptyFiltered, /No events match the current filters/i)
  assert.match(html, /id="auditEmptyState"/)
})

test('decision chips are plainly labelled and explained with a legend', () => {
  assert.match(html, /class="decision-legend"/)
  for (const key of [
    'decisionAllow',
    'decisionDeny',
    'decisionObserve',
    'decisionError',
    'decisionAllowExplain',
    'decisionObserveExplain',
    'decisionDenyExplainGeneric',
    'decisionErrorExplain',
    'guardDecisionLegend'
  ]) {
    hasBoth(key)
  }
  // Plain labels, not the old verb-only chips.
  assert.equal(en.decisionAllow, 'Allowed')
  assert.equal(en.decisionDeny, 'Blocked')
  assert.equal(en.decisionObserve, 'Observed')
  assert.equal(en.decisionError, 'Error')
  assert.match(html, /decisionAllowExplain/)
  assert.match(html, /decisionDenyExplainGeneric/)
  assert.match(html, /decisionErrorExplain/)
})

test('loading, backend failure, write failure and truncation explain next steps', () => {
  for (const key of [
    'guardLoading',
    'guardLoadingShort',
    'guardLoadingHint',
    'guardUnavailableNext',
    'guardPartialNext',
    'auditWriteFailedHint',
    'auditTruncatedHint',
    'guardDroppedHint',
    'phaseUnavailable',
    'phaseUnavailableHint'
  ]) {
    hasBoth(key)
  }
  assert.match(html, /function guardInitialLoading/)
  assert.match(html, /state\.guard\.everLoaded/)
  assert.match(html, /auditTruncatedHint/)
  assert.match(html, /auditWriteFailedHint/)
  assert.match(html, /guardUnavailableNext/)
  assert.match(html, /guardLoadingHint/)
  assert.match(html, /id="auditNotice"/)
  assert.match(html, /aria-busy/)
})

test('timeline groups by terminal and shows human phases, times and explanations', () => {
  assert.match(html, /function renderPhases/)
  assert.match(html, /workspaceName\(item\.workspaceId\)/)
  assert.match(html, /terminalDisplay\(item\.terminal\)/)
  assert.match(html, /phase-title/)
  assert.match(html, /phase-steps/)
  assert.match(html, /formatRelative\(event\.at\)/)
  assert.match(html, /phaseExplainPrompt/)
  for (const key of [
    'phaseExplainPrompt',
    'phaseExplainWorking',
    'phaseExplainTool',
    'phaseExplainToolGeneric',
    'phaseExplainToolDuration',
    'phaseExplainBlocked',
    'phaseExplainWaiting',
    'phaseExplainDone',
    'phaseExplainGuardDeny',
    'phaseExplainGuardDenyNoRule',
    'phaseShowNewest'
  ]) {
    hasBoth(key)
  }
  // Raw workspace IDs are no longer the visible row title.
  assert.ok(!html.includes("element('span', 'phase-workspace', item.workspaceId)"))
  // Human phase labels, including "Waiting for you" and "Blocked by guard".
  assert.equal(en.phaseWaiting, 'Waiting for you')
  assert.equal(en.phaseTool, 'Tool call')
  assert.equal(en.phaseGuardDeny, 'Blocked by guard')
})

test('audit table keeps filters, search, pagination and the existing RPCs', () => {
  // Existing Guard DOM ids are preserved exactly once.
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
  for (const name of ['audit.list', 'audit.clear', 'phases.snapshot', 'guard.status']) {
    assert.ok(html.includes(`'${name}'`), `panel calls ${name}`)
  }
  assert.match(html, /failures\.push\('audit\.list'\)/)
  assert.match(html, /failures\.push\('phases\.snapshot'\)/)
  assert.match(html, /failures\.push\('guard\.status'\)/)
  assert.match(html, /byId\('auditDecision'\)\.addEventListener\('change'/)
  assert.match(html, /byId\('auditSource'\)\.addEventListener\('change'/)
  assert.match(html, /byId\('auditSearch'\)\.addEventListener\('input'/)
  assert.match(html, /byId\('auditPrevPage'\)\.addEventListener/)
  assert.match(html, /byId\('auditNextPage'\)\.addEventListener/)
  assert.match(html, /window\.confirm\(t\('guardClearConfirm'\)\)/)
  assert.match(html, /AUDIT_FETCH_LIMIT/)
  assert.match(html, /AUDIT_PAGE_SIZE/)
  // All events is the secondary view: the summary/rules/attention come first.
  const guard = html.slice(html.indexOf('id="view-guard"'), html.indexOf('id="view-metal"'))
  assert.ok(guard.indexOf('id="guardModeBanner"') < guard.indexOf('id="guardStatus"'))
  assert.ok(guard.indexOf('id="guardStatus"') < guard.indexOf('id="guardAttention"'))
  assert.ok(guard.indexOf('id="guardAttention"') < guard.indexOf('id="phaseTimeline"'))
  assert.ok(guard.indexOf('id="phaseTimeline"') < guard.indexOf('id="auditTable"'))
  assert.match(html, /data-i18n="guardDetails"/)
})

test('guard i18n keys stay in sync across languages', () => {
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort())
  for (const key of [
    'guardTitle',
    'guardHint',
    'guardMode',
    'guardRules',
    'phaseTimeline',
    'auditEvents'
  ]) {
    hasBoth(key)
  }
})

test('new Guard layout classes exist in the single stylesheet', () => {
  for (const name of [
    'guard-mode-banner',
    'mode-banner-head',
    'mode-explain',
    'mode-coverage',
    'coverage-item',
    'guard-summary',
    'guard-rule',
    'guard-rule-name',
    'guard-rule-desc',
    'guard-rule-meta',
    'guard-meta-details',
    'guard-attention',
    'attention-item',
    'attention-head',
    'attention-explain',
    'guard-empty-state',
    'guard-detail-panel',
    'phase-row',
    'phase-title',
    'phase-steps',
    'phase-step',
    'phase-time',
    'phase-explain',
    'decision-legend',
    'guard-filterbar',
    'audit-summary'
  ]) {
    assert.match(css, new RegExp(`\\.${name}\\b`), `CSS defines .${name}`)
  }
  assert.match(css, /\.inline-notice\.is-error/)
  assert.match(css, /@media \(max-width: 480px\)/)
  // No horizontal overflow except the audit table wrapper.
  assert.match(css, /\.table-wrap\s*\{[^}]*overflow:\s*auto/)
})
