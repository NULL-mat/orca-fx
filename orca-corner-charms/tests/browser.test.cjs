/* Run with Node + playwright installed. CHROMIUM_PATH optional. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL}=require('node:url');
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:1280,height:1000}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const url=pathToFileURL(path.join(__dirname,'../orca-corner-charms-demo.html')).href;
  await page.goto(url);await page.waitForFunction(()=>window.__charmDemo?.charm.element.dataset.visible==='true');
  const getState=()=>page.evaluate(()=>({...window.__charmDemo.charm.element.dataset}));
  const change=patch=>page.evaluate(p=>window.__charmDemo.change(p),patch);
  const wait=(key,val)=>page.waitForFunction(([k,v])=>window.__charmDemo.charm.element.dataset[k]===v,[key,val]);
  for(const id of ['santa','bell','seal','pixelcat','moon','pine']){
    await change({charm:id});await wait('visible','true');
    assert.equal((await getState()).charm,id);
    const img=await page.locator('.fx-corner-charm img').evaluate(e=>({width:e.naturalWidth,height:e.naturalHeight}));
    assert.ok(img.width>0&&img.height>0);
  }
  for(const corner of ['top-left','top-right','bottom-left','bottom-right']){
    await change({corner,size:104,offsetX:5,offsetY:-3});await page.waitForTimeout(80);
    const geometry=await page.evaluate(()=>{
      const r=document.getElementById('composer').getBoundingClientRect(), e=window.__charmDemo.charm.element;
      return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,x:parseFloat(e.style.left),y:parseFloat(e.style.top),pointerEvents:getComputedStyle(e).pointerEvents};
    });
    assert.ok(Math.abs(geometry.x-((corner.endsWith('left')?geometry.left:geometry.right)+5))<1);
    assert.ok(Math.abs(geometry.y-((corner.startsWith('top')?geometry.top:geometry.bottom)-3))<1);
    assert.equal(geometry.pointerEvents,'none');
  }
  await change({trigger:'focus',triggerBehavior:'show'});await page.locator('#userinput').focus();await wait('visible','true');
  await page.locator('#working').focus();await wait('visible','false');
  await change({trigger:'typing',triggerBehavior:'show',typingDuration:300});await page.locator('#userinput').fill('hello');await wait('visible','true');await wait('visible','false');
  await change({trigger:'has-content',triggerBehavior:'show'});await wait('visible','true');
  await page.locator('#userinput').fill('');await wait('visible','false');
  await change({trigger:'working',triggerBehavior:'show'});await page.locator('#working').click();await wait('visible','true');
  await page.locator('#working').click();await wait('visible','false');
  await change({trigger:'send',triggerBehavior:'show',eventDuration:600,speed:2});await page.locator('#simulate-send').click();await wait('visible','true');await wait('visible','false');
  await change({trigger:'always',triggerBehavior:'animate',animation:'auto',speed:2});await wait('running','true');
  const duration=await page.locator('.fx-corner-charm').evaluate(e=>parseFloat(e.style.getPropertyValue('--fx-duration')));assert.ok(duration>0&&duration<4);
  await page.emulateMedia({reducedMotion:'reduce'});await wait('running','false');await page.emulateMedia({reducedMotion:'no-preference'});await wait('running','true');
  await change({enabled:false});await wait('visible','false');await change({enabled:true});await wait('visible','true');
  await page.locator('#reset').click();await page.waitForTimeout(400);
  await page.screenshot({path:path.join(__dirname,'../../orca-corner-charms-preview.png'),fullPage:true});
  await page.locator('#light').click();await change({charm:'moon',size:110});await page.waitForTimeout(300);
  await page.screenshot({path:path.join(__dirname,'../../orca-corner-charms-light-preview.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});await page.locator('#dark').click();await change({charm:'pixelcat',size:80});await page.waitForTimeout(350);
  await page.screenshot({path:path.join(__dirname,'../../orca-corner-charms-mobile.png'),fullPage:true});
  await page.evaluate(()=>window.__charmDemo.charm.destroy());
  assert.equal(await page.locator('.fx-corner-charm').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS: 6 artwork types, 4 corner coordinates, trigger behavior, speed, reduced motion, enable, cleanup, responsive preview.');
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
