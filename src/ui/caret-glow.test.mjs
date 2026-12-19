// Caret Glow contract, geometry, runtime controller, injector wiring and panel
// integration. The canvas engine is a classic script, so the runtime tests
// evaluate it in a VM with minimal DOM/canvas stubs; the panel tests run the
// real inline script in jsdom with a stub preview engine.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import vm from 'node:vm'
import { JSDOM } from 'jsdom'
import {
  buildCaretGlowDisposeSource,
  buildCaretGlowSource,
  caretGlowConfigFromUi,
  caretGlowEnabled
} from '../../tools/caret-glow-runtime.mjs'
import { buildSource } from '../../tools/ui-inject.mjs'
import {
  CARET_GLOW_DEFAULTS,
  CARET_GLOW_FORMS,
  CARET_GLOW_STYLES,
  CARET_GLOW_THEMES,
  CARET_GLOW_TRIGGERS,
  sanitizeCaretGlowPatch
} from './caret-glow.ts'
import { readUiConfig, writeUiConfig } from './config.ts'

const runtime = readFileSync(
  new URL('../../panels/dashboard/caret-glow.js', import.meta.url),
  'utf8'
)
const html = readFileSync(
  new URL('../../panels/dashboard/index.html', import.meta.url),
  'utf8'
)
const css = readFileSync(
  new URL('../../panels/dashboard/visual.css', import.meta.url),
  'utf8'
)

const BASE_MATH = {
  Math,
  JSON,
  Array,
  Object,
  Number,
  String,
  Boolean,
  isFinite,
  parseFloat,
  parseInt
}

function loadRuntime(extra = {}) {
  const sandbox = { ...BASE_MATH, ...extra }
  sandbox.globalThis = sandbox
  sandbox.window = sandbox
  vm.createContext(sandbox)
  vm.runInContext(runtime, sandbox)
  return { api: sandbox.OrcaCaretGlow, sandbox }
}

function rect(x, y, width, height) {
  return { left: x, top: y, width, height, right: x + width, bottom: y + height, x, y }
}

function createEmitter(target, id) {
  const listeners = new Map()
  target.__id = id
  target.__listeners = listeners
  target.addEventListener = (type, handler, options) => {
    const capture =
      typeof options === 'object' && options ? Boolean(options.capture) : Boolean(options)
    listeners.set(`${type}:${capture ? 1 : 0}`, handler)
  }
  target.removeEventListener = (type, handler, options) => {
    const capture =
      typeof options === 'object' && options ? Boolean(options.capture) : Boolean(options)
    const key = `${type}:${capture ? 1 : 0}`
    if (listeners.get(key) === handler) listeners.delete(key)
  }
  target.hasListener = (type, capture = false) =>
    listeners.has(`${type}:${capture ? 1 : 0}`)
  target.fire = (type, extra = {}) => {
    const capture =
      typeof extra === 'object' && extra && extra.capture ? true : false
    const handler = listeners.get(`${type}:${capture ? 1 : 0}`)
    if (typeof handler === 'function') {
      handler({ type, target, preventDefault() {}, ...extra })
    }
  }
  return target
}

function makeStyle(overrides = {}) {
  return {
    paddingLeft: '8px',
    paddingRight: '8px',
    paddingTop: '4px',
    paddingBottom: '4px',
    borderLeftWidth: '0px',
    borderTopWidth: '0px',
    lineHeight: '20px',
    fontSize: '14px',
    width: '600px',
    fontFamily: 'sans-serif',
    fontWeight: '400',
    fontStyle: 'normal',
    fontVariant: 'normal',
    letterSpacing: 'normal',
    textTransform: 'none',
    textIndent: '0px',
    overflowWrap: 'break-word',
    wordBreak: 'break-word',
    whiteSpace: 'pre-wrap',
    boxSizing: 'border-box',
    ...overrides
  }
}

function makePlainElement(rectValue, extra = {}) {
  return {
    nodeType: 1,
    style: {},
    parentNode: null,
    childNodes: [],
    children: [],
    getBoundingClientRect: () => rectValue || rect(0, 0, 0, 0),
    appendChild(child) {
      this.childNodes.push(child)
      this.children.push(child)
      child.parentNode = this
      return child
    },
    removeChild(child) {
      const index = this.children.indexOf(child)
      if (index >= 0) this.children.splice(index, 1)
      const cIndex = this.childNodes.indexOf(child)
      if (cIndex >= 0) this.childNodes.splice(cIndex, 1)
      child.parentNode = null
      return child
    },
    ...extra
  }
}

/* -- runtime API, config defaults and mapping ----------------------------- */

test('runtime is a classic script with the documented API', () => {
  assert.ok(!/^\s*(?:import|export)\s/m.test(runtime), 'no module syntax')
  const { api } = loadRuntime()
  assert.equal(api.version, 3)
  for (const name of [
    'normalizeConfig',
    'normalizeHex',
    'paletteFor',
    'styleProfile',
    'formProfile',
    'computeActive',
    'editorHasContent',
    'editorFocused',
    'resolveCaret',
    'attach'
  ]) {
    assert.equal(typeof api[name], 'function', `${name} is exported`)
  }
  assert.deepEqual(Array.from(api.STYLES), [
    'soft-glow',
    'energy-trail',
    'stardust',
    'pulse',
    'aurora',
    'pixel',
    'liquid-light'
  ])
  assert.deepEqual(Array.from(api.THEMES), [
    'coolWhite',
    'blueViolet',
    'iceBlue',
    'aurora',
    'sunset',
    'rainbow',
    'custom'
  ])
  assert.deepEqual(Array.from(api.FORMS), [
    'symmetric',
    'directional',
    'bidirectional',
    'focused'
  ])
  assert.deepEqual(Array.from(api.TRIGGERS), ['content', 'focus'])
})

test('runtime defaults match the typed config defaults', () => {
  const { api } = loadRuntime()
  const mapping = {
    caretGlowStyle: 'style',
    caretGlowTheme: 'theme',
    caretGlowColor: 'color',
    caretGlowForm: 'form',
    caretGlowTrigger: 'trigger',
    caretGlowWidth: 'width',
    caretGlowBrightness: 'brightness',
    caretGlowInnerGlow: 'innerGlow',
    caretGlowOuterGlow: 'outerGlow',
    caretGlowTrailLength: 'trailLength',
    caretGlowTrailDecay: 'trailDecay',
    caretGlowParticleDensity: 'particleDensity',
    caretGlowBreathRate: 'breathRate',
    caretGlowOpacity: 'opacity',
    caretGlowSmoothing: 'smoothing'
  }
  for (const [typed, engine] of Object.entries(mapping)) {
    assert.equal(api.DEFAULTS[engine], CARET_GLOW_DEFAULTS[typed], `default ${typed}`)
  }
  assert.equal(CARET_GLOW_DEFAULTS.caretGlow, false, 'new effect starts off')
})

test('normalises every control and clamps its range', () => {
  const { api } = loadRuntime()
  const config = api.normalizeConfig({
    style: 'pixel',
    theme: 'custom',
    color: '#ABC',
    form: 'directional',
    trigger: 'focus',
    width: 99,
    brightness: -4,
    innerGlow: 140,
    outerGlow: 'half',
    trailLength: 55.5,
    trailDecay: 400,
    particleDensity: -1,
    breathRate: 9,
    opacity: 72,
    smoothing: 100
  })
  assert.equal(config.style, 'pixel')
  assert.equal(config.theme, 'custom')
  assert.equal(config.color, '#aabbcc')
  assert.equal(config.form, 'directional')
  assert.equal(config.trigger, 'focus')
  assert.equal(config.width, 5)
  assert.equal(config.brightness, 0)
  assert.equal(config.innerGlow, 100)
  assert.equal(config.outerGlow, CARET_GLOW_DEFAULTS.caretGlowOuterGlow)
  assert.equal(config.trailLength, 55.5)
  assert.equal(config.trailDecay, 100)
  assert.equal(config.particleDensity, 0)
  assert.equal(config.breathRate, 2)
  assert.equal(config.opacity, 72)
  assert.equal(config.smoothing, 100)

  const bad = api.normalizeConfig({
    style: 'smoke',
    theme: 'neon',
    color: 'purple',
    form: 'orbit',
    trigger: 'always',
    width: 0,
    breathRate: 0.01
  })
  assert.equal(bad.style, 'soft-glow')
  assert.equal(bad.theme, 'coolWhite')
  assert.equal(bad.color, CARET_GLOW_DEFAULTS.caretGlowColor)
  assert.equal(bad.form, 'symmetric')
  assert.equal(bad.trigger, 'content')
  assert.equal(bad.width, 1)
  assert.equal(bad.breathRate, 0.2)
  assert.equal(bad.enabled, true)
})

test('typed patch sanitiser only touches named keys and bounds values', () => {
  assert.deepEqual(sanitizeCaretGlowPatch({}), {})
  assert.deepEqual(sanitizeCaretGlowPatch(null), {})
  const patch = sanitizeCaretGlowPatch({
    caretGlow: true,
    caretGlowStyle: 'aurora',
    caretGlowTheme: 'custom',
    caretGlowColor: '#ABCDEF',
    caretGlowForm: 'focused',
    caretGlowTrigger: 'focus',
    caretGlowWidth: 99,
    caretGlowBrightness: -5,
    caretGlowBreathRate: 0.05,
    caretGlowSmoothing: 'smooth'
  })
  assert.equal(patch.caretGlow, true)
  assert.equal(patch.caretGlowStyle, 'aurora')
  assert.equal(patch.caretGlowTheme, 'custom')
  assert.equal(patch.caretGlowColor, '#abcdef')
  assert.equal(patch.caretGlowForm, 'focused')
  assert.equal(patch.caretGlowTrigger, 'focus')
  assert.equal(patch.caretGlowWidth, 5)
  assert.equal(patch.caretGlowBrightness, 0)
  assert.equal(patch.caretGlowBreathRate, 0.2)
  assert.equal(patch.caretGlowSmoothing, CARET_GLOW_DEFAULTS.caretGlowSmoothing)
  assert.equal(patch.caretGlowOpacity, undefined, 'untouched keys stay absent')
  assert.equal(sanitizeCaretGlowPatch({ caretGlow: false }).caretGlow, false)
  assert.equal(
    sanitizeCaretGlowPatch({ caretGlowStyle: 'nope', caretGlowTheme: 'nope' }).caretGlowStyle,
    'soft-glow'
  )
  assert.equal(
    sanitizeCaretGlowPatch({ caretGlowStyle: 'nope' }).caretGlowTheme,
    undefined
  )
})

test('style and form profiles and theme palettes map every value', () => {
  const { api } = loadRuntime()
  for (const style of CARET_GLOW_STYLES) {
    const profile = api.styleProfile(style)
    assert.equal(typeof profile.trail, 'number')
    assert.equal(typeof profile.particle, 'number')
    assert.equal(typeof profile.aurora, 'boolean')
    assert.equal(typeof profile.pixel, 'boolean')
    assert.equal(typeof profile.liquid, 'boolean')
  }
  assert.equal(api.styleProfile('energy-trail').trail, 1)
  assert.equal(api.styleProfile('stardust').particle, 1.6)
  assert.equal(api.styleProfile('aurora').aurora, true)
  assert.equal(api.styleProfile('pixel').pixel, true)
  assert.equal(api.styleProfile('liquid-light').liquid, true)
  assert.ok(api.styleProfile('pulse').breathAmp > api.styleProfile('soft-glow').breathAmp)

  for (const form of CARET_GLOW_FORMS) {
    const profile = api.formProfile(form)
    assert.equal(typeof profile.outerRx, 'number')
    assert.equal(typeof profile.bandLen, 'number')
    assert.equal(typeof profile.leftBand, 'boolean')
  }
  assert.equal(api.formProfile('bidirectional').leftBand, true)
  assert.equal(api.formProfile('directional').shift > 0, true)
  assert.equal(api.formProfile('focused').reach < 1, true)

  const palettes = new Map()
  for (const theme of CARET_GLOW_THEMES) {
    const palette = api.paletteFor(theme, '#ff0066')
    for (const key of ['core', 'inner', 'outer', 'accent', 'band']) {
      assert.match(palette[key], /^#[0-9a-f]{6}$/, `${theme}.${key}`)
    }
    assert.ok(Array.isArray(palette.aurora) && palette.aurora.length >= 4)
    palettes.set(theme, palette)
  }
  assert.notEqual(palettes.get('coolWhite').outer, palettes.get('blueViolet').outer)
  assert.notEqual(palettes.get('iceBlue').inner, palettes.get('sunset').inner)
  assert.equal(palettes.get('aurora').core, '#ffffff')
  const custom = palettes.get('custom')
  assert.ok(custom.aurora.includes('#ff0066'), 'custom palette keeps the picked colour')
})

test('readUiConfig and writeUiConfig persist and validate Caret Glow fields', () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-caret-glow-'))
  const env = { ORCA_USER_DATA_PATH: root }
  const dir = join(root, 'orca-fx')
  mkdirSync(dir, { recursive: true })
  try {
    writeFileSync(
      join(dir, 'ui-config.json'),
      JSON.stringify({
        version: 1,
        caretGlow: true,
        caretGlowStyle: 'aurora',
        caretGlowTheme: 'custom',
        caretGlowColor: '#AABBCC',
        caretGlowForm: 'focused',
        caretGlowTrigger: 'focus',
        caretGlowWidth: 99,
        caretGlowBrightness: 130,
        caretGlowInnerGlow: 44,
        caretGlowOuterGlow: 77,
        caretGlowTrailLength: 12,
        caretGlowTrailDecay: -9,
        caretGlowParticleDensity: 23,
        caretGlowBreathRate: 9,
        caretGlowOpacity: 66,
        caretGlowSmoothing: 5
      })
    )
    const config = readUiConfig(env)
    assert.equal(config.caretGlow, true)
    assert.equal(config.caretGlowStyle, 'aurora')
    assert.equal(config.caretGlowTheme, 'custom')
    assert.equal(config.caretGlowColor, '#aabbcc')
    assert.equal(config.caretGlowForm, 'focused')
    assert.equal(config.caretGlowTrigger, 'focus')
    assert.equal(config.caretGlowWidth, 5)
    assert.equal(config.caretGlowBrightness, 100)
    assert.equal(config.caretGlowInnerGlow, 44)
    assert.equal(config.caretGlowOuterGlow, 77)
    assert.equal(config.caretGlowTrailLength, 12)
    assert.equal(config.caretGlowTrailDecay, 0)
    assert.equal(config.caretGlowParticleDensity, 23)
    assert.equal(config.caretGlowBreathRate, 2)
    assert.equal(config.caretGlowOpacity, 66)
    assert.equal(config.caretGlowSmoothing, 5)

    // Patches merge one field at a time without resetting the rest.
    const merged = writeUiConfig(
      {
        caretGlowStyle: 'pixel',
        caretGlowBreathRate: 1.1,
        caretGlowColor: 'not-a-colour',
        caretGlowWidth: 3.5
      },
      env
    )
    assert.equal(merged.caretGlowStyle, 'pixel')
    assert.equal(merged.caretGlowBreathRate, 1.1)
    assert.equal(merged.caretGlowColor, CARET_GLOW_DEFAULTS.caretGlowColor)
    assert.equal(merged.caretGlowWidth, 3.5)
    assert.equal(merged.caretGlowTheme, 'custom')
    assert.equal(merged.caretGlowForm, 'focused')
    assert.equal(merged.caretGlowInnerGlow, 44)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

/* -- caret resolution ----------------------------------------------------- */

function contentEditor({ text = 'hello', selection, editorRect }) {
  const editor = makePlainElement(editorRect || rect(100, 200, 600, 48), {
    tagName: 'DIV',
    isContentEditable: true,
    textContent: text,
    classList: { contains: () => false },
    getAttribute(name) {
      return name === 'contenteditable' ? 'true' : null
    },
    contains(node) {
      let current = node
      while (current) {
        if (current === editor) return true
        current = current.parentNode
      }
      return false
    }
  })
  const paragraph = makePlainElement(rect(108, 204, 584, 20), {
    tagName: 'P',
    parentNode: editor,
    childNodes: [],
    textContent: text
  })
  const br = makePlainElement(rect(119, 205, 0, 20), { tagName: 'BR', parentNode: paragraph })
  paragraph.childNodes = [br]
  editor.childNodes = [paragraph]
  const range = selection && selection.range ? selection.range : null
  const selectionObject = selection ? selection.object : null
  const doc = {
    activeElement: editor,
    getSelection: () => selectionObject,
    createRange: () => ({
      setStart(node, offset) {
        this.startNode = node
        this.startOffset = offset
      },
      setEnd(node, offset) {
        this.endNode = node
        this.endOffset = offset
      },
      getBoundingClientRect() {
        if (
          this.startNode === textNode &&
          this.endNode === textNode &&
          this.endOffset === this.startOffset + 1
        ) {
          const chars = text.split('')
          const x = 100 + chars.slice(0, this.startOffset).join('').length * 8
          return rect(x, 205, 8, 20)
        }
        return rect(0, 0, 0, 0)
      },
      getClientRects() {
        const bounding = this.getBoundingClientRect()
        return bounding.width || bounding.height ? [bounding] : []
      }
    })
  }
  const textNode = {
    nodeType: 3,
    nodeValue: text,
    length: text.length,
    parentNode: paragraph
  }
  return { editor, paragraph, br, doc, textNode }
}

function styleSandbox() {
  return {
    getComputedStyle: () => makeStyle(),
    document: null
  }
}

test('contenteditable caret uses the collapsed Selection Range rect first', () => {
  const { api } = loadRuntime(styleSandbox())
  const range = {
    startContainer: null,
    startOffset: 0,
    collapsed: true,
    getBoundingClientRect: () => rect(160, 240, 0, 20),
    getClientRects: () => [rect(160, 240, 0, 20)]
  }
  const selection = {
    isCollapsed: true,
    rangeCount: 1,
    anchorNode: null,
    anchorOffset: 0,
    getRangeAt: () => range,
    get range() {
      return range
    }
  }
  const { editor, paragraph, doc } = contentEditor({ selection: { object: selection } })
  range.startContainer = paragraph
  selection.anchorNode = paragraph
  const caret = api.resolveCaret(editor, doc)
  assert.equal(caret.collapsed, true)
  assert.equal(caret.source, 'range')
  assert.equal(caret.x, 160)
  assert.equal(caret.top, 240)
  assert.equal(caret.height, 20)
})

test('contenteditable caret falls back to the br/child rect when Range is empty', () => {
  const { api } = loadRuntime(styleSandbox())
  const range = {
    startContainer: null,
    startOffset: 0,
    collapsed: true,
    getBoundingClientRect: () => rect(0, 0, 0, 0),
    getClientRects: () => []
  }
  const selection = {
    isCollapsed: true,
    rangeCount: 1,
    anchorNode: null,
    anchorOffset: 0,
    getRangeAt: () => range
  }
  const { editor, paragraph, doc } = contentEditor({ text: '', selection: { object: selection } })
  range.startContainer = paragraph
  selection.anchorNode = paragraph
  const caret = api.resolveCaret(editor, doc)
  assert.equal(caret.collapsed, true)
  assert.equal(caret.source, 'child')
  assert.equal(caret.x, 119)
  assert.equal(caret.top, 205)
  assert.equal(caret.height, 20)
})

test('contenteditable caret measures adjacent characters when text Range is empty', () => {
  const { api } = loadRuntime(styleSandbox())
  const range = {
    startContainer: null,
    startOffset: 2,
    collapsed: true,
    getBoundingClientRect: () => rect(0, 0, 0, 0),
    getClientRects: () => []
  }
  const selection = {
    isCollapsed: true,
    rangeCount: 1,
    anchorNode: null,
    anchorOffset: 2,
    getRangeAt: () => range
  }
  const { editor, textNode, doc } = contentEditor({ selection: { object: selection } })
  range.startContainer = textNode
  selection.anchorNode = textNode
  const caret = api.resolveCaret(editor, doc)
  assert.equal(caret.collapsed, true)
  assert.equal(caret.source, 'char-before')
  // Two characters of 8px starting at x=100 -> caret right edge at x=116.
  assert.equal(caret.x, 116)
  assert.equal(caret.top, 205)
  assert.equal(caret.height, 20)
})

test('contenteditable non-collapsed selection is reported without a caret', () => {
  const { api } = loadRuntime(styleSandbox())
  const range = {
    startContainer: null,
    startOffset: 1,
    collapsed: false,
    getBoundingClientRect: () => rect(108, 204, 24, 20),
    getClientRects: () => []
  }
  const selection = {
    isCollapsed: false,
    rangeCount: 1,
    anchorNode: null,
    anchorOffset: 1,
    getRangeAt: () => range
  }
  const { editor, textNode, doc } = contentEditor({ selection: { object: selection } })
  range.startContainer = textNode
  const caret = api.resolveCaret(editor, doc)
  assert.equal(caret.collapsed, false)
  assert.equal(caret.source, 'selection')
})

test('contenteditable falls back to the editor rect when nothing is measurable', () => {
  const { api } = loadRuntime(styleSandbox())
  const { editor, doc } = contentEditor({ text: '' })
  doc.getSelection = () => null
  const caret = api.resolveCaret(editor, doc)
  assert.equal(caret.collapsed, true)
  assert.equal(caret.source, 'editor-fallback')
  // editor x 100 + paddingLeft 8, y 200 + paddingTop 4, lineHeight 20
  assert.equal(caret.x, 108)
  assert.equal(caret.top, 204)
  assert.equal(caret.height, 20)
})

function textareaHarness({ value = 'hello\nworld', start = 7, end = start } = {}) {
  const body = createEmitter(makePlainElement(rect(0, 0, 0, 0)), 'body')
  const mirror = makePlainElement(rect(0, 0, 300, 40), { tagName: 'DIV' })
  const marker = makePlainElement(rect(24, 12, 0, 20), { tagName: 'SPAN' })
  const created = []
  const doc = {
    body,
    createElement(tag) {
      if (tag === 'div') {
        created.push('div')
        return mirror
      }
      if (tag === 'span') {
        created.push('span')
        return marker
      }
      return makePlainElement(rect(0, 0, 0, 0))
    }
  }
  body.appendChild = function (node) {
    body.childNodes.push(node)
    body.children.push(node)
    node.parentNode = body
    return node
  }
  body.removeChild = function (node) {
    const index = body.children.indexOf(node)
    if (index >= 0) body.children.splice(index, 1)
    node.parentNode = null
    return node
  }
  const editor = createEmitter(
    {
      tagName: 'TEXTAREA',
      value,
      selectionStart: start,
      selectionEnd: end,
      scrollTop: 0,
      scrollLeft: 0,
      clientWidth: 300,
      clientLeft: 0,
      clientTop: 0,
      getBoundingClientRect: () => rect(50, 60, 320, 80),
      style: {}
    },
    'textarea'
  )
  return { doc, editor, mirror, marker, body, created }
}

test('textarea caret uses the hidden mirror and removes it after measuring', () => {
  const sandbox = styleSandbox()
  const { api } = loadRuntime(sandbox)
  const { doc, editor, body } = textareaHarness()
  const caret = api.resolveCaret(editor, doc)
  assert.equal(caret.collapsed, true)
  assert.equal(caret.source, 'mirror')
  // editor.left 50 + clientLeft 0 + (marker.left 24 - mirror.left 0) - scrollLeft 0
  assert.equal(caret.x, 74)
  // editor.top 60 + clientTop 0 + (marker.top 12 - mirror.top 0) - scrollTop 0
  assert.equal(caret.top, 72)
  assert.equal(caret.height, 20)
  assert.equal(body.children.length, 0, 'the mirror is detached synchronously')
})

test('textarea non-collapsed selection hides and empty mirror falls back', () => {
  const sandbox = styleSandbox()
  const { api } = loadRuntime(sandbox)
  const selected = textareaHarness({ start: 1, end: 4 })
  const selectionCaret = api.resolveCaret(selected.editor, selected.doc)
  assert.equal(selectionCaret.collapsed, false)
  assert.equal(selectionCaret.source, 'selection')

  const emptyMirror = textareaHarness({ start: 0 })
  emptyMirror.marker.getBoundingClientRect = () => rect(0, 0, 0, 0)
  const fallback = api.resolveCaret(emptyMirror.editor, emptyMirror.doc)
  assert.equal(fallback.source, 'editor-fallback')
  assert.equal(fallback.collapsed, true)
  assert.equal(fallback.x, 58)
  assert.equal(fallback.top, 64)
  assert.equal(emptyMirror.body.children.length, 0)
})

/* -- trigger gating ------------------------------------------------------- */

test('trigger gating combines focus with content or focus-only rules', () => {
  const { api } = loadRuntime(styleSandbox())
  const makeDoc = ({ focused, text }) => {
    const editor = makePlainElement(rect(100, 200, 600, 48), {
      textContent: text,
      classList: { contains: () => false },
      getAttribute: () => 'true'
    })
    return {
      activeElement: focused ? editor : null,
      querySelector: (selector) =>
        selector.includes('prompt-editor') ? editor : null,
      editor
    }
  }
  const config = (trigger, enabled = true) => ({
    ...api.DEFAULTS,
    enabled,
    trigger
  })
  assert.equal(api.computeActive(config('content'), makeDoc({ focused: true, text: 'hi' })), true)
  assert.equal(api.computeActive(config('content'), makeDoc({ focused: true, text: '   ' })), false)
  assert.equal(api.computeActive(config('focus'), makeDoc({ focused: true, text: '' })), true)
  assert.equal(api.computeActive(config('content'), makeDoc({ focused: false, text: 'hi' })), false)
  assert.equal(api.computeActive(config('focus'), makeDoc({ focused: false, text: 'hi' })), false)
  assert.equal(
    api.computeActive({ ...config('focus'), enabled: false }, makeDoc({ focused: true, text: 'hi' })),
    false
  )
  // A textarea preview uses the same rule with its value.
  const textarea = {
    tagName: 'TEXTAREA',
    value: 'draft',
    classList: { contains: () => false }
  }
  assert.equal(api.computeActive(config('content'), { activeElement: textarea }, textarea), true)
  textarea.value = '  '
  assert.equal(api.computeActive(config('content'), { activeElement: textarea }, textarea), false)
  assert.equal(api.computeActive(config('focus'), { activeElement: textarea }, textarea), true)
})

/* -- full controller harness ---------------------------------------------- */

function makeContext(calls) {
  const gradient = {
    addColorStop(offset, color) {
      calls.push('addColorStop')
      void offset
      void color
    }
  }
  const record = (name) => (...args) => {
    calls.push(name)
    void args
  }
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    setTransform: record('setTransform'),
    clearRect: record('clearRect'),
    save: record('save'),
    restore: record('restore'),
    translate: record('translate'),
    rotate: record('rotate'),
    scale: record('scale'),
    beginPath: record('beginPath'),
    closePath: record('closePath'),
    moveTo: record('moveTo'),
    lineTo: record('lineTo'),
    stroke: record('stroke'),
    fill: record('fill'),
    arc: record('arc'),
    ellipse: record('ellipse'),
    roundRect: record('roundRect'),
    fillRect: record('fillRect'),
    strokeRect: record('strokeRect'),
    createRadialGradient() {
      calls.push('createRadialGradient')
      return gradient
    },
    createLinearGradient() {
      calls.push('createLinearGradient')
      return gradient
    }
  }
}

function makeHarness(options = {}) {
  const {
    reducedMotion = false,
    text = 'hello',
    editorRect = rect(100, 200, 600, 48),
    selectionRect = rect(160, 240, 0, 20),
    focused = true,
    selectionCollapsed = true
  } = options
  const calls = []
  const errors = []
  let clock = 0
  const raf = new Map()
  let nextRaf = 1
  const intervals = new Set()
  let nextInterval = 1
  const timeouts = new Map()
  let nextTimeout = 1
  const observerInstances = []
  const context = makeContext(calls)
  const initialSelectionCollapsed = selectionCollapsed
  const currentSelection = {
    collapsed: initialSelectionCollapsed,
    rect: selectionRect,
    text: text
  }
  const documentEmitter = createEmitter(
    {
      visibilityState: 'visible',
      documentElement: { dataset: {}, style: { setProperty() {}, removeProperty() {} } },
      body: null,
      querySelector(selector) {
        if (selector.includes('prompt-editor')) return harness.editor
        return null
      },
      querySelectorAll(selector) {
        if (selector === '.pt-caret-glow-canvas') {
          const mount = documentEmitter.body
          return (mount ? mount.children : []).filter(
            (child) => child.className === 'pt-caret-glow-canvas'
          )
        }
        return []
      },
      createElement(tag) {
        if (tag === 'canvas') return makeCanvas()
        if (tag === 'div') return makePlainElement(rect(0, 0, 300, 40), { tagName: 'DIV' })
        if (tag === 'span') return makePlainElement(rect(24, 12, 0, 20), { tagName: 'SPAN' })
        return makePlainElement(rect(0, 0, 0, 0))
      },
      getSelection() {
        if (!harness.editor || harness.editor.tagName === 'TEXTAREA') return null
        return {
          isCollapsed: currentSelection.collapsed,
          rangeCount: 1,
          anchorNode: harness.selectionNode,
          anchorOffset: 0,
          getRangeAt: () => ({
            startContainer: harness.selectionNode,
            startOffset: 0,
            collapsed: currentSelection.collapsed,
            getBoundingClientRect: () =>
              currentSelection.collapsed ? currentSelection.rect : rect(108, 204, 24, 20),
            getClientRects: () =>
              currentSelection.collapsed ? [currentSelection.rect] : []
          })
        }
      },
      createRange() {
        return {
          setStart() {},
          setEnd() {},
          getBoundingClientRect: () => rect(0, 0, 0, 0),
          getClientRects: () => []
        }
      }
    },
    'document'
  )
  documentEmitter.body = createEmitter(makePlainElement(rect(0, 0, 0, 0)), 'body')
  documentEmitter.body.appendChild = function (node) {
    this.childNodes.push(node)
    this.children.push(node)
    node.parentNode = this
    node.isConnected = true
    return node
  }
  documentEmitter.body.removeChild = function (node) {
    const index = this.children.indexOf(node)
    if (index >= 0) this.children.splice(index, 1)
    node.parentNode = null
    node.isConnected = false
    return node
  }

  function makeCanvas() {
    const canvas = {
      tagName: 'CANVAS',
      className: '',
      style: {},
      width: 0,
      height: 0,
      parentNode: null,
      isConnected: false,
      setAttribute() {},
      getBoundingClientRect: () => rect(0, 0, 0, 0),
      getContext(kind) {
        return kind === '2d' ? context : null
      },
      remove() {
        if (this.parentNode && this.parentNode.removeChild) {
          this.parentNode.removeChild(this)
        }
      }
    }
    return canvas
  }

  const contentEditorElement = createEmitter(
    {
      tagName: 'DIV',
      nodeType: 1,
      isContentEditable: true,
      classList: { contains: () => false },
      getAttribute(name) {
        return name === 'contenteditable' ? 'true' : null
      },
      get textContent() {
        return currentSelection.text
      },
      contains(node) {
        return node === contentEditorElement || node === harness.selectionNode
      },
      getBoundingClientRect: () => editorRect
    },
    'editor'
  )
  const paragraph = {
    nodeType: 1,
    tagName: 'P',
    parentNode: contentEditorElement,
    childNodes: [],
    getBoundingClientRect: () => rect(108, 204, 584, 20)
  }
  const br = makePlainElement(rect(119, 205, 0, 20), { tagName: 'BR', parentNode: paragraph })
  paragraph.childNodes = [br]
  contentEditorElement.childNodes = [paragraph]

  const hostEmitter = createEmitter(makePlainElement(rect(10, 20, 320, 120)), 'host')
  hostEmitter.appendChild = function (node) {
    this.childNodes.push(node)
    this.children.push(node)
    node.parentNode = this
    node.isConnected = true
    return node
  }
  hostEmitter.removeChild = function (node) {
    const index = this.children.indexOf(node)
    if (index >= 0) this.children.splice(index, 1)
    node.parentNode = null
    node.isConnected = false
    return node
  }

  const textareaEmitter = createEmitter(
    {
      tagName: 'TEXTAREA',
      value: 'hello',
      selectionStart: 5,
      selectionEnd: 5,
      scrollTop: 0,
      scrollLeft: 0,
      clientWidth: 300,
      clientLeft: 0,
      clientTop: 0,
      classList: { contains: () => false },
      contains(node) {
        return node === textareaEmitter
      },
      getBoundingClientRect: () => rect(30, 40, 320, 100)
    },
    'preview-editor'
  )

  const activeElementState = { current: focused ? contentEditorElement : null }
  Object.defineProperty(documentEmitter, 'activeElement', {
    get: () => activeElementState.current,
    configurable: true
  })

  const harness = {
    currentSelection,
    selectionNode: paragraph,
    editor: contentEditorElement,
    textarea: textareaEmitter,
    host: hostEmitter,
    document: documentEmitter,
    activeElementState
  }

  const sandbox = {
    ...BASE_MATH,
    document: documentEmitter,
    devicePixelRatio: 2,
    getComputedStyle: (element) => {
      if (element === textareaEmitter) {
        return makeStyle({
          paddingLeft: '12px',
          paddingRight: '12px',
          paddingTop: '10px',
          paddingBottom: '10px',
          lineHeight: '20px'
        })
      }
      return makeStyle()
    },
    matchMedia() {
      return {
        matches: reducedMotion,
        media: '',
        addEventListener() {},
        removeEventListener() {}
      }
    },
    performance: {
      now: () => clock
    },
    requestAnimationFrame(callback) {
      const id = nextRaf
      nextRaf += 1
      raf.set(id, callback)
      return id
    },
    cancelAnimationFrame(id) {
      raf.delete(id)
    },
    setTimeout(callback) {
      const id = nextTimeout
      nextTimeout += 1
      timeouts.set(id, callback)
      return id
    },
    clearTimeout(id) {
      timeouts.delete(id)
    },
    setInterval(callback) {
      const id = nextInterval
      nextInterval += 1
      intervals.add(id)
      return id
    },
    clearInterval(id) {
      intervals.delete(id)
    },
    ResizeObserver: class {
      constructor(callback) {
        this.callback = callback
        this.observed = []
        this.disconnected = false
        observerInstances.push(this)
      }
      observe(element) {
        this.observed.push(element)
      }
      disconnect() {
        this.disconnected = true
      }
    },
    IntersectionObserver: class {
      constructor(callback) {
        this.callback = callback
        this.observed = []
        this.disconnected = false
        observerInstances.push(this)
      }
      observe(element) {
        this.observed.push(element)
      }
      disconnect() {
        this.disconnected = true
      }
    }
  }
  createEmitter(sandbox, 'window')
  sandbox.window = sandbox
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(runtime, sandbox)

  function findListenerCount() {
    const targets = [documentEmitter, sandbox, contentEditorElement, textareaEmitter]
    let count = 0
    for (const target of targets) count += target.__listeners.size
    return count
  }

  return {
    api: sandbox.OrcaCaretGlow,
    sandbox,
    document: documentEmitter,
    body: documentEmitter.body,
    editor: contentEditorElement,
    textarea: textareaEmitter,
    host: hostEmitter,
    calls,
    errors,
    raf,
    intervals,
    observerInstances,
    activeElementState,
    currentSelection,
    textareaState: textareaEmitter,
    get clock() {
      return clock
    },
    setActive(element) {
      activeElementState.current = element
    },
    setText(value) {
      currentSelection.text = value
    },
    setSelectionNode(node) {
      harness.selectionNode = node
    },
    setSelection({
      rect: nextRect,
      collapsed = currentSelection.collapsed,
      text: nextText
    } = {}) {
      if (nextRect) currentSelection.rect = nextRect
      currentSelection.collapsed = collapsed
      if (nextText !== undefined) currentSelection.text = nextText
    },
    listenerCount: findListenerCount,
    pendingRaf() {
      return raf.size
    },
    fire(target, type, extra = {}) {
      target.fire(type, extra)
    },
    dispatchDocument(type, extra = {}) {
      documentEmitter.fire(type, extra)
    },
    flush(now) {
      clock = now
      const pending = [...raf.values()]
      raf.clear()
      for (const callback of pending) {
        try {
          callback(now)
        } catch (error) {
          errors.push(error)
        }
      }
    },
    runFrames(count, start, step = 40) {
      let time = start
      for (let index = 0; index < count; index += 1) {
        time += step
        this.flush(time)
      }
      return time
    }
  }
}

test('attach owns a fixed pointer-transparent canvas and draws the caret layers', () => {
  const harness = makeHarness()
  const { api, body, calls } = harness
  assert.equal(body.children.length, 0)

  const controller = api.attach({ ...api.DEFAULTS, trigger: 'content' })
  assert.ok(controller)
  assert.equal(body.children.length, 1, 'one overlay canvas in document.body')
  const canvas = body.children[0]
  assert.equal(canvas.className, 'pt-caret-glow-canvas')
  assert.equal(canvas.style.position, 'fixed')
  assert.equal(canvas.style.pointerEvents, 'none')
  assert.equal(canvas.style.zIndex, '2147483001')
  assert.equal(canvas.parentNode, body)
  assert.equal(canvas.width, Math.round((600 + 150 + 260) * 2))
  assert.equal(canvas.height, Math.round((48 + 120 + 100) * 2))

  const diagnostics = controller.diagnostics()
  assert.equal(diagnostics.attached, true)
  assert.equal(diagnostics.mode, 'editor')
  assert.equal(diagnostics.active, true)
  assert.equal(diagnostics.focused, true)
  assert.equal(diagnostics.caret.x, 160)
  assert.equal(diagnostics.caret.y, 240)
  assert.equal(diagnostics.caret.height, 20)
  assert.equal(diagnostics.caret.source, 'range')
  assert.equal(diagnostics.dpr, 2, 'DPR is capped at 2')
  assert.equal(diagnostics.style, 'soft-glow')
  assert.equal(diagnostics.theme, 'coolWhite')
  assert.equal(diagnostics.form, 'symmetric')
  assert.equal(diagnostics.paused, false)
  assert.ok(harness.pendingRaf() > 0)

  // A few frames paint the halo, band, trail and core line.
  harness.runFrames(6, 0, 40)
  assert.deepEqual(harness.errors, [])
  assert.ok(controller.diagnostics().frames > 0)
  assert.ok(controller.diagnostics().presence > 0.9)
  for (const call of ['createRadialGradient', 'createLinearGradient', 'fillRect', 'arc']) {
    assert.ok(calls.includes(call), `painted ${call}`)
  }
  controller.dispose()
  assert.equal(controller.disposed, true)
  assert.equal(body.children.length, 0)
  assert.equal(harness.sandbox.__powertoolsCaretGlow, undefined)
})

test('a stale overlay from a crashed controller is removed, not stacked', () => {
  const harness = makeHarness()
  const { api, body, document } = harness
  const controller = api.attach({ ...api.DEFAULTS, trigger: 'content' })
  assert.equal(body.children.length, 1)

  // Simulate an overlay left behind when a previous worker died mid-attach.
  const stale = document.createElement('canvas')
  stale.className = 'pt-caret-glow-canvas'
  body.appendChild(stale)
  assert.equal(body.children.length, 2)

  controller.update({ ...api.DEFAULTS, trigger: 'content', style: 'pulse' })
  assert.equal(body.children.length, 1, 'only the owned overlay remains')
  assert.equal(body.children[0].className, 'pt-caret-glow-canvas')
  controller.dispose()
  assert.equal(body.children.length, 0)
})

test('typing/arrow movement smooths the halo, leaves a trail and settles', () => {
  const harness = makeHarness()
  const { api, document, editor } = harness
  const controller = api.attach({
    ...api.DEFAULTS,
    trigger: 'content',
    style: 'energy-trail',
    smoothing: 55,
    trailLength: 70,
    trailDecay: 30
  })
  let time = harness.runFrames(8, 0, 40)
  assert.ok(controller.diagnostics().presence > 0.95)

  // Caret moves forward one character (appending text).
  harness.setText('hello!')
  harness.setSelection({ rect: rect(176, 240, 0, 20) })
  document.fire('selectionchange')
  harness.fire(editor, 'input')
  const afterMove = controller.diagnostics()
  assert.equal(afterMove.caret.x, 176, 'the target snaps to the new caret')
  assert.ok(afterMove.display.x < 176, 'the rendered halo glides behind the target')
  assert.ok(afterMove.display.x >= 160)
  assert.ok(afterMove.trail >= 1)

  time = harness.runFrames(12, time, 40)
  const settled = controller.diagnostics()
  assert.ok(settled.display.x > 170, 'display interpolates toward the target')
  assert.ok(settled.display.x <= 176)
  assert.ok(settled.trailSegments > 0, 'the movement left an energy trail')
  assert.ok(harness.calls.includes('stroke'), 'trail segments are stroked')
  assert.deepEqual(harness.errors, [])

  // Deleting moves backwards with the same smoothing.
  harness.setText('hello')
  harness.setSelection({ rect: rect(160, 240, 0, 20) })
  document.fire('selectionchange')
  time = harness.runFrames(30, time, 40)
  const back = controller.diagnostics()
  assert.equal(back.caret.x, 160)
  assert.ok(back.display.x < 172, 'the halo glides back toward the deleted char')

  // Arrow jump to a second line: no streak across text, smooth vertical glide.
  harness.setText('hello\nworld')
  harness.setSelection({ rect: rect(108, 260, 0, 20) })
  document.fire('selectionchange')
  const lineJump = controller.diagnostics()
  assert.equal(lineJump.caret.y, 260)
  assert.ok(lineJump.trail <= 1, 'a line jump resets the trail')

  // Clicking snaps the rendered position directly.
  controller.dispose()
})

test('paints every display frame instead of a fixed 30 fps cap', () => {
  const harness = makeHarness()
  const { api } = harness
  const controller = api.attach({ ...api.DEFAULTS, trigger: 'content' })
  // Simulate a 60 Hz display: 10 rAF callbacks 16.7 ms apart. A 30 fps cap
  // (or its skip-two-frames rounding) would paint only about half of them.
  harness.runFrames(10, 0, 1000 / 60)
  const diagnostics = controller.diagnostics()
  assert.equal(diagnostics.frames, 10, 'every animation frame paints')
  assert.deepEqual(harness.errors, [])
  controller.dispose()
})

test('a one-character caret move settles within a few frames', () => {
  const harness = makeHarness()
  const { api, document } = harness
  const controller = api.attach({
    ...api.DEFAULTS,
    trigger: 'content',
    smoothing: 55
  })
  let time = harness.runFrames(4, 0, 1000 / 60)
  assert.equal(controller.diagnostics().display.x, 160)

  harness.setText('hello!')
  harness.setSelection({ rect: rect(176, 240, 0, 20) })
  document.fire('selectionchange')
  assert.equal(controller.diagnostics().caret.x, 176)

  // 16 px in six 60 Hz frames (~100 ms). The previous easing curve retained
  // ~3 px at this point, which is what read as the halo lagging the caret.
  time = harness.runFrames(6, time, 1000 / 60)
  const settled = controller.diagnostics()
  assert.ok(
    Math.abs(settled.display.x - 176) < 1,
    `display caught up (got ${settled.display.x})`
  )
  assert.deepEqual(harness.errors, [])
  controller.dispose()
})

test('visibility restore resumes even when the intersection observer missed', () => {
  const harness = makeHarness()
  const { api } = harness
  const controller = api.attach({ ...api.DEFAULTS, trigger: 'content' })
  harness.runFrames(4, 0, 40)

  // Simulate the observer reporting "not intersecting" and then never
  // delivering a fresh record when the window comes back.
  const intersection = harness.observerInstances[harness.observerInstances.length - 1]
  intersection.callback([{ isIntersecting: false }])
  assert.equal(controller.diagnostics().inView, false)
  assert.equal(controller.diagnostics().paused, true)

  harness.document.visibilityState = 'hidden'
  harness.dispatchDocument('visibilitychange')
  harness.document.visibilityState = 'visible'
  harness.dispatchDocument('visibilitychange')

  const restored = controller.diagnostics()
  assert.equal(restored.inView, true, 'visibility restore clears the stale flag')
  assert.equal(restored.paused, false, 'the animation loop resumes')
  harness.runFrames(3, 0, 40)
  assert.ok(controller.diagnostics().frames > 0)
  assert.deepEqual(harness.errors, [])
  controller.dispose()
})

test('mouse click snaps the caret and does not leave a cross-page trail', () => {
  const harness = makeHarness()
  const { api, editor } = harness
  const controller = api.attach({ ...api.DEFAULTS, trigger: 'content', smoothing: 70 })
  let time = harness.runFrames(8, 0, 40)
  harness.fire(editor, 'pointerdown')
  harness.setSelection({ rect: rect(320, 240, 0, 20) })
  harness.dispatchDocument('selectionchange')
  harness.fire(editor, 'click')
  const clicked = controller.diagnostics()
  assert.equal(clicked.caret.x, 320)
  assert.equal(clicked.display.x, 320, 'click snaps instead of gliding from the old caret')
  assert.ok(clicked.trail <= 1)
  time = harness.runFrames(4, time, 40)
  assert.deepEqual(harness.errors, [])
  controller.dispose()
})

test('blur fades the effect out and stops the animation loop', () => {
  const harness = makeHarness()
  const { api, editor } = harness
  const controller = api.attach({ ...api.DEFAULTS, trigger: 'content' })
  harness.runFrames(6, 0, 40)
  assert.ok(controller.diagnostics().presence > 0.9)

  harness.setActive(null)
  harness.fire(editor, 'blur')
  assert.equal(controller.diagnostics().active, false)
  assert.equal(controller.diagnostics().focused, false)
  assert.ok(controller.diagnostics().paused === false, 'loop keeps running while fading')
  let time = 6 * 40
  for (let index = 0; index < 40 && controller.diagnostics().presence > 0; index += 1) {
    time += 40
    harness.flush(time)
  }
  const after = controller.diagnostics()
  assert.equal(after.presence, 0)
  assert.equal(after.paused, true, 'the loop stops once faded')
  assert.equal(harness.pendingRaf(), 0)
  assert.deepEqual(harness.errors, [])
  controller.dispose()
})

test('empty editor hides on content trigger and focus trigger shows while focused', () => {
  const harness = makeHarness({ text: '' })
  const { api } = harness
  const controller = api.attach({ ...api.DEFAULTS, trigger: 'content' })
  assert.equal(controller.diagnostics().active, false)
  assert.equal(controller.diagnostics().presence, 0)
  assert.equal(harness.pendingRaf(), 0)
  assert.equal(controller.diagnostics().paused, true)

  controller.update({ ...api.DEFAULTS, trigger: 'focus' })
  assert.equal(controller.diagnostics().active, true)
  assert.ok(harness.pendingRaf() > 0)

  controller.update({ ...api.DEFAULTS, trigger: 'content' })
  assert.equal(controller.diagnostics().active, false)
  assert.equal(harness.pendingRaf(), 0)
  controller.dispose()
})

test('non-collapsed selection hides the caret glow', () => {
  const harness = makeHarness()
  const { api, document } = harness
  const controller = api.attach({ ...api.DEFAULTS, trigger: 'content' })
  let time = harness.runFrames(6, 0, 40)
  assert.ok(controller.diagnostics().presence > 0.9)

  harness.setSelection({ collapsed: false })
  document.fire('selectionchange')
  const selected = controller.diagnostics()
  assert.equal(selected.selectionCollapsed, false)
  assert.equal(selected.caret, null)
  assert.equal(selected.active, true)
  assert.equal(selected.paused, false, 'fades out while selection is active')
  for (let index = 0; index < 40 && controller.diagnostics().presence > 0; index += 1) {
    time += 40
    harness.flush(time)
  }
  assert.equal(controller.diagnostics().presence, 0)

  // Collapsing the selection again brings the glow back.
  harness.setSelection({ collapsed: true })
  document.fire('selectionchange')
  assert.equal(controller.diagnostics().selectionCollapsed, true)
  assert.ok(harness.pendingRaf() > 0)
  controller.dispose()
})

test('reduced motion paints a static glow with no trail or particles', () => {
  const harness = makeHarness({ reducedMotion: true })
  const { api, calls, document } = harness
  const controller = api.attach({
    ...api.DEFAULTS,
    trigger: 'content',
    style: 'stardust',
    particleDensity: 100
  })
  const first = controller.diagnostics()
  assert.equal(first.reducedMotion, true)
  assert.equal(first.paused, true)
  assert.equal(first.staticDraws, 1)
  assert.equal(first.particles, 0)
  assert.equal(first.particlesDrawn, 0)
  assert.equal(first.trail, 0)
  assert.equal(harness.pendingRaf(), 0)
  assert.ok(calls.includes('fillRect'), 'static glow painted once')
  assert.deepEqual(harness.errors, [])

  harness.setSelection({ rect: rect(200, 240, 0, 20) })
  document.fire('selectionchange')
  const next = controller.diagnostics()
  assert.equal(next.staticDraws, 2, 'caret changes redraw statically')
  assert.equal(next.caret.x, 200)
  assert.equal(next.particlesDrawn, 0)
  assert.equal(harness.pendingRaf(), 0)

  // Blur clears the static canvas immediately.
  harness.setActive(null)
  harness.fire(harness.editor, 'blur')
  assert.equal(controller.diagnostics().presence, 0)
  assert.equal(controller.diagnostics().staticDraws, 2)
  controller.dispose()
})

test('every style draws and pixel/stardust expose their own fields', () => {
  const harness = makeHarness()
  const { api } = harness
  const controller = api.attach({
    ...api.DEFAULTS,
    trigger: 'content',
    style: 'soft-glow',
    particleDensity: 90
  })
  let time = 0
  for (const style of CARET_GLOW_STYLES) {
    controller.update({ ...api.DEFAULTS, trigger: 'content', style, particleDensity: 90 })
    time = harness.runFrames(12, time, 40)
    const diagnostics = controller.diagnostics()
    assert.equal(diagnostics.style, style)
    assert.ok(diagnostics.frames > 0, `${style} painted frames`)
    assert.deepEqual(harness.errors, [], `${style} drew without errors`)
    if (style === 'pixel') assert.ok(diagnostics.blocksDrawn > 0)
    if (style === 'stardust') assert.ok(diagnostics.particles > 0)
  }
  controller.update({ ...api.DEFAULTS, trigger: 'content', style: 'liquid-light' })
  time = harness.runFrames(10, time, 40)
  assert.equal(controller.diagnostics().style, 'liquid-light')
  assert.deepEqual(harness.errors, [])
  controller.dispose()
})

test('update reuses the controller and disabling disposes the overlay', () => {
  const harness = makeHarness()
  const { api, body, sandbox } = harness
  const controller = api.attach({ ...api.DEFAULTS, trigger: 'content' })
  assert.equal(body.children.length, 1)
  const again = api.attach({ ...api.DEFAULTS, trigger: 'content', theme: 'blueViolet' })
  assert.equal(again, controller, 'attach is idempotent')
  assert.equal(body.children.length, 1)
  assert.equal(controller.diagnostics().theme, 'blueViolet')

  controller.update({ ...api.DEFAULTS, enabled: false })
  assert.equal(controller.disposed, true)
  assert.equal(body.children.length, 0)
  assert.equal(sandbox.__powertoolsCaretGlow, undefined)
  assert.equal(harness.listenerCount(), 0, 'all listeners removed')
  assert.equal(harness.intervals.size, 0, 'discovery interval cleared')
  assert.ok(harness.observerInstances.every((observer) => observer.disconnected))
})

test('composer replacement is rediscovered and rebound', () => {
  const harness = makeHarness()
  const { api, document, editor } = harness
  const controller = api.attach({ ...api.DEFAULTS, trigger: 'content' })
  assert.equal(editor.__listeners.size > 0, true)
  const replacement = createEmitter(
    {
      tagName: 'DIV',
      nodeType: 1,
      isContentEditable: true,
      classList: { contains: () => false },
      getAttribute: () => 'true',
      textContent: 'replaced',
      contains(node) {
        return node === replacement
      },
      getBoundingClientRect: () => rect(120, 260, 580, 44)
    },
    'replacement-editor'
  )
  document.querySelector = (selector) =>
    selector.includes('prompt-editor') ? replacement : null
  harness.setSelectionNode(replacement)
  harness.setSelection({ rect: rect(180, 282, 0, 20) })
  document.fire('selectionchange')
  const diagnostics = controller.diagnostics()
  assert.equal(diagnostics.attached, true)
  assert.equal(diagnostics.caret.x, 180)
  assert.equal(editor.__listeners.size, 0, 'the replaced editor lost its listeners')
  controller.dispose()
  assert.equal(replacement.__listeners.size, 0)
  assert.equal(harness.listenerCount(), 0)
})

test('preview mode attaches the same runtime to a textarea host in isolation', () => {
  const harness = makeHarness({ focused: false, text: '' })
  const { api, sandbox, body, textarea, host } = harness
  assert.equal(harness.sandbox.__powertoolsCaretGlow, undefined)

  textarea.value = ''
  textarea.selectionStart = 0
  textarea.selectionEnd = 0
  const controller = api.attach(
    { ...api.DEFAULTS, enabled: true, trigger: 'content', style: 'aurora' },
    { editor: textarea, host, preview: true }
  )
  assert.ok(controller)
  assert.equal(controller.preview, true)
  assert.equal(sandbox.__powertoolsCaretGlow, undefined, 'preview is not the global singleton')
  assert.equal(body.children.length, 0, 'preview canvas never enters document.body')
  assert.equal(host.children.length, 1)
  const canvas = host.children[0]
  assert.equal(canvas.className, 'pt-caret-glow-canvas')
  assert.equal(canvas.style.position, 'absolute')
  assert.equal(canvas.style.pointerEvents, 'none')
  assert.equal(canvas.style.zIndex, '2')

  const diagnostics = controller.diagnostics()
  assert.equal(diagnostics.mode, 'preview')
  assert.equal(diagnostics.attached, true)
  assert.equal(diagnostics.focused, false, 'the preview does not take focus')
  assert.equal(diagnostics.active, true)
  assert.equal(diagnostics.style, 'aurora')
  assert.equal(diagnostics.caret.source, 'mirror')
  // preview textarea rect is 30,40; mirror marker offset is (24,12) from mirror
  assert.equal(diagnostics.caret.x, 30 + 24)
  assert.equal(diagnostics.caret.y, 40 + 12)

  controller.update({
    ...api.DEFAULTS,
    enabled: true,
    trigger: 'focus',
    style: 'pixel',
    theme: 'sunset'
  })
  assert.equal(controller.diagnostics().style, 'pixel')
  assert.equal(controller.diagnostics().theme, 'sunset')
  assert.equal(controller.diagnostics().active, true, 'focus trigger is only enforced for real inputs')
  Object.assign(textarea, { value: 'preview', selectionStart: 1, selectionEnd: 4 })
  controller.refresh()
  assert.equal(controller.diagnostics().caret.source, 'mirror')
  assert.deepEqual([textarea.selectionStart, textarea.selectionEnd], [1, 4])
  harness.runFrames(6, 0, 40)
  assert.deepEqual(harness.errors, [])
  assert.ok(controller.diagnostics().frames > 0)

  controller.dispose()
  assert.equal(host.children.length, 0)
  assert.equal(harness.listenerCount(), 0)
})

test('preview and global controllers dispose independently', () => {
  const harness = makeHarness({ focused: true, text: 'hello' })
  const { api, sandbox, body, textarea, host } = harness
  const globalController = api.attach({ ...api.DEFAULTS, trigger: 'content' })
  assert.equal(body.children.length, 1)
  harness.setActive(textarea)
  const previewController = api.attach(
    { ...api.DEFAULTS, enabled: true, trigger: 'focus' },
    { editor: textarea, host, preview: true }
  )
  assert.notEqual(previewController, globalController)
  assert.equal(host.children.length, 1)
  previewController.dispose()
  assert.equal(host.children.length, 0)
  assert.equal(body.children.length, 1, 'global canvas survives preview disposal')
  assert.equal(sandbox.__powertoolsCaretGlow, globalController)
  globalController.dispose()
  assert.equal(body.children.length, 0)
  assert.equal(harness.listenerCount(), 0)
})

/* -- injector bridge ------------------------------------------------------ */

test('caret glow bridge injects settings, disposal and bootstrap cleanup', () => {
  assert.equal(caretGlowEnabled({ caretGlow: true }), true)
  assert.equal(caretGlowEnabled({ caretGlow: false }), false)
  assert.equal(caretGlowEnabled({}), false)

  assert.deepEqual(caretGlowConfigFromUi({}), {
    enabled: false,
    style: 'soft-glow',
    theme: 'coolWhite',
    color: '#c4b5fd',
    form: 'symmetric',
    trigger: 'content',
    width: 2,
    brightness: 88,
    innerGlow: 65,
    outerGlow: 55,
    trailLength: 45,
    trailDecay: 55,
    particleDensity: 45,
    breathRate: 0.6,
    opacity: 95,
    smoothing: 55
  })

  const source = buildCaretGlowSource({
    caretGlow: true,
    caretGlowStyle: 'stardust',
    caretGlowTheme: 'custom',
    caretGlowColor: '#AABBCC',
    caretGlowForm: 'bidirectional',
    caretGlowTrigger: 'focus',
    caretGlowWidth: 3,
    caretGlowTrailLength: 80
  })
  assert.match(source, /OrcaCaretGlow/)
  assert.match(source, /window\.__powertoolsCaretGlow = engine\.attach\(settings\)/)
  assert.match(source, /prefers-reduced-motion/)
  assert.match(source, /ResizeObserver/)
  assert.match(source, /IntersectionObserver/)
  assert.match(source, /requestAnimationFrame/)
  assert.match(source, /pt-caret-glow-canvas/)
  assert.match(source, /"style":"stardust"/)
  assert.match(source, /"theme":"custom"/)
  assert.match(source, /"color":"#AABBCC"/)
  assert.match(source, /"form":"bidirectional"/)
  assert.match(source, /"trigger":"focus"/)
  assert.match(source, /"width":3/)
  assert.match(source, /"trailLength":80/)

  const dispose = buildCaretGlowDisposeSource()
  assert.match(dispose, /__powertoolsCaretGlow\?\.dispose\?\.\(\)/)
  assert.match(dispose, /delete window\.__powertoolsCaretGlow/)
  assert.match(dispose, /\.pt-caret-glow-canvas/)

  const base = {
    compact: false,
    userBubble: false,
    composerBeam: false,
    sendEffect: false,
    approvalEffect: 'off',
    statusEffect: 'off',
    sidebarBeam: false,
    composerSkin: false,
    frostSnow: false,
    appBackground: false,
    customCss: '',
    metal: {
      enabled: false,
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
    }
  }
  const enabled = buildSource({ ...base, caretGlow: true, caretGlowStyle: 'pulse' })
  assert.match(enabled, /powertools-caret-glow/)
  assert.match(enabled, /OrcaCaretGlow/)
  assert.match(enabled, /"powertoolsCaretGlow":"on"/)
  assert.match(enabled, /"powertoolsCaretGlowStyle":"pulse"/)
  assert.match(enabled, /"powertoolsCaretGlowTheme":"coolWhite"/)
  assert.match(enabled, /"powertoolsCaretGlowForm":"symmetric"/)
  assert.match(enabled, /"powertoolsCaretGlowTrigger":"content"/)

  const disabled = buildSource({ ...base, caretGlow: false })
  assert.match(disabled, /localStorage\.removeItem\('powertools-caret-glow'\)/)
  assert.match(disabled, /__powertoolsCaretGlow\?\.dispose\?\.\(\)/)
  assert.match(disabled, /\.pt-caret-glow-canvas/)
  assert.match(disabled, /powertoolsCaretGlow/)
  assert.match(disabled, /powertoolsCaretGlowStyle/)
  assert.match(disabled, /powertoolsCaretGlowTrigger/)

  // Bootstrap carries the runtime and restores the stored settings on reload.
  assert.match(enabled, /localStorage\.setItem\('powertools-caret-glow'/)
  const bootstrap = readFileSync(
    new URL('../../tools/ui-inject.mjs', import.meta.url),
    'utf8'
  )
  assert.match(bootstrap, /CARET_GLOW_RUNTIME_SOURCE/)
  assert.match(bootstrap, /localStorage\.getItem\('powertools-caret-glow'\)/)
})

/* -- panel static wiring -------------------------------------------------- */

function panelMessages() {
  const start = html.indexOf('const MESSAGES = {')
  const end = html.indexOf('const RANGE_OPTIONS')
  const source = html.slice(start + 'const MESSAGES = '.length, end).trim()
  return new Function(`return (${source})`)()
}

function panelResetDefaults() {
  const start = html.indexOf('const RESET_DEFAULTS = {')
  const end = html.indexOf('const UI_CONFIG_KEYS')
  const source = html.slice(start + 'const RESET_DEFAULTS = '.length, end).trim()
  return new Function(`return (${source})`)()
}

test('panel exposes the Caret Glow card, detail group, controls and preview', () => {
  assert.match(html, /data-effect-card="caretGlow"/)
  assert.match(html, /data-effect-detail="groupCaretGlow"/)
  assert.match(html, /id="groupCaretGlow"/)
  assert.match(html, /id="uiCaretGlow"[^>]*type="checkbox"/)
  assert.match(html, /data-reset="caretGlow"/)
  assert.match(html, /<script src="caret-glow\.js"><\/script>/)
  assert.match(html, /key: 'caretGlow'/)
  assert.match(html, /groupCaretGlow: \['groupCaretGlow'\]/)
  assert.match(html, /id="uiCaretGlowPreview"/)
  assert.match(html, /id="uiCaretGlowPreviewStage"/)
  assert.match(html, /<textarea[\s\S]*?id="uiCaretGlowPreview"/)
  assert.match(html, /id="uiCaretGlowColor"[^>]*type="text"/)
  assert.match(html, /maxlength="7"/)
  for (const id of [
    'uiCaretGlowStyle',
    'uiCaretGlowTheme',
    'uiCaretGlowForm',
    'uiCaretGlowTrigger',
    'uiCaretGlowWidth',
    'uiCaretGlowWidthValue',
    'uiCaretGlowBrightness',
    'uiCaretGlowBrightnessValue',
    'uiCaretGlowInnerGlow',
    'uiCaretGlowInnerGlowValue',
    'uiCaretGlowOuterGlow',
    'uiCaretGlowOuterGlowValue',
    'uiCaretGlowTrailLength',
    'uiCaretGlowTrailLengthValue',
    'uiCaretGlowTrailDecay',
    'uiCaretGlowTrailDecayValue',
    'uiCaretGlowParticleDensity',
    'uiCaretGlowParticleDensityValue',
    'uiCaretGlowBreathRate',
    'uiCaretGlowBreathRateValue',
    'uiCaretGlowOpacity',
    'uiCaretGlowOpacityValue',
    'uiCaretGlowSmoothing',
    'uiCaretGlowSmoothingValue'
  ]) {
    assert.equal(html.split(`id="${id}"`).length - 1, 1, `exactly one #${id}`)
  }
  for (const id of [
    'uiCaretGlowStyle',
    'uiCaretGlowTheme',
    'uiCaretGlowForm',
    'uiCaretGlowTrigger'
  ]) {
    assert.match(
      html,
      new RegExp(`id="${id}"[^>]*role="radiogroup"`),
      `${id} is a capsule pill group`
    )
  }
  assert.match(css, /\.caret-glow-preview__stage\s*\{[^}]*position:\s*relative/)
  assert.match(css, /\.caret-glow-preview__editor\s*\{/)
  assert.match(css, /\.caret-glow-options\s*\{/)

  // i18n keys exist in both languages and are referenced by the panel.
  const messages = panelMessages()
  const zh = messages['zh-CN']
  const en = messages.en
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort())
  for (const key of [
    'caretGlow',
    'caretGlowHint',
    'effectCaretGlowDesc',
    'caretGlowPreview',
    'caretGlowPreviewHint',
    'caretGlowPreviewPlaceholder',
    'caretGlowStyle',
    'caretGlowStyleSoftGlow',
    'caretGlowStyleEnergyTrail',
    'caretGlowStyleStardust',
    'caretGlowStylePulse',
    'caretGlowStyleAurora',
    'caretGlowStylePixel',
    'caretGlowStyleLiquidLight',
    'caretGlowTheme',
    'caretGlowThemeCoolWhite',
    'caretGlowThemeBlueViolet',
    'caretGlowThemeIceBlue',
    'caretGlowThemeAurora',
    'caretGlowThemeSunset',
    'caretGlowThemeRainbow',
    'caretGlowThemeCustom',
    'caretGlowColor',
    'caretGlowForm',
    'caretGlowFormSymmetric',
    'caretGlowFormDirectional',
    'caretGlowFormBidirectional',
    'caretGlowFormFocused',
    'caretGlowTrigger',
    'caretGlowTriggerContent',
    'caretGlowTriggerFocus',
    'caretGlowAdvanced',
    'caretGlowWidth',
    'caretGlowWidthValue',
    'caretGlowBrightness',
    'caretGlowBrightnessValue',
    'caretGlowInnerGlow',
    'caretGlowInnerGlowValue',
    'caretGlowOuterGlow',
    'caretGlowOuterGlowValue',
    'caretGlowTrailLength',
    'caretGlowTrailLengthValue',
    'caretGlowTrailDecay',
    'caretGlowTrailDecayValue',
    'caretGlowParticleDensity',
    'caretGlowParticleDensityValue',
    'caretGlowBreathRate',
    'caretGlowBreathRateValue',
    'caretGlowOpacity',
    'caretGlowOpacityValue',
    'caretGlowSmoothing',
    'caretGlowSmoothingValue'
  ]) {
    assert.ok(key in zh, `zh-CN defines ${key}`)
    assert.ok(key in en, `en defines ${key}`)
  }
  assert.equal(zh.caretGlow, '光标光效')
  assert.equal(en.caretGlow, 'Caret Glow')

  // Reset defaults mirror the typed config defaults.
  const defaults = panelResetDefaults().caretGlow
  for (const key of Object.keys(CARET_GLOW_DEFAULTS)) {
    assert.equal(defaults[key], CARET_GLOW_DEFAULTS[key], `reset ${key}`)
  }
  const keys = html.slice(html.indexOf('const UI_CONFIG_KEYS'), html.indexOf('const ARIA_LABELS'))
  for (const key of Object.keys(CARET_GLOW_DEFAULTS)) {
    assert.ok(keys.includes(`'${key}'`), `UI_CONFIG_KEYS includes ${key}`)
  }
  for (const [key, id] of [
    ['caretGlowWidth', 'uiCaretGlowWidth'],
    ['caretGlowBrightness', 'uiCaretGlowBrightness'],
    ['caretGlowInnerGlow', 'uiCaretGlowInnerGlow'],
    ['caretGlowOuterGlow', 'uiCaretGlowOuterGlow'],
    ['caretGlowTrailLength', 'uiCaretGlowTrailLength'],
    ['caretGlowTrailDecay', 'uiCaretGlowTrailDecay'],
    ['caretGlowParticleDensity', 'uiCaretGlowParticleDensity'],
    ['caretGlowBreathRate', 'uiCaretGlowBreathRate'],
    ['caretGlowOpacity', 'uiCaretGlowOpacity'],
    ['caretGlowSmoothing', 'uiCaretGlowSmoothing']
  ]) {
    assert.match(
      html,
      new RegExp(
        `bindRange\\(\\s*'${id}',\\s*'${id}Value',\\s*'${key}'`
      ),
      `${id} is wired to a bounded slider`
    )
  }
  assert.match(html, /function caretGlowEngineConfig\(config\)/)
  assert.match(html, /function ensureCaretGlowPreview\(config\)/)
  assert.match(html, /function updateCaretGlowPreview\(config\)/)
  assert.match(html, /function previewCaretGlowPatch\(patch\)/)
  assert.match(html, /api\.attach\(caretGlowEngineConfig\(config\), \{\s*editor,\s*host: stage,\s*preview: true\s*\}\)/)
  assert.match(html, /state\.caretGlowPreview\?\.dispose\?\.\(\)/)
  assert.match(html, /scheduleUiSave\(\{ caretGlowColor: value \}\)/)
})

/* -- panel dynamic preview wiring ----------------------------------------- */

const PANEL_BASE_CONFIG = {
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
  frostSnow: false,
  caretGlow: false,
  caretGlowStyle: 'soft-glow',
  caretGlowTheme: 'coolWhite',
  caretGlowColor: '#c4b5fd',
  caretGlowForm: 'symmetric',
  caretGlowTrigger: 'content',
  caretGlowWidth: 2,
  caretGlowBrightness: 88,
  caretGlowInnerGlow: 65,
  caretGlowOuterGlow: 55,
  caretGlowTrailLength: 45,
  caretGlowTrailDecay: 55,
  caretGlowParticleDensity: 45,
  caretGlowBreathRate: 0.6,
  caretGlowOpacity: 95,
  caretGlowSmoothing: 55,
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

function mountPanel() {
  const uiCalls = []
  const handlers = {}
  const controller = {
    updates: [],
    disposed: false,
    update(settings) {
      this.updates.push(settings)
      return this
    },
    dispose() {
      this.disposed = true
    },
    refresh() {},
    diagnostics() {
      return {}
    }
  }
  const attaches = []
  let current = {
    config: { ...PANEL_BASE_CONFIG },
    status: { connected: true, appliedAt: 1, targets: 2, error: null },
    skins: [],
    metalMaterials: [],
    metalParams: [],
    injectorPath: '/tmp/ui-inject.mjs',
    launchCommand: 'node ui-inject.mjs --watch'
  }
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
      window.OrcaCaretGlow = {
        version: 1,
        attach(settings, options) {
          attaches.push({ settings, options })
          return controller
        }
      }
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
            uiCalls.push({ name, payload })
            if (name === 'ui.get') return current
            if (name === 'ui.status.get') return current.status
            if (name === 'ui.set') {
              current = { ...current, config: { ...current.config, ...payload } }
              return current
            }
            throw new Error(`unexpected request ${name}`)
          }
        }
      }
    }
  })
  return {
    dom,
    controller,
    attaches,
    uiCalls,
    handlers,
    getState: () => current
  }
}

async function waitFor(predicate, label) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (predicate()) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error(`timed out waiting for ${label}`)
}

test('panel preview attaches to the preview textarea and follows config changes', async (t) => {
  const harness = mountPanel()
  t.after(() => harness.dom.window.close())
  const { window } = harness.dom
  const doc = window.document
  await waitFor(
    () => doc.getElementById('effectsSummary').textContent.includes('已启用 8 项'),
    'initial ui render'
  )

  // renderUi attached the preview runtime once, to the isolated preview editor.
  assert.equal(harness.attaches.length, 1)
  const attach = harness.attaches[0]
  assert.equal(attach.settings.enabled, true, 'preview stays live independent of the master switch')
  assert.equal(attach.settings.style, 'soft-glow')
  assert.equal(attach.options.preview, true)
  assert.equal(attach.options.editor, doc.getElementById('uiCaretGlowPreview'))
  assert.equal(attach.options.host, doc.getElementById('uiCaretGlowPreviewStage'))
  assert.equal(attach.options.editor.tagName, 'TEXTAREA')

  // Opening the detail panel keeps the same controller and syncs the preview.
  doc.querySelector('[data-effect-detail="groupCaretGlow"]').click()
  assert.equal(doc.getElementById('effectDetail').hidden, false)
  assert.equal(doc.getElementById('groupCaretGlow').hidden, false)
  assert.equal(harness.attaches.length, 1)
  assert.ok(harness.controller.updates.length >= 1)

  // Capsule buttons update the preview immediately and persist through ui.set.
  const pixel = doc.querySelector('#uiCaretGlowStyle [data-value="pixel"]')
  assert.ok(pixel, 'style pill rendered')
  pixel.click()
  await waitFor(
    () => harness.uiCalls.some((call) => call.name === 'ui.set' && call.payload.caretGlowStyle === 'pixel'),
    'style save'
  )
  assert.equal(harness.controller.updates.at(-1).style, 'pixel')

  const sunset = doc.querySelector('#uiCaretGlowTheme [data-value="sunset"]')
  sunset.click()
  await waitFor(
    () => harness.controller.updates.at(-1).theme === 'sunset',
    'theme preview'
  )
  const focused = doc.querySelector('#uiCaretGlowForm [data-value="focused"]')
  focused.click()
  await waitFor(
    () => harness.controller.updates.at(-1).form === 'focused',
    'form preview'
  )
  const focusTrigger = doc.querySelector('#uiCaretGlowTrigger [data-value="focus"]')
  focusTrigger.click()
  await waitFor(
    () => harness.controller.updates.at(-1).trigger === 'focus',
    'trigger preview'
  )

  // Sliders preview immediately while dragging (before the debounce save).
  const density = doc.getElementById('uiCaretGlowParticleDensity')
  density.value = '80'
  density.dispatchEvent(new window.Event('input', { bubbles: true }))
  assert.equal(harness.controller.updates.at(-1).particleDensity, 80)
  const width = doc.getElementById('uiCaretGlowWidth')
  width.value = '4.5'
  width.dispatchEvent(new window.Event('input', { bubbles: true }))
  assert.equal(harness.controller.updates.at(-1).width, 4.5)

  // Hex colour input updates valid colours only and resets bad ones on change.
  const color = doc.getElementById('uiCaretGlowColor')
  color.value = '#12'
  color.dispatchEvent(new window.Event('input', { bubbles: true }))
  assert.notEqual(harness.controller.updates.at(-1).color, '#12')
  color.value = '#123456'
  color.dispatchEvent(new window.Event('input', { bubbles: true }))
  assert.equal(harness.controller.updates.at(-1).color, '#123456')
  color.value = 'oops'
  color.dispatchEvent(new window.Event('change', { bubbles: true }))
  assert.equal(color.value, '#123456')

  // The hub card toggle writes the master switch.
  const toggle = doc.querySelector('[data-effect-toggle="caretGlow"]')
  toggle.checked = true
  toggle.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor(
    () => doc.querySelector('[data-effect-state="caretGlow"]').textContent === '已开启',
    'caretGlow toggle on'
  )
  assert.ok(
    harness.uiCalls.some((call) => call.name === 'ui.set' && call.payload.caretGlow === true)
  )

  // Reset restores every Caret Glow default.
  doc.querySelector('[data-reset="caretGlow"]').click()
  await waitFor(
    () =>
      harness.uiCalls.some(
        (call) =>
          call.name === 'ui.set' &&
          call.payload.caretGlow === false &&
          call.payload.caretGlowStyle === 'soft-glow' &&
          call.payload.caretGlowSmoothing === 55
      ),
    'reset group save'
  )

  // Closing the panel disposes the preview controller.
  window.dispatchEvent(new window.Event('pagehide'))
  assert.equal(harness.controller.disposed, true)
})
