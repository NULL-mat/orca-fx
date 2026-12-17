const PORT=9333
const list=await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
const page=list.find(t=>t.type==='page'&&/Metal FX lab/.test(t.title))||list.find(t=>t.type==='page')
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((res,rej)=>{ws.addEventListener('open',res,{once:true});ws.addEventListener('error',rej,{once:true})})
let id=0;const pending=new Map();ws.addEventListener('message',ev=>{const m=JSON.parse(ev.data);if(!m.id)return;const j=pending.get(m.id);if(!j)return;pending.delete(m.id);m.error?j.reject(new Error(m.error.message)):j.resolve(m.result)})
const send=(method,params={})=>new Promise((resolve,reject)=>{id++;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})
const ev=async(e)=>{const r=await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)return {err:r.exceptionDetails.exception?.description||r.exceptionDetails.text};return r.result.value}
const out=await ev(`(()=>{const res={imgs:[],draws:[],err:null,after:null};const P=CanvasRenderingContext2D.prototype;const op=P.putImageData;P.putImageData=function(){const img=arguments[0];let n=0;for(let i=3;i<img.data.length;i+=4)if(img.data[i]>0)n++;res.imgs.push({w:img.width,h:img.height,nonzero:n});return op.apply(this,arguments)};const od=P.drawImage;P.drawImage=function(){const src=arguments[0];res.draws.push({srcW:src.width,srcH:src.height,dstW:this.canvas.width,dstH:this.canvas.height,args:[...arguments].map(a=>typeof a==='number'?a:typeof a)});const r=od.apply(this,arguments);if(this.canvas.classList&&this.canvas.classList.contains('orca-metal-fx-layer')){const d=this.getImageData(Math.floor(this.canvas.width/2),Math.floor(this.canvas.height/2),1,1).data;res.after=[...d]}return r};try{window.labMain.render()}catch(e){res.err=String(e&&e.stack||e)}const cv=document.querySelector('#mainBtn canvas.orca-metal-fx-layer');const ctx=cv&&cv.getContext('2d');const d=ctx&&ctx.getImageData(Math.floor(cv.width/2),Math.floor(cv.height/2),1,1).data;res.px=d&&[...d];res.canvas=cv&&{w:cv.width,h:cv.height,style:cv.style.cssText};return JSON.stringify(res)})()`)
console.log(out)
ws.close()
