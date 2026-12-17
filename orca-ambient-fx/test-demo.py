from playwright.sync_api import sync_playwright
from pathlib import Path
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage']); page=b.new_page(viewport={'width':1180,'height':980},device_scale_factor=1); errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content(Path('/mnt/data/orca-ambient-fx-demo.html').read_text());page.wait_for_timeout(1200)
 assert page.locator('.tile').count()==18
 for key in page.locator('#effect option').evaluate_all('(els)=>els.map(x=>x.value)'):
  page.select_option('#effect',key);page.wait_for_timeout(100)
  assert page.evaluate('demo.live.getOptions().effect')==key
 page.select_option('#effect','rain');page.wait_for_timeout(700);page.locator('#live textarea').fill('测试文字输入');assert page.locator('#live textarea').input_value()=='测试文字输入';page.click('#send');page.locator('#density').fill('1.5');assert page.evaluate('demo.live.getOptions().density')==1.5
 page.select_option('#trigger','working');page.wait_for_timeout(850);assert page.locator('canvas[data-orca-ambient]').first.evaluate('(e)=>e.style.display')=='none';page.check('#working');page.wait_for_timeout(350);assert page.locator('canvas[data-orca-ambient]').first.evaluate('(e)=>e.style.display')=='block'
 page.click('#reset');page.select_option('#effect','sakura');page.wait_for_timeout(650);page.screenshot(path='/mnt/data/orca-ambient-fx-preview.png')
 page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(250);assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.select_option('#position','around');page.check('#motion');page.wait_for_timeout(250);page.screenshot(path='/mnt/data/orca-ambient-fx-mobile.png');page.uncheck('#motion');page.click('#toggle');page.wait_for_timeout(1000);assert page.locator('canvas[data-orca-ambient]').first.evaluate('(e)=>e.style.display')=='none'
 assert not errors,errors
 print('PASS: 18 styles, input, send pulse, density, working trigger, reset, 390px responsive, around, pause, disable; JS errors:',errors)
 b.close()
