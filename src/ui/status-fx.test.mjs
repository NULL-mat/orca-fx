// Status Signal FX: engine vocabulary, real-data plumbing and teardown.
//
// The renderer is a classic script; jsdom evaluates the same source the
// injector embeds. Canvas 2D is stubbed because jsdom has no rasteriser — the
// assertions are about scheduling, state history, activity normalisation and
// lifecycle, not about pixels.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import {
  STATUS_FX_MOTIFS as TS_MOTIFS,
  STATUS_FX_POSITIONS as TS_POSITIONS,
  STATUS_FX_STATES as TS_STATES,
  STATUS_FX_STATE_INFO as TS_STATE_INFO,
  STATUS_FX_STYLES as TS_STYLES,
  mapRawStatus,
  resolveStatusFxSettings,
  sanitizeStatusFxMapping
} from './status-fx.ts'
import {
  STATUS_FX_MOTIFS as NODE_MOTIFS,
  STATUS_FX_POSITIONS as NODE_POSITIONS,
  STATUS_FX_STATES as NODE_STATES,
  STATUS_FX_STYLES as NODE_STYLES,
  statusFxSettings
} from '../../tools/status-fx-options.mjs'
import {
  buildStatusFxDisposeSource,
  buildStatusFxSource
} from '../../tools/status-fx-runtime.mjs'

const engineSource = readFileSync(
  new URL('../../panels/dashboard/status-fx.js', import.meta.url),
  'utf8'
)

function canvasStub() {
  const gradient = { addColorStop() {} }
  return {
    save() {},
    restore() {},
    beginPath() {},
    rect() {},
    clip() {},
    fillRect() {},
    arc() {},
    fill() {},
    stroke() {},
    moveTo() {},
    lineTo() {},
    setTransform() {},
    clearRect() {},
    createLinearGradient() {
      return gradient
    },
    createRadialGradient() {
      return gradient
    }
  }
}

/** Records the clip region and fills so geometry can be asserted. */
function recordingCanvas() {
  const gradient = { addColorStop() {} }
  const ops = []
  return {
    ops,
    save() {},
    restore() {},
    beginPath() {},
    clip() {},
    rect(x, y, w, h) {
      ops.push(['rect', x, y, w, h])
    },
    fillRect(x, y, w, h) {
      ops.push(['fill', x, y, w, h])
    },
    arc(x, y, r) {
      ops.push(['arc', x, y, r])
    },
    fill() {},
    stroke() {},
    moveTo() {},
    lineTo() {},
    setTransform() {},
    clearRect() {},
    createLinearGradient() {
      return gradient
    },
    createRadialGradient() {
      return gradient
    },
    set fillStyle(value) {},
    set strokeStyle(value) {},
    set lineWidth(value) {},
    set lineCap(value) {},
    set globalCompositeOperation(value) {}
  }
}

function makeDom(html = '<!doctype html><html><body></body></html>', ctx = canvasStub()) {
  const dom = new JSDOM(html, { pretendToBeVisual: true, runScripts: 'outside-only' })
  const { window } = dom
  window.matchMedia = () => ({
    matches: false,
    media: '',
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {}
  })
  window.HTMLCanvasElement.prototype.getContext = function getContext() {
    return ctx
  }
  Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true })
  window.eval(engineSource)
  return { dom, window, ctx }
}

function hostFor(window, width = 320, height = 28) {
  const host = window.document.createElement('div')
  window.document.body.append(host)
  Object.defineProperty(host, 'clientWidth', { value: width, configurable: true })
  Object.defineProperty(host, 'clientHeight', { value: height, configurable: true })
  host.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    width,
    height
  })
  return host
}

test('the engine, the TS model and the Node runtime share one vocabulary', () => {
  const { dom, window } = makeDom()
  try {
    const engine = window.OrcaStatusFX
    assert.deepEqual([...engine.motifs], [...TS_MOTIFS])
    assert.deepEqual([...engine.motifs], [...NODE_MOTIFS])
    assert.deepEqual([...engine.positions], [...TS_POSITIONS])
    assert.deepEqual([...engine.positions], [...NODE_POSITIONS])
    assert.deepEqual(Object.keys(engine.states), [...TS_STATES])
    assert.deepEqual(Object.keys(engine.states), [...NODE_STATES])
    assert.deepEqual(engine.motifs.length, 12)
    assert.deepEqual([...TS_STYLES], [...NODE_STYLES])
    for (const state of TS_STATES) {
      assert.equal(engine.states[state].color, TS_STATE_INFO[state].color)
      assert.equal(engine.states[state].style, TS_STATE_INFO[state].style)
    }
    for (const style of TS_STYLES) {
      assert.ok(engine.styles[style], `engine styles ${style}`)
    }
  } finally {
    dom.window.close()
  }
})

test('the twelve motifs resolve independently in uniform and per-state modes', () => {
  const { dom, window } = makeDom()
  try {
    const engine = window.OrcaStatusFX
    for (const motif of engine.motifs) {
      const uniform = engine.normalize({ mode: 'uniform', style: motif, state: 'working' })
      assert.equal(engine.resolve(uniform).style, motif)
    }
    const mapping = {}
    for (const motif of engine.motifs) mapping.working = motif
    for (const motif of engine.motifs) {
      const perState = engine.normalize({ mode: 'perState', state: 'working', mapping: { working: motif } })
      assert.equal(engine.resolve(perState).style, motif)
    }
    // A per-state colour wins over the state default; a global colour wins
    // over both.
    const colored = engine.normalize({
      mode: 'perState',
      state: 'working',
      mapping: { working: { style: 'comet', color: '#112233' } }
    })
    assert.equal(engine.resolve(colored).color, '#112233')
    const override = engine.normalize({
      mode: 'perState',
      state: 'working',
      color: '#abcdef',
      mapping: { working: { style: 'comet', color: '#112233' } }
    })
    assert.equal(engine.resolve(override).color, '#abcdef')
    // Uniform mode ignores the mapping style but keeps the real state colour.
    const uniform = engine.normalize({ mode: 'uniform', style: 'fiber', state: 'failed' })
    assert.equal(engine.resolve(uniform).style, 'fiber')
    assert.equal(engine.resolve(uniform).color, '#f07880')
  } finally {
    dom.window.close()
  }
})

test('state history keeps real timestamps, caps at 500 and ignores stale events', () => {
  const { dom, window } = makeDom()
  try {
    const fx = window.OrcaStatusFX.mount(hostFor(window), { state: 'working' })
    const base = Date.now() + 1
    assert.equal(fx.setState('tool', base + 1000), true)
    assert.equal(fx.setState('tool', base + 1200), false)
    let history = Array.from(fx.getHistory())
    assert.equal(history.length, 2)
    assert.deepEqual({ ...history.at(-1) }, { state: 'tool', at: base + 1200 })
    assert.equal(fx.setState('working', base + 900), false, 'older event rejected')
    for (let index = 0; index < 520; index += 1) {
      fx.setState(index % 2 ? 'working' : 'failed', base + 2000 + index * 10)
    }
    history = Array.from(fx.getHistory())
    assert.equal(history.length, 500)
    assert.equal(history.at(-1).at, base + 2000 + 519 * 10)
    fx.clearHistory()
    fx.setHistory([
      { state: 'idle', at: 10 },
      { state: 'completed', at: 20 },
      { state: 'completed', at: 20 },
      { state: 'bogus', at: 30 }
    ])
    history = Array.from(fx.getHistory())
    assert.equal(history[0].state, 'idle')
    assert.equal(history.filter((item) => item.at === 20).length, 1)
    fx.destroy()
  } finally {
    dom.window.close()
  }
})

test('pushActivity normalises real samples and rejects non-finite input', () => {
  const { dom, window } = makeDom()
  try {
    const fx = window.OrcaStatusFX.mount(hostFor(window), {})
    fx.pushActivity(0.2)
    fx.pushActivity(-1)
    fx.pushActivity(5)
    fx.pushActivity(Number.NaN)
    fx.pushActivity('0.5')
    assert.deepEqual(Array.from(fx.getActivity()), [0.2, 0, 1])
    fx.setActivitySamples([0, 0.4, Number.NaN, 9, undefined])
    assert.deepEqual(Array.from(fx.getActivity()), [0, 0.4, 1])
    fx.destroy()
  } finally {
    dom.window.close()
  }
})

test('multiple instances share the loop, pause while hidden and clean up', () => {
  const { dom, window } = makeDom()
  try {
    const first = window.OrcaStatusFX.mount(hostFor(window), { state: 'working' })
    const second = window.OrcaStatusFX.mount(hostFor(window), { state: 'tool' })
    assert.notEqual(first, second)
    first._tick(1000)
    assert.ok(first.stats().drawn >= 1)
    const before = first.stats().drawn
    Object.defineProperty(window.document, 'hidden', { value: true, configurable: true })
    first._tick(1100)
    assert.equal(first.stats().drawn, before, 'hidden document skips drawing')
    Object.defineProperty(window.document, 'hidden', { value: false, configurable: true })
    first._tick(1200)
    assert.ok(first.stats().drawn > before, 'visible document resumes')

    const host = first.stats().visible
    assert.equal(typeof host, 'boolean')
    const firstCanvas = window.document.querySelectorAll('.orca-status-signal-layer')
    assert.equal(firstCanvas.length, 2)
    first.destroy()
    second.destroy()
    assert.equal(window.document.querySelectorAll('.orca-status-signal-layer').length, 0)
    // Destroying twice is a no-op.
    first.destroy()
  } finally {
    dom.window.close()
  }
})

test('reduced motion keeps a static frame and reports the flag', () => {
  const { dom, window } = makeDom()
  try {
    window.matchMedia = () => ({
      matches: true,
      media: '(prefers-reduced-motion: reduce)',
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {}
    })
    const host = hostFor(window)
    const fx = window.OrcaStatusFX.mount(host, { state: 'working' })
    assert.equal(fx.stats().reduced, true)
    fx._tick(1000)
    assert.ok(fx.stats().drawn >= 1, 'a static frame is still painted')
    fx.destroy()
  } finally {
    dom.window.close()
  }
})

test('band geometry follows the reference renderer', () => {
  const ctx = recordingCanvas()
  const { dom, window } = makeDom(undefined, ctx)
  const fx = window.OrcaStatusFX.mount(hostFor(window, 320, 48), {
    mode: 'uniform',
    style: 'fiber',
    state: 'working',
    position: 'top',
    thickness: 4,
    preview: true,
    animated: false
  })
  const firstClip = () => ctx.ops.find((op) => op[0] === 'rect')
  const tick = (ms) => {
    ctx.ops.length = 0
    fx._tick(ms)
    return firstClip()
  }
  try {
    // A short motif owns an 8px band, so a 4px beam sits on the top edge
    // (mid 4), not in the middle of the host.
    assert.deepEqual(tick(1000), ['rect', 5, 0, 310, 8])
    assert.ok(
      ctx.ops.some((op) => op[0] === 'fill' && op[1] === 5 && op[2] === 3.5 && op[4] === 1),
      'baseline row is drawn at mid 4'
    )
    fx.update({ position: 'bottom' })
    assert.deepEqual(tick(2000), ['rect', 5, 40, 310, 8])
    // The local slot is the reference 110px strip on the top edge.
    fx.update({ position: 'local' })
    assert.deepEqual(tick(3000), ['rect', 6, 0, 110, 8])
    // A measured host rect only narrows and offsets that slot; it never moves
    // it to the vertical middle or grows past the reference width.
    fx.setLocalRect({ x: 0, y: 9, w: 200, h: 20 })
    assert.deepEqual(tick(4000), ['rect', 6, 0, 110, 8])
    // wave/dots use their own 100px (max) centred strip; the band still comes
    // from the configured style, exactly like the reference renderer.
    fx.update({ position: 'wave' })
    assert.deepEqual(tick(5000), ['rect', 115.19999999999999, 20, 89.60000000000001, 8])
    fx.destroy()

    const short = window.OrcaStatusFX.mount(hostFor(window, 200, 24), {
      mode: 'uniform',
      style: 'pulse',
      state: 'working',
      position: 'bottom',
      thickness: 4,
      preview: true,
      animated: false
    })
    ctx.ops.length = 0
    short._tick(6000)
    assert.deepEqual(firstClip(), ['rect', 5, 16, 190, 8])
    short.destroy()
  } finally {
    dom.window.close()
  }
})

test('the runtime mounts the status bar and one real track per session surface', () => {
  const dom = new JSDOM(
    '<!doctype html><html><body><div data-orca-status-bar="true"><div data-usage-area="true"></div></div></body></html>',
    { pretendToBeVisual: true, runScripts: 'outside-only' }
  )
  const { window } = dom
  try {
    window.matchMedia = () => ({
    matches: false,
    media: '',
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {}
  })
  const ctx = canvasStub()
  window.HTMLCanvasElement.prototype.getContext = () => ctx
  Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true })
  const doc = window.document
  const bar = doc.querySelector('[data-orca-status-bar]')
  const usage = doc.querySelector('[data-usage-area]')
  for (const node of [bar, usage]) {
    Object.defineProperty(node, 'clientWidth', { value: 500, configurable: true })
    Object.defineProperty(node, 'clientHeight', { value: 24, configurable: true })
    node.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      right: 500,
      bottom: 24,
      width: 500,
      height: 24
    })
  }

  const tabs = []
  for (const [id, state] of [
    ['session-a', 'working'],
    ['session-c', 'waiting']
  ]) {
    const tab = doc.createElement('div')
    tab.setAttribute('data-testid', 'sortable-tab')
    tab.setAttribute('data-tab-id', `structured-agent-session-${id}`)
    tab.setAttribute('data-agent-activity-status', state)
    tab.setAttribute('data-active', id === 'session-a' ? 'true' : 'false')
    Object.defineProperty(tab, 'clientWidth', { value: 180, configurable: true })
    Object.defineProperty(tab, 'clientHeight', { value: 26, configurable: true })
    tab.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      right: 180,
      bottom: 26,
      width: 180,
      height: 26
    })
    doc.body.append(tab)
    tabs.push(tab)
  }

  const settings = statusFxSettings({
    statusEffect: 'particle',
    statusFxMode: 'perState',
    statusFxMapping: { working: { style: 'aurora' } },
    statusFxPosition: 'both',
    sidebarBeam: true,
    sidebarStyle: 'particle',
    sidebarPosition: 'both'
  })
  const live = {
    status: 'working',
    statusAt: 5000,
    sessions: [
      { sessionId: 'session-a', state: 'working', at: 5000 },
      { sessionId: 'session-b', state: 'waiting', at: 4000 }
    ],
    history: [
      { state: 'working', at: 5000 },
      { state: 'waiting', at: 4000 }
    ],
    activity: [0.1, 0.4, 0.9]
  }
  window.eval(buildStatusFxSource(settings, live))
  const runtime = window.__powertoolsStatusFx
  assert.ok(runtime)
  const diagnostics = runtime.diagnostics()
  assert.equal(diagnostics.sidebar.surfaces, 2)
  assert.equal(diagnostics.status.state, 'working')
  assert.equal(diagnostics.status.style, 'aurora')
  assert.equal(doc.documentElement.dataset.powertoolsStatusFxCanvas, 'on')
  assert.equal(doc.documentElement.dataset.powertoolsSidebarCanvas, 'on')
  assert.equal(doc.querySelectorAll('.orca-status-signal-layer').length, 3)

  // The sidebar keeps its own style even in per-state mode: the mapping only
  // drives the status bar, so the sidebar group's style control always works.
  assert.deepEqual(
    Array.from(runtime.diagnostics().sidebar.states.map((item) => item.style)),
    ['particle', 'particle']
  )

  // A real attribute change is picked up by sync(); only the known state string
  // is used and the per-session time comes from the live session row.
  tabs[1].setAttribute('data-agent-activity-status', 'failed')
  runtime.sync()
  const states = Array.from(
    runtime.diagnostics().sidebar.states.map((item) => item.state)
  ).sort()
  assert.deepEqual(states, ['failed', 'working'])

  window.eval(buildStatusFxDisposeSource())
  assert.equal(window.__powertoolsStatusFx, undefined)
  assert.equal(doc.querySelectorAll('.orca-status-signal-layer').length, 0)
  assert.equal(doc.documentElement.dataset.powertoolsStatusFxCanvas, undefined)
  assert.equal(doc.documentElement.dataset.powertoolsSidebarCanvas, undefined)
  } finally {
    try {
      window.__powertoolsStatusFx?.dispose?.()
    } catch {}
    try {
      dom.window.close()
    } catch {}
  }
})

test('legacy status and sidebar values migrate without losing a user style', () => {
  assert.deepEqual(sanitizeStatusFxMapping(null).working, { style: 'particle' })
  assert.equal(resolveStatusFxSettings({ statusEffect: 'sweep' }).style, 'fiber')
  assert.equal(resolveStatusFxSettings({ statusEffect: 'glow' }).style, 'soft')
  assert.equal(resolveStatusFxSettings({ statusEffect: 'off' }).enabled, false)
  const node = statusFxSettings({ statusEffect: 'sweep', sidebarStyle: 'pulse-inner' })
  assert.equal(node.effect, 'fiber')
  assert.equal(node.sidebarStyle, 'pulse')
  assert.equal(mapRawStatus('permission'), 'approval')
  assert.equal(mapRawStatus('monitor'), 'idle', 'unknown states are not guessed')
  assert.equal(mapRawStatus('done'), 'completed')
  assert.equal(mapRawStatus('unread'), 'completed')
})
