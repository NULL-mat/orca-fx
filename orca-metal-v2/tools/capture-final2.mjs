import { connectPage, readPort } from './cdp.mjs'
import { injectCurrent } from './inject-current.mjs'

const c = await connectPage(readPort())
const sel = 'button[data-size="icon-round"][data-variant="composer-primary"], button[data-size="icon-round"][data-variant="composer-secondary"]'
const BUILD = 'fx-metal-2.2.3'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function ensure() {
  for (let i = 0; i < 8; i += 1) {
    const state = await c.evaluate(`(()=>{
      const b=document.querySelector(${JSON.stringify(sel)});
      if (b) {
        const r=b.getBoundingClientRect();
        if (r.width>0 && r.height>0) {
          const el=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
          if (el && (el===b || b.contains(el) || el.contains(b))) return 'ready';
        }
      }
      const els=[...document.querySelectorAll('button,a,[role="button"]')];
      const back=els.find(e=>(e.textContent||'').trim()==='返回应用');
      if (back) { back.click(); return 'back'; }
      const fresh=els.find(e=>((e.textContent||'').trim()==='新活动')||e.getAttribute('aria-label')==='活动');
      if (fresh) { fresh.click(); return 'fresh'; }
      const editor=document.querySelector('[data-native-chat-prompt-editor]');
      if (editor) { editor.focus(); return 'focus'; }
      return 'none';
    })()`)
    if (state === 'ready') return true
    await wait(1200)
  }
  throw new Error('composer not visible')
}
async function rect() {
  return c.evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});const r=b.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`)
}
async function currentBuild() {
  return c.evaluate('window.OrcaLiquidMetal && window.OrcaLiquidMetal.build')
}
async function ensureRuntime(patch) {
  await ensure()
  if ((await currentBuild()) !== BUILD) {
    const out = await injectCurrent(c, patch)
    console.log('reinjected', out.diagnostics && out.diagnostics.mode)
  }
  const defaults = await c.evaluate('window.OrcaLiquidMetal.DEFAULTS')
  const config = { ...defaults, trigger: 'always', ...patch }
  const diag = await c.evaluate(`(()=>{const ctrl=window.OrcaLiquidMetal.attachOrca({config:${JSON.stringify(config)}});return ctrl&&ctrl.diagnostics()})()`)
  for (let i = 0; i < 12; i += 1) {
    const ok = await c.evaluate(`Boolean(document.querySelector(${JSON.stringify(sel)})?.querySelector('.orca-metal-fx-layer'))`)
    if (ok) break
    await wait(250)
  }
  await wait(650)
  return diag
}
const overlaySelectors = ['.pt-beam-canvas','.pt-send-fx','.pt-send-host','.pt-crystal-canvas','.pt-frost-snow-canvas','.pt-caret-glow-canvas','.pt-ambient-canvas','.ptb-art','.pt-orb-host','.orca-liquid-metal-host']
async function hide() { await c.evaluate(`(()=>{window.__fxHidden=[];for(const s of ${JSON.stringify(overlaySelectors)}){for(const el of document.querySelectorAll(s)){window.__fxHidden.push([el,el.style.display]);el.style.display='none'}}})()`) }
async function show() { await c.evaluate(`(()=>{for(const [el,d] of window.__fxHidden||[])el.style.display=d;window.__fxHidden=[]})()`) }
async function backdrop(color='#06080c') { await c.evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.dataset.fxPrevShadow=b.style.boxShadow||'';b.style.boxShadow=${JSON.stringify('0 0 0 130px ' + color)}})()`) }
async function clearBackdrop() { await c.evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(b&&b.dataset.fxPrevShadow!==undefined){b.style.boxShadow=b.dataset.fxPrevShadow;delete b.dataset.fxPrevShadow}})()`) }
async function shot(name, pad = 18, scale = 6, config) {
  if (config) await ensureRuntime(config)
  await ensure()
  await hide(); await backdrop(); await wait(250)
  const r = await rect()
  await c.screenshot(`orca-metal-v2/screenshots/${name}.png`, { x: Math.max(0,r.x-pad), y: Math.max(0,r.y-pad), width: r.w+pad*2, height: r.h+pad*2, scale })
  await clearBackdrop(); await show()
  console.log('shot', name, r.w+'x'+r.h)
}
async function move(x, y) { await c.send('Input.dispatchMouseEvent', { type:'mouseMoved', x, y, button:'none' }); await wait(650) }
async function away() { await move(4, 4) }

// Cursor pair (static so only the pointer differs)
let r
await ensureRuntime({ material:'silver', surface:'rim', motion:'static', cursorReflection:true, bend:true, halo:true, environment:true })
r = await rect(); await move(r.x+r.w*0.70, r.y+r.h*0.28); await shot('cursor-static-upper-right')
await ensureRuntime({ material:'silver', surface:'rim', motion:'static', cursorReflection:true, bend:true })
r = await rect(); await move(r.x+r.w*0.30, r.y+r.h*0.72); await shot('cursor-static-lower-left')
await ensureRuntime({ material:'silver', surface:'rim', motion:'static', cursorReflection:false, bend:true })
r = await rect(); await move(r.x+r.w*0.70, r.y+r.h*0.28); await shot('cursor-static-off')
await ensureRuntime({ material:'silver', surface:'rim', motion:'static', cursorReflection:true, bend:false })
r = await rect(); await move(r.x+r.w*0.70, r.y+r.h*0.28); await shot('cursor-static-nobend')

// Bend pair
await ensureRuntime({ material:'silver', surface:'full', motion:'static', bend:true, bendStrength:0.9, cursorReflection:true })
r = await rect(); await move(r.x+r.w*0.97, r.y+r.h*0.5); await wait(600); await shot('bend-on')
await ensureRuntime({ material:'silver', surface:'full', motion:'static', bend:false, bendStrength:0.9, cursorReflection:true })
r = await rect(); await move(r.x+r.w*0.97, r.y+r.h*0.5); await wait(600); await shot('bend-off')

// Neighbour
await ensureRuntime({ material:'silver', surface:'rim', motion:'flow', neighborReflection:true })
r = await rect()
const re = await c.evaluate(`(()=>{const e=document.querySelector('[data-native-chat-prompt-editor]');const q=e.getBoundingClientRect();return {x:q.x,y:q.y,w:q.width,h:q.height}})()`)
const wide = { x: Math.min(r.x-20,re.x), y: Math.min(r.y-16,re.y-16), w:0, h:0 }
wide.w = Math.max(r.x+r.w+20, re.x+re.w+10) - wide.x
wide.h = Math.max(r.y+r.h+20, re.y+re.h+10) - wide.y
await hide(); await c.screenshot('orca-metal-v2/screenshots/light-neighbor-on.png', { x:wide.x, y:wide.y, width:wide.w, height:wide.h, scale:2 }); await show(); console.log('shot light-neighbor-on')
await ensureRuntime({ material:'silver', surface:'rim', motion:'flow', neighborReflection:false })
await hide(); await c.screenshot('orca-metal-v2/screenshots/light-neighbor-off.png', { x:wide.x, y:wide.y, width:wide.w, height:wide.h, scale:2 }); await show(); console.log('shot light-neighbor-off')

// Triggers
await ensureRuntime({ material:'gold', surface:'rim', motion:'flow', trigger:'typing' })
await c.evaluate(`(()=>{const e=document.querySelector('[data-native-chat-prompt-editor]');if(e){e.focus();document.execCommand('selectAll');document.execCommand('delete')}})()`)
await wait(1500)
console.log('typing-empty diag', await c.evaluate('window.OrcaLiquidMetal.diagnostics()'))
await shot('trigger-typing-empty')
await c.evaluate(`document.querySelector('[data-native-chat-prompt-editor]')?.focus()`)
await c.send('Input.insertText', { text: '液态金属按钮测试' })
await wait(1000)
console.log('typing-cjk diag', await c.evaluate('window.OrcaLiquidMetal.diagnostics()'))
await shot('trigger-typing-cjk')
await c.evaluate(`(()=>{const e=document.querySelector('[data-native-chat-prompt-editor]');if(e){e.focus();document.execCommand('selectAll');document.execCommand('delete')}})()`)
await ensureRuntime({ trigger:'focus' })
await c.evaluate(`document.querySelector('[data-native-chat-prompt-editor]')?.blur()`); await wait(1400)
console.log('focus-blur diag', await c.evaluate('window.OrcaLiquidMetal.diagnostics()'))
await shot('trigger-focus-blur')
await c.evaluate(`document.querySelector('[data-native-chat-prompt-editor]')?.focus()`); await wait(900)
console.log('focus-active diag', await c.evaluate('window.OrcaLiquidMetal.diagnostics()'))
await shot('trigger-focus-active')
await ensureRuntime({ trigger:'always' }); await away(); await shot('trigger-always')

// Sizes
for (const size of [24,32,40,48]) {
  await ensureRuntime({ material:'silver', surface:'rim', motion:'flow', trigger:'always' })
  if (size !== 32) {
    await c.evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.dataset.fxW=b.style.width;b.dataset.fxH=b.style.height;b.dataset.fxMinW=b.style.minWidth;b.dataset.fxMinH=b.style.minHeight;b.style.width='${size}px';b.style.height='${size}px';b.style.minWidth='${size}px';b.style.minHeight='${size}px'})()`)
    await wait(900)
  }
  await shot(`size-${size}`)
  if (size !== 32) {
    await c.evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.style.width=b.dataset.fxW;b.style.height=b.dataset.fxH;b.style.minWidth=b.dataset.fxMinW;b.style.minHeight=b.dataset.fxMinH;delete b.dataset.fxW;delete b.dataset.fxH;delete b.dataset.fxMinW;delete b.dataset.fxMinH})()`)
    await wait(500)
  }
}

// High DPI
await ensureRuntime({ material:'silver', surface:'full', motion:'flow' })
const vp = await c.evaluate('({width:innerWidth,height:innerHeight})')
await c.send('Emulation.setDeviceMetricsOverride', { width:vp.width, height:vp.height, deviceScaleFactor:2, mobile:false })
await wait(1200); await ensureRuntime({ material:'silver', surface:'full', motion:'flow' }); await away(); await shot('dpi2-silver-full')
console.log('dpr', await c.evaluate('devicePixelRatio'))
await c.send('Emulation.clearDeviceMetricsOverride'); await wait(1000)

// Dispose / restore
await ensureRuntime({ material:'silver', surface:'rim', motion:'flow' }); await shot('before-uninstall')
await c.evaluate('window.OrcaLiquidMetal.removeOrca()'); await wait(700)
console.log('removed', await c.evaluate(`(()=>({layers:document.querySelectorAll('.orca-metal-fx-layer').length,neighbors:document.querySelectorAll('.orca-metal-fx-neighbor').length,hosts:document.querySelectorAll('.orca-liquid-metal-host').length,controller:!!window.__orcaLiquidMetal}))()`))
await shot('uninstalled')
await ensureRuntime({ material:'silver', surface:'rim', motion:'flow' }); await wait(700)
console.log('final', await c.evaluate('window.OrcaLiquidMetal.diagnostics()'))
c.ws.close()
