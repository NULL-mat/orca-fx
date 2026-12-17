import { readFileSync } from 'node:fs'
import { connectPage, readPort } from './cdp.mjs'
const c = await connectPage(readPort())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const fxSource = readFileSync(new URL('../../panels/dashboard/metal-fx.js', import.meta.url), 'utf8')

async function boot() {
  await c.evaluate(fxSource)
  await c.evaluate('window.__myFX = window.OrcaMetalFX')
  const ok = await c.evaluate('typeof window.__myFX.mount === "function"')
  if (!ok) throw new Error('renderer not available')
  await c.evaluate(`(()=>{for(const w of document.querySelectorAll('webview')){if(w.dataset.fxPrevDisplay===undefined){w.dataset.fxPrevDisplay=w.style.display;w.style.display='none'}}document.getElementById('fx-lab')?.remove();window.__labInstances=[];const lab=document.createElement('div');lab.id='fx-lab';lab.style.cssText='position:fixed;left:520px;top:300px;z-index:2147483600;background:#05070a;border:1px solid #1c2330;border-radius:14px;padding:16px;display:flex;gap:18px;align-items:center;font:11px/1.2 system-ui;color:#7d879c';document.body.appendChild(lab);window.__lab=lab;window.__labMount=(btn,config)=>{const inst=window.__myFX.mount(btn,Object.assign({trigger:'always',animated:true,halo:true,environment:true,cursorReflection:false,neighborReflection:false,bend:true,material:'silver',surface:'rim',motion:'flow'},config||{}));window.__labInstances.push(inst);return inst}})()`)
}
async function button(size=32, label='') {
  return c.evaluate(`(()=>{const b=document.createElement('button');b.type='button';b.style.cssText='position:relative;width:${size}px;height:${size}px;min-width:${size}px;min-height:${size}px;border:0;border-radius:50%;background:#1b2130;color:#c9d2e0;padding:0;cursor:pointer';b.innerHTML='<svg viewBox="0 0 24 24" width="${Math.round(size*0.5)}" height="${Math.round(size*0.5)}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="position:relative;z-index:1"><path d="M12 20V4m-7 7 7-7 7 7"/></svg>';if('${label}'){const s=document.createElement('span');s.textContent='${label}';s.style.cssText='position:absolute;left:0;right:0;top:calc(100% + 6px);text-align:center;color:#7d879c';b.appendChild(s)}window.__lab.appendChild(b);return true})()`).then(async () => {
    // return the last appended button via handle
  })
}
async function add(size, label, config) {
  await c.evaluate(`(()=>{const b=document.createElement('button');b.type='button';b.style.cssText='position:relative;width:${size}px;height:${size}px;min-width:${size}px;min-height:${size}px;border:0;border-radius:50%;background:#1b2130;color:#c9d2e0;padding:0;cursor:pointer';b.innerHTML='<svg viewBox="0 0 24 24" width="${Math.round(size*0.5)}" height="${Math.round(size*0.5)}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="position:relative;z-index:1"><path d="M12 20V4m-7 7 7-7 7 7"/></svg>';window.__lab.appendChild(b);window.__lastBtn=b;const inst=window.__labMount(b,${JSON.stringify(config||{})});window.__lastInst=inst})()`)
  return c.evaluate('(()=>{const r=window.__lastBtn.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()')
}
async function clearLab() {
  await c.evaluate(`(()=>{for(const i of window.__labInstances||[]){try{i.destroy()}catch(e){}}window.__labInstances=[];if(window.__lab)window.__lab.innerHTML=''})()`)
}
async function rectOfLast() {
  return c.evaluate('(()=>{const r=window.__lastBtn.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()')
}
async function move(x,y){await c.send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y,button:'none'});await wait(700)}
async function shot(name, rect, pad=18, scale=6) {
  await c.screenshot(`orca-metal-v2/screenshots/${name}.png`,{x:Math.max(0,rect.x-pad),y:Math.max(0,rect.y-pad),width:rect.w+pad*2,height:rect.h+pad*2,scale})
  console.log('shot', name)
}
async function config(patch){await c.evaluate(`window.__lastInst.update(${JSON.stringify(patch)})`);await wait(600)}

await boot()
// cursor
let r = await add(32, '', {material:'silver',surface:'rim',motion:'static',cursorReflection:true,bend:true})
await move(r.x+r.w*0.70,r.y+r.h*0.28); await shot('lab-cursor-upper-right', r)
await move(r.x+r.w*0.30,r.y+r.h*0.72); await shot('lab-cursor-lower-left', r)
await config({cursorReflection:false}); await move(r.x+r.w*0.70,r.y+r.h*0.28); await shot('lab-cursor-off', r)
await clearLab()

// bend
r = await add(32, '', {material:'silver',surface:'full',motion:'static',bend:true,bendStrength:0.9,cursorReflection:true})
await move(r.x+r.w*0.97,r.y+r.h*0.5); await wait(700); await shot('lab-bend-on', r)
await config({bend:false}); await move(r.x+r.w*0.97,r.y+r.h*0.5); await wait(700); await shot('lab-bend-off', r)
await clearLab()

// neighbour
await c.evaluate(`(()=>{const n=document.createElement('div');n.style.cssText='width:170px;height:34px;border-radius:10px;background:#1b2130;border:1px solid #263042;display:flex;align-items:center;padding:0 10px;color:#8390a4;font-size:11px';n.textContent='邻近组件';const b=document.createElement('button');b.type='button';b.style.cssText='position:relative;width:32px;height:32px;min-width:32px;min-height:32px;border:0;border-radius:50%;background:#1b2130;color:#c9d2e0;padding:0';b.innerHTML='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="position:relative;z-index:1"><path d="M12 20V4m-7 7 7-7 7 7"/></svg>';window.__lab.appendChild(n);window.__lab.appendChild(b);window.__lastBtn=b;window.__lastInst=window.__labMount(b,{material:'silver',surface:'rim',motion:'flow',neighborReflection:true,reflectionTargets:[n]})})()`)
const labRect = await c.evaluate('(()=>{const r=window.__lab.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()')
await wait(900); await shot('lab-neighbor-on', labRect, 0, 5)
await c.evaluate('window.__lastInst.update({neighborReflection:false})'); await wait(700); await shot('lab-neighbor-off', labRect, 0, 5)
await clearLab()

// triggers
r = await add(32, '', {material:'gold',surface:'rim',motion:'flow',trigger:'typing'})
await c.evaluate('window.__lastInst.setTyping(false)'); await wait(1400); await shot('lab-trigger-typing-empty', r)
await c.evaluate('window.__lastInst.setTyping(true)'); await wait(900); await shot('lab-trigger-typing-active', r)
await c.evaluate('window.__lastInst.update({trigger:"focus"}).setFocused(false)'); await wait(1400); await shot('lab-trigger-focus-blur', r)
await c.evaluate('window.__lastInst.setFocused(true)'); await wait(900); await shot('lab-trigger-focus-active', r)
await c.evaluate('window.__lastInst.update({trigger:"always"})'); await wait(900); await shot('lab-trigger-always', r)
await clearLab()

// sizes row
for (const size of [24,32,40,48]) {
  await add(size, '')
}
const row = await c.evaluate('(()=>{const r=window.__lab.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()')
await wait(900); await shot('lab-sizes-row', row, 12, 5)
await clearLab()

// individual sizes
for (const size of [24,32,40,48]) {
  const rr = await add(size, '', {material:'silver',surface:'rim',motion:'flow'})
  await wait(800); await shot(`lab-size-${size}`, rr, 16, 8); await clearLab()
}

// high DPI
r = await add(32, '', {material:'silver',surface:'full',motion:'flow'})
const vp = await c.evaluate('({width:innerWidth,height:innerHeight})')
await c.send('Emulation.setDeviceMetricsOverride',{width:vp.width,height:vp.height,deviceScaleFactor:2,mobile:false})
await wait(1200); r = await rectOfLast(); await shot('lab-dpi2-silver-full', r, 16, 8)
console.log('dpr', await c.evaluate('devicePixelRatio'))
await c.send('Emulation.clearDeviceMetricsOverride'); await wait(800)
await clearLab()

// uninstall / restore
r = await add(32, '', {material:'silver',surface:'rim',motion:'flow'})
await wait(800); await shot('lab-before-uninstall', r)
await c.evaluate('window.__lastInst.destroy()'); await wait(500)
await shot('lab-uninstalled', r)
await wait(200)
await c.evaluate(`(()=>{document.getElementById('fx-lab')?.remove();for(const w of document.querySelectorAll('webview')){if(w.dataset.fxPrevDisplay!==undefined){w.style.display=w.dataset.fxPrevDisplay;delete w.dataset.fxPrevDisplay}}})()`)
c.ws.close()
