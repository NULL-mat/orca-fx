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

const METAL = {
  enabled: true,
  component: 'text',
  material: 'liquid-gold',
  surface: 'border',
  glow: true,
  reflection: true,
  cursorReflection: true,
  neighborReflection: true,
  deform: true,
  motion: 'wave',
  trigger: 'always',
  reflectionStrength: 0.78,
  highlightBrightness: 0.9,
  roughness: 0.24,
  edgeThickness: 1.6,
  glowRange: 16,
  dispersion: 0.22,
  flowSpeed: 1,
  deformStrength: 0.45,
  neighborDistance: 56,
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
      filterSettings = function () {};
    `)
    window.__updates = updates
    window.__metal = METAL
    window.__metalMaterials = [{ id: 'liquid-gold', base: '#f2cf7a', deep: '#6b4a12' }]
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
        metalParams: ['roughness', 'edgeThickness', 'flowSpeed'],
        metalMaterials: window.__metalMaterials
      };
      renderUi(state.ui);
    `)

    assert.equal(updates.length, 1, 'the preview adapter is updated once')
    const next = updates[0].config
    assert.equal(next.component, 'text', 'component reaches the preview')
    assert.equal(next.material, 'liquid-gold', 'material reaches the preview')
    assert.equal(next.motion, 'wave', 'motion reaches the preview')
    assert.equal(next.surface, 'border')
    assert.equal(next.enabled, true)
    assert.equal(
      window.document.querySelector('[data-metal-component="text"]').getAttribute('aria-pressed'),
      'true'
    )
    assert.equal(
      window.document.querySelector('[data-metal-material="liquid-gold"]').getAttribute('aria-pressed'),
      'true'
    )
    assert.equal(
      window.document.querySelector('[data-metal-motion="wave"]').getAttribute('aria-pressed'),
      'true'
    )
    // Parameters come from the metal config rather than the outer UI object.
    assert.equal(window.document.getElementById('metalRoughness').value, '0.24')
    assert.equal(window.document.getElementById('metalRoughnessValue').value, '0.24')
    assert.equal(
      window.document.querySelector('[data-metal-param="roughness"]').hidden,
      false
    )
  } finally {
    dom.window.close()
  }
})
