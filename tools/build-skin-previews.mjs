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
  },
  {
    id: 'nebula',
    name: '星云深空',
    nameEn: 'Nebula Deep Space',
    description: '深蓝紫宇宙中向右聚集的星云光带与稀疏星尘',
    descriptionEn: 'Deep blue-violet space with a nebula band gathering to the right',
    tone: 'dark',
    veil: 30,
    previewTheme: 'dark',
    settings: { skin: 'nebula' }
  },
  {
    id: 'ripple',
    name: '水波玻璃',
    nameEn: 'Ripple Glass',
    description: '深蓝玻璃下的水面折射与宽窄不一的焦散光纹',
    descriptionEn: 'Refracted water and uneven caustic bands beneath deep blue glass',
    tone: 'dark',
    veil: 30,
    previewTheme: 'dark',
    settings: { skin: 'ripple' }
  },
  {
    id: 'obsidian',
    name: '暗曜玻璃',
    nameEn: 'Obsidian Glass',
    description: '近黑镜面、宽阔弧形切面与银蓝锐利高光',
    descriptionEn: 'Near-black mirror with a broad curved facet and sharp silver-blue light',
    tone: 'dark',
    veil: 30,
    previewTheme: 'dark',
    settings: { skin: 'obsidian' }
  },
  {
    id: 'dawn',
    name: '薄雾晨光',
    nameEn: 'Misty Dawn',
    description: '低饱和蓝紫雾层与地平线旁半露的暖色太阳',
    descriptionEn: 'Low-saturation blue-violet fog and a half-hidden warm sun at the horizon',
    tone: 'light',
    veil: 35,
    previewTheme: 'light',
    settings: { skin: 'dawn' }
  },
  {
    id: 'cyber',
    name: '赛博霓虹',
    nameEn: 'Cyber Neon',
    description: '青蓝至紫粉的细边缘光带与消散中的数字点阵',
    descriptionEn: 'Cyan-to-pink edge light with dissolving circuit traces and pixel matrix',
    tone: 'dark',
    veil: 30,
    previewTheme: 'dark',
    settings: { skin: 'cyber' }
  },
  {
    id: 'jade',
    name: '翡翠玉石',
    nameEn: 'Jade',
    description: '深翡翠矿物层、温润光泽与纤细金色矿脉',
    descriptionEn: 'Deep emerald mineral layers, soft translucency and fine gold veins',
    tone: 'light',
    veil: 35,
    previewTheme: 'light',
    settings: { skin: 'jade' }
  },
  {
    id: 'silk',
    name: '流光丝绸',
    nameEn: 'Flowing Silk',
    description: '银紫丝绸的宽阔褶皱、各向异性光泽与连续流动感',
    descriptionEn: 'Broad silver-violet silk folds with anisotropic sheen and continuous flow',
    tone: 'light',
    veil: 35,
    previewTheme: 'light',
    settings: { skin: 'silk' }
  },
  {
    id: 'lava',
    name: '熔岩晶体',
    nameEn: 'Lava Crystal',
    description: '黑色岩石切面、分叉裂纹与橙金熔流高光',
    descriptionEn: 'Black rock facets, branching fissures and orange-gold molten highlights',
    tone: 'dark',
    veil: 30,
    previewTheme: 'dark',
    settings: { skin: 'lava' }
  }
]

/** Static image skins removed when the V3 material library replaces them. */
export const REMOVED_STATIC_SKINS = [
  'frost',
  'paper',
  'mist',
  'sakura',
  'aurora',
  'graphite',
  'ocean',
  'sunset'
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
  const source = Array.isArray(raw) ? raw.slice() : Array.isArray(raw?.skins) ? raw.skins.slice() : []
  const removed = new Set(REMOVED_STATIC_SKINS)
  const list = source.filter((item) => !item || !removed.has(item.id))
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
