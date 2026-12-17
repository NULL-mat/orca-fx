#!/usr/bin/env node
// Headless Chrome screenshot for one skin preview page via CDP.
// Usage:
//   node orca-skins-v2/preview/shot.mjs --page frost --out out.png --w 970 --h 510 [--port 9341]
//     [--motion 0|1] [--strength 0.6] [--speed 0.35] [--density 0.55] [--glow 0.45]
//     [--pointer 0.8,0.2] [--wait 900] [--title 0|1]
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
function arg(name, fallback) {
  const index = args.indexOf('--' + name)
  return index >= 0 && args[index + 1] !== undefined ? args[index + 1] : fallback
}
const page = arg('page', 'frost')
const out = resolve(arg('out', join(here, '..', 'screenshots', page + '.png')))
const width = Number(arg('w', 970))
const height = Number(arg('h', 510))
const radius = Number(arg('radius', height <= 140 ? 14 : 24))
const compact = arg('compact', height <= 140 ? '1' : '0')
const motion = arg('motion', '1')
const port = Number(arg('port', 9340 + ({ frost: 1, aurora: 2, metal: 3, pixel: 4 }[page] || 9)))
const wait = Number(arg('wait', 900))
const chromePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const profile = mkdtempSync(join(tmpdir(), 'orac-skin-shot-'))
const query = new URLSearchParams({ w: String(width), h: String(height), radius: String(radius), compact, motion })
for (const key of ['strength', 'speed', 'density', 'glow', 'pointer', 'primary', 'secondary']) {
  const value = arg(key, '')
  if (value !== '') query.set(key, value)
}
const url = pathToFileURL(join(here, page + '.html')).href + '?' + query.toString()
const hostPad = 28 + 42
const viewW = width + 2 * 28
const viewH = height + 2 * 28 + (compact === '1' ? 0 : 34)

const chrome = spawn(chromePath, [
  '--headless=new',
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-webgl',
  '--ignore-gpu-blocklist',
  '--hide-scrollbars',
  '--no-sandbox',
  '--allow-file-access-from-files',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--force-device-scale-factor=1',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`,
  'about:blank'
], { stdio: 'ignore', windowsHide: true })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function waitVersion() {
  for (let i = 0; i < 120; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`)
      if (res.ok) return
    } catch {}
    await sleep(100)
  }
  throw new Error('Chrome did not expose a debug port on ' + port)
}

function connect(wsUrl) {
  return new Promise((resolvePromise, reject) => {
    const ws = new WebSocket(wsUrl)
    let nextId = 1
    const pending = new Map()
    ws.onopen = () => resolvePromise({
      send(method, params = {}) {
        return new Promise((res, rej) => {
          const id = nextId++
          pending.set(id, { res, rej })
          ws.send(JSON.stringify({ id, method, params }))
        })
      },
      close() { ws.close() }
    })
    ws.onerror = () => reject(new Error('CDP socket error'))
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data)
      if (!msg.id || !pending.has(msg.id)) return
      const { res, rej } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) rej(new Error(msg.error.message))
      else res(msg.result)
    }
  })
}

try {
  mkdirSync(dirname(out), { recursive: true })
  await waitVersion()
  const target = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' }).then((r) => r.json())
  const client = await connect(target.webSocketDebuggerUrl)
  await client.send('Page.enable')
  await client.send('Runtime.enable')
  await client.send('Emulation.setDeviceMetricsOverride', {
    width: viewW, height: viewH, deviceScaleFactor: 1, mobile: false
  })
  await client.send('Page.navigate', { url })
  await sleep(wait)
  const state = await client.send('Runtime.evaluate', {
    expression: 'JSON.stringify({ready: window.__harness && window.__harness.ready, error: window.__harness && window.__harness.error, diag: window.__skinController && typeof window.__skinController.diagnostics === "function" ? window.__skinController.diagnostics() : null, title: document.querySelector(".preview-title").textContent})',
    returnByValue: true
  })
  const info = JSON.parse(state.result.value || '{}')
  if (info.error) {
    console.error('HARNESS ERROR:', info.error)
    process.exitCode = 1
  }
  const shot = await client.send('Page.captureScreenshot', { format: 'png', fromSurface: true })
  writeFileSync(out, Buffer.from(shot.data, 'base64'))
  console.log(JSON.stringify({ out, width: viewW, height: viewH, ...info }))
  client.close()
} finally {
  chrome.kill()
  await sleep(250)
  try { rmSync(profile, { recursive: true, force: true }) } catch {}
}
