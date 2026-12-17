import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { SkinEntry } from '../protocol'

const SKINS_PATH = fileURLToPath(new URL('../../skins.json', import.meta.url))
const MAX_ENTRIES = 32
const MAX_ID = 48
const MAX_NAME = 64
const MAX_DESCRIPTION = 160
const MAX_IMAGE_CHARS = 96_000
const MAX_TOTAL_CHARS = 200_000

type Cache = { stamp: string; entries: SkinEntry[] }
let cache: Cache | null = null

function text(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.trim() && value.length <= max ? value.trim() : null
}

function dataUrl(value: unknown): string | null {
  return typeof value === 'string' &&
    value.startsWith('data:image/') &&
    value.length <= MAX_IMAGE_CHARS
    ? value
    : null
}

function veil(value: unknown): number {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(90, Math.max(0, number)) : 35
}

/**
 * Reads the editable skin library. Built-in entries ship in `skins.json`;
 * adding another entry there is enough for the panel and the injector to see
 * it. The total image budget keeps `ui.get` and `ui.changed` under the panel
 * IPC limit; large photos belong in the custom-image slot instead.
 */
export function readSkinLibrary(): SkinEntry[] {
  try {
    const stat = statSync(SKINS_PATH)
    const stamp = `${stat.mtimeMs}:${stat.size}`
    if (cache && cache.stamp === stamp) return cache.entries

    const raw = JSON.parse(readFileSync(SKINS_PATH, 'utf8')) as unknown
    const list = Array.isArray(raw)
      ? raw
      : raw && typeof raw === 'object' && Array.isArray((raw as { skins?: unknown }).skins)
        ? (raw as { skins: unknown[] }).skins
        : []

    const entries: SkinEntry[] = []
    const seen = new Set<string>()
    let total = 0
    for (const item of list.slice(0, MAX_ENTRIES)) {
      if (!item || typeof item !== 'object') continue
      const record = item as Record<string, unknown>
      const id = text(record.id, MAX_ID)
      const name = text(record.name, MAX_NAME)
      const image = dataUrl(record.image)
      if (!id || !/^[a-z0-9][a-z0-9-]*$/.test(id) || !name || !image || seen.has(id)) continue
      if (total + image.length > MAX_TOTAL_CHARS) continue
      const nameEn = text(record.nameEn, MAX_NAME) ?? undefined
      const description = text(record.description, MAX_DESCRIPTION) ?? undefined
      const descriptionEn = text(record.descriptionEn, MAX_DESCRIPTION) ?? undefined
      const tone = record.tone === 'light' || record.tone === 'dark' ? record.tone : undefined
      entries.push({
        id,
        name,
        ...(nameEn ? { nameEn } : {}),
        ...(description ? { description } : {}),
        ...(descriptionEn ? { descriptionEn } : {}),
        ...(tone ? { tone } : {}),
        veil: veil(record.veil),
        image
      })
      seen.add(id)
      total += image.length
    }
    cache = { stamp, entries }
    return entries
  } catch {
    return cache?.entries ?? []
  }
}
