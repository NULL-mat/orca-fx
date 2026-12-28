// Static contract checks for the Orca FX panel markup, styles and i18n.
// No DOM dependency: the panel is HTML-in-HTML, so reading the two files is
// enough to catch removed features, duplicate sections and class drift.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Script } from 'node:vm'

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
).replace(/\r\n/g, '\n')
const manifest = JSON.parse(
  readFileSync(new URL('../../orca-plugin.json', import.meta.url), 'utf8')
)

test('panel scripts are valid classic JavaScript', () => {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  assert.ok(scripts.length > 0, 'panel has scripts')
  for (const [, attrs, inline] of scripts) {
    const src = attrs.match(/\bsrc\s*=\s*"([^"]+)"/)?.[1]
    if (src) {
      const code = readFileSync(
        new URL(`../../panels/dashboard/${src}`, import.meta.url),
        'utf8'
      )
      assert.doesNotThrow(
        () => new Script(code, { filename: src }),
        `${src} parses as a classic script`
      )
      continue
    }
    assert.ok(inline.trim(), 'inline script is not empty')
    assert.doesNotThrow(
      () => new Script(inline, { filename: 'panels/dashboard/index.html' }),
      'inline panel script parses'
    )
  }
})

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

test('precision instrument identity re-themes v2 without removing it', () => {
  assert.ok(css.includes('Design system v2'), 'the later v2 system is still present')
  const start = css.indexOf('Design system v3')
  const end = css.indexOf('/* ---- reduced motion', start)
  assert.ok(start > 0 && end > start, 'the v3 identity layer is present')
  const identity = css.slice(start, end)

  // Panel-owned paper/ink surfaces and the ice/amber dual accent.
  assert.match(identity, /--ptv-bg:\s*#f6f4ef/)
  assert.match(identity, /--ptv-ice:\s*#0e6c7a/)
  assert.match(identity, /--ptv-amber:\s*#8a5a00/)
  assert.match(identity, /--ptv-bg:\s*#0a0a0b/)
  assert.match(identity, /--ptv-fg:\s*#e8e5df/)
  assert.match(identity, /--ptv-ice:\s*#7fd4e6/)
  assert.match(identity, /--ptv-amber:\s*#d9a441/)

  // Squarer hierarchy: 4/6/10, with pills kept for status only.
  assert.match(identity, /--ptv-radius-xs:\s*4px/)
  assert.match(identity, /--ptv-radius-sm:\s*6px/)
  assert.match(identity, /--ptv-radius:\s*10px/)
  const tab = identity.match(/\n\.tab\s*\{([^}]*)\}/)?.[1] ?? ''
  assert.match(tab, /border-radius:\s*0/)
  assert.match(
    identity,
    /\.tab\[aria-selected="true"\]::after\s*\{[^}]*background:\s*var\(--ptv-ice\)/
  )

  // Metrics are one ruled deck, not floating cards.
  const cards = identity.match(/\n\.cards\s*\{([^}]*)\}/)?.[1] ?? ''
  assert.match(cards, /display:\s*flex/)
  assert.match(cards, /gap:\s*1px/)
  const card = identity.match(/\n\.cards \.card\s*\{([^}]*)\}/)?.[1] ?? ''
  assert.match(card, /border:\s*0/)
  assert.match(card, /border-radius:\s*0/)
  assert.match(card, /box-shadow:\s*none/)

  // Editorial section labels keep an ice tick; the effects hub is flat.
  assert.match(
    identity,
    /\.section-head h2::before[\s\S]{0,160}background:\s*var\(--ptv-ice\)/
  )
  const effect = identity.match(/\n\.effect-card\s*\{([^}]*)\}/)?.[1] ?? ''
  assert.match(effect, /box-shadow:\s*none/)
  assert.match(effect, /border-radius:\s*8px/)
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
  assert.equal(html.split('id="providerBars"').length - 1, 1, 'exactly one #providerBars')
  for (const id of ['modelBars', 'workspaceBars']) {
    assert.ok(!html.includes(`id="${id}"`), `#${id} moved into Overview as a table`)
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
  assert.ok(html.includes('statusBarHint'))
  assert.ok(!html.includes('状态栏的“界面”项'))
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
    'notice'
  ]) {
    assert.match(html, new RegExp(`class="[^"]*\\b${name}\\b`), `HTML uses .${name}`)
    assert.match(css, new RegExp(`\\.${name}\\b`), `CSS defines .${name}`)
  }
  assert.match(html, /element\('div', 'detail-row'\)/)
  assert.match(css, /\.detail-row\b/)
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
  // Metal material labels are delivered at runtime by the worker's
  // `METAL_MATERIALS` table (`material.labelKey`), so the panel references them
  // by data rather than by a literal.
  const runtimeLabels = new Set([
    'metalMaterialLiquidSilver',
    'metalMaterialMirrorChrome',
    'metalMaterialColorChrome',
    'metalMaterialTitanium',
    'metalMaterialLiquidGold',
    'metalMaterialDarkMetal',
    'metalMaterialBrushed',
    'metalMaterialAurora'
  ])
  for (const key of Object.keys(zh)) {
    if (runtimeLabels.has(key)) continue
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
  assert.ok(!('toggles' in defaults), 'the standalone toggles group is gone')
  assert.deepEqual(defaults.compact, {
    compact: true,
    compactFontSize: 13,
    compactLineHeight: 1.3,
    compactFontWeight: 400,
    compactCodeFontSize: 12,
    compactGap: 4,
    compactParagraphGap: 0.25
  })
  assert.deepEqual(defaults.bubble, {
    userBubble: true,
    bubblePreset: 'ocean',
    bubbleColor: '#2563eb',
    bubbleOpacity: 35,
    bubbleBorder: true,
    bubbleSkin: 'off',
    bubbleSkinIntensity: 80,
    bubbleSkinOpacity: 92,
    bubbleSkinGlow: 65,
    bubbleSkinSpeed: 1,
    bubbleSkinOverflow: false,
    bubbleSkinAnimated: true,
    bubbleSkinBorder: true,
    bubbleSkinTheme: 'auto'
  })
  assert.deepEqual(defaults.beam, {
    composerBeam: true,
    beamPalette: 'aurora',
    beamSpeed: 1,
    beamWidth: 2,
    beamRadius: 0,
    beamIdleFade: true,
    beamTrigger: 'focus',
    beamMotion: 'rotate',
    beamForm: 'wide',
    beamQuality: 'smooth',
    beamTheme: 'aurora',
    beamEnd: 'fade',
    beamDirection: 'cw',
    beamLength: 120,
    beamBrightness: 70,
    beamGlow: 45,
    beamTrail: 60,
    beamOpacity: 80,
    beamParticleDensity: 40,
    beamPixelSize: 2,
    beamPixelDensity: 50,
    beamFlickerRate: 2,
    beamSuccess: false
  })
  assert.deepEqual(defaults.sendEffect, {
    sendEffect: true,
    sendEffectStyle: 'pulse',
    sendEffectDuration: 460
  })
  assert.deepEqual(defaults.approval, { approvalEffect: 'pulse' })
  assert.deepEqual(defaults.status, {
    statusEffect: 'particle',
    statusFxMode: 'perState',
    statusFxMapping: {
      working: { style: 'particle' },
      waiting: { style: 'pixel' },
      approval: { style: 'pulse' },
      completed: { style: 'soft' },
      failed: { style: 'static' },
      idle: { style: 'static' }
    },
    statusFxPosition: 'both',
    statusFxThickness: 4,
    statusFxBrightness: 65,
    statusFxSpeed: 45,
    statusFxDensity: 100,
    statusFxTrail: 100,
    statusFxGlow: 60,
    statusFxColor: '',
    statusFxFps: 45,
    statusFxAnimated: true
  })
  assert.deepEqual(defaults.statusBarItems, {
    statusBarToken: true,
    statusBarUi: true
  })
  assert.deepEqual(defaults.skin, {
    composerSkin: false,
    composerSkinPreset: 'frosted-crystal',
    composerSkinImage: '',
    composerSkinVeil: 35,
    skinPrimaryColor: '#bfe4f2',
    skinSecondaryColor: '#8b7cf6',
    skinBackgroundOpacity: 62,
    skinMaterialStrength: 60,
    skinTextureDensity: 55,
    skinBorderWidth: 1.5,
    skinCornerRadius: 0,
    skinDecorationCoverage: 55,
    skinGlow: 45,
    skinPlacement: 'diagonal',
    skinMotion: 'flow',
    skinTrigger: 'always',
    skinFavorites: [],
    skinCustomProfiles: {},
    crystalColor: '#bfe4f2',
    crystalDensity: 55,
    crystalOpacity: 62,
    crystalReach: 52,
    crystalGrain: 45,
    crystalComplexity: 58,
    crystalPlacement: 'diagonal',
    crystalMode: 'static',
    crystalSize: 50,
    crystalRefraction: 55,
    auroraBandCount: 5,
    auroraFlowSpeed: 35,
    auroraColorBlend: 70,
    auroraWaveAmplitude: 45,
    metalSkinRoughness: 30,
    metalSkinReflection: 78,
    metalSkinDispersion: 24,
    metalSkinDeform: 40,
    pixelNeonSize: 8,
    pixelNeonDensity: 55,
    pixelNeonFlicker: 2,
    pixelNeonDecoration: 'none',
    nebulaDensity: 55,
    nebulaGlow: 60,
    nebulaStars: 45,
    nebulaBand: 55,
    rippleFrequency: 50,
    rippleCaustic: 55,
    rippleRefraction: 50,
    rippleFlow: 45,
    obsidianFacet: 55,
    obsidianWidth: 45,
    obsidianReflection: 60,
    obsidianSharpness: 55,
    dawnFog: 55,
    dawnSunGlow: 50,
    dawnHorizon: 50,
    dawnSunSize: 40,
    cyberCircuit: 50,
    cyberMatrix: 55,
    cyberFlicker: 35,
    cyberEdgeGlow: 50,
    jadeVein: 50,
    jadeMineral: 55,
    jadeGold: 45,
    jadeTranslucency: 55,
    silkFold: 55,
    silkFoldDepth: 50,
    silkSheen: 55,
    silkFlow: 45,
    lavaCrack: 55,
    lavaHeat: 55,
    lavaCrystal: 50,
    lavaGlow: 55
  })
  assert.deepEqual(defaults.background, {
    appBackground: false,
    appBackgroundScope: 'both',
    appBackgroundPreset: 'nebula',
    appBackgroundImage: '',
    appBackgroundVeil: 55,
    appBackgroundTexture: 100,
    appBackgroundMotion: false
  })
  assert.equal(defaults.sidebar, undefined)
})

test('frosted crystal controls appear for the preset and persist every field', () => {
  assert.match(html, /id="uiCrystalOptions"[^>]*hidden/)
  assert.match(html, /class="ui-grid crystal-options"/)
  for (const id of [
    'uiCrystalColor',
    'uiCrystalDensity',
    'uiCrystalDensityValue',
    'uiCrystalOpacity',
    'uiCrystalOpacityValue',
    'uiCrystalReach',
    'uiCrystalReachValue',
    'uiCrystalGrain',
    'uiCrystalGrainValue',
    'uiCrystalComplexity',
    'uiCrystalComplexityValue',
    'uiCrystalPlacement',
    'uiCrystalMode'
  ]) {
    assert.ok(html.includes(`id="${id}"`), `${id} exists`)
  }
  for (const key of [
    'crystalColor',
    'crystalDensity',
    'crystalOpacity',
    'crystalReach',
    'crystalGrain',
    'crystalComplexity',
    'crystalPlacement',
    'crystalMode'
  ]) {
    assert.ok(html.includes(`data-i18n="${key}"`), `${key} has a label`)
    assert.ok(
      html.slice(html.indexOf('const UI_CONFIG_KEYS'), html.indexOf('const ARIA_LABELS'))
        .includes(`'${key}'`),
      `UI_CONFIG_KEYS includes ${key}`
    )
    assert.ok(
      html.slice(html.indexOf('const RESET_DEFAULTS'), html.indexOf('const UI_CONFIG_KEYS'))
        .includes(`${key}:`),
      `the skin reset includes ${key}`
    )
  }
  // Controls are visible only for the procedural preset, and every control is
  // wired to a save call so the injected overlay updates without a reload.
  assert.match(
    html,
    /byId\('uiCrystalOptions'\)\.hidden = config\.composerSkinPreset !== 'frosted-crystal'/
  )
  assert.match(html, /bindRange\('uiCrystalDensity', 'uiCrystalDensityValue', 'crystalDensity'/)
  assert.match(html, /bindRange\('uiCrystalOpacity', 'uiCrystalOpacityValue', 'crystalOpacity'/)
  assert.match(html, /bindRange\('uiCrystalReach', 'uiCrystalReachValue', 'crystalReach'/)
  assert.match(html, /bindRange\('uiCrystalGrain', 'uiCrystalGrainValue', 'crystalGrain'/)
  assert.match(
    html,
    /bindRange\('uiCrystalComplexity', 'uiCrystalComplexityValue', 'crystalComplexity'/
  )
  assert.match(html, /scheduleUiSave\(\{ crystalColor: event\.target\.value \}\)/)
  assert.match(html, /void saveUi\(\{ crystalPlacement: event\.target\.value \}\)/)
  assert.match(html, /void saveUi\(\{ crystalMode: event\.target\.value \}\)/)
  for (const key of [
    'crystalPlacementDiagonal',
    'crystalPlacementBottomLeft',
    'crystalPlacementTopRight',
    'crystalPlacementAll',
    'crystalModeStatic',
    'crystalModeGrow',
    'crystalModeShimmer'
  ]) {
    assert.ok(html.includes(key), `${key} is offered`)
  }
  assert.match(css, /\.crystal-options\[hidden\]\s*\{[^}]*display:\s*none/)
})

test('status bar items stay in the manifest without a command', () => {  const items = manifest.contributes.statusBarItems
  assert.ok(Array.isArray(items), 'statusBarItems is declared')
  assert.deepEqual(
    items.map((item) => item.id),
    ['quota', 'ui']
  )
  assert.equal(items[0].text, 'Token --')
  assert.equal(items[0].icon, 'gauge')
  assert.equal(items[1].icon, 'layers')
  for (const item of items) {
    assert.ok(!('command' in item), `${item.id} has no command`)
    assert.ok(item.tooltip, `${item.id} keeps its tooltip`)
  }
  const commands = manifest.contributes.commands.map((command) => command.id)
  assert.ok(commands.includes('dashboard.summary'), 'the summary command stays')
  assert.ok(commands.includes('ui.toggleCompact'), 'the compact command stays')
})

test('status bar items group has two always-visible switches', () => {
  assert.match(html, /id="groupStatusBarItems"/)
  assert.match(html, /data-reset="statusBarItems"/)
  const start = html.indexOf('id="groupStatusBarItems"')
  const end = html.indexOf('data-i18n="skinOptions"', start)
  assert.ok(start > 0 && end > start, 'the status bar items group sits after the status effects')
  const group = html.slice(start, end)
  assert.match(group, /id="uiStatusBarToken"/)
  assert.match(group, /id="uiStatusBarUi"/)
  assert.ok(!group.includes('group-toggle'), 'no collapsing switch controls the group')
  assert.ok(!group.includes('group-options'), 'the two switches never fold away')
  for (const key of ['statusBarItems', 'statusBarItemsHint', 'statusBarToken', 'statusBarUi']) {
    assert.ok(html.includes(`data-i18n="${key}"`), `${key} has a readable label`)
  }
  assert.match(html, /statusBarToken: 'uiStatusBarToken'/)
  assert.match(html, /statusBarUi: 'uiStatusBarUi'/)
  assert.match(html, /statusBarToken: false/)
  assert.match(html, /statusBarUi: false/)
})

test('panel settings cover the two status bar config keys', () => {
  const keys = html.slice(html.indexOf('const UI_CONFIG_KEYS'), html.indexOf('const ARIA_LABELS'))
  for (const key of ['statusBarToken', 'statusBarUi']) {
    assert.ok(keys.includes(`'${key}'`), `UI_CONFIG_KEYS includes ${key}`)
  }
})

test('status FX preserve native selection and status indicators', () => {
  assert.doesNotMatch(uiCss, /data-powertools-sidebar(?:-canvas)?=/)
  assert.match(uiCss, /body:has\(\s+\[data-agent-activity-status="working"\]/)
  assert.match(uiCss, /\[data-orca-status-bar\]::before/)
})

test('the panel never renders the database path', () => {
  const start = html.indexOf('function renderMeta(')
  const end = html.indexOf('function renderView(')
  assert.ok(start > 0 && end > start, 'renderMeta is followed by renderView')
  const body = html.slice(start, end)
  assert.ok(!body.includes('dbPath'), 'renderMeta does not read dbPath')
  assert.match(body, /t\('subtitle'\)/)
  assert.match(body, /t\('readFailed'\)/)
  assert.ok(!html.includes('dbPath'), 'no panel markup or script mentions dbPath')
})

test('each effect group pairs its switch with its own options', () => {
  const toggles = [...html.matchAll(/class="group-toggle"[\s\S]*?id="(ui[A-Za-z]+)"/g)].map(
    (match) => match[1]
  )
  assert.deepEqual(toggles, [
    'uiCompact',
    'uiUserBubble',
    'uiComposerBeam',
    'uiSendEffect',
    'uiApprovalEffectEnabled',
    'uiStatusEffectEnabled',
    'uiComposerSkin',
    'uiAmbientFx',
    'uiCaretGlow',
    'uiCornerCharm',
    'uiAppBackground'
  ])
  assert.equal(
    (html.match(/class="group-options ui-grid/g) ?? []).length,
    11,
    'every effect group has one options container'
  )
  assert.ok(!html.includes('data-reset="toggles"'), 'the standalone switch group is gone')
  for (const reset of [
    'compact',
    'bubble',
    'beam',
    'sendEffect',
    'approval',
    'status',
    'skin',
    'background'
  ]) {
    assert.ok(html.includes(`data-reset="${reset}"`), `group ${reset} can be reset`)
  }
  assert.match(
    css,
    /\.settings-group:has\(\.group-toggle input:not\(:checked\)\) \.group-options\s*\{[^}]*display:\s*none/
  )
  assert.match(css, /\.group-toggle-track\s*\{/)
  assert.match(css, /\.group-toggle input:focus-visible \+ \.group-toggle-track/)
  for (const key of [
    'compact',
    'userBubble',
    'composerBeam',
    'sendEffect',
    'approvalOptions',
    'statusOptions',
    'composerSkin',
    'appBackgroundOptions',
    'appBackground'
  ]) {
    assert.ok(
      html.includes(`data-i18n="${key}"`),
      `the ${key} switch/group has a readable label`
    )
  }
})

test('approval effect is a switch plus a style select with no off option', () => {
  assert.match(html, /id="uiApprovalEffectEnabled"/)
  assert.match(html, /<select id="uiApprovalEffect"><\/select>/)
  assert.match(html, /byId\('uiApprovalEffectEnabled'\)\.addEventListener\('change'/)
  assert.match(
    html,
    /approvalEffect: event\.target\.checked \? state\.lastApprovalEffect : 'off'/
  )
  assert.match(html, /state\.lastApprovalEffect = event\.target\.value/)
  assert.match(html, /byId\('uiApprovalEffectEnabled'\)\.checked = approvalEnabled/)
  assert.match(html, /lastApprovalEffect: 'pulse'/)
  assert.ok(
    !html.includes("['off', 'approvalEffectOff']"),
    'off is controlled by the switch, not the select'
  )
  for (const key of ['approvalEffectPulse', 'approvalEffectSweep', 'approvalEffectGlow']) {
    assert.ok(html.includes(key), `panel lists ${key}`)
  }
})

test('status bar effect is a switch plus grouped capsules, not an off select', () => {
  assert.match(html, /id="uiStatusEffectEnabled"/)
  assert.match(html, /id="uiStatusFxMode"/)
  assert.match(html, /id="uiStatusFxState"/)
  assert.ok(!html.includes('id="uiStatusFxStyles"'), 'the duplicate text style options are gone')
  assert.ok(!html.includes('renderStatusStyleGroups'), 'no text style pills are rendered')
  assert.match(html, /id="uiStatusFxThumbs"/)
  assert.match(html, /byId\('uiStatusFxThumbs'\)\.addEventListener\('click'/)
  assert.match(html, /pickStatusStyle\(style\)/)
  assert.doesNotMatch(html, /id="groupSidebar"|data-effect-card="sidebarBeam"/)
  assert.ok(!html.includes('id="uiSidebarStyle"'))
  assert.ok(!html.includes('id="uiSidebarPosition"'))
  assert.ok(!html.includes('id="uiSidebarPalette"'))
  assert.match(html, /id="uiStatusFxPosition"/)
  assert.match(html, /byId\('uiStatusEffectEnabled'\)\.addEventListener\('change'/)
  assert.match(
    html,
    /statusEffect: event\.target\.checked\s*\n\s*\? state\.lastStatusEffect \|\| 'particle'/
  )
  assert.match(html, /state\.lastStatusEffect = statusFxStyleValue\(config\.statusEffect\)/)
  assert.match(html, /byId\('uiStatusEffectEnabled'\)\.checked = statusEnabled/)
  assert.match(html, /lastStatusEffect: 'particle'/)
  assert.ok(!html.includes('id="uiStatusEffect"'), 'the old select is gone')
  assert.ok(
    !html.includes("['off', 'statusEffectOff']"),
    'off is controlled by the switch, not the style pills'
  )
  for (const key of [
    'statusFxFiber',
    'statusFxPulse',
    'statusFxSoft',
    'statusFxDigital',
    'statusFxSpectrum',
    'statusFxPixel',
    'statusFxGather',
    'statusFxParticle',
    'statusFxAurora',
    'statusFxNeural',
    'statusFxLattice',
    'statusFxComet',
    'statusFxStatic',
    'statusFxActivity',
    'statusFxHistory'
  ]) {
    assert.ok(html.includes(key), `panel lists ${key}`)
  }
  for (const mode of ['statusFxModePerState', 'statusFxModeUniform']) {
    assert.ok(html.includes(mode), `panel lists ${mode}`)
  }
  for (const position of [
    'statusFxPositionTop',
    'statusFxPositionBottom',
    'statusFxPositionBoth',
    'statusFxPositionLocal',
    'statusFxPositionDots',
    'statusFxPositionWave'
  ]) {
    assert.ok(html.includes(position), `panel lists ${position}`)
  }
  assert.match(css, /#uiStatusFxState\s*\{[^}]*flex:\s*1 1 100%/, 'state pills wrap onto their own row')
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

test('approval effect paints the visible question card, not its wrapper', () => {
  assert.ok(
    !uiCss.includes(
      ':is([data-native-chat-approval-card], [data-native-chat-question-card])'
    ),
    'the full-width question wrapper is not the effect target'
  )
  assert.match(
    uiCss,
    /\[data-native-chat-question-card\]\s+div:has\(>\s*\[data-native-chat-dock-clip\]\)/,
    'the rounded question card wrapper is the effect target'
  )
  for (const variant of ['pulse', 'sweep', 'glow']) {
    const marker = `data-powertools-approval-effect="${variant}"`
    const start = uiCss.indexOf(marker)
    assert.ok(start >= 0, `${variant} rule exists`)
    const block = uiCss.slice(start, start + 1200)
    assert.match(block, /data-native-chat-dock-clip/, `${variant} targets the card`)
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

test('beam preview is wired to the canvas engine for particle and pixel qualities', () => {
  assert.match(html, /id="uiBeamCanvasPreview"/)
  assert.match(html, /beam-preview-canvas\.js/)
  assert.match(css, /\.beam-preview__canvas\s*\{/)
  assert.match(css, /\[data-canvas="on"\][\s\S]*?\.beam-preview__ring/)
})

test('Orca background group exposes scope, gallery, image, veil, texture and motion', () => {
  assert.match(html, /id="uiAppBackground"[^>]*type="checkbox"/)
  assert.match(html, /data-reset="background"/)
  assert.match(html, /<select id="uiAppBackgroundScope"><\/select>/)
  assert.match(html, /id="uiAppBackgroundGallery"[^>]*class="skin-gallery"/)
  assert.match(html, /id="uiAppBackgroundVeil"[^>]*min="0"[^>]*max="90"/)
  assert.match(html, /id="uiAppBackgroundTexture"[^>]*min="0"[^>]*max="100"/)
  assert.match(html, /id="uiAppBackgroundMotion"[^>]*type="checkbox"/)
  assert.match(html, /id="uiAppBackgroundFile"[^>]*type="file"/)
  assert.match(html, /id="uiAppBackgroundClear"/)
  for (const key of [
    'appBackgroundOptions',
    'appBackgroundHint',
    'appBackgroundScope',
    'appBackgroundPreset',
    'appBackgroundImage',
    'appBackgroundVeil',
    'appBackgroundTexture',
    'appBackgroundMotion'
  ]) {
    assert.ok(html.includes(`data-i18n="${key}"`), `${key} labels a control`)
  }
  for (const key of [
    'appBackgroundNone',
    'appBackgroundCustom',
    'appBackgroundImageStored',
    'appBackgroundImageEmpty',
    'appBackgroundNeedsImage',
    'appBackgroundQuiet',
    'appBackgroundLibrary',
    'appBackgroundMotionHint'
  ]) {
    assert.ok(html.includes(`t('${key}')`) || html.includes(`data-i18n="${key}"`), `${key} is rendered by the panel`)
  }
  assert.match(html, /function renderPresetGallery\(/)
  assert.match(html, /function renderBackgroundGallery\(/)
  assert.match(html, /createGalleryGroup\('quiet', t\('appBackgroundQuiet'\)/)
  assert.match(html, /createGalleryGroup\('library', t\('appBackgroundLibrary'\)/)
  assert.match(html, /quietBackgroundImage\(/)
  assert.match(html, /quietPreviewTint\(/)
  assert.match(html, /previewTint: quietPreviewTint\(entry, config, light\)/)
  assert.match(html, /skin-preview-frame/)
  assert.match(html, /skin-preview-tint/)
  assert.match(html, /<script src="quiet-bg\.js"><\/script>/)
  assert.match(html, /appBackgroundScopeBoth/)
  assert.match(html, /appBackgroundScopeChat/)
  assert.match(html, /appBackgroundScopeSidebar/)
  const keys = html.slice(html.indexOf('const UI_CONFIG_KEYS'), html.indexOf('const ARIA_LABELS'))
  for (const key of [
    'appBackground',
    'appBackgroundScope',
    'appBackgroundPreset',
    'appBackgroundImage',
    'appBackgroundVeil',
    'appBackgroundTexture',
    'appBackgroundMotion'
  ]) {
    assert.ok(keys.includes(`'${key}'`), `UI_CONFIG_KEYS includes ${key}`)
  }
})

test('Orca background CSS paints the whole shell or a single surface behind a veil', () => {
  for (const selector of [
    /\[data-powertools-background-scope="chat"\]\s+\.native-chat-appearance/,
    /\[data-powertools-background-scope="sidebar"\]\s+\[data-sidebar-content-shell\]/,
    /\[data-powertools-background-scope="sidebar"\]\s+#workspace-list-region/,
    /\[data-powertools-background-scope="sidebar"\]\s+\[data-right-sidebar-panel-card\]/,
    /\[data-powertools-background-mode="image"\]\[data-powertools-background-scope="both"\]\s+:is\(body, :fullscreen\)\s*\{/,
    /\[data-powertools-background-scope="both"\]\s+\[data-workspace-shell-content\]::before\s*\{/
  ]) {
    assert.match(uiCss, selector)
  }
  assert.match(uiCss, /--pt-bg-veil/)
  assert.match(uiCss, /var\(--pt-bg-image, none\)/)
  assert.match(uiCss, /background-size:\s*cover, cover\s*!important/)
  assert.match(uiCss, /background-position:\s*center, center\s*!important/)
  assert.match(html, /data-ptv-app-background/)
  assert.match(css, /\[data-ptv-app-background="on"\] body/)
  // Static surface paint only: no animation, filter or backdrop-filter.
  const block = uiCss.slice(
    uiCss.indexOf('/* ---- app background'),
    uiCss.indexOf('/* ---- quiet background layer')
  )
  assert.ok(block.length > 0, 'app background block is present')
  const shellRule = block.match(/\[data-powertools-background-scope="both"\]\s+:is\(([^)]+)\):not\(:fullscreen\),[\s\S]*?\{([^}]+)\}/)
  assert.ok(shellRule, 'both background modes share transparent window shells')
  for (const shell of ['[data-shell-card]', '[data-shell-top-strip]', '[data-right-sidebar-panel-card]', '.tab-group-canvas', '[data-orca-status-bar]']) {
    assert.ok(shellRule[1].includes(shell), shell)
  }
  assert.match(shellRule[2], /background-image:\s*none\s*!important/)
  for (const token of ['animation:', 'filter:', 'backdrop-filter:']) {
    assert.ok(!block.includes(token), `app background is static (no ${token})`)
  }
})

test('window backgrounds can show through native workspace, sidebar and tab controls', () => {
  const controls = uiCss.slice(
    uiCss.indexOf('/* Header controls have their own theme fills'),
    uiCss.indexOf('/* ---- app background')
  )
  assert.match(controls, /@media \(forced-colors: none\)/)
  assert.match(
    controls,
    /html\[data-powertools-background="on"\]:is\(\s*\[data-powertools-background-scope="both"\],\s*\[data-powertools-background-scope="sidebar"\]\s*\)\s*\[data-sidebar-header-actions\] > \.bg-worktree-sidebar\s*\{\s*background-color: transparent !important/
  )
  assert.match(
    controls,
    /\[data-powertools-background-scope="both"\]\s+\[data-testid="sortable-tab"\],/
  )
  assert.match(
    controls,
    /\.right-sidebar-activity-strip \[data-activity-item-id\]\s*\{\s*--tab-active: transparent/
  )
  assert.match(controls, /\[data-active="true"\][\s\S]+?border-color: color-mix/)
})

test('the chat background shows through Orca’s floating pane buttons', () => {
  assert.match(
    uiCss,
    /html\[data-powertools-background="on"\]:is\(\s*\[data-powertools-background-scope="both"\],\s*\[data-powertools-background-scope="chat"\]\s*\)\s*\.native-chat-appearance\s+\.pane-title-bar\[data-chromeless\]\s+:is\(\.pane-title-split-trigger, \.pane-title-close\)::before\s*\{\s*background-image: none !important;\s*\}/
  )
})

test('quiet background layer is pointer-free, static by default and motion-gated', () => {
  const block = uiCss.slice(
    uiCss.indexOf('/* ---- quiet background layer'),
    uiCss.indexOf('@keyframes pt-spin')
  )
  assert.ok(block.length > 0, 'quiet background block is present')
  assert.match(block, /\.orca-quiet-bg-layer\s*\{[\s\S]*position:\s*absolute/)
  assert.match(block, /\.orca-quiet-bg-layer\s*\{[\s\S]*z-index:\s*-1/)
  assert.match(block, /\.orca-quiet-bg-layer\s*\{[\s\S]*pointer-events:\s*none/)
  assert.match(block, /background-image:\s*var\(--oq-image/)
  assert.match(block, /background-position:\s*var\(--oq-position/)
  assert.match(block, /--oq-mask-color/)
  assert.match(block, /opacity:\s*var\(--oq-mask/)
  assert.match(block, /\[data-motion="true"\]::before\s*\{[^}]*animation:/)
  assert.match(block, /@keyframes oq-quiet-breathe/)
  assert.match(block, /(?:19|2[0-9]|[3-9][0-9])s\s+ease-in-out\s+infinite\s+alternate/)
  assert.match(block, /\[data-visible="false"\]::before\s*\{[^}]*animation-play-state:\s*paused/)
  assert.match(block, /prefers-reduced-motion:\s*reduce[\s\S]*animation:\s*none\s*!important/)
  // The quiet layer adds only CSS; no canvas/WebGL/frame loop is involved.
  assert.ok(!/requestAnimationFrame|getContext\(|createElement\(['"]canvas|webgl/i.test(block))
  assert.match(block, /\[data-powertools-background-mode="layer"\]/)
  assert.match(block, /:is\(body, :fullscreen\) > \.orca-quiet-bg-layer\s*\{\s*position:\s*fixed/)
  // The panel preview carries the same layer rules and quiet tint selectors.
  assert.match(css, /\.orca-quiet-bg-layer\s*\{/)
  assert.match(css, /\[data-ptv-app-background="quiet"\]/)
  assert.match(css, /\.skin-category__grid\s*\{/)
  assert.match(css, /\.skin-card--quiet\s+\.skin-preview\s*\{/)
  // Quiet thumbnails carry the live veil/texture tint over the real texture.
  assert.match(css, /\.skin-preview-tint\s*\{/)
  assert.match(css, /--quiet-preview-mask/)
  assert.match(css, /--quiet-preview-base/)
  // Dark-tone materials get the same visibility lift in both sheets; the
  // light tone is deliberately left unfiltered so it never clips to white.
  assert.match(block, /\[data-tone="dark"\]\s*\{[^}]*filter:\s*brightness\(1\.4\)\s*saturate\(1\.2\)/)
  assert.match(css, /\[data-tone="dark"\]\s*\{[^}]*filter:\s*brightness\(1\.4\)\s*saturate\(1\.2\)/)
})

test('checked switches use a contrasting knob in monochrome themes', () => {
  assert.match(
    css,
    /\.group-toggle input:checked \+ \.group-toggle-track::after\s*\{[^}]*background:\s*var\(--ptv-accent-fg/,
    'the checked knob follows the accent foreground token'
  )
})

test('models and workspaces render as Overview tables, not tabs', () => {
  assert.match(html, /const DATA_TABS = \['overview', 'requests'\]/)
  for (const tab of ['models', 'workspaces']) {
    assert.ok(!html.includes(`data-tab="${tab}"`), `${tab} tab is gone`)
    assert.ok(!html.includes(`id="tab-${tab}"`), `${tab} tab button is gone`)
    assert.ok(!html.includes(`id="view-${tab}"`), `${tab} view is gone`)
  }
  assert.equal(html.split('id="modelTable"').length - 1, 1, 'one #modelTable')
  assert.equal(html.split('id="workspaceTable"').length - 1, 1, 'one #workspaceTable')

  const overviewStart = html.indexOf('id="view-overview"')
  const overviewEnd = html.indexOf('id="view-requests"')
  assert.ok(overviewStart > 0 && overviewEnd > overviewStart, 'overview view exists')
  const overview = html.slice(overviewStart, overviewEnd)
  assert.match(overview, /id="providerBars"/, 'provider bars stay in Overview')
  assert.match(overview, /id="modelTable"/, 'model table lives in Overview')
  assert.match(overview, /id="workspaceTable"/, 'workspace table lives in Overview')
  assert.match(overview, /data-i18n="modelsTitle"/, 'model table caption/title stays')
  assert.match(overview, /data-i18n="workspacesTitle"/, 'workspace table caption/title stays')
  assert.match(overview, /class="stats-table model-stats-table"/, 'model table keeps table semantics')
  assert.match(
    overview,
    /class="stats-table workspace-stats-table"/,
    'workspace table keeps table semantics'
  )

  // The Overview branch renders the tables; no models/workspaces render branch remains.
  assert.match(html, /renderModelTable\(snapshot\)/)
  assert.match(html, /renderWorkspaceTable\(snapshot\)/)
  assert.ok(!html.includes("name === 'models'"), 'no models render branch')
  assert.ok(!html.includes("name === 'workspaces'"), 'no workspaces render branch')
  assert.ok(!html.includes('tabModels'), 'no tabModels i18n key')
  assert.ok(!html.includes('tabWorkspaces'), 'no tabWorkspaces i18n key')
})

test('agent identity palette loads before the guard center and paints rows', () => {
  assert.match(html, /<script src="agent-palette\.js"><\/script>/)
  const paletteAt = html.indexOf('agent-palette.js')
  const guardAt = html.indexOf('guard-center.js')
  assert.ok(paletteAt > 0 && guardAt > paletteAt, 'palette loads before the guard center')
  assert.match(html, /function paintAgentSurface\(node, agent\)/)
  assert.match(html, /paintAgentSurface\(sourceCell, event\.agent\)/)
  assert.match(html, /const sessionAgent = agentForSession\(item\.sessionId\)/)
  assert.match(html, /paintAgentSurface\(context, currentAgent\)/)
  assert.match(css, /--agent-accent/)
})

test('requests scope control exposes an explicit current chat and all requests', () => {
  assert.match(html, /<script src="requests-scope\.js"><\/script>/)
  assert.match(html, /const requestsScope = window\.OrcaFxRequestsScope/)
  assert.match(html, /function readAgentSessions\(\)/)
  assert.match(html, /requestsScope\.sessionsFromAgents\(result\?\.agents\)/)
  assert.match(html, /host\.call\('agents\.list'\)/)
  assert.match(html, /function readActiveFocus\(\)/)
  assert.match(html, /frame\.plugin\.request\('dashboard\.focus'/)

  const requestsStart = html.indexOf('id="view-requests"')
  const requestsEnd = html.indexOf('id="view-guard"')
  assert.ok(requestsStart > 0 && requestsEnd > requestsStart, 'requests view exists')
  const requests = html.slice(requestsStart, requestsEnd)
  assert.match(requests, /id="requestsScope"[^>]*role="group"/)
  assert.match(requests, /id="scopeCurrent"[^>]*data-i18n="scopeCurrentChat"/)
  assert.match(requests, /id="scopeAll"[^>]*data-i18n="scopeAllRequests"/)
  assert.match(requests, /id="scopeContext"[^>]*role="status"[^>]*aria-live="polite"/)
  assert.match(requests, /id="scopeHint"/)
  assert.match(requests, /id="scopeSession"/)
  assert.match(requests, /id="scopeSessionClear"/)
  assert.match(requests, /id="requestsStatus"[^>]*role="status"/)

  // The worker receives the session before its 200-row limit; the rendered
  // snapshot is then filtered again so the table matches the scope.
  assert.match(html, /\.\.\.\(sessionId \? \{ sessionId \} : \{\}\)/)
  assert.match(html, /dashboard\.snapshot', \{\s*\.\.\.state\.filters,/)
  assert.match(html, /requestsScope\.scopeRequests\(snapshot\.requests, scope, scopeChat\)/)
  assert.match(html, /state\.requestScope = 'current'/)
  assert.match(html, /function setRequestScope\(scope\)/)
  assert.match(html, /function clearRequestSession\(\)/)
  assert.match(html, /function openRequestsForSession\(session\)/)
  assert.match(html, /if \(next === 'requests' && state\.requestScope !== 'all'\)/)
  assert.match(html, /state\.scopeBeforeSession = \{/)
  assert.match(html, /requestsScope\.restoreScope\(previous, Boolean\(state\.currentChat\)\)/)
  assert.match(html, /byId\('scopeCurrent'\)\.addEventListener\('click'/)
  assert.match(html, /byId\('scopeAll'\)\.addEventListener\('click'/)
  assert.match(html, /byId\('scopeSessionClear'\)\.addEventListener\('click'/)

  // The empty current-chat state offers a way back to every request.
  assert.match(html, /emptyScopeRow\(body, 14, t\(scope === 'session' \? 'guardSessionNoRequests' : 'currentChatEmpty'\)\)/)
  assert.match(html, /action\.addEventListener\('click', \(\) => setRequestScope\('all'\)\)/)
  assert.match(html, /t\('viewAllRequests'\)/)
})

test('request rows label the chat honestly and keep the raw session id in the drawer', () => {
  // The scope context is built from readable fields, never the raw UUID.
  assert.match(html, /const parts = \[t\('currentChatContext'\)\]/)
  assert.match(html, /if \(chat\.title\) parts\.push\(chat\.title\)/)
  assert.match(html, /if \(chat\.workspaceName\) parts\.push\(chat\.workspaceName\)/)
  assert.match(html, /if \(chat\.model\) parts\.push\(chat\.model\)/)
  assert.match(html, /if \(chat\.lastActivityAt\) parts\.push\(formatShortTime\(chat\.lastActivityAt\)\)/)
  assert.match(html, /function focusReasonText\(\)/)
  assert.match(html, /currentChatNoBridge/)
  assert.match(html, /currentChatNoAgent/)
  assert.match(html, /currentChatOldData/)
  assert.match(html, /state\.requestScopeExplicit/)

  const requestsStart = html.indexOf('id="view-requests"')
  const requestsEnd = html.indexOf('id="view-guard"')
  const requests = html.slice(requestsStart, requestsEnd)
  assert.ok(!requests.includes('sessionId'), 'the Requests table never prints the session id')

  const detailStart = html.indexOf('function buildDetail(item)')
  const detailEnd = html.indexOf('function ', detailStart + 'function buildDetail(item)'.length)
  assert.ok(detailStart > 0 && detailEnd > detailStart, 'buildDetail source is present')
  assert.match(html.slice(detailStart, detailEnd), /add\('sessionId', item\.sessionId\)/)
})

test('guard is its own tab and never a DATA_TAB', () => {
  assert.match(html, /id="tab-guard"[^>]*data-tab="guard"/)
  assert.match(html, /id="view-guard"/)
  const dataTabs = html.match(/const DATA_TABS = \[([^\]]+)\]/)?.[1] ?? ''
  assert.ok(!dataTabs.includes('guard'), 'guard is not in DATA_TABS')
  assert.match(html, /const GUARD_TABS = \['guard'\]/)
  assert.match(html, /const TABS = EFFECTS_TABS\.concat\(DATA_TABS, GUARD_TABS/)
  assert.match(html, /function loadGuard\(/)
  assert.match(html, /state\.tab === 'guard'/)
})

test('UI effects lead the tabs and the panel opens on the hub', () => {
  const tabs = [...html.matchAll(/<button id="tab-[a-z]+"[^>]*data-tab="([a-z]+)"/g)].map(
    (match) => match[1]
  )
  assert.deepEqual(tabs, [
    'effects',
    'overview',
    'requests',
    'guard',
    'about'
  ])
  assert.match(html, /id="tab-effects"[^>]*aria-selected="true"/)
  assert.match(html, /id="tab-overview"[^>]*aria-selected="false"/)
  assert.match(html, /<div id="view-effects"[^>]*role="tabpanel"/)
  assert.match(html, /<div id="view-overview"[^>]*hidden>/)
  assert.match(html, /const EFFECTS_TABS = \['effects'\]/)
  assert.match(html, /const TABS = EFFECTS_TABS\.concat\(DATA_TABS, GUARD_TABS/)
  assert.match(html, /tab: 'effects'/)
  assert.match(html, /const next = TABS\.includes\(tab\) \? tab : 'effects'/)
  assert.match(html, /subtitle: '组件 UI 特效与界面增强'/)
  assert.match(css, /\.tabs\s*\{[^}]*grid-template-columns:\s*repeat\(5,/)
  assert.ok(!html.includes('id="tab-metal"'), 'liquid metal has no separate tab')
  assert.ok(!html.includes('id="tab-settings"'), 'settings has no separate tab')
})

test('the effects hub exposes one working card per UI effect', () => {
  const cards = [...html.matchAll(/data-effect-card="([A-Za-z]+)"/g)].map(
    (match) => match[1]
  )
  const effectCards = [
    'composerBeam',
    'sendEffect',
    'approvalEffect',
    'caretGlow',
    'cornerCharm',
    'statusEffect',
    'orbEnabled',
    'metal',
    'appBackground',
    'composerSkin',
    'ambientFx',
    'compact',
    'userBubble'
  ]
  assert.deepEqual(cards, [...effectCards.slice(0, 7), 'statusBarItems', ...effectCards.slice(7)])
  for (const key of effectCards) {
    assert.ok(html.includes(`data-effect-toggle="${key}"`), `${key} has a quick switch`)
    assert.ok(html.includes(`data-effect-state="${key}"`), `${key} shows its state`)
  }
  // Count attributes in markup only: the script's querySelector templates also
  // spell `data-effect-toggle="` and `data-effect-state="`.
  const markup = html.slice(0, html.indexOf('<script'))
  assert.equal((markup.match(/data-effect-toggle="/g) ?? []).length, effectCards.length)
  assert.equal((markup.match(/data-effect-detail="/g) ?? []).length, cards.length + 2)
  assert.equal((markup.match(/data-effect-state="/g) ?? []).length, effectCards.length)
  assert.ok(!markup.includes('data-effect-link="'), 'tune links stay in the page')
  const links = [...html.matchAll(/data-effect-detail="([A-Za-z]+)"/g)].map(
    (match) => match[1]
  )
  for (const target of links) {
    assert.ok(
      target === 'metal' || target === 'general' || html.includes(`id="${target}"`),
      `${target} is a real inline detail anchor`
    )
  }
  assert.match(html, /id="effectDetail"/)
  assert.match(html, /id="effectDetailBody"/)
  assert.match(html, /id="effectDetailClose"/)
  assert.match(html, /function prepareEffectDetails\(/)
  assert.match(html, /function openEffectDetail\(/)
  assert.match(html, /function closeEffectDetail\(/)
  assert.match(html, /id="effectsStatusDot"/)
  assert.match(html, /id="effectsSummary"/)
  assert.match(html, /function renderEffectsHub\(/)
  assert.match(html, /renderEffectsHub\(config, status\)/)
  assert.match(html, /await saveUi\(card\.patch\(enabled\)\)/)
  assert.match(html, /await patchMetal\(\{ enabled \}\)/)
  assert.match(html, /effectsEnabledSummary/)
})

test('settings split UI effects from general controls with stable anchors', () => {
  const effectsAt = html.indexOf('id="settingsSectionEffects"')
  const generalAt = html.indexOf('id="settingsSectionGeneral"')
  assert.ok(effectsAt > 0 && generalAt > effectsAt, 'the effects section comes first')
  for (const key of [
    'settingsSectionEffects',
    'settingsSectionEffectsHint',
    'settingsSectionGeneral',
    'settingsSectionGeneralHint'
  ]) {
    assert.ok(html.includes(`data-i18n="${key}"`), `${key} is translated`)
  }
  for (const id of [
    'groupCompact',
    'groupUserBubble',
    'groupComposerBeam',
    'groupSendEffect',
    'groupApproval',
    'groupStatus',
    'groupOrb',
    'groupSkin',
    'groupBackground',
    'groupCustomCss'
  ]) {
    assert.equal(html.split(`id="${id}"`).length - 1, 1, `exactly one #${id}`)
    assert.ok(html.indexOf(`id="${id}"`) > effectsAt, `${id} sits under the effects heading`)
    assert.ok(html.indexOf(`id="${id}"`) < generalAt, `${id} stays out of the general section`)
  }
  assert.ok(html.indexOf('id="groupConfigIo"') > generalAt, 'import/export is general')
  // The settings markup is not duplicated for the hub.
  for (const id of [
    'uiComposerBeam',
    'uiSendEffect',
    'uiApprovalEffectEnabled',
    'uiStatusEffectEnabled',
    'uiOrbEnabled',
    'uiComposerSkin',
    'uiAppBackground',
    'uiCompact',
    'uiUserBubble'
  ]) {
    assert.equal(html.split(`id="${id}"`).length - 1, 1, `exactly one #${id}`)
  }
  assert.match(css, /\.settings-section-title\s*\{/)
  assert.match(css, /\.settings-group\.is-target\s*\{/)
})

test('the filterbar only appears on telemetry tabs', () => {
  assert.match(html, /const DATA_TABS = \['overview', 'requests'\]/)
  assert.match(html, /<div class="filterbar" id="filterbar" hidden>/)
  assert.match(html, /const isData = DATA_TABS\.includes\(next\)/)
  assert.match(html, /byId\('filterbar'\)\.hidden = !isData/)
  // switchTab hides it for effects/metal/guard/settings/about before the next
  // render, so no view can leak the filters.
  assert.match(html, /for \(const name of TABS\) \{/)
  assert.match(html, /const cacheMatches =\s*state\.snapshot && \(state\.snapshotSessionId \?\? null\) === \(desired \?\? null\)/)
  assert.match(html, /renderCurrentView\(\)/)
})

test('effects hub labels exist in both languages', () => {
  const all = messages()
  assert.equal(all['zh-CN'].subtitle, '组件 UI 特效与界面增强')
  assert.equal(all.en.subtitle, 'Component UI effects and interface enhancements')
  assert.equal(all.en.tabEffects, 'Effects')
  for (const key of [
    'tabEffects',
    'effectsHeroBadge',
    'effectsCardsLabel',
    'effectsSummaryLoading',
    'effectsEnabledSummary',
    'effectsStatusIdle',
    'effectsStatusConnected',
    'effectsStatusReconnecting',
    'effectsStatusDisconnected',
    'effectsStatusError',
    'effectOn',
    'effectOff',
    'effectTune',
    'effectStatusTitle',
    'effectComposerBeamDesc',
    'effectSendDesc',
    'effectApprovalDesc',
    'effectStatusDesc',
    'effectOrbDesc',
    'effectMetalDesc',
    'effectBackgroundDesc',
    'effectSkinsDesc',
    'effectCompactDesc',
    'effectBubbleDesc',
    'effectStatusItemsTitle',
    'effectStatusItemsDesc',
    'effectStatusItemsState',
    'effectGeneralTitle',
    'effectDetailClose',
    'settingsSectionEffects',
    'settingsSectionEffectsHint',
    'settingsSectionGeneral',
    'settingsSectionGeneralHint'
  ]) {
    assert.ok(key in all['zh-CN'], `zh-CN defines ${key}`)
    assert.ok(key in all.en, `en defines ${key}`)
  }
})

test('effects hub uses the audited naming in both languages', () => {
  const all = messages()
  const pairs = {
    effectStatusTitle: ['状态栏提示', 'Status bar cue'],
    statusOptions: ['状态栏提示', 'Status bar cue'],
    statusEffect: ['动效', 'Motion'],
    approvalOptions: ['审批与提问提示', 'Approval & question cue'],
    skinOptions: ['输入框皮肤', 'Composer skins'],
    effectGeneralTitle: ['高级与注入', 'Advanced & injection'],
    settingsSectionGeneral: ['高级与注入', 'Advanced & injection'],
    beamQualitySmooth: ['平滑', 'Smooth'],
    paletteSync: ['默认', 'Default'],
    beamCustomPalette: ['配色方案', 'Palette'],
    copyCommand: ['复制 Orca 启动命令', 'Copy Orca launch command']
  }
  for (const [key, [zh, en]] of Object.entries(pairs)) {
    assert.equal(all['zh-CN'][key], zh, `zh-CN ${key}`)
    assert.equal(all.en[key], en, `en ${key}`)
  }
  for (const key of [
    'effectStatusDesc',
    'effectApprovalDesc',
    'effectBackgroundDesc',
    'effectBubbleDesc',
    'effectMetalDesc',
    'userBubbleHint',
    'statusEffectHint',
    'approvalEffectHint',
    'appBackgroundHint',
    'composerSkinHint',
    'beamCustomPaletteHint',
    'copyCommandHint'
  ]) {
    assert.ok(all['zh-CN'][key], `zh-CN defines ${key}`)
    assert.ok(all.en[key], `en defines ${key}`)
  }
  // Descriptions mention the real scope and state coverage.
  assert.match(all['zh-CN'].effectStatusDesc, /等待.*审批.*失败/)
  assert.match(all.en.effectStatusDesc, /working.*waiting.*permission.*failed/)
  assert.match(all['zh-CN'].effectApprovalDesc, /提问/)
  assert.match(all.en.effectApprovalDesc, /question/)
  assert.match(all['zh-CN'].effectBubbleDesc, /自动/)
  assert.match(all.en.effectBubbleDesc, /automatic/)
  // Markup fallbacks stay aligned with the translations and drop old names.
  for (const label of [
    '状态栏提示',
    '审批与提问提示',
    '输入框皮肤',
    '高级与注入',
    '配色方案',
    '动效',
    '复制 Orca 启动命令'
  ]) {
    assert.ok(html.includes(label), `markup uses ${label}`)
  }
  for (const old of [
    '状态栏特效',
    '侧栏活动流光',
    '底部状态栏',
    '侧栏运行流光',
    '通用设置',
    '自定义配色',
    '复制启动命令',
    '审批提示'
  ]) {
    assert.ok(!html.includes(old), `markup no longer uses ${old}`)
  }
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
  assert.match(html, /<dialog id="guardClearDialog"/)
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

test('status bar CSS matches the real supported activity status enum', () => {
  for (const status of [
    'working',
    'monitoring',
    'permission',
    'blocked',
    'waiting',
    'failed',
    'interrupted',
    'unconfirmed'
  ]) {
    assert.ok(
      uiCss.includes(`data-agent-activity-status="${status}"`),
      `status bar styles ${status}`
    )
  }
  assert.ok(
    !uiCss.includes('data-agent-activity-status="attention"'),
    'attention is not a real activity status in 1.4.310'
  )
})

test('panel views and charts animate once with reduced-motion coverage', () => {
  assert.match(css, /\.view:not\(\[hidden\]\)\s*\{[^}]*animation:\s*ptv-view-in/)
  assert.match(css, /#chart\.is-entering \.bar-rect\s*\{[^}]*animation:\s*ptv-bar-rise/)
  assert.match(
    css,
    /#chart\.is-entering \.bar-rect\s*\{[^}]*animation-delay:\s*calc\(var\(--i/
  )
  assert.match(css, /\.speed-line\s*\{[^}]*animation:\s*ptv-speed-draw/)
  assert.match(css, /\.speed-area\s*\{[^}]*animation:\s*ptv-fade-in/)
  for (const name of ['ptv-view-in', 'ptv-bar-rise', 'ptv-speed-draw', 'ptv-fade-in']) {
    assert.match(css, new RegExp(`@keyframes ${name}\\b`))
  }
  assert.match(html, /setProperty\('--i', String\(index\)\)/)
  assert.match(html, /setAttribute\('pathLength', '1'\)/)
  assert.ok(reducedMotionBlocks(css).length > 0, 'visual.css keeps a reduced-motion block')
})

test('daily chart refresh updates bars in place instead of replaying the grow', () => {
  // The base bar rule must stay animation-free: the grow is opt-in through
  // #chart.is-entering, so an in-place update can never restart it.
  const baseBarRule = css.match(/(?:^|\n)\.bar-rect\s*\{([^}]*)\}/)?.[1] ?? ''
  assert.ok(baseBarRule, '.bar-rect base rule exists')
  assert.ok(
    !baseBarRule.includes('animation'),
    'bar animation is not attached to every .bar-rect element'
  )

  const chartStart = html.indexOf('function renderChart(byDay)')
  const chartEnd = html.indexOf('function appendDetailRow', chartStart)
  assert.ok(chartStart > 0 && chartEnd > chartStart, 'renderChart source is present')
  const renderChartSource = html.slice(chartStart, chartEnd)
  const dataPath = renderChartSource.slice(
    renderChartSource.indexOf('const days = buildDaySeries')
  )
  assert.ok(
    !dataPath.includes('replaceChildren'),
    'snapshot/live updates keep the existing bar nodes'
  )
  assert.match(dataPath, /cache\.rects\[index\]/, 'bars are re-measured in place')
  assert.match(
    dataPath,
    /const contextKey = JSON\.stringify\(state\.filters\)/,
    'the entrance is keyed on the filter/range context'
  )
  assert.match(
    dataPath,
    /const animate = contextKey !== chartContextKey/,
    'only a changed filter/range context animates'
  )
  assert.match(dataPath, /if \(animate\) replayChartEntrance\(svg\)/)

  // The periodic refresh path calls load() without touching the filter
  // context, so its ticks keep the same key and never replay the entrance.
  const timerStart = html.indexOf('function restartTimer()')
  const timerEnd = html.indexOf('async function copyText', timerStart)
  assert.ok(timerStart > 0 && timerEnd > timerStart, 'restartTimer source is present')
  const timerSource = html.slice(timerStart, timerEnd)
  assert.ok(timerSource.includes('void load()'), 'timer refreshes through load()')
  assert.ok(!timerSource.includes('readFilters'), 'timer does not change filters')

  const loadStart = html.indexOf('async function load(manual')
  const loadEnd = html.indexOf('function resolveLanguage', loadStart)
  assert.ok(loadStart > 0 && loadEnd > loadStart, 'load source is present')
  assert.ok(
    !html.slice(loadStart, loadEnd).includes('readFilters'),
    'a snapshot load does not rewrite the filter context'
  )
})

test('composer beam is a composable pill system with a live preview', () => {
  // Every decoupled axis has its own pill group and readable label.
  const groups = {
    uiBeamMotion: 'beamMotion',
    uiBeamForm: 'beamForm',
    uiBeamQuality: 'beamQuality',
    uiBeamTheme: 'beamTheme',
    uiBeamEnd: 'beamEnd',
    uiBeamTrigger: 'beamTrigger',
    uiBeamDirection: 'beamDirection'
  }
  for (const [id, key] of Object.entries(groups)) {
    assert.match(html, new RegExp(`id="${id}"[^>]*role="radiogroup"`), `${id} is a pill group`)
    assert.ok(html.includes(`data-i18n="${key}"`), `${key} labels the group`)
  }

  // The live preview updates immediately, and the three helper actions exist.
  assert.match(html, /id="uiBeamPreview"/)
  for (const id of ['uiBeamPreviewPause', 'uiBeamSweepDemo', 'uiBeamDisable']) {
    assert.ok(html.includes(`id="${id}"`), `preview action ${id} exists`)
  }
  assert.match(html, /function updateBeamPreview\(config\)/)
  assert.match(html, /function renderPills\(/)
  assert.match(html, /function playBeamSweepDemo\(/)
  assert.match(html, /preview\.dataset\.quality = config\.beamQuality/)
  assert.match(html, /preview\.dataset\.theme = config\.beamTheme/)
  assert.match(html, /preview\.classList\.toggle\('is-paused'/)
  assert.match(html, /uiBeamSweepDemo'\)\.addEventListener\('click', playBeamSweepDemo\)/)
  assert.match(html, /uiBeamDisable'\)\.addEventListener\('click'/)

  // Quality-specific parameters are hidden until their quality (or motion) is
  // selected, instead of staying visible and doing nothing.
  for (const row of ['particle', 'pixel', 'flicker', 'custom']) {
    assert.ok(html.includes(`data-beam-row="${row}"`), `beam row ${row} is marked`)
  }
  assert.match(html, /function beamRowVisible\(key, config\)/)
  assert.match(html, /quality === 'particle' \|\| quality === 'mixed'/)
  assert.match(html, /quality === 'pixel' \|\| quality === 'mixed'/)
  assert.match(html, /config\.beamTheme === 'custom'/)

  // Motion, form, quality, theme, end and direction are all gated in CSS.
  for (const value of ['rotate', 'alternate', 'breathe', 'wave', 'sparkle', 'static']) {
    assert.ok(
      uiCss.includes(`data-powertools-beam-motion="${value}"`),
      `motion ${value} is styled`
    )
  }
  for (const value of ['wide', 'thin', 'short', 'multi']) {
    assert.ok(
      uiCss.includes(`data-powertools-beam-form="${value}"`),
      `form ${value} is styled`
    )
  }
  for (const value of ['smooth', 'glow', 'particle', 'pixel', 'mixed']) {
    assert.ok(
      uiCss.includes(`data-powertools-beam-quality="${value}"`),
      `quality ${value} is styled`
    )
  }
  for (const value of ['off', 'fade', 'sweep', 'dissipate']) {
    assert.ok(
      uiCss.includes(`data-powertools-beam-end="${value}"`),
      `end ${value} is styled`
    )
  }
  assert.ok(uiCss.includes('data-powertools-beam-direction="ccw"'))
  assert.ok(uiCss.includes('data-powertools-beam-success="on"'))

  // One keyframe per motion plus the success/sweep one-shots.
  for (const name of [
    'pt-beam-rotate',
    'pt-beam-alternate',
    'pt-beam-breathe',
    'pt-beam-wave',
    'pt-beam-sparkle',
    'pt-beam-sweep-out',
    'pt-beam-success'
  ]) {
    assert.match(uiCss, new RegExp(`@keyframes ${name}\\b`))
  }

  // Reduced motion still paints the static ring but stops every animation.
  // The ring is always present now, so the freeze must not depend on a trigger.
  const reduced = reducedMotionBlocks(uiCss)
  for (const selector of [
    'data-powertools-composer="on"',
    'data-powertools-beam-success="on"',
    '.pt-beam-canvas'
  ]) {
    assert.ok(reduced.includes(selector), `reduced motion covers ${selector}`)
  }
  assert.match(reduced, /display:\s*none !important/)
  assert.match(
    reduced,
    /\.native-chat-composer-card::before[\s\S]*animation:\s*none !important/
  )

  // The canvas overlay is decorative, never interactive or layout-changing.
  const canvasRule = uiCss.match(/\.pt-beam-canvas\s*\{([^}]*)\}/)?.[1]
  assert.ok(canvasRule, '.pt-beam-canvas rule exists')
  assert.match(canvasRule, /position:\s*fixed/)
  assert.match(canvasRule, /pointer-events:\s*none/)

  // The preview has its own motion keyframes, so it is not a text dropdown.
  for (const name of [
    'ptv-beam-spin',
    'ptv-beam-alternate',
    'ptv-beam-breathe',
    'ptv-beam-wave',
    'ptv-beam-sparkle',
    'ptv-beam-pixels',
    'ptv-beam-success'
  ]) {
    assert.match(css, new RegExp(`@keyframes ${name}\\b`))
  }
  assert.match(css, /\.beam-preview\[data-quality="pixel"\]/)
  assert.match(css, /\.beam-preview\.is-sweep-demo \.beam-preview__success/)
  assert.match(css, /\.ui-pill\[aria-pressed="true"\]/)
  // The preview mirrors form and the length/trail variables now.
  assert.match(css, /\.beam-preview\[data-form="thin"\]/)
  assert.match(css, /\.beam-preview\[data-form="short"\]/)
  assert.match(css, /\.beam-preview\[data-form="multi"\]/)
  assert.match(css, /--ptv-beam-render-width/)
  assert.match(css, /--ptv-beam-render-length/)
  assert.match(html, /setProperty\('--ptv-beam-trail'/)

  // Import/export and reset cover the new keys.
  const keys = html.slice(html.indexOf('const UI_CONFIG_KEYS'), html.indexOf('const ARIA_LABELS'))
  for (const key of [
    'beamMotion',
    'beamForm',
    'beamQuality',
    'beamTheme',
    'beamEnd',
    'beamDirection',
    'beamLength',
    'beamBrightness',
    'beamGlow',
    'beamTrail',
    'beamOpacity',
    'beamParticleDensity',
    'beamPixelSize',
    'beamPixelDensity',
    'beamFlickerRate',
    'beamSuccess'
  ]) {
    assert.ok(keys.includes(`'${key}'`), `UI_CONFIG_KEYS includes ${key}`)
  }
})

test('the green sweep is labelled as always-on and previews the same loop', () => {
  // The setting is a permanent loop, not a send-success event; both the UI
  // copy and the preview button must say so.
  assert.ok(!html.includes('成功扫光'), 'no success-event label remains')
  assert.ok(!html.includes('Success sweep'), 'no success-event label remains in English')
  const zh = messages()['zh-CN']
  const en = messages().en
  assert.equal(zh.beamSuccess, '绿色扫光（常驻）')
  assert.equal(en.beamSuccess, 'Green sweep (always on)')
  assert.equal(zh.beamSweepDemo, '演示一次扫光')
  assert.equal(en.beamSweepDemo, 'Play sweep once')
  assert.match(zh.beamSweepHint, /常驻|循环/)
  assert.match(en.beamSweepHint, /loops/)
  assert.ok(html.includes('id="uiBeamSweepDemo"'))

  // The setting preview uses the same 5.6s infinite animation as the injector.
  assert.match(
    css,
    /\.beam-preview\[data-success="on"\] \.beam-preview__success\s*\{[^}]*infinite/
  )
  assert.match(uiCss, /data-powertools-beam-success="on"/)
  assert.match(uiCss, /animation:\s*pt-beam-success\s+5\.6s[^;]*infinite/)
})

test('ambient FX ships a grouped picker and a live preview wired to the engine', () => {
  assert.match(html, /<script src="ambient-fx\.js"><\/script>/)
  assert.match(html, /<script src="ambient-preview\.js"><\/script>/)
  for (const id of [
    'uiAmbientPreview',
    'uiAmbientPreviewStage',
    'uiAmbientPreviewCanvas',
    'uiAmbientPreviewCard',
    'uiAmbientPreviewPause',
    'uiAmbientPreviewWorking',
    'uiAmbientPicker',
    'uiAmbientParams'
  ]) {
    assert.ok(html.includes(`id="${id}"`), `ambient preview node ${id} exists`)
  }
  for (const group of ['nature', 'energy', 'tech', 'fluid']) {
    assert.ok(html.includes(`data-ambient-pills="${group}"`), `${group} capsule group exists`)
  }
  assert.match(html, /function ensureAmbientPreview\(/)
  assert.match(html, /function updateAmbientPreview\(/)
  assert.match(html, /function disposeAmbientPreview\(/)
  assert.match(html, /function renderAmbientPicker\(/)
  assert.match(html, /function renderAmbientParams\(/)
  assert.match(html, /if \(state\.ambientPreview\) updateAmbientPreview\(config\)/)
  assert.match(html, /if \(target === 'groupAmbient'\)/)
  assert.match(html, /disposeAmbientPreview\(\)/)
  assert.match(css, /\.ambient-preview__stage\s*\{/)
  assert.match(css, /\.ambient-preview__canvas\s*\{/)
  assert.match(css, /\.ambient-preview__card\s*\{/)
  assert.match(css, /\.ambient-pill\s*\{/)
  assert.match(css, /\.ambient-params\s*\{/)

  // The adapter must stay in the panel document: no composer discovery and no
  // injector singleton, so the real injected instance is never disturbed.
  const preview = readFileSync(
    new URL('../../panels/dashboard/ambient-preview.js', import.meta.url),
    'utf8'
  )
  assert.ok(!preview.includes('.native-chat-composer-card'))
  assert.ok(!preview.includes('__powertoolsAmbientFx'))
  assert.match(preview, /engine\.mount/)
  assert.match(preview, /engine\.optionsFromUi/)
})

test('beam variants drive the always-present ring without specificity fights', () => {
  // The ring exists before any trigger matches, so the end effect can fade it
  // out; resting opacity is 0 and the animation is paused.
  const baseRing = uiCss.slice(
    uiCss.indexOf('html[data-powertools-composer="on"] .native-chat-composer-card::before'),
    uiCss.indexOf('/* Active trigger gate: the ring turns on')
  )
  assert.ok(baseRing.length > 0, 'base ::before rule exists')
  assert.match(baseRing, /opacity:\s*var\(--pt-beam-rest-opacity,\s*0\)/)
  assert.match(baseRing, /animation:\s*none;/)
  assert.match(baseRing, /background:\s*conic-gradient\(\s*from var\(--pt-angle\)/)
  assert.match(baseRing, /filter:\s*var\(--pt-beam-rest-filter/)
  assert.match(uiCss, /--pt-beam-active:\s*0;/)

  // The active gate only flips visibility/play-state, so the motion, form,
  // quality, direction and end variant rules cannot lose the cascade to
  // :has() inside the focus/working selectors.
  const activeGate = uiCss.slice(
    uiCss.indexOf('/* Active trigger gate: the ring turns on'),
    uiCss.indexOf('/* ---- beam motion')
  )
  assert.match(activeGate, /animation-play-state:\s*running/)
  assert.match(activeGate, /animation:\s*var\(--pt-beam-anim-name\)/)
  assert.match(activeGate, /--pt-beam-active:\s*1;/)
  assert.match(activeGate, /opacity:\s*calc\(var\(--pt-beam-alpha\)/)
  assert.match(activeGate, /filter:\s*var\(--pt-beam-filter\)/)
  // Idle rules must not survive the trigger gate: they scale by the flag.
  assert.match(uiCss, /\* 0\.22 \*\s*var\(--pt-beam-active,\s*0\)/)
  assert.match(uiCss, /pt-beam-sweep-out calc\(900ms \* var\(--pt-beam-active, 0\)\)/)

  // Every motion swaps the animation variables consumed by the base ring.
  for (const [value, name] of [
    ['rotate', 'pt-beam-rotate'],
    ['alternate', 'pt-beam-alternate'],
    ['breathe', 'pt-beam-breathe'],
    ['wave', 'pt-beam-wave'],
    ['sparkle', 'pt-beam-sparkle']
  ]) {
    assert.ok(
      uiCss.includes(`data-powertools-beam-motion="${value}"]\n  .native-chat-composer-card {`),
      `${value} targets the card, not ::before`
    )
    assert.ok(uiCss.includes(`--pt-beam-anim-name: ${name}`), `${value} names ${name}`)
  }
  assert.ok(uiCss.includes('--pt-beam-anim-name: none'))
  assert.ok(uiCss.includes('--pt-beam-anim-direction: alternate'))
  assert.ok(uiCss.includes('--pt-beam-anim-direction: alternate-reverse'))
  assert.ok(uiCss.includes('--pt-beam-anim-direction: reverse'))

  // Glow is a filter variant of the same ring, not a losing ::before rule.
  const glowRule = uiCss.slice(
    uiCss.indexOf('[data-powertools-beam-quality="glow"]'),
    uiCss.indexOf('/* ---- beam end')
  )
  assert.match(glowRule, /native-chat-composer-card \{/)
  assert.match(glowRule, /--pt-beam-filter:/)

  // Multi has its own three-band gradient instead of falling back to wide.
  const multiRule = uiCss.slice(
    uiCss.indexOf('[data-powertools-beam-form="multi"]'),
    uiCss.indexOf('/* Active trigger gate: the soft outer glow ring')
  )
  assert.match(multiRule, /native-chat-composer-card::before \{/)
  assert.match(multiRule, /background:\s*conic-gradient\(/)
  assert.match(multiRule, /120deg \+ var\(--pt-beam-length/)
  assert.match(multiRule, /240deg \+ var\(--pt-beam-length/)

  // Pixel falls back to a visible CSS ring when the canvas is not running.
  assert.match(
    uiCss,
    /data-powertools-beam-quality="pixel"\]\s*:not\(\s*\[data-powertools-beam-canvas="on"\]\s*\)/
  )
  assert.match(uiCss, /--pt-beam-alpha:\s*0\.55/)

  // `off` means "no end effect": it only sets a 0ms transition, and there is
  // no idle rule that hides the ring for it.
  const offRule = uiCss.slice(
    uiCss.indexOf('[data-powertools-beam-end="off"]'),
    uiCss.indexOf('/* `off` leaves the ring fully lit')
  )
  assert.ok(offRule.length > 0, 'end=off rule exists')
  assert.match(offRule, /--pt-beam-end-ms:\s*0ms/)
  assert.ok(!offRule.includes('opacity: 0'))
  assert.ok(
    !/data-powertools-beam-idle-fade="on"\]\[data-powertools-beam-end="off"\]/.test(uiCss)
  )

  // Success is a standalone style: no trigger gate wraps its ::after.
  assert.ok(
    uiCss.includes(
      'html[data-powertools-composer="on"][data-powertools-beam-success="on"]\n  .native-chat-composer-card::after {'
    )
  )
  assert.ok(
    !/data-powertools-beam-trigger="[a-z]+"\]\[data-powertools-beam-success="on"\]/.test(
      uiCss
    )
  )
})


test('a Guard drill-down during a request read loads the newly selected session', async () => {
  const start = html.indexOf('      async function load(manual = false, queueIfBusy = false)')
  const end = html.indexOf('      function resolveLanguage(', start)
  assert.ok(start >= 0 && end > start)
  const state = {
    tab: 'requests',
    requestScope: 'session',
    requestSession: { sessionId: 'first' },
    loadSeq: 0
  }
  const calls = []
  let finishFirst
  let startFirst
  const firstStarted = new Promise((resolve) => { startFirst = resolve })
  const firstResponse = new Promise((resolve) => { finishFirst = resolve })
  let rendered
  const renderedSnapshot = new Promise((resolve) => { rendered = resolve })
  const dependencies = {
    state,
    frame: { plugin: { request(_method, { sessionId }) {
      calls.push(sessionId)
      if (sessionId === 'first') {
        startFirst()
        return firstResponse
      }
      return Promise.resolve({ sessionId })
    } } },
    byId: () => ({}),
    t: (key) => key,
    setBusy: (busy) => { state.loading = busy },
    updateRequestsStatus() {},
    readActiveFocus: async () => ({ available: false }),
    readAgentSessions: async () => [],
    resolveCurrentChat: () => null,
    fillFilterSelects() {},
    render: rendered,
    REQUEST_LIMIT: 200
  }
  const load = new Function(...Object.keys(dependencies), html.slice(start, end) + '\nreturn load;')(
    ...Object.values(dependencies)
  )

  const initial = load()
  await firstStarted
  state.requestSession = { sessionId: 'second' }
  await load(false, true)
  finishFirst({ sessionId: 'first' })
  await initial
  assert.equal((await renderedSnapshot).sessionId, 'second')
  assert.deepEqual(calls, ['first', 'second'])
})

test('guard loads the focused session and a bounded request view', () => {
  assert.match(html, /frame\.plugin\.request\('dashboard\.focus'/)
  assert.match(html, /const focusPromise = readActiveFocus\(\)/)
  assert.match(html, /frame\.plugin\.request\('dashboard\.session', \{\s*sessionId,\s*limit: 200/)
  assert.match(html, /focus: state\.guard\.focus/)
  assert.match(html, /sessionView: state\.guard\.sessionView/)
  assert.match(html, /sessionViewSessionId/)
  assert.match(html, /sessionViewSeq/)
  assert.match(html, /onLoadSessionView: \(session\) => loadGuardSessionView\(session\)/)
  assert.match(html, /if \(manual && state\.guard\.sessionViewSessionId\)/)
  assert.match(html, /const seq = \+\+state\.guard\.sessionViewSeq/)
  assert.match(html, /if \(seq !== state\.guard\.sessionViewSeq\) return/)
  assert.match(html, /function loadGuardSessionView\(session\)/)
})
