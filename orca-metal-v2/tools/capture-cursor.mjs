import { ensure, evaluate, pointer, shot, close } from './interact.mjs'
const sel = 'button[data-size="icon-round"][data-variant="composer-primary"], button[data-size="icon-round"][data-variant="composer-secondary"]'
const defaults = await evaluate('window.OrcaLiquidMetal.DEFAULTS')
const cfg = (patch) => ({ ...defaults, trigger:'always', material:'silver', surface:'rim', motion:'static', halo:true, environment:true, cursorReflection:true, bend:true, ...patch })
async function set(patch){await evaluate(`window.OrcaLiquidMetal.attachOrca({config:${JSON.stringify(cfg(patch))}})`);await new Promise(r=>setTimeout(r,500))}
async function rect(){return evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});const r=b.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`)}
async function clean(){await evaluate(`(()=>{window.__fxHidden=[];for(const s of ['.pt-beam-canvas','.pt-send-fx','.pt-send-host','.pt-crystal-canvas','.pt-frost-snow-canvas','.pt-caret-glow-canvas','.pt-ambient-canvas','.ptb-art','.pt-orb-host']){for(const el of document.querySelectorAll(s)){window.__fxHidden.push([el,el.style.display]);el.style.display='none'}}const b=document.querySelector(${JSON.stringify(sel)});b.dataset.sh=b.style.boxShadow||'';b.style.boxShadow='0 0 0 130px #06080c'})()`)}
async function unclean(){await evaluate(`(()=>{for(const [el,d] of window.__fxHidden||[])el.style.display=d;window.__fxHidden=[];const b=document.querySelector(${JSON.stringify(sel)});b.style.boxShadow=b.dataset.sh||'';delete b.dataset.sh})()`)}
async function cap(name){await clean();await new Promise(r=>setTimeout(r,300));await shot(`orca-metal-v2/screenshots/${name}.png`,await rect(),18,6);await unclean();console.log('shot',name)}
await ensure()
await set({cursorReflection:true})
let r=await rect()
await pointer(r.x+r.w*0.70,r.y+r.h*0.30);await new Promise(r=>setTimeout(r,600));await cap('cursor-static-upper-right')
await pointer(r.x+r.w*0.30,r.y+r.h*0.70);await new Promise(r=>setTimeout(r,600));await cap('cursor-static-lower-left')
await set({cursorReflection:false})
await pointer(r.x+r.w*0.70,r.y+r.h*0.30);await new Promise(r=>setTimeout(r,600));await cap('cursor-static-off')
await set({cursorReflection:true,bend:false});await pointer(r.x+r.w*0.70,r.y+r.h*0.30);await new Promise(r=>setTimeout(r,600));await cap('cursor-static-nobend')
close()
