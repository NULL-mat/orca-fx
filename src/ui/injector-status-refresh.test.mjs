// Panel-side status refresh: a missed push or an open panel during an Orca
// update must not stay on a stale disconnected label until reload.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const html = readFileSync(
  new URL('../../panels/dashboard/index.html', import.meta.url),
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

function mount(statusRef) {
  const handlers = {}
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
          async request(name) {
            if (name === 'ui.get') {
              return {
                config: baseConfig(),
                status: statusRef.value,
                skins: [],
                metalMaterials: [],
                metalParams: [],
                injectorPath: '/tmp/ui-inject.mjs',
                launchCommand: 'node ui-inject.mjs --watch'
              }
            }
            if (name === 'ui.status.get') return statusRef.value
            throw new Error(`unexpected request ${name}`)
          }
        }
      }
    }
  })
  return { dom, handlers }
}

async function waitFor(predicate, label, timeoutMs = 15000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return
    await new Promise((resolve) => setTimeout(resolve, 40))
  }
  throw new Error(`timed out waiting for ${label}`)
}

test('panel polls injector status and shows reconnecting distinctly', async (t) => {
  const statusRef = {
    value: {
      connected: false,
      reconnecting: false,
      appliedAt: null,
      targets: 0,
      error: null
    }
  }
  const harness = mount(statusRef)
  t.after(() => harness.dom.window.close())
  const doc = harness.dom.window.document
  await waitFor(
    () => doc.getElementById('effectsStatus').textContent === '未连接注入器',
    'initial disconnected status'
  )
  assert.equal(doc.getElementById('effectsStatusDot').dataset.tone, 'off')

  // No push event at all: the periodic poll alone must refresh the hero pill.
  statusRef.value = {
    connected: false,
    reconnecting: true,
    appliedAt: null,
    targets: 0,
    error: '调试端口 64379 无法连接'
  }
  await waitFor(
    () => doc.getElementById('effectsStatus').textContent === '正在重新连接注入器…',
    'polled reconnecting status'
  )
  assert.equal(doc.getElementById('effectsStatusDot').dataset.tone, 'pending')

  statusRef.value = {
    connected: true,
    reconnecting: false,
    appliedAt: Date.now(),
    targets: 1,
    error: null
  }
  await waitFor(
    () => doc.getElementById('effectsStatus').textContent === '已连接 · 1 个目标',
    'polled connected status'
  )
  assert.equal(doc.getElementById('effectsStatusDot').dataset.tone, 'on')

  // A permanent error stays visually distinct from the reconnecting state.
  harness.handlers['ui.status']({
    connected: false,
    reconnecting: false,
    appliedAt: null,
    targets: 0,
    error: 'no debug port'
  })
  await waitFor(
    () => doc.getElementById('effectsStatus').textContent === '注入异常：no debug port',
    'permanent error status'
  )
  assert.equal(doc.getElementById('effectsStatusDot').dataset.tone, 'error')
})
