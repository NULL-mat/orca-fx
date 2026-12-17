import { readFileSync } from 'node:fs'
import { connectPage, readPort } from './cdp.mjs'
const c = await connectPage(readPort())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const fxSource = readFileSync(new URL('../../panels/dashboard/metal-fx.js', import.meta.url), 'utf8')
const sel = 'button[data-size="icon-round"][data-variant="composer-primary"], button[data-size="icon-round"][data-variant="composer-secondary"]'
async function run(code) { await c.evaluate(`(()=>{${code};return true})()`) }
async function rectOf() { return c.evaluate('(()=>{const r=window.__btn.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()') }
async function shot(name, rect, pad=18, scale=6) { await c.screenshot(`orca-metal-v2/screenshots/${name}.png`, { x:Math.max(0,rect.x-pad), y:Math.max(0,rect.y-pad), width:rect.w+pad*2, height:rect.h+pad*2, scale }); console.log('shot', name) }
async function attach(patch) { const defaults = await c.evaluate('window.__myFX.defaults'); const config = { ...defaults, trigger:'always', ...patch }; await run(`window.__inst.update(${JSON.stringify(config)})`); await wait(700) }
async function backdrop() { await run(`window.__btn.dataset.pv=window.__btn.style.boxShadow||'';window.__btn.style.boxShadow='0 0 0 130px #06080c'`) }
async function clearBackdrop() { await run(`window.__btn.style.boxShadow=window.__btn.dataset.pv||'';delete window.__btn.dataset.pv`) }
async function move(x,y){await c.send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y,button:'none'});await wait(700)}
async function away(){await move(4,4)}
async function hideStale(){await run(`try{window.OrcaLiquidMetal.removeOrca&&window.OrcaLiquidMetal.removeOrca()}catch(e){};for(const el of document.querySelectorAll('.orca-liquid-metal-host,.pt-beam-canvas,.pt-send-fx,.pt-send-host,.pt-crystal-canvas,.pt-frost-snow-canvas,.pt-caret-glow-canvas,.pt-ambient-canvas,.ptb-art,.pt-orb-host'))el.style.display='none'`)}

await c.evaluate(fxSource)
await c.evaluate('window.__myFX=window.OrcaMetalFX')
await run(`const list=[...document.querySelectorAll(${JSON.stringify(sel)})];window.__btn=list.find(b=>{const r=b.getBoundingClientRect();return r.width>0&&r.height>0&&r.x>=0&&r.y>=0&&r.x<innerWidth&&r.y<innerHeight});if(!window.__btn) throw new Error('no button');window.__btn.querySelectorAll('.orca-metal-fx-layer').forEach(x=>x.remove());window.__inst=window.__myFX.mount(window.__btn,{trigger:'always',material:'silver',surface:'rim',motion:'flow'})`)
await hideStale(); await wait(900)
console.log('diag', await c.evaluate('window.__inst.diagnostics()'))

await attach({material:'silver',surface:'rim',motion:'flow'}); await away(); await backdrop(); await shot('real-silver-rim',await rectOf()); await clearBackdrop()
await attach({material:'silver',surface:'full',motion:'flow'}); await away(); await backdrop(); await shot('real-silver-full',await rectOf()); await clearBackdrop()
await attach({material:'silver',surface:'local',motion:'flow'}); await away(); await backdrop(); await shot('real-silver-local',await rectOf()); await clearBackdrop()
await attach({material:'gold',surface:'full',motion:'flow'}); await away(); await backdrop(); await shot('real-gold-full',await rectOf()); await clearBackdrop()

await attach({material:'silver',surface:'rim',motion:'static',cursorReflection:true,bend:true})
let r=await rectOf(); await move(r.x+r.w*0.70,r.y+r.h*0.28); await backdrop(); await shot('real-cursor-upper-right',r); await clearBackdrop()
r=await rectOf(); await move(r.x+r.w*0.30,r.y+r.h*0.72); await backdrop(); await shot('real-cursor-lower-left',r); await clearBackdrop()
await attach({material:'silver',surface:'rim',motion:'static',cursorReflection:false,bend:true})
r=await rectOf(); await move(r.x+r.w*0.70,r.y+r.h*0.28); await backdrop(); await shot('real-cursor-off',r); await clearBackdrop()

await attach({material:'silver',surface:'full',motion:'static',bend:true,bendStrength:0.9,cursorReflection:true})
r=await rectOf(); await move(r.x+r.w*0.97,r.y+r.h*0.5); await wait(600); await backdrop(); await shot('real-bend-on',r); await clearBackdrop()
await attach({material:'silver',surface:'full',motion:'static',bend:false,bendStrength:0.9,cursorReflection:true})
r=await rectOf(); await move(r.x+r.w*0.97,r.y+r.h*0.5); await wait(600); await backdrop(); await shot('real-bend-off',r); await clearBackdrop()

for (const motion of ['static','flow','sweep','wave']) {
  await attach({material:'silver',surface:'full',motion}); await away(); await backdrop(); await shot(`real-motion-${motion}-a`,await rectOf()); await wait(800); await shot(`real-motion-${motion}-b`,await rectOf()); await clearBackdrop()
}

await attach({material:'silver',surface:'rim',motion:'flow',neighborReflection:true})
await run(`const b=window.__btn;window.__neighbor=(b.parentElement&&b.parentElement.parentElement)||b.parentElement;window.__inst.update({neighborReflection:true,reflectionTargets:[window.__neighbor]})`)
r=await rectOf(); const trr=await c.evaluate('(()=>{const r=window.__neighbor.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()')
const wide={x:Math.min(r.x-20,trr.x),y:Math.min(r.y-16,trr.y-16),w:0,h:0}; wide.w=Math.max(r.x+r.w+20,trr.x+trr.w+10)-wide.x; wide.h=Math.max(r.y+r.h+20,trr.y+trr.h+10)-wide.y
await wait(700); await c.screenshot('orca-metal-v2/screenshots/real-neighbor-on.png',{x:wide.x,y:wide.y,width:wide.w,height:wide.h,scale:3}); console.log('shot real-neighbor-on')
await run('window.__inst.update({neighborReflection:false})'); await wait(600)
await c.screenshot('orca-metal-v2/screenshots/real-neighbor-off.png',{x:wide.x,y:wide.y,width:wide.w,height:wide.h,scale:3}); console.log('shot real-neighbor-off')

await attach({material:'gold',surface:'rim',motion:'flow',trigger:'typing'})
await run('window.__inst.setTyping(false)'); await wait(1400); await backdrop(); await shot('real-trigger-typing-empty',await rectOf()); await clearBackdrop()
await run('window.__inst.setTyping(true)'); await wait(900); await backdrop(); await shot('real-trigger-typing-active',await rectOf()); await clearBackdrop()
await run('window.__inst.update({trigger:"focus"});window.__inst.setFocused(false)'); await wait(1400); await backdrop(); await shot('real-trigger-focus-blur',await rectOf()); await clearBackdrop()
await run('window.__inst.setFocused(true)'); await wait(900); await backdrop(); await shot('real-trigger-focus-active',await rectOf()); await clearBackdrop()
await run('window.__inst.update({trigger:"always"})'); await wait(900); await backdrop(); await shot('real-trigger-always',await rectOf()); await clearBackdrop()

for (const size of [24,32,40,48]) {
  await attach({material:'silver',surface:'rim',motion:'flow',trigger:'always'})
  await run(`const b=window.__btn;b.dataset.w=b.style.width;b.dataset.h=b.style.height;b.dataset.mw=b.style.minWidth;b.dataset.mh=b.style.minHeight;b.style.width='${size}px';b.style.height='${size}px';b.style.minWidth='${size}px';b.style.minHeight='${size}px'`)
  await wait(800); await backdrop(); await shot(`real-size-${size}`,await rectOf()); await clearBackdrop()
  await run(`const b=window.__btn;b.style.width=b.dataset.w;b.style.height=b.dataset.h;b.style.minWidth=b.dataset.mw;b.style.minHeight=b.dataset.mh;delete b.dataset.w;delete b.dataset.h;delete b.dataset.mw;delete b.dataset.mh`)
  await wait(500)
}
await attach({material:'silver',surface:'full',motion:'flow'})
const vp=await c.evaluate('({width:innerWidth,height:innerHeight})')
await c.send('Emulation.setDeviceMetricsOverride',{width:vp.width,height:vp.height,deviceScaleFactor:2,mobile:false})
await wait(1300); await away(); await backdrop(); await shot('real-dpi2-silver-full',await rectOf()); await clearBackdrop(); console.log('dpr',await c.evaluate('devicePixelRatio'))
await c.send('Emulation.clearDeviceMetricsOverride'); await wait(900)
await attach({material:'silver',surface:'rim',motion:'flow'}); await backdrop(); await shot('real-before-uninstall',await rectOf()); await clearBackdrop()
await run('window.__inst.destroy()'); await wait(500)
console.log('destroyed', await c.evaluate(`(()=>({layers:window.__btn.querySelectorAll('.orca-metal-fx-layer').length,isolation:window.__btn.style.isolation,overflow:window.__btn.style.overflow}))()`))
await shot('real-uninstalled',await rectOf())
c.ws.close()
