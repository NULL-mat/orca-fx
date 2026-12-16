#!/usr/bin/env node
/**
 * Node-side bridge between the Caret Glow controls and the canvas runtime.
 * The engine is `panels/dashboard/caret-glow.js`, a classic script shared with
 * the injector's evaluated source and the panel's live preview; this module
 * only wraps it in the small expression the CDP injector evaluates in Orca.
 */
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const CARET_GLOW_ENGINE_PATH = fileURLToPath(
  new URL('../panels/dashboard/caret-glow.js', import.meta.url)
)

let cached = null

export function readCaretGlowEngine() {
  try {
    const stat = statSync(CARET_GLOW_ENGINE_PATH)
    const stamp = `${stat.mtimeMs}:${stat.size}`
    if (cached && cached.stamp === stamp) return cached.source
    const source = readFileSync(CARET_GLOW_ENGINE_PATH, 'utf8')
    cached = { stamp, source }
    return source
  } catch {
    return cached?.source ?? ''
  }
}

/** True only when the effect is switched on. */
export function caretGlowEnabled(config) {
  return Boolean(config && config.caretGlow === true)
}

/**
 * Translate the flat UI config into the engine's own object. Unknown values
 * stay as-is on purpose: the engine normalizes them, so the panel, the worker
 * and the injector all share one validation path.
 */
export function caretGlowConfigFromUi(config) {
  const raw = config && typeof config === 'object' ? config : {}
  return {
    enabled: raw.caretGlow === true,
    style: raw.caretGlowStyle ?? 'soft-glow',
    theme: raw.caretGlowTheme ?? 'coolWhite',
    color: raw.caretGlowColor ?? '#c4b5fd',
    form: raw.caretGlowForm ?? 'symmetric',
    trigger: raw.caretGlowTrigger ?? 'content',
    width: raw.caretGlowWidth ?? 2,
    brightness: raw.caretGlowBrightness ?? 88,
    innerGlow: raw.caretGlowInnerGlow ?? 65,
    outerGlow: raw.caretGlowOuterGlow ?? 55,
    trailLength: raw.caretGlowTrailLength ?? 45,
    trailDecay: raw.caretGlowTrailDecay ?? 55,
    particleDensity: raw.caretGlowParticleDensity ?? 45,
    breathRate: raw.caretGlowBreathRate ?? 0.6,
    opacity: raw.caretGlowOpacity ?? 95,
    smoothing: raw.caretGlowSmoothing ?? 55
  }
}

/**
 * The expression evaluated in the Orca renderer. Attaching is idempotent: a
 * second apply updates the existing controller instead of re-creating it.
 */
export function buildCaretGlowSource(config) {
  const source = readCaretGlowEngine()
  if (!source.trim()) return 'false'
  const settings = JSON.stringify(caretGlowConfigFromUi(config))
  return `;(() => {
  try {
    ${source}
    const engine = window.OrcaCaretGlow;
    if (!engine) return false;
    const settings = ${settings};
    const existing = window.__powertoolsCaretGlow;
    if (
      existing &&
      existing.version === engine.version &&
      typeof existing.update === 'function' &&
      !existing.disposed
    ) {
      existing.update(settings);
    } else {
      try { existing?.dispose?.(); } catch {}
      window.__powertoolsCaretGlow = engine.attach(settings);
    }
    return Boolean(window.__powertoolsCaretGlow);
  } catch (error) {
    try { console.warn('[powertools-caret-glow]', error); } catch {}
    return false;
  }
})()`
}

/** Removes the controller, its canvas and every listener it owns. */
export function buildCaretGlowDisposeSource() {
  return `;(() => {
  try {
    window.__powertoolsCaretGlow?.dispose?.();
  } catch {}
  try {
    delete window.__powertoolsCaretGlow;
  } catch {}
  document.querySelectorAll('.pt-caret-glow-canvas').forEach((el) => el.remove());
})()`
}
