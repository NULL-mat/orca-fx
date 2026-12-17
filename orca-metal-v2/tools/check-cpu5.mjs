const PORT=9333
const list=await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
const page=list.find(t=>t.type==='page'&&/Metal FX lab/.test(t.title))||list.find(t=>t.type==='page')
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((res,rej)=>{ws.addEventListener('open',res,{once:true});ws.addEventListener('error',rej,{once:true})})
let id=0;const pending=new Map();ws.addEventListener('message',ev=>{const m=JSON.parse(ev.data);if(!m.id)return;const j=pending.get(m.id);if(!j)return;pending.delete(m.id);m.error?j.reject(new Error(m.error.message)):j.resolve(m.result)})
const send=(method,params={})=>new Promise((resolve,reject)=>{id++;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})
const ev=async(e)=>{const r=await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)return {err:r.exceptionDetails.exception?.description||r.exceptionDetails.text};return r.result.value}
await send('Page.navigate',{url:'file:///C:/Users/YQSL/AppData/Local/Temp/orca-metal-lab-page/lab.html?cpu=1'})
await new Promise(r=>setTimeout(r,4000))
console.log(await ev(`(()=>{const cv=document.querySelector('#mainBtn canvas.orca-metal-fx-layer');const ctx=cv&&cv.getContext('2d');const d=ctx&&ctx.getImageData(Math.floor(cv.width/2),Math.floor(cv.height/2),1,1).data;return JSON.stringify({diag:window.labMain.diagnostics(),canvas:cv&&{w:cv.width,h:cv.height},px:d&&[...d]})})()`))
// force render and sample again
console.log(await ev(`(()=>{window.labMain.render();const cv=document.querySelector('#mainBtn canvas.orca-metal-fx-layer');const ctx=cv.getContext('2d');const d=ctx.getImageData(Math.floor(cv.width/2),Math.floor(cv.height/2),1,1).data;return JSON.stringify({px:[...d],opacity:getComputedStyle(cv).opacity})})()`))
ws.close()
