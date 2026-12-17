#!/usr/bin/env node
/**
 * Node-side bridge between the Ambient FX controls and the canvas runtime.
 * The engine is `panels/dashboard/ambient-fx.js`, a classic script shared with
 * the panel preview and the injector's evaluated source; this module only
 * wraps it in the small expression the CDP injector evaluates in Orca.
 */
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const AMBIENT_ENGINE_PATH = fileURLToPath(
  new URL('../panels/dashboard/ambient-fx.js', import.meta.url)
)

let cached = null

export function readAmbientEngine() {
  try {
    const stat = statSync(AMBIENT_ENGINE_PATH)
    const stamp = `${stat.mtimeMs}:${stat.size}`
    if (cached && cached.stamp === stamp) return cached.source
    const source = readFileSync(AMBIENT_ENGINE_PATH, 'utf8')
    cached = { stamp, source }
    return source
  } catch {
    return cached?.source ?? ''
  }
}

/** True only when the ambient layer is switched on (with legacy fallback). */
export function ambientFxEnabled(config) {
  if (!config || typeof config !== 'object') return false
  if (config.ambientFx === true) return true
  return config.ambientFx === undefined && config.frostSnow === true
}

/**
 * The flat subset persisted to `ui-config.json` / localStorage. The engine's
 * `optionsFromUi` performs the 0–100 to engine-space conversion and merges the
 * effect profile, so the panel and the injector share one interpretation.
 */
export function ambientUiSettings(config) {
  const raw = config && typeof config === 'object' ? config : {}
  const legacy = raw.ambientFx === undefined && raw.frostSnow === true
  if (legacy) {
    const count = Math.min(60, Math.max(0, Number(raw.frostSnowCount ?? 24)))
    const thickness = Math.min(100, Math.max(0, Number(raw.frostSnowThickness ?? 40)))
    const placement =
      raw.frostSnowPlacement === 'bottom'
        ? 'bottom'
        : raw.frostSnowPlacement === 'all' || raw.frostSnowPlacement === 'corners'
          ? 'around'
          : 'top'
    return {
      ambientFx: true,
      ambientEffect: 'snow',
      ambientPlacement: placement,
      ambientDensity: Math.round((count / 60) * 100),
      ambientSize: raw.frostSnowSize ?? 50,
      ambientSpeed: raw.frostSnowSpeed ?? 50,
      ambientOpacity: raw.frostSnowParticleOpacity ?? 85,
      ambientGlow: 45,
      ambientWind: 0,
      ambientColorMode: raw.frostSnowTheme === 'custom' ? 'custom' : 'preset',
      ambientColor: /^#[0-9a-f]{6}$/i.test(String(raw.frostSnowColor || '')) ? raw.frostSnowColor : '#c8e7ff',
      ambientExtent: 60 + thickness,
      ambientInteraction: true,
      ambientCaretGravity: true,
      ambientAnimated: true,
      ambientTrigger: raw.frostSnowTrigger ?? 'always',
      ambientProfiles: {
        ...(raw.ambientProfiles ?? {}),
        snow: {
          density: Math.round((count / 60) * 100),
          size: raw.frostSnowSize ?? 50,
          speed: raw.frostSnowSpeed ?? 50,
          opacity: raw.frostSnowParticleOpacity ?? 85,
          glow: 45,
          wind: 0,
          extent: 60 + thickness,
          params: {
            thickness,
            deposit: raw.frostSnowDepositSpeed ?? 45
          }
        }
      }
    }
  }
  return {
    ambientFx: raw.ambientFx === true,
    ambientEffect: raw.ambientEffect ?? 'snow',
    ambientPlacement: raw.ambientPlacement ?? 'top',
    ambientDensity: raw.ambientDensity ?? 50,
    ambientSize: raw.ambientSize ?? 50,
    ambientSpeed: raw.ambientSpeed ?? 50,
    ambientOpacity: raw.ambientOpacity ?? 85,
    ambientGlow: raw.ambientGlow ?? 45,
    ambientWind: raw.ambientWind ?? 0,
    ambientColorMode: raw.ambientColorMode ?? 'preset',
    ambientColor: raw.ambientColor ?? '#c8e7ff',
    ambientExtent: raw.ambientExtent ?? 108,
    ambientInteraction: raw.ambientInteraction !== false,
    ambientCaretGravity: raw.ambientCaretGravity !== false,
    ambientAnimated: raw.ambientAnimated !== false,
    ambientTrigger: raw.ambientTrigger ?? 'always',
    ambientProfiles: raw.ambientProfiles ?? {}
  }
}

/**
 * The expression evaluated in the Orca renderer. Attaching is idempotent: a
 * second apply updates the existing controller instead of re-creating it.
 */
export function buildAmbientSource(config) {
  const source = readAmbientEngine()
  if (!source.trim()) return 'false'
  const settings = JSON.stringify(ambientUiSettings(config))
  return `;(() => {
  try {
    ${source}
    const engine = window.OrcaAmbientFX;
    if (!engine) return false;
    const settings = ${settings};
    const options = engine.optionsFromUi(settings);
    const existing = window.__powertoolsAmbientFx;
    if (
      existing &&
      existing.version === engine.version &&
      typeof existing.update === 'function' &&
      !existing.disposed
    ) {
      existing.update(options);
    } else {
      try { existing?.dispose?.(); } catch {}
      window.__powertoolsAmbientFx = engine.attach(options);
    }
    ${buildAmbientPulseSource()}
    return Boolean(window.__powertoolsAmbientFx);
  } catch (error) {
    try { console.warn('[powertools-ambient-fx]', error); } catch {}
    return false;
  }
})()`
}

/** Restore after a renderer reload, before the next config apply arrives. */
export function buildAmbientRestoreSource() {
  return `;(() => {
  try {
    const raw = localStorage.getItem('powertools-ambient-fx');
    if (!raw) return;
    const settings = JSON.parse(raw);
    const engine = window.OrcaAmbientFX;
    if (!engine) return;
    engine.attach(engine.optionsFromUi(settings));
    ${buildAmbientPulseSource()}
  } catch {}
})()`
}

/**
 * The real send pulse. This listener is independent of the optional send
 * effect: Ambient FX must receive its shockwave even when the separate send
 * animation is switched off. It only observes Enter/composer send clicks and
 * never reads or changes editor text beyond a trim check.
 */
export function buildAmbientPulseSource() {
  return `;(() => {
  try {
    if (window.__powertoolsAmbientPulse) return;
    const clean = (value) => String(value || '').replace(/[\u200b\u200c\u200d\ufeff]/g, '').trim();
    const editorOf = (node) =>
      node && node.closest ? node.closest('[data-native-chat-prompt-editor="true"]') : null;
    const canPulse = (editor) => Boolean(editor && clean(editor.textContent));
    const fire = () => { try { window.__powertoolsAmbientFx?.pulse?.(1); } catch {} };
    const onKeyDown = (event) => {
      if (event.key !== 'Enter' || event.shiftKey || event.repeat) return;
      if (event.isComposing || event.keyCode === 229) return;
      const editor = editorOf(event.target);
      if (!editor || editor.closest('[data-queued-message-editor]')) return;
      if (canPulse(editor)) fire();
    };
    const onClick = (event) => {
      if (event.detail > 1) return;
      const target = event.target;
      const button = target && target.closest
        ? target.closest('button[data-variant="composer-primary"][data-size="icon-round"]')
        : null;
      if (!button || button.disabled) return;
      if (button.closest('[data-native-chat-critical-action="stop"]')) return;
      if (button.querySelector('[data-composer-primary-label]')) return;
      const card = button.closest('.native-chat-composer-card');
      const editor = card ? card.querySelector('[data-native-chat-prompt-editor="true"]') : null;
      if (canPulse(editor)) fire();
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('click', onClick, true);
    window.__powertoolsAmbientPulse = {
      dispose() {
        document.removeEventListener('keydown', onKeyDown, true);
        document.removeEventListener('click', onClick, true);
        if (window.__powertoolsAmbientPulse === this) delete window.__powertoolsAmbientPulse;
      }
    };
  } catch {}
})()`
}

/** Removes the controller, its canvas and every listener it owns. */
export function buildAmbientDisposeSource() {
  return `;(() => {
  try {
    window.__powertoolsAmbientFx?.dispose?.();
    window.__powertoolsAmbientPulse?.dispose?.();
  } catch {}
  try {
    delete window.__powertoolsAmbientFx;
  } catch {}
  document.querySelectorAll('.pt-ambient-canvas').forEach((el) => el.remove());
})()`
}
