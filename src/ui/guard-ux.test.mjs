// Guard UX contract: the Guard tab must explain what the guard protects,
// summarize activity, describe rules in plain language, surface blocked or
// failed events, and keep the audit table as the secondary "all events" view.
// Check the panel's text and layout contracts and exercise its audit controls.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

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

test('Guard opens the audit table from its shortcuts and confirms clearing inside the panel', async (t) => {
  const events = Array.from({ length: 101 }, (_, index) => ({
    at: Date.UTC(2026, 0, 1) + 100 - index,
    tool: 'Read',
    agent: 'claude',
    decision: index === 100 ? 'deny' : 'allow',
    rule: index === 100 ? 'R1' : undefined
  }))
  const calls = []
  let clearFails = true
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'http://localhost/panels/dashboard/index.html',
    beforeParse(window) {
      window.matchMedia = () => ({ matches: false, addEventListener() {} })
      window.HTMLCanvasElement.prototype.getContext = () => null
      window.HTMLElement.prototype.scrollIntoView = function () {
        this.dataset.scrolled = 'true'
      }
      window.HTMLDialogElement.prototype.showModal = function () { this.open = true }
      window.HTMLDialogElement.prototype.close = function () { this.open = false }
      window.confirm = () => false
      for (const file of ['guard-ops.js', 'guard-center.js']) {
        window.eval(readFileSync(new URL(`../../panels/dashboard/${file}`, import.meta.url), 'utf8'))
      }
      window.orca = {
        locale: 'en',
        on() {},
        settings: { async get() { return { language: 'en' } }, onDidChange() {} },
        plugin: {
          on() {},
          async request(name) {
            calls.push(name)
            if (name === 'guard.status') return { mode: 'audit' }
            if (name === 'audit.list') return { available: true, events: events.slice() }
            if (name === 'audit.clear') {
              if (clearFails) throw new Error('EPERM: raw filesystem path')
              events.length = 0
              return { cleared: true }
            }
            return {}
          }
        }
      }
    }
  })
  t.after(() => dom.window.close())
  const doc = dom.window.document
  const byId = (id) => doc.getElementById(id)
  async function waitFor(predicate) {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (predicate()) return
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    assert.ok(predicate(), 'dashboard did not finish rendering')
  }

  await waitFor(() => calls.includes('ui.get'))
  byId('tab-guard').click()
  await waitFor(() => doc.querySelector('[data-gc-action="locate-audit"]'))
  const audit = doc.querySelector('.guard-audit-block')
  byId('auditCollapse').click()
  assert.equal(audit.classList.contains('is-collapsed'), true)
  doc.querySelector('[data-gc-action="focus-audit"]').click()
  assert.equal(audit.classList.contains('is-collapsed'), false)
  assert.equal(audit.dataset.scrolled, 'true')

  byId('auditCollapse').click()
  const search = byId('auditSearch')
  search.value = 'excluded'
  search.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  doc.querySelector('[data-gc-action="locate-audit"]').click()
  assert.equal(audit.classList.contains('is-collapsed'), false)
  assert.match(byId('auditPageInfo').textContent, /2 \/ 2/)
  assert.equal(search.value, '')
  assert.equal(byId('auditTable').querySelector('.is-focused')?.dataset.scrolled, 'true')

  byId('guardClear').click()
  assert.equal(byId('guardClearDialog')?.open, true)
  byId('guardClearCancel').click()
  assert.equal(byId('guardClearDialog').open, false)
  assert.equal(calls.includes('audit.clear'), false)

  byId('guardClear').click()
  byId('guardClearConfirm').click()
  await waitFor(() => !byId('guardClear').disabled)
  assert.equal(events.length, 101)
  assert.match(doc.body.textContent, /Could not clear the audit records/)
  assert.doesNotMatch(doc.body.textContent, /EPERM: raw filesystem path/)

  clearFails = false
  byId('guardClear').click()
  byId('guardClearConfirm').click()
  byId('guardClearConfirm').click()
  await waitFor(() => byId('auditTable').rows.length === 0)
  assert.equal(calls.filter((name) => name === 'audit.clear').length, 2)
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

// ---------------------------------------------------------------------------
// Audit session filter. The panel's own functions are evaluated here because
// they are the only place the "filter to this session" button takes effect.
// ---------------------------------------------------------------------------

function auditFilterFactory() {
  const start = html.indexOf('function auditSessionLink')
  const end = html.indexOf('function buildDecisionOptions', start)
  assert.ok(start > 0 && end > start, 'the audit session filter functions are present')
  const source = html.slice(start, end)
  return new Function('state', `${source}; return { auditFiltered: auditFiltered }`)
}

test('the audit session filter follows the guard model, not a workspace guess', () => {
  const events = [
    { at: 40, terminal: 'term-a', agent: 'claude', ws: 'ws-1', tool: 'Read' },
    { at: 30, terminal: 'term-b', agent: 'claude', ws: 'ws-1', tool: 'Bash' },
    { at: 20, terminal: null, agent: 'claude', ws: 'ws-1', tool: 'Edit' },
    { at: 10, terminal: null, agent: 'claude', ws: 'ws-1', tool: 'Journal Read' }
  ]
  const makeState = (session, attribution) => ({
    guard: {
      filters: { decision: 'all', source: 'all', session, workspace: 'all', search: '' },
      sessions: [
        { id: 'sess-a', terminal: 'term-a', agent: 'claude', workspaceId: 'ws-1' },
        { id: 'sess-b', terminal: 'term-b', agent: 'claude', workspaceId: 'ws-1' },
        { id: 'sess-c', terminal: null, agent: 'claude', workspaceId: 'ws-1' }
      ],
      audit: { events },
      auditAttribution: attribution
    }
  })

  const filter = auditFilterFactory()
  const attributed = makeState('sess-a', {
    events,
    links: {
      'audit:0': 'sess-a',
      'audit:1': 'sess-b',
      'audit:2': null,
      // The journal joined this raw audit row to sess-a even though the row
      // itself carries no terminal or real session id.
      'audit:3': 'sess-a'
    }
  })
  assert.deepEqual(
    filter(attributed).auditFiltered().map((event) => event.tool),
    ['Read', 'Journal Read'],
    'two same-agent same-workspace sessions stay separate, and the unmapped row is excluded'
  )

  const mixed = makeState('sess-c', attributed.guard.auditAttribution)
  assert.deepEqual(
    filter(mixed).auditFiltered().map((event) => event.tool),
    [],
    'a terminal-less session does not inherit its neighbours’ rows'
  )
  const fallback = makeState('sess-c', null)
  assert.deepEqual(
    filter(fallback).auditFiltered().map((event) => event.tool),
    ['Read', 'Bash', 'Edit', 'Journal Read'],
    'without a Guard model the legacy workspace + agent guess still mixes sessions'
  )

  const stale = makeState('sess-c', {
    events: [],
    links: { 'audit:0': 'sess-a' }
  })
  assert.deepEqual(
    filter(stale).auditFiltered().map((event) => event.tool),
    ['Read', 'Bash', 'Edit', 'Journal Read'],
    'attribution is ignored once the audit array it described was replaced'
  )

  assert.equal(
    filter(makeState('all', attributed.guard.auditAttribution)).auditFiltered().length,
    events.length,
    'the global audit view keeps every record'
  )
})
