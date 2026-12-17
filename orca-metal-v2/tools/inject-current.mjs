import { readFileSync } from 'node:fs'
import { connectPage, readPort } from './cdp.mjs'

export async function injectCurrent(c, config) {
  const fx = readFileSync(new URL('../../panels/dashboard/metal-fx.js', import.meta.url), 'utf8')
  const adapter = readFileSync(new URL('../../panels/dashboard/liquid-metal.js', import.meta.url), 'utf8')
  await c.evaluate(fx)
  await c.evaluate(adapter)
  const defaults = await c.evaluate('window.OrcaLiquidMetal.DEFAULTS')
  const merged = { ...defaults, trigger: 'always', ...(config || {}) }
  const result = await c.evaluate(`(()=>{const controller=window.OrcaLiquidMetal.attachOrca({config:${JSON.stringify(merged)}});return controller&&controller.diagnostics()})()`)
  return { defaults, config: merged, diagnostics: result }
}

