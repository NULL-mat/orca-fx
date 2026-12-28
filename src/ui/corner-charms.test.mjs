// Corner Charms (输入框角饰) contract: config persistence, shared engine
// geometry/triggers, injected host lifecycle (working state, confirmed send,
// remount/destroy), injector wiring and panel structure.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import {
  buildCornerCharmsBootstrapSource,
  buildCornerCharmsDisposeSource,
  buildCornerCharmsLiveSource,
  buildCornerCharmsSource,
  cornerCharmsConfigFromUi,
  cornerCharmsEnabled,
  readCornerCharmAssets
} from '../../tools/corner-charms-runtime.mjs'
import { buildSource, buildLiveUpdateSource } from '../../tools/ui-inject.mjs'
import {
  CORNER_CHARM_ANIMATIONS,
  CORNER_CHARM_BEHAVIORS,
  CORNER_CHARM_CORNERS,
  CORNER_CHARM_DEFAULTS,
  CORNER_CHARM_STYLES,
  CORNER_CHARM_TRIGGERS,
  readCornerCharmAssets as readWorkerAssets,
  sanitizeCornerCharmPatch
} from './corner-charms.ts'
import { readUiConfig, writeUiConfig } from './config.ts'

const html = readFileSync(
  new URL('../../panels/dashboard/index.html', import.meta.url),
  'utf8'
)
const css = readFileSync(
  new URL('../../panels/dashboard/visual.css', import.meta.url),
  'utf8'
)
const charmCss = readFileSync(
  new URL('../../panels/dashboard/corner-charms.css', import.meta.url),
  'utf8'
)

const engine = globalThis.OrcaCornerCharms

const UI_CONFIG_KEYS = [
  'cornerCharm',
  'cornerCharmStyle',
  'cornerCharmCorner',
  'cornerCharmSize',
  'cornerCharmOffsetX',
  'cornerCharmOffsetY',
  'cornerCharmSpeed',
  'cornerCharmAnimation',
  'cornerCharmTrigger',
  'cornerCharmTriggerBehavior',
  'cornerCharmMirrorLeft',
  'cornerCharmRespectReducedMotion'
]

function fullUiConfig(overrides = {}) {
  return {
    ...CORNER_CHARM_DEFAULTS,
    cornerCharm: true,
    ...overrides
  }
}

function tick(ms = 16) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitFor(predicate, label, timeout = 4000) {
  const started = Date.now()
  for (;;) {
    if (await predicate()) return
    if (Date.now() - started > timeout) throw new Error(`timed out waiting for ${label}`)
    await tick(20)
  }
}

/* -- config contract ------------------------------------------------------- */

test('config defaults, sanitizer bounds and enum fallbacks', () => {
  assert.equal(CORNER_CHARM_DEFAULTS.cornerCharm, false, 'new effect starts off')
  assert.equal(CORNER_CHARM_DEFAULTS.cornerCharmCorner, 'top-right')
  assert.equal(CORNER_CHARM_DEFAULTS.cornerCharmSize, 80)
  assert.equal(CORNER_CHARM_DEFAULTS.cornerCharmSpeed, 1)
  assert.equal(CORNER_CHARM_DEFAULTS.cornerCharmAnimation, 'auto')
  assert.equal(CORNER_CHARM_DEFAULTS.cornerCharmTrigger, 'always')
  assert.equal(CORNER_CHARM_DEFAULTS.cornerCharmTriggerBehavior, 'animate')
  assert.equal(CORNER_CHARM_DEFAULTS.cornerCharmMirrorLeft, true)
  assert.equal(CORNER_CHARM_DEFAULTS.cornerCharmRespectReducedMotion, true)
  assert.equal(CORNER_CHARM_STYLES.length, 6)
  assert.equal(CORNER_CHARM_CORNERS.length, 4)
  assert.equal(CORNER_CHARM_ANIMATIONS.length, 7)
  assert.equal(CORNER_CHARM_TRIGGERS.length, 7)
  assert.equal(CORNER_CHARM_BEHAVIORS.length, 2)

  const patch = sanitizeCornerCharmPatch({
    cornerCharm: true,
    cornerCharmStyle: 'moon',
    cornerCharmCorner: 'bottom-left',
    cornerCharmSize: 999,
    cornerCharmOffsetX: -500,
    cornerCharmOffsetY: 500,
    cornerCharmSpeed: 9,
    cornerCharmAnimation: 'wiggle',
    cornerCharmTrigger: 'working',
    cornerCharmTriggerBehavior: 'show',
    cornerCharmMirrorLeft: false,
    cornerCharmRespectReducedMotion: false
  })
  assert.deepEqual(patch, {
    cornerCharm: true,
    cornerCharmStyle: 'moon',
    cornerCharmCorner: 'bottom-left',
    cornerCharmSize: 160,
    cornerCharmOffsetX: -100,
    cornerCharmOffsetY: 100,
    cornerCharmSpeed: 3,
    cornerCharmAnimation: 'wiggle',
    cornerCharmTrigger: 'working',
    cornerCharmTriggerBehavior: 'show',
    cornerCharmMirrorLeft: false,
    cornerCharmRespectReducedMotion: false
  })

  const bad = sanitizeCornerCharmPatch({
    cornerCharmStyle: 'nope',
    cornerCharmCorner: 'middle',
    cornerCharmSize: 'huge',
    cornerCharmOffsetX: 'x',
    cornerCharmOffsetY: null,
    cornerCharmSpeed: -4,
    cornerCharmAnimation: 'spin',
    cornerCharmTrigger: 'magic',
    cornerCharmTriggerBehavior: 'fade',
    cornerCharmMirrorLeft: 'yes'
  })
  assert.equal(bad.cornerCharmStyle, CORNER_CHARM_DEFAULTS.cornerCharmStyle)
  assert.equal(bad.cornerCharmCorner, CORNER_CHARM_DEFAULTS.cornerCharmCorner)
  assert.equal(bad.cornerCharmSize, CORNER_CHARM_DEFAULTS.cornerCharmSize)
  assert.equal(bad.cornerCharmOffsetX, CORNER_CHARM_DEFAULTS.cornerCharmOffsetX)
  assert.equal(bad.cornerCharmOffsetY, CORNER_CHARM_DEFAULTS.cornerCharmOffsetY)
  assert.equal(bad.cornerCharmSpeed, 0.25)
  assert.equal(bad.cornerCharmAnimation, CORNER_CHARM_DEFAULTS.cornerCharmAnimation)
  assert.equal(bad.cornerCharmTrigger, CORNER_CHARM_DEFAULTS.cornerCharmTrigger)
  assert.equal(bad.cornerCharmTriggerBehavior, CORNER_CHARM_DEFAULTS.cornerCharmTriggerBehavior)
  assert.equal('cornerCharmMirrorLeft' in bad, false, 'non-boolean flag is ignored')
  assert.equal('cornerCharm' in cleanOnly(sanitizeCornerCharmPatch({ cornerCharmStyle: 'bell' })), false)
  assert.deepEqual(sanitizeCornerCharmPatch({ cornerCharmStyle: 'bell' }), { cornerCharmStyle: 'bell' })
})

function cleanOnly(value) {
  return value
}

test('readUiConfig and writeUiConfig persist and validate Corner Charms fields', () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-corner-charms-'))
  const env = { ORCA_USER_DATA_PATH: root }
  const dir = join(root, 'orca-fx')
  mkdirSync(dir, { recursive: true })
  try {
    writeFileSync(
      join(dir, 'ui-config.json'),
      JSON.stringify({
        version: 1,
        cornerCharm: true,
        cornerCharmStyle: 'pine',
        cornerCharmCorner: 'top-left',
        cornerCharmSize: 400,
        cornerCharmOffsetX: -999,
        cornerCharmOffsetY: 12,
        cornerCharmSpeed: 0.1,
        cornerCharmAnimation: 'bob',
        cornerCharmTrigger: 'send',
        cornerCharmTriggerBehavior: 'show',
        cornerCharmMirrorLeft: false,
        cornerCharmRespectReducedMotion: false
      })
    )
    const config = readUiConfig(env)
    assert.equal(config.cornerCharm, true)
    assert.equal(config.cornerCharmStyle, 'pine')
    assert.equal(config.cornerCharmCorner, 'top-left')
    assert.equal(config.cornerCharmSize, 160)
    assert.equal(config.cornerCharmOffsetX, -100)
    assert.equal(config.cornerCharmOffsetY, 12)
    assert.equal(config.cornerCharmSpeed, 0.25)
    assert.equal(config.cornerCharmAnimation, 'bob')
    assert.equal(config.cornerCharmTrigger, 'send')
    assert.equal(config.cornerCharmTriggerBehavior, 'show')
    assert.equal(config.cornerCharmMirrorLeft, false)
    assert.equal(config.cornerCharmRespectReducedMotion, false)

    // A partial patch merges only the named fields and keeps the rest.
    const merged = writeUiConfig(
      { cornerCharmStyle: 'moon', cornerCharmSpeed: 2.5, cornerCharmSize: 'bad' },
      env
    )
    assert.equal(merged.cornerCharmStyle, 'moon')
    assert.equal(merged.cornerCharmSpeed, 2.5)
    assert.equal(merged.cornerCharmSize, 80)
    assert.equal(merged.cornerCharmCorner, 'top-left')
    assert.equal(merged.cornerCharmTrigger, 'send')
    assert.equal(merged.cornerCharmAnimation, 'bob')

    // An old config without these keys still reads with defaults.
    writeFileSync(join(dir, 'ui-config.json'), JSON.stringify({ version: 1, compact: true }))
    const legacy = readUiConfig(env)
    assert.equal(legacy.cornerCharm, false)
    assert.equal(legacy.cornerCharmStyle, 'santa')
    assert.equal(legacy.cornerCharmSize, 80)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('worker and injector resolve the same six local WebP materials', () => {
  const assets = readCornerCharmAssets()
  const workerAssets = readWorkerAssets()
  assert.deepEqual(Object.keys(assets).sort(), [...CORNER_CHARM_STYLES].sort())
  for (const id of CORNER_CHARM_STYLES) {
    assert.match(assets[id], /^data:image\/webp;base64,[A-Za-z0-9+/=]+$/)
    assert.ok(assets[id].length > 20_000, `${id} has real bytes`)
    assert.equal(workerAssets[id], assets[id])
  }
  assert.equal(new Set(CORNER_CHARM_STYLES.map((id) => assets[id])).size, 6)
})

/* -- shared engine logic --------------------------------------------------- */

test('engine normalizes config and maps flat UI fields', () => {
  const normalized = engine.normalizeConfig({
    charm: 'nope',
    corner: 'x',
    size: 1000,
    speed: -1,
    offsetX: -999,
    offsetY: 500,
    trigger: 'x',
    animation: 'x',
    triggerBehavior: 'x'
  })
  assert.equal(normalized.charm, 'santa')
  assert.equal(normalized.corner, 'top-right')
  assert.equal(normalized.size, 160)
  assert.equal(normalized.speed, 0.25)
  assert.equal(normalized.offsetX, -100)
  assert.equal(normalized.offsetY, 100)
  assert.equal(normalized.trigger, 'always')
  assert.equal(normalized.animation, 'auto')
  assert.equal(normalized.triggerBehavior, 'animate')

  const mapped = engine.configFromUi(
    fullUiConfig({ cornerCharmStyle: 'seal', cornerCharmMirrorLeft: undefined })
  )
  assert.equal(mapped.enabled, true)
  assert.equal(mapped.charm, 'seal')
  const preview = engine.configFromUi({ cornerCharm: false, cornerCharmStyle: 'bell' }, { enabled: true })
  assert.equal(preview.enabled, true)
  assert.equal(preview.charm, 'bell')
  assert.equal(mapped.mirrorLeft, undefined, 'undefined mirrorLeft falls back to the default')
  assert.equal(engine.normalizeConfig(mapped).mirrorLeft, true)
})

test('all six charms and four corners resolve mirrored anchors', () => {
  for (const charm of Object.keys(engine.CHARMS)) {
    for (const corner of ['top-right', 'top-left', 'bottom-right', 'bottom-left']) {
      const config = engine.normalizeConfig({ charm, corner })
      const a = engine.resolveAnchor(config)
      assert.equal(a.mirror, corner.endsWith('left'))
      assert.equal(a.bottom, corner.startsWith('bottom'))
      assert.ok(a.x > 0 && a.x < 1)
      assert.ok(a.y >= 0 && a.y <= 1)
    }
    const right = engine.resolveAnchor(engine.normalizeConfig({ charm, corner: 'top-right' }))
    const left = engine.resolveAnchor(engine.normalizeConfig({ charm, corner: 'top-left' }))
    assert.ok(Math.abs(right.x + left.x - 1) < 1e-9)
    const unmirrored = engine.resolveAnchor(
      engine.normalizeConfig({ charm, corner: 'top-left', mirrorLeft: false })
    )
    assert.equal(unmirrored.mirror, false)
    assert.equal(unmirrored.x, right.x)
  }
})

test('trigger conditions, idle behaviors, static and reduced motion', () => {
  const fields = {
    always: null,
    focus: 'focused',
    typing: 'typing',
    'has-content': 'hasContent',
    hover: 'hovered',
    working: 'working',
    send: 'sending'
  }
  for (const [trigger, key] of Object.entries(fields)) {
    for (const triggerBehavior of ['animate', 'show']) {
      const config = engine.normalizeConfig({ trigger, triggerBehavior })
      const active = trigger === 'always'
      assert.deepEqual(engine.deriveState(config, {}), {
        active,
        show: triggerBehavior === 'animate' ? true : active,
        animate: triggerBehavior === 'animate' ? active : active
      })
      if (key) {
        const state = { [key]: true }
        assert.deepEqual(engine.deriveState(config, state), {
          active: true,
          show: true,
          animate: true
        })
        assert.equal(engine.deriveState(config, state, false).show, false)
        assert.equal(engine.deriveState(config, state, true, true).animate, false)
        if (triggerBehavior === 'show') {
          assert.equal(engine.deriveState(config, {}, true).show, false)
        }
      }
      assert.equal(engine.deriveState(config, {}, true, true).animate, false)
    }
  }
  assert.equal(engine.deriveState(engine.normalizeConfig({ enabled: false }), {}).show, false)
  assert.equal(
    engine.deriveState(engine.normalizeConfig({ animation: 'static' }), {}).animate,
    false
  )
  // Opting out of reduced motion lets the default motion run.
  assert.equal(
    engine.deriveState(
      engine.normalizeConfig({ respectReducedMotion: false }),
      {},
      true,
      true
    ).animate,
    true
  )
})

/* -- core DOM controller --------------------------------------------------- */

function stubWindow(window) {
  const queries = new Map()
  window.matchMedia = (query) => {
    if (queries.has(query)) return queries.get(query)
    const listeners = new Set()
    const media = {
      matches: false,
      media: query,
      addEventListener(_name, fn) {
        listeners.add(fn)
      },
      removeEventListener(_name, fn) {
        listeners.delete(fn)
      },
      addListener(fn) {
        listeners.add(fn)
      },
      removeListener(fn) {
        listeners.delete(fn)
      },
      __fire() {
        for (const fn of [...listeners]) fn()
      },
      __listeners: listeners
    }
    queries.set(query, media)
    return media
  }
}

function setRect(element, rect) {
  element.getBoundingClientRect = () => ({
    ...rect,
    x: rect.left,
    y: rect.top,
    toJSON() {
      return rect
    }
  })
}

function readyImage(overlay) {
  const img = overlay.querySelector('img')
  Object.defineProperty(img, 'complete', { configurable: true, value: true })
  Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 128 })
  Object.defineProperty(img, 'naturalHeight', { configurable: true, value: 96 })
  img.dispatchEvent(new overlay.ownerDocument.defaultView.Event('load'))
}

test('core mounts, positions, updates, stops cleanly and destroys in a real DOM', async (t) => {
  const dom = new JSDOM(
    '<!doctype html><html><body><div class="card" id="composer"><textarea id="input"></textarea></div></body></html>',
    { pretendToBeVisual: true, url: 'http://localhost/' }
  )
  t.after(() => dom.window.close())
  const { window } = dom
  const doc = window.document
  stubWindow(window)
  const composer = doc.getElementById('composer')
  const input = doc.getElementById('input')
  setRect(composer, { left: 100, top: 200, width: 500, height: 130, right: 600, bottom: 330 })

  const assets = {}
  for (const id of Object.keys(engine.CHARMS)) {
    assets[id] = `data:image/webp;base64,AAAA${id}`
  }
  const api = engine.mountCornerCharm(composer, { config: { size: 96 }, assetUrls: assets })
  try {
    readyImage(api.element)
    await tick(30)
    assert.equal(api.element.dataset.visible, 'true')
    assert.equal(api.element.dataset.running, 'true')
    assert.equal(api.element.style.getPropertyValue('--fx-size'), '96px')
    assert.equal(api.element.getAttribute('aria-hidden'), 'true')
    assert.equal(api.element.style.left, '600px')
    assert.equal(api.element.style.top, '200px')

    for (const charm of Object.keys(engine.CHARMS)) {
      api.update({ charm })
      readyImage(api.element)
      await tick(20)
      assert.equal(api.element.dataset.charm, charm)
      assert.equal(api.element.dataset.visible, 'true')
    }

    for (const corner of ['top-right', 'top-left', 'bottom-right', 'bottom-left']) {
      api.update({ corner, offsetX: 7, offsetY: -4, mirrorLeft: true })
      await tick(20)
      assert.equal(api.element.style.left, (corner.endsWith('left') ? 107 : 607) + 'px')
      assert.equal(api.element.style.top, (corner.startsWith('top') ? 196 : 326) + 'px')
      assert.equal(api.element.style.getPropertyValue('--fx-mirror'), corner.endsWith('left') ? '-1' : '1')
    }

    api.update({ charm: 'santa', size: 120, speed: 2 })
    await tick(20)
    assert.equal(api.element.style.getPropertyValue('--fx-duration'), (4.8 / 2) + 's')

    // Trigger states driven through core events.
    api.update({ trigger: 'focus', triggerBehavior: 'show' })
    await tick(20)
    assert.equal(api.element.dataset.visible, 'false')
    input.focus()
    await tick(20)
    assert.equal(api.element.dataset.visible, 'true')
    input.blur()
    await tick(30)
    assert.equal(api.element.dataset.visible, 'false')

    api.update({ trigger: 'hover', triggerBehavior: 'show' })
    composer.dispatchEvent(new window.Event('pointerenter'))
    await tick(20)
    assert.equal(api.element.dataset.visible, 'true')
    composer.dispatchEvent(new window.Event('pointerleave'))
    await tick(20)
    assert.equal(api.element.dataset.visible, 'false')

    api.update({ trigger: 'typing', triggerBehavior: 'show', typingDuration: 200, speed: 1 })
    input.value = 'hello'
    input.dispatchEvent(new window.Event('input', { bubbles: true }))
    await tick(20)
    assert.equal(api.element.dataset.visible, 'true')
    await tick(300)
    assert.equal(api.element.dataset.visible, 'false')

    api.update({ trigger: 'has-content', triggerBehavior: 'show' })
    await tick(20)
    assert.equal(api.element.dataset.visible, 'true')
    input.value = ''
    api.refresh()
    await tick(20)
    assert.equal(api.element.dataset.visible, 'false')

    api.update({ trigger: 'working', triggerBehavior: 'show' })
    api.setState({ working: true })
    await tick(20)
    assert.equal(api.element.dataset.visible, 'true')
    api.setState({ working: false })
    await tick(20)
    assert.equal(api.element.dataset.visible, 'false')

    api.update({ trigger: 'send', triggerBehavior: 'show', eventDuration: 500, speed: 2 })
    api.notifySend()
    await waitFor(() => api.element.dataset.visible === 'true', 'send visible')
    assert.equal(api.element.dataset.running, 'true')
    await waitFor(() => api.element.dataset.visible === 'false', 'send hidden')
    assert.equal(api.element.dataset.running, 'false')

    // Idle animation pauses but the charm stays; reduced motion pauses too.
    api.update({ trigger: 'working', triggerBehavior: 'animate', animation: 'auto' })
    await waitFor(() => api.element.dataset.visible === 'true', 'idle charm stays')
    assert.equal(api.element.dataset.running, 'false')
    api.setState({ working: true })
    await waitFor(() => api.element.dataset.running === 'true', 'working animation')
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    media.matches = true
    media.__fire()
    await waitFor(() => api.element.dataset.running === 'false', 'reduced motion pause')
    assert.equal(api.element.dataset.visible, 'true')
    api.update({ respectReducedMotion: false })
    await waitFor(() => api.element.dataset.running === 'true', 'reduced motion opt-out')

    // Image failure hides the overlay instead of painting a broken box.
    const img = api.element.querySelector('img')
    img.dispatchEvent(new window.Event('error'))
    await tick(20)
    assert.equal(api.element.dataset.visible, 'false')
    assert.equal(api.element.dataset.failed, 'true')
  } finally {
    api.destroy()
  }
  assert.equal(doc.querySelectorAll('.fx-corner-charm').length, 0)
  assert.equal(doc.querySelectorAll('img').length, 0)
  assert.equal(window.matchMedia('(prefers-reduced-motion: reduce)').__listeners.size, 0)
})

test('CSS keeps idle stopped, scoped and pointer-transparent', () => {
  assert.match(charmCss, /\.fx-corner-charm\s*\{[^}]*pointer-events:\s*none !important/s)
  assert.match(charmCss, /\.fx-corner-charm\[data-running="false"\] \.fx-corner-charm__motion\s*\{[^}]*animation:\s*none/s)
  assert.match(charmCss, /\.fx-corner-charm__image\s*\{[^}]*max-width:\s*var\(--fx-size/s)
  assert.ok(!charmCss.includes('background-image'), 'no background artwork')
  for (const selector of ['santa', 'bell', 'seal', 'pixelcat', 'moon', 'pine']) {
    assert.match(charmCss, new RegExp(`data-animation="${selector}"`))
  }
})

/* -- injected host runtime ------------------------------------------------- */

function createHostHarness(extraHtml = '') {
  const dom = new JSDOM(
    `<!doctype html><html><body>
      <div class="native-chat-composer-card" id="card">
        <div id="editor" data-native-chat-prompt-editor="true" contenteditable="true"></div>
        <button id="send" data-variant="composer-primary" data-size="icon-round">send</button>
      </div>
      <div id="transcript"><div data-native-chat-message-author="user">old</div></div>
      ${extraHtml}
    </body></html>`,
    { runScripts: 'outside-only', pretendToBeVisual: true, url: 'http://localhost/' }
  )
  const { window } = dom
  stubWindow(window)
  const doc = window.document
  const card = doc.getElementById('card')
  const editor = doc.getElementById('editor')
  setRect(card, { left: 120, top: 240, width: 520, height: 140, right: 640, bottom: 380 })
  setRect(doc.body, { left: 0, top: 0, width: 1280, height: 800, right: 1280, bottom: 800 })
  return { dom, window, doc, card, editor }
}

function applyConfig(harness, overrides = {}, live = {}) {
  const config = {
    ...fullUiConfig(),
    ...overrides
  }
  const source = buildCornerCharmsSource(config, live)
  harness.window.eval(source)
  return source
}

test('injected host mounts on real composer, updates without rebuilding and cleans up', async (t) => {
  const harness = createHostHarness()
  t.after(() => harness.dom.window.close())
  const { window, doc, card } = harness
  window.eval(buildCornerCharmsSource(fullUiConfig({ cornerCharmStyle: 'bell', cornerCharmSize: 96 }), {}))
  const overlays = () => doc.querySelectorAll('.fx-corner-charm')
  assert.equal(overlays().length, 1)
  const overlay = overlays()[0]
  assert.equal(overlay.dataset.charm, 'bell')
  assert.equal(overlay.style.getPropertyValue('--fx-size'), '96px')
  assert.match(overlay.querySelector('img').getAttribute('src'), /^data:image\/webp;base64,/)
  assert.ok(doc.getElementById('powertools-corner-charms-style'))
  assert.equal(overlay.getAttribute('aria-hidden'), 'true')
  // The decoration is portalled to body, never inside the editable content.
  assert.equal(card.contains(overlay), false)
  assert.equal(harness.editor.querySelector('.fx-corner-charm'), null)

  readyImage(overlay)
  await tick(40)
  assert.equal(overlay.dataset.visible, 'true')
  const frozen = overlay
  const img = overlay.querySelector('img')

  // Updating config reuses the same controller and overlay DOM.
  applyConfig(harness, { cornerCharmStyle: 'moon', cornerCharmSize: 120, cornerCharmCorner: 'bottom-left', cornerCharmSpeed: 2 })
  await tick(40)
  assert.equal(overlays().length, 1)
  assert.equal(overlays()[0], frozen)
  assert.equal(frozen.dataset.charm, 'moon')
  assert.equal(frozen.dataset.corner, 'bottom-left')
  assert.equal(frozen.querySelector('img'), img)
  assert.equal(frozen.style.getPropertyValue('--fx-size'), '120px')

  // Live update keeps working state in sync without recreating anything.
  applyConfig(harness, {
    cornerCharmTrigger: 'working',
    cornerCharmTriggerBehavior: 'show',
    cornerCharmStyle: 'pine'
  })
  readyImage(frozen)
  await tick(40)
  assert.equal(frozen.dataset.visible, 'false')
  window.eval(buildCornerCharmsLiveSource({ status: 'working', sessions: [] }, true))
  await tick(40)
  assert.equal(frozen.dataset.visible, 'true')
  window.eval(buildCornerCharmsLiveSource({ status: 'idle', sessions: [] }, true))
  await tick(40)
  assert.equal(frozen.dataset.visible, 'false')

  // The renderer's own working marker also drives the trigger.
  card.setAttribute('data-native-chat-working', 'true')
  await waitFor(() => frozen.dataset.visible === 'true', 'DOM working marker')
  card.setAttribute('data-native-chat-working', 'false')
  await waitFor(() => frozen.dataset.visible === 'false', 'DOM idle marker')

  // Removing the composer destroys its controller and overlay; a remount
  // creates a fresh controller on the new composer only.
  card.remove()
  await waitFor(() => overlays().length === 0, 'overlay destroyed on composer removal')
  const next = doc.createElement('div')
  next.className = 'native-chat-composer-card'
  next.innerHTML =
    '<div data-native-chat-prompt-editor="true" contenteditable="true"></div><button data-variant="composer-primary" data-size="icon-round">send</button>'
  doc.body.appendChild(next)
  setRect(next, { left: 60, top: 80, width: 400, height: 120, right: 460, bottom: 200 })
  await waitFor(() => overlays().length === 1, 'overlay remounted on new composer')
  assert.notEqual(overlays()[0], frozen)

  window.eval(buildCornerCharmsDisposeSource())
  assert.equal(overlays().length, 0)
  assert.equal(doc.getElementById('powertools-corner-charms-style'), null)
  assert.equal(window.__powertoolsCornerCharms, undefined)
  assert.equal(window.localStorage.getItem('powertools-corner-charms'), null)
})

test('send trigger confirms only a real send, ignoring Enter, Shift+Enter and IME', async (t) => {
  const harness = createHostHarness()
  t.after(() => harness.dom.window.close())
  const { window, doc, editor } = harness
  const sendButton = doc.getElementById('send')
  applyConfig(harness, {
    cornerCharmTrigger: 'send',
    cornerCharmTriggerBehavior: 'show',
    cornerCharmSpeed: 3
  })
  const overlay = doc.querySelector('.fx-corner-charm')
  readyImage(overlay)
  await tick(40)
  assert.equal(overlay.dataset.visible, 'false')

  const key = (init) => {
    const event = new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, ...init })
    if (init.isComposing !== undefined) {
      Object.defineProperty(event, 'isComposing', { value: init.isComposing })
    }
    editor.dispatchEvent(event)
  }

  // Enter without the composer clearing is just a newline/selection: no send.
  editor.textContent = 'line one'
  key({})
  await tick(800)
  assert.equal(overlay.dataset.visible, 'false')

  // Shift+Enter and IME composition are ignored outright.
  key({ shiftKey: true })
  key({ isComposing: true })
  key({ keyCode: 229 })
  await tick(120)
  assert.equal(overlay.dataset.visible, 'false')

  // A real send clears the editor -> notifySend fires.
  editor.textContent = 'hello world'
  key({})
  editor.textContent = ''
  await waitFor(() => overlay.dataset.visible === 'true', 'send trigger visible')
  assert.equal(overlay.dataset.running, 'true')
  await waitFor(() => overlay.dataset.visible === 'false', 'send trigger hidden')

  // Clicking the send button only confirms once a user message appears or
  // the editor clears; a user-message mutation is also accepted.
  editor.textContent = 'another message'
  sendButton.dispatchEvent(new window.MouseEvent('click', { bubbles: true, button: 0 }))
  await tick(250)
  assert.equal(overlay.dataset.visible, 'false', 'click alone is not a send')
  const message = doc.createElement('div')
  message.setAttribute('data-native-chat-message-author', 'user')
  message.textContent = 'another message'
  doc.getElementById('transcript').appendChild(message)
  await waitFor(() => overlay.dataset.visible === 'true', 'user message confirms send')
  await waitFor(() => overlay.dataset.visible === 'false', 'user message send hidden')

  // Stop buttons never count as send.
  editor.textContent = 'still here'
  const stop = doc.createElement('button')
  stop.setAttribute('data-variant', 'composer-primary')
  stop.setAttribute('data-size', 'icon-round')
  stop.setAttribute('data-native-chat-critical-action', 'stop')
  doc.getElementById('card').appendChild(stop)
  stop.dispatchEvent(new window.MouseEvent('click', { bubbles: true, button: 0 }))
  await tick(250)
  assert.equal(overlay.dataset.visible, 'false')
})

test('bootstrap and disposal source cleanup leave no orphaned payload', async (t) => {
  const harness = createHostHarness()
  t.after(() => harness.dom.window.close())
  const { window, doc } = harness
  applyConfig(harness, { cornerCharmStyle: 'seal' })
  assert.match(window.localStorage.getItem('powertools-corner-charms'), /"charm":"seal"/)
  const overlay = doc.querySelector('.fx-corner-charm')
  assert.ok(overlay)
  window.eval(buildCornerCharmsDisposeSource())
  assert.equal(doc.querySelectorAll('.fx-corner-charm').length, 0)
  assert.equal(window.localStorage.getItem('powertools-corner-charms'), null)
  // Bootstrap only mounts when a stored enabled config exists.
  window.eval(buildCornerCharmsBootstrapSource())
  assert.equal(doc.querySelectorAll('.fx-corner-charm').length, 0)
  window.localStorage.setItem(
    'powertools-corner-charms',
    JSON.stringify({ config: engine.normalizeConfig(engine.configFromUi(fullUiConfig({ cornerCharmStyle: 'seal' }))) })
  )
  window.eval(buildCornerCharmsBootstrapSource())
  assert.equal(doc.querySelectorAll('.fx-corner-charm').length, 1)
  assert.equal(doc.querySelector('.fx-corner-charm').dataset.charm, 'seal')
})

/* -- injector wiring ------------------------------------------------------- */

test('injector enables, updates and fully removes the module', () => {
  const base = {
    compact: false,
    userBubble: false,
    composerBeam: false,
    sendEffect: false,
    approvalEffect: 'off',
    statusEffect: 'off',
    sidebarBeam: false,
    composerSkin: false,
    appBackground: false,
    ambientFx: false,
    caretGlow: false,
    orbEnabled: false,
    metal: { enabled: false },
    customCss: '',
    cornerCharm: true,
    cornerCharmStyle: 'moon',
    cornerCharmCorner: 'top-left',
    cornerCharmSize: 112,
    cornerCharmSpeed: 2,
    cornerCharmTrigger: 'working',
    cornerCharmTriggerBehavior: 'show',
    cornerCharmAnimation: 'pulse',
    cornerCharmOffsetX: -4,
    cornerCharmOffsetY: 6,
    cornerCharmMirrorLeft: false,
    cornerCharmRespectReducedMotion: false
  }
  assert.equal(cornerCharmsEnabled(base), true)
  assert.equal(cornerCharmsEnabled({ ...base, cornerCharm: false }), false)
  assert.equal(cornerCharmsConfigFromUi(base).charm, 'moon')

  const enabled = buildSource(base, { status: 'working', sessions: [] })
  assert.match(enabled, /OrcaCornerCharms/)
  assert.match(enabled, /__powertoolsCornerCharms/)
  assert.match(enabled, /data:image\/webp;base64,/)
  assert.match(enabled, /powertools-corner-charms-style/)
  assert.match(enabled, /powertools-corner-charms/)

  const live = buildLiveUpdateSource(base, { status: 'working', sessions: [] })
  assert.match(live, /__powertoolsCornerCharms/)
  assert.match(live, /applyLive/)

  const off = buildSource({ ...base, cornerCharm: false })
  assert.match(off, /__powertoolsCornerCharms\?\.dispose\?\.\(\)/)
  assert.match(off, /powertools-corner-charms-style/)
  assert.match(off, /fx-corner-charm/)

  const disabledLive = buildLiveUpdateSource({ ...base, cornerCharm: false }, { status: 'idle' })
  assert.ok(!disabledLive.includes('applyLive'))
})

/* -- panel structure and i18n --------------------------------------------- */

function messages() {
  const start = html.indexOf('const MESSAGES = {')
  const end = html.indexOf('const RANGE_OPTIONS')
  assert.ok(start > 0 && end > start)
  const source = html.slice(start + 'const MESSAGES = '.length, end).trim()
  return new Function(`return (${source})`)()
}

function resetDefaults() {
  const start = html.indexOf('const RESET_DEFAULTS = {')
  const end = html.indexOf('const UI_CONFIG_KEYS')
  const source = html.slice(start + 'const RESET_DEFAULTS = '.length, end).trim()
  return new Function(`return (${source})`)()
}

test('panel exposes the card, inline detail, shared preview engine and complete i18n', () => {
  assert.match(html, /<link rel="stylesheet" href="corner-charms\.css"\s*\/>/)
  assert.match(html, /<script src="corner-charms\.js"><\/script>/)
  assert.match(html, /data-effect-card="cornerCharm"/)
  assert.match(html, /data-effect-toggle="cornerCharm"/)
  assert.match(html, /data-effect-detail="groupCornerCharm"/)
  assert.match(html, /id="groupCornerCharm"/)
  assert.match(html, /data-reset="cornerCharm"/)
  assert.match(html, /if \(target === 'groupCornerCharm'\) updateCornerCharmPreview/)
  assert.match(html, /function ensureCornerCharmPreview\(/)
  assert.match(html, /engine\.mountCornerCharm\(composer, \{/)
  assert.match(html, /cornerCharm\.assets/)
  for (const id of [
    'uiCornerCharm',
    'uiCornerCharmPreviewStage',
    'uiCornerCharmPreviewComposer',
    'uiCornerCharmPreviewInput',
    'uiCornerCharmStyles',
    'uiCornerCharmCorners',
    'uiCornerCharmSize',
    'uiCornerCharmSpeed',
    'uiCornerCharmOffsetX',
    'uiCornerCharmOffsetY',
    'uiCornerCharmAnimation',
    'uiCornerCharmTrigger',
    'uiCornerCharmTriggerBehavior',
    'uiCornerCharmMirrorLeft',
    'uiCornerCharmRespectReducedMotion',
    'uiCornerCharmPreviewWorking',
    'uiCornerCharmPreviewSend',
    'uiCornerCharmLive'
  ]) {
    assert.match(html, new RegExp(`id="${id}"`), `${id} exists`)
  }
  for (const key of UI_CONFIG_KEYS) {
    assert.match(html, new RegExp(`'${key}'`), `${key} is in UI_CONFIG_KEYS`)
    assert.ok(key in resetDefaults().cornerCharm, `${key} is in RESET_DEFAULTS.cornerCharm`)
  }
  const defaults = resetDefaults().cornerCharm
  for (const key of UI_CONFIG_KEYS) {
    assert.deepEqual(
      sanitizeCornerCharmPatch({ [key]: CORNER_CHARM_DEFAULTS[key] })[key],
      defaults[key],
      `${key} defaults match the worker`
    )
  }

  // Every cornerCharm* i18n key used by markup / scripts exists in both locales.
  const dict = messages()
  for (const locale of ['zh-CN', 'en']) {
    for (const key of [
      'cornerCharm',
      'effectCornerCharmDesc',
      'groupCornerCharmHint',
      'cornerCharmPreview',
      'cornerCharmPreviewWorking',
      'cornerCharmPreviewSend',
      'cornerCharmCornerTopLeft',
      'cornerCharmCornerTopRight',
      'cornerCharmCornerBottomLeft',
      'cornerCharmCornerBottomRight',
      'cornerCharmAnimationAuto',
      'cornerCharmAnimationStatic',
      'cornerCharmAnimationSwing',
      'cornerCharmAnimationBreathe',
      'cornerCharmAnimationBob',
      'cornerCharmAnimationWiggle',
      'cornerCharmAnimationPulse',
      'cornerCharmTriggerAlways',
      'cornerCharmTriggerFocus',
      'cornerCharmTriggerTyping',
      'cornerCharmTriggerContent',
      'cornerCharmTriggerHover',
      'cornerCharmTriggerWorking',
      'cornerCharmTriggerSend',
      'cornerCharmBehaviorAnimate',
      'cornerCharmBehaviorShow',
      'cornerCharmLiveAnimating',
      'cornerCharmLiveStatic',
      'cornerCharmLiveHidden',
      'cornerCharmPreviewOnly',
      'cornerCharmUnavailable'
    ]) {
      assert.equal(typeof dict[locale][key], 'string', `${locale}.${key}`)
      assert.ok(dict[locale][key].length > 0, `${locale}.${key} is not empty`)
    }
  }

  assert.match(css, /\.corner-charm-preview__stage\s*\{/)
  assert.match(css, /\.corner-charm-preview__composer\s*\{/)
  assert.match(css, /\.corner-charm-choice\s*\{/)
  assert.match(css, /\.corner-charm-corner\s*\{/)
  assert.match(css, /#groupCornerCharm:has\(\.group-toggle input:not\(:checked\)\) \.group-options/)
})
