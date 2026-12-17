from pathlib import Path
from playwright.sync_api import sync_playwright
P=Path(__file__).parent
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1200,'height':990},device_scale_factor=1)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    import re, json
    html=(P/'standalone.html').read_text().replace('<meta charset="utf-8">','<meta charset="utf-8"><base href="https://example.com/">')
    page.set_content(html);page.wait_for_timeout(300)
    for theme in ['graphite','sage','moon','coffee','ink','silk']:
        page.locator(f'.card[data-id={theme}]').click()
        assert page.locator('.orca-quiet-bg-layer').is_visible()
        assert page.evaluate('id=>getComputedStyle(document.querySelector(".orca-quiet-bg-layer")).backgroundImage.includes(window.QUIET_ASSETS[id])',theme)
    page.locator('#scope').select_option('chat');assert page.locator('#chat > .orca-quiet-bg-layer').count()==1
    page.locator('#scope').select_option('sidebar');assert page.locator('#sidebar > .orca-quiet-bg-layer').count()==1
    page.locator('#mask').evaluate("e=>{e.value=72;e.dispatchEvent(new Event('input'))}");assert page.locator('.orca-quiet-bg-layer').evaluate("e=>getComputedStyle(e,'::after').opacity")=='0.72'
    page.locator('.card[data-id=none]').click();assert not page.locator('.orca-quiet-bg-layer').is_visible()
    page.locator('#reset').click();assert page.locator('#workspace > .orca-quiet-bg-layer').count()==1
    page.locator('textarea').fill('交互测试');page.locator('#send').click();assert page.get_by_text('交互测试',exact=True).is_visible()
    page.close();page=browser.new_page(viewport={'width':1200,'height':990},device_scale_factor=1);page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html);page.wait_for_timeout(350);page.screenshot(path='/mnt/data/orca-quiet-bg-preview.png',full_page=True)
    page.set_viewport_size({'width':390,'height':850});page.wait_for_timeout(200);assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');page.screenshot(path='/mnt/data/orca-quiet-bg-mobile.png',full_page=True)
    # Validate embedded standalone file and its data URI texture.
    page.wait_for_timeout(200);assert page.locator('.orca-quiet-bg-layer').is_visible();assert 'data:image/webp;base64,' in page.locator('.orca-quiet-bg-layer').evaluate('e=>getComputedStyle(e).backgroundImage')
    assert not errors, errors
    print('PASS: six themes, scope switching, mask, off/reset, input, narrow viewport, standalone; no page errors')
    browser.close()
