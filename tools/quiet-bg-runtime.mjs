#!/usr/bin/env node
/**
 * Node-side bridge between the quiet background controls and the CSS runtime.
 * The engine is `panels/dashboard/quiet-bg.js`, a classic script shared with
 * the panel's live preview and the injector's evaluated source; this module
 * reads the shared WebP textures and wraps the engine in the expression the
 * CDP injector evaluates in Orca.
 */
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import '../panels/dashboard/quiet-bg.js'

const engineApi = globalThis.OrcaQuietBG

export const QUIET_BG_ENGINE_PATH = fileURLToPath(
  new URL('../panels/dashboard/quiet-bg.js', import.meta.url)
)
export const QUIET_BG_CATALOG = Object.freeze(
  (engineApi?.themes ?? []).map((theme) => Object.freeze({ ...theme }))
)
export const QUIET_BG_IDS = Object.freeze(QUIET_BG_CATALOG.map((theme) => theme.id))

const DARK_TEXTURE_DIR = fileURLToPath(
  new URL('../orca-quiet-bg/textures/', import.meta.url)
)
const LIGHT_TEXTURE_DIR = fileURLToPath(
  new URL('../assets/quiet-bg/', import.meta.url)
)

let engineCache = null
let assetCache = null

export function readQuietBgEngine() {
  try {
    const stat = statSync(QUIET_BG_ENGINE_PATH)
    const stamp = `${stat.mtimeMs}:${stat.size}`
    if (engineCache && engineCache.stamp === stamp) return engineCache.source
    const source = readFileSync(QUIET_BG_ENGINE_PATH, 'utf8')
    engineCache = { stamp, source }
    return source
  } catch {
    return engineCache?.source ?? ''
  }
}

export function isQuietBgPreset(value) {
  return typeof value === 'string' && QUIET_BG_IDS.includes(value.trim())
}

export function quietBgPreset(value) {
  return QUIET_BG_CATALOG.find((theme) => theme.id === value) ?? null
}

function textureFile(dir, name) {
  return `${dir}${name}`
}

function readAsDataUrl(file, mime) {
  try {
    return `data:${mime};base64,${readFileSync(file).toString('base64')}`
  } catch {
    return ''
  }
}

/**
 * Dark textures come straight from the committed quiet-bg reference; the
 * light-theme variants live next to the plugin assets and are derived from
 * the same pixels. Cache keyed by file stamps so replacing a texture while
 * the injector runs is picked up on the next apply.
 */
export function readQuietBgAssets() {
  const stamps = []
  for (const theme of QUIET_BG_CATALOG) {
    for (const file of [
      textureFile(DARK_TEXTURE_DIR, `${theme.key}.webp`),
      textureFile(LIGHT_TEXTURE_DIR, `${theme.key}-light.webp`)
    ]) {
      try {
        const stat = statSync(file)
        stamps.push(`${file}:${stat.mtimeMs}:${stat.size}`)
      } catch {
        stamps.push(`${file}:missing`)
      }
    }
  }
  const stamp = stamps.join('|')
  if (assetCache && assetCache.stamp === stamp) return assetCache.assets
  const assets = {}
  for (const theme of QUIET_BG_CATALOG) {
    assets[theme.key] = {
      dark: readAsDataUrl(textureFile(DARK_TEXTURE_DIR, `${theme.key}.webp`), 'image/webp'),
      light: readAsDataUrl(
        textureFile(LIGHT_TEXTURE_DIR, `${theme.key}-light.webp`),
        'image/webp'
      )
    }
  }
  assetCache = { stamp, assets }
  return assets
}

export function quietBgAssetsFor(preset) {
  const theme = quietBgPreset(preset)
  if (!theme) return {}
  return { [theme.key]: readQuietBgAssets()[theme.key] }
}

/**
 * True when the flat UI config selects one of the quiet presets. Legacy
 * library presets and custom images stay on the original image paint path.
 */
export function quietBgEnabled(config) {
  return Boolean(
    config &&
      config.appBackground === true &&
      isQuietBgPreset(config.appBackgroundPreset)
  )
}

function boundedNumber(value, min, max, fallback) {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback
}

/**
 * Translate the flat UI config into the engine's own object. The engine
 * normalizes again, so the panel, worker and injector agree on every value.
 */
export function quietBgConfigFromUi(config) {
  const raw = config && typeof config === 'object' ? config : {}
  const preset =
    typeof raw.appBackgroundPreset === 'string' ? raw.appBackgroundPreset.trim() : ''
  const scope = ['both', 'chat', 'sidebar'].includes(raw.appBackgroundScope)
    ? raw.appBackgroundScope
    : 'both'
  return {
    theme: preset,
    mask: boundedNumber(raw.appBackgroundVeil, 0, 90, 55) / 100,
    texture: boundedNumber(raw.appBackgroundTexture, 0, 100, 100) / 100,
    animated: raw.appBackgroundMotion === true,
    enabled: raw.appBackground === true,
    scope,
    tone: 'auto'
  }
}

export function buildQuietBgEngineSource() {
  return readQuietBgEngine()
}

export function buildQuietBgDisposeSource() {
  return `;(() => {
  try { window.__powertoolsQuietBg?.destroy?.(); } catch {}
  try { delete window.__powertoolsQuietBg; } catch {}
  try { localStorage.removeItem('powertools-quiet-bg'); } catch {}
  document.querySelectorAll('.orca-quiet-bg-layer').forEach((el) => el.remove());
})()`
}

export function buildQuietBgSource(config) {
  if (!quietBgEnabled(config)) return buildQuietBgDisposeSource()
  const source = readQuietBgEngine()
  if (!source.trim()) return buildQuietBgDisposeSource()
  const settings = {
    ...quietBgConfigFromUi(config),
    assets: quietBgAssetsFor(config.appBackgroundPreset)
  }
  return `;(() => {
  try {
    ${source}
    const engine = window.OrcaQuietBG;
    if (!engine) return false;
    const settings = ${JSON.stringify(settings)};
    try { localStorage.setItem('powertools-quiet-bg', JSON.stringify(settings)); } catch {}
    const existing = window.__powertoolsQuietBg;
    if (
      existing &&
      existing.version === engine.version &&
      existing.document === document &&
      typeof existing.update === 'function' &&
      !existing.destroyed
    ) {
      existing.update(settings);
    } else {
      try { existing?.destroy?.(); } catch {}
      window.__powertoolsQuietBg = engine.attach(settings);
    }
    return Boolean(window.__powertoolsQuietBg);
  } catch (error) {
    try { console.warn('[powertools-quiet-bg]', error); } catch {}
    return false;
  }
})()`
}

export function buildQuietBgBootstrapSource() {
  return `;(() => {
  try {
    const raw = localStorage.getItem('powertools-quiet-bg');
    if (!raw) return;
    const settings = JSON.parse(raw);
    window.OrcaQuietBG?.attach?.(settings);
  } catch {}
})()`
}
