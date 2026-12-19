// Quiet background library: registration, real texture assets, config mapping,
// injector payloads, theme adaptation, scope binding and cleanup.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { buildSource } from '../../tools/ui-inject.mjs'
import {
  QUIET_BG_CATALOG,
  QUIET_BG_IDS,
  buildQuietBgDisposeSource,
  buildQuietBgSource,
  quietBgConfigFromUi,
  quietBgEnabled,
  quietBgPreset,
  readQuietBgAssets
} from '../../tools/quiet-bg-runtime.mjs'
import { isQuietBackgroundPreset, readQuietBackgrounds } from './quiet-bg.ts'

const engineSource = readFileSync(
  new URL('../../panels/dashboard/quiet-bg.js', import.meta.url),
  'utf8'
)
const quietCss = readFileSync(
  new URL('../../tools/powertools-ui.css', import.meta.url),
  'utf8'
)

function webpBytes(dataUrl) {
  assert.match(dataUrl, /^data:image\/webp;base64,/)
  return Buffer.from(dataUrl.split(',')[1], 'base64')
}

function assertWebp(dataUrl, label) {
  const bytes = webpBytes(dataUrl)
  assert.equal(bytes.subarray(0, 4).toString('ascii'), 'RIFF', `${label} RIFF header`)
  assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WEBP', `${label} WEBP header`)
  assert.ok(bytes.length > 5000, `${label} is a full texture (${bytes.length} bytes)`)
  return bytes
}

function makeDom(bodyHtml = '<div id="app"></div>') {
  const dom = new JSDOM(`<!doctype html><html class="dark"><body>${bodyHtml}</body></html>`, {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url: 'http://localhost/'
  })
  dom.window.eval(engineSource)
  return dom
}

function wait(window, ms = 220) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

test('registers exactly six namespaced quiet backgrounds with real dark and light textures', () => {
  assert.deepEqual(QUIET_BG_IDS, [
    'quiet-graphite',
    'quiet-sage',
    'quiet-moon',
    'quiet-coffee',
    'quiet-ink',
    'quiet-silk'
  ])
  const expectedNames = ['墨灰微光', '青雾', '深蓝月色', '暖咖暮光', '留白山水', '灰紫轻纱']
  const expectedKeys = ['graphite', 'sage', 'moon', 'coffee', 'ink', 'silk']
  assert.deepEqual(QUIET_BG_CATALOG.map((entry) => entry.name), expectedNames)
  assert.deepEqual(QUIET_BG_CATALOG.map((entry) => entry.key), expectedKeys)
  // `silk` is an existing library skin; quiet presets stay namespaced.
  for (const id of QUIET_BG_IDS) {
    assert.equal(isQuietBackgroundPreset(id), true)
    assert.equal(isQuietBackgroundPreset(id.replace('quiet-', '')), false)
    assert.ok(quietBgPreset(id))
  }
  assert.equal(isQuietBackgroundPreset('silk'), false)
  assert.equal(isQuietBackgroundPreset('quiet-unknown'), false)

  const entries = readQuietBackgrounds()
  assert.equal(entries.length, 6)
  for (const entry of entries) {
    assert.ok(entry.name && entry.nameEn && entry.description && entry.descriptionEn)
    assert.match(entry.base, /^#[0-9a-f]{6}$/)
    assert.match(entry.lightBase, /^#[0-9a-f]{6}$/)
    const dark = assertWebp(entry.image, `${entry.key} dark`)
    const light = assertWebp(entry.lightImage, `${entry.key} light`)
    assert.notEqual(entry.image, entry.lightImage, `${entry.key} has a distinct light texture`)
    // The dark payload is byte-for-byte the committed asset.
    const source = readFileSync(
      new URL(`../../assets/quiet-bg/dark/${entry.key}.webp`, import.meta.url)
    )
    assert.ok(dark.equals(source), `${entry.key} dark matches assets/quiet-bg/dark`)
    assert.ok(light.length >= 5000)
    const assets = readQuietBgAssets()[entry.key]
    assert.equal(assets.dark, entry.image)
    assert.equal(assets.light, entry.lightImage)
  }
})

test('maps veil, texture strength, motion and scope into the quiet runtime config', () => {
  assert.equal(quietBgEnabled({ appBackground: true, appBackgroundPreset: 'quiet-sage' }), true)
  assert.equal(quietBgEnabled({ appBackground: true, appBackgroundPreset: 'nebula' }), false)
  assert.equal(quietBgEnabled({ appBackground: false, appBackgroundPreset: 'quiet-sage' }), false)
  assert.equal(quietBgEnabled({ appBackground: true, appBackgroundPreset: 'custom' }), false)

  const mid = quietBgConfigFromUi({
    appBackground: true,
    appBackgroundPreset: 'quiet-ink',
    appBackgroundScope: 'chat',
    appBackgroundVeil: 45,
    appBackgroundTexture: 60,
    appBackgroundMotion: true
  })
  assert.deepEqual(mid, {
    theme: 'quiet-ink',
    mask: 0.45,
    texture: 0.6,
    animated: true,
    enabled: true,
    scope: 'chat',
    tone: 'auto'
  })
  const bounds = quietBgConfigFromUi({
    appBackground: true,
    appBackgroundPreset: 'quiet-silk',
    appBackgroundVeil: 200,
    appBackgroundTexture: -5,
    appBackgroundScope: 'unknown',
    appBackgroundMotion: false
  })
  assert.equal(bounds.mask, 0.9)
  assert.equal(bounds.texture, 0)
  assert.equal(bounds.scope, 'both')
  assert.equal(bounds.animated, false)
  const defaults = quietBgConfigFromUi({ appBackgroundPreset: 'quiet-sage' })
  assert.equal(defaults.mask, 0.55)
  assert.equal(defaults.texture, 1)
  assert.equal(defaults.scope, 'both')
  assert.equal(defaults.enabled, false)
})

test('injector payload switches between quiet layer mode and the legacy image mode', () => {
  const quiet = buildSource({
    appBackground: true,
    appBackgroundPreset: 'quiet-sage',
    appBackgroundScope: 'chat',
    appBackgroundVeil: 40,
    appBackgroundTexture: 65,
    appBackgroundMotion: true
  })
  assert.ok(quiet.includes('"powertoolsBackground":"on"'))
  assert.ok(quiet.includes('"powertoolsBackgroundMode":"layer"'))
  assert.ok(quiet.includes('"powertoolsBackgroundScope":"chat"'))
  assert.ok(quiet.includes('"theme":"quiet-sage"'))
  assert.ok(quiet.includes('"mask":0.4'))
  assert.ok(quiet.includes('"texture":0.65'))
  assert.ok(quiet.includes('"animated":true'))
  assert.ok(quiet.includes('"scope":"chat"'))
  assert.ok(quiet.includes('data:image/webp;base64,'))
  assert.ok(quiet.includes('window.__powertoolsQuietBg = engine.attach(settings)'))
  assert.ok(quiet.includes("localStorage.setItem('powertools-quiet-bg'"))
  // The same static layer CSS the panel uses is part of the injected sheet.
  assert.ok(quiet.includes('.orca-quiet-bg-layer'))
  assert.ok(quiet.includes('oq-quiet-breathe'))

  const legacy = buildSource({
    appBackground: true,
    appBackgroundPreset: 'nebula',
    appBackgroundScope: 'both',
    appBackgroundVeil: 55
  })
  assert.ok(legacy.includes('"powertoolsBackground":"on"'))
  assert.ok(legacy.includes('"powertoolsBackgroundMode":"image"'))
  assert.ok(!legacy.includes('engine.attach(settings)'))
  assert.ok(legacy.includes('__powertoolsQuietBg?.destroy'))

  const off = buildSource({
    appBackground: false,
    appBackgroundPreset: 'quiet-sage',
    appBackgroundTexture: 100,
    appBackgroundMotion: false
  })
  assert.ok(off.includes("localStorage.removeItem('powertools-quiet-bg')"))
  assert.ok(off.includes('__powertoolsQuietBg?.destroy'))
  assert.ok(off.includes('.orca-quiet-bg-layer'))
  assert.ok(off.includes('powertoolsBackgroundMode'))
  assert.ok(buildQuietBgDisposeSource().includes('__powertoolsQuietBg?.destroy'))
  assert.ok(buildQuietBgSource({ appBackground: false }).includes('removeItem'))
})

test('mounts one decoration layer with mask, texture strength and static default', async (t) => {
  const dom = makeDom('<div id="host"></div>')
  t.after(() => dom.window.close())
  const { window } = dom
  const host = window.document.getElementById('host')
  const engine = window.OrcaQuietBG
  const asset = 'data:image/webp;base64,AAAA'
  const fx = engine.mount(host, {
    theme: 'quiet-graphite',
    mask: 0.55,
    texture: 1,
    animated: false,
    assets: {
      graphite: { dark: asset, light: 'light-asset' },
      ink: { dark: 'ink.webp', light: 'ink-light.webp' }
    }
  })
  const layer = host.querySelector('.orca-quiet-bg-layer')
  assert.ok(layer)
  assert.equal(layer.getAttribute('aria-hidden'), 'true')
  assert.equal(layer.style.pointerEvents, 'none')
  assert.equal(layer.hidden, false)
  assert.equal(layer.dataset.motion, 'false')
  assert.equal(layer.dataset.preset, 'quiet-graphite')
  assert.equal(layer.dataset.tone, 'dark')
  assert.equal(layer.style.getPropertyValue('--oq-base'), '#1d1e20')
  assert.equal(layer.style.getPropertyValue('--oq-mask'), '0.55')
  assert.equal(layer.style.getPropertyValue('--oq-mask-color'), '#0f1113')
  assert.ok(layer.style.getPropertyValue('--oq-image').includes(asset))
  assert.ok(layer.style.getPropertyValue('--oq-image').startsWith('linear-gradient(#1d1e2000'))
  // Layout-owned inline styles are restored on unmount.
  assert.equal(host.style.position, 'relative')
  assert.equal(host.style.isolation, 'isolate')
  assert.equal(window.document.querySelectorAll('canvas').length, 0)

  fx.update({ theme: 'quiet-ink', mask: 0.72, texture: 0, animated: true })
  assert.equal(layer.dataset.preset, 'quiet-ink')
  assert.equal(layer.dataset.motion, 'true')
  assert.equal(layer.style.getPropertyValue('--oq-position'), 'center bottom')
  assert.equal(layer.style.getPropertyValue('--oq-mask'), '0.72')
  // Texture strength 0 fades the image to the base colour; 1 keeps it visible.
  assert.ok(layer.style.getPropertyValue('--oq-image').startsWith('linear-gradient(#202527ff'))
  fx.update({ texture: 1 })
  assert.ok(layer.style.getPropertyValue('--oq-image').startsWith('linear-gradient(#20252700'))

  fx.update({ enabled: false })
  assert.equal(layer.hidden, true)
  assert.equal(layer.dataset.motion, 'false')
  fx.update({ enabled: true })
  assert.equal(layer.hidden, false)

  // Mounting again updates the same instance rather than stacking layers.
  const again = engine.mount(host, { mask: 0.2 })
  assert.equal(again, fx)
  assert.equal(host.querySelectorAll('.orca-quiet-bg-layer').length, 1)
  assert.equal(layer.style.getPropertyValue('--oq-mask'), '0.2')

  fx.destroy()
  assert.equal(host.querySelector('.orca-quiet-bg-layer'), null)
  assert.equal(host.style.position, '')
  assert.equal(host.style.isolation, '')
})

test('light theme selects the light material and follows theme switches', async (t) => {
  const dom = makeDom('<div id="host"></div>')
  t.after(() => dom.window.close())
  const { window } = dom
  const host = window.document.getElementById('host')
  window.document.documentElement.className = 'light'
  const fx = window.OrcaQuietBG.mount(host, {
    theme: 'quiet-sage',
    assets: { sage: { dark: 'dark.webp', light: 'light.webp' } }
  })
  const layer = host.querySelector('.orca-quiet-bg-layer')
  assert.equal(layer.dataset.tone, 'light')
  assert.equal(layer.style.getPropertyValue('--oq-base'), '#e1e9e4')
  assert.equal(layer.style.getPropertyValue('--oq-mask-color'), '#e8efea')
  assert.ok(layer.style.getPropertyValue('--oq-image').includes('light.webp'))
  assert.ok(!layer.style.getPropertyValue('--oq-image').includes('dark.webp'))

  window.document.documentElement.className = 'dark'
  await wait(window, 0)
  assert.equal(layer.dataset.tone, 'dark')
  assert.equal(layer.style.getPropertyValue('--oq-base'), '#182320')
  assert.equal(layer.style.getPropertyValue('--oq-mask-color'), '#0e1513')
  assert.ok(layer.style.getPropertyValue('--oq-image').includes('dark.webp'))
  fx.destroy()
})

test('attach follows scope changes, host replacement and cleans up every layer', async (t) => {
  const dom = makeDom(
    '<div class="native-chat-appearance"><div class="bg-chat-pane"></div></div>' +
      '<nav class="bg-worktree-sidebar"></nav>' +
      '<div id="workspace-list-region" data-sidebar-content-shell></div>' +
      '<div data-right-sidebar-panel-card></div>'
  )
  t.after(() => dom.window.close())
  const { window } = dom
  const doc = window.document
  const fx = window.OrcaQuietBG.attach({
    theme: 'quiet-moon',
    scope: 'both',
    mask: 0.3,
    texture: 1,
    assets: { moon: { dark: 'dark-moon.webp', light: 'light-moon.webp' } }
  })
  assert.equal(doc.querySelectorAll('.orca-quiet-bg-layer').length, 1)
  assert.ok(doc.body.querySelector(':scope > .orca-quiet-bg-layer'))
  assert.equal(doc.body.style.isolation, 'isolate')

  fx.update({ scope: 'chat' })
  assert.equal(doc.body.querySelector(':scope > .orca-quiet-bg-layer'), null)
  assert.equal(doc.body.style.isolation, '')
  const chat = doc.querySelector('.native-chat-appearance')
  assert.equal(chat.querySelectorAll(':scope > .orca-quiet-bg-layer').length, 1)
  assert.equal(doc.querySelectorAll('.orca-quiet-bg-layer').length, 1)

  fx.update({ scope: 'sidebar' })
  assert.equal(chat.querySelector('.orca-quiet-bg-layer'), null)
  const hosts = [
    ...doc.querySelectorAll('nav.bg-worktree-sidebar, #workspace-list-region, [data-right-sidebar-panel-card]')
  ]
  for (const host of hosts) {
    assert.equal(host.querySelectorAll(':scope > .orca-quiet-bg-layer').length, 1)
  }
  assert.equal(doc.querySelectorAll('.orca-quiet-bg-layer').length, hosts.length)

  // React may replace a scope host while Orca is running; the observer rebinds.
  fx.update({ scope: 'chat' })
  const oldChat = doc.querySelector('.native-chat-appearance')
  oldChat.remove()
  const fresh = doc.createElement('div')
  fresh.className = 'native-chat-appearance'
  doc.body.append(fresh)
  await wait(window, 240)
  assert.equal(fresh.querySelectorAll(':scope > .orca-quiet-bg-layer').length, 1)
  assert.equal(oldChat.querySelector('.orca-quiet-bg-layer'), null)

  fx.destroy()
  assert.equal(doc.querySelectorAll('.orca-quiet-bg-layer').length, 0)
  assert.equal(fresh.style.isolation, '')
  assert.equal(fresh.style.position, '')
  await wait(window, 240)
  assert.equal(doc.querySelectorAll('.orca-quiet-bg-layer').length, 0)
})

test('whole-window quiet background follows a fullscreen pane and returns to the body', (t) => {
  const dom = makeDom('<main id="pane"></main>')
  const { window } = dom
  t.after(() => window.close())
  const doc = window.document
  const pane = doc.getElementById('pane')
  let fullscreen = null
  Object.defineProperty(doc, 'fullscreenElement', { get: () => fullscreen })
  const fx = window.OrcaQuietBG.attach({ scope: 'both' })
  assert.equal(fx.layer.parentElement, doc.body)
  fullscreen = pane
  doc.dispatchEvent(new window.Event('fullscreenchange', { bubbles: true }))
  assert.equal(fx.layer.parentElement, pane)
  assert.equal(doc.querySelectorAll('.orca-quiet-bg-layer').length, 1)
  fullscreen = null
  doc.dispatchEvent(new window.Event('fullscreenchange', { bubbles: true }))
  assert.equal(fx.layer.parentElement, doc.body)
  assert.equal(pane.style.isolation, '')
  fx.destroy()
})

test('whole-window scope skips subtree observation and redundant style writes', async (t) => {
  const dom = new JSDOM(
    '<!doctype html><html class="dark"><body><div class="native-chat-appearance"></div></body></html>',
    { runScripts: 'outside-only', pretendToBeVisual: true, url: 'http://localhost/' }
  )
  t.after(() => dom.window.close())
  const { window } = dom
  const RealObserver = window.MutationObserver
  const observed = []
  const disconnected = []
  window.MutationObserver = class extends RealObserver {
    observe(target, options) {
      observed.push({ target, options, observer: this })
      return super.observe(target, options)
    }
    disconnect() {
      disconnected.push(this)
      return super.disconnect()
    }
  }
  window.eval(engineSource)
  const fx = window.OrcaQuietBG.attach({ theme: 'quiet-sage', scope: 'both', mask: 0.4 })
  const subtreeObservers = () => observed.filter((entry) => entry.options?.childList)
  assert.equal(
    subtreeObservers().length,
    0,
    'whole-window has no React-replaceable host to watch'
  )
  assert.equal(window.document.querySelectorAll('.orca-quiet-bg-layer').length, 1)

  // Same settings reach a new normalized object; they must not repaint.
  const layer = window.document.querySelector('.orca-quiet-bg-layer')
  let writes = 0
  const setProperty = layer.style.setProperty.bind(layer.style)
  layer.style.setProperty = (name, value, priority) => {
    writes += 1
    return setProperty(name, value, priority)
  }
  fx.update({ mask: 0.4 })
  assert.equal(writes, 0, 'an identical update performs no style writes')
  fx.update({ mask: 0.5 })
  assert.ok(writes > 0, 'a changed update paints the layer')

  fx.update({ scope: 'chat' })
  assert.ok(subtreeObservers().length >= 1, 'chat scope watches host replacement')
  assert.equal(window.document.querySelectorAll('.orca-quiet-bg-layer').length, 1)
  const chatObserver = subtreeObservers()[0].observer
  fx.update({ scope: 'both' })
  assert.equal(subtreeObservers().length, 1, 'switching back does not stack observers')
  assert.ok(
    disconnected.includes(chatObserver),
    'the chat subtree observer disconnects for whole-window scope'
  )
  fx.destroy()
})

test('CSS keeps the quiet layer static unless motion is enabled and respects reduced motion', () => {
  assert.match(quietCss, /\.orca-quiet-bg-layer\[data-motion="true"\]::before\s*\{[^}]*animation:\s*oq-quiet-breathe\s+26s/)
  assert.match(quietCss, /\.orca-quiet-bg-layer\[data-visible="false"\]::before\s*\{[^}]*animation-play-state:\s*paused/)
  assert.match(quietCss, /@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\.orca-quiet-bg-layer::before\s*\{[^}]*animation:\s*none\s*!important/)
  // Without data-motion=true the light-drift pseudo element stays invisible.
  assert.match(quietCss, /\.orca-quiet-bg-layer::before\s*\{[\s\S]*?opacity:\s*0;/)
  // Paper themes must not flash a bright corner: the light drift is weaker
  // than the dark one while keeping the same slow timing.
  assert.match(
    quietCss,
    /\[data-tone="light"\]\[data-motion="true"\]::before\s*\{[^}]*rgb\(255 255 255 \/ 22%\)/
  )
  assert.ok(!/requestAnimationFrame|getContext\(|new Worker/.test(engineSource))
})

test('dark tone lifts the reference material off the near-black host without clipping light textures', () => {
  const darkRule = quietCss.match(
    /\.orca-quiet-bg-layer\[data-tone="dark"\]\s*\{([^}]*)\}/
  )
  assert.ok(darkRule, 'dark-tone presentation rule exists')
  assert.match(darkRule[1], /filter:\s*brightness\(1\.4\)\s*saturate\(1\.2\)/)
  // Light textures already sit near 255; a brightness lift would clip them to white.
  assert.ok(
    !/\.orca-quiet-bg-layer\[data-tone="light"\][^{]*\{[^}]*filter:\s*brightness/.test(
      quietCss
    )
  )
})
