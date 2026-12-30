// Marketplace contract for FX for Orca.
//
// These checks mirror the Orca community catalog rules: reserved id/name
// prefixes, required manifest metadata, image limits, relative asset paths,
// version alignment and the preserved custom data directory.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, isAbsolute, normalize, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const at = (...parts) => resolve(root, ...parts)
const manifest = JSON.parse(readFileSync(at('orca-plugin.json'), 'utf8'))
const pkg = JSON.parse(readFileSync(at('package.json'), 'utf8'))
const lock = JSON.parse(readFileSync(at('package-lock.json'), 'utf8'))
const html = readFileSync(at('panels/dashboard/index.html'), 'utf8')
const configSource = readFileSync(at('src/ui/config.ts'), 'utf8')
const readme = readFileSync(at('README.md'), 'utf8')
const release = readFileSync(at('RELEASE.md'), 'utf8')
const notice = readFileSync(at('NOTICE.md'), 'utf8')

const ALLOWED_MANIFEST_KEYS = new Set([
  '$schema',
  'manifestVersion',
  'execution',
  'id',
  'publisher',
  'name',
  'version',
  'description',
  'author',
  'repository',
  'license',
  'homepage',
  'icon',
  'engines',
  'main',
  'contributes',
  'capabilities',
  'cover',
  'screenshots',
  'pluginApi'
])

const RESERVED_PUBLISHERS = new Set([
  'stablyai',
  'official',
  'anthropic',
  'openai',
  'github'
])

/** Resolve a manifest-relative path and reject traversal / absolute paths. */
function safeRelativePath(value) {
  assert.equal(typeof value, 'string')
  assert.ok(value.length > 0, 'path is not empty')
  assert.ok(!isAbsolute(value), `${value} is relative`)
  assert.ok(!/^[A-Za-z]:/.test(value), `${value} has no drive prefix`)
  assert.ok(!value.includes('\\'), `${value} uses forward slashes`)
  const segments = value.split('/')
  assert.ok(!segments.includes('..'), `${value} has no parent traversal`)
  assert.ok(!segments.includes('.'), `${value} has no dot segment`)
  for (const segment of segments) {
    assert.ok(!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(segment), `${value} avoids Windows device names`)
  }
  const target = resolve(root, value)
  assert.ok(
    target === root || target.startsWith(root + sep),
    `${value} stays inside the plugin folder`
  )
  return target
}

function pngInfo(buffer) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  assert.ok(buffer.subarray(0, 8).equals(signature), 'PNG signature')
  assert.equal(buffer.subarray(12, 16).toString('ascii'), 'IHDR')
  const width = buffer.readUInt32BE(16)
  const height = buffer.readUInt32BE(20)
  let animated = false
  let offset = 8
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset)
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii')
    if (type === 'acTL') animated = true
    offset += 12 + length
  }
  return { format: 'png', width, height, animated }
}

function jpegInfo(buffer) {
  assert.equal(buffer[0], 0xff)
  assert.equal(buffer[1], 0xd8)
  let offset = 2
  while (offset + 4 <= buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1
      continue
    }
    const marker = buffer[offset + 1]
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2
      continue
    }
    const length = buffer.readUInt16BE(offset + 2)
    const isSof = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
    if (isSof) {
      return {
        format: 'jpeg',
        width: buffer.readUInt16BE(offset + 7),
        height: buffer.readUInt16BE(offset + 5),
        animated: false
      }
    }
    offset += 2 + length
  }
  throw new Error('JPEG size not found')
}

function webpInfo(buffer) {
  assert.equal(buffer.subarray(0, 4).toString('ascii'), 'RIFF')
  assert.equal(buffer.subarray(8, 12).toString('ascii'), 'WEBP')
  const chunk = buffer.subarray(12, 16).toString('ascii')
  if (chunk === 'VP8X') {
    const width = 1 + buffer.readUIntLE(24, 3)
    const height = 1 + buffer.readUIntLE(27, 3)
    return {
      format: 'webp',
      width,
      height,
      animated: buffer.includes(Buffer.from('ANIM'))
    }
  }
  if (chunk === 'VP8 ') {
    return {
      format: 'webp',
      width: buffer.readUInt16LE(26) & 0x3fff,
      height: buffer.readUInt16LE(28) & 0x3fff,
      animated: false
    }
  }
  if (chunk === 'VP8L') {
    const bits = buffer.readUInt32LE(21)
    return {
      format: 'webp',
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1,
      animated: false
    }
  }
  throw new Error(`Unknown WEBP chunk ${chunk}`)
}

function imageInfo(path) {
  const buffer = readFileSync(path)
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ...pngInfo(buffer), bytes: buffer.length }
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return { ...jpegInfo(buffer), bytes: buffer.length }
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF') {
    return { ...webpInfo(buffer), bytes: buffer.length }
  }
  throw new Error(`${path} is not PNG, JPEG or WEBP`)
}

test('manifest uses a marketplace-safe id and display name', () => {
  assert.equal(manifest.manifestVersion, 2)
  assert.equal(manifest.execution, 'trusted-worker')
  assert.equal(manifest.id, 'fx')
  assert.match(manifest.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'id is kebab-case')
  assert.ok(!manifest.id.startsWith('orca-'), 'id does not use the reserved orca- prefix')
  assert.ok(!['constructor', 'prototype'].includes(manifest.id), 'id is not reserved')
  assert.equal(manifest.name, 'FX for Orca')
  assert.ok(!/^orca\b/i.test(manifest.name.trim()), 'name does not start with the reserved word Orca')
  assert.equal(manifest.publisher, undefined, 'publisher stays derived from the repository owner')

  const repository = new URL(manifest.repository)
  const owner = repository.pathname.replace(/^\/+/, '').split('/')[0].toLowerCase()
  assert.equal(owner, 'null-mat')
  assert.ok(!RESERVED_PUBLISHERS.has(owner), 'publisher is not reserved')
  assert.ok(!owner.startsWith('orca'), 'publisher does not start with orca')
  assert.equal(`${owner}.${manifest.id}`, 'null-mat.fx')
})

test('manifest declares the required marketplace metadata and no unknown keys', () => {
  for (const key of Object.keys(manifest)) {
    assert.ok(ALLOWED_MANIFEST_KEYS.has(key), `manifest key ${key} is part of the schema`)
  }
  for (const key of ['categories', 'keywords', 'tags']) {
    assert.ok(!(key in manifest), `${key} is not a manifest field`)
  }
  assert.equal(manifest.license, 'MIT')
  assert.equal(manifest.repository, 'https://github.com/NULL-mat/orca-fx')
  assert.equal(manifest.homepage, 'https://github.com/NULL-mat/orca-fx')
  assert.match(manifest.homepage, /^https:\/\//)
  assert.equal(manifest.author?.name, 'NULL-mat')
  assert.match(manifest.author?.url ?? '', /^https:\/\//)
  assert.equal(manifest.engines?.orca, '>=1.4.310')
  assert.equal(manifest.pluginApi, 1)
  assert.match(manifest.description ?? '', /FX for Orca/)
  assert.equal(manifest.icon, 'assets/icon.png')
  assert.ok(existsSync(at('LICENSE')), 'LICENSE file exists')
  assert.match(readFileSync(at('LICENSE'), 'utf8'), /^MIT License/)
  assert.match(notice, /FX for Orca/)
  assert.match(notice, /MIT License/)
})

test('version 0.3.0 is aligned across manifest, package, lockfile, panel and docs', () => {
  assert.equal(manifest.version, '0.3.0')
  assert.equal(pkg.name, 'orca-fx', 'repository package name stays orca-fx')
  assert.equal(pkg.version, manifest.version)
  assert.equal(lock.version, manifest.version)
  assert.equal(lock.packages?.['']?.version, manifest.version)
  assert.match(html, /version: '0\.3\.0'/)
  assert.match(html, /id: 'local\.fx'/)
  assert.match(html, /requiredOrca: '>=1\.4\.310'/)
  assert.match(readme, /version-0\.3\.0/)
  assert.match(readme, /当前 `0\.3\.0`/)
  assert.match(release, /0\.3\.0/)
  assert.match(release, /FX for Orca/)
})

test('icon and cover exist, are static, square/16:10 and within size limits', () => {
  const iconPath = safeRelativePath(manifest.icon)
  assert.ok(existsSync(iconPath), 'icon exists')
  const icon = imageInfo(iconPath)
  assert.equal(icon.width, icon.height, 'icon is square')
  assert.ok(icon.width >= 128, 'icon is at least 128x128')
  assert.ok(icon.bytes <= 256 * 1024, `icon is at most 256 KB (got ${icon.bytes})`)
  assert.equal(icon.animated, false, 'icon is static')

  if (manifest.cover) {
    const coverPath = safeRelativePath(manifest.cover.path)
    assert.ok(existsSync(coverPath), 'cover exists')
    const cover = imageInfo(coverPath)
    assert.ok(cover.width >= 800 && cover.height >= 500, 'cover is at least 800x500')
    assert.ok(cover.width * 10 === cover.height * 16, 'cover is 16:10')
    assert.ok(cover.bytes <= 1024 * 1024, `cover is at most 1024 KB (got ${cover.bytes})`)
    assert.equal(cover.animated, false, 'cover is static')
    assert.ok(typeof manifest.cover.alt === 'string' && manifest.cover.alt.trim().length > 0)
  }

  const screenshots = manifest.screenshots ?? []
  assert.ok(Array.isArray(screenshots), 'screenshots is an array')
  assert.ok(screenshots.length <= 6, 'at most six screenshots')
  let total = 0
  for (const shot of screenshots) {
    const shotPath = safeRelativePath(shot.path)
    assert.ok(existsSync(shotPath), `${shot.path} exists`)
    const info = imageInfo(shotPath)
    assert.ok(info.width >= 1280 && info.height >= 800, `${shot.path} is at least 1280x800`)
    assert.ok(info.bytes <= 1536 * 1024, `${shot.path} is at most 1536 KB`)
    assert.equal(info.animated, false, `${shot.path} is static`)
    assert.ok(typeof shot.alt === 'string' && shot.alt.trim().length > 0)
    total += info.bytes
  }
  assert.ok(total <= 8 * 1024 * 1024, 'all screenshots together are at most 8 MB')
})

test('every file named by the manifest stays inside the plugin folder', () => {
  const named = [
    manifest.main,
    ...manifest.contributes.panels.map((panel) => panel.entry),
    ...manifest.contributes.themes.map((theme) => theme.path),
    ...manifest.contributes.terminalThemes.map((theme) => theme.path)
  ]
  for (const value of named) {
    const target = safeRelativePath(value)
    assert.ok(existsSync(target), `${value} exists`)
    assert.ok(statSync(target).isFile(), `${value} is a file`)
    assert.ok(relative(root, target) && !relative(root, target).startsWith('..'))
  }
  const resolved = normalize(at('assets/icon.png')).toLowerCase()
  assert.ok(resolved.startsWith(normalize(root).toLowerCase()))
})

test('panel, commands and themes use the new display name without reserved prefixes', () => {
  assert.match(html, /<title>FX for Orca<\/title>/)
  assert.match(html, /<h1 data-i18n="title">FX for Orca<\/h1>/)
  assert.match(html, /title: 'FX for Orca'/)
  assert.match(manifest.contributes.panels[0].title, /^FX for Orca$/)
  const named = [
    ...manifest.contributes.panels.map((panel) => panel.title),
    ...manifest.contributes.commands.map((command) => command.title),
    ...manifest.contributes.themes.map((theme) => theme.title),
    ...manifest.contributes.terminalThemes.map((theme) => theme.title),
    ...manifest.contributes.statusBarItems.map((item) => item.tooltip ?? '')
  ]
  for (const value of named) {
    assert.ok(!/^\s*orca\b/i.test(value), `${value} does not start with reserved Orca`)
  }
})

test('custom data directory and legacy migration stay unchanged', () => {
  assert.match(configSource, /const DATA_DIR_NAME = 'orca-fx'/)
  assert.match(configSource, /const LEGACY_DATA_DIR_NAME = 'agy-powertools'/)
  assert.match(configSource, /function migrateLegacyDataDir/)
  assert.match(readme, /%APPDATA%\\orca\\orca-fx/)
  assert.match(readme, /local\.orca-fx/)
  assert.match(readme, /插件设置、审批与启用状态可能需要重新确认/)
  assert.match(readme, /现有配置与审计不会丢失/)
})

test('marketplace build contains no host-renderer injector or relaunch helper', () => {
  assert.equal(existsSync(at('tools/ui-inject.mjs')), false)
  assert.equal(existsSync(at('tools/powertools-ui.css')), false)
  assert.equal(existsSync(at('tools/powertools-ui.cmd')), false)
  assert.equal(existsSync(at('tools/restart-with-delay.cmd')), false)
  const worker = readFileSync(at('src/worker.ts'), 'utf8')
  assert.doesNotMatch(worker, /node:worker_threads|startUiWorker|maybeAutoRelaunch/)
  assert.doesNotMatch(manifest.contributes.commands.map((c) => c.id).join(','), /ui\.toggleCompact/)
  assert.equal(manifest.contributes.statusBarItems.some((item) => item.id === 'ui'), false)
})
