const PORT=9333
const list=await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
const page=list.find(t=>t.type==='page'&&/Metal FX lab/.test(t.title))||list.find(t=>t.type==='page')
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((res,rej)=>{ws.addEventListener('open',res,{once:true});ws.addEventListener('error',rej,{once:true})})
let id=0;const pending=new Map();ws.addEventListener('message',ev=>{const m=JSON.parse(ev.data);if(!m.id)return;const j=pending.get(m.id);if(!j)return;pending.delete(m.id);m.error?j.reject(new Error(m.error.message)):j.resolve(m.result)})
const send=(method,params={})=>new Promise((resolve,reject)=>{id++;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})
const ev=async(e)=>{const r=await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)return {err:r.exceptionDetails.exception?.description||r.exceptionDetails.text};return r.result.value}
console.log(await ev(`(()=>{try{const F=window.OrcaMetalFX;const b=document.createElement('button');b.style.cssText='width:32px;height:32px;border-radius:50%';b.innerHTML='<svg viewBox="0 0 24 24"><path d="M12 20V4"/></svg>';document.body.appendChild(b);const inst=F.mount(b,Object.assign({},F.defaults,{trigger:'always',material:'chrome',surface:'rim',motion:'flow',animated:false}));return {ok:true,diag:inst.diagnostics()}}catch(e){return {err:String(e&&e.stack||e)}}})()`))
console.log(await ev(`(()=>{const F=window.OrcaMetalFX;const b=document.createElement('button');b.style.cssText='width:32px;height:32px;border-radius:50%';document.body.appendChild(b);try{const inst=F.mount(b,Object.assign({},F.defaults,{trigger:'always',material:'silver',surface:'full',motion:'flow',animated:false}));inst.render();return {ok:true,diag:inst.diagnostics()}}catch(e){return {err:String(e&&e.stack||e)}}})()`))
ws.close()
