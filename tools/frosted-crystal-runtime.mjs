#!/usr/bin/env node
/**
 * Node-side bridge between the Frosted Crystal controls and the canvas
 * runtime. The engine is `panels/dashboard/frosted-crystal.js`, a classic
 * script shared with the injector's evaluated source; this module only wraps
 * it in the small expression the CDP injector evaluates in Orca.
 */
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const CRYSTAL_ENGINE_PATH = fileURLToPath(
  new URL('../panels/dashboard/frosted-crystal.js', import.meta.url)
)

let cached = null

export function readCrystalEngine() {
  try {
    const stat = statSync(CRYSTAL_ENGINE_PATH)
    const stamp = `${stat.mtimeMs}:${stat.size}`
    if (cached && cached.stamp === stamp) return cached.source
    const source = readFileSync(CRYSTAL_ENGINE_PATH, 'utf8')
    cached = { stamp, source }
    return source
  } catch {
    return cached?.source ?? ''
  }
}

/** True only for the procedural preset; every other skin keeps the image path. */
export function crystalEnabled(config) {
  return Boolean(
    config &&
      config.composerSkin === true &&
      config.composerSkinPreset === 'frosted-crystal'
  )
}

/**
 * Translate the flat UI config into the engine's own object. Unknown values
 * stay as-is on purpose: the engine normalizes them, so the panel, the worker
 * and the injector all share one validation path.
 */
export function crystalConfigFromUi(config) {
  const raw = config && typeof config === 'object' ? config : {}
  return {
    color: raw.crystalColor ?? '#bfe4f2',
    density: raw.crystalDensity ?? 55,
    opacity: raw.crystalOpacity ?? 62,
    reach: raw.crystalReach ?? 52,
    grain: raw.crystalGrain ?? 45,
    complexity: raw.crystalComplexity ?? 58,
    placement: raw.crystalPlacement ?? 'diagonal',
    mode: raw.crystalMode ?? 'static',
    veil: raw.composerSkinVeil ?? 35
  }
}

/**
 * The expression evaluated in the Orca renderer. Attaching is idempotent: a
 * second apply updates the existing controller instead of re-creating it.
 */
export function buildCrystalSource(config) {
  const source = readCrystalEngine()
  if (!source.trim()) return 'false'
  const settings = JSON.stringify(crystalConfigFromUi(config))
  return `;(() => {
  try {
    ${source}
    const engine = window.OrcaFrostedCrystal;
    if (!engine) return false;
    const settings = ${settings};
    const existing = window.__powertoolsCrystal;
    if (
      existing &&
      existing.version === engine.version &&
      typeof existing.update === 'function' &&
      !existing.disposed
    ) {
      existing.update(settings);
    } else {
      try { existing?.dispose?.(); } catch {}
      window.__powertoolsCrystal = engine.attach(settings);
    }
    return Boolean(window.__powertoolsCrystal);
  } catch (error) {
    try { console.warn('[powertools-crystal]', error); } catch {}
    return false;
  }
})()`
}

/** Removes the controller, its canvas and every listener it owns. */
export function buildCrystalDisposeSource() {
  return `;(() => {
  try {
    window.__powertoolsCrystal?.dispose?.();
  } catch {}
  try {
    delete window.__powertoolsCrystal;
  } catch {}
  document.querySelectorAll('.pt-crystal-canvas').forEach((el) => el.remove());
})()`
}
