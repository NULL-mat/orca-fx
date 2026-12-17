#!/usr/bin/env node
/**
 * Node-side bridge between the FX for Orca UI config and the advanced user
 * bubble engine. The engine, the 24 generated SVG motifs and their manifest
 * are classic scripts shared with the dashboard preview; this module reads
 * them once and wraps them in the source the CDP injector evaluates in Orca.
 *
 * The engine is self-contained — no canvas/WebGL library, no runtime install.
 * Keeping one copy of the engine means the preview and the real message
 * bubbles can never drift apart.
 */
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
// Side effect: attaches `OrcaBubbleSkinManifest` to globalThis in Node.
import '../panels/dashboard/bubble-skins.js'

export const BUBBLE_SKIN_MANIFEST =
  globalThis.OrcaBubbleSkinManifest ?? { skins: {}, groups: [], defaults: {} }

export const BUBBLE_SKIN_IDS = Object.keys(BUBBLE_SKIN_MANIFEST.skins)
export const BUBBLE_SKIN_GROUPS = BUBBLE_SKIN_MANIFEST.groups
export const BUBBLE_SKIN_DEFAULTS = BUBBLE_SKIN_MANIFEST.defaults

export const BUBBLE_SKIN_MANIFEST_PATH = fileURLToPath(
  new URL('../panels/dashboard/bubble-skins.js', import.meta.url)
)
export const BUBBLE_ENGINE_PATH = fileURLToPath(
  new URL('../panels/dashboard/bubble-advanced.js', import.meta.url)
)
export const BUBBLE_ART_PATH = fileURLToPath(
  new URL('../panels/dashboard/bubble-art.js', import.meta.url)
)
export const BUBBLE_SKIN_CSS_PATH = fileURLToPath(
  new URL('./bubble-advanced.css', import.meta.url)
)

const cache = new Map()

function readCached(path) {
  try {
    const stat = statSync(path)
    const stamp = `${stat.mtimeMs}:${stat.size}`
    const hit = cache.get(path)
    if (hit && hit.stamp === stamp) return hit.source
    const source = readFileSync(path, 'utf8')
    cache.set(path, { stamp, source })
    return source
  } catch {
    return cache.get(path)?.source ?? ''
  }
}

export function readBubbleSkinManifestSource() {
  return readCached(BUBBLE_SKIN_MANIFEST_PATH)
}
export function readBubbleSkinArtSource() {
  return readCached(BUBBLE_ART_PATH)
}
export function readBubbleSkinEngineSource() {
  return readCached(BUBBLE_ENGINE_PATH)
}
export function readBubbleSkinCss() {
  return readCached(BUBBLE_SKIN_CSS_PATH)
}

const clamp = (value, min, max, fallback) => {
  const number = Number(value)
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback
}

export function isBubbleSkinId(value) {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(BUBBLE_SKIN_MANIFEST.skins, value)
}

/**
 * Sanitise the nested per-skin slider values. Unknown skins and params are
 * dropped, numbers are clamped to the definition, and every known skin gets a
 * complete map so switching skins never loses its own settings.
 */
export function normalizeBubbleSkinParams(raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const clean = {}
  for (const id of BUBBLE_SKIN_IDS) {
    const definition = BUBBLE_SKIN_MANIFEST.skins[id]
    const values = source[id] && typeof source[id] === 'object' ? source[id] : {}
    const entry = {}
    for (const param of definition.params) {
      entry[param.key] = clamp(values[param.key], param.min, param.max, param.default)
    }
    clean[id] = entry
  }
  return clean
}

export function normalizeBubbleSkinId(value) {
  return isBubbleSkinId(value) ? value : 'off'
}

/** A skin is injected only when it is enabled and a real id is selected. */
export function bubbleSkinEnabled(config) {
  return Boolean(config && isBubbleSkinId(config.bubbleSkin))
}

/**
 * Translate the flat UI config into the engine's own object. Values stay
 * defensive: the engine normalises again, so a hand-edited config cannot make
 * the injected runtime throw.
 */
export function bubbleSkinConfigFromUi(config = {}) {
  return {
    skin: normalizeBubbleSkinId(config.bubbleSkin),
    intensity: clamp(config.bubbleSkinIntensity, 0, 100, 80) / 100,
    opacity: clamp(config.bubbleSkinOpacity, 0, 100, 92) / 100,
    glow: clamp(config.bubbleSkinGlow, 0, 100, 65) / 100,
    speed: clamp(config.bubbleSkinSpeed, 0.1, 4, 1),
    overflow: config.bubbleSkinOverflow === true,
    animated: config.bubbleSkinAnimated !== false,
    border: config.bubbleSkinBorder !== false,
    theme:
      config.bubbleSkinTheme === 'light' || config.bubbleSkinTheme === 'dark'
        ? config.bubbleSkinTheme
        : 'auto',
    params: normalizeBubbleSkinParams(config.bubbleSkinParams)
  }
}

/**
 * The expression evaluated in the Orca renderer. It is safe to evaluate over
 * and over: the previous manager is disposed first, then the shared engine is
 * (re)defined and `mountAll` attaches one instance per user bubble.
 */
export function buildBubbleAdvancedSource(config = {}) {
  const manifest = readBubbleSkinManifestSource()
  const art = readBubbleSkinArtSource()
  const engine = readBubbleSkinEngineSource()
  if (!manifest.trim() || !art.trim() || !engine.trim()) return 'false'
  const settings = JSON.stringify(bubbleSkinConfigFromUi(config))
  return `;(() => {
  try {
    try { window.OrcaAdvancedBubble?.disposeAll?.(); } catch {}
    ${manifest}
    ${art}
    ${engine}
    const engine = window.OrcaAdvancedBubble;
    if (!engine) return false;
    const settings = ${settings};
    if (settings.skin === 'off') return false;
    const existing = window.__ptBubbleAdvanced;
    if (existing && existing !== engine) {
      try { window.__ptBubbleAdvanced?.dispose?.(); } catch {}
    }
    window.__ptBubbleAdvanced = engine.mountAll(settings);
    window.__ptBubbleAdvancedConfig = settings;
    return true;
  } catch (error) {
    try { console.warn('[orca-bubble-skin]', error); } catch {}
    return false;
  }
})()`
}

/** Removes every injected bubble overlay and the shared scheduler. */
export function buildBubbleAdvancedDisposeSource() {
  return `;(() => {
  try {
    window.__ptBubbleAdvanced?.dispose?.();
    window.__ptBubbleAdvanced = null;
    window.__ptBubbleAdvancedConfig = null;
    window.OrcaAdvancedBubble?.disposeAll?.();
    return true;
  } catch {
    return false;
  }
})()`
}
