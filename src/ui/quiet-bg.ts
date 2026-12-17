import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import '../../panels/dashboard/quiet-bg.js'

type QuietEngineTheme = {
  id: string
  key: string
  name: string
  nameEn: string
  description: string
  descriptionEn: string
  base: string
  lightBase: string
  maskColor: string
  lightMaskColor: string
  position: string
}

type QuietEngineApi = {
  themes: QuietEngineTheme[]
  isQuietPreset(value: unknown): boolean
}

const engine = (globalThis as unknown as { OrcaQuietBG?: QuietEngineApi }).OrcaQuietBG

export type QuietBackgroundEntry = QuietEngineTheme & {
  /** Dark-theme WebP as a data URL, read from `orca-quiet-bg/textures`. */
  image: string
  /** Light-theme WebP derived from the same texture, as a data URL. */
  lightImage: string
}

const DARK_TEXTURE_DIR = fileURLToPath(
  new URL('../../orca-quiet-bg/textures/', import.meta.url)
)
const LIGHT_TEXTURE_DIR = fileURLToPath(
  new URL('../../assets/quiet-bg/', import.meta.url)
)

/** Namespaced ids so the built-in `silk` skin stays a separate preset. */
export const QUIET_BACKGROUND_IDS: readonly string[] = Object.freeze(
  (engine?.themes ?? []).map((theme) => theme.id)
)

export const QUIET_BACKGROUND_DEFAULTS = Object.freeze({
  appBackgroundTexture: 100,
  appBackgroundMotion: false
})

export function isQuietBackgroundPreset(value: unknown): boolean {
  if (typeof value !== 'string') return false
  const id = value.trim()
  return QUIET_BACKGROUND_IDS.includes(id)
}

type Cache = { stamp: string; entries: QuietBackgroundEntry[] }
let cache: Cache | null = null

function dataUrl(file: string): string {
  try {
    return `data:image/webp;base64,${readFileSync(file).toString('base64')}`
  } catch {
    return ''
  }
}

function stampOf(file: string): string {
  try {
    const stat = statSync(file)
    return `${file}:${stat.mtimeMs}:${stat.size}`
  } catch {
    return `${file}:missing`
  }
}

/**
 * The six quiet presets with their real texture thumbnails. Dark textures
 * come from the committed `orca-quiet-bg/textures` library; light variants
 * are derived from the same pixels so the panel thumbnail always matches the
 * material the injector paints.
 */
export function readQuietBackgrounds(): QuietBackgroundEntry[] {
  const themes = engine?.themes ?? []
  const stamp = themes
    .flatMap((theme) => [
      stampOf(`${DARK_TEXTURE_DIR}${theme.key}.webp`),
      stampOf(`${LIGHT_TEXTURE_DIR}${theme.key}-light.webp`)
    ])
    .join('|')
  if (cache && cache.stamp === stamp) return cache.entries
  const entries = themes.map((theme) => ({
    ...theme,
    image: dataUrl(`${DARK_TEXTURE_DIR}${theme.key}.webp`),
    lightImage: dataUrl(`${LIGHT_TEXTURE_DIR}${theme.key}-light.webp`) || dataUrl(`${DARK_TEXTURE_DIR}${theme.key}.webp`)
  }))
  cache = { stamp, entries }
  return entries
}
