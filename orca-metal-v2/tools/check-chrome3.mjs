const PORT=9333
const list=await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
const page=list.find(t=>t.type==='page'&&/Metal FX lab/.test(t.title))||list.find(t=>t.type==='page')
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((res,rej)=>{ws.addEventListener('open',res,{once:true});ws.addEventListener('error',rej,{once:true})})
let id=0;const pending=new Map();ws.addEventListener('message',ev=>{const m=JSON.parse(ev.data);if(!m.id)return;const j=pending.get(m.id);if(!j)return;pending.delete(m.id);m.error?j.reject(new Error(m.error.message)):j.resolve(m.result)})
const send=(method,params={})=>new Promise((resolve,reject)=>{id++;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})
const ev=async(e)=>{const r=await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)return {err:r.exceptionDetails.exception?.description||r.exceptionDetails.text};return r.result.value}
console.log(await ev(`(()=>{const F=window.OrcaMetalFX;return {version:F&&F.version,build:F&&F.build,keys:F&&Object.keys(F),mountType:typeof (F&&F.mount),defaults:F&&F.defaults}})()`))
console.log(await ev(`(()=>{const F=window.OrcaMetalFX;const b=document.createElement('button');b.style.cssText='width:32px;height:32px';document.body.appendChild(b);const inst=F.mount(b,{trigger:'always'});return {type:typeof inst,isObj:inst&&typeof inst==='object',keys:inst&&Object.keys(inst),str:String(inst).slice(0,120)}})()`))
ws.close()
