import { ensure, evaluate, pointer, shot, close, send } from './interact.mjs'
const sel = 'button[data-size="icon-round"][data-variant="composer-primary"], button[data-size="icon-round"][data-variant="composer-secondary"]'
const defaults = await evaluate('window.OrcaLiquidMetal.DEFAULTS')
const cfg = (patch) => ({ ...defaults, trigger: 'always', ...patch })
async function setConfig(patch) { await evaluate(`window.OrcaLiquidMetal.attachOrca({config:${JSON.stringify(cfg(patch))}})`); await new Promise(r=>setTimeout(r,500)) }
async function rect() { return evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});const r=b.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`) }
async function hide() { await evaluate(`(()=>{window.__fxHidden=[];for(const s of ['.pt-beam-canvas','.pt-send-fx','.pt-send-host','.pt-crystal-canvas','.pt-frost-snow-canvas','.pt-caret-glow-canvas','.pt-ambient-canvas','.ptb-art','.pt-orb-host']){for(const el of document.querySelectorAll(s)){window.__fxHidden.push([el,el.style.display]);el.style.display='none'}}})()`) }
async function show() { await evaluate(`(()=>{for(const [el,d] of window.__fxHidden||[])el.style.display=d;window.__fxHidden=[]})()`) }
async function backdrop() { await evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.dataset.fxPrevShadow=b.style.boxShadow||'';b.style.boxShadow='0 0 0 130px #06080c'})()`) }
async function clearBackdrop() { await evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(b&&b.dataset.fxPrevShadow!==undefined){b.style.boxShadow=b.dataset.fxPrevShadow;delete b.dataset.fxPrevShadow}})()`) }
async function capture(name, pad=18) { await hide(); await backdrop(); await new Promise(r=>setTimeout(r,350)); await shot(`orca-metal-v2/screenshots/${name}.png`, await rect(), pad, 6); await clearBackdrop(); await show(); console.log('shot',name) }
async function move(x,y){ await pointer(x,y); await new Promise(r=>setTimeout(r,600)) }

await ensure(); await hide(); await backdrop()
await setConfig({material:'silver',surface:'rim',motion:'flow',cursorReflection:true,bend:true,halo:true,environment:true})
let r = await rect()
await move(r.x + r.w * 0.62, r.y + r.h * 0.40)
await capture('light-cursor-on')
await setConfig({material:'silver',surface:'rim',motion:'flow',cursorReflection:false,bend:true,halo:true,environment:true})
await move(r.x + r.w * 0.62, r.y + r.h * 0.40)
await capture('light-cursor-off')

await setConfig({material:'silver',surface:'full',motion:'static',bend:true,bendStrength:0.9,cursorReflection:true})
r = await rect()
await move(r.x + r.w * 0.97, r.y + r.h * 0.5)
await capture('bend-on')
await setConfig({material:'silver',surface:'full',motion:'static',bend:false,bendStrength:0.9,cursorReflection:true})
await move(r.x + r.w * 0.97, r.y + r.h * 0.5)
await capture('bend-off')

await setConfig({material:'silver',surface:'rim',motion:'flow',neighborReflection:true})
r = await rect()
const rawEditor = await evaluate(`(()=>{const e=document.querySelector('[data-native-chat-prompt-editor]');const q=e.getBoundingClientRect();return {x:q.x,y:q.y,w:q.width,h:q.height}})()`)
const wide = { x: Math.min(r.x-20,rawEditor.x), y: Math.min(r.y-16,rawEditor.y-16), w:0, h:0 }
wide.w = Math.max(r.x+r.w+20, rawEditor.x+rawEditor.w+10) - wide.x
wide.h = Math.max(r.y+r.h+20, rawEditor.y+rawEditor.h+10) - wide.y
await hide()
await shot('orca-metal-v2/screenshots/light-neighbor-on.png', wide, 0, 2)
console.log('shot light-neighbor-on')
await setConfig({neighborReflection:false})
await hide()
await shot('orca-metal-v2/screenshots/light-neighbor-off.png', wide, 0, 2)
console.log('shot light-neighbor-off')
await show()

// Enable the button with a draft, then verify the hit target without sending.
await setConfig({material:'gold',surface:'rim',motion:'flow',cursorReflection:true})
await evaluate(`(()=>{const e=document.querySelector('[data-native-chat-prompt-editor]');e.focus();document.execCommand('insertText',false,'draft')})()`)
await new Promise(r=>setTimeout(r,800))
const hit = await evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});const r=b.getBoundingClientRect();const stack=document.elementsFromPoint(r.x+r.width/2,r.y+r.height/2).map(e=>({tag:e.tagName,cls:String(e.className).slice(0,50),canvas:!!(e.classList&&e.classList.contains('orca-metal-fx-layer'))}));let fired=0;const h=()=>{fired++};b.addEventListener('click',h,true);const ev=new MouseEvent('click',{bubbles:true,cancelable:true});b.dispatchEvent(ev);b.removeEventListener('click',h,true);const layer=b.querySelector('.orca-metal-fx-layer');return {disabled:b.disabled,stack,fired,prevented:ev.defaultPrevented,layerPointer:layer&&getComputedStyle(layer).pointerEvents}})()`)
console.log('hit test', JSON.stringify(hit))
// Clear the draft without sending.
await evaluate(`(()=>{const e=document.querySelector('[data-native-chat-prompt-editor]');e.focus();document.execCommand('selectAll');document.execCommand('delete')})()`)

await clearBackdrop(); await show(); close()
