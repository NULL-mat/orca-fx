/**
 * FX for Orca — corner charms, browser/Electron renderer core.
 * No host-specific selectors, no framework dependencies.
 * Integration: pass the real composer root and state/events from your adapter.
 */
export const CHARMS = Object.freeze({
  santa:   { label: '圣诞帽', file: 'santa.webp', anchor: [0.64, 0.68], bottomAnchor: [0.64, 0.29], origin: '60% 63%', animation: 'santa', duration: 4.8 },
  bell:    { label: '复古铃铛', file: 'bell.webp', anchor: [0.46, 0.24], bottomAnchor: [0.46, 0.10], origin: '46% 13%', animation: 'bell', duration: 3.8 },
  seal:    { label: '围巾小海豹', file: 'seal.webp', anchor: [0.72, 0.64], bottomAnchor: [0.72, 0.30], origin: '66% 66%', animation: 'seal', duration: 4.3 },
  pixelcat:{ label: '像素小猫', file: 'pixelcat.webp', anchor: [0.76, 0.73], bottomAnchor: [0.76, 0.30], origin: '73% 75%', animation: 'pixelcat', duration: 3.2 },
  moon:    { label: '月亮星坠', file: 'moon.webp', anchor: [0.64, 0.40], bottomAnchor: [0.64, 0.12], origin: '65% 25%', animation: 'moon', duration: 5.6 },
  pine:    { label: '冬日松枝', file: 'pine.webp', anchor: [0.62, 0.55], bottomAnchor: [0.62, 0.23], origin: '64% 55%', animation: 'pine', duration: 6.4 }
});

export const DEFAULT_CONFIG = Object.freeze({
  enabled: true,
  charm: 'santa',
  corner: 'top-right',
  size: 80,             // longest artwork dimension, CSS px
  offsetX: 0,           // horizontal offset, physical +right
  offsetY: 0,           // vertical offset, physical +down
  speed: 1,
  animation: 'auto',
  trigger: 'always',
  triggerBehavior: 'animate', // animate: static while idle; show: hidden while idle
  eventDuration: 1500,
  typingDuration: 900,
  mirrorLeft: true,
  zIndex: 100,
  respectReducedMotion: true,
});

const CORNERS = ['top-right','top-left','bottom-right','bottom-left'];
const TRIGGERS = ['always','focus','typing','has-content','hover','working','send'];
const ANIMATIONS = ['auto','static','swing','breathe','bob','wiggle','pulse'];
const clamps = (n, lo, hi, fallback) => Number.isFinite(Number(n)) ? Math.max(lo, Math.min(hi, Number(n))) : fallback;
const enumOf = (v, list, fallback) => list.includes(v) ? v : fallback;

export function normalizeConfig(input = {}) {
  const o = { ...DEFAULT_CONFIG, ...input };
  return {
    enabled: o.enabled !== false,
    charm: Object.prototype.hasOwnProperty.call(CHARMS, o.charm) ? o.charm : DEFAULT_CONFIG.charm,
    corner: enumOf(o.corner, CORNERS, DEFAULT_CONFIG.corner),
    size: clamps(o.size, 32, 160, 80),
    offsetX: clamps(o.offsetX, -100, 100, 0),
    offsetY: clamps(o.offsetY, -100, 100, 0),
    speed: clamps(o.speed, 0.25, 3, 1),
    animation: enumOf(o.animation, ANIMATIONS, 'auto'),
    trigger: enumOf(o.trigger, TRIGGERS, 'always'),
    triggerBehavior: enumOf(o.triggerBehavior, ['animate','show'], 'animate'),
    eventDuration: clamps(o.eventDuration, 250, 8000, 1500),
    typingDuration: clamps(o.typingDuration, 200, 5000, 900),
    mirrorLeft: o.mirrorLeft !== false,
    zIndex: Math.round(clamps(o.zIndex, 0, 99999, 100)),
    respectReducedMotion: o.respectReducedMotion !== false,
  };
}

/** Pure logic, easy to test independently of DOM. */
export function deriveState(config, state, visible = true, reducedMotion = false) {
  const active = config.trigger === 'always' || Boolean({
    focus: state.focused,
    typing: state.typing,
    'has-content': state.hasContent,
    hover: state.hovered,
    working: state.working,
    send: state.sending,
  }[config.trigger]);
  const show = config.enabled && visible && (config.triggerBehavior === 'animate' || active);
  return { active, show, animate: show && active && config.animation !== 'static' && !(reducedMotion && config.respectReducedMotion) };
}

export function resolveAnchor(config) {
  const art = CHARMS[config.charm];
  const left = config.corner.endsWith('left');
  const bottom = config.corner.startsWith('bottom');
  const [x, y] = bottom ? art.bottomAnchor : art.anchor;
  return { left, bottom, x: left && config.mirrorLeft ? 1-x : x, y, mirror: left && config.mirrorLeft };
}

const instances = new WeakMap();

/**
 * @param {HTMLElement} composer real composer container
 * @param {{config?:object, assetUrls?:Record<string,string>, assetBase?:string,
 *          input?:HTMLElement, portal?:HTMLElement, state?:object}} options
 * @returns {{update:Function,setState:Function,notifySend:Function,refresh:Function,getConfig:Function,destroy:Function,element:HTMLElement}}
 */
export function mountCornerCharm(composer, options = {}) {
  if (!composer || composer.nodeType !== 1 || !composer.ownerDocument) throw new TypeError('Expected a mounted composer HTMLElement');
  const old = instances.get(composer);
  if (old) old.destroy();
  const doc = composer.ownerDocument;
  const win = doc.defaultView;
  let config = normalizeConfig(options.config);
  let destroyed = false, raf = 0, typingTimer = 0, sendTimer = 0;
  const ui = { focused:false, hovered:false, typing:false, hasContent:false, working:false, sending:false, ...options.state };
  const root = doc.createElement('div');
  root.className = 'fx-corner-charm';
  root.setAttribute('aria-hidden','true');
  root.setAttribute('role','presentation');
  root.dataset.visible = 'false';
  const motion = doc.createElement('div');
  motion.className = 'fx-corner-charm__motion';
  const img = doc.createElement('img');
  img.alt = '';
  img.draggable = false;
  img.className = 'fx-corner-charm__image';
  const particles = doc.createElement('span');
  particles.className = 'fx-corner-charm__particles';
  for(let i=0;i<4;i++){ const part=doc.createElement('i'); part.style.setProperty('--i',i); particles.append(part); }
  motion.append(img,particles);
  root.append(motion);
  // Portals avoid overflow:hidden/clipping on existing composer ancestors.
  (options.portal || doc.body || doc.documentElement).append(root);

  const assetBase = options.assetBase || new URL('./assets/', import.meta.url).href;
  const urlFor = id => options.assetUrls?.[id] || new URL(CHARMS[id].file, new URL(assetBase, doc.baseURI)).href;
  let lastId = null;
  let imageReady = false;
  // Store listeners for exact cleanup, including when composer is remounted.
  const cleanups = [];
  const listen=(el,name,fn,opts)=>{el.addEventListener(name,fn,opts);cleanups.push(()=>el.removeEventListener(name,fn,opts));};
  const media = typeof win.matchMedia==='function' ? win.matchMedia('(prefers-reduced-motion: reduce)') : null;

  const input = () => options.input || (composer.matches('textarea,input,[contenteditable="true"]') ? composer : composer.querySelector('textarea, input:not([type=hidden]), [contenteditable="true"]'));
  const readInput = () => {
    const el = input();
    if (el) ui.hasContent = String('value' in el ? el.value : el.textContent || '').trim().length > 0;
  };

  function schedule() {
    if (destroyed || raf) return;
    raf = win.requestAnimationFrame(() => { raf=0; position(); });
  }

  function render() {
    if (destroyed) return;
    const def = CHARMS[config.charm], anchor = resolveAnchor(config);
    if (lastId !== config.charm) {
      lastId = config.charm;
      imageReady = false;
      root.dataset.visible = 'false';
      img.src = urlFor(config.charm);
      // A cached image may already be complete.
      if(img.complete && img.naturalWidth) imageReady = true;
    }
    root.dataset.charm = config.charm;
    root.dataset.corner = config.corner;
    root.dataset.animation = config.animation === 'auto' ? def.animation : config.animation;
    root.style.setProperty('--fx-size', config.size+'px');
    root.style.setProperty('--fx-anchor-x', (-anchor.x*100)+'%');
    root.style.setProperty('--fx-anchor-y', (-anchor.y*100)+'%');
    root.style.setProperty('--fx-mirror', anchor.mirror ? '-1' : '1');
    root.style.setProperty('--fx-origin', def.origin);
    root.style.setProperty('--fx-duration', (def.duration/config.speed)+'s');
    root.style.setProperty('--fx-event-ms', (config.eventDuration/config.speed)+'ms');
    root.style.zIndex=String(config.zIndex);
    schedule();
  }

  function position() {
    if (destroyed) return;
    const rect=composer.getBoundingClientRect();
    const style = win.getComputedStyle(composer);
    const onScreen = composer.isConnected && doc.visibilityState !== 'hidden' &&
      rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.bottom > 0 &&
      rect.left < win.innerWidth && rect.top < win.innerHeight &&
      style.visibility !== 'hidden' && style.display !== 'none';
    const state = deriveState(config,ui,onScreen && imageReady,!!media?.matches);
    root.dataset.visible=String(state.show);
    root.dataset.running=String(state.animate);
    root.dataset.active=String(state.active);
    root.dataset.send=String(ui.sending && state.animate);
    if(!state.show) return;
    const a=resolveAnchor(config);
    const left=(a.left?rect.left:rect.right)+config.offsetX;
    const top=(a.bottom?rect.bottom:rect.top)+config.offsetY;
    root.style.left=left+'px';
    root.style.top=top+'px';
  }

  function notifySend() {
    if(destroyed) return;
    ui.sending=true;
    win.clearTimeout(sendTimer);
    sendTimer=win.setTimeout(()=>{ui.sending=false;schedule();},config.eventDuration/config.speed);
    schedule();
  }

  function setState(next={}) {
    if(destroyed) return;
    for(const k of ['focused','hovered','typing','hasContent','working','sending']) if(k in next) ui[k]=Boolean(next[k]);
    schedule();
  }

  function onTyping() {
    readInput();
    ui.typing=true;
    win.clearTimeout(typingTimer);
    typingTimer=win.setTimeout(()=>{ui.typing=false;schedule();},config.typingDuration);
    schedule();
  }

  listen(img,'load',()=>{ imageReady=true; schedule(); });
  listen(img,'error',()=>{ imageReady=false;schedule(); });
  listen(composer,'focusin',()=>{ui.focused=true;schedule();});
  listen(composer,'focusout',()=>{win.queueMicrotask(()=>{ui.focused=composer.contains(doc.activeElement);schedule();});});
  listen(composer,'pointerenter',()=>{ui.hovered=true;schedule();});
  listen(composer,'pointerleave',()=>{ui.hovered=false;schedule();});
  listen(composer,'input',onTyping);
  listen(composer,'compositionupdate',onTyping);
  listen(win,'resize',schedule,{passive:true});
  listen(win,'scroll',schedule,{passive:true,capture:true});
  listen(doc,'visibilitychange',schedule);
  if(media?.addEventListener) listen(media,'change',schedule);
  else if(media?.addListener){media.addListener(schedule);cleanups.push(()=>media.removeListener(schedule));}
  if(win.ResizeObserver){const ro=new win.ResizeObserver(schedule); ro.observe(composer); if(composer.parentElement)ro.observe(composer.parentElement);cleanups.push(()=>ro.disconnect());}
  if(win.IntersectionObserver){const io=new win.IntersectionObserver(schedule);io.observe(composer);cleanups.push(()=>io.disconnect());}
  // ResizeObserver won't catch pure translations; inexpensive fallback catches layout shifts.
  const timer=win.setInterval(()=>{if(doc.visibilityState!=='hidden' && config.enabled) schedule();},250);
  cleanups.push(()=>win.clearInterval(timer));
  ui.focused=composer.contains(doc.activeElement)||ui.focused;
  readInput();
  render();

  const api = {
    element:root,
    update(patch={}){if(destroyed)return;config=normalizeConfig({...config,...patch});render();},
    setState,
    notifySend,
    refresh(){readInput();schedule();},
    getConfig(){return {...config};},
    destroy(){
      if(destroyed)return;
      destroyed=true;
      if(raf)win.cancelAnimationFrame(raf);
      win.clearTimeout(typingTimer);win.clearTimeout(sendTimer);
      for(const dispose of cleanups.splice(0))dispose();
      root.remove();
      if(instances.get(composer)===api)instances.delete(composer);
    },
  };
  instances.set(composer,api);
  return api;
}
