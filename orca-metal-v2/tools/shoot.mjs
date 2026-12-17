import { readPort, connectPage } from './cdp.mjs'

const port = readPort()
const c = await connectPage(port)
const defaults = await c.evaluate('window.OrcaLiquidMetal.DEFAULTS')
const cases = JSON.parse(process.argv[2])
const scale = Number(process.argv[3] || 6)
const selector = 'button[data-size="icon-round"][data-variant="composer-primary"], button[data-size="icon-round"][data-variant="composer-secondary"]'

async function ensureComposer() {
  for (let i = 0; i < 8; i += 1) {
    const state = await c.evaluate(`(()=>{
      const sel=${JSON.stringify(selector)};
      if (document.querySelector(sel)) return 'ready';
      const els=[...document.querySelectorAll('button,a,[role="button"]')];
      const back=els.find(e=>(e.textContent||'').trim()==='返回应用');
      if (back) { back.click(); return 'back'; }
      const fresh=els.find(e=>((e.textContent||'').trim()==='新活动')||e.getAttribute('aria-label')==='活动');
      if (fresh) { fresh.click(); return 'fresh'; }
      const editor=document.querySelector('[data-native-chat-prompt-editor]');
      if (editor) { editor.focus(); return 'focus'; }
      return 'none';
    })()`)
    if (state === 'ready') return true
    await new Promise((r) => setTimeout(r, 1200))
  }
  throw new Error('composer button not found')
}
const overlays = [
  '.pt-beam-canvas',
  '.pt-send-fx',
  '.pt-send-host',
  '.pt-crystal-canvas',
  '.pt-frost-snow-canvas',
  '.pt-caret-glow-canvas',
  '.pt-ambient-canvas',
  '.ptb-art',
  '.orca-metal-fx-neighbor',
  '.pt-orb-host'
]

async function hideOverlays() {
  await c.evaluate(`(()=>{window.__fxHidden=[];for(const s of ${JSON.stringify(overlays)}){for(const el of document.querySelectorAll(s)){window.__fxHidden.push([el,el.style.display]);el.style.display='none'}}})()`)
}
async function showOverlays() {
  await c.evaluate(`(()=>{for(const [el,d] of window.__fxHidden||[])el.style.display=d;window.__fxHidden=[]})()`)
}
async function setBackdrop(color) {
  await c.evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});if(!b)return;b.dataset.fxPrevShadow=b.style.boxShadow||'';b.style.boxShadow=${JSON.stringify('0 0 0 130px ' + (color || '#06080c'))}})()`)
}
async function clearBackdrop() {
  await c.evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});if(!b||b.dataset.fxPrevShadow===undefined)return;b.style.boxShadow=b.dataset.fxPrevShadow;delete b.dataset.fxPrevShadow})()`)
}

await ensureComposer()

for (const item of cases) {
  await ensureComposer()
  const config = { ...defaults, ...item.config, trigger: item.trigger ?? 'always' }
  await c.evaluate(`window.OrcaLiquidMetal.attachOrca({config: ${JSON.stringify(config)}})`)
  if (item.clean !== false) await hideOverlays()
  if (item.backdrop !== false) await setBackdrop(item.backdrop)
  if (item.before) await c.evaluate(item.before)
  await new Promise((r) => setTimeout(r, item.wait ?? 600))
  if (item.afterWait) await c.evaluate(item.afterWait)
  const rect = item.rect
    ? item.rect
    : await c.evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});const r=b.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`)
  const pad = item.pad ?? 24
  await c.screenshot(item.path, {
    x: Math.max(0, rect.x - pad),
    y: Math.max(0, rect.y - pad),
    width: rect.w + pad * 2,
    height: rect.h + pad * 2,
    scale: item.scale ?? scale
  })
  await clearBackdrop()
  if (item.clean !== false) await showOverlays()
  console.log('shot', item.path)
}
c.ws.close()
