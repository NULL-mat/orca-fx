/* Orca Quiet Background FX — dependency-free, scoped to an existing host. */
(function(global){
  'use strict';
  const script=document.currentScript;
  const baseURL=script?.src ? new URL('.',script.src).href : new URL('.',document.baseURI).href;
  const definitions=[
    ['graphite','墨灰微光','#1d1e20','石墨磨砂、细微颗粒'],
    ['sage','青雾','#182320','灰绿薄雾、边缘柔光'],
    ['moon','深蓝月色','#141b27','深蓝灰、冷色漫射光'],
    ['coffee','暖咖暮光','#221d1b','暖灰棕、纸面细纹'],
    ['ink','留白山水','#202527','低位水墨山岚、大面积留白'],
    ['silk','灰紫轻纱','#221e2a','宽幅丝缎褶皱、低饱和灰紫']
  ];
  const presets=Object.freeze(Object.fromEntries(definitions.map(([id,name,base,description])=>[id,Object.freeze({id,name,base,description,url:new URL('textures/'+id+'.webp',baseURL).href})])));
  const instances=new WeakMap();
  const clamp=(v,d)=>Number.isFinite(Number(v))?Math.max(0,Math.min(1,Number(v))):d;
  function mount(host, options={}){
    if(!(host instanceof HTMLElement))throw new TypeError('host must be HTMLElement');
    if(instances.has(host)){const previous=instances.get(host);previous.update(options);return previous;}
    const original={position:host.style.position,isolation:host.style.isolation};
    const changed={position:getComputedStyle(host).position==='static',isolation:getComputedStyle(host).isolation!=='isolate'};
    if(changed.position)host.style.position='relative';
    if(changed.isolation)host.style.isolation='isolate';
    const layer=document.createElement('div');layer.className='orca-quiet-bg-layer';layer.setAttribute('aria-hidden','true');
    host.prepend(layer);
    let cfg={theme:'sage',mask:.35,texture:1,animated:false,enabled:true,...options},dead=false;
    const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(es=>{layer.dataset.visible=String(es[0]?.isIntersecting??true)}):null;
    observer?.observe(host);
    function apply(){
      const p=presets[cfg.theme];
      layer.hidden=!cfg.enabled||!p;
      if(!p)return;
      const url=cfg.assets?.[p.id]||p.url;
      const t=clamp(cfg.texture,1);
      layer.style.setProperty('--oq-base',p.base);
      layer.style.setProperty('--oq-position',p.id==='ink'?'center bottom':'center');
      // Overlay the base color over the image to fade texture without changing layout.
      const hex=Math.round((1-t)*255).toString(16).padStart(2,'0');
      layer.style.setProperty('--oq-image',`linear-gradient(${p.base}${hex},${p.base}${hex}),url(${JSON.stringify(url)})`);
      layer.style.setProperty('--oq-mask',String(clamp(cfg.mask,.35)));
      layer.style.setProperty('--oq-mask-color',cfg.maskColor||'#111214');
      layer.dataset.motion=String(!!cfg.animated&&!!cfg.enabled);
    }
    const api={update(next={}){if(dead)return;cfg={...cfg,...next};apply();},getConfig(){return {...cfg}},destroy(){if(dead)return;dead=true;observer?.disconnect();layer.remove();if(changed.position&&host.style.position==='relative')host.style.position=original.position;if(changed.isolation&&host.style.isolation==='isolate')host.style.isolation=original.isolation;instances.delete(host);}};
    instances.set(host,api);apply();return api;
  }
  global.OrcaQuietBG=Object.freeze({presets,mount});
})(window);
