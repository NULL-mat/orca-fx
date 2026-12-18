import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  METAL_DEFAULTS,
  METAL_MATERIALS,
  METAL_MOTIONS,
  METAL_PARAM_RANGES,
  METAL_SURFACES,
  METAL_TRIGGERS,
  describeMetal,
  getMetalMaterial,
  resolveMetalConfig,
  resolveMetalRoughness,
  sanitizeMetalConfig,
  visibleMetalParams
} from './liquid-metal'

const HEX = /^#[0-9a-f]{6}$/i

test('defines eight distinct materials with colour swatches and render data', () => {
  assert.equal(METAL_MATERIALS.length, 8)
  const ids = new Set()
  for (const material of METAL_MATERIALS) {
    assert.ok(!ids.has(material.id), `unique material id ${material.id}`)
    ids.add(material.id)
    assert.match(material.labelKey, /^metalMaterial[A-Z]/)
    for (const key of ['base', 'deep', 'tintA', 'tintB', 'highlight'] as const) {
      assert.match(material[key], HEX, `${material.id}.${key} is a hex colour`)
    }
    assert.equal(material.tint.length, 3)
    for (const channel of material.tint) {
      assert.ok(channel >= 0 && channel <= 1, `${material.id} tint channel in range`)
    }
    assert.ok(material.roughness >= 0 && material.roughness <= 1)
    assert.ok(material.dispersion >= 0 && material.dispersion <= 1)
    assert.ok(material.bend >= 0 && material.bend <= 1)
    assert.ok(material.grain >= 0 && material.grain <= 1)
    assert.match(material.swatch, /gradient\(/)
  }
  assert.deepEqual(
    METAL_MATERIALS.map((material) => material.id),
    ['silver', 'chrome', 'chromatic', 'titanium', 'gold', 'dark', 'brushed', 'aurora']
  )
  // The key physical differences are explicit, not just hues.
  assert.ok(getMetalMaterial('chrome').roughness < getMetalMaterial('silver').roughness)
  assert.ok(getMetalMaterial('brushed').roughness > getMetalMaterial('titanium').roughness)
  assert.ok(getMetalMaterial('chromatic').dispersion > 0.5)
  assert.ok(getMetalMaterial('aurora').dispersion > 0.5)
  assert.equal(getMetalMaterial('brushed').grain, 1)
  assert.equal(METAL_DEFAULTS.material, 'silver')
  assert.equal(METAL_DEFAULTS.surface, 'rim')
  assert.equal(METAL_DEFAULTS.motion, 'flow')
  assert.equal(METAL_DEFAULTS.roughness, null)
  assert.equal(getMetalMaterial('missing').id, 'silver')
})

test('sanitises enums, booleans and every numeric range', () => {
  const config = sanitizeMetalConfig({
    enabled: false,
    material: 'gold',
    surface: 'full',
    motion: 'wave',
    trigger: 'working',
    halo: false,
    environment: false,
    cursorReflection: false,
    neighborReflection: false,
    bend: false,
    reflection: 5,
    highlight: -2,
    roughness: 2,
    edgeWidth: 99,
    haloRange: -10,
    dispersion: 3,
    speed: 99,
    bendStrength: -1,
    cursorRange: 999
  })
  assert.equal(config.enabled, false)
  assert.equal(config.material, 'gold')
  assert.equal(config.surface, 'full')
  assert.equal(config.motion, 'wave')
  assert.equal(config.trigger, 'working')
  for (const key of ['halo', 'environment', 'cursorReflection', 'neighborReflection', 'bend'] as const) {
    assert.equal(config[key], false)
  }
  for (const key of Object.keys(METAL_PARAM_RANGES) as (keyof typeof METAL_PARAM_RANGES)[]) {
    const range = METAL_PARAM_RANGES[key]
    if (key === 'roughness') {
      assert.equal(config.roughness, 1)
      continue
    }
    assert.ok(config[key] >= range.min && config[key] <= range.max, `${key} is clamped`)
  }
  assert.equal(config.reflection, 1)
  assert.equal(config.highlight, 0)
  assert.equal(config.edgeWidth, 8)
  assert.equal(config.haloRange, 0)
  assert.equal(config.dispersion, 1)
  assert.equal(config.speed, 2.5)
  assert.equal(config.bendStrength, 0)
  assert.equal(config.cursorRange, 240)
})

test('unknown enum members fall back instead of leaking through', () => {
  const config = sanitizeMetalConfig({
    material: 'unobtainium',
    surface: 'chrome',
    motion: 'spin',
    trigger: 'never'
  })
  assert.equal(config.material, METAL_DEFAULTS.material)
  assert.equal(config.surface, METAL_DEFAULTS.surface)
  assert.equal(config.motion, METAL_DEFAULTS.motion)
  assert.equal(config.trigger, METAL_DEFAULTS.trigger)
  for (const surface of METAL_SURFACES) {
    assert.equal(sanitizeMetalConfig({ surface }).surface, surface)
  }
  for (const motion of METAL_MOTIONS) {
    assert.equal(sanitizeMetalConfig({ motion }).motion, motion)
  }
  for (const trigger of METAL_TRIGGERS) {
    assert.equal(sanitizeMetalConfig({ trigger }).trigger, trigger)
  }
})

test('non-objects and partial patches keep the fallback configuration', () => {
  const base = sanitizeMetalConfig({}, { ...METAL_DEFAULTS, roughness: 0.5, halo: false })
  assert.equal(base.roughness, 0.5)
  assert.equal(base.halo, false)
  assert.equal(sanitizeMetalConfig(null, METAL_DEFAULTS).surface, 'rim')
  assert.equal(sanitizeMetalConfig('nope', METAL_DEFAULTS).material, 'silver')
  assert.equal(sanitizeMetalConfig([], METAL_DEFAULTS).enabled, true)

  // Patching one dimension leaves every other dimension alone.
  const current = sanitizeMetalConfig({
    material: 'titanium',
    surface: 'local',
    motion: 'sweep',
    trigger: 'typing',
    halo: false,
    environment: false,
    roughness: 0.4
  })
  const patched = sanitizeMetalConfig({ material: 'aurora' }, current)
  assert.equal(patched.material, 'aurora')
  assert.equal(patched.surface, 'local')
  assert.equal(patched.motion, 'sweep')
  assert.equal(patched.trigger, 'typing')
  assert.equal(patched.halo, false)
  assert.equal(patched.environment, false)
  // Roughness resets to "follow material" only because the material changed.
  assert.equal(patched.roughness, null)

  const keep = sanitizeMetalConfig({ motion: 'wave' }, current)
  assert.equal(keep.material, 'titanium')
  assert.equal(keep.roughness, 0.4)
  assert.equal(keep.trigger, 'typing')
})

test('legacy saved configs migrate without confusing boolean and numeric reflection', () => {
  const config = sanitizeMetalConfig({
    material: 'liquid-gold',
    surface: 'border',
    motion: 'ring-sweep',
    trigger: 'content',
    glow: false,
    reflection: true,
    cursorReflection: false,
    deform: true,
    reflectionStrength: 0.6,
    highlightBrightness: 0.4,
    edgeThickness: 2.4,
    glowRange: 28,
    flowSpeed: 1.7,
    deformStrength: 0.7,
    roughness: 0.33,
    neighborDistance: 80
  })
  assert.equal(config.material, 'gold')
  assert.equal(config.surface, 'rim')
  assert.equal(config.motion, 'sweep')
  assert.equal(config.trigger, 'typing')
  assert.equal(config.halo, false)
  assert.equal(config.environment, true)
  assert.equal(config.cursorReflection, false)
  assert.equal(config.bend, true)
  assert.equal(config.reflection, 0.6)
  assert.equal(config.highlight, 0.4)
  assert.equal(config.edgeWidth, 2.4)
  assert.equal(config.haloRange, 28)
  assert.equal(config.speed, 1.7)
  assert.equal(config.bendStrength, 0.7)
  assert.equal(config.roughness, 0.33)
  assert.equal('neighborDistance' in config, false)
})

test('parameter visibility follows surface, light and motion', () => {
  const all = visibleMetalParams(sanitizeMetalConfig({}))
  assert.ok(all.includes('reflection'))
  assert.ok(all.includes('edgeWidth'))
  assert.ok(all.includes('speed'))

  const full = visibleMetalParams(sanitizeMetalConfig({ surface: 'full' }))
  assert.ok(!full.includes('edgeWidth'), 'full metal has no separate ring width')
  const local = visibleMetalParams(sanitizeMetalConfig({ surface: 'local' }))
  assert.ok(local.includes('edgeWidth'))

  const staticMotion = visibleMetalParams(sanitizeMetalConfig({ motion: 'static' }))
  assert.ok(!staticMotion.includes('speed'))
  assert.ok(visibleMetalParams(sanitizeMetalConfig({ motion: 'sweep' })).includes('speed'))

  const noHalo = visibleMetalParams(sanitizeMetalConfig({ halo: false }))
  assert.ok(!noHalo.includes('haloRange'))
  const noBend = visibleMetalParams(sanitizeMetalConfig({ bend: false }))
  assert.ok(!noBend.includes('bendStrength'))
  const noCursor = visibleMetalParams(
    sanitizeMetalConfig({ cursorReflection: false, bend: false })
  )
  assert.ok(!noCursor.includes('cursorRange'))

  const flat = visibleMetalParams(
    sanitizeMetalConfig({ dispersion: 0 }),
    {
      ...METAL_MATERIALS[0],
      dispersion: 0
    }
  )
  assert.ok(!flat.includes('dispersion'))
})

test('switching material follows its preset unless roughness is overridden', () => {
  const current = sanitizeMetalConfig({ material: 'silver', roughness: 0.26, dispersion: 0.2 })
  const brushed = sanitizeMetalConfig({ material: 'brushed' }, current)
  assert.equal(brushed.material, 'brushed')
  assert.equal(brushed.roughness, null)
  assert.equal(brushed.dispersion, getMetalMaterial('brushed').dispersion)

  const tuned = sanitizeMetalConfig({ material: 'brushed', roughness: 0.1 }, current)
  assert.equal(tuned.roughness, 0.1)
  assert.equal(tuned.dispersion, getMetalMaterial('brushed').dispersion)

  // Explicit null means "follow the material" and survives a round trip.
  const follow = sanitizeMetalConfig({ roughness: null }, current)
  assert.equal(follow.roughness, null)
  assert.equal(resolveMetalRoughness(follow), getMetalMaterial('silver').roughness)

  const stable = sanitizeMetalConfig(brushed, current)
  assert.equal(stable.roughness, null)
  assert.equal(stable.dispersion, brushed.dispersion)
})

test('resolveMetalConfig returns the material descriptor and a stable description', () => {
  const resolved = resolveMetalConfig({ material: 'aurora', surface: 'local', motion: 'wave' })
  assert.equal(resolved.config.material, 'aurora')
  assert.equal(resolved.material.id, 'aurora')
  assert.match(resolved.material.swatch, /gradient\(/)
  assert.equal(resolved.roughness, getMetalMaterial('aurora').roughness)
  assert.equal(describeMetal(resolved.config), 'aurora/local/wave')
})

test('resolveMetalRoughness prefers an explicit override and clamps it', () => {
  const chrome = getMetalMaterial('chrome')
  assert.equal(resolveMetalRoughness({ material: 'chrome', roughness: null }), chrome.roughness)
  assert.equal(resolveMetalRoughness({ material: 'chrome', roughness: 0.7 }), 0.7)
  assert.equal(resolveMetalRoughness({ material: 'chrome', roughness: 4 }), 1)
})
