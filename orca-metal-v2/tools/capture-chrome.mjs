import { writeFileSync } from 'node:fs'
const PORT = 9333
const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
const page = list.find((t) => t.type === 'page' && /Metal FX lab/.test(t.title)) || list.find((t) => t.type === 'page')
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }) })
let id = 0
const pending = new Map()
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (!m.id) return; const j = pending.get(m.id); if (!j) return; pending.delete(m.id); m.error ? j.reject(new Error(m.error.message)) : j.resolve(m.result) })
const send = (method, params = {}) => new Promise((resolve, reject) => { id += 1; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })) })
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
  return r.result.value
}
async function shot(path, clip, scale = 3) {
  const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: true, ...(clip ? { clip: { ...clip, scale } } : {}) })
  writeFileSync(path, Buffer.from(r.data, 'base64'))
  console.log('shot', path)
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function rect(selector) { return evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}})()`) }
async function mainRect() { return evaluate(`(()=>{const r=document.getElementById('mainBtn').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`) }
async function move(x,y){await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y,button:'none'});await wait(650)}
async function set(patch){return evaluate(`window.labSet(${JSON.stringify(patch)})`)}

await evaluate('window.labReady')
const height = await evaluate('document.documentElement.scrollHeight')
await send('Emulation.setDeviceMetricsOverride', { width: 1500, height: Math.max(1800, height + 80), deviceScaleFactor: 1, mobile: false })
await wait(800)
console.log('ready', await evaluate('({backend:window.labBackend, viewport:{w:innerWidth,h:innerHeight}, pages:document.documentElement.scrollHeight})'))

await shot('orca-metal-v2/screenshots/lab-materials-surfaces.png', await rect('#materials'), 3)
await shot('orca-metal-v2/screenshots/lab-motions.png', await rect('#motions'), 3)
await shot('orca-metal-v2/screenshots/lab-lights.png', await rect('#lights'), 4)
await shot('orca-metal-v2/screenshots/lab-sizes-row.png', await rect('#sizes'), 5)
await shot('orca-metal-v2/screenshots/lab-stage.png', await rect('.stage'), 3)

// close-ups of every material
for (const material of ['silver','chrome','chromatic','titanium','gold','dark','brushed','aurora']) {
  await set({ material, surface:'full', motion:'flow', cursorReflection:false })
  await wait(500)
  const r = await mainRect()
  await shot(`orca-metal-v2/screenshots/lab-close-${material}.png`, { x:r.x-18, y:r.y-18, width:r.w+36, height:r.h+36 }, 8)
}
// surfaces
for (const [material, surface] of [['silver','rim'],['silver','full'],['silver','local'],['gold','rim'],['gold','full'],['gold','local']]) {
  await set({ material, surface, motion:'flow', cursorReflection:false })
  await wait(500)
  const r = await mainRect()
  await shot(`orca-metal-v2/screenshots/lab-surface-${material}-${surface}.png`, { x:r.x-18, y:r.y-18, width:r.w+36, height:r.h+36 }, 8)
}
// motions (two frames on main)
for (const motion of ['static','flow','sweep','wave']) {
  await set({ material:'silver', surface:'full', motion })
  await wait(500)
  let r = await mainRect()
  await shot(`orca-metal-v2/screenshots/lab-motion-${motion}-a.png`, { x:r.x-18, y:r.y-18, width:r.w+36, height:r.h+36 }, 8)
  await wait(900)
  await shot(`orca-metal-v2/screenshots/lab-motion-${motion}-b.png`, { x:r.x-18, y:r.y-18, width:r.w+36, height:r.h+36 }, 8)
}
// cursor
await set({ material:'silver', surface:'rim', motion:'static', cursorReflection:true, bend:true })
let r = await mainRect(); await move(r.x+r.w*0.70, r.y+r.h*0.28)
await shot('orca-metal-v2/screenshots/lab-cursor-upper-right.png', { x:r.x-18, y:r.y-18, width:r.w+36, height:r.h+36 }, 8)
r = await mainRect(); await move(r.x+r.w*0.30, r.y+r.h*0.72)
await shot('orca-metal-v2/screenshots/lab-cursor-lower-left.png', { x:r.x-18, y:r.y-18, width:r.w+36, height:r.h+36 }, 8)
await set({ cursorReflection:false })
r = await mainRect(); await move(r.x+r.w*0.70, r.y+r.h*0.28)
await shot('orca-metal-v2/screenshots/lab-cursor-off.png', { x:r.x-18, y:r.y-18, width:r.w+36, height:r.h+36 }, 8)
// bend
await set({ material:'silver', surface:'full', motion:'static', bend:true, bendStrength:0.9, cursorReflection:true })
r = await mainRect(); await move(r.x+r.w*0.97, r.y+r.h*0.5); await wait(600)
await shot('orca-metal-v2/screenshots/lab-bend-on.png', { x:r.x-18, y:r.y-18, width:r.w+36, height:r.h+36 }, 8)
await set({ bend:false })
r = await mainRect(); await move(r.x+r.w*0.97, r.y+r.h*0.5); await wait(600)
await shot('orca-metal-v2/screenshots/lab-bend-off.png', { x:r.x-18, y:r.y-18, width:r.w+36, height:r.h+36 }, 8)
// neighbour
await set({ material:'silver', surface:'rim', motion:'flow', neighborReflection:true })
await evaluate('window.labNeighbor(true)')
await wait(700); await shot('orca-metal-v2/screenshots/lab-neighbor-on.png', await rect('.stage'), 3)
await evaluate('window.labNeighbor(false)')
await wait(500); await shot('orca-metal-v2/screenshots/lab-neighbor-off.png', await rect('.stage'), 3)
// triggers
await set({ material:'gold', surface:'rim', motion:'flow', trigger:'typing' })
await evaluate('window.labMain.setTyping(false)'); await wait(1400)
r = await mainRect(); await shot('orca-metal-v2/screenshots/lab-trigger-typing-empty.png', { x:r.x-18, y:r.y-18, width:r.w+36, height:r.h+36 }, 8)
await evaluate('window.labMain.setTyping(true)'); await wait(900)
await shot('orca-metal-v2/screenshots/lab-trigger-typing-active.png', { x:r.x-18, y:r.y-18, width:r.w+36, height:r.h+36 }, 8)
await set({ trigger:'focus' }); await evaluate('window.labMain.setFocused(false)'); await wait(1400)
await shot('orca-metal-v2/screenshots/lab-trigger-focus-blur.png', { x:r.x-18, y:r.y-18, width:r.w+36, height:r.h+36 }, 8)
await evaluate('window.labMain.setFocused(true)'); await wait(900)
await shot('orca-metal-v2/screenshots/lab-trigger-focus-active.png', { x:r.x-18, y:r.y-18, width:r.w+36, height:r.h+36 }, 8)
await set({ trigger:'always' }); await wait(900)
await shot('orca-metal-v2/screenshots/lab-trigger-always.png', { x:r.x-18, y:r.y-18, width:r.w+36, height:r.h+36 }, 8)
// high DPI
await set({ material:'silver', surface:'full', motion:'flow' })
await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 2, mobile: false })
await wait(1200)
r = await mainRect(); await shot('orca-metal-v2/screenshots/lab-dpi2-silver-full.png', { x:r.x-18, y:r.y-18, width:r.w+36, height:r.h+36 }, 8)
console.log('dpr', await evaluate('devicePixelRatio'))
await send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1800, deviceScaleFactor: 1, mobile: false })
await wait(800)
// diagnostics
console.log('diag', await evaluate('({backend:window.labBackend, main:window.labMain.diagnostics()})'))
ws.close()
