import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'

export function readPort() {
  const base = process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming')
  const raw = readFileSync(join(base, 'orca', 'DevToolsActivePort'), 'utf8')
  return Number(raw.split(/\r?\n/)[0])
}

export async function targets(port) {
  const res = await fetch(`http://127.0.0.1:${port}/json`)
  return res.json()
}

export async function connectPage(port) {
  const list = await targets(port)
  const page = list.find((t) => t.type === 'page' && /Orca/.test(t.title)) ?? list.find((t) => t.type === 'page')
  if (!page) throw new Error('no page target')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true })
    ws.addEventListener('error', reject, { once: true })
  })
  let id = 0
  const pending = new Map()
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data)
    if (!msg.id) return
    const job = pending.get(msg.id)
    if (!job) return
    pending.delete(msg.id)
    if (msg.error) job.reject(new Error(msg.error.message))
    else job.resolve(msg.result)
  })
  function send(method, params = {}) {
    id += 1
    const messageId = id
    return new Promise((resolve, reject) => {
      pending.set(messageId, { resolve, reject })
      ws.send(JSON.stringify({ id: messageId, method, params }))
    })
  }
  async function evaluate(expression) {
    const result = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true
    })
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
    }
    return result.result.value
  }
  async function screenshot(path, clip) {
    const result = await send('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: false,
      ...(clip ? { clip: { ...clip, scale: clip.scale ?? 1 } } : {})
    })
    const { writeFileSync } = await import('node:fs')
    writeFileSync(path, Buffer.from(result.data, 'base64'))
  }
  return { ws, send, evaluate, screenshot, page }
}
