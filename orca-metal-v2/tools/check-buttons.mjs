import { connectPage, readPort } from './cdp.mjs'
const c = await connectPage(readPort())
const sel = 'button[data-size="icon-round"][data-variant="composer-primary"], button[data-size="icon-round"][data-variant="composer-secondary"]'
console.log(JSON.stringify(await c.evaluate(`(()=>{
  const list=[...document.querySelectorAll(${JSON.stringify(sel)})].map((b,i)=>{const r=b.getBoundingClientRect();const cv=b.querySelector('.orca-metal-fx-layer');const top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {i,variant:b.dataset.variant,rect:{x:r.x,y:r.y,w:r.width,h:r.height},layer:!!cv,canvasOpacity:cv&&getComputedStyle(cv).opacity,canvasDisplay:cv&&getComputedStyle(cv).display,top:top&&top.tagName+':'+String(top.className).slice(0,30),containsTop:top&&(top===b||b.contains(top)||top.contains(b))}});return {diag:window.OrcaLiquidMetal.diagnostics(),build:window.OrcaLiquidMetal.build,list}
})()`), null, 2))
c.ws.close()
