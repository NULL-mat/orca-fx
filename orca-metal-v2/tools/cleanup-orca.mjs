import { connectPage, readPort } from './cdp.mjs'
const c = await connectPage(readPort())
console.log(await c.evaluate(`(()=>{
  try { window.OrcaLiquidMetal && window.OrcaLiquidMetal.removeOrca && window.OrcaLiquidMetal.removeOrca() } catch (e) {}
  document.querySelectorAll('#fx-lab,.orca-metal-fx-layer,.orca-metal-fx-neighbor').forEach((el) => el.remove())
  for (const el of document.querySelectorAll('.orca-liquid-metal-host,.pt-beam-canvas,.pt-send-fx,.pt-send-host,.pt-crystal-canvas,.pt-frost-snow-canvas,.pt-caret-glow-canvas,.pt-ambient-canvas,.ptb-art,.pt-orb-host')) el.style.display = ''
  for (const el of document.querySelectorAll('webview')) el.style.display = ''
  for (const el of document.querySelectorAll('.cell small')) el.style.visibility = ''
  return {layers:document.querySelectorAll('.orca-metal-fx-layer').length, webviews:[...document.querySelectorAll('webview')].map(w=>w.style.display)}
})()`))
c.ws.close()
