const PORT=9333
const list=await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
const page=list.find(t=>t.type==='page'&&/Metal FX lab/.test(t.title))||list.find(t=>t.type==='page')
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((res,rej)=>{ws.addEventListener('open',res,{once:true});ws.addEventListener('error',rej,{once:true})})
let id=0;const pending=new Map();ws.addEventListener('message',ev=>{const m=JSON.parse(ev.data);if(!m.id)return;const j=pending.get(m.id);if(!j)return;pending.delete(m.id);m.error?j.reject(new Error(m.error.message)):j.resolve(m.result)})
const send=(method,params={})=>new Promise((resolve,reject)=>{id++;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})
const ev=async(e)=>{const r=await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)return {err:r.exceptionDetails.exception?.description||r.exceptionDetails.text};return r.result.value}
const out=await ev(`(()=>{const res={imgs:[],draws:[],err:null};const P=CanvasRenderingContext2D.prototype;const op=P.putImageData;P.putImageData=function(img){let n=0;for(let i=3;i<img.data.length;i+=4)if(img.data[i]>0)n++;const mid=((Math.floor(img.height/2)*img.width+Math.floor(img.width/2))*4)+3;res.imgs.push({w:img.width,h:img.height,nonzero:n,center:img.data[mid]});return op.call(this,img)};const od=P.drawImage;P.drawImage=function(src){res.draws.push({srcW:src.width,srcH:src.height,dstW:this.canvas.width,dstH:this.canvas.height});return od.call(this,src,arguments[1],arguments[2],arguments[3],arguments[4],arguments[5],arguments[6],arguments[7],arguments[8])};try{window.labMain.render()}catch(e){res.err=String(e&&e.stack||e)}const cv=document.querySelector('#mainBtn canvas.orca-metal-fx-layer');const ctx=cv&&cv.getContext('2d');const d=ctx&&ctx.getImageData(Math.floor(cv.width/2),Math.floor(cv.height/2),1,1).data;res.px=d&&[...d];res.canvas=cv&&{w:cv.width,h:cv.height};return JSON.stringify(res)})()`)
console.log(out)
ws.close()
