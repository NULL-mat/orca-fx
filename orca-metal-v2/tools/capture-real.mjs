import { ensure, evaluate, pointer, shot, close, send } from './interact.mjs'

const sel = 'button[data-size="icon-round"][data-variant="composer-primary"], button[data-size="icon-round"][data-variant="composer-secondary"]'
const defaults = await evaluate('window.OrcaLiquidMetal.DEFAULTS')
const cfg = (patch) => ({ ...defaults, trigger: 'always', ...patch })

async function rect() {
  return evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});const r=b.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`)
}
async function hideOverlays() {
  await evaluate(`(()=>{window.__fxHidden=[];for(const s of ['.pt-beam-canvas','.pt-send-fx','.pt-send-host','.pt-crystal-canvas','.pt-frost-snow-canvas','.pt-caret-glow-canvas','.pt-ambient-canvas','.ptb-art','.orca-metal-fx-neighbor','.pt-orb-host']){for(const el of document.querySelectorAll(s)){window.__fxHidden.push([el,el.style.display]);el.style.display='none'}}})()`)
}
async function showOverlays() {
  await evaluate(`(()=>{for(const [el,d] of window.__fxHidden||[])el.style.display=d;window.__fxHidden=[]})()`)
}
async function backdrop() {
  await evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.dataset.fxPrevShadow=b.style.boxShadow||'';b.style.boxShadow='0 0 0 130px #06080c'})()`)
}
async function clearBackdrop() {
  await evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(b&&b.dataset.fxPrevShadow!==undefined){b.style.boxShadow=b.dataset.fxPrevShadow;delete b.dataset.fxPrevShadow}})()`)
}
async function setConfig(patch) {
  await evaluate(`window.OrcaLiquidMetal.attachOrca({config: ${JSON.stringify(cfg(patch))}})`)
  await new Promise((r) => setTimeout(r, 500))
}
async function capture(name, pad = 18, scale = 6) {
  await hideOverlays()
  await backdrop()
  const r = await rect()
  await new Promise((res) => setTimeout(res, 350))
  await shot(`orca-metal-v2/screenshots/${name}.png`, r, pad, scale)
  await clearBackdrop()
  await showOverlays()
  console.log('shot', name, JSON.stringify(r))
}
async function move(x, y) {
  await pointer(x, y)
  await new Promise((r) => setTimeout(r, 450))
}
async function away() {
  await pointer(5, 5)
  await new Promise((r) => setTimeout(r, 500))
}

await ensure()
await hideOverlays()
await backdrop()

// ---- four lights ---------------------------------------------------------
await setConfig({ material: 'silver', surface: 'rim', motion: 'flow', halo: true, environment: true, cursorReflection: true, bend: true, neighborReflection: false })
await away()
await capture('lights-all-on')

await setConfig({ halo: false })
await away()
await capture('light-halo-off')
await setConfig({ halo: true })

await setConfig({ environment: false })
await away()
await capture('light-environment-off')
await setConfig({ environment: true })

let r = await rect()
await move(r.x + r.w * 0.72, r.y + r.h * 0.30)
await capture('light-cursor-on')
await setConfig({ cursorReflection: false })
await move(r.x + r.w * 0.72, r.y + r.h * 0.30)
await capture('light-cursor-off')
await setConfig({ cursorReflection: true })

// ---- bend ---------------------------------------------------------------
await setConfig({ material: 'silver', surface: 'full', motion: 'static', bend: true, bendStrength: 0.85 })
r = await rect()
await move(r.x + r.w * 0.95, r.y + r.h * 0.5)
await capture('bend-on')
await setConfig({ bend: false })
await move(r.x + r.w * 0.95, r.y + r.h * 0.5)
await capture('bend-off')
await setConfig({ bend: true })
await away()

// ---- neighbour reflection ------------------------------------------------
await setConfig({ material: 'silver', surface: 'rim', motion: 'flow', neighborReflection: true })
r = await rect()
const rawEditor = await evaluate(`(()=>{const e=document.querySelector('[data-native-chat-prompt-editor]');if(!e)return null;const q=e.getBoundingClientRect();return {x:q.x,y:q.y,w:q.width,h:q.height}})()`)
const editorRect = rawEditor ? { ...rawEditor, right: rawEditor.x + rawEditor.w, bottom: rawEditor.y + rawEditor.h } : null
const wide = { x: Math.min(r.x - 20, editorRect ? editorRect.x : r.x - 20), y: Math.min(r.y - 16, editorRect ? editorRect.y - 16 : r.y - 16), w: 0, h: 0 }
wide.w = Math.max(r.x + r.w + 20, editorRect ? editorRect.right + 10 : r.x + r.w + 100) - wide.x
wide.h = Math.max(r.y + r.h + 20, editorRect ? editorRect.bottom + 10 : r.y + r.h + 40) - wide.y
await shot('orca-metal-v2/screenshots/light-neighbor-on.png', wide, 0, 2)
console.log('shot light-neighbor-on', JSON.stringify(wide))
await setConfig({ neighborReflection: false })
await shot('orca-metal-v2/screenshots/light-neighbor-off.png', wide, 0, 2)
console.log('shot light-neighbor-off', JSON.stringify(wide))

// ---- triggers -----------------------------------------------------------
await setConfig({ material: 'gold', surface: 'rim', motion: 'flow', trigger: 'typing', neighborReflection: false })
await evaluate(`(()=>{const e=document.querySelector('[data-native-chat-prompt-editor]');if(e){e.focus();document.execCommand('selectAll');document.execCommand('delete')}})()`)
await new Promise((res) => setTimeout(res, 1200))
await capture('trigger-typing-empty')
await evaluate(`(()=>{const e=document.querySelector('[data-native-chat-prompt-editor]');if(e)e.focus()})()`)
await send('Input.insertText', { text: '液态金属按钮测试' })
await new Promise((res) => setTimeout(res, 1000))
console.log('editor text', await evaluate(`document.querySelector('[data-native-chat-prompt-editor]')?.textContent`))
await capture('trigger-typing-cjk')
await evaluate(`(()=>{const e=document.querySelector('[data-native-chat-prompt-editor]');if(e){e.focus();document.execCommand('selectAll');document.execCommand('delete')}})()`)

await setConfig({ trigger: 'focus' })
await evaluate(`document.querySelector('[data-native-chat-prompt-editor]')?.blur()`)
await new Promise((res) => setTimeout(res, 1000))
await capture('trigger-focus-blur')
await evaluate(`document.querySelector('[data-native-chat-prompt-editor]')?.focus()`)
await new Promise((res) => setTimeout(res, 1000))
await capture('trigger-focus-active')

await setConfig({ trigger: 'always' })
await away()
await capture('trigger-always')

// ---- sizes --------------------------------------------------------------
for (const size of [24, 40, 48]) {
  await ensure()
  await setConfig({ material: 'silver', surface: 'rim', motion: 'flow', trigger: 'always' })
  await evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.dataset.fxW=b.style.width;b.dataset.fxH=b.style.height;b.dataset.fxMinW=b.style.minWidth;b.dataset.fxMinH=b.style.minHeight;b.style.width='${size}px';b.style.height='${size}px';b.style.minWidth='${size}px';b.style.minHeight='${size}px'})()`)
  await new Promise((res) => setTimeout(res, 800))
  await capture(`size-${size}`)
  await evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.style.width=b.dataset.fxW;b.style.height=b.dataset.fxH;b.style.minWidth=b.dataset.fxMinW;b.style.minHeight=b.dataset.fxMinH;delete b.dataset.fxW;delete b.dataset.fxH;delete b.dataset.fxMinW;delete b.dataset.fxMinH})()`)
  await new Promise((res) => setTimeout(res, 400))
}
await ensure()
await setConfig({ material: 'silver', surface: 'rim', motion: 'flow', trigger: 'always' })
await capture('size-32')

// ---- high DPI -----------------------------------------------------------
await ensure()
const viewport = await evaluate('({width: innerWidth, height: innerHeight})')
await send('Emulation.setDeviceMetricsOverride', { width: viewport.width, height: viewport.height, deviceScaleFactor: 2, mobile: false })
await new Promise((res) => setTimeout(res, 1200))
await setConfig({ material: 'silver', surface: 'full', motion: 'flow', trigger: 'always' })
await capture('dpi2-silver-full')
console.log('dpr after override', await evaluate('devicePixelRatio'))
await send('Emulation.clearDeviceMetricsOverride')
await new Promise((res) => setTimeout(res, 900))

// ---- native click + disposal -------------------------------------------
await ensure()
const hit = await evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});const r=b.getBoundingClientRect();const el=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);let clicks=0;const h=()=>{clicks++};b.addEventListener('click',h,{once:true});b.click();b.removeEventListener('click',h);const layer=b.querySelector('.orca-metal-fx-layer');return {hitTag:el&&el.tagName,hitClass:el&&String(el.className).slice(0,40),isCanvas:!!(el&&el.classList&&el.classList.contains('orca-metal-fx-layer')),clicks,layerPointer:layer&&getComputedStyle(layer).pointerEvents,disabled:b.disabled}})()`)
console.log('native click check', JSON.stringify(hit))
await capture('before-uninstall')
await evaluate('window.OrcaLiquidMetal.removeOrca()')
await new Promise((res) => setTimeout(res, 600))
const removed = await evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});return {layers:document.querySelectorAll('.orca-metal-fx-layer').length,neighbors:document.querySelectorAll('.orca-metal-fx-neighbor').length,controller:!!window.__orcaLiquidMetal,button:!!b,isolation:b&&b.style.isolation,overflow:b&&b.style.overflow}})()`)
console.log('after removeOrca', JSON.stringify(removed))
await shot('orca-metal-v2/screenshots/uninstalled.png', await rect(), 18, 6)
await setConfig({ material: 'silver', surface: 'rim', motion: 'flow', trigger: 'always' })
await new Promise((res) => setTimeout(res, 800))
console.log('reattached', await evaluate('window.OrcaLiquidMetal.diagnostics()'))

await clearBackdrop()
await showOverlays()
close()
