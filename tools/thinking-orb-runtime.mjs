#!/usr/bin/env node
/**
 * Node-side bridge between the Token Lens UI config and the Thinking Orb
 * engine. The engine itself is `panels/dashboard/thinking-orb.js`, a classic
 * script shared with the settings preview; this module only reads it and
 * wraps it in the small controller that the CDP injector evaluates in Orca.
 *
 * Keeping the engine in one file means the preview and the injected orb can
 * never drift apart. Reading it lazily keeps the injector's startup cheap.
 */
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const ORB_ENGINE_PATH = fileURLToPath(
  new URL('../panels/dashboard/thinking-orb.js', import.meta.url)
)

let cached = null

export function readOrbEngine() {
  try {
    const stat = statSync(ORB_ENGINE_PATH)
    const stamp = `${stat.mtimeMs}:${stat.size}`
    if (cached && cached.stamp === stamp) return cached.source
    const source = readFileSync(ORB_ENGINE_PATH, 'utf8')
    cached = { stamp, source }
    return source
  } catch {
    return cached?.source ?? ''
  }
}

/**
 * Translate the flat UI config into the orb's own object. Unknown values stay
 * as-is on purpose: the engine normalizes them, so the panel and the injector
 * share one validation path instead of two subtly different ones.
 */
export function orbConfigFromUi(config) {
  const raw = config && typeof config === 'object' ? config : {}
  return {
    enabled: raw.orbEnabled !== false,
    style: raw.orbStyle ?? 'working',
    size: raw.orbSize ?? 32,
    cursorGravity: raw.orbGravity === true,
    color: raw.orbColor ?? 'coolWhite',
    customColor: raw.orbCustomColor ?? '#dbeafe',
    speed: raw.orbSpeed ?? 1,
    glow: raw.orbGlow ?? 62,
    replaceSpinner: raw.orbReplaceSpinner !== false
  }
}

/** True when the orb should be injected at all. */
export function orbEnabled(config) {
  return Boolean(config && config.orbEnabled === true)
}

/**
 * The expression evaluated in the Orca renderer. The engine is re-read from
 * disk each time its stamp changes, so editing `thinking-orb.js` and touching
 * a UI setting picks up the new drawing without restarting Orca.
 */
export function buildOrbSource(config) {
  const source = readOrbEngine()
  if (!source.trim()) return 'false'
  const settings = JSON.stringify(orbConfigFromUi(config))
  return `;(() => {
  try {
    ${source}
    const settings = ${settings};
    const engine = window.ThinkingOrb;
    if (!engine) return false;
    const existing = window.__powertoolsOrb;
    if (existing && existing.version === engine.version) {
      existing.apply(settings);
    } else {
      try { existing?.dispose?.(); } catch {}
      window.__powertoolsOrb = engine.attach(settings);
    }
    return Boolean(window.__powertoolsOrb);
  } catch (error) {
    try { console.warn('[powertools-orb]', error); } catch {}
    return false;
  }
})()`
}

/** Removes the host, the canvas and the runtime. Safe to evaluate repeatedly. */
export function buildOrbDisposeSource() {
  return `;(() => {
  try {
    window.__powertoolsOrb?.dispose?.();
    window.__powertoolsOrb = null;
    document.querySelectorAll('.pt-orb-host').forEach((node) => node.remove());
    return true;
  } catch {
    return false;
  }
})()`
}
