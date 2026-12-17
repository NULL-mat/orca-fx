import { connectPage, readPort } from './cdp.mjs'
import { injectCurrent } from './inject-current.mjs'
const c = await connectPage(readPort())
const sel = 'button[data-size="icon-round"][data-variant="composer-primary"], button[data-size="icon-round"][data-variant="composer-secondary"]'
async function ensure(){
  for(let i=0;i<8;i+=1){const ok=await c.evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(b){const r=b.getBoundingClientRect();return r.width>0&&r.height>0}return false})()`);if(ok)return true;await c.evaluate(`(()=>{const els=[...document.querySelectorAll('button,a,[role="button"]')];const back=els.find(e=>(e.textContent||'').trim()==='返回应用');if(back){back.click();return}const fresh=els.find(e=>((e.textContent||'').trim()==='新活动')||e.getAttribute('aria-label')==='活动');if(fresh)fresh.click()})()`);await new Promise(r=>setTimeout(r,1200))}throw new Error('no composer')}
await ensure()
const out=await injectCurrent(c,{material:'silver',surface:'rim',motion:'flow'})
console.log('inject', out.diagnostics&&out.diagnostics.mode, await c.evaluate('window.OrcaLiquidMetal.build'))
for (const ms of [3000,6000,12000]) { await new Promise(r=>setTimeout(r,ms)); console.log(ms, await c.evaluate('({build:window.OrcaLiquidMetal.build,diag:window.OrcaLiquidMetal.diagnostics().mode,layer:document.querySelectorAll(".orca-metal-fx-layer").length})')) }
c.ws.close()
