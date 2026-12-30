import test from 'node:test';
import assert from 'node:assert/strict';
import { mountCornerCharm, CHARMS } from '../corner-charms.js';

// Deterministic DOM/event/geometry harness. Real-browser assertions are in browser.test.cjs.
class FakeElement extends EventTarget {
  constructor(doc,tag='div'){
    super();this.ownerDocument=doc;this.tag=tag;this.nodeType=1;this.dataset={};this.children=[];this.isConnected=true;
    this.style={setProperty(k,v){this[k]=v;}};this.attrs={};this.rect={left:100,right:600,top:200,bottom:330,width:500,height:130};
    if(tag==='img'){this.complete=true;this.naturalWidth=128;this.naturalHeight=96;}
    if(tag==='textarea')this.value='';
  }
  append(...els){ for(const e of els){e.parentElement=this;this.children.push(e);}}
  setAttribute(k,v){this.attrs[k]=v}
  contains(e){return this===e||this.children.some(c=>c.contains(e));}
  matches(){return this.tag==='textarea'}
  querySelector(){return this.children.find(c=>c.tag==='textarea')||null}
  getBoundingClientRect(){return this.rect}
  remove(){this.isConnected=false;if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(c=>c!==this)}
}
class FakeWindow extends EventTarget {
  constructor(){super();this.innerWidth=1200;this.innerHeight=800;this._media=new EventTarget();this._media.matches=false}
  setTimeout(...a){return setTimeout(...a)} clearTimeout(x){clearTimeout(x)}
  setInterval(...a){return setInterval(...a)} clearInterval(x){clearInterval(x)}
  requestAnimationFrame(f){return setTimeout(f,0)} cancelAnimationFrame(x){clearTimeout(x)}
  queueMicrotask(f){queueMicrotask(f)}
  matchMedia(){return this._media}
  getComputedStyle(){return {visibility:'visible',display:'block'}}
}
const tick=(ms=12)=>new Promise(r=>setTimeout(r,ms));
const fire=(e,k)=>e.dispatchEvent(new Event(k));
function harness(){
  const doc=new EventTarget();doc.defaultView=new FakeWindow();doc.visibilityState='visible';doc.baseURI='file:///tmp/demo.html';
  doc.createElement=(tag)=>new FakeElement(doc,tag);doc.body=doc.createElement('body');doc.documentElement=doc.body;
  const composer=doc.createElement('div');const input=doc.createElement('textarea');composer.append(input);doc.body.append(composer);
  return {doc,composer,input};
}
test('mount, all four corner coordinates, all assets, speed and replacement',async()=>{
  const {doc,composer}=harness();
  const api=mountCornerCharm(composer,{});
  try{
    await tick();assert.equal(api.element.dataset.visible,'true');assert.equal(api.element.dataset.running,'true');
    for(const charm of Object.keys(CHARMS)){api.update({charm});await tick();assert.equal(api.element.dataset.charm,charm)}
    for(const corner of ['top-right','top-left','bottom-right','bottom-left']){
      api.update({corner,offsetX:7,offsetY:-4});await tick();
      assert.equal(api.element.style.left,(corner.endsWith('left')?107:607)+'px');
      assert.equal(api.element.style.top,(corner.startsWith('top')?196:326)+'px');
    }
    api.update({charm:'santa',speed:2,size:120});await tick();
    assert.equal(api.element.style['--fx-duration'],'2.4s');assert.equal(api.element.style['--fx-size'],'120px');
    composer.rect.left=120;composer.rect.right=620;api.refresh();await tick();assert.equal(api.element.style.left,'127px');
    const next=mountCornerCharm(composer,{});await tick();assert.equal(doc.body.children.filter(e=>e.className==='fx-corner-charm').length,1);next.destroy();
    assert.equal(doc.body.children.filter(e=>e.className==='fx-corner-charm').length,0);
  }finally{api.destroy()}
});
test('all trigger state changes, reduced motion and cleanup',async()=>{
  const {doc,composer,input}=harness();
  const api=mountCornerCharm(composer,{config:{triggerBehavior:'show',typingDuration:200,eventDuration:250}});
  try{
    await tick();api.update({trigger:'focus'});await tick();assert.equal(api.element.dataset.visible,'false');
    doc.activeElement=input;fire(composer,'focusin');await tick();assert.equal(api.element.dataset.visible,'true');
    doc.activeElement=doc.body;fire(composer,'focusout');await tick();assert.equal(api.element.dataset.visible,'false');
    api.update({trigger:'hover'});fire(composer,'pointerenter');await tick();assert.equal(api.element.dataset.visible,'true');
    fire(composer,'pointerleave');await tick();assert.equal(api.element.dataset.visible,'false');
    api.update({trigger:'typing'});input.value='hello';fire(composer,'input');await tick();assert.equal(api.element.dataset.visible,'true');
    await tick(225);assert.equal(api.element.dataset.visible,'false');
    api.update({trigger:'has-content'});await tick();assert.equal(api.element.dataset.visible,'true');
    input.value='';api.refresh();await tick();assert.equal(api.element.dataset.visible,'false');
    api.update({trigger:'working'});api.setState({working:true});await tick();assert.equal(api.element.dataset.visible,'true');
    api.setState({working:false});await tick();assert.equal(api.element.dataset.visible,'false');
    api.update({trigger:'send',speed:2});api.notifySend();await tick();assert.equal(api.element.dataset.visible,'true');
    await tick(145);assert.equal(api.element.dataset.visible,'false');
    api.update({trigger:'working',triggerBehavior:'animate'});await tick();assert.equal(api.element.dataset.visible,'true');assert.equal(api.element.dataset.running,'false');
    api.setState({working:true});await tick();assert.equal(api.element.dataset.running,'true');
    doc.defaultView._media.matches=true;fire(doc.defaultView._media,'change');await tick();assert.equal(api.element.dataset.running,'false');
    api.update({respectReducedMotion:false});await tick();assert.equal(api.element.dataset.running,'true');
    api.update({enabled:false});await tick();assert.equal(api.element.dataset.visible,'false');
  }finally{api.destroy()}
  assert.equal(doc.body.children.length,1);
});
