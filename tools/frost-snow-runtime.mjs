#!/usr/bin/env node
/**
 * Node-side bridge between the Frost & Snow controls and the canvas runtime.
 * The engine is `panels/dashboard/frost-snow.js`, a classic script shared with
 * the injector's evaluated source; this module only wraps it in the small
 * expression the CDP injector evaluates in Orca.
 */
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const FROST_SNOW_ENGINE_PATH = fileURLToPath(
  new URL('../panels/dashboard/frost-snow.js', import.meta.url)
)

let cached = null

export function readFrostSnowEngine() {
  try {
    const stat = statSync(FROST_SNOW_ENGINE_PATH)
    const stamp = `${stat.mtimeMs}:${stat.size}`
    if (cached && cached.stamp === stamp) return cached.source
    const source = readFileSync(FROST_SNOW_ENGINE_PATH, 'utf8')
    cached = { stamp, source }
    return source
  } catch {
    return cached?.source ?? ''
  }
}

/** True only when the effect is switched on. */
export function frostSnowEnabled(config) {
  return Boolean(config && config.frostSnow === true)
}

/**
 * Translate the flat UI config into the engine's own object. Unknown values
 * stay as-is on purpose: the engine normalizes them, so the panel, the worker
 * and the injector all share one validation path.
 */
export function frostSnowConfigFromUi(config) {
  const raw = config && typeof config === 'object' ? config : {}
  return {
    enabled: raw.frostSnow === true,
    motion: raw.frostSnowMotion ?? 'fall',
    form: raw.frostSnowForm ?? 'thin',
    placement: raw.frostSnowPlacement ?? 'top',
    theme: raw.frostSnowTheme ?? 'ice',
    color: raw.frostSnowColor ?? '#bfe4f2',
    count: raw.frostSnowCount ?? 24,
    size: raw.frostSnowSize ?? 42,
    speed: raw.frostSnowSpeed ?? 34,
    particleOpacity: raw.frostSnowParticleOpacity ?? 68,
    thickness: raw.frostSnowThickness ?? 40,
    relief: raw.frostSnowRelief ?? 55,
    depositSpeed: raw.frostSnowDepositSpeed ?? 45,
    trigger: raw.frostSnowTrigger ?? 'content'
  }
}

/**
 * The expression evaluated in the Orca renderer. Attaching is idempotent: a
 * second apply updates the existing controller instead of re-creating it.
 */
export function buildFrostSnowSource(config) {
  const source = readFrostSnowEngine()
  if (!source.trim()) return 'false'
  const settings = JSON.stringify(frostSnowConfigFromUi(config))
  return `;(() => {
  try {
    ${source}
    const engine = window.OrcaFrostSnow;
    if (!engine) return false;
    const settings = ${settings};
    const existing = window.__powertoolsFrostSnow;
    if (
      existing &&
      existing.version === engine.version &&
      typeof existing.update === 'function' &&
      !existing.disposed
    ) {
      existing.update(settings);
    } else {
      try { existing?.dispose?.(); } catch {}
      window.__powertoolsFrostSnow = engine.attach(settings);
    }
    return Boolean(window.__powertoolsFrostSnow);
  } catch (error) {
    try { console.warn('[powertools-frost-snow]', error); } catch {}
    return false;
  }
})()`
}

/** Removes the controller, its canvas and every listener it owns. */
export function buildFrostSnowDisposeSource() {
  return `;(() => {
  try {
    window.__powertoolsFrostSnow?.dispose?.();
  } catch {}
  try {
    delete window.__powertoolsFrostSnow;
  } catch {}
  document.querySelectorAll('.pt-frost-snow-canvas').forEach((el) => el.remove());
})()`
}
