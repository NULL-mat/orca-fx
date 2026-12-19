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
    const mountAt = Date.now() - 60000
    const terminal = window.OrcaStatusFX.mount(hostFor(window), {
      state: 'completed',
      at: mountAt
    })
    assert.equal(terminal.getHistory().at(-1).at, mountAt, 'mount keeps the real event time')
    terminal.destroy()
    const base = Date.now() + 1
    assert.equal(fx.setState('waiting', base + 1000), true)
    assert.equal(fx.setState('waiting', base + 1200), false)
    let history = Array.from(fx.getHistory())
    assert.equal(history.length, 2)
    assert.deepEqual({ ...history.at(-1) }, { state: 'waiting', at: base + 1200 })
    assert.equal(fx.setState('waiting', base + 1100), false, 'older same-state report does not rewind')
    history = Array.from(fx.getHistory())
    assert.deepEqual({ ...history.at(-1) }, { state: 'waiting', at: base + 1200 })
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
    const second = window.OrcaStatusFX.mount(hostFor(window), { state: 'waiting' })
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

test('the runtime paints session tracks and leaves the bottom status bar untouched', () => {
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
  assert.equal(diagnostics.status, null)
  assert.ok(diagnostics.sidebar.activity >= 6, 'measured activity reaches every canvas')
  assert.ok(diagnostics.sidebar.history >= 4, 'real transitions reach every canvas')
  assert.ok(
    diagnostics.sidebar.states.every((item) => item.energy > 0),
    'activity energy is computed per canvas'
  )
  assert.equal(doc.documentElement.dataset.powertoolsStatusFxCanvas, undefined)
  assert.equal(doc.documentElement.dataset.powertoolsSidebarCanvas, 'on')
  assert.equal(doc.querySelectorAll('.orca-status-signal-layer').length, 2)
  assert.equal(
    doc.querySelector('[data-orca-status-bar]').querySelector('.orca-status-signal-layer'),
    null,
    'the bottom status bar stays free of the effect canvas'
  )

  // Session tracks consume the same per-state mapping as the status bar;
  // the legacy sidebarStyle override no longer masks the working aurora.
  assert.deepEqual(
    Array.from(runtime.diagnostics().sidebar.states.map((item) => item.style)),
    ['aurora', 'pixel']
  )

  // A real attribute change is picked up by sync(); only the known state string
  // is used and the per-session time comes from the live session row.
  tabs[1].setAttribute('data-agent-activity-status', 'failed')
  runtime.sync()
  const states = Array.from(
    runtime.diagnostics().sidebar.states.map((item) => item.state)
  ).sort()
  assert.deepEqual(states, ['failed', 'working'])

  // Switching off the status bar hint clears every session track as well.
  runtime.apply(statusFxSettings({ statusEffect: 'off', sidebarBeam: true }), live)
  assert.equal(runtime.diagnostics().sidebar.surfaces, 0)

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

test('worktree cards paint their own session state and drop stale tracks', () => {
  const dom = new JSDOM(
    `<!doctype html><html><body>
      <div data-testid="sortable-tab" data-active="true" data-agent-activity-status="done" data-tab-id="structured-agent-session-a"></div>
      <div data-worktree-card-surface="true" data-worktree-card-active="primary" data-worktree-card-slot="time"></div>
      <div data-worktree-card-surface="true">
        <span data-worktree-card-slot="working"></span>
        <span data-agent-spinner="true"></span>
        <span data-agent-mark-badge="working"></span>
      </div>
      <div data-worktree-card-surface="true">
        <span data-worktree-card-slot="needs"></span>
        <span data-agent-mark-badge="needs"></span>
      </div>
    </body></html>`,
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
    window.HTMLCanvasElement.prototype.getContext = () => canvasStub()
    Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true })
    const doc = window.document
    for (const node of doc.querySelectorAll('[data-testid="sortable-tab"], [data-worktree-card-surface]')) {
      Object.defineProperty(node, 'clientWidth', { value: 220, configurable: true })
      Object.defineProperty(node, 'clientHeight', { value: 40, configurable: true })
      node.getBoundingClientRect = () => ({
        left: 0,
        top: 0,
        right: 220,
        bottom: 40,
        width: 220,
        height: 40
      })
    }
    const settings = statusFxSettings({
      statusFxMode: 'perState',
      statusFxMapping: {
        working: { style: 'fiber' },
        approval: { style: 'gather' },
        completed: { style: 'particle' },
        idle: { style: 'soft' }
      },
      sidebarBeam: true
    })
    window.eval(
      buildStatusFxSource(settings, { status: null, sessions: [], history: [], activity: [] })
    )
    const runtime = window.__powertoolsStatusFx
    const tab = doc.querySelector('[data-testid="sortable-tab"]')
    const activeCard = doc.querySelector('[data-worktree-card-active]')
    const workingCard = doc
      .querySelector('[data-worktree-card-slot="working"]')
      .closest('[data-worktree-card-surface]')
    const needsCard = doc
      .querySelector('[data-worktree-card-slot="needs"]')
      .closest('[data-worktree-card-surface]')

    const states = () =>
      Array.from(
        runtime.diagnostics().sidebar.states.map((item) => `${item.state}/${item.style}`)
      ).sort()
    assert.equal(runtime.diagnostics().sidebar.surfaces, 4)
    assert.deepEqual(states(), [
      'approval/gather',
      'completed/particle',
      'idle/soft',
      'working/fiber'
    ])

    // The card's own slot decides, not another card or the focused tab. Orca's
    // unread result is only exposed as an sr-only title prefix.
    workingCard.querySelector('[data-worktree-card-slot]').setAttribute('data-worktree-card-slot', 'time')
    workingCard.querySelector('[data-agent-mark-badge]').remove()
    workingCard.querySelector('[data-agent-spinner]').remove()
    const unread = doc.createElement('span')
    unread.className = 'sr-only'
    unread.textContent = '未读：'
    workingCard.querySelector('[data-worktree-card-slot]').before(unread)
    runtime.sync()
    assert.deepEqual(states(), [
      'approval/gather',
      'completed/particle',
      'completed/particle',
      'idle/soft'
    ])

    // A connected card that stops being active must lose its canvas.
    activeCard.removeAttribute('data-worktree-card-active')
    runtime.sync()
    assert.equal(runtime.diagnostics().sidebar.surfaces, 3)
    assert.equal(activeCard.querySelector('.orca-status-signal-layer'), null)
    assert.equal(doc.querySelectorAll('.orca-status-signal-layer').length, 3)

    // A quiet background card is not a session surface.
    needsCard.querySelector('[data-agent-mark-badge]').remove()
    needsCard
      .querySelector('[data-worktree-card-slot]')
      .setAttribute('data-worktree-card-slot', 'time')
    runtime.sync()
    assert.equal(runtime.diagnostics().sidebar.surfaces, 2)
    assert.equal(doc.querySelectorAll('.orca-status-signal-layer').length, 2)
    assert.equal(tab.querySelector('.orca-status-signal-layer')?.tagName, 'CANVAS')

    window.eval(buildStatusFxDisposeSource())
  } finally {
    try {
      window.__powertoolsStatusFx?.dispose?.()
    } catch {}
    try {
      dom.window.close()
    } catch {}
  }
})

test('the bottom status bar stays untouched while session tracks follow real state', () => {
  const dom = new JSDOM(
    '<!doctype html><html><body><div data-orca-status-bar="true"><div data-usage-area="true"></div></div><div data-testid="sortable-tab" data-active="true" data-agent-activity-status="done" data-tab-id="structured-agent-session-a"></div></body></html>',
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
    for (const node of [doc.querySelector('[data-orca-status-bar]'), doc.querySelector('[data-usage-area]'), doc.querySelector('[data-testid="sortable-tab"]')]) {
      node.getBoundingClientRect = () => ({
        left: 0,
        top: 0,
        right: 500,
        bottom: 24,
        width: 500,
        height: 24
      })
    }
    const tab = doc.querySelector('[data-testid="sortable-tab"]')
    Object.defineProperty(tab, 'clientWidth', { value: 500, configurable: true })
    Object.defineProperty(tab, 'clientHeight', { value: 24, configurable: true })
    const settings = statusFxSettings({
      statusFxMode: 'perState',
      statusFxMapping: { completed: { style: 'soft' } },
      sidebarBeam: true
    })
    const live = {
      status: 'working',
      statusAt: 5000,
      sessions: [{ sessionId: 'a', state: 'done', at: 5000 }],
      history: [
        { state: 'working', at: 1000 },
        { state: 'working', at: 2000 },
        { state: 'completed', at: 3000 },
        { state: 'completed', at: 4000 }
      ],
      activity: [0]
    }
    window.eval(buildStatusFxSource(settings, live))
    const runtime = window.__powertoolsStatusFx
    const diagnostics = runtime.diagnostics()
    assert.equal(diagnostics.status, null)
    assert.equal(diagnostics.liveHistory, 2)
    assert.equal(diagnostics.sidebar.surfaces, 1)
    assert.equal(diagnostics.sidebar.states[0].state, 'completed')
    assert.equal(diagnostics.sidebar.states[0].style, 'soft')
    assert.equal(
      doc.querySelector('[data-orca-status-bar]').querySelector('.orca-status-signal-layer'),
      null
    )

    // Without any live status, the tab still carries its own real state; the
    // bottom bar still gets no canvas.
    runtime.apply(settings, { ...live, status: null, statusAt: null })
    assert.equal(runtime.diagnostics().sidebar.states[0].state, 'completed')
    doc.querySelector('[data-testid="sortable-tab"]').remove()
    runtime.sync()
    assert.equal(runtime.diagnostics().sidebar.surfaces, 0)
    assert.equal(
      doc.querySelector('[data-orca-status-bar]').querySelector('.orca-status-signal-layer'),
      null
    )

    window.eval(buildStatusFxDisposeSource())
  } finally {
    try {
      window.__powertoolsStatusFx?.dispose?.()
    } catch {}
    try {
      dom.window.close()
    } catch {}
  }
})

test('a selected motif paints its own geometry in terminal and idle states', () => {
  const ctx = recordingCanvas()
  const { dom, window } = makeDom(undefined, ctx)
  try {
    for (const state of ['completed', 'failed', 'idle']) {
      const fx = window.OrcaStatusFX.mount(hostFor(window, 320, 28), {
        mode: 'uniform',
        style: 'particle',
        state,
        position: 'top',
        thickness: 4,
        preview: false,
        animated: false
      })
      ctx.ops.length = 0
      fx._tick(1000)
      assert.ok(
        ctx.ops.some((op) => op[0] === 'arc'),
        `${state} uses the selected particle motif`
      )
      assert.equal(fx.stats().style, 'particle')
      fx.destroy()
    }
  } finally {
    dom.window.close()
  }
})

test('animated motifs keep drawing in terminal states and frame pacing holds a steady rate', () => {
  const ctx = recordingCanvas()
  const { dom, window } = makeDom(undefined, ctx)
  try {
    const old = Date.now() - 5000
    const particle = window.OrcaStatusFX.mount(hostFor(window), {
      mode: 'uniform',
      style: 'particle',
      state: 'completed',
      at: old,
      position: 'top',
      preview: false,
      animated: true
    })
    particle._tick(1000)
    particle._tick(2000)
    assert.equal(particle.stats().drawn, 2, 'animated completed motif is not frozen')
    particle.destroy()

    const staticFx = window.OrcaStatusFX.mount(hostFor(window), {
      mode: 'uniform',
      style: 'static',
      state: 'failed',
      at: old,
      position: 'top',
      preview: false,
      animated: true
    })
    staticFx._tick(1000)
    staticFx._tick(2000)
    assert.equal(staticFx.stats().drawn, 1, 'static motif settles after its sweep')
    staticFx.destroy()

    const paced = window.OrcaStatusFX.mount(hostFor(window), {
      mode: 'uniform',
      style: 'fiber',
      state: 'working',
      position: 'top',
      preview: true,
      animated: true,
      fps: 45
    })
    for (let i = 0; i < 60; i += 1) paced._tick(1000 + (i * 1000) / 60)
    const drawn = paced.stats().drawn
    assert.ok(drawn >= 43 && drawn <= 47, `45fps over 60Hz frames draws ~45 (got ${drawn})`)
    paced.destroy()
  } finally {
    dom.window.close()
  }
})

test('activity samples accelerate motion and history feeds the history motif', () => {
  const ctx = recordingCanvas()
  const { dom, window } = makeDom(undefined, ctx)
  try {
    const base = {
      mode: 'uniform',
      style: 'fiber',
      state: 'working',
      position: 'top',
      preview: true,
      animated: true,
      activityDynamic: true
    }
    const calm = window.OrcaStatusFX.mount(hostFor(window), base)
    calm.setActivitySamples([0, 0, 0])
    calm._tick(1000)
    calm._tick(1100)
    const busy = window.OrcaStatusFX.mount(hostFor(window), base)
    busy.setActivitySamples([1, 1, 1])
    busy._tick(1000)
    busy._tick(1100)
    assert.equal(calm.stats().energy, 0)
    assert.ok(busy.stats().energy > 0.9)
    assert.ok(
      busy.stats().time > calm.stats().time * 1.2,
      `high activity advances the motion clock (${busy.stats().time} vs ${calm.stats().time})`
    )
    calm.destroy()
    busy.destroy()

    const now = Date.now()
    const history = window.OrcaStatusFX.mount(hostFor(window), {
      mode: 'uniform',
      style: 'history',
      state: 'working',
      position: 'top',
      preview: true,
      animated: false
    })
    history.setHistory([
      { state: 'working', at: now - 2000 },
      { state: 'completed', at: now - 1000 }
    ])
    history._tick(2000)
    assert.ok(history.stats().history >= 2)
    history.destroy()
  } finally {
    dom.window.close()
  }
})

test('raw Orca signals refine motion parameters without changing the configured state', () => {
  const dom = new JSDOM(
    `<!doctype html><html><body>
      <div data-worktree-card-surface="true">
        <span data-worktree-card-slot="working"></span>
        <span data-agent-mark-badge="monitoring"></span>
      </div>
    </body></html>`,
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
    window.HTMLCanvasElement.prototype.getContext = () => canvasStub()
    Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true })
    const doc = window.document
    const card = doc.querySelector('[data-worktree-card-surface]')
    const badge = doc.querySelector('[data-agent-mark-badge]')
    Object.defineProperty(card, 'clientWidth', { value: 220, configurable: true })
    Object.defineProperty(card, 'clientHeight', { value: 40, configurable: true })
    card.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      right: 220,
      bottom: 40,
      width: 220,
      height: 40
    })
    const settings = statusFxSettings({
      statusFxMode: 'perState',
      statusFxMapping: { working: { style: 'fiber' }, approval: { style: 'gather' } },
      statusFxSpeed: 50,
      sidebarBeam: true
    })
    window.eval(
      buildStatusFxSource(settings, {
        status: null,
        sessions: [],
        history: [],
        activity: [0.8, 0.9, 1]
      })
    )
    const runtime = window.__powertoolsStatusFx
    const state = () => runtime.diagnostics().sidebar.states[0]

    // monitoring folds into working but runs calmer than a plain working card.
    assert.equal(state().state, 'working')
    assert.equal(state().raw, 'monitoring')
    assert.equal(state().style, 'fiber')
    assert.ok(state().speed < 0.5)
    assert.ok(state().energy > 0.85)

    badge.setAttribute('data-agent-mark-badge', 'working')
    runtime.sync()
    assert.equal(state().raw, 'working')
    assert.equal(state().state, 'working')
    assert.ok(Math.abs(state().speed - 0.5) < 1e-9)

    // needs is a distinct raw signal on the approval state and runs more urgent.
    badge.setAttribute('data-agent-mark-badge', 'needs')
    runtime.sync()
    assert.equal(state().raw, 'needs')
    assert.equal(state().state, 'approval')
    assert.equal(state().style, 'gather')
    assert.ok(state().speed > 0.5)

    window.eval(buildStatusFxDisposeSource())
  } finally {
    try {
      window.__powertoolsStatusFx?.dispose?.()
    } catch {}
    try {
      dom.window.close()
    } catch {}
  }
})

test('the bottom and dual-line positions remain available for session labels', () => {
  const { dom, window } = makeDom()
  try {
    const engine = window.OrcaStatusFX
    for (const position of ['top', 'bottom', 'both', 'local', 'dots', 'wave']) {
      assert.equal(engine.normalize({ position }).position, position)
    }
    assert.equal(resolveStatusFxSettings({ statusFxPosition: 'bottom' }).position, 'bottom')
    assert.equal(resolveStatusFxSettings({ sidebarPosition: 'both' }).sidebarPosition, 'both')
    assert.equal(statusFxSettings({ statusFxPosition: 'bottom' }).position, 'bottom')
    assert.equal(statusFxSettings({ sidebarPosition: 'both' }).sidebarPosition, 'both')
  } finally {
    dom.window.close()
  }
})

test('the runtime recognises every state and updates all surfaces live', () => {
  const dom = new JSDOM(
    '<!doctype html><html><body><div data-orca-status-bar="true"><div data-usage-area="true"></div></div><div data-testid="sortable-tab" data-active="true" data-agent-activity-status="working" data-tab-id="structured-agent-session-a"></div></body></html>',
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
    window.HTMLCanvasElement.prototype.getContext = () => canvasStub()
    Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true })
    const doc = window.document
    for (const node of [doc.querySelector('[data-orca-status-bar]'), doc.querySelector('[data-usage-area]'), doc.querySelector('[data-testid="sortable-tab"]')]) {
      Object.defineProperty(node, 'clientWidth', { value: 300, configurable: true })
      Object.defineProperty(node, 'clientHeight', { value: 24, configurable: true })
      node.getBoundingClientRect = () => ({
        left: 0,
        top: 0,
        right: 300,
        bottom: 24,
        width: 300,
        height: 24
      })
    }
    const mapping = {
      working: { style: 'fiber' },
      waiting: { style: 'pixel' },
      approval: { style: 'gather' },
      completed: { style: 'particle' },
      failed: { style: 'static' },
      idle: { style: 'soft' }
    }
    const settings = statusFxSettings({
      statusFxMode: 'perState',
      statusFxMapping: mapping,
      sidebarBeam: true
    })
    window.eval(buildStatusFxSource(settings, { status: null, sessions: [], history: [], activity: [] }))
    const runtime = window.__powertoolsStatusFx
    const tab = doc.querySelector('[data-testid="sortable-tab"]')
    const cases = [
      ['working', 'working', 'fiber'],
      ['waiting', 'waiting', 'pixel'],
      ['permission', 'approval', 'gather'],
      ['done', 'completed', 'particle'],
      ['failure', 'failed', 'static'],
      ['inactive', 'idle', 'soft']
    ]
    for (const [raw, state, style] of cases) {
      tab.setAttribute('data-agent-activity-status', raw)
      runtime.sync()
      const diagnostics = runtime.diagnostics()
      assert.equal(diagnostics.status, null, `${raw} leaves the bottom bar untouched`)
      assert.equal(diagnostics.sidebar.states[0].state, state, `${raw} -> sidebar state`)
      assert.equal(diagnostics.sidebar.states[0].style, style, `${raw} -> sidebar style`)
    }
    window.eval(buildStatusFxDisposeSource())
  } finally {
    try {
      window.__powertoolsStatusFx?.dispose?.()
    } catch {}
    try {
      dom.window.close()
    } catch {}
  }
})

test('identical engine syncs are no-ops while real events still repaint', () => {
  const ctx = recordingCanvas()
  const { dom, window } = makeDom(undefined, ctx)
  try {
    const fx = window.OrcaStatusFX.mount(hostFor(window, 320, 28), {
      mode: 'uniform',
      style: 'fiber',
      state: 'working',
      position: 'top',
      thickness: 4,
      preview: true,
      animated: false
    })
    fx._tick(1000)
    assert.equal(fx.stats().drawn, 1)
    const baseline = fx.stats().counters
    for (let index = 0; index < 10; index += 1) {
      fx.update({
        mode: 'uniform',
        style: 'fiber',
        position: 'top',
        brightness: 0.65,
        speed: 0.45,
        thickness: 4,
        density: 1,
        trail: 1,
        glow: 0.6,
        fps: 45,
        animated: false,
        enabled: true
      })
    }
    let counters = fx.stats().counters
    assert.equal(counters.updateCalls - baseline.updateCalls, 10)
    assert.equal(counters.updateSkips - baseline.updateSkips, 10, 'same options are skipped')
    fx._tick(1100)
    assert.equal(fx.stats().drawn, 1, 'a skipped update leaves the canvas settled')

    const entries = [
      { state: 'working', at: 1000 },
      { state: 'completed', at: 2000 }
    ]
    const samples = [0.1, 0.2, 0.3]
    fx.setHistory(entries)
    fx.setActivitySamples(samples)
    fx._tick(1200)
    const afterFeed = fx.stats().drawn
    assert.ok(afterFeed >= 2, 'new history and activity paint')
    const feedCounters = fx.stats().counters
    for (let index = 0; index < 5; index += 1) {
      fx.setHistory(entries)
      fx.setActivitySamples(samples)
    }
    counters = fx.stats().counters
    assert.equal(counters.historySkips - feedCounters.historySkips, 5)
    assert.equal(counters.activitySkips - feedCounters.activitySkips, 5)
    fx._tick(1300)
    assert.equal(fx.stats().drawn, afterFeed, 'identical feeds do not repaint')

    // A real transition after the no-op bursts is still accepted and painted.
    const at = Date.now() + 1000
    assert.equal(fx.setState('waiting', at), true)
    fx._tick(1400)
    assert.equal(fx.stats().drawn, afterFeed + 1)
    assert.equal(fx.stats().state, 'waiting')
    assert.deepEqual({ ...fx.getHistory().at(-1) }, { state: 'waiting', at })
    fx.destroy()
  } finally {
    dom.window.close()
  }
})

test('a ResizeObserver lets the renderer skip per-frame layout reads', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    pretendToBeVisual: true,
    runScripts: 'outside-only'
  })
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
    window.HTMLCanvasElement.prototype.getContext = () => canvasStub()
    window.ResizeObserver = class {
      constructor(callback) {
        this.callback = callback
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true })
    window.eval(engineSource)
    const fx = window.OrcaStatusFX.mount(hostFor(window, 320, 28), {
      mode: 'uniform',
      style: 'fiber',
      state: 'working',
      preview: true,
      animated: true,
      fps: 60
    })
    const initial = fx.stats().counters.sizeReads
    assert.equal(initial, 1, 'mount reads the host box once')
    const rects = fx.stats().counters.rectReads
    fx._tick(1000)
    fx._tick(1100)
    fx._tick(1200)
    assert.equal(fx.stats().counters.sizeReads, initial, 'frames reuse the observed size')
    // stats() itself performs one visibility read, so compare at least the
    // three per-tick reads instead of an exact count.
    assert.ok(fx.stats().counters.rectReads - rects >= 3, 'visibility still uses the real box')
    fx.reposition()
    assert.equal(fx.stats().counters.sizeReads, initial + 1, 'reposition forces a fresh read')
    fx.destroy()
  } finally {
    dom.window.close()
  }
})

test('the runtime skips identical replays and still applies config, live, state and remounts', () => {
  const dom = new JSDOM(
    '<!doctype html><html><body><div data-testid="sortable-tab" data-active="true" data-agent-activity-status="working" data-tab-id="structured-agent-session-a"></div><div data-testid="sortable-tab" data-active="false" data-agent-activity-status="completed" data-tab-id="structured-agent-session-b"></div></body></html>',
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
    window.HTMLCanvasElement.prototype.getContext = () => canvasStub()
    Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true })
    const doc = window.document
    const tabs = Array.from(doc.querySelectorAll('[data-testid="sortable-tab"]'))
    for (const tab of tabs) {
      Object.defineProperty(tab, 'clientWidth', { value: 200, configurable: true })
      Object.defineProperty(tab, 'clientHeight', { value: 26, configurable: true })
      tab.getBoundingClientRect = () => ({
        left: 0,
        top: 0,
        right: 200,
        bottom: 26,
        width: 200,
        height: 26
      })
    }
    // Live timestamps are real epoch values; keep them just ahead of mount so
    // the later attribute event is not a stale report for the engine.
    const t0 = Date.now() + 60000
    const live = {
      status: null,
      sessions: [
        { sessionId: 'a', state: 'working', at: t0 },
        { sessionId: 'b', state: 'completed', at: t0 - 1000 }
      ],
      history: [
        { state: 'working', at: t0 - 3000 },
        { state: 'completed', at: t0 - 2000 }
      ],
      activity: [0.2, 0.4, 0.6]
    }
    const settings = statusFxSettings({
      statusFxMode: 'perState',
      statusFxMapping: { working: { style: 'fiber' }, completed: { style: 'soft' } },
      sidebarBeam: true
    })
    window.eval(buildStatusFxSource(settings, live))
    const runtime = window.__powertoolsStatusFx
    assert.equal(runtime.diagnostics().sidebar.surfaces, 2)
    const start = runtime.diagnostics().counters
    const clone = (value) => JSON.parse(JSON.stringify(value))

    // A byte-identical replay must not discover the DOM or feed a canvas.
    for (let index = 0; index < 5; index += 1) {
      runtime.apply(clone(settings), clone(live))
    }
    let counters = runtime.diagnostics().counters
    assert.equal(counters.applySkips - start.applySkips, 5)
    assert.equal(counters.syncs, start.syncs)
    assert.equal(counters.updateFeeds, start.updateFeeds)
    assert.equal(counters.historyFeeds, start.historyFeeds)
    assert.equal(counters.activityFeeds, start.activityFeeds)

    // A config switch updates options once per surface and keeps the data.
    const switched = statusFxSettings({
      statusFxMode: 'perState',
      statusFxMapping: { working: { style: 'aurora' }, completed: { style: 'comet' } },
      sidebarBeam: true
    })
    runtime.apply(clone(switched), clone(live))
    counters = runtime.diagnostics().counters
    assert.equal(counters.syncs - start.syncs, 1)
    assert.equal(counters.updateFeeds - start.updateFeeds, 2)
    assert.equal(counters.historyFeeds - start.historyFeeds, 0, 'unchanged live is not re-fed')
    assert.deepEqual(
      Array.from(runtime.diagnostics().sidebar.states.map((item) => item.style)).sort(),
      ['aurora', 'comet']
    )

    // A live change feeds each surface exactly once and leaves options alone.
    const changed = clone(live)
    changed.history.push({ state: 'failed', at: t0 - 500 })
    changed.activity.push(0.9)
    runtime.apply(clone(switched), changed)
    counters = runtime.diagnostics().counters
    assert.equal(counters.updateFeeds - start.updateFeeds, 2, 'no option churn on a live-only change')
    assert.equal(counters.historyFeeds - start.historyFeeds, 2)
    assert.equal(counters.activityFeeds - start.activityFeeds, 2)

    // A real attribute event still drives the matching canvas.
    tabs[0].setAttribute('data-agent-activity-status', 'failed')
    runtime.sync()
    counters = runtime.diagnostics().counters
    assert.equal(counters.stateFeeds - start.stateFeeds, 1)
    assert.equal(runtime.diagnostics().sidebar.states[0].state, 'failed')

    // Removing a surface drops its canvas; re-inserting it mounts a new one
    // that receives the persisted history and activity again.
    const tab = tabs[0]
    tab.remove()
    runtime.sync()
    assert.equal(runtime.diagnostics().sidebar.surfaces, 1)
    doc.body.append(tab)
    runtime.sync()
    counters = runtime.diagnostics().counters
    assert.equal(runtime.diagnostics().sidebar.surfaces, 2)
    assert.equal(counters.mounts, 3, 'two initial mounts plus the remount')
    assert.equal(tab.querySelectorAll('.orca-status-signal-layer').length, 1)
    assert.ok(runtime.diagnostics().sidebar.history >= 4, 'remount receives history')
    assert.ok(runtime.diagnostics().sidebar.activity >= 6, 'remount receives activity')

    window.eval(buildStatusFxDisposeSource())
  } finally {
    try {
      window.__powertoolsStatusFx?.dispose?.()
    } catch {}
    try {
      dom.window.close()
    } catch {}
  }
})

test('an outer padding change resizes the canvas when the content box stays fixed', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    pretendToBeVisual: true,
    runScripts: 'outside-only'
  })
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
    window.HTMLCanvasElement.prototype.getContext = () => canvasStub()
    // A content-box ResizeObserver sees 160px both before and after padding is
    // added, so its callback never fires for this change.
    window.ResizeObserver = class {
      constructor(callback) {
        this.callback = callback
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    Object.defineProperty(window, 'devicePixelRatio', { value: 1.5, configurable: true })
    window.eval(engineSource)
    const host = window.document.createElement('div')
    window.document.body.append(host)
    const box = { client: 160, outer: 160, height: 24 }
    Object.defineProperty(host, 'clientWidth', {
      configurable: true,
      get: () => box.client
    })
    Object.defineProperty(host, 'clientHeight', {
      configurable: true,
      get: () => box.height
    })
    host.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      right: box.outer,
      bottom: box.height,
      width: box.outer,
      height: box.height
    })
    const fx = window.OrcaStatusFX.mount(host, {
      mode: 'uniform',
      style: 'fiber',
      state: 'working',
      preview: true,
      animated: true,
      fps: 60
    })
    const canvas = host.querySelector('.orca-status-signal-layer')
    fx._tick(1000)
    assert.equal(canvas.width, 240, '160px client width at dpr 1.5')

    // padding-inline 0 -> 20px on a content-box host: clientWidth 160 -> 200
    // and the border box grows, but the observed content box stays 160px.
    box.client = 200
    box.outer = 200
    fx._tick(1200)
    assert.equal(canvas.width, 300, 'outer growth is re-read despite the observer')
    assert.equal(canvas.height, 36)
    fx.destroy()
  } finally {
    dom.window.close()
  }
})

test('local placement remeasures its text box when only the font size changes', () => {
  const dom = new JSDOM(
    '<!doctype html><html><body><div data-testid="sortable-tab" data-active="true" data-agent-activity-status="working" data-tab-id="structured-agent-session-a">working</div></body></html>',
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
    window.HTMLCanvasElement.prototype.getContext = () => canvasStub()
    Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true })
    const doc = window.document
    const tab = doc.querySelector('[data-testid="sortable-tab"]')
    Object.defineProperty(tab, 'clientWidth', { value: 165, configurable: true })
    Object.defineProperty(tab, 'clientHeight', { value: 24, configurable: true })
    tab.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      right: 165,
      bottom: 24,
      width: 165,
      height: 24
    })

    // The range rect stands in for the rendered text box: same text and host
    // width, only the font size moves the right edge.
    let textWidth = 62.59
    let rangeReads = 0
    window.Range.prototype.getBoundingClientRect = function () {
      rangeReads += 1
      return {
        left: 0,
        top: 0,
        right: textWidth,
        bottom: 20,
        width: textWidth,
        height: 20
      }
    }

    const settings = statusFxSettings({
      statusFxMode: 'perState',
      statusFxMapping: { working: { style: 'particle' } },
      statusFxPosition: 'local',
      sidebarBeam: true
    })
    const live = {
      status: null,
      sessions: [{ sessionId: 'a', state: 'working', at: Date.now() + 60000 }],
      history: [{ state: 'working', at: Date.now() + 59000 }],
      activity: [0.2, 0.4]
    }
    const source = buildStatusFxSource(settings, live)
    const build = /ENGINE_BUILD = '([^']+)'/.exec(source)[1]
    const rects = []
    window.eval(engineSource)
    const engine = window.OrcaStatusFX
    const realMount = engine.mount
    engine.mount = function (el, config) {
      const fx = realMount.call(engine, el, config)
      const realSetLocalRect = fx.setLocalRect
      fx.setLocalRect = function (rect) {
        rects.push(rect)
        return realSetLocalRect.call(fx, rect)
      }
      return fx
    }
    engine.build = build
    window.eval(source)
    const runtime = window.__powertoolsStatusFx
    assert.equal(runtime.diagnostics().sidebar.surfaces, 1)
    assert.ok(rects.length >= 1)
    assert.ok(Math.abs(rects.at(-1).w - 62.59) < 0.5, 'first measure uses the 14px text range')

    // A font-size change does not touch the host box, the text or an observed
    // attribute. sync() must still remeasure the text range.
    const beforeSync = rangeReads
    textWidth = 98.36
    runtime.sync()
    assert.ok(rangeReads > beforeSync, 'sync remeasures the local text range')
    assert.ok(Math.abs(rects.at(-1).w - 98.36) < 0.5, 'local slot follows the 22px text range')

    // The same geometry-sensitive pass backs a byte-identical apply.
    textWidth = 75
    const beforeApply = rangeReads
    runtime.apply(JSON.parse(JSON.stringify(settings)), JSON.parse(JSON.stringify(live)))
    assert.ok(rangeReads > beforeApply, 'identical apply still refreshes local geometry')
    assert.ok(Math.abs(rects.at(-1).w - 75) < 0.5)

    window.eval(buildStatusFxDisposeSource())
  } finally {
    try {
      window.__powertoolsStatusFx?.dispose?.()
    } catch {}
    try {
      dom.window.close()
    } catch {}
  }
})

test('an unchanged apply retries a surface that was zero-sized at discovery', () => {
  const dom = new JSDOM(
    '<!doctype html><html><body><div data-testid="sortable-tab" data-active="true" data-agent-activity-status="working" data-tab-id="structured-agent-session-a"></div></body></html>',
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
    window.HTMLCanvasElement.prototype.getContext = () => canvasStub()
    Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true })
    const doc = window.document
    const tab = doc.querySelector('[data-testid="sortable-tab"]')
    const size = { w: 0, h: 0 }
    Object.defineProperty(tab, 'clientWidth', {
      configurable: true,
      get: () => size.w
    })
    Object.defineProperty(tab, 'clientHeight', {
      configurable: true,
      get: () => size.h
    })
    tab.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      right: size.w,
      bottom: size.h,
      width: size.w,
      height: size.h
    })

    const settings = statusFxSettings({
      statusFxMode: 'perState',
      statusFxMapping: { working: { style: 'fiber' } },
      sidebarBeam: true
    })
    const live = {
      status: null,
      sessions: [],
      history: [
        { state: 'working', at: 1000 },
        { state: 'completed', at: 2000 }
      ],
      activity: [0.1, 0.5, 0.9]
    }
    window.eval(buildStatusFxSource(settings, live))
    const runtime = window.__powertoolsStatusFx
    assert.equal(runtime.diagnostics().sidebar.surfaces, 0, 'zero-sized surface is not mounted')
    assert.equal(runtime.diagnostics().counters.pendingMounts, 1)
    const start = runtime.diagnostics().counters

    // The host reveals the tab through CSS alone: no child insertion and no
    // observed attribute changes. The unchanged apply still retries the mount.
    size.w = 200
    size.h = 26
    runtime.apply(JSON.parse(JSON.stringify(settings)), JSON.parse(JSON.stringify(live)))
    let counters = runtime.diagnostics().counters
    assert.equal(counters.applySkips - start.applySkips, 1)
    assert.equal(counters.mounts - start.mounts, 1)
    assert.equal(counters.pendingRetries - start.pendingRetries, 1)
    assert.equal(runtime.diagnostics().counters.pendingMounts, 0)
    assert.equal(runtime.diagnostics().sidebar.surfaces, 1)
    assert.equal(doc.documentElement.dataset.powertoolsSidebarCanvas, 'on')
    assert.equal(tab.querySelectorAll('.orca-status-signal-layer').length, 1)
    assert.ok(runtime.diagnostics().sidebar.history >= 3, 'retry feeds persisted history')
    assert.ok(runtime.diagnostics().sidebar.activity >= 3, 'retry feeds persisted activity')

    // Once mounted, another identical replay does not remount it.
    runtime.apply(JSON.parse(JSON.stringify(settings)), JSON.parse(JSON.stringify(live)))
    counters = runtime.diagnostics().counters
    assert.equal(counters.mounts - start.mounts, 1)
    assert.equal(runtime.diagnostics().sidebar.surfaces, 1)

    window.eval(buildStatusFxDisposeSource())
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
  assert.equal(mapRawStatus('needs'), 'approval', 'worktree cards expose needs')
  assert.equal(mapRawStatus('monitor'), 'idle', 'unknown states are not guessed')
  assert.equal(mapRawStatus('thinking'), 'working', 'thinking folds into working')
  assert.equal(mapRawStatus('tool'), 'working', 'tool calls fold into working')
  assert.equal(node.statusMap.tool, 'working')
  assert.equal(mapRawStatus('done'), 'completed')
  assert.equal(mapRawStatus('unread'), 'completed')
  assert.equal(mapRawStatus('failure'), 'failed')
  assert.equal(mapRawStatus('interruption'), 'failed')
  assert.equal(mapRawStatus('unconfirmed'), 'failed')
  assert.equal(mapRawStatus('cancellation'), 'idle')
  assert.equal(mapRawStatus('superseded'), 'idle')
  assert.equal(node.statusMap.failure, 'failed')
  assert.equal(node.statusMap.superseded, 'idle')
})
