/* Orca Ambient FX — Canvas 2D, dependency-free. MIT-style integration sample. */
(function(global){
'use strict';
const TAU=Math.PI*2, clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), rnd=(a,b)=>a+Math.random()*(b-a), mix=(a,b,t)=>a+(b-a)*t;
const presets={
 snow:{name:'冰霜飘雪',group:'自然',color:'#c8e7ff',dir:1,n:42,size:1.7,speed:22,collision:'deposit'},
 sakura:{name:'樱花飘落',group:'自然',color:'#f7a8c8',dir:1,n:24,size:3.7,speed:25,collision:'deposit'},
 fireflies:{name:'流萤微光',group:'自然',color:'#ddf48b',dir:0,n:22,size:1.5,speed:12},
 rain:{name:'雨落凝珠',group:'自然',color:'#9bdcff',dir:1,n:42,size:1.3,speed:112,collision:'splash'},
 autumn:{name:'秋叶随风',group:'自然',color:'#edaa62',dir:1,n:18,size:4.3,speed:23,collision:'deposit'},
 butterfly:{name:'幻蝶',group:'自然',color:'#bca4ff',dir:0,n:8,size:5.1,speed:12},
 stardust:{name:'星际尘埃',group:'能量',color:'#b7b9ff',dir:-1,n:49,size:1.15,speed:18},
 embers:{name:'熔火余烬',group:'能量',color:'#ff9947',dir:-1,n:43,size:1.55,speed:37},
 aurora:{name:'极光光幕',group:'能量',color:'#56efcf',dir:-1,n:10,size:1,speed:13,field:true},
 plasma:{name:'等离子电弧',group:'能量',color:'#9fc1ff',dir:-1,n:10,size:1,speed:25,field:true},
 meteor:{name:'流星穿梭',group:'能量',color:'#c9dcff',dir:1,n:9,size:1.2,speed:95},
 pixel:{name:'像素消散',group:'科技',color:'#a685ff',dir:-1,n:45,size:1.8,speed:24},
 digital:{name:'数字雨',group:'科技',color:'#62dcae',dir:1,n:22,size:1.3,speed:34},
 magnetic:{name:'磁场引力',group:'科技',color:'#91acff',dir:0,n:54,size:1.1,speed:18,field:true},
 shards:{name:'全息碎片',group:'科技',color:'#a3dcff',dir:-1,n:18,size:3.7,speed:17},
 mist:{name:'云雾升腾',group:'流体',color:'#a4bad8',dir:-1,n:23,size:13,speed:10},
 bubbles:{name:'幻彩气泡',group:'流体',color:'#a3e5ef',dir:-1,n:17,size:4.5,speed:17},
 mercury:{name:'液态金属微滴',group:'流体',color:'#c8cddd',dir:0,n:18,size:3.3,speed:11}
};
const defaults={effect:'snow',position:'top',density:1,size:1,speed:1,opacity:.85,wind:0,accumulation:.65,interaction:true,active:true,animated:true,color:null,extent:108,trigger:'always',fps:45};
const rgba=(hex,a)=>{let h=hex.replace('#','');if(h.length===3)h=h.split('').map(v=>v+v).join('');if(!/^[0-9a-f]{6}$/i.test(h))h='c8d8ff';return `rgba(${parseInt(h.slice(0,2),16)},${parseInt(h.slice(2,4),16)},${parseInt(h.slice(4,6),16)},${clamp(a,0,1)})`};
let instances=new Set(), raf=0;
function tick(t){raf=0;for(const x of instances)x.frame(t);if(instances.size)raf=requestAnimationFrame(tick)}
function start(){if(!raf&&instances.size)raf=requestAnimationFrame(tick)}
function mount(root,options={}){
 if(!(root instanceof HTMLElement))throw new TypeError('mount requires HTMLElement');
 let o={...defaults,...options}, canvas=document.createElement('canvas'),g=canvas.getContext('2d');if(!g)throw Error('Canvas 2D unavailable');
 canvas.setAttribute('aria-hidden','true');canvas.dataset.orcaAmbient='';Object.assign(canvas.style,{position:'fixed',pointerEvents:'none',zIndex:'100',display:'none'});document.body.append(canvas);
 let W=0,H=0,pad=0,rx=0,ry=0,edgeW=0,edgeH=0,particles=[],deposits=[],ripples=[],bursts=[],last=0,paintTime=0,t=0,fade=0,visible=true,destroyed=false,focused=root.contains(document.activeElement),inputUntil=0,working=false,mouse={x:-1e6,y:-1e6},caret=null,needs=true,geometry='';
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const pick=()=>presets[o.effect]||presets.snow;
 const color=()=>o.color||pick().color;
 function side(){return o.position==='around'?['top','bottom','left','right'][Math.floor(Math.random()*4)]:o.position;}
 function basis(s,u,z){switch(s){case 'bottom':return [rx+u*edgeW,ry+edgeH+z,0,1];case 'left':return [rx-z,ry+u*edgeH,-1,0];case 'right':return [rx+edgeW+z,ry+u*edgeH,1,0];default:return [rx+u*edgeW,ry-z,0,-1]}}
 function particle(initial=false){const p=pick(),s=side(),dir=p.dir,dist=pad-8;return {s,u:rnd(.035,.965),z:initial?rnd(4,dist):dir>0?dist:dir<0?rnd(2,6):rnd(9,dist),r:rnd(.55,1.45)*p.size,phase:rnd(0,TAU),spin:rnd(-1.4,1.4),v:rnd(.55,1.35),age:initial?rnd(0,2):0,life:rnd(4,10),a:rnd(.45,1),h:rnd(0,1),dx:0,dy:0};}
 function reset(){particles=[];deposits=[];ripples=[];bursts=[];needs=true;}
 function layout(){const b=root.getBoundingClientRect();if(!b.width||!b.height||b.bottom<0||b.top>innerHeight||b.right<0||b.left>innerWidth)return false;pad=clamp(+o.extent||108,30,220);let l=Math.floor(b.left-pad),top=Math.floor(b.top-pad),w=Math.ceil(b.width+2*pad),h=Math.ceil(b.height+2*pad),d=Math.min(devicePixelRatio||1,2);let key=[l,top,w,h,d].join(',');if(geometry!==key){geometry=key;W=w;H=h;rx=b.left-l;ry=b.top-top;edgeW=b.width;edgeH=b.height;canvas.style.left=l+'px';canvas.style.top=top+'px';canvas.style.width=w+'px';canvas.style.height=h+'px';if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)}g.setTransform(d,0,0,d,0,0);needs=true;}return true;}
 function allowed(now){return o.active&&(o.trigger==='focus'?focused:o.trigger==='typing'?now<inputUntil:o.trigger==='working'?working:true)}
 function point(p){let u=clamp(p.u,0,1),z=p.z;let [x,y,nx,ny]=basis(p.s,u,z);let drift=Math.sin(t*1.15+p.phase)*4;return [x+ny*drift+p.dx,y-nx*drift+p.dy,nx,ny]}
 function collide(p){const kind=pick().collision;if(!kind)return;if(kind==='deposit'&&Math.random()<o.accumulation){deposits.push({s:p.s,u:p.u,r:p.r,phase:p.phase,age:0,life:rnd(3,9)});if(deposits.length>100)deposits.shift()}if(kind==='splash'){ripples.push({s:p.s,u:p.u,age:0});for(let i=0;i<3;i++)bursts.push({s:p.s,u:p.u,z:0,vx:rnd(-16,16),vz:rnd(12,35),age:0,life:rnd(.3,.65),r:rnd(.5,1.1)})}}
 function update(dt){let pr=pick(),n=Math.round(clamp(o.density,0,2.5)*pr.n);while(particles.length<n)particles.push(particle(true));if(particles.length>n)particles.length=n;
  particles.forEach((p,i)=>{p.age+=dt;let v=pr.speed*p.v*o.speed;p.u+=(o.wind*12+(o.effect==='meteor'?55:0)+Math.sin(t*.8+p.phase)*3)*dt/(p.s==='left'||p.s==='right'?edgeH:edgeW);if(pr.dir!==0)p.z-=pr.dir*v*dt;else p.z+=Math.sin(t*.65+p.phase)*v*dt*.5;
   const [x,y]=point(p),mx=(o.effect==='magnetic'&&caret)?caret.x:mouse.x,my=(o.effect==='magnetic'&&caret)?caret.y:mouse.y;const dx=x-mx,dy=y-my,dist=Math.hypot(dx,dy);if(o.interaction&&dist<75&&dist>1){let sign=o.effect==='magnetic'?-1:1;let force=sign*(1-dist/75)*85;p.dx+=dx/dist*force*dt;p.dy+=dy/dist*force*dt}p.dx*=Math.exp(-dt*2.8);p.dy*=Math.exp(-dt*2.8);
   if(pr.dir>0&&p.z<=1){collide(p);particles[i]=particle()}else if(p.z>pad-4||p.z<0||p.u<0||p.u>1||p.age>p.life)particles[i]=particle();
  });
  deposits=deposits.filter(p=>(p.age+=dt)<p.life);ripples=ripples.filter(p=>(p.age+=dt)<.65);bursts=bursts.filter(p=>{p.age+=dt;p.u+=p.vx*dt/edgeW;p.z+=p.vz*dt;p.vz-=85*dt;return p.age<p.life&&p.z>=0});
 }
 function halo(x,y,r,c,a){if(r<=0)return;let grad=g.createRadialGradient(x,y,0,x,y,r);grad.addColorStop(0,rgba(c,a));grad.addColorStop(.28,rgba(c,a*.46));grad.addColorStop(1,rgba(c,0));g.fillStyle=grad;g.fillRect(x-r,y-r,2*r,2*r)}
 function dot(x,y,r,c,a){g.fillStyle=rgba(c,a);g.beginPath();g.arc(x,y,Math.max(.15,r),0,TAU);g.fill()}
 function line(x1,y1,x2,y2,c,a,w=1){g.strokeStyle=rgba(c,a);g.lineWidth=w;g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.stroke()}
 function drawParticle(p,i){let [x,y,nx,ny]=point(p),r=Math.max(.4,p.r*o.size),a=p.a*fade*o.opacity*Math.min(1,p.age*2,Math.max(0,(p.life-p.age)*2));let c=color(),effect=o.effect;g.save();g.translate(x,y);g.lineCap='round';
  switch(effect){
  case 'snow':{let tw=.55+.45*Math.sin(t*1.6+p.phase)**2;halo(0,0,r*3,c,a*.16);dot(0,0,r*.65,c,a*tw);if(r>1.8){g.rotate(p.phase+t*.15);for(let k=0;k<6;k++){let z=k*TAU/6;line(0,0,Math.cos(z)*r*1.5,Math.sin(z)*r*1.5,c,a*.8,.55)}}break;}
  case 'sakura':case 'autumn':{g.rotate(p.phase+t*p.spin*.45);g.scale(.5+.5*Math.abs(Math.cos(t*1.5+p.phase)),1);let cc=effect==='autumn'?(p.h>.55?'#e9a048':'#bf613b'):c;let gr=g.createLinearGradient(-r,-r,r,r);gr.addColorStop(0,rgba(effect==='autumn'?'#ffdc88':'#fff0f5',a));gr.addColorStop(.55,rgba(cc,a));gr.addColorStop(1,rgba(effect==='autumn'?'#93512c':'#b75a91',a*.8));g.fillStyle=gr;g.beginPath();if(effect==='sakura'){g.moveTo(0,r*1.5);g.bezierCurveTo(-r*1.6,.1,-r*1.2,-r*1.45,-r*.23,-r);g.lineTo(0,-r*.68);g.lineTo(r*.3,-r*1.2);g.bezierCurveTo(r*1.6,-r,r*1.3,.1,0,r*1.5)}else{g.moveTo(0,-r*1.5);for(let k=0;k<9;k++){let yy=-r*1.2+k*r*.3;g.lineTo((k%2?.65:1.1)*r*Math.sin((k+1)/10*Math.PI),yy)}g.lineTo(0,r*1.55);for(let k=8;k>=0;k--)g.lineTo(-(k%2?.65:1.1)*r*Math.sin((k+1)/10*Math.PI),-r*1.2+k*r*.3)}g.closePath();g.fill();line(0,-r*.6,0,r*1.25,'#fff0df',a*.35,.5);break;}
  case 'rain':case 'meteor':{let len=effect==='rain'?r*9:r*19,dx=effect==='meteor'?-len*.65:-o.wind*.9,dy=ny*len;let gr=g.createLinearGradient(0,0,dx,dy||-len);gr.addColorStop(0,rgba(c,a));gr.addColorStop(1,rgba(c,0));g.strokeStyle=gr;g.lineWidth=r*.75;g.beginPath();g.moveTo(0,0);g.lineTo(dx,dy||-len);g.stroke();if(effect==='meteor'){halo(0,0,r*5,c,a*.4);dot(0,0,r*.8,'#eef4ff',a)}break;}
  case 'fireflies':case 'stardust':case 'embers':case 'magnetic':{let pulse=.35+.65*Math.pow(.5+.5*Math.sin(t*(effect==='fireflies'?1.6:3)+p.phase),2);if(effect==='embers'){c=p.age>2.5?'#ed693d':c;line(0,0,-nx*r*4,-ny*r*4,c,a*.22,r*.65)}halo(0,0,r*(effect==='fireflies'?8:4.5),c,a*pulse*.5);dot(0,0,r*.65,c,a*pulse);if(effect==='stardust'&&p.h>.94){line(-r*2,0,r*2,0,c,a*.7,.6);line(0,-r*2,0,r*2,c,a*.7,.6)}break;}
  case 'butterfly':{g.rotate(Math.sin(t+p.phase)*.5);let flap=.2+.8*Math.abs(Math.sin(t*5+p.phase));for(let s of [-1,1]){g.save();g.scale(s*flap,1);let gr=g.createLinearGradient(0,0,r*1.7,-r);gr.addColorStop(0,rgba('#e0d4ff',a*.9));gr.addColorStop(1,rgba(c,a*.32));g.fillStyle=gr;g.beginPath();g.moveTo(0,0);g.bezierCurveTo(r*.8,-r*2,r*2.6,-r*1.5,r*1.6,0);g.bezierCurveTo(r*2,r*1.6,r*.4,r*1.6,0,0);g.fill();g.strokeStyle=rgba(c,a*.8);g.lineWidth=.5;g.stroke();g.restore()}line(0,-r*.7,0,r*.7,'#e5ddff',a,.8);break;}
  case 'pixel':{let s=Math.max(1,Math.round(r));let flick=.35+.65*Math.abs(Math.sin(t*2+p.phase));halo(0,0,r*3,c,a*.12);g.fillStyle=rgba(c,a*flick);g.fillRect(Math.round(-s/2),Math.round(-s/2),s,s);break;}
  case 'digital':{g.font=`${Math.max(8,r*5)}px monospace`;g.fillStyle=rgba(c,a);for(let k=0;k<3;k++){g.globalAlpha=1-k*.28;g.fillText((i+k+Math.floor(t*2+p.phase))%2?'1':'0',0,ny*k*9)}break;}
  case 'shards':{g.rotate(p.phase+t*p.spin*.6);g.beginPath();g.moveTo(0,-r*1.4);g.lineTo(r*.9,r*.6);g.lineTo(-r*.8,r);g.closePath();let gr=g.createLinearGradient(-r,0,r,0);gr.addColorStop(0,rgba('#b2a0ff',a*.2));gr.addColorStop(.6,rgba(c,a*.55));gr.addColorStop(1,rgba('#f4fbff',a*.8));g.fillStyle=gr;g.fill();g.strokeStyle=rgba(c,a*.6);g.lineWidth=.55;g.stroke();line(0,-r*1.4,0,r*.25,'#e9faff',a*.5,.5);break;}
  case 'mist':{g.scale(1.8,.75);halo(0,0,r*(1+p.age*.17),c,a*.14);break;}
  case 'bubbles':case 'mercury':{let metal=effect==='mercury';let gr=g.createRadialGradient(-r*.35,-r*.5,r*.08,0,0,r);if(metal){gr.addColorStop(0,'#ffffff');gr.addColorStop(.27,'#9ca7bc');gr.addColorStop(.48,'#202936');gr.addColorStop(.78,'#596677');gr.addColorStop(.94,'#e6efff');gr.addColorStop(1,'#667589')}else{gr.addColorStop(0,rgba(c,.01));gr.addColorStop(.75,rgba(c,.02));gr.addColorStop(.94,rgba('#b6a4ff',.36));gr.addColorStop(1,rgba(c,.78))}g.globalAlpha=a;g.fillStyle=gr;g.beginPath();g.arc(0,0,r,0,TAU);g.fill();g.strokeStyle=rgba('#ffffff',.65);g.lineWidth=.55;g.beginPath();g.arc(0,0,r*.8,3.6,4.8);g.stroke();if(!metal){g.strokeStyle=rgba('#f4a4d9',.5);g.beginPath();g.arc(0,0,r*.94,.3,1.6);g.stroke()}break;}
  }
  g.restore();}
 function drawFields(){let a=fade*o.opacity,c=color();if(o.effect==='aurora'){
  const sides=o.position==='around'?['top','bottom']: [o.position];for(const s of sides){for(let j=0;j<4;j++){let cc=j%2?'#8a83ff':c;for(let band=0;band<13;band++){g.beginPath();for(let i=0;i<=90;i++){let u=i/90,env=Math.sin(u*Math.PI)**.7,z=8+env*(22+j*10+Math.sin(u*8+t*.45+j)*14+Math.sin(u*15-t*.3)*4)+band*2.0;let [x,y]=basis(s,u,z*o.size);i?g.lineTo(x,y):g.moveTo(x,y)}g.strokeStyle=rgba(cc,a*(.018+.025*Math.sin(band/13*Math.PI))*o.density);g.lineWidth=3.3;g.stroke()}}}
 }else if(o.effect==='plasma'){
   const s=sideStable(),bucket=Math.floor(t*4),phase=t*4-bucket;if(phase>.58)return;let seed=Math.sin(bucket*78.3)*43758.5;seed-=Math.floor(seed);let u=.12+seed*.76,alpha=Math.sin(phase/.58*Math.PI)*a;g.save();let [x,y,nx,ny]=basis(s,u,1);g.translate(x,y);g.rotate(Math.atan2(ny,nx)-Math.PI/2);let pts=[[0,0]];for(let i=1;i<=7;i++)pts.push([Math.sin(i*8.2+bucket)*5*i/7,i*4*o.size]);for(let k=0;k<2;k++){g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.strokeStyle=rgba(c,alpha*(k?.9:.13));g.lineWidth=k?.85:5;g.stroke()}let [bx,by]=pts[3];line(bx,by,bx+9,by+7,c,alpha*.6,.65);g.restore();halo(x,y,9,c,alpha*.22);
 }else if(o.effect==='magnetic'){
   const s=sideStable();for(let j=0;j<4;j++){g.beginPath();for(let i=0;i<=72;i++){let u=i/72,z=6+Math.sin(Math.PI*u)*(20+j*11+Math.sin(t*.5+u*5)*4);let [x,y]=basis(s,u,z*o.size);i?g.lineTo(x,y):g.moveTo(x,y)}g.strokeStyle=rgba(c,a*.12);g.lineWidth=.55;g.stroke()}
 }}
 function sideStable(){return o.position==='around'?'top':o.position}
 function surface(){const c=color(),a=fade*o.opacity; if(o.effect==='snow'){
  for(const s of o.position==='around'?['top','bottom','left','right']:[o.position]){g.beginPath();for(let i=0;i<=160;i++){let u=i/160,z=(1.1+.38*Math.sin(i*.47)+.25*Math.sin(i*1.7))*o.accumulation*o.size*Math.sin(u*Math.PI)**.25;let [x,y]=basis(s,u,z);i?g.lineTo(x,y):g.moveTo(x,y)}g.strokeStyle=rgba(c,a*.45);g.lineWidth=1.2+o.accumulation;g.stroke();}
 }
 deposits.forEach(p=>{let [x,y]=basis(p.s,p.u,1.5),f=a*Math.min(1,(p.life-p.age)/2);if(o.effect==='snow'){halo(x,y,p.r*2,c,f*.14);dot(x,y,p.r*.65,c,f*.7)}else{g.save();g.translate(x,y);g.rotate(p.phase);g.fillStyle=rgba(c,f*.7);g.beginPath();g.ellipse(0,0,p.r*1.15,p.r*.5,0,0,TAU);g.fill();g.restore()}});
 ripples.forEach(p=>{let [x,y,nx,ny]=basis(p.s,p.u,1.5);g.save();g.translate(x,y);g.rotate(Math.atan2(ny,nx)+Math.PI/2);g.strokeStyle=rgba(c,a*(1-p.age/.65)*.6);g.lineWidth=.65;g.beginPath();g.ellipse(0,0,2+p.age*19,.7+p.age*3,0,0,TAU);g.stroke();g.restore()});bursts.forEach(p=>{let [x,y]=basis(p.s,p.u,p.z);dot(x,y,p.r,c,a*(1-p.age/p.life))});}
 function draw(){g.clearRect(0,0,W,H);g.save();/* Draw only outside the editable input rectangle. */g.beginPath();g.rect(0,0,W,H);g.rect(rx,ry,edgeW,edgeH);g.clip('evenodd');drawFields();if(o.effect!=='aurora'&&o.effect!=='plasma')particles.forEach(drawParticle);surface();g.restore();}
 const instance={frame(now){if(destroyed)return;let elapsed=last?Math.min(.08,(now-last)/1000):.016;last=now;if(document.hidden||!visible||!layout()){canvas.style.display='none';return}let target=allowed(now)?1:0;let old=fade;fade=reduced.matches?target:mix(fade,target,1-Math.exp(-elapsed*8));if(fade<.003&&!target){canvas.style.display='none';return}canvas.style.display='block';if(now-paintTime<1000/clamp(o.fps,10,60)&&!needs)return;let dt=paintTime?Math.min(.1,(now-paintTime)/1000):.016;paintTime=now;let motion=o.animated&&!reduced.matches;if(motion){t+=dt;update(dt)}else if(needs||particles.length===0)update(0);if(motion||needs||Math.abs(old-fade)>.001)draw();needs=false;}};
 const pointer=e=>{const b=canvas.getBoundingClientRect();mouse={x:e.clientX-b.left,y:e.clientY-b.top}}, focus=()=>{focused=true;needs=true}, blur=()=>{queueMicrotask(()=>{focused=root.contains(document.activeElement);needs=true})}, input=()=>{inputUntil=performance.now()+750;needs=true};
 window.addEventListener('pointermove',pointer,{passive:true});root.addEventListener('focusin',focus);root.addEventListener('focusout',blur);root.addEventListener('input',input);const ro=new ResizeObserver(()=>needs=true);ro.observe(root);const io=new IntersectionObserver(([e])=>{visible=e.isIntersecting;needs=true});io.observe(root);instances.add(instance);start();
 return {update(patch={}){let prev=o.effect;o={...o,...patch};if(!presets[o.effect])o.effect='snow';if(prev!==o.effect||'position'in patch)reset();needs=true;},setActive(v){o.active=!!v;needs=true},setWorking(v){working=!!v;needs=true},setCaret(clientX,clientY){const b=canvas.getBoundingClientRect();caret=Number.isFinite(clientX)&&Number.isFinite(clientY)?{x:clientX-b.left,y:clientY-b.top}:null;},pulse(){for(let p of particles)p.z=clamp(p.z+rnd(5,20),0,pad-5);needs=true},destroy(){if(destroyed)return;destroyed=true;instances.delete(instance);canvas.remove();ro.disconnect();io.disconnect();window.removeEventListener('pointermove',pointer);root.removeEventListener('focusin',focus);root.removeEventListener('focusout',blur);root.removeEventListener('input',input);if(!instances.size&&raf){cancelAnimationFrame(raf);raf=0}},getOptions(){return {...o}}};
}
global.OrcaAmbientFX={mount,presets,defaults};
})(window);
