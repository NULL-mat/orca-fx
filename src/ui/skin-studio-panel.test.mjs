// Skin studio gallery in the real panel markup: procedural previews, stars,
// per-skin collapsible controls, saved config actions and import/export.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { readSkinLibrary } from './skins.ts'

const html = readFileSync(
  new URL('../../panels/dashboard/index.html', import.meta.url),
  'utf8'
)
const css = readFileSync(
  new URL('../../panels/dashboard/visual.css', import.meta.url),
  'utf8'
)
const skinStudio = readFileSync(
  new URL('../../panels/dashboard/skin-studio.js', import.meta.url),
  'utf8'
)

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
    appBackground: false,
    appBackgroundScope: 'both',
    appBackgroundPreset: 'nebula',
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
    skins: overrides.skins ?? readSkinLibrary(),
    metalMaterials: [],
    metalParams: [],
    injectorPath: '/tmp/ui-inject.mjs',
    launchCommand: 'node ui-inject.mjs --watch'
  }
}

function mount(initial = uiState()) {
  const calls = []
  const handlers = {}
  const errors = []
  let current = initial
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'http://localhost/panels/dashboard/index.html',
    beforeParse(window) {
      window.addEventListener('error', (event) => {
        errors.push(event.error ?? event.message)
      })
      window.matchMedia = () => ({
        matches: false,
        media: '',
        onchange: null,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {}
      })
      window.HTMLCanvasElement.prototype.getContext = () => null
      window.eval(skinStudio)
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
  return { dom, calls, handlers, errors, getState: () => current }
}

async function waitFor(predicate, label) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (predicate()) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error(`timed out waiting for ${label}`)
}

function lastUiSet(harness) {
  return harness.calls.filter((call) => call.name === 'ui.set').at(-1)?.payload
}

test('the gallery renders procedural previews from the engine', async (t) => {
  const harness = mount(uiState({ config: { composerSkinPreset: 'none' } }))
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.querySelector('#uiSkinGallery [data-skin-id="aurora-glass"]'),
    'the skin studio gallery'
  )

  for (const id of [
    'frosted-crystal',
    'aurora-glass',
    'liquid-metal-skin',
    'pixel-neon'
  ]) {
    const card = doc.querySelector(`#uiSkinGallery [data-skin-card="${id}"]`)
    assert.ok(card, `${id} card exists`)
    assert.ok(card.querySelector('.skin-card__name').textContent.length > 0)
    assert.ok(card.querySelector('.skin-card__desc').textContent.length > 0)
    assert.ok(card.querySelector('[data-skin-fav]'), `${id} has a star`)
    const image = card.querySelector('img')
    assert.ok(image, `${id} has a preview image`)
    // The gallery asks the engine for a 360x132 preview; skins.json uses 480x160.
    assert.match(decodeURIComponent(image.src), /width="360"/, `${id} uses the engine preview`)
  }

  // The image-skin preset keeps the shared studio controls hidden.
  assert.equal(doc.getElementById('uiSkinSharedOptions').hidden, true)
  assert.equal(doc.getElementById('uiSkinActions').hidden, true)
})

test('selecting a procedural skin reveals only its collapsible controls', async (t) => {
  const harness = mount(
    uiState({ config: { composerSkin: true, composerSkinPreset: 'aurora-glass' } })
  )
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('uiSkinSharedOptions').hidden === false,
    'the shared studio controls'
  )
  assert.equal(doc.getElementById('uiSkinAuroraPanel').hidden, false)
  assert.equal(doc.getElementById('uiSkinCrystalPanel').hidden, true)
  assert.equal(doc.getElementById('uiSkinLiquidPanel').hidden, true)
  assert.equal(doc.getElementById('uiSkinPixelPanel').hidden, true)
  assert.equal(doc.getElementById('uiSkinActions').hidden, false)
  assert.equal(doc.getElementById('uiAuroraBandCount').value, '5')
  assert.equal(doc.getElementById('uiSkinPlacement').value, 'diagonal')
  assert.equal(doc.getElementById('uiSkinTrigger').value, 'always')

  // A slider writes its own key, merged by the worker.
  const band = doc.getElementById('uiAuroraBandCount')
  band.value = '8'
  band.dispatchEvent(new window.Event('input', { bubbles: true }))
  await waitFor(
    () => (lastUiSet(harness) ?? {}).auroraBandCount === 8,
    'the aurora band save'
  )
  assert.equal(lastUiSet(harness).auroraBandCount, 8)

  // Switching to the crystal shows its panel and hides the aurora panel.
  doc.querySelector('#uiSkinGallery [data-skin-id="frosted-crystal"]').click()
  await waitFor(
    () => doc.getElementById('uiSkinCrystalPanel').hidden === false,
    'the crystal panel'
  )
  assert.equal(doc.getElementById('uiSkinAuroraPanel').hidden, true)
  assert.equal(doc.getElementById('uiCrystalOptions').hidden, false)
  assert.equal(doc.getElementById('uiCrystalSize').value, '50')
  assert.equal(doc.getElementById('uiCrystalRefraction').value, '55')
})

test('favourites persist, sort first and stay in sync', async (t) => {
  const harness = mount()
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.querySelector('#uiSkinGallery [data-skin-fav="pixel-neon"]'),
    'the pixel neon star'
  )

  const star = doc.querySelector('#uiSkinGallery [data-skin-fav="pixel-neon"]')
  assert.equal(star.getAttribute('aria-pressed'), 'false')
  star.click()
  await waitFor(
    () => JSON.stringify(lastUiSet(harness)) === JSON.stringify({ skinFavorites: ['pixel-neon'] }),
    'the favourite save'
  )

  // Push the saved favourite back through ui.changed: the card sorts first
  // among library entries and the star is pressed.
  harness.handlers['ui.changed'](
    uiState({ config: { skinFavorites: ['pixel-neon'] } })
  )
  await waitFor(
    () => doc.querySelector('#uiSkinGallery [data-skin-fav="pixel-neon"]').getAttribute('aria-pressed') === 'true',
    'the favourite re-render'
  )
  const cards = [...doc.querySelectorAll('#uiSkinGallery [data-skin-card]')]
  const libraryIds = cards
    .map((card) => card.dataset.skinCard)
    .filter((id) => id !== 'none' && id !== 'custom')
  assert.equal(libraryIds[0], 'pixel-neon', 'favourite sorts first')
})

test('saved custom configs can be saved, applied and reset', async (t) => {
  const harness = mount(
    uiState({ config: { composerSkin: true, composerSkinPreset: 'aurora-glass' } })
  )
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.querySelector('#uiSkinGallery [data-skin-id="aurora-glass"]'),
    'the gallery before the studio actions'
  )
  doc.getElementById('uiSkinSaveCustom').click()
  await waitFor(
    () => (lastUiSet(harness) ?? {}).skinCustomProfiles?.['aurora-glass'] ||
      harness.errors.length > 0,
    'the custom profile save'
  )
  assert.deepEqual(harness.errors, [], 'panel has no runtime errors')
  const saved = lastUiSet(harness).skinCustomProfiles['aurora-glass']
  assert.equal(saved.auroraBandCount, 5)
  assert.equal(saved.skinPrimaryColor, '#bfe4f2')
  assert.equal(saved.skinPlacement, 'diagonal')

  // Push the saved profile back so the Apply button becomes enabled.
  harness.handlers['ui.changed'](
    uiState({
      config: {
        composerSkin: true,
        composerSkinPreset: 'aurora-glass',
        auroraBandCount: 9,
        skinCustomProfiles: { 'aurora-glass': { ...saved, auroraBandCount: 7 } }
      }
    })
  )
  await waitFor(
    () => doc.getElementById('uiSkinApplySaved').disabled === false,
    'the saved profile card'
  )
  assert.ok(doc.querySelector('#uiSkinGallery [data-skin-card="aurora-glass"] .skin-card__badge'))
  doc.getElementById('uiSkinApplySaved').click()
  await waitFor(
    () => lastUiSet(harness)?.auroraBandCount === 7,
    'the saved profile apply'
  )
  assert.equal(lastUiSet(harness).composerSkinPreset, 'aurora-glass')
  assert.equal(lastUiSet(harness).composerSkin, true)

  doc.getElementById('uiSkinResetPreset').click()
  await waitFor(
    () => lastUiSet(harness)?.auroraBandCount === 5 && lastUiSet(harness)?.auroraFlowSpeed === 35,
    'the preset reset'
  )
  assert.equal(lastUiSet(harness).skinPrimaryColor, '#bfe4f2')
})

test('config import/export includes every studio key', async (t) => {
  const harness = mount(
    uiState({ config: { composerSkin: true, composerSkinPreset: 'pixel-neon' } })
  )
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.querySelector('#uiSkinGallery [data-skin-id="pixel-neon"]'),
    'the gallery before config IO'
  )

  doc.getElementById('uiExportJson').click()
  await waitFor(
    () => doc.getElementById('uiConfigJson').value.includes('"pixelNeonDecoration"'),
    'the exported config'
  )
  const exported = JSON.parse(doc.getElementById('uiConfigJson').value)
  for (const key of [
    'skinPrimaryColor',
    'skinSecondaryColor',
    'skinBackgroundOpacity',
    'skinMaterialStrength',
    'skinTextureDensity',
    'skinBorderWidth',
    'skinCornerRadius',
    'skinDecorationCoverage',
    'skinGlow',
    'skinPlacement',
    'skinMotion',
    'skinTrigger',
    'skinFavorites',
    'skinCustomProfiles',
    'crystalSize',
    'crystalRefraction',
    'auroraBandCount',
    'auroraFlowSpeed',
    'auroraColorBlend',
    'auroraWaveAmplitude',
    'metalSkinRoughness',
    'metalSkinReflection',
    'metalSkinDispersion',
    'metalSkinDeform',
    'pixelNeonSize',
    'pixelNeonDensity',
    'pixelNeonFlicker',
    'pixelNeonDecoration'
  ]) {
    assert.ok(key in exported, `export includes ${key}`)
  }

  doc.getElementById('uiConfigJson').value = JSON.stringify({
    skinPrimaryColor: '#112233',
    skinSecondaryColor: '#445566',
    skinMotion: 'twinkle',
    skinTrigger: 'focus',
    skinFavorites: ['aurora-glass'],
    auroraBandCount: 9,
    metalSkinDispersion: 66,
    pixelNeonDecoration: 'star',
    crystalSize: 80,
    crystalRefraction: 30
  })
  doc.getElementById('uiImportJson').click()
  await waitFor(
    () => lastUiSet(harness)?.skinPrimaryColor === '#112233',
    'the imported studio keys'
  )
  assert.equal(lastUiSet(harness).skinMotion, 'twinkle')
  assert.equal(lastUiSet(harness).skinTrigger, 'focus')
  assert.equal(JSON.stringify(lastUiSet(harness).skinFavorites), '["aurora-glass"]')
  assert.equal(lastUiSet(harness).auroraBandCount, 9)
  assert.equal(lastUiSet(harness).metalSkinDispersion, 66)
  assert.equal(lastUiSet(harness).pixelNeonDecoration, 'star')
  assert.equal(lastUiSet(harness).crystalSize, 80)
  assert.equal(lastUiSet(harness).crystalRefraction, 30)
})

test('none and custom image options still work', async (t) => {
  const harness = mount(
    uiState({ config: { composerSkin: true, composerSkinPreset: 'aurora-glass' } })
  )
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.querySelector('#uiSkinGallery [data-skin-id="none"]'),
    'the none card'
  )
  doc.querySelector('#uiSkinGallery [data-skin-id="none"]').click()
  await waitFor(
    () => lastUiSet(harness)?.composerSkinPreset === 'none',
    'the none selection'
  )
  assert.equal(lastUiSet(harness).composerSkin, false)
  assert.ok(doc.querySelector('#uiSkinGallery [data-skin-id="custom"]'))
})

test('the V3 materials reveal their dynamic per-skin controls', async (t) => {
  const harness = mount(
    uiState({ config: { composerSkin: true, composerSkinPreset: 'nebula' } })
  )
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('uiSkinMaterialPanel')?.hidden === false,
    'the V3 material panel'
  )
  const inputs = [...doc.querySelectorAll('#uiSkinMaterialOptions input')]
  assert.equal(inputs.length, 8, 'four ranges plus four number inputs')
  assert.equal(inputs[0].id, 'uiSkinParamNebulaDensity')
  assert.equal(doc.querySelector('#uiSkinMaterialOptions label').textContent, '星云密度')
  assert.equal(doc.getElementById('uiSkinSharedOptions').hidden, false)
  assert.ok(
    doc.querySelector('#uiSkinMaterialSummary')?.textContent.includes('星云'),
    'the panel names the active material'
  )
})

test('the studio gallery is responsive and details stay collapsed', () => {
  const rule = css.match(/\.skin-gallery--studio\s*\{([^}]*)\}/)?.[1] ?? ''
  assert.match(rule, /grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/)
  assert.match(css, /@media \(max-width: 300px\)[\s\S]{0,120}grid-template-columns:\s*minmax\(0,\s*1fr\)/)
  assert.match(css, /\.skin-detail\[hidden\][\s\S]{0,160}display:\s*none/)
  assert.match(html, /<details id="uiSkinCrystalPanel"/)
  assert.match(html, /<details id="uiSkinAuroraPanel"/)
  assert.match(html, /<details id="uiSkinLiquidPanel"/)
  assert.match(html, /<details id="uiSkinPixelPanel"/)
})
