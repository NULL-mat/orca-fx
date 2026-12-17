/* Orca Advanced Bubble FX — dependency-free DOM adapter. */
(function(global){'use strict';
const presets=global.OrcaAdvancedBubblePresets, assets=global.OrcaAdvancedBubbleAssets;
if(!presets||!assets)throw Error('Load advanced-art.js first');
const defaults={skin:'whale',opacity:.9,intensity:.85,glow:.65,animated:true,speed:1,border:true,theme:'auto',overflow:false};
const instances=new WeakMap(); const clamp=(n,a,b,f)=>Number.isFinite(+n)?Math.max(a,Math.min(b,+n)):f;
function mount(root,initial={}){
 if(!(root instanceof HTMLElement))throw TypeError('Expected user bubble element');
 if(instances.has(root)){const api=instances.get(root);api.update(initial);return api;}
 const oldPos=root.style.position, ownPos=getComputedStyle(root).position==='static';if(ownPos)root.style.position='relative';
 const attrs=['data-oab','data-oab-theme','data-oab-motion','data-oab-visible','data-oab-border','data-oab-overflow','data-oab-skin'];
 const previous=Object.fromEntries(attrs.map(a=>[a,root.getAttribute(a)]));
 const art=document.createElement('span');art.className='oab-art';art.setAttribute('aria-hidden','true');
 const surface=document.createElement('span');surface.className='oab-surface';
 const motif=document.createElement('span');motif.className='oab-motif';
 art.append(surface,motif);root.prepend(art);root.setAttribute('data-oab','');
 let cfg={...defaults},dead=false;
 const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(([e])=>root.setAttribute('data-oab-visible',String(e.isIntersecting))):null;observer?.observe(root);
 function update(patch={}){
  if(dead)return;cfg={...cfg,...patch};const p=presets[cfg.skin]||presets.whale;cfg.skin=p.id;
  const rgb=getComputedStyle(root).color.match(/[\d.]+/g)||[230,230,230];const light=cfg.theme==='light'||(cfg.theme==='auto'&&.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]<135);
  const edge=typeof cfg.color==='string'&&/^#[0-9a-f]{6}$/i.test(cfg.color)?cfg.color:p.edge;
  for(const [k,v] of Object.entries({'base':p.base,'edge':edge,'opacity':clamp(cfg.opacity,0,1,.9),'intensity':clamp(cfg.intensity,0,1,.85),'glow':clamp(cfg.glow,0,1,.65),'duration':`${12/clamp(cfg.speed,.1,4,1)}s`,'image':`url("${assets[p.id]}")`}))art.style.setProperty('--oab-'+k,v);
  root.setAttribute('data-oab-theme',light?'light':'dark');root.setAttribute('data-oab-skin',p.id);root.setAttribute('data-oab-motion',String(!!cfg.animated));root.setAttribute('data-oab-border',String(!!cfg.border));root.setAttribute('data-oab-overflow',String(!!cfg.overflow));
 }
 function destroy(){if(dead)return;dead=true;observer?.disconnect();art.remove();for(const a of attrs){if(previous[a]===null)root.removeAttribute(a);else root.setAttribute(a,previous[a]);}if(ownPos&&root.style.position==='relative')root.style.position=oldPos;instances.delete(root);}
 const api={update,destroy,getConfig:()=>({...cfg})};instances.set(root,api);update(initial);return api;
}
global.OrcaAdvancedBubbleFX={mount,presets,defaults};
})(window);
