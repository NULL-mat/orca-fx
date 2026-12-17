from playwright.sync_api import sync_playwright
from pathlib import Path
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 page=b.new_page(viewport={'width':1100,'height':1000},device_scale_factor=1)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:print('CONSOLE:',m.text) if m.type=='warning' else None)
 page.set_content((Path(__file__).parent/'standalone.html').read_text());page.wait_for_timeout(1100)
 print(page.locator('#status').inner_text());assert any(x in page.locator('#status').inner_text() for x in ['webgl2','canvas2d']);assert page.locator('#gallery .metal').count()==8
 page.screenshot(path='/mnt/data/orca-metal-preview.png',full_page=True)
 page.get_by_role('button',name='液态金',exact=True).first.click();page.wait_for_timeout(200);assert '液态金' in page.locator('#status').inner_text()
 page.get_by_role('button',name='金属边框',exact=True).first.click();assert 'rim' in page.locator('#status').inner_text()
 page.get_by_role('button',name='暂停动画').click();assert page.get_by_role('button',name='继续动画').count()==1
 page.get_by_role('button',name='输入内容时').click();page.locator('#composer').fill('中文测试');page.wait_for_timeout(100);assert float(page.locator('#send canvas').evaluate('(e)=>getComputedStyle(e).opacity'))>0
 page.wait_for_timeout(1300);assert float(page.locator('#send canvas').evaluate('(e)=>getComputedStyle(e).opacity'))<.05
 page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(400);assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.screenshot(path='/mnt/data/orca-metal-mobile.png',full_page=True)
 assert not errors, errors;print('PASS: available renderer, material, variant, pause, typing trigger, narrow layout, no JS errors');b.close()
