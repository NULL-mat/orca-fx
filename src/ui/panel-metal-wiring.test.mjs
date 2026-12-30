// Regression for the panel wiring bug where `renderUi` handed the whole UI
// config to `renderMetal` instead of the nested metal config. Every component,
// material and motion chip then rendered as unpressed and the preview adapter
// received an object without those keys, so the preview never changed.
//
// The panel script is evaluated in jsdom with the network/render helpers
// stubbed; the metal render path itself is the real one from index.html.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const html = readFileSync(
  new URL('../../panels/dashboard/index.html', import.meta.url),
  'utf8'
)
const css = readFileSync(
  new URL('../../panels/dashboard/visual.css', import.meta.url),
  'utf8'
)

const METAL = {
  enabled: true,
  material: 'gold',
  surface: 'rim',
  halo: true,
  environment: true,
  cursorReflection: true,
  neighborReflection: true,
  bend: true,
  motion: 'wave',
  trigger: 'always',
  reflection: 0.78,
  highlight: 0.9,
  roughness: 0.24,
  edgeWidth: 1.6,
  haloRange: 16,
  dispersion: 0.22,
  speed: 1,
  bendStrength: 0.45,
  cursorRange: 120
}

function panelScript() {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  const inline = scripts
    .filter(([, attrs]) => !/\bsrc\s*=/.test(attrs))
    .map(([, , code]) => code)
    .join('\n')
  assert.ok(inline.trim(), 'panel inline script exists')
  // Keep the top-level declarations; skip the boot sequence so the test can
  // drive renderUi with a deterministic state.
  return inline.replace(/void init\(\)\s*$/, '/* init skipped */')
}

test('renderUi forwards the metal config and selects the saved chips', () => {
  // Parse without the panel's own scripts so the test can install `window.orca`
  // before the classic script runs (top-level `const state` then lives in the
  // global lexical environment, exactly as it does in the real panel).
  const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  const dom = new JSDOM(markup, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'http://localhost/'
  })
  const { window } = dom
  const updates = []
  window.orca = {
    on() {},
    plugin: {
      on() {},
      request: async () => null
    },
    settings: {
      onDidChange() {},
      get: async () => ({}),
      set: async () => undefined
    }
  }
  try {
    const script = window.document.createElement('script')
    script.textContent = panelScript()
    window.document.body.appendChild(script)
    // Heavy unrelated renderers are not the subject here; the metal path is.
    window.eval(`
      applyPanelBackground = function () {};
      renderDiagnostics = function () {};
      renderPills = function () {};
      setRange = function () {};
      updateBeamVisibility = function () {};
      updateBeamPreview = function () {};
      renderSkinGallery = function () {};
      renderBackgroundGallery = function () {};
      renderOrbPreview = function () {};
      renderSwatches = function () {};
    `)
    window.__updates = updates
    window.__metal = METAL
    window.__metalMaterials = [
      { id: 'gold', labelKey: 'metalMaterialLiquidGold', roughness: 0.16, base: '#e8bd66' }
    ]
    window.eval(`
      state.metalMounted = true;
      state.metalHandle = {
        update: function (nextConfig, materials) {
          window.__updates.push({ config: nextConfig, materials: materials });
        },
        pause: function () {},
        resume: function () {},
        dispose: function () {}
      };
      state.ui = {
        config: { metal: window.__metal },
        metalParams: ['roughness', 'edgeWidth', 'speed'],
        metalMaterials: window.__metalMaterials
      };
      renderUi(state.ui);
    `)

    assert.equal(updates.length, 1, 'the preview adapter is updated once')
    const next = updates[0].config
    assert.equal(window.document.querySelectorAll('[data-metal-component]').length, 0)
    assert.equal(window.document.querySelector('h3[data-i18n="metalComponent"]'), null)
    assert.equal(next.material, 'gold', 'material reaches the preview')
    assert.equal(next.motion, 'wave', 'motion reaches the preview')
    assert.equal(next.surface, 'rim')
    assert.equal(next.enabled, true)
    assert.equal(
      window.document.querySelector('[data-metal-material="gold"]').getAttribute('aria-pressed'),
      'true'
    )
    assert.equal(
      window.document.querySelector('[data-metal-surface="rim"]').getAttribute('aria-pressed'),
      'true'
    )
    assert.equal(
      window.document.querySelector('[data-metal-motion="wave"]').getAttribute('aria-pressed'),
      'true'
    )
    assert.equal(
      window.document.querySelector('[data-metal-trigger="always"]').getAttribute('aria-pressed'),
      'true'
    )
    assert.equal(
      window.document.querySelector('[data-metal-deform="on"]').getAttribute('aria-pressed'),
      'true'
    )
    for (const key of ['halo', 'environment', 'cursorReflection', 'neighborReflection']) {
      assert.equal(
        window.document.querySelector(`[data-metal-light="${key}"]`).getAttribute('aria-pressed'),
        'true',
        `${key} light chip is selected`
      )
    }
    // Parameters come from the metal config rather than the outer UI object.
    assert.equal(window.document.getElementById('metalRoughness').value, '0.24')
    assert.equal(window.document.getElementById('metalRoughnessValue').value, '0.24')
    assert.equal(
      window.document.querySelector('[data-metal-param="roughness"]').hidden,
      false
    )
    // An explicit roughness is clearly reported as a manual override.
    assert.equal(window.document.getElementById('metalRoughnessFollow').hidden, false)
    assert.match(window.document.getElementById('metalRoughnessState').textContent, /0\.24/)
    // Params the worker did not list stay hidden, so removing the component
    // group did not disturb the rest of the parameter panel.
    assert.equal(window.document.querySelector('[data-metal-param="haloRange"]').hidden, true)
    assert.equal(window.document.querySelector('[data-metal-param="reflection"]').hidden, true)
    assert.equal(window.document.querySelector('[data-metal-param="edgeWidth"]').hidden, false)
  } finally {
    dom.window.close()
  }
})

test('the panel preview matches the real composer button scale', () => {
  // The live composer button measured 32×32 CSS px with a 16px icon; the
  // preview subject must read as that same button, not a large metal ball.
  const circleLabel = html.match(
    /data-metal-label="circle"[\s\S]*?<\/span>/
  )
  assert.ok(circleLabel, 'the preview circle label exists')
  assert.match(circleLabel[0], /<svg[^>]*width="16"[^>]*height="16"/)
  assert.match(
    css,
    /\.metal-label\[data-metal-label="circle"\]\s+svg\s*\{[^}]*max-width:\s*16px/
  )
  // Compact stage: 112–132px instead of the old 180–240px stage.
  assert.match(css, /\.metal-stage\s*\{[^}]*height:\s*clamp\(112px,\s*16vh,\s*132px\)/)
  // The panel preview draws its own stage; it must never target the injected
  // composer button (that path stays outside the marketplace build).
  const metalView = html.slice(html.indexOf('id="view-metal"'))
  assert.doesNotMatch(metalView, /composer-secondary|composer-primary/)
})

test('the remaining metal chips still patch their own config field', () => {
  const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  const dom = new JSDOM(markup, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'http://localhost/'
  })
  const { window } = dom
  window.orca = {
    on() {},
    plugin: {
      on() {},
      request: async () => null
    },
    settings: {
      onDidChange() {},
      get: async () => ({}),
      set: async () => undefined
    }
  }
  try {
    const script = window.document.createElement('script')
    script.textContent = panelScript()
    window.document.body.appendChild(script)
    window.__metal = METAL
    window.eval(`
      applyPanelBackground = function () {};
      renderDiagnostics = function () {};
      renderPills = function () {};
      setRange = function () {};
      updateBeamVisibility = function () {};
      updateBeamPreview = function () {};
      renderSkinGallery = function () {};
      renderBackgroundGallery = function () {};
      renderOrbPreview = function () {};
      renderSwatches = function () {};
      window.__metalMaterials = [
        {
          id: 'gold',
          labelKey: 'metalMaterialLiquidGold',
          roughness: 0.16,
          swatch:
            'radial-gradient(circle at 32% 20%, #fff7e0 0%, #e8bd66 34%, #b57b1e 68%, #4a2f08 100%)'
        }
      ];
      state.ui = {
        config: { metal: window.__metal },
        metalParams: [],
        metalMaterials: window.__metalMaterials
      };
      renderMetalMaterialChips();
      window.__patches = [];
      // The real saveUi would round-trip to the worker; record patches instead.
      saveUi = function (patch) {
        window.__patches.push(patch);
        return Promise.resolve(true);
      };
      bindEvents();
    `)
    const click = (selector) => {
      const button = window.document.querySelector(selector)
      assert.ok(button, `${selector} exists`)
      button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
    }
    const patches = window.__patches

    click('[data-metal-material="gold"]')
    click('[data-metal-surface="full"]')
    click('[data-metal-light="halo"]')
    click('[data-metal-deform="off"]')
    click('[data-metal-motion="static"]')
    click('[data-metal-trigger="focus"]')

    assert.deepEqual(JSON.parse(JSON.stringify(patches)), [
      { metal: { material: 'gold' } },
      { metal: { surface: 'full' } },
      // halo was true in METAL, so the toggle asks for false.
      { metal: { halo: false } },
      { metal: { bend: false } },
      { metal: { motion: 'static' } },
      { metal: { trigger: 'focus' } }
    ])

    // Parameters bind through the shared range helper; "change" flushes with
    // the same nested metal patch shape.
    const roughness = window.document.getElementById('metalRoughness')
    roughness.value = '0.6'
    roughness.dispatchEvent(new window.Event('change', { bubbles: true }))
    assert.deepEqual(JSON.parse(JSON.stringify(patches.at(-1))), { metal: { roughness: 0.6 } })

    // The "follow material" affordance explicitly restores the preset.
    window.document.getElementById('metalRoughnessFollow').dispatchEvent(
      new window.MouseEvent('click', { bubbles: true })
    )
    assert.deepEqual(JSON.parse(JSON.stringify(patches.at(-1))), { metal: { roughness: null } })
    assert.equal(
      window.document.querySelectorAll('[data-metal-component]').length,
      0,
      'no component listener or chip is left'
    )
  } finally {
    dom.window.close()
  }
})
