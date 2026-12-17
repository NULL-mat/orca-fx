from pathlib import Path
from playwright.sync_api import sync_playwright
P=Path(__file__).parent
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
 page=b.new_page(viewport={'width':1360,'height':1100},device_scale_factor=1)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content((P/'demo.html').read_text());page.wait_for_timeout(500)
 assert page.locator('.tile').count()==24
 for val in page.locator('#skin option').evaluate_all('(es)=>es.map(e=>e.value)'):
  page.select_option('#skin',val);assert page.locator('#hero').get_attribute('data-oab-skin')==val
 page.select_option('#skin','whale');page.locator('#motion').uncheck();page.locator('#hero summary').click();assert page.locator('#hero details').get_attribute('open') is not None
 page.locator('#hero summary').click();page.locator('#theme').click();assert page.locator('#hero').get_attribute('data-oab-theme')=='light';page.locator('#theme').click()
 page.screenshot(path='/mnt/data/orca-bubble-advanced-preview.png',full_page=True)
 page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(200);assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');page.screenshot(path='/mnt/data/orca-bubble-advanced-mobile.png',full_page=False)
 assert page.evaluate('''()=>{const n=document.createElement('div');document.body.append(n);const a=OrcaAdvancedBubbleFX.mount(n);const same=a===OrcaAdvancedBubbleFX.mount(n);a.destroy();const clean=!n.hasAttribute('data-oab')&&!n.querySelector('.oab-art');n.remove();return same&&clean}''')
 assert not errors,errors
 print('PASS: 24 skins, details toggle, theme, narrow viewport, remount and destroy; no page errors')
 b.close()
