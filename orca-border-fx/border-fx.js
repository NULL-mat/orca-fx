/* Orca Border FX — dependency-free Canvas 2D renderer. All distances in CSS px. */
(function(global){
  'use strict';
  const TAU=Math.PI*2, clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)), mod=(x,n=1)=>((x%n)+n)%n;
  const PALETTES={rainbow:['#ed58c7','#f79572','#e8d95c','#63e4ab','#55cde9','#8771f3','#ed58c7'],aurora:['#836afa','#54d9f2','#69e8b1','#836afa'],ocean:['#4565ef','#54c7fa','#a6f0fa','#4565ef'],sunset:['#dd5899','#f28b69','#f6d386','#dd5899'],mono:['#90d8ed','#90d8ed']};
  const SHAPES={wide:{width:3.2,length:.36,count:1},thin:{width:1.9,length:.32,count:1},short:{width:2,length:.15,count:1},multi:{width:1.9,length:.19,count:3}};
  const DEFAULT={style:'smooth',motion:'rotate',shape:'thin',palette:'rainbow',period:4.6,intensity:.82,glow:.75,density:.75,pixelSize:2.1,radius:null,active:true,animated:true,fadeMs:350};
  const STYLES=['smooth','glow','particle','pixel','mixed'], MOTIONS=['rotate','pingpong','pulse','wave','flicker','static'];
  function parseHex(h){if(!/^#[0-9a-f]{6}$/i.test(h))return [144,216,237];return [1,3,5].map(i=>parseInt(h.slice(i,i+2),16));}
  function paletteLUT(p){const a=(Array.isArray(p)&&p.length>=2?p:PALETTES[p]||PALETTES.rainbow).map(parseHex);return Array.from({length:360},(_,i)=>{const q=i/360*(a.length-1),j=Math.floor(q),f=q-j;return a[j].map((v,k)=>Math.round(v+(a[j+1][k]-v)*f));});}
  function rgb(c,a){return `rgba(${c[0]},${c[1]},${c[2]},${clamp(a).toFixed(3)})`;}
  function hash(n){const v=Math.sin(n*127.1+311.7)*43758.5453;return v-Math.floor(v);}
  function smooth(a,b,x){const t=clamp((x-a)/(b-a));return t*t*(3-2*t);}
  // Exact arc-length parameterization: 4 straight runs + 4 quarter circles.
  // Tangent / outward normal stay continuous at rounded corners.
  function roundedPath(w,h,r){r=clamp(r,0,Math.min(w,h)/2);const a=w-2*r,b=h-2*r,q=r*Math.PI/2,L=2*a+2*b+4*q;
    const parts=[
      [a,s=>[r+s,0,0,-1]], [q,s=>arc(w-r,r,-Math.PI/2,s)],
      [b,s=>[w,r+s,1,0]], [q,s=>arc(w-r,h-r,0,s)],
      [a,s=>[w-r-s,h,0,1]], [q,s=>arc(r,h-r,Math.PI/2,s)],
      [b,s=>[0,h-r-s,-1,0]], [q,s=>arc(r,r,Math.PI,s)]
    ];
    function arc(cx,cy,start,s){const t=start+s/r;return [cx+r*Math.cos(t),cy+r*Math.sin(t),Math.cos(t),Math.sin(t)];}
    return {L,at(s){s=mod(s,L);for(const [len,fn] of parts){if(s<len)return fn(s);s-=len;}return [r,0,0,-1];}};
  }
  function motionAt(t,m,period){const p=t/period;switch(m){case 'pingpong':return {phase:.5-.5*Math.cos(TAU*p),amp:1};case 'pulse':return {phase:.17,amp:.34+.66*(.5+.5*Math.sin(TAU*p))};case 'wave':return {phase:mod(p),amp:1};case 'flicker':return {phase:.17,amp:.65+.35*hash(Math.floor(t*9))};case 'static':return {phase:.17,amp:1};default:return {phase:mod(p),amp:1};}}
  function envelope(u,phase,shape,motion){let max=0;const count=motion==='wave'?Math.max(2,shape.count):shape.count;
    for(let i=0;i<count;i++){let d=mod(u-phase-i/count+.5)-.5; // asymmetric head/tail
      let v=d<0?Math.exp(-Math.pow(d/(shape.length*.58),2.0)):Math.exp(-Math.pow(d/(shape.length*.24),2.0));
      if(motion==='wave')v*=.82+.18*Math.cos(TAU*(u*3-phase));max=Math.max(max,v);
    }return max;
  }
  // One scheduler for all mounted targets, no component state updates per frame.
  const instances=new Set();let raf=0;
  function tick(ms){raf=0;for(const item of instances)item.frame(ms);if(instances.size)raf=requestAnimationFrame(tick);}
  function start(){if(!raf)raf=requestAnimationFrame(tick);}
  function mount(root,initial={}){
    if(!(root instanceof Element))throw new TypeError('root must be an Element');
    const oldPosition=root.style.position, changed=getComputedStyle(root).position==='static';if(changed)root.style.position='relative';
    const c=document.createElement('canvas');c.className='orca-border-fx-layer';c.setAttribute('aria-hidden','true');Object.assign(c.style,{position:'absolute',pointerEvents:'none',inset:'-24px',width:'calc(100% + 48px)',height:'calc(100% + 48px)',zIndex:'2',borderRadius:'0',display:'block',maxWidth:'none',maxHeight:'none'});root.append(c);
    const ctx=c.getContext('2d',{alpha:true});const glowCanvas=document.createElement('canvas'),gc=glowCanvas.getContext('2d');if(!ctx){c.remove();if(changed)root.style.position=oldPosition;throw new Error('Canvas 2D unavailable');}
    let o={...DEFAULT,...initial}, lut=paletteLUT(o.palette),path,segments=[],w=0,h=0,dpr=1,visible=true,dirty=true,dead=false,t=0,last=null,alpha=o.active?1:0,oneShot=null,configVersion=0,drawVersion=-1;
    const pad=24, reduce=global.matchMedia('(prefers-reduced-motion: reduce)');
    function measure(){const cw=root.clientWidth,ch=root.clientHeight;if(!cw||!ch)return;const nextDpr=Math.min(2,global.devicePixelRatio||1);if(cw===w&&ch===h&&nextDpr===dpr&&path&&drawVersion===configVersion)return;
      w=cw;h=ch;dpr=nextDpr;c.width=Math.round((w+pad*2)*dpr);c.height=Math.round((h+pad*2)*dpr);ctx.setTransform(dpr,0,0,dpr,pad*dpr,pad*dpr);glowCanvas.width=c.width;glowCanvas.height=c.height;gc.setTransform(dpr,0,0,dpr,pad*dpr,pad*dpr);
      const css=parseFloat(getComputedStyle(root).borderTopLeftRadius);path=roundedPath(w,h,o.radius==null?(Number.isFinite(css)?css:16):o.radius);const n=Math.max(32,Math.ceil(path.L/2.1));segments=Array.from({length:n},(_,i)=>({u:(i+.5)/n,p:path.at(path.L*i/n),q:path.at(path.L*(i+1)/n)}));drawVersion=configVersion;dirty=true;
    }
    const ro=new ResizeObserver(()=>{dirty=true;measure();});ro.observe(root);
    const io=new IntersectionObserver(e=>{visible=e[0].isIntersecting;last=null;dirty=true;});io.observe(root);
    const onReduce=()=>{dirty=true;};reduce.addEventListener?.('change',onReduce);
    function draw(ms){measure();if(!path)return;ctx.clearRect(-pad,-pad,w+2*pad,h+2*pad);if(alpha<=.001)return;
      const strength=clamp(Number(o.intensity)||0)*alpha, shape=oneShot!==null?{...(SHAPES[o.shape]||SHAPES.thin),count:1}:SHAPES[o.shape]||SHAPES.thin, m=oneShot!==null?'rotate':MOTIONS.includes(o.motion)?o.motion:'rotate', state=motionAt(t,m,Math.max(.6,Number(o.period)||4.6));
      if(oneShot!==null){const f=clamp((ms-oneShot)/1000/1.4);state.phase=f;state.amp=1;}
      const style=STYLES.includes(o.style)?o.style:'smooth';const colorAt=u=>lut[Math.floor(mod(u)*360)%360];
      // Static faint skeleton makes the contour readable without a full-bright ring.
      ctx.globalCompositeOperation='source-over';ctx.lineCap='round';ctx.lineJoin='round';
      function strokeLayer(width,base,peak,target=ctx){target.lineCap='round';target.lineJoin='round';target.lineWidth=width;for(const s of segments){const e=envelope(s.u,state.phase,shape,m)*state.amp;const a=(base+peak*e)*strength;if(a<.008)continue;const col=colorAt(s.u);target.strokeStyle=rgb(col,a);target.beginPath();target.moveTo(s.p[0],s.p[1]);target.lineTo(s.q[0],s.q[1]);target.stroke();}}
      // Render one coloured glow source, blur it in two passes. No additive blending.
      if(style==='glow'||style==='mixed'||style==='smooth'){
        const g=clamp(Number(o.glow)||0)*(style==='mixed'?.64:style==='smooth'?.16:1);
        gc.clearRect(-pad,-pad,w+2*pad,h+2*pad);
        strokeLayer(shape.width+4,.12,.88,gc);
        ctx.save();ctx.globalAlpha=g*.90;ctx.filter='blur(7px)';ctx.drawImage(glowCanvas,-pad,-pad,w+2*pad,h+2*pad);
        ctx.globalAlpha=g*.86;ctx.filter='blur(2.5px)';ctx.drawImage(glowCanvas,-pad,-pad,w+2*pad,h+2*pad);ctx.restore();
      }
      if(style==='smooth'||style==='glow'||style==='mixed')strokeLayer(shape.width,.34,.66);
      else strokeLayer(Math.min(1.2,shape.width),.15,style==='particle'?.42:.26);
      if(style==='particle'||style==='mixed'){
        // Stable particle IDs, continuous tangential motion and independent lifetime.
        const dens=clamp(Number(o.density)||0)*(style==='mixed'?.60:1), count=Math.floor(path.L*.45*dens);
        for(let i=0;i<count;i++){const seed=i+71,life=mod(t*(.28+.34*hash(seed+12))+hash(seed+7));const u=mod(hash(seed)*.997+t*(.015+.02*hash(seed+21)));const e=envelope(u,state.phase,shape,m);const [x,y,nx,ny]=path.at(u*path.L);const off=(hash(seed+2)-.22)*(2+6*life),r=.50+hash(seed+6)*1.10;const a=Math.sin(Math.PI*life)*(.15+.85*e)*strength*state.amp; if(a<.035)continue;const col=colorAt(u);ctx.fillStyle=rgb(col,a*.22);ctx.beginPath();ctx.arc(x+nx*off,y+ny*off,r+1.8,0,TAU);ctx.fill();ctx.fillStyle=rgb(col,a);ctx.beginPath();ctx.arc(x+nx*off,y+ny*off,r,0,TAU);ctx.fill();}
      }
      if(style==='pixel'||style==='mixed'){
        // Grid-aligned squares, fixed spacing, no blur on pixel core, capped alpha.
        const size=clamp(Number(o.pixelSize)||1.6,1,2.6), step=size+.75, n=Math.max(1,Math.floor(path.L/step));const den=clamp(Number(o.density)||0);const rows=shape.width>2?4:3;const factor=style==='mixed'?.95:1;
        const used=new Set();
        for(let i=0;i<n;i++){const u=i/n,e=envelope(u,state.phase,shape,m)*state.amp;const p=path.at(u*path.L);for(let j=0;j<rows;j++){const off=(j-.80)*step;const gx=Math.round((p[0]+p[2]*off)/step),gy=Math.round((p[1]+p[3]*off)/step);const key=gx+','+gy;if(used.has(key))continue;used.add(key);const rand=hash(i*11+j*47+3);const tw=.69+.31*Math.sin(t*4.1+rand*TAU);const cluster=.55+.45*Math.sin(u*TAU*11+t*1.4);const chance=Math.min(1,den*(.16+1.12*e)*(.72+.55*cluster)*(j===0?1:j===1?1:.77));if(rand>chance)continue;const a=(.10+1.0*e)*(.83+.17*tw)*strength*factor*(j===0?1:j===1?1:.84);if(a<.045)continue;ctx.fillStyle=rgb(colorAt(u),Math.min(.94,a));ctx.fillRect(gx*step-size/2,gy*step-size/2,size,size);}}
      }
    }
    function frame(ms){if(dead)return;if(!visible||document.hidden){last=null;return;}const dt=last===null?0:Math.min(50,ms-last);last=ms;const running=o.animated&&!reduce.matches;const goal=(o.active||oneShot!==null)?1:0;let previous=alpha;const k=o.fadeMs<=0?1:clamp(dt/o.fadeMs);alpha+= (goal-alpha)*Math.min(1,k*4);if(Math.abs(goal-alpha)<.005)alpha=goal;
      if(running&&o.motion!=='static')t+=dt/1000;if(oneShot!==null&&ms-oneShot>=1400){oneShot=null;dirty=true;}
      if(dirty||previous!==alpha||(running&&alpha>0&&o.motion!=='static')||oneShot!==null){draw(ms);dirty=false;}
    }
    const item={frame};instances.add(item);measure();start();
    return {update(next={}){if(dead)return;const prevPalette=o.palette,prevRadius=o.radius;o={...o,...next};if(o.palette!==prevPalette)lut=paletteLUT(o.palette);if(o.radius!==prevRadius)configVersion++;dirty=true;},setActive(active){this.update({active:!!active});},playOnce(){if(dead)return;if(reduce.matches){dirty=true;return;}oneShot=performance.now();dirty=true;},destroy(){if(dead)return;dead=true;instances.delete(item);ro.disconnect();io.disconnect();reduce.removeEventListener?.('change',onReduce);c.remove();if(changed)root.style.position=oldPosition;if(!instances.size&&raf){cancelAnimationFrame(raf);raf=0;}},canvas:c};
  }
  global.OrcaBorderFX={mount,STYLES,MOTIONS,SHAPES,PALETTES};
})(window);
