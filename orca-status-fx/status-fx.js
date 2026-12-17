/* Orca Status Signal FX — dependency-free Canvas 2D renderer. */
(function(global){
'use strict';
const STYLES={fiber:'光纤流动',pulse:'能量呼吸',soft:'液态柔光',digital:'数字脉冲',spectrum:'音频频谱',pixel:'像素传输',gather:'双向汇聚',particle:'轨道粒子',aurora:'极光波动',neural:'神经信号',lattice:'晶格充能',comet:'彗星拖尾',static:'静态',activity:'真实活动波形',history:'历史微时间线'};
const STATES={working:{label:'工作中',color:'#78aaff',style:'fiber'},thinking:{label:'思考中',color:'#b69aff',style:'pulse'},tool:{label:'工具调用',color:'#66dbe8',style:'digital'},waiting:{label:'等待中',color:'#e6bd71',style:'pixel'},approval:{label:'等待审批',color:'#ffb657',style:'pulse'},completed:{label:'已完成',color:'#65d6a1',style:'soft'},failed:{label:'执行失败',color:'#f07880',style:'static'},idle:{label:'空闲',color:'#8992a6',style:'static'}};
const DEFAULTS={mode:'perState',state:'working',style:'fiber',mapping:{},position:'top',brightness:.65,speed:.45,thickness:2,density:1,trail:1,glow:.6,animated:true,enabled:true,fps:45,color:null};
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)), mod=(v,n)=>((v%n)+n)%n, tau=Math.PI*2;
const hash=n=>mod(Math.sin(n*127.1+311.7)*43758.5453,1);
const validColor=v=>typeof v==='string'&&/^#[\da-f]{6}$/i.test(v);
const rgba=(hex,a)=>`rgba(${parseInt(hex.slice(1,3),16)},${parseInt(hex.slice(3,5),16)},${parseInt(hex.slice(5,7),16)},${clamp(a)})`;
const finite=(v,f)=>typeof v==='number'&&Number.isFinite(v)?v:f;
function normalize(o){return {...o,mode:o.mode==='uniform'?'uniform':'perState',state:STATES[o.state]?o.state:'idle',style:STYLES[o.style]?o.style:'fiber',position:['top','bottom','both','local','dots','wave'].includes(o.position)?o.position:'top',brightness:clamp(finite(o.brightness,.65)),speed:clamp(finite(o.speed,.45),0,2),thickness:clamp(finite(o.thickness,2),1,5),density:clamp(finite(o.density,1),.2,2),trail:clamp(finite(o.trail,1),.25,2),glow:clamp(finite(o.glow,.6)),fps:clamp(finite(o.fps,45),10,60)};}
function resolve(o){const m=o.mapping?.[o.state];const s=typeof m==='string'?m:m?.style;const style=o.mode==='uniform'?o.style:STYLES[s]?s:STATES[o.state].style;return {style,color:validColor(o.color)?o.color:validColor(m?.color)&&o.mode==='perState'?m.color:STATES[o.state].color};}
function paint(c,region,o,t,data){
 const {x,y,w,h}=region,{style,color}=resolve(o),B=o.brightness, H=o.thickness, mid=y+h/2, a=clamp(H,1,h), n=Math.max(8,Math.floor(w/5*o.density));
 if(w<2||h<1||B===0)return;
 c.save();c.beginPath();c.rect(x,y,w,h);c.clip();c.globalCompositeOperation='source-over';
 const rect=(px,py,ww,hh,alpha,col=color)=>{c.fillStyle=rgba(col,alpha*B);c.fillRect(px,py,ww,hh);};
 const dot=(px,py,r,alpha,col=color)=>{c.fillStyle=rgba(col,alpha*B);c.beginPath();c.arc(px,py,r,0,tau);c.fill();};
 const glow=(px,py,r,alpha,col=color)=>{if(r<=0||!o.glow)return;const g=c.createRadialGradient(px,py,0,px,py,r);g.addColorStop(0,rgba(col,alpha*B*o.glow));g.addColorStop(1,rgba(col,0));c.fillStyle=g;c.fillRect(px-r,py-r,r*2,r*2);};
 const line=(px,py,qx,qy,alpha,width=1,col=color)=>{c.strokeStyle=rgba(col,alpha*B);c.lineWidth=width;c.lineCap='round';c.beginPath();c.moveTo(px,py);c.lineTo(qx,qy);c.stroke();};
 const beam=(p,len,alpha,comet=false)=>{let start=p-len,end=p+(comet?len*.12:len*.55);if(end<x||start>x+w)return;const g=c.createLinearGradient(start,0,end,0);g.addColorStop(0,rgba(color,0));g.addColorStop(comet?.89:.62,rgba(color,alpha*B));g.addColorStop(1,rgba(color,0));c.fillStyle=g;c.fillRect(start,mid-a/2,end-start,a);glow(p,mid,Math.min(15,h),alpha*.65);if(comet)dot(p,mid,Math.min(a*.55,2),alpha,'#e9f4ff');};
 const time=t*(.2+o.speed*1.8);rect(x,mid-.5,w,1,.12);
 if(o.state==='idle'&&style!=='history'){rect(x,mid-a/2,w,a,.13);c.restore();return;}
 if((o.state==='completed'||o.state==='failed')&&!data.preview&&style!=='history'){rect(x,mid-a/2,w,a,o.state==='completed'?.74:.88);if(data.since<1.15&&o.animated){const p=x+data.since/1.15*w;beam(p,w*.24,1,true);}c.restore();return;}
 switch(style){
 case 'fiber': {const len=Math.min(w*.55,Math.max(30,w*.24*o.trail)),p=x+mod(time*w*.48,w+len*2)-len/2;beam(p,len,1);break;}
 case 'comet': {const len=Math.min(w*.7,Math.max(35,w*.38*o.trail)),p=x+mod(time*w*.65+w*.35,w+len);beam(p,len,1,true);break;}
 case 'pulse': {let k=.23+.77*(.5+.5*Math.sin(time*tau*.44));rect(x,mid-a/2,w,a,k);for(let i=0;i<Math.ceil(w/14);i++)glow(x+i*14,mid,8,k*.2);break;}
 case 'soft': {for(let i=0;i<Math.ceil(w/12);i++){let px=x+i*12,k=.18+.4*(.5+.5*Math.sin(i*.52-time*2));glow(px,mid+Math.sin(i*.3+time)*h*.1,Math.min(17,h*1.3),k);rect(px,mid-a/2,12,a,k*.6);}break;}
 case 'digital': {for(let i=0;i<3;i++){let p=x+mod(time*w*.65+i*w/3,w);for(let j=0;j<4;j++)rect(p-j*4,mid-a/2,2.7,a,1-j*.22);glow(p,mid,8,.6);}break;}
 case 'gather': {let f=mod(time*.55,1);for(let k=0;k<2;k++){let p=x+(k?w*(1-f*.5):w*f*.5);beam(p,Math.min(w*.2,50),Math.sin(f*Math.PI)*.8+.2);}glow(x+w/2,mid,13,Math.pow(f,7));break;}
 case 'spectrum': {for(let i=0;i<n;i++){const k=.1+.9*Math.abs(Math.sin(i*.47+time*5)*Math.cos(i*.23-time*2));const hh=Math.max(1,k*h*.9);rect(x+i*w/n,mid-hh/2,Math.min(2.2,w/n*.6),hh,.25+.75*k);}break;}
 case 'pixel': {const step=clamp(4/o.density,2.5,8),size=Math.min(step-1,a);for(let i=0;i<w/step;i++){let k=Math.pow(.5+.5*Math.cos(i*.26-time*5),4),j=hash(i+3);if(j<.1+k*.9)rect(x+i*step,mid-size/2,size,size,.22+.76*k);if(h>6&&k>.72&&hash(i+52)>.6)rect(x+i*step,mid+size/2+1,size*.65,size*.65,k*.45);}break;}
 case 'particle': {for(let i=0;i<n;i++){let px=x+mod(hash(i+1)*w+time*(12+hash(i+3)*45),w),py=mid+Math.sin(i*1.7+time*2)*Math.max(0,h/2-2),k=.18+.8*Math.pow(Math.sin(i+time*2),2),r=Math.min(a*.7,.45+hash(i+32)*1.3);dot(px,py,r,k);if(i%7===0)glow(px,py,5,k*.45);}break;}
 case 'aurora': {const cols=[color,'#76dfce','#b39df7'];for(let j=0;j<3;j++){c.beginPath();for(let i=0;i<=w;i+=2){let py=mid+Math.sin(i*.04+time*2+j*1.6)*h*.24+Math.sin(i*.015-time+j)*h*.1;i?c.lineTo(x+i,py):c.moveTo(x+i,py);}c.strokeStyle=rgba(cols[j],B*.58);c.lineWidth=Math.max(.7,a*.6);c.stroke();}break;}
 case 'neural': {let count=Math.max(3,Math.floor(w/13));line(x,mid,x+w,mid,.3,.7);for(let i=0;i<count;i++){let px=x+(i+.5)*w/count,k=.15+.85*Math.pow(.5+.5*Math.cos(i*.75-time*6),7);dot(px,mid,Math.min(2,a*.75),.3+k*.7);glow(px,mid,7,k*.65);}break;}
 case 'lattice': {let count=Math.max(6,Math.floor(w/7));for(let i=0;i<count;i++){let k=Math.pow(.5+.5*Math.cos(i*.19-time*3),3);rect(x+i*w/count+1,mid-a/2,w/count-2,a,.08+.9*k);if(h>=8)rect(x+i*w/count+1,mid+a/2+1,w/count-2,1,.35*k);}break;}
 case 'activity': {const samples=data.activity;if(!samples.length){line(x,mid,x+w,mid,.25,1);break;}const step=w/Math.max(1,samples.length-1);c.beginPath();samples.forEach((v,i)=>{const py=mid-(v-.5)*h*.9,px=x+i*step;i?c.lineTo(px,py):c.moveTo(px,py);});c.strokeStyle=rgba(color,B);c.lineWidth=Math.min(1.6,a);c.stroke();break;}
 case 'history': {const end=data.now,start=Math.max(data.history[0]?.at??end,end-300000),span=Math.max(1,end-start);data.history.forEach((v,i)=>{const s=Math.max(start,v.at),e=Math.min(end,data.history[i+1]?.at??end);if(e<=s)return;const px=x+(s-start)/span*w,ww=(e-s)/span*w;rect(px,mid-a/2,Math.max(.5,ww-.6),a,.9,STATES[v.state]?.color??color);});break;}
 default:rect(x,mid-a/2,w,a,.65);
 }
 c.restore();
}
const mounted=new WeakMap(), live=new Set();let raf=0;
function tick(ms){raf=0;for(const item of live)item._tick(ms);if(live.size)raf=requestAnimationFrame(tick);}
function add(item){live.add(item);if(!raf)raf=requestAnimationFrame(tick);}
function remove(item){live.delete(item);if(!live.size&&raf){cancelAnimationFrame(raf);raf=0;}}
function mount(el,config={}){
 if(!(el instanceof Element))throw new TypeError('mount requires an Element');if(mounted.has(el)){const old=mounted.get(el);old.update(config);return old;}
 let o=normalize({...DEFAULTS,...config,mapping:{...config.mapping}}), dead=false, visible=true, last=0, clock=0, transition=performance.now(), activity=[], history=[], lastEvent=null, size={w:0,h:0,dpr:1}, dirty=true;
 const original=el.style.position, changed=getComputedStyle(el).position==='static';if(changed)el.style.position='relative';
 const canvas=document.createElement('canvas');canvas.className='orca-status-signal-layer';canvas.setAttribute('aria-hidden','true');Object.assign(canvas.style,{position:'absolute',inset:'0',width:'100%',height:'100%',pointerEvents:'none',zIndex:'2',borderRadius:'inherit'});el.append(canvas);const ctx=canvas.getContext('2d');if(!ctx){canvas.remove();if(changed)el.style.position=original;throw new Error('Canvas 2D unavailable');}
 const media=matchMedia('(prefers-reduced-motion: reduce)');
 function resize(){const w=el.clientWidth,h=el.clientHeight,dpr=Math.min(devicePixelRatio||1,2);if(size.w===w&&size.h===h&&size.dpr===dpr)return;size={w,h,dpr};canvas.width=Math.max(1,Math.round(w*dpr));canvas.height=Math.max(1,Math.round(h*dpr));dirty=true;}
 const ro=new ResizeObserver(resize);ro.observe(el);resize();
 const io=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;dirty=true;last=0;});io.observe(el);
 function state(next,at=Date.now()){if(dead||!STATES[next]||!Number.isFinite(at))return false;if(o.state===next&&history.length)return false;if(lastEvent!==null&&at<lastEvent)return false;lastEvent=at;o.state=next;history.push({state:next,at});if(history.length>500)history.shift();transition=performance.now();dirty=true;return true;}
 state(o.state); // Initial observed state; not a reconstructed past event.
 const api={update(patch={}){if(dead)return;const prev=o.state;const next=normalize({...o,...patch,mapping:patch.mapping?{...o.mapping,...patch.mapping}:o.mapping});o={...next,state:prev};if(next.state!==prev)state(next.state);dirty=true;},setState:state,pushActivity(value){if(dead||!Number.isFinite(value))return;activity.push(clamp(value));if(activity.length>100)activity.shift();dirty=true;},setActivitySamples(values){activity=Array.from(values||[]).filter(Number.isFinite).slice(-100).map(v=>clamp(v));dirty=true;},getHistory(){return history.map(v=>({...v}));},clearHistory(){history=[{state:o.state,at:Date.now()}];lastEvent=history[0].at;dirty=true;},destroy(){if(dead)return;dead=true;remove(api);ro.disconnect();io.disconnect();media.removeEventListener?.('change',invalidate);canvas.remove();if(changed&&el.style.position==='relative')el.style.position=original;mounted.delete(el);},_tick(ms){if(dead||!visible||document.hidden){last=0;return;}resize();const dt=last?Math.min((ms-last)/1000,.1):0;if(last&&ms-last<1000/o.fps-1)return;last=ms;const moving=o.animated&&!media.matches;if(moving)clock+=dt;const style=resolve(o).style,terminal=['completed','failed','idle'].includes(o.state);if(!dirty&&(!moving||(terminal&&!o.preview&&ms-transition>1300))&&style!=='history')return;dirty=false;const {w,h,dpr}=size;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);if(!o.enabled||!w||!h)return;let band=Math.min(h,Math.max(o.thickness+2, ['spectrum','aurora','neural','particle','activity'].includes(style)?12:8));let data={activity,history,now:Date.now(),since:media.matches?2:(ms-transition)/1000,preview:!!o.preview};let opt=media.matches?{...o,animated:false}:o;
 const render=(x,y,ww,hh)=>paint(ctx,{x,y,w:ww,h:hh},opt,clock,data);
 if(o.position==='dots'||o.position==='wave'){const ww=Math.min(100,w*.28),x=(w-ww)/2;paint(ctx,{x,y:(h-band)/2,w:ww,h:band},{...opt,mode:'uniform',style:o.position==='dots'?'particle':style==='activity'?'activity':'spectrum'},clock,data);}else if(o.position==='local'){render(6,0,Math.min(w-12,110),band);}else{if(o.position==='top'||o.position==='both')render(5,0,w-10,band);if(o.position==='bottom'||o.position==='both')render(5,h-band,w-10,band);}
 }};
 function invalidate(){dirty=true;last=0;}media.addEventListener?.('change',invalidate);mounted.set(el,api);add(api);return api;
}
global.OrcaStatusFX={mount,styles:STYLES,states:STATES,defaults:DEFAULTS};
})(window);
