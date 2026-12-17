const PORT=9333
const list=await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
const page=list.find(t=>t.type==='page'&&/Metal FX lab/.test(t.title))||list.find(t=>t.type==='page')
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((res,rej)=>{ws.addEventListener('open',res,{once:true});ws.addEventListener('error',rej,{once:true})})
let id=0;const pending=new Map();ws.addEventListener('message',ev=>{const m=JSON.parse(ev.data);if(!m.id)return;const j=pending.get(m.id);if(!j)return;pending.delete(m.id);m.error?j.reject(new Error(m.error.message)):j.resolve(m.result)})
const send=(method,params={})=>new Promise((resolve,reject)=>{id++;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})
const ev=async(e)=>{const r=await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const shot=async(path,clip,scale=8)=>{const r=await send('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false,clip:{...clip,scale}});(await import('node:fs')).writeFileSync(path,Buffer.from(r.data,'base64'));console.log('shot',path)}
const rect=async sel=>ev(`(()=>{const e=${sel};const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}})()`)
const mainRect=async()=>ev(`(()=>{const r=document.getElementById('mainBtn').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`)
const move=async(x,y)=>{await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y,button:'none'});await wait(700)}
const set=async p=>ev(`window.labSet(${JSON.stringify(p)})`)
async function scrollMain(){await ev(`(()=>{const b=document.getElementById('mainBtn');const y=b.getBoundingClientRect().top+window.scrollY-280;window.scrollTo(0,Math.max(0,y));return scrollY})()`);await wait(400)}
async function closeShot(name){const r=await mainRect();const sy=await ev('scrollY');await shot(`orca-metal-v2/screenshots/${name}.png`,{x:r.x-18,y:r.y+sy-18,width:r.w+36,height:r.h+36})}
// hide labels for close-ups
await ev(`document.querySelectorAll('.cell small').forEach(e=>e.style.visibility='hidden')`)
for (const material of ['silver','chrome','chromatic','titanium','gold','dark','brushed','aurora']) {
  await set({material,surface:'full',motion:'flow',cursorReflection:false}); await scrollMain(); await closeShot(`lab-close-${material}`)
}
for (const [m,s] of [['silver','rim'],['silver','full'],['silver','local'],['gold','rim'],['gold','full'],['gold','local']]) {
  await set({material:m,surface:s,motion:'flow',cursorReflection:false}); await scrollMain(); await closeShot(`lab-surface-${m}-${s}`)
}
// cursor
await set({material:'silver',surface:'rim',motion:'static',cursorReflection:true,bend:true}); await scrollMain()
let r=await mainRect(); await move(r.x+r.w*0.70,r.y+r.h*0.28); await ev('window.labMain.render()'); await wait(200); await closeShot('lab-cursor-upper-right')
r=await mainRect(); await move(r.x+r.w*0.30,r.y+r.h*0.72); await ev('window.labMain.render()'); await wait(200); await closeShot('lab-cursor-lower-left')
await set({cursorReflection:false}); await scrollMain()
r=await mainRect(); await move(r.x+r.w*0.70,r.y+r.h*0.28); await ev('window.labMain.render()'); await wait(200); await closeShot('lab-cursor-off')
// bend
await set({material:'silver',surface:'full',motion:'static',bend:true,bendStrength:0.9,cursorReflection:true}); await scrollMain()
r=await mainRect(); await move(r.x+r.w*0.97,r.y+r.h*0.5); await wait(900); await closeShot('lab-bend-on')
await set({bend:false}); await scrollMain()
r=await mainRect(); await move(r.x+r.w*0.97,r.y+r.h*0.5); await wait(900); await closeShot('lab-bend-off')
// neighbor
await set({material:'silver',surface:'rim',motion:'flow',neighborReflection:true}); await ev('window.labNeighbor(true)')
await ev(`(()=>{const s=document.querySelector('.stage');window.scrollTo(0,Math.max(0,s.getBoundingClientRect().top+window.scrollY-260));return scrollY})()`); await wait(700)
{const s=await rect(`document.querySelector('.stage')`);const sy=await ev('scrollY');await shot('orca-metal-v2/screenshots/lab-neighbor-on.png',{x:s.x-12,y:s.y+sy-12,width:s.width+24,height:s.height+24},3)}
await ev('window.labNeighbor(false)'); await wait(600)
{const s=await rect(`document.querySelector('.stage')`);const sy=await ev('scrollY');await shot('orca-metal-v2/screenshots/lab-neighbor-off.png',{x:s.x-12,y:s.y+sy-12,width:s.width+24,height:s.height+24},3)}
// triggers
await set({material:'gold',surface:'rim',motion:'flow',trigger:'typing'}); await scrollMain()
await ev('window.labMain.setTyping(false)'); await wait(1400); await closeShot('lab-trigger-typing-empty')
await ev('window.labMain.setTyping(true)'); await wait(900); await closeShot('lab-trigger-typing-active')
await set({trigger:'focus'}); await ev('window.labMain.setFocused(false)'); await wait(1400); await closeShot('lab-trigger-focus-blur')
await ev('window.labMain.setFocused(true)'); await wait(900); await closeShot('lab-trigger-focus-active')
await set({trigger:'always'}); await wait(900); await closeShot('lab-trigger-always')
console.log('diag', await ev('window.labMain.diagnostics()'))
ws.close()
