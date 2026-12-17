import { readPort, connectPage } from './cdp.mjs'
const c = await connectPage(readPort())
const sel = 'button[data-size="icon-round"][data-variant="composer-primary"], button[data-size="icon-round"][data-variant="composer-secondary"]'
const state = await c.evaluate(`(()=>{if(document.querySelector(${JSON.stringify(sel)}))return 'ready';const els=[...document.querySelectorAll('button,a,[role="button"]')];const back=els.find(e=>(e.textContent||'').trim()==='返回应用');if(back){back.click();return 'back'}const fresh=els.find(e=>((e.textContent||'').trim()==='新活动')||e.getAttribute('aria-label')==='活动');if(fresh){fresh.click();return 'fresh'}return 'none'})()`)
console.log('state', state)
await new Promise(r => setTimeout(r, 1600))
console.log(JSON.stringify(await c.evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(!b)return {none:true};const r=b.getBoundingClientRect();const pts=[[r.right+22,r.top+30],[r.left+10,r.bottom+20],[r.right+24,r.bottom+24]];return pts.map(([x,y])=>({x:Math.round(x),y:Math.round(y),els:document.elementsFromPoint(x,y).slice(0,7).map(e=>({tag:e.tagName,cls:String(e.className).slice(0,90),id:e.id,z:getComputedStyle(e).zIndex}))}))})()`), null, 2))
c.ws.close()
