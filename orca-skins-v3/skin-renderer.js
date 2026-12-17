/* Orca FX material renderer — no dependencies. Decorative Canvas only. */
(function(global){
'use strict';
const presets={
 nebula:{name:'星云深空',label:'Nebula',description:'星云流动 · 深空粒子',base:'#14172f',edge:['#9e93ff','#4a57ac','#e0b4ff'],accent:'#c5b4ff'},
 ripple:{name:'水波玻璃',label:'Ripple Glass',description:'流体折射 · 水波焦散',base:'#122b43',edge:['#bceaff','#315e82','#8edcff'],accent:'#a1dcff'},
 obsidian:{name:'暗曜玻璃',label:'Obsidian',description:'黑曜质感 · 高光切面',base:'#090d16',edge:['#b4c6e4','#353c4f','#8499bd'],accent:'#c9d8f5'},
 dawn:{name:'薄雾晨光',label:'Mist Dawn',description:'柔雾渐变 · 地平线光晕',base:'#33354f',edge:['#d4d2ff','#77789e','#ffd2be'],accent:'#efdbff'},
 cyber:{name:'赛博霓虹',label:'Cyber Neon',description:'电路线条 · 数字点阵',base:'#101629',edge:['#24e6ff','#6866e9','#ff88dc'],accent:'#f2a9f0'},
 jade:{name:'翡翠玉石',label:'Jade',description:'温润玉脉 · 金色细纹',base:'#10312e',edge:['#e9d9a0','#69b9a7','#f2dfae'],accent:'#e9e2b6'},
 silk:{name:'流光丝绸',label:'Silk',description:'丝绸褶皱 · 柔和光泽',base:'#292c49',edge:['#dbd6ff','#7276b3','#d9c6ef'],accent:'#e1dcff'},
 lava:{name:'熔岩晶体',label:'Lava Crystal',description:'晶体裂纹 · 炽热熔流',base:'#20181c',edge:['#ffca7b','#9f4d35','#ff9947'],accent:'#ffd3a6'}
};
const keys=Object.keys(presets);
const vertex=`attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;
const fragment=`
precision highp float;
uniform vec2 uSize;
uniform float uTime,uIntensity,uMode;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(.8,.6,-.6,.8);for(int i=0;i<5;i++){v+=a*noise(p);p=m*p*2.03+7.1;a*=.5;}return v;}
float ridge(float x,float k){return exp(-abs(x)*k);}
float curve(float x,float a,float b,float c){return a+b*sin(x*3.8+c)+.10*sin(x*7.3-c);}
vec2 warp(vec2 p){return vec2(fbm(p+vec2(7.1,2.3)),fbm(p+vec2(2.2,8.7)));}
vec3 nebula(vec2 uv,vec2 p,float t){
 vec3 col=mix(vec3(.035,.045,.11),vec3(.12,.10,.24),uv.y);
 vec2 q=p*1.7+vec2(t*.022,0.);vec2 w=warp(q*1.2);float n=fbm(q+3.5*w);float fine=fbm(q*6.+w*3.);
 float path=.25+.49*smoothstep(.34,1.,uv.x)+.11*sin(uv.x*14.+.4);
 float d=uv.y-path+(n-.48)*.65;float cloud=exp(-d*d*9.)*smoothstep(.25,.95,uv.x);
 float fil=exp(-abs(d+(fine-.5)*.24)*17.);float body=cloud*pow(max(n,.01),1.7)*2.1;
 col+=body*mix(vec3(.18,.24,.72),vec3(.68,.16,.64),smoothstep(.37,.73,n));
 col+=fil*cloud*vec3(.76,.20,.51)*(.35+fine*.9);
 col+=pow(fil,2.5)*cloud*vec3(1.,.49,.50)*.55;
 col+=cloud*pow(fine,3.)*vec3(.26,.28,.7);
 vec2 grid=p*43.;vec2 cell=floor(grid), f=fract(grid)-vec2(hash(cell),hash(cell+19.));float st=hash(cell+37.);float star=exp(-dot(f,f)*90.)*step(.97,st);col+=star*(.35+.65*noise(cell+t*.13))*vec3(.9,.9,1.);
 vec2 s=(uv-vec2(.51,.58))*vec2(5.,1.);col+=vec3(.7,.65,1.)*(exp(-abs(s.x)*180.-abs(s.y)*40.)+exp(-abs(s.x)*30.-abs(s.y)*200.))*.7;
 return col;}
vec3 ripple(vec2 uv,vec2 p,float t){
 vec3 col=mix(vec3(.05,.12,.20),vec3(.08,.19,.29),uv.y);
 vec2 q=p*1.55;vec2 w=warp(q+vec2(t*.04,-t*.025));
 float f=sin(q.x*2.8+2.9*w.x+sin(q.y*3.4+t*.12))+sin(q.y*4.3+q.x*.6+3.3*w.y);
 float g=sin(q.x*4.4-q.y*3.8+4.4*w.y+t*.11)+.55*sin(q.y*6.1+w.x*4.);
 float a=ridge(f,.0+13.),b=ridge(g,18.);float mask=smoothstep(.23,1.,uv.x)*(.36+.64*uv.y)+.1;
 col+=vec3(.05,.31,.49)*ridge(f,3.2)*mask*.48;
 col+=vec3(.21,.57,.87)*(a*.62+b*.35)*mask;
 col+=vec3(.64,.85,1.)*pow(a,3.)*pow(mask,2.)*.62;
 col+=vec3(.07,.19,.3)*exp(-pow((uv.y-(.12+.13*sin(uv.x*8.)))*6.,2.))*.5;
 return col;}
vec3 obsidian(vec2 uv,vec2 p,float t){
 vec3 col=mix(vec3(.017,.025,.046),vec3(.035,.045,.075),uv.y);
 float x=uv.x;float path=.11+.86*pow(x,2.65)+.09*sin(x*6.5+.5)+.018*sin(t*.24);
 float d=uv.y-path;float cut=smoothstep(-.012,.012,d);float tip=exp(-pow((x-.88)*8.,2.));
 col+=vec3(.045,.062,.106)*cut*(.4+.6*x);
 col+=vec3(.13,.22,.39)*ridge(d,13.)*(.22+.78*tip);
 col+=vec3(.50,.68,1.)*ridge(d,85.)*(.18+.82*tip);
 col+=vec3(.65,.78,1.)*ridge(d+.017,165.)*tip*.7;
 col+=vec3(.07,.10,.16)*exp(-pow((uv.y-.98)*6.,2.))*(1.-x)*.75;
 return col;}
vec3 dawn(vec2 uv,vec2 p,float t){
 vec3 col=mix(vec3(.24,.25,.39),vec3(.20,.20,.34),uv.y);
 float x=uv.x;float horizon=.27+.15*sin(x*5.2-.7)+.13*sin(x*10.3+.8)+.37*pow(x,4.);
 float d=uv.y-horizon;float n=fbm(p*2.+vec2(t*.014,0.));float glow=exp(-pow((x-.91)*4.8,2.)-pow((uv.y-.71)*3.0,2.));
 col+=vec3(.29,.17,.20)*glow;col+=vec3(.10,.10,.17)*n;
 col+=vec3(.49,.22,.15)*ridge(d,9.)*glow*.8;
 col+=vec3(.77,.42,.26)*ridge(d,60.)*(.10+.9*glow);
 vec2 sun=(uv-vec2(.887,.66))*vec2(uSize.x/uSize.y,1.);float disk=1.-smoothstep(.095,.113,length(sun));
 col=mix(col,vec3(1.,.86,.64),disk*smoothstep(-.01,.025,d));
 col+=vec3(.25,.12,.08)*exp(-dot(sun,sun)*17.);
 col*=.85+.15*smoothstep(-.35,.0,d);return col;}
float lineSeg(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.));}
vec3 cyber(vec2 uv,vec2 p,float t){
 vec3 col=mix(vec3(.025,.055,.115),vec3(.06,.04,.13),uv.x);float ar=uSize.x/uSize.y;
 vec2 v=uv*vec2(ar,1.);vec2 g=v*13.;vec2 c=floor(g);float dotv=1.-smoothstep(.035,.13,length(fract(g)-.5));
 float fade=smoothstep(.36,.96,uv.x)*(.22+.78*sin(uv.y*3.14159));float blink=.45+.55*noise(c+t*.24);
 col+=mix(vec3(.13,.55,1.),vec3(.70,.20,.96),uv.x)*dotv*fade*blink*.75;
 float l=10.;l=min(l,lineSeg(uv,vec2(.53,.0),vec2(.56,.09)));l=min(l,lineSeg(uv,vec2(.56,.09),vec2(.73,.09)));l=min(l,lineSeg(uv,vec2(.73,.09),vec2(.76,0.)));
 float k=10.;k=min(k,lineSeg(uv,vec2(.72,1.),vec2(.745,.89)));k=min(k,lineSeg(uv,vec2(.745,.89),vec2(.86,.89)));k=min(k,lineSeg(uv,vec2(.86,.89),vec2(.89,1.)));
 col+=vec3(.08,.47,1.)*ridge(l,270.)*.8+vec3(.84,.18,.71)*ridge(k,280.)*.65;
 col+=vec3(.015,.07,.14)*ridge(uv.x,13.)+vec3(.10,.025,.12)*ridge(1.-uv.x,12.);
 return col;}
vec3 jade(vec2 uv,vec2 p,float t){
 vec2 q=p*1.25;vec2 w=warp(q*.7+vec2(t*.008,0.));float n=fbm(q+4.5*w);float f=fbm(q*3.+w*4.);
 float band=sin(q.x*2.2-q.y*5.+6.*n+sin(q.x*1.1)*1.5);
 float m=smoothstep(.25,.95,uv.x);float marble=smoothstep(-.65,.8,band)*(.3+.7*n)*m;
 vec3 col=mix(vec3(.025,.13,.13),vec3(.045,.20,.18),uv.y);
 col+=marble*mix(vec3(.04,.22,.18),vec3(.35,.67,.50),smoothstep(.28,.72,n));
 col+=vec3(.23,.48,.36)*pow(ridge(band,2.6),2.)*m*(.45+f);
 float vein=sin(q.x*3.4-q.y*6.3+5.0*n+2.*f);float gold=ridge(vein,65.)*smoothstep(.43,.77,n)*m;
 col+=vec3(.91,.63,.22)*gold*.9;col+=vec3(.78,.94,.72)*ridge(band,21.)*pow(m,2.)*.34;
 col+=vec3(.10,.21,.12)*exp(-pow((uv.x-.9)*5.,2.)-pow((uv.y-.9)*3.,2.));return col;}
vec3 silk(vec2 uv,vec2 p,float t){
 vec3 col=mix(vec3(.17,.18,.32),vec3(.24,.25,.42),uv.y);
 float x=uv.x;float bend=.30+.53*pow(x,1.65)+.16*sin(x*7.4+.7+t*.12);float d=uv.y-bend;
 float d2=uv.y-(.89-.5*sin(x*2.9+.2)+.17*sin(x*7.+t*.10));
 float d3=uv.y-(.03+.72*pow(x,1.7)+.08*sin(x*11.-t*.1));
 col-=vec3(.07,.07,.12)*ridge(d+.095,10.)*x;
 col+=vec3(.36,.33,.52)*ridge(d,8.)*(.3+.7*x);
 col+=vec3(.65,.57,.77)*ridge(d,32.)*smoothstep(.18,.84,x)*.75;
 col+=vec3(.33,.31,.54)*ridge(d2,12.)*.55;
 col+=vec3(.58,.50,.76)*ridge(d2,42.)*smoothstep(.30,.95,x)*.75;
 col+=vec3(.25,.24,.42)*ridge(d3,12.)*.55;
 col+=vec3(.02,.022,.037)*(noise(vec2(p.x*28.,p.y*190.))-.5);return col;}
// Voronoi edge distance with a second pass for true polygon boundaries.
vec3 cells(vec2 p){vec2 ip=floor(p),fp=fract(p),best=vec2(0),mr=vec2(0);float md=20.;for(int j=-1;j<=1;j++){for(int i=-1;i<=1;i++){vec2 g=vec2(float(i),float(j));vec2 o=vec2(hash(ip+g),hash(ip+g+19.));vec2 r=g+o-fp;float d=dot(r,r);if(d<md){md=d;mr=r;best=g;}}}float ed=20.;for(int j=-2;j<=2;j++){for(int i=-2;i<=2;i++){vec2 g=best+vec2(float(i),float(j));vec2 o=vec2(hash(ip+g),hash(ip+g+19.));vec2 r=g+o-fp;vec2 diff=r-mr;if(dot(diff,diff)>.00001)ed=min(ed,dot(.5*(mr+r),normalize(diff)));}}return vec3(ed,hash(ip+best+45.),sqrt(md));}
vec3 lava(vec2 uv,vec2 p,float t){
 vec2 q=p*1.45;vec2 w=warp(q*.72);vec3 ce=cells(q+(w-.5)*.42);float n=fbm(q*3.);float m=smoothstep(.30,.94,uv.x);float d=ce.x;
 vec3 col=mix(vec3(.055,.044,.056),vec3(.14,.087,.083),ce.y)*(.8+.36*n);
 col+=vec3(.08,.037,.026)*m;
 float crack=exp(-d*49.);float hot=crack*pow(m,.7)*(.32+.68*noise(q*.8+vec2(t*.03,0.)));
 col+=vec3(.58,.12,.015)*exp(-d*8.)*m*.65;
 col+=vec3(1.,.29,.025)*hot*1.4;
 col+=vec3(1.,.80,.28)*pow(crack,3.)*pow(m,1.6)*1.15;
 float seam=uv.y-(.17+.58*smoothstep(.48,1.,uv.x)+.08*sin(uv.x*24.));
 col+=vec3(.56,.12,.015)*ridge(seam,16.)*m;
 col+=vec3(1.,.49,.07)*ridge(seam,100.)*m*.75;
 return col;}
void main(){vec2 uv=gl_FragCoord.xy/uSize;vec2 p=uv*vec2(uSize.x/uSize.y,1.);float t=uTime;vec3 col,base;
 if(uMode<.5){col=nebula(uv,p,t);base=vec3(.07,.08,.17);}else if(uMode<1.5){col=ripple(uv,p,t);base=vec3(.055,.12,.20);}else if(uMode<2.5){col=obsidian(uv,p,t);base=vec3(.025,.035,.06);}else if(uMode<3.5){col=dawn(uv,p,t);base=vec3(.25,.25,.39);}else if(uMode<4.5){col=cyber(uv,p,t);base=vec3(.035,.045,.10);}else if(uMode<5.5){col=jade(uv,p,t);base=vec3(.035,.14,.13);}else if(uMode<6.5){col=silk(uv,p,t);base=vec3(.18,.19,.33);}else{col=lava(uv,p,t);base=vec3(.09,.06,.07);}
 // keep the writing zone quieter; texture remains visible on the right.
 float readability=.66+.34*smoothstep(.15,.8,uv.x);col=mix(base,col,clamp(uIntensity*readability,0.,1.5));
 col+=(hash(gl_FragCoord.xy)-.5)*.018;gl_FragColor=vec4(clamp(col,0.,1.),1.);}
`;
function createEngine(){
 const surface=document.createElement('canvas'); const gl=surface.getContext('webgl',{alpha:false,antialias:false,preserveDrawingBuffer:true});
 if(!gl)throw new Error('WebGL unavailable');
 function compile(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s;}
 const vs=compile(gl.VERTEX_SHADER,vertex),fs=compile(gl.FRAGMENT_SHADER,fragment),program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));gl.useProgram(program);gl.deleteShader(vs);gl.deleteShader(fs);
 const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);const a=gl.getAttribLocation(program,'a');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
 const loc={};for(const n of ['uSize','uTime','uIntensity','uMode'])loc[n]=gl.getUniformLocation(program,n);
 return {render(target,mode,t,intensity){const w=target.width,h=target.height;if(surface.width!==w||surface.height!==h){surface.width=w;surface.height=h;}gl.viewport(0,0,w,h);gl.uniform2f(loc.uSize,w,h);gl.uniform1f(loc.uTime,t);gl.uniform1f(loc.uIntensity,intensity);gl.uniform1f(loc.uMode,mode);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);target.getContext('2d').drawImage(surface,0,0,w,h);},lost:()=>gl.isContextLost()};
}
const images=new Map();
function renderFallback(s,moving){
 const src=global.OrcaMaterialTextures?.[s.skin];if(!src){s.host.dataset.fxRender='fallback';return;}
 let img=images.get(s.skin);if(!img){img=new Image();images.set(s.skin,img);img.onload=()=>{items.forEach(v=>v.dirty=true);schedule();};img.src=src;}
 if(!img.complete||!img.naturalWidth)return;
 const ctx=s.canvas.getContext('2d'),w=s.canvas.width,h=s.canvas.height;ctx.fillStyle=presets[s.skin].base;ctx.fillRect(0,0,w,h);
 const z=1.04,dx=(.5+.5*Math.sin(s.time*.14))*(z-1)*w,dy=(.5+.5*Math.cos(s.time*.10))*(z-1)*h;
 ctx.globalAlpha=Math.min(1,Math.max(0,s.options.intensity));ctx.drawImage(img,-dx,-dy,w*z,h*z);ctx.globalAlpha=1;
 s.host.dataset.fxRender='texture';
}
let engine,failed=false,raf=0,last=0;const items=new Set();const reduced=matchMedia('(prefers-reduced-motion: reduce)');
function frame(ms){raf=0;if(document.hidden)return; if(ms-last>=33){last=ms;for(const s of items){if(!s.visible||!s.host.isConnected)continue;const b=s.host.getBoundingClientRect();if(!b.width||!b.height)continue;const d=Math.min(devicePixelRatio||1,1.5,960/b.width);const w=Math.max(1,Math.round(b.width*d)),h=Math.max(1,Math.round(b.height*d));if(s.canvas.width!==w||s.canvas.height!==h){s.canvas.width=w;s.canvas.height=h;s.dirty=true;}const moving=s.options.animated&&!reduced.matches;if(!moving&&!s.dirty)continue;if(moving)s.time+=Math.min((ms-(s.last||ms))/1000,.1)*s.options.speed;try{if(!engine&&!failed)engine=createEngine();if(engine&&!engine.lost()){engine.render(s.canvas,keys.indexOf(s.skin),s.time,s.options.intensity);s.host.dataset.fxRender='webgl';}else renderFallback(s,moving);}catch(e){failed=true;engine=null;console.warn('Orca FX material fallback:',e.message);renderFallback(s,moving);}s.last=ms;s.dirty=false;}}
 if([...items].some(s=>s.visible&&s.host.isConnected&&((s.options.animated&&!reduced.matches)||s.dirty)))raf=requestAnimationFrame(frame);}
function schedule(){if(!raf&&!document.hidden)raf=requestAnimationFrame(frame);}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){items.forEach(s=>{s.dirty=true;s.last=0;});schedule();}});reduced.addEventListener?.('change',()=>{items.forEach(s=>s.dirty=true);schedule();});
function mount(host,skin,options={}){if(!presets[skin])throw new Error('Unknown skin: '+skin);const old={skin:host.getAttribute('data-fx-skin'),render:host.getAttribute('data-fx-render')};const canvas=document.createElement('canvas');canvas.className='orca-material-canvas';canvas.setAttribute('aria-hidden','true');host.prepend(canvas);const s={host,canvas,skin,visible:true,dirty:true,time:0,last:0,options:{intensity:1,animated:true,speed:1,...options}};items.add(s);host.dataset.fxSkin=skin;const resize=new ResizeObserver(()=>{s.dirty=true;schedule();});resize.observe(host);const intersection=new IntersectionObserver(entries=>{s.visible=entries[0].isIntersecting;s.dirty=true;s.last=0;schedule();});intersection.observe(host);schedule();return{update(next={}){if(next.skin&&presets[next.skin]){s.skin=next.skin;host.dataset.fxSkin=s.skin;}Object.assign(s.options,next);s.dirty=true;schedule();},destroy(){items.delete(s);resize.disconnect();intersection.disconnect();canvas.remove();for(const [attr,val] of [['data-fx-skin',old.skin],['data-fx-render',old.render]]){if(val===null)host.removeAttribute(attr);else host.setAttribute(attr,val);}if(!items.size&&raf){cancelAnimationFrame(raf);raf=0;}}};}
global.OrcaMaterialFX={presets,mount,fragmentShader:fragment};
})(window);
