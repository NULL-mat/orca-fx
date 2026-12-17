import { readPort, connectPage } from './cdp.mjs'

const c = await connectPage(readPort())
const sel = 'button[data-size="icon-round"][data-variant="composer-primary"], button[data-size="icon-round"][data-variant="composer-secondary"]'

export async function ensure() {
  for (let i = 0; i < 8; i += 1) {
    const state = await c.evaluate(`(()=>{
      if (document.querySelector(${JSON.stringify(sel)})) return 'ready';
      const els=[...document.querySelectorAll('button,a,[role="button"]')];
      const back=els.find(e=>(e.textContent||'').trim()==='返回应用');
      if (back) { back.click(); return 'back'; }
      const fresh=els.find(e=>((e.textContent||'').trim()==='新活动')||e.getAttribute('aria-label')==='活动');
      if (fresh) { fresh.click(); return 'fresh'; }
      return 'none';
    })()`)
    if (state === 'ready') return true
    await new Promise((r) => setTimeout(r, 1200))
  }
  throw new Error('composer missing')
}
export function evaluate(expression) { return c.evaluate(expression) }
export function send(method, params) { return c.send(method, params) }
export async function pointer(x, y) {
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' })
}
export async function shot(path, rect, pad, scale = 6) {
  await c.screenshot(path, {
    x: Math.max(0, rect.x - pad),
    y: Math.max(0, rect.y - pad),
    width: rect.w + pad * 2,
    height: rect.h + pad * 2,
    scale
  })
}
export function close() { c.ws.close() }
