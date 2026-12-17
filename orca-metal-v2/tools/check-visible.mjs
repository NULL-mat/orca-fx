import { connectPage, readPort } from './cdp.mjs'
const c = await connectPage(readPort())
const sel = 'button[data-size="icon-round"][data-variant="composer-primary"], button[data-size="icon-round"][data-variant="composer-secondary"]'
console.log('focus', await c.evaluate(`(()=>{const e=document.querySelector('[data-native-chat-prompt-editor]');if(e)e.focus();return document.activeElement===e})()`))
await new Promise((r) => setTimeout(r, 500))
console.log(await c.evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(!b)return {none:true};const r=b.getBoundingClientRect();const el=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {at:el&&el.tagName+':'+String(el.className).slice(0,50),opacity:getComputedStyle(b).opacity,disabled:b.disabled,layer:!!b.querySelector('.orca-metal-fx-layer'),rect:{x:r.x,y:r.y,w:r.width,h:r.height},editor:document.querySelector('[data-native-chat-prompt-editor]')?.textContent?.slice(0,40)}})()`))
c.ws.close()
