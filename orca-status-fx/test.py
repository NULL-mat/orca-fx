from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent
html=(root/'demo.html').read_text().replace('<script src="status-fx.js"></script>','<script>'+(root/'status-fx.js').read_text()+'</script>')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 page=b.new_page(viewport={'width':1050,'height':1020},device_scale_factor=1)
 errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
 page.set_content(html,wait_until='load');page.wait_for_timeout(300)
 assert page.locator('#gallery canvas').count()==12
 for style in ['fiber','pulse','soft','digital','spectrum','pixel','gather','particle','aurora','neural','lattice','comet','static','activity','history']:
  page.select_option('#style',style);page.wait_for_timeout(35)
 for state in ['thinking','tool','waiting','approval','completed','failed','idle','working']:
  page.select_option('#state',state);page.wait_for_timeout(35)
 for position in ['top','bottom','both','local','dots','wave']:
  page.select_option('#position',position);page.wait_for_timeout(35)
 page.click('#sample');assert page.input_value('#style')=='activity'
 page.uncheck('#enabled');page.wait_for_timeout(100)
 assert page.evaluate("""()=>{let c=document.querySelector('#mainbar canvas');return !c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(x=>x)}""")
 page.check('#enabled');page.click('#reset');page.wait_for_timeout(250)
 assert page.input_value('#style')=='particle' and page.input_value('#thickness')=='4' and page.input_value('#position')=='both'
 assert page.locator('#mainbar canvas').count()==1
 assert page.evaluate("""()=>{let c=document.querySelector('#mainbar canvas');return c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(x=>x)}""")
 page.screenshot(path=str(root.parent/'orca-status-fx-preview.png'),full_page=True)
 page.set_viewport_size({'width':390,'height':850});page.wait_for_timeout(200)
 assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
 page.screenshot(path=str(root.parent/'orca-status-fx-mobile.png'),full_page=False)
 assert not errors,errors
 b.close();print('PASS: 12 gallery renderers, 15 style options, 8 states, 6 positions, sample, enabled/clear, reset/cleanup, 390px layout; no page errors')
