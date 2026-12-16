#!/usr/bin/env node
/**
 * Regenerate the static Frosted Crystal gallery preview in `skins.json`.
 *
 * The composer effect is procedural; this SVG exists only for the settings
 * gallery. It is built from the same seeded model as the live overlay, so the
 * thumbnail and the real frost share their geometry language without the
 * panel ever painting the image onto the composer.
 *
 * Usage: node tools/build-crystal-preview.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const SKINS_PATH = fileURLToPath(new URL('../skins.json', import.meta.url))
const ENGINE_PATH = fileURLToPath(new URL('../panels/dashboard/frosted-crystal.js', import.meta.url))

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
const api = sandbox.OrcaFrostedCrystal
if (!api) throw new Error('frosted-crystal.js did not expose OrcaFrostedCrystal')

const svg = api.buildPreviewSvg(api.DEFAULTS, 960, 240, 'light')
const image = api.svgDataUrl(svg)
if (image.length > 96_000) {
  throw new Error(`preview is ${image.length} chars, over the 96000 skin limit`)
}

const library = JSON.parse(readFileSync(SKINS_PATH, 'utf8'))
const list = Array.isArray(library) ? library : library.skins
const entry = {
  id: 'frosted-crystal',
  name: '冰晶',
  nameEn: 'Frosted Crystal',
  tone: 'light',
  veil: 35,
  image
}
const index = list.findIndex((item) => item && item.id === 'frosted-crystal')
if (index >= 0) list[index] = entry
else list.push(entry)
writeFileSync(SKINS_PATH, `${JSON.stringify(library, null, 2)}\n`, 'utf8')
console.log(`wrote frosted-crystal preview (${image.length} chars) to ${SKINS_PATH}`)
