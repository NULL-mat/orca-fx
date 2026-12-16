// Focused DOM check for the effects hub. The panel is plain HTML with an
// inline classic script, so jsdom can run it against a small Orca frame stub:
// no Orca process, no database and no canvas engines are needed here.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const html = readFileSync(
  new URL('../../panels/dashboard/index.html', import.meta.url),
  'utf8'
)

/** Mirror of the shipped config defaults for the keys renderUi touches. */
function baseConfig() {
  return {
    version: 1,
    compact: true,
    userBubble: true,
    composerBeam: true,
    sendEffect: true,
    sendEffectStyle: 'pulse',
    sendEffectDuration: 460,
    approvalEffect: 'pulse',
    statusEffect: 'sweep',
    statusBarToken: true,
    statusBarUi: true,
    sidebarBeam: true,
    customCss: '',
    beamPalette: 'aurora',
    beamSpeed: 1,
    beamWidth: 2,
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
    beamSuccess: false,
    sidebarStyle: 'sweep',
    sidebarPalette: 'sync',
    compactFontSize: 13,
    compactLineHeight: 1.3,
    compactFontWeight: 400,
    compactCodeFontSize: 12,
    compactGap: 4,
    compactParagraphGap: 0.25,
    bubblePreset: 'ocean',
    bubbleColor: '#2563eb',
    bubbleOpacity: 35,
    bubbleBorder: true,
    composerSkin: false,
    composerSkinPreset: 'frost',
    composerSkinImage: '',
    composerSkinVeil: 35,
    appBackground: false,
    appBackgroundScope: 'both',
    appBackgroundPreset: 'aurora',
    appBackgroundImage: '',
    appBackgroundVeil: 55,
    orbEnabled: true,
    orbStyle: 'working',
    orbSize: 32,
    orbGravity: false,
    orbColor: 'coolWhite',
    orbCustomColor: '#dbeafe',
    orbSpeed: 1,
    orbGlow: 62,
    orbReplaceSpinner: true,
    metal: {
      enabled: true,
      component: 'circle',
      material: 'liquid-silver',
      surface: 'border',
      glow: true,
      reflection: true,
      cursorReflection: true,
      neighborReflection: true,
      deform: true,
      motion: 'ring-sweep',
      trigger: 'always'
    },
    updatedAt: 0
  }
}

function uiState(overrides = {}) {
  return {
    config: { ...baseConfig(), ...overrides.config },
    status: {
      connected: true,
      appliedAt: 1,
      targets: 2,
      error: null,
      ...overrides.status
    },
    skins: [],
    metalMaterials: [],
    metalParams: [],
    injectorPath: '/tmp/ui-inject.mjs',
    launchCommand: 'node ui-inject.mjs --watch'
  }
}

function mount(initial = uiState()) {
  const calls = []
  const handlers = {}
  let current = initial
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'http://localhost/panels/dashboard/index.html',
    beforeParse(window) {
      window.matchMedia = () => ({
        matches: false,
        media: '',
        onchange: null,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {}
      })
      window.orca = {
        locale: 'zh-CN',
        on() {},
        api: { major: 1, minor: 0 },
        settings: {
          get: async () => ({ language: 'zh-CN', currency: 'USD', refreshSeconds: 15 }),
          onDidChange() {}
        },
        plugin: {
          on(name, handler) {
            handlers[name] = handler
          },
          async request(name, payload) {
            calls.push({ name, payload })
            if (name === 'ui.get') return current
            if (name === 'ui.status.get') return current.status
            if (name === 'ui.set') {
              const patch = { ...payload }
              if ('metal' in patch) {
                const metal = { ...current.config.metal, ...patch.metal }
                delete patch.metal
                current = { ...current, config: { ...current.config, ...patch, metal } }
              } else {
                current = { ...current, config: { ...current.config, ...patch } }
              }
              return current
            }
            throw new Error(`unexpected request ${name}`)
          }
        }
      }
    }
  })
  return { dom, calls, handlers, getState: () => current }
}

async function waitFor(predicate, label) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (predicate()) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error(`timed out waiting for ${label}`)
}

function lastUiSet(harness) {
  return JSON.stringify(
    harness.calls.filter((call) => call.name === 'ui.set').at(-1)?.payload
  )
}

test('the effects hub follows config and injector status without a reload', async (t) => {
  const harness = mount()
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent === '已启用 9 项界面特效',
    'the first ui.get render'
  )

  // The hub is the landing view, and the telemetry filterbar stays hidden.
  assert.equal(doc.getElementById('view-effects').hidden, false)
  assert.equal(doc.getElementById('view-overview').hidden, true)
  assert.equal(doc.getElementById('filterbar').hidden, true)
  assert.equal(doc.getElementById('tab-effects').getAttribute('aria-selected'), 'true')
  assert.equal(doc.getElementById('tab-overview').getAttribute('aria-selected'), 'false')

  // Hero card: injector state and the enabled count come from the same state.
  assert.equal(doc.getElementById('effectsStatus').textContent, '已连接 · 2 个目标')
  assert.equal(doc.getElementById('effectsStatusDot').dataset.tone, 'on')
  assert.equal(doc.querySelector('[data-effect-toggle="composerBeam"]').checked, true)
  assert.equal(doc.querySelector('[data-effect-toggle="composerSkin"]').checked, false)
  assert.equal(doc.querySelector('[data-effect-state="composerSkin"]').textContent, '已关闭')
  assert.equal(doc.querySelector('[data-effect-state="composerSkin"]').classList.contains('is-on'), false)

  // A quick switch writes through saveUi with the existing config key, and the
  // returned ui state re-renders the card and the summary.
  const skinToggle = doc.querySelector('[data-effect-toggle="composerSkin"]')
  skinToggle.checked = true
  skinToggle.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor(
    () => doc.querySelector('[data-effect-state="composerSkin"]').textContent === '已开启',
    'the saved skin toggle'
  )
  // Payloads cross the jsdom realm boundary, so compare their JSON shape.
  assert.equal(lastUiSet(harness), JSON.stringify({ composerSkin: true }))
  assert.equal(doc.querySelector('[data-effect-state="composerSkin"]').classList.contains('is-on'), true)
  assert.equal(doc.getElementById('effectsSummary').textContent, '已启用 10 项界面特效')

  // Approval keeps the existing switch semantics: off only parks the style.
  const approvalToggle = doc.querySelector('[data-effect-toggle="approvalEffect"]')
  approvalToggle.checked = false
  approvalToggle.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor(
    () => doc.querySelector('[data-effect-state="approvalEffect"]').textContent === '已关闭',
    'the approval switch off'
  )
  assert.equal(lastUiSet(harness), JSON.stringify({ approvalEffect: 'off' }))
  approvalToggle.checked = true
  approvalToggle.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor(
    () => doc.querySelector('[data-effect-state="approvalEffect"]').textContent === '已开启',
    'the approval switch back on'
  )
  assert.equal(lastUiSet(harness), JSON.stringify({ approvalEffect: 'pulse' }))

  // Metal uses patchMetal, not a second store.
  const metalToggle = doc.querySelector('[data-effect-toggle="metal"]')
  metalToggle.checked = false
  metalToggle.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor(
    () => doc.querySelector('[data-effect-state="metal"]').textContent === '已关闭',
    'the metal switch off'
  )
  assert.equal(lastUiSet(harness), JSON.stringify({ metal: { enabled: false } }))

  // ui.changed re-renders through renderUi, with no reload.
  harness.handlers['ui.changed'](
    uiState({
      config: { composerBeam: false, metal: { enabled: false } },
      status: { connected: false, appliedAt: null, targets: 0, error: null }
    })
  )
  assert.equal(doc.querySelector('[data-effect-toggle="composerBeam"]').checked, false)
  assert.equal(doc.querySelector('[data-effect-state="composerBeam"]').textContent, '已关闭')
  assert.equal(doc.getElementById('effectsSummary').textContent, '已启用 7 项界面特效')
  assert.equal(doc.getElementById('effectsStatus').textContent, '未连接注入器')
  assert.equal(doc.getElementById('effectsStatusDot').dataset.tone, 'off')

  // ui.status updates the hero pill without a full ui.get.
  harness.handlers['ui.status']({
    connected: false,
    appliedAt: null,
    targets: 0,
    error: 'debug port closed'
  })
  assert.equal(doc.getElementById('effectsStatus').textContent, '注入异常：debug port closed')
  assert.equal(doc.getElementById('effectsStatusDot').dataset.tone, 'error')
})

test('tune links expand the inline detail without leaving the effects tab', async (t) => {
  const harness = mount()
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent === '已启用 9 项界面特效',
    'the first ui.get render'
  )

  doc.querySelector('[data-effect-detail="metal"]').click()
  assert.equal(doc.getElementById('effectDetail').hidden, false)
  assert.equal(doc.getElementById('effectDetailMetal').hidden, false)
  assert.equal(doc.getElementById('view-effects').hidden, false)
  assert.equal(doc.getElementById('filterbar').hidden, true)
  assert.equal(doc.getElementById('tab-effects').getAttribute('aria-selected'), 'true')
  assert.ok(!doc.getElementById('tab-metal'))
  assert.equal(
    doc.querySelector('[data-effect-card="metal"]').classList.contains('is-open'),
    true
  )

  doc.querySelector('[data-effect-detail="groupCompact"]').click()
  assert.equal(doc.getElementById('effectDetail').hidden, false)
  assert.equal(doc.getElementById('groupCompact').hidden, false)
  assert.equal(doc.getElementById('effectDetailMetal').hidden, true)
  assert.equal(doc.getElementById('effectDetailTitle').textContent.trim(), '紧凑排版')
  assert.ok(!doc.getElementById('tab-settings'))

  doc.getElementById('effectDetailClose').click()
  assert.equal(doc.getElementById('effectDetail').hidden, true)
  assert.equal(doc.getElementById('groupCompact').hidden, true)
})
