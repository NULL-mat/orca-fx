const PORT=9333
const list=await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
const page=list.find(t=>t.type==='page'&&/Metal FX lab/.test(t.title))||list.find(t=>t.type==='page')
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((res,rej)=>{ws.addEventListener('open',res,{once:true});ws.addEventListener('error',rej,{once:true})})
let id=0;const pending=new Map();ws.addEventListener('message',ev=>{const m=JSON.parse(ev.data);if(!m.id)return;const j=pending.get(m.id);if(!j)return;pending.delete(m.id);m.error?j.reject(new Error(m.error.message)):j.resolve(m.result)})
const send=(method,params={})=>new Promise((resolve,reject)=>{id++;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})
const ev=async(e)=>{const r=await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
console.log(await ev(`(()=>{const q=s=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();return {n:e.children.length,x:r.x,y:r.y,w:r.width,h:r.height}};return {ready:window.labReady,backend:window.labBackend,status:document.getElementById('status')?.textContent,materials:q('#materials'),motions:q('#motions'),lights:q('#lights'),sizes:q('#sizes'),stage:q('.stage'),height:document.documentElement.scrollHeight,viewport:{w:innerWidth,h:innerHeight},buttons:document.querySelectorAll('.metal-btn').length,canvas:document.querySelectorAll('canvas.orca-metal-fx-layer').length}})()`))
ws.close()
