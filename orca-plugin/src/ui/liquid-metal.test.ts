import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  METAL_DEFAULTS,
  METAL_MATERIALS,
  METAL_PARAM_RANGES,
  describeMetal,
  getMetalMaterial,
  resolveMetalConfig,
  sanitizeMetalConfig,
  visibleMetalParams
} from './liquid-metal'

const HEX = /^#[0-9a-f]{6}$/i

test('defines eight distinct, valid materials with colour swatches', () => {
  assert.equal(METAL_MATERIALS.length, 8)
  const ids = new Set()
  for (const material of METAL_MATERIALS) {
    assert.ok(!ids.has(material.id), `unique material id ${material.id}`)
    ids.add(material.id)
    assert.match(material.labelKey, /^metalMaterial[A-Z]/)
    for (const key of ['base', 'deep', 'tintA', 'tintB', 'highlight'] as const) {
      assert.match(material[key], HEX, `${material.id}.${key} is a hex colour`)
    }
    assert.ok(material.roughness >= 0 && material.roughness <= 1)
    assert.ok(material.dispersion >= 0 && material.dispersion <= 1)
    assert.match(material.swatch, /gradient\(/)
  }
  assert.equal(METAL_DEFAULTS.material, 'liquid-silver')
  assert.equal(getMetalMaterial('color-chrome').id, 'color-chrome')
  // Unknown ids fall back to the first material instead of returning undefined.
  assert.equal(getMetalMaterial('missing').id, 'liquid-silver')
})

test('sanitises enums, booleans and every numeric range', () => {
  const config = sanitizeMetalConfig({
    enabled: false,
    component: 'text',
    material: 'liquid-gold',
    surface: 'full',
    motion: 'wave',
    trigger: 'working',
    glow: false,
    reflection: false,
    cursorReflection: false,
    neighborReflection: false,
    deform: false,
    reflectionStrength: 5,
    highlightBrightness: -2,
    roughness: 2,
    edgeThickness: 99,
    glowRange: -10,
    dispersion: 3,
    flowSpeed: 99,
    deformStrength: -1,
    neighborDistance: 999,
    cursorRange: 999
  })
  assert.equal(config.enabled, false)
  assert.equal(config.component, 'text')
  assert.equal(config.material, 'liquid-gold')
  assert.equal(config.surface, 'full')
  assert.equal(config.motion, 'wave')
  assert.equal(config.trigger, 'working')
  assert.equal(config.glow, false)
  assert.equal(config.reflection, false)
  assert.equal(config.cursorReflection, false)
  assert.equal(config.neighborReflection, false)
  assert.equal(config.deform, false)
  for (const key of Object.keys(METAL_PARAM_RANGES) as (keyof typeof METAL_PARAM_RANGES)[]) {
    const range = METAL_PARAM_RANGES[key]
    assert.ok(config[key] >= range.min && config[key] <= range.max, `${key} is clamped`)
  }
  assert.equal(config.reflectionStrength, 1)
  assert.equal(config.highlightBrightness, 0)
  assert.equal(config.roughness, 1)
  assert.equal(config.edgeThickness, 8)
  assert.equal(config.glowRange, 0)
  assert.equal(config.dispersion, 1)
  assert.equal(config.flowSpeed, 2.5)
  assert.equal(config.deformStrength, 0)
  assert.equal(config.neighborDistance, 160)
  assert.equal(config.cursorRange, 240)
})

test('unknown enum members fall back instead of leaking through', () => {
  const config = sanitizeMetalConfig({
    component: 'triangle',
    material: 'unobtainium',
    surface: 'chrome',
    motion: 'spin',
    trigger: 'never'
  })
  assert.equal(config.component, METAL_DEFAULTS.component)
  assert.equal(config.material, METAL_DEFAULTS.material)
  assert.equal(config.surface, METAL_DEFAULTS.surface)
  assert.equal(config.motion, METAL_DEFAULTS.motion)
  assert.equal(config.trigger, METAL_DEFAULTS.trigger)
})

test('non-objects and partial patches keep the fallback configuration', () => {
  const base = sanitizeMetalConfig({ component: 'badge' }, { ...METAL_DEFAULTS, roughness: 0.5 })
  assert.equal(base.component, 'badge')
  assert.equal(base.roughness, 0.5)
  assert.equal(sanitizeMetalConfig(null, METAL_DEFAULTS).component, 'circle')
  assert.equal(sanitizeMetalConfig('nope', METAL_DEFAULTS).material, 'liquid-silver')
  assert.equal(sanitizeMetalConfig([], METAL_DEFAULTS).enabled, true)
})

test('parameter visibility follows component, surface, light and motion', () => {
  const all = visibleMetalParams(sanitizeMetalConfig({}))
  assert.ok(all.includes('reflectionStrength'))
  assert.ok(all.includes('edgeThickness'))
  assert.ok(all.includes('flowSpeed'))

  const text = visibleMetalParams(sanitizeMetalConfig({ component: 'text' }))
  assert.ok(!text.includes('edgeThickness'), 'text has no ring edge')

  const highlight = visibleMetalParams(sanitizeMetalConfig({ surface: 'highlight' }))
  assert.ok(!highlight.includes('edgeThickness'), 'highlight-only has no ring')

  const staticMotion = visibleMetalParams(sanitizeMetalConfig({ motion: 'static' }))
  assert.ok(!staticMotion.includes('flowSpeed'))

  const noGlow = visibleMetalParams(sanitizeMetalConfig({ glow: false }))
  assert.ok(!noGlow.includes('glowRange'))

  const noNeighbour = visibleMetalParams(sanitizeMetalConfig({ neighborReflection: false }))
  assert.ok(!noNeighbour.includes('neighborDistance'))

  const noCursor = visibleMetalParams(
    sanitizeMetalConfig({ cursorReflection: false, deform: false })
  )
  assert.ok(!noCursor.includes('cursorRange'))

  // A material without dispersion hides the dispersion slider.
  const flat = visibleMetalParams(sanitizeMetalConfig({}), {
    ...METAL_MATERIALS[0],
    dispersion: 0
  })
  assert.ok(!flat.includes('dispersion'))
})

test('resolveMetalConfig returns the material descriptor and a stable description', () => {
  const resolved = resolveMetalConfig({ material: 'aurora-metal', component: 'icon' })
  assert.equal(resolved.config.material, 'aurora-metal')
  assert.equal(resolved.material.id, 'aurora-metal')
  assert.match(resolved.material.swatch, /gradient\(/)
  assert.equal(describeMetal(resolved.config), 'icon/aurora-metal/border/ring-sweep')
})
