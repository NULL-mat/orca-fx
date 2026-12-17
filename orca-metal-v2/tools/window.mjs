import { readPort, targets } from './cdp.mjs'
const port = readPort()
const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()
const list = await targets(port)
const page = list.find((t) => t.type === 'page')
const ws = new WebSocket(version.webSocketDebuggerUrl)
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }) })
let id = 0
const pending = new Map()
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); const j = pending.get(m.id); if (!j) return; pending.delete(m.id); m.error ? j.reject(new Error(m.error.message)) : j.resolve(m.result) })
const send = (method, params = {}) => new Promise((resolve, reject) => { id += 1; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })) })
try {
  const info = await send('Browser.getWindowForTarget', { targetId: page.id })
  console.log('window', info)
  console.log('bounds', await send('Browser.getWindowBounds', { windowId: info.windowId }))
  await send('Browser.setWindowBounds', { windowId: info.windowId, bounds: { windowState: 'normal', width: 1600, height: 1000 } })
  await new Promise((r) => setTimeout(r, 1500))
  console.log('bounds2', await send('Browser.getWindowBounds', { windowId: info.windowId }))
} catch (e) { console.log('ERR', e.message) }
ws.close()
