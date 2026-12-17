/* Orca circular metal material renderer. No dependencies. */
(function(global){'use strict';
const materials={silver:{name:'液态银',tint:[.79,.85,.96],roughness:.15,bend:.85,dispersion:.04},chrome:{name:'镜面铬',tint:[.89,.92,1],roughness:.055,bend:.17,dispersion:.025},chromatic:{name:'彩色铬',tint:[.76,.82,1],roughness:.13,bend:.45,dispersion:.8},titanium:{name:'钛金属',tint:[.65,.67,.70],roughness:.36,bend:.12,dispersion:0},gold:{name:'液态金',tint:[1,.71,.29],roughness:.15,bend:.55,dispersion:.035},dark:{name:'深色金属',tint:[.31,.38,.53],roughness:.22,bend:.23,dispersion:.03},brushed:{name:'磨砂金属',tint:[.76,.79,.84],roughness:.52,bend:.10,dispersion:0},aurora:{name:'极光金属',tint:[.54,.68,.95],roughness:.17,bend:.60,dispersion:1}};
const defaults={material:'silver',variant:'rim',motion:'flow',trigger:'always',halo:true,environment:true,cursorReflection:true,neighborReflection:false,bend:true,reflection:.78,highlight:.9,roughness:null,edgeWidth:1.6,haloRange:16,dispersion:.22,speed:1,bendStrength:.45,cursorRange:120,animated:true,enabled:true};
const vert=`#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;
const frag=`#version 300 es
precision highp float;
out vec4 outColor;
uniform vec2 res,center,halfSize,pointer;
uniform float dpr,time,reflection,highlight,roughness,edgeWidth,haloRange,dispersion,bendStrength,cursorRange,hover,alpha,materialBend,materialDisp;
uniform vec3 tint;
uniform int mode,motion,material,halo,environment,cursorReflection,bend;
const float PI=3.14159265;
float gauss(float x,float w){return exp(-x*x/max(w*w,.00001));}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
vec3 spectrum(float a){return .55+.45*cos(a+vec3(0.,2.094,4.188));}
vec3 env(vec3 r,float phase,float rough){
  float width=.19+rough*.34;
  float v=r.y+.07*sin(r.x*3.+phase);
  float top=gauss(v-.58,width)*(.7+.3*smoothstep(-1.,.6,r.x));
  float bottom=gauss(v+.66,width*.75)*(.8+.2*cos(r.x*3.));
  float strip=gauss(r.x+.62+r.y*.29,width*.34)*smoothstep(-.9,-.1,r.y);
  float edge=gauss(r.x-.80+r.y*.12,width*.45)*.65;
  float soft=gauss(v-.15,width*2.3)*.29;
  vec3 c=vec3(.035,.042,.065)+top*vec3(.96,1.,1.12)+bottom*vec3(.67,.77,1.)+strip*vec3(.9,.95,1.)+edge*vec3(.8,.9,1.)+soft*vec3(.45,.54,.78);
  if(environment==0)c=vec3(.12)+top*.44+bottom*.31;
  else {float pane=gauss(r.x+.22,width*.18)*smoothstep(.2,.5,r.y); c-=pane*top*.24;}
  return max(c,0.);
}
void main(){
 vec2 pix=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y)/dpr;
 vec2 raw=(pix-center)/halfSize; vec2 p=vec2(raw.x,-raw.y);
 float a=atan(p.y,p.x); float rr=length(p);
 float phase=motion==0?0.:time;
 vec2 mouse=(pointer-center)/halfSize; mouse.y=-mouse.y;
 float ma=atan(mouse.y,mouse.x); float influence=hover*exp(-length(pointer-pix)/max(cursorRange,1.));
 float dent=float(bend)*bendStrength*influence*.075*gauss(atan(sin(a-ma),cos(a-ma)),.48);
 float shape=1.-dent;
 float r=rr/shape;
 float radius=min(halfSize.x,halfSize.y);
 float aa=1./max(radius,1.);
 float inside=1.-smoothstep(1.-aa*.5,1.+aa*.5,r);
 float rimW=clamp(edgeWidth/radius,.025,.26);
 float rim=smoothstep(1.-rimW-aa,1.-rimW+aa,r)*inside;
 float lip=gauss(r-(1.-rimW*.16),max(aa*.40,rimW*.12));
 float innerLip=gauss(r-(1.-rimW*.95),max(aa*.48,rimW*.12));
 float w=materialBend*(.085*sin(p.x*3.+p.y*2.+phase*.60)+.045*sin(p.y*5.-p.x*2.+phase*.33));
 if(motion==3)w+=.15*sin(p.y*7.+p.x*3.-phase*1.6);
 if(motion==0)w=materialBend*(.085*sin(p.x*3.+p.y*2.)+.045*sin(p.y*5.-p.x*2.));
 float slope=clamp((r-(1.-rimW))/max(rimW,.01),0.,1.);
 vec2 nxy=p*(.61+.36*pow(clamp(r,0.,1.),3.));
 nxy+=vec2(w,w*.75)+float(bend)*influence*bendStrength*.12*normalize(p-mouse+vec2(.0001));
 if(mode==0)nxy=mix(nxy,normalize(p+vec2(.0001))*sin(slope*PI)*.92,rim*.82);
 vec3 n=normalize(vec3(nxy,sqrt(max(.04,1.-dot(nxy,nxy)))));
 vec3 refl=reflect(vec3(0.,0.,-1.),n);
 float angle=motion==0?0.:phase*.25; if(motion==2)angle=phase*1.1;
 mat2 rot=mat2(cos(angle),-sin(angle),sin(angle),cos(angle));refl.xy=rot*refl.xy;
 vec3 light=env(refl,phase*.45,roughness);
 float sweep=gauss(atan(sin(a-phase*1.8),cos(a-phase*1.8)),.29);
 if(motion==2)light+=sweep*.72;
 float fres=pow(clamp(r,0.,1.),3.5);
 float ribbon=gauss(p.y-(.56-.34*p.x*p.x+.08*sin(p.x*3.+phase*.6)*materialBend),.10+roughness*.20)*.82+gauss(p.y-(-.72+.27*p.x+.10*sin(p.x*3.-phase*.4)*materialBend),.13+roughness*.20)*.55;
 vec3 base=tint*(.075+(light*.62+vec3(ribbon))*reflection*(.65+highlight*.9));
 float colorAmount=clamp(materialDisp+dispersion*.45,0.,1.);
 vec3 rainbow=spectrum(a*1.9+refl.x*2.4+refl.y*2.+phase*.28);
 base=mix(base,base*(.42+rainbow*1.25),colorAmount*.72);
 if(material==6){float grain=hash(floor(vec2(pix.x*2.+pix.y*1.7,pix.y*.45)));base*=.82+.35*grain;}
 if(material==5)base*=.68;
 if(cursorReflection==1){float glint=gauss(atan(sin(a-ma),cos(a-ma)),.20)*influence*highlight; base+=tint*glint*(.10+.48*fres);}
 vec3 ring=tint*(.18+light*reflection*1.25+lip*.35+innerLip*.12);
 ring=mix(ring,ring*(.38+rainbow*1.4),colorAmount*.65);
 vec3 core=vec3(.026,.032,.049)+base*.18+fres*base*.12;
 if(mode==0)base=mix(core,ring,rim);
 if(mode==2){float spot=gauss(atan(sin(a-(.8+angle)),cos(a-(.8+angle))),.56)*pow(clamp(r,0.,1.),2.);base=mix(core,base,spot*.82+rim*.34);}
 base+=tint*(lip*.44+innerLip*.15)*highlight*(.55+.45*abs(sin(a+.5)));
 // Tone map: preserve color and avoid clipped white blocks.
 base=base/(1.+base*.38);base=clamp(base,0.,1.);
 float outside=max(0.,(r-1.)*radius);
 float h=float(halo)*exp(-outside/max(1.,haloRange*.29))*(1.-inside)*(.14+.12*highlight)*exp(-outside*outside/max(1.,haloRange*haloRange));
 vec3 haloColor=mix(tint,tint*(.5+rainbow),colorAmount*.6);
 float opacity=(inside+h)*alpha;
 vec3 result=(base*inside+haloColor*h)/max(inside+h,.0001);
 outColor=vec4(result,clamp(opacity,0.,1.));
}`;
let shared=null, instances=new Set(),raf=0;
function initGL(){if(shared!==null)return shared||null;try{let c=document.createElement('canvas'),g=c.getContext('webgl2',{alpha:true,premultipliedAlpha:false,antialias:false,preserveDrawingBuffer:true});if(!g)throw Error('WebGL2 unavailable');function shader(type,src){let s=g.createShader(type);g.shaderSource(s,src);g.compileShader(s);if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(s));return s;}let p=g.createProgram(),v=shader(g.VERTEX_SHADER,vert),f=shader(g.FRAGMENT_SHADER,frag);g.attachShader(p,v);g.attachShader(p,f);g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));g.deleteShader(v);g.deleteShader(f);let u={};for(let i=0;i<g.getProgramParameter(p,g.ACTIVE_UNIFORMS);i++){let n=g.getActiveUniform(p,i).name;u[n]=g.getUniformLocation(p,n);}shared={c,g,p,u};c.addEventListener('webglcontextlost',e=>{e.preventDefault();shared=false;});c.addEventListener('webglcontextrestored',()=>{shared=null;});return shared;}catch(e){console.warn('Orca Metal FX: fallback',e);shared=false;return null;}}
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function tick(ms){raf=0;for(const i of instances)i.frame(ms);if(instances.size)raf=requestAnimationFrame(tick);}
function start(){if(!raf)raf=requestAnimationFrame(tick);}
function rgb(v){return `rgb(${v.map(x=>Math.round(x*255)).join(',')})`;}
const cpuCache=new WeakMap();
function fallback(ctx,w,h,cx,cy,r,m,o,t,local,hover){
 let c=cpuCache.get(ctx);if(!c){c=document.createElement('canvas');cpuCache.set(ctx,c);}let scale=Math.min(1.5,140/Math.max(w,h)),W=Math.max(1,Math.round(w*scale)),H=Math.max(1,Math.round(h*scale));if(c.width!==W||c.height!==H){c.width=W;c.height=H;}const g=c.getContext('2d'),im=g.createImageData(W,H),data=im.data;
 let phase=o.motion==='static'?0:t,rough=clamp(o.roughness??m.roughness,.02,.9),width=.19+rough*.34,rot=phase*(o.motion==='sweep'?1.1:.25),cs=Math.cos(rot),sn=Math.sin(rot),rimW=clamp(o.edgeWidth/r,.025,.26),aa=1/r,ma=Math.atan2(cy-local[1],local[0]-cx),colorAmount=clamp(m.dispersion+o.dispersion*.45,0,1),refl=o.reflection,hi=o.highlight,haloRange=Math.max(1,o.haloRange),bend=o.bend&&!matchMedia('(prefers-reduced-motion: reduce)').matches?o.bendStrength:0;
 const ga=(x,s)=>Math.exp(-x*x/Math.max(s*s,.00001)),smooth=(a,b,x)=>{let k=clamp((x-a)/(b-a),0,1);return k*k*(3-2*k);},angleDiff=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){let X=(x+.5)/scale,Y=(y+.5)/scale,px=(X-cx)/r,py=(cy-Y)/r,rr=Math.hypot(px,py),a=Math.atan2(py,px),off=(rr-1)*r;if(off>haloRange*1.4+3)continue;let influence=hover*Math.exp(-Math.hypot(local[0]-X,local[1]-Y)/Math.max(1,o.cursorRange)),dent=bend*influence*.075*ga(angleDiff(a,ma),.48),rad=rr/(1-dent),inside=1-smooth(1-aa*.5,1+aa*.5,rad),rim=smooth(1-rimW-aa,1-rimW+aa,rad)*inside,lip=ga(rad-(1-rimW*.16),Math.max(aa*.4,rimW*.12)),innerLip=ga(rad-(1-rimW*.95),Math.max(aa*.48,rimW*.12));
 let wave=m.bend*(.085*Math.sin(px*3+py*2+phase*.6)+.045*Math.sin(py*5-px*2+phase*.33));if(o.motion==='wave')wave+=.15*Math.sin(py*7+px*3-phase*1.6);let slope=clamp((rad-(1-rimW))/rimW,0,1),nr=.61+.36*Math.pow(clamp(rad,0,1),3),nx=px*nr+wave,ny=py*nr+wave*.75;if(o.variant==='rim'){let mix=rim*.82,ns=Math.sin(slope*Math.PI)*.92;nx=nx*(1-mix)+Math.cos(a)*ns*mix;ny=ny*(1-mix)+Math.sin(a)*ns*mix;}
 let nz=Math.sqrt(Math.max(.04,1-nx*nx-ny*ny)),norm=Math.hypot(nx,ny,nz);nx/=norm;ny/=norm;nz/=norm;let rx=2*nz*nx,ry=2*nz*ny,ex=rx*cs-ry*sn,ey=rx*sn+ry*cs,v=ey+.07*Math.sin(ex*3+phase*.45),top=ga(v-.58,width)*(.7+.3*smooth(-1,.6,ex)),bottom=ga(v+.66,width*.75)*(.8+.2*Math.cos(ex*3)),strip=ga(ex+.62+ey*.29,width*.34)*smooth(-.9,-.1,ey),edge=ga(ex-.80+ey*.12,width*.45)*.65,soft=ga(v-.15,width*2.3)*.29,pane=ga(ex+.22,width*.18)*smooth(.2,.5,ey)*top*.24,fr=Math.pow(clamp(rad,0,1),3.5),sweep=o.motion==='sweep'?ga(angleDiff(a,phase*1.8),.29)*.72:0,glint=o.cursorReflection?ga(angleDiff(a,ma),.2)*influence*hi:0,spot=ga(angleDiff(a,.8+rot),.56)*Math.pow(clamp(rad,0,1),2),rain=a*1.9+ex*2.4+ey*2+phase*.28,hs=o.halo?Math.exp(-Math.max(0,(rad-1)*r)/Math.max(1,haloRange*.29))*(1-inside)*(.14+.12*hi)*Math.exp(-Math.pow(Math.max(0,(rad-1)*r)/haloRange,2)):0,opacity=inside+hs,idx=(y*W+x)*4;
 if(opacity<.002)continue;
 for(let j=0;j<3;j++){let light=o.environment?[.035,.042,.065][j]+top*[.96,1,1.12][j]+bottom*[.67,.77,1][j]+strip*[.9,.95,1][j]+edge*[.8,.9,1][j]+soft*[.45,.54,.78][j]-pane:.12+top*.44+bottom*.31;light=Math.max(0,light)+sweep;let tint=m.tint[j],spect=.55+.45*Math.cos(rain+j*2.094),ribbon=ga(py-(.56-.34*px*px+.08*Math.sin(px*3+phase*.6)*m.bend),.10+rough*.20)*.82+ga(py-(-.72+.27*px+.10*Math.sin(px*3-phase*.4)*m.bend),.13+rough*.20)*.55,base=tint*(.075+(light*.62+ribbon)*refl*(.65+hi*.9));base*=1-colorAmount*.72+colorAmount*.72*(.42+spect*1.25);if(o.material==='brushed')base*=.82+.35*(.5+.5*Math.sin(X*13+Y*23));if(o.material==='dark')base*=.68;base+=tint*glint*(.1+.48*fr);let ring=tint*(.18+light*refl*1.25+lip*.35+innerLip*.12);ring*=1-colorAmount*.65+colorAmount*.65*(.38+spect*1.4);let core=[.026,.032,.049][j]+base*.18+fr*base*.12;if(o.variant==='rim')base=core*(1-rim)+ring*rim;if(o.variant==='local'){let mix=clamp(spot*.82+rim*.34,0,1);base=core*(1-mix)+base*mix;}base+=tint*(lip*.44+innerLip*.15)*hi*(.55+.45*Math.abs(Math.sin(a+.5)));base=clamp(base/(1+base*.38),0,1);let hc=tint*(1-colorAmount*.6+colorAmount*.6*(.5+spect));data[idx+j]=255*clamp((base*inside+hc*hs)/opacity,0,1);}
 data[idx+3]=255*clamp(opacity,0,1);
 }g.putImageData(im,0,0);ctx.clearRect(0,0,w,h);ctx.imageSmoothingEnabled=true;ctx.drawImage(c,0,0,w,h);
}
const activeInstances=new WeakMap();
function mount(el,options={}){if(!(el instanceof HTMLElement))throw Error('Expected existing circular button HTMLElement');if(activeInstances.has(el)){let x=activeInstances.get(el);x.update(options);return x;}
 let lastDraw=0;let o={...defaults,...options},working=false,typing=false,focused=false,forced=null,visible=true,disposed=false,opacity=0,last=0,phase=0,dirty=true,pointer=[-10000,-10000],hover=0;
 const canvas=document.createElement('canvas');canvas.className='orca-metal-fx-layer';canvas.setAttribute('aria-hidden','true');Object.assign(canvas.style,{position:'absolute',pointerEvents:'none',zIndex:'-1',display:'block'});
 const before={position:el.style.position,isolation:el.style.isolation,background:el.style.background,borderColor:el.style.borderColor,overflow:el.style.overflow};
 if(getComputedStyle(el).position==='static')el.style.position='relative';el.style.isolation='isolate';el.style.overflow='visible';el.prepend(canvas);
 const ctx=canvas.getContext('2d');let targetLayers=[];
 function setTargets(targets){for(const l of targetLayers)l.node.remove();targetLayers=[];for(const target of targets||[]){if(!(target instanceof HTMLElement)||target===el)continue;let n=document.createElement('span');n.setAttribute('aria-hidden','true');Object.assign(n.style,{position:'fixed',pointerEvents:'none',zIndex:'1',borderRadius:getComputedStyle(target).borderRadius,display:'none'});document.body.append(n);targetLayers.push({target,node:n});}}
 setTargets(o.reflectionTargets);
 let reduced=matchMedia('(prefers-reduced-motion: reduce)');let ro=new ResizeObserver(()=>dirty=true);ro.observe(el);let io=new IntersectionObserver(e=>{visible=e[0].isIntersecting;dirty=true;});io.observe(el);
 function move(e){pointer=[e.clientX,e.clientY];dirty=true;}function leave(){pointer=[-10000,-10000];dirty=true;}window.addEventListener('pointermove',move,{passive:true});window.addEventListener('blur',leave);document.addEventListener('pointerleave',leave);
 function isActive(){return o.enabled&&(forced??(o.trigger==='always'||o.trigger==='working'&&working||o.trigger==='typing'&&typing||o.trigger==='focus'&&focused));}
 function frame(ms){if(disposed)return;let dt=last?Math.min(.06,(ms-last)/1000):.016;last=ms;if(!visible||document.hidden||!el.isConnected){for(let l of targetLayers)l.node.style.display='none';return;}let wanted=isActive()?1:0;let prev=opacity;opacity+= (wanted-opacity)*Math.min(1,dt*12);if(Math.abs(opacity-wanted)<.008)opacity=wanted;let anim=o.animated&&!reduced.matches&&o.motion!=='static';if(anim&&wanted)phase+=dt*clamp(Number(o.speed)||0,0,5);if(!dirty&&!anim&&prev===opacity)return;if(!dirty&&ms-lastDraw<42)return;lastDraw=ms;dirty=false;canvas.style.opacity=String(opacity);el.style.background=opacity?'transparent':before.background;el.style.borderColor=opacity?'transparent':before.borderColor;if(!opacity){for(let l of targetLayers)l.node.style.display='none';return;}
 let rect=el.getBoundingClientRect(),w=rect.width,h=rect.height;if(!w||!h)return;let pad=Math.ceil(clamp(o.haloRange,0,36)*1.4+4),d=Math.min(devicePixelRatio||1,2),W=w+pad*2,H=h+pad*2;let px=Math.round(W*d),py=Math.round(H*d);if(canvas.width!==px||canvas.height!==py){canvas.width=px;canvas.height=py;Object.assign(canvas.style,{left:`${-pad}px`,top:`${-pad}px`,width:`${W}px`,height:`${H}px`});}
 let m=materials[o.material]||materials.silver, cx=W/2,cy=H/2,local=[pointer[0]-rect.left+pad,pointer[1]-rect.top+pad];hover=1-clamp(Math.hypot(local[0]-cx,local[1]-cy)/(Math.max(w,h)/2+Math.max(1,o.cursorRange)),0,1);
 let sh=initGL();ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,px,py);
 if(sh){let {c,g,p,u}=sh;if(c.width!==px||c.height!==py){c.width=px;c.height=py;}g.viewport(0,0,px,py);g.useProgram(p);const f=(n,v)=>g.uniform1f(u[n],v),i=(n,v)=>g.uniform1i(u[n],v),v2=(n,x,y)=>g.uniform2f(u[n],x,y);v2('res',px,py);v2('center',cx,cy);v2('halfSize',w/2,h/2);v2('pointer',local[0],local[1]);f('dpr',d);f('time',phase);f('reflection',clamp(o.reflection,0,1));f('highlight',clamp(o.highlight,0,1.5));f('roughness',clamp(o.roughness??m.roughness,.02,.9));f('edgeWidth',clamp(o.edgeWidth,.5,12));f('haloRange',clamp(o.haloRange,0,36));f('dispersion',clamp(o.dispersion,0,1));f('bendStrength',clamp(o.bendStrength,0,1));f('cursorRange',Math.max(1,o.cursorRange));f('hover',hover);f('alpha',1);f('materialBend',m.bend);f('materialDisp',m.dispersion);g.uniform3fv(u.tint,m.tint);i('mode',Math.max(0,['rim','full','local'].indexOf(o.variant)));i('motion',Math.max(0,['static','flow','sweep','wave'].indexOf(o.motion)));i('material',Object.keys(materials).indexOf(o.material));i('halo',+!!o.halo);i('environment',+!!o.environment);i('cursorReflection',+!!o.cursorReflection);i('bend',+!!o.bend&&!reduced.matches?1:0);g.drawArrays(g.TRIANGLES,0,3);ctx.drawImage(c,0,0);}
 else{ctx.setTransform(d,0,0,d,0,0);fallback(ctx,W,H,cx,cy,Math.min(w,h)/2,m,o,phase,local,hover);}
 for(let l of targetLayers){let r=l.target.getBoundingClientRect(),x=rect.left+w/2-r.left,y=rect.top+h/2-r.top,dist=Math.hypot(Math.max(0,-x,x-r.width),Math.max(0,-y,y-r.height)),strength=o.neighborReflection&&o.enabled?Math.max(0,1-dist/120)*opacity*.25:0;Object.assign(l.node.style,{display:strength?'block':'none',left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',background:`radial-gradient(ellipse at ${x}px ${y}px, ${rgb(m.tint)} ${0}%, transparent 75%)`,opacity:String(strength*(.8+.2*Math.sin(phase)))});}
 }
 const api={frame,update(next){Object.assign(o,next);if('reflectionTargets'in next)setTargets(next.reflectionTargets);dirty=true;return api;},setWorking(v){working=!!v;dirty=true;},setTyping(v){typing=!!v;dirty=true;},setFocused(v){focused=!!v;dirty=true;},setActive(v){forced=v===null?null:!!v;dirty=true;},get backend(){return initGL()?'webgl2':'canvas2d';},destroy(){if(disposed)return;disposed=true;instances.delete(api);activeInstances.delete(el);ro.disconnect();io.disconnect();window.removeEventListener('pointermove',move);window.removeEventListener('blur',leave);document.removeEventListener('pointerleave',leave);canvas.remove();for(let l of targetLayers)l.node.remove();Object.assign(el.style,before);if(!instances.size&&raf){cancelAnimationFrame(raf);raf=0;}}};instances.add(api);activeInstances.set(el,api);start();return api;
}
global.OrcaMetalFX={mount,materials,defaults,fragmentShader:frag};
})(window);
