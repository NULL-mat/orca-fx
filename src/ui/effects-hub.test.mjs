// Focused DOM check for the effects hub. The panel is plain HTML with an
// inline classic script, so jsdom can run it against a small Orca frame stub:
// no Orca process, no database and no canvas engines are needed here.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { readSkinLibrary } from './skins.ts'
import { readQuietBackgrounds } from './quiet-bg.ts'

const html = readFileSync(
  new URL('../../panels/dashboard/index.html', import.meta.url),
  'utf8'
)
// jsdom does not fetch <script src> without `resources: 'usable'`, so the
// preview engines are evaluated by hand before the inline panel script runs.
const ambientEngine = readFileSync(
  new URL('../../panels/dashboard/ambient-fx.js', import.meta.url),
  'utf8'
)
const ambientPreview = readFileSync(
  new URL('../../panels/dashboard/ambient-preview.js', import.meta.url),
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
    composerSkinPreset: 'frosted-crystal',
    composerSkinImage: '',
    composerSkinVeil: 35,
    appBackground: false,
    appBackgroundScope: 'both',
    appBackgroundPreset: 'nebula',
    appBackgroundImage: '',
    appBackgroundVeil: 55,
    appBackgroundTexture: 100,
    appBackgroundMotion: false,
    orbEnabled: true,
    orbStyle: 'working',
    orbSize: 32,
    orbGravity: false,
    orbColor: 'coolWhite',
    orbCustomColor: '#dbeafe',
    orbSpeed: 1,
    orbGlow: 62,
    orbReplaceSpinner: true,
    ambientFx: false,
    ambientEffect: 'snow',
    ambientPlacement: 'top',
    ambientDensity: 50,
    ambientSize: 50,
    ambientSpeed: 50,
    ambientOpacity: 85,
    ambientGlow: 45,
    ambientWind: 0,
    ambientColorMode: 'preset',
    ambientColor: '#c8e7ff',
    ambientExtent: 108,
    ambientInteraction: true,
    ambientCaretGravity: true,
    ambientAnimated: true,
    ambientTrigger: 'always',
    ambientProfiles: {},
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
    skins: overrides.skins ?? readSkinLibrary(),
    quietBackgrounds: overrides.quietBackgrounds ?? readQuietBackgrounds(),
    metalMaterials: overrides.metalMaterials ?? [],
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
      // jsdom has no 2D canvas. The preview adapters already cope with a null
      // context; returning it explicitly avoids the "not implemented" noise.
      window.HTMLCanvasElement.prototype.getContext = () => null
      window.eval(ambientEngine)
      window.eval(ambientPreview)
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

test('enabling a background or skin with no renderable image picks a default preset', async (t) => {
  const harness = mount(
    uiState({
      config: {
        appBackground: false,
        appBackgroundPreset: 'none',
        composerSkin: false,
        composerSkinPreset: 'none',
        composerSkinImage: ''
      }
    })
  )
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent === '已启用 9 项界面特效',
    'the first ui.get render'
  )

  // Hub: no image means the injector would render nothing, so the quick
  // switch also selects the safe default preset.
  const backgroundToggle = doc.querySelector('[data-effect-toggle="appBackground"]')
  backgroundToggle.checked = true
  backgroundToggle.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor(
    () => doc.querySelector('[data-effect-state="appBackground"]').textContent === '已开启',
    'the background fallback save'
  )
  assert.equal(
    lastUiSet(harness),
    JSON.stringify({ appBackground: true, appBackgroundPreset: 'nebula' })
  )

  const skinToggle = doc.querySelector('[data-effect-toggle="composerSkin"]')
  skinToggle.checked = true
  skinToggle.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor(
    () => doc.querySelector('[data-effect-state="composerSkin"]').textContent === '已开启',
    'the skin fallback save'
  )
  assert.equal(
    lastUiSet(harness),
    JSON.stringify({ composerSkin: true, composerSkinPreset: 'frosted-crystal' })
  )
  assert.equal(doc.getElementById('effectsSummary').textContent, '已启用 11 项界面特效')
})

test('the group switches use the same no-image fallback as the hub', async (t) => {
  const harness = mount(
    uiState({
      config: {
        appBackground: false,
        appBackgroundPreset: 'custom',
        appBackgroundImage: '',
        composerSkin: false,
        composerSkinPreset: 'custom',
        composerSkinImage: ''
      }
    })
  )
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent === '已启用 9 项界面特效',
    'the first ui.get render'
  )

  const background = doc.getElementById('uiAppBackground')
  background.checked = true
  background.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor(
    () => harness.getState().config.appBackgroundPreset === 'nebula',
    'the background group fallback'
  )
  assert.equal(
    lastUiSet(harness),
    JSON.stringify({ appBackground: true, appBackgroundPreset: 'nebula' })
  )

  const skin = doc.getElementById('uiComposerSkin')
  skin.checked = true
  skin.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor(
    () => harness.getState().config.composerSkinPreset === 'frosted-crystal',
    'the skin group fallback'
  )
  assert.equal(
    lastUiSet(harness),
    JSON.stringify({ composerSkin: true, composerSkinPreset: 'frosted-crystal' })
  )
})

test('a stored on flag without a renderable image is shown as off', async (t) => {
  const harness = mount(
    uiState({
      config: {
        appBackground: true,
        appBackgroundPreset: 'none',
        composerSkin: true,
        composerSkinPreset: 'custom',
        composerSkinImage: ''
      }
    })
  )
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent === '已启用 9 项界面特效',
    'the first ui.get render'
  )

  // The card, the group switch and the summary all agree with the injector:
  // a true flag with nothing to paint is not "on".
  for (const key of ['appBackground', 'composerSkin']) {
    assert.equal(
      doc.querySelector(`[data-effect-state="${key}"]`).textContent,
      '已关闭',
      `${key} card state is honest`
    )
    assert.equal(
      doc.querySelector(`[data-effect-card="${key}"]`).classList.contains('is-on'),
      false
    )
    assert.equal(doc.querySelector(`[data-effect-toggle="${key}"]`).checked, false)
  }
  assert.equal(doc.getElementById('uiAppBackground').checked, false)
  assert.equal(doc.getElementById('uiComposerSkin').checked, false)

  // Enabling it from that state still falls back to a renderable preset.
  const backgroundToggle = doc.querySelector('[data-effect-toggle="appBackground"]')
  backgroundToggle.checked = true
  backgroundToggle.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor(
    () => doc.querySelector('[data-effect-state="appBackground"]').textContent === '已开启',
    'the fallback enable'
  )
  assert.equal(
    lastUiSet(harness),
    JSON.stringify({ appBackground: true, appBackgroundPreset: 'nebula' })
  )
})

test('the quiet background category shows all six real textures and keeps the existing library', async (t) => {
  const harness = mount()
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent.includes('已启用'),
    'the first ui.get render'
  )

  const quietGroup = doc.querySelector('#uiAppBackgroundGallery [data-background-group="quiet"]')
  const libraryGroup = doc.querySelector('#uiAppBackgroundGallery [data-background-group="library"]')
  assert.ok(quietGroup, 'quiet category is rendered')
  assert.ok(libraryGroup, 'library category is kept')
  assert.equal(quietGroup.querySelector('.skin-category__title').textContent, '静谧')
  assert.equal(libraryGroup.querySelector('.skin-category__title').textContent, '图库')
  const quietCards = [...quietGroup.querySelectorAll('.skin-card')]
  assert.equal(quietCards.length, 6)
  assert.deepEqual(
    quietCards.map((card) => card.dataset.skinId),
    ['quiet-graphite', 'quiet-sage', 'quiet-moon', 'quiet-coffee', 'quiet-ink', 'quiet-silk']
  )
  for (const card of quietCards) {
    const img = card.querySelector('img.skin-preview-img')
    assert.ok(img, `${card.dataset.skinId} has a real thumbnail`)
    assert.match(img.src, /^data:image\/webp;base64,/)
    assert.ok(img.src.length > 4000, 'thumbnail is the actual texture, not a placeholder')
  }
  // Existing backgrounds and the custom image slot are still offered.
  const libraryIds = [...libraryGroup.querySelectorAll('.skin-card')].map(
    (card) => card.dataset.skinId
  )
  assert.ok(libraryIds.includes('none'))
  assert.ok(libraryIds.includes('nebula'))
  assert.ok(libraryIds.includes('silk'))
  assert.ok(libraryIds.includes('custom'))
})

test('quiet thumbnails follow the panel light/dark theme with the matching texture', async (t) => {
  const entries = readQuietBackgrounds()
  const graphite = entries.find((entry) => entry.id === 'quiet-graphite')
  const harness = mount(uiState({ config: { appBackgroundPreset: 'quiet-graphite' } }))
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent.includes('已启用'),
    'the first ui.get render'
  )
  const cardSrc = () =>
    doc.querySelector('#uiAppBackgroundGallery [data-skin-id="quiet-graphite"] img').src
  assert.equal(cardSrc(), graphite.image)
  doc.documentElement.classList.add('light')
  await waitFor(() => cardSrc() === graphite.lightImage, 'light thumbnail re-render')
  doc.documentElement.classList.remove('light')
  doc.documentElement.classList.add('dark')
  await waitFor(() => cardSrc() === graphite.image, 'dark thumbnail re-render')
})

test('selecting a quiet preset keeps the other background controls intact', async (t) => {
  const harness = mount(
    uiState({
      config: {
        appBackground: false,
        appBackgroundPreset: 'nebula',
        appBackgroundScope: 'chat',
        appBackgroundVeil: 62,
        appBackgroundTexture: 73,
        appBackgroundMotion: true,
        appBackgroundImage: ''
      }
    })
  )
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent.includes('已启用'),
    'the first ui.get render'
  )

  const card = doc.querySelector('#uiAppBackgroundGallery [data-skin-id="quiet-ink"]')
  card.click()
  await waitFor(
    () =>
      harness.getState().config.appBackgroundPreset === 'quiet-ink' &&
      doc.querySelector('[data-effect-state="appBackground"]').textContent === '已开启',
    'quiet selection rendered'
  )
  assert.equal(
    lastUiSet(harness),
    JSON.stringify({ appBackgroundPreset: 'quiet-ink', appBackground: true })
  )
  const saved = harness.getState().config
  assert.equal(saved.appBackgroundScope, 'chat')
  assert.equal(saved.appBackgroundVeil, 62)
  assert.equal(saved.appBackgroundTexture, 73)
  assert.equal(saved.appBackgroundMotion, true)
  assert.equal(doc.querySelector('[data-effect-state="appBackground"]').textContent, '已开启')
  assert.equal(doc.getElementById('uiAppBackgroundTexture').value, '73')
  assert.equal(doc.getElementById('uiAppBackgroundMotion').checked, true)
})

test('texture strength and slow motion save independently and reset with the group', async (t) => {
  const harness = mount(
    uiState({
      config: {
        appBackground: true,
        appBackgroundPreset: 'quiet-sage',
        appBackgroundVeil: 40,
        appBackgroundTexture: 100,
        appBackgroundMotion: false
      }
    })
  )
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent.includes('已启用'),
    'the first ui.get render'
  )

  const motion = doc.getElementById('uiAppBackgroundMotion')
  motion.checked = true
  motion.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor(
    () => harness.getState().config.appBackgroundMotion === true,
    'the motion save'
  )
  assert.equal(lastUiSet(harness), JSON.stringify({ appBackgroundMotion: true }))
  assert.equal(harness.getState().config.appBackgroundPreset, 'quiet-sage')
  assert.equal(harness.getState().config.appBackgroundTexture, 100)

  const texture = doc.getElementById('uiAppBackgroundTexture')
  texture.value = '35'
  texture.dispatchEvent(new window.Event('input', { bubbles: true }))
  await waitFor(
    () => harness.getState().config.appBackgroundTexture === 35,
    'the texture save'
  )
  assert.equal(harness.getState().config.appBackgroundMotion, true)
  assert.equal(harness.getState().config.appBackgroundPreset, 'quiet-sage')

  doc.querySelector('[data-reset="background"]').click()
  await waitFor(
    () => harness.getState().config.appBackgroundPreset === 'nebula',
    'the background reset'
  )
  const reset = JSON.parse(lastUiSet(harness))
  assert.equal(reset.appBackground, false)
  assert.equal(reset.appBackgroundScope, 'both')
  assert.equal(reset.appBackgroundPreset, 'nebula')
  assert.equal(reset.appBackgroundImage, '')
  assert.equal(reset.appBackgroundVeil, 55)
  assert.equal(reset.appBackgroundTexture, 100)
  assert.equal(reset.appBackgroundMotion, false)
})

test('a quiet preset counts as renderable without a library image', async (t) => {
  const harness = mount(
    uiState({
      config: {
        appBackground: true,
        appBackgroundPreset: 'quiet-moon',
        appBackgroundImage: '',
        appBackgroundTexture: 60,
        appBackgroundMotion: false
      }
    })
  )
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent.includes('已启用'),
    'the first ui.get render'
  )
  assert.equal(doc.querySelector('[data-effect-state="appBackground"]').textContent, '已开启')
  assert.equal(doc.getElementById('uiAppBackground').checked, true)
  assert.equal(doc.querySelector('#uiAppBackgroundGallery [data-skin-id="quiet-moon"]').classList.contains('is-selected'), true)

  // Toggling the hub off and on keeps the chosen quiet preset instead of
  // falling back to the legacy nebula image.
  const toggle = doc.querySelector('[data-effect-toggle="appBackground"]')
  toggle.checked = false
  toggle.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor(() => harness.getState().config.appBackground === false, 'toggle off')
  toggle.checked = true
  toggle.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor(
    () => JSON.parse(lastUiSet(harness)).appBackground === true,
    'toggle on'
  )
  assert.equal(harness.getState().config.appBackgroundPreset, 'quiet-moon')
})

test('the procedural crystal preset counts as renderable', async (t) => {
  const harness = mount(
    uiState({
      config: { composerSkin: false, composerSkinPreset: 'frosted-crystal' }
    })
  )
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent === '已启用 9 项界面特效',
    'the first ui.get render'
  )

  const toggle = doc.querySelector('[data-effect-toggle="composerSkin"]')
  toggle.checked = true
  toggle.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor(
    () => doc.querySelector('[data-effect-state="composerSkin"]').textContent === '已开启',
    'the crystal skin enable'
  )
  // Crystal draws a canvas, so the preset must not be replaced with an image
  // preset just because resolveSkinImage returns an empty string.
  assert.equal(lastUiSet(harness), JSON.stringify({ composerSkin: true }))
})

test('removing the interface changes also disables the thinking orb', async (t) => {
  const harness = mount()
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent === '已启用 9 项界面特效',
    'the first ui.get render'
  )

  doc.getElementById('uiRemove').click()
  await waitFor(
    () => harness.calls.some((call) => call.name === 'ui.set' && call.payload.orbEnabled === false),
    'the remove patch'
  )
  const payload = JSON.parse(lastUiSet(harness))
  assert.equal(payload.orbEnabled, false)
  assert.equal(payload.composerBeam, false)
  assert.equal(payload.composerSkin, false)
  assert.equal(payload.appBackground, false)
  assert.equal(payload.metal.enabled, false)
})

test('the beam sweep setting is renamed and previewed as an always-on sweep', async (t) => {
  const harness = mount(uiState({ config: { beamSuccess: true } }))
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent === '已启用 9 项界面特效',
    'the first ui.get render'
  )

  assert.equal(doc.getElementById('uiBeamSuccess').checked, true)
  assert.equal(doc.getElementById('uiBeamPreview').dataset.success, 'on')

  const toggle = doc.getElementById('uiBeamSuccess')
  toggle.checked = false
  toggle.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor(
    () => doc.getElementById('uiBeamPreview').dataset.success === 'off',
    'the sweep toggle off'
  )
  assert.equal(lastUiSet(harness), JSON.stringify({ beamSuccess: false }))
})

test('the ambient detail mounts a live preview and disposes on close', async (t) => {
  const harness = mount()
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent === '已启用 9 项界面特效',
    'the first ui.get render'
  )

  doc.querySelector('[data-effect-detail="groupAmbient"]').click()
  const stage = doc.getElementById('uiAmbientPreviewStage')
  assert.equal(stage.dataset.ambientPreview, 'on')
  assert.equal(stage.dataset.ambientPreviewEffect, 'snow')
  assert.equal(stage.dataset.ambientPreviewState, 'live')

  // Choosing another capsule updates the mounted preview immediately.
  doc.querySelector('[data-ambient-effect="sakura"]').click()
  await waitFor(
    () => stage.dataset.ambientPreviewEffect === 'sakura',
    'the preview effect update'
  )

  // Pause/resume stays in the preview only.
  const pause = doc.getElementById('uiAmbientPreviewPause')
  pause.click()
  assert.equal(stage.dataset.ambientPreviewState, 'paused')
  assert.equal(pause.textContent, '继续预览')
  pause.click()
  assert.equal(stage.dataset.ambientPreviewState, 'live')
  assert.equal(pause.textContent, '暂停预览')

  // The working-trigger demo button only appears for that trigger.
  const trigger = doc.getElementById('uiAmbientTrigger')
  const working = doc.getElementById('uiAmbientPreviewWorking')
  assert.equal(working.hidden, true)
  trigger.value = 'working'
  trigger.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor(
    () => stage.dataset.ambientPreviewTrigger === 'working',
    'the preview trigger update'
  )
  assert.equal(working.hidden, false)
  working.click()
  assert.equal(working.getAttribute('aria-pressed'), 'true')

  // Closing the detail disposes the instance and clears its stage state.
  doc.querySelector('[data-effect-detail="groupAmbient"]').click()
  assert.equal(stage.dataset.ambientPreview, 'off')
  assert.equal(stage.dataset.ambientPreviewEffect, undefined)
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

  const compactButton = doc.querySelector('[data-effect-detail="groupCompact"]')
  compactButton.click()
  assert.equal(doc.getElementById('effectDetail').hidden, false)
  assert.equal(doc.getElementById('groupCompact').hidden, false)
  assert.equal(doc.getElementById('effectDetailMetal').hidden, true)
  assert.equal(compactButton.textContent, '收起')
  assert.equal(compactButton.getAttribute('aria-expanded'), 'true')
  assert.ok(!doc.getElementById('tab-settings'))
  assert.equal(doc.getElementById('effectDetailTitle'), null)

  compactButton.click()
  assert.equal(doc.getElementById('effectDetail').hidden, true)
  assert.equal(doc.getElementById('groupCompact').hidden, true)
  assert.equal(compactButton.textContent, '调整')
  assert.equal(compactButton.getAttribute('aria-expanded'), 'false')
})

test('the beam preview reflects trigger, end and idle-fade and toggles its pause label', async (t) => {
  const harness = mount(
    uiState({
      config: { beamTrigger: 'working', beamEnd: 'dissipate', beamIdleFade: false }
    })
  )
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent.includes('已启用'),
    'the first ui.get render'
  )

  const preview = doc.getElementById('uiBeamPreview')
  assert.equal(preview.dataset.trigger, 'working')
  assert.equal(preview.dataset.end, 'dissipate')
  assert.equal(preview.dataset.idleFade, 'off')
  const meta = doc.getElementById('uiBeamPreviewMeta').textContent
  assert.match(meta, /触发方式：Agent 工作时/)
  assert.match(meta, /结束效果：消散/)
  assert.match(meta, /空闲淡出：已关闭/)

  const pause = doc.getElementById('uiBeamPreviewPause')
  assert.equal(pause.textContent, '暂停预览')
  pause.click()
  assert.equal(pause.textContent, '继续预览')
  assert.equal(pause.getAttribute('aria-pressed'), 'true')
  assert.equal(preview.classList.contains('is-paused'), true)
  pause.click()
  assert.equal(pause.textContent, '暂停预览')
  assert.equal(pause.getAttribute('aria-pressed'), 'false')
  assert.equal(preview.classList.contains('is-paused'), false)
})

test('the ambient colour input only shows for the custom colour source', async (t) => {
  const harness = mount(uiState({ config: { ambientColorMode: 'preset' } }))
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent.includes('已启用'),
    'the first ui.get render'
  )
  assert.equal(doc.getElementById('uiAmbientColorField').hidden, true)

  harness.handlers['ui.changed'](uiState({ config: { ambientColorMode: 'custom' } }))
  assert.equal(doc.getElementById('uiAmbientColorField').hidden, false)
})

test('the status bar items card counts the switches that are on', async (t) => {
  const harness = mount(uiState({ config: { statusBarToken: true, statusBarUi: false } }))
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent.includes('已启用'),
    'the first ui.get render'
  )
  const stateNode = doc.getElementById('statusBarItemsState')
  assert.equal(stateNode.textContent, '1 项')

  harness.handlers['ui.changed'](uiState({ config: { statusBarToken: false, statusBarUi: false } }))
  assert.equal(stateNode.textContent, '0 项')

  harness.handlers['ui.changed'](uiState({ config: { statusBarToken: true, statusBarUi: true } }))
  assert.equal(stateNode.textContent, '2 项')
})

test('every tune button opens its own group and Escape closes the detail', async (t) => {
  const harness = mount()
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent.includes('已启用'),
    'the first ui.get render'
  )

  const mappings = {
    groupComposerBeam: ['groupComposerBeam'],
    groupSendEffect: ['groupSendEffect'],
    groupApproval: ['groupApproval'],
    groupStatus: ['groupStatus'],
    groupOrb: ['groupOrb'],
    metal: ['effectDetailMetal'],
    groupBackground: ['groupBackground'],
    groupSidebar: ['groupSidebar'],
    groupSkin: ['groupSkin'],
    groupAmbient: ['groupAmbient'],
    groupCaretGlow: ['groupCaretGlow'],
    groupCompact: ['groupCompact'],
    groupUserBubble: ['groupUserBubble'],
    groupStatusBarItems: ['groupStatusBarItems'],
    general: ['groupCustomCss', 'groupConfigIo', 'groupHowTo']
  }
  const allGroups = [...doc.querySelectorAll('#effectDetailBody .settings-group')]

  for (const [target, ids] of Object.entries(mappings)) {
    const button = doc.querySelector(`[data-effect-detail="${target}"]`)
    assert.ok(button, `${target} has a tune button`)
    assert.equal(button.getAttribute('aria-controls'), 'effectDetail')
    button.click()
    assert.equal(button.getAttribute('aria-expanded'), 'true', `${target} expands`)
    for (const id of ids) {
      assert.equal(doc.getElementById(id).hidden, false, `${id} is open for ${target}`)
    }
    for (const group of allGroups) {
      if (!ids.includes(group.id)) {
        assert.equal(group.hidden, true, `${group.id} stays closed for ${target}`)
      }
    }
  }

  const button = doc.querySelector('[data-effect-detail="groupCompact"]')
  button.click()
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  assert.equal(doc.getElementById('effectDetail').hidden, true, 'Escape closes the detail')
  assert.equal(button.getAttribute('aria-expanded'), 'false')
  assert.equal(doc.activeElement, button, 'focus returns to the tune button')
})

test('selecting a skin keeps the current veil', async (t) => {
  const harness = mount(
    uiState({
      config: { composerSkin: false, composerSkinVeil: 68 },
      skins: [
        {
          id: 'nebula',
          name: 'Nebula',
          image:
            'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nWQAAAAASUVORK5CYII=',
          veil: 20
        }
      ]
    })
  )
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.querySelector('#uiSkinGallery [data-skin-id="nebula"]'),
    'the skin gallery'
  )

  doc.querySelector('#uiSkinGallery [data-skin-id="nebula"]').click()
  await waitFor(
    () => lastUiSet(harness) !== undefined,
    'the skin selection patch'
  )
  // The preset's recommended veil is not written over the person's value.
  assert.equal(
    lastUiSet(harness),
    JSON.stringify({ composerSkinPreset: 'nebula', composerSkin: true })
  )
})

test('custom CSS, import/export and remove behave like their payloads', async (t) => {
  const harness = mount()
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent.includes('已启用'),
    'the first ui.get render'
  )

  // Apply custom CSS.
  doc.getElementById('uiCustomCss').value = 'body { color: red; }'
  doc.getElementById('uiApply').click()
  await waitFor(
    () => (lastUiSet(harness) ?? '').includes('body { color: red; }'),
    'the custom CSS save'
  )
  assert.equal(lastUiSet(harness), JSON.stringify({ customCss: 'body { color: red; }' }))

  // Export writes the whitelist, never internal fields.
  doc.getElementById('uiExportJson').click()
  await waitFor(() => doc.getElementById('uiConfigJson').value.length > 0, 'the export')
  const exported = JSON.parse(doc.getElementById('uiConfigJson').value)
  assert.equal(exported.compact, true)
  assert.equal(exported.metal.enabled, true)
  assert.ok(!('version' in exported), 'internal version is not exported')
  assert.ok(!('updatedAt' in exported), 'timestamps are not exported')

  // Copy uses the same JSON.
  const copied = []
  Object.defineProperty(window.navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text) => copied.push(text) }
  })
  doc.getElementById('uiCopyJson').click()
  await waitFor(() => copied.length > 0, 'the copied JSON')
  assert.deepEqual(JSON.parse(copied[0]), exported)

  // Import accepts the `{ config: ... }` shape and drops unknown keys.
  doc.getElementById('uiConfigJson').value = JSON.stringify({
    config: { compact: false, bogusField: 'nope' }
  })
  doc.getElementById('uiImportJson').click()
  await waitFor(
    () => lastUiSet(harness) === JSON.stringify({ compact: false }),
    'the import patch'
  )

  // "Remove interface changes" disables every effect and clears the CSS.
  doc.getElementById('uiRemove').click()
  await waitFor(
    () => (lastUiSet(harness) ?? '').includes('"composerBeam":false'),
    'the remove patch'
  )
  const remove = JSON.parse(lastUiSet(harness))
  assert.equal(remove.compact, false)
  assert.equal(remove.composerBeam, false)
  assert.equal(remove.appBackground, false)
  assert.equal(remove.composerSkin, false)
  assert.equal(remove.ambientFx, false)
  assert.equal(remove.sidebarBeam, false)
  assert.equal(remove.statusBarToken, false)
  assert.equal(remove.statusBarUi, false)
  assert.equal(remove.approvalEffect, 'off')
  assert.equal(remove.statusEffect, 'off')
  assert.equal(remove.customCss, '')
  assert.deepEqual(remove.metal, { enabled: false })
})

test('imageDataUrl downsamples large images and reports unreadable or oversized files', async (t) => {
  const harness = mount()
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  await waitFor(
    () => window.document.getElementById('effectsSummary').textContent.includes('已启用'),
    'the first ui.get render'
  )

  const canvasProto = window.HTMLCanvasElement.prototype
  const originalGetContext = canvasProto.getContext
  const originalToDataURL = canvasProto.toDataURL
  const originalCreateBitmap = window.createImageBitmap
  try {
    const sizes = []
    canvasProto.getContext = () => ({ drawImage() {} })
    canvasProto.toDataURL = function toDataURL() {
      sizes.push(this.width)
      return 'data:image/webp;base64,AAAA'
    }
    window.createImageBitmap = async () => ({ width: 2800, height: 1400, close() {} })

    const downsampled = await window.imageDataUrl({ name: 'photo.png' })
    assert.equal(downsampled.url, 'data:image/webp;base64,AAAA')
    assert.equal(sizes[0], 1400, 'the first pass caps the width at 1400px')

    // Every attempt is above the worker limit.
    canvasProto.toDataURL = () => `data:image/webp;base64,${'A'.repeat(200000)}`
    assert.equal((await window.imageDataUrl({ name: 'huge.png' })).reason, 'large')

    // A file the browser cannot decode is reported as a read failure.
    window.createImageBitmap = async () => {
      throw new Error('decode failed')
    }
    assert.equal((await window.imageDataUrl({ name: 'bad.png' })).reason, 'read')
  } finally {
    canvasProto.getContext = originalGetContext
    canvasProto.toDataURL = originalToDataURL
    window.createImageBitmap = originalCreateBitmap
  }
})

test('the send effect group explains that colours follow the beam theme', async (t) => {
  const harness = mount()
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent.includes('已启用'),
    'the first ui.get render'
  )
  const hint = doc.querySelector('#groupSendEffect [data-i18n="sendEffectCouplingHint"]')
  assert.ok(hint, 'the coupling hint exists')
  assert.match(hint.textContent, /输入框流光/)
})

test('the bubble custom colour only shows for the custom preset', async (t) => {
  const harness = mount(uiState({ config: { bubblePreset: 'ocean' } }))
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent.includes('已启用'),
    'the first ui.get render'
  )
  assert.equal(doc.getElementById('uiBubbleColorField').hidden, true)

  harness.handlers['ui.changed'](uiState({ config: { bubblePreset: 'custom' } }))
  assert.equal(doc.getElementById('uiBubbleColorField').hidden, false)
})

test('the effects home previews and edits the background from one workbench', async (t) => {
  const harness = mount(
    uiState({
      config: {
        appBackground: true,
        appBackgroundPreset: 'quiet-sage',
        appBackgroundScope: 'sidebar',
        appBackgroundVeil: 40
      }
    })
  )
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.querySelectorAll('#fxBgPresets [data-fx-bg-preset]').length === 6,
    'the six quiet presets'
  )

  const preview = doc.getElementById('fxBgPreview')
  assert.equal(preview.dataset.scope, 'sidebar')
  assert.equal(preview.dataset.enabled, 'true')
  assert.equal(preview.dataset.preset, 'quiet-sage')
  assert.match(
    preview.style.getPropertyValue('--fx-bg-image'),
    /^url\("data:image\/webp;base64,/
  )
  assert.equal(doc.getElementById('fxBgPreviewName').textContent, '青雾')
  assert.equal(doc.getElementById('fxBgPreviewScope').textContent, '仅侧栏')
  assert.equal(doc.getElementById('fxBgEnabled').checked, true)
  assert.equal(
    doc.querySelector('[data-fx-bg-scope="sidebar"]').getAttribute('aria-pressed'),
    'true'
  )
  assert.equal(doc.getElementById('fxBgVeil').value, '40')
  assert.equal(doc.getElementById('fxBgVeilValue').textContent, '40')
  assert.equal(doc.getElementById('fxBgMotion').checked, false)
  assert.equal(
    doc.querySelector('[data-fx-bg-preset="quiet-sage"]').classList.contains('is-selected'),
    true
  )

  // The motion switch lives with the preview and writes the quiet-only flag.
  const motion = doc.getElementById('fxBgMotion')
  motion.checked = true
  motion.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor(
    () => (lastUiSet(harness) ?? '').includes('"appBackgroundMotion":true'),
    'the motion patch'
  )

  // Scope buttons write the existing key and the returned state re-renders
  // both the workbench and the group select.
  doc.querySelector('[data-fx-bg-scope="chat"]').click()
  await waitFor(
    () => lastUiSet(harness) === JSON.stringify({ appBackgroundScope: 'chat' }),
    'the scope patch'
  )
  await waitFor(
    () => preview.dataset.scope === 'chat',
    'the workbench scope render'
  )
  assert.equal(doc.getElementById('uiAppBackgroundScope').value, 'chat')

  // A preset card selects the real quiet texture and enables the background.
  doc.querySelector('[data-fx-bg-preset="quiet-moon"]').click()
  await waitFor(
    () => (lastUiSet(harness) ?? '').includes('"appBackgroundPreset":"quiet-moon"'),
    'the preset patch'
  )
  await waitFor(
    () => preview.dataset.preset === 'quiet-moon' && preview.dataset.enabled === 'true',
    'the preset render'
  )
  assert.equal(doc.getElementById('fxBgPreviewName').textContent, '深蓝月色')

  // Veil changes preview immediately and persist through the shared key.
  const veil = doc.getElementById('fxBgVeil')
  veil.value = '70'
  veil.dispatchEvent(new window.Event('input', { bubbles: true }))
  veil.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor(
    () => (lastUiSet(harness) ?? '').includes('"appBackgroundVeil":70'),
    'the veil patch'
  )
  assert.equal(doc.getElementById('fxBgVeilValue').textContent, '70')

  // The workbench switch is honest and writes only the master flag.
  const toggle = doc.getElementById('fxBgEnabled')
  toggle.checked = false
  toggle.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor(
    () => preview.dataset.enabled === 'false',
    'the disable render'
  )
  assert.equal(JSON.parse(lastUiSet(harness)).appBackground, false)
  assert.equal(doc.getElementById('fxBgPreviewScope').textContent, '已关闭')

  // "All background settings" opens the existing inline group, not a new page.
  doc.getElementById('fxBgMore').click()
  assert.equal(doc.getElementById('effectDetail').hidden, false)
  assert.equal(doc.getElementById('groupBackground').hidden, false)
})
