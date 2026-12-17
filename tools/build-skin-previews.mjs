#!/usr/bin/env node
/**
 * Regenerates the static gallery previews for the four procedural skins from
 * the same seeded model the runtime uses. The composer never paints these
 * images; they are the public `skins.json` thumbnails (marketplace listing,
 * fallback card when the panel's engine is unavailable).
 *
 * Run: node tools/build-skin-previews.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const SKINS_PATH = fileURLToPath(new URL('../skins.json', import.meta.url))
const ENGINE_PATH = fileURLToPath(new URL('../panels/dashboard/skin-studio.js', import.meta.url))

/** Load the classic engine exactly like the injector and the tests do. */
function loadEngine() {
  const sandbox = {
    Math,
    JSON,
    Array,
    Object,
    Number,
    String,
    Boolean,
    isFinite,
    parseFloat,
    parseInt
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(readFileSync(ENGINE_PATH, 'utf8'), sandbox)
  return sandbox.OrcaSkinStudio
}

const engine = loadEngine()

export const SKIN_STUDIO_ENTRIES = [
  {
    id: 'frosted-crystal',
    name: '冰晶霜华',
    nameEn: 'Frosted Crystal',
    description: '清透冰蓝霜面，角落晶簇与折射冷光',
    descriptionEn: 'Translucent icy frost, faceted corner shards and refractive cold light',
    tone: 'light',
    veil: 35,
    previewTheme: 'light',
    settings: { skin: 'frosted-crystal' }
  },
  {
    id: 'aurora-glass',
    name: '极光玻璃',
    nameEn: 'Aurora Glass',
    description: '深蓝紫玻璃上缓慢流动的极光绸带',
    descriptionEn: 'Slow aurora ribbons drifting across deep blue-violet glass',
    tone: 'dark',
    veil: 30,
    previewTheme: 'dark',
    settings: { skin: 'aurora-glass' }
  },
  {
    id: 'liquid-metal-skin',
    name: '液态金属',
    nameEn: 'Liquid Metal',
    description: '石墨金属表面与流动汞面高光',
    descriptionEn: 'Graphite metal with flowing mercury surfaces and travelling highlights',
    tone: 'dark',
    veil: 30,
    previewTheme: 'dark',
    settings: { skin: 'liquid-metal-skin' }
  },
  {
    id: 'pixel-neon',
    name: '像素霓虹',
    nameEn: 'Pixel Neon',
    description: '深紫黑底上的霓虹边框与局部像素点阵',
    descriptionEn: 'Neon border and local pixel matrix over deep purple-black',
    tone: 'dark',
    veil: 30,
    previewTheme: 'dark',
    settings: { skin: 'pixel-neon' }
  }
]

export function buildPreviews(width = 480, height = 160) {
  const previews = new Map()
  for (const entry of SKIN_STUDIO_ENTRIES) {
    previews.set(
      entry.id,
      engine.svgDataUrl(
        engine.buildSkinPreviewSvg(entry.settings, width, height, entry.previewTheme)
      )
    )
  }
  return previews
}

export function updateSkinLibrary(raw, width = 480, height = 160) {
  const list = Array.isArray(raw) ? raw.slice() : Array.isArray(raw?.skins) ? raw.skins.slice() : []
  const previews = buildPreviews(width, height)
  for (const entry of SKIN_STUDIO_ENTRIES) {
    const next = {
      id: entry.id,
      name: entry.name,
      nameEn: entry.nameEn,
      description: entry.description,
      descriptionEn: entry.descriptionEn,
      tone: entry.tone,
      veil: entry.veil,
      image: previews.get(entry.id)
    }
    const index = list.findIndex((item) => item && item.id === entry.id)
    if (index >= 0) list[index] = { ...list[index], ...next }
    else list.push(next)
  }
  return Array.isArray(raw) ? list : { ...raw, skins: list }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const raw = JSON.parse(readFileSync(SKINS_PATH, 'utf8'))
  const next = updateSkinLibrary(raw)
  writeFileSync(SKINS_PATH, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  const previews = buildPreviews()
  for (const [id, image] of previews) console.log(`${id}: ${image.length} chars`)
}
